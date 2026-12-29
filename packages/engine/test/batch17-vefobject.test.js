// Batch 17 wave-6 VEFObject (round 393): the composite video effect — a
// schedule of BAM/VVC/VEF/2DA entries created lazily, updated and drawn.
// Pins the single-VVC wrap, AddEntry timing math, the 2DA + VEF loaders, the
// lazy create/fallthrough chain, UpdateDrawingState cycle gating, and Draw.
// gamedata/game/time are injected.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	MemoryStream,
	Point,
	Region,
	ScriptedAnimation,
	Table,
	VEFObject,
	VEFTypes,
} from "../src/index.js";

const game = (gameTime = 0) => ({ gameTime }); // Game.gameTime (upstream Game::GameTime)
const mockSca = () => ({
	Orientation: 0,
	updateDrawingState: () => false,
	draw: () => {},
	setDefaultDuration: () => {},
});

// ── single-object wrap ──────────────────────────────────────────────────────

test("VEFObject wraps a single ScriptedAnimation (VEFObject.cpp:11–28)", () => {
	const sca = new ScriptedAnimation({ game: game(10) });
	sca.ResName = "EFFECT";
	sca.Duration = 50;
	const vef = new VEFObject(sca, { game: game(10) });
	assert.equal(vef.SingleObject, true);
	assert.equal(vef.ResName, "EFFECT");
	assert.equal(vef.entries.length, 1);
	assert.equal(vef.entries[0].type, VEFTypes.VVC);
	assert.equal(vef.entries[0].start, 10);
	assert.equal(vef.entries[0].length, 60, "Duration + start");
	assert.equal(vef.getSingleObject(), sca);
});

test("GetSingleObjectUptr moves the sptr out (legacy cf82209b, VEFObject.cpp lines 263–275)", () => {
	const sca = new ScriptedAnimation({ game: game() });
	const vef = new VEFObject(sca, { game: game() });
	assert.equal(vef.getSingleObjectUptr(), sca);
	assert.equal(vef.getSingleObject(), null, "sptr moved out");
	assert.equal(vef.getSingleObjectUptr(), null);
});

test("GetSingleObject null for non-single (VEFObject.cpp:263–268)", () => {
	assert.equal(new VEFObject(null, { game: game() }).getSingleObject(), null);
});

// ── AddEntry timing ─────────────────────────────────────────────────────────

test("AddEntry computes start/length (VEFObject.cpp:47–58)", () => {
	const vef = new VEFObject(null, { game: game() });
	vef.addEntry("A", 5, 100, new Point(1, 2), VEFTypes.VVC, 10);
	assert.equal(vef.entries[0].start, 15, "gtime + st");
	assert.equal(vef.entries[0].length, 115, "len + start");
	vef.addEntry("B", 0, 0xffffffff, new Point(0, 0), VEFTypes.BAM, 0);
	assert.equal(vef.entries[1].length, 0xffffffff, "infinite length preserved");
});

// ── Load2DA ─────────────────────────────────────────────────────────────────

test("Load2DA builds entries from the table rows (VEFObject.cpp:169–199)", () => {
	const tab = new Table("2DA V1.0\n*\nROWNAME X Y RESREF DELAY DURATION\nr0 3 4 ANIM 5 100");
	const vef = new VEFObject(null, { game: game(0), gamedata: { loadTable: () => tab } });
	vef.load2DA("COMPOSITE");
	assert.equal(vef.SingleObject, false);
	assert.equal(vef.ResName, "COMPOSITE");
	assert.equal(vef.entries.length, 1);
	const e = vef.entries[0];
	assert.equal(e.resourceName, "ANIM");
	assert.equal(e.offset.x, 3);
	assert.equal(e.offset.y, 4);
	assert.equal(e.start, 5, "delay");
	assert.equal(e.length, 105, "duration + start");
	assert.equal(e.type, VEFTypes.VVC);
});

// ── LoadVEF ─────────────────────────────────────────────────────────────────

const buildVEF = (signature = "VEF V1.0") => {
	const bytes = [];
	const str = (s, n) => {
		for (let i = 0; i < n; i++) bytes.push(i < s.length ? s.charCodeAt(i) : 0);
	};
	const u32 = (v) => bytes.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
	str(signature, 8);
	u32(24); // offset1 (header = 8 + 16)
	u32(1); // count1
	u32(24 + 224); // offset2
	u32(0); // count2
	// one entry (224 bytes)
	u32(0); // start
	u32(0); // unknown
	u32(100); // length
	u32(VEFTypes.VVC); // type
	str("ANIM", 8); // resource
	u32(0); // continuous
	for (let i = 0; i < 49 * 4; i++) bytes.push(0);
	return new MemoryStream("test.vef", Uint8Array.from(bytes));
};

test("LoadVEF parses the binary schedule (VEFObject.cpp:226–256)", () => {
	const vef = new VEFObject(null, { game: game(0) });
	vef.loadVEF(buildVEF());
	assert.equal(vef.SingleObject, false);
	assert.equal(vef.entries.length, 1);
	assert.equal(vef.entries[0].resourceName, "ANIM");
	assert.equal(vef.entries[0].length, 100);
	assert.equal(vef.entries[0].type, VEFTypes.VVC);
});

test("LoadVEF takes the blank version of BG2:EE's own two files (VEFSIG-1)", () => {
	const vef = new VEFObject(null, { game: game(0) });
	vef.loadVEF(buildVEF("VEF "));
	assert.equal(vef.entries.length, 1);
	const other = new VEFObject(null, { game: game(0) });
	other.loadVEF(buildVEF("VEF V2.0"));
	assert.equal(other.entries.length, 0, "another version is still refused");
});

test("LoadVEF rejects a bad signature (VEFObject.cpp:236)", () => {
	const vef = new VEFObject(null, { game: game() });
	vef.loadVEF(new MemoryStream("bad", Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8])));
	assert.equal(vef.entries.length, 0);
});

// ── UpdateDrawingState / Draw ───────────────────────────────────────────────

test("UpdateDrawingState gates by cycle and lazily creates (VEFObject.cpp:109–148)", () => {
	const sca = mockSca();
	const vef = new VEFObject(null, {
		game: game(50),
		gamedata: { getScriptedAnimation: () => sca },
	});
	vef.addEntry("A", 0, 100, new Point(0, 0), VEFTypes.VVC, 0); // start 0, length 100
	assert.equal(vef.updateDrawingState(0), false);
	assert.equal(vef.drawQueue.length, 1, "in-cycle entry queued");
	assert.equal(vef.entries[0].sptr, sca, "lazily created");
});

test("UpdateDrawingState skips out-of-cycle entries (VEFObject.cpp:115–116)", () => {
	const vef = new VEFObject(null, {
		game: game(200),
		gamedata: { getScriptedAnimation: () => mockSca() },
	});
	vef.addEntry("A", 0, 100, new Point(0, 0), VEFTypes.VVC, 0); // length 100 < 200
	assert.equal(vef.updateDrawingState(0), false);
	assert.equal(vef.drawQueue.length, 0, "expired entry skipped");
});

test("UpdateDrawingState returns true when an entry ends (VEFObject.cpp:141)", () => {
	const sca = { ...mockSca(), updateDrawingState: () => true };
	const vef = new VEFObject(null, { game: game(0), gamedata: { getScriptedAnimation: () => sca } });
	vef.addEntry("A", 0, 100, new Point(0, 0), VEFTypes.VVC, 0);
	assert.equal(vef.updateDrawingState(0), true);
});

test("Draw dispatches to the queued entries (VEFObject.cpp:150–167)", () => {
	let drawn = 0;
	const sca = { ...mockSca(), draw: () => drawn++ };
	const vef = new VEFObject(null, { game: game(0), gamedata: { getScriptedAnimation: () => sca } });
	vef.addEntry("A", 0, 100, new Point(0, 0), VEFTypes.VVC, 0);
	vef.updateDrawingState(0);
	vef.draw(null, null, 0, 0);
	assert.equal(drawn, 1);
});

// ── a VEF file's parts (VEFPLAY-1) ──────────────────────────────────────────

/** A file with `parts`: [type, resource, start, length]. */
const buildParts = (parts) => {
	const bytes = new Uint8Array(24 + parts.length * 224);
	const view = new DataView(bytes.buffer);
	bytes.set([0x56, 0x45, 0x46, 0x20]);
	view.setUint32(8, 24, true);
	view.setUint32(12, parts.length, true);
	view.setUint32(16, bytes.length, true);
	parts.forEach(([type, resource, start = 0, length = 0], i) => {
		const at = 24 + i * 224;
		view.setUint32(at, start, true);
		view.setUint32(at + 8, length, true);
		view.setUint32(at + 12, type, true);
		for (let c = 0; c < resource.length; c++) bytes[at + 16 + c] = resource.charCodeAt(c);
	});
	return new MemoryStream("parts.vef", bytes);
};

const partsEffect = (parts, ends = {}) => {
	const clock = game(100);
	const played = [];
	const made = {};
	const vef = new VEFObject(null, {
		game: clock,
		audio: {
			settings: { configPresetByChannel: (channel, pos) => ({ channel, x: pos.x, y: pos.y }) },
			playback: { play: (ref, config) => played.push([ref, config]) },
		},
		gamedata: {
			getScriptedAnimation: (ref) => {
				if (ref === "MISSING") return null;
				made[ref] = {
					...mockSca(),
					setPos: (p) => {
						made[ref].at = [p.x, p.y];
					},
					playOnce: () => {
						made[ref].once = true;
					},
					updateDrawingState: () => clock.gameTime >= (ends[ref] ?? Number.POSITIVE_INFINITY),
					drawingRegion: () => new Region(300, 400, 50, 60),
				};
				return made[ref];
			},
		},
	});
	vef.loadVEF(buildParts(parts));
	vef.Pos = new Point(320, 440);
	return { vef, clock, played, made };
};

test("A VEF file plays each part once at the effect's place, sound included", () => {
	const { vef, clock, played, made } = partsEffect(
		[
			[1, "LIGHT"],
			[0, "BOOM"],
		],
		{ LIGHT: 130 },
	);
	assert.equal(vef.updateDrawingState(-1), false);
	assert.deepEqual(made.LIGHT.at, [320, 440]);
	assert.equal(made.LIGHT.once, true, "length 0 plays to the end instead of ending at once");
	assert.deepEqual(played, [["BOOM", { channel: 18, x: 320, y: 440, loop: false }]]);
	assert.deepEqual({ ...vef.drawingRegion() }, { ...new Region(300, 400, 50, 60) });
	clock.gameTime = 129;
	assert.equal(vef.updateDrawingState(-1), false);
	assert.equal(played.length, 1, "the sound is not repeated");
	clock.gameTime = 130;
	assert.equal(vef.updateDrawingState(-1), true, "over with its last part");
});

test("A VEF file's other parts go on when one ends or is missing", () => {
	const { vef, clock } = partsEffect(
		[
			[1, "SHORT"],
			[1, "LONG"],
			[1, "MISSING"],
			[1, "LATE", 20, 10],
		],
		{ SHORT: 105, LONG: 110 },
	);
	const drawn = () => vef.drawQueue.map((entry) => entry.resourceName);
	assert.equal(vef.updateDrawingState(-1), false);
	assert.deepEqual(drawn(), ["SHORT", "LONG"]);
	clock.gameTime = 105;
	assert.equal(vef.updateDrawingState(-1), false);
	assert.deepEqual(drawn(), ["LONG"]);
	clock.gameTime = 110;
	assert.equal(vef.updateDrawingState(-1), false, "one part has yet to start");
	assert.deepEqual(drawn(), []);
	clock.gameTime = 120;
	assert.equal(vef.updateDrawingState(-1), false);
	assert.deepEqual(drawn(), ["LATE"]);
	clock.gameTime = 131;
	assert.equal(vef.updateDrawingState(-1), true, "its ten ticks are up");
});
