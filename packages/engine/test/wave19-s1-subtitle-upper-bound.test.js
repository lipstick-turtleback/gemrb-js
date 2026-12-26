// SPDX-License-Identifier: GPL-2.0-or-later
// Wave 19, W19-S1-06 — Interface::IESubtitles::SubtitleAtFrame (Interface.cpp:2178–2191).
//
// `subs` is a `std::map<size_t, ieStrRef>` upstream, so `subs.upper_bound(frameNum)` walks the
// frames in KEY order. The port scanned a JS `Map`, i.e. 2DA row order, so an unsorted `.mov`
// table picked the first *inserted* frame above `frameNum` and then showed its neighbour — a
// different line than upstream, silently. The `it == end()` dereference upstream is UB (:2183);
// the port now logs its deterministic answer instead of substituting `Math.max(...keys)`.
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
	loadFonts,
	playMovie,
	resetDictionaries,
	setFontConfigResRefs,
	setGetStringSeams,
} from "../src/core/Interface.js";
import { Table } from "../src/core/Table.js";

// a registered MovieFont — PlayMovie needs GetFont(MovieFontResRef) non-null (:2195–2196)
await loadFonts({
	loadTable: () => new Table("2DA V1.0\n0\nRESREF FONT_NAME\nKEY MOVIEFONT BAMFONT"),
	resolveFont: () => ({ print: () => {} }),
});
setFontConfigResRefs({ movieFont: "MOVIEFONT" });
// make the chosen row observable: the strref becomes "STR<ref>"
setGetStringSeams({ getStringFrom: (ref) => `STR${ref}` });

/** Collects the log lines a call produces. */
function capture(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? JSON.stringify(m)}`);
		},
		flush() {},
	};
	toggleLogging(true);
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

/** A movie whose `.mov` subtitle table has the given rows (row name, frame, strref). */
function movieWithTable(ref, rows) {
	const body = rows.map(([name, frame, str]) => `${name} ${frame} ${str}`).join("\n");
	const table = new Table(`2DA V1.0\n0\nFrame String\n${body}`);
	const player = {
		subs: null,
		enableSubtitles() {},
		setSubtitles(s) {
			this.subs = s;
		},
		play() {},
	};
	const seams = {
		config: { Width: 640, Height: 480 },
		gamedata: { loadTable: (name) => (name === ref ? table : null) },
		music: { hardEnd: () => {}, start: () => {} },
		ambientManager: { deactivate: () => {}, activate: () => {} },
		makeMoviePlayer: () => player,
		gameControl: { getScreenFlags: () => 0 },
		windowManager: {
			makeWindow: () => ({ setFlags: () => {}, close: () => {} }),
			presentModalWindow: () => {},
			setCursorFeedback: () => 0,
			drawWindows: () => {},
		},
	};
	resetDictionaries();
	assert.equal(playMovie(ref, seams), 0);
	assert.ok(player.subs, "the subtitle set is installed (:2202–2205)");
	return player.subs;
}

test("upper_bound walks the frames in KEY order, not .mov row order (W19-S1-06)", () => {
	// rows 0, 30, 10: `std::map` order is 0, 10, 30 — the insertion-order scan took 30 as the
	// first frame above 15 and then showed frame 0's line ("STR100").
	const subs = movieWithTable("MVE10", [
		["0", 0, 100],
		["30", 30, 200],
		["10", 10, 300],
		["red", 0, 0],
	]);
	assert.equal(subs.subtitleAtFrame(15), "STR300", "the line at or before frame 15 is frame 10's");
	assert.equal(subs.nextSubtitleFrame(), 30, "upper_bound(15) = 30 (:2182)");
});

test("the same table at another frame keeps the key order", () => {
	const subs = movieWithTable("MVE11", [
		["0", 0, 100],
		["30", 30, 200],
		["10", 10, 300],
	]);
	assert.equal(subs.subtitleAtFrame(25), "STR300", "frame 10's line, not frame 0's");
	assert.equal(subs.nextSubtitleFrame(), 30);
});

test("a sorted table walks the ladder forward like upstream", () => {
	const subs = movieWithTable("MVE12", [
		["0", 0, 100],
		["10", 10, 300],
		["30", 30, 200],
	]);
	assert.equal(subs.subtitleAtFrame(0), "STR100", "at frame 0, upper_bound(0) = 10 and --it = 0");
	assert.equal(subs.nextSubtitleFrame(), 10);
	assert.equal(subs.subtitleAtFrame(10), "STR300", "frame 10's own line");
	assert.equal(subs.nextSubtitleFrame(), 30);
	assert.equal(subs.subtitleAtFrame(29), "STR300", "still frame 10's line up to 29");
});

test("past the last key lands on the last row and says so (:2183 dereferences end())", () => {
	const subs = movieWithTable("MVE13", [
		["0", 0, 100],
		["10", 10, 300],
		["30", 30, 200],
	]);
	const shown = capture(() => subs.subtitleAtFrame(35));
	assert.equal(shown.result, "STR200", "a decremented end() lands on the last row");
	assert.equal(subs.nextSubtitleFrame(), 30, "the last key stands in for end()->first");
	assert.ok(
		shown.lines.some((line) => line.includes("no frame above the table's last key 30")),
		"the UB substitution is logged, not silent (rule 12)",
	);
});

test("an empty subtitle table refuses with a log instead of reading past the end", () => {
	const subs = movieWithTable("MVE14", []);
	const shown = capture(() => subs.subtitleAtFrame(0));
	assert.equal(shown.result, "", "no row to show");
	assert.equal(subs.nextSubtitleFrame(), 0);
	assert.ok(
		shown.lines.some((line) => line.includes("the subtitle table is empty")),
		"rule 12",
	);
});
