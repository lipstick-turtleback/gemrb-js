# Audit — rendering, audio, game state, magic, animation, text: six more sweeps (2026-12-16)

Scope: the owner asked to keep looking for gameplay and UI bugs. The previous
three audits (SIGN-1…5, ATTR-1…8, UI-INT-1…11) had already covered the importers,
stat storage, scripting, combat maths, GUI number formatting, persistence,
character sheets, inventory/stores, world clock and the UI's own layout maths, and
each left a "checked clean" list. This round opened six areas none of them had:

| area                                              | verdict                                                  |
| ------------------------------------------------- | -------------------------------------------------------- |
| rendering (world raster, tiles, lightmaps, blits) | **1 P1** (shared lightmap colour mutated in place), 1 P4 |
| audio (volumes, channels, decoders, SDL_mixer)    | 1 P4                                                     |
| game and party state, save/load mapping           | no defect — two candidates disproven with probes         |
| magic (spellbooks, casting, protections)          | 1 P3                                                     |
| animations, timers, per-frame scheduling          | the same **P1**, plus 1 P4 for a sprite alpha width      |
| text, strrefs, tokens, encoding                   | **1 P2**                                                 |

Five defects: one corrupts the scene, one blanks a tooltip, three are width or
contract gaps. Every one is pinned, and the one P1 explains a player-visible
symptom that had no ledger row.

## Findings

| id    | severity | subsystem · port location                                                                                              | oracle cite                                                                                                                                                                       | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | status      |
| ----- | -------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| RND-1 | **P1**   | engine · `core/Map.js:722–725` (`getLighting`), drawn at `:2331` (NoShadow area animations) and `:2410` (ground piles) | `core/Map.cpp:1000–1005` + `:1086–1087`; `Map.h:437` — `Color GetLighting(…) const` **returns by value**; `Game.cpp:2227` — `void ApplyGlobalTint(Color& tint, BlitFlags& flags)` | `Palette.getColorAt` hands out the palette's **own** `Color` object, so `getLighting` returned the live lightmap entry. Both draw sites pass it straight to `applyGlobalTint`, which — with `COLOR_MOD` already set, which it is — runs `shaderTint(globalTint, tint)`, mutating its argument **in place**. C++ copies twice (`GetLighting` returns a value, `AreaAnimation::Draw` takes `Color tint` by value), so the palette entry is never written. In the port every drawn NoShadow area animation and every pile re-multiplies that cell by the global tint **once per frame**, so at dusk and night the cell decays `255,255,255 → 170,31,31 → …` toward black, permanently (the palette is the map's). `getLightLevel` reads the same cell, so lighting-driven behaviour degrades too. Reachable in normal play: 15 of 19 sampled BG2:EE areas are `OUTDOOR\|DAYNIGHT` and ship NoShadow animations (AR1200 37/37, AR1600 35/35, AR1100 34/36, AR0400 20/50, AR0700 4/55) and piles (AR0700 30, AR0400 22, AR1600 11); `getGlobalTint()` returns `DUSK_TINT`/`NIGHT_TINT` at phases 23/0/1/2/3/21/22, which is exactly when the multiply runs. The suite never caught it because every fixture's `applyGlobalTint` stub returns `{tint, flags}` without mutating. | fixed r2088 |
| TXT-1 | P2       | GUI · `GUIScripts/Container.js:452` (and `pst/FloatMenuWindow.js:497`)                                                 | `GUIScripts/Container.py:286`, `pst/FloatMenuWindow.py:366` → `GUIScript.cpp:9127–9130` `(signed) item->GetItemName(…)`                                                           | The unidentified-name fallback tests `ItemNameIdentified === -1`, but the value is a raw `ieDword` read (`ITMImporter.js` `readDword()`), so it is `0xFFFFFFFF` and the compare is dead: the tooltip is set to the INVALID strref, which resolves to `""`. Measured on shipped data: **74 of 730** PST:EE ITMs have `ItemName` set with `ItemNameIdentified == 0xFFFFFFFF`, and PST has no identification mechanic, so pile and quick-slot slots carry the IDENTIFIED flag and take the dead branch — GemRB shows the name, the port shows a blank tooltip. The in-tree idiom is `(ref \| 0) === -1` (`pst/GUIINV.js:358`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | fixed r2088 |
| MAG-1 | P3       | engine · `core/Spellbook.js:244, 279, 300, 306, 789`                                                                   | `core/Spellbook.cpp:353, 552, 579, 619, 736` — every one declares `unsigned int level`                                                                                            | The bounds guard is a signed compare, but C++'s parameter is `unsigned`, so `level = -1` folds to `0xFFFFFFFF` and the oracle returns `0`/`null`; the port falls through to `this.spells[type][-1]` and throws `TypeError`, where C++ continues the book-type loop. `lvl = spl.SpellLevel - 1` is −1 for any `SpellLevel == 0` SPL (200 shipped: 157 innate, 15 wizard-type, 1 priest-type). Unreachable on shipped data — the only caller, wild-surge row 65, needs a wizard book holding a level-0 spell, and 0 of 210 shipped op-147 features and 0 of 203 scrolls name one — fixed because a throw is the wrong answer where the oracle has one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | fixed r2088 |
| RND-2 | P4       | engine · `core/Scriptable/Actor.js:6315`                                                                               | `core/Scriptable/Actor.cpp:8689` — `uint8_t trans = std::min<uint8_t>(Modified[IE_TRANSLUCENT], 255);`                                                                            | `std::min<uint8_t>` converts both operands **before** comparing, so C++ truncates the stat mod 256 and then clamps: 300 → 44 → alpha 211. The port only clamps, so 300 → alpha 0 (invisible). Unreachable on shipped data (26 opcode-66 effects, all `Parameter2 = 0`, `Parameter1 ≤ 150`; CRE translucency is an `ieByte`), fixed as the width the oracle declares.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | fixed r2088 |
| AUD-1 | P4       | engine · `plugins/ACMReader/ACMReader.js:275–278`                                                                      | `core/SoundMgr.h:29–35` — `((samples / channels) * 1000) / sampleRate` with `size_t`/`uint8_t`/`uint32_t`                                                                         | Two truncating integer divisions in C++; the port returned a fraction (`62238.095238…`). Its two siblings already floor (`core/SoundMgr.js:46`, `OGGReader.js:171`), so this reader disagreed with the contract it implements. Inert in the boot path (`soundMgrOf` re-wraps with the integer formula), visible to any direct reader use.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | fixed r2088 |

## Disproven in this round (do not re-file)

- **Party order lost on load** (`game-state`). `importGame` → `restoreGamActor` →
  `joinParty` looked like it renumbered the party, but `setPersistent(partyOrder+1)`
  sets `InParty = partyslot & 0xff` first (`Actor.cpp:5755–5763`), so
  `JoinParty`'s `if (!actor->InParty)` never fires. Probe: a GAM saved after
  `SwapPCs(1,2)` reloads `InParty [2,1]` and re-exports `[1,0]`.
- **`resolveTags` off-by-one on a 32-char token** (`text-strings`).
  `ieVariable` is `FixedSizeString<32>`, i.e. `char str[33]`, so `sizeof-1 == 32`
  and `TLKImporter.js`'s `IVAR_MAX = 32` is exact.
- **`csound`'s `'*'` arm** (`text-strings`) — `boot.js:4356` already skips `*` rows,
  so the port's `else if (csound[idx])` sees the same zeros as upstream.
- **`pst/GUIREC.js:502`'s `BestKilledName === -1`** — `PyLong_FromStrRef` is
  `PyLong_FromLong(ieDword)`, so upstream is `4294967295` there too; the dead
  compare is upstream's, reproduced.
- **`AmbientMgr`'s `-1` delay** (`audio`) — C++ stores `-1` into a `tick_t`, which
  wraps to "expire immediately", exactly what the port's plain `-1` does, and the
  caller drops the value.
- **`GetTotalPitch`'s wrap**, **`RingBuffer.consume`'s upstream clobber**,
  **`Disposable()`/LRU inversion**, **`ACMReader` stereo `samplesLeft`** — each is
  either upstream's own behaviour reproduced or unreachable with the shipped
  geometry; recorded, not filed.
- **`CharAnimations`' `std::min` colour clamp**, **`area2`'s vertex products**,
  **`Y`-axis fog**, **`Formations`' `min > 200` arm** — unreachable at shipped
  magnitudes (census numbers in the area sections below).
- **`check = dice + IE_SURGEMOD`'s missing wrap** — every shipped op-281 record is
  `MOD_ABSOLUTE` with a positive parameter, so `SURGEMOD` is never bit-31.

## Checked clean (do not re-audit)

- **Rendering.** `TileProps`/`Searchmap` grid construction (`floor(w·64/16) ×
CeilDiv(h·64/12)`, verified against six shipped areas where the LM/SR/HT images are
  exactly the computed size and 100 % covered, AR0602 = 308×299); the light model
  (`(c−tint)·114 … /2550`, the `>>> 0` unsigned return, the phase table,
  `AT_PST_DAYNIGHT`, `tint.a = 255`); `FogRenderer`'s `halvingBits`/`fillBits`
  smoothing and the `p/32` cell fold; `TileOverlay`/`TileMap` visible-range and
  `NextFrame` order; WED polygons, hover baselines, wall groups, `AddOverlay`'s
  `animspeed == 0 → 15`; TIS/PVRZ page arithmetic and the AR1700 colour key;
  `Pixels.js`' shaders (including `expand`'s and `ShaderAdditive`'s faithful
  wraps); `blitGameSprite`'s two-stage `Frame.origin` subtraction; `drawMap`'s
  painter merge with the `0x7fffffff` sentinels. Census: 423 areas / 3 443 area
  animations, `transparency ≤ 90`, `height −357…807` (which is why the signed read
  matters).
- **Audio.** Every volume expression (`128·v/100` in four places, `MIX_MAX_VOLUME =
128`, no 0..255 crossover), all ten `AudioSettings` presets, the 25-channel
  `SFXChannel` map, `sndchann.2da` byte-identical to the vendored default, the
  music/combat-music counters, ambient scheduling, `ChannelManager` recycling,
  positional panning (a transcription of `pseudoAtan2` matched the port on 440
  view/source pairs, 0 mismatches), the OGG/ACM/WAV readers drained to 100 % on real
  files, the ACM unpacker's 20 fill procedures and the synthesiser, and the
  SDL_mixer proxy's CVT/clamp paths.
- **Game state.** GAM header widths at their type extremes (every 32-bit field
  survives `0xFFFFFFFF`, every 16-bit `0xFFFF`, `GameTime` re-saves as C++'s
  unsigned `/15`); roster bookkeeping and the party-order probe above; selection
  and the party-key loops; formation offsets and `vec.y *= 0.75f`; gold's
  `max(0, signed+add)`; difficulty tables and the Story-Mode arm; journals
  (including the `Solved` group branch's fall-through); `PCStatStruct` defaults and
  the extended block; the save order, `SavedExtension` priorities and `CanSave`'s
  ten refusals; `WriteWorldMap`.
- **Magic.** All 59 `Spellbook` functions side by side (including the `ieWord`
  `++` slot counts, `LearnSpell`'s `CountBits`/`log2`, `AddSpellInfo`'s
  next-header rule, and the `CopyFrom` `NoClone` holder sharing); the priest/wizard
  per-level tables and the `*`-cell default law; `learnSpell`'s scribing chance
  with the specialist ±15 arm and the `intmod` row fix; the wild-surge gate, rows
  `+ 0 1 2 3 4 5 6 7 8`, `modifyProjectile`'s multiply-before-divide; the whole
  immunity/bounce family with its `BNC_*`/`IMM_*` constants; casting time's
  `(int)` on both operands and the `imul … / 10`; the GUI cast seam; CLAB grants;
  spell-state bit math; `lvlmodwm`.
- **Animation.** `Animation.js` (frame wrap, `trunc(1000/fps)`, the pause-gap
  shift), `AnimationFactory`, `AreaAnimation`, `Particles`' 30 FPS gate,
  `Scriptable`'s timers/queue (`Math.imul(expiration, ticksPerSec) >>> 0`),
  `GlobalTimer`'s fades and the `fadeToCounter > fadeFromMax` upstream quirk,
  `Schedule`, `CharAnimations`' stance/colour/paperdoll paths, `ScriptedAnimation`'s
  phase machine.
- **Text.** `resolveTags`' arms and the token set/order, `ExternalToken`'s typed
  reads, `GetString`'s reserved routing and RTrim, csound/voice sets,
  `GetDefaultName`, `classStrRef`/`raceStrRef`'s `index_t` default, `Item::
GetItemName/Desc`'s signed ladders, tooltips' HP banding, and the encoding seam
  (EE → UTF-8, classic → `{enc}.ini`, the CP1252 table over all 32 C1 bytes).

## Reproduce

```sh
npm run check:ie-numbers                     # both ratchets unchanged by this round
node --max-old-space-size=1024 --test packages/engine/test/r2088-render-audio-text-seams.test.js
# the P1 probe (before/after): a mutating applyGlobalTint on a real map cell
#   node --max-old-space-size=1024 grb-tmp/probe-lighting-reach.mjs
```

## Artifacts

| What                      | Where                                                                                                     |
| ------------------------- | --------------------------------------------------------------------------------------------------------- |
| Pins                      | `packages/engine/test/r2088-render-audio-text-seams.test.js` (five cases, one per finding)                |
| The lightmap-by-value law | [`mechanics/presentation/lighting.md`](../../mechanics/presentation/lighting.md) § 0 "The tint is a copy" |
| Ledger                    | [`found-issues.md`](../../found-issues.md) `2026-12-16T00:00Z`                                            |
