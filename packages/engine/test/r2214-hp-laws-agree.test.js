// r2214/r2215 — the GUI and facade HP paths must agree.
//
// `GUIScripts/LUCommon.js setupHP` (the authored chargen/level-up path, LUCommon.py:331–457) and
// `core/CharGen.js setupHP` (what `core/LevelUp.js` — the host facade's `eng.levelUp` — calls) used
// to be two implementations of the same upstream function. R21-HP-01 recorded that as rule-11 debt;
// r2215 moved the arithmetic into one function (`core/CharGen.js hpTableGain`), so what remains to
// compare is each caller's class-row resolution and its placement of the divisor.
//
// This pin drives both on retail BG2:EE data:
//   - max-HP branch (difficulty < 3): deterministic, compares the whole resolution chain, kit
//     included (`DWARVEN_DEFENDER` → hpclass HPBARB, the R10 kit divergence);
//   - roll branch (difficulty 3, "Maximum HP" off): dice, so both runs are seeded identically — they
//     now agree by construction, which is exactly the property the two copies could not promise.
//
// The first version of the probe compared them at the default difficulty and "found" a divergence;
// the numbers were dice. Recorded so the next round does not repeat it.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition");

test("the GUI and facade HP paths agree on retail data", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { IE } = await import("../src/index.js");
	const { seedInstance } = await import("@gemrb-js/formats/core/RNG.js");
	const { setupHP: guiSetupHP } = await import("../src/GUIScripts/LUCommon.js");
	const { initActorTables, setupHP: coreSetupHP } = await import("../src/core/CharGen.js");
	const quiet = () => {};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: quiet,
			error: quiet,
			message: quiet,
			debug: quiet,
			once: quiet,
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
	const svc = eng.guiScriptSvc();
	const tables = initActorTables(eng.gameData);

	const make = (classId, level, kit = null) => {
		const pc = eng.createPartyMember({
			classId,
			level,
			name: `HP${classId}`,
			abilities: { con: 16 },
		});
		pc.setBase(IE.IE_CON, 16);
		pc.setBase(IE.IE_MAXHITPOINTS, 0);
		pc.Modified[IE.IE_MAXHITPOINTS] = 0;
		// the kit encoding SetupHP reads: 0x4000 | kitlist row index (GUICommon.py:308–310)
		if (kit) pc.setBase(IE.IE_KIT, 0x4000 | kit);
		return pc;
	};
	// DWARVEN_DEFENDER is the kit whose hpclass row is HPBARB, not HPFIGHTER (R10 kit divergence)
	const kitList = eng.gameData.loadTable("kitlist");
	const dwarf = kitList?.getRowIndex("DWARVEN_DEFENDER") ?? -1;
	const kit = dwarf > 0 ? dwarf : null;

	const compare = (label, { classId, level, kitIndex = null }) => {
		// max-HP branch: both gates off the roll, so the arithmetic is deterministic
		svc.setVar("Difficulty Level", 1);
		svc.setVar("Maximum HP", 0);
		const guiActor = make(classId, level, kitIndex);
		guiSetupHP(guiActor, svc);
		const guiHP = guiActor.getBase(IE.IE_MAXHITPOINTS);
		const coreHP = coreSetupHP(make(classId, level, kitIndex), eng.gameData, tables, {
			getVar: (name) => svc.getVar?.(name) ?? 0,
			isAnyEE: true,
			isBG1: false,
		});
		assert.equal(guiHP, coreHP, `${label}: the page path and the facade path agree`);
		assert.ok(guiHP > 0, `${label}: the law actually granted HP (${guiHP})`);
		return guiHP;
	};

	// IE_CLASS is 1-based on BG2:EE (measured id2ClassName): 2 = FIGHTER, 8 = FIGHTER_CLERIC,
	// 9 = FIGHTER_THIEF (multi)
	const plain = [
		{ label: "fighter 5", classId: 2, level: 5 },
		{ label: "fighter/cleric 9", classId: 8, level: 9 },
		{ label: "fighter/thief 5", classId: 9, level: 5 },
	];
	for (const c of plain) compare(c.label, c);

	if (kit) {
		const plainFighter = compare("fighter 5 (no kit)", { classId: 2, level: 5 });
		const dwarfFighter = compare("fighter 5 + DWARVEN_DEFENDER", {
			classId: 2,
			level: 5,
			kitIndex: kit,
		});
		// the kit row must actually change the die (HPBARB), else the kit arm is untested
		assert.notEqual(
			dwarfFighter,
			plainFighter,
			"DWARVEN_DEFENDER takes its hpclass row from the kit",
		);
	}

	// roll branch: both runs draw from the same state, so one arithmetic means equal numbers
	svc.setVar("Difficulty Level", 3);
	svc.setVar("Maximum HP", 0);
	const guiRoll = make(2, 7);
	seedInstance(987654321);
	guiSetupHP(guiRoll, svc);
	const guiRolled = guiRoll.getBase(IE.IE_MAXHITPOINTS);
	// the actor is built BEFORE the seed: CreatePartyMember rolls starting gold and would
	// otherwise shift the dice between the two runs
	const coreRoll = make(2, 7);
	seedInstance(987654321);
	const coreRolled = coreSetupHP(coreRoll, eng.gameData, tables, {
		getVar: (name) => svc.getVar?.(name) ?? 0,
		isAnyEE: true,
		isBG1: false,
	});
	assert.equal(guiRolled, coreRolled, "the seeded roll branch agrees");
	assert.ok(guiRolled > 0 && guiRolled <= 7 * 10, `seven d10 levels (${guiRolled})`);
});
