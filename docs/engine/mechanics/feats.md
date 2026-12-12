# Feats — the IE_FEATS bitfield (ported round 292)

GemRB: `includes/ie_feats.h` (the `Feat` enum), `core/Scriptable/Actor.cpp`
`HasFeat` / `SetFeat`. grb-js: `packages/sim/src/feats.js`.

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
  ported verbatim (a data table); the mechanics that consume individual feats
  (BlindFight's blind-attack gate, SnakeBlood/ResistPoison save bonuses, etc.) land
  with their respective subsystems.

## Modal integration

`setModal`'s LingeringSong limb (Actor.cpp:6588) now reads
`hasFeat(actor, FEAT.LingeringSong)` (the `actor.lingeringSong` boolean seam is kept
as a host convenience fallback). The turn-undead `GetPaladinLevel` and other
feat-gated mechanics can now read the bitfield instead of ad-hoc seams.

## Feat-consuming mechanics

- **BlindFight** (ported round 293): `dexterityACBonus` (combat.js) ports
  GetDexterityAC :2386 — `STATE_BLIND(0x40000)` negates the dex AC bonus unless
  `hasFeat(actor, FEAT.BlindFight)`. New STATE.BLIND.
- The 3ed save bonuses (SnakeBlood/ResistPoison, Actor.cpp:3329–3330) live in the
  IE_SAVEFORTITUDE branch — dead on BG2 (the classic 5 saves are used), unported.

## Tests

`packages/sim/test/feats.test.js` — 11 pins: unset feat false, set/clear, the
`>= count` refuse, the three-word span (LingeringSong=36 → FEATS2 bit 4),
cross-word non-collision, the modal LingeringSong reading the feat bitfield, and
the BlindFight blindness gate (sighted / blind / blind+BlindFight dex AC).
