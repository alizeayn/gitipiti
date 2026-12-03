export function isSummaryOutdated(input: {
  hasSummary: boolean;
  generatedAt: string | Date | null | undefined;
  pushedAt: string | Date | null | undefined;
  sourcePushedAt?: string | Date | null | undefined;
}): boolean {
  if (!input.hasSummary || !input.generatedAt || !input.pushedAt) return false;
  const summarizedPush = input.sourcePushedAt ?? input.generatedAt;
  return new Date(input.pushedAt).getTime() > new Date(summarizedPush).getTime();
}

export function isSummaryReusable(input: {
  hasSummary: boolean;
  generatedAt: string | Date | null | undefined;
  pushedAt: string | Date | null | undefined;
  sourcePushedAt?: string | Date | null | undefined;
  promptVersion?: string | null;
  schemaVersion?: string | null;
  expectedPromptVersion: string;
  expectedSchemaVersion: string;
}): boolean {
  if (!input.hasSummary || !input.generatedAt) return false;
  if (isSummaryOutdated(input)) return false;
  if (input.promptVersion && input.promptVersion !== input.expectedPromptVersion) return false;
  if (input.schemaVersion && input.schemaVersion !== input.expectedSchemaVersion) return false;
  return true;
}

export function needsInitialSummary(input: {
  hasSummary: boolean;
  generatedAt: string | Date | null | undefined;
}): boolean {
  return !input.hasSummary || !input.generatedAt;
}
