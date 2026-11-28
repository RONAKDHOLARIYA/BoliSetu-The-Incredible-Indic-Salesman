import { Volume2, HelpCircle, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { LanguageCode, RoleType, RoomMode, TurnResult } from "../types";
import { playBase64Audio, speakFallback } from "../audio/soundCues";
import { ProcessingWave } from "./ProcessingWave";

interface SplitTranscriptProps {
  turns: TurnResult[];
  myRole: RoleType;
  myLanguage: LanguageCode;
  counterpartLanguage: LanguageCode;
  mode: RoomMode;
  processingSpeaker: RoleType | null;
  isRecording: boolean;
  confidenceThreshold: number;
}

function renderHighlightedText(text: string, preservedTerms: string[]) {
  if (!text) return null;
  if (!preservedTerms.length) return text;

  const escaped = preservedTerms
    .filter((t) => t.trim().length > 1)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!escaped.length) return text;

  const regex = new RegExp(`\\b(${escaped.join("|")})\\b`, "gi");
  const parts = text.split(regex);
  const lowerSet = new Set(preservedTerms.map((t) => t.toLowerCase()));

  return parts.map((part, idx) =>
    lowerSet.has(part.toLowerCase()) ? (
      <mark
        key={`${part}-${idx}`}
        className="mx-0.5 rounded bg-amber-400/25 px-1.5 py-0.5 font-semibold text-amber-200 ring-1 ring-amber-400/40"
      >
        {part}
      </mark>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

export function SplitTranscript({
  turns,
  myRole,
  myLanguage,
  counterpartLanguage,
  mode,
  processingSpeaker,
  isRecording,
  confidenceThreshold,
}: SplitTranscriptProps) {
  const latestTurn = turns[turns.length - 1] || null;

  // In two-party mode, Top shows counterpart's speech translated for you;
  // Bottom shows your own speech. In single-device simulator mode, Top shows
  // the translated counterpart view and Bottom shows the speaker's original utterance.
  const counterpartTurn =
    mode === "single_device"
      ? latestTurn
      : [...turns].reverse().find((t) => t.speaker_role !== myRole) || null;

  const myTurn =
    mode === "single_device"
      ? latestTurn
      : [...turns].reverse().find((t) => t.speaker_role === myRole) || null;

  const handleReplay = (turn: TurnResult) => {
    if (turn.audio_base64) {
      void playBase64Audio(turn.audio_base64, turn.audio_mime || "audio/wav");
    } else if (turn.translated_text) {
      speakFallback(turn.translated_text, turn.target_lang);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-3">
      {/* TOP HALF: Counterpart Translated Speech */}
      <section
        aria-label="Counterpart Translated Speech"
        className="flex min-h-[168px] flex-1 flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-sky-500/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
              {mode === "single_device" && counterpartTurn
                ? `Translated Output (${counterpartTurn.target_lang})`
                : `Other Person (${counterpartLanguage})`}
            </span>
            {counterpartTurn && counterpartTurn.status === "ok" && (
              <span className="text-[11px] text-slate-400">
                via {counterpartTurn.provider} · {counterpartTurn.latency_ms} ms
              </span>
            )}
          </div>

          {counterpartTurn && counterpartTurn.status === "ok" && counterpartTurn.translated_text && (
            <button
              type="button"
              onClick={() => handleReplay(counterpartTurn)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
              aria-label="Replay translated audio"
            >
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              Replay Audio
            </button>
          )}
        </div>

        <div className="my-3 flex-1">
          {!counterpartTurn ? (
            <p className="text-base text-slate-400">
              Waiting for the other party’s translated trade message…
            </p>
          ) : counterpartTurn.status === "low_confidence" ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-amber-200">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold">
                  {counterpartTurn.listener_notice_text || "Audio was unclear—asking speaker to repeat."}
                </p>
                <p className="mt-0.5 text-xs text-amber-300/80">
                  Translation halted to prevent hallucinated rates or quantities.
                </p>
              </div>
            </div>
          ) : counterpartTurn.status === "error" ? (
            <p className="text-sm text-rose-300">{counterpartTurn.error_message || "Turn error."}</p>
          ) : (
            <p className="text-xl font-semibold leading-relaxed text-white sm:text-2xl">
              {renderHighlightedText(counterpartTurn.translated_text, counterpartTurn.preserved_terms)}
            </p>
          )}
        </div>

        {counterpartTurn?.preserved_terms && counterpartTurn.preserved_terms.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2">
            <span className="text-[11px] text-slate-400">Preserved trade terms:</span>
            {counterpartTurn.preserved_terms.map((term) => (
              <span
                key={term}
                className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[11px] text-amber-300"
              >
                {term}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* CENTER DIVIDER: Turn-Taking Cue & Glowing Processing Bar */}
      <ProcessingWave
        processingSpeaker={processingSpeaker}
        myRole={myRole}
        isRecording={isRecording}
      />

      {/* BOTTOM HALF: Speaker Transcript & Confidence Guard */}
      <section
        aria-label="Your Spoken Transcript"
        className={`flex min-h-[146px] flex-col justify-between rounded-2xl border p-4 shadow-lg transition ${
          myTurn?.status === "low_confidence"
            ? "border-rose-500/60 bg-rose-950/30"
            : "border-slate-800 bg-slate-900/75"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              {mode === "single_device" && myTurn
                ? `${myTurn.speaker_role === "seller" ? "Seller / Farmer" : "Buyer / Trader"} (${myTurn.source_lang})`
                : `You · ${myRole === "seller" ? "Seller" : "Buyer"} (${myLanguage})`}
            </span>
          </div>

          {myTurn && (
            <div className="flex items-center gap-2">
              {myTurn.status === "low_confidence" ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/60 bg-rose-500/20 px-2.5 py-0.5 text-xs font-bold text-rose-200">
                  <HelpCircle
                    className="h-4 w-4 text-rose-400 animate-q-flash"
                    aria-label="Low confidence warning"
                  />
                  {Math.round(myTurn.confidence * 100)}% &lt; {Math.round(confidenceThreshold * 100)}%
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  {Math.round(myTurn.confidence * 100)}% Conf
                </span>
              )}
            </div>
          )}
        </div>

        <div className="my-2.5">
          {!myTurn ? (
            <p className="text-sm text-slate-400">
              Your original spoken words and confidence score appear here.
            </p>
          ) : (
            <>
              <p className="text-base font-medium text-slate-100 sm:text-lg">
                {myTurn.source_text || "(No intelligible speech captured)"}
              </p>
              {myTurn.status === "low_confidence" && (
                <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-100">
                  <HelpCircle
                    className="h-5 w-5 shrink-0 text-rose-300 animate-q-flash"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-bold">
                      {myTurn.retry_prompt_text || "Audio unclear. Please repeat your last sentence."}
                    </p>
                    {myTurn.confidence_reasons.length > 0 && (
                      <p className="text-[11px] text-rose-200/80">
                        Reason: {myTurn.confidence_reasons.join(" · ")}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {turns.length > 1 && (
          <details className="border-t border-slate-800/80 pt-2 text-xs text-slate-400">
            <summary className="cursor-pointer select-none font-medium text-slate-300 hover:text-white">
              Conversation History ({turns.length} turns)
            </summary>
            <ul className="mt-2 max-h-36 space-y-1.5 overflow-y-auto pr-1">
              {turns.map((t) => (
                <li
                  key={t.turn_id}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      {t.speaker_role.toUpperCase()} ({t.source_lang} → {t.target_lang})
                    </span>
                    <span>{Math.round(t.confidence * 100)}%</span>
                  </div>
                  <p className="text-slate-300">{t.source_text}</p>
                  {t.translated_text && (
                    <p className="font-medium text-amber-200">→ {t.translated_text}</p>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </div>
  );
}
