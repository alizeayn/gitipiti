export type ChatIntent =
  | "overview"
  | "architecture"
  | "implementation"
  | "issue"
  | "pull_request"
  | "contribution"
  | "usage"
  | "general";

export type AnswerDepth = "foundational" | "intermediate" | "advanced";

export type ChatIntentResult = {
  intent: ChatIntent;
  depth: AnswerDepth;
  signals: string[];
};

const ADVANCED_SIGNALS: Array<[RegExp, string]> = [
  [/\b(under the hood|internals?|internally|control flow|data flow|call stack|execution path)\b/i, "internal-flow"],
  [/\bwhy\b.*\b(work|behav|design|approach|choose|chosen|prefer)\b/i, "design-reasoning"],
  [/\b(trade-?offs?|design decision|why (?:was|is) .* (?:chosen|implemented)|edge cases?)\b/i, "design-reasoning"],
  [/\b(concurren|race condition|atomic|transaction|locking|consistency|idempot)/i, "system-reasoning"],
  [/\b(performance|complexity|memory|latency|throughput|scal(?:e|ing|ability))\b/i, "non-functional"],
  [/\b(trace|step by step|analyz|deep dive|in detail|precisely|line by line)\b/i, "depth-request"],
  [/[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\([^)]*\)/, "call-expression"],
  [/`[^`]+`/, "code-identifier"],
  [/\b[\w.-]+\.(?:ts|tsx|js|jsx|py|go|rs|java|kt|rb|php|cs|cpp|c|h|md|json|ya?ml):\d+\b/i, "specific-source"],
];

const FOUNDATIONAL_SIGNALS: Array<[RegExp, string]> = [
  [/\b(what is|what does|what'?s|purpose|overview|high[- ]level|in simple terms|beginner|new to|tell me about|explain this project)\b/i, "orientation"],
  [/\b(explain like|eli5|plain language|simple explanation|basic)\b/i, "plain-language"],
  [/\b(getting started|how do i start|what is this)\b/i, "onboarding"],
];

const INTENT_RULES: Array<[ChatIntent, RegExp]> = [
  ["pull_request", /\b(pull request|pull requests|\bPRs?\b|review comments?|reviewed|merge[ds]?|diff|patch)\b/i],
  ["issue", /\b(issues?|bugs?|triage|maintainer|good first issue|help wanted|prioriti[sz])\b/i],
  ["contribution", /\b(contribute|contributor|contribution|newcomer|onboarding|where (?:can|should) i (?:start|help))\b/i],
  ["architecture", /\b(architecture|architect(?:ed|ural)|design|modules?|components?|layers?|boundar(?:y|ies)|data flow|control flow|system|communicat(?:e|ion)|work together|interact|connect(?:ed|ion)?|relationship|pipeline|organiz(?:ed|ation))\b/i],
  ["implementation", /\b(implement(?:ed|ation)?|function|class|method|code|file|caller|callee|startup|execute|execution|trace|walk me through)\b/i],
  ["usage", /\b(install|setup|set up|run|configure|configuration|command|environment|deploy)\b/i],
  ["overview", /\b(what is|what does|about|purpose|overview|project)\b/i],
];

function intentFor(message: string, signals: string[]): ChatIntent {
  for (const [intent, regex] of INTENT_RULES) {
    if (regex.test(message)) {
      signals.push(`intent:${intent}`);
      return intent;
    }
  }
  signals.push("intent:general");
  return "general";
}

function depthFor(message: string, signals: string[]): AnswerDepth {
  const advanced = ADVANCED_SIGNALS.filter(([regex, signal]) => {
    const match = regex.test(message);
    if (match) signals.push(`depth:${signal}`);
    return match;
  }).length;
  const foundational = FOUNDATIONAL_SIGNALS.filter(([regex, signal]) => {
    const match = regex.test(message);
    if (match) signals.push(`depth:${signal}`);
    return match;
  }).length;
  const length = message.trim().length;
  const questions = (message.match(/\?/g) ?? []).length;

  if (advanced >= 2 || (advanced >= 1 && (length > 180 || questions >= 2))) {
    signals.push("depth:advanced-score");
    return "advanced";
  }
  if (advanced >= 1 && (length > 90 || /\b(why|how)\b/i.test(message))) {
    signals.push("depth:advanced-score");
    return "advanced";
  }
  if (foundational >= 1 && advanced === 0 && length <= 220) {
    signals.push("depth:foundational-score");
    return "foundational";
  }
  if (length <= 70 && advanced === 0 && /\b(what|where|who)\b/i.test(message)) {
    signals.push("depth:short-foundational");
    return "foundational";
  }
  signals.push("depth:intermediate-score");
  return "intermediate";
}

/**
 * Cheap, deterministic request classification. It is intentionally adaptive:
 * code references and multi-part questions can raise the depth even when the
 * wording starts with "what"; explicit "in simple terms" lowers it only when
 * there are no advanced technical signals.
 */
export function detectChatIntent(message: string): ChatIntentResult {
  const signals: string[] = [];
  const normalized = message.trim().slice(0, 8_000);
  const intent = intentFor(normalized, signals);
  const depth = depthFor(normalized, signals);
  return { intent, depth, signals: [...new Set(signals)] };
}

export function answerGuidance(result: ChatIntentResult): string {
  const depth = result.depth === "foundational"
    ? "Foundational: start with a plain-language answer, define unfamiliar terms, and use a small amount of code/evidence only when it helps. Do not assume prior knowledge of this repository."
    : result.depth === "advanced"
      ? "Advanced: answer precisely and technically. Trace the actual control/data flow, connect symbols and files, explain design reasoning, tradeoffs, edge cases, and uncertainty. Use exact code evidence and enough depth to satisfy an experienced engineer."
      : "Intermediate: assume the reader knows general programming but not this repository. Explain how the relevant pieces fit together, with concrete code evidence and the reasoning behind the behavior.";

  const intent = {
    overview: "Orient the reader: purpose, users, stage, and the few ideas needed to understand the project.",
    architecture: "Explain boundaries and relationships: how the main components fit, communicate, and evolve together. Do not list files without explaining their roles.",
    implementation: "Locate the behavior, trace how it is called, explain the mechanism, and include only code excerpts that clarify it.",
    issue: "Explain the issue's current state, why it matters, likely cause/impact, and the relevant code or discussion. Verify state with tools before claiming it is open.",
    pull_request: "Explain the change's intent, the code path it affects, review concerns, and why it was accepted, changed, or rejected. Distinguish review comments from your own inference.",
    contribution: "Give a realistic contribution path: prerequisites, relevant files/tests, current opportunity status, and questions for maintainers. Never claim an issue is available without checking.",
    usage: "Give a practical, ordered explanation of setup/usage, grounded in the repository's real commands and configuration.",
    general: "Answer the actual question directly, then provide the context and relationships needed to understand it.",
  }[result.intent];

  return `${depth}\nIntent guidance: ${intent}`;
}
