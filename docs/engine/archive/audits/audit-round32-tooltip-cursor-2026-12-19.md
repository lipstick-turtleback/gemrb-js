# Round 32 audit — tooltips and the cursor (TT30)

Read-only lane (no tracked file touched while it ran). Oracle `_refs_/gemrb-master/gemrb`; real data
`_blobs_/Baldur's Gate II Enhanced Edition/` (`TOOLSCRL`, `TOOLFONT`, `CURSORS.bam`, `tooltips.2da`).
Written before the fixes landed (rule 20); the lane's probes are throwaway
(`grb-tmp/round32/tooltip-cursor/`, rule 16).

## Totals

| probe     | what it drives                                                    | assertion points | matched | mismatched |
| --------- | ----------------------------------------------------------------- | ---------------: | ------: | ---------: |
| p01       | tooltip assets against the shipped `TOOLSCRL`/`TOOLFONT`          |               30 |      30 |          0 |
| p02       | tooltip text sources (view, button, item, worldmap, game control) |               48 |      42 |      **6** |
| p03       | the cursor table against the shipped `CURSORS.bam`                |               78 |      78 |          0 |
| p04       | `DrawTooltip` over 13 frames (8 painted)                          |               48 |      48 |          0 |
| p05       | reachability + the two doc premises                               |               12 |      12 |          0 |
| **total** |                                                                   |          **216** | **210** |      **6** |

The six mismatches are one family (TT30-4) and untriggerable from shipped content.

## Findings

| id     | pri    | port location                        | oracle cite                                      | finding                                                                                                                                                                                                                                                                                                                     | disposition                                                                                                   |
| ------ | ------ | ------------------------------------ | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| TT30-1 | **P3** | `mechanics/interface/interaction.md` | `GameControl.cpp:1189–1254`; `Interface.cpp:879` | The page said "no world-space actor tooltip exists anywhere upstream". It does: `GameControl::TooltipText` builds `Name\nHP/MaxHP` (or `Name\n<injured>`) and is reachable because the game control is parented on the game window. The port implements all of it — only the doc was wrong.                                 | **fixed by doc**                                                                                              |
| TT30-2 | **P3** | same page                            | `Interface.cpp:4259–4276`, applied `:479`        | The page pinned `ToolTipDelay` at 500 ms and never mentioned `ApplyTooltipDelay`: `Tooltips × 25` (PST `× 21`), highest = never, so a real BG2:EE boot with `Tooltips` 50 waits **1250 ms**. Code correct.                                                                                                                  | **fixed by doc**                                                                                              |
| TT30-3 | **P3** | same page (no pin)                   | `WindowManager.cpp:531–586`                      | "A redraw with the text already up is immediate" is half false: the _deadline_ is immediate but the **text** only changes when `TooltipTime` does, so the hint is sticky (measured `T1` painted at `t=1380` while `T2` was hovered; a press refreshes; nothing-hovered keeps it; a press clears it). Code matches upstream. | **fixed by doc** (and stated as law, not as a bug)                                                            |
| TT30-4 | P4     | `core/GUI/View.js` `setTooltip`      | `String.h:21–25` (`WHITESPACE_STRING`)           | `String.prototype.trim()` strips NBSP, VT, FF, EN QUAD and the BOM, which `TrimString` keeps: 6 demonstrated differences. Reachability **0** (0/207 198 TLK entries in en_US + zh_CN, 0/24 literal `setTooltip()` calls in 150 scripts).                                                                                    | **fixed** — `trimString` over `WHITESPACE`, pinned by `r2122-round32-pins.test.js` (measured failing pre-fix) |
| TT30-5 | P4     | `boot.js` tooltip-back build         | `Interface.cpp:1532`                             | The tooltip background was built without upstream's `!config.UseAsLibrary` guard — the same rule the Start script and fog renderer already follow. Latent: no shipped caller sets the flag.                                                                                                                                 | **fixed** with the guard + a shape pin                                                                        |
| TT30-6 | P5     | `Interface.cpp:1202` `(ieByte) i`    | `Interface.cpp:1202`                             | **Disproven** as a defect: the cast is absent, but `CURSORS.bam` ships exactly 48 cycles, so the narrowing can never differ.                                                                                                                                                                                                | no change                                                                                                     |

## Verified clean, measured rather than assumed

`Tooltip.cpp` whole against the shipped art (`TOOLSCRL` 96,24 / 182×46 + 15×48 curls, margin 5, speed
10, `TOOLFONT` line height 13 ⇒ 3 lines); `Font::StringSize`; the position clamp including `halfW` on the
y axis; the whole cursor side (32 header ids, `CURSORS[0]/[1]`, `GetTargetActionCursor`, the gray-bit
`Cursor()` variant, the `CAROT` caret, all 16 scroll orientations, `DrawCursor`'s priority chain and its
deliberate absence of a hot spot); `Button::TooltipText` including F1–F16; the `SetTooltip` GUIScript
binding; `SDLVideo.js:216`'s cursor suppression.

Two doc corrections the probes also produced: the frame a hint first appears **still draws the arrow**
(`:493` runs before `:496`), and the delay is `TooltipTime + delay`, so it only ever gates the first hint
after a press.

## What the lane could not measure

Rendered pixels (the probes stop at the blit/clip seam); any non-BG2:EE profile (the PST `ONSCREEN_TEXT`
lift, the `×21` delay and PST cursor ids are readings only); the live pointer in a browser; real
`strings.2da` → `HCStrings` rows; and whether upstream's sticky hint is _intended_ (there is no second
oracle).
