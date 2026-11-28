import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Copy,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Settings,
  Users,
} from "lucide-react";
import { FilteredAudioCapture, type NoiseMetrics } from "./audio/noiseFilter";
import { DemoControls } from "./components/DemoControls";
import { DealTermsBar } from "./components/DealTermsBar";
import { NoiseMeter } from "./components/NoiseMeter";
import { SettingsModal } from "./components/SettingsModal";
import { SetupScreen } from "./components/SetupScreen";
import { SplitTranscript } from "./components/SplitTranscript";
import { useCallRoom } from "./hooks/useCallRoom";
import type {
  CaptureMode,
  DemoScenarioInfo,
  LanguageCode,
  LanguageOption,
  RoleType,
  RoomMode,
  StatusPayload,
} from "./types";

const FALLBACK_LANGUAGES: LanguageOption[] = [
  { code: "GUJ", label: "ગુજરાતી (Gujarati)", short_label: "Gujarati", speech_lang: "gu-IN", tier: "Flagship" },
  { code: "HIN", label: "हिन्दी (Hindi)", short_label: "Hindi", speech_lang: "hi-IN", tier: "Flagship" },
  { code: "MAR", label: "मराठी (Marathi)", short_label: "Marathi", speech_lang: "mr-IN", tier: "Flagship" },
  { code: "ENG", label: "English (India)", short_label: "English (IN)", speech_lang: "en-IN", tier: "Flagship" },
  { code: "TAM", label: "தமிழ் (Tamil)", short_label: "Tamil", speech_lang: "ta-IN", tier: "Flagship" },
  { code: "TEL", label: "తెలుగు (Telugu)", short_label: "Telugu", speech_lang: "te-IN", tier: "Flagship" },
  { code: "KAN", label: "ಕನ್ನಡ (Kannada)", short_label: "Kannada", speech_lang: "kn-IN", tier: "Flagship" },
  { code: "MAL", label: "മലയാളം (Malayalam)", short_label: "Malayalam", speech_lang: "ml-IN", tier: "Flagship" },
  { code: "BEN", label: "বাংলা (Bengali)", short_label: "Bengali", speech_lang: "bn-IN", tier: "Flagship" },
  { code: "PAN", label: "ਪੰਜਾਬੀ (Punjabi)", short_label: "Punjabi", speech_lang: "pa-IN", tier: "Flagship" },
  { code: "ODI", label: "ଓଡ଼ିଆ (Odia)", short_label: "Odia", speech_lang: "or-IN", tier: "Flagship" },
];

export default function App() {
  const [statusData, setStatusData] = useState<StatusPayload | null>(null);
  const [scenarios, setScenarios] = useState<DemoScenarioInfo[]>([]);
  const [sessionApiKey, setSessionApiKey] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [role, setRole] = useState<RoleType>("seller");
  const [myLanguage, setMyLanguage] = useState<LanguageCode>("GUJ");
  const [counterpartLanguage, setCounterpartLanguage] = useState<LanguageCode>("HIN");
  const [mode, setMode] = useState<RoomMode>("two_party");
  const [roomId, setRoomId] = useState<string | null>(null);

  const [captureMode, setCaptureMode] = useState<CaptureMode>("auto_vad");
  const [noiseFilterEnabled, setNoiseFilterEnabled] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [noiseMetrics, setNoiseMetrics] = useState<NoiseMetrics | null>(null);
  const [uiNotice, setUiNotice] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const captureRef = useRef<FilteredAudioCapture | null>(null);
  const isRecordingRef = useRef(false);
  isRecordingRef.current = isRecording;

  useEffect(() => {
    document.title = roomId
      ? `Room ${roomId} · BoliSetu`
      : "BoliSetu - The Incredible Indic Salesman";
  }, [roomId]);

  useEffect(() => {
    const loadMetadata = async () => {
      try {
        const [statusResp, demoResp] = await Promise.all([
          fetch("/api/status"),
          fetch("/api/demo/scenarios"),
        ]);
        if (statusResp.ok) {
          setStatusData(await statusResp.json());
        }
        if (demoResp.ok) {
          setScenarios(await demoResp.json());
        }
      } catch {
        // Non-fatal during dev server startup
      }
    };
    void loadMetadata();
  }, []);

  const liveReady = Boolean(statusData?.live_ready) || Boolean(sessionApiKey.trim());
  const confidenceThreshold = statusData?.confidence_threshold ?? 0.75;
  const languages = statusData?.languages?.length ? statusData.languages : FALLBACK_LANGUAGES;

  const {
    connected,
    announcement,
    processingSpeaker,
    turns,
    dealTerms,
    participants,
    roomError,
    sendProfileUpdate,
    sendAudioTurn,
    sendTextTurn,
    triggerDemoScenario,
    resetDeal,
  } = useCallRoom({
    roomId,
    role,
    language: myLanguage,
    mode,
    overrideApiKey: sessionApiKey,
  });

  const stopRecordingAndSend = useCallback(() => {
    if (!captureRef.current || !isRecordingRef.current) return;
    const clip = captureRef.current.stopAndEncode();
    setIsRecording(false);
    setNoiseMetrics(null);

    if (!liveReady) {
      setUiNotice(
        statusData?.missing_keys_message ||
          "API key not set. Add SARVAM_API_KEY in .env (or Settings) for live voice calls, or use Interactive Demo Mode below."
      );
      return;
    }

    sendAudioTurn({
      audioBase64: clip.audioBase64,
      filename: clip.filename,
      mimeType: clip.mimeType,
      speakerRole: role,
      sourceLang: myLanguage,
      targetLang: counterpartLanguage,
      telemetry: clip.telemetry,
    });
  }, [counterpartLanguage, liveReady, myLanguage, role, sendAudioTurn, statusData?.missing_keys_message]);

  const startRecording = useCallback(async () => {
    if (processingSpeaker !== null || isRecordingRef.current) return;
    setUiNotice(
      liveReady
        ? null
        : "API key not set — visualizing live noise-filtered waveform locally. Use Interactive Demo Mode below or add a key in Settings."
    );

    try {
      const capture = new FilteredAudioCapture();
      captureRef.current = capture;
      await capture.start({
        noiseFilterEnabled,
        autoVadEnabled: captureMode === "auto_vad",
        onMetrics: (m) => setNoiseMetrics(m),
        onAutoStop: () => stopRecordingAndSend(),
      });
      setIsRecording(true);
    } catch {
      setUiNotice("Microphone access denied or unavailable. Check browser permissions or use Demo Controls below.");
      setIsRecording(false);
    }
  }, [captureMode, liveReady, noiseFilterEnabled, processingSpeaker, stopRecordingAndSend]);

  useEffect(() => {
    return () => {
      captureRef.current?.stopMediaOnly();
    };
  }, []);

  const handleToggleFilter = () => {
    const next = !noiseFilterEnabled;
    setNoiseFilterEnabled(next);
    captureRef.current?.setNoiseFilter(next);
  };

  const handleStartNewCall = async () => {
    try {
      const resp = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          role,
          language: myLanguage,
          counterpart_language: counterpartLanguage,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        setRoomId(data.room_id);
        return;
      }
    } catch {
      // Fallback room code if offline
    }
    setRoomId(String(Math.floor(1000 + Math.random() * 9000)));
  };

  const handleTryDemoCall = async () => {
    setMode("single_device");
    setRole("seller");
    setMyLanguage("GUJ");
    setCounterpartLanguage("HIN");
    try {
      const resp = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "single_device",
          role: "seller",
          language: "GUJ",
          counterpart_language: "HIN",
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        setRoomId(data.room_id);
        return;
      }
    } catch {
      // ignore
    }
    setRoomId("4821");
  };

  const handleSwapSingleDeviceSpeaker = (nextRole: RoleType) => {
    setRole(nextRole);
    const nextLang = nextRole === "seller" ? "GUJ" : "HIN";
    const nextTarget = nextRole === "seller" ? "HIN" : "GUJ";
    setMyLanguage(nextLang);
    setCounterpartLanguage(nextTarget);
    sendProfileUpdate(nextRole, nextLang);
  };

  const handleCopyRoomCode = async () => {
    if (!roomId || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(roomId);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (!roomId) {
    return (
      <>
        <SetupScreen
          languages={languages}
          role={role}
          myLanguage={myLanguage}
          counterpartLanguage={counterpartLanguage}
          mode={mode}
          liveReady={liveReady}
          onChangeRole={setRole}
          onChangeMyLanguage={setMyLanguage}
          onChangeCounterpartLanguage={setCounterpartLanguage}
          onChangeMode={setMode}
          onStartNewCall={() => void handleStartNewCall()}
          onJoinRoom={(code) => setRoomId(code)}
          onTryDemoCall={() => void handleTryDemoCall()}
          onOpenSettings={() => setSettingsOpen(true)}
        />
        <SettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          sessionApiKey={sessionApiKey}
          onSaveSessionApiKey={setSessionApiKey}
          serverLiveReady={Boolean(statusData?.live_ready)}
          confidenceThreshold={confidenceThreshold}
        />
      </>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      {/* Centralized non-intrusive live region for screen readers */}
      <div aria-live="polite" className="visually-hidden">
        {announcement || uiNotice || ""}
      </div>
      <div aria-live="assertive" className="visually-hidden">
        {roomError || ""}
      </div>

      {/* Header Bar */}
      <header className="border-b border-slate-800 bg-slate-900/95 px-3 py-2.5">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-extrabold text-white">BoliSetu</span>
            <button
              type="button"
              onClick={() => void handleCopyRoomCode()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs font-bold text-amber-300 hover:border-amber-400"
              aria-label={`Copy room code ${roomId}`}
            >
              Room {roomId}
              <Copy className="h-3 w-3" aria-hidden="true" />
              {copiedCode && <span className="text-[10px] text-emerald-300">Copied</span>}
            </button>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                connected
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-rose-500/15 text-rose-300"
              }`}
            >
              <Radio className="h-3 w-3" aria-hidden="true" />
              {connected ? "Connected" : "Reconnecting"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
              <Users className="h-3 w-3" aria-hidden="true" />
              {participants.length || 1}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                liveReady
                  ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40"
                  : "bg-amber-500/15 text-amber-200 ring-1 ring-amber-500/40"
              }`}
            >
              {liveReady ? "Live Voice Ready" : "Key Not Set · Demo Mode"}
            </span>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open settings"
              className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                captureRef.current?.stopMediaOnly();
                setIsRecording(false);
                setRoomId(null);
              }}
              aria-label="Leave call"
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-500"
            >
              <PhoneOff className="h-3.5 w-3.5" aria-hidden="true" />
              End
            </button>
          </div>
        </div>
      </header>

      {/* Pinned Deal Terms Bar */}
      <DealTermsBar dealTerms={dealTerms} onReset={resetDeal} />

      <main className="flex flex-1 flex-col gap-3 px-3 py-3">
        {/* Call Announcement / Key Warning Banners */}
        {announcement && (
          <div className="mx-auto w-full max-w-4xl rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-200">
            <strong className="font-semibold">Call Prompt:</strong> “{announcement}”
          </div>
        )}

        {(uiNotice || roomError) && (
          <div
            role="alert"
            className="mx-auto flex w-full max-w-4xl items-start justify-between gap-2 rounded-xl border border-amber-500/50 bg-amber-500/15 px-3 py-2 text-xs text-amber-100"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
              <span>{roomError || uiNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setUiNotice(null)}
              className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Single-Device Dual-Role Toggle */}
        {mode === "single_device" && (
          <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs">
            <span className="font-semibold text-slate-300">Single-Device Speaker Toggle:</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSwapSingleDeviceSpeaker("seller")}
                className={`rounded-lg px-3 py-1 font-bold transition ${
                  role === "seller"
                    ? "bg-amber-500 text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                Speak as Seller (GUJ)
              </button>
              <button
                type="button"
                onClick={() => handleSwapSingleDeviceSpeaker("buyer")}
                className={`rounded-lg px-3 py-1 font-bold transition ${
                  role === "buyer"
                    ? "bg-sky-500 text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                Speak as Buyer (HIN)
              </button>
            </div>
          </div>
        )}

        {/* Real-time Web Audio Noise Filter Meter */}
        <div className="mx-auto w-full max-w-4xl">
          <NoiseMeter
            metrics={noiseMetrics}
            filterEnabled={noiseFilterEnabled}
            onToggleFilter={handleToggleFilter}
            isRecording={isRecording}
          />
        </div>

        {/* Split Screen Call UI */}
        <SplitTranscript
          turns={turns}
          myRole={role}
          myLanguage={myLanguage}
          counterpartLanguage={counterpartLanguage}
          mode={mode}
          processingSpeaker={processingSpeaker}
          isRecording={isRecording}
          confidenceThreshold={confidenceThreshold}
        />

        {/* Zero-Key Interactive Demo Scenarios & Text Turn Fallback */}
        <DemoControls
          scenarios={scenarios}
          disabled={processingSpeaker !== null || isRecording}
          liveReady={liveReady}
          onTriggerScenario={triggerDemoScenario}
          onSendTextTurn={(text) =>
            sendTextTurn({
              text,
              speakerRole: role,
              sourceLang: myLanguage,
              targetLang: counterpartLanguage,
            })
          }
        />
      </main>

      {/* Footer Mic & Language Controls */}
      <footer className="sticky bottom-0 border-t border-slate-800 bg-slate-900/95 px-3 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="call-my-lang" className="visually-hidden">
              Your spoken language
            </label>
            <select
              id="call-my-lang"
              value={myLanguage}
              onChange={(e) => {
                const next = e.target.value as LanguageCode;
                setMyLanguage(next);
                sendProfileUpdate(role, next);
              }}
              className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs font-semibold text-white"
            >
              {languages.map((l) => (
                <option key={l.code} value={l.code}>
                  Speak: {l.short_label}
                </option>
              ))}
            </select>

            <label htmlFor="call-target-lang" className="visually-hidden">
              Translate to language
            </label>
            <select
              id="call-target-lang"
              value={counterpartLanguage}
              onChange={(e) => setCounterpartLanguage(e.target.value as LanguageCode)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs font-semibold text-white"
            >
              {languages.map((l) => (
                <option key={l.code} value={l.code}>
                  To: {l.short_label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setCaptureMode((m) => (m === "auto_vad" ? "push_to_talk" : "auto_vad"))
              }
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              {captureMode === "auto_vad" ? "Mode: Auto-VAD" : "Mode: Push-to-Talk"}
            </button>

            {captureMode === "auto_vad" ? (
              <button
                type="button"
                disabled={processingSpeaker !== null}
                onClick={() => {
                  if (isRecording) {
                    stopRecordingAndSend();
                  } else {
                    void startRecording();
                  }
                }}
                className={`inline-flex items-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-extrabold shadow-lg transition disabled:opacity-45 ${
                  isRecording
                    ? "bg-rose-500 text-white hover:bg-rose-400"
                    : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                }`}
              >
                {isRecording ? (
                  <>
                    <MicOff className="h-4 w-4" aria-hidden="true" />
                    Stop &amp; Send
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    Tap to Speak
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={processingSpeaker !== null}
                onPointerDown={() => void startRecording()}
                onPointerUp={() => stopRecordingAndSend()}
                onPointerCancel={() => stopRecordingAndSend()}
                className={`inline-flex select-none items-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-extrabold shadow-lg transition disabled:opacity-45 ${
                  isRecording
                    ? "bg-rose-500 text-white"
                    : "bg-amber-500 text-slate-950 hover:bg-amber-400"
                }`}
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                {isRecording ? "Release to Send…" : "Hold to Talk"}
              </button>
            )}
          </div>
        </div>
      </footer>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        sessionApiKey={sessionApiKey}
        onSaveSessionApiKey={setSessionApiKey}
        serverLiveReady={Boolean(statusData?.live_ready)}
        confidenceThreshold={confidenceThreshold}
      />
    </div>
  );
}
