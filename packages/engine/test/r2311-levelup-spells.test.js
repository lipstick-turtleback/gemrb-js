// SPDX-License-Identifier: GPL-2.0-or-later
// LevelUp.py:458–498,603–701 — engine advancement through the same spell rules as Done.

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import {
	IE_SPELL_TYPE_PRIEST as priest,
	IE_SPELL_TYPE_WIZARD as wizard,
} from "../src/core/Spellbook.js";
import { resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { quiet } from "./helpers/boot-item-arena.js";

for (const [install, flag] of [
	["bg2-demo/game", "GRB_TEST_DATA"],
	["Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`Level-up grants priest spells and restores inactive clerics in ${install}`, {
		skip: process.env[flag] !== "1",
	}, async (t) => {
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const path = gameFolder(`${install}/`);
		resetCommonTables();
		t.after(resetCommonTables);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		const pc = eng.createPartyMember({
			classId: 3,
			level: 2,
			name: "CLERIC",
			abilities: { wis: 18, str: 18 },
		});
		eng.game.joinParty(pc);
		eng.game.selectActor(pc, true, 0);
		const book = pc.spellbook;
		const slots = (bonus = false) =>
			[0, 1, 2].map((level) => book.getMemorizableSpellsCount(priest, level, bonus));
		const known = () => book.getKnownSpellsCount(priest, 1);
		const advance = async (xp, level) => {
			pc.setBase(IE.IE_XP, xp);
			const result = await eng.levelUp(pc);
			assert.equal(result.to, level);
			return result;
		};
		assert.equal(known(), 0);
		await advance(3000, 3);
		assert.deepEqual(slots(), [2, 1, 0]);
		assert.equal(known(), 12);
		assert.equal((await eng.levelUp(pc)).ok, false);
		assert.equal(known(), 12);
		await advance(6000, 4);
		assert.deepEqual(slots(), [3, 2, 0]);
		assert.deepEqual(slots(true), [5, 4, 0]);
		assert.equal(known(), 12, "no duplicate grants");

		pc.setBase(IE.IE_RACE, 1);
		pc.setBase(IE.IE_ALIGNMENT, 0x11);
		assert.equal((await eng.dualClass(pc, "FIGHTER")).ok, true);
		assert.equal(pc.getStat(IE.IE_TURNUNDEADLEVEL), 0);
		assert.deepEqual(slots(), [0, 0, 0]);
		await advance(8000, 4);
		assert.deepEqual(slots(), [0, 0, 0], "equal levels keep the cleric inactive");
		assert.equal(pc.getStat(IE.IE_TURNUNDEADLEVEL), 0);
		// LevelUp.py:532–548 stores the prior rank in bits 3–5.
		pc.setBase(IE.IE_PROFICIENCYMACE, 1 << 3);
		const result = await advance(16000, 5);
		assert.equal(pc.getStat(IE.IE_PROFICIENCYMACE), 9);
		assert.deepEqual(result.reactivated, { name: "CLERIC", level: 4 });
		assert.equal(pc.getStat(IE.IE_TURNUNDEADLEVEL), 4);
		assert.deepEqual(slots(), [3, 2, 0]);
		assert.ok(known() > 0, "the recovered cleric can choose priest spells");

		const mage = eng.createPartyMember({ classId: 1, level: 2, name: "MAGE" });
		const kit = eng.gameData.loadTable("kitlist").findTableValue("CLASS", 1);
		assert.ok(kit > 0);
		mage.setBase(IE.IE_KIT, 0x4000 | kit);
		mage.setBase(IE.IE_XP, 5000);
		assert.equal((await eng.levelUp(mage)).to, 3);
		assert.deepEqual(
			[0, 1, 2].map((i) => mage.spellbook.getMemorizableSpellsCount(wizard, i)),
			[3, 2, 0],
			"specialists gain one extra slot only at accessible levels",
		);
	});
}
