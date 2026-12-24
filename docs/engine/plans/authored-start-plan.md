# Authored BG2 start and playable opening plan

Date: 2026-11-17. This is the active boot implementation plan. The generated
[port report](../port-status.md) remains the progress ledger. The behavioral oracle
is GemRB; the archived web host and `packages/sim` are evidence and test ideas,
not replacements for the engine port. Movies and sound are no longer no-op seams:
`MoviePlayer` (`packages/engine/src/core/MoviePlayer.js`) carries
`Interface::PlayMovie` (`Interface.cpp:2107–2248`), the web host supplies a real
player (`apps/game/main.js:524` → `packages/platform-web/src/video.js:155`, an HTML
`<video>` fed from the resource bytes), the ported start script schedules the EE logo
through it (`GUIScripts/Start.js:98–105`), and audio runs through
`packages/engine/src/core/Audio/` on the host's SDL audio (`apps/game/main.js:534`).
`AGENTS.md:431–433` carries the surviving "deferred" wording, now scoped to rare high-level
spells: movies and sound are explicitly **not** deferred there, with the same
`Interface.cpp:2107–2248` and `apps/game/main.js:524` cites this page uses.

## Goal and current boundary

Opening a game folder and starting a new campaign must enter the original game
state and execute the authored opening: an actual player character, the campaign
roster and global state, AR0602's original scripts and cutscene, Imoen's rescue
dialogue, and normal player control afterward. Continue playing through the
opening dungeon using the same world state for rendering, scripts, combat,
inventory, and area transitions. The browser must not silently substitute a
pre-made party or an area preview for that flow.

The [new-game setup audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/bg2-new-game-audit.md) compares the active
browser path with GemRB's BG2 entry sequence and identifies the remaining
startup and save-loading gaps. Direct scripted travel defers while the browser
prepares an uncached destination, including when an area-local actor falls back
from an unavailable movement effect. `MoveGlobalsTo` also waits before moving
its party and NPC batch when a party destination needs preparation; party
teleports and saved-location restores also wait for their destinations. Live
BG2:EE probes revalidated AR0602 ↔ AR0601 direct exits, deferred area-local NPC
resume, and `MoveGlobalsTo`, `ExitPocketPlane` and `RestorePartyLocations`,
including forced uncached return trips. `TeleportParty` remains headless-only
because BG2:EE does not expose that action symbol. The forced AR0603 stall was
a headless Chromium animation-frame delivery artifact: preparation, map load,
party transfer and selection all completed, and a delivered frame finished the
host swap. A fresh forced AR0604 probe arrived with the whole party (r1317).
HUD-era uncached loads now receive the authored `guils` loading window through
the HUD's `WindowManager`. The first New Game or saved-game area now loads
after the HUD panes and `MsgSys` log, as `Interface.cpp:868–874` orders it, so
its loading hint reaches the message log (r1316). See the
[area travel analysis](../mechanics/world/area-activation.md#area-travel--the-click-gate-the-game-loop-switch-and-the-async-seam).

The current `apps/game` default is the game's own start flow: the engine arms
`Start` (Interface.cpp:408) and the pre-game loop runs the logo movie, the campaign
chooser / main menu and chargen (r2281, [audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-start-entry-2026-12-11.md)).
A dev URL picks the shortcuts instead: `?debug=1` creates the debug party and permits
area previews, `?hero=random` rolls a hero, `?chargen=0` keeps the labelled provisional
level-7 fighter, and `?save=` restores a save. A demo-data headless test (`packages/engine/test/boot-scripts.test.js:430–495`) reaches the
authored Imoen dialogue, accepts a reply and walks out of the cell, but the full opening
and playable campaign remain incomplete. Doors now use engine state; other
interactions still include host-side shortcuts. Previous claims in the boot plan
that it already boots and plays the authored game are too broad. Some older specs
and browser tests describe the **archived host and `packages/sim`**, not the
active engine host. Reuse their scenarios as regression targets, not as proof
that the active host already satisfies them.

## Target player and debug flows

1. **New game (default):** choose a game folder, select the supported game mode,
   create or select a valid protagonist using the authored character-generation
   windows and game rules, initialize the original campaign template and start
   tables, then run the authored opening. The explicit non-chargen debug path
   may supply a labelled provisional Player1; it must still use the original
   campaign state and must not silently create a party of three.
2. **Load game:** choose a real save and restore its GAM, embedded actors,
   variables, areas, inventories and location. Do not run new-game initialization
   or the introduction over a save.
3. **Debug party / area preview:** an explicit button creates or replaces a
   temporary testing party and permits choosing an area. Label this mode, keep
   it separate from a normal campaign, and define whether it resets the world
   before implementing it. Never overwrite a player's save. Zone selection is
   a debug tool; ordinary campaign travel uses the game's transitions.

## Work in dependency order

### 1. Campaign initialization and protagonist

- Trace GemRB's new-game entry from GUI scripts through `Game` creation and
  `GAMImporter`; record exact calls, game-mode decisions, start tables and
  defaults before implementing. Compare the archived host's `campaignStart`
  flow — `_archive_/web-ui/main.js`, `campaignStart` at `:597` and the start
  block at `:1660–1847` — as a clue; the `_archive_/` tree was deleted after
  commit `26dbfabf`, so recover the file with `git show 26dbfabf:_archive_/web-ui/main.js`
  before reading it (see [the archive's hint sheet](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/archive-web-ui-hints.md)).
- Load the install's `BALDUR.GAM` campaign template, its globals, party and
  nonparty roster, current area, time, journal and other required state. The
  demo template contains persistent NPCs, including Imoen, Minsc and Jaheira;
  the existing area boot specification records their loading and placement
  (`GAMImporter.cpp:191–196,336–348,459–496`, `Game.cpp:828–842`). Audit the
  active `packages/engine` GAM importer and its cache wiring; do not assume
  that the archived sim's GAM support applies to it.
- Implement the Player1 creation/import handoff using the game's rules and
  tables, preserving class, stats, inventory, scripts, portraits and dialog.
  Resolve start area and individual positions from the appropriate `START`,
  `STARTPOS` and `STARTARE` data following the actual chosen mode
  (`Game.cpp:393–431`), rather than fabricating coordinates or an entire party.
- Place persistent GAM NPCs in the correct area without duplicating ARE actors;
  maintain identities and state when an area is reloaded or entered later.
- Test new-game initialization, roster/placement and start-table selection with
  synthetic cases and the original demo under `GRB_TEST_DATA=1`.

### 2. Original opening scripts, world objects and cutscene

- Import ARE actors, containers, doors and info points as engine objects with
  their authored names, states, inventory, geometry, scripts and links. Make the
  host render and interact with those objects rather than maintaining parallel
  authoritative copies. `AREImporter.cpp:703–800` defines container loading;
  `GameScript/Matching.cpp:281–302` describes named object resolution. The
  initial container wiring is partial: geometry, script services and host
  interactions still require verification. Doors and regions are mounted;
  cross-area travel and the remaining interaction behavior need completion.
- Prefetch resources required by synchronous script execution, including the
  area/actor/container scripts, referenced creatures, dialogues and items;
  handle dependencies discovered while an action is running without discarding
  or reordering that action. Do not hide missing resources behind success.
- Exercise area `OnCreation`, `AR0602:NEWGAME`, `StartCutSceneMode`,
  `StartCutScene`, `ActionOverride`, queued blocking actions, scripted creature
  creation, movement, unlock/open and `EndCutSceneMode`. The ordering and gates
  are specified in [area boot sequence](../mechanics/world/area-activation.md) and
  [cutscene runner](../mechanics/scripting/bcs-interpreter.md#cutscene-runner)
  (`Scriptable.cpp:282–286`, `GameScript.cpp:1936–1992,2180–2316`,
  `Actions.cpp:840–855`). Validate the active engine independently of the
  archived sim.
- Check the demo's `ACTION.ids` aliases against GemRB's action table. Keep real
  unsupported entries visible: `FOLLOWPATH` has no binding in the current
  upstream action table and must not be replaced with a speculative no-op.
- Headless acceptance: run the actual demo's opening from initialized campaign
  state, assert the expected scene participants and actions, Imoen opens the
  cell, a dialogue starts, and the protagonist can walk into the corridor.
  Capture unexpected script errors with target, action and sender.

### 3. Dialogue, lines, freeze and time

- Load the original DLG and TLK, resolve speaker/listener and scripted choices,
  show NPC and party lines and execute transition actions. Support continue,
  end and journal effects; confirm what is expected when audio is disabled.
- Verify dialogue state against GemRB rather than pausing everything
  unconditionally. `DialogHandler` uses DLG pause bits and the
  `ForceDialogPause` game feature; `DF_IN_DIALOG` and `DF_FREEZE_SCRIPTS`
  affect different things. See [dialog](../mechanics/scripting/dialog.md) and
  [area boot sequence](../mechanics/world/area-activation.md). Test a dialogue that
  freezes scripts and one that does not, as well as user pause/resume and
  command suppression. Verify the actual BG2 install's feature settings.
- Run the opening rescue dialogue through a real choice and verify the world
  resumes as required. Implement regular NPC speech and party banter through
  their engine timers, script actions and text display seam; do not confuse
  disabled voice audio with missing dialogue text.

### 4. Input, combat and gameplay

- Selection is engine state, not party membership: preserve each `InParty`
  slot and use `Game::SelectActor` (`Game.cpp:575–639`). Selecting, deselecting
  and box selection must never recruit an NPC. Route movement, attack and talk
  through engine commands; only eligible party actors receive orders.
- Revalidate a real encounter end to end: AI trigger and visibility, target
  selection, pathing, attack initiation and animation, hit/AC rolls, projectile
  and effects, damage, death, loot and feedback. Instrument failure points and
  verify both party and enemy turns; prior isolated combat tests do not prove
  the live browser encounter works. Preserve item instance flags and charges,
  transfer to real inventory slots, and do not lose items when inventory is full.
- Wire lock/trap/door/container/region interactions and authored area travel to
  the same engine objects that scripts mutate. Verify select/move/talk/attack
  priority, camera, fog and navigation across a transition.

### 5. Visual presentation and browser loop

- Fix horizontal sprite mirroring using the animation type and facing, including
  mirrored frame anchors and equipment layers. GemRB flips the east half for
  `CODE_MIRROR` and `VHR2` (`CharAnimations.cpp`, documented in
  [avatar animation](../mechanics/presentation/avatar-selection.md#horizontal-reflection)); other
  families may use separate east files. Test both sides, stance changes and
  orientation-specific art rather than flipping every right-facing sprite.
- Connect the existing engine animation timing and stance state; check world
  depth, doors, camera moves, fog and VFX needed to understand the opening.
  Keep text and dialogue independent of the media path: the movie player and
  the SDL audio seam are ported (above), but a missing movie or muted audio
  must never stop the opening's text from reaching the player.
- Ensure the frame/tick loop respects cutscene control, dialogue flags, explicit
  pause and time progression. Verify a live browser session with actual game
  data after the headless behavior tests; do not use the archived E2E suite as
  a parity gate.

### 6. Saves, continuity and acceptance

- Wire the native save/load path and persistent area state into this engine
  host. Test saving after the rescue, reloading, preserving party and world
  changes, and continuing through the next area.
- Completion requires a clean default new-game boot from original unconverted
  data, the authored opening and dialogue, successful movement and combat,
  a usable inventory and area transition, and a save/reload continuation.
  Record exact data/version, observed behavior, remaining presentation gaps,
  and test results. A debug-party preview is useful for diagnosis but does not
  satisfy campaign acceptance.
