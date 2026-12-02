import { AlertTriangle, CheckCircle2, Clock3, Loader2, PauseCircle } from "lucide-react";
import type { Locale, SummaryStatus } from "@/lib/types";
import { t } from "@/lib/i18n";

const labels = {
  ready: "summaryReady",
  processing: "summaryProcessing",
  partial: "summaryPartial",
  queued: "summaryQueued",
  pending: "summaryPending",
  blocked: "summaryBlocked",
  failed: "summaryFailed",
} as const;

export function StatusBadge({ status, locale }: { status: SummaryStatus; locale: Locale }) {
  const label = t(locale, labels[status] ?? "summaryPending");
  if (status === "ready") {
    return <span className="badge badge-ready"><CheckCircle2 size={12} />{label}</span>;
  }
  if (status === "processing" || status === "partial") {
    return <span className="badge badge-processing"><Loader2 size={12} className="animate-spin" />{label}</span>;
  }
  if (status === "blocked") {
    return <span className="badge badge-blocked"><PauseCircle size={12} />{label}</span>;
  }
  if (status === "failed") {
    return <span className="badge badge-failed"><AlertTriangle size={12} />{label}</span>;
  }
  return <span className="badge badge-queued"><Clock3 size={12} />{label}</span>;
}
