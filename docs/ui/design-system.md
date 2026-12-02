# Gitipiti UI Design System

| Field | Value |
|---|---|
| Status | Implemented Stage 6 |
| Related | [mobile UX](mobile-ux.md), [i18n/RTL](../i18n/rtl-guidelines.md), [PWA manifest](../../app/manifest.ts) |

## 1. Principles

Gitipiti is a daily productivity tool, not a marketing site. The interface is
repository-first, quiet, and text-led.

- **GitHub-inspired neutral foundation.** White, near-black, and cool gray
  surfaces. A restrained blue is reserved for links and focus. Green is not a
  brand color.
- **Content before chrome.** No hero or promotional copy. Discovery begins
  immediately after a compact heading and controls.
- **One design language.** Buttons, cards, dropdowns, dialogs, navigation, and
  chat use the same radii, borders, shadows, spacing, and motion.
- **Liquid glass only where it helps.** Sticky navigation, dropdowns, the chat
  header/composer, and the floating dock may use translucent surfaces and blur.
  Content cards remain opaque and readable.
- **Mobile is designed, not squeezed.** Target widths are checked from 320 px.
  The page must never overflow horizontally.

## 2. Tokens

Defined in `app/globals.css` as CSS variables:

| Token family | Use |
|---|---|
| `--bg`, `--surface`, `--surface-2`, `--surface-3` | Neutral layers |
| `--text`, `--muted` | Primary and secondary text |
| `--border`, `--border-strong` | Hairlines and controls |
| `--accent`, `--accent-ink`, `--accent-soft` | Primary action / active state |
| `--link`, `--ring` | Links and focus |
| `--glass`, `--glass-strong`, `--glass-border` | Liquid-glass surfaces |
| `--radius-xs/sm/md/lg/xl` | 6 / 8 / 10 / 12 / 16 px |
| `--shadow-sm/md/float` | Restrained layered depth |

Dark mode overrides the same tokens under `html[data-theme="dark"]`; do not
hardcode colors inside new components.

## 3. Components

- `components/ui/button.tsx` is the button primitive. Variants:
  `primary`, `secondary`, `ghost`, `danger`; sizes `sm`, `md`, `icon`.
- Inputs/selects use `.input` / `.select` tokens and a consistent focus ring.
- Cards use `.repo-card` for repository feed items and `.surface` for supporting
  panels.
- Dropdowns/popovers use `.menu-popover` and `.menu-option`.
- The mobile dock uses `.bottom-dock-wrap`, `.bottom-dock`, and
  `.bottom-dock-item`; icons are sufficient, labels are available to assistive
  technology through `aria-label` and `title`.
- Chat uses a centered compact repository switcher, a 3rem header, and an
  icon-only send action.

When adding a new visual pattern, add a token/component layer rather than
copying one-off Tailwind values.

## 4. Responsive rules

- 320–639 px: single-column repository feed, compact header, hide nonessential
  collection metrics, floating glass dock, stacked/compact controls.
- 640–899 px: wider layout and normal summary surfaces.
- 900–1119 px: two-column feed; toolbar in a row where space permits.
- 1120 px+: three-column feed and the desktop conversation sidebar.
- Intentional horizontal scrolling is limited to code blocks, wide tables, and
  the segmented filter strip on narrow screens. The document itself must not
  scroll horizontally.
- Main content clears the floating dock with bottom padding; safe-area insets are
  respected in standalone mode.

## 5. Iconography and motion

- Use lucide icons with 1.8/2 stroke weight, 13–19 px depending on context.
- Repository cards do not use decorative avatar icons. Language is represented
  with a small neutral dot and text.
- Interactive transitions are 150–200 ms. Respect
  `prefers-reduced-motion`. The dock uses a subtle active tint and 0.94 press
  scale rather than decorative animation.

## 6. PWA and standalone behavior

- `app/manifest.ts`: standalone display, fullscreen/standalone/minimal-ui
  overrides, 192/512/maskable icons, shortcuts, scope, and start URL.
- `public/sw.js` caches hashed static assets and provides a network-first
  navigation fallback. The SW is registered only in production.
- iOS metadata includes `apple-mobile-web-app-capable`, black-translucent status
  bar, title, and a 180px apple-touch-icon.
- `viewport-fit=cover` plus safe-area CSS keeps content clear of notches and the
  home indicator. Chat uses `100dvh`.
- If an old PWA was installed before these metadata changes, remove and reinstall
  it to pick up the new manifest/display mode.
