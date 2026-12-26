// SPDX-License-Identifier: GPL-2.0-or-later
// Installed-data census for characters/character-creation.md: which creation tables each
// shipped install carries and which GemRB supplies from its own overlay, then the literal
// cells the page's laws read — GUICG8.py:18–46 (race window), GUICG4.py:34–69 (CalcLimits,
// the "raise … where applicable" guards), GUICG2.py:140–172 (SetClass/STARTXP) and
// Game.cpp:393–441 (InitActorPos -> start/startpos/startare).
//
// The arithmetic is pinned in character-creation.test.js with synthetic tables; this file
// checks that the shipped tables have the shape the laws assume, because a table that is
// absent or one column different makes the same code silently wrong.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { getAbilityLimits, getStartingXP } from "../../../packages/engine/src/core/CharGen.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/index.js";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const INSTALLS = [
	["BG2:EE", "../../../_blobs_/Baldur's Gate II Enhanced Edition/"],
	["BG:EE", "../../../_blobs_/Baldur's Gate Enhanced Edition/"],
	["IWD:EE", "../../../_blobs_/Icewind Dale Enhanced Edition/"],
	["BG2 demo", "../../../_blobs_/bg2-demo/game/"],
].filter(([label]) => label !== "BG2 demo" || process.env.GRB_TEST_DATA === "1"); // the demo runs only under `npm run test:demo`
const TABLES = [
	"abracerq",
	"abclasrq",
	"abracead",
	"abclsmod",
	"clskills",
	"strtgold",
	"start",
	"startare",
	"startpos",
	"racetext",
	"clsrcreq",
	"alignmnt",
];

/** Read one KEY entry's bytes (KEYImporter directory walk), or null. */
async function readEntry(fs, key, resRef) {
	const row = key.lookup(resRef, SClassID.IE_2DA_CLASS_ID);
	if (!row) return null;
	const { bifIndex, entryIndex } = splitLocator(row.locator);
	const file = await fs.open(key.bifs[bifIndex].name);
	try {
		const head = await file.read(0, 20);
		const dv = new DataView(head.buffer, head.byteOffset, head.byteLength);
		// Hoisted before any further await: the handle may reuse the head buffer.
		const ordinaryCount = dv.getUint32(8, true);
		const directoryAt = dv.getUint32(16, true);
		const table = await file.read(directoryAt, ordinaryCount * 16);
		const tv = new DataView(table.buffer, table.byteOffset, table.byteLength);
		for (let i = 0; i < ordinaryCount; i++) {
			const at = i * 16;
			if ((tv.getUint32(at, true) & 0x3fff) !== entryIndex) continue;
			const bytes = await file.read(tv.getUint32(at + 4, true), tv.getUint32(at + 8, true));
			return new TextDecoder("windows-1252").decode(bytes);
		}
		return null;
	} finally {
		await file.close();
	}
}

/** One install: `fromKey[name]` is true when the KEY holds it, `table(name)` the parsed table. */
async function openInstall(root) {
	const fs = new NodeFilesystem(fileURLToPath(new URL(root, import.meta.url)));
	if (!existsSync(fileURLToPath(new URL("chitin.key", new URL(root, import.meta.url)))))
		return null;
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	const fromKey = new Map();
	const parsed = new Map();
	for (const name of TABLES) {
		const text = await readEntry(fs, key, name);
		fromKey.set(name, Boolean(text));
		// Boot order: the game's KEY first, then GemRB's own unhardcoded overlay.
		const source = text ?? UNHARDCODED_BG2EE[`${name}.2da`] ?? null;
		parsed.set(name, source ? new Table(source, name) : null);
	}
	return { fromKey, table: (name) => parsed.get(name) ?? null };
}

let cache = null;
const installs = () => {
	cache ??= Promise.all(INSTALLS.map(async ([label, root]) => [label, await openInstall(root)]));
	return cache;
};
const dataOf = (install) => ({ loadTable: (name) => install.table(name) });

test("the installs split the page's tables between the KEY and GemRB's overlay", async () => {
	const loaded = await installs();
	const seen = new Map(loaded);
	const ee = ["BG2:EE", "BG:EE", "IWD:EE"];
	for (const label of ee) {
		const install = seen.get(label);
		if (!install) continue;
		// The game's own numbers: ability requirements/modifiers, gold, the start position.
		for (const name of ["abracerq", "abclasrq", "abracead", "strtgold", "startare", "startpos"]) {
			assert.equal(install.fromKey.get(name), true, `${label} KEY is missing ${name}`);
		}
		// GemRB's overlay, not the game: CommonTables.py:28 loads "racetext", and
		// GUICG2.py:146/154 reads STARTXP from GemRB's clskills; start.2da is GemRB's too.
		for (const name of ["clskills", "start"]) {
			assert.equal(install.fromKey.get(name), false, `${label} unexpectedly ships ${name}`);
			assert.ok(install.table(name), `${label} lost the ${name} overlay`);
		}
	}
	// The 2000 demo is the thin install: no racetext, clsrcreq, hpclass, lunumab, abclsmod,
	// clskills or start — the last two still answer from the overlay, the rest cannot.
	const demo = seen.get("BG2 demo");
	if (demo) {
		for (const name of ["racetext", "clsrcreq", "abclsmod", "clskills", "start"]) {
			assert.equal(demo.fromKey.get(name), false, `demo unexpectedly ships ${name}`);
		}
		assert.equal(demo.table("abracerq") != null, true);
		assert.equal(demo.table("racetext"), null);
	}
});

test("every EE race table describes seven races, and the class grid names them", async () => {
	const loaded = await installs();
	for (const [label, install] of loaded) {
		if (!install) continue;
		const races = install.table("racetext");
		if (!races) {
			assert.equal(label, "BG2 demo"); // the one install without it
			continue;
		}
		// GUICG8.py:31 breaks when GetControl(i) is missing, so the button count is the CHU's,
		// not the table's: the table carries vampire/tiefling rows with no description
		// (DESCSTR -1) and GUICG8 numbers the visible ones 2..8 with Back at 10.
		let described = 0;
		for (let i = 0; i < races.getRowCount(); i++)
			if (races.queryFieldSigned(i, 2) !== -1) described++;
		assert.equal(described, 7, `${label} racetext describes ${described} races`);
		const req = install.table("clsrcreq");
		if (!req) continue;
		const columns = [];
		for (let c = 0; c < req.getColumnCount(); c++) columns.push(req.getColumnName(c));
		assert.deepEqual(columns, [
			"HUMAN",
			"ELF",
			"HALF_ELF",
			"DWARF",
			"HALFLING",
			"GNOME",
			"HALFORC",
		]);
		const classes = install.table("abclasrq");
		assert.ok(classes.getRowIndex("FIGHTER") >= 0);
		assert.ok(classes.getRowIndex("CAVALIER") >= 0, "a kit row is required by GUICG4.py:52");
		assert.ok(classes.getRowIndex("FIGHTER_MAGE") >= 0, "a multiclass row is required too");
		const aligns = install.table("alignmnt");
		if (aligns) assert.equal(aligns.getColumnCount(), 9);
	}
});

test("the shipped ability cells give the page's documented limits", async () => {
	const loaded = new Map(await installs());
	const install = loaded.get("BG2:EE");
	if (!install) return;
	const data = dataOf(install);
	// CalcLimits (GUICG4.py:34–69): min = max(3, race min, class/kit min), max = max(18, race
	// max) + racial + class modifier, clamped to 1..25. Every cell below is the shipped one.
	const limits = (index, race, cls, kit) =>
		getAbilityLimits(data, index, { raceName: race, className: cls, kitName: kit });
	assert.deepEqual(limits(0, "HUMAN", "FIGHTER"), { minimum: 9, maximum: 18, add: 0 });
	assert.deepEqual(limits(1, "ELF", "MAGE"), { minimum: 7, maximum: 19, add: 1 }); // race 6, elf +1 DEX
	assert.deepEqual(limits(5, "DWARF", "PALADIN"), { minimum: 15, maximum: 16, add: -2 }); // CHR 17, -2
	assert.deepEqual(limits(3, "HALFORC", "MAGE"), { minimum: 7, maximum: 16, add: -2 }); // race 6, mage 9
	assert.deepEqual(limits(1, "HALFLING", "THIEF"), { minimum: 10, maximum: 19, add: 1 }); // race 7, class 9
	// A kit row: CAVALIER 17 CHR, no racial modifier for a human.
	assert.deepEqual(limits(5, "HUMAN", "PALADIN", "CAVALIER"), { minimum: 17, maximum: 18, add: 0 });
});

test("a race maximum below 18 is ignored — the demo's table is the only place it bites", async () => {
	const loaded = new Map(await installs());
	const demo = loaded.get("BG2 demo");
	if (!demo) return;
	const data = dataOf(demo);
	// The demo's abracerq is not the shipping one: DWARF MAX_DEX and MAX_CHR are 17 and
	// HALFLING MAX_WIS is 17, while its abracead is the older flat set (DWARF 0,0,1,0,0,-1;
	// HALFLING -1,1,0,0,0,0). CalcLimits only raises (`if tmp > Maximum`, GUICG4.py:46–48),
	// so a 17 never lowers the 18 start — the guard is what keeps the table's own 17 out.
	const limits = (index, race, cls) =>
		getAbilityLimits(data, index, { raceName: race, className: cls });
	// DWARF CHR: 3 + the demo's -1, and the max is 18 - 1, not the table's 17 - 1.
	assert.deepEqual(limits(5, "DWARF", "FIGHTER"), { minimum: 2, maximum: 17, add: -1 });
	// HALFLING DEX: race 7 and class 9, +1.
	assert.deepEqual(limits(1, "HALFLING", "THIEF"), { minimum: 10, maximum: 19, add: 1 });
	// DWARF STR: the race minimum 8 and the fighter 9 both raise it.
	assert.deepEqual(limits(0, "DWARF", "FIGHTER"), { minimum: 9, maximum: 18, add: 0 });
});

test("clskills gives 89,000 SoA / 2,500,000 ToB and barbarians read the fighter row", async () => {
	const loaded = new Map(await installs());
	const install = loaded.get("BG2:EE");
	if (!install) return;
	const data = dataOf(install);
	assert.equal(getStartingXP(data, "FIGHTER"), 89000);
	assert.equal(getStartingXP(data, "FIGHTER", { isTOB: true }), 2500000);
	assert.equal(getStartingXP(data, "MAGE"), 89000);
	assert.equal(getStartingXP(data, "BARBARIAN"), 89000); // GUICG2.py:141–142
	assert.equal(getStartingXP(data, "FIGHTER", { isBGT: true }), 0);
	assert.equal(getStartingXP(data, "FIGHTER", { hasCA: true }), 100);
	// The game's own startare carries the same two numbers as START_XP/START_XP_CAP and
	// START_MP_XP; GemRB reads clskills, but an install whose numbers disagreed would be a
	// data bug the chargen would never show.
	const startare = install.table("startare");
	const cell = (row) => startare.queryFieldSigned(startare.getRowIndex(row), 0);
	assert.equal(cell("START_XP"), 89000);
	assert.equal(cell("START_MP_XP"), 2500000);
	assert.equal(cell("START_XP_CAP"), 8000000);
});

test("strtgold's four cells, and the monk/sorcerer rows BG2 was missing", async () => {
	const loaded = new Map(await installs());
	const install = loaded.get("BG2:EE");
	if (!install) return;
	const gold = install.table("strtgold");
	const row = (name) => [
		gold.queryFieldSigned(name, "SIDES"),
		gold.queryFieldSigned(name, "ROLLS"),
		gold.queryFieldSigned(name, "MODIFIER"),
		gold.queryFieldSigned(name, "MULTIPLIER"),
	];
	// CharGenEnd.py:56–71 rolls Roll(ROLLS, SIDES, MODIFIER) * MULTIPLIER; the table's column
	// order is SIDES, ROLLS, MODIFIER, MULTIPLIER, so reading it positionally inverts the die.
	assert.deepEqual(row("FIGHTER"), [4, 5, 0, 10]);
	assert.deepEqual(row("MAGE"), [4, 1, 1, 10]);
	// The monk->fighter / sorcerer->mage substitution is a classic-BG2 workaround for a zero
	// MULTIPLIER; BG2:EE ships both rows with a multiplier, so the branch is dead on this data.
	assert.deepEqual(row("MONK"), [4, 1, 1, 10]);
	assert.deepEqual(row("SORCERER"), [4, 1, 1, 10]);
});

test("InitActorPos puts party slot 1 in AR0602 at (3741, 2801) facing 0", async () => {
	const loaded = new Map(await installs());
	for (const label of ["BG2:EE", "BG2 demo"]) {
		const install = loaded.get(label);
		if (!install) continue;
		// Game.cpp:414–436: start.2da's NORMAL row names the startpos rows and the startare
		// row; startpos is read at column InParty-1; startare's column 0 is the resref.
		const start = install.table("start");
		const pos = install.table("startpos");
		const are = install.table("startare");
		const ip = 0; // InParty 1
		const x = pos.queryFieldSigned(pos.getRowIndex(start.queryField("NORMAL", "XPOS")), ip);
		const y = pos.queryFieldSigned(pos.getRowIndex(start.queryField("NORMAL", "YPOS")), ip);
		const area = are.queryField(are.getRowIndex(start.queryField("NORMAL", "AREA")), 0);
		assert.deepEqual([x, y, area], [3741, 2801, "AR0602"], `${label} moved the start`);
		// The ROT cell is "*", which is no startpos row at all: the orientation comes from the
		// table default 0, not from a shipped rotation.
		assert.equal(start.queryField("NORMAL", "ROT"), "*");
		assert.equal(pos.queryFieldSigned(pos.getRowIndex("*"), ip), 0);
	}
});
