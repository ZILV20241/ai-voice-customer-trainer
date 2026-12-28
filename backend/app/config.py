from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv


PROJECT_DIR = Path(__file__).resolve().parents[2]

# 本地开发时优先读取项目自己的配置；也兼容迁移前保存在本机的密钥文件。
load_dotenv(PROJECT_DIR / ".env")
load_dotenv(PROJECT_DIR.parent / "dograh-local" / ".env")


def _read_secret(env_name: str, fallback_file: Path) -> str:
    value = os.getenv(env_name, "").strip()
    if value:
        return value
    secret_file = os.getenv(f"{env_name}_FILE", "").strip()
    if secret_file and Path(secret_file).exists():
        return Path(secret_file).read_text(encoding="utf-8").strip()
    if fallback_file.exists():
        return fallback_file.read_text(encoding="utf-8").strip()
    return ""


@dataclass(frozen=True)
class Settings:
    project_dir: Path = PROJECT_DIR
    data_dir: Path = Path(os.getenv("TRAINER_DATA_DIR", str(PROJECT_DIR / "data")))
    deepseek_api_key: str = _read_secret(
        "DEEPSEEK_API_KEY",
        PROJECT_DIR / "secrets" / "deepseek-api-key.txt",
    )
    deepseek_base_url: str = os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com")
    deepseek_model: str = os.getenv("DEEPSEEK_MODEL", "deepseek-chat")
    dashscope_api_key: str = _read_secret(
        "DASHSCOPE_API_KEY",
        PROJECT_DIR / "secrets" / "dashscope-api-key.txt",
    )
    speech_base_url: str = os.getenv("SPEECH_BASE_URL", "http://127.0.0.1:8010/v1")
    tts_base_url: str = os.getenv("TTS_BASE_URL", "http://127.0.0.1:8001/v1")
    stt_model: str = os.getenv(
        "STT_MODEL", "Systran/faster-whisper-small"
    )
    tts_model: str = os.getenv("TTS_MODEL", "qwen3-tts-flash")
    tts_voice: str = os.getenv("TTS_VOICE", "female-natural")
    tts_speed: float = float(os.getenv("TTS_SPEED", "1.0"))
    host: str = os.getenv("TRAINER_HOST", "127.0.0.1")
    port: int = int(os.getenv("TRAINER_PORT", "8020"))
    public_url: str = os.getenv("PUBLIC_URL", "http://localhost:3020")


settings = Settings()
settings.data_dir.mkdir(parents=True, exist_ok=True)
