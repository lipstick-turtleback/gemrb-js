// SPDX-License-Identifier: GPL-2.0-or-later
// Census for docs/engine/mechanics/resources/game-data-tables.md "Where the tables come from":
// which of the tables the page names are real resources in each shipped install's KEY, and in
// GemRB's own vendored unhardcoded sets. Presence only — the row counts and the laws live in
// game-data-tables.bg2ee.test.js.
//
// The page's BG2:EE column was measured in an earlier wave; this file generalises it to the
// other two EE installs that ship a chitin.key and to all eight vendored packs, because
// "which branch runs is a data question" only holds if the data is checked, not assumed.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { UNHARDCODED_BG1 } from "../../../packages/engine/src/data/unhardcoded/bg1.js";
import { UNHARDCODED_BG2 } from "../../../packages/engine/src/data/unhardcoded/bg2.js";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/bg2ee.js";
import { UNHARDCODED_BGEE } from "../../../packages/engine/src/data/unhardcoded/bgee.js";
import { UNHARDCODED_HOW } from "../../../packages/engine/src/data/unhardcoded/how.js";
import { UNHARDCODED_IWD } from "../../../packages/engine/src/data/unhardcoded/iwd.js";
import { UNHARDCODED_IWD2 } from "../../../packages/engine/src/data/unhardcoded/iwd2.js";
import { UNHARDCODED_IWDEE } from "../../../packages/engine/src/data/unhardcoded/iwdee.js";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import { parseChitinKey } from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const INSTALLS = [
	["BG2:EE", "../../../_blobs_/Baldur's Gate II Enhanced Edition/"],
	["BG:EE", "../../../_blobs_/Baldur's Gate Enhanced Edition/"],
	["IWD:EE", "../../../_blobs_/Icewind Dale Enhanced Edition/"],
];
const PACKS = {
	"unhardcoded/bg1": UNHARDCODED_BG1,
	"unhardcoded/bg2": UNHARDCODED_BG2,
	"unhardcoded/bg2ee": UNHARDCODED_BG2EE,
	"unhardcoded/bgee": UNHARDCODED_BGEE,
	"unhardcoded/iwd": UNHARDCODED_IWD,
	"unhardcoded/how": UNHARDCODED_HOW,
	"unhardcoded/iwd2": UNHARDCODED_IWD2,
	"unhardcoded/iwdee": UNHARDCODED_IWDEE,
};

/** The 2DA resrefs an install's KEY holds. */
async function keyTables(root) {
	const fs = new NodeFilesystem(fileURLToPath(new URL(root, import.meta.url)));
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	const names = new Set();
	for (const row of key.resources.values()) {
		if (row.type === SClassID.IE_2DA_CLASS_ID) names.add(row.resRef.toUpperCase());
	}
	return names;
}

const PACK_2DAS = (pack) =>
	new Set(Object.keys(pack).map((name) => name.replace(/\.2da$/i, "").toUpperCase()));

test("every shipped EE install splits the page's tables the same way", async (t) => {
	// The four that come from GemRB's overlay are absent from the game KEY on all three; the
	// game's own splprot/monkfist and its differently-named ITEM_USE are present.
	const expected = {
		SPLPROT: true,
		MONKFIST: true,
		FISTWEAP: false,
		ITEMSN: false,
		COLORS: false,
		ITEMUSE: false,
		ITEM_USE: true,
		WMAPLAY: false,
	};
	for (const [label, root] of INSTALLS) {
		const path = fileURLToPath(new URL(root, import.meta.url));
		if (!existsSync(path)) {
			t.diagnostic(`${label} is not installed; skipped`);
			continue;
		}
		const present = {};
		const names = await keyTables(root);
		for (const name of Object.keys(expected)) present[name] = names.has(name);
		assert.deepEqual(present, expected, label);
	}
});

test("no shipped table answers GetAreaAlias: wmaplay is in no vendored pack", () => {
	// The installs' WMAPLAY: false is asserted above; this is the overlay half, which is what a
	// keyless boot mounts.
	for (const [label, pack] of Object.entries(PACKS)) {
		assert.equal(PACK_2DAS(pack).has("WMAPLAY"), false, `${label} does not vendor wmaplay`);
	}
	// The fistweap split the page's GetFist paragraph rests on: classic BG2 and the four EE
	// packs carry it, bg1/iwd/how do not.
	assert.deepEqual(
		Object.fromEntries(
			Object.entries(PACKS).map(([label, pack]) => [label, PACK_2DAS(pack).has("FISTWEAP")]),
		),
		{
			"unhardcoded/bg1": false,
			"unhardcoded/bg2": true,
			"unhardcoded/bg2ee": true,
			"unhardcoded/bgee": true,
			"unhardcoded/iwd": false,
			"unhardcoded/how": false,
			"unhardcoded/iwd2": true,
			"unhardcoded/iwdee": true,
		},
	);
});
