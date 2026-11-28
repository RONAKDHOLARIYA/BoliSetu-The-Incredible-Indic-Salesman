"""Unit and integration tests for BoliSetu backend, Sarvam adapter, and guardrails."""

from __future__ import annotations

import base64
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_provider_status  # noqa: E402
from app.main import app  # noqa: E402
from app.models import AudioTelemetry, DealTerms  # noqa: E402
from app.pipeline import TurnPipeline, compute_turn_confidence  # noqa: E402
from app.prompts import (  # noqa: E402
    CALL_START_ANNOUNCEMENTS,
    CALL_START_SPEECH,
    LANGUAGE_SPECS,
    RETRY_LISTENER_NOTICES,
    RETRY_SPEAKER_PROMPTS,
    get_bcp47_code,
    get_default_speaker,
    sanitize_model_text,
)
from app.providers.sarvam import SarvamProvider  # noqa: E402


class BoliSetuBackendTests(unittest.IsolatedAsyncioTestCase):
    def test_zero_secret_status_when_env_missing(self) -> None:
        with patch.dict(os.environ, {"SARVAM_API_KEY": ""}, clear=False):
            status = get_provider_status(override_api_key=None)
            self.assertFalse(status["live_ready"])
            self.assertEqual(status["active_provider"], "demo")
            self.assertIn("API key not set", str(status["missing_keys_message"]))

    def test_language_codes_use_bcp47_and_valid_speakers(self) -> None:
        self.assertEqual(get_bcp47_code("ENG"), "en-IN")
        self.assertEqual(get_bcp47_code("GUJ"), "gu-IN")
        self.assertEqual(get_bcp47_code("HIN"), "hi-IN")
        self.assertEqual(get_bcp47_code("MAR"), "mr-IN")
        self.assertEqual(get_bcp47_code("TAM"), "ta-IN")
        self.assertEqual(get_bcp47_code("ODI"), "od-IN")
        self.assertEqual(get_default_speaker("HIN"), "shubh")
        self.assertEqual(len(LANGUAGE_SPECS), 11)
        for code in LANGUAGE_SPECS:
            self.assertIn(code, CALL_START_ANNOUNCEMENTS)
            self.assertIn(code, CALL_START_SPEECH)
            self.assertIn(code, RETRY_SPEAKER_PROMPTS)
            self.assertIn(code, RETRY_LISTENER_NOTICES)

    def test_sanitize_model_text_strips_leading_tags(self) -> None:
        self.assertEqual(sanitize_model_text("(neutral) Mujhe 500 kilo pyaz chahiye."), "Mujhe 500 kilo pyaz chahiye.")
        self.assertEqual(sanitize_model_text("(calm) (warmly) 'Rate 24 rupaye kilo'"), "Rate 24 rupaye kilo")

    def test_low_confidence_score_triggers_under_noise(self) -> None:
        conf, reasons = compute_turn_confidence(
            transcript="kanda",
            telemetry=AudioTelemetry(rms=0.04, peak=0.3, snr_db=3.5, duration_ms=1200),
            provider_confidence=0.92,
        )
        self.assertLess(conf, 0.75)
        self.assertTrue(any("noise" in r.lower() for r in reasons))

    async def test_demo_scenarios_merge_deal_terms_and_halt_noise(self) -> None:
        pipeline = TurnPipeline(confidence_threshold=0.75)
        terms = DealTerms()

        t1 = await pipeline.process_demo_scenario(scenario_id="turn_1_farmer_guj", existing_deal_terms=terms)
        self.assertEqual(t1.status, "ok")
        self.assertEqual(t1.deal_terms.quantity, "500 kg")
        terms = t1.deal_terms

        t2 = await pipeline.process_demo_scenario(scenario_id="turn_2_buyer_hin_codemix", existing_deal_terms=terms)
        self.assertEqual(t2.status, "ok")
        self.assertIn("transport", t2.preserved_terms)
        terms = t2.deal_terms

        t3 = await pipeline.process_demo_scenario(scenario_id="turn_3_farmer_negotiation", existing_deal_terms=terms)
        self.assertEqual(t3.status, "ok")
        self.assertEqual(t3.deal_terms.rate, "₹24/kg")
        self.assertEqual(t3.deal_terms.transport, "Buyer Transport")
        self.assertEqual(t3.deal_terms.quantity, "500 kg")

        t4 = await pipeline.process_demo_scenario(scenario_id="turn_4_noisy_tractor", existing_deal_terms=t3.deal_terms)
        self.assertEqual(t4.status, "low_confidence")
        self.assertEqual(t4.translated_text, "")
        self.assertIsNotNone(t4.retry_prompt_text)
        self.assertIsNotNone(t4.listener_notice_text)

    async def test_sarvam_provider_pipeline_with_mocked_http(self) -> None:
        provider = SarvamProvider(api_key="test-key-123", base_url="https://api.sarvam.ai")
        wav_b64 = base64.b64encode(b"RIFFWAVEBYTES").decode("ascii")

        def make_resp(status_code: int, json_data=None):
            resp = MagicMock()
            resp.status_code = status_code
            resp.json.return_value = json_data
            resp.text = ""
            return resp

        mock_client = AsyncMock()
        mock_client.post.side_effect = [
            make_resp(200, json_data={"transcript": "Maare 500 kilo kanda vechva chhe", "language_probability": 0.93, "language_code": "gu-IN"}),
            make_resp(
                200,
                json_data={
                    "choices": [
                        {
                            "message": {
                                "content": '{"translated_text": "(calm) Mujhe 500 kilo pyaz bechna hai", "preserved_terms": ["kilo"], "deal_terms": {"item": "Onions", "quantity": "500 kg", "rate": null, "transport": null, "payment_terms": null}, "asr_coherence": 0.96}'
                            }
                        }
                    ]
                },
            ),
            make_resp(200, json_data={"audios": [wav_b64]}),
        ]

        with patch("app.providers.sarvam.httpx.AsyncClient") as client_cls:
            client_cls.return_value.__aenter__.return_value = mock_client
            stt = await provider.transcribe(b"WAVDATA", "clip.wav", "audio/wav", "GUJ")
            self.assertEqual(stt.raw_language, "gu-IN")
            self.assertEqual(stt.provider_confidence, 0.93)
            tx = await provider.translate_and_extract(stt.text, "GUJ", "HIN")
            self.assertEqual(tx.translated_text, "Mujhe 500 kilo pyaz bechna hai")
            self.assertEqual(tx.deal_terms.quantity, "500 kg")
            audio, mime = await provider.synthesize(tx.translated_text, "HIN")
            self.assertEqual(audio, b"RIFFWAVEBYTES")
            self.assertEqual(mime, "audio/wav")

    def test_rest_and_websocket_demo_flow(self) -> None:
        client = TestClient(app)
        health = client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json()["status"], "ok")

        room_resp = client.post("/api/rooms", json={"mode": "single_device", "role": "seller", "language": "GUJ", "counterpart_language": "HIN"})
        self.assertEqual(room_resp.status_code, 200)
        room_id = room_resp.json()["room_id"]

        with client.websocket_connect(f"/ws/room/{room_id}?role=seller&language=GUJ&mode=single_device") as ws:
            connected = ws.receive_json()
            self.assertEqual(connected["type"], "room_state")
            welcome = ws.receive_json()
            self.assertEqual(welcome["type"], "connected")

            ws.send_json({"type": "demo_scenario", "scenario_id": "turn_1_farmer_guj"})
            processing = ws.receive_json()
            self.assertEqual(processing["type"], "processing")
            turn_msg = ws.receive_json()
            self.assertEqual(turn_msg["type"], "turn_result")
            self.assertEqual(turn_msg["turn"]["status"], "ok")
            self.assertEqual(turn_msg["deal_terms"]["quantity"], "500 kg")


if __name__ == "__main__":
    unittest.main()
