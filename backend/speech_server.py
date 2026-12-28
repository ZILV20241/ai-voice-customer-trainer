from __future__ import annotations

import base64
import io
import logging
import os
import tempfile
import threading
import time
import wave
from pathlib import Path

import httpx
import numpy as np
from fastapi import FastAPI, File, Form, UploadFile
from faster_whisper import WhisperModel


MODEL_NAME = os.getenv("STT_MODEL", "Systran/faster-whisper-small")
LOCAL_MODEL_NAME = os.getenv("LOCAL_STT_MODEL", "Systran/faster-whisper-small")
STT_PROVIDER = os.getenv("STT_PROVIDER", "").strip().lower()
DASHSCOPE_API_KEY = os.getenv("DASHSCOPE_API_KEY", "").strip()
DASHSCOPE_CHAT_URL = (
    "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions"
)
MODEL_DIR = os.getenv("MODEL_DIR", "/models")
COMPUTE_TYPE = os.getenv("COMPUTE_TYPE", "int8")

app = FastAPI(title="Stone Trainer Local Speech Recognition")
logger = logging.getLogger(__name__)
_model: WhisperModel | None = None
_lock = threading.Lock()


def get_model() -> WhisperModel:
    global _model
    if _model is None:
        _model = WhisperModel(
            LOCAL_MODEL_NAME,
            device="cpu",
            compute_type=COMPUTE_TYPE,
            download_root=MODEL_DIR,
        )
    return _model


def uses_cloud_stt() -> bool:
    return bool(DASHSCOPE_API_KEY) and (
        STT_PROVIDER == "cloud" or MODEL_NAME.startswith("qwen3-asr")
    )


async def transcribe_cloud(
    audio: bytes,
    language: str,
) -> str:
    """Use Alibaba Cloud's low-latency Qwen3 ASR for Chinese phone audio."""
    started = time.monotonic()
    encoded = base64.b64encode(audio).decode("ascii")
    payload = {
        "model": MODEL_NAME,
        "messages": [
            {
                "role": "user",
                "content": [
                    {
                        "type": "input_audio",
                        "input_audio": {
                            "data": f"data:audio/wav;base64,{encoded}"
                        },
                    }
                ],
            }
        ],
        "asr_options": {
            "language": (language or "zh").split("-")[0],
            "enable_itn": False,
        },
        "stream": False,
    }
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(
            DASHSCOPE_CHAT_URL,
            headers={
                "Authorization": f"Bearer {DASHSCOPE_API_KEY}",
                "Content-Type": "application/json",
            },
            json=payload,
        )
        if response.status_code != 200:
            logger.error(
                "Qwen3-ASR HTTP %s: %s",
                response.status_code,
                response.text[:500],
            )
            response.raise_for_status()
        body = response.json()
    message = body.get("choices", [{}])[0].get("message", {})
    text = str(message.get("content", "")).strip()
    logger.info(
        "Qwen3-ASR completed in %.2fs (%d audio bytes)",
        time.monotonic() - started,
        len(audio),
    )
    return text


def decode_wav(audio: bytes) -> np.ndarray:
    """Decode Pipecat's mono PCM WAV upload to 16 kHz float32 audio.

    faster-whisper 1.2.1 calls a PyAV argument that is no longer accepted by
    the newest PyAV wheel.  Pipecat's OpenAI-compatible STT client uploads WAV,
    so decoding this small, well-defined format ourselves avoids that broken
    optional code path and saves an unnecessary heavyweight dependency.
    """
    with wave.open(io.BytesIO(audio), "rb") as wav:
        channels = wav.getnchannels()
        sample_width = wav.getsampwidth()
        sample_rate = wav.getframerate()
        raw = wav.readframes(wav.getnframes())

    if sample_width == 1:
        samples = (np.frombuffer(raw, dtype=np.uint8).astype(np.float32) - 128) / 128
    elif sample_width == 2:
        samples = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768
    elif sample_width == 4:
        samples = np.frombuffer(raw, dtype="<i4").astype(np.float32) / 2147483648
    else:
        raise ValueError(f"不支持的 WAV 位深：{sample_width * 8}")

    if channels > 1:
        samples = samples.reshape(-1, channels).mean(axis=1)

    target_rate = 16000
    if sample_rate != target_rate and samples.size:
        length = max(1, round(samples.size * target_rate / sample_rate))
        old_positions = np.linspace(0, samples.size - 1, num=samples.size)
        new_positions = np.linspace(0, samples.size - 1, num=length)
        samples = np.interp(new_positions, old_positions, samples).astype(
            np.float32
        )

    return np.ascontiguousarray(samples, dtype=np.float32)


@app.get("/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "model": MODEL_NAME,
        "provider": "qwen-cloud" if uses_cloud_stt() else "local-whisper",
        "compute_type": COMPUTE_TYPE,
    }


@app.get("/v1/models")
def models() -> dict:
    return {
        "object": "list",
        "data": [
            {
                "id": MODEL_NAME,
                "object": "model",
                "owned_by": (
                    "alibaba-cloud" if uses_cloud_stt() else "local"
                ),
            }
        ],
    }


@app.post("/v1/audio/transcriptions")
async def transcriptions(
    file: UploadFile = File(...),
    model: str | None = Form(default=None),
    language: str | None = Form(default="zh"),
    prompt: str | None = Form(default=None),
    response_format: str | None = Form(default="json"),
) -> dict[str, str]:
    del model, response_format
    audio = await file.read()
    if uses_cloud_stt():
        return {"text": await transcribe_cloud(audio, language or "zh")}

    suffix = Path(file.filename or "audio.wav").suffix or ".wav"
    temp_path = ""
    try:
        if audio[:4] == b"RIFF" and audio[8:12] == b"WAVE":
            audio_input = decode_wav(audio)
        else:
            with tempfile.NamedTemporaryFile(
                prefix="stone-stt-", suffix=suffix, delete=False
            ) as temp:
                temp.write(audio)
                temp_path = temp.name
            audio_input = temp_path
        with _lock:
            segments, _info = get_model().transcribe(
                audio_input,
                language=(language or "zh").split("-")[0],
                initial_prompt=prompt or None,
                vad_filter=False,
                condition_on_previous_text=False,
                beam_size=1,
                best_of=1,
                temperature=0.0,
            )
            text = "".join(segment.text for segment in segments).strip()
        return {"text": text}
    finally:
        if temp_path:
            Path(temp_path).unlink(missing_ok=True)
