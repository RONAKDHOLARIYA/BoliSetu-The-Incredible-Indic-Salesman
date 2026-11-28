import type { RoleType } from "../types";

interface ProcessingWaveProps {
  processingSpeaker: RoleType | null;
  myRole: RoleType;
  isRecording: boolean;
}

const BARS = [0, 1, 2, 3, 4, 5, 6, 7, 8];

export function ProcessingWave({ processingSpeaker, myRole, isRecording }: ProcessingWaveProps) {
  const isProcessing = processingSpeaker !== null;
  const waitingForOther = isProcessing && processingSpeaker !== myRole;

  if (isProcessing) {
    return (
      <div
        role="progressbar"
        aria-label="Processing Translation"
        aria-valuetext="Processing translation"
        className="relative flex items-center justify-between gap-3 rounded-xl border border-amber-400/50 bg-gradient-to-r from-amber-500/15 via-orange-500/20 to-amber-500/15 px-4 py-2.5 shadow-[0_0_25px_rgba(245,158,11,0.18)]"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-6 items-center gap-1" aria-hidden="true">
            {BARS.map((i) => (
              <span
                key={i}
                style={{ animationDelay: `${i * 90}ms` }}
                className="h-5 w-1 rounded-full bg-amber-400 animate-wave-pulse"
              />
            ))}
          </div>
          <div>
            <p className="text-xs font-bold tracking-wide text-amber-200">
              Processing Translation…
            </p>
            <p className="text-[11px] text-amber-300/80">
              {waitingForOther
                ? "Counterpart is speaking — mic paused to prevent talk-over"
                : "Running Voice STT → Confidence Guard → Trade Translation → Voice TTS"}
            </p>
          </div>
        </div>
        <span className="rounded-full bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-200">
          Turn Lock
        </span>
      </div>
    );
  }

  if (isRecording) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
          <span className="text-xs font-semibold text-emerald-200">
            Listening to you (250–3400 Hz Mandi Filter active)…
          </span>
        </div>
        <span className="font-mono text-[11px] text-emerald-300">LIVE MIC</span>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/80 px-4 py-2">
      <span className="text-xs font-medium text-slate-300">
        Your Turn to Speak — tap Mic or trigger a Demo Turn below
      </span>
      <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
        READY
      </span>
    </div>
  );
}
