// r2223 — the facade's level-up end to end, including that a repeat call is a no-op.
//
// `levelUpActor` is the host facade's whole chain: `prepareLevelUpActor` (LevelUp.py:148–182 —
// resolve the gained levels, then the Setup* laws) and its `commit` half (LevelUp.py:471–491 — write
// the new level stats, the CLAB entries and the proficiency points, then reactivate a base class if
// the new one overtook it). R20-TEST-04 notes that no test spanned the chain; r2217/r2221 pinned the
// numbers it writes, this pins its *state machine* on retail BG2:EE data:
//
//   level 5 at 32 000 xp → one call → level 6, HP by the fighter die, THAC0 and lore by one step;
//   a second call with the same XP → `not-enough-xp`, and nothing (level, HP, XP) moves;
//   XP raised to the next threshold → level 7.
//
// The idempotence half is the important one: a `commit` that did not write the level stat would let a
// caller re-grant the same level forever.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition", import.meta.url).pathname,
);

test("the facade levels a fighter up exactly once per threshold", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { IE } = await import("../src/index.js");
	const { initActorTables } = await import("../src/core/CharGen.js");
	const { canLevelUp, levelUpActor } = await import("../src/core/LevelUp.js");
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
	// the deterministic max-HP branch, so the gain is d10 exactly
	svc.setVar("Difficulty Level", 1);
	svc.setVar("Maximum HP", 0);
	const tables = initActorTables(eng.gameData);
	const opts = { getVar: (name) => svc.getVar?.(name) ?? 0, isAnyEE: true, isBG1: false };

	const pc = eng.createPartyMember({ classId: 2, level: 5, name: "L", abilities: { con: 16 } });
	pc.setBase(IE.IE_XP, 32000); // fighter's level-6 threshold
	const snapshot = () => ({
		level: pc.getBase(IE.IE_LEVEL),
		xp: pc.getBase(IE.IE_XP),
		maxhp: pc.getBase(IE.IE_MAXHITPOINTS),
		tohit: pc.getBase(IE.IE_TOHIT),
		lore: pc.getBase(IE.IE_LORE),
	});

	const before = snapshot();
	assert.equal(canLevelUp(pc, eng.gameData, tables, opts).can, true, "level 6 is available");

	const first = levelUpActor(pc, eng.gameData, tables, opts);
	assert.equal(first.ok, true);
	assert.deepEqual(
		first.classes.map((c) => [c.name, c.level, c.newLevel]),
		[["FIGHTER", 5, 6]],
		"one fighter level",
	);
	const after = snapshot();
	assert.equal(after.level, 6, "the level stat was written");
	assert.equal(after.maxhp - before.maxhp, 10, "one fighter die (max-HP branch)");
	assert.ok(after.tohit < before.tohit, "THAC0 improved");
	assert.ok(after.lore > before.lore, "lore grew");

	// the idempotence half: the same XP must not grant the level again
	const repeat = levelUpActor(pc, eng.gameData, tables, opts);
	assert.equal(repeat.ok, false);
	assert.equal(repeat.reason, "not-enough-xp");
	assert.deepEqual(snapshot(), after, "a refused level-up writes nothing");

	pc.setBase(IE.IE_XP, 64000); // the level-7 threshold
	const second = levelUpActor(pc, eng.gameData, tables, opts);
	assert.equal(second.ok, true, "the next threshold levels again");
	assert.equal(snapshot().level, 7);
});
