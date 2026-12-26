// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/party-rest.md §"Automatic spell selection" (the paragraph above
// it) — the INTOXCON table the hourly detox reduction is read from. The page claims 25 data
// rows with RECOVERY_RATE 12 for BG:EE, BG2:EE, IWD:EE and the classic BG2 demo; this file
// re-measures all four from their own chitin.key, so a re-pack or a modded table shows up.
//   IESDP files/2da/2da_tob/intoxcon.htm:7–23  INTOXICATION_RATE / RECOVERY_RATE / CAP.
//   GemRB core/GameData.cpp (LoadTable) — 2DA row names are the intoxication keys, and the
//   rate is a table cell, not a constant: `RECOVERY_RATE 12` is data.
// The demo half needs `_blobs_/bg2-demo/game` (GRB_TEST_DATA=1); the retail halves need their
// installs. A missing install skips its own row rather than failing the file.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { openBifArchive } from "../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

/** The demo's shipped column, measured 2026-12-14; the retail installs print the same rows. */
const INTOXICATION_RATE = [
	100, 88, 66, 50, 40, 30, 20, 15, 13, 13, 13, 13, 12, 11, 10, 9, 8, 7, 5, 4, 4, 3, 3, 2, 2,
];

const INSTALLS = [
	["BG:EE", "_blobs_/Baldur's Gate Enhanced Edition"],
	["BG2:EE", "_blobs_/Baldur's Gate II Enhanced Edition"],
	["IWD:EE", "_blobs_/Icewind Dale Enhanced Edition"],
	["BG2 demo", "_blobs_/bg2-demo/game"],
];

/** INTOXCON.2DA out of an install's KEY (2DA class id 0x03f4). */
async function intoxcon(root) {
	const fs = new NodeFilesystem(fileURLToPath(new URL(`../../../${root}/`, import.meta.url)));
	const file = await fs.open("chitin.key");
	const key = await parseChitinKey(file);
	await file.close();
	const entry = [...key.resources.values()].find(
		(e) => e.resRef.toUpperCase() === "INTOXCON" && e.type === 0x03f4,
	);
	assert.ok(entry, `${root} ships INTOXCON.2DA`);
	const { bifIndex } = splitLocator(entry.locator);
	const archive = await openBifArchive(await fs.open(key.bifs[bifIndex].name), {
		lazy: true,
		compression: nodeCompression,
	});
	try {
		const bytes = await archive.getEntry(entry.locator);
		return new TextDecoder("windows-1252").decode(bytes);
	} finally {
		await archive.close();
	}
}

for (const [name, root] of INSTALLS) {
	const path = fileURLToPath(new URL(`../../../${root}/chitin.key`, import.meta.url));
	const demoOnly = root.includes("bg2-demo");
	test(`${name}: INTOXCON has 25 rows, RECOVERY_RATE 12 on every row`, async (t) => {
		if (!existsSync(path) || (demoOnly && process.env.GRB_TEST_DATA !== "1")) {
			t.skip(`needs ${root}${demoOnly ? " and GRB_TEST_DATA=1" : ""}`);
			return;
		}
		const table = new Table(await intoxcon(root), "intoxcon");
		const rows = table.getRowCount();
		assert.equal(rows, 25, "25 intoxication keys");
		const recovery = [];
		const intake = [];
		for (let row = 0; row < rows; row++) {
			recovery.push(table.queryFieldUnsigned(row, 1));
			intake.push(table.queryFieldUnsigned(row, 0));
		}
		assert.deepEqual(recovery, new Array(25).fill(12), "RECOVERY_RATE 12 throughout");
		assert.deepEqual(intake, INTOXICATION_RATE, "INTOXICATION_RATE column");
	});
}
