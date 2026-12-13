// SPDX-License-Identifier: GPL-2.0-or-later
// Fixture-level pins for the ARE V1.0 header and entity records
// (docs/engine/mechanics/resources/are-entities.md). Every offset below is
// written by hand from the page's table, not derived from the parser, so a
// shifted field fails the test. This file owns the synthetic laws: the header
// offset table, the stride of every decoded record section (two records each),
// and the info-point bbox branches. Installed-data pins (the shipped
// ar0100.are row, the 423-area sweep, AR0700 in BG2:EE and in the demo) live in
// are-entities.records.test.js.
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import {
	parseAre,
	parseAreEntities,
} from "../../../packages/engine/src/plugins/AREImporter/AREFormat.js";

const BG2 = { hasFeature: () => false };

/** A little writer over a fixed buffer: absolute positions, explicit widths. */
class Bytes {
	constructor(size = 0x400) {
		this.data = new Uint8Array(size);
		this.dv = new DataView(this.data.buffer);
	}
	bytes() {
		return this.data;
	}
	u8(at, v) {
		this.dv.setUint8(at, v);
		return this;
	}
	u16(at, v) {
		this.dv.setUint16(at, v, true);
		return this;
	}
	i16(at, v) {
		this.dv.setInt16(at, v, true);
		return this;
	}
	u32(at, v) {
		this.dv.setUint32(at, v, true);
		return this;
	}
	/** NUL-padded fixed string. */
	str(at, v, n) {
		for (let i = 0; i < n; i++) this.data[at + i] = i < v.length ? v.charCodeAt(i) : 0;
		return this;
	}
}

test("AREAV1.0 header: every field sits at its documented offset (AREImporter.cpp:272–362)", () => {
	const w = new Bytes(0x200);
	w.str(0, "AREAV1.0", 8).str(0x08, "AR0001", 8);
	w.u32(0x10, 0x1111);
	w.u32(0x14, 0x2222);
	w.u16(0x48, 0x20); // AreaType (MapEnv), no OUTDOOR bit
	w.u16(0x4a, 3).u16(0x4c, 4).u16(0x4e, 5).u16(0x50, 6).u16(0x52, 7); // wind / EE water alpha
	// offset table: dword offsets, word-or-dword counts, in the file's own order
	w.u32(0x54, 0x1001).u16(0x58, 2).u16(0x5a, 3).u32(0x5c, 0x1002);
	w.u32(0x60, 0x1003).u32(0x64, 4).u32(0x68, 0x1004).u32(0x6c, 5);
	w.u32(0x70, 0x1005).u16(0x74, 6).u16(0x76, 7).u32(0x78, 0x1006);
	w.u32(0x7c, 0x1007).u16(0x80, 8).u16(0x82, 9).u32(0x84, 0x1008);
	w.u32(0x88, 0x1009).u32(0x8c, 10).u32(0x90, 0xdead);
	w.str(0x94, "AR0001", 8);
	w.u32(0x9c, 0x30).u32(0xa0, 0x100a);
	w.u32(0xa4, 11).u32(0xa8, 0x100b);
	w.u32(0xac, 12).u32(0xb0, 0x100c);
	w.u32(0xb4, 13).u32(0xb8, 0x100d);
	w.u32(0xbc, 0x100e).u32(0xc0, 0x100f);
	w.u32(0xc4, 0x1010).u32(0xc8, 14).u32(0xcc, 0x1011).u32(0xd0, 15);
	w.str(0xd4, "DREAM1", 8).str(0xdc, "DREAM2", 8);

	const are = parseAre({ name: "synthetic", bytes: w.bytes() }, BG2);
	assert.equal(are.version, "AREAV1.0");
	assert.equal(are.wedResRef, "AR0001");
	assert.deepEqual(
		[are.lastSave, are.areaFlags, are.areaType, are.rainProbability, are.snowProbability],
		[0x1111, 0x2222, 0x20, 3, 4],
	);
	assert.deepEqual([are.fogProbability, are.lightningProbability], [5, 6], "0x4e / 0x50");
	assert.deepEqual(
		[are.actorStubOffset, are.actorCount, are.infoPointsCount, are.infoPointsOffset],
		[0x1001, 2, 3, 0x1002],
		"0x54 offset, then 0x58 actor count and 0x5a infopoint count",
	);
	assert.deepEqual([are.spawnOffset, are.spawnCount], [0x1003, 4], "0x60 / 0x64");
	assert.deepEqual([are.entrancesOffset, are.entrancesCount], [0x1004, 5], "0x68 / 0x6c");
	assert.deepEqual(
		[are.containersOffset, are.containersCount, are.itemsCount, are.itemsOffset],
		[0x1005, 6, 7, 0x1006],
		"0x70 container offset, 0x74 container count, 0x76 item count, 0x78 item offset",
	);
	assert.deepEqual(
		[are.verticesOffset, are.verticesCount, are.ambientCount, are.ambientOffset],
		[0x1007, 8, 9, 0x1008],
		"0x7c vertex offset, 0x80 vertex count, 0x82 ambient count, 0x84 ambient offset",
	);
	assert.deepEqual([are.variablesOffset, are.variablesCount], [0x1009, 10], "0x88 / 0x8c");
	assert.equal(are.scriptName, "AR0001", "0x94");
	assert.deepEqual(
		[are.exploredBitmapSize, are.exploredBitmapOffset],
		[0x30, 0x100a],
		"0x9c / 0xa0",
	);
	assert.deepEqual(
		[are.doorsCount, are.doorsOffset],
		[11, 0x100b],
		"0xa4 count before 0xa8 offset",
	);
	assert.deepEqual([are.animationCount, are.animationOffset], [12, 0x100c], "0xac / 0xb0");
	assert.deepEqual([are.tileCount, are.tileOffset], [13, 0x100d], "0xb4 / 0xb8");
	assert.deepEqual([are.songHeader, are.restHeader], [0x100e, 0x100f], "0xbc / 0xc0");
	assert.deepEqual(
		[are.noteOffset, are.noteCount, are.trapOffset, are.trapCount],
		[0x1010, 14, 0x1011, 15],
		"0xc4 note offset, 0xc8 note count, 0xcc trap offset, 0xd0 trap count",
	);
	assert.deepEqual([are.dream1, are.dream2], ["DREAM1", "DREAM2"], "0xd4 / 0xdc");
	// A V9.1 file carries an extra dword after AREAV9.1 and skips to 0x64 instead of 0x54.
	const v9 = new Bytes(0x200);
	v9.str(0, "AREAV9.1", 8).u32(0x54, 0x4040).u32(0x64, 0x155).u16(0x68, 1);
	const big = parseAre({ name: "v91", bytes: v9.bytes() }, BG2);
	assert.deepEqual(
		[big.origAreaDifficulty, big.actorStubOffset, big.actorCount],
		[0x4040, 0x155, 1],
	);
});

test("ARE dropped sections keep their stride: two records each decode to the second record's bytes", () => {
	// Sections are laid out contiguously in this synthetic file; each record
	// carries its index in several fields, so a wrong stride makes record 1
	// read record 0's tail.
	const w = new Bytes(0x1400);
	w.str(0, "AREAV1.0", 8);
	w.u16(0x48, 0x20);
	let at = 0x11c;
	const section = (offsetAt, countAt, count, stride, countWidth) => {
		w.u32(offsetAt, at);
		if (countWidth === 2) w.u16(countAt, count);
		else w.u32(countAt, count);
		const start = at;
		at += count * stride;
		return start;
	};
	const actors = section(0x54, 0x58, 2, 272, 2);
	const ips = section(0x5c, 0x5a, 2, 196, 2); // note 0x5a is the count, written above
	const containers = section(0x70, 0x74, 2, 192, 2);
	const items = section(0x78, 0x76, 2, 20, 2);
	const vertices = section(0x7c, 0x80, 8, 4, 2);
	const ambients = section(0x84, 0x82, 2, 212, 2);
	const variables = section(0x88, 0x8c, 2, 84, 4);
	const doors = section(0xa8, 0xa4, 2, 200, 4);
	const anims = section(0xb0, 0xac, 2, 76, 4);
	const spawns = section(0x60, 0x64, 2, 200, 4);
	const entrances = section(0x68, 0x6c, 2, 104, 4);
	for (let i = 0; i < 8; i++) w.i16(vertices + i * 4, 100 + i).i16(vertices + i * 4 + 2, 200 + i);

	// actor stub (272 B): the embedded CRE is skipped via AF_CRE_NOT_LOADED
	for (let i = 0; i < 2; i++) {
		const r = actors + i * 272;
		w.str(r, `ACTOR${i}`, 32)
			.i16(r + 32, 11 + i)
			.i16(r + 34, 22 + i)
			.u16(r + 44, 3 + i)
			.str(r + 72, `DLG${i}`, 8)
			.str(r + 80, `OVR${i}`, 8)
			.str(r + 96, `CLS${i}`, 8)
			.str(r + 128, `CRE${i}`, 8)
			.u32(r + 136, 0);
	}
	// info point: name, type, bbox, vertexCount(from pool), trigger, cursor, …
	for (let i = 0; i < 2; i++) {
		const r = ips + i * 196;
		w.str(r, `IP${i}`, 32)
			.u16(r + 32, 3)
			.i16(r + 34, 10)
			.i16(r + 36, 20)
			.i16(r + 38, 30 + i)
			.i16(r + 40, 40)
			.u16(r + 42, 4)
			.u32(r + 44, 2)
			.u32(r + 52, 21)
			.str(r + 56, `AR010${i}`, 8)
			.u32(r + 96, 0x200)
			.u32(r + 100, 400 + i)
			.u16(r + 104, 5 + i)
			.u16(r + 106, 7 + i)
			.u16(r + 108, 1)
			.u16(r + 110, 1)
			.str(r + 116, `KEY${i}`, 8)
			.str(r + 124, `SCR${i}`, 8)
			.i16(r + 132, 50)
			.i16(r + 134, 60);
	}
	for (let i = 0; i < 2; i++) {
		const r = containers + i * 192;
		w.str(r, `BOX${i}`, 32)
			.i16(r + 32, 70)
			.i16(r + 34, 80)
			.u16(r + 36, 4)
			.u16(r + 38, 15 + i)
			.u32(r + 40, 0x20)
			.i16(r + 52, 90)
			.i16(r + 54, 91)
			.u32(r + 64, i)
			.u32(r + 68, 1)
			.str(r + 72, `BSCR${i}`, 8)
			.u16(r + 86, 1)
			.str(r + 120, `K${i}`, 8)
			.u32(r + 132, 500 + i);
	}
	for (let i = 0; i < 2; i++) {
		const r = items + i * 20;
		w.str(r, `ITEM${i}`, 8)
			.u16(r + 8, 3)
			.u16(r + 10, 1)
			.u16(r + 12, 2)
			.u16(r + 14, 3)
			.u32(r + 16, i + 1);
	}
	for (let i = 0; i < 2; i++) {
		const r = ambients + i * 212;
		w.str(r, `AMBI${i}`, 32)
			.i16(r + 32, 5)
			.i16(r + 34, 6)
			.u16(r + 36, 50)
			.u32(r + 40, 20)
			.u16(r + 44, 4)
			.u16(r + 46, 80)
			.str(r + 48, `SND${i}A`, 8)
			.str(r + 56, `SND${i}B`, 8)
			.u16(r + 128, 2)
			.u32(r + 132, 3)
			.u32(r + 136, 4)
			.u32(r + 140, 0xff)
			.u32(r + 144, 0x81);
	}
	for (let i = 0; i < 2; i++) {
		const r = variables + i * 84;
		w.str(r, `VAR${i}`, 32).u32(r + 40, 7 + i);
	}
	for (let i = 0; i < 2; i++) {
		const r = doors + i * 200;
		w.str(r, `DOOR${i}`, 32)
			.str(r + 32, `D${i}`, 8)
			.u32(r + 40, 2)
			.u32(r + 44, 0)
			.u16(r + 48, 4)
			.u16(r + 50, 4)
			.u32(r + 52, 0)
			.i16(r + 56, 1)
			.i16(r + 58, 2)
			.i16(r + 60, 11)
			.i16(r + 62, 12)
			.u16(r + 84, 30 + i)
			.u16(r + 86, 9)
			.str(r + 88, "SPELL_02", 8)
			.str(r + 96, "SPELL_03", 8)
			.u32(r + 104, 21)
			.u16(r + 108, 40 + i)
			.u16(r + 110, 41 + i)
			.u16(r + 112, 1)
			.u16(r + 114, 1)
			.i16(r + 116, 300)
			.i16(r + 118, 301)
			.str(r + 120, `DKEY${i}`, 8)
			.str(r + 128, `DSCR${i}`, 8)
			.u32(r + 136, 60 + i)
			.u32(r + 140, 25 + i)
			.i16(r + 144, 533)
			.i16(r + 146, 360)
			.i16(r + 148, 534)
			.i16(r + 150, 361)
			.u32(r + 152, 0) // openStrRef: rewritten to 0xffffffff
			.str(r + 156, `TRAN${i}`, 32) // BG2 linkedInfo: ieVariable, 32 B
			.u32(r + 188, 700 + i) // nameStrRef
			.str(r + 192, `DDLG${i}`, 8);
	}
	for (let i = 0; i < 2; i++) {
		const r = anims + i * 76;
		w.str(r, `ANIM${i}`, 32)
			.i16(r + 32, 9)
			.i16(r + 34, 10)
			.u32(r + 36, 0x800000)
			.str(r + 40, `BAM${i}`, 8)
			.u16(r + 48, 2 + i)
			.u16(r + 50, 3 + i)
			.u32(r + 52, 0x108) // flags is a dword
			.i16(r + 56, -12) // height is a signed word
			.u16(r + 58, 40) // transparency
			.u16(r + 60, 5) // startFrameRange
			.u8(r + 62, 9) // startchance
			.u8(r + 63, 4) // skipcycle
			.str(r + 64, `PAL${i}`, 8)
			.u32(r + 72, 0x4a);
	}
	for (let i = 0; i < 2; i++) {
		const r = spawns + i * 200;
		w.str(r, `SPAWN${i}`, 32)
			.i16(r + 32, 1)
			.i16(r + 34, 2)
			.str(r + 36, "WOLF", 8)
			.str(r + 44, "BEAR", 8)
			.u16(r + 116, 2)
			.u16(r + 118, 3 + i)
			.u16(r + 120, 0) // spawningFrequency 0 → 1
			.u16(r + 122, 1)
			.u32(r + 124, 600)
			.u16(r + 128, 30)
			.u16(r + 130, 20)
			.u16(r + 132, 8)
			.u16(r + 134, 1)
			.u32(r + 136, 0x7ff)
			.u16(r + 140, 4)
			.u16(r + 142, 5);
	}
	for (let i = 0; i < 2; i++) {
		const r = entrances + i * 104;
		w.str(r, `ENT${i}`, 32)
			.i16(r + 32, 600)
			.i16(r + 34, 700)
			.u16(r + 36, 12);
		for (let g = 0; g < 66; g++) w.u8(r + 38 + g, 0xa0 + g);
	}

	const bytes = w.bytes();
	const are = parseAre({ name: "synthetic", bytes }, BG2);
	const e = parseAreEntities(bytes, are, BG2);
	assert.equal(e.actors.length, 2);
	assert.deepEqual(
		e.actors.map((a) => [
			a.name,
			a.pos.x,
			a.pos.y,
			a.spawned,
			a.scripts.override,
			a.scripts.class,
			a.creResRef,
		]),
		[
			["ACTOR0", 11, 22, 3, "OVR0", "CLS0", "CRE0"],
			["ACTOR1", 12, 23, 4, "OVR1", "CLS1", "CRE1"],
		],
		"actor stub stride 272 (AREImporter.cpp:1041)",
	);
	assert.equal(e.actors[0].embedded, false, "AF_CRE_NOT_LOADED");
	assert.deepEqual(
		e.infoPoints.map((ip) => [ip.name, ip.overheadText, ip.trapDetectionDifficulty, ip.script]),
		[
			["IP0", 400, 5, "SCR0"],
			["IP1", 401, 6, "SCR1"],
		],
		"info point stride 196",
	);
	assert.deepEqual(e.infoPoints[0].bbox, { x: 10, y: 20, w: 20, h: 20 }, "bbox = max − origin");
	assert.deepEqual(e.infoPoints[0].polygon, [
		{ x: 102, y: 202 },
		{ x: 103, y: 203 },
		{ x: 104, y: 204 },
		{ x: 105, y: 205 },
	]);
	assert.equal(e.containers[1].lockDifficulty, 16, "container stride 192");
	assert.deepEqual([e.containers[0].itemIndex, e.containers[0].itemCount], [0, 1]);
	assert.deepEqual(
		e.items.map((it) => [it.resref, it.usages, it.flags]),
		[
			["ITEM0", [1, 2, 3], 1],
			["ITEM1", [1, 2, 3], 2],
		],
	);
	assert.deepEqual(
		e.ambients.map((a) => [a.name, a.interval, a.intervalVariance, a.gain]),
		[
			["AMBI0", 3000, 4000, 80],
			["AMBI1", 3000, 4000, 80],
		],
		"ambient stride 212, intervals ×1000",
	);
	assert.deepEqual(
		e.variables.map((v) => [v.name, v.value]),
		[
			["VAR0", 7],
			["VAR1", 8],
		],
		"variable stride 84",
	);
	assert.deepEqual(
		e.doors.map((d) => [
			d.longName,
			d.hp,
			d.lockDifficulty,
			d.linkedInfo,
			d.nameStrRef,
			d.dialog,
			d.toOpen[0],
		]),
		[
			["DOOR0", 30, 25, "TRAN0", 700, "DDLG0", { x: 533, y: 360 }],
			["DOOR1", 31, 26, "TRAN1", 701, "DDLG1", { x: 533, y: 360 }],
		],
		"door stride 200 and the BG2 32-byte linkedInfo at 156, strref 188, dialog 192",
	);
	assert.equal(
		e.doors[0].openFailureText,
		0xffffffff,
		"openStrRef 0 → 0xffffffff (AREImporter.cpp:986)",
	);
	assert.equal(e.doors[0].flags & 512, 0, "no OUTDOOR bit → no forced DOOR_TRANSPARENT");
	assert.deepEqual(
		e.animations.map((a) => [
			a.name,
			a.sequence,
			a.frame,
			a.flags,
			a.height,
			a.transparency,
			a.startFrameRange,
			a.startChance,
			a.skipCycle,
			a.paletteRef,
		]),
		[
			["ANIM0", 2, 3, 0x108, -12, 40, 5, 9, 4, "PAL0"],
			["ANIM1", 3, 4, 0x108, -12, 40, 5, 9, 4, "PAL1"],
		],
		"animation stride 76: flags is a dword at 52, height a signed word at 56",
	);
	assert.deepEqual(
		e.spawns.map((s) => [s.name, s.difficulty, s.frequency, s.creatures]),
		[
			["SPAWN0", 3, 1, ["WOLF", "BEAR"]],
			["SPAWN1", 4, 1, ["WOLF", "BEAR"]],
		],
		"spawn stride 200; frequency 0 → 1",
	);
	assert.deepEqual(
		e.entrances.map((en) => [en.name, en.pos.x, en.face, en.ignoredGarbage.length]),
		[
			["ENT0", 600, 12, 66],
			["ENT1", 600, 12, 66],
		],
		"entrance stride 104",
	);
	assert.equal(e.ambients[0].sounds.length, 2, "soundCount bounds the sound list");
});

test("info point vertex counts select the bbox branch (AREImporter.cpp:615–644)", () => {
	const w = new Bytes(0x600);
	w.str(0, "AREAV1.0", 8);
	w.u16(0x48, 0x20);
	w.u32(0x5c, 0x11c).u16(0x5a, 2);
	const vertices = 0x11c + 2 * 196;
	w.u32(0x7c, vertices).u16(0x80, 4);
	for (let i = 0; i < 4; i++) w.i16(vertices + i * 4, 500 + i).i16(vertices + i * 4 + 2, 600 + i);
	// record 0: vertexCount 0 with an invalid (zero) bbox → 16×12 box around usePoint
	w.str(0x11c, "POINT", 32)
		.i16(0x11c + 38, 0)
		.i16(0x11c + 40, 0)
		.u16(0x11c + 42, 0);
	w.i16(0x11c + 132, 120).i16(0x11c + 134, 140);
	// record 1: vertexCount 2 → the importer flags the record as corrupt
	w.str(0x11c + 196, "BOGUS", 32)
		.u16(0x11c + 196 + 42, 2)
		.u32(0x11c + 196 + 44, 0);
	const e = parseAreEntities(w.bytes(), parseAre({ name: "s", bytes: w.bytes() }, BG2), BG2);
	assert.deepEqual(
		e.infoPoints[0].bbox,
		{ x: 113, y: 135, w: 16, h: 12 },
		"usePoint − 7/−5, 16×12",
	);
	assert.equal(e.infoPoints[0].polygon, null);
	assert.equal(e.infoPoints[1].bogus, true, "two-vertex polygon is corrupt, not a crash");
	assert.equal(e.infoPoints[1].polygon, null);
});
