// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * r2301 — IWD:EE chargen portraits (IWE-6).
 *
 * The composed IWD:EE profile keeps GemRB's iwd `pictures.2da`. bg2ee's lists BG2's NPC
 * portraits (NCERND, NKELDOR, …), none of which IWD:EE ships, so the Appearance step
 * (GUIPortraitCommon.PortraitSetPicture, GUIPortraitCommon.py:420–424: row name + the "L"
 * set suffix, falling back to NOPORTLL) showed only the placeholder. The retail check
 * resolves every row + "L" in IWD:EE's key.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { parse2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import {
	UNHARDCODED_BG2EE,
	UNHARDCODED_IWD,
	UNHARDCODED_IWDEE,
} from "../src/data/unhardcoded/index.js";

test("IWE-6: the iwdee profile reads GemRB's iwd pictures.2da, not bg2ee's NPC list", () => {
	assert.equal(UNHARDCODED_IWDEE["pictures.2da"], UNHARDCODED_IWD["pictures.2da"]);
	assert.notEqual(UNHARDCODED_IWDEE["pictures.2da"], UNHARDCODED_BG2EE["pictures.2da"]);
	const pics = parse2da(UNHARDCODED_IWDEE["pictures.2da"], "pictures");
	assert.equal(pics.rowNameAt(0), "DFF_");
	// GUIPortraitCommon.PortraitNext/Prev filter on column 0 (GENDER): both genders present
	const genders = new Set();
	for (let r = 0; r < pics.rowCount; r++) genders.add(Number(pics.queryField(r, 0)));
	assert.deepEqual([...genders].sort(), [1, 2]);
});

const ENABLED = process.env.GRB_TEST_EE === "1";
const IWDEE = gameFolder("Icewind Dale Enhanced Edition");

test("IWE-6: every IWD:EE pictures row + the L suffix is a BMP in the retail key", {
	skip: ENABLED ? false : "set GRB_TEST_EE=1 to check against IWD:EE data",
}, async (t) => {
	const { existsSync } = await import("node:fs");
	if (!existsSync(`${IWDEE}/chitin.key`)) return t.skip("no local IWD:EE install");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { parseChitinKey } = await import("../src/index.js");
	const key = await parseChitinKey(await new NodeFilesystem(IWDEE).open("chitin.key"));
	const bmps = new Set(
		[...key.resources.values()].filter((e) => e.type === 1).map((e) => e.resRef.toUpperCase()),
	);
	const pics = parse2da(UNHARDCODED_IWDEE["pictures.2da"], "pictures");
	const missing = [];
	for (let r = 0; r < pics.rowCount; r++) {
		const name = `${pics.rowNameAt(r)}L`.toUpperCase(); // PortraitSuffix["set"] = "L"
		if (!bmps.has(name)) missing.push(name);
	}
	assert.deepEqual(missing, []);
});
