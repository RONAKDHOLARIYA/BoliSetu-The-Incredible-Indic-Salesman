"""FastAPI entrypoint serving REST APIs, WebSocket call rooms, and React SPA."""

from __future__ import annotations

import base64
import logging
import uuid
from pathlib import Path

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s [%(name)s] %(message)s")

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import get_provider_status, resolve_effective_api_key, settings
from .models import (
    AudioTelemetry,
    CreateRoomRequest,
    CreateRoomResponse,
    DealTerms,
    DemoScenarioInfo,
    LanguageCode,
    RoleType,
    RoomMode,
    StatusResponse,
)
from .pipeline import TurnPipeline
from .prompts import CALL_START_ANNOUNCEMENTS, CALL_START_SPEECH, LANGUAGE_SPECS
from .providers.demo import DEMO_SCENARIOS, list_demo_scenarios
from .providers.sarvam import SarvamProvider
from .rooms import RoomManager

app = FastAPI(
    title="BoliSetu - The Incredible Indic Salesman",
    version="1.0.0",
    description="Real-time voice-first Indic B2B trade translation built for Scaler x Wispr Flow.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

room_manager = RoomManager()
pipeline = TurnPipeline()


def _resolve_static_dir() -> Path | None:
    app_dir = Path(__file__).resolve().parent
    candidates = [
        app_dir.parent / "static",
        app_dir.parents[1] / "frontend" / "dist",
    ]
    for candidate in candidates:
        if (candidate / "index.html").is_file():
            return candidate
    return None


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "app": "BoliSetu"}


@app.get("/api/status", response_model=StatusResponse)
async def status(override_key: str | None = None) -> StatusResponse:
    provider_status = get_provider_status(override_api_key=override_key)
    return StatusResponse(
        live_ready=bool(provider_status["live_ready"]),
        active_provider=str(provider_status["active_provider"]),
        missing_keys_message=str(provider_status["missing_keys_message"]),
        confidence_threshold=float(provider_status["confidence_threshold"]),
        languages=[
            {
                "code": spec["code"],
                "label": spec["label"],
                "short_label": spec["short_label"],
                "speech_lang": spec["speech_lang"],
                "tier": spec["tier"],
            }
            for spec in LANGUAGE_SPECS.values()
        ],
        call_start_announcements=dict(CALL_START_ANNOUNCEMENTS),
    )


@app.get("/api/demo/scenarios", response_model=list[DemoScenarioInfo])
async def demo_scenarios() -> list[DemoScenarioInfo]:
    return list_demo_scenarios()


@app.post("/api/rooms", response_model=CreateRoomResponse)
async def create_room(req: CreateRoomRequest) -> CreateRoomResponse:
    room = room_manager.create_room(mode=req.mode)
    return CreateRoomResponse(room_id=room.room_id, mode=room.mode)


@app.get("/api/rooms/{room_id}")
async def get_room(room_id: str) -> dict[str, object]:
    room = room_manager.get_room(room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    return {
        "room_id": room.room_id,
        "mode": room.mode,
        "participants": room.snapshot_participants(),
        "deal_terms": room.deal_terms.model_dump(),
        "turn_count": len(room.turns),
    }


@app.websocket("/ws/room/{room_id}")
async def room_websocket(
    websocket: WebSocket,
    room_id: str,
    role: RoleType = "seller",
    language: LanguageCode = "GUJ",
    mode: RoomMode = "two_party",
) -> None:
    await websocket.accept()
    client_id = uuid.uuid4().hex[:8]
    room = await room_manager.join(
        room_id=room_id,
        client_id=client_id,
        websocket=websocket,
        role=role,
        language=language,
        mode=mode,
    )

    announcement_audio_b64: str | None = None
    announcement_audio_mime: str | None = None
    effective_key = resolve_effective_api_key()
    if effective_key:
        try:
            audio_bytes, mime = await SarvamProvider(
                api_key=effective_key, base_url=settings.sarvam_base_url
            ).synthesize(CALL_START_SPEECH[language], language)
            if audio_bytes:
                announcement_audio_b64 = base64.b64encode(audio_bytes).decode("ascii")
                announcement_audio_mime = mime
        except Exception:
            pass

    await websocket.send_json(
        {
            "type": "connected",
            "client_id": client_id,
            "room_id": room.room_id,
            "announcement": CALL_START_ANNOUNCEMENTS[language],
            "announcement_audio_base64": announcement_audio_b64,
            "announcement_audio_mime": announcement_audio_mime,
            "provider_status": get_provider_status(),
        }
    )

    try:
        while True:
            msg = await websocket.receive_json()
            msg_type = msg.get("type", "")

            if msg_type == "ping":
                await websocket.send_json({"type": "pong"})
                continue

            if msg_type == "update_profile":
                participant = room.participants.get(client_id)
                new_role = msg.get("role")
                new_lang = msg.get("language")
                if participant:
                    if new_role in ("seller", "buyer"):
                        participant.role = new_role
                    if new_lang in LANGUAGE_SPECS:
                        participant.language = new_lang
                    await room_manager.broadcast_room_state(room)
                continue

            if msg_type == "reset_deal":
                room.deal_terms = DealTerms()
                room.turns.clear()
                await room_manager.broadcast_room_state(room)
                continue

            if msg_type == "audio_turn":
                if not room.check_rate_limit():
                    await websocket.send_json(
                        {
                            "type": "error",
                            "message": f"Rate limit reached ({settings.max_turns_per_minute} turns/min). Please wait a few seconds.",
                        }
                    )
                    continue

                speaker_role: RoleType = msg.get("speaker_role", role)
                source_lang: LanguageCode = msg.get("source_lang", language)
                target_lang: LanguageCode = msg.get("target_lang", "HIN")
                override_key = msg.get("override_api_key")
                audio_b64 = msg.get("audio_base64", "")
                filename = msg.get("filename", "speech.wav")
                mime_type = msg.get("mime_type", "audio/wav")
                telemetry = AudioTelemetry(**(msg.get("telemetry") or {}))

                try:
                    audio_bytes = base64.b64decode(audio_b64) if audio_b64 else b""
                except Exception:
                    audio_bytes = b""

                async with room.lock:
                    room.active_speaker_role = speaker_role
                    await room_manager.broadcast(
                        room,
                        {
                            "type": "processing",
                            "speaker_role": speaker_role,
                            "source_lang": source_lang,
                            "target_lang": target_lang,
                        },
                    )
                    try:
                        result = await pipeline.process_audio_turn(
                            audio_bytes=audio_bytes,
                            filename=filename,
                            mime_type=mime_type,
                            speaker_role=speaker_role,
                            source_lang=source_lang,
                            target_lang=target_lang,
                            telemetry=telemetry,
                            existing_deal_terms=room.deal_terms,
                            override_api_key=override_key,
                        )
                    finally:
                        room.active_speaker_role = None

                    if result.status == "ok":
                        room.deal_terms = result.deal_terms
                    if result.status in ("ok", "low_confidence"):
                        room.turns.append(result)
                        if len(room.turns) > 50:
                            room.turns = room.turns[-50:]

                    await room_manager.broadcast(
                        room,
                        {
                            "type": "turn_result",
                            "turn": result.model_dump(),
                            "deal_terms": room.deal_terms.model_dump(),
                        },
                    )
                continue

            if msg_type == "text_turn":
                if not room.check_rate_limit():
                    await websocket.send_json(
                        {
                            "type": "error",
                            "message": f"Rate limit reached ({settings.max_turns_per_minute} turns/min).",
                        }
                    )
                    continue

                text = str(msg.get("text", "")).strip()
                speaker_role = msg.get("speaker_role", role)
                source_lang = msg.get("source_lang", language)
                target_lang = msg.get("target_lang", "HIN")
                override_key = msg.get("override_api_key")

                async with room.lock:
                    room.active_speaker_role = speaker_role
                    await room_manager.broadcast(
                        room,
                        {
                            "type": "processing",
                            "speaker_role": speaker_role,
                            "source_lang": source_lang,
                            "target_lang": target_lang,
                        },
                    )
                    try:
                        result = await pipeline.process_text_turn(
                            text=text,
                            speaker_role=speaker_role,
                            source_lang=source_lang,
                            target_lang=target_lang,
                            existing_deal_terms=room.deal_terms,
                            override_api_key=override_key,
                        )
                    finally:
                        room.active_speaker_role = None

                    if result.status == "ok":
                        room.deal_terms = result.deal_terms
                    if result.status in ("ok", "low_confidence"):
                        room.turns.append(result)
                    await room_manager.broadcast(
                        room,
                        {
                            "type": "turn_result",
                            "turn": result.model_dump(),
                            "deal_terms": room.deal_terms.model_dump(),
                        },
                    )
                continue

            if msg_type == "demo_scenario":
                scenario_id = str(msg.get("scenario_id", ""))
                override_key = msg.get("override_api_key")
                scenario_meta = DEMO_SCENARIOS.get(scenario_id)
                async with room.lock:
                    room.active_speaker_role = scenario_meta.speaker_role if scenario_meta else "seller"
                    await room_manager.broadcast(
                        room,
                        {
                            "type": "processing",
                            "speaker_role": room.active_speaker_role,
                            "source_lang": scenario_meta.source_lang if scenario_meta else language,
                            "target_lang": scenario_meta.target_lang if scenario_meta else "HIN",
                        },
                    )
                    try:
                        result = await pipeline.process_demo_scenario(
                            scenario_id=scenario_id,
                            existing_deal_terms=room.deal_terms,
                            override_api_key=override_key,
                        )
                    finally:
                        room.active_speaker_role = None

                    if result.status == "ok":
                        room.deal_terms = result.deal_terms
                    if result.status in ("ok", "low_confidence"):
                        room.turns.append(result)
                    await room_manager.broadcast(
                        room,
                        {
                            "type": "turn_result",
                            "turn": result.model_dump(),
                            "deal_terms": room.deal_terms.model_dump(),
                        },
                    )
                continue

    except WebSocketDisconnect:
        await room_manager.leave(room.room_id, client_id)


static_dir = _resolve_static_dir()
if static_dir is not None:
    assets_dir = static_dir / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")


@app.get("/{full_path:path}")
async def serve_spa(full_path: str):
    """Serve compiled React SPA at / and client-side routes without shadowing /api."""
    if full_path.startswith("api/") or full_path.startswith("ws/"):
        return JSONResponse({"detail": "Not found"}, status_code=404)

    resolved_static = _resolve_static_dir()
    if resolved_static is not None:
        if full_path:
            target = (resolved_static / full_path).resolve()
            if target.is_file() and str(target).startswith(str(resolved_static.resolve())):
                return FileResponse(target)
        return FileResponse(resolved_static / "index.html")

    return JSONResponse(
        {
            "app": "BoliSetu - The Incredible Indic Salesman",
            "message": "Frontend build not found yet. Run `npm run build` in frontend/ or boot via Docker.",
        }
    )
