# Feats — the IE_FEATS bitfield (ported round 292)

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

## The Feat enum

`FEAT` (feats.js) is the alphabetical 0-indexed enum (ie_feats.h:12–90), 75 feats

- `count = 96`. Notable indices: `BlindFight=6`, `LingeringSong=36`,
  `ImprovedTurning=33`, `ExtraTurning=23`, `WildshapeShambler=74`. The full enum is
  ported verbatim (`includes/ie_feats.js`); the mechanics that consume
  individual feats are listed below.

## Feat-consuming mechanics

- **LingeringSong:** the modal limb (`Actor.cpp:6588`) reads `hasFeat`.
- **BlindFight:** the Dexterity AC bonus is negated under `STATE_BLIND` unless the
  actor has BlindFight (`GetDexterityAC`, `Actor.cpp:2386`), and the feat also
  gates the concealment reroll in the attack roll.
- **SnakeBlood / ResistPoison:** +2 / +4 to the IWD2 Fortitude save
  (`Actor.cpp:3329–3330`), on the `IE_SAVEFORTITUDE` path that classic BG2 does
  not use.

## Tests

`packages/engine/test/r1543-actor-skill-feat-cluster.test.js` pins `HasFeat`
(`Actor.cpp:10442–10450`) and `r1856-actor-unmentioned.test.js` pins `SetFeat`
(`Actor.cpp:10001–10011`).
