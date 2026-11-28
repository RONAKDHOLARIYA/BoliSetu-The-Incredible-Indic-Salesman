import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { KeyRound, X, CheckCircle2, AlertCircle } from "lucide-react";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  sessionApiKey: string;
  onSaveSessionApiKey: (key: string) => void;
  serverLiveReady: boolean;
  confidenceThreshold: number;
}

export function SettingsModal({
  open,
  onClose,
  sessionApiKey,
  onSaveSessionApiKey,
  serverLiveReady,
  confidenceThreshold,
}: SettingsModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const hintId = useId();
  const inputId = useId();
  const [draftKey, setDraftKey] = useState(sessionApiKey);

  useEffect(() => {
    setDraftKey(sessionApiKey);
  }, [sessionApiKey, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Light-dismiss fallback for browsers without native <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
    };

    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  const handleNativeClose = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = "";
    }
    onClose();
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    onSaveSessionApiKey(draftKey.trim());
    dialogRef.current?.close();
  };

  const effectiveLive = serverLiveReady || Boolean(sessionApiKey.trim());

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-labelledby={titleId}
      onClose={handleNativeClose}
      className="w-[min(92vw,460px)] rounded-2xl border border-slate-700 bg-slate-900 p-0 text-slate-100 shadow-2xl"
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 id={titleId} className="text-base font-bold text-white">
                Voice API &amp; Call Diagnostics
              </h1>
              <p className="text-xs text-slate-400">Session-only memory (never written to disk)</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close settings dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Voice Pipeline Status</span>
            {effectiveLive ? (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Live Voice Ready
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                API Key not set (Demo Mode)
              </span>
            )}
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-slate-800 pt-2">
            <span className="text-slate-400">Confidence Guard Threshold</span>
            <span className="font-mono font-semibold text-slate-200">
              {Math.round(confidenceThreshold * 100)}% (Strict Halt)
            </span>
          </div>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-3">
          <div>
            <label htmlFor={inputId} className="block text-xs font-semibold text-slate-200">
              Session Voice API Key (Optional)
            </label>
            <p id={hintId} className="mt-1 text-[11px] text-slate-400">
              Paste your live Indic Voice API key (SARVAM_API_KEY) for real-time speech
              recognition, trade translation, and TTS calls. Cleared on page reload.
            </p>
            <input
              id={inputId}
              type="password"
              autoComplete="off"
              autoFocus
              aria-describedby={hintId}
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              placeholder="sk_..."
              className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            {sessionApiKey && (
              <button
                type="button"
                onClick={() => {
                  setDraftKey("");
                  onSaveSessionApiKey("");
                  dialogRef.current?.close();
                }}
                className="rounded-xl border border-rose-500/40 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/15"
              >
                Clear Key
              </button>
            )}
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              Apply for Session
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
