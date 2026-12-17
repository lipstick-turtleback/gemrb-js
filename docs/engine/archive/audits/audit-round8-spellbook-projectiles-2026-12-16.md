# Round 8 audit — projectiles and the spell picker (2026-12-16, r2095)

Two read-only audits run in parallel against the GemRB oracle
(`_refs_/gemrb-master/gemrb`, behavior wins), each with its own probes. No tracked file was
edited while they ran; the fixes below landed afterwards, with the pins that are named.

- **Projectiles**: `core/Projectile.cpp` (2257 L) / `.h` (458 L), `ProjectileServer`,
  `ProjectileMgr`, `PROImporter`, `Light`, and the `Map` slice — travel, arrival, AoE, hit
  resolution, what the player sees.
- **Spellbook and the spell picker**: `core/Spellbook.cpp` / `.h`, `Actor::LearnSpell`,
  the scribing helpers, and `GUIScripts/LUSpellSelection.py` ↔ `LUSpellSelection.js`.

Method: mechanical member counts first (63/63 non-ctor `Projectile::` members have a
same-named port method), then a function-by-function read of both sides, then probes —
`core/Spellbook.js` driven by synthetic data (44 assertions, 0 mismatched), the real
`GUICG.chu` booted read-only on BG2:EE with window 7 instantiated (13 ids resolved), 900
`.pro` records decoded over four installs (0 parse failures), and a fake `AreaMap` for the
update loop. Existing pins re-ran green (24/24 on the spell side), so **none** of the
findings below is caught by the suite as it stood.

## Findings

| id     | pri | port                                                 | oracle                            | finding                                                                                                                                                                                                                                                                                                                                                                                                                     | disposition                                                                                                                                                 |
| ------ | --- | ---------------------------------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PROJ-1 | P3  | `core/Map.js` `updateProjectiles`                    | `Map.cpp:1610–1621`, `:2480`      | The walk used a numeric index over the array its own `Update()` inserts into. The oracle's `std::list` iterator is bound to the node: children sorted ahead stay unvisited, ones behind are reached, and `erase(it)` removes that projectile. Proven with the real `AreaMap`: an expiring spawner that inserts an equal-height child had the **child** deleted and the spawner kept; a surviving spawner was updated twice. | **fixed** — re-anchor on the object after every update; pinned by `r2095-projectiles.test.js` (3 cases)                                                     |
| PROJ-2 | P3  | `plugins/FXOpcodes/handlers.js` `fxRemoveProjectile` | `FXOpcodes.cpp:7472–7485`         | `HandleProjectile`'s `piter` is never advanced, so every pass re-reads `projectiles.front()`; only the head can be cleaned. The port cleaned every match — an undocumented deviation.                                                                                                                                                                                                                                       | **fixed** as a ported quirk (rule 11) with the cite; pinned by `r2095-projectiles.test.js`                                                                  |
| PROJ-3 | P4  | `core/Projectile.js` `createLight`                   | `Light.h:12` (`uint8_t`)          | Missing narrowing on `LightZ`.                                                                                                                                                                                                                                                                                                                                                                                              | **disproven live**: 900 `.pro` over four installs, `lightZ > 255` count 0 (max 255)                                                                         |
| PROJ-4 | P4  | `core/Projectile.js` `spawnFragments`                | `Projectile.cpp:1425–1436`        | Rule-21 unbounded grid step.                                                                                                                                                                                                                                                                                                                                                                                                | **disproven live**: 0 zero/negative `tileCoord` in 900 records; all 73 `APF_TILED` rows carry `fragProjIdx = 0`, so the grid is unreachable in shipped data |
| PROJ-5 | P4  | `core/Projectile.js` `inCone`                        | `Projectile.cpp:636–651`          | `float_t` vs double `atan2` at the ±180° boundary.                                                                                                                                                                                                                                                                                                                                                                          | **suspected, left open**: 4 of 2 561 600 integer offsets truncate 1° differently; no shipped data reaches it                                                |
| SPB-1  | P3  | `LUSpellSelection.js` `showPage`                     | `LUSpellSelection.py:228`, `:686` | Scroll threshold used the drawn count (25/30) instead of `ButtonCount` 24 + `ExtraSpellButtons()`: a 25-spell chargen page never scrolled, its 25th spell unreachable.                                                                                                                                                                                                                                                      | **fixed r2096** — pinned by `r2096-spellbook-chargen.test.js`                                                                                               |
| SPB-2  | P3  | same, `showSpells` / `startMemorization`             | `:343–349`, `:412`                | Every refetched entry got a click handler, so a never-learned spell spent the memorisation point and memorised nothing.                                                                                                                                                                                                                                                                                                     | **fixed r2096** — pinned by `r2096-spellbook-chargen.test.js`                                                                                               |
| SPB-3  | P4  | same, hint text                                      | `:373` vs `:473`                  | The memorisation page showed the learn page's hint (`17250`); `17253` is absent from the port.                                                                                                                                                                                                                                                                                                                              | **fixed r2096** — pinned by `r2096-spellbook-chargen.test.js`                                                                                               |
| SPB-4  | P3  | same, scrollbar id                                   | `:45`, `:136`, `:226–227`         | A BG2:EE chargen read control 40 (a real authored ScrollBar, `[0,279]`) where upstream reads 1000, finds nothing and returns.                                                                                                                                                                                                                                                                                               | **fixed r2096** — pinned by `r2096-spellbook-chargen.test.js`                                                                                               |
| SPB-5  | P3  | same, cancel button                                  | `:116–121`                        | `ee ? 42` was an invention presented as upstream's; 42 is a real button that wiped every known spell and jumped to `CharGen6`.                                                                                                                                                                                                                                                                                              | **fixed r2096** — pinned by `r2096-spellbook-chargen.test.js`                                                                                               |

## Why the five spell-picker rows waited a round

They landed in r2096, in one pass, the moment their scene existed. Rule 8 wants the pin in the
same commit and the suite had no headless scene for `openSpellsWindow(…, { chargen: true })`:
the chargen limb resolves `getWindow(0, "GUICG")` through the `ScriptEngine` group registry
and then runs `positionCharGenWin`, so a fake window must also carry `Frame()`, a
`WindowScriptingRef` and a unique group+id. Three attempts during r2095 got as far as
instantiating real controls and registering the alias, but the scene still returned `null` from
`openSpellsWindow`; the candidate fixes were reverted rather than committed unpinned. r2096 built
the scene and landed all five: the window needs `frame` + `setFrameOrigin` (not `Frame()`), a
`WindowScriptingRef` registered through `ScriptEngine.registerScriptingRef`, and a fake
`getFactoryResource` whose frames carry `Frame.w` for `ScrollBar`'s own `Init`.

## Disproven, with the reading that settled it

- `setMemorizableSpellsCount`'s "doubles instead of adds" (`Spellbook.cpp:721–728` really does
  both: `Value = SlotCountWithBonus` then `SlotCountWithBonus += Value`).
- `DepleteLevel` zeroing every copy of the other resrefs (`:900` guards with `last != cms->SpellRef`).
- `CountSpells(resref, type, 0)` counting every copy (`:207` is `if (flag || spell->Flags)`).
- `addSpellInfo`'s required-level walk (`:1046` declares a **local** `level = 0` and never
  assigns it, so the port's literal `0` is faithful).
- `findSpellInfoByName(…, 0)` returning the priest page's index (book 0 is walked first, so
  `"SPPR101"` answers 1 — the port is right).
- `mark()`'s `ButtonState.UNPRESSED` vs `IE_GUI_BUTTON_ENABLED` (`GUIDefines.py:115–116` gives
  both `0`).
- `BUTTON_COUNT = 25` adding a 25th button in chargen (only the _threshold_ was wrong; the
  buttons are drawn 24-wide, matching `:27`/`:113`).

## Clean, with counts

- **Projectiles**: 63/63 members mapped; travel/arrival/AoE/hit chains read line by line (588 +
  238 + 113 oracle lines); presentation (14 functions, orientation tables, light blit order)
  verbatim apart from the documented LINEBLEND-1; `.pro` decode: 60 scalar/ref reads, 900
  records, 0 mismatches; rule-21 retentions each bounded or parity-explained
  (`children`/`childLocations` ≤ `childCount`, `lineTargets` ≤ actor count, `projectiles`
  drained by the update loop).
- **Spellbook**: 44 probe assertions over 10 function groups (slot arithmetic and ieWord wrap,
  memorize cap/sorcerer/innate, `bonusSpells`/`clearBonus`, `depleteSpell`/`depleteLevel`,
  `findUnchargedSpell`, the three count overloads, spellinfo indices, `learnSpell`,
  `countSpells`), 0 mismatches; `Actor::LearnSpell` and the two scribing helpers read line by
  line; both bonus-slot opcodes and every `AddBonusSpells`/`ClearBonus` cadence match.
