# Round 34d — the level-up flow (rows, gates, proficiency budget, commit order)

**Date:** 2026-12-16 · **Lane:** read-only audit against the oracle
([`_refs_/gemrb-master/gemrb`](../../../../README.md), rule 11), real data
`_blobs_/Baldur's Gate II Enhanced Edition/`. Probe artefacts: `grb-tmp/round34/levelup/`
(gitignored, rule 16) — `REPORT.md`, `oracle.mjs`, seven probes and their capture files.

Scope: `LUCommon.CanLevelUp`/`GetNextLevelFromExp`, `LevelUp.py`'s numeric core and its
`Done` writes, `setupHP`/`hpclass`/`hpconbon`, the proficiency and thieving-skill budgets,
`getNewSpells`, and `ReactivateBaseClass`.

## Totals

| probe                                                                         |     points |    matched | mismatched | verdict       |
| ----------------------------------------------------------------------------- | ---------: | ---------: | ---------: | ------------- |
| `probe-hp` — `setupHP` on the shipped `hpclass`/`hpconbon`/`hpwar…`           |      5 079 |      5 079 |          0 | clean         |
| `probe-skills` — the thieving-skill budget (`SkillPointsLeft`)                |      1 027 |      1 027 |          0 | clean         |
| `probe-spells` — `getNewSpells` slot arrays and deltas                        |      4 576 |      4 576 |          0 | clean         |
| `probe-commit` — XP → committed level, max HP, current HP, the gate           |        561 |        561 |          0 | clean         |
| `probe-react-thaco` — `ReactivateBaseClass`'s THAC0 read                      |         21 |         17 |      **4** | **LVL34-1**   |
| `probe-profs-latent` — the profs operator/width and shipped-data reachability |         14 |         13 |      **1** | **LVL34-2/3** |
| **total**                                                                     | **11 278** | **11 273** |      **5** |               |

Seven findings: one measured behavioural difference (LVL34-1), one measured-but-unreachable
operator divergence (LVL34-2), one measured-but-unreachable width/guard divergence
(LVL34-3), one unported oracle law with a reachability argument (LVL34-4), and three
transcription divergences with no demonstrated effect (LVL34-5…7). Two hypotheses from the
brief were disproven by measurement (below).

## Findings

| id          | sev | port location                                                            | oracle cite                                            | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | disposition |
| ----------- | --- | ------------------------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| **LVL34-1** | P3  | `core/LevelUp.js` `reactivateBaseClass` (the THAC0 read)                 | `LevelUp.py:552`; `:131–132`, `:522`                   | `TmpThaco = ThacoTable.GetValue (Classes[1]-1, Level[1]-1, GTV_INT)` is a **row index**, and `Classes` holds `clastext.2da`'s `CLASSID` values (`:131–132`), so upstream reads `thac0.2da` row `oldClassId − 1` — whose row name is usually a _different_ class. The port read the row **by name**. At a level-9 read, 4 of the 21 shipped ids diverge: DRUID (oracle `FIGHTER_THIEF` 12, port 16), SORCERER (`MONK` 12 / 18), MONK (`SORCERER` 18 / 12), FIGHTER_MAGE (`DRUID` 16 / 12). Reachable on a shipped dual (a druid→fighter whose new class overtakes). | fixed r2128 |
| **LVL34-4** | P3  | `boot.js` `actorServices.canLevelUp`, `svc.canLevelUp`, `eng.canLevelUp` | `LUCommon.py:83–84`, `:105–113`, `:118–130`            | All three seams call `canLevelUp(actor, gameData, classTables)` with **no `opts`**, so three oracle arms are dead code: the GemRB-demo refusal (`isDemo`), the IWD2 `IE_CLASSLEVELSUM` arm (`isIWD2` + `ecl` + `nextLevelExp`), and the PST Nameless-One per-class-XP-pool arm (`isPST`). Consequence: on PST:EE the record page's Level-Up button is gated by the 2E multiclass rule against `IE_XP` instead of the active class's own pool, and on the GemRB demo it is enabled where upstream keeps it disabled.                                                | fixed r2128 |
| **LVL34-2** | P4  | `GUIScripts/LUProfsSelection.js` (the point budget)                      | `LUProfsSelection.py:198,212,218`                      | The award is `level2 // RATE − level1 // RATE` (Python **floor**); the page used `Math.trunc`. Measured `level1=-3, level2=0, RATE=2` → oracle **2**, port **1**; over the non-negative domain (121×121 pairs × 12 rates) they agree everywhere reachable. The defect is the **duplicated law**: `core/LevelUp.js` states the same expression with `Math.floor` (correct), so two homes disagree off the shipped range.                                                                                                                                            | fixed r2128 |
| **LVL34-3** | P4  | `core/LevelUp.js` (`rateOf`/`firstOf`), `LUProfsSelection.js`            | `LUProfsSelection.py:187,191`                          | The core copy rewrites a 0 `RATE` to 1 (`queryFieldUnsigned(...) \\                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | \\          | 1`) where the oracle divides by 0, and reads the cell unsigned where `GetValue(..., GTV_INT)`is signed; the page copy has the mirror-image`?? 4`. Measured: 21 rows, **0** zero/non-numeric `RATE`, **0** negative cells, **0** cells where the signed and unsigned reads differ. Unreachable with shipped data; fixed by one shared, signed reader with an explicit rule-12 refusal for a 0 rate. | fixed r2128 |
| **LVL34-5** | P4  | `core/LevelUp.js` `prepareLevelUpActor`                                  | `LevelUp.py:180–183`                                   | The oracle runs `SetupSavingThrows`, `SetupThaco`, `SetupLore`, then `SetupHP` **last** ("we set up these labels so late, so they can show the new HP"); the port ran `setupHP` first. The four write disjoint stats and `OldHP` reads `IE_MAXHITPOINTS` base, which none of the other three writes — no effect found; fixed as transcription.                                                                                                                                                                                                                     | fixed r2128 |
| **LVL34-6** | P4  | `core/LevelUp.js` `commit`                                               | `LevelUp.py:471–478`                                   | The commit wrote only the level stats of the classes `canLevelUp` reported; the oracle writes `IE_LEVEL`, `IE_LEVEL2` **and** `IE_LEVEL3` from the picker's `Level[]`, `0` for an absent class, with `IE_LEVEL`/`IE_LEVEL2` swapped on `DualSwap`. A stale non-zero `IE_LEVEL3` therefore survived the port. No shipped path produces one — fixed as transcription.                                                                                                                                                                                                | fixed r2128 |
| **LVL34-7** | P4  | `GUIScripts/LevelUp.js` `getLevelUpNews`                                 | `LevelUp.py:87–91,348,362,368–370,377,380,417,425–427` | The base/modified flag was decided by an actor-shape test (`pc.getBase ? 1 : 0`); the oracle passes `Base = 1` at every one of those reads. Equivalent for a real `Actor`, silently _modified_ for any duck-typed actor — which flips every printed delta. Fixed by passing `1`.                                                                                                                                                                                                                                                                                   | fixed r2128 |

### Disproven by measurement (no rows)

| hypothesis from the brief                                           | verdict                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "a fresh profile rolls level-up HP instead of granting the maximum" | **Not a defect.** `Difficulty Level = 3` is GemRB's own shipped default (`unhardcoded/shared/defaults.ini`), and `Maximum HP` is an IWD-only option (`GUIOPT.py:322`), so the oracle rolls on BG2 too; with `Maximum HP = 1` the port gained exactly the maximum. |
| "the `LATHANDER_X`/`OHTYR` kits get a d10"                          | **Both do, on purpose.** `hpclass`'s default cell is `HPWAR`, which both engines answer for those kit rows — the port reproduces the oracle quirk.                                                                                                                |

### Verified clean (measured, not spot-checked)

- **`setupHP`/`hpTableGain`** — every `clastext` CLASSID × 13 levels × 3 level-diffs × 5 CON
  values × both roll gates, every multiclass row, all 41 `kitlist` kits, the boundary arms
  (level 0, negative, level-diff > level, past the table, 999) and the whole `hpconbon`
  `MIN_ROLL` column: 5 079/5 079.
- **The thieving-skill budget** — every CLASSID, every kit, chargen/level-up/dual arms, the
  `LUSKILLS_MAX` cap and an over-250 skill: 1 027/1 027.
- **`getNewSpells`** — slot arrays and deltas over the shipped spell tables: 4 576/4 576.
- **The commit path** — XP → level, max HP, current HP and the gate: 561/561.

### Not measured (stated, not claimed)

- The record page's window behaviour (control states, the HLA button's flags, the modal
  shadow): the lane is headless, so those are read, not driven.
- The dual-class **reactivation itself**: LVL34-1's reachability is argued from the oracle
  path plus the shipped `thac0.2da`, not from a driven dual character.
- PST:EE/IWD2:EE: LVL34-4's consequence is argued from `grep` (no caller passes the opts) and
  from `namelessOneClass`'s existence; no such data ships in `_blobs_/`.
- The level-up news text (needs a real TLK + window); the BG-EE/IWD-EE strref-table
  difference another pass hinted at is **unproven**.
- No C++ build, so the oracle side is a transcription (`oracle.mjs`, each function carrying its
  `File.cpp:NNNN`), not a live binary.
