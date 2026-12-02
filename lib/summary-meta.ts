export function isSummaryOutdated(input: {
  hasSummary: boolean;
  generatedAt: string | Date | null | undefined;
  pushedAt: string | Date | null | undefined;
}): boolean {
  if (!input.hasSummary || !input.generatedAt || !input.pushedAt) return false;
  return new Date(input.pushedAt).getTime() > new Date(input.generatedAt).getTime();
}

export function needsInitialSummary(input: {
  hasSummary: boolean;
  generatedAt: string | Date | null | undefined;
}): boolean {
  return !input.hasSummary || !input.generatedAt;
}
