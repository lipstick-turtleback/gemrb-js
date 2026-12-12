# Audit — `GameData.cpp` (plan §4 item 1.10)

Round r1780, 2026-12-06. Oracle: `_blobs_/gemrb-master/gemrb/core/GameData.cpp` (~1,450 LOC).
Port: `packages/engine/src/core/GameData.js`. Tool: `scripts/port-depth.mjs`.

## Verdict

**Item 1.10 is done.** 51 upstream functions, 0 unresolved, 0 folded, **61.3 %** depth (unchanged
— this round corrected cites, not code). Four census flags → **2**, both documented seam folds.
The plan's named items are all present: `LoadCreature` (37 upstream LOC → 39 JS, paired at
`GameData.js:1697`), `GetMonkBonus` (25 → 28), `ReadSpellProtTable` + `GetSpellProt`
(`IWDIDSEntry`, 12 → 11 and 7 → 3) and `GetItemUse` (`ItemUseType`, 25 → 22), plus the
sprite/palette/factory accessors (`GetBAMSprite`, `GetAnySprite`, `GetFactoryResource`,
`GetPalette`).

## §1 The flags, read

| row               | span      | up   | js   | read result                                                                                                                                                                                                                                                           |
| ----------------- | --------- | ---- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SaveAllStores`   | 405–410   | 3/0  | 1/0  | faithful (`while (this.stores.size) this.saveStore(...)`, and `SaveStore` erases its own entry so the loop advances toward empty — rule-21 bound is upstream's). The doc cited `402–407` (the `EraseStore` tail) → corrected                                          |
| `AddLOS`          | 1100–1112 | 10/1 | 10/1 | faithful ray with C `int` division; doc cited `1099` (the blank line) → corrected to `:1100`                                                                                                                                                                          |
| `GetEffect`       | 211–235   | 20/4 | 6/2  | **documented seam fold**: the stream + `EffectMgr` holder + `Open`/`GetEffect` failure branches are the `loadEffect` service and answer `null`; the cache/no-cache split, the "store the original, hand out a clone" order (`:232–234`) is exact. The doc now says so |
| `GetSpecialSpell` | 717–747   | 25/4 | 2/4  | **documented fold**: the `splspec` load (row name + three signed columns + the missing-table `ignore` latch, `:721–733`) lives in `getSpecialSpells()`; branch count is equal (4/4), only the LOC differs. The doc now names the helper                               |

Nothing in the file was missing or shallow beyond those two seams, both of which are the
port's established service boundary (`loadEffect`, `getSpecialSpells`) — not stand-ins for an
upstream mechanism.

## §2 Spot-read laws (beyond the flags)

- `GetStore`/`SaveStore` (`:351–403`): key folded to upper case for the map, `forgetStore` seam
  called on erase, `SaveStore` writes then erases — matches.
- `GetSpecialSpell`'s ResRef comparison is case-insensitive upstream (`strnicmp`) and the port
  uses `resRefEquals`, already cited at the call site.
- `LoadCreature` (`:60–105`): the `.chr` character path vs `GetCreature`, the `creVersion`
  override, `AreaName`, the dead→`IE_ANI_TWITCH` / else `IE_ANI_AWAKE` stance, `SetOrientation(S)`
  and the `PartySlot == 0 ? AddNPC : JoinParty(JP_JOIN | JP_INITPOS)` split — all present in the
  port's `loadCreature` composition (`:1697`), which is why the JS is 39 LOC against 37.

## §3 Ledger

No `depthPercent` change for `core/GameData.cpp` (61.3 %); two doc ranges corrected, two folds
documented. Rows: [`found-issues.md`](../../found-issues.md) r1780.
