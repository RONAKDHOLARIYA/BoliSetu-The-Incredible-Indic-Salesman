"""In-memory WebSocket room manager supporting 2-party & single-device call modes."""

from __future__ import annotations

import asyncio
import random
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Any

from fastapi import WebSocket

from .config import settings
from .models import DealTerms, LanguageCode, RoleType, RoomMode, TurnResult


@dataclass
class Participant:
    """Connected WebSocket participant inside a BoliSetu room."""

    client_id: str
    websocket: WebSocket
    role: RoleType
    language: LanguageCode


@dataclass
class CallRoom:
    """Room state including participants, cumulative deal terms, and rate limits."""

    room_id: str
    mode: RoomMode = "two_party"
    participants: dict[str, Participant] = field(default_factory=dict)
    deal_terms: DealTerms = field(default_factory=DealTerms)
    turns: list[TurnResult] = field(default_factory=list)
    active_speaker_role: RoleType | None = None
    turn_timestamps: deque[float] = field(default_factory=deque)
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    def check_rate_limit(self) -> bool:
        """Allow up to max_turns_per_minute turns per room to protect live API keys."""
        now = time.monotonic()
        while self.turn_timestamps and now - self.turn_timestamps[0] > 60.0:
            self.turn_timestamps.popleft()
        if len(self.turn_timestamps) >= settings.max_turns_per_minute:
            return False
        self.turn_timestamps.append(now)
        return True

    def snapshot_participants(self) -> list[dict[str, str]]:
        return [
            {"client_id": p.client_id, "role": p.role, "language": p.language}
            for p in self.participants.values()
        ]


class RoomManager:
    """Manages active call rooms and broadcasts state/turn events over WebSockets."""

    def __init__(self) -> None:
        self._rooms: dict[str, CallRoom] = {}

    def create_room(self, mode: RoomMode = "two_party") -> CallRoom:
        for _ in range(40):
            code = f"{random.randint(1000, 9999)}"
            if code not in self._rooms:
                room = CallRoom(room_id=code, mode=mode)
                self._rooms[code] = room
                return room
        code = f"{random.randint(10000, 99999)}"
        room = CallRoom(room_id=code, mode=mode)
        self._rooms[code] = room
        return room

    def get_or_create_room(self, room_id: str, mode: RoomMode = "two_party") -> CallRoom:
        normalized = room_id.strip()
        if normalized not in self._rooms:
            self._rooms[normalized] = CallRoom(room_id=normalized, mode=mode)
        return self._rooms[normalized]

    def get_room(self, room_id: str) -> CallRoom | None:
        return self._rooms.get(room_id.strip())

    async def join(
        self,
        room_id: str,
        client_id: str,
        websocket: WebSocket,
        role: RoleType,
        language: LanguageCode,
        mode: RoomMode = "two_party",
    ) -> CallRoom:
        room = self.get_or_create_room(room_id, mode=mode)
        room.mode = mode
        room.participants[client_id] = Participant(
            client_id=client_id,
            websocket=websocket,
            role=role,
            language=language,
        )
        await self.broadcast_room_state(room)
        return room

    async def leave(self, room_id: str, client_id: str) -> None:
        room = self._rooms.get(room_id)
        if not room:
            return
        room.participants.pop(client_id, None)
        if not room.participants:
            # Keep empty room briefly only if turns exist; remove stale rooms cleanly.
            if not room.turns:
                self._rooms.pop(room_id, None)
            return
        await self.broadcast_room_state(room)

    async def broadcast(self, room: CallRoom, payload: dict[str, Any]) -> None:
        stale_ids: list[str] = []
        for cid, participant in list(room.participants.items()):
            try:
                await participant.websocket.send_json(payload)
            except Exception:
                stale_ids.append(cid)
        for cid in stale_ids:
            room.participants.pop(cid, None)

    async def broadcast_room_state(self, room: CallRoom) -> None:
        await self.broadcast(
            room,
            {
                "type": "room_state",
                "room_id": room.room_id,
                "mode": room.mode,
                "participants": room.snapshot_participants(),
                "deal_terms": room.deal_terms.model_dump(),
                "active_speaker_role": room.active_speaker_role,
                "turns": [t.model_dump() for t in room.turns[-20:]],
            },
        )
