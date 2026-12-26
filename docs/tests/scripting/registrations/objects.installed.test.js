// SPDX-License-Identifier: GPL-2.0-or-later
// The "Base" column of docs/engine/mechanics/scripting/registrations/objects.md, derived from the
// three installed EE sets rather than quoted from an earlier census:
//  - the column means "this registration wins at least one linked slot in that installation"
//    (page intro), and SetupObjects (GameScript.cpp:1503–1533) walks the OBJECT.IDS pair list
//    **backwards**: the last spelling of a number claims the slot, later spellings collide;
//  - FindLink (GameScript.cpp:1285–1298) compares the spelled name against the first
//    registration whose name it starts, case-insensitively, in declaration order — and the
//    declaration arrays are alphabetical, so a name sorts before its own extensions.
// B = BG:EE, S = BG2:EE, I = IWD:EE (`All` = all four, `EE` = the three EEs). The D (demo) limb
// is not pinned: the demo ships as an ISO and has no unpacked chitin.key here.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { initializeIEScript } from "../../../../packages/engine/src/core/GameScript/ScriptTables.js";
import { Table } from "../../../../packages/engine/src/core/Table.js";
import { RES } from "../../../../packages/engine/src/GUIScripts/ieRestype.js";
import { openBifArchive } from "../../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import { parseIds } from "../../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";
import { mechanics } from "../../chapters.js";

/** The three installed EE sets, by the letter the page's Base column uses. */
const INSTALLS = [
	["B", "../../../../_blobs_/Baldur's Gate Enhanced Edition/"],
	["S", "../../../../_blobs_/Baldur's Gate II Enhanced Edition/"],
	["I", "../../../../_blobs_/Icewind Dale Enhanced Edition/"],
];

/** An install that is not on this machine is left out, never failed. */
const present = (root) => existsSync(fileURLToPath(new URL(`${root}chitin.key`, import.meta.url)));
const installed = INSTALLS.filter(([, root]) => present(root));
const needsBG2EE = { skip: present(INSTALLS[1][1]) ? false : "BG2:EE is not installed" };

/** One install's OBJECT.IDS text: KEY → BIFF entry, read lazily and closed again. */
async function readObjectIds(root) {
	const fs = new NodeFilesystem(fileURLToPath(new URL(root, import.meta.url)));
	const file = await fs.open("chitin.key");
	const key = await parseChitinKey(file).finally(() => file.close());
	const entry = key.lookup("OBJECT", RES.RES_IDS);
	assert.ok(entry, `OBJECT.IDS exists in ${root}`);
	const { bifIndex } = splitLocator(entry.locator);
	const archive = await openBifArchive(await fs.open(key.bifs[bifIndex].name), { lazy: true });
	try {
		return new TextDecoder().decode(await archive.getEntry(entry.locator));
	} finally {
		await archive.close();
	}
}

/** The page's object-filter rows: name, link line, handler, three classic cells and Base. */
const page = readFileSync(new URL("scripting/registrations/objects.md", mechanics), "utf8");
const rows = page
	.split("\n")
	.filter((line) => /^\|\s*[a-z0-9]+\s*\|\s*\d+\s*\|/.test(line))
	.map((line) =>
		line
			.split("|")
			.slice(1, -1)
			.map((cell) => cell.trim()),
	)
	.filter((cells) => cells.length === 7)
	.map(([name, , , , , , base]) => ({ name, base }));
const registry = rows.map((row) => row.name).sort();

/** FindLink: the first alphabetical registration the spelling starts (`strnicmp(name, token, len)`). */
function resolve(symbol) {
	const token = String(symbol).split("(")[0].toLowerCase();
	return registry.find((name) => name.startsWith(token)) ?? null;
}

/** SetupObjects: walk the pair list backwards; the first claim on a slot wins, later ones collide. */
function winnersOf(ids) {
	const entries = parseIds(ids, "object").entries;
	const won = new Map();
	for (let i = entries.length - 1; i >= 0; i--) {
		const { symbol, value } = entries[i];
		const id = value & 0x3fff;
		if (id < 0 || id >= 256 || won.has(id)) continue;
		const registration = resolve(symbol);
		if (registration) won.set(id, registration);
	}
	return { entries, won };
}

const says = (base, letter) =>
	base === "All" || (base === "EE" ? letter !== "D" : base.includes(letter));

test("the Base column's B/S/I limbs are the installed OBJECT.IDS winner sets", {
	skip: installed.length ? false : "no Enhanced Edition is installed",
}, async (t) => {
	for (const [letter, root] of INSTALLS)
		if (!present(root)) t.diagnostic(`${letter} is not installed; its limb is not checked`);
	assert.equal(rows.length, 139);
	const totals = [];
	for (const [letter, root] of installed) {
		const { entries, won } = winnersOf(await readObjectIds(root));
		totals.push([
			letter,
			entries.length,
			new Set(entries.map((e) => e.value & 0x3fff)).size,
			won.size,
		]);
		const winnerNames = new Set(won.values());
		const wrong = rows.filter((row) => says(row.base, letter) !== winnerNames.has(row.name));
		assert.deepEqual(
			wrong.map((row) => `${row.name} (page ${row.base})`),
			[],
			`${letter}: every row's Base cell matches the installed winners`,
		);
	}
	// The index row's census, one limb per installed set: names / in-range slots / linked slots.
	const census = [
		["B", 117, 115, 115],
		["S", 117, 115, 115],
		["I", 94, 94, 94],
	];
	assert.deepEqual(
		totals,
		census.filter(([letter]) => installed.some(([name]) => name === letter)),
	);
});

test(
	"a duplicated number is claimed by the later spelling: the eigth* typos lose their slots",
	needsBG2EE,
	async () => {
		const { entries, won } = winnersOf(await readObjectIds(INSTALLS[1][1]));
		const at = (value) =>
			entries.map((entry, i) => [i, entry]).filter(([, e]) => (e.value & 0x3fff) === value);
		assert.deepEqual(
			at(57).map(([i, e]) => [i, e.symbol]),
			[
				[57, "eigthnearestenemyoftype"],
				[58, "eighthnearestenemyoftype"],
			],
		);
		assert.equal(
			won.get(57),
			"eighthnearestenemyoftype",
			"the later, corrected spelling owns slot 57",
		);
		assert.deepEqual(
			at(67).map(([, e]) => e.symbol),
			["eigthnearestmygroupoftype", "eighthnearestmygroupoftype"],
		);
		assert.equal(won.get(67), "eighthnearestmygroupoftype");
	},
);

test("the port's linker binds the same slots in BG2:EE", needsBG2EE, async () => {
	const ids = await readObjectIds(INSTALLS[1][1]);
	const { won } = winnersOf(ids);
	const symbols = new Map([
		["trigger", parseIds("IDS\n1 X()", "trigger")],
		["action", parseIds("IDS\n1 X()", "action")],
		["object", parseIds(ids, "object")],
		["instant", parseIds("IDS\n1 I()", "instant")],
	]);
	const layout = `2DA V1.0
0
 DATA 1 2
OBJECT_IDS_COUNT 2 race gender
MAX_OBJECT_NESTING 2
EXTRA_PARAMETERS_COUNT 1`;
	const logs = [];
	const { matching } = initializeIEScript({
		loadSymbol: (name) => symbols.get(name),
		loadTable: () => new Table(layout),
		links: {},
		log: (level, message) => logs.push(String(message)),
	});
	const bound = [...matching.objects.entries()].filter(([, fn]) => fn).map(([id]) => id);
	assert.deepEqual(
		bound.sort((a, b) => a - b),
		[...won.keys()].sort((a, b) => a - b),
	);
	assert.equal(bound.length, 115);
	// Every duplicate pair in the shipped file is a synonym pair (both eigth* spellings call
	// EighthNearestEnemyOfType), so the installed data cannot show which spelling won; the
	// direction is pinned synthetically below and the page says so.
	assert.deepEqual(
		logs.filter((message) => message.includes("collision")),
		[],
	);
});

test("a later spelling owns the slot: the port walks the pair list backwards (GameScript.cpp:1503–1533)", () => {
	// Two spellings of number 9, bound to different handlers: only the reverse walk keeps the
	// second, so the assertion fails if the walk is forward.
	const first = () => "first";
	const second = () => "second";
	const symbols = new Map([
		["trigger", parseIds("IDS\n1 X()", "trigger")],
		["action", parseIds("IDS\n1 X()", "action")],
		["object", parseIds("IDS\n9 First()\n9 Second()", "object")],
		["instant", parseIds("IDS\n1 I()", "instant")],
	]);
	const layout = `2DA V1.0
0
 DATA 1 2
OBJECT_IDS_COUNT 1 myself
MAX_OBJECT_NESTING 1`;
	const logs = [];
	const { matching } = initializeIEScript({
		loadSymbol: (name) => symbols.get(name),
		loadTable: () => new Table(layout),
		links: {
			objects: [
				["first", first],
				["second", second],
			],
		},
		log: (level, message) => logs.push(String(message)),
	});
	assert.equal(matching.objects[9], second, "the last spelling of a number claims the slot");
});
