# Light and weather — the light model, day/night phases, and the weather layer

[Executable tests](../../test/presentation/lighting.test.js) · [The measured weather census](../../test/presentation/lighting.census.test.js) · [Rendering](rendering.md) · [Map loading and the world draw](map-rendering.md) · [Draw order](draw-order.md) · [Clocks](../runtime/clocks.md) · [Specification](../index.md)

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

## 0. The tint is a copy

`Color Map::GetLighting(…) const` **returns by value** (`Map.h:438`), and that is
load-bearing rather than incidental: `Game::ApplyGlobalTint(Color& tint, BlitFlags&)`
(`Game.cpp:2311–2323`) takes the tint by reference and, when `COLOR_MOD` is already
set, modulates it **in place** through `ShaderTint` (`Pixels.h:120–125`).
`AreaAnimation::Draw` (`AreaAnimation.h:84`) likewise takes `Color tint` by value.
So the lightmap palette entry is read, copied, and the copy is what decays — never
the palette.

Two draw sites depend on it (`Map.cpp:982–986` for `NoShadow` area animations,
`:1068–1069` for ground piles): both start from the lightmap colour and both have
`COLOR_MOD` set, so both mutate the tint they are given. In the port the palette
entry is a shared `Color` object (`Palette.getColorAt` returns `this.colors[pos]`),
so `getLighting` must hand out a copy — `Map.js` does, and the copy is why a
NoShadow torch anim stays the same colour after a hundred frames. Before r2088 it
did not: at dusk and night every drawn animation and pile re-multiplied the cell,
`255,255,255 → 170,31,31 → …` toward black, permanently, and `GetLightLevel` read
the same poisoned cell (found-issues RND-1). A pinning test needs a **mutating**
`applyGlobalTint` stub; the fixtures that return a fresh `{tint, flags}` cannot see
this class at all.

## 1. The lightmap colour (`Map::GetLighting`)

`Map::GetLighting(p)` (`Map.cpp:2279–2283`, declared `Map.h:438`) is the value every other law on
this page is built from: the lightmap `LM` palette colour at the point's cell
(`TileProps.cpp:113–122`). **How a point becomes a cell — and which
draw call asks for it — is [map-rendering §5](map-rendering.md#5-lighting-tint-per-object-from-the-lightmap)'s
law**, including the searchmap conversion and the pin that an actor at (100, 100) queries cell
(6, 8). This page owns what the answer _means_:

- **The palette entry, not a grey level.** The index is looked up in the lightmap image's own
  palette, so an area's light can be coloured (BG2's night lightmaps are blue). A missing
  `propImage` (an `OwningTileProps` copy without its source) returns `Color()`, i.e. black with
  zero alpha, not white (`TileProps.cpp:117–119`; the comment above it is `:115–116`).
- **A map without a palette keeps its colours (TRUELIGHT-1).** Of BG1:EE's maps 41 are truecolour, among them the night of
  every district of Baldur's Gate, and six of BG2:EE's. `LoadImageAs8bit` (`AREImporter.cpp:139–154`) turns such a picture
  white all over, so figures shine in the dark, and levels the three truecolour `HT` maps. The port reduces it to 256 colours.

The ARE importer refuses a tileset whose lightmap is missing — `LM` for the day load, `LN` for
the night one (`AREImporter.cpp:187–196`): `MakeTileProps` throws `No lightmap available.` and
the loader catches it into a null map, so "no lightmap" is a load error, not a black area.

**Port deviation, recorded.** A map with no tile grid _at all_ — a harness map, which upstream
never has — falls back to white at full alpha in `Map.getLighting` (`Map.js:809–814`), i.e. "no
tint", where upstream's nearest equivalent (a `TileProps` without its source image) is black.
The fallback is deliberate (a harness map must not render every actor black) and is pinned
alongside the black case.

**What an area animation does not carry.** The ARE animation block has no light value:
`AreaAnimation`'s fields are `animation`, `Pos`, `appearance`, `flags`, `originalFlags`,
`sequence`, `frame`, `transparency`, `height`, `startFrameRange`, `skipcycle`, `startchance`,
`unknown48`, `Name`, `BAM`, `PaletteRef` and `palette` (`AreaAnimation.h:46–74`), and
`AREImporter::GetAreaAnimation` reads exactly those off the stream — `Name`, `Pos`, `appearance`,
`BAM`, `sequence`, `frame`, `flags`, `height`, `transparency`, `startFrameRange`, `startchance`,
`skipcycle`, `PaletteRef`, `unknown48` (`AREImporter.cpp:1179–1204`), copying `flags` into
`originalFlags` at `:1186`. None of them is a light. An animation's only interaction with light
is the **`NoShadow` flag** (`AreaAnimation.h:28`): with it, the animation is tinted from the
lightmap like an actor; without it, it draws with a white tint (`Map.cpp:981–984`, see
map-rendering §5). The enum's own comment ("lightmap doesn't affect it") says the opposite of
what `Map.cpp:982` does; the code is the law here. A port that invents a per-animation "light"
field from another engine's ARE layout is inventing data.

## 2. Brightness (`Map::GetLightLevel`) — the arithmetic

`Map.cpp:3429–3438` (declared `Map.h:603`; its doc comment is `:3434–3435`):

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
  wraps. The port reproduces the wrap (`Map.js:818–828`, `Math.trunc(...) >>> 0`), because a
  caller comparing `lightness` against a threshold would otherwise see a different game.
- **The comment promises interpolation that does not happen.** `Map.cpp:3428` says "since the
  lightmap is much smaller than the area, we need to interpolate", but the body samples one
  cell. A port must not add interpolation: no shipped lightmap is resampled anywhere in
  `core/`.

**Consumer.** The only reader of the number is stealth: `Actor::TryToHide` takes
`lightness = GetLightLevel(Pos)` and compares it against a fixed reference of **43**
(`Actor.cpp:53`, `:11217`). The penalty formula, the unsigned wrap when the cell is darker
than the reference, and the third-edition `crelight.2da` branch (`:11220–11230`) are the
stealth law — [modal-states.md](../characters/modal-states.md)'s home; this page supplies
the input.

## 3. Day/night phases and the tint constants

The tints are file-scope constants (`Game.cpp:2277–2279`):

| Constant    | RGBA          | Comment in the source |
| ----------- | ------------- | --------------------- |
| `DreamTint` | `f0 e0 d0 10` | light brown scale     |
| `NightTint` | `80 80 e0 40` | dark, bluish          |
| `DuskTint`  | `e0 80 80 40` | dark, reddish         |

`Game::GetGlobalTint` (`Game.cpp:2281–2308`) decides, in this order:

1. **Dream area** (`AreaFlags & AF_DREAM`, `Map.h:60`) → `DreamTint`. (The dream _shading_ —
   sepia — is a separate flag; see [rendering](rendering.md#grey-and-sepia-pause-time-stop-dreams).)
2. **Outdoor day/night area** → the hour decides. The test is an exact mask:
   `(AreaType & (OUTDOOR|DAYNIGHT|EXTENDED_NIGHT)) == (OUTDOOR|DAYNIGHT)` (the bits are `MapEnv`,
   `Map.h:67–78`: `AT_OUTDOOR` 1, `AT_DAYNIGHT` 2, `AT_WEATHER` 4, `AT_EXTENDED_NIGHT` 0x40), so an
   **extended-night
   area is excluded** — it swaps its tileset instead (`Map::ChangeMap`, `Map.cpp:3442–3459`).
   PST's day/night (`AT_PST_DAYNIGHT` + `GFFlags::PST_STATE_FLAGS`, `Map.h:77`) takes the same
   branch.
   _When_ the swap fires on a clock jump is [clocks.md](../runtime/clocks.md)'s law.
3. Otherwise no tint.

The phase table of upstream, hours 0–23 (`Game.cpp:2292–2297`), in the order the code tests them:

| Hours        | Phase     | Tint        |
| ------------ | --------- | ----------- |
| 23, 0, 1     | night     | `NightTint` |
| 2, 3, 21, 22 | dusk/dawn | `DuskTint`  |
| 4 … 20       | day       | **none**    |

**What the port draws** (port deviation, rule 25; DAYLIGHT-1). Upstream's table has full day at four in the morning, and two hours
of a hard red that fall and go in one frame; snow shows it worst. The original engine fades, and upstream took the colors of its
rain from there, with the right hours (`Game.cpp:2431–2437`). `Game.getGlobalTint` has the same hours and the original's lights:

| Hours    | Light                                                 |
| -------- | ----------------------------------------------------- |
| 6 to 7   | from night to `180 200 255` at half past, then to day |
| 7 to 21  | day, no tint                                          |
| 21 to 22 | from day to `255 200 200` at half past, then to night |
| 22 to 6  | night, upstream's `128 128 224`                       |

The night of the original is `100 100 200`, a darker blue in which figures are hard to see; upstream's stays. The light changes at most 64 times in such an hour, because a new light shades the palettes of all visible pictures anew. Upstream's table
stays as `Game.getStealthTint`, for the stealth law alone: that subtracts the tint and was made for those numbers.

`Game::IsDay` (`Game.cpp:2325–2333`) answers a _different_ question and must not be confused
with the tint: it returns true for hours **6…20 inclusive** (dawn is not day), and it is what
drives the day/night tileset swap (`Game.cpp:704,1502`), the song change (`:1456`) and the
rest-dream pick (`:1713`). So 4 and 5 o'clock
are "day" for the stealth tint and "not day" for `IsDay`; that gap is upstream's, not a port artefact.
The hour itself comes from `core->Time.GetHour(GameTime)` — the clock arithmetic and its census
are [clocks.md](../runtime/clocks.md).

Where the tint is _folded into a draw_ is
[draw-order's global-tint section](draw-order.md#global-tint-application-round-674-batch-297)
(`Game::ApplyGlobalTint`, `Game.cpp:2311–2323`); which object
kinds read the lightmap is
[map-rendering §5](map-rendering.md#5-lighting-tint-per-object-from-the-lightmap). This page
stops at which tint applies, and why.

## 4. Weather

**The area side.** Four probabilities are words in the ARE header at `0x4A`–`0x50` — _not_
dwords, and the `AreaType` word before them is at `0x48` (`AREImporter.cpp:279–290`,
`MapEnv` is an `ieWord`; the fields land on `Map::Rain/Snow/Fog/Lightning`,
`AREImporter.cpp:1467–1470`; `Map.h:291–294` holds them). The next word, `0x52`, is wind speed,
which the EEs re-purpose as water alpha and the engine ignores; `0x54` is where the
version-dependent block after the header begins (`AREImporter.cpp:311`).

**The gate.** `Map::HasWeather` (`Map.cpp:3285–3291`) needs
`(AreaType & (AT_WEATHER|AT_OUTDOOR)) == both` **and** a true `Weather` dictionary entry. So an
area can carry a 100 % rain chance and never rain because it lacks the `AT_WEATHER` bit — the
area's words are a probability, not a promise.

**The roll.** `Map::GetWeather` (`:3293–3306`) draws `core->Roll(1,100,0)` up to three times, in
this order:

1. `Rain >= roll` → and then `Lightning >= roll` decides `WB_RARELIGHTNING|WB_RAIN` vs `WB_RAIN`;
2. else `Snow >= roll` → `WB_SNOW`;
3. else `WB_NORMAL`. Fog is a `TODO` upstream ("when we start drawing it").

Note the retry order and that a failed rain roll still consumes a roll before snow is tested —
a scripted random source sees `[rain, (lightning), snow]`.

**The bits** (`Game.h:77–95`): the type values `WB_RAIN 1 | WB_SNOW 2 | WB_FOG 3` — `WB_FOG` is
not a bit of its own but 3, i.e. rain|snow (`WB_TYPEMASK 3`, `:82`); rain intensity
`WB_LIGHTRAIN 4 | WB_MEDIUMRAIN 8 | WB_HEAVYRAIN 12`; wind `0x10/0x20/0x30`; lightning
`WB_RARELIGHTNING 0x40 | WB_MEDLIGHTNING 0x80 | WB_HEAVYLIGHTNING 0xc0`; and `WB_HASWEATHER`
(`Game.h:97`).

**The frame.** `Game::DrawWeather` (`Game.cpp:2362–2392`) is called from `Map::DrawMap`
(`Map.cpp:1135`) and is a no-op without a `weather` object (`Game.h:279`) or without
`area->HasWeather()`. It sets the particle region to the viewport, draws at the origin, and only
when `update` is true does it: fade a growing storm out if neither rain nor snow is active
(`P_GROW → P_FADE`, phases in `Particles.h:29–31`), run `Particles::Update` (30 fps emulation,
`Particles.cpp:237–328`), clear `WB_INCREASESTORM` when it drew something, and — when
`WB_HASWEATHER` is unset — roll the area's weather and start it (`StartRainOrSnow(true, …)`,
`:2311+`). `StartRainOrSnow` — which returns early when `conditional` and rain or snow is already
falling (`:2313–2316`) — sets `WeatherBits = w | WB_HASWEATHER` and starts the matching audio
(`DS_RAIN`/`DS_SNOW`/lightning, port `Game.js:1641–1685`).

**A dead branch, recorded.** `GetGlobalTint`'s weather case (`Game.js:1466–1469`) returns `nullptr`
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

43 areas carry `OUTDOOR|WEATHER`; the **eight** that carry weather words without it never roll
(`AR0011`, `AR0028`, `AR0600`, `AR0700`, `AR1500`, `AR2800`, `OH4100`, `OH5300`).

## 5. The port's mapping

`packages/engine/src/core/Map.js` — `getLighting` (`:809–814`), `getLightLevel` (`:818–828`),
`getWeather` (`:3108–3118`), `hasWeather` (`:3162–3172`);
`packages/engine/src/core/Game.js` — the three tint constants (`:87–89`), the weather bits
(`:61–63,100–101`), `isDay` (`:867–870`), `getGlobalTint` (`:1514–1543`), `applyGlobalTint`
(`:1777–1790`), `startRainOrSnow` (`:1642–1685`), `drawWeather`
(`:2020–2035`);
`packages/engine/src/core/TileOverlay.js:58–61` for the tile-pass tint;
`packages/engine/src/plugins/AREImporter/AREFormat.js:225–231` for the word offsets.

The port's `getGlobalTint` reads the hour through `this.time?.getHour?.(this.gameTime) ?? 0`
— a harness seam, so a map with no clock reads hour 0 (night) rather than crashing. Every
branch above is ported 1:1; the tint constants are `Color` values with the alpha bytes from
`Game.cpp:2277–2279`.

## 6. Deviations and honest gaps

- **One deviation, recorded in §1**: a harness map with no tile grid falls back to white where
  upstream would read black. Everything else — the arithmetic, the phase table, the gate and the
  roll order — matches `Game.cpp`/`Map.cpp`; the unsigned wrap in `getLightLevel` is deliberate.
- **The weather raster is unpinned**: `Particles::Draw` needs a video surface and a particle
  pool; a chapter test can pin `WeatherBits` transitions (the port's `drawWeather` with a fake
  `weather` object) but not the pixels. A software-seam test would need a `Particles` fixture
  with a bitmap and a fixed millisecond clock.
- **Lightmap palette values are not pinned**: they are per-area assets (`LM` BMP). The pin here
  uses a synthetic `queryLighting`; measuring a shipped lightmap's colours needs the MOS/BMP
  palette path, which the area loader has but no headless fixture drives yet.
- **The stealth roll is pinned elsewhere**: its arithmetic (2e reference 43 and the 3e
  `+ 10`) is stated on [modal-states.md](../characters/modal-states.md) and pinned by
  `packages/engine/test/r1564-actor-trytohide.test.js:146`; this page only supplies the number.
