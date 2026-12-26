// r1519 — the ARE info-point record's INFOPOINT_DIALOGS tail.
//
// AREImporter.cpp:607–612 reads four extra fields for games with the feature: the enter sound, the
// travel talk position, the dialog strref and the dialog resref. They sit in the first 24 of the 36
// bytes the reader otherwise skips (the stride stays 0xC4), so skipping them never shifted the record
// — it only blanked data the engine then uses: InfoPoint::Entered (:175–178) falls back to TalkPos
// for travel regions, InfoPoint::SetDialog/SetEnter (:689–695) adopt the dialog and enter sound.
//
// Both classic BG2 and BG2:EE set HasInfopointDialogs = 1 in GemRB's own gemrb.ini, so this is a
// primary-target read path, not a PST nicety.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { parseAre, parseAreEntities, serializeAre } from "../src/plugins/AREImporter/AREFormat.js";

const DIALOGS = (flag) => flag === GFFlags.INFOPOINT_DIALOGS;
const NO_DIALOGS = () => false;

/** One info point with every INFOPOINT_DIALOGS field populated. */
const minimalArea = () => ({
	wedResRef: "AR9000",
	areaType: 7,
	scriptName: "AR9000",
	entities: {
		// serializeAre requires every section the decoder reads back.
		actors: [],
		spawns: [],
		entrances: [],
		containers: [],
		items: [],
		doors: [],
		animations: [],
		ambients: [],
		variables: [],
		traps: [],
		notes: [],
		vertices: [],
		infoPoints: [
			{
				name: "SPAWNPT",
				type: 2, // stored as 1 (ST_TRIGGER)
				bbox: { x: 100, y: 200, w: 60, h: 40 },
				vertexCount: 0,
				firstVertex: 0,
				cursor: 0,
				destination: "",
				entrance: "",
				flags: 0,
				overheadText: 0xffffffff,
				trapDetectionDifficulty: 0,
				trapRemovalDifficulty: 0,
				trapped: 0,
				trapDetected: 0,
				infoLaunchPoint: { x: 130, y: 220 },
				keyResRef: "",
				script: "",
				usePoint: { x: 120, y: 210 },
				talkPos: { x: 111, y: 222 },
				dialogName: 12345,
				dialog: "SPAWNPT",
				enterWav: "EFF_M01",
			},
		],
	},
});

const reparse = (bytes, options) => {
	const are = parseAre({ name: "AR9000", bytes });
	return { are, entities: parseAreEntities(bytes, are, options) };
};

test("r1519/r1622 IA-1: INFOPOINT_DIALOGS fields are read after the 36 reserved bytes", () => {
	const bytes = serializeAre({ ...minimalArea(), hasInfopointDialogs: true });
	const { are, entities } = reparse(bytes, { hasFeature: DIALOGS });
	const [ip] = entities.infoPoints;

	assert.equal(are.infoPointsCount, 1);
	assert.equal(ip.name, "SPAWNPT");
	assert.deepEqual(ip.talkPos, { x: 111, y: 222 }, "the travel talk position survives");
	assert.equal(ip.dialogName, 12345, "the dialog strref survives");
	assert.equal(ip.dialog, "SPAWNPT", "the dialog resref survives");
	assert.equal(ip.enterWav, "EFF_M01", "the enter sound survives");
	// Everything before the tail is unaffected, and the stride is still 0xC4.
	assert.deepEqual(ip.usePoint, { x: 120, y: 210 });
	// The stride is still 0xC4; the always-written 144-byte song block follows it
	// (SongHeader is never 0: AREImporter.cpp:1689, PutMapAmbients :2520–2536).
	assert.equal(are.infoPointsOffset + 0xc4, are.songHeader, "one record is exactly 0xC4 bytes");
	assert.equal(
		bytes.length,
		are.songHeader + 144 + 0xe4,
		"song block 144 B + the always-written rest block",
	);
	// r1750 (wave-14 S3-04): RestHeader = headersize; headersize += 0xe4, unconditionally
	// (AREImporter.cpp:1696–1697, :1867–1868).
	assert.equal(are.restHeader, are.songHeader + 144);
});

test("r1519: without the feature the tail stays unread and the stride is unchanged", () => {
	const off = serializeAre({ ...minimalArea(), hasInfopointDialogs: false });
	const { entities } = reparse(off, { hasFeature: NO_DIALOGS });
	const [ip] = entities.infoPoints;

	assert.equal(ip.talkPos, undefined, "no INFOPOINT_DIALOGS, no talk position");
	assert.equal(ip.dialogName, undefined);
	assert.equal(ip.dialog, undefined);
	assert.equal(ip.enterWav, undefined);
	assert.deepEqual(ip.usePoint, { x: 120, y: 210 });

	// A game with the feature reads the same file as zeros, never as garbage from the next field.
	const asFeature = reparse(off, { hasFeature: DIALOGS }).entities.infoPoints[0];
	assert.deepEqual(asFeature.talkPos, { x: 0, y: 0 });
	assert.equal(asFeature.dialog, "");
	assert.deepEqual(asFeature.usePoint, { x: 120, y: 210 }, "the tail read must not shift UsePoint");
});

test("r1519/r1622 IA-1: the dialog fields sit AFTER the 36 reserved bytes (record offset 0xAC)", () => {
	// 32 name + 2 type + 8 bbox + 2 count + 4 first + 4 trigger + 4 cursor + 8 destination +
	// 32 entrance + 4 flags + 4 overhead + 8 trap words + 4 launch + 8 key + 8 script + 4 usePoint
	// + 36 reserved = 0xAC (AREImporter.cpp:603–612 seeks 36 BEFORE the reads; the
	// r1519 pin had the fields at 0x88, i.e. inside the reserved area)
	const TAIL = 0xac;
	const bytes = serializeAre({ ...minimalArea(), hasInfopointDialogs: true });
	const { are } = reparse(bytes, { hasFeature: DIALOGS });
	const at = are.infoPointsOffset + TAIL;
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const text = (offset, length) =>
		new TextDecoder("windows-1252")
			.decode(bytes.subarray(offset, offset + length))
			.replace(/\0+$/, "");
	assert.equal(text(at, 8), "EFF_M01", "enter sound");
	assert.equal(view.getInt16(at + 8, true), 111, "talk position x");
	assert.equal(view.getInt16(at + 10, true), 222, "talk position y");
	assert.equal(view.getUint32(at + 12, true), 12345, "dialog strref");
	assert.equal(text(at + 16, 8), "SPAWNPT", "dialog resref");
	// the 36 reserved bytes BEFORE the fields stay zero; the 24 field bytes end
	// exactly at the 0xC4 record stride (0xAC + 24 = 0xC4).
	assert.equal(view.getUint32(are.infoPointsOffset + 0x88, true), 0, "reserved starts at 0x88");
	assert.equal(view.getUint32(are.infoPointsOffset + 0xa8, true), 0, "reserved ends at 0xAC");
	assert.equal(are.infoPointsOffset + 0xc4, at + 24, "fields end at the record stride");
});
