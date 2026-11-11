# grb-js Web UI Overhaul — Product, Interaction & Implementation Spec (v2)

**Status:** landed spec, round 111 (2026-11-11). Implementation is phased (§24); no phase may break the rule-6 DOM contract.
**Scope:** the browser host's DOM overlay only — `apps/web/index.html`, `apps/web/ui/**`, host wiring in `apps/web/main.js`, styles and build. **The game-rendering canvas (`#view`) and everything drawn into it are explicitly out of scope for this pass** (user law 2026-11-11): world raster, sprites, tint and camera stay byte-faithful; the DOM remains a projection, never a source of truth (AGENTS.md rules 5–6, pixels-vs-DOM split).
**Supersedes:** the attached `bg2_browser_ui_spec.md` (v1). v1's product principles survive; everything below sharpens, corrects or replaces them where v1 was silent, framework-agnostic, or in conflict with later user laws recorded in the code.
**Stack (user law):** HTML5 + CSS/SCSS + Preact only, plus **existing BG2 sprites/resources**. No component library, no CSS framework, no state library, no icon font, no replacement art.
**References:** AGENTS.md (rules 1–10, rendering split); `docs/engine/decisions.md` (UI entries 2026-11-07…11-10); `apps/web/ui/*.jsx` (current window layer); `e2e/viewer.spec.js` (DOM contract); reference screenshots 111/222/333 (classic BG2 game/inventory/record) and 444 (EE inventory) — used as _information-architecture_ references, never as chrome to copy.

---

## 0. What changes from v1, and why

| #   | v1 stance                                                               | v2 decision                                                                                                                                                                                      | Reason                                                                           |
| --- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| 1   | "Dark neutral charcoal panels, subtle translucency"                     | **Frosted-glass system** with exact tokens (§3): translucent umber glass, `backdrop-filter: blur+saturate`, hairline edges, warm parchment text, BG2 gold accent                                 | User law 2026-11-11: "minimalistic, maybe semi-transparent frozen glass"         |
| 2   | "No particular frontend framework required"                             | **Preact only**, plain ES modules + JSDoc; SCSS compiled by an esbuild plugin                                                                                                                    | Repo law (AGENTS.md tech stack); user stack law                                  |
| 3   | Silent on the top debug row                                             | **Debug row retired as a row.** Its controls reorganize into a movable, resizable, open/close **rectangular Debug Panel**, open by default in dev/debug builds (§6)                              | User law 2026-11-11                                                              |
| 4   | Silent on DOM ids                                                       | **ID/e2e contract table** (§24): every rule-6 id and every id/class asserted by `e2e/viewer.spec.js` has a named new home; e2e stays green each phase                                            | AGENTS.md rule 6                                                                 |
| 5   | Log auto-scroll "only if at bottom"                                     | **Pin-to-newest ON by default** (user law 2026-11-10 in `overlays.jsx`); v1's smart unpin becomes an opt-in preference (§10)                                                                     | Later user law wins; v1 behavior preserved as a setting                          |
| 6   | Inventory default 760×540                                               | Compact default **460×360**, resizable up to v1's two-pane layout; compact density is the default everywhere                                                                                     | User compactness laws 2026-11-10                                                 |
| 7   | Party dock / action dock / spellbook / map described but absent in host | Specified as **new surfaces** with real asset pipelines (§8, §9, §14, §16) and phased delivery                                                                                                   | Host today has only a single-PC HUD strip                                        |
| 8   | Emoji-free implication, generic icons                                   | **Original BAM/BMP art for game content; inline SVG for chrome glyphs; emoji retired except where e2e pins it** (💰 gold readout)                                                                | User asset law + cross-platform glyph consistency                                |
| 9   | Touch "optional"                                                        | Touch is a **first-class fallback**: header drag, bottom-sheet windows, ≥40 px targets under 720 px                                                                                              | Browser host runs on tablets; current code disables touch drag — a defect to fix |
| 10  | Pause indicated in log only                                             | **Persistent pause indicator** in the status chip, visible with every panel closed                                                                                                               | v1 §3.5 already demanded it; host never built it                                 |
| 11  | v1 silent on the game-folder entry                                      | **"Open game folder…" is permanent and first-class**: a visible top-left session button in _every_ state, plus the pre-boot invitation card; never in the Debug Panel, never buried in a popover | User law 2026-11-11 (follow-up): it is the only way to start a new game          |

Everything else in v1 (world-first, progressive detail, engine-authoritative mutations, dialogue≠log, least-disruptive feedback channel, explicit pause policy) is retained and restated below in sharpened form.

---

## 1. Product principles

1. **World first.** The canvas fills the viewport edge-to-edge, including under every panel. No permanent ornamental frame, no thick sidebar (contrast screenshot 111: the original stone sidebars eat ~10% of the width; we reclaim it). Toggling UI never resizes the world.
2. **Original content, modern chrome.** Portraits, item/spell icons, paperdoll and map art are the game's own bytes. Window chrome is minimal frosted glass — never a stone-and-dragon reproduction.
3. **Low persistent clutter.** Default visible chrome: status chip (top-left), party dock (right), action dock (bottom-center), log preview (bottom-left, 3 lines), nav rail (left, collapsed to icons). Everything else opens on demand.
4. **Player-controlled workspace.** Every window moves, resizes, minimizes, focuses, persists. Layout reset is one action.
5. **One source of truth.** Stores hold view-ready projections pushed by the host; mutations go through bound handlers into `@grb/sim`. The UI never guesses combat, prices, spell availability or dialogue conditions; rejected actions keep prior state and show the engine's reason.
6. **Progressive detail.** Glance → hover tooltip → detail popover → full window. Dense stats never require opening a window just to read HP.
7. **Keyboard and mouse first, touch supported.** Every frequent action has a key; every key is shown in a tooltip; text inputs swallow game hotkeys.
8. **Pause is explicit and visible.** Opening panels never changes pause state by default; auto-pause is an opt-in preference; a game paused before a panel opened is never auto-resumed.
9. **The interface disappears.** Idle chrome dims; glass stays quiet; motion is short and purposeful; `prefers-reduced-motion` removes it entirely.

---

## 2. Stack, files, build

- **Preact** (existing dep) with esbuild automatic JSX. No other runtime deps. `fflate` stays save-only.
- **SCSS** authored under `apps/web/ui/styles/`, compiled by a ~25-line esbuild plugin (`onLoad /\.scss$/ → sass.compile(...).contents`, `loader: "css"`). `sass` is the single new **devDependency** (rule 9 pre-approval; web-host only — packages stay bundler-agnostic).
- **Build wiring:** replace the inline esbuild CLI in `package.json` (`build:web`, `watch:web`) with `node scripts/build-web.mjs [--watch]` so the CLI and `scripts/dev-web.js` share one config (entries, `__GRB_DEV__` define, JSX, scss plugin). `dev-web.js` keeps its SSE live-reload; CSS changes reload the page like JS changes.
- `index.html` loses its entire inline `<style>` and the `<header>` row. It links `dist/main.css`; `main.js` imports `ui/styles/index.scss`.
- **CSS architecture:** `@layer tokens, base, glass, chrome, windows, surfaces, utilities;` — tokens are custom properties only; every component reads tokens, never hard-codes palette values. Nesting and `color-mix()` allowed (Chromium-first, ES2022-era browsers).
- **Proposed file tree** (new files only; existing files evolve in place):

```
apps/web/ui/styles/  index.scss _tokens.scss _base.scss _glass.scss _scrollbars.scss
                     _window.scss _shell.scss _debug.scss _party.scss _actions.scss
                     _log.scss _dialog.scss _inventory.scss _record.scss _spellbook.scss
                     _journal.scss _map.scss _menus.scss _toasts.scss _settings.scss
                     _responsive.scss
apps/web/ui/         shell.jsx session.jsx debug.jsx party.jsx actions.jsx
                     settings.jsx help.jsx geometry.js hotkeys.js tooltip.js
apps/web/            portraits.js  (CRE portrait BMP → PNG service, mirrors icons.js)
scripts/             build-web.mjs esbuild-scss.mjs
```

- `geometry.js` extracts the existing clamp/persist/load helpers from `windows.jsx` so `WindowPanel`, `PlayerHud` and the Debug Panel share **one** geometry law (full-fit clamp, 4 px drag threshold, `grb-win-<id>` persistence).
- No TypeScript, no build step for packages, core stays dependency-free (rules 3–4).

---

## 3. Visual language — frosted glass tokens

Derived from the host's existing palette (index.html) and BG2's own gold/parchment/ember family, so the glass belongs to this game and could not be pasted onto another product.

### 3.1 Glass recipe

| Token             | Value                             | Use                                                  |
| ----------------- | --------------------------------- | ---------------------------------------------------- |
| `--glass-thin`    | `rgba(18,15,12,.38)`              | log preview, hint chip, idle docks                   |
| `--glass`         | `rgba(18,15,12,.55)`              | window bodies (text floor: never lighter under text) |
| `--glass-strong`  | `rgba(14,12,9,.72)`               | menus, popovers, tooltips, toasts, debug panel       |
| `--glass-fill`    | `rgba(255,255,255,.06)`           | control fills, title bars                            |
| `--glass-fill-hi` | `rgba(255,255,255,.12)`           | hover fills                                          |
| `--blur`          | `saturate(1.25) blur(12px)`       | focused/active surfaces                              |
| `--blur-calm`     | `saturate(1.1) blur(6px)`         | unfocused windows when >4 are open (§22)             |
| `--hair`          | `1px solid rgba(232,224,208,.16)` | all edges                                            |
| `--shadow-1`      | `0 8px 28px rgba(0,0,0,.45)`      | windows                                              |
| `--shadow-2`      | `0 12px 36px rgba(0,0,0,.55)`     | focused window, menus                                |

`@supports not (backdrop-filter: blur(1px))` → glass tokens fall back to opaque `--panel #201c17` at 97% alpha; everything else unchanged. Glass is **never** used under 12 px body text without the `.55` alpha floor (contrast law, §21).

### 3.2 Palette (8 families)

| Role                                 | Token      | Value     | Source                                           |
| ------------------------------------ | ---------- | --------- | ------------------------------------------------ |
| Background umber                     | `--bg`     | `#14120f` | existing                                         |
| Surface umber                        | `--panel`  | `#201c17` | existing                                         |
| Parchment text                       | `--text`   | `#e6ddcb` | brightened existing `#d8cfc0` for glass contrast |
| Dim parchment                        | `--dim`    | `#a89b86` | brightened existing `#9a8f7d`                    |
| Gold accent (focus/selection/titles) | `--accent` | `#c9a227` | existing, BG2 gold                               |
| Info / dialogue blue                 | `--info`   | `#7fb3ff` | existing log dialog hue                          |
| Success / world moss                 | `--ok`     | `#9ecf9e` | existing log world hue                           |
| Warning amber                        | `--warn`   | `#d9a441` | existing trade hue family                        |
| Danger ember                         | `--bad`    | `#c05f55` | existing HP-bar red family                       |
| Combat rose                          | `--combat` | `#e8b0a4` | existing log combat hue                          |
| Arcane violet (spells/effects)       | `--arcane` | `#a68fd6` | new, separable by luminance from info blue       |

Color never carries meaning alone: every status also has an icon or label (§21).

### 3.3 Type, spacing, density, scale, motion

- Type: `system-ui` stack; base `14px/1.45`; window titles 12 px/600, `letter-spacing:.05em`, small-caps feel; numbers `font-variant-numeric: tabular-nums`; values/timestamps `ui-monospace,SFMono-Regular,Menlo,monospace`. Fantasy display faces are **not** bundled (asset law); the gold small-caps title treatment carries the flavor.
- Spacing rhythm 4/8/12/16/24; radii: window 10, control 7, chip 999; hairlines everywhere, no ornate borders.
- Density: **compact default** (control height 24, item tile 40, log row 18); `comfortable` preference → 28/46/22.
- UI scale 80/90/100/110/125/150% implemented as root `font-size` (all chrome sizes in `rem`); browser zoom respected; viewport clamp still wins.
- Motion tokens: `--t-fast:120ms`, `--t-win:160ms`, `--t-toast:200ms`, easing `cubic-bezier(.2,.8,.2,1)`. Window open: opacity 0→1 + scale .98→1; close: reverse; toast slide 8 px; **no** typewriter, no ambient animation, no parallax. `prefers-reduced-motion: reduce` → all durations 0.
- **Scrollbars** (every scrollable surface, in the artifact's own language): width 10 px; track transparent with a hairline left edge; thumb `color-mix(in srgb, var(--accent) 35%, transparent)`, hover 60%; radius 999; `scrollbar-width: thin; scrollbar-color:` Firefox equivalents.
- Focus: `:focus-visible` ring `2px solid color-mix(in srgb, var(--accent) 80%, white 0%)`, offset 2 px, on every interactive element including window headers and tiles.

### 3.4 Z-scale (single source in `_tokens.scss`)

| Layer                                           | z                           |
| ----------------------------------------------- | --------------------------- |
| canvas `#view`                                  | 0                           |
| world popups `.grb-popups`                      | 4                           |
| hint chip                                       | 6                           |
| docks / nav rail / status chip                  | 10                          |
| windows (base; focus raises via shared counter) | 20+                         |
| debug panel                                     | window layer (same counter) |
| `#ctx-menu`                                     | 60                          |
| session popover                                 | 62                          |
| tooltips                                        | 70                          |
| toasts                                          | 80                          |
| help overlay / confirm modals                   | 90                          |

---

## 4. Shell & default layout

```
┌──────────────────────────────────────────────────────────────────────┐
│ [⏸ AR0602 · 12:40] [🗀 Open game folder…] [☰]           ┌──────────┐   │
│ (status chip + permanent #pick + session menu)        │ party    │   │
│ ┌─nav─┐                                               │ dock     │   │
│ │ 🎒  │            world canvas (untouched)           │ 6 slots  │   │
│ │ 📜  │                                               │ vertical │   │
│ │  … │                                               └──────────┘   │
│ ┌log preview──────┐        ┌action dock──────┐                        │
│ │ 3 lines, glass  │        │ icons · quicks  │                        │
│ └─────────────────┘        └─────────────────┘                        │
└──────────────────────────────────────────────────────────────────────┘
```

- `#stage` becomes the whole body; `#ui` (pointer-events:none root, children auto) hosts everything. The static `<header>` is deleted.
- **Pointer isolation law:** any pointerdown/scroll/drag inside a UI surface stops propagation before the canvas handlers; hovering UI never produces world selection/movement previews; text selection inside panels never issues world commands. Canvas listeners attach to `#view` only (already true; keep it that way as chrome grows).
- **Status chip (top-left):** pause glyph (⏸/▶ as SVG, gold when paused, pulsing dot only while paused), area resref/name, game time when known. Pause stays visible even with every window closed and every dock hidden.
- **Permanent `#pick` button (top-left, beside the chip):** "Open game folder…" in every state — the only way to start a new game (user law, §7). Never hidden, never in the Debug Panel, never popover-only.
- **Session menu ☰ (top-left):** opens the Session popover (§7) for area/save/layout/settings actions.
- **Master sound control (top):** one visible speaker button mutes everything in a single action and shows the current state; **default master volume 50%** (user law 2026-11-11: cues were too loud at unity). A volume slider lives in the Session popover; both persist (`grb-volume`, `grb-muted`) and ride one master GainNode in `apps/web/sound.js`.
- **Nav rail (left):** 32 px icon column, collapsible to a single ☰-style chip; entries: Inventory, Record, Spellbook, Journal, Map, Log, Settings, Help. Open windows show a gold dot; tooltips carry the hotkey. Rail auto-dims to 60% after 4 s idle, restores on hover/focus.
- **Safe areas:** all docks respect `env(safe-area-inset-*)`; windows clamp to the visual viewport (existing full-fit law).
- **Responsive:** ≥1366 px as drawn; 720–1366 compact density, preview 2 lines; <720 px party dock becomes a horizontal strip top-right, nav rail becomes a bottom-left popover, windows open as bottom sheets (full-width, max-height 70 vh, still draggable on desktop), dialogue options always visible and scrollable.

---

## 5. Window manager v2 (evolves `ui/windows.jsx`)

Retained laws (user requests already in code): drag by title **and** body (4 px threshold, never over controls), 8 resize handles, full-fit viewport clamp on browser resize, per-id persistence, placement hints (`hint.seq`), center-on-request, z-raise on focus.

Added:

1. **Minimize / maximize-restore** buttons beside close. Minimized windows live as chips in a bottom-right "shelf" (glass-thin); clicking restores geometry. Maximize = viewport minus 8 px insets, restore returns prior geometry.
2. **Touch drag** on headers (current code returns early for `pointerType==="touch"` — remove that gate for headers; keep body-drag mouse-only to protect scrolling). `touch-action:none` on headers/handles only.
3. **Keyboard window management:** focused window header responds to arrows (move 8 px, shift = 1 px), `Alt+arrows` resize, `Esc` close per unwind order (§19), `Enter` on header toggles maximize. Headers are focusable (`tabindex=0`, `role="dialog"`, `aria-label=title`).
4. **Identity:** one window per (type, context) — e.g. record per character, container per interaction. Re-opening focuses instead of duplicating (v1 §4.1).
5. **Persistence schema v2:** `grb-win-<id>` = `{v:2,x,y,w,h,min:false}`; v1 entries migrate by merge; **Reset UI Layout** (Settings + session menu) clears all `grb-win-*` keys (including `grb-win-devtools`) plus `grb-hud` and re-applies defaults.
6. **Escape unwind order** (single law, §19): active drag → tooltip/ctx-menu → topmost dismissible window (dialog choices first) → world targeting.
7. **Context invalidation:** merchant/container/conversation windows close or go read-only with a one-line reason when the engine ends the interaction (v1 §4.1).
8. **Snapping (optional, default off):** 8 px edge snap + sibling-window alignment guides while dragging; never docks automatically.
9. Window chrome classes `.grb-win/.grb-title/.grb-body/.grb-rz-*` remain (e2e hooks, §24).

---

## 6. Debug Panel — the retired top row, reorganized

**User law 2026-11-11:** the topmost debug row becomes a separate, movable, openable/closeable panel, **open by default in dev/debug builds**, reorganized as a **rectangle**, not a row.

### 6.1 Form & behavior

- Root is `<details id="devtools">` styled as a floating rectangle on the window layer. `<summary>` is the header: grip icon + "Developer" title + open/close chevron + close ✕. Native details/summary gives keyboard toggle (Enter/Space) and keeps the e2e selector `#devtools summary` alive.
- **Default open** when `__GRB_DEV__ === true` (dev server define) **or** `?grbLog=debug|verbose` **or** `?grbDebug=1`. Release builds: closed, but the collapsed summary pill remains visible top-left beside the status chip, and **F9** toggles it in every build (web-native deviation, documented).
- **Movable/resizable:** summary drag uses the shared geometry law (4 px threshold so a plain click still toggles); 8 handles or at least SE; default geometry `{x:56,y:52,w:384,h:460}` (x=56 keeps the left nav rail clear); persisted as `grb-win-devtools` including `open`.
- **Rectangular interior:** two-column grid of `<fieldset>` groups (one column under 480 px panel width). Groups and controls:

| Group        | Controls (id → default)                                                                                                                                                                  | Build gate          |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Simulation   | `#walk` walk sim → on; `#party-ai` Party AI → off; `#tick-speed` Tick speed → 1 (labels/options unchanged: Normal/5×/10×)                                                                | tick-speed dev-only |
| Overlays     | `#ents` entities → on; `#grid` grid dots → on (keep `#gridwrap` wrapper); highlight checkboxes `#hl-portals #hl-actors #hl-enemies #hl-chests #hl-doors #hl-areas` → on (keep `#hlwrap`) | all builds          |
| Logging      | `#loglevel` select (options/values unchanged, default 4) + "open Game Log" link-button                                                                                                   | all builds          |
| Harnesses    | `#harness` `#scripts` `#dlgs` (open-in-new-tab buttons, titles unchanged)                                                                                                                | dev-only            |
| Campaign lab | `#regen` ⚒ new hero (title text unchanged)                                                                                                                                               | dev-only            |

- Dev-only groups render only when `__GRB_DEV__ || ?grbDebug=1`; release panel shows Simulation (walk/party-ai), Overlays, Logging — player-safe diagnostics.
- Every control keeps its **accessible name** exactly as today (`Tick speed` label, `Party AI` checkbox name, `entities`, `walk sim`, `grid dots`) — e2e uses `getByLabel`/`getByRole`.
- The panel never pauses the game, never steals world clicks, and its scrollable body uses the artifact scrollbar.
- Session/player controls do **not** live here: `#pick` is the **permanent top-left button** (§7), and `#areas`/saves live in the Session popover — release players never need the debug panel to start or manage a game.

### 6.2 e2e compatibility (mandatory)

- `#devtools summary` clicks keep working; because dev now boots **open**, the existing double-click test in `viewer.spec.js` must become open-state-aware in the same phase: assert `[open]` at boot, click to close, assert closed, click to reopen, then operate `Tick speed`. (Selector contract unchanged; only the test's open/close choreography changes.)
- `#gridwrap` visible while open; `#walk/#ents/#hl-*` checked defaults unchanged; `#loglevel` remains visible at boot in dev (its `selectOption` test needs no menu opening).

---

## 7. Session & status — "Open game folder" is always present

**User law (2026-11-11, follow-up):** the open-game-folder invitation **must be present anyway** — in every state, before and after boot, with any windows or dialogue open. It is **not** part of the Debug Panel and not a menu-only action: it is the **only possible way to start a new game**, so it is a first-class, permanently visible session control.

- **`#pick` — permanent top-left button.** Glass control with folder SVG + label "Open game folder…". Pre-boot it carries the full label; after boot it may condense to folder icon + "Open…" to save space, but it stays visible and one click away, and its accessible name remains "Open game folder…" in all states. One instance at all times; it never moves into the Debug Panel or the Session popover.
- **Pre-boot invitation card (`#empty`).** Centered glass card: title, one-line provenance hint (`chitin.key`, extract script), and a large CTA. The CTA is a _separate_ element (`data-action="pick"`, no duplicate id) that invokes the same handler as `#pick`; the card is removed on boot exactly as today, while `#pick` remains in the top-left cluster.
- **Session popover** (☰, z 62, glass-strong) holds the rest of the old row's player half: `#areas` select (same option contract: placeholder "— N renderable areas —" + resrefs), `#resume-autosave` (hidden until an autosave exists), `#export-save`, `#import-save` (+ hidden `#import-save-file`), divider, **Reset UI Layout**, **Settings**, **Help**.
- `#areas` change still loads the area exactly as today; e2e assertions on `#areas` (`toBeEnabled`, option texts, `toHaveValue`) pass with the popover closed because they never require visibility.
- Status chip shows pause + area + time; time source is engine game-time when available, else hidden (never fabricate).
- Starting a new game while one is loaded goes through `#pick` → the existing boot path (install swap, autosave resume offer, area list rebuild); no dev control is ever required for it.

---

## 8. Party dock (right edge)

- Six vertical slots, 56 px wide (compact 48), original **small portraits**: new `apps/web/portraits.js` service mirrors `icons.js` — CRE `smallPortrait` resref (`core/formats/cre.js:401`) → `decodeBmp` (`core/formats/bmp.js`, port of BMPImporter) → PNG data URL, cached; missing portrait → glass slot with initials ghost (CSS, not new art).
- Each slot: portrait (aspect preserved, consistent center-crop rule), 3 px HP bar under it (ok/warn/bad by ratio), selection ring gold, status badges (dead/unconscious/held/poisoned/silenced) as 12 px SVG glyphs with tooltips; badges never rely on color alone.
- Interactions: click select (syncs canvas selection exactly — one selection store mirrored from sim); ctrl/shift-click group select; double-click center camera; right-click character menu (Record, Inventory, Spellbook, Center); drag-reorder deferred (engine party order is authoritative; UI must not invent it).
- Empty slots only when party ordering requires; dock hides entirely when no game is loaded.
- <720 px: horizontal strip, 40 px slots, top-right.

## 9. Action dock (bottom center)

- One compact glass row: context verbs for the current selection from `sim/interaction.js availableActions` (the same law that feeds `#ctx-menu`), then quick weapons / quick items (SLOTTYPE quick rows, already host-pushed), then overflow "…" popover. Multi-selection shows group-appropriate verbs.
- Icons: original action-bar BAM frames where the disc provides them (`GUIBT*` families; probe at boot, cache like icons.js); otherwise inline SVG chrome glyphs in `--text`/`--accent`. Item/spell quick slots always use the real item/spell BAM.
- Active targeting mode: dock edge glows gold + a one-line banner above the dock ("Choose target… Esc cancels"); disabled verbs stay visible with tooltip reason from the sim.
- Never covers `#dlg` options: when dialogue opens, the dock shifts down/condenses to quick slots only (v1 §3.3 law).

## 10. Game log — preview + full window

- **Capture model unchanged** (categories `story dialog combat world trade status debug engine`, `pushMessage` cap): e2e pins `.grb-msg-*` and `.grb-chip[data-cat]`. v1's richer taxonomy maps onto these via an optional `tag` (quests/loot/spells…) used only by presets — never a new required category.
- **Single-source spoken lines** (user report 2026-11-11: duplicated dialog entries): NPC speech reaches the log exactly once via the DisplayString seam (`story`, true speaker); the `dialog` category carries meta events (begin/end) and PC replies; a 0.5 s identical-text burst dedupe in `pushMessage` drops cross-seam twins without touching later legitimate repeats (which the grouping view collapses).
- **Preview dock** (bottom-left, glass-thin, 3 lines compact / 1 idle): latest meaningful lines, idle-fades to one line after 6 s, click opens `#messages`. The full log stays open by default (existing e2e contract); the preview takes over whenever the player closes it. New entries never steal focus.
- **Full window `#messages`** keeps: header chips (emoji retained for now — they are pinned by look, not by e2e; SVG migration optional later), always-pinned autoscroll (user law) with a **pin toggle** in the header; turning pin off enables v1's smart behavior (preserve scroll-up position + "N new" jump chip). Pinning is structural: the window body is a flex column so `.grb-logscroll` owns the overflow, and a ResizeObserver re-pins on every size change (user report 2026-11-11: the log never autoscrollled).
- Additions: search field (filters visibility, combines with chips), presets **Balanced / Combat detail / Story / Minimal / Everything** as chip-sets + tag filters, grouping of identical low-priority bursts ("missed ×4") with full history retained, game-time timestamps optional (wall clock default stays, e2e-neutral), **Clear visible**, **Copy**, **Export** (text download), retention preference (default 120, max 1000; >200 rendered rows virtualized).
- Filters change visibility only; history survives preset switches; **Reset filters** present.
- Debug/engine tiers stay opt-in (`?grbLog=verbose` boots verbose on — unchanged).

## 11. Dialogue

- `#dlg` remains a wide bottom-centered window (user law 2026-11-08), ids `#dlg-text` / `#dlg-opts` unchanged; replies stay a **vertical numbered list** (user law), one per line, ≥32 px targets.
- Additions: speaker **portrait** (large portrait service) left of the name when available; expandable **history** of this conversation (previous turns, read-only); reply buttons disable until the engine returns the next state (duplicate-submit guard); Continue/exit bar unchanged (`Enter`/`Esc`/1–9 law stays in main.js).
- Ambient barks/combat lines never open `#dlg` (popups + log only). During conversation the log preview condenses to one line and shifts left so it never duplicates the dialogue text.
- No typewriter by default; optional fade-in only, skippable, reduced-motion off.

## 12. Inventory, equipment, containers, trade

- Windows keep ids `#inventory`, `#chest`, `#equip`; trade pair placement law unchanged (chest at click, "center pair" button, side badges You/Container).
- **Backpack** (`#inventory`): tile grid of real BAM icons with count badges; gold stays in the header **with the 💰 glyph** (e2e-pinned) plus the inert coin tile; weight readout added to header (engine-provided).
- **Paperdoll** (`#equip`): slots arranged around a center doll silhouette using SLOTTYPE rows (layout reference screenshots 222/444, chrome glass); worn tiles gold-edged; click unequips (existing seam); quick bands below.
- **Item detail popover** (double-click or inspect verb): icon, TLK name/description, weight, price, requirements, equipped-comparison **only** from engine-provided values; long text scrolls independently; unidentified/cursed/quest flags shown when data says so.
- **Drag & drop** (pointer-event based, not HTML5 DnD): drag stack → valid targets highlight gold, invalid targets show a one-line reason on drop attempt; supports backpack↔container, backpack↔equip slot, quick-slot assignment; stack split/merge only where the sim exposes it (phase-gated). Click-to-transfer remains the fallback and the e2e path.
- **Engine-ack law:** UI updates only after the sim accepts; rejections keep prior state + concise toast/log line.
- Narrow panel width → equipment/backpack become tabs (v1), tiles never shrink below 32 px.

## 13. Character record

- `#char` (Vitals) stays the compact glance window, open by default (user law); `c` toggles. Grows optional tabs when data exists: **Overview / Attributes / Combat / Defenses / Skills / Effects / Progression / Biography** — tabs render only sections the engine snapshot supplies; no fabricated breakdowns (base vs modified shown only when authoritative).
- Portrait + name/class/level header; character switcher = compact portrait row (party) without closing the window.
- Effects list: icon, name, duration/expiry when known, beneficial/harmful glyph.
- Level-up/dual-class buttons appear only when the engine flags them; decisions stay in sim.
- `#inspect` (creature inspector) remains the dev-facing dense snapshot (compact law 2026-11-10), restyled to glass, same `.grb-insp*` hooks.

## 14. Spellbook (new, `#spellbook`)

- Class-appropriate tabs: Known / Memorized / Castable-now (as the class model supports); level rail always visible; original **SPL `spellbookIcon` BAM** (`core/formats/spl.js:141`) via the icon service; selection shows TLK description + mechanics text.
- Memorization controls separate from casting; cast enters the same targeting mode as §9; disabled spells show engine reason.
- Hotkey `B` (deviation: BG2 opens spellbook from the action bar; documented).

## 15. Journal

- `#journal` becomes two-pane: left quest list with **Active / Completed / Failed** filters + search + unread dot; right selected quest's original text + chronological updates. Personal/chronicle section retained (current three-section law fixed in round 77 stays as the fallback grouping).
- Opening clears unread badge, never quest state; quest changes also emit one log line (v1 law).

## 16. Map (new, `#map`)

- Original area map art via `core/formats/mos.js` when the disc provides it; fog/exploration only if engine state exists, else fully revealed with a "no fog data" dim note (never invent).
- Independent pan/zoom; party marker from live positions; "center on party" button; user notes deferred. Hotkey `M`. Opening never pauses unless auto-pause preference is on.

## 17. Tooltips, context menu, toasts, help

- One tooltip service (`ui/tooltip.js`): 350 ms delay (preference), viewport-clamped, glass-strong, never covers the pointer target; used by docks, tiles, badges, chips, hotkey hints. `#actor-tip` keeps its id and hover law, restyled.
- `#ctx-menu` restyled glass-strong, same ids/verbs/disabled laws; keyboard: arrows + Enter, Esc closes (already in unwind order).
- Toasts (z 80, top-center under status chip): max 3 stacked, lower-priority aggregated; save-ok brief, save-fail persistent with reason; never over dialogue options or dock controls; every toast also lands in the log.
- **Help overlay** (`#help`, `?` key): one glass sheet listing hotkeys + mouse conventions (replaces the permanent `#hint` text wall; `#hint` remains as a one-line dismissible chip for first-run, id kept).

## 18. World popups (contract unchanged)

- `.grb-popups` / `.grb-bubble` stay DOM projections placed by the host camera transform; pointer-events none; fade math stays host-side. Only restyle to glass-thin; no behavior change this pass.

## 19. Input & hotkeys

Retained: Space pause; `T` talk; `G` inventory; `C` vitals; `E` equip; `J` journal; `I` inspect (documented deviation vs BG2); Ctrl+D cheat detect (dev); 1–9/Enter/Esc in dialogue; Esc unwind chain (drag → menu/tooltip → topmost window → targeting); right-drag pan / wheel zoom on canvas only.
Added: `F9` debug panel; `M` map; `B` spellbook; `?` help; `F10` session popover. All shown in tooltips/help; all suppressed while a text input has focus; configurable bindings deferred to Preferences v2.
Mouse laws unchanged (left inspect/select-drag, right move/actions); UI surfaces never leak pointer/scroll/drag into canvas handlers.

## 20. Preferences (`#settings`)

Sections (v1 §16, concrete): **Appearance** (scale, density, glass opacity slider 40–80%, blur on/off, accent intensity, tooltip delay); **Layout** (party dock side, nav rail visible, snap on/off, remember layout, Reset UI Layout); **Log** (preset, preview lines 1–4, pin-to-newest, grouping, timestamps, retention, font size); **Interaction** (auto-pause on management panels, confirm destructive drops). Stored `grb-prefs` v1 JSON, applied as root custom properties + store flags; engine debug settings never appear here (they live in the Debug Panel).

## 21. Accessibility

- Text on glass ≥ 4.5:1 (alpha floor + brightened parchment); dim text ≥ 3:1 for large/bold only, else use `--text`.
- Every icon-only control has `aria-label` + tooltip; chips keep `aria-pressed`; windows `role="dialog"` + labelled titles; focus trapped only in help/confirm modals, never in normal windows.
- Full keyboard reachability: nav rail, docks, tiles, window headers (§5.3), log search, dialogue list.
- Status meaning never color-only (glyph + label); HP bars carry numeric text.
- `prefers-reduced-motion` kills all animation; blur can be disabled in prefs for low-end GPUs.
- Text-heavy panes allow selection/copy without world side effects.

## 22. Performance budget

- `backdrop-filter` on at most **6 simultaneous surfaces**; beyond 4 open windows, unfocused ones drop to `--blur-calm`/no blur (`.grb-win-calm`), focused keeps full glass.
- Windows: `contain: layout paint` (not style — stores drive content); transforms only for drag (no top/left thrash: geometry applied via `transform: translate()` during drag, committed to left/top on pointerup).
- Stores batch notifications per animation frame for tick-driven projections (popups, HP, inspector); no per-tick full-window re-render; log rows keyed, >200 virtualized.
- Icon/portrait PNGs cached per session (existing services); no re-decode on window reopen.
- Canvas untouched: no DPR changes, no extra draw calls from UI; UI never reads canvas pixels.
- Budget: idle overlay ≤ 2 ms/frame on 2020-era laptop; drag 60 fps with 6 windows open.

## 23. Asset reuse registry (no new art)

| Surface                                                 | Resource                            | Decoder/pipeline                               | Fallback when disc lacks it |
| ------------------------------------------------------- | ----------------------------------- | ---------------------------------------------- | --------------------------- |
| Party portraits / dialogue                              | CRE `smallPortrait`/`largePortrait` | `cre.js` → `bmp.js` → PNG (new `portraits.js`) | initials ghost tile (CSS)   |
| Item tiles / quick slots                                | ITM `inventoryIcon` BAM frame 0     | existing `icons.js` (V1 embedded palette law)  | resref ghost text (current) |
| Spell tiles                                             | SPL `spellbookIcon` BAM             | `spl.js` + icon service                        | SVG arcane glyph            |
| Paperdoll body                                          | avatars/paperdoll palettes          | `core/formats/paperdoll.js`, `avatars.js`      | silhouette SVG              |
| Action bar verbs                                        | GUI BAM button families (`GUIBT*`)  | icon service, probe at boot                    | inline SVG chrome glyphs    |
| Map                                                     | area map MOS                        | `mos.js`                                       | dim "no map art" note       |
| Chrome glyphs (pause, close, grips, badges, categories) | —                                   | **inline SVG, `currentColor`**                 | —                           |
| Gold readout                                            | —                                   | 💰 text retained (e2e-pinned)                  | —                           |

Emoji elsewhere retire to SVG as surfaces are rebuilt; game content never uses emoji.

## 24. DOM/e2e contract & migration phases

### 24.1 Contract table (rule-6 ids bold)

| Id/class                                                                                                                 | New home                                                                                                  | e2e impact / action                                                                 |
| ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **#view**                                                                                                                | unchanged canvas                                                                                          | none                                                                                |
| **#pick**                                                                                                                | **permanent top-left session button, all states**; pre-boot `#empty` CTA delegates (`data-action="pick"`) | not clicked by e2e; single instance; accessible name constant; never in Debug Panel |
| **#areas**                                                                                                               | Session popover                                                                                           | assertions visibility-free → green                                                  |
| **#ents / #walk**                                                                                                        | Debug Panel · Simulation/Overlays                                                                         | dev-open default keeps `check()` visible                                            |
| **#messages** + `.grb-msg*`, `.grb-logscroll`, `.grb-chip[data-cat]`, `.grb-title`, `.grb-rz-se`                         | Log window (same ids/classes)                                                                             | none                                                                                |
| **#hint**                                                                                                                | one-line dismissible chip                                                                                 | not asserted; keep id                                                               |
| **#dlg / #dlg-text / #dlg-opts**                                                                                         | Dialogue window unchanged ids                                                                             | none                                                                                |
| **#journal**                                                                                                             | Journal window                                                                                            | none                                                                                |
| **#empty**                                                                                                               | pre-boot card                                                                                             | removed on boot as today                                                            |
| **#loglevel**                                                                                                            | Debug Panel · Logging                                                                                     | dev-open default keeps `selectOption` visible                                       |
| **#ctx-menu**                                                                                                            | restyled, same id/verbs                                                                                   | none                                                                                |
| `#devtools` + `summary`                                                                                                  | floating `<details>` panel                                                                                | test choreography updated (§6.2)                                                    |
| `#gridwrap/#grid/#hlwrap/#hl-*`                                                                                          | Debug Panel · Overlays                                                                                    | visible while open; defaults unchanged                                              |
| `#tick-speed` + label "Tick speed"                                                                                       | Debug Panel · Simulation (dev)                                                                            | options text unchanged                                                              |
| `#party-ai` (name "Party AI")                                                                                            | Debug Panel · Simulation                                                                                  | unchanged                                                                           |
| `#harness/#scripts/#dlgs/#regen`                                                                                         | Debug Panel dev groups                                                                                    | not asserted in viewer e2e                                                          |
| `#resume-autosave/#export-save/#import-save/#import-save-file`                                                           | Session popover                                                                                           | hidden/disabled logic unchanged                                                     |
| `#char/#equip/#inventory/#chest/#inspect/#player-hud` + `.grb-vcell/.grb-char-slot/.grb-tile*/.grb-gold-head/.grb-insp*` | restyled windows, same hooks                                                                              | 💰 regex retained                                                                   |
| `#actor-tip`, `#selection-box`                                                                                           | unchanged ids                                                                                             | none                                                                                |

### 24.2 Phases (each shippable, each ends green: `npm test`, `GRB_TEST_DATA=1 npm test`, `npm run check`, `npm run build:web`, `npx playwright test`; decisions entry per phase)

- **P0 — Styles extraction.** Inline CSS → SCSS layers/tokens/scrollbars; no DOM change. Exit: pixel-identical screenshots, e2e green.
- **P1 — Shell + Session + Debug Panel.** Delete `<header>`; status chip, **permanent `#pick`**, session popover, `#devtools` rectangle (dev-open), nav rail skeleton; e2e choreography fix. Exit: §6.2 + contract green at 1366/1920; `#pick` visible pre-boot, post-boot and during dialogue.
- **P2 — Window manager v2.** Min/max/shelf, touch drag, keyboard, schema v2, reset layout. Exit: drag/resize/persistence e2e extended.
- **P3 — Party + action docks.** Portraits service, selection sync, quick slots, targeting banner. Exit: selection-sync e2e on real demo party.
- **P4 — Log preview + presets + search + grouping.** Exit: filter-visibility and pin laws e2e.
- **P5 — Dialogue polish.** Portrait, history, submit guard. Exit: existing dialogue e2e unchanged + guard test.
- **P6 — Inventory/trade DnD + item detail.** Exit: click-path e2e unchanged; DnD e2e added; engine-ack rejection test.
- **P7 — Record tabs, spellbook, journal two-pane, map.** Exit: per-surface e2e on demo data; missing-art fallbacks proven.
- **P8 — Preferences, help, a11y, perf, responsive.** Exit: §25 checklist at 1920/1366/720; reduced-motion and no-backdrop-filter fallbacks verified.

## 25. Acceptance criteria

- [ ] Canvas fills viewport; panels never resize the world; UI pointer/scroll/drag never reaches canvas handlers.
- [ ] No permanent top row; debug controls live in the movable rectangular `#devtools`, open by default in dev/debug, closed-but-openable (pill + F9) in release; position/size/open persist.
- [ ] "Open game folder…" invitation present in **every** state: permanent top-left `#pick` + pre-boot `#empty` card CTA; never inside the Debug Panel or popover-only; a new game can be started with zero dev controls.
- [ ] All rule-6 ids and §24 hooks work; full e2e suite green each phase.
- [ ] Glass tokens applied everywhere; opaque fallback without `backdrop-filter`; ≤6 blurred surfaces; scrollbars styled in-palette on every scrollable surface.
- [ ] Portraits/item/spell art render at source proportions from original bytes; fallbacks never fabricate art.
- [ ] Party selection syncs dock ↔ canvas; pause indicator visible with all panels closed.
- [ ] Dialogue choices only during engine conversations; vertical numbered list; duplicate-submit guarded; barks never open it.
- [ ] Log: preview + full window; filters/presets change visibility only; pin law default; scroll-back uninterrupted when pin off; grouping keeps important events distinct.
- [ ] Inventory/trade mutate only after engine acceptance; rejections keep state + reason; DnD highlights valid targets.
- [ ] Windows move/resize/minimize/focus/persist; Reset UI Layout works; full-fit clamp on browser resize; touch drag works.
- [ ] Hotkeys per §19 with text-input guard; Esc unwind order correct; help overlay lists them.
- [ ] Usable at 1920×1080, 1366×768 and 720 px wide; no clipped/overlapping/unreachable controls; dialogue options always reachable.
- [ ] A11y: focus rings, labels, contrast, reduced motion, keyboard window management.
- [ ] Preferences persist; auto-pause never resumes a pre-paused game; engine debug settings absent from Preferences.

## 26. Non-goals

- Any change to canvas world rendering, camera math, sprites, tint, or draw order (this pass).
- Pixel-perfect stone chrome; new/generated art; emoji as game-content icons.
- Engine rules in UI code; invented prices/modifiers/fog/capacity.
- Frameworks beyond Preact; CSS frameworks; state/icon libraries; TypeScript.
- Rebinding existing user-law hotkeys; removing the split vitals/equip windows; unpinning the log by default.

## 27. Deviation register (web-native, documented per rule 1)

| Deviation                                   | Reason / cite                                                                                        |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Frosted-glass chrome instead of stone GUI   | user law 2026-11-11; GemRB itself separates core/GUI from world raster (AGENTS.md split)             |
| Body-drag + free resize on every window     | user law 2026-11-10; upstream IE windows resized only where allowed (decisions.md 2026-11-07/10)     |
| `I` = inspect, `G` = inventory              | existing documented deviation (`specs/inventory.md`); BG2 binds I to inventory                       |
| Log always pinned by default                | user law 2026-11-10; v1 smart-unpin kept as opt-in                                                   |
| F9/M/B/?/F10 hotkeys, touch drag, min/shelf | web-native conveniences; no upstream key equivalents                                                 |
| Cheat detect always available in dev        | existing deviation (debug host ≡ cheats on, `GameControl.cpp:945–952` cite in main.js)               |
| Debug panel as `<details>` rectangle        | user law 2026-11-11; HTML5-native open/close keeps e2e selector                                      |
| Actor hover tooltip                         | existing deviation (`specs/interaction.md` §8; upstream tooltips are GUI-only, `Interface.cpp:1973`) |

**Final design rule (v1, kept):** the interface disappears while exploring, becomes informative on demand, and never competes with the world for attention.

---

## 28. P9 addendum — GemRB log parity & window redesigns (round 117)

User report (2026-11-11): the log missed golem/mage replicas, the dialog
history showed only one participant, and the dialog/record/backpack windows
needed redesign; the selected-party strip should carry less text, more info,
and equipped mini-icons.

- **Log parity (§10 sharpened):** the message window mirrors GemRB — it shows
  the _whole_ conversation and world trace, not just overhead barks.
  `onDisplayString` no longer drops `kind:"speaker"`; both `speaker` (NPC) and
  `party` (PC) replicas are logged (`dialog`) and appended to the shared
  transcript; `journal` lines log as `world`; casts log via a new
  `world.onCastSpell` seam (spells.js) resolved to the SPL identified name;
  combat (`onCombatEvent`) and world/value changes were already logged. The
  sim's `dialog.js` now emits the party line with `owner = speaker` (PC), so
  replies carry the player's name (GemRB parity), and the host no longer
  double-pushes them.
- **Dialog (§11):** two-sided auto-scrolling transcript (prior turns, both
  participants, color-coded) above the current line; numbered replies keep the
  `N · text` accessible name; submit guard unchanged.
- **Record (§6/§13):** portrait header + name/class/level/XP, sectioned
  Combat / Abilities / Thieving stat groups (keeps the `.grb-vcell` e2e shapes).
- **Backpack (§12):** header shows weight + gold; a worn/quick gear row of
  mini-icons (click to unequip) below the grid; hint line; item detail on
  double-click; drag ghost + valid-target highlight.
- **Party strip (§8):** compact card — name/class/level + gold, color-coded HP
  bar with numeric, AC/TH/APR chips, and equipped mini-icons; still draggable,
  click opens the record.
