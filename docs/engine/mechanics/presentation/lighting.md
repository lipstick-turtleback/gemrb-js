# Light and weather — the light model, day/night phases, and the weather layer

[Executable tests](../../../tests/presentation/lighting.test.js) · [The measured weather census](../../../tests/presentation/lighting.census.test.js) · [Rendering](rendering.md) · [Map loading and the world draw](map-rendering.md) · [Draw order](draw-order.md) · [Clocks](../runtime/clocks.md) · [Specification](../index.md)

This page owns the light **model**: where a light value comes from, what it becomes when the
engine asks for a brightness, which hours carry a tint and which colour, and what the weather
words in an area do. It does not own the per-object draw (which entity is tinted with what and
with which blit flags — that is [map-rendering §5](map-rendering.md#5-lighting-tint-per-object-from-the-lightmap))
or the shade formulas of pause/Time Stop/dreams ([rendering](rendering.md#grey-and-sepia-pause-time-stop-dreams)).
The split is by question: "how bright is it here, and why" is answered here; "what is drawn with
that answer" is answered there.

Before this page the law had no home: `map-rendering.md` described the query point and the tint
application, `clocks.md` described the hour, `draw-order.md` gave weather one line of the draw
order, and `GetLightLevel`, the tint constants, the phase table and the weather bits were
nowhere (rule 25).

## Contract

- One colour per point: the area's **lightmap**, sampled by searchmap cell. Everything that
  needs "light" uses it — actors, piles, scripted animations, the stealth roll, the
  infravision-sensitive consumers.
- The lightmap is a static asset; the **time of day does not change it**. Night is a _tint_
  applied over the whole viewport (or, for extended-night areas, a different tileset — §3).
- Brightness is a derived number, not a stored one: `(114 r + 587 g + 299 b) / 2550`, minus the
  tint, in 0…100 (§2). Nothing caches it.
- Weather is a probability triple in the ARE header plus a global "what is falling" state on the
  `Game`; the engine rolls once per area entry and once to pick rain vs snow (§4).

## 1. The lightmap colour (`Map::GetLighting`)

`Map::GetLighting(p)` (`Map.cpp:2288–2292`, declared `Map.h:437`) converts the point to a
`SearchmapPoint` and returns `tileProps.QueryLighting(tilePos)`, which is the lightmap `LM`
palette colour at that cell's lighting index (`TileProps.cpp:113–122`). Two properties matter and
both are upstream's:

- **The palette entry, not a grey level.** The index is looked up in the lightmap image's own
  palette, so an area's light can be coloured (BG2's night lightmaps are blue). A missing
  `propImage` (an `OwningTileProps` copy without its source) returns `Color()`, i.e. black with
  zero alpha, not white (`TileProps.cpp:115–119`).
- **The cell is a 16×12-pixel searchmap cell, not a pixel.** The conversion is the one
  `Map::GetHeight` uses; passing raw pixel coordinates usually lands outside the grid and
  selects index 0 (black). The exact conversion and its pin live in
  [map-rendering §5](map-rendering.md#5-lighting-tint-per-object-from-the-lightmap).

The ARE importer refuses an area whose `LM` is missing (`AREImporter.cpp:202–205`), so "no
lightmap" is a load error, not a black area.

**Port deviation, recorded.** A map with no tile grid _at all_ — a harness map, which upstream
never has — falls back to white at full alpha in `Map.getLighting` (`Map.js:722–725`), i.e. "no
tint", where upstream's nearest equivalent (a `TileProps` without its source image) is black.
The fallback is deliberate (a harness map must not render every actor black) and is pinned
alongside the black case.

**What an area animation does not carry.** The ARE animation block has no light value:
`AreaAnimation`'s fields are `Pos`, `appearance`, `flags`, `sequence`, `frame`, `transparency`,
`height`, `startFrameRange`, `skipcycle`, `startchance`, `unknown48`, `Name`, `BAM`,
`PaletteRef` (`AreaAnimation.h:56–74`), and the importer's animation reader fills exactly those.
An animation's only interaction with light is the **`NoShadow` flag** (`AreaAnimation.h:26`):
with it, the animation is tinted from the lightmap like an actor; without it, it draws with a
white tint (`Map.cpp:999–1002`, see map-rendering §5). A port that invents a per-animation
"light" field from another engine's ARE layout is inventing data.

## 2. Brightness (`Map::GetLightLevel`) — the arithmetic

`Map.cpp:3434–3445` (declared `Map.h:601`):

```
Color c = GetLighting(p);
tint = game->GetGlobalTint();
if (tint) return ((c.r - tint.r)*114 + (c.g - tint.g)*587 + (c.b - tint.b)*299) / 2550;
return           ( c.r        *114 +  c.g        *587 +  c.b        *299) / 2550;
```

- The weights are the classic luminance triple scaled to 1000, divided by 2550, so a white cell
  is exactly **100** and black is **0**.
- The tint is subtracted **before** weighting, so the result is "how bright will this look after
  the night tint", not "how bright is the asset".
- The return type is `unsigned int`; with a strong tint a cell can go negative, and C++ then
  wraps. The port reproduces the wrap (`Map.js:727–739`, `Math.trunc(...) >>> 0`), because a
  caller comparing `lightness` against a threshold would otherwise see a different game.
- **The comment promises interpolation that does not happen.** `Map.cpp:3435` says "since the
  lightmap is much smaller than the area, we need to interpolate", but the body samples one
  cell. A port must not add interpolation: no shipped lightmap is resampled anywhere in
  `core/`.

**Consumer.** Stealth. `Actor::TryToHide` takes `lightness = GetLightLevel(Pos)` (0–100) and
computes the penalty against a fixed reference of **43** (`Actor.cpp:53`,
`:11143–11147`): `light_diff = int((lightness - 43) * 100 / (100 - 43)) / 2`, then
`chance = (100 - light_diff) * skill / 100`. The third-edition branch instead reads
`crelight.2da`'s `LIGHTMOD` for the race: `chance = skill - lightness * hideMod * skill / 10000

- 10` (`:11149–11156`). So a lit room makes hiding harder in 2e (a bigger penalty as lightness
  rises above 43) and, in 3e, scales by the racial modifier.

## 3. Day/night phases and the tint constants

The tints are file-scope constants (`Game.cpp:2193–2195`):

| Constant    | RGBA          | Comment in the source |
| ----------- | ------------- | --------------------- |
| `DreamTint` | `f0 e0 d0 10` | light brown scale     |
| `NightTint` | `80 80 e0 40` | dark, bluish          |
| `DuskTint`  | `e0 80 80 40` | dark, reddish         |

`Game::GetGlobalTint` (`Game.cpp:2197–2224`) decides, in this order:

1. **Dream area** (`AreaFlags & AF_DREAM`, `Map.h:60`) → `DreamTint`. (The dream _shading_ —
   sepia — is a separate flag; see [rendering](rendering.md#grey-and-sepia-pause-time-stop-dreams).)
2. **Outdoor day/night area** → the hour decides. The test is an exact mask:
   `(AreaType & (OUTDOOR|DAYNIGHT|EXTENDED_NIGHT)) == (OUTDOOR|DAYNIGHT)`, so an **extended-night
   area is excluded** — it swaps its tileset instead (`Map::ChangeMap`, `Map.cpp:3447–3466`).
   PST's day/night (`AT_PST_DAYNIGHT` + `PFFlags::PST_STATE_FLAGS`) takes the same branch.
3. Otherwise no tint.

The phase table, hours 0–23 (`:2207–2213`), in the order the code tests them:

| Hours        | Phase     | Tint        |
| ------------ | --------- | ----------- |
| 23, 0, 1     | night     | `NightTint` |
| 2, 3, 21, 22 | dusk/dawn | `DuskTint`  |
| 4 … 20       | day       | **none**    |

`Game::IsDay` (`Game.cpp:2241–2249`) answers a _different_ question and must not be confused
with the tint: it returns true for hours **6…20 inclusive** (dawn is not day), and it is what
drives the day/night tileset swap (`Game.cpp:701,1498`), the song change (`:1452`) and the
rest-dream pick (`:1697`). So 4 and 5 o'clock
are "day" for the tint and "not day" for `IsDay`; that gap is upstream's, not a port artefact.
The hour itself comes from `core->Time.GetHour(GameTime)` — the clock arithmetic and its census
are [clocks.md](../runtime/clocks.md).

Where the tint lands: `Game::ApplyGlobalTint` (`:2227–2239`) either multiplies an existing
`COLOR_MOD` tint (`ShaderTint`) or sets the tint and the flag, forcing `a = 255`; the tile pass
takes the tint directly (`TileOverlay.cpp:27`, port `TileOverlay.js:57–60`). The per-object
call sites are map-rendering §5.

## 4. Weather

**The area side.** Four probabilities are words in the ARE header at `0x4A`–`0x50` — _not_
dwords, and the `AreaType` word before them is at `0x48` (`AREImporter.cpp:288–299`,
`MapEnv` is an `ieWord`; the fields land on `Map::Rain/Snow/Fog/Lightning`,
`:1479–1483`; `Map.h:294` holds `Lightning`). The 0x54 word is wind speed, which the EEs
re-purpose as water alpha and the engine ignores.

**The gate.** `Map::HasWeather` (`Map.cpp:3292–3298`) needs
`(AreaType & (AT_WEATHER|AT_OUTDOOR)) == both` **and** a true `Weather` dictionary entry. So an
area can carry a 100 % rain chance and never rain because it lacks the `AT_WEATHER` bit — the
area's words are a probability, not a promise.

**The roll.** `Map::GetWeather` (`:3300–3313`) draws `core->Roll(1,100,0)` up to three times, in
this order:

1. `Rain >= roll` → and then `Lightning >= roll` decides `WB_RARELIGHTNING|WB_RAIN` vs `WB_RAIN`;
2. else `Snow >= roll` → `WB_SNOW`;
3. else `WB_NORMAL`. Fog is a `TODO` upstream ("when we start drawing it").

Note the retry order and that a failed rain roll still consumes a roll before snow is tested —
a scripted random source sees `[rain, (lightning), snow]`.

**The bits** (`Game.h:77–95`): type mask `WB_RAIN 1 | WB_SNOW 2 | WB_FOG 3`; rain intensity
`WB_LIGHTRAIN 4 | WB_MEDIUMRAIN 8 | WB_HEAVYRAIN 12`; wind `0x10/0x20/0x30`; lightning
`WB_RARELIGHTNING 0x40 | WB_MEDLIGHTNING 0x80 | WB_HEAVYLIGHTNING 0xc0`; and `WB_HASWEATHER`
(`Game.h:97`).

**The frame.** `Game::DrawWeather` (`Game.cpp:2278–2308`) is called from `Map::DrawMap`
(`Map.cpp:1153`) and is a no-op without a `weather` object (`Game.h:279`) or without
`area->HasWeather()`. It sets the particle region to the viewport, draws at the origin, and only
when `update` is true does it: fade a growing storm out if neither rain nor snow is active
(`P_GROW → P_FADE`, phases in `Particles.h:29–31`), run `Particles::Update` (30 fps emulation,
`Particles.cpp:237–…`), clear `WB_INCREASESTORM` when it drew something, and — when
`WB_HASWEATHER` is unset — roll the area's weather and start it (`StartRainOrSnow(true, …)`,
`:2311+`). `StartRainOrSnow` sets `WeatherBits = w | WB_HASWEATHER` and starts the matching
audio (`DS_RAIN`/`DS_SNOW`/lightning, port `Game.js:1486–1520`).

**A dead branch, recorded.** `GetGlobalTint`'s weather case (`:2215–2221`) returns `nullptr`
for rain and falls through to the same `nullptr`; BG1/BG2 rain simply has no tint. There is no
behaviour to pin there — the page records it so nobody "restores" a tint that never existed.

### Measured on the shipped install

BG2:EE's base `chitin.key` holds **423 AREs**; **40** carry a non-zero weather word: rain in 40,
lightning in 39, snow in 8, fog in 8. The extremes and the instructive cases:

| Area               | `AreaType`                        | rain | snow | fog | lightning | note                          |
| ------------------ | --------------------------------- | ---- | ---- | --- | --------- | ----------------------------- |
| `AR1607`           | 5 (`OUTDOOR\|WEATHER`)            | 100  | 0    | 0   | 20        | always rains                  |
| `AR4000`           | 21 (`OUTDOOR\|WEATHER\|FOREST`)   | 100  | 0    | 10  | 2         |                               |
| `OH4010`           | 23 (`OUTDOOR\|DAYNIGHT\|WEATHER`) | 50   | 0    | 0   | 50        |                               |
| `AR0300`           | 79 (`…\|CITY\|EXTENDED_NIGHT`)    | 40   | 0    | 0   | 50        | extended night: no dusk tint  |
| `AR0011`, `AR0028` | 0                                 | 15   | 0    | 0   | 30        | words without the gate: inert |

43 areas carry `OUTDOOR|WEATHER`; the nine that carry weather words without it never roll.

## 5. The port's mapping

`packages/engine/src/core/Map.js` — `getLighting` (`:722–725`), `getLightLevel` (`:729–739`),
`getWeather` (`:2958–2968`), `hasWeather` (`:3012–3022`);
`packages/engine/src/core/Game.js` — the three tint constants (`:87–89`), the weather bits
(`:61,92–93`), `isDay` (`:764–770`), `getGlobalTint` (`:1361–1387`), `applyGlobalTint`
(`:1615–1630`), `startRainOrSnow` (`:1486–1520`), `drawWeather` (`:1840–1855`);
`packages/engine/src/core/TileOverlay.js:57–60` for the tile-pass tint;
`packages/engine/src/plugins/AREImporter/AREFormat.js:225–231` for the word offsets.

The port's `getGlobalTint` reads the hour through `this.time?.getHour?.(this.gameTime) ?? 0`
— a harness seam, so a map with no clock reads hour 0 (night) rather than crashing. Every
branch above is ported 1:1; the tint constants are `Color` values with the alpha bytes from
`Game.cpp:2193–2195`.

## 6. Deviations and honest gaps

- **No deviations recorded**: the arithmetic, the phase table, the gate and the roll order match
  `Game.cpp`/`Map.cpp`. The unsigned wrap in `getLightLevel` is deliberate.
- **The weather raster is unpinned**: `Particles::Draw` needs a video surface and a particle
  pool; a chapter test can pin `WeatherBits` transitions (the port's `drawWeather` with a fake
  `weather` object) but not the pixels. A software-seam test would need a `Particles` fixture
  with a bitmap and a fixed millisecond clock.
- **Lightmap palette values are not pinned**: they are per-area assets (`LM` BMP). The pin here
  uses a synthetic `queryLighting`; measuring a shipped lightmap's colours needs the MOS/BMP
  palette path, which the area loader has but no headless fixture drives yet.
- **The stealth roll is read, not pinned**: `TryToHide` needs a live actor with thief levels and
  a `crelight.2da`; the arithmetic above is stated with its spans so the pin can be written
  against `Actor.js` without re-deriving the constants.
