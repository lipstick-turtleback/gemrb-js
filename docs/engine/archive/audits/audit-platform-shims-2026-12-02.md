# Platform shim audit — audio, filesystem, time (2026-12-02)

Owner request: check the remaining shims and proxies (audio, filesystem emulation, …)
for quality and bugs, then fix them, so the original GemRB code runs unchanged on top
of them. The SDL video/input proxy was audited earlier today
([audit-sdl-proxy-2026-12-02.md](audit-sdl-proxy-2026-12-02.md)), so it is out of scope here.
This report is the record (AGENTS.md rule 20). It was written before the fixes.

Oracle: `_blobs_/gemrb-master/gemrb/`. SDL2 and SDL_mixer sources are not in `_blobs_`.
Their semantics below come from SDL 2.30 / SDL_mixer 2.x (`mixer.c`,
`effect_position.c`, `music.c`, `SDL_audiocvt.c`, `SDL_mixer.c`). Rows that depend on
that knowledge are marked _(SDL)_.

## Method

1. Listed every platform seam the engine reaches: `AudioBackend` (boot's
   `createHostAudioBackend` + `@grb/platform-web/audio`), the sound and music resource
   seams in `boot.js`, `VFS.js` / `PosixFile.js` / `FileStream.js`, the node and web
   `GameFilesystem` adapters, `block-cache.js`, and the time seams.
2. Compared each one with the GemRB code that would call the real OS or library:
   `plugins/SDLAudio/*` (SDL_mixer), `plugins/OGGReader` (libvorbisfile),
   `core/Streams/PosixFile.cpp` (stdio), and `core/System/VFS.cpp` (POSIX).

## Audio — the shim is a home-grown simulation, not GemRB's driver

GemRB's audio driver on every SDL build is `plugins/SDLAudio`: `SDLAudio.cpp`,
`ChannelManager.cpp` and `RingBuffer.h` over SDL_mixer. The port marks those files
`replaced` and keeps 8-line stubs. Instead, `boot.js createHostAudioBackend` re-implements
"the SDL laws" over Web Audio nodes. This is the situation that rules 11, 13 and 23 forbid:
a stand-in for an upstream mechanism.

| #   | Sev | Where                                                          | Finding                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | --- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A1  | P1  | `plugins/SDLAudio/*.js` (stubs), `boot.js:1864–2098`           | GemRB's `SDLAudioBackend`, `ChannelManager` and `RingBuffer` are not ported. The boot adapter guesses their behaviour. Fix: port the three files literally against an injected SDL/SDL_mixer API, and let `@grb/sdl` supply SDL_mixer (rule 23).                                                                                                                                                                                     |
| A2  | P1  | `boot.js:1925–1939` _(SDL)_                                    | When all channels are busy, the adapter **steals the oldest source**. `Mix_PlayChannel(-1, …)` does no such thing: it scans `reserved..num_channels` for a channel that is not playing. If none is free it sets "No free channels available" and returns -1. `SDLSoundSourceHandle::Enqueue` then logs `Error playing channel!` and returns false (`SDLAudio.cpp:112–116`). The new sound is dropped, and the old one keeps playing. |
| A3  | P1  | `boot.js:1951–1964`, `platform-web/audio.js`                   | Sounds are decoded by the browser (`decodeAudioData`, asynchronous), so GemRB's readers never run on the playback path. `SDLAudioBackend::LoadSound` reads PCM through `SoundMgr::read_samples` (ACM, WAV, OGG), converts it with `SDL_BuildAudioCVT`/`SDL_ConvertAudio` to the mixer format (`SDLAudio.cpp:371–398`), and wraps it with `Mix_QuickLoad_RAW`. With async decode, a sound can start late.                             |
| A4  | P1  | `boot.js:1948–1965`, `hasFinishedPlaying`                      | "Finished" is guessed from the header length on the engine clock (`finishedAt = now + length`). Upstream asks the mixer (`Mix_Playing(channel) == 0`, `SDLAudio.cpp:138–143`). A sound that starts late (A3) is reported finished while it still plays, and a stopped one is reported playing.                                                                                                                                       |
| A5  | P1  | `boot.js:3274–3340` (music `getSound`), `MusicLoop.js:127–140` | Music is decoded by the host asynchronously, so `MusicLoop` parks on a `ready` flag (an "async-decode deviation"). Upstream `MUSImporter` gets a `SoundMgr` reader synchronously, and `MusicLoop` pulls `read_samples` from it (`MusicLoop.cpp:113–137`). `ACMReader` is already ported. The music path bypasses it.                                                                                                                 |
| A6  | P1  | `boot.js:2073–2096`, `platform-web/audio.js:343–470`           | The music stream is a queue of Web Audio buffer nodes in `POLLING` mode. Upstream SDL uses a byte `RingBuffer` of `channels × minQueueSize` (`SDLAudio.cpp:363–365`) drained by the `Mix_HookMusic` callback. Feeds go through `SDL_MixAudioFormat` (volume) and `SDL_ConvertAudio` (22050 Hz → device rate), and the stream mode is `WAITING` (`SDLAudio.h:117`).                                                                   |
| A7  | P2  | `plugins/OGGReader/OGGReader.js`                               | Only the header is ported. `read_samples`/`ReadSamplesIntoChannels` (libvorbisfile `ov_read`, `OGGReader.cpp:113–167`) are missing. BG2:EE stores almost its whole sound library as Ogg bytes inside `.wav`/`.acm` resources (`OGGReader.cpp:161–166`). Fix: a synchronous stb_vorbis port (pure JS, BSD-3) behind a small `ov_*` shim.                                                                                              |
| A8  | P2  | `platform-web/audio.js:308–340` _(SDL)_                        | `Mix_SetPosition` is approximated with a `StereoPannerNode` plus a distance gain. SDL_mixer's stereo law is in `effect_position.c` `set_amplitudes`: it attenuates only the far ear by quadrant, scales by `(255 − distance)/255`, and swaps L/R when angle > 180. GemRB's "+180° on 2-channel hardware" comment (`SDLAudio.cpp:28–29`) exists because of that swap.                                                                 |
| A9  | P2  | `boot.js:2668–2680` `playSoundRes`                             | A second sound path hands raw bytes straight to the host's `playSound`, bypassing `AudioPlayback` and the driver. It needs a check: either remove it or route it through `AudioPlayback`.                                                                                                                                                                                                                                            |
| A10 | P3  | `boot.js` buffer handle                                        | `SDLSoundBufferHandle::Disposable` returns `playing` (`SDLAudio.cpp:44–58`). The adapter inverted it ("disposable while not in use"). The literal port keeps upstream's expression.                                                                                                                                                                                                                                                  |

**Accepted host limits (documented, not bugs):**

- **No blocking in a single-threaded host.** `SDLSoundStreamSourceHandle::Feed` waits in
  `SDL_Delay(5)` until the ring has room (`SDLAudio.cpp:242–252`). The mixer callback runs on
  the same JS thread, as it does in SDL2's Emscripten backend (`ScriptProcessorNode`), so a
  literal wait would never end. The port parks the rest of the converted chunk and finishes
  the feed on the next `MusicLoop` tick. This matches upstream, where the MusicLoop thread
  stays blocked inside Feed.
- **No deterministic destructors.** `~SDLSoundSourceHandle` (`Stop`) and
  `~SDLSoundBufferHandle` (`Mix_FreeChunk`) run when the last `Holder` dies. JS has no such
  hook. GC frees the chunk memory, and callers that need a halt already call `Stop()`.
- **Resampling.** SDL 2.30's `SDL_ConvertAudio` uses a windowed-sinc resampler. The proxy
  converts format and channels exactly, but resamples linearly. This is a P3 fidelity gap
  until SDL's `SDL_audiocvt.c` is available to port.

## Filesystem

| #   | Sev | Where                                          | Finding                                                                                                                                                                                                                                                                                                                                                                                         |
| --- | --- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | P1  | `platform-web/block-cache.js:63–74`            | **Infinite loop.** If `fetchRange` returns fewer bytes than asked (a short `206`, or a `200` body shorter than the file), the block is cached short. A multi-block read then computes `n = block.length - from ≤ 0`, and `while (done < length)` never advances (rule 21). A single-block read silently returns a short slice. Fix: `#block` rejects a block whose length is not `end − start`. |
| F2  | P2  | `platform-web/http-filesystem.js:#listingSync` | A failed directory listing (HTTP error, network error) is cached as an empty directory for the rest of the session, so one transient failure hides a whole directory. Fix: cache only successful listings.                                                                                                                                                                                      |
| F3  | P3  | `core/Streams/PosixFile.js` seek*              | `fseek` to a negative position fails with `EINVAL`, leaves the position unchanged and returns -1, so `SeekStart` returns false (`PosixFile.cpp:68–81`). The port always returns true and stores the negative position.                                                                                                                                                                          |
| F4  | P3  | `core/Streams/PosixFile.js` length             | `PosixFile::Length` seeks to the end and then back to **0** (`PosixFile.cpp:38–45`). The port leaves the position where it was.                                                                                                                                                                                                                                                                 |
| F5  | P3  | `core/Streams/PosixFile.js` read               | A stream opened with `OpenNew` (`fopen "wb"`) is write-only, so `fread` returns 0. The port reads back from its write buffer.                                                                                                                                                                                                                                                                   |
| F6  | P3  | `core/System/VFS.js fileModificationTime`      | `tm_isdst` is inverted. `standardOffset` takes the **min** of the January/July offsets, which is the DST offset, so winter dates report `tm_isdst = 1`. Standard time is the max offset, and DST is in effect when the date's offset is smaller.                                                                                                                                                |

**Verified clean (no change):** node adapter `readSync` bounds and short-read loop,
case-insensitive resolution and listing invalidation on write, `makeDirectorySync`
EEXIST law (fixed in r1693c), `FileStream.seek` bounds (`FileStream.cpp:148–176`), VFS
`ResolveCase` walk / `FixPath` / `PathAppend` / `ExtractFileFromPath`, the save-overlay write
seams (audited in r1648).

## Time

`SDL_GetTicks` (`Math.trunc(now − t0) >>> 0`) and the engine's injected `getMilliseconds`
are one clock (the r1488 one-clock law). Verified clean. `SDL_Delay` is a no-op in the
proxy, and that is safe for every video-side caller. The audio-side caller is A6's Feed,
handled as described above.

## Fix plan (this round)

1. `@grb/sdl`: `SDL_audio.js` (audio formats, `SDL_BuildAudioCVT`/`SDL_ConvertAudio`,
   `SDL_MixAudioFormat`, a pull-driven audio device) and `SDL_mixer.js` (the `Mix_*` subset
   SDLAudio calls, with `mix_channels`, fades, looping, the positional effect and
   `Mix_HookMusic`).
2. Engine: literal `plugins/SDLAudio/{SDLAudio,ChannelManager,RingBuffer}.js`. `OGGReader`
   gets `read_samples` over a vorbisfile shim. The boot sound and music seams return real
   `SoundMgr` readers. Boot uses `SDLAudioBackend` when the host supplies SDL audio.
3. Web: `platform-web/sdl-audio.js` feeds the proxy's device from a `ScriptProcessorNode`
   (the SDL2 Emscripten backend's approach), keeps the owner's 25% master volume, and
   resumes the context after a user gesture. `apps/game` switches to it. The Web Audio
   stand-in (`createHostAudioBackend`, `platform-web/audio.js`) and its music decode seam
   are deleted (rule 13).
4. Filesystem fixes F1–F6 with headless pins.

## Status (r1698, same day)

All findings fixed. Two more turned up while porting and are logged in the found-issues
archive: A11 (the `CreateStreamable` default lives on the base declaration,
`AudioBackend.h:85–87`) and A12 (a second boot in one process kept `ChannelManager`'s
statics). The time seams needed no change.
