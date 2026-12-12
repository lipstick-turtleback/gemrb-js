# Rendering order & z-order (GemRB ground truth)

How the original engine composes one world frame — background → entities →
fog → text — and how actors/enemies/objects/items/spell effects are depth
sorted. Dug once from `_blobs_/gemrb-master` on 2026-11-07 (cite paths are
relative to its `gemrb/` dir). Per AGENTS.md rule 10 this replaces re-reading
the C++ for these questions.

## Entry point

The viewport's per-frame draw is `GameControl::DrawSelf`
(`GUI/GameControl.cpp:577`), whose world part is a single call
`area->DrawMap(viewport, fogRenderer, debugFlags)` — "drawmap should be here
so it updates fog of war" (`GUI/GameControl.cpp:591–592`). Selection rects and
on-screen display text come after (`GUI/GameControl.cpp:603–620`) — in grb-js
those are DOM/HUD, which already sits above the canvas.

## Map::DrawMap — the authoritative layer stack

`Map::DrawMap` (`core/Map.cpp:920`) carries a verbatim strategy comment at
`core/Map.cpp:941–950` ("1. Draw background … 9. draw text"); the code
matches it. Bottom → top:

1. **Fullscreen background override** when an area video background is active
   (`Map.cpp:953–958`) — replaces all terrain art.
2. **Terrain + wall/roof overlays**: `TMap->DrawOverlays(viewport, rain, flags)`
   (`Map.cpp:975`); timestop tints everything GREY, dream areas SEPIA
   (`Map.cpp:959–966`); weather phase is passed in so overlays can pick
   rain/snow sheets.
3. **Target reticles** — "draw reticles before actors" (`Map.cpp:981`):
   waypoint/destination markers of the selected party go _under_ the sprite
   stack.
4. **Wall stencils** are rebuilt (`Map.cpp:983–985`), then **background area
   animations** — every `AreaAnimation` whose `GetHeight() ==
ANI_PRI_BACKGROUND` (`-9999`, `AreaAnimation.h:18`, set by the
   Background flag `AreaAnimation.cpp:126`) — are drawn before anything
   else (`Map.cpp:987`, `1013–1019`). Other area animations do _not_ get a
   pass here; they join the depth sort below.
5. **Info-point / container / door / trap outlines** (`Map.cpp:1021`,
   colors + "traps always take precedence" `GUI/GameControl.cpp:540–556`).
6. **The interleaved entity loop** (`Map.cpp:1024–1143`): actors, ground
   piles, area animations, scripted animations (spell VVC cells), projectiles
   and particles are merged **by height into a single painter pass** by
   `SelectObject` (`Map.cpp:86–140`):
   - Actor depth key = **`Pos.y` — the feet row in world pixels**
     (`Map.cpp:88–92`). _Not_ the searchmap cell row, _not_ the sprite top.
   - Area animation key = `Pos.y + GetHeight()` (`Map.cpp:95–98`); a positive
     height (canopy trees, roofs) lets it cover actors standing south of it.
   - Scripted (spell) animation key = `Pos.y` (`Map.cpp:101–104`); its
     `XOffset/YOffset/ZOffset` are orientation/height-relative
     (`ScriptedAnimation.h:110`) — e.g. `ZOffset = -1` puts an effect under
     an actor, `ZOffset = height` over it (`Scriptable/Actor.cpp:1347`,
     `2325`), `circleSize*20` for ground-sized glows
     (`core/GameScript/Actions.cpp:7378`), the PST `±9999` twins force a strict
     under/over pair (`plugins/PSTOpcodes/PSTOpcodes.cpp:267–279`).
   - Projectile / particle key = `GetHeight()` (`Map.cpp:107–118`);
     projectiles are inserted into the list already sorted by height
     (`Map.cpp:2473–2480`).
   - **Ground piles — CORRECTED 2026-11-18** (re-read of `SelectObject`, `Map.cpp:86–140`): the
     function first returns `ACTOR` whenever the _candidate_ actor is `STATE_DEAD`, otherwise returns
     `PILE` whenever any pile remains, and only then compares heights. So piles paint **after the
     Display-queue/dead actors and before every living actor, area animation, scripted animation,
     projectile and particle** — i.e. a corpse lies _under_ the pile, and the pile lies under
     everything alive. (The in-code comment "piles should always be drawn last" refers to being picked
     _last_ by the selector, which makes them paint at the bottom of the live stack — not on top.)
   - **Which actors paint at all** (`SetPriority`, `Map.cpp:2402–2430`; `GenerateQueues` `:2432–2455`):
     `Display` = active-and-twitching-idle actors, or inactive actors in `TWITCH`/`DIE` stance (draw only);
     `RunScripts` = scheduled actors (active, or activated now because visible / `ForceScriptCheck`);
     `Ignore` = everything else (**out of schedule, or dormant and unseen ⇒ not drawn**). Display-queue
     actors get depth key `0` (`if (q) actorh = 0`, `:93–94`), so they precede all other objects. Ties between
     object kinds resolve in the order projectile → spark → area anim → scripted anim → actor (`:131–136`).
   - Actor iteration: two priority queues — `Priority::RunScripts` (active)
     and `Priority::Display` (dead/idle, draw-only) (`Map.h:220–226`,
     `Map.cpp:2438–2463`). Each queue is sorted by `Pos.y` descending
     (`SortQueues` `Map.cpp:2465–2471`) and walked from its tail — i.e.
     **ascending y, top of screen first** — Display queue exhausted before
     active actors (`GetNextActor` `Map.cpp:790–808`; loop setup
     `Map.cpp:1027–1030`), display-only actors counting as key 0 while their
     queue runs. Net effect: dead/inert actors are the entity floor, active
     ones interleave by feet-row with effects and animations.
7. **Weather particles** after all entities (`Map.cpp:1145–1148`).
8. **Debug overlays** (searchmap, lightmap, …) (`Map.cpp:1150–1153`) — this
   is the debug class our HUD dots/markers belong to.
9. **Fog of war** (`Map.cpp:1155–1170`).
10. **Overhead text — "This must go AFTER the fog!"** (`Map.cpp:1172–1173`),
    so speech/HP floats are never buried by fog or sprites; iteration order
    info points → containers → doors → actors (`DrawOverheadText`
    `Map.cpp:1182–1199`).
11. Debug wall polygons, last of all (`Map.cpp:1175–1180`).

The direct `GemPolygon` port sorts scanline intersections at the bottom
of each trapezoid, including vertex and self-intersection Y levels. It
clips raster spans to the authored bounding box, leaves the final scanline
empty, and tests the first span whose left edge is at or before the queried
X. That final rule can reject points in a later span of a concave polygon.
`WallPolygon` orders baseline endpoints by X then Y and suppresses
occlusion when disabled (`Polygon.cpp:33–171,177–368`).

## What one actor draw contains (`Actor::Draw`, `Scriptable/Actor.cpp:8670–8848`)

Inside its depth slot, bottom → top:

1. Attached VVC effects with `YOffset < 0` (under the actor — shadows,
   ground glows) (`Actor.cpp:8714–8719`); world-space VVCs don't live here,
   they sort in the map loop above.
2. Selection ground circle / reticle (`Actor.cpp:8721–8729`).
3. Mirror-image copies behind + motion-blur copies behind
   (`Actor.cpp:8762–8792`).
4. **Shadow animation parts** (`Actor.cpp:8794–8796`).
5. **The actor itself**: `currentStance.anim` parts (body + per-equipment
   parts such as weapon/shield) drawn in the part z-order for the current
   orientation (`GetZOrder` `CharAnimations.cpp:1389`, applied
   `Actor.cpp:8423–8431`) so a weapon flips between behind/in-front of the
   torso as the actor turns. Draw position is `Pos - viewport.origin`, then
   `y -= GetElevation()` for flying/offset actors (`Actor.cpp:8761`).
6. Blur/mirror copies in front, then attached VVC effects with
   `YOffset ≥ 0` (over the actor) (`Actor.cpp:8818–8850`).

Tints (`Actor.cpp:8687–8707`): translucency, invisibility, blur, per-position
lighting, global tint.

## How the frame for an actor is picked and ticked

`Map::DrawMap` calls `actor->UpdateDrawingState()` before every draw
(`Map.cpp:1050`; `Actor.cpp:8568–8602`), which runs `Actor::AdvanceAnimations`
(`Actor.cpp:8402–8470`) once per displayed frame:

- **Stance** (`GetStance()`, `IE_ANI_*` 0–17, `CharAnimations.h:31–50`) is
  set by actions: `IE_ANI_WALK` on move (`Scriptable/Movable.cpp:529`), attack
  slash/backslash/jab per weapon prof (`Actor.cpp:7479`), `IE_ANI_CAST`,
  `IE_ANI_DAMAGE` (`4119`), `IE_ANI_DIE` (`5667–5668`); idle creatures sit
  in `IE_ANI_AWAKE` with a random 1-in-25 `IE_ANI_HEAD_TURN` per tick
  (`HandleActorStance` `Actor.cpp:8852–8868`); `autoSwitchOnEnd` snaps back
  to `nextStanceID` after one-shot stances (`Actor.cpp:8856–8859`).
- **ResRef + cycle per (stance, orientation)** via
  `CharAnimations::GetAnimation` (`CharAnimations.cpp:813`): avatars.2da
  gives the animation mode for `IE_ANIMATION_ID`; mode-specific suffix code
  builds the BAM name (`GetAnimResRef` `CharAnimations.cpp:1244–1340`) — in
  `IE_ANI_ONE_FILE` mode the cycle index is literally
  `Cycle = one_file[stance] * 16 + Orient` (`CharAnimations.cpp:1281`).
- **Frame clock**: the first (body) part calls `Animation::NextFrame()`
  (`Animation.cpp:71–121` — 15 fps default `ANI_DEFAULT_FRAMERATE 15.0f`,
  `Animation.h:19`; ported literally in `apps/web/sprites.js`), every other
  part follows with `GetSyncedNextFrame(*first)` (`Animation.cpp:126`);
  immobile actors hold the last frame (`Actor.cpp:8445–8451`). Clocks are
  wall-time (`GetMilliseconds`) — animation advances even while scripts are
  frozen, which is why our host ticks animation clocks on
  `performance.now()`, not sim ticks.

## Mapping to grb-js (engine-owned since 2026-11-19)

The stack above is `AreaMap.drawMap` in `packages/engine/src/core/Map.js`, a port of
`Map::DrawMap` that draws through the engine `Video` (`core/Video/Video.js`; browser driver
`@grb/platform-web/sdl-video`, GemRB's SDL driver on `@grb/sdl`). `apps/game` calls GameControl's outline passes and
`map.drawMap(viewport, fogRenderer, debugFlags)` once per frame, into a driver buffer the
size of the visible world rect, then scales that buffer onto the canvas. Zoom is a host
feature GemRB doesn't have; it is a view transform only. The "Highlight objects" checkbox is
GemRB's Alt key (`DEBUG_SHOW_CONTAINERS | DEBUG_SHOW_DOORS`, GameControl.cpp:587–592).

| GemRB                                    | grb-js                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------- |
| `TMap->DrawOverlays`                     | engine: `TileMap.drawOverlays` → `TileOverlay.draw` over the WED/TIS tiles   |
| background area animations, the painter  | engine: `selectObject`, `AreaAnimation.draw`, `Container.draw` (piles),      |
| merge (actors, piles, VVCs, projectiles, | `ScriptedAnimation.draw`, `Projectile.drawView`, `Particles.draw`            |
| sparks)                                  |                                                                              |
| `Actor::Draw` sprite parts               | engine: `Actor.draw` + `CharAnimations.getAnimation` (draw-move milestone 3) |
| wall stencils                            | engine: `redrawScreenStencil` / `drawStencil` / `setDrawingStencilFor*`      |
| fog, overhead text                       | engine `FogRenderer`; overhead text stays DOM (world labels)                 |

No interim drawing seams remain: actors draw through the engine since milestone 3 and
terrain since milestone 4 (2026-11-20). The host only scales the world buffer and adds DOM
text and HUD.

Known deviations:

- **Area animations are not hidden by WF_COVERANIMS walls.** This is the owner's product call
  (2026-11-18), applied in `setDrawingStencilForAreaAnimation` and switchable with
  `services.honourCoverAnims`.
- **Name labels are a harness feature.** BG2 shows labels only on hover or Tab; see the
  overhead-text spec.

### Ground circles

`Actor::Draw` draws its circle before its sprite (`Actor.cpp:8726–8742`).
`Selectable::DrawCircle` falls back to an ellipse with world-space radii
of 12 × 9 at size 1 and 16 × 12 per step above size 1
(`Selectable.cpp:20–28/32–59`). Size zero suppresses the circle.
The host takes the size from the avatar row and uses that ellipse.

The host uses the requested palette against live allegiance. Red follows
the attack-cursor verdict, green marks friendly actors, orange marks
neutrals, and grey marks inanimate or unknown actors. This palette differs
from GemRB's state- and allegiance-specific colors (`Actor.cpp:475–528`),
which include cyan for the default case. In the viewer selection increases
stroke weight, actor/enemy highlights gate nonparty circles, and dead
actors omit their circle (`Actor.cpp:8481–8490`). GemRB additionally gates
circles by visibility, cutscene state and feedback mode
(`Actor.cpp:8493–8548`).

### Overhead speech

GemRB draws actor speech after the world, one pass over actors
(`Map.cpp:1183–1200`). Its text rectangle starts above the actor at
`circleSize × 50` world pixels (`OverHeadText.cpp:94–101/169–172`).
In `apps/game`, the top of the displayed BAM cycle anchors a DOM stack above
each visible actor. The name, HP ratio and bar have separate rows. The camera
projects the anchor, while label sizes and gaps stay fixed in screen pixels.
Name labels follow hover or Tab (`GameControl.cpp:651–684`), and the bar also
appears on selected and recently damaged actors as feedback in the test host.

Authored speech uses the `DS_HEAD` flag or a dialog speaker event
(`Actions.cpp:1656–1671,1767–1788`). It wraps in a single contrast panel and
fades near the end of its six-second display (`OverHeadText.cpp:131–166`).
The web host puts the latest positive damage amount over the target for 1.4
seconds in its own row. Attack results and roll math remain in the game log
(`Actor.cpp:7548–7666`).

## Player body

`Actor::Draw` (`Actor.cpp:8670–8848`) supplies the same body draw path for
party and NPC actors. The web host now uses one feet-Y sorted pass for
both, with the same facing, READY/WALK selection and BAM hotspot. The
previous pass excluded party actors after loading their body art. Green
markers remain as the party fallback while art loads or is unavailable.
The enemy debug ring still applies only to non-party actors. The browser
regression observes a player body bitmap drawn at rest and during movement.

## TileMap overlay / tile storage (round 663, Batch 286)

The data side of layer 2 (`TMap->DrawOverlays`), pinned by
`batch286-tilemap-overlays.test.js`:

- `AddOverlay` / `AddRainOverlay` (`TileMap.cpp:125–141`) append to separate
  `overlays` / `rainOverlays` lists (**NULL is allowed**) and grow
  `XCellCount`/`YCellCount` to the overlay's `size.w`/`size.h` (max, never shrink).
- `ClearOverlays` (`TileMap.cpp:25–29`) drops both lists.
- `GetTile` (`TileMap.cpp:45–51`) is a bounds-checked accessor over the tiled
  objects (`tiles`); out-of-range (incl. negative, unsigned upstream) → null.

Finished round 665 (Batch 288, `batch288-tilemap-finish.test.js`): `AddTile`
(`TileMap.cpp:32–43`, builds a `TileObject` with open/closed tile indices),
`AdjustNearestTravel` (`TileMap.cpp:337–356`, nearest `ST_TRAVEL` info point by
squared distance, snaps the out-param point) and `UpdateDoors`
(`TileMap.cpp:105–110`, points every door at `overlays[0]` via
`Door.SetNewOverlay`, `Door.cpp:304–308`). `DrawOverlays` is the host rendering
seam (rule 5) — the host blits the overlay lists; the engine only owns them.
TileMap is now complete on the engine side.

### EE water cells draw as squares (upstream gap, 2026-12-12)

`TileOverlay::DrawOverlay` (`TileOverlay.cpp:63–96`) draws a water cell as three
layers. First the primary tile, then the water at `HALFTRANS` over the whole 64×64
square, then (with `LayeredWaterTiles`, which bg2/bg2ee `gemrb.ini:129` set) the
secondary tile with `BLENDED`. This fits classic BG2, where the secondary tile is the
terrain with a colour-keyed hole where the water shows.

BG2:EE's PVRZ tilesets swap the two tiles' roles. In AR0300 a cell with a secondary
tile has a primary that is transparent on 1054 pixels, and a secondary that is opaque
on exactly those 1054 pixels and transparent everywhere else. The draw order above
therefore leaves half-transparent water over the primary's 3042 opaque terrain
pixels. Water reaches terrain along every shoreline cell, as stepped 64-pixel squares
(live probe, 2026-12-12).

NearInfinity's `TilesetRenderer.drawTileBlended` composes a non-paletted cell by
per-pixel alpha:

- primary opaque, secondary transparent: primary only;
- both transparent: water;
- secondary opaque: the secondary blended with the water.

The Beamdog modding threads record the same role swap. The WED overlay's
`MovementType` field (NearInfinity `wed/Overlay.java:27`, "Alternate rendering" = 2)
is read by `WEDImporter.cpp:57` and never used. The port mirrors upstream, so the
artefact is upstream's own. Fixing it is a deviation from rule 11 and waits on the
owner (found-issues WATER-1).

## Viewport, culling and camera (boot host, round 913)

The world is drawn through a **viewport**, never as a whole-map blit. Dug from
`_blobs_/gemrb-master` (cite paths relative to its `gemrb/` dir):

- The viewport is a `Region(origin, size)` owned by the GameControl, initialized to the
  control's frame: `viewport(Point{0,0}, frame.size)` (`GUI/GameControl.cpp:101`).
  `GameControl::DrawSelf` (`GUI/GameControl.cpp:577`) draws the world with a single
  `area->DrawMap(viewport, fogRenderer, flags)` (`GUI/GameControl.cpp:591–592`).
- **Terrain culling**: `Map::DrawMap` passes the viewport straight to
  `TMap->DrawOverlays(viewport, rain, flags)` (`core/Map.cpp:975` →
  `TileMap::DrawOverlays` `core/TileMap.cpp`), so only tiles intersecting the viewport
  are drawn. Wall stencils are likewise rebuilt only for `WallsIntersectingRegion(viewport)`
  (`core/Map.cpp:983–985`).
- **Entity culling / placement**: each actor draws at `Pos - viewport.origin`
  (`Scriptable/Actor.cpp:8761`), so anything outside the viewport lands off-screen and is
  clipped by the video driver. The host culls actors to the visible rect (with a sprite
  margin) before drawing.
- **Camera centering**: with `ScreenFlags::AlwaysCenter` the viewport tracks the
  protagonist/selected actor: `vpVector = star->Pos - viewport.origin - Point(frame.w/2,
frame.h/2)` then `MoveViewportTo(viewport.origin + vpVector)` (`GUI/GameControl.cpp:422–435`).
  `MoveViewportTo` clamps the origin to the map: 64 px of overscroll left and right, 0 above,
  50 px plus the message window below, centred when the map is smaller
  (`GUI/GameControl.cpp:1727–1795`). On area
  load the camera is centered on the start position from `startare.2da`
  (`START_AREA`/`START_XPOS`/`START_YPOS`, `core/Game.cpp:425 LoadTable("startare")`).
- **Zoom**: GemRB's EE-style zoom (`GetScalePercent` = 20 + 5 × zoomLevel, 25–160%,
  `GUI/GameControl.cpp:2902–2913`) scales the viewport about its centre (`ScaleViewport`,
  `Region::Scale`, :2476–2489). Since milestone 5 the camera is the ported GameControl's
  viewport: the host sizes it to its canvas (`setFrameSize`) and scales the drawn world
  buffer by 100 / scale onto the canvas.

Host mapping (`apps/game/main.js`): the composed floor (core `composeAreaView`) is an
offscreen source canvas; the visible canvas is the viewport sized to the window. Each
frame blits only the source rect `(view.x, view.y, canvas.w/zoom, canvas.h/zoom)` to the
canvas, then draws culled actors under the `zoom / -view.origin` transform. Initial
character location for a new campaign comes from `startare` START_XPOS/YPOS.
On save startup, ChangeMap centers on the first selected party member or
slot 1 and SetScalePercent applies the saved EE zoom
(`Interface.cpp:864–876,3573–3594`, `GameControl.cpp:2759–2763,2902–2913`).

## Global tint application (round 674, Batch 297)

`Game::ApplyGlobalTint` (`Game.cpp:2227–2239`, pinned by
`batch297-game-globaltint.test.js`) folds the area's global tint (from
`GetGlobalTint`: dream / night / dusk) into a blit tint + flags. If `COLOR_MOD`
is already set it modulates via `ShaderTint` (`c = tint*c >> 8`, alpha kept);
otherwise it sets `COLOR_MOD` and takes the global tint at full alpha (255). The
upstream `Color&`/`BlitFlags&` out-params become the returned `{ tint, flags }`.
