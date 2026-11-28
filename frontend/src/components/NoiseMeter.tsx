import { ShieldCheck, ShieldOff } from "lucide-react";
import type { NoiseMetrics } from "../audio/noiseFilter";

interface NoiseMeterProps {
  metrics: NoiseMetrics | null;
  filterEnabled: boolean;
  onToggleFilter: () => void;
  isRecording: boolean;
}

export function NoiseMeter({
  metrics,
  filterEnabled,
  onToggleFilter,
  isRecording,
}: NoiseMeterProps) {
  const rawPct = Math.min(100, Math.round(((metrics?.rawRms || 0) / 0.14) * 100));
  const filtPct = Math.min(100, Math.round(((metrics?.filteredRms || 0) / 0.14) * 100));
  const snr = metrics ? metrics.snrDb.toFixed(1) : "—";

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-900/75 px-3 py-2 text-xs">
      <button
        type="button"
        onClick={onToggleFilter}
        aria-pressed={filterEnabled}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition ${
          filterEnabled
            ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
            : "bg-slate-800 text-slate-400 ring-1 ring-slate-700"
        }`}
      >
        {filterEnabled ? (
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        Mandi Mode: {filterEnabled ? "ON (250–3400 Hz)" : "OFF"}
      </button>

      <div className="flex flex-1 items-center gap-3 min-w-[180px] max-w-md">
        <div className="flex-1 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>Raw Ambient</span>
            <span className="font-mono">{isRecording ? `${rawPct}%` : "Idle"}</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-rose-400/80 transition-all duration-75"
              style={{ width: `${isRecording ? rawPct : 0}%` }}
            />
          </div>
        </div>

        <div className="flex-1 space-y-1">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>Filtered Voice</span>
            <span className="font-mono text-emerald-300">
              {isRecording ? `SNR ${snr} dB` : "Ready"}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-75"
              style={{ width: `${isRecording ? filtPct : 0}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
