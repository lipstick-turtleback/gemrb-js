// WMP v1 parser — synthetic fixture mirroring GemRB WMPImporter read order
// (16 B header, 184 B map entry, area entries + links with 128 B skips), plus
// signature gating.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { parseWmp, WMP_V1 } from "../src/plugins/WMPImporter/WMPImporter.js";

function writeAscii(dv, o, text, len) {
	for (let i = 0; i < len; i++) dv.setUint8(o + i, i < text.length ? text.charCodeAt(i) : 0);
}

const AREA_SIZE = 240; // 80 B fields + 4 direction pairs (32) + 128 skip
const LINK_SIZE = 216;

function buildWmp({ areas = [], links = [], mapsOffset = 16, mapName = "WMPAM1" } = {}) {
	const areaOffset = mapsOffset + 184;
	const linkOffset = areaOffset + areas.length * AREA_SIZE;
	const size = linkOffset + links.length * LINK_SIZE;
	const buf = new ArrayBuffer(size);
	const dv = new DataView(buf);
	writeAscii(dv, 0, WMP_V1, 8);
	dv.setUint32(8, 1, true); // map count
	dv.setUint32(12, mapsOffset, true);
	// map entry
	let o = mapsOffset;
	writeAscii(dv, o, mapName, 8);
	o += 8;
	dv.setUint32(o, 800, true);
	o += 4; // width
	dv.setUint32(o, 600, true);
	o += 4; // height
	dv.setUint32(o, 0, true);
	o += 4; // mapNumber
	dv.setUint32(o, 42, true);
	o += 4; // areaName strref
	dv.setUint32(o, 0, true);
	o += 4;
	dv.setUint32(o, 0, true);
	o += 4;
	dv.setUint32(o, areas.length, true);
	o += 4;
	dv.setUint32(o, areaOffset, true);
	o += 4;
	dv.setUint32(o, linkOffset, true);
	o += 4;
	dv.setUint32(o, links.length, true);
	o += 4;
	writeAscii(dv, o, "WMICONS", 8);
	o += 8;
	dv.setUint32(o, 1, true); // flags
	// area entries
	areas.forEach((a, i) => {
		let p = areaOffset + i * AREA_SIZE;
		writeAscii(dv, p, a.areaName, 8);
		p += 8;
		writeAscii(dv, p, a.areaResRef, 8);
		p += 8;
		writeAscii(dv, p, a.scriptName ?? "", 32);
		p += 32;
		dv.setUint32(p, a.status ?? 0, true);
		p += 4;
		dv.setUint32(p, a.iconSeq ?? 0, true);
		p += 4;
		dv.setUint32(p, a.x, true);
		p += 4;
		dv.setUint32(p, a.y, true);
		p += 4;
		dv.setUint32(p, a.caption ?? 0, true);
		p += 4;
		dv.setUint32(p, a.tooltip ?? 0, true);
		p += 4;
		writeAscii(dv, p, a.loadScreen ?? "", 8);
		p += 8;
		for (let d = 0; d < 4; d++) {
			dv.setUint32(p, a.links?.[d]?.index ?? 0, true);
			p += 4;
			dv.setUint32(p, a.links?.[d]?.count ?? 0, true);
			p += 4;
		}
	});
	// links
	links.forEach((l, i) => {
		let p = linkOffset + i * LINK_SIZE;
		dv.setUint32(p, l.areaIndex, true);
		p += 4;
		writeAscii(dv, p, l.dest ?? "", 32);
		p += 32;
		dv.setUint32(p, l.distance ?? 0, true);
		p += 4;
		dv.setUint32(p, l.direction ?? 0, true);
		p += 4;
		for (let e = 0; e < 5; e++) {
			writeAscii(dv, p, "", 8);
			p += 8;
		}
		dv.setUint32(p, l.chance ?? 0, true);
	});
	return new Uint8Array(buf);
}

test("parseWmp reads maps, area entries and links", () => {
	const bytes = buildWmp({
		areas: [
			{
				areaName: "AR0602",
				areaResRef: "AR0602",
				scriptName: "IrenicusDungeon",
				x: 100,
				y: 200,
				caption: 7,
				links: [{ index: 0, count: 1 }],
			},
			{ areaName: "AR0601", areaResRef: "AR0601", x: 300, y: 400 },
		],
		links: [{ areaIndex: 1, dest: "Exit0602", distance: 8, direction: 2, chance: 10 }],
	});
	const w = parseWmp({ bytes, name: "TESTWMP" });
	assert.equal(w.version, WMP_V1);
	assert.equal(w.maps.length, 1);
	const m = w.maps[0];
	assert.equal(m.mapResRef, "WMPAM1");
	assert.equal(m.width, 800);
	assert.equal(m.height, 600);
	assert.equal(m.areaNameStrRef, 42);
	assert.equal(m.iconResRef, "WMICONS");
	assert.equal(m.areas.length, 2);
	assert.equal(m.areas[0].areaResRef, "AR0602");
	assert.equal(m.areas[0].scriptName, "IrenicusDungeon");
	assert.equal(m.areas[0].x, 100);
	assert.equal(m.areas[0].y, 200);
	assert.equal(m.areas[0].links[0].count, 1);
	assert.equal(m.areas[1].x, 300);
	assert.equal(m.links.length, 1);
	assert.equal(m.links[0].areaIndex, 1);
	assert.equal(m.links[0].destEntryPoint, "Exit0602");
	assert.equal(m.links[0].distanceScale, 8);
	assert.equal(m.links[0].encounterChance, 10);
});

test("parseWmp handles an empty map", () => {
	const w = parseWmp({ bytes: buildWmp({}) });
	assert.equal(w.maps[0].areas.length, 0);
	assert.equal(w.maps[0].links.length, 0);
});

test("parseWmp rejects a bad signature", () => {
	const bytes = buildWmp({});
	bytes[0] = 0x58;
	assert.throws(() => parseWmp({ bytes }), /Unsupported WMP version/);
});

test("the second stream's map 0 is read at the first stream's offset (WMPImporter.cpp:86–94)", () => {
	const first = buildWmp({ mapsOffset: 16, mapName: "FIRSTMAP" });
	const second = buildWmp({ mapsOffset: 32, mapName: "SECONDMAP" });
	const w = parseWmp({ bytes: first, bytes2: second });
	assert.equal(w.maps.length, 2);
	assert.equal(w.maps[0].mapResRef, "FIRSTMAP", "the first file's map decodes normally");
	// `if (index && str == str2)` needs a non-zero index, so i == 0 falls through to
	// WorldMapsOffset1 and reads the second buffer at the first file's offset.
	assert.notEqual(
		w.maps[1].mapResRef,
		"SECONDMAP",
		"upstream's malformed first entry, ported verbatim",
	);
	assert.equal(w.maps[1].mapResRef, "", "the wrong offset sees the buffer's zero padding");
});
