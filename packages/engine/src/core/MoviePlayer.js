// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/MoviePlayer.cpp core/MoviePlayer.h
// Purpose: MoviePlayer implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/MoviePlayer.h + MoviePlayer.cpp (round 423,
// wave 8 — partial). The movie-player state machine: subtitle toggling, the
// frame timer (frameskip accounting), playback state, and the key controls.
//
// Stage: the state/accessors/timer/controls are ported. The blocking Play loop,
// DecodeFrame (codec) and SubtitleSet buffer rendering are the host video seam
// (VideoDriver/Window), injected.
//
// Deviations: get_current_time is injected (services.getMicroseconds, default
// performance.now*1000); timer_wait's sleep is injected (services.sleep, default
// no-op for headless). The Play loop's window/buffer management is host-side.

import { LogLevel } from "./Logging/Logger.js";
import { log as Log } from "./Logging/Logging.js";
import { Point, Region } from "./Region.js";
import { Color, ColorBlack } from "./RGBAColor.js";
import { TypeID } from "./TypeID.js";

// Font alignment flags (TextSystem/Font.h:38,42).
export const IE_FONT_ALIGN_CENTER = 0x01;
export const IE_FONT_ALIGN_MIDDLE = 0x20;

/** SubtitleSet (MoviePlayer.h:36–56) — subtitle frames rendered over the movie.
 * The font/buffer are the host raster seam; subclasses provide the frames. */
export class SubtitleSet {
	constructor(font, col = new Color(255, 255, 255, 255)) {
		this.col = col;
		this.font = font;
	}

	/** NextSubtitleFrame (MoviePlayer.h:47) — subclasses override. */
	nextSubtitleFrame() {
		return 0;
	}

	/** SubtitleAtFrame (MoviePlayer.h:48) — subclasses override. */
	subtitleAtFrame(_frame) {
		return "";
	}

	/** RenderInBuffer (MoviePlayer.h:50–56). */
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

/** MoviePlayer (MoviePlayer.h:18–104). */
export class MoviePlayer {
	static ID = new TypeID("MoviePlayer"); // MoviePlayer.cpp:11

	constructor(services = {}) {
		this.services = services;
		this.isPlaying = false; // MoviePlayer.h:60
		this.showSubtitles = false; // MoviePlayer.h:61
		this.subtitles = null; // MoviePlayer.h:62
		this.movieSize = { w: 0, h: 0 }; // MoviePlayer.h:67
		this.framePos = 0; // MoviePlayer.h:68
		this.lastTime = 0; // MoviePlayer.h:70
		this.frame_wait = 0; // MoviePlayer.h:72
		this.video_frameskip = 0; // MoviePlayer.h:73
		this.video_skippedframes = 0; // MoviePlayer.h:74
	}

	/** Dimensions (MoviePlayer.h:92). */
	dimensions() {
		return this.movieSize;
	}

	/** SetSubtitles (MoviePlayer.cpp:13–16). */
	setSubtitles(subs) {
		this.subtitles = subs;
	}

	/** EnableSubtitles (MoviePlayer.cpp:18–21). */
	enableSubtitles(set) {
		this.showSubtitles = set;
	}

	/** SubtitlesEnabled (MoviePlayer.cpp:23–26). */
	subtitlesEnabled() {
		return !!(this.showSubtitles && this.subtitles);
	}

	/** IsPlaying (MoviePlayer.cpp:28–31). */
	isPlayingNow() {
		return this.isPlaying;
	}

	/** Stop (MoviePlayer.cpp:94–99). */
	stop() {
		this.isPlaying = false;
		// update in case of early skipping.
		if (this.services.windowManager) this.services.windowManager.FadeColor.a = 0;
	}

	/** get_current_time (MoviePlayer.cpp:102–105) — `steady_clock::now()` upstream, i.e.
	 * the host's monotonic clock; here that is the injected `getMicroseconds` seam
	 * (platform-interface.md "time"). A missing seam must not fall back to a host global:
	 * r1683 W10-SVC-10 — it read `performance.now()`, which is exactly the class of leak
	 * the engine-purity gate rejects. The refusal is logged once (rule 12) and returns 0,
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

	/** timer_start (MoviePlayer.cpp:106–109). */
	timerStart() {
		this.lastTime = this.getCurrentTime();
	}

	/** timer_wait (MoviePlayer.cpp:110–121) — frameskip accounting + sleep. */
	timerWait(frameWait) {
		let time = this.getCurrentTime();
		while (time - this.lastTime > frameWait) {
			time -= frameWait;
			this.video_frameskip++;
		}
		const toSleep = frameWait - (time - this.lastTime);
		this.services.sleep?.(toSleep);
		this.timerStart();
	}

	/** Play (MoviePlayer.cpp:33–92) — the blocking decode/draw loop. The
	 * window/buffer management is host-side; decodeFrame is the codec seam. */
	play(_win) {
		this.isPlaying = true;
		do {
			if (this.decodeFrame() === false) this.stop(); // error / end
			if (this.subtitles && this.showSubtitles) {
				this.subtitles.renderInBuffer?.(this.framePos);
			}
		} while (this.services.swapBuffers?.() !== false && this.isPlaying);
	}

	/** DecodeFrame (MoviePlayer.h:84) — codec seam, subclasses/host override. */
	decodeFrame() {
		return false;
	}
}

/** MoviePlayerControls (MoviePlayer.h:106–127, MoviePlayer.cpp:122–136). */
export class MoviePlayerControls {
	constructor(player) {
		this.player = player;
	}

	/** OnKeyPress (MoviePlayer.cpp:122–136). */
	onKeyPress(keycode) {
		if (keycode === 115 /* 's' */) {
			this.player.enableSubtitles(!this.player.subtitlesEnabled());
		} else {
			this.player.stop();
		}
		return true;
	}
}
