# Projectiles — the law

[Specification](../index.md) · [Executable tests](../../test/magic/projectiles.test.js) · [BG2:EE projectile indices](../../test/magic/projectiles.bg2ee.test.js) · [Server and motion](../../test/magic/projectiles.motion.test.js) · [Travel state](../../test/magic/projectiles.travel-state.test.js) · [Effect queue](effects.md) · [Time Stop](time-stop.md)

Ported behavior for `.PRO` resources and the `Projectile` runtime. Sources dug
from the GemRB checkout: `core/Projectile.cpp`, `core/Projectile.h`,
`core/ProjectileServer.cpp`, `core/Spell.cpp`, `core/Scriptable/Scriptable.cpp`,
`core/Map.cpp`, `core/PathFinder.cpp`, `plugins/PROImporter/PROImporter.cpp`.
All line cites are to `_refs_/gemrb-master/gemrb/`.

## 1. Ownership and the update loop

A `Projectile` is **not** a `Scriptable`. It lives in `Map::projectiles`
(`core/Map.h:318`, a `std::list<unique_ptr<Projectile>>`). The [current area timer](../runtime/clocks.md#two-time-checks-per-frame) calls `Map::UpdateProjectiles` (`core/Map.cpp:1592–1603`) from two places: the screen-shake branch (`core/GlobalTimer.cpp:159`, "needed when Lothar is destroying the wall") and the ordinary per-frame update (`core/GlobalTimer.cpp:172`). Iterate forward, call Update and remove entries that fail IsStillIntact. The [port](../../../engine/src/core/Map.js) uses the same predicate.

**The iterator is bound to the node, and that is load-bearing** (PROJ-1, round 8).
`it` steps one `std::list` node at a time, so a projectile may insert into the same
list while it updates — `Map::AddProjectile` inserts _before_ the
first entry whose `GetHeight()` is `>=` the new one (`core/Map.cpp:2473`), i.e. an equal-or-taller child lands
ahead of its spawner, a shorter one behind it. Because `it` still names the node that was
updated, `++it` moves past it wherever it now sits (`core/Map.cpp:1597`), the children
inserted ahead are **not** visited this tick, the ones inserted behind **are**, and
`erase(it)` (`core/Map.cpp:1600`) removes that projectile and never whatever slid into its
array index. A numeric index over a JS array breaks all three: the port used to update the
spawner twice, walk a fresh child in the same tick (its `Setup()` ran a tick early) and
`splice(i, 1)` the child when the spawner expired. The port now re-anchors on the object
after every update, which is the array's stand-in for the node-bound iterator; pinned by
`r2095-projectiles.test.js` (an expiring spawner that inserts an equal-height child, and a
surviving one that inserts ahead of itself).

**Opcode 0x111 inspects only `projectiles.front()`** (PROJ-2, round 8). `fx_remove_projectile`'s
`HandleProjectile` lambda declares `proIterator piter` and then runs `while (cnt--) { auto pro =
piter->get(); … }` without ever advancing it (`_refs_/gemrb-master/gemrb/plugins/FXOpcodes/FXOpcodes.cpp:7511`),
so every pass re-reads the head: only the head can be cleaned, and a matching projectile behind
it keeps flying. `cleanup()` itself is idempotent (`Projectile.cpp:2080`), so the repeated
pass is harmless. The port walked the whole list until r2095; it now mirrors the oracle — a
quirk ported on purpose (rule 11), pinned by `r2095-projectiles.test.js`.

`Projectile::Update()` (`core/Projectile.cpp:1306–1358`) per tick:

1. `state == EXPIRED` → return.
2. `state == NEW` → `Setup()`; `state = TRAVELLING`; return (the first tick
   after spawn is consumed by setup — effects cannot land before tick 2).
3. An engine freeze returns unconditionally. Only the subsequent [Time Stop](time-stop.md#which-updates-run) test permits travelData.flags mask PTF_TIMELESS (0x4000, GemRB extension) to bypass it (`Projectile.cpp:1318–1326`, `Projectile.h:182`).

4. `if (Target) SetTarget(Target, false)` — a moving actor re-plans the path
   every tick (`core/Projectile.cpp:841–888`); if the target actor no longer
   exists the projectile goes to `EXPIRED` immediately (no payload).
5. Switch on state: `TRAVELLING`/`HIT` → `state = DoStep()`;
   `AWAITING_TRIGGER` → `CheckTrigger(Extension->TriggerRadius)`;
   `EXPLODING`/`EXPLODING_AGAIN` → `CheckTrigger` then `GetNextExplosionState()`;
   `BURNING_DOWN` → `UpdateChildren()`, children empty → `EXPIRED`.

`ProjectileState` enum (`core/Projectile.h:43–52`): `NEW, TRAVELLING,
AWAITING_TRIGGER, HIT, EXPLODING, EXPLODING_AGAIN, BURNING_DOWN, EXPIRED`.

## 2. Projectile server: `projectl.ids` + `.pro` registry

`ProjectileServer` (`core/ProjectileServer.cpp`) is a global registry loaded at
startup from **two IDS-style symbol tables**, `gemprjtl` and `projectl`
(GemRB replaced the original engine's `PRODIR.2da` with these .ids files). `gemprjtl` is added
second and always wins (`:50–55`). PST:EE's `projectl.ids` puts `// comment` tails on its rows;
the port's IDS reader cuts them, a rule-25 deviation backed by NearInfinity and WeiDU
([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pstee-projectl-2026-12-14.md), PSTEE-2). GemRB's pst
`gemprjtl` rebuilds classic PST's hardcoded projectiles. On `pstee` it would replace 74 of those 81
rows, so the profile drops the 50 rows PST:EE ships its own `.PRO` for: GemRB's files there fire
implicit spells that PST:EE's SPL files already carry, so Chromatic Orb's stun and Ice Knife's damage
applied twice ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pstee-projectiles-2026-12-14.md), PSTEE-14). PST:EE's
own header words at 0x54–0x63 (angle, curve, THAC0 bonus and radius ranges; IESDP's `[PSTEE]` rows,
NearInfinity `ProResource.java:276–284`) are read for every file, since no other game's data sets
them, and kept as `psteeFields` on the projectile. Only the THAC0 bonus acts. It is set exactly
on PST:EE's `PEF_TOUCH` files, so it is added to the caster's to-hit in the touch roll
(`Actor.cpp:11918–11961`). Its non-actor twin is -127 wherever set, which matches GemRB's miss for
a non-actor caster. A speed-0 projectile still arrives at once, as GemRB's (`Projectile.cpp:809–812`):
nothing shows PST:EE flies one. The angle, curve and radius ranges have no documented meaning and
are not used (PSTEE-18) ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pstee-pro-fields-2026-12-14.md), PSTEE-15,
a rule-25 port deviation). A
`projectl.ids` file is an `IDS V1.0` header followed by `0xNNNN RESREF` lines —
the numeric first column is the projectile index, the string is the `.pro`
resref (the BG2 demo disc ships 154 such rows; the retail BG2:EE install ships
253). `PrepareSymbols` `:196–213` takes the max index, `AddSymbols`
`:215–225` fills `projectiles[index].resname` with an 8-character `ResRef` (the port truncates
too since PSTEE-3), values above `MAX_PROJ_IDX`
(`0x1fff`, `:21`) ignored — a row that high sizes nothing and lands nowhere,
pinned in [`projectiles.motion.test.js`](../../test/magic/projectiles.motion.test.js).
`areapro.2da` feeds the hardcoded explosion rows (`explosions[]`, read at
`:59–75` and applied over a `.pro`'s own fields at `:150–190`). The table is in
neither game's `chitin.key`, but GemRB ships one per game type and mounts
`unhardcoded/<GameType>` as its own resource source (`Interface.cpp:421–422`) —
so **both** local installs do load it: `unhardcoded/bg2/areapro.2da` and
`unhardcoded/bg2ee/areapro.2da`, 29 rows each, identical apart from the CONECOLD
row. The rows are keyed by the projectile's `ExplType` (a 0-based row index in
that file — its first column is a label `QueryField` never reads) and only
consulted for `ExplType < 0xff`. On the retail BG2:EE install `WEB.pro` carries
`ExplType 5`, so its `Spread`/`Secondary`/`SoundRes`/`AreaSound`/`APFlags` become
row 5 of the table (`WEBENTD`/`WEBENTH`/`EFF_M19`/`ARE_M03`/`8226`);
`FIREBALL.pro` carries `ExplType 254`, past a 29-row table, so `GetExplosion`
returns empty for every cell and nothing is overridden (type 254 has its own rule, see
[Explosions with their own pictures](#explosions-with-their-own-pictures)). A `*` cell means "leave
the field alone" (`GetExplosion`, `:232–241`). The port vendors both tables
(`data/unhardcoded/bg2.js`, `data/unhardcoded/bg2ee.js`) and applies them the
same way, pinned in
[`projectiles.motion.test.js`](../../test/magic/projectiles.motion.test.js).

### Explosions with their own pictures

Port deviation (rule 25; EXPLCUSTOM-1). The Enhanced Edition moved the pictures of `areapro.2da` into the records, under
explosion type 254, "custom": 42 of its 142 area projectiles, among them every fireball and cloud. Upstream has no rule
for that type and takes the fields for its own (`PROImporter.cpp:124–132`), so a fireball has no flames and a Cloudkill
is not seen. `readCustomExplosion` (`ProjectileServer.js`) turns them into what the table's rows are for the classic
spells, and the explosion code below draws them. The meaning of the fields is from IESDP (`pro_v1.htm`, 0x217 to
0x240) and NearInfinity (`ProAreaType.java`).

| Field | In the EE                                                                                                 | Becomes                                                                                                        |
| ----- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 0x21c | center, played once for any type but 255                                                                  | `VVCRes`, with `PAF_VVC` set                                                                                   |
| 0x228 | cloud, all of its cycles in order                                                                         | `Spread`, with `APF_FILL` and `APF_MORE`; `createJoinedAnimation` joins the cycles                             |
| 0x230 | ring that travels outward                                                                                 | `Spread` if there is no cloud, with `APF_SPREAD`; its pictures stand at even distances                         |
| 0x240 | bit 2 start scattered, 3 center in the gradient, 9 the ring's pictures have directions, 10 hit dice limit | the flags of GemRB with the same meaning; all other bits are dropped, because GemRB uses them for other things |

- The pieces lie on the ground (BLASTGROUND-1). Upstream wants the same (`Projectile.cpp:1560`: "target the ground
  (ZPos 0)"), but a new projectile flies by default (`Projectile.h:228`), so `SetupZPos` lifts each piece by 50 and a web or a
  cloud hung that far above the ground it affects. The art settles it: webs, vines, skulls and fogs are painted
  standing on their zero line (`WEBENTD` reaches from 38 above it to 8 below), and burning hands and color spray bring their
  height themselves. This holds for the classic rows of `areapro.2da` too.
- A first cycle of a single frame is left out when cycles are joined. It is empty in most files.
- Nine directions are read for a ring with bit 9, and the others are mirrored.
- IESDP times the ring as "speed" ticks for the whole way. The port keeps upstream's front, which covers "speed" pixels in
  a tick, as it does for the classic spells.

Tests: [`custom-explosions.test.js`](../../../engine/test/custom-explosions.test.js).

### GemRB's stand-ins and the game's own records

`gemprjtl.ids` names records that GemRB ships for what the original drew from its executable, and its rows always win over
the game's `projectl.ids` (`ProjectileServer.cpp:50–55`). Where a game has a record of its own under such a number, that is
wrong. Port deviation (rule 25; IWDPRO-1): IWD:EE uses its own for 22, 39, 98, 108, 205 and 206, which are call lightning,
a lightning bolt, the wall of moonlight, the scorcher and two more bolts. Number 98 is a wall of fire in BG2:EE, and
GemRB's record for it has no size. BG1:EE does the same for 205 and 206 (PRORAYS-1). Test:
[`iwdee-own-texts.test.js`](../../../engine/test/iwdee-own-texts.test.js).

### Light painted on black

Pictures of fire and light are painted on black and are meant to be added to the scene. The travel flags 0x80 and 0x200 of
the record say so. Port deviation (rule 25; STANDINBLEND-1): five of GemRB's own records for projectiles that the original
drew from its executable leave the flags out, so the black was drawn as well and a monster's Agannazar's Scorcher was a
string of dark patches. `ProjectileServer.js` adds them when such a record is loaded: 0x280 for `SPSCORCH`, `SPFIREWL`
and `SPSCORIC`, as in the game's `SCORCHER.PRO` with the same picture, and 0x80 for `SPFDEATH` and `HLYMITE`, as in
GemRB's own `SPHOLYMT`. A record that chooses its blending keeps it. Test:
[`stand-in-projectiles.test.js`](../../../engine/test/stand-in-projectiles.test.js).

### Smoke

The smoke of burning missiles is the animation 0x0300, `SPSMPUFF`, dropped every `SmokeSpeed` steps. Port deviation (rule 25;
SMOKEPUFF-1): upstream (`Projectile.cpp:650–679,708–710`) lays the seven color ramps of 12 shades 32 places apart, so the
puff was never colored, colors it whether the record says so or not, and adds its light to the ground. Here the ramps lie
12 places apart, only with travel flag bit 2 (IESDP), and the puff is half transparent (NearInfinity marks that
animation as see-through and without light). Green, blue and grey smoke follow the record: `ARROWFLG`, `ARROWFLI`, `ARROWFLM`.

### Effects with a direction

A VVC record can have 16 directions with nine pictures (south to north by the west) or five (south to west). Its transparency
bits 4 and 5 say that the eastern and the northern ones are reflections (IESDP, `vvc_v1`). Port deviation (rule 25;
VVCDIRECTION-1): upstream (`ScriptedAnimation.cpp:54–76`) takes the picture of the south wherever the file has no cycle of that
number, so every bolt of Chain Lightning flying east stood upright. The port folds the direction as creatures do.

### What a hit shows

`Actor::PlayDamageAnimation` (`Actor.cpp:2435–2505`) shows a flash on whoever is hurt. Upstream takes the pictures and a color
gradient from its own `damage.2da`. Port deviation (rule 25; DMGTYPES-1): where the game has `dmgtypes.2da`, as the Enhanced
Edition does, that table decides (IESDP `files/2da/2da_bgee/dmgtypes.htm`: column ANIMATION1 for the hit, ANIMATION2 for what lingers). BG2:EE names `FIREH` for
fire and `COLDH` for cold and nothing for the other kinds. Upstream's fire put a gradient over the hottest colors of the
flame, which turned grey with black edges, and laid up to three equal flames on one spot, which added up to white. Blood
is not in that table and stays as upstream has it.

### The height of an effect

An effect with sequence flag 4 ("modify for height", 69 of BG2:EE's 250 `VVC` records) gives its distance to the middle of
its bearer's body. The art shows it: shields, flames, sparks and swirls are painted around that point (their own middle is within
8 pixels of it), and the signs that belong above the head, such as confusion, ask for 32 more. Port deviation (rule 25;
BODYMIDDLE-1): upstream adds the height of the whole bounding box (`Actor.cpp:8693`, `:8791`, `:8906`), which holds the weapon at
its widest, so effects hang above the head and jump with every swing. The port adds half of the standing picture,
`Actor.bodyMiddle()`: 26 for a human. IESDP (`vvc_v1`) calls the point the head, which the art does not bear out.

- An effect without the flag is painted for a point at the feet and is left there.
- Opcode 215 can also leave its effect on the map, which draws it with a height of 0 (`Map.cpp:1095`). The height is then added when
  the effect is made.
- The flash of a hit keeps the distance its record gives; only plain pictures get upstream's 22 (`Actor.cpp:2328`).
- Opcode 141 shows a picture of `shtable.2da`. Port deviation (rule 25; SPELLHIT-1): upstream lifts all of them by 45
  (`FXOpcodes.cpp:4653`). The port lifts only the plain pictures of the elements. A record brings its own height, and the later rows,
  such as Flame Strike, stand on the ground.

Tests: [`effect-height.test.js`](../../../engine/test/effect-height.test.js),
[`r1334-actor-statics.test.js`](../../../engine/test/r1334-actor-statics.test.js),
[`fxopcodes.test.js`](../../../engine/test/fxopcodes.test.js) ("VisualSpellHit").

### The sparks of a projectile

A record with sparking flag 1 leaves ten sparks at every step of its way (`Projectile.cpp:2009`), in one of the twelve colors of
`sprklclr.2da`, five shades each. Port deviation (rule 25; SPARKTRAIL-1), against `Particles.cpp` and `Map.cpp:3323–3377`:

- They start at the projectile. Upstream mixes up a place on the screen with one on the map, so the trail hung as far away as
  the view was scrolled, and it stands beside the middle of its column.
- They fall to the ground in one or two seconds and go through their five shades on the way (IESDP: they look like the shower of
  opcode 41). Upstream lets them sink for some seven seconds in the first shade, which is nearly white for every color.
- A shower lasts as long as its effect.
- Orange, the last color of the table, is read. Upstream stops one row short.

Tests: [`batch19-particles.test.js`](../../../engine/test/batch19-particles.test.js),
[`r1861-projectile-prose.test.js`](../../../engine/test/r1861-projectile-prose.test.js).

Projectiles with travel flag 0x40 request a ground glow (`Projectile.cpp:323–325`).
Scripted animations require both LIGHTSPOT and nonzero brightness
(`ScriptedAnimation.cpp:460–462`). Both pass the low byte of brightness to
`CreateLight` (`Light.h:12`). The glow uses white ARGB32 pixels with radial alpha,
transparent outside the ellipse (`Light.cpp:13–49`, REF096-4). The port keeps
the glow independent of the projectile palette to avoid a colored ring
(LIGHTSPOT-1, `Projectile.cpp:1957–1959`).
[Light tests](../../../engine/test/batch12-light.test.js) · [Draw test](../../../engine/test/projectile-draw.test.js)

Lights as high as wide are filled row by row (rule 25; LIGHTROUND-1): `Light.cpp:22–44` mirrors the points of an ellipse, and
those of a circle come in another order, which made an hourglass of them.

The blending of a record is for its shadow as well (IESDP, `pro_v1`, travel flags 7 to 9). Port deviation (rule 25; SHADOWBLEND-1):
upstream draws the shadow before it looks at those flags, so the glow under a chromatic orb was a black disk.

### How a projectile is found

Resolution: `GetProjectileByIndex(idx)` (`:108–118`) → `idx >=
GetHighestProjectileNumber()` falls back to `GetProjectile(0)`.
`GetProjectile(idx)` (`:127–194`) lazy-loads `projectiles[idx].resname` as a
`.pro` through PROImporter, caches the master copy in the server, and hands
out copies (`ReturnCopy`, `:120–125`). A missing resref or unreadable `.pro` falls back to
`CreateDefaultProjectile(idx)` (`:78–91`) — a blank `Projectile` whose
defaults are `SFlags = PSF_FLYING` (`core/Projectile.h:228`) and
**`Speed = 20` px/tick** (`core/Projectile.h:227`).

GemRB's BG2:EE `gemprjtl.ids` names `SPCONEFI` at index 25. The stock local
BG2:EE install and the upstream engine resources provide no matching `.pro`.
When the game requests that projectile, the loader reports the missing
resource and uses the default projectile (`ProjectileServer.cpp:127–139`).

**Call Lightning (CALLLIGHT-1).** Port addition (rule 25). `MISSILE.IDS` calls projectiles 81 to 91
`Call_Lightning_Chain_1` to `_11`, and the spell picks the chain with one strike for every four levels. No `.pro` and no
table of upstream has them, so the default projectile struck once and unseen. `ProjectileServer.addChains` makes each a
copy of what the same list calls `Call_Lightning`, `SKYBOLT.PRO` with its thunder, with that many `strikes`; a number that
has a record of its own keeps it. When a strike lands, `Projectile.createNextStrike` puts the chain one lower into the area,
as `CreateIteration` does with magic missiles. It waits a round (`round_size`), then `findNextStrike` picks the enemy
nearest to the creature struck last, within 28 feet and in line of sight of it, never that creature itself; without one
the spell is over. The spell's text says one bolt a round at any enemy; the rest was
[read from the original's code](https://forums.beamdog.com/discussion/comment/1174754) and
[tried by players](https://forums.beamdog.com/discussion/comment/871852). A waiting strike is not in a saved game, like
any projectile that is no trap. Test: [`call-lightning.test.js`](../../../engine/test/call-lightning.test.js).

**What hits at once (INSTANTHIT-1).** Port deviation (rule 25). A record with behavior bit 3 is "stationary at the targeted
creature's location" (IESDP, `pro_v1`). `NextTarget` (`core/Projectile.cpp:819–823`) forgets the target of such a projectile as soon
as it is aimed, and `Payload` then gives the effects to the caster (`:446`). Here it stays with its target until it has struck.
In BG2:EE that concerns the six abilities that use `SKYBOLT`.

Consequence: `projectl.ids` row `0x0001 ARROW` is spellable, and a spell whose
header has `ProjectileAnimation = 0` (SPLImporter maps raw 0 and 1 both to
index 0, `plugins/SPLImporter/SPLImporter.cpp:207–212`) flies the **default
invisible projectile** — see §4, every spell travels on a projectile. The
mapping is pinned on the retail install:
[`projectiles.bg2ee.test.js`](../../test/magic/projectiles.bg2ee.test.js)
reads the raw word at `+38` of every extended header (1648 spells, 4184
headers) and asserts the parsed index is `raw − 1`, with raw 0 and raw 1 both
collapsing onto 0 — real BG2:EE data uses both.

## 3. `.PRO V1.0` binary layout

`plugins/PROImporter/PROImporter.cpp:36–144` (signature `PRO V1.0` only,
version 10; `GetProjectile`). Base record 0x200 bytes, extension (if
`AreaExtension == 3`) another block:

| Offset            | Size     | Field                      | Note                                                 |
| ----------------- | -------- | -------------------------- | ---------------------------------------------------- |
| 0x00              | 8        | signature                  | `"PRO V1.0"` or reject                               |
| 0x08              | u16      | `AreaExtension`            | 3 = extension block at 0x200                         |
| 0x0A              | u16      | `Speed`                    | horizontal px per tick (§6)                          |
| 0x0C              | u32      | `SFlags`                   | `PSF_*` (`Projectile.h:55–62`), draw layer           |
| 0x10              | resref   | `FiringSound`              |                                                      |
| 0x18              | resref   | `ArrivalSound`             |                                                      |
| 0x20              | resref   | `travelData.VVC`           |                                                      |
| 0x28              | u32      | `SparkColor`               |                                                      |
| 0x2C              | u32      | `ExtFlags`                 | `PEF_*` (`Projectile.h:65–95`)                       |
| 0x30              | u32      | `StrRef`                   |                                                      |
| 0x34              | u32      | `RGB`                      |                                                      |
| 0x38              | u16      | `ColorSpeed`               |                                                      |
| 0x3A              | u16      | `Shake`                    | screen shake on payload (`:414`)                     |
| 0x3C/0x40         | u16×2    | `IDSValue` `IDSValue2`     |                                                      |
| 0x3E/0x42         | u16×2    | `IDSType` `IDSType2`       |                                                      |
| 0x44              | resref   | `failureSpell`             | applied when `FailedIDS()`                           |
| 0x4C              | resref   | `successSpell`             | applied alongside effects                            |
| 0x100             | u32      | `travelData.flags`         | `PTF_*` (`Projectile.h` TravelData)                  |
| 0x104/0x10C       | resref×2 | `BAMRes1` `BAMRes2`        | travel / secondary anim                              |
| 0x114/0x115       | u8×2     | `Seq1` `Seq2`              |                                                      |
| 0x116/0x118/0x11A | u16×3    | `LightZ` `LightX` `LightY` |                                                      |
| 0x11C             | resref   | `PaletteRes`               |                                                      |
| 0x124             | 7×u8     | `Gradients`                |                                                      |
| 0x12B             | u8       | `SmokeSpeed`               |                                                      |
| 0x12C             | 7×u8     | `SmokeGrad`                |                                                      |
| 0x133             | u8       | `Aim`                      | direction model {1,5,9}                              |
| 0x134             | u16      | `SmokeAnimID`              |                                                      |
| 0x136+3×8         | resref×3 | `trailBAM`                 |                                                      |
| 0x14E+3×2         | u16×3    | `trailSpeed`               |                                                      |
| 0x200             | u16      | `AFlags`                   | `PAF_*` (`Projectile.h:98+`); upstream reads 32 bits |
| 0x202             | u16      | `RayCount`                 | rays of an explosion (PRORAYS-1, below)              |
| 0x204             | u16      | `TriggerRadius`            |                                                      |
| 0x206             | u16      | `ExplosionRadius`          |                                                      |
| 0x208             | resref   | `SoundRes`                 |                                                      |
| 0x210             | u16      | `Delay`                    | ticks between explosions                             |
| 0x212             | u16      | `FragAnimID`               |                                                      |
| 0x214             | u16      | `FragProjIdx`              | **not adjusted**                                     |
| 0x216             | u8       | `ExplosionCount`           |                                                      |
| 0x217             | u8       | `ExplType`                 | fireball.ids index                                   |
| 0x218             | u16      | `ExplColor`                |                                                      |
| 0x21A             | u16      | `ExplProjIdx`              | importer does `--` when nonzero                      |
| 0x21C             | resref   | `VVCRes`                   |                                                      |
| 0x224             | u16      | `ConeWidth`                | clamped ≤ 359                                        |
| 0x226             | u16      | `RayTurn`                  | degrees, clockwise (PRORAYS-1); padding in GemRB     |
| 0x228             | resref   | `Spread`                   | GemRB extension (BG2: zero)                          |
| 0x230             | resref   | `Secondary`                | GemRB extension                                      |
| 0x238             | resref   | `AreaSound`                | GemRB extension                                      |
| 0x240             | u32      | `APFlags`                  | GemRB extension                                      |
| 0x244             | u16      | `DiceCount`                | GemRB extension                                      |
| 0x246             | u16      | `DiceSize`                 | GemRB extension                                      |
| 0x248             | u16×2    | `tileCoord`                | 0 → 64/64                                            |

The extension block's readable part ends at **0x24B** (`tileCoord` is the
last field GemRB reads). The importer then skips 180 reserved bytes
(`PROImporter.cpp:141–143`), so the canonical total record is **0x300
(768) bytes** — every area-extension record on the BG2 demo disc is
exactly that size (94 of 140 projectiles).

Every row of the table above is pinned by
[`projectiles.test.js`](../../test/magic/projectiles.test.js): it writes one
distinctive value per documented offset and width into a synthetic 0x300-byte
record and asserts the decoded field, so an offset that drifts on either side of
this page fails the test. `parsePro` accepts anything
`>= PRO_EXTENSION_READ_SIZE` (0x24C; a trimmed reserved tail still
decodes) and documents `PRO_EXTENSION_SIZE` (0x300). Round 20's 0x400
minimum was wrong and rejected all 94 (feature-audit P12, fixed round 91).

Constants ported to `core/Projectile.js` and `plugins/PROImporter/PROImporter.js`: `PSF_*`, `PEF_*`,
`PTF_*`, `PAF_*` (see the two tables in `core/Projectile.h:55–130` and the
TravelData enum).

## 4. Launch: every spell cast ends on a projectile

`Scriptable::CreateProjectile` (`Scriptable.cpp:800–882`) copies the
cached spell and resolves its projectile through the core's projectile
server. It stamps the caster ID and level, then passes either the
target ID or point to the area. Triggers, proximity points and doors
launch from their TrapLaunch point. Wild-surge replication and PST
duplication use the same path. The port releases the cached spell
lookup after copying so early exits and repeat casts balance the
reference count (`Scriptable.cpp:802–803,806–862,881`).
`Spell::GetProjectile` (`core/Spell.cpp:291–325`) resolves
`GetProjectileByIndex(seh->ProjectileAnimation)`, attaches the spell's effect
block (`GetEffectBlock`), sets `pro->Range = GetCastingDistance(self)` and
`pro->form = seh->SpellForm`. (The index-108 PEF_LINE scorcher damage patch at
`:304–321` is an IWD data hack — irrelevant to BG2.)

`Spell::GetEffectBlock` (`core/Spell.cpp:189–289`) normalizes
`FX_TARGET_UNKNOWN → FX_TARGET_PRESET` (:265–267), applies `OverrideTarget`
(:269–271), and **routes `FX_TARGET_SELF` effects into the caster's
selfqueue instead of the projectile** (:273–283) — self-targeted spell effects
do not fly.

`Interface::ApplySpellPoint` also launches a projectile. It copies the
spell, picks its level header, and asks the core projectile server to
build the projectile for the scriptable caster. It stamps the caster ID
and level and launches from the caster's current position to the point.
`Interface::ApplySpell` applies the copied spell's effect block at the
target's position through whole-block immunity and reflection. In both
paths the port releases the cache reference after copying
(`Interface.cpp:3646–3672`, `Spell.cpp:291–304`, `GameData.cpp:179–209`).

`Map::AddProjectile(pro, source, actorID, fake)` (`core/Map.cpp:2478–2484`):
`MoveTo(map, source)` (`core/Projectile.cpp:893–906` — sets `Origin = Pos =
Des`, plus `GetStartOffset(caster)` unless `PEF_ITERATION`,
`Destination = Des`), `SetupZPos()`, `SetTarget(actorID, fake)`.
`SetTarget(ieDword, fake)` (`:841–888`): `fake` stores `FakeTarget` (a globalID
used only as payload target, never followed); otherwise unknown actor →
`EXPIRED`; `PEF_CONTINUE` extends the destination beyond the target
(`Feet2Pixels(Range)` along the caster→target angle; the port measures from the hand, BOLT-1); any target position
different from `Destination` calls `NextTarget(target->Pos)` (:805–833), which
rebuilds the path via `Map::GetLinePath(Pos, dest, stepping, orient, flags)`
with `stepping = (PEF_LINE ? Speed : 1)` (:831) and
`flags = (PEF_BOUNCE ? GL_REBOUND : GL_PASS)` (:830) — `PathFinder::CalculateLinePath`
(`core/PathFinder.cpp:209–245`) walks `start + diff*steps/max` one pixel at a
time, appending a node every `Speed` steps, and returns early at the searchmap
edge; non-bouncing projectiles never consult the wall map. So a line projectile's
path is `Speed`× coarser than a normal one's.

### Spells cast by an area

An area has no position. Upstream launches its spells from the area's `Pos`, the map's corner
(`core/Scriptable/Scriptable.cpp:840–863`). `OHBRSET`, the "clear the arena" spell of
`OHBARE2.BCS`, took 22 ticks to reach the party. By then the script had placed Elgia and her
guards, and the spell destroyed them too. Port deviation (owner directive, AREACAST-1), in the
Enhanced Editions: a spell cast by an area starts at its target. If the script used an instant form
(`ReallyForceSpell` and its relatives) and the projectile affects an area, it goes off before the
script's next action.

## 5. Motion: `DoStep` (`core/Projectile.cpp:681–792`)

The path carries one node per pixel. Per call:

- `pathcounter` (0x7fff at spawn, `Projectile.h:298`) counts ticks; at 0 the path is cleared.
- No path / `Pos == Destination` → `GetNextTravelState()`.
- `PEF_LINE` → position never changes (`GetNextTravelState()`, or
  `EndTravel()` when an Extension exists; scorchers apply via `LineTarget`
  during travel with `PEF_CONTINUE`).
- Timing (`:741–749`): `timePerPx = trunc(Ticks2Ms(1) / Speed)` is an integer
  division in **milliseconds**, `timePerStep = 2 × max(1, timePerPx)` (the
  factor 2 is upstream's "empirical, shouldn't be needed" slowdown), and the
  step count is `(GetMilliseconds() - timeStartStep) / timePerStep`. The
  truncation, not `Speed/2`, is what a reader should remember: at 15 Hz
  (`Ticks2Ms(1)` = 66) a Speed-20 projectile covers **11** px per tick, and every
  `Speed ≥ 34` covers exactly **33** — `trunc(66/Speed)` and the `max(1, ·)`
  clamp both bottom out at `timePerStep = 2`, so Speed 40 and Speed 100 fly at
  the same rate. The rate tracks `≈ Speed/2` only under that ceiling (33 → 16,
  20 → 11, 12 → 6). Pinned in
  [`projectiles.motion.test.js`](../../test/magic/projectiles.motion.test.js).
  **The clock is the wall clock, not the game tick**: `GetMilliseconds()` is
  `steady_clock` in milliseconds (`includes/globals.h:161`, `tick_t` is ms),
  and `Ticks2Ms(1)` divides by the _hardcoded_ `defaultTicksPerSec = 15`
  (`Interface.h:118`), not by the game's `ticksPerSec` — so a projectile's speed
  is a real-time rate, one pixel per `timePerStep` ms, and "px per tick" is only
  the 15 Hz reading of it. A frame that lasts 100 ms walks 16 nodes at Speed 20,
  which is the assertion the motion test makes (`nodesPerTick(20, 100) = 16`).
- `PEF_CONTINUE` → `LineTarget(step)` for every node advanced (hit during
  travel, not at impact). The port aims and strikes differently, see
  [below](#whom-a-passing-bolt-strikes-bolt-1).
- Each step: `SetOrientation(step->orient); Pos = step->point`. The last node
  clears the path and returns `GetNextTravelState()`. Leftover sub-pixel
  time lerps `Pos` toward the next node.

### Whom a passing bolt strikes (BOLT-1)

Port deviation (rule 25). Lightning Bolt (`LIGHTB`, `LIGHTBNB`) hits while it flies and never on arrival. Upstream
loses about half of those hits, measured at 69 of 133 throws at a creature standing in the open:

- It is aimed from `Origin`, the caster's feet (`core/Projectile.cpp:860`), but starts at `Pos`, the hand
  (`:902–904`), so its line passes up to a dozen pixels beside the target. The port measures from `Pos`.
- `LineTarget` first keeps only creatures whose centre lies in the bare box around the piece flown in one tick
  (`:1058–1062`), about 33×7 pixels. The port widens the box by 128 pixels and lets the distance to the line decide
  (`PersonalLineDistance`, `core/Core.cpp:114`), which knows the size of the creature. This holds for all line projectiles.
- The two projection skips (`:1075–1083`) strike twice, or not at all, where two ticks meet. IESDP (PRO V1, extended
  flags bit 1) says that the projectile "targets each creature only once". The port keeps that list (`lineTargets`) for the
  whole flight. It used to forget it at a bounce, as IESDP says next. But the path never turns back here: inside a wall it only
  turns the picture. Of 166 bolts thrown across a wall, 22 hit two or three times (BOLTWALL-1).

Now all 133 hit, each creature once. Pinned by `r2337-bolts-drains-dice.test.js` and
`tests/integration/spell-damage.test.js`.

### Explosions that send out rays (PRORAYS-1)

Port deviation (rule 25). In the Enhanced Editions the upper half of the explosion's flags is a field of its own, the number of rays (IESDP, pro_v1,
0x202). Upstream reads 32 bits of flags (`PROImporter.cpp:98`) and knows no rays: such an explosion sent its projectile to each creature around.
`shootRays` in `core/Projectile.js` sends out that many projectiles instead:

- The first goes on in the direction of the throw, the others to both sides of it in turn, one cone width apart, all turned by the angle at 0x226.
- Each flies as far as the explosion is large. Angles are taken on the ground, which is drawn at three quarters of its depth.
- Rays start where the projectile bursts, those of a cone at the caster.
- Lightning Bolt of BG1:EE is one ray, Spiritual Wrath four. More than 360 are cut off.
- A projectile that would send out its own kind is stopped with an error in the log, since that never ends. `LIGHTB` of BG1:EE did it, because
  `unhardcoded/bgee/gemprjtl.ids` gives the name to number 205, which is another file there. The port leaves out the rows 205 and 206 for this game.

Pinned by `projectile-rays.test.js` and `tests/integration/bg1ee-play.test.js`.

## 6. Impact: `GetNextTravelState` → `Payload` → `ProcessEffects`

`GetNextTravelState()` (`core/Projectile.cpp:555–612`) is a straight-line
ladder of eight tests, in this order:

1. `Target` set but the actor is gone → `EXPIRED` (no payload, `:557–562`).
2. `TRAVELLING` + `PEF_DELAY` + `extensionDelay` → countdown, `UpdateSound()`,
   stay (`:564–568`). The gate tests the _delay_, so the tick that brings it to
   zero fires the payload below.
3. `Extension` present → `EndTravel()` (`:571–573`; `:633–647` is
   `StopSound(); UpdateSound();` then `PAF_TRIGGER` → `AWAITING_TRIGGER` else
   `EXPLODING` — **area projectiles, out of scope this round, §8**).
4. Otherwise (no extension), `state == TRAVELLING` → `PEF_DEFSPELL` →
   `ApplyDefault()` (cast the namesake spell at the caster, `:518–526`); stop
   the arrival sound _only if one is set_ (`:581`); `Payload()` (`:582`);
   `state = HIT` (`:584`).
5. `PEF_FREEZE` + `extensionDelay` → countdown, `UpdateSound()` on each hovered
   tick, stay (`:589–595`). The flag's header comment is the intent: "stay
   around (ice dagger)", "recommended only for child projectiles as the
   projectile won't go away on its own" (`:587–588`, `Projectile.h:67`).
6. `HIT` + `extensionDelay` → countdown, stay (`:598–601`) — the same countdown
   _without_ the sound refresh, which is the only way a test can tell the two
   arms apart in a real state.
7. `PEF_FADE` → clear `PTF_TINT` and decrement `tint.a`, stay while it is
   non-zero (`:603–609`). `tint.a` is an `ieByte`, so the decrement **wraps**:
   an alpha of 0 becomes 255 and buys the projectile another 255 ticks. The
   header pairs the flag with the freeze (`Projectile.h:88`).
8. `EndTravel()` — with no extension that is `EXPIRED` (`:611`).

So an extensionless projectile delivers its payload on arrival, sits one tick
as `HIT`, then expires — unless it is frozen or fading, in which case the
`extensionDelay`/`tint.a` counters keep it alive. All eight tests are pinned by
[`projectiles.travel-state.test.js`](../../test/magic/projectiles.travel-state.test.js).

`Payload()` (`core/Projectile.cpp:411–490`):

- `Shake` → screen shake (display, not modeled).
- The early return is `if (!(effects || !successSpell.IsEmpty() || (!Target &&
!failureSpell.IsEmpty()))) return;` (`:419`), i.e. an **empty** effect queue is
  rescued by a `successSpell`, or by a `failureSpell` **only when there is no
  `Target`** — a `failureSpell` on a targeted, effectless projectile never
  fires, which is what the static limb below can never reach.
- `PEF_CONTINUE` → `effects` are cleared (they were spent during travel).
- Payload target: `Target` actor → else `FakeTarget` → else the `Caster`
  actor; none of them exists → drop the effects.
- Owner for ApplySpell purposes: the caster's `Scriptable`, falling back to
  the target.
- `FailedIDS(target) && !target->TouchAttack(this)` (`:462`) → `ApplySpell(failureSpell,
..., Level)` (as a point spell if there was no `Target` actor) and return (`:462–471`).
- Else (`:473–476`): `successSpell` non-empty → `ApplySpell(successSpell, target, owner, Level)`;
  `PEF_RGB` → color modulation (display); then `ProcessEffects(projQueue,
Owner, target, true)` and `AddAllEffects(target, Destination)` — the queue
  lands in the target's effect queue on the next actor refresh (the
  EffectQueue law, `packages/engine-docs/mechanics/magic/effects.md`). Effects cleared.

`ProcessEffects` (`:495–517`): effects with `fx->Target ==
FX_TARGET_PRESET (2)` or `FX_TARGET_ORIGINAL (9)` stay in the queue that is
merged into the target's `fxqueue`; **all other target modes are applied to
the target immediately** via `core->ApplyEffectQueue` (own copy so repeating
projectiles like webs/cloudkills aren't broken — comments cite spwish30).

`EffectQueue::AddAllEffects`/`ApplyEffect` semantics (shared probability roll,
timings, opcode dispatch) are the law already documented in
`packages/engine-docs/mechanics/magic/effects.md`.

## 7. This port and its deviations

Ported in the engine as `plugins/PROImporter/PROImporter.js`, `core/Projectile.js` and `core/ProjectileServer.js` (the first round-20 port lived in the retired `packages/core` and `packages/sim`; round 1468 dropped an "area extension unported" deviation that no longer held):

- `.PRO V1.0` decode incl. extension block; all flag tables exported.
- Projectile server over `projectl.ids` (via core `parseIds`, hex-index rows)
  with lazy `.pro` cache and the `Speed = 20` default-projectile fallback.
- `Projectile` state machine `NEW → TRAVELLING → HIT → EXPIRED` with the tick
  cadence of §1–§2 (tick 1 setup only; payload on arrival tick; one extra tick
  in `HIT`).
- Straight-line motion on the same clock as upstream: `timePerStep = 2 *
max(1, trunc(Ticks2Ms(1) / Speed))` and the leftover-time sub-pixel lerp
  (§5). The rate is **not** `Speed/2`: below the ceiling the truncation pushes
  it above that (`Speed` 20 → 11 px per 66 ms, 33 → 16), and from `Speed` 34 up
  the `max(1, ·)` clamp flattens every projectile to 33 px per 66 ms. The
  port's `doStep` reads the injected millisecond clock, so the step walk and
  the drawn position match upstream rather than advancing one node per tick.
- Re-planning toward a moving target each tick; target actor gone →
  `EXPIRED` without payload.
- Payload → the spell's effect block at impact: `FX_TARGET_SELF` effects were
  already routed to the caster at launch (`Spell.cpp:273–283` law), the rest go
  through `processEffects` on arrival (`Projectile.js`, the oracle's `Projectile::Payload` →
  `ProcessEffects`, `Projectile.cpp:411–516`), which preserves the single shared
  probability roll law; `ProcessEffects`' immediate-apply branch for
  non-PRESET/ORIGINAL modes lands in the same call.

Area extensions are **ported** (r1219, verified r1468):

- `Extension != null` projectiles run the full area lifecycle —
  `AWAITING_TRIGGER`/`EXPLODING`/`EXPLODING_AGAIN`/`BURNING_DOWN`,
  `checkTrigger` + `getNextExplosionState` (`core/Projectile.cpp:1705–1795`),
  `initExplodingPhase1` (`:1493–1547`), `spawnChildren`/`spawnFragments`
  (`:1665–1703`, `:1479–1492`; the per-child body is `SpawnChild`, `:1550–1664`),
  `secondaryTarget` and the `SetScreenShake`
  limb, plus `InCone` (`:1124`) for the cone shapes. `Update` keeps upstream's
  frozen gate (`core->IsFreezed`, `:1318–1321`) and timestop gate
  (`PTF_TIMELESS`, `:1323–1326`).
- Most projectiles carry an extension block: a key-only census of the two local
  installs finds 94 of 140 `.pro` files on the BG2 demo disc and 143 of 243 on
  the retail BG2:EE install with `AreaExtension == 3` (`FIREBALL`, `WEB`,
  `ARROWEX`, …). `SPWI304` (Skull Trap) casts `PSKULLT` —
  raw `ProjectileAnimation` 235, index **234** in the retail `projectl.ids` — and
  `PSKULLT.pro` is a 512-byte base record with `AreaExtension == 2`, i.e. no
  extension, so a spell-level check can look like the old "direct apply" path.
  (`PSPEART` exists too and is also extensionless, but it is not this spell's
  projectile.)
- Pinned by `projectile-explosion.test.js`,
  `projectile-secondarytarget.test.js` and
  `r1468-fireball-explosion-lifecycle.test.js` (real `FIREBALL.pro`:
  `NEW → TRAVELLING → EXPLODING → BURNING_DOWN → EXPIRED`, plus both gates).

### Travel blending — one blender for each pair of bits (SQUAREDLIGHT-1)

| bits 7 and 9 | blender         | on the ground                           | records in BG2:EE                   |
| ------------ | --------------- | --------------------------------------- | ----------------------------------- |
| neither      | none            | the art as it is                        | 117                                 |
| 7            | `ONE_MINUS_DST` | `dst + src·(1−dst)`, soft light         | 85, and every piece of an explosion |
| 9            | `DST`           | `dst + src·dst`                         | 0                                   |
| both         | `SRC`           | `dst + src·src`, light with a hard core | 48                                  |

`Projectile.h:177–180` names the blenders so. `Projectile.cpp:1978–1986` tests the pair with one `&`, which is true for either
bit, and the driver asks for `SRC` first (`SDL20Video.cpp:591–612`): upstream squares all of them. The port tests both bits.

The pieces of an explosion get bit 7 from upstream, whatever they show (`Projectile.cpp:1645`). For an explosion with its own
pictures (type 254) the port asks the record: only with "blend area/ring animation" (extended flags, bit 13) are they light.
Clouds do not have it, because their art has an alpha channel (CLOUDBLEND-1).

### Travel blending — the `.pro` flags reach the pop and line shapes (LINEBLEND-1, owner directive 2026-12-15)

The travel block's `flags` (`.pro` @0x100) are the author's own blenders
(`Projectile.h` `TravelData::PTF_TRANS 0x80`, `PTF_BLEND 0x200`,
`PTF_TRANS_BLEND 0x280`). Upstream maps them to blit flags —
`ONE_MINUS_DST` (additive), `DST`, `SRC` — at `Projectile.cpp:1978–1986`, and
that code sits **after** the `PEF_POP` (`:1961–1964`) and `PEF_LINE`
(`:1966–1977`) branches have returned. Both shapes are therefore drawn with the
flags they were passed and the file's request is dropped; a `.pro` that asks for
blending on a pop or a line gets none.

Retail data depends on the mapping. A census over each install's `chitin.key`
plus its `.pro` records finds only the records below with a travel blender on
one of those two shapes — and no others in any of the four games:

| install | `.pro` files | affected | which                                                                                                |
| ------- | ------------ | -------- | ---------------------------------------------------------------------------------------------------- |
| BG2:EE  | 243          | 9        | `SCORCHER` (`LINE`, 640 → `SRC`) + the eight `CG*` glows (`POP`, 128 → `ONE_MINUS_DST`)              |
| BG:EE   | 228          | 9        | the same nine records                                                                                |
| IWD:EE  | 375          | 10       | `IDPRO109` (`LINE`, its scorcher) + the eight `CG*` glows (all 640 → `SRC`) + `SUNRAYX` (`POP`, 128) |
| PST:EE  | 54           | 0        | —                                                                                                    |

`SCORCHER` is Agannazar's Scorcher (`projectl.ids` 0x006C, `bam1` = `SPSCORCH`);
the eight `CG*` records (`CGABJURA`, `CGALTERA`, `CGCONJUR`, `CGDIVINA`,
`CGENCHAN`, `CGILLUSI`, `CGINVOCA`, `CGNECROM`) are the casting-glow projectiles.
The art makes the
omission visible: it is a lit sprite on a near-black smoke ring, authored to be
blended, so unblended it stamps hard black rectangles — the owner's live report,
and the reason this is a deviation rather than a curiosity.

**The port deviates (rule 25).** `core/Projectile.js` has the mapping in one
place (`travelBlend`) and gives it to the `PEF_POP` and
`PEF_LINE` shapes as well, so the sprite, the shadow and the line nodes all get
the flags the file asks for. Nothing is defaulted: a `.pro` with `TravelFlags 0`
still draws unblended, exactly as upstream, and every other shape's flag
sequence is unchanged (the mapping still happens where upstream does it, after
the shadow sprite). `found-issues` row LINEBLEND-1,
[decisions](../../../../docs/engine/decisions.md) 2026-12-15, A/B renders against AR0411 in the
round's `grb-tmp` artifacts.

- Pinned by `projectile-draw.test.js`: a `LINE` `.pro` gets its three blenders
  and its node positions from the real record, a `POP` one gets them, and
  `TravelFlags 0` stays unblended.

Known gaps (display-side, host seams per rule 5):

- BAM/trail playback, VVC lights, `ProHeights`/ZPos offsets, palette gradients,
  screen-shake rendering and the missile/arrival/explosion sound emission are
  host raster/audio seams (rule 5) — the data and the calls exist
  (`AddTrail`, `setupZPos`, `setGradient`, `SetScreenShake`), a renderer or
  audio driver consumes them. The missile-sound law itself is ported
  (`PSF.SOUND2`, §"Missile sound law" below).
- RNG stream shift: the effect-block probability roll happens at impact tick
  instead of cast end. GemRB does the same (the queue is applied at impact);
  this is a correction of the round-3 deviation, not a new one.

Everything else in `Projectile.cpp` is ported and exercised: `PEF_LINE`/
`PEF_CONTINUE` (`lineTarget`, `:1035–1122`), `PEF_BOUNCE` → `GL_REBOUND` in the
path call (`:830`), fragments (`spawnFragments`, `:1479–1492`),
`PEF_CURVE`/`PEF_FALLING` (`Setup`, `:182`, `:229–232`), `FailedIDS`
(`:388–410`) and its `TouchAttack` gate (`:462`), `ApplyDefault` (`:518–526`)
and the `successSpell`/`failureSpell` limbs (`:462–476`).

## Missile sound law — PSF.SOUND2 (round 1219, corrected)

Two distinct plays on the missile SFX channel (`AudioSettings.h`,
`SFXChannel::Missile = 19`):

- **Firing** (`Projectile.cpp:327–332`, inside SetupProjectile): play
  `FiringSound` with the channel preset; `config.loop = true` only when
  `SFlags & PSF_LOOPING` (:328–330). **SOUND2 is not set here.**
- **Arrival** (`UpdateSound`, Projectile.cpp:535–549, called only from the
  target-arrival paths :566/:592/:636): if `!(SFlags & PSF_SOUND2)` →
  `StopSound()` — kills the still-playing firing sound (:537–538); if the
  handle is gone or stopped → play `ArrivalSound` (loop iff
  `PSF_LOOPING2`, :542–543) and **set `PSF_SOUND2`** (:547).
- `StopSound` (:528–533) stops the handle but keeps the pointer — UpdateSound
  respawns from it; SOUND2 itself is never cleared by StopSound.

Round 1219 found the JS `missileSound` helper marking SOUND2 at firing too,
which silenced arrival sounds (the firing sound was never stopped and the
arrival only played after firing finished). Fixed: firing leaves SOUND2
unset; `UpdateSound` marks it after the respawn (:547). Pinned in
`projectile-missile-sound.test.js`.

## Explosion/state batch census (round 1219, verified)

- `LineTarget` (:1034–1119): null-effects guard (:1041); orient-group sweep;
  actor within 1px of the segment (`PersonalLineDistance`, Core.cpp:115–144);
  prev/next same-orient skips for hits before/after the group (:1075–1083);
  `CheckImmunity <= 0` skips (:1085); the queue is **copied by value**
  (`EffectQueue eff = effects` → JS `Effect.clone()` per effect), owner =
  original caster (:1087–1088); `PEF_RGB` → `SetColorMod(0xff, ADD,
ColorSpeed, RGB)` (:1089–1091); `lineTargets[targetID] = GameTime`
  (:1094–1099). Repeat-hit threshold: `targetTime + Delay` (minus `Delay/2`
  for LINE) must exceed GameTime (:1069 → HasBeenHitRecently).
- `SetTarget` (:835–891): Point overload clears Target and replans (:835–839);
  `fake` sets FakeTarget only (:845–848); missing actor → EXPIRED (:854–857);
  `PEF_CONTINUE` re-aims `Origin + Feet2Pixels(Range, angle)` (:859–865);
  target-moved replan (:868–869); LINE source-moved: caster reoriented to
  target (`SetOrientation(pos,target,false)`), `Pos = caster.Pos +
GetStartOffset(caster)`, replan (:874–889).
- `GetCastingOffset` (:2109–2167): GA_BIGBAD actors only; SSW…N hardcoded
  offsets; east half (`origDirection > N`) mirrors `x` after flipping to the
  west mirror of the orientation.
- `GetStartOffset` (:2193–2255): none for null anims or PST games
  (`GFFlags::PST_STATE_FLAGS`); big-monster offset wins; else selection
  ellipse (`GetEllipseSize`, touch multiplier 1.4 vs 1.1 :2186) per
  orientation pairs (:2208–2250).
- `SpawnFragments` (:1476–1489): tile grid `i,j ∈ [-radius, radius)` step
  `tileCoord`; strict `i*i+j*j < radius*radius`.
- `InitExplodingPhase1` (:1490–1557): explosion sound first (:1492), VVC only
  with `PAF_VVC`; VEF single object wins (:1500–1506), else scripted animation;
  `APF_VVCPAL` → tint `pal32[PALSIZE/2]` + COLOR_MOD (`APF_TINT`) or
  `SetPalette` (:1514–1523); `PEF_TRAIL` → oriented; walls:
  `SetDefaultDuration(duration − GameTime)` + `SetSound(P_HOLD, AreaSound)`
  (:1532–1534), else PlayOnce; VEF (not bare vvc) added to the area
  (:1540–1544). BG2:EE ships two VEF files, SPCOMEX and FDAWNX, and both leave the version blank.
  `VEFObject.cpp:241` refuses them; the port reads them (rule 25, VEFSIG-1).
  **Port deviation (rule 25, VEFMOVE-1):** `Projectile.cpp:1505` moves the animation out of its
  wrapper and adds the empty wrapper to the area. The wrapper then makes a new animation at the map's
  corner, untinted and looping. In BG2:EE that hid the centre of the Symbol spells, the holy and unholy
  areas, the ice glyph and the time trap. The port leaves the
  animation in the wrapper, as `AddTrail` does, and gives the wrapper the blast's position.
  **Port deviation (rule 25, VEFPLAY-1):** upstream drops an effect of several parts (`Projectile.cpp:1506`),
  and its VEF class could not play one: no part is placed, the whole ends with its first part, and type
  0 is read as a BAM where IESDP and the files mean a sound. The port plays each part once at the
  effect's position (length 0 means to its end), and the effect ends with its last part. SPCOMEX is
  Comet: two animations. FDAWNX is False Dawn: a sun and a sound. BG2 comet `SPCOMEX1` twin hack (:1538–1545).
- `GetNextExplosionState` (:1705–1795): null Extension → EXPIRED; StopSound +
  UpdateChildren (:1711–1712); delay ticks and for LINE re-runs LineTarget
  every 5 GameTime (:1715–1724); explosion-count decrement (:1728–1729);
  LINE re-aim + LineTarget (:1733–1738); SecondaryTarget always (:1747);
  Shake → SetScreenShake(Point(Shake,Shake), Shake), clear (:1749–1752);
  `PAF_SECONDARY && FragProjIdx` → fragments, TILED grid else single (:1759–1764);
  EXPLODING → InitExplodingPhase1 (walls skip, they init at arrival :1774) then
  EXPLODING_AGAIN; EXPLODING_AGAIN → AreaSound spatial play (:1777); Spread →
  SpawnChildren (:1780); walls: extensionDelay=5, `duration < GameTime` →
  BURNING_DOWN (:1784–1788); else remaining count → Delay (:1789–1790),
  exhausted → BURNING_DOWN (:1791–1792).
- `Update` (:1306–1358): EXPIRED no-op; NEW → Setup → TRAVELLING (:1312–1316);
  IsFreezed gate (:1318–1321); Timestop gate unless `PTF_TIMELESS`
  (:1323–1326); Target re-aim via SetTarget (:1329–1331); TRAVELLING/HIT →
  DoStep (:1334–1337); AWAITING_TRIGGER → CheckTrigger (:1338–1340);
  EXPLODING/AGAIN → CheckTrigger, still exploding → GetNextExplosionState
  (:1341–1348); BURNING_DOWN → UpdateChildren, empty → EXPIRED (:1350–1355).

Pinned in `packages/engine/test/projectile-verify.test.js`.

## How many creatures an area may strike in Icewind Dale II

Eight spells name a number. The original has it in its code: it walks the creatures in reach, takes everybody who still fits into what
was rolled, and passes over the rest. GemRB's files for these projectiles have no number, so its Sleep takes everybody within 256
pixels. **Port addition (STRIKELIMIT-1):** `strikeLimits` in the profile of the game, used by `SecondaryTarget` (`Projectile.cpp:1193–1303`).

| Spell                                 | Strikes at most                                                        |
| ------------------------------------- | ---------------------------------------------------------------------- |
| Sleep                                 | 2d4 levels; nobody above level 4                                       |
| Circle of Death                       | 1d4 levels for each level of wizard and sorcerer; nobody above level 9 |
| Hold Person, Hold Animal, Halt Undead | 1d4 humanoids, animals, undead                                         |
| Hold Monster                          | 1d4 creatures that are not undead                                      |
| Power Word: Kill                      | 200 hit points; nobody with more than 100                              |
| Symbol of Death                       | 150 hit points                                                         |
