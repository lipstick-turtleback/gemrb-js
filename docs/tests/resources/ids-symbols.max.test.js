// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the seed law of docs/engine/mechanics/resources/ids-symbols.md §"Reading a
// table": GemRB's GetHighestValue seeds the maximum from the LAST pair's value
// (`IDSImporter.cpp:100–115`, seed at `:108`) and scans backwards, so an
// all-negative table answers its largest value and −1 is only the empty-table
// fallback. The port used to seed a plain −1 (ledger row TBLR-2); it now follows
// the oracle (`IDSImporter.js:96–105`) and the first test pins that rule for real.
// The census tests then prove the fix is inert on every table that ships or is
// vendored (0 of 241 distinguish the two seeds), and the last test pins the one
// consumer: splstate.ids sizes the spell-state bitfield (`Actor.cpp:2290–2302`).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import { openBifArchive } from "../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import { parseIds } from "../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const BG2 = fileURLToPath(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url),
);
const ORACLE = fileURLToPath(new URL("../../../_refs_/gemrb-master/gemrb/", import.meta.url));
const decode = (bytes) => new TextDecoder("latin1").decode(bytes);

/** IDSImporter.cpp:100–115 — seed the last pair, then scan the earlier ones. */
function gemrbHighest(pairs) {
	if (!pairs.length) return -1;
	let max = pairs[pairs.length - 1].value;
	for (let i = pairs.length - 2; i >= 0; i--) if (pairs[i].value > max) max = pairs[i].value;
	return max;
}

/** Every IDS row of one install's KEY, as [name, table]. */
async function keyedTables(root) {
	const fs = new NodeFilesystem(`${root}/`);
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	const byBif = new Map();
	for (const row of key.resources.values()) {
		if (row.type !== SClassID.IE_IDS_CLASS_ID) continue;
		const { bifIndex } = splitLocator(row.locator);
		if (!byBif.has(bifIndex)) byBif.set(bifIndex, []);
		byBif.get(bifIndex).push(row);
	}
	const out = [];
	for (const [index, rows] of byBif) {
		const archive = await openBifArchive(await fs.open(key.bifs[index].name), { lazy: true });
		try {
			for (const row of rows) {
				out.push([row.resRef, parseIds(decode(await archive.getEntry(row.locator)), row.resRef)]);
			}
		} finally {
			await archive.close();
		}
	}
	return out;
}

test("an all-negative table answers its largest value, like the oracle's last-pair seed", () => {
	// GemRB's rule, computed here from the literal vectors — not from the port.
	const negative = [{ value: -9 }, { value: -2 }];
	assert.equal(gemrbHighest(negative), -2, "IDSImporter.cpp:108 seeds the last pair");
	const port = parseIds("-9 A\n-2 B", "negative");
	assert.equal(port.highestValue, -2, "TBLR-2 fixed: the port seeds from the last pair too");
	// Everywhere else the seed is unreachable: a value ≥ 0 wins the scan.
	for (const text of ["0 A\n7 B", "7 A\n0 B", "5 A\n3 B", "0 A"]) {
		const table = parseIds(text, text);
		assert.equal(
			table.highestValue,
			gemrbHighest(table.entries),
			`same maximum for ${JSON.stringify(text)}`,
		);
	}
	assert.equal(parseIds("", "empty").highestValue, -1, "the empty table is −1 in both");
});

test("every shipped IDS table gives the same maximum under both seeds (the fix is inert)", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const tables = await keyedTables(BG2);
	assert.equal(tables.length, 72, "BG2:EE's KEY carries 72 IDS rows");
	let compared = 0;
	for (const [name, table] of tables) {
		assert.equal(table.highestValue, gemrbHighest(table.entries), `${name}: the two seeds agree`);
		compared++;
	}
	assert.equal(compared, 72);
});

test("every vendored IDS table agrees too, tab-separated ones included", () => {
	let files = 0;
	let dir = "";
	try {
		dir = `${ORACLE.replace(/\/$/u, "")}/unhardcoded`;
		readdirSync(dir);
	} catch {
		return; // the oracle checkout is optional; the keyed census above is the required half
	}
	for (const game of readdirSync(dir)) {
		let names = [];
		try {
			names = readdirSync(`${dir}/${game}`).filter((f) => f.endsWith(".ids"));
		} catch {
			continue;
		}
		for (const name of names) {
			const table = parseIds(readFileSync(`${dir}/${game}/${name}`, "latin1"), name);
			assert.equal(
				table.highestValue,
				gemrbHighest(table.entries),
				`${game}/${name}: the two seeds agree`,
			);
			files++;
		}
	}
	// The page states the census as a number — "the 27 vendored `unhardcoded/*/*.ids`" — so an
	// `>= 20` would accept a deleted or a duplicated table. The count is the assertion.
	assert.equal(files, 27, `the vendored .ids set: ${files} files`);
});

test("splstate sizes the spell-state bitfield: 255 is the maximum, 8 words is the size", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const tables = new Map(await keyedTables(BG2));
	const splstate = tables.get("SPLSTATE");
	assert.ok(splstate, "BG2:EE ships splstate.ids");
	assert.equal(splstate.entries.length, 133, "133 pairs");
	assert.equal(splstate.highestValue, 255, "SS max is cynicism_equipped = 255, not diseased = 250");
	// Actor.cpp:2290–2302 — std::max(6, (numstates >> 5) + 1), applied only when numstates > 0.
	assert.equal(Math.max(6, (255 >> 5) + 1), 8, "the BG2:EE bitfield is 8 words");
	assert.equal(Math.max(6, (250 >> 5) + 1), 8, "diseased alone would give the same size");
});
