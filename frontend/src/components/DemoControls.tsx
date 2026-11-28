import { useState, type FormEvent } from "react";
import { Play, Send, Sparkles } from "lucide-react";
import type { DemoScenarioInfo } from "../types";

interface DemoControlsProps {
  scenarios: DemoScenarioInfo[];
  disabled: boolean;
  liveReady: boolean;
  onTriggerScenario: (scenarioId: string) => void;
  onSendTextTurn: (text: string) => void;
}

export function DemoControls({
  scenarios,
  disabled,
  liveReady,
  onTriggerScenario,
  onSendTextTurn,
}: DemoControlsProps) {
  const [draftText, setDraftText] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!draftText.trim() || disabled) return;
    onSendTextTurn(draftText.trim());
    setDraftText("");
  };

  return (
    <section
      aria-label="Interactive Demo and Text Trade Controls"
      className="mx-auto w-full max-w-4xl rounded-2xl border border-slate-800 bg-slate-900/75 p-3.5"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-amber-300">
            Interactive Demo Scenarios {liveReady ? "(Live Voice TTS Enabled)" : "(Zero-Key Mode)"}
          </h2>
        </div>
        <span className="text-[11px] text-slate-400">
          One-click realistic Mandi turns + &lt;75% noise guard test
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {scenarios.map((sc) => {
          const isNoiseGuard = sc.id.includes("noisy");
          return (
            <button
              key={sc.id}
              type="button"
              disabled={disabled}
              onClick={() => onTriggerScenario(sc.id)}
              className={`group flex flex-col justify-between rounded-xl border p-2.5 text-left transition disabled:opacity-50 ${
                isNoiseGuard
                  ? "border-rose-500/40 bg-rose-950/25 hover:border-rose-400/70 hover:bg-rose-950/40"
                  : "border-slate-700/80 bg-slate-950/60 hover:border-amber-400/60 hover:bg-slate-800/80"
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-bold text-slate-100">{sc.title}</span>
                <Play
                  className="h-3.5 w-3.5 shrink-0 text-amber-400 transition group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">{sc.subtitle}</p>
              <span
                className={`mt-2 inline-block w-fit rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                  isNoiseGuard
                    ? "bg-rose-500/20 text-rose-200"
                    : "bg-emerald-500/15 text-emerald-300"
                }`}
              >
                {sc.badge}
              </span>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
        <label htmlFor="quick-trade-input" className="visually-hidden">
          Type a code-mixed trade sentence to translate
        </label>
        <input
          id="quick-trade-input"
          type="text"
          value={draftText}
          onChange={(e) => setDraftText(e.target.value)}
          placeholder="Or type code-mixed speech: e.g. '500 kilo kanda rate 24 rupiya, transport tamaru'"
          className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={disabled || !draftText.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          Translate
        </button>
      </form>
    </section>
  );
}
