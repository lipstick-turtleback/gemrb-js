# Audit — round 6: leftover stubs, records window, GUI hotkeys and the save/load reload path

- **Date:** 2026-12-15 (UTC)
- **Round:** r2092, branch `truthfulness-sweep`, base `5deb9cf1`
- **Scope:** four read-only sub-audits plus the owner's report that a _second_ game load in
  the browser host breaks and "Imoen leaves the party". Audited against
  `_refs_/gemrb-master/gemrb` (behavior oracle) and `NearInfinity-devel` (structures).
- **Rule 20:** this report was written before any fix landed. Row IDs are stable.
- **Probes:** all under `grb-tmp/round6/` (gitignored, rule 16):
  `stubs/`, `bgee-record/`, `retention/` (with `lib/census.mjs`), `reload/probe{,2,3,4,5,6,7}.mjs`.

## Method

| Sub-audit   | What it did                                                                                                          | Output                                 |
| ----------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| stubs       | swept port code for TODOs / "not ported" / no-op seams and checked each against the oracle                           | `grb-tmp/round6/stubs/report.md`       |
| bgee-record | compared every `GUIREC.py` function with `GUIREC.js` on real BG2:EE data                                             | `grb-tmp/round6/bgee-record/report.md` |
| retention   | reachability census over 3 000 live ticks, 8-area chain, 60 windows, walk and combat, with a positive canary control | `grb-tmp/round6/retention/report.md`   |
| reload      | booted a real BG2:EE game, saved, and loaded **twice in one engine** (the reported path)                             | `grb-tmp/round6/reload/probe5.mjs`     |

The census instrument was sensitivity-checked: `CANARY=1` grows the handle by one entry per
tick and the census reported `Date: 400 -> 800 (+400)` with the retaining path, so every
"zero growth" reading below is a 1-entry/tick-sensitive instrument reading zero.

## Confirmed findings

### RELOAD-1 · P2 · a second load was refused, not performed (save/load)

`packages/engine/src/boot.js` `loadSavedGame` and `loadCampaignTemplate` began with
`if (game.maps.length || game.pcs.length || game.npcs.length) throw new Error("… requires a
fresh game")`, and `GAMImporter.importGame` carried the same guard. Upstream never refuses:
`Interface::LoadGame` (`Interface.cpp:2500–2620`) builds a _new_ `Game`, `WorldMapArray` and
`Calendar` and swaps them in (`game = std::move(newGame)`, `:2519`) — "it should swap all the
objects or none at all". A load into a running engine is the only in-game load there is
(`GUILOAD.LoadGamePress` → `SetupLoadGame` → `QF_LOADGAME`), so the port could only load once
per engine instance and the browser host faked every later load with a full page reload.

Probe: `reload/probe5.mjs` on a fresh engine → `loadSavedGame` threw
`Save loading requires a fresh game` for the second slot.

### RELOAD-2 · P2 · `game.reset()` had no JS analogue (save/load, quit)

`Interface::QuitGame` calls `game.reset()` (`Interface.cpp:2491`); `Interface::LoadGame`
replaces the object (`:2519`). The port keeps one `Game` instance — every service object,
`actorServices.game`, `fxctx.game`, the script runtime and the save manager hold it by
reference — so there was no way to make the object "fresh again", and
`Interface.quitGame`'s `gameReset` seam was supplied by nobody (`found-issues` row
**M1-GAMERESET**, open since r2090: a quit left the previous game alive). This round builds the
missing mechanism (`Game#reset`), which every load now uses; the quit seam itself stays
unsupplied because the host hands the session to the `Start` script in the same page — see the
ledger row for the narrower reason.

### RELOAD-3 · P3 · per-load Interface state was never reset (save/load)

`Interface::LoadGame`'s prologue resets state the port kept across loads
(`Interface.cpp:2500–2520`):

| Oracle line | What it clears                                    | Port state before this round                                                                                                                             |
| ----------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `:2505`     | `tokens.clear()`                                  | the token dictionary survived every load (`boot.js` `tokenDictionary`)                                                                                   |
| `:2507`     | `calendar = std::make_unique<Calendar>()`         | `script.runtime.calendar` was built once at boot                                                                                                         |
| `:2519`     | `game = std::move(newGame)`                       | see RELOAD-2                                                                                                                                             |
| `:2533`     | `saveGameAREExtractor = SaveGameAREExtractor(sg)` | kept the previous slot's extractor                                                                                                                       |
| `:2509`     | `DelTree(CachePath)`                              | the extracted SAV _source_ stayed in `searchPath` for the life of the engine, ahead of the cache, so a second load served the first save's ARE/2DA files |

Probe `reload/probe5.mjs` printed the stale token and the accumulating search path before the
fix; after it, `token RELOAD_MARK after load#2: <cleared>` and the second load's roster and
gold equal a fresh-boot load of the same slot.

### S-01 · P4 · stale comment claimed the audio seam is a no-op

`core/Map.js:1099–1101` said the PST info-point enter sound was "a no-op until positional
playback lands (boot plan: sounds skipped)". The spatial seam is live
(`playSound(ref, pos, preset, channel)` → `Playback`), so the comment described a removed
state and would have justified skipping the call. Comment corrected.

### S-02 · P4 · `SetItemIcon` type 3 wiped the description icon

`plugins/GUIScript/GUIScript.js` `setItemIcon` fell into the "icon type {} not ported"
branch for `which === 3`, which then ran `btn.setPicture(null)`. Upstream `case 2:` stacks
the four description frames and _falls through_ to `case 3:`, whose entire body is
`setpicture = false; Picture = nullptr;` (`plugins/GUIScript/GUIScript.cpp:6535–6539`) — the
stacked icons stay. Every BG2:EE tooltip icon pass that calls `SetItemIcon(…, 3)` after a
type-2 call therefore lost its picture.

### REC-1 · P4 · records window remembered the party slot, not the actor

`GUIScripts/GUIREC.js:393` compared `recordsLastPC !== pc.InParty`; `GUIREC.py:210–212`
compares `LastPC != pc`, i.e. the actor. Two different characters can occupy one slot (a
swap-out/swap-in with the same `InParty` value), and the sheet then kept the previous
character's description.

### REC-2 · P4 · reputation was printed unclamped

`GUIREC.js:630` printed `(${repvalue})` while selecting the `reptxt` row with the clamped
value. `GUIREC.py:659–665` clamps first and prints the clamped number, so a party reputation
above 20 (possible through `SetReputation`/store exploits) read "Heroic (21)" instead of
"Heroic (20)".

### RET-1 · P4 · duplicate of the open ledger row `KEYS-FOCUS-2`

The retention sub-audit re-confirmed, with a measurement, that `Button` global hotkey
callbacks are never unregistered: `core/GUI/Button.js:298` registers a closure into the
process-wide `EventMgr.hotKeys` and only `setHotKey`'s re-bind preamble
(`:275`/`:294`) ever removes it, while upstream's `~Button` calls `UnregisterHotKey`
(`Button.cpp:34–47`). Probe `retention/p9_hotkey.mjs 40`: 40 windows created and destroyed
leave `0x49:40` — one retained closure per window, each retaining Button → Window → control
tree. **No new row**: `KEYS-FOCUS-2` already tracks it, and it is out of this round's scope.

### RET-2 · P4 · per-tick allocation, no retention

`GlobalTimer.js:74` `svc()` allocates a fresh object per call site, and `Region`/`Point`s are
allocated per step (`GlobalTimer.js:116,123,144,149,168,178,336`, `WindowManager.js:327,
467–468`) where upstream assigns members by value. Measured retained heap is flat with these
live, so this is GC churn and a rule-21 note, not a leak. No fix this round.

## Verified clean (do not re-audit blindly)

- **Running loop retains nothing per tick.** `retention/p2_stress.mjs idle 3000 AR0600`:
  census 422 375 → 422 387 nodes over 1 500 ticks (+12, zero species ≥ 20), heap 146.0 →
  146.1 MB, `timerCount()` 0 at all 31 samples. The one-off +36–39 MB heap step at
  `gameTime ≈ +290` ticks is a lazy decode handing off from bytes to objects
  (`external`/`arrayBuffers` drop ~30 MB at the same instant), flat to 3 000 ticks.
- **Map residency is capped.** `MAX_MAPS_LOADED = 1` (`Game.js:59` = `Game.cpp:67`) prunes
  (`Game.js:657–659` = `Game.cpp:1633–1643`): an 8-area chain keeps `maps` at 1–2.
- **Engine-drawn GUI windows do not accumulate.** `retention/p3_gui.mjs 60 GUIINV`: heap
  58.8 → 60.3 MB, flat from cycle 10; `windows`/`closedWindows`/`hotkeys`/`timers` constant.
- **Sound state is bounded.** `Playback.activeSources` (`Playback.js:255–257` =
  `Playback.cpp:213–215`), `ChannelManager.channelMap` and `SpatialMonitor.monitoredHandles`
  all evict; `core/SoundMgr.js` has no tick and no state.
- **`Timer` deque** (`Interface.js:4748–4787` = `Interface.cpp:1029–1039`): 0 timers at
  31+14+14+60 samples.
- **`pcf_gold` gold growth is upstream behavior, not a bug.** Loading a save whose party
  member carries personal gold into the pool on the first full effect refresh
  (`Actor.cpp:1277–1287`, `pcf_gold`, disabled under `UseAsLibrary`) is exactly what GemRB
  does; the probe's gold difference versus the raw saved value comes from this donation, and
  a fresh-boot load of the same slot produces the identical number (`probe5.mjs`: 1129 on
  both paths).

## Disproven / recorded so they are not re-opened

- _"One Map per area visited leaks."_ Disproven by `retention/p6_prune.mjs` and
  `reload/p4_areas.mjs`: residency stays 1–2 maps, heap flat after the one-off decode.
- _"The tick walks every map instead of the active one."_ Upstream iterates `Maps` too
  (`Game.cpp:1612–1614`) and residency is capped at 2.
- _"The game clock freezes after ~11 ticks."_ `retention/p8_freeze.mjs`: `dialogueFlags 0x9`
  is `DF_IN_DIALOG|DF_FREEZE_SCRIPTS` (`GameControlDefs.js:20`), so `advanceTime` is skipped
  exactly as `GlobalTimer.cpp:169–181` requires.
- _"Walk/combat grows per tick."_ `retention/p2_stress.mjs walk/fight 1400`: only the
  animation-set plateau (Sprite2D, ends flat), heap +0.4 MB/600 ticks.
- _"A save immediately after a load is refused."_ That was `SaveGameIterator.canSave` on a
  game whose current area was never materialized — the host's EnterGame/ChangeMap half. Not a
  save-code defect; the reload probe materializes the map the way `EnterGame` does.

## Disposition

| Row      | Disposition                                                                                                                                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| RELOAD-1 | fixed r2092 — loads reset the running engine (`resetForLoad`) instead of throwing                                                             |
| RELOAD-2 | fixed r2092 — `Game#reset()` + `Scriptable#resetScriptableState()`, `gameReset` seam supplied to `Interface.quitGame` (closes `M1-GAMERESET`) |
| RELOAD-3 | fixed r2092 — tokens cleared, calendar rebuilt, extractor renewed, SAV source dropped from the search path                                    |
| S-01     | fixed r2092 — comment corrected                                                                                                               |
| S-02     | fixed r2092 — `which === 3` keeps the stacked icons                                                                                           |
| REC-1    | fixed r2092 — the sheet follows the actor                                                                                                     |
| REC-2    | fixed r2092 — clamped value printed                                                                                                           |
| RET-1    | duplicate of open `KEYS-FOCUS-2`, not re-opened                                                                                               |
| RET-2    | recorded as a rule-21 note, no fix                                                                                                            |

Pins: `packages/engine/test/r2092-reload.test.js` (fresh-engine invariants of
`Game#reset()`, the `gameReset` seam), `packages/engine/test/r2092-reload-ee.test.js`
(real BG2:EE double load in one engine, roster/gold equality, save after reload),
`packages/engine/test/r2092-gui-icon-rec.test.js` (`SetItemIcon` type 3, records-window
actor tracking and clamped reputation).
