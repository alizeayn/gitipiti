import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarkdownMessage } from "../components/markdown-message";

describe("MarkdownMessage", () => {
  it("renders fenced code with a language label and sanitized highlighting", () => {
    const html = renderToStaticMarkup(React.createElement(MarkdownMessage, {
      content: "```python\nprint(\"hi\")\n```",
      language: "en",
    }));
    expect(html).toContain("chat-code-block");
    expect(html).toContain("Python");
    expect(html).toContain("hljs-");
    expect(html).toContain('dir="ltr"');
  });

  it("wraps GFM tables for horizontal scrolling and escapes raw HTML", () => {
    const html = renderToStaticMarkup(React.createElement(MarkdownMessage, {
      content: "| State | Count |\n| --- | ---: |\n| Open | 38 |\n\n<script>alert(1)</script>",
      language: "fa",
    }));
    expect(html).toContain("chat-table-wrap");
    expect(html).toContain("<table");
    expect(html).toContain('dir="rtl"');
    expect(html).not.toContain("<script>");
  });
});
