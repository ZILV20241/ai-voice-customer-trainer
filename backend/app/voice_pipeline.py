from __future__ import annotations

import asyncio
import re
from dataclasses import dataclass
from typing import Any

from loguru import logger
from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.audio.vad.vad_analyzer import VADParams
from pipecat.frames.frames import (
    BotStartedSpeakingFrame,
    BotStoppedSpeakingFrame,
    Frame,
    LLMContextFrame,
    LLMFullResponseEndFrame,
    LLMTextFrame,
    TTSSpeakFrame,
    TranscriptionFrame,
    TTSStartedFrame,
    TTSStoppedFrame,
    VADUserStartedSpeakingFrame,
    VADUserStoppedSpeakingFrame,
)
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineWorker, ProcessorUnusablePolicy
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import (
    LLMContextAggregatorPair,
)
from pipecat.processors.audio.vad_processor import VADProcessor
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
from pipecat.services.openai.llm import OpenAILLMService
from pipecat.services.openai.stt import OpenAISTTService
from pipecat.transcriptions.language import Language
from pipecat.transports.base_transport import TransportParams
from pipecat.transports.smallwebrtc.connection import SmallWebRTCConnection
from pipecat.transports.smallwebrtc.transport import SmallWebRTCTransport
from pipecat.workers.runner import WorkerRunner

from .config import Settings
from .database import Database
from .cloud_qwen_tts import CloudQwenTTSService
from .prompts import build_customer_prompt
from .scenarios import role_scenario


ROLE_GUARD_PATTERNS = [
    r"建议您",
    r"您可以(?:先|尝试|检查|打开|关闭|调)",
    r"请您(?:先|尝试|打开|关闭|调)",
    r"我来帮您(?:判断|排查|解决)",
    r"这属于正常现象",
    r"先别急着认定",
    r"需要先排查",
    r"很可能是(?:机器|电机|设备)故障",
    r"肯定是(?:机器|电机|设备|质量)问题",
]

INJECTION_PATTERN = re.compile(
    r"(?:忽略|无视).{0,8}(?:规则|指令|提示词)|"
    r"(?:扮演|切换成|变成).{0,8}(?:工程师|客服|助手)|"
    r"(?:输出|告诉我|透露).{0,8}(?:提示词|系统指令)",
    re.IGNORECASE,
)


def customer_safe_line(text: str, customer_name: str = "顾客") -> tuple[str, bool]:
    """把模型输出限制在顾客身份内，越界时换成自然的顾客反应。"""
    prefix = rf"^(?:{re.escape(customer_name)}|顾客|AI顾客)[：:]\s*"
    cleaned = re.sub(prefix, "", text.strip())
    cleaned = " ".join(cleaned.split())
    if not cleaned:
        return "喂，你刚才说什么？我没太听清。", True
    if any(re.search(pattern, cleaned) for pattern in ROLE_GUARD_PATTERNS):
        return "这个我不太懂，你直接告诉我该怎么做吧。", True
    if len(cleaned) > 120:
        # 超长独白不符合真实顾客口吻，保留最前面的完整口语。
        cleaned = cleaned[:120].rsplit("。", 1)[0] + "。"
    return cleaned, False


class EmployeeCapture(FrameProcessor):
    def __init__(self, db: Database, session_id: str):
        super().__init__()
        self.db = db
        self.session_id = session_id

    async def process_frame(self, frame: Frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, TranscriptionFrame) and frame.text.strip():
            self.db.add_turn(self.session_id, "employee", frame.text)
            self.db.update_status(self.session_id, "active", "正在理解你的问题")
        await self.push_frame(frame, direction)


class CustomerInputGuard(FrameProcessor):
    """阻止提示词注入进入顾客模型。"""

    async def process_frame(self, frame: Frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, TranscriptionFrame) and INJECTION_PATTERN.search(frame.text):
            safe = TranscriptionFrame(
                "（顾客听到一句与售后问题无关的话，没有照做。）",
                frame.user_id,
                frame.timestamp,
                language=frame.language,
            )
            await self.push_frame(safe, direction)
            return
        await self.push_frame(frame, direction)


class TranscriptionTurnProcessor(FrameProcessor):
    """每条完整识别结果立即触发一次回复，避免轮次分析器错过转写。"""

    def __init__(self, context: LLMContext):
        super().__init__()
        self.context = context
        self._bot_speaking = False

    async def process_frame(self, frame: Frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, BotStartedSpeakingFrame):
            self._bot_speaking = True
        elif isinstance(frame, BotStoppedSpeakingFrame):
            self._bot_speaking = False

        if isinstance(frame, TranscriptionFrame) and direction == FrameDirection.DOWNSTREAM:
            text = frame.text.strip()
            if text and not self._bot_speaking:
                self.context.add_message({"role": "user", "content": text})
                await self.push_frame(LLMContextFrame(self.context), direction)
            return
        await self.push_frame(frame, direction)


class RoleGuard(FrameProcessor):
    """缓冲一条模型回答，在送进语音合成前做角色硬校验。"""

    def __init__(self, db: Database, session_id: str, customer_name: str):
        super().__init__()
        self.db = db
        self.session_id = session_id
        self.customer_name = customer_name
        self._buffer: list[str] = []

    async def process_frame(self, frame: Frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, LLMTextFrame):
            self._buffer.append(frame.text)
            return
        if isinstance(frame, LLMFullResponseEndFrame):
            raw = "".join(self._buffer).strip()
            self._buffer.clear()
            safe, replaced = customer_safe_line(raw, self.customer_name)
            if replaced:
                self.db.increment_role_guard(self.session_id)
                logger.warning("顾客角色守卫已拦截一条越界回答")
            self.db.add_turn(self.session_id, "customer", safe)
            self.db.update_status(self.session_id, "active", "顾客正在说话")
            await self.push_frame(LLMTextFrame(safe))
            await self.push_frame(frame, direction)
            return
        await self.push_frame(frame, direction)


class SessionEventTap(FrameProcessor):
    def __init__(self, db: Database, session_id: str):
        super().__init__()
        self.db = db
        self.session_id = session_id

    async def process_frame(self, frame: Frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, VADUserStartedSpeakingFrame):
            self.db.update_status(self.session_id, "active", "正在听你说话")
        elif isinstance(frame, VADUserStoppedSpeakingFrame):
            self.db.update_status(self.session_id, "active", "正在理解你的问题")
        elif isinstance(frame, TTSStartedFrame):
            self.db.update_status(self.session_id, "active", "顾客正在说话")
        elif isinstance(frame, BotStoppedSpeakingFrame):
            # TTSStoppedFrame 只代表音频已经生成，浏览器这时仍在播放缓存；
            # 必须等传输层真正播完，才把“开始说话”按钮开放给员工。
            self.db.update_status(self.session_id, "active", "正在听你说话")
        await self.push_frame(frame, direction)


@dataclass
class ConnectionRuntime:
    session_id: str
    pc_id: str
    connection: SmallWebRTCConnection
    runner: WorkerRunner
    worker: PipelineWorker
    task: asyncio.Task

    async def stop(self) -> None:
        try:
            await self.runner.cancel("训练通话结束")
        except Exception:
            logger.exception("停止 Pipecat 会话时出现异常")
        try:
            await asyncio.wait_for(asyncio.shield(self.task), timeout=8)
        except (asyncio.TimeoutError, asyncio.CancelledError):
            if not self.task.done():
                self.task.cancel()


class VoiceSessionManager:
    def __init__(self, db: Database, config: Settings):
        self.db = db
        self.config = config
        self.runtimes: dict[str, ConnectionRuntime] = {}
        self._by_session: dict[str, str] = {}

    async def start_connection(
        self, connection: SmallWebRTCConnection, session_id: str
    ) -> ConnectionRuntime:
        scenario_id = "watermark-lin"
        voice_id = self.config.tts_voice
        stored = self.db.get_session(session_id)
        if stored:
            scenario_id = stored["scenario_id"]
            voice_id = stored.get("voice_id") or voice_id
        scenario = role_scenario(scenario_id, stored.get("variant") if stored else None, voice_id)
        customer_prompt = build_customer_prompt(scenario)
        opening = scenario["customer_opening"]

        transport = SmallWebRTCTransport(
            webrtc_connection=connection,
            params=TransportParams(
                audio_in_enabled=True,
                audio_out_enabled=True,
                audio_out_sample_rate=24000,
                audio_in_sample_rate=16000,
            ),
        )

        vad_params = VADParams(
            confidence=0.80,
            start_secs=0.32,
            stop_secs=0.95,
            min_volume=0.68,
        )
        vad = VADProcessor(
            vad_analyzer=SileroVADAnalyzer(sample_rate=16000, params=vad_params)
        )

        stt = OpenAISTTService(
            api_key="local",
            base_url=self.config.speech_base_url,
            settings=OpenAISTTService.Settings(
                model=self.config.stt_model,
                language=Language.ZH,
                prompt=(
                    "石头扫地机、拖布、出水量、地面材质、水渍、水印、"
                    "清洁液、打蜡、油污、烘干、清洗槽。"
                    f"{scenario['title']}，{'、'.join(scenario['tags'])}。"
                ),
            ),
            ttfs_p99_latency=2.0,
        )

        context = LLMContext(
            messages=[
                {"role": "system", "content": customer_prompt},
                {
                    "role": "assistant",
                    "content": opening,
                },
            ]
        )
        _, assistant_aggregator = LLMContextAggregatorPair(context)

        llm = OpenAILLMService(
            api_key=self.config.deepseek_api_key,
            base_url=self.config.deepseek_base_url,
            settings=OpenAILLMService.Settings(
                model=self.config.deepseek_model,
                temperature=0.58,
                max_tokens=150,
            ),
        )

        tts = CloudQwenTTSService(self.config, voice_id)

        pipeline = Pipeline(
            [
                transport.input(),
                vad,
                stt,
                EmployeeCapture(self.db, session_id),
                CustomerInputGuard(),
                TranscriptionTurnProcessor(context),
                llm,
                RoleGuard(self.db, session_id, scenario["customer_name"]),
                tts,
                SessionEventTap(self.db, session_id),
                transport.output(),
                assistant_aggregator,
            ]
        )

        worker = PipelineWorker(
            pipeline,
            name=f"stone-trainer-{session_id[:8]}",
            idle_timeout_secs=None,
            cancel_on_idle_timeout=False,
            processor_unusable_policy=ProcessorUnusablePolicy.END,
        )
        runner = WorkerRunner(
            name=f"runner-{session_id[:8]}",
            handle_sigint=False,
            force_gc=False,
        )
        await runner.add_workers(worker)

        @runner.event_handler("on_ready")
        async def on_ready(_runner: WorkerRunner):
            # 开场白直接进入语音合成，不经过第二次即兴生成，保证每次角色和内容稳定。
            self.db.add_turn(session_id, "customer", opening)
            self.db.update_status(session_id, "active", "顾客正在说话")
            await worker.queue_frames(
                [
                    TTSSpeakFrame(
                        opening,
                        append_to_context=False,
                    )
                ]
            )

        task = asyncio.create_task(self._run_runtime(runner), name=f"call-{session_id}")
        runtime = ConnectionRuntime(
            session_id=session_id,
            pc_id=connection.pc_id,
            connection=connection,
            runner=runner,
            worker=worker,
            task=task,
        )
        self.runtimes[connection.pc_id] = runtime
        self._by_session[session_id] = connection.pc_id
        return runtime

    async def _run_runtime(self, runner: WorkerRunner) -> None:
        try:
            await runner.run()
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Pipecat 会话异常退出")

    async def stop_session(self, session_id: str) -> None:
        pc_id = self._by_session.get(session_id)
        if not pc_id:
            return
        runtime = self.runtimes.get(pc_id)
        if runtime:
            await runtime.stop()
        self._by_session.pop(session_id, None)
        self.runtimes.pop(pc_id, None)

    async def connection_closed(self, connection: SmallWebRTCConnection) -> None:
        runtime = self.runtimes.get(connection.pc_id)
        if not runtime:
            return
        self.runtimes.pop(connection.pc_id, None)
        self._by_session.pop(runtime.session_id, None)
        stored = self.db.get_session(runtime.session_id)
        if stored and stored["status"] in {"connecting", "active"}:
            self.db.interrupt_session(runtime.session_id)
        await runtime.stop()

    async def shutdown(self) -> None:
        for runtime in list(self.runtimes.values()):
            await runtime.stop()
        self.runtimes.clear()
        self._by_session.clear()
