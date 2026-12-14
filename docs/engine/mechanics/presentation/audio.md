# Audio system — architecture law, port map, and polish plan (r1625)

[Executable tests](../../../tests/presentation/audio.test.js) · [Platform interface](../../platform-interface.md) · [SDL compatibility](../runtime/sdl-compatibility.md) · [Gap: the device](#gap-the-device)

How GemRB plays sound, where each piece lives in this repo, and what is still
open from the r1625 audio polish round. Oracle: `_blobs_/gemrb-master/gemrb/`.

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

| GemRB piece                                                                                                                      | This repo                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/Audio/*` (AudioBackend contract, Playback, Ambient(Mgr), SpatialMonitor, MusicLoop, BufferCache, Settings, PlaybackConfig) | `packages/engine/src/core/Audio/*.js` — 1:1 port, platform-free                                                                                                                              |
| `core/SoundMgr.h`, `core/MusicMgr.h`                                                                                             | `packages/engine/src/core/SoundMgr.js`, `MusicMgr.js`                                                                                                                                        |
| `plugins/{WAV,ACM,OGG}Reader`                                                                                                    | `packages/engine/src/plugins/*Reader/` (OGG decode = host seam; browser `decodeAudioData`)                                                                                                   |
| `plugins/SDLAudio/*`                                                                                                             | `packages/engine/src/plugins/SDLAudio/{SDLAudio.js,ChannelManager.js,RingBuffer.js}` — the driver, against the `Mix_*` API                                                                   |
| `plugins/NullSound/*`                                                                                                            | `packages/engine/src/plugins/NullSound/NullSound.js` — the driver boot installs when no device exists                                                                                        |
| `plugins/OpenALAudio/*`                                                                                                          | `packages/engine/src/plugins/OpenALAudio/OpenALAudio.js` — a metadata-only stub (8 lines: the header comment, no implementation); no host installs it, and GemRB's OpenAL driver has no port |
| the SDL_mixer library itself                                                                                                     | `packages/sdl/src/SDL_mixer.js` (`Mix_PlayChannel`/`Mix_Volume`/`Mix_VolumeChunk`/`Mix_FadeOutChannel`/`Mix_SetPosition`/channel reservation)                                                |
| `Interface::AudioDriver`                                                                                                         | `setAudioDriver(...)` in `packages/engine/src/boot.js` — `initAudioDriver` builds `SDLAudioBackend` from the host audio API, or `NullSound` headless                                         |
| the browser's audio device                                                                                                       | `packages/platform-web/src/sdl-audio.js` (`createSDLAudio`): a Web Audio `ScriptProcessorNode` as SDL's device, 22050 Hz, one output gain at 25%                                             |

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
| `OGGReader` | `ogg`, **`wav`**, **`acm`** — “ees suck, eg. GAM_04.wav is actually an ogg file”    | `OGGReader.cpp:162–166`           |
| `WAVReader` | `wav` — RIFF/`fmt `/`data`, PCM only (`wFormatTag == 1`)                            | `WAVReader.cpp:120–171`           |

**BG2:EE converted its sound library to Ogg**: `AM0604.wav` (176857 B, 2 ch / 22050 Hz,
402197 PCM frames) and `AM0604B.wav` (mono, 173943 frames) are `OggS` streams inside
`.wav` resources, as is `GAM_04.wav` (299 ms). So on the default real-data target most
sounds are _OGGReader's_, not ACMReader's — a port that tries ACM first must not report
the miss.

Port: `plugins/OGGReader/OGGReader.js` ports the Import stage only (signature,
identification-header `channels`/`sampleRate`, and `ov_pcm_total` = the granule position
of the last set page, `samples = frames * channels`, `OGGReader.cpp:86–107`); the
`ov_read` sample loop is the host decode seam. `soundDurationMs` (`boot.js`, exported and unit-tested) dispatches by these same
signatures — Ogg first, then ACM, then RIFF PCM — so GetLengthMs
(`SoundMgr.h:29–35`) is correct for ACM, Ogg and PCM alike; it was 0 for every EE
sound before r1630 (voice waits, ambient chaining).

## 3. Behavioral bounds that must hold (and where they are pinned)

- **Decoded-buffer LRU:** `AudioBufferCache = LRUCache<BufferCacheEntry,
BufferInUse>` (`core/Audio/BufferCache.h:29`), fixed entry count — **40** in
  `AudioPlayback` (`Playback.h:54`), **60** in `AmbientMgr` (`AmbientMgr.h:87`).
  Evict-once-before-insert; scan from LRU front for the first _disposable_ entry
  (`handle->Disposable()`, `BufferCache.h:23–27`; OpenAL deletes and returns
  success = free, `OpenALAudio.cpp:144–154`); else evict the back
  (`LRUCache.h:143–157`). `Lookup` is const (no recency refresh); duplicate keys
  no-op. Port: `core/Audio/BufferCache.js`; pinned A7 in
  `packages/engine/test/r1619-wave2-fixes.test.js`.
- **Stream queue:** `STREAM_QUEUE_MIN_SIZE = 16384` bytes per stream queue,
  "don't increase too much since it will make the volume slider delay"
  (`AudioBackend.h:15`); SDL ring capacity = `audioChannels * minQueueSize`
  (`SDLAudio.cpp:363–364`), `Feed` blocks with `SDL_Delay(5)` until there is room
  (`:247–252`, backpressure). Port: `SDLSoundStreamSourceHandle` allocates the
  same `audioChannels * minQueueSize` ring (`@grb/sdl`'s `Mix_*` feeds it), and
  `createStreamable(config, minQueueSize)` passes the size through. The web
  device pulls those bytes synchronously from the mixer, so the host never
  blocks a game frame.
- **Channel pool:** `Mix_OpenAudio(22050, …, 2, 1024)` + `ChannelManager::Init(24,
RESERVED_CHANNELS=1)` (`SDLAudio.cpp:17,333–341`); priority (speech) sources get
  reserved channel 0 and fail with an ERROR log when it is taken (`:347–352`);
  non-priority requests play on any free channel, else SDL_mixer steals the
  oldest (`Mix_PlayChannel`, tracked in `channelMap` with `finishedCallback`
  cleanup, `ChannelManager.cpp:39–52`). Port: the same 24+1 allocator in
  `plugins/SDLAudio/ChannelManager.js`, driven from `SDLAudioBackend.init()`
  (`Mix_AllocateChannels(24)` + `Mix_ReserveChannels(1)`).
- **Fade law:** `StopLooping` = `Mix_FadeOutChannel(channel, 1000)` and releases
  the channel only if not reserved (`SDLAudio.cpp:172–178`).
- **Volume law:** chunk volume `MIX_MAX_VOLUME * channelVolume/100`
  (`SDLAudio.cpp:108`), channel volume `* masterVolume/100` (`:156`),
  `SetVolume` takes percent (`:190–196`). Port: `SDLAudio.js` computes both
  products with the same truncating integer math and hands them to
  `Mix_VolumeChunk`/`Mix_Volume`; the mixer multiplies them per sample.
- **Spatial law:** `SetChannelPosition` angle = `int16(AngleFromPoints*180/π +
90)` (+180 on ≤2-channel hardware), distance = `min(255*dist/muteDistance, 255)`
  (`SDLAudio.cpp:24–37`), re-applied on config/position/listener changes
  (`:152–158, :396–405`). Port: the same formula in `SDLAudio.js`
  (`setChannelPosition`), with the int16 store and the 2-channel `+180` shift;
  `@grb/sdl`'s `Mix_SetPosition` applies it per sample. It is **idempotent**
  (SDL sets absolute pan/distance per call), which matters because SDL_mixer
  drops effects when a channel restarts.

## 4. The r1625 work list, and what became of it

Source: wave-5 audit `grb-tmp/audit-audio2.md` + map audit M5. The list is closed: what it
added is part of the law above, and what it asked for beyond that the design superseded.
It is recorded here so nobody re-plans the same items.

**What the plan added (law above now):**

- **A9** — `core/Audio/Ambient.js` `getTotalGain`/`getTotalPitch` apply the C++
  unsigned wraps (`return g & 0xffff` for the `ieWord` law, `Ambient.cpp:13–21`;
  `return p >>> 0` for the `ieDword` law, `:33–40`), inside a bounded interval.
- **A8** — `plugins/WAVReader/WAVReader.js` zero-fills the `fmt` struct and
  reads at most `fmtLen` bytes into it, then seeks past any extra fmt bytes —
  the oracle's `memset` + short read (`WAVReader.cpp:139–143`).
- `createStreamable(config, minQueueSize)` passes the queue size through to the
  ring (`SDLAudio.js`), so the backpressure cap is a parameter, not a constant.
- The channel allocator (item 5) exists — but in `plugins/SDLAudio/`, not in a
  boot factory: `ChannelManager.init(SDL, 24, 1)` + `CreatePlaybackSource`'s
  reserved-channel refusal and housekeeping.

**What the plan asked for and the design superseded:**

- Items 6, 8–12 assume a `boot.js` factory (`createHostAudioBackend`) and a
  `packages/platform-web/src/audio.js` host adapter with its own `setPosition` /
  `createMusicStream` / `fadeOut`. Neither file exists: the driver is the ported
  `plugins/SDLAudio/SDLAudio.js` and the web-side code is the _device_
  (`packages/platform-web/src/sdl-audio.js`), with the mixer laws living in
  `@grb/sdl`. Mixer behaviour the plan wanted to add per host is therefore
  already covered once, for both hosts, in `packages/sdl/src/SDL_mixer.js`.
- The plan's `packages/engine/test/r1625-audio-polish.test.js` **was** written: it pins
  A9 and A8 (the two unsigned wraps, the `fmt` zero-fill), and its driver-seam pins
  (A2/A3/A5) moved to `r1698-sdl-audio.test.js` when the literal `SDLAudio` port landed.
  The rest of the landed law is pinned by
  [the executable test](../../../tests/presentation/audio.test.js) (volume
  composition, the position formula, the fade, the reserved channel) and by
  `packages/engine/test/audio-*.test.js` for the abstract contract.
- **M5** (rule-12 logging proxies when no audio driver exists) was superseded:
  boot now installs `NullSound` instead of a null driver, so every audio call
  keeps upstream's "accepts and drops" contract (boot.js, wave-13 S1-09).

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

## Gap: the device

The test stops at the mixer call. Everything below it is device behaviour that a
headless run cannot prove, and it is deliberately not faked here:

- that Web Audio actually starts (`AudioContext` suspended until a user gesture,
  the `resume()` hook) and that the `ScriptProcessorNode` pulls the mixer's
  bytes at the device rate;
- that 22050 Hz avoids the fractional-frame misalignment the file's header
  describes at other rates;
- that a real `Mix_SetPosition` pan sounds where the angle says it should, or
  that a 1000 ms fade is audible;
- that the reference hardware's channel count matches `Mix_QuerySpec`, which is
  what decides the `+180` stereo shift.

Those need an audio device and a listener; the engine-side contract they rely on
is pinned above.
