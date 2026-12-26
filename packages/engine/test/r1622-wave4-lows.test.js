// r1622 wave-4 low-severity sweep — pins for the fixes verified against the GemRB
// oracle this round (full ledger: grb-tmp/all-audit-findings.md, report:
// docs/engine/archive/audits/audit-wave4-report.md):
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
//    hasOrient=false (IniSpawn.cpp:141–150), including a space before the ':' (SAVE-2).
//  - KeyMap.initializeKeyMap: empty check on the RAW value before LTrim; LTrim/RTrim
//    trim only " \n\t\r" (KeyMap.cpp:52–54).
//  - MapReverb.obtainProfile: case-insensitive ResRef compare, NaN→0 strtof law
//    (MapReverb.cpp:85–90).
//  - WAVReader: RIFF signature is case-insensitive strnicmp (WAVReader.cpp:113–117).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { parse2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { parseWavHeader } from "@gemrb-js/formats/plugins/WAVReader/WAVReader.js";
import { Game } from "../src/core/Game.js";
import { parsePointDef } from "../src/core/IniSpawn.js";
import { KeyMap } from "../src/core/KeyMap.js";
import { EFX_PROFILE_DUNGEON, MapReverb } from "../src/core/MapReverb.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { PCStatsStruct } from "../src/core/Scriptable/PCStatStruct.js";
import { IE } from "../src/index.js";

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

test("r2026 inispawn: a space before ':' fails sscanf's literal and leaves orient at -1", () => {
	// SAVE-2 (2026-12-14): `sscanf("[%d%*[,.]%d:%d]")` (IniSpawn.cpp:143) skips whitespace only
	// inside a `%d`, so the literal ':' cannot match a space; the fallback
	// `sscanf("[%d%*[,.]%d]")` (:144) then reports two conversions and its caller keeps the
	// `orient = -1` it initialised (:167). Compiled check: `[10,20 : 5] first=2 (10,20,-1)`.
	const spaced = parsePointDef("[10,20 : 5]");
	assert.deepEqual([spaced.point.x, spaced.point.y], [10, 20]);
	assert.equal(spaced.orient, -1, "the trailing 5 is not an orientation");
	assert.equal(spaced.hasOrient, false);
	// The whitespace a `%d` itself consumes is still accepted, and a trailing space after the
	// second number (no ':' at all) leaves the two-conversion match in place.
	assert.equal(parsePointDef("[10,20:5]").orient, 5);
	assert.equal(parsePointDef("[10,20 ]").orient, -1);
});

test('r1622 keymap: raw-value empty check precedes LTrim; trim set is " \\n\\t\\r" only', () => {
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

// --- r1622 deferred-fix pins: ST-3 clamp mutation, GC-10 IniSpawn INI ctor, ST-6 profs ---

import { IniSpawn } from "../src/core/IniSpawn.js";
import { prepareLevelUpActor } from "../src/core/LevelUp.js";
import { applyMaximumValues, MAXIMUM_VALUES } from "../src/core/Scriptable/Actor.js";

test("r1622 ST-3: applyMaximumValues applies the InitActorTables clamp (Actor.cpp:1772–1781)", () => {
	applyMaximumValues({ maximumAbility: 25, reverseToHit: true });
	assert.equal(MAXIMUM_VALUES[IE.IE_STR], 25);
	assert.equal(MAXIMUM_VALUES[IE.IE_ARMORCLASS], 20); // ReverseToHit
	applyMaximumValues({ maximumAbility: 18, reverseToHit: false });
	assert.equal(MAXIMUM_VALUES[IE.IE_WIS], 18);
	assert.equal(MAXIMUM_VALUES[IE.IE_ARMORCLASS], 199); // iwd2
	applyMaximumValues({ maximumAbility: 25, reverseToHit: true }); // restore for other tests
});

test("r1622 GC-10: IniSpawn ctor without INI uses dictionary defaults (IniSpawn.cpp:48,58,75)", () => {
	const ini = new IniSpawn(null, "AR0602", {});
	assert.equal(ini.detail_level, 0); // "Detail Level" default 0, was hardcoded 2
	assert.equal(ini.NamelessState, 36); // INI default 36, was hardcoded 35
	assert.equal(ini.NamelessSpawnArea, "AR0602");
});

test("r1622 GC-10: IniSpawn::IniSpawn (IniSpawn.cpp:51–120) loads the area INI", () => {
	const fakeIni = {
		getKeyAsString: (tag, key, def) =>
			({ "nameless.destare": "AR9999", "nameless.point": "[100.200]", "nameless.state": "35" })[
				`${tag}.${key}`
			] ?? def,
		getKeyAsInt: (tag, key, def) => (tag === "nameless" && key === "state" ? 35 : def),
		find: () => null,
	};
	const ini = new IniSpawn(null, "AR0602", { openIni: () => fakeIni });
	assert.equal(ini.NamelessSpawnArea, "AR9999");
	assert.equal(ini.NamelessSpawnPoint.x, 100);
	assert.equal(ini.NamelessSpawnPoint.y, 200);
	assert.equal(ini.NamelessState, 35);
});

test("r1622 ST-6: profPoints follow the full LUProfsSelection law (:184–218)", () => {
	// single class fighter, level 3 → 4, profs RATE=4, FIRST_LEVEL=4
	// profs RATE/FIRST_LEVEL are read with GetValue(..., GTV_INT) — the signed reader
	// (LUProfsSelection.py:187,191; one shared home since r2128).
	const profs = {
		getColumnIndex: (c) => (c === "RATE" ? 0 : c === "FIRST_LEVEL" ? 1 : -1),
		getRowIndex: (name) => (name === "FIGHTER" ? 0 : -1),
		queryFieldSigned: (row, col) => (col === 0 ? 4 : 4),
		queryFieldUnsigned: (row, col) => (col === 0 ? 4 : 4),
	};
	// xplevel.2da stub: fighter thresholds 0/2000/.../ column i = level i+1 threshold
	const xplevel = {
		getRowIndex: (name) => (name === "FIGHTER" ? 0 : -1),
		getColumnCount: () => 20,
		queryFieldSigned: (row, i) => i * 2000,
	};
	const gameData = { loadTable: (n) => (n === "profs" ? profs : n === "xplevel" ? xplevel : null) };
	const tables = { id2ClassName: { 1: "FIGHTER" } };
	const actor = new Actor({});
	actor.setBase(IE.IE_CLASS, 1);
	actor.setBase(IE.IE_LEVEL, 3);
	actor.setBase(IE.IE_XP, 8000); // level 4 threshold = 4*2000
	const prep = prepareLevelUpActor(actor, gameData, tables, { noTables: true });
	assert.ok(prep.ok, prep.reason);
	// single class: floor(4/4) - floor(3/4) = 1 - 0 = 1
	assert.equal(prep.profPoints, 1);
	// chargen start (sum(level1)==0) grants FIRST_LEVEL instead of the rate diff
	const fresh = new Actor({});
	fresh.setBase(IE.IE_CLASS, 1);
	fresh.setBase(IE.IE_XP, 100);
	const gen = prepareLevelUpActor(fresh, gameData, tables, { noTables: true });
	assert.ok(gen.ok, gen.reason);
	assert.equal(gen.profPoints, 4); // FIRST_LEVEL=4, floor(1/4)-floor(0/4)=0
});

// --- r1622b pins: FA-6 power-word stun iwd2, ST-10 avatar table laws ---

import { parseAvatarTables } from "../src/core/Avatars.js";

test("r1622 ST-10: avatar rows use table defaults, ieByte clamps, junk row name → 0", () => {
	const rows = parseAvatarTables({
		avatarsText:
			"2DA V1.0\n*\nP1 P2 P3 P4 TYPE CIRCLE PAL SIZE\n0x6000 A B C D 300 300 1 S\njunk X\n",
	});
	// junk row name → strtounsigned junk → 0, row kept (CharAnimations.cpp:63)
	const zero = rows.find((r) => r.animId === 0);
	assert.ok(zero, "junk row kept as animId 0");
	// missing cells → table default "*"; animType/circleSize clamped to ieByte
	const r6000 = rows.find((r) => r.animId === 0x6000);
	assert.equal(r6000.animType, 300 & 0xff);
	assert.equal(r6000.circleSize, 300 & 0xff);
	assert.equal(r6000.prefixes[0], "A");
	assert.equal(zero.prefixes[0], "X");
	assert.equal(zero.prefixes[1], "*"); // missing → default
});

// r1622 FA-6 (power-word stun iwd2, FXOpcodes.cpp:2377–2400) is pinned in
// fxopcodes.test.js ("power-word stun iwd2 Parameter2==2").
