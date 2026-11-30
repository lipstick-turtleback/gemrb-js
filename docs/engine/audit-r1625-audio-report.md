# r1625 audio parity re-audit — consolidated report (2026-12-01)

Four read-only subagent audits of the audio subsystem after the r1625 polish round;
raw reports in `grb-tmp/audit-r1625-{engine-core-audio,host-audio-seam,music-playlist,sound-decoders}.md`.
Oracle: `_blobs_/gemrb-master/gemrb/`. Fixed in r1626 (pins
`packages/engine/test/r1626-audio-parity.test.js` + updated r1625/audio-music pins).

## Verified divergences (all fixed in r1626 unless noted)

| ID | Sev | Finding | Port location | Oracle cite |
| --- | --- | --- | --- | --- |
| MP-D1 | HIGH | boot `getSound` `readSamples` treats `count` as frames; oracle counts flat interleaved shorts → music 2× fast, half the track dropped | boot.js getSound seam (~:2891) | SoundMgr.h:29, OGGReader.cpp:95–116, MusicLoop.cpp:115 |
| MP-D2 | med (rule 21) | `.mus` count line parsed unbounded; upstream `ReadLine(line,5)` caps at 4 chars → 9999 entries; port can OOM | MUSImporter.js:93–137 | MUSImporter.cpp:88, DataStream.cpp:120 |
| MP-D3 | med (rule 12) | `MusicLoop.stop()` refusal path has no log; inline comment claiming one is false | MUSImporter.js:289–293, MusicLoop.js:71–77 | MUSImporter.cpp:258–263 (silent upstream → port addition) |
| MP-D4 | med | headless no-op musicMgr proxy lacks `hardEnd`/`start`/`init`; `hardEndPL` throws TypeError | boot.js no-op proxy | MusicMgr.h:14–33, GUIScript.cpp:3862–3867 |
| MP-D5/D2 | med (rule 21+parity) | `MusicLoop.load` drain loop + non-blocking web `feed` → whole-track read-and-discard stall + hard cut; oracle blocks in SDL Feed and `Reclaim` keeps the queue on the same handle | MusicLoop.js:54–58, audio.js reclaim | MusicLoop.cpp:36–38, SDLAudio.cpp:247–252, :264–279 |
| D1 | med | `stopLooping` on a non-reserved source: oracle releases the channel immediately (`channel = -1` → `HasFinishedPlaying` true at once); port kept it "unfinished" for the 1 s fade | boot.js stopLooping/hasFinishedPlaying | SDLAudio.cpp:136–143, :168–179 |
| D3 | med | re-`enqueue` on a live source didn't halt the previous host node (double-play, `buffersInUse` pin) | boot.js enqueue | SDLAudio.cpp:101–128, ChannelManager.cpp:38–45 |
| EA-D1 | med | `playSpeech` lost the upstream `interrupt = true` default → PlaySound(isSpeech) didn't stop current speech | Playback.js:200 | Playback.h:50, Actions.cpp:1939 |
| EA-D2 | med (rule 12) | silent early-returns in AmbientSource.tick (×5), AmbientSource.enqueue `return -1`, AmbientMgr.tick `!active`, MusicLoop tick/fillBuffers, SpatialMonitor guards; AmbientMgr header falsely claimed all logged | AmbientMgr.js, MusicLoop.js, SpatialMonitor.js | rule 12 port additions |
| SD-1 | med | `soundDurationMs` WAV non-16-bit divided by channels twice (+ `bits/8`); 8-bit stereo wait half of oracle; `bits=0` → `Infinity` ms → `setWait(Infinity)` | boot.js:1551–1552 | WAVReader.cpp:170–172, SoundMgr.h:31–35 |
| D4 | low | steal threshold: oracle pool is 24 total incl. the reserved one → 23 stealable; port used 24 | boot.js SDL_MAX_CHANNELS use | SDLAudio.cpp:340, ChannelManager.cpp:25–33 |
| D5 | low | `setVolume`/stream volume dropped the enqueue-time `channelVolume` factor | boot.js setVolume, createStreamable | SDLAudio.cpp:108, :193–196, OpenALAudio.cpp:329–336, :415–419 |
| D6 | low | `+180` stereo angle branch + pseudoAtan2 + sinusoidal pan not reproduced — analyzed as **equivalent** for the 2-channel case (+180 cancels `AngleFromPoints`' reversed atan2 arg) | boot.js setPosition, audio.js pan | SDLAudio.cpp:24–37, Geometry.cpp:39–56 |
| D7/SD-9 | low (rule 12) | silent host refusals: non-Uint8Array `playSound`/`playMusic`, unknown-handle `fadeOut` | audio.js | rule 12 |
| D8 | low (rule 21) | `cancelled` Set unbounded on stale stop/fade calls | audio.js | rule 21 |
| D9 | low | engine-side `enqueue` didn't log a host play refusal (handle 0) | boot.js enqueue | SDLAudio.cpp:113–116 |
| EA-D3 | low | `Ambient.isEqualTo` compared `origin` by reference; oracle compares by value (latent, no callers) | Ambient.js:44 | Ambient.h:26, Point::operator== |
| EA-D4 | low | MusicLoop volume fallback `?? 0` vs upstream default 100 (AudioSettings.cpp:87) | MusicLoop.js:57,96 | AudioSettings.cpp:87–93 |
| SD-2 | low | WAV path missing `channels == 0 → 0` guard | boot.js soundDurationMs | SoundMgr.h:31–33 |
| SD-3 | low | `soundDurationMs` WAV read fixed offsets 22/24/34 + loose chunk scan; now reuses `parseWavHeader` | boot.js soundDurationMs | WAVReader.cpp:131–168 |
| SD-4 | low (rule 12) | silent `return 0` fallthrough in `soundDurationMs` | boot.js | rule 12 |
| SD-5 | low | `resolveSpeech` used `Math.round`; oracle truncates | boot.js resolveSpeech | GSUtils.cpp:549 |
| SD-6 | low | `parseWavHeader` RIFF check was case-insensitive; oracle memcmp is case-sensitive | WAVReader.js | WAVReader.cpp:125–128 |
| SD-7 | low (rule 21) | `decodeAcm` allocates from unvalidated header fields (upstream mallocs the same, but rule 21 wants a cap) | ACMReader.js | rule 21 guard beyond upstream |
| SD-8 | low | stub headers in decoder.js/unpacker.js overclaim "100% (ported)" | ACMReader plugin | — |
| MP-D6 | low | `#fillVar` advanced the parse index by the 9-char capped value, not the raw token length | MUSImporter.js:121–147 | MUSImporter.cpp:55–63 |
| MP-D7 | low | boot `openPlaylist` didn't split lone-`\r` line endings | boot.js openPlaylist | DataStream.cpp:120–139 |
| MP-D8 | low | music decode failure left `ready === false` forever → playlist wedged | boot.js getSound catch | MUSImporter.cpp:258–263 |
| MP-D9 | low | `MusicLoop.load` sized the chunk buffer from the pre-decode placeholder rate (44100) | MusicLoop.js:58–64 | MusicLoop.cpp:42 |

## Verified clean (highlights)

- BufferCache/LRUCache eviction law exact (evict-once-before-insert, duplicate no-op,
  front-scan-else-back; caps 40/60); A9 wraps exact incl. negatives; ACM band table ==
  unpacker.cpp:46–63; `synthesize` == decoder.cpp:23–175; A8 WAV zero-fill correct;
  WAVC/ACM header offsets in soundDurationMs match ACMReader.cpp:23–39; MUSImporter
  state machine token-for-token; MusicLoop 125 ms chunk/even/ramp-8/30 ms pacing ==
  MusicLoop.cpp:13–137; table wiring (readMusicTable/readSoundChannels/playAreaSong)
  == Interface.cpp:924–992,1109–1148, Map.cpp:2222–2281; r1625 seam laws (24+1 pool,
  fade, disposable, queue cap, idempotent setPosition, listener re-pan, M5 proxies)
  all test-pinned; engine purity clean (no browser references); Map.js call sites vs
  Map.cpp:2222–2281/2747–2768/3080/3113 clean.

## Disproven / accepted

- D6 accepted with analysis (2-channel equivalence, Geometry.cpp:44–56) — documented
  in code comment, no behavior change.
- EA-D5 (monitoredHandles/activeSources bounded only by housekeeping cadence) is
  upstream parity; r1626 adds housekeeping inside `addHandleToSource` as a marked
  port-side hardening. EA-D6/D7/D8 info-only, no action.
- A6/A7 (loud ACM failures), A10 (OpenAL-beyond-SDL), thread→tick, async-decode:
  intentional deviations confirmed (spec §5).
