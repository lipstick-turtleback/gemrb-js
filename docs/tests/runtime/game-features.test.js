// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { game_flags, loadGemRBFeatures } from "../../../packages/engine/src/core/Interface.js";
import {
	UNHARDCODED_BG2,
	UNHARDCODED_BG2EE,
	UNHARDCODED_BGEE,
} from "../../../packages/engine/src/data/unhardcoded/index.js";
import { UNHARDCODED_IWDEE } from "../../../packages/engine/src/data/unhardcoded/iwdee.js";
import { parseIni } from "../../../packages/engine/src/plugins/INIImporter/INIImporter.js";
import { mechanics } from "../chapters.js";

const profiles = ["bg1", "bg2", "iwd", "how", "bgee", "bg2ee", "iwdee"];
const rows = readFileSync(new URL("runtime/game-features.md", mechanics), "utf8")
	.split("\n")
	.filter((line) => /^\|\s*\d+\s*\|/.test(line))
	.map((line) =>
		line
			.split("|")
			.slice(1, -1)
			.map((cell) => cell.trim().replaceAll("`", "")),
	);

test("every documented switch occupies its source ordinal in the profile matrix", () => {
	assert.equal(rows.length, GFFlags.COUNT);
	for (const [i, [index, key, flag, ...cells]] of rows.entries()) {
		assert.equal(Number(index), i);
		assert.equal(game_flags[i], key);
		assert.equal(GFFlags[flag], i);
		assert.equal(cells.length, profiles.length);
		for (const cell of cells) assert.match(cell, /^(0|1|–)$/);
	}
	assert.deepEqual(
		profiles.map((_, j) => rows.filter((row) => row[3 + j] === "1").length),
		[20, 29, 30, 31, 31, 31, 32],
	);
});

function compare(profile, text) {
	const ini = parseIni(text);
	const features = loadGemRBFeatures(ini);
	const j = profiles.indexOf(profile);
	for (const [index, key, flag, ...cells] of rows) {
		const label = `${profile} ${flag}`;
		assert.equal(features.has(Number(index)), cells[j] === "1", label);
		assert.equal(ini.getKeyAsString("resources", key, "") === "", cells[j] === "–", label);
	}
}

test("vendored profile defaults match the documented values and omissions", () => {
	for (const [p, data] of Object.entries({
		bg2: UNHARDCODED_BG2,
		bgee: UNHARDCODED_BGEE,
		bg2ee: UNHARDCODED_BG2EE,
		iwdee: UNHARDCODED_IWDEE,
	}))
		compare(p, data["gemrb.ini"]);
});

const root = new URL("../../../_blobs_/gemrb-master/gemrb/unhardcoded/", import.meta.url);
test("upstream GemRB profile defaults for the six available source configurations", {
	skip: existsSync(root) ? false : "local GemRB source checkout absent",
}, () => {
	for (const p of profiles.slice(0, 6))
		compare(p, readFileSync(new URL(`${p}/gemrb.ini`, root), "utf8"));
});
