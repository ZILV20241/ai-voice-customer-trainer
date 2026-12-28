from __future__ import annotations

import io
import math
from collections.abc import AsyncGenerator

import httpx
import numpy as np
import soundfile as sf
from loguru import logger
from pipecat.frames.frames import ErrorFrame, Frame, TTSAudioRawFrame
from pipecat.services.settings import TTSSettings
from pipecat.services.tts_service import TTSService

from .config import Settings


VOICE_MAP = {
    "female-natural": "Cherry",
    "female-warm": "Serena",
    "male-calm": "Ethan",
    "male-young": "Ryan",
    "中文女": "Cherry",
    "中文男": "Ethan",
}


class CloudQwenTTSService(TTSService):
    """阿里云百炼 qwen3-tts-flash 语音合成，作为 Pipecat 的标准 TTS 服务。"""

    OUTPUT_RATE = 24000
    ENDPOINT = (
        "https://dashscope.aliyuncs.com/api/v1/services/aigc/"
        "multimodal-generation/generation"
    )

    def __init__(self, config: Settings, voice: str):
        super().__init__(
            sample_rate=self.OUTPUT_RATE,
            push_start_frame=True,
            push_stop_frames=True,
            settings=TTSSettings(
                model=config.tts_model,
                voice=VOICE_MAP.get(voice, "Cherry"),
                language="zh-CN",
            ),
        )
        self._api_key = config.dashscope_api_key
        self._model = config.tts_model
        self._qwen_voice = VOICE_MAP.get(voice, "Cherry")

    @staticmethod
    def _resample_pcm(data: np.ndarray, source_rate: int, target_rate: int) -> np.ndarray:
        if source_rate == target_rate or data.size == 0:
            return data
        output_length = max(1, int(round(len(data) * target_rate / source_rate)))
        old_positions = np.linspace(0, len(data) - 1, num=len(data))
        new_positions = np.linspace(0, len(data) - 1, num=output_length)
        return np.interp(new_positions, old_positions, data).astype(np.int16)

    async def run_tts(self, text: str, context_id: str) -> AsyncGenerator[Frame, None]:
        if not self._api_key:
            yield ErrorFrame(error="尚未配置阿里云百炼 API Key")
            return
        try:
            async with httpx.AsyncClient(timeout=45, follow_redirects=True) as client:
                response = await client.post(
                    self.ENDPOINT,
                    headers={
                        "Authorization": f"Bearer {self._api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": self._model,
                        "input": {
                            "text": text,
                            "voice": self._qwen_voice,
                            "language_type": "Chinese",
                        },
                    },
                )
                if response.status_code != 200:
                    body = response.json() if response.content else {}
                    code = body.get("code", response.status_code)
                    message = body.get("message", "阿里云语音合成调用失败")
                    logger.error("Qwen-TTS {}: {}", code, message)
                    if code == "Arrearage":
                        message = "阿里云账户余额不足或充值尚未到账"
                    yield ErrorFrame(error=f"云端语音合成失败：{message}")
                    return

                payload = response.json()
                audio_url = (
                    payload.get("output", {})
                    .get("audio", {})
                    .get("url")
                )
                if not audio_url:
                    yield ErrorFrame(error="阿里云未返回语音文件")
                    return

                audio_response = await client.get(audio_url)
                audio_response.raise_for_status()
                samples, source_rate = sf.read(
                    io.BytesIO(audio_response.content),
                    dtype="int16",
                    always_2d=False,
                )
                if samples.ndim > 1:
                    samples = samples[:, 0]
                samples = self._resample_pcm(
                    samples, int(source_rate), self.OUTPUT_RATE
                )
                raw = samples.astype("<i2", copy=False).tobytes()
                chunk_size = 9600
                await self.start_tts_usage_metrics(text)
                for offset in range(0, len(raw), chunk_size):
                    chunk = raw[offset : offset + chunk_size]
                    if not chunk:
                        continue
                    await self.stop_ttfb_metrics()
                    yield TTSAudioRawFrame(
                        chunk,
                        self.OUTPUT_RATE,
                        1,
                        context_id=context_id,
                    )
        except Exception as exc:
            logger.exception("Qwen-TTS 调用异常")
            yield ErrorFrame(error=f"云端语音合成异常：{exc}")
