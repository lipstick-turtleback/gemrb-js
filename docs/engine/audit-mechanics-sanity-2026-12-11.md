# Gameplay mechanics sanity audit — 2026-12-11 (r2298)

The owner asked for a recheck of every gameplay mechanic's quality and sanity. This pass
cross-checked the port's derived character numbers against the game's **own 2DA tables**,
independently of the port's code. It also ran invariant checks over live areas and repeated
the content soaks on two more games. Rule 20: this report was written before any fix.

## 1. Derived stats against the tables (BG2:EE)

Probe: `grb-tmp/probe-derived.mjs` (throwaway). `createPartyMember` builds every `CLASS.IDS`
class (1–21, multiclasses included) at levels 1, 2, 5, 9, 13 and 20, which is 126 actors. Each
base stat is compared with a value computed straight from the tables, following the upstream
rule named in the right-hand column:

| Check                                          | Expected value (upstream rule)                                                                              | Result                                                            |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| THAC0                                          | best `THAC0.2DA` row over the component classes (`LUCommon.py` SetupThaco)                                  | **match** (126/126)                                               |
| five saves                                     | best `SAVExxx` value over the components, minus `CLSKILLS.SAVEBONUS` (`LUCommon.py:192–240`, `:220`)        | **match**. Paladins' +2 is the `SAVEBONUS` column, not a port bug |
| lore                                           | Σ level × `LORE.RATE`, with sorcerer read as mage and monk as cleric (`LUCommon.py:316–320`), capped at 100 | **match**                                                         |
| current HP ≤ max HP                            | `pcf_hitpoint` clamp after the delayed `checkHP` pass (`Actor.cpp:2824–2833`)                               | **match after one tick**, see §1.1                                |
| memorizable slots, priest/druid/paladin/ranger | `SetupSpellLevels` row **label** `str(Level)` (`Spellbook.py:637–662`, `bg2/CharGen6.py:49,89`)             | **match**                                                         |
| memorizable slots, wizard tables               | same rule                                                                                                   | **MISMATCH for the bard** (MECH-1)                                |

### 1.1 HP above max before the first tick: not a bug

Right after creation, base HP for a level ≥ 10 character is `con bonus × level` above the
modified max (for example, a ranger at level 13 shows 115 against 111). `InitStatsOnLoad` adds
`GetHpAdjustment(GetXPLevel)` uncapped (`Actor.cpp:6199–6201`; the port has the same code at
`Actor.js` initStatsOnLoad). The `maxLevelForHpRoll` cap applies only to the modified max
(`Actor.cpp:2940–2990`). Upstream then clamps on the next refresh at a new game time, through
the delayed `checkHP` hack (`Actor.cpp:2824–2833` → `pcf_hitpoint`). A probe that ticks a party
in AR0604 (`grb-tmp/probe-hp-tick.mjs`) shows 115/111 → 111/111 by tick 5 for every class.
Same as upstream.

### MECH-1: bards get one extra spell slot at most levels (P2)

- **Port:** `core/CharGen.js` `setupSpellSlots`, wizard branch: `tm.queryFieldSigned(level - 1, i)`
  reads by **row index**.
- **Oracle:** chargen writes the slots through `Spellbook.SetupSpellLevels`
  (`bg2/CharGen6.py:49`). It reads `Table.GetValue(str(Level), str(i+1))` by row **label**
  (`Spellbook.py:648`). Level-up does the same through `GetNewSpells`/`SaveNewSpells`
  (`LevelUp.py:603–682`, label reads at `:638–639`).
- **Data:** `MXSPLBRD.2DA` has no row `1`: its first row is labelled `2`, because bards get
  spells from level 2. A row-index read therefore takes the next level's row. A level-1 bard got
  one first-level slot (upstream: 0). Further counts: level 2 → 2 (1), level 5 → 2 second-level
  slots (1), level 9 → 1 fourth-level slot (0), level 13 → 3 (2), level 20 → 5 (4).
  `MXSPLWIZ` starts at row `1`, which is why mages never showed the bug.
- **Why it slipped:** `setupSpellSlots` copied the slot block of `ReactivateBaseClass`
  (`LevelUp.py:565–591`). That block really does read the wizard table by index (`:572`), and a
  bard can never reach it because bards cannot dual-class. The facade then reused that block as
  the law for **chargen** (`finishChargen`) and the **level-up commit**, whose upstream
  functions both read by label. `reactivateBaseClass` (`core/LevelUp.js`) keeps its own
  faithful index-addressed copy.
- **Fix:** make the wizard branch read `String(level)`/`String(i + 1)` over the table's own
  column count. Re-cite the function to the chargen and level-up laws. Pin it with a retail
  BG2:EE check of bard levels 1, 2, 5, 9, 13 and 20, and with a synthetic table that has no
  row `1`.

## 2. Live invariants over areas (BG2:EE)

`scripts/soak-area.mjs` gained `INVARIANTS=1`. After every tick it checks each actor on the map
for:

- integer base and modified stats;
- a finite, in-bounds position;
- `HP ≤ modified max` once the first ten ticks have passed (§1.1);
- `NUMBEROFATTACKS` between 0 and 10.

Results:

- AR0604, AR0300 and AR0602 at 120 ticks with FIGHT: **no breach**.
- The 60-area run (seed 2299, MOVE + FIGHT, 300 ticks) is recorded in §4.

## 3. Content soaks on BG:EE and IWD:EE (first runs)

`soak-spells`/`soak-items`/`soak-dialogs` gained `AREA=` and `FOE=`, because the hard-coded
`MEPFIR01` foe is BG2-only. On BG:EE that crashed the probe with a null `setPos`. A missing foe
now throws, naming the creature and the game.

| Game   | Soak                               | Result                                                                                                                                                   |
| ------ | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BG:EE  | spells 1207/1207 (AR2600, GNOLL)   | clean. Accepted lines only: `Dialogue([PC])` in IMOEN.BCS, and `cddetect` (`Could not load spell`, data)                                                 |
| BG:EE  | items 1530/1530                    | clean. Only the FIST slot line (below)                                                                                                                   |
| BG:EE  | stores 135                         | `Invalid resource reference` / `Nonexistent random item` for SoD items (SW1H7x, XBOW09, …): they live in `dlc/sod-dlc.zip`, which is not mounted (BGE-1) |
| IWD:EE | spells 1226/1226 (AR1000, ORC2004) | clean. `#bonecir` is absent from the data, and the MGO2SDE BAM table line is already accepted                                                            |
| IWD:EE | items 1857/1857                    | clean. Only the FIST slot line                                                                                                                           |
| IWD:EE | stores 99                          | **0 issues** (253 bought, 238 sold)                                                                                                                      |
| IWD:EE | dialogs 212/212                    | clean. CDVEX `[PC]` target lines are accepted                                                                                                            |

**FIST slot line** (`Unknown slot effect type set: 2`): the item soak moves the `FIST` item in
and out of the fist slot. `KillSlot` has no `SLOT_EFFECT_FIST` case upstream either, and logs
FATAL from `default:` (`Inventory.cpp:468–470`). This is a probe artifact; no game script
empties the fist slot.

## 4. Area batch 8 and the invariant sweep (BG2:EE)

- **Batch 8** (seed 2298): 40 previously unsoaked areas — AR1303, OH7300, AR0012, OH8000,
  OH6010, AR6101, AR0021, AR2014, AR0805, AR0415, AR6103, AR0084, AR0518, AR2500, AR3019,
  AR0202, AR1003, AR0413, AR5507, AR1800, AR0507, AR0020, AR1400, AR2015, AR2018, AR0901,
  AR0812, AR2805, AR0407, AR6107, AR5506, AR0527, AR2208, AR5010, AR0402, AR5503, AR1204,
  AR0401, AR0322, AR0015. MOVE + FIGHT, 300 ticks. **No throws**; peak 549 MiB. Every line was
  already classified in `known-issues.md`:
  - `SetCutSceneBreakable` is an upstream stub.
  - The empty-name random item comes from a CRE with an all-zero resref.
  - The headless `OpenDialogButton` line.
- **Invariant sweep** (seed 2299): 60 names drawn from this audit's earlier batches, with
  INVARIANTS + MOVE + FIGHT at 300 ticks. 13 of the names are BG:EE/IWD:EE areas that BG2:EE
  doesn't have (`area resource not found`), which leaves 47 real areas. **0 invariant
  breaches, 0 throws, 0 STUCK**; peak 1.13 GiB. The remaining lines are all accepted:
  - `Dialogue([PC])` target lines;
  - `SPWI506 not known or memorized` (`Scriptable.cpp:1270/1307`);
  - the MGO4ca animation factory;
  - the headless `DeathWindowEnd` line.

## 5. Outcome

One port bug, MECH-1 (bard spell slots), fixed in r2298 and pinned by
`test/r2298-bard-spell-slots.test.js`. Covered and clean:

- THAC0, saves, lore and HP for all 21 BG2:EE classes;
- priest, druid, paladin and ranger slot tables;
- live stat, position, HP and APR invariants on 47 areas;
- BG:EE and IWD:EE spell, item, store and dialog soaks.
