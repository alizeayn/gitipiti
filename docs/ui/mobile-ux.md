# Mobile-First UX Guidelines

| Field | Value |
|---|---|
| Status | Proposed design for review |
| Stage | Stage 0 |
| Related | [`spec.md`](../../spec.md) §15, §16; [`rtl-guidelines.md`](../i18n/rtl-guidelines.md) |

The mobile experience is a first-class product, not a responsive afterthought.
Design at 360–430 px first, then add desktop density. Every primary workflow must
be comfortable with one hand, a virtual keyboard, and a slow network.

---

## 1. Principles

1. **Thumb-first.** Primary actions live in the lower half or a sticky action bar.
2. **One decision at a time.** Cards and summary sections use progressive
   disclosure; avoid dense multi-column panels.
3. **No hover dependency.** Every action is visible or reachable by tap/long-press
   with an accessible alternative.
4. **Keyboard-aware.** Chat and forms handle the virtual keyboard without hiding
   the field or the send button.
5. **Safe areas.** Respect iOS notch/home indicator and Android gesture insets.
6. **Fast feedback.** Skeletons, optimistic feedback, and visible background
   status; never a blank screen while processing.
7. **Bilingual.** RTL and LTR layouts are designed together; icons and controls
   mirror correctly.
8. **Installable.** Standalone PWA behavior, offline shell, update prompt.

---

## 2. Navigation

Bottom tab bar (persistent, safe-area aware):

| Tab | Destination |
|---|---|
| Today | Daily discovery feed. |
| Saved | Saved/starred and recently viewed projects. |
| Chat | Current/recent project chats. |
| Settings | LLM, locale, theme, data, processing. |

- Active tab is visually and semantically indicated (not color-only).
- The project detail header includes a back action and a sticky "Ask" action.
- Filters open in a bottom sheet, not a cramped popover.
- Desktop uses a sidebar; the information architecture is the same.

---

## 3. Today / discovery feed

- One card per project:
  - rank/trend signal and "why this" reason;
  - owner/name, short description, language, stars/velocity;
  - processing status (summary ready/pending/partial);
  - like/dislike and save actions.
- Actions are at least 44 × 44 px and reachable with a thumb.
- Filters: date, source (Trending/Explore), language, topic, saved/hidden.
- Pull-to-refresh plus an explicit refresh button; show the last updated time.
- While summaries are being generated, cards show known facts and a subtle
  "preparing summary" state. Do not block the list.
- Infinite scroll uses cursor pagination and preserves scroll position on return.
- Offline: show the last successful list with an offline banner; disable refresh.

---

## 4. Project detail

- **Sticky compact header:** name, owner, stars, language, feedback, ask action.
- **Tabs:** Overview, Code, Issues, Pull requests, Activity, Chat. Use a
  horizontally scrollable segmented control; active tab stays visible.
- **Overview:** section cards (purpose, maintainers, status, traction, stack,
  architecture, development, contribution). Each section:
  - starts collapsed to a summary line;
  - expands without a full-page reload;
  - shows evidence chips (`README.md`, `src/...`, GitHub URL);
  - shows freshness/model metadata in a subtle footer.
- **Code:** repository tree/search; file view is LTR with its own horizontal
  scroll; "Ask about this file" inserts context into chat.
- **Issues/PRs:** virtualized list, filters in a sheet, contribution fit badge,
  detail opens as a full-screen sheet or route.
- **Activity:** lazy-load charts below the fold; no chart library on first paint.
- **No horizontal page scroll.** Code, tables, and long identifiers scroll inside
  their own containers.

---

## 5. Chat

### 5.1 Layout

- Full-screen route with a compact header (project name, status, menu).
- Message list scrolls; composer fixed at the bottom above the safe area.
- Tool activity is collapsed by default ("Inspected 3 files, 2 issues").
- Citations are tappable chips; code blocks scroll horizontally.
- A "jump to latest" button appears when the user scrolls away from the bottom.

### 5.2 Composer

- Auto-growing textarea (up to ~6 lines), send/stop button, attach-free in v1.
- Respects `visualViewport`/keyboard insets; the field stays visible when the
  keyboard opens.
- Draft persists across tab switches, project navigation, and rotation.
- Send via button on mobile; desktop may support Enter to send with a documented
  modifier for newline.
- Disabled/sending/streaming/error states are distinct.
- RTL/LTR input uses `dir="auto"`; the rendered message uses explicit language
  metadata.
- No hover-only actions on messages; copy/retry are in a tap menu.

### 5.3 Streaming

- Tokens render incrementally with a stable layout.
- Stop preserves the partial answer and offers retry.
- If the connection drops, show a reconnect/retry state; do not duplicate the
  message.
- Provider-blocked errors link to Settings and preserve the draft.

---

## 6. Settings

Mobile Settings is a full-screen route with sections:

1. **LLM provider**
   - masked API key, last 4, last validated, status;
   - add/replace/revoke;
   - test connection;
   - provider health and blocked reason.
2. **Models**
   - default model;
   - discovery/summarization model;
   - project profile model;
   - agent/chat model;
   - translation model;
   - agent thinking level (default medium).
3. **Processing**
   - concurrency (advanced, bounded);
   - monthly budget;
   - pending/blocked task counts;
   - resume after a fix.
4. **Appearance & language**
   - locale, theme, numerals, Persian calendar.
5. **Data**
   - export, delete, clear cache, sign out.

Rules:

- Sticky save bar; only one primary save action at a time.
- API key field uses a masked input with show/hide and paste; never autocomplete
  or store in browser storage.
- Model picker is a bottom sheet with searchable options and current selection.
- Validation errors appear inline and preserve the form.
- A successful key save shows the new masked hint and clears the blocked banner.
- Destructive actions require confirmation and, where relevant, re-auth.
- Settings is never cached by the service worker.

---

## 7. Responsive breakpoints

| Breakpoint | Layout |
|---|---|
| `< 640 px` | Single column, bottom tabs, full-screen chat/Settings, sheets. |
| Discovery mobile | Stacked hero, taste card, two-column stats, filter chips/scroll, 24-card progressive feed, bottom-sheet repository intake. |
| `640–1023 px` | Single column with wider cards; collapsible sidebar or top nav. |
| `≥ 1024 px` | Sidebar + main content; chat opens as a dedicated `/chat/[id]` route rather than a cramped right panel. |
| `≥ 1440 px` | Wider content with max line length; no stretched text. |

Use container queries where a component's layout depends on its container, not
only the viewport.

---

## 8. Performance

- Initial JS budget ≤ 200 KB gzip for Today.
- Lazy-load charts, code editors, and secondary tabs.
- Virtualize long lists.
- Self-host/subset fonts; avoid layout shift.
- Cache the app shell and last daily list; network-only for chat/settings.
- Measure on a mid-tier mobile profile and a throttled network.
- Test cold start from the installed PWA.

---

## 9. Accessibility

- WCAG 2.2 AA; 44 × 44 px targets.
- Semantic headings and landmarks; visible focus; keyboard support.
- Screen-reader labels for icon buttons and status changes.
- Pause auto-scroll while the reader is scrolled up; show a persistent "Latest"
  control instead of forcing the viewport to the newest token.
- Keep the composer above the on-screen keyboard and safe-area inset.
- Code blocks scroll horizontally and remain LTR; tables fit two-column mobile
  layouts and scroll when wider.
- On desktop the conversation gains a prepared-repository sidebar; mobile keeps
  the compact project switcher and hides the sidebar.
- The empty conversation offers three starter prompts rather than a blank pane.
- The mobile navigation is a floating glass dock with four icons (Discover,
  Saved, Chat, Settings), no text labels, a subtle active tint, and safe-area
  insets. It intentionally does not stretch across the full viewport.
- The installed PWA uses standalone/fullscreen display, safe-area padding, a
  black-translucent iOS status bar, and `viewport-fit=cover`; the document must
  not scroll horizontally at 320–430 px.
- Live region announcements for streaming chat, but do not announce every token.
- Reduced motion; no autoplay.
- RTL screen-reader behavior tested on iOS/Android.

---

## 10. Testing checklist

- [ ] 360 × 640 and 390 × 844: no overlap, clipping, or page-level horizontal
      scroll.
- [ ] Keyboard open: composer visible, send reachable, conversation not hidden.
- [ ] Rotation and tab switch preserve the chat draft.
- [ ] Bottom tab bar respects safe areas.
- [ ] Long Persian/English mixed content and inline code render correctly.
- [ ] Settings: add/replace key, test, model change, error, success.
- [ ] Discovery list remains usable while summaries are pending.
- [ ] Offline shell and last daily list.
- [ ] Install prompt/standalone mode on iOS Safari and Android Chrome.
- [ ] Lighthouse mobile performance/accessibility budgets.
- [ ] axe/Playwright accessibility checks on key routes.
