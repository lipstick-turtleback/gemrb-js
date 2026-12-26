// SPDX-License-Identifier: GPL-2.0-or-later
// The coverage table of docs/engine/mechanics/scripting/registrations.md ("Coverage and
// limitations"), re-measured from the four installed data sets rather than quoted:
//  - rows = non-comment symbol pairs in the shipped ACTION/TRIGGER/OBJECT.IDS;
//  - slots = distinct indexes after the trigger mask of GameScript.cpp:1401–1403
//    (`i &= 0x3fff`), first spelling of a number winning (:1409–1413);
//  - linked = slots below MAX_ACTIONS/MAX_TRIGGERS/MAX_OBJECTS whose port handler is a
//    function (ScriptTables.js:312–470 mirrors SetupActions/Triggers/Objects,
//    GameScript.cpp:1483–1553 / :1394–1482 / :1527–1555).
// The table's "GemRB linked" cell counts upstream's own links; the port adds four no-op
// actions (ActionLinks.js:823–849), which the page states in the bullet below the table as
// "385 action slots per EE set". Both numbers are asserted here, so the two readings of
// one column cannot drift apart.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { initializeIEScript } from "../../../packages/engine/src/core/GameScript/ScriptTables.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { RES } from "../../../packages/engine/src/GUIScripts/ieRestype.js";
import { openBifArchive } from "../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import { parseIds } from "../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";
import { mechanics } from "../chapters.js";

const LAYOUT = `2DA V1.0
0
 DATA 1 2
OBJECT_IDS_COUNT 2 race gender
MAX_OBJECT_NESTING 2
EXTRA_PARAMETERS_COUNT 1`;
const LIMIT = { action: 500, trigger: 300, object: 256 };
/**
 * Action ids the port adds on top of upstream's table (ActionLinks.js). Only 471
 * (`PlaySoundThroughVoice`, upstream leaves action 471 unbound) is an addition as of r2126:
 * 390 `DisableAI`, 406 `ContinueGame` and 470 `WaitForVoiceChannel` used to be bound as silent
 * no-ops and are now unbound, so the dispatcher's own unknown-action arm answers them like the
 * oracle does (PARTY-AI-ACTIONS-2).
 */
const PORT_EXTRAS = [471];

const INSTALLS = [
	[
		"BG2 demo",
		"../../../_blobs_/bg2-demo/game/",
		{ action: [323, 305, 301], trigger: [202, 198, 198], object: [70, 70, 70] },
	],
	[
		"BG:EE",
		"../../../_blobs_/Baldur's Gate Enhanced Edition/",
		{ action: [451, 405, 384], trigger: [263, 250, 244], object: [117, 115, 115] },
	],
	[
		"BG2:EE",
		"../../../_blobs_/Baldur's Gate II Enhanced Edition/",
		{ action: [451, 405, 384], trigger: [263, 250, 244], object: [117, 115, 115] },
	],
	[
		"IWD:EE",
		"../../../_blobs_/Icewind Dale Enhanced Edition/",
		{ action: [451, 405, 384], trigger: [263, 250, 244], object: [94, 94, 94] },
	],
];

/** The page's own table, so a re-measurement and the prose cannot disagree silently. */
function pageRows() {
	const page = readFileSync(new URL("scripting/registrations.md", mechanics), "utf8");
	const rows = new Map();
	for (const line of page.split("\n")) {
		const cells = line.split("|").map((cell) => cell.trim());
		const match = /^(BG2 demo|BG:EE|BG2:EE|IWD:EE)$/.exec(cells[1] ?? "");
		if (!match) continue;
		const triple = (cell) => cell.split("/").map((part) => Number(part.trim()));
		rows.set(match[1], {
			action: triple(cells[2]),
			trigger: triple(cells[3]),
			object: triple(cells[4]),
		});
	}
	return rows;
}

async function readIds(fs, key, resRef) {
	const entry = key.lookup(resRef, RES.RES_IDS);
	if (!entry) return null;
	const { bifIndex } = splitLocator(entry.locator);
	const archive = await openBifArchive(await fs.open(key.bifs[bifIndex].name), { lazy: true });
	try {
		return new TextDecoder().decode(await archive.getEntry(entry.locator));
	} finally {
		await archive.close();
	}
}

function surface(kind, text) {
	let rows = 0;
	const slots = new Map();
	for (const line of text.split(/\r?\n/)) {
		const match = /^\s*(0[xX][0-9a-fA-F]+|\d+)\s+(\S+)/.exec(line);
		if (!match) continue;
		rows++;
		const raw = Number.parseInt(match[1], match[1].startsWith("0x") ? 16 : 10);
		const id = kind === "trigger" ? raw & 0x3fff : raw;
		// GameScript.cpp:1409–1413 — the first spelling of a number keeps the slot.
		if (!slots.has(id)) slots.set(id, match[2]);
	}
	return { rows, slots };
}

async function measure(root) {
	const fs = new NodeFilesystem(fileURLToPath(new URL(root, import.meta.url)));
	const file = await fs.open("chitin.key");
	const key = await parseChitinKey(file).finally(() => file.close());
	const text = {};
	for (const kind of ["action", "trigger", "object"]) {
		text[kind] = await readIds(fs, key, kind.toUpperCase());
		assert.ok(text[kind], `${kind.toUpperCase()}.IDS exists in ${root}`);
	}
	const symbols = new Map();
	for (const kind of ["action", "trigger", "object"]) symbols.set(kind, parseIds(text[kind], kind));
	// GameScript.cpp:1755–1765 makes TRIGGER/ACTION/OBJECT/SCRIPT mandatory and INSTANT the
	// fallback for the instant-flag pass (:1789–1795); an empty table keeps that pass quiet.
	symbols.set("instant", parseIds((await readIds(fs, key, "INSTANT")) ?? "1 NONE()", "instant"));
	symbols.set("gemact", null);
	symbols.set("gemtrig", null);
	const script = initializeIEScript({
		loadSymbol: (name) => symbols.get(name),
		loadTable: () => new Table(LAYOUT),
		log: () => {},
	});
	const out = {};
	for (const kind of ["action", "trigger", "object"]) {
		const { rows, slots } = surface(kind, text[kind]);
		const handlers =
			kind === "action"
				? script.runtime.actions
				: kind === "trigger"
					? script.runtime.triggers
					: script.matching.objects;
		let linked = 0;
		const unbound = [];
		for (const [id] of slots) {
			if (id < 0 || id >= LIMIT[kind]) continue;
			const entry = handlers[id];
			const handler = Array.isArray(entry) ? entry[0] : entry;
			if (typeof handler === "function") linked++;
			else unbound.push(id);
		}
		out[kind] = { rows, slots: slots.size, linked, unbound };
	}
	return out;
}

for (const [label, root, expected] of INSTALLS) {
	test(`the ${label} coverage row matches its shipped IDS files`, async (t) => {
		const dir = fileURLToPath(new URL(root, import.meta.url));
		try {
			readFileSync(`${dir}chitin.key`);
		} catch {
			return t.skip(`no unpacked ${label} install here`);
		}
		if (label === "BG2 demo" && process.env.GRB_TEST_DATA !== "1")
			return t.skip("the demo runs only under `npm run test:demo` (GRB_TEST_DATA=1)");
		const measured = await measure(root);
		for (const kind of ["action", "trigger", "object"]) {
			const [rows, slots, linked] = expected[kind];
			assert.equal(measured[kind].rows, rows, `${label} ${kind} rows`);
			assert.equal(measured[kind].slots, slots, `${label} ${kind} slots`);
			// The EE action column is upstream's count; the port's four additions land on
			// top of it (ActionLinks.js, one id since r2126), which the page's bullet states as 385.
			assert.equal(
				measured[kind].linked,
				linked + (kind === "action" && label !== "BG2 demo" ? PORT_EXTRAS.length : 0),
				`${label} ${kind} linked (upstream ${linked} + port additions)`,
			);
		}
		if (label === "BG2 demo") {
			assert.deepEqual(measured.action.unbound, [37, 303, 304, 305], "demo unbound base actions");
		} else {
			assert.deepEqual(
				measured.trigger.unbound,
				[224, 238, 239, 240, 252, 257],
				`${label} unbound base triggers`,
			);
		}
	});
}

test("the page's table agrees with the literals this file measures", () => {
	const rows = pageRows();
	assert.equal(rows.size, INSTALLS.length);
	for (const [label, , expected] of INSTALLS) {
		assert.deepEqual(rows.get(label), expected, `${label} row in registrations.md`);
	}
});
