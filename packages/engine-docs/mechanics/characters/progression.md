# 7. Dialogue, quests, and advancement

[Gameplay index](../index.md) · [Executable tests](../../test/characters/progression.test.js) · [Backstab seeding](../../test/characters/progression.backstab.test.js) · [CR grid fill](../../test/characters/progression.crtable.test.js) · [Levels, caps and HLA](../../test/characters/progression.levels.test.js) · [Proficiency points](../../test/characters/progression.profs.test.js)

## Dialogue and authored quest state

A DLG contains states and transitions. A conversation selects the
first eligible entry state using its trigger order. Each displayed
reply is a transition whose conditions pass. Taking it can add a
journal entry, run actions, and jump to another state or DLG, or
end the conversation. The dialogue flags determine how the world
pauses. Authored BCS actions and scoped globals, actor locals,
and area locals carry quest progress between conversations and
areas. `core/DialogHandler.cpp:51–114,268–377`,
`core/GameScript/GameScript.cpp:1867–1934,2175–2206`.
[Dialogue runtime](../scripting/dialog.md) ·
[Compiled variable scopes](../scripting/variables.md)

Use the [journal transition rules](../scripting/journal.md) for matching, section changes,
group replacement and duplicate records on load. See the
[journal tests](../../../engine/test/journal.test.js) and
[Opening quest integration](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/feature-audit.md#integrated-dungeon-encounter)

## Companions and party scripts

The original opening sequence recruits Imoen with the authored
`JoinParty` action. Joining keeps the live actor, updates allegiance
and party identity, and can switch dialogue through `pdialog.2da`.
The same companion can then receive orders and cross a party
exit. Automatic banter, verbal interactions and area comments
have separate timer and table rules. The demo lacks the banter
tables, so their port is exercised with synthetic data. The
broader dismissal, rejoining, and companion relationship paths
are incomplete. `core/GameScript/Actions.cpp:3100–3142`,
`core/Game.cpp:436–510,2580–2660`.
[Opening recruitment](../scripting/bcs-interpreter.md#recruitment-after-the-rescue) ·
[Banter and verbal rules](../scripting/banter.md)

## XP awards and level-up

**GemRB.** For a divided party award, divide by the number of
living party members using integer division and give each
living member that share. Some award types bypass division.
Actor XP can include Wisdom and applicable combat difficulty
or class adjustments. The active class cap is applied after
adding the result to base XP. For example, a divided 1,001 XP
award to three living members gives 333 XP each before personal
modifiers. `core/Game.cpp:1232–1275`,
`core/Scriptable/Actor.cpp:8215–8251`.

**The award sites are nine, and they are all `AddXPCore`.** `AddXPCore`
(`core/GameScript/GSUtils.cpp:2554–2583`) is the single writer; its callers are
`AddXPWorth` / `AddExperienceParty{,CR,Global}` (`Actions.cpp:2979–3008`), the
pickpocket award (`:4809`), the kill award (`Actor.cpp:5647`), spell learning
(`Actor.cpp:6513`) and the lock/trap awards (`Highlightable.cpp:208,304`). The
`(exp * (100 + bonus))` product is a 32-bit `int` before the division — `exp` is
an `int` parameter (`Actor.h:825`) — so a single award past 21.4 M XP wraps where
an exact product would not (`Actor.cpp:8244`, pinned by
`r1365-addexperience.test.js`'s EXP30-2 and rule 26). **Exploration awards
nothing**: see [exploration](../world/exploration.md).

The chapter test pins the division itself: a divided 1,001 to three living
members (with a fourth, dead, member present) reaches each living member as 333,
a negative award truncates toward zero, the challenge-rating lookup averages and
halves the `moncrate` cell, `SetReputation` clamps at the requested minimum and
200 and mirrors the value onto every PC, and `IncrementChapter` bumps `CHAPTER`
by one and calls each `PCStats.incrementChapter`.

Once an actor meets a threshold in `XPLEVEL`, level-up can apply
new levels and recalculate HP, saves, THAC0 and lore, plus
eligible skill, proficiency, spell slot and spell selections.
`GUIScripts/LUCommon.py:15–142,192–457`,
`GUIScripts/LevelUp.py:52–268,449–504,594–656`.

**The multiclass split.** There is one XP pool (`IE_XP`), not one per class: each
class's level comes from its own `XPLEVEL` row read at `IE_XP // NumClasses`
(`GUIScripts/LUCommon.py:56–57`, Python floor division), while character creation
divides with plain `/` (`GUIScripts/bg2/GUICG2.py:166`). The two agree for every
integer threshold — `x // n < T` and `x / n < T` decide alike for integer `T` —
so both paths reach the same level. The level the engine _reports_ is the mean of
the class levels rounded half up: `stat_t(average / (float) clscount + 0.5)`
(`core/Scriptable/Actor.cpp:5225`), so a 7/8 fighter/mage reads 8 and a 7/7/8
reads 7 — a floor would say 7 and 7.

**The XP cap.** `xpcap.2da`'s `VALUE` cell for the class row becomes
`xpCap[classID]` (`core/Scriptable/Actor.cpp:1898`, `:1939`/`:2007`) and is applied
after the award is added to the base, to the **active** class only
(`:8243–8249`); a `0` disables the cap, and a class index past `classcount` is
never capped. BG2:EE ships 8,000,000 for every class — the ToB cap — over a
2,950,000 default cell, which is SoA's cap and what an unlisted class row (a
mod's) inherits.

**Proficiency points per level.** `profs.2da` owns the budget, not `weapprof.2da`
(which only lists what the points may buy). It has exactly two columns:
`FIRST_LEVEL` is the number of points a character of that class starts with, and
`RATE` is the level interval of each later point. The level-up award is the
integer (floor) division of the level difference, not a per-level increment —
`level2 // RATE − level1 // RATE` (`GUIScripts/LUProfsSelection.py:189–218`), so a
class reaches the same total whether it gains five levels at once or one at a
time. Chargen (and a
dual-class switch, both `sum(level1) == 0`) instead grants `FIRST_LEVEL`
verbatim, and a multiclass _chargen_ adds
`sum(level2) // NumClasses // RATE` — a formula upstream itself marks unknown
(“don't give too many points; exact formula unknown, but this works with f/m
and f/m/t”, `:196–198`). The multiclass _level-up_ arm picks the class with the
smallest `RATE` and counts only that class's levels (`:204–215`). BG2:EE ships
21 rows; measured cells are `FIGHTER` 4/3, `PALADIN` 4/3, `RANGER` 4/3,
`FIGHTER_MAGE` 4/3, `CLERIC` 2/4, `THIEF` 2/4, `BARD` 2/4, `DRUID` 2/4,
`MONK` 2/4, `SHAMAN` 2/4, `MAGE` 1/6 and `SORCERER` 1/6 (FIRST_LEVEL/RATE), so a
fighter spends four points at creation and gains one at levels 3, 6, 9 … while a
mage starts with one and gains one at 6, 12 … The table's default cell is 0, so
a missing class row grants nothing rather than a fallback rate.
[The point ladder](../../test/characters/progression.profs.test.js) pins the
shipped cells and those literal sequences; the engine's own arithmetic is
`r1908-profs-offset.test.js`'s.

**One home for the proficiency arithmetic (round 34d).** Python's `//` **floors**,
so the award is `Math.floor(level2 / RATE) − Math.floor(level1 / RATE)` — never
`Math.trunc`, which differs below zero (`LVL34-2`). The record page and the
engine's own `prepareLevelUpActor` state it once: `core/LevelUp.js` exports
`profsRowValue` (the `GetValue(…, GTV_INT)` **signed** read of `RATE`/
`FIRST_LEVEL`), `profsPointsForGeneration` and `profsPointsFromLevels`, and
`GUIScripts/LUProfsSelection.js` calls them. A missing table/row/column is a
logged refusal that grants nothing — a `0` `RATE` would be upstream's
`ZeroDivisionError`, which cannot be ported (`LVL34-3`). Before round 34d the two
copies disagreed twice over: `Math.trunc` in the page against `Math.floor` in the
core, and `?? 4` in the page against `|| 1` in the core for the same missing cell
(measured: `level1 = −3, level2 = 0, RATE = 2` → oracle 2, page 1; 0 of the
12 rates and 121×121 level pairs disagree on the reachable range).

**The level-up commit writes all three level stats, HP last (round 34d).**
`LevelUpDonePress` writes `Level[0..2]` — `IE_LEVEL`, `IE_LEVEL2`, `IE_LEVEL3`,
`0` for a class the actor does not have, with `IE_LEVEL`/`IE_LEVEL2` swapped on
`DualSwap` (`GUIScripts/LevelUp.py:462–469`) — so a stale `IE_LEVEL3` cannot
survive a level-up (`LVL34-6`), and the prepared gains run
`SetupSavingThrows` → `SetupThaco` → `SetupLore` → `SetupHP` **last**, as upstream
orders them so the labels show the new HP (`:171–174`, `LVL34-5`). The record
page's news reads **base** stats (`Base = 1` at every one of its reads,
`GUIScripts/LevelUp.py:364–424`, `LVL34-7`).

**Dual class and high-level abilities.** A dual-class level-up advances only the
new class (`NumClasses = 1`, `GUIScripts/LUCommon.py:37–42`; the same branch in
`_SetupLevels` at `:172–186` swaps the level stat when the pair is `IsDualSwap`).
The old class is inactive exactly while its level is at or above the reported
mean (`Actor::IsDualInactive`, `core/Scriptable/Actor.cpp:10856–10866`), so
reactivation happens when the new class overtakes it. High-level abilities are
ToB-only (`GameCheck.HasTOB`, `GUIScripts/LevelUp.py:194`): `lunumab.2da` gives
each class row and each `MULTI<n><class>` row a `FIRST_LEVEL`, and the count sums,
per class, the levels at or past it — or only the newly gained ones when the
class was already there — then floor-divides by the class row's `RATE`
(`:203–225`). BG2:EE's `RATE` is 1 on every row, so one ability per level from
FIGHTER 20, MAGE 18, CLERIC 22, THIEF 24, DRUID 15, `MULTI2FIGHTER` 14 and
`MULTI3FIGHTER` 12; the familiar 3,000,000 XP figure is merely where the fighter
ladder reaches 20. The table's own `CHANGE_LEVEL`/`NEW_RATE` columns are not read
by GemRB.

**`CanLevelUp`'s three game arms (round 34d).** `LUCommon.CanLevelUp` refuses
outright on the GemRB demo (`GameCheck.IsGemRBDemo`, `LUCommon.py:83–84`), and on
IWD2 gates on `IE_CLASSLEVELSUM` against `GUIREC.GetNextLevelExp(levelsum,
GetECL(actor))` (`:105–113`) and on PST on the active class's own XP pool
(`:118–130`). `core/LevelUp.js` carries all three behind injected flags
(`isDemo`/`isIWD2`/`ecl`/`nextLevelExp`/`isPST`) because `core/` may not import
`GameCheck` (rule 14); every seam must pass them — before round 34d all three
passed none, so on PST:EE the record page's Level-Up button was gated by the 2E
multiclass rule against `IE_XP` instead of the active class's pool (`LVL34-4`).

**`ReactivateBaseClass`'s THAC0 row is `Classes[1] − 1` (round 34d).** The read
is `ThacoTable.GetValue(Classes[1]-1, Level[1]-1, GTV_INT)`
(`GUIScripts/LevelUp.py:543`), and `Classes` holds `clastext.2da` **CLASSID**
values (`:131–132`), so the row is the old class's id minus one — whose row name
is usually a _different_ class (a DRUID reads `FIGHTER_THIEF`, a MONK reads
`SORCERER`). The port reads it that way, on purpose: the namespaces are upstream's
and the value decides a real THAC0 (`LVL34-1`).

**GemRB.js.** `Game.shareXP` divides authored rewards among
living members; the `AddExperienceParty`/`AddXPObject` script actions route into
it or into a resolved actor's `addExperience`. The
engine applies the loaded Wisdom bonus and class cap and can
resolve the class through `CLASS.IDS` when `CLASTEXT` is
missing. XP survives campaign save and reload, and the web
HUD can display gains. The opening Waste Golem quest exercises
an authored reward. `prepareLevelUp` and `openLevelUpWindow` run the authored
GUIREC flow: proficiency and skill picks gate Done, class levels commit through
the prepared result, new spell slots and priest spells are saved, and the old
class can be reactivated. BG2/EE proficiency saves use the same
dispel/`SetPlayerStat`/reapply lifecycle as character generation, leaving one
live Proficiency effect per nonzero non-dual allocation; dual-class saves keep
the back-bit/no-effect branch. Authored classic/EE tests cover the window,
spell progression, reactivation and high-level abilities.
The level ladder, the cap table, the class-level mean and the HLA count are
pinned against the shipped `xplevel`/`xpcap`/`lunumab` cells by
`progression.levels.test.js`.
[Level-up tests](../../../engine/test/gui-levelup.test.js) ·
[Starting stats](character-creation.md#starting-xp-level-and-derived-stats)

**IWD2 challenge-rating XP (round 669).** `Game::LoadCRTable`
(`Game.cpp:1194–1211`) reads `moncrate.2da` into a `MAX_LEVEL`(128) ×
`MAX_CRLEVEL`(32) grid, clamping row/column lookups so the last row/column
extends to fill it. `Game::GetXPFromCR` (`Game.cpp:1213–1230`) takes the average
of the living party's levels, clamps the CR to `1..MAX_CRLEVEL`, and returns
`crtable[level-1][cr-1] / 2` (the halving is an upstream rebalancing tweak);
0 when the table is missing or the party is empty. The grid is `MAX_LEVEL` 128
(`Actor.h:42`) by `MAX_CRLEVEL` 32 (`Game.h:195`), and the column bound is read
**per row** (`GetColumnCount(row)`, `:1199`), so a short row clamps earlier than a
long one; the reader queries only clamped pairs, which
[the grid test](../../test/characters/progression.crtable.test.js) proves by
recording every `(row, column)` a 3-row fake table receives. Pinned by
`batch292-game-crtable.test.js`.
The halving is C++ **integer** division: `crtable[level-1][cr-1]` is an `int`
(`CRRow = int[MAX_CRLEVEL]`, `Game.h:200`), so `-7` halves to `-3` and `-1` to
`0` — truncation toward zero, never `Math.floor`'s `-4`/`-1`. The port did floor
until CRTABLE-1; it now truncates and normalises the `-0` JS produces for
`Math.trunc(-1 / 2)`, so the two agree for every cell including a synthetic
negative one. [The grid test](../../test/characters/progression.crtable.test.js)
pins the vector `-7 → -3`, `-1 → +0`, `7 → 3`, `-9 → -4`.

**Chapter advancement (round 673).** `Game::IncrementChapter`
(`Game.cpp:1382–1392`) bumps the `CHAPTER` global via
`locals.incrementOrCreate("CHAPTER", 1, NO_NEW_VARIABLES)` (the prologue sets it
to 0 at load) and clears each PC's per-chapter kill statistics
(`PCStats.IncrementChapter` resets `KillsChapterXP`/`KillsChapterCount`, keeping
the totals). `Game::SendHotKey` (`Game.cpp:529–536`) queues a `trigger_hotkey`
entry on every selected actor. Pinned by `batch296-game-hotkey-chapter.test.js`.

**Derived stats after a class or level change.** `Actor::CreateDerivedStats`
(`core/Scriptable/Actor.cpp:10660–10721`) resets the multiclass cache
(`ResetMC`, `:10662`, `:10644`) and dispatches on the rules set —
`CreateDerivedStatsBG` (`:10542–10607`) for 2nd edition,
`CreateDerivedStatsIWD2` (`:10610–10642`) under `RULES_3ED` — then applies the
Heart-of-Fury upgrade outside the party (`:10670–10720`). The 2nd-edition pass
returns immediately for a non-PC class (`classid >= classcount`, `:10549`),
recomputes the level filters (`pcf_level`, `:10552`), hardcodes barbarian
backstab immunity (`IE_DISABLEBACKSTAB`, `:10555–10557`), sums turn-undead
levels from `turnLevelOffset` (`:10559–10570`), seeds the thief's backstab
multiplier (`:10572–10591`), sizes the quick slots (`:10593–10594`), derives the
monk's AC and missile AC from `monkbon` (`:10598–10602`) and then writes
`IE_TURNUNDEADLEVEL`, `IE_BACKSTABDAMAGEMULTIPLIER` and `IE_LAYONHANDSAMOUNT`
(paladin level × 2) into `BaseStats` (`:10604–10606`).

Upstream's backstab seed reads `GetThiefLevel()` (for kits the port differs, see [Kits](#kits)). A non-thief keeps 0; a swashbuckler
(`KIT_SWASHBUCKLER = KIT_BASECLASS + 12 = 0x400c`, `:609–610`) is pinned to 1
because "backstab.2da only has THIEF in it" (`:10574–10576`); every other thief
indexes the table **by column** — the level is clamped to `GetColumnCount()` and
used as the column of row 0 (`:10584–10585`), and the answer is capped at 5
(`:10589`). Without the table the fallback is `(level + 7) / 4` (`:10587`).
BG2:EE ships `backstab.2da` (5 rows × 41 columns): reading `THIEF` at column
_level_ gives ×2 at 1st, ×3 at 5th, ×4 at 9th and ×5 at 13th, which is exactly
what the fallback computes up to the cap. The clamp uses the column _count_, so
a 41st-level thief asks for column 41, falls off the row and reads the 2DA
default 0 — the cap becomes zero one level past the last column (outside the
shipped level range). The seed is written to `BaseStats` (`:10605`) while
`GetStat` reads `Modified`, so it reaches the defense and damage laws only after
the load pass copies `Modified = BaseStats` (`InitStatsOnLoad`,
`:6217–6250`, `:6238`/`:6245`). `progression.backstab.test.js` pins the table
path with a literal `THIEF` row, the swashbuckler override, the min-5 cap, the
`(level + 7) / 4` fallback, the column clamp and the non-PC early-out.

## Kits

**What the files hold.** BG2 stores a kit as `0x4000` plus its row in `kitlist.2da`
(Berserker 0x4001, Kensai 0x4003, Inquisitor 0x4005). Mage schools, the wild mage (0x80000000)
and the Barbarian (0x40000000) are single usability flags instead. Both 0 and 0x4000 mean a plain class.

**GemRB.** `GetKitIndex`, `GetKitName` and `IsKitInactive` test the value bit by bit against the flags
(`Actor.cpp:627–679`, `:11758–11808`). A Kensai then matches the Berserker, and without a class the index is 0,
which means the plain class's abilities.

**GemRB.js (port deviation KIT-1, AGENTS.md rule 25).** `findBG2Kit` reads the row, as upstream's own
`GUICommon.py:309` does, and compares the remaining values for equality. All 41 kits of BG2:EE find their own row.
This decides:

- the ability table applied at level-up and on joining;
- the kit limits of items, and whether a dual-classed hero's kit is active;
- the wild mage's level variation and the Barbarian's level and backstab immunity;
- the snare limit (`traplimt.2da`) and the monk's divisor for extra attacks: the kit's row if there is one, else the class's.

IWD2 keeps upstream's rule.

**Backstab (KIT-2).** A kit with its own row in `backstab.2da` uses it. The Shadowdancer is one step
below other thieves, and the Stalker backstabs by ranger level. Upstream reads the THIEF row for everyone.

**Older saves.** A hero saved before round 132 gets the right powers at the next level-up or on rejoining.
Powers already received by mistake stay in the save.

**Open.** The Bounty Hunter's +15% Set Traps has no known source in the tables (BOUNTY-1).

Pinned by `r2222-kits.test.js`, including a check of all 41 kits on the real data.

## Reputation

GemRB stores reputation in tenths. For example, 135 represents
13.5 internally and compares as 13 in BG2's whole-point
script triggers. `SetReputation` clamps to the requested minimum
and 200, then synchronizes party actor stats. Reputation affects
merchant prices and some dialogue. The core also uses event
modifiers for actions such as attacking or killing innocents.
`core/Game.cpp:1395–1407`, `core/GameScript/Actions.cpp:4063–4072`,
`core/GameScript/Triggers.cpp:111–139`,
`core/Scriptable/Actor.cpp:4523,5743–5748`.

The party reputation is real game state: scripted Set/Inc and comparison
triggers write it, merchant buys and donations read it, `GetReaction`
(`core/GameScript/GSUtils.js:307`, pinned by `batch71-reaction.test.js`)
applies the charisma/reputation reaction with upstream's own clamped
`rmodchr` quirk, and the value rides the GAM in both directions
(`plugins/GAMImporter/GAMImporter.js:153,:362`) — a save round-trips it and
the paladin-fall check reacts to it. What stays outside the engine is
data/script territory: automatic crime consequences and companion barks,
which the game's own scripts drive. [Store reputation and donations](../items/commerce.md) ·
[Save state](../persistence/campaign-state.md#state-that-survives-reload)

## What the BG2:EE proficiency pages say

- Every dual-class page opens with the help text 9588, like character creation
  (`LUProfsSelection.py:125–161`).
- 9588 and all weapon descriptions end in `<DOTS1>` to `<DOTS5>`. GemRB never sets
  them. The port fills in 32116–32120, one line per rank, which agree with the
  shipped `wspecial.2da` (port deviation, rule 25, DOTS-1).
- `GUIREC:15`, the dual-class page, authors a title plate and no title. The port adds
  "SKILLS" where the sister pages 6 and 7 have theirs (port addition, DUALTITLE-1).
- The level-up page deletes "Character Generation" with its scripting reference
  (`LevelUp.py:65–70`), so the second level-up of a session cannot show it again.

## Saving throws of Icewind Dale II

`SetupSavingThrows` (`GUIScripts/iwd2/IDLUCommon.py:48–86`) adds to each save the difference between two rows of the class table, so that
lasting effects stay. **Port deviation (SAVEROW-1):** upstream compares with the row before the old level. The port compares with the
row of the old level, and with nothing for a new hero or a class that is new to him. A fighter goes from Fortitude 2 to 3 at level 2, as
the table says.

## Skill points of Icewind Dale II

Each level gives the number of `SKILLPTS.2DA` plus the bonus of the intelligence, at least 1. The first level gives four times as much, and a
human 1 more at each level and 2 more at the first. **Port deviation (SKILLPTS-1):** upstream multiplies the bonus twice by the levels gained
at once (`GUIScripts/iwd2/Skills.py:120–132`).
