"""Safe environment configuration for BoliSetu (zero-secret startup compliant)."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


def _load_optional_dotenv() -> None:
    """Load key=value pairs from .env if present without failing when absent."""
    candidates = [
        Path.cwd() / ".env",
        Path(__file__).resolve().parents[2] / ".env",
    ]
    for env_path in candidates:
        if not env_path.is_file():
            continue
        try:
            for raw_line in env_path.read_text(encoding="utf-8").splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                key = key.strip()
                value = value.strip().strip('"').strip("'")
                if key and key not in os.environ:
                    os.environ[key] = value
        except OSError:
            pass
        break


_load_optional_dotenv()


@dataclass(frozen=True)
class Settings:
    """Application settings with safe defaults when no .env or API key exists."""

    sarvam_api_key: str
    sarvam_base_url: str
    sarvam_stt_model: str
    sarvam_chat_model: str
    sarvam_tts_model: str
    confidence_threshold: float
    max_turns_per_minute: int
    port: int

    @classmethod
    def from_env(cls) -> "Settings":
        api_key = os.getenv("SARVAM_API_KEY", "").strip()
        base_url = os.getenv("SARVAM_BASE_URL", "https://api.sarvam.ai").strip()
        if not base_url:
            base_url = "https://api.sarvam.ai"
        base_url = base_url.rstrip("/")

        stt_model = os.getenv("SARVAM_STT_MODEL", "saaras:v3").strip() or "saaras:v3"
        chat_model = os.getenv("SARVAM_CHAT_MODEL", "sarvam-105b-conversations").strip() or "sarvam-105b-conversations"
        tts_model = os.getenv("SARVAM_TTS_MODEL", "bulbul:v3").strip() or "bulbul:v3"

        try:
            threshold = float(os.getenv("CONFIDENCE_THRESHOLD", "0.75"))
        except ValueError:
            threshold = 0.75
        threshold = max(0.3, min(0.95, threshold))

        try:
            max_turns = int(os.getenv("MAX_TURNS_PER_MINUTE", "24"))
        except ValueError:
            max_turns = 24

        try:
            port = int(os.getenv("PORT", "3000"))
        except ValueError:
            port = 3000

        return cls(
            sarvam_api_key=api_key,
            sarvam_base_url=base_url,
            sarvam_stt_model=stt_model,
            sarvam_chat_model=chat_model,
            sarvam_tts_model=tts_model,
            confidence_threshold=threshold,
            max_turns_per_minute=max(5, max_turns),
            port=port,
        )


settings = Settings.from_env()

MISSING_KEY_MESSAGE = (
    "API key not set. Add SARVAM_API_KEY in .env (or Settings) for live "
    "voice calls, or use Interactive Demo Mode below."
)


def resolve_effective_api_key(override_api_key: str | None = None) -> str:
    """Return session override key if supplied, otherwise the server env key."""
    if override_api_key and override_api_key.strip():
        return override_api_key.strip()
    return os.getenv("SARVAM_API_KEY", settings.sarvam_api_key).strip()


def get_provider_status(override_api_key: str | None = None) -> dict[str, object]:
    """Compute non-secret provider readiness payload for UI and /api/status."""
    effective_key = resolve_effective_api_key(override_api_key)
    live_ready = bool(effective_key)
    return {
        "live_ready": live_ready,
        "active_provider": "live" if live_ready else "demo",
        "missing_keys_message": "" if live_ready else MISSING_KEY_MESSAGE,
        "confidence_threshold": settings.confidence_threshold,
    }
