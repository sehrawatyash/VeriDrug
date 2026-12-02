import React from "react";
import { ShieldAlert } from "lucide-react";

export function DisclaimerBanner({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={
        compact
          ? "flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900"
          : "flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900"
      }
    >
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
      <span>
        <strong>Research-Support Platform Only:</strong> VeriDrug synthesizes experimental databases and computational ML models for exploratory drug-discovery research. It is <strong>not</strong> a clinical diagnostic, prescribing, or regulatory approval system.
      </span>
    </div>
  );
}
