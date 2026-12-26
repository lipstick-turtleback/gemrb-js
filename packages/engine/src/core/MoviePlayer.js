// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/MoviePlayer.cpp core/MoviePlayer.h
// Purpose: MoviePlayer implementation for core engine behavior.
// Readiness: 100% (ported)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/MoviePlayer.h + MoviePlayer.cpp (round 423,
// wave 8 — partial). The movie-player state machine: subtitle toggling, the
// frame timer (frameskip accounting), playback state, and the key controls.
//
// Stage: the state/accessors/timer/controls are ported, and Play installs the
// MoviePlayerControls overlay on the movie window (MoviePlayer.cpp:41–45,94) so keys and
// clicks reach it during playback. DecodeFrame (codec) and SubtitleSet buffer rendering
// are the host video seam, injected.
//
// Deviations: get_current_time is injected (services.getMicroseconds; without it the refusal is
// logged and the time is 0); timer_wait's sleep is injected (services.sleep, default
// no-op for headless). The Play loop's drawing/subtitle buffers come from the video seam
// instead of VideoDriver->CreateBuffer; a caller that passes no window gets the missing
// controls logged (rule 12) rather than an assert.

import { GEM_OK } from "@gemrb-js/formats/core/errors.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { GEM_STREAM_START } from "@gemrb-js/formats/core/Streams/DataStream.js";
import { TypeID } from "@gemrb-js/formats/core/TypeID.js";
import { View } from "./GUI/View.js";
import { BufferFormat } from "./Video/Video.js";

// Font alignment flags (TextSystem/Font.h:38,42).
export const IE_FONT_ALIGN_CENTER = 0x01;
export const IE_FONT_ALIGN_MIDDLE = 0x20;

/** SubtitleSet (MoviePlayer.h:45–70) — subtitle frames rendered over the movie.
 * The font/buffer are the host raster seam; subclasses provide the frames. */
export class SubtitleSet {
	constructor(font, col = new Color(255, 255, 255, 255)) {
		this.col = col;
		this.font = font;
	}

	/** NextSubtitleFrame (MoviePlayer.h:53) — subclasses override. */
	nextSubtitleFrame() {
		return 0;
	}

	/** SubtitleAtFrame (MoviePlayer.h:54) — subclasses override. */
	subtitleAtFrame(_frame) {
		return "";
	}

	/** RenderInBuffer (MoviePlayer.h:56–64). */
	renderInBuffer(buffer, frame) {
		if (frame >= this.nextSubtitleFrame()) {
			buffer.clear();
			const str = this.subtitleAtFrame(frame);
			const rect = new Region(new Point(0, 0), buffer.size());
			this.font.print?.(rect, str, IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE, {
				col: this.col,
				bg: ColorBlack,
			});
		}
	}
}

/** MoviePlayer (MoviePlayer.h:34–102). */
export class MoviePlayer {
	static ID = new TypeID("MoviePlayer"); // MoviePlayer.cpp:11

	constructor(services = {}) {
		this.services = services;
		this.isPlaying = false; // MoviePlayer.h:68
		this.showSubtitles = false; // MoviePlayer.h:69
		this.subtitles = null; // MoviePlayer.h:70
		// MoviePlayer.h:73–74 — "NOTE: make sure any new movie plugins set these!". The field was
		// missing from the port (nothing read it while every decoder was a stub); VLCPlayer's
		// Import resets it to DISPLAY before libVLC negotiates a format (VLCPlayer.cpp:28).
		this.movieFormat = BufferFormat.DISPLAY;
		this.movieSize = { w: 0, h: 0 }; // MoviePlayer.h:75
		this.framePos = 0; // MoviePlayer.h:76
		this.lastTime = 0; // MoviePlayer.h:78
		this.frame_wait = 0; // MoviePlayer.h:80
		this.video_frameskip = 0; // MoviePlayer.h:81
		this.video_skippedframes = 0; // MoviePlayer.h:82
	}

	/** Dimensions (MoviePlayer.h:94). */
	dimensions() {
		return this.movieSize;
	}

	/** SetSubtitles (MoviePlayer.cpp:21–24). */
	setSubtitles(subs) {
		this.subtitles = subs;
	}

	/** EnableSubtitles (MoviePlayer.cpp:26–29). */
	enableSubtitles(set) {
		this.showSubtitles = set;
	}

	/** SubtitlesEnabled (MoviePlayer.cpp:31–34). */
	subtitlesEnabled() {
		return !!(this.showSubtitles && this.subtitles);
	}

	/** IsPlaying (MoviePlayer.cpp:36–39). */
	isPlayingNow() {
		return this.isPlaying;
	}

	/** Stop (MoviePlayer.cpp:96–101). */
	stop() {
		this.isPlaying = false;
		// update in case of early skipping: a skipped movie must not leave the screen black.
		// The manager's field is `fadeColor` (WindowManager.js:116, WindowManager.h's FadeColor
		// member); reading `services.windowManager` alone left this arm dead (found-issues
		// MOVIE-3, r2091) because no site ever injected the manager — Interface.playMovie does now.
		const wm = this.services.windowManager;
		if (wm?.fadeColor) wm.fadeColor.a = 0;
	}

	/** get_current_time (MoviePlayer.cpp:103–106) — `steady_clock::now()` upstream, i.e.
	 * the host's monotonic clock; here that is the injected `getMicroseconds` seam
	 * (platform-interface.md "time"). A missing seam must not fall back to a host global:
	 * r1683 W10-SVC-10. The refusal is logged once (rule 12) and returns 0,
	 * which makes `timerWait` sleep the whole frame instead of skipping frames. */
	getCurrentTime() {
		const clock = this.services.getMicroseconds;
		if (typeof clock === "function") return clock();
		if (!this._noClockLog) {
			this._noClockLog = true;
			Log(
				LogLevel.WARNING,
				"MoviePlayer",
				"no getMicroseconds clock seam: movie timing is frozen (frames play at the sleep interval)",
			);
		}
		return 0;
	}

	/** timer_start (MoviePlayer.cpp:108–111). */
	timerStart() {
		this.lastTime = this.getCurrentTime();
	}

	/** timer_wait (MoviePlayer.cpp:113–126) — frameskip accounting + sleep. */
	timerWait(frameWait) {
		if (!(frameWait > 0)) {
			// PORT ADDITION (rule 21, AGENTS.md): upstream's `while (time - lastTime > frameWait)`
			// never advances when frameWait is 0 (`time -= 0`), so the loop hangs forever; the
			// audit recorded it as an inherited hazard (audit-truthfulness-sweep-2026-12-02.md:173).
			// The sleep is skipped and the refusal logged instead of spinning.
			Log(
				LogLevel.ERROR,
				"MoviePlayer",
				"timerWait({}): non-positive frame wait, refusing to spin (MoviePlayer.cpp:113–126)",
				frameWait,
			);
			return;
		}
		let time = this.getCurrentTime();
		while (time - this.lastTime > frameWait) {
			time -= frameWait;
			this.video_frameskip++;
		}
		const toSleep = frameWait - (time - this.lastTime);
		if (typeof this.services.sleep === "function") this.services.sleep(toSleep);
		else if (!this._noSleepLog) {
			this._noSleepLog = true;
			Log(
				LogLevel.WARNING,
				"MoviePlayer",
				`no sleep seam: the ${toSleep} µs frame wait is not slept, so the movie plays as fast as it decodes`,
			);
		}
		this.timerStart();
	}

	/** Play (MoviePlayer.cpp:41–94) — the blocking decode/draw loop. The
	 * window/buffer management is host-side: the host pushes the movie's drawing buffer
	 * onto the video seam (:79 `PushDrawingBuffer(vb)`) and supplies `swapBuffers` (:91), and
	 * the pushed buffer is what `DecodeFrame` fills (:80 `DecodeFrame(*vb)`).
	 * The pass-through was missing (DecodeFrame got no buffer at all), which made every
	 * buffer-copying decoder refuse.
	 */
	play(win) {
		// MoviePlayer.cpp:41–44 — the control overlay. Upstream never makes the player
		// own a window: it wraps the movie in a `MoviePlayerControls` View and adds it in
		// front, so every key press reaches `OnKeyPress` ('s' toggles the subtitles,
		// anything else stops the movie, MoviePlayer.cpp:128–141) and a mouse press
		// stops it (MoviePlayer.h:116–120). The port built the class but never installed
		// it, so movies could not be skipped at all (wave-14 S2-02).
		const mpc = new MoviePlayerControls(this);
		const hasWindow = typeof win?.addSubviewInFrontOfView === "function";
		if (hasWindow) {
			mpc.setFrameSize(win.frame?.size ?? this.dimensions()); // :44 SetFrameSize(win->Dimensions())
			win.addSubviewInFrontOfView(mpc); // :45
			// :73 — "we bypass the WindowManager for drawing, but for event handling we
			// need this": the movie window must be the focused view of its window.
			win.focus?.();
		} else {
			// PORT ADDITION (rule 12): a headless/host caller with no window still plays the
			// frames, but nothing can receive the skip/stop keys; name the missing seam.
			Log(
				LogLevel.WARNING,
				"MoviePlayer",
				"play: no movie window to hold the playback controls; key/mouse skips are unreachable (MoviePlayer.cpp:44–45,73)",
			);
		}
		this.isPlaying = true;
		let subtitleBufferMissing = false;
		try {
			do {
				const pushed = this.services.video?.drawingBuffer ?? null; // :79–80
				if (this.decodeFrame(pushed) === false) this.stop(); // error / end
				if (this.subtitles && this.showSubtitles) {
					// the subtitle strip is its own pushed buffer (:62, :87); the host owns it, so it
					// arrives through the video seam. Upstream asserts it exists (:85).
					const subBuf = this.services.video?.subtitleBuffer ?? null;
					if (subBuf) {
						this.subtitles.renderInBuffer(subBuf, this.framePos); // :88
					} else if (!subtitleBufferMissing) {
						// PORT ADDITION (rule 12): one line per play, not one per frame.
						subtitleBufferMissing = true;
						Log(
							LogLevel.ERROR,
							"MoviePlayer",
							"play: subtitles are enabled but the video seam pushed no subtitle buffer (MoviePlayer.cpp:84–89)",
						);
					}
				}
			} while (this.swapMovieBuffer() && this.isPlaying);
		} finally {
			// :94 — `delete win->View::RemoveSubview(mpc)`: always removed, also when a decoder
			// throws, or the overlay would keep eating the next window's keys.
			if (hasWindow) win.removeSubview(mpc);
		}
	}

	/**
	 * The loop's `VideoDriver->SwapBuffers(0)` (:91). `0` is the "refresh cap" argument
	 * (Video.cpp:121–140 → GetVirtualRefreshCap), NOT the seam's default 30 — passing no
	 * argument capped every movie at 30 fps. A driver that is missing is upstream's loud
	 * driver failure, not "keep playing": the movie stops and says why (rule 12/21), so a
	 * codec that never ends cannot spin forever. The loop continues only on
	 * `SwapBuffers(0) == GEM_OK` (:91; Video.cpp:145 returns PollEvents()), so a GEM_ERROR
	 * (-1, a quit from the event poll) or a driver answering nothing stops the movie
	 * (wave-15 W15-19 — the port used to stop on `false` only).
	 * @returns {boolean} keep playing
	 */
	swapMovieBuffer() {
		const swap = this.services.video?.swapBuffers;
		if (typeof swap !== "function") {
			if (!this.swapSeamMissing) {
				this.swapSeamMissing = true;
				Log(
					LogLevel.ERROR,
					"MoviePlayer",
					"play: the video seam has no swapBuffers; stopping instead of spinning (MoviePlayer.cpp:91, Video.cpp:121–140)",
				);
			}
			return false;
		}
		return swap.call(this.services.video, 0) === GEM_OK;
	}

	/** DecodeFrame (MoviePlayer.h:89) — codec seam, subclasses/host override. */
	decodeFrame() {
		return false;
	}
}

/** MoviePlayerControls (MoviePlayer.h:120–122, MoviePlayer.cpp:128–141) — the View
 * `MoviePlayer::Play` puts in front of the movie window (`:44–45`, removed at `:94`).
 * It paints nothing (MoviePlayer.h:110–111 `DrawSelf` is empty): its whole job is the
 * two input handlers — 's' toggles the subtitles, any other key and any mouse press
 * stop the movie. */
export class MoviePlayerControls extends View {
	constructor(player) {
		// MoviePlayer.h:120 — `View(Region(Point(), player.Dimensions()))`
		super(new Region(new Point(0, 0), player.dimensions()));
		this.player = player;
	}

	/** DrawSelf (MoviePlayer.h:109) — no controls to paint yet. */
	drawSelf(_drawFrame, _clip) {}

	/** OnKeyPress (MoviePlayer.cpp:128–141) — `KeyboardKey keycode = Key.keycode`. */
	onKeyPress(key, _mod = 0) {
		if (key?.keycode === 115 /* 's' */) {
			this.player.enableSubtitles(!this.player.subtitlesEnabled());
		} else {
			this.player.stop();
		}
		return true;
	}

	/** OnMouseDown (MoviePlayer.h:113–117) — a click anywhere over the movie stops it. */
	onMouseDown(_point, _event) {
		this.player.stop();
		return true;
	}
}

// ── the movie-player dispatch (resource type → player class) ────────────────────────────────
//
// Interface::PlayMovie gets its player from the resource manager:
//   `moviePlayer = gamedata->GetResourceHolder<MoviePlayer>(actualMovieRef)` (Interface.cpp:2140)
// which, for a resource *type*, walks the ResourceDescs registered against
// `MoviePlayer::ID` in registration order and Creates the first whose stream opens
// (ResourceManager.cpp:185–229, printed candidates :112–118). A plugin declares those
// descriptors with PLUGIN_RESOURCE / PLUGIN_IE_RESOURCE at the bottom of its .cpp, so the
// extension list *is* the dispatch — there is no per-game movie table to hard-code
// (AGENTS.md rule 15). The port had neither the descriptors nor a caller, so this section
// ports the declaring and consuming half the plugins and Interface::PlayMovie need; each movie
// plugin module registers itself on import, exactly like its PLUGIN_RESOURCE lines.

/**
 * The movie plugins upstream ships, as (extension, plugin class name) pairs — the
 * `PLUGIN_RESOURCE` / `PLUGIN_IE_RESOURCE` declarations of the movie plugins:
 * `VLCPlayer.cpp:159–160` (`mov`, `wbm`), `MVEPlayer.cpp:447`
 * (`PLUGIN_IE_RESOURCE(MVEPlayer, "mve", IE_MVE_CLASS_ID)`) and `BIKPlayer.cpp:1467`
 * (`PLUGIN_RESOURCE(BIKPlayer, "mve")`). Both `mve` entries exist upstream; which one is
 * tried first is the plugin load order, so the native MVE decoder is listed first here.
 *
 * PORT ADDITION — `bik`: upstream registers BIKPlayer for `mve` only, yet its own
 * GUIScript.cpp:4195 documents a movie ref as "a .mve/.bik (or vlc compatible) resource",
 * and the Bink decoder is the only reader of a `.bik` file. A probe by extension
 * (ResourceManager.cpp:145–164) would otherwise find no producer for `.bik` at all.
 *
 * This table only names classes for resolution and messages; a live registration in
 * PluginMgr always wins, and only a live registration can build a player.
 */
export const MOVIE_PLAYER_PLUGINS = Object.freeze([
	{ ext: "wbm", className: "VLCPlayer" }, // VLCPlayer.cpp:160 — EE movies, the default path
	{ ext: "mov", className: "VLCPlayer" }, // VLCPlayer.cpp:159
	{ ext: "mve", className: "MVEPlayer" }, // MVEPlayer.cpp:447 — IE_MVE_CLASS_ID
	{ ext: "mve", className: "BIKPlayer" }, // BIKPlayer.cpp:1467 — also claims "mve"
	{ ext: "bik", className: "BIKPlayer" }, // port addition (see above)
]);

/**
 * The extension a movie ref names, lowercased, without the dot (`intro.wbm` → `wbm`).
 * ResRefs are extension-less upstream (the extension comes from the ResourceDesc); a host
 * seam such as `makeMoviePlayer(ref)` may see a filename, so both shapes are accepted.
 * @param {string} resRef
 * @returns {string} "" when the ref names no extension
 */
export function movieRefExtension(resRef) {
	const ref = String(resRef ?? "").trim();
	const dot = ref.lastIndexOf(".");
	if (dot === -1 || dot === ref.length - 1) return "";
	return ref.slice(dot + 1).toLowerCase();
}

/**
 * PLUGIN_RESOURCE(cls, ext) / PLUGIN_IE_RESOURCE(cls, ext, ie_id) (plugindef.h:186–196):
 * register a movie plugin class for one extension —
 * `mgr->RegisterResource(&cls::ID, &CreateResource<cls>::func, ext[, ie_id])`. The factory
 * is `CreateResource<Res>::func` (plugindef.h:108–118): construct the resource and keep it
 * only when it opened (`new Res; Open(str) ? holder : nullptr`); the port calls the plugin's
 * `Import` directly because the movie players expose it as their opener (VLCPlayer.cpp:25).
 *
 * @param {Function} PlayerClass a MoviePlayer subclass with a static `ID` (VLCPlayer.ID)
 * @param {string} ext the file extension this class produces
 * @param {{ keyType?: number, create?: ((stream: any) => any)|null }} [opts] `keyType` is
 *   PLUGIN_IE_RESOURCE's ie_id (:195); `create` is a port addition — upstream's libVLC exists as a
 *   process-wide library, while the port's decoder is injected by the host, so a plugin that
 *   needs one closes over it here instead of in a constructor with no arguments.
 * @returns {boolean} whether the declaration was accepted
 */
export function registerMoviePlayerResource(PlayerClass, ext, { keyType = 0, create = null } = {}) {
	if (typeof PlayerClass !== "function" || !PlayerClass.ID) {
		Log(
			LogLevel.ERROR,
			"MoviePlayer",
			"registerMoviePlayerResource: refusing a player class without a static ID ({})",
			ext,
		);
		return false;
	}
	if (typeof ext !== "string" || ext === "") {
		Log(
			LogLevel.ERROR,
			"MoviePlayer",
			`registerMoviePlayerResource: refusing an empty extension for ${PlayerClass.ID?.description ?? "?"}`,
		);
		return false;
	}
	const factory =
		create ??
		((stream) => {
			const player = new PlayerClass();
			return player.import(stream) ? player : null; // plugindef.h:108–118
		});
	const key = ext.toLowerCase();
	const className = PlayerClass.ID?.description ?? PlayerClass.name ?? "";
	moviePlayerClassNames.set(key, className);
	// Two plugins may claim one extension (BIKPlayer and MVEPlayer both take ".mve"), and a map
	// keyed by the extension alone then names the last registrant while the walk tries the first.
	// Keep the name with the descriptor the registration produced (MOVIE-2).
	PluginMgr.Get().registerResource(MoviePlayer.ID, factory, key, keyType);
	const registered = PluginMgr.Get().getResourceDesc(MoviePlayer.ID).at(-1);
	if (registered) moviePlayerClassByDesc.set(registered, className);
	return true;
}

/**
 * The concrete plugin class behind each registered extension (`ext` → class name). A port
 * addition: `ResourceDesc` carries the resource *type* (`MoviePlayer::ID`), never the plugin
 * class (ResourceDesc.h:19–45), so a registration records the class name here for resolution
 * and log lines. Bounded by the number of registered movie plugins (5 upstream).
 * @type {Map<string, string>}
 */
const moviePlayerClassNames = new Map();
/** The class that registered each descriptor (`MoviePlayer.js` registration → descriptor). */
const moviePlayerClassByDesc = new WeakMap();

/**
 * The live descriptors registered for `MoviePlayer::ID` — `PluginMgr::GetResourceDesc`
 * (PluginMgr.cpp:28–30), i.e. the list ResourceManager::GetResource walks
 * (ResourceManager.cpp:192–212).
 * @returns {import("@gemrb-js/formats/core/ResourceDesc.js").ResourceDesc[]}
 */
export function moviePlayerResourceDescs() {
	return PluginMgr.Get().getResourceDesc(MoviePlayer.ID);
}

/**
 * Resolve a movie ref to the player that would open it: a live registration wins (the
 * descriptors are tried in registration order, ResourceManager.cpp:192–212); otherwise the
 * declaration table answers with the class *name* so `.wbm`/`.bik`/`.mve` stay resolvable
 * while BIKPlayer/MVEPlayer are still metadata stubs — such an entry has no `create` and
 * cannot build anything, which `createMoviePlayer` reports.
 * @param {string} resRef movie resource reference (`intro.wbm`, or a bare ResRef)
 * @returns {{ ext: string, className: string, create: ((stream: any) => any)|null }|null}
 *   null (logged) when no plugin claims the extension
 */
export function moviePlayerTypeFor(resRef) {
	const ref = String(resRef ?? "");
	const ext = movieRefExtension(ref);
	if (!ext) {
		Log(
			LogLevel.ERROR,
			"MoviePlayer",
			`moviePlayerTypeFor('${ref}'): no file extension — cannot choose a movie player`,
		);
		return null;
	}
	for (const desc of moviePlayerResourceDescs()) {
		const descExt = String(desc.getExt() ?? "").toLowerCase();
		if (descExt !== ext) continue;
		return {
			ext,
			// The descriptor's own class, not the ext-keyed map: a second registration for the
			// same extension overwrites the map, so the map could name BIKPlayer while `create`
			// closes over the MVE descriptor (MOVIE-2).
			className:
				moviePlayerClassByDesc.get(desc) ??
				moviePlayerClassNames.get(descExt) ??
				desc.getType?.()?.description ??
				"",
			create: (stream) => desc.create(stream),
		};
	}
	// no live plugin claims it — fall back to the upstream declaration table (name only)
	const declared = MOVIE_PLAYER_PLUGINS.find((plugin) => plugin.ext === ext);
	if (!declared) {
		Log(
			LogLevel.ERROR,
			"MoviePlayer",
			`moviePlayerTypeFor('${ref}'): no movie plugin is declared for '.${ext}'`,
		);
		return null;
	}
	return { ext, className: declared.className, create: null };
}

/**
 * Interface::PlayMovie's player acquisition (Interface.cpp:2140): build the player that owns
 * this movie resource. `null` + an ERROR line whenever the movie cannot be played — no
 * plugin for the extension, a plugin class that is not ported/registered yet, or a plugin
 * whose Import refused the stream (rule 12; upstream's GetResource simply yields no holder
 * and PlayMovie returns -1 at :2141–2143).
 * @param {string} resRef
 * @param {any} [stream] the movie resource's DataStream
 * @returns {MoviePlayer|null}
 */
export function createMoviePlayer(resRef, stream = null) {
	// ResourceManager::GetResource (:192–212) walks every candidate registered for the type in
	// registration order and keeps the first whose Open succeeds, so a Bink stream behind an
	// ".mve" name falls through the native MVE decoder to BIKPlayer. Mirror that: try each
	// matching descriptor, remember the last refusal, and only then report.
	const ext = movieRefExtension(resRef);
	if (!ext) {
		Log(
			LogLevel.ERROR,
			"MoviePlayer",
			`createMoviePlayer('${resRef}'): no file extension — cannot choose a movie player`,
		);
		return null;
	}
	// ResourceManager.cpp:205–210 opens the resource *per candidate* (type × path), so every
	// plugin reads the bytes from the start. Handing one stream down the list let the first
	// codec consume the header before refusing — BIKPlayer reads four bytes of an MVE, and the
	// MVE decoder then failed on "rplay…" — so a playable movie reported null (MOVIE-1).
	const startPos = typeof stream?.getPos === "function" ? stream.getPos() : 0;
	const canSeek = typeof stream?.seek === "function";
	for (const desc of moviePlayerResourceDescs()) {
		if (String(desc.getExt() ?? "").toLowerCase() !== ext) continue;
		if (canSeek) stream.seek(startPos, GEM_STREAM_START);
		const player = desc.create(stream);
		if (player) return player;
	}
	const type = moviePlayerTypeFor(resRef);
	if (!type) return null;
	if (!type.create) {
		Log(
			LogLevel.ERROR,
			"MoviePlayer",
			`createMoviePlayer('${resRef}'): the ${type.className} plugin is not registered — port/import its module (plugins/${type.className}/${type.className}.js) first`,
		);
		return null;
	}
	Log(
		LogLevel.ERROR,
		"MoviePlayer",
		`createMoviePlayer('${resRef}'): ${type.className} refused the movie stream`,
	);
	return null;
}
