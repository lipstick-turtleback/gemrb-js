# Movie law — the player seam, `Interface::PlayMovie`, and the two codecs

[Executable tests](../../../tests/presentation/movies.test.js)

Status: **law, verified r2161** against `_blobs_/gemrb-master/gemrb` (GemRB master) and pinned by
five engine suites and a synthetic-buffer chapter test (below). This file exists because movies are
the one subsystem AGENTS.md parks ("Skipped for now: movies, sounds") while the code is fully
ported: a later round that wants movies on screen needs the law without re-digging three thousand
lines of codec C++ (rule 10).

Scope note: the **bitstream internals** of the two codecs (MVE video nibble prediction, Bink's DCT /
RDFT tables) are **not** restated here. Those bodies carry their own oracle cite headers line by line
in `plugins/MVEPlayer/*.js` and `plugins/BIKPlayer/*.js`, and their laws are pinned case by case; a
change inside a decoder reads that file, not this one. Everything a _host_ or a _caller_ needs is here.

## 1. `MoviePlayer` — the abstract player (`core/MoviePlayer.h:34–122`, `core/MoviePlayer.cpp:19–126`)

A movie is a **`Resource`**, not a `Video` stream: `Interface` fetches it by ref through the resource
manager and it registers under the `MoviePlayer` type id (`core/MoviePlayer.cpp:19`). A concrete
player supplies exactly one method:

| Member                                                                                                | Law                                                                                                                            |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `DecodeFrame(VideoBuffer&)`                                                                           | pure virtual (`core/MoviePlayer.h:89`); `false` ends the movie                                                                 |
| `movieFormat` / `movieSize`                                                                           | protected, **set by every plugin** ("make sure any new movie plugins set these", `core/MoviePlayer.h:73–75`)                   |
| `framePos`, `frame_wait`, `video_frameskip`, `video_skippedframes`                                    | protected bookkeeping (`:75–83`)                                                                                               |
| `Play(Window*)`                                                                                       | blocking loop, §2 (`core/MoviePlayer.cpp:41–95`)                                                                               |
| `Stop()`                                                                                              | clears `isPlaying` and **resets the window manager's fade alpha** so a skipped movie does not leave a black screen (`:96–101`) |
| `SetSubtitles(unique_ptr<SubtitleSet>)`, `EnableSubtitles(bool)`, `SubtitlesEnabled()`, `IsPlaying()` | (`:21–39`)                                                                                                                     |
| `Dimensions()`                                                                                        | the frame size the caller centres on (`core/MoviePlayer.h:94`)                                                                 |

`SubtitleSet` (`core/MoviePlayer.h:40–72`) is a font + colour pair with two virtuals —
`NextSubtitleFrame()` and `SubtitleAtFrame(size_t)` — and **`RenderInBuffer`** does the drawing: while
`frame >= NextSubtitleFrame()` it clears the buffer and prints the string centred on the **entire**
buffer (`IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE`, `:60–70`). A subtitle set is therefore
configured with the exact region it should fill; it does not position itself.

`MoviePlayerControls` (`:104–127`) is the only input the player has: a subview the size of the movie
that **stops the movie on any mouse-down** and forwards keys. It draws nothing.

**The clock law** (`core/MoviePlayer.cpp:103–126`): `get_current_time` is a steady clock in
microseconds; `timer_start` records `lastTime`; `timer_wait(frameWait)` advances a _local_ time while
`time - lastTime > frameWait`, subtracting one interval and incrementing `video_frameskip` each pass,
then sleeps the remainder.

**Hazard, inherited and refused (rule 21).** `frameWait == 0` makes that loop subtract nothing and
spin forever — upstream has no guard. The port refuses a non-positive wait, logs it once
(`MoviePlayer.js`'s `timerWait`, a marked port addition) and never spins. A later change must keep
that guard, not "restore fidelity".

## 2. `Play` — the blocking draw loop (`core/MoviePlayer.cpp:41–94`)

1. A `MoviePlayerControls` subview is added in front of the window's own view and sized to it (`:45–47`).
2. The video buffer is created at the movie's own size, **centred over the window**: `winFrame.w/2 -
size.w/2` plus the window origin (`:50–55`).
3. When subtitles are enabled, a second buffer of **50 rows** at the bottom of the window is created —
   `y = min(winFrame.h - center.y, winFrame.h - 50)`, full width, `DISPLAY_ALPHA` (`:57–63`).
4. The window takes focus, `isPlaying = true`, and the loop runs: push the video buffer, `DecodeFrame`
   (`false` → `Stop()`), then — if subtitles are enabled _and_ shown — push the subtitle buffer and
   render `framePos` into it, then `SwapBuffers(0)`; the loop ends when it fails or `isPlaying` clears
   (`:69–91`). The normal `WindowManager` draw is bypassed: the player owns the screen while it runs.
5. The controls subview is removed on the way out (`:93`).

The loop is **synchronous**: `Play` does not return until the movie ends or is skipped, which is why
`Interface` can restore music, ambient and cutscene state on the next line.

## 3. `Interface::PlayMovie` — everything around the player (`core/Interface.cpp:2100–2246`)

- **The reference is resolved through `mvesnd.2da`** when the movie is missing: the `mve` and
  `sound_override` columns of the movie's row replace the requested ref and its sound (`core/Interface.cpp:2110–2125`).
- **Sound is shut down before the picture**: music `HardEnd()`, the ambient manager deactivated, and
  the current speech stopped (through the handler when there is one, else
  `audioPlayback->StopSpeech()`) (`core/Interface.cpp:2127–2138`).
- The holder is fetched by ref (`:2140`); a missing movie returns `-1` and nothing else happens.
- **Subtitles are on when any of three variables is**: `Display Movie Subtitles`, `Display Subtitles`
  and `Subtitles` — each tested with `== 1` (`:2145–2149`). The IWD/BG2 spelling differs, which is why
  all three are read.
- A `.mov` table with a `Frame` first column supplies the frames: the palette row
  (`red`/`green`/`blue` by `frame`) gives the colour, and `IESubtitles` renders the text for the frame
  (`:2151–2205`). The port's `IESubtitles` also skips non-digit palette rows (`:2164`).
- A `sound_override` resref plays alongside, on the movie preset, and is stopped afterwards
  (`core/Interface.cpp:2208–2211`, `:2240–2242`).
- **Cutscene state is saved, not assumed**: the existing `ScreenFlags::Cutscene` is remembered, the
  mode is set, and it is only cleared afterwards **if it was not already active** (`core/Interface.cpp:2213–2238`).
- The movie plays in a **borderless, silent, full-screen modal window** with the cursor feedback saved
  and restored around it (`:2222–2233`).
- Finally the movie is marked seen (`vars.Set(movieRef, 1)`) and the config saved so the movies list
  updates immediately (`core/Interface.cpp:2244–2246`).

## 4. The two codecs

**MVE** — `plugins/MVEPlayer/MVEPlayer.cpp` (448 lines) plus `mvevideodec8.cpp`,
`mvevideodec16.cpp`, `mveaudiodec.cpp` and `gstmvedemux.h` (the GST read macros). Every span in
the table below is `MVEPlayer.cpp`.

The demuxer is neither a stub nor in `gstmvedemux.js`: that module ports `gstmvedemux.h`, which
is header-only upstream — the record both decoders share plus the `GST_READ_*` and logging macros
— and claims no demuxer, while the container walk is `MVEPlayer::ProcessChunk`/`ProcessSegment`
(`MVEPlayer.cpp:203–278`), ported as `processChunk`/`processSegment` in `MVEPlayer.js`. What a
caller can bet on is pinned executably on a synthetic buffer (the 26-byte signature, the four-byte
chunk header, the `offset += 4 + size` walk, the type table and the frame pacing) in
`docs/tests/presentation/movies.test.js`:

| Law                                                                                                                                                                                                                                                              | Where             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `Import` reads the **26-byte** Interplay signature (`MVE_SIGNATURE_LEN`, `:18`), then runs exactly **two** setup chunks ("assumed to cover A/V setup"): the first must be `OK`, the second refuses only an `ERROR` (an end-of-movie chunk passes)                | `:38–52`          |
| `DecodeFrame` presents the ready frame, decodes the next, marks `endAfterNextFrame` at `END_OF_MOVIE`, and sleeps the remaining part of the frame interval minus the copy time                                                                                   | `:55–90`          |
| `ProcessChunk` reads a **four-byte** chunk header (the segment-byte count as uint16 plus two ignored bytes), then segments of `size/type/version` until `offset` (`4 + size` per segment) reaches that count; a segment larger than **65 000** bytes is an error | `:203–235`, `:27` |
| `ProcessSegment` is the opcode dispatch (timer, audio, video, palette, code map, …)                                                                                                                                                                              | `:237–278`        |
| `UpdateFrameDuration` (rate × subdiv microseconds), `UpdateVideoMode` (width, height) and `UpdatePalette` rewrite the player's state from the stream                                                                                                             | `:280–344`        |
| `QueueAudio` fills the audio buffer, with silence when asked                                                                                                                                                                                                     | `:346–393`        |

**Bink** — `plugins/BIKPlayer/BIKPlayer.cpp` (1 468 lines) wraps the bundled FFmpeg-derived decoders:
`ReadHeader` (`:88–187`) parses the Bink header, `video_init` (`:384+`) and `sound_init` (`:282+`)
configure the planes, `QueueBuffer` (`:261–281`) feeds decoded audio, and `DecodeFrame` (`:205–237`)
returns one frame. The scalar and transform helpers live beside it (`dct.cpp`, `fft.cpp`, `rdft.cpp`,
`rational.cpp`, `GetBitContext.cpp`, `mem.cpp`).

## 5. Port status and the pins

All of it is ported, and the seam is the injected clock/sleep/video/audio rather than SDL:

| Port file                        | Pins                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/MoviePlayer.js`            | `batch47-movieplayer.test.js` (6), incl. the `frameWait == 0` refusal                                                                                                                                                                                                                                                                                                                                                        |
| `plugins/MVEPlayer/MVEPlayer.js` | `mve-player.test.js` (12): signature, refusals, segment dispatch, the two-chunk import, `decodeFrame`, both video decoders, the block copy, the audio decoder, audio init/queue, pacing, malformed-input bounds, missing-seam logging; `docs/tests/presentation/movies.test.js` (6) pins the container walk, the type table, the timer arithmetic and `decodeFrame`'s sleep on a synthetic three-block-plus-one-frame buffer |
| `plugins/BIKPlayer/BIKPlayer.js` | `bik-player.test.js` (21)                                                                                                                                                                                                                                                                                                                                                                                                    |
| `core/Interface.js` `playMovie`  | `interface-playmovie.test.js`, `gui-movie.test.js`                                                                                                                                                                                                                                                                                                                                                                           |

Two port deviations, both marked in code and both forced by the platform boundary: the clock/sleep
are injected services (a `sleep` seam that is absent logs once and plays un-paced), and the video
buffer comes from the video driver's `createBuffer` seam. Nothing else differs.

**Boot policy.** AGENTS.md parks movies for now: the boot does not play them, and the host's movie
window is the `Interface::PlayMovie` path once a host supplies `playMovie`'s video driver. Turning
them on is a host adapter, not a port task.
