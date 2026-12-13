# Feats — the IE_FEATS bitfield (ported round 292)

[Executable tests](../../../tests/characters/feats.test.js)

GemRB: `includes/ie_feats.h` (the `Feat` enum), `core/Scriptable/Actor.cpp`
`HasFeat` / `SetFeat`. grb-js: `Actor.hasFeat` / `Actor.setFeat` in
`packages/engine/src/core/Scriptable/Actor.js` (first ported in the retired
`packages/sim`).

## The bitfield law

Feats are a **96-bit bitfield** spread across three stats: `IE_FEATS1=131`,
`IE_FEATS2=132`, `IE_FEATS3=133` (ie_stats.h:394/396/398). Feat `N` lives in word
`N >> 5`, bit `N & 31`:

- `HasFeat(feat)`: `feat >= Feat::count(96)` → false; else
  `BaseStats[IE_FEATS1 + (feat >> 5)] & (1 << (feat & 31))`. Reads the **base**
  stat (the upstream reads `BaseStats`, not `Modified`).
- `SetFeat(feat, on)`: set/clear that bit in the base stat word.
- **The index is a `uint8_t`.** `Feat` is `enum class Feat : uint8_t` (ie_feats.h:12), and the
  BCS action and the Python binding both pass a `static_cast<Feat>(intParameter)`
  (`Actions.cpp:6988`, `GUIScript.cpp:10319`), so a value outside 0–255 wraps to its low byte
  **before** the range check: `-1` is feat 255 and out of range, while `-200` is feat 56 and a real
  feat (word 1, bit 24). A clamp would turn `-200` into a silent no-op.

## The Feat enum

`FEAT` (feats.js) is the 0-indexed enum in header order (ie_feats.h:12–90): 75 named
feats, 0–74, plus `count = 96`. The order is alphabetical except that
`ArmourProficiency=3` precedes `ArmoredArcana=4`. Notable indices:
`BlindFight=6`, `ExtraTurning=23`, `ImprovedTurning=33`, `LingeringSong=36`,
`WildshapeShambler=74`. The full enum is ported verbatim (`includes/ie_feats.js`);
the mechanics that consume individual feats are listed below.

## Feat-consuming mechanics

- **LingeringSong:** the modal limb (`Actor.cpp:6588`) reads `hasFeat`.
- **BlindFight:** the Dexterity AC bonus is negated under `STATE_BLIND` unless the
  actor has BlindFight (`GetDexterityAC`, `Actor.cpp:2386`), and the feat also
  gates the concealment reroll in the attack roll.
- **SnakeBlood / ResistPoison:** +2 / +4 to the IWD2 Fortitude save
  (`Actor.cpp:3329–3330`), on the `IE_SAVEFORTITUDE` path that classic BG2 does
  not use.

## Tests

The chapter test builds a bare `BaseStats` array and calls the real
`Actor.prototype.hasFeat`/`setFeat`, so it pins the word/bit arithmetic, the
`Modified`-is-not-read rule and the `count` guard without constructing an actor.
The engine tests pin the same methods in situ:
`packages/engine/test/r1543-actor-skill-feat-cluster.test.js` pins `HasFeat`
(`Actor.cpp:10442–10450`), and `r1856-actor-unmentioned.test.js` pins `SetFeat`
(`Actor.cpp:10001–10011`) together with the `uint8_t` wrap of the index (found-issues FEAT-1).
