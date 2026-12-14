// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/rest-encounters.md §"ARE V1 record" — the 228-byte rest/spawn
// block as bytes. The pointer lives at ARE-file offset 0xC0 (192), the block starts there and
// runs 32 label + 40 strrefs + 80 names + 18 scalar bytes + 2+56 tail; offsets below are
// relative to the block (AREImporter.cpp:522–542,1525–1526,2536–2555). The EE extension at
// +172 (flag word) and +174–183 (ten weights) is modelled by NearInfinity but never read by
// GemRB, so this file pins that the port exposes no field for it and writes zeros there.
import assert from "node:assert/strict";
import test from "node:test";
import {
	MAX_RESCOUNT,
	parseAre,
	parseAreEntities,
	serializeAre,
} from "../../../packages/engine/src/plugins/AREImporter/AREFormat.js";

const STRIDE = 228; // AREImporter.cpp:1696–1697, 2536–2555
const POINTER_OFFSET = 0xc0; // the ARE header dword that holds the block address
const R = 320; // where this fixture puts the block: after the 0x11c header

const ascii = (text) => new TextEncoder().encode(text);

/**
 * A synthetic ARE whose only real content is the rest block: the 0x11c header is otherwise
 * zeros, so parsing it pins the pointer offset and the block, not the header layout.
 */
function buildRecord({ creatureNum = 3, eeBytes = null } = {}) {
	const bytes = new Uint8Array(R + STRIDE + 8);
	bytes.set(ascii("AREAV1.0"), 0);
	const view = new DataView(bytes.buffer);
	view.setUint32(POINTER_OFFSET, R, true);
	bytes.fill(0x41, R, R + 32); // label: skipped on load (AREImporter.cpp:1525)
	for (let i = 0; i < MAX_RESCOUNT; i++) view.setUint32(R + 32 + 4 * i, 410 + i, true);
	for (let i = 0; i < MAX_RESCOUNT; i++) bytes.set(ascii(`SPAWN${i}`), R + 72 + 8 * i);
	view.setUint16(R + 0x98, creatureNum, true); // CreatureNum
	view.setUint16(R + 0x9a, 2, true); // difficulty
	view.setUint32(R + 0x9c, 0x11223344, true); // duration
	view.setUint16(R + 0xa0, 22, true); // RandomWalkDistance
	view.setUint16(R + 0xa2, 7, true); // FollowDistance
	view.setUint16(R + 0xa4, 3, true); // Maximum
	view.setUint16(R + 0xa6, 1, true); // Enabled
	view.setUint16(R + 0xa8, 30, true); // DayChance
	view.setUint16(R + 0xaa, 80, true); // NightChance
	view.setUint16(R + 0xac, 0x0400, true); // EE flag word at +172
	for (let i = 0; i < MAX_RESCOUNT; i++) bytes[R + 0xae + i] = i + 1; // weights at +174..183
	bytes.fill(0xee, R + 184, R + 228); // the 44 unknown bytes
	if (eeBytes) bytes.set(eeBytes, R + 172);
	bytes.fill(0x99, R + STRIDE, R + STRIDE + 8); // sentinel past the block
	return { bytes, view };
}

const EXPECTED = {
	strrefs: [410, 411, 412, 413, 414, 415, 416, 417, 418, 419],
	creatureRefs: [
		"SPAWN0",
		"SPAWN1",
		"SPAWN2",
		"SPAWN3",
		"SPAWN4",
		"SPAWN5",
		"SPAWN6",
		"SPAWN7",
		"SPAWN8",
		"SPAWN9",
	],
	creatureNum: 3,
	difficulty: 2,
	duration: 0x11223344,
	randomWalkDistance: 22,
	followDistance: 7,
	maximum: 3,
	enabled: 1,
	dayChance: 30,
	nightChance: 80,
};

test("the rest block pointer is the dword at ARE offset 0xC0 (192)", () => {
	const { bytes } = buildRecord();
	const are = parseAre({ name: "AR0001", bytes });
	assert.equal(are.restHeader, R);
	assert.equal(are.songHeader, 0, "the song block is a different pointer");
	// Moving the dword moves the block: nothing else in this header is nonzero.
	const moved = buildRecord();
	new DataView(moved.bytes.buffer).setUint32(POINTER_OFFSET, R - 8, true);
	assert.equal(parseAre({ name: "AR0001", bytes: moved.bytes }).restHeader, R - 8);
});

test("each field reads from its documented offset and the label is skipped", () => {
	const { bytes } = buildRecord();
	const are = parseAre({ name: "AR0001", bytes });
	assert.deepEqual(parseAreEntities(bytes, are).restHeader, EXPECTED);
});

test("the EE flag word at +172 and the weights at +174..183 are not read", () => {
	const plain = buildRecord();
	const stamped = buildRecord({ eeBytes: new Uint8Array(56).fill(0xff) });
	const read = (built) =>
		parseAreEntities(built.bytes, parseAre({ name: "AR0001", bytes: built.bytes })).restHeader;
	assert.deepEqual(read(stamped), read(plain), "flipping the whole EE region changes nothing");
	assert.deepEqual(Object.keys(read(plain)).sort(), [
		"creatureNum",
		"creatureRefs",
		"dayChance",
		"difficulty",
		"duration",
		"enabled",
		"followDistance",
		"maximum",
		"nightChance",
		"randomWalkDistance",
		"strrefs",
	]);
});

test("CreatureNum is clamped to ten on load (AREImporter.cpp:535–537)", () => {
	const num = (raw) => {
		const { bytes } = buildRecord({ creatureNum: raw });
		const are = parseAre({ name: "AR0001", bytes });
		return parseAreEntities(bytes, are).restHeader.creatureNum;
	};
	assert.equal(num(0), 0);
	assert.equal(num(3), 3);
	assert.equal(num(12), MAX_RESCOUNT);
	assert.equal(num(12336), MAX_RESCOUNT, "BG:EE OH2000's raw count (page census)");
});

test("the writer emits one 228-byte block, zero-fills the EE region, and round-trips", () => {
	const { bytes } = buildRecord();
	const are = parseAre({ name: "AR0001", bytes });
	const restHeader = parseAreEntities(bytes, are).restHeader;
	const entities = {
		actors: [],
		infoPoints: [],
		spawns: [],
		entrances: [],
		containers: [],
		doors: [],
		items: [],
		animations: [],
		ambients: [],
		variables: [],
		vertices: [],
		notes: [{ point: { x: 1, y: 2 }, strref: 5, location: 0, color: 0, id: 0 }],
		restHeader,
	};
	const out = serializeAre({ name: "AR0001", entities });
	const back = parseAre({ name: "AR0001", bytes: out });
	assert.equal(back.noteOffset - back.restHeader, STRIDE, "the next section starts at +228");
	const block = out.subarray(back.restHeader, back.restHeader + STRIDE);
	assert.deepEqual([...block.subarray(0, 32)], new Array(32).fill(0), "label written as zeros");
	// +172 flag word, +174..183 weights, +184..227 unknown: PutRestHeader pads all 56.
	assert.deepEqual([...block.subarray(172, 228)], new Array(56).fill(0));
	assert.deepEqual(parseAreEntities(out, back).restHeader, EXPECTED, "byte round trip");
});

test("a zero rest pointer leaves the object null instead of reading offset 32 (PRST-2)", () => {
	// AREImporter.cpp:1525 seeks to RestHeader + 32 unconditionally, so R = 0 makes GemRB
	// read the area-name field at 0x10..0x2f as a rest header. The port gates on the
	// pointer, which is the deliberate divergence the page's Installed-data census counts
	// (17 BG:EE areas with R = 0). Bytes at 32 must never become a block.
	const { bytes, view } = buildRecord();
	bytes.set(ascii("AR0001\u0000"), 0x10); // a plausible name right where upstream would read
	view.setUint32(POINTER_OFFSET, 0, true);
	const are = parseAre({ name: "AR0001", bytes });
	assert.equal(are.restHeader, 0);
	assert.equal(parseAreEntities(bytes, are).restHeader, null);

	// The writer still allocates its fixed 228-byte block (PutRestHeader is unconditional),
	// so a null block comes back as a zero-valued block with a real pointer — the asymmetry
	// the page states ("emits a zero-filled 228-byte block for an absent object").
	const out = serializeAre({
		name: "AR0001",
		entities: {
			actors: [],
			infoPoints: [],
			spawns: [],
			entrances: [],
			containers: [],
			doors: [],
			items: [],
			animations: [],
			ambients: [],
			variables: [],
			vertices: [],
			notes: [],
			restHeader: null,
		},
	});
	const back = parseAre({ name: "AR0001", bytes: out });
	const block = parseAreEntities(out, back).restHeader;
	assert.notEqual(block, null, "the writer always emits the block");
	assert.equal(block.creatureNum, 0);
	assert.equal(block.enabled, 0);
	assert.deepEqual(block.strrefs, new Array(MAX_RESCOUNT).fill(0));
	assert.deepEqual(block.creatureRefs, new Array(MAX_RESCOUNT).fill(""));
});
