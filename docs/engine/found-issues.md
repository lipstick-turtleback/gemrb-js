# Found issues — game-logic verification ledger

Every discrepancy found while verifying the ported game logic against the GemRB
oracle (`_blobs_/gemrb-master/gemrb/`) is recorded here in the same session, with a
UTC timestamp and a fix status. Fixed/disproven rows move to
[`found-issues-archive.md`](found-issues-archive.md). See AGENTS.md rule 18.

Status vocabulary: `open` (verified divergence, not yet fixed) · `disproven` ·
`fixed <round/commit>` (moved to the archive on fix). Wave 1 (combat/trading/
thieving/scripts/party, 2026-11-30 morning) is fully fixed — see the archive.

## 2026-12-12T22:10Z · engine service bags (r2333)

See the [bag audit](archive/audits/audit-engine-bags-2026-12-12.md). BAG-1 is fixed and [archived](found-issues-archive.md).
Verified clean (a 600-tick melee on demo data): the other 24 missing bag reads are overrides or
defaults that fall back to the ported law (class-level getters, dual-wield, reverse to-hit, the
Spell/Item destructured seams, `combatCounter`/`gameTime`, `Game.rand`), and `getResDataINI` is
supplied whenever a resdata INI loads.

## 2026-12-12T22:40Z · EE water and 32-bit grey (r2334)

See the [audit](archive/audits/audit-ee-water-grey-2026-12-12.md) and [mechanics/rendering.md](mechanics/rendering.md).
WATER-1 and GREY-1 are fixed as owner-approved deviations (rule 25) and
[archived](found-issues-archive.md). Verified unchanged: classic 8-bit water cells keep
GemRB's DrawOverlay order, open-water cells (no secondary) draw the same way in GemRB and
in NearInfinity, and actors still grey only in a real Time Stop.

## 2026-12-12T21:25Z · on-screen text and GameControl facade (r2332)

See round 3 of the [pause audit](archive/audits/audit-pause-2026-12-12.md#round-3--the-on-screen-pause-text-r2332) and the
[facade audit](archive/audits/audit-gamecontrol-facade-2026-12-12.md). PAU-6 and GCF-1…4 are fixed and
[archived](found-issues-archive.md). Verified clean: no other GameControl method called through the
actor, map, game, script or journal bags is missing from the boot facade; MapControl reaches the real
control through `getGameControl`.

## 2026-12-12T19:20Z · pause audit round 2 (r2331)

See [round 2 of the audit](archive/audits/audit-pause-2026-12-12.md#round-2--transitions-gui-scripts-autopause-wall-clock-timers-r2331).
PAU-5 is fixed and [archived](found-issues-archive.md). Verified clean: the dialog refusal
in SetPause, EndDialog clearing the pause, cutscene mode leaving it alone, the top-window
save and restore, every GUI-script GamePause call (store, text screen, death window, map,
load screen), GamePause modes, the AUTOPAUSE enum and all 14 callers, overhead text on
GameTime, and the wall-clock projectile, walk-sound and talk timers.

## 2026-12-12T18:40Z · pause and unpause (r2330)

See the [audit](archive/audits/audit-pause-2026-12-12.md). PAU-1…4 are fixed and
[archived](found-issues-archive.md). Verified clean: SetPause, TogglePause and Autopause,
GameLoop/IsFreezed/GSUpdate and GlobalTimer::Freeze, EE grey on pause, particles, weather,
the AlwaysCenter, last-actor arrow, ONSCREEN_TEXT, trap-click, circle, footstep and
party-overflow gates, the dialog pause bits, TextScreen and PauseGame, cutscene event
blocking, pausing on minimise, and the wall-clock RGB pulse and VVC delay.

## 2026-12-12T15:10Z · host input paths and legacy drivers (r2324)

See the [audit](archive/audits/audit-host-input-drivers-2026-12-12.md). HIN-1…3 are fixed and HIN-4 is
disproven (the Claude browser pane dropped the first `mousedown`; a replayed first click works);
all are [archived](found-issues-archive.md).

## 2026-12-12T13:30Z · platform portability — one answer on every host (r2323)

See the [audit](archive/audits/audit-platform-portability-2026-12-12.md). UNI-1…7 are fixed and
[archived](found-issues-archive.md). Verified clean: every filesystem host agrees on doubled
and trailing slashes, the root, empty directories, missing paths, paths through a file,
actual-case listings, EOF and out-of-range reads and missing-path mtimes; directory mtime
(Node real, others null) is accepted by the contract; the pathfinder worker slots, the
`TimeService`, `blob-sync.js` and `block-cache.js` need no change.

## 2026-12-12T12:10Z · SDL proxy round 2 — subsystems, controllers, one SDL per page (r2321)

See the [round-2 audit](archive/audits/audit-sdl-proxy-round2-2026-12-12.md). SWA-13…20 are fixed and
[archived](found-issues-archive.md). Kept as is (verified): `SDL_PrivateGameControllerAxis/Button`
have no dedupe of their own (the pad pump dedupes, as `HandleJoystickAxis/Button` do), and the
guide-button release delay only applies to HIDAPI drivers, never Emscripten's.

## 2026-12-12T10:30Z · SDL proxy browser-side senders and web adapters (r2320)

See the [audit](archive/audits/audit-sdl-web-adapters-2026-12-12.md). SWA-1…SWA-8 are fixed and
[archived](found-issues-archive.md). Verified clean:

- `SDL_event_union.js`: every member offset and width against SDL 2.30 `SDL_events.h` (SWA-11);
- `sdl-gamepad.js`: `EMSCRIPTEN_JoystickUpdate` timestamp gate, digital buttons, axis truncation,
  trigger button→axis binding, bounded device map (SWA-10);
- touch senders and multigesture against `SDL_touch.c`/`SDL_gesture.c` 2.30 (SWA-12).

SWA-13 and SWA-14 were closed in r2321 with the round-2 findings SWA-15…19; see the
[round-2 audit](archive/audits/audit-sdl-proxy-round2-2026-12-12.md) and the [archive](found-issues-archive.md).

## 2026-12-12T03:10Z · IWD:EE start menu and chargen walk (r2301)

See the [audit](archive/audits/audit-iwdee-chargen-2026-12-12.md). IWE-6 (chargen portraits, r2301) and IWE-9
(hidden Shaman class button, r2302) are fixed and [archived](found-issues-archive.md). IWE-5 is disproven (archived).

| id    | severity | subsystem | port location               | oracle cite                                          | finding                                                                                                                                                                                                                                                       | status                |
| ----- | -------- | --------- | --------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| IWE-7 | P2       | party UI  | `data/unhardcoded/iwdee.js` | `GUIPortraitCommon.py:276–279`, `Button.cpp:603–608` | IWD:EE ships only `L` (420×660) and `M` (169×266) portraits, no `S`. `SmallPortrait` = row + `S` names a missing BMP, so the party bar shows the empty portrait. `M` would downscale to fit, but the oracle has no IWD:EE profile to say which suffix to use. | open (owner decision) |

## 2026-12-12T01:30Z · combat pass (r2300)

See the [mechanics sanity audit](archive/audits/audit-mechanics-sanity-2026-12-11.md) §7. Verified clean:

- kill XP sharing (`Actor.cpp:5585–5610`);
- 15 duels on retail BG2:EE: every kill shares exactly its `XPVALUE`; weapon immunity,
  troll regeneration and Intelligence-drain death behave as in the original;
- attacks per round across 125 class/level/proficiency cases (`WSPATCK`,
  `GETS_PROF_APR`);
- `InitRound`/`PerformAttack` timing;
- a 40-area fight soak with 0 throws.

There are no engine findings. The soak harness itself had three defects (headless melee
never fired its attack projectile, a per-area HP grace period, a wrong APR bound); all are
fixed in `scripts/`.

## 2026-12-11T22:40Z · thieving, trading, scripting, save/load, map objects (r2299)

See the [mechanics sanity audit](archive/audits/audit-mechanics-sanity-2026-12-11.md) §6. Verified clean:

- thief skill bonuses (SKILLRAC + SKILLDEX, 63 thieves);
- the logic of TryPickLock, TryDisarm, PickPockets and TryToHide;
- the GetRealPrice chain;
- every upstream trigger, action and object name, which is bound;
- a save → reboot → load round trip of game, area, actor, door, container and party
  state over two areas;
- pause/resume.

MECH-2 (lockpick and disarm XP) and MECH-3 (container message seams) are fixed and
[archived](found-issues-archive.md).

## 2026-12-11T20:50Z · gameplay mechanics sanity (r2298)

See the [mechanics sanity audit](archive/audits/audit-mechanics-sanity-2026-12-11.md). Verified
clean against the BG2:EE tables, for all 21 classes at six levels: THAC0, saves
(including `CLSKILLS.SAVEBONUS`), lore, HP after the delayed `checkHP` clamp, and
priest, druid, paladin and ranger slots. Live invariants on 47 BG2:EE areas
(integer stats, position, HP ≤ max, APR) have no breach. The BG:EE and IWD:EE
spell, item, store and dialog soaks are clean, apart from the unmounted SoD DLC
(BGE-1). MECH-1 (bard wizard slots read by row index) is fixed and
[archived](found-issues-archive.md).

## 2026-12-11T19:02Z · BG2:EE batch 7 and content soaks (r2297)

See the [area soak audit](archive/audits/audit-area-soak-2026-12-11.md), batch 7. Verified clean:
1648 spells, 2867 items, 172 stores and 4735 creatures run without a throw; the
new log lines SOAK-36…41 are data-true or upstream-identical. SOAK-34 (Mislead
class script `ai` flag inverted) is fixed and [archived](found-issues-archive.md).

## 2026-12-11T16:55Z · viewport input (r2296)

See the [viewport input audit](archive/audits/audit-viewport-input-2026-12-11.md).
Verified clean: drag distance is truncated before testing the 10-pixel radius.
VIN-1 and VIN-2 are fixed and [archived](found-issues-archive.md).

## 2026-12-11T16:18Z · async save-load flags (r2293)

See the [async save-load flag audit](archive/audits/audit-async-load-flags-2026-12-11.md).
Verified clean: synchronous load and enter share one flag pass, and script
change follows entry. ALF-1 and ALF-2 are fixed and [archived](found-issues-archive.md).

ALF-3 and ALF-4 are fixed in r2294 and [archived](found-issues-archive.md).

## 2026-12-11T16:34Z · failed browser save entry (r2294)

ALF-5 is fixed in r2295 and [archived](found-issues-archive.md). The browser
showed the missing-slot error and then entered a new campaign from Hero.

## 2026-12-11T16:08Z · pointer tracking (r2292)

See the [pointer tracking audit](archive/audits/audit-pointer-tracking-2026-12-11.md).
Verified clean: screen targeting falls back to the game window, modal targeting
is exclusive, and controller buttons hit-test at the shared cursor position.
PTR-1 and PTR-2 are fixed and [archived](found-issues-archive.md).

## 2026-12-11T15:55Z · random-area soak (r2284)

See the [area soak audit](archive/audits/audit-area-soak-2026-12-11.md). 40 random BG2:EE areas, one process each: all load, tick and path. Verified clean (upstream-identical or data shape, now in `known-issues.md`): `Could not load spell '*'` (`Actor.cpp:9648`), `SPWI212 not known or memorized` (`Scriptable.cpp:1270`), `MSA2a4` (`CharAnimations.cpp:2600`), `MX1602.MUS` (`MUSImporter.cpp:76`), `ActionOverride failed: dadrow4` (`GameScript.cpp:2264`). SOAK-1, SOAK-10 and SOAK-13 are fixed (archive); no open rows remain from this audit. Batch 2 (r2285, with combat) adds `WeaponEffectiveVs` (`Triggers.cpp:4740`), WBM area animations (`AreaAnimation.h:73`) and `TAV6.MUS` as upstream-identical or data shape.

## 2026-12-11T14:30Z · boot order audit (r2281 review)

See the [boot order audit](archive/audits/audit-boot-order-2026-12-11.md) and [mechanics/boot-order.md](mechanics/boot-order.md). Verified clean: r2281's Init arming and `Start.js` against `bg2/Start.py:11–165`. BO-1…BO-4 are fixed in r2282 and [archived](found-issues-archive.md).

| id   | severity | subsystem | port location             | oracle cite                                                      | finding                                                                                                                                                                                                                                                                                              | status |
| ---- | -------- | --------- | ------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| BO-7 | P3       | engine    | `boot.js` `loadSavedGame` | `Interface.cpp:2510–2520` (`LoadGame` replaces the running game) | A load into a session that already has a game rejects ("Save loading requires a fresh game"). The browser host restarts its session to load, so only the engine-only fallback (quick-load without a host hook) reaches it; the rejection is now logged and the queued `QF_ENTERGAME` dropped (BO-6). | open   |

## 2026-12-11T10:15Z · start entry and folder re-open audit

See the [start entry audit](archive/audits/audit-start-entry-2026-12-11.md). Opening a BG:EE / IWD:EE folder
used to quickstart into its start area with a host-built fighter because the pre-game GUI phase
was gated on the BG2 family, and `bootEngine` left `Interface::Init`'s `SetNextScript("Start")`
to the host. Both are fixed in r2281 (`boot-entry.test.js`, `r2281-start-entry.test.js`) and
[archived](found-issues-archive.md). Verified clean in the same pass: `HandleFlags`'
`QF_CHANGESCRIPT` consumption, `~Interface`'s teardown stores, and the BG2:EE/BG:EE start
windows (`gui-start.test.js`).

## 2026-12-11T11:35Z · IWD:EE random treasure audit

See the [IWD:EE random treasure audit](archive/audits/audit-iwdee-random-treasure-2026-12-11.md). Verified clean: the 2DA row parse and `Explode` against `2DAImporter.cpp:56–73` and `String.h:121–160`. IRT-1 and IRT-2 are fixed in r2279 and [archived](found-issues-archive.md).

## 2026-12-11T11:40Z · EE item slots and debug party AI

See the [EE item-slot and party AI audit](archive/audits/audit-ee-itemtype-party-ai-2026-12-11.md). EIT-1 and EIT-2 are fixed in r2280 and [archived](found-issues-archive.md).

## 2026-12-11T11:05Z · reputation, happiness and BAM frame-table audit

See the [reputation and BAM frame-table audit](archive/audits/audit-reputation-bam-flt-2026-12-11.md). Verified clean: `SetReputation`, `GetHappiness` and a BG:EE AR3300 boot. BFT-1 is fixed in r2278 and [archived](found-issues-archive.md).

## 2026-12-11T10:45Z · death, kill XP and morale audit

See the [death and morale audit](archive/audits/audit-death-morale-2026-12-11.md). Verified clean: `ShareXP`/`GetXPFromCR`/`AddExperience`/`ProcessKillXP`, `Die`, `CheckOnDeath`, `Resurrect`, `Heal`, `pcf_morale` and morale recovery, `SendDiedTrigger`, `Panic`, `Turn`, `EveryoneDead`, and five depth-flagged FX/Actor bodies (false positives). DMA-1 and DMA-2 are fixed in r2277 and [archived](found-issues-archive.md).

## 2026-12-11T10:25Z · BG:EE profile and area boot audit

See the [BG:EE boot audit](archive/audits/audit-bgee-boot-2026-12-11.md). Verified clean: the r2276 `bgee` profile (upstream's own tables), the BG:EE CHU UI, and boots of AR2600, AR0700, AR4800, AR2301, AR1900 and AR0602. DORN.CRE's empty item slot is upstream-identical and listed in `known-issues.md`.

| id    | severity | subsystem | port location                    | oracle cite                                           | finding                                                                                                                                                                | status |
| ----- | -------- | --------- | -------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| BGE-1 | P3       | resources | `core/Resources/game-sources.js` | `unhardcoded/bgee/strings.2da`; no DLC mount upstream | 28 of 172 `strings.2da` strrefs exceed the base TLK (34,000 entries). They live in SoD's `dlc/sod-dlc.zip` (`mod.key` + TLK), which neither GemRB nor the port mounts. | open   |

## 2026-12-11T09:55Z · IWD:EE UI and area boot audit

See the [IWD:EE UI and area audit](archive/audits/audit-iwdee-ui-areas-2026-12-11.md). Verified clean: CHU scrollbar import and `ScrollBar::Init` widening, the `View::Draw` clip, and boots of eight IWD:EE areas (AR1016, AR2102, AR6001, AR1105, AR3600, AR9105, AR1001, AR5302). IWE-1 is fixed and IWE-3 disproven in r2275 (both [archived](found-issues-archive.md)).

| id    | severity | subsystem | port location         | oracle cite                 | finding                                                                                                 | status |
| ----- | -------- | --------- | --------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------- | ------ |
| IWE-4 | P3       | CHU art   | `plugins/CHUImporter` | `CHUImporter.cpp` GetButton | IWD:EE lacks `GUILSOP`, giving 64 gallery diagnostics. The data is absent and the log matches upstream. | open   |

## 2026-12-11T09:58Z · r2274 — defense and touch attack modifiers

DTM-1–3 are fixed and [archived](found-issues-archive.md). Verified clean: touch attack failure, protection, bypass and comparison rules, and the zero-amount creature bonus.

## 2026-12-11T07:25Z · r2273 — weapon to-hit and armor penalties

WTH-1–4 are fixed and [archived](found-issues-archive.md). Verified clean: armor and shield lookup ownership, proficiency order, and the ranged-target bonus hand index.

## 2026-12-11T07:18Z · r2272 — stealth roll arithmetic

STH-1–3 are fixed and [archived](found-issues-archive.md). Verified clean: classic fumble, Shadowdancer eligibility, and the IWD2 movement gate for hearing.

## 2026-12-11T07:11Z · r2271 — thieving skill inputs

THS-1–3 are fixed and [archived](found-issues-archive.md). Verified clean: lockpicking and disarming tie handling and the native classic and IWD2 pickpocket comparisons.

## 2026-12-11T07:03Z · r2270 — spell check arithmetic

SCA-1–3 are fixed and [archived](found-issues-archive.md). Verified clean: Spellcraft detective eligibility, strict success threshold, and the Armored Arcana subtraction.

## 2026-12-11T06:56Z · r2269 — casting concentration and spell learning

CSC-1–3 are fixed and [archived](found-issues-archive.md). Verified clean: Driven and enemy-nearby gates, Combat Casting bonus, and equality at the DC.

## 2026-12-11T06:48Z · r2268 — physical damage reduction

PDR-1–3 are fixed and [archived](found-issues-archive.md). Verified clean: enchantment thresholds and missile opcode selection.

## 2026-12-11T06:43Z · r2267 — backstab and sneak-attack damage

BSD-1–2 are fixed and [archived](found-issues-archive.md). Verified clean: enchantment precedes immunity, and sneak damage bypasses the critical multiplier.

## 2026-12-10T21:46Z · r2266 — critical rolls and concealment

CRI-1–3 are fixed and [archived](found-issues-archive.md). Verified clean:
the target concealment mask, Blind Fight reroll, IWD2 critical immunity,
and Eye of the Sword charge order. See the [critical roll audit](archive/audits/audit-critical-rolls-2026-12-10.md).

## 2026-12-10T21:38Z · r2265 — attack rounds and initiative

APR-1–2 are fixed and [archived](found-issues-archive.md). Verified clean:
half-attack alternation, strict round expiration, and separate clocks
for initiative and subsequent swings. See the [attack round audit](archive/audits/audit-attack-rounds-2026-12-10.md).

## 2026-12-10T21:31Z · r2264 — weapon quick slots and off-hand checks

WRC-1–2 are fixed and [archived](found-issues-archive.md). Verified clean:
launcher selection, fist fallback, off-hand classification, and fist and
magic-slot exclusions. See the [weapon lookup audit](archive/audits/audit-weapon-lookup-2026-12-10.md).

## 2026-12-10T21:24Z · r2263 — actor item activation

AUI-1–2 are fixed and [archived](found-issues-archive.md). Verified clean:
charge and aura ordering, daily depletion, and the launcher setup order.
See the [actor item activation audit](archive/audits/audit-actor-item-activation-2026-12-10.md).

## 2026-12-10T21:16Z · r2262 — scripted item use

ITU-1–2 are fixed and [archived](found-issues-archive.md). Verified clean:
slot and header selection, visibility feedback, corpse and inactive-target
gates, range movement, and aura waits. See the [scripted item-use audit](archive/audits/audit-scripted-item-use-2026-12-10.md).

## 2026-12-10T21:09Z · r2261 — spell disruption and action lookup

DSR-1–2 are fixed and [archived](found-issues-archive.md). Verified clean:
interruption flag feedback, corpse-target exceptions, and the draw order
in EE concentration rules. See the [spell disruption and action lookup audit](archive/audits/audit-spell-disruption-and-action-lookup-2026-12-10.md).

## 2026-12-10T21:01Z · r2260 — casting time

CSM-1 is fixed and [archived](found-issues-archive.md). Verified clean:
actors clamp before duration conversion, non-actors retain the
header time, and instant casts return zero. See the [casting-time audit](archive/audits/audit-casting-time-2026-12-10.md).

## 2026-12-10T16:07Z · r2259 — scripted casting lifecycle

CST-1–3 are fixed and [archived](found-issues-archive.md). Verified clean:
non-actor header selection, trap origin selection, and the actor-target
finish's fixed-projectile test. See the [scripted casting audit](archive/audits/audit-scripted-casting-2026-12-10.md).

## 2026-12-10T15:57Z · r2258 — direct and point spell dispatch

DSP-1–3 are fixed and [archived](found-issues-archive.md). Verified clean:
level header selection, direct target coordinates, point projectile origin
and destination, and caster ID and level on launch. See the [spell dispatch audit](archive/audits/audit-spell-dispatch-2026-12-10.md).

## 2026-12-10T15:45Z · r2257 — delayed and periodic spell effects

DUR-1–3 are fixed and [archived](found-issues-archive.md). Verified clean:
PST onset and secondary duration, delayed effects waiting without a tombstone,
the final handler pass at expiry, and EFF V2 persistence. See the [delayed spell effects audit](archive/audits/audit-delayed-spell-effects-2026-12-10.md).

## 2026-12-10T15:32Z · r2256 — dispel and effect removal

REM-1–3 are fixed and [archived](found-issues-archive.md). Verified clean:
magic weapon processing order, self-skip, the dispellable filter, and
both roll endpoints. See the [effect removal audit](archive/audits/audit-effect-removal-2026-12-10.md).

## 2026-12-10T15:16Z · r2255 — spell deflection, reflection and Spell Trap

DEF-1–3 and CDG-5 are fixed and [archived](found-issues-archive.md). Verified clean:
whole-block gate order, the Resource comparison for decrementing
reflection, and caster redirection. See the [spell defense audit](archive/audits/audit-spell-defenses-2026-12-10.md).

## 2026-12-10T08:42Z · r2254 — effect resistance and saving throws

SV-1–3 are fixed and [archived](found-issues-archive.md). Verified clean:
probability bounds, immunity order, selective and equipped magic resistance,
the sequencer exception, and the first-success save loop.
See the [saving throw audit](archive/audits/audit-effect-saves-2026-12-10.md).

## 2026-12-10T08:32Z · r2253 — poison and disease timing

DOT-1–3 are fixed and [archived](found-issues-archive.md). Verified clean:
Eye of Venom and cure handling, duplicate counting and order, and damage
dispatch through actor poison resistance. See the [timing audit](archive/audits/audit-poison-disease-2026-12-10.md).

## 2026-12-10T08:21Z · r2252 — Constitution and effect regeneration

REG-1–3 are fixed and [archived](found-issues-archive.md). Verified clean:
first-application and newly created actor guards, the repeated-tick latch,
and the full-hour heal for a live regeneration effect.
See the [regeneration audit](archive/audits/audit-regeneration-2026-12-10.md).

## 2026-12-10T08:11Z · r2251 — fatigue and elapsed time

FAT-1–3 are fixed and [archived](found-issues-archive.md). Verified clean:
hour-change event order, the heal-only return after regeneration, and
the scripted tileset change that suppresses the transition movie.
See the [fatigue and elapsed time audit](archive/audits/audit-fatigue-time-2026-12-10.md).

## 2026-12-10T07:18Z · r2250 — world-map travel dispatch

WMP-7/8 and CDG-4 are fixed and [archived](found-issues-archive.md). Verified clean:
autosave and roster order, the default entrance, and time/feedback ordering.
See the [dispatch audit](archive/audits/audit-worldmap-dispatch-2026-12-10.md).

## 2026-12-09T22:13Z · r2249 — world-map route and arrival

WMP-4–6 are fixed and [archived](found-issues-archive.md). Verified clean:
source-first encounter roll order, the last-link fallback, and removal of
the temporary encounter entry and links. See the [arrival audit](archive/audits/audit-worldmap-arrival-2026-12-10.md).

## 2026-12-09T22:04Z · r2248 — world-map travel lookup

WMP-1–3 are fixed and [archived](found-issues-archive.md). Verified clean:
exact name precedence, reverse-order flexible matching, the const distance
lookup, and the nearest-entry sweep's 1,000 boundary. See the
[world-map travel audit](archive/audits/audit-worldmap-travel-2026-12-10.md).

## 2026-12-09T21:54Z · r2247 — travel identifier matching

TRV-1/2 are fixed and [archived](found-issues-archive.md). Verified clean:
the travel veto and roster selection branches, the exit latch snapshot before
transfer, and the trigger's pending-travel refusal. See the
[travel identifier audit](archive/audits/audit-travel-identifiers-2026-12-09.md).

## 2026-12-09T21:45Z · r2246 — scripted approach and escape

ESC-1/2 are fixed and [archived](found-issues-archive.md). Verified clean:
nearest travel-region selection, the offscreen escape fallback, the queued
follow-up action and the `MNT.NoRelease` return. See the
[approach audit](archive/audits/audit-scripted-approach-2026-12-09.md).

## 2026-12-09T21:27Z · r2245 — movement collision traces

MV-1 and MV-2 are fixed and [archived](found-issues-archive.md). Verified clean against
`Movable.cpp:421–527`: final-leg collision clamping, out-of-range backoff
versus in-range abandon, bump fall-through and the four-pixel wall release.

The [classic demo gate review](archive/audits/audit-classic-demo-gate-2026-12-09.md) found two
outdated test expectations and a worker RSS failure. CDG-1–3 are fixed and
[archived](found-issues-archive.md).

## 2026-12-09T10:10Z · r2233 — CHU window logic review, pass 5: nothing left open

Pass 5 of [`audit-chu-windows-logic-2026-12-08.md`](archive/audits/audit-chu-windows-logic-2026-12-08.md) read MenuWindow, GUICommonWindows, LevelUp, DualClass, CharGenCommon and GUIPortraitCommon line by line. CHU-46 to CHU-54 and the PST row CHU-41 are fixed and archived (CHU-52 to CHU-54 from a sweep of the PST scripts); no CHU row is open.

Verified clean in this round: **CharGenCommon; DualClass's window flow; GUICommonWindows apart from CHU-47; MenuWindow apart from CHU-46; GUIPortraitCommon apart from CHU-50; LevelUp apart from CHU-48**.

## 2026-12-09T09:58Z · r2232 — CHU window logic review, pass 4

Pass 4 of [`audit-chu-windows-logic-2026-12-08.md`](archive/audits/audit-chu-windows-logic-2026-12-08.md) walked iwd2/Enemy, iwd2/Abilities, iwd2/CharOverview and Container line by line and swept six more scripts. CHU-33 to CHU-40 and CHU-42 to CHU-45 are fixed and archived. The PST row stays open:

Its one open row, CHU-41, was fixed in r2233 and moved to the archive.

Verified clean in this round: **iwd2/Abilities; Container (apart from CHU-45); LevelUp's Done hotkeys**.

## 2026-12-09T07:18Z · r2230 — CHU window logic review, pass 3: all fixed

Pass 3 of [`audit-chu-windows-logic-2026-12-08.md`](archive/audits/audit-chu-windows-logic-2026-12-08.md) walked eleven more scripts (Start, StartOpt, DemoEnd, LoadScreen, GUISONGS, GUIMOVIE, GUIWORLD, LUHLASelection, Console, TextScreen, BG2 GUILOAD). CHU-28 to CHU-31 were fixed in r2230 and CHU-32 in r2231; all five rows are in the archive.

Verified clean in this round: **LoadScreen, GUISONGS, GUIMOVIE, GUIWORLD (r1102 deviation), Console, TextScreen; LUHLASelection behaviour (structure merged); BG2 GUILOAD steps (async pending/restore added)**.

## 2026-12-09T09:10Z · r2228 — 13 of MV-1's 17 pathfinder traces land, and the channel is pinned as gated

`MV-1` recorded that `MoveTag(who)` — upstream's `[t=<ticks>] <script name>` prefix — was ported with only
two of `Movable.cpp`'s nineteen `LogDebugPathfinder` sites (r1783, `:342–350`). Thirteen more are now in, each
transcribed from the oracle's own format string:

| oracle | port site                  | what it says                                                                     |
| ------ | -------------------------- | -------------------------------------------------------------------------------- |
| `:265` | `Movable.bumpAway`         | bumped away `from -> to` by whom, aside vs fallback, landing flags               |
| `:301` | `Movable.bumpBack`         | BUMP-BACK ABANDON after N tries, dest/dist/cutoff, old-spot flags                |
| `:370` | `Movable.doStep`           | already on node (step i/n), advancing                                            |
| `:404` | `Movable.doStep`           | ZERO-DELTA ABANDON with remaining/fraction/walkScale/stepTime                    |
| `:483` | `Movable.doStep`           | bumping X away from Y, my step i/n                                               |
| `:609` | `#trimStaleLeadingSteps`   | dropping N stale leading nodes, first/now, my pos, requested source              |
| `:694` | `Movable.scheduleFindPath` | filed request id/type/from/to/minDist/flags/canRepath                            |
| `:701` | `Movable.onPathCalculated` | request came back with N nodes, first/last, my pos, source/dest                  |
| `:796` | `Movable.walkTo`           | skipped, request N still in flight                                               |
| `:816` | `Movable.walkTo`           | reporting an earlier search failure, filing nothing                              |
| `:829` | `Movable.walkTo`           | refusing dest, minDist, path abandoned last step (+ upstream's plain DEBUG line) |
| `:839` | `Movable.walkTo`           | SAME-CELL STOP, already on dest cell                                             |
| `:952` | `Movable.clearPath`        | dropping movement (state, nodes left, request id, at, heading for)               |

Two things this round had to get right, not just transcribe:

1. **The gate.** `LogDebugPathfinder` is not a plain DEBUG line — it only speaks when
   `InDebugMode(DebugMode::PATHFINDER)` (`PathFinder.h:33–39`). The pin asserts both directions: the exact
   lines appear with the bit set, and **nothing** appears with it clear (`r2228-movable-pathfinder-traces`).
   An ungated trace would have been the round's own bug.
2. **`WalkTo`'s two refusals were merged.** The port read `if (pathAbandoned || SMPos == Des)` with a local
   `abandoned` flag; upstream has two separate blocks (`:824–831`, `:834–841`) with different traces and
   different tails (only the abandoned one logs the short name). Split to match — the visible behaviour is
   unchanged (the old `if (!abandoned) SetStance(HEAD_TURN)` was exactly the same-cell path).

Also fixed while pinning: `r1612-movable-bumpaway`'s fake area carried `getBlockedInRadius` but not
`getBlocked`, i.e. the fake had exactly the methods the production code happened to call — the `R20-TEST-03`
family. It now answers both reads (and the fake bumper has the `getScriptName` the trace prints).

The final four sites were fixed in r2245. See the [collision review](archive/audits/audit-movement-collision-2026-12-09.md).

## 2026-12-09T08:05Z · r2227 — kitted characters level up identically through both `Setup*` families

`r2217-levelup-facade-parity` only ever built **unkitted** actors (2 FIGHTER, 7 FIGHTER_MAGE, 9 FIGHTER_THIEF
plus one fighter→mage dual), so `R20-TEST-04`'s kit arm — the one that actually broke once (r1648: a kit
rolled its base class's die because the EE `kitlist.2DA CLASS` branch of `LUCommon.py:389–404` was missing) —
was unpinned. Measured on retail BG2:EE for a fighter 5→6 at 32 000 XP:

| kit              | `kitlist` row | facade gains | pages gain | agree |
| ---------------- | ------------- | ------------ | ---------- | ----- |
| BERSERKER        | 1 (CLASS 2)   | 10           | 10         | yes   |
| DWARVEN_DEFENDER | 34 (CLASS 2)  | **12**       | 12         | yes   |
| KENSAI           | 3 (CLASS 2)   | 10           | 10         | yes   |

The two implementations resolve the kit's class differently on purpose — `core/CharGen.js setupHP` compares
`getKitRow().classId` with the class row's `CLASSID` column, `GUIScripts/LUCommon.js setupHP` compares
`kitlist.CLASS` with the `IE_CLASS` the level loop carries — and the measurement says those two number spaces
answer the same for every kit that ships on the disc's fighter tree. HP, the five saves, THAC0 and lore agree
in all three cases, and the Dwarven Defender's 12 is the r1648 arm being taken (a regression to the d10 base
die now fails `r2227-kit-parity.test.js`).

No new row: nothing diverged. Verified clean in this round: **kit-HP/saves/THAC0/lore parity, facade vs pages,
BERSERKER · DWARVEN_DEFENDER · KENSAI on BG2:EE**.

## 2026-12-09T07:20Z · r2226 — R20-TEST-04's engine half was stale in every part (R20-TEST-04 rewritten)

The row had been whittled by r2215–r2223 without ever being re-read as a whole, and this round
re-checked each of its three claims against the files. **All three engine-side claims are wrong:**

1. _\"no single test spans chooser → `CharGenEnd` → `QF_ENTERGAME`\"_ — **disproven.** The file is one
   `test()` per edition (`test/gui-chargen-dispatch.test.js:48`, `skip` unless `GRB_TEST_EE=1`/`GRB_TEST_DATA=1`),
   and that one body starts at the New Game entry (`setNextScript("CharGen")`, the same call `Start2.py:124–131`
   NewSingle makes, line 132), clicks every chooser window (GUICG 0 → 1 → 11 → …), then hands off to
   `CharGenEnd` and asserts `getQuitFlag() & QuitFlags.ENTERGAME` (line 414) before the export-only branch's
   `ExportFile` (line 425). The span existed; nobody had grepped `ENTERGAME`. The header now says so, so the
   next reader finds it instead of re-filing the row.
2. _\"the tests pin the core copy and the GUI runs the GUIScripts copy, which already differ in the dual-class
   class list\"_ — **disproven.** HP is single-home since r2215 (`hpTableGain` owns the range, CON minimum roll,
   dice and divisor for both `core/CharGen.js setupHP` and `GUIScripts/LUCommon.js setupHP`), and the remaining
   laws are pinned **against each other** on retail BG2:EE: `r2217-levelup-facade-parity.test.js` compares HP,
   the five saves, THAC0 and lore facade-vs-pages for a single class, two multiclasses, the XP-split case where
   only one class advances, **and a fighter→mage dual** (`read(facade)` vs `read(page)`, all three XP points).
   The dual's _class list_ is therefore measured, not assumed: the facade's `actorClasses` and the pages'
   `isDualClassedDetailed` arm produce the same stat write.
3. _\"`runCharGenScreen` has no test\"_ — **true, and it is the only part left.** The function lives in
   `apps/game/chargen-screen.js` (canvas `getBoundingClientRect`, `requestAnimationFrame`, `window` listeners),
   i.e. the host/e2e class that rule 8 keeps out of the per-commit gate. The row is now the host-only gap it
   always actually was, and its engine scope is recorded as verified.

No new row: nothing diverged. What this round fixed is a **ledger** defect — a P3 row whose written evidence
had expired in three places and would have sent a future round chasing a span that already exists.

## 2026-12-09T06:30Z · r2225 — the last two open documentation rows close (DOC-4, DOC-10)

**DOC-4** was the report's own stale status: the P0 detail ended `Remaining: VVC rotated/sequenced subset
details (vvc-full, P3) and frame-timing polish` although `vvc-full` left the queue at r1514 and both bodies
were re-read and pinned then (`r1868-scriptedanimation-bodies.test.js`, `r1870-scriptedanimation-vvc.test.js`).
The sentence now reads _"Remaining: none identified in the VVC/phase law (vvc-full closed r1514, pinned by
r1868/r1870)"_ in `port-manifest.json`, and the regenerated report carries it.

**DOC-10** described the `check-bare-cites` ratchet at 44 suspects; r2224 took the last 21 to zero with
`CEILING = 0` pinned, so the row's premise is now enforced by the gate rather than tolerated.

Both rows moved to [the archive](found-issues-archive.md#2026-12-09--r2225--the-last-two-open-documentation-rows-close-doc-4-doc-10).
With `R20-TEST-03`/`R20-TEST-04` already recorded as families, the open ledger is now **7 rows**, none of
them P2.

## 2026-12-09T05:50Z · r2224 — all 21 bare-cite suspects were wrong cites; the ceiling is now zero (R22-CITE-01, fixed)

`check-bare-cites` sat at 21 suspects under a ceiling of 29: 4 cites into a line the named file does not
have (`past EOF`) and 17 that landed on a blank oracle line. Each was re-derived against the oracle and
every one was a real error — two named the wrong file (`Movable`'s `:2693` is `Map.cpp`, `Tooltip`'s
`:1979` is `Interface.cpp`), six in `OGGReader` were a single off-by-eighteen family, six in
`IniSpawn.js`'s header were the port's **own** JS line numbers read as oracle spans, and the rest were
off by one to four lines.

The ceiling is **0** now (`CEILING`, pinned by `check-bare-cites.test.js`: it must be lowered as families
are fixed, never raised), so the next suspect fails the gate instead of joining a backlog.

Row moved to [the archive](found-issues-archive.md#2026-12-09--r2224--every-bare-cite-suspect-was-a-wrong-cite-and-the-ceiling-is-zero-r22-cite-01).

## 2026-12-09T05:05Z · r2223 — verified clean: the facade's level-up is a state machine, not a formula

`levelUpActor` is the whole facade chain — `prepareLevelUpActor` (LevelUp.py:148–182) plus its `commit`
half (LevelUp.py:471–491: the level stat, the CLAB entries, the proficiency points, the base-class
reactivation). Its _numbers_ are pinned (r2217, r2221); this round pinned its **state machine** on retail
BG2:EE, which is where an idempotence bug would live:

| step                   | result                                                         |
| ---------------------- | -------------------------------------------------------------- |
| fighter 5 at 32 000 xp | `canLevelUp` true                                              |
| one `levelUpActor`     | level 6, max HP +10 (the fighter die), THAC0 improved, lore +1 |
| a second call, same XP | `not-enough-xp`, and level/HP/XP **unchanged**                 |
| xp raised to 64 000    | level 7                                                        |

Pinned by `r2223-levelup-e2e.test.js`. A `commit` that failed to write the level stat would let a caller
re-grant the same level forever; the repeat-call assertion is the guard against that.

No new row; nothing diverged.

## 2026-12-09T04:30Z · r2222 — verified clean: the two spell-slot laws, and the specialist asymmetry

`getNewSpells` (`GUIScripts/LevelUp.js`, LevelUp.py:603–665) is what the level-up page _shows_;
`setupSpellSlots` (`core/CharGen.js`, LevelUp.py:565–591) is what the facade _writes_. They read the same
MXSPL tables by different addressing — the page by row/column **labels**, the core by **indices** — so a
drift is one number away. Measured on retail BG2:EE:

| shape                      | page delta | facade granted |
| -------------------------- | ---------- | -------------- |
| mage 9→10                  | +2 wizard  | +2             |
| cleric 7→8                 | +2 priest  | +2             |
| conjurer 9→10 (specialist) | +2 wizard  | +2             |

All three agree; the pin is `r2222-spell-slot-laws.test.js`. The specialist row is the interesting one:

- `GetNewSpells` adds **+1 to every non-zero level** for a specialist (`:632–645`), on the new _and_ the
  old level — so it cancels in the delta it displays, and `SaveNewSpells` commits the +1.
- The slot-commit block at `LevelUp.py:565–591`, which `setupSpellSlots` ports, writes the **plain table
  value** with no specialist term.

That asymmetry is upstream's, not the port's: our two copies mirror their two upstream counterparts. It
is recorded here so a later round changes it deliberately (by porting whichever side upstream moves),
not by "fixing" one copy to match the other.

Two fixture constants that cost a probe iteration, worth knowing: `IE_SPELL_TYPE_PRIEST = 0` and
`IE_SPELL_TYPE_WIZARD = 1` (Spellbook.js:44–45) — a probe that reads type 2 sees a cleric gain nothing —
and a kit is found by its `ROWNAME` column (`kitList.findTableValue("ROWNAME", "CONJURER")`), not by the
row label.

No new row; nothing diverged.

## 2026-12-09T03:45Z · r2221 — verified clean: the dual-class branch of the level-up laws

The one `SetupHP` branch the r2217 pin did not cover was the **dual class**, and it is the branch with
the most code: a hold (`Levels[0] <= Levels[1]`, LUCommon.py:355–358), the new class's own die, and
the `IsDualSwap` level-diff reorder. Probed on retail BG2:EE with a fighter→mage dual
(`IE_CLASS 7` = FIGHTER_MAGE, `MC_WAS` bits 0x0008 for FIGHTER, levels 5/3) at three XP totals, page
path against the facade:

| xp     | mage reaches    | HP held?                              | result    |
| ------ | --------------- | ------------------------------------- | --------- |
| 20 000 | 5 (= old level) | yes, both paths leave max HP at 20    | **agree** |
| 40 000 | 6               | no, both take the mage die from there | **agree** |
| 90 000 | 8               | no                                    | **agree** |

Saves, THAC0, lore and HP are identical in all three. The pin is the second test in
`r2217-levelup-facade-parity.test.js`; it also asserts the hold itself (max HP unchanged while the new
class has not passed the old), so removing the hold fails the suite.

Two measured facts worth keeping, both of which cost a probe iteration:

- **`IE_CLASS` ids are 1-based over `clastext` CLASSID**, not `classes.2da` row indices: 7 =
  FIGHTER_MAGE, 10 = FIGHTER_MAGE_THIEF. A fixture built with class 10 is a _three_-class row and
  `canLevelUp` answers `unsupported-class`.
- A dual's `Level` array is **new class first** (`LevelUp.py:139–142`), which is why the hold reads
  `Levels[0] <= Levels[1]`; and the HP/lore call needs the _gained_ level count as the diff, not `1`.

No new row; nothing diverged.

## 2026-12-09T03:00Z · r2220 — verified clean: every authored CHU window still builds and answers after r2215–r2219

The four rounds before this one changed the level-up laws (`LUCommon.js`), the actor factory
(`boot.js`) and two gates; the CHU pack is the one surface that exercises all authored windows against
the real retail data. Both permanent audits re-run clean on this tree:

- **`npm run chu:gallery`** — **476 / 476** windows rendered (35 packs), per-window PNGs plus the
  per-pack contact sheets; peak tree RSS 2.40 GiB under the 4 GB ceiling. No engine errors.
- **`npm run chu:interact`** — **35 packs, 476 windows, 0 windows errored, 4 449 controls,
  0 controls missing, 208 carrying an action at bare-import time, 0 exceptions**; peak 1.98 GiB. The
  unconsumed `MouseUp` share is upstream law (`WindowManager.cpp:409–417`), unchanged from the r2208
  baseline.
- `npm test` **8 664 passed / 0 failed / 211 skipped** on the same tree (the r2219 round's totals).

The two log lines the sweeps print are the accepted ones in
[`known-issues.md`](known-issues.md): `WORLD` window 5's four missing `ACTFIGHT` BAMs (retained
buttons) and `ScrollView`'s missing default scrollbar template.

Nothing to fix; no new row. Recorded so a later round need not re-run the sweeps to know this tree is
sound.

## 2026-12-09T02:10Z · r2219 — the ledger gets an instrument for its own rule (R21-LED-01, fixed)

Rule 18 says a fixed row moves to the archive in the round that fixes it. Nothing checked, so 22
unbackticked `fixed` rows had accumulated in fourteen all-fixed sections and 136 backticked ones
remained in this file — which is why the summary line read `136 fixed` next to `9 open`.

- The 22 rows' sections moved **verbatim** to [the archive](found-issues-archive.md#2026-12-09--r2219--the-last-fixed-rows-leave-the-open-ledger-rule-18) (headings demoted to `###`); `S-2`, the
  one such row in a section that still has an open `MV-1`, left a pointer behind.
- The 136 legacy rows became a **ratchet**: `check-found-issues.mjs` exports `FIXED_CEILING = 136` and
  refuses a 137th, printing `136 fixed / 136 allowed`. Archiving 136 rows in one commit would be an
  unreviewable diff; the ceiling forbids new strays and later rounds lower it as they drain.

Pin: `scripts/check-found-issues.test.js` — 136 rows are clean, 137 are a problem that names the
ceiling. This file now carries **9 open rows and no fixed ones of its own**.

## 2026-12-09T01:05Z · r2218 — the Setup* family's ten silent refusals now say why (R21-LOG-01, fixed)

Reading every branch of the four `Setup*` laws to pin them turned up ten bare `return;` refusals: a
missing save/THAC0/lore table, a class-level array shorter than the class count, levels and level diffs
that disagree, and the dual-class HP hold. Upstream is silent there by design; the port copied the
silence, so a level-up that did nothing left no line in the dev console (rule 12). Each now logs the
reason and the numbers, marked as a port addition, with behaviour unchanged.

Pin: `r2218-setup-refusals-logged.test.js` — 4 tests on fakes (so the default suite runs it): the log
line exists **and** the actor was not written.

Row moved to [the archive](found-issues-archive.md#2026-12-09--r2218--the-setup-familys-ten-silent-refusals-now-say-why-r21-log-01).

## 2026-12-09T00:10Z · r2217 — verified clean: the level-up facade writes what the page functions write

`R20-TEST-04` also asks for coverage of the level-up chain. Its numeric half is now pinned end to end
on retail BG2:EE: `prepareLevelUpActor` (LevelUp.py:148–182) versus the authored
`GUIScripts/LUCommon.js` calls with explicit levels/diffs — **HP, the five saves, THAC0 and lore all
agree** for a single class, two multiclasses, and the case where the evenly split XP advances only one
of the two classes (`r2217-levelup-facade-parity.test.js`).

No new row: nothing diverged. Two probe mistakes are recorded so they are not repeated:

- `canLevelUp` answers `{name, level, newLevel}` — the pages take **newLevel** and `newLevel - level`.
  Feeding `level` made the page path apply the old levels and "diverged" by an off-by-one that does
  not exist.
- A multiclass XP figure is the _total_: the engine splits it, so a 5→6 fighter/thief needs 40 000
  (20 000 each), not 20 000. At 40 000 only the thief advances — which is the interesting case and is
  the one the pin keeps.

Still open in `R20-TEST-04`: `runCharGenScreen` has no test, and no single test spans chooser →
`CharGenEnd` → `QF_ENTERGAME`.

## 2026-12-08T23:20Z · r2216 — a "level 5" multiclass member was 5/1 (R21-MC-01, fixed)

Measuring `R20-TEST-04`'s remaining half (saves/THAC0/lore exist twice) needed a multiclass actor, and
the probe found the fixture wrong before it found the laws: `createPartyMember` set only `IE_LEVEL`, so
a "level 5" fighter/thief was **5/1** and every per-class law read a character nobody could roll. The
factory now writes each class's level stat from `classTables.levelStats` (CharGen.js:520–543) — the
table `_SetupLevels` itself reads.

With that fixed, the three laws **agree** on five class shapes in both engine shapes:
`r2216-setup-laws-agree.test.js` (saves/THAC0/lore, chargen and level-up; the pin also fails on the
5/1 fixture). Also measured: **`IE_CLASS` is 1-based** on BG2:EE — the r2214 HP pin's comments had
ids 8/9 as mage/fighter-mage; they are FIGHTER_CLERIC/FIGHTER_THIEF, corrected there.

Row moved to [the archive](found-issues-archive.md#2026-12-08--r2216--a-level-5-multiclass-member-was-51-and-the-other-three-setup-laws-agree).

## 2026-12-08T22:35Z · r2215 — the HP arithmetic exists once, and IWD2's divisor was halving HP

`R21-HP-01` is closed by making the **arithmetic** one function (`core/CharGen.js hpTableGain`,
LUCommon.py:408–452) that both `core/CharGen.js setupHP` and `GUIScripts/LUCommon.js setupHP` call with
their own resolved class rows. The resolution stays split because it has to: it needs
`GUICommon.isMultiClassed`/`isDualClassedDetailed`/`getAllClasses`, which `core/` may not import
(rule 14). Merging the two exposed **`R21-HP-02`**: IWD2 divides HP by **1**, not by the class count
(`LUCommon.py:390–394`), and the `core/` copy divided unconditionally — an IWD2 two-class character
gained half the HP the pages grant (10 vs 20 on the fixture, before/after). The `tables: null` throw
the r2214 row recorded is also gone: the class id falls back to `classes.2da`'s `CLASSID` column.

Verified in this round, one line each:

- `r2214-hp-laws-agree.test.js` (retail BG2:EE, `GRB_TEST_EE=1`): single, multi, a real
  **DWARVEN_DEFENDER** kit (the kit changes the die — HPBARB, not HPFIGHTER) and the **seeded roll
  branch** now agree between the two callers.
- `r2215-hp-law-single-arithmetic.test.js`: 9 pins — max-HP branch, table-end clamp and a
  non-advancing range (rule 21), minimum-1 HP, divisor N vs 1, divisor 0 reported and treated as 1,
  missing `hpclass`/hp table logged not thrown, the CON floor over three levels, and the `tables: null`
  kit arm.
- Both rows' verbatim text moved to [the archive](found-issues-archive.md#2026-12-08--r2215--one-arithmetic-for-setuphp-and-iwd2s-divisor-r21-hp-01-r21-hp-02).

## 2026-12-08T20:01Z · r2209 — save-state breadth: verified clean, no new open rows

Round 2209 widened `save-writing`'s round-trip matrix (`audit` follow-up, see `decisions.md` r2209).
Nine pieces of state now ride save → reboot → load exactly on the retail BG2:EE disc:
party gold (read immediately after the load), XP, hit points, the character name, an area local, the
whole backpack resref by resref, the known-spell book, the journal count and the party formation —
`r2209-save-state-matrix.test.js`.

Two probe results that looked like defects were checked against the oracle and are **not**:

- **Party gold growing after a load** — `pcf_gold`'s one-time donation of `BaseStats[IE_GOLD]` on a
  map's first refresh (Actor.cpp:1277–1287). The harness adds the actor with `addActor`, so the
  donation never ran before the save; a real session zeroes the stat first. `disproven`, not a bug.
- **`addKnownSpell` returning false for a parsed `Spell`** — the binding takes a `CREKnownSpell`
  (Spellbook.cpp:503–550); the API is faithful, the probe was wrong.

Two static sweeps of the r2208 bug class (a script reading a member nothing supplies) came back
clean: **38** service-bag members that the bare facade does not carry are all host/`core/GUI` seams
(`GameControl`, `WindowManager`, `MapControl`), none a GUIScript; and of **66** `keymap.2da` rows the
three resolving to nothing in every game are GemRB's own dead rows (`GUICommon.ResolveKey` is an
empty function upstream, `GUICommonWindows.HardPausePressed` and `GUISPL.ToggleSpellBookWindow` do
not exist upstream at all). Pathfinding is a real port (`core/PathFinder.js` + scheduler/worker), not
a straight-line stand-in.

One record fix, `R20-CO-05` in the archive: `port-manifest.json`'s fallback `meta.round` (2177)
is refreshed and gated.

## 2026-12-08T20:34Z · r2214 — the HP law exists twice, and its divergence was dice, not law

Chasing `R20-TEST-04`'s "the four `Setup*` stat laws exist twice and already differ", the one part
that can be checked mechanically is HP: `GUIScripts/LUCommon.js setupHP` (authored chargen/level-up)
and `core/CharGen.js setupHP` (what `core/LevelUp.js` — the host facade's `eng.levelUp` — calls).
Probed on the retail disc:

- **The claimed divergence is not there (on the max-HP branch).** With `Difficulty Level` < 3 both
  take upstream's `rolls × sides + bonus` branch; fighter 5, mage 9 and fighter/mage 5 answer
  **50 / 49 / 28** from _both_ laws, identical. An earlier probe that reported 26 vs 23, 21 vs 30 and
  14 vs 17 had left difficulty at its default and was measuring dice.
- **The duplication is still rule-11 debt**, and two risks remain by construction rather than by
  measurement: `core/CharGen.js`'s copy is a documented "single-class focus" subset (its own header
  says the multi/dual-class limbs are simplified), and it **throws** when a caller omits its `tables`
  argument (`Cannot read properties of null (reading 'id2ClassName')`) where the GUI law takes
  `svc`. The roll branch cannot be compared value-for-value at all, because both draw dice.

| Id                                                                                                                                                                                    | Severity | Port location | Oracle | Finding | Status |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------- | ------ | ------- | ------ |
| _R21-HP-01 is fixed in r2215 — the row moved verbatim to [the archive](found-issues-archive.md#2026-12-08--r2215--one-arithmetic-for-setuphp-and-iwd2s-divisor-r21-hp-01-r21-hp-02)._ |

## 2026-12-08T21:40Z · review round 20 — what the behavioural pass left open: the record understates the engine (R20-TEST-03/-04 only; DOC-01 closed r2211, DOC-02…-06 in r2212–r2213, TEST-01/-02/-05 in r2210)

Round 20 (`audit-review-2026-12-08.md`) ran the gates, every permanent soak against a retail BG2:EE
install, the real host in a browser, and seven slice audits. Its fixed rows are in
[the archive](found-issues-archive.md#2026-12-08--r2208--review-round-20-four-seams-a-player-could-feel-and-the-records-own-numbers).
What stays open is **documentation and pins**, not behaviour: the pages that describe the port are
written against a tree that no longer exists, and several tests pin a shape rather than the law.

| Id          | Severity | Port location                           | Oracle                              | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status                                                               |
| ----------- | -------- | --------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| R20-TEST-03 | P3       | `test/gui-item-description.test.js:136` | — (pin shape)                       | The item-description pin handed the production function a mock whose `getAbilityBonus` had the 3-arg shape the caller wished for, so it was green over `R20-MAGIC-01`. Corrected in r2208 along with the other fakes; recorded so the family (a fake that invents the shape the code expects) stays visible.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | open as a family; the instance is fixed                              |
| R20-TEST-04 | P3       | `apps/game/chargen-screen.js` (host)    | `GUICG.py`, `Interface.cpp:852–884` | **Engine half disproven (r2226); the host half is the whole row.** One `test()` per edition in `test/gui-chargen-dispatch.test.js` spans the chain the row said was unpinned — `setNextScript("CharGen")` (line 132) → every GUICG chooser window → `CharGenEnd` → `getQuitFlag() & QuitFlags.ENTERGAME` (line 414) → the export-only branch → `ExportFile` (line 425) — and `r2217-levelup-facade-parity.test.js` compares HP, the five saves, THAC0 and lore facade-vs-pages on retail BG2:EE for a single class, two multiclasses, the XP-split case and **a fighter→mage dual**, so the "the two `Setup*` families differ in the dual-class class list" caveat is measured and dead (HP is single-home since r2215, `hpTableGain`). What is left is host-only: `runCharGenScreen` (canvas, `requestAnimationFrame`, `window` listeners) has no test and, per rule 8, is the e2e class kept out of the per-commit gate. | open — host-only, e2e-class (rule 8); engine scope verified in r2226 |

### Verified clean in this round (one line each, so a later round need not re-audit)

- **Combat**: THAC0 composition, AC composition (plate → deflection −9, shield → −1, DEX cap), APR/`InitRound` incl. haste doubling and the true-zero exemption, `BAB2APR` truncation, STR/crit damage, five saves + Luck at the boundary, resistances (100/150/−50 %, signed CRE bytes, `DAMAGE_MAGIC` → stat 73), death/REALLYDIED/chunking/resurrect — probes p7–p30, 53 tests green.
- **Magic**: the wave-19 `SpecialSpell.AreaTarget` fix holds at both click-to-cast gates on real `splspec.2da` (32 on `SPWI207`, 1 on `SPWI110`); casting window (9-tick countdown, delivery, depletion, damage disruption); memorisation ceiling; **354** opcodes bound on BG2:EE with 0 without a handler and all 42 `ctx` seams supplied before the snapshot.
- **Inventory/commerce**: real SHOP05 price chain (derived 125 = quoted 125; 5 000 → 4 875 buy, 20 gp → 4 895 resale), `Store.js` line-for-line vs `Store.cpp:50–347`, 47 containers, stack caps, class gating, ranged equip (`Equipped = −24`), identify's absolute-total charge, steal's `skill <= difficulty`, the W19-S4-07 deposit seam.
- **Progression**: Imoen10 dialogue tree (19 752; options 19 753/19 754/19 756; 11 transitions; JoinParty; `DF_IN_DIALOG` cleared; 2 journal entries), `J` → real `GUIJRNL:2`, a player note via `GUIJRNL:9`, XP share 1 001 → 333×3 and the 8 000 000 cap, a real Imoen level-up (dual-detected from her own `MC_FLAGS 0x400040`), paladin fall + reputation round trip.
- **Exploration/persistence**: door + container + area locals + explored bitmap + journal + XP + gold survive save → reboot → campaign-menu-load (Door01 65, Door02 66, chest 7, gold 4 321), travel region AR0602 → AR0601 with the −32 px entrance band, light-level truncation 5/5 vs C++.
- **UI**: gallery 476/476 records, 0 engine errors; interact 4 449/4 449 controls, 0 exceptions (the 2 910 unconsumed `MouseUp` are upstream law, `WindowManager.cpp:409–417`); `chu:live` panels for HUD, inventory, records, journal, mage, priest, map, options + sub-pages, store, item description, kit, dual-class, level-up (98 controls, 26 bound), load/save, dialogue.
- **Text**: `StringSize`/`StringSizeWidth` vs a literal oracle transcription on the real BG2:EE `NORMAL` metrics (10 strings × 10 widths × 8 caps, 0 mismatches); `TextSpan::LayoutForPointInRegion` 6 texts × 4 widths exact; GUIJRNL 3 lines × 13 px; message-log AutoScroll `offset.y = −460 = −(520−60)`.
- **GUIScript facade (post-fix probe, `grb-tmp/probe-svc-bindings.mjs`)**: the five bindings the round switched to all resolve on the real `guiScriptSvc()` and change state — `GetAbilityBonus(IE_INT,1,18)` = **9**, `(IE_INT,2,18)` = **18** off `intmod`, `SetModalState(pc,4)` → `Modal { State: 4, Spell: 'TURN' }`, `ClearActions` → 0, `RestParty(18,1,0)` → the game's refusal dict. No seam is a silent no-op.

## 2026-12-08T16:18Z · wave 19 — six auditors, 42 rows: a seam filled after its consumer copied it, and a constant masked with its neighbour's bit (W19-S1-01 … W19-S6-07, CO-1 … CO-2)

Six independent auditors re-verified the whole engine against the oracle at `56df0800` (r2202, clean
tree), executing wave 18's §9 ranked blind-spot list plus a fresh census. Consolidated record:
[`audit-parity-wave19-2026-12-08.md`](archive/audits/audit-parity-wave19-2026-12-08.md); per-slice evidence under
[`audit-parity-wave19-2026-12-08/`](audit-parity-wave19-2026-12-08). Tallies: **0 P0 · 0 P1 · 14 P2 ·
28 P3** over the 42 rows below (40 slice rows + `CO-1`/`CO-2`); `W19-S4-01` is the same finding as
`W19-S1-01`, found independently by a second slice, so the distinct P2 count is 13.
Machinery measured complete again: 0 missing `.cpp` modules, 7 loader headers folded, 47/48 plugin dirs,
1 079/1 080 vendored tables byte-identical (the one skip is documented), link tables 426/629/139/14 with
0 name and 0 flag mismatches, opcode rows 375/113/25. Verification only: no engine or test source changed,
and `npm test` was green on the tree that carries every row (**8 459 passed / 0 failed / 211 skipped**).

**Headline: `W19-S1-01` — wave 18's own fix `W18-S1-01` is inert.** `boot.js:5134` builds the FX opcode
plugin from a **snapshot** of `fxctx` (`plugins/FXOpcodes/handlers.js:5837–5875`), and the 25-name fill-in
loop that r2201 extended runs at `boot.js:5149–5190` — after it. Four names the handlers read never arrive
(`getGameControl`, `getEffect`, `setDictionaryValue`, `useAsLibrary`), so opcode `0x133 Reveal:Tracks`
still never calls `SetTracker`. Both P2 slices found it independently; the r2201 pin asserted the source
object, not the captured copy.

**All 46 rows are closed** and moved verbatim to [found-issues-archive.md](found-issues-archive.md)
in three rounds: r2204 (43 rows — three fixer subagents plus the coordinator), r2205 (`W19-S4-06`,
`W19-S4-07`) and r2206 (`CO-3`, the range-cite gate: the backlog was mostly the instrument's
model, and `check-oracle-cites` now holds the strict rule with both ceilings at 0). Every row was
re-derived from the oracle and carries a pin that fails when the patch is reverted. The audit
above is kept as written — it is the record of what the tree looked like at `56df0800`; per-row
dispositions and pins are in the three archive sections.

No rows are open in this section.

## 2026-12-08T20:55Z · wave 18 — six auditors, 34 rows: the bags are complete except for the one name each consumer reads (W18-S1-01 … W18-S6-09)

Six independent auditors re-verified the whole engine against the oracle at `c2a0dbe5` (r2199, clean
tree), executing wave 17's §6 blind-spot list plus a fresh census. Consolidated record:
[`audit-parity-wave18-2026-12-08.md`](archive/audits/audit-parity-wave18-2026-12-08.md); per-slice evidence under
[`audit-parity-wave18-2026-12-08/`](audit-parity-wave18-2026-12-08). Tallies: **0 P0 · 0 P1 · 9 P2 ·
25 P3** — `PARITY` 10 · `STALE` 11 · `DEAD` 5 · `SILENT-FAILURE` 3 · `GAP` 2 ·
`DEVIATION-UNDOCUMENTED` 2 · `BUG` 1. Verification only: no engine, test or docs source changed, and
`npm test` was green on the tree that carries every row (8 280 passed / 0 failed / 211 skipped).
**All 34 rows are closed** — the five P2s in the r2201 archive section (and its P3 `W18-S5-02`), the remaining 29 in the r2202 one (`found-issues-archive.md`).

## 2026-12-08T19:40Z · wave 17 — six auditors, 36 rows: the machinery is complete, the wiring and the record are not (W17-S1-01 … W17-S6-10)

Six independent auditors re-verified the whole engine against the oracle at `44c07ab9` + the
`AddAction` WIP (committed mid-wave as `6e79864a`). Consolidated record:
[`audit-parity-wave17-2026-12-08.md`](archive/audits/audit-parity-wave17-2026-12-08.md); per-slice evidence under
[`audit-parity-wave17-2026-12-08/`](audit-parity-wave17-2026-12-08). Tallies: **0 P0 · 0 P1 · 7 P2 ·
29 P3** — `PARITY` 9 · `STALE` 9 · `DEAD` 7 · `DEVIATION-UNDOCUMENTED` 4 · `GAP` 2 · `SILENT-FAILURE` 2
· `BUG` 2 · `HOST-LEAK` 1 · `LOOP-OOM` 1. Verification only: no engine or test source changed.

**Closed: all 52 wave-17 rows.** Every row was re-verified against the oracle and either fixed
(a pinned test per fix) or disproven with the reason; the dispositions, newest first, are in
[`found-issues-archive.md`](found-issues-archive.md). Nothing from this wave is still open.

## 2026-12-08T15:40Z · r2163 — a bare `:NNNN` cite is half a citation, and one family was off by up to fourteen lines (DOC-9, DOC-10)

| DOC-9 | P2 | `packages/engine/src/GUIScripts/iwd2/Abilities.js` (76 spans) | `GUIScripts/iwd2/Abilities.py:28–69`, `:74–91`, `:97–160`, `:162–187`, `:189–195`, `:197–225` | **The one file DOC-8 sampled was not an isolated case.** DOC-8 corrected nine bare spans in `InterfaceConfig.js`; this round walked the same shape across the tree and found **6 726 bare spans in 505 engine files** that no guard resolves, then re-read `iwd2/Abilities.js` span by span against the oracle. All 76 were wrong, and not by a constant: the `calcLimits` block cited **+4** (the `GameGetSelectedPCSingle` line at `:32` is 28), `rollPress` **+2…+3**, `openAbilitiesWindow` **0 then −1…−4**, `rightPress` **−13**, `leftPress` **+1**, and four function headers quoted spans that end fourteen lines late (`RightPress (149–189)` for the body at `162–187`, `OpenAbilitiesWindow (98–145)` for `97–160`). A remembered snapshot, drifted in both directions — an arithmetic guess would have missed half of it, so every span was matched to the oracle **by content** before it was rewritten. The file now reports clean. | `fixed r2163` |
| DOC-11 | P2 | `packages/engine/src/GUIScripts/iwd2/Enemy.js` (74 spans) | `GUIScripts/iwd2/Enemy.py:15–23`, `:22–23`, `:25–45`, `:50–122`, `:124–131`, `:133–138`, `:140–145`, `:147–166`; `GUIScripts/GUIDefines.py:218` | **The second family, and the case the instrument cannot see.** All 74 bare spans in `iwd2/Enemy.js` were off, in the other direction from `Abilities.js`: `DisplayRaces` cited **+2** (its `GetVar("TopIndex")` at `:30` is 28), the whole of `OpenEnemyWindow` **−3** (`CharGen = chargen` at `:58` is 55), the scrollbar trio **−1…−4**, the globals were quoted as `:19–26` for `15–23`, "nine racial-enemy slots" pointed at the `def DisplayRaces` header (`:25–26`) instead of `22–23`, "the last one never generated" at `:111` instead of `129`, and three function headers started late (`GenerateHateLists (125–133)` for `124–131`, `RacePress (135–141)` for `133–138`, `NextPress (150–166)` for `147–166`). One span named the wrong **file**: `MODAL_SHADOW_GRAY (GUIDefines.py)` was cited `:120` and lives at `218` — line 120 is not blank, so the guard passes it and only a reader catches it, which is why the audit report states the gate's limit. Both `iwd2/` families are clean; the ratchet drops to 126. | `fixed r2164` |
| DOC-12 | P2 | `packages/engine/src/plugins/SDLAudio/SDLAudio.js` (87 spans) | `plugins/SDLAudio/SDLAudio.cpp:23–34`, `:36–67`, `:69–200`, `:202–314`, `:316–429`; `plugins/SDLAudio/SDLAudio.h:19–33`, `35–69`, `71–92`, `94–101`, `103–129`; `core/Audio/AudioBackend.h:85–87` | **A drift that switches direction at the class boundary.** In `SDLSoundSourceHandle::Enqueue`/`Feed` every span cited one line **early** (`Mix_VolumeChunk` at `:108` was `:107`, `ChannelManager::Request` at `:114` was `:113`, `SDL_ConvertAudio` at `:238` was `:239`), while the `SDLAudioBackend` block cited one line **late** (`audioRate` at `:326` was `:328`, `Housekeeping` at `:348` was `:350`, `Mix_QuickLoad_RAW` at `:395` was `:396`) — 87 spans in all, including the four class-layout ranges in the header (`19–33`, `35–69`, `71–92`, `94–101`, `103–129` for the cited `17–31`, `33–70`, `72–94`, `96–104`, `106–131`) and two doc notes (`SDL_Delay(5)` ring-space note, the `resumeBlocked` loop-condition note). Re-read against both oracle files; the plugin now reports clean and its nine named spans still resolve. | `fixed r2165` |
| DOC-13 | P2 | `packages/engine/src/plugins/MVEPlayer/MVEPlayer.js` (32 spans) | `plugins/MVEPlayer/MVEPlayer.cpp:158–174`, `:205–234`, `:298–344`; `plugins/MVEPlayer/MVEPlayer.h:30–44` | **A movie plugin whose palette half cited another function's numbers.** The `InitializeVideo` parser cited **+4** (`movieFormat` `:154` for `158`, `backBufSize` `:159` for `163`, `max_block_offset` `:171` for `174`), `ProcessChunk` cited **−2** (`ProcessSegment` `:228` for `226`, `return lastResult` `:236` for `234`), and `UpdateVideoMode`/`UpdatePalette` were off by a whole function (`readExact(6)` `:322–325` for `298–301`; `UpdatePalette` header `333–344` for `309–344`; the colour shifts `:359`–`:362` for `335–338`). Checked the opposite direction too: the member-init block at the top cites `MVEPlayer.h:30–44` and is correct — the guard's header-union attribution could have led a reader to “fix” it into the constructor, so the audit report records that check. | `fixed r2166` |
| DOC-14 | P2 | `core/Audio/AudioBackend.js` (39), `core/Audio/Ambient.js` (29), `core/Audio/PlaybackConfig.js` (11), `core/Audio/SpatialMonitor.js` (3) | `core/Audio/AudioBackend.h:16–95`; `core/Audio/Ambient.h:16–60` + `Ambient.cpp:13–40`; `core/Audio/PlaybackConfig.h:16–47`; `core/Map.cpp:3080`, `:3113`; `core/GUI/GameControl.cpp:1791` | **The audio core, and the first file that was half right.** `AudioBackend.js` counted each class from `class` where the oracle counts from `class … public:`, so every member is one line late (`STREAM_QUEUE_MIN_SIZE` `:15` for `17`, `AudioBufferFormat` `17–31` for `19–33`, `SoundSourceHandle` `40–57` for `42–59`), with two- and three-line shifts elsewhere so no single offset fits. `Ambient.js` is structural: the class is `Ambient.h:23–60` (field block `48–59`, `name` at `49`) while the port cited `20–57`/`:43`, the flag macros `16–21` for `13–17`, getters off by four — while its `Ambient.cpp` halves (`GetTotalGain`/`GetTotalInterval`/`GetTotalPitch`) were **already correct**, so the file mixed right and wrong. `PlaybackConfig.h` starts `AudioPlaybackConfig` at `30` (`AudioPoint` at `16–28`). `SpatialMonitor.js`'s three call sites were correct but **anonymous** (`(:3080)` for `Map.cpp:3080`, `(:3113)` for `Map.cpp:3113`, `(:1791)` for `GUI/GameControl.cpp:1791`) — named now, so the span total itself fell. | `fixed r2167` |
| DOC-15 | P2 | `core/Interface.js` (13), `core/BucketPriorityQueue.js` (11), `GUIScripts/pst/GUIJRNL.js` (15) | `core/Interface.cpp:1053–1062`, `:1129`, `:1149`, `:2648–2649`; `core/BucketPriorityQueue.h:290–311`, `:168–176`; `GUIScripts/pst/GUIJRNL.py:268–294`, `:297–306`, `:339–351` | **The tick loop's own arithmetic was cited one line early.** `Interface.cpp`'s `Main` has `time = GetMilliseconds()` at `:1053` (cited `1052`), `oneTick` `:1055`, `GameLoop()` `:1058`, `GlobalColorCycle.AdvanceTime` `:1061`, `lastGameUpdate = time` `:1062` — and those cites carry the _behavioural_ argument (which clock sample decides a tick, S1-18/r1740), so a reader checking it read the wrong lines. Same family: `InitAudio`'s spatial monitor `:1146`→`1149`, the resource-data log `:1126`→`1129`, `worldmap = std::move(new_worldmap)` `:2650`→`2648`. `BucketPriorityQueue.h`'s field block was six lines early (`bucketHead` `303`→`301`, `occupancy` `310`→`309`, the chunk vectors and `minBucket` likewise) and `Clear()` four lines early. `pst/GUIJRNL.py` was right on the quest page and drifted on the beast page (`desc0` `284`→`268`, `imageKnown` `286`→`271`, `beastcount` `317`→`300`, the day count `359–365`→`349–351`). | `fixed r2168` |
| DOC-16 | P2 | `scripts/check-bare-cites.mjs` (the gate itself); `core/Scriptable/Actor.js` | `core/Scriptable/Actor.cpp:4501`, `:4539`, `:8907` | **The instrument was wrong about four of its own rows.** Re-reading `Actor.js` for its six suspects found two real off-by-one cites (`hitby` `:4502`→`4501`, `InternalFlags \|= IF_ACTIVE` `:4538`→`4539`) and **four false ones created by the gate**: `BARE` matched `\d{1,4}`, so `(:11494–11497)` was read as `:1149` with a stray `4` behind it — which means every cite into a file longer than 9 999 lines (`Actor.cpp` 11 904, `Interface.cpp` 4 292) was **truncated instead of checked**, a span `:11494` silently verified against line 1149; and `fmt::format("0x{:4X}", …)` contains `:4X`, which matched as the cite `:4`. Fixed in the parser (`\d{1,5}` plus a `(?![A-Za-z0-9])` boundary) and pinned by two new cases (a five-digit span read whole; `"0x{:4X}"` and `"{:04d}"` match nothing). The span total fell 6 723 → 6 716 because seven "cites" never were, and the suspect count fell with it. | `fixed r2169` |
| DOC-17 | P2 | `packages/engine/src/boot.js` (17 spans) | `core/Interface.cpp:1609–1613`, `:2010–2013`, `:1319–1322`, `:4108`, `:1329`, `:2341–2345`, `:1053`, `:1519`; `plugins/GUIScript/GUIScript.cpp:5940` | **The module AGENTS.md calls the boot seam had seventeen bare spans and no way to check any of them.** Naming the files turned up seven wrong ones: `LoadEncoding`'s EE branch `1608–1612`→`1609–1613`, `GetDictionary` `2012–2015`→`2010–2013`, `GetAudioDrv` `1316–1319`→`1319–1322`, `GetResRefFrom2DA` `:2628`→`Interface.cpp:4108`, `GetAudioPlayback().Play` `:498`→`Interface.cpp:1329`, `GameGetFirstSelectedPC` `5603–5613`→`GUIScript.cpp:5940`, and the "entries the host already set keep priority" note `:2338`→`2341–2345`. Two were not oracle cites at all but **port-self references** (`Actor.js:11309`, `Interface.js:4403`) — a bare span may point at the port, which is why no guard could resolve it; two more were the `:1052` tick sample whose correction r2168 made in `Interface.js` (`Interface.cpp:1053`, and `1060`→`1062` beside it); `TooltipFontResRef` was `Interface.h:317, :1519` conflating a declaration and an assignment in two files. | `fixed r2170` |
| DOC-18 | P2 | `packages/engine/src/GUIScripts/iwd2/Spells.js` (13), `iwd2/GUISPL.js` (3), `iwd2/Feats.js` (2) | `GUIScripts/iwd2/Spells.py:42–51`, `:46`, `:47`, `:48–49`, `:52–56`, `:54`, `:58`, `:59–61`, `:64–72`, `:68`; `GUIScripts/iwd2/GUISPL.py:119`, `:302`, `:341`; `GUIScripts/iwd2/Feats.py:75`, `:297` | **The right head and a drifted tail — the family pattern again, in the other direction from `Enemy.js`.** `Spells.py` matches the port line for line down to `:34` and then drifts by two, so the domain `RemoveKnownSpells` is `:50` (cited `48`), `LearnAnySpells` `:51`, `BOOKTYPE` `:54`, `SetNextScript("CharGen7")` `:58` (cited `61` — the drift flips sign inside one function), the level-up hand-off `:59–61` (cited `63`) and the `GetPlayerStat` level read `:68` (cited `70`). `GUISPL.py` is off by one or three (`SetState(DISABLED)` `:119` for `121`, `GetView("WIN_SPL")` `:302` for `303`, the Cancel button `13727` `:341` for `338`), `Feats.py` by one (`CheckFeatCondition` return `:75` for `76`, the plus button's `SetActionInterval` `:297` for `298`). Both header ranges were re-derived from the `def` lines, not from the drift. | `fixed r2171` |
| DOC-19 | P2 | `packages/engine/src/GUIScripts/pst/Maze.js` (161 spans), `pst/NewLife.js`, `pst/FloatMenuWindow.js` | `GUIScripts/pst/Maze.py:13–27`, `:29–36`, `:38–60`, `:63–99`, `:101–107`, `:109–127`, `:129–130`, `:132–181`, `:183–184`, `:187–301`, `:303–306`, `:308–436`, `:438–442`; `GUIScripts/pst/NewLife.py:60–69`, `:189–221`, `:248–295`, `:294`–`:328`, `:345–376`; `GUIScripts/pst/FloatMenuWindow.py:28–41`, `:316` | **The worst file in the sweep: `Maze.js` was off on every span, and the offset moved inside single functions.** The globals were cited `12–30` for `13–27`; `Possible`'s `pos = …` is `:32` (cited `33`); `GetPossible`'s neighbour calls `:44`/`:48`/`:52`/`:56` (cited `46`/`51`/`55`/`58`); `LoadMazeFrom2da` starts at `63` (cited `64`) and its tail is off by three (`MH_TRAPCOUNT` `:96` for `99`, `MH_INITED` `:98` for `101`); `AddRoom` is `101–107` (cited `103–109`); `MainRoomFits` `109–127` for `111–125`, its comparisons at `113`/`116`/`120`; `zeros` `129–130`; `PrintMaze` `132–181` for `133–173` (every body cite one to two early); `CreateMaze` `187–301` for `187–295` — right start, two lines short, and internally off by two from the difficulty table (`dims = 4` `:202` for `200`) then three by the end (`MH_INITED` `:300` for `299`); `FormatAreaName` `303–306`, `CustomizeMaze` `308–436` (every block cite +2, e.g. the foyer `320–336` for `318–331`), `CustomizeArea` `438–442`. The whole file was re-derived from the oracle rather than patched, 158 spans at a time. `NewLife.js` is the opposite shape — body right, header stale: `:354–412` ran past a 380-line file, the Accept span `189–215` excluded `FillPlayerInfo`/`EnterGame` (`:221`), and the `str.format` note pointed at `353`/`369` (a comparison and a blank) for the six description formats `294`/`300`/`306`/`314`/`322`/`328`. `FloatMenuWindow.js` cited the control-id block as `16–21` — the **import list** — for `28–41`, and `RefreshSpellList`'s innate branch `:316` for `314`; its other 40 spans, the whole `OpenFloatMenuWindow` block included, matched exactly. | `fixed r2172` |
| DOC-20 | P2 | `packages/engine/src/GUIScripts/iwd2/CharGen3.js`, `CharGen5.js`, `CharGen7.js`, `Name.js`, `SPPartyFormation.js` | `GUIScripts/iwd2/CharGen3.py:10–18`, `:13`, `:16`; `iwd2/CharGen9.py:181`, `:197`; `iwd2/Name.py:9–11`, `:20`, `:25`, `:29`, `:31`, `:35`; `iwd2/SPPartyFormation.py:17`, `:35`, `:38`, `:53`, `:18`, `:23`, `:28`, `:125`, `:51` | **Two of the five are whole files that are nothing but a pointer — and the pointer was unreadable.** `CharGen5.js` and `CharGen7.js` each cite the page that consumes their variable as `CharGen9.NextPress \`:183\``/`\`:201\``; `CharGen5.py`is 11 lines, so the bare span was an overrun resolved against the wrong file, and the real targets are`CharGen9.py:181`(the Alignment read) and`:197`(the HATEDRACE write).`CharGen3.py`is 18 lines and was cited as`9–19`with every body cite one line late —`GetVar("Slot")` `:11`for`10`, `BaseRace` `:12`for`16`, `race & 255` `:16`for`20`, `UpdateOverview(3)` `:17`for`21`. `Name.py`'s OnLoad matches to `:16` and then falls one behind for the whole wiring block (`MakeEscape` `:20`for`19`, Done `SetState(DISABLED)` `:25`for`24`, `EditChange()` `:29`for`28`, `OnPress(NextPress)` `:31`for`30`, `NameField.Focus()` `:35`for`34`), and its globals block is `9–11`(cited`10–12`, whose last line is blank). `SPPartyFormation.py`had the window at`:17`cited`18`, the three constants as `:37,41`/`:20,26,30,35`for`:35, :38, :53`/`:18, :23, :28`, `SAVE_DIR`'s `mpsave`at`:125`cited`:62`, and the `Slot`association at`:51`cited`:68`. The same pass found `iwd2/CharGen9.js`and`iwd2/CharOverview.js`drifting by one to five lines across whole blocks; both are queued as their own rounds rather than half-fixed here (see DOC-21/DOC-22 when they land).                                                                                                                                                                                                                                                              |`fixed r2173`                                                                                                       |
| DOC-21 | P2       |`packages/engine/src/GUIScripts/iwd2/CharGen9.js`(89 spans, one flagged)                                                                |`GUIScripts/iwd2/CharGen9.py:16–20`, `:22–27`, `:29–43`, `:66–75`, `:77–81`, `:83–87`, `:89–120`, `:122–130`, `:131–230`, `:180–182`, `:184–196`                                                                                                                                                                          | **One suspect is not one error: the file was wrong throughout, by one to five lines.** The globals were cited`15–19`for`16–20`; `OnLoad` `21–28`for`22–27`; `SetRaceAbilities` `30–42`for`29–43` with its wildcard return one late (`33–34`for`32–33`); `SetRaceBonuses` `44–56`for`45–56`; `RevertPress` `66–76`for`66–75`(the`bios`reads one late each);`BioCancelPress` `78–82`for`77–81`; `BioDonePress` `84–88`for`83–87`; `BioPress` `90–120`for`89–120` with **every** control block three early (`:97–99`for`94–96`, `:101–103`for`98–100`, `:105–107`for`102–104`, `:109–111`for`106–108`, `DeleteControl` `:113`for`110`, the edit control `:115`for`112`, the re-read `:116`for`113`, `ShowModal` `:121`for`118`, `Focus` `:122`for`119`); `SaveBio` `124–131`for`122–130`. In `NextPress` the drift is five (`dice` `:190`for`185`…`GetValue(Class,4)` `:194`for`189`, `Roll` `:200`for`195`), the reputation block three (`:181–184`for`180–182`) and the tail two again (`:208–212`for`205–208`, `:227`for`222`). 65 spans corrected.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `fixed r2174`                                                                                                       |
| DOC-22 | P2       |`packages/engine/src/GUIScripts/iwd2/CharOverview.js`(one flagged, 41 spans corrected)                                                  |`GUIScripts/iwd2/CharOverview.py:22–28`, `:83`, `:122–124`, `:130–252`, `:133`, `:137`, `:139`, `:143`, `:145–146`, `:148`, `:150`, `:161–165`, `:167`, `:174–182`, `:185–248`, `:186`, `:197–199`, `:211–213`, `:219`, `:222–232`, `:234–248`, `:244–245`, `:251`, `:254–260`, `:265`, `:280–282`, `:284–286`, `:288–289`| **The shared frame every other chargen page calls, drifted by one to three lines.** The description half of`UpdateOverview` ran one early throughout (`Clear()` `:133`for`134`, `GetToken('CHARNAME')` `:137`for`138`, `SetText(1047)` `:139`for`140`, the sex strref `:145–146`for`146–147`, `GetRaceRowName` `:148`for`149`, `AddText(1048)` `:150`for`151`), the class block three early (`:161–165`for`166–169`), the ability block three early (`:174–182`for`177–186`) and the skills/feats block three early at both ends (`:185–248`for`188–252`, the colour header `:186`for`190`). The globals were cited `18–28`— a range that starts in the **import list** — for`22–28`, and the three field comments at the file's tail pointed at `import IDLUCommon` (`:18`), the `GUIDefines` import (`:19`) and `from ie_stats` (`:20`) while describing the frame window, the text pane and the persistent-button table: the resolves-but-wrong class recorded for `FloatMenuWindow.js`. The tail drifted the other way — `StartOver`'s buttons two late (`:280–282`for`278–280`, `:284–286`for`282–284`, the text area `:288–289`for`286–287`), `CreatePlayer` `:265`for`266`and`import CharGen9` `:258`for`259`.                                                                                                                                                                                                                                                                                                                                                                                                                                     | `fixed r2175` |

## 2026-12-08T14:10Z · r2162 — a default is behaviour: the settings struct gets a law and a guard (DOC-7, DOC-8)

| DOC-7 | P2 | `core/InterfaceConfig.js`; `docs/engine/mechanics/interface-config.md` (new); `scripts/check-config-defaults.mjs` (new) | `core/InterfaceConfig.h:37–117` (`struct CoreSettings`); `core/InterfaceConfig.cpp:42–73` (the CFG parse), `:75–152` (the search order), `:154–360` (`LoadFromDictionary`: the three lambdas, then the clamps) | **`CoreSettings` is the one aggregate every later subsystem reads (`Width`, `GameType`, `MaxPartySize`, `CheatFlag`, `PathfinderThreadsCount`), and it had neither a spec nor a check.** Its 54 defaults are what holds whenever the user's `gemrb.cfg` is silent, so a drifted constant is a behaviour change nobody would notice — `MaxPartySize` is the party limit the player sees, `CheatFlag` gates debug keys, `GUIEnhancements` picks the UI variant. The new guard parses the oracle's `struct CoreSettings` and the port's constructor and compares them **field by field**: 54 oracle fields, 66 in the port, **0 missing, 0 mismatched**, 1 documented exception (`GemRBPath`, whose upstream default is `GemDataPath()` — a path derived from the executable's own location, which a port must take from its host) and 12 port-only host/wrapper fields. It exits 0, logs a skip when the oracle checkout is absent, and is in `npm run check` (alias `check:config`); mutation-checked by setting the port's `MaxPartySize` to 5, which fails it naming the field and restoring it. `docs/engine/mechanics/interface-config.md` adds the read law the guard cannot see — the `#`/blank skip, the split on the first `=` only, the trim, the deprecation order of the CFG search, the three consuming lambdas and every clamp (`[1, 10]` on `MaxPartySize`, the negative-means-detect thread count bounded by `Clamp(hardwareThreads - 1, 2, 8)`, the `immediate`/`queued` whitelist, the constructed `CDn` candidates, the `chitin.key` parent probe, `SanityCheck`). | `fixed r2162` (guard in `npm run check`; the spec is checked by `scripts/check-spec-cites.mjs`) |
| DOC-8 | P3 | `packages/engine/src/core/InterfaceConfig.js` | `core/InterfaceConfig.cpp:178–179`, `:252–284`, `:255–257`, `:272`, `:329–352`, `:354–357`, `:42–73`; `core/InterfaceConfig.h:92` | **Nine bare line cites in the port pointed at the wrong lines** — the `MaxPartySize` clamp was cited `:175` for `:179`, the `chitin.key` guess `:249–281` for `:252–284`, the demo fallback `:270` for `:272`, `ModPath`/`CDn` `:328–353` for `:329–352`, the leftover-vars loop `:355–358` for `:354–357`, and `LoadFromStream` `41–70` for `42–73`. They are bare `:NNNN` spans, so `check-oracle-cites` (which requires a `File.cpp:` prefix) never saw them, and the first draft of the new spec inherited two of the same off-by-a-few spans before they were re-read. All nine were re-read in the oracle and corrected here, along with 14 spans in the new spec; `check-spec-cites` now covers the spec half permanently. | `fixed r2162` |

## 2026-12-08T13:00Z · r2161 — the movie subsystem was ported, pinned and undocumented; now documented (DOC-6)

| DOC-6 | P4 | `core/MoviePlayer.js`, `plugins/MVEPlayer/*`, `plugins/BIKPlayer/*` | `core/MoviePlayer.h:34–127` + `:19–126`, `core/Interface.cpp:2100–2246`, `plugins/MVEPlayer/MVEPlayer.cpp`, `plugins/BIKPlayer/BIKPlayer.cpp` | **The one subsystem AGENTS.md parks ("Skipped for now: movies, sounds") had no spec at all** — 3 000+ lines of codec and player code whose law lived only in the source. Measured against the oracle this round, nothing was wrong: `MoviePlayer`'s member law, the blocking `Play` loop (centred video buffer, the 50-row `DISPLAY_ALPHA` subtitle buffer, `DecodeFrame`→`Stop()`, the `SwapBuffers` gate, the subview teardown), `Interface::PlayMovie` (the `mvesnd.2da` override, the music/ambient/speech shutdown before the picture, the **three** subtitle variable spellings, `IESubtitles`' palette row, `sound_override`, the cutscene state that is restored only if it was not already set, the borderless modal window, `vars.Set`+`SaveConfig`) and the two codec families all match, and the port already refuses upstream's `frameWait == 0` hang as a marked rule-21 addition. **`docs/engine/mechanics/movies.md`** now carries the law with resolvable cites, scoped so that codec bitstream internals stay in their own files. | `fixed r2161` (the spec is checked by `scripts/check-spec-cites.mjs`; every new cite was re-read in the oracle, which caught two off-by-one spans before they landed) |

## 2026-12-08T12:10Z · r2159 — the specs are the law, so their cites must resolve: 21 did not (DOC-5)

| DOC-5 | P2 | `docs/engine/mechanics/**` — 8 of 55 files | the vendored oracle `_blobs_/gemrb-master/gemrb`; `scripts/check-spec-cites.mjs` | **`check-oracle-cites` leaves `docs/` out of scope on purpose (the decision log and audit reports are history), so nothing was checking the one doc tree that is read as _instructions_.** Measured: **2 630 cites in 55 spec files, 21 unresolvable.** They fall in two shapes. (1) **A path remembered rather than looked up** (17): `core/Game/Game.cpp` (the file is `core/Game.cpp`), `core/Map/Map.cpp`, `core/View.cpp` and `core/GUIScriptInterface.cpp` and `plugins/GUIFactory/…` (all under `core/GUI/`), `Scriptable/Actions.cpp` (`core/GameScript/Actions.cpp`), `Scriptable/PSTOpcodes.cpp` (`plugins/PSTOpcodes/…`), `plugins/CreImporter/…` (the directory is `CREImporter`), and one file that does not exist at all — `misc/Globals.h:158` for the `hour_sec`/`hour_size` constants, which are `core/Interface.cpp:908–909` (fields `core/Interface.h:108–109`). (2) **A span that overruns its file** (4): `GUIAnimation.cpp:14–95` in an 84-line file, `Tooltip.cpp:109–130` in 128, `SAVImporter.cpp:83–132` in 129, plus `core/Game/Game.cpp:676` pointing at a blank line (the overloads start at 677). Every corrected span was re-read in the oracle before it was written, and `Menu`/`Game::CheckPartyBanter`'s new end 2543 is its closing brace. | `fixed r2159` (`scripts/check-spec-cites.mjs`, 10 cases, wired into `npm run check`; mutation-checked by re-breaking `SAVImporter.cpp:83–132`, which fails at `savegame.md:65`) |

## 2026-12-08T11:20Z · r2158 — the report's last P0 "remaining" line is two claims, both stale (DOC-4)

## 2026-12-08T10:40Z · r2157 — rule 21's loop half: 20 loops read, 0 unsound, all now state their bound (SF-5)

| SF-5 | P3 | 20 sites across `core/` (`Interface`, `Map` ×3, `Scriptable`, `ScriptedAnimation`, `WorldMap`, `IniSpawn`, `VFS`, `ParseBCS`, `StatTriggerLinks`, `TextSystem/TextContainer` ×2), `GUIScripts/pst/GUIREC`, and four plugins (`2DAImporter` ×2, `FXOpcodes`, `PVRZImporter`, `OGGReader/vorbisfile`) plus `sdl/SDL_render` | AGENTS.md rule 21: "Each loop must have a provable progress argument; where upstream GemRB has its own bound … port that bound and cite it, never invent a larger one." | **Every `while (true)`/`for (;;)` in the tree had its termination argument only in the author's head.** All 20 were read in this round and every one is sound — stream EOF (`DataStream::ReadLine`), a strictly advancing index or `from`/`i`/`qq`, a shrinking rectangle, a draining content list, an explicit `MAX_ACTIONS_PER_TICK` cap, a threshold that must rise, a Bresenham step, upstream's `goto retry` phase walk. None needed a code change; each now carries a `bound:` line naming its argument, and `scripts/check-loop-bounds.mjs` (wired into `npm run check`) refuses a new one that does not. | `fixed r2157` (`scripts/check-loop-bounds.test.js`, 7 cases incl. the tight annotation window; mutation-checked by deleting one `bound:` line) |

## 2026-12-08T09:50Z · r2156 — the refusal half of rule 12, and eleven upstream-silent refusals (SF-3, SF-4)

| SF-3 | P2 | `core/SaveGameAREExtractor.js` `copyRetainedAREs`, `extractByEntry` (×3) | `SaveGameAREExtractor.cpp:16–72`, `:98–127` — silent on every failure path | **A save area that could not be extracted said so nowhere.** `copyRetainedAREs` returned `GEM_ERROR` when the save game handed out no SAV stream, and `extractByEntry` returned `GEM_ERROR` both when the stream was missing and when the injected cache refused the slice — three refusals with nothing on the console, on the path that restores an area after loading a save. Fixed as marked rule-12 port additions naming the entry and the compression lengths. | `fixed r2156` (`batch31-savegamearextractor.test.js`, two log pins; `:125` `extractARE` marked exempt because `extractByEntry` names the cause) |
| SF-4 | P2 | `plugins/BIFImporter/BIFImporter.js` `openArchive` (×4), `readBIF` (×2) | `BIFImporter.cpp:76–135`, `:159–188` — silent on every failure path | **A BIF archive that could not be opened failed wordlessly, seven ways.** No cache file and no file; an unknown signature; a decompression that produced no stream; a decompressed stream that is not a BIF; an index with no files and no tiles; an entry table past the end of the archive. Every one of them leaves the archive's entire contents unreachable, and GemRB reports none of them. Fixed as marked rule-12 port additions naming the path, the signature or the counts. | `fixed r2156` (`bif.test.js`'s `OpenArchive names an archive it cannot open`; the remaining branches are held by the guard's tree check) |

**The instrument, and why it is branch-level.** `scripts/check-refusal-logs.mjs` covers the half of rule 12 that `check-catch-logs` cannot see: `return GEM_ERROR`. The population is 37 sites in 494 engine files, reviewed by reading once. The first version asked only that the _function_ log somewhere; the mutation check showed it was decoration — deleting the `OpenArchive: cannot open` line still passed, because a sibling branch logged. The shipped rule is the innermost `{…}` block holding the return, or a `rule 12: exempt` marker on the function. Measured on the tree: 37 sites, 1 exempt (`extractARE`, whose callee names the cause), 0 unlogged; deleting any single log fails the guard at its exact line. Two shapes are explicitly out of scope and documented in the header: `false`/`-1` results, and logs that come _after_ the return (unreachable, therefore not a report).

**Verified-clean in the same sweep:** the other 27 sites already reported their cause — `Interface.compressSave` (5), `ZLibManager` (9), the SDL video drivers (5), `SaveGameIterator` (4), `Video.init`, `SaveGameAREExtractor.createCacheBlob` and `extractARE`'s marked pass-through.

## 2026-12-08T09:05Z · r2155 — rule 12 gets an instrument, and it finds two silent catches (SF-1, SF-2)

| SF-1 | P3 | `apps/game/main.js` `importGame` (the game-copy path) | AGENTS.md rule 12: "A `catch` that only updates UI status or returns a value is a bug." | **A failed game copy reported only to the status bar.** `catch (err) { setStatus(`copy failed: ${err.message}`) }` — the sentence a user cannot copy out of the page was the only trace, so a storage-full or permission failure left nothing in the dev console to diagnose. Fixed: `mainLogger.error("Import", "Copying the game into browser storage failed: {}", …)` before the status line. | `fixed r2155` (`scripts/check-catch-logs.test.js`, mutation-checked by deleting the line) |
| SF-2 | P4 | `apps/game/lab.js` `mountScenarios`' action runner | same rule | **The debug lab's action runner swallowed every action failure.** `catch (err) { if (!signal?.aborted) setStatus(…) }` — the panel showed a message, the console showed nothing, and an aborted run was indistinguishable from a broken action. Now the abort is an early return and any other failure reaches `mainLogger.error("Lab", "{} failed: {}", text, …)`. | `fixed r2155` (same suite; the guard reports 0 silent bodies) |

**Verified-clean in the same sweep (rule 18 records those too):** the guard walks **145 catch bodies in 561 files** across `packages/engine/src`, the three platform packages and `apps/game`; every other body either logs (`Log`, `logTo`, `logger.once?.`, `mainLogger.event`, `error(`, `fail(`, `warnOnce(`, `SDL_SetError`), rethrows, or carries a `rule 12: exempt` marker. Four exemptions exist and all four are the reporter itself: `core/Strings/Format.js` (logging through the formatter would recurse into the formatter), `core/Strings/StringConversion.js` (the caller reports the unknown encoding once), and `apps/game/log-console.js` twice (the log console reading and writing its own persisted filter — private mode or blocked storage means "no saved filter", not a lost game). The instrument is `scripts/check-catch-logs.mjs`, wired into `npm run check`; the marker must say `exempt`, because the first version exempted its own fix comment for merely citing the rule (pinned in the suite).

## 2026-12-08T05:40Z · r2125 — the classic gate is green, and LB-1 closes on measurement (FA-90)

| FA-90 | P4 | `port-manifest.json` → `plugins/IWDOpcodes/IWDOpcodes.cpp` | n/a — `scripts/port-depth.mjs` (the measured `depthPercent`) vs the ledger's hand `portPercent` | **One partial file claims less than it measurably has.** The invariant is `portPercent ≥ depthPercent`: the hand number is a completeness claim, the measured one is how much of upstream's body depth the port reproduces, so measured-beyond-claimed means the hand number is stale. Across the 25 partial files that carry both numbers, `IWDOpcodes.cpp` is the only violation — **50.0 vs a measured 50.8** — and its census backs the measurement up: all **113** rows resolve, no stubs, and the shallow bodies are the IWD2 skill modifiers, whose upstream form is a one-line stat read. **Fix:** `portPercent: 50 → 51` on the next `npm run port:ledger` run; left open because this round did not own `port-manifest.json` (the same handoff as UAL-1's refresh, r2124). | `open` |

## 2026-12-08T03:12Z · r2118 — rule 8 gets a floor (FA-89)

| FA-89 | — | verified clean: every `packages/engine/src/**` module with a code body; `scripts/check-test-pins.mjs` | n/a — AGENTS.md rule 8 ("every ported piece gets a unit test", owner principle round 275) | **The rule-8 floor holds: no engine module with a code body is unloaded by the suite.** A static import graph built from all **1 213** `*.test.js` files reaches **452 of the 505** engine modules. The 53 not reached are exactly the **53 comment-only counterparts** — ledger `replaced`/`seam` navigation modules (`core/Callback.js` for `std::function`, `core/GameScript/Actions.js`, `plugins/FXOpcodes/FXOpcodes.js` whose body moved to `handlers.js`) — so `reached + counterpart = modules` with no third bucket, and no code is hiding in the exempt set (emptiness is measured with a comment-and-blank stripper, not assumed). New guard `scripts/check-test-pins.mjs` (in `npm run check`) pins it: it walks the graph from every test, exempts a module only when its body is empty, and reports an unloaded code-bearing module with its line count. Non-vacuity floors 500 modules / 1 100 tests / 440 reached; a missing engine tree throws instead of scoring zero. Loading is _not_ asserting — this is the floor rule 8 was missing, stated as such in the header. Mutation-checked by dropping a 3-line `__mutation-unpinned.js` into `packages/engine/src/core`, which fails it naming the file. | `verified clean r2118` |

## 2026-12-08T02:58Z · r2117 — license hygiene gets a checker (FA-88)

| FA-88 | low | `scripts/check-license-headers.mjs`; 104 source files | n/a — AGENTS.md rule 2 ("GPL-2.0-or-later everywhere"); SPDX identifier syntax | **83 source files carried no license line and 21 more had it glued to the tail of a prose line.** The gap is structural, not a typo: `port-files.mjs:105` seeds the identifier when it _creates_ a mirror and `:190` preserves one that already exists, but nothing repaired a file that had none — so a module created by hand (or a vendored table, or anything in `_archive_/`) stayed headerless permanently, and 83 had. The other 21 are the visible trace of a tool that appended the identifier without a leading newline: their last prose sentence runs straight into `SPDX-License-Identifier: GPL-2.0-or-later`, which no SPDX parser reads as a header. Both are fixed (identifier inserted, glued lines split back into prose + header) and now enforced: `scripts/check-license-headers.mjs` walks every `.js`/`.mjs` outside the data/vendor/throwaway trees (`_archive_/` included — committed GPL code) and requires `GPL-2.0-or-later` within the first 120 lines, with a 1 900-file non-vacuity floor and no allowlist. Pinned by `check-license-headers.test.js` (8 cases: accepted placements, missing, truncated, wrong, glued, skip trees, broken walk) and wired into `npm run check`. | `fixed r2117` |

## 2026-12-08T02:34Z · r2116 — the known-issues contract becomes a test

| FA-87 | — | verified clean (one doc gap): `known-issues.md`; `boot.js` logging | `Logging.cpp:98–118`; the `known-issues.md` contract "if a log line matches an entry here, it is accepted" | **The doc's promise now has a check.** A real BG2:EE campaign-template boot prints **61 log lines, 25 of them warning/error**, and 24 matched an accepted family. The 25th — `Core: No Video Driver Available (headless harness).` — was the accepted _audio_ line's unlisted twin (the r1625 pair) and is now a row in the Platform/host section. Pinned by `r2116-known-log-lines.test.js`: it boots the real install, rebuilds each message from the logger's `(owner, "{}", message)` contract, requires every warning/error to match an accepted family, requires **every family to still appear** (a fixed code path must drop its row), and requires each family's text to still be present in `known-issues.md`. Mutation-checked by adding a `Core r2116 mutation line` warning to boot, which fails it naming the line. | `verified clean r2116` |

## 2026-12-08T02:29Z · r2115 — rule 14 goes to zero warnings, rule 21 gets a census

| FA-86 | — | verified clean (no port change): `packages/engine/src/**` prose; loop census | rule 14 (engine knows nothing about the host); rule 21 (bounded loops) | **Verified clean, twice over.** (a) `scripts/engine-purity.mjs` had carried two rule-14 warnings since r2108 — `boot.js`'s PlaySound comment said "the browser has no SDL mixer" and `Console.js`'s evaluator doc said "a browser CSP that refuses `new Function`". Both now say "the host", and the checker reports **0 errors, 0 host-vocabulary warnings in 505 engine files** — the engine tree's prose is host-free for the first time since the console landed. (b) A rule-21 census found **19 unconditional loops** (`while (true)` / `for (;;)` with a block body) across the engine, the platform packages and the host, and every one leaves through a data-driven `break`/`return`/`throw` — a `readLine` at EOF, an index past the end, the `MAX_ACTIONS_PER_TICK` budget in `Scriptable.ProcessActions`, the one-shot PVRZ decompress retry. No loop is bounded by an invented counter and none relies on wrap-around; pinned by `r2115-bounded-loops.test.js` (non-vacuity floor 15, empty shrink-only allowlist, stale-entry check; mutation-checked with a scratch `while (true) { i++; }` file, which fails it). | `verified clean r2115` |

## 2026-12-08T02:25Z · r2114 — the rule-12 census: 145 catches, one silent EACCES

| FA-85 | P3 | `packages/platform-node/src/filesystem.js` `userProfilePath ()` | `VFS.cpp:523–560` (UserProfilePath probes four candidates) | The per-OS documents-folder probe caught _every_ `statSync` failure and returned `false`, so an `EACCES`/`EIO` on the profile path was indistinguishable from "this folder does not exist" — the VFS then silently fell back to the next candidate and the EE `characters/`, `portraits/`, `sounds/`, `override/` folders never appeared in the save path. Rule 12: the catch names the folder and the errno now (debug level — the loader already logs which profile it settled on). Found by the r2114 rule-12 census, which is pinned: `r2114-rule12-catches.test.js` scans every non-test `.js` under `packages/engine/src`, `apps/game`, `packages/platform-node` and `packages/platform-web`, and fails on a `catch` that neither logs, refuses nor rethrows (145 blocks, 5 deliberate silences in a shrink-only allowlist; mutation-checked by silencing a `GameData` log). | `fixed r2114` |

## 2026-12-08T02:17Z · r2113 — the live CHU audit was binding the hook bag; the PLT/alias noise is upstream's

| FA-83 | P2 | `tools/chu-live.mjs:164` (`const svc = engine.guiHooks.windowServices`) | port harness (no upstream cite); `apps/game/gui-window.js:594`, `:602` | The live CHU panel audit bound the **raw hook bag** as the script bag — the same FA-81 shape, in the tool this time. It stayed green while the host duplicated 24 facade bindings and broke as soon as r2111 deleted the camelCase `getFont` forward: `inventory FAILED: svc.getFont is not a function` (GUIINV.js:109, :229), so the one panel that renders the paperdoll and the encumbrance numbers was silently outside the audit. The tool now builds `{ ...engine.guiScriptSvc (), ...engine.guiHooks.windowServices }`, the bag production hands the scripts, and all seven panels audit: inventory 75 controls/18 clicked, records 45/39, journal 13/13, mage 53/53, priest 51/51, map 6/6, options 12/6, `EXIT=0`. | `fixed r2113` |
| FA-84 | P3 | `plugins/PLTImporter/PLTImporter.js:39`; `core/GUI/View.js:1001` | `PLTImporter.cpp:25–28`; `BAMImporter.cpp:24`; `GUIScript.cpp:3432–3499`; `View.cpp:937–946`; `ScriptEngine.cpp:13–27` | **Verified clean (data shape + rule-12 additions).** A BG2:EE campaign load prints four `PLT plt:<ref> could not be loaded: Invalid PLT header` lines (`CEFF1INV`, `CEFF2INV`, `CEMF3INV`, `CEFF3INV` — the `pdolls.2da` set). Probed: `data/PaperDol.bif` stores those entries as `BAMCV1  ` streams (1076 bytes) while `data/GUIIcon.bif` holds the real `BAM V1` elsewhere, and `BAMCV1` is decompressed **only** by `BAMImporter` — `PLTImporter` has no compressed branch, so a GemRB that resolves the stream refuses it too (this install's own `GemRB.log` shows its VFS not resolving the ref at all). Nothing is lost: `Button_SetPLT` falls through to the paperdoll BAM with the palette colours (`:3474–3479`), the branch both engines take. The two alias lines (`Alias PORTWIN 0 refused…`, `Window alias GUIINV 3 registered over an existing alias`) are the rule-12 face of `ScriptEngine`'s duplicate-ref refusal, which upstream performs silently. Both families are now recorded in `known-issues.md` so they are not re-dug. | `verified clean r2113` |

## 2026-12-08T02:20Z · r2112 — verification round: a clean boot, a green classic gate, and the lessons refresh

| FA-82 | — | verified clean (no port change) | `GameScript.cpp:1610–1615` (`SetupOverrideActions`), `:1443` (action assign), `Actions.cpp` (no `followpath`) | **Verified clean, twice over.** (a) A BG2:EE boot prints exactly four script-table setup diagnostics — `Couldn't assign function to action: 37 followpath`, `… override action: 93 leaveareaname`, `… 399 applyspellpointres` (twice) — and all four are upstream's own behaviour: `Actions.cpp` binds none of the three, so GemRB's `SetupOverrideActions` produces the same line (`:1610–1615`) and `SetupActions` the same `followpath` miss; each is already an accepted entry in `known-issues.md:31` and `:34`. Probe: `grb-tmp/r2112-boot-warnings.mjs` (61 log lines at campaign load, 4 matches, 0 unexpected). (b) The classic-data gate is green after the r2109–r2111 binding work — `npm run test:data`: **8294 passed, 0 failed, 0 skipped** — so the `getCurrentArea ()` accessor fix, the journal allocator and the five-name host bag hold on classic BG2 data as well as on EE. | `verified clean r2112` |

## 2026-12-08T02:05Z · r2111 — the last nineteen duplicates go; a harness that bound the hook bag

| FA-81 | P3 | `packages/engine/test/gui-dualclass.test.js` (`const svc = eng.guiHooks.windowServices`) | port harness (no upstream cite): `apps/game/gui-window.js:594`, `:602` | The dual-class chain bound the **raw** `guiHooks.windowServices` bag as if it were a script bag. Production scripts get `{ ...eng.guiScriptSvc (), ...hostWindowServices }` (and the same for `hudServices`); the hook bag carries only what the host injects. It worked while the host duplicated 24 facade bindings (r2109 census) and failed the moment r2111 deleted the camelCase `getVar`/`setVar`/`canLevelUp` forwards: "skills owns the modal focus after proficiencies close" got window 5 instead of 7, because a script read `svc.getVar` off a bag with no facade under it. The test builds the production bag now. Lesson (rule 17): a harness must model the shape production hands the scripts, or it pins its own gap. | `fixed r2111` |

## 2026-12-08T01:40Z · r2110 — ten bindings read the area resref as the map

| FA-78 | P2 | `GUIScript.js` (10 binding sites: findInfoPoint, SetGlobal, RevealArea, ExploreArea, StealFailed, SetMapDoor, SetMapnote, SetMapAnimation, ApplySpell, LoadRighthandStore) | `Game.h:266` (`ResRef CurrentArea`) vs `Game::GetCurrentArea ()`; port cites `GUIScript.cpp:9842–9864` (`GET_MAP ()`), `:10042–10054`, `:4870–4895` | `Game::CurrentArea` is the area **resref**; upstream's `GET_MAP ()` is `GetCurrentArea ()` — the `Map`. Ten bindings read `gs.game?.currentArea` as if it were the map, so under a real game each failed its `?.` guard and refused ("no map", "no sender for MYAREA", an empty info-point scan, a missed store owner). They only appeared to work because `apps/game`'s bag carried inline copies of `RevealArea`/`SetMapnote` (deleted in r2109/r2110), which is the host stand-in rule 13 forbids. They call `getCurrentArea ()` now. Discovered when the host copies were removed: `hud-entergame.test.js`'s BG2:EE map-note editor went `0 !== 1` and green only after the fix. Pins: `hud-entergame.test.js`, `r1720-python-bindings-gui.test.js` (its fakes had pinned the wrong accessor — `currentArea` stays a string and `getCurrentArea ()` is added), `r2089-applyspell-binding.test.js` APPLY-3. | `fixed r2110` |
| FA-79 | P2 | `GUIScript.js` `PY_BINDINGS.SetJournalEntry` | `GUIScript.cpp:5066–5121` (`:5104–5108` `core->UpdateString`), `:5525–5534` | Upstream allocates new journal text (`GetNextStrRef ()` + `UpdateString`); the port's binding spread its arguments straight into `setJournalEntry`, whose text branch needs the allocator callback and otherwise logs "no string table for new text" and returns. Any bag whose `SetJournalEntry` was the binding — the engine facade, every headless run — therefore dropped the note the journal editor stores (`bg2/GUIJRNL.py:118–122`); the browser only worked because the host bag carried a member that called the module seam (r2109 removed it and the failure appeared). The binding threads `gs.createString (INVALID, text)` (the facade's `Interface::UpdateString`) as the allocator. Pin: `r2110-journal-binding.test.js` (allocated ref stored, chapter-global/delete paths, and the logged refusal when a facade has no allocator). | `fixed r2110` |
| FA-80 | P3 | `GUIScript.js` `PY_BINDINGS.LoadRighthandStore` | `GUIScript.cpp:6677–6692` | Upstream loads the store named by the **argument** and saves the replaced one to cache. The port ignored its argument and read `TextScreen` off `gs.game.currentArea` — a string — so the lookup always missed and the right-hand store never changed. It takes the resref now and saves the replaced store through `gameData.saveStore`. | `fixed r2110` |

## 2026-12-08T01:23Z · r2109 — the host bags shadowed the facade; the journal six do not

| FA-76 | P3 | `apps/game/gui-window.js` `hostWindowServices` / `hudServices`; `boot.js` `svc` | `GUIScript.cpp:12992` (`METHOD(SetJournalEntry…)`), `:4985–5105` | The GUI-script bags are `{ ...eng.guiScriptSvc(), ...host }`, so any host member whose name the facade or `PY_BINDINGS` also carries **replaces** the engine's law for every script bound with that bag — the defect shape r2097 fixed for `executeString`. A static census (`apps/game/host-facade-shadow.test.js` parses the three sources) found 32 such names; four were pure forwards to the very call the facade already makes (`gamePreview` → `manager.getScreenshotPreview (eng.video)`, `updateVolume` → `eng.guiScriptSvc().updateVolume`, `getSaveGames` → `eng.getSaveGames ()`, `setGUIFlags` → `eng.game.setControlStatus`), so the host member is deleted and the facade's own binding is the one scripts see. The remaining 28 are the queue, pinned in the test's shrink-only `SHADOWED` list. | `fixed r2109` |
| FA-77 | P3 | `apps/game/gui-window.js` `hudServices` journal members | `bg2/GUIJRNL.py:118–122`, `:179–260`; `GUIScript.cpp:12992` | **Disproven** — the same census briefly treated the six journal names (`GetJournalSize`, `GetJournalEntry`, `SetJournalEntry`, `updateJournalNote`, and `GetGameVar`/`SetGlobal` beside them) as redundant forwards and deleted them, which broke `hud-entergame.test.js:816`: the journal editor's stored entry disappeared (actual 2, expected 3). They are **not** plain forwards — they read through `eng.guiScript` (the module façade, not `guiScriptSvc ()`) and carry the window-refresh behaviour that keeps the journal page in step with `SetJournalEntry`. They stay on the host bag and in `SHADOWED`; anyone re-running this census must read a candidate's body before removing it, not just its name. | `disproven` |

## 2026-12-08 · r2108 — the console could not evaluate, and the magnifier had no binding

| FA-74 | P2 | `GUIScripts/Console.js` `exec`; `boot.js` facade | `Console.py:77–117` (`:85–96`, `:97`) | `Exec` is upstream `eval (cmd, globals(), locals0)` with `sys.stdout` captured into the window; the port read `svc.evalConsoleCommand`, which no bag supplies, so every typed line was logged and dropped — the debug console did nothing. `GUIScripts/Console.js` owns `evaluateConsoleCommand (cmd, scope, write)` now (one function built from the line, `consoleScope` shorthands plus `print` as its parameters, the value returned), the facade binds it, and `exec` prefers a host-installed evaluator of the same shape for hosts that refuse `new Function`. Pin: `gui-console-window.test.js` (`1 + 1` evaluates, `print` captures, a syntax error reaches the window). | `fixed r2108` |
| FA-75 | P3 | `GUIScripts/PortraitWindow.js` `bindRevealDetails`; `boot.js` facade | (port addition — GemRB wires no BG2:EE magnifier) | The BG2:EE portrait pane's magnifier is a marked port addition whose behaviour lives on `GameControl.toggleRevealDetails`; the script asked `svc.toggleRevealDetails`, which the facade did not carry, so the control did nothing. The facade exposes it with a logged ERROR when the game control has no toggle. Pin: the census test's empty allowlist plus the facade-binding case. | `fixed r2108` |

## 2026-12-08 · r2107 — the store's tab dispatch written onto the host's service bag

| FA-73 | P3 | `GUIScripts/GUISTORE.js` (`openStoreWindow`, `bindStoreFooter`) | `GUISTORE.py:68–104`, `:172–180` | Upstream's footer tabs are module functions (`OpenBuySellWindow`, `OpenIdentifyWindow`, …). The port had the dispatch right but as a **closure inside `openStoreWindow`**, assigned onto the service bag (`svc.openService = openService`) so the footer binder could reach it — which also wrote the closure onto the host's shared `windowServices` for the rest of the session. `openStoreService(tab, svc)` and `changeStoreView` are module level now over the module's `storeTab`/`storeWindow` globals, the footer calls the module function with its own bag, and the bag is never mutated. Pin: `gui-inventory.test.js` drives the footer's steal tab and asserts the pane it loads (`GUISTORE:6`), plus the store suites. | `fixed r2107` |

## 2026-12-08 · r2106 — the IWD2 spell-book blocks, and a load flag the host always set

| FA-71 | P2 | `GUIScripts/iwd2/CharOverview.js` `updateOverview` | `iwd2/CharOverview.py:234–252` (`:235`, `:240`) | Upstream imports the `Spellbook` module and calls `Spellbook.GetKnownSpells (MyChar, bt)`; the port read an invented `svc.Spellbook_GetKnownSpells`, which nothing binds, so all eight IWD2 spell-book blocks (bard, cleric, druid, paladin, ranger, sorcerer, wizard, domain) rendered nothing on the character overview. It calls the engine's `getKnownSpells` (the `Spellbook.py:75–91` port) now. Pin: `r1975-iwd2-charoverview.test.js`. | `fixed r2106` |
| FA-72 | P3 | `GUIScripts/GUILOAD.js` `openLoadWindow`; `apps/game/gui-window.js` `openLoadList` | `GUILOAD.py:133–137` | "Does loading replace the session?" is upstream's `GemRB.GetView ("GC")` probe — the same one `LoadGamePress` uses to decide whether to show the abandon confirmation. The port took a host `loadReplacesSession` boolean and `apps/game` passed `true` unconditionally, so the pending-load UI state ran even from the main menu, where no `GC` view exists. `openLoadWindow` derives the flag from the view itself; the host member is deleted. Pins: `r2003-iwd2-guiload.test.js`, `r2031-pst-guiload.test.js`, `gui-options.test.js`. | `fixed r2106` |

## 2026-12-08 · r2105 — the console history path and the ini text lived on host bags

| FA-70 | P3 | `GUIScripts/GUIOPTExtra.js`, `GUIScripts/Console.js` `consoleServices`; `boot.js`; `apps/game/gui-window.js` | `GUIOPTExtra.py:110–113`; `Console.cpp:142,152`; `Interface.h:350` | Both values are `core->` state, but the port carried them on host bags: `getIniText` was defined on the boot API and re-exposed by `apps/game`'s `windowServices`, and `gamePath` was forwarded by `consoleServices()` from an `svc` member no facade defined. A bag without the hand-wiring (the engine facade included) therefore read nothing: the console's history path fell back to `"."` and the "Hidden options" pane had no ini text at all. `boot.js` now owns one `readIniText` (engine stream, then the mounted install, `windows-1252`) bound on the facade and shared with the boot API, and the facade carries `gamePath = config.GamePath` (the empty mount root — the platform filesystem is already rooted at the install, which resolves the history file where upstream's `<GamePath>/gemrb_console.txt` lands). The host member is deleted. Pin: `r2066-svc-names.test.js`'s console/ini case on real BG2:EE data. | `fixed r2105` |

## 2026-12-08 · r2104 — CharGen6's overview step asked the bag for a function it had already imported

| FA-69 | P3 | `GUIScripts/CharGen6.js` `openCharGenSkillsOverview`, `onLoad`; `apps/game/random-hero.js` | `CharGen6.py:16–97` (`:97`); `CharGenCommon.py:27–231` | `CharGen6.py:97` ends in `return DisplayOverview ()`, the `CharGenCommon` module function, which `CharGen6.js` already imports — but its body read `svc.displayOverview(6)` and `onLoad` authored that member (`{ ...svc, displayOverview: () => null }` in the host's random-hero flow). Any bag that did not invent the name, the engine facade included, got `undefined` back from the chargen step, and the host stub stood in for the engine seam to suppress the overview (rule 13). The body calls the imported function now; the picks/rebuild half is exported as `resetCharGenSkillPicks(pc, svc)` and the host generator calls that. Pin: `gui-chargen-skills-overview.test.js` observes the step through the window `DisplayOverview` loads and the `Step` var it publishes; `gui-chargen-overview.test.js` keeps driving the overview itself against the real CHU. | `fixed r2104` |

## 2026-12-08 · r2103 — world-map travel asked for a name nobody defines, behind a dead binding

| FA-68 | P1 | `GUIScripts/GUIMACommon.js` `moveToNewArea`; `plugins/GUIScript/GUIScript.js` `CreateMovement`; `boot.js`; `apps/game/gui-window.js` | `GUIMACommon.py:12–57` (`:34`); `GUIScript.cpp:2773–2789`; `Map.cpp:258–354`, `:263`; `Game.js:216`/`:457` | The script read `svc.createMovement`; no facade defines that camelCase name. It went unnoticed because the two bags that reach the module differ: the host's map page binds `windowServices`, which carried a stand-in member calling `eng.createMovement` (so the authored GUIWMAP click worked), while boot's `RunFunction("GUIMA", "OpenTravelWindow", d)` passes the plain facade — that travel pane logged "no CreateMovement seam" and refused every destination. The real binding was dead too: it read `gs.game?.currentArea`, the area-name **string** (`Game.js:216`), where `Game::GetCurrentArea()` is the Map accessor, so every call answered `scriptError("CreateMovement", "no map")`. The law is one module-level function now (feature-selected `CT_WHOLE`/`CT_GO_CLOSER`, `GetCurrentArea()`, the asynchronous `game.services.prepareArea` platform seam with each refusal logged), bound as `CreateMovement`; boot's helper delegates to it and the host's stand-in is deleted. Pin: `gui-guima.test.js` — the harness bag carries the binding name, the no-seam path still logs and stops, the promise branch still defers travel feedback, and the real BG2:EE case travels through the binding with asynchronous ARE preparation. | `fixed r2103` |

## 2026-12-07 · r2102 — the quick-weapon law in the wrong layer, and the two rules it lost

| FA-67 | P2 | `plugins/GUIScript/GUIScript.js` `pressQuickWeapon`; `GUIScripts/ActionsWindow.js`; `boot.js` | `ActionsWindow.py:232`, `:299–302`, `:549–567`; `GUIScript.cpp:3205–3221`, `:10939–10984` | `ActionQWeaponPressed (which, reset = True)` is a **module function** in `ActionsWindow.py`, but the port kept the law in the plugin layer and reached it through a boot host service plus a host member. The copy had drifted from upstream in three ways: it recomputed the current set from `inventory.getEquippedSlot()` + `QuickWeaponSlots.indexOf` instead of `GemRB.GetEquippedQuickSlot (pc, 1)` (`:552`); it ignored the IWD2 `reset` clamp (`:554–556`), so IWD2's main bar could request a set other than the one it presents; and the magic-slot test compared inventory slots instead of upstream's `qs == 38` slot-table row (`:558–559`). The law is back in `ActionsWindow.js` as `actionQWeaponPressed(svc, pc, which, reset = true)` (module level, binding surface passed in — pins without a CHU window), the plugin function and both host seams are deleted, and the magic row now comes from the game's slot table (rule 15; identical on BG2). Two supporting divergences fixed: boot's `GameControlSetTargetMode` dropped the `mode & GA_ACTION` bits from `targetTypes` and ignored the optional filter argument (`GUIScript.cpp:3205–3221`), and the facade carried no `displaymsg`, so a bag-bound `svc.SetEquippedQuickSlot (pc, …)` threw before printing the curse refusal. Pins: `quickslot.test.js` (real BG2 demo data: cursed refusal with the HC string, equip, attack arm with the exact filter word, next press clears), `r1652-wave10-guisc.test.js` (the keymap press still equips set 2 through the real binding). | `fixed r2102` |

## 2026-12-07 · r2101 — the store's transaction bag, and the three lines CloseStoreWindow never ran

| FA-66 | P2 | `GUISTORE.js` (seven pane binders, `openStoreWindow`, `closeStoreWindow`); `boot.js` `openStoreSession`; `apps/game/gui-window.js` | `GUISTORE.py:166–260`, `:111–142`, `:195`; `GUIScript.cpp:7062–7075`; `Interface.cpp:773–776` | The store module's state is **module globals** upstream (`Store`, `Bag`, `inventory_slots`) and `OpenStoreWindow()` takes no arguments; the port threaded a host `session` bag through every pane instead (seven binders read it — three destructured it first, which is why the census saw only four), plus `tab`/`storeRef`, and stood in for two bindings with `leaveStore(ref)`/`reopenInventory()`. Consequences: with no host bag nothing opened at all, the pane was chosen by a host argument instead of `store_buttons[0]`, and `CloseStoreWindow` skipped upstream's `GemRB.LeaveStore ()` (the core store stayed current, so the _next_ store's stock was the previous one's) plus `SetSelectionChangeHandler(None)` and `CloseTopWindow()`. The session is now bound where the engine creates it (`bindStoreSession`), the panes read it (logged ERROR when unbound), and the close path is upstream's body. Pins: the store suites listed in the audit report, including real BG2:EE open/bag/leave flows. | `fixed r2101` |

## 2026-12-07 · r2100 — the IWD2 race lookup that read a facade member nobody defined

| FA-65 | P3 | `iwd2/IDLUCommon.js` `getRace` | `iwd2/IDLUCommon.py:41–46`, `:58`; `CommonTables.py:28` | Upstream reads the `CommonTables.Races` module global; the port fell back to `tables ?? svc.tables ?? null`, and no facade member of that name exists. Every caller that passed no table set — including the module's own `SetupSavingThrows` path (`:58`) — got `null`, so the subrace-packed race row never resolved. The fallback is the port's own `getCommonTables()` again; an explicit argument still wins. Pin: `r1976-idlu-saves-resists.test.js` (globals loaded through `loadCommonTables`, `getRace(svc, 1)` answering with no argument, and a deliberately wrong `svc.tables` losing to the explicit argument). | `fixed r2100` |

## 2026-12-07 · r2099 — the `Gears` argument that every window received

| FA-64 | P3 | `MenuWindow.js` `setupMenuWindowControls` | `MenuWindow.py:81`, `:191–202`; `MessageWindow.py:60`; `iwd2/MessageWindow.py:24`; `pst/MessageWindow.py:74` | `Gears` is a **parameter** of `SetupMenuWindowControls`, not a module global. The port asked `svc.gears ?? true`, so all three call sites behaved like `Gears = 1`: PST's option pane built the pause/clock button upstream never creates there and its rest button took the gears control id. The parameter is back (`gears = false`), the two MessageWindow sites pass `true`, and PST passes nothing — upstream's own values. Pin: `gui-hud.test.js` carries a throwing `gears` getter (a re-added facade read fails) and keeps asserting the BG2 sidebar's clock dial, which only exists under `Gears = 1`. | `fixed r2099` |

## 2026-12-07 · r2098 — the Dual Class button that was never pressable

| FA-63 | P2 | `GUIREC.js` `updateRecordsWindow`; `GUICommon.js` | `GUIREC.py:101`; `GUICommon.py:545–642`; `racedata`/`dualclas`/`abdcscrq`/`abdcdsrq`; `core/DualClass.js` | `GUIREC.py:101` is `GUICommon.CanDualClass (pc)` — a module call. The port asked an invented `svc.canDualClass`, which nothing bound, so the records page's control 0 was built from `undefined` and was **DISABLED on every boot**: no player could begin a dual-class from the records screen. `GUICommon.js` now carries the module function again, delegating to the single copy of the rule in `core/DualClass.js` and feeding it the actor table set through a per-game-data `WeakMap` memo, with a logged WARNING (not upstream's FATAL) when the game data has no `classes.2da`. Pin: `gui-records.test.js`'s real BG2:EE boot raises the PC's stats to the `abdcscrq`/`abdcdsrq` minimums, proves `eng.canDualClass(pc).can === true` and the button UNPRESSED, and no longer supplies a fake member; `r1652-wave10-effects.test.js` keeps the core rule pinned. | `fixed r2098` |

## 2026-12-07 · r2097 — an action handed to the trigger evaluator, and the dialog item that never spoke

| FA-62 | P2 | `InventoryCommon.js` `dialogItemWindow`; `apps/game/gui-window.js` window services | `InventoryCommon.py:960–968`; `GUIScript.cpp:7878–7899`; `GameScript.cpp:1994–2018` | Talking to an item is `GemRB.ExecuteString ("StartDialogOverride(\"…\",Myself,0,0,1)", pc)` — the binding's second argument is the _sender_. The port asked an invented `svc.executeStringForActor(pc, text)`, and the host's stand-ins for it and for `executeString` both called `eng.evaluateString(sender, text)`, the **trigger** evaluator: every action routed through the host's window services was parsed as a condition and executed nothing — the item-dialog press above all, so a talking item stayed silent. The site now calls the facade's `ExecuteString(text, pc)` (logged ERROR when a host has none), and both host members are deleted so the engine's action law is the only path. Pin: `gui-item-description.test.js` (the exact string plus the PC as sender, so `Myself` resolves to that actor), `r1887-item-info-window.test.js`. | `fixed r2097` |

## 2026-12-07 · r2096 — the journal edit that never closed the editor

| FA-61 | P3 | `boot.js` `guiScriptSvc()`; `GUIJRNL.js` `addUserEntry` | `GUIJRNL.py:144–177`, `:220–222`; `GUIScript.cpp:5104–5108`; decisions 2026-12-06 (the documented extension) | The personal-note editor's Done handler edits an existing note through the port-only `updateJournalNote` law (upstream leaves that flow as a TODO: "too annoying to implement"). The engine half was ported and pinned, and `boot.js` exposed it — on the host-facing `guiScript` object. The GUI scripts read `guiScriptSvc()`, which did **not** carry it, so `svc.updateJournalNote` was `undefined`; the handler's `!svc.updateJournalNote?.(…)` then took its refusal branch: "Could not update journal note", the editor stayed open, and the edit was lost. Any host that did not fake the member behaved the same. The binding now sits on the facade with the same TLK override seam, so Done writes the note and closes. Pin: `gui-journal.test.js` drives the whole flow (seed, edit, Done), and its fakes keep the override-table contract `strRef === INVALID` → allocate, an existing override ref → update in place. | `fixed r2096` |

## 2026-12-07 · r2095 — armour swapped mid-fight, and the race title that resolved to nothing

| FA-60 | P2 | `InventoryCommon.js` `onDragItem`; `GUICommonWindows.js` `getActorRaceTitle` | `InventoryCommon.py:92`; `GUICommonWindows.py:68`; `GUICommon.py:249–261`; `GUIScript.cpp:7930–7944` | (1) The armour-switch refusal asked `svc.inCombat?.()` — no facade member. The web host carried a stand-in (`() => eng.evaluateString("ActuallyInCombat()")`), so the bug was invisible in the browser and real everywhere else: on a headless/CLI/harness boot the check was `undefined`, so **armour could be swapped mid-fight** and the AC silently changed under the player. Upstream asks `GemRB.EvaluateString ("ActuallyInCombat()", True)`; the site now asks the facade's `EvaluateString` (logged ERROR when a host has none) and the host stand-in is deleted. (2) `getActorRaceTitle` asked `svc.getRaceRowName` — again nothing: upstream is `GUICommon.GetRaceRowName (actor)`, a module call, so every IWD2 race title resolved through the empty-string row. It now calls the port's canonical `getRaceRowName` with the IWD2 flag and facade the subrace branch needs. Pins: `r1884-dragitem-laws.test.js` / `gui-inventory.test.js` / `r1889-amount-window.test.js` assert the exact trigger text (a drifted call fails), `gui-common-windows.test.js` resolves the title through a real `racetext` table with its `ID` column. | `fixed r2095` |

## 2026-12-07 · r2094 — the game control that was a facade bag, not a view

| FA-59 | P2 | `GUICommonWindows.js` `portraitButtonOnPress`; `Container.js` `openContainerWindow`; `GUICommon.js` | `GUICommonWindows.py:319`; `Container.py:128`; `GUICommon.py:770`; `Interface.cpp:701–710`; `GUIScript.cpp:3231–3241`; `View.cpp:673–684` | Upstream's game control is a **view** the interface aliases into the scripting group `"GC"` (`Interface::StartGameControl`: `viewAddAlias(target, "GC", 0)`), pinned once as `GameControl = GUIClasses.GView(ID=0, SCRIPT_GROUP="GC")` — not a `GemRB.*` binding. The port had invented `svc.gameControl` as a facade bag and read it at two sites, so both fell through to their `??` fallbacks: (1) the loot window's event proxy stayed `null`, and a proxied view is what forwards keys/clicks to the control (`View.cpp:673–684`), so the party could not be walked or acted with while looting; (2) `portraitButtonOnPress` read `TARGET_MODE_NONE` unconditionally, so with a spell/item armed a portrait press **selected** the PC instead of casting/using on them. `GUICommon.js` now exports `gameControlView()` = `getScriptingView("GC", 0)` (the port's stand-in for the module global, resolved per call like Python's module attribute), the container assigns that proxy, and the portrait press asks the real bound `gameControlGetTargetMode` (`GUIScript.cpp:3231–3241`) with a logged ERROR when a host omits it. Pins: `gui-container.test.js` (the proxy _is_ a real `View` aliased as `"GC"`, so the assertion cannot pass on two nulls), `gui-common-windows.test.js` (each portrait button under each target mode), `r2066-svc-names.test.js` (census 22 names). | `fixed r2094` |

## 2026-12-07 · r2093 — the bag that could never open, and the resref the Function word read

| FA-58 | P2 | `GUISTORE.js` `isContainer`; `InventoryCommon.js` `itemFunction` | `GUISTORE.py:174`, `:1148`, `:1694`; `GUIScript.cpp:9197–9206`; `Item.js:195` | Two defects behind one invented name. (1) `isContainer` asked `svc.storeExists(item.Name)` — a facade member no boot defines, so `canOpenBag` was always false and **no bag could be opened from the shop pane on a real boot**; upstream's test is `Item['Function'] & ITM_F_CONTAINER`, and that word is computed inside `GemRB.GetItem`. (2) Wiring the canonical `itemFunction` exposed the second: it asked `gamedata->Exists` with `item.ItemResRef`, but an engine Item carries its own resref as `Name` (`ItemResRef` is the slot field), so **CAN_STUFF had never been set for any real item** — the existing pin only passed because its fake authored `ItemResRef`. `itemFunction` now takes upstream's resref (defaulting to the Item's own `Name`) and `isContainer` asks it. Also removed: the invented `svc.inventoryMode` override, deleted in favour of upstream's `Inventory = GemRB.GetView("WIN_INV") is not None` at all three sites (the two fixtures that authored it now answer the alias lookup). Pins: `r1920-store-mode-flags.test.js` (a refused bag row is DISABLED without a `.sto`, UNPRESSED with one), `r1666-wave10-guis2-1-bag.test.js` (real CAN_STUFF wiring), `gui-item-description.test.js` (the fake now carries `Name`, as the engine does), `gui-inventory.test.js` (real BG2:EE BAG06 opens). | `fixed r2093` |

## 2026-12-07 · r2092 — the death window's Load button never quit the session

| FA-57 | P2 | `GUIWORLD.js` `LoadPress`; `GUIOPT.js` `LoadGamePress` | `GUIWORLD.py:149–152`; `GUIOPT.py:453–455`; `Interface.cpp:4238–4242`; `Interface.cpp:821–838` | Both upstream bodies are bare hand-offs — `GemRB.QuitGame(); GemRB.SetNextScript("GUILOAD")` for the death window, `GemRB.SetNextScript("GUILOAD")` for the options page. The port read an invented `svc.openLoadWindow` first and only fell back to the pair, so the authored buttons opened the host's list _without_ QF_CHANGESCRIPT and the death window never quit the dead session (its branch `return`ed before `QuitGame`). Both bodies are upstream's again; the host's own HUD toolbar Load member stays as host API. Pin: `gui-deathwindow.test.js` (order + a throwing getter), `gui-options.test.js`. Host consequences, both faithful: the authored load list now arrives through QF_CHANGESCRIPT, so `apps/game`'s HUD test pumps one Main frame (`Interface.cpp:889–893`) instead of expecting a synchronous hand-off; the death window's Load closes the window stack (QuitGame runs first) and the list opens over it; and `getTopPage()` now projects the page from the window's scripting group when the engine — not a host action — opened the page. The fixture's save list is fed through `SaveGameIterator` (the source `GemRB.GetSaveGames` reads), not a host override. | `fixed r2092` |

## 2026-12-07 · r2091 — three upstream module calls the port had flattened onto the facade

The `svc.*` census (`docs/engine/archive/audits/audit-svc-names-r2066.md`) names read off the facade that no
binding defines. These three are Python **module** calls (`GUICommonWindows.CloseTopWindow`,
`Button.SetBAM`, `Button.SetSprites`), so no `GemRB.*` binding exists for them either — the port
invented a facade member instead, and each invention also changed the law behind it.

| FA-54 | P2 | `MenuWindow.js` (2 sites) | `MenuWindow.py:93,308`; `GUICommonWindows.py:130–136`; `Interface.cpp:1959–1967` | `RestPress` and the Esc button read `svc.closeTopWindow?.()` — a facade name nothing defines, so on a real boot Rest never closed the open top window and the optional call made the miss silent (rule 12). Upstream calls the module function `GUICommonWindows.CloseTopWindow`, which the port already owns and exports (`closeTopWindow(svc)`, closing only a `WIN_TOP` that `HasFocus`, then `UpdateClock`). The two sites now call it; the MenuWindow↔GUICommonWindows import cycle is upstream's own `import GUICommonWindows`. Pin: `r1876-portrait-branches.test.js` (the Rest action closes an aliased, focused `WIN_TOP`), `r1879-topwindow-lifecycle.test.js`. | `fixed r2091` |
| FA-55 | P3 | `PortraitWindow.js` (1 site), `LUProfsSelection.js` (2 sites) | `PortraitWindow.py:69`; `LUProfsSelection.py:365`; `GUIClasses.py:343–344`; `GUIScript.cpp:2386–2419` | Two art seams read a facade `getAnimationFactory` and then hand-picked a frame: the IWD2 hp bar did `barAnim.getFrame(band, 0)` where upstream is `hpBar.SetBAM("GUIHITPT", band, 0)` — the severity band is the **cycle**, and `Button.SetBAM` is `SetPicture(GetSprite(resref, pal, cycle, frame))`; and every proficiency star did `getFrame(0, 0)` into four `setImage` calls where upstream is `Star.SetSprites("GUIPFC", 0,0,0,0,0)`, i.e. `GemRB.Button_SetSprites` (`:2386–2419`), which resolves the BAM per button and logs its own missing-resource error. Both now go through the ported bindings (`setBAM`/`setSprites`), the star's pre-check goes away (upstream calls unconditionally), and the missing-art warning survives on the `!hpBar.picture` result (rule 12). Pins: `r1876-portrait-branches.test.js` (GUIHITPT resolved as cycle = band, frame 0), `r1908-profs-offset.test.js` (one GUIPFC frame into all four states). | `fixed r2091` |
| FA-56 | P2 | `GUICommonWindows.js` (1 site), `apps/game/gui-window.js` | `GUICommonWindows.py:288–291`; `GUIScript.cpp:13245`; `Interface.cpp:1959–1967` | `OpenInventoryWindowClick` read `svc.openInventoryWindow()` — a host-bag member, so a headless boot's portrait right-click did nothing, and on the web host it always opened BG2's inventory even under PST (whose `GUIINV` is `pst/GUIINV.py`). Upstream is `import GUIINV; GUIINV.OpenInventoryWindow ()`, resolved by `sys.path` order: the game's own directory before the shared one, which the port mirrors in `resolveGuiScriptModule`. A static `./GUIINV.js` import is wrong in a _shared_ module (it would pin every game to BG2), so the click now dispatches through `RunFunction` — the same resolution, the same argument-less facade binding. The host `hudServices.openInventoryWindow` seam is deleted (rule 13). Pins: `r1881-guicommonwindows-tail.test.js` (a throwing getter proves no facade read; the dispatch is `("GUIINV","OpenInventoryWindow")`), `gui-hud.test.js` (the right-click dispatches it on a real BG2:EE boot). | `fixed r2091` |

## 2026-12-07 · r2083 — a live-play report: the camera flies off and the world goes black after a fight crit

Found in live play (owner report: "in fight when enemy dies camera is moved to some random
position — all is black until you click on a hero portrait"). Reproduced in the real host
(`?game=/game&debug=1&area=AR0300`, three real mephits with their BCS scripts): at ~13 s the
camera jittered ±10 px for four frames and then became exactly `(-1,-1)`, and the world
raster stayed black until a portrait click re-centred it.

| FA-44 | P0 | `core/GlobalTimer.js` `setMoveViewPort`/`doStep`/`setScreenShake` | `GlobalTimer.cpp:43–60,62–104,258–270`; `Region.h:49–52`; `Projectile.cpp:413–416` | GemRB keeps **copies** of the camera while it pans and shakes it: `currentVP = gc->Viewport()` (:46, :104, :266 — a `Region` copy), `goal = gc->Viewport().origin` (:88 — a `Point` copy), `Point shakeP = gc->Viewport().origin` (:99 — a copy). The port assigned the live `gc.viewport` Region and its live `origin` Point, so `goal` aliased the camera itself. `DoStep`'s own `MoveViewportTo(currentVP.origin, false)` therefore always looked "already there" and returned false (`GameControl.cpp:1733`, the "we have moved as close to the goal as possible" limb), which runs `goal = gc->Viewport().origin` — and the next `DoStep` early-return then did `goal.Invalidate()`, writing the invalid sentinel `(-1,-1)` **into the viewport**. The reachable trigger in real play is the critical-hit screen shake (`Actor.cpp:11762` sets `attackProjectile.Shake = 10`; `Projectile::Payload` calls `SetScreenShake(Point(Shake, Shake), Shake)`), so the first crit of a fight blanked the map. The shake path also mutated the live origin in place (`shakeP.x += rnd.x`), bypassing `MoveViewportUnlockedTo` (no listener-position update) and corrupting the panorama snapshot. All four sites now copy exactly like the C++ value types; the shake goes through `MoveViewportUnlockedTo` again and the camera returns to its pre-shake spot. Pin: `globaltimer-viewport-aliasing.test.js` (5, red on the old code with `actual {x:-1,y:-1}`). | `fixed r2083` |

## 2026-12-07 · r2085 — the inventory repaint is a host seam, not a facade member (`fixed`)

| FA-46 | P2 | `InventoryCommon.js` (7 sites), `apps/game/gui-window.js` | `InventoryCommon.py:45–62,64–78,161–171`; `Interface.cpp:676–805` | Upstream has no `GemRB.Refresh`: `Interface::HandleEvents` refreshes the HUD through `EF_*` flags (`PortraitWindow.UpdatePortraitWindow`, `ActionsWindow.UpdateActionsWindow`) and `DrawWindows` repaints every window each frame, so the drop handlers simply `return`. The port's interim CHU layer cannot see a frame and needs telling when a drop changed the page, so it read `svc.refresh` — a facade name no script owner defines, therefore `undefined` on a real boot and a silent no-op. It is now the module-level `setInventoryRefreshHandler` (the same shape as `GUICommonWindows`' `setSelectionChangeHandler`), registered once by the host, with a one-time log when nobody installed one (rule 12). Pin: `r2085-inventory-refresh-handler.test.js`. | `fixed r2085` |

## 2026-12-07 · r2084 — the version label reads a name upstream never defines (`deviation`)

| FA-45 | P3 | `Start2.js`, `iwd2/Start.js`, `iwd2/Options.js`, `pst/Start.js`, `pst/GUIOPT.js`, `core/InterfaceConfig.js` | `GUIScript.cpp:13204`; `InterfaceConfig.h:18–20`; `GUIOPT.py:75` | The GUIScript module registers exactly one version constant, `GEMRB_VERSION` (`PyModule_AddStringConstant(pGemRB, "GEMRB_VERSION", GEMRB_STRING)`), whose value is `"GemRB v" VERSION_GEMRB`. Every script that shows the engine version reads `GemRB.Version` instead (`bg2/Start.py:46,82,148`, `Start2.py:43`, `StartOpt.py:26`, `GUIOPT.py:75`, `pst/Start.py:33`, `iwd2/Start.py:56`, `iwd2/Options.py:26`) — a name the module does not define, so upstream raises `AttributeError` at that line and its version labels stay empty (and, on PST's `OnLoad`, the rest of the function never runs). The port had invented `svc.version`; r2083 publishes the constant that exists (`VERSION_GEMRB = "0.9.5-git"` from the pinned checkout, `GEMRB_VERSION = "GemRB v0.9.5-git"`) and the eight sites read it. **Deviation, recorded in decisions.md:** the label fills instead of staying empty. | `fixed r2084` |

## 2026-12-07 · r2082 — the HUD panes are view aliases, not facade properties (`fixed`)

The window-global family: six names (`optionsWin`, `portraitWin`, `actionsWin`, `helpControl`,
`pack`, `onPaneChange`, 33 sites) that the port invented where upstream reads `GemRB.GetView`.

| FA-42 | P2 | `MessageWindow.js` (25 sites), `GUIOPTControls.js` (4) | `MessageWindow.py:81–82,144–152,222–225`; `GUIOPTControls.py:36,88,159` | Upstream never holds the side panes in a facade property: `OnLoad` creates them (`:44–63`) and every later read is `GemRB.GetView("OPTWIN"/"ACTWIN"/"PORTWIN")`, with the minimize toggle comparing **window ids** (`:144`) and the clock living at `GetView("ACTWIN").GetControl(62)`. The port read `svc.optionsWin`/`portraitWin`/`actionsWin`, none of which any facade defines, so the side panes never minimized, the action-bar clock never toggled, and the options help never wrote a word. The panes now arrive as `bindMessageWindow`'s third argument — the port's stand-in for the windows upstream _creates_ — while every runtime read goes through `svc.GetView(...)`; `svc.pack` became `getWindowPack()` (`GUICommon.GetWindowPack()`, `:88–90`) and the host's repaint hook moved into the same argument (`onPaneChange`). Pin: `r2082-window-alias-globals.test.js` WIN-1/2. | `fixed r2082` |
| FA-43 | P2 | `GUIOPT.js` (6 pages) | `GUIOPT.py:138,214,248,300,349,386`; `GUIOPTControls.py:133–141` | Each options page's first statement after `LoadWindow` is `OptHelpText(<textarea>, <default strref>)`, which writes the default **and aliases the textarea `OPTHELP`** (`:139`) — that alias is how the sub-pages find it again (`:36`, `:88`, `:159`). The port instead smuggled the bare control id into its helper bag (`{...svc, helpControl: 40}`), so the alias was never registered on a page opened through `GUIOPT.js` and the helpers had to be told the id. The six pages now call `optHelpText` at upstream's own line numbers and the helpers read the alias. Pin: `r2082-window-alias-globals.test.js` WIN-3. | `fixed r2082` |

## 2026-12-07 · r2081 — the message pane's background law, and three seams that answered nothing (`fixed`)

`getBackgroundSprite`'s round. Five defects, all on the same binding chain: the port's invented
lookup answered the wrong question, the ported `GetSprite` only knew BAMs, the binding had no seam to
call, the gradient table was missing, and a sprite copy shared its format object.

| FA-37 | P2 | `MessageWindow.js` `mwBG`, `setMWSize` (2 sites), `TextScreen.js` (2 sites) | `MessageWindow.py:108,117–118,174`; `GUIScript.cpp:2252–2263,3380–3395` | `MWinBG` asks `GemRB.HasResource(bg, RES_MOS)` and `GemRB.GetSprite(bg, -1, 0, 0, 1)["h"]`; the port read an invented `svc.getBackgroundSprite(name)` instead. On a real boot that name is undefined, so `setMWSize` threw a `TypeError` the moment the pane changed size, and the pane never resized. The picture half has its own law: `SetBackground(resref)` / `SetPicture(resref)` resolve through `SpriteFromPy` (`PythonConversions.cpp:94–107`). Fixed by reading the binding names — `hasResource(name, RES.RES_MOS)`, `getSprite(name, -1, 0, 0, 1)?.h` — and by routing the two picture paths through the ported `spriteFromPy`/`viewSetBackground`. Pin: `r2081-messagewindow-background.test.js` MWBG-1/2/4/6. | `fixed r2081` |
| FA-38 | P2 | `GUIScript.js` `getSprite` | `GUIScript.cpp:3519–3563` | The ported `GetSprite` answered `gameData.getBAMSprite(...)` only. Upstream tries the BAM factory and then `SpriteFromPy` (`:3533`), which is what makes a MOS/BMP a picture at all, and the fifth argument (`size`, `:3534–3541`) makes it answer the _image's_ dimensions — the only way `MessageWindow.py:118` can size the pane. Neither existed, and the `palidx >= 0` branch was a logged no-op. Fixed: BAM → `SpriteFromPy` (with the `Size*` out-parameter `spriteFromPy` now fills) → `{w,h}` for the size flag → `applyGradient` for palette entries 4..15 (`:3555–3562`), aborting like `ABORT_IF_NULL(pal)` when the frame has no palette. Pin: MWBG-1/5. | `fixed r2081` |
| FA-39 | P1 | `boot.js` GUI-script facade | `GUIScript.js:4597–4605,4619–4631`; `GUIScript.cpp:3501–3563` | `PY_BINDINGS.GetSprite: "getSprite"` had no camel seam on the facade, so `installPythonBindings`' wrapper took the `callAlias` branch and resolved `svc.getSprite === undefined` — every `GemRB.GetSprite` call from a script hit the "the facade has no 'getSprite' seam; the call does nothing" log and returned undefined. (`pst/PortraitWindow.js` dodged it only because it imports the helper directly.) Fixed with a `getSprite` **method** seam — `callAlias` does `fn.apply(svc, args)`, so an arrow reading `gs` first would take the resref as the facade. Pin: MWBG-3. | `fixed r2081` |
| FA-40 | P2 | `boot.js` GUI-script facade `getPalette16` | `Interface.h:400`; `GUIScript.cpp:3558–3561` | `setBAM`'s Forma palette reads `gs.getPalette16?.(pal)` and `GetSprite`'s gradient needs the same table, but the GUI-script facade never defined the seam (it existed on the fx bag only). Both paths read `undefined` and skipped the recolour with no log at all. Fixed with the `getPalette16` seam over `palettes16At` (the interface's out-of-range → palette 0 rule). Pin: MWBG-5. | `fixed r2081` |
| FA-41 | P1 | `Sprite2D.copy()` (`core/Sprite2D.js`), `PixelFormat` (`core/Video/Pixels.js`) | `Sprite2D.cpp:45–49,100–112`; `Sprite2D.h:94` | The copy constructor takes `obj.format` **by value**, so a copy owns its own `PixelFormat` and `SetPalette` on it cannot touch the source. The port passed `this.format` by reference, so `sprite.copy(); copy.setPalette(...)` — exactly what the Forma gradient and the new `GetSprite` gradient do — rewrote the **cached** sprite's palette in place. Every later draw of that BAM then used the recoloured palette. Fixed by `PixelFormat.copy()` and `Sprite2D.copy()` cloning the format (and carrying upstream's `freePixels = false`). Pin: MWBG-5's source-palette snapshot. | `fixed r2081` |

## 2026-12-07 · r2080 — `GetSlotItem`'s two index spaces, and the dict shape it never had (`fixed`)

FA-35's round. `GetSlots` answers slot-table ROWS, the inventory is keyed by slot ID, and the binding
between them is `core->QuerySlot`; the port's facade seam skipped it and returned the wrong type.

| FA-35 | P2 | `boot.js` `getSlotItem` seam; 3 script sites | `GUIScript.cpp:8837–8880` (`:8851`), `Interface.cpp:2813–2819` | `GemRB.GetSlotItem(globalID, idx[, translated])` translates `idx` through `core->QuerySlot` unless `translated` is set (`:8851`), because `GemRB.GetSlots` answers slot-table ROWS (`:9029`) while the inventory is keyed by slot ID. The port's facade seam passed its argument straight to `inventory.getSlotItem`, i.e. it always behaved as `translated=1`, and real BG2:EE data separates the spaces for essentially every row (39 rows; row 0 → id 10, row 22 → id 18). Fixed by routing the seam through the already-ported `GUIScript.js` `getSlotItem` (row→id translation, GET_ACTOR_GLOBAL id law, `translated` flag) — the round also had to make the seam a _method_: `installPythonBindings`' `callAlias` does `fn.apply(svc, args)`, so a `(gs, …)`-shaped arrow read the global id as the facade. Pin: `r2080-svc-getslotitem.test.js`. | `fixed r2080` |
| FA-36 | P2 | `GUIScript.js` `getSlotItem`, `itemDict` | `GUIScript.cpp:8862–8872` | The same binding answered the raw `CREItem` instead of upstream's dictionary, and the dict it built in the engine helper omitted `LauncherSlot` (`:8855–8858`, the ranged weapon's ammo slot via `Inventory::FindSlotRangedWeapon`, reset to 0 when it is the fist slot). `iwd2/GUIREC.js`'s `weaponOfHand` reads `slotItem.ItemResRef`/`.Flags` and `GUICommonWindows` reads `.ItemResRef`, so the shape happened to be tolerable — but a script reading `Usages0`/`Header`/`LauncherSlot` (the iwd2 weapon pane's ammo line) got nothing. Fixed by completing the dict: `ItemResRef`, `Usages0–2`, `Flags`, `Slot` (the index as passed), `Header` (`PCStats->GetHeaderForSlot`), `LauncherSlot`. Pin: `r2080-svc-getslotitem.test.js` SLOTITEM-3. | `fixed r2080` |

## 2026-12-07 · r2079 — the store's backpack accessor did not exist, and rows are not ids (`fixed` / one `open`)

FA-23 slice 12 took the last store-side unbound name. It also surfaced a second, larger law the port
had never written down.

| FA-34 | P1 | `GUIScripts/GUISTORE.js:417,606,793,1178` | `GUIScript.cpp:8993–9050`; `GUISTORE.py:451,524,616,1239` | The shopping, identify and steal windows all read `svc.getBackpack()` — a name no facade defines — so a real boot threw a `TypeError` on every store refresh. Upstream calls `GemRB.GetSlots(pc, SLOT_INVENTORY[, flag])`: `:451` filled (the party column), `:1239` `-1` (the empty rows behind the bag button), `:524` identify and `:616` steal. The port's callers had drifted apart (two wanted filled, one empty, one both). Restored verbatim; the binding also gained GET_ACTOR_GLOBAL's id law, so a party slot, a global id and a live actor all resolve. Fixed by `GetSlots` + a row→id translation at the store boundary. Pin: `r2079-svc-getslots.test.js`. | `fixed r2079` |
| FA-35 | P2 | `boot.js` `getSlotItem` seam; every `svc.GetSlotItem` caller | `GUIScript.cpp:8837–8858` | `GemRB.GetSlotItem(globalID, idx[, translated])` **translates** `idx` through `core->QuerySlot` unless `translated` is set (`:8851`), because `GemRB.GetSlots` answers slot-table ROWS (`:9029` pushes the loop index) while the inventory is keyed by slot ID. The port's seam passes its argument straight to `inventory.getSlotItem`, i.e. it always behaves as `translated=1`. With real BG2:EE data the two spaces differ for every row (39 rows, e.g. row 0 → id 10, row 22 → id 18), so any ported script that hands a GetSlots row to `GetSlotItem` reads the wrong slot. r2079 worked around it at the four store sites with an explicit `querySlot` translation; the seam itself and the rest of the call sites need their own round (which worlds each site speaks). | `fixed r2080` |

## 2026-12-07 · r2078 — verified clean: the 79 camel token readings

**No finding.** The GUI scripts' token reads were spelled five ways on five receivers (`svc.setToken`
48, `services.setToken` 11, `svc.gs.setToken` 3, `svcInner.setToken` 1, `svc.getToken` 16) while
upstream only has `GemRB.SetToken`/`GemRB.GetToken`. A live probe (`gs.setToken` → the same
`Interface` dictionary) shows the three `svc.gs.*` sites were _not_ writing somewhere else, so the
sweep is rule-11 consistency, not a behaviour fix. Recorded here so the area is not re-audited as a
suspected defect. Pin: `r2078-svc-token-spellings.test.js`.

## 2026-12-07 · r2077 — the clock's date law lived in the host (`fixed`)

FA-23 slice 11. `Clock.py` imports `GUICommon`; the port asked the host instead, so a headless boot
never refreshed the date tokens and the host's version did extra work on the side.

| FA-33 | P2 | `GUIScripts/Clock.js:66`; `GUICommon.js` (`setCurrentDateTokens`, `setGamedaysAndHourToken`); `apps/game/gui-window.js` | `Clock.py:48–51`; `GUICommon.py:117–131,682–716`; `GUIScript.cpp:4775–4782,3909–3922` | `Clock.py:48–51` refreshes the dial's tooltip tokens by calling the **module** function `GUICommon.SetGamedaysAndHourToken()`. The port's `Clock.js` called `svc.setGamedaysAndHourToken?.()` instead — a host-bag name no facade defines — so the law sat in `apps/game/gui-window.js` and every headless boot left the clock tooltip's `<GAMEDAYS>`/`<HOUR>` unsubstituted; the host version also ran a party-date `setCurrentDateTokens(pc.PCStats, …)` write as a side effect of a clock refresh, which upstream never does. The two helpers themselves took a `(game, time, getString)` back channel instead of the facade, and two GUI scripts read a fabricated `svc.time`. Fixed by making both helpers facade-shaped (`GetGameTime()` in seconds, `SetToken`, `getString`) with a logged refusal when a seam is missing, importing the ported function in `Clock.js`, and deleting the host seam and its bag entry. Pin: `r2077-clock-date-tokens.test.js`. | `fixed r2077` |

## 2026-12-07 · r2076 — nineteen token writes behind an `?.` (`fixed`)

FA-23 slice 10. The GUI scripts wrote TLK tokens through a dictionary accessor that no binding
provides, so every write vanished on a real boot.

| FA-32 | P2 | `GUIScripts/GUIREC.js` (15 writes), `GUIRECCommon.js`, `LUHLASelection.js`, `LUSpellSelection.js`; `boot.js` `setToken` | `GUIScript.cpp:3909–3922`; `GUIREC.py:291,316–323,346–354,364–390`; `GUIRECCommon.py:577`; `bg2/LUHLASelection.py:181`; `LUSpellSelection.py:372,476` | Upstream writes tokens with `GemRB.SetToken(name, value)` and reads them back through `GetToken`; there is **no** `GetTokenDictionary` binding (`Interface::GetTokenDictionary`, `Interface.cpp:2016–2019`, is C++-internal). Four scripts nevertheless read `svc.getTokenDictionary?.()` — `undefined` on a real boot — and `?.()` swallowed the failure, so all 19 token writes were no-ops: the records sheet's `CLASS`/`LEVEL`/`EXPERIENCE`/`NEXTLEVEL` header, the priest bonus-slot `SPELLLEVEL`, the HLA points counter and the spell picker's `number`/`SPELLLEVEL`. Every string carrying `<CLASS>`/`<LEVEL>`/`<number>` painted the raw token. A second defect sat in the seam itself: the port's `setToken` stringified `null` into `"null"`, while upstream's `Py_None` arm **erases** the entry (`:3915–3917`). Fixed by calling `svc.SetToken` at the four sites and routing both facade bags through one `setTokenSeam` that honours the None arm. Pin: `r2076-svc-settoken.test.js`. | `fixed r2076` |

## 2026-12-07 · r2075 — one binding, three spellings: the offhand line and the style AC (`fixed`)

FA-23 slice 9. `GetCombatDetails` was reachable under three names, and the two callers that read the
camel one lost their whole report.

| FA-31 | P2 | `GUIScripts/GUIREC.js:555,758`; `GUIScripts/GUICommon.js:208` (`getACStyleBonus`) | `GUIScript.cpp:12089–12179`; `GUIREC.py:257,429`; `GUICommon.py:778–791` | `GemRB.GetCombatDetails(globalID, leftOrRight)` (`GUIScript.cpp:12089–12179`) is one binding returning the AC/`ToHitStats`/`DamageStats`/`Style` report, and the port read it under **three** names: `svc.GetCombatDetails` (the installed binding), `svc.getCombatDetails` (removed at r2070) and `svc.combatDetails` — a spelling that exists nowhere upstream. The three surviving sites are upstream's three uses: the records sheet (`GUIREC.py:257`), the dual-wield offhand "to hit" row (`GUIREC.py:429`) and `GetACStyleBonus` (`GUICommon.py:783`, reading `Style % 1000` / `// 1000` against `stylbonu.2da`). On a real boot each read `undefined`: the offhand row silently fell back to the main-hand total (`?? { Total: tohit.Total }`) and the weapon-style AC bonus was always `0` — upstream's `if not cdet: return 0` arm, meant for a dead actor. Fixed by calling `svc.GetCombatDetails` at all three; `getACStyleBonus` takes the lookup as a parameter so the port mirror's `GUICommon.py` shape (the law is handed in, not reached for). Pin: `r2075-svc-getcombatdetails.test.js`. | `fixed r2075` |

## 2026-12-07 · r2074 — the level-up icon had three shapes and no law (`fixed`)

FA-23 slice 8. The level-up check is script-layer upstream, which is how it ended up invented three
different ways in the port.

| FA-30 | P2 | `GUIScripts/PortraitWindow.js`, `GUIREC.js`, `pst/GUIREC.js` | `LUCommon.py:80–128`; `GUIREC.py:108`; `PortraitWindow.py:338` | Upstream's level-up check is `LUCommon.CanLevelUp(actor)` — a script-layer function returning a **bool**. The port read it as `svc.canLevelUp`, a facade name defined nowhere, and in three different shapes (`Boolean(fn(pc))` in the portrait, a `capability()` probe in GUIREC that tolerates `{can}`, and `fn(pc)?.can` in PST). On a real boot all three were `undefined`, so the level-up icon never appeared and the PST records page never enabled Level Up. Fixed by exposing `canLevelUp(actor) → bool` on the facade over the existing `core/LevelUp.js` port and normalising the three call sites to the bool. |

## 2026-12-07 · r2073 — half of `PlaySound` was missing, so every UI sound index was silent (`fixed`)

FA-23 slice 7. `GemRB.PlaySound` is one binding with two arms; the port had only the ResRef one.

| FA-29 | P2 | `boot.js` `guiScriptSvc` `playSound`; 5 GUI sites | `GUIScript.cpp:3715–3790`; `Audio.cpp` `PlayDefaultSound` | `GemRB.PlaySound` parses an **int** first argument as a defsound.2da row and calls `PlayDefaultSound(index, channel)` (`GUIScript.cpp:3746–3750`), the channel defaulting to GUI (:3743) and resolvable by name (:3747–3749); only a non-int is a sound ResRef. The port's `playSound` seam implemented the ResRef arm alone, and the int arm existed under the invented name `svc.playDefaultSound`, read at five sites and defined nowhere — so the identify sound (`InventoryCommon.py:979,992`), stolen/sold (`GUISTORE.py:1595,1132`) and `DEF_DRUNK` (`:1929`) were all silent. Fixed by implementing both arms on the facade and pointing the five sites at `svc.PlaySound`. |

## 2026-12-07 · r2072 — `svc.getFont` was read 34 times and existed nowhere (`fixed`)

FA-23 slice 6 took the fourth-largest census name. Unlike the others, this one has **no upstream
binding at all**, so the fix is a declared port addition rather than a rename.

| FA-28 | P2 | `GUIScripts/*` (34 sites); `boot.js` `guiScriptSvc` | `GUIScript.cpp:2005,2015,2069,2552–2572,2563`; `GUIClasses.py:154–158,352–355` | Every container/store/spellbook/portrait label is built by the port's `createButtonLabel(button, id, font, text, flags)` (the `GUIClasses.py:352–355` `Button.CreateLabel` port) and handed `svc.getFont("NUMBER")` — a facade name that does not exist, so 34 sites passed `undefined` to the text painter: the labels drew nothing and the PST icon fonts were unset. Upstream never asks for a Font: `core->GetFont` is C++-internal and every binding that takes a font ResRef resolves it itself, because the scripts hand over the _name_ (`Button.SetFont("NUMBER")` → `Control_SetFont`, `Window.CreateLabel(…,"NUMBER",…)` → `CreateView`). Fixed by (a) declaring `getFont` a **port addition** on the facade — `Interface::GetFont` over the fonts.2da map, logged on a miss — for the label helper that needs the object, and (b) moving the five sites that match an upstream `Button.SetFont(...)` call to the real binding: `Container.py:156,165,183`, `PortraitWindow.py:185`, `InventoryCommon.py:1075`. |

## 2026-12-07 · r2071 — the store's shopper law existed, and 17 call sites walked around it (`fixed`)

FA-23 slice 5 removed the last 42 `svc.getPC` reads. Upstream has _one_ definition of
`GetPC()` (`GUISTORE.py:990–1008`) and every other module calls
`GemRB.GameGetSelectedPCSingle()` directly.

| FA-27 | P2 | `GUIScripts/GUISTORE.js` (17 sites), `GUIScripts/*` | `GUISTORE.py:990–1008`; `GUIRECCommon.py:57,123` | The port had already ported `GetPC`'s PC-change law as `storePC()` (r1702 H3) — and then bypassed it: all 17 store-pane reads called `svc.getPC()`, a facade name that does not exist, so the store had **no shopper at all** (`undefined` reached `getSlotItem`, the buy/sell/steal handlers and `GulpDrink`), while the reset law only ran on the two `storePC()`-calling paths. Fixed by routing every store read through `storePC(svc).pc` and the other 25 sites to `svc.GameGetSelectedPCSingle()` (`GUIRECCommon.py:57` etc.). The slice also exposed the reset's _seed_: `openStoreWindow` never cleared `PreviousPC`, so a stale shopper from an earlier store fired a spurious index reset inside `GulpDrink`'s own `GetPC` call and the drink row resolved to `TopIndex + row` on a zeroed `TopIndex` — the tavern's GulpDrink charged the wrong drink. `openStoreWindow` now seeds the shopper (`GUISTORE.py:993–1007`). |

## 2026-12-07 · r2070 — the GUI scripts had two facades, and `RestParty` returned a row name (`fixed`)

Renaming eight more `svc.*` call sites to the upstream spelling (FA-23 slice 4) exposed two defects that
the headless census could not see, because they only appear on the host's own binding path.

| FA-25 | P1 | `apps/game/gui-window.js` (the bag the GUI scripts are bound to) | `installPythonBindings` (`GUIScript.cpp:12810–13136, :13419–13423`) | The host bound the ported GUI scripts to a hand-written camelCase bag, **not** to the engine facade: `svc.RunRestScripts`, `svc.RestParty`, `svc.GetGameTime` and every other upstream name were `undefined` there while the census — which measures `eng.guiScriptSvc()` — stayed green. So each FA-23 rename was a silent `undefined?.()` no-op on the only path a player uses: after r2070's rename the Rest button never ran `RunRestScripts`, so a companion's pre-rest dream script was scheduled away and the ordinary rest ran instead. Fixed by binding the modules to `{ ...eng.guiScriptSvc(), ...hostSeams }`; the hooks bag stays host-only because the facade's own `playMovie`/`runGUIScript` route back into those hooks (`playGameMovie` → hook → `playMovie` → … — rule 21 recursion, caught by the HUD pin). | `fixed r2070` |
| FA-26 | P2 | `plugins/GUIScript/GUIScript.js` `RestParty` | `GUIScript.cpp:11603–11635`; `Game.cpp:1744–1836` | `RestParty`'s `ErrorMsg` was `error.reason` — the `strings.2da` **row name** `Game.canPartyRest` reports internally — instead of a StrRef, so `MenuWindow.py:331`'s `GemRB.DisplayString(info["ErrorMsg"], ColorRed)` and PST's error window (`:321–329`) resolved nothing: a refused rest showed no text at all. Upstream's `*err` is a StrRef (`DisplayMessage::GetStringReference(HCStrings::…)`, or `ieStrRef(fx->Parameter1)` at `:1758`). Fixed by moving boot's `restErrorRef` law into the binding (`restParty` in the GUIScript plugin, with the MayNotRest fallback of `:11611–11617`) and deleting the boot duplicate. |

## 2026-12-07 · r2068 — `SetGlobal` had no variable store (`fixed`)

The `FA-23` slice that renamed `setGlobal`/`getGameVar` to their upstream spellings found the binding behind the name was
not connected: `SetGlobal`'s store lookup found nothing on any boot.

| FA-24 | P2 | `plugins/GUIScript/GUIScript.js` `SetGlobal` | `GSUtils.cpp:1753–1795`; `GUIScript.cpp:4111–4152` | `SetGlobal` looked the variable store up as `gs.getGame?.()?.variables ?? gs.variables` and neither exists — the port keeps it on the script runtime (`ScriptVariables`, `GSUtils.js:2147`). So every `GemRB.SetGlobal` from a GUI script answered the logged refusal "SetGlobal: no variable store" and wrote nothing: the APPEARANCE disguise pair (`InventoryCommon.py:111,148`), PST's Specialist (`GUIREC.py:810`) and the tutorial flag all silently did nothing once a script used the upstream name. Fixed r2068 by exposing `variables` on the facade (`boot.js` `guiScriptSvc`) — the same instance the script engine writes through. | `fixed r2068` |

## 2026-12-07 · r2065 — the shipped IDS binding census (`verified clean`)

r1336 pinned the link _registry_; nothing pinned what stock BG2:EE's own `Action.IDS` / `Trigger.IDS`
/ override table actually binds to through `FindLink` (`GameScript.cpp:1285–1297`). The census had to
be read out of a real boot, because the prefix rule can leave a registered link unbound.

| GS-3 | Stock BG2:EE binds **395 / 472** action slots and **244 / 269** trigger slots, and the only unbindable rows are `37 followpath`, `93 leaveareaname` and `399 applyspellpointres` (the last logged twice — it sits in `Action.IDS` _and_ the override table). All four are upstream parity: the oracle registers `leavearea` (`GameScript.cpp:779`) but no `leaveareaname`, and has no `followpath` / `applyspellpointres` link at all, so its own `strnicmp` prefix compare fails and it prints the same `Couldn't assign function to {}` (`:1443,1498,1550`). No collision (`:1402,1463,1518`), synonym (`:1441,1495,1547`) or "too high, ignoring" (`:1395,1456,1511`) line appears on stock data. The one `message`-level supersede is the port's recorded override and it _is_ live: `Action.IDS` carries `RestParty()` then `RestPartyEx(I:Gold*,I:HPBonus*,I:DisableMovie*)` at id 230, and the bound handler object is the Ex one. | `r2065-script-bindings-census.test.js` (3 tests, real EE boot whose logger keeps `warning`/`error`/**`message`**): exact four-row unbound multiset, ratchet floors 395/244, zero wrong-bind diagnostics, and the sole supersede line plus `rt.actions[230] === actionLinksBatch`'s `restpartyex` handler. Mutation-checked twice — a bogus expected row fails test 1, pointing the identity check at `restparty` fails test 3, and the other tests stay green. | `verified clean` |

## 2026-12-07 · r2064 — the flag-name case bridge pinned, and the verification ratchet turned (`verified clean`)

The GFFlag loader's names and the vendored inis' spellings differ in case for two flags, and only the INI
tag's own case-insensitive map keeps them working — that bridge had no pin. The verification baseline also
still sat at 965 while `--strict` reported 969.

| GFF-5 | The `[resources]` → GFFlags loop (`Interface.cpp:1584–1591`) resolves `HasBeastsINI` / `HasPartyINI` (the vendored spelling) to `GFFlags.HAS_BEASTS_INI` / `HAS_PARTY_INI` (the table's `…Ini` spelling), in either direction, and leaves unnamed flags clear. | `r2064-flag-name-case.test.js` tests 1–2: synthetic INIs in three spellings, plus the real vendored `bg2ee/gemrb.ini` (HAS_EE_EFFECTS on, EnhancedEffects/3EdRules off). | `verified clean` |
| VER-1 | The verification ratchet: `docs/engine/verification-baseline.json` moves 965 → **969 verified / 0 unsupported**, so `npm run check`'s `verify-status --strict` now fails if a pin is lost instead of only hinting. | `node scripts/verify-status.mjs --update-baseline`; `npm run check` green with the new floor (the "improved to 969 … ratchet" hint is gone). | `verified clean` |

## 2026-12-07 · r2063 — the debug-flag law read a seam nothing supplied (`fixed`)

The same family as r2062, one bag further out: a **process static** was turned into a service seam, and
no bag carried it.

| DBG-1 | P3 | `boot.js` mapServices; `core/Map.js:1488,1496`, `core/GUI/MapControl.js:192` | `Map.cpp:2711–2719` (`IsVisible`/`IsExplored`), `MapControl.cpp:151` | Upstream reads the process static `GameControl::DebugFlags` in three places. The port reads `this.services.getDebugFlags?.()` and **nothing supplied it** — not boot, not a host — so `DEBUG_SHOW_FOG_INVISIBLE`/`_UNEXPLORED` never short-circuited `IsVisible`/`IsExplored` and `MapControl::DrawSelf` always drew fog. The static itself is ported and seeded from the INI's `GCDebug` (`Interface.cpp:325`), so the seam was the only gap. Fixed r2063 (`getDebugFlags: () => GameControl.DebugFlags` on `mapServices`, read live, not snapshotted). Pinned on real demo data by `r2063-debug-flags.test.js` (both directions: without the supplier both tests fail). | `fixed r2063` |

## 2026-12-07 · r2062 — three effect seams nothing supplied (`fixed`)

r2060 fixed one seam family (a flag with two shapes). This round asked the same question systematically:
does every `ctx.<name>` the three opcode plugins read exist on the boot's effect context? Three did not —
each one an optional call, so each one a law that silently did nothing (lessons-learned r1708, rule 12).

| FXS-1 | P2 | `boot.js` fxctx / `plugins/FXOpcodes/handlers.js:3545` | `FXOpcodes.cpp:4983` (`fx_play_movie`) | `fxPlayMovie` calls `ctx.playMovie?.(fx.Resource)`; the seam was supplied to the GUIScript façade and to `Game`, never to the effect context — so opcode 0x98 played nothing in **every** game, not just IWD. Fixed r2062 (`fxctx.playMovie = playMovie`), pinned in `r2062-fxctx-seams.test.js`. | `fixed r2062` |
| FXS-2 | P3 | `boot.js` fxctx / `plugins/PSTOpcodes/PSTOpcodes.js:116` | `PSTOpcodes.cpp:1108–1116` (`fx_move_view`) | PST's `MoveView` effect reads `ctx.setMoveViewPort`; the `GameControl` services had it (`timer.setMoveViewPort`), the effect context did not, so the viewport never scrolled (the handler's own rule-12 log was the only trace). Fixed r2062 (`fxctx.setMoveViewPort`), pinned. | `fixed r2062` |
| FXS-3 | P3 | `boot.js` fxctx / `plugins/FXOpcodes/handlers.js:2920` | `FXOpcodes.cpp:4525–4536` (`fx_display_string`, IsVariable) | The variable branch of `fx_display_string` ("you hear a voice", e.g. `mrttaunt.src`) reads the string block's `Sound` through `ctx.getStringBlock`; `displayStringSvc()` supplied that method only to `displayStringCore`'s own callers, never to the effect context — so the branch logged "no GetStringBlock service" and stayed silent instead of playing the taunt audio. Fixed r2062 (`fxctx.getStringBlock` via the TLK's `getStringBlock`). | `fixed r2062` |
| FXS-4 | P3 | `test/r2062-fxctx-seams.test.js` | lessons-learned r1708; rule 12 | The class needed a guard, not three patches: the test now parses every `ctx.<name>` of the three plugin modules (comments stripped) against what boot supplies (`fxctx.NAME =` assignments, the `const fxctx = {…}` and `const fxServices = {…}` literals, the copied-key list) plus each builder's own default context, and fails with the offending `file: ctx.name`. Verified both ways: it fails when a supplied seam is removed, passes at HEAD. | `fixed r2062` |

## 2026-12-07 · r2061 — the opcode surface measured: 354/354 real EE symbols resolve (`verified clean`)

The ledger's `opcodes-iwd2` note already claimed registration parity (r1514) and said what remained was
behavioural depth, not coverage. That claim had no pin on the _real install_ side, so this round measured
it end to end and turned it into one.

| OPS-1 | The three effect plugins against their oracles' `effectnames[]` tables: FXOpcodes 375/375, IWDOpcodes 113/113, PSTOpcodes 25/25 — no missing name, no extra name, and no name claimed by two plugins (513 distinct descriptors in the one registry). | `r2061-opcode-surface.test.js` test 1; diff of `makeEffectDesc(...)` names against `EffectDesc(...)` lines (comments excluded: `PreventAISlowDown`, `IWDOpcodes.cpp:260`, is upstream's own comment-out). | `verified clean` |
| OPS-2 | No ported handler body is orphaned from the registry — the r1650 W10-OPC-5 class (a body ported and pinned, never wrapped into a descriptor). IWDOpcodes 105 `fx_*` bodies, PSTOpcodes 22: all wrapped. | `r2061-opcode-surface.test.js` test 2 (scan: every `function fx_*(` has a `wrap(fx_*)`). | `verified clean` |
| OPS-3 | On the real BG2:EE install, **every one of the 354 `effects.ids` symbols resolves to a registered handler** (0 unresolved), and the registry the game dispatches through answers a real descriptor (`State:Panic`). | `r2061-opcode-surface.test.js` test 3 (boots `_blobs_/Baldur's Gate II Enhanced Edition`; skipped when the data is absent). | `verified clean` |

## 2026-12-07 · r2060 — `UseAsLibrary`: one flag, two shapes, five homes (`fixed`, one `open`)

Read out of the census's `SanitizeItem` row (which turned out to be an instrument artefact, UAL-1).
The interface thread under it found a live seam-shape bug: `core->config.UseAsLibrary` is a `bool`
upstream, and the port delivered it as a **function** on one bag, as **nothing** on three, and as a
`bool` `false` default on the last. Slice report: [`audit-usalibrary-2026-12-07.md`](archive/audits/audit-usalibrary-2026-12-07.md).

| UAL-2 | P1 | `boot.js` `fxServices` / `plugins/FXOpcodes/handlers.js:3682, 5707–5708` | `FXOpcodes.cpp:5901–5911`, `:5319–5341` | `fxServices.useAsLibrary` is `() => Boolean(config.UseAsLibrary)`, and the two handlers test it as a **value** — truthy for every setting. So `Protection:Spell2` (op `0xce`) could never return `FX_ABORT`: a protection whose `Resource` equals its `SourceRef` extended its lifetime on every hit instead of stopping the re-apply. `State:HoldNoIcon`/`HoldNoIcon2/3` returned `FX_APPLIED` for a non-matching IDS without holding, where upstream returns `FX_NOT_APPLIED`. Fixed r2060: the seam is a `bool`; pinned by `r2060-use-as-library.test.js` (both handlers, both modes). | `fixed r2060` |
| UAL-3 | P2 | `boot.js` `actorServices` (absent) → `core/Inventory.js:144,192–193` | `Interface.cpp:3262` | Library mode is the resave tool's guarantee that a save survives a round trip unchanged: `SanitizeCharges` returns early under it. The flag never reached `actorServices`, so the injected default `false` won and a resave would rewrite charge counters (`max(1, Charges)`, the 0-charged-gem hack). Fixed r2060 (`useAsLibrary: Boolean(config.UseAsLibrary)` on the bag; `pc.inventory.svc()` pin on real demo data). | `fixed r2060` |
| UAL-4 | P2 | `boot.js` `mapServices` / game-data services (absent), `core/TileMap.js:237` | `Interface.cpp:3409`; `Map.cpp:1718–1728` | `Map`/`TileMap`/`AREImporter`/`GameData::ResolveRandomItem` read the flag from their own bags and never got it, so every library-mode skip was dead. `TileMap.js:237` compounded it with `?? this.services.config?.UseAsLibrary`, a second home that hid the gap; the fallback is deleted. Fixed r2060. | `fixed r2060` |
| UAL-5 | P3 | `plugins/IWDOpcodes/IWDOpcodes.js:567, :2582`; `test/batch58-iwdopcodes.test.js:522` | `IWDOpcodes.cpp:1074` | The one consumer that _called_ the seam (`ctx.useAsLibrary()`) and the one fixture that supplied the callable shape. Both now read/pass the `bool`, and a scan pin keeps the call form out of `packages/engine/src`. | `fixed r2060` |

## 2026-12-07 · r2059 — the classic data gate: one real regression and two stale pins (`fixed`)

Ran the never-run-this-streak classic gate (`npm run test:data`) — 3 failures. One was a real
regression from r2055's one-encoding law; two were pins that had stopped describing the port.

| ENC-1 | P1 | `core/Strings/StringConversion.js` `recodedStringFromString` | `StringConversion.cpp:94–124` (`RecodedStringFromWideStringBytes` hands every encoding to iconv) | r2055 made a classic install's TLK label `ISO-8859-1` (the `EncodingStruct` default, `StringConversion.h:13–18`), but the writer only recognised the literal spelling `"windows-1252"` and otherwise fell into the mod-256 latin-1 projection — so a saved biography's `œ` (U+0153) became `0x53` `S` and its `—` (U+2014) became `0x14`, and the reload compared `'CSur \x14 from Athkatla…'` with the original. The read side decodes through `TextDecoder`, whose WHATWG canonical name for `ISO-8859-1`/`latin1` IS `windows-1252`, so writer and reader disagreed. Fixed with `canonicalDecoderLabel()` (the decoder's canonical name is the single law, an unknown label is reported once by the caller's existing refusal line); pinned by `r2055-text-encoding-law.test.js` ("the write side decodes by the same canonical label as the read side"). | `fixed r2059` |
| TPK-2 | P3 | `packages/engine/test/bam-font.test.js` | `BAMFontManager`/`FontImporter` — `loadBamFont` returns the unified `Font` | The pin still asserted the pre-unification `fnt.glyphs.size`; `loadBamFont` now returns a `Font` with an `Atlas`, so the assertion could only ever fail once the classic demo font was actually loaded. Re-pinned to `fnt.Atlas.length > 0` + `fnt.getGlyph(65)`. | `fixed r2059` |
| TPK-3 | P3 | `packages/engine/test/boot-scripts.test.js` (thieving self-click) | `GameControl.cpp:2353–2355`, `:2585`, `:1819–1841` | The pin claimed "a self-click does not spend Thieving mode". Upstream's `TryToPick` has no self-checker (`:2353–2355`), and `:2585` calls `ResetTargetMode()` before the switch that queues `PickPockets([-1])` — so a self-click IS a target and does spend the mode. Re-pinned to that law (mode → `None`, one queued action), then the test clears the action and re-enters the mode before the victim click. | `fixed r2059` |
| MG-1 | P3 | `scripts/mem-guard.test.js` (`HOG` fixture) | rule 22 (the guard kills the tree within one 250 ms sample) | The guard's own pin generated its 320 MiB on a 10 ms `setInterval`; under the full data gate (two suites, four workers) the timers stretched so far that the nested test's 30 s `spawnSync` bound fired first and reported `143` (SIGTERM) instead of the guard's `137`. The fixture now allocates all 320 MiB in one tick (308 ms for the test instead of 30 s), so the breach is visible on the guard's next snapshot on any machine. | `fixed r2059` |

## 2026-12-07 · r2037 — the action bar's second `GetUsableMemorizedSpells` (closed r2122; heading corrected by wave 19 W19-S6-07)

Ported PST's `FloatMenuWindow` (the right-click wheel) needs `Spellbook.GetUsableMemorizedSpells`, so the
canonical home `GUIScripts/Spellbook.js` carries it (`Spellbook.py:32–73`, Python dict shape with
`BookType`/`SpellResRef`/`SpellIndex`+`1000·(1<<BookType)`/`MemoCount`/`NonHostile`). `ActionsWindow.js`
then still had a private copy with its own keys and its own index walk. **That copy is gone**: r2122 folded
the canonical list, and `ActionsWindow.js:66` now imports the single `getUsableMemorizedSpells` from
`Spellbook.js:721` (its only other callers are `pst/FloatMenuWindow.js`), so this section described a state
that ended two rounds after it was written. Wave 19 found the stale heading (`W19-S6-07`); the countable
row is below.

| FM-2 | P3 | `GUIScripts/ActionsWindow.js:66`; `GUIScripts/Spellbook.js:721` | `GUIScripts/Spellbook.py:32–73` | This section claimed the action bar still painted from a private `GetUsableMemorizedSpells` copy; the copy was folded into the canonical `Spellbook.js` list at r2122 and the section was never re-statused. Wave 19 W19-S6-07 corrected the heading and added this row. | `fixed r2122` |

## 2026-12-07 · r2041 — TNO can never gain proficiency points (`disproven` as a port bug, mirrored)

Found while porting `GainedWeapProfs` (`GUIREC.py:1295–1311`). The helper's first arm tests
`avatar_header['PrimClass'] != "FIGHTER"`, but `GetCharacterHeader` lowercases `PrimClass` before it is
stored (`:420–421`), so the comparison is true for TNO in every class.

| GR-2 | P3 | `GUIScripts/pst/GUIREC.js` `gainedWeapProfs` | `pst/GUIREC.py:1282–1283` with `:420–421` | `GainedWeapProfs` returns 0 for the Nameless One whenever `AvatarName == "NAMELESS"`, because `PrimClass` is stored lowercased ("fighter") and the arm compares it with "FIGHTER" — so the `(currProf - 3) <= nextLevel // 3` after-level-20 rate and the `charprof` row are both unreachable for him. That is upstream's own behaviour, not a port defect, so the port mirrors it and the arm is marked at the call site; pinned by `r2041-pst-guirec-level-helpers.test.js` ("TNO gains no points because upstream compares the lowercased class"). A future fix must change GemRB first. | `disproven` (mirrored; pinned) |

## 2026-12-07 · r2040 — the facade had no `GetPCStats`, and IWD2 calls a facade that does not exist

Found while porting PST's information page, which reads `GetPCStats` for the kills, the favourites
and the two party shares. The ported binding existed but was not reachable from a GUI script.

| FA-21 | P2 | `boot.js` facade; `GUIScript.js` `GetPCStats` | `GUIScript.cpp:5721–5772`; `iwd2/GUIREC.py:861–907`; `pst/GUIREC.py:626–634` | The GemRB facade exposed `getPartySize` but no `getPCStats`, while PST's information page (`pst/GUIREC.py:626–634`) and IWD2's miscellaneous page both read that dict. Any script written against the facade therefore had no way to reach `GUIScript.cpp:5721–5772` at all; the port's own PST call would have been a silent no-op. Fixed r2040: the facade carries `getPCStats`, and the binding accepts either a party slot (upstream's Python) **or** the actor handle the port's scripts hold. Pinned by `r2040-pst-guirec-info.test.js` and the actor-handle assertion in `r1720-python-bindings-gui.test.js`. (IWD2's own call is capitalised — see FA-22.) | `fixed r2040` |
| FA-22 | P2 | `GUIScripts/iwd2/*.js` (67 sites in `GUIREC.js` alone) | `GUIScript.cpp` binding names vs the port's facade | The whole `iwd2/` GUI-script family calls the facade with Python's capitalised binding names — `svc.GetVar`, `svc.GetString`, `svc.SetVar`, `svc.GetPartySize`, `svc.GetPCStats`, `svc.GetCombatDetails`, `svc.GetMultiClassPenalty` — while every facade in `boot.js` uses lowercase camel (`getVar`, `getString`, …); no facade object in the engine defines a capitalised key. Under a live IWD2 boot those calls throw, so the records/chargen pages cannot paint. The IWD2 unit tests hide it because each fake `svc` authors the capitalised names. Not fixed in r2040: it is the IWD2 milestone's (plan §10) own round, and every call site needs a facade-name audit plus a live-boot pin rather than a blind rename. **Disproven r2066:** the facade does carry the upstream binding names — `installPythonBindings` (`GUIScript.js:4529`) installs every `GemRBMethods[]` row on the facade, and a live boot answers `svc.GetVar` / `GetString` / `SetVar` / `LoadTable` / `Control_SetText` / `GameGetSelectedPCSingle` / `GetPCStats` / `GetMultiClassPenalty` / `GetCombatDetails` as functions, so the `iwd2/` calls resolve. The real gap is the opposite direction, recorded as `FA-23`. | `disproven r2066` |

## 2026-12-07 · r2039 — the record sheet’s state row printed a bare strref (`fixed`)

Found while porting PST’s record sheet (`pst/GUIREC`). The row that shows “current state” read the
`states` table’s `NAME_REF` with `GTV_REF` (a raw strref) and pushed it into a `'d'` row, which
`TypeSetStats` appends verbatim.

| GR-1 | P3 | `GUIScripts/pst/GUIREC.js` `getStatOverview` state row | `pst/GUIREC.py:467–471` | `State = StatesTable.GetValue(str(StateID), "NAME_REF", GTV_REF)` then `stats.append((State, "", 'd'))` puts the raw strref _number_ in a row `TypeSetStats` emits verbatim (its `'d'` arm is “already-resolved string”), so the sheet would print the digits instead of the state name. The port resolves the cell through `GetString` first, marked as a port addition at the call site; pinned by `r2039-pst-guirec.test.js` (“the help area shows the overview”, “GetStatOverview prints the class block”). | `fixed r2039` |

## 2026-12-07 · r2030 — a PST travel click read the BG2 world-map global (`fixed`)

`GUIMACommon.MoveToNewArea` reads `WorldMapControl` from the game's own `GUIMA` module upstream (`import
GUIMA` resolves through `sys.path` per GameType). The port imported the flat bg2 module statically.

| MA-1 | P2 | `GUIScripts/GUIMACommon.js` `moveToNewArea`; `GUIScripts/GUIMA.js` | `GUIMACommon.py:12–57`; `pst/GUIMA.py:70–91,102` | `GUIMACommon.js` did `import { getWorldMapControl } from "./GUIMA.js"`, i.e. the BG2/IWD module's global. PST's page installs its control in `pst/GUIMA.js`'s own global, so `WorldMapControl` stayed `null` for a PST travel click and `MoveToNewArea` logged "no world map control" and returned — the travel pane's destination press never moved the party. The slot now lives in `GUIMACommon.js` (`setWorldMapControl`/`getWorldMapControl`), which both GUIMA variants write and `moveToNewArea` reads; the old `GUIMACommon → GUIMA` import (a cycle back) is gone. Pinned by `r2030-pst-guima.test.js` ("MA-1: PST's travel control is the one GUIMACommon reads"). | `fixed r2030` (r2030) |

## 2026-12-07 · r2029 — IWD2's load-screen background was a resref where the draw wants a sprite (`fixed`)

Found while porting PST's load screen, which needs the same `SetBackground` call. No existing test covered
IWD2's background beyond asserting the string it stored.

| LS-1 | P2 | `GUIScripts/iwd2/LoadScreen.js` `StartLoadScreen` | `iwd2/LoadScreen.py:26–28`; `GUIScript.cpp:2242–2266` (`View_SetBackground` → `SpriteFromPy`), `View.cpp:49–55` | Upstream's `LoadScreen.SetBackground(loadPic)` is the C binding: it resolves the resref through `SpriteFromPy` and calls `View::SetBackground` with a _sprite_. The port called the JS `setBackground(resrefString)` directly, storing a string in `view.background`; `drawBackground` blits that member, so the load screen would hand a string to the video driver (blank screen or a throw, depending on the driver). Now routed through `viewSetBackground(loadScreen, loadPic, svc.gs)`, the seam GUIOPTExtra already uses; `r1973-iwd2-loadscreen.test.js` asserts the resolved sprite (`background.ref === "LOADMOS1"`) instead of the string it previously pinned. | `fixed r2029` (r2029) |

## 2026-12-07 · r2028 — PST's `SlotMap` page: three upstream raises became logged refusals (`port addition`)

`pst/GUIINV.py` dereferences three things without a guard — the module-level `SlotMap` (`:762`, `len(None)`),
the `avslots` cell (`:147`, `list(map(int, …))`) and `GetActorPortrait`'s answer (`:168`). Each one is a
`TypeError`/`ValueError`/cleared control upstream; the port names the miss and keeps the page consistent.
Everything else in the file is a literal port, including the 0-based `ItemButton` var that the shared hover
handlers then read one lower (see `decisions.md`).

| PST-1 | P3 | `GUIScripts/InventoryCommon.js` `updateSlot`; `GUIScripts/pst/GUIINV.js` `parseSlotMap`/`refreshInventoryWindow` | `InventoryCommon.py:762`, `pst/GUIINV.py:147`, `:168` | (a) `slot >= len(SlotMap)` on an uninstalled map raises; the port logs `UpdateSlot: PST SlotMap is not installed yet (slot N)` and answers `GetSlotType(slot+1)` — the same shape as the out-of-range arm, so a page drawn before its first update stays empty instead of throwing. (b) A blank/`*`/non-numeric cell raises inside `list(map(int, …))`; the port logs the row and installs an empty map. (c) An empty portrait resref clears the control the way `SetPicture("")` does, after a named log. | `port addition, pinned r2028` (r2028) |

## 2026-12-07 · r2027 — the maze generator's three unbounded loops are now bounded (`port addition`)

`pst/Maze.py` has three `while` loops with no termination argument of their own, so porting it as-is would
have been the first place a headless run could spin (rule 21). Every other behaviour is a literal port.

| MB-1 | P2 | `GUIScripts/pst/Maze.js` `createMaze`/`placeMainRoom` | `pst/Maze.py:229–235`, `:248–256`, `:288–290` | (a) The trap probe walks forward from a random cell and **wraps to 0** at the end of the 64-entry table; if every cell were taken it would loop for ever. The port bounds it at one full sweep (64 probes) and logs `no free cell for trap N`. (b) `while not MainRoomFits(...)` re-rolls a random 2×1 slot until it lands — with a crowded maze that is unbounded. The port gives it one roll per cell (`dims²`) and, if none fits, keeps the last slot and logs. (c) The foyer `while x != nordomx and dims-1 != nordomy` has a conjunct condition (note the `and`), so it exits when `x == nordomx`; the port reproduces the condition exactly and only supplies a sweep bound. Note the maze itself is _not_ otherwise modified: `GetPossible` still prepends so the candidate order stays reversed, and `ME_WALLS` still records the side of the room the walk leaves through. | `port addition, pinned r2027` (r2027) |

## 2026-12-07 · r2026 — every version label in every pack was created font-less (`fixed`)

PST's `Start.py` creates its version label with a fonts.2da **resref** (`"FONTDLG"`), which is what every
GemRB pack does — and the port's `createWindowLabel` only accepted a resolved `Font`. That turned out to
affect bg2 too.

| PC-2 | P3 | `GUIScripts/GUIClasses.js` `createWindowLabel`; `GUIScripts/Start2.js` `addVersionLabel` | `GUIScript.cpp:2008–2019` (`CreateView`'s `IE_GUI_LABEL` branch: `new Label(rgn, core->GetFont(ResRefFromPy(font)), …)`), `GUIClasses.py:171–173` | `CreateLabel(..., "REALMS"/"FONTDLG", …)` passes a resref and the C binding resolves it through `core->GetFont`. The port's `createWindowLabel` passed the argument straight into `new Label(...)`, so a string became `label.font` and every caller had to pre-resolve. `addVersionLabel` (a port addition used by `Start.js`, `Start2.js` and `StartOpt.js`) did `svc.getFont?.("REALMS") ?? null` — and no facade publishes `getFont`, so **every version label in every pack was created with a null font and drew nothing**. `createWindowLabel` now resolves a string through `Interface::GetFont` (logging a miss) and still accepts a Font; `addVersionLabel` passes `"REALMS"` the way upstream does. Also recorded: `GemRB.Version` (`pst/Start.py:33`, `bg2/Start.py:46,82,148`, `GUIOPT.py:75`, `iwd2/*`) is a **dead attribute** — the module registers only `GEMRB_VERSION` (`GUIScript.cpp:13204`) — so upstream raises `AttributeError` on that line and never reaches `LoadMusicPL`; the port keeps going with an empty label and logs the miss. | `fixed r2026` (r2026) |

## 2026-12-07 · r2025 — the `Game` dispatch dropped every argument, so PST's blade upgrade never fired (`fixed`)

`boot.js`'s `runGUIScript` special-cased the `Game` module as `fn(guiScriptSvc())` — the facade and
nothing else. That is right for `EnterGame`, and wrong for the only other entry point the module has.

| PC-1 | P2 | `boot.js` `runGUIScript` (`Game` branch) | `Actions.cpp:3034–3081`; `pst/Game.py:19` | `Actions.cpp` runs `RunFunction("Game", "CheckKarachUpgrade", {globalID, moraleDelta, 0})`, so the function receives three arguments. The port's `Game` branch threw them away, which meant `CheckKarachUpgrade(pc, moraleDiff, levelDiff)` always saw `undefined`: `IE_SPECIFIC` never matched 7 and the whole Dak'kon blade-upgrade chain was dead code for every PST session. The rule now lives in one exported `dispatchGuiScriptFunction(moduleName, fnName, gameType, svc, ...args)` — `Game` gets the facade **and** the arguments, `Container`/`MessageWindow` still get neither, everything else gets the facade — pinned by `r2025-pst-game.test.js` from both sides (the three arguments reach the function and create `nkarach3`; an unbound module with no arguments receives the facade). | `fixed r2025` (r2025) |

## 2026-12-07 · r2024 — PST's bottom HUD found two more table-only bindings (`fixed`)

`pst/MessageWindow.py` and `pst/GUIWORLD.py` are a genuine module cycle upstream (each imports the
other), so they landed together. Between them they read two more `GemRB.*` values that existed only as
inline arrows in the `GemRB` table — the same FA-19 shape, one round later.

| FA-20 | P3 | `plugins/GUIScript/GUIScript.js` `GameGetFormation`/`GameGetPartyGold`; `boot.js` `guiScriptSvc` | `GUIScript.cpp:4931–4953` (`GameGetFormation`), `:4877–4887` (`GameGetPartyGold`) | `pst/GUIWORLD.py:89` seeds the formation picker with `GameGetFormation(0)` and `pst/MessageWindow.py:109` prints `GameGetPartyGold()` into the dialog pane's label 0x10000003, but neither binding was importable, so no GUIScript module could reach them and the facade published neither. Both are named exports now, the `GemRB` table delegates to them, and `guiScriptSvc` carries `gameGetFormation`/`gameGetPartyGold` for the facade path the HUD's no-argument `UpdateControlStatus` needs. `r2024-pst-guiworld-messagewindow.test.js` pins the gold under every observable dialog flag and the formation seed/index law. | `fixed r2024` (r2024) |

## 2026-12-07 · r2023 — PST's portrait pane needed three bindings the port never exported (`fixed`)

Porting `pst/PortraitWindow.py` found binding gaps rather than logic errors: three `GemRB.*` functions
exist only inside `GUIScript.js`'s `GemRB` table, so a GUIScript module cannot call them the way every
other ported script calls its bindings (direct import). The pane needed all three, plus one real law the
table lacked.

| FA-19 | P2 | `plugins/GUIScript/GUIScript.js` `setAnimation`/`getSprite`/`gameControlLocateActor`; `boot.js` `guiScriptSvc.roll` | `GUIScript.cpp:3583–3650` (list form `:3610–3619`), `:5650–5700` (`GetSprite`), `:3211–3229` (`GameControlLocateActor`), `:4572–4585` (`GemRB_Roll`) | (1) `GemRB_Button_SetAnimation`'s **sprite-list** form was missing: upstream, when the first argument is a list, builds an `Animation` whose `fps = frames.size() / (cycle / 1000.0)` — the second argument is then a **duration in ms**, not a cycle number — and masks `Animation::Flags::Unused` back out; the port's `setAnimation` accepted a string only, so `pst/PortraitWindow.py:125`'s `Button.SetAnimation([GemRB.GetSprite(pic, -1, cycle, 0)], duration, A_ANI_PLAYONCE)` had no path at all. Only PST calls it. (2) `GetSprite` and `GameControlLocateActor` were table arrows with no exported function, so no GUIScript module could import them; both are now named exports with the table delegating to them (the port's own convention for GUIScript-to-GUIScript seams). (3) the facade had no `roll`, and `PortraitWindow.py:118,124` roll on `random.randint`; `GemRB.Roll` (`Interface.cpp:2250–2265`) is the engine-owned RNG, so `guiScriptSvc` now publishes `roll` (`randint(a, b)` being inclusive is why every call site subtracts one). `r2023-pst-portrait-window.test.js` pins the list form's `fps = frames / (duration/1000)` at both ends of the 500–10000 ms range, the 1-in-30 partner switch, the `Health Bar Settings` bit, the ratio colour/clip, and the empty slot. | `fixed r2023` (r2023) |

## 2026-12-07 · r2021 — Phase 8's BESTIARY and maze items were already done (`verified clean`)

Before porting anything under Phase 8, the three items the plan still listed as open were measured against the
oracle. All three are present and already pinned, so the round's finding is that the _plan_ was stale, not the
code — recorded here so no later round re-audits them blind (rule 18).

- **The GAM BESTIARY block.** `BESTIARY_SIZE` 260 (`Game.h:35,236`) lives at `Game.js:75`; the
  `GetBeastsINI` gate is `Interface.js`'s `getBeastsIni` (Interface.h:465–468); the read is
  `GAMImporter.js:986–993` (GAMImporter.cpp:281–288) and the write carries upstream's PST early return
  (`GAMImporter.js:1332–1339`, PutFamiliars :1163–1186). `gam.test.js:341–367` pins the round trip _and_
  upstream's own four-byte-early read, so the quirk cannot be "fixed" by a future round.
- **The PST maze.** Layouts `Game.js:117–120` (Game.h:138–193), the GAM packer's 26-byte file records vs the
  28-byte in-memory stride (`GAMImporter.js:84–120`, pinned by `r1518-gam-pst-maze.test.js`), and all five
  bindings (`GUIScript.js:3598–3712`) with `r1720-python-bindings-gui.test.js`'s pin for the ME_* law, the
  trap clearing at `-1` and the wall mirroring.
- **`REVERSE_DOOR`, INI spawns, `AUTOMAP_INI`.** `boot.js:4546` inverts the WED's `baseClosed` under the
  feature (AREImporter.cpp:911–915); `Map.js:2998` is `LoadIniSpawn` behind `GFFlags::SPAWN_INI`
  (Map.cpp:2809–2817); `boot.js:1578`/`AreaView.js:99` read the `AUTOMAP_INI` header dword
  (AREImporter.cpp:355–357).

What this round _did_ port is the first PST GUI file (see the r2021 entry in `decisions.md`); the plan's
Phase 8 items 2 and 3 are now marked verified with these cites, leaving only `CRE V2.2` and the PST
milestone's remaining scripts.

## 2026-12-07 · r2020 — the table vendorer assumed every entry is a file (`fixed`)

Vendoring PST's `unhardcoded/pst` set aborted on `EISDIR`: the directory holds a `source/` subdirectory
(upstream's own `baldur.baf` script source) beside its 304 table files, and the generator fed every
`readdirSync` name straight to `readFileSync`.

| LB-3 | P3 | `scripts/vendor-unhardcoded.mjs` entry collection | `unhardcoded/pst/source/baldur.baf` | The script listed a game directory's entries and read each as a file. Every set vendored so far (`bg2`, `bg2ee`, `iwd2`, `shared`) is flat, so the assumption held until PST — whose set carries one directory. A directory is not a mountable resource (`ResourceManager` opens resrefs, `Interface.cpp:388–402`), so the fix is to collect `Dirent`s, keep only files and log the skip (`vendor-unhardcoded: skipping non-file pst/source`, rule 12), leaving 304 vendored files. A separate defect the same run exposed: the generator's output is not Prettier-shaped, so regenerating reformatted `bg2.js`/`bg2ee.js`/`iwd2.js` wholesale (~1.3 k changed lines); running the repo formatter on `src/data/unhardcoded/` afterwards returns them byte-identical, which is the check that the regeneration is content-neutral. | `fixed r2020` (`unhardcoded.test.js`) |

## 2026-12-07 · r2019 — an IWD2 boot built bg2's bottom HUD, not its own (`fixed`)

Wiring the last IWD2 script exposed a `sys.path` law the port had not applied to imports: GemRB inserts the
game's own `GUIScripts` dir _before_ the generic one, so `import MessageWindow` inside `iwd2/Game.py` is
IWD2's file. The port's `iwd2/Game.js` imported the shared module by a relative path, which silently chose
bg2's binder for an IWD2 mount.

| FA-18 | P2 | `GUIScripts/iwd2/Game.js`; `boot.js` `GAME_SCRIPT_MODULES.iwd2` | `iwd2/Game.py:9,18`; `GUIScript.cpp:13232–13245`; `Interface.cpp:752` | `iwd2/Game.py` does `import MessageWindow` and then `MessageWindow.OnLoad()`. With the game dir first on `sys.path`, that name is **`iwd2/MessageWindow.py`** — the file that loads the whole bottom HUD itself (windows 0, 1 and 7 and their aliases) and swaps the two text areas on dialogue. The port's `iwd2/Game.js` imported `../MessageWindow.js` (the shared bg2 binder), and `GAME_SCRIPT_MODULES.iwd2` had no `MessageWindow` entry, so an IWD2 boot loaded GUIW window 12 — the pane the _host_ had already mounted for bg2 — and IWD2's own HUD never existed. `Interface.cpp:752`'s name-resolved `UpdateControlStatus` would likewise have run the shared body. Both now resolve the IWD2 module; `r2019-iwd2-message-window-wiring.test.js` pins the registry (iwd2 → IWD2 module, bg2/bg2ee/bgee → shared), the `EnterGame` call order (party size, mode 2, `mpsave`, then window 0) and the shared module's contrasting window 12, and `r1966`'s pin moved off bg2's window onto IWD2's options pane. | `fixed r2019` (r2019) |

## 2026-12-07 · r2018 — a signed range end collapsed every short known-spell page (`fixed`)

Pinning `UpdateSpellBookWindow`'s last statement against the binding found the port passing a _signed_ range
end where the C binding takes an unsigned one, which changes what `Control::SetValue`'s `Clamp` does with it.

| FA-17 | P2 | `plugins/GUIScript/GUIScript.js` `controlSetVarAssoc` | `GUIScript.cpp:1854–1880`; `Control.cpp:119–146, 179–200` | The binding parses `min`/`max` as unsigned ints (`PARSE_ARGS(args, "OOO | II", …)`), and `iwd2/GUISPL.py:241`passes`known_cnt - 8`, i.e. a negative number on any page shorter than eight spells. Upstream wraps it to `0xfffffffb`, so `Control::SetValue`'s `Clamp(value, 0, 0xfffffffb)`keeps the current scroll position. The port handed`-5`to`bindDictVariable`, whose `setValue`clamps with`Math.max(min, Math.min(max, v))`—`Clamp(1, 0, -5)`answers 0, so the known-spell column jumped back to the top whenever the page was short, and the`SpellTopIndex`association then mirrored that 0 into the dictionary (losing the player's scroll). Both bounds are now wrapped with`>>> 0`in the binding, as the C parse does;`r2018-guispl-window.test.js`pins`[0, 0xfffffffb]` and the surviving scroll value for a three-spell page. | `fixed r2018` (r2018) |

## 2026-12-07 · r2016 — two seams the IWD2 inventory window needs read names nobody publishes (`fixed`)

Porting `iwd2/GUIINV.py`'s window pair meant porting the three laws it reads, and two of them were broken in
a way only a real boot would show — both are the same error family: a _name-based_ seam that the port's
camelCase facade never answers, hidden by has-optional-call syntax (`?.()`) that turned the miss into a
silent zero.

| FA-15 | P2 | `GUIScripts/iwd2/GUIINV.js` `updateQuickSlots`; `boot.js` `getEquippedQuickSlot` | `GUIINV.py:150–160`; `GUIScript.cpp:11004–11028` | The `Equipped` variable was read as `pc.getEquippedQuickSlot()`. No such method exists on `Actor` (only `setEquippedQuickSlot`), so the optional call answered `0` and IWD2's quick-weapon radios always painted slot 0 as selected. The underlying binding was wrong too: `GemRB.GetEquippedQuickSlot(pc, NoTrans)` returns the equipped _inventory_ slot by default and the **quick index 0–3** when `NoTrans = 1` — the map through `PCStats.QuickWeaponSlots` and the `core->FindSlot(ret)` tail were both missing, and the port ignored the second argument. Both are now faithful (the binding maps quick slot → index → `i + Inventory::GetWeaponSlot()`, `FindSlot` when there is no PCStats), `updateQuickSlots` calls it with `noTrans = 1`, and `r2010`'s pin moved onto the binding. | `fixed r2016` (r2016) |
| FA-16 | P2 | `GUIScripts/iwd2/IDLUCommon.js` `getRace` | `GUICommon.py:256`, `GUIScript.cpp:6118–6147` | `getRace` read `svc.GetPlayerStat`, the _Python-side_ spelling. The facade `boot.js` publishes is `getPlayerStat`, so on a real boot both stats answered 0: the race id became 0, `findTableValue("ID", 0)` missed, and `GetRaceRowName` returned `null` — which the new IWD2 paperdoll arm then fed to `avprefr`, i.e. every IWD2 character would have fallen back to the elven `CEMB1` doll. It now reads `svc.GetPlayerStat ?? svc.getPlayerStat`, exactly like the other ported seams that accept either spelling. Found while porting `GetActorPaperDollIWD2` (`PaperDoll.py:85–115`), which was itself a `"pending"` stub returning `""`. | `fixed r2016` (r2016) |

## 2026-12-07 · r2015 — the container button called a host hook upstream does not have (`fixed`)

Finishing FA-13's coverage read (the three IWD2 branches) found all three present — and one branch that
was not faithful: the container arm's press went through **`svc.openBag(resref, pc)`**, a hook that only
`apps/game` supplied (`gui-window.js`), while upstream's `OpenItemWindow` (`InventoryCommon.py:953–958`)
is exactly `GemRB.EnterStore(ResRef)`. A host hook for a mechanism the engine already owns is the rule-13
stand-in shape, and outside the browser host (a headless boot, another host, a future native surface) the
press was a `TypeError` with nothing logged. Nothing about the visible caption or the `ItemPress` order
was wrong; the _seam_ was. It is gone: both sites call a ported `openItemWindow(svc, entry)` that runs
`PY_BINDINGS.EnterStore` → `Interface::SetCurrentStore` + `EF_OPENSTORE` (`GUIScript.cpp:7047–7060`), the
flag `Interface::HandleEvents` turns into GUISTORE's `OpenStoreWindow` (`Interface.cpp:773–776`), and the
host's `openBag`/`onOpenBag` pair is deleted. `GUISTORE.py` reads "was this opened from the inventory"
off the `WIN_INV` view itself (`GUISTORE.js:498`, `:2030`, `:2107`: `svc.inventoryMode ?? Boolean(view("WIN_INV", svc))`),
so the host flag the seam carried was redundant and no behaviour depended on it. `Interface::SetCurrentStore`
also gained the rule-12 log upstream is missing (`Interface.cpp:3527` is silent when the store is absent).

| FA-14 | P2 | `GUIScripts/InventoryCommon.js` container arm; `apps/game/gui-window.js` | `InventoryCommon.py:504–514, 953–958`; `GUIScript.cpp:7047–7060` | The container branch's two call sites (`:505` GE_ALWAYS_OPEN_CONTAINER_ITEMS, `:1001` the caption's press) called `svc.openBag(entry.ItemResRef, pc)`. `openBag` exists nowhere in the engine: it was a host-only hook (`apps/game/gui-window.js` → `services.onOpenBag` → a direct store-pane open), and its `win().closed` ordering hid that the engine's own chain never ran. Upstream has no hook — `OpenItemWindow` is `GemRB.EnterStore(ResRef)`, which is `SetCurrentStore` + `EF_OPENSTORE` and lets `HandleEvents` call GUISTORE. Fixed by the ported `openItemWindow` helper (both sites), the deletion of the host stand-in pair, and INV-15 (`r1887-item-info-window.test.js`) pinning current-store + `EF_OPENSTORE` + the `ItemPress` close, with `gui-item-description.test.js` moved onto the same law. | `fixed r2015` (INV-15) |

## 2026-12-07 · r2014 — `DisplayItem`/`UpdateItemDisplay` are inlined, not missing (`disproven`)

r2013 closed by saying `DisplayItem` (`InventoryCommon.py:369–381`) and `UpdateItemDisplay`
(`:383–520`) were "genuinely absent". Looking for the flag constant instead found the behaviour: the
port implements that whole window as **`openItemInfoWindow(svc, button, ground)`**
(`InventoryCommon.js:891`), whose header says so in the port's own words — "OpenItemInfoWindow /
UpdateItemDisplay (InventoryCommon.py:376–553, 571–603), BG2". Upstream splits the window into a
caller (`DisplayItem` computes the itemtype) and a body; the port folded both into one exported
function and named it after the _other_ upstream entry point. Nothing is missing; the naming is.

| FA-13 | P2 | `GUIScripts/InventoryCommon.js` `openItemInfoWindow` | `InventoryCommon.py:369–553` | The window exists once, as `openItemInfoWindow` (`:891`), and it is the BG2 shape: it reads the slot itself (`readSlot`), resolves the item, and paints name/icon/description/Identify/Abilities/Use/Talk in one body. What must be checked against the oracle is not existence but **coverage**, because upstream's body has three game branches the port's single body may not have carried: the description icon is skipped for IWD1/IWD2 (`:439–446`), the container button text is 24891 on IWD2/HOW and 44002 on BG2/EE (`:512–517`), and spell learning is gated by `IE_LEVELMAGE` on IWD2 instead of by class name (`:502–508`). Until that read is done, IWD2's right-press info window is _assumed_ correct, not proven. Census rule (FA-12) held: the call site found the behaviour; the export-name search had hidden it behind a different name. | `disproven` |

## 2026-12-07 · r2013 — the "five missing item helpers" were a grep artefact (`disproven`)

r2012 measured the item-description window's dependencies by searching `packages/engine/src` for
`export function <Name>` and concluded that `ItemPress`, `ConsumeItem`, `OpenItemWindow`,
`DialogItemWindow` and `AbilitiesItemWindow` were missing. Re-checking before porting them (`r2013`)
shows all five exist — the search key was wrong, not the port. The shared `InventoryCommon.js` keeps
them as **private helpers** behind its exported windows, which is why an "exported functions" probe
could not see them.

| FA-12 | P3 | `GUIScripts/InventoryCommon.js` (five helpers) | `InventoryCommon.py:363–368, 872–878, 953–958, 960–968, 1036–1071` | Every helper r2012 listed as missing is present, and three of them under different names than the oracle's: `itemPress` (`:882` — "run the action, then close the window"), the `ConsumeItem` body inline at `:963` inside the quick-item use path (`UseItem(pc, slot, 0, 5)` with header 0 and force 5), `dialogItemWindow` (`:1222`, through `svc.executeStringForActor`), `openAbilitiesWindow` (`:1232`, `AbilitiesItemWindow`) and `openErrorWindow` (`:1211`). `OpenItemWindow` needs no wrapper at all: the port calls `PY_BINDINGS.EnterStore(gs, bagItem.ItemResRef)` where upstream calls `GemRB.EnterStore` (`:498`). What is genuinely absent is the pair r2012 was _aiming_ at: `DisplayItem` and `UpdateItemDisplay` — the description window's own body. The lesson is the probe, not the file: a dependency census must search the file for the _behaviour_ (the call, the comment, the binding), never for the export keyword, because the port hides internal helpers behind its public windows on purpose. | `disproven` |

## 2026-12-07 · r1995 — the picker's learn call passed a book _type_ where the actor wants a _mask_

Porting `LUSpellSelection.py`'s IWD2 layout made the picker's Done path reachable, and two of its calls
turned out to misread the boundary between GemRB's Python API and the actor methods behind it.

| FA-10 | P2 | `GUIScripts/LUSpellSelection.js` `SpellsDonePress` | `LUSpellSelection.py:264`, `GUIScript.cpp:6005–6030` | Upstream calls `GemRB.LearnSpell(pc, ref, 0, sbt)` with `sbt = SpellBookType if IWD2 else -1`, i.e. a **book type**; the binding turns that into the actor's book _mask_ (`bookmask = 1 << booktype`). The port handed `sbt` straight to `pc.learnSpell(ref, 0, sbt)`, so an IWD2 pick was learned with mask 1 (book 0, bard) instead of the class' own book — the spell landed in the wrong book and the known-spell filter kept offering it. Fixed by shifting at the call (`1 << spellBookType`); the `-1` classic limb already means "every book". Pinned by `r1995-iwd2-picker.test.js`. | `fixed r1995` |
| FA-11 | P2 | `GUIScripts/LUSpellSelection.js` `ShowKnownSpells` | `LUSpellSelection.py:331–336` | The memorisation pass refetches the spell list through `GetMageSpells(KitMask, Alignment, SpellLevel+1, Class)`, and the port's `startMemorization` omitted the fourth argument. On IWD2 that argument is what names the `listspll` column (`GetIWD2Spells` → `Classes[baseClass-1]` → `SPLTYPE`), so the walk logged "no base class given" and the memorisation page came up empty — no spell could be picked, so a wizard's chargen memorisation step could never be spent. Fixed by passing the same `classId` the learn page uses. Pinned by `r1995-iwd2-picker.test.js` (an IWD2 wizard chargen learns, memorises and continues to `CharGen7`). | `fixed r1995` |

## 2026-12-07 · r1993 — the IWD2 priest walk learned into the classic book

Porting `iwd2/Spells.py` made `Spellbook.LearnPriestSpells` reachable on IWD2 for the first time, and the
port's IWD2 branch was still the placeholder written when only the classic games had a caller: it kept
`booktype = IE_SPELL_TYPE_PRIEST` and learned with the plain `LearnSpell(pc, spell)` form.

| FA-9 | P2 | `GUIScripts/Spellbook.js` `learnPriestSpells` | `Spellbook.py:749–773`, `LearnPriestSpell` `:738–748` | Upstream's third argument is **overloaded**: a classic game passes the cleric/druid class flag and the book is `IE_SPELL_TYPE_PRIEST`, while IWD2 passes the **book type** (`booktype = mask`, `:756–760`) and drops the class mask to 0. The port treated it as a class flag on both games, so every IWD2 priest spell would have been looked up (`HasSpell`) and learned into the _classic priest_ book instead of the cleric/druid/domain book the character actually casts from — `hasSpell(pc, 0, level, ref)` answers -1 forever, so the walk would re-learn the whole list on every level-up, into a book nothing reads. It also learned with `LearnSpell(pc, spell)` (no book type) where `LearnPriestSpell` names the book on IWD2, and it had no domain limb. Fixed: `booktype = mask` on IWD2 with `classFlag = 0`, `IE_IWD2_SPELL_DOMAIN` books read `listdomn` through `GetLearnableDomainSpells`, and the three `LearnPriestSpell` forms (`:738–748`) are their own function. Pinned by `r1993-iwd2-spells.test.js`. | `fixed r1993` |

## 2026-12-07 · r1992 — the Feats callback seam could never reach the IWD2 module

Porting `iwd2/Feats.py` (whose seven `Check_*` functions are upstream's custom requirement callbacks)
exercised `GemRB.CheckFeatCondition`'s callback path for the first time. Two port-side seams were wrong,
and both failed quietly because the binding degrades to "Callback failed" instead of throwing.

| FA-8 | P2 | `boot.js` `guiScriptSvc().feats` proxy | `GUIScript.cpp:10216–10224` (`RunPyFunction("Feats", …)`) | The proxy resolved the callback with the two-argument `resolveGUIScriptFunction("Feats", name)`, which consults only the **flat** table — the one holding bg2's shared scripts. IWD2's `Feats` lives in its own directory (`GUI_SCRIPT_GAME_DIR` overlay), so every `Check_*` requirement would have resolved to `undefined` and `CheckFeatCondition` would have answered "Callback failed" for every feat that uses a callback (`Check_AnyOfThree`, `Check_IsCaster`, `Check_Cleave`, …), silently disabling those feats' gating. It also passed the actor without the facade, which the ported modules need where the Python reached the `GemRB` module global. Fixed: the lookup is game-aware (`resolveGUIScriptFunction("Feats", name, gameType)`) and the resolved function is called with the facade first. Pinned by `r1992-iwd2-feats.test.js`. | `fixed r1992` |

## 2026-12-07 · r1988 — a 2DA cell added to a stat as text

`FinishLevelUp` (iwd2/GUIREC.py:1456–1465) is the first caller that exercises
`IDLUCommon.AddResistances`, and its writes came out as strings: `"05"`, `"0"`, `"0NaN"`-shaped values
instead of numbers. The 2DA plugin's `queryField` answers the cell _text_; GemRB's `Table.GetValue`
with no type converts a numeric cell to a number. Two arithmetic sites read the text.

| FA-4 | P2 | `iwd2/IDLUCommon.addResistances` (`:36–37`), `iwd2/IDLUCommon.setupSavingThrows` (`:62`) | `GUIScript.cpp:630–672` (`Table_GetValue` default type) | `AddResistances` computed `base + extra` with `extra` read through `queryField`, i.e. a **string**: `10 + "5"` is `"105"`, `0 + "5"` is `"05"`. Every class/race resistance an IWD2 actor gained was therefore stored as text, and `SetupSavingThrows`'s racial bonus wrote the cell text straight into the save stat. Both now read through `queryFieldSigned` (falling back to `Number(queryField)` on a stub without it), the number `Table.GetValue` answers upstream. Pinned by `r1988-iwd2-finish-levelup.test.js` (the clssrsmd row lands as `[IE_RESISTFIRE, 5]`). | `fixed r1988` |

## 2026-12-07 · r1983 — the damage-opcode dict published the C++ field name

Found while porting `iwd2/GUIREC.DisplayWeapons`, whose damage block reads `dos["NumDice"]`. The port
builds the `DamageOpcodes` tuple inside `Item.getDamageOpcodesDetails` — the C++ struct's field is
`DiceThrown` (`Item.cpp:284`) — and hands it straight to the report, skipping the dict translation that
`GetCombatDetails` performs. No consumer existed yet, so nothing failed loudly: the first reader would
have printed `undefined+1d6` and a damage potential of `NaN-NaN`.

| FA-3 | P2 | `core/CombatDetails.js` `DamageOpcodes` | `GUIScript.cpp:12170–12178`, `Item.cpp:279–289` | The C++ builds `DMGOpcodeInfo` (field `DiceThrown`) and _then_ copies it into a Python dict under the key `NumDice` (`:12176`). The port skipped the second step, so `report.DamageOpcodes[i].NumDice` was `undefined` — every consumer of the record's damage rows (`iwd2/GUIREC.py:607–633`) would have printed `undefined+NdM`. Fixed by translating the tuple in `getCombatDetailsReport` (where `GetCombatDetails` lives), leaving `Item.getDamageOpcodesDetails` on the struct's own field names; pinned by `r1983-iwd2-weapons.test.js`. | `fixed r1983` |

## 2026-12-07 · r1977 — two silent-null families in the IWD2 chargen path

Porting `iwd2/CharGen9.py` exercised the two helpers the chargen family had just gained, and both were
returning nothing: the table lookups called a method no table has, and the GemRB stat bindings handed a
party slot to seams that take an actor. Neither path could fail loudly — the first was hidden behind
`?.`, the second behind the player object's own default zeros — which is why both survived their own
tests (the stubs modelled the same wrong shape).

| FA-1 | P2 | `iwd2/IDLUCommon.getRace`, `iwd2/CharOverview.appendOverviewDetails` (`:117`, `:135`, `:108`) | `TableMgr.h` `FindValue` (row index), `GUICommon.py:256`, `IDLUCommon.py:41–46` | `getRace` and two overview lines called `table.findValue(...)`. The port's table is `findTableValue` — `findValue` exists on `IDSImporter` and `SymbolMgr` only, never on a 2DA — so the optional call returned `undefined` and **every IWD2 race lookup came back null**: no race row in the overview, no `racersmd` resistances, and `strtxp` xp looked up under an empty row. One more line passed `GTV.INT` to a two-argument `queryField` and rendered the raw strref number as text. Fixed: `findTableValue` (index or -1), the alignment/class rows guarded on `>= 0`, and the UPPERCASE cell coerced to a strref. The r1976 test stub had modelled `findValue` itself, so it is now `findTableValue` returning an index — the same shape as the engine. | `fixed r1977` |
| FA-2 | P2 | `GUIScript.js` PY_BINDINGS: `GetPlayerStat`, `SetPlayerStat`, `CreateItem`, `FillPlayerInfo`, `SetEquippedQuickSlot`, `ChargeSpells`, `RemoveSpell`, and `actorOf` | `GUIScript.cpp:1180–1200` (`GET_ACTOR_GLOBAL`), `:5600`, `:6294`, `:8613`, `:10930`, `:11645` | Upstream's bindings take a **global id**; the port aliased them straight onto camelCase seams that take an actor. So `GemRB.GetPlayerStat(GetVar("Slot"), IE_SEX)` read `undefined.stat` and answered 0 (a phantom stat: `CharOverview`'s sex/kit/alignment reads, `IDLUCommon`'s base saves and resistances), and `SetPlayerStat`/`CreateItem`/`RemoveSpell` threw `TypeError` on the first write. Fixed by resolving through `actorOf` in each binding, and `actorOf` now passes a live actor through unchanged (the port's own modules hold actors and call the same seams). Pinned by `r1977-iwd2-chargen9.test.js` (the "resolve a slot before reading" case goes through the real bindings). | `fixed r1977` |

## 2026-12-07 · r1963 (b) — DISPROVEN: the IWD opcode table has no missing rows

A one-line regex over upstream's `effectnames[]` (`IWDOpcodes.cpp:307–322`) reported four rows absent
from the port's `buildIwdOpcodes` list — `IWDMonsterSummoning`, `SummonShadowMonster`,
`SummonCreature2` and `PreventAISlowDown`. It looked like three ported-but-unregistered handlers (dead
code) plus one gap. It was wrong, and the round says so instead of quietly dropping the claim.

| IWD-1 | P4 (measurement) | `IWDOpcodes.js` `buildIwdOpcodes` | `IWDOpcodes.cpp:307–322` | **Disproven.** Three of the four "missing" rows were formatting artefacts: those `makeEffectDesc` calls are written across several lines, so the single-line regex could not see them — the registry already carried all three, with the same flag words. The fourth, `PreventAISlowDown`, is commented out upstream ("same as bg2"), so it is not a row at all. Re-measured with a line-aware parse and a duplicate count: **113 registered = 113 active upstream rows, no duplicates, and all 370 names in IWD2's `effects.ids` resolve**. The regression guard is now in the tests (`r1963-iwd-summon-opcodes.test.js`: no duplicate names, exact count, ids coverage), so the same mistake cannot recur silently. | `disproven r1963` |

## 2026-12-07 · r1963 — the V2.2 CRE tail: GemRB and NearInfinity disagree by two bytes

Recorded while writing [`mechanics/cre-v22.md`](mechanics/cre-v22.md), before any V2.2 reader exists. It is a
**source contest**, not a port bug yet: the two references describe the IWD2 creature record's tail at
different offsets, and the third reference is silent.

| CR-1 | P3 (blocks 2b) | `docs/engine/mechanics/cre-v22.md` §4 | `CREImporter.cpp:1599–1602` vs `NearInfinity: src/org/infinity/resource/cre/CreResource.java:1370–1382` | Counting from byte 60, GemRB's sequential reads put the EA/general/race/class/specific/sex block at **894**; NearInfinity's offset table puts the same six bytes at **892**. The difference is one extra `u16` read after the 746-based 15-byte unknown block: NI has unknown(15) + 4 one-byte fields + `u16` + skill points + 124 unknown; GemRB has the same plus a second `u16` (`str->ReadScalar(tmpWord)` twice). IESDP's `cre_v2.2.htm` documents only the first ~0x62 bytes, so it cannot arbitrate. A two-byte drift would misread EA/class/alignment/scriptname for every IWD2 creature, which an engine that ships IWD2 cannot have — so one reading of the preceding bytes is wrong. Settling it needs one real IWD2 CRE (read the NUL-padded scripting name at 908 vs 910; the IDS bytes before it identify the true offset). No IWD2 data exists in `_blobs_` (rule 2), so the question is recorded rather than guessed. | `open (blocked: needs IWD2 data)` |

## 2026-12-07 · r1962 — a nameless creature had no script name (and the ARE branch crashed on it)

While pinning the `RULES_3ED` actor branch the port threw
`Cannot read properties of undefined (reading 'toLowerCase')` on a synthetic CRE that carries no
scripting name — most monsters. `Actor::scriptName` is an `ieVariable` upstream, a char buffer that
always exists, so `GetScriptName()` can be compared without a guard.

| SC-1 | P2 | `CREImporter.js:328` | `Scriptable.cpp:86–88`, `Strings/CString.h:236` | `importCreature` assigned `parsed.scriptName` verbatim, which is `undefined` when the CRE's 32-byte scripting-name block is all NULs, clobbering the empty string `Scriptable`'s ctor sets. Every later `.toLowerCase()`/`.startsWith()` on the name then threw: `AREImporter.cpp:1159`'s Troll_11 comparison, `Game::FindNPC`, `Matching.cpp`'s name checks. Fixed at the source with `?? ""` (faithful: upstream's buffer is never absent); pinned by `r1962-iwd2-are-branches.test.js`. | `fixed r1962` |

## 2026-12-07 · r1960 — Phase 4 closes: the CRE write path, closed by counting

The last open slice of Phase 4's item 8 was "the `CREImporter` write path for each version". Rather
than port versions speculatively, the round measured which versions BG2:EE actually ships: a probe over
the real `data/Creature.bif` (local-only, `grb-tmp/`) found **3205 CRE entries, 3205 with the `CRE V1.0`
signature**. So the writer's V1.0/V1.1 support _is_ the BG2:EE write path, and `ee-real-data.test.js`
already re-checks it byte-for-byte against that corpus.

V1.2 (PST) and V2.2 (IWD2) stay unported — and they fail loudly rather than silently:
`exportCreature` throws `UnsupportedFormatError(`Cannot write CRE version ${version}`)`
(`CREImporter.js:483–484`), which is the rule-12 shape a later phase wants when it reaches those games.

With that, §7.2 item 8's three slices are all dispositioned (the other two: `LevelUp`/`DualClass` read
and pinned across r1894–r1917; the `Map.js` debug rasters confirmed present at r1894), and **Phase 4
closes**. `verify-status` reports 966 ports, **0 unchecked**, 0 unsupported markers — the exit
criterion §7.3 asked for.

## 2026-12-07 · r1959 — LB-1 file 19, the last one: `Actor.cpp` and the pairing bias

`core/Scriptable/Actor.cpp` is the largest file in the port (376 census rows, 15 documented folds).
Re-baselined **95 → 99**. Its five flags are all explained and neither is a missing branch.

| AC-2 | P4 | `Actor.getArmorSkillPenaltyParts` | `Actor.cpp:11382–11427`, `Inventory.h:94` | The armour/shield magical-item test compared `item.Flags & 0x4000` in two places, with `IE_INV_ITEM_MAGICAL` only in a trailing comment. The port already had the named flag (`IE_INV_ITEM.MAGICAL`, exported from `Inventory.js`) and Actor.js already imported the enum for other flags. Now both sites read `IE_INV_ITEM.MAGICAL` with the `Inventory.h:94` cite — fourth magic-number fix of the sweep, after `TargetMode.Pick`, `DNJ.JUMP` and `HEURISTIC_WEIGHT`/`STEP_RADIUS`. | `fixed r1959` |
| MS-3 | P4 (measurement) | `scripts/port-depth.mjs` | — | The census pairs each upstream row to **one** JS definition by name. A body ported as a thin public entry plus a named helper therefore reads `SHALLOW` even when every upstream branch is carried by the helper: `OverrideVVC`'s six static `EffectRef`s became the module `OVERLAY_REFS` table; `UpdateDrawingState`'s whole `vvcQueue` walk (the disable-overlay skip, the `STATIC` pos, the erase-one-from-`vfxDict`, `P_RELEASE`) lives in `updateVvcCells`; `GetArmorSkillPenalty`'s 39 upstream LOC live in `getArmorSkillPenaltyParts`, the r1641 split of the ref and value overloads (wave-7 F19). This is the _pairing_ sibling of MS-1 (scan-shaped bodies) and MS-2 (folded rows) — with one difference worth stating: it is also the class FD-1 fixed on the feature side, so if the flags ever need to be zero for a gate, extending the one-level helper walk to the branch metrics is the change to make, and the reason it was _not_ made here is that it would score helpers twice when a helper serves two rows. | `documented r1959` |

With this file, **LB-1 is complete**: all 20 class-based partial files have been re-read (or their
existing audit re-verified) and carry `portPercent: 99`, the schema ceiling while `status` is
`partial`. Depth 59.1 % of a 64.9 % ceiling = 91.1 % of reachable, the residue being MS-1/MS-2/MS-3
rather than missing law.

## 2026-12-07 · r1958 — LB-1 files 15–18: four files whose flags were already closed

A batch re-baseline: each of these four was audited in Phase 1, each now censuses **0 flags / 0
unresolved**, and each carries one documented fold or none. Nothing to fix, so the round is the ledger
catching up — with the numbers written down so the next reader does not need to re-measure.

| File                             | Rows | Folded | Depth  | Ceiling | Reachable  | Was  |
| -------------------------------- | ---- | ------ | ------ | ------- | ---------- | ---- |
| `core/EffectQueue.cpp`           | 102  | 1      | 58.3 % | 60.4 %  | **96.6 %** | 95 % |
| `core/Scriptable/Scriptable.cpp` | 65   | 0      | 61.6 % | 63.0 %  | **97.8 %** | 97 % |
| `core/GUI/GameControl.cpp`       | 96   | 1      | 65.8 % | 66.5 %  | **98.9 %** | 98 % |
| `core/Scriptable/Movable.cpp`    | 30   | 0      | 60.9 % | 62.5 %  | **97.5 %** | 95 % |

The one thing this round _did_ change is `Movable`'s last flag, which was documentation: upstream has
two `SetOrientation`s — `(value, slow)` (`Movable.cpp:95–105`) and the one-line geometry form
`(from, to, slow)` that delegates through `GetOrient` (`:107–110`). The port cannot overload, so the
geometry form carries its own name; both spans are now cited at both bodies, and the merge is stated
where a reader meets it (the same treatment as `StatePolygon` and `GetWeaponSlot`).

Worth recording from the audits rather than re-derived here: `EffectQueue` is at 96.6 % because only
1522 of its 2521 lines are body LOC, and its remaining rows (`AddEffect`'s dispatch and the factored
`applyAndKeep`, `Cleanup`, `CheckProbability`, the one-line ref wrappers) were each read branch by
branch; `GameControl`'s seven flags were _documentation_ (four draw-path spans cited a different body,
`HandleDoor` ran past its brace, three functions carried two `/** */` blocks) and its one real gap —
`OnMouseOver`'s portrait-button pulse behind a host hook boot wired to `null` — became engine code at
r1821; `Scriptable`'s audit found a missing TRIGGERS trace in `SetLastTrigger` (`:642–657`).

## 2026-12-07 · r1956–r1957 — LB-1 files 13–14: `Spellbook.cpp` and `Projectile.cpp`, verified clean

Two re-baselines with no defect between them, so they share one section. Both were audited in Phase 1
(r1781 and r1778) and the census now finds a single flag in each; every flag was re-read this round.

**`core/Spellbook.cpp` — 92 → 99.** 59 rows, 0 unresolved, 0 folded, depth 64.8 % of a 66.0 % ceiling =
**98.2 % of reachable**. The one flag is `GetSpellInfoSize` (`:986–1003`): upstream's lazy
`if (!i) GenerateSpellInfo()` then `if (!type)` size-or-mask is the port's `if (spellinfo.length === 0)`
then `if (!type) return length`, with the same `1 << type & mask` count — branch counts are equal (3/3),
the LOC ratio is only lower because the reverse `while (i--)` becomes a `for…of`. The audit's one real
defect there (S-1, `RemoveSpell` sweeping memorization by the parsed id instead of the matched resref,
and never clearing `spellinfo`) was fixed at r1781 with three pins.

**`core/Projectile.cpp` — 94 → 99.** 71 rows, 0 unresolved, 0 folded, total missing depth **11 points**,
depth 64.8 % of a 65.3 % ceiling = **99.2 % of reachable** — the closest to complete of any LB-1 file.
Its one flag is the documented `SetTarget` overload merge (`:835–839`, the two-line free function the
class method replaces). The two rows that carry any gap are faithful in a way worth naming:
`UpdateChildren` (`:1443–1453`) is `children.filter(c => { c.update(); return c.isStillIntact(); })`,
exactly upstream's update-then-erase loop — and it is a textbook MS-1 case, scoring 0 branches against
upstream's 2; `GetEllipseOffset` (`:2171–2177`) keeps the integer arithmetic, `2 * trunc(sqrt(trunc(a*b/c)))`
being C++'s int division plus the `static_cast<int>` of the sqrt.

## 2026-12-07 · r1955 — LB-1 file 12: `GameScript.cpp`, where 43 % of the file lives elsewhere

`core/GameScript/GameScript.cpp` has the lowest depth in the whole census (18.2 %) and the plan's §4
order singled it out: "the ledger says only the debug dumps remain, but the census finds the JS
carrying a fraction of upstream's branch shape". The truth is neither: **14 of its 36 rows are
documented folds**, carrying 340 of the file's 788 upstream LOC (43 %), and the whole file's missing
depth is **11 points**. The port does not carry that fraction — `ScriptTables.js` and
`GameScript.js` do, as the fold reasons say (`SetupTriggers`/`SetupActions`/`SetupObjects` →
`createOpcodeTable`, four `Setup*` rows → `applyOverrides`/`applyFlags`, the two `InitializeObjectIDS`
rows → `readObjectLayouts`, `FindIdentifier`/`CheckSynonym` → the identifier and function-identity
lookups).

| MS-2 | P4 (measurement) | `scripts/port-depth.mjs` | — | A **folded** row contributes its upstream LOC to the denominator and nothing to the numerator, so a file whose laws live in a shared table module reads low no matter how faithful it is. This is the mirror of MS-1 (r1952, the scan-body bias): one depresses bodies that are written idiomatically, the other depresses files that are structured to share. A fold-heavy file's depth must be read next to the fold census — `GameScript` is 18.2 % of a 32.8 % ceiling _with_ 43 % of its LOC folded; its 22 carried rows are at 100 % of their branch shape (total gap 11 points). | `documented r1955` |

The three rows that do carry a gap were read: `CacheScript` (`:1816–1849`, 5 points) hands the
byte-level read to the BCS parser and adds a rule-12 log where GemRB is silent (`:1828–1830`);
`Response::Execute` (`:2142–2173`, 3 points) keeps all three action-flow limbs — `AF_IMMEDIATE`-or-
`AF_SCR_INSTANT`, `AF_NONE`, `AF_MASK` — and turns upstream's `static bool startActive` latch (`:2144`)
into a per-call question, documented at the body for the AC-1 reason; `CheckSleepException`
(`:2209–2220`, 2 points).

Re-baselined **91 → 99** (LB-4's schema ceiling).

## 2026-12-07 · r1954 — LB-1 file 11: `Map.cpp`, a false FEATURE-DROP, and a dead gate

`core/Map.cpp` (156 rows, 2188 body LOC) had five flags. Four are artifacts; the fifth was a bug in
the instrument, and chasing the two other FEATURE-DROPs it left repo-wide turned up a true (if narrow)
deviation in `Actor`.

| FD-1 | P4 (measurement) | `scripts/port-depth.mjs` | `Map.cpp:509` | `Map::UpdateScripts` asks `core->HasFeature(GFFlags::RULES_3ED)` inline; the port asks `this.#isThirdEdition(game)`, whose body names the flag. The census scanned only the paired body, so a correctly ported feature branch read as `FEATURE-DROP` — and rule 15 makes that flag the one nobody may wave away. The scan now follows **one level** of called helpers (`helperBodiesFor`, bounded, no recursion) and `Map`'s row is clean. Two FEATURE-DROPs remain repo-wide and both are explained: `Interface`'s is the class-vs-constructor pairing (the flag is ported at `Interface.js:1279`), `Actor`'s is AC-1 below. | `fixed r1954` |
| AC-1 | P4 | `CFGCache.currentGameType` | `Actor.cpp:271–277` | Upstream's `Actor::Actor` calls `InitActorTables()` only when `CFGCache.currentGameType != core->config.GameType` — once per process per game type, with a static `maxProjectileCount` beside it. The port declares `currentGameType` and **never reads or writes it**: `initActorTables(gameData)` is a pure function the boot assembly calls per boot (`boot.js:3549`), so a second game type in one process re-derives the tables rather than reusing the first game's. That is the safer behaviour, but the field's comment claimed a gate that does not exist. Comment rewritten to state the deviation; the field stays for struct parity. | `documented r1954` |

The four SHALLOW flags, each read against its span: `SelectObject` (`:86–142`) has **equal branch
counts** (13/13) — C++ spreads the height extraction over if/else blocks, the port uses ternaries and
one `Math.min` chain with the same comparison precedence; `GetColor` (`:159–174`) returns a module
table verified colour by colour against `includes/RGBAColor.h:95–107`; `GetActorCount` (`:1987–1999`)
and `GetScriptableByDialog` (`:2098–2126`) are scans whose **order** is preserved — actors, then the
`INFOPOINT_DIALOGS` gate, then infopoints, then doors.

Re-baselined **90 → 99**. Depth 59.2 % of a 62.2 % ceiling = 95.2 % of reachable.

## 2026-12-07 · r1953 — LB-1 file 10: `PathFinder.cpp`, the row the audit only named

`core/PathFinder.cpp` was audited at r1782 (33 rows, 12 flags → 1) and its ledger said 85 %. The census
now reports 0 flags and the file needs no doc work — but the audit's closing line, "the remaining and
largest rows (`FindPath` 193→157, `AdjustPosition*`) … r1231–r1236 already read and pinned", was the
one claim that had not itself been re-read, and `FindPath` carries **43.7 of the file's 57.7 missing
depth points** on its own. So this round read it statement by statement. No defect.

What the read _did_ verify, rather than assume:

- **The loop is bounded by upstream's own limit** (rule 21): one timeout check every
  `ITERATION_FREQUENCY_OF_CHECKING_TIMEOUT = 25` iterations against
  `FindPathTimeThresholdMs = 15 * 1000` (`:429–442`). The port's `++iterations % 25` matches, and the
  arithmetic is `elapsed > 15000` — a port-invented smaller bound would have looked identical in a
  passing test.
- **The heuristic is float32-faithful**: `floor(HEURISTIC_WEIGHT * sqrt(dx²+dy²) * COST_SCALE + 0.5)`
  with the float wraps in that order. `Math.round` would be wrong at half-values and
  `Math.hypot` would be a different (slower, differently-rounded) call — upstream's `:414–417` comment
  is explicit about not using it here.
- **Two square roots, two laws.** `ScaleDeltas` measures in tile space with `std::hypotf`
  (`:623–624`) because the navmap is anisotropic (16 px wide, 12 tall); the cost path uses `sqrtf`.
  The port already had both right, but nothing said why, so a future "unification" was one tidy-up
  away. It is now written at the body.

Two inline numbers became named constants with their cites: `HEURISTIC_WEIGHT = 1.5` (`:390`) — the
one number in the search that is a _choice_, since weight 1 makes A* optimal and 1.5 makes it cheaper
and slightly suboptimal — and `STEP_RADIUS = 2.0` (`:613`). Fourth and fifth magic-number fixes of the
sweep, after `TargetMode.Pick`, `DNJ.JUMP` and `MAX_OPERATING_DISTANCE`.

Re-baselined **85 → 99** (LB-4's schema ceiling). Depth 46.7 % of a 53.7 % ceiling = 86.9 % of
reachable, and MS-1 (r1952) explains most of that residual: this file is dense with tight scans.
Five pin files already cover it (`r1828-pathfinder-helpers`, `upstream-pathfinder-pins`,
`pathfinder-scheduler`, `pathfinder-worker`, `r1770-pathfinder-debug-log`), 29 tests green here.

## 2026-12-07 · r1952 — LB-1 file 9: `Game.cpp`, and a measurement that was biased against JS

`core/Game.cpp` is the largest file in the census (108 rows, 1641 body LOC) and was audited at r1819
([`audit-game-2026-12-06.md`](archive/audits/audit-game-2026-12-06.md)). Every one of its six flags was re-read this
round and all six are artifacts; the round's finding is not in the game logic but in the instrument.

| MS-1 | P4 (measurement) | `scripts/port-depth.mjs` | — | The branch count is unfair to idiomatic JS in one specific shape: an upstream `for` loop with an `if` inside costs two branch points, while the faithful port of the same scan — `arr.find(cb)`, `indexOf`, `some` — puts the comparison in a callback and scores **0**. In `core/Game.cpp` five such rows (`FindPlayer`, `InStore`, `InParty`, `FindMap`, `EveryoneStopped`) carry **30 of the file's 117 missing depth points** — a quarter of the deficit, from bodies that are exactly right. Counting the callback's branches was rejected: it would also score every `.map(x => cond ? a : b)` and inflate one-expression bodies. The bias is now written into the instrument's header and plan §3.1 so no later round reads a low depth as a verdict. | `documented r1952` |

The five remaining SHALLOW flags are the compact accessors the audit already explained, re-read here
against `Game.cpp:207–220` (`GetGlobalActorByGlobalID`), `:222–237` (`GetPC` — the `onlyAlive` quirk
still holds: `--slot` runs outside the `IsAlive` test, so a dead occupant yields null, GM-1 stays
disproven), `:259–274` (`DelPC`, keeps the selection pass), `:276–290` (`DelNPC`, no selection pass;
its `autoFree` only ever chose whether to `delete`) and `:510–523` (`GetPartySize`). The sixth, the
`GetSelectedPCSingle` OVERLOAD, is an honest merge of the `int` form (`:547–550`, which is the
`selectedSingle` field) with the `Actor*` form (`:552–561`); documenting both spans cleared it, as with
`Door::StatePolygon` in r1951.

These are not unprotected laws: `game-area.test.js` already pins `findPlayer`/`inStore`/`inParty`/
`getPC`/`getPartySize` slot semantics and `findMap`'s **last-wins** rule (upstream walks `Maps`
backwards, so the newest copy of a resref wins).

Re-baselined **81 → 99** (LB-4's schema ceiling); depth 52.4 % of a 62.6 % ceiling = 83.7 % of
reachable, which MS-1 now explains rather than leaving as an unexplained gap.

## 2026-12-07 · r1951 — LB-1 file 8: `Door.cpp`, crushed actors with no trace

`core/Scriptable/Door.cpp` is the first LB-1 file to reach **0 flags, 0 unresolved and 100.0 % of its
own ceiling** (depth 54.2 % of 54.2 %, 211 body LOC of 389) — every upstream body is branch-complete.
Teaching the census that a resolved overload is not a defect took two doc fixes; the read also found
one real defect.

| DR-1 | P4 | `Door.blockedOpen` | `Door.cpp:201–229` | Upstream calls `area->GetActorsInRect(rgn, GA_NO_DEAD \| GA_NO_UNSCHEDULED)` unconditionally (`:215`) and flags each found actor `DNJ_JUMP` so the pathfinder jumps them out of the closing door. The port asked for it as `area.getActorsInRect?.(…) ?? []`, so an area without the method found **nobody** — the actors in the door are crushed, silently. That is the GUI-16/GD-1 class a third time. Now the skip logs once per area (the `missingStencilReset` WeakSet beside it), and `r1951-door-blocked-open.test.js` pins both the log and the still-works path. | `fixed r1951` |

Two census flags were documentation, not defects: `DoorTrigger`'s constructor gained its
`Door.cpp:22–25` cite (upstream's member-init list becomes field assignment; the four parameters keep
upstream's order, which is _not_ the field-declaration order — worth stating because it looks like a
mistake), and `StatePolygon`'s OVERLOAD is an honest merge: upstream has `StatePolygon()` =
`StatePolygon(isOpen)` (`:42–45`) and `StatePolygon(bool)` (`:47–50`), which the default parameter
reproduces.

Third magic-number fix of the sweep: `setBase(IE_DONOTJUMP, 4 /* DNJ_JUMP */)` is now `DNJ.JUMP`
(`Actor.h:77`), after `TargetMode.Pick` (IP-1) and the `MaxOperatingDistance` re-verification (r1947).

Re-baselined **80 → 99** (LB-4's schema ceiling) with the new pin added to the record's test list;
`port:report` shows `Door.cpp 23/23 (100%) | 99% | 0` in the method census (27 rows in the depth
census), with `54.2%` in the measured-depth table.

## 2026-12-07 · r1950 — LB-1 files 6–7: the TTF pair, where a low depth is a seam

`plugins/TTFImporter/TTFFont.cpp` and `TTFFontManager.cpp` were the two lowest depths left in the
census (22.4 % and 32.8 %) and their records read 75 %. Both were audited at r1824
([`audit-ttf-2026-12-06.md`](archive/audits/audit-ttf-2026-12-06.md)); this round re-read all nine bodies and found
**no new finding** — but it settled the one question the numbers raise, which is why they are recorded
here.

**A low depth can mean "the body lives on the other side of a seam", not "half the behaviour is
missing".** `GetGlyph` is 55 upstream LOC against 11 JS LOC because `FT_Get_Char_Index` →
`FT_Load_Glyph` → `FT_Render_Glyph` → the pitch-to-width row copy → `CreateSprite` are one
`face.getGlyph(chr)` host call. What stays engine-side is exactly the law: the `FindGlyph` cache hit,
the three `AliasBlank` fallbacks (missing index, failed load, empty raster) and
`Paletted8Bit(palette, true, 0)` → `applyPalette(…, 0)`. Those are pinned in
`r1824-ttf-font-round.test.js` (4 tests) and `ttf-font.test.js`.

**The one detail worth checking, and it checks out.** Upstream builds the glyph sprite from
`Region(glyph->bitmap_left, glyph->bitmap_top, w, h)` but `Font::CreateGlyphForCharSprite` reads only
`Frame.w/h/y`, hard-codes `Point pos(0, Baseline - spr->Frame.y)` and carries an explicit FIXME —
"should we adjust for spr->Frame.x too?" (`Font.cpp:198–200`). So dropping `bitmap_left`, as the seam
contract does, is upstream's own shape rather than a lost offset.

`TTFFontManager` keeps every branch of `GetFont` across the boundary: the `ieWord` truncation of the
requested size, the non-scalable strike clamp (`:132–133`), `FT_Set_Pixel_Sizes(height, width)`
(`:135–137`), the error log (`:139–141`) and the `lineHeight` override from the strike (`:148`). Its
two r1824 deviations stand (the face opens in `getFont`; one face per font, because upstream's shared
`FT_Face` silently retargets a font's not-yet-rasterized glyphs).

Both re-baselined **75 → 99** (LB-4's schema ceiling). Depth stays 22.4 % of a 37.2 % ceiling and
32.8 % of a 49.4 % ceiling — those two numbers now record _where the seam is_, and the ledger notes say
so instead of leaving a reader to guess.

## 2026-12-07 · r1949 — LB-1 file 5: `GameData.cpp`, and a save that forgot to forget

`core/GameData.cpp` is the second file whose rows were already read end to end
([`audit-gamedata-2026-12-06.md`](archive/audits/audit-gamedata-2026-12-06.md): 51 rows, 0 unresolved, 4 flags → 2
documented folds + 2 fixed cite ranges). The two flags the census still reports are those folds, and
the file's most load-bearing write path produced one rule-12 defect.

| GD-1 | P4 | `GameData.saveStore` | `GameData.cpp:378–403` | Upstream ends by erasing the cached `Store` and deleting it (`:400–402`), so the next `GetStore` re-reads the STO that was just written. In the port the parsed-STO cache is host-side, so that eviction is the `forgetStore` seam — and the call was `this.svc().forgetStore?.(name)`: a host without the seam kept serving the **pre-save** store, silently. Now the skip is logged (`SaveStore: no forgetStore seam — a later GetStore may serve the pre-save …`), and the boot seam's inner `cache.forgetParsed?.()` became a direct call, since both live in one closure object and the `?.` could only ever hide a rename. | `fixed r1949` |

Read clean in this round, beyond the audit's rows: `SaveStore`'s four remaining limbs are faithful —
the null early return, the "Saving a store that wasn't cached." `error()`, the dead plugin-holder limb
(`putStore` is a direct function in the port; documented at the body), and `FileStream::Create`'s
implicit `CachePath` join, which is why the port writes `pathJoinExt(CachePath, name, "sto")`:
`Streams/FileStream.cpp:86–95` resolves `Create(fname, ClassID)` to
`Create(core->config.CachePath, fname, ClassID)`. Also confirmed: `GetSpecialSpell` keeps upstream's
asymmetry between `-1` (the `ignore` latch is set) and `0` (the first failing call), and its quirk of
re-reading `splspec` on every call when the loaded table has zero rows.

No new decision entry: GD-1 is the same class as GUI-16 (r1946), whose rule — `?.` on an engine service
must log — already covers it.

Census: 51 rows, 0 unresolved, depth **61.3 %** of a **65.0 %** ceiling (725 body LOC of 1115),
**94.3 % of reachable**. Re-baselined **70 → 99**; `port:report` shows `GameData.cpp 49/49 (100%) | 99% | 0` in the method
census, with `61.3%` in the measured-depth table.

## 2026-12-07 · r1948 — LB-1 file 4: `Inventory.cpp`, the lag LB-1 was named for

No new findings: this is LB-1's own case, closed from an existing audit rather than a new read.
[`audit-inventory-2026-12-06.md`](archive/audits/audit-inventory-2026-12-06.md) had already taken `core/Inventory.cpp`
through all 91 then-current rows against the oracle — 0 unresolved, 16 flags resolved to 4 recorded
artifacts, twelve cite rows fixed, and census defect **D-5** (a template expression masked as literal
text) fixed in the instrument. The four flags the census reports today are exactly those four, and the
two cheap ones were re-read in this round rather than assumed:

- `Init` (`Inventory.cpp:74–87`) — SHALLOW by LOC only. Ten statics reset to −1 plus `IWD2 = …`; the
  port keeps the same ten variables as module constants and resets them with chained assignments, so
  the set is identical and the LOC ratio is a spelling difference.
- `HasItemInSlot` (`:233–246`) — SHALLOW by LOC only, with an _equal_ four-way branch count (bounds,
  null slot, empty resref, equal resref); the C++ spells the last step `if (…) return false`.
- `GetEquipExclusion` (`:1896–1909`) — the r1769 deviation, stated at the body: there is no `FreeItem`
  because the port's `#getItemPointer` reads the slot's struct and caches nothing.
- `GetWeaponSlot` (`:1257–1261`) — the documented overload merge; the one-argument law is
  `getWeaponSlotFromQuick`.

Census: 92 rows, 0 unresolved, depth **65.5 %** of the file's **66.1 %** body-LOC ceiling (1478 body
LOC of 2237), i.e. **99.1 % of reachable**. Re-baselined **68 → 99** (LB-4's schema ceiling).
`port:report` now shows `Inventory.cpp 87/87 (100%) | 99% | 0` (method census) with `65.5%` in the
measured-depth table.

## 2026-12-07 · r1947 — LB-1 file 3: `InfoPoint.cpp` read, one magic target mode

Twelve upstream bodies read against the oracle; all twelve faithful in behaviour. Two shape defects
fell out of the read, neither changing what the engine does.

| IP-1 | P4 | `InfoPoint.getCursor` | `InfoPoint.cpp:113–127` | The port tested `targetMode === 5` where upstream branches on `TargetMode::Pick` (`GameControlDefs.h:58`). The value is right and both spellings agree today, but a bare `5` silently breaks if the enum ever moves and hides which of upstream's three `TargetMode` branches is being ported. Now `TargetMode.Pick`, with the non-Pick branch kept as upstream's `ST_PROXIMITY → Walk`. | `fixed r1947` |
| IP-2 | P4 | `InfoPoint.triggerTrap` | `InfoPoint.cpp:130–149` | The port inverted upstream's `if (!Trapped) {…} else if (Highlightable::TriggerTrap(…))` tail into an early `if (this.Trapped) return super.triggerTrap(…)`. Same result, but the early return hides that the untrapped branch is upstream's _fall-through default_, and it read as SHALLOW in the depth census (5 JS LOC / 3 branches vs 13 / 4). Rewritten to upstream's literal shape; census now 0 flagged. | `fixed r1947` |

| IP-3 | P4 | `InfoPoint.possibleToSeeTrap` | `InfoPoint.cpp:90–94` | The body carried no cite of its own — it was covered only by a module-level `:90–127` comment above a _different_ function, which is exactly the "a cite wider than its body hides drift" class from r1940. It also tested the type before the call, while upstream calls `CanDetectTrap()` first. Both corrected; the body now owns a `:90–94` cite and censuses 1/1 branches. | `fixed r1947` |

Read clean, cited in place: the ctor (`:24–40`, incl. the `USEPOINT_400`/`USEPOINT_800` feature
choice), `Reset` (`:42–45`), `SetEnter` (`:47–52`, the `IE_WAV_CLASS_ID` existence gate that decides
whether the enter sound is emitted at all), `GetUsePoint` (`:54–57`), `CheckTravel` (`:62–87`, the
`TEAM_MOVEMENT` and `ENP` gates and the `HasFeature` cursor rewrite), `PossibleToSeeTrap`
(`:90–94`), `CanDetectTrap` (`:96–101`), `IsPortal` (`:105–110`), `GetCursor` (`:113–127`),
`TriggerTrap` (`:130–149`), `Entered` (`:151–211`) and `dump` (`:213–256`).

`Entered` is the load-bearing one: upstream's two `goto check` jumps are reproduced as a single
predicate chain (bbox/outline containment, `TrapLaunch`/`TalkPos` within `MAX_OPERATING_DISTANCE`
for travel regions, `UsePoint` within it for use-point regions), the `INTRAP` latch and the
`actor.getDisarmingTrap() === getGlobalID()` bail-out are in upstream order, and the trap gate uses
the bitwise `(Flags & TRAP_NPC) ^ isInExtendedParty()` where a logical XOR would allow one extra
allegiance. `MAX_OPERATING_DISTANCE` was re-verified in the oracle: `GameScript.cpp:53` defines 40
and `:1744` multiplies by 3 under `AREA_OVERRIDE`, so 40 / 120 are both cited, not invented.

Re-baselined **90 → 99** (LB-4's schema ceiling) with all twelve spans enumerated in the ledger note;
`port:report` now shows `InfoPoint.cpp 12/12 (100%) | 99% | 0`. `TriggerTrap`'s four branches gained
a pinning case in `info-point.test.js` (the file had no direct `triggerTrap` coverage before).

Depth after the three fixes: **52.9 %** with **0 flagged** rows (was 51.2 % / 1 SHALLOW), i.e. 98 %
of the 54.0 % ceiling that a fully-carried file can reach — the denominator is the whole 261-line
file while the numerator weighs function bodies (141 body LOC). The one remaining gap is the
constructor's 2-of-3 branches, where the port collapses upstream's three `HasFeature` probes.

## 2026-12-07 · r1946 — LB-1 file 2: `Highlightable.cpp` read, one silent seek

Twelve upstream bodies read against the oracle; all twelve faithful, so the record's 87 % was the
LB-1 lag again. One rule-12 defect fell out of the read.

| GUI-16 | P4 | `Highlightable.setTrapDetected` | `Highlightable.cpp:259–268` | Upstream always reaches `core->Autopause(AUTOPAUSE::TRAP, this)` when a trap becomes detected. The port called `this.services.autopauseTrap?.(this)` — and the seam _is_ wired (`boot.js` `autopauseTrap` → `autopauseImpl`), but a host without it skipped the pause **silently**, which is the rule-12 class (a `?.` hiding a missing capability). Now logs the skip; pinned by `r1946-highlightable-traps.test.js` (5 tests). | `fixed r1946` |

Read clean, cited in place: `IsOver` (`:18–24`), `DrawOutline` (`:26–45`, both game-feature branches
of the polygon flags), `SetCursor` (`:47–50`), `TriggerTrap` (`:53–79`, including the "muck"
exception and the trigger order that makes `LastTrigger` the trap triggerer), `TryUnlock`
(`:81–132`: party-wide key search, `HasItemCore`, and the bag sweep when `RemoveItem` returns −1 —
`removeItemByRef` returns `{slot: -1}` for that case), `TryBashLock` (`:134–169`, the RULES_3ED
`lockDifficulty / 6 + 9` DC and the `lockDifficulty == 100` refusal), `TryPickLock` (`:171–210`, the
trained-skill zero and ×7 conversion), `DetectTrap` (`:215–238`, `skill >= 100 && skill != 256`
clamp, the 2e roll), `PossibleToSeeTrap` (`:240–243`), `VisibleTrap` (`:248–256`), `SetTrapDetected`
(`:259–268`), `TryDisarm` (`:270–317`, the `TrapRemovalDiff / 7 + 10` oddity and `trapDC = 100` for an
untrained 3e skill).

Re-baselined **87 → 99** (LB-4's schema ceiling) with all twelve spans enumerated in the ledger
note; `port:report` now shows `Highlightable.cpp 12/12 (100%) | 99% | 0`.

## 2026-12-07 · r1945 — the census population is now explicit, not status-derived (LB-4 fixed)

`port-methods.mjs` selected its twenty files by `status === "partial"`, so finishing a file removed
it from the census — and, because `port-status.mjs` only renders the method table when the census is
non-empty, it also took the report's whole "Method presence (measured)" section with it.

- `methodsCensus: true` on the twenty class-based files, added to `port-ledger.mjs`'s **durable**
  field set. The first attempt lost every flag on the next `port:ledger` run, because a record is
  rebuilt from that set and anything outside it is dropped; the symptom was an empty census, not an
  error.
- `censusMethods()` filters on the flag, never on status. Widening the status filter to `ported` was
  rejected in the same round: it drags in thirty records whose methods were never complete (161
  missing names).
- `core/Scriptable/Container.cpp` is now **`ported` / 100 %** and still measures 13/13, 0 missing.
- `scripts/port-methods.test.js` pins the membership: measured set == flagged set (twenty), every
  flagged record is a `port` with a target, and the ported `Container.cpp` stays measured.

The report's table is back at 20 rows (`Container.cpp | 13/13 (100%) | 100% | 0`).

Verified: `npm test` 7129/0/211, `npm run check` clean, `verify-status` 966 ports / 965 verified,
`port:report` regenerated.

## 2026-12-07 · r1944 — LB-1's first file, and the schema that blocks "done" (LB-4)

Started the per-file `portPercent` re-baseline with the smallest clean file,
`core/Scriptable/Container.cpp` (13 upstream bodies, 0 census flags). All thirteen were re-read
against the oracle and are faithful — including `RefreshGroundIcons`' `GetBAMSprite(icon, 0, 0)`,
`Draw`'s palette-index-1 hide/restore, `TryUnlock`'s non-consuming borrow and `CanDetectTrap`'s
`RULES_3ED` branch — so the record's 82 % was the LB-1 lag in its purest form.

| LB-4 | P3 | `port-files.mjs`, `port-methods.mjs`, `port-ledger.mjs` | — | The ledger schema refuses `portPercent: 100` on a `partial` record (`port-files.mjs:96` throws), while moving the record to `ported` **removed it from the measured population**: `port-methods` selected `partial` only (19 files, 1246 methods instead of 20/1259), so a file that genuinely finishes shrank the evidence as it improved. | `fixed r1945` |

A marker-count side effect worth recording: merging the duplicated `RefreshGroundIcons` doc block
removed one of its two `verified, unit-tested` phrases, which is honest (one law, one marker) but
trips `verify-status --strict`, so `docs/engine/verification-baseline.json` was lowered 966 → 965
**deliberately**, as the tool's own message invites. The TryUnlock marker was restored rather than
dropped.

## 2026-12-07 · r1943 — the SHALLOW tail read: `ScrollBar::AxisPosFromValue` returned a number, not an axis

Read of all 19 remaining SHALLOW/OVERLOAD/STUB rows in the GUI seam set, report first
([`audit-gui-shallow-2026-12-07.md`](archive/audits/audit-gui-shallow-2026-12-07.md)). Eighteen are delegations,
overload pairs or documented deviations; one is a real defect.

| GUI-14 | P3 | `ScrollBar.axisPosFromValue` | `ScrollBar.cpp:71–84` | Upstream returns a **Point** with the selected axis set (`State & SLIDER_HORIZONTAL ? p.x : p.y`); the port returned a bare number and every caller applied it to `.y`. Worse, `scrollDelta`'s early-out read the Control **flags** (`this.flags & SLIDER_HORIZONTAL`) rather than `State`, so a bar whose flags happened to carry `0x1000` took the x branch, found x == 0 and returned — a horizontal bar could never scroll at all, and a vertical one could be silently pinned. Now the Point contract is back, the axis test reads `state`, and the two `.y` readers (`:144`, `:162`) keep upstream's own FIXME shape. Pinned by `gui-controls.test.js` (selected-axis test) and `gui-control-window.test.js` (thumb coordinate). | `fixed r1943` |

The fix cost one extra full-suite cycle: the `axisPosFromValue` change made a test compute
`10 + 4 + Point(...) + 2` — a string, hence NaN — which sent a synthetic wheel event into
nonsense coordinates and blew the stack inside the scrollbar/value-change loop. The loop itself
(`ScrollView.scrollTo` → `updateScrollbars` → `ValueChange` → `scrollbarValueChange`) is bounded by
`Control::SetValue`'s change test and is upstream's own shape; the NaN came from the test, which now
reads `.y`. Worth remembering as a rule-21 case: a numeric/Point contract change can turn a test's
arithmetic into NaN and a NaN into an unbounded loop.

Verified-clean or explained: `Button::IsAnimated`/`SetPicture`, `Console` ctor, `EventMgr`'s
controller map, `Slider::DrawSelf`, `TextArea::OnMouseUp`, `TextContainer::DeleteContentsInRect`, the
four TextContainer OVERLOAD pairs, `View`'s `MarkDirty`/`DrawBackground`/`Draw`/`SetFrameSize`, and
`Window`'s `TrySetFocus`/`RegisterHotKeyCallback`.

## 2026-12-07 · r1942 — the GUI UNCITED tail: six files, one real repaint bug in `Slider::OnMouseUp`

Tenth per-file GUI read (plan §8 item 4), and the last UNCITED rows in the GUI set: eight rows
across `Button.cpp`, `Console.cpp`, `Progressbar.cpp`, `ScrollBar.cpp`, `Slider.cpp` and
`Font.cpp`. Six were constructors (the r1936 class-comment trap); one was a drifted span; one was
real.

| GUI-13 | P3 | `Slider.onMouseUp` | `Slider.cpp:134–141` | Upstream repaints **only when the knob leaves another state** (`if (State != IE_GUI_SLIDER_KNOB) MarkDirty();`) then assigns `State = KNOB`. The port forwarded to `onMouseCancel()` (a port addition), which marks dirty unconditionally — every stray mouse-up over a released slider queued a repaint that upstream never asks for. Now the conditional is explicit; pinned by `gui-controls.test.js`. | `fixed r1942` |
| GUI-13 | P4 | `Console.historyBack` doc | `Console.cpp:107–114` | The doc cited `97–103`, which is `HistorySetPos`'s neighbourhood after the last upstream rewrite; the six constructor docs (`Progressbar.cpp:15–21`, `ScrollBar.cpp:12–16`, `Slider.cpp:11–19`, `Font.cpp:178–180`) and `Button::SetAnchor` (`:680–683`) / `ScrollBar::ScrollDown` (`:99–102`) were missing or underspecified and are now cited per body. | `fixed r1942` |

With this the **GUI seam set has 0 UNCITED rows** (it was 128 when the per-file pass began at
r1933). What remains in those files is the documented SHALLOW/OVERLOAD tail: inline forms, folded
methods registered in `FOLDED`, and `switch`→`Map` shapes — each carrying its reason in the source.

Verified-clean area (do not re-audit blindly): `core/GUI/{Button,Console,Progressbar,ScrollBar,
Slider}.cpp` and `core/GUI/TextSystem/Font.cpp` — 0 UNCITED.

## 2026-12-07 · r1941 — `Window.cpp` read: two upstream methods fold into the responder-stack runner

Ninth per-file GUI read (plan §8 item 4). Four UNCITED plus three SHALLOW; the read found no
missing behavior, but it did find two upstream methods the port had never named.

| GUI-12 | P3 | `Window.js` (`setEventHandler`) | `Window.cpp:341–359` | `Window::SetAction` / `PerformAction` / `SupportsAction` had no same-named JS body: the port keys `eventHandlers` itself and runs handlers through `#runEventHandler` (the responder-stack entry). `SetAction` now carries the full cite; `PerformAction`/`SupportsAction` are registered in the `FOLDED` table with the line where their behavior lives — without that, the census relocated them onto `Control.js`'s same-named methods and reported them UNCITED forever (the D-1 sibling-collision class). | `fixed r1941` |
| GUI-12 | P4 | `Window.js` (`setFocused`) | `Window.cpp:221–224` | `Window::SetFocused` is a one-line forward to `TrySetFocus`; the port collapses both into `setFocused`, which is why its doc only named `293–314`. Cite now names both spans. | `fixed r1941` |
| GUI-12 | P4 | `Window.js` (`dispatchEvent` arm) | `Window.cpp:403–419` | `DispatchMouseUp` is inline in the `MouseUp` arm (accepted drop first, then the tracked view, else the target, then `#endDrag` + `trackingView = null`), which reads as SHALLOW. Registered as a fold instead of being duplicated. | `fixed r1941` |

The two SHALLOW rows that remain are explained in the source and are not gaps: `TrySetFocus`
(`:293–314`) is the inline form of the same law (three exits: same target, cannot lock, cannot
unlock), and `RegisterHotKeyCallback` (`:629–644`) does `find`+`erase`+insert where a `Map.set`
overwrites — the `key < ' '` refusal is ported, and that is the entire body.

Verified-clean area (do not re-audit blindly): `core/GUI/Window.cpp` — 0 UNCITED, 2 documented
SHALLOW.

## 2026-12-07 · r1940 — `GUIAnimation.cpp` read: faithful, and a cite that is too _wide_ hides its own drift

Eighth per-file GUI read (plan §8 item 4). Ten rows; four UNCITED. All ten bodies are faithful, and
the round turned up an instrument lesson that matters beyond this file.

| GUI-11 | P4 | `GUIAnimation.js` cites (14) | `GUIAnimation.cpp:34–48` etc. | Fourteen upstream spans pointed at an older revision: every method after `ColorCycle` was off by 4–8 lines (`PointAnimation::GenerateNext` cited `34–53`, real `34–48`; `ColorAnimation`'s pair `55–58`/`60–63`, real `50–54`/`56–59`; `SpriteAnimation`'s ctor markers `70`/`72`/`73`, real `62`/`64`/`65`; its `GenerateNext` `76–80`, real `68–72`; `ColorCycleSteps` `14`, real `10`). Re-read and rewritten; no body changed. | `fixed r1940` |

The lesson: `PointAnimation::GenerateNext` cited `34–53`, which **contains** upstream's `34–48`, so
`citeCoversSpan` accepted it and the row stayed clean while the range was wrong — the census only
ever asks "does a cite contain the upstream span", never "is the cite tight". A too-wide cite is
therefore invisible to every mechanical check (`check-oracle-cites` only validates
`1 ≤ start ≤ end ≤ lines`), and the drift is only found by reading the body against the oracle, which
is why this round-by-round pass exists. `docs/engine/lessons-learned.md` gets that as a generic rule
at the next refresh.

What the read confirms, for the record: `ColorAnimation::GenerateNext` blends in reverse
(`cycle.Blend(end, begin)`, `GUIAnimation.cpp:53`) — the shimmer starts at the _end_ color — and
`HasEnded` is `repeat ? false : current == end` (`:56–59`), so a repeating tint never ends;
`SpriteAnimation::GenerateNext` keeps the current frame when `NextFrame()` returns null (`:68–72`),
and `HasEnded` reads `anim->endReached` (`:74–77`). All already pinned by `gui-button-draw.test.js`
and the r1680 wave tests.

Verified-clean area (do not re-audit blindly): `core/GUI/GUIAnimation.cpp` — 0 flagged rows.

## 2026-12-07 · r1939 — `WindowManager.cpp` read: the stack bookkeeping is right, and the list points the other way

Seventh per-file GUI read (plan §8 item 4). Five UNCITED rows, all faithful; the round pins the
three that carry a rule and names the one port addition they contain.

| GUI-10 | P4 | `WindowManager.js` (5 rows) | `WindowManager.cpp:70–75` etc. | No behavioral divergence: `MarkAllDirty`, `IsOpenWindow`, `ModalWindow`, `SetCursorFeedback` and `MakeWindow` match upstream. `ModalWindow` carries one **marked port addition** — upstream dereferences `windows.front()` unconditionally (undefined on an empty list), the port returns null. | `fixed r1939` |

The direction fact this round had to settle: `MakeWindow` `push_back`s (`WindowManager.cpp:249`), so
the newest window sits at the _end_ of the list, and `OrderFront` inserts before `windows.front()`
(`:183–188`, `:214`) — which makes `windows[0]` the topmost window, not the newest. `ModalWindow`
then correctly reads `windows.front()`, and my first test draft (which assumed the newest was front)
failed against the port: the port was right. That direction is now written down in
`r1939-windowmanager-core.test.js` next to the assertion it explains.

Verified-clean area (do not re-audit blindly): `core/GUI/WindowManager.cpp` — 0 flagged rows.
Pinned by `r1939-windowmanager-core.test.js` (5 tests: mark-all, open/closed identity + lazy queue,
modal front rule + empty guard, the cursor-feedback swap, and the push_back order).

## 2026-12-07 · r1938 — `TextArea.cpp` read: the option index counts backwards, and does so here too

Sixth per-file GUI read (plan §8 item 4). Five UNCITED rows and the `OnMouseUp` SHALLOW row were
read against the oracle; all faithful. The round's real content is one index-order law and the doc
drift around it.

| GUI-9 | P3 | `TextArea.js` doc blocks (5 rows) | `TextArea.cpp:171–185` etc. | `onMouseOver` cited `165–178` (the pre-r1932 span; upstream's is `171–185`), the `LineHeight/TextHeight/OptionsHeight/ContentHeight` group shared one `520–530,614–621` block that fires for no body but the first, and the `ScrollDelta / ScrollTo / ScrollToY` group had the same shape. Split into per-body cites; no code moved. | `fixed r1938` |

The index law (`TextArea.cpp:160–169`): the option spans go into the selector with
`AddSubviewInFrontOfView` (`:50`), which inserts each new one at the _start_ of `subViews`, so the
list ends up back-to-front and `TextAtIndex` — which walks `subViews.rbegin()` — reads it as option
order. The port keeps `spans` in option order and indexes it forwards, which is the same answer by
construction; `onMouseUp` derives the index as `spans.indexOf(span)` where upstream walks `rbegin`
until it meets the span (`:193–197`), and that is also why its row is SHALLOW (16 upstream lines vs
4 — the loop is what is missing, not the behaviour). A miss would run past the end upstream; the
port just skips the selection, and now says so.

`gui-spanselector.test.js` gained the missing assertion that pins the order itself
(`spans[0] === subViews.at(-1)`), so a future refactor of either list cannot silently reverse the
option numbering.

Verified-clean area (do not re-audit blindly): `core/GUI/TextArea.cpp` — 0 UNCITED, the one SHALLOW
explained above.

## 2026-12-07 · r1937 — `ScrollView.cpp` read: the content-view box, one upstream quirk pinned

Fifth per-file GUI read (plan §8 item 4). Five UNCITED rows, the `Update` row and two OVERLOAD
artefacts were read; the port is faithful, and the round's product is a pin for a law that reads
wrong at first sight.

| GUI-8 | P4 | `ScrollView.js` doc blocks (4 rows) | `ScrollView.cpp:70–84` etc. | Three doc spans were drifted by one rewrite of upstream (`ContentView` class `15–91` → `15–89`, `WillDraw` `72–86` → `70–84`, `DidDraw` `88–91` → `86–89`), and `canScroll` carried **two** doc comments — the earlier one (`CanScroll 294–299`) was dead because a later block masks it. Fixed, and `r1616-scrollview-laws.test.js` carries the same drift in its header and two test titles (`126–131`/`126–217` → `294–299`/`294–402`). | `fixed r1937` |
| GUI-8 | P4 | `ScrollView.js` bodies (11 rows) | `ScrollView.cpp:39–68` | No behavioral divergence: `ContentView::SizeChanged`, `SubviewAdded`/`Removed`, `ResizeToSubviews`, `RemoveSubview`, `SubviewAt`, `Update`, `ScrollOffset`, `SetScrollIncrement`, `ScrollDelta` and `ScrollTo` all match, including the clamped `[viewport - content, 0]` origin range. | `fixed r1937` |

Read clean and cited in place: `SizeChanged` (`ScrollView.cpp:15–27`), `SubviewAdded` (`:29–32`),
`SubviewRemoved` (`:34–37`), `ResizeToSubviews` (`:39–68`), `CanScroll` (`:294–299`),
`ScrollOffset` (`:301–304`), `SetScrollIncrement` (`:306–314`), `ScrollDelta` (`:316–319`,
`:321–324`), `ScrollTo` (`:326–329`, `:331–352`), `RemoveSubview` (`:278–281`), `SubviewAt`
(`:283–287`), `Update` (`:289–292`).

The law worth naming is `ResizeToSubviews` (`:39–68`): the content view takes the **hull's width and
height**, not its far edge — `newSize.w = std::max(newSize.w, bounds.w)` where `bounds` starts as the
first subview's frame. A lone child at `(150,150,50,30)` therefore grows a 100×100 content view
**not at all** (hull 50×30 is smaller than the viewport); two children spanning `(0,0)–(200,180)` do.
My first draft of the test asserted the intuitive "grows to enclose the far child" and failed — the
port was right and upstream is quirky, so the test now states the quirk with its cite. Pinned by
`r1937-scrollview-content.test.js` (5 tests: the hull law, the resize-scrolls-content law, the
content-view mask in `SubviewAt`, the scroll clamp, and the shared step increment).

Verified-clean area (do not re-audit blindly): `core/GUI/ScrollView.cpp` — 0 flagged rows of any kind.

## 2026-12-07 · r1936 — `TextContainer.cpp` read: fifteen bodies clean, no behavior change

Fourth per-file GUI read (plan §8 item 4). The file's 15 UNCITED rows and its `DeleteContentsInRect`
SHALLOW row were read against the oracle. **No divergence**: every body matches upstream, so the
round is citations only — and the citations were wrong in a way worth recording, because three of
them pointed at the wrong revision of upstream entirely.

| GUI-7 | P4 | `TextContainer.js` doc blocks (7 rows) | `TextContainer.cpp:971–990` | Seven doc blocks cited the pre-r1932 revision's line numbers (e.g. `InsertText` said `926–946` while upstream's is `971–990`); each was re-read against the oracle and rewritten to the body's own span. Bookkeeping only — no ported line moved. | `fixed r1936` |
| GUI-7 | P4 | `TextContainer.js` class comments (4) | `TextContainer.cpp:269` etc. | The class-level comments carried the ctor span but the census attaches a doc block only to the definition it directly precedes, so `ContentContainer`, `TextContainer`, `TextSpan` and `Content::LayoutForPointInRegion` read UNCITED. Each body now has its own one-line cite (r1933 joint-doc rule, applied per body rather than per class). | `fixed r1936` |

Read clean and cited in place: `InsertText` (`TextContainer.cpp:971–990`), `FindContentForChar`
(`:955–969`), `DeleteText` (`:992–1008`), `BoundingBoxForLayout` (`:487–499`),
`ContentRegionForRect` (`:511–522`), `LayoutForContent` (`:501–509`), `ContentAtPoint`
(`:443–452`), `ContentContainer::SizeChanged` (`:373–382`), `TextContainer::SizeChanged`
(`:762–769`), `TextFrom` (`:692–706`), `SetMargin` (`:282–286`), the numeric `SetMargin`
(`:288–291`), `DeleteContentsInRect` (`:618–641`, read r1932), and the three ctors
(`:24–27`/`:29–32`, `:269–273`, `:644–647`).

The edit model is the part that earned the read: `SetCursor` clamps to `[0, textLen]`,
`InsertText` re-`SetCursor`s after the insert exactly as upstream, and `DeleteText` deletes the
_selection_ before the character behind the cursor — the two-argument forms in the port match
their upstream overloads one for one, including the `textLen` bookkeeping.

Verified-clean area (do not re-audit blindly): `core/GUI/TextSystem/TextContainer.cpp` — 58 rows,
0 UNCITED, 0 real SHALLOW (the remaining five flags are OVERLOAD pairing artefacts plus the
delegation row above).

## 2026-12-07 · r1935 — `View.cpp` read: one real repaint gap in `ResizeSubviews` (**GUI-6 fixed**)

Third per-file GUI read, and the largest flagged set in the set (24 UNCITED + 3 SHALLOW + 1 STUB).
Twenty-three rows were citation-only; one was a real missing call.

| GUI-6 | P3 | `View.resizeSubviews` | `View.cpp:601` | Upstream `ResizeSubviews` ends with `MarkDirty()`; the port's did not, relying on `setFrame`'s own mark. But `ContentContainer::SizeChanged` assigns the frame **directly** (it cannot call `SetFrame`, which would recurse through `SizeChanged`) and then calls `ResizeSubviews` (`TextContainer.cpp:580–585`) — on that path upstream's mark is the only repaint request, so a re-laid-out text container's option/span children could keep their old pixels until something else dirtied the view. Fixed; the law is now pinned by 8 tests. | `fixed r1935` (`r1935-view-resize.test.js`) |

Read clean and cited in place (each row now names its own body): `ResizeSubviews` (`:567–602`),
`SubviewAt` (`:517–532`), `ContainsView` (`:534–553`), `ConvertPointToSuper`/`FromSuper`
(`:310–313`, `:315–318`), `ConvertPointToWindow`/`FromWindow` (`:320–327`, `:329–336`),
`ConvertPointFromScreen` (`:348–356`), `ConvertRegion*` (`:358–392`), `RemoveFromSuperview`
(`:458–465`), `SetFrame` (`:604–608`), `SetFrameOrigin` (`:610–619`), `SetAutoResizeFlags`
(`:653–656`), the `Mouse*`/`Touch*`/`Controller*` forwarders (`:730–801`), `OnControllerButtonUp`
(`:875–892`) and the constructor (`:31–33`).

The autoresize law is worth naming because its flag names mislead: `if (ResizeRight) { if
(ResizeLeft) w += d; else x += d; } else if (ResizeLeft) x += d;` (`View.cpp:575–583`) — a
**single** side only moves the child, and only both sides stretch it. The r1935 test pins every
combination, both directions, and the clamping, so a later "cleanup" cannot quietly re-anchor it.

`core/GUI/View.cpp`: UNCITED 24 → 0. GUI seam set: 71 → 47.

## 2026-12-07 · r1934 — `EventMgr.cpp`'s eleven UNCITED bodies read clean

Second per-file GUI read (plan §8 item 4). The eleven UNCITED factory/monitor rows were read
against the oracle; all eleven are faithful, so the round's product is the citation they were
missing plus one documented shape conversion:

| area                                                         | verdict                                                                                                                                                            |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CreateMouseMotionEvent` (`:387–404`)                        | faithful — live `mouseButtonFlags`, `delta = MousePos() − pos`; its inline note cited `:413`, which is inside `CreateMouseWheelEvent` (drift, fixed to `:398–399`) |
| `CreateMouseWheelEvent` (`:406–413`)                         | faithful — a motion event retagged with the wheel vector as its delta                                                                                              |
| `CreateKeyEvent` (`:415–434`)                                | faithful — printable window `' ' … GEM_LEFT`, SHIFT case; its note cited `:437–444` (drift → `:429–431`)                                                           |
| `CreateTouchGesture` (`:471–482`)                            | faithful — a copy of the touch with `mod` cleared and `dTheta`/`dDist` added                                                                                       |
| `CreateTextEvent` (`:484–496`) ×2                            | faithful — the `const char*` overload only converts, both land one payload                                                                                         |
| `CreateControllerAxisEvent` (`:498–507`)                     | faithful — `{axis, axisPct, axisDelta}` + `isScreen`                                                                                                               |
| `CreateControllerButtonEvent` (`:509–525`)                   | faithful — the static mask is stamped before the pressed bit is applied, so A (bit 0) never records; already pinned in `gui-eventmgr.test.js`                      |
| `CreateRedrawRequestEvent` (`:527–533`)                      | faithful                                                                                                                                                           |
| `RegisterEventMonitor`/`UnRegisterEventMonitor` (`:356–367`) | faithful — upstream's function-static `id` is the instance counter                                                                                                 |
| `KeyEventFromController` (`:115–139`)                        | faithful — DPad only, `keycode = 0` otherwise; SHALLOW is the switch-vs-map artifact                                                                               |

**Documented deviation (new in this round):** C++'s `Event` is a tagged union and every helper
zeroes it first (`Event e = {}`). A JS object has no union, so payload fields live at the top level
(`event.deltaX`, `event.button`, `event.numFingers`, `event.dTheta`) and unset fields read as their
zero default — including `isScreen: false` on non-screen events. That convention was implied by
every helper and written nowhere; it is now a header note in `EventMgr.js`.

GUI seam set: UNCITED rows 82 → 71 (128 at r1933's start). `core/GUI/EventMgr.cpp` is down to its
single SHALLOW artifact.

## 2026-12-07 · r1933 — the UNCITED flag could not see joint doc blocks (**LB-3 fixed**)

Reading `core/GUI/Control.cpp`'s ten UNCITED rows showed the flag was wrong about eight of them:
the port writes one doc comment per _related pair_ ("OnMouseEnter / OnMouseLeave
(Control.cpp:296–304)"), it sits above the first method, and the census only attributed a doc block
to the definition it precedes — so every second body read as "no cite at all". The bodies were
faithful; the instrument was counting citations by adjacency.

| LB-3 | P3 | `scripts/port-depth.mjs` UNCITED | the census, GUI seam set | A joint doc block cites several upstream methods but counted for one, inflating UNCITED: 128 GUI rows before, 82 after. Fixed with `sharedDocsFor()`: each definition is handed the preceding definition's doc block, and `jsFunctionMetrics` counts those cites **only when that block names this upstream method**, so the rule cannot hand a body a citation it never made. Pinned by one test in `scripts/port-depth.test.js` (61 tests). | `fixed r1933` (instrument + 1 pin) |

Verified clean in the same pass: all ten `Control.cpp` UNCITED bodies read faithful against the
oracle (`SetActionInterval`, `SupportsAction`, `PerformAction`, `IsFocused`, `IsDictBound`,
`ClearActionTimer`, `StartActionTimer`, `OnMouseLeave`, `OnTouchUp`, `HandleTouchActionTimer`).
Six cites were added or corrected so each body names its own source (`Control.cpp:57–63`,
`:65–68`, `:70–92`, `:202–205`, the Clear/Start pair, `:335–345` — the old `52–55` pointed at
`RemoveAction`'s tail, i.e. the r1932 drift class again). `core/GUI/Control.cpp` is now the first
GUI file with **0 flagged rows**.

## 2026-12-07 · r1932 — the GUI cites point at an older upstream (**GUI-5: 41 fixed, remainder open**)

The two drifted cites found in r1930 were the visible edge of a class: the GUI ports were written
against an older revision of their `.cpp`, so their doc-block spans drift further the deeper into
the file they point (`TextContainer.cpp` gained the `ContentContainer` block, so its offset grows
+12 → +52). Report: [`audit-gui-cites-2026-12-07.md`](archive/audits/audit-gui-cites-2026-12-07.md).

| GUI-5 | P3 | the 18 GUI port files with cites (`TextSystem/TextContainer.js` worst) | the census's C++ scanner; `check-oracle-cites --strict-names` | 182 cite/comment pairs disagree with the current oracle. **41 were provable** (the name has exactly one candidate whose body length equals the cited length, within 80 lines) and are rewritten: `TextContainer.js` 21, `TextArea.js` 5, `Console.js` 3, `View.js` 3, `Window.js` 2, `Control.js` 2, and one each in `EventMgr.js`, `GUIAnimation.js`, `GUIScriptInterface.js`, `Font.js`, `WindowManager.js`. `--strict-names` drops 1018 → 994. The other 141 are mostly _not_ drift (intentional sub-line pointers, overload pairs the probe mis-attributes, bodies that genuinely changed); they are settled per body during the §2.1 re-reads, never by mass-shifting a cite nobody read. **r2126 settled 57 more, each read against its body**: `TextContainer.js` 12 + `TextArea.js` 1 + the r1611 pin 3 (a stale header numbering — every getter's true line read out of `TextContainer.h`, e.g. `ContentFrame` 41→48, `Editable` 214→255, `TextColors` 220→279; the pin's `CursorEnd` 885→936, `FindContentForChar` 909→955), `GUIScript.js` 39 re-anchored to the true definition spans (`GetModalState` 11887→11078, `IsValidStoreItem` 7218→7206, `GetINIQuestsKey` 5230→5194, `Main`-class drifts of thousands of lines; four spans re-read line by line and verified), `Interface.js` 21 (`LoadEncoding` 3045–3093→**1607–1662** and its three in-body sub-cites, `AskAndExit` 1090→1988, `initAudio`'s whole statement map +3, `Main` 1029–1083→the do-loop 1030–1079). The tracker itself was corrected: it counted a **range inside the named function's own definition** as drift, so precise sub-line pointers (three `HandleFlags` branches, `GetSprite`'s palette lines) were reported as errors. `check-oracle-cites` now accepts that shape (definition span by brace match) and reports it separately — **131 accepted, so the honest backlog is 829, not 1017**; `--suggest` prints, under each drift, the cited line and the nearest lines that do mention the name, and `--only <path>` narrows the scan. **r2127 settled 36 more in `boot.js`** (43 rows → 9): the seams cite the _statement_ or the _definition_ they supply, so each row needed the shape read first — `core->Time.GetHour` is the DAYTIME row at `EffectQueue.cpp:2405` (cited 2425), `game->GetGlobal("CHAPTER", 0)` is the CHAPTER_CHECK row at `:2451` (cited 2444), `GlobalTimer::SetScreenShake` is `:266–278` (cited 150–156), `Interface::IsAvailable` `:1287–1290` (cited 543–546), `DisplayMarkupString` `DisplayMessage.cpp:139–144` (cited 133–138), `GameControl::SetScreenFlags` `:2775–2781` (cited 315–320), `Interface::LoadEncoding` `:1607–1662` (cited 3045–3093). Rows whose numbers were _right_ but whose shape was wrong were reworded, not renumbered (`GameGetPartyGold`/`GameGetFormation` `:4877–4887,:4931–4953`; `Projectile.cpp:222`, `:1560,1491`). Two rows are **wrong-file**, not drift and are left open for the next block: `Interface::SetEventFlag` is a header inline (`Interface.h:715`, was cited as `Interface.cpp:617–620`) and `HandleFlags (GUIScript.cpp:355–358)` names a file that never mentions it. The keyword-table class was measured before deciding anything: 25 of the 806 rows are `{ "objitemcounteq", GameScript::NumItems }` registrations whose JS name is the uppercase trigger keyword, too few to justify teaching the checker a lowercase-string rule. **r2128 took `GameScript/StatTriggerLinks.js` 25 → 0 — the first file with no drift left.** Its rows were three documented shapes, and the shape decided the edit: **registration rows** (`// ObjItemCountEQ (GameScript.cpp:360)`) cite `{ "objitemcounteq", GameScript::NumItems, 0 }` — the number was right in all 17, only the uppercase JS keyword could never match the lowercase table string, so each became `X = the registration row at GameScript.cpp:NNN, aliasing <handler>` (plain cite, range-checked); **grouped pointers** were split per name (`Race / Gender (Triggers.cpp:1898–1927), General / Specifics (:471–505)`); **real drift** was four neighbouring handlers — `Acquired` 1217–1230 → **1201–1212**, `PartyHasItemIdentified` 1246–1260 → **1232–1244**, `InventoryFull` 1262–1276 → **1246–1258**, `CalendarDay` 3231–3244 → **4237–4244**, plus `CheckItemType` 3011–3014 → **3019–3022**. Two rows named something the oracle does not have and were reworded against the evidence rather than renumbered: `Interface::Setup (Interface.cpp:322)` — there is no `Interface::Setup` (the latch is in the constructor) — and `Format truncates at the NUL (CString.h:160)`, where `NUL` is the concept on a line that does hold `str[LEN] = '\0';`. **r2129 cleared two test files (42 rows).** `test/fxopcodes.test.js` 29 → 0: its titles name an _effect_ and cite the handler line, so the two never match by name — each title now names the handler the line really is (`Protection:Projectile sets IMM_PROJECTILE — fx_protection_from_projectile (FXOpcodes.cpp:3317)`); the pass also caught a **wrong name**: `// RemoveEffectsFromLevel (EffectQueue.cpp:843)` — no such function exists, the real one is `EffectQueue::RemoveLevelEffects` at **:1655** — and three off-by-a-few spans (`FistHitModifier` 7679 is its label, the handler is 7680; `TimelessState` 7958 is `{`, the handler is 7957; `FindTraps` cited mid-body 4878, the handler starts 4840). `test/stat-trigger-links.test.js` 13 → 0: every title listed N trigger names against M≤N numbers, so the checker paired the last name with the first number; rewritten as ordered per-name pairs, which exposed three **missing/incorrect** entries — `AnyPCOnMap` had no number (2895), `HasImmunity` had none (the handler is `HasImmunityEffects`, 4169) and `ActionListEmpty` cited `ObjectActionListEmpty` (1493, correct is 1507). Every one of the ~40 numbers in those titles was then re-read against its definition. **r2130 taught the tracker Python and cleared two files.** GUIScripts are indentation-scoped, so the enclosure test (a range inside the named function's own definition) only knew C++ brace blocks — the checker now derives a `def`/`class` span from the next non-blank line indented no deeper than its header, which accepted **38** Python sub-line pointers across the tree (`CloseStoreWindow (GUISTORE.py:117–121)` really is inside `def CloseStoreWindow` at 111). `GUIScripts/GUISTORE.js` 18 → **0**: real drift was six of them — `IncreaseReputation` cited `GUIScript.cpp:7754–7769` (a `GetDrink` line; the handler is **4845–4862**), `QueryInteger` cited `GUIScript.cpp` but lives in `GUIClasses.py:266`, `ChangeStoreItem` cited 7471 (a `Flags ^=` line; handler **7605**), `IsValidStoreItem` cited 7245–7285 (true span 7206–7284), and the four `OpenStore*Window` names cited body lines instead of their `CreateTopWinLoader` assignments (535/702/804/967). `Scriptable/Actor.js` 10 → **0**: every row named _prose_ (`Time`, `EffectRefs`, `HP`, `Mage`, `Image`, `Pos`, `PCFs`) in the `Name (File:range)` shape — one real number was short (the CON-bonus block cited 2837–2840, the `newHP` math starts 2829) and the rest were reworded so the name is not pretending to be the cited symbol. **r2131 cleared `plugins/GUIScript/GUIScript.js` (49 → 0) and `core/Interface.js` (18 → 0).** The GUIScript rows were the tail of the r2126 finding — the file was written against a much older `GUIScript.cpp` — and 46 of them re-anchor cleanly onto their `static PyObject* GemRB_<Name>` definitions (`GameControlLocateActor` 3211–3229 → **3249–3266**, `AddGameTypeHint` 344–357 → **12672–12685**, `GetJournalEntry` 4707 → **5043–5064**, `ClearActions` 3136–3175 → **10740–10760**, `SaveGame_Get*` 2072–2142 → 4410–4526, `SetMap*` 4780–4925 → 9842–9984). Three needed a read: a section header whose numbers are _sections_ (`Table / Symbol`), a two-name doc block (`GetJournalSize` 5004 / `GetJournalEntry` 5043), and the `StoreActionType::Optional` enumerator (Store.h:44 is `Donate`, Optional is **38**). `core/Interface.js` had eighteen member/define cites and **four named things that do not exist** upstream: `InitSlotTypes` (the law is `struct SlotType` + the ctor's slottype block), `SetINIConfig` (the member is `INIConfig`, Interface.h:695), `Interface::Init` (the cited lines are LoadGemRBINI's `ASSIGN_RESREF` block) and `MainLoop` (`Interface::Main`). Real homes were off by hundreds of lines: `symbols` 336→**298**, `GameFeatures` 698→**306**, `SlotTypes` 80→**369**, `EventFlag` 186→**366**, `ControlStatus` Interface.h:68→**Game.h:262**, `MOUSE_ALL` InterfaceConfig.h:78→**WindowManager.h:39**, `GetCutSceneRunner` 451→**453**. **r2132 cleared four more files (41 rows).** `core/Map.js` 10 → 0 (the Map.h inline getters were cited up to 80 lines off: `GetAllActors` 363→**446**, `GetAmbients` 392→**561**, `GetAnimationCount` 417→**412**, `GetFirstAnimation` 425→**395**; `IsExplored` 720–725→**2716–2719**, `UpdateSpawns` 2210–2219→**2915–2932**, `HasActor` 1773–1795→**2578–2586**). `core/Strings/CString.js` 8 → 0 (`NoTransform` 11–14→**33–36**, `CopyFrom` 71–84→**93–106**, and the six `struct`/`using` comparators mapped by hand because a cite can name a _type_: CstrHash **38–54**, CstrHashCI **56**, CstrLess **58–70**, CstrLessCI **72**, CstrEq **74–82**, CstrEqCI **84**). `GUIScripts/GUICommonWindows.js` 10 → 0 (every function ~18 lines early: `SetTopWindow` 231–268→**224–252**, `OpenWindowOnce` 270–277→**254–260**, `ToggleWindow` 279–291→**262–273**, the four drag/portrait handlers, `SelectionChanged` 361–379→**343–363**). `GUIScripts/pst/GUIJRNL.js` 13 → 0 — and the cause was **ambiguity, not drift**: five GUIScripts ship a `GUIJRNL.py` (bg1/bg2/iwd/iwd2/pst), the port is the pst variant, and an unqualified cite resolves to whichever the checker indexed first, so every number was being read against another game's journal. The cites now say `pst/GUIJRNL.py`, and with that the ranges line up against the pst functions (`OpenQuestsWindow` **78–133**, `OpenBeastsWindow` **222–262**, `OpenLogWindow` **315–358**). **r2133 cleared thirteen files (83 rows) — 563 → 480.** The shapes were mostly positional, but four rows were not drift at all. `apps/game/gui-window.js` 9 → 0: `GUIFactory::LoadWindowPack` does not exist (the implementation is `CHUImporter::LoadWindowPack`, **CHUImporter.cpp:479–497**); `Interface::RunFunction (Game.cpp:869–872)` pointed at a `LoadProgress(100)` error return, the LoadScreen calls are **Game.cpp:856–859**; `GetSpell / PlaySound (GUIScript.cpp:8349–8377)` was a two-name block and is split per name (`GetSpell` **8349–8385**, `PlaySound` **3738–3780**); `GetRumour` 7815–7831→**10104–10115**; `SECONDS (GUIScript.cpp:4775–4782)` put a **unit** in the name slot and is now `GemRB_GetGameTime` **4775–4781** (its body is the ticks÷`defaultTicksPerSec` division); `GameControlLocateActor` is a **GUIScript binding, not a GameControl method** — `GemRB_GameControlLocateActor` **GUIScript.cpp:3249–3266** (it calls `gc->SetLastActor`); `Region (WindowManager.h:141)` is the `Region screen` **member at :71**. `GUIScripts/ActionsWindow.js` 8 → 0: seven definition re-anchors (`HasAnyActiveCasterLevel` 497–509→**1429–1439**, `CanUseActionButton` 478–495→**1405–1427**, `SetQSlotBtn` 301–322→**1382–1403**, `SetupActionButton` 324–547→**1327–1567**, `SetupItemAbilities` 201–290→**152–263**, `EquipmentPressed` 1190–1200→**1205–1214**, `SortUsableSpells` Spellbook.py 76–95→**169–185**) plus the `SELECTED` constant, whose branch sits inside `SetupActionButton` (**1356–1357**, accepted sub-line). `plugins/MVEPlayer/MVEPlayer.js` 5 → 0 — the whole `FrameResult` chain was cited one function early (`CopyFrame` 199–212→**179–190**, `ProcessChunksForFrame` 214–222→**192–201**, `ProcessSegment` 246–301→**237–278**, `UpdateFrameDuration` 303–318→**280–294**, `UpdateVideoMode` 320–331→**296–307**). `plugins/CREImporter/CREImporter.js` 5 → 0 (`ReadSpellbook` 711–758 had been pointed at `GetMemorizedSpell` → **1147–1207**; `ReadChrHeader` 438–455→**619–700**; `SetScriptName` 86–88→**83–87**; the two spell holders were **swapped** — `GetKnownSpell` 738→**721–730**, `GetMemorizedSpell` 729→**711–719**). `core/SaveGame.js` 7 → 0 — every header getter sat one neighbour up (`GetPortraitCount` 22→**26–29** through `GetSlotName` 50→**51–54**; the inline bodies make the block 26/30/34/38/42/46/51). `core/GameScript/ActionLinks.js` 7 → 0 (`RestUntilHealed` 5520–5537 is the **RestParty** line → **5566–5570**; `SetHP` 438 is `SetFaction` → **452–464**; `CreateCreatureObjectOffset` 811–814→**815–818**, `…OffScreen` 816–819→**820–823**, `ChangeAIType` 1010–1053→**7072–7115**). Two named things that do not exist upstream were reworded against the action table instead of renumbered: `Backstab` is the **`backstab` row aliasing `GameScript::Attack`** (GameScript.cpp:530) and `AllowAreaResting` is the row for `SetAreaRestFlag` (:55–64). `plugins/SDLVideo/DPadSoftKeyboard.js` 6 → 0 (all six 3–4 lines early, `StartInput` 12–19→**9–16** … `RemoveCharacter` 54–66→**51–64**). `core/OccupancyBitmap.js` 6 → 0 (`Bit` 118→**121**, `Clear` 27–32→**41–46**, `ClearRange` 34–42→**58–66**, `Set` 44–51→**68–75**, `Reset` 53–66→**77–89**, `Test` 68–73→**91–95**; the cites had been read off the template header rather than the members). `core/GameScript/DialogLinks.js` 6 → 0 — the **camelCase-keyword** shape again: `NumberOfTimesTalkedTo` can never match `{ "numberoftimestalkedto", GameScript::NumTimesTalkedTo, 0 }`, so each became `keyword → Symbol (GameScript.cpp:NNN)` with the (correct) numbers kept. `core/GUI/EventMgr.js` 6 → 0 (three `enum` cites started past their own header — `InputAxis` 65–71→**62–68**, `ControllerButton` 73–89→**70–87**, `EventTypeMask` 181–200→**177–210** — and the three controller→mouse adapters were 6–14 lines early). `core/Audio/BufferCache.js` 6 → 0 (`AudioBufferCache` alias 29→**32**; the LRUCache cites named the _eviction_ half — `Lookup` 84–90→**102–108**, `Touch` 92–103→**110–121**, `Remove` 105–118→**123–137**; the two capacity rows are **member declarations**, so `AudioPlayback`/`AmbientMgr` in the name slot had nothing to match and are now written as the members they are). `GUIScripts/GUICommon.js` 6 → 0 (`GetClassRowName` 316–331→**342–357**, `HasMultiClassBits` 333–341→**359–367**, `GetKitRowName` 305–314→**327–339**, `IsDualClassed` 343–344→**368–370**; `GUISystemVariable` is not a symbol — `SV_TOUCH` is the **enumerator at GUIScript.h:22**; `GetIniText` does not exist, the ini read is `PrepareINIKeyList` GUIOPTExtra.py:107–167). `boot.js` 6 → 0 (`EffectQueue::ResolveEffect` 141–150→**2265–2269**; `HandleFlags (GUIScript.cpp:355–358)` → **Interface.cpp:816–894**, the r2127 leftover; `GetRumour` →10104–10115; `GameData (Interface.cpp:1145)` → the ctor's audio block **1147–1150**, with `gamedata` at **302**; and a second **variant-ambiguous** cite, `LoadScreen.py:53` → `bg2/LoadScreen.py:41`). Thirty of the eighty-three were re-verified span-end-to-span-end against the oracle before writing (signature line, closing brace, blank line). **r2134 cleared five more files (25 rows) — 480 → 455.** `core/Video/Video.js` 5 → 0 and `core/Region.js` 5 → 0 were pure one-line shifts in header getters (`Size` 35→**36**, `Origin` 36→**37**, `Rect` 37→**38**, `SetOrigin` 39→**40**, `RenderOnDisplay` 46→**47**; `IsZero`/`IsInvalid` `Region.h` 41/42→**43/44** for the point and 133→**137** for the region — `Region.h` carries both overloads, so the pairing had to be read; `PointInside` 135→**139**, `Maximum` 176→**177**). `core/Projectile.js` 5 → 0: `GetName`/`GetType` off by one (319/320→**320/321**), and three rows that named the **port's own method** rather than the upstream site — `MissileSound` is the sound block inside `Projectile::Setup` (**327–332**), `ExplosionSound` is `InitExplodingPhase1`'s play plus `SpawnChildren`'s `AreaSound` branch (**1490–1492**, **1787**), and `TypeError` was a **JS error type in the name slot** (a concept cite — rewritten as prose). `core/GUI/View.js` 5 → 0 (`ViewFlags` enum 56–60→**61–65**; `SetCursor` 216–217→**254**; `BlitFlags::NONE` 150→**151**, the default-argument line; `DidDraw` 97–98→**121**; `GetScriptingRef` 962–967→**958–964**). `GUIScripts/InventoryCommon.js` 5 → 0 (`MouseEnterGround` 237–240→**234–237**, `MouseLeaveGround` 242–245→**239–242**, `GetIWD2RestrictedClassesAndKits` 332–368→**327–361**, `GetPSTPersonalizedRef` 918–926→**944–951** — it had been pointed at a _call_ of itself, and the `core->GetString` row is now `SetViewTooltipFromRef` **1399–1405**, the function that actually resolves the tooltip strref). Rule 17's refresh also landed (r2123–r2133 → `lessons-learned.md`: a reference is a claim about a _subject_, the four truthful cite forms, variant-qualified paths, grouped cites hiding omissions, the tracker itself as code, and span ends verified). **r2135 cleared five more (20 rows) — 455 → 435.** `plugins/SDLVideo/SDLVideo.js` 4 → 0 (`InCutSceneMode` 1817–1824→**2452–2463**, `DisableGameControl` 3786–3792→**3625–3629** — both cited a _neighbouring_ Interface method, not a shifted copy — and the two refresh-rate getters off by one, 58/59→**59/60**). `plugins/MUSImporter/MUSImporter.js` 4 → 0 (`Initialized` member 28→**31**, `OpenPlaylist` 50–139→**46–134**, `IsPlaying` 53→**65**, `IsCurrentPlayList` 265–269→**276–280**). `core/Strings/String.js` 4 → 0 — every helper was cited at the `template<typename STR>` line above it, so the numbers were right and the _name_ was one line early (`FindFirstOf` 30–39→**41–48**, `RTrimCopy` 93–98→**101–105**, `LTrim` 100–104→**108–111**, `TrimString` 106–111→**114–118**). `core/ScriptEngine.js` 4 → 0 (`UnregisterScriptingRef` 29–37→**26–35**; the three pure virtuals are declared one line after the cite, `Init` 196→**199**, `LoadScript` 197→**201**, `ExecString` 213→**215**). `GUIScripts/GUIOPTExtra.js` 4 → 0 (`TA_COLOR_NORMAL` GUIDefines.py 139→**63** — the cite had drifted to an unrelated `IE_FONT_ALIGN` constant; `CloseConfigWindow` 69–72→**74–76**, `GuessControlType` 148–161→**169–181**, and `OnChange` 193–195→**216**, the lambda-assignment line that _is_ the law). **r2136 cleared five test files (20 rows) — 435 → 415.** These were the r2129 shape again: a title names an _effect or stat_ while the cite lands on the _handler_ line, so the two can never match. `test/batch62-actor.test.js` 5 → 0 — the grouped `GetKitName/GetClassName/GetRaceName (Actor.cpp:2666–2693)` and `GetArmorFailure / GetTotalArmorFailure` rows were split per name and re-anchored onto the real definitions (`GetKitName` **11722–11734**, `GetClassName` **11716–11719**, `GetRaceName` **11835–11842**; `GetTotalArmorFailure` **11452–11457**, `GetArmorFailure` **11459–11475**; `CastingLevelBonus` **5276–5294** + `GetCasterLevel` **5296–5300**; `GetRacialEnemyBonus` **10984–11007**; `GetMaxEncumbrance` **10368–10379**). `test/truthfulness-sweep.test.js` 4 → 0 (`GetVEFObject` **259–280** with the VVC prose moved out of the name slot, `GetAvatarsCount` **219–222**, `TryToHide` **11099–11168** + `HideFailed` **11036–11064**, `CountItems` **224–233**). The three FX pin files (12 rows) now cite the **constant's own body line plus the handler span** — `IE_SURGEMOD` **7598** in `fx_wild_surge_modifier` **7595–7600**, `IE_DISABLECHUNKING` **6902**, `ApplyEffect` **7640** in `fx_apply_effect_curse` **7618–7645**, `FX_PERMANENT` **2487**, `HandleMainStatBonus` **895–932**, `IE_PHYSICALSPEED` **5572**, `Parameter2` **7363**, `STATE_BERSERK` **7020**, `IE_DAMAGEBONUS` **3030**, `IE_FISTDAMAGE` **7691** — because the first attempt (`— fx_handler (File:x–y)`) left those files with **zero** name-checkable cites: `NAMED` requires an uppercase start, so a lowercase `fx_*` handler is never verified. Coverage is back to 3/4/3 named cites in the three files. **r2137 cleared six source files (18 rows) — 415 → 397.** `plugins/SDLVideo/SDL20Video.js` 3 → 0 (`GetTexture` 195–198→**201–204**, `SetWindowTitle` 228→**232** — it pointed at the destructor declaration — `UpdateRenderTarget` 349–382→**344–378**). `plugins/SDLVideo/GamepadControl.js` 3 → 0 (all three ~8 lines early: `ConfigurePointer` 15–21→**7–13**, `GetPointerSpeed` 23–26→**15–18**, `SetGamepadPosition` 28–32→**20–24**). `plugins/CHUImporter/CHUImporter.js` 3 → 0 (`GetWindowsCount` 477→**473–476**; `TEXTEDIT` and `ResRefs` were **control-type and field concepts in the name slot** — the TEXTEDIT row now cites the branch lines (**248–252**, `new TextEdit` + `SetFont`) and the ResRef row is prose). `core/TraversabilityCache.js` 3 → 0 — the numbers were right and the **name was wrong**: upstream declares lowercase `CachedActorsState::clear/erase/emplace_back` (**277–283**, **285–291**, **293–300**), so the camelCase port names could never match. `core/Scriptable/OverHeadText.js` 3 → 0 (`OverHeadMsg` struct 18–26→**15–26**; `Empty` 36→**39**, `IsDisplaying` 37→**40**). `core/Scriptable/Highlightable.js` 3 → 0 (`SetCursor` 18–25→**47–50**, `GetOriginalName` 30→**58**, `CheckItemType` 118→**121**, the `core->CheckItemType` call line). **r2138 cleared five test files (15 rows) — 397 → 382.** All five are the effect-name-vs-handler-line shape, now settled with the r2136 form: `test/r1808-*` 3 → 0 (`DontJumpModifier`/`ExploreModifier` cite their **`EffectDesc` registration rows** — **534** and **543** — with the handlers noted at 5483/7339–7349; `IE_MISSILEHITBONUS` **5189** in `fx_missile_to_hit_modifier` 5185–5192; `IE_TITLE2` **7700** in `fx_title_modifier` 7697–7702). `test/r1800-*` 3 → 0 (`RL_MATCHSCHOOL` **6308**, `RL_MATCHSECTYPE` **6314**, `RL_REMOVEFIRST` **6426**, each with its handler span; the 229/230 row names both one-shot handlers, 6424–6428 and 6432–6436). `test/r1702-audit-fixes.js` 3 → 0 (`PartyHasItem` **7311** replaces the `Sender` _parameter_ in the name slot; `SHADOW_MARK_2` was a **race-range comment**, not a symbol — now prose against **7308**; `GetSequenceDuration` 181–183→**186**). `test/r1666-wave10-guis2-1-bag.js` 3 → 0 (`IE_GUI_BUTTON_DISABLED` GUISTORE.py **1703**; the `PC` concept became `SetEncumbranceLabels` **1154–1194**; `SetItemIcon` 8247–8290→**6513–6590**, the static helper, not the `Button_SetItemIcon` binding). `test/r1608-effectqueue-queries.js` 3 → 0 — its header comment cited **neighbouring** EffectQueue functions: `MaxParam1` 1936–1952→**1963–1977**, `HasOpcodeWithResource` 2296–2307→**2069–2079**, `ModifyAllEffectSources` 2324–2329→**349–354**. **r2139 cleared six more test files (18 rows) — 382 → 364.** `batch58-iwdopcodes.js` 3 → 0 (`NewStat` is the _port's_ seam, not an upstream symbol — the row now anchors on `STAT_MOD(IE_DIPLOMACY)` **1980** inside the skill-modifier block 1943–2006; `GEM_ACTIVE` 1735–1741→**1805** in `fx_cutscene` **1801–1807**; `AC` → `SetDeflectionBonus` **2036**). `batch4-image-mgr.js` 3 → 0 — the `.cpp`/`.h` pair had been written as one cite (`(ImageMgr.cpp:11, .h:26)`), so the name was checked against the **ID tag** line; split, each half lands (`ImageMgr.h:26`, `PalettedImageMgr.h:30`, `FontManager.h:23`, each the pure-virtual `GetSprite2D`/`GetFont`). `batch299-map-cursor-notes.js` 3 → 0 and `batch294-gamedata-colors.js` 3 → 0 were pure header-comment drift (`GetCursor` 1090–1102→**3277–3290**, `AddMapNote` 277–282→**2770–2773**, `RemoveMapNote` 284–292→**2787–2795**; `PreloadColors` 999–1008→**554–562**, `GetColor` 1010–1017→**564–571**, `ModifyColor` 1019–1022→**573–576** — and the `GetColorName` row, which named a _DisplayMessage_ call on the ModifyColor line, to **575**). `actor-damage.js` 3 → 0 (`HandleDamageTypeMods` 7815 was the comment above the definition → **7816–7875**; the `EA` row 4364–4372→**4360–4372**; `IF_ACTIVE` 4455–4538→**4455–4539**, one line short of the flag write). `ee-real-data.js` 3 → 0 (`SECONDS` → `GemRB_GetGameTime` **4775–4781**; two concept-in-slot rows — `WAV` and `ZLibManager` — reworded as prose). **r2140 cleared seven source files (21 rows) — 364 → 343.** `core/LRUCache.js` 3 → 0 and `core/Audio/MusicLoop.js` 3 → 0 were whole-file shifts (`Lookup` 84–90→**102–108**, `Touch` 92–103→**110–121**, `Remove` 105–118→**123–137**; `UpdateVolume` 56–59→**61–64**, `Pause` 61–64→**66–69**, `Resume` 66–69→**71–74**). `core/AreaAnimation.js` 3 → 0 (`SetPalette` 97–102→**107–112**, `Schedule` 104–112→**114–122**, `GetHeight` 114–117→**124–127**). `core/Game.js` 3 → 0 — two **grouped two-range** cites (`AddNPC / DelNPC (955–978,276–288)`, `GetGlobalActorByGlobalID / GetActorByGlobalID (207–220,2413–2420)`) where the numbers were right and only the pairing was not; split per name. `core/GameScript/GSUtils.js` 3 → 0 (`DisplayStringCore`/`DisplayStringCoreVC` 468–557/434–466 were **swapped** against their names; `TrapLaunch` is an `InfoPoint` **field** — the law is the branch at **901–902**; `CheckPointVariable` 1798–1801 was `SetPointVariable` → **1856–1860**). `GUIScripts/PortraitWindow.js` 3 → 0 (`MinimizePortraits` 239–240→**252–253** — the 239–240 range was `SetupButtonBorders`; `SetupButtonBorders` 222–237→**239–250**; `Interface::OpenStore` does not exist — `BARTER_PC` is written by **`SetCurrentStore` 3517–3539** at :3534 and cleared by `CloseCurrentStore` :3514). `GUIScripts/pst/PortraitWindow.js` 3 → 0 — `Control::SetVarAssoc` **was renamed**: the port's `bindDictVariable` mirrors **`Control::BindDictVariable` 179–200**; and `WF_BORDERLESS`/`IE_GUI_VIEW_IGNORE_EVENTS` are **GUIDefines.py** spellings of the C++ enumerators `Borderless` (Window.h:59) and `IgnoreEvents` (View.h:64). **r2141 cleared twelve GUIScripts files (18 rows) — 343 → 325.** `CharGenEnd.js` 2 → 0 (`CustomizeChar` 100–118→**95–111**, `RunGame` 120–150→**112–148**). `DualClass.js` 3 → 0 (`DCClassSelect` 351–383→**344–378**, `DCClassBackPress` 439–444→**435–442**, `DCMainSkillsPress` 446–456→**443–456**). `GUICG22.js` 1 → 0 (`KitPress` 183–216→`bg2/GUICG22.py` **175–206**). `GUICG4.js` 1 → 0 — a **three-range group** (`239–244,256–260,264–269` for Minus/Just/PlusPress) split per name (**239–243**, **256–260**, **264–282**). `GUICG6.js` and `GUICG9.js` 1 each → 0 — both cited line 18 (`RedrawSkills`) for `OnLoad`, which is **26** in bg1/bg2 GUICG6 and **20** (bg2) / 25 (bg1) in GUICG9 — now variant-qualified `bg2/…`. `Container.js` 1 → 0 (`ControlAction.RightClick` is a **port-local enum**, so the cite now names the upstream `OnPress` handler, **269–273**). `GUIMG.js` + `GUIPR.js` 1 each → 0: `View_SetText` does not exist — the binding that resolves a StrRef is **`GemRB_Control_SetText` 1332–1357** (1391–1397 was `GemRB_TextArea_Append`). `GUIOPT.js` 2 → 0 (`OpenSaveMsgWindow` 450–453→**446–451**; `OpenQuitMsgWindow` 241–273→**480–516**, bg2's own definition, not the pst one at 299). `GUIREC.js` 3 → 0 — three **section labels** (`Stats`, `Alignment`, `Gender`) in the name slot against neighbouring field lines; each is prose now with the real block (**142–184**, **197–200**, **203–208**). `GUIINV.js` 1 → 0 (`EEs` → "the enhanced editions"). **r2142 cleared fourteen small files (17 rows) — 325 → 308.** `GUIRECCommon.js` 1 → 0 (`NextSound` 214–218→**204–210**). `GUIWORLD.js` 1 → 0 (`DialogStarted` 49–56→**44–56**). `LoadScreen.js` 1 → 0 — `SetLoadScreen (Game.cpp:869–872)` was the **`LoadProgress(100)` error return**, the same wrong-address as r2133's `RunFunction` row; the calls are **856–859**. `PaperDoll.js` 1 → 0 (`ColorTable` 10→**16**). `Spellbook.js` 1 → 0 (`GetSpelldataIndex` 8446–8460→**8435–8448** — it cited the _body_ of the binding, not its signature). `iwd2/Abilities.js` 2 → 0 (`GetModColor` 66–72→**63–70**, `RollPress` 74–93→**71–93**). `iwd2/Enemy.js` 1 → 0 (`BackPress` 143–148→**140–146**). `iwd2/IDLUCommon.js` 2 → 0 (`MakeSpellCount` 170–176→**157–164**, `SetSpellFocus` 178–188→**165–188**). `iwd2/GUIINV.js` 1 → 0 — `UpdateQuickSlots` **does not exist** in any GUIINV.py; the law is `GetEquippedQuickSlot (iwd2/GUIINV.py:148)`. `iwd2/GUIREC.js` 1 → 0 (`PC` parameter concept → plain range **909–913**). `pst/QuitGame.js` 1 → 0 (a three-number `19,21,27` group that matches neither variant → `pst/QuitGame.py:19–28`). `core/Animation.js` 1 → 0 (`GetFrameCount` 64→**66**), `core/AnimationFactory.js` 2 → 0 (`GetCycleCount` 33→**35**, `GetFrameCount` 34→**36** — both cited the `GetFrame`/`GetFrameWithoutCycle` declaration above them), `core/Audio/Ambient.js` 1 → 0 (`GetSound` 28–32→**33–37**). **r2143 cleared fourteen core files (18 rows) — 308 → 290.** `Audio/AudioBackend.js` 1 → 0 (`SDLAudio` 64→**68**, the `Reclaim()` comment). `Avatars.js` 1 → 0 — `CharAnimations (CharAnimations.h:29–50)` named the class against the `#define` block; the constants stay at **29–50** and the class is cited at **150**. `BucketPriorityQueue.js` 1 → 0 (`IsEmpty` 142–145→**150–153**). `Calendar.js` 1 → 0 (`GetMonthName` 32–49→**29–44**). `CharAnimations.js` 2 → 0 — `IDs` was the **word "IDs"** in the name slot (`stance IDs`), now prose against **31–50** / **31–49**. `CharGen.js` 1 → 0 — `SetupSpellSlots` **does not exist** in any GUIScripts file; it is the port helper for `LevelUp`'s caster block (**565–591**), now prose. `Core.js` 1 → 0 (`SCHEDULE_MASK` 150→**158**). `DisplayMessage.js` 1 → 0 (`StrRefs` struct 52–62→**66–76**). `Effect.js` 1 → 0 — `DELAY_LIMITED` is the middle of `FX_DURATION_DELAY_LIMITED` (**Effect.h:36**), not the `MaxAffectedLevel` member at 124. `EffectQueue.js` 2 → 0 — `FX_RESULT` is not an enum: the results are six `#define`s at **EffectQueue.h:31–40**; and `ABORT` is `FX_ABORT` at **EffectQueue.cpp:1226**. `EnumIndex.js` 1 → 0 (`KeyIterator` 78→**88–90**). `GUI/Button.js` 2 → 0 — `EnablePulsating` **has no .cpp**: it is a header inline at **Button.h:130**; and `GUIScript` in the slot was the _binding_ that reads the `_ANIM` key, now prose. `GUI/GUIAnimation.js` 1 → 0 (`Step` 84→**86–89**). `GUI/GUIFactory.js` 2 → 0 — `WindowManager::SetGUIFactory` **does not exist** (the factory is a ctor argument, **WindowManager.h:106**; the assignment the port mirrors is `SetWindowManager` **GUIFactory.h:30**), and `SetWindowManager` 41→**30**. **r2144 cleared fourteen core files (19 rows) — 290 → 271.** `GUI/GUIScriptInterface.js` 2 → 0 (`ScriptingGroup` 34→**35**; `HasFeature` 1408→**1397–1400** — 1408 is the `GFFlags` name table, not the method). `GUI/ScrollView.js` 1 → 0 (`SBGLOB` 99→**115**). `GUI/TextArea.js` 2 → 0 (`MarkDialogStart`/`ClearDialogStart` split — the second **is not in the .cpp**, it is the header inline at **TextArea.h:167**; and `Upstream` was the literal word in the name slot). `GUI/TextEdit.js` 1 → 0 (`GetTextEdit` 255–258→**205–256**). `GUI/TextSystem/Font.js` 2 → 0 (`FontStyle` enum 24–29→**30–35**; `AtlasIndex` 96→**142**). `GUI/WindowManager.js` 1 → 0 (`CursorFeedback` enum 42–47→**38–43**). `GameScript/Matching.js` 1 → 0 (`NAND` was the `BitOp` enumerator; the law is `SetMCFlag` **4093–4098**). `GameScript/ScriptLinks.js` 2 → 0 (`NextTriggerObjectID` 305→**1592,1604** — 305 is the `NULL` dispatch row; `EnemyOfType` 1111→the `EighthNearestEnemyOfType` copy-paste rows **1130/1131/1133**). `GameScript/ScriptTables.js` 1 → 0 (`SetupSavedTriggers` 1341–1370 was `LoadActionFlags` → **1637–1664**). `GameScript/Targets.js` 1 → 0 (`Pop` 29→**30**). `GameScript/TravelLinks.js` 1 → 0 (`MoveBetweenAreasEffect` does not exist → `MoveBetweenAreas` **2671–2684**). `ImageFactory.js` 1 → 0 (`IE_BMP_CLASS_ID` 9→**12**). `IniSpawn.js` 2 → 0 (`SpawnEntry` class 58–65→**91–97**, `VariableSpec` struct 68–75→**104–111**). `InterfaceConfig.js` 1 → 0 (`CoreInitializationException` 13–16→**28–31**). **r2145 cleared fourteen core files (15 rows) — 271 → 257.** `KeyMap.js` 1 → 0 (`LookupFunction` 122–125→**130–133**). `OpcodeRegistry.js` 1 → 0 (`Flags` 1235→**1236**, the `EFFECT_NO_ACTOR` gate; 1235 is `if (!ed) {`). `PathFinder.js` 1 → 0 — `StepRadius` was camelCased in the name slot; upstream spells it **`STEP_RADIUS`** (`PathFinder.cpp:613`). `ScriptedAnimation.js` 1 → 0 (`CycleType` enum 11–20→**22–32**). `Searchmap.js` 1 → 0 — `Region` sat in the name slot over the `SEARCHMAP_TILE_*` block (**Region.h:88–90**); the constant carries it now. `Sprite2D.js` 1 → 0 (`GetPitch` 103→**99** — 103 is `UnlockSprite`). `StoreSession.js` 1 → 0 (`STODrink::Strength` 103→**105**). `Streams/FileCache.js` 1 → 0 — `ResolveCase` **is not in `FileCache.cpp`**; the case-insensitive lookup is `FileExists` (**FileCache.cpp:25**) plus `ResolveCase` (**System/VFS.cpp:349**), one name each. `Streams/PosixFile.js` 1 → 0 (`Length` 38–45→**33–40**). `Strings/StringConversion.js` 1 → 0 (`MBStringFromString` 138–148→**132–142** — the cited tail ran into `TLKStringFromString`). `Strings/StringView.js` 1 → 0 (`MakeString` 132–135→**138–141**). `System/VFS.js` 2 → 0 (`BundleDirectory` is an **enum in `VFS.h`** at **40–44**, not a `VFS.cpp` function — 139–151 is the Apple `switch` over it; `BundlePath` 133–165→**135–165**). `Table.js` 1 → 0 (`TableMgr::npos` 30→**36** — 30 is inside the class doc comment). `VEFObject.js` 1 → 0 (`CreateCell` 60–67→**71–78**). **r2146 cleared twenty port files (23 rows) — 257 → 234.** `Inventory.js` 3 → 0 (`AddSlotItem` values 27–30→**30–33**; `IDs` was the word in "extra slot IDs" over the `SLOT_AUTOEQUIP`/`SLOT_ONLYINVENTORY` defines — **36–37**; `IW_NO_EQUIPPED` 58→**62**). `Logging/Loggers/Stdio.js` 2 → 0 (`WriteLogMessage` 88–124→**77–112**; `Flush` 20–23→**27–30**). `Palette.js` 2 → 0 (`HasAlpha` 44→**47**; `TranslucentShadowColor` 81–86→**78–84**). `Particles.js` 2 → 0 — `Phase` was the prose word in upstream's comment over `P_GROW`/`P_FADE`/`P_EMPTY` (**29–31**); `Element` 18–21→**34–37**. `Scriptable/Movable.js` 2 → 0 (`CharAnimations` in the slot over the `MAX_ANIMS` block → prose at **29–50**; a three-name group `BumpAway + FindBumpSpot + IsOutOfTheWayOf (246–268)` split into three cites — **246–268** is only `BumpAway`, the others are **203–244** and **188–200**). `Spellbook.js` 2 → 0 (`CRESpellMemorization` 69–76→**85–94**; `SpellExtHeader` 77–92→**95–112**). `SrcMgr.js` 2 → 0 (`IsEmpty` 27→**33**; `SrcMgr` class 30–35→**36**). `Video/AreaView.js` 1 → 0 — **wrong file**: `GetLighting` is `Map.cpp:2288–2292`, not `AREImporter.cpp`. `Video/Pixels.js` 1 → 0 (`DIV255` 149→**152**). `globals.js` 1 → 0 (`CHARGE_COUNTERS` 134→**135**). `ie_types.js` 1 → 0 (`IsStar` 188–192→**193–196**). `includes/SClassID.js` 1 → 0 — `IDs` again ("Plugin IDs"), now the enumerator (`PLUGIN_OPCODES_CORE` **79–89**). `plugins/ACMReader/ACMReader.js` 1 → 0 (`ReadSamplesIntoChannels` 102–132→**99–125**). `plugins/AREImporter/AREFormat.js` 2 → 0 — `PutEffects`/`PutTraps` was a two-name/two-range group over `Save`'s locals (**2413–2443**/**2445–2485**), and `PutInfoPoint` **does not exist** (infopoints are written inside `PutRegions`, **2149–2163**). `plugins/BAMImporter/BAMImporter.js` 1 → 0 (`GetCycleCount` 47→**48–51**). **r2147 cleared eighteen plugin files (19 rows) — 234 → 215; every `packages/engine/src` row is now in the two files the concurrent session owns (`GameControl.js` 5, `Scriptable.js` 2).** `BIKPlayer/BIKPlayer.js` 2 → 0 (`PUT2x2` macro 1058–1062→**1072–1076**; `DC_START_BITS` 1009→**1010**, the comment line above the `#define`). `BIKPlayer/binkdata.js` 1 → 0 — `RUN_BLOCK` lives in **`BIKPlayer.h:88`**, not `binkdata.h`; the scan-pattern table stays at **108** and the enumerator is cited separately. `BIKPlayer/fft.js` 1 → 0 (`M_SQRT1_2` 201→**196**, the `sqrthalf` define). `FXOpcodes/handlers.js` 1 → 0 (`Resurrect` 1613→**1613–1615** — the whole `Parameter2 & 0x10000` branch of `fx_current_hp_modifier`). `GAMImporter/GAMImporter.js` 2 → 0 — `SyncVersion` **does not exist** (the signature dispatch is `Import`'s body, **29–65**), and a two-name/three-range group split into `GetActor` (**352–356,423–452**) + `GetPCStats` (**509–532**). `ITMImporter/ITMImporter.js` 1 → 0 (`Movable::SetAttackMoveChances` 78–82→**112–115**). `MOSImporter/MOSImporter.js` + `PVRZImporter/PVRZImporter.js` 1 each → 0 — `MOSImporter::Import`/`PVRZImporter::Import` are not `Plugin.h` names; the sentence now cites `DecompressStream` (**Plugin.h:46**) and names the importer in prose. `MVEPlayer/mve.js` 1 → 0 (`InitializeAudio` 148–155→**114–145**); `mveaudiodec.js` 1 → 0 — `MVE_AUDIO_COMPRESSED` is **`mve.h:40`**, the frame read is `MVEPlayer.cpp:371–381`. `OGGReader/OGGReader.js` 2 → 0 (`CHANNEL_SPLIT_BUFFER_SIZE` 137→**122**; `ReadSamplesIntoChannels` 139–167→**124–158**). `SAVImporter/SAVImporter.js` 1 → 0 (`CreateArchive` 57–66→**72–81**). `SDLAudio/SDLAudio.js` 2 → 0 (`SetOccluded` 56→**52**, `SetPitch` 57→**53** — both cited a blank line / `GetID`). `SDLVideo/SDLSurfaceSprite2D.js` 1 → 0 (`CreateSprite` 340–350→**351–366** — 340 is the gamepad scroll key). `STOImporter/STOImporter.js` 1 → 0 — a two-name group split into `Open` (**22–46**) + `GetStore` (**48–152**). **r2148 cleared twenty-six test files (30 rows) — 215 → 185** — the sweep moved from `packages/engine/src` (now only the concurrent session's `GameControl.js`/`Scriptable.js` rows) into the test pins, whose cites live in `test(...)` titles and section banners. Two defects dominate: a multi-name title (`SetTeamBit/ChangeStat/ChangeStatGlobal (Actions.cpp:517,371,394)`) whose numbers are _positional_, so the one name the checker reads is paired with the first number — a number belonging to a different function; and a prose word in the slot (`… vs stat DC (Actor.cpp:3287–3312)`, `… 30 FPS (Particles.cpp:227–229)`, `… switches to NONE (…)`, `… PCs + controllable NPCs (Game.cpp:2606)`). Titles were rewritten to one name / one file / one range, and every span was re-read from the oracle: `GetSavingThrow` **3279–3399** (not 3287–3312), `InitActorTables` — the enclosing function of the `overlay` load — **1805–1814**, `UpdatePhase` **435–516**, `UpdateSound` **526–551**, `GetNextExplosionState` **1715–1806** (not 1400–1430, which is a light region in a different body), `Particles::Update` **237–328**, `LoadCRTable` **1190–1207**, `GetXPFromCR` **1209–1226**, `SendHotKey` **526–533**, `IncrementChapter` **1378–1389**, `IsTargeted` **2606–2619**, `LRUCache` `SetAt` **71–100** / `Lookup` **102–108**, `OccupancyBitmap` `Set` **68–75** / `Test` **91–95** / `NextSetFrom` **98–118**, `CheckCharmOverride` **3938–3967**, `WeaponImmunity` **2011–2019**, `IsMultiClassed` **10649**. `are-writer.test.js` had the wrong _resource_: `linkedInfo` is a **door** field, read by `GetDoor` (**874–884**) and written by `PutDoors` (**1962–1967**) — the comment had called it an InfoPoint NAME. `MapReverb`'s `INVALID` is `EFX_PROFILE_REVERB_INVALID` (**45**). **r2149 cleared eighteen test files (16 rows) — 185 → 169**, and refreshed the lessons list (rule 17): the sweep's six commits produced a new generic family, **Lesson 49** — a cite's name slot is an identifier that may live in another file or nowhere at all (r2143–r2148). Rows re-read from the oracle: `TileOverlay::Draw`'s tint branch **31–34**, `SpriteSheet::operator[]` **37–40**, `CoreInitializationException` **28–31**, `Sprite2D::HasTransparency` **77–80**, `ScriptEngine::UnregisterScriptingRef` **26–34**, `PathJoin` **83–98** / `PathJoinExt` **101–112**, `GameControl::SetTargetMode` **2652** / `GetTargetMode` (**GameControl.h:164**, a header inline) and `SetDialogueFlags` **2783** / `InDialog` (**GameControl.h:169**), `Spellbook` `MemorizeSpell` **746** / `HaveSpell` **281** / `CountSpells` **187**, `Game::ShareXP` **1228–1271** (cited 1573–1605), the journal trio **1009–1130**, `Map::HasActor` **2578** / `GetActorByResource` **2174** / `GetActorCount` **1987** / `GetActorByGlobalID` **1859** / `GetActorByScriptName` **2184**, `Scriptable::ResetCastingState` **930–939**, `DestroySelf` **5778**, `SPLImporter::GetExtHeader` **171**. Two rows were wrong _files_: `FT_TOHIT` is `Interface.h:244` (the GUIOPT.py cite is the checkbox that sets it) and `Mix_PlayChannel` is `plugins/SDLAudio/ChannelManager.cpp:44`, not `SDLAudio.cpp`. **r2150 cleared twenty-six test files (27 rows) — 169 → 142.** Two were relapses from r2149's own edits, caught by the immediate re-run (the discipline is: never trust an edit the checker has not re-read): `CoreInitializationException is an Error (…)` still put `Error` in the slot, and `SDLAudioBackend::LoadSound (SDLAudio.cpp:99–123)` named the method over its _caller's_ span (`LoadSound` is **371–402**; 99–123 is `CommonStream`-side setup). New spans read from the oracle: `EffectQueue::RemoveEquippingEffects` **1396** / `RemoveAllNonPermanentEffects` **1644** / `GetSavedEffectsCount` **2254** / `GetNextSavedEffect` **2186**, `InitActorPos` **393–431** with `STARTARE` as prose, `NightTint` **2194** / `DuskTint` **2195**, `DelMap` **747–810** (`PurgeArea` at 801), `ControllerButton` enum **70–86**, `EventMgr::MouseDown` **1289**, `ResolveStatBonus` **4177–4213** (the `FindTableValue` call is 4206), `ReadItemTable` **3158–3184**, `SEPIA` **175–179**, `EnablePulsating` (**Button.h:130**), `ButtonDragDestHandler` **299–314** / `SelectionChanged` **343–364**, `CreateClockButton` **10–28**, `LeftIndex is None` **264–266** (there is no `INVALID_VALUE` in any GUIScript), `AddSlotItem` **6977**, `CursorMouseUp` **518**, `Slider.cpp:51`, `Font::StringSizeWidth` **539**, `BlitFlags::NONE` **151**, `EventMgr::SetModState` **146**, `ReplaceSubview` (**GUIClasses.py:145**), `GemRB_ExecuteString` **7880**, and `CS_HIDEGUI` is **`Game.h:73`**, not `Interface.h`. `CharGenEnd (CharGenEnd.py:18–150)` was a module name in the slot; it is a bare range now. **r2151 cleared forty-eight test files (46 rows) — 142 → 96**, the largest single round of the sweep. The `Upstream (…)` family (three files) was a bare prose word in the slot — the cites now read `DisplayMessage.cpp:374–388 — upstream:`. Four names were _concepts_, not symbols: `ERRORs`/`WARNING`/`Tuning`-style prose now reads "is logged", `SPWI101` became `ResolveSpellName` (**GSUtils.cpp:151–166**), `StoredObjects IDs` became `LastTrigger .. LastProtectee` (**Objects.cpp:156–458**) and `PlayerN/PartySlotN` became `Player1 .. Player6Fill` (**482–631**). Wrong files: `FT_TOHIT` is `Interface.h:244`; `MOUSE_NONE` is `WindowManager.h:42`; `SetDisplayText` is `GameControl.cpp:2876`; `GameSetScreenFlags`'s function is **GUIScript.cpp:3136**. Neighbouring/sub-body spans re-read: `Game::SetControlStatus` **1405–1412**, `AskAndExit` **1988–2007**, `Main` **995–1081**, `LoadEncoding` **1607–1662**, `GameFeatures` **Interface.h:306**, `Map::Shout` **1623–1642**, `Map::InitActors/JumpActors/SelectActors` **1718/2001/2015**, `PlayArmorSound` **11800**, `Movable::Stop` **943–975**, `TrimStaleLeadingSteps` **585–615**, `LeftDialog` **577–580**, `PartyMemberDied` **1339–1376**, `AddProjectileImmunity` **10461**, `UpdatePosCounter` **11844**, `ForceScriptCheck` **8390–8400**, `TranslateStat` **659**, `ClearAllActions` **4915**, `TakePartyItem` **4151–4189** / `TakePartyItemAll` **4190**, `InvalidSlot` **46–49**, `Job..` and `SDLPixelIterator.h` **28**. **r2152 cleared thirty-eight test files (38 rows) — 96 → 58.** Two `Upstream (…)` relapses (r1662, and r1372's own fix a round later — the enclosing function of 1191 is `ApplyEffect`, not `AddEffect`) show the re-run discipline is load-bearing. New families: **a Python dict key or 2da row name is not a symbol** — `QuitAfterSave` is `SetVar("QuitAfterSave",1)` at **GUIOPT.py:462**, `CLERIC` is a clastext row (the keyed table is **GUICommon.py:105–106**), and `TranslucentBlt`/`StaticAnims` were one line off (**167/168**). Two **port-only names** removed: `QF_EXITGAME` (upstream calls `GemRB.Quit`, **GUIOPT.py:467–469**) and `EXT_BY_TYPE` (the upstream table is `TypeExt`; `extToType` is the port's). Bodies re-read: `TryToDefend` **1810–1814**, `TryToPick` **1819–1841**, `ReadGameTimeTable` **896–916**, `SetLastTrigger` **2575–2579**, `Control::OnKeyPress` **326–332**, `IniSpawn::IniSpawn` **51–120**, `FavouriteWeapons` **PCStatStruct.h:134**, `IE_TRAPS` **274**, `AvatarStruct` **CharAnimations.h:118**, `PLLoop` **112**, `SetStat` **2524**, `GetHighestLevel` **10803**, `pcf_stat` **1196–1207**, `DelMap` **747–826**, `HandleBonus` **876–890**, `SetSubtitles` **MoviePlayer.cpp:21**, `Length` **PosixFile.cpp:33–40**, `AddLRSuffix` **2369**, `GemRB_GetPartySize` **4754**, `PortraitButtonOnPress` **315–330**. **r2153 cleared forty-eight test files (47 rows) — 58 → 8, and every one of the 8 left is inside the two files the concurrent session owns** (`GameControl.js` 5, `Scriptable.js` 2) plus `r1464-cheat-keys.test.js`. The sweep's own scope is closed: 1 017 → 8 (from 8 228 named cites). Three of this round's rows were relapses of my own earlier edits caught by the re-run (`TranslucentBlt`/`StaticAnims` were one line below where I had moved them, `LeftTopIndex` was never in 104–109). Two **port-only identifiers** went: `TriggerClick` (a triggernames row, not a C++ symbol) and `SetAndGetColor` (upstream is `Palette::SetColor`, **55–59**). Two **row names**: `CAN_STUFF` is `ITMActions::CAN_STUFF` at **GUIScript.cpp:9110**, and `FILLBAR` is the BAM name in `PortraitWindow.py:63`. Spans re-read: `FX_PERMANENT` **2794**, `Parameter2` **7711→7713 / 7759→7761**, `RestoreSpellLevel` **7250**, `IE_BOUNCE` **5820**, `fx.Pos` **4033**, `FX_NOT_APPLIED` **5240**, `ChangeName` **3585**, `FX_DURATION_JUST_EXPIRED` **1327**, `PASSABLE` **PathFinder.h:204**, `CachedActorsState` **68**, `GetPreview` **144**, `CanMoveItem` **9407**, `DCMainSkillsPress` **443**, `GemRB.Roll` **4572**, `GemRB.GetItem` **9212**, `IE_GUI_BUTTON_PICTURE` **Button.h:29**, `EnterGame` **Game.py:12–17**, `Resource` **4985**, `CheckSynonym` **1438**, `GetGameVar` **4156**, `PointInside` **Region.h:139**, `PurchasedAmount` **320**, `Xor` **615**, `GEM_ERROR` **146**, `CreateSprite` **351–366**, `CreateStats/SetActionButtonRow/InitButtons` **6522/9081/9978**, `ContainsDamageOpcode` **357** / `ContainsTamingOpcode` **373**, `ResetMC` **10570**, `SetupFist` **10098**, `RemoveItem` **326** / `RemoveItemByName` **337**, `SEARCHMAP_TILE_DIAGONAL` **531**, `GetDistance` **483**, `WorldMapArray` **542**. | `open` — 41 fixed r1932, 839 settled r2126–r2153 (backlog 1017 → 8; all 8 sit in files the concurrent session owns, so this sweep's scope is closed) |

`check-oracle-cites` cannot see this class: it checks that the file exists and that `1 ≤ start ≤
end ≤ lines`, so a cite pointing at the neighbouring function passes. `--strict-names` (which
searches the slice for the method name) stays report-only because its population is large — it
is now the number that tracks this finding down.

## 2026-12-07 · r1931 — first per-file GUI read: `View.cpp`'s flagged rows (**GUI-3, GUI-4 fixed**)

Plan §8 item 4's per-file §2.1 reads begin at the census's top-ranked file. The six STUB/SHALLOW
rows of `core/GUI/View.cpp` were read against the oracle ([audit §7](archive/audits/audit-gui-seams-2026-12-07.md)):
four are artefacts or a documented deviation, two are real gaps.

| GUI-3 | P3 | `View.isDisabledCursor` | `View.cpp:145–151` | Returned `false` unconditionally, with a comment claiming "the port has no DebugMode switch" — stale: `Debug.js` has the `DebugModes` word and `inDebugMode`. Under `DebugMode::VIEWS` upstream answers `IsDisabled()`, and the cursor lookup (`WindowManager.js:516` via `Window.cpp:495–497`) consumes exactly that. Fixed: the VIEWS arm, the window-forwarded hint pinned. | `fixed r1931` (`r1931-view-gui-rows.test.js`) |
| GUI-4 | P3 | `View.removeSubview` | `View.cpp:431–456` | Upstream refuses a view whose `superView` is not this view _before_ scanning `subViews`; the port scanned `indexOf` first, so an inconsistent `superView` could unlink a child of another parent. Fixed: the guard, plus rule-12 logs for the refusal and for the upstream-`assert`-only list mismatch. | `fixed r1931` (same file) |

Read clean in the same pass (artefacts, pinned so no later round re-digs them): `SetFrameSize`
delegates to `setFrame`, which carries the whole law (`max(0, …)`, the `oldSize == s` early
return, `ResizeSubviews` then `SizeChanged`); `Draw` carries the steps plus the VIEWS overlay;
`ContainsView` is recursive both ways. `DrawBackground`'s missing `rgn` overload is the port's
documented clip deviation.

## 2026-12-07 · r1930 — the GUI seam set's seven "unresolved" rows were all folds (**GUI-2 fixed**)

The `--seams` census (19 GUI `.cpp` records, plan §8 item 1) reported 1–2 unresolved upstream
functions on five files. A fresh run named them; every one is a body the port keeps inside
another function, and all are now registered in `scripts/port-resolve.mjs` `FOLDED` — see
[`audit-gui-seams-2026-12-07.md`](archive/audits/audit-gui-seams-2026-12-07.md) §6 for the row-by-row table:

| GUI-2 | P3 | `core/GUI/Window.js`, `WindowManager.js`, `View.js`, `TextArea.js`, `TextSystem/TextContainer.js` | `WindowManager.cpp:351–358`, `Window.cpp:361–386,388–401`, `View.cpp:20–28`, `TextArea.cpp:102–105`, `TextContainer.cpp:421–441` | Seven upstream functions looked absent: `ScreenPosFromEvent`, `DispatchMouseMotion`, `DispatchMouseDown`, `View::DragOp::DragOp`, `SpanSelector::KeyEvent` and the two `EraseContent` overloads. All seven are the port's inline single-pass dispatch / class constructor / erase helpers, each with the upstream span cited at the JS site. Also fixed: `TextContainer.js:490,501` cited `:401–412`/`:414–421`, which is `RemoveContent`'s span — 20 lines off the `EraseContent` bodies. | `fixed r1930` (7 folds; cites corrected) |

Because the seam set is now clean, `port-depth --check` also measures seam records and fails
on an unresolved row there (drift and "unmeasured" stay limited to the must-port records, since
seam depth is deliberately informational). Verified stays **966** (no ledger status changed).

## 2026-12-07 · r1929 — the depth census stops calling documented answers "unresolved" (**LB-2 fixed**)

The Phase 0 instrument (`scripts/port-depth.mjs`) was re-run before trusting its
"unresolved" column for the LB-1 re-baseline. Four rows came back unresolved, and none of
them was a missing port:

| LB-2 | P3 | `scripts/port-depth.mjs` `--all` row set | `GameScript.cpp:2175`, `PSTOpcodes.cpp:79`, `IWDOpcodes.cpp:280`, `FXOpcodes.cpp:780` | The unresolved bucket mixed three different things. (a) `PrintAction` is a `static` formatter — invisible to the method census and never a JS function, because the port hands its own format string to `logData` (`GameScript.js:605–614`; upstream calls at `:2278`, `:2287`). (b) The three opcode plugins keep a **null-handler placeholder row** for opcode numbers the plugin itself leaves unhandled (`EffectDesc(nullptr, nullptr, 0, 0)`; FXOpcodes spells it `NULL`), so having no JS handler is correct. Nothing was missing; the tool was asking the wrong question. | `fixed r1929` (`scripts/port-depth.test.js`, 60 tests) |

What changed: `PrintAction` is registered in `scripts/port-resolve.mjs` `FOLDED`; a null
handler is now an `upstream placeholder` row (counted in the report header and in
`summary.json`, never as a gap); `isUnresolved()` is the single definition of a real gap;
and `port-depth --check` — which runs inside `npm run check` — now **fails** on a gap
instead of printing it, which the ledger's own risk table (§14, "Stale ledger again") asked
for once the report was clean. It is: **0 unresolved across the 26 must-port partials**,
0 drifted, 0 unmeasured.

Two adjacent readings from the same pass (both clean, recorded so a later round does not
re-dig them):

- `core/Inventory.cpp`'s three SHALLOW rows are LOC-formatting artifacts, not thin bodies:
  `hasItemInSlot` (`Inventory.cpp:233–246`, 11 up LOC vs 4 JS LOC, branches 4/4),
  `getEquipExclusion` (`:1896–1909`, branches 2/2) and `Init` (`:74–87`) — the last is the
  module-level slot statics (a JS class has no per-instance `Init()`), and `getEquipExclusion`'s
  upstream `gamedata->FreeItem` is RCCache reference bookkeeping the port documents at
  `Inventory.js:1179` (the cache owns the lifetime). `GetWeaponSlot` stays OVERLOAD: the
  documented overload-pairing artifact.
- A stale `grb-tmp/port-depth/` set from ~r1767 claimed 14 unresolved `GameScript.cpp`
  names; the current census finds none, because those bodies were folded into
  `ScriptTables.js` and registered. Regenerate before trusting a stored report.

LB-1 stays open: the instrument is now honest, the per-file percentage re-baseline (a
note-trail reading, `core/Inventory.cpp` first) is the next ledger unit.

## 2026-12-07 · r1927 — Phase 6 §9.2 verified; the ledger's hand percentages lag it (**LB-1 open**)

Report: [`audit-ledger-baseline-2026-12-07.md`](archive/audits/audit-ledger-baseline-2026-12-07.md).

Verified clean in the same pass (§9.2 items 1 and 3): `Actor::CheckOnDeath` / `DestroySelf`
(`Actor.cpp:5783–5920`) are ported (`Actor.js:5474`, `:6005`) and pinned by
`r1553-actor-checkondeath.test.js`; `Map::UpdateScripts` (`Map.cpp:424–646`) is
`Map.js:815` and drives `checkOnDeath` at `:918`. The "VVC rotated/sequenced subset" has no
upstream counterpart by that name — the VEF/VVC phase machine (`P_ONSET`/`P_HOLD`/`P_RELEASE`,
`SetPhase`, `UpdatePhase`) is ported in `ScriptedAnimation.js:53,301,506`.

Verified stays **966** (no ledger status changed this round).

## 2026-12-07 · r1925 — Phase 5 §8's named GUI-seam gaps (verified clean)

Verification pass, no engine change. Report:
[`audit-gui-seams-2026-12-07.md`](archive/audits/audit-gui-seams-2026-12-07.md). The §8 item-2 gap list was
carried from the r1772 notes; checked one by one against `_blobs_/gemrb-master/gemrb/` it is
now closed — and four of its thirteen names were never gaps at all:

| Name                                                                | Verdict                                                                                  |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `TextArea.h` `InsertText`                                           | **stale** — commented out upstream (`TextArea.h:144`), no definition                     |
| `TextArea.h` `SetSelectable`                                        | **stale** — declared (`:160`) but never defined or called anywhere in the oracle         |
| `GUIScriptInterface` `GetScriptGroupFromObject`                     | **stale** — does not exist in the oracle                                                 |
| `GUIFactory` `DestroyWindow`                                        | **stale** — does not exist in the oracle (only `SDL_DestroyWindow`, `SDL20Video.cpp:85`) |
| `ScriptingClass()`                                                  | already-documented Python-proxy deviation (`GUIScriptInterface.js:19,35,46`)             |
| `SetFont`/`ClearText`/`MarkDialogStart`/`TextHeight`/`SelectOption` | ported (`TextArea.js:388,340,378,517,640–681`)                                           |
| `EventMgr` view-side controller consumption                         | ported (`View.js:293–300`; `EventMgr.js:48–100,142–190,345–352`)                         |
| `Control.h:157` `QueryText` default                                 | ported (`Control.js:293–295`)                                                            |
| `Font.h` declarations                                               | ported, atlas drawing through the video seam (`Font.js:227–255,308–662`)                 |

Item 3 verified done too: no `title=` on any engine-drawn control (the remaining `.title`
writes are host chrome: `apps/game/main.js:348,335,1565,2493`, `log-console.js:224`), and the
cursor is engine-drawn (`main.js:1762–1767`, `style.css:589`). Item 4's exit criterion was
re-worded accordingly — the literal `grep -r "title=" apps/game` could never pass.

Verified stays **966** (no engine file touched).

## 2026-12-07 · r1917 — `ReactivateBaseClass`'s proficiency block (verified clean, no rows)

`LevelUp.py:529–550` restores the stored proficiency ranks in six lines with three family
branches: the `weapprof` offset is 8 on `IsBG2OrEE` and 0 otherwise (`:531–534`), BG1 shifts each
stat id by `IE_PROFICIENCYBASTARDSWORD` (`:537–538`), and only `IsBG2OrEE` applies a
`"Proficiency"` effect while everyone else writes the base stat (`:545–548`). The port's
`core/LevelUp.js` had all three right, but r1895's harness used an **empty** `weapprof`, so none of
them was exercised. Now pinned by `r1917-levelup-reactivate-profs.test.js` (4 tests): the two
offsets over a ten-row table (2 rows vs 10, first id 108 vs 100), the BG1 shift on every visited
row, the effect-vs-base-write split with the `(former << 3) | former` value, and the
"rank already restored ⇒ nothing happens" guard. **No divergence.** Verified 966 (no new markers).

## 2026-12-07 · r1916 — `OpenLevelUpWindow`'s game-family branches (**fixed r1916**)

| Field         | Value                                                                                                                                                                                                                                                                                                                                                                         |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Severity      | P2 (non-BG2 games get the wrong level-up window)                                                                                                                                                                                                                                                                                                                              |
| Subsystem     | GUI scripts — level up (`GUIScripts/LevelUp.js`)                                                                                                                                                                                                                                                                                                                              |
| Port location | `openLevelUpWindow`                                                                                                                                                                                                                                                                                                                                                           |
| Oracle        | `LevelUp.py:65–70` (info 125 + `DeleteControl (0x1000007e)` inside `IsBG2 () or IsAnyEE ()`), `:185–199` (BG1/IWD1 AC/HP labels on 0x10000057/58/59 with tooltips 17183/17184/17378), `:262–267` (news area 110 on BG2/EE, **42** elsewhere with the stat overview)                                                                                                           |
| Finding       | Three branches were wrong in the same direction: the info button and the title delete ran **unconditionally** (so a non-BG2 CHU that happens to own control 125 would get an EE handler), the news was always written to 110 while 42 never got anything, and the BG1/IWD1 label block was missing entirely.                                                                  |
| Fix           | One `levelUpChrome(svc)` selector (`ee`, `info`, `hideCharGenTitle`, `textArea`, `statLabels`) now drives all four decisions, the non-EE branch writes `getStatOverview(pc, levelDiff, services)` into 42, and the three BG1/IWD1 labels are wired with their tooltips. Pinned by `r1916-levelup-chrome.test.js` (4 tests over `bg2`/`bg2ee`/`bg1`/`iwd`/`how`/`iwd2`/`pst`). |
| Status        | `fixed r1916`                                                                                                                                                                                                                                                                                                                                                                 |

The `ee` flag is pinned as _exactly_ `IsBG2 () or IsAnyEE ()` — so classic BG2 belongs to the "ee"
side, the same trap r1908 recorded for `IsBG2OrEE`. Verified 965 → 966.

## 2026-12-07 · r1915 — `RedrawSkills` re-enabled the HLA button (**fixed r1915**)

| Field         | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Severity      | P1 (repeated HLA picks)                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Subsystem     | GUI scripts — level up (`GUIScripts/LevelUp.js`)                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Port location | `redrawSkillsWindow`, control 126                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Oracle        | `LevelUp.py:302–307` — `if (IsBG2 or IsAnyEE) and HLACount == 0: HLAButton.SetState (DISABLED)`. Nothing else ever touches that button's state; `LevelUpHLAPress` (`:501–513`) zeroes `HLACount`, calls `RedrawSkills ()` and only then restores the count                                                                                                                                                                                                                                    |
| Finding       | The port "helpfully" re-enabled the button whenever the budget came back (`hlaCount > 0 ? UNPRESSED : DISABLED`), with a comment claiming upstream left it stuck after a cancelled HLA window. The rationale misreads the flow: `LevelUpHLAPress` zeroes the count _on purpose_ so this redraw retires the button (the HLA window has no cancel, and upstream's comment says the count "is guaranteed to come back as 0"). Re-enabling it would let a player press HLA again and stack picks. |
| Fix           | The redraw only disables now (`if (hlaCount === 0) …setState(DISABLED)`), the deviation comment is replaced by the law and its reason, and the pin that asserted the re-enable now asserts the button stays disabled when a budget "comes back" (`gui-levelup-skills.test.js`, r1898 suite).                                                                                                                                                                                                  |
| Status        | `fixed r1915`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

Shape note: upstream's build-time else uses `SetFlags (IE_GUI_BUTTON_DISABLED, OP_OR)` while the port
relies on the `RedrawSkills ()` call at `:269` to set the state; both leave the control disabled
before the window is shown, and the flag/state distinction only matters for a button that is never
re-enabled (see the fix above).

## 2026-12-07 · r1914 — the last two dual-class flow closures (verified clean, no rows)

`DCProfsDonePress` (`DualClass.py:507–541`) and `OpenSkillsWindow` (`:556–596`) were the last
closures over the module's `flow`; they are now `dcProfsDonePressIn` / `openSkillsWindowIn`, and
the whole chain is reachable from tests. Pinned by `r1914-dualclass-skillswindow.test.js`
(6 tests): the skill window's two-shape setup call (`classid` always, `scroll` only for BG2/EE,
`:566–572`), the "nothing to assign ⇒ close and return before any wiring" gate (`:574–577`, which
is what makes r1909's dictionary write load-bearing), Back 24 / Done 25 / text 22 / gray modal /
one redraw, the redraw callback reading `SkillPointsLeft` rather than the selection object, and
the profs Done's order — limb → open skills → main Done `ENABLED` → profs close **unassigned**
(`:548`). The two cites also moved (`553–585` → `556–596`, `507–541` kept).
**No divergence.** Verified 963 → 965.

## 2026-12-07 · r1913 — the record sheet was never refreshed after a class switch (**fixed r1913**)

| Field         | Value                                                                                                                                                                                                                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Severity      | P2 (stale character sheet after every dual class)                                                                                                                                                                                                                                            |
| Subsystem     | GUI scripts — dual class (`GUIScripts/DualClass.js`)                                                                                                                                                                                                                                         |
| Port location | `dcMainDonePress`, the window tail                                                                                                                                                                                                                                                           |
| Oracle        | `DualClass.py:240` — `GUIREC.UpdateActorDescription (GemRB.GetView ("WIN_TOP"))`, immediately before the window closes                                                                                                                                                                       |
| Finding       | The tail jumped from `DumpUnusableItems` (`:238`) straight to `Close ()`, so the record sheet kept showing the old class description, THAC0 and saves until something else happened to redraw it.                                                                                            |
| Fix           | `dcMainDonePressIn` calls `updateActorDescription(topWindow(), pc, svc)` after the dump, resolving `WIN_TOP` through the scripting views (`svc.getView` fallback) and logging when the view is unavailable instead of skipping silently. Pinned by `r1913-dualclass-done.test.js` (6 tests). |
| Status        | `fixed r1913`                                                                                                                                                                                                                                                                                |

The round also hoisted the tail to `dcMainDonePressIn(state, deps)` with every effect injected, so
the **order** is pinned: profs save → skills save → switch → priest grant → dump → record refresh →
close, and a refused switch stops before all of the later steps and reports `false` so the flow is
not reset (the window stays open for another pick). Verified 962 → 963.

## 2026-12-07 · r1912 — `DualClassWindow` skipped the Back button outside BG2 (**fixed r1912**)

| Field         | Value                                                                                                                                                                                                                                                                                                      |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Severity      | P2 (non-BG2 games cannot leave the main window)                                                                                                                                                                                                                                                            |
| Subsystem     | GUI scripts — dual class (`GUIScripts/DualClass.js`)                                                                                                                                                                                                                                                       |
| Port location | `openDualClassWindow`, control 5                                                                                                                                                                                                                                                                           |
| Oracle        | `DualClass.py:85–91` — `if GameCheck.IsBG2OrEE (): DCMainBackButton.SetText (15416)`; then `OnPress (DCMainBackPress)` and `SetState (IE_GUI_BUTTON_ENABLED)` **outside** the `if`                                                                                                                         |
| Finding       | The port had `if (isBG2OrEE(svc)) button(5, 15416, …, true)`, i.e. the whole button — text, handler and state — was skipped for BG1/IWD/PST. Upstream only makes the _label_ conditional: the authored CHU label stays, but the button is enabled and wired in every game.                                 |
| Fix           | `button(5, isBG2OrEE(svc) ? 15416 : null, () => dcMainBackPress(), true)` — `null` skips `SetText` and nothing else. Pinned by `r1912-dualclass-mainwindow.test.js` (5 tests), whose Back case loops `bg2ee`/`bg2` (label + enabled + wired) and then `bg1` (label untouched, still enabled, still wired). |
| Status        | `fixed r1912`                                                                                                                                                                                                                                                                                              |

The same round marked the rest of the entry window verified: Done 2/11973/disabled, Cancel
1/13727/Escape, Class 3/11959/Return, Skills 4/17372/disabled, the portrait as `LOCKED` with
`NO_IMAGE|PICTURE` and the `NOPORTMD` fallback, text 7/10811, labels `0x10000008`/`0x10000009`,
the class list from `dualclas`'s column order, `DCMainStep = 1` and the gray modal. Verified
961 → 962.

## 2026-12-07 · r1911 — the three small sub-window handlers (verified clean; cites corrected)

`DCProfsCancelPress` (`DualClass.py:545–554`), `DCSkillsBackPress` (`:610–618`) and
`DCSkillsDonePress` (`:620–625`) were faithful but unmarked, and their doc cites had drifted
(543–551, 598–605, 607–612 — the first two pointed at the wrong statements). Both are fixed: the
handlers are hoisted to `dcProfsCancelPressIn` / `dcSkillsBackPressIn` / `dcSkillsDonePressIn` and
pinned by `r1911-dualclass-subs.test.js` (5 tests). The laws are **order** and **omission**:
cancel closes → re-modals → steps back and nullifies nothing (nothing was assigned); Back closes →
re-modals → `SkillsNullify` → steps back (`:616` before `:617`); Done closes and does literally
nothing else — no modal hand-back, no step change. **No divergence.** Verified 958 → 961.

## 2026-12-07 · r1910 — `DCMainCancelPress`'s loop (verified clean; one rule-21 bound added)

`DualClass.py:247–255` cancels by "simulating the back button until we get back to
`DCMainStep = 1`", then closing. The port's `while (flow.step > 1) dcMainBackPress()` had the same
progress argument as upstream (the step only holds 1–3 and each back strictly lowers it) but no
_explicit_ bound, and the round made `back` injectable — an injected back that fails to advance the
step would have spun forever where Python would have raised. `dcMainCancelPressIn` therefore keeps
the two-iteration bound (`3 → 2 → 1`) and logs (rule 12) when the bound is what stopped it. That is
a JS-only guard on a path that cannot occur with the real `dcMainBackPressIn`; it changes no
reachable behaviour. Pinned by `r1910-dualclass-cancel.test.js` (4 tests: 3→2→1 with two backs,
step-1 immediate close, the stuck-back case stopping at two with the warning, missing flow).
**No divergence.** Verified 957 → 958.

## 2026-12-07 · r1909 — `SkillPointsLeft` was never published (**fixed r1909**)

| Field     | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Severity  | P2 (any reader outside the caller would see 0)                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Subsystem | GUI scripts — skill selection (`GUIScripts/LUSkillsSelection.js`, `GUICG6.js`, `DualClass.js`)                                                                                                                                                                                                                                                                                                                                                                            |
| Oracle    | `LUSkillsSelection.py:48` ("To see the return, call `GemRB.GetVar ("SkillPointsLeft")`"), `:66` (reset to 0), `:296` (after the cap), `:389` / `:409–411` (the two press handlers)                                                                                                                                                                                                                                                                                        |
| Finding   | The port never wrote the dictionary copy. `setupSkillsWindow` returned `pointsLeft` on the handle, so `GUICG6` compensated with **three** manual `setVar("SkillPointsLeft", …)` writes of its own, and `DualClass` read `flow.skillsSel?.pointsLeft` at both `:569` (the "nothing to assign, close" gate) and `:604` (`DCSkillsRedraw`). Any other `GetVar` reader — and upstream has three — would have seen nothing.                                                    |
| Fix       | The reset, post-cap and both press handlers publish `SkillPointsLeft` exactly where upstream does; `GUICG6` now _reads_ the var (its writes are deleted, rule 13 stand-in removal); `DualClass`'s two readers use `svc.getVar`. Pinned by `gui-chargen-skills.test.js` "SkillPointsLeft is published by the skills module itself (r1909)" — a callback that writes nothing, so only the module can supply the value — plus the existing press assertions (2 → 1 → 0 → 1). |
| Status    | `fixed r1909`                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

The order matters: the reader swap and the writer had to land together, or the dual-class skill
window would have closed every time (`!GetVar(...)` is true when the var is unset). Verified
956 → 957.

## 2026-12-07 · r1908 — `SetupProfsWindow`'s missing `scroll`/`profTableOffset` (**fixed r1908**)

The gap recorded in r1907 is closed. `setupProfsWindow` now takes upstream's `scroll` and
`profTableOffset` after `classid` (`LUProfsSelection.py:51`), stores the offset at `:73` (so
`buildRows` and `ProfNullify`'s row range both honour it), and only looks up the scrollbar when
`scroll` is true (`:86–160`). The three callers branch as upstream does: `DualClass.py:462–471`
on `IsBG2OrEE`, `LevelUp.py:247–250` on `IsBG2() or IsAnyEE()`, and bg2/GUICG9 keeps the
defaults. Row moved to [`found-issues-archive.md`](found-issues-archive.md).

One naming trap worth recording: `IsBG2OrEE` (`GameCheck.py:39–40`) is literally
`GameType in ["bg2", "bg2ee"]` — _not_ "BG2 or any EE". So classic BG2 keeps the scrollbar and
offset 8, and only BG1/IWD/PST take the `False, 0` branch. The port's `isBG2OrEE` already matched
the oracle; the new pin makes that explicit so a future "fix" of the name cannot flip BG2 onto the
wrong branch. Pinned by `r1908-profs-offset.test.js` (4 tests: offset 8 default, offset 0, the
scrollbar gate, and the DualClass caller's three game families). Verified 955 (no new markers).

## 2026-12-07 · r1906 — `DCMainClassPress`/`DCClassBackPress` (verified clean, no rows)

The class window's build (`DualClass.py:292–349`) is where the six-way `CanDualInto` gate becomes
visible: controls 1–6 get their class's `LOWER` string and are enabled only for an approved
target, Done (8) starts off on 11973 with the Return default, Back (7) is on with 15416/Escape,
the text area (9) carries 10949 and `DCClass` resets to -1 on every open. `DCClassBackPress`
(`:439–444`) closes the window and hands the modal back, resetting nothing — the reset belongs to
the next open. Both now hoisted (`dcMainClassPressIn`, `dcClassBackPressIn`) and pinned by
`r1906-dualclass-classwindow.test.js` (6 tests: the gate asked for all six in order with a mixed
verdict, click-to-index wiring, the Done/Back/text-area wiring, Back's close+modal-only, an
unavailable window logged with the flow untouched, and missing-flow no-ops). **No divergence.**
Verified 951 → 953.

## 2026-12-07 · r1905 — `DCClassSelect`/`DCClassDonePress` (one documented deviation)

| Field         | Value                                                                                                                                                                                                                                                                                                                                               |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Severity      | P3 (unreachable through the UI)                                                                                                                                                                                                                                                                                                                     |
| Subsystem     | GUI scripts — dual class (`GUIScripts/DualClass.js`)                                                                                                                                                                                                                                                                                                |
| Port location | `dcClassDonePressIn`                                                                                                                                                                                                                                                                                                                                |
| Oracle        | `DualClass.py:385–399` — no selection guard; `DCClasses[DCClass]` with `DCClass == -1` is a Python negative index (the _last_ class)                                                                                                                                                                                                                |
| Finding       | The port refuses a Done press with no pick. That is a divergence, but it is deliberate: upstream's only behaviour on that path is the Python negative-index accident, and the UI cannot reach it (Done starts `DISABLED` and `DCClassSelect`'s toggle branch turns it off again). Kept as a logged deviation (rule 12) instead of emulating `[-1]`. |
| Fix           | None needed; the guard was **moved ahead of** the window changes so a refusal cannot leave the main window with class off, skills on and `DCMainStep` still 1. Pinned by `r1905-dualclass-class.test.js` (6 tests).                                                                                                                                 |
| Status        | `documented deviation r1905` (recorded in `decisions.md` the same session)                                                                                                                                                                                                                                                                          |

The two reachable laws — select/toggle and Done's store-and-advance — were verified line by
line and are pinned: `:369–383` (new pick selects, Done on, DESCSTR written), `:354–357`
(previous button back on), `:359–367` (same pick toggles off, text area untouched),
`:387–399` (close, modal back, class off/skills on, `ClassName`/`NewClassId`, step 2).
Verified 949 → 951.

## 2026-12-07 · r1904 — `DCMainBackPress` disabled the main Done button (**fixed r1904**)

| Field         | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Severity      | P2 (player flow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Subsystem     | GUI scripts — dual class (`GUIScripts/DualClass.js`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Port location | `dcMainBackPress`, step 3 → 2 branch                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Oracle        | `DualClass.py:261–287`; Done is enabled at `:537–538` and never disabled again                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Finding       | The port's step-3 branch did `flow.window.getControl(2).setState (DISABLED)` with the comment "Also clear Done, which DCProfsDonePress enabled for the discarded picks". Upstream's `DCMainBackPress` touches only the skills button in that branch — Done keeps whatever state `DCProfsDonePress` gave it, so a player who backs out of the skill window can still finish the dual class. The line was a port-only guard, recorded in the archive's row 78 as if it were the fix; the archive row was the wrong law. |
| Fix           | Line removed; `dcMainBackPress` hoisted to `dcMainBackPressIn(state, { removeSpells })`; pinned by `r1904-dualclass-back.test.js` (5 tests: 2→1, 3→2, priest-only 3→2, step-1 no-op, missing flow) — each case seeds Done ENABLED and asserts it survives. The EE-path `gui-dualclass.test.js` assertion that pinned the old behaviour is re-pinned to `false`.                                                                                                                                                       |
| Status        | `fixed r1904` (row kept here one round, moves to the archive with the next round's ledger pass)                                                                                                                                                                                                                                                                                                                                                                                                                       |

Verified 948 → 949.

## 2026-12-07 · r1903 — `DCProfsDonePress`'s spell limb (verified clean, no rows)

`DualClass.py:511–534` decides what a dual-classed caster learns. Read against the
oracle line by line, the port was already faithful, but the limb was inline inside
`dcProfsDonePress` and therefore untestable. It is now `dualClassSpellPicks({className,
clskills, pc, svc, openSpells})`, returning the two writes (`NewMageSpells`,
`NewPriestMask`) the flow wrapper applies, pinned by
`r1903-dualclass-spells.test.js` (6 tests). Two laws, both pinned:
a mage table ≠ `"*"` opens the picker at level 1 / diff 1 / kit 0 and writes the row-0
wizard slot count; and the priest limb takes the **first** of (cleric, druid) that is not
`"*"` — when that table's row 0 is not the string `"1"`, the mask stays 0 and the second
table is never loaded (the paladin/ranger "casts later" law). The druid table alone is
resolved through `GetPriestSpellTable`, so a missing `MXSPLDRU` reads `MXSPLPRS` while the
mask still says druid (`0x8000`). **No divergence.** Verified 947 → 948.

## 2026-12-07 · r1902 — the dual-class sub-windows' Done gates (verified clean, no rows)

`DCProfsRedraw`/`DCSkillsRedraw` (`DualClass.py:491–503`, `:598–608`) were closures over the
module's `flow` globals; they are now `dcProfsRedrawWindow(window, pointsLeft)` and
`dcSkillsRedrawWindow(window, pointsLeft)` with the flow wrappers kept, pinned by
`r1902-dualclass-redraw.test.js` (4 tests). The law worth the round is the **asymmetry** between
them: proficiencies unlock Done only on an **exactly** zero budget (`== 0`, so an over-spend
keeps it locked) while skills unlock at zero **or below** (`<= 0`, so an over-spend still lets
the player leave). Both branches are pinned on both sides of the boundary, plus the two
distinct Done controls (76 proficiency, 25 skill) and the missing-window/control no-op.
**No divergence.** Verified 945 → 947.

## 2026-12-07 · r1901 — `CanDualInto`'s three gates (verified clean, no rows)

`CanDualInto` (`DualClass.py:402–434`) was a closure over the module's `flow` globals, so
nothing could reach it. It is now `canDualIntoClass(index, {classes, kitName, pc, gameData})`
with the old `canDualInto(index, pc, svc)` kept as the flow wrapper, pinned by
`r1901-dualclass-caninto.test.js` (8 tests). The three gates in upstream order: the `dualclas`
matrix (old kit row × target class), the `alignmnt` matrix reached through the `aligns`
conversion (column 3 = the extended alignment the CRE stores, column 4 = the alignmnt column
name, `"-1"` meaning "no such alignment"), and the six `abdcdsrq` minimums. Details pinned: the
range check runs before any table is read (`:407–409`); a minimum refuses only when the stat is
**below** it (`<`, not `≤`); `MIN_WIS` resolves to `IE_WIS` and only that stat may refuse for
that column; and a missing `abdcdsrq` row skips the minimums instead of refusing (`:426`).
**No divergence.**

## 2026-12-07 · r1897 — the Done press's spell commit (verified clean, no rows)

`SaveNewSpells` (`LevelUp.py:667–701`) read against `saveNewSpells` and pinned by
`r1897-levelup-savespells.test.js` (7 tests): the wizard slots are committed first and only
when `deltaW > 0`; a positive wizard delta with no divine delta stops before the priest half
(`if DeltaDSpells <= 0: return`, `:675`); the priest slots are written per positive level and
the re-learn pass runs only for levels the book can actually memorize
(`GetMemorizableSpellsCount(…, 0)`) — so **bonus spells never unlock a level** (`:684–687`);
each divine class flag gets its own pass, per level; and an actor with no spellbook is a
WARNING instead of the type error a naive `pc.spellbook` chain would raise. **No divergence.**
Port shape recorded: upstream re-walks `Classes` to recompute the flags here, the port reuses
the `casterFlags` `getNewSpells` collected for exactly those classes, so the two cannot drift.
`saveNewSpells` exported and marked; verified 940 → 941.

## 2026-12-07 · r1896 — the level-up spell scan (verified clean, no rows)

`GetNewSpells` (`LevelUp.py:603–665`) read against `getNewSpells` and pinned by
`r1896-levelup-newspells.test.js` (7 tests). The branch **order** is the law: mage first
(its own arm, even when the class also casts priest spells), then cleric, then druid only
while no cleric has been seen (`HaveCleric`, `:646–649`) — so a ranger/cleric multi keeps
the cleric profile and a ranger-first multi still reads its druid table. Also pinned: the
specialist +1 applies only on levels that already grant a slot (`if NewWSpells[j] > 0`,
`:641`), so a specialist never gains a spell level it should not have; every divine class
contributes its class flag for the later re-learn pass even when the mage arm decided the
slots; the first class without a name ends the scan (`if Classes[i] == 0`, `:620`); and a
missing table is a WARNING with the next class still processed. **No divergence.**
`getNewSpells` is now exported and carries the marker; verified 939 → 940.

## 2026-12-07 · r1895 — the base-class reactivation's priest half (verified clean, no rows)

`ReactivateBaseClass` (`LevelUp.py:515–602`) re-read after r1689's first pins, which covered
the hi-bit proficiencies, the better THAC0 and the better saves plus the mage slot arm. The
priest half is now pinned too (`r1895-levelup-reactivate.test.js`, 5 tests): the 7-level loop
indexes the priest table by **names** (`GetValue(str(Level[1]), str(i + 1), GTV_INT)`, i.e.
`queryFieldSigned(String(level), String(i + 1))`), CLERICSPELL wins over DRUIDSPELL for both
the table and the class flag, the class flag is asked **once per level that has slots** (not
once per class), a mage base class never touches the priest seams at all, and a missing
`LearnPriestSpells`/`GetClassFlag` pair still restores the slots while logging the gap per
rule 12. **No divergence.** `reactivateBaseClass` now carries the marker naming both suites;
verified 938 → 939.

## 2026-12-07 · r1894 — the level-up news (verified clean, no rows)

`GetLevelUpNews` (`LevelUp.py:319–440`) read against `getLevelUpNews` and pinned by
`r1894-levelup-news.test.js` (10 tests): the 5259/5261 header pair, the proficiency and
skill-point lines, the five saving throws including the **non-contiguous** refs (5277/5278/
5279, then **5282** for breath and **5292** for spell) with only improvements shown and one
blank line after the block, 5305 THAC0, the two spell blocks with one 61269 line per level
that gained a slot and the LEVEL token set before each, 5375 backstab (thief only, and only
when the current multiplier is above 1), 5376 lay on hands (gated on the CLAB innate
SPCL211), 5293 hp — reported on any change, upward or down — and 5377 lore. **No
divergence.** One structure note recorded in the code: upstream compares the class **id**
(`Classes[i] == 4`), while the port round-trips through `clastext.CLASSID` because it
carries row names; equivalent while CLASSID is unique, but handing the id in the entry is
the better shape.

## 2026-12-07 · r1886 — InventoryCommon's tail handlers close (INV-8, INV-9 fixed)

Item 7 of the [remaining-parts plan](remaining-parts-plan.md) — the Inventory.Common /
InventoryClosed / drag handlers. Three handlers were read against the Python and closed;
`openItemInfoWindow`, `onDragItem`'s monk/offhand + berserk arms and `readItemWindow` stay open.

**INV-8 · Severity P2 (rule 13 host stand-in for an engine law) · `GUIScripts/InventoryCommon.js`
`onDropItemToPC` + `boot.js:5288` hook · fixed r1886.**
`InventoryCommon.OnDropItemToPC` (`InventoryCommon.py:161–171`) opens with
`if pc > GemRB.GetPartySize (): return` — the **only** gate that stops a drop onto a
non-member. The ported engine function went straight to `clearMsgSys()` + `dropDraggedItem`,
and the gate lived solely in the host hook `boot.js:5288–5308`, which re-implemented the
whole handler (party test, MsgSys clear, `-3` drop). Consequences: a headless caller of the
engine function could hand an item to a non-member, and the law had two homes (rule 1/13).
Fixed both ways round: the engine function now owns the gate (`:164–165`, comparing the
actor's `InParty` because the port is handed the actor where Python is handed the PartyID),
the MsgSys clear (`:167`) and the `-3` drop (`:170`); the `boot.js` hook is reduced to the
svc seam and delegates to it (the local alias `guiDropDraggedItem` is gone with the copy).

**INV-9 · Severity P3 (missing arm + rule 12 silent path) · `InventoryCommon.js`
`onDragItemGround` / `mouseLeaveSlot` · fixed r1886.**
Two defects in the same 20-line neighbourhood:

- the PST pickup sound was **absent**: `InventoryCommon.py:57–58` plays
  `GemRB.GetItem(slot_item["ItemResRef"])["DescIcon"]` when `GameCheck.IsPST()`; the port
  lifted the item and jumped to the return. Sounds are the documented no-op seam, so the
  arm lands as a DEBUG line naming the resolved `DescIcon` (the seam's argument), not as a
  fabricated host sound.
- both `onDragItemGround`'s empty-slot `if (!slotItem) return;` and `mouseLeaveSlot`'s
  `if (!pc) return;` refused silently (rule 12). Each now logs what it refused.
  Read-as-written findings in the same pass, no code change: `GemRB_GetContainerItem`
  (`GUIScript.cpp:6815–6848`) dereferences `ci` **without** a null check and only guards
  `index >= GetSlotCount()`, so the port's identical unguarded read (`GUIScript.js:1196`) is
  faithful — an empty container slot is modelled as _out of range_, which is what the
  r1886 fixture had to learn. `GemRB.DragItem`'s third argument
  (`GUIScript.cpp:9351–9355`, `PARSE_ARGS "iiO|ii"`) is the pickup **sound** resref that the
  Python passes as `item["ItemIcon"]`; `dragItem` omitting it is the same documented sound
  seam, not a dropped parameter.

Pinned by 8 tests in `r1886-inventory-closed.test.js`: the gate refusing a non-member with
the item still on the cursor, a member receiving it at slot `-3`, the empty pile slot's log,
a pile lift for both a non-PST family (no sound line at all) and PST (`GAM_47`), a drop onto
the ground reaching `pile.addItem`, `InventoryClosed`'s container → inventory → ground
order, and `mouseLeaveSlot` without a selection.

## 2026-12-06 · r1885 — the bag deposit now drives the store session (INV-5 fixed)

**INV-5 · Severity P2 (home-grown mechanism) · `InventoryCommon.js` `onDragItem` bag deposit · fixed r1885.**
The container branch (`InventoryCommon.py:124–139`) is a store session upstream; the port called
`putItemInBag`, a helper from the pre-port "Authored BG2 inventory" commit (`1c79ab80`) that replayed the
outcome by hand (`bag.getBagDepositRefusal`, a manual `removeItem`, the RESELLABLE/Expired vanish rule,
`bag.addItem`, `saveStore`). Replaced with upstream's five steps driven through the **ported GUIScript
bindings**: `dropDraggedItem` → `PY_BINDINGS.EnterStore` (GUIScript.cpp:7047–7060 →
`Interface::SetCurrentStore`) → `PY_BINDINGS.IsValidStoreItem` (:7218–7300) →
`PY_BINDINGS.ChangeStoreItem(…, StoreActionFlags.Sell)` (:7444–7609 → `StoreSession.changeStoreItem`, which
owns the capacity check, the removal and the vanish rule) or the refusal message →
`PY_BINDINGS.LeaveStore` (:7062–7075 → `CloseCurrentStore` + `SaveStore`). The caller passes GemRB's PartyID
(`pc.InParty`), the id `Game::FindPC` matches.

Two facts the oracle settled while porting:

- **A bag refusal collapses to `None`.** `StoreSession.isValidStoreItem` answers
  `getBagDepositRefusal(...) ? 0 : Sell` for a container (`StoreSession.js:224–231`), so the `SHOP_FULL` bit
  the family switch reads is never set for a bag: a full bag always shows **9375**, never IWD's 24893 or
  ToB's 54692. The port keeps upstream's switch as written and pins that it stays unreachable.
- **The deposit aborts the rest of the handler upstream.** After the deposit the cursor is empty, and the
  next line dereferences `GetSlotItem (0,0)` (`:141–143`), which answers `None` once nothing is dragged
  (GUIScript.cpp:8861–8863) — so upstream raises and the trailing drop and the disguise block never run.
  The port reproduces that abort with the DEBUG log rule 12 requires (the old early `return` was the same
  _effect_ with no record).

Pinned by 5 tests in `r1885-bag-deposit.test.js`, driving the real bindings over a real `Store`: an accepted
deposit (store opened, item removed from the pc slot and added to the bag, `SaveStore` called, the current
store cleared), the unsellable refusal (9375, nothing moved, store still closed), the full-bag refusal
through the same path, the family switch's unreachability, and the consumed-cursor abort inside
`onDragItem` (no disguise write, the log line, the store closed).

## 2026-12-06 · r1884 — the armour-in-combat block leaked to every game; the dustman robe arm was gone (INV-6, INV-7; INV-5 open)

**INV-6 · Severity P2 (dead PST feature) · `InventoryCommon.js` `onDragItem` · fixed r1884.** After a drop,
upstream keeps a two-arm disguise branch (`InventoryCommon.py:140–148`): `if slot == 2 and
item['ItemResRef'] == 'DUSTROBE'` writes `SetGlobal ("APPEARANCE", "GLOBAL", 2)` **and** calls
`GUICommonWindows.SelectionChangeHandler ()` so the paperdoll repaints at once; `elif slot < 21 and
itemData['AnimationType'] != ''` clears it. The port kept only the `elif`. Combined with **GA-1** (r1880,
the reader was on the wrong dictionary), the PST dustman/zombie disguise had no working half at all.

**INV-7 · Severity P2 (generic-engine violation) · `onDragItem` · fixed r1884.** The "no armor switching
during combat" refusal (`:91–104`) is per family: BG2/BG2EE display **62024**, BGEE **24169**, PSTEE
**68554**, and `if errorRef != -1:` guards both the message _and_ the return — a family with no ref (IWD1,
IWD2) may swap armour in combat. The port displayed 62024 and returned for every game, so IWD players could
not change armour in a fight, with a Baldur's Gate string.

**INV-5 · Severity P2 (home-grown mechanism) · `onDragItem` bag deposit · OPEN.** Upstream's container branch
is a **store session**: `DropDraggedItem(pc, slot)` → `EnterStore(slot_item["ItemResRef"])` →
`IsValidStoreItem(pc, slot, 0)` → `ChangeStoreItem(pc, slot, SHOP_SELL)` or the 9375/24893/54692 refusal →
`LeaveStore()` (`:124–139`). The port instead calls a private `putItemInBag` (from the pre-port "Authored BG2
inventory" commit 1c79ab80) that reproduces the _outcome_ by hand: `bag.getBagDepositRefusal(...)`,
`dropDraggedItem`, `pc.inventory.removeItem`, the RESELLABLE/Expired vanish rule, `bag.addItem`,
`gameData.saveStore`. The engine does have the real machinery (`Interface.setCurrentStore`/
`closeCurrentStore`, `StoreSession.isValidStoreItem`/`changeStoreItem`), so this is rule 11 (port the upstream
mechanism, not a substitute) rather than a missing capability — it needs the GUIScript `EnterStore`/
`IsValidStoreItem`/`ChangeStoreItem`/`LeaveStore` seams wired and the branch replaced, then pinned against
`StoreSession`. Recorded here and queued as the next inventory slice; not fixed in this round because it
touches the store session and deserves its own pins.

Pinned by 7 tests in `r1884-dragitem-laws.test.js`: the three family refs and the IWD1/IWD2 pass-through (a
real drag op is installed), the out-of-combat lift, and the four disguise arms (robe in slot 2 with a
repaint, another animation item clearing it, slot 21+ untouched, the robe outside slot 2).

## 2026-12-06 · r1883 — the slot backgrounds and the empty slot's double press were dropped (INV-3, INV-4)

**INV-3 · Severity P3 (missing art, PST/IWD2) · `InventoryCommon.js` `updateSlot` · fixed r1883.** For an
occupied slot upstream paints a sprite background before the state law (`InventoryCommon.py:821–826`): PST
always draws `SetSprites ("IVSLOT", 0, 0, 0, 0, 0)` behind the bag icon, and IWD2 draws
`SetSprites ("STONSLOT", 3 + (ControlID - 15), 0, 1, 2, 3)` for the three quiver slots (control ids 15, 16,
17 — "only the quiver was identified as problematic"). The port had neither branch, so PST items sat on a
bare slot and the IWD2 quiver had no backdrop.

**INV-4 · Severity P3 (missing interaction) · `updateSlot` · fixed r1883.** The empty-slot arm ends with
`Button.OnDoublePress (OpenItemAmountWindow)` (`:849–851`) after clearing the three press handlers; the
port's `bindItemSlotActions` only bound a double press for **ground** slots, so an empty inventory slot had
no double-press action at all.

Both ported. Pinned by 9 tests in `r1883-inventory-slots.test.js`: the IVSLOT sheet for PST (cycle 0, four
frames) and never for BG2, the STONSLOT cycle `3 + (id - 15)` for control ids 15/16/17 and for no other id,
the empty slot's `LOCKED` state with a double press and without press/right/shift handlers, the authored
background and tip, the `""` slot's cleared hint, and the four states (occupied inventory, equipment with no
drag, the equipped quick slot's `FAKEDISABLED`, and a neighbouring slot left alone).

## 2026-12-06 · r1882 — the inventory slot dropped the demo hints and the IWD2 magical icon (INV-1, INV-2)

**INV-1 · Severity P3 (wrong text, GemRB demo only) · `InventoryCommon.js` `updateInventorySlot` · fixed
r1882.** Upstream picks the empty-slot hints per game family (`InventoryCommon.py:1092–1097`): the stock
12013/12011, but **82/83** for the GemRB demo. The port hard-coded the stock pair, so the demo showed
BG2's strings (or nothing) on every empty inventory and ground slot.

**INV-2 · Severity P3 (wrong icon, IWD2) · `updateInventorySlot` tail + `GUIScript.setItemIcon` · fixed
r1882.** Upstream's icon block (`:1145–1152`) is a branch, not one call: a **magical** item on IWD2 gets
`IE_GUI_BUTTON_HORIZONTAL` **set** and `SetItemIcon(resref, 0, 0, 0, "", "STORTIN3")` — the shimmer stacked
over the icon — while every other game **clears** that flag and uses `1 if IsAnyEE() and scroll else 0`.
The port had only the plain call: no `magical` read, no flag either way, no shimmer. The shimmer was also
impossible to express: `setItemIcon` (`GUIScript.cpp:6513–6590`) takes a **`bam3ResRef`** seventh argument
and stacks that BAM after the picture and tooltip (`:6585–6588`); the port had dropped the parameter, so the
capability was missing at the binding, not just at the caller. Both ported.

Pinned by 7 tests in `r1882-inventory-icons.test.js`: the stock and demo hint pairs per slot type, the
container's empty hint in both families, the IWD2 shimmer + flag on a magical item, the flag cleared and no
shimmer on a plain one (a stale OP_SET flag is reset), BG2 never stacking it at any enchantment, the
`bam3ResRef` stack order at the binding, and the unknown-item refusal.

## 2026-12-06 · r1880 — the PST disguise read the GUI dictionary, not the game globals (GA-1)

**GA-1 · Severity P2 (dead feature, PST-only) · `GUICommonWindows.js` `updateAnimation` · fixed r1880.**
Upstream `UpdateAnimation` reads `disguise = GemRB.GetGameVar ("APPEARANCE")` (`GUICommonWindows.py:40`).
`GemRB_GetGameVar` answers from the **game global** store (`game->GetGlobal`, GUIScript.cpp:4175–4182),
while the port read `svc.getVar("APPEARANCE")` — `GemRB.GetVar`, the **GUI dictionary**
(GUIScript.cpp:4053–4065). The writers are `GemRB.SetGlobal ("APPEARANCE", "GLOBAL", …)`
(InventoryCommon.py:111 for the reset, :148 for the dustman robe, :153 for a normal animation), which the
port itself already mirrors as `svc.setGlobal(...)` (`InventoryCommon.js:264`, `:289`). So the reader and
the writers sat in different stores and the disguise branch could never fire: equipping `DUSTROBE` left
the dustman/zombie animation id unapplied, and the code silently fell back to the quick-slot item.

Fixed by reading `svc.getGameVar?.("APPEARANCE")`, with the two store citations in the comment. The
sibling `GetGameVar` call sites were already right (`GUIJRNL.js:155`, `GUISAVE.js:77`,
`TextScreen.js:115`, `:178`), and those three names — `CHAPTER`, `completed`, `APPEARANCE` — are the whole
`GetGameVar` surface the GUIScripts use, so the family is now closed. Two rule-12 logs were added for the
silent early returns upstream takes when the BIOS/ANIMS tables answer nothing. Pinned by 7 tests in
`r1880-updateanim.test.js`, including the converse case (a `getVar` value must **not** count as a
disguise, a global one must).

## 2026-12-06 · r1879 — verified clean: the GUICommonWindows top-window lifecycle

`closeTopWindow`, `topWindowClosed`, `defaultWinPos`, `createTopWinLoader`, `setTopWindow` and
`snapPortraitWindow` read against `GUICommonWindows.py:130–286` — **no divergence**. Both mechanics the
reading had to establish are upstream facts, not port choices: `HasFocus` is a per-`GetView` snapshot
(`GUIScript.cpp:13529`) that the port's live `hasFocus()` answers identically, and a `Window` is a
`ScrollView`, so child membership is `contentView` (`ScrollView.cpp:273–280`); the port's
`ScrollView.removeSubview` already forwards (`ScrollView.js:283–285`), so `TopWindowClosed`'s IWD2
`RemoveSubview(InvFeedback)` (`:160`) works. Pinned by 11 tests in `r1879-topwindow-lifecycle.test.js`
(the order laws, the pause hand-off between nested pausing top windows, the IWD2 and
`IsGameGUIHidden` branches, the focus gate, and the snap prerequisites).

## 2026-12-06 · r1878 — a crash report: non-actor casts never saw the gamedata (SC-1, SC-2)

Reported from a live session, not from an audit: `Uncaught TypeError: Cannot read properties of null
(reading 'getExtHeader')` at `Scriptable.js` `spellCast`, reached from an **InfoPoint**'s `ForceSpellPoint`
(`ActionLinks.js` forcespellpoint → `spellPointCore` → `castSpellPoint` → `spellCast`).

**SC-1 · Severity P1 (crash + dead feature) · `Scriptable.js` `svc().getSpell` · fixed r1877/r1878.** The
seam's default was `getSpell: () => null`. Upstream reaches the **global** `gamedata` for every scriptable
type (`Scriptable.cpp:1348` `gamedata->GetSpell(SpellResRef)`), but in the port only actors are handed an
explicit `getSpell` (boot's `actorServices`), and the object every InfoPoint/door/container gets carries
`gameData` and no `getSpell`. So `svc().getSpell` answered null for every non-actor: `CanCast`
(`Scriptable.cpp:1289`) therefore refused **every** interruptible non-actor cast — a silent dead feature —
and `ForceSpellPoint`, which sets `NOINTERRUPT` and skips `CanCast`, walked into `SpellCast` with a null.
Measured on the real install: `map.services.getSpell` undefined, `info.svc().getSpell("SPWI304")` null while
`gamedata.getSpell("SPWI304")` returned the spell. Default is now the injected global, exactly like the
sibling `getSpecialSpell` (`:362`); a caller-supplied seam still wins over the spread.

**SC-2 · Severity P2 (rule 12) · `Scriptable.js` `spellCast` · fixed r1877/r1878.** Even with a spell that
resolves, `SpellCast` copied `*splBase` and dereferenced `GetExtHeader(SpellHeader)` unconditionally
(`Scriptable.cpp:1348–1356`) — upstream UB, a thrown tick loop here. A script can still name a spell the
install lacks (`ForceSpellPoint` never passes `CanCast`), so both limbs now log and report an illegal cast
(`-1`), which every caller already treats as "release the action" (`Scriptable.cpp:1282–1284`), instead of
dereferencing null. `CastSpell` had exactly this guard already (`r...`); `CastSpellPoint` did not.

**Verified on the real BG2:EE data.** An AR0602 InfoPoint casting `SPWI304`/`SPPR103` returns a real casting
duration (27/45 ticks) through the full `spellPointCore` → `CastSpellPointEnd` chain (completion sound
`CAS_M06` resolved); a bogus ref returns `-1`, clears `SpellResRef`, and logs
`Spell ZZNOPE01 not found, aborting cast!`. Pinned by 4 tests in `r1767-nonactor-cast-getspell.test.js`
(the gamedata fallback, the seam still winning, the successful non-actor cast with `EF_ACTION`, and both
failure limbs with their log lines).

**Lesson.** A seam default that answers "nothing" is a silent stand-in for a global upstream reaches
directly: it hides a missing wiring behind a plausible value. When a `svc()` default cannot do the real
thing, it must be derived from the injected global (or log), never a null constant.

## 2026-12-06 · r1877 — portrait pane: an invented target border, and the refresh laws pinned

§7.2 item 7, portrait family, fourth slice — the family is now read end to end.

**PW-4 · Severity P3 (invented behaviour) · `PortraitWindow.js` refresh loop · fixed r1877.** The port
lighted `FRAME_PC_TARGET` (border 1, yellow) on the portrait of the current target. Nothing in GemRB does:
`PortraitWindow.py` only ever `SetBorder`s that frame (disabled) in `SetupButtonBorders`, `EnableBorder`
is called with index 0 only, and the C++ enables border **0** for the hover pulse
(`GameControl.cpp:1317` — `if (!selected) btn->EnableBorder(0, enable)`). So the yellow frame was ours, not
upstream's — exactly the "host convenience standing in for an engine mechanism" AGENTS.md rule 13 forbids.
Removed, with the evidence in place; `FRAME_PC_TARGET`'s `setBorder` stays (that part is upstream's).

Note for whoever adds a target indicator later: do it as a _deliberate_ deviation with a recorded reason and
a seam, not by turning on a border the oracle never turns on.

**Pinned while reading (5 tests, `r1877-portrait-visibility.test.js`).** The four visibility rules —
`pcID > partySize` hides, an open bag hides everyone but the single selection, the dead hide in a store
**unless `WINHEAL` is open** (the temple escape, which was never tested), and the border law itself: with a
top window's `SelectionChangeHandler` installed only `pc == pcID` gets the green frame, without it every
`GameIsPCSelected` PC does. Also pinned that _no_ indexed border other than 0 is ever enabled, which is the
assertion that would have caught PW-4.

**Fixture traps recorded.** The selection handler is a **module global** in `GUICommonWindows`
(`setSelectionChangeHandler`), not an `svc` field — a stub that provides `getSelectionChangeHandler` on svc
tests nothing. `STATE_DEAD` is `0x800` and `IE_STATE_ID` is `206` (ie_stats.js:102, :517) — my first stub
used `0x1000`/`0x20` and the "dead in a shop" case silently passed as _visible_.

## 2026-12-06 · r1876 — portrait pane: the window flags were never applied

§7.2 item 7, portrait family, third slice. `OpenPortraitWindow` (`PortraitWindow.py:255–304`) read against
the oracle; the control-8/6/7 branches match (IWD's rest vs BG2's hide strip, HOW's two created buttons at
`h-37`/`h-74`, the framed view's control 6, the AI and Select All bindings), but one line was missing.

**PW-3 · Severity P3 (presentation) · `PortraitWindow.js` · fixed r1876.** `:263` sets
`Window.SetFlags(WF_BORDERLESS|IE_GUI_VIEW_IGNORE_EVENTS, OP_OR)` on the pane: no ornate frame, and the
window itself never takes events (its portrait buttons still do). The port applied neither. In practice the
frame was mostly masked by `Window`'s constructor rule (a window created while an area exists is borderless
by default, Window.cpp:24–27), which is exactly why nobody noticed — but the flag was absent for the
construction orders that skip that rule, and `IgnoreEvents` was absent entirely, so the pane could take
focus/events it should have let fall through. Now applied with the cite, and the pattern matches
`Console.js:72`'s faithful `ViewFlags.Invisible | WindowFlags.Borderless | …`.

Six tests (`r1876-portrait-branches.test.js`) pin the flags plus the four control branches, which until now
were only ever exercised by the booted `gui-hud` path (BG2 main game) — IWD's rest binding, HOW's created
buttons at `CreateButton(8, 6, h-37, 55, 37)` / `(6, 6, h-74, 27, 36)`, the framed view's Reject branch for
IWD2, and `AIPress(0)` storing `GS_PARTYAI` (1) into the `AI` var.

**Two constants worth remembering.** `BitOp` is `SET 0, AND 1, OR 2, XOR 3, NAND 4` (globals.js:175–181) —
not the usual bit-op numbering, so a stub that maps `OR → 1` reads the wrong branch. And `GS_PARTYAI` is
**1**, not 4 (MenuWindow.js:20), though `GS_PORTRAITPANE` is 64. Both caught by failing pins rather than by
reading.

## 2026-12-06 · r1875 — portrait pane: the effect-glyph label lost its leading row

§7.2 item 7, portrait family, second slice. `SetIcons`' effect grouping (`PortraitWindow.py:344–362`) and
`SnapPortraitWindow` (`:400–443`) read against the oracle; the snap law is clean, the grouping was not.

**PW-2 · Severity P3 (layout) · `PortraitWindow.js` refresh loop · fixed r1875.** Upstream builds the label
by appending `'\n'` on the _first_ iteration of its second loop (`:355`), which runs even when the effect
count divides evenly into the column count. So a member with exactly 4 (BG2:EE/IWD2) or 3 (classic) effect
icons gets a **leading blank row** and their glyphs sit one row lower than a member with a partial first
row. The port joined its row array without that empty first row, so every "exact-multiple" portrait drew
its icons one row too high — and it could never have been noticed without both a full row of states and a
reference capture.

Extracted as `portraitStateText(states, columns)` (a module function, exported for the pin the way
`getPortraitButtons` is) and fixed; 11 tests in `r1875-portrait-states.test.js` pin the four shapes (empty,
partial row, exact multiple, multi-row) at both column counts.

**Clean while reading.** `SnapPortraitWindow`'s `max(6, partySize)` space reservation, the
`space > portWinFrame.y - topWinFrame.y` lift, `SetFrame` then `SetPos` on the unsnap and the Python `//`
floor (a 701-tall window at 600 centres on -51, not -50) all match. `SetupPortraitButton` matches too
(`:183–219`), including the `pcID == 10 → '0'` hotkey override; the one deviation is the port's existing
BG2:EE HP label.

**A pin that passed for the wrong reason (recorded).** My first "unsnap before any snap is a no-op" test
used a window at x=600 that a _wrong_ restore would also have placed at `800 - 200 = 600`. Rebuilt with
distinctive geometry (x=50, w=300 → a restore would answer 500) and moved to run before any successful
snap sets the module's `OriginalH`. A pin whose expected value coincides with the buggy value is not a pin.

## 2026-12-06 · r1874 — §7.2 item 7 opens: GetPortraitButtons' generation path was missing

**PW-1 · Severity P2 (missing feature) · `GUIScripts/PortraitWindow.js` · fixed r1874.** The port
returned the six authored portrait slots for _any_ party and declared upstream's generation path
(`PortraitWindow.py:104–181`) dead code, on the premise that `MAX_PARTY_SIZE` is a compile-time 6. It is
not: `GUIScripts/GameCheck.py:13` defines `MAX_PARTY_SIZE = GemRB.GetVar("MaxPartySize")`, a runtime
configuration value. So the `PartySize > MAX_PARTY_SIZE` guard never made the loop dead — with
`MaxPartySize` raised above 6 the loop runs and upstream creates slots 1000+i, sets up each portrait
button, gives it `GUIRSPOR` sprites and reclaims the freed vertical space. The port silently returned a
short list, which is the shape of bug that hides for months ("why do I only see six portraits?").

Ported faithfully in r1874: the geometry taken from the first authored slot, the horizontal (party-reform)
and vertical branches, the downscale/reclaim pass with `portraitGap`, control reuse for an already-present
`1000+i`, `SetupPortraitButton` + `SetSprites("GUIRSPOR", 0, 0, 1, 0, 0)`, and `mode` passed down from
`PartyReform.js` (which upstream calls with `"horizontal"`, PartyReform.py:109). One deviation, stated in
place: upstream's "not enough window space" branch raises `SystemExit` (killing the GUI script); the port
logs the same numbers and returns the buttons it already has.

Nine tests (`r1874-portrait-buttons.test.js`) pin the branch, including the detail my first draft got wrong:
the reclaim pass runs over `partySize - 1` entries, so it moves a **generated** slot too, not only the
authored ones.

**Lesson for item 7.** Before calling a Python GUIScript path unreachable, read where its "constants" come
from: `GameCheck.py` is configuration (`GetVar`), not compile-time state, and several of its values change
what is reachable.

## 2026-12-06 · r1873 — Projectile's AOE target pass: four bodies read, all clean

§7.2 item 6, third slice. `GetTarget` (`Projectile.cpp:340–380`), `ProcessEffects` (`:495–516`),
`SecondaryTarget` (`:1189–1300`) and `SpawnChild` (`:1560–1672`) read against the oracle. **No
divergence.** They carried markers pointing at `projectile-cluster.test.js`, and that file's pins are
genuine — they assert the immunity gate, the preset/original routing, the cone geometry and the
AFFECT_ONE/COUNT_HD budget. Nine tests in `r1873-projectile-targets.test.js` close the branches those
pins left alone, so the claims are now checkable from both directions:

- `SecondaryTarget`'s **wall pass** — `extensionExplosionCount++` runs for _every_ candidate that clears
  the IDS/cone gates (before the polygon test), `wall.PointIn` decides who spawns, and only a real hit is
  stamped into `lineTargets`, which is what `HasBeenHitRecently` then reads back;
- the wall radius is `max(ExplosionRadius, TriggerRadius) / 8`, not the `/16` every other projectile uses;
- `SpawnChild`'s **SPCCOLDL fan** — four recursive followers spawn _before_ the parent's own child, and all
  five get `Aim = 5`; a later explosion replays the `APF_FILL` spot from `childLocations` instead of rolling
  a new one, and only the first explosion records;
- `GetTarget`'s empty-payload check against a **real** `EffectQueue` (the cluster pin used a stub with an
  `effects` array, i.e. the port's internal shape rather than the queue's own API).

No fix was needed and none was invented. Recorded so a later round does not re-audit these four blindly.

## 2026-12-06 · r1872 — Projectile Payload/FailedIDS: clean, one byte-truncation slip

§7.2 item 6, second slice. `Payload` (`Projectile.cpp:411–493`) had no marker and no pin — the single
most consequential unread body in `Projectile.js`, since a wrong branch there is a spell landing on the
caster instead of the target, or effects applied twice on a repeating projectile. Read and pinned with
`FailedIDS` (`:388–410`) and the four small accessors by 22 tests
(`r1872-projectile-payload.test.js`). Verified 881 → 887.

**PR-2 · Severity P3 (type) · `setGradient` (`Projectile.cpp:2071`) · fixed r1872.**
`memset(Gradients, gradient, 7)` writes a **byte**; the port did `Gradients.fill(gradient)`, so a gradient
index above 255 stored a number C++ would have truncated (300 → 44). Same family as SA-3: the value is fine
today because callers pass small indices, and wrong the moment one does not. Now `gradient & 0xff` and
pinned.

**Laws worth naming.** Payload's early return is `!(effects || successSpell || (!Target && failureSpell))` —
note that a **failure spell alone** does nothing when a Target is set, because the failure leg needs the
point overload. The failure leg also requires `FailedIDS(target) && !target->TouchAttack(this)`: a touch
attack that succeeds sends the projectile down the **success** leg. `FailedIDS`'s second table arms only
when `IDSType2` is non-zero (`else if (fail && IDSType2)`), and `PEF_BOTH` inverts the _first_ match into a
second-table question rather than an extra test. Every exit path empties `effects`.

## 2026-12-06 · r1871 — Projectile Setup/DoStep read and pinned: clean, one silent assert

§7.2 item 6, first slice. `Setup` (`Projectile.cpp:215–338`) and `DoStep` (`:681–792`) were the two
biggest bodies in `Projectile.js` and the only two with **no direct pin at all** — every existing test
reached them through `Update`, so a wrong branch hid behind the state machine. Both now read against the
oracle and pinned by 26 tests (`r1871-projectile-travel.test.js`). Verified 879 → 881.

**Clean, and worth naming as laws.** `Setup`'s FALLING/INCOMING geometry (+200/-200, `y - 200`), the wall
limb's three side effects in order (face the caster, `Pos = Destination`, `duration = GameTime + Delay *
ExplosionCount`) and its `InitExplodingPhase1` → `SetupWall` order; the CONE `Destination = Pos` +
`NO_TRAVEL`; `PAF_DELAY` → `extensionDelay`; the PAL32 `PALSIZE/2` tint with the black → index 6 fallback;
the NO_TRAVEL linger (`frameCount`, or `2× + shadow` for a POP) with `Flags::Once` on both. `DoStep`'s
`timePerStep = 2 * max(1, Ticks2Ms(1)/Speed)` (upstream's empirical `slowDownFactor = 2`, kept verbatim),
the `timeStartStep += timePerStep` per consumed step, and the interpolation truncation.

**PR-1 · Severity P3 (rule 12) · `doStep` (`Projectile.cpp:748`) · fixed r1871.** Upstream `assert(Speed)`
before dividing. In a release build that is a division by zero, and the port inherited exactly that shape:
`ticks2Ms / 0` → `Infinity` → `timePerStep = Infinity` → `count = 0` → the projectile never moves and never
says why. Now a zero-speed `DoStep` returns the current state and logs once, naming the projectile.

**Order trap recorded for later reads.** `DoStep` sets `Pos = step->point`, repositions the travel sound
(`:771`) and **then** interpolates toward the next node (`:783–790`). The sound therefore sits on the step
node while the sprite is already part-way to the next one. A test that asserts `soundPos == Pos` after a
`DoStep` is wrong about the oracle, not about the port.

## 2026-12-06 · r1870 — ScriptedAnimation closed: one real type slip, two silent guards

[`audit-scriptedanimation-2026-12-06.md`](archive/audits/audit-scriptedanimation-2026-12-06.md) § fourth slice. `loadVVC`
(`:191–307`), `updateSound`/`stopSound` (`:518–551`) and the four palette helpers (`:349–383`, `:704–731`)
now read against the oracle end to end and pinned by 23 tests
(`r1870-scriptedanimation-vvc.test.js`). Verified 871 → 879.

**SA-3 · Severity P3 (type) · `updateSound` (`ScriptedAnimation.cpp:539`) · fixed r1870.** Upstream declares
`bool loop = SoundPhase == P_HOLD && (SequenceFlags & IE_VVC_LOOP)`; the port wrote the raw mask into
`config.loop`, so a looping VEF handed the audio seam `1` where a `bool` belongs. Coerced with `!== 0` and
pinned.

**SA-4 · Severity P3 (rule 12) · two silent guards in `ScriptedAnimation.js` · fixed r1870.** `updateSound`'s
"no audio seam" return and `getPaletteCopy`'s "frame has no palette" `continue` were both silent. Both now
emit one line per animation (mirroring `Projectile.#noAudioSeam`), pinned in the same file. Upstream never
takes either path — `core->GetAudioPlayback()` always exists, and `*spr->GetPalette()` would deref null —
so the guards stay, stated as port additions.

**Stale oracle cites corrected in place (r1870).** Eight doc-blocks in `ScriptedAnimation.js` carried line
numbers from an older oracle revision: `UpdateDrawingState` `:550–568` → `:562–586`, `Draw` `:586–649` →
`:588–649`, `StopSound` `:507–513` → `:518–524`, `UpdateSound` `:515–538` → `:526–551`, `AlterPalette`
`:720–731` → `:722–731`, `GetPaletteCopy` `:704–718` → `:704–719`, `UpdatePhase` `:434–505` → `:435–516`,
and the `TranslucentShadows` static `:41` → `:52`. A wrong cite is an unverifiable claim, so the drift is a
finding, not cosmetics.

**Disproven while reading (no fix needed).** `loadVVC`'s `while (seq1 < 0 || seq2 < 0)` fix-up (`:267–274`)
is bounded: the two are shifted together and `seq3 >= 0` guarantees termination in at most
`-min(seq1, seq2)` passes. Pinned with a two-pass case (`seq1 -2`, `seq2 0`, `seq3 2` → slots 0/2/4) so a
future "cleanup" of that loop cannot silently break SPBLDTOP-style 0-indexed VVCs.

## 2026-12-06 · r1869 — LoadAnimationFactory read and pinned: clean, cycle-type laws recorded

[`audit-scriptedanimation-2026-12-06.md`](archive/audits/audit-scriptedanimation-2026-12-06.md) § third slice.
`LoadAnimationFactory` (`ScriptedAnimation.cpp:80–180`) matches the oracle. Pinned by 11 tests
(`r1869-scriptedanimation-factory.test.js`): the first-empty-cycle stop, the `gettwin` rewrites, the
five/nine orientation folds with their mirror thresholds, the Double phase stride and twin spawn, and the
post-pass order that lets a moved HOLD entry escape `S_ANI_PLAYONCE`. One port addition (`getMilliseconds`
binding) documented in place. Verified 870 → 871.

## 2026-12-06 · r1868 — ScriptedAnimation's three bodies: all clean, now pinned

[`audit-scriptedanimation-2026-12-06.md`](archive/audits/audit-scriptedanimation-2026-12-06.md) § second slice. `UpdatePhase`
(`:434–505`), `UpdateDrawingState` (`:550–568`) and `Draw` (`:586–649`) read against the oracle and pinned by
`r1868-scriptedanimation-bodies.test.js` (20 tests) — **no divergence**. Two subtleties the pins now hold:
`Delay` is measured in **frames** (subtracted with the frame count `inc`, `:456`), and `Draw`'s `ShaderTint`
step runs on a copy because C++ takes `Color tint` by value (`Pixels.h:120–125` leaves alpha untouched).
Verified 867 → 870.

## 2026-12-06 · r1867 — a wrapped `verified` marker never counted (report grammar)

**SA-1 · Severity P2 (reporting) · `scripts/verify-status-core.mjs` · fixed r1867.** The marker grammar
allowed a line wrap between the marker's words (`verified,   \n * unit-tested (…)`, pinned in r1827) but
**not** between `unit-tested` and the open paren. Writing two fresh pins that way made the report print
"2 unsupported verified markers" — the pins were real, the grammar was blind. Fixed by allowing a
`*`-prefixed continuation before the paren and pinned in `verify-status-core.test.js`.

Also recorded while reading `ScriptedAnimation.js` (§7.2 item 5, first slice): **a file with no marker at
all is outside every population** — it contributes 0 to the 868 marked ports, so "unchecked 0, verified
867" says nothing about the 711 lines there. The report counts _marked doc-blocks_, not methods.

`PrepareAnimation` and `IncrementPhase` were read against `ScriptedAnimation.cpp:54–76` / `:553–560` and
pinned (`r1867-scriptedanimation-unmentioned.test.js`, 8 tests) — no divergence; one port addition
(`anim.getMilliseconds = this.getMilliseconds`) now carries its `// port addition:` note.

## 2026-12-06 · r1866 — CreateDerivedStats and ReinitQuickSlots pinned; the prose sweep is closed

[`audit-prose-markers-2026-12-06.md`](archive/audits/audit-prose-markers-2026-12-06.md) § r1866 slice. The last two
prose claims read against `Actor.cpp:10586–10647` and `:5993–6099` and pinned by
`r1866-actor-derived-quickslots.test.js` (13 tests) — **no divergence**. Noted on the way: `IE_CR` and
`IE_XPVALUE` are the same stat id (43), which silently falsified the first draft of the HoF xp assertion.

**Sweep result (r1858–r1866):** 130 invisible `verified rNNNN` claims found, 130 converted after reading
each oracle body, **18 methods that had no test at all** now pinned, **1 real divergence fixed** (A-2).
`verify-status` now reports 866 mechanical ports / 0 unchecked / 1 reviewed / **865 verified** /
0 unsupported / **0 prose claims**.

## 2026-12-06 · r1865 — TouchAttack and TryToHideIWD2: both clean, both now pinned

[`audit-prose-markers-2026-12-06.md`](archive/audits/audit-prose-markers-2026-12-06.md) § r1865 slice. The last two
stealth/attack rolls were read against `Actor.cpp:11853–11897` and `:11171–11243` and pinned by
`r1865-actor-stealth-touch.test.js` (12 tests) — **no divergence**. `hideFailed` is module-private, so the
two failure arms are observed through the messages it prints (`ROLL8`/`ROLL7`) with `third` set; the
success path asserts `ROLL2`/`ROLL0` in `LIGHTGREY`. Verified 861 → 863 of 864.

## 2026-12-06 · r1864 — `Actor.getItemSlotInfo` never released the Item upstream frees on both exits

**A-2 · Severity P2 (resource retention) · `core/Scriptable/Actor.js` `getItemSlotInfo` · fixed r1864.**
`Actor.cpp:5955–5991` calls `gamedata->FreeItem(itm, slot->ItemResRef, false)` twice — once on the
"no such extended header" early return (`:5981`) and once after the header has been copied (`:5987`).
The port called neither, so every quick-slot/toolbar item query left one `Item` in the resource cache
that upstream would have released: a slow unbounded growth keyed by every distinct item resref the
player hovers or hotbars (rule 21 class), and a load-bearing difference from the oracle on a hot path
(the PC quick slots are re-read on every action-bar build).

Fix: both `freeItem` calls added with the oracle line cites, order preserved (release _after_ the
`CopyITMExtHeader`/`Charges` writes on the success path). Pinned by
`r1864-actor-tail-2.test.js` — the test asserts one release per call on **both** exits and none when
`GetItem` itself failed.

Two more of Actor's prose claims were pinned in the same round (`AddAnimation`'s flag/palette arms,
`GetActionButtonRow`'s create→init→translate sequence). Verified 858 → 861 of 862.

## 2026-12-06 · r1863 — seven of Actor's last fourteen prose claims: all clean, now pinned

[`audit-prose-markers-2026-12-06.md`](archive/audits/audit-prose-markers-2026-12-06.md) § r1863 slice.
`DisplayStringOrVerbalConstant`, `Gemrb2IWD2Qslot`, `GetArmorSound`, `PlayCritDamageAnimation`,
`SetMCFlag`, `DropItem` and `UnlockPalette` read against the oracle and pinned
(`r1863-actor-tail.test.js`, 12 tests) — **no divergence**. `GetArmorSound`'s documented quirk (the
`RAND(0, maxChar)` draw can land on `maxChar`, which "emulates an empty string") is now pinned by
seeding until both arms appear. Verified 851 → 858; 7 claims left.

## 2026-12-06 · r1862 — Actor's 55 prose claims: 41 re-pinned, 14 held for a pin

[`audit-prose-markers-2026-12-06.md`](archive/audits/audit-prose-markers-2026-12-06.md) § r1862 slice. 41 of the 55
`verified rNNNN` doc-blocks in `Actor.js` re-pinned after a scan that requires Actor to be imported, an
actor-shaped receiver (so `map.addAnimation(` cannot be mistaken for `Actor.addAnimation`) and a `test()`
title naming the method. The other 14 have no such call site and stay in the prose bucket until pinned
(r1863). Verified 810 → 851, backlog 55 → 14.

## 2026-12-06 · r1861 — Projectile's 11 prose claims: five had no pin (all clean vs the oracle)

[`audit-prose-markers-2026-12-06.md`](archive/audits/audit-prose-markers-2026-12-06.md) § r1861 slice. All 11
`verified rNNNN` doc-blocks in `Projectile.js` re-pinned; no divergence. Five had no test naming them:
`AddTrail` (`:650–680`), `DrawChildren` (`:1455–1461`), `DrawExplosion` (`:1808–1821`), `DrawLine`
(`:1850–1870`), `DrawPopping` (`:1902–1928`) — all pinned by `r1861-projectile-prose.test.js` (13
tests). Verified 799 → 810, backlog 66 → 55, all of it now in `Actor.js`.

## 2026-12-06 · r1860 — GameControl's 31 prose claims: five methods had no pin behind the claim

[`audit-prose-markers-2026-12-06.md`](archive/audits/audit-prose-markers-2026-12-06.md) § r1860 slice. All 31
`verified rNNNN` doc-blocks in `GameControl.js` re-pinned; **no divergence from the oracle**, but five
claimed methods had no test naming them (`TryToTalk`, `UpdateTargetMode`, `GetFormationPoints`,
`InitFormation`, `PerformActionOn` — the last three are reached only through `onMouseUp`/`updateCursor`),
and two more were named only in a header comment (`CreateMovement`) or by an unrelated `Button` method
(`TooltipText`). All seven pinned by `r1860-gamecontrol-prose.test.js` (11 tests). Verified 768 → 799,
backlog 97 → 66.

## 2026-12-06 · r1859 — CharAnimations' 29 prose claims: all clean, all re-pinned

[`audit-prose-markers-2026-12-06.md`](archive/audits/audit-prose-markers-2026-12-06.md) § r1859 slice. All 29 remaining
`verified rNNNN` doc-blocks in `CharAnimations.js` read against the oracle and re-pinned to the suite that
exercises them; **no divergence**. Three had no test at all (`SetHelmetRef`, `SetWeaponRef`,
`SetOffhandRef` — `CharAnimations.cpp:407–437`, pinned by `r1859-charanimations-refs-and-lr2.test.js`), and
`AddLR2Suffix` had a single ready-orient arm, now covering all five cycle blocks and the `g1e` gate. The
file has zero prose claims left; verified 737 → 768, backlog 128 → 97.

## 2026-12-06 · r1858 — 130 `verified rNNNN` claims were invisible to the progress report

**Severity P2 (reporting) · `scripts/verify-status-core.mjs` · fixed r1858.** The marker grammar knew
three spellings; a fourth — `— verified r1332.` (a round tag where a test file belongs) — matched none,
so `port-status.md` reported 738 mechanical ports / 737 verified / **unchecked 0** while 130 doc-blocks
carried an unverifiable verification claim. The population, not the number, was wrong.

Fixed: the tracker counts the fourth spelling as a separate `prose` bucket (never as verified — r1693's
rule is that only a named, existing test counts — and never as reviewed, a weaker tier), reports it as a
table row, a paragraph and a console field, and `scripts/verify-status-core.test.js` pins the grammar.
Two of the 130 (`addLRSuffix2`, `addMMR2Suffix`) were also the only ones no test named; they were read
against `CharAnimations.cpp:2246–2309` / `:2512–2583` and pinned by
`r1858-charanimations-suffix2.test.js`. Report: [`audit-prose-markers-2026-12-06.md`](archive/audits/audit-prose-markers-2026-12-06.md).

## 2026-12-06 · r1857 — GameControl's six unmentioned methods: all clean (735 verified)

[`audit-gamecontrol-unmentioned-2026-12-06.md`](archive/audits/audit-gamecontrol-unmentioned-2026-12-06.md) — §7.2 item 4,
first slice. 105 methods, 99 named by a suite, six not: `getMainSelectedActor`, `getTalkInitiator`,
`commandSelectedMovement`, `flagsChanged`, `getTargetActionCursor`, `scaleViewport`. **No divergence** —
every branch matches the oracle, including `CommandSelectedMovement`'s party-then-summons order, its
`Stop()`-only-without-append rule, the `IF_PST_WMAPPING` write and the `NIDSpecial2()` travel tail.

`r1857-gamecontrol-unmentioned.test.js` (7 tests) pins them. Verified **729 → 735**, unsupported **0**.

## 2026-12-06 · r1784 — TileMap + Video slices (1.14): both flipped to `ported`

Report: [`audit-tilemap-video-2026-12-06.md`](archive/audits/audit-tilemap-video-2026-12-06.md). Plan §4 item
1.14 predicted "complete engine-side; remaining = host video seam" — the census confirms it:
**every** row in both files scores full branch credit (`TileMap.cpp` 26/26, `Video.cpp` 27/27), so
the residual 53.7 % / 44.5 % is comments, declarations and the pure-virtual forwarding the SDL
drivers own. Both ledger records are `partial` → **`ported`** with that reason recorded.

Fourteen flags read, all artifacts: `TileMap.cpp`'s eleven were **overload spans** (three overloads
each for `GetDoor`/`GetContainer`/`GetInfoPoint` cited as one range) and are now spelled out;
`Video.cpp`'s three were the release-only `assert(…) &&` in `BlitSprite`, the **empty**
GREY/SEPIA stubs in `ApplyFlagsForColor`, and an off-by-N `SetEventMgr` cite. Both artifact causes
are now stated at the body, so a later round does not re-dig them.

**Verified clean this round (census + branch granularity — do not re-audit blindly):**
`core/TileMap.cpp` and `core/Video/Video.cpp` in full — every upstream function has a JS body
scoring equal-or-more branches, and the door/container/infopoint overload semantics plus the
blit/clip/flag pipeline were read against their spans.

## 2026-12-06 · r1783 — Scriptable family slice (1.13): MoveTag + the TRIGGERS line

Report: [`audit-scriptable-family-2026-12-06.md`](archive/audits/audit-scriptable-family-2026-12-06.md).
Plan §4 item 1.13 (Container, Door, Highlightable, InfoPoint, Movable, Scriptable): 159 rows,
0 unresolved, flags 35 → 5 (four `OVERLOAD` merges and two faithful compactions), 45 cite
lines corrected.

_`S-2` (fixed r1783) moved to [the archive](found-issues-archive.md#2026-12-09--r2219--the-last-fixed-rows-leave-the-open-ledger-rule-18) by the r2219 sweep. `MV-1` moved to the archive after r2245._

The other 29 flags read: `Container`, `Highlightable` and most of `Door`/`Scriptable`/`Movable`
were **cite hygiene** (bare `File.cpp` mentions the census cannot read, plus exact spans);
`InfoPoint::GetCursor`/`TriggerTrap` are faithful compactions with equal branch counts;
`Door::StatePolygon`, `Movable::SetOrientation` and `Scriptable::AddAction` are merged overloads.

**Verified clean this round (census + branch granularity — do not re-audit blindly):**
the six files' accessor/flag clusters (Container's lock/trap/locked-reset trio, Door's
open/visible/hit-test/unlock set, Highlightable's cursor and trap visibility, InfoPoint's
use-point/portal/trap pair, Movable's `SetMovementState`/`MoveLine`/`TrimStaleLeadingSteps`/
`FindBumpSpot`/`BumpAway`/`WalkTo`/`MoveTo`, Scriptable's trigger trio and timer pair).

## 2026-12-06 · r1780 — GameData slice (1.10): two cite rows, file done

Report: [`audit-gamedata-2026-12-06.md`](archive/audits/audit-gamedata-2026-12-06.md). Plan §4 item 1.10.
Four census flags → 2: `SaveAllStores` and `AddLOS` were **cite-off-by-N** again (the ranges began
on the `EraseStore` tail and on the blank line above the signature), fixed here; `GetEffect` and
`GetSpecialSpell` are documented seam folds (`loadEffect`, `getSpecialSpells`) whose branch counts
are now explained at the body. The plan's named items all exist (`LoadCreature` 37→39 LOC,
`GetMonkBonus` 25→28, `ReadSpellProtTable`/`GetSpellProt` and `GetItemUse`). Rows:
[`found-issues-archive.md`](found-issues-archive.md#2026-12-06--r1780--gamedata-slice-110-two-cite-rows-fixed-two-folds-documented).

**Verified clean this round (census + branch granularity — do not re-audit blindly):**
`core/GameData.cpp` — 51 rows, 0 unresolved, 61.3 %; the store save/load pair, the `splspec`
latch, `LoadCreature`'s full path (`.chr` vs `GetCreature`, `creVersion`, stance, orientation,
`AddNPC` vs `JoinParty(JP_JOIN | JP_INITPOS)`) read against their spans.

## 2026-12-06 · r1779 — Inventory slice (1.9): 13 cite rows + D-5, file done

Report: [`audit-inventory-2026-12-06.md`](archive/audits/audit-inventory-2026-12-06.md). Plan §4 item 1.9.
16 census flags → 4, all recorded artifacts (`Init` and `HasItemInSlot` are faithful
compactions, `GetWeaponSlot` is the r1769 overload pair, `GetEquipExclusion` now states its
`FreeItem` deviation at the body). Twelve rows were cite hygiene — two ranges started on the
blank line above the signature (`InvalidSlot` 45→46, `RemoveSlotEffects` 203→206) and ten
accessors had no cite at all — and **D-5** was a masking defect that hid every `${ … }`
expression from the census. All fourteen rows are in
[`found-issues-archive.md`](found-issues-archive.md#2026-12-06--r1779--inventory-slice-19-thirteen-cite-rows--d-5-14-rows-all-closed).

**Verified clean this round (census + branch granularity — do not re-audit blindly):**
`core/Inventory.cpp` — 91 rows, 0 unresolved, 4 artifact flags; `WhyCantEquip` (two-handed /
shield exclusion, IWD2 parity-bit offhand), the three cursed-item sites (`:1081`, `:1767`,
`:1807`), the `SLOT_EFFECT_*` pair and the magic-weapon slot priority were read against their
spans.

## 2026-12-06 · r1778 — Projectile slice (1.8): six rows closed, file verified clean

Report: [`audit-projectile-2026-12-06.md`](archive/audits/audit-projectile-2026-12-06.md). Plan §4 item 1.8.
The eight census flags on `Projectile.cpp` all read: two are documented overload merges
(`SetTarget`'s point/actor pair and `LineTarget`'s iterator form are one JS body each), one was
the census's own constructor mis-pairing (**D-1**, fixed in this round — the JS index dropped
every sibling class), and five were cite-off-by-N (the doc range began one or two lines above
the signature). All six rows are in
[`found-issues-archive.md`](found-issues-archive.md#2026-12-06--r1778--projectile-slice-18-five-cite-off-by-n-rows-5-rows-all-closed)
and the D-1 row moves with them. The tool fix re-paired nine constructors across the ledger and
moved six depths upward (report §1).

**Verified clean this round (census + branch granularity — do not re-audit blindly):**
`core/Projectile.cpp` — 71 upstream functions, 0 unresolved, 2 flags (both overload merges);
`SpawnChild`, `SecondaryTarget`, `SetFrames`, `UpdateChildren`, `GetShadowPos`, `StaticTint`,
the constructor, `Draw`/`drawView`, `Payload` and `GetNextExplosionState` were read line-for-line
against their spans, and the largest rows sit at 85–115 % of upstream LOC with at least upstream's
branch count.

## 2026-12-06 · r1770 — Actor flag slice (1 row, closed)

Report: [`audit-actor-flags-2026-12-06.md`](archive/audits/audit-actor-flags-2026-12-06.md). Ten census flags on
`Actor.cpp` read and closed: nine were explained (PST branches present, the ctor's GameType guard is
boot wiring, `InitActorTables`' feature reads live where they are consumed, two upstream TODOs, one
split function) and one was a real gap — the pathfinder debug traces — now ported and pinned. The row
is in [`found-issues-archive.md`](found-issues-archive.md#2026-12-06--r1770--actor-flag-slice--the-pathfinder-traces-1-row).

## 2026-12-06 · r1769 — Inventory equip/slot slice (3 rows, all closed)

Report: [`audit-inventory-equip-2026-12-06.md`](archive/audits/audit-inventory-equip-2026-12-06.md). Three rows: one
recorded port addition (the upstream-declared, never-defined `Inventory::GetRangedSlot`), one
cite-hygiene fix, and one **disproven** engine finding (the census's `STUB` on `getWeaponSlot` was an
overload pairing artifact; the tool now reports `OVERLOAD`). All three are in
[`found-issues-archive.md`](found-issues-archive.md#2026-12-06--r1769--inventory-equipslot-slice-3-rows-all-closed).
The slot cluster's laws themselves were verified clean — see the report's §1 table.

## 2026-12-06 · parity wave 16 — six-auditor 1:1 re-verification (48 rows, all closed)

Report: [`audit-parity-wave16-2026-12-06.md`](archive/audits/audit-parity-wave16-2026-12-06.md). Three rows closed in r1764
(archived as `LB-01`/`LB-02`); the other 45 closed in r1766 and moved verbatim, with their status, to
[`found-issues-archive.md`](found-issues-archive.md).

## 2026-12-06 · r1762 — live report: runs of letters missing from the web host's text

Two rows (AT-01, AT-02) found by reproducing an owner screenshot in Chromium and bisecting the
glyph-atlas upload path; **both fixed in r1762** and moved to
[`found-issues-archive.md`](found-issues-archive.md#2026-12-06--r1762--live-report-runs-of-letters-missing-from-the-web-hosts-text).
Font _selection_ on the web (TTF for `FLAGS=0` rows, BAM elsewhere) was checked against
`ResourceManager.cpp:194–213` and is upstream's own order — recorded there as verified-clean.

## 2026-12-06 · code review wave 15 — 39 rows (verification-only)

Report: [`audit-code-review-wave15-2026-12-06.md`](archive/audits/audit-code-review-wave15-2026-12-06.md) with six
per-slice reports in [`audit-code-review-wave15-2026-12-06/`](audit-code-review-wave15-2026-12-06).
**All 39 rows closed** — r1759b (W15-04, W15-39), r1760 (W15-01–03, W15-38), r1761 (W15-05, W15-06)
and r1763 (the other 31: 30 fixed, W15-17 closed as a PST:EE known issue in
[`known-issues.md`](known-issues.md)). Every row is in
[`found-issues-archive.md`](found-issues-archive.md) with its pin.

## 2026-12-05 · parity wave 14 — six-auditor 1:1 re-verification (61 rows, verification-only)

Report: [`audit-parity-wave14-2026-12-05.md`](archive/audits/audit-parity-wave14-2026-12-05.md) with six per-slice
reports in [`audit-parity-wave14-2026-12-05/`](audit-parity-wave14-2026-12-05). Six parallel
auditors on disjoint scopes, scoped against wave 13's own blind spots (Actor deep read, spine,
map/persistence, effects/rules, GUI/render, script layer + GUIScripts), oracle
`_blobs_/gemrb-master/gemrb/` @ `cf82209`. Batches landed: **B1 (dead DI wiring) and B2 (the Python surface) in r1749, B3 (the two
gameplay P2s) in r1750, B4 (the rule-21/12 debt) in r1751, B5 (the ARE writer) in r1752 and the V9.1/PST half in r1753, B6 (the stale-cite/deviation drain) in r1754 and the font/GameControl/GUI half in r1755**; **no rows remain open** — the wave-14 ledger is drained, batch order in the report's §10.

Headline: **61 findings — 0 P0 · 0 P1 · 9 P2 · 52 P3**; **61 closed** (batches B1+B2 in r1749, B3 in r1750, B4 in r1751, B5 in r1752–r1753, B6 in r1754–r1755, B8 in r1756–r1757, the closure pin pass in r1758); 59 fixed, 2 disproven; kinds `BUG` 20 · `STALE` 18 · `TEST-GAP` 6
· `DEVIATION-UNDOCUMENTED` 6 · `MISSING-FEATURE` 5 · `SILENT-FAILURE` 3 · `LOOP-OOM` 3 · `GAP` 1 ·
`HOST-LEAK` 1. The machinery is complete (132/132 `core/*.cpp` homed, 46/47 plugin dirs, 98.2 %
method names outside the link tables, 426/629/139/14 script names exact, 375/113/25 opcodes bound);
the dominant class this wave is **wiring** — a correct law handed to a provider that does not exist.
Wave-13 fix audit: **91 rows re-checked, 84 correct, 5 present-but-wrong/overstated, 9 pins too
weak**. Gate: `npm test` 5991 passed / 0 failed / 211 skipped, 17 309 cites clean, purity 0/0.

| #   | Sev | Port | What (oracle) | Status |
| --- | --- | ---- | ------------- | ------ |

**Verified clean this pass (do not re-audit blindly):** `Actor`'s whole stat/get/set/clamp family,
`NewStat`/`NewBase`, `Damage`, `ModifyDamage`/`HandleDamageTypeMods`, `GetDefense`, `GetToHit`,
`GetSavingThrow`, `LuckyRoll`, `InitRound`, `BAB2APR`, `AddExperience`, `Die`, `GetHit`,
`UpdateActorState`, the 256-entry `maximum_values` table and all 51 live `post_change_functions`
(S1); the `Main`→`GSUpdate`→`GlobalTimer`→`Game::UpdateScripts` loop, `Timer`, `GFFlags`, `RNG`,
`Cache`/`LRUCache`, `NullSound`, `addGameOverrides`, `ResourceManager` (S2); the whole pathfinder
stack + `Map::Update*` order + the ARE V1.0 writer + WED/TIS/WMP/GAM readers (S3); 375/113/25
opcode registrations with no ignored argument over 462 pairs, 35 handler bodies, `Projectile`'s
travel/explosion machine, `StorePricing`/`StoreSession`, `Inventory.addSlotItem` (S4);
`GameControl`'s input law, `CharAnimations`' animation/z-order/paperdoll laws, `Font`'s atlas and
render, `WindowManager`'s draw order, `Orientation`/`Geometry`/`KeyMap` (S5); 426/629/139/14 script
names with zero missing and zero flag mismatches, `Dialog`/`Journal`/`DisplayMessage`,
`GUISTORE`'s store-button table and price chain (S6).

## 2026-12-05 · r1710 — live-log triage (AR0602): verified-clean lines

Three console lines from a live AR0602 session. The `TryUnlock` ERROR was a real defect and its
two related fixes are rows R1–R3 in the [archive](found-issues-archive.md). The other two lines
are **not** defects and are recorded here so a later round does not re-dig them:

- `warning [resource:ResourceManager] Couldn't find 'ERROR02'... Tried ERROR02.wav` — data-true.
  `dialog.tlk` strref 16485 ("This door is locked.") carries sound `ERROR02`; BG2:EE ships audio
  for only `ERROR01` and `ERROR10` (`strings chitin.key | grep ^ERROR`, 2026-12-05).
  `TLKImporter.cpp:401–415` plays an entry's sound when the caller asks for `SOUND`, so upstream's
  `ResourceManager` logs the same line and plays nothing. Details in
  [`known-issues.md`](known-issues.md).
- `message [script:GameScript] nidspecial9() Sender: None` (now `Action: 78 nidspecial9()` /
  `Sender: None`) — data-true trace: `action.ids` row 78 is literally lower-case `nidspecial9()`
  in BG2:EE, `NIDSpecial9` is the ported `ToggleDoor` override (`Actions.cpp`), and "None" is the
  sender's CRE script name. The trace fires because `DebugMode.ACTIONS` is on (host debug mode).

## 2026-12-05 · parity wave 13 — six-auditor 1:1 verification sweep (97 rows, verification-only)

Report: [`audit-parity-2026-12-05.md`](archive/audits/audit-parity-2026-12-05.md) with six per-slice reports in
[`audit-parity-2026-12-05/`](audit-parity-2026-12-05). Six parallel auditors on disjoint
directory scopes (spine/platform, game/map/persistence, scriptable entities, effects/rules/items,
GUI/render, script layer + GUIScripts), oracle `_blobs_/gemrb-master/gemrb/` @ `cf82209`.
**No fix landed in the audit wave** — the rows were written `open`; batch order is in the report's
§8. **All 97 are now fixed and archived** (the P0 and the three P1s first, then the P2/P3 batches
through r1746); each row sits verbatim in
[`found-issues-archive.md`](found-issues-archive.md) with its fix, pinning test and commit. Nothing
of this wave stays open here.
Gate at the time of audit: `npm test` 5828 passed / 0 failed / 211 skipped, cites clean,
purity clean.

Headline: the machinery is essentially complete (132/132 `core/*.cpp` have a JS home, 98.0 %
method-name coverage outside the three link-table files, 629/426/139/14 script names exact); the
largest defect family is truthfulness (`STALE` 32 + `DEVIATION-UNDOCUMENTED` 14 = 47 % of rows).
One P0: S3-01.

| #   | Sev | Port | What (oracle) | Status |
| --- | --- | ---- | ------------- | ------ |

**Verified clean this pass (do not re-audit blindly):** `Interface` construction/source ordering and
the whole stream/string/KEY/BIF surface (S1); `Game::UpdateScripts`/`AdvanceTime`/`DelMap`,
`Map::UpdateScripts`, travel/entrance, the spawn + rest-interrupt law, and the GAM/SAV/WMP/WED/TIS/
PVRZ/ARE byte layouts (S2); `Scriptable.h`'s `SF/TRAP/IF/CT/SCR` blocks bit-for-bit, `Movable`,
`Door`, `Container`, `InfoPoint`, `Highlightable`, `CombatInfo`, `PCStatStruct`, `DialogHandler`,
`Journal`, `DLGImporter`, and `Actor`'s stat/damage core (S3); 513/513 opcode names + flags,
247/247 `opcode_params`, 301/301 vendored unhardcoded + 16/16 override files byte-identical (S4);
`WindowManager`/`EventMgr`/`View`/`Window`/`Font` metrics/`CHUImporter`/`BAMImporter` (S5); the
629-action / 426-trigger / 139-selector / 14-IDS name tables with zero missing names and zero flag
mismatches, plus `GSUtils`, `Matching`, `Targets`, `ParseBCS`, `ParseText`, `ScriptEngine` (S6).

## 2026-12-04 · r1708 — whole-engine validation pass (wave 12)

Report: [`audit-engine-validation-2026-12-04.md`](archive/audits/audit-engine-validation-2026-12-04.md).
Never-audited files read function-by-function (Targets, DialogLinks, BucketPriorityQueue,
opcode_params, ScriptEngine, GUICG2/4/22, SDLAudio; Matching re-read) plus whole-engine
censuses (stub seams vs `boot.js`, silent `catch`, unbounded loops, RNG/clock bypass,
purity, stale cites, method names). Rows 91–95 are
archived with their pins (`r1708-validation-pins.test.js`, `hud-entergame.test.js`), and
open rows 7, 8, 12 and 13 of the 2026-12-02 CHU audit were closed alongside. Owner decision D-1 (the StringSize
kerning deviation) was resolved toward 1:1 in the second pass.

Second pass (same round): rows 11 and 96 are closed, D-1 is resolved toward 1:1 (the kerning
deviation retired), and rows 97–106 record the new findings, all fixed and archived. Row 15
is narrowed (the 640×480 window is the authored loading screen).

Verified clean this pass (do not re-audit blindly): `GameScript/Targets.js`,
`GameScript/Matching.js`, `GameScript/DialogLinks.js`, `BucketPriorityQueue.js`,
`includes/opcode_params.js` (174/174 constants by script), the `ScriptEngine.js` registry,
`GUICG2.js`, `GUICG22.js`, `GUICG4.js` (BG2 path), `plugins/SDLAudio/SDLAudio.js`; the
15 stub keys `boot.js` never names are wired elsewhere, redundant, or PST/IWD-only.

## 2026-12-03 · r1707 — behavioural-gap sweep: Inventory / GameData+Game / Map+Scriptable

Three read-only slices compared the oracle function-by-function (every branch, constant and DI
seam) for the three largest "partial" subsystems. The method census had already proved the
manifest percentages stale (1073/1073 upstream method names present), so the findings are all
behavioural depth — twelve of them seams that silently answered nothing. Report:
[`audit-gaps-2026-12-03.md`](archive/audits/audit-gaps-2026-12-03.md); all 18 rows are archived with their fix
status and pins at
[`found-issues-archive.md`](found-issues-archive.md#2026-12-03--r1707--behavioural-gap-sweep-inventory-gamedatagame-mapscriptablemovable).

**Nothing from this sweep is open**: 15 fixed with pins in
`r1707-gap-audit-pins.test.js`, one deviation re-affirmed and documented (MAP-3, the dead-script
slot), one recorded deviation made unconditional (MAP-4 / W-4), and one doc-vs-constant
truthfulness fix (GD-5).

## 2026-12-02 · CHU window audit (all 476 BG2:EE window records: logic, parity, look)

Full report: [`audit-chu-windows-look-2026-12-02.md`](archive/audits/audit-chu-windows-look-2026-12-02.md).
Method: every authored CHU window record of the ship install rendered through the
port's own import+draw path and swept with input (`npm run chu:gallery` /
`npm run chu:interact`, see [`chu-window-audit-harness.md`](chu-window-audit-harness.md)).
Baseline: 476/476 records, 4 449/4 449 controls, 0 exceptions.
Round 1700 fixed rows 1–6 and 10. The scripted follow-up also fixed the
records dialogs, missing map resources, the overlapping journal captions and
wrong-pack store dialogs. See the [decision and test references](archive/decisions-2026-11-30-to-12-03.md#2026-12-02--stock-chu-windows-use-campaign-data-and-real-input).

**Re-verification (same day, after the live pass).** Rows 1–6 and 10 are re-checked
against the code and archived; row 2 gained a pin (`gui-store-rent.test.js`) and row
10's last invented literal — the loot button's "Quick loot" tooltip, which upstream
never sets (`ActionsWindow.py:1322–1325`) — is deleted and pinned by
`gui-hud.test.js`. Row 13's symptom is **disproven**: `tools/chu-live.mjs` built its
caster with `classId 5`, a BARD on BG2:EE (`CLASS.IDS`: 1 MAGE, 2 FIGHTER, 3 CLERIC,
…), and the shipped `clsskill.2da` gives a bard no priest book (`DRUIDSPELL` and
`CLERICSPELL` are both `*`), so the priest window was legitimately `Disabled`; with
`classId 3` the level tabs work. The fixture is fixed (the priest panel now reports 7
changed clicks, not 0) and the trap itself is pinned by `chu-classskill-gate.test.js`.
Row 14 is disproven as parity. Rows 7, 8, 11, 12, 13 and 15 were closed by the 2026-12-04 validation pass and moved to the archive under its r1708 heading.

| #   | Sev | Port | Oracle | Finding | Status |
| --- | --- | ---- | ------ | ------- | ------ |

| 14 | P3 | `GUIScripts/GUIPR.js` memorised-slot block | `GUIPR.py:52–68` | **Disproven (parity).** The twelve memorised slots move to `y = 644` on BG2:EE and the `Memorized` label keeps its authored mid-page position in `GUIPR.CHU`; upstream relocates only the buttons and never touches the label, so GemRB draws the same stray label on this data. Data authoring, not a port divergence. | disproven |
Verified clean, or data facts rather than bugs (do not re-audit blindly):

- **Composition and control draw are 1:1** — op-traced `DrawWindows` order (game
  window → back-to-front list with the occlusion cull → HUD push → modal
  shadow/frame → cursor → tooltip), frame-edge margins, 4 241/4 241 controls at
  their authored rects in authored z-order, button state→frame and the `(2,2)`
  pushOffset, TextArea/ScrollView reveal and exact content clipping, and
  1 181/1 181 text controls resolving their authored `fonts.2da` row.
- **`ScrollView: Unable to add scrollbars: missing default scrollbar template`**
  fires once per record for `WindowManager`'s borderless game window
  (`WindowManager.js:107` / `WindowManager.cpp:57–59`) — benign; all 350 authored
  TextAreas have a live vscroll.
- **`STON08*`/`STON10*` frame art does not exist in BG2:EE** (only the `STONE*`
  item-icon BAMs), so the ornate frame never draws in GemRB either; `WindowManager`'s
  rule-12 warning is the correct behaviour, not a bug.
- **55 records name an absent backdrop MOS and ~120 controls an absent BAM**
  (verified against `chitin.key`; the EE-era art resolves fine), and 6 TLK strrefs
  (1212–1217) are absent from the shipped `dialog.tlk` — missing game data.
- **Packs/records no script opens, in GemRB either**: `GUIBASE`, `GUICONN`,
  `GUIDLC`, `GUIHELP`, `WORLD`, `GUIPARTY`, `GUIW16`, `GUIW20`, `GUIMP` (BG1-only),
  `GUIMAP` 0/1/3/4, `GUISTORE` 0/1/15, `GUISAVE:3`, `GUIW10/12/13` win 32/33/34,
  `GUIMOVIE:2` (absent in BG2:EE — upstream's Options "Movies" button targets it
  too).
- **CHU-01 (previous audit: pregame options had no `getOption`/`setOption`/
  `saveConfig`) does not reproduce on HEAD** — `boot.js:5002–5004` supplies all
  three with a real fallback, pinned by `gui-options.test.js:484`. Not re-verified
  through live pregame clicks.

## 2026-12-02 · Post-r1698 owner report: spell and fight sounds silent

Owner report: after the SDL_mixer switch, music and character voice lines play but
spell effects and combat sounds are missing. Investigated and fixed in r1699 — the
sound data was never the problem (a census of the install's 17 877 `.wav` resources
found Ogg 1ch/22050, RIFF PCM and ACM, all decodable; only 11 files are genuinely
silent). The engine's screen size was read from the host's partial config as 0×0,
which zeroed `ConfigPresetByChannel`'s mute distance and made every SPATIAL sound
fully attenuated, while streamed music and the non-spatial dialog/GUI presets played.
Row A14 is in [the archive](found-issues-archive.md); the law is pinned by
`r1699-audio-spatial-screen-size.test.js`.

Opened from the same pass, not fixed: the GameControl's region is built from the same
config pair (`Interface.cpp:705`, `boot.js` `startGameControl(..., config.Width ?? 0,
config.Height ?? 0)`), so a boot without `Width`/`Height` still gets a 0×0 frame. Input
does not depend on it today (the host calls `onMouseDown`/`onMouseUp` directly, bypassing
`View::hitTest`), so enlarging it to the screen is an input-path change that needs its own
audit, not a silent edit alongside an audio fix.

## 2026-12-02 · Platform shim audit (audio, filesystem, time)

The [platform shim audit](archive/audits/audit-platform-shims-2026-12-02.md) found 16 issues (A1–A10, F1–F6), all fixed in r1698. The rows are in the archive. Open from the same pass: none. Verified clean: the time seams (one clock), the node filesystem adapter, VFS path resolution, `FileStream.seek` bounds, and the save-overlay write seams.

## 2026-12-02 · SDL proxy audit

The [SDL proxy audit](archive/audits/audit-sdl-proxy-2026-12-02.md) found 14 issues over two rounds (S1–S14), all fixed the same day. The rows are in the archive. Verified clean: event queue, wheel accumulation, render state rules, window grab, and window events.

## 2026-12-02 · CHU verification

All 35 installed BG2:EE packs parsed under the stricter record validation. The [CHU audit](archive/audits/audit-chu-bg2ee-2026-12-02.md) contains the detailed census and fix status. Closed findings moved to the archive.

## r1694 (2026-12-03, wave-11 six-verifier sweep — 7 P0 rows: 6 real + 1 disproven, 25 P1/MED fixed, ~24 P2 open)

Six verifier subagents (world, scriptable, effects, uicore, guisc, services) audited
their slices read-only against the oracle; the consolidated record is
[`audit-wave11-report.md`](archive/audits/audit-wave11-report.md) (raw per-slice reports in `grb-tmp/`,
gitignored). The six real P0 rows and 25 P1/P2 rows were fixed in this round and are
listed with their pinning tests in that report; the P2 rows that stay open are listed
there too (item `P2 / still open`).

**Disproven:** the truthfulness sweep's `Game.js:291` `getPC(onlyAlive)` row — upstream's
`--slot` sits outside the `IsAlive` test (`Game.cpp:229–236`), so the slot IS the array
index and the port already matched; the sweep misread it. Pinned by
`r1694-truthfulness-highs.test.js` so it is not "fixed" into a divergence later.

**Pins:** `packages/engine/test/r1694-truthfulness-highs.test.js` (10 tests: the six P0
laws + the disproven `getPC` row). Four existing pins encoded the _old_ (wrong) law and
were re-derived: `gamecontrol-core-seams.test.js` (string → `ControllerButton`),
`r1604-actor-scriptcheck-feedback.test.js` (`{type: 0}` → `{Type: ST_ACTOR}`),
`r1618-game-logic-fixes.test.js` (the defender spoke `WeaponIneffective`; upstream the
attacker), `interface-scroll-cursor.test.js` and `gui-windowmanager.test.js`
(`uint8_t` wrap → cycle 7; a window without `AlphaChannel` is opaque).

## r1648 (2026-12-02, wave-10 full-project audit — 7 HIGH · 60 MED · 166 LOW · 16 INFO, all `open`)

First audit with **100 % file coverage as a deliverable** (527 source files / 188,737 lines,
every file carrying a coverage row) and the first to separate _what is wrong_ from _what was
read_. Full detail, per-area coverage tables, LOW/INFO rows and the disproven record live in
[`audit-wave10-report.md`](archive/audits/audit-wave10-report.md); raw verifier reports in `grb-tmp/`
(gitignored). Nothing was fixed in this wave (rule 20: the record first).

### HIGH (7) — all `fixed r1649` (see [`found-issues-archive.md`](found-issues-archive.md))

Every HIGH of this wave was closed in r1649 with a pinning test in
`packages/engine/test/r1648-wave10-highs.test.js` (13). The rows themselves moved
verbatim to the archive with their fix status.

### MED (60) — 60 fixed/disproven (r1649–r1685), none open

All sixty are fixed and moved to the archive: the r1649 seam batch, the r1650 uicore/services/world
batch, the r1651 effects/scriptable batch, r1652's guisc + gamescript batch, r1653's inventory batch, r1654's spell-row/level-up batch, r1655's clock/selection batch, r1656's shared-script seam/flags batch r1657's script-queue/map-notes batch r1658's save-and-quit batch r1659's options Load/Save/Quit batch r1660's per-game options branches r1661's save-window layout table r1662's dialogf.tlk seam r1663's difficulty-level svc seam and r1664's GemRB override mount (itemtype) r1665's from-ingame load path r1666's store container (bag) law r1667's reused FindPath search state and r1668's scheduler snapshot rules (one traversability builder), and r1685's `grb area` terrain chain (W10-WORLD-5).

LOW (166) and INFO (16) rows are listed per area in the wave-10 report
(§ "The 166 LOW findings, by area"); each row carries its fix status inline. **Counted r1693 (the
numbers now agree with the rows):** 130 fixed/disproven, **36 open** — `w10-guisc` 33, `w10-effects`
2 (`OPC-15` the `fx_*` handler names, `OPC-16` the optional-seam calls), and `w10-plugins` 1
(`PLG-3`, the ACM whole-sample `Int16Array`); the r1690 header claiming plugins was closed was
wrong and is corrected. `w10-world`, `w10-scriptable`, `w10-gamescript`, `w10-uicore`, `w10-items`
and `w10-services` read 0 open. INFO (16) untouched. Cross-cutting themes and the proposed fix
order are in the report's last two sections.

## r1632 (2026-12-01, wave-9 HIGH/MED sweep + ledger & hygiene rows) — pins in `packages/engine/test/r1632-wave9-highs.test.js` (10) and `r1632-untested-sources.test.js` (6)

Everything below was fixed or disproven in this round; the wave-9 section keeps the
rows with their updated status.

- **w9-GUISC-28 (HIGH) fixed r1632** — `resolveGUIScriptFunction` now falls back to a
  per-module case-insensitive export index (WeakMap, so nothing is retained past the
  module's own lifetime), so `MenuWindow.AIPress` → `aiPress` and
  `GUICommon.GetGUISpellButtonCount` → `getGUISpellButtonCount` resolve; exact and
  lowerFirst still win, an ambiguous case-pair resolves to nothing.
- **w9-UI-2 (HIGH) fixed r1632** — `runKeymapFunction`'s hard-coded 5-row list is gone:
  after the engine-owned rows (save/load boundary, `CommonWindow`, `MessageWindow`)
  and the interim host projection, every row goes through the script registry
  (`KeyMap.cpp:125–126`), a throwing handler is logged and the key still counts as
  consumed (RunPyFunction prints and continues), and `runGUIScript` now hands the
  full `GemRB` facade (`guiScriptSvc()`), not the narrower dialog slice — that is why
  `GUICommonWindows.ToggleAlwaysRun` (a previously dead keymap row) now actually
  flips `GameControl.AlwaysRun`.
- **w9-UI-1 / w9-GUISC-5 residual (HIGH) disproven for the BG2:EE target** — the last
  two unresolved `runGUI` pairs are upstream no-ops: `Maze.CreateMaze` exists only in
  `GUIScripts/pst/Maze.py` (BG2/EE have no `Maze` module, so upstream's
  `PyImport_ImportModule("Maze")` also fails), and `GUICommonWindows.OpenIdentifyWindow`
  is upstream's own `// FIXME: Implement this.` with no Python definition
  (Interface.cpp:768–772). Both keep the logged refusal.
- **w9-GUISC-2 (HIGH→MED) fixed r1632** — `GUIScripts/StartOpt.js`, `QuitGame.js` and
  `DemoEnd.js` ported from `GUIScripts/bg2/*.py` and registered; a probe confirms every
  `SetNextScript` target in the tree (34) now resolves. Main-menu Options reaches the
  GUIOPT 13 page (which needs the authored GUIOPT.CHU tree, see `known-issues.md`), and
  the credits/finale path can quit again. `Autodetect.py` is **not** ported on purpose:
  it is a config-time game-type detector (`GemRB.AddGameTypeHint` over the GamePath
  listing), which the host injects in this port; recorded in `decisions.md`.
- **w9-SCRIPTABLE-1 (HIGH) fixed r1632** — `Actor.svc().isInvisibleTo` defaulted to
  `() => false`; it is now the actor's own `isInvisibleTo(checker, flags)`
  (Actor.cpp:11482–11512), so `validTarget(GA_NO_HIDDEN)`, `getDefense`'s
  attacker-invisible DEX strip and self-invisible +4 AC, and
  `Matching::DoObjectChecks` all see invisibility/sanctuary/stealth. A non-actor
  Scriptable (no such method) reads as "not invisible", upstream's own answer.
- **w9-EFFECTS-1 (HIGH) fixed r1632** — `Spell.addCastingGlow` calls the seam with
  upstream's signature `PlayDirectional(Resource, SFXChannel::Casting, Pos,
Orientation)` (Spell.cpp:126–127) and boot installs it over `AudioPlayback`, so the
  cast sound plays and `caster.castingSound` is set.
- **w9-GAMESCRIPT-1 (HIGH) fixed r1632** — boot supplies `services.journalOptions`
  (`HasFeedback(FT_MISC)`, `core->GetString`, `DisplayMessage::GetStringReference`,
  `strings->GetStringBlock(...).Sound`) and `Journal.#notify` builds GemRB's own HTML
  markup ("\n[color=bcefbc]…[/color][p][color=ffd4a9]…[/color][/p]"), routes it through
  `DisplayMarkupString` (or `SetDisplayText` under ONSCREEN_TEXT) and plays the base
  string's sound (Game.cpp:1068–1098). The old `{type:"message", header, detail}`
  shape was a presentation stand-in and is gone.
- **w9-UI-4 (HIGH→MED) fixed for the store half r1632** — `runtime.setEventFlag` no
  longer diverts `EF_OPENSTORE` to the host subscription before setting the flag: the
  flag path is canonical and `HandleEvents` runs `GUISTORE.OpenStoreWindow`; the host's
  barter pane now observes that dispatch (`storeEvents.onOpen` fired from the runGUI
  seam). The `SelectionChanged`/`UpdateActionsWindow` `guiHooks` projections remain
  documented interim (they need the CHU windows the ported functions act on).
- **w9-SCRIPTABLE-8 (MED) fixed r1632** — `Highlightable.tryPickLock`/`tryDisarm` handed
  the **defsound macro names** (`DS_PICKLOCK`/`DS_PICKFAIL`/`DS_DISARMED`) to the
  resref-shaped `playSound` seam, so lock-pick, lock-pick-failure and disarm were
  silent plus a misleading missing-resource WARNING (Highlightable.cpp:198,202,306 are
  `PlayDefaultSound(id, SFXChannel::Hits)`). They now go through the shared `playDefSound`
  limb (ids 11/12/13 from `includes/defsounds.js`) and the pins assert the numeric id
  and the Hits channel.
- **w9-GAMESCRIPT-2 (MED, rule 21) fixed r1632** — `AddStoreItem`'s
  `while (int0Parameter--)` (Actions.cpp:7832) never terminates on a negative count and
  grew `store.items` until the process died; the port keeps the positive law and
  refuses a negative/non-integer count with a rule-12 ERROR (marked port addition —
  upstream has no bound here).
- **w9-SCRIPTABLE-5 (MED) fixed r1632** — `svc().realTime`/`svc().ticks` were frozen
  at 0, so the "fresh out of chargen" guard (Actor.cpp:2837–2840) was permanently true
  and a PC's HP re-gained its CON bonus on every delayed-HP refresh, while the
  immobile step reset (:2886) always read tick 0. Both now read `Game::RealTime` and
  `Game::Ticks` (Game derives from Scriptable, Scriptable.h:278) and are re-read per
  `svc()` call like `gameTime`.
- **MG-4 (MED) fixed r1632** — the missing-paperdoll WARNING now has a single owning
  site: `getPaperdollImages` logs `Log(WARNING,"GetPaperdollImage","BAM/PLT not found
for ref: {}", resref)` (CharAnimations.cpp:2991–2993) and `Button_SetPLT` no longer
  duplicates it.
- **L-7 (LOW) fixed r1632** — `scratch-textarea.js` removed from the repo root.
- **L-4 (MED) fixed for the engine + host r1632** — `GameData.statsSymbol`'s bare
  `catch` now names the failure once, boot's three `prefetchString(...).catch(()=>{})`
  log their rejection, `MainLogger.safeStringify` documents why it must stay silent
  (recursive logger), and `apps/game/main.js` + the web fs adapters log their swallowed
  rejections (localStorage probes, debug drawer state, shader choice, saved-folder
  reopen, cache directory unavailable, unreadable cache entry, HTTP directory listing
  failure, range-request fallback). Remaining platform catch blocks are lookup-miss
  paths whose `null` return IS the contract (a miss is not a failure) — recorded as
  accepted in `known-issues.md`.
- **L-5 (MED) fixed for the gameplay-relevant sources r1632** — new pins for
  `core/ServiceCache.js`, `core/Video/RgbaCanvas.js`, `core/VarFile.js`,
  `core/Audio/PlaybackConfig.js`, `GUIScripts/BGCommon.js`, `GUIScripts/ImportGame.js`.
  The rest of the untested list is comment-only placeholder headers
  (`includes/Predicates.js`, `RingBuffer.js`, `PythonConversions.js`, …) or media
  decoders with no ported body — recorded, not silently dropped.
- **L-6 (HIGH, ledger integrity) fixed r1632** — all 35 dangling `packages/core/*`
  targets/tests resolved (a record now points at its own mirror `.js`, or at the plugin
  that absorbed the old decoder; the stale `@grb/core` test paths are dropped with a
  note), 42 notes no longer cite the deleted packages, and the 159 target-less records
  carry the generated mirror target. Re-probe: 492 files, 0 dangling targets, 0
  notes citing `@grb/core`/`@grb/sim`. The "61 done entries at portPercent<100" and
  "101 done entries without a test" sub-claims do **not** reproduce on the current
  split ledger (verified entries: 4 without a test, 0 with portPercent<100) — recorded
  as a stale measurement from an older ledger revision, not a live defect.

## r1647 (2026-12-01, wave-7 residual sweep — the Actor rows finish closing) — pins in `packages/engine/test/r1647-wave7-residuals.test.js` (4)

The wave-7 Actor audit's twenty rows are now all resolved against the current code; this round
closed the three that were still live and re-verified the rest one by one.

- **wave-7 F8 (MEDIUM) fixed earlier, pinned r1647** — `svc()` froze `realTime`/`ticks` at 0, so
  the "fresh out of chargen" guard (`s.realTime < 1000`, Actor.cpp:2837–2840) stayed true forever
  and every delayed-HP refresh re-added the CON bonus. The cached layer now re-reads
  `game.realTime` / `game.Ticks` on each call (`Actor.js:2931–2932`, refreshed at `:2970–2971`) and
  injected services still win; pin asserts the second call sees the mutated game.
- **wave-7 F9 (LOW) fixed r1647** — the plot-critical `GUIWORLD:DeathWindowPlot` call sat right
  after `IF_JUSTDIED`, i.e. _before_ `~IF_IDLE`, gore, `GEN_DEAD`, the die trigger, kill XP,
  reputation and the EXTRACOUNT bookkeeping. Upstream has it at the tail, after EXTRACOUNT and
  immediately before `ImmediateEvent()` (Actor.cpp:5746–5754); the port now matches. Pinned
  structurally (the ordering needs a live actor + area + GUI engine, so the pin reads `die()`'s
  slice and asserts EXTRACOUNT → DeathWindowPlot → ImmediateEvent).
- **wave-7 F17 (INFO) fixed r1647** — the two EE concentration arms used `Math.floor(CON / 2)`
  where upstream's `int(Modified[IE_CON]) / 2` truncates toward zero (Actor.cpp:4172,4178); they
  differ on a drained (negative) CON. Pinned through `checkSpellDisruption` with a seeded RNG draw
  and a threshold built so floor and trunc answer differently.
- **wave-7 F15 / F16 (INFO) — accepted, not defects for BG2:EE** — `setMap` skipping
  `ApplyFeats`/`ApplyExtraSettings` (IWD2) and `modifyDamage` skipping the PST `spwi102` soak are
  both documented in place and belong to their future targets (IWD2:EE, PST:EE; AGENTS rule 15),
  not to a BG2:EE behaviour gap.
- **wave-7 F18 (INFO) — resolved by construction** — the hot-path `Actor.svc()` rebuild now goes
  through the memoised service cache (`core/ServiceCache.js`, one layer per instance, rebuilt only
  when the injected `services` object or a value inside it changes), which is exactly what the row
  asked for.

Re-verified clean this round (no code change needed): **F1** (`RefreshEffects` calls the actor's own
`getWisdomAC`/`getDexterityAC`, Actor.js:3665–3666), **F2** (`isInvisibleTo` seam is the real law,
consumed by `getDefense`/`validTarget`/matching), **F3** (Globals latches `third`/`pstflags`/`iwd2fx`
read the actor's own state), **F4** (`PCStats?.enableState`), **F5** (`updateAnimationID` /
`checkPuppet` seams default to the actor's law), **F6** (per-class `getTrapSaveBonus` loop instead
of a service stub), **F7** (`applyEffectCopy` goes through the one-effect queue), **F12**
(`ScriptableType.ST_ACTOR` constant, not `0`). Already fixed in their own rounds: F10/F19 **r1641**,
F11 **r1639**, F13 **r1640**, F14 and F20 **disproven r1640/r1641**. Wave-8 is likewise closed: V1/V3/
V4/V7 **r1629**, V2 **r1632**, V5 **disproven**, V6 **r1641**.

## r1646 (2026-12-01, ledger coverage — provenance is the enforceable row) — pin in `scripts/port-metadata.test.js` (5)

**L-8 (LOW) remeasured and fixed r1646** — the r1642 note claimed 118 engine modules had no
ledger row; remeasuring the way the ledger actually resolves a module (generated metadata block,
or a `splitTargets`/ledger `target`, or a hand-written provenance line) gave **23**, of which 14
named no upstream source in a machine-checkable form. Every engine module now opens with
`// GemRB port: <upstream>`, `// Upstream: <dir>` for the vendored tables, or
`// Port addition: no upstream counterpart — <why>` for the five JS-only seams (`boot.js`,
`ServiceCache.js`, `Resources/{contracts,memory-fs}.js`, `Video/RgbaCanvas.js`), and the new pin
fails on any module that states nothing. Detail in the r1642 section's L-8 row.

## r1645 (2026-12-01, wave-9 guisc — the quick-spell slot law) — pins in `packages/engine/test/r1645-qspell-slots.test.js` (7)

**w9-GUISC-9 (MED) fixed r1645** — `setQSpellBtn` (`ActionsWindow.py:1336–1380`) was reimplemented
from its own reading instead of the ported spellbook law. The closure asked one question — "how
many non-depleted memorized copies?" — for two different upstream questions, and dropped two
branches entirely:

- **"is it memorized" is `Spellbook.HasSpellinfoSpell`** (`Spellbook.py:150–152` =
  `resRef.upper() in GemRB.GetSpelldata(pc)`), the spellinfo membership test, _not_ the usable
  count. A depleted slot (borderless, `Flags 0`) is memorized and keeps `EnableBorder(1, False)`
  while showing count 0; the old code turned the border **on** and took the "never knew it" arm.
- **the usable count is `GetUsableMemorizedSpells`** (`Spellbook.py:32–54`,
  `ActionsWindow.py:282–293`): non-depleted entries only, matched against the _book the stat
  names_ — not against whatever book happened to be loaded.
- **the battlesong branch was missing** (`:1353–1357`): `bookType == 0 and modalState ==
MS_BATTLESONG and poi in [spin151, spin144–spin148]` returns `IE_GUI_BUTTON_SELECTED` — an
  active bard song shows pressed, which is why `1 << IE_IWD2_SPELL_SONG` not fitting the stat is
  harmless. `BATTLESONG_QSPELLS` carries the six refs verbatim.
- **the IWD2 innate remap was missing** (`:1366–1368`): under `GameCheck.IsIWD2()` a
  `bookType == 0` stat (both innate _and_ song are unrepresentable) reads the innate book
  (`IE_IWD2_SPELL_INNATE` = 8) before counting.
- order now matches upstream: `SetSpellIcon` first, then the memorized test, then the battlesong
  return, then border + `SetItemText(0, -1)` + `LOCKED` for the unmemorized arm, then the count
  and `UNPRESSED`/`LOCKED`.

The law lives in an exported `quickSpellButton(gs, btn, pc, tmp, i)` with the closure delegating,
so it is pinned headlessly without a CHU pack. Marked deviation (rule 11 note in the code):
upstream's list-builder drops a memorized entry whose SPL resource does not resolve, so it counts
0; the port counts it, because a missing SPL must not blank a valid quick-spell slot and
`setSpellIcon` already logs the unresolvable spell.

Verified clean while auditing the same function: `UnshiftBookType` (`:1669–1670`), `SetItemText`
(`:1568–1578`), the `PCStats`-less `DISABLED` arm, and the empty-slot `LOCKED` arm.

## r1644 (2026-12-01, wave-9 guisc sweep — the message pane, the clock, and two PST/IWD2-only modules) — pins in `packages/engine/test/r1644-guisc-rows.test.js` (4)

- **w9-GUISC-10 (MED) fixed r1644** — `Game.enterGame` (Game.py:20–24) stopped after
  `SetPartySize`/`SetProtagonistMode` and left `MessageWindow.OnLoad()` to the host, so the
  message pane's construction was the host's alone. `MessageWindow.onLoad` is now the ported
  entry: it binds the pane a host has already mounted (reporting which side owns it) or
  loads `GUIW` window 12 through the facade (`loadWindow` + `getWindowPack`,
  MessageWindow.py:26–29) and binds it, and with neither it logs the miss (rule 12).
  `enterGame` calls it; the CHU-GUI milestone still owns window construction on the live
  host, which is now stated in the code instead of implied.
- **w9-GUISC-8 (MED) disproven / already fixed** — `Clock.UpdateClock` is dispatched from
  the engine (`core/Game.js:902`, § Game.cpp:1444) and its dial refresher lives in
  `GUIScripts/Clock.js` (`makeDialRefresher`), consumed by `MenuWindow`; the host poll the
  audit saw is gone.
- **w9-GUISC-11 (LOW) disproven for the BG2:EE target** — `Game.CheckKarachUpgrade` exists
  only in `GUIScripts/pst/Game.py`; upstream dispatches it from Actions.cpp:3043–3079
  regardless, so on BG2 its own `RunFunction` fails exactly as the port's logged refusal
  does. Nothing to port for this target (it lands with PST:EE).
- **w9-GUISC-16 (LOW, `GUISPL`) disproven for the BG2:EE target** — `GUISPL` is
  `GUIScripts/iwd2/GUISPL.py`, imported by ActionsWindow.py:1198 only under
  `GameCheck.IsIWD2()`; the BG2 branch imports `GUIMG` (which is ported), so the port's
  existing split is upstream's.

## r1643 (2026-12-01, wave-9 guisc residual — the `X` "where am I" key) — pins in `packages/engine/test/r1643-guisc-residuals.test.js` (4)

- **w9-GUISC-14 (MED) fixed r1643** — `GUICommon.LocationPressed` had no port, so the
  `Location` keymap row (`X`, `unhardcoded/shared` keymap) resolved to the dispatcher's
  "not available" warning and printed nothing. Ported (GUICommon.py:73–83): the click
  position + area go into the MsgSys TextArea as upstream's
  `[color=ff0000]Mouse:[/color] …` markup, and with no message area yet the three values are
  logged (upstream's `print`, :81). `GemRB.GetAreaInfo` (GUIScript.cpp:12699–12711) was
  missing from the facade as well — it now returns `CurrentArea` + `GameControl::GameMousePos`
  (GameControl.cpp:1662–1665), and a facade without it names the miss (rule 12).

## r1642 (2026-12-01, ledger truthfulness — the headers and the rows) — pins in `scripts/port-metadata.test.js` (4)

- **wave-7 "port-status truthfulness" (LOW) fixed r1642** — the audit counted "76 files that
  are nothing but the generated header yet claim `Readiness: 100%`". Re-measured: 75 modules
  are header-only, but 68 of them are legitimately `replaced`/`seam` (a `shared_ptr` alias, a
  JS idiom, a host boundary needs no body). The real defects were the **seven** that claimed
  a percentage — `core/ItemMgr.js`, `core/GameScript/{Actions,Objects,Triggers}.js`,
  `plugins/ACMReader/{decoder,unpacker}.js`, `plugins/FXOpcodes/FXOpcodes.js` — whose code
  lives under another name (`core/ResourceMgr.js`, `core/GameScript/ScriptLinks.js`,
  `ACMReader.js`, `FXOpcodes/handlers.js`). `scripts/port-files.mjs` now reads the module's
  actual body: a body-less module prints `Readiness: moved to <module>` (or `no body (…)`
  when the ledger has no home), while `replaced`/`seam` keep their honest label. The stale
  targets that made the report print "—" were repaired at the same time: the ACM
  `decoder.cpp`/`unpacker.cpp` entries pointed at their own empty placeholders, and four
  entries carried prose (`"<file> + <other>.js"`) instead of a path.
- **wave-7 #19 (INFO) fixed r1642** — ten `core/GameScript/**` modules had no ledger row of
  any kind. Three of them (`ActionParams.js`, `ScriptFlags.js`, `ScriptLinks.js`) now ride
  `splitTargets` (with their upstream sources and a purpose), so `npm run port:files` writes
  their headers and the file index links them; the other seven were already split targets
  whose row the audit could not see. Pinned: every `core/GameScript` module is a ledger
  target, a split target or a mirror counterpart.
- **L-8 (LOW, ledger coverage) — remeasured r1646, then fixed r1646.** The r1642 figure of
  "118 engine modules with no ledger row" was a measurement error: it only counted a module as
  ledger-covered when its **JS path** matched a file, so every module whose row is keyed by its
  upstream path (the whole generated-header population) looked unrowed. Measured the way the
  ledger actually works — generated metadata block, or `splitTargets`/ledger `target`, or a
  hand-written provenance line — the real number was **23** modules, and **14** of them named no
  upstream source in a machine-checkable form at all (`boot.js`, `core/CharGen.js`,
  `core/Resources/{base64,game-sources,resource-types}.js`, `core/Streams/ByteWriter.js`,
  `core/Video/AreaView.js`, `data/unhardcoded/bg2.js`, `GUIScripts/{GUILOAD,GUIOPT,GUIOPTControls,
GUIREC,GUIRECCommon,GUISAVE}.js`, plus nine already-carried headers). Fixed: every engine module
  now opens with `// GemRB port: <upstream>`, `// Upstream: <dir>` (vendored tables) or
  `// Port addition: no upstream counterpart — <why>` (the five genuine JS-only seams:
  `boot.js`, `ServiceCache.js`, `Resources/{contracts,memory-fs}.js`, `Video/RgbaCanvas.js`), and
  the new pin `scripts/port-metadata.test.js` › "every engine module states its upstream
  provenance" fails on any module that states nothing. The `GUIScripts/**/*.py` rows themselves
  stay out of the C++-shaped `files` ledger on purpose (`scripts/port-files.mjs` only mirrors
  `.cpp`/`.h`): provenance + the pin is the enforceable form, not a 112-row `.py` fiction.

## r1641 (2026-12-01, wave-7/8 Actor + level-up residuals) — pins in `packages/engine/test/r1641-levelup-hp.test.js` (3) + updated `r1573`/`batch62`/`r1564`

- **wave-8 #15 / w9-ui residual (MED) fixed r1641** — boot hard-coded `maximumHP: true`
  on the host's level-up path (`boot.js` prepareLevelUp/levelUp → `core/CharGen.js
setupHP`) while `GUIScripts/LUCommon.js setupHP` — the chargen/level-up path — reads
  `GetVar("Difficulty Level") >= 3 and not GetVar("Maximum HP")` (LUCommon.py:434–436).
  So the two level-up paths disagreed, and the host's could never roll even with the
  option off (the shared defaults have `Maximum HP = 0`, i.e. rolling allowed).
  `setupHP` now resolves both gates from a `getVar` seam (explicit options still win) and
  boot passes the GUI dictionary; pinned: on → the maximum, off at core difficulty → a
  real (seeded, `< max`) roll, off below core → still the maximum.
- **wave-7 F10 (LOW, rule 12) fixed r1641** — a walk animation that exists but whose first
  part reports no frame count silently produced `MOVEMENTRATE = 9`; upstream reads
  `anim->at(0)->GetFrameCount()` (Actor.cpp:424) and logs "Unable to determine movement
  rate" when it has no animation at all (:427). The port now warns in that case and keeps
  upstream's earlier `:390` fallback instead of writing the invented 9 (pinned in the
  r1573 movement-rate test, which owns the CharAnimations fixture).
- **wave-7 F19 (INFO) fixed r1641** — one method served both `GetArmorSkillPenalty`
  signatures, so a caller wanting the int got an object (or `NaN`). The 1-arg form returns
  the sum (Actor.cpp:11371–11379) and `getArmorSkillPenaltyParts` is the `armor`/`shield`
  ref form (:11382); every call site and the `batch62`/`r1564` pins were updated.
- **wave-7 F20 (MED) disproven** — the partial-rest branch already carries upstream's
  `while (remaining > 0 && level < 16)` recharge loop (Actor.cpp:9330–9340) and walks
  levels 1..15; `RestoreSpellLevel(level, -1)` passes `~0`, which `FindUnchargedSpell`
  treats as "skip every book type" (Spellbook.cpp:815–836), so the loop is a verbatim
  upstream no-op — exactly what the audit thought was missing. Pinned with a termination
  test (15 restore attempts, `ChargeAllItems(hours*10)` once).

## r1640 (2026-12-01, wave-7 animation/header residuals) — pins in `packages/engine/test/r1640-animation-clock.test.js` (3)

- **wave-7 F13 (LOW, one-clock) fixed r1640** (re-confirmed by the wave-9 audit) — every
  `Animation` defaulted its time source to a fresh `() => Date.now()` closure, so an
  animation built without an explicit seam read a second clock instead of
  `core->GetMilliseconds()` (Animation.cpp:64,89). `Animation.js` now owns
  `setAnimationClock`, and `Interface::SetTimerClock` installs the host clock there too, so
  there is one clock for timers and animations; a per-instance `getMilliseconds` still wins
  (pinned), and the `Date.now` fallback is documented as the harness default.
- **wave-7 F14 (LOW) disproven — behaviour pinned instead** — the audit feared two
  degenerate fps cases could hang or blow up: `fps > 1000` gives `delta = 0` and `fps = 0`
  gives `delta = Infinity` (Animation.cpp:84 divides the same way and has no guard either,
  so adding one would be a rule-11 deviation). In JS the arithmetic is well defined:
  `fps > 1000` → `ToInt32(Infinity) === 0` → the index advances by 0 and a valid frame is
  returned; `fps = 0` → the frame never advances (frozen, not looping); a zero-frame
  animation resets to index 0 with `endReached`, and `getSyncedNextFrame` on it does not
  hang. All four terminate; pinned.
- **wave-7 W7-13 (INFO) fixed r1640** — the `AreaAnimation.js` header claimed "The ERROR Log
  calls are presentation (omitted)" while both upstream diagnostics are present and cited
  (`initAnimation`: AreaAnimation.cpp:55 → :114, :61 → :119). The header invited deleting
  rule-12 lines; it now names them as required.
- **boot header (wave-7 residual) fixed r1640** — `boot.js`'s module header still described
  a prefetch cache ("The host await-prefetches resources into a cache; the engine's sync
  loaders peek it"), which upstream does not have and the port no longer does
  (ResourceManager.cpp:166, rule 11); it now describes the on-demand read.

## r1639 (2026-12-01, wave-9 MED services tier + the plugin log row) — pins in `packages/engine/test/r1639-services-rows.test.js` (5)

- **w9-SERVICES-1 (MED, rule 12) fixed r1639** (wave-7 #10) — `ResourceManager.exists`
  merged upstream's two overloads and logged the `TypeID*` arm as `'x.'` with no candidate
  list, so a failed `exists()` probe named neither an extension nor what it had looked for.
  The arms are now separate, as upstream: `'{}.{}' not found...` for an `SClass_ID`
  (ResourceManager.cpp:138–142) and `Couldn't find '{}'... Tried ` + one
  `<resref>.<ext> ` per descriptor via `PrintPossibleFiles` (:112–118, :157–162).
- **w9-SERVICES-2 (MED) fixed r1639** — the "empty directory" guard asked whether the
  `DirectoryIterator` had _a first_ entry; upstream's `if (!++it)` asks for a **second** one,
  because the constructor's `Rewind()` already advanced onto the first
  (ResourceManager.cpp:86–92, VFS.cpp:764–775, :721–749). A one-entry plain directory is
  therefore refused by upstream and was accepted by the port. The in-code comment that
  "listSync has no dot entries" justified the wrong law and is gone.
- **w9-SERVICES-6 (MED) fixed r1639** (wave-6 W6-5) — every `AddGameOverrides` source and
  the `Data` source passed `RM_SILENT`, so upstream's `Invalid path given: …` /
  `Empty directory given: …` warnings could never appear: a game folder the engine had
  skipped was invisible. Upstream passes `flags = 0` for the game folders and `RM_SILENT`
  only for the home/profile arm (`Interface.cpp:221–278`; the `home` arm itself is still
  unported — deviation recorded in `decisions.md` r1639), and no flags at all for the two
  i18n sources. The four lines a stock BG2:EE install now produces are audited in
  [`known-issues.md`](known-issues.md#search-path--folders-a-stock-bg2ee-install-does-not-have)
  and pinned in `ee-real-data.test.js`'s accepted set.
- **wave-7 F-11 (LOW, rule 12) fixed r1639** — `PROImporter.open`'s bare `catch {` threw the
  decoder's own message away, so a bad `.pro` logged only the file name. It now binds the
  error and appends it (PROImporter.cpp:29–32 keeps the upstream sentence).
- **Ledger hygiene (this round)** — three stale `open` statuses were corrected against the
  code: the wave-8 `StartOpt/QuitGame/DemoEnd` row and wave-9 `W9-UI-2` became **fixed
  r1632**, and `W9-GUISC-5`'s `Maze` residual became **disproven** for the BG2:EE target
  (PST-only module, upstream's import fails there too).

## r1638 (2026-12-01, wave-9 MED ui tier — the right-click float menu and the travel facade) — pins in `packages/engine/test/r1638-gui-travel-floatmenu.test.js` (8)

- **w9-UI-6 (MED) fixed r1638** — `GUICommon.OpenFloatMenuWindow` was missing from a
  **registered** module, so `GameControl`'s right click (`GameControl.cpp:2176`) fell into
  `runGUIFunction`'s "not available" warning and nothing cleared the armed target mode.
  Ported as `openFloatMenuWindow(point, svc)` (GUICommon.py:85–89): the PST arm names the
  unported `FloatMenuWindow` module (rule 12) instead of pretending, every other game calls
  `GemRB.GameControlSetTargetMode(TARGET_MODE_NONE)` (GUIScript.cpp:3205–3221, which boot now
  provides and which also re-installs the binding's default object filter). Two call-site
  defects died with it: the old dispatch passed `[p, false]` — upstream's `false` is
  `report_error` (ScriptEngine.h:207–213), not a Python argument — and the port's `GemRB`
  facade never reached the function body, so the mode was never set. `GameControl` now takes
  the facade through a `guiScriptFacade` service seam (boot supplies `guiScriptSvc()`). BG2's
  `HasFloatMenu = 0` keeps the path a planned one upstream, so this is a latent-path fix.
- **w9-UI-5 (MED) fixed r1638** — `boot.js`'s NIDSpecial2 travel hook
  (`Actions.cpp:2305`) called `openTravelWindow(direction, dialogGuiSvc())`, but the dialog
  slice has no `loadWindow`, so `GUIMA.openTravelWindow` → `openTravelMapWindow` →
  `openWindowOnce` returned `null` silently and GUIMAP's map window could never open. It now
  passes the full `guiScriptSvc()` facade, and the boot pin asserts the port's own
  `LoadWindow(0, GUIWMAP)` refusal appears (proving a real `loadWindow` was reached) while
  no "not available" line does.
- **w9-UI-10 (MED) fixed r1629** — re-checked against the untouched tree: `WindowManager`
  has `dispose()` (`core/GUI/WindowManager.js`, `CloseAllWindows + DestroyClosedWindows +
Video.dispose`, WindowManager.cpp:77–85) and `apps/game/main.js` calls it on teardown, so
  a re-boot does not leak window buffers. Re-pinned here so the teardown entry cannot
  disappear unnoticed.

## r1637 (2026-12-01, wave-9 MED gamescript tier — the script failure reports) — pins in `packages/engine/test/r1637-gamescript-logs.test.js` (4)

- **w9-GAMESCRIPT-3 (MED, rule 12) fixed r1637** — 83 failure reports in the action/trigger
  link modules (`ActionLinks` 48, `GSUtils` 21, `StatTriggerLinks` 8, `TravelLinks` 6) went
  through `runtime.log?.(…)`, and `ScriptRuntime` itself defaulted `log` to `() => {}` —
  so a caller that supplied no logger silently lost every diagnostic ("target object not
  found", "not implemented yet", the too-long-scriptname error, …). Upstream calls the
  global `Log(WARNING, "GameScript", …)` directly, so the new `defaultRuntimeLog`
  (Logging.js, port addition) maps the level word and writes through the engine `Log`; it
  is both the `ScriptRuntime` default and the fallback at every call site
  (`(runtime.log ?? defaultRuntimeLog)(…)`), and a caller-supplied logger still wins.

## r1636 (2026-12-01, wave-9 MED scriptable tier, second half — refresh seams, iwd2 save sub-laws, one avatar law) — pins in `packages/engine/test/r1636-scriptable-laws.test.js` (8)

- **w9-SCRIPTABLE-3 (MED) fixed r1636** — `svc().updateAnimationID`, `checkPuppet` and
  `refreshPCStats` defaulted to `null`, and nothing but boot supplied
  `refreshPCStats`, so the refresh tail's sex-change avatar bump (Actor.cpp:2816–2820)
  and the puppet re-link (:2820–2825) were both inert: a sex-change effect kept the old
  avatar and Mislead/Project Image puppets lost their link. All three defaults are now
  the actor's own law (the w9-SCRIPTABLE-1 pattern), so a harness without an override
  runs upstream's behaviour.
- **w9-SCRIPTABLE-4 (MED) fixed r1636** — three iwd2 saving-throw sub-laws had been
  replaced by optional services boot never provided (silent 0): the trap-reflex bonus is
  upstream's per-class `GetTrapSaveBonus(level, classesiwd2[cls])` loop
  (Actor.cpp:3335–3341, `gamedata.getTrapSaveBonus` already existed), aura of courage is
  the ally-paladin-within-10ft area scan that gives +4 (:3344–3357, using the same
  `getAllActorsInRadius` the concentration check uses), and the animal-taming DC adds the
  **caster's** `IE_ANIMALS` (:3386–3392). `ISCLASSES` gained its Actor.h:195 constant
  instead of an inline `13`.
- **w9-SCRIPTABLE-9 (MED, rules 4/13) fixed r1636** — `core/Avatars.js` carried a second,
  home-grown stance→BAM-resfile law (`stanceAnimRef` plus its VHR/VHR2/LR/LR3/MHR suffix
  tables and a duplicate `SIXTEEN_TO_NINE`) that nothing in the engine called while
  `CharAnimations.getAnimResRef` (CharAnimations.cpp:1490–2503) held the real one —
  `avatars.test.js` pinned the fork and the host imported it without using it. The fork
  is deleted (with its 8 pins); the table law (`parseAvatarTables`, `findAvatarRow`,
  `avatarStance`, `avatarTablesFromUnhardcoded`) stays, and boot's inline floor lookup
  now calls `findAvatarRow` so the lookup has one home too.

## r1635 (2026-12-01, wave-9 MED scriptable tier — portrait status icons) — pins in `packages/engine/test/r1635-portrait-icons.test.js` (3)

- **w9-SCRIPTABLE-2 (MED) fixed r1635** — portrait icons were dead twice over. The port
  kept them in an off-engine `Set` (`actor.portraitStates`) behind an invented
  `hasPCStats` service latch that boot never set, while upstream stores them in
  `PCStats->States` (`AddPortraitIcon` → `PCStats->EnableState(UnderType(icon))`,
  Actor.cpp:2604–2623) and gates on the struct, which `CreateStats`
  (Actor.cpp:6521–6528) allocates for PCs/party members/controlled creatures. Second,
  the refresh tail's `PCStats->States != previousStates` → `SetEventFlag(EF_PORTRAIT)`
  (Actor.cpp:2883–2887) had been replaced by an `onPortraitRefresh` host seam nothing
  supplied, so no portrait refresh was ever requested. Both are now upstream's law:
  `addPortraitIcon`/`disablePortraitIcon` call the PCStats struct, `previousStates` is a
  `PCState[]` snapshot compared elementwise, and a change raises `EF_PORTRAIT` through
  the existing `setEventFlag` service. DRUNK (intox ≥ 50), FATIGUE, HELD/STUN and
  PROJIMAGE all reach the set, and the already-ported `PortraitWindow`'s
  `PCStats.getStateString()` (PortraitWindow.py:325–351) finally has something to draw.
  The `hasPCStats` latch and `portraitStates`/`portraitKey` stand-ins are deleted
  (rule 13); the five pins that asserted the invented Set now assert PCStats state.

## r1634 (2026-12-01, wave-9 MED world tier — TileProps from the WED extent + the HT elevation channel) — pins in `packages/engine/test/searchmap.test.js` (10 + the gated real-data check)

- **w9-WORLD-1 (MED) fixed r1634** — `<wedref>HT` was never read, so every cell kept
  `TileProps::defaultElevation` and `Map::GetHeight` (Map.cpp:2282–2286) answered 0 for
  the whole area: actors, projectiles and area animations all drew at ground level.
  `loadAreaSearchmap` now decodes `HT` and feeds the ELEVATION channel through the
  image's palette red channel exactly as upstream does
  (`hmpal->GetColorAt(*hmit).r`, AREImporter.cpp:235–238); a missing heightmap is a
  rule-12 ERROR naming the resource instead of a silent flat map. Real BG2:EE AR0601
  now carries 11 distinct elevation values (63–239 ⇒ −4…+6), grid 160×160.
- **w9-WORLD-3 (MED) fixed r1634** — the TileProps grid was sized from the SR bitmap.
  Upstream sizes it from the tilemap (`tm->GetMapSize()` ÷ (16, 12),
  AREImporter.cpp:222–227) and then iterates the _propsize_ grid, advancing each source
  iterator only while it is inside its image, so a cropped SR/HT/LM leaves the
  uncovered cells at their channel defaults (the comment at AREImporter.cpp:216–220
  names BG2 AR0325 as a shipped example). `parseSearchmap` therefore takes the WED
  extent (`size`) and applies that iterator law for all three channels; cells the SR
  does not cover are `IMPASSABLE` (upstream's `defaultSearchMap`), not
  `terrainTable[0]`. On BG2:EE the bitmaps match the extent exactly (probed AR0600/01/
  02/04/07), so this is a no-op for the stock data and correct for the cropped ones.

## r1633 (2026-12-01, wave-9 MED sweep — CHU bounds/read context, layout termination, effect tint/party/seams, BCS truncation, Actor latches) — pins in `packages/engine/test/r1633-wave9-meds.test.js` (13)

- **w9-UI-7 (MED, rule 21) fixed r1633** — `parseChu` looped the raw header dword
  for both tables: a corrupt pack (window count or a panel's `controlCount`) spun
  for up to 2^32 iterations and grew the arrays until the process died
  (`CHUImporter.cpp:36–39,389–400` are unchecked upstream). Both counts are now
  clamped to what the file can hold — windows by `bytes.length - windowsOffset`,
  controls by `(bytes.length - controlsOffset) / 8` — with a rule-12 ERROR naming
  the declared and clamped counts.
- **w9-UI-8 (MED, rule 12) fixed r1633** — six `ReadPoint` sites in CHUImporter
  dereferenced `DataStream.readPoint`'s `null` on a short stream (DataStream.cpp:78–84),
  producing a contextless `TypeError` that named neither the file nor the record.
  One `readPointRecord(s, what)` helper now logs `ReadPoint past end of stream:
<record> at offset N` and yields a zero origin, so the import still reports what
  it could not read.
- **w9-UI-9 (MED, rule 21) fixed r1633** — `TextContainer.layoutContentsFrom` had
  dropped upstream's `assert(exContent != content)` (TextContainer.cpp:592); on
  data-dependent geometry (overlapping/zero-size exclusion regions) a layout point
  that cannot leave its own content looped forever. It now logs
  `layout exclusion could not make progress` at WARNING and breaks, placing the
  content at the point it could not escape.
- **w9-EFFECTS-2 (MED) fixed r1633** — `EffectQueue.removeLevelEffects` called an
  invented `displayDispelFeedback` seam that nothing supplied, so the mschool/
  msectype removal line was silently lost; it now loads the table and shows the
  row's `QueryFieldAsStrRef(type, 0)` through `DisplayRollStringName(msg, WHITE,
target)` exactly as EffectQueue.cpp:1679–1691 does (the real `loadTable`/
  `displayRollStringName` seams already existed in boot's fx services). A harness
  without them logs the missing service instead of dropping the line.
- **w9-EFFECTS-3 (MED, rule 5) fixed r1633** — `ScriptedAnimation.draw` mutated the
  caller's `Color tint` in its COLOR_MOD step and handed the same object to its
  twin, so a multi-entry VEF entry double-tinted every later entry. Upstream takes
  `Color tint` **by value** (ScriptedAnimation.cpp:588; ShaderTint at
  Video/Pixels.h:120–125 scales r/g/b, alpha untouched), so both the twin call and
  the shader step now copy.
- **w9-EFFECTS-4 (MED) fixed r1633** — `FX_TARGET_PARTY` returned the last member's
  apply result, so a party-wide effect looked refused whenever the final member
  failed; EffectQueue.cpp:603 forces `FX_APPLIED` after the fan-out.
- **w9-EFFECTS-5 (MED, rule 21) fixed r1633** — the unported-opcode report set was a
  module-level `Set`, so it survived engine rebuilds and swallowed a second boot's
  first hit. It is per queue instance now.
- **w9-GAMESCRIPT-4 (MED, rule 12) fixed r1633** — a truncated .BCS loses its `RS`
  header, `readResponseSet` returns null (ParseBCS.cpp:191–206) and the port then
  dereferenced it inside `GameScript.update` — an unlogged `TypeError` instead of a
  diagnosable import. `readResponseBlock` now logs the truncation (with the offset)
  and returns an inert `{responses: []}` block.
- **w9-SCRIPTABLE-6 (MED, rule 15) fixed r1633** — `Actor.svc()` hard-coded
  `third: false, iwd2fx: false, pstflags: false` while `this.third`/`this.pst_flags`
  already held the truth, so every 3ed/IWD2/PST branch in the save/resist pipeline
  ran the 2ed law (Interface.h:695–700 globals; EffectQueue.cpp:68 keys `iwd2fx` off
  `HasFeature(GFFlags.ENHANCED_EFFECTS)`). All three now latch the real values.
- **w9-SCRIPTABLE-7 (MED) fixed r1633** — `cureInvisibility`/`cureSanctuary` applied
  their cure effect straight into the actor's queue, bypassing the Interface
  immunity/bounce gauntlet; both now go through `svc().applyEffect(fx, this, this)`
  (Actor.cpp:10924–10926,10955 → Interface.cpp:3679–3718), falling back to the queue
  with a DEBUG note for a harness without the seam.
- **Verified clean this round:** `batch14/15/16-scriptedanimation`, the effectqueue
  suites, the CHU parse/decode/createwindow suites and the actor casting-helper pins
  all still pass unchanged (5310 unit tests, 0 failures).

## r1631 (2026-12-01, memory-guard sweep — rule 22 hardening)

- **MG-1 (HIGH, tooling — root cause of the 45 GB run):** a test run reached
  **45 GB RSS / 45 GB `arrayBuffers`** without any error. `--max-old-space-size=1024`
  does not cap RSS (ArrayBuffers/Buffers/WASM/native handles live outside the JS heap),
  and nothing enforced a process-level ceiling, so a leak silently swapped the machine
  instead of failing. Fixed r1631: `scripts/mem-guard.mjs` wraps every test run
  (systemd `MemoryMax`/`MemorySwapMax=0`/`OOMPolicy=kill` on Linux; descendant-tree RSS
  watchdog + SIGKILL on hosts without cgroups), `scripts/mem-watchdog.mjs` is the
  standing machine-wide backstop, **4 GiB is a hard ceiling the tools refuse to
  exceed**, and AGENTS.md rule 22 makes it mandatory. Pins:
  `scripts/mem-guard.test.js` (10), `scripts/mem-watchdog.test.js` (4).
- **MG-2 (HIGH, harness bug + memory bomb):**
  `packages/engine/test/gui-container-interaction.test.js` asserted
  `manager.trackingWin === manager.gameWin` after a press fell back to the game
  window. Upstream sets `trackingWin` only for a **visible** screen-event target
  (`WindowManager.cpp:459–464`) and `gameWin` is created **Invisible**
  (`WindowManager.cpp:57–59`), so the faithful value is `null` — the harness was
  wrong. Worse, when it failed, Node's assertion path compared the two whole engine
  object graphs and allocated **gigabytes** (the 45 GB sawtooth). Fixed r1631: the
  test now asserts `trackingWin === null` (pinned by the file's 9 tests, peak 53 MB).
- **MG-4 (MED, open — found while verifying the guarded suite):**
  `r1444 setPlt BAM fallback logs BAM/PLT not found + Paperdoll picture is null`
  fails because `setPlt("NOPE")` now logs the missing paperdoll **twice**: once from
  `GUIScript.js:1341` (`WARNING [GetPaperdollImage] BAM/PLT not found for ref: NOPE`,
  the CharAnimations.cpp:2993 line) and again from `CharAnimations.js:42`
  (`WARNING [CharAnimations] GetPaperdollImage: BAM/PLT not found for ref: 0` — note
  the ref is `0`, not the requested one). Upstream logs one line per failed lookup,
  so one of the two is a duplicate a rule-12 log added on the wrong layer. Not touched
  here: it belongs to the wave-9 CharAnimations change committed in `92731e25`.
  Fix = decide the single owning site (CharAnimations.cpp:2993 lives in the plugin
  helper, not in the core animation path) and update the pin.
- **MG-3 (MED, general hazard — rule 21 class):** `assert.equal`/`deepEqual` over
  engine objects (Window/WindowManager/manager graphs) allocates hugely when the
  assertion fails; `util.inspect.defaultOptions` caps do **not** defuse it (measured).
  Law from now on: assert on primitives, ids or `===` with a message — never hand the
  assertion two engine graphs. The rule-22 ceiling is the backstop if one slips in.

## r1626 (2026-12-01, post-r1625 audio parity re-audit — report [`audit-r1625-audio-report.md`](archive/audits/audit-r1625-audio-report.md); raw subagent reports in grb-tmp/audit-r1625-*.md)

All fixed r1626, pinned in `packages/engine/test/r1626-audio-parity.test.js` (11 pins), updated `r1625-audio-polish.test.js` / `audio-music.test.js` / `packages/platform-web/test/audio.test.js`:

- MP-D1 (HIGH): boot `getSound` `readSamples` counted frames, oracle counts flat interleaved shorts (SoundMgr.h:29, MusicLoop.cpp:115) → music played 2× fast with half the track dropped. Fixed to the shorts law.
- MP-D2 (rule 21): `.mus` count line now capped at 4 chars like `ReadLine(line,5)` (DataStream.cpp:120 → max 9999) + EOF break with rule-12 log (MUSImporter.js).
- MP-D3 (rule 12): the silent `MusicLoop.stop()` refusal branch now logs a WARNING (MUSImporter.cpp:258–263 is silent upstream; marked port addition).
- MP-D4: headless no-op musicMgr proxy completed with `hardEnd`/`start`/`init` (MusicMgr.h:14–33) — `hardEndPL` no longer throws TypeError.
- MP-D5/D2 (rule 21+parity): `MusicLoop.load` drain bounded (stops at first ring-full feed + hard 100000-chunk cap with WARNING); web `reclaim()` keeps the queue on the same handle (SDLAudio.cpp:264–279), `stop()` hard-clears (Mix_HaltMusic) — the "enqueue remaining music" no-hard-cut law is restored.
- D1: `stopLooping` on non-reserved sources releases the channel immediately → `hasFinishedPlaying` true at once (SDLAudio.cpp:130–143, :168–179); reserved (speech) keeps it through the 1 s fade.
- D3: re-`enqueue` on a live source halts the previous host node and frees its buffer (SDLAudio.cpp:101–128). D9: host play refusal (handle 0) logs ERROR naming the buffer (:113–116).
- D4: steal threshold is 23 non-reserved (the reserved channel is within the 24 allocated — ChannelManager.cpp:25–33). D5: `setVolume`/stream volume compose the enqueue-time channelVolume (SDLAudio.cpp:108, :193–196; OpenALAudio.cpp:329–336, :415–419).
- EA-D1: `playSpeech` regained the upstream `interrupt = true` default (Playback.h:50; Actions.cpp:1939). EA-D2: rule-12 once-per-kind DEBUG logs added to the silent steady-state returns in AmbientMgr/MusicLoop/SpatialMonitor (false header claim fixed). EA-D3: `Ambient.isEqualTo` compares origin by value (Ambient.h:26). EA-D4: MusicLoop volume fallback `?? 100` (AudioSettings.cpp:87). EA-D5: `SpatialMonitor.addHandleToSource` housekeeps locally (port-side hardening).
- SD-1/SD-2/SD-3: `soundDurationMs` WAV branch now walks chunks via `parseWavHeader`, divides by channels exactly once, guards channels/rate == 0 (SoundMgr.h:31–35, WAVReader.cpp:170–172) — 8-bit stereo wait was 2× short, bits=0 gave Infinity into setWait. SD-5: `resolveSpeech` truncs ticks (GSUtils.cpp:549). SD-7: ACM `sampleCount` capped at 2^28 (rule-21 guard beyond upstream's unchecked malloc). SD-8: stub headers no longer overclaim. SD-9/D7: non-Uint8Array playSound/playMusic warn once per kind. D8: `cancelled` set capped at 1024 (rule 21); H-3 pending-decode cancel law preserved (pinned).
- MP-D6: `#fillVar` advances the parse index by the raw token length, value still capped at 9 (MUSImporter.cpp:55–63). MP-D7: `openPlaylist` splits `\r\n`/`\r`/`\n` (DataStream.cpp:120–139). MP-D8: music decode failure marks the sound failed+ready so the playlist advances. MP-D9: MusicLoop re-derives the chunk buffer from the real sample rate once the async decode lands.
- SD-6 DISPROVEN: the RIFF check is case-insensitive upstream too (`strnicmp`, WAVReader.cpp:120 — the `:134` memcmp re-reads identical bytes); the original port behavior is correct and restored.

## Ad-hoc (2026-12-01, audio-seam Q&A session)

- 2026-12-01T00:00Z · low · audio buffer cache · oracle-internal inconsistency, not a
  port divergence: `BufferInUse` predicate = `handle->Disposable()` (BufferCache.h:23–27)
  and `LRUCache::evict` evicts the first entry where the predicate is true
  (LRUCache.h:143–158), so predicate-true must mean "free". OpenAL agrees:
  `OpenALBufferHandle::Disposable()` deletes the AL buffers and returns true on success
  (OpenALAudio.cpp:144–154). But `SDLSoundBufferHandle::Disposable()` returns `playing`
  (true while a channel still plays the chunk, SDLAudio.cpp:44–57) — the literal SDL
  polarity would evict in-use buffers first. **disproven** as a port bug: our adapter
  follows the OpenAL/intended law (`disposable() = !buffersInUse.has(...)`, boot.js;
  pinned as A7 in `packages/engine/test/r1619-wave2-fixes.test.js`, fixed r1623).

## r1630 (2026-12-01T00:15Z live-boot log triage: `ACM decode failed … Invalid ACM signature` for AM0604/AM0604B, `Window frame edge 'STON10L' unavailable`)

- 2026-12-01T00:15Z · **medium** · sound length / voice wait · `soundDurationMs` (`boot.js`) read only ACM (`WAVC`/IP_ACM) and RIFF headers, so every BG2:EE sound — its whole library is **Ogg bytes inside `.wav`/`.acm` resources** (`OGGReader.cpp:161–166`, “ees suck, eg. GAM_04.wav is actually an ogg file”) — returned **0 ms**: `Playback.cpp:200` wait ticks, `GSUtils.cpp:524–557` voiced-line waits and `AmbientMgr.cpp:301` continuous-ambient chaining all got 0 for EE voices/ambience (the default real-data target). Verified against the data: `AM0604.wav` = 176857 B `OggS`, 2 ch/22050 Hz, 402197 PCM frames → 18240 ms; `AM0604B.wav` mono/22050, 173943 frames → 7888 ms · **fixed r1630** — `plugins/OGGReader/OGGReader.js` now ports the Import stage (`OGGReader.cpp:61–110`: signature, identification-header channels/rate, `ov_pcm_total` = last set page granule, `samples = frames*channels`) and `soundDurationMs` dispatches through the readers the way `ResourceManager.cpp:207–220` tries them (ACM → Ogg → RIFF). Pins: `packages/engine/test/r1630-sound-format.test.js` (incl. the AM0604/AM0604B real-data lengths)
- 2026-12-01T00:15Z · **low** · audio seam / log truth · `platform-web/src/audio.js` ran `decodeAcm` first and, on _any_ throw, warned “ACM decode failed for …” before the native decoder — so every legitimately-Ogg EE sound produced a scary (and wrong) ACM failure line at boot. Upstream has no such step: each SoundMgr reader claims its own signature (`ACMReader.cpp:18–27`, `OGGReader.cpp:63–67`, `WAVReader.cpp:120`) and `ResourceManager::GetResource` takes the first that accepts the stream · **fixed r1630** — the adapter now calls the engine's `isAcmSound` and only ACM bytes take the `decodeAcm` path; an ACM failure (real corruption) still logs rule 12 and falls back, and a failed native decode logs `decode failed for <name>` and rethrows. Pins: `packages/platform-web/test/audio.test.js` (r1630 ×3)
- 2026-12-01T00:15Z · info · GUI window frame · `Window frame edge 'STON10L' unavailable` is **already an accepted entry** in [`known-issues.md`](known-issues.md#gui-chrome): `WinFrameEdge` builds `STON` + `10` + edge letter (`WindowManager.cpp:765–789`) and BG2:EE ships no `STON10L`/`STONL` art at all (`grb find <game> ^ston` → STONSL10/STONSML only), upstream silently draws no frame (`:600–601`), our line is the deliberate once-per-ref rule-12 addition · **no port bug (verified clean)**

## Wave 8 (2026-11-30T22:21Z CHU-UI audit: CHU construction, window/event runtime, all 79 GUIScripts, binding census) — **V1 registry + V3 + V4 + V7 fixed r1629**; report [`audit-wave8-report.md`](archive/audits/audit-wave8-report.md)

Six parallel read-only audit subagents over the CHU UI surface (143 findings: 18 high / 42 medium / 61 low / 22 info; 58 disproven), plus a lead verification pass. Raw reports `grb-tmp/audit-w8-{chu-build,chu-runtime,hud,panels,screens,progression}.md`. Nothing fixed yet.

- 2026-11-30T22:21Z · **high** · GUI script dispatch · `GUI_SCRIPT_MODULES` (`boot.js:370–429`, 46 entries for 79 modules) lacks modules the **engine itself** dispatches to by name, and `runGUIScript` only warns on a miss (`boot.js:3406`): `EF_PORTRAIT`→`PortraitWindow.UpdatePortraitWindow` (Interface.js:4079), `EF_ACTION`→`ActionsWindow` (:4083), `EF_SHOWMAP`→`GUIMA.ShowMap` (:4094), `EF_OPENSTORE`→`GUISTORE.OpenStoreWindow` (:4109), `EF_TEXTSCREEN`→`TextScreen.StartTextScreen` (:4139), `partyOverflow`→`PartyReform` (Game.js:613), weather→`Clock.UpdateClock` (Game.js:902), gamepad Y/X→`GUIINV`/`GUIMA` (GameControl.js:1564–1566), NIDSpecial2→`GUIMA.OpenTravelWindow` (boot.js:4058), credits→`GUISONGS` (GUIMOVIE.js:121), feats→`LUCommon.ApplyFeats` (Actor.js:4912). Two host bypasses (`apps/game/gui-window.js:769–819`, `boot.js:5145–5157`) hide it — rule 13 stand-ins to delete once registration lands · **fixed r1629 (registry half)** — PortraitWindow, ActionsWindow, GUIMA, GUISTORE, TextScreen, PartyReform, Clock, GUIINV, GUIREC, GUIPR, GUIJRNL, GUISONGS, LUCommon, CommonWindow registered in `GUI_SCRIPT_MODULES` (boot.js); `PortraitWindow.updatePortraitWindow` and `LUCommon.applyFeats` exports added (they were folded/missing); `openTravelWindow` call site now passes the facade svc; pinned in `r1629-wave8-pins.test.js`. Host bypasses (`gui-window.js:769–819`, `boot.js:5145–5157`) remain until the CHU-GUI milestone · partly fixed
- 2026-11-30T22:21Z · **high** · missing GUIScripts · `GUIScripts/bg2/StartOpt.py` (63 lines) is unported **and** the only unregistered `SetNextScript` target in the tree (30 distinct targets, 29 registered) → main-menu Options dead-ends (`Start.js:72`, `Start2.js:74`); also unported: `bg2/QuitGame.py` (so `TextScreen.py:185`'s `25ecred → SetNextScript("QuitGame")` was dropped from `TextScreen.js`), `bg2/DemoEnd.py`, `bg2/Autodetect.py` · **fixed r1632** — StartOpt/QuitGame/DemoEnd ported and registered (w9-GUISC-2 section above); `Autodetect` stays unported by design (a config-time game-type detector the host injects — `decisions.md` r1632)
- 2026-11-30T22:21Z · **medium** · action bar · `setActionIcon` installs no quickslot hotkey: the oracle calls `SetHotKey(GEM_FUNCTIONX(Function), 0, true)` + `BindDictVariable("QuickSlotButton", Function-1)` (`GUIScript.cpp:10515,10563`), the port only set `btn.value`, so F1–F12 never reached the bar · **fixed r1629** — `setActionIcon` now does `BindDictVariable("QuickSlotButton", Function-1)` / `SecondLevelActionButton` per the SettingButtons state (GUIScript.cpp:10515–10521) and `SetHotKey(GEM_FUNCTIONX(Function),0,true)` (:10563); `setSpellIcon`/`setItemIcon` set the hotkey with a tooltip (:6439/:6579); the unconditional `btn.value = Function-1` was dropped (BindDictVariable already SetValues, Control.cpp:188 — upstream keeps the original value while customizing). Pins: `r1629-wave8-pins.test.js` (w8-V3)
- 2026-11-30T22:21Z · **medium** · GUIMG · `selectMageSpells` writes `CurrentIndex` onto the shared cached `Spell` (`GUIMG.js:315–316`, `GameData.getSpell` → `SpellCache` entry) — the same rule-5 defect fixed in wave 7 V5, not applied here — and dereferences `getSpell("")`'s `null` when a book entry is missing → `TypeError` during page build · **fixed r1629** — per-call shallow copy for `CurrentIndex` (rule 5, same class as w7 V5) + null-safe `spell?.CurrentIndex` in the remove handler; pinned in `r1629-wave8-pins.test.js`
- 2026-11-30T22:21Z · **medium** · window lifetime · no `~WindowManager` equivalent: `closeAllWindows()` only queues into `closedWindows` and `destroyClosedWindows()` is reachable only from `makeWindow()`, so teardown/restart never frees queued windows or their video buffers (`core/GUI/WindowManager.js`, report #2) · **fixed r1629** — `WindowManager.dispose()` mirrors `~WindowManager` (WindowManager.cpp:78–86: closeAllWindows + destroyClosedWindows + gameWin=null), wired into the host per-boot teardown (`apps/game/main.js`); pinned in `r1629-wave8-pins.test.js`
- 2026-11-30T22:21Z · disproven · GUICommon · "`setGamedaysAndHourToken` treats gameTime ticks as seconds (15× too large)": the port divides by 7200/300/60 exactly as `GUICommon.py:118–131`; inputs are ticks on both sides (`GUICommon.js:401–418`) · **disproven**
- 2026-11-30T22:21Z · adjusted · level-up · "`maximumHP: true` makes the HP-roll branch unreachable": `LUCommon.js:294–300` does read `GetVar("Maximum HP")` + difficulty, so rolling is reachable; only the boot seam hardcodes `maximumHP: true` (`boot.js:6247,6252`) → the two level-up paths disagree (high→medium) · **fixed r1641** (boot now passes `getVar` to `CharGen.setupHP`; pin `packages/engine/test/r1641-levelup-hp.test.js`)

## Wave 7 (2026-11-30T21:16Z full-engine code-quality + parity sanity audit: quality/purity, core/GUI, Scriptable+animation, core game/map/interface, effects/audio-video, plugins) — **V1–V6, V8 + save-path logs fixed r1629**; report [`audit-wave7-report.md`](archive/audits/audit-wave7-report.md)

Six parallel read-only audit subagents (118 findings: 4 high / 28 medium / 54 low / 32 info) + an independent lead verification pass (V-rows below are the ones I re-read against the oracle myself). Raw reports `grb-tmp/audit-w7-{quality,gui,scriptable,coregame,effects,plugins}.md`. Nothing fixed yet: the report is the record.

- 2026-11-30T21:16Z · **high** · GUIScript · `controlSetFont` stores the ResRef **string** in `control.font` while `Button.drawLabel` calls `this.font.stringSize/print` → `TypeError` on the first draw of a sequencer spell button; upstream resolves `core->GetFont` and dispatches on control type. `plugins/GUIScript/GUIScript.js:294–300` + `GUIScripts/GUIMG.js:766` vs `GUIScript.cpp:2552–2575` (r1627 regression) · **fixed r1629** — `controlSetFont` resolves via `gs.getFont` and dispatches on ControlType (Button/Label/TextArea `setFont`, new `Button.setFont`); pinned in `r1627-guimg-sequencer.test.js`
- 2026-11-30T21:16Z · **high** · window management · `orderRelativeTo` captures `frontWin` **before** the reorder and re-reads `oldFront` before the splice, so `oldFront !== frontWin` is always false and the whole front-change block is dead (FocusLost/FocusGained, `trackingWin` reset, `hoverWin` recompute). `core/GUI/WindowManager.js:841–885` vs `WindowManager.cpp:193–243` · **fixed r1629** — `oldFront` captured before the reorder, `frontWin` after; FocusLost/FocusGained block live; pinned in `r1628-wave7-pins.test.js`
- 2026-11-30T21:16Z · **high** · actor refresh · `refreshEffects` zeroes AC's DEX/WIS bonus — `getDexterityAC`/`getWisdomAC` default to `() => 0` (`Actor.js:2883–2884`) and are never supplied by boot/game, while the real `Actor.getDexterityAC`/`getWisdomAC` (`:2156`/`:2180`, oracle-faithful) have **no engine caller**; `Actor.cpp:2794–2798`. Dropped-seam class; `actor-refresh.test.js:248` injects the seam itself, which hides it · **fixed r1629** — `refreshEffects` now calls the real `getWisdomAC`/`getDexterityAC`; dead `() => 0` seam defaults removed; `actor-refresh.test.js` updated
- 2026-11-30T21:16Z · **high** · rest · partial rest (`hours < 8`) never recharges memorized spells: the oracle `while (remaining > 0 && level < 16) RestoreSpellLevel(level, -1)` loop was dropped on a comment that misreads `typemask = ~0` ("excluding every book") — upstream's own comment is `//allow any (including innates)`. `core/Scriptable/Actor.js:1495–1517` vs `Actor.cpp:9315–9349` + `:9290–9313`; `restoreSpellLevel` left orphaned (`:8776`) · **fixed r1629, premise corrected** — the oracle loop IS now ported verbatim (`Actor.cpp:9319–9333`), but re-reading `FindUnchargedSpell` (Spellbook.cpp:813–837, "bitfield disabling type") shows `typemask = ~0` sets every EXCLUSION bit, so `RestoreSpellLevel(level, -1)` skips ALL books and the recharge is a verbatim upstream no-op (the `//allow any` comment is wrong upstream). Ported as-is per rule 1; pinned in `r1628-wave7-pins.test.js`
- 2026-11-30T21:16Z · medium · spellbook/GUIMG · `getMemorizedSpells` writes `KnownCount/MemoCount/SpellIndex` onto the **shared cached** `Spell` (`GameData.getSpell` returns the `SpellCache` entry) and `GUIMG.buildSpellList` decrements them; upstream `GemRB.GetSpell` returns a fresh `PyDict` and frees it. `GUIScripts/Spellbook.js:389–415`, `core/GameData.js:810–820`, `GUIScripts/GUIMG.js:813–830` vs `GUIScript.cpp:8349–8375`, `Spellbook.py:127–146` (r1627) · **fixed r1629** — `getMemorizedSpells` now hands out a per-call shallow copy (like upstream's fresh PyDict) instead of annotating the shared SpellCache entry; pinned in `r1627-guimg-sequencer.test.js` (cached object gains no KnownCount/MemoCount/SpellIndex)
- 2026-11-30T21:16Z · low · engine purity · `core/Video/AreaCensus.js` is a host area-picker (self-declared "web host; audit P10", residue of the archived `packages/core/src/world/areas.js`) with no engine consumer; `core/ResourceManager.js:26–70` carries a WFX decoder with no oracle counterpart (oracle only maps `IE_WFX_CLASS_ID → "wfx"`, `ResourceManager.cpp:59`) and `parseWfx` has no engine consumer · **fixed r1629** — `AreaCensus.js` + its 2 tests deleted (dead host residue; live host picker is `apps/game/area-list.js`), `parseWfx`/`WFX_*` removed from `ResourceManager.js` + barrel (oracle has no WFX reader), manifest entries marked removed; `wfx-var.test.js` kept VAR-only
- 2026-11-30T21:16Z · medium (rule 21 hardening) · MOS importer · V1 `width/height` reach `new Uint8Array(w*h*4)` with only the block-table bound checked (V2 has a dimension guard) — a 20-byte corrupt MOS can request ~17 GB. `plugins/MOSImporter/MOSImporter.js:203–216` vs `:225`; oracle has the same unguarded `malloc` (`MOSImporter.cpp:29–34,88`), so this is JS-safety hardening, not a parity divergence · **fixed r1629** — 1 GiB RGBA cap (`checkMosDimensions`) on both V1 and V2 paths, loud `BinaryFormatError`; pinned in `r1628-wave7-pins.test.js`
- 2026-11-30T21:16Z · medium · logging (rule 12) · ~120 `services.log?.(…)` optional-chained log calls silently drop their message when a host omits the hook, plus two silent `-1` returns in the save path (`Interface.js:1368,1384`) — the exact case rule 12 exists for · **partly fixed r1629** — the two `writeWorldMap` silent `-1` returns now log (marked rule-12 additions; upstream Interface.cpp:3850–3853/:3878–3880 is silent); the ~120 optional-chained `services.log?.()` calls remain open (host always supplies the hook today)
- 2026-11-30T21:16Z · ledger · `port-status.md` truthfulness · 76 files are nothing but the 8-line generated header yet claim `Readiness: 100%`, and 188 files carry the line overall; the report reads 100% for modules whose code lives under another name (`core/ItemMgr.js` → `core/ResourceMgr.js`) · **fixed r1642** (`scripts/port-files.mjs` reads the body; pin `scripts/port-metadata.test.js`); the residual 118 row-less modules are tracked at r1642 (L-8)
- 2026-11-30T21:16Z · low · cross-cutting · structural mirroring was checked mechanically and is **complete**: every oracle `core/*.cpp` (63) has a same-named port file, every `core/` subdirectory has zero missing mirrors, all 47 oracle `plugins/*/` dirs exist except `Tracy` (profiler, intentionally unported). File-level parity is not the risk surface · verified clean
- 2026-11-30T21:16Z · low · rule 14 · whole-tree grep (`packages/engine/src`): 0 hits for `document.`/`navigator`/`elementFromPoint`/`localStorage`/`requestAnimationFrame`/`innerHTML`/`getContext`/`HTMLElement`/`aria-`/`title=`/`from "node:"`; `console.*` only inside `core/Logging/*` sinks. Engine purity holds · verified clean
- 2026-11-30T21:16Z · disproven · effect queue · `countEffects` "returns 0 where upstream uses −1/`0xffffffff` as a wildcard": there is no ref overload in `EffectQueue`; the `GUIScript.js:311–326` wrapper already maps an empty name to `0xffffffff` and an unresolved named ref to `op < 0 → 0`, exactly `EffectQueue.cpp:326–334` then `:2211–2232` · **disproven** (audit-w7-effects #1)

## Wave 6 (2026-11-30T22:20Z audit: stores, GUIOPT/Start menus, GUIMG sequencer plan, fonts, core-2, GameScript 61-action/75-trigger sample) — fixed r1626; report [`audit-wave6-report.md`](archive/audits/audit-wave6-report.md)

Six parallel read-only audit subagents; raw reports `grb-tmp/audit-w6-{sto,guiopt,guimg,fonts,core2,gamescript2}.md`. 77 findings + verified-clean/disproven lists. Fixed this round (pinned in `packages/engine/test/r1626-wave6-pins.test.js`, 6 pins):

- guiopt F1/F2/F5/F12 + guimg G1 step 1: GUIOPT/GUIMOVIE/GUISAVE/MenuWindow/GUICommon/GUIMG registered in `GUI_SCRIPT_MODULES` (boot.js); `GUIOPT.openQuitMsgWindow` exported (Interface.cpp:1102 RunFunction target). Note: bg2's `SetNextScript("StartOpt")` has no oracle file in this revision — the port's logged refusal is faithful, recorded disproven. **CORRECTED 2026-11-30 by wave 8: this was wrong** — `_blobs_/gemrb-master/gemrb/GUIScripts/bg2/StartOpt.py` exists (63 lines); the check had looked only at the shared `GUIScripts/` dir. Now open, see § Wave 8.
- core2 W6-1: `badSpellProtEntry.stat` = 0xffff (USHRT_MAX, GameData.h:43); stale pin in batch283 updated.
- core2 W6-2: `explodeStar` drops the trailing empty token (String.h:121–157); exported for the pin.
- gamescript2 W6-A1: `givepartygoldglobal` passes gold to `AddGold` as signed (`gold | 0`, Game.cpp:1414), same as `givepartygold`.
- saveload SL-3: `importSavedGame` sets `anotherArea` only when the NPCAreaViewed PC overrides and never for PST (GAMImporter.cpp:179–182).
- sto F1: StoreSession price uses the LAST ext-header's Charges (GUIScript.cpp:9143–9150 last-write-wins). F2: `putItemInBag` applies the vanish rule (expired/non-resellable never enter the bag, GUIScript.cpp:7580–7594). F3: `gulpDrink` reads/writes the BASE IE_INTOXICATION (GUISTORE.py:1910,1923).

Fixed r1626b (pins in r1626-wave6-pins.test.js, now 9): guiopt F3 quit-dialog Save arms `QuitAfterSave=1` (GUIOPT.py:459–464) consumed on GUISAVE close (GUISAVE.py:311–318); F6 Full Screen checkbox → `setFullScreen` seam → `Video.setFullscreenMode` (GUIScript.cpp:11518–11524, GUIOPT.py:176–178) via new `optCheckbox.onPress`; F7 engine `setGamedaysAndHourToken` sets all 7 date tokens (GUICommon.py:115–131 + SetFullDateTokens :703–716), host clock seam calls it after setCurrentDateTokens.

Fixed r1627 (G1 complete, pinned in r1627-guimg-sequencer.test.js, 6 pins): GUIMG sequencer/contingency half ported — loadCondition/loadExclusions, openSequencerWindow (window 6 editor, P0/P1/P2), updateSpellList/buildSpellList/contTypePressed/levelIncrease/Decrease/contingencyHelpSpell/DeleteSpell1-3/HelpCondition/Target, contingencyOk (CastSpellOnCondition/Sequencer:Store with Resource1-3+SourceRef, learns Source+"d") /contingencyCancel, openContingenciesWindow (window 7 list + dispel, :818 quirk preserved), EE contingencies button in initMageWindow (:61–78). New plugin wrappers: applyNamedEffect extended with resref2/3/source (GUIScript.cpp:11815–11818), getEffects (:11932–11990), dispelEffect (:8547–8560), getSpellCastOn (:12334–12347), controlSetFont (:2537–2545); Spellbook.getMemorizedSpells (Spellbook.py:127–148).

Open (deferred): guiopt lows; fonts F1 PNG decode (PST/IWD2 scope), F2 TTF iconv, F3 rule-12 logs; core2 W6-3..W6-6 lows; sto F4-F6 lows; CRE-06 non-BG2 layouts. gamescript2 verified 627/629 actions + 426/426 triggers covered, sample deep-clean.

## Wave 5 (2026-11-30T20:00Z audit: CRE importer, save/load round-trip, world map, audio fidelity, missing-parts sweeps of Map/Scriptable/VVC+script links/GUIScripts) — fixed r1624 (commit pending); report [`audit-wave5-report.md`](archive/audits/audit-wave5-report.md)

Eight parallel audit subagents; raw reports in `grb-tmp/audit-{cre,saveload,worldmap,audio2,missing-map,missing-scriptable,missing-vvc-links,missing-guiscripts}.md`. 52 verified findings + verified-clean/disproven lists. Fixed this round (pinned in `packages/engine/test/r1624-wave5-pins.test.js`):

- WorldMap D1: `getEncounterLink` now uses the non-const flexible GetArea pass (WorldMap.cpp:361–366). Fixed in r1623 (f0ca8cd7).
- WorldMap D2: `DistanceScale*4` BFS accumulation and WorldMapControl trunc wrap mod 2^32 (WorldMap.cpp:296–297, GUIScript.cpp:2905/2920). Fixed r1623.
- Scriptable F1: `auraPolluted` emits the AuraCleansed feedback under FT_STATES (Scriptable.cpp:1634–1637). Fixed r1623.
- GAM SL-2 bestiary: parse/serialize + `importSavedGame` persist `game.beasts` (GAMImporter.cpp:281–288, 1164–1182). Fixed r1623.
- Audio A1: `soundDurationMs` trunc law incl. ACM /channels (SoundMgr.h:29–35, WAVReader.cpp:172–176); hoisted to module scope and exported for the pin. Fixed r1624.
- Audio A2: buffer-cache `disposable()` now reflects `buffersInUse` (SDLAudio.cpp:44–58). Fixed r1623.
- Audio A4: SDLAudio SetChannelPosition pan/distance ported engine-side (boot.js) + host `platform-web/audio.js` panners + `setPosition`. Fixed r1623/1624.
- GUIScripts G3: LUSpellSelection chargen memo mode (BG1/IWD2 wizard) — MemoBook toggle via MemorizePress (LUSpellSelection.py:386–420), known-spell listing (ShowKnownSpells :330–336), Done memorizes picks first (:253–258). Completed r1624.

Fixed r1625 (this round, pin in r1624-wave5-pins.test.js): GUIScripts G2 — ActionsWindow weapon-set row (SetupWeaponSets/SetOffHandButton/SelectWeaponSet(Ability), UAW_WEAPONSETS=15, OffhandRightPressed) + configure-bar row (SetupButtonChoices/customizationBar, UAW_CONFIGUREBAR=16, SettingButtons→SaveActionButton wrap) + new `GemRB.SetupQuickSlot` export (GUIScript.cpp:10850–10870) + ACT.CLEAR/RESTORE (ie_action.py:41–42); SL-1 PST/GemRB 5 quick-item slots in exportGame (GAMImporter.cpp:936–953); audio A3 stopLooping 1000 ms fade (SDLAudio.cpp:172–179, host `fadeOutSound`); Movable F2 rule-12 logs on null-area randomWalk/moveTo.

Open (deferred, owner-approved scope): GUIScripts G1 GUIMG sequencer/contingency half (GUIMG.py:420–839), G4–G14 mediums/lows; CRE-06 non-BG2 CRE versions (PST/IWD2/IWD/GemRB readers+writers); SL-3..SL-10 lows; audio A6–A7 (intentional loud ACM failures, rule 12) and A10 (OpenAL-beyond-SDL occlusion/pitch, recorded r1187); Map M1 (PST-gated). Missing-parts sweeps (Map 0 high/med, Scriptable 0 high/med, VVC/VEF/Projectile/GameScript-links 0 missing) recorded as verified clean in the raw reports.

Fixed r1625 (audio polish round, plan [`mechanics/audio-system.md`](mechanics/audio-system.md), pins `packages/engine/test/r1625-audio-polish.test.js` + `packages/platform-web/test/audio.test.js`): **A3** stopLooping = 1000 ms fade (`SDLAudio.cpp:172–179`, host `fadeOut`), **A5** 24+1 channel allocator with steal-oldest + reserved refusal (`SDLAudio.cpp:17,340,347–359`, `ChannelManager.cpp:38–52`), **A8** WAVReader zero-filled short-fmt fields (`WAVReader.cpp:139–143`), **A9** Ambient ieWord/ieDword wraps (`Ambient.cpp:13–21,33–40`), **M5** rule-12 boot WARNING + once-only DEBUG no-op audio proxies when no driver (no-op `switchPlayList` returns 0 so saves don't diverge — save-pipeline-real pin). A2/A4 were already fixed r1623/r1624.

## Wave 4 (2026-11-30T17:05Z full-project audit: host/platform, video/sprites, importers A/B, FX opcodes 0x00–0x1FF, dialog/journal, stats/classes, game core, GUI) — fixed r1622 (commit 053f76f8)

Ten parallel audit subagents verified the port against the GemRB oracle
(consolidated ledger `grb-tmp/all-audit-findings.md`; report
[`audit-wave4-report.md`](archive/audits/audit-wave4-report.md)). 140 verified findings; all but
the deferred set were fixed and pinned in r1622 (`r1622-wave4-lows.test.js` + 21
updated pin files). The live AR0601 BF1 combat-music race was root-caused to
`createMusicStream.hasProcessed()` ignoring pause state (music-audit F1) and fixed
in `platform-web/src/audio.js`. Full per-finding rows moved to
[`found-issues-archive.md`](found-issues-archive.md) (wave-4 section, newest
first). Deferred per owner decision: PST/IWD2-only rows (IA-5/7/8/9/10), dormant
IniSpawn INI ctor (GC-10), latent-on-BG2:EE rows (ST-3/ST-6/ST-10), iwd2 stun
(FA-6, logged), PST src-list (FB-17), PNG decode (V-12), H-13 doc-only, and the
host-side WebAudio-seam memory items L1–L8/F2–F4 — engine-side caches verified
bounded. Follow-up (same round): per-test-file RSS scan
([`test-memory-report.md`](archive/test-memory-report.md), runner `grb-tmp/scan-test-mem.sh`)
showed 13 multi-boot real-disc files peaking 2–5 GB in one process; root cause was
each in-process `bootEngine` retaining the previous boot's memoized resource bytes —
fixed centrally: `createResourceCache` gained `dispose()` and `bootEngine` disposes the
previous boot's cache on re-boot (boot.js, `activeResourceCache`). With
`--test-concurrency=1` the full `GRB_TEST_DATA=1` gate now passes at the 2 GB heap cap
(5275/0). Further wave-4 deferrals fixed: ST-3 (InitActorTables clamp mutation via
`applyMaximumValues`), ST-6 (full LUProfsSelection prof-points law), GC-10 (IniSpawn INI
constructor), FA-1 remaining raw-dword color sites. Pins: `r1622-wave4-lows.test.js`
(16) + fxopcodes color pin.

## Wave 3 (2026-11-30 game-logic truthfulness sweep: combat, trading, thieving, scripts/party-AI, music/audio leaks, inventory, magic, progression, world/exploration) — fixed r1621

Eight parallel audit subagents verified the port function-by-function against the
GemRB oracle; every confirmed divergence was fixed and pinned in r1621 (high: INV-01
fxEquipItem slot-effect, INV-02 ITM qualifier offsets, M1 double ProjectileAnimation
decrement, PF-1 ClearSearchMapFor circle size, L1/L2 looping-audio leaks). All rows
moved to [`found-issues-archive.md`](found-issues-archive.md) (wave-3 section).
Residual deliberate deviations (W-2 self-click checker, W-4 addActor setSpeed,
FileCache 1 GiB budget vs disk spill, L4/L5 boot raw-cache retention, IniSpawn
I-1..I-5 dormant on BG2, SPL V2.0, STORV9.0, GUIScript store exports) are recorded
in `decisions.md` round 1621. Gates: `npm test` 5067/0, `GRB_TEST_DATA=1` 5282/0,
`GRB_TEST_EE=1` 5164/0.

## Wave 2 (2026-11-30T06:33:48Z sweep: CHU UI, audio, save/load, input/cursors, logging, broad) — fixed r1619 (high/med) + r1620 (deferred lows)

All high/med rows from the wave-2 sweep were fixed and pinned in
`r1619-wave2-fixes.test.js` (plus updated pins in are-writer / itm-decode / r1519 / r1364 /
r1547 / gui-cursor / gui-control-window / gui-windowmanager / time-input /
gamecontrol-input). The full rows moved to
[`found-issues-archive.md`](found-issues-archive.md). The deferred lows (V5–V7 and the
~20 CHU lows) were fixed in r1620 and pinned in `r1620-deferred-lows.test.js` plus updated
pins in gui-control-window / gui-controls / save-writing; residual deliberate deviations
are listed in `decisions.md` round 1620. Not-ported-by-design deviations are also recorded
in the archive: FATAL-without-abort logs in synthetic harnesses (CharGen/GameData),
upstream's own ARE tile-reader stride quirk.

## Verified clean in this sweep (no divergence found)

- 2026-12-06 (FX pin batches 12–16, r1800–r1804): dispel cluster + mirror image, the nine
  state/overlay rows, the two variable rows + `ForceVisible`/`ScreenShake`/`AttackSpeedModifier`/`WisdomModifier`,
  and `ApplyEffectCurse`/`AnimationIDModifier`/`Disintegrate`/`Item:RemoveInventory`/`WildSurgeModifier` —
  all faithful except FX-14 (ScreenShake vector signedness, fixed r1802).
- 2026-11-30 (wave 1): Store/StorePricing/StoreSession/Highlightable/Container/Door/InfoPoint vs oracle (line-level); GameScript census — all 629 actions + 426 triggers resolve; interpreter core, action queue, variable links, matching/targets, parser; combat attack chain, to-hit/AC, damage chain, CombatInfo, projectile hit path; party selection/join/XP/rest/orders/formation/Map lookup (see archive + audit reports).
- 2026-11-30 (wave 2, per audit reports): SoundMgr/MusicMgr/Audio Playback+Settings+Ambient(Mgr)+SpatialMonitor/MusicLoop/Interface audio init/Map playAreaSong+resolveTerrainSound/Game changeSong+weather; EventMgr dispatch law, NextEventWindow/DispatchEvent, DrawCursor/DrawTooltip chains, Window dispatch, Control action keys, GameControl keys/mouse/cursor, SDL translation + sdl-input adapter, Button hotkeys, TextEdit/TextContainer editing; Logging plumbing (levels, gates, formatting, error()→throw); SaveGameIterator CanSave/slot lifecycle, SaveGameAREExtractor, SAV archive, WMP, GAM parse/write, CRE round-trip, effect serialization V1/V2, versions/CHR; journal, dialog handler/DLG parse, worldmap, spawns, spellbook/Spell/SPL/EFF/PRO importers, inventory equip/loot, chargen/levelup/dual, 2DA/IDS/TLK/WED, timers, fog, VVC/VEF. Detail in each audit's "verified clean" section (session transcripts).

## Wave 9 full-coverage audit (2026-12-01 UTC — report [`audit-wave9-report.md`](archive/audits/audit-wave9-report.md); 8 verifier subagents, 521 files / 186 183 lines, raw reports in `grb-tmp/audit-w9-w9-*.md`)

Statuses are as of `d24630be`; the concurrent r1629 commits closed five of the thirteen HIGH rows
mid-wave. MED/LOW rows (45 + 87) are enumerated in the report; only the HIGHs and the ledger/hygiene
findings are repeated here.

- 2026-12-01T01:10Z · **HIGH** · GUI dispatch · `boot.js:370–429`, `:440–443` · `Interface.cpp:733,742,758,776,788,808`; `Game.cpp:1444,1668`; `Actions.cpp:2305` · **W9-UI-1 / W9-GUISC-1** GUI-script dispatch registry incomplete: 46/79 modules registered, alias layer only `exact ‖ lowerFirst`, so 17/38 engine `runGUI` pairs and 54/64 `keymap.2da` rows resolved to `null` + WARNING. **fixed r1632** (acronym alias index; the last two dead pairs are upstream no-ops — `Maze` is PST-only and `OpenIdentifyWindow` is upstream's own FIXME). Was **partly fixed r1629 (`5b620086`)** — 60 keys now, 181/799 upstream defs resolve (was 131/799); 14 probed pairs still dead.
- 2026-12-01T01:10Z · **HIGH** · keymap · `boot.js:5599–5660` · `KeyMap.cpp:125–126` · **W9-UI-2** `runKeymapFunction` hard-codes 5 rows and delegates the rest to a host hook: no path from a `keymap.2da` row to `resolveGUIScriptFunction`, so 25 `ActionsWindow.*Pressed` rows + `GUICommon.LocationPressed/ResolveKey`, `GUICommonWindows.HardPausePressed`, `MenuWindow.AIPress` cannot dispatch engine-side. · **fixed r1632** (every keymap row resolves through `resolveGUIScriptFunction`, the acronym alias index included)
- 2026-12-01T01:10Z · **HIGH** · GUIScripts · `GUIScripts/PortraitWindow.js` · `Interface.cpp:733` · **W9-GUISC-3** EF_PORTRAIT never repainted the HUD portraits (host supplied the pane). · **fixed r1629 (`5b620086`)**; `OpenPortraitWindow` still absent (MED).
- 2026-12-01T01:10Z · **HIGH** · GUIScripts · `ActionsWindow.js` (3 exports vs 93 upstream defs), `GUIScript.js:1360–1420` · `GUIScript.cpp:10509–10530,10563` · **W9-GUISC-4 / W9-UI-3** `setActionIcon` dropped `BindDictVariable("QuickSlotButton")` + `SetHotKey`, so customisation always targeted slot 0, the quickspell slot computed `undefined - 3`, F1–F12 never fired. · **fixed r1629 (`d24630be`)**, verified (`GUIScript.js:1390,1432,1463,1752`); the folded 3-export architecture stays a documented structural deviation.
- 2026-12-01T01:10Z · **HIGH** · GUIScripts · `boot.js` EF_* dispatch · `Interface.cpp:758,776,808`; `Actions.cpp:5434,5896`; `Game.cpp:711` · **W9-GUISC-5** forced store / chapter text screen / ShowMap / GenerateMaze did nothing. · **3 of 4 fixed r1629** (GUISTORE, TextScreen, GUIMA registered); **`Maze` disproven for the BG2:EE target** — `Maze` exists only in `GUIScripts/pst/Maze.py`, so upstream's `PyImport_ImportModule("Maze")` fails on BG2/EE exactly as the port's logged refusal does (r1632).
- 2026-12-01T01:10Z · **HIGH** · GUIScripts · `Game.cpp:1668` path · `Game.cpp:1668` · **W9-GUISC-6** party-overflow "party is full" prompt never appeared (`PartyReform.OpenReformPartyWindow` unresolved). · **fixed r1629**
- 2026-12-01T01:10Z · **HIGH** · GUIScripts · `Start2.js:80`, `TextScreen.js:297` · `bg2/StartOpt.py:56–71`; `TextScreen.py QuitGame` · **W9-GUISC-2** main-menu **Options** dead-ends and the credits screen never quits — `StartOpt` and `QuitGame` have no port at all. · **fixed r1632**
- 2026-12-01T01:10Z · **HIGH** · GUIScripts alias · `boot.js:440–443` · `KeyMap.cpp:126` (`Toggle_AI → MenuWindow.AIPress`) · **W9-GUISC-28** the single-character lowercase alias cannot bridge an acronym (`AIPress`→`aIPress` vs export `aiPress`) → the BG2:EE `A` key is dead even with the module registered; same class latent for `GetGUISpellButtonCount`/`GetACBonuses`. · **fixed r1632**
- 2026-12-01T01:10Z · **HIGH** · Scriptable actor · `Scriptable/Actor.js:2902`, consumers `:4225`, `:4427`, `:4437`; `GameScript/Matching.js:215` · `Actor.cpp:11482–11505,7283,7297,6261` · **W9-SCRIPTABLE-1** invisibility/sanctuary/stealth mechanically inert: the real `isInvisibleTo` (port `:7466`) is never consulted by `getDefense` (attacker-invisible DEX strip, self-invisible +4 AC), `validTarget(GA_NO_HIDDEN)` or script matching — a `() => false` stub default is used. Still open from wave 7 F2. · **fixed r1632**
- 2026-12-01T01:10Z · **HIGH** · effects/spell · `core/Spell.js:407,447` · `Spell.cpp:126–127` · **W9-EFFECTS-1** `playDirectional` is never installed by boot (and drops `SFXChannel::Casting`): no spell casting sound ever plays and `caster.castingSound` is never set. · **fixed r1632**
- 2026-12-01T01:10Z · **HIGH** · journal · `core/Journal.js:33–47,97–112`; supplier `core/Game.js:200–203` · `Game.cpp:1068–1097`; `Interface.cpp:3040–3042`; `Actor.cpp:1570–1575` · **W9-GAMESCRIPT-1** journal feedback dead end-to-end: `hasMiscFeedback`/`getString`/`getStringSound`/`emit` are silent-default constructor seams, `services.journalOptions` is spread but set nowhere, `emit` has no consumer → "Journal updated" text + sound never appear; the pinning test injects the seams, hiding it. · **fixed r1632**
- 2026-12-01T01:10Z · **HIGH→MED (per-path analysis, kept for traceability)** · GUI events · `boot.js:4131–4135, 5137–5160` · `Interface.cpp:737–744,774–778`; `GameControl.cpp:2176` · **W9-UI-4** host stand-ins for two engine dispatch mechanisms (`EF_OPENSTORE`→`storeEvents.onOpen` before `setEventFlag`; `ActionsWindow.UpdateActionsWindow`/`SelectionChanged`→`guiHooks`) plus a faked `getWindow("ACTWIN")`. · **fixed for the EF_OPENSTORE half r1632** (the two HUD projections stay documented interim)
- 2026-12-01T01:20Z · **HIGH (ledger integrity)** · ledgers · `port-manifest{,.unverified,.done}.json` · — · **L-6** 492 entries / 215 targets: 25 dangling targets (10 point at the deleted `packages/core/src/formats/*`), 101/407 `done` entries list **no test**, 38 `notes` still cite the deleted `@grb/core`/`@grb/sim`, 61 `done` entries are `portPercent < 100` (three at 0: `GameControlDefs.h`, `GUIFactory.h`, `Slider.h`), 161 entries have no `target`. · **fixed r1632** (0 dangling, 0 stale notes, 159 mirror targets backfilled; the portPercent/test sub-claims do not reproduce on the current split ledger)
- 2026-12-01T01:20Z · **LOW (repo hygiene, rule 16)** · repo root · `scratch-textarea.js` · — · **L-7** a scratch probe is committed at the repo root although its own header says "not committed"; it is the only root-level `.js`. · **fixed r1632** (removed)
- 2026-12-01T01:20Z · **MED (rule 12, measured)** · whole tree · 148 `catch` blocks scanned · rule 12 · **L-4** 55 `catch` blocks log nothing (41 in hosts/platform adapters that must log via `mainLogger.event`/the injected hook; engine hits `GameData.js:233`, `MainLogger.js:103`, 7 `.catch(()=>{})` in `boot.js`). · **fixed for the engine + live host r1632**; the remaining platform-adapter catches are lookup-miss contract paths (see `known-issues.md`)
- 2026-12-01T01:20Z · **MED (rule 8, measured)** · tests · 826 test files vs 521 source files · rule 8 · **L-5** 89 source files are mentioned by no test; ~14 are gameplay-relevant (`GUIScripts/BGCommon.js`, `ImportGame.js`, `core/VarFile.js`, `EnumFlags.js`, `ResourceMgr.js`, `ServiceCache.js`, `Video/RgbaCanvas.js`, `plugins/GUIScript/Python*.js`, …). · **fixed for the gameplay-relevant sources r1632** (6 new pins); the rest are comment-only placeholders or bodyless media decoders

## 2026-12-06 · r1821 — GameControl.cpp closes: one unwired seam, four stale spans (fixed)

Phase-1 item 1.7 ([audit](archive/audits/audit-gamecontrol-2026-12-06.md) §5). 96 rows, **0 flags, 0 unresolved, 1
folded**; depth 65.8 % of the file's 66.5 % ceiling (1950 body LOC of 2931), i.e. 98.9 % of reachable.
GC-1/GC-2 moved to the archive; CIT-1 is the new open class.

| id    | Sev              | Port                 | Finding                                                                                                                                                                                                                                                                                                                                                                                  | Status                                                                                     |
| ----- | ---------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| CIT-1 | P4 (measurement) | every audited `.cpp` | `port-depth --cite-outside` reports 369 doc cites that overlap none of the upstream spans their JS body is paired with, in 26 files (Interface 157, FXOpcodes 52, Actor 47, IWDOpcodes 30, EffectQueue 23, Map 12, SDL20Video 11, …). Each is a question, not a verdict: a sub-rule cite or a seam borrowing a law is legitimate, but GameControl's four wrong spans were found this way | open — triage per file in the plan's §4 order; the mode never edits and never fails a gate |

## 2026-12-07 · r2043 — PST's level-up page: one disproven suspicion, two areas verified clean

| id  | Sev           | Port                      | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Status    |
| --- | ------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| P-1 | — (disproven) | `core/LevelUp.js:240–305` | Reading `prepareLevelUpActor`'s local `classes` map (`{name, level: newLevel, diff}`) suggested the object handed to `GUIScripts/LevelUp.js` dropped `newLevel`, which would have made `getNewSpells` read a `"undefined"` row and every level diff `NaN`. **Wrong**: the function _returns_ `check.classes` (`:305`), which carries `newLevel` (`canLevelUp` builds `{name, level, newLevel, idx}`, `:233`); the local map only feeds the core HP/save/THAC0/lore helpers. No change made. | disproven |

Verified clean (one line each, so later rounds do not re-audit blindly): `GUIScripts/LUCommon.js`'s
`getNextLevelExp`/`getNextLevelFromExp` against `LUCommon.py:15–25,250–260` (PST's own
`GetNextLevelExp` is a _different_ law — `pst/GUIREC.py:425–436`, and the port keeps them apart);
`GUICommon.getClassRowName` against `GUICommon.py:342–356` (clastext row name, not the Classes row).

## 2026-12-07 · r2045 — `TextArea.cpp`'s single flag read: the selection index is convention-free

Verified clean, so no row: `TextArea::SpanSelector`'s option index. Upstream derives it by walking
`subViews.rbegin()` in `OnMouseUp` (`:193–197`) **and** resolves it through the same reverse iterator
in `TextAtIndex` (`:160–169`), so the two cancel — a click selects the span it landed on whichever
way the array is ordered. The port indexes `spans` forward in all four places (`textAtIndex`,
`makeSelection`, `onMouseUp`, `onKeyPress`), which is the same behaviour and one invariant fewer;
`r2045-textarea-gui-rows.test.js` pins it, including the last-span case that a one-sided reversal
would break. The census's SHALLOW flag on `OnMouseUp` is the compression, not a dropped branch.
The 17 drifted cite ranges the read settled are the already-recorded GUI-5 class, not a new finding.

## 2026-12-07 · r2046 — `Window.cpp`'s two flags read: both documented folds, 15 more cites settled

Verified clean, so no row: `Window::TrySetFocus` (`:293–314`) — the port's `setFocused` implements
upstream's three exits in the same order (same target; the target cannot lock; the current focus
cannot unlock) and folds the transition into `#changeFocus`, which calls the old view's `DidUnFocus`
before the new one's `DidFocus`; and `Window::RegisterHotKeyCallback` (`:629–644`) — upstream's
find-then-erase before `HotKeys[key] = std::move(cb)` is dead against a `std::map`, so the port's
`hotKeys.set` is the same law, with the `key < ' '` refusal (`:631–633`) preserved and now pinned.
`r2046-window-gui-rows.test.js` holds both. The 15 cite ranges the read re-derived are the recorded
GUI-5 class (`Close` `27–46` → `31–52`, `DidDraw` `191–213` → `181–210`, `DispatchEvent` `489–611` →
`485–616`, …): the file's doc-block mismatch count is now 0, while `--cite-outside` keeps listing 16
cites that are deliberate cross-references inside `DispatchEvent`'s and `onMouseLeave`'s blocks.

## 2026-12-07 · r2051 (read only) — `core/Game.cpp`'s five SHALLOW rows are compressions, and one near-miss

`core/Game.cpp` (108 rows, 52.4 % depth) carried five SHALLOW rows and all five are faithful one-liners in
JS against a spelled-out loop upstream: `GetGlobalActorByGlobalID` (`:207–220`) is two `.find`s,
`GetPartySize` (`:510–523`) is `.filter(isAlive).length`, and `DelPC`/`DelNPC` (`:259–290`) are the splice
plus the same `-1` guards. No row here is work.

**The near-miss is worth recording.** `GetPC(slot, onlyAlive)` (`:222–237`) looks like "the slot-th alive
PC" — `for (pc : PCs) { if (IsAlive(pc) && !slot) return pc; --slot; }` — and that reading would have made
the port's `getPC(slot, true) = pcs[slot] if alive` wrong for every party with a dead member. It is not:
`slot` is `size_t`, so the `--slot` on a dead member **wraps to SIZE_MAX** and the `!slot` test can never
pass again — the dead member consumes the slot and the call answers null, which is exactly what the port
does. r1694 had already pinned this ("DISPROVEN: getPC(onlyAlive) indexes the array, the dead consume a
slot", `r1694-truthfulness-highs.test.js:114–129`), and the re-read agrees with it; the trap is that a
C++ unsigned decrement carries a law that the JavaScript spelling cannot show, so the pin stays as the
guard against a later "fix" that reads the loop without the type.

## 2026-12-07 · r2051 — the party/actor/map corpus's 19 remaining core flags: all factoring

Continuing the census order after `Interface.cpp` (r2049) and the opcode plugins (r2050), the next three
core files carried 14 flags between them — `core/Map.cpp` (5), `core/Scriptable/Actor.cpp` (5, one of them
the constructor's FEATURE-DROP) and `core/Inventory.cpp` (4). Every one is the port's **factoring**, and the
read is recorded so the next census pass can skip them:

| Row (span)                                     | Flag         | Where the law actually lives                                                                                                                                                                                                                                    |
| ---------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Map::SelectObject` (`:86–142`)                | SHALLOW      | same branch count as upstream (13); the JS is one statement per branch instead of upstream's block-per-case.                                                                                                                                                    |
| `Map::GetColor` (`:159–174`)                   | SHALLOW      | a getter over `this.Background` — one line, the same law.                                                                                                                                                                                                       |
| `Map::UpdateScripts` (`:424–646`)              | SHALLOW      | the body is complete but its two long limbs are extracted: `#updateMovement` (the `DoStep`/speed/dialogue walk) and `#updateInfoPoints` (`Map.cpp:610–646`), both cited at the call.                                                                            |
| `Map::GetActorCount` (`:1987–1999`)            | SHALLOW      | `actors.filter(...).length`.                                                                                                                                                                                                                                    |
| `Map::GetScriptableByDialog` (`:2098–2126`)    | SHALLOW      | JS has **more** branches (10 vs 4) because the port spells out the dialog-resref/`IsPartyMember` guards.                                                                                                                                                        |
| `Actor::Actor` (`:261–290`)                    | FEATURE-DROP | the one "dropped" token is `GameType`, i.e. `CFGCache.currentGameType != core->config.GameType` — the documented **AC-1** deviation (r1954): the tables are re-derived per boot instead of gated, and the field is kept for struct parity (`Actor.js:172–178`). |
| `Actor::OverrideVVC` (`:1289–1322`)            | SHALLOW      | JS has more branches (11 vs 6): the py-generated `ov_*` table is replaced by the `OV` map plus explicit arms.                                                                                                                                                   |
| `Actor::UpdateDrawingState` (`:8568–8604`)     | SHALLOW      | the vfx loop is `updateVvcCells` (the full body: disable-overlay skip, `SequenceFlags`/`STATIC` reposition, end-reached dict erase, `P_RELEASE`), and this method is upstream's three-step order around it.                                                     |
| `Actor::GetSoundFolder` (`:9217–9239`)         | SHALLOW      | JS has more branches (12 vs 3) for the same `soundfolders.2da` walk.                                                                                                                                                                                            |
| `Actor::GetArmorSkillPenalty` (`:11380–11427`) | SHALLOW      | one-line delegation to `getArmorSkillPenaltyParts`, which carries the whole out-param body (third-edition gate, proficiency zeroing, magical `-1` clamp, shield proficiency); pinned by `batch62-actor.test.js:294–313`.                                        |
| `Inventory::Init` (`:74–87`)                   | SHALLOW      | field initialisation, one statement per member.                                                                                                                                                                                                                 |
| `Inventory::HasItemInSlot` (`:233–246`)        | SHALLOW      | same four branches, `?.` spelling.                                                                                                                                                                                                                              |
| `Inventory::GetWeaponSlot` (`:1257–1261`)      | OVERLOAD     | the overload pair; the port keeps `getWeaponSlot()` and the renamed `getWeaponSlotFromQuick` the census already lists as the sibling row.                                                                                                                       |
| `Inventory::GetEquipExclusion` (`:1896–1909`)  | SHALLOW      | same two branches.                                                                                                                                                                                                                                              |

No row here is work, so the round's only change is this record (plus the `Game.cpp` near-miss above).

**Where the census stands after r2044–r2051** (`port-depth --all --seams`, 23 files, **66 flags**): every
file with three or more flags has now been read — `core/Interface.cpp` 10, `FXOpcodes` 7, `Game` 5, `Map` 5,
`Actor` 5, `View` 4, `Window` 4, `Inventory` 4, `TextContainer` 3 — and none of those reads found a real gap
except `Interface`'s **IF-1** (then open, blocked on display creation moving into the engine — closed in r2053, below). What is left is
nine files with one or two flags each: `GameData` (2), `GameScript` (2), `Button` (2), `TextArea` (2),
`VFS` (2, read at r1822), `Console` (1), `EventMgr` (1, read r1934), `ScrollBar` (1), `Slider` (1),
`Projectile` (1), `Spellbook` (1), `TTFFont` (1), `TTFFontManager` (1) — the next census-sized round.

## 2026-12-07 · r2052 — the last thirteen files' flags read: the census is now fully accounted for

The sweep's tail: eighteen flags over thirteen files, one or two each. Sixteen are the same shapes the
bigger files showed (compressions, extracted limbs, documented deviations, overload pairs), one is a small
real doc defect, and one is a census parsing limit worth writing down.

| Row (span)                                      | Flag     | Where the law lives / what it is                                                                                                                                                                                                                                  |
| ----------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GameData::GetEffect` (`:211–235`)              | SHALLOW  | a lookup over `effectNames`/`effectIds`; same branches.                                                                                                                                                                                                           |
| `GameData::GetSpecialSpell` (`:717–747`)        | SHALLOW  | two lines, three cites — a `??` chain over the special-spell map.                                                                                                                                                                                                 |
| `GameScript::FindLink` (`:1285–1298`)           | SHALLOW  | three branches vs two, `.find` spelling.                                                                                                                                                                                                                          |
| `GameScript::printFunction` (`:1333–1339`)      | OVERLOAD | the 3-arg form; the port implements the 2-arg form in `ScriptTables.js:54–62` (cited `:1323–1331`) and the 3-arg one composes it.                                                                                                                                 |
| `Button::IsAnimated` (`:338–353`)               | SHALLOW  | same four branches.                                                                                                                                                                                                                                               |
| `Button::SetPicture` (`:598–614`)               | SHALLOW  | JS has **more** branches (7 vs 2): the port spells out the `PICS`/`Unpressed`/`Pressed` arms upstream writes as a table.                                                                                                                                          |
| `Console::Console` (`:13–40`)                   | SHALLOW  | constructor initialisation, one statement per member (`:18–22` are the five `enabled` bits set inline).                                                                                                                                                           |
| `EventMgr::KeyEventFromController` (`:115–139`) | SHALLOW  | read clean at r1934; the mapping table is the JS `controllerKeyMap`.                                                                                                                                                                                              |
| `ScrollBar::AxisPosFromValue` (`:71–84`)        | SHALLOW  | the GUI-14 fix (r1943) — the Point-returning axis law, pinned by the horizontal-bar test.                                                                                                                                                                         |
| `Slider::DrawSelf` (`:22–36`)                   | SHALLOW  | the knob/slider two-arm draw, the same two branches.                                                                                                                                                                                                              |
| `TextArea::OnMouseUp` (`:187–202`)              | SHALLOW  | the r2045 read: the forward/reverse iterator pair cancels.                                                                                                                                                                                                        |
| `TextArea::DidUnFocus` (`:589–594`)             | UNCITED  | **real doc defect, fixed**: the joint `DidFocus / DidUnFocus` block wrote its second range as a bare `+ 589–594`, which the cite parser does not read, so the row looked uncited. Both ranges now carry the file name (and the parser limit is noted in the doc). |
| `Projectile::SetTarget` (`:835–839`)            | OVERLOAD | the recorded overload merge from §4 row 1.8 (r1778).                                                                                                                                                                                                              |
| `Spellbook::GetSpellInfoSize` (`:986–1003`)     | SHALLOW  | five lines vs fifteen, same three branches.                                                                                                                                                                                                                       |
| `VFS::BundlePath` (`:135–164`)                  | SHALLOW  | the CFBundle path walk; §6 row 1 (r1822) recorded the OS surface as the injected filesystem seam.                                                                                                                                                                 |
| `VFS::readonly_mmap` (`:625–633`)               | STUB     | the memory-map accessor has no JS counterpart by design — the seam hands out bytes, not mappings (§6 row 1).                                                                                                                                                      |
| `IWDOpcodes::ChillTouchPanic` (`:496–515`)      | SHALLOW  | the r2047 false flag (more JS branches than upstream).                                                                                                                                                                                                            |
| `TTFFont::GetGlyph` (`:29–160`)                 | SHALLOW  | the glyph cache path is the port's `createGlyphForCharSprite` + `createAliasForChar` helpers (`TTFFont.js:63–76`).                                                                                                                                                |
| `TTFFontManager::Import` (`:37–77`)             | SHALLOW  | the documented r1824 deviation: the bytes are stored and the face opened in `getFont`, because the platform seam creates a face at one size (`FT_Open_Face` + `FT_Set_Pixel_Sizes` collapse).                                                                     |

With this read, **every one of the census's 66 engine-wide flags has been read** and has a verdict: 60 are
the port's structure or a recorded deviation, four are instrument artefacts (**D-1**, **LB-2**, **LB-4**,
**LB-5**), one was then the open `IF-1` (closed in r2053, below), and one was a genuine doc defect (the `DidUnFocus` cite above, fixed).
`PSTOpcodes` is flag-free; `TextArea` is down to its one read compression.

## 2026-12-07 · r2053 — IF-1 closed: the engine owns display creation, so `WindowTitle` is the window title

The sweep's last open census row had a path after all. Upstream builds the title inside
`LoadGemRBINI` — while `config.GameName` is still `GEMRB_STRING`, `[resources] WindowTitle`
decides it (`Interface.cpp:1545–1553`; the read's own default is `GEMRB_STRING`, and an empty
answer appends "unknown game"). The constructor then hands the result to
`VideoDriver->CreateDisplay(Size(config.Width, config.Height), config.Bpp,
vars.Get("Full Screen", 0), config.GameName.c_str(), config.CapFPS == 0)`
(`Interface.cpp:451`, `:457–465`), whose `GEM_ERROR` is `ThrowException("Cannot initialize
shaders.")` (`:465–467`). The SDL driver turns the argument into the OS window title
(`SDL20Video.cpp:140` `SDL_CreateWindow(title, …)`).

What the port lacked was not the read but the **caller**: the engine's own
`Video.createDisplay` (`core/Video/Video.js:248–262`, `Video.cpp:39–52`) existed and was
unit-tested, but no production path called it — every host built its own canvas at
construction, with `""` as the title. r2053 makes `boot.js` the caller, in upstream's place
and order:

- `loadGemRBFeatures(ini, config)` fills `config.GameName` (`GEMRB_STRING` = `"GemRB"`,
  `InterfaceConfig.h:20`; the port keeps the bare name and lets a host append its version),
  with the missing-key and empty-value branches kept as upstream wrote them;
- boot calls `getVideoDriver().createDisplay(...)` right after `initVideo`
  (`Interface.cpp:457–465`) with the "Full Screen" var, `config.GameName`, `config.Bpp` and
  `config.CapFPS == 0`, and throws `Cannot initialize shaders.` on `GEM_ERROR`;
- deviation, the size: this host's canvas _is_ the window, so the pixel size is the driver's
  own `screenSize`, not `config.Width/Height` (a partial host config leaves those at 0 — the
  same rule `engineScreenSize` already documents);
- the title reaches the browser window: `createDriverDisplay(title)` in
  `platform-web/src/canvas-video.js` and `pixi-video.js` applies it through `SetWindowTitle`
  (`Video.h:121`), the adapter side of `SDL_SetWindowTitle`; an empty title — the host's
  construction-time surface, created before boot knows the name — leaves the stage alone.

`loadGemRBINI` still picks its vendored table with the two-way bg2ee/bg2 ternary, so IWD2's
and PST's own `WindowTitle` values wait for those games' rounds (both are data-blocked
milestones).

Pinned by `packages/engine/test/r2053-interface-display-title.test.js` (six tests): the four
`GameName` branches, a boot whose driver receives `"GemRB running Baldur's Gate 2"` (the
keyless harness detects bg2) and `"GemRB running Baldur's Gate 2 EE"` under
`gameType: "bg2ee"` — the title follows the game type's own table, rule 15 — plus the
`Cannot initialize shaders.` refusal. The verbatim row moved to
[`found-issues-archive.md`](found-issues-archive.md).
