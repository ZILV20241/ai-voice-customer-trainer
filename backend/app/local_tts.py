from __future__ import annotations

from collections.abc import AsyncGenerator

from loguru import logger
from openai import AsyncOpenAI
from pipecat.frames.frames import ErrorFrame, Frame, TTSAudioRawFrame
from pipecat.services.settings import TTSSettings
from pipecat.services.tts_service import TTSService


class LocalKokoroTTSService(TTSService):
    """调用本地 Kokoro 中文神经女声的语音合成服务。"""

    SAMPLE_RATE = 24000
    CHUNK_SIZE = 9600

    def __init__(
        self,
        *,
        base_url: str,
        model: str,
        voice: str,
        speed: float = 0.96,
        api_key: str = "local",
    ):
        super().__init__(
            sample_rate=self.SAMPLE_RATE,
            push_start_frame=True,
            push_stop_frames=True,
            settings=TTSSettings(
                model=model,
                voice=voice,
                language="zh-CN",
            ),
        )
        self._model = model
        self._voice = voice
        self._speed = speed
        self._client = AsyncOpenAI(api_key=api_key, base_url=base_url)

    async def run_tts(self, text: str, context_id: str) -> AsyncGenerator[Frame, None]:
        try:
            async with self._client.audio.speech.with_streaming_response.create(
                model=self._model,
                voice=self._voice,
                input=text,
                response_format="pcm",
                speed=self._speed,
            ) as response:
                if response.status_code != 200:
                    detail = await response.text()
                    logger.error("本地语音合成失败 {}: {}", response.status_code, detail)
                    yield ErrorFrame(error=f"本地语音合成失败：{response.status_code}")
                    return
                await self.start_tts_usage_metrics(text)
                async for chunk in response.iter_bytes(self.CHUNK_SIZE):
                    if chunk:
                        await self.stop_ttfb_metrics()
                        yield TTSAudioRawFrame(
                            chunk,
                            self.SAMPLE_RATE,
                            1,
                            context_id=context_id,
                        )
        except Exception as exc:
            logger.exception("本地语音合成异常")
            yield ErrorFrame(error=f"本地语音合成异常：{exc}")
