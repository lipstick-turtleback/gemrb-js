// Interface::PlayMovie (Interface.cpp:2107–2248): star refusal, mvesnd override,
// missing-player failure, subtitle switches, modal playback with the cutscene
// restored, and the played-movie config flag. IESubtitles (:2151–2192) frame law.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	getDictionary,
	getMoviePlayer,
	isPlayingMovie,
	loadFonts,
	playMovie,
	resetDictionaries,
	setFontConfigResRefs,
} from "../src/core/Interface.js";
import { Table } from "../src/core/Table.js";

// a registered MovieFont — PlayMovie needs GetFont(MovieFontResRef) non-null (:2195–2196)
await loadFonts({
	loadTable: () => new Table("2DA V1.0\n0\nRESREF FONT_NAME\nKEY MOVIEFONT BAMFONT"),
	resolveFont: () => ({ print: () => {} }),
});
setFontConfigResRefs({ movieFont: "MOVIEFONT" });

function baseSeams(opts = {}) {
	const played = [];
	const wm = {
		windows: [],
		makeWindow: (screen) => ({
			screen,
			flags: 0,
			closed: false,
			setFlags(f, _m) {
				this.flags = f;
			},
			close() {
				this.closed = true;
			},
		}),
		presentModalWindow: (win) => wm.windows.push(win),
		setCursorFeedback: () => 0,
		drawWindows: () => {},
	};
	const player = opts.player ?? {
		enabled: null,
		subs: null,
		played: null,
		enableSubtitles(v) {
			this.enabled = v;
		},
		setSubtitles(s) {
			this.subs = s;
		},
		play(win) {
			this.played = win;
		},
	};
	return {
		played,
		wm,
		player,
		seams: {
			config: { Width: 640, Height: 480 },
			gamedata: { loadTable: (ref) => opts.tables?.[ref] ?? null },
			music: { hardEnd: () => played.push("music-hard"), start: () => played.push("music-start") },
			ambientManager: {
				deactivate: () => played.push("ambient-off"),
				activate: () => played.push("ambient-on"),
			},
			makeMoviePlayer: (ref) => {
				played.push(`open:${ref}`);
				return opts.player === null ? null : player;
			},
			gameControl: opts.gameControl ?? { getScreenFlags: () => opts.screenFlags ?? 0 },
			windowManager: wm,
		},
	};
}

test("star movie reference is refused (:2109)", () => {
	assert.equal(playMovie("*", {}), -1);
});

test("mvesnd overrides the movie and its sound (:2114–2127, 2209–2211)", () => {
	resetDictionaries();
	const mvesnd = new Table("2DA V1.0\n0\noverride sound_override\nSLEEP AlternateMve SleepSound");
	const { seams, played } = baseSeams({ tables: { mvesnd } });
	assert.equal(playMovie("SLEEP", seams), 0);
	assert.deepEqual(played.slice(0, 3), ["music-hard", "ambient-off", "open:AlternateMve"]); // :2129–2140 shutdown before open
	assert.deepEqual(played.slice(3), ["music-start", "ambient-on"]); // :2239–2242 restart
	assert.equal(getDictionary().get("SLEEP"), 1); // :2245 — the movie is marked played
});

test("a missing movie player fails with -1 (:2140–2143)", () => {
	resetDictionaries();
	const { seams } = baseSeams({ player: null });
	assert.equal(playMovie("MVE01", seams), -1);
});

test("asynchronous playback holds the modal until completion and rolls back on failure", async () => {
	resetDictionaries();
	let complete;
	const waiting = new Promise((resolve) => {
		complete = resolve;
	});
	const { seams, wm, played } = baseSeams({ player: { play: () => waiting } });
	const status = playMovie("ASYNC", seams);
	assert.equal(wm.windows[0].closed, false);
	assert.equal(getDictionary().has("ASYNC"), false);
	complete(false);
	assert.equal(await status, -1);
	assert.equal(wm.windows[0].closed, true);
	assert.equal(getDictionary().has("ASYNC"), false);
	assert.deepEqual(played.slice(-2), ["music-start", "ambient-on"]);
});

test("subtitle dictionary switches enable the player (:2145–2149)", () => {
	resetDictionaries();
	getDictionary().set("Display Subtitles", 1);
	const { seams, player } = baseSeams({});
	assert.equal(playMovie("MVE02", seams), 0);
	assert.equal(player.enabled, true);
	resetDictionaries();
});

test("a live cutscene is restored, not reset (:2231–2234)", () => {
	resetDictionaries();
	const { seams, wm } = baseSeams({ screenFlags: 1 << 2 }); // ScreenFlags::Cutscene set
	assert.equal(playMovie("MVE03", seams), 0);
	assert.equal(wm.windows.length, 1); // :2222–2224 modal window
	assert.equal(wm.windows[0].closed, true); // :2229
});

test("IESubtitles picks the frame's string, skipping palette rows (:2162–2191)", () => {
	// digits-only rows become frame keys; "red"/"blue"/"green" rows are skipped.
	// Upstream reads the frame from column 0 = the first VALUE (QueryFieldSigned(i,0),
	// :2166), so the row name duplicates the frame number like real .mov tables.
	const sttable = new Table(
		"2DA V1.0\n0\nFrame String\n0 0 100\n3 3 200\nred 0 0\nblue 0 0\ngreen 0 0",
	);
	const { seams, player } = baseSeams({ tables: { MVE04: sttable } });
	playMovie("MVE04", seams); // installs the subtitle set (:2202–2205)
	const subs = player.subs;
	assert.ok(subs, "subtitle set installed (:2202–2205)");
	// the frame-2 lookup advances to key 3 and caches the previous key's string
	const sub = subs.subtitleAtFrame(2);
	assert.equal(typeof sub, "string");
	assert.equal(subs.nextSubtitleFrame(), 3); // :2183 upper_bound
});

test("GetMoviePlayer/PlayingMovie hold the player only while it plays (:358, :4278)", () => {
	resetDictionaries();
	let during = null;
	let duringPlaying = null;
	const player = {
		isPlayingNow: () => true,
		play() {
			// Interface.h:358 — the Interface member is set before PlayMovie calls play().
			during = getMoviePlayer();
			duringPlaying = isPlayingMovie();
		},
	};
	assert.equal(getMoviePlayer(), null);
	assert.equal(isPlayingMovie(), false);
	const { seams } = baseSeams({ player });
	assert.equal(playMovie("MVE05", seams), 0);
	assert.equal(during, player); // PlayingMovie (SDLVideo.cpp:135) — the driver's gate sees it
	assert.equal(duringPlaying, true);
	assert.equal(getMoviePlayer(), null); // :4039 — cleared once the movie ends
	assert.equal(isPlayingMovie(), false);
});

test("an asynchronous movie keeps GetMoviePlayer set until the promise settles", async () => {
	resetDictionaries();
	let complete;
	const waiting = new Promise((resolve) => {
		complete = resolve;
	});
	const player = { isPlayingNow: () => true, play: () => waiting };
	const { seams } = baseSeams({ player });
	const pending = playMovie("MVE06", seams);
	assert.equal(getMoviePlayer(), player);
	assert.equal(isPlayingMovie(), true);
	complete(false);
	assert.equal(await pending, -1); // a failed movie still clears the member
	assert.equal(getMoviePlayer(), null);
	assert.equal(isPlayingMovie(), false);
});
