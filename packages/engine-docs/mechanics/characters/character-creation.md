# 1. Character creation and campaign start

[Gameplay index](../index.md) · [Executable tests](../../test/characters/character-creation.test.js) · [XP and derived stats](../../test/characters/character-creation.xp.test.js) · [Installed tables](../../test/characters/character-creation.install.test.js)

## Identity, race, class, and alignment

In the BG2 and BG2:EE race window, Back is two control IDs past the last
visible race button. The list is `racetext.2da` (`CommonTables.py:28`), not
`races`, and every EE install ships seven _described_ races plus undescribed
rows — a tiefling on all three and a vampire on BG2:EE and IWD:EE — whose
description cell is −1. The loop therefore stops at the first missing CHU
control, not at the table's end (`GUICG8.py:27–33`). The stock packs
have seven race buttons at controls 2–8 and Back at control 10
(`GUICG8.py:25–46`).

**Half-orcs (ORCRACE-1).** BG1:EE, BG2:EE and IWD:EE use `HALF_ORC` in
RACETEXT for race 7. The class and kit screens pass that name to CLSRCREQ
and KITTABLE (`bg2/GUICG2.py:67`, `bg2/GUICG10.py:35`, `bg2/GUICG22.py:114–120`).
The installed columns say `HALFORC`, as do the racial ability rows.
GemRB handles the spelling in `PaperDoll.py:50–51` for colours alone.
The three profiles extend that correction to CLSRCREQ, KITTABLE and RACETHAC
columns and ABRACERQ and ABRACEAD rows. The Table wrapper tries the original
key first, then one alias on a miss. Raw files, row order and displayed
names stay unchanged. IESDP's BGEE RACE.IDS and the corresponding 2DA pages
confirm the spelling. The [installed window tests](../../../../tests/integration/random-hero.test.js)
open the class, multiclass, kit and abilities screens in all three games.
Half-orcs get +1 Strength, +1 Constitution and −2 Intelligence.

**GemRB.** The BG2 character creation overview sequences gender and portrait,
race, class and kit, alignment, abilities, skills, appearance, and name.
Import and biography are separate options. The class screen filters options
through `clsrcreq.2da` by race and records the class and kit before deriving
levels. The kit screen asks the same table for the row of the kit, so only a dwarf
may be a dwarven defender (KITRACE-1; upstream asks for the shown name and never
finds a row, `GUICG22.py:114–120,155`). Alignment uses the class or kit's permitted choices from
`ALIGNMNT.2DA`. The protagonist's alignment row in `repstart.2da`
supplies starting reputation in whole points, which `SetReputation` stores as
tenths of a point (`value × 10`). Imported characters take the early finalize path,
preserving most of their existing stats while still applying BG2's
reputation initialization. `GUIScripts/bg2/CharGenCommon.py:27–120`,
`GUIScripts/bg2/GUICG2.py:61–78,124–172`,
`GUIScripts/bg2/GUICG3.py:23–39,71–79`, `GUIScripts/BGCommon.py:11–27`,
`GUIScripts/bg2/CharGenEnd.py:18–48`.

The last step runs the script action `EquipWeapon()` (`bg2/CharGenEnd.py:136`), so that a new hero holds the starting weapon. No action table of the
Enhanced Editions names it. Port deviation (rule 25; BGEE-EQUIP-1): it is number 499 of `gemact.ids` in BG1:EE, BG2:EE and IWD:EE
(`withEquipWeapon` in `data/unhardcoded/rows.js`). It takes effect when the game first runs, after the text of the chapter. BG1:EE has saved
itself by then, so there the first weapon button is pointed at the new weapon as soon as it is created (`SetupQuickItemSlot`); upstream leaves it on the fist.

The shared overview uses `GUICG:0`. Steps one through eight enable and
focus the corresponding choice button, and step nine enables Accept and
Biography. Step six opens `GUICG15` while retaining the overview underneath.
Back closes the overview before scheduling the preceding step.
`GUIScripts/bg2/CharGenCommon.py:27–120,236–276,307–345`.

Biography opens `GUICG:23` from the final review. It replaces control 3
with an editable NORMAL-font text area, prefilled from `BIO` or string 15882. Clear empties and refocuses the editor. Done updates `BIO`;
Escape and Cancel discard edits. Both paths return to final review.
Campaign finalization writes a custom biography to string 62016 and
uses the stock biography for an empty token. The stock numbers are **per install**,
because a strref is data: the oracle hardcodes one set (`GUIRECCommon.py:318`
biography 33347, `:345–349` Clear `IsBG2OrEE ? 34881 : 18622`, `:355` Revert 2240,
`bg2/CharGenEnd.py:104–110`), and BG1:EE's own `dialog.tlk` moved all three —
**33347 is the literal string `placeholder` there**, 34881 is empty, 2240 is a gate
guard's speech, while 24415 / 24412 / 24193 are the biography, `clear` and `revert`.
The port therefore answers the install's numbers (`isBGEE` → 24415/24412/24193;
everything else → the oracle's), a recorded rule-25 deviation proven by reading both
retail TLKs (CGR14-4, r2141; pin `r2141-round47-biography-strrefs.test.js`,
[audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round47-biography-strrefs-2026-12-16.md)). IWD2 is
the one game whose stock text is a table row (`bios.2da`, `GUIRECCommon.py:312–316`,
`revertBiographyRef`).
`GUIScripts/bg2/GUICG23.py:11–68`, `GUIScripts/bg2/CharGenEnd.py:100–147`.

The first-step Import button opens the `GUICG:24` source chooser. Import
from File lists character exports in `GUICG:20`. After selection, it
loads the export into the active party slot, records the actor's name and
portraits, and continues at step seven with `ImportedChar` set. The
character loader searches the profile before the installation and reads
the name and quick-slot fields alongside the embedded BG2 CRE. The
saved-game option opens GemRB's unpopulated list with Done disabled.
`GUIScripts/bg2/GUICG24.py:10–51`, `GUIScripts/bg2/ImportFile.py:13–65`,
`GUIScripts/bg2/ImportGame.py:12–55`, `core/GameData.cpp:60–105`,
`plugins/CREImporter/CREImporter.cpp:438–455,619–654,702–709,929–935`.

Accepting a character for a campaign writes the `gembak` export before
entering the game. BG2 exports wrap the existing CRE bytes in a
`CHR V2.0` header with the character name and quick slots. Export also
writes the biography text as a separate file.
`GUIScripts/bg2/CharGenEnd.py:112–147`, `plugins/GUIScript/GUIScript.cpp:4273–4282`,
`core/Interface.cpp:3778–3816`, `plugins/CREImporter/CREImporter.cpp:503–579,2630–2648`.

When `PlayMode` is unset, finalization opens the export-only `GUICG:21`
modal. The filename field starts focused. Picking a previous export
copies its filename, and either selection or editing enables Done.
Done saves the current party slot, while Escape cancels. Both queue the
start script stored in `NextScript`.
`GUIScripts/bg2/CharGenEnd.py:112–147`, `GUIScripts/ExportFile.py:16–80`.

The expansion event grants a fresh ToB protagonist the class or kit's
`25stweap` equipment. The item rows choose equipment slots, then inventory
space. Stack counts come from comma-separated cells. Items that conflict
with earlier equipment go to inventory. Imported or transitioning
characters receive an identified Amulet of Seldarine and, at or below the
minimum XP, the corresponding bag and XP adjustment. ToB switches the
master script and world map and updates party scripts and innate spells.
The SoA compatibility upgrade adds the areas and links from
`xnewarea` without switching campaigns.
`GUIScripts/bg2/CharGenEnd.py:149–229`, `GUIScripts/bg2/Game.py:49–183`,
`plugins/GUIScript/GUIScript.cpp:2643–2752,9732–9770`,
`core/Interface.cpp:778–781,857`.

**Port deviation (rule 25; STARTWEAP-1):** the third weapon of a class with two weapon slots (`numwslot`) goes to the
backpack. Upstream puts it in the third weapon slot, which the inventory does not show for that class
(`GUIScript.cpp:5705–5708`), so a new thief, cleric, bard or mage could not reach the staff.
The off hand is left out by its slot. Upstream drops the first free weapon slot instead, which is a real one when a
shield is worn.

**GemRB.js.** `GUIScripts/CharGenCommon.js` ports the whole overview hub
(`displayOverview`, the step-button law and the Back/Next/Import/Cancel/
Biography handlers), and `GUIScripts/CharGen.js` and `CharGen2.js`–`CharGen9.js` port the step entries.
`CharGen.onLoad` creates the `charbase` actor through the ported
`GemRB.CreatePlayer`. Boot registers the authored BG2/EE GUI modules and
`setNextScript` dispatch; the `?chargen=1` host runs `Start` through the
actual CHU windows. Gender, class/multiclass/kit, alignment, abilities,
name, appearance, import, biography and `CharGenEnd` are implemented.
Authored classic and EE tests drive `GUICG:0` through every step, and a live
BG2:EE probe reaches Accept, `CharGenEnd` and `QF_ENTERGAME` into AR0602.

The New Game handoff is composed: the authored Start menu's New Game row
dispatches through the same path the rest of the menus use
(`packages/engine/test/gui-start.test.js` clicks it for both BG2 and EE).
What is _not_ the authored flow is the non-chargen host path, which may still
supply its own explicitly labelled provisional character; it must not be
confused with the authored chargen.

## Ability scores and exceptional Strength

**GemRB.** Start with limits 3 and 18. Raise the lower and upper bounds from
the race requirement table where applicable and raise the lower bound from
the class or kit minimum. Add the racial modifier to both bounds and the
die total, apply the optional class modifier to the upper bound and die
total, and cap the allowed range to the engine's outer bounds, 1 and 25. For each
of the six scores, roll `3d6 + modifier` until the value is legal; where the
allowed maximum is not above the minimum, the maximum is taken without rolling.
Reroll
the whole set while it totals under 75 and the allowed maxima can reach 75. If the class enables exceptional Strength, roll a separate d100.
The display uses it at Strength 18, with 100 displayed as `00`. A roll
starts with zero available redistribution points: lowering a score above its
minimum frees one point, and raising a score below its maximum spends one, so
the six scores plus the unspent budget stay fixed while the six scores alone do
not. Accept stays disabled until the budget is exactly zero
(`GUICG4.py:90–94`). Store preserves the six scores, the available
point budget and exceptional Strength; recall restores them and displays the
score total plus the unspent budget. Nothing else recomputes that label: upstream
keeps no running total, so the recall value is the sum of the seven stored
variables (`:296–307`) and a spent point does not move it (CHGEN-1). Tables are `ABRACERQ`, `ABCLASRQ`,
`ABRACEAD`, and optional `ABCLSMOD`.
`GUIScripts/GUICG4.py:34–69,82–147,155–172,239–307,315–342`;
an unkitted character uses its class row for the requirement and modifier
tables (`GUIScripts/GUICommon.py:327–338`).

The GUI and headless roller use the same numeric functions (ROLLBOUND-1).
As a safety deviation from `GUICG4.py:97–144`, impossible ranges fail before
rolling and both retry loops share a limit of 65,536 draws. A failed roll
logs the reason and returns no scores. The recipe stops before CharGenEnd.

The chapter tests pin the numbers: the ability limits and both clamps, the
rejection roll and the 75-point whole-set reroll, the no-roll degenerate branch,
point redistribution and store/recall, and — in the sibling file — the campaign
XP branches, the XPLEVEL threshold law, THAC0/lore/gold and the HP rounding.
`character-creation.install.test.js` reads the shipped tables themselves.

**Measured against the installs (2026-12-14).** BG2:EE, BG:EE and IWD:EE all
ship `ABRACERQ`, `ABCLASRQ`, `ABRACEAD`, `ABCLSMOD`, `STRTGOLD`, `STARTARE` and
`STARTPOS` in their KEY, and none ships `CLSKILLS` or `START`, which come from
GemRB's overlay; `ABCLSMOD` is an all-zero stub on BG2:EE, so the optional class
modifier never fires there. The 2000 demo is the thin data set — it also lacks
`RACETEXT`, `CLSRCREQ`, `HPCLASS` and `LUNUMAB`, so only the two overlay tables
resolve on it. Its `ABRACERQ` is the one place a race maximum is below 18
(DWARF DEX/CHR and HALFLING WIS are 17), which the raise-only guard discards.

**GemRB.js.** The engine's `getAbilityLimits`, `rollAbilities`,
`adjustAbilityPoints`, `storeAbilityRoll`, `recallAbilityRoll`, and
`applyAbilityRoll` implement `CalcLimits`, `RollPress`,
`PlusPress`/`MinusPress`, `StorePress`/`RecallPress`, and `NextPress`: race and class/kit
minima, racial and optional class modifiers, rejection-rolled 3d6 values,
the 75-point whole-set reroll, a separate d100 exceptional-Strength roll,
point redistribution within the legal bounds, an isolated saved-roll snapshot,
restoration of scores/points/exceptional Strength, and final `ABILITY.2DA`
stat-id assignment. An unkitted character uses the class row for both
requirement tables, matching `GUICommon.GetKitRowName`; the all-18 debug
path sets exceptional Strength to 100 without rolling dice. The numeric
redistribution, store/recall and assignment laws are ported, but the creation
screens, store/recall controls, and replacement of the explicitly provisional host
protagonist remain unfinished. [Engine law](../../../engine/src/core/CharGen.js) ·
[Tests](../../../engine/test/boot-chargen.test.js)

## Starting XP, level, and derived stats

**GemRB.** The class row in `CLSKILLS.2DA` supplies `STARTXP` for normal
SoA and `STARTXP2` for ToB. Multiclass characters divide that pool across
their classes. For each class, the first higher threshold in the
`XPLEVEL` table determines its current level, with equality reaching
the next level. Starting level is therefore data-driven.
`GUIScripts/bg2/GUICG2.py:140–172`, `GUIScripts/LUCommon.py:250–260`.

**GemRB.js.** `getStartingXP` and `setupStartingXP` implement `SetClass`: ToB
uses `STARTXP2`, BGT's BG1 mode uses zero, Classic Adventures uses 100, and
normal SoA uses `STARTXP`; barbarians read the fighter row. `getLevelFromExp`
ports `GetNextLevelFromExp`, including threshold equality and the table cap. The cap is
row 0's width for every class, because upstream calls `GetColumnCount()` with no row
(`LUCommon.py:255`; PRG-2, r2184). Starting gold and HP rolls go through the shared
`Interface::Roll` port, guards included (`Interface.cpp:2255–2270`; PRG-4).
`setupStartingXP` divides XP across the class-row components and assigns
`IE_LEVEL`, `IE_LEVEL2` and `IE_LEVEL3`. `finishChargen` runs this before HP,
THAC0, saves, lore, class abilities and gold so those rules see the derived
levels. The explicit-level `createPartyMember` harness preserves its requested
level; the creation screens and provisional protagonist remain unfinished.
[Engine law](../../../engine/src/core/CharGen.js) ·
[Tests](../../../engine/test/boot-chargen.test.js)

| Starting value | GemRB calculation                                                                                                                                                                                                                                                                                                                                                                                         | GemRB.js behavior                                                                                                                                                                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HP             | `hpclass` selects the class table. Each eligible row supplies sides, rolls, and flat bonus. The maximum-HP branch uses `rolls × sides + bonus` before class division and rounding. Core difficulty or higher can roll when Maximum HP is off, subject to the Constitution minimum-roll rule. Current and max HP are initialized through the same setup. `GUIScripts/LUCommon.py:331–455`.                 | Follows `hpclass` to each class's HP table, sums gained-level sides × rolls + bonus, divides and rounds for multiclass, and defaults to maximum HP. The difficulty ≥3 branch can roll with the Constitution minimum-roll floor; there is no hard-coded dice fallback. |
| THAC0          | `THAC0.2DA` gives the class and level value. Setup retains the lower eligible THAC0. `GUIScripts/LUCommon.py:262–295`.                                                                                                                                                                                                                                                                                    | Reads `thac0.2da` at each class's level column, caps to the table, and retains the lowest eligible value. There is no hard-coded progression fallback.                                                                                                                |
| Saves and lore | Each class supplies a save table, with level-indexed entries for the five categories. Setup selects the best class values and applies applicable racial Constitution and class adjustments. Lore progression reads the class row in `lore`. `GUIScripts/LUCommon.py:192–248,297–327`.                                                                                                                     | Initializes saves from each class table at level −1, selects the best values, and applies racial Constitution and summed class bonuses. Lore sums each class's gained levels × `lore.RATE`, with sorcerer→mage and monk→cleric row substitutions.                     |
| AC and APR     | Finalization only sets `IE_NUMBEROFATTACKS` to 2, which is one attack per round because the stat counts rounds in pairs. AC is not a chargen value: the template, equipped armor and the Dexterity/wisdom AC pass supply it, and a monk's natural AC is `DEFAULT_AC` minus the monk AC bonus. `GUIScripts/bg2/CharGenEnd.py:34–37`, `core/Scriptable/Actor.cpp:2806–2809,7259–7339,10546,10600`.          | `finishChargen` sets the doubled APR 2 and leaves AC to the same pipeline; monk natural AC reads the `DEFAULT_AC` misc rule and falls back to 10. [Effective defense and attack cadence](../combat/attack-resolution.md).                                             |
| Gold           | `strtgold` gives `Roll(ROLLS, SIDES, MODIFIER) × MULTIPLIER`; the table's columns are `SIDES`, `ROLLS`, `MODIFIER`, `MULTIPLIER` in that order, so a positional read inverts the die. A zero multiplier sends monk to the fighter row and sorcerer to the mage row — a classic-BG2 gap, since BG2:EE ships both rows (1d4+1 × 10) and the branch never fires there. `GUIScripts/bg2/CharGenEnd.py:56–71`. | Reads `strtgold` rolls, sides, modifier and multiplier. A zero multiplier sends monk to the fighter row and sorcerer to the mage row; a missing table yields zero rather than hard-coded demo gold.                                                                   |

**A new hero is whole.** Two port deviations (rule 25). At the first level of Baldur's Gate the die is not thrown but
counts in full. Upstream asks for the old edition only (`LUCommon.py:436`), so a hero of BG1:EE could begin with one hit point
(FIRSTHP-1, also in IWD:EE since 2027-01-01, [pin](../../../../tests/integration/bg1ee-play.test.js)). And the bonus of the constitution went to the maximum only, since
`RefreshHP` takes the first refresh for that of a loaded game (`Actor.cpp:3002–3006`): the end of the creation fills the hit points
up (NEWHP-1, [pin](../../../engine/test/gui-chargen-dispatch.test.js)).

The active `createPartyMember` harness still accepts an explicit level and
defaults to a provisional level-7 fighter. It assigns the campaign starting XP
but deliberately preserves the requested level; for example, a requested
level-7 fighter reads THAC0 14 from column `7`. This is a debug/provisional
path, not canonical character creation. Canonical `setupStartingXP` derives
the level from `XPLEVEL`, and the real-disc tests exercise SoA, ToB and
fighter/mage starts. [Chargen tests](../../../engine/test/boot-chargen.test.js)

The engine's HP loader follows `HPCLASS.TABLE` to the per-class table and
uses its sides, rolls and flat bonus; it does not substitute hard-coded class
dice when a table is missing. Demo coverage includes `HPWAR`, `HPWIZ` and the
thief `HPROG` alias. [Engine law](../../../engine/src/core/CharGen.js)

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
`GUIScripts/LUProfsSelection.py:169–281,399–427`,
`GUIScripts/bg2/GUICG7.py:16–60`, `GUIScripts/GUICommon.py:137–205`,
`GUIScripts/bg2/CharGenEnd.py:112–140,149–211`.

**GemRB.js.** The `CharGen6` entry point clears thief skill stats and
temporary skill, proficiency, and racial-enemy choices. It clears known
priest and wizard spells and their base slots, then uses the first
applicable multiclass component's level to rebuild each book. A
cleric/druid caster uses the cleric slot table and can learn from both
divine lists. Priest spells are learned through the first gap in base
slots before handing off to overview step 6
(`GUIScripts/bg2/CharGen6.py:16–97`,
`GUIScripts/LUSkillsSelection.py:426–433`,
`GUIScripts/LUProfsSelection.py:453–459`).

The canonical `GUICG6` skills screen is ported. It resolves the
main `GUICG:0` window through the scripting registry, bottom-aligns `GUICG:6`,
passes all three class-level stats to `setupSkillsWindow`, and mirrors the
remaining pool into `SkillPointsLeft`. Done stays disabled until every point
is spent, saves the allocation before advancing to `GUICG9`, and Back discards
unsaved picks before returning to `CharGen6`; classes with no assignable points
skip directly to `GUICG9`. Authored classic and EE tests exercise allocation,
saving, reopening and Back against both window packs.

The canonical `GUICG9` weapon-proficiency screen is also ported. It delegates to
`setupProfsWindow`, which resolves and bottom-aligns `GUICG:0`, initializes the
description, publishes the capped point pool through `ProfsPointsLeft`, and
updates it after every spend or refund. Done remains disabled until the pool is
zero, closes before writing the proficiency stats, and advances to `CharGen7`.
Back closes without writing and returns to `CharGen6`. On BG2/EE, saving first
dispels existing Proficiency effects for each stat, writes through
`SetPlayerStat` (including derived-stat refresh), then applies one
instant-permanent-after-bonuses Proficiency effect for every nonzero value.
Zero therefore removes the old effect without applying a replacement; dual-class
saves retain their separate back-bit/no-effect branch. Synthetic and authored
classic/EE tests cover allocation, refunds, positioning, save, reopen, discard,
effect replacement and navigation; a live BG2:EE Chromium probe saved twice
through `GUICG:9` and confirmed one live effect after replacement.
`GUIScripts/LUProfsSelection.py:429–451`,
`plugins/GUIScript/GUIScript.cpp:8566–8576,11810–11845`,
`plugins/FXOpcodes/FXOpcodes.cpp:6740–6751`.

The preceding `GUICG15` racial-enemy step opens only for classes with a
`HATERACE` table. The authored window displays eleven rows and forwards
scroll input to the list scrollbar. The scrollbar's variable binding
starts at `max(0, row count − 11)`. Rebinding the radio buttons writes
`HatedRace`, and pressing a race button looks up the description by race
ID and enables Done. Done saves the bound ID and advances to `GUICG7`.
Back clears the actor's racial enemy and returns to `CharGen6`.
Classes without the table go directly to `GUICG7`
(`GUIScripts/bg2/GUICG15.py:21–108`, `GUIScripts/GUIClasses.py:320–322`,
`core/GUI/Control.cpp:148–199`, `core/GUI/Button.cpp:564–595`).

The `GUICG7` arcane step opens the shared picker with its own 24-slot grid
and applies each page to the wizard book on Done. In the 0.9.6 BG2:EE profile, row 1 of `splwizkn.2da` gives a level-one mage two first-level picks and no further pages. Recommended choices
use `splautop` (or `splautos` for a divine spontaneous book). On
completion it advances to `GUICG6`. Cancel removes the wizard picks and
slots and returns to `CharGen6`. BG2:EE authors that button as 42, and its icons have
[a scroll bar of their own](../magic/spellbook-and-learning.md#the-icons-of-a-picker-scroll-gridbar-1)
(`GUIScripts/bg2/GUICG7.py:16–60`,
`GUIScripts/LUSpellSelection.py:51–301,324–420,656–724`).
[Skills engine law](../../../engine/src/GUIScripts/GUICG6.js) ·
[Skills tests](../../../engine/test/gui-chargen-skills.test.js) ·
[Proficiency engine law](../../../engine/src/GUIScripts/GUICG9.js) ·
[Proficiency allocator](../../../engine/src/GUIScripts/LUProfsSelection.js) ·
[Proficiency tests](../../../engine/test/gui-chargen-profs.test.js) ·
[Character creation tests](../../../engine/test/boot-chargen.test.js)

## How the pages open

Deviations (rule 25) found by the [window audit of 2026-12-24](../../../../docs/engine/archive/audits/audit-chu-windows-2026-12-24.md):

- **Nothing is chosen before the player chooses (LASTPICK-1).** Binding a radio button writes its own value into
  the dictionary (`Control.cpp:190–192`), and the pages bind one button after another. So upstream opens with the
  last entry lit; the class page even had Shaman chosen and Done ready. Scrolling a list bound the buttons again
  and replaced the choice with the last row in view, which was then stored as the racial enemy. `showChoice`
  (`CharGenCommon.js`) puts back what was chosen after each round of binding: gender, race, class, multiclass,
  alignment and racial enemy.
- **Every page stands on the bottom of its frame (CGPOS-1).** `GUICG.CHU` authors its pages at `768 − height`.
  Upstream moves five of them for the classic game only, or by a few pixels (`-6`, `-2`), so in BG2:EE abilities,
  skin, colors, portrait and export stood too high. `positionStepWin` keeps the classic offsets and puts the EE
  pages where they are authored.
- **A narrower page is centred in the overview (CGPOS-2, owner directive 2026-12-31).** BG2:EE and BG1:EE author
  every page as wide as `GUICG` window 0 (1024), so `PositionCharGenWin`'s left edge is the centre there. IWD:EE's
  pages are its own — 865 wide for the step pages, 539 for the gender panel — and the same rule left them glued to
  the left edge with a 159-pixel hole beside them. The profile of that game asks for the centred placement
  (`packages/game-profiles/src/iwdee.js`), which is the same x for a full-width page.
- **And in the room under the title (CGPOS-3).** The title of the overview ends at y 58, and most pages are 710 high and fill the rest. The
  gender and portrait pages are 669 high and stood at the bottom; they are in the middle of that room now.
- **Shaman is in capitals like the other classes (SHAMAN-1).** The twelfth button is made by the script and lacked
  the flag the window file gives the others. Its plate is that of the button above it (SHAMANPLATE-1): GUICHLNG, which upstream
  names, is another picture in IWD:EE.
- **The skill page names the number of points (SKILLNUM-1).** Its text has a `<number>` token nobody set.

Pinned by `gui-chargen-steps.test.js`, `gui-chargen-race.test.js`, `gui-chargen-racial-enemy.test.js` and
`chu-window-audit.test.js`.

## Starting area, position, and facing

**GemRB.** Joining with `JP_INITPOS` invokes `Game::InitActorPos`. The
play mode selects `NORMAL`, `TUTORIAL`, or `EXPANSION` in
`START.2DA` — GemRB's own overlay table, which none of the installs ships —
and an out-of-range play mode falls back to `NORMAL`. Its `AREA` entry selects the row in `STARTARE.2DA`,
and column 0 gives the area resref. If `STARTARE` is unavailable,
GemRB uses the current area. The `XPOS`, `YPOS`, and `ROT` entries
select rows in `STARTPOS.2DA`, each read at column `party slot − 1`.
These are absolute map pixels and an orientation. BG2's `ROT` cell is `*`,
which is no `STARTPOS` row at all, so the facing comes from the table default 0
and is then clamped to the orientation enum. `core/Game.cpp:396–511`.

**GemRB.js.** A fresh campaign uses the `NORMAL` row. On the demo,
slot 1 starts in **AR0602 at (3741, 2801), facing 0** (south). The
browser reads the campaign NPC roster and control flags from
`BALDUR.GAM`; the opening cutscene and recruitment run from the original
resources. An area preview uses its first entrance or the map center
and adjusts blocked landings. Travel keeps the same live hero and uses
the exit's destination placement. Loading a save uses the saved area,
coordinates, and party. The normal-start test is independent of travel
and preview placement. [Placement law and vectors](../world/area-placement.md) ·
[Travel tests](../../../engine/test/boot-scripts.test.js) ·
[Opening route](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/feature-audit.md#integrated-dungeon-encounter)
