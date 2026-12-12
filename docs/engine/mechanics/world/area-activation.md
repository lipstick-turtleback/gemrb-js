# Spec: area boot sequence — who runs, when, and near whom

The question this spec answers (asked after a phantom boot-time dialog froze
the web host): _in what order does a map come to life, and when do scripts,
fights, dialogs, trades and banters actually get activated?_ Every claim cites
the upstream GemRB checkout (`_blobs_/gemrb-master/gemrb`, paths relative to
its `gemrb/` dir). Our sim's implementation notes are marked **Sim**.

## 1. Map boot — the order things exist before anything can tick

Fresh game / area travel, upstream order:

1. **Fresh game** initializes the party's absolute area and position with
   `Game::InitActorPos` (`Game.cpp:393–441`) and the start tables.
   A restored game uses its saved actor state. Named travel uses the ARE
   entrance law in [area-placement.md](area-placement.md).
2. **`Game::GetMap`** (`core/Game.cpp:677`) → **`Map::LoadMap`** parses
   ARE/AREV32: the **entrances** (`VEF` entries), **exits** (ST_TRAVEL regions),
   **spawn areas**, actors (CRE headers), regions (ST_TRIGGER/ST_PROXIMITY/…)
   and the area-script slots. Entrance **destination** fields decide where the
   party lands when arriving _through_ an exit.
3. **`GameControl::ChangeMap`** (`core/GUI/GameControl.cpp:2726+`): ends any
   dialog (`EndDialog`), inserts the party via `Map::AddActor` for each PC,
   centers the viewport on the PC (`CenterOnActor` + `MoveViewportTo(pc->Pos)`).
   `Map::AddActor` stamps the actor's position (`Map.cpp:1722–1742`).
   For a named arrival, `Map::MoveToNewArea` computes the entrance's
   horizontal offset (`Map.cpp:323–326`).
4. Only after the actors exist does the world clock start feeding
   `Map::UpdateScripts` (§2). The area script runs first (its `OnCreation`
   blocks see a fully-built area); actor scripts first see it after the
   stagger (§3).

The active `Game.getMap` now delegates a cache miss to the existing
`Game.loadMap`, whose sequence registers the map, places persistents and calls
`Map.initActors` before returning (`Game.cpp:847–889`). Previously a separate
short path skipped that initialization, and only initial browser boot manually
compensated. New destination actors could therefore lack area backlinks.
The host no longer calls initialization a second time. Headless tests pin the
once-per-load call and destination actor links after actual demo travel.

**Sim**: `packages/sim/src/area-boot.js` hosts the ARE parse (entrances →
`map.entrances` :127–131, exits :139–145, spawns :183–185, area-script slots
:114–120). `packages/sim/src/entrance.js` separates the campaign tables
from the named entrance offset. The web host still generates a synthetic
PC. It uses the normal campaign placement for default boot and the first
ARE entrance for explicit preview when one exists.

## 2. The per-tick gate — `Map::UpdateScripts` (the whole answer to "global?")

`core/Map.cpp:424–` runs once per tick per loaded map, in this order:

1. `traversabilityCache.MarkNewFrame()` (:426).
2. **`has_pcs` scan** (:428–434): any `actor->InParty` on this map?
3. `GenerateQueues(); SortQueues();` (:435–436) — partitions actors into
   RunScripts / Display / Ignore queues (§3).
4. **The area gate** (:450):
   `if (!has_pcs && !(MasterArea && !actors.empty())) return;` —
   _an ordinary area runs no scripts at all while no party member stands in
   it._ Master areas (overlaid areas) keep running with any actors.
5. `if (has_pcs) Update()` (:459) — **the area script slot runs first**, then:
6. `if (GetDialogueFlags() & DF_FREEZE_SCRIPTS) return;` (:475) — a running
   dialog/cutscene freezes **all actor scripts on this map** (the area script
   above already got its pass).
7. The actor loop over the RunScripts queue, each actor entering
   `Scriptable::Update` → `TickScripting` (§3–4).

**So: scripts run globally across the map — not just near the PC.** The
"shouldn't things only happen where the player can see" intuition is _partly_
the engine's actual design, but the mechanism is not a radius partition:

- **Area-level**: one boolean — a party member anywhere in the area (§2.4).
- **Actor-level hibernation** (`Map::SetPriority` `core/Map.cpp:2395–2430`,
  called from `GenerateQueues` :2457): an actor whose `IF_ACTIVE` flag is **not**
  set runs scripts only when `scheduled && (IsVisible(actor->Pos) ||
ForceScriptCheck())` (:2418–2420) — when its fog tile is visible
  (`Map.cpp:2711–2714`), or after three eligible queue checks (`Actor::ForceScriptCheck`
  `core/Scriptable/Actor.cpp:8390–8400`). First time it qualifies it is
  "activated" (`actor->Activate()` :2421, `Scriptable::Activate`
  `core/Scriptable/Scriptable.cpp:608–612`). An active actor instead runs on
  its day/night schedule (`Actor::Schedule` `core/Scriptable/Actor.cpp:8266–8273`
  → `GemRB::Schedule(appearance, gameTime)`), with `Display` only when
  twitching-idle (`IE_ANI_TWITCH && IF_IDLE` :2402–2403) and `Ignore` when off
  schedule (:2407).
- **Condition-level**: proximity _is_ how scripts are written. A block like
  `See(LeaderOf(Myself)) && Range(LeaderOf(GroupOf(Myself)), 10)` (the AR0602
  duergar block that fired our phantom dialog) fails by itself if nobody is
  nearby or the leader resolves to nothing (§5). The engine does not need a
  visibility partition because the scripts' own guards do it.

The web host keeps actors with current or queued actions, movement or
a wait out of its viewport-based idle partition
(`Actor.cpp:8373–8382`). After work ends, the actor still ticks for
one full script stagger. This gives the next BCS response a chance
to start when the previous response ends off-screen. It approximates
`ForceScriptCheck` (`Actor.cpp:8389–8397`) for recently busy actors.

**Sim** (`packages/sim/src/map.js::updateScripts` :212–258): same order —
hasPCs gate (predicate `a.isPC || game.party?.includes(a)`; upstream tests the
`InParty` flag `Map.cpp:430`, our model marks the same actors),
`this.script?.update(ctx)`, `game.activeDialog?.freezeScripts` early return,
then the actor loop. **Deviation**: `runModeFor` currently always returns
`"run"` — the hibernate/viewport partition is **not** modeled yet; every actor
ticks every tick. This is a performance/scale deviation only (behavior matches
GemRB for an always-awake world); hibernation is a later port.

## 3. Stagger — why scripts don't all run on the same tick

`Scriptable::TickScripting` (`core/Scriptable/Scriptable.cpp:187–190`):
`if (Ticks % 16 != globalID % 16 && (Type != ST_AREA || Ticks > 1)) return;`
— each non-area scriptable is evaluated every 16 ticks on a globalID-locked
phase; the **area script is exempted while `Ticks <= 1`** so freshly loaded
areas run their `OnCreation` blocks first. Stagger applies to RunScripts
queue members only; the Display queue only draws.

The sim's area script wrapper uses the map's global ID, reserved before
booting the area actors. GemRB uses one object for both roles (`Map.h:282`).
The demo's AR0602 opening script writes its area-scoped `NEWGAME` on
tick one. The next script pass follows the map's phase. See
[compiled variable scopes](../scripting/bcs-interpreter.md#16-compiled-variable-scopes).

## 4. When each subsystem activates — the activation table

| Subsystem                             | Activated by                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Where                                             |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Area script `OnCreation`/delay blocks | every tick while `has_pcs`, first in the map tick; `OnCreation` (`Triggers.cpp:854–857`) delegates to `Scriptable::MatchTrigger(trigger_oncreation)` (`Scriptable.cpp:672`), which **consumes** the trigger the first time it matches ⇒ true only on the first pass                                                                                                                                                                                                           | `Map::UpdateScripts` :459                         |
| Actor scripts                         | RunScripts queue per §3, gated by DF_FREEZE_SCRIPTS                                                                                                                                                                                                                                                                                                                                                                                                                           | :475+                                             |
| **Fights (NPC→PC)**                   | `AttackedBy`/`HitBy`/`Heard` triggers matched by `Scriptable::MatchTrigger` (`Scriptable.cpp:672`); the attacker is recorded (`lastAttacker`, `objects.LastMarked` for AttackedBy `Triggers.cpp:3395–3401`) and matched through `MatchActor` (`Matching.cpp:393–456`)                                                                                                                                                                                                         | actor script                                      |
| **NPC↔NPC fights**                    | same triggers — but the _conditions scripts write_ (`See(LeaderOf(...))` etc.) must evaluate true; unfollowed town NPCs never match (§5)                                                                                                                                                                                                                                                                                                                                      | actor script                                      |
| Dialogs started by scripts            | `Dialogue`/`StartDialogueNoSet` actions → `BeginDialog` (`GSUtils.cpp:1109–1363`); a started dialog sets **DF_IN_DIALOG** (`GameControl::SetDialogueFlags` `core/GUI/GameControl.cpp:2784–2787` → IgnoreEvents) and usually **DF_FREEZE_SCRIPTS** (only if `dlg.flags & 7` — DialogHandler::InitDialog), and **pans the viewport** to the speakers                                                                                                                            | dialog.js / banter.js                             |
| Player-initiated dialog               | clicking the actor → `Actor::Interact(I_INTERACT=0)` → `VerbalConstant` → `BeginDialog` (banter.md)                                                                                                                                                                                                                                                                                                                                                                           | host → sim                                        |
| **Banters** (party chatter)           | **Game-level tick timer, not the map loop**: `Game::Update` counts down and `CheckPartyBanter` (`core/Game.cpp:2496–2543`) walks the `bantmain/banter`/`interact` tables; area scripts _mute_ it via `BanterBlock` (see `docs/engine/mechanics/scripting/banter.md`)                                                                                                                                                                                                          | Game clock                                        |
| **Area comments**                     | same Game clock, `CheckAreaComment` (`Game.cpp:2545–2576`)                                                                                                                                                                                                                                                                                                                                                                                                                    | Game clock                                        |
| **Trades** (stores)                   | player-initiated (`StartStore` action, `Actions.cpp:5428`, ported round 131); no world-clock activation                                                                                                                                                                                                                                                                                                                                                                       | future                                            |
| **Traps & scripted regions**          | ARE regions owned by the map/InfoPoint/Scriptable — `ST_PROXIMITY` regions check `Entered()` **every tick regardless of what the camera sees** (`InfoPoint.cpp`, e.g. `TrapCheck`); `ST_TRIGGER` regions are their own `Scriptable`s; `ST_TRAVEL` are exits. They fire on **actor position**, not visibility — only the §2.4 area gate and §3 hibernate stop them. **Entering the region is the trigger**; a trap's dialog/fight starts with its owner's script/region action | `docs/engine/mechanics/resources/are-entities.md` |
| Spawn points                          | `Map::UpdateSpawns` per tick while `has_pcs` (ARE spawn-area entries, `Map.cpp` `UpdateSpawns`)                                                                                                                                                                                                                                                                                                                                                                               | :475+ loop tail                                   |

**Direct answer to the follow-up question**: GemRB does _not_ suppress scripted
fights/world changes outside the camera in the way the question hopes. What it
does: (a) no scripts at all without a party member in the area; (b) dormant
NPCs wake only when on-screen or every 3 ticks anyway; (c) scripts themselves
guard on `See`/`Detect`/`Range`/`Allegiance`, and town NPCs' greeting blocks
additionally guard on `LeaderOf` chains that resolve to nothing (§5). Traps,
proximity regions and area scripts still act on a PC walking into a trigger
from off-screen. Our sim matches (a) and the condition-level guards; (b) is a
documented deviation (no hibernate partition yet).

## 5. `LeaderOf` = `LastFollowed` — why town NPC↔NPC greetings never fire

The AR0602 duergar-chief block (`See(LeaderOf(Myself)) &&
Range(LeaderOf(GroupOf(Myself)), 10) && Allegiance(...)`) looked like an
NPC↔NPC greeting that "shouldn't happen". It cannot happen in real GemRB, and
this is the law that makes that:

- `GameScript::LeaderOf` (`core/GameScript/Objects.cpp:408–421`): the subject
  is `parameters->GetTarget(0)` else the **Sender**; the result is
  `actor->GetCurrentArea()->GetActorByGlobalID(actor->objects.LastFollowed)`.
  If `LastFollowed` is empty the Targets list is empty.
- `objects.LastFollowed` ("gemrb extension (LeaderOf)",
  `core/Scriptable/Scriptable.h:223`) is written **only** by follower actions:
  `Follow` (`Actions.cpp:7156`), `RunFollow` (:7178), `ProtectObject` (:7215),
  `FollowObjectFormation` (:7249), `MoveToObjectFollow` via
  `Actor::SetLeader` (`Actor.cpp:8156`, call at `Actions.cpp:1520`).
  **`Game::JoinParty` (`Game.cpp:433–`) does not set it**, and no GUIScript
  ever does. It is set only on _summons/controlled companions_, i.e. actors
  actually ordered to follow someone.
- Consequence chain: an unfollowed NPC's `LeaderOf(...)` resolves to
  **null/Nothing**. `See`/`Detect` of a null object return **0** (`SeeCore`
  `core/GameScript/GSUtils.cpp:604–641`: `if (!actor) return 0`), and
  `AttackedBy(LeaderOf(GroupOf(Myself)))` evaluates **false** through
  `MatchActor` (`Matching.cpp:393–456` → `DoObjectFiltering` `Matching.cpp:54–93`,
  chain breaks → `nullptr` when a filter yields an empty list). Every EE
  greeting block gated on `See/Detect(LeaderOf(…))` therefore never fires —
  **upstream never runs NPC↔NPC greeting chatter through these blocks**.
  Greetings happen via the _player_: click → `Interact` → `VerbalConstant` →
  `BeginDialog`, or via plain `See(Player1)`-style guards.
- `GroupOf` (`Objects.cpp:265–284`) = same-area actors sharing the subject's
  `IE_SPECIFIC` — town crowds mostly aren't group members either.

**Sim** (`packages/sim/src/game.js` `case 2` in `resolveObject`): `LeaderOf`
is the `LastFollowed` law verbatim (null when unset; `lastFollowed` never
written because we have no Follow/JoinParty actions yet ⇒ all `LeaderOf`-gated
blocks evaluate false — faithful). Our earlier fallback to "#groupLeader" made
`LeaderOf(Myself)` resolve to self, which flipped the banter.js speaker/listener
swap law and resurrected the phantom dialog; killed with this port.

## 6. `See` / `Detect` / `Range` — the exact guards scripts use

- `See(O)` = `SeeCore(O, GA_NO_DEAD \| GA_NO_HIDDEN, false)`
  (`Triggers.cpp:2381–2386`); `Detect(O)` = flags `2` (`:2387–2391`) — it only
  _skips_ the hidden filter. `SeeCore` (`GSUtils.cpp:604–641`): null ⇒ 0;
  dead filtered unless `int0` non-zero; different area ⇒ 0; then
  `CanSee`→`WithinRange` with feet = `GetStat(IE_VISUALRANGE)`, stat **147**,
  seeded **28** by CRE import (`CREImporter.cpp:827` ←
  `Scriptable::VOODOO_VISUAL_RANGE`, `Scriptable.cpp:34`; the PST-only 34
  override, `Interface.cpp:1593–1595`, never applies to BG2).
- `WithinRange` (`core/Core.cpp:201–204`) is an **ellipse** in searchmap
  pixels via `Feet2Pixels` (`:175–181`): `(dx/16)² + (dy/12)² ≤ feet²`.
  `CanSee`'s final limb `Map::IsVisibleLOS` (line-of-sight, `GSUtils.cpp:596`)
  landed in round 93 (audit P08): `seeCore` consults
  `target.map.isVisibleLOS(owner.pos, target.pos)` — SIDEWALL cells (and
  DOOR_OPAQUE via the fixup) block sight — but only for **ACTOR senders**;
  non-actor senders take the `los = HasFeature(RULES_3ED)` branch, false on
  BG2, and return 1 on range alone (`GSUtils.cpp:581–595`, upstream's ar6102
  SeeDeadMandal note).
- `Range(O, I)` (`Triggers.cpp:1535–1581`): plain squared searchmap pixels vs
  `(int0 + 1)²` (`+1` — Range(4) accepts dist²=25), DiffMode on **int1**
  (0 ≤, 1 ==, 2 <, 3 >, 4 ≥, 5 !=).

## 7. Dialog freeze — the boot-time movement lock, decoded

Starting a dialog sets `DF_IN_DIALOG` (⇒ IgnoreEvents;
`GameControl::SetDialogueFlags` `GameControl.cpp:2784–2787`) and, unless the
dlg file's `flags & 7` says otherwise, `DF_FREEZE_SCRIPTS`; the map tick then
returns at Map.cpp:475 before the actor loop — **actors stop taking script
actions while a dialog is open**, and the viewport pans to the speakers. The
web host's "character can't move at boot" was a _phantom_ dialog: a fake
always-true `See` + a Manhattan-metric `Range` made the duergar block fire
`StartDialogueNoSet("","",0,0)` NPC↔NPC at tick ~600, ~90 ft away — freeze
engaged, but the panel never opened because the null-ref dialog was dropped.
Fixed by this port (guards now reject) + `game.activeDialog` watcher surfaces
any dialog the sim opens (apps/web/main.js `Object.defineProperty` mirror,
setter re-renders `#dlg`). `dialog.js::DialogSession.end()` clears it
(:491), mirroring GemRB clearing the flags.

## 8. Deviations summary (sim vs upstream)

1. Clock: 10 tps vs GemRB 15 (`script-runner.js` TICKS_PER_SECOND).
2. `See`/`Detect` line-of-sight: closed in round 93 — `CanSee`'s
   `Map::IsVisibleLOS` limb gates ACTOR senders, area senders stay
   range-only per BG2 (`GSUtils.cpp:581–595`) — §6.
3. `GetVisualRange`'s VOODOO_VISUAL_RANGE fallback for non-actor senders
   (`Scriptable.cpp:1648–1650`) not modeled — every sender reads the seeded
   stat, and CRE import seeds BG2 actors the very same 28
   (`CREImporter.cpp:827`), so nothing observable differs.
4. `runModeFor` always `"run"` — no hibernate/viewport partition (§2 end).
5. hasPCs predicate `isPC || party.includes` ≡ upstream `InParty` flag (§2).
6. Explicit area previews use the first ARE entrance or center. Fresh
   boot uses the normal campaign tables (§1).
7. EE trigger ids (e.g. 137) absent from this disc's TRIGGER.ids ⇒ numeric-id
   fallback; trigger 137 → 5 here, expected.
8. Dialog freeze surfaced via host watcher instead of GemRB's GUI pan (no
   camera pan yet).

Tests: `packages/sim/test/combat-reactions-real-disc.test.js` (real AR0601
scripts, GRB_TEST_DATA), `script-stats-identity.test.js` (CheckStat/Time/
Alignment/See/Range/queue-action pins), `script-registry.test.js`,
`dialog.test.js`, `object-selectors.test.js`.

## Persistent NPCs at campaign boot

The demo's resource index supplies `BALDUR.GAM` as `GAMEV2.0`. It has
22 nonparty roster entries of 0x160 bytes each
(`GAMImporter.cpp:32–35/191–196`). Three belong to AR0602.

| CRE       | Script name | Position     |
| --------- | ----------- | ------------ |
| `JAHEIR7` | `jaheira`   | (3898, 2676) |
| `MINSC7`  | `Minsc`     | (4029, 2759) |
| `IMOEN10` | `Imoen`     | (3198, 2837) |

These entries reference separate CRE resources. The importer reads
the record's CRE location, resref, facing, area and position
(`GAMImporter.cpp:336–348`). An embedded CRE offset chooses a slice of
the GAM. A zero offset chooses the external resource
(`GAMImporter.cpp:459–485`). The record supplies position, facing and
talk count (`GAMImporter.cpp:489–496`). `Game::PlacePersistents`
attaches matching NPCs to the loaded map (`Game.cpp:828–842`).

Normal browser campaign startup loads that roster and attaches entries
for the current area after its ARE actors. Travel uses the same roster
for newly visited areas, and the browser's area cache preserves live
instances on return. Explicit area previews use ARE placements alone.
The parser covers BG2 V2.0 and V2.1 nonparty placements, including
embedded CREs. `ReadPoint` supplies signed coordinates
(`DataStream.cpp:76–82`). The starter levels use the authored roster
CREs. GemRB's `NPCLEVEL.2da` replacement only upgrades eligible NPCs
when the average party level exceeds their level (`Game.cpp:906–953`).
That replacement is covered, and native classic/EE save loading restores the
GAM rosters, globals, journal, familiars, saved locations and active area.
`NPCAreaViewed` uses the matching party record first, then the importer's
`STARTARE` fallback (`GAMImporter.cpp:158–182`). PST-only KAPUTZ restoration
remains a separate non-BG2 item.

### Scripted creatures

`CreateCreature` loads the requested CRE, attaches the actor to the
sender's area and uses its absolute point and `int0` facing
(`Actions.cpp:757–760`, `GSUtils.cpp:849–918`). The point `(-1,-1)`
means the sender's position for actor and area senders. The sim shares
the actor builder across ARE, GAM and scripted spawns. It prepares a
CRE asynchronously and mounts it only when the action resumes. A
cancelled action cannot attach a late result. The port uses the
existing walkable-cell snap for blocked points. Trap-launch placement
and `LastMarked` are pending.

The real-disc and Chromium tests run AR0602's original opening with
CSJon and Imoen through the authored `NEWGAME.bcs` response, the rescue
dialogue and the walk out of the cell.
[Cutscene runner](../scripting/bcs-interpreter.md#cutscene-runner)

### Active engine region mounting

The active ARE importer now adds decoded info points to the engine `TileMap`
before applying door state (`AREImporter.cpp:615–699`, `Door.cpp:91–98`). The
boot cache prefetches their BCS files and statically named creature/cutscene
dependencies. `Map::UpdateScripts` checks proximity entries and ticks the
region scripts (`Map.cpp:586–642`); the temporary host routes clicked trigger
regions through the `GameControl::HandleActiveRegion` click/last-marked/script
path (`GameControl.cpp:2068–2135`). The real AR0602 tests exercise `POOL1` on
click, `ELROOM03` on entry, and the `Door0601`/`Tran0601` link. Travel regions
are mounted and the browser now loads destinations and switches the view
(§ "Area travel" below); failed destination lookup is reported once per
destination.

`Map::ClearTrap` clears the actor's trap latch when the indexed region or its
polygon is absent, or when the actor leaves that polygon (`Map.cpp:3387–3397`).
For a bbox-only region this means the latch clears on the next update; this is
GemRB's behavior, even though the entry test accepts the bounding box.

## Area travel — the click gate, the game-loop switch, and the async seam

The first region (demo: AR0602 ↔ AR0601) travels through authored ST_TRAVEL
regions. The law, now ported end to end:

1. **Click gate — `UseExit`.** A travel region does **not** fire just because an
   actor stands in it. `Map::UpdateScripts` only calls `Map::UseExit` when
   `!actor->CannotPassEntrance(exitID)` (`Map.cpp:617–631`), which requires
   `lastExit == exitID && IF_USEEXIT` (`Actor.cpp:10823–10838`). Those are set by
   `Actor::UseExit(exitID)` (`Actor.cpp:10840–10859`), which the GUI calls when
   the player **clicks** the exit: `GameControl::PerformSelectedAction` runs
   `selected[i]->UseExit(exitID)` for each selected actor, then commands movement
   to the click point (`GameControl.cpp:2378–2392`, `CommandSelectedMovement`
   :2402+ uses `CreateMovement`, which preserves `IF_USEEXIT`). Only
   `Actor::MovementCommand` clears it (`UseExit(0)`, `Actor.cpp:11547`). The host
   mirrors this: clicking an ST_TRAVEL region calls `pc.useExit(id)` on each
   selected PC and walks them to it (`apps/game/main.js`).
2. **`Map::UseExit` → `MoveToNewArea`.** `InfoPoint::CheckTravel` picks the travel
   mode (`InfoPoint.cpp`; `TRAVEL_PARTY` → `CT_WHOLE` when the party is near,
   else `CT_GO_CLOSER`). `Map::MoveToNewArea` (`Map.cpp:258–354`) resolves the
   destination map, computes the entrance landing (`resolveEntrance`, the
   horizontal facing offset `Map.cpp:323–326`), and queues
   `LeaveArea("<area>",[x.y],face)` on each eligible party member. The action
   runs `MoveBetweenAreasCore` (`GSUtils.cpp:1382–1417`): remove from source,
   `AddActor` to destination, mark the worldmap entry visited, set position /
   stance / orientation, and flag `ScreenFlags::CenterOnActor`.
3. **Game-loop switch — `ChangeMap`.** `Interface::GameLoop` calls
   `gc->ChangeMap(GetFirstSelectedPC(true), false)` **before** `UpdateScripts`
   whenever something is selected (`Interface.cpp:1903–1906`).
   `GameControl::ChangeMap` (`GameControl.cpp:2726–2764`) sees
   `pc->AreaName != game->CurrentArea`, ends any dialog, calls
   `Game::GetMap(pc->AreaName, true)` (which enters the map and places
   persistents), sets `CenterOnActor` unless a cutscene owns the viewport, then
   `MoveViewportTo(pc->Pos)`. `GetFirstSelectedPC` (`Interface.cpp:3573–3594`)
   returns the selected PC with the lowest `InParty` slot, falling back to
   `FindPC(1)` when forced. The port places it on `Game` (no Interface class) and
   ports `ChangeMap` onto the boot `gameControl` stub; the host tick loop runs it
   before `game.updateScripts()` in the same order.
4. **Async seam (documented deviation).** GemRB's `GetMap` loads the destination
   synchronously. The browser cache may not hold it yet, so both
   `Map::MoveToNewArea` and `gameControl.changeMap` emit a `travel-unavailable`
   debug event **once per destination** and retry on the next tick. The host
   prefetches on that event (`composeAreaView` floor + searchmap +
   `cache.prefetchArea`), then the engine's retry succeeds and the host swaps its
   projected view (floor, interactives, door art, piles, sprites, camera) when
   `game.currentArea` changes. A failed load keeps the source intact
   (`GSUtils.cpp:1389`), so the party never falls out of the world.

   The world-map picker calls CreateMovement once
   (`GUIMACommon.py:35`, `GUIScript.cpp:2773–2789`). When the destination is
   missing, that call awaits the host's shared area preparation and resumes
   `Map::MoveToNewArea` on the same game and source map (`Map.cpp:260–282`).
   Explicit area preparation retries a cached missing ARE read once the
   platform makes the file available (`ResourceManager.cpp:166`).
   Journey time and feedback follow successful movement dispatch
   (`GUIMACommon.py:37–57`). The port reports failure if the platform
   preparation throws or no eligible actor remains in the source roster.
   An empty roster also leaves the world-map origin and autosave alone.
   The active map can still be the source until the next `ChangeMap` even
   after the actors have left it.

   `LeaveArea`, its LUA variants, `MoveBetweenAreas` and `MoveGlobal` use the
   script dispatcher's retry for direct transfers. This covers persistent
   actors and area-local actors whose `MoveToArea` effect could not be created.
   When the browser starts preparing an uncached destination, the dispatcher
   retains the current action and its followers. Once preparation finishes,
   the action attempts the move. A failed load releases the action and emits
   `script-travel-failed` while keeping the actor on the source map. Successful cross-area
   transfers emit `actor-area-changed`. The host suspends subsequent simulation
   ticks and clock time during map or view preparation; work already inside the
   current map update may still finish before the suspension takes effect.
   Nonpersistent actors keep GemRB's `MoveToArea` effect path when the opcode
   can be created. This path leaves destination loading until the normal area
   loader needs it. Departure visuals play on the source map once the action
   runs, and loading art and entry operands are written at the same point.

   `MoveGlobalsTo` moves matching party members first, in reverse roster order,
   then relocates matching NPCs (`Actions.cpp:698–731`). The first party move
   loads the destination synchronously upstream. The asynchronous seam waits
   before either roster changes when that load is pending; an NPC-only batch
   does not request a load, matching upstream's `FindMap` check.

   `RestorePartyLocation` and `ExitPocketPlane` visit PCs in roster order,
   reusing the last saved location for later joiners; only the former clears
   its saved locations. `ExitPocketPlane` then moves familiars to player one's
   location (`Actions.cpp:663–696,1538–1558`). `TeleportParty` moves PCs and
   then loaded familiars to its destination (`Actions.cpp:646–651`,
   `Game.cpp:2590–2604`). The resource seam prepares each required destination
   before running the batch, including a familiar-only teleport, so a pending
   load cannot split the party or erase locations ahead of the retry.

Pinned headlessly on the demo disc (`boot-scripts.test.js` "first-region
travel"): AR0602 → AR0601 lands at the authored `Exit0602` entrance, the cache
miss is reported once, `ChangeMap` enters the destination and centers, same-area
`ChangeMap` is a no-op, and the return trip lands at AR0602's `Exit0601`.
`first-selected-pc.test.js` pins the slot/fallback law. The scratch browser
probes `grb-tmp/probe-boot-travel.mjs` and
`grb-tmp/probe-boot-batch-travel.mjs` revalidated the live EE view swap both
ways, area-local NPC deferral/resume, and `MoveGlobalsTo`, `ExitPocketPlane`
and `RestorePartyLocations`, including forced uncached return trips. The 28
focused travel/escape tests pass. `TeleportParty` remains headless-only because
BG2:EE does not expose the action symbol. The forced AR0603 probe completed
preparation, map load, party transfer and selection, but headless Chromium then
stopped delivering animation frames while every host suspension gate was clear
and the engine was unpaused. A manually delivered frame completed the host
swap, identifying an rAF-delivery artifact rather than a travel failure. Forced
AR0604 preparation remains a separate unresolved diagnostic.
