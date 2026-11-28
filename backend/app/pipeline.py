"""Turn orchestration pipeline with strict <0.75 confidence hallucination guard."""

from __future__ import annotations

import base64
import logging
import time
import uuid

from .config import resolve_effective_api_key, settings
from .models import (
    AudioTelemetry,
    DealTerms,
    LanguageCode,
    RoleType,
    TurnResult,
)
from .prompts import (
    RETRY_LISTENER_NOTICES,
    RETRY_SPEAKER_PROMPTS,
    detect_preserved_terms,
)
from .providers.base import VoiceProvider, VoiceProviderError
from .providers.demo import DEMO_SCENARIOS, DemoSimulationProvider
from .providers.sarvam import SarvamProvider

logger = logging.getLogger("bolisetu.pipeline")


def compute_turn_confidence(
    transcript: str,
    telemetry: AudioTelemetry,
    provider_confidence: float | None = None,
) -> tuple[float, list[str]]:
    """Compute deterministic turn confidence from SNR/RMS, transcript validity, and STT score."""
    reasons: list[str] = []
    cleaned = (transcript or "").strip()

    if not cleaned:
        return 0.0, ["Empty speech transcript"]

    words = [w for w in cleaned.split() if any(ch.isalnum() for ch in w)]
    if not words:
        return 0.2, ["No intelligible words detected"]

    score = provider_confidence if provider_confidence is not None else 0.90

    if telemetry.snr_db < 6.0:
        score = min(score, 0.58)
        reasons.append(f"High background noise (SNR {telemetry.snr_db:.1f} dB)")
    elif telemetry.snr_db < 10.0:
        score -= 0.12
        reasons.append(f"Moderate noise (SNR {telemetry.snr_db:.1f} dB)")

    if telemetry.rms < 0.003 and telemetry.peak < 0.02:
        score = min(score, 0.62)
        reasons.append("Very low mic volume")

    if telemetry.duration_ms < 350:
        score = min(score, 0.65)
        reasons.append("Clip too short (<350 ms)")

    if len(words) == 1 and len(words[0]) <= 2:
        score = min(score, 0.68)
        reasons.append("Single short token")

    if "[" in cleaned or "..." in cleaned:
        score = min(score, 0.60)
        reasons.append("Inaudible speech markers")

    bounded = round(max(0.0, min(1.0, score)), 2)
    return bounded, reasons


def select_provider(override_api_key: str | None = None) -> VoiceProvider:
    """Choose SarvamProvider when a key exists, else DemoSimulationProvider."""
    effective_key = resolve_effective_api_key(override_api_key)
    if effective_key:
        return SarvamProvider(api_key=effective_key, base_url=settings.sarvam_base_url)
    return DemoSimulationProvider()


class TurnPipeline:
    """Executes STT -> <0.75 Guard -> Trade Translation/Extraction -> Voice TTS."""

    def __init__(self, confidence_threshold: float | None = None) -> None:
        self.confidence_threshold = (
            confidence_threshold
            if confidence_threshold is not None
            else settings.confidence_threshold
        )

    async def process_audio_turn(
        self,
        *,
        audio_bytes: bytes,
        filename: str,
        mime_type: str,
        speaker_role: RoleType,
        source_lang: LanguageCode,
        target_lang: LanguageCode,
        telemetry: AudioTelemetry,
        existing_deal_terms: DealTerms,
        override_api_key: str | None = None,
    ) -> TurnResult:
        started = time.perf_counter()
        turn_id = uuid.uuid4().hex[:10]
        timestamp_ms = int(time.time() * 1000)

        provider = select_provider(override_api_key)

        try:
            logger.info(
                "audio_turn start id=%s role=%s %s->%s bytes=%d dur=%dms rms=%.4f peak=%.4f snr=%.1fdB",
                turn_id,
                speaker_role,
                source_lang,
                target_lang,
                len(audio_bytes),
                telemetry.duration_ms,
                telemetry.rms,
                telemetry.peak,
                telemetry.snr_db,
            )

            # 1. Pre-STT dead-silence sanity check (only halt if literally empty/inaudible).
            if len(audio_bytes) < 1000 or (telemetry.peak < 0.003 and telemetry.duration_ms < 250):
                logger.warning("audio_turn halt_pre_stt id=%s dead_audio", turn_id)
                return await self._build_low_confidence_result(
                    turn_id=turn_id,
                    speaker_role=speaker_role,
                    source_lang=source_lang,
                    target_lang=target_lang,
                    source_text="",
                    confidence=0.45,
                    reasons=["No audible speech detected in microphone clip"],
                    existing_deal_terms=existing_deal_terms,
                    provider=provider,
                    started=started,
                    timestamp_ms=timestamp_ms,
                )

            # 2. Speech-to-Text
            stt = await provider.transcribe(
                audio_bytes=audio_bytes,
                filename=filename,
                mime_type=mime_type,
                source_lang=source_lang,
            )

            confidence, reasons = compute_turn_confidence(
                transcript=stt.text,
                telemetry=telemetry,
                provider_confidence=stt.provider_confidence,
            )
            logger.info(
                "audio_turn stt id=%s text=%r conf=%.2f reasons=%s",
                turn_id,
                stt.text,
                confidence,
                reasons,
            )

            # 3. STRICT < 0.75 HALLUCINATION GUARD — Halt before translation & TTS!
            if confidence < self.confidence_threshold:
                return await self._build_low_confidence_result(
                    turn_id=turn_id,
                    speaker_role=speaker_role,
                    source_lang=source_lang,
                    target_lang=target_lang,
                    source_text=stt.text,
                    confidence=confidence,
                    reasons=reasons or [f"Confidence {confidence:.0%} below {self.confidence_threshold:.0%} threshold"],
                    existing_deal_terms=existing_deal_terms,
                    provider=provider,
                    started=started,
                    timestamp_ms=timestamp_ms,
                )

            # 4. Code-mixed translation + commercial deal extraction
            tx = await provider.translate_and_extract(
                utterance=stt.text,
                source_lang=source_lang,
                target_lang=target_lang,
                existing_deal_terms=existing_deal_terms,
            )

            if tx.asr_coherence < self.confidence_threshold:
                combined_conf = round(min(confidence, tx.asr_coherence), 2)
                return await self._build_low_confidence_result(
                    turn_id=turn_id,
                    speaker_role=speaker_role,
                    source_lang=source_lang,
                    target_lang=target_lang,
                    source_text=stt.text,
                    confidence=combined_conf,
                    reasons=[*reasons, "Low semantic coherence in trade utterance"],
                    existing_deal_terms=existing_deal_terms,
                    provider=provider,
                    started=started,
                    timestamp_ms=timestamp_ms,
                )

            merged_terms = existing_deal_terms.merge_with(tx.deal_terms)

            # 5. Synthesize translated speech (resilient: never discard translated text if TTS fails)
            audio_b64: str | None = None
            audio_mime: str | None = None
            try:
                audio_out, audio_mime_raw = await provider.synthesize(
                    text=tx.translated_text,
                    target_lang=target_lang,
                )
                if audio_out:
                    audio_b64 = base64.b64encode(audio_out).decode("ascii")
                    audio_mime = audio_mime_raw
            except Exception as tts_exc:
                logger.warning("audio_turn tts_fallback id=%s err=%s", turn_id, tts_exc)

            return TurnResult(
                turn_id=turn_id,
                status="ok",
                speaker_role=speaker_role,
                source_lang=source_lang,
                target_lang=target_lang,
                source_text=stt.text,
                translated_text=tx.translated_text,
                preserved_terms=tx.preserved_terms or detect_preserved_terms(tx.translated_text),
                confidence=confidence,
                confidence_reasons=reasons,
                deal_terms=merged_terms,
                audio_base64=audio_b64,
                audio_mime=audio_mime,
                provider=provider.name,
                latency_ms=int((time.perf_counter() - started) * 1000),
                timestamp_ms=timestamp_ms,
            )
        except VoiceProviderError as exc:
            logger.error("audio_turn error id=%s err=%s", turn_id, exc)
            return TurnResult(
                turn_id=turn_id,
                status="error",
                speaker_role=speaker_role,
                source_lang=source_lang,
                target_lang=target_lang,
                confidence=0.0,
                deal_terms=existing_deal_terms,
                provider=provider.name,
                latency_ms=int((time.perf_counter() - started) * 1000),
                error_message=str(exc),
                timestamp_ms=timestamp_ms,
            )

    async def process_demo_scenario(
        self,
        *,
        scenario_id: str,
        existing_deal_terms: DealTerms,
        override_api_key: str | None = None,
    ) -> TurnResult:
        """Run one of the curated interactive trade demo scenarios (zero keys required)."""
        started = time.perf_counter()
        turn_id = uuid.uuid4().hex[:10]
        timestamp_ms = int(time.time() * 1000)

        scenario = DEMO_SCENARIOS.get(scenario_id)
        if scenario is None:
            return TurnResult(
                turn_id=turn_id,
                status="error",
                speaker_role="seller",
                source_lang="GUJ",
                target_lang="HIN",
                deal_terms=existing_deal_terms,
                provider="demo",
                error_message=f"Unknown demo scenario: {scenario_id}",
                timestamp_ms=timestamp_ms,
            )

        provider = select_provider(override_api_key)

        if scenario.confidence < self.confidence_threshold:
            return await self._build_low_confidence_result(
                turn_id=turn_id,
                speaker_role=scenario.speaker_role,
                source_lang=scenario.source_lang,
                target_lang=scenario.target_lang,
                source_text=scenario.source_text,
                confidence=scenario.confidence,
                reasons=[f"Noisy background (SNR {scenario.snr_db:.1f} dB)"],
                existing_deal_terms=existing_deal_terms,
                provider=provider if isinstance(provider, SarvamProvider) else DemoSimulationProvider(),
                started=started,
                timestamp_ms=timestamp_ms,
            )

        merged_terms = existing_deal_terms.merge_with(scenario.deal_terms)

        audio_b64: str | None = None
        audio_mime: str | None = None
        active_provider_name = "demo"

        if isinstance(provider, SarvamProvider):
            try:
                audio_bytes, mime = await provider.synthesize(
                    scenario.translated_text,
                    scenario.target_lang,
                )
                if audio_bytes:
                    audio_b64 = base64.b64encode(audio_bytes).decode("ascii")
                    audio_mime = mime
                    active_provider_name = "live-tts"
            except Exception:
                pass

        return TurnResult(
            turn_id=turn_id,
            status="ok",
            speaker_role=scenario.speaker_role,
            source_lang=scenario.source_lang,
            target_lang=scenario.target_lang,
            source_text=scenario.source_text,
            translated_text=scenario.translated_text,
            preserved_terms=detect_preserved_terms(scenario.translated_text),
            confidence=scenario.confidence,
            confidence_reasons=[],
            deal_terms=merged_terms,
            audio_base64=audio_b64,
            audio_mime=audio_mime,
            provider=active_provider_name,
            latency_ms=int((time.perf_counter() - started) * 1000),
            timestamp_ms=timestamp_ms,
        )

    async def process_text_turn(
        self,
        *,
        text: str,
        speaker_role: RoleType,
        source_lang: LanguageCode,
        target_lang: LanguageCode,
        existing_deal_terms: DealTerms,
        override_api_key: str | None = None,
    ) -> TurnResult:
        """Process a typed/fallback trade utterance through translation + TTS."""
        started = time.perf_counter()
        turn_id = uuid.uuid4().hex[:10]
        timestamp_ms = int(time.time() * 1000)
        provider = select_provider(override_api_key)

        confidence, reasons = compute_turn_confidence(
            transcript=text,
            telemetry=AudioTelemetry(snr_db=20.0, rms=0.08, duration_ms=1500),
            provider_confidence=0.93,
        )
        if confidence < self.confidence_threshold:
            return await self._build_low_confidence_result(
                turn_id=turn_id,
                speaker_role=speaker_role,
                source_lang=source_lang,
                target_lang=target_lang,
                source_text=text,
                confidence=confidence,
                reasons=reasons,
                existing_deal_terms=existing_deal_terms,
                provider=provider,
                started=started,
                timestamp_ms=timestamp_ms,
            )

        try:
            tx = await provider.translate_and_extract(
                utterance=text,
                source_lang=source_lang,
                target_lang=target_lang,
                existing_deal_terms=existing_deal_terms,
            )
            merged_terms = existing_deal_terms.merge_with(tx.deal_terms)

            audio_b64: str | None = None
            audio_mime: str | None = None
            try:
                audio_bytes, audio_mime_raw = await provider.synthesize(tx.translated_text, target_lang)
                if audio_bytes:
                    audio_b64 = base64.b64encode(audio_bytes).decode("ascii")
                    audio_mime = audio_mime_raw
            except Exception as tts_exc:
                logger.warning("text_turn tts_fallback id=%s err=%s", turn_id, tts_exc)

            return TurnResult(
                turn_id=turn_id,
                status="ok",
                speaker_role=speaker_role,
                source_lang=source_lang,
                target_lang=target_lang,
                source_text=text,
                translated_text=tx.translated_text,
                preserved_terms=tx.preserved_terms or detect_preserved_terms(tx.translated_text),
                confidence=confidence,
                confidence_reasons=reasons,
                deal_terms=merged_terms,
                audio_base64=audio_b64,
                audio_mime=audio_mime,
                provider=provider.name,
                latency_ms=int((time.perf_counter() - started) * 1000),
                timestamp_ms=timestamp_ms,
            )
        except VoiceProviderError as exc:
            return TurnResult(
                turn_id=turn_id,
                status="error",
                speaker_role=speaker_role,
                source_lang=source_lang,
                target_lang=target_lang,
                confidence=0.0,
                deal_terms=existing_deal_terms,
                provider=provider.name,
                latency_ms=int((time.perf_counter() - started) * 1000),
                error_message=str(exc),
                timestamp_ms=timestamp_ms,
            )

    async def _build_low_confidence_result(
        self,
        *,
        turn_id: str,
        speaker_role: RoleType,
        source_lang: LanguageCode,
        target_lang: LanguageCode,
        source_text: str,
        confidence: float,
        reasons: list[str],
        existing_deal_terms: DealTerms,
        provider: VoiceProvider,
        started: float,
        timestamp_ms: int,
    ) -> TurnResult:
        retry_prompt = RETRY_SPEAKER_PROMPTS[source_lang]
        listener_notice = RETRY_LISTENER_NOTICES[target_lang]

        retry_audio_b64: str | None = None
        retry_audio_mime: str | None = None
        if isinstance(provider, SarvamProvider):
            try:
                audio_bytes, mime = await provider.synthesize(retry_prompt, source_lang)
                if audio_bytes:
                    retry_audio_b64 = base64.b64encode(audio_bytes).decode("ascii")
                    retry_audio_mime = mime
            except Exception:
                pass

        return TurnResult(
            turn_id=turn_id,
            status="low_confidence",
            speaker_role=speaker_role,
            source_lang=source_lang,
            target_lang=target_lang,
            source_text=source_text,
            translated_text="",
            preserved_terms=[],
            confidence=confidence,
            confidence_reasons=reasons,
            deal_terms=existing_deal_terms,
            retry_audio_base64=retry_audio_b64,
            retry_audio_mime=retry_audio_mime,
            retry_prompt_text=retry_prompt,
            listener_notice_text=listener_notice,
            provider=provider.name,
            latency_ms=int((time.perf_counter() - started) * 1000),
            timestamp_ms=timestamp_ms,
        )
