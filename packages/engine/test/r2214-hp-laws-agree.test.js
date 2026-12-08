// r2214 — the two HP laws must agree while both exist.
//
// `GUIScripts/LUCommon.js setupHP` (the authored chargen/level-up path, LUCommon.py:331–457) and
// `core/CharGen.js setupHP` (what `core/LevelUp.js` — the host facade's `eng.levelUp` — calls) are
// two implementations of the same upstream function. R20-TEST-04 recorded that as rule-11 debt;
// before scheduling the refactor, this pin measures whether they *behave* the same:
//
//   - with `Difficulty Level` < 3 both take upstream's max-HP branch (`rolls × sides + bonus`,
//     divided for multiclass), so the comparison is deterministic and any difference is the law;
//   - the roll branch (`Difficulty Level >= 3` with `Maximum HP` off) draws dice in both, so it
//     cannot be compared value-for-value — that is exactly what the single-home refactor would fix.
//
// The first version of the probe compared them with difficulty at its default and "found" a
// divergence; the numbers were dice. Recorded so the next round does not repeat it.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition", import.meta.url).pathname,
);

test("the GUI and facade HP laws agree on the max-HP branch (single and multiclass)", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { IE } = await import("../src/index.js");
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
	// Both gates read these two variables; difficulty 1 means "max HP", never a roll.
	svc.setVar("Difficulty Level", 1);
	svc.setVar("Maximum HP", 0);
	const tables = initActorTables(eng.gameData);

	const make = (classId, level) => {
		const pc = eng.createPartyMember({
			classId,
			level,
			name: `HP${classId}`,
			abilities: { con: 16 },
		});
		pc.setBase(IE.IE_CON, 16);
		pc.setBase(IE.IE_MAXHITPOINTS, 0);
		pc.Modified[IE.IE_MAXHITPOINTS] = 0;
		return pc;
	};

	// class 2 = fighter, 8 = mage, 9 = fighter/mage (multi)
	const cases = [
		{ label: "fighter 5", classId: 2, level: 5 },
		{ label: "mage 9", classId: 8, level: 9 },
		{ label: "fighter/mage 5", classId: 9, level: 5 },
	];
	for (const { label, classId, level } of cases) {
		const guiActor = make(classId, level);
		guiSetupHP(guiActor, svc);
		const guiHP = guiActor.getBase(IE.IE_MAXHITPOINTS);

		const coreActor = make(classId, level);
		const coreHP = coreSetupHP(coreActor, eng.gameData, tables, {
			getVar: (name) => svc.getVar?.(name) ?? 0,
			isAnyEE: true,
			isBG1: false,
		});

		assert.equal(guiHP, coreHP, `${label}: the authored law and the facade law agree`);
		assert.ok(guiHP > 0, `${label}: the law actually granted HP (${guiHP})`);
	}
});
