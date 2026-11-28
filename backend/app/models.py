"""Pydantic schemas shared across WebSocket turns, REST endpoints, and providers."""

from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

LanguageCode = Literal[
    "GUJ", "HIN", "MAR", "ENG", "TAM", "TEL", "KAN", "MAL", "BEN", "PAN", "ODI"
]
RoleType = Literal["seller", "buyer"]
RoomMode = Literal["two_party", "single_device"]
TurnStatus = Literal["ok", "low_confidence", "error"]


class DealTerms(BaseModel):
    """Structured commercial terms extracted from live B2B trade speech."""

    item: str | None = None
    quantity: str | None = None
    rate: str | None = None
    transport: str | None = None
    payment_terms: str | None = None
    raw_highlights: list[str] = Field(default_factory=list)

    def merge_with(self, incoming: "DealTerms") -> "DealTerms":
        """Merge non-empty incoming terms into cumulative deal state."""
        merged_highlights = list(dict.fromkeys([*self.raw_highlights, *incoming.raw_highlights]))
        return DealTerms(
            item=incoming.item or self.item,
            quantity=incoming.quantity or self.quantity,
            rate=incoming.rate or self.rate,
            transport=incoming.transport or self.transport,
            payment_terms=incoming.payment_terms or self.payment_terms,
            raw_highlights=merged_highlights[:12],
        )


class AudioTelemetry(BaseModel):
    """Client-side Web Audio DSP telemetry accompanying an audio turn."""

    rms: float = 0.05
    peak: float = 0.2
    snr_db: float = 16.0
    duration_ms: int = 1800
    noise_filter_enabled: bool = True


class STTResult(BaseModel):
    """Normalized speech-to-text output from a VoiceProvider."""

    text: str
    provider_confidence: float | None = None
    raw_language: str | None = None


class TranslationExtractionResult(BaseModel):
    """Normalized translation + deal extraction result from LLM/Demo provider."""

    translated_text: str
    preserved_terms: list[str] = Field(default_factory=list)
    deal_terms: DealTerms = Field(default_factory=DealTerms)
    asr_coherence: float = 0.95


class TurnResult(BaseModel):
    """Full turn payload delivered to both Seller and Buyer screens."""

    turn_id: str
    status: TurnStatus
    speaker_role: RoleType
    source_lang: LanguageCode
    target_lang: LanguageCode
    source_text: str = ""
    translated_text: str = ""
    preserved_terms: list[str] = Field(default_factory=list)
    confidence: float = 0.0
    confidence_reasons: list[str] = Field(default_factory=list)
    deal_terms: DealTerms = Field(default_factory=DealTerms)
    audio_base64: str | None = None
    audio_mime: str | None = None
    retry_audio_base64: str | None = None
    retry_audio_mime: str | None = None
    retry_prompt_text: str | None = None
    listener_notice_text: str | None = None
    provider: str = "demo"
    latency_ms: int = 0
    error_message: str | None = None
    timestamp_ms: int = 0


class CreateRoomRequest(BaseModel):
    """Request to allocate a 4-digit call room."""

    mode: RoomMode = "two_party"
    role: RoleType = "seller"
    language: LanguageCode = "GUJ"
    counterpart_language: LanguageCode = "HIN"


class CreateRoomResponse(BaseModel):
    """Response with allocated 4-digit room code."""

    room_id: str
    mode: RoomMode


class StatusResponse(BaseModel):
    """Response schema for /api/status."""

    live_ready: bool
    active_provider: str
    missing_keys_message: str
    confidence_threshold: float
    languages: list[dict[str, str]]
    call_start_announcements: dict[str, str]


class DemoScenarioInfo(BaseModel):
    """Metadata describing a one-click interactive demo turn."""

    id: str
    title: str
    subtitle: str
    speaker_role: RoleType
    source_lang: LanguageCode
    target_lang: LanguageCode
    badge: str
