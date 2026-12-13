# Design decision log

The living log holds the most recent entries, oldest first; every older entry
is preserved verbatim in the [decision-log archive](archive/README.md#decision-logs).
The latest archive, [rounds 2274–2299](archive/decisions/rounds-2274-2299.md),
ends just before the first entry below.

Append new decisions at the end of this file. Record the reason and authority
for each decision. Put behavioral detail in the [mechanics pages](mechanics/index.md)
and use [port status](port-status.md) for progress. When this log grows past
~500–700 lines, move the older entries verbatim into `archive/decisions/` and
list them in the archive index (AGENTS.md rule 7, owner directive round 864).
Never edit or delete past entries, and never rewrite this file wholesale: the
r2217–r2243 entries were lost that way and had to be
[restored from git](archive/decisions/rounds-2217-2243.md).

## Decisions carried forward

- **Preserve original data and follow GemRB behavior.** The project loads
  original game resources and ports GemRB's engine structure and behavior.
  Cite GemRB for runtime rules and use Near Infinity, WeiDU and IESDP to
  cross-check file layouts. Record disagreements, such as GemRB's signed CRE
  saves and resistances. [Reference sources](reference-sources.md)
- **Keep the engine portable and self-contained.** Plain JavaScript ES
  modules; `@grb/engine` mirrors GemRB's `core/` and `plugins/` and reaches
  the outside world only through injected platform services and the
  `@grb/sdl` proxy. The legacy sim and `@grb/core` are retired.
  [Platform interface](platform-interface.md) ·
  [SDL compatibility](mechanics/runtime/sdl-compatibility.md)
- **The engine draws its own GUI.** World raster, CHU windows, BAM fonts,
  the cursor and tooltips come from the ported `WindowManager` through the
  video seam. Host chrome only projects engine state and is retired piece by
  piece as upstream mechanisms land. [Draw order](mechanics/presentation/draw-order.md)
- **Keep game data local.** GPL-2.0-or-later applies to the port. The committed
  GemRB oracle backup and vendored GemRB engine tables are the sanctioned
  free-software exceptions under the repo's data rule. Vendored tables are
  a fallback below original resources and overrides.
  [Upstream GemRB and licenses](../../README.md#upstream-gemrb--our-oracle-and-our-thanks)
- **Verify each behavior headlessly.** Every ported behavior gets a unit
  test; the guarded `npm test` (BG2:EE data by default), the `check` gates and
  the web build pass before every commit. Playwright is deferred until full
  code parity. [Repository rules](../../AGENTS.md)

## Entries

- **2026-12-12 · r2300 · Combat pass; the soak harness runs the draw pass.** The owner
  confirmed continuing with fighting. Audit §7 found no engine bug:
  - kill XP sharing;
  - 15 retail duels (each kill shares exactly its `XPVALUE`; immunities, regeneration and
    Intelligence-drain death behave as in the original);
  - APR across 125 class/level/proficiency cases;
  - melee timing;
  - a 40-area fight soak.

  The soak harness was wrong in three places:
  - **Draw pass.** Melee damage rides the attack projectile, which fires on attack
    animation frame 8 (`Actor.cpp:7915–7931`), and frames advance only in the draw pass
    (`Map.cpp:1051`). `soak-area.mjs` and `soak-creatures.mjs` now call
    `updateDrawingState` on every actor each tick, as the combat tests do. Before this,
    every `FIGHT=1` soak logged hits that dealt no damage.
  - **HP grace period.** It now counts from each actor's first tick, because of the
    delayed checkHP clamp.
  - **APR bound.** The invariant now allows 0–40. APR is stored doubled and improved haste
    doubles it after the style bonus, so 26–28 is reachable.

  BO-7 stays open (r2288 reason).

- **2026-12-12 · r2301 · IWD:EE chargen portraits use IWD's `pictures.2da` (IWE-6).**
  A live walk of IWD:EE's start flow and chargen
  ([audit](archive/audits/audit-iwdee-chargen-2026-12-12.md)) found that the Appearance step showed only
  the empty portrait. The r2275 profile lets every bg2ee table replace the iwd one, so
  `pictures.2da` listed BG2's NPC portraits, which IWD:EE doesn't ship. The profile now
  keeps iwd's table, as r2279 did for `randitem.2da`. The choice is measured: across every
  overlapping table, `pictures.2da` was the clear outlier (1/48 bg2ee names resolve in
  IWD:EE, 20/20 iwd).
  - IWE-5 is disproven, and its `FocusWindow refused` text now says what it means: the
    window is not open.
  - IWE-7 (IWD:EE has no `S` small portraits) waits on an owner decision.
  - IWE-8 (`moverate.2da`) waits on a speed comparison.
- **2026-12-12 · r2302 · The created Shaman class button takes the slot below control 17 (IWE-9).**
  `GUICG2.py:45–49` creates the EE Shaman button at BG2:EE's literal (22, 416, 340, 32),
  because bg2ee's GUICG window 2 has no control 18. IWD:EE's window 2 is laid out
  differently, so the button landed under Barbarian and Shaman could not be picked. The
  literal is exactly "one pixel below the shifted control 17" on BG2:EE, so the port
  derives it that way: same numbers on BG2:EE, and a free slot on IWD:EE. The literal
  remains the fallback (rule 15: no BG2:EE layout baked in for other games).
  `r2302-class-shaman-slot.test.js` pins both games.
- **2026-12-12 · r2303 · IWD:EE scrollbar art is scaled down to its CHU size (IWE-2; owner decision).**
  IWD:EE redrew `GUISCRCW`/`GUISCRC` at 4× (64×88) for its own scaled `.menu` UI.
  GemRB's `ScrollBar::Init` widens a control to its widest frame (`ScrollBar.h:70–83`),
  so every CHU scrollbar drew 64 px wide over its list or text box. Upstream would do the
  same, which is why r2275 left it open. The owner has now asked for the fix. The seam is
  data plus one hook: the IWD:EE profile's `IWDEE_GUI_ART_SCALE` (`{GUISCRCW: 4, GUISCRC: 4}`),
  and the resource cache's `loadBamFactory`, which scales those factories' frames once
  through the ported `Video::SpriteScaleDown` (`AnimationFactory.scaleFramesDown`). No core
  GUI code checks the game (rule 15), and other games' tables are empty. Without a video
  driver (headless tools) the frames stay native and the cache logs it once per BAM. The
  set of scaled factories is a `WeakSet`, and the warning set is bounded by the table's
  keys (rule 21). `ROUNDBUT` stays at native size for now.
  `r2303-iwdee-gui-art-scale.test.js` pins it.
- **2026-12-12 · r2304 · `ROUNDBUT` joins the IWD:EE art scale table (IWE-2 closed).**
  The owner asked for the round buttons to be scaled like the scrollbars (r2303). IWD:EE's
  128×128 `ROUNDBUT` frames are the GUIOPT checkboxes, and they were clipped to their
  32×32 buttons, so every checkbox was invisible. The frames now go through the same
  once-per-factory `Video::SpriteScaleDown` at ratio 4. No code changed beyond the table
  entry and its test.
- **2026-12-12 · r2305 · Bound ability rolls and publish a complete set.**
  GUICG4.py:97–144 has no retry limit. To keep input responsive even with
  unreachable mod ranges or a stuck generator, GUICG4 checks the attainable
  3d6 range and allows 65,536 score draws per press across both loops. This
  safety limit can reject a very rare valid roll. On failure the engine logs
  the reason and keeps the previous scores and labels, or returns to CharGen5
  if no roll exists. The audit and gui-chargen-dispatch.test.js cover the
  fixed-score exception, the 75-point threshold and the live controls.
- **2026-12-12 · r2306 · IWD:EE movement rates (IWE-8).**
  Actor.cpp:399–429 notes EE animation INIs. GemRB lacks an iwdee profile.
  The port reads general.move_scale from the installed four-digit animation
  INI when the mounted table matches the inherited BG2:EE default. The
  per-boot lookup holds at most 256 rates or misses. Missing or invalid
  rates keep the normal table and frame fallback. Zero means stationary.
  The [audit](archive/audits/audit-iwdee-movement-2026-12-12.md) explains why substituting
  the classic IWD table would still give incorrect speeds.
- **2026-12-12 · r2307 · Kit carrying capacity.**
  GetMaxEncumbrance now loads optional encmod through GameData as in
  Actor.cpp:10368–10379. The regression test exercises named kit rows,
  percentage truncation, Strong Back and movement thresholds using a
  parsed 2DA. See the [audit](archive/audits/audit-encmod-2026-12-12.md).
- **2026-12-12 · r2308 · IWD2 domain spells and wizard scrolls.**
  Follow the four-argument actor call in GUIScript.cpp:8523–8525. Domain
  spells retain the level assigned by the cleric kit. IWD2 scrolls check
  the wizard book and skip the classic count limit. A character with
  mage levels learns into the wizard book (Spellbook.py:712–734,884–887).
  See the [spell learning audit](archive/audits/audit-domain-learning-2026-12-12.md).
- **2026-12-12 · r2309 · Scribing scrolls and identification feedback.**
  Use the existing LearnSpell and RemoveItem bindings for scrolls.
  The original GUI slot reaches RemoveItem, which reads the running game
  and translates the index once. PST feedback uses the flag-aware string
  reader and the PST close label (InventoryCommon.py:880–895,928–939).
  See the [audit](archive/audits/audit-scroll-inventory-2026-12-12.md).
- **2026-12-12 · r2310 · Record sheet ability tables.**
  Use the GUI ability binding for every row, including exceptional strength,
  and calculate reaction from the selected actor through GetReaction.
  PST uses the fighter name check for the warrior CON column. Classic BG2
  and BG2:EE tests check both the numeric rows and localized text.
  See the [audit](archive/audits/audit-record-ability-bonuses-2026-12-12.md).
  Priest bonuses use the total minus base slots. The classic demo lacks
  detection fonts so the label explicitly asks the flag-aware string binding
  to resolve its level tag. See the [priest slot audit](archive/audits/audit-priest-bonus-slots-2026-12-12.md).
- **2026-12-12 · r2311 · Level-up spell progression and reactivation.**
  The engine takes the window's spell changes before writing levels and
  applies them after the level write. Reuse its proficiency and spell
  callbacks for reactivation. PST and IWD2 keep their separate paths.
  Both BG2 editions recovered priest slots and spells after a class switch.
  See the [audit](archive/audits/audit-level-up-spell-commit-2026-12-12.md).
- **2026-12-12 · r2312 · Dual-class level-up and proficiency limits.**
  Preserve the three picker levels, including the former class, and skip
  HP updates until the advancing class surpasses it. Both the picker
  and engine use the active dual-class or combined multiclass rate.
  The window now reads proficiency limits from the shared kit table.
  See the [audit](archive/audits/audit-dual-level-up-2026-12-12.md).
- **2026-12-12 · r2313 · Classic proficiency screens.**
  Share the classic row control lookup between input and redraw. Use
  clasweap for eligibility and budget, profsmax for click limits, and
  translate BG1 stat IDs once when building the rows. Synthetic controls
  and tables exercise the classic games without retail installs.
  See the [audit](archive/audits/audit-classic-proficiency-windows-2026-12-12.md).
- **2026-12-12 · r2314 · Filtered skill allocation and localized records.**
  Follow the reference redraw's filtered skill list for the scrollbar
  and all button handlers. This corrects an upstream mismatch when a kit
  excludes a row. The BG:EE profile uses its own TLK references for
  four skill rows. BG:EE and IWD:EE records show the same split skills
  as their pickers. Verified saving Detect Illusion in three EE games.
  See the [audit](archive/audits/audit-skill-picker-2026-12-12.md).
- **2026-12-12 · r2315 · Automatic bard and ranger advancement.**
  Share the window's class checks and automatic skill rows with engine
  advancement. Save positive grants before the level write and leave
  manual allocations untouched. Compared the window and engine on
  classic BG2 demo, BG2:EE, BG:EE and IWD:EE.
  See the [audit](archive/audits/audit-automatic-level-skills-2026-12-12.md).
- **2026-12-12 · r2316 · Level-up results and Information button.**
  Use each game's localized results and spell-tier entries and resolve LEVEL on every line. Initialize Information at 1 per LevelUp.py:25 so the first press shows the overview and the next restores the gains.
  See the [audit](archive/audits/audit-level-up-result-text-2026-12-12.md).
- **2026-12-12 · r2317 · Class and resistance display in Records.**
  Expand class names and XP templates per class, retain the combined THAC0 format when the separate label is absent and select resistance labels by edition. The classic demo lacks the loose detection fonts, so the record view also checks the classic TLK for the spell template and missing late captions.
  See the [audit](archive/audits/audit-record-preview-2026-12-12.md).
- **2026-12-12 · r2318 · Derived class stats and effect refresh.**
  Rebuild class-derived stats once the new level layout is complete. Route no-argument refresh through ResetStats and keep the two-argument pass for callers with a prepared snapshot. Two refreshes of a +4 effect now keep Strength at 14 from a base of 10.
  See the [audit](archive/audits/audit-level-derived-stats-2026-12-12.md).
- **2026-12-12 · r2319 · Dual-class XP progress.**
  Share the advancing-class lookup with the level-up check. Show full earned XP on the new class and the level minimum on the former class. Keep the primary-class threshold and divided XP for multiclass characters.
  See the [audit](archive/audits/audit-dual-xp-progress-2026-12-12.md).
- **2026-12-12 · r2320 · SDL proxy input senders and web adapters.**
  The proxy now owns SDL's input bookkeeping through the senders a video backend calls:
  relative motion, click counts, key state and repeat, focus dedupe and text splitting
  (SDL_mouse.c, SDL_keyboard.c, SDL_windowevents.c, 2.30). The web adapter only translates
  host events. Video init starts text input as SDL_VideoInit does. The audio adapter keeps
  one script processor, and no instance clears the SDL error hook. Engine tests that need
  GemRB's StopTextInput give the display a refresh rate, since CreateSDLDisplay returns
  before the stop at 0 Hz, as upstream does.
  See the [audit](archive/audits/audit-sdl-web-adapters-2026-12-12.md).
- **2026-12-12 · r2321 · One SDL per page, reference-counted subsystems and controller lifecycle.**
  `apps/game` now makes one `createSDL()` that the audio and video plugins share, as GemRB
  links one libSDL2. The video side attaches through a new `setVideoHost()` seam.
  Subsystems use SDL.c's reference counts and implications. Controllers follow
  SDL_gamecontroller.c: init announces attached pads, removal recenters and then reports
  every joystick, and Emscripten's default mapping makes every pad a "Standard Gamepad".
  FINGERUP keeps the finger's last position, and only the owning device closes or pauses
  the audio output. A page that boots hidden now measures its refresh rate once visible,
  because GemRB leaves text input on at 0 Hz. Two older pins changed to the verified SDL behaviour: no device before
  SDL_INIT_JOYSTICK, and recenter events before REMOVED.
  See the [round-2 audit](archive/audits/audit-sdl-proxy-round2-2026-12-12.md).
- **2026-12-12 · r2322 · Display size in the host config.**
  Upstream builds the display from config.Width/Height (Interface.cpp:458–466), so
  SV_WIDTH/SV_HEIGHT always name the screen. The web host and the CHU harness built a
  1024×768 display and left the config at 640×480. GUIOPTExtra's Hidden options window
  (GUIOPTExtra.py:81) then shrank from 864×710 to 640×480, and
  ScrollView::ContentView::SizeChanged scrolled it to (−65, −190). That pushed the title,
  help and Done/Cancel off screen. Both hosts now pass the display size as Width/Height,
  and boot logs a mismatch. The ScrollView law is unchanged.
- **2026-12-12 · r2323 · One answer on every host.** A conformance test now serves one game
  tree from the Node, memory, File System Access, HTTP and save-overlay filesystems and
  requires identical answers. All hosts now split paths with the engine's `splitGamePath()`:
  `.` is dropped and `..` pops one component, as the OS does for GemRB's `access()`-first
  `ResolveCase` (VFS.cpp:349–372). A directory is never opened as a file
  (FileStream.cpp:50–66), and opened files carry their actual-case name. The web zlib
  codec reports consumed input as Node's does, finding the stream end from its Adler-32
  trailer, so `ZLibManager` seeks padding back in browsers too. The retired round-206
  `VideoService`/`AudioService`/`InputService` contracts and their unused stand-ins are
  deleted (rule 13). `platform-interface.md` now describes the engine, SDL and the
  remaining services. See the [audit](archive/audits/audit-platform-portability-2026-12-12.md).
- **2026-12-12 · r2324 · One input path and one video driver.** GemRB gives the video driver
  its one `EventMgr` at Init (Interface.cpp:1086–1092), and every event comes through
  `SDLVideoDriver::PollEvents`. The web host now does the same before the start menu. Until
  now, the pre-game screens took DOM events directly, so menus and chargen had none of SDL's
  click counting, key repeat, lock keys or text-input switching. The canvas-2D and Pixi
  drivers, their host input fallback and the DOM key translation are deleted (rule 13). The
  CHU harness page runs on an SDL display, and TrueType rastering lives in `font-face.js`.
  The first-click problem seen in the Claude browser pane was the pane: it never delivered
  the `mousedown`. See the [audit](archive/audits/audit-host-input-drivers-2026-12-12.md).
- **2026-12-12 · r2325 · Dual-class spell grants.** Validate the class switch before saving ranks and skills. Grant divine spells after removing the former class's casting and before the Wisdom refresh. The direct entry uses the same slot tables without selecting wizard spells. See the [audit](archive/audits/audit-dual-class-spell-grants-2026-12-12.md).
- **2026-12-12 · r2326 · Dual-class thief controls.** Use the BG2 window layout for Back and skill scrolling in BG:EE and IWD:EE. The [control audit](archive/audits/audit-dual-skill-scroll-2026-12-12.md) traces the point saved by the last visible button against DualClass.py:90–95,564–572 and LUSkillsSelection.py:170–179.
- **2026-12-12 · r2327 · Dual-class equipment.** Both engine and window callers supply DumpUnusableItems after the new saves are set (DualClass.py:126–146,236–238). The [equipment audit](archive/audits/audit-dual-equipment-2026-12-12.md) shows why the earlier inventory pass lost overflow. GUIScript.cpp:9351–9415 refuses a second drag, so a busy cursor stops the equipment pass to preserve its contents. Actors outside the party pass directly to the usability check.
- **2026-12-12 · r2328 · Records labels.** Use the edition's level-drain warning across all class layouts (GUIREC.py:316–390). Share BG:EE's stock biography between character creation and Revert so Done preserves its original reference (bg2/CharGenEnd.py:103–110, GUIRECCommon.py:308–400). The [Records audit](archive/audits/audit-records-labels-2026-12-12.md) lists the dialog.tlk references for both fixes.
  Use the BG2 GUI layout for proficiency selection, display and reactivation on BG:EE and IWD:EE. The eight legacy IDs overlap health and defense stats. Direct switches store former ranks using the same routine as the picker. See the [proficiency audit](archive/audits/audit-dual-proficiency-stats-2026-12-12.md).
- **2026-12-12 · r2329 · Signed character stats.** Read skill values, saving throws, AC, lore and resistances through GetPlayerStat (GUIScript.cpp:6132–6136). The [signed stats audit](archive/audits/audit-signed-stats-2026-12-12.md) shows how a penalty consumed the entire skill budget before the first press (LUSkillsSelection.py:279–296). Compare signed snapshots for Level Up gains (LevelUp.py:86–91,373–388).
- **2026-12-12 · Archive and original plan deleted.** Owner directive: remove `_archive_/` (old web UI, e2e suites, Playwright config, old scripts, FNT copy, legacy `@grb/sim`) and the outdated `_plan_/plan.md`. Both last exist in `26dbfabf`; recover a file with `git show 26dbfabf:<path>`. Ledger rows that name `_archive_/…` paths stay as historical hints, so the port-status hygiene check and `port-ledger-targets.test.js` no longer test those paths on disk. Doc links into the archive became plain path references, and biome, Prettier, gitignore and the gate skip lists no longer mention either folder.
- **2026-12-12 · Host shadow census merged.** The r2234 `apps/game/r2234-hud-shadow.test.js` checked the same law as `host-facade-shadow.test.js` (r2113), so its runtime check against the booted `guiScriptSvc()` moved into that file and the duplicate was deleted. The source scan cannot see facade members missing from the `const svc = {` literal, so the runtime check stays. Each bag's allowlist must now match exactly instead of acting as an upper bound. That exposed a stale HUD entry, `gameSelectPCSingle`, which `gui-window.js` no longer declares, so it was removed.
- **2026-12-12 · r2330 · Pause freezes game animations.** `Animation` now reads one
  engine-wide freeze probe (`setAnimationFreezeProbe`), installed the same way as the clock.
  `Interface.js` installs its `isFreezed` (Interface.cpp:1887–1890) at module load, so every
  `gameAnimation` holds its frame during a pause and resumes without skipping
  (Animation.cpp:55–124). Before this, actors, area animations, water, VVCs, projectile sprites
  and the clock gear kept moving. Before the first GameLoop, `update_scripts` is false
  (Interface.h:342), so game animations start frozen, as they do upstream. Boot also gives
  `Projectile::Update` its freeze gate, the controller START button reaches `TogglePause`,
  and the host pause action uses the same unforced toggle, which a cutscene refuses. Nine
  real-data tests called `GlobalTimer::Update` directly, without GameLoop, a state upstream
  cannot reach. Their projectiles and VVCs froze, so after boot they now call `setUpdateScripts(true)`
  (the harness was wrong, rule 13). See the [audit](archive/audits/audit-pause-2026-12-12.md) and
  [`mechanics/runtime/pause.md`](mechanics/runtime/pause.md).
- **2026-12-12 · r2331 · Pause audit, round 2.** One `HandleAutopauseForVisible`: `#setPriority`
  now calls the public method, as `Map.cpp:2412,2426` do, and the private copy that actually
  ran is deleted (PAU-5). The rest of round 2 was clean. Soft pause is refused in dialogs as
  well as cutscenes (`InCutSceneMode(checkDialog = true)`, Interface.h:457). EndDialog clears
  the player's pause. Top windows save and restore it. Every GUI-script `GamePause` call and
  all 14 autopause callers match. Wall-clock timers (projectile travel, walk sounds, talk
  circles) keep running through a pause, as upstream's do. `mechanics/runtime/pause.md` now records
  this. See [round 2](archive/audits/audit-pause-2026-12-12.md#round-2--transitions-gui-scripts-autopause-wall-clock-timers-r2331).
- **2026-12-12 · r2332 · On-screen text and the GameControl facade.** `GameControl.setDisplayText`
  gains the HCStrings overload (GameControl.cpp:2882–2885) through a `getHCString` seam. The boot
  facade and the DisplayMessage services now supply `setDisplayText`, so SetPause, journal changes,
  XP changes and centred messages reach the ONSCREEN_TEXT line (PST). The four callers had been
  dead behind `?.()` (PAU-6). A scan of every `?.()` call made through the bags that hold the facade
  found three more dead laws: the actor's target reticle and the map's destination reticles were never
  drawn, and Bash never set the Attack target mode (GCF-1…3). The facade now delegates those calls, and
  the actor reticle reads `Selectable::Over` (GCF-4). See the
  [facade audit](archive/audits/audit-gamecontrol-facade-2026-12-12.md).
- **2026-12-12 · r2333 · Engine service bags.** A probe wrapped the actor, map and game bags in
  recording proxies through a demo melee and listed every member read but not supplied. Of the 25,
  one law was dead: the "HP Over Head" option (Actor.cpp:7907) read `services.getDictionary`, which the
  actor bag never carries. It now reads Interface's dictionary directly, like "GUI Feedback Level"
  (CHU-98) and "Gore". The rest are overrides with ported fallbacks. See the
  [bag audit](archive/audits/audit-engine-bags-2026-12-12.md).
- **2026-12-12 · r2334 · EE water and 32-bit grey (owner-approved deviations, rule 25).**
  On BG2:EE, PVRZ water cells swap the roles of the primary and secondary tiles, so
  GemRB's classic `DrawOverlay` order drew water over the shoreline terrain as squares. A
  layered cell with a 32-bit primary is now composed as NearInfinity's
  `TilesetRenderer.drawTileBlended` does: the water, then the secondary at half alpha,
  then the primary blended over both. GemRB's default build shades only palettes, so the EE
  pause grey and dream sepia missed every 32-bit floor tile. `SDLTextureSprite2D` now draws
  a shaded twin texture with the same `ShaderGreyscale`/`ShaderSepia`, kept only while the
  effect is on. Classic 8-bit data keeps GemRB's paths. The new
  [mechanics/presentation/rendering.md](mechanics/presentation/rendering.md) is the maintained page. See the
  [audit](archive/audits/audit-ee-water-grey-2026-12-12.md).
- **2026-12-12 · Docs archive pass (owner directive, rule 25).** All 146 dated
  `audit-*.md` reports moved from `docs/engine/` into
  [`archive/audits/`](archive/README.md#audit-reports), where rule 20 now writes new ones.
  So did the GemRB test-suite audit. Archived as superseded or historical: the web-UI hint
  mine, the constant-table and core-absorption audits, the test memory report, the full-port
  roadmap (port-status and the ledger now point at `remaining-parts-plan.md`), the PixiJS
  plan and the old slice procedure. The `testing-areas.md` redirect stub is deleted, and
  `test-zones.md` is the catalogue. Every relative link and every `docs/engine/audit-…` path
  in code comments was rewritten, so `docs/engine/` keeps 19 living documents. Next:
  `specs/` merges into `mechanics/` topic by topic.
- **2026-12-12 · `specs/` merged into `mechanics/` (owner directive, rule 25).** The 59
  subsystem specs moved into `docs/engine/mechanics/`, so it is the one home for rendering
  and gameplay-mechanics knowledge. `specs/inventory.md` became `item-icons-and-trade.md`
  because `mechanics/items/inventory.md` already existed. Three pages that were audits rather
  than law (`feature-audit`, `bg2-new-game-audit`, `map-load-referee`) went to
  `archive/audits/`. `mechanics/index.md` now lists the gameplay pages in play order, then
  the engine-law pages by subsystem; `overview.md`'s spec index is a pointer to it.
  `check-spec-cites` scans `mechanics/` (2980 cites, 0 unresolvable), and every link and
  every `specs/` path in code, scripts and rules 10 and 25 is rewritten. Next: merge the
  short gameplay overviews with the engine-law pages they summarise, topic by topic.

- **2026-12-12 · Specification provenance and history.** Follow the
  [reconstruction plan](plans/specification-plan.md). Keep the reviewed draft and audit attachments
  in the [archive](archive/README.md). Separate inferred behavior in the
  [proposal register](mechanics/proposals.md). The open ledger now contains unresolved
  findings only. The guard checks the combined population so closing the last issue is valid.

- **2026-12-13 · Documentation navigation.** Group mechanics by subsystem, keep the
  [specification index](mechanics/index.md) stable and scan nested chapters for citations.
  The [documentation guide](../README.md) distinguishes plans, verification and history.
  The retired web design, screenshots and demo setup notes remain in Git history.

- **2026-12-13 · Resource lookup and table evidence.** The
  [search order](mechanics/resources/resource-search.md), [2DA](mechanics/resources/2da-format.md)
  and [IDS](mechanics/resources/ids-symbols.md) chapters own the shared reader rules.
  The [stream audit](archive/audits/audit-table-readers-2026-12-13.md) reopens the
  interpretation of tab handling from W17-S4-03. The parser and its current tests are unchanged.

- **2026-12-13 · Profiles, rest and evidence boundaries.** The [feature matrix](mechanics/runtime/game-features.md) distinguishes six GemRB files from the port's IWD:EE setup. The [rest audit](archive/audits/audit-profiles-and-rest-2026-12-13.md) corrects the documented record size and separates the menu, inn, shortcut and script paths. [PROPOSED-0002](mechanics/world/rest-encounters.md#proposed-0002) covers lossless editing of EE bytes only. PRST-1 through PRST-6 remain under review. No runtime changes.

- **2026-12-13 · Seeded replay.** Record the distribution mapping along with the seed in [random draw checks](mechanics/runtime/random-draws.md). The [native comparison](archive/audits/audit-random-stream-2026-12-13.md) distinguishes raw stream agreement from matching bounded results. The engine's current mapping is unchanged.

- **2026-12-13 · Frame gates and Time Stop.** The [clock chapter](mechanics/runtime/clocks.md) owns time conversions and frame order. [Time Stop](mechanics/magic/time-stop.md) separates the owner test from the deadline. The [audit](archive/audits/audit-clocks-2026-12-13.md) records CLK-1 through CLK-4. The engine is unchanged.

- **2026-12-13 · Script timers.** [Script timers](mechanics/scripting/script-timers.md) owns deadline checks, numeric timer consumption and random duration ranges. The archived simulation’s clock assumptions no longer describe the engine. Keep the GemRB StartRandomTimer formula distinct from the IESDP range description pending retail evidence.

- **2026-12-13 · Object lifetime and event delivery.** [Area lookup](mechanics/world/area-lookup.md#runtime-identity) owns runtime IDs and roster membership. [Script events](mechanics/scripting/events.md) owns trigger records, LastTrigger and the negation conflict. [The audit](archive/audits/audit-script-events-2026-12-13.md) distinguishes installed data, direct engine checks and open retail behavior.

- **2026-12-13 · Scripting reference.** [Registrations](mechanics/scripting/registrations.md) owns symbol resolution and the indexes for the four GemRB registries. [Action processing](mechanics/scripting/action-queue.md) owns queue state, overrides, waits and cancellation. The [audit](archive/audits/audit-action-queue-2026-12-13.md) distinguishes base data, port additions and verification limits.

- **2026-12-13 · Quest variables.** [Script variables](mechanics/scripting/variables.md) owns scope decoding, word operations and persistence. Follow GemRB on local increments and retain the classic IESDP disagreement until tested on original executables. The [archive scan](archive/audits/audit-script-variables-2026-12-13.md) distinguishes authored occurrences from handler replay.

- **2026-12-13 · Executable specification tests.** [Chapter tests](../tests/README.md) run under the shared guard and ordinary project test commands. Separate Markdown self-checks, port behavior and original resource observations. [Cutscenes](mechanics/scripting/cutscenes.md) owns control state and dispatch. A missing runner cannot synthesize an end action.

- **2026-12-13 · Multiple save categories.** Keep GemRB’s [ordered loop](mechanics/combat/saving-throws.md#competing-interpretations) and the IESDP best-save account separately identified. No scanned SPL feature distinguished them. [Audit](archive/audits/audit-saving-throws-2026-12-13.md).

- **2026-12-13 · Object selection.** Follow the arguments of each native [rank handler](mechanics/scripting/object-selectors.md#ranked-selectors). Keep the port discrepancy SOBJ-1 separate from observed archive contents. [Audit](archive/audits/audit-object-selection-2026-12-13.md).

- **2026-12-13 · Banter scheduling.** Use the [current chapter](mechanics/scripting/banter.md) for timer gates and voice selection. Retire the simulation notes. Keep archive counts separate from effective tables and track BANT-1 through BANT-3 for port differences. [Audit](archive/audits/audit-banter-2026-12-13.md).

- **2026-12-13 · Dialogue and journal evidence.** Keep authored data counts separate from [selection traces](mechanics/scripting/dialog.md) and [journal mutation tests](mechanics/scripting/journal.md). Record the competing save byte interpretations and limit runtime claims to the traced implementations. [Audit](archive/audits/audit-dialogue-journal-2026-12-13.md).

- **2026-12-13 · Decision log repaired.** Restore the r2217–r2243 entries and the log's header, which r2237–r2244 overwrote, verbatim from git into [rounds 2217–2243](archive/decisions/rounds-2217-2243.md). Archive r2274–r2299 at the rule 7 size threshold and move four 2026-12-13 entries that had been prepended back to the end, so the log runs oldest first. [Lesson 56](verification/lessons-learned.md#lesson-56--append-to-a-history-file-never-rewrite-it-whole) adds the prevention check.

- **2026-12-13 · Mechanics titles and the casting-window record.** Drop the legacy "Spec:" prefix from 19 mechanics page titles so they match the newer pages. Move the round 260–261 `@grb/sim` casting-window design notes [to the archive](archive/casting-window-option-b.md) under rule 25. The live [page](mechanics/magic/casting-window.md) keeps only the sequencer, contingency and `CountEffects` law, because [spellcasting](mechanics/magic/spellcasting.md) and [spell disruption](mechanics/magic/spell-disruption.md) already own the cast itself.

- **2026-12-13 · Mechanics pages name the engine, not the retired sim.** Eleven mechanics pages still named `packages/sim` files, tests and deviations as the live port. Each now names the engine module and test that carry the law, after a check against the code. Several deviations recorded for the sim no longer hold: wild-surge case '3' and `GetCasterLevel`, the spellbook port gap, `AttackCore` weapon range, party bumping, caster-hold deselection and Disintegrate's item destruction. The sim-era `MaybeUpdateMainPalette` gap on the [avatar page](mechanics/presentation/avatar-selection.md) is closed too.

- **2026-12-13 · Retired-package paths and host-era sections leave the mechanics pages.** Ten pages named `packages/core` decoders or `apps/web` host code as the port. Each now names the engine importer or module, after a check against the code. Four sim and old-host passages move verbatim to the archive under rule 25: [item handling](archive/item-sim-and-host-views.md), [click-interaction menus](archive/interaction-sim-menus.md), [door art compositing](archive/doors-web-host-art.md) and the casting window moved earlier. Effects §4 no longer reads as a to-port list, and the item page records that `SanitizeItem` copies the ITM flags into the slot's `CREItem` flags.

- **2026-12-13 · Avatar and stance pages describe the engine.** [Animation stances](mechanics/presentation/animation-stances.md) and [avatar selection](mechanics/presentation/avatar-selection.md) now name `core/Avatars.js`, `core/CharAnimations.js`, `core/AnimationFactory.js` and the vendored tables in `packages/engine/src/data/unhardcoded/`. The retired host's body resolution is [archived](archive/avatar-web-host-integration.md). Claims that no longer held are corrected: `bodyLayout` and `stanceAnimRef` fallbacks, the art-fallback deviation (`getCycle` returns nothing for an empty cycle, as upstream does) and the "unported" `shadows.2da` / `wingbuff.2da` merges (ported in r1601).

- **2026-12-13 · Feats, resurrection and modal states.** [Feats](mechanics/characters/feats.md), [resurrection](mechanics/combat/resurrection.md), [modal states](mechanics/characters/modal-states.md) and [exploration](mechanics/world/exploration.md) now describe the engine port, after checks against `Actor.js` and `FXOpcodes/handlers.js`. Deviations recorded for the sim but ported in the engine are dropped: same-area-only resurrection and its flag, morale, stance and kaputz limbs, the "unported" SnakeBlood / ResistPoison bonuses, the turn-undead `CanSee` / `GetPaladinLevel` stand-ins, and the modal host seams. The sim's modal port notes are [archived](archive/modal-states-sim-port.md).

- **2026-12-13 · Thieving, equipment effects and BCS triggers describe the engine.** [Thieving](mechanics/characters/thieving.md) now treats the modal as ported, and its sim host seam is [archived](archive/thieving-sim-host-seam.md). [Equipment effects](mechanics/items/equipment-effects.md) names `CREImporter.js` AC seeding, `Actor.getDefense`, `getCombatDetails` and the poison `FX_ABORT` path (`FXOpcodes.cpp:1961`). In [BCS script execution](mechanics/scripting/bcs-interpreter.md), §9 no longer lists sim deviations the engine has closed: `HPPercent` reads modified max HP and sets `trigger_hpgt`, `StartCombatCounter` plays the battle song, `CombatCounter` reads `Game.combatCounter`, and `DisplayConstantStringValue` formats in `DisplayMessage.js`. The regen clamp deviation is marked as not re-checked.

- **2026-12-13 · Stat modifiers describe the engine.** [Stat modifiers](mechanics/characters/stat-modifiers.md) named sim files (`spells.js`, `dmginfo.js`, `ability-bonuses.js`, `combat.js`, `map.js`, `pcf.js`) as the port. Each passage now names the engine code after a check: `makeBaseOrStatModifier`, `GameData.readDamageTypeTable` / `getAbilityTables` / `getStrengthBonus`, `Actor.luckyRoll`, `Actor.damage`, `fxSetUnconscious`, `fxBackstab`, `ArmorClass` and `Actor.refreshEffects`. Several recorded deviations no longer hold: the PCF first-pass fire, the checkHP `lastConBonus` limb, the op 263 timing rewrite, the ankheg invisibility limb, the sleep no-awake flags and `LR_NEGATIVE` callers are all ported. The sim-era deviation list and the per-round RefreshEffects port notes are [archived](archive/stat-modifiers-sim-notes.md), and a new RefreshEffects section lists the engine's limbs in order. The page also no longer says the armor/shield/natural AC buckets are always 0: IWD opcodes set armor and shield, and monks set natural (`Actor.cpp:10526`).

- **2026-12-13 · Last sim references on the mechanics pages.** [Spell learning](mechanics/magic/spellbook-and-learning.md) now gives `Actor.learnSpell` as ported over `core/Spellbook.js`, LS_STATS roll and `getBookMask` included. It used to say the roll was skipped as the sim's "operating point"; upstream itself rolls only above Normal difficulty (`Actor.cpp:6425`). [Containers](mechanics/world/containers.md) names `Container.tryBashLock` and the shared `Highlightable.tryBashLock`. [BCS script execution](mechanics/scripting/bcs-interpreter.md) now says plainly that §8–21 are sim-era round notes: their cites hold, but their port remarks describe the sim. The bash, door-model and script-loader passages there name the engine code, and the duplicate §24 heading becomes §30.

- **2026-12-13 · Regeneration and BCS §10/§12 checked against the engine.** [Equipment effects](mechanics/items/equipment-effects.md) §6 had marked a regeneration clamp deviation as not re-checked. The engine's `fxSetRegenerating` matches `FXOpcodes.cpp:3478–3536` line for line: it keeps the heal clock in `Parameter5`, rewrites PERCENT points into `Parameter1`, and heals through `NewBase` (`:3534`). So both recorded deviations are gone, and Constitution regeneration names `Actor.refreshPCStats`. In [BCS script execution](mechanics/scripting/bcs-interpreter.md), §12 now says `attackCore` ports every leg that was listed as a deviation: cross-area walk, `CanSee`, "Weapon unusable" and the war cry. §10 names `LeaderOf`'s stored selector, `attackedBy` and the `& 0x3fff` trigger mask. The replaced sim remarks are [archived](archive/bcs-interpreter-sim-remarks.md).

- **2026-12-13 · BCS §13–21 sim remarks checked against the engine.** In [BCS script execution](mechanics/scripting/bcs-interpreter.md), sim deviations the engine has closed are replaced with the engine code that closes them. Doors are ticked and their ARE scripts installed (`Map.js`, `AREImporter.js`; tests `door-verify.test.js`). `Scriptable.setScript` keeps the running-script `dead` lifecycle. `moveToObjectCore` no longer stops the walk at the operating distance. Named objects fall back to `Game.findPC` / `findNPC`. `Unlock` plays the door lock sound. `Movable.randomWalk` uses the viewport, and `RandomWalkContinuous` re-queues itself. The fades, `MoveViewPoint`, `ScreenShake`, `PlaySound` and `CreateVisualEffect*` are real engine actions, not no-ops. The PlayDead bullet cited `Actions.cpp:3721–3752` and described a `SetWait` body; upstream's body is `Actions.cpp:3304–3324`, a `CurrentActionState` countdown, which the engine ports. The replaced passages are [archived](archive/bcs-interpreter-sim-remarks.md). The recruitment and XP-class remarks in §18 and §21 are not yet re-checked.

- **2026-12-13 · BCS §8, §18 and §21 finished.** The recruitment paragraph listed kit refresh, portrait replacement, quickslots, expansion dialogue and `JoinPartyOverride` as pending. All of them are ported in `joinPartyCore` and `Game.joinParty` (test `join-party.test.js`). Party XP caps use `getActiveClass()`, which handles inactive dual classes. The §8 dialogue bullet named a `GetActorForTalk` search that does not exist upstream; `TalkCount` actually rises in `DialogChooseInitial` (`DialogHandler.cpp:230–257`), and the engine ports that. The §8 banner now says §8–21 have been checked against the engine. Replaced passages are [archived](archive/bcs-interpreter-sim-remarks.md).

- **2026-12-13 · Condition states describe the engine.** [Condition states](mechanics/characters/conditions.md) described the retired sim. It said spell states, portrait icons and the IWD2 gates were unported, that `match_ids` class/classmask never matched, and that `objects.LastAttacker` was missing, and it covered sim-only conventions (`makeStateCure` immediate cures, `_panicArmed`, `queueActions`). The engine's handlers in `plugins/FXOpcodes/handlers.js` follow upstream line for line. `matchIds` reads `getActiveClass` / `getClassMask`, and panic flight is `panicFleeCore` in `boot.js`. The page now keeps the upstream law, names those handlers and has a title covering every state it describes. The sim-era page is [archived](archive/conditions-sim-port.md) verbatim.

- **2026-12-13 · Door sounds, weapon immunity and projectiles.** [Doors](mechanics/world/doors.md) listed door audio as unported, and it named the unlock sound as `DS_KEYOPEN`. Upstream actually plays the door's own `LockSound` / `UnLockSound` (`Door.cpp:144–160`). The engine plays those, the open/close sound, the ToggleDoor refusal sounds, `DS_PICKLOCK` and `DS_FOUNDSECRET`. [Weapon immunity](mechanics/combat/weapon-immunity.md) listed two deviations that the engine has since closed. `Inventory.js` takes the launcher/ammo enchantment max (`Inventory.cpp:1494`), and `Actor.modifyWeaponDamage` shows `WeaponIneffective` and autopauses. The page now names `EffectQueue.weaponImmunity` rather than the sim's `combat.js`. [Projectiles](mechanics/magic/projectiles.md) §7 now opens with the engine files instead of the round-20 sim plan.

- **2026-12-13 · Spell-cast, spell-protection, containers and avatar notes.** These pages still listed gaps that the engine had closed, or described sim mechanisms. Each change below was checked against the code.
  - [Spell:Cast](mechanics/magic/spell-cast-opcode.md): `fxCastSpell` handles container, door and infopoint targets and casts instantly through `directlyCastSpell`, so the sim's action-queue bridge, its case-fix note and its deviations are archived. Spell:Learn is ported.
  - [Spell-level absorption](mechanics/magic/spell-protection.md): it called the live-record gate a port "approach". Upstream itself gates on the live `Protection:SpellLevel` record (`EffectQueue.cpp:786`), and the engine does the same. The globe overlay PCFs are ported.
  - [Containers](mechanics/world/containers.md): names `Container.js`, `AREFormat.js`, `Region.pointInside` and `GameData.resolveRandomItem` instead of the sim's `GroundContainer`, `core/are.js` and area-boot. The deviation and deferred lists, all now ported, collapse into a §5 port-status section.
  - [Avatar selection](mechanics/presentation/avatar-selection.md): no longer calls the `shadows.2da` / `wingbuff.2da` merges unported.
  - The replaced text is archived ([spell-cast](archive/spell-cast-opcode-sim-bridge.md), [spell-protection](archive/spell-protection-sim-notes.md), [containers](archive/containers-sim-notes.md)).

- **2026-12-13 · Last stale "unported" notes on the mechanics pages.** Every claim was checked against the engine.
  - [Stat modifiers](mechanics/characters/stat-modifiers.md):
    - The STR spell-power die (`Parameter2 == 3`) and `HandleMainStatBonus` are ported, and the slow handler checks spell states.
    - Haste APR is `Actor.applyHasteApr` inside `refreshEffects`.
    - The GetDefense list no longer calls the weapon-style AC block dead or unported. It is live on BG2:EE and agrees with [equipment effects](mechanics/items/equipment-effects.md).
  - Smaller fixes:
    - [Thieving](mechanics/characters/thieving.md) plays `DS_FOUNDSECRET`.
    - The deflect-arrows branch in [equipment effects](mechanics/items/equipment-effects.md) is ported.
    - `RegisterScriptableControl` / `ModifiedCtrlIdForWin` in [message window](mechanics/interface/message-window-and-action-bar.md) are ported.
    - [Window drawing](mechanics/interface/window-drawing.md) has the scale buffer, `FadeColor` and the WINDOWS debug overlay.
  - Two notes stay as written because they are still true: the CRE V2.2 reader is not ported, and the uncalled `DepleteSpell` overload is deliberately skipped.

- **2026-12-13 · Parity recheck plan names the engine.** The §5 pass-order table in [parity-recheck-plan](parity-recheck-plan.md) listed retired sim modules (`game.js`, `effects.js`, `combat.js`, `script-actions.js`, …) as the scope of each pass. It now lists the engine modules under `packages/engine/src`. Row 9's code span used to split the table cell, and that is fixed. The rounds 233–263 status paragraph is now labelled as a historical sim-era log that points to [port-status](port-status.md). The other plan and verification docs were checked and need no change: their remaining "not ported" notes (PST automap INI, classic IWD `Start`, CRE V2.2) are still true.

- **2026-12-13 · Retired test names labelled on the mechanics pages.** A scan of `docs/engine/mechanics` for engine paths and test file names found no dead `core/` / `plugins/` paths. It did find 20 test files cited as if they still ran (`tick-spine`, `raise-dead`, `protection-weapons`, `los`, `pathfinder`, `combat`, `script-*` and others). All 20 lived under `_archive_/sim/test` and were deleted with the sim. Each citation now reads "the retired sim's `…`". The resurrection and weapon-immunity status lines name engine pins instead: `fxopcodes.test.js`, `batch276-effectqueue-immunity.test.js` and `r1565-actor-modifyweapondamage.test.js`.

- **2026-12-13 · Filesystem audit regenerated; plan test names corrected.** [Filesystem audit](filesystem-audit.md) was stale. It still listed four deleted engine files (`core/DialogFlags.js`, `core/Video/AreaCensus.js`, `core/Video/RgbaCanvas.js`, `plugins/TTFImporter/FNT.js`). Every plugin row also named a doubled path such as `plugins/2DAImporter/2DAImporter/2DAImporter.js`. That came from `scripts/port-filesystem-audit.mjs`, which prefixed the plugin folder onto paths that already began with it. The generator now uses those paths as they are, and the page is regenerated: core 132/132 ported with 42 extras, plugins 70/70 with 4. In [remaining-parts-plan](remaining-parts-plan.md), three cited tests did not exist and now name the real files: `r1819-game-advancetime.test.js` (the planned `game-time.test.js`), `r1781-spellbook-remove-by-id.test.js`, and the `batch31-savegameareextractor` spelling.

- **2026-12-13 · Orphan scan.** A link scan over `docs/engine` found one real orphan: the historical [Pixi renderer plan](archive/pixi-renderer-plan.md), which is now listed in the [archive index](archive/README.md). Dated audits are reachable through the `audits/` folder link and need no entries. The BCS sim-remarks entry now says it covers §8–21. Every mechanics page is listed in [mechanics/index.md](mechanics/index.md).

- **2026-12-13 · Lessons refresh (rule 17).** Fifteen doc commits have landed since Lesson 56, so the lessons file was re-audited. One recurring family was new: mechanics-page "not ported" and "deviation" notes, and test citations, that outlived the code they described. It is now [Lesson 57](verification/lessons-learned.md): check the note against the engine before relying on it, update it with the port, and cite only test files that exist.

- **2026-12-13 · Doc guide lists the boot plans; found-issues spot check.** The [doc guide](README.md) linked every top-level and `verification/` doc except the two boot plans, which AGENTS.md cites as the authored-campaign start. It now has a row for them. Four open [found-issues](found-issues.md) rows were re-read against the engine and `_blobs_/gemrb-master`. In PRST-1, `Game.textDream` still rolls before the chapter check, but upstream short-circuits it. In PRST-6, `Actor.rest` still falls back on a nonpositive rate where upstream only falls back when the table is absent. In TBLR-2, `highestValue` still starts at −1. In CLK-3, `ticks2Ms` still does not narrow. All four stay `open`.

- **2026-12-13 · Out-of-range cites on the mechanics pages.** Every `File.cpp/.h/.py:NNNN` cite on the mechanics pages whose base name is unique in `_blobs_/gemrb-master/gemrb` was checked against that file's length. Three ranges ran past the end of their file. Each now ends at the closing brace of the cited code: `ItemMgr.cpp:13–15` (the three table loads; was `14–19`), `TileOverlay.cpp:63–93` (was `63–96`) and `MoviePlayer.h:34–122` (was `34–127`). No other cite was out of range. The `check-spec-cites` gate checks only the cite's form, not whether the lines exist.

- **2026-12-13 · Anchor links and the remaining cite ranges.** `check-doc-links` resolves the file in a link but not its `#anchor`. A one-off scan of every `.md#anchor` link in `docs/engine`, `README.md` and `AGENTS.md` against GitHub-style heading slugs found one dead anchor. The SPL format page's "Effect layout" link pointed at `effects.md#1-effect-records`. The section is titled "1. fx V2 record (the universal effect struct)", and the link now uses that anchor. The cite-range check was also run over every live doc outside `mechanics/`. Its only hits are the three overruns that a [remaining-parts-plan](remaining-parts-plan.md) history entry quotes as examples, so they stay.
