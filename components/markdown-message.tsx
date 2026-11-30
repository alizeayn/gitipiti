"use client";

import { Children, isValidElement, useMemo, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import hljs from "highlight.js/lib/common";
import { Check, Copy } from "lucide-react";
import type { Locale } from "@/lib/types";
import { direction } from "@/lib/i18n";

const LANGUAGE_LABELS: Record<string, string> = {
  typescript: "TypeScript",
  ts: "TypeScript",
  tsx: "TSX",
  javascript: "JavaScript",
  js: "JavaScript",
  jsx: "JSX",
  python: "Python",
  py: "Python",
  bash: "Bash",
  shell: "Shell",
  sh: "Shell",
  zsh: "Zsh",
  json: "JSON",
  yaml: "YAML",
  yml: "YAML",
  css: "CSS",
  scss: "SCSS",
  html: "HTML",
  xml: "XML",
  sql: "SQL",
  go: "Go",
  rust: "Rust",
  java: "Java",
  kotlin: "Kotlin",
  swift: "Swift",
  c: "C",
  cpp: "C++",
  "c++": "C++",
  csharp: "C#",
  "c#": "C#",
  ruby: "Ruby",
  php: "PHP",
  diff: "Diff",
  markdown: "Markdown",
  md: "Markdown",
  dockerfile: "Dockerfile",
  docker: "Docker",
  toml: "TOML",
  ini: "INI",
  makefile: "Makefile",
  text: "Text",
  plaintext: "Text",
};

function normalizeLanguage(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const cleaned = value.replace(/^language-/, "").toLowerCase();
  if (!cleaned) return undefined;
  if (cleaned === "c++") return "cpp";
  if (cleaned === "c#") return "csharp";
  if (cleaned === "shell" || cleaned === "sh" || cleaned === "zsh") return "bash";
  if (cleaned === "yml") return "yaml";
  if (cleaned === "md") return "markdown";
  if (cleaned === "plaintext") return "text";
  return cleaned;
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function CodeBlock({ code, language }: { code: string; language?: string }) {
  const normalized = normalizeLanguage(language);
  const [copied, setCopied] = useState(false);
  const highlighted = useMemo(() => {
    try {
      if (normalized && hljs.getLanguage(normalized)) {
        return { html: hljs.highlight(code, { language: normalized }).value, detected: normalized };
      }
      const auto = hljs.highlightAuto(code);
      return { html: auto.value, detected: auto.language };
    } catch {
      return { html: escapeHtml(code), detected: normalized };
    }
  }, [code, normalized]);
  const label = LANGUAGE_LABELS[normalized ?? ""] ?? (highlighted.detected ? LANGUAGE_LABELS[highlighted.detected] : undefined) ?? "Code";

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable; keep the button silent.
    }
  }

  return (
    <div dir="ltr" className="chat-code-block my-3 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--code-bg)] text-left">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--code-header)] px-3 py-1.5">
        <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--code-muted)]">{label}</span>
        <button type="button" className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-[var(--code-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]" onClick={copy} aria-label="Copy code">
          {copied ? <Check size={11} /> : <Copy size={11} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-left font-mono text-[12.5px] leading-6">
        <code dangerouslySetInnerHTML={{ __html: highlighted.html }} />
      </pre>
    </div>
  );
}

function MarkdownPre({ children }: { children?: React.ReactNode }) {
  const child = Children.toArray(children)[0];
  if (isValidElement(child)) {
    const props = child.props as { className?: string; children?: React.ReactNode };
    const code = String(props.children ?? "").replace(/\n$/, "");
    return <CodeBlock code={code} language={props.className} />;
  }
  return <pre dir="ltr" className="my-3 overflow-x-auto text-left">{children}</pre>;
}

export function MarkdownMessage({ content, language }: { content: string; language: Locale }) {
  const components = useMemo<Components>(() => ({
    p: ({ children }) => <p dir={direction(language)} className="mb-3 last:mb-0">{children}</p>,
    a: ({ children, href }) => (
      <a href={href} target="_blank" rel="noreferrer" className="link-accent break-words">
        <bdi>{children}</bdi>
      </a>
    ),
    pre: MarkdownPre,
    code: ({ children }) => (
      <code dir="ltr" className="chat-inline-code rounded bg-[var(--surface-2)] px-1 py-0.5 font-mono text-[0.88em]">
        <bdi>{children}</bdi>
      </code>
    ),
    ul: ({ children }) => <ul className="mb-3 list-disc space-y-1 ps-5">{children}</ul>,
    ol: ({ children }) => <ol className="mb-3 list-decimal space-y-1 ps-5">{children}</ol>,
    li: ({ children }) => <li className="leading-7">{children}</li>,
    h1: ({ children }) => <h2 className="mb-2 mt-5 text-[17px] font-semibold first:mt-0">{children}</h2>,
    h2: ({ children }) => <h3 className="mb-2 mt-5 text-[16px] font-semibold first:mt-0">{children}</h3>,
    h3: ({ children }) => <h3 className="mb-1.5 mt-4 text-[15px] font-semibold first:mt-0">{children}</h3>,
    blockquote: ({ children }) => <blockquote className="my-3 border-s-2 border-[var(--border-strong)] ps-3 text-[var(--muted)]">{children}</blockquote>,
    hr: () => <hr className="my-5 border-[var(--border)]" />,
    table: ({ children }) => <div className="chat-table-wrap my-3"><table className="w-full border-collapse text-[12.5px]">{children}</table></div>,
    thead: ({ children }) => <thead className="bg-[var(--surface-2)]">{children}</thead>,
    th: ({ children }) => <th dir="auto" className="border-b border-[var(--border-strong)] px-3 py-2 text-start font-semibold">{children}</th>,
    td: ({ children }) => <td dir="auto" className="border-b border-[var(--border)] px-3 py-2 align-top">{children}</td>,
  }), [language]);

  return (
    <div className="chat-markdown" dir={direction(language)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
