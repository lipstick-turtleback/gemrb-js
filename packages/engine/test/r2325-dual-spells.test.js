// SPDX-License-Identifier: GPL-2.0-or-later
// DualClass.py:178–182,511–534 — automatic spell grants on changing class.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { bootEngine } from "@gemrb-js/engine";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import {
	IE_SPELL_TYPE_PRIEST as priest,
	IE_SPELL_TYPE_WIZARD as wizard,
} from "../src/core/Spellbook.js";
import { resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { dcMainDonePressIn, dualClassSpellPicks } from "../src/GUIScripts/DualClass.js";
import { quiet } from "./helpers/boot-item-arena.js";

for (const install of [
	"bg2-demo/game",
	"Baldur's Gate II Enhanced Edition",
	"Baldur's Gate Enhanced Edition",
	"Icewind Dale Enhanced Edition",
]) {
	const path = gameFolder(`${install}/`);
	const classic = install === "bg2-demo/game";
	test(`Dual-class spell grants in ${install}`, {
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
		const svc = eng.guiScriptSvc();
		const clskills = eng.gameData.loadTable("clskills");
		const make = () => {
			const pc = eng.createPartyMember({
				classId: 2,
				level: 3,
				name: "DUAL",
				abilities: { int: 18, str: 18, wis: 18, chr: 18 },
			});
			eng.game.joinParty(pc);
			pc.setBase(IE.IE_RACE, 1);
			pc.setBase(IE.IE_ALIGNMENT, 0x22);
			return pc;
		};
		const books = (pc) =>
			[priest, wizard].map((type) => {
				const book = pc.spellbook;
				return {
					usable: book.getMemorizableSpellsCount(type, 0, true),
					slots: [0, 1].map((i) => book.getMemorizableSpellsCount(type, i)),
					spells: Array.from(
						{ length: book.getKnownSpellsCount(type, 0) },
						(_, i) => book.getKnownSpell(type, 0, i).SpellResRef,
					),
				};
			});
		for (const className of ["MAGE", "CLERIC", "DRUID"]) {
			await t.test(className, async () => {
				const pc = make();
				let picker = false;
				const picks = dualClassSpellPicks({
					pc,
					className,
					svc,
					clskills,
					openSpells: () => {
						picker = true;
					},
				});
				assert.equal(picker, className === "MAGE");
				assert.equal(
					await dcMainDonePressIn(
						{ pc, className, svc, ...picks },
						{
							dumpItems: () => {},
							topWindow: () => ({}),
							updateRecord: () => {},
						},
					),
					true,
				);
				const expected = books(pc);
				const mage = className === "MAGE";
				assert.deepEqual(
					expected.map((b) => b.slots),
					mage
						? [
								[0, 0],
								[1, 0],
							]
						: [
								[1, 0],
								[0, 0],
							],
				);
				const iwdee = install === "Icewind Dale Enhanced Edition";
				const counts = iwdee
					? { CLERIC: 13, DRUID: 12, MAGE: 0 }
					: { CLERIC: 11, DRUID: 7, MAGE: 0 };
				assert.equal(expected[0].spells.length, counts[className]);
				assert.deepEqual(
					expected.map((b) => b.usable),
					mage ? [0, 1] : [3, 0],
				);
				assert.deepEqual(expected[1].spells, []);
				const direct = make();
				assert.equal((await eng.dualClass(direct, className)).ok, true);
				assert.deepEqual(books(direct), expected);
				assert.equal((await eng.dualClass(direct, mage ? "CLERIC" : "MAGE")).ok, false);
				const pending = { save: () => assert.fail("refused selection was saved") };
				assert.equal(
					await dcMainDonePressIn({
						pc: direct,
						svc,
						className,
						profsSel: pending,
						skillsSel: pending,
					}),
					false,
				);
				assert.deepEqual(books(direct), expected, "refusal leaves both books alone");
			});
		}
	});
}
