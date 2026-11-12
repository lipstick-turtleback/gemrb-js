# 1. Character creation and campaign start

[Gameplay index](index.md)

## Identity, race, class, and alignment

**GemRB.** The BG2 character creation overview sequences gender and portrait,
race, class and kit, alignment, abilities, skills, appearance, and name.
Import and biography are separate options. The class screen filters options
through `clsrcreq.2da` by race and records the class and kit before deriving
levels. Alignment uses the class or kit's permitted choices from
`ALIGNMNT.2DA`. The protagonist's alignment row in `repstart.2da`
supplies starting reputation
in tenths of a point. Imported characters take the early finalize path,
preserving most of their existing stats while still applying BG2's
reputation initialization. `GUIScripts/bg2/CharGenCommon.py:27–120`,
`GUIScripts/bg2/GUICG2.py:61–79,124–172`,
`GUIScripts/bg2/GUICG3.py:23–39,71–79`, `GUIScripts/BGCommon.py:11–27`,
`GUIScripts/bg2/CharGenEnd.py:18–48`.

**grb-js.** The web host generates a default human-shaped protagonist
instead of exposing the creation screens. It picks fighter, thief, or mage,
a human body, palette colors, and a name from a preset list. There is no
player-selected race, kit, alignment, or character-import workflow here.
Campaign save import is a separate feature. [Generator](../../../packages/sim/src/chargen.js)

## Ability scores and exceptional Strength

**GemRB.** Start with limits 3 and 18. Raise the lower and upper bounds from
the race requirement table where applicable and raise the lower bound from
the class or kit minimum. Add the racial modifier to both bounds and the
die total, apply the optional class modifier to the upper bound and die
total, and cap the allowed range to the engine's outer bounds. For each
of the six scores, roll `3d6 + modifier` until the value is legal. Reroll
the whole set while it totals under 75 and the allowed maxima can reach
75. If the class enables exceptional Strength, roll a separate d100.
The display uses it at Strength 18, with 100 displayed as `00`. The
player can redistribute points within the score limits. Tables are
`ABRACERQ`, `ABCLASRQ`, `ABRACEAD`, and optional `ABCLSMOD`.
`GUIScripts/GUICG4.py:26–67,82–144,155–173,239–280,315–340`.

**grb-js.** Six independent 3d6 rolls plus +2 to the prime ability
(fighter STR, thief DEX, mage INT). The generator caps DEX at 18 and
sets exceptional Strength to zero when it applies the roll. The
75-point floor, legal bounds by race and kit, and point redistribution
are absent. [Generator](../../../packages/sim/src/chargen.js)

## Starting XP, level, and derived stats

**GemRB.** The class row in `CLSKILLS.2DA` supplies `STARTXP` for normal
SoA and `STARTXP2` for ToB. Multiclass characters divide that pool across
their classes. For each class, the first higher threshold in the
`XPLEVEL` table determines its current level, with equality reaching
the next level. Starting level is therefore data-driven.
`GUIScripts/bg2/GUICG2.py:140–172`, `GUIScripts/LUCommon.py:250–260`.

| Starting value | GemRB calculation                                                                                                                                                                                                                                                                                                                                                                         | grb-js behavior                                                                                                                                                                                       |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HP             | `hpclass` selects the class table. Each eligible row supplies sides, rolls, and flat bonus. The maximum-HP branch uses `rolls × sides + bonus` before class division and rounding. Core difficulty or higher can roll when Maximum HP is off, subject to the Constitution minimum-roll rule. Current and max HP are initialized through the same setup. `GUIScripts/LUCommon.py:331–455`. | Single-class maximum-HP calculation. If its table is unavailable, fighter/thief/mage use 10/6/4 HP per level. This omits the chargen Constitution and rolled-HP branches.                             |
| THAC0          | `THAC0.2DA` gives the class and level value. Setup retains the lower eligible THAC0. `GUIScripts/LUCommon.py:262–295`.                                                                                                                                                                                                                                                                    | Read the single-class level column from the loaded row. Fallback starts at 20 and improves by 1 per fighter level, per two thief levels, or per three mage levels after level one, with a floor of 1. |
| Saves and lore | Each class supplies a save table, with level-indexed entries for the five categories. Setup selects the best class values and applies applicable racial Constitution and class adjustments. Lore progression reads the class row in `lore`. `GUIScripts/LUCommon.py:192–248,297–327`.                                                                                                     | Imported CREs supply saving throw bytes. The generated hero has no class/race save and lore initialization.                                                                                           |
| AC and APR     | The character starts with doubled APR 2, or one attack per round before bonuses. Equipment and Dexterity contribute to effective defense. `GUIScripts/bg2/CharGenEnd.py:34–45`, `core/Scriptable/Actor.cpp:2803–2807,7219–7300`.                                                                                                                                                          | Base AC 10 and doubled APR 2. [Effective defense and attack cadence](combat.md).                                                                                                                      |
| Gold           | `strtgold` gives `Roll(ROLLS, SIDES, MODIFIER) × MULTIPLIER`. A zero multiplier sends monk to the fighter row and sorcerer to the mage row. `GUIScripts/bg2/CharGenEnd.py:56–71`.                                                                                                                                                                                                         | Reads the table or falls back to the demo rows. Fighter `5d4 × 10`, thief `2d6 × 10`, mage `(1d4 + 1) × 10`.                                                                                          |

The default JS hero rolls level 3–5 independently and starts with zero
XP. For example, a generated level-4 fighter reads THAC0 17 from column
`4`, starts at 40/40 HP from the first four `HPWAR` rows, and receives
50–200 gp from `5d4 × 10`. The starting AC is 10 before Dexterity
and equipment, and doubled APR 2 means one base swing per round.
The campaign starts with reputation 10 in the sim.
[Level-up table tests](../../../packages/sim/test/levelup.test.js) ·
[Demo rows in the chargen tests](../../../packages/sim/test/chargen.test.js)

The demo's HP tables are `HPWAR` for fighters, `HPWIZ` for mages,
and `HPROG` for thieves. The loader follows the `HPCLASS.TABLE`
indirection first and retries the demo's `HPROG` alias if a thief
lookup for `HPROC` misses. The fallback dice and THAC0 progressions
only apply when the required table lookup fails. Test each lookup
independently so a plausible default cannot hide a missing table.
[Chargen table loader](../../../packages/sim/src/chargen.js)

## Skills, spells, and equipment

**GemRB.** The skills screen passes actual class levels into the chargen
allocator. The initial and per-level point budgets come from `thiefskl`,
with skill eligibility and initial skill values taken from the skill
tables. Weapon proficiency selection has its own starting budget and
per-proficiency limits. Arcane selection uses the class's `MAGESPELL`
table and casting-class level, with specialist rules influencing the
choices. Class and kit abilities are applied separately from ordinary
arcane spell selection. The ToB setup adds equipment using class or kit
columns in `25stweap`. `GUIScripts/bg2/GUICG6.py:26–75`,
`GUIScripts/LUSkillsSelection.py:199–319`,
`GUIScripts/LUProfsSelection.py:169–281,409–453`,
`GUIScripts/bg2/GUICG7.py:16–60`, `GUIScripts/GUICommon.py:137–207`,
`GUIScripts/bg2/CharGenEnd.py:112–140,149–211`.

**grb-js.** Thieves get a generated skill spread with a budget based on
`26 + 1d6 + 8 × (level − 1)`. Generated mages carry Magic Missile
(`SPWI112`) and add Web (`SPWI212`) at level 5. The browser uses that
separate spell list for the generated hero. The starting kit contains a
longsword, two potions, and an amulet, plus leather armor for fighters and
thieves and three `MISC01` items for thieves. These are demo-compatible
fallbacks. Class/kit skill allocation, weapon proficiency selection, and
a full memorization workflow remain open.
[Default hero implementation](../../../packages/sim/src/chargen.js)

## Starting area, position, and facing

**GemRB.** Joining with `JP_INITPOS` invokes `Game::InitActorPos`. The
play mode selects `NORMAL`, `TUTORIAL`, or `EXPANSION` in
`START.2DA`. Its `AREA` entry selects the row in `STARTARE.2DA`,
and column 0 gives the area resref. If `STARTARE` is unavailable,
GemRB uses the current area. The `XPOS`, `YPOS`, and `ROT` entries
select rows in `STARTPOS.2DA`, each read at column `party slot − 1`.
These are absolute map pixels and an orientation. The rotation is clamped
to the orientation enum. `core/Game.cpp:393–441`.

**grb-js.** A fresh campaign uses the `NORMAL` row. On the demo,
slot 1 starts in **AR0602 at (3741, 2801), facing 0** (south). The
browser reads the campaign NPC roster and control flags from
`BALDUR.GAM`; the opening cutscene and recruitment run from the original
resources. An area preview uses its first entrance or the map center
and adjusts blocked landings. Travel keeps the same live hero and uses
the exit's destination placement. Loading a save uses the saved area,
coordinates, and party. The normal-start test is independent of travel
and preview placement. [Placement law and vectors](../specs/area-placement.md) ·
[Resolver tests](../../../packages/sim/test/entrance.test.js) ·
[Opening route](../specs/feature-audit.md#integrated-dungeon-encounter)
