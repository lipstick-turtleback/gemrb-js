# Slice 4 — GUI, input and the host (window manager, GameControl, fonts, GUIScript, GUIScripts, `apps/game`) — wave-15 code review

Oracle: `_blobs_/gemrb-master/gemrb` (read-only). Port tree: `85294108` (r1758b).

## Method

Read `AGENTS.md` (rules 1, 10, 11, 12, 13, 14, 15, 21), `lessons-learned.md` and `known-issues.md` first
(accepted log lines are not findings), then worked from wave-14 §9 item 5 (`~60 GUIScripts`, census only)
and §9 item 6 (the GUIScript binding bodies) rather than from §6's verified-clean list.

Three passes:

1. **The wave-14 fix diff in this slice** — `git diff 7abb769a..HEAD` touches only seven files here
   (`WindowManager.js` 4 lines, `GameControl.js` 37, `Font.js` 34, `GUIScript.js` +74, `GUISTORE.js` 17,
   `ActionsWindow.js` 12, `apps/game/style.css` 28). Each hunk was checked against the C++/Python it cites,
   then the _newly live_ path under it was read (an un-gated `UpdateCursor`, a `DeleteControl` that now
   really removes a control, a `PrepareSpontaneousCast` that now gets the unshifted book index).
2. **The fixtures the brief named** — `WindowManager.cpp:476–585` (`DrawMouse`/`DrawCursor`/`DrawTooltip`,
   incl. the S5-10 cite), `WindowManager.cpp:624–731` (`DrawWindows` order), `Window.cpp:463–483`
   (`DispatchKey`), `GameControl.cpp:406–463` (`WillDraw`), `:1667–1714` (edge scroll), `:2352–2400`
   (`PerformSelectedAction`), `Font.cpp:20–61`/`:68–112`/`:402–489`/`:539–567`, `GUIScript.cpp:11148–11172`
   (`PrepareSpontaneousCast`), `GUISTORE.py:1521–1582`, `GUIClasses.py:197–200`, `bg2/Start2.py`.
3. **Mechanical censuses over the whole slice** (probes under `grb-tmp/w15/`, deleted): every
   `getControl(<numeric id>)` in `GUIScripts/*.js` vs the matching `.py`'s number set (1 suspect, documented
   port addition, `PortraitWindow.js:324–336`); every `loadWindow(<id>, "<PACK>")` pair vs the `.py`
   (`GUISTORE` uses a `windowIDs` dict upstream — checked by hand, 12/16/10/14/11 all match
   `GUISTORE.py:74`); every `PY_BINDINGS` string alias against a **scope-aware** read of the facade built by
   `boot.js:5383–5705` + the `dialogGuiSvc()` spread (all 70 resolve — details in "Verified clean");
   `grep` for DOM vocabulary in `core/GUI/**` + `plugins/GUIScript` (rule 14: 0 hits).

Every row below was checked by reading the cited oracle lines. No source, test or doc file was edited;
the only file written is this report.

## Findings

| #   | Sev | Kind                   | Port                                                          | What (oracle cite)                                                                                                                                                                                                                                                                                                                                                                                           | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Proposed pin                                                                                                                                                                                                   |
| --- | --- | ---------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | P2  | HOST-LEAK              | `apps/game/main.js:2148–2152`                                 | The DOM-input host consumes plain `l` for its own log console and returns before the engine sees the key, so the authored keymap's `Quick Load=L` → `GUILOAD/QuickLoadPressed` can never fire on the `?video=canvas` / `?video=pixi` hosts (`keymap.ini` `Quick Load=L`: `core/KeyMap` over `data/unhardcoded/bg2ee.js:1648`; row table `data/unhardcoded/shared.js:771`; live consumer `boot.js:6631–6647`) | `platform-web/src/input.js:45–49` would give `l` keycode `0x6c`; `GameControl.onKeyPress`'s `default` arm resolves it (`GameControl.js:1725` `if (!this.services.resolveKey?.(keycode, 0)) return hotKey();`). The branch returns _before_ `dispatchEngine(key)` (`main.js:2158`), so neither the window chain nor GameControl sees it. The block's own comment (`main.js:2145–2147`) says host shortcuts stand down when the CHU HUD owns the keys, and every neighbouring branch is `hudCanvas`-gated (`:2166`, `:2171`, `:2187`, `:2193`) — this is the one that is not. **Uncertainty:** only the DOM input path is affected; `?video=sdl` (the default) returns at `:2112` and uses the SDL input adapter. | A host-router test (no DOM) that sets `hudCanvas` and asserts the engine receives keycode `0x6c`; or delete the branch — `KeyMap` already owns `l` and the log console has its own button (`main.js:170–172`). |
| 2   | P3  | HOST-LEAK              | `apps/game/main.js:1042` (`gc.edgeScrollOffset = -1e7`)       | The host turns edge scrolling off by writing a huge negative value into the engine control instead of the config value upstream reads (`core->config.EdgeScrollOffset`, `GameControl.cpp:1683`; default `5` at `InterfaceConfig.h:79`)                                                                                                                                                                       | `mask.expandAllSides(-1 * this.edgeScrollOffset)` (`GameControl.js:1624–1625`) inverts for `1e7`, so the mask swallows every pointer position. The comment marks it TEMP (owner) and the interim layout as the reason; r1755's S5-08 fix (default 5) makes this host write the _only_ thing that keeps the media between the player and a scroll loop. Rule 5: the host projects engine state and must not mutate it.                                                                                                                                                                                                                                                                                           | No test — record in `decisions.md` and move the suppression to the config field the engine reads, so the control's law stays upstream's.                                                                       |
| 3   | P3  | STALE                  | `core/GUI/WindowManager.js:628` (also `:316`, `:593`)         | Two more oracle range ends in the same file are one line off — the exact class wave-14 S5-10 fixed for `DrawCursor`                                                                                                                                                                                                                                                                                          | `DrawTooltip (WindowManager.cpp:531–585)`: the body closes at `:586` (the inner `else if`'s `}` at :585, the function's own `}` at :586). `DrawWindowFrame (…:588–618)` at `:316` and `:593`: `588 void WindowManager::DrawWindowFrame`, `617 }`. `scripts/check-oracle-cites.mjs:1–12` only asserts a range fits inside the file, so the gate cannot catch a short end.                                                                                                                                                                                                                                                                                                                                        | Extend the cite pins (`test/r1758-wave14-cite-pins.test.js`) to assert the cited end line is the closing brace of the named function — or just correct the two numbers.                                        |
| 4   | P3  | DEVIATION-UNDOCUMENTED | `core/GUI/TextSystem/Font.js:51–55`                           | r1755's deviation note records one limb of the negative-origin clip and misses the other, bigger one: the port does `srcH -= srcRow` (rows) where upstream does `srcSize.h -= -blitPoint.y * glyph.size.w` (**pixels**), so a glyph with a negative blit origin and `size.w > 1` is skipped entirely upstream and drawn clipped here (`Font.cpp:31–42`)                                                      | Probe (`grb-tmp/w15/blit-probe.mjs`, deleted): an 8×5 glyph with `pos.y = -2` into a 32×32 canvas writes **24** pixels; the C++ computes `srcSize.h = 5 - (2 × 8) = -11`, so `for (row = 0; row < srcSize.h; …)` never runs and nothing is written. The note's claim "identical while `pitch == size.w`" therefore holds for the source _advance_ only. Unreachable from `AddGlyph` (`p.y = -pos.y` cancels, `blitPoint.y = 0`), which is why nothing player-visible hangs on it today.                                                                                                                                                                                                                         | Pin `blitGlyphToCanvas`'s documented clip (rows, `srcH -= srcRow`) and name both limbs in the note — as written the note invites the next reader to "fix" the height back to C++'s pixel subtraction.          |
| 5   | P3  | STALE                  | `packages/engine/src/GUIScripts/GUISTORE.js:133–137`          | The wave-14 comment names an export that does not exist: "Exported as `openStoreInfoWindow`" while the function is `infoWindow`                                                                                                                                                                                                                                                                              | `grep -rn openStoreInfoWindow` matches only that comment line. The _reachability_ claim in the same block does hold (`resolveGUIScriptFunction` lowercases both sides, `boot.js:569–576`), so the defect is the stale name (rule 1 truthfulness), not a dead path.                                                                                                                                                                                                                                                                                                                                                                                                                                              | None needed beyond renaming the sentence (or the export).                                                                                                                                                      |
| 6   | P3  | TEST-GAP               | `packages/engine/test/r1749-wave14-b2-bindings.test.js:56–66` | The "the 67 aliases point at a boot seam, not at nothing" test greps the whole of `boot.js` for `^\t+<seam>\s*[:(,]`, so a seam that only exists in an unrelated object literal satisfies it — it cannot fail on the wrong scope                                                                                                                                                                             | `getItem` is a key of the actor-services object at `boot.js:2999` _and_ of `dialogGuiSvc` at `:5195`; deleting the latter still passes the regex. A scope-aware scan (only the `guiScriptSvc()` literal plus the `dialogGuiSvc()` spread) shows all **70** string aliases really do resolve today and no alias shadows an implementation entry, so this is a test-strength row, not a live defect.                                                                                                                                                                                                                                                                                                              | Reuse that scoped scan as the fast half of the test; the EE-booted half is already there but `skip`-gated behind `GRB_TEST_EE`.                                                                                |
| 7   | P3  | HOST-LEAK              | `apps/game/main.js:2115–2119`                                 | The host invents `F1`–`F12` → action-bar button 1–12 and consumes the key before `dispatchEngine`. No upstream path maps F-keys to action buttons, and `KeyMap.cpp:30` keeps `f1`–`f12` in `RESERVED_KEY_NAMES` (they are "unmappable" in `keymap.ini`), so nothing upstream owns the binding either                                                                                                         | `if (functionKey && !ev.repeat && bottomPane?.pressActionButton(Number(functionKey[1]) - 1)) { ev.preventDefault(); return; }` returns before `dispatchEngine(key)` at `:2158`. **Uncertainty:** with the CHU HUD up, whether `bottomPane` still exists decides whether this steals anything at all; if it does not, the row is host-cosmetic only.                                                                                                                                                                                                                                                                                                                                                             | None required for `?video=sdl`; if the host keeps it, it belongs in `decisions.md` as a declared host convenience (rule 13), not in the key router.                                                            |

Counts: **P0 0 · P1 0 · P2 1 · P3 6.** Kinds: HOST-LEAK 3 (1, 2, 7) · STALE 2 (3, 5) ·
DEVIATION-UNDOCUMENTED 1 (4) · TEST-GAP 1 (6).

### Notes on the rows

**Row 1** is the only player-visible defect this slice found, and it is exactly the lesson-9 family
("host gates intercepting engine event law"): the host's own comment says these shortcuts must stand down
once the CHU HUD owns the keys, and the `l` branch is the one that never got the gate. The
`Quick_Load` row is not hypothetical — `boot.js:6631–6647` implements `GUILOAD.QuickLoadPressed` over the
engine's own `Interface` calls, and `GUILOAD.js:327–344` ports the Python function behind it.

**Rows 2 and 7** are recorded because the brief asks for `apps/game` rows specifically and rule 5 is a hard
rule; both are declared/acknowledged in the host, so neither hides an engine bug — they are debts, not
surprises. Neither is a regression of r1749–r1758.

**Row 4** deserves a note on scope: the deviation is harmless _today_ because the only production caller
(`GlyphAtlasPage.addGlyph`) compensates `pos` before blitting. It becomes a rendering difference the moment
anyone calls the exported `blitGlyphToCanvas` with a negative origin — which is precisely what upstream's
PST offscreen path does (`Font.cpp:20–61` is used both by `AddGlyph` and by `RenderLine`'s `canvas` arm at
`:462–467`).

## Verified clean (do not re-audit)

- **`WindowManager::DrawWindows` order** (`WindowManager.js:318–451` vs `WindowManager.cpp:624–731`): HUD
  clear → game-win draw (scale buffer around it) or the "something must get drawn" clear → fade → back-to-front
  window loop with the front-window occlusion test → HUD push → modal shadow + `DrawWithoutComposition` blit →
  `DrawWindowFrame` → debug rects → `DrawMouse` → `SetScreenClip(null)`. Only the documented
  `gameWindowDrawnExternally` seam differs, and it is cited as such.
- **`DrawMouse` / `DrawCursor`** (`:462–523` vs `:478–529`): the tooltip-vs-cursor decision (`textSize.isZero()
|| ONSCREEN_TEXT`), the PST overhead lift, the gamewin → hoverwin → MouseDown/MouseUp priority, the
  `View::Cursor` base call that skips `Window::Cursor`, the greyed pair, and the `assert(cur)` → logged refusal
  at `:520`. The S5-10 cite (`:499–529`) is now correct.
- **`DrawTooltip`** (`:629–699` vs `:531–586`): delay computed from the _current_ text, the `TooltipTime`
  bookkeeping, the reset/`tooltip_sound` stop+restart, and the clamp law including the upstream quirk that the
  **y** lower bound is `halfW` (`:580`), with `Clamp`'s "lo wins when hi < lo" order preserved.
- **`HotKey`** (`:1049–1063` vs `:313–334`): `KeyDown && repeats == 1`, Ctrl-F toggling video + the
  `Full Screen` dictionary var, `GEM_GRAB` → `ToggleGrabInput`. Separate probe check: `GEM_KEY.RETURN` (0x86)
  and `GEM_KEY.ESCAPE` (0x8c) are **above** `' '`, so `Window::RegisterHotKeyCallback`'s `key < ' '` refusal
  (`Window.cpp:629–631`) does not eat `MakeDefault`/`MakeEscape` — `Button.setHotKey` returns true with no log
  for both.
- **`DrawWindowFrame`** geometry (`:599–626` vs `:588–617`): left/right vertically centred, the block
  horizontally centred from `left_w + right_w + top_edge.w`, top/bottom filling between; the
  `if (!left_edge) return` "assume if one fails they all do" (:600–601) with the rule-12 warning kept.
- **Focus/keyboard routing** (`getFocusWindow`, `nextEventWindows`, `dispatchEvent` — `:244–794` vs
  `:334–474` and `Window.cpp:465–611`): modal-first focus, the `IgnoreEvents|Invisible` scan, the controller
  `MousePos()` keying, the tracking-window dispatch-then-clear order, the "no modal exception" fall-through,
  and TAB's `TooltipTime -= ToolTipDelay`.
- **`GameControl::WillDraw`** after r1749 (`GameControl.js:2768–2826` vs `GameControl.cpp:406–463`):
  `UpdateCursor()` unconditional (:419), AlwaysCenter follow with `trunc(frame.w/2)`, the scroll-key guard
  through the **inherited** `View::IsReceivingEvents` (`View.js:172–179` vs `View.cpp:153–160`), the
  scroll-cursor arm (15-cycle) and the `else if (!window->IsDisabled()) SetCursor(null)` branch.
- **`OnGlobalMouseMove`** with a real offset (`GameControl.js:1607–1660` vs `:1667–1714`), incl.
  `expandAllSides(-1 * EdgeScrollOffset)` and the `SetMoveViewPort(viewport.origin, 0, false)` cancel; the
  S5-08 pin exercises it with `edgeScrollOffset: 5`.
- **`PerformSelectedAction`** (`:2255` vs `GameControl.cpp:2352–2400`): `area->GetActor(p, targetTypes &
~GA_NO_HIDDEN)` with **no** checker argument (S5-09); the dropped third argument defaults to `null` in
  `Actor.validTarget` (`Actor.js:4452`), so nothing crashes on the new arity.
- **`Font` atlas law** after r1755 (`Font.js:61–226`, `:283–330`, `:465–520` vs `Font.cpp:20–61`, `:68–112`,
  `:193–216`, `:402–489`): `tmp` glyph = `pitch spr.Frame.w`, `bytesPerPx = getPalette() ? 1 : 4`, `pos =
(0, Baseline - spr.Frame.y)`; `AddGlyph` passes `(pageXPos - pos.x, pos.y<0 ? -pos.y : 0)` and maps
  `Region(pageXPos, pos.y<0 ? 0 : pos.y, w, h)` — segment and pixels agree for **both** signs, so S5-05's
  "they disagree" note really was false; `RenderLine` adds `pos` exactly once (:457); the
  `currChar > AtlasIndex.size()` off-by-one and the `!curGlyph.pixels → continue` skip are kept.
- **`StringSizeWidth` / `StringSize` `ieWord` semantics** (`Font.js:341–361`, `:363–433` vs `Font.cpp:539–567`,
  `:569–664`): both wrap the kerning subtraction with `& 0xffff`, both keep `ieWord w/lines/lineW/wordW/spaceW`,
  the `lineW == 0 && wordW > 0` forceBreak condition, `APPEND_TO_LINE`, the trailing-`\n` fixup and
  `charCount--` on `forceBreak`. `TextContainer`'s two `stringSizeWidth` uses (`:862`, `:915`) match
  `TextContainer.cpp:752`, `:798`, so the S5-12 fix does not leak into a consumer upstream does not have.
- **`GUIScript` alias table**: all 70 string entries resolve to a key the boot facade actually carries
  (scope-aware scan of `guiScriptSvc()` + the `dialogGuiSvc()` spread — `loadWindow`, `getString`, `getVar`,
  `setVar`, `getPartySize`, `getPlayerStat`, `actOnPC`, `getAreaInfo`, `hasResource`, `getItem`,
  `gameSelectPC`, `getEquippedQuickSlot`, `getSlotItem`, …); no alias shadows an implementation entry and no
  seam is bound twice under different names; `installPythonBindings` installs every name as a function.
- **`PrepareSpontaneousCast`** (`GUIScript.js:2138–2144` vs `GUIScript.cpp:11148–11172`): `UnmemorizeSpell(ref,
true, 2)` then `SetCustomSpellInfo([], "", 1 << type)` then `FindSpellInfo(…, 1 << type)` and `idx - 1`; the
  book-type _index_ is what the binding takes, and every quick-spell record carries `bookType`
  (`ActionsWindow.js:829`), so `1 << undefined` is not reachable from the shift-click path (`:1129–1135`).
  The level round-trip (`spell.spellLevel + 1` then `queryField(level - 1)`) matches
  `ActionsWindow.py:1114–1115`, where `Spell['SpellLevel']` is the 1-based SPL field.
- **`GUISTORE.InfoWindow`** (`GUISTORE.js:138–172` vs `GUISTORE.py:1521–1582`): window 12, name label
  `0x10000000`, fake label `0x10000007`, text area 5 (= `INFTA`), icons 2 and 7 (= `INFIMG`) with the BAM
  cycle pair `0`/`2`, the `PICTURE|NO_IMAGE|CENTER_PICTURES` OR, strref 11973 on control 4 (= `INFBTN`), and
  `DeleteControl(9)` for BG2/EE + IWD2 — which really is `RemoveView(view, True)` (`GUIClasses.py:197–200`) and
  the port's `deleteControl` drops the control from `Window.controls` (`Window.js` `#trackControls`,
  `:432–440`), so the claim in the new comment holds.
- **`bg2/Start2.py`** vs `Start2.js`: control ids 0–7, strrefs 15413/15414/15415/15417/13905/15416,
  demo gating of the Multi/Movies buttons, the enabled/disabled transitions of `SinglePlayerPress`, the
  version label (`SV_HEIGHT − 100` for BG2:EE, `− 55` for BGEE, `640` wide otherwise), the logo `+70` shift for
  frame 1, the tutorial window 5 and quit window 3 (with the `(-3, +12)` offset), `MakeDefault`/`MakeEscape`,
  `SaveDir=save`, and `Restart`'s Close-then-`SetNextScript("Start2")`.
- **`apps/game` projections that rule 13 named**: no `title=`/`aria-*` tooltip stand-in and no host cursor
  painter remain — `gui-window.js:195–197` supplies `createTooltip` from the engine, and the host's
  `title` writes are its own buttons/status bar (`main.js:349`, `:1564`, `:2490`).
- **Rule 14** inside the slice: `grep` for `document|window|HTMLElement|navigator|localStorage|getContext`
  in `core/GUI/**` and `plugins/GUIScript` finds no host vocabulary (matches are `this.window`,
  `dispatchEvent`, comments about "the host").
- **`GUIScripts` numeric-id census**: every `getControl(<literal>)` in `GUIScripts/*.js` appears in the
  matching `.py` except `PortraitWindow.js:331`, which is the documented BG2:EE "Reveal Details" port addition
  (`PortraitWindow.js:323–336`), and every `loadWindow(id, pack)` pair matches the `.py` (GUISTORE's
  `windowIDs` dict checked by hand against `GUISTORE.py:74`).
