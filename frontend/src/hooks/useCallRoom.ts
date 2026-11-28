import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AudioTelemetry,
  DealTerms,
  LanguageCode,
  ParticipantInfo,
  RoleType,
  RoomMode,
  TurnResult,
} from "../types";
import { playBase64Audio, playConnectChime, playLowConfidenceChime, speakFallback } from "../audio/soundCues";

interface UseCallRoomOptions {
  roomId: string | null;
  role: RoleType;
  language: LanguageCode;
  mode: RoomMode;
  overrideApiKey: string;
}

const EMPTY_DEAL_TERMS: DealTerms = {
  item: null,
  quantity: null,
  rate: null,
  transport: null,
  payment_terms: null,
  raw_highlights: [],
};

export function useCallRoom({
  roomId,
  role,
  language,
  mode,
  overrideApiKey,
}: UseCallRoomOptions) {
  const [connected, setConnected] = useState(false);
  const [announcement, setAnnouncement] = useState<string>("");
  const [processingSpeaker, setProcessingSpeaker] = useState<RoleType | null>(null);
  const [turns, setTurns] = useState<TurnResult[]>([]);
  const [dealTerms, setDealTerms] = useState<DealTerms>(EMPTY_DEAL_TERMS);
  const [participants, setParticipants] = useState<ParticipantInfo[]>([]);
  const [roomError, setRoomError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const roleRef = useRef(role);
  const langRef = useRef(language);
  const modeRef = useRef(mode);

  roleRef.current = role;
  langRef.current = language;
  modeRef.current = mode;

  const handleTurnAudio = useCallback(async (turn: TurnResult) => {
    const activeRole = roleRef.current;
    const isSingleDevice = modeRef.current === "single_device";

    if (turn.status === "low_confidence") {
      if (isSingleDevice || turn.speaker_role === activeRole) {
        playLowConfidenceChime();
        if (turn.retry_audio_base64) {
          await playBase64Audio(turn.retry_audio_base64, turn.retry_audio_mime || "audio/wav");
        } else if (turn.retry_prompt_text) {
          speakFallback(turn.retry_prompt_text, turn.source_lang);
        }
      }
      return;
    }

    if (turn.status === "ok" && (isSingleDevice || turn.speaker_role !== activeRole)) {
      if (turn.audio_base64) {
        await playBase64Audio(turn.audio_base64, turn.audio_mime || "audio/wav");
      } else if (turn.translated_text) {
        speakFallback(turn.translated_text, turn.target_lang);
      }
    }
  }, []);

  useEffect(() => {
    if (!roomId) {
      setConnected(false);
      return;
    }

    let closedIntentionally = false;
    let pingTimer: number | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const params = new URLSearchParams({
        role: roleRef.current,
        language: langRef.current,
        mode: modeRef.current,
      });
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/room/${encodeURIComponent(roomId)}?${params}`);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        setRoomError(null);
        playConnectChime();
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === "connected") {
            setAnnouncement(data.announcement || "");
            if (data.announcement_audio_base64) {
              void playBase64Audio(
                data.announcement_audio_base64,
                data.announcement_audio_mime || "audio/wav"
              );
            } else if (data.announcement) {
              speakFallback(data.announcement, langRef.current);
            }
          } else if (data.type === "room_state") {
            setParticipants(data.participants || []);
            setDealTerms(data.deal_terms || EMPTY_DEAL_TERMS);
            if (Array.isArray(data.turns)) {
              setTurns(data.turns);
            }
          } else if (data.type === "processing") {
            setProcessingSpeaker(data.speaker_role || "seller");
          } else if (data.type === "turn_result") {
            setProcessingSpeaker(null);
            if (data.deal_terms) {
              setDealTerms(data.deal_terms);
            }
            if (data.turn) {
              const turn: TurnResult = data.turn;
              setTurns((prev) => [...prev.slice(-24), turn]);
              void handleTurnAudio(turn);
            }
          } else if (data.type === "error") {
            setProcessingSpeaker(null);
            setRoomError(data.message || "Room error");
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        setConnected(false);
        setProcessingSpeaker(null);
        if (pingTimer !== null) clearInterval(pingTimer);
        if (!closedIntentionally) {
          reconnectTimer = window.setTimeout(connect, 2200);
        }
      };

      ws.onerror = () => {
        setRoomError("Connection interrupted. Reconnecting…");
      };
    };

    connect();

    return () => {
      closedIntentionally = true;
      if (pingTimer !== null) clearInterval(pingTimer);
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [roomId, handleTurnAudio]);

  const sendProfileUpdate = useCallback((nextRole: RoleType, nextLang: LanguageCode) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "update_profile",
          role: nextRole,
          language: nextLang,
        })
      );
    }
  }, []);

  const sendAudioTurn = useCallback(
    (payload: {
      audioBase64: string;
      filename: string;
      mimeType: string;
      speakerRole: RoleType;
      sourceLang: LanguageCode;
      targetLang: LanguageCode;
      telemetry: AudioTelemetry;
    }) => {
      if (wsRef.current?.readyState !== WebSocket.OPEN) {
        setRoomError("Not connected to call room yet.");
        return;
      }
      wsRef.current.send(
        JSON.stringify({
          type: "audio_turn",
          audio_base64: payload.audioBase64,
          filename: payload.filename,
          mime_type: payload.mimeType,
          speaker_role: payload.speakerRole,
          source_lang: payload.sourceLang,
          target_lang: payload.targetLang,
          telemetry: payload.telemetry,
          override_api_key: overrideApiKey || undefined,
        })
      );
    },
    [overrideApiKey]
  );

  const sendTextTurn = useCallback(
    (payload: {
      text: string;
      speakerRole: RoleType;
      sourceLang: LanguageCode;
      targetLang: LanguageCode;
    }) => {
      if (wsRef.current?.readyState !== WebSocket.OPEN || !payload.text.trim()) return;
      wsRef.current.send(
        JSON.stringify({
          type: "text_turn",
          text: payload.text.trim(),
          speaker_role: payload.speakerRole,
          source_lang: payload.sourceLang,
          target_lang: payload.targetLang,
          override_api_key: overrideApiKey || undefined,
        })
      );
    },
    [overrideApiKey]
  );

  const triggerDemoScenario = useCallback(
    (scenarioId: string) => {
      if (wsRef.current?.readyState !== WebSocket.OPEN) return;
      wsRef.current.send(
        JSON.stringify({
          type: "demo_scenario",
          scenario_id: scenarioId,
          override_api_key: overrideApiKey || undefined,
        })
      );
    },
    [overrideApiKey]
  );

  const resetDeal = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "reset_deal" }));
    }
  }, []);

  return {
    connected,
    announcement,
    processingSpeaker,
    turns,
    dealTerms,
    participants,
    roomError,
    setRoomError,
    sendProfileUpdate,
    sendAudioTurn,
    sendTextTurn,
    triggerDemoScenario,
    resetDeal,
  };
}
