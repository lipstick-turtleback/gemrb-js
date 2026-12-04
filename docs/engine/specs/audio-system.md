# Audio system — architecture law, port map, and polish plan (r1625)

How GemRB plays sound, where each piece lives in this repo, and the closed work
list for the r1625 audio polish round. Oracle: `_blobs_/gemrb-master/gemrb/`.

## 1. GemRB's two-layer audio law

**Decode layer (platform-free).** `SoundMgr` is a `Resource` plugin base
(`core/SoundMgr.h:14`): `WAVReader`, `ACMReader`, `OGGReader` decode into caller
buffers in bounded chunks via `read_samples(short* memory, size_t cnt)` — core
never holds a whole file. `SoundMgr::GetLengthMs` is the integer-truncation law
(`SoundMgr.h:29–35`). Music streams through `MusicMgr` plugins (`MUSImporter`)
into `core/Audio/MusicLoop.*`, chunked at `CHUNK_BUFFER_SIZE_MS = 125`
(`MusicLoop.cpp:13`).

**Output layer (the platform seam).** Core holds
`PluginHolder<AudioBackend> AudioDriver` (`core/Interface.h:285`), selected by
config `AudioDriverName` (`core/Interface.cpp:1099`), read via `GetAudioDrv()`
(`Interface.cpp:1319`). Core code only calls the abstract `AudioBackend`
(`core/Audio/AudioBackend.h:83–97`): `CreatePlaybackSource` / `CreateStreamable` /
`LoadSound` / listener / reverb. Callers: `AudioPlayback::Play/PlayDefaultSound/
PlaySpeech` (`core/Audio/Playback.cpp:107,143,159`), `AmbientMgr.cpp:264`,
reverb on map change (`Game.cpp:899`). Concrete drivers are plugins: `SDLAudio`
(SDL_mixer), `OpenALAudio`, `NullSound`. SDL specifics live only in
`plugins/SDLAudio/` — core never includes SDL headers.

## 2. Port map (who owns what here)

| GemRB piece                                                                                                                      | This repo                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `core/Audio/*` (AudioBackend contract, Playback, Ambient(Mgr), SpatialMonitor, MusicLoop, BufferCache, Settings, PlaybackConfig) | `packages/engine/src/core/Audio/*.js` — 1:1 port, platform-free                                                                                        |
| `core/SoundMgr.h`, `core/MusicMgr.h`                                                                                             | `packages/engine/src/core/SoundMgr.js`, `MusicMgr.js`                                                                                                  |
| `plugins/{WAV,ACM,OGG}Reader`                                                                                                    | `packages/engine/src/plugins/*Reader/` (OGG decode = host seam; browser `decodeAudioData`)                                                             |
| `plugins/{SDL,OpenAL,Null}Sound/Audio`                                                                                           | **stubbed by design** ("Readiness: replaced") — the driver role is the host seam                                                                       |
| `Interface::AudioDriver`                                                                                                         | `setAudioDriver(...)` in `packages/engine/src/boot.js`; the host `AudioService` is wrapped as the `AudioBackend` there (boot.js audio seam)            |
| host output                                                                                                                      | `packages/platform-web/src/audio.js` (`createAudioService`, Web Audio), contract in `packages/engine/src/core/Resources/contracts.js` (`AudioService`) |

This mirrors the video split (SDLVideo plugin ↔ canvas `VideoService`), so the
web adapter is the browser's "SDL driver" — not a deviation (rule 13/14).

### 2b. Which reader gets a sound — signature dispatch (r1630)

The resource class does **not** decide the format: `gamedata->GetResourceHolder<SoundMgr>`
walks every resource descriptor registered for the SoundMgr `TypeID` and takes the
first plugin whose `Import` accepts the stream (`core/ResourceManager.cpp:207–220`);
each reader claims its own bytes (`ACMReader.cpp:18–27`, `OGGReader.cpp:63–67`,
`WAVReader.cpp:120`). The registration table matters on EE data:

| plugin      | registered for                                                                      | cite                              |
| ----------- | ----------------------------------------------------------------------------------- | --------------------------------- |
| `ACMReader` | `acm`, `wav` — `WAVC` wrapper (ACM header at offset 28) or a raw `IP_ACM_SIG` dword | `ACMReader.cpp:18–27`, `:130–131` |
| `OGGReader` | `ogg`, **`wav`**, **`acm`** — “ees suck, eg. GAM_04.wav is actually an ogg file”    | `OGGReader.cpp:161–166`           |
| `WAVReader` | `wav` — RIFF/`fmt `/`data`, PCM only (`wFormatTag == 1`)                            | `WAVReader.cpp:120–171`           |

**BG2:EE converted its sound library to Ogg**: `AM0604.wav` (176857 B, 2 ch / 22050 Hz,
402197 PCM frames) and `AM0604B.wav` (mono, 173943 frames) are `OggS` streams inside
`.wav` resources, as is `GAM_04.wav` (299 ms). So on the default real-data target most
sounds are _OGGReader's_, not ACMReader's — a port that tries ACM first must not report
the miss.

Port: `plugins/OGGReader/OGGReader.js` ports the Import stage only (signature,
identification-header `channels`/`sampleRate`, and `ov_pcm_total` = the granule position
of the last set page, `samples = frames * channels`, `OGGReader.cpp:86–107`); the
`ov_read` sample loop is the host decode seam. `soundDurationMs` (`boot.js`) and the
browser adapter both dispatch by these signatures, so GetLengthMs
(`SoundMgr.h:29–35`) is correct for ACM, Ogg and PCM alike — it was 0 for every EE sound
before r1630 (voice waits, ambient chaining).

## 3. Behavioral bounds that must hold (and where they are pinned)

- **Decoded-buffer LRU:** `AudioBufferCache = LRUCache<BufferCacheEntry,
BufferInUse>` (`core/Audio/BufferCache.h:29`), fixed entry count — **40** in
  `AudioPlayback` (`Playback.h:54`), **60** in `AmbientMgr` (`AmbientMgr.h:87`).
  Evict-once-before-insert; scan from LRU front for the first _disposable_ entry
  (`handle->Disposable()`, `BufferCache.h:23–27`; OpenAL deletes and returns
  success = free, `OpenALAudio.cpp:144–154`); else evict the back
  (`LRUCache.h:143–158`). `Lookup` is const (no recency refresh); duplicate keys
  no-op. Port: `core/Audio/BufferCache.js`; pinned A7 in
  `packages/engine/test/r1619-wave2-fixes.test.js`.
- **Stream queue:** `STREAM_QUEUE_MIN_SIZE = 16384` bytes per stream queue,
  "don't increase too much since it will make the volume slider delay"
  (`AudioBackend.h:15`); SDL ring capacity = `audioChannels * minQueueSize`
  (`SDLAudio.cpp:363–365`), `Feed` blocks with `SDL_Delay(5)` until there is room
  (`:247–252`, backpressure). Port: web stream caps queued-ahead seconds and
  `feed` returns false when full (non-blocking backpressure).
- **Channel pool:** `Mix_OpenAudio(22050, …, 2, 1024)` + `ChannelManager::Init(24,
RESERVED_CHANNELS=1)` (`SDLAudio.cpp:17,333–341`); priority (speech) sources get
  reserved channel 0 and fail with an ERROR log when it is taken (`:347–352`);
  non-priority requests play on any free channel, else SDL_mixer steals the
  oldest (`Mix_PlayChannel`, tracked in `channelMap` with `finishedCallback`
  cleanup, `ChannelManager.cpp:38–52`). Port: 24+1 allocator in the boot seam.
- **Fade law:** `StopLooping` = `Mix_FadeOutChannel(channel, 1000)` and releases
  the channel only if not reserved (`SDLAudio.cpp:172–179`).
- **Volume law:** chunk volume `MIX_MAX_VOLUME * channelVolume/100`
  (`SDLAudio.cpp:108`), channel volume `* masterVolume/100` (`:156`),
  `SetVolume` takes percent (`:193–196`). Port: one host gain node per source,
  composed `master*channel`.
- **Spatial law:** `SetChannelPosition` angle = `int16(AngleFromPoints*180/π +
90)` (+180 on ≤2-channel hardware), distance = `min(255*dist/muteDistance, 255)`
  (`SDLAudio.cpp:24–37`), re-applied on config/position/listener changes
  (`:152–158, :396–405`). Web: angle→`StereoPannerNode`, distance→gain factor.
  Must be **idempotent** (SDL sets absolute pan/distance per call).

## 4. r1625 work list (from wave-5 audit `grb-tmp/audit-audio2.md` + map audit M5)

Engine (`packages/engine/src/core/…`):

1. **A9** — `Audio/Ambient.js` `getTotalGain`/`getTotalPitch`: apply the C++
   unsigned wraps (`ieWord` → `& 0xffff`, `Ambient.cpp:13–21`; `ieDword` →
   `>>> 0`, `:33–40`).
2. **A8** — `plugins/WAVReader/WAVReader.js`: zero-fill fmt fields beyond
   `fmtLen` like the oracle's `memset` + short read (`WAVReader.cpp:139–143`).
3. **M5** — rule-12 loudness when audio seams are absent: no-op logging proxies
   for `musicMgr`/`ambientMgr`/`updateSoundEffects`/`playSound` in `boot.js`
   when there is no audio driver (Map.js call sites stay silent today).

Boot seam (`packages/engine/src/boot.js`):

4. **A3** — `stopLooping()` = 1000 ms fade-out then stop; release the source from
   its channel only when not persistent/reserved (`SDLAudio.cpp:172–179`).
5. **A5** — port the 24+1 channel allocator (`ChannelManager` + `CreatePlaybackSource`
   :347–359): reserved speech channel with ERROR-refusal, steal-oldest when the
   24 non-reserved are busy, housekeeping drops finished sources.
6. Extract the adapter as an exported, testable factory `createHostAudioBackend`
   (same home: boot.js) so the laws above are pinned headlessly.
7. `createStreamable` passes `minQueueSize` through for the backpressure cap.

Web adapter (`packages/platform-web/src/audio.js` + `contracts.js`):

8. Add `fadeOut(handle, ms)` (gain ramp → stop; used by A3).
9. Fix `setPosition` to be idempotent (store per-handle base volume; pan
   absolute, distance factor from base — today repeated calls compound the
   attenuation, unlike `Mix_SetPosition`).
10. `createMusicStream(volume, minQueueSize)`: cap queued-ahead seconds at
    `2*minQueueSize` bytes worth; `feed` returns false when full (ring-buffer-full
    backpressure, `SDLAudio.cpp:247–252`); hard node cap as a leak guard (rule 21).
11. Rule-12 warns: no-AudioContext once, ACM-decode-fallback per sound with name.
12. Refactor the tentative-handle dance in `playBuffer` (allocate the handle up
    front); keep the cancelled-handle law (H-3).

Tests: `packages/engine/test/r1625-audio-polish.test.js` (A8, A9, seam laws
4–7 via the exported factory) + extend `packages/platform-web/test/audio.test.js`
(8–12). Ledger: found-issues rows A3/A5/A8/A9 → fixed r1625; decisions.md entry;
port-manifest notes + `npm run port:report`.

## 5. Deliberate deviations already recorded (do not "fix")

- A6/A7: ACM port throws on pathological band modes / malformed geometry where
  the oracle decodes garbage — loud failure per rule 12, recorded in the wave-5
  report.
- A10: occlusion mute + pitch rate implement the OpenAL behavior (SDLAudio's are
  nops); recorded r1187.
- SDL `Disposable()` returns `playing` (true = busy, `SDLAudio.cpp:56`) while the
  cache predicate must be true = free (OpenAL law) — oracle-internal inconsistency,
  recorded in found-issues.md (ad-hoc 2026-12-01); the port follows the OpenAL law.
- MusicLoop thread → per-frame `tick(now)` (r1190); weak_ptr → finished-check
  (r1187); host decode async (platform boundary).

## Records voice picker

Records uses GUIREC window 20 to list voice sets, preselect the character's
current set, audition a sample, and apply the choice on Done. Cancel and
Escape restore the previous set (`GUIRECCommon.py:120–202`).

BG2:EE ships its stock WAV resources in the active language's sounds
directory. The port lists that directory alongside the game and profile
directories, matching the localized resource mount in
`Interface.cpp:265–272`. Identical voice prefixes are merged
case-insensitively and the current set is matched the same way, since
installed filenames and stored names can use different case.

Play sends an existing resource to speech playback on the character's audio
channel (`GUIScript.cpp:3738–3751`). The port advances the preview index
after picking a valid sample, since advancing before play
(`GUIRECCommon.py:194–201`) could select a missing file on sparse sets.
It scans at most one pass and logs the absence of a playable sample. The
BG2:EE HUD test uses the installed voice list and reaches the speech
playback call with a real WAV resource in the original window.
