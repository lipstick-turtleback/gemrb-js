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

- **2026-12-13 · Doc-truthfulness sweep: five pages, three new executable checks, one new gate.** The specification pages were audited against the oracle and the port, and the four defects it found (DOC-1..DOC-4) are archived in [found-issues](found-issues-archive.md). The [worked examples](mechanics/verification/worked-examples.md) claimed a port divergence on merchant pricing (1,425 gp against GemRB's 1,420) that the port no longer has — `getRealPrice` applies the same two floors as `GUISTORE.py:1747–1801`, so the page described a bug that had been fixed and nobody noticed. The [checklist](mechanics/verification/checklist.md) carried a round-178 verification log citing the retired sim's suites and an e2e count; that log is gone and the page now states where each kind of result belongs (found-issues, decisions, the generated status, a chapter test), because a procedure page is not a status page. The [migration map](mechanics/verification/migration-map.md) kept three rows — banter/dialog, cre-format, rendering-order — for chapters that no longer mention a retired implementation, which the page's own rule says to remove; one of them had matched only the words "sim ticks". The [boot plan](plans/boot-plan.md) named a deleted probe script as its headless evidence.
  - New executable checks: [worked-examples](../tests/verification/worked-examples.test.js) pins the literal vectors a reader would bet an implementation on (76/142/1,420 gp, the 7+5 cap merge, spell-then-death from one cached d20 set, and the strict attack tie with the asleep-target exception); [proposals](../tests/proposals.test.js) enforces the register's own lifecycle law (one definition, one row, IDs unique and ordered, link pointing at the defining page); [migration-map](../tests/verification/migration-map.test.js) enforces the row-retirement rule; [checklist](../tests/verification/checklist.test.js) pins the case index (unique, well-formed, ordered IDs, no empty section).
  - New gate: [check-spec-bare-cites](../../scripts/check-spec-bare-cites.mjs) closes the other half of the citation record. `check-spec-cites` resolves a cite that names its file (`Map.cpp:472`); the 1 142 bare spans the spec pages write after naming a file once — `the guard (:179)` — had no gate at all, so drift, a span past EOF and a cite onto a blank line were invisible. It shares `MENTION`/`BARE`/`indexOracle` with the engine-side [check-bare-cites](../../scripts/check-bare-cites.mjs) so the two halves cannot diverge, masks what a reader never sees (link destinations, autolinks, HTML comments) while keeping line numbers, treats headings and fences as prose (17 heading spans are real cites) and drops a number glued to a closed code span as a frame cycle while keeping the spaced form `(\`SetModal\` :6557)`. Two attribution bugs were found and pinned while it was measured: the file pool was built after the run's own carry advanced, so a run naming `Inventory.h`two lines below an`Interface.cpp`header lost the real owner; and the carry read the last first-seen name instead of the last mentioned one. Result: **1 142 spans, 1 142 attributed, 0 suspects,`CEILING = 0`**.
  - Correcting the pages that measurement exposed was the bigger half: 33 spans on [item icons and trade](mechanics/items/item-icons-and-trade.md) named lines that do not hold the code (the `ItemExcl` clear at `:399` is `Inventory.cpp:360`; `SanitizeItem`'s flag clear at `:3305` is `:3303`), and the same pass set [movies](mechanics/presentation/movies.md)' demux table on `MVEPlayer.cpp` where the bodies live, renamed the owner of the `SanitizeItem`/`SanitizeCharges`/`KillSlot` lists, and fixed [bcs interpreter](mechanics/scripting/bcs-interpreter.md)'s `CureInvisibility` (`:6636` is `TryBashLock`; it is `Actions.cpp:6632`), [configuration](mechanics/runtime/configuration.md)'s `vars` (declared `InterfaceConfig.h:116`, filled `InterfaceConfig.cpp:354–357`) and [boot order](mechanics/runtime/boot-order.md)'s false claim that `QF_CHANGESCRIPT` is armed "unless `UseAsLibrary`" (`Interface.cpp:568` is unconditional; only `SetNextScript("Start")` is guarded).
  - New gate: [check-doc-commands](../../scripts/check-doc-commands.mjs) fails when a live page tells the reader to run an `npm run` script that no longer exists or cites a `scripts/`/`tools/` path that is not in the tree. History (`archive/`, `decisions.md`, `found-issues-archive.md`) is exempt, and a line may mark a command "retired" to keep it as evidence. The measurement that justified it: of 28 distinct `npm run` names in the docs, one was gone, and eight `scripts/*.mjs` paths named as evidence had been deleted. Neither is a link, so `check-doc-links` could not see them.

- **2026-12-13 · World pages: doors, containers, fog and rest now executable; two upstream quirks recorded.** [Doors](mechanics/world/doors.md), [containers](mechanics/world/containers.md), [fog of war](mechanics/world/fog-of-war.md) and [party rest](mechanics/world/party-rest.md) were the largest unimplemented audit area (four `gap` pages, ~980 lines of prose, no executable check). Each now has a chapter test, and the truthfulness pass behind them found more than the citations: `containers` described a `pointInPolygon` even-odd raycast that **does not exist in the port** — `Gem_Polygon::PointIn` is a raster span lookup (`Polygon.cpp:119–134`) whose raster stores `BBox.h - 1` rows, so the bounding box's last row is never inside, and the importer's pile-bbox synthesis is guarded by `bbox.size.IsInvalid()` (`Region.h:135`, `AREImporter.cpp:760–764`), not unconditional. `doors` claimed a polygon-less door seeds `Pos` from its closed bbox and that ARE door records carry no polygons; neither holds (`Door.cpp:70–75`, `AREImporter.cpp:887–910`), and the `LockDifficulty == 100` refusal belongs to `Highlightable::TryPickLock` (`Highlightable.cpp:171–183`), not `Door`. `fog-of-war`'s "NO_SEE stops the ray" is a two-sample budget: the NO_SEE sample is revealed and the ray ends at the **next** sample unmarked (`Map.cpp:3044,3061–3075`).
  - Two upstream behaviours are kept verbatim rather than "fixed": the day/night tileset swap re-enters `SetDoorOpen(oldOpen, false, 0)` on a live map, where `Ticks > 0`, so it **unlocks an open locked door** (`AREImporter.cpp:423–429` + `Door.cpp:257–259`); and `runRestScripts` starts its walk at the full roster. The second is a recorded [divergence](found-issues.md) — upstream starts at `GetPartySize(true)` and dereferences the dead slot, so the port's full-roster start is a deliberate choice, not an accident, and the page's trace table shows the port's order.

- **2026-12-13 · Magic pages: four `gap` chapters become executable, three behavioural errors corrected.** [Projectiles](mechanics/magic/projectiles.md), [wild surge](mechanics/magic/wild-surge.md), [spell protection](mechanics/magic/spell-protection.md) and [casting window](mechanics/magic/casting-window.md) had prose but no check. The audit behind the tests found more than citation drift: the `.PRO` layout was described as "0x300, all readable" when only 0x24C is read and a 180-byte tail is skipped (`PROImporter.cpp:141–143`), and the "one unit per tick" step is a line-projectile special case (`PLL_LINE ? Speed : 1`, `Projectile.cpp:831`) — a behavioural error, not a typo; the decrementing spell-level protection is op **0xc9**, not 0xc8, and the two records of that opcode use _different_ parameter layouts (level in `Parameter1` on the plain record, in `Parameter2` on the decrementing twin, `EffectQueue.cpp:786,829`) while `DecreaseParam1OfEffect` (`:1823–1839`) spends `Parameter1` of every live op-201 record; and [wild surge](mechanics/magic/wild-surge.md) claimed surge resolution was "not ported" when `Scriptable.js` implements it, with the `wildmag.2da` provenance wrong: GemRB ships the table in `unhardcoded/bg2/` **and** mounted-above-game-files copies in `override/bg2ee/` and `override/bgee/`, which is what the port's `data/override/*.js` bags vendor.
  - The chapter tests pin the rows a reader would bet an implementation on, from tables rather than from the implementation: the whole `.PRO` byte table as literal offsets, the SPL→projectile index normalization on **retail** data (1 648 spells, 4 184 ability headers), a nine-row `check` → `wildmag.2da` matrix, the chaos-shield zeroing, op 102's `1 << value` writes with the level-10 refusal, and the 1000/1001 party-vs-global split.
  - One deviation is recorded and kept rather than "fixed" back: [Spellbook](mechanics/magic/casting-window.md) lowercases `SpellResRef`, so GUIMG's exclusion filter is case-insensitive in the port where upstream is case-sensitive (`GUIMG.py:637,735–748`). Resrefs are case-insensitive everywhere else in the engine's lookups, so the deviation is deliberate.

- **2026-12-13 · Resource pages measured against the installs, not just re-read.** [ARE entities](mechanics/resources/are-entities.md), [CRE V1](mechanics/resources/cre-v1.md), [game data tables](mechanics/resources/game-data-tables.md) and [resource archives](mechanics/resources/resource-archives.md) were the pages where a wrong number silently misleads an implementer, so the pass re-measured instead of trusting prose. Corrected: the ARE header gap is a 48-byte seek (first section at 0x11c on all 423 BG2:EE areas) with the InfoPoint/Container/Item/Ambient rows permuted and doors listed offset-then-count; BG2:EE **does** carry the `INFOPOINT_DIALOGS` tail (`HasInfopointDialogs = 1`), so its info point is 196 bytes where classic BG2 reads 172 and skips 24; the song block is 144 bytes, not 80; a door's `linkedInfo` is a 32-byte `ieVariable` on BG2 with `nameStrRef` at 188 and `dialog` at 192. CRE V1's "3154 records round-trip byte-identically" was wrong in three ways — the demo KEY holds **3155** CRE rows (3154 `Creature.bif` + 1 `Default.bif`), 3152 round-trip exactly and 3 are padded, and BG2:EE is 4735 rows with 4733 exact; `0x44` is unsigned, `0x46` is the discarded last-computed AC and `0x48` the natural AC (they were reversed). `GameData`'s colour cites were 450 lines high. The archive page's measurements were right and its cites were not.
  - New measured facts the pages now carry: exactly one tile-only archive in BG2:EE (`data/25ArMisc.bif`, 16 tiles, all 16 KEY rows TIS); **444** TIS rows match _both_ the tile and ordinary masks, so only the type dispatch keeps the reader correct; 62114 ordinary-only rows; 62575 declared versus 62574 indexed.
  - **`{ lazy: true }` is not lazy on BG2:EE**, and that is a finding, not a page error: BG2:EE keeps directories at EOF (`data/Patch24.bif` alone is 549 MiB with its directory at the end), and the lazy open reads `[0, directoryAt + 16×F + 20×T)`, i.e. the whole file. Re-measured: the lazy windows of all 192 stock archives add up to **2.03 GB**, the whole-file total, and opening them one at a time peaks at ~1.2 GB in-process RSS. The census therefore reads directory windows directly and opens exactly one archive through the engine, and the page carries the numbers so nobody "simplifies" it back. Row ARC-1 in [found-issues](found-issues.md).
  - Method note for the next round: the pass proved its own tests bite by mutating the strides (`nameStrRef` 188→187, actor stride 272→271) and confirming only the intended record test fails.

- **2026-12-13 · Interface and presentation pages: boundary-audited, four chapters become executable.** [Window drawing](mechanics/interface/window-drawing.md), [control drawing](mechanics/interface/control-drawing.md), [fonts](mechanics/interface/fonts.md) and [draw order](mechanics/presentation/draw-order.md) were audited past the cite gate, which checks bounds but never meaning, with a boundary reader that requires every `File.cpp:A–B` to start and end on a non-blank line holding the thing it names. It caught what bounds cannot: about twenty `draw-order` spans a line or two off, `GUIAnimation.h`'s `Next`/`operator bool` spans (`32–35`, not `36–39`), the `GUIAnimation`/`PointAnimation`/`ColorAnimation`/`SpriteAnimation` body spans, `GlyphAtlasPage` starting inside the glyph blit helper, and three cross-references to living `decisions.md` entries that are archived, so they now link the archived anchors.
  - Substantive corrections: the `tick_t` claim is now stated with its platform caveat (`unsigned long` is 64-bit on LP64 and 32-bit on Win64, `globals.h:160` — the unqualified "unsigned 64-bit" was wrong and `& 7` hides why); `PreloadColors`' missing table **throws** (`Interface.cpp:1251`) and only an unresolvable `FONT_NAME` reaches `error()`/`exit(1)`; and [window drawing](mechanics/interface/window-drawing.md)'s claim that the port's screen-space `convertPointFromWindow` was "recorded in decisions.md" was false in both halves — no such entry exists, and the recorded r1022 decision says the opposite. The port is the one that is wrong: `View.js:656–659` returns the `convertPointFromScreen` body where `View.cpp:329–336` documents the identity. That is now an **open port bug** (row WPC-1), described on the page with its one-line fix and the reason it must land together with the dispatch path that feeds it screen points, because upstream converts once at `HIT_TEST`.
  - Housekeeping: stale comment cites in `core/Interface.js`, `core/GUI/GUIAnimation.js`, `core/Scriptable/Selectable.js` and one test title were corrected (comments only, no behaviour). The archived `rounds-1038-1100.md` entry keeps its old `:1249` span: history is not rewritten.

- **2026-12-14 · Second sweep: the twenty-one `gap` pages that were left, and the SDL proxy's closure is now measured.** Wave two took every remaining `gap` chapter except two that will stay gaps for stated reasons: the mechanics [index](mechanics/index.md) is a table of contents, and [map rendering](mechanics/presentation/map-rendering.md) needs a headless `DrawMap`-shaped harness (viewport → draw-call list) the port does not have yet. [Movies](mechanics/presentation/movies.md) is the last page whose checkability is genuinely open and is being decided rather than faked. Coverage after the sweep: 92 pages, 77 chapter tests, 19 checked examples.
  - The corrections worth remembering, because a reader would implement them: [movement and pathfinding](mechanics/world/movement-and-pathfinding.md) described a `searchMapCell` mask chain that cites `Map.cpp:1236` (a `WallsIntersectingRegion` line) — the real chain is `BlockSearchMapFor` → `TileProps::PaintSearchMap`, which writes `(mapval & NOTACTOR) | PC|NPC` **only on `PASSABLE|TRAVEL`**, and its diagonal step is `0.500278`, not `0.5`; two of its functions (`CircleBlockedForActor`, `CanMoveAround`) no longer exist in master or the port, and the real law is `PersonalDistance`. [Area placement](mechanics/world/area-placement.md) documented `resolveCampaignStart`, which the port does not have (`Game.initActorPos` via `joinParty(JP_INITPOS)`), and called tutorial/expansion selection deferred when `PlayMode` 0/1/2 selects the row and anything else is `NORMAL`. [Area spawns](mechanics/world/area-spawns.md) had the roll backwards: the test is `roll > threshold`, so **at or below** succeeds. [Character creation](mechanics/characters/character-creation.md) called base AC 10 a chargen write (only `IE_NUMBEROFATTACKS = 2` is set) and read `repstart.2da` as tenths (it is whole points, `×10`). [Audio](mechanics/presentation/audio.md) claimed all three sound plugins are stubs and named an `AudioService`/`platform-web/src/audio.js` contract that does not exist — SDLAudio and NullSound are ported, only OpenALAudio is replaced, and the web module is the device.
  - The [SDL proxy](mechanics/runtime/sdl-compatibility.md) page now _measures_ rule 23's closure instead of asserting it: 95 `SDL.SDL_x` calls and 82 `SDL.SDL_X` constants, all present on a bare `createSDL()`, plus a recorded gap list (`SDL_Quit`, the `SDL_GL_*` family) that no ported caller needs yet. That closure is a decision, not an accident: the proxy supplies what the ported driver calls and nothing more until the GL branch lands.
  - One port guard is a stated deviation rather than a silent convenience: `triggerSpawn` skips the creation pass when a spawn record lists no creatures, because upstream's `RAND(0, size()-1)` on an empty vector is `SIZE_MAX` UB. Row SPWN-1 records it; the guard still owes a log line (rule 12).
- **2026-12-14 · Engine fix: leaving a modal removes the source spell's effects (MODAL-1).** `Actor.setModal` passed `fx.SourceRef` to `EffectQueue.removeAllEffects`, which takes an **opcode**, so the resref resolved to −1 and the call did nothing — every BG2:EE shaman dance left its `ModalStateCheck` spell's effects behind until they expired on duration. `Actor.cpp:6584` passes a ResRef, which selects upstream's `RemoveAllEffects(const ResRef&)` (`EffectQueue.cpp:1421–1470`) — the port's `removeAllEffectsBySource`. One identifier changed; the docs chapter test gained the pin and the older symbol-level test now stubs the overload upstream actually calls. The pin is mutant-proven: putting the opcode call back fails exactly that test and nothing else.
- **2026-12-14 · Third sweep: the pages that already had a test, audited against the oracle.** Wave one and two gave the mechanics tree a chapter test each; wave three re-read the _prose_ of the pages that already had one, because a test can pin three claims and leave thirty wrong. Twelve pages changed, 19 new chapter files, and the audit's most useful products are the two things it cleared as well as the things it fixed.
  - [Map rendering](mechanics/presentation/map-rendering.md) was the last `gap` and is now the harness it was missing: a real `AreaMap`/`TileMap`/`TileOverlay`/`Tile` grid driven through `drawMap` into a recording driver, so one frame is asserted as a literal call vector — four culled cells, the water triple, the open-door slot from `anim[1]`, the stencil polygon and its `0xff,0,0xff,0x80` colour, then weather, fog and text. The page's own §8 status table was the bigger defect: it still graded a host that stopped drawing the world on 2026-11-19 (`drawWall`, `floorCanvas`, "host untinted"), two of its rows contradicted each other and `rendering.md`. And one claim was simply false: `GetMap(resRef, IsDay())` does **not** pick the night tileset at load — `AREImporter::GetMap` forces day unless `AT_EXTENDED_NIGHT` and always opens the plain WED, so the night art is the `LN` lightmap, the `+N` minimap and `AREImporter::ChangeMap`'s tileset swap.
  - One engine bug came out of it: both bird tests read `(GetStat(IE_DONOTJUMP) & 3) === 3`, which needs **both** bits, where `Map.cpp:1053,1348` test `& DNJ_BIRD` — non-zero for `DNJ_FIT` (1) or `DNJ_UNHINDERED` (2) alone. An actor with one bit was occluded as an ordinary actor and could be skipped as invisible. Fixed at both sites and pinned twice (`packages/engine/test/map-stencil.test.js` for each bit behind a wall, `map-rendering.test.js` for the visibility union, where `DNJ_JUMP` alone is _not_ a bird); the mutation proof is the old expression, which fails exactly those two tests. Row DONOTJUMP-1.
  - The magic and resource chapters came back **clean where it matters**: [spellcasting](mechanics/magic/spellcasting.md), [effects](mechanics/magic/effects.md), [SPL format](mechanics/resources/spl-format.md) and [talk tables](mechanics/resources/talk-tables.md) got executable checks and tighter cites (`Spell.cpp:330–354` for `GetCastingDistance`, `GameData.cpp:717–747` for the missing-table path, `SPLImporter.cpp:151–169,221–230` for the two effect blocks) but no behavior fix was needed — the SPL refactor of r2258 had already covered the law the prose described.
  - [Attack resolution](mechanics/combat/attack-resolution.md) and [equipment effects](mechanics/items/equipment-effects.md) gained the three laws a reader would otherwise invent: the reach cap (`min(weapon range, GetVisualRange())`, +10 for a door or container, `MoveNearerTo`'s `CircleSize2Radius()*3`), the death side effects, and the equip-block order where `GetEffectBlock` splits `FX_TARGET_SELF` into a queue it applies itself with `Projectile = 0`.
  - The rest are truthfulness repairs of the kind this sweep keeps finding: the [BCS reader](mechanics/scripting/bcs-interpreter.md)'s trigger-flag order (`ParseBCS.cpp:131` stamps `TF_MISSING_OBJECT` _before_ the range discard), [dialogue](mechanics/scripting/dialog.md)'s window bits and [journal](mechanics/scripting/journal.md)'s chapter-vs-group swap (both producer/consumer confusions), and ten `AreaAnimation.cpp` test-title ranges that each named the neighbouring member (row CITE-AA-1).
  - One open puzzle is recorded rather than papered over: a single `test:docs` run failed in `attack-resolution.ranged.test.js` with a launch argument of `undefined`, and 120 isolated runs since have not reproduced it (row FLAKE-1). The file drives `performAttack` with a stubbed `luckyRoll`, `getCombatDetails` and `useItem`, so nothing in it is draw- or timing-dependent — which is exactly why it stays open instead of being called noise.
  - Coverage after the wave: 92 pages, **80 chapter tests**, 11 checked examples, one structural gap ([the mechanics index](mechanics/index.md), a table of contents). The instrument that made the sweep possible is now permanent: `check-spec-cites` (every `File.cpp:NNNN` resolves in the oracle), `check-spec-bare` (the bare `:NNNN` spans inherit the right file), `check-doc-commands` (no live page names a script that does not exist) and `check-doc-links` all run inside `npm run check`, so the next stale cite fails the gate instead of waiting for the next audit.

- **2026-12-14 · Fourth sweep: every page is now executable, and the gates learned to see their own input.** Wave three audited the prose of pages that had a test; wave four took the eleven `example` pages — the ones where only a fenced JavaScript model ran — and promoted every one. The tree is now 92 mechanics pages, **92 chapter tests, 0 example-only, 0 gaps**, and the interesting part is not the count: each promotion was a truthfulness audit, and the audits found five engine bugs, four instruments that ignored part of their input, and enough wrong sentences to justify the round.
  - **Engine bugs, all one-place fixes with a mutant-proven pin.** `fxTimestop` computed the deadline in doubles (`Math.trunc((D − G)/2)`) where `FXOpcodes.cpp:6441` uses `ieDword`; a duration below the game time installed _no_ stop where the original installs one running ~2³¹ ticks, including the raw 36 that BG:EE's timing-mode-1 records carry (TSTOP-1). The three feat accessors compared the raw index against `Feat::count` although `Feat` is `enum class Feat : uint8_t`, so `-1` became feat 31 of a _proficiency_ stat instead of the no-op upstream performs (FEAT-1). The `farthestenemyof` row of the object table passed `(0, true)` for all ten ordinals, where `Objects.cpp:805–808` passes `-1` with the default `farthest = false` — the selector returned the closest actor (SOBJ-1). `createMoviePlayer` handed one stream to every candidate instead of reopening per descriptor, so a `.mve` was refused after the Bink decoder ate its signature (MOVIE-1), plus a wrong class name (MOVIE-2) and a silent missing sleep seam (MOVIE-3). A fourth-category fix this wave: the two bird tests in `Map.js`, done in the previous slice, was the same _shape_ of bug — a predicate that looked like upstream's and tested something stricter.
  - **The instruments were the bigger find.** `check-found-issues` recognised three id schemes and a 2–4 letter prefix, so **472 archive rows and 7 live ones had never been checked** — wave 4's own ids (`INDEX-1`, `ANCHOR-1`, `FLAKE-1`, `DONOTJUMP-1`, `CITE-AA-1`, `MAPREND-DOC-1`, `TSTOP-1`) were invisible, which is exactly the failure the guard documents for wave 17. The rule is now a shape, with the floors moved to 1496 rows, and the five genuine id collisions it then exposed (`P-1`, `S2-04`, `S3-10`, `S4-07`, `S6-06`) were renumbered `<id>-2` with a note, the older row keeping the id. `check-doc-links` resolved a link's file but dropped its `#fragment`: five anchors pointed at renamed headings. `check-spec-bare-cites` refused a cite on a blank line — but only a single-line one, so 24 ranges whose _edge_ was blank passed; fixing them found three wrong sentences (a pick mode that does not exist, the BG2 strength negation cited at the IWD2 arm, an unconditional gate grouped with the EE ones). Lesson 59 records the pattern: **an instrument that lists its own inputs stops seeing new ones**.
  - **The map is checked too.** `mechanics/index.md` was the last structural gap. It cannot pin engine behaviour, so `docs/tests/index.test.js` pins its contract instead: every page has exactly one row, no row links a page the tree lacks, no page is listed twice, every `#anchor` names a heading, and the gameplay order is a contiguous 1..N whose links are all listed chapters. Writing it found `proposals.md` missing from the tables and a scope cell still advertising "host gaps" eight months after the host stopped drawing.
  - **What was cleared is worth as much.** The clock, event, resource-search, game-profile, 2DA, IDS and INI pages were re-derived claim by claim and came back right except for cite edges; `movies.md` was wrong in sixteen places (including a `mvesnd.2da` "`mve` column" that does not exist) and is now rewritten with a §4 subsection on which plugin owns which extension. Every promoted page keeps its honest gap list — what cannot be pinned headlessly and why — instead of a green checkmark that means "we stopped reading".
  - Coverage after the wave: 92 pages, 92 chapter tests, no page without one. The suite went 9480 → 9610+ unit tests in the two slices, and the doc gates now report 3295 spec cites, 1224 bare spans, 3875 links, 455 anchors, 1496 ledger rows and 108 command claims, each with a floor that fails when the scanner stops seeing its input.

- **2026-12-14 · Wave five: three engine laws, one gate that could not see its own page, and twelve rows that were already fixed.** The pass kept the six-way split but re-read two things the previous waves had trusted: a ledger row's claim that its page correction landed, and the numbers a page inherited from a measurement. Both had drifted.
  - **ARC-1 — the lazy open was not lazy because upstream never reads that window.** `openBifArchive(file, { lazy: true })` read `[0, directoryAt + 16×F + 20×T)`. Layer 4 had already measured that BG2:EE keeps the directory at EOF in all 192 stock archives, so the window was the whole file (2 183 817 460 bytes, 1.15 GiB peak RSS, `data/Patch24.bif` requesting 575 992 468 of its 575 992 440) — but treated it as a page note. It is a port defect: `BIFImporter.cpp` keeps the archive as a stream and `ReadBIF` (`:159–188`) reads the header, **seeks** to `foffset` (`:165`) and reads the two tables only. The fixed open reads 28 bytes plus the tables — **1 008 416 bytes (0.96 MiB)** over the same 192 with identical rows — and refuses a directory that runs past EOF instead of clamping it. Pinned twice: the engine fixture now puts the directory after the payload (the old fixture's offset-20 directory is why the suite never caught it) and the BG2:EE census walks all 192 archives counting every byte requested. The page's warning "do not turn the census back into a lazy walk until the reader seeks" is retired.
  - **WPC-1 — `ConvertPointFromWindow` was aliased to `ConvertPointFromScreen`.** The root branch returned `convertPointFromSuper(p)` where `View.cpp:335` returns `p`, so `FromWindow` subtracted the window frame and `FromWindow(ToWindow(p))` lost it. Every caller compensated (`WindowManager` handed `hitTest` raw screen points; `Window`'s target selection, `#dispatchMouse` and the touch/controller adapters each converted with the wrong function), which is why nothing looked broken. The root branch is the recursion's base, so it ran on every conversion. Fixed as a 10-line patch over three files, not the tempting one-liner: the one-line root fix alone turns seven tests red because a half-applied fix shifts every hit test by the window's frame origin. Dispatch results are identical before and after by construction (`v.FromWindow(R.FromScreen(s))` and the new `R.FromScreen` + `v.FromWindow` sum the same offsets), so the contract changed and the behaviour did not — except that the touch and controller adapters now honour `GameControl.convertPointFromScreen`'s zoom, as upstream does. A `Window`-level override that relabels the deviation stays green, i.e. it is inert, which is why the row is closed by the patch and not by the override.
  - **DREAM-1 — the dream roll ran before its gate.** `Game.cpp:1722` is one `&&` chain, so `chapter > dream` guards the `Roll(1,100,0)`, which guards `Exists`. The port hoisted the roll above the test, so every ineligible rest advanced the shared stream and every later draw in the session differed from upstream — invisible single-player, fatal to a replay. Fixed by returning at the chapter limb; the pin asserts an empty draw list and no `Exists` for `CHAPTER == DREAM`, then exactly one `d100` and `Exists`→`LoadTable` once it passes.
  - **REST-1 became `documented`, not fixed.** Upstream bounds its dream-script walk with `GetPartySize(true)` while indexing the original array, so a dead PC anywhere in the visited prefix makes `:11557` call `GetScriptName()` on null. Where the bound is defined the visited set is exactly the living PCs — what the port's whole-roster walk visits — so the port is identical on upstream's defined domain and declines to reproduce UB. The tempting one-call "fix" (`getPartySize(true)`) would copy the bound without the bug and silently drop living PCs that follow a dead one; the roster test pins all four placements, the equality on the two defined ones and the null on the other two.
  - **The report gate could not notice its own page.** `port-status.md` lifted its "open verification findings" line from the ledger, but nothing in `npm run check` ever regenerated the page: `verify-status --strict` rewrites only the section between its own markers, so the header said "31 rows" while the section below it said 38. `scripts/port-status.mjs` gained `--check`, which renders the page, collapses the verification section back to its marker and fails with the first differing line; it runs immediately before `verify-status` in `npm run check`, and `scripts/port-status.test.js` pins both directions of the collapse — a rewritten verification section is not drift, a stale header outside it is, and a page that ends early reports the first missing line. A gate that rewrites its own section cannot audit the rest of the file — and the generator now carries an existing verification section forward when it regenerates, because `npm run port:status` alone used to drop it and break every anchor into it until the next `verify:status`.
  - **Twelve rows were already fixed; one row's own claim was wrong.** The bookkeeping rows from layers 2–4 (BCS-1/2, RND-1, INV-1/2, CFG-1, ARE-1/2, CRE-1, GDT-1, BMP-1, CMRC-1) were checked against the pages they name instead of trusted: eleven were present, and CMRC-1's claim that the aggregate `IDPrice × len(toID)` debit was missing was false — the port charges it at `GUISTORE.js:1379` — so the page now states that law and the row is archived with the correction. Twelve rows moved verbatim, no row deleted.
  - **Pages corrected from the oracle rather than from prose:** `effects.md` gained the sixth table (`fx_equipped`) and lost four false glosses ("skips save" is _savegame_ persistence, not a saving throw; mode 8 is not "immune to dispel"; nothing orders mode 9 last; `fx_removable` is not the dispel rule but opcode 17's `0x20000` limb), plus the documented fact that `Effect.h:37`'s "transforms to 9 (i guess)" is wrong — `fx_triggered[4]` is 1. `time-stop.md`'s `6441` → `6442` (the old cite pointed at the comment). `overview.md` stopped claiming the port "may do synchronous A*" and "silent recording mocks". `full-port-plan.md` got a Historical banner instead of 28 rewritten status rows, and `remaining-parts-plan.md` stopped sending readers at §4, closed at r1821.
  - **`GetDefense`'s table was wrong in the live arm.** The page said a defense bypass "ignores armor and shields but not deflection" — that is the non-`ReverseToHit` branch; under BG2's `ReverseToHit` the bypass is `GetTotal() − GetDeflectionBonus()` (`Actor.cpp:7268`), so it drops **deflection** and keeps armor and shield, and the whole sword-and-shield missile half of the style block was missing (the shipped `stylbonu.2da` has no `-3` row, so the three-star cap reads 0). Three more page bugs fell out of the same read: `GetDexterityBonus` clamps nothing, `dexmod.2da` loads at `Interface.cpp:123` and its 26 rows are BG2:EE's (both `demo`/`minimal` copies are two-line stubs), and stat 56 is **not** synthetic — `CreateDerivedStatsBG` seeds it from `backstab.2da`, which BG2:EE ships, so the invisible-attacker limb is live. That last one also exposed a wrong engine comment (`backstab.2da` "EE ships none"), corrected with upstream's own wording.
  - **Wave six added the pages no pass had re-derived, and four of them were missing a whole mechanism.** `characters/progression.md` never stated the derived-stats pass at all — no `CreateDerivedStats`/`CreateDerivedStatsBG` split, no PC gate, no barbarian/turn-undead handling, and none of the backstab seed's law (the swashbuckler override, the level-as-column clamp, the min-5 cap, the `(level+7)/4` fallback, and the level-41 off-by-one that reads the 2DA default) — so a reader got XP arithmetic and no derived stats. `characters/thieving.md` cited `GetSkillBonus` at a table loader and `GetSkill`, named four `SX_*` constants that exist nowhere (`XP_*`, `Scriptable.h:97–101`), and omitted the `!third` gate on three skills and on the tiefling bonus. `interface/control-drawing.md` computed the button's overlay height from the button frame where `Button.cpp:162` uses the **picture** frame, which on a 100×60 button with a 40×20 picture erases the picture entirely; the port was right and only the page was wrong. `interface/interaction.md` named a method that does not exist (`GetOverHeadOffset`) across eight stale spans and never said the thing a cursor porter needs: `DrawCursor` blits at the position as the sprite's top-left corner, so there is no hot-spot offset anywhere.
  - **Saves are where a wrong sentence corrupts a game, so the pass hand-built the fixture.** `persistence/save-files.md` gained three upstream contradictions instead of a clean story: the PST maze block is 1720 in the header reservation (`GAMImporter.cpp:621–623`) and 1848 in `PutMaze`/the reader, the familiar block is read with the bestiary at +72 but written with that dword first (a write→read cycle shifts nine resrefs by four bytes), and `GAMEV0.0`'s `PCSize` 0x160 disagrees with an extended record the same file reads. They are ledger rows `documented` rather than fixed, because "fixing" them would mean choosing a side upstream has not chosen. The pin builds a `GAMEV2.1` buffer by hand and asserts every classic field at its printed offset, the EE tail, and the writer's literal offsets separately — a round trip would hide exactly the skew this pass found.
  - **Magic's removal and cast paths were described around their real selectors.** `effects.md` learned that opcode 321's `+1`/`+2` limbs are a _selector_ on `TimingMode` (with `MAX_TIMING_MODE + Parameter2` passing through an `ieByte`, so `250` truncates to mode 6), that scripted expiry is a wrap **test** (`:1626–1631`) not a `min()`, and that `fx_equipped` has a third reader that compares timings directly because "IsEquipped excludes too many to match ee's opcode 321". `spell-cast-opcode.md` had the resref/level encoding inverted; `spell-disruption.md`'s Spellcraft paragraph had the gate and the roll reading different fields (`GetSkill` gates, `GetStat` rolls). Each is pinned by a new sibling that drives the real descriptor.
  - **The instruments got one more pass too.** `port-status.mjs --check` is now pinned by `scripts/port-status.test.js` (a rewritten verification section is not drift; a stale header outside it is; a truncated page reports its first missing line), and the generator carries an existing verification section forward when it regenerates, because `npm run port:status` alone used to drop it and break every anchor into it. `parity-recheck-plan.md` §8 named three gates where the repo runs eleven; `checklist.md` now names the ledger gate, gives the guarded single-file command, and states both shapes of the guard's refusal (direct → 70, under the runner → non-zero, the chapter test never runs) — pinned by a test that spawns both. `known-issues.md` lost a log line the engine no longer emits, `test-zones.md` had AR2600 at 45 actors where the file's own count word at `0x58` says 42, and `lessons-learned.md`'s scope header was two years of rounds out of date.
  - Ledger after both waves: 35 open rows, archive 1476, 92 pages / 92 chapter tests.
- **2026-12-14 · Wave seven: four engine defects the pages had documented around, and an area tree that had never been re-derived.** The six-way split took the areas wave six skipped (world, characters' state pages, the magic tail, the table/profile layer, the runtime loop, the scripting tree). The pattern that kept repeating: a page described a function correctly but was wrong about its **caller** — and twice the caller was the engine.
  - **WSYNC-1 — `WaitSync` was indistinguishable from `Wait` in a live boot.** `Actions.cpp:1093–1105` scales by `core->Time.ticksPerSec` — the _global_ clock, half the maximum frame rate — which is the whole point of the action: it negates a faster AI speed, so `WaitSync(1)` is 30 ticks at a 30 Hz loop where `Wait(1)` is 15. The handler read `svc().ticksPerSec ?? svc().defaultTicksPerSec`, and the actor service bag carries only `defaultTicksPerSec`, so a booted game answered every `WaitSync(a)` with the default scale: a script written to be frame-rate independent ran at half the intended duration and nothing logged it. Fixed by reading the game's Time struct first, keeping a host-supplied `ticksPerSec` as the harness override and 15 as the last resort. The page had _recorded_ the gap rather than fixed it; the ledger row is now archived as fixed with the pin (`action-queue.visits.test.js` gains the live-boot shape, which is the case the injected-key test could not see).
  - **SPL-1 — the signature check was looser than the importer's.** `trimEnd()` accepted `"SPL V1\t "` where `strncmp(Signature, "SPL V1  ", 8)` compares all eight bytes, and the 114-byte minimum was applied to both versions although V2's header is 130 (its simplified-duration tail sits at `:131–136`), so a shortened V2 file reached the field reads and surfaced as an invalid seek instead of a truncated header. Both fixed; `SPL V3` stays a named refusal as a marked port addition. The error for a 16-byte zero file is now "bad signature", which is what upstream reports — the signature is the _first_ read, so only a file shorter than eight bytes is truncated.
  - **ACSEAM-1 — the style-bonus seam had no default.** The four `isDualWielding`/`getWeapon`/`usedWeaponPresent`/`getStars` seams fall back to the actor's own law; `getWeaponStyleBonus` did not, so a harness that built an actor without the key read **0** from the single-weapon and sword-and-shield blocks — a silent path of exactly the kind the other four were fixed for. The default is `GameData::GetWeaponStyleBonus` through the actor's own `gameData`.
  - **FEAT-2 — the fourth feat accessor did not narrow.** `HasFeat(Feat)` takes `Feat : uint8_t`, so an out-of-range argument narrows before the range check; `getFeat`/`setFeat`/`setFeatValue` carry that wrap since FEAT-1, `hasFeat` alone compared the raw index and read `undefined` past the first feats word. Unreachable from shipped callers, which is why it survived — the four accessors now share one rule.
  - **What the pages had wrong.** `world/fog-of-war.md` turned "`int0 == 0` resets the range to 28" into a law: the reset is `Scriptable::VOODOO_VISUAL_RANGE`, 34 under PST flags (`Interface.cpp:1593–1595`), `(14 + fighter level) × 2` after a PST GAM load, and PST's `GetVisualRange` ignores `IE_VISUALRANGE` entirely — so on such a game `SetVisualRange` writes a stat nothing reads. `magic/projectiles.md` claimed neither local install loads hardcoded explosion rows (GemRB mounts `unhardcoded/<gametype>` as a resource source and ships `areapro.2da`, so `WEB.pro`'s `ExplType 5` really overrides five fields, while retail `FIREBALL.pro`'s `ExplType 254` is past the 29 rows), that `SPWI304` casts `PSPEART` (it casts `PSKULLT`), and that motion tracks `Speed/2` px per tick (it is `trunc(Ticks2Ms(1)/Speed)` as integer ms, so every `Speed ≥ 34` flies at a flat 33 px/tick and Speed 40 and 100 fly identically). `characters/conditions.md` named two identifiers that do not exist, said Web was the one setter that also sets HELPLESS (op 39 writes `HELPLESS|SLEEP` and Awaken cures only `SLEEP`, so a permanent sleep survives `ResetStats` after waking), and passed `round_size` where the panic string hardcodes 300. `scripting/script-timers.md` copied an enum comment instead of the tables and put `ZERO_TIMER_IS_VALID` on two profiles where it is on three (iwd, how **and iwd2**).
  - **Two areas got a machine, not prose.** `runtime/game-features.md`'s 637-cell matrix and its 22-key settings table are now re-derived from the six oracle `gemrb.ini` files and `UNHARDCODED_IWDEE` cell by cell (`game-features.matrix.test.js`), so the "all 637 cells were checked" sentence finally names what checks them; `game-profiles.md`'s four-install table is re-measured from the trees (`game-profiles.install.test.js`), including the raw-header-vs-indexed count off-by-one that the KEY sentinel row causes on two of the four. Neither needed a number changed — the gap was evidence, not accuracy.
  - **The loop got its order.** `runtime/tick-loop.md` §2 was a sketch ("follow the two time checks"), so `tick-loop.order.test.js` now pins the six steps of `Interface::Tick` and the line worth having: inside `GameLoop`, `ChangeMap` sits **outside** the `do_update` gate — a paused frame still retargets the map while `UpdateScripts` does not run.
  - Ledger after the wave: 33 open rows, archive 1486. Coverage holds at 92 pages / 92 chapter tests.
