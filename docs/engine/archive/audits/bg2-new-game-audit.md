# BG2 new-game setup audit

2026-11-17. This compares the active browser host with the local GemRB BG2
entry path. It is a source audit, not proof that the whole campaign is playable.
The active implementation plan is [authored-start-plan.md](../../plans/authored-start-plan.md).
Movies are intentionally skipped and sound output is deferred by owner request;
the original scripts, timing and state transitions still execute.

## Reference sequence

1. BG2's `NewSingle` chooses `PlayMode` 0 for SoA or 2 for ToB, sets slot 1,
   schedules `LoadGame(None)` and opens character generation
   (`GUIScripts/bg2/Start2.py:124–131`). Tutorial uses mode 1 (:157–161).
2. With no save, `Interface::LoadGame` obtains the default GAM and world map;
   a saved game instead supplies GAM, SAV and WMP. It loads replacement objects
   and switches them only after the required GAM and WMP succeed
   (`core/Interface.cpp:2507–2511,2533–2589,2604–2609`).
3. Character generation creates slot 1 from `charbase`, presents the choices,
   then derives combat statistics, class abilities, starting gold, name,
   portraits and biography (`GUIScripts/bg2/CharGen.py:10–22`,
   `GUIScripts/bg2/CharGenEnd.py:26–71,90–110`). Imported characters use a
   separate path. The final handoff hides the GUI for the BG2 intro, enters
   the game and schedules equipment after the class script runs
   (`CharGenEnd.py:112–140`).
4. On entering, GemRB consolidates the roster, creates GameControl, calls
   BG2 `Game.EnterGame` and changes to the selected protagonist's map
   (`core/Interface.cpp:853–875`; `GUIScripts/bg2/Game.py:20–24`).
   New-player placement uses `START`'s mode-specific row, `STARTPOS`'s
   slot-specific X/Y/rotation and `STARTARE`'s area (`core/Game.cpp:393–430`).
5. Every Game installs the configured global BCS in script slot 0
   (`core/Game.cpp:69–72`), with `BALDUR` as the default
   (`core/Interface.h:370`). Changing the master script replaces that slot
   (`core/Interface.cpp:2653–2657`). It runs from `Game::UpdateScripts` before
   the maps; area scripts do not substitute for this campaign-wide script.
   The constructor also reads master-area names from `mastarea.2da`
   (`core/Game.cpp:76–84`), which affect map lifetime and script activation.

## Active browser comparison

The engine dispatcher implements the authored BG2 start menus. When
ToB is available, the chooser selects `BALDUR` and `WORLDMAP` for SoA or
`BALDUR25` and `WORLDM25` for ToB. With no ToB resource, the classic path
goes directly to the SoA main menu. Single Player rebinds the same
controls to New Game, Load Game and either Tutorial or Import Game.
The normal BG2 browser entry runs these screens before preparing a
campaign. New Game finishes the default GAM and selected WMP load before
opening chargen in slot 1. Movies run through the deferred playback
seam. The Options script remains pending. After HUD mount, uncached area loads
now open the authored `guils` window through the same `WindowManager` facade as
the HUD scripts; a real EE probe verified progress 100 and delayed close. The
first area load now follows `Interface.cpp:868–874`: the HUD panes and the
`MsgSys` log load first (bg2 `Game.py:20–24` → `MessageWindow.OnLoad`), then
`Game::LoadMap` opens `guils` and `EndLoadScreen` appends its hint to the log
(`LoadScreen.py:61–64`; r1316).
`GUIScripts/bg2/Start.py:11–76,115–165`,
`GUIScripts/bg2/Start2.py:9–193`, `core/Interface.cpp:2539–2545`.

- **Campaign template:** `loadCampaignTemplate` imports the default
  `BALDUR.GAM`, globals, journal and resolved NPCs before entering the area.
  It rejects a saved party. Required NPC CREs and the WMP are now resolved and
  validated before GAM state is applied. Missing or invalid resources reject
  the load without populating the NPC roster, globals, clock or world map; the
  same fresh engine can retry. This follows GemRB's staged replacement-world
  rule (`Interface.cpp:2507–2511,2573–2589,2607–2609`). GemRB's NPC reader
  passes each actor to `AddNPC`, which requires a valid actor
  (`GAMImporter.cpp:191–195,475–484`, `Game.cpp:955–970`); silently skipping a
  missing character was a port deviation. Item expiry is resolved after the
  clock and roster are restored (`GAMImporter.cpp:198–200`).
- **Protagonist:** New Game and Tutorial run the chargen scripts, including
  the character import chooser. The `chargen=0` browser diagnostic path
  still creates the provisional fighter from `CHARBASE` with fixed stats
  and equipment. It calls `Game.initActorPos` with the NORMAL start-table
  rows before centering the camera on the actor.
- **Entry and opening:** the host now creates, joins and positions the protagonist
  before entering the initial map, consolidates the roster and lets map entry
  attach the actor. A real-demo headless test pins this order and reaches
  the opening Imoen dialogue and exits the cell; it does not prove all initial
  actor, party, GUI, cutscene and later-area states match GemRB.
  The stronger rescue test now also verifies Imoen joins through the final
  transition, leaves the NPC store and switches to `IMOENJ`. End previously
  bypassed that transition. Both End and Continue now use `DialogOption`, as
  in `GUIScripts/GUIWORLD.py:69–103`; the joined/post-party dialog files are
  prefetched from `PDIALOG.2DA`.
- **Global BCS:** the audit found the game's global script slot was empty.
  Boot now prepares `BALDUR` (or `config.globalScript`) and its explicit static
  cutscene/creature/VFX dependencies using the same cache preparation as areas,
  then installs slot 0 after constructing the script runtime. This timing is
  an injection-order deviation from GemRB's constructor. A real-demo test
  triggers the authored `PlayEndMovie` response and observes its global variable
  change through the ordinary game loop. Dynamic dependency discovery and
  changing master scripts at runtime still need verification.
- **Master areas:** boot supplied GameData but omitted the constructor's
  `loadTable` service. Boot now supplies it; a real-demo assertion verifies
  that all `mastarea.2da` row names are registered as master areas.
- **Save and state:** Single Player opens `GUILOAD:0`. Cancel returns to
  Single Player. Clicking an occupied row before play loads that slot
  directly. The in-game path keeps `GUIOPT:4` because `GC` exists
  (`GUILOAD.py:22–41,107–151`). Classic discovery requires the loose WMP
  named by the selected campaign. EE reads that WMP from the SAV, falling
  back to the installed resource (`SaveGameIterator.cpp:234–259`,
  `Interface.cpp:2547–2570`). The pregame adapter waits for GAM, SAV and WMP
  restoration before processing entry. Native headless saves cover the
  classic SoA loose WMP and BG2:EE ToB archived WMP. The direct saved-slot
  browser entry remains available.
  `Interface::LoadInitialValues` reads PST's root `var.var` in **44-byte**
  records (40 text bytes followed by a dword), skips the first record, and
  filters the requested scope (`Interface.cpp:1855–1884`). The standalone
  decoder uses the same record layout and retains the first record for raw
  inspection. GAM import calls the initial-value loader when the global table
  is empty, after restoring item expiry (`GAMImporter.cpp:198–216`). The game
  filesystem is already rooted at the installation directory, so the loader
  uses its root for `var.var`. Missing files leave the map unchanged; BG2
  startup does not depend on PST-only data. An ARE with no local records uses
  the same loader with its area resref (`AREImporter.cpp:1581–1593`); saved
  area locals suppress that fallback. KAPUTZ import remains pending.
- **Loop:** the host drives area scripts and GlobalTimer separately and has a
  temporary fallback AI. Deferred area preparation now stops subsequent host
  ticks and logical clock progression, although the current map update can
  finish after requesting a load. Full pause, cutscene, dialog and live-browser
  behavior must be checked independently against the engine flags and original
  game scenario.

The separate debug-party and area-preview controls intentionally bypass the
campaign setup; they are a test harness, not evidence for the new-game path.

## Browser observation

Manual browser observation after these changes rendered AR0602 with one
protagonist, 32 actors/sprites and the persistent campaign characters. This
checks initial projection, not full opening acceptance. NEWGAME emits three
missing-runner errors for its optional Player2–4 blocks in a one-PC campaign.
The compiled filters are 22, 23 and 24; the populated CSJon response still runs.
GemRB also logs and skips an unresolved cutscene recipient
(`core/GameScript/GameScript.cpp:1960–1974`); the port now includes the selector
filters in its error instead of showing only zero IDS fields.

## 2026-11-18 — verified mechanics gaps

The BG2 demo's unmodified SoA opening reached `IMOEN10` in a headless
run. The protagonist took damage and the scripted doors opened. Chromium
probes used the normal campaign for cutscene input and the AR0602 debug party
to isolate the shared container interaction.

- **Containers can be looted remotely.** Chromium took one item from an
  authored chest 3,277 world pixels from the active PC. The PC stayed in
  place. The click opens the panel immediately and its Take button transfers
  the item directly. This skips the engine's approach, unlock, opened trigger
  and trap checks. GemRB queues `UseContainer` from the click and performs
  those checks before opening the panel (`GameControl.cpp:2032`,
  `Actions.cpp:5799–5862`). See [container rules](../../mechanics/characters/thieving.md#opening--usecontainer-tail-gamescriptactionscpp58205862).
- **The action bar accepts commands during the opening cutscene.** Clicking
  a potion button with cutscene mode active changed the protagonist's empty
  queue to a queued `UseItem`. The canvas click path already checks the
  cutscene and dialogue flags. The item bar calls the command helper
  directly. That helper issues `commandActor`, which clears existing
  actions before queuing the new command (`Actor.cpp:3808–3840`).
- **The browser advances scripts while dialogue freezes game time.** In the
  headless trace using the host's call order, Imoen's first dialogue held
  `gameTime` at 1324 while `Ticks` advanced by 90. The area's actor pass
  checks the freeze flag after the area update, and the host calls
  `Game.updateScripts` before running the timer. GemRB uses
  `GlobalTimer::Freeze` during frozen dialogue and runs game scripts only
  after the timer authorizes an update
  (`Interface.cpp:1892–1911,2466–2474`, `GlobalTimer.cpp:157–165`).
- **The authored camera move, fades and shake are dispatched without effect.**
  The opening trace reached one `MoveViewPoint`, three fade pairs and one
  `ScreenShake`. These handlers call the script runtime's timer, and boot
  constructs a timer without connecting it to that runtime. GemRB sends
  these actions to its global timer
  (`Actions.cpp:562–572,1152–1158,2004–2012`). Connecting that timer also
  requires the web host to apply its camera and fade state.
- **Two voiced pauses use the fallback round.** Both opening
  `DisplayStringWait` lines resolve to demo audio with durations of about
  2.71 and 2.31 seconds. The boot feedback path only resolves text and never
  sets the speaker's wait from the sound duration. GemRB sets the wait to
  the audio length in ticks and only uses a full round as fallback
  (`GSUtils.cpp:468–557`, `Actions.cpp:1767–1788`).

## 2026-11-18 — fixes verified (browser + headless)

- **Remote looting (bug 1):** container clicks now queue `UseContainer`
  (`GameControl.handleContainer`); the panel opens only via `onContainerOpen` after the
  approach/lock/trap tail. `canAccessContainer` enforces `maxOperatingDistance` — a
  chest 3,277px away returns false and the panel does not open. `Container.tryUnlock`
  returns true when unlocked; `UseContainer` re-checks dialog/cutscene + distance.
- **Item bar during cutscene (bug 2):** `canIssuePlayerCommand` (not cutscene/dialog)
  gates `castSpellCommand`/`useItemCommand`/`tryToTalk`; the host disables the bars.
- **Scripts during frozen dialogue (bug 3):** `updateGameLoop` calls `timer.freeze()`
  when `DF_FREEZE_SCRIPTS` and runs `game.updateScripts` only after the timer authorizes
  an update. Verified: gameTime holds at 1325 across 4s of open Imoen dialogue (flags 9).
- **Camera/fade/shake (bug 4):** `runtime.timer` shares the global timer; the viewport
  stub pans/shakes + notifies the host; the host syncs its real camera region
  (`setViewportRegion`) — the old 0x7fff default produced a negative MoveViewPoint goal
  that stuck the cutscene. Intro now progresses; fade overlay drawn.
- **Voiced pauses (bug 5):** `resolveSpeech` plays the TLK sound and sets the speaker
  wait from the ACM/WAV header length; `DisplayStringWait` honors it (round fallback).
- **CSJon teleport (bug 6) + assassin (bug 7):** unblocked by the camera fix — the
  cutscene now runs to completion; `icfirsdi`/`spfirepi` VVCs load (BAM factory prefetched)
  and render via `map.vvcCells`; the assassin dies (death scream + corpse). The
  `m05pcspy` `Global("ar2800m05spiesdie")` DestroySelf path remains a demo-data gap (no
  setter in the demo), but the cutscene spell kill now executes.
- **Dialog UI / narration:** dialog control shows only the latest message + a fixed
  4-row answer area (scrolls >4); full conversation to the game log. Area narration
  (DS_AREA) renders as a world wall-of-text overlay + speaker-less log row.
