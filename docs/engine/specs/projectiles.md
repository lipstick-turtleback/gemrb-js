# Projectiles — the law

Ported behavior for `.PRO` resources and the `Projectile` runtime. Sources dug
from the GemRB checkout: `core/Projectile.cpp`, `core/Projectile.h`,
`core/ProjectileServer.cpp`, `core/Spell.cpp`, `core/Scriptable/Scriptable.cpp`,
`core/Map.cpp`, `core/PathFinder.cpp`, `plugins/PROImporter/PROImporter.cpp`.
All line cites are to `_blobs_/gemrb-master/gemrb/`.

## 1. Ownership and the update loop

A `Projectile` is **not** a `Scriptable`. It lives in `Map::projectiles`
(`core/Map.h:317`, a `std::list<unique_ptr<Projectile>>`). `Map::Update()`
drives it every tick: `Map::UpdateProjectiles` (`core/Map.cpp:1610–1620`) calls
`Update()` on each entry and erases it when `!IsStillIntact()`, i.e. when
`state == EXPIRED` (`core/Projectile.cpp:1358`). Our `Map.updateProjectiles()`
hook (`packages/sim/src/map.js`) mirrors this exactly; the port's `intact`
getter is `state !== EXPIRED`.

`Projectile::Update()` (`core/Projectile.cpp:1303–1355`) per tick:

1. `state == EXPIRED` → return.
2. `state == NEW` → `Setup()`; `state = TRAVELLING`; return (the first tick
   after spawn is consumed by setup — effects cannot land before tick 2).
3. `core->Time.isGameOrAreaPaused(area) || TimeStop effects` → return, **unless**
   `travelData.flags & TravelData::PTF_TIMELESS` (0x4000, GemRB extension).
4. `if (Target) SetTarget(Target, false)` — a moving actor re-plans the path
   every tick (`core/Projectile.cpp:841–888`); if the target actor no longer
   exists the projectile goes to `EXPIRED` immediately (no payload).
5. Switch on state: `TRAVELLING`/`HIT` → `state = DoStep()`;
   `AWAITING_TRIGGER` → `CheckTrigger(Extension->TriggerRadius)`;
   `EXPLODING`/`EXPLODING_AGAIN` → `CheckTrigger` then `GetNextExplosionState()`;
   `BURNING_DOWN` → `UpdateChildren()`, children empty → `EXPIRED`.

`ProjectileState` enum (`core/Projectile.h:43–53`): `NEW, TRAVELLING,
AWAITING_TRIGGER, HIT, EXPLODING, EXPLODING_AGAIN, BURNING_DOWN, EXPIRED`.

## 2. Projectile server: `projectl.ids` + `.pro` registry

`ProjectileServer` (`core/ProjectileServer.cpp`) is a global registry loaded at
startup from **two IDS-style symbol tables**, `gemprjtl` and `projectl`
(GemRB replaced the original engine's `PRODIR.2da` with these .ids files; the
BG2 demo disc ships `projectl.ids`, 154 rows, `0xNNNN RESREF` lines — the
numeric first column is the projectile index, the string is the `.pro` resref;
`PrepareSymbols` `:55–70` takes the max index, `AddSymbols` `:73–82` fills
`projectiles[index].resname`, values > `0x1fff` ignored).
`areapro.2da` would feed hardcoded explosion rows (`explosions[]`) — it is
**not on the BG2 demo disc**, so explosions never fire there.

Resolution: `GetProjectileByIndex(idx)` (`:108–121`) → `idx >=
GetHighestProjectileNumber()` falls back to `GetProjectile(0)`.
`GetProjectile(idx)` (`:127+`) lazy-loads `projectiles[idx].resname` as a
`.pro` through PROImporter, caches the master copy in the server, and hands
out copies (`ReturnCopy`). A missing resref or unreadable `.pro` falls back to
`CreateDefaultProjectile(idx)` (`:78–92`) — a blank `Projectile` whose only
meaningful default is **`Speed = 20` px/tick** (`core/Projectile.h:232`).

GemRB's BG2:EE `gemprjtl.ids` names `SPCONEFI` at index 25. The stock local
BG2:EE install and the upstream engine resources provide no matching `.pro`.
When the game requests that projectile, the loader reports the missing
resource and uses the default projectile (`ProjectileServer.cpp:127–139`).

Consequence: `projectl.ids` row `0x0001 ARROW` is spellable, and a spell whose
header has `ProjectileAnimation = 0` (SPLImporter maps raw 0 and 1 both to
index 0, `plugins/SPLImporter/SPLImporter.cpp:221–223`) flies the **default
invisible projectile** — see §4, every spell travels on a projectile.

## 3. `.PRO V1.0` binary layout

`plugins/PROImporter/PROImporter.cpp:38–131` (signature `PRO V1.0` only,
version 10; `GetProjectile`). Base record 0x200 bytes, extension (if
`AreaExtension == 3`) another block:

| Offset            | Size     | Field                      | Note                                       |
| ----------------- | -------- | -------------------------- | ------------------------------------------ |
| 0x00              | 8        | signature                  | `"PRO V1.0"` or reject                     |
| 0x08              | u16      | `AreaExtension`            | 3 = extension block at 0x200               |
| 0x0A              | u16      | `Speed`                    | horizontal px per tick (§6)                |
| 0x0C              | u32      | `SFlags`                   | `PSF_*` (`Projectile.h:55–62`), draw layer |
| 0x10              | resref   | `FiringSound`              |                                            |
| 0x18              | resref   | `ArrivalSound`             |                                            |
| 0x20              | resref   | `travelData.VVC`           |                                            |
| 0x28              | u32      | `SparkColor`               |                                            |
| 0x2C              | u32      | `ExtFlags`                 | `PEF_*` (`Projectile.h:65–95`)             |
| 0x30              | u32      | `StrRef`                   |                                            |
| 0x34              | u32      | `RGB`                      |                                            |
| 0x38              | u16      | `ColorSpeed`               |                                            |
| 0x3A              | u16      | `Shake`                    | screen shake on payload (`:414`)           |
| 0x3C/0x40         | u16×2    | `IDSValue` `IDSValue2`     |                                            |
| 0x3E/0x42         | u16×2    | `IDSType` `IDSType2`       |                                            |
| 0x44              | resref   | `failureSpell`             | applied when `FailedIDS()`                 |
| 0x4C              | resref   | `successSpell`             | applied alongside effects                  |
| 0x100             | u32      | `travelData.flags`         | `PTF_*` (`Projectile.h` TravelData)        |
| 0x104/0x10C       | resref×2 | `BAMRes1` `BAMRes2`        | travel / secondary anim                    |
| 0x114/0x115       | u8×2     | `Seq1` `Seq2`              |                                            |
| 0x116/0x118/0x11A | u16×3    | `LightZ` `LightX` `LightY` |                                            |
| 0x11C             | resref   | `PaletteRes`               |                                            |
| 0x124             | 7×u8     | `Gradients`                |                                            |
| 0x12B             | u8       | `SmokeSpeed`               |                                            |
| 0x12C             | 7×u8     | `SmokeGrad`                |                                            |
| 0x133             | u8       | `Aim`                      | direction model {1,5,9}                    |
| 0x134             | u16      | `SmokeAnimID`              |                                            |
| 0x136+3×8         | resref×3 | `trailBAM`                 |                                            |
| 0x14E+3×2         | u16×3    | `trailSpeed`               |                                            |
| 0x200             | u32      | `AFlags`                   | `PAF_*` (`Projectile.h:98+`)               |
| 0x204             | u16      | `TriggerRadius`            |                                            |
| 0x206             | u16      | `ExplosionRadius`          |                                            |
| 0x208             | resref   | `SoundRes`                 |                                            |
| 0x210             | u16      | `Delay`                    | ticks between explosions                   |
| 0x212             | u16      | `FragAnimID`               |                                            |
| 0x214             | u16      | `FragProjIdx`              | **not adjusted**                           |
| 0x216             | u8       | `ExplosionCount`           |                                            |
| 0x217             | u8       | `ExplType`                 | fireball.ids index                         |
| 0x218             | u16      | `ExplColor`                |                                            |
| 0x21A             | u16      | `ExplProjIdx`              | importer does `--` when nonzero            |
| 0x21C             | resref   | `VVCRes`                   |                                            |
| 0x224             | u16      | `ConeWidth`                | clamped ≤ 359                              |
| 0x226             | 2        | padding                    |                                            |
| 0x228             | resref   | `Spread`                   | GemRB extension (BG2: zero)                |
| 0x230             | resref   | `Secondary`                | GemRB extension                            |
| 0x238             | resref   | `AreaSound`                | GemRB extension                            |
| 0x240             | u32      | `APFlags`                  | GemRB extension                            |
| 0x244             | u16      | `DiceCount`                | GemRB extension                            |
| 0x246             | u16      | `DiceSize`                 | GemRB extension                            |
| 0x248             | u16×2    | `tileCoord`                | 0 → 64/64                                  |

The extension block's readable part ends at **0x24B** (`tileCoord` is the
last field GemRB reads). The importer then skips 180 reserved bytes
(`PROImporter.cpp:141–143`), so the canonical total record is **0x300
(768) bytes** — every area-extension record on the BG2 demo disc is
exactly that size (94 of 140 projectiles). `parsePro` accepts anything
`>= PRO_EXTENSION_READ_SIZE` (0x24C; a trimmed reserved tail still
decodes) and documents `PRO_EXTENSION_SIZE` (0x300). Round 20's 0x400
minimum was wrong and rejected all 94 (feature-audit P12, fixed round 91).

Constants ported to `packages/core/src/formats/pro.js`: `PSF_*`, `PEF_*`,
`PTF_*`, `PAF_*` (see the two tables in `core/Projectile.h:55–130` and the
TravelData enum).

## 4. Launch: every spell cast ends on a projectile

`Scriptable::SpellCast` (`core/Scriptable/Scriptable.cpp:823–868`) **always**
calls `spl.GetProjectile(this, SpellHeader, level, objects.LastTargetPos)`
then `pro->SetCaster(globalID, level)` and
`area->AddProjectile(pro, origin, tgt, fake)` (:834–859; `wildSurgeMods`
multiplicity and PST duplication are wild-surge features we do not model).
`Spell::GetProjectile` (`core/Spell.cpp:291–331`) resolves
`GetProjectileByIndex(seh->ProjectileAnimation)`, attaches the spell's effect
block (`GetEffectBlock`), sets `pro->Range = GetCastingDistance(self)` and
`pro->form = seh->SpellForm`. (The index-108 PEF_LINE scorcher damage patch at
`:311–324` is an IWD data hack — irrelevant to BG2.)

`Spell::GetEffectBlock` (`core/Spell.cpp:~200–290`) normalizes
`FX_TARGET_UNKNOWN → FX_TARGET_PRESET` (:263–265), applies `OverrideTarget`
(:267–270), and **routes `FX_TARGET_SELF` effects into the caster's
selfqueue instead of the projectile** (:271–277) — self-targeted spell effects
do not fly.

`Map::AddProjectile(pro, source, actorID, fake)` (`core/Map.cpp:2485–2492`):
`MoveTo(map, source)` (`core/Projectile.cpp:893–906` — sets `Origin = Pos =
Des`, plus `GetStartOffset(caster)` unless `PEF_ITERATION`,
`Destination = Des`), `SetupZPos()`, `SetTarget(actorID, fake)`.
`SetTarget(ieDword, fake)` (`:841–888`): `fake` stores `FakeTarget` (a globalID
used only as payload target, never followed); otherwise unknown actor →
`EXPIRED`; `PEF_CONTINUE` extends the destination beyond the target
(`Feet2Pixels(Range)` along the caster→target angle); any target position
different from `Destination` calls `NextTarget(target->Pos)` (:805–833), which
rebuilds the path via `Map::GetLinePath(Pos, dest, stepping, orient, flags)`
with `stepping = 1` (`GL_REBOUND` only for `PEF_BOUNCE`, `GL_PASS` otherwise —
`core/PathFinder.cpp:209+` traces a straight Bresenham line; non-bouncing
projectiles ignore walls).

## 5. Motion: `DoStep` (`core/Projectile.cpp:681–792`)

The path carries one node per pixel. Per call:

- `pathcounter` (0x7fff at spawn) counts ticks; at 0 the path is cleared.
- No path / `Pos == Destination` → `GetNextTravelState()`.
- `PEF_LINE` → position never changes (`GetNextTravelState()`, or
  `EndTravel()` when an Extension exists; scorchers apply via `LineTarget`
  during travel with `PEF_CONTINUE`).
- Timing: `timePerPx = Ticks2Ms(1) / Speed`; `timePerStep = 2 ×
max(1, timePerPx)` (the factor 2 "slows projectiles to the BG2 perceived
  rate" — effective motion is **Speed/2 px per tick** once `Speed ≥
ticksPerSec`, and a clamped `Ticks2Ms(1)/2` px/tick below that). Steps
  taken this call: `(GetMilliseconds() - timeStartStep) / timePerStep`.
- `PEF_CONTINUE` → `LineTarget(step)` for every node advanced (hit during
  travel, not at impact).
- Each step: `SetOrientation(step->orient); Pos = step->point`. The last node
  clears the path and returns `GetNextTravelState()`. Leftover sub-pixel
  time lerps `Pos` toward the next node.

## 6. Impact: `GetNextTravelState` → `Payload` → `ProcessEffects`

`GetNextTravelState()` (`core/Projectile.cpp:555–613`):

1. `Target` set but the actor is gone → `EXPIRED` (no payload).
2. `TRAVELLING` + `PEF_DELAY` + `extensionDelay` → countdown, stay.
3. `Extension` present → `EndTravel()` (:633–646: stop sound; `PAF_TRIGGER` →
   `AWAITING_TRIGGER` else `EXPLODING` — **area projectiles, out of scope
   this round, §8**).
4. Otherwise (no extension), `state == TRAVELLING` → `PEF_DEFSPELL` →
   `ApplyDefault()` (cast the namesake spell at the caster, `:518–526`);
   stop arrival sound; `Payload()`; `state = HIT`.
5. `HIT` (no extension, no `extensionDelay`) → `EndTravel()` → `EXPIRED`.

So an extensionless projectile delivers its payload on arrival, sits one tick
as `HIT`, then expires.

`Payload()` (`core/Projectile.cpp:411–493`):

- `Shake` → screen shake (display, not modeled).
- No `effects` and no `successSpell`/`failureSpell` → return.
- `PEF_CONTINUE` → `effects` are cleared (they were spent during travel).
- Payload target: `Target` actor → else `FakeTarget` → else the `Caster`
  actor; none of them exists → drop the effects.
- Owner for ApplySpell purposes: the caster's `Scriptable`, falling back to
  the target.
- `FailedIDS(target) && !target->TouchAttack(this)` → `ApplySpell(failureSpell,
...)` (as point if there was no `Target` actor) and return.
- Else: `successSpell` non-empty → `ApplySpell(successSpell, target, owner)`;
  `PEF_RGB` → color modulation (display); then `ProcessEffects(projQueue,
Owner, target, true)` and `AddAllEffects(target, Destination)` — the queue
  lands in the target's effect queue on the next actor refresh (the
  EffectQueue law, `docs/engine/specs/effects.md`). Effects cleared.

`ProcessEffects` (`:495–517`): effects with `fx->Target ==
FX_TARGET_PRESET (2)` or `FX_TARGET_ORIGINAL (9)` stay in the queue that is
merged into the target's `fxqueue`; **all other target modes are applied to
the target immediately** via `core->ApplyEffectQueue` (own copy so repeating
projectiles like webs/cloudkills aren't broken — comments cite spwish30).

`EffectQueue::AddAllEffects`/`ApplyEffect` semantics (shared probability roll,
timings, opcode dispatch) are the law already documented in
`docs/engine/specs/effects.md`.

## 7. This port (round 20) and its deviations

Landed (`packages/core/src/formats/pro.js`, `packages/sim/src/projectiles.js`):

- `.PRO V1.0` decode incl. extension block; all flag tables exported.
- Projectile server over `projectl.ids` (via core `parseIds`, hex-index rows)
  with lazy `.pro` cache and the `Speed = 20` default-projectile fallback.
- `Projectile` state machine `NEW → TRAVELLING → HIT → EXPIRED` with the tick
  cadence of §1–§2 (tick 1 setup only; payload on arrival tick; one extra tick
  in `HIT`).
- Straight-line motion at `Speed/2` px/tick with float accumulation (§5 — we
  tick-step instead of ms-interpolating; GemRB's sub-pixel lerp only changes
  drawn positions between ticks, never impact timing at equal ticksPerSec).
- Re-planning toward a moving target each tick; target actor gone →
  `EXPIRED` without payload.
- Payload → the spell's effect block at impact: `FX_TARGET_SELF` effects were
  already routed to the caster at launch (Spell.cpp:271–277 law), the rest go
  through `applySpellEffects` on arrival, which preserves the single shared
  probability roll law; `ProcessEffects`' immediate-apply branch for
  non-PRESET/ORIGINAL modes lands in the same call.

Deviation (documented, deliberate):

- **Area extension unported.** `Extension != null` projectiles (fireball,
  fog, walls: `AWAITING_TRIGGER`/`EXPLODING`/`BURNING_DOWN`,
  `SpawnChildren`/`SpawnChild`/`InitExplodingPhase1`
  `core/Projectile.cpp:1490–2044`, cone math `InCone` :1121) fall back to the
  round-3 direct-apply path — the spell effects land at cast end as before,
  and no explosion visuals/children exist. `areapro.2da` is absent from the
  demo disc anyway (§2).
- No sounds, BAM animations, trails, VVC lights, ZPos/`ProHeights`, screen
  shake, palette gradients — display-side, deferred to the renderer.
- `PEF_LINE`/`PEF_CONTINUE` continuous travel hits (scorchers, flame arrows'
  `LineTarget` per-node application `:1034–1120`), `PEF_BOUNCE` rebound paths,
  fragments (`SpawnFragments` :1476), `PEF_FALLING`/`PEF_CURVE` bends, timestop/
  pause gating, IDSType `FailedIDS` checks + `TouchAttack` hit rolls, and
  `projectl`-based `successSpell`/`failureSpell` are not modeled: BG2 demo
  spells exercised by the sim carry PRESET/ORIGINAL payloads that apply on
  arrival.
- Projectile impact does not roll a to-hit and is not blocked by coverage or
  LOS (matches the pre-round-20 spell path; combat to-hit law is separate).
- RNG stream shift: the effect-block probability roll happens at impact tick
  instead of cast end. GemRB does the same (the queue is applied at impact);
  this is a correction of the round-3 deviation, not a new one.
