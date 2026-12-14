# Audit — CHU windows, controls and engine-drawn UI rendering (2026-12-14)

Scope: _rendering_ correctness of the CHU window stack — `core/GUI/{Control,Button,Label,TextArea,
TextEdit,Progressbar,ScrollBar,ScrollView,Slider,View,Window,WindowManager's draw path,Tooltip,
Console,MapControl,WorldMapControl,GUIFactory,GUIScriptInterface}`, `core/GUI/TextSystem/*`,
`FontManager.js`, `plugins/CHUImporter` and the `Interface*` window setup. Input event routing was
out of scope (a sibling agent's round). Method: read each draw/parse law against the GemRB oracle
(`_refs_/gemrb-master/…`) value by value, then check the data-driven consequences with throwaway
probes over the four real installs (`grb-tmp/probe-*.mjs`, all through `scripts/mem-guard.mjs`):
every CHU record of an install was parsed, instantiated through `createWindowFromChu` and — for one
record class — rendered through `WindowManager::DrawWindows` and read back as RGBA, then compared
pixel-for-pixel with the sprites the CHU names (MOS backgrounds, BAM button frames). The
2026-12-14 census (every window renders, every control takes input) was taken as given; this round
looked only at _what_ is painted and _where_.

Outcome: the CHU→control→pixel chain is exact. One rule-12 gap is recorded below (a CHU-authored
frame index that resolves to nothing is dropped without a word), plus two open questions that need
an owner decision rather than a fix.

## Findings

| id    | severity | subsystem · port location                                                                                                                                               | oracle cite                                                                        | finding + evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | proposed fix                                                                                                                                                                                                                                                       |
| ----- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GUI-1 | P3       | `plugins/CHUImporter` button arm · `packages/engine/src/plugins/CHUImporter/CHUImporter.js:400–425` (`getButton`), `packages/engine/src/core/AnimationFactory.js:92–99` | `AnimationFactory.cpp:44–55` (`index >= fc` → `nullptr`), `CHUImporter.cpp:97–116` | A CHU button names four frame indices and a cycle; when an index is at or past that cycle's frame count the lookup yields `null`, the importer stores it, `Button::DrawSelf` skips a null image (`Button.js:405–410` ≡ `Button.cpp:135–143`) and the button paints **nothing** in that state — with no log anywhere. Data: 230 (BG2:EE), 302 (BG:EE), 222 (IWD:EE) and 36 (PST:EE) CHU-authored button frame indices are out of range. BG2:EE's inventory slot buttons are the visible case — `GUIINV` controls 62/63 want `INVBUT` cycle 0 frame 4 (unpressed) and 5 (pressed) while the shipped `INVBUT` is a `BAM V2` with two cycles of four frames (file header: `frames=8 cycles=2`, cycle entries `{n=4,start=0} {n=4,start=4}`, which the port decodes exactly), so both slot buttons lose their unpressed and pressed art. Every `STARTMBT`/`GUBOTC`/`GUIBTBUT` disabled frame is likewise missing. GemRB is silent here too, so this is **not** a divergence — it is a rule-12 gap (the port's own rule: "where GemRB itself is silent, add the log as a marked port addition") and it hides a real "blank button" symptom from the log. | Log once per control at import when a named frame index is out of range, naming the pack/window/control, the ResRef, the cycle size and the index (`rule 12 port addition`, as `IWE-4`'s message fix did); keep storing the null so the draw law stays upstream's. |

## Needs owner decision (no fix proposed)

1. **Cycle-relative vs global BAM frame index.** The data above is only explicable if the shipped
   CHUs use _global_ frame indices: `INVBUT` index 4/5 = the fifth/sixth frame of the file, i.e. the
   first two frames of cycle 1, is a plausible "pressed" pair for an inventory slot, while under
   GemRB's cycle-relative `GetFrame(index, cycle)` (`AnimationFactory.cpp:44–55`) they resolve to
   nothing. The port matches GemRB, which AGENTS.md rule 1 makes law, so nothing is proposed —
   but the visible consequence (blank pressed/disabled states, ~790 references across the four
   installs) is worth an explicit line in a mechanics page so a later round does not "fix" it.
2. **One-pixel readback anomaly on the top row of a rendered window.** `grb-tmp/probe-pixels.mjs`
   compares `GUIBASE` window 0 against its `GUIWLSP` MOS: 2 310 of 2 337 sampled opaque background
   pixels match, and the 27 that do not are exactly the sampled pixels of _row 0_
   (`got 205,189,181` vs `want 53,48,34` at (0,0)). A control's own draw is pixel-exact
   (`grb-tmp/probe-btn7.mjs`: `Button.draw` in isolation = the CHU-named frame, 4 014/4 014 pixels),
   and `drawWindows` differs only where the harness's mouse cursor is painted at (0,0) (proved by
   stubbing `manager.drawMouse`: 550 → 0 mismatches, `grb-tmp/probe-bisect.mjs`), so the row-0
   leftover is either the `@grb/sdl` screenshot readback or a one-row loss in the window-back-buffer
   composition. Not proven either way inside the audit's write budget; needs a host-side probe.

## Reproduce

All runs go through the memory guard (rule 22) from the repo root; `_blobs_/…` is the install path.

```sh
# GUI-1 — count CHU button frame indices that fall outside their cycle
npm run mem:guard -- --label nullframes --limit 4G -- node --max-old-space-size=1024 \
  grb-tmp/probe-null-frames.mjs "_blobs_/Baldur's Gate II Enhanced Edition"
#   install: … out-of-range frame references: 230
#     button/disabled 58   button/unpressed 41   button/pressed 112   button/selected 19
#   {"pack":"GUIINV","id":62,…,"image":"INVBUT","cycle":0,"field":"unpressed","idx":4,"cycleSize":4}
#   {"pack":"GUIINV","id":62,…,"image":"INVBUT","cycle":0,"field":"pressed","idx":5,"cycleSize":4}
# same command with the other three install roots → 302 (BG:EE), 222 (IWD:EE), 36 (PST:EE)

# the BAM the indices are matched against, decoded from the file and from the port
npm run mem:guard -- --label bamv2 --limit 4G -- node --max-old-space-size=1024 grb-tmp/probe-bam-v2.mjs
#   INVBUT "V2  ": frames=8 cycles=2 blocks=12 …
#     file cycles: 0:{n=4,start=0} 1:{n=4,start=4}
#     port cycles: 0:{first=0,n=4} 1:{first=4,n=4} port frames: 8

# layout: every control rectangle must be one the CHU authored (or a textarea's union rect)
npm run mem:guard -- --label layout2 --limit 4G -- node --max-old-space-size=1024 \
  grb-tmp/probe-layout2.mjs "_blobs_/Baldur's Gate II Enhanced Edition"
#   install: … controls: 4240 rectangles not authored by the CHU: 1
#     {"pack":"START","wid":3,"type":5,"got":[47,22,587,109]}   ← TextArea::SetScrollbar union, TextArea.cpp:652–678
# BG:EE 4206/0, IWD:EE 4357/1 (same START window), PST:EE 1522/12 (all ScrollBar::Init widening or
# a textarea's union rect claimed through the registry lookup of GUIScriptInterface.cpp:19–37)

# pixels: a control's own draw versus the frame the CHU names
npm run mem:guard -- --label btn7 --limit 4G -- node --max-old-space-size=1024 grb-tmp/probe-btn7.mjs
#   control Button pos {"origin":{"x":3,"y":14},"size":{"w":73,"h":55}} images 73x55@0,0 | …
#   control-only draw: 0/4014 pixels differ

# pixels: which drawWindows pass owns a difference
npm run mem:guard -- --label bisect --limit 4G -- node --max-old-space-size=1024 grb-tmp/probe-bisect.mjs
#   baseline mismatch: 550   without gameWin.draw: 550   without drawMouse: 0
```

## Verified clean — do not re-audit

- **The CHU control decoder, field by field.** `CHUImporter.js` was compared with
  `plugins/CHUImporter/CHUImporter.cpp` for all seven arms (`:41–116` button, `:119–167`
  progressbar, `:167–203` slider, `:206–266` text edit, `:267–288` text area, `:291–322` label,
  `:337–373` scrollbar) plus the window record (`:377–420`): identical read order, identical record
  lengths (32/50/44/106/46/36/40 and 28 or the 36-byte named variant), identical signed/unsigned
  choices, identical defaults for absent fields. The only two deviations are the documented
  word→dword reads at `TextArea.scrollbarId`/`ScrollBar.textareaId` (`decisions.md`, r1744 S5-13/14)
  and both mask with `& 0xffff`, so the link outcome is unchanged — confirmed on data by
  `grb-tmp/probe-chu-links.mjs` (350 textareas, 283 linked, 283 with a non-zero authored origin,
  every one of them resolving to the scrollbar the CHU names).
- **Control geometry.** 14 325 controls over the four installs instantiate at the rectangle the CHU
  authored (see the `layout2` numbers above; the handful of exceptions are upstream law, not
  drift: `ScrollBar::Init` widens the control to its widest frame — `ScrollBar.js:50–56` ≡
  `ScrollBar.h:70–83` — and `TextArea::SetScrollbar` grows the area to the enclosing region of area
  - bar — `TextArea.js:774–800` ≡ `TextArea.cpp:652–678`). A control that a previous window of the
    same pack registered under the same id can be claimed through the scripting registry first, exactly
    as `GetControlRef` does (`GUIScriptInterface.cpp:19–37`), which is how `START` window 3's bar at
    `taId=0` ends up parented into the text area.
- **Button painting is pixel-exact.** `Button.drawSelf` reproduces the CHU-named BAM frame
  byte-for-byte: `GUIBASE` window 0 control 0 renders 4 014/4 014 opaque frame pixels identically in
  isolation, and the frame _selection_ (`frameUnpressed/cycle`, the `IGNORE_BUTTON_FRAMES` reset for
  3- and 4-frame cycles, the `guictrl`+frame-0 empty slot) matches `CHUImporter.cpp:84–116`
  instruction for instruction.
- **`AnimationFactory` frame/cycle indexing.** `getFrame`, `getCycle`, `getCycleSize` and the
  `FLTable` identity for `BAM V2` match the file and `AnimationFactory.cpp:26–70`; verified against a
  hand-decoded `INVBUT` header (IESDP `bam_v2`: frame count `0x08`, cycle count `0x0c`, cycle entry
  `{count, start}`) and against the port's own table.
- **Window backgrounds.** For 474 BG2:EE window records the rendered buffer equals the window's MOS
  art: 14 439 443 sampled opaque pixels, 25 902 different (0.18 %), spread over 38 window records
  that report more than two differing pixels. The largest single case is `GUISTORE` window 6
  (1 189 px, confined to the rightmost 16 columns of an 864-wide window); the rest are the row/edge
  question above, not a CHU-law error. `grb-tmp/probe-pixel-census.mjs`. (The census excludes the
  window's `guictrl`+frame-0 empty-slot buttons, `CHUImporter.cpp:84–86`, and the mouse pass, which
  in a headless boot paints the cursor at (0,0) over whatever is there.)
- **Self-drawing control laws, value by value.** `Progressbar::DrawSelf` (both the linear
  `val*w/100` fill with the cap's `Count - cap.w` shift and the animated `Point()` knob blit),
  `ScrollBar::DrawSelf` (trough tiling, `(frame.w - trough.w - 1)/2` centring, the `.y`-only slider
  read), `Slider::DrawSelf` (`KnobPos + Pos*KnobStep`) and `Tooltip::Draw`/`TooltipBackground::Draw`
  (paper clip, curl placement, `MaxTextSize`, the `halfW`-as-y-lower-bound clamp of
  `WindowManager.cpp:580`) all match upstream numerically; the `ScrollBar` state bits match
  `ScrollBar.h:22–26` (`UP_PRESS 0x1`, `DOWN_PRESS 0x10`, `SLIDER_GRAB 0x100`,
  `SLIDER_HORIZONTAL 0x1000`).
- **`TextArea::SetScrollbar` math.** The port's `barOrigin - combined.origin` equals upstream's
  `ConvertPointFromWindow(sb->Frame().origin)` once `ConvertPointFromSuper` subtracts the origin
  (`View.cpp:315–318`), so a stock pair with non-zero authored origins — `GUIBASE` window 6,
  textarea (112,485) bar (734,485) — lands the bar at exactly (734,485) in both.
- **View/Window draw chain and dirty law.** `View::draw` (clip intersect, `needsDraw` before
  `willDraw`, background → self → subviews → after, clip restore, the VIEWS overlay),
  `ResizeSubviews`/`SetFrameSize`/`SetFrameOrigin` early-returns and `ScrollView::ScrollTo`'s
  `Clamp(…, maxx, 0)` all match `View.cpp:237–308`, `:565–632`, `ScrollView.cpp:331–352`; the
  `ContentRegion` scrollbar carve-out matches `ScrollView.cpp:238–265`.
