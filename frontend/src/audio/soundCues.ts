import type { LanguageCode } from "../types";

const SPEECH_LANG_MAP: Record<LanguageCode, string> = {
  GUJ: "gu-IN",
  HIN: "hi-IN",
  MAR: "mr-IN",
  ENG: "en-IN",
  TAM: "ta-IN",
  TEL: "te-IN",
  KAN: "kn-IN",
  MAL: "ml-IN",
  BEN: "bn-IN",
  PAN: "pa-IN",
  ODI: "or-IN",
};

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

/** Synthesize a soft amber warning chime when confidence < 0.75 (zero external assets). */
export function playLowConfidenceChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = [523.25, 392.0]; // C5 -> G4 gentle alert
  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now + idx * 0.14);

    gain.gain.setValueAtTime(0.001, now + idx * 0.14);
    gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.24);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.14);
    osc.stop(now + idx * 0.14 + 0.26);
  });
}

/** Brief pleasant tone when a live call room connects. */
export function playConnectChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  [440, 587.33].forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now + idx * 0.1);
    gain.gain.setValueAtTime(0.001, now + idx * 0.1);
    gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.1 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.1 + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.1);
    osc.stop(now + idx * 0.1 + 0.2);
  });
}

/** Play base64-encoded TTS audio returned by the voice backend. */
export async function playBase64Audio(base64: string, mime = "audio/wav"): Promise<void> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  try {
    const audio = new Audio(url);
    await audio.play();
    await new Promise<void>((resolve) => {
      audio.onended = () => resolve();
      audio.onerror = () => resolve();
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Browser Web Speech API fallback for zero-key Demo Mode or offline TTS fallback. */
export function speakFallback(text: string, lang: LanguageCode): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const targetBcp47 = SPEECH_LANG_MAP[lang] || "en-IN";
    utterance.lang = targetBcp47;
    utterance.rate = 0.96;

    const voices = window.speechSynthesis.getVoices();
    const langPrefix = targetBcp47.slice(0, 2).toLowerCase();
    const match =
      voices.find((v) => v.lang.toLowerCase() === targetBcp47.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(`${langPrefix}-`)) ||
      voices.find((v) => v.lang.toLowerCase().includes("-in"));
    if (!match) {
      // Avoid speaking Indic/romanized text with a mismatched non-Indian system voice (e.g. UK Daniel).
      return;
    }
    utterance.voice = match;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Non-fatal in headless or restricted browsers
  }
}
