// SPDX-License-Identifier: GPL-2.0-or-later
// resolveActorBody names the body BAM the way GemRB's CharAnimations does:
//  - ONE_FILE animations are the bare prefix (CharAnimations.cpp:931,1280 — no "G1" suffix);
//  - civilians (FOUR_FILES_3) are [NAME]HG1/[NAME]LG1 (AddHLSuffix);
//  - ordinary four-file animals keep PREFIX+"G1".
import assert from "node:assert/strict";
import test from "node:test";
import { resolveActorBody } from "./sprites.js";

const scheduler = { getBytes: async () => null }; // → the vendored avatars.2da

test("ONE_FILE noble/commoner animations resolve to the bare prefix (SNOMC, not SNOMCG1)", async () => {
	const body = await resolveActorBody(scheduler, { animId: 0x4000 });
	assert.equal(body.row.animType, 1);
	assert.equal(body.resRef, "SNOMC");
});

test("civilian FOUR_FILES_3 animations resolve to [NAME]HG1 (NBOY → NBOYHG1)", async () => {
	const body = await resolveActorBody(scheduler, { animId: 0xb300 });
	assert.equal(body.row.animType, 18);
	assert.equal(body.resRef, "NBOYHG1");
});

test("a LR animal keeps PREFIX+G1", async () => {
	const body = await resolveActorBody(scheduler, { animId: 0x6000 });
	assert.ok(body.resRef.endsWith("G1"));
});
