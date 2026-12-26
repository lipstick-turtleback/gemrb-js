// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine, openCharGenSkillsOverview } from "@gemrb-js/engine";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { getGuiDictionary, setGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import {
	CREKnownSpell,
	IE_IWD2_SPELL_DOMAIN,
	IE_IWD2_SPELL_WIZARD,
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
} from "../src/core/Spellbook.js";
import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { setupSpellLevels } from "../src/GUIScripts/Spellbook.js";

test("SetupSpellLevels reads named levels and applies specialist and domain slots", (t) => {
	const prior = getGuiDictionary();
	const vars = new Map();
	setGuiDictionary(vars);
	t.after(() => setGuiDictionary(prior));
	const table = new Table("2DA V1.0\n0\n1 2 3\n3 2 0 1\n7 3 1 0");
	const read = [];
	const svc = {
		gameType: "bg2",
		gameData: {
			loadTable(ref) {
				read.push(ref);
				return table;
			},
		},
		hasResource: () => false,
	};
	let kit = 0;
	const slots = [];
	const pc = {
		getStat: () => kit,
		spellbook: {
			setMemorizableSpellsCount: (count, _type, level) => {
				slots[level] = count;
			},
		},
	};
	vars.set("MAGESCHOOL", 1);
	assert.equal(setupSpellLevels(pc, "MXSPLWIZ", IE_SPELL_TYPE_WIZARD, 3, svc), 5);
	assert.deepEqual(slots, [3, 0, 2]);
	assert.equal(setupSpellLevels(pc, "MXSPLDRU", IE_SPELL_TYPE_PRIEST, 1, svc), 0);
	assert.deepEqual(slots, [0, 0, 0]);
	assert.deepEqual(read, ["MXSPLWIZ", "MXSPLPRS"]);

	svc.gameType = "iwd2";
	assert.equal(setupSpellLevels(pc, "MXSPLWIZ", IE_IWD2_SPELL_WIZARD, 3, svc), 5);
	kit = 0x4000;
	assert.equal(setupSpellLevels(pc, "MXSPLWIZ", IE_IWD2_SPELL_WIZARD, 3, svc), 3);
	assert.deepEqual(slots, [2, 0, 1]);
	assert.equal(setupSpellLevels(pc, "MXSPLPRS", IE_IWD2_SPELL_DOMAIN, 3, svc), 2);
	assert.deepEqual(slots, [1, 0, 1]);
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} CharGen6 resets picks and rebuilds arcane and divine slots`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		const prior = getGuiDictionary();
		t.after(() => {
			setGuiDictionary(prior);
			resetCommonTables();
		});
		const path = gameFolder(`${install}/`);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: {
				warning() {},
				debug() {},
				message() {},
				error() {},
				once() {},
				getLevel: () => 0,
			},
		});
		const tables = loadCommonTables(eng.gameData);
		const vars = getGuiDictionary();
		const classId = tables.ClassText.queryFieldSigned("CLERIC_MAGE", "CLASSID");
		assert.ok(classId);
		const pc = eng.createPartyMember({ classId, level: 1 });
		pc.setBase(IE.IE_LEVEL2, 5);
		pc.setBase(IE.IE_ALIGNMENT, 0x22);
		const skill = eng.gameData.loadTable("skills").queryFieldUnsigned(2, "ID");
		pc.setBase(skill, 99);
		pc.setBase(IE.IE_HATEDRACE, 88);
		for (const key of ["Skill 2", "SkillBase 2", "Prof 0", "ProfBase 0", "HatedRace"])
			vars.set(key, 99);
		const wizard = IE_SPELL_TYPE_WIZARD;
		const priest = IE_SPELL_TYPE_PRIEST;
		const innate = IE_SPELL_TYPE_INNATE;
		const book = pc.spellbook;
		book.setMemorizableSpellsCount(10, wizard, 8);
		book.setMemorizableSpellsCount(10, priest, 6);
		book.addKnownSpell(new CREKnownSpell("SPWI901", 8, wizard));
		book.addKnownSpell(new CREKnownSpell("SPPR701", 6, priest));
		book.addKnownSpell(new CREKnownSpell("SPCL211", 0, innate));
		// CharGen6.py:97 ends in `DisplayOverview()`, the CharGenCommon module function
		// (never an `svc` member), so the step is observed through the window it loads and
		// the `Step` var it publishes (CharGenCommon.py:27–35). A control-less window keeps
		// this test on the chargen-6 law while `gui-chargen-overview.test.js` drives the
		// overview itself against the real CHU.
		const loads = [];
		const overviewWindow = { getControl: () => null, focus: () => {} };
		const svc = {
			gameType: eng.gameType,
			gameData: eng.gameData,
			loadWindow: (id, pack) => {
				loads.push([id, pack]);
				return overviewWindow;
			},
			getString: (ref) => eng.getString(ref),
			getVar: (name) => vars.get(name),
			setVar: (name, value) => vars.set(name, value),
			setNextScript: () => {},
			getPlayer: () => pc,
		};
		openCharGenSkillsOverview(pc, svc);

		const track = tables.ClassSkills;
		const arcane = eng.gameData.loadTable(track.queryField("CLERIC_MAGE", "MAGESPELL"));
		const divine = eng.gameData.loadTable(track.queryField("CLERIC_MAGE", "CLERICSPELL"));
		assert.ok(arcane.queryFieldSigned("5", "3") > 0);
		assert.equal(book.getMemorizableSpellsCount(wizard, 2), arcane.queryFieldSigned("5", "3"));
		assert.equal(book.getMemorizableSpellsCount(priest, 0), divine.queryFieldSigned("1", "1"));
		assert.equal(book.getMemorizableSpellsCount(priest, 1), 0);
		assert.ok(book.getKnownSpellsCount(priest, 0) > 0);
		const knownPriest = book.getKnownSpellsCount(priest, 0);
		for (const [type, index] of [
			[wizard, 8],
			[priest, 6],
		]) {
			assert.equal(book.getMemorizableSpellsCount(type, index), 0);
			assert.equal(book.getKnownSpellsCount(type, index), 0);
		}
		assert.equal(book.getKnownSpellsCount(innate, 0), 1);
		assert.equal(pc.getBase(skill), 0);
		assert.equal(pc.getBase(IE.IE_HATEDRACE), 88);
		for (const key of ["Skill 2", "SkillBase 2", "Prof 0", "ProfBase 0", "HatedRace"])
			assert.equal(vars.get(key), 0);
		openCharGenSkillsOverview(pc, svc);
		assert.equal(book.getKnownSpellsCount(priest, 0), knownPriest);
		assert.deepEqual(loads, [
			[0, "GUICG"],
			[0, "GUICG"],
		]);
		assert.equal(vars.get("Step"), 6);

		if (edition === "EE") {
			const sorcererId = tables.ClassText.queryFieldSigned("SORCERER", "CLASSID");
			const disciple = eng.createPartyMember({ classId: sorcererId, level: 5 });
			const kitIndex = tables.KitList.findTableValue("ROWNAME", "DRAGON_DISCIPLE");
			assert.ok(kitIndex > 0);
			disciple.setBase(IE.IE_KIT, 0x4000 | kitIndex);
			openCharGenSkillsOverview(disciple, svc);
			const discipleTable = eng.gameData.loadTable("MXSPLDD");
			const slots = discipleTable.queryFieldSigned("5", "1");
			assert.ok(slots > 0);
			assert.equal(disciple.spellbook.getMemorizableSpellsCount(wizard, 0), slots + 1);
			assert.equal(loads.length, 3);
			assert.equal(vars.get("Step"), 6);
		}
	});
}
