// r2216 — the other three `Setup*` laws agree, and a multiclass harness member has real levels.
//
// `R20-TEST-04` says four `Setup*` laws exist twice. r2215 made HP one arithmetic; this round
// measures the rest (saves, THAC0, lore) against the GUI copies on retail BG2:EE data, in both
// shapes the engine uses: chargen (both sides read the actor's own levels) and level-up (the pages
// get explicit levels/level diffs, the facade gets resolved class rows — LevelUp.py:148–182).
//
// The comparison is only meaningful if the actor is one a real character could be, which is the
// second half of this pin: `createPartyMember` builds from the CHARBASE template, whose
// IE_LEVEL2/IE_LEVEL3 are 1, so a "level 5" fighter/thief used to answer 5/1 and every per-class
// law read a character nobody could roll. `classTables.levelStats` (CharGen.js:534–557) now sets
// every class's level stat from the requested level.
//
// IE_CLASS is 1-based on BG2:EE (measured `id2ClassName`): 1 MAGE, 2 FIGHTER, 3 CLERIC,
// 7 FIGHTER_MAGE, 9 FIGHTER_THIEF. The earlier r2214 pin labelled 8/9 as mage/fighter-mage; they
// are FIGHTER_CLERIC/FIGHTER_THIEF, corrected there in the same round.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition", import.meta.url).pathname,
);

test("a multiclass party member carries one level stat per class", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { IE } = await import("../src/index.js");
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
	const levels = (pc) => [IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3].map((s) => pc.getBase(s));

	// 9 = FIGHTER_THIEF (levels ride IE_LEVEL + IE_LEVEL2), 10 = FIGHTER_MAGE_THIEF (all three)
	assert.deepEqual(levels(eng.createPartyMember({ classId: 9, level: 5 })), [5, 5, 1]);
	assert.deepEqual(levels(eng.createPartyMember({ classId: 10, level: 7 })), [7, 7, 7]);
	// a single class still only uses IE_LEVEL, and must be untouched
	assert.deepEqual(levels(eng.createPartyMember({ classId: 2, level: 4 })), [4, 1, 1]);
});

test("saves, THAC0 and lore agree between the page path and the facade", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { IE } = await import("../src/index.js");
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
	const {
		initActorTables,
		setupSavingThrows: cSaves,
		setupThaco: cThaco,
		setupLore: cLore,
	} = await import("../src/core/CharGen.js");
	const {
		setupSavingThrows: gSaves,
		setupThaco: gThaco,
		setupLore: gLore,
	} = await import("../src/GUIScripts/LUCommon.js");
	const tables = initActorTables(eng.gameData);
	const SAVES = [
		IE.IE_SAVEVSDEATH,
		IE.IE_SAVEVSWANDS,
		IE.IE_SAVEVSPOLY,
		IE.IE_SAVEVSBREATH,
		IE.IE_SAVEVSSPELL,
	];
	const STATS = [...SAVES, IE.IE_TOHIT, IE.IE_LORE];
	// a plain value so the two laws have to write, not agree on a leftover
	const make = (classId, level) => {
		const pc = eng.createPartyMember({ classId, level, name: "X", abilities: { con: 16 } });
		for (const s of STATS) pc.setBase(s, 20);
		return pc;
	};
	const read = (pc) => [
		...SAVES.map((s) => pc.getBase(s)),
		pc.getBase(IE.IE_TOHIT),
		pc.getBase(IE.IE_LORE),
	];

	// classId, level, the class rows (name order matters: levelStats rides it)
	const shapes = [
		{ label: "fighter", classId: 2, level: 5, rows: [{ name: "FIGHTER", level: 5, diff: 5 }] },
		{ label: "mage", classId: 1, level: 9, rows: [{ name: "MAGE", level: 9, diff: 9 }] },
		{ label: "cleric", classId: 3, level: 7, rows: [{ name: "CLERIC", level: 7, diff: 7 }] },
		{
			label: "fighter/thief",
			classId: 9,
			level: 5,
			rows: [
				{ name: "FIGHTER", level: 5, diff: 5 },
				{ name: "THIEF", level: 5, diff: 5 },
			],
		},
		{
			label: "fighter/mage",
			classId: 7,
			level: 5,
			rows: [
				{ name: "FIGHTER", level: 5, diff: 5 },
				{ name: "MAGE", level: 5, diff: 5 },
			],
		},
	];

	// chargen shape: both sides read the actor's own levels
	for (const s of shapes) {
		const page = make(s.classId, s.level);
		gSaves(page, svc);
		gThaco(page, svc);
		gLore(page, svc);
		const facade = make(s.classId, s.level);
		cSaves(facade, eng.gameData, tables, s.rows);
		cThaco(facade, eng.gameData, tables, s.rows);
		cLore(facade, eng.gameData, tables, s.rows);
		assert.deepEqual(read(page), read(facade), `${s.label} chargen: saves/THAC0/lore agree`);
		assert.notDeepEqual(read(page).slice(0, 5), [20, 20, 20, 20, 20], `${s.label}: saves written`);
	}

	// level-up shape: one gained level per class, explicit on the page side
	const gains = shapes.map((s) => ({
		...s,
		rows: s.rows.map((r) => ({ ...r, level: r.level + 1, diff: 1 })),
	}));
	for (const s of gains) {
		const page = make(s.classId, s.level);
		gSaves(
			page,
			svc,
			s.rows.map((r) => r.level),
		);
		gThaco(
			page,
			svc,
			s.rows.map((r) => r.level),
		);
		gLore(
			page,
			svc,
			s.rows.map((r) => r.diff),
		);
		const facade = make(s.classId, s.level);
		cSaves(facade, eng.gameData, tables, s.rows);
		cThaco(facade, eng.gameData, tables, s.rows);
		cLore(facade, eng.gameData, tables, s.rows);
		assert.deepEqual(read(page), read(facade), `${s.label} level-up: saves/THAC0/lore agree`);
	}
});
