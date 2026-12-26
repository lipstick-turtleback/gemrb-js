// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { bootEngine } from "../../../packages/engine/src/boot.js";

test("stock BG2:EE loads the interaction matrix and campaign-specific banter names", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const root = fileURLToPath(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url),
	);
	const { gameData } = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root },
		getMilliseconds: () => 0,
	});
	const timing = gameData.loadTable("banttimg");
	assert.deepEqual(
		["FREQUENCY", "PROBABILITY", "REPLAYDELAY", "SPECIALPROBABILITY"].map((row) =>
			timing.queryFieldSigned(row, "VALUE"),
		),
		[600, 10, 150, 25],
	);
	const table = gameData.loadTable("interact");
	assert.equal(table.getRowCount(), 24);
	assert.equal(table.getColNamesCount(), 24);
	const counts = {};
	for (let i = 0; i < 24; i++)
		for (let j = 0; j < 24; j++) {
			const code = table.queryField(i, j);
			counts[code] = (counts[code] ?? 0) + 1;
		}
	assert.deepEqual(counts, { 0: 358, i: 105, c: 67, s: 46 });
	const links = gameData.loadTable("interdia");
	assert.equal(links.getRowCount(), 21);
	assert.equal(links.queryField("AERIE", "FILE"), "BAERIE");
	assert.equal(links.queryField("AERIE", "25FILE"), "BAERIE25");
});
