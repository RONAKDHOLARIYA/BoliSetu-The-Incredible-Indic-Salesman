"""Sarvam AI voice + translation adapter (Saaras STT, Sarvam Chat/Mayura, Bulbul TTS)."""

from __future__ import annotations

import base64
import json
import re
from typing import Any

import httpx

from ..config import settings
from ..models import DealTerms, LanguageCode, STTResult, TranslationExtractionResult
from ..prompts import (
    build_trade_messages,
    detect_preserved_terms,
    get_bcp47_code,
    get_default_speaker,
    sanitize_model_text,
)
from .base import VoiceProvider, VoiceProviderError
from .demo import _heuristic_extract_deal_terms

_JSON_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)
_THINK_TAG_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)


class SarvamProvider(VoiceProvider):
    """Adapter for Sarvam AI REST endpoints at https://api.sarvam.ai."""

    name = "live"

    def __init__(self, api_key: str, base_url: str | None = None) -> None:
        if not api_key.strip():
            raise VoiceProviderError("SARVAM_API_KEY is required for live voice processing.")
        self.api_key = api_key.strip()
        self.base_url = (base_url or settings.sarvam_base_url).rstrip("/")

    def _headers(self, include_bearer: bool = False) -> dict[str, str]:
        headers = {"api-subscription-key": self.api_key}
        if include_bearer:
            headers["Authorization"] = f"Bearer {self.api_key}"
        return headers

    async def transcribe(
        self,
        audio_bytes: bytes,
        filename: str,
        mime_type: str,
        source_lang: LanguageCode,
    ) -> STTResult:
        """Transcribe Indic / code-mixed speech via Sarvam STT (/speech-to-text)."""
        lang_bcp47 = get_bcp47_code(source_lang)
        models_to_try = list(dict.fromkeys([settings.sarvam_stt_model, "saaras:v3", "saarika:v2.5"]))

        last_err = ""
        async with httpx.AsyncClient(timeout=35.0) as client:
            for model_id in models_to_try:
                files = {"file": (filename or "speech.wav", audio_bytes, mime_type or "audio/wav")}
                data: dict[str, str] = {
                    "model": model_id,
                    "language_code": lang_bcp47,
                }
                if model_id.startswith("saaras:"):
                    data["mode"] = "codemix"

                resp = await client.post(
                    f"{self.base_url}/speech-to-text",
                    headers=self._headers(),
                    data=data,
                    files=files,
                )
                if resp.status_code < 400:
                    payload = resp.json()
                    transcript = str(payload.get("transcript") or payload.get("text") or "").strip()
                    prob = payload.get("language_probability")
                    conf = max(0.0, min(1.0, float(prob))) if isinstance(prob, (int, float)) else None
                    return STTResult(
                        text=transcript,
                        provider_confidence=conf,
                        raw_language=str(payload.get("language_code") or lang_bcp47),
                    )
                last_err = f"({resp.status_code}): {resp.text[:240]}"
                # Only retry with fallback model if upstream rejected the model/mode parameter.
                if resp.status_code not in (400, 404, 422):
                    break

        raise VoiceProviderError(f"Speech-to-Text failed {last_err}")

    async def translate_and_extract(
        self,
        utterance: str,
        source_lang: LanguageCode,
        target_lang: LanguageCode,
        existing_deal_terms: DealTerms | None = None,
    ) -> TranslationExtractionResult:
        """Translate code-mixed Indian trade speech and extract deal terms."""
        if source_lang == target_lang:
            extracted = _heuristic_extract_deal_terms(utterance)
            return TranslationExtractionResult(
                translated_text=utterance,
                preserved_terms=detect_preserved_terms(utterance),
                deal_terms=extracted,
                asr_coherence=0.95,
            )

        messages = build_trade_messages(
            utterance=utterance,
            source_lang=source_lang,
            target_lang=target_lang,
            existing_deal_terms=existing_deal_terms,
        )
        chat_models = list(dict.fromkeys([settings.sarvam_chat_model, "sarvam-105b-conversations"]))

        async with httpx.AsyncClient(timeout=30.0) as client:
            for model_id in chat_models:
                resp = await client.post(
                    f"{self.base_url}/v1/chat/completions",
                    headers={**self._headers(include_bearer=True), "Content-Type": "application/json"},
                    json={
                        "model": model_id,
                        "messages": messages,
                        "temperature": 0.1,
                        "max_tokens": 500,
                    },
                )
                if resp.status_code < 400:
                    payload = resp.json()
                    raw_content = (
                        payload.get("choices", [{}])[0]
                        .get("message", {})
                        .get("content") or ""
                    )
                    parsed = self._parse_json_response(raw_content)
                    translated = sanitize_model_text(str(parsed.get("translated_text", "")))
                    if translated:
                        raw_terms = parsed.get("deal_terms") if isinstance(parsed.get("deal_terms"), dict) else {}
                        deal_terms = DealTerms(
                            item=_clean_opt_str(raw_terms.get("item")),
                            quantity=_clean_opt_str(raw_terms.get("quantity")),
                            rate=_clean_opt_str(raw_terms.get("rate")),
                            transport=_clean_opt_str(raw_terms.get("transport")),
                            payment_terms=_clean_opt_str(raw_terms.get("payment_terms")),
                        )
                        preserved = detect_preserved_terms(translated)
                        llm_preserved = parsed.get("preserved_terms")
                        if isinstance(llm_preserved, list):
                            for item in llm_preserved:
                                if isinstance(item, str) and item.strip() and item.strip() not in preserved:
                                    preserved.append(item.strip())

                        coherence_raw = parsed.get("asr_coherence", 0.95)
                        try:
                            coherence = max(0.0, min(1.0, float(coherence_raw)))
                        except (TypeError, ValueError):
                            coherence = 0.95

                        return TranslationExtractionResult(
                            translated_text=translated,
                            preserved_terms=preserved,
                            deal_terms=deal_terms,
                            asr_coherence=coherence,
                        )
                if resp.status_code not in (400, 404, 422):
                    break

            # Fallback to Sarvam dedicated /translate endpoint + heuristic deal extraction
            tx_resp = await client.post(
                f"{self.base_url}/translate",
                headers={**self._headers(), "Content-Type": "application/json"},
                json={
                    "input": utterance,
                    "source_language_code": get_bcp47_code(source_lang),
                    "target_language_code": get_bcp47_code(target_lang),
                    "model": "mayura:v1",
                    "mode": "code-mixed",
                    "enable_preprocessing": True,
                },
            )
            if tx_resp.status_code < 400:
                tx_data = tx_resp.json()
                translated_text = sanitize_model_text(str(tx_data.get("translated_text", "")))
                if translated_text:
                    return TranslationExtractionResult(
                        translated_text=translated_text,
                        preserved_terms=detect_preserved_terms(translated_text),
                        deal_terms=_heuristic_extract_deal_terms(utterance),
                        asr_coherence=0.92,
                    )

            raise VoiceProviderError(
                f"Translation failed ({tx_resp.status_code}): {tx_resp.text[:240]}"
            )

    @staticmethod
    def _parse_json_response(raw_content: str) -> dict[str, Any]:
        no_think = _THINK_TAG_RE.sub("", raw_content or "").strip()
        stripped = _JSON_FENCE_RE.sub("", no_think).strip()
        try:
            data = json.loads(stripped)
            if isinstance(data, dict):
                return data
        except json.JSONDecodeError:
            pass

        match = re.search(r"\{.*\}", stripped, re.DOTALL)
        if match:
            try:
                data = json.loads(match.group(0))
                if isinstance(data, dict):
                    return data
            except json.JSONDecodeError:
                pass

        return {"translated_text": sanitize_model_text(stripped)}

    async def synthesize(
        self,
        text: str,
        target_lang: LanguageCode,
    ) -> tuple[bytes, str]:
        """Synthesize natural Indian speech via Sarvam TTS (/text-to-speech)."""
        clean_text = sanitize_model_text(text)
        if not clean_text:
            return b"", "audio/wav"

        lang_bcp47 = get_bcp47_code(target_lang)
        speaker = get_default_speaker(target_lang)

        async with httpx.AsyncClient(timeout=35.0) as client:
            resp = await client.post(
                f"{self.base_url}/text-to-speech",
                headers={**self._headers(), "Content-Type": "application/json"},
                json={
                    "text": clean_text[:2400],
                    "language_code": lang_bcp47,
                    "model": settings.sarvam_tts_model,
                    "speaker": speaker,
                    "output_audio_codec": "wav",
                    "speech_sample_rate": 16000,
                },
            )

        if resp.status_code >= 400:
            raise VoiceProviderError(
                f"Text-to-Speech failed ({resp.status_code}): {resp.text[:240]}"
            )

        payload = resp.json()
        audios = payload.get("audios")
        if isinstance(audios, list) and audios and isinstance(audios[0], str):
            return base64.b64decode(audios[0]), "audio/wav"
        raise VoiceProviderError("Text-to-Speech returned empty audio payload.")


def _clean_opt_str(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    if not text or text.lower() in {"null", "none", "n/a", "unknown"}:
        return None
    return text
