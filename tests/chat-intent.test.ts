import { describe, expect, it } from "vitest";
import { detectChatIntent } from "../lib/chat-intent";

describe("chat intent and depth detection", () => {
  it("treats a short orientation question as foundational overview", () => {
    const result = detectChatIntent("What is this project?");
    expect(result.intent).toBe("overview");
    expect(result.depth).toBe("foundational");
  });

  it("treats component relationships as intermediate architecture", () => {
    const result = detectChatIntent("How do the web app and worker communicate about background tasks?");
    expect(result.intent).toBe("architecture");
    expect(result.depth).toBe("intermediate");
  });

  it("raises depth for a traced implementation question with a symbol", () => {
    const result = detectChatIntent("Trace how `prepareWorkspace` handles nested .repos snapshots and explain why the quota reservation is safe under concurrency.");
    expect(result.intent).toBe("implementation");
    expect(result.depth).toBe("advanced");
  });

  it("recognises issue and pull-request research questions", () => {
    expect(detectChatIntent("Which open issues are suitable for a newcomer?").intent).toBe("issue");
    expect(detectChatIntent("Review PR #42 and explain why the patch was merged.").intent).toBe("pull_request");
  });
});
