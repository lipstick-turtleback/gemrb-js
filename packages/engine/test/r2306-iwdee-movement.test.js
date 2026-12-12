// SPDX-License-Identifier: GPL-2.0-or-later
// IWE-8: Actor.cpp:399–429,5343–5358. The IWD:EE profile supplies a native rate.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";
import { bootEngine, createAnimationRateLookup } from "../src/boot.js";
import { UNHARDCODED_IWDEE } from "../src/data/unhardcoded/index.js";
import { IE } from "../src/includes/ie_stats.js";

test("IWE-8: only the stock iwdee table yields to animation INIs, including zero", () => {
	let reads = 0;
	const scheduler = {
		getTextSync(ref) {
			if (ref === "MOVERATE") return UNHARDCODED_IWDEE["moverate.2da"];
			reads++;
			if (ref === "000A") return "[general]\nmove_scale=0";
			if (ref === "000B") return "[general]\nmove_scale=-1";
			if (ref === "000C") return "[other]\nmove_scale=8";
			return "";
		},
	};
	assert.equal(createAnimationRateLookup("bg2ee", scheduler), null);
	assert.equal(createAnimationRateLookup("iwdee", { getTextSync: () => "custom" }), null);
	const lookup = createAnimationRateLookup("iwdee", scheduler);
	assert.equal(lookup(10), 0);
	assert.equal(lookup(10), 0);
	assert.equal(reads, 1);
	assert.equal(lookup(11), null);
	assert.equal(lookup(12), null);
	for (let i = 13; i <= 266; i++) assert.equal(lookup(i), null);
	assert.equal(lookup(10), 0);
	assert.equal(reads, 258, "oldest rate evicted after 256 entries");
});

const path = decodeURIComponent(
	new URL("../../../_blobs_/Icewind Dale Enhanced Edition/", import.meta.url).pathname,
);
test("IWE-8: loaded creatures use their own EE rate and recompute walk speed", {
	skip: process.env.GRB_TEST_EE !== "1" || !existsSync(path + "chitin.key"),
}, async () => {
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path, gameType: "iwdee" },
		logger: { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 },
	});
	for (const [name, id, rate] of [
		["AS1BEAR", 0x7200, 4],
		["AS1WOLF", 0x7b00, 8],
		["AD2ZOMB", 0xee00, 4],
		["CHAIRM1", 0x4100, 0],
	]) {
		await eng.cache.prefetchCreature(name);
		const actor = eng.gameData.getCreature(name);
		assert.equal(actor.getBase(IE.IE_ANIMATION_ID), id);
		assert.equal(actor.getBase(IE.IE_MOVEMENTRATE), rate, name);
		actor.setAnimationID(id);
		assert.equal(actor.getBase(IE.IE_MOVEMENTRATE), rate, name);
		assert.equal(actor.walkScale, rate ? Math.floor(1500 / rate) : 0, name);
	}
});
