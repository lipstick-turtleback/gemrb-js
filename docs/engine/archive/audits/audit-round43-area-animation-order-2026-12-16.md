# Round 43 — the area-animation order on a load→save→load cycle (SL39-F3)

**Verdict: `SL39-F3` is disproven — the permutation is GemRB's own `Map::AddAnimation`
law, reproduced line for line.** The port is not re-ordering anything that the oracle
leaves alone: the shipped ARE is _not_ height-sorted, so the loader necessarily re-sorts
it, and the insertion rule (`insert before the first element whose GetHeight() >= Height`)
reverses every equal-height run. A save writes the live list order, so the next load
reverses those runs again — a **period-2 flip** that the oracle performs identically.
No code change; the law is now pinned and written down.

Measured on the retail BG2:EE install (`_blobs_/Baldur's Gate II Enhanced Edition`,
AR0602, 30 animation records) by driving the port's real load/save/load path and diffing
it against a transcription of the oracle's own loop applied to the same byte stream.

## Totals

| probe                                                                                         | points | matched | mismatched |
| --------------------------------------------------------------------------------------------- | -----: | ------: | ---------: |
| `grb-tmp/round43/anim-order/probe.mjs` — 3 load cycles vs the transcribed `Map::AddAnimation` |     14 |      14 |          0 |
| synthetic `Map.addAnimation` insert (11 records, mixed heights)                               |     11 |      11 |          0 |
| **total**                                                                                     | **25** |  **25** |      **0** |

## The law (oracle)

- `Map::AddAnimation` (`core/Map.cpp:1588–1598`):

  ```cpp
  void Map::AddAnimation(const AreaAnimation& anim)
  {
      if (core->config.UseAsLibrary) { animations.push_back(anim); return; }
      int Height = anim.GetHeight();
      auto iter = animations.begin();
      for (; (iter != animations.end()) && (iter->GetHeight() < Height); ++iter);
      animations.insert(iter, anim);
  }
  ```

  The scan stops at the first element whose height is **not** `< Height`, i.e. `>=`.
  A record of a height already present is therefore inserted **before** its equals:
  a run of `n` equal heights comes out reversed relative to insertion order, and
  `UseAsLibrary` (the test/library arm, `Map.cpp:1588`) is a plain `push_back`.

- `AreaAnimation::GetHeight` (`core/AreaAnimation.cpp:124–127`): a `Background`-flagged
  record (`AreaAnimation.h:41`, `0x100`) answers the constant `ANI_PRI_BACKGROUND`
  (`AreaAnimation.h:18`, **-9999**) instead of its `height` field. So every background
  layer — all of AR0602's -9999 group — is one equal-height bucket, below even the
  negative real heights.

- Read path: `AREImporter::GetAreaAnimation` (`plugins/AREImporter/AREImporter.cpp:1184–1228`)
  reads one record and immediately calls `map->AddAnimation(anim)` (`:1226`), so the map
  order is the file order after that insertion sort — never the file order itself.

- Write path: `AREImporter::PutAnimations` (`:2282–2314`) walks `GetFirstAnimation`/
  `GetNextAnimation`, i.e. **the live list order**, and re-reads it on the next load
  through the same `AddAnimation`.

- Draw path: `Map::DrawArea` (`core/Map.cpp:987–1019`) walks the same list
  (`GetNextAreaAnimation`) and draws the background run first
  (`while (a && a->GetHeight() == ANI_PRI_BACKGROUND)`). Equal heights are therefore
  painted in list order in both engines; a flip inside a bucket is a flip upstream has too.

## The measurement

`grb-tmp/round43/anim-order/probe.mjs` boots the retail install, joins one HERO in
AR0602, and compares the live `map.animations` against a transcription of the loop above
run over `parseAreEntities`' file order (key = `BAM|height|flags|pos`, so a difference in
any field fails, not just the resref). Then it saves, boots a _fresh_ engine, loads the
slot, and repeats for two more cycles.

| check                                                                 | result       |
| --------------------------------------------------------------------- | ------------ |
| cycle 0 count (30)                                                    | ok           |
| cycle 0 order == oracle loop over the shipped file order              | ok           |
| cycle 0 `GetHeight()` sequence                                        | ok           |
| cycle 0 file order ≠ live order                                       | ok (differs) |
| cycle 0 file order is **not** height-sorted                           | ok (false)   |
| cycle 0 live order **is** height-sorted (non-decreasing)              | ok (true)    |
| cycle 0 file order is the exact reverse inside every equal-height run | ok           |
| save writes the live order (30 records, same keys)                    | ok           |
| cycle 1 count                                                         | ok           |
| cycle 1 order == oracle loop over the saved order                     | ok           |
| cycle 1 equal-height runs flipped vs cycle 0                          | ok (flipped) |
| save writes the live order (cycle 1)                                  | ok           |
| cycle 2 order == oracle loop over the cycle-1 order                   | ok           |
| cycle 2 order == cycle 0 order (**period 2**)                         | ok           |

Shipped AR0602 (30 records) for the record: the file starts with the twelve `BUBBLES2`
records (`h5`, flags `0x1183`) and ends with `FLAME2S` `h42`/`h79`; the live order puts
the twenty `Background` records first, reversed (`AM0602D`, `AM0602C`, `AM0602F` `h-196`,
`AM0602G`, `AM0602E`, `AM0602B`, `PORTL1A` `h46`, `PORTL1B` `h40`, then the twelve
`BUBBLES2`), then the ten non-background records ascending (`17, 17, 25, 30, 30, 42, 53,
53, 71, 79`). Both equal-height runs (`BUBBLES2` ×12, the `h30` pair, the `h53` pair)
reverse again on the next load.

## Why the round-39 suspicion was wrong

The round-39 lane flagged the second `parseAreEntities` in the load path
(`boot.js:8348–8355`). It decodes the saved area and **discards** the result — it touches no
map, so it cannot reorder anything. The permutation the lane saw is the insertion law
above: the shipped ARE is written in a non-height order, and `PutAnimations` writes the
live order back, so every load re-applies a stable sort whose tie-break is a reversal.

There is no reachable consequence: the record set (keys and count) is identical, the
height sequence is identical, the draw loop consumes the same list in the same order, and
the flip is exactly what `Map::AddAnimation` does upstream. That is why this round fixes
nothing and pins instead.

## Pinned by

`packages/engine/test/r2137-round43-area-animation-order.test.js` — the synthetic insert
(ascending order, equal-height reversal, `Background` = -9999 bucket ahead of negative
heights, `UseAsLibrary` push_back) plus an EE test that repeats the three-cycle
measurement on the real install (multiset and height sequence stable, equal-height runs
flipping, period 2).

## Could not measure

The oracle was not compiled here, so "the oracle does the same" rests on the transcription
of a nine-line loop and of `GetHeight` (both quoted above in full), not on a running GemRB
binary. Rendered pixels were not compared (both engines walk the same list, so any
difference would have to come from elsewhere). No PST:EE `AUTOMAP_INI`/`IMPLICIT_AREAANIM_BACKGROUND`
profile was exercised — on BG2:EE neither feature is set, so the `height += ANI_PRI_BACKGROUND`
arm and the `AdjustPSTFlags` arm of the read (`AREImporter.cpp:1197–1200`, `:1215–1218`) are
not covered by this measurement; they are read-verified only.
