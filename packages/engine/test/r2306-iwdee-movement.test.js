// SPDX-License-Identifier: GPL-2.0-or-later
// IWE-8: Actor.cpp:399–429,5343–5358. The IWD:EE profile supplies a native rate.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine, createAnimationRateLookup } from "../src/boot.js";
import { UNHARDCODED_BG2EE, UNHARDCODED_IWDEE } from "../src/data/unhardcoded/index.js";

test("IWE-8: only the stock table yields to animation INIs, including zero", () => {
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
	assert.equal(createAnimationRateLookup("bg2ee", { getTextSync: () => "custom" }), null);
	assert.equal(createAnimationRateLookup("bg2ee", scheduler)(10), 0, "WALKRATE-1");
	assert.equal(createAnimationRateLookup("bgee", scheduler)(10), 0, "WALKRATE-1");
	assert.equal(createAnimationRateLookup("iwd", scheduler), null);
	assert.equal(createAnimationRateLookup("iwdee", { getTextSync: () => "custom" }), null);
	reads = 0;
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

const path = gameFolder("Icewind Dale Enhanced Edition/");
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

const bg2ee = gameFolder("Baldur's Gate II Enhanced Edition/");
test("WALKRATE-1: BG2:EE creatures walk as fast as their animation file says", {
	skip: process.env.GRB_TEST_EE !== "1" || !existsSync(bg2ee + "chitin.key"),
}, async () => {
	const { gameData, scheduler } = await bootEngine({
		filesystem: new NodeFilesystem(bg2ee),
		compression: nodeCompression,
		config: { gamePath: bg2ee },
		logger: { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 },
	});
	assert.equal(scheduler.getTextSync("MOVERATE", 0x3f4), UNHARDCODED_BG2EE["moverate.2da"]);
	for (const [name, rate, before] of [
		["ARVAL", 9, "10, the pictures of a walk"],
		["SPIDGI01", 5, "8, the older games' table"],
		["JELLMU", 2, "13"],
		["BATFORM1", 9, "40"],
		["PHEAS01", 9, "2"],
		["COPCUST1", 0, "44, for one who only sits"],
	]) {
		const actor = gameData.getCreature(name);
		assert.equal(actor.getBase(IE.IE_MOVEMENTRATE), rate, `${name}, was ${before}`);
		assert.equal(actor.walkScale, rate ? Math.floor(1500 / rate) : 0, name);
	}
});
