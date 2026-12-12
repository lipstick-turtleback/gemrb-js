# BG2 playability and feature audit

> This page records early demo-route evidence and a historical subsystem audit.
> See [port status](../../port-status.md) for the current queue.

<!-- SPDX-License-Identifier: GPL-2.0-or-later -->

Audited 2026-11-10 at `fff2b0a`, using Node 26.13.0, npm 11.20.0,
Playwright 1.65.0 Chromium, the installed BG2 demo, and the local GemRB
oracle. The inventory separates defects reproduced in the running engine
from partial ports, absent functionality, and work with insufficient
verification. Coverage counts measure registered handlers and resource
records. They cannot establish behavior or reachability by themselves.

**Status as of round 95 (2026-11-10): every item P01–P12 on the table
below is closed** — each carries its dated fix note and its acceptance
pins (tests/e2e), and the full verify chain is green. The table is kept
verbatim as the delivery-order record.

## Delivery order

| Order                                   | Deliverable                                                                                                                                                              | Acceptance                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **1. Visible player and correct start** | Draw the player through the existing body, palette, stance and world draw-order pipeline. Resolve the campaign start independently of viewer entry and travel.           | A real body frame appears at the party member's feet, animates on movement and faces the right way. BG2's normal new game places party slot 1 at the table-defined point. An explicit area preview and a named travel arrival keep their own placement rules.                                                                                                                              |
| **2. One playable loop**                | Verify scripts, fights, dialog and travel together. Fix the parity bugs that prevent the chosen scene from running. Keep the same game and party through the transition. | From a fresh start, a real script changes state, the player can fight and take damage, a dialog choice has an observable consequence, and the player crosses into another area with HP, inventory, quest state and party identity intact. Re-entering the original map preserves its changed state. Run the scenario with a fixed seed in the sim and drive the same verbs in the browser. |
| **3. Web UI and harnesses**             | Rework the web game surface once the verbs and game state are stable. Polish the actor animation, script and dialog harnesses for diagnosis.                             | The normal game flow exposes navigation, combat, dialog, inventory and feedback without relying on inspector controls. Retain the documented DOM IDs. Harnesses distinguish parsed data, implemented behavior, and a rendered or executed result.                                                                                                                                          |
| **4. Broaden and preserve**             | Add other mechanics as the campaign needs them, then durable saves and wider compatibility.                                                                              | Expand from the proven slice to more areas and party behaviors. Round-trip GAM/SAV/WMP once the live session survives travel. See the [engine plan](../implementation-plan.md).                                                                                                                                                                                                            |

Work on unrelated effects, presentation details, stores, other Infinity
Engine variants and full UI redesign can follow the first playable slice.
In-memory continuity is part of travel. On-disk persistence is a separate
milestone.

Round 79 addresses P01 and P02 after this baseline. The audit measurements
below describe `fff2b0a`. See the [body draw law](../../mechanics/presentation/draw-order.md#player-body)
and the [campaign placement law](../../mechanics/world/area-placement.md#new-game-placement).

Round 80 addresses P03 for the browser's live single-player session. The
real AR0601 ↔ AR0602 round trip retains the player, game and changed area
state. See [live area transfer](../../mechanics/world/area-placement.md#live-area-transfer-and-return-trips).

Round 81 addresses P05 and P06. The demo's AR0602 opening script writes
`NEWGAME` on tick one and advances the chapter flag on a later pass.
The complete opening cutscene still depends on response scheduling and
missing actions. See [compiled variable scopes](../../mechanics/scripting/bcs-interpreter.md#16-compiled-variable-scopes).

### Integrated dungeon encounter

Round 82 addresses P07 and the dialog-to-combat break. The browser test
starts with the authored AR0602 placement and Chapter 1 startup.
Ilyich (`DUECLA01`) uses his own `ILYICH` dialog. Reply slot zero leads
to state one, whose exit queues `Shout(99)` and `Enemy()`. The latter
sets Ilyich's allegiance to 255, which exposes Attack and lets his own
combat script acquire the PC. Both sides inflict damage.
[Encounter allegiance](../../mechanics/scripting/bcs-interpreter.md#17-encounter-allegiance-and-targeting)

The route also takes `MISC4C` from Shelf 2 through the chest window,
uses it to open `Door0601`, then walks through the real AR0602 ↔ AR0601
regions. The return check verifies the same player and inventory,
Chapter 1, Ilyich's HP, allegiance and talk count, and the open door.
The test stages the player near the encounter, shelf and exit and
fixes combat rolls. Navigation across the whole floor and the opening
cutscene remain separate coverage. [Door key law](../../mechanics/world/doors.md#6-doortryunlock-doorcpp274281--highlightablecpp81131)

Round 86 addresses P04. The original campaign spawn is confined by
`Cell03`. The demo's `NEWGAME.bcs` delegates unlocking and opening it
to Imoen. Round 87 mounts her from the real campaign roster and
creates CSJon from the opening area script. Both compiled cell orders
work with those actors. The browser separates right-click ground movement from
object actions, right-drag panning, left-click inspection and left-drag
party selection. The Ilyich encounter still runs with those bindings.
[Campaign actor loading](../../mechanics/world/area-activation.md#persistent-npcs-at-campaign-boot)

Round 88 runs the original `NEWGAME.bcs` opening from campaign startup.
The cell opens and the player can respond to Imoen and then walk into
the corridor. Chromium checks that named story lines and the dialogue
render, the camera starts centered on the player, and the player
sprite reflects when walking east. Cinematic camera cues, fades,
effects, sound and party recruitment remain pending. The full
unstaged route from the starting cell to Ilyich still needs coverage.
[Opening runner](../../mechanics/scripting/bcs-interpreter.md#cutscene-runner)

Round 89 fixes the opening's overlapping speech bubbles and opacity
rebound. Ground ellipses now distinguish enemies, neutral actors,
allies and inanimate actors. The Game Log starts with the raw engine
filter off, with engine output still available in the browser console.
[World overlays](../../mechanics/presentation/draw-order.md#ground-circles)

A headless run through all of Imoen's rescue replies reaches the
authored final transition. The party remains at one member because
`JoinParty` is unbound. A separate searchmap probe finds no direct
path from the cell to Ilyich with the authored doors closed.
Opening the unlocked doors yields a path, with Door14 required on
that route. This identifies a corridor route to exercise through
normal door interactions. AR0602's `Tran0601` has the party travel
flag, so the end-to-end check also needs to gather and carry Imoen.
[Recruitment and route prerequisites](../../mechanics/scripting/bcs-interpreter.md#recruitment-after-the-rescue)

Round 100 completes that conversation and recruits the original Imoen
actor in place. Chromium walks both members out of the cell using
normal clicks, then stages them at the two dungeon exits to verify
gathering and round-trip identity. The headless real-data test walks
the protagonist from the cell to Door14's approach at (1005, 1148),
opens it using the same action as the web menu and enters conversation
range of Ilyich near (1496, 426). It chooses the reply that makes him
hostile. Door14's closed art is centered near (1040, 1083) for the
browser pick. The continuous walk from that encounter through the
shelf key and on to the party exit still needs coverage.

Round 101 identifies the missing leg of that route. Take `MISC4A` from
Rielev's table and offer it to the Waste Golem through `IGOLEM1`. The
original script then walks 24 phases and unlocks Door12, Door03 and
Door06. Its catch-all recovery block previously ran alongside the
patrol. The real-data headless regression checks all 24 phases, walks
through Door04 and Door01 to Shelf 2, and opens the exit with `MISC4C`.
Give party members separate orders through narrow corridors. Imoen's
combat script can replace a direct movement order when the pursuing
mage reaches her. In Chromium, the original walk did not resume after
she defeated him. The Chromium regression walks the protagonist to the
keyed exit using the normal controls, then stages Imoen at the two travel
checkpoints to check gathering and transfer. It fixes combat rolls and
boosts party HP and the protagonist's attack stats to keep the route
repeatable.
[Waste Golem passage](../../mechanics/scripting/bcs-interpreter.md#20-the-waste-golem-passage-in-ar0602) ·
[Movement orders](../../mechanics/interface/interaction.md#4-mouse-and-keyboard-gamecontrol-draw-move-milestone-5)

The Game Log can show `You take 0 × Activation Stone` even though the
stone is present in the backpack. The transfer message formats the first
usage word as a stack count. This is a display issue for the quest item.
Transfer message (`_archive_/web-ui/main.js:2768`)

Round 102 adds the Party AI control and removes the staged Imoen
positions from the opening-to-exit regression. With Party AI off,
the browser drives both party members through the original travel
regions using movement orders. The test still fixes combat rolls and
boosts combat stats. [Party AI](../../mechanics/interface/interaction.md#4-mouse-and-keyboard-gamecontrol-draw-move-milestone-5)

The opening log exposed a separate sprite problem. `M05PCSPY` is
animation `0xD300` (`BIRD`). The demo contains `ABIRG1` with 18
cycles, including four frames in each flight cycle 9–17. The body
loader was requesting `ABIRG1G1`. The bird now loads its real body
and uses the authored cycle and reflection rules.
[Avatar animation](../../mechanics/presentation/avatar-selection.md)

The current script action ports handle several warnings in the
reported opening log. Fades, scripted viewport changes, VEF/VVC
effects and sound playback still require web presentation wiring.
[Opening script action census](../../mechanics/scripting/bcs-interpreter.md)

Round 103 resolves the Rielev and Shelf 1 lookups. The original
import action can place items into Shelf 1. The real-data opening
checks the teleport and the disintegration target.
[Opening effects](../../mechanics/magic/effects.md#opening-effects-on-the-bg2-demo-disc)

Round 107 uses the CRE script names for Malaaq and the clan chief.
Malaaq crosses to AR0601 when that area opens. The skeleton with the
missing RNDMAGIC row rolls against the demo's high magic row. Dimension
Door plays its original visual animation. PlaySound dispatches the
original cue. Round 108 decodes WAVC and plays the opening's original
sound through Web Audio.
[Opening script action census](../../mechanics/scripting/bcs-interpreter.md) · [Spell effects](../../mechanics/magic/effects.md)

Round 109 applies the Waste Golem's quest reward to the living party,
shows the total in the Game Log, and retains each actor's XP after
loading the save. `DialogInterrupt` controls the greeting before
dialogue begins. [Waste Golem passage](../../mechanics/scripting/bcs-interpreter.md#20-the-waste-golem-passage-in-ar0602)

Round 110 applies the caster hold in the Radiant Mephit's `SPIN937`
on the route to the keyed exit. It suspends new script evaluation
and movement for the authored duration. [Casting pause](../../mechanics/magic/effects.md#radiant-mephit-casting-pause)

Round 104 binds the opening's `SaveGame(0)` action and verifies that it
requests Auto-Save once after Imoen joins. The SAV archive codec is
implemented. Live-state export, the save iterator and browser reload
are pending. [Savegame flow](../../mechanics/persistence/save-files.md)

Round 105 adds the native BG2 GAM codec and makes the area loader
accept an ARE from SAV. The real AR0602 fixture restores two area
variables, an open door and an embedded NPC with changed HP and talk
count. Exporting and restoring a complete live campaign remains pending.

Round 106 restores the opening's live autosave after a browser reload.
The browser can also export the current campaign to a ZIP and import
it without replacing the autosave. The live demo test reloads the
recruited party and the later keyed exit, including the used key,
transferred activation stone and retained untouched map data.
[Browser save files](../../mechanics/persistence/save-files.md#9-named-saves-in-the-active-engine)

Round 92 addresses P09. Both `syncEquippedWeapon` and the NPC boot
path now consume the shared `weaponInfoFromHeader` writer, and
`equippedMainHand` resolves the Quick Weapon band before the
AUTOEQUIP landing row. The real-disc integration equips a disc
shield on row 9, a longsword in the band, and pins the greatsword's
range 2 and longsword's `rechargeFlags 3` through the projection.

Round 93 addresses P08. `See`/`Detect` now enforce `CanSee`'s final
`Map::IsVisibleLOS` limb for actor senders while keeping the BG2
rule that non-actor senders pass on range alone, as upstream's own
comment records.

## Confirmed defects and flakes

| ID      | Priority                                        | Finding                                                              | Evidence and acceptance                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------- | ----------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **P01** | First                                           | **Player character has no body drawn.**                              | Chromium intercepted the green `#39ff5a` five-pixel-radius marker at the live PC position. `drawSim` explicitly excludes the PC and other party members from the body sort, then paints the PC as a green dot and facing line. Both human models, `CHMB1G1` and `CHFB1G1`, resolve and decode from this install with 846 frames and 99 cycles each. Assert that a PC body frame is drawn in the actual canvas at rest and while walking. A successful asset lookup or a visible dot is insufficient. Draw path (`_archive_/web-ui/main.js:1461`), sprite resolver (`_archive_/web-ui/sprites.js:68`) |
| **P02** | First                                           | **Viewer placement substitutes for the campaign start.**             | Chromium booted AR0602 at **(2025, 316), facing 2**. The host took the ARE's `Exit0601` entrance **(1993, 316)** and applied the travel offset **+32 px**. The installed `STARTARE.START_AREA` also selects AR0602, but the normal party slot 1 in `STARTPOS` is **(3741, 2801)**. Both observed points are passable in AR0602's searchmap. Pin campaign, preview and named travel separately. Placement call (`_archive_/web-ui/main.js:780`), [area placement spec](../../mechanics/world/area-placement.md)                                                                                       |
| **P03** | Playable loop                                   | **Travel starts a new session.**                                     | The browser's region crossing calls `loadArea`, which tears down the sim. `startSim` constructs a new `Game` and regenerates a PC and its inventory. The current travel test proves that the destination loaded. It does not prove continuity. Verify HP, items, globals, journal, clock and return-trip state in the same session. Area load (`_archive_/web-ui/main.js:381`), PC creation (`_archive_/web-ui/main.js:685`), travel dispatch (`_archive_/web-ui/main.js:1066`)                                                                                                                      |
| **P04** | Playable loop                                   | **Compiled `ActionOverride` executes on the sender.**                | A binary-shaped action with `objects[0]` naming another resolvable actor executed `SetInterrupt(0)` on the sender. Sender `IF_NOINT=true`, target `false`. The executor reads the DLG compiler's `ownerOverride` field while BCS records carry the target in slot 0. The census found 1,745 otherwise bound actions with that field populated. Exercise the real BCS decoder, target action queue and invalid-target path. [Action record](../../../../packages/engine/src/core/GameScript/ParseBCS.js), executor (`_archive_/sim/src/scriptable.js:365`)                                            |
| **P05** | Playable loop                                   | **`Global(name,scope,0)` matches nonzero values.**                   | A headless probe set `CHAPTER=3`, then evaluated `Global("chapter","GLOBAL",0)`. It returned true. `Triggers.cpp:672–680` checks validity and exact equality, including zero. The corpus contains 2,439 `Global(...,0)` checks. Also verify missing versus explicitly zero variables and independent `LOCALS` owners. Trigger (`_archive_/sim/src/script-triggers.js:141`), scope key (`_archive_/sim/src/game.js:446`)                                                                                                                                                                              |
| **P06** | Playable loop                                   | **Fresh area script stagger is reversed.**                           | A test Scriptable with area type and GlobalID 5 skipped tick 1 and ran every tick from 2 through 18. Under `Scriptable.cpp:187–193`, the expected passes in that interval are ticks 1 and 5. Verify tick 1, normal phase thereafter, and boot allocation of the area's ID. Stagger (`_archive_/sim/src/scriptable.js:463`), [activation spec](../../mechanics/world/area-activation.md#3-stagger--why-scripts-dont-all-run-on-the-same-tick)                                                                                                                                                         |
| **P07** | Playable loop                                   | **Keyed doors and chests ignore live inventory.**                    | A `KEY01` in `actor.inv.items` failed both `Door.tryUnlock` and `tryUnlockKey`. The same entry placed on legacy `actor.items` as `{resRef:"KEY01"}` succeeded. The browser and CRE boot populate the former shape. Verify self and party-held keys, the BG2 non-consumed chest key, and consumable door keys using the live item list. Door (`_archive_/sim/src/doors.js:291`), chest (`_archive_/sim/src/thieving.js:562`), [CRE inventory](../../mechanics/items/item-icons-and-trade.md#creature-inventories-at-area-boot)                                                                        |
| **P08** | Playable loop                                   | **Vision triggers can see through walls.**                           | Two actors stood within range with a SIDEWALL cell between them. `map.isVisibleLOS` returned false and BCS `See` returned true. `See` and `Detect` share the radius-only path. Keep the separate hidden/dead/visibility rules in the [BCS spec](../../mechanics/scripting/bcs-interpreter.md#10-vision-time-identity-and-queue-housekeeping-rounds-5963-landed). Trigger (`_archive_/sim/src/script-triggers.js:59`)                                                                                                                                                                                 |
| **P09** | Playable loop                                   | **Player equipment can lose combat header fields or mask a weapon.** | Web equip chooses the first occupied slot whose mask can accept weapons. BG2's off-hand row accepts both weapons and shields, so it can win even if a main-hand weapon is equipped. The resulting projection copies dice and bonuses but drops reach, recharge flags and alternate dice that combat uses. The NPC boot path carries those fields. This is a code-path finding. Add an equip-to-swing integration with a shield, a reach weapon and STR flags. Web equip sync (`_archive_/web-ui/main.js:2191`), boot weapon load (`_archive_/sim/src/area-boot.js:533`)                              |
| **P10** | Playable loop                                   | **Desktop browser picker advertises unavailable areas.**             | The Chromium dropdown had 249 options including its placeholder. KEY membership admits 248 areas, but only eight in this installation have readable ARE, actual WED and primary TIS bytes. For example, AR0700 has ARE and script data but its floor WED is unavailable. Distinguish missing archives from missing runtime support and verify an advertised area can actually load its floor. Picker (`_archive_/web-ui/main.js:352`), [floor loader](../../../../packages/engine/src/core/Map.js)                                                                                                   |
| **P11** | Gate reliability                                | **Real-data Dexterity AC test is flaky.**                            | The first real-data suite failed at `ensureDexMods resolved from the disc`. The isolated test and a full rerun passed. The test sleeps 50 ms after starting asynchronous I/O. STR has the same test pattern. The production loaders are also fire-and-forget, so a first combat tick can read a missing ability row. Test and runtime should await actual readiness and exercise a deliberately delayed load. DEX test (`_archive_/sim/test/dexmod-real-disc.test.js:33`), ability loading (`_archive_/sim/src/ability-bonuses.js:115`)                                                              |
| **P12** | After basic fight, sooner if the slice needs it | **Canonical extended projectiles fail decode.**                      | Every one of the 94 flagged area-extension records tested was 768 bytes, while the JS parser requires 1,024. `ARROWEX`, `CLOUD`, and `CLOUDKIL` are examples. The failure is separate from the unimplemented explosion simulation. Pin the 0x300-byte layout with a real-disc case and keep a genuinely truncated case. [Decoder](../../../../packages/engine/src/plugins/PROImporter/PROImporter.js), [projectile spec](../../mechanics/magic/projectiles.md#3-pro-v10-binary-layout)                                                                                                               |

**P11 fixed in round 95.** `ensureStrMods`/`ensureDexMods` (`sim/ability-bonuses.js`)
now return an **awaitable readiness promise** (the in-flight load; resolved
immediately when the tables are already present, injected, or the loader is
absent), `bootArea` awaits both at both boot paths, and the disc tests
(`dexmod-real-disc.test.js`, `ability-bonuses-real-disc.test.js`) await that
promise instead of sleeping 50 ms — the flake class is structurally gone, not
re-timed. `ability-bonuses.test.js` exercises the audit's demanded case: a
**deliberately delayed** tableLoader leaves `strMods`/`dexMods` unset (the
no-bonus branch) until await, materializes both families exactly once after
(one load per table, second `ensure*` call returns the same promise), and
still never overwrites an injected table. Ignoring the promise remains legal
(fire-and-forget callers unaffected). The law is in `mechanics/characters/stat-modifiers.md`; the
GemRB citation stays `Interface.cpp:96/99/104` — upstream loads them
synchronously at interface init, awaiting is how we approximate that on an
async scheduler.

**P10 fixed in round 94.** The picker now advertises byte-resolvable
floors, not KEY membership. `loadableAreas` (`packages/core/src/world/areas.js`)
probes each KEY-named ARE through exactly the chain `composeAreaView`
consumes — ARE bytes → parse → `wedResRef||name` WED bytes → parse →
overlay 0's tileset (`wed.overlays[0].tileset || wedName`) TIS bytes — and
classifies misses as missing archive (no bytes) vs runtime gap (bytes
present, layout unsupported; those load-time throws remain the law). On the
demo: 358 KEY-named areas, **8** loadable (AR0601–AR0607 + cave AR0714),
350 missing-archive, 0 runtime — the census logs the split every boot.
`KeySource.has` is a pure TOC lookup, which is exactly why membership
proved nothing; the audit's AR0700 stays out. Pins:
`areas-loadable.test.js` (synthetic ok/bytes split + census log) and
`areas-loadable-real-disc.test.js` (the exact 8, census counts, and
`composeAreaView` loads a canvas for every advertised area).

**P08 fixed in round 93.** `seeCore` (`script-triggers.js`) ends with
`CanSee`'s ray limb — `target.map.isVisibleLOS(owner.pos, target.pos)`
(`GSUtils.cpp:596`, SIDEWALL + DOOR_OPAQUE block per `Map.cpp:2314–2317`)
— but only for ACTOR senders; a non-actor sender takes the
`los = HasFeature(RULES_3ED)` branch, false on BG2, and returns 1 on
range alone (`GSUtils.cpp:581–595`, upstream's iwd2 ar6102 `SeeDeadMandal`
comment, kept verbatim). The synthetic pin — SIDEWALL cell inside visual
range ⇒ `See`/`Detect` 0 for the actor, 1 across the same wall for
`TYPE.AREA` — is in `script-stats-identity.test.js`.

**P09 fixed in round 92.** The equip→combat contract is now one
function: `weaponInfoFromHeader` (`combat.js`) carries the whole
header (`range` from `Inventory.cpp:1515`, `rechargeFlags` from
`Item.h:55/58`, the `altDice*` triplet), and both writers —
`syncEquippedWeapon` and the boot `loadWeapon` — consume it.
`equippedMainHand` (`equip.js`) picks the melee-effect band first,
which is the equipped-word position, and falls back to the first
weapon-masked row, which is where AUTOEQUIP lands. The acceptance
integration is in `equip-real-disc.test.js`: SHLD01 on row 9 with
SW1H01 in the Quick Weapon band swings the sword, the shield alone
projects to fists, and SW2H10's header `range 2` reaches combat.
Known deviation: AUTOEQUIP's damage ranking (`Inventory.cpp:1784–1825`)
is not ported — the first weapon-masked row wins, not the best weapon.

**P12 fixed in round 91.** The 1,024-byte minimum was the bug: GemRB reads
the extension through `tileCoord` (0x24B) and skips the 180-byte reserved
tail (`PROImporter.cpp:141–143`), making the canonical record 0x300 bytes.
`parsePro` now requires only the readable 0x24C and accepts the canonical
0x300; the real-disc pin decodes all 94 flagged records and reads
`ARROWEX`/`CLOUD` fields off the bytes. Behavior consequence: these
projectiles now take the documented area-extension direct-apply route
instead of falling back to the default projectile with a parse warning.

### Player start and rendering details

- A party actor already enters the sprite load pass, including the seeded
  PC (`animId=0x6110` in the browser probe). The draw phase ignores that
  entry. The body and selection marker can share a position without
  drawing the marker over the body. Preserve the world feet-Y order and
  use the actor's facing enum for the sprite. The current green direction
  line uses a separate host angle. Sprite attachment (`_archive_/web-ui/main.js:970`),
  draw phase (`_archive_/web-ui/main.js:1476`), [animation spec](../../mechanics/presentation/animation-stances.md)
- GemRB `Game::JoinParty` calls `Game::InitActorPos` for `JP_INITPOS`
  (`Game.cpp:433–441`). `InitActorPos` reads `NORMAL`, `TUTORIAL` or
  `EXPANSION` from `start.2da`. Its X/Y and rotation values name
  `startpos.2da` rows and the column is party order minus one. Its AREA
  value names the `startare.2da` row. Position, destination, home and
  orientation are initialized there (`Game.cpp:393–431`). The installed
  demo supplies `STARTPOS` and `STARTARE`. The scheduler supplies
  `START` from fallback data and its `NORMAL` row selects
  `START_XPOS`, `START_YPOS`, `START_AREA` and `*` for ROT.
  `STARTARE` also lists **(3666, 2878)**, which is distinct from the
  party-slot coordinates. Use the `STARTPOS` slot values for the actor.
  Travel still uses the source region's named entrance.
- A new game, resuming a save, visiting a named travel entrance and
  previewing an arbitrary ARE need distinct policies. The viewer can
  retain a safe preview placement when the user chooses an area
  explicitly. Verify named travel in both directions and starting
  orientation separately from the feet coordinate.

## Subsystem inventory

| Subsystem                              | Status at audit                    | Missing, partial or wrong behavior                                                                                                                                                                                                                                                                                                                   | Playability check                                                                                                                                                                                                                                                                                        |
| -------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Original data and viewer               | Partial                            | Node and Chromium resolve original KEY/BIF resources and override files. An index entry does not establish that its BIF exists. EE PVR-page TIS is metadata-only. Malformed or absent records still need explicit reporting and graceful failure.                                                                                                    | Boot from the demo and the supported retail layout independently. List only verified viewer targets or expose the missing archive. [Resources](../../../../packages/engine/src/core/Resources/game-sources.js), [viewer](../../../../packages/engine/src/core/Map.js)                                    |
| New game, party and character creation | Partial                            | One seeded synthetic thief. Campaign initialization, party-slot placement and real join/leave, death flow, quick-bar selection and party control are incomplete. The browser has its own automatic healing and resurrection harness behavior.                                                                                                        | Put one controllable body in the authored start, then exercise party commands only where needed by the slice. Chargen (`_archive_/sim/src/chargen.js`), viewer recovery (`_archive_/web-ui/main.js:1026`)                                                                                                |
| Game and map lifetime                  | Broken for continuous browser play | Travel and walk-mode reboots replace the world. Headless maps have an LRU and a default no-op `saveHook`. State-preserving area swap-in is absent.                                                                                                                                                                                                   | Establish one authoritative game session and preserve changes during a round trip. Game map lifetime (`_archive_/sim/src/game.js:168`)                                                                                                                                                                   |
| Saves, stores and world map            | Partial                            | BG2's opening autosave can be resumed. The browser can export and import the live campaign with native GAM/SAV records. STO and WMP codecs, shop interaction and overland travel are pending.                                                                                                                                                        | Round-trip party, global variables, journal, equipment, and changed or evicted areas. [Savegame spec](../../mechanics/persistence/save-files.md)                                                                                                                                                         |
| BCS decode and registry                | Partial                            | Parsing works on the installed corpus. Unbound triggers evaluate false and unbound actions drop. Negation can make an unbound condition appear true. `HaveSpell`, `Clicked`, `OpenState`, actor creation, scripted exits, item and XP actions have substantial gaps. The text compiler lacks some handlers or IDS tables.                            | Prioritize the bound and unbound operations used by the first playable route. Assert their observable state changes. Runner (`_archive_/sim/src/script-runner.js`), [BCS spec](../../mechanics/scripting/bcs-interpreter.md)                                                                             |
| BCS execution semantics                | Wrong/partial                      | Compiled overrides, exact-zero globals and initial area stagger are reproduced above. Game variables use a flat `scope:name` key even for `LOCALS`. The object resolver covers common names, globals and short filter chains, with `LastSeenBy` and other selectors missing. Full cutscene and override scheduling are absent.                       | Run one real area/actor interaction under trace with actor IDs, variable owner, event order and before/after state.                                                                                                                                                                                      |
| Map object scripts                     | Done (was Missing/partial)         | Container, door and info-point scripts all reach the live runtime: `AREImporter` installs each entry's slot 0 (`AREImporter.cpp:795-798` containers, `:970-983` doors, `:615-699` info points) and `Container`/`Door`/`InfoPoint` run it through the same script slot the map ticks; trap and trigger activation are live scriptables too.           | Open a scripted chest, then a scripted region and a door event, and verify each response. [ARE import](../../../../packages/engine/src/plugins/AREImporter/AREImporter.js), [InfoPoint](../../../../packages/engine/src/core/Scriptable/InfoPoint.js), [containers](../../mechanics/world/containers.md) |
| Movement, activation and visibility    | Partial                            | Searchmap, pathfinding, pace, reach and combat LOS have tests. Collision retry is simplified. The browser uses viewport gating for NPC scripts, while headless defaults to all awake. Original hibernation, explored/fog state, scheduling, `See`/invisibility and last-seen bookkeeping differ.                                                     | Walk around a door, reproduce a wall-blocked sight case, then verify the scripted result agrees in headless and browser modes. [Movement](../../mechanics/world/movement-and-pathfinding.md), [activation](../../mechanics/world/area-activation.md)                                                     |
| Dialog and quests                      | Partial                            | DLG decode, transition choices, freeze, journal insertion and UI exist. Companion checks, reputation/reaction, quest item exchanges, journal deletion and many rewards are unbound. The compiler drops unsupported syntax. Runtime correctness requires checking side effects, not just a rendered dialog panel.                                     | Complete one real conversation and assert both the quest effect and resumed simulation. [Dialog](../../mechanics/scripting/dialog.md), runtime (`_archive_/sim/src/dialog.js`)                                                                                                                           |
| Inventory, equipment and thieving      | Partial                            | Transfers, icons, slot matrix, basic equip FX and direct presence checks work in their tests. Stack merging and capacity, charges/use item, bag stores, NPC equipment import and selected weapon handling are incomplete. Lock and pickpocket paths still consult legacy item lists. Ordinary trap detection is not a complete gameplay mode.        | Acquire and use a key through the same live inventory. Equip a weapon and verify its actual reach and damage in combat. [Inventory](../../mechanics/items/item-icons-and-trade.md), [thieving](../../mechanics/characters/thieving.md)                                                                   |
| Melee and damage                       | Partial                            | THAC0, AC, reach, many damage resistances, APR, saving throws and a range of combat quirks have focused tests. Main-hand selection, ranged combat/ammo, dual-wield, weapon on-hit effects, protection and death/persistence are incomplete.                                                                                                          | Script an NPC attack and a player counterattack, then verify damage and end state with deterministic input. Combat (`_archive_/sim/src/combat.js`), [stat mods](../../mechanics/characters/stat-modifiers.md)                                                                                            |
| Spellbook, casting and item use        | Partial/missing                    | SPL parsing and forced/selected scripted casting can launch some projectiles. Normal depletion fails without a live spellbook. Spell preparation, memorization, selection, depletion, interruption, learning and many targeting/immunity paths are incomplete. `HaveSpell` is the largest unbound BCS condition.                                     | Choose a single representative cast for the slice. Verify selection, timing, resource consumption where relevant, and its effect at impact. Spells (`_archive_/sim/src/spells.js`), [effects](../../mechanics/magic/effects.md)                                                                          |
| Projectiles, effects and CRE import    | Partial/broken                     | Extensionless travel and selected FX work. Area payloads, bounces, effect references, opcode immunity and visual FX are incomplete. CRE effects decode as records, while area boot does not attach them to the live queue. Imported inventory is a presence list without runtime equip or sanitation metadata.                                       | Split parser coverage from runtime coverage. Add one CRE-owned effect and one impact/area case with before/after assertions. [Projectiles](../../mechanics/magic/projectiles.md), [CRE](../../mechanics/resources/cre-v1.md), FX (`_archive_/sim/src/effects.js`)                                        |
| Spawns, rest and environmental systems | Missing/partial                    | ARE spawner and rest data decode. `updateSpawns` is a hook. Rest interruption, day/night simulation and searchmaps, runtime weather, ambient sound and time-driven population changes are unverified or absent.                                                                                                                                      | Defer until the chosen route needs them. Verify scheduled spawn/rest behavior independently of rendering. [Tick loop](../../mechanics/runtime/tick-loop.md), [area records](../../mechanics/resources/are-entities.md)                                                                                   |
| World art and audio                    | Partial                            | Canvas floor, many NPC bodies and palettes, debug markers and DOM overhead text work. Player body is excluded. Live door tile overlays, actor equipment layers, effect/projectile art, area animation playback, fog and audio are incomplete.                                                                                                        | Body first. World polish and audio follow the end-to-end playability check. [Rendering order](../../mechanics/presentation/draw-order.md), [avatars](../../mechanics/presentation/avatar-selection.md), [doors](../../mechanics/world/doors.md)                                                          |
| Web controls and windows               | Partial                            | Useful Preact windows and game log exist. The app is a viewer with a walk toggle, context menu and diagnostic overlays. Normal party selection, game modes, quick actions, save screens and a coherent new-game UI are incomplete. Asynchronous floor loads lack the sim boot's request-generation guard.                                            | Rebuild interaction after core verbs are reliable. Cover rapid area changes and stale async inventory projections with controlled delays. Web host (`_archive_/web-ui/main.js`), [interaction](../../mechanics/interface/interaction.md)                                                                 |
| Test harnesses and release checks      | Partial                            | Viewer, animation, BCS and DLG pages prove loading or drawing on selected examples. They do not establish parity or campaign completion. No checked-in CI workflow or end-to-end campaign/save trace was found. The plan's deterministic RNG guard is incomplete because sim code still calls `Math.random` for random facing and a runner fallback. | Produce a reproducible playable trace and build harness coverage around missing handlers, visible state and deterministic fixture steps. [Test plan](../implementation-plan.md#3-cross-cutting-test-strategy), script actions (`_archive_/sim/src/script-actions.js:1120`)                               |

### Map script and projectile oracle notes

- `AREImporter.cpp:739/793–797` reads a container BCS resref and mounts
  it in slot 0 when present. `Map.cpp:573–581` updates doors, then
  containers, after the actor queues. InfoPoint processing follows and
  checks the deactivated bit with a travel exception
  (`Map.cpp:583–599`). For container use, the engine checks distance and
  unlocks first. It emits `opened` for trapped and `harmlessopened`
  otherwise, then triggers the trap and sets the current container
  (`Actions.cpp:5825–5858`). `Opened` also matches `disarmfailed`
  (`Triggers.cpp:1741–1745`). The GUI close path is through
  `Interface.cpp:1967` and `GUIScript.cpp:6717–6718`, which schedule
  `CloseContainerWindow`. An assumed BCS close action is not a basis for
  the port. [Container behavior](../../mechanics/world/containers.md)
- `PROImporter.cpp:83–90` reaches 0x200 and reads the extension when
  the flag equals 3. `PROImporter.cpp:94–132` reads its defined fields
  through offset 0x24b. It then skips 180 reserved bytes at :141–143,
  ending at **0x300**, consistent with every rejected extended resource
  measured here. [Projectile layout](../../mechanics/magic/projectiles.md#3-pro-v10-binary-layout)
- `GameScript.cpp:2234–2264` checks the compiled action's
  `objects[0]` override target and dispatches it to
  `HandleActionOverride` (`:2180–2203` includes queue and interrupt
  bookkeeping). A target-side side effect alone will not prove correct
  scheduling. [Script interpreter](../../mechanics/scripting/bcs-interpreter.md)

## Installed demo census

The scan used the repo's Node scheduler with its normal precedence,
unioned KEY resource names with matching loose `data` and `override`
entries, and deduplicated by uppercased resref and type. Resource reads
and parses were counted separately. The local dataset contains shared
game metadata for many areas whose graphics archives were excluded.
These figures describe this install, rather than retail BG2 or all mods.

| Resource        | Indexed by KEY | Unique including loose |  Read | Decoded | Finding                                                                             |
| --------------- | -------------: | ---------------------: | ----: | ------: | ----------------------------------------------------------------------------------- |
| ARE             |            358 |                    358 |   356 |     356 | XR2400 and XR2600 unreadable with the installed archives                            |
| WED             |            286 |                    286 |     8 |       8 | Large difference between index and available art                                    |
| CRE             |          3,155 |                  3,167 | 3,167 |   3,167 | Format decode succeeds. Runtime import covers a subset of fields                    |
| BCS             |          2,725 |                  2,726 | 2,726 |   2,726 | 10,464 blocks                                                                       |
| DLG             |          2,721 |                  2,721 | 2,721 |   2,721 | 35,614 states and 54,278 transitions                                                |
| ITM             |          1,942 |                  1,942 | 1,942 |   1,941 | `MISCBF` has an all-zero signature and is rejected                                  |
| SPL             |            965 |                    965 |   965 |     965 | Parse success includes spells with unbound effect records                           |
| PRO             |            140 |                    140 |   140 |      46 | All 94 decode failures have the same 768 vs 1,024-byte error                        |
| EFF / STO / WMP |  257 / 107 / 1 |          257 / 107 / 1 |     — |       — | Index counts only. Standalone runtime formats were not included in the decode sweep |

The eight checked viewer floors are AR0601–AR0607 and AR0714. The source
documentation's claim that this demo KEY omits ITM, SPL and EFF is
contradicted by the current install's counts. Earlier negative opcode
censuses that relied on that premise need revalidation. [Test data locations](../../../../README.md#test-data-locations)

### Scripts

A BCS statement counts as bound when the installed ACTION or TRIGGER IDS
maps its numeric opcode to a registered handler. This includes partial and
no-op handlers. The subsets are static ARE/CRE references, excluding
blank and placeholder slots. They do not include dynamically reached
scripts or prove which branch a player can reach.

| BCS scope                                                     | Files |       Unbound triggers |        Unbound actions | Bound actions with override target |
| ------------------------------------------------------------- | ----: | ---------------------: | ---------------------: | ---------------------------------: |
| All decoded files                                             | 2,726 | 4,545 / 27,687 (16.4%) | 7,292 / 30,112 (24.2%) |    1,745 of 2,609 override records |
| Static area and actor references from readable AREs           |   816 |  1,271 / 9,656 (13.2%) |  2,103 / 9,778 (21.5%) |                         526 of 786 |
| Static area and actor references from the eight viewer floors |    75 |        43 / 569 (7.6%) |      152 / 636 (23.9%) |                            5 of 39 |

- All BCS files contain 117 used trigger symbols with 57 unbound, and
  187 used action symbols with 134 unbound. Major trigger gaps are
  `HaveSpell` (2,393), `Clicked` (603), `HasBounceEffects` (281),
  `AreaType` (139), and `OpenState` (112). Large action groups
  include `CreateVisualEffect` (757), `LeaveAreaLUA` (526),
  `TriggerActivation` (428), and `EscapeAreaMove` (327).
- On the eight floors, `HaveSpell` (27) and `Die` (10) dominate the
  unbound conditions. `LeaveAreaLUA` (18), `Unlock` (9) and
  `GiveItemCreate` (7) matter to playability. `CreateVisualEffect`
  (12) and `PlaySound` (11) can follow a functioning game loop.
- Across readable AREs, **227** container slots refer to **63** different
  scripts, **33** door slots refer to **14**, and **619** InfoPoint
  slots refer to **338**. All those unique script resources decoded.
  The eight floors alone have 11 container-script references and 42
  InfoPoint-script references. An unavailable BCS file does not explain
  those script-family gaps.
- The DLG scan compiled state and transition statements using the same
  IDS-backed compiler as the runtime. Among 92,728 trigger statements,
  19,254 compiled but had no handler and 34 failed to compile. Among
  24,360 action statements, 13,190 compiled but had no handler and 29
  failed to compile. Shared text is counted each time a state or
  transition references it. At least one gap appeared in 1,851 files.
  Major gaps include the two spellings of `IsValidForPartyDialog(ue)`
  (11,490 combined), `RandomNum` (2,712), `EraseJournalEntry` (4,127),
  `EscapeArea` (1,940), and `AddXPObject` (613). The typed
  `moraleai.ids` table was unavailable in the scheduler.

### Effect records

| Records scanned                |  Total | No registered opcode handler | Notes                                                                                                                                                                                                               |
| ------------------------------ | -----: | ---------------------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SPL ability and casting blocks | 17,979 |               16,046 (89.2%) | Includes presentation. For example, 2,878 PlaySound, 1,298 PlayVisualEffect and 1,107 DisplayIcon records are unbound. Gameplay gaps include ApplyEffect (818), Protection:Opcode (441), and Protection:Spell (306) |
| ITM equipping blocks           |  3,581 |                3,049 (85.1%) | Includes 1,373 SetPalette records. Protection:Opcode accounts for 367 records. The scan excludes ITM on-hit blocks                                                                                                  |
| CRE stored effects             |    766 |                  727 (94.9%) | Handler registration does not imply import into live actor state. The count covers effects on the standalone decoded CREs                                                                                           |

There are 29 registered effect opcodes. Record counts include every
extended header, including reused effects and visual or feedback work.
Use spells that matter to the chosen route to rank the remaining
gameplay opcodes. Opcode map (`_archive_/sim/src/spells.js:1046`)

## Verification and limits

| Check                                                                    | Result                                                                                                                                                                                     |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm test`                                                               | 713 passed, 46 real-data skips                                                                                                                                                             |
| `GRB_TEST_DATA=1 npm test`                                               | First run 758 passed and 1 failed. Full rerun 759 passed                                                                                                                                   |
| `GRB_TEST_DATA=1 node --test packages/sim/test/dexmod-real-disc.test.js` | Passed in isolation after the full-suite failure                                                                                                                                           |
| `npm run check`                                                          | Passed with three existing CSS specificity warnings                                                                                                                                        |
| `npm run build:web`                                                      | Passed                                                                                                                                                                                     |
| `npx playwright test --repeat-each=2`                                    | 56 passed. The brawl took about 36 seconds on each repetition and the chest test about 15 seconds. Timing sensitivity remains a risk rather than an observed browser failure in these runs |
| Headless probes                                                          | Reproduced P04, P05, P06, P07 and P08 using the public sim classes and bound handlers                                                                                                      |
| Chromium default-area probe                                              | Recorded the exact PC position, animation ID, green-dot canvas call, and dropdown count for P01, P02 and P10                                                                               |
| Local resource sweep                                                     | Used KEY plus loose resources for the counts above. Read failures, parse failures, unbound handlers and available floor bytes are independent measures                                     |

The first slice should finish with evidence from the gameplay path.
Existing browser tests exercise the relevant verbs individually, while
the proposed integration must connect them to the same player and world.
Run it before extending the UI. Broader save compatibility, other
engine variants, a retail install, and upstream differential replay were
outside this audit's measured coverage.
