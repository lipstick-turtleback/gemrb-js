// Real-disc verification of the TLK V1 codec against the BG2 demo's
// dialog.tlk (install root, not in chitin.key — GemRB loads it from the
// VFS root the same way). Skipped unless the gitignored demo data is
// present: GRB_TEST_DATA=1 npm test.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

import { parseTlk } from "../src/plugins/TLKImporter/TLKImporter.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

/** dialog.tlk lives at the game root; open it like the host does. */
async function openDialogTlk(t) {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const game = gameFolder("bg2-demo/game/");
	const fs = new NodeFilesystem(game);
	const file = await fs.open("dialog.tlk");
	t.after(() => file.close());
	return parseTlk(file);
}

test("BG2 demo dialog.tlk parses and yields mephit names", { skip }, async (t) => {
	const tlk = await openDialogTlk(t);
	assert.equal(tlk.count, 61393, "entry count from the TLK header");

	// MEPAIR01/MEPFIR01/MEPMIS01 long-name strrefs (CRE @0x28), read
	// directly so this test stays independent of the CRE codec.
	assert.equal(await tlk.getString(17757), "Air Mephit"); // MEPAIR01
	assert.equal(await tlk.getString(18149), "Fire Mephit"); // MEPFIR01
	assert.equal(await tlk.getString(18183), "Mist Mephit"); // MEPMIS01

	// Unset entries decode to the empty string, like GemRB's
	// GetGameString returning "" for flags without the present bit.
	assert.equal(await tlk.getString(999999), "");
});
