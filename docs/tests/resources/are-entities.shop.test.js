// SPDX-License-Identifier: GPL-2.0-or-later
// Installed-data pins for the ARE container ↔ item-table law on the shop zone
// docs/engine/verification/test-zones.md quotes (AR0706), plus the merchant
// rows its catalogue entry names. The byte layout of a container record and of
// a 20-byte item entry is pinned on synthetic buffers in are-entities.test.js;
// this file asks the shipped file whether reader and data agree: every
// container's (itemIndex, itemCount) must slice the shared table, the slices
// must tile it exactly once, and the stock must be the resrefs the page lists.
//
// What this does not prove: the ARE reader is not the game's shop code, so a
// passing run says the authored data is laid out as documented — not that
// StartStore moves gold (that is the r1690 store test's job).
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import {
	parseAre,
	parseAreEntities,
} from "../../../packages/engine/src/plugins/AREImporter/AREFormat.js";
import { openBifArchive } from "../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import { parseCre } from "../../../packages/engine/src/plugins/CREImporter/CREImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const BG2 = { hasFeature: () => false };
const ROOT = fileURLToPath(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url),
);

/** Read one resource out of the mounted install's KEY, by class id and resref. */
async function readResource(fs, key, classId, resRef) {
	const rows = [...key.resources.values()].filter(
		(r) => r.type === classId && r.resRef.toUpperCase() === resRef,
	);
	assert.equal(rows.length, 1, `one ${resRef} row of class 0x${classId.toString(16)}`);
	const { bifIndex } = splitLocator(rows[0].locator);
	const archive = await openBifArchive(await fs.open(key.bifs[bifIndex].name), { lazy: true });
	try {
		return await archive.getEntry(rows[0].locator);
	} finally {
		await archive.close();
	}
}

async function openInstall() {
	const fs = new NodeFilesystem(ROOT);
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	return { fs, key };
}

test("AR0706: five containers tile the seven-item table once, and the stock is the page's list", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const { fs, key } = await openInstall();
	const bytes = await readResource(fs, key, SClassID.IE_ARE_CLASS_ID, "AR0706");
	const are = parseAre({ name: "AR0706", bytes }, BG2);
	const { containers, items } = parseAreEntities(bytes, are, BG2);

	assert.equal(are.doorsCount, 0, "the shop zone has no doors");
	assert.equal(containers.length, 5, "five authored containers");
	assert.deepEqual(
		containers.map((c) => c.itemCount),
		[2, 2, 1, 1, 1],
		"itemCount per container, in file order",
	);
	// The law: a container owns no items, it indexes the area's shared table.
	let cursor = 0;
	for (const c of containers) {
		assert.equal(c.itemIndex, cursor, `${c.name}: starts where the previous slice ended`);
		cursor += c.itemCount;
	}
	assert.equal(cursor, items.length, "the slices cover the table exactly: 7 entries");
	assert.deepEqual(
		items.map((it) => it.resref),
		["MISC07", "AX1H04", "CHAN01", "AX1H01", "RNDTRE01", "RNDTRE02", "RNDTRE03"],
	);
	assert.equal(
		items.filter((it) => it.resref.startsWith("RNDTRE")).length,
		3,
		"three of the seven slots are random-treasure markers",
	);
	assert.equal(items[0].usages[0], 23, "MISC07 is a stack of 23");
});

test("AR0706 merchants: the stubs carry the CRE refs, the CREs carry the dialog resrefs", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const { fs, key } = await openInstall();
	const bytes = await readResource(fs, key, SClassID.IE_ARE_CLASS_ID, "AR0706");
	const { actors } = parseAreEntities(bytes, parseAre({ name: "AR0706", bytes }, BG2), BG2);
	assert.deepEqual(
		actors.map((a) => [a.name, a.creResRef, a.dialog]),
		[
			["Storekeep", "SHOP05", ""],
			["Arnolinus", "SHOP02", ""],
		],
		"two stubs, CRE refs set, no dialog override in the ARE record (AREFormat.js:347)",
	);
	const dialogs = [];
	for (const a of actors) {
		const cre = parseCre({
			name: a.creResRef,
			bytes: await readResource(fs, key, SClassID.IE_CRE_CLASS_ID, a.creResRef),
		});
		dialogs.push(String(cre.dialogResRef ?? "").toUpperCase());
	}
	assert.deepEqual(dialogs, ["SHOP05", "SHOP02"], "both CREs name a dialog resref");
});
