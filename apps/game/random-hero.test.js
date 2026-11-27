// SPDX-License-Identifier: GPL-2.0-or-later
// Dev tool: a random hero built through the ported chargen laws enters the game.

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine, IE, loadCommonTables, resetCommonTables } from "@grb/engine";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";
import { createRandomHero } from "./random-hero.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

/** mulberry32 — a small seeded [0,1) source so failures reproduce. */
function seeded(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} random heroes are legal and enter the game`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		t.after(() => resetCommonTables());
		const path = decodeURIComponent(new URL(`../../_blobs_/${install}/`, import.meta.url).pathname);
		for (let seed = 1; seed <= 6; seed++) {
			resetCommonTables();
			const eng = await bootEngine({
				filesystem: new NodeFilesystem(path),
				compression: nodeCompression,
				config: { gamePath: path },
				logger: quiet,
			});
			const result = await createRandomHero(eng, { rand: seeded(seed) });
			assert.ok(result, `seed ${seed}: a hero was created`);
			const { pc, choices } = result;
			const tables = loadCommonTables(eng.gameData);
			assert.equal(pc, eng.game.findPC(1), `seed ${seed}`);
			assert.ok(pc.AreaName, `seed ${seed}: InitActorPos placed the hero`);
			assert.ok([1, 2].includes(pc.getBase(IE.IE_SEX)));
			const clsrcreq = eng.gameData.loadTable("clsrcreq");
			assert.notEqual(
				clsrcreq.queryFieldSigned(choices.class, choices.race),
				0,
				`seed ${seed}: class allowed`,
			);
			assert.equal(pc.getBase(IE.IE_EA), 2, "CharGenEnd made it a PC");
			assert.ok(pc.getBase(IE.IE_MAXHITPOINTS) > 0, `seed ${seed}: CharGenEnd rolled HP`);
			assert.ok(pc.getBase(IE.IE_LEVEL) >= 1);
			for (let i = 0; i < 6; i++) {
				const stat = pc.getBase(tables.Ability.queryFieldSigned(i, 3));
				assert.ok(stat >= 1 && stat <= 25, `seed ${seed}: ability ${i} = ${stat}`);
			}
			assert.equal(eng.getTokenDictionary().get("CHARNAME"), choices.name);
		}
	});
}
