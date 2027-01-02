# Spell learning — Spell:Learn (op 147) / Actor::LearnSpell

[Executable tests](../../test/magic/spellbook-and-learning.test.js) · [Chargen/slot tests](../../test/magic/spellbook-and-learning.chargen.test.js) · [The memorization cap](../../test/magic/spellbook-and-learning.overcap.test.js) · [Known vs memorized](../../test/magic/spellbook-and-learning.memorized.test.js) · [Specification](../index.md) · [Spell:Cast](spell-cast-opcode.md) · [Spellcasting](spellcasting.md)

Oracle: `plugins/FXOpcodes/FXOpcodes.cpp` (`fx_learn_spell`), `core/Scriptable/
Actor.cpp` (`Actor::LearnSpell`), `core/Spellbook.h` (LS_* flags), `core/Spellbook.cpp`
(`Spellbook::LearnSpell`). Status: ported in the engine as `Actor.learnSpell` (`core/Scriptable/Actor.js`) over `core/Spellbook.js`: the already-memorized no-op and the invalid spell, innates always memorized, the LS_STATS learn-chance roll (only above Normal difficulty, `Actor.cpp:6465`, with the specialist ±15 and the `intmod` bonus), the actor's own `getBookMask`, and the LS_LEARN feedback strings.

## Character creation spell slots

`SetupSpellLevels` reads the character level and spell level as named
2DA row and column keys, preserving the table default for absent rows.
Missing `MXSPLDRU` falls back to `MXSPLPRS` outside IWD2. Specialist wizard
books and EE sorcerer kits add one slot to each positive entry. IWD2
wizard books add one too unless the actor's kit bit is set
(`!(kit & 0x4000)`), and IWD2 domain books reduce each positive entry to one
slot. The helper writes base counts and returns their sum
(`GUIScripts/Spellbook.py:640–675,938–943`).

[`spellbook-and-learning.chargen.test.js`](../../test/magic/spellbook-and-learning.chargen.test.js)
pins that arithmetic through the port's `getPriestSpellTable` and
`setupSpellLevels` with a synthetic slot table: the `MXSPLDRU` fallback and its
IWD2 bypass, the row read verbatim with a `*` cell falling back to the table
default, the specialist/sorcerer `+1` on positive entries only, both sides of
the IWD2 kit bit, the domain `= 1`, and an absent character-level row writing
zeros.

## SPL description strings

SPL V1 stores `SpellDesc` at byte offset 80 and `SpellDescIdentified` at 84;
both are TLK strrefs, not inline text (`plugins/SPLImporter/SPLImporter.cpp:119–120`,
cross-checked by NearInfinity `src/org/infinity/resource/spl/SplResource.java:379–380`).
The importer maps both onto the engine `Spell`. The authored mage and priest
information windows display `SpellDesc` (`GUIScripts/GUIMG.py:308`,
`GUIScripts/GUIPR.py:217`), so dropping either decode leaves a valid but blank
modal even when the spell name and icon load correctly.

## Opcode

**Spell:Learn = 0x93 = 147** (`fx_learn_spell`, FXOpcodes.cpp:4814):
`target->LearnSpell(fx.Resource, fx.Parameter1 ^ LS_STATS)`; `FX_NOT_APPLIED`.
(Parameter1 unused for the spell itself; GemRB lets it gate XP. Parameter2 selects the
spell type on BG1/PST; BG2/IWD2 infer it from the resource.)

## LS_* flags — `Spellbook.h:33-37`

| flag     | value | meaning                             |
| -------- | ----- | ----------------------------------- |
| LS_ADDXP | 1     | give XP for learning it             |
| LS_LEARN | 2     | give a message when learned         |
| LS_STATS | 4     | check stats (the learn-chance roll) |
| LS_MEMO  | 8     | memorize it instantly (add innate)  |
| LS_NOXP  | 16    | disable the XP (overrides LS_ADDXP) |

## Actor::LearnSpell — `Actor.cpp:6445–6516`

The whole decision, in order. Nothing loops: each step either returns or
falls through to the next.

| Step | Condition                                                             | Outcome                                                                                               | Cite       |
| ---- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------- |
| 1    | `!(flags & LS_MEMO)` and `HaveSpell(name, 0)`                         | `LSR_KNOWN` (1) — the test is _memorized_; a merely known copy does not count (Spellbook.cpp:280–300) | :6407–6411 |
| 2    | `GetSpell(name)` is null                                              | `LSR_INVALID` (2)                                                                                     | :6412–6416 |
| 3    | `spell->SpellType == IE_SPL_INNATE`                                   | `flags` ORed with `LS_MEMO`: innates are always memorized                                             | :6418–6421 |
| 4    | `LS_STATS` set **and** `CFGCache.gameDifficulty > Difficulty::Normal` | draw `LuckyRoll(1, 100, 0)`                                                                           | :6425–6427 |
| 5    | …and `!third`, `GetKitIndex(kit)`, `spell->PrimaryType`               | `kit == 1 << (PrimaryType + 5)` → `roll += 15`, else `roll -= 15`                                     | :6430–6436 |
| 6    | adjusted `roll > GetIntelligenceBonus(0, GetStat(IE_INT))`            | `LSR_FAILED` (3)                                                                                      | :6438–6440 |
| 7    | `bookmask == -1`                                                      | `bookmask = GetBookMask()`                                                                            | :6444–6446 |
| 8    | always                                                                | `explev = LearnSpell(spell, flags & LS_MEMO, bookmask, kit, level)`                                   | :6447      |
| 9    | `LS_LEARN` set                                                        | message = `GotAbility` / `GotSong` / `GotSpell` by `SpellType`                                        | :6449–6462 |
| 10   | always                                                                | release the spell; `!explev` → `LSR_INVALID` (2)                                                      | :6463–6466 |
| 11   | a message was chosen                                                  | `DisplayConstantStringName(message, XPCHANGE, this)`                                                  | :6467–6469 |
| 12   | `LS_ADDXP` and not `LS_NOXP`                                          | `ShareXP(GetXPBonus(XP_LEARNSPELL, explev), SX_DIVIDE)`                                               | :6470–6474 |
| 13   | fall-through                                                          | `LSR_OK` (0)                                                                                          | :6475      |

Three of those rows are narrower than they look. The roll (step 4) runs
**only** above Normal difficulty, so an Easy/Default install learns every
scribable scroll; step 5 is skipped in 3E rules (`!third`) and whenever
`PrimaryType` is zero — which is how the oracle excludes BG1, whose spells
leave the field at 0, rather than by a game branch; and step 6 compares the
signed `int` roll against `Interface::GetIntelligenceBonus(0, value)`
(`Interface.cpp:3972`), the `intmod` learn-chance column, read at the
actor's current `GetStat(IE_INT)`. On the `LSR_FAILED` path upstream
returns without releasing the borrowed spell; the port releases it, which
is the one place the two differ (`:6438–6440,6463–6465`).

The item page offers the copy only when the item dict has the "read" bit, which needs
"Spell:Learn" resolved to its opcode (GUIScript.cpp:9200). `createGameDataServices`
supplies that lookup as `services.resolveEffect`; without it no scroll could be copied
(SCROLL-LEARN-1). One scroll is spent whether the roll succeeds or not.

Result codes (`Spellbook.h:39–46`): `LSR_OK` 0, `LSR_KNOWN` 1, `LSR_INVALID` 2,
`LSR_FAILED` 3; `LSR_STAT` 4, `LSR_LEVEL` 5 and `LSR_FULL` 6 are declared but
`Actor::LearnSpell` never returns them (`Spellbook::LearnSpell` returns a spell
level or 0, `Spellbook.cpp:458–499`, and the three exist for the GUI layer).
The learn-chance table is `intmod` via
`Interface::GetIntelligenceBonus(0, INT)` (the "learn chance" column).
The actor's cached difficulty — step 4's gate — is refreshed as a block:
the Nightmare/HOF arm, the slider offset (`++diff`), then the story-mode
override, the clamp to Easy..Insane and the three `difficulty*Mod` columns
(`Actor.cpp:1591–1630`).

## Class and kit ability grants

`ApplyClab` reads attained level columns and skips star entries. In reapply mode,
the removal pass stops at `level - diff`, then the application pass reads through
`level`. `GA_` entries grant a memorized copy through `LearnSpell(LS_MEMO)`. In games
with `HAS_SPELLLIST`, class grants use the innate book unless the SPL is a song.
`AP_` applies a spell or removes its effects by source. The three-character
prefix comparison is case-insensitive (`Actor.cpp:533–606,816–827`,
`ie_types.h:103`, `CString.h:203–209`).

Each spellbook sets its innate mask when constructed. Classic games use book
type 2 and IWD2 uses type 8. A learned innate increases the page's slot counts
and can be memorized even when all nominal slots are full. Removing a known
spell by resource name invalidates the cast list after updating the page
(`Spellbook.cpp:28–40,428–443,541–547,745–761`).

GemRB's BG2 character generation reads the base class or kit CLAB through
`ResolveClassAbilities`, then grants `GA_` and bare `SPIN` abilities through the
GUI's learn-or-memorize wrapper (`GUIScripts/bg2/CharGenEnd.py:48`, `GUICommon.py:137–205`,
`Spellbook.py:871–891`). Level-up writes the level stats (`LevelUp.py:462–469`) and relies on
the core post-change functions to apply the kit: `LevelUp.py:163` explicitly assigns class abilities to the core, so the kit arrives through the callbacks
(`Actor.cpp:951–1046,1533–1559`). The shared `IE_LEVEL`, `IE_LEVEL2` and `IE_LEVEL3`
callbacks use the same path as fighter, mage and thief in IWD2
(`ie_stats.h:254–255,290–293`). They update the active class level sum and fist.
An actual level change calls `ApplyKit` with the level difference. Derived-stat
initialization supplies equal values and skips the grant. The class callback
resets the multiclass mask and refreshes the button row and spontaneous book
(`Actor.cpp:1048–1094`).

The provisional character generator applies its starting CLAB explicitly.
Subsequent level-up uses the actor callbacks, including for direct stat writes.
Dual-classing removes the former CLAB and stages the level slots before
changing `IE_CLASS`. The final level write grants the new abilities once
through the same callback. The port uses this grant in place of the separate
GUI grant in `DualClass.py:174–177`. Thief-to-fighter and Cavalier tests exercise
the real demo tables. The IWD2-specific level branches use synthetic tests.

Dual Class confirmation clears the former priest book across levels 1–7
before granting any new priest spells. Back from a pending mage choice clears
the level-one wizard page. The shared removal helper works backward through
each selected page, removing known entries by identity and resetting each
page's slot count when requested. The optional priest mask protects spells
outside the former caster's list or excluded by the supplied mask
(`DualClass.py:168–185,274–287`, `Spellbook.py:791–869`,
`Spellbook.cpp:373–389`).

The Dual Class confirmation carries the new-mage flag from the picker
to the final switch. The level-one wizard slots survive when the new
class casts wizard spells. Back from proficiencies or skills clears
Done until the required picks are made again
(`DualClass.py:159–172,274–287,515–538`).

The BG2/EE Dual Class mage path opens `GUIREC:8` before assigning wizard
slots. The memorization table gates availability, while the corresponding
learning table gives the pick budget from the old and new character levels.
The picker lists unlearned arcane spells, including locked opposition
spells. Alignment and kit usability govern exclusion, specialist spell
marks and the last required specialist pick. The scrollbar advances in
five-spell rows. Done learns the selected spells in resource order,
advances to the next budgeted page, and closes after the final page
(`DualClass.py:511–519`, `LUSpellSelection.py:51–394,510–654,726–778`,
`Spellbook.py:518–555,919–936`).

At a BG2:EE level-up the page shows the game's own sentences: 55488 for a
sorcerer and 55489 for a new mage. GemRB shows character creation's 17250,
which speaks of a "Pick For Me" button this page does not have (LUHINT-1).
The blank plate where that button would be (control 43) is hidden, here and
on the high-level ability page (HLA-SPARE-1).

Level Up presents its main modal first, then opens that picker for a
class with the spontaneous-book bit when total wizard slots increase.
`SPLSRCKN` determines the actual known-spell gain across the old and new
character levels, so a slots-only increase can leave the main window in
front. Prepared specialist mages gain one slot at each castable level
without opening the picker. Opening Level Up prepares HP, saves, THAC0,
and lore. Done saves the picks, writes the class levels and their CLAB
callbacks, then saves spell slots. After the modal closes, the portraits
refresh before the Record description in `WIN_TOP`
(`LevelUp.py:260–268,449–489,594–636`, `Spellbook.py:704–717,919–936`).

The Records button prepares and presents Level Up in the same input
dispatch. The header uses the selected character's short display name
(`LevelUp.py:52–90,148–173`, `GUIScript.cpp:5470–5485`). Escape is
bound to Done and leaves the window open while picks are outstanding.
Once the picks are spent, it applies the prepared gains
(`LevelUp.py:72–78,285–307,449–489`).

The Level Up news uses base stats, with the reactivation heading when
the active level crosses the former class. It reports the actual
proficiency and skill budgets from their pickers. Spell-slot gains
precede backstab and Lay on Hands, then HP, lore and skill points.
Backstab reads the thief table and requires a base multiplier greater
than one. Lay on Hands reads the old and new table entries only when
the actor knows `SPCL211` (`LevelUp.py:86–91,235–255,310–445`).

Quick spell buttons store a resource reference and a book-type mask.
`SpellCast` mode `-2` resolves that pair against the ready spell list
and uses its memorized slot for targeting. The quick button cannot
fall through to another spell when its assigned spell is depleted
(`GUIScript.cpp:11236–11247,11271–11290`,
`Spellbook.cpp:981–998,1084–1099`).

The former dual class reactivates when the new level moves from at or below
the former level to above it. The authored Level Up pass runs after saving spell
slots. It forces the class callback, compares the original and current
proficiencies, THAC0 and saves, and restores the former class's casting
slots. A former priest class also relearns eligible spells for the levels
its spell table grants (`LevelUp.py:479–484,506–592`).
BG2 and BG2:EE restore the higher proficiency through the permanent
after-bonuses Proficiency effect. THAC0 changes go through the actor's
ToHit object (`GUIScript.cpp:223–232,11810–11845`, `FXOpcodes.cpp:6741–6751`).

## High-level ability picks

With Throne of Bhaal data present, Level Up counts new levels starting at
each class's `lunumab` threshold. Every component of a multiclass must meet
its threshold. The sum is divided by the class rate. Done is gated by
the pending high-level ability picks as well as skills and proficiencies.
The picker uses the authored `GUIREC:8` grid. With fewer than 25 abilities
the 25th slot is hidden instead of standing empty (HLA-SPARE-1). A longer list
has [a scroll bar beside its icons](#the-icons-of-a-picker-scroll-gridbar-1)
(`LevelUp.py:192–232,285–308,492–504`, `LUHLASelection.py:29–88`).

`luabbr` resolves the class or kit's ability table. Level ranges, alignment,
prior HLA effects, prerequisites and exclusions control eligibility.
Within the picker, choices immediately affect prerequisites and
exclusions, and a selected prerequisite cannot be refunded while another
pick uses it. Done applies `AP_` spells or learns and memorizes `GA_`
spells, then records each pick with a permanent HLA effect
(`LUHLASelection.py:92–129,190–239,278–424`,
`Spellbook.py:871–891`, `GUIScript.cpp:11810–11845`).

The cleric table controls divine slot growth when both cleric and druid
casting are present. The learning pass still visits every divine class
for each castable spell level. This preserves both lists for a
cleric/ranger even when the ranger table grants no new slots. Both divine
and arcane learning use the alignment exclusion bits read from the
`aligns` table. Numeric table search accepts the authored hexadecimal
alignment codes (`LevelUp.py:637–692`, `Spellbook.py:518–521,603–634`,
`2DAImporter.cpp:158–168`).

The kit lookup first tests any overlapping `UNUSABLE` bits in the class
passed by the level callback (`Actor.cpp:627–651,974–990,2122–2132`). On the
tested BG2:EE data, the fighter list contains an all-bits Grizzly Bear row.
That row can capture a Cavalier mask passed through the shared fighter
callback, causing `ApplyKit` to use the base paladin CLAB
(`Actor.cpp:805–811`). The port retains GemRB's lookup order.

## Erase, and the index it removes (SPBK-1, recorded r2103)

`OpenMageSpellRemoveWindow` takes the **book** index and hands it to `GemRB.RemoveSpell(globalID, type,
level, Index)`, whose `Index` indexes `spellbook.GetKnownSpell(type, level, index)`
(`GUIScript.cpp:8632–8656`). The oracle's window stores the **display** position instead
(`GUIMG.py:203–218`: sort by name, then `spell['CurrentIndex'] = i`) and passes that on, so on
BG2/BGEE — the only games that sort — GemRB erases the spell at the clicked _position_, not the clicked
spell. The port stores the book index (`GUIMG.js`'s `CurrentIndex: knownSpells[i][1]`), i.e. it erases
the spell the player picked. This is a **kept deviation** with a player-visible justification (the
oracle's version is a defect on sorted lists), recorded here, in the ledger and in `decisions.md` per
rule 25; `gui-spellbook-window.test.js` pins the behaviour ("Erase removes the displayed spell").

**`GetMemorizedSpells` keeps the CRE's bytes** (`Spellbook.py:143–148`): the resref is _not_ folded to
lower case, because the aggregated list is compared against `contingx`'s exclusions by resref and the
CRE carries the engine's own case (SPBK-2, fixed r2103).

## Port

The engine ports the subsystem this page describes:
`packages/engine/src/core/Spellbook.js` (`learnSpell`, `Spellbook.cpp:458–499`,
with book types, levels and memorization) and `core/Scriptable/Actor.js`
(`LearnSpell` with the Intelligence learn chance from
`GameData.getIntelligenceBonus`, and `getBookMask`, `Actor.cpp:11367–11377`).
The op 147 handler in `plugins/FXOpcodes/handlers.js` is the thin wrapper over
`LearnSpell` that upstream has: it passes `fx.Parameter1 ^ LS_STATS`, so the
chance-to-learn roll is **on** unless the caller sets the `LS_STATS` bit itself,
and it always returns `FX_NOT_APPLIED`. The
[executable test](../../test/magic/spellbook-and-learning.test.js) pins the
flag and result-code numbers, that XOR as a literal vector, the memorized-spell
no-op with its `LS_MEMO` escape, innate auto-memo, the four difficulty/`intmod`
thresholds including the specialist ±15 with its BG2-only guard, the
`bookmask == -1 → GetBookMask()` substitution, the `freeSpell` release on both
the failure and the success path, and the message/XOR XP guard. The retired `@grb/sim` kept a simplified
known-resref array (`actor.spells`) with none of these, which is why older
rounds recorded this section as a port gap.

## Charging and sorcerer memory (Spellbook.cpp)

The memorized-spell restock family, ported round 656 (Batch 279) and pinned by
`batch279-spellbook-charging.test.js`:

- `ChargeSpell` has two overloads (`Spellbook.cpp:906–923`). The record form sets
  `Flags = 1` (usable) and calls `ClearSpellInfo()`, returning true. The
  resref+type form charges the **first** matching memorized spell on each page of
  that type — the inner `break` stops at the first per page, other pages are still
  scanned. The JS port merges them by first-arg type.
- `CreateSorcererMemory(type)` (`Spellbook.cpp:839–850`) rebuilds a sorcerer-style
  page: clear `memorizedSpells`, then for each known spell memorize
  `SlotCountWithBonus` usable copies. The sorcerer bit lets `MemorizeSpell` exceed
  the normal slot cap, so the page ends with `knownSpells × SlotCountWithBonus`
  entries.
- `ChargeAllSpells()` (`Spellbook.cpp:852–868`) walks every book type with a doubling
  bitmask `j` (1,2,4,…): a sorcerer-like page (`sorcerer & j`) is rebuilt via
  `CreateSorcererMemory`, otherwise every memorized spell is charged.
- `FindUnchargedSpell(type, level)` (`Spellbook.cpp:814–836`) returns the first
  memorized spell with `Flags == 0` (depleted). **`type` is an exclusion bitmask** —
  set bits skip that book type; `level` is 1-based (`level - 1` vs the 0-based page
  `Level`), 0 meaning any level. Returns null when none.

**Discrepancy reconciled (round 657):** the JS `depleteSpell(record)` now calls
`clearSpellInfo()` like upstream (`Spellbook.cpp:925–933`); the earlier cite
(872–880) pointed at the wrong overload and was corrected.

## Book type and memorization cleanup (Spellbook.cpp)

The BG2 Mage book sorts the display by spell name and retains each
spell's index in the underlying book (GUIMG.py:200–219). Erase confirms
the selected actor, level, and spell against that index before passing it
to RemoveSpell (GUIMG.py:335–364,410–418, GUIScript.cpp:8632–8653).
Mage and Priest spell descriptions draw the spell's memorized icon
through the resource name exposed by GetSpell (GUIScript.cpp:8398).

Ported round 657 (Batch 280), pinned by `batch280-spellbook-booktype.test.js`:

- `SetBookType(bt)` (`Spellbook.cpp:445–448`) OR-accumulates the `sorcerer`
  bitmask, marking book types as sorcerer-style (spontaneous casting).
- `RemoveMemorization(sm, resRef)` (`Spellbook.cpp:361–370`) erases every
  memorized copy of a resref from one page; known spells are untouched.
- `ReleaseMemory()` (`Spellbook.cpp:57–60`, static) resets the `SBInitialized`
  latch so `InitializeSpellbook` re-runs (e.g. on game switch). The JS port keeps
  it static, matching `Spellbook.h:153`.

## DepleteSpell — the DrainSpells path (Spellbook.cpp)

Ported round 658 (Batch 281), pinned by `batch281-spellbook-deplete.test.js`:

- `DepleteSpell(int type)` (`Spellbook.cpp:872–891`) depletes the **highest-level
  charged** spell of a book type: it scans levels downward (`GetSpellLevelCount`
  → 0) and, within a page, the first charged memorized spell (via the record
  overload). For sorcerer types it then runs `DepleteLevel(sm, resRef)`, which
  also depletes one charged copy of each _other_ resref on the page. Returns true
  when a spell was depleted, false when none. The JS port merges it with the
  record overload by first-arg type.
- The only upstream caller is `fx_drain_spells` (op `0xf4`, `FXOpcodes.cpp:7023–7033`):
  it loops `Parameter1` times calling `DepleteSpell(type)` (priest if `Parameter2`
  else wizard), breaking when nothing is left.

## What this page has re-derived, and what it has not

The core half — the `LS_*` flags and `LSR_*` codes, `Actor::LearnSpell` row by
row, the SPL description offsets, and the `Spellbook.cpp` charging, sorcerer
memory, cleanup and depletion calls — is derived from the oracle in this pass
and pinned by the chapter test plus the `batch279`/`batch280`/`batch281` files.
The `SetupSpellLevels` slot arithmetic is now derived as well: read against
`Spellbook.py:640–675,938–943` and pinned by
[`spellbook-and-learning.chargen.test.js`](../../test/magic/spellbook-and-learning.chargen.test.js)
through the port's `getPriestSpellTable`/`setupSpellLevels`. The rest of the
GUI-script half — the `CharGen`/`LevelUp`/`DualClass` call chains above
(`GUIScripts/bg2/CharGenEnd.py:48`, `GUICommon.py:137–205`, `Spellbook.py:871–891`,
`LevelUp.py:163` (core handles class abilities), `:462–469`), `GUIMG.py`/`GUIPR.py` beyond what
[casting-window](casting-window.md) pins, and the `GUIScript.cpp` quick-button
and Records paths — is **not** re-derived: those paragraphs are line claims
about `GUIScripts/*.py` and their ported mirrors in
`packages/engine/src/GUIScripts/`, and no test drives them. What would make them
checkable: a CharGen scene that owns a real `Spellbook` and walks
`CharGenEnd`→`GUICommon`→`Spellbook` the way the `.py` does, plus a `GUIScript`
quick-button/Records fixture; neither exists yet, and the `.py` itself is never
executed by this tree. Treat their cites as unverified until such a pass reads
them against the oracle the way the `Actor::LearnSpell` table above now is.

## The picker's chargen limbs — five defects, fixed in r2096 (SPB-1…5)

The spell-selection UI (`GUIScripts/LUSpellSelection.py` ↔
`GUIScripts/LUSpellSelection.js`) was audited with the shipped `GUICG.chu` in hand
(read-only boot of BG2:EE, window 7 parsed, 13 ids resolved). `core/Spellbook.js`
came back clean — 44 probe assertions over 10 function groups, 0 mismatches, and
every cast-slot/casting-stance path read line by line — and so did
`Actor::LearnSpell` and the scribing helpers. **Five UI defects** were found, all
measured against real data and all P3/P4, none caught by the 24 pins as they stood:

- **SPB-1 (P3).** `UpdateScrollBar` (:228) compares the spell count against
  `ButtonCount` (24) **+ `ExtraSpellButtons()`** (:686 — one outside chargen, zero
  inside it), while the port compared against the _drawn_ count. A 25-spell
  chargen page therefore never scrolled and its 25th spell was unreachable;
  `extraCount` is measured from `ButtonCount`, and the level-up step is the
  five-wide row even on IWD2's six-wide grid (:238–241).
- **SPB-2 (P3).** The memorisation page must offer **only** what the learn pass put
  in `SpellBook` — `ShowKnownSpells` disables every other button, imageless and
  unpressable (:343–349). The port wired a handler to every refetched entry, so a
  never-learned spell spent the single memorisation point and then memorised
  nothing (`HasSpell(...) == -1`, :412).
- **SPB-3 (P4).** The memorisation page's hint is `17253` (:373); the port showed
  the learn page's `17250` (:473) on both.
- **SPB-4 (P3; replaced by GRIDBAR-1 below).** `NewScrollBarID` is 1000 everywhere except BG2:EE's _level-up_
  limb, which reassigns 40 (:136). On a BG2:EE chargen upstream's `GetControl(1000)`
  is null and `UpdateScrollBar` returns (:226–227); the port read control 40 — a
  real authored ScrollBar, range `[0,279]` — and scrolled a grid upstream cannot.
- **SPB-5 (P3; replaced by CGSPELL-1 below).** Classic Cancel is **29** with no game branch (:116–121). BG2:EE
  authors no 29, so upstream enables no cancel button and no Escape on that page;
  the port's `ee ? 42` was an invention presented as upstream's, and control 42 is a
  real button that wiped every known spell and jumped to `CharGen6`.

All five are fixed and pinned by `r2096-spellbook-chargen.test.js`, a scene that registers a
`GUICG` main window with the `ScriptEngine` (so `getWindow(0, "GUICG")` resolves and
`positionCharGenWin` runs), authors only the ids the shipped CHU really has, and drives
`openSpellsWindow(…, { chargen: true })` — the headless chargen scene the round-8 audit said was
missing. Three of its four cases fail against the pre-r2096 code (`SPB-1` scrollbar hidden at 25
spells, `SPB-4` control 40 resolved, `SPB-2/3` the never-learned entry pressable and the wrong
hint), so the law is exercised rather than asserted.

## The icons of a picker scroll (GRIDBAR-1)

Four deviations (rule 25) in the pages where spells and high-level abilities are picked. The first three count
for the Enhanced Editions only; their windows are laid out differently and upstream has no branch for it.

- **GRIDBAR-1.** `GUICG:7` and `GUIREC:8` author one scroll bar, 40, and it belongs to the description. Upstream
  scrolls the spells of a level-up with it (`LUSpellSelection.py:146`), puts the bar of the high-level abilities
  where the classic window has room, which is across the third column of icons (`LUHLASelection.py:79`), and has
  none in character creation (`LUSpellSelection.py:45`), so spells after the 24th were out of reach.
  `addGridScrollBar` (`GUIClasses.js`) adds one bar to all three, six pixels right of the last column and as high
  as the icons. The classic game keeps upstream's places.
- **CGSPELL-1.** The Back button of the spell page is control 42. Upstream asks for the classic 29
  (`LUSpellSelection.py:126–131`), so the button stood there blank and dead, and Escape did nothing. It now says
  Back and does what upstream's Cancel does: it forgets the picks and returns to `CharGen6`.
- **LISTTOP-1.** Upstream gives the upper end of the range as the first value (`LUSpellSelection.py:303–322`,
  `LUHLASelection.py:83`), so the page opened at its last row, and the range had one empty row too many. The lists
  open at the top and end with the last entry, in every edition. The same holds for the racial enemies
  (`GUICG15.py`) and the kits (`GUICG22.py`).

Pinned by `r2096-spellbook-chargen.test.js`, `gui-chargen-spells.test.js`, `gui-levelup.test.js`,
`gui-chargen-racial-enemy.test.js` and `chu-window-audit.test.js`.

## The memorisation refusal (r2114)

`Spellbook::MemorizeSpell` refuses when `SlotCountWithBonus <= memorizedSpells.size()` and the book
is not innate, unless it is a sorcerer page (`Spellbook.cpp:749–752`). The refusal returns `false`
and says nothing, while the only callers (`GUIMG.js:613`, `GUIPR.js:352`) act on `true` and show
nothing either — so a full level was invisible on screen _and_ in the dev console. The port now
logs it once per refusal as a marked rule-12 addition (`MEMO24-F1`). Everything else measured exact
in round 24: 120/120 memorisation cases (innate and sorcerer exclusions included), the rest
re-flagging the same records, the partial-rest `~0` mask no-op, the add/remove writes the picker
reads (65/65), level-up slot grants for mage/specialist/kit/cleric/druid/multi (52/52) and the GUI
capacity band reading the same `SlotCountWithBonus` the engine caps on (18/18).
[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round24-saveload-spellbook-travel-morale-2026-12-16.md) ·
[Pins](../../../engine/test/r2114-round24-pins.test.js)

## The sorcerer's page on BG2:EE (SORCBOOK-1)

**Port deviation.** `GUIMG` window 8 keeps the classic coordinates over new art. `GUIMG.py:116–119`
moves known-spell slots 1–12 onto the left page, on top of slots 13–18, and leaves the level caption
pale at the foot of the page and the casts left across the frame. The port lays the page out as the
mage's window 2: twelve slots a page, the caption above them in dark ink, and the count in the strip
below the book.

## Spellbook dialog ownership

The sequencer uses the party slot in P0 (FXOpcodes.cpp lines 6734–6742 and 7184–7190). An absent actor cancels the setup before the editor opens. On the unused GUIPR 5 removal path the callback refreshes the priest book after removing a known spell. This corrects the button argument inherited from GUIPR.py lines 310–320. The normal priest information dialog still offers no erase command. See r1627-guimg-sequencer.test.js and gui-spellbook-window.test.js.

GUIMG 7 disarms only the displayed effect. A stale selection cannot expire a replacement with matching parameters. The last matching effect releases its associated ability. This deviates from GUIMG.py lines 818–824 which always targets a contingency. The HUD and r1627-guimg-sequencer tests cover both opcodes.

On a shared (sorcerer) book, the GUIMG 8 known-spell buttons have no click action, and `onMageMemorizeSpell` refuses a shared book whose selection changed before the refresh. GUIMG.py line 216 binds the memorize action anyway, and Spellbook.cpp lines 746–761 accept the insert because charging the shared pool needs it, so each press added a spent copy (18 grew to 21 while the label still read 6/6). The engine operation is unchanged. Right-click still opens the spell information. See gui-spellbook-window.test.js.

## The book of Icewind Dale II (BOOKBACK-1, BOOKTOP-1, BOOKNAMES-1)

Arrows lead through the books of a hero with several classes, and a list of eight rows shows one level. **Port deviations (rule 25)**,
each as in the original: the left arrow reaches the first book, which upstream's test of `btn.Value` refused for its number 0. Another
book, level or kind of spell begins at the top of its list. The name of a spell does what its picture does, with both buttons of the
mouse. A hero without a book has dead arrows. [Tests](../../../engine/test/r2018-guispl-window.test.js)

## BG2:EE's book pages with a full book (round 120)

**Port deviation (owner directive, rule 25; BOOKROOM-1):** the page has 24 known-spell buttons and twelve
prepared slots. BG2:EE has 25 mage spells of level 3, and a cleric of level 20 with a wisdom of 23 has
thirteen slots of level 4. Upstream leaves the rest out. The port continues the known spells under the third
row, up to 40, and sets the prepared slots closer, up to 24. The row is centred on its paper.

**Port deviation (owner request, rule 25; BOOKROW-1):** upstream sets the row at 644. The paper runs from 649 to 699, so the slots, 54 high,
stand at 647 here, their middle on the middle of the paper.

**Port deviation (owner directive, rule 25; BOOKLABEL-1):** "Memorized" stands in the dark band over the
prepared row on both pages. Upstream deletes it from the mage's and leaves it pale on pale paper on the priest's.

**Port deviation (rule 25; SPELLPICK-1):** a file whose own level differs from its name's level is not a
choice when a mage learns. SPWI961 to SPWI965 are nameless parts of another spell, and hidespl.2da omits them.
