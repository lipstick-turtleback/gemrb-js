# Round 20 — slice 05: exploration, world interaction, travel, persistence

Repo `truthfulness-sweep` @ r2207 (`6fd42a80`), oracle `_blobs_/gemrb-master/gemrb`, real data
`_blobs_/Baldur's Gate II Enhanced Edition` (BG2:EE) and `_blobs_/bg2-demo` (classic BG2).
Review only: the only files written are this report and `grb-tmp/review20/exploration/`.
Background `npm test` finished during this slice: **8611 passed, 0 failed, 211 skipped (169.8 s)**
(`grb-tmp/review-npm-test.log`) — every finding below survives a green suite.

## Verdict

1. **Persistence is in good shape, and I proved it on real data end to end**: a door opened and a
   second door locked on BG2:EE `AR0602`, a container's contents, the area locals, the explored
   bitmap, party gold, PC XP and the journal all survive `saveGame` → fresh `bootEngine` → the
   campaign-menu load path, byte for byte where it is a byte (`grb-tmp/review20/exploration/probeD`).
2. **The modal-state layer is broken twice over, and that is where the trap half of this slice
   actually dies.** The action bar's five modal buttons set `Modal.State` and never set
   `Modal.Spell`; with an empty spell `Actor::UpdateModalState` takes the "not set" limb
   (`Actor.js:10596`) and _skips the skill check as well_, so from the action bar Search (detect
   traps), Turn Undead, Bard Song, Shaman Dance **and Stealth** produce nothing (the script `Hide()`
   action still reaches `tryToHide` at `ActionLinks.js:1135`, so stealth is not globally dead). The
   binding that would have filled the spell, `SetModalState`, throws on a real actor because it
   reads `actor.modal` where the field is `Modal` — and the test that pins it fabricates a lowercase `modal` on its fake actor. The Stop
   button has the same shape: it substitutes `clearActions` for `ClearActions` and therefore never
   clears the modal it just failed to start.
3. **W19-S2-01 is fixed in the class and inert in the product**: `boot.js:7412` now carries
   `savePath: config.SavePath`, but no host ever puts `SavePath` on that config object (the only
   production caller is `apps/game/main.js:548–556` with `{worldMap, globalScript,
MultipleQuickSaves}`, and nothing in production runs `InterfaceConfig.loadFromDictionary`).
   Probe A measures both halves: the production shape logs the fallback warning and writes to a bare
   `save/`; an explicit `SavePath` moves the slot tree. **W19-S2-02 is genuinely fixed** (three pins
   pass, `wave19-s2-gam-bg-write.test.js`).
4. **Local travel, the overland map and its encounter roll are implemented and work** — a real
   travel region on the demo walked a PC from `AR0602` to `AR0601` through the `Exit0602` entrance
   with the oracle's −32 px compass adjustment, and `WorldMapControl.getDestinationArea` carries the
   distance/encounter/ambush law. The mechanics page still calls all of that "pending".
5. Where I could check the mechanics page's fog, lock and pathfinder claims they held; where they
   did not (overland travel, the browser fog default, the "manual detection developer control") the
   page is stale, and those are rows, not footnotes.

**Tally: 10 rows — 1 P1, 3 P2, 6 P3.** The P1 is one seam (#R20-S5-01); the P2s are the wrong-case
modal binding (#02), the unreachable `SavePath` (#03) and the Stop substitution (#10). Everything
else is test/seed/doc hygiene, and the verified-clean list below is deliberately long because most
of this slice _is_ right.

## Rows

```
Id:      R20-S5-01
UTC:     2026-12-08T18:56Z
Severity: P1
Kind:    GAP
Subsystem: GUI/action bar — modal buttons (detect traps, turn undead, bard song, dance, stealth)
Port:    packages/engine/src/GUIScripts/ActionsWindow.js:277–288 (the `modal()` helper: `pc.setModal(state,false)` only),
         340/355/391/401/404 (Stealth/Turn/BardSong/Search/Dance rows), 666–705 (button state);
         consumer packages/engine/src/core/Scriptable/Actor.js:10536–10600 (UpdateModalState)
Oracle:  GUIScripts/ActionsWindow.py:791,806,824,839,879 — every modal button calls
         `GemRB.SetModalState(pc, MS_*)`; plugins/GUIScript/GUIScript.cpp:11113–11127 —
         `SetModal((Modal)state,false); SetModalSpell((Modal)state, …)`; Scriptable/Actor.cpp:8027–8040
Finding: The action bar short-circuits `GemRB.SetModalState` and calls `pc.setModal(state, false)`
         alone, so `Actor::SetModalSpell` never runs and `Modal.Spell` keeps its previous value —
         empty on a freshly created PC. The per-round modal pass then does
         `if (!this.Modal.Spell) { warn; this.Modal.Spell = "*" } else if (!isStar(...)) { if
         (modalSpellSkillCheck()) applyModal(...) }` (Actor.js:10596–10601), i.e. the *empty* branch
         latches `"*"` and the skill check is skipped with it. Consequence for a player: pressing
         **Search** never casts the detect-traps modal spell (`FINDTRAP` on BG2), so a thief never
         reveals a trap by searching and the trap/disarm branch of world interaction is
         unreachable; **Turn Undead** never turns, **Bard Song** and **Shaman Dance** never play,
         and **Stealth** never even reaches `tryToHide()` because that lives inside the skipped
         skill check. The same empty-spell latch applies to the `FindTraps` action
         (ActionLinks.js:1128), so scripted searching is inert too.
Evidence: probe `grb-tmp/review20/exploration/probeG-modal-bindings.mjs` (real bg2-demo boot, real
          `createPartyMember()` actor, `IE_TRAPS = 40`), `npx … mem:guard … probeG`:
            "fields": {"hasModal": true, "hasLowerModal": false}
            "actionBarPath": {"state": 2, "spell": ""}      ← ActionsWindow's modal() path
            "afterRoundBoundary": {"spell": "", "applied": 0}
          i.e. Search pressed → `Modal.State = DetectTraps`, `Modal.Spell = ""`, and the
          per-round pass applied nothing (`applied = 0`). Control: `svc.SetModalState(pc,
          DetectTraps, "")` *does* fill the spell (`"spell": "FINDTRAP"` from modal.2da row 2)
          before it throws (R20-S5-02) — the data is there, the action bar just never asks.
          Static both sides: ActionsWindow.py:806 `GemRB.SetModalState (pc, MS_DETECTTRAPS)` vs
          ActionsWindow.js:401 `SearchPressed: () => modal(Modal.DetectTraps)` and the helper at
          :283 `pc.setModal(state, false)`.
Status:  open
```

```
Id:      R20-S5-02
UTC:     2026-12-08T18:56Z
Severity: P2
Kind:    BUG
Subsystem: GUI/script bindings — modal state (wrong-case field read)
Port:    packages/engine/src/plugins/GUIScript/GUIScript.js:3471 (`!actor.modal?.State` in ClearActions),
         3499 (`return actor.modal?.State ?? 0` — GetModalState),
         3508 (`actor.applyModal(actor.modal.Spell)` — SetModalState)
Oracle:  plugins/GUIScript/GUIScript.cpp:11078–11086 (GetModalState → `actor->Modal.State`),
         11113–11127 (SetModalState → `actor->Modal.Spell`), 10747–10760 (ClearActions idle test
         reads `actor->Modal.State`); the member is `ModalState Modal {}` (Scriptable/Actor.h:488)
Finding: Three GUI bindings read `actor.modal`, but the Actor field — the same one upstream calls
         `Modal` — is `this.Modal` (Actor.js:1419). (a) `GetModalState` answers **0 for every
         actor in every state**, so any GUI script that branches on it (upstream
         `Spellbook.py:283`, `ActionsWindow.py:1334`) takes the wrong path — the port's own BAR
         dodges this by reading `pc.Modal.State` directly (ActionsWindow.js:666), which is why the
         defect is invisible in the shipped UI; (b) `SetModalState` throws
         `TypeError: Cannot read properties of undefined (reading 'Spell')` on a real thief,
         *after* `setModalSpell` already stored the spell — so the upstream-faithful call is a hard
         error; (c) `ClearActions`' idle test sees `undefined`, so the binding treats a modally
         busy actor as idle and logs "no breakable action" instead of `Stop()` + `SetModal(None)`.
         (a) and (c) are currently *latent*: the port's own GUI scripts read `pc.Modal.State`
         directly and the Stop button bypasses the binding entirely (see R20-S5-10), so what a
         player can hit today is the thrown exception from any caller that uses the upstream-faithful
         binding — and a silent 0 from `GetModalState` for any host that asks.
Evidence: probe `grb-tmp/review20/exploration/probeG-modal-bindings.mjs` on a real BG2 actor:
            "fields": {"hasModal": true, "hasLowerModal": false}
            "getModalState": 0        (realState was 2)
            "setModalState": {"threw": "TypeError: Cannot read properties of undefined (reading 'Spell')",
                              "state": 2, "spell": "FINDTRAP"}
            "clearActions": {"state": 1, "stopped": [],
                              "logs": ["ClearActions: no breakable action"]}   ← BattleSong still on
          The last line is the binding-level defect; the shipped Stop does not call this binding
          (R20-S5-10), so treat it as latent rather than as the player's Stop button.
Status:  open
```

```
Id:      R20-S5-03
UTC:     2026-12-08T18:56Z
Severity: P2
Kind:    INERT
Subsystem: persistence/save-path
Port:    packages/engine/src/boot.js:7412 (`savePath: config.SavePath ?? ""`),
         packages/engine/src/core/SaveGameIterator.js:196–220 (`#saveRoot`),
         input apps/game/main.js:548–556 (the only production `bootEngine` caller)
Oracle:  core/SaveGameIterator.cpp:267,323,345,553,674 (`PathJoin(core->config.SavePath, SaveDir())`);
         core/InterfaceConfig.cpp:297 (`CONFIG_PATH("SavePath", config.SavePath, config.GamePath)`)
Finding: Wave 19 threaded `config.SavePath` into the iterator, but no production caller ever puts
         the key on the object it hands `bootEngine`: `apps/game/main.js:548–556` passes
         `{ worldMap, globalScript, MultipleQuickSaves }`, and `InterfaceConfig.loadFromDictionary`
         / `loadFromCFG` (which is what computes `SavePath`, `InterfaceConfig.js:278`) have **no
         production caller at all** — only tests. So `core->config` stays the raw host literal and
         every slot path is `pathJoin("", "save")` again: a `Save Path=` setting cannot be honoured,
         saves land in the game install's `save/`, and on a read-only GamePath every save fails at
         `makeDirectories` (the original W19-S2-01 symptom). The only change a player can observe
         today is the new warning in the log.
Evidence: probe `grb-tmp/review20/exploration/probeA-savepath-production.mjs` on the real BG2:EE
          install, two boots:
            production shape → {"saveStatus":0, "rootEntriesAfterSave":["save"],
              "saveDirChildren":["000000007-ProdShape"],
              "warned":["2 No config SavePath supplied (services.savePath) — resolving save slots
                         under the host root instead of the configured Save Path= (SaveGameIterator.cpp:267)"]}
            config { …, SavePath: "/tmp/…" } → {"landed":["save"], "saveInRoot":"none", "warned":[]}
          i.e. the seam works exactly when a host supplies it, and no host does.
Status:  open
```

```
Id:      R20-S5-04
UTC:     2026-12-08T18:56Z
Severity: P3
Kind:    TEST-GAP
Subsystem: persistence/save-path (pin quality)
Port:    packages/engine/test/wave19-s2-save-path.test.js:10–14 ("`boot.js` must carry … the
         coordinator owns that file; this pin supplies the key directly")
Oracle:  core/SaveGameIterator.cpp:267 et al.
Finding: The wave-19 pin is honest about its own hole and nothing else fills it: no test asserts
         the value boot puts on the `savePath` key, because every pin constructs
         `new SaveGameIterator({…, savePath: "custom"})` by hand. A single
         `assert.equal(booted.saveGames.services.savePath, config.SavePath)` (or a boot with a
         `SavePath`) would have failed R20-S5-03 the day it landed. The same shape appears in the
         browser pin, `packages/platform-web/test/save-filesystem.test.js:311–315`, which boots
         `config: { MultipleQuickSaves: true }` and therefore reproduces the missing key instead of
         catching it.
Evidence: `grep -rn savePath packages/engine/test/*.js` → only the wave-19 file, always as a
          constructor argument; the wave-19 file passes 4/4 (`mem:guard … --test
          packages/engine/test/wave19-s2-save-path.test.js` → "pass 4, fail 0").
Status:  open
```

```
Id:      R20-S5-05
UTC:     2026-12-08T18:56Z
Severity: P3
Kind:    TEST-GAP
Subsystem: GUI bindings — modal state (pin fabricates the field it reads)
Port:    packages/engine/test/r1720-python-bindings-gui.test.js:596–627
Oracle:  plugins/GUIScript/GUIScript.cpp:11078–11127; Scriptable/Actor.h:488 (`ModalState Modal {}`)
Finding: The pin builds fake actors with a lowercase `modal` object
         (`{ modal: { State: 2, Spell: "SPWISH01" }, setModal: … }`) and asserts the binder reads
         it, so it can never fail no matter what the real `Actor` field is called — it pins the
         *shape the code expects* instead of the object the consumer will hold. That is why
         R20-S5-02 survived: one assertion against a real `Actor` (`"Modal" in actor`) or one boot
         with `createPartyMember()` would have thrown here.
Evidence: read of the test above; probe `probeG` shows a real actor answers
          `{"hasModal": true, "hasLowerModal": false}` and `GetModalState` → 0.
Status:  open
```

```
Id:      R20-S5-06
UTC:     2026-12-08T18:56Z
Severity: P3
Kind:    STALE
Subsystem: docs/mechanics — overland travel
Port:    docs/engine/mechanics/world/exploration.md §"Overland routes" ("Campaign routing, travel time,
         visit-state progression and ambush resolution are pending. The picker calls the host area
         loader directly.")
Oracle:  core/WorldMap.cpp:248–315 (CalculateDistances), 361–395 (GetEncounterLink),
         plugins/GUIScript/GUIScript.cpp:2849–2929 (GetDestinationArea), GUIScripts/GUIMACommon.py:12–57
Finding: Three of those four items are implemented and reachable: travel time is
         `AdvanceTime(hours*300)` plus the journey message (`GUIScripts/GUIMACommon.js:82–96` over
         `WorldMapControl.js:145–200`), ambush resolution is the encounter roll with
         `randomEncounter` + `setEncounterArea` (`WorldMapControl.js:186–200`, `Game.js:2076`), and
         visit-state progression is the `VISIBLE|VISITED` OR in `moveBetweenAreasCore`
         (`GSUtils.js:196–200`). The picker also no longer "calls the host area loader directly":
         it goes through `CreateMovement` → `NIDSpecial2` → the host. A reader who trusts this page
         will re-audit working code and skip the page's real gap (the `DistanceScale×4` route is
         only exercised through the GUI control, never by a headless route planner).
Evidence: files above read on both sides; `grep -rn "calculateDistances|getEncounterLink"
          packages/engine/src` finds the WorldMapControl call sites live at :110 and :121.
Status:  open
```

```
Id:      R20-S5-07
UTC:     2026-12-08T18:56Z
Severity: P3
Kind:    STALE
Subsystem: docs/mechanics — fog default
Port:    docs/engine/mechanics/world/exploration.md §"Movement, sight, and discovery" ("The browser fog
         option … defaults off in the browser")
Oracle:  core/Map.cpp:3086–3119 (UpdateFog), core/FogRenderer.cpp:60–80
Finding: The browser draws fog by default and offers `?nofog` to switch it *off*
         (`apps/game/main.js:1845–1857` ORs `SHOW_FOG_UNEXPLORED | SHOW_FOG_INVISIBLE` only when the
         parameter is present, then restores `gc.mapDebugFlags`). The page therefore inverts the
         shipped default; a reader checking "does the browser show fog" from the page gets the wrong
         answer. (The same paragraph's "a developer control for manual detection" does not exist
         either: `grep -ni detect apps/game/main.js` is empty, and the real affordance is the
         action bar's Search button — which R20-S5-01 shows is inert.)
Evidence: `apps/game/main.js:1848` `if (params.get("nofog")) { gc.mapDebugFlags = () => engineDebugFlags()
          | MapDebugFlags.SHOW_FOG_UNEXPLORED | MapDebugFlags.SHOW_FOG_INVISIBLE; }`.
Status:  open
```

```
Id:      R20-S5-08
UTC:     2026-12-08T18:56Z
Severity: P3
Kind:    DEAD
Subsystem: exploration — area visit observer seam
Port:    packages/engine/src/core/Map.js:1269 (`this.services.markVisited?.(actor, this)`), 3008
Oracle:  core/Map.cpp:1742–1753 (AddActor → the AREA_VISITED_VAR globals only)
Finding: A host observer seam is called on every `AddActor(init)` and on the second site, and no
         builder in the tree supplies `markVisited` (`grep -rn markVisited packages/ apps/` → three
         hits, all in `Map.js`). The `?.` keeps it out of `report-unsupplied-services`' view, so it
         reads as wired. Today the real work (the `AREA_VISITED_VAR` globals) is done by
         `Map.markVisited` one line above, so nothing is missing behaviourally — this is a dead
         seam that will keep reporting "0 unbound" while claiming a host hook exists.
Evidence: grep above; probe B/D boots never log from it.
Status:  open
```

```
Id:      R20-S5-09
UTC:     2026-12-08T18:56Z
Severity: P3
Kind:    QUIRK
Subsystem: persistence — autosave feedback argument
Port:    packages/engine/src/core/Map.js:1168 (`game.services.autosaveTravel?.()`) →
         packages/engine/src/boot.js:7486–7500 (`requestSaveGame(slot, kind="autosave")`, whose
         inner writer defaults `displaySuccess = true`)
Oracle:  core/Map.cpp:268–277 — `CreateSaveGame(0, false, preview)`, i.e. success feedback off
Finding: The whole-party exit path passes no `displaySuccess`, and the boot writer's default is
         `true`, so an engine-driven autosave asks for the "Game Saved"/"Quick-Saved" confirmation
         that upstream suppresses. The shipped browser host happens to pass
         `{displaySuccess:false}` itself (`apps/game/main.js:1705–1712`), which is why nothing visible
         breaks — but any other host that calls the writer with the documented default gets a
         spurious confirmation on every area transition, and the engine-side default no longer
         matches the only upstream caller.
Evidence: static both sides (cites above); `requestSaveGame(0)` at boot.js:7502 is the only
          supplier of `autosaveTravel`.
Status:  open
```

```
Id:      R20-S5-10
UTC:     2026-12-08T18:56Z
Severity: P2
Kind:    DEVIATION-UNDOCUMENTED
Subsystem: GUI/action bar — Stop button (orders and modal reset)
Port:    packages/engine/src/GUIScripts/ActionsWindow.js:315–318 (`const stop = () => { for (const
         actor of game.selected) actor.clearActions(); refresh(); }`), bound at :400
Oracle:  GUIScripts/ActionsWindow.py:1231–1233 — `for i in GemRB.GetSelectedActors():
         GemRB.ClearActions(i)`;
         plugins/GUIScript/GUIScript.cpp:10740–10760 — ClearActions: refuse on `IF_NOINT`,
         else `actor->Stop(); actor->SetModal(Modal::None);` (and log "No breakable action!" when
         genuinely idle)
Finding: The port keeps upstream's selection loop but substitutes `Scriptable.clearActions()` for
         `GemRB.ClearActions`. Both consequences are visible: (a) the modal state is never reset
         (`clearActions` only drains the queue — `Scriptable.js:879–913`), so Stop leaves a running
         bard song / search / turn undead modal in place where upstream cancels it, and the actor
         keeps singing/searching; (b) `IF_NOINT` is not consulted, so Stop breaks a
         non-interruptible action upstream refuses to break. The idle-branch log upstream prints
         ("No breakable action!") is also lost, so a no-op Stop is silent.
Evidence: both sides read above; `actor.clearActions()` has no `Modal` write in its body
          (`Scriptable.js:879–913`). Probe `probeG` measured the binding-side analogue
          (`clearActions` on a BattleSong actor left `state: 1`).
Status:  open
```

## Verified clean (with the evidence)

- **verified clean: door state survives save → reboot → load on BG2:EE** — `AR0602` `DOOR01` opened
  (`Flags` 0→65, `isOpen` 1) and `DOOR02` locked (`Flags` 66) before the save; the SAV's
  `ar0602.are` carries 65/66 and the reloaded live area answers `isOpen 1` / `isLocked true`
  (`probeD`/`probeB`: `inSave.door0Flags 65, door1Flags 66` → `afterLoad.door0 {isOpen:1, flags:65},
door1 {locked:true, flags:66}`). Oracle: `Door::ToggleTiles` (`core/Scriptable/Door.cpp:103–124`)
  and `AREImporter.cpp:1885–1974`/`2489`.
- **verified clean: container contents, area locals, explored bitmap, journal, XP and gold round-trip**
  — chest 6→7 items (SAV `chest0Items 7` → 7 after load), `PROBE_LOCAL 42`, explored non-zero byte
  count 1 (also in the SAV), journal 1, XP 101345, gold 4321 with exactly one write
  (`importGame (GAMImporter.js:137)` ← `loadSavedGame (boot.js:7761)`) and no drift
  (`probeD`).
- **verified clean: the uncached-destination retry law** — `ACTION_DEFERRED` leaves `CurrentAction`
  in place and `Scriptable.processActions` re-dispatches the same action on the next tick
  (`probeE`: `afterFirst {current:true, calls:1}` → `afterSecond {calls:2}`), matching
  `GameScript.js:653` (`if (execute(...) === ACTION_DEFERRED) return;` before any release) and
  `Scriptable.js:930–977`.
- **verified clean: local travel end-to-end on real data** — `Map.moveToNewArea("AR0601","",
ADIRF.CENTER, CT.WHOLE, …)` moves the PC to `AR0601` (1240,930) and clears its action; a real
  travel region `Tran0601` (destination `AR0601`, entrance `Exit0602`, flags 2564) reports
  `entered(pc) === true` and `useExit` lands the PC at (2204,1693) with the entrance at
  (2236,1693) face 6 → **deltaX −32**, exactly `Map.cpp:333–338`'s band for a 16-way
  `NW` orientation (`probeF`). `Map.resolveEntrance` (Map.js:1128–1160) also reproduces all five
  direction fallbacks of `Map.cpp:294–321`.
- **verified clean: `Map::GetLightLevel` (the r1351 truncation fix)** — five colour/tint pairs,
  including the negative-numerator wrap, agree with C++ truncation-toward-zero then unsigned
  conversion (`probeE`: rgb 10/10/10 over tint 200/200/200 → `4294967222` on both sides; rgb 0/0/0
  over 255/255/255 → `4294967196`). Source `Map.js:727–737` (cite `Map.cpp:3436–3445` is correct
  and the cite gate agrees: `npm run check:cites` → "no stale cites").
- **verified clean: `Map::UpdateFog`** — port `Map.js:1625–1650` is line-for-line the oracle
  (`Map.cpp:3086–3119`): cut-scene guard on the visible fill, `IE_EXPLORE`, `STATE_CANTSEE`,
  blind/`vis2<2` clamp, `exploreMapChunk(smp, vis2+circleSize, 1, false)`, the spawn-radius set and
  the two call sites `GlobalTimer.js:231,237` mirroring `GlobalTimer.cpp:158,169` plus
  `loadMap → updateFog` for `SPAWN_INI` (`Game.js:2000–2003` vs `Game.cpp:894–897`).
- **verified clean: entrance compass arithmetic and the 400-px party-exit law** —
  `resolveEntrance` bands vs `Map.cpp:331–338`; `Game.everyoneNearPoint` (`Game.js:393–416`) vs
  `Game.cpp:1282–1336` including `MAX_TRAVELING_DISTANCE = 400`
  (`Scriptable.js:53` vs `Scriptable.h:30`) and the `ENP` flag order.
- **verified clean: `CanSave` order and reasons** — `SaveGameIterator.js:99–180` reproduces
  `SaveGameIterator.cpp:453–547` check for check (cutscene 1 / store 1 / no-control −1 / dialog 2 /
  no-game −1 / combat 3 / no-map −1 / `GetNextTrap(iter,1)` 10 / `AF_NOSAVE` 4 / per-PC 5,6,7,9 /
  leader-neighbour `AF_DIALOG` 8), including the `DisableRest` `Parameter2` limb and the
  `GetNextTrap` × `getNextTrap(iter, flags)` argument shape (`Map.js:2894–2907`).
- **verified clean: W19-S2-02 (classic-BG GAM writer)** — fixed at r2204 and pinned:
  `wave19-s2-gam-bg-write.test.js` passes 3/3 (`mem:guard … --test`), `GAMImporter.js:387–401`
  accepts `GAMVersion.BG` in `PutGame`/`gamStoredFileSize`, `gamVersionOf("GAMEV1.0")` → BG,
  and the BG limb omits the familiar block and the saved-location table exactly as
  `GAMImporter.cpp:645–662`.
- **verified clean: door/trap interaction handlers reproduce the oracle** —
  `GameControl.handleDoor` (`:1261–1283`) vs `GameControl.cpp:2036–2065` including the
  `NIDSpecial9` toggle, `BashDoor`, `TryToCast` on the closest approach and the `SEX_ILLUSION`
  guard; `handleActiveRegion` (`:1157–1214`) vs `:2068–2100`; `tryToPick`/`tryToDisarm`
  (`:2749–2773`) vs `:1819–1850` (including "Trapped && TrapDetected → RemoveTraps").
  `InfoPoint.checkTravel` (`:149–167`) vs `InfoPoint.cpp:62–87`;
  `InfoPoint.entered` (`:223–252`) vs `InfoPoint.cpp:151–211`; `TriggerTrap`/`DetectTrap`/
  `TryBashLock`/`TryPickLock` in `Highlightable.js:167–300` vs `Highlightable.cpp:134–320`
  (BG2 = skill ≥ difficulty, difficulty 100 unpickable, `sk/2` truncation, RULES_3ED branches).
- **verified clean: `Map::Update`'s InfoPoint phase and trap marking** — `Map.js:1067–1102`
  vs `Map.cpp:586–642` (`SetInTrap(ipCount == index+1)`, the `ST_TRAVEL`-only deactivated
  exception, `DialogNoAreaMove`, the `EnterWav` play) with `clearTrap` (`Map.js:1232–1235`) vs
  `Map.cpp:3387–3398`.
- **verified clean: `WalkTo`'s same-cell stop and the in-flight guard** — `Movable.js:286–309`
  vs `Movable.cpp:783,838–843` (`SMPos == SearchmapPoint(Des)` → `ClearPath(true)` +
  `SetStance(HEAD_TURN)`), plus the `FindPathScheduled` rate limit.
- **verified clean: pathfinder constants** — `DEGREES_OF_FREEDOM`/`dxAdjacent` order,
  `COST_SCALE 256`, the 16-way `dxRand/dyRand` tables, `SEARCHMAP_TILE_DIAGONAL = 20`
  (`Region.js:24` vs `Region.h:90`), `CalculateRunAwayPoint`'s `lround`-away-from-zero probe and
  `tries > 16` bail, and the 15-second / 25-iteration timeout (`PathFinder.js:100–207` vs
  `PathFinder.cpp:35–60,137–164`).
- **verified clean: whole-party-travel autosave request** — `Map.js:1168` fires
  `autosaveTravel` for `CT_GO_CLOSER` when the destination is not `AF_NOSAVE`, supplied at
  `boot.js:7502`, and pinned with real data (`save-pipeline-real.test.js:300–310` asserts the
  travel save's GAM party area is the _departure_ area).

## Probes (all under `grb-tmp/review20/exploration/`, all run through `npm run mem:guard`)

| probe                                             | what it measures                                                                            | peak RSS    |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------- |
| `probeA-savepath-production.mjs`                  | BG2:EE boot twice: production config shape vs explicit `SavePath`; slot dir + warning       | 486 MiB     |
| `probeB-door-save-reload-ee.mjs`                  | BG2:EE: open/lock doors, fill a chest, explore, save, reboot, campaign-menu load, diff      | 623 MiB     |
| `probeC-gold-write.mjs`, `probeD-gold-writer.mjs` | who writes `game.partyGold` during a load (prototype-level trap) + the full state diff      | 456/620 MiB |
| `probeE-micro-laws.mjs`                           | `ACTION_DEFERRED` re-dispatch across ticks; `GetLightLevel` vs C++ truncation/wrap          | 4 MiB       |
| `probeF-travel-demo.mjs`                          | bg2-demo: `moveToNewArea`, a real travel region, entrance ±32 px                            | 657 MiB     |
| `probeG-modal-bindings.mjs`                       | real Actor: `actor.modal` vs `Modal`, `Get/SetModalState`, action-bar spell, `ClearActions` | 548 MiB     |

Method note (so the next round does not repeat it): an `Object.defineProperty(game, "partyGold", …)`
trap installed on `reload.game` **before** `Interface::LoadGame` runs reads a stale value after the
load (probeB first showed `4321 → 4451`, then `4321 → 4441`). The trustworthy instrument is a
prototype-level accessor (`Object.defineProperty(Game.prototype, "partyGold", …)`, probeD): with it
the round trip is exactly `4321 → 4321` and there is a single write, from
`importGame (GAMImporter.js:137)`. The 130-gp "delta" was instrument error, not a bug — do not file
it.

## Not verified / needs data

- **Overland travel through the real GUI.** `WorldMapControl.getDestinationArea` and
  `GUIMACommon.moveToNewArea` are verified statically (above), but I did not drive a WM map window
  with a real `WORLDMAP.WMP` link chain and watch the party arrive; the encounter roll needs a
  `randomEncounterArea`/`randomEncounterEntry` pair the store does not always set. `unverified`.
- **Trap firing end-to-end (a trap that damages a party).** The chain is read on both sides
  (`entered → triggerTrap → entered/traptriggered` triggers, `Map.update` → `info.update()` →
  script), but I did not stand a party on a trapped region of a real area and watch the region's
  script run a `Damage` on them — the AR0602 probe area's regions are mostly travel/trigger and my
  time box closed before I picked a trapped one. `unverified`.
- **Door bashing / lock picking against a real lock.** `tryBashLock`/`tryPickLock` are verified
  line-by-line and are unit-pinned (`batch63-highlightable.test.js`), but I did not roll a real
  BG2 thief against a real `LockDifficulty` (the probe PC has no thief levels). `unverified`.
- **Classic-BG (BG1/ToTSC) save round trip on real data.** The writer is verified through its pins
  and the oracle's layout, but `_blobs_` holds no BG1 install, so "load a ToTSC save and save it
  back" was not executed. `unverified`.
- **The Final-Save / chapter save (`SaveGame` action with `STRREF_SAVEGAME`)** —
  `ActionLinks.js:7255–7266` reproduces `Actions.cpp:6194–6212` including the
  `"{basename} - {str}"` folder name, but I did not execute it against a savegame.2da whose default
  row is set. `unverified`.
- **`Modal.Spell` latching to `"*"` on the round boundary.** Probe G proves the action bar leaves
  the spell empty and that `updateModalState` applied nothing in that harness, but my harness did
  not enter the `roundFraction === 0` limb (`getAdjustedTime` needs the timer seam), so the
  `"*"` latch itself is read from the code (`Actor.js:10596–10597`) rather than measured. The
  player-visible claim in R20-S5-01 rests on the measured empty spell, not on the latch.
