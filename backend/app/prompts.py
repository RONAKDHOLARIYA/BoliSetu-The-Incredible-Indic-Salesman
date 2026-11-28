"""Language mappings, localized system phrases, and Indic trade prompts."""

from __future__ import annotations

import re
from typing import Any

from .models import DealTerms, LanguageCode

LANGUAGE_SPECS: dict[LanguageCode, dict[str, str]] = {
    "GUJ": {
        "code": "GUJ",
        "label": "ગુજરાતી (Gujarati)",
        "short_label": "Gujarati",
        "bcp47": "gu-IN",
        "speech_lang": "gu-IN",
        "tier": "Flagship",
        "default_speaker": "priya",
    },
    "HIN": {
        "code": "HIN",
        "label": "हिन्दी (Hindi)",
        "short_label": "Hindi",
        "bcp47": "hi-IN",
        "speech_lang": "hi-IN",
        "tier": "Flagship",
        "default_speaker": "shubh",
    },
    "MAR": {
        "code": "MAR",
        "label": "मराठी (Marathi)",
        "short_label": "Marathi",
        "bcp47": "mr-IN",
        "speech_lang": "mr-IN",
        "tier": "Flagship",
        "default_speaker": "ritu",
    },
    "ENG": {
        "code": "ENG",
        "label": "English (India)",
        "short_label": "English (IN)",
        "bcp47": "en-IN",
        "speech_lang": "en-IN",
        "tier": "Flagship",
        "default_speaker": "aditya",
    },
    "TAM": {
        "code": "TAM",
        "label": "தமிழ் (Tamil)",
        "short_label": "Tamil",
        "bcp47": "ta-IN",
        "speech_lang": "ta-IN",
        "tier": "Flagship",
        "default_speaker": "kavya",
    },
    "TEL": {
        "code": "TEL",
        "label": "తెలుగు (Telugu)",
        "short_label": "Telugu",
        "bcp47": "te-IN",
        "speech_lang": "te-IN",
        "tier": "Flagship",
        "default_speaker": "rahul",
    },
    "KAN": {
        "code": "KAN",
        "label": "ಕನ್ನಡ (Kannada)",
        "short_label": "Kannada",
        "bcp47": "kn-IN",
        "speech_lang": "kn-IN",
        "tier": "Flagship",
        "default_speaker": "priya",
    },
    "MAL": {
        "code": "MAL",
        "label": "മലയാളം (Malayalam)",
        "short_label": "Malayalam",
        "bcp47": "ml-IN",
        "speech_lang": "ml-IN",
        "tier": "Flagship",
        "default_speaker": "neha",
    },
    "BEN": {
        "code": "BEN",
        "label": "বাংলা (Bengali)",
        "short_label": "Bengali",
        "bcp47": "bn-IN",
        "speech_lang": "bn-IN",
        "tier": "Flagship",
        "default_speaker": "aditya",
    },
    "PAN": {
        "code": "PAN",
        "label": "ਪੰਜਾਬੀ (Punjabi)",
        "short_label": "Punjabi",
        "bcp47": "pa-IN",
        "speech_lang": "pa-IN",
        "tier": "Flagship",
        "default_speaker": "simran",
    },
    "ODI": {
        "code": "ODI",
        "label": "ଓଡ଼ିଆ (Odia)",
        "short_label": "Odia",
        "bcp47": "od-IN",
        "speech_lang": "or-IN",
        "tier": "Flagship",
        "default_speaker": "shubh",
    },
}

CALL_START_ANNOUNCEMENTS: dict[LanguageCode, str] = {
    "ENG": "This call is being live-translated.",
    "GUJ": "Aa call live translate thai rahyo chhe.",
    "HIN": "Yeh call live translate ho rahi hai.",
    "MAR": "Ha call live translate hot aahe.",
    "TAM": "Indha call live-aa translate aagudhu.",
    "TEL": "Ee call live translate avuthondi.",
    "KAN": "Ee call live translate aaguttide.",
    "MAL": "Ee call live aayi translate cheyyunnu.",
    "BEN": "Ei call-ti live translate hochhe.",
    "PAN": "Eh call live translate ho rahi hai.",
    "ODI": "Ei call live translate heuchhi.",
}

CALL_START_SPEECH: dict[LanguageCode, str] = {
    "ENG": "This call is being live-translated.",
    "GUJ": "આ કૉલ લાઇવ ટ્રાન્સલેટ થઈ રહ્યો છે.",
    "HIN": "यह कॉल लाइव ट्रांसलेट हो रही है।",
    "MAR": "हा कॉल लाईव्ह ट्रान्सलेट होत आहे.",
    "TAM": "இந்த அழைப்பு நேரடியாக மொழிபெயர்க்கப்படுகிறது.",
    "TEL": "ఈ కాల్ లైవ్‌లో అనువాదం అవుతోంది.",
    "KAN": "ಈ ಕರೆ ಲೈವ್ ಆಗಿ ಅನುವಾದವಾಗುತ್ತಿದೆ.",
    "MAL": "ഈ കോൾ തത്സമയം വിവർത്തനം ചെയ്യുന്നു.",
    "BEN": "এই কলটি লাইভ অনুবাদ করা হচ্ছে।",
    "PAN": "ਇਹ ਕਾਲ ਲਾਈਵ ਅਨੁਵਾਦ ਹੋ ਰਹੀ ਹੈ।",
    "ODI": "ଏହି କଲ୍ ଲାଇଭ୍ ଅନୁବାଦ ହେଉଛି।",
}

RETRY_SPEAKER_PROMPTS: dict[LanguageCode, str] = {
    "ENG": "Audio unclear. Please repeat your last sentence.",
    "GUJ": "Awaaz spasht nathi. Kripaya tamaru chhellu vaakya fari bolo.",
    "HIN": "Awaaz saaf nahi hai. Kripya apna aakhri vaakya phir se boliye.",
    "MAR": "Awaaz spasht nahi. Krupaya tumche shevatche vakya punha bola.",
    "TAM": "Audio thelivaaga illai. Dhayavu seidhu kadaisi vaarthaiyai meendum sollungal.",
    "TEL": "Audio spashatamga ledu. Dayachesi mee chivari vakyam malli cheppandi.",
    "KAN": "Awaaz spashatavaagilla. Dayavittu nimma koneya vaakyavannu matte heli.",
    "MAL": "Audio vyakthamalla. Dayavaayi avasaanathe vaakyam veendum parayoo.",
    "BEN": "Awaaz porishkar noy. Doya kore apnar shesh kothati abar bolun.",
    "PAN": "Awaaz saaf nahi hai. Kirpa karke apna aakhri vaak dubara bolo.",
    "ODI": "Awaaz spashta nuhen. Dayakari apananka sesha vakya punithare kuhantu.",
}

RETRY_LISTENER_NOTICES: dict[LanguageCode, str] = {
    "ENG": "Audio was unclear—asking speaker to repeat.",
    "GUJ": "Awaaz spasht na hato—bolnar ne fari bolva vinanti kari chhe.",
    "HIN": "Awaaz saaf nahi thi—bolne wale se dobara bolne ko kaha hai.",
    "MAR": "Awaaz spasht navhta—bolnaryala punha bolayla sangitle aahe.",
    "TAM": "Audio thelivaaga illai—pesubavarai meendum solla kettullom.",
    "TEL": "Audio spashatamga ledu—matladevarini malli cheppamani adugutunnam.",
    "KAN": "Awaaz spashatavaagiralilla—maatanaduvavarige matte helalu tiliside.",
    "MAL": "Audio vyakthamalla—samsaarikkunnavarodu veendum parayaan aavashyapettu.",
    "BEN": "Awaaz porishkar chhilo na—boktake abar bolte bola hoyechhe.",
    "PAN": "Awaaz saaf nahi si—bolan wale nu dubara bolan layi keha gaya hai.",
    "ODI": "Awaaz spashta nathila—kahuthiba loka ku punithare kahibaku kuha jaichhi.",
}

TRADE_LOANWORDS: tuple[str, ...] = (
    "rate",
    "quality",
    "transport",
    "advance",
    "dispatch",
    "packing",
    "loading",
    "GST",
    "bill",
    "sample",
    "kilo",
    "quintal",
    "mann",
    "ton",
    "UPI",
    "RTGS",
    "cash",
    "credit",
    "delivery",
    "grade",
)

_LEADING_TAG_RE = re.compile(r"^\s*(?:\([a-zA-Z0-9_\-\s]{1,24}\)\s*)+")


def get_bcp47_code(lang: LanguageCode) -> str:
    """Return BCP-47 language code (gu-IN, hi-IN, mr-IN, en-IN)."""
    return LANGUAGE_SPECS[lang]["bcp47"]


def get_default_speaker(lang: LanguageCode) -> str:
    """Return default Bulbul v3 speaker name for target language."""
    return LANGUAGE_SPECS[lang]["default_speaker"]


def sanitize_model_text(text: str) -> str:
    """Strip leading stage/tone tags (e.g. '(neutral)') and surrounding quotes."""
    cleaned = _LEADING_TAG_RE.sub("", text or "").strip()
    if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in ('"', "'"):
        cleaned = cleaned[1:-1].strip()
    return cleaned


def detect_preserved_terms(text: str) -> list[str]:
    """Identify preserved English commercial trade loanwords in translated text."""
    found: list[str] = []
    lowered = text.lower()
    for word in TRADE_LOANWORDS:
        pattern = rf"\b{re.escape(word.lower())}\b"
        if re.search(pattern, lowered):
            found.append(word)
    return found


def build_trade_messages(
    utterance: str,
    source_lang: LanguageCode,
    target_lang: LanguageCode,
    existing_deal_terms: DealTerms | None = None,
) -> list[dict[str, Any]]:
    """Construct code-mixed Indian trade translation & extraction prompt."""
    src_name = LANGUAGE_SPECS[source_lang]["short_label"]
    tgt_name = LANGUAGE_SPECS[target_lang]["short_label"]
    loanwords = ", ".join(TRADE_LOANWORDS)
    prior_context = ""
    if existing_deal_terms and any(
        [
            existing_deal_terms.item,
            existing_deal_terms.quantity,
            existing_deal_terms.rate,
            existing_deal_terms.transport,
            existing_deal_terms.payment_terms,
        ]
    ):
        prior_context = (
            f"Current deal context so far: item={existing_deal_terms.item}, "
            f"quantity={existing_deal_terms.quantity}, rate={existing_deal_terms.rate}, "
            f"transport={existing_deal_terms.transport}, payment_terms={existing_deal_terms.payment_terms}."
        )

    system_prompt = (
        "You are BoliSetu, an expert Indian B2B & agricultural mandi trade interpreter.\n"
        f"Translate strictly from {src_name} to {tgt_name} in natural, polite spoken trade language.\n"
        "CRITICAL RULES:\n"
        "1. Expect code-mixed Indian speech (Gujlish, Hinglish, Marathish).\n"
        f"2. Preserve English trade loanwords in Latin script verbatim inside translated_text whenever used (e.g. 'rate', 'transport', 'quality'): {loanwords}.\n"
        "3. Never invent, round, or hallucinate quantities, prices, items, or transport responsibilities.\n"
        "4. Extract deal_terms ONLY if explicitly stated in the utterance (use null otherwise), "
        "formatted concisely in English/INR (e.g. item='Onions (Kanda)', quantity='500 kg', rate='₹24/kg', transport='Buyer Transport').\n"
        "5. Do NOT include stage tags like (neutral) or (calm) in translated_text.\n"
        "6. Rate asr_coherence from 0.0 to 1.0 (low if transcript is garbled/nonsense).\n"
        "Return ONLY valid JSON matching:\n"
        "{\n"
        '  "translated_text": "string",\n'
        '  "preserved_terms": ["rate", "transport"],\n'
        '  "deal_terms": {\n'
        '    "item": "string or null",\n'
        '    "quantity": "string or null",\n'
        '    "rate": "string or null",\n'
        '    "transport": "string or null",\n'
        '    "payment_terms": "string or null"\n'
        "  },\n"
        '  "asr_coherence": 0.95\n'
        "}"
    )

    user_prompt = f"{prior_context}\nSpeaker utterance ({src_name}): {utterance}".strip()
    return [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt},
    ]
