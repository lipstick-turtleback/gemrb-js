# Round 13 audit — records and level-up, the spellbook, and world-map travel

Three read-only sweeps against the oracle (`_refs_/gemrb-master/gemrb`, GemRB master — behavior wins,
rule 11), run 2026-12-16. Probe scripts and the per-audit reports stay in
`grb-tmp/round13/{records,spellbook,travel}/` (rule 16); this page is the consolidated record and was
written **before** any fix (rule 20).

Totals: **378 assertions, 368 matched, 10 mismatches** — 8 findings (2 P2, 2 P3, 4 P4), plus three
wiring measurements. Each id family was checked free before use (`grep -c <family> docs/engine/found-issues*.md` → 0).

## 1. World-map travel (`WMT-`)

Oracle read: `core/WorldMap.cpp` (whole file), `WorldMap.h:79`, `core/GUI/WorldMapControl.cpp:25–80,200–240`,
`GUIScripts/GUIMA.py`, `Game::GetMap`/`Map::ChangeMap` (the travel chain), `GUIScript.cpp`'s `WorldMap` bindings.
Port read: `core/WorldMap.js`, `core/GUI/WorldMapControl.js`, `GUIScripts/GUIMA.js`, `boot.js`'s travel and
world-map bags. 83 assertions, 4 mismatches.

| id        | pri | port location                                                                      | oracle cite                                                                                                  | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | state     |
| --------- | --- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| **WMT-1** | P2  | `core/WorldMap.js:472` (`ae.IconSeq = -1`), guard at `:92` (`=== 0xffffffff`)      | `WorldMap.cpp:431` (`ae.IconSeq = -1` into an `ieDword`), `:44` (`IconSeq == (ieDword) -1`), `WorldMap.h:79` | The ambush entry stores the JS number `-1` where upstream stores the **bit pattern** `0xFFFFFFFF` into an `ieDword`, and the guard tests the pattern — so the entry passes it, `getMapIcon` indexes `cycles[-1]` and `AnimationFactory.getCycleSize` (which does not narrow to `index_t`) throws. After the first random encounter **every** draw (`WorldMapControl.js:69`) and hover (`:216`) of the world map throws, `OnMouseOver` never sets `Area`, and the only caller of `clearEncounterArea` is the click path — map travel is dead for the session. | confirmed |
| WMT-2     | P4  | `core/GUI/WorldMapControl.js:96` (`getGameData?.() ?? gameData`)                   | `WorldMapControl.cpp:35` (the alias lookup)                                                                  | Neither key exists on the bag the engine's own dispatch builds (`boot.js:6457–7034`, `guiScriptSvc()`), only on the host bag, so the alias mechanism the archived `V12-15` fix relies on is still unsupplied and a false `ERROR "no GameData for the area alias of …"` is logged on every world-map open. Latent: 0 of 4 installs ship `WMAPLAY.2DA`.                                                                                                                                                                                                        | confirmed |
| WMT-3     | P4  | `core/WorldMap.js:573–589` (`updateReachableAreas`), wiring at `boot.js:8103–8110` | `WorldMap.cpp:520–541`                                                                                       | `updateReachableAreas` needs `getGlobal`, but `readCampaignWorldMap` supplies five services and not that one, so the `() => 0` default answers every `worlde.2da` row and no reveal ever applies. Latent: 0 of 4 installs ship `WORLDE.2DA`.                                                                                                                                                                                                                                                                                                                 | confirmed |

Clean, with counts: distances/encounter distances 10, `GetEncounterProbability` 12, `Set/ClearEncounterArea`
14 (beyond the sentinel), the icon frame law 2/3, the travel dict over a real two-hop chain 13,
`Game::RandomEncounter` 6, `GUIMACommon.MoveToNewArea` 9, picker/hit-test/tooltip/scroll 6, `WorldMapArray` 2.

## 2. Records and level-up (`LUREC-`)

Oracle read: `GUIScripts/GUIREC.py`, the `LU*.py` chapter (`LUCommon.py`, `LUProfsSelection.py`,
`LUSkillsSelection.py`, `LUHLASelection.py`, `LevelUp.py`), `core/Actor.cpp`'s save/level/HP helpers,
`GUIScript.cpp:655–671` (`Table.GetValue`), `core/globals.h:158–215`. Port read: `GUIScripts/GUIREC.js`,
`GUIScripts/LU*.js`, `core/Scriptable/Actor.js`, `core/CharGen.js`. 146 assertions, 2 mismatches.

| id          | pri | port location                                                   | oracle cite                                                                                                              | finding                                                                                                                                                                                                                                                                                                                                                                           | state     |
| ----------- | --- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| **LUREC-1** | P3  | `GUIScripts/LUCommon.js:232` (`pc.getBase(IE_SAVEVSDEATH + i)`) | `GUIScripts/LUCommon.py:217–221` rebinds `i` in `for i in range(len(Levels))`, then `for i in range(5)` rebinds it again | The port seeds the save row from the **leaked** loop variable (`i = numClasses - 1`, set explicitly at `:213`), where upstream's save loop rebinds `i` to the row — so a multiclass character's first saving throw is seeded from the wrong stat (probe: writes 10 where C++ writes 8 on a fighter/mage), and a better roll is compared against a different base. Rows 1–4 agree. | confirmed |
| LUREC-2     | P4  | `GUIScripts/GUIREC.js:704` (`Number.parseInt(…, 10)`)           | `GUIScript.cpp:655–671` + `globals.h:187–192` (`valid_signednumber`, strtol **base 0**)                                  | The weapon-proficiency table's stat id is read decimal-only, so a hex cell (`0x59`) becomes stat 0 = `IE_HITPOINTS` and the weapon row prints HP-based stars where GemRB prints 3. Inert on the shipped decimal tables.                                                                                                                                                           | confirmed |

Clean, with counts: `getNextLevelExp`/`getNextLevelFromExp` 10, `CharGen.hpTableGain` 11, `setupThaco`/`setupLore`/`setupHP` 6,
`GUIREC.getStatOverview` 11/12, GUIREC extras 8, `GUIRECCommon.typeSetStats` 9, the in-scope `IE_*` table vs
`includes/ie_stats.h` 64, quick slots 9, `Actor.luckyRoll` 8, `Actor.addExperience` 5.

## 3. The spellbook (`SPBK-`)

Oracle read: `GUIScripts/GUIMG.py` (whole file), `GUIScripts/iwd2/GUISPL.py`, `core/Spell.h/.cpp`'s
memorisation, `GUIScript.cpp:8365–8380,8613–8635` (`GetSpell`, `RemoveSpell`), `GUIScripts/Spellbook.py:140–145`.
Port read: `GUIScripts/GUIMG.js`, `GUIScripts/iwd2/GUISPL.js`, `GUIScripts/Spellbook.js`. 149 assertions, 3 mismatches.

| id         | pri | port location                                                     | oracle cite                                                                                                                                                     | finding                                                                                                                                                                                                                                                                                                                                                                                                                  | state                                          |
| ---------- | --- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| **SPBK-1** | P3  | `GUIScripts/GUIMG.js:316–318` (`CurrentIndex: knownSpells[i][1]`) | `GUIMG.py:203–218` (sort by name, then `spell['CurrentIndex'] = i`), `GUIScript.cpp:8613–8635` (`RemoveSpell(globalID, type, level, **Index**)` — a book index) | Upstream stores the **display** position and hands it to `RemoveSpell`, whose `Index` indexes the book (`spellbook.GetKnownSpell(type, level, index)`); on BG2/BGEE the list is sorted by name, so Erase deletes a different spell than the one clicked. The port stores the **book** index — the correct behaviour — but the correction lives only in a code comment: no `decisions.md` entry, no ledger row (rule 25). | confirmed; **deviation to record, not revert** |
| SPBK-2     | P4  | `GUIScripts/Spellbook.js:713,:730`                                | `Spellbook.py:140–145`; `GUIScript.cpp:8380`                                                                                                                    | `GetMemorizedSpells` lowercases the resref where upstream keeps the CRE's own bytes, which flips the `contingx` exclusion compare in `BuildSpellList`. Latent on content that breaks the lowercase convention.                                                                                                                                                                                                           | confirmed                                      |
| SPBK-3     | P4  | `GUIScripts/iwd2/GUISPL.js:602` (and `:13`)                       | `iwd2/GUISPL.py:37,370`                                                                                                                                         | The comment claims the animation button "never carries" a Value; upstream binds `Memorized = i` on controls 6–29 and its fallback is well defined, so the port's refusal is dead code behind a false law. Behaviour equivalent today.                                                                                                                                                                                    | confirmed (comment)                            |

Clean: 146 of 149 assertions across the known-spell list, memorisation, the erase window's `expected`
re-validation (unreachable while modal), and the level/header helpers.

## 4. Oracle names the briefs guessed wrong

`GUIScripts/GUIWMAP.py` and `GUIWMAP.js` (GUIWMAP is a **winpack**; the script is `GUIMA.py`),
`core/Triggers.cpp` (it is `core/GameScript/Triggers.cpp`; the port's `Triggers.js` is a redirect stub),
`Game::ChangeMap` (real: `Game::GetMap(area, change)` and `GameControl::ChangeMap(pc, forced)`;
`Map::ChangeMap(bool)` is the tileset swap), `Game.changeMap`/`Game.moveToArea`,
`GSUtils.cpp GetLuckyBonus` (real: `Actor::LuckyRoll`, `Actor.cpp:10866–10920`), `LUAbilities.py`,
`LULevelUp.py` (real: `LevelUp.py`), `bg1/GUIREC.py`, `GUISPWI*.py`, `Spell::AddCasts`, `AddMemorizedSpell`.
