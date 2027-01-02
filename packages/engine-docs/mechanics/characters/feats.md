# Feats — the IE_FEATS bitfield (ported round 292)

[Executable tests](../../test/characters/feats.test.js) · [Index wrap](../../test/characters/feats.wrap.test.js) · [The BlindFight Dexterity gate](../../test/characters/feats.dexterity.test.js) · [The Python spellings](../../test/characters/feats.python.test.js) · [The IWD2 save bonuses](../../test/characters/feats.saves.test.js)

GemRB: `includes/ie_feats.h` (the `Feat` enum), `core/Scriptable/Actor.cpp`
`HasFeat` / `SetFeat` / `SetFeatValue` / `GetFeat`. GemRB.js: `Actor.hasFeat` /
`Actor.setFeat` / `setFeatValue` / `getFeat` in
`packages/engine/src/core/Scriptable/Actor.js` (first ported in the retired
`packages/sim`).

**IWD2 only.** Feats are an Icewind Dale II concept: the only reader of the
three stat words from game data is `CREImporter::GetActorIWD2` (`:1522–1524`,
reached only for `CREVersion::V2_2` at `:901–903`), and the BCS action that
grants one is `SetFeatValue` (`Actions.cpp:7016–7020`). BG/BG2 CREs never carry
them, so on BG2 every feat gate reads a zero word. The GemRB.js CRE importer
decodes only the `CRE V1.0` signature (`creVersionFromSignature`,
`plugins/CREImporter/CREImporter.js:1802–1813`, pinned by `cre-v2-2.test.js`),
so in this port feats can only be set by hand (`setFeatValue`) — no demo area
can boot an actor that has one. That is why the pins below use a bare stat array, not a
CRE fixture.

## The bitfield law

Feats are a **96-bit bitfield** spread across three stats: `IE_FEATS1=131`,
`IE_FEATS2=132`, `IE_FEATS3=133` (ie_stats.h:394/396/398). Feat `N` lives in word
`N >> 5`, bit `N & 31`:

- `HasFeat(feat)`: `feat >= Feat::count(96)` → false; else
  `BaseStats[IE_FEATS1 + (feat >> 5)] & (1 << (feat & 31))`. Reads the **base**
  stat (the upstream reads `BaseStats`, not `Modified`).
- `SetFeat(feat, on)`: set/clear that bit in the base stat word.
- **The index is a `uint8_t`.** `Feat` is `enum class Feat : uint8_t` (ie_feats.h:12), and the
  BCS action passes `static_cast<Feat>(parameters->int0Parameter)`
  (`Actions.cpp:7016`) and the Python binding parses straight into a `Feat`
  variable (`plugins/GUIScript/GUIScript.cpp:10331–10336`), so a value outside 0–255 wraps to its low byte
  **before** the range check: `-1` is feat 255 and out of range, while `-200` is feat 56 and a real
  feat (word 1, bit 24). A clamp would turn `-200` into a silent no-op. The
  [index-wrap test](../../test/characters/feats.wrap.test.js) pins that
  pair on all four accessors, `hasFeat` included (FEAT-2 fixed 2026-12-14: it was
  the one method that checked the raw index, so `hasFeat(-200)` read `undefined`
  past the first feats word and answered false where upstream narrows to 56).

## Who may take a feat

The requirements stand in `featreq.2da`, a table of GemRB, because the original has them in its code. `IsFeatUsable`
(`GUIScripts/iwd2/Feats.py:34–75`) asks the engine for each row.

**Port deviation (FEATREQ-1).** For seven feats the table contradicts the text the game shows, and the port follows the text:

| Feats                                                        | Text                                                                                                                 | `featreq.2da`                   |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Aegis of Rime, Aqua Mortis, Scion of Storms, Spirit of Flame | able to cast 4th level spells: bard 11, cleric, druid and wizard 7, sorcerer 8, paladin and ranger 15; Spellcraft 10 | wizard or sorcerer 7            |
| Armored Arcana                                               | able to cast arcane spells                                                                                           | no bards                        |
| Heretic's Bane                                               | able to cast divine spells, attack bonus 4                                                                           | cleric, or paladin from level 3 |
| Combat Casting                                               | for spells cast in combat                                                                                            | everybody                       |

Spell Focus and Spell Penetration have no requirement, in the original neither.

## The Feat enum

`Feat` (`includes/ie_feats.js`) is the 0-indexed enum in header order (ie_feats.h:12–90): 75 named
feats, 0–74, plus `count = 96`. The order is alphabetical except that
`ArmourProficiency=3` precedes `ArmoredArcana=4`. Notable indices:
`BlindFight=6`, `ExtraTurning=23`, `ImprovedTurning=33`, `LingeringSong=36`,
`WildshapeShambler=74`. The full enum is ported verbatim (`includes/ie_feats.js`);
the mechanics that consume individual feats are listed below.

Port deviation (rule 25; SHAPEBOOK-1): the three wild shapes that feats give (boar, panther, shambling mound) are learned in the book of shapes, as in
the original game. Upstream learns them as innate abilities, which `LISTINNT.2DA` does not list, so a saved game lost them.

The same file carries the **Python spelling** the IWD2 GUI scripts import, `FEAT`
(`GUIScripts/ie_feats.py`, 75 `FEAT_*` rows from `FEAT_AEGIS_OF_RIME = 0`). Both
tables were measured against the oracle: 75 names each, no extra or missing member,
and every pair agrees on its value. They are not related by one rule —
`ie_feats.h` says `SpellFocusEnchant` (60) where the Python says
`FEAT_SPELL_FOCUS_ENCHANTMENT`; the mechanical form `FEAT_SPELL_FOCUS_ENCHANT`
exists on neither side. [The spelling test](../../test/characters/feats.python.test.js)
pins the 75 Python pairs, the value bijection between the two tables, that one
irregular pair and `count = 96`.

## Feat-consuming mechanics

- **LingeringSong:** the modal limb (`Actor.cpp:6628`) reads `hasFeat`.
- **BlindFight:** the Dexterity AC bonus is negated under `STATE_BLIND` unless the
  actor has BlindFight (`GetDexterityAC`, `Actor.cpp:2389`) — **third-edition
  path only**: the `!third` early return at `:2370–2372` skips the gate, so on BG2
  the feat is inert here (port `getDexterityAC`, `Actor.js:2542–2544` returns
  before `:2334`). The feat also gates the concealment reroll in the attack roll
  (`:7528`) and the blindness opcode (`FXOpcodes.cpp:3105`).
- **SnakeBlood / ResistPoison:** +2 / +4 to the IWD2 Fortitude save
  (`Actor.cpp:3337–3340`, the dwarf's +2 sits at `:3338`), on the
  `IE_SAVEFORTITUDE` path that classic BG2 does not use.

## Tests

The chapter test builds a bare `BaseStats` array and calls the real
`Actor.prototype.hasFeat`/`setFeat`, so it pins the word/bit arithmetic, the
`Modified`-is-not-read rule and the `count` guard without constructing an actor.
[The index-wrap sibling](../../test/characters/feats.wrap.test.js) pins the
`uint8_t` narrowing (`-200` → feat 56, `-1`/`160`/`96` → out of range),
`setFeatValue`'s `featMax` clamp and its `featStats` write, and `getFeat`'s
"MULTIPLE feat answers its stat, not 1". The engine tests pin the same methods in situ:
`packages/engine/test/r1543-actor-skill-feat-cluster.test.js` pins `HasFeat`
(`Actor.cpp:10516–10524`), and `r1856-actor-unmentioned.test.js` pins `SetFeat`
(`Actor.cpp:10075–10085`) together with the `uint8_t` wrap of the index (found-issues FEAT-1).
[The Dexterity-AC sibling](../../test/characters/feats.dexterity.test.js) pins
the BlindFight gate itself: 2e ignores the feat, and 3e restores the Dexterity
bonus only when the bit is set.
