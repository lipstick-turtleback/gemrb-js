# Found issues — game-logic verification ledger

Every discrepancy found while verifying the ported game logic against the GemRB
oracle (`_blobs_/gemrb-master/gemrb/`) is recorded here in the same session, with a
UTC timestamp and a fix status. Fixed/disproven rows move to
[`found-issues-archive.md`](found-issues-archive.md). See AGENTS.md rule 18.

Status vocabulary: `open` (verified divergence, not yet fixed) · `disproven` ·
`fixed <round/commit>` (moved to the archive on fix). Wave 1 (combat/trading/
thieving/scripts/party, 2026-11-30 morning) is fully fixed — see the archive.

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

## Wave 7 (2026-11-30T21:16Z full-engine code-quality + parity sanity audit: quality/purity, core/GUI, Scriptable+animation, core game/map/interface, effects/audio-video, plugins) — **open**; report [`audit-wave7-report.md`](audit-wave7-report.md)

Six parallel read-only audit subagents (118 findings: 4 high / 28 medium / 54 low / 32 info) + an independent lead verification pass (V-rows below are the ones I re-read against the oracle myself). Raw reports `grb-tmp/audit-w7-{quality,gui,scriptable,coregame,effects,plugins}.md`. Nothing fixed yet: the report is the record.

- 2026-11-30T21:16Z · **high** · GUIScript · `controlSetFont` stores the ResRef **string** in `control.font` while `Button.drawLabel` calls `this.font.stringSize/print` → `TypeError` on the first draw of a sequencer spell button; upstream resolves `core->GetFont` and dispatches on control type. `plugins/GUIScript/GUIScript.js:294–300` + `GUIScripts/GUIMG.js:766` vs `GUIScript.cpp:2552–2575` (r1627 regression) · **open**
- 2026-11-30T21:16Z · **high** · window management · `orderRelativeTo` captures `frontWin` **before** the reorder and re-reads `oldFront` before the splice, so `oldFront !== frontWin` is always false and the whole front-change block is dead (FocusLost/FocusGained, `trackingWin` reset, `hoverWin` recompute). `core/GUI/WindowManager.js:841–885` vs `WindowManager.cpp:193–243` · **open**
- 2026-11-30T21:16Z · **high** · actor refresh · `refreshEffects` zeroes AC's DEX/WIS bonus — `getDexterityAC`/`getWisdomAC` default to `() => 0` (`Actor.js:2883–2884`) and are never supplied by boot/game, while the real `Actor.getDexterityAC`/`getWisdomAC` (`:2156`/`:2180`, oracle-faithful) have **no engine caller**; `Actor.cpp:2794–2798`. Dropped-seam class; `actor-refresh.test.js:248` injects the seam itself, which hides it · **open**
- 2026-11-30T21:16Z · **high** · rest · partial rest (`hours < 8`) never recharges memorized spells: the oracle `while (remaining > 0 && level < 16) RestoreSpellLevel(level, -1)` loop was dropped on a comment that misreads `typemask = ~0` ("excluding every book") — upstream's own comment is `//allow any (including innates)`. `core/Scriptable/Actor.js:1495–1517` vs `Actor.cpp:9315–9349` + `:9290–9313`; `restoreSpellLevel` left orphaned (`:8776`) · **open**
- 2026-11-30T21:16Z · medium · spellbook/GUIMG · `getMemorizedSpells` writes `KnownCount/MemoCount/SpellIndex` onto the **shared cached** `Spell` (`GameData.getSpell` returns the `SpellCache` entry) and `GUIMG.buildSpellList` decrements them; upstream `GemRB.GetSpell` returns a fresh `PyDict` and frees it. `GUIScripts/Spellbook.js:389–415`, `core/GameData.js:810–820`, `GUIScripts/GUIMG.js:813–830` vs `GUIScript.cpp:8349–8375`, `Spellbook.py:127–146` (r1627) · **open**
- 2026-11-30T21:16Z · low · engine purity · `core/Video/AreaCensus.js` is a host area-picker (self-declared "web host; audit P10", residue of the archived `packages/core/src/world/areas.js`) with no engine consumer; `core/ResourceManager.js:26–70` carries a WFX decoder with no oracle counterpart (oracle only maps `IE_WFX_CLASS_ID → "wfx"`, `ResourceManager.cpp:59`) and `parseWfx` has no engine consumer · **open**
- 2026-11-30T21:16Z · medium (rule 21 hardening) · MOS importer · V1 `width/height` reach `new Uint8Array(w*h*4)` with only the block-table bound checked (V2 has a dimension guard) — a 20-byte corrupt MOS can request ~17 GB. `plugins/MOSImporter/MOSImporter.js:203–216` vs `:225`; oracle has the same unguarded `malloc` (`MOSImporter.cpp:29–34,88`), so this is JS-safety hardening, not a parity divergence · **open**
- 2026-11-30T21:16Z · medium · logging (rule 12) · ~120 `services.log?.(…)` optional-chained log calls silently drop their message when a host omits the hook, plus two silent `-1` returns in the save path (`Interface.js:1368,1384`) — the exact case rule 12 exists for · **open**
- 2026-11-30T21:16Z · ledger · `port-status.md` truthfulness · 76 files are nothing but the 8-line generated header yet claim `Readiness: 100%`, and 188 files carry the line overall; the report reads 100% for modules whose code lives under another name (`core/ItemMgr.js` → `core/ResourceMgr.js`) · **open**
- 2026-11-30T21:16Z · low · cross-cutting · structural mirroring was checked mechanically and is **complete**: every oracle `core/*.cpp` (63) has a same-named port file, every `core/` subdirectory has zero missing mirrors, all 47 oracle `plugins/*/` dirs exist except `Tracy` (profiler, intentionally unported). File-level parity is not the risk surface · verified clean
- 2026-11-30T21:16Z · low · rule 14 · whole-tree grep (`packages/engine/src`): 0 hits for `document.`/`navigator`/`elementFromPoint`/`localStorage`/`requestAnimationFrame`/`innerHTML`/`getContext`/`HTMLElement`/`aria-`/`title=`/`from "node:"`; `console.*` only inside `core/Logging/*` sinks. Engine purity holds · verified clean
- 2026-11-30T21:16Z · disproven · effect queue · `countEffects` "returns 0 where upstream uses −1/`0xffffffff` as a wildcard": there is no ref overload in `EffectQueue`; the `GUIScript.js:311–326` wrapper already maps an empty name to `0xffffffff` and an unresolved named ref to `op < 0 → 0`, exactly `EffectQueue.cpp:326–334` then `:2211–2232` · **disproven** (audit-w7-effects #1)

## Wave 6 (2026-11-30T22:20Z audit: stores, GUIOPT/Start menus, GUIMG sequencer plan, fonts, core-2, GameScript 61-action/75-trigger sample) — fixed r1626; report [`audit-wave6-report.md`](audit-wave6-report.md)

Six parallel read-only audit subagents; raw reports `grb-tmp/audit-w6-{sto,guiopt,guimg,fonts,core2,gamescript2}.md`. 77 findings + verified-clean/disproven lists. Fixed this round (pinned in `packages/engine/test/r1626-wave6-pins.test.js`, 6 pins):

- guiopt F1/F2/F5/F12 + guimg G1 step 1: GUIOPT/GUIMOVIE/GUISAVE/MenuWindow/GUICommon/GUIMG registered in `GUI_SCRIPT_MODULES` (boot.js); `GUIOPT.openQuitMsgWindow` exported (Interface.cpp:1102 RunFunction target). Note: bg2's `SetNextScript("StartOpt")` has no oracle file in this revision — the port's logged refusal is faithful, recorded disproven.
- core2 W6-1: `badSpellProtEntry.stat` = 0xffff (USHRT_MAX, GameData.h:43); stale pin in batch283 updated.
- core2 W6-2: `explodeStar` drops the trailing empty token (String.h:121–157); exported for the pin.
- gamescript2 W6-A1: `givepartygoldglobal` passes gold to `AddGold` as signed (`gold | 0`, Game.cpp:1414), same as `givepartygold`.
- saveload SL-3: `importSavedGame` sets `anotherArea` only when the NPCAreaViewed PC overrides and never for PST (GAMImporter.cpp:179–182).
- sto F1: StoreSession price uses the LAST ext-header's Charges (GUIScript.cpp:9143–9150 last-write-wins). F2: `putItemInBag` applies the vanish rule (expired/non-resellable never enter the bag, GUIScript.cpp:7580–7594). F3: `gulpDrink` reads/writes the BASE IE_INTOXICATION (GUISTORE.py:1910,1923).

Fixed r1626b (pins in r1626-wave6-pins.test.js, now 9): guiopt F3 quit-dialog Save arms `QuitAfterSave=1` (GUIOPT.py:459–464) consumed on GUISAVE close (GUISAVE.py:311–318); F6 Full Screen checkbox → `setFullScreen` seam → `Video.setFullscreenMode` (GUIScript.cpp:11518–11524, GUIOPT.py:176–178) via new `optCheckbox.onPress`; F7 engine `setGamedaysAndHourToken` sets all 7 date tokens (GUICommon.py:115–131 + SetFullDateTokens :703–716), host clock seam calls it after setCurrentDateTokens.

Fixed r1627 (G1 complete, pinned in r1627-guimg-sequencer.test.js, 6 pins): GUIMG sequencer/contingency half ported — loadCondition/loadExclusions, openSequencerWindow (window 6 editor, P0/P1/P2), updateSpellList/buildSpellList/contTypePressed/levelIncrease/Decrease/contingencyHelpSpell/DeleteSpell1-3/HelpCondition/Target, contingencyOk (CastSpellOnCondition/Sequencer:Store with Resource1-3+SourceRef, learns Source+"d") /contingencyCancel, openContingenciesWindow (window 7 list + dispel, :818 quirk preserved), EE contingencies button in initMageWindow (:61–78). New plugin wrappers: applyNamedEffect extended with resref2/3/source (GUIScript.cpp:11815–11818), getEffects (:11932–11990), dispelEffect (:8547–8560), getSpellCastOn (:12334–12347), controlSetFont (:2537–2545); Spellbook.getMemorizedSpells (Spellbook.py:127–148).

Open (deferred): guiopt lows; fonts F1 PNG decode (PST/IWD2 scope), F2 TTF iconv, F3 rule-12 logs; core2 W6-3..W6-6 lows; sto F4-F6 lows; CRE-06 non-BG2 layouts. gamescript2 verified 627/629 actions + 426/426 triggers covered, sample deep-clean.

## Wave 5 (2026-11-30T20:00Z audit: CRE importer, save/load round-trip, world map, audio fidelity, missing-parts sweeps of Map/Scriptable/VVC+script links/GUIScripts) — fixed r1624 (commit pending); report [`audit-wave5-report.md`](audit-wave5-report.md)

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

Fixed r1625 (audio polish round, plan [`specs/audio-system.md`](specs/audio-system.md), pins `packages/engine/test/r1625-audio-polish.test.js` + `packages/platform-web/test/audio.test.js`): **A3** stopLooping = 1000 ms fade (`SDLAudio.cpp:172–179`, host `fadeOut`), **A5** 24+1 channel allocator with steal-oldest + reserved refusal (`SDLAudio.cpp:17,340,347–359`, `ChannelManager.cpp:38–52`), **A8** WAVReader zero-filled short-fmt fields (`WAVReader.cpp:139–143`), **A9** Ambient ieWord/ieDword wraps (`Ambient.cpp:13–21,33–40`), **M5** rule-12 boot WARNING + once-only DEBUG no-op audio proxies when no driver (no-op `switchPlayList` returns 0 so saves don't diverge — save-pipeline-real pin). A2/A4 were already fixed r1623/r1624.

## Wave 4 (2026-11-30T17:05Z full-project audit: host/platform, video/sprites, importers A/B, FX opcodes 0x00–0x1FF, dialog/journal, stats/classes, game core, GUI) — fixed r1622 (commit 053f76f8)

Ten parallel audit subagents verified the port against the GemRB oracle
(consolidated ledger `grb-tmp/all-audit-findings.md`; report
[`audit-wave4-report.md`](audit-wave4-report.md)). 140 verified findings; all but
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
([`test-memory-report.md`](test-memory-report.md), runner `grb-tmp/scan-test-mem.sh`)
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

- 2026-11-30 (wave 1): Store/StorePricing/StoreSession/Highlightable/Container/Door/InfoPoint vs oracle (line-level); GameScript census — all 629 actions + 426 triggers resolve; interpreter core, action queue, variable links, matching/targets, parser; combat attack chain, to-hit/AC, damage chain, CombatInfo, projectile hit path; party selection/join/XP/rest/orders/formation/Map lookup (see archive + audit reports).
- 2026-11-30 (wave 2, per audit reports): SoundMgr/MusicMgr/Audio Playback+Settings+Ambient(Mgr)+SpatialMonitor/MusicLoop/Interface audio init/Map playAreaSong+resolveTerrainSound/Game changeSong+weather; EventMgr dispatch law, NextEventWindow/DispatchEvent, DrawCursor/DrawTooltip chains, Window dispatch, Control action keys, GameControl keys/mouse/cursor, SDL translation + sdl-input adapter, Button hotkeys, TextEdit/TextContainer editing; Logging plumbing (levels, gates, formatting, error()→throw); SaveGameIterator CanSave/slot lifecycle, SaveGameAREExtractor, SAV archive, WMP, GAM parse/write, CRE round-trip, effect serialization V1/V2, versions/CHR; journal, dialog handler/DLG parse, worldmap, spawns, spellbook/Spell/SPL/EFF/PRO importers, inventory equip/loot, chargen/levelup/dual, 2DA/IDS/TLK/WED, timers, fog, VVC/VEF. Detail in each audit's "verified clean" section (session transcripts).
