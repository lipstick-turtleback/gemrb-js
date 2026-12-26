// VLCPlayer (plugins/VLCPlayer/VLCPlayer.cpp:18–162) — the libVLC-backed movie player, the
// BG2:EE `.wbm` path. The native library is the injected media-backend seam, so every test
// drives a fake backend object and no media file: the plugin's state machine, format
// negotiation, plane buffers, frame handoff, clock handoff, refusals and the movie-player
// dispatch added to core/MoviePlayer.js (`.wbm` → VLC, `.bik` → BIK, `.mve` → MVE).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	createMoviePlayer,
	MoviePlayerControls,
	moviePlayerTypeFor,
	movieRefExtension,
} from "../src/core/MoviePlayer.js";
import { BufferFormat } from "../src/core/Video/Video.js";
import {
	getVLCBackend,
	libvlcState,
	setVLCBackend,
	VLCPlayer,
} from "../src/plugins/VLCPlayer/VLCPlayer.js";

/** Collects engine log lines for one block; the writer is removed again (rule 21 — no
 * writer accumulation across tests). */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	const writer = {
		writeLogMessage(m) {
			lines.push(`${m.owner ?? ""} ${m.message ?? JSON.stringify(m)}`);
		},
		flush() {},
	};
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
}

/** A libVLC stand-in: records every call the plugin makes (the seam is libvlc's API) and
 * keeps the callbacks so a test can drive the format/lock handshake. */
function fakeBackend({ state = libvlcState.Opening, playResult = 0 } = {}) {
	const backend = {
		calls: [],
		callbacks: {},
		state,
		instances: 0,
		libvlc_new() {
			backend.instances++;
			return { instance: backend.instances };
		},
		libvlc_release(instance) {
			backend.calls.push(["libvlc_release", instance]);
		},
		libvlc_media_new_path(instance, path) {
			backend.calls.push(["libvlc_media_new_path", path]);
			return { path };
		},
		libvlc_media_release(media) {
			backend.calls.push(["libvlc_media_release", media]);
		},
		libvlc_media_player_new_from_media(media) {
			backend.calls.push(["libvlc_media_player_new_from_media", media]);
			return { media };
		},
		libvlc_video_set_callbacks(mp, lock, unlock, display, data) {
			backend.calls.push(["libvlc_video_set_callbacks", unlock, display]);
			backend.callbacks.lock = lock;
			backend.callbacks.data = data;
		},
		libvlc_video_set_format_callbacks(mp, setup, cleanup) {
			backend.calls.push(["libvlc_video_set_format_callbacks", cleanup]);
			backend.callbacks.setup = setup;
		},
		libvlc_media_player_play(mp) {
			backend.calls.push(["libvlc_media_player_play"]);
			return playResult;
		},
		libvlc_media_player_get_state(mp) {
			backend.calls.push(["libvlc_media_player_get_state"]);
			return backend.state;
		},
		libvlc_media_player_stop(mp) {
			backend.calls.push(["libvlc_media_player_stop"]);
		},
		libvlc_media_player_release(mp) {
			backend.calls.push(["libvlc_media_player_release"]);
		},
		/** Drive libvlc's format callback the way the library does (:37). */
		deliverFormat(format) {
			return backend.callbacks.setup(backend.callbacks.data, format);
		},
	};
	return backend;
}

/** A movie stream stand-in: the plugin only reads `originalfile` (:32). */
function movieStream(path = "/movies/intro.wbm") {
	return { originalfile: path };
}

/** A drawing-buffer stand-in for the video seam (MoviePlayer.cpp:79–80, VLCPlayer.cpp:70–73). */
function fakeBuffer() {
	const buffer = {
		copies: [],
		cleared: 0,
		clear() {
			buffer.cleared++;
		},
		size: () => ({ w: 640, h: 480 }),
		copyPixels(region, y, yPitch, u, uPitch, v, vPitch) {
			buffer.copies.push({ region, y, yPitch, u, uPitch, v, vPitch });
		},
	};
	return buffer;
}

/** Open+negotiate a YV12 movie on a fresh player. */
function openedPlayer({ path = "/movies/intro.wbm", backend = fakeBackend() } = {}) {
	const player = new VLCPlayer(backend);
	const opened = player.import(movieStream(path));
	backend.deliverFormat({ chroma: "YV12", width: 640, height: 480, pitches: [], lines: [] });
	return { player, backend, opened };
}

test("open/play/pause/stop: only libvlc_Playing keeps decoding (VLCPlayer.cpp:75)", () => {
	const { player, backend } = openedPlayer();
	// after Import libvlc is still Opening: the format arrived, so frames copy but the
	// player reports "not playing" and MoviePlayer::Play ends (MoviePlayer.cpp:80–82)
	assert.equal(player.mediaState(), libvlcState.Opening);
	const buf = fakeBuffer();

	backend.state = libvlcState.Playing;
	assert.equal(player.decodeFrame(buf), true, "Playing → keep decoding");
	assert.equal(player.formatWaitDone(), true);

	backend.state = libvlcState.Paused;
	assert.equal(player.decodeFrame(buf), false, "Paused → not playing");

	backend.state = libvlcState.Stopped;
	assert.equal(player.decodeFrame(buf), false, "Stopped → not playing");

	backend.state = libvlcState.Ended;
	assert.equal(player.decodeFrame(buf), false, "Ended → not playing");

	// the state query is libvlc's, once per decoded frame
	const stateCalls = backend.calls.filter(([n]) => n === "libvlc_media_player_get_state");
	assert.equal(stateCalls.length, 5, "one libvlc state query per frame + the opening probe");
});

test("Import wires libvlc by path exactly like upstream (VLCPlayer.cpp:25–50)", () => {
	const backend = fakeBackend();
	const player = new VLCPlayer(backend);
	const { lines, result } = captureLogs(() => player.import(movieStream("/movies/ch1.wbm")));

	assert.equal(result, true, ":39 returns whether playback started");
	assert.deepEqual(
		backend.calls.map(([name]) => name),
		[
			"libvlc_media_new_path", // :32
			"libvlc_media_player_new_from_media", // :33
			"libvlc_media_release", // :34 — the player retains the media
			"libvlc_video_set_callbacks", // :36
			"libvlc_video_set_format_callbacks", // :37
			"libvlc_media_player_play", // :39
		],
	);
	assert.equal(backend.calls[0][1], "/movies/ch1.wbm", "libVLC opens the stream's own path");
	const setCallbacks = backend.calls.find(([n]) => n === "libvlc_video_set_callbacks");
	assert.equal(setCallbacks[1], null, "unlock is nullptr (:36)");
	assert.equal(
		setCallbacks[2],
		null,
		"display is declared but never defined, passed nullptr (:36)",
	);
	assert.equal(backend.callbacks.data, player, "the player is libvlc's void* data (:36)");
	assert.equal(backend.calls.find(([n]) => n === "libvlc_video_set_format_callbacks")[1], null);

	// :42–45 blocks a thread; a single-threaded host cannot, so it reports the pending format
	assert.equal(player.movieFormat, BufferFormat.DISPLAY, ":28 reset to DISPLAY");
	assert.match(lines.join("\n"), /has not reported a video format yet/);
});

test("setup negotiates RV16/YV12/RV32, allocates planes, refuses the rest (VLCPlayer.cpp:103–145)", () => {
	const backend = fakeBackend();
	const player = new VLCPlayer(backend);
	player.import(movieStream());

	// RV16 — 16bit RGB, one plane
	const rv16 = { chroma: "RV16", width: 320, height: 200, pitches: [], lines: [] };
	assert.equal(backend.deliverFormat(rv16), 1, ":144 buffer count");
	assert.equal(player.movieFormat, BufferFormat.RGB555);
	assert.deepEqual(
		{ w: player.movieSize.w, h: player.movieSize.h },
		{ w: 320, h: 200 },
		":108–109",
	);
	assert.deepEqual(rv16.pitches, [640, 0, 0], ":114 w*2");
	assert.deepEqual(rv16.lines, [200, 0, 0], ":115");
	assert.equal(player.planes[0].length, 640 * 200, ":117 new char[pitches*lines]");
	assert.equal(player.planes[1], null);

	// YV12 — three planes, chroma forced back to libvlc as YV12
	const yv12 = { chroma: "I420", width: 640, height: 480, pitches: [], lines: [] };
	assert.equal(backend.deliverFormat(yv12), 1);
	assert.equal(player.movieFormat, BufferFormat.YV12, ":119");
	assert.equal(yv12.chroma, "YV12", ":120 we prefer this plane order");
	assert.deepEqual(yv12.pitches, [640, 320, 320], ":122–124");
	assert.deepEqual(yv12.lines, [480, 240, 240], ":125–127");
	assert.deepEqual(
		player.planes.map((p) => p.length),
		[640 * 480, 320 * 240, 320 * 240],
		":129–131",
	);

	// anything else defaults to 32bit (RGBA8888), announced as RV32
	const rv32 = { chroma: "RGBA", width: 100, height: 50, pitches: [], lines: [] };
	assert.equal(backend.deliverFormat(rv32), 1);
	assert.equal(player.movieFormat, BufferFormat.RGBA8888, ":133");
	assert.equal(rv32.chroma, "RV32", ":134");
	assert.deepEqual(rv32.pitches, [400, 0, 0], ":136 w*4");
	assert.equal(player.planes[0].length, 400 * 50, ":139");

	// VAOP is "ignored whatever it is" (:132): no plane, format untouched, still returns 1.
	// The port's bounded-memory and size guards (rule 12 + 21) are exercised in the same block.
	const { lines, result } = captureLogs(() => {
		const before = player.movieFormat;
		const vaopResult = backend.deliverFormat({
			chroma: "VAOP",
			width: 64,
			height: 64,
			pitches: [],
			lines: [],
		});
		return {
			before,
			vaopResult,
			after: player.movieFormat,
			plane0: player.planes[0].length,
			zero: backend.deliverFormat({
				chroma: "RV16",
				width: 0,
				height: 480,
				pitches: [],
				lines: [],
			}),
			huge: backend.deliverFormat({
				chroma: "RV16",
				width: 100000,
				height: 100000,
				pitches: [],
				lines: [],
			}),
		};
	});
	assert.equal(result.vaopResult, 1, ":144 returns 1 even when nothing is allocated");
	assert.equal(result.after, result.before, ":132 leaves the format alone");
	assert.equal(result.plane0, 400 * 50, ":132 allocates no new plane");
	assert.equal(result.zero, 0, "a zero width allocates nothing");
	assert.equal(result.huge, 0, "a plane above the 64 MiB ceiling is refused");

	const log = lines.join("\n");
	assert.match(log, /'VAOP' is ignored/);
	assert.match(log, /impossible movie size/);
	assert.match(log, /refusing a RV16 plane of \d+ bytes/);
});

test("the timing handoff uses the injected clock (MoviePlayer.cpp:102–126)", () => {
	let clock = 0;
	const sleeps = [];
	const player = new VLCPlayer(fakeBackend(), {
		getMicroseconds: () => clock,
		sleep: (us) => sleeps.push(us),
	});

	clock = 1000;
	player.timerStart();
	assert.equal(player.lastTime, 1000, "timer_start reads the injected clock");

	// 100us elapsed against a 30us frame → 3 frames are skipped and the remainder sleeps
	clock = 1100;
	player.timerWait(30);
	assert.equal(player.video_frameskip, 3, "timer_wait frameskip accounting");
	assert.deepEqual(sleeps, [20], "frameWait - (time - lastTime)");
	assert.equal(player.lastTime, 1100, "the timer restarts on the same clock");

	// a zero frame wait upstream spins forever (time -= 0); the port refuses it with a log
	const { lines } = captureLogs(() => player.timerWait(0));
	assert.equal(player.video_frameskip, 3, "no further skips");
	assert.match(lines.join("\n"), /non-positive frame wait, refusing to spin/);
});

test("no media backend: every entry point refuses with a log and a defined return", () => {
	const { lines, result } = captureLogs(() => {
		const player = new VLCPlayer(null);
		return {
			player,
			imported: player.import(movieStream()),
			decoded: player.decodeFrame(fakeBuffer()),
			state: player.mediaState(),
			constructed: {
				libvlc: player.libvlc,
				mediaPlayer: player.mediaPlayer,
			},
			stopped: player.stop(),
		};
	});

	assert.equal(result.constructed.libvlc, null, "no libvlc instance without a backend");
	assert.equal(result.constructed.mediaPlayer, null);
	assert.equal(result.imported, false, "Import: a defined refusal (:39–47)");
	assert.equal(result.decoded, false, "DecodeFrame: a defined refusal (:75)");
	assert.equal(result.state, libvlcState.NothingSpecial, "mediaState has no player to ask");
	assert.equal(result.stopped, undefined, "Stop returns nothing but must not throw");
	assert.equal(result.player.subtitlesEnabled(), false);

	const log = lines.join("\n");
	assert.match(log, /no libVLC media backend supplied/, "constructor logs the missing seam");
	assert.match(log, /Import\('\/movies\/intro\.wbm'\): no libVLC media backend supplied/);
	assert.match(log, /DecodeFrame: no media player or no plane buffer/);
	assert.match(log, /mediaState: no media player/);
	assert.match(log, /Stop: no media player to stop/);
});

test("movie-player dispatch: .wbm → VLC, .bik → BIK, .mve → MVE (MoviePlayer.js, AGENTS 15)", () => {
	assert.equal(movieRefExtension("intro.wbm"), "wbm");
	assert.equal(movieRefExtension("INTRO.MVE"), "mve");
	assert.equal(movieRefExtension("credits"), "", "a bare ResRef names no extension");

	assert.equal(moviePlayerTypeFor("intro.wbm").className, "VLCPlayer", "VLCPlayer.cpp:160");
	assert.equal(moviePlayerTypeFor("intro.mov").className, "VLCPlayer", "VLCPlayer.cpp:159");
	assert.equal(moviePlayerTypeFor("intro.bik").className, "BIKPlayer", "port addition: BIKPlayer");
	assert.equal(moviePlayerTypeFor("intro.mve").className, "MVEPlayer", "MVEPlayer.cpp");

	const { lines } = captureLogs(() => {
		assert.equal(moviePlayerTypeFor("intro.xyz"), null, "no plugin claims .xyz");
		assert.equal(moviePlayerTypeFor("credits"), null, "no extension to dispatch on");
	});
	assert.match(lines.join("\n"), /no movie plugin is declared for '.xyz'/);
	assert.match(lines.join("\n"), /no file extension/);
});

test("createMoviePlayer builds the registered player, refuses the unported ones", () => {
	const backend = fakeBackend();
	const previous = getVLCBackend();
	setVLCBackend(backend);
	try {
		const player = createMoviePlayer("intro.wbm", movieStream("/movies/intro.wbm"));
		assert.ok(player instanceof VLCPlayer, ".wbm resolves to the registered VLCPlayer");
		assert.equal(player.libvlc !== null, true, "the installed backend reached the constructor");
		assert.equal(player.mediaPlayer !== null, true, "Import ran inside the factory");

		const { lines, result } = captureLogs(() => createMoviePlayer("intro.bik", movieStream()));
		assert.equal(result, null, "BIKPlayer is not registered yet → no player");
		assert.match(lines.join("\n"), /the BIKPlayer plugin is not registered/);
	} finally {
		setVLCBackend(previous);
	}
	assert.equal(getVLCBackend(), previous, "the seam is restored");
});

test("subtitle enable/disable passes through to the base player (MoviePlayer.cpp:13–26,122–136)", () => {
	const { player, backend } = openedPlayer();
	const rendered = [];
	const strip = fakeBuffer();
	player.services.video = {
		drawingBuffer: fakeBuffer(),
		subtitleBuffer: strip,
		swapBuffers: () => -1, // one frame per play (GEM_ERROR)
	};
	player.setSubtitles({
		renderInBuffer: (buffer, frame) => rendered.push([buffer, frame]),
	}); // MoviePlayer.cpp:21–24
	assert.equal(player.subtitlesEnabled(), false, "off until enabled (:31–34)");

	player.enableSubtitles(true); // :26–29
	assert.equal(player.subtitlesEnabled(), true);

	const controls = new MoviePlayerControls(player);
	controls.onKeyPress({ keycode: 115 }); // 's' toggles (:128–134)
	assert.equal(player.subtitlesEnabled(), false, "the second press disables");
	controls.onKeyPress({ keycode: 115 });
	assert.equal(player.subtitlesEnabled(), true);

	// enabled: one render per played frame, into the pushed subtitle strip (:87–89)
	backend.state = libvlcState.Playing;
	player.framePos = 7;
	player.play({});
	assert.deepEqual(rendered, [[strip, 7]], "RenderInBuffer(subBuf, framePos)");

	// disabled: the strip is not touched
	rendered.length = 0;
	player.framePos = 8;
	player.enableSubtitles(false);
	player.play({});
	assert.deepEqual(rendered, [], "disabled subtitles never render");

	// no strip pushed by the host → one logged refusal per play (rule 12)
	const { player: bare, backend: bareBackend } = openedPlayer();
	bare.setSubtitles({ renderInBuffer: () => {} });
	bare.enableSubtitles(true);
	bare.services.video = { drawingBuffer: fakeBuffer(), swapBuffers: () => -1 };
	bareBackend.state = libvlcState.Playing;
	const { lines } = captureLogs(() => bare.play({}));
	assert.match(lines.join("\n"), /pushed no subtitle buffer/);
});

test("the frame handoff copies the YV12 planes into the pushed buffer (VLCPlayer.cpp:52–76)", () => {
	const { player, backend } = openedPlayer();
	backend.state = libvlcState.Playing;
	const buf = fakeBuffer();
	const frames = [];

	player.services.video = {
		drawingBuffer: buf,
		swapBuffers: () => {
			frames.push(buf.copies.length);
			return frames.length < 2 ? 0 : -1; // two pushes, then the driver ends the loop
		},
	};

	player.play({});
	assert.equal(frames.length, 2, "two frames handed to the video seam before it stopped pushing");
	assert.equal(buf.copies.length, 2, "one copy per decoded frame");

	const copy = buf.copies[0];
	assert.deepEqual(
		{ x: copy.region.x, y: copy.region.y, w: copy.region.w, h: copy.region.h },
		{ x: 0, y: 0, w: 640, h: 480 },
		":70 Region(0, 0, movieSize.w, movieSize.h)",
	);
	assert.equal(copy.y, player.planes[0], ":71 Y plane");
	assert.equal(copy.yPitch, 640, ":61 Y pitch = width");
	assert.equal(copy.u, player.planes[1], ":72 U plane");
	assert.equal(copy.uPitch, 320, ":62 U pitch = width/2");
	assert.equal(copy.v, player.planes[2], ":73 V plane");
	assert.equal(copy.vPitch, 320, ":63 V pitch = width/2");
});

test("Stop/DestroyPlayer/dispose release the libvlc handles once (VLCPlayer.cpp:78–88,147–151)", () => {
	const backend = fakeBackend();
	const player = new VLCPlayer(backend);
	player.import(movieStream());
	backend.deliverFormat({ chroma: "RV16", width: 64, height: 64, pitches: [], lines: [] });

	player.stop(); // :147–151
	assert.equal(
		backend.calls.filter(([n]) => n === "libvlc_media_player_stop").length,
		1,
		"Stop → libvlc_media_player_stop (:150)",
	);
	assert.equal(player.isPlayingNow(), false, "the base Stop ran first (:149)");

	player.dispose(); // :18–23
	assert.equal(
		backend.calls.filter(([n]) => n === "libvlc_media_player_release").length,
		1,
		"one release, not upstream's double release (:21 vs :82)",
	);
	assert.equal(
		backend.calls.filter(([n]) => n === "libvlc_release").length,
		1,
		"libvlc_release of the instance (:22)",
	);
	assert.equal(player.mediaPlayer, null);
	assert.deepEqual(player.planes, [null, null, null], "planes freed (:85–87)");

	// idempotent: a second dispose is a no-op, and Stop after dispose only logs
	const { lines } = captureLogs(() => {
		player.dispose();
		player.stop();
	});
	assert.equal(backend.calls.filter(([n]) => n === "libvlc_release").length, 1);
	assert.match(lines.join("\n"), /Stop: no media player to stop/);
});
