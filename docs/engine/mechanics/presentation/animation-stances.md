# Actor animation selection (stances, blocks, orientations, FLT)

[Executable tests](../../../tests/presentation/animation-stances.test.js) · [Avatar tables](avatar-selection.md) · [Draw order](draw-order.md) · [Gap: a live animation](#gap-a-live-animation)

> **2026-11-20:** the engine port of `CharAnimations::GetAnimation` /
> `SetupColors` and `Actor::Draw` (draw-move milestone 3) replaced the retired
> host's resolution (`sprites.js`).

The law for which BAM cycle a creature animates for a given stance and facing,
and how BAM cycle indices map to physical frames. Dug from `_blobs_/gemrb-master`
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

View-side stance rule (our port): `dead → DIE`, else `moving → WALK`, else
READY; dead actors hold `LastFrame()`. Spawn stance is READY
(`Actor.cpp:10713` `SetStance(IE_ANI_READY)`).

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
`NextOrientation` (`CharAnimations.cpp:1080–1140`).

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

### Orientation storage families (demo-probed)

Body BAMs store fewer than 16 orientations for many races; facing 0–15 folds
onto the stored axis mirroring like `ReduceToHalf` (`o > 8 ? 16 − o : o`,
`Orientation.h:69`; related 16→9 and 16→5 tables `Orientation.h:55–56`).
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

Deviation: if the FLT offset is 0 or the table runs past EOF, grb-js treats it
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
  (`Movable.cpp:540`; `Movable.js` keeps upstream's slow turn through
  `NewOrientation`), script `Attack`/`FaceObject` face the target via
  `faceTarget` (`Actions.cpp:4484`), spell facing, ARE spawn placement (ARE /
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
frames and animates a selected cycle (type a resref such as `MIMPG1`). The
retired `apps/web/anim-harness.html` and its e2e suite, which swept whole
creature bundles, were archived with the old host.

## Gap: a live animation

The test pins the tables and the arithmetic (stance ids, the ONE_FILE block
table through `getAnimResRef`, the compass helpers). It does not animate: which
BAM a creature actually loads, whether a cycle is empty, and the FLT resolution
are `AnimationFactory`/BAM data paths, exercised by
`packages/engine/test/charanimations-load.test.js` and
`charanimations-lrsuffix.test.js` against synthetic factories. The demo-probed
orientation _families_ in this page (`16×1..5`, `9×5..7`, `8×3`, single-loop)
are data measurements of stock BAMs, not engine laws — they cannot be pinned
without the game data.
