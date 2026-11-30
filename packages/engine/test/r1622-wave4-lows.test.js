// r1622 wave-4 low-severity sweep — pins for the fixes verified against the GemRB
// oracle this round (full ledger: grb-tmp/all-audit-findings.md, report:
// docs/engine/audit-wave4-report.md):
//  - 2DAImporter: ReadLine tab→space + lone-\r split (DataStream.cpp:107–145), raw
//    line[0] comment test, raw default-value line, Explode last-cell-absorbs +
//    trailing-empty pop (String.h:122–156).
//  - IDSImporter: base-0 strtosigned values (octal/hex/garbage→0, IDSImporter.cpp:41)
//    and valueOf as exact case-insensitive scan only — no wildcard fallbacks (:36–43).
//  - Actor.getSafeStat: negative/out-of-range StatIndex → 0 with ERROR log
//    (Actor.cpp:451–460, unsigned wrap guard).
//  - Game.isBeastKnown/setBeastKnown/getFormation: `>>> 0` unsigned guards
//    (Game.h:386–406).
//  - PCStatStruct.getHeaderForSlot: ieWordSigned header sign-extends 0xffff → -1
//    (PCStatStruct.cpp:167–178).
//  - IniSpawn.parsePointDef: sscanf partial match — orient absent stays -1 with
//    hasOrient=false (IniSpawn.cpp:141–150).
//  - KeyMap.initializeKeyMap: empty check on the RAW value before LTrim; LTrim/RTrim
//    trim only " \n\t\r" (KeyMap.cpp:52–54).
//  - MapReverb.obtainProfile: case-insensitive ResRef compare, NaN→0 strtof law
//    (MapReverb.cpp:85–90).
//  - WAVReader: RIFF signature is case-insensitive strnicmp (WAVReader.cpp:113–117).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { parse2da } from "../src/plugins/2DAImporter/2DAImporter.js";
import { parseIds } from "../src/plugins/IDSImporter/IDSImporter.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { Game } from "../src/core/Game.js";
import { PCStatsStruct } from "../src/core/Scriptable/PCStatStruct.js";
import { parsePointDef } from "../src/core/IniSpawn.js";
import { KeyMap } from "../src/core/KeyMap.js";
import { MapReverb, EFX_PROFILE_DUNGEON } from "../src/core/MapReverb.js";
import { parseWavHeader } from "../src/plugins/WAVReader/WAVReader.js";

// --- 2DA: read-line and explode laws -------------------------------------------

test("r1622 2da: tabs become spaces and lone \\r splits lines (DataStream ReadLine)", () => {
	const t = parse2da("2DA V1.0\n0\nC\tD\nROW\t1\t2\rOTHER 3 4", "t");
	assert.deepEqual(t.columns, ["C", "D"]); // tab exploded as a space
	assert.deepEqual(t.rows.get("ROW"), ["1", "2"]);
	assert.deepEqual(t.rows.get("OTHER"), ["3", "4"]); // lone \r terminated the row
});

test("r1622 2da: raw first char decides comments, default value is raw", () => {
	// A leading space makes the default-value line empty (no ltrim upstream).
	const t = parse2da("2DA V1.0\n 0\nA B\n#note\n/also note\nX 1 2", "t");
	assert.equal(t.defaultValue, "");
	assert.deepEqual(t.columns, ["A", "B"]);
	// '#' and '/' lines are comments (raw line[0]), so the only row is X.
	assert.equal(t.rowCount, 1);
	assert.deepEqual(t.rows.get("X"), ["1", "2"]);
});

test("r1622 2da: extra cells fold into the last column, one trailing empty popped", () => {
	const t = parse2da("2DA V1.0\n0\nA B\nROW 1 2 3 4", "t");
	// Explode with lim = colCount-1 = 1: the remainder lands in the last cell.
	assert.deepEqual(t.rows.get("ROW"), ["1", "2 3 4"]);
	const t2 = parse2da("2DA V1.0\n0\nA B\nROW 1  ", "t2");
	assert.deepEqual(t2.rows.get("ROW"), ["1"]); // single trailing empty popped
});

// --- IDS: base-0 values and exact valueOf ---------------------------------------

test("r1622 ids: values parse as base-0 strtol (octal, hex, garbage→0)", () => {
	const ids = parseIds("010 OCT\n0x10 HEX\n-0x10 NEGHEX\ngarbage JUNK\n5 FIVE", "t");
	assert.equal(ids.valueOf("OCT"), 8);
	assert.equal(ids.valueOf("HEX"), 16);
	assert.equal(ids.valueOf("NEGHEX"), -16);
	assert.equal(ids.valueOf("JUNK"), 0); // strtol garbage → 0, no throw
	assert.equal(ids.valueOf("FIVE"), 5);
});

test("r1622 ids: valueOf is an exact case-insensitive scan, no wildcard fallback", () => {
	const ids = parseIds("5 FIREBALL(R:OBJECT,I:0)", "t");
	assert.equal(ids.valueOf("fireball(r:object,i:0)"), 5); // case-insensitive, verbatim
	assert.equal(ids.valueOf("FIREBALL"), undefined); // no bare-name fallback
	assert.equal(ids.valueOf("FIREBALL*"), undefined); // no '*' wildcard fallback
	assert.equal(ids.valueOf("NOPE"), undefined);
});

// --- Actor / Game / PCStatStruct unsigned and sign guards ------------------------

test("r1622 actor: negative stat index → 0, not an unsigned-wrapped read", () => {
	const a = new Actor({});
	assert.equal(a.getSafeStat(-1), 0);
	assert.equal(a.getSafeStat(100000), 0);
	assert.equal(a.getStat(-5), 0);
});

test("r1622 game: negative indices fail the unsigned bound checks", () => {
	const g = new Game({});
	assert.equal(g.isBeastKnown(-1), false); // wraps huge upstream, fails bound
	g.setBeastKnown(-1); // must not throw or write
	assert.equal(g.isBeastKnown(-1), false);
	g.whichFormation = -1; // ieWord semantics: wraps to 65535 → > 4 → 0
	assert.equal(g.getFormation(), 0);
});

test("r1622 pcstats: quick-slot header is ieWordSigned (0xffff → -1)", () => {
	const pc = new PCStatsStruct();
	pc.QuickItemSlots[0] = 7;
	pc.QuickItemHeaders[0] = 0xffff;
	assert.equal(pc.getHeaderForSlot(7), -1);
	pc.QuickItemHeaders[0] = 0x0102;
	assert.equal(pc.getHeaderForSlot(7), 0x0102);
});

// --- IniSpawn / KeyMap / MapReverb / WAV ----------------------------------------

test("r1622 inispawn: parsePointDef partial match leaves orient unset", () => {
	const two = parsePointDef("[10,20]");
	assert.equal(two.point.x, 10);
	assert.equal(two.point.y, 20);
	assert.equal(two.orient, -1);
	assert.equal(two.hasOrient, false);
	const three = parsePointDef("[10.20:5]");
	assert.equal(three.orient, 5);
	assert.equal(three.hasOrient, true);
	assert.equal(parsePointDef("garbage"), null);
});

test("r1622 keymap: raw-value empty check precedes LTrim; trim set is \" \\n\\t\\r\" only", () => {
	const km = new KeyMap({
		loadTable: () => ({
			queryField: () => "",
			queryFieldSigned: () => 0,
			getRowIndex: () => -1,
		}),
		getIniLines: () => ["a=1", "spaces=   ", "empty="],
	});
	assert.equal(km.initializeKeyMap("x.ini", "x.ini"), true);
	// "a=1" registers under both "1" and "a".
	assert.equal(km.keymap.get("1")?.key, 49);
	// "spaces=   " — raw value non-empty so the line is NOT skipped; LTrim leaves ""
	// and the function key is charCodeAt(0)||0 = 0 (KeyMap.cpp:53,63).
	assert.equal(km.keymap.get("")?.key, 0);
	// "empty=" — raw value empty → line skipped (KeyMap.cpp:53); no second "" entry.
	assert.equal(km.keymap.get("empty"), null);
});

test("r1622 mapreverb: obtainProfile compares resrefs case-insensitively", () => {
	const loadTable = () => ({
		getRowCount: () => 1,
		getRowName: () => "AR0601",
		queryFieldUnsigned: () => EFX_PROFILE_DUNGEON,
	});
	assert.equal(MapReverb.obtainProfile("ar0601", loadTable), EFX_PROFILE_DUNGEON);
	assert.equal(MapReverb.obtainProfile("AR0601", loadTable), EFX_PROFILE_DUNGEON);
	assert.equal(MapReverb.obtainProfile("ar9999", loadTable), 0); // no match → configValue 0
});

test("r1622 wav: RIFF signature match is case-insensitive", () => {
	// Minimal RIFF/WAVE header with a lowercase "riff" fourcc.
	const buf = new Uint8Array(44);
	const dv = new DataView(buf.buffer);
	buf.set([0x72, 0x69, 0x66, 0x66], 0); // "riff"
	dv.setUint32(4, 36, true);
	buf.set([0x57, 0x41, 0x56, 0x45], 8); // "WAVE"
	buf.set([0x66, 0x6d, 0x74, 0x20], 12); // "fmt "
	dv.setUint32(16, 16, true);
	dv.setUint16(20, 1, true); // PCM
	dv.setUint16(22, 1, true); // mono
	dv.setUint32(24, 8000, true);
	dv.setUint32(28, 8000, true);
	dv.setUint16(32, 1, true);
	dv.setUint16(34, 8, true);
	buf.set([0x64, 0x61, 0x74, 0x61], 36); // "data"
	dv.setUint32(40, 0, true);
	const wav = parseWavHeader(buf);
	assert.equal(wav.channels, 1);
	assert.equal(wav.sampleRate, 8000);
});
