# Review round 20 — slice 7: the text system

Repo `/Users/ruslan/_GitHub_/grb-js` @ `truthfulness-sweep` / `6fd42a80` (r2207). Oracle
`_blobs_/gemrb-master/gemrb/` (read-only). Real data `_blobs/Baldur's Gate II Enhanced Edition`
(BG2:EE). Review only: nothing was edited outside this file and `grb-tmp/review20/textsystem/`.

## Verdict

1. The core text primitive is **faithful and demonstrably so**: `Font::StringSize`,
   `StringSizeWidth` and `TextSpan::LayoutForPointInRegion` reproduce a literal transcription of the
   oracle's arithmetic on the _real BG2:EE `NORMAL` metrics_ across 10 strings × 10 widths, including
   every `beginCharIdx`/`endCharIdx` and the autosized container height (probes 01, 02, 12).
2. Every text-bearing window in the install resolves a font and lays out: 725 labels, 106 edit boxes
   with 0 fontless, and the journal renders real pixels (probe 04: 6363 lit pixels in 3 bands).
3. **One law is unreachable**: `EventMgr::TouchInputEnabled` option spacing
   (`TextArea.cpp:53–56`, `:88–91`) reads `ta.events?.touchInputEnabled`, and nothing in the engine
   or the host ever assigns `TextArea.events` — the flag can be on and the rows never move apart.
4. Nine further divergences are all loop-safety substitutions and latent seams (P3); none changes
   what a BG2:EE player sees today.
5. Test coverage is strong on `StringSize` and on exclusion/paragraph geometry, but the
   _span-level word wrap_ and the `end--` char-index rule are pinned only with uniform-width stub
   fonts, so a wrap regression would stay green.

Severity counts: **P0 0 · P1 0 · P2 1 · P3 11.**

---

## Findings

```
Id:      R20-TXT-01
UTC:     2026-12-08T18:40Z
Severity: P2 (mechanic/window visibly misbehaves but the game plays)
Kind:    DEAD
Subsystem: UI/text — dialog option rows (SpanSelector)
Port:    packages/engine/src/core/GUI/TextArea.js:115 and :159
Oracle:  core/GUI/TextArea.cpp:53–56 (ctor) and :88–91 (SizeChanged)
Finding: Upstream spaces the selectable option rows an extra LineHeight apart when the
         EventMgr static `TouchInputEnabled` is set — "keeping the options spaced out (for touch
         screens)". The port reads `ta.events?.touchInputEnabled` in both places, but no code path
         ever assigns `TextArea.events`: the only `.events =` writes in the tree are
         `WindowManager.js:117/123` (the manager) and `TextArea.js:125` (the *selector*'s own
         `this.events`, set from `ta.window?.manager?.events`). So `ta.events` is permanently
         `undefined` and the law can never run. Consequence on a touch build: dialog options stay
         one 13 px line apart (BG2:EE `NORMAL` LineHeight) instead of 26 px, so the tap targets
         overlap and are half the intended height; the port's own touch surface
         (`EventMgr.js:211` static + `:215` getter, `boot.js:6265` `touchInput:`) reports touch as on
         while the option list ignores it.
Evidence: probe13 (`grb-tmp/review20/textsystem/probe13-touch.mjs`), run via mem:guard:
           EventMgr.TouchInputEnabled static = true
           option rows, touch OFF: [[10,10],[20,10],[30,10]]  selector h: 50
           option rows, touch ON : [[10,10],[20,10],[30,10]]  selector h: 50
           TextArea.events is: undefined | reads ta.events?.touchInputEnabled -> undefined
           DEAD: the touch-spacing law never runs (option rows identical with the flag on and off)
         (The same probe also prints the engine's own diagnostic twice:
          "TextArea: SpanSelector: no EventMgr attached; digit keys cannot select dialog options" —
          that one is a *harness* artefact; the real host wires it at apps/game/gui-window.js:215
          `manager.setEventMgr(events)`, so digit-key selection is live in the shipped app.)
Status:  open
```

```
Id:      R20-TXT-02
UTC:     2026-12-08T18:40Z
Severity: P3 (cosmetic/record)
Kind:    INERT
Subsystem: UI/text — TextArea dialog scrolling
Port:    packages/engine/src/core/GUI/TextArea.js:301 (`this.dialogueScrolls = false;`)
Oracle:  core/GUI/TextArea.cpp:254–258, :279–282, :316–340 (GFFlags::DIALOGUE_SCROLLS)
Finding: `UpdateScrollview` and `SetSpeakerPicture` branch on `GFFlags::DIALOGUE_SCROLLS` (PST). The
         port models it as a field written exactly once, in the constructor, and never filled from
         `hasFeature`. `grep -rn dialogueScrolls packages/engine/src apps/game` returns only that one
         write plus six reads, so on PST the dialog-scroll branch (`anim = 500`,
         `y = dialogScrollTarget`) and the speaker-picture early return are permanently disabled, and
         on PST the dialogue would animate like BG2 instead. BG2/BG2:EE leave the flag false, so no
         consequence for this round's target — recorded because it is the "seam bag filled after the
         snapshot" idiom the brief warns about.
Evidence: `grep -rn "dialogueScrolls" packages/engine/src apps/game` → TextArea.js:301 (write),
         :413/437/453/501/503/704 (reads). No `hasFeature(GFFlags.DIALOGUE_SCROLLS)` call site exists
         in the port (`grep -rn "DIALOGUE_SCROLLS" packages/engine/src` → none).
Status:  open
```

```
Id:      R20-TXT-03
UTC:     2026-12-08T18:41Z
Severity: P3
Kind:    DEVIATION-UNDOCUMENTED
Subsystem: UI/text — TextSpan wrap loop termination
Port:    packages/engine/src/core/GUI/TextSystem/TextContainer.js:158, :162, :288–:295
Oracle:  core/GUI/TextSystem/TextContainer.cpp:100, :204–210
Finding: Upstream's stall guard is `char emptyPrints = 0; … if (numPrinted == 0) { emptyPrints++; if
         (emptyPrints == 2) break; }` — it only ever counts passes made *before any character was
         printed*, and it never resets. The port substitutes `const printedBefore = numPrinted` …
         `if (numPrinted === printedBefore) { emptyPrints++; … } else emptyPrints = 0;`, i.e. a
         no-progress counter that resets. The two agree whenever the stall is at the very start (the
         only case upstream can even detect) and differ otherwise: upstream cannot terminate a stall
         that begins after progress (in a release build `assert` is gone and the loop is infinite),
         the port stops after two consecutive stalls and logs a WARNING. No player-visible change on
         real data; recorded so the next porter does not "restore" the upstream bound.
Evidence: read-only comparison of the two loops; the terminating cases are exercised by
         `packages/engine/test/r1715-textcontainer-exclusion.test.js` ("a fully covered line starts the
         next one one lineheight down"), which passes and yields rows [[0,0],[10,0]] under both forms.
Status:  open
```

```
Id:      R20-TXT-04
UTC:     2026-12-08T18:41Z
Severity: P3
Kind:    DEVIATION-UNDOCUMENTED
Subsystem: UI/text — exclusion trimming inside a line
Port:    packages/engine/src/core/GUI/TextSystem/TextContainer.js:190–:205
Oracle:  core/GUI/TextSystem/TextContainer.cpp:135–145
Finding: The port adds `if (!(intersect.w > 0 && intersect.h > 0)) { log WARNING "Ignoring a
         degenerate exclusion rectangle"; break; }`. Upstream has no such test: it trims against the
         degenerate intersection, and in the `intersect.x <= lineSegment.x` limb with `intersect.w ==
         0` it leaves `lineSegment` unchanged and loops forever. The port's guard is therefore a
         safety improvement, but it changes semantics: a provider rectangle that intersects
         degenerately now leaves the line laid out *untrimmed*, so the span can overdraw its
         neighbour instead of being pushed around it. Not observed on real data (the exclusion
         providers are `ContentRegionForRect` over laid-out regions, which are non-degenerate).
Evidence: read-only comparison; the non-degenerate path is pinned by r1715 and by probe02/probe12
         (which contain no exclusions at all, so only the degenerate branch differs).
Status:  open
```

```
Id:      R20-TXT-05
UTC:     2026-12-08T18:41Z
Severity: P3
Kind:    DEVIATION-UNDOCUMENTED
Subsystem: UI/text — ContentContainer relayout
Port:    packages/engine/src/core/GUI/TextSystem/TextContainer.js:620–:636
Oracle:  core/GUI/TextSystem/TextContainer.cpp:591 (`assert(exContent != content)`)
Finding: The layoutPoint advance loop's only termination proof upstream is a debug assert; with
         NDEBUG the same geometry spins forever. The port breaks out and logs
         "layout exclusion could not make progress …; content placed anyway", which means the content
         is placed at a layoutPoint still inside another region — overlapping text rather than a hang.
         Not reachable on real data; recorded as the third member of the same family as TXT-03/TXT-04.
Evidence: read-only comparison; probe12 shows the healthy path (three contents placed at y=0/13/26
         in a 600-wide container, none overlapping).
Status:  open
```

```
Id:      R20-TXT-06
UTC:     2026-12-08T18:42Z
Severity: P3
Kind:    DEVIATION-UNDOCUMENTED
Subsystem: UI/text — edit-box fallback font
Port:    packages/engine/src/core/GUI/TextEdit.js:43
Oracle:  core/GUI/TextEdit.cpp:17 (`textContainer(Region(Point(), Dimensions()), core->GetTextFont())`)
Finding: Upstream seeds an edit box's TextContainer with the *global* text font and only replaces it
         when CHUImporter's `SetFont(core->GetFont(fontResRef))` resolves; a CHU whose font resref
         fails still draws, using `GetTextFont()`. The port passes `null`, so in that case the
         container has no metrics: `TextSpan::LayoutForPointInRegion` logs "layout without a usable
         font" and returns no regions, `LayoutContentsFrom` bails, and the field renders empty and
         inert instead of falling back. Latent only — see the verified-clean line below
         (0 of 106 real BG2:EE edit boxes lack a font).
Evidence: probe07, third stage, over all CHU packs of the install:
           real BG2:EE edit boxes: 106, of which 0 have no font in their TextContainer
         Read-only comparison for the upstream fallback (`core/Interface.cpp` GetTextFont).
Status:  open
```

```
Id:      R20-TXT-07
UTC:     2026-12-08T18:42Z
Severity: P3
Kind:    SILENT-FAILURE
Subsystem: UI/text — DeleteContentsInRect
Port:    packages/engine/src/core/GUI/TextSystem/TextContainer.js:673–:688
Oracle:  core/GUI/TextSystem/TextContainer.cpp:618–641
Finding: The port adds a pre-branch: "when the container has contents but no layout regions … every
         content would intersect the exclusion under any metrics, so the wipe erases them directly".
         Upstream's `while (const Region* rgn = ContentRegionForRect(exclusion))` simply does not
         execute when there is no layout, so upstream *keeps* the contents. The consequence is that
         `TextEdit::SetText` (whose reset is `DeleteContentsInRect(whole frame)`) drops the existing
         text on a container that has no layout (a fontless one, TXT-06) where upstream keeps it.
         Also a data-loss direction, so it is worth a row even though it is currently unreachable.
Evidence: read-only comparison; probe04 confirms the healthy path (trimHistory over a laid-out
         journal container deletes exactly the intersecting content: contents 13 → 0 for a 520 px band
         over a 195 px container, which is what TextContainer.cpp:618–641 specifies).
Status:  open
```

```
Id:      R20-TXT-08
UTC:     2026-12-08T18:43Z
Severity: P3
Kind:    DEVIATION-UNDOCUMENTED
Subsystem: UI/text — markup `[/color]`
Port:    packages/engine/src/core/GUI/TextSystem/GemMarkup.js:126
Oracle:  core/GUI/TextSystem/GemMarkup.cpp:194–197 (`if (token == u"color") { context.pop(); }`)
Finding: Upstream pops the attribute stack unconditionally, so a stray `[/color]` pops the base
         context and the next `TextAttributes& attributes = context.top()` is undefined behaviour. The
         port guards with `this.context.length > 1`. Strictly safer, but it means a malformed string
         renders with the base attributes where upstream would have crashed/corrupted — record so the
         next reader does not "restore" the unconditional pop.
Evidence: probe10 renders `[color=ff0000]red run[/color] plain [p]paragraph[/p] tail` into four spans
         (fg ff0000 / white / white / white, `[p]` frame.w = -1) and `text()` = "red run plain
         paragraph tail"; a stray `[/color]` is not exercised by real data.
Status:  open
```

```
Id:      R20-TXT-09
UTC:     2026-12-08T18:43Z
Severity: P3
Kind:    DEVIATION-UNDOCUMENTED
Subsystem: UI/text — caret accounting across non-text content
Port:    packages/engine/src/core/GUI/TextSystem/TextContainer.js:856 (`if (!(ts instanceof TextSpan)) return;`) vs :885
Oracle:  core/GUI/TextSystem/TextContainer.cpp:736–759
Finding: `TextContainer::DrawContents` casts the layout's content to `TextSpan` unconditionally and
         always ends with `printPos += textLength`. The port returns early for anything that is not a
         TextSpan, skipping the `printPos` accumulation, so an `ImageSpan` in a TextContainer would
         shift every later caret by that content's length. Nothing in the port (or upstream) appends
         an ImageSpan to a TextContainer, so this is latent.
Evidence: read-only comparison; probe07 drives the caret through `drawContents` and gets x = 0/10/31/69
         for chars 0/1/5/11 of "Hello world" — exactly `region.x + StringSizeWidth(text[begin..cp), 0)`.
Status:  open
```

```
Id:      R20-TXT-10
UTC:     2026-12-08T18:44Z
Severity: P3
Kind:    TEST-GAP
Subsystem: UI/text — span-level word wrap and the wrapped-line char index
Port:    packages/engine/src/core/GUI/TextSystem/TextContainer.js:268–271 (`end--`) — no pin
Oracle:  core/GUI/TextSystem/TextContainer.cpp:161–184 (`end = begin + numOnLine; … end--`)
Finding: Every test that lays text out through a TextContainer uses a *uniform* stub font
         (`new Font(null, 10, 8)` with all glyphs 5×8 — r1715:22, r2044:58, gui-text-paragraph:17,
         gui-textarea-draw:29 uses 6×9). With interchangeable glyphs the greedy word wrap, the
         `spaceW` accumulation, `lineFilled`, `moreChars` and the `end--` rule all behave identically
         for every string of the same length, so a regression in any of them stays green. No test pins
         `endCharIdx` for a *wrapped* line either — the only char-index pin is
         `gui-text-paragraph.test.js:66` (`endCharIdx === 6` on a single paragraph line), which never
         enters the `end--` limb. This is exactly the "off-by-one in begin/endCharIdx that clips the
         last glyph" class the round is hunting; probe02 shows the law is correct today
         ("The quick brown fox jumps over the lazy dog", width 200:
         chars[0,30] = "The quick brown fox jumps over ", chars[31,43] = "the lazy dog"), so only the
         pin is missing.
Evidence: `grep -n "new Font(null" packages/engine/test/*.js` → the stub fonts above; probe02 and
         probe09 pin the real behaviour against the oracle transcription with the real metrics.
Status:  open
```

```
Id:      R20-TXT-11
UTC:     2026-12-08T18:44Z
Severity: P3
Kind:    TEST-GAP
Subsystem: UI/text — TextArea raster path
Port:    (coverage) packages/engine/test/gui-textarea-draw.test.js:55–98
Oracle:  core/GUI/TextContainer.cpp:293–313 (WillDraw clip), :320–345 (DrawSelf pen)
Finding: The only assertions about the TextArea's raster are "some glyphs blitted", "every blit y >=
         the margin-narrowed band top" and "option rows are not clipped to zero height". Glyph count,
         glyph x-run, line count and the wrap of the state text are not pinned, so a
         `DrawContents`/`WillDraw` regression that moves or drops glyphs while keeping a non-empty
         blit list passes. probe04 supplies the missing shape: the journal's 226-char entry produces
         3 line bands with 2607 / 2826 / 930 changed pixels and a container height of 39 = 3 × 13.
Evidence: test file quoted above; probe04 output.
Status:  open
```

```
Id:      R20-TXT-12
UTC:     2026-12-08T18:45Z
Severity: P3
Kind:    TEST-GAP
Subsystem: UI/text — touch option spacing (companion of R20-TXT-01)
Port:    (coverage) packages/engine/test/touch-static-parity.test.js:33–37
Oracle:  core/GUI/TextArea.cpp:53–56, :88–91
Finding: The touch tests pin the EventMgr *static* (`new EventMgr().touchInputEnabled === true`) and
         nothing pins the consumer. That is why R20-TXT-01 survived: the flag is tested, the one law
         that reads it is not, and the reader (`ta.events?.`) is not the thing the test exercises. A
         pin of the form "with TouchInputEnabled on, option rows are LineHeight apart" would have
         failed.
Evidence: `grep -n "assert" packages/engine/test/touch-static-parity.test.js` → static-only asserts;
         probe13 output in R20-TXT-01.
Status:  open
```

---

## Verified clean

- **verified clean: `Font::StringSize` / `StringSizeWidth` arithmetic** — 10 strings × 10 stop widths ×
  8 `StringSizeWidth` caps compared against a literal transcription of `core/GUI/TextSystem/Font.cpp:539–665`
  (including `ieWord` `& 0xffff` masking, `forceBreak` mid-word breaks, `spaceW` accumulation,
  `numChars`/`numLines`/`forceBreak` outputs) on the real BG2:EE `NORMAL` metrics
  (LineHeight 13, Baseline 11): **0 mismatches** (probe01). The kerning and 16-bit-wrap cases are
  additionally pinned by `packages/engine/test/font-render.test.js:214–223` and
  `font-core.test.js:96–108`.
- **verified clean: the TextSpan wrap loop** — 6 texts × 4 widths (96/200/300/512) through the port's
  `TextContainer` reproduce the transcription's per-line `(x, y, w, h, beginCharIdx, endCharIdx)` and
  the autosized container height exactly (probe02). Worked case, real metrics, 200 px:
  chars[0,30] at y=0 w=200, chars[31,43] at y=13 w=70, container 200×26 (= 2 × 13).
- **verified clean: relayout / invalidation** — `setFrameSize` across 600/400/200/120/600 all re-wrap to
  the transcription's regions (5/5), `setMargin(6)` re-wraps to a 288 px line and grows 26→38, and a
  later `appendContent` relayouts only from the new span (probe12). `View.setFrameSize` → `sizeChanged`
  → `layoutContentsFrom` is the live chain (`View.js:722–730`).
- **verified clean: the journal window end to end** — `GUIJRNL` window 2 on real BG2:EE: TextArea
  (132,196,612,396), font `NORMAL` LineHeight 13, `capsFont === font`; `setText` of a 226-char entry
  gives `textContainer.h = 39`, `lineCount() = 3`, `layout` = 1 content with 3 regions — equal to
  `StringSize(text, {size:{w:612,h:0}})` = `{w:604,h:39}`, 3 lines, and 6363 text pixels land inside
  the control in three bands (probe04, `out-journal.png`).
- **verified clean: the message log's AutoScroll pinning** — a 300×60 TextArea with
  `AutoScroll|ClearHistory`, 20 entries: `textContainer.h = 520`, `contentView.h = 520`,
  `scrollOffset.y = -460 = -(520-60)`, and the 100-line history timer correctly stays unarmed
  (520 < 13 × 100). Same result via `setText` and via 20 `appendText` calls (probe08).
- **verified clean: `SpanSelector` geometry** — dialog margin `(top 13, right 40, bottom 10, left 40)`
  = `Margin(LineHeight(), 40, 10)`; selector frame `(0,13,300,49)` = `r.y(39) + margin.bottom(10)`;
  option rows at y=13 and y=26 with `spans[last]` = option 0 (matching `subViews.rbegin()` indexing);
  numbered prefix column `StringSizeWidth("2. - ", 0) + 3 = 26` px (probe08).
- **verified clean: caret laws** — `moveCursorToPoint` equals `StringSizeWidth(text, p.x)` for 28 x
  positions of "Hello world" (the single "mismatch" at x=69 is the oracle's own `LayoutAtPoint` →
  `CursorEnd()` fall-through, since 69 is one past a 69-wide region — the port does the same);
  `drawContents` blits the caret at `region.x + StringSizeWidth(text[begin..cursorPos), 0)` = 0 / 10 /
  31 / 69 for chars 0/1/5/11 (probe07).
- **verified clean: `Label`** — the `SINGLE_LINE`/`NO_CALC` derivation from `frame.h` matches
  `Label.cpp:52–65` at h = 13/14/26/27/40 (0x61 / 0xa1 / 0x21 / 0x21 / 0x21); `HasFeature(LOWER_LABEL_TEXT)`
  is **false** on BG2:EE, so the lowercase pass is inert there; 725 real labels surveyed, 0 with an
  exactly-`IE_FONT_ALIGN_CENTER` alignment (probe11).
- **verified clean: SBGLOB scrollbar wiring** — `cache.peekScrollbarTemplate()` resolves (6 frames of
  `GUISCRCW`, 16×22) and the journal's TextArea ScrollView gets a `vscroll` at x=596; while hidden it
  collapses to w=0 and `ContentRegion` returns 612 wide, and `TextArea.updateTextFrame` therefore hands
  the container `cr.w + cr.x` (probe06). `ScrollView::ScrollTo`'s clamp
  (`frame.h - contentView.h`, `ScrollView.cpp:331–339`) matches `ScrollView.js:352–362`.
- **verified clean: `[color]` / `[cap]` / `[p]` markup** — `appendText("[color=ff0000]red run[/color]
plain [p]paragraph[/p] tail")` yields four spans with fg ff0000 / white / white / white, `[p]`
  frame.w = −1, `[cap]` swapping to the cap font, and `text()` concatenating without tags (probe10).
- **verified clean: real fonts resolve everywhere** — 106 edit boxes, 0 fontless; every TextArea in
  `GUIJRNL`/`GUICG`/`GUIINV`/`GUIJRNL`/`GUIREC` gets `fontMain` (probes 03, 04, 07, 11).
- **verified clean: `Region` helpers the layout depends on** — `Intersect`, `IntersectsRegion`,
  `ExpandToRegion`, `RegionEnclosingRegions(iterable)` mirror `core/Region.h:180–227` including the
  empty-range default and the order-independent corner normalisation (`Region.js:300–330, 419–442`);
  probe02's exact agreement on region bounds exercises all of them on real data.

## Probes written (all under `grb-tmp/review20/textsystem/`, all run via `npm run mem:guard`)

| probe                                                                                                                    | what it establishes                                                                             |
| ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `oracle-font.mjs`                                                                                                        | shared literal transcription of `Font.cpp:539–665` + `TextContainer.cpp:80–202` (no exclusions) |
| `probe00-smoke.mjs`, `probe03-windows.mjs`, `probe05-scrollbar.mjs`, `probe06-scrollbar-wiring.mjs`, `probe11-label.mjs` | the harness boot, a survey of every text control in every real CHU, and the SBGLOB template     |
| `probe01-font-metrics.mjs`                                                                                               | StringSize / StringSizeWidth vs the transcription on real `NORMAL` metrics                      |
| `probe02-textcontainer-layout.mjs`                                                                                       | wrap regions, char indices, autosized height (6 texts × 4 widths)                               |
| `probe04-textarea-window.mjs`                                                                                            | GUIJRNL end to end + pixel readback (`out-journal.png`) + trim path                             |
| `probe07-textedit.mjs`                                                                                                   | caret placement/pixel + every real edit box's font                                              |
| `probe08-messagelog.mjs`                                                                                                 | AutoScroll bottom pinning, ClearHistory timer, SpanSelector geometry                            |
| `probe09-wrap-diff.mjs`                                                                                                  | isolates `StringSize`'s line count from the layout loop's (they differ upstream too)            |
| `probe10-dialog-markup.mjs`                                                                                              | option monitor id, selection → value/action, `[color]`/`[cap]`/`[p]` spans                      |
| `probe12-relayout.mjs`                                                                                                   | resize / margin / append relayout                                                               |
| `probe13-touch.mjs`                                                                                                      | R20-TXT-01                                                                                      |

## Not verified / needs data

- **TTF glyph rasterisation.** `TTFFont::GetGlyph` (`plugins/TTFImporter/TTFFont.cpp:29–160`) delegates
  the bitmap to a host `face.getGlyph` seam; no FreeType backend was available in this run, so the
  mono-hinting, `bitmap_top`/`bitmap_left` placement, `AliasBlank` fallback and
  `GetKerningOffset`'s `(int)(-kerning.x / 64)` sign are **unverified**. All measurement I ran used BAM
  fonts (`NORMAL`/`STATES`/`TOOLFONT`). BG2:EE ships TTF rows in `fonts.2da` (they failed to resolve in
  a bare `bootEngine` without a video driver: "Unable to load font resource: NORMAL for ResRef NORMAL"),
  so this is worth a dedicated probe with the web/desktop rasteriser.
- **PST-only text paths**: the `DIALOGUE_SCROLLS` animation (R20-TXT-02) and the speaker-picture layout.
- **Store captions** (`GUISTORE`): the windows were enumerated (probe03: 16 windows, 4 TextAreas,
  captions at (25,121) and (471,121)) but no store was driven, so the caption text path is unverified.
- **Tooltip rendering**: read-only comparison only (`Tooltip.cpp:89–126` vs `Tooltip.js:167–204` match
  on `textr.x -= w/2`, `textr.y = pos.y - h/2`, `MaxTextSize`). The port carries a _documented_ deviation
  on the right-curl clip width (`Tooltip.js:118–123`); I did not render a live tooltip, so that
  deviation's pixel effect is unverified.
- `ScrollBar` thumb/travel geometry — out of this slice (`R20-TXT` scope ends at the ScrollView clamp).
