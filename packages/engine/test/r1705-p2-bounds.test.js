// r1705 — the sweep's defensive/bounds P2 rows, each pinned against the oracle:
// Core's float_t projection, Game's moncrate/familiar array edges, WindowManager's empty-list
// assert, KEYImporter's first-wins duplicate and the cancelled-pointer path.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BinaryFormatError } from "@gemrb-js/formats/core/errors.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { parseChitinKey } from "@gemrb-js/formats/plugins/KEYImporter/KEYImporter.js";
import { parseTis } from "@gemrb-js/formats/plugins/TISImporter/TISImporter.js";
import { buildKey, memoryRandomAccess } from "@gemrb-js/formats/testing/fixtures";
import { personalLineDistance } from "../src/core/Core.js";
import { Button } from "../src/core/GUI/Button.js";
import { Window } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { Actor, AreaMap, Game } from "../src/index.js";

/** Capture engine log lines (the Log seam, not the console) — rule 12 assertions. */
function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.owner ?? ""}: ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

// --- Core.cpp:114–146 — PersonalLineDistance's float_t -------------------------------------

test("personalLineDistance projects in float_t, not double (Core.cpp:114–146)", () => {
	// The numerator is int arithmetic upstream; only the division and the projection narrow to
	// float_t, so `t` must be exactly a float32 value.
	const v = new Point(0, 0);
	const w = new Point(10000, 3);
	const s = { Pos: new Point(1234, 5678) };
	const { distance, proj } = personalLineDistance(v, w, s);
	assert.equal(Math.fround(proj), proj, "proj is a float32 value");
	const exact = (1234 * 10000 + 5678 * 3) / (10000 * 10000 + 9);
	assert.equal(proj, Math.fround(exact), "the quotient narrows to float32 before use");
	// The projected point truncates an int + float32 sum (Core.cpp:138–139).
	assert.equal(Number.isInteger(distance), true);
	const inside = personalLineDistance(new Point(0, 0), new Point(100, 0), {
		Pos: new Point(50, 50),
	});
	assert.equal(inside.proj, 0.5);
	// Beyond both ends the endpoints are used verbatim (Core.cpp:130–136).
	assert.equal(personalLineDistance(v, w, { Pos: new Point(-10, 0) }).proj < 0, true);
	assert.equal(personalLineDistance(v, w, { Pos: new Point(20000, 0) }).proj > 1, true);
});

// --- Game.cpp:1179–1187 / 1213–1225 — the fixed arrays -------------------------------------

test("familiar slots outside ResRef Familiars[9] are refused with a log (Game.cpp:1179–1187)", () => {
	const game = new Game();
	game.setFamiliar("CAT", 0);
	assert.equal(game.getFamiliar(0), "CAT");
	const { lines, result } = capture(() => {
		game.setFamiliar("DOG", 9); // would silently grow a JS array
		return [game.getFamiliar(9), game.getFamiliar(-1), game.familiars.length];
	});
	assert.deepEqual(result, [undefined, undefined, 9], "the array keeps its nine slots");
	assert.equal(game.getFamiliar(1), "", "no slot was appended");
	assert.ok(
		lines.some((l) => l.includes("SetFamiliar(9)") && l.includes("ignored")),
		`expected a named refusal, got ${JSON.stringify(lines)}`,
	);
	assert.ok(
		lines.filter((l) => l.includes("GetFamiliar")).length === 2,
		`both out-of-range reads are logged, got ${JSON.stringify(lines)}`,
	);
});

test("moncrate lookups clamp to the table's own rows instead of reading past it (Game.cpp:1213–1225)", () => {
	const game = new Game();
	// MatchCRTable builds MAX_LEVEL rows, each MAX_CRLEVEL wide, clamping to the 2DA's size
	// (Game.cpp:1199–1205). Row i is (i + 1) * 10, so column values are easy to read back.
	const rows = 40;
	game.crtable = Array.from({ length: rows }, (_, i) =>
		Array.from({ length: 32 }, () => (i + 1) * 10),
	);
	const actor = new Actor();
	actor.setBase(0, 900); // IE_HITPOINTS
	actor.setBase(1, 900);
	game.pcs.push(actor);
	// GetPartySize(true)/GetTotalPartyLevel(true) are the two reads behind `level`
	// (Game.cpp:1219–1221); stub them so the test is about the table edge, not XP tables.
	game.getPartySize = () => 1;
	game.getTotalPartyLevel = () => 1;
	// Party level 1 → row 0 → 10 / 2.
	assert.equal(game.getXPFromCR(1), 5);
	// A party level far past the table must not throw: it clamps to the last row and says so.
	game.getTotalPartyLevel = () => 400;
	const { lines, result } = capture(() => game.getXPFromCR(1));
	assert.equal(result, Math.floor((rows * 10) / 2), "clamped to the last row");
	assert.ok(
		lines.some((l) => l.includes("moncrate") && l.includes("no row for party level")),
		`expected a logged clamp, got ${JSON.stringify(lines)}`,
	);
});

// --- WindowManager.cpp:183–194 — OrderFront/OrderBack assert an open list ------------------

test("orderFront/orderBack refuse an empty window list instead of passing undefined on", () => {
	const manager = new WindowManager({});
	const win = new Window({ windowId: 7 });
	const { lines, result } = capture(() => [manager.orderFront(win), manager.orderBack(win)]);
	assert.deepEqual(result, [false, false]);
	assert.ok(
		lines.some((l) => l.includes("OrderFront refused: no window is open")) &&
			lines.some((l) => l.includes("OrderBack refused: no window is open")),
		`expected both refusals named, got ${JSON.stringify(lines)}`,
	);
});

// --- KEYImporter.cpp:157–160 — `emplace` keeps the first duplicate -------------------------

test("a duplicate (resref, type) in the KEY keeps the first entry, like emplace", async () => {
	const bytes = buildKey({
		bifs: [{ name: "DATA/CHITIN.BIF", locator: 0 }],
		resources: [
			{ ref: "AR0100", type: 0x3f2, locator: 0x00000010 },
			{ ref: "AR0100", type: 0x3f2, locator: 0x00000099 }, // duplicate: ignored upstream
			{ ref: "AR0100", type: 0x3f3, locator: 0x00000042 }, // different type: kept
		],
	});
	const key = await parseChitinKey(memoryRandomAccess("chitin.key", bytes));
	assert.equal(key.lookup("AR0100", 0x3f2).locator, 0x00000010, "first entry wins");
	assert.equal(key.lookup("AR0100", 0x3f3).locator, 0x00000042, "type is part of the key");
});

// --- a cancelled pointer unwinds, it never clicks -----------------------------------------

test("cancelPointerTracking unwinds a pressed button without toggling it", () => {
	let clicks = 0;
	const win = new Window({ windowId: 3 });
	const button = new Button({ controlID: 2 });
	button.onPress = () => {
		clicks++;
		return true;
	};
	button.window = win;
	button.state = button.constructor.ButtonState?.PRESSED ?? 1;
	const pressed = button.state;
	win.trackingView = button;
	win.dragOrigin = new Point(1, 1);
	win.cancelPointerTracking();
	assert.equal(clicks, 0, "a lost pointer must not run the click action");
	assert.notEqual(button.state, pressed, "the pressed state is unwound");
	assert.equal(win.trackingView, null);
	assert.equal(win.dragOrigin.x, 0);
});

// --- the save override table fails Init, it does not abort the load ----------------------

test("a broken save override leaves an unusable table, and boot keeps loading", async () => {
	const { TlkOverride } = await import("@gemrb-js/formats/plugins/TLKImporter/TlkOverride.js");
	const broken = new TlkOverride(new Uint8Array(20), null);
	assert.equal(broken.initialized, false);
	assert.equal(broken.getString(0), null);
	// A well-formed empty table still initializes (Init returns true for count 0).
	const header = new Uint8Array(20);
	const view = new DataView(header.buffer);
	view.setUint32(0, 0x204b4c54, true); // "TLK "
	view.setUint32(8, 0, true); // count 0
	const empty = new TlkOverride(header, null);
	assert.equal(empty.initialized, true);
	assert.equal(empty.auxCount, 0);
});

// --- TISImporter.cpp:31–34 — a wrong TIS signature is refused, not decoded ------------------

test("a TIS marker that is not 'TIS V1  ' is refused, while a headerless slice still parses", () => {
	const bad = new Uint8Array(0x1400 * 2);
	bad.set([0x54, 0x49, 0x53, 0x20, 0x56, 0x32, 0x20, 0x20]); // "TIS V2  "
	const { lines } = capture(() => {
		assert.throws(() => parseTis({ name: "AR0100.TIS", bytes: bad }), BinaryFormatError);
	});
	assert.ok(
		lines.some((l) => l.includes("Not a Valid TIS file!")),
		`expected upstream's log line, got ${JSON.stringify(lines)}`,
	);
	// A BIF tile-entry slice has no TIS marker at all; that path stays headerless (:43–49).
	const headerless = new Uint8Array(0x1400 * 3);
	const tis = parseTis({ name: "AR0100.TIS", bytes: headerless });
	assert.equal(tis.tileCount, 3);
});

// --- WAVReader.cpp:79–110 — 4096 *bytes* per channel-split chunk ---------------------------

test("the channel split reads 4096 bytes per chunk at either depth (WAVReader.cpp:79–89)", async () => {
	const { channelSplitFrames, RawPcmReader, CHANNEL_SPLIT_BUFFER_SIZE } = await import(
		"@gemrb-js/formats/plugins/WAVReader/WAVReader.js"
	);
	assert.equal(CHANNEL_SPLIT_BUFFER_SIZE, 4096);
	assert.equal(channelSplitFrames(true), 1024, "4096 / (2 channels * 2 bytes)");
	assert.equal(channelSplitFrames(false), 2048, "4096 / (2 channels * 1 byte)");
	// A 16-bit stream of 3000 frames planarises completely, however the chunks are sized.
	const frames = 3000;
	const bytes = new Uint8Array(frames * 4);
	const view = new DataView(bytes.buffer);
	for (let i = 0; i < frames; i++) {
		view.setInt16(i * 4, i % 300, true);
		view.setInt16(i * 4 + 2, -(i % 300), true);
	}
	const reader = new RawPcmReader(16);
	assert.equal(reader.import(bytes), true);
	const left = new Int16Array(frames);
	const right = new Int16Array(frames);
	const total = reader.readSamplesIntoChannels(left, right, frames);
	// upstream's double-counted total (WAVReader.cpp:94–99): 1024 seeded + 1024 + 1024
	assert.equal(total, 3072);
	assert.equal(left[0], 0);
	assert.equal(right[299], -299);
	assert.equal(left[1024], 1024 % 300, "the second chunk starts after exactly 1024 frames");
});
