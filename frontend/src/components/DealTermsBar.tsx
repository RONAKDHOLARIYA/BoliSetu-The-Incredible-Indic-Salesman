import { Package, IndianRupee, Truck, RotateCcw, CreditCard } from "lucide-react";
import type { DealTerms } from "../types";

interface DealTermsBarProps {
  dealTerms: DealTerms;
  onReset: () => void;
}

export function DealTermsBar({ dealTerms, onReset }: DealTermsBarProps) {
  const hasAny =
    Boolean(dealTerms.item) ||
    Boolean(dealTerms.quantity) ||
    Boolean(dealTerms.rate) ||
    Boolean(dealTerms.transport) ||
    Boolean(dealTerms.payment_terms);

  return (
    <section
      aria-label="Live Deal Terms Verification"
      className="border-b border-slate-800/80 bg-slate-900/90 px-3 py-2 backdrop-blur"
    >
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-amber-400">
            Deal Terms
          </span>
          {!hasAny ? (
            <span className="text-xs text-slate-400">
              Speak quantity, item, rate, or transport to lock commercial pills live…
            </span>
          ) : (
            <>
              {(dealTerms.quantity || dealTerms.item) && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                  <Package className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  {[dealTerms.quantity, dealTerms.item].filter(Boolean).join(" · ")}
                </span>
              )}
              {dealTerms.rate && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/50 bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-200">
                  <IndianRupee className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  {dealTerms.rate.replace(/^₹/, "")}
                </span>
              )}
              {dealTerms.transport && (
                <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 text-xs font-semibold text-sky-200">
                  <Truck className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                  {dealTerms.transport}
                </span>
              )}
              {dealTerms.payment_terms && (
                <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/40 bg-violet-500/15 px-2.5 py-0.5 text-xs font-semibold text-violet-200">
                  <CreditCard className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
                  {dealTerms.payment_terms}
                </span>
              )}
            </>
          )}
        </div>
        {hasAny && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-0.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
            aria-label="Reset deal terms"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Clear
          </button>
        )}
      </div>
    </section>
  );
}
