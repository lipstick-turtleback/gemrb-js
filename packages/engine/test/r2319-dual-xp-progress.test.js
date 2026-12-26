// SPDX-License-Identifier: GPL-2.0-or-later
// GUIREC.py:328–381, LUCommon.py:123–142 — dual-class experience and thresholds.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { bootEngine } from "@gemrb-js/engine";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { quiet } from "./helpers/boot-item-arena.js";

for (const install of [
	"bg2-demo/game",
	"Baldur's Gate II Enhanced Edition",
	"Baldur's Gate Enhanced Edition",
	"Icewind Dale Enhanced Edition",
]) {
	const path = gameFolder(`${install}/`);
	const classic = install === "bg2-demo/game";
	test(`Dual-class XP and progression in ${install}`, {
		skip:
			process.env[classic ? "GRB_TEST_DATA" : "GRB_TEST_EE"] !== "1" ||
			!existsSync(path + "chitin.key"),
	}, async (t) => {
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		resetCommonTables();
		t.after(resetCommonTables);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		for (const [source, oldName, name, minimum, next, later] of [
			[2, "FIGHTER", "MAGE", 4000, 2500, 10000],
			[1, "MAGE", "FIGHTER", 5000, 2000, 8000],
		]) {
			const pc = eng.createPartyMember({
				classId: source,
				level: 3,
				name,
				abilities: { str: 18, int: 18, wis: 18 },
			});
			eng.game.joinParty(pc);
			pc.setBase(IE.IE_RACE, 1);
			pc.setBase(IE.IE_ALIGNMENT, 0x11);
			assert.equal((await eng.dualClass(pc, name)).ok, true);
			const former = { name: oldName, level: 3, xp: minimum, next: 0 };
			for (const xp of [next - 1, next]) {
				pc.setBase(IE.IE_XP, xp);
				assert.equal(eng.canLevelUp(pc).can, xp === next);
				assert.equal(eng.nextLevelXP(pc), next);
				assert.deepEqual(eng.classProgress(pc), [{ name, level: 1, xp, next }, former]);
			}
			pc.setBase(IE.IE_XP, later);
			assert.equal((await eng.levelUp(pc)).to, 4);
			assert.deepEqual(eng.classProgress(pc), [
				{ name, level: 4, xp: later, next: later * 2 },
				former,
			]);
			assert.equal(eng.nextLevelXP(pc), later * 2);
		}
		const multi = eng.createPartyMember({ classId: 7, level: 1, name: "FIGHTER_MAGE" });
		multi.setBase(IE.IE_LEVEL2, 1);
		multi.setBase(IE.IE_XP, 3999);
		assert.deepEqual(eng.classProgress(multi), [
			{ name: "FIGHTER", level: 1, xp: 1999, next: 2000 },
			{ name: "MAGE", level: 1, xp: 1999, next: 2500 },
		]);
		assert.equal(eng.canLevelUp(multi).can, false);
		multi.setBase(IE.IE_XP, 4000);
		assert.equal(eng.canLevelUp(multi).can, true);
	});
}
