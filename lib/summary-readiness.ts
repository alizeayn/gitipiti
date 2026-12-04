import { SUMMARY_MODELS } from "./models";

export type SummarySetupReason = "missing_key" | "provider" | "model";

export function summarySetupReason(input: {
  keySource: "database" | "environment" | "missing";
  providerStatus: "healthy" | "degraded" | "blocked";
  summaryModel: string;
}): SummarySetupReason | null {
  if (input.keySource === "missing") return "missing_key";
  if (input.providerStatus === "blocked") return "provider";
  if (!(SUMMARY_MODELS as readonly string[]).includes(input.summaryModel)) return "model";
  return null;
}
