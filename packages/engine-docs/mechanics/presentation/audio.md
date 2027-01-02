# Audio system — architecture law, port map, and polish plan (r1625)

[Executable tests](../../test/presentation/audio.test.js) · [Cited numbers](../../test/presentation/audio.cites.test.js) · [Platform interface](../../../../docs/engine/platform-interface.md) · [SDL compatibility](../runtime/sdl-compatibility.md) · [Gap: the device](#gap-the-device)

How GemRB plays sound, where each piece lives in this repo, and what is still
open from the r1625 audio polish round. Oracle: `_refs_/gemrb-master/gemrb/`.

## 1. GemRB's two-layer audio law

During quickload the spatial monitor leaves sound sources unchanged while
game control is absent. The next update with a viewport checks area, screen
bounds and visibility again (`SpatialMonitor.cpp:67–92`, `audio-spatial-monitor.test.js`).

**Decode layer (platform-free).** `SoundMgr` is a `Resource` plugin base
(`core/SoundMgr.h:15`): `WAVReader`, `ACMReader`, `OGGReader` decode into caller
buffers in bounded chunks via `read_samples(short* memory, size_t cnt)` — core
never holds a whole file. `SoundMgr::GetLengthMs` is the integer-truncation law
(`SoundMgr.h:29–35`). Music streams through `MusicMgr` plugins (`MUSImporter`)
into `core/Audio/MusicLoop.*`, chunked at `CHUNK_BUFFER_SIZE_MS = 125`
(`MusicLoop.cpp:15`).

**Output layer (the platform seam).** Core holds
`PluginHolder<AudioBackend> AudioDriver` (`core/Interface.h:287`), selected by
config `AudioDriverName` (`core/Interface.cpp:1100–1101`), read via `GetAudioDrv()`
(`Interface.cpp:1320`). Core code only calls the abstract `AudioBackend`
(`core/Audio/AudioBackend.h:83–97`): `CreatePlaybackSource` / `CreateStreamable` /
`LoadSound` / listener / reverb. Callers: `AudioPlayback::Play/PlayDefaultSound/
PlaySpeech` (`core/Audio/Playback.cpp:107,143,159`), `AmbientMgr.cpp:264`,
reverb on map change (`Game.cpp:903`; see [Echo](#echo-of-the-place-echo-1)). Concrete drivers are plugins: `SDLAudio`
(SDL_mixer), `OpenALAudio`, `NullSound`. SDL specifics live only in
`plugins/SDLAudio/` — core never includes SDL headers.

## 1b. The music and ambient state machines

**Music** is a playlist, not a clip. `MusicMgr` (`core/MusicMgr.h:17–33`) exposes
`OpenPlaylist(name)`, `Start()`, `End()` (finish the current entry), `HardEnd()` (stop now),
`SwitchPlayList(name, hard)`, `PlayNext()` and the two predicates `IsPlaying()` /
`IsCurrentPlayList(name)`. The whole transition law is `MUSImporter::SwitchPlayList`
(`plugins/MUSImporter/MUSImporter.cpp:184–210`):

1. while playing, asking for the **same** playlist returns 0 and does nothing else
   (`:186–190` — "this fixed PST's infinite song start");
2. otherwise `hard` chooses `HardEnd()`, else `End()` (`:191–195`);
3. if a soft `End()` left the manager playing, the request is **parked** in `PLNameNew` and
   returns 0 (`:196–201`) — the track finishes before the switch;
   A second soft `End()` while the ending still plays changes only the parked name (port deviation, ENDTWICE-1): upstream
   has cleared the playlist's name by then, looks for `/ENDA1` and cuts the music off;
4. when nothing is playing, `OpenPlaylist` + `Start()` (`:204–207`); a playlist that will not
   open returns `-1` (`:209`).

Callers keep that contract: the area-music path skips the call when the same playlist is
already current unless a restart is forced (`core/Map.cpp:2261–2262`), the scripted song
action passes its `force` bit as `hard` (`core/GameScript/Actions.cpp:1863–1875`), and a
movie `HardEnd`s the music and `Start`s it again afterwards (`core/Interface.cpp:2136`,
`:2246`; quitting hard-ends it, `:2488`).

**Ambients** are a scheduler, not a loop. `AmbientMgr` (`core/Audio/AmbientMgr.h:35–52`)
holds one `AmbientSource` per area ambient and an `active` gate: `Deactivate()` clears the
gate and hard-stops every source (`core/Audio/AmbientMgr.cpp:134–139`), and `Tick` then
returns the idle **60 000 ms** wait (`:171–177`). With the gate open:

- the time slice is `SCHEDULE_MASK(GameTime)` = `1 << GetHour(time − hour_size/2)`
  (`includes/globals.h:158`, `AmbientMgr.cpp:184`); a source is disabled — and its stream
  stopped — when `IE_AMBI_ENABLED` is clear **or** the ambient's appearance mask misses that
  slice (`:204–211`);
- the first tick seeds `nextdelay = GetTotalInterval()`; while `lastticks + nextdelay > ticks`
  it just waits the remainder (`:213–224`);
- on fire, `IE_AMBI_RANDOM` picks `RAND(0, size−1)`, otherwise the ref index advances and
  wraps (`:228–232`); the next delay is again `GetTotalInterval()`, or **1000 ms** when the
  interval is 0 (`:234–239`);
- a point ambient out of earshot is not played, while `IE_AMBI_MAIN` never checks hearing
  (`:241–247`); main ambients get `ConfigPresetMainAmbient(gain, loop)`, point ambients
  `ConfigPresetPointAmbient(gain, origin, radius, loop)` (`:258–259`);
- 43 sounds in 20 areas vary in pitch each time they play, by 1 to 6 percent: ropes and wood that creak, gurgling sewers, voices. Port addition
  (rule 25; AMBIPITCH-1): upstream does that with OpenAL only (`OpenALAudio.cpp:319–326`; `SDLAudio.h:53` is empty). The port plays the
  sound at another speed, converted while it plays. The variances of pitch and volume are signed in the data, where `-1` and `-2` are common;
  upstream reads them as unsigned (`AREImporter.cpp:1227–1228`), so that five sounds lost or gained up to half their volume.

**A playlist that loops to a name it lacks (MUSLOOP-1).** Port deviation (rule 25): entries are found without regard to case, and a loop to
a name that is not in the list repeats the piece, with a warning. Upstream compares with case (`MUSImporter.h:20`) and then keeps
whatever number is left (`MUSImporter.cpp:142–150`), which may lie past the end of a shorter list. `chants` of BG1:EE loops to `a`, and its entry is `A`.

Movies are the one hard gate: `Interface::PlayMovie` calls `ambientManager->Deactivate()`
before the picture and `Activate()` after it (`core/Interface.cpp:2137`, `:2247`).

Port: `core/MusicMgr.js` + `plugins/MUSImporter/MUSImporter.js` (`switchPlayList`
`:242–260`) and `core/Audio/AmbientMgr.js` (`tick`, `AmbientMgr.js:334–365`). Pinned by
`packages/engine/test/audio-music.test.js`, `map-music.test.js`, `r1483-startsong.test.js`,
`audio-ambient.test.js` and `r1379-ambient-volume-trunc.test.js`. The one seam worth naming:
upstream always has a `GameTime`, so the schedule mask is never 0; a host that supplies no
clock seam gets `timeslice = 0`, which disables every ambient — the port logs that once
(`AmbientMgr.js:349–360`) instead of hiding it behind the per-ambient "disabled" line.

## 2. Port map (who owns what here)

| GemRB piece                                                                                                                      | This repo                                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/Audio/*` (AudioBackend contract, Playback, Ambient(Mgr), SpatialMonitor, MusicLoop, BufferCache, Settings, PlaybackConfig) | `packages/engine/src/core/Audio/*.js` — 1:1 port, platform-free                                                                                                                                                  |
| `core/SoundMgr.h`, `core/MusicMgr.h`                                                                                             | `packages/engine/src/core/SoundMgr.js`, `MusicMgr.js`                                                                                                                                                            |
| `plugins/{WAV,ACM,OGG}Reader`                                                                                                    | `packages/engine/src/plugins/*Reader/` — OGG decode is **engine** side: `OGGReader/vorbisfile.js` supplies `ov_open`/`ov_read` over a pure-JS stb_vorbis (`@modplayjs/stb-vorbis`), synchronous as libvorbisfile |
| `plugins/SDLAudio/*`                                                                                                             | `packages/engine/src/plugins/SDLAudio/{SDLAudio.js,ChannelManager.js,RingBuffer.js}` — the driver, against the `Mix_*` API                                                                                       |
| `plugins/NullSound/*`                                                                                                            | `packages/engine/src/plugins/NullSound/NullSound.js` — the driver boot installs when no device exists                                                                                                            |
| `plugins/OpenALAudio/*`                                                                                                          | `packages/engine/src/plugins/OpenALAudio/OpenALAudio.js` — a metadata-only stub (8 lines: the header comment, no implementation); no host installs it, and GemRB's OpenAL driver has no port                     |
| the SDL_mixer library itself                                                                                                     | `packages/sdl/src/SDL_mixer.js` (`Mix_PlayChannel`/`Mix_Volume`/`Mix_VolumeChunk`/`Mix_FadeOutChannel`/`Mix_SetPosition`/channel reservation)                                                                    |
| `Interface::AudioDriver`                                                                                                         | `setAudioDriver(...)` in `packages/engine/src/boot.js` — `initAudioDriver` builds `SDLAudioBackend` from the host audio API, or `NullSound` headless                                                             |
| the browser's audio device                                                                                                       | `packages/sdl/src/web/audio.js` (`createSDLAudio`): a Web Audio `ScriptProcessorNode` as SDL's device, 22050 Hz, one output gain at 25%                                                                          |

This mirrors the video split (SDLVideo plugin ↔ canvas `VideoService`), so the
web adapter is the browser's "SDL driver" — not a deviation (rule 13/14).

### 2b. Which reader gets a sound — signature dispatch (r1630)

The resource class does **not** decide the format: `gamedata->GetResourceHolder<SoundMgr>`
walks every resource descriptor registered for the SoundMgr `TypeID` and takes the
first plugin whose `Import` accepts the stream (`core/ResourceManager.cpp:207–220`);
each reader claims its own bytes (`ACMReader.cpp:18–28`, `OGGReader.cpp:61–69`,
`WAVReader.cpp:118–121`). The registration table matters on EE data:

| plugin      | registered for                                                                      | cite                              |
| ----------- | ----------------------------------------------------------------------------------- | --------------------------------- |
| `ACMReader` | `acm`, `wav` — `WAVC` wrapper (ACM header at offset 28) or a raw `IP_ACM_SIG` dword | `ACMReader.cpp:18–28`, `:132–133` |
| `OGGReader` | `ogg`, **`wav`**, **`acm`** — “ees suck, eg. GAM_04.wav is actually an ogg file”    | `OGGReader.cpp:162–166`           |
| `WAVReader` | `wav` — RIFF/`fmt `/`data`, PCM only (`wFormatTag == 1`)                            | `WAVReader.cpp:120–172`           |

**BG2:EE converted its sound library to Ogg**: `AM0604.wav` (176857 B, 2 ch / 22050 Hz,
402197 PCM frames) and `AM0604B.wav` (mono, 173943 frames) are `OggS` streams inside
`.wav` resources, as is `GAM_04.wav` (299 ms). (Where they live, since no loose file shows
them: `AM0604`/`AM0604B` in `data/AREA060B.bif`, `GAM_04` in `data/SFXSound.bif` — measured
through `chitin.key`. The 489 loose files in the installed `sounds/` directory are all voice
clips — no `AM*` or `GAM_*` name among them.) So on the default real-data target most
sounds are _OGGReader's_, not ACMReader's — a port that tries ACM first must not report
the miss.

Port: `plugins/OGGReader/OGGReader.js` ports the Import stage (signature,
identification-header `channels`/`sampleRate`, and `ov_pcm_total` = the granule position
of the last set page, `samples = frames * channels`, `OGGReader.cpp:95–120`) **and** the
sample loop: `readSamples` drives `ov_read` (`OGGReader.js:179–196`), whose libvorbisfile
semantics — LE int16, round-half-to-even, clamp — live in the engine-side shim
`OGGReader/vorbisfile.js` (`ov_read` at `:132–150`) over `@modplayjs/stb-vorbis`. There is
no host decode hook and no `decodeAudioData` call anywhere in the tree; the platform
boundary is the **device** only. Pinned by
[the decode test](../../test/presentation/audio.decode.test.js).
`soundDurationMs` (`boot.js:1029`, exported and unit-tested in
`packages/engine/test/r1624-wave5-pins.test.js:206–225`) dispatches by these same
signatures — Ogg first, then ACM, then RIFF PCM — so GetLengthMs
(`SoundMgr.h:29–35`) is correct for ACM, Ogg and PCM alike; it was 0 for every EE
sound before r1630 (voice waits, ambient chaining).

## 3. Behavioral bounds that must hold (and where they are pinned)

- **One read for a play:** only `GetBuffer` reads the file, and only on a miss (`Playback.cpp:188–209`). Whether a name exists is asked once
  in a game: armour asks at every step (SOUNDREAD-1, `engine-speed.test.js`).
- **Decoded-buffer LRU:** `AudioBufferCache = LRUCache<BufferCacheEntry,
BufferInUse>` (`core/Audio/BufferCache.h:32`), fixed entry count — **40** in
  `AudioPlayback` (`Playback.h:54`), **60** in `AmbientMgr` (`AmbientMgr.h:87`).
  Evict-once-before-insert; scan from LRU front for the first _disposable_ entry
  (`handle->Disposable()`, `BufferCache.h:25–30`; OpenAL deletes and returns
  success = free, `OpenALAudio.cpp:144–154`); else evict the back
  (`LRUCache.h:143–157`). `Lookup` is const (no recency refresh); duplicate keys
  no-op. Port: `core/Audio/BufferCache.js`; pinned A7 in
  `packages/engine/test/r1619-wave2-fixes.test.js`.
- **Stream queue:** `STREAM_QUEUE_MIN_SIZE = 16384` bytes per stream queue,
  "don't increase too much since it will make the volume slider delay"
  (`AudioBackend.h:17`); SDL ring capacity = `audioChannels * minQueueSize`
  (`SDLAudio.cpp:369–371`), `Feed` blocks with `SDL_Delay(5)` until there is room
  (`:250–255`, backpressure). Port: `SDLSoundStreamSourceHandle` allocates the
  same `audioChannels * minQueueSize` ring (`@gemrb-js/sdl`'s `Mix_*` feeds it), and
  `createStreamable(config, minQueueSize)` passes the size through. The web
  device pulls those bytes synchronously from the mixer, so the host never
  blocks a game frame.
- **What does not fit into the ring:** upstream's `Feed` waits inside (`SDLAudio.cpp:249–251`), and with it the film or the music. A page cannot wait,
  so the rest stands in line, the next piece behind it, and the mixer fills the ring from there (Port deviation, rule 25; FILMGAP-1). At most ten seconds
  wait. Before, only music came back for its rest: a film of Icewind Dale II starts with 0.8 seconds of sound for a ring of 0.37, and lost some of it.
- **A thread for the mixer:** upstream's SDL runs the audio callback on a thread of its own (`SDLAudio.cpp:303`), so a busy game leaves no hole in the
  sound. In a page the mixer first ran between two frames of the game, and every pause longer than 46 ms was heard. Now it runs on the browser's sound
  thread (SOUNDTHREAD-1). That thread shares no memory with the page, so both have the same mixer: the page's answers each `Mix_*` call and sends what
  was called, the thread's makes the sound and tells which channels have ended (`packages/sdl/src/mixer-thread.js`). Four seconds of music lie ready
  there, and its volume is applied while it plays. The echo runs there too. Before the first click, and in a browser that refuses the thread, the page
  mixes as before.
- **Output rate:** Port deviation (rule 25; MIXRATE-1): upstream opens the mixer at 22050 Hz (`SDLAudio.cpp:339`). Most sounds of BG2:EE have that
  rate, but the voices the Enhanced Edition added have 24000 Hz, and 86 of its 546 pieces of music 44100 or 48000 Hz. The port opens 44100 Hz with a
  buffer and a ring of the same length in time.
- **Speed of music:** Port deviation (rule 25; MUSICSPEED-1): `Feed` takes every piece for 22050 Hz (`SDLAudio.cpp:236`), so those 86 played at half
  their speed, an octave too low: all of the Black Pits, the themes of Neera, Rasaad and Hexxat, and the music of the areas that were added. The port
  converts from the rate of the piece, and one `SDL_AudioStream` for all chunks leaves no seam between them.
- **In-between samples:** SDL makes them with a windowed-sinc filter (`SDL_audiocvt.c`); `@gemrb-js/sdl` drew straight lines, which adds false high
  tones and dulls the true ones. It now has such a filter too: 12 samples to each side, a Kaiser window, 0.94 of the band (RESAMPLE-1). It costs 2.5 ms
  for a second of sound.
- **Channel pool:** `Mix_OpenAudio(22050, …, 2, 1024)` + `ChannelManager::Init(24,
RESERVED_CHANNELS=1)` (`SDLAudio.cpp:17,336–344`); priority (speech) sources get
  reserved channel 0 and fail with an ERROR log when it is taken (`:350–355`);
  non-priority requests play on any free channel and **_fail_ when none is free**
  — `Mix_PlayChannel(-1, …)` searches from `reserved_channels` and returns −1, it
  does not steal (`Mix_PlayChannel`, tracked in `channelMap` with
  `finishedCallback` cleanup, `ChannelManager.cpp:31,39–52,61`); the earlier
  wording here said "steals the oldest" and was wrong (r2088 re-read the mixer).
  A channel is only reused after its finished callback has erased it. Port: the
  same 24+1 allocator in
  `plugins/SDLAudio/ChannelManager.js`, driven from `SDLAudioBackend.init()`
  (`Mix_AllocateChannels(24)` + `Mix_ReserveChannels(1)`).
- **Fade law:** `StopLooping` = `Mix_FadeOutChannel(channel, 1000)` and releases
  the channel only if not reserved (`SDLAudio.cpp:170–178`).
- **Volume law:** chunk volume `MIX_MAX_VOLUME * channelVolume/100`
  (`SDLAudio.cpp:108`), channel volume `* masterVolume/100` (`:156`),
  `SetVolume` takes percent (`:193–198`). Port: `SDLAudio.js` computes both
  products with the same truncating integer math and hands them to
  `Mix_VolumeChunk`/`Mix_Volume`; the mixer multiplies them per sample.
- **Spatial law:** `SetChannelPosition` angle = `int16(AngleFromPoints*180/π +
90)` (+180 on ≤2-channel hardware), distance = `min(255*dist/muteDistance, 255)`
  (`SDLAudio.cpp:23–34`), re-applied on config/position/listener changes
  (`:153–158, :412–421`). Port: the same formula in `SDLAudio.js`
  (`setChannelPosition`), with the int16 store and the 2-channel `+180` shift;
  `@gemrb-js/sdl`'s `Mix_SetPosition` applies it per sample. It is **idempotent**
  (SDL sets absolute pan/distance per call), which matters because SDL_mixer
  drops effects when a channel restarts.

## 4. The r1625 work list, and what became of it

Source: wave-5 audit `grb-tmp/audit-audio2.md` + map audit M5. The list is closed: what it
added is part of the law above, and what it asked for beyond that the design superseded.
It is recorded here so nobody re-plans the same items.

**What the plan added (law above now):**

- **A9** — `core/Audio/Ambient.js` `getTotalGain`/`getTotalPitch` apply the C++
  unsigned wraps (`return g & 0xffff` for the `ieWord` law, `Ambient.cpp:13–21`;
  `return p >>> 0` for the `ieDword` law, `:33–40`), inside a bounded interval. The variances themselves are signed (AMBIPITCH-1).
- **A8** — `plugins/WAVReader/WAVReader.js` zero-fills the `fmt` struct and
  reads at most `fmtLen` bytes into it, then seeks past any extra fmt bytes —
  the oracle's `memset` + length-bounded read (`WAVReader.cpp:147–148`).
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
  (`packages/sdl/src/web/audio.js`), with the mixer laws living in
  `@gemrb-js/sdl`. Mixer behaviour the plan wanted to add per host is therefore
  already covered once, for both hosts, in `packages/sdl/src/SDL_mixer.js`.
- The plan's `packages/engine/test/r1625-audio-polish.test.js` **was** written: it pins
  A9 and A8 (the two unsigned wraps, the `fmt` zero-fill), and its driver-seam pins
  (A2/A3/A5) moved to `r1698-sdl-audio.test.js` when the literal `SDLAudio` port landed.
  The rest of the landed law is pinned by
  [the executable test](../../test/presentation/audio.test.js) (volume
  composition, the position formula, the fade, the reserved channel) and by
  `packages/engine/test/audio-*.test.js` for the abstract contract.
- **M5** (rule-12 logging proxies when no audio driver exists) was superseded:
  boot now installs `NullSound` instead of a null driver, so every audio call
  keeps upstream's "accepts and drops" contract (boot.js, wave-13 `S1-09` — the `NullSound` row of
  the r1740 batch; the same id is also a wave-17 feat-gate row, so name the batch when you cite it).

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
  (r1187). Decode is synchronous and in-engine, on the thread that asks for samples:
  upstream decodes on its audio thread, the port on the calling frame. There is no async
  host decode. Port deviation (rule 25; GRADUAL-1): a sound longer than about a quarter of a second is decoded and converted a tenth of a second
  at a time (`plugins/SDLAudio/GradualSound.js`), when the mixer is about to play that part (`Mix_Chunk.fill` in `@gemrb-js/sdl`). As a whole the chant of a
  spell took up to 17 ms, more than a frame. One `SDL_AudioStream` converts all parts, so the result is the same.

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
channel (`GUIScript.cpp:3739–3754`). The port advances the preview index
after picking a valid sample, since advancing before play
(`GUIRECCommon.py:194–201`) could select a missing file on sparse sets.
It scans at most one pass and logs the absence of a playable sample. The
BG2:EE HUD test uses the installed voice list and reaches the speech
playback call with a real WAV resource in the original window.

## Gap: the device

The test stops at the mixer call. Everything below it is device behaviour that a
headless run cannot prove, and it is deliberately not faked here:

- that Web Audio actually starts (until a user gesture the `AudioContext` is suspended, and a timer
  pulls the device and drops the bytes, as SDL's Emscripten driver does, so sounds still end and
  free their channels, AUTOPLAY-1;
  the `resume()` hook) and that the `ScriptProcessorNode` pulls the mixer's
  bytes at the device rate;
- that a real `Mix_SetPosition` pan sounds where the angle says it should, or
  that a 1000 ms fade is audible;
- that the reference hardware's channel count matches `Mix_QuerySpec`, which is
  what decides the `+180` stereo shift.

Those need an audio device and a listener; the engine-side contract they rely on
is pinned above.

## 6. Teardown, `SoftEndPL` and the load gap (round 2091)

First sweep of the music/ambient state machines (40 ticks on a real 32-ambient area, 723 MUS entries
through the port's own `PlayMusic`, ACM output diffed against ffmpeg). The state machines themselves
came back clean — the findings were all at the **seams around** them:

- **Quitting must tear the audio down** (`Interface.cpp:2481–2501`): `music->HardEnd()` _before_ the
  game dies (`:2486–2489`), then `ambientManager->Deactivate()` and `musicLoop->Stop()` (`:2491–2495`).
  Boot supplied none of the three seams, so a quit to the main menu left the area track playing and the
  abandoned area's 32 ambient sources allocated and still scheduled. `pumpQuitGame` now passes
  `music`, `ambientManager` and `musicLoop` (pinned by construction; proven live by the round's
  `grb-tmp/round5/music/p6` probe). The `game.reset()` half is a `std::unique_ptr` reset with no JS
  analogue while boot holds `const game` — recorded open as `M1-GAMERESET`.
- **`SoftEndPL` is `MusicMgr::End()`** (`GUIScript.cpp:3842–3847`), the fade-out through the
  playlist's exit segment (`MUSImporter.cpp:161–173`). It was a logged no-op and absent from
  `PY_BINDINGS`; it now reaches a real `softEndPL` seam next to `hardEndPL`.
- **A load should stop the ambients first** (`Interface.cpp:2609–2610`, "rarely caused crashes while
  loading"). The port's load body has no ambient step, so the previous game's bed plays under the
  loading screen and survives a failed load — open as `M3` (source-confirmed missing step; a headless
  load did not complete, so the audible window is unproven).

Preserved on purpose, not bugs: `IsCurrentPlayList` compares the playlist ResRef with the MUS display
name **case-sensitively** (`CString.h:208`), so a re-entered area restarts its track; and
`OGGReader::read_samples` caps a _frame_ counter with a _sample_ count (`OGGReader.cpp:99–101,117`), so
an Ogg track stops at half its frames. Both are byte-for-byte upstream behaviour.

## Creature sounds from the animation's files

A creature without a sound set takes its attack, damage, death, battle and selection sounds from the files of its animation.

**The animation's INI file comes first.** Port deviation (rule 25; ANIMSOUND-1). The Enhanced Edition describes each
animation in an INI file named after its number, such as `A000.INI`, and lists the creature's sounds in the section
`[sounds]` (IESDP, `ini_anim`). `readAnimationSounds` in `core/AnimationFile.js` reads it and `GameData.getAnimationFile` keeps one
entry for each animation. One name of a slot is picked at random; `blank` is a time without a sound, and an empty slot is silence.
Names of files the game does not have are left out. Where a slot has no other names, as with the tanar'ri and the umber hulk, the
2DA below still tells. Upstream knows only the 2DA. In BG2:EE that left the creatures of 29 animations without any sound, because no table has
the name of their art, among them skeletons, worgs, hell hounds, slimes, wyverns, minotaurs and some trolls. 66 more had some sounds of another
creature: all spiders those of the giant spider, for one. Each attack slot belongs to one movement, so a swing plays that one,
and `attack` only where it is empty; with the 2DA, upstream's two sounds stay (`core/Scriptable/Actor.cpp:4972–5011`). The file
also names the picture at which each sound starts (SOUNDFRAME-1, below). Icewind Dale keeps the
sounds of all creatures in one file and is not changed. Tests:
[`animation-file.test.js`](../../../engine/test/animation-file.test.js),
[`audio.creatures.bg2ee.test.js`](../../test/presentation/audio.creatures.bg2ee.test.js).

**A creature dies with its sound.** Port deviation (rule 25; DEATHSOUND-1): upstream plays the death sound of these files only
for a creature that also has a line to speak (`core/Scriptable/Actor.cpp:5663`), so most monsters died in silence. Every other place asks
the opposite (`core/Scriptable/Actor.cpp:3798`, `:3813`, `:4159`), and so does the port.

**A body hits the ground.** Port addition (rule 25; FALLSOUND-1). The slot `fall` of the same file names the sounds of a falling
body. BG2:EE has `FAL_01B` to `FAL_03B` for
people and most monsters, and nothing in upstream plays them, so bodies fell in silence. The port plays one when a creature dies and is not
torn to pieces. Of the 277 animations in use 36 have no such sound, or name only files that BG2:EE lacks (`bf_sm01`); these stay silent. Whether the original also plays it for a creature that falls
asleep is not known, so the port does not.

**Names with a wrong letter.** Port addition (rule 25; SOUNDNAME-1). Files of one sound differ in a last letter, and some lists of BG2:EE have one too many
or too few: `black01a` for `BLACK01`, `bf_md01` for `BF_MD01A`. `filesOf` in `core/AnimationFile.js` takes the file without the letter, or else
all that have one. Without it 24 kinds of creatures, trolls and minotaurs among them, fell in silence, and black dragons roared like red ones.

**A creature sounds as it moves.** Port addition (rule 25; STANCESOUND-1). Five more slots belong to a movement and sound when it begins (`Actor.playStanceSound`):
`head_turn`, when an idle creature looks around, and `cast`, `conjure`, `emerge` and `hide`. Cows, horses, chickens and rats, trolls, mummies, goblins and orcs
have the first; dragons growl over their spells; an ankheg digs. Upstream only guesses at the first (`core/Scriptable/Actor.cpp:9046`) and plays none. How often
it is heard is up to the list, such as one name and four `blank`, for a movement that follows one idle circle in 25. Where the file has no name the game knows, the 2DA is
asked (rows 4, 6, 12, 28, 30). A creature that is asleep, held or stunned makes none. `[general]` has another `cast_frame`, 4 or 9, whose meaning is not
known (IESDP guesses at a delay of the sound); it is not read.

**A sound waits for its picture.** Port addition (rule 25; SOUNDFRAME-1). Beside every slot stands a second list, such as `attack_frame`, with
the picture of the movement at which each sound starts. Most are 0. Dragons, elementals, ghouls, mist and others roar at the third picture
of their attack, abishai at the sixth or seventh, and the bodies of the undead from Icewind Dale hit the ground at pictures 5 to 18. `Actor.playAtPicture` keeps
the one sound that waits and `advanceAnimations` plays it, with the last picture when the movement is shorter. An attack that is
broken off makes none. Only attacks and falls have such numbers for sounds that BG2:EE has.

**The 2DA** has the name of the animation's art, or of its row in `anisndex.2da` (`core/Scriptable/Actor.cpp:8956–9020`). One
name of the row is picked at random. In BG2:EE 414 cells of these tables hold several names, because
the header names fewer columns than the row has. The salamander's death row, for example, is one cell
with three sounds. Upstream's resource name keeps the first eight letters of such a cell, so only the
first sound is ever heard. The port looked for the whole cell and played nothing. Port deviation
(owner directive, SNDROW-1): every name of the row can be picked. `nosound` and an empty name are
silence, not a missing file.

### Footsteps

The avatar table names the sound of a creature's steps and the ground may replace it (`core/Scriptable/Actor.cpp:4720–4753`). Port deviation
(rule 25; FOOTSTEP-1), from the same INI file, read by `readFootsteps`:

- **`walk_sound`** is filled in for the 23 animations that came from Icewind Dale, which upstream all gives the footsteps of a large
  man (`WAL_09`). `*` and `-` are a creature without steps, such as a shadow, a banshee or a salamander. The variants are the files with
  a letter behind the name.
- **`sound_freq`** is the time from one step to the next in ticks of 1/15 second. For people it is 5, half of their ten-picture walk, so that every
  foot is heard. Upstream waits until the last step's sound ends, which is up to twice as long for people and much shorter for giants. For
  the long sounds both agree: that of the wolf lasts 9.8 seconds and the file asks for 10. -1 stands with creatures that do not walk, but also
  with a few that do; the port then keeps upstream's rule.
- **Steps give way.** Sounds of quicker steps overlap, and upstream's SDL driver has 23 channels for all. Already with its rhythm 15 walkers took every one,
  and a blow was then refused. The port has 47 (CHANNELS-1, `SDLAudio.cpp:343`), since a fight with spells needs more than 23, and
  leaves a step out when fewer than 32 are free (`AudioPlayback.playAt`).

## Echo of the place (ECHO-1)

Each area has an echo: `reverbs.2da` names a row of `reverb.2da`, and that row gives an environment,
a decay time, a damping and a level (`core/MapReverb.cpp:12–101`). Upstream only plays it with its OpenAL
driver, whose library computes it (`plugins/OpenALAudio/OpenALAudio.cpp:656–688`); its SDL driver has
none. This port runs the SDL driver, so the echo is a port addition next to it:

- **What echoes.** Sounds whose playback settings carry `efx`: ambient sounds at a point, those of
  creatures and spells, and voices, while "Environmental Audio" is on (`core/Audio/AudioSettings.cpp:158`,
  `:186`, `:213`, `:226`). Music, buttons and the main ambient sound of an area stay dry.
- **How.** `EchoBus.js` listens on each such channel with SDL_mixer's `Mix_RegisterEffect` and adds the
  echo to the finished mix. It hears a sound as loud as the player does, so a distant one echoes less.
- **The room.** `Reverb.js` is a feedback delay network of eight lines. Every line loses what makes the
  whole fall by 60 dB in the decay time; high tones have the share of it that the damping gives. The echo
  rings on after its sound ends, and a silent room costs nothing.
- **Level.** The volume times the level of the row, at most 0.15 of the sound itself. Upstream leaves both
  columns and the damping unread (`MapReverb.cpp:74`). The table has 0.10 to 0.15 for rooms and dungeons,
  and 1.00 for caves and crypts, which would drown the sounds; the game's own `sndenvrn.2da` has 0.08.
- **Stone rooms.** Seven areas use the environment `STONEROOM`, which upstream does not know, so they get
  the plain default there and are switched off (`MapReverb.cpp:50–66`). The port reads it.
- **Changing the area.** Upstream sets the echo when an area loads (`Game.cpp:903`), so one still in memory
  kept the echo of the last one loaded. The port sets it whenever the area on the screen changes.

The game's own tables `sndresrf.2da` (area) and `sndenvrn.2da` (environment) list 87 areas, nearly all of
Throne of Bhaal, so they cannot replace upstream's list of 388. They are not read. Where they name an echo of
stone, upstream's list has a room, a cave, a crypt or a dungeon too, except for AR0700 and AR6000, which
stay dry here.

Pinned by `tests/integration/sdl/echo.test.js` and `r1497-area-reverb.test.js`.

## 7. The handle a sound returns (r2197)

`Play` returns a handle, and three rules read its length:

- a footstep waits for the one before it (`Actor.cpp:4723`, `Actor.cpp:4746–4752`), where the animation's file gives no rhythm;
- an ambient comment moves the speaker's mouth while it sounds (`Actor.cpp:3951–3957`);
- `ReactToDeath` reports the length of the line it played (`Actor.cpp:3662–3664`).

The time a footstep ends is kept whole. Upstream narrows it to 32 bits (`Actor.cpp:4752`), which its
clock fits, but the host's calendar clock does not: every walker played a step on every update until
all 24 channels were taken and other sounds were refused (WALKSOUND-1).

`boot.js` `playSoundRes` answered 0 for every sound, so footsteps restarted on every update. It now
returns the handle, or null when nothing was played. The ambient comment also needs the string block
of its text (`Actor.cpp:3945`). The booted engine did not supply that lookup, so no townsperson ever
commented. Both are pinned on the booted engine by `r2197-area-and-actor-services.test.js`.

## The sound of a hit

`Actor::PlayHitSound` (`Actor.cpp:4828–4942`) picks the sound by the type of the damage: `HIT_0n` with a letter for the armor, and
`FIRE` for flames. Port deviation (rule 25; HITSOUND-1): no game ships `FIRE`, and the games say themselves what a hit sounds like.

Port addition (rule 25; SOUNDTAKE-1): thirty lines of monsters in Icewind Dale II, those of gnolls, ettercaps, ghouls and
dopplegangers among them, name a recording that the game has only as several takes, each with a letter more: `ETTER03` is `ETTER03A` and
`ETTER03B`. The original engine and upstream play nothing. The port takes one of them at random (`soundTake`).

- The Enhanced Editions have the column SOUND of `dmgtypes.2da` (IESDP, `dmgtypes.2da`). `HIT_01` to `HIT_04` go on to the letter of the
  armor as upstream does; any other name is played as it stands; `*`, or a sound that the game lacks, is silence.
- Icewind Dale II has the list in its program, so its profile names the files. A blow is `H_`, the weapon (`BL` blunt, `PC` piercing, `SL`
  slashing, `ML` missile), what it meets, and the number of a recording, never the same twice in a row. It meets the armor by its picture
  (cloth, leather, chain, plate), else a skeleton (`BN`), else a small, medium or large body (`MS`, `MM`, `ML`) by the size of the circle.
