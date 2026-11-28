"""Abstract VoiceProvider interface."""

from __future__ import annotations

from abc import ABC, abstractmethod

from ..models import DealTerms, LanguageCode, STTResult, TranslationExtractionResult


class VoiceProviderError(RuntimeError):
    """Raised when a voice provider request fails."""


class VoiceProvider(ABC):
    """Abstract interface for STT, code-mixed trade translation, and TTS."""

    name: str = "base"

    @abstractmethod
    async def transcribe(
        self,
        audio_bytes: bytes,
        filename: str,
        mime_type: str,
        source_lang: LanguageCode,
    ) -> STTResult:
        """Transcribe audio in the explicitly specified Indic/English language."""

    @abstractmethod
    async def translate_and_extract(
        self,
        utterance: str,
        source_lang: LanguageCode,
        target_lang: LanguageCode,
        existing_deal_terms: DealTerms | None = None,
    ) -> TranslationExtractionResult:
        """Translate utterance and extract commercial deal terms."""

    @abstractmethod
    async def synthesize(
        self,
        text: str,
        target_lang: LanguageCode,
    ) -> tuple[bytes, str]:
        """Synthesize target text and return (audio_bytes, mime_type)."""
