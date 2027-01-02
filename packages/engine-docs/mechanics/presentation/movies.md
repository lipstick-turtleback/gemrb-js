# Movie law — the player seam, `Interface::PlayMovie`, and the two codecs

[Executable tests](../../test/presentation/movies.test.js) · [Player & dispatch pins](../../test/presentation/movies.player.test.js) · [The codec seam either side](../../test/presentation/movies.seams.test.js)

Status: **law, verified r2161** against `_refs_/gemrb-master/gemrb` (GemRB master) and pinned by
the engine suites and chapter tests listed in §5. Movies are **not** deferred: `AGENTS.md:432–436`
records that the movie player and the SDL audio seam are ported, and the boot plays them through
`playGameMovie` (§5). This file still exists because the codec law had to be written down
somewhere: a caller needs the seam without re-digging three thousand lines of codec C++ (rule 10).

Scope note: the **bitstream internals** of the two codecs (MVE video nibble prediction, Bink's DCT /
RDFT tables) are **not** restated here. Those bodies carry their own oracle cite headers line by line
in `plugins/MVEPlayer/*.js` and `plugins/BIKPlayer/*.js`, and their laws are pinned case by case; a
change inside a decoder reads that file, not this one. Everything a _host_ or a _caller_ needs is here.

## 1. `MoviePlayer` — the abstract player (`core/MoviePlayer.h:34–122`, `core/MoviePlayer.cpp:19–126`)

A movie is a **`Resource`**, not a `Video` stream: `Interface` fetches it by ref through the resource
manager and it registers under the `MoviePlayer` type id (`core/MoviePlayer.cpp:19`). A concrete
player supplies exactly one method:

| Member                                                                                                | Law                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DecodeFrame(VideoBuffer&)`                                                                           | pure virtual (`core/MoviePlayer.h:89`); `false` ends the movie                                                                                     |
| `movieFormat` / `movieSize`                                                                           | protected, **set by every plugin** ("make sure any new movie plugins set these", `core/MoviePlayer.h:73–75`)                                       |
| `framePos`, `lastTime`, `frame_wait`, `video_frameskip`, `video_skippedframes`                        | protected bookkeeping (`:76–82`)                                                                                                                   |
| `Play(Window*)`                                                                                       | blocking loop, §2 (`core/MoviePlayer.cpp:41–94`)                                                                                                   |
| `Stop()`                                                                                              | clears `isPlaying` and **resets the window manager's fade alpha** so a skipped movie does not leave a black screen (`core/MoviePlayer.cpp:96–101`) |
| `SetSubtitles(unique_ptr<SubtitleSet>)`, `EnableSubtitles(bool)`, `SubtitlesEnabled()`, `IsPlaying()` | bodies in `core/MoviePlayer.cpp:21–39` (the header only declares them, `core/MoviePlayer.h:98–101`)                                                |
| `Dimensions()`                                                                                        | the frame size the caller centres on (`core/MoviePlayer.h:94`)                                                                                     |

`SubtitleSet` (`core/MoviePlayer.h:40–65`) is a font + colour pair with two virtuals —
`NextSubtitleFrame()` and `SubtitleAtFrame(size_t)` — and **`RenderInBuffer`** does the drawing: while
`frame >= NextSubtitleFrame()` it clears the buffer and prints the string centred on the **entire**
buffer (`IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE`, `core/MoviePlayer.h:56–64`, the `font->Print`
call at `:62`). A subtitle set is therefore configured with the exact region it should fill; it does
not position itself.

`MoviePlayerControls` (`core/MoviePlayer.h:104–122`) is the only input the player has: a subview the
size of the movie that **stops the movie on any mouse-down** (`core/MoviePlayer.h:113–117`) and whose
key handler is not a pass-through — `'s'` toggles the subtitles and **any other key stops the movie**
(`core/MoviePlayer.cpp:128–141`). It draws nothing (`core/MoviePlayer.h:109`).

**The clock law** (`core/MoviePlayer.cpp:103–126`): `get_current_time` is a steady clock in
microseconds; `timer_start` records `lastTime`; `timer_wait(frameWait)` advances a _local_ time while
`time - lastTime > frameWait` (strictly greater — at equality nothing is skipped), subtracting one
interval and incrementing `video_frameskip` each pass, then sleeps the remainder and only then calls
`timer_start` again. `video_frameskip` is cumulative; nothing resets it.

**Hazard, inherited and refused (rule 21).** `frameWait == 0` makes that loop subtract nothing and
spin forever — upstream has no guard. The port refuses every non-positive wait before it even reads
the clock, logs an ERROR per call (`MoviePlayer.js`'s `timerWait`, a marked port addition) and never
spins. A later change must keep that guard, not "restore fidelity".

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

**In the port a film runs beside the engine, so the main loop stands still for it (MOVIE-4).** `mainLoopFrame` does nothing while a film is
pending, neither timers nor scripts, and the time of the film is not made up for. Before, a script went on under the film, and the next one it asked for was
dropped: after Sarevok's death the credits. What the script does in the same step after `StartMovie` still happens at once.

## 3. `Interface::PlayMovie` — everything around the player (`core/Interface.cpp:2112–2253`)

- **A `*` ref is refused first**: `if (IsStar(movieRef)) return -1;` (`core/Interface.cpp:2114`), before
  any table load.
- **The reference is resolved through `mvesnd.2da`, always** — not only when the movie is missing: the
  table is loaded, and when the movie's row exists the **`override`** column replaces the requested ref
  and **`sound_override`** replaces its sound. Both columns are looked up by name
  (`GetColumnIndex("override")`, `GetColumnIndex("sound_override")`) and a missing column leaves that
  field untouched. All of this runs **before** the holder is fetched, so the override is what gets
  opened (`core/Interface.cpp:2118–2132`, columns at `:2123` and `:2127`).
- **Sound is shut down before the picture**: music `HardEnd()`, the ambient manager deactivated, and
  the current speech stopped (through the handler when there is one, else
  `audioPlayback->StopSpeech()`) (`core/Interface.cpp:2135–2143`).
- The holder is fetched by ref, **by the override when there is one** (`:2145`); a missing movie
  returns `-1` and nothing else happens (`:2146–2147`).
- **Subtitles are on when any of three variables is**: `Display Movie Subtitles`, `Display Subtitles`
  and `Subtitles` — each tested with `== 1` (`:2150–2154`). The IWD/BG2 spelling differs, which is why
  all three are read.
- A `.mov` table with a `Frame` first column supplies the frames: the palette row
  (`red`/`green`/`blue` by `frame`) gives the colour, and `IESubtitles` renders the text for the frame
  (`:2156–2211`). The IESubtitles constructor skips non-digit row names so the `red`/`blue`/`green`
  palette rows never become frames (`:2169`).
- A `sound_override` resref plays alongside, on the movie preset, and is stopped afterwards
  (`core/Interface.cpp:2213–2216`, stopped at `:2240–2242`).
- **Cutscene state is saved, not assumed**: the existing `ScreenFlags::Cutscene` is remembered, the
  mode is set, and it is only cleared afterwards **if it was not already active** (`core/Interface.cpp:2218–2239`).
- The movie plays in a **borderless, silent, full-screen modal window** with the cursor feedback saved
  and restored around it (`:2227–2235`: `MakeWindow`, `Borderless | NoSounds`, `PresentModalWindow`,
  `SetCursorFeedback(MOUSE_NONE)`, `Play(win)`, `Close()`, cursor restored).
- Finally the movie is marked seen (`vars.Set(movieRef, 1)`) and the config saved so the movies list
  updates immediately (`core/Interface.cpp:2250–2251`).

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
`packages/engine-docs/test/presentation/movies.test.js`:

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

### Which plugin owns which extension

There is no separate dispatch table upstream: the **plugin registrations are the dispatch**, keyed by
the movie's file extension. `PLUGIN_RESOURCE(VLCPlayer, "mov")` and `"wbm"`
(`plugins/VLCPlayer/VLCPlayer.cpp:159–160`), `PLUGIN_IE_RESOURCE(MVEPlayer, "mve", IE_MVE_CLASS_ID)`
(`plugins/MVEPlayer/MVEPlayer.cpp:450`) and `PLUGIN_RESOURCE(BIKPlayer, "mve")`
(`plugins/BIKPlayer/BIKPlayer.cpp:1468`). Note the collision: Bink claims **`mve`**, not `bik` — IWD2
ships Bink streams under the MVE extension (`packages/engine/src/plugins/BIKPlayer/BIKPlayer.js`
records the reason from NearInfinity's `MveDecoder`), so the container is what tells the two decoders
apart. The port's table (`MOVIE_PLAYER_PLUGINS`, `packages/engine/src/core/MoviePlayer.js:337–343`) keeps
those **four** registrations and adds one: `"bik"` → `BIKPlayer`, the extension Bink files carry
outside IWD2 — five rows in all (a marked port addition, pinned in
`packages/engine-docs/test/presentation/movies.player.test.js`).

Resolution is a **walk, not a lookup**: `ResourceManager::GetResource` takes the descriptors
registered for the type in registration order and keeps the first whose `Create` succeeds
(`core/ResourceManager.cpp:192–212`; a preferred key type can be sorted to the front at `:194–203`,
which `PlayMovie` does not ask for). So when two plugins claim one extension, the first one that
refuses costs nothing but the attempt — upstream reopens the resource for every candidate
(`path->GetResource(ResRef, type2)` inside the loop, `core/ResourceManager.cpp:207–212`) — and the
next one tries; that is exactly how a Bink stream and a native Interplay stream both live under
`.mve`. The port mirrors the walk in `createMoviePlayer`, including the reopen (it rewinds the stream before each candidate — §5); the boot imports
the Bink module before the MVE one (`packages/engine/src/boot.js:413–414`), so the Bink decoder is
the first `.mve` candidate there and the native decoder the fallback.

## 5. The platform seams, and where each law is pinned

Progress is not restated here — the split ledger and the generated report carry it
([port status](../../../../docs/engine/port-status.md), [file index](../../../../docs/engine/port-files.md)). What this page
records is the seam each port file sits on and the tests that pin its laws; every seam is an
injected service (clock, sleep, video, audio) rather than SDL:

| Port file                        | Pins                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/MoviePlayer.js`            | `batch47-movieplayer.test.js`, incl. the `frameWait == 0` refusal; `packages/engine-docs/test/presentation/movies.player.test.js` pins the clock law's strict `>` and remainder sleep, the refusal for every non-positive wait, the declaration table, the first-success walk and the byte a refusing codec consumes                                                                                                               |
| `plugins/MVEPlayer/MVEPlayer.js` | `mve-player.test.js`: signature, refusals, segment dispatch, the two-chunk import, `decodeFrame`, both video decoders, the block copy, the audio decoder, audio init/queue, pacing, malformed-input bounds, missing-seam logging; `packages/engine-docs/test/presentation/movies.test.js` pins the container walk, the type table, the timer arithmetic and `decodeFrame`'s sleep on a synthetic three-block-plus-one-frame buffer |
| `plugins/BIKPlayer/BIKPlayer.js` | `bik-player.test.js`                                                                                                                                                                                                                                                                                                                                                                                                               |
| `core/Interface.js` `playMovie`  | `interface-playmovie.test.js`, `gui-movie.test.js`                                                                                                                                                                                                                                                                                                                                                                                 |

Two platform seams, both marked in code and both forced by the boundary: the clock and the sleep are
injected services, and the video buffer comes from the video driver's `createBuffer` seam. Neither
absence is silent any more: a missing clock logs once and returns 0 (timer `0`, frames play unpaced),
and a missing `sleep` logs once and plays as fast as the decoder runs (rule 12, MOVIE-3). Every other
difference from upstream is a **logged refusal** rather than a silent one: a non-positive `frameWait`
is refused instead of spun on (§1), a `play()` with no window logs that key and mouse skips are
unreachable, a missing `swapBuffers` is an ERROR that ends the movie, and a missing subtitle buffer
logs one ERROR per play.

**Sound of Bink films.** All seven films of Icewind Dale II have DCT sound in blocks of 1024 or 2048 values. The transform is put together of smaller
ones, each at its own place in the block (`plugins/BIKPlayer/fft.cpp:277–280`). The port lost that place from 128 values on, so the films were loud noise
(BIKNOISE-1). The sound was compared with what FFmpeg decodes: the samples differ by one or two of 32768.

Two dispatch defects were found by re-deriving §4 and are **fixed**: `createMoviePlayer` handed one
stream to every candidate instead of reopening the resource per descriptor
(`core/ResourceManager.cpp:207–212`), so a candidate that reads before refusing starved the next one —
with both codecs registered, a valid native `.mve` was refused after the Bink decoder consumed its
four-byte signature (MOVIE-1). It now rewinds to the stream's starting position before each
`desc.create(stream)`, and `packages/engine-docs/test/presentation/movies.player.test.js` pins the whole file reaching
the MVE decoder. The cosmetic half is fixed too: `moviePlayerTypeFor` took the class name from a map
keyed by extension alone, so a second registration for `.mve` could name `MVEPlayer` while `create` was
the Bink descriptor; it now names the descriptor it returns (MOVIE-2).

**Boot policy.** The boot plays movies through one seam, `playGameMovie(ref, flags)`
(`packages/engine/src/boot.js:3928–3965`): a `windowServices.playMovie` override wins; without a
`makeMoviePlayer` factory it logs and returns `-1`; a second request while one is pending
waits for the end of the first (MOVIE-4); then it calls `interfacePlayMovie` with the config, the music and
ambient managers, the factory, the microsecond clock, the video driver and `saveConfig`. The boot
wires that function into the script bindings and the game (`boot.js:3016`, `boot.js:3211`,
`boot.js:4070`, `boot.js:4445`). The host supplies the factory: `apps/game/boot/open-game.js` passes
`createWebMovieFactory(...)` from `@gemrb-js/platform-web/movies`, and that factory is a
**codec seam, not a drawing surface**. It builds a `BrowserMoviePlayer`
(`packages/platform-web/src/movies.js:20–55`) which extends the ported `MoviePlayer` — so `isPlaying`,
`Stop`'s fade reset and the `'s'`-toggles-subtitles/any-other-key-stops controls law stay the
engine's — and takes its decode loop from an `HTMLVideoElement` playing the WebM. That
is the same split upstream has for `.wbm`: `VLCPlayer` decodes through libVLC, a native library
the port models as a backend seam (`plugins/VLCPlayer/VLCPlayer.js` header), so the browser's own
WebM codec stands where libVLC stands, not where the engine's decoders do. A page that opened by itself, without
a click, may not play sound yet; the movie then plays silently instead of not at all. Two consequences a
reader will otherwise get wrong:

- the engine's `.mve`/`.bik` route (`createMoviePlayer` → `MOVIE_PLAYER_PLUGINS`) is **not** what
  the web host runs: the factory asks only for a WebM, so a `.mve` ref fails to open and the
  playback ends on the browser's error line;
- the WebM is looked up in the order upstream mounts its folders: `<language>/movies`, then `movies`
  (`Interface.cpp:254–258`), and last in the BIFs as type `IE_WBM_CLASS_ID`. The last step is a
  port extension (upstream's `VLCPlayer` registers no type id): PST:EE keeps all 33 of its movies
  there, BG2:EE its 13 tutorials. A loose file is streamed, an archived one is read whole;
- nothing in the browser decodes MVE or Bink, and nothing in the engine decodes WebM — the
  formats split exactly at that seam, and
  [`movies.seams.test.js`](../../test/presentation/movies.seams.test.js) pins both halves;
- **a film the game does not have is one logged line, not a decode error.** IWD:EE ships no
  party-death film (`movies/` holds avalanch, bislogo, credits, ecredit, howdrag, howseer, intro,
  logo), while `GUIWORLD.py:119–122` plays one for every game but classic IWD — so
  `playMovie("death")` there has nothing to attempt. `createWebMovieFactory` answers it before any
  `mediaUrl` or `<video>` and logs `Movie <ref>: the game has no movies/<ref>.wbm`, where upstream is
  silent (`Interface.cpp:2145–2148` returns `-1` and the script ignores it); a missing path handed on
  would be a page 404 the element reports as a format error instead
  (`packages/platform-web/test/movies.test.js`). The `iwdee-game-over` picture logs exactly that line
  and then draws the death window.

The three `playGameMovie` branches above are **not pinned**: `playGameMovie` is a closure inside
`boot.js` with no export, so a test can only reach it by booting the engine. Making them checkable
means lifting the seam into an exported factory —
`makePlayGameMovie({ makeMoviePlayer, interfacePlayMovie, … })`, which a test then calls with a
stub `makeMoviePlayer` to assert `-1` and the pending skip.

## 6. Round 2091 — the double buffer, the played-once gate and the fade (first sweep)

- **`CopyFrame` presents `gstData.back_buf1`, not "the frame".** `RenderFrame` swaps `back_buf1`/
  `back_buf2` on every `MVE_VIDEO_DELTA_FRAME` (`MVEPlayer.cpp:422–426`), so the frame just decoded
  lives at _alternating_ halves and `CopyFrame` blits whichever half the pointer names
  (`MVEPlayer.cpp:187`). A view pinned at byte 0 therefore shows half A's older content every other
  frame — half rate with ghosted deltas. `presentedPixels()` derives the plane from the live
  `back_buf1` (a `guint16*`, so the byte base is `back_buf1 * 2` for both RGB555 and RGBPAL8). Reach:
  classic BG2/BG1/IWD/PST and mods — no EE install ships a `.mve` (0 of 62 574 BG2:EE resources).
- **`GemRB.PlayMovie(resref[, flag])` is a _gate_, not a call** (`GUIScript.cpp:4217–4221`):
  `ind = GetDictionary().Get(resref, 0); if (flag) ind = 0; if (!ind) ind = PlayMovie(resref); return
ind`. `Interface.playMovie` writes the marker on success (`Interface.cpp:2249–2251`); nothing read
  it, so `GUIOPT`'s CREDITS button replayed on every click. One exported `playMovieBinding` in
  `core/Interface.js` owns the law and boot's `playGameMovie` delegates to it.
- **`Stop()` clears the fade** so an early skip leaves no black screen (`MoviePlayer.cpp:96–101`).
  The port's arm read `services.windowManager` (never injected) and wrote `.FadeColor` for the
  `fadeColor` member — dead code that threw when wired. `Interface.playMovie` now hands the player the
  window manager it owns for its own modal window (`:2222–2226`), and `stop()` clears `fadeColor.a`.
- Movies **play once by dictionary**, so a second `PlayMovie` answers 1 without opening a player, and
  `flag` forces a replay. Subtitles, the `mvesnd` override, music/ambient stop-restart and the cutscene
  flag are unchanged (`Interface.cpp:2112–2253`).
