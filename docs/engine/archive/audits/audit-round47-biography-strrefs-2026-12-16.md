# Round 47 — CGR14-4: BG1:EE's `dialog.tlk` really does relocate the biography strings

**Verdict: the port's `bgee` branches are a proven, kept deviation — the oracle's hardcoded
numbers show the wrong text on BG1:EE.** The round started as a fix (the row read "keep 24415
only if 33347 is not the biography") and the measurement stopped it: in **BG1:EE**'s
`lang/en_US/dialog.tlk`, 33347 is the literal string `placeholder`, 2240 is a gate guard's
speech, and the three real labels live at 24415 / 24412 / 24193. In **BG2:EE**'s TLK the
mapping is the oracle's. One law, two data sets, and the port answers each install's own.

## Totals

| probe                                                                                |   points | matched | mismatched |
| ------------------------------------------------------------------------------------ | -------: | ------: | ---------: |
| `grb-tmp/round47/bio/probe-bgee.mjs` — 8 strrefs × 2 retail installs                 |       16 |      16 |          0 |
| `r2141-round47-biography-strrefs.test.js` — the ref per family + both installs' data |        9 |       9 |          0 |
| the biography-window pins per install (`r2328-records-labels.test.js`)               | 2 suites |       2 |          0 |

## The measurement

Both installs are present in `_blobs_`; each ships `lang/en_US/dialog.tlk`.

| strref | BG1:EE                                                                  | BG2:EE                  | used for                                                 |
| -----: | ----------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------- |
|   2240 | "The entry tax to the city is 6 gold pieces… GUARDS! They're here…"     | `revert`                | Revert caption (`GUIRECCommon.py:355`)                   |
|  24193 | **`revert`**                                                            | a bard's flourish       | the port's BG1:EE Revert                                 |
|  24412 | **`clear`**                                                             | "Huh?"                  | the port's BG1:EE Clear                                  |
|  24415 | **the biography** ("Your history is nearly as unknown as your future…") | "Huh? Ale taste funny…" | the port's BG1:EE biography                              |
|  33347 | **`placeholder`**                                                       | the biography           | the oracle's biography (`:318`, `bg2/CharGenEnd.py:106`) |
|  34881 | `""` (empty)                                                            | `clear`                 | Clear when `IsBG2OrEE` (`:347`)                          |
|  18622 | an unrelated line                                                       | "Duty calls, I see."    | Clear otherwise (`:349`)                                 |
|  11973 | `done`                                                                  | `done`                  | Done (`:352`)                                            |

So the oracle's single set is _not_ translatable across the two games: on BG1:EE it would put
the word "placeholder" in the character sheet's biography, an empty caption on Clear, and a
guard's speech on Revert. The port's `isBGEE(services) ? …` branches (biography 24415, Clear
24412, Revert 24193) are the only mapping that shows real labels in both installs, and both
biography windows are pinned by `r2328-records-labels.test.js` per install.

This is a **rule 25 deviation** — the oracle is visibly wrong for the data, the port keeps the
better-grounded numbers, and the evidence is the two TLKs above. GemRB's own BG1:EE players see
"placeholder"; ours see the biography.

## What changed

Documentation and a pin, no behaviour change:

- `docs/engine/mechanics/characters/character-creation.md` — the three numbers, the per-install
  table, and why the deviation exists (the oracle hardcodes one install's numbering).
- ledger: `CGR14-4` moves from "unproven deviation" to **deviation kept, proven r2141**.
- pin `r2141-round47-biography-strrefs.test.js`: `defaultBiographyRef` per family, and both
  installs' TLK entries read back (`33347` = biography on BG2:EE, `placeholder` on BG1:EE; the
  244XX trio the other way round). It fails the day either install's data moves — the only way
  a hardcoded strref law can be kept honest.

The first attempt at this round _did_ delete the branches (the BG2:EE check alone said 24415 was
a drunk line); running the biography-window pins showed BG1:EE's Clear caption turning into a
guard's speech, which is what sent the measurement to the second install. The deviation stays.

## Could not measure

A non-English install (the ports pick `lang/en_US` here; a translated `dialog.tlk` could move
the numbers again — the same probe on 20 language folders would settle it, out of this round's
scope). The rendered window (the label assertions go through the real CHU + TLK, not pixels).
