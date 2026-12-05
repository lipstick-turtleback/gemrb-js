# Found issues — game-logic verification ledger

Every discrepancy found while verifying the ported game logic against the GemRB
oracle (`_blobs_/gemrb-master/gemrb/`) is recorded here in the same session, with a
UTC timestamp and a fix status. Fixed/disproven rows move to
[`found-issues-archive.md`](found-issues-archive.md). See AGENTS.md rule 18.

Status vocabulary: `open` (verified divergence, not yet fixed) · `disproven` ·
`fixed <round/commit>` (moved to the archive on fix). Wave 1 (combat/trading/
thieving/scripts/party, 2026-11-30 morning) is fully fixed — see the archive.

## 2026-12-05 · parity wave 13 — six-auditor 1:1 verification sweep (97 rows, verification-only)

Report: [`audit-parity-2026-12-05.md`](audit-parity-2026-12-05.md) with six per-slice reports in
[`audit-parity-2026-12-05/`](audit-parity-2026-12-05/). Six parallel auditors on disjoint
directory scopes (spine/platform, game/map/persistence, scriptable entities, effects/rules/items,
GUI/render, script layer + GUIScripts), oracle `_blobs_/gemrb-master/gemrb/` @ `cf82209`.
**No fix landed in this wave** — every row is `open`; batch order is in the report's §8.
Gate at the time of audit: `npm test` 5828 passed / 0 failed / 211 skipped, cites clean,
purity clean.

Headline: the machinery is essentially complete (132/132 `core/*.cpp` have a JS home, 98.0 %
method-name coverage outside the three link-table files, 629/426/139/14 script names exact); the
largest defect family is truthfulness (`STALE` 32 + `DEVIATION-UNDOCUMENTED` 14 = 47 % of rows).
One P0: S3-01.

| #     | Sev | Port                                                                                                                          | What (oracle)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Status |
| ----- | --- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| S3-01 | P0  | packages/engine/src/core/DisplayMessage.js:314–317                                                                            | `DisplayMessage.displayStringRef` never resolves a `GUIColors` index, so `format()` calls `color.packed()` on a number (oracle: core/DisplayMessage.cpp:194–198)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | open   |
| S1-11 | P1  | core/Interface.js:2362–2380                                                                                                   | `AddGameOverrides(home=true)` (the EE user-profile arm) is almost entirely missing, and its one hook no host supplies (oracle: core/Interface.cpp:208–253 (AddGameOverrides(true, config)), called at :353)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | open   |
| S1-14 | P1  | packages/platform-web/src/canvas-video.js                                                                                     | `createCanvasVideo` is not a conforming `Video` driver: 12 contract members missing, two of them on the live drawing path (oracle: core/Video/Video.h:118,134,140,142,144,146,162–165,198 (all pure virtual = 0), plus docs/engine/platform-interface.md "video (drawing primitives)")                                                                                                                                                                                                                                                                                                                                                                                                                                                   | open   |
| S2-12 | P1  | core/Searchmap.js:120–138 (+ core/Video/AreaView.js:509)                                                                      | `terrain.2da` is never consulted; the built-in table disagrees with it (oracle: plugins/AREImporter/AREImporter.cpp:89–111,250; unhardcoded/bg2ee/terrain.2da)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | open   |
| S1-01 | P2  | core/Interface.js:4435                                                                                                        | `destroyInterface` omits two `~Interface` resets: `Spellbook::ReleaseMemory` and the two `WindowManager` cursor statics (oracle: core/Interface.cpp:676–699 (:678–679 the two cursor statics, :694 the spellbook))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | open   |
| S1-13 | P2  | plugins/SDLAudio/SDLAudio.js:58                                                                                               | `SetChannelPosition` truncates the angle before dividing by π (spatial audio off by up to 1°) (oracle: plugins/SDLAudio/SDLAudio.cpp:27)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | open   |
| S1-15 | P2  | core/Interface.js:772                                                                                                         | `initVideo`/`initAudio` are dead laws: `bootEngine` hand-rolls a weaker version (oracle: core/Interface.cpp:1083–1092 (InitVideo), :1095–1105 (InitAudio), both called from the ctor at :319 and :580)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | open   |
| S2-01 | P2  | plugins/MOSImporter/MOSImporter.js:88                                                                                         | MOS V1 block palettes are channel-swapped (oracle: plugins/MOSImporter/MOSImporter.cpp:120–170)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | open   |
| S2-02 | P2  | plugins/AREImporter/AREImporter.js:232–236; plugins/AREImporter/AREFormat.js:118,177                                          | `AreaDifficulty` is 1 for ARE V1.0 areas (oracle: AREImporter.cpp:301–320,1482)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | open   |
| S2-04 | P2  | plugins/AREImporter/AREImporter.js:417                                                                                        | an empty area dialog does not clear the CRE dialog (oracle: plugins/AREImporter/AREImporter.cpp:1170)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | open   |
| S2-08 | P2  | docs/engine/specs/map-load-referee.md §A                                                                                      | `map-load-referee.md` §A is stale (oracle: AREImporter.cpp:1475–1636, Map.js:266–353,273)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | open   |
| S2-18 | P2  | core/Game.js (16 doc-comments), core/Map.js (11), core/Region.js, core/PathFinder.js                                          | doc-comment line numbers were written against an older oracle snapshot (oracle: the named functions they cite)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | open   |
| S3-02 | P2  | packages/engine/src/core/Scriptable/Actor.js:3242–3256                                                                        | `Actor::SetMap`'s first-area block drops `ApplyFeats()` and `ApplyExtraSettings()`; the JS comment asserts a `third` gate that upstream does not have (oracle: core/Scriptable/Actor.cpp:5080–5136)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | open   |
| S3-03 | P2  | packages/engine/src/core/Scriptable/Actor.js                                                                                  | 27 cites in `Actor.js` (lines 1437–2541) point at the wrong `Actor.cpp` limbs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | open   |
| S3-05 | P2  | DisplayMessage.js:193                                                                                                         | all eight `DisplayMessage.cpp` cites in `DisplayMessage.js` are shifted by 4–14 lines                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | open   |
| S3-09 | P2  | port-manifest.json entry target: packages/engine/src/core/Scriptable/Actor.js                                                 | the manifest claims `Actor.js` is simultaneously `partial 68%` (active) and `verified 100%` (done)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | open   |
| S3-10 | P2  | packages/engine/src/core/Journal.js                                                                                           | `core/Journal.js` has no manifest entry in any of the three ledger files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | open   |
| S4-10 | P2  | plugins/ITMImporter/ITMImporter.js:472 (thac0Bonus: ms.readWordSigned())                                                      | The port reads the ITM extended header's THAC0Bonus signed; upstream declares it ieWord THAC0Bonus = 0 (unsigned) and consumes it as int THAC0Bonus = hittingheader->THAC0Bonus + wi.launcherTHAC0Bonus; negated only when ReverseToHit. The difference is real for any header whose value has bit 15 set (upstream: +65536−n, port: −n). The deviation _is_ explained in the file header comment (ITM byte-decode block, "Deviation: GemRB keeps thac0Bonus unsigned … we read it signed so cursed (-to-hit) weapons work without porting that stat"), but rule 1 / the seven-check deviation register also requires a docs/engine/decisions.md entry — grep -n "thac0Bonus\ (oracle: core/Item.h:135 + core/Scriptable/Actor.cpp:6994) | open   |
| S5-01 | P2  | plugins/GUIScript/GUIScript.js, boot.js:5177–5495 (guiScriptSvc), boot.js:5712+ (guiScript)                                   | 95 of 278 Python-facing bindings have no counterpart (oracle: plugins/GUIScript/GUIScript.cpp:12811–13136)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | open   |
| S5-02 | P2  | same as S5-01                                                                                                                 | no recorded deviation for the Python-GUI replacement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | open   |
| S5-03 | P2  | port-manifest.done.json GUIScript entry ("loc":13588,"functions":13,"kind":"replaced","status":"not-started","portPercent":0) | ledger row for GUIScript.cpp is stale and self-contradictory (oracle: —)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | open   |
| S5-08 | P2  | core/GUI/TextSystem/TextContainer.js:205–212                                                                                  | exclusion zones: port jumps rows upstream leaves blank (oracle: TextContainer.cpp:199–214)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | open   |
| S6-01 | P2  | core/GameScript/StatTriggerLinks.js:1431-1444                                                                                 | hasinnateability is bound to a JS copy of HasInnateAbility, a function upstream never registers: the trigger table binds the name to GameScript::HaveSpell with the comment "these must be the same". Behaviour delta: the port resolves the trigger's _object_ and reads that actor's spellbook; upstream always reads the Sender's spellbook and additionally honours the LastMarkedSpell fallback (HaveSpell(0) with a marked spell). So HasInnateAbility([PC]) tests a different actor than upstream. (oracle: core/GameScript/GameScript.cpp:187, core/GameScript/Triggers.cpp:1260-1291)                                                                                                                                           | open   |
| S6-03 | P2  | core/GameScript/GSUtils.js:2016                                                                                               | AddXPCore's XP message reuses the display seam in single-argument form, which the host special-cases into the literal string Experience: <strref>; upstream resolves the strref through the TLK and prints it with GUIColors::XPCHANGE and STRING_FLAGS::SOUND. The player sees a raw number (e.g. "Experience: 36648") instead of the localized line, and the XP sound never plays. Hit by every AddXP2DA/AddXPVar/AddXPWorth with a positive first parameter. (oracle: core/GameScript/GSUtils.cpp:2521-2524)                                                                                                                                                                                                                          | open   |
| S6-05 | P2  | GUIScripts/ActionsWindow.js:1090-1107                                                                                         | The BG2:EE shift-cast / spontaneous casting path is missing: GemRB.PrepareSpontaneousCast has no engine implementation, so a shift-click on a spell button falls back to a plain SpellPressed. Upstream depletes the memorised slot (UnmemorizeSpell(spell, true, 2)), rebuilds spellinfo for the requested book type (SetCustomSpellInfo(…, 1 << type)) and returns the replacement spell's index (FindSpellInfo(…) - 1), which ActionsWindow.py:1117-1122 then casts with the shifted level. (oracle: plugins/GUIScript/GUIScript.cpp:11148-11172, GUIScripts/ActionsWindow.py:1110-1122)                                                                                                                                              | open   |
| S1-02 | P3  | core/Streams/Encryption.js:27–30                                                                                              | `core/Streams/Encryption.js` header describes a decryption policy the code no longer uses (oracle: core/Streams/DataStream.cpp:19–39, plugins/IDSImporter/IDSImporter.cpp:15, plugins/2DAImporter/2DAImporter.cpp:21)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | open   |
| S1-03 | P3  | core/Streams/SlicedStream.js:78–92                                                                                            | `sliceStream` turns a failed parent read into a silently short `MemoryStream` (oracle: core/Streams/SlicedStream.cpp:82–99)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | open   |
| S1-04 | P3  | core/LRUCache.js:40                                                                                                           | the generic `LRUCache` is dead and its one upstream user is a hand-written duplicate (oracle: core/LRUCache.h + core/Audio/BufferCache.h:32)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | open   |
| S1-05 | P3  | core/InterfaceConfig.js:329–335                                                                                               | `sanityCheck` throws where upstream logs and continues (oracle: core/InterfaceConfig.cpp:35–40)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | open   |
| S1-06 | P3  | core/InterfaceConfig.js:198–232                                                                                               | `loadFromDictionary` drops upstream's `Invalid GamePath` warning (oracle: core/InterfaceConfig.cpp:249–281 (Log(WARNING, "Interface", "Invalid GamePath detected ({}), guessing from the current dir!", testPath)))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | open   |
| S1-07 | P3  | core/MoviePlayer.js:120                                                                                                       | `MoviePlayer`'s `getMicroseconds` seam is supplied by no host (latent frozen-clock law) (oracle: core/MoviePlayer.cpp:102–126 (steady_clock::now, std::this_thread::sleep_for))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | open   |
| S1-08 | P3  | plugins/BIKPlayer/*.js                                                                                                        | movies: BIK/MVE/VLC players are metadata-only stubs, so `PlayMovie` cannot play anything (oracle: plugins/BIKPlayer/BIKPlayer.cpp (1468 lines) + GetBitContext/dct/fft/mem/rational/rdft (1033), plugins/MVEPlayer/MVEPlayer.cpp (448) + mvevideodec8/16 (1551) + mveaudiodec.cpp (65), plugins/VLCPlayer/VLCPlayer.cpp (161))                                                                                                                                                                                                                                                                                                                                                                                                           | open   |
| S1-09 | P3  | plugins/NullSound/NullSound.js                                                                                                | `plugins/NullSound` (the SDL `"none"` audio driver) has no counterpart; the port uses a null driver (oracle: plugins/NullSound/NullSound.cpp:11–24 (CreatePlaybackSource/CreateStreamable/LoadSound returning null handles), Interface.cpp:1095–1105)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | open   |
| S1-10 | P3  | core/Streams/MemoryStream.js:41–46                                                                                            | `MemoryStream.clone()` copies the encryption/big-endian flags upstream drops (oracle: core/Streams/MemoryStream.cpp:25–30)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | open   |
| S1-12 | P3  | core/ResourceMgr.js:14–17                                                                                                     | three in-scope comments still describe the deleted `@grb/core` package as live (oracle: n/a (AGENTS rule 4: "The former @grb/core package has been deleted … Do not reintroduce a separate core package"))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | open   |
| S1-16 | P3  | plugins/WAVReader/WAVReader.js:172–198                                                                                        | WAV `ReadSamplesIntoChannels` returns a different frame count than upstream (undocumented fix) (oracle: plugins/WAVReader/WAVReader.cpp:81–110)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | open   |
| S1-17 | P3  | core/Logging/Logging.js                                                                                                       | no `GemRB.log` writer: upstream always attaches one (oracle: core/Logging/Logging.cpp:98–118 (addGemRBLog, registered PLUGIN_INITIALIZER(addGemRBLog): always opens <GamePath>/GemRB.log, falls back to <CachePath>/GemRB.log, else logs "Could not create a log file, skipping!"))                                                                                                                                                                                                                                                                                                                                                                                                                                                      | open   |
| S1-18 | P3  | core/Interface.js:4322–4340                                                                                                   | `mainLoopFrame` sweeps timers with the _current_ clock; `Interface::Main` uses the sample from the previous frame (oracle: core/Interface.cpp:1029–1039 (the loop's time is assigned _after_ the timer sweep, at :1052))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | open   |
| S1-19 | P3  | boot.js:1058–1105                                                                                                             | resource-cache memo maps have no bound (each entry bounded by content, not by count) (oracle: n/a — the port-invented cache layer)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | open   |
| S1-20 | P3  | boot.js:3177                                                                                                                  | one uncaught `filesystem.openSync` on the music path can abort a track load (oracle: n/a (adapter contract): openSync is documented to _throw_ ENOENT (platform-node/filesystem.js:142–151), unlike the other three call sites which wrap it)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | open   |
| S1-21 | P3  | core/Video/AreaView.js:34                                                                                                     | browser vocabulary inside `core/`: the raster buffer is called `canvas` (oracle: AGENTS rule 14 ("must not reference, assume, or even mention the DOM, document/window/navigator, canvas elements … neither in code nor in comments") vs core/Video/Video.h's own name for the same concept: VideoBuffer)                                                                                                                                                                                                                                                                                                                                                                                                                                | open   |
| S2-03 | P3  | core/Map.js:296; plugins/AREImporter/AREFormat.js:165                                                                         | ARE `LastSave` is decoded and dropped (oracle: AREImporter.cpp:292,1481)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | open   |
| S2-05 | P3  | plugins/AREImporter/AREImporter.js:330,525                                                                                    | ARE doors lose their WED indices / `closedIndex` (oracle: AREImporter.cpp:928–960; core/TileMap.cpp:54–65)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | open   |
| S2-06 | P3  | plugins/AREImporter/AREImporter.js:404                                                                                        | ignoredFields.origScriptName is never stored under AF_NAME_OVERRIDE; a save loses the CRE's original scripting name (oracle: AREImporter.cpp:1128–1132)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | open   |
| S2-07 | P3  | plugins/AREImporter/AREImporter.js:415                                                                                        | ignoredFields.altName is stored only when non-empty; upstream stores it unconditionally for AREVersion::V1_0 (oracle: AREImporter.cpp:1163–1166)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | open   |
| S2-09 | P3  | plugins/WMPImporter/WMPImporter.js:56–64                                                                                      | WMP dual-stream offset quirk not reproduced (oracle: WMPImporter.cpp:96–100)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | open   |
| S2-10 | P3  | plugins/TISImporter/TISImporter.js:200–215                                                                                    | TIS corrupt-tile error repeats per tile (oracle: TISImporter.cpp:147–166)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | open   |
| S2-11 | P3  | plugins/WEDImporter/WEDImporter.js:385                                                                                        | 4-vertex HOVER wall polygon dropped (oracle: WEDImporter.cpp:302–346)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | open   |
| S2-13 | P3  | plugins/AREImporter/AREImporter.js:539 (exportArea)                                                                           | ARE writer omits tiled objects (oracle: AREImporter.cpp:1790–1792,2493–2511)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | open   |
| S2-14 | P3  | docs/engine/specs/feature-audit.md:319                                                                                        | the row claims door scripts "remain unslotted", infopoint scripts are "data-only" and containers "do not run a script slot", and links to the archived packages/sim/src/…; all four ARE implemented (oracle: AREImporter.cpp:970–983,795–798; Map.js:800)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | open   |
| S2-15 | P3  | plugins/AREImporter/AREFormat.js:508                                                                                          | the comment calls the empty-open/close-sound default fallback "unported"; AREImporter.js:361–366 implements it (oracle: AREImporter.cpp:970–983)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | open   |
| S2-16 | P3  | core/Game.js:411, :902,:936,:967                                                                                              | two port additions lack a decisions entry (oracle: Game.cpp:685–715,1429–1513,1920–2025)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | open   |
| S2-17 | P3  | plugins/GAMImporter/GAMImporter.js:823–831                                                                                    | IWD2/GemRB GAM `PCStats` layout unported (oracle: GAMImporter.cpp:357–421)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | open   |
| S3-04 | P3  | Actor.js:1436–1437                                                                                                            | `Actor.js` carries two consecutive doc comments for `forceScriptCheck`, the second stale and stamped "verified" (oracle: Actor::ForceScriptCheck is Actor.cpp:8390–8400. Actor.cpp:10626 is inside)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | open   |
| S3-06 | P3  | OverHeadText.js:235                                                                                                           | `OverHeadText.js` cites `FixPos`/`GetHeightOffset` twelve lines past their real positions (oracle: void OverHeadText::FixPos)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | open   |
| S3-07 | P3  | packages/engine/src/core/Scriptable/Scriptable.js:642.                                                                        | `Scriptable.js:642` cites `LeftDialog` at `Scriptable.cpp:1338–1341`, the real position is `:577–580` (oracle: Scriptable.cpp:577 is void Scriptable::LeftDialog)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | open   |
| S3-08 | P3  | packages/engine/src/plugins/DLGImporter/DLGImporter.js:79                                                                     | `DLGImporter.js` cites the signature check at line 92, it is line 18 (oracle: plugins/DLGImporter/DLGImporter.cpp:18:)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | open   |
| S3-11 | P3  | packages/engine/src/core/Scriptable/CombatInfo.js                                                                             | `ArmorClass::dump` and `ToHitStats::dump` are not ported (oracle: core/Scriptable/CombatInfo.cpp:172–182)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | open   |
| S3-12 | P3  | packages/engine/src/core/Scriptable/PCStatStruct.js:180                                                                       | `PCStatsStruct.initQuickSlot`'s default arm dropped upstream's `Log(DEBUG)` and kept only a comment (oracle: core/Scriptable/PCStatStruct.cpp:118–119)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | open   |
| S3-13 | P3  | packages/engine/src/core/Scriptable/PCStatStruct.js:236–245                                                                   | `PCStatsStruct.getSlotAndIndex`'s invalid-slot arm logs and then returns `undefined` values where upstream is `[[noreturn]]` (oracle: PCStatStruct.cpp:151–152 — default: error)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | open   |
| S3-15 | P3  | packages/engine/test/rest-interrupt.test.js:65                                                                                | the message-window display path is never exercised against the real `DisplayMessage`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | open   |
| S3-16 | P3  | packages/engine/src/core/Journal.js:86                                                                                        | `Journal.addJournalEntry` grew a sixth `entryChapter` parameter that upstream does not have (oracle: core/Game.cpp:1029 —)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | open   |
| S4-01 | P3  | core/EffectQueue.js:611,623,633,646,655,986,1515                                                                              | Seven cites point at the wrong line: RollDispelChance cites :2167–2183, function is at 1713; DispelEffects cites :2185–2198, actual 1697; AffectAllInRange cites :2200–2224, actual 2307; GetSavedEffectsCount cites :2226–2234, actual 2254; GetNextSavedEffect cites :2236–2248, actual 2186; RemoveLevelEffects cites :1603–1650, actual 1655–1697; MaxParam1 carries two contradictory cites (:1936–1952 and :1964–1978) while the two overloads live at 1963 / 1979. (oracle: core/EffectQueue.cpp)                                                                                                                                                                                                                                 | open   |
| S4-02 | P3  | core/GameData.js:1151,1360,1734,1743                                                                                          | getColor cites GetColor (GameData.cpp:1010–1017) — actual 564–571; modifyColor cites ModifyColor (:1019–1022) — actual 573–577; preloadColors cites PreloadColors (:999–1008) — actual 554–562; getSpecialSpells cites GetSpecialSpells / ReadSpecialSpells (:717–748) but ReadSpecialSpells does not exist in the oracle and GetSpecialSpells is an inline header accessor (GameData.h:208); only GetSpecialSpell is at 717. (oracle: core/GameData.cpp, .h)                                                                                                                                                                                                                                                                            | open   |
| S4-03 | P3  | core/Inventory.js:394                                                                                                         | // Interface::CheckItemType (Interface.cpp:3011–3014) — the function is at 3019. (oracle: core/Interface.cpp)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | open   |
| S4-04 | P3  | core/Item.js:257                                                                                                              | GetWieldedGradient (Item.h:189–192) — declaration is at Item.h:224. (oracle: core/Item.h)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | open   |
| S4-05 | P3  | core/Spellbook.js:484,928                                                                                                     | DepleteLevel (Spellbook.cpp:838–848) — actual 894; SetCustomSpellInfo (:1077–1098) — actual 1082. (oracle: core/Spellbook.cpp)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | open   |
| S4-06 | P3  | core/Projectile.js:191,203,212; core/ProjectileServer.js:32                                                                   | ProHeights (Projectile.h:14–20) — enum is at 35; ProjectileState (:22–31) — actual 43; Interface::Setup (Interface.cpp:322) — no such function exists (only SetupLoadGame at 2500; Interface.cpp:322 is inside Interface::Init); ProjectileServer (ProjectileServer.h:13–78) — the class starts at 23. (oracle: core/Projectile.h, core/Interface.cpp, core/ProjectileServer.h)                                                                                                                                                                                                                                                                                                                                                          | open   |
| S4-07 | P3  | core/CharGen.js:10,59,436                                                                                                     | Three cites send InitActorTables to Actor.cpp:1977–2060 (twice) and Actor.cpp:1676–1768; the function is defined once, at 1654 (forward-declared at 170, called at 274). Two different ranges for one function is itself the drift. (oracle: core/Scriptable/Actor.cpp)                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | open   |
| S4-08 | P3  | core/Effect.js:255; core/GameData.js:1484                                                                                     | HasDuration (Effect.cpp:142–155) — actual 135–144. Separately core/GameData.js:1484 holds an orphaned JSDoc block (GetItemUse (GameData.cpp:962–993) …) immediately above resolveTableValue, while getItemUse() itself (GameData.js:1519) has no doc comment — the GetItemUse law is documented on the wrong function. (oracle: core/Effect.cpp)                                                                                                                                                                                                                                                                                                                                                                                         | open   |
| S4-09 | P3  | core/EffectQueue.js:1225–1232                                                                                                 | The Protection:String display guard adds a second, invented condition: !s.hasEffectWithParamPair(target, fx.Parameter1, 0). Upstream suppresses the effect-name line only when target->fxqueue.HasEffectWithParamPair(fx_protection_from_display_string_ref, fx.Parameter1, 0). The port passes an actor where an effect reference is expected, and svc() defaults that member to () => null (core/EffectQueue.js:348), so today the branch is inert — but a host that ever supplies the service would start swallowing effect messages. (oracle: core/EffectQueue.cpp:1242–1245)                                                                                                                                                        | open   |
| S4-11 | P3  | plugins/ITMImporter/ITMImporter.js:493                                                                                        | Upstream reads the ext header's projectile-type byte into an ieWord local whose high byte is never initialised (ieWord ProjectileType; str->Read(&ProjectileType, 1);), then uses it in the BG1 "practicing arrows" hack pq \ (oracle: plugins/ITMImporter/ITMImporter.cpp:243–250,279)                                                                                                                                                                                                                                                                                                                                                                                                                                                  | open   |
| S4-12 | P3  | plugins/STOImporter/STOImporter.js:66–70                                                                                      | STORV9.0 (IWD/IWD2 stores, with the Capacity dword + 80-byte unknown3 block) is rejected outright; only STORV1.0, STORV1.1 and STORV0.0 parse. The code comment states the deferral ("STORV9.0 (IWD) has a different header and stays rejected until the IWD wave") and the gap is already recorded in docs/engine/archive/decisions-2026-11-28-to-29.md:6165 (STORV9.0 (T-01)), so it is a legal future-game gap, not a silent one. (oracle: plugins/STOImporter/STOImporter.cpp:30–32,92–99)                                                                                                                                                                                                                                           | open   |
| S4-13 | P3  | plugins/EFFImporter/EFFImporter.js:20–22,36–38,110                                                                            | Three JSDoc/const claims are wrong: (a) the record doc says resource @20 … (upper-cased ResRef) but readRTrimString preserves case (DataStream.h:36 = ReadRTrimString), and the port's own reader preserves it; (b) "Standalone EFF V2 file: 8-byte header + 264-byte V2 body (EFFImporter.cpp:29–73)" — GetEffect() seeks past 8 and GetEffectV20() seeks 8 more, so the v2 body starts at offset 16 and is 256 bytes; the cited 29–73 is Open()/fixAffectedLevels/FixSaveFlags, while GetEffectV20 is at 117; (c) EFF_V2_FILE_SIZE = 8 + 264 happens to equal the right total (272) with the wrong decomposition. (oracle: plugins/EFFImporter/EFFImporter.cpp)                                                                        | open   |
| S4-14 | P3  | core/Spellbook.js:663–672                                                                                                     | bonusSpells adds bonuses[i] for i < getSpellLevelCount(type) with no length check. Upstream asserts level <= bonuses.size() (debug-only; release reads out of bounds). In JS a row narrower than the book's level count yields undefined, so SlotCountWithBonus becomes NaN — and every later slot/bonus comparison in memorizeSpell/getMemorizableSpellsCount silently answers false instead of failing loudly (rule 12). (oracle: core/Spellbook.cpp:660–676)                                                                                                                                                                                                                                                                          | open   |
| S4-15 | P3  | core/GameData.js:1484–1517                                                                                                    | The GetItemUse JSDoc block is attached to resolveTableValue (see S4-08) and the function it describes (getItemUse, line 1519) carries none — so the ItemUse law is uncited at its own definition (rule 1) while a different function wears it. (oracle: core/GameData.cpp:962–993)                                                                                                                                                                                                                                                                                                                                                                                                                                                       | open   |
| S5-04 | P3  | plugins/TTFImporter/FNT.js:1–6                                                                                                | `FNT.js` is an invented module with a false upstream claim (oracle: _(none)_)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | open   |
| S5-05 | P3  | plugins/TTFImporter/TTFFontManager.js                                                                                         | `TTFFontManager` is reduced to one function (oracle: TTFFontManager.cpp:37,79,87)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | open   |
| S5-06 | P3  | core/GUI/TextSystem/Font.js                                                                                                   | glyph atlas not ported (oracle: Font.cpp:68,114,124,169,182)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | open   |
| S5-07 | P3  | core/GUI/TextSystem/Font.js:123–128                                                                                           | `getGlyph` fallback picks a different glyph (oracle: Font.cpp:235–244)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | open   |
| S5-09 | P3  | core/GUI/TextSystem/TextContainer.js:183–187                                                                                  | exclusion intersect guard changes control flow (oracle: TextContainer.cpp:135–145)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | open   |
| S5-10 | P3  | core/GUI/Label.js:96–100                                                                                                      | `LOWER_LABEL_TEXT` is read through a window path (oracle: Label.cpp:39,61)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | open   |
| S5-11 | P3  | core/GUI/EventMgr.js:362                                                                                                      | silent hotkey refusal (oracle: EventMgr.cpp:328–332)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | open   |
| S5-12 | P3  | plugins/BAMImporter/BAMImporter.js:210–257                                                                                    | BAM importer: three upstream limbs unported (oracle: BAMImporter.cpp:143–175,279; BAMImporter.h:47,52)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | open   |
| S5-13 | P3  | plugins/CHUImporter/CHUImporter.js:176–235                                                                                    | Linked-control id read as dword (IESDP) where GemRB reads a word; outcome identical because of the 0xffff mask (oracle: CHUImporter.cpp:283,345)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | open   |
| S5-14 | P3  | plugins/CHUImporter/CHUImporter.js:172–173                                                                                    | CHU textarea font order: port follows GemRB (0x0e = main), IESDP disagrees (oracle: CHUImporter.cpp:267–281)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | open   |
| S5-15 | P3  | core/GUI/View.js:838–841                                                                                                      | `willDraw() === false` dead branch (oracle: View.cpp:237–252)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | open   |
| S5-16 | P3  | core/GUI/ViewInterfaces.js                                                                                                    | `ViewInterfaces.js` is a metadata header only (oracle: core/GUI/ViewInterfaces.h)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | open   |
| S5-17 | P3  | plugins/GUIScript/GUIScript.js                                                                                                | no test pins the binding-name surface (oracle: —)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | open   |
| S5-18 | P3  | core/GUI/WindowManager.js:461–487 doc block                                                                                   | `WindowManager` cursor-comment precision (oracle: WindowManager.cpp:476–497)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | open   |
| S5-19 | P3  | core/GUI/Console.js:51                                                                                                        | `Console.cpp:98` names the wrong limb (oracle: Console.cpp:14 (ctor at :13))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | open   |
| S6-02 | P3  | core/GameScript/ActionLinks.js:807-829                                                                                        | Six action names are registered that upstream deliberately leaves unbound: continuegame, disableai, waitforvoicechannel, playsoundthroughvoice, followpath, playdeadinterruptible. The first five make GemRB print "Couldn't assign function"; followpath does not exist anywhere upstream. The code comment calls this "documented deviation", but there is no decisions.md entry (rule 1). playdeadinterruptible is additionally a port-only spelling (upstream registers playdeadinterruptable, which the alias map re-registers, so the behaviour is right and only the primary name is invented). (oracle: core/GameScript/Actions.cpp:7884-7890,7947-7952, :6697-6702)                                                             | open   |
| S6-04 | P3  | core/GameScript/GameScript.js:201, ActionLinks.js:5204-5212, VariableLinks.js:113-120                                         | runtime.roll is not a declared ScriptRuntime member (the constructor only declares rand); the two dice limbs call runtime.roll?.(…) ?? 0. Boot patches the property afterwards (boot.js:4589), so the live path works — but any other construction (unit harness, a second runtime) silently degrades: StartRandomTimer then starts a timer with value 0, and SetGlobalRandom drops the core->Roll(int0,int1,int2) limb with no log line (rule 12). (oracle: core/GameScript/Actions.cpp:131-136,113-125)                                                                                                                                                                                                                                | open   |
| S6-06 | P3  | GUIScripts/ActionsWindow.js:1096                                                                                              | The comment cites GUIScript.cpp:10585–10620 for PrepareSpontaneousCast, but that range is GemRB_HasResource (:10598-10620); the real function is :11148-11172 (doc string :11131). The cite checker cannot catch this (the range is inside the file). (oracle: plugins/GUIScript/GUIScript.cpp:11148-11172)                                                                                                                                                                                                                                                                                                                                                                                                                              | open   |
| S6-07 | P3  | core/GameScript/ParseText.js:170                                                                                              | The merged-string ("s:…,s:…" context+name) path caps the value at 34 characters, which silently encodes upstream's buffer overflow: the C++ writes 6 * bytes and then up to 40 more into a 40-byte StringParam, i.e. 46 bytes into 40 (corrupting the first 6 bytes of string1Parameter). The port is right not to reproduce UB, but the choice is uncommented, so a future "fix" to 40 looks correct and is not. (oracle: core/GameScript/ParseText.cpp:288-296)                                                                                                                                                                                                                                                                        | open   |
| S6-08 | P3  | GUIScripts/ (no file) + core/Resources/game-sources.js:96-111                                                                 | The eight Autodetect*.py modules have no JS counterpart. Their role lives in detectGameType (game-sources.js), which replaces upstream's resource probing with "engine.lua present → bg2ee, else bg2". That is a real deviation (upstream CheckFiles probes START.CHU/STARTPOS.2DA/KITLIST.2DA/SONGLIST.2DA and adds a _hint_ with priority 90; the demo is detected from benevent/feine22 TTFs) and it is not recorded in decisions.md. (oracle: GUIScripts/AutodetectCommon.py, GUIScripts/bg2/Autodetect.py:11-31)                                                                                                                                                                                                                    | open   |
| S6-09 | P3  | packages/engine/test/r1336-gamescript-links-census.test.js:56-62                                                              | The pinned link census only asserts upstream→port coverage ("every upstream symbol resolves"); it never asserts the reverse, so port-only spellings are invisible to the gate. That is exactly how the six invented names of S6-02 survived, and how numcreatures, setarmourlevel, setregularname, setapparentname survived until r1708. (oracle: core/GameScript/GameScript.cpp:487-1120)                                                                                                                                                                                                                                                                                                                                               | open   |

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

Report: [`audit-engine-validation-2026-12-04.md`](audit-engine-validation-2026-12-04.md).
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
[`audit-gaps-2026-12-03.md`](audit-gaps-2026-12-03.md); all 18 rows are archived with their fix
status and pins at
[`found-issues-archive.md`](found-issues-archive.md#2026-12-03--r1707--behavioural-gap-sweep-inventory-gamedatagame-mapscriptablemovable).

**Nothing from this sweep is open**: 15 fixed with pins in
`r1707-gap-audit-pins.test.js`, one deviation re-affirmed and documented (MAP-3, the dead-script
slot), one recorded deviation made unconditional (MAP-4 / W-4), and one doc-vs-constant
truthfulness fix (GD-5).

## 2026-12-03 · r1704–r1705 — the last prose claim and the audio chunk geometry

Both rows from this tail are closed; see [`found-issues-archive.md`](found-issues-archive.md)
rows 35 and 36. With them, every P2 finding of the 2026-12-03 sweep is fixed, disproven on
evidence, or a recorded deviation at a platform seam.

| #   | Sev | Port                                         | Oracle                    | What                                                                                                                                                             | Status      |
| --- | --- | -------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 35  | P2  | `plugins/TISImporter/TISImporter.js:106–108` | `TISImporter.cpp:112–121` | `pvrzName`'s doc claimed the night marker is kept; upstream's `{:.4}` truncates it away. Comment corrected.                                                      | fixed r1704 |
| 36  | P2  | `plugins/WAVReader/WAVReader.js:169–186`     | `WAVReader.cpp:79–110`    | The channel split reads 4096 **bytes** per chunk (`channelSplitFrames(is16bit)`), matching upstream at both bit depths instead of sizing the scratch in samples. | fixed r1705 |

## 2026-12-03 · Full engine quality / sanity / compatibility sweep — **closed in r1702**

Full report: [`audit-engine-quality-2026-12-03.md`](audit-engine-quality-2026-12-03.md).
All 28 P0/P1 rows are archived in
[`found-issues-archive.md`](found-issues-archive.md#2026-12-03--full-engine-quality--sanity--compatibility-sweep-6-slices-all-open)
with their fix status and the test that pins each one. **Nothing from this sweep is open**
(r1702 fixed rows 1–15 and 18–28; r1703 closed row 16 and the bug-shaped P2s; r1705 closed the
bounds/wrong-branch P2s down to row 51):

| #   | Sev | Where                   | What                                                                                                    | Status                |
| --- | --- | ----------------------- | ------------------------------------------------------------------------------------------------------- | --------------------- |
| 16  | P1  | every source comment    | stale `File.cpp:NNNN` cites — closed by the `npm run check:cites` gate (16 166 cites verified, 0 stale) | fixed r1703           |
| 17  | P1  | `GUIScripts/GUIJRNL.js` | the port restores the remembered journal section where upstream always reopens on Quests                | deviation, documented |
| —   | P2  | report's P2 section     | all 46 notes are archive rows 29–51: fixed, disproven on evidence, or a recorded deviation at a seam    | closed (rows 29–51)   |

## 2026-12-02 · CHU window audit (all 476 BG2:EE window records: logic, parity, look)

Full report: [`audit-chu-windows-look-2026-12-02.md`](audit-chu-windows-look-2026-12-02.md).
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

## 2026-12-02 · BG2:EE portrait pane (hp text, AI button art)

Live check: the authored pane (`GUIW10` window 1, the pack the EE ladder picks at
1024×768) rendered by the real host, compared against the owner's BG2:EE capture.

| #   | Sev | Port                                          | Oracle                                               | Finding                                                                                                                                                                                                                                                                                                                  | Status                                    |
| --- | --- | --------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| 1   | P2  | `GUIScripts/PortraitWindow.js` (AI bind)      | `PortraitWindow.py:271–277`                          | The AI button drew a 35×54 classic `GUIBTACT` cycle 0 frame 46 inside the EE 71×48 authored frame — visibly garbled — because GemRB's `SetSprites('GUIBTACT', …)` is its fix for the _classic_ CHU's unusable AI control, while `GUIW10` control 6 already authors `GUILS10` cycle 10 (frames 0–3, the EE padlock icon). | fixed r1700 — pinned by `gui-hud.test.js` |
| 2   | P2  | `GUIScripts/PortraitWindow.js` (`addHPLabel`) | `PortraitWindow.py:210–215,231–237,77–81` (IWD only) | Every BG2:EE portrait shows `hp/maxhp` in the health-band colour at the top-left inset; the port showed no number at all because upstream creates `AddHPLabel` for IWD1/IWD2 only, and EE's `fonts.2da` has no `NUMFONT` row (the port's EE label uses the standard UI font and a one-line-tall frame).                  | fixed r1700 — pinned by `gui-hud.test.js` |

## 2026-12-02 · Portrait pane: the green selection frame lit only the first PC

Owner report: with three party members selected (three ground circles on the map) only
the first portrait carried the green frame.

| #   | Sev | Port                                        | Oracle                      | Finding                                                                                                                                                                                                                                                                                                                                                    | Status                                                                                      |
| --- | --- | ------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1   | P2  | `GUIScripts/PortraitWindow.js` (border law) | `PortraitWindow.py:386–391` | `EnablePortrait` asks `GemRB.GameIsPCSelected(pcID)` — every selected PC — unless a top window's `SelectionChangeHandler` owns the selection, in which case only `GameGetSelectedPCSingle()` is framed. The port keyed the frame on the single selection alone, and that value is non-null whenever one PC is selected, so only the first portrait lit up. | fixed r1701 — `gui-hud.test.js` pins both branches (multi-select frames, handler narrowing) |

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

The [platform shim audit](audit-platform-shims-2026-12-02.md) found 16 issues (A1–A10, F1–F6), all fixed in r1698. The rows are in the archive. Open from the same pass: none. Verified clean: the time seams (one clock), the node filesystem adapter, VFS path resolution, `FileStream.seek` bounds, and the save-overlay write seams.

## 2026-12-02 · SDL proxy audit

The [SDL proxy audit](audit-sdl-proxy-2026-12-02.md) found 14 issues over two rounds (S1–S14), all fixed the same day. The rows are in the archive. Verified clean: event queue, wheel accumulation, render state rules, window grab, and window events.

## 2026-12-02 · CHU verification

All 35 installed BG2:EE packs parsed under the stricter record validation. The [CHU audit](audit-chu-bg2ee-2026-12-02.md) contains the detailed census and fix status. Closed findings moved to the archive.

## r1694e (2026-12-03, the enter-game attach: root cause of the GameControl event gates)

| #   | Sev | Port                                                                          | Oracle                                                      | Finding                                                                                                                                         | Status |
| --- | --- | ----------------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | P1  | `core/Interface.js` (no attach), `core/GUI/GameControl.js:653,1640,1701,2818` | `Interface.cpp:878–882`, `GameControl.cpp:436,689,735,1672` | The port created the GameControl (`StartGameControl`) but never ran the enter-game attach, so `gc.window` stayed null forever. Because `!window |        | window->IsDisabled() |     | (Flags() & IgnoreEvents)`therefore always refused every event, the port had substituted a host-invented`services.ignoreEvents = () => inDialog() |     | cutscene`— the same answer the control's own`IgnoreEvents` flag already gives (`SetDialogueFlags`:2786,`SetCutSceneMode`:2706), but not upstream's expression and blind to the *window's* disabled state (a top window open). Now`attachGameControl()`ports`AddSubviewInFrontOfView(gc) / SetDisabled(false) / SetVisible(true) / Focus()`and`runEnterGame` calls it after the host's map entry; all four gates read the upstream expression and the seam is deleted. | fixed r1694e, pinned by `r1694-truthfulness-highs.test.js` (attach + gate), `r1678-reveal-details.test.js` (refusals: detached / disabled window), `gamecontrol-input.test.js`, `gui-spellbar.test.js` (real EE: ESC reset now needs a live game window) |

## r1693c (2026-12-03, wave-11 P2 drain — 6 fixed, 2 disproven, 4 still open)

Continuing down the wave-11 report's `P2 / still open` list, each row re-read
against the oracle before touching it:

| #   | Sev | Port                                                             | Oracle                       | Finding                                                                                                                                                                                                                                                                         | Status                                     |
| --- | --- | ---------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 1   | P2  | `core/Item.js:352`                                               | `Item.cpp:42–101`            | the default `makeQueue` was an add-only plain object (no `setOwner`/`checkImmunity`/`addAllEffects`), the twin of the `Spell.defaultQueue` defect fixed in r1686; now a real `EffectQueue` via `EffectQueueFactory.js`                                                          | fixed, `item.test.js`                      |
| 2   | P2  | `plugins/GAMImporter/GAMImporter.js:884–905`                     | `GAMImporter.cpp:262–288`    | the bestiary was read from the cursor the previous section left (familiars+400 for BG2, the maze end for PST) instead of `FamiliarsOffset` (PST) / `+72` (others) — a BeastsINI game lost it entirely. Upstream's own 4-byte read/write disagreement is reproduced with a FIXME | fixed, `gam.test.js`                       |
| 3   | P2  | `plugins/AREImporter/AREFormat.js:204–214`                       | `AREImporter.cpp:355–357`    | PST's extra `AUTOMAP_INI` header dword was never skipped, so every offset after the rest header shifted by four                                                                                                                                                                 | fixed, `are-writer.test.js`                |
| 4   | P2  | `plugins/AREImporter/AREFormat.js:157–164`, `AREImporter.js:208` | `AREImporter.cpp:301–320`    | V9.1 `OrigAreaDifficulty` was discarded ("phase C"), so `AreaDifficulty` was always 0 and neither `AreaCheck` nor `IniSpawn.2da`'s difficulty switch saw the area's tiers                                                                                                       | fixed, `are-writer.test.js`                |
| 5   | P2  | `core/DualClass.js:196`                                          | `DualClass.py:229`           | new THAC0 read by class _name_ column `"1"` instead of `GetValue(NewClassId-1, 0)`                                                                                                                                                                                              | fixed, `r1689-wave10-effects-tail.test.js` |
| 6   | P2  | `plugins/TLKImporter/TLKImporter.js:229`                         | `TLKImporter.cpp:83,426–431` | `hasAltTLK` read a `tlk` object the importer never holds; now its own `language`, fed from `parseTlk`'s header word through boot (`stringCache.getLanguage()`)                                                                                                                  | fixed, `r1690-wave10-plugins.test.js`      |
| 7   | P2  | `packages/platform-node/src/filesystem.js:203`                   | `VFS.cpp:439–456`            | `EEXIST` returned `statSync().isDirectory()`; upstream returns true on EEXIST unconditionally. Now faithful, with a rule-12 warning for the odd shape                                                                                                                           | fixed                                      |
| 8   | P2  | `scripts/mem-watchdog.mjs:107`                                   | —                            | the kill predicate matched the checkout by substring; now a per-argv path-prefix test, exported and pinned                                                                                                                                                                      | fixed, `mem-watchdog.test.js`              |
| 9   | P2  | `core/GUI/GameControl.js:635`                                    | `GameControl.cpp:1288`       | cursor index used `& IE_CURSOR_MASK` where upstream uses `& ~IE_CURSOR_GRAY`                                                                                                                                                                                                    | fixed                                      |
| 10  | —   | `plugins/WAVReader/WAVReader.js`                                 | `WAVReader.cpp:57–110`       | **disproven**: the 8-bit conversion and bytes-vs-samples accounting match the oracle after r1690 W10-PLG-4                                                                                                                                                                      | disproven                                  |
| 11  | —   | `core/DualClass.js:126`                                          | `DualClass.py:429`           | **disproven**: the base-stat gate mirrors `GUICommon.CanDual`; the modified-stat gate is `GUIScripts/DualClass.js canDualInto`, which already reads `pc.getStat`                                                                                                                | disproven                                  |

## r1694b (2026-12-03, wave-11 follow-up: the suite ran and four rows fell out)

The wave-11 fixes were checked with the full gate; four pins/rows surfaced:

| #   | Sev | Port                             | Oracle                                                          | Finding                                                                                                                                                                                                                                                                                                                                       | Status                                                                                                                                                                              |
| --- | --- | -------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | P1  | `GUIScripts/LevelUp.js:242`      | `LevelUp.py:79–80`, `Button.cpp:690–711`, `Control.cpp:326–333` | `DoneButton.MakeEscape()` was missing, so ESC hit `Window::OnKeyPress`'s `Close()` (`Window.cpp:681–683`) and could close Level Up mid-upgrade — the exact "we don't stack upgrades" case. Added; ESC now runs Done (one hotkey slot replaces MakeDefault's RETURN, which still activates the focused control through `Control::OnKeyPress`). | fixed r1694, pinned by `gui-levelup.test.js` (real EE) and `r1694-truthfulness-highs.test.js` (synthetic)                                                                           |
| 2   | P1  | `GUIScripts/GUISTORE.js:565–575` | `GUISTORE.py:1658,1687–1689`                                    | An ineligible stock/inventory row used `IE_GUI_BUTTON_LOCKED`, which `Button::OnPress` does **not** block, so a greyed row was still clickable; upstream starts `state = IE_GUI_BUTTON_DISABLED` and only SHOP_SELECT/STEAL/BUY promote it. Now `ButtonState.DISABLED`.                                                                       | fixed r1694, pinned by `r1666-wave10-guis2-1-bag.test.js` (its `isValidStoreItem: () => 1` fixture had been relying on `1 & F.Sell == 0`, i.e. on the disabled row being pressable) |
| 3   | P1  | `core/Game.js:1245–1262`         | `Game.cpp:2197–2224`                                            | `GetGlobalTint` read a `getHour` off the services bag that never carried one, so `?? 0` pinned every outdoor/daynight area to the NIGHT tint; now `this.time.getHour(this.gameTime)`. Pin re-derived (hour 12 → null, 23 → `[0x80,0x80,0xe0,0x40]`, 21/3 → `[0xe0,0x80,0x80,0x40]`, indoor → null).                                           | fixed r1694, pinned by `game-tint.test.js`                                                                                                                                          |
| 4   | P2  | test harness                     | —                                                               | `assert.equal(manager.modalWindow(), null)` on a live `Window` makes node:test `util.inspect` the whole window/interface graph: **>2 GiB and ~60 s** inside `gui-levelup.test.js` before it could even report the failure (the mem guard killed the run). Compare scalars (`assert.ok(x === null, …)`) in engine-tree assertions.             | recorded in `lessons-learned.md`; the Level Up assertions converted                                                                                                                 |

## r1694 (2026-12-03, wave-11 six-verifier sweep — 7 P0 rows: 6 real + 1 disproven, 25 P1/MED fixed, ~24 P2 open)

Six verifier subagents (world, scriptable, effects, uicore, guisc, services) audited
their slices read-only against the oracle; the consolidated record is
[`audit-wave11-report.md`](audit-wave11-report.md) (raw per-slice reports in `grb-tmp/`,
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
[`audit-wave10-report.md`](audit-wave10-report.md); raw verifier reports in `grb-tmp/`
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

## r1626 (2026-12-01, post-r1625 audio parity re-audit — report [`audit-r1625-audio-report.md`](audit-r1625-audio-report.md); raw subagent reports in grb-tmp/audit-r1625-*.md)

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

## Wave 8 (2026-11-30T22:21Z CHU-UI audit: CHU construction, window/event runtime, all 79 GUIScripts, binding census) — **V1 registry + V3 + V4 + V7 fixed r1629**; report [`audit-wave8-report.md`](audit-wave8-report.md)

Six parallel read-only audit subagents over the CHU UI surface (143 findings: 18 high / 42 medium / 61 low / 22 info; 58 disproven), plus a lead verification pass. Raw reports `grb-tmp/audit-w8-{chu-build,chu-runtime,hud,panels,screens,progression}.md`. Nothing fixed yet.

- 2026-11-30T22:21Z · **high** · GUI script dispatch · `GUI_SCRIPT_MODULES` (`boot.js:370–429`, 46 entries for 79 modules) lacks modules the **engine itself** dispatches to by name, and `runGUIScript` only warns on a miss (`boot.js:3406`): `EF_PORTRAIT`→`PortraitWindow.UpdatePortraitWindow` (Interface.js:4079), `EF_ACTION`→`ActionsWindow` (:4083), `EF_SHOWMAP`→`GUIMA.ShowMap` (:4094), `EF_OPENSTORE`→`GUISTORE.OpenStoreWindow` (:4109), `EF_TEXTSCREEN`→`TextScreen.StartTextScreen` (:4139), `partyOverflow`→`PartyReform` (Game.js:613), weather→`Clock.UpdateClock` (Game.js:902), gamepad Y/X→`GUIINV`/`GUIMA` (GameControl.js:1564–1566), NIDSpecial2→`GUIMA.OpenTravelWindow` (boot.js:4058), credits→`GUISONGS` (GUIMOVIE.js:121), feats→`LUCommon.ApplyFeats` (Actor.js:4912). Two host bypasses (`apps/game/gui-window.js:769–819`, `boot.js:5145–5157`) hide it — rule 13 stand-ins to delete once registration lands · **fixed r1629 (registry half)** — PortraitWindow, ActionsWindow, GUIMA, GUISTORE, TextScreen, PartyReform, Clock, GUIINV, GUIREC, GUIPR, GUIJRNL, GUISONGS, LUCommon, CommonWindow registered in `GUI_SCRIPT_MODULES` (boot.js); `PortraitWindow.updatePortraitWindow` and `LUCommon.applyFeats` exports added (they were folded/missing); `openTravelWindow` call site now passes the facade svc; pinned in `r1629-wave8-pins.test.js`. Host bypasses (`gui-window.js:769–819`, `boot.js:5145–5157`) remain until the CHU-GUI milestone · partly fixed
- 2026-11-30T22:21Z · **high** · missing GUIScripts · `GUIScripts/bg2/StartOpt.py` (63 lines) is unported **and** the only unregistered `SetNextScript` target in the tree (30 distinct targets, 29 registered) → main-menu Options dead-ends (`Start.js:72`, `Start2.js:74`); also unported: `bg2/QuitGame.py` (so `TextScreen.py:185`'s `25ecred → SetNextScript("QuitGame")` was dropped from `TextScreen.js`), `bg2/DemoEnd.py`, `bg2/Autodetect.py` · **fixed r1632** — StartOpt/QuitGame/DemoEnd ported and registered (w9-GUISC-2 section above); `Autodetect` stays unported by design (a config-time game-type detector the host injects — `decisions.md` r1632)
- 2026-11-30T22:21Z · **medium** · action bar · `setActionIcon` installs no quickslot hotkey: the oracle calls `SetHotKey(GEM_FUNCTIONX(Function), 0, true)` + `BindDictVariable("QuickSlotButton", Function-1)` (`GUIScript.cpp:10515,10563`), the port only set `btn.value`, so F1–F12 never reached the bar · **fixed r1629** — `setActionIcon` now does `BindDictVariable("QuickSlotButton", Function-1)` / `SecondLevelActionButton` per the SettingButtons state (GUIScript.cpp:10515–10521) and `SetHotKey(GEM_FUNCTIONX(Function),0,true)` (:10563); `setSpellIcon`/`setItemIcon` set the hotkey with a tooltip (:6439/:6579); the unconditional `btn.value = Function-1` was dropped (BindDictVariable already SetValues, Control.cpp:188 — upstream keeps the original value while customizing). Pins: `r1629-wave8-pins.test.js` (w8-V3)
- 2026-11-30T22:21Z · **medium** · GUIMG · `selectMageSpells` writes `CurrentIndex` onto the shared cached `Spell` (`GUIMG.js:315–316`, `GameData.getSpell` → `SpellCache` entry) — the same rule-5 defect fixed in wave 7 V5, not applied here — and dereferences `getSpell("")`'s `null` when a book entry is missing → `TypeError` during page build · **fixed r1629** — per-call shallow copy for `CurrentIndex` (rule 5, same class as w7 V5) + null-safe `spell?.CurrentIndex` in the remove handler; pinned in `r1629-wave8-pins.test.js`
- 2026-11-30T22:21Z · **medium** · window lifetime · no `~WindowManager` equivalent: `closeAllWindows()` only queues into `closedWindows` and `destroyClosedWindows()` is reachable only from `makeWindow()`, so teardown/restart never frees queued windows or their video buffers (`core/GUI/WindowManager.js`, report #2) · **fixed r1629** — `WindowManager.dispose()` mirrors `~WindowManager` (WindowManager.cpp:78–86: closeAllWindows + destroyClosedWindows + gameWin=null), wired into the host per-boot teardown (`apps/game/main.js`); pinned in `r1629-wave8-pins.test.js`
- 2026-11-30T22:21Z · disproven · GUICommon · "`setGamedaysAndHourToken` treats gameTime ticks as seconds (15× too large)": the port divides by 7200/300/60 exactly as `GUICommon.py:118–131`; inputs are ticks on both sides (`GUICommon.js:401–418`) · **disproven**
- 2026-11-30T22:21Z · adjusted · level-up · "`maximumHP: true` makes the HP-roll branch unreachable": `LUCommon.js:294–300` does read `GetVar("Maximum HP")` + difficulty, so rolling is reachable; only the boot seam hardcodes `maximumHP: true` (`boot.js:6247,6252`) → the two level-up paths disagree (high→medium) · **fixed r1641** (boot now passes `getVar` to `CharGen.setupHP`; pin `packages/engine/test/r1641-levelup-hp.test.js`)

## Wave 7 (2026-11-30T21:16Z full-engine code-quality + parity sanity audit: quality/purity, core/GUI, Scriptable+animation, core game/map/interface, effects/audio-video, plugins) — **V1–V6, V8 + save-path logs fixed r1629**; report [`audit-wave7-report.md`](audit-wave7-report.md)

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

## Wave 6 (2026-11-30T22:20Z audit: stores, GUIOPT/Start menus, GUIMG sequencer plan, fonts, core-2, GameScript 61-action/75-trigger sample) — fixed r1626; report [`audit-wave6-report.md`](audit-wave6-report.md)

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

## Wave 9 full-coverage audit (2026-12-01 UTC — report [`audit-wave9-report.md`](audit-wave9-report.md); 8 verifier subagents, 521 files / 186 183 lines, raw reports in `grb-tmp/audit-w9-w9-*.md`)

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
