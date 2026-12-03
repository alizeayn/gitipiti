# Internationalization, RTL, and Bidi Guidelines

| Field | Value |
|---|---|
| Status | EN/FA baseline implemented; broader routing and automated checks remain planned |
| Stage | v0.6.0 demo baseline |
| Locales | English (`en`, LTR), Persian (`fa`, RTL) |
| Related | [`spec.md`](../../spec.md) §14; [`mobile-ux.md`](../ui/mobile-ux.md) |

Persian and English are first-class. RTL correctness is a functional requirement,
especially for AI-generated content that mixes Persian prose with English
technical terms, code, URLs, and identifiers.

---

## 1. Core model

1. **Locale determines document direction.** `<html lang="fa" dir="rtl">` or
   `<html lang="en" dir="ltr">`. Do not infer document direction from content.
2. **Content language determines block direction.** Every AI message and summary
   section carries a `language` (`fa`/`en`). Render its base direction from that
   metadata, not from the first character.
3. **Inline foreign segments are isolated.** Wrap code, identifiers, URLs,
   versions, and English technical terms in `<bdi>` or an element with
   `dir="ltr"` and `unicode-bidi: isolate`.
4. **Code is always LTR.** Code blocks, diffs, terminal output, and file paths
   are left-aligned and LTR even inside an RTL page.
5. **Use logical CSS.** `margin-inline`, `padding-inline`, `inset-inline`,
   `border-inline-start`, `text-align: start`; Tailwind `ms-*`, `me-*`, `ps-*`,
   `pe-*`, `start-*`, `end-*`, `text-start`, `text-end`.
6. **No `dir="auto"` for AI paragraphs.** Use it only for raw user input where
   the language is unknown. A Persian paragraph starting with "React" must stay
   RTL.
7. **No layout hacks.** Do not use LRM/RLM control characters to fix layout
   except in a tested, documented edge case. Prefer markup isolation.
8. **Sanitize.** Never render raw model HTML; use a restricted Markdown renderer.

---

## 2. Why `dir="auto"` is not enough

`dir="auto"` uses the first strong directional character. A common failure:

```text
React is a JavaScript library for building user interfaces. این کتابخانه ...
```

If the first strong character is English, the browser may set the paragraph LTR,
even though the intended language is Persian. The sentence order and punctuation
then look wrong.

The fix is explicit direction:

```tsx
<article dir={message.language === "fa" ? "rtl" : "ltr"}>
  <Markdown>{message.content}</Markdown>
</article>
```

Inline technical terms:

```tsx
// Persian block, English inline term isolated
<p dir="rtl">
  این پروژه از <bdi dir="ltr">React Server Components</bdi> استفاده می‌کند.
</p>
```

Code:

```tsx
<pre dir="ltr" style={{ textAlign: "left" }}>
  <code>pnpm install</code>
</pre>
```

---

## 3. Locale routing and persistence

The locale-prefixed `next-intl` routing below is a target proposal, not the
current cookie-based locale implementation; see the [development setup](../development/setup.md)
and [implementation status](../architecture/implementation-status.md).

- Routes: `/en/...` and `/fa/...`.
- `next-intl` middleware; server-rendered `lang`/`dir` to avoid a flash.
- Persist locale in the user profile and a cookie; the account setting wins.
- Locale switcher preserves the current path and query.
- Localized metadata, `hreflang`, sitemap, and manifest where practical.
- UI catalogs are versioned JSON; no runtime machine translation for interface
  strings.
- Content (summaries, chat) is generated per locale and cached. Canonical facts
  are language-neutral.

---

## 4. Typography

| Role | Recommendation |
|---|---|
| Persian UI/prose | Self-hosted Persian UI face, with system fallback. |
| English UI/prose | Current English face (selection intentionally deferred; replace later without touching the Persian stack). |
| Code | A monospace font with Latin + Persian fallback; code remains LTR. |

### Persian font loading rules

- `app/fonts.css` declares the Persian face with `font-display: swap`, explicit
  numeric weights (100/300/400/600/700/800/900/950), `font-stretch: normal`,
  and an Arabic/Persian `unicode-range`.
- The `unicode-range` keeps Latin text on the English face instead of forcing
  the Persian face onto every glyph. ZWNJ/ZWJ (`U+200C–200D`) and Arabic
  presentation forms are included.
- The root layout preloads only Regular/SemiBold/Bold, and only on `fa` pages,
  so English pages do not download Persian fonts.
- `font-synthesis: none` prevents faux-bold/italic for Persian. Persian headings
  explicitly reset negative Latin tracking.
- If the files are missing, the stack falls back to the system UI without a build
  failure.

Rules:

- Persian prose line height 1.8–1.9; English 1.6.
- No negative letter-spacing for Persian/Arabic script.
- Correct Persian punctuation: `،` `؛` `؟` and proper quotation marks.
- Persian digits in prose/UI by default (configurable); Latin digits in code,
  IDs, versions, URLs, and technical values.
- Dates/numbers via `Intl.NumberFormat` / `Intl.DateTimeFormat`; Persian calendar
  as a display option.
- Avoid faux-bold/italic for Persian; use weights that support the script.
- Test font fallback with mixed Persian/English/code.

---

## 5. Component rules

### Navigation and layout

- Sidebars, breadcrumbs, pagination, and directional icons mirror.
- Logos, charts, code, screenshots, and media do not mirror.
- Use `inset-inline-start/end`, not `left/right`.
- Sticky headers and bottom bars respect safe areas in both directions.
- Tables use logical alignment; numeric columns can be end-aligned per locale.

### Forms

- Labels start-aligned.
- Inputs use `dir="auto"` only when mixed input is expected; otherwise inherit
  the locale.
- Validation messages follow the field direction and stay associated with it.
- Placeholders are localized, not concatenated.
- Keyboard shortcuts are direction-independent.

### Chat

- Every chat message stores its language; the UI renders its base direction from
  that metadata. Legacy messages without metadata use script detection.
- Message container direction comes from the message language.
- User/assistant alignment can follow the locale, but content direction follows
  the message language.
- Inline code/URLs isolated LTR.
- Code blocks LTR.
- Tool activity and citations localized, with English identifiers preserved.
- Mobile composer uses `dir="auto"` for raw input; send/stop position is logical
  and stable.

### Markdown

Custom renderers for:

- paragraphs (`dir` from language metadata);
- headings;
- lists (markers on the correct side);
- blockquotes;
- tables (logical alignment; code/numbers may be LTR);
- inline code (`<code dir="ltr">` + isolation);
- links (`<bdi>` for URLs/labels);
- code blocks (`<pre dir="ltr">`);
- images (no mirroring);
- footnotes/citations.

Sanitize with a strict schema; disallow raw HTML and dangerous URLs.

---

## 6. AI content generation

- Generate content in the requested locale; do not translate word-for-word.
- Keep code, identifiers, library names, commands, versions, URLs, and labels in
  English.
- Use Persian punctuation and natural phrasing.
- Explicitly instruct the model not to insert bidi control characters.
- Store `language` with every message/section.
- If a summary is unavailable in the active locale, show the English fallback
  with a clear label and offer generation; never silently show wrong-direction
  content.
- Chat system prompt: "Respond in the user's locale. Preserve technical terms in
  English. Do not use LRM/RLM controls. Use code fences for code."

---

## 7. Test fixtures

Create a `/dev/bidi` page and Playwright tests with these strings:

1. Persian sentence starting with an English term:
   `React یک کتابخانه جاوااسکریپت برای ساخت رابط کاربری است.`
2. English sentence containing Persian:
   `The maintainer wrote "سلام دنیا" in the README.`
3. Persian with inline code and URL:
   `برای نصب از \`pnpm install\` و https://example.com استفاده کنید.`
4. Persian with a version and number:
   `نسخه 2.6.0 در تاریخ ۱۴۰۵/۰۹/۰۹ منتشر شد.`
5. Code block inside a Persian message.
6. Table with Persian labels and Latin numeric/technical columns.
7. Long unbreakable identifier in a Persian paragraph.
8. Mixed emoji and RTL text.
9. A maliciously mixed string with control characters (should be sanitized).
10. The same content in English for comparison.

Assertions:

- `html[dir]`, computed `direction`, `text-align`.
- Element bounding boxes (list markers, icons, close buttons).
- No horizontal page overflow at 360 px.
- Screenshot comparison for key screens in both locales and themes.
- axe accessibility checks.

---

## 8. Common mistakes to reject in review

- `dir="auto"` on AI paragraphs.
- `text-align: left/right` in shared components.
- `margin-left/right` instead of logical properties.
- Global `direction: rtl` that also flips code.
- Translating code identifiers or repo names.
- Using `left`/`right` icons without mirroring logic.
- Persian text with Latin punctuation or missing ZWNJ where needed.
- Caching a rendered page without locale in the key.
- Assuming Persian is "Arabic" for fonts, plurals, or dates.
- Testing only with translated labels, not mixed content.

---

## 9. Open questions

- Default numeral style for each locale.
- Persian calendar default vs option.
- Whether to support a third locale later; architecture should not assume exactly
  two.
- Whether to add a user-facing "force direction" control for rare mixed content.
