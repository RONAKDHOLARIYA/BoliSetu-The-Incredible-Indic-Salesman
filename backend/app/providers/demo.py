"""Zero-key deterministic Indian trade demo provider for clean-room evaluation."""

from __future__ import annotations

import re
from dataclasses import dataclass

from ..models import (
    DealTerms,
    DemoScenarioInfo,
    LanguageCode,
    RoleType,
    STTResult,
    TranslationExtractionResult,
)
from ..prompts import detect_preserved_terms
from .base import VoiceProvider


@dataclass(frozen=True)
class DemoScenario:
    """Deterministic scenario simulating realistic Indic trade turns and edge cases."""

    id: str
    title: str
    subtitle: str
    badge: str
    speaker_role: RoleType
    source_lang: LanguageCode
    target_lang: LanguageCode
    source_text: str
    translated_text: str
    confidence: float
    deal_terms: DealTerms
    snr_db: float = 18.0


DEMO_SCENARIOS: dict[str, DemoScenario] = {
    "turn_1_farmer_guj": DemoScenario(
        id="turn_1_farmer_guj",
        title="1. Farmer Offer (GUJ → HIN)",
        subtitle="Maare 500 kilo kanda vechva chhe.",
        badge="94% Conf · Deal Init",
        speaker_role="seller",
        source_lang="GUJ",
        target_lang="HIN",
        source_text="Maare 500 kilo kanda vechva chhe, ekdum taaza maal chhe.",
        translated_text="Mujhe 500 kilo pyaz bechna hai, bilkul taaza quality ka maal hai.",
        confidence=0.94,
        deal_terms=DealTerms(
            item="Onions (Kanda/Pyaz)",
            quantity="500 kg",
            raw_highlights=["500 kilo", "kanda/pyaz"],
        ),
    ),
    "turn_2_buyer_hin_codemix": DemoScenario(
        id="turn_2_buyer_hin_codemix",
        title="2. Buyer Code-Mix (HIN → GUJ)",
        subtitle="Aap rate kya doge aur transport kiska hoga?",
        badge="91% Conf · Code-Mix",
        speaker_role="buyer",
        source_lang="HIN",
        target_lang="GUJ",
        source_text="Aap rate kya doge aur transport kiska hoga? Sample bhi bhejna.",
        translated_text="Tame rate shu aapsho ane transport kon karse? Sample pan mokaljo.",
        confidence=0.91,
        deal_terms=DealTerms(
            raw_highlights=["rate", "transport", "sample"],
        ),
    ),
    "turn_3_farmer_negotiation": DemoScenario(
        id="turn_3_farmer_negotiation",
        title="3. Rate & Transport Lock (GUJ → HIN)",
        subtitle="Quality ekdum top chhe, rate 24 rupiya kilo, transport tamaru.",
        badge="95% Conf · Terms Lock",
        speaker_role="seller",
        source_lang="GUJ",
        target_lang="HIN",
        source_text="Quality ekdum top chhe, rate 24 rupiya kilo, transport tamaru ane payment advance.",
        translated_text="Quality ekdum top hai, rate 24 rupaye kilo, transport aapka aur advance payment.",
        confidence=0.95,
        deal_terms=DealTerms(
            rate="₹24/kg",
            transport="Buyer Transport",
            payment_terms="Advance",
            raw_highlights=["quality", "rate ₹24/kg", "transport", "advance"],
        ),
    ),
    "turn_4_noisy_tractor": DemoScenario(
        id="turn_4_noisy_tractor",
        title="4. Noisy Tractor Burst (<75% Guard)",
        subtitle="Simulates diesel tractor horn noise dropping confidence to 58%.",
        badge="58% Conf · Halted",
        speaker_role="seller",
        source_lang="GUJ",
        target_lang="HIN",
        source_text="...kanda... [tractor horn burst] ...pachis... bhaav...",
        translated_text="",
        confidence=0.58,
        snr_db=3.5,
        deal_terms=DealTerms(),
    ),
    "turn_5_marathi_english": DemoScenario(
        id="turn_5_marathi_english",
        title="5. MSME Spice Order (MAR → ENG)",
        subtitle="Sangli haldi 2 quintal, dispatch udya morning, GST bill sobat.",
        badge="92% Conf · MAR→ENG",
        speaker_role="seller",
        source_lang="MAR",
        target_lang="ENG",
        source_text="Sangli haldi 2 quintal aahe, rate 145 rupaye kilo, dispatch udya morning GST bill sobat.",
        translated_text="Sangli turmeric is 2 quintal, rate is ₹145 per kilo, dispatch tomorrow morning with GST bill.",
        confidence=0.92,
        deal_terms=DealTerms(
            item="Sangli Turmeric (Haldi)",
            quantity="2 quintal (200 kg)",
            rate="₹145/kg",
            transport="Next-day Dispatch",
            payment_terms="GST Bill",
            raw_highlights=["quintal", "rate ₹145/kg", "dispatch", "GST", "bill"],
        ),
    ),
}


def list_demo_scenarios() -> list[DemoScenarioInfo]:
    """Return UI metadata for all built-in zero-key demo scenarios."""
    return [
        DemoScenarioInfo(
            id=s.id,
            title=s.title,
            subtitle=s.subtitle,
            speaker_role=s.speaker_role,
            source_lang=s.source_lang,
            target_lang=s.target_lang,
            badge=s.badge,
        )
        for s in DEMO_SCENARIOS.values()
    ]


class DemoSimulationProvider(VoiceProvider):
    """Deterministic fallback provider when SARVAM_API_KEY is unset."""

    name = "demo"

    async def transcribe(
        self,
        audio_bytes: bytes,
        filename: str,
        mime_type: str,
        source_lang: LanguageCode,
    ) -> STTResult:
        sample_utterances: dict[LanguageCode, str] = {
            "GUJ": "Maare 500 kilo kanda vechva chhe, rate 24 rupiya kilo.",
            "HIN": "Aap rate kya doge aur transport kiska hoga?",
            "MAR": "Amchyakade 2 quintal haldi aahe, dispatch udya hoil.",
            "ENG": "Confirming 500 kg onions at rate 24 per kilo with buyer transport.",
            "TAM": "Engalidam 300 kilo cotton yarn irukku, rate 240 rupees per kilo.",
            "TEL": "Maa daggara 5 quintal Guntur mirchi undi, rate 180 rupees kilo.",
            "KAN": "Namma hattira 400 kilo coffee beans ide, transport buyer-du.",
            "MAL": "Njangalude kayyil 200 kilo black pepper undu, rate 620 rupees.",
            "BEN": "Amader kachhe 10 quintal gobindobhog chal achhe, dispatch kal hobe.",
            "PAN": "Saade kol 20 quintal basmati chawal hai, advance payment chahidi.",
            "ODI": "Ama pakhare 3 quintal cashew achi, GST bill sahita dispatch heba.",
        }
        return STTResult(
            text=sample_utterances.get(source_lang, sample_utterances["ENG"]),
            provider_confidence=0.91,
            raw_language=source_lang,
        )

    async def translate_and_extract(
        self,
        utterance: str,
        source_lang: LanguageCode,
        target_lang: LanguageCode,
        existing_deal_terms: DealTerms | None = None,
    ) -> TranslationExtractionResult:
        # Check if utterance matches one of the curated demo scenarios verbatim
        for scenario in DEMO_SCENARIOS.values():
            if utterance.strip() == scenario.source_text and scenario.translated_text:
                return TranslationExtractionResult(
                    translated_text=scenario.translated_text,
                    preserved_terms=detect_preserved_terms(scenario.translated_text),
                    deal_terms=scenario.deal_terms,
                    asr_coherence=0.96,
                )

        extracted = _heuristic_extract_deal_terms(utterance)
        translated = _demo_translate(utterance, source_lang, target_lang)
        return TranslationExtractionResult(
            translated_text=translated,
            preserved_terms=detect_preserved_terms(translated),
            deal_terms=extracted,
            asr_coherence=0.92,
        )

    async def synthesize(
        self,
        text: str,
        target_lang: LanguageCode,
    ) -> tuple[bytes, str]:
        # Frontend uses Web Speech API SpeechSynthesis fallback when audio_base64 is None.
        return b"", "audio/wav"


def _heuristic_extract_deal_terms(text: str) -> DealTerms:
    lowered = text.lower()
    item: str | None = None
    quantity: str | None = None
    rate: str | None = None
    transport: str | None = None
    payment_terms: str | None = None

    if any(word in lowered for word in ("kanda", "pyaz", "onion")):
        item = "Onions (Kanda/Pyaz)"
    elif any(word in lowered for word in ("haldi", "turmeric")):
        item = "Turmeric (Haldi)"
    elif any(word in lowered for word in ("kapas", "cotton")):
        item = "Cotton (Kapas)"
    elif any(word in lowered for word in ("bataka", "aloo", "potato")):
        item = "Potatoes"

    qty_match = re.search(r"\b(\d+(?:\.\d+)?)\s*(kg|kilo|quintal|ton|mann)\b", lowered)
    if qty_match:
        unit = "kg" if qty_match.group(2) == "kilo" else qty_match.group(2)
        quantity = f"{qty_match.group(1)} {unit}"

    rate_match = re.search(r"(?:₹|rs\.?|rate|bhav)?\s*(\d+(?:\.\d+)?)\s*(?:rupiya|rupaye|rs|₹)?\s*(?:/|per|)?\s*(?:kg|kilo|quintal)?", lowered)
    if "rate" in lowered or "bhav" in lowered or "rupiya" in lowered or "rupaye" in lowered or "₹" in lowered:
        if rate_match:
            rate = f"₹{rate_match.group(1)}/kg"

    if "transport" in lowered:
        if any(tok in lowered for tok in ("tamaru", "aapka", "tumcha", "buyer")):
            transport = "Buyer Transport"
        elif any(tok in lowered for tok in ("maru", "hamara", "seller")):
            transport = "Seller Transport"
        else:
            transport = "Transport Discussed"

    if "advance" in lowered:
        payment_terms = "Advance"
    elif "gst" in lowered or "bill" in lowered:
        payment_terms = "GST Bill"
    elif "upi" in lowered or "rtgs" in lowered:
        payment_terms = "Digital (UPI/RTGS)"

    return DealTerms(
        item=item,
        quantity=quantity,
        rate=rate,
        transport=transport,
        payment_terms=payment_terms,
        raw_highlights=detect_preserved_terms(text),
    )


def _demo_translate(utterance: str, source_lang: LanguageCode, target_lang: LanguageCode) -> str:
    if source_lang == target_lang:
        return utterance
    lowered = utterance.lower()
    if "kanda" in lowered and target_lang == "HIN":
        return "Mujhe 500 kilo pyaz bechna hai, rate 24 rupaye kilo."
    if "rate" in lowered and "transport" in lowered and target_lang == "GUJ":
        return "Tame rate shu aapsho ane transport kon karse?"
    if "haldi" in lowered and target_lang == "ENG":
        return "We have 2 quintal turmeric ready for dispatch tomorrow."
    return f"[Demo {source_lang}→{target_lang}] {utterance}"
