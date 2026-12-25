# Actor animation selection (stances, blocks, orientations, FLT)

[Executable tests](../../../tests/presentation/animation-stances.test.js) · [Per-type selection tables](../../../tests/presentation/animation-stances.types.test.js) · [Stance-entry gates](../../../tests/presentation/animation-stances.setstance.test.js) · [Avatar tables](avatar-selection.md) · [Draw order](draw-order.md) · [Gap: a live animation](#gap-a-live-animation)

> **2026-11-20:** the engine port of `CharAnimations::GetAnimation` /
> `SetupColors` and `Actor::Draw` (draw-move milestone 3) replaced the retired
> host's resolution (`sprites.js`).

The law for which BAM cycle a creature animates for a given stance and facing,
and how BAM cycle indices map to physical frames. Dug from `_refs_/gemrb-master`
on 2026-11-07 while fixing "creatures draw sprites of wrong actors / walk-cycle
while standing". The first port lived in the retired `apps/web/sprites.js` and
`packages/core` BAM decoder; the engine homes are `core/CharAnimations.js`,
`core/Avatars.js`, `core/AnimationFactory.js` and `plugins/BAMImporter/BAMImporter.js`.

## Stances

`IE_ANI_*` stance ids (`CharAnimations.h:31–51`, `MAX_ANIMS = 19`):
ATTACK 0, AWAKE 1, CAST 2, CONJURE 3, DAMAGE 4, DIE 5, HEAD_TURN 6, READY 7,
SHOOT 8, TWITCH 9, WALK 10, ATTACK_SLASH 11, ATTACK_BACKSLASH 12, ATTACK_JAB 13,
EMERGE 14, HIDE 15 (`IE_ANI_RUN` aliases 15 for PST), SLEEP 16, GET_UP 17,
PST_START 18. Note the same `IE_ANI_` prefix is reused for **animation types**
(`CharAnimations.h:54–83`) — a different dimension, see below.

Stance _entry_ is `Movable::SetStance` (`core/Scriptable/Movable.cpp:49–93`).
Four gates live there, and each one changes what the renderer is asked to play:

- a `REALLYDIED` actor in `TWITCH` or `DIE` refuses every stance but `TWITCH`
  (`:52–57`) — a corpse cannot be talked back into `READY`;
- a stance id at or above `MAX_ANIMS` falls back to `AWAKE` with an error
  (`:59–63`), so an out-of-range value never reaches the cycle tables;
- leaving `CONJURE` stops the casting sound, including the no-op re-set check
  `StanceID == CONJURE && StanceID != arg` (`:66–71`);
- an `ATTACK` request is not a stance the renderer ever sees: it is re-rolled
  out of 100 into `ATTACK_BACKSLASH`, `ATTACK_SLASH` or `ATTACK_JAB` by the two
  `AttackMovements` thresholds (`:75–84`), which is why the three attack
  variants above are the ones with cycle tables.

`SetStanceDirect` (`:44–47`) is the plain byte assignment behind them, and
`GetStance` (`core/Scriptable/Movable.h:159–162`) reads that byte. The port
mirrors all four gates and the armour sound (`core/Scriptable/Movable.js:233–265`);
[the stance-entry test](../../../tests/presentation/animation-stances.setstance.test.js)
pins each gate, including the 49/50 threshold boundary and the `TWITCH` bypass.
The view itself no longer picks a stance: the retired host's
`dead → DIE`, `moving → WALK`, else `READY` rule went with `apps/web/sprites.js`.
Spawn stance is READY (`Actor.cpp:10713` `SetStance(IE_ANI_READY)`).

## Once stances

Animations flagged `Animation::Flags::Once` hold their last frame instead of
looping (`CharAnimations.cpp:1030–1050`): DAMAGE, SLEEP, TWITCH, DIE, PST_START,
HEAD_TURN, CONJURE, SHOOT and the four attack stances (ATTACK, ATTACK_JAB,
ATTACK_SLASH, ATTACK_BACKSLASH) set `Once` at `:1043`; **EMERGE and GET_UP set
it too, together with `playReversed = true`** (`:1045–1049`) — so a get-up plays
its cycle backwards. WALK / READY / AWAKE / HIDE loop.
`core/CharAnimations.js` sets `AnimationFlags.Once` on the same stances; the set
is pinned by `packages/engine/test/charanimations-load.test.js` (which also
asserts the EMERGE reversal).

## Idle creatures

`HandleActorStance` (`core/Scriptable/Actor.cpp:8853–8880`) has two rules for the end of an idle movement: from AWAKE to HEAD_TURN once in 25
times, and from READY to AWAKE when nothing is left to do. Upstream asks it when a movement has ended (`core/Scriptable/Actor.cpp:7948`), but
AWAKE and READY loop, and a loop has no end (`core/Animation.cpp:116`). So neither rule ever runs: only the party looks around, by
`IdleActions` (`core/Scriptable/Actor.cpp:3872–3878`), and as every creature begins in READY, monsters and townspeople stand ready to fight, and the party does so for ever
after its first battle.

Port deviation (rule 25; IDLECYCLE-1): `Animation.looped` notes that a circle is complete, and `Actor.updateActorState` takes it as the end for these two
movements. READY stays while the party's combat counter runs, ten seconds after the last blow. Looking around has its sound
([audio](audio.md#creature-sounds-from-the-animations-files)). Test:
[`r1559-actor-updateactorstate.test.js`](../../../../packages/engine/test/r1559-actor-updateactorstate.test.js).

## Animation type: the per-race law lives in avatars.2da

GemRB does **not** infer any layout. Each actor has an animation _type_ from
its race row in `avatars.2da` (`CharAnimations::GetAnimType` reads
`AvatarTable[AvatarsRowNum].AnimationType`, `CharAnimations.cpp:248–252`).
`GetAnimResRef` switches on it (`CharAnimations.cpp:1248–1366`, the function is
`1244–1367`) and produces a
`(resRef suffix, cycle)` pair — one law per type: `IE_ANI_ONE_FILE` (1),
`IE_ANI_FOUR_FILES` (2), `IE_ANI_TWO_FILES` (3), `IE_ANI_CODE_MIRROR` (0),
`IE_ANI_TWENTYTWO` (6), `IE_ANI_BIRD` (7), `IE_ANI_NINE_FRAMES` (12), …
(`CharAnimations.h:54–76`), and errors on unknown types
(`CharAnimations.cpp:1365`). The loaded animation table is always
`Anims[stance][16 orientations]`; the type decides which orientation slots get
filled and whether the south half is mirrored via `ReduceToHalf` +
`NextOrientation` (`CharAnimations.cpp:1080–1146`).

The demo bundle ships **no avatars.2da**. GemRB's own `unhardcoded/` tables are
vendored under `packages/engine/src/data/unhardcoded/` (rule 2), and
`core/Avatars.js` ports the `GetAnimType`-equivalent row lookup and the
VHR2/LR/LR3/TWENTYTWO suffix laws ([avatar-selection.md](avatar-selection.md)).
The retired host's inference from the BAM cycle count (`bodyLayout`) is gone.

### ONE_FILE (the law most body files exhibit)

`Cycle = one_file[stance] * 16 + Orient` (`CharAnimations.cpp:1281`) with the
block table at `CharAnimations.cpp:1242`:

```
static const int one_file[MAX_ANIMS] = { 2, 1, 0, 0, 2, 3, 0, 1, 0, 4, 1, 0, 0, 0, 3, 1, 4, 4, 4 };
```

Read off that table, the stance→block grouping is: block 0 = CAST, CONJURE,
HEAD_TURN, SHOOT and the three attack _variants_ (SLASH, BACKSLASH, JAB);
block 1 = AWAKE, READY, WALK, HIDE; block 2 = **ATTACK and DAMAGE**; block 3 =
DIE, EMERGE; block 4 = TWITCH, SLEEP, GET_UP, PST_START. Plain ATTACK is block 2
— only its variants sit in block 0. **Standing monsters "glide" on walk art
because READY and WALK share block 1 — this is GemRB law, not a bug** (it looked
broken; it is correct). The whole table is pinned as a literal vector by
[the executable test](../../../tests/presentation/animation-stances.test.js),
together with the stance ids and the compass law below.

### The selection table for every other type

`one_file` is the only per-stance table that encodes _block numbers_; the other per-stance
tables (`StancePrefix`, `CyclePrefix`, `CycleOffset`, `:455–458`) only name NINE_FRAMES
files. Every other animation type computes its cycle inside its own `Add*Suffix`
(`CharAnimations.cpp:1406–2721`); which TYPE routes to which `Add*Suffix` is the dispatch
census in [avatar-selection.md](avatar-selection.md#full-dispatch-census--getanimresref-switch-charanimationscpp12481366),
not repeated here. The laws, as the
oracle writes them — each is pinned by
[`animation-stances.types.test.js`](../../../tests/presentation/animation-stances.types.test.js)
as a literal `(suffix, cycle)` per stance and facing:

| type (`AnimCode`) | cycle                                                                     | suffix / name                              | span                     |
| ----------------- | ------------------------------------------------------------------------- | ------------------------------------------ | ------------------------ |
| FOUR_FILES (2)    | `block + Orient/2`, blocks 0/8/16/24/32/40 by stance                      | `g2` (attack) or `g1`, `e` if `Orient > 9` | `:2369–2436`             |
| CODE_MIRROR (0)   | `SixteenToNine[Orient]` + 9/36/45/54/63/81 per stance                     | `ca`, `g11`–`g19`                          | `:1779–1885`             |
| CODE_MIRROR_2 (4) | `SixteenToNine[Orient]` + 9/18/27/36/45/54                                | `g1`, `g2`, `g11`–`g26`                    | `:1490–1566`             |
| FOUR_FRAMES (11)  | `SixteenToNine[Orient]` + 16/32/48/64                                     | `g1`/`g2`/`g3` + the part digit            | `:1640–1700`             |
| NINE_FRAMES (12)  | `SixteenToNine[Orient]` + `CycleOffset[stance]`                           | `StancePrefix`+part+`CyclePrefix`          | `:1766–1777`, `:455–458` |
| BIRD (7)          | `9 + SixteenToNine[Orient]` (cycles 9–17)                                 | unchanged                                  | `:1267`                  |
| FRAGMENT (13)     | `(AnimID−0x200)/0x10`, else `RAND(0,8)` for `0x100`, else `SixteenToFive` | unchanged                                  | `:1270–1278`             |
| TWO_FILES_4 (19)  | `0`                                                                       | `<base>g1`                                 | `:1308–1311`             |
| PST STAND (58)    | `SixteenToFive[Orient]`                                                   | `<base0>STD<base1..4>`                     | `:1355–1358`             |
| PST GHOST (57)    | `0`                                                                       | the avatar row's part prefix               | `:1359–1363`             |

Three consequences worth stating, because each is a place a re-implementation drifts:

- the four facing folds are **different** operations: `SixteenToNine` (`Orientation.h:55`)
  is the `o > 8 ? 16 − o : o` reflection used by the cycle formulas, `SixteenToFive`
  (`:56`) the 5-way squash, `ReduceToHalf` (`o & ~1`, `:69–72`) the 16→8 _pairing_ the
  loader uses, and `ReflectOrientation` (`o ^ 8`, `:75–78`) the east/west flip;
- FOUR_FILES appends `e` for `Orient > 9` (`:2431–2434`), so the same stance names two
  different files depending on facing;
- `CharAnimations.h:91–94` numbers the weapon types 1H 0, **2H 1**, 2W 2, and only 2H
  changes the VHR READY file (`g13` +27 instead of `g1` +9).

### Which orientation slots a type fills

`Anims[stance][orient]` always has 16 slots; the type decides how many are filled
(`CharAnimations.cpp:1080–1146`): the 16-orientation family (NINE_FRAMES, both
FOUR_FRAMES, BIRD, CODE_MIRROR/2/3, SIX_FILES, ONE_FILE, TWO_FILES_5, PST_GHOST) writes
`[Orient]` alone; the paired family (TWO_FILES, TWENTYTWO, TWO_FILES_2/3/3B/3C,
FOUR_FILES, FOUR_FILES_2, SIX_FILES_2, TWO_PIECE, FRAGMENT, PST_STAND) writes
`ReduceToHalf(Orient)` and `NextOrientation` of it; FOUR_FILES_3 pairs only WALK;
TWO_FILES_4 copies one animation into **all 19×16 slots**; and the PST animation types
pair every stance except WALK, RUN and PST_START. An unknown type errors
("Unknown animation type", `:1145`).

### Orientation storage families (demo-probed)

Body BAMs store fewer than 16 orientations for many races; facing 0–15 folds
onto the stored axis mirroring with the `o > 8 ? 16 − o : o` reflection — the
`SixteenToNine` table itself (`Orientation.h:55`); the loader's _pair_ fold is
`ReduceToHalf` (`o & ~1`, `:69–72`), a different operation.
Demo probe over all 208 body-like BAMs (per-cycle frame art present/absent):

- `16 orientations × 1..5 blocks` (48-cycle golems/mephits etc.),
- `9 orientations × 5..7 blocks` — the large-monster family (54 cycles:
  otyugh/elemental/genie `M*G1`/`M*E*`/`M*Y*`; 63 cycles: `MOTYG2` …).
  Probe evidence: art is confined to a 9-cycle block at cycles 9–17 = the
  block-1 (idle) block of the 9-orientation reading; an 18×3/21×3 reading
  would place the idle block on all-placeholder cycles and render invisible
  creatures,
- `8 orientations × 3` (24 cycles, `MOGMG2`),
- `1 cycle` single-loop bodies (`MMSTG1`), orientation-agnostic.

The retired web host inferred these families from the cycle count
(`bodyLayout`: first divisor from `[16, 9, 8, 5, 2, 1]` leaving 1–7 blocks).
The engine takes the layout from the `avatars.2da` TYPE through
`CharAnimations` instead, so the probe stands as data evidence only.

### Empty placeholder cycles

Monster families ship empty placeholder frames for stances they don't animate
(e.g. `MOTYG1` cycles 18–53; `MOTYG2` has art in block 0 only). GemRB selects
the placeholder cycle and draws nothing (`AnimationFactory::GetCycle`,
`AnimationFactory.cpp:26–38`). The engine's `AnimationFactory.getCycle` does the
same: an empty cycle returns no animation. (The retired web host fell back to the
first block with real art instead.)

## FLT: BAM V1 cycle indices are **logical** slots, not frame indices

Root cause of "creatures use sprites from other banks". In BAM V1 a cycle's
`firstFrame` indexes a **Frame Lookup Table**, not the physical frame array:

- `BAMImporter::CacheFLT` allocates `max(FirstFrame + FramesCount)` entries
  over all cycles at `FLTOffset` and reads `index_t` entries
  (`BAMImporter.cpp:233–247`); `index_t = uint16_t` (`Animation.h:23`).
- `AnimationFactory::GetCycle`/`GetFrame` resolve `frames[FLTable[i]]`
  (`AnimationFactory.cpp:36` and :54) — the frames array is _permuted_ via the
  table.
- BAM V2 has no FLT: identity mapping (`BAMImporter.cpp:263–266`).

Consequences for parsing: `logicalFrameCount = flt.length` (can exceed
`frames.length`), and every cycle/frame access must resolve
`physical = flt[logical]`. Example: `MOGMG1` has 150 physical frames but 444
logical slots (FLT = 888 B at offset 3040); before the fix, cycle ranges were
validated against the physical array and pointed into unrelated frames — wrong
sprites, wrong "banks". `Bam.decodeFrameIndices` resolves the lookup for
direct frame extraction. The runtime factory decodes each physical frame once
and stores the FLT alongside those sprites (`BAMImporter.cpp:250–274`).

BG2:EE's `NBEGHG1E` has ten lookup entries with the value `0xffff`.
GemRB's `AnimationFactory` directly indexes the physical sprite array
(`AnimationFactory.cpp:36,54`). The JavaScript factory returns an empty
sprite for an index outside that array and retains the slot in the cycle so
its duration stays the same.

Deviation: if the FLT offset is 0 or the table runs past EOF, GemRB.js treats it
as identity instead of reading garbage.

## Orientation: facing is **clockwise from south through the west**

Every orientation value in the engine is a GemRB `orient_t` (`Orientation.h:16–45`):
**S = 0, W = 4, N = 8, E = 12**, the intermediate sectors proceeding
**clockwise through the west half** — SSW 1, SW 2, WSW 3, WNW 5, NW 6, NNW 7,
NNE 9, NE 10, ENE 11, ESE 13, SE 14, SSE 15. `ClampToOrientation(i)` is `i & 15` (`Orientation.h:63–66`; port
`clampToOrientation`, `Orientation.js:51`), and `ReflectOrientation(o)` is `o ^ 8`
(`Orientation.h:75–78`; port `reflectOrientation`, `Orientation.js:57`).

`packages/engine/src/core/Orientation.js` is the single home, a port of
`Orientation.h` (frozen `Orient`, `MAX_ORIENT = 0x10`, `clampToOrientation`,
`reflectOrientation`, `getOrient`, `getNextFace`):

- Every facing writer goes through `getOrient(dx, dy)`: the movement law sets
  facing from the old→new displacement of every committed step
  (`Movable.cpp:540,614`; `Movable.js` keeps upstream's slow turn through
  `NewOrientation`), script `Attack`/`FaceObject` face the target via
  `actor->SetOrientation(actor->Pos, target->Pos, false)` (`Actions.cpp:1833`), spell facing, ARE spawn placement (ARE /
  CRE / BCS orientation values **pass through raw** — they already store the
  enum).
- The renderer indexes BAM sector arrays by the enum **directly**
  (`GetOrientation` → cycle block, `CharAnimations.cpp:1281`); there is no
  conversion layer anywhere in the port.
- History (round 77): our pre-fix formula `round(atan2(dx, −dy) / 22.5) % 16`
  equals the correct value `^ 8` — every actor faced **180° opposite** its
  motion, which the user saw as "always fighting with the back of the
  enemy". The retired sim's `orientation.test.js` pinned the `^ 8` regression;
  the engine's `r1361-orientation.test.js` pins the `Orientation.h` helpers.
- Non-actor `atan2` callers (pathfinder bearing `orient8()`, goal/projectile
  aim angles) are bearing math, not `facing` — intentionally not converted.

## Harness

`apps/game/harness/sprites.html?game=/game` loads any BAM, shows its cycles and
frames and animates a selected cycle (type a resref such as `MIMPG1`).
`Actor::GetNextAnimation`/`GetPrevAnimation`/`GetNextStance` (`Actor.cpp:6343–6361`,
`:6396–6403`) are the developer cycling keys (`GameControl.cpp:926,1049,1109`: keys `a`, `s`, `z`): the first two walk the
avatars.2da rows and `GetNextStance` cycles a static stance counter; none of them selects a cycle
for the renderer. The
retired `apps/web/anim-harness.html` and its e2e suite, which swept whole
creature bundles, were archived with the old host.

## Gap: a live animation

The tests pin the tables and the arithmetic (stance ids, the ONE_FILE block table, the
per-type `(suffix, cycle)` table of §"The selection table for every other type", the
compass helpers). They do not animate: which BAM a creature actually loads, whether a cycle
is empty, and the FLT resolution are `AnimationFactory`/BAM data paths, exercised by
`packages/engine/test/charanimations-load.test.js` and
`charanimations-lrsuffix.test.js` against synthetic factories. Nor do they pin §"Which
orientation slots a type fills": that needs a synthetic factory driven through
`getAnimation` for each type, which no test does today (the load test checks the `Once` set
and one slot). The demo-probed orientation _families_ in this page (`16×1..5`, `9×5..7`,
`8×3`, single-loop) are data measurements of stock BAMs, not engine laws — they cannot be
pinned without the game data.
