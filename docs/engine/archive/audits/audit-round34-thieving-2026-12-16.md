# Round 34c — thieving skills other than stealth

**Date:** 2026-12-16 · **Lane:** read-only audit against the oracle
([`_refs_/gemrb-master/gemrb`](../../../../README.md), rule 11), real data
`_blobs_/Baldur's Gate II Enhanced Edition/`. Probe artefacts: `grb-tmp/round34/thieving/`
(gitignored, rule 16) — `REPORT.md`, `oracle.mjs`, `realdata.mjs`, nine probes with their
`.out` captures.

Scope: `TryPickLock`, `TryBashLock`, `DetectTrap`, `TryDisarm`, the `PickPockets` action, shop
theft (`GUISTORE.StealPressed` → `StoreSession.steal`), the Detect Illusion skill arm, the
`SKILLRAC`/`SKILLDEX`/`SLTSTEAL`/`PPBEHAVE`/`XPBONUS` tables, and the cursor/dispatch chain that
arms them. Stealth (hide-in-shadows) was audited earlier and is out of scope.

## Totals

| probe     | what it measures                                                              |     points |   matched | mismatched |
| --------- | ----------------------------------------------------------------------------- | ---------: | --------: | ---------: |
| p00       | resource inventory of the retail install                                      | — (census) |         — |          — |
| p01       | `TryPickLock` (open locks), 2ed + 3ed arms                                    |      3 241 |     3 240 |          1 |
| p02       | `DetectTrap` + `TryDisarm` (find/disarm traps)                                |      4 502 |     4 410 |         92 |
| p03       | `PickPockets` action (2ed + 3ed, gold, EA gate)                               |        787 |       778 |          9 |
| p04       | shop theft (`StoreSession.steal`, the GUISTORE path)                          |        106 |        90 |         16 |
| p05       | Detect Illusion's skill arm + `GetSkill`/`GetSkillBonus` (real 2DAs)          |         84 |        84 |          0 |
| p07       | the UI that arms it: cursors, `TryToPick`/`TryToDisarm`, PickLock/RemoveTraps |         70 |        70 |          0 |
| p06       | authored lock/trap difficulties + the 2DA tables                              | — (census) |         — |          — |
| p08       | game-feature flags, `PPBEHAVE`, `SLTSTEAL`, STO steal chances                 | — (census) |         — |          — |
| **total** |                                                                               |  **8 790** | **8 672** |    **118** |

All 118 mismatches are the three findings below (25 → THF34-1, 92 → THF34-2, 1 → THF34-3).
Each is a missing C++ **conversion at a ported boundary** — an `int`/`ieWord` parameter or
`GetPlayerStat`'s `int64_t → int32_t` narrowing (rule 26's "the cast is written where C++
writes it").

## Findings

| id          | sev | port location                                                                                                                         | oracle cite                                                                | finding                                                                                                                                                                                                                                                                                                                                                                                                           | status      |
| ----------- | --- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| **THF34-1** | P2  | `boot.js:8908` (`pickpocket` seam; was `getCreatureStat(pc, IE.IE_PICKPOCKET, true, hf)`), consumed at `core/StoreSession.js:574,576` | `GUIScripts/GUISTORE.py:1591`; `plugins/GUIScript/GUIScript.cpp:6133–6136` | Shop theft compared the **raw ieDword** pickpocket stat. `StealPressed` calls `GemRB.GetPlayerStat`, which reports anything above `0x8000'0000` as its signed form before the comparison; the port's seam called `GetCreatureStat` and skipped that cast. A pickpocket stat that wraps negative (a `0x5C` "Pick Pockets Modifier" of −12 on skill 5 ⇒ `0xFFFFFFF9`) **stole in the port and is caught upstream**. | fixed r2127 |
| **THF34-2** | P3  | `core/Scriptable/Highlightable.js:168–171` (`detectTrap`)                                                                             | `core/Scriptable/Highlightable.h:50`, `Highlightable.cpp:215,220,231–232`  | `DetectTrap(int skill, …)`'s parameter is not narrowed, so a stored `ieDword` whose int form is negative let the port's `skill >= 100` cap **fire** — detecting every trap up to difficulty 100 and taking a different 2ed arithmetic path (`-1/2` vs `50+50`). Latent in the live engine: both callers pre-sign (`FXOpcodes/handlers.js:5154`, `GUI/GameControl.js:1471` passes the literal `256`).              | fixed r2127 |
| **THF34-3** | P4  | `core/Scriptable/Highlightable.js:219,261` (`tryBashLock`, `tryPickLock`)                                                             | `Highlightable.h:56–57`, `Highlightable.cpp:134,171`                       | The lock difficulty was compared untruncated, but both signatures take `ieWord lockDifficulty`, so C++ truncates at the call: `0x10064` is difficulty 100 (refused by the `== 100` arm) and `0x10000` is **0, a free pick**. Unreachable in retail content (max door 150, container 101 across 1 095 doors / 1 677 containers) — fixed as a parameter-type law, not as a live bug.                                | fixed r2127 |

### Verified clean (measured, not spot-checked)

- **`TryPickLock`** — the `lockDifficulty == 100` instant fail, the authored-failure-strref
  branch, `stat < lockDifficulty` (success on equality), the 3ed `stat *= 7` and trained-skill-zero
  arms, the `Container`/`Door` locked-state wrappers, and the success order
  (`ResetTargetMode` → LockpickDone → `DS_PICKLOCK` → `trigger_unlocked`). 3 240/3 241.
- **`DetectTrap`** — the strict `>` against `TrapDetectionDiff`, the `>= 100 && != 256` cap
  (100 can never beat 100; 256 always does), the 3ed `skill * 7` against the **full** (not `/5`)
  difficulty, the `CanDetectTrap`/`TrapDetected`/`Scripts[0]` bails, and `trunc` (not `floor`)
  division — verified by comparing the argument tuple the port asks for with the oracle's
  `Roll(1, skill/2, 0)` over `skill ∈ {0…5,10,25,49,50,51,99,100,101,…,256,−1,…,−101}`.
- **`TryDisarm`** — `skill/2 + Roll(1, skill/2, 0) > TrapRemovalDiff`, difficulty 0 still
  un-disarmable at skill 0/1, the 3ed `trapDC = TrapRemovalDiff/7 + 10` with its `skill == 0 → 100`
  arm, and the failure order (`trigger_disarmfailed` → `DisarmFail` → `TriggerTrap`).
  4 410/4 502. `Container::CanDetectTrap` (`Trapped && diff != 0`) and `Door::CanDetectTrap`
  (`Trapped && DOOR_DETECTABLE`) match; 15 trapped doors are flagged undetectable in the data.
- **`PickPockets`** — the 2ed algebra `own − tgt + LuckyRoll(1,100,0) < checkDC` with both stats
  signed, the `tgt != 255` sentinel, `LR_CRITICAL`, the `EA > EA_EVILCUTOFF` abort before any roll,
  the 3ed arm (`10 + skill` vs `roll + level + wis`, forced fail on a zero trained skill), the gold
  quirk (`ret == NoItem` after an item steal → gold also rolls; `money = % gold + 1`), the goldless
  early return, the full-pack drop-and-continue and the failure split. 778/787 (the 9 = THF34-1's
  formula computed by hand).
- **Detect Illusion's skill side** (`fx_find_traps` param 1) — `diSkill < check` with both
  `ieDword`, so equality detects; `GetStat(IE_DETECTILLUSIONS)` already carries `GetSkillBonus(6)`;
  `check = LuckyRoll(1,100,0,LR_NEGATIVE)`; the `SEX_ILLUSION` destroy arm. 84/84 including the
  `0x7fffffff`/`0x80000000`/`0xFFFFFF9C` boundaries.
- **The skill tables** — real `SKILLRAC` (7 rows) and `SKILLDEX` (25 rows) out of `chitin.key`,
  built as `boot.js:4628–4648` builds them: `GetSkillBonus(1..7)` per race/DEX, `GetSkill`'s
  untrained gate, DEX exemption, negative floor and int32 narrowing. 84/84.
- **The UI chain** — `Container::GetCursor`/`Door::GetCursor` Pick-mode values (trap → lock →
  stealth|gray, disabled → lastCursor, invisible door → gray) over 32 + 24 flag/trap combinations;
  `TryToPick`'s actor/door/container dispatch; `TryToDisarm`'s proximity-only rule; `PickLock` not
  picking an unlocked container; `RemoveTraps`' `Trapped && TrapDetected (&& CanDetectTrap)` gate
  plus the `SetDisarmingTrap` stamp. 70/70.
- **Wiring on the real install** — bg2ee reports `HAS_EE_EFFECTS`, `STEAL_IS_ATTACK`,
  `!RULES_3ED`, `!AUTOMAP_INI`; `PPBEHAVE` is `TURN_HOSTILE 1 / REPORT_FAILURE 1 /
BREAK_INVISIBILITY 1`, so the pickpocket failure arm on BG2:EE is `trigger_pickpocketfailed`
  (never `AttackedBy`); `SLTSTEAL` is 39 rows in slottype order, which is why the oracle's
  row-index query and the port's `queryFieldSigned(realSlot, 0)` agree; STO steal-failure chances
  span 0…128 (the `sto_v1.1 0x20` word the port reads).

### Disproven premises (no rows)

| premise from the brief                                         | verdict                                                                                                                                                                           | evidence |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| a `TryToPickPocket` / `TryToOpenLock` / `GetThiefSkill` family | **Does not exist.** The pickpocket path is the `PickPockets` action (`Actions.cpp`); locks are `Highlightable::TryPickLock`/`TryBashLock`; skills are `GetSkill`/`GetSkillBonus`. | greps    |
| a `traps.2da` / `trap.ids`                                     | **Neither ships** (p00 lists the nine thieving resources) and the oracle has no reader — a sprung trap is pure BCS (`TriggerTrap` + the trap's script).                           | p00      |
| a `GUIPICK.py`                                                 | **Does not exist** in `GUIScripts/`; the pick/trap flow lives in `GUICommonWindows.py` + `GameControl`.                                                                           | ls/grep  |

### Not measured (stated, not claimed)

- `Actor.refreshPCStats`'s thieving block as an integration (needs a live `Game`); the seven
  `GetSkillBonus(n)` call sites and the `!third` gate were read, and `getSkillBonus` itself was
  measured numerically.
- The GUISTORE steal **window** itself (CHU): only the transaction below it was driven.
- `ShareXP`/`GetXPBonus`'s level clamp (the real `XPBONUS.2DA` was censused, not exercised).
- The `DrawCursor` sprite chain — the page's recorded host gap stands: `GameControl` is not a
  `View` here and no host produces `TargetMode.Pick`.
- No C++ build, so the oracle side of every probe is a transcription (`oracle.mjs`, each function
  carrying its `File.cpp:NNNN`), not a live binary.
