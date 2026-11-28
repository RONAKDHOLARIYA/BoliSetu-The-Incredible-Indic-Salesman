import { useState, type FormEvent } from "react";
import { ArrowRightLeft, PhoneCall, PlayCircle, Settings, Users, Smartphone } from "lucide-react";
import type { LanguageCode, LanguageOption, RoleType, RoomMode } from "../types";

interface SetupScreenProps {
  languages: LanguageOption[];
  role: RoleType;
  myLanguage: LanguageCode;
  counterpartLanguage: LanguageCode;
  mode: RoomMode;
  liveReady: boolean;
  onChangeRole: (role: RoleType) => void;
  onChangeMyLanguage: (lang: LanguageCode) => void;
  onChangeCounterpartLanguage: (lang: LanguageCode) => void;
  onChangeMode: (mode: RoomMode) => void;
  onStartNewCall: () => void;
  onJoinRoom: (roomCode: string) => void;
  onTryDemoCall: () => void;
  onOpenSettings: () => void;
}

export function SetupScreen({
  languages,
  role,
  myLanguage,
  counterpartLanguage,
  mode,
  liveReady,
  onChangeRole,
  onChangeMyLanguage,
  onChangeCounterpartLanguage,
  onChangeMode,
  onStartNewCall,
  onJoinRoom,
  onTryDemoCall,
  onOpenSettings,
}: SetupScreenProps) {
  const [joinCode, setJoinCode] = useState("");

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim();
    if (cleaned.length >= 3) {
      onJoinRoom(cleaned);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
      <header className="border-b border-slate-800/80 px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2">
          <div>
            <p className="text-lg font-extrabold tracking-tight text-white">
              BoliSetu <span className="text-amber-400">· The Incredible Indic Salesman</span>
            </p>
            <p className="text-xs text-slate-400">
              Scaler × Wispr Flow · Pan-India voice trade bridge · 11 Indian Languages &amp; English
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            {liveReady ? "Voice Live" : "Key / Settings"}
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-6">
        <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-5 shadow-2xl sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-xl font-bold text-white sm:text-2xl">
              Start a Live Translated Trade Call
            </h1>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                liveReady
                  ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                  : "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40"
              }`}
            >
              {liveReady ? "Live Voice Ready" : "Zero-Key Demo Ready"}
            </span>
          </div>

          <p className="mt-1.5 text-sm text-slate-300">
            Speak naturally in your regional language—BoliSetu filters mandi noise, preserves trade
            loanwords, locks Deal Terms live, and halts low-confidence audio before bad rates happen.
          </p>

          {/* Role Selection */}
          <fieldset className="mt-5">
            <legend className="text-xs font-bold uppercase tracking-wider text-slate-400">
              1. Your Role
            </legend>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onChangeRole("seller")}
                aria-pressed={role === "seller"}
                className={`rounded-xl border px-3.5 py-3 text-left transition ${
                  role === "seller"
                    ? "border-amber-400 bg-amber-500/15 text-white"
                    : "border-slate-700 bg-slate-950/60 text-slate-300 hover:border-slate-600"
                }`}
              >
                <p className="text-sm font-bold">Seller / Farmer</p>
                <p className="text-[11px] text-slate-400">Mandi grower or MSME supplier</p>
              </button>
              <button
                type="button"
                onClick={() => onChangeRole("buyer")}
                aria-pressed={role === "buyer"}
                className={`rounded-xl border px-3.5 py-3 text-left transition ${
                  role === "buyer"
                    ? "border-sky-400 bg-sky-500/15 text-white"
                    : "border-slate-700 bg-slate-950/60 text-slate-300 hover:border-slate-600"
                }`}
              >
                <p className="text-sm font-bold">Buyer / Trader</p>
                <p className="text-[11px] text-slate-400">Out-of-state wholesaler or agent</p>
              </button>
            </div>
          </fieldset>

          {/* Language Pair */}
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
            <div>
              <label
                htmlFor="my-lang-select"
                className="block text-xs font-bold uppercase tracking-wider text-slate-400"
              >
                2. You Speak
              </label>
              <select
                id="my-lang-select"
                value={myLanguage}
                onChange={(e) => onChangeMyLanguage(e.target.value as LanguageCode)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-medium text-white focus:border-amber-400 focus:outline-none"
              >
                {languages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                const prev = myLanguage;
                onChangeMyLanguage(counterpartLanguage);
                onChangeCounterpartLanguage(prev);
              }}
              aria-label="Swap languages"
              className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-slate-300 hover:border-amber-400 hover:text-amber-300"
            >
              <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            <div>
              <label
                htmlFor="other-lang-select"
                className="block text-xs font-bold uppercase tracking-wider text-slate-400"
              >
                3. Other Party Speaks
              </label>
              <select
                id="other-lang-select"
                value={counterpartLanguage}
                onChange={(e) => onChangeCounterpartLanguage(e.target.value as LanguageCode)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-medium text-white focus:border-amber-400 focus:outline-none"
              >
                {languages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Call Mode */}
          <fieldset className="mt-5">
            <legend className="text-xs font-bold uppercase tracking-wider text-slate-400">
              4. Call Setup Mode
            </legend>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onChangeMode("two_party")}
                aria-pressed={mode === "two_party"}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                  mode === "two_party"
                    ? "border-emerald-400 bg-emerald-500/15 text-white"
                    : "border-slate-700 bg-slate-950/60 text-slate-300"
                }`}
              >
                <Users className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                <span>
                  <strong className="block">2-Device / 2-Tab Room</strong>
                  <span className="text-[11px] text-slate-400">Share 4-digit Room Code</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => onChangeMode("single_device")}
                aria-pressed={mode === "single_device"}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                  mode === "single_device"
                    ? "border-emerald-400 bg-emerald-500/15 text-white"
                    : "border-slate-700 bg-slate-950/60 text-slate-300"
                }`}
              >
                <Smartphone className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                <span>
                  <strong className="block">Single-Device Split Simulator</strong>
                  <span className="text-[11px] text-slate-400">Toggle Seller/Buyer on 1 screen</span>
                </span>
              </button>
            </div>
          </fieldset>

          {/* Primary CTAs */}
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={onStartNewCall}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-500 px-5 py-3.5 text-sm font-extrabold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400"
            >
              <PhoneCall className="h-4 w-4" aria-hidden="true" />
              Start New Call (Room Code)
            </button>

            <button
              type="button"
              onClick={onTryDemoCall}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-emerald-500/50 bg-emerald-500/15 px-5 py-3.5 text-sm font-bold text-emerald-200 transition hover:bg-emerald-500/25"
            >
              <PlayCircle className="h-4 w-4" aria-hidden="true" />
              Try Demo Call (No Key Needed)
            </button>
          </div>

          {/* Join Existing Room */}
          <form onSubmit={handleJoinSubmit} className="mt-4 flex items-center gap-2 border-t border-slate-800 pt-4">
            <label htmlFor="room-code-input" className="text-xs font-semibold text-slate-300">
              Join Room:
            </label>
            <input
              id="room-code-input"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="e.g. 4821"
              className="w-32 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={joinCode.trim().length < 3}
              className="rounded-xl border border-sky-500/50 bg-sky-500/15 px-4 py-2 text-xs font-bold text-sky-200 hover:bg-sky-500/25 disabled:opacity-40"
            >
              Join Call
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
