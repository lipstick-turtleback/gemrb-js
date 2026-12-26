// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/VLCPlayer/VLCPlayer.cpp plugins/VLCPlayer/VLCPlayer.h
// Purpose: VLCPlayer implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 8, wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB plugins/VLCPlayer/VLCPlayer.cpp + VLCPlayer.h (wave-13 row
// S1-08). VLCPlayer is the default movie path for BG2:EE: EE ships its cutscene movies as
// `.wbm` (WebM), which only libVLC decodes, and the plugin declares `mov` + `wbm`
// (VLCPlayer.cpp:153–161).
//
// libVLC is a native library, so it is a platform seam, modelled like FreeType in
// plugins/TTFImporter/TTFFontManager.js: the host supplies one backend object that plays
// libvlc, and everything above it — the format negotiation, the plane buffers, the
// per-format pitches, the state machine and the frame handoff — is ported logic here.
// The backend's member names are libvlc's own C names (`libvlc_media_new_path`,
// `libvlc_video_set_callbacks`, `libvlc_media_player_get_state`, …) so a host adapter is a
// transcription of the library, per the SDL-proxy rule (AGENTS.md 23): emulate the library's
// names and semantics, never a friendlier subset.
//
// Where the port cannot be 1:1, the deviation is stated at the site and summarised here:
// - `char* planes[3]` and `new char[n]` (VLCPlayer.h:34, :117) are `Uint8Array` planes;
//   libVLC writes into them through `lock` (VLCPlayer.cpp:92–101).
// - The static libvlc callbacks (VLCPlayer.h:40–44) are instance methods: the backend still
//   receives the player as libvlc's `void* data` / `void** opaque` (:36–37), and each
//   callback recovers the player from it exactly like upstream's static_cast.
// - `std::condition_variable formatWaitVar` (VLCPlayer.h:49) cannot park a host thread, so
//   Import() evaluates the wait's predicate (`movieFormat != DISPLAY`, :44) and reports that
//   the format is still pending instead of blocking; decoding is refused loudly until the
//   backend has driven `setup`.
// - `~VLCPlayer` releases the media player twice (DestroyPlayer :78–88, then :21) and
//   deletes the planes twice (:85–87); the port nulls the handle and the planes so a later
//   Stop/DestroyPlayer cannot touch freed ones.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { TypeID } from "@gemrb-js/formats/core/TypeID.js";
import { MoviePlayer, registerMoviePlayerResource } from "../../core/MoviePlayer.js";
import { BufferFormat } from "../../core/Video/Video.js";

/**
 * libvlc_state_t — the states `libvlc_media_player_get_state` reports, which is what
 * DecodeFrame's "still playing?" test reads (VLCPlayer.cpp:75 compares against
 * `libvlc_Playing`). These are libVLC's own enum values, not GemRB's; the enum lives here
 * because the seam is libvlc's API. A backend may report a different numbering
 * (`backend.libvlc_Playing`) and the comparison follows it.
 */
export const libvlcState = Object.freeze({
	NothingSpecial: 0,
	Opening: 1,
	Buffering: 2,
	Playing: 3,
	Paused: 4,
	Stopped: 5,
	Ended: 6,
	Error: 7,
});

/**
 * Port addition (rule 21 — bounded memory): the largest single plane buffer `setup` will
 * allocate. Upstream allocates `pitches * lines` bytes unchecked (VLCPlayer.cpp:117,
 * :129–131); a broken or hostile backend could ask for gigabytes, so the port refuses a
 * plane above this ceiling and logs. 64 MiB holds a 4K RV32 frame
 * (3840 * 4 * 2160 = 33.2 MiB) with room to spare, so no real movie is affected.
 */
const MAX_PLANE_BYTES = 64 * 1024 * 1024;

/**
 * The host's libVLC stand-in ("the media backend"). Every member mirrors one libvlc call
 * the plugin makes; the comment on each member names the oracle block it serves.
 *
 * @typedef {object} VLCMediaBackend
 * @property {() => any} libvlc_new `libvlc_new(0, nullptr)` (:15) — the libvlc instance
 * @property {(instance: any) => void} libvlc_release `libvlc_release` (:22)
 * @property {(instance: any, path: string) => any} libvlc_media_new_path (:32)
 * @property {(media: any) => void} libvlc_media_release (:34)
 * @property {(media: any) => any} libvlc_media_player_new_from_media (:33)
 * @property {(mp: any, lock: Function, unlock: null, display: null, data: any) => void} libvlc_video_set_callbacks (:36)
 * @property {(mp: any, setup: Function, cleanup: null) => void} libvlc_video_set_format_callbacks (:37)
 * @property {(mp: any) => number} libvlc_media_player_play 0 on success (:39)
 * @property {(mp: any) => number} libvlc_media_player_get_state a libvlc_state_t (:75)
 * @property {(mp: any) => void} libvlc_media_player_stop (:81, :150)
 * @property {(mp: any) => void} libvlc_media_player_release (:82)
 * @property {number} [libvlc_Playing] libvlc's Playing enum value when it differs from
 *   {@link libvlcState}.Playing (:75)
 */

/** The host's libVLC backend, installed once when the plugin is registered (like
 * `setVideoDriver`, Video.js: the host owns every platform capability and the engine reads
 * it, AGENTS.md rule 14). `null` keeps every refusal loud rather than degrading silently. */
let defaultBackend = null;

/**
 * Install the host's libVLC backend — the seam this plugin's registered players are built
 * with. Passing nothing leaves the plugin refusing every movie with a logged ERROR.
 * @param {VLCMediaBackend|null} backend
 */
export function setVLCBackend(backend) {
	defaultBackend = backend ?? null;
}

/** The installed backend (null when the host supplied none). */
export function getVLCBackend() {
	return defaultBackend;
}

/**
 * VLCPlayer (VLCPlayer.h:29–57) — the MoviePlayer for anything libVLC can decode.
 * The media itself is the injected backend; all state above it is upstream's.
 */
export class VLCPlayer extends MoviePlayer {
	/** `PLUGIN_RESOURCE(VLCPlayer, …)` registers `VLCPlayer::ID` (VLCPlayer.h:52,
	 * plugindef.h:192–196), so the plugin needs its own TypeID. */
	static ID = new TypeID("VLCPlayer");

	/**
	 * VLCPlayer (VLCPlayer.cpp:18–21) — `libvlc = libvlc_new(0, nullptr)`.
	 * A missing backend is a refusal with a log line, never a silent no-op: a native
	 * library with no adapter is an SDL driver without the capability (AGENTS.md 23, rule 12).
	 * @param {VLCMediaBackend|null} [backend] the host's libvlc stand-in
	 * @param {object} [services] MoviePlayer's services bag (getMicroseconds, sleep,
	 *   swapBuffers, video, windowManager)
	 */
	constructor(backend = null, services = {}) {
		super(services);
		this.backend = backend ?? null;
		// enum { Y, U, V } (VLCPlayer.h:31–33) — plane indices into pitches[] and planes[]
		this.Y = 0;
		this.U = 1;
		this.V = 2;
		this.planes = [null, null, null]; // VLCPlayer.h:34 — char* planes[3] {}
		this.libvlc = null; // VLCPlayer.h:36
		this.mediaPlayer = null; // VLCPlayer.h:37
		// libvlc_Playing, the state DecodeFrame compares against (:75); a backend whose enum
		// numbering differs reports its own value.
		this.libvlcPlaying = backend?.libvlc_Playing ?? libvlcState.Playing;
		// `std::condition_variable formatWaitVar` (VLCPlayer.h:49) has no counterpart here: a
		// single-threaded host cannot park a thread, so Import() evaluates the wait's predicate
		// (`movieFormat != Video::BufferFormat::DISPLAY`, :44) through `formatWaitDone()`.

		if (!this.backend) {
			Log(
				LogLevel.ERROR,
				"VLCPlayer",
				"no libVLC media backend supplied: this host cannot decode movies (the media backend is the platform seam)",
			);
			return;
		}
		this.libvlc = this.backend.libvlc_new(0, null); // :15
		if (!this.libvlc) {
			Log(
				LogLevel.ERROR,
				"VLCPlayer",
				"libvlc_new failed: no libVLC instance, movie playback is unavailable",
			);
		}
	}

	/**
	 * The predicate of the format wait (VLCPlayer.cpp:44, `movieFormat != DISPLAY`): true
	 * once the backend has driven `setup`.
	 * @returns {boolean}
	 */
	formatWaitDone() {
		return this.movieFormat !== BufferFormat.DISPLAY;
	}

	/**
	 * Import (VLCPlayer.cpp:25–50) — drop any previous player, reset the format to the
	 * pending DISPLAY (:27–28), then let libVLC open the movie *by path* (nothing is read
	 * from the stream itself, :31–32), wire our lock/setup callbacks (:36–37) and start
	 * playback (:39). Returns whether playback started, like upstream (:39–47).
	 * @param {{originalfile?: string}|null} stream the movie resource's stream
	 * @returns {boolean}
	 */
	import(stream) {
		this.destroyPlayer(); // :27
		this.movieFormat = BufferFormat.DISPLAY; // :28

		if (!stream) {
			// PORT ADDITION (rule 12): upstream returns false with no line (:48–49).
			Log(LogLevel.ERROR, "VLCPlayer", "Import called without a movie stream");
			return false;
		}
		const path = String(stream.originalfile ?? "");
		if (!path) {
			// PORT ADDITION (rule 12): libVLC opens the file by this path (:32); an empty one
			// would fail inside the library with nothing from the engine side.
			Log(
				LogLevel.ERROR,
				"VLCPlayer",
				"Import: the movie stream has no originalfile path to hand libVLC",
			);
			return false;
		}
		if (!this.backend) {
			Log(LogLevel.ERROR, "VLCPlayer", `Import('${path}'): no libVLC media backend supplied`);
			return false;
		}
		if (!this.libvlc) {
			Log(LogLevel.ERROR, "VLCPlayer", `Import('${path}'): no libVLC instance`);
			return false;
		}

		// we don't actually need anything from the stream: libVLC opens and uses the file itself (:31)
		const media = this.backend.libvlc_media_new_path(this.libvlc, path); // :32
		if (!media) {
			Log(LogLevel.ERROR, "VLCPlayer", `Import('${path}'): libvlc_media_new_path failed`);
			return false;
		}
		this.mediaPlayer = this.backend.libvlc_media_player_new_from_media(media); // :33
		this.backend.libvlc_media_release(media); // player retains the media (:34)
		if (!this.mediaPlayer) {
			Log(
				LogLevel.ERROR,
				"VLCPlayer",
				`Import('${path}'): libvlc_media_player_new_from_media failed`,
			);
			return false;
		}

		// `display` is declared in the header (VLCPlayer.h:40) but never defined in the plugin,
		// and upstream passes nullptr for it (:36) — the port passes null too.
		this.backend.libvlc_video_set_callbacks(
			this.mediaPlayer,
			(data, planes) => this.lock(data, planes),
			null,
			null,
			this,
		); // :36
		this.backend.libvlc_video_set_format_callbacks(
			this.mediaPlayer,
			(data, format) => this.setup(data, format),
			null,
		); // :37

		const success = this.backend.libvlc_media_player_play(this.mediaPlayer) === 0; // :39
		if (!success) {
			// PORT ADDITION (rule 12): upstream returns false with no line (:47).
			Log(LogLevel.ERROR, "VLCPlayer", `Import('${path}'): libvlc_media_player_play failed`);
			return false;
		}
		if (!this.formatWaitDone()) {
			// `formatWaitVar.wait(lock, predicate)` (:42–45) blocks a thread upstream. The port
			// cannot, so it says the format is still pending rather than hanging; DecodeFrame
			// keeps refusing until `setup` has run, which is what the wait guaranteed.
			Log(
				LogLevel.WARNING,
				"VLCPlayer",
				`Import('${path}'): libVLC has not reported a video format yet (movieFormat still DISPLAY); decoding stays refused until setup() runs`,
			);
		}
		return success;
	}

	/**
	 * DecodeFrame (VLCPlayer.cpp:52–76) — libVLC has filled the planes; copy them into the
	 * pushed drawing buffer at this format's pitch and report whether the movie is still
	 * playing (:75 is what ends MoviePlayer::Play's loop, MoviePlayer.cpp:80–91).
	 * @param {import("../../core/Video/Video.js").VideoBuffer|null} buf the pushed buffer
	 *   (MoviePlayer.cpp:79–80); defaults to the video seam's current drawing buffer
	 * @returns {boolean} true while libVLC is in `libvlc_Playing`
	 */
	decodeFrame(buf = this.services.video?.drawingBuffer ?? null) {
		const pitches = [0, 0, 0]; // :54

		switch (this.movieFormat) {
			case BufferFormat.RGB555:
				pitches[0] = this.movieSize.w * 2; // :58
				break;
			case BufferFormat.YV12:
				pitches[this.Y] = this.movieSize.w; // :61
				pitches[this.U] = (this.movieSize.w / 2) | 0; // :62 (C int division)
				pitches[this.V] = (this.movieSize.w / 2) | 0; // :63
				break;
			default: // 32 bit
				pitches[0] = this.movieSize.w * 4; // :66
				break;
		}

		if (!this.mediaPlayer || !this.planes[this.Y]) {
			// PORT ADDITION (rule 12): upstream would dereference a null handle / plane.
			Log(
				LogLevel.ERROR,
				"VLCPlayer",
				"DecodeFrame: no media player or no plane buffer — did Import() run and did the backend deliver setup()?",
			);
			return false;
		}
		if (typeof buf?.copyPixels !== "function") {
			// PORT ADDITION (rule 12): the drawing buffer is the host's video seam.
			Log(
				LogLevel.ERROR,
				"VLCPlayer",
				"DecodeFrame: no drawing buffer with copyPixels — the video seam pushed none",
			);
			return false;
		}

		buf.copyPixels(
			new Region(0, 0, this.movieSize.w, this.movieSize.h), // :70
			this.planes[this.Y],
			pitches[this.Y], // Y or RGB (:71)
			this.planes[this.U],
			pitches[this.U], // U (:72)
			this.planes[this.V],
			pitches[this.V], // V (:73)
		);

		return this.mediaState() === this.libvlcPlaying; // :75
	}

	/**
	 * libvlc_media_player_get_state (:75) — the libvlc_state_t the player reads
	 * (NothingSpecial/Opening/Buffering/Playing/Paused/Stopped/Ended/Error). VLCPlayer never
	 * calls libvlc's pause/seek API, so only this observation of libVLC's state machine is
	 * ported; nothing is invented on top of it.
	 * @returns {number} a {@link libvlcState} value; NothingSpecial when there is no player
	 */
	mediaState() {
		if (!this.backend || !this.mediaPlayer) {
			// PORT ADDITION (rule 12): upstream has no such call site; a state query without a
			// player is a bug in the caller, so it is reported rather than answered silently.
			Log(LogLevel.ERROR, "VLCPlayer", "mediaState: no media player — the movie was never opened");
			return libvlcState.NothingSpecial;
		}
		return this.backend.libvlc_media_player_get_state(this.mediaPlayer); // :75
	}

	/**
	 * DestroyPlayer (VLCPlayer.cpp:78–88) — stop and release the media player, free the
	 * planes. Idempotent here: the handle and the plane slots are nulled, because upstream
	 * leaves the freed pointers in place and its destructor releases/deletes them again
	 * (:21, :86 — a double release / double delete the port does not reproduce).
	 */
	destroyPlayer() {
		if (this.mediaPlayer) {
			this.backend?.libvlc_media_player_stop(this.mediaPlayer); // :81
			this.backend?.libvlc_media_player_release(this.mediaPlayer); // :82
			this.mediaPlayer = null;
		}

		for (let i = 0; i < this.planes.length; i++) {
			this.planes[i] = null; // :85–87 delete[] — GC'd, so the slot is cleared instead
		}
	}

	/** ~VLCPlayer (VLCPlayer.cpp:18–23) — DestroyPlayer, then `libvlc_release(libvlc)`.
	 * Upstream's extra `libvlc_media_player_release(mediaPlayer)` (:21) releases a handle
	 * DestroyPlayer already released; the port drops that second release (see above). */
	dispose() {
		this.destroyPlayer(); // :20
		if (this.libvlc) {
			this.backend?.libvlc_release(this.libvlc); // :22
			this.libvlc = null;
		}
	}

	// ── static libvlc callbacks (VLCPlayer.cpp:90–145) ──────────────────────────────────────

	/**
	 * lock (VLCPlayer.cpp:92–101) — `libvlc_video_lock_cb`: hand libVLC the single plane set
	 * allocated by `setup`. Upstream recovers the player from libvlc's `data` pointer
	 * (:94 `static_cast`); the port accepts the same `data` (the player given at :36) and
	 * falls back to the receiver. Returns null because one buffer set is shared (:100).
	 * @param {any} data the player (libvlc's `void* data`)
	 * @param {Array<any>} planes libvlc's `void** planes` out-array of three entries
	 * @returns {null}
	 */
	lock(data, planes) {
		const player = data instanceof VLCPlayer ? data : this;
		if (!Array.isArray(planes)) {
			// PORT ADDITION (rule 12): upstream writes through the pointer libvlc supplies.
			Log(LogLevel.ERROR, "VLCPlayer", "lock: libvlc passed no plane array");
			return null;
		}
		planes[0] = player.planes[0]; // :96
		planes[1] = player.planes[1]; // :97
		planes[2] = player.planes[2]; // :98
		return null; // we are using a single buffer so return nullptr (:100)
	}

	/**
	 * setup (VLCPlayer.cpp:103–145) — `libvlc_video_format_cb`: pick a pixel format the video
	 * seam can copy, remember the movie size and allocate the plane buffers. libvlc's
	 * out-parameters (`char* chroma`, `unsigned* width/height/pitches/lines`) arrive as one
	 * `format` object; writing `format.chroma` is upstream's `memcpy` back into libvlc's
	 * buffer (:120, :134). Returns the number of buffers allocated (:144).
	 * @param {any} data the player (libvlc's `void** opaque`)
	 * @param {{chroma: string, width: number, height: number, pitches: number[], lines: number[]}} format
	 * @returns {number} 1, or 0 when the port refuses an impossible/huge plane
	 */
	setup(data, format) {
		const player = data instanceof VLCPlayer ? data : this;
		if (!format || !Array.isArray(format.pitches) || !Array.isArray(format.lines)) {
			// PORT ADDITION (rule 12): upstream writes through libvlc's pointers.
			Log(LogLevel.ERROR, "VLCPlayer", "setup: libvlc passed no format out-parameters");
			return 0;
		}
		// libvlc's out-parameters are fixed C arrays (`unsigned pitches[3]`, `unsigned lines[3]`,
		// VLCPlayer.h:44); a caller that hands over shorter arrays still gets the three slots
		// upstream writes into, so the YV12 branches below cannot land on `undefined`.
		for (let i = format.pitches.length; i < 3; i++) format.pitches[i] = 0;
		for (let i = format.lines.length; i < 3; i++) format.lines[i] = 0;
		const w = Math.trunc(Number(format.width) || 0);
		const h = Math.trunc(Number(format.height) || 0);
		if (w <= 0 || h <= 0) {
			// PORT ADDITION (rule 12 + 21): a zero/negative size would allocate nothing useful
			// and divide by 2 into a zero pitch for YV12.
			Log(
				LogLevel.ERROR,
				"VLCPlayer",
				`setup: refusing an impossible movie size ${w}x${h} (chroma '${format.chroma}')`,
			);
			return 0;
		}
		player.movieSize.w = w; // :108
		player.movieSize.h = h; // :109

		const chroma = String(format.chroma ?? "");
		if (chroma === "RV16") {
			// 16bit RGB (:111)
			player.movieFormat = BufferFormat.RGB555;
			format.pitches[0] = w * 2; // :114
			format.lines[0] = h; // :115
			if (!player.allocPlane(0, format.pitches[0] * format.lines[0], chroma)) return 0; // :117
		} else if (chroma === "YV12" || chroma === "I420") {
			player.movieFormat = BufferFormat.YV12; // :119
			format.chroma = "YV12"; // we prefer this plane order (:120)

			format.pitches[player.Y] = w; // :122
			format.pitches[player.U] = (w / 2) | 0; // :123
			format.pitches[player.V] = (w / 2) | 0; // :124
			format.lines[player.Y] = h; // :125
			format.lines[player.U] = (h / 2) | 0; // :126
			format.lines[player.V] = (h / 2) | 0; // :127

			if (!player.allocPlane(player.Y, format.pitches[player.Y] * format.lines[player.Y], chroma)) {
				return 0;
			} // :129
			if (!player.allocPlane(player.U, format.pitches[player.U] * format.lines[player.U], chroma)) {
				return 0;
			} // :130
			if (!player.allocPlane(player.V, format.pitches[player.V] * format.lines[player.V], chroma)) {
				return 0;
			} // :131
		} else if (chroma !== "VAOP") {
			// default to 32bit, but ignore whatever "VAOP" is (:132)
			player.movieFormat = BufferFormat.RGBA8888;
			format.chroma = "RV32"; // :134

			format.pitches[0] = w * 4; // :136
			format.lines[0] = h; // :137
			if (!player.allocPlane(0, format.pitches[0] * format.lines[0], chroma)) return 0; // :139
		} else {
			// VAOP: upstream changes nothing and allocates no plane (:132), leaving movieFormat
			// at DISPLAY; decoding then has nothing to copy, which is reported here.
			Log(
				LogLevel.WARNING,
				"VLCPlayer",
				"setup: chroma 'VAOP' is ignored (VLCPlayer.cpp:132): no planes allocated, decoding stays refused",
			);
		}

		// player->formatWaitVar.notify_one() (:142) has no receiver here; `formatWaitDone()` is
		// the predicate the blocked Import() would have been waiting on.

		return 1; // indicates the number of buffers allocated (:144, also for the VAOP no-op)
	}

	/**
	 * `new char[pitches * lines]` (:117, :129–131) with the port's bounded-memory guard
	 * (rule 21 — see MAX_PLANE_BYTES).
	 * @param {number} index plane slot
	 * @param {number} bytes
	 * @param {string} chroma for the log line
	 * @returns {boolean} whether the plane was allocated
	 */
	allocPlane(index, bytes, chroma) {
		if (!Number.isFinite(bytes) || bytes <= 0 || bytes > MAX_PLANE_BYTES) {
			Log(
				LogLevel.ERROR,
				"VLCPlayer",
				`setup: refusing a ${chroma} plane of ${bytes} bytes for ${this.movieSize.w}x${this.movieSize.h} (limit ${MAX_PLANE_BYTES})`,
			);
			return false;
		}
		this.planes[index] = new Uint8Array(bytes); // new char[pitches * lines]
		return true;
	}

	/**
	 * Stop (VLCPlayer.cpp:147–151) — the base stops the loop (:149), then libVLC stops
	 * decoding (:150).
	 */
	stop() {
		super.stop(); // :149
		if (!this.backend || !this.mediaPlayer) {
			// PORT ADDITION (rule 12): upstream hands libvlc a null media player.
			Log(
				LogLevel.WARNING,
				"VLCPlayer",
				"Stop: no media player to stop (the movie was never opened or is already destroyed)",
			);
			return;
		}
		this.backend.libvlc_media_player_stop(this.mediaPlayer); // :150
	}
}

// ── plugin registration (VLCPlayer.cpp:153–161) ─────────────────────────────────────────────
// Upstream's GEMRB_PLUGIN block declares the plugin and its resource types; a module has no
// loader to call, so importing this file registers them, exactly like the two PLUGIN_RESOURCE
// lines below. `create` is the port's extra argument: the host's media backend reaches the
// constructor here (see setVLCBackend), and `CreateResource<VLCPlayer>::func`
// (plugindef.h:108–118) is the "construct, then keep it only if it opened" shape.
const createVLCPlayer = (stream) => {
	const player = new VLCPlayer(defaultBackend);
	return player.import(stream) ? player : null;
};

// PLUGIN_RESOURCE(VLCPlayer, "mov") — "at least some mac ports used Quicktime MOV format" (:159)
registerMoviePlayerResource(VLCPlayer, "mov", { create: createVLCPlayer });

// PLUGIN_RESOURCE(VLCPlayer, "wbm") — EE movies, the default path for BG2:EE (:160)
registerMoviePlayerResource(VLCPlayer, "wbm", { create: createVLCPlayer });
