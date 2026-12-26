// r2217 — the level-up facade grants exactly what the authored page functions grant.
//
// `R20-TEST-04` also notes that no test spans the level-up chain end to end. The chain's numeric
// half is `prepareLevelUpActor` (`core/LevelUp.js`, ported from LevelUp.py:148–182): it resolves the
// gained levels, then calls the `Setup*` laws. The authored path resolves the same levels in
// LUProgression and calls the `GUIScripts/LUCommon.js` copies with explicit levels and level diffs.
// This pin runs both on retail BG2:EE data and compares every stat they write — HP, the five saves,
// THAC0 and lore — for a single class, two multiclasses, and the case where the shared XP only
// advances ONE of two classes (LUCommon.py's per-class `Levels`/`LevelDiff` pair is exactly for that).
//
// r2221 adds the one `SetupHP` branch the first version left out: a **dual class**, whose HP is held
// until the new class passes the old level (LUCommon.py:355–358) and then comes from the NEW class's
// die. Upstream passes a dual's levels new-class-first (LevelUp.py appends `Dual[2]` then `Dual[1]`),
// which is what makes `Levels[0] <= Levels[1]` mean "not reactivated yet".
//
// The stat indices of `canLevelUp` matter: it answers `{name, level, newLevel}`, and the pages take
// the NEW levels plus `newLevel - level`. Reading `level` there (the first version of the r2217
// probe did) makes the page path apply the old levels and "diverges" by an off-by-one that is not
// there. Recorded so the next round does not repeat it.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition", import.meta.url).pathname,
);

test("the facade's level-up writes what the page functions write", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { IE } = await import("../src/index.js");
	const { initActorTables } = await import("../src/core/CharGen.js");
	const { prepareLevelUpActor } = await import("../src/core/LevelUp.js");
	const {
		setupHP: pageHP,
		setupLore: pageLore,
		setupSavingThrows: pageSaves,
		setupThaco: pageThaco,
	} = await import("../src/GUIScripts/LUCommon.js");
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
	// a deterministic branch: both sides take rolls*sides+bonus instead of dice
	svc.setVar("Difficulty Level", 1);
	svc.setVar("Maximum HP", 0);
	const tables = initActorTables(eng.gameData);
	const SAVES = [
		IE.IE_SAVEVSDEATH,
		IE.IE_SAVEVSWANDS,
		IE.IE_SAVEVSPOLY,
		IE.IE_SAVEVSBREATH,
		IE.IE_SAVEVSSPELL,
	];
	const STATS = [...SAVES, IE.IE_TOHIT, IE.IE_LORE, IE.IE_MAXHITPOINTS];
	const read = (pc) => [
		...SAVES.map((s) => pc.getBase(s)),
		pc.getBase(IE.IE_TOHIT),
		pc.getBase(IE.IE_LORE),
		pc.getBase(IE.IE_MAXHITPOINTS),
	];

	const make = (classId, level, xp) => {
		const pc = eng.createPartyMember({ classId, level, name: "X", abilities: { con: 16 } });
		pc.setBase(IE.IE_XP, xp);
		// a plain value every law has to overwrite, so agreement cannot be a leftover
		for (const s of STATS) pc.setBase(s, 20);
		return pc;
	};

	// classId 2 FIGHTER, 7 FIGHTER_MAGE, 9 FIGHTER_THIEF (IE_CLASS is 1-based, measured r2216).
	// XP is the *total*: a multiclass splits it evenly, so the pairs below give one gained level
	// each — except the F/T case, where the share advances the thief alone.
	const cases = [
		{ label: "fighter 5→6", classId: 2, level: 5, xp: 32000, advanced: 1 },
		{ label: "fighter/mage 5→6", classId: 7, level: 5, xp: 80000, advanced: 2 },
		{ label: "fighter/thief 5→6 (thief only)", classId: 9, level: 5, xp: 40000, advanced: 1 },
	];

	for (const c of cases) {
		const facade = make(c.classId, c.level, c.xp);
		const result = prepareLevelUpActor(facade, eng.gameData, tables, {
			getVar: (name) => svc.getVar?.(name) ?? 0,
			isAnyEE: true,
			isBG1: false,
		});
		assert.equal(result.ok, true, `${c.label}: the facade can level the character`);
		const gained = result.classes.filter((cl) => cl.newLevel > cl.level);
		assert.equal(gained.length, c.advanced, `${c.label}: ${c.advanced} class(es) advanced`);

		const page = make(c.classId, c.level, c.xp);
		const newLevels = result.classes.map((cl) => cl.newLevel);
		const diffs = result.classes.map((cl) => cl.newLevel - cl.level);
		pageHP(page, svc, newLevels, diffs);
		pageSaves(page, svc, newLevels);
		pageThaco(page, svc, newLevels);
		pageLore(page, svc, diffs);

		assert.deepEqual(
			read(facade),
			read(page),
			`${c.label}: HP, saves, THAC0 and lore agree between the facade and the pages`,
		);
		assert.notDeepEqual(read(page).slice(0, 5), [20, 20, 20, 20, 20], `${c.label}: saves written`);
		assert.ok(
			read(page)[read(page).length - 1] > 20,
			`${c.label}: HP was granted (${read(page)[read(page).length - 1]})`,
		);
	}
});

test("a dual class holds HP until it passes the old level, then uses the new class's die", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { IE } = await import("../src/index.js");
	const { initActorTables } = await import("../src/core/CharGen.js");
	const { prepareLevelUpActor } = await import("../src/core/LevelUp.js");
	const {
		setupHP: pageHP,
		setupLore: pageLore,
		setupSavingThrows: pageSaves,
		setupThaco: pageThaco,
	} = await import("../src/GUIScripts/LUCommon.js");
	const { isDualClassedDetailed } = await import("../src/GUIScripts/GUICommon.js");
	const { getCommonTables } = await import("../src/GUIScripts/CommonTables.js");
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
	svc.setVar("Difficulty Level", 1);
	svc.setVar("Maximum HP", 0);
	const tables = initActorTables(eng.gameData);
	const SAVES = [
		IE.IE_SAVEVSDEATH,
		IE.IE_SAVEVSWANDS,
		IE.IE_SAVEVSPOLY,
		IE.IE_SAVEVSBREATH,
		IE.IE_SAVEVSSPELL,
	];
	const STATS = [...SAVES, IE.IE_TOHIT, IE.IE_LORE, IE.IE_MAXHITPOINTS];
	const read = (pc) => [
		...SAVES.map((s) => pc.getBase(s)),
		pc.getBase(IE.IE_TOHIT),
		pc.getBase(IE.IE_LORE),
		pc.getBase(IE.IE_MAXHITPOINTS),
	];

	// A fighter→mage dual: the combination row (IE_CLASS 7 = FIGHTER_MAGE, MULTI 3) plus the MC_WAS
	// bits naming the class it dualed FROM — FIGHTER is 0x0008 in classes.2da's MC_WAS_ID column
	// (measured on the retail disc; the same encoding Imoen's save carries, r2210).
	const dual = (xp) => {
		const pc = eng.createPartyMember({ classId: 7, level: 5, name: "D", abilities: { con: 16 } });
		pc.setBase(IE.IE_LEVEL, 5); // the old class (fighter)
		pc.setBase(IE.IE_LEVEL2, 3); // the new class (mage)
		pc.setBase(IE.IE_MC_FLAGS, (pc.getBase(IE.IE_MC_FLAGS) & ~0xffff) | 0x0008);
		pc.Modified[IE.IE_MC_FLAGS] = pc.getBase(IE.IE_MC_FLAGS);
		pc.setBase(IE.IE_XP, xp);
		for (const s of STATS) pc.setBase(s, 20);
		return pc;
	};
	assert.deepEqual(
		isDualClassedDetailed(dual(0), true, getCommonTables()).slice(0, 3),
		[2, "FIGHTER", "MAGE"],
		"the fixture reads as a fighter→mage dual",
	);

	// upstream passes a dual's levels new-class-first (LevelUp.py:139–142 appends Dual[2] then Dual[1]),
	// which is what makes SetupHP's `Levels[0] <= Levels[1]` hold the HP until the new class passes.
	for (const xp of [20000, 40000, 90000]) {
		const facade = dual(xp);
		const result = prepareLevelUpActor(facade, eng.gameData, tables, {
			getVar: (name) => svc.getVar?.(name) ?? 0,
			isAnyEE: true,
			isBG1: false,
		});
		assert.equal(result.ok, true, `xp ${xp}: the facade can level the dual`);
		const newLevel = result.classes[0].newLevel;
		const diff = newLevel - 3;
		const page = dual(xp);
		pageHP(page, svc, [newLevel, 5], [diff, 0]);
		pageSaves(page, svc, [newLevel, 5]);
		pageThaco(page, svc, [newLevel, 5]);
		pageLore(page, svc, [diff, 0]);
		assert.deepEqual(read(facade), read(page), `xp ${xp}: the dual's write agrees`);
		if (newLevel <= 5) {
			assert.equal(
				facade.getBase(IE.IE_MAXHITPOINTS),
				20,
				`xp ${xp}: no HP while the new class has not passed the old level`,
			);
		} else {
			assert.ok(
				facade.getBase(IE.IE_MAXHITPOINTS) > 20,
				`xp ${xp}: HP resumes from the new class's die past the old level`,
			);
		}
	}
});
