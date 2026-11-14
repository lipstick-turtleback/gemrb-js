// Batch 71 — GetReaction / GetHappiness (round 538).
// Pins GSUtils.cpp:69–120, including the swapped-Clamp rmodchr quirk
// (Clamp<int>(0, CHR-1, 24) = max(CHR-1, 0), no upper clamp).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Actor,
	GFFlags,
	getHappiness,
	getReaction,
	IE,
	Scriptable,
	ScriptableType,
	Table,
} from "../src/index.js";

const rmodrep = new Table("2DA V1.0\n0\nLOW MID HIGH\nVAL -2 0 2");
// 26 columns, value == column index — exposes the missing upper clamp
const chrCols = Array.from({ length: 26 }, (_, i) => `C${i}`).join(" ");
const chrVals = Array.from({ length: 26 }, (_, i) => i).join(" ");
const rmodchr = new Table(`2DA V1.0\n0\n${chrCols}\nVAL ${chrVals}`);
const happy = new Table("2DA V1.0\n-99\nGOOD NEUTRAL EVIL\nR10 1 2 3\nR20 4 5 6\nR30 7 8 9");

const gameDataWith = (tables) => ({ loadTable: (name) => tables[name] ?? null });
const mkTarget = (services = {}) => {
	const a = new Actor(services);
	a.setBase(IE.IE_EA, IE.EA_ENEMY);
	return a;
};

test("GetReaction: base 10 without tables (GSUtils.cpp:71)", () => {
	const target = mkTarget();
	const sender = new Actor();
	assert.equal(getReaction(target, sender, gameDataWith({}), { reputation: 100 }), 10);
});

test("GetReaction: rmodrep — PC uses party reputation, others their own (GSUtils.cpp:73–83)", () => {
	const gd = gameDataWith({ rmodrep });
	const pc = mkTarget();
	pc.setBase(IE.IE_EA, IE.EA_PC);
	pc.setBase(IE.IE_REPUTATION, 0); // ignored for PCs
	assert.equal(
		getReaction(pc, new Actor(), gd, { reputation: 100 }),
		12,
		"rep 9 clamps to col 2 (+2)",
	);
	assert.equal(
		getReaction(pc, new Actor(), gd, { reputation: 0 }),
		8,
		"rep -1 clamps to col 0 (-2)",
	);
	const npc = mkTarget();
	npc.setBase(IE.IE_REPUTATION, 30);
	assert.equal(getReaction(npc, new Actor(), gd, { reputation: 0 }), 12, "own rep 30 → col 2");
});

test("GetReaction: rmodchr swapped-Clamp quirk — no upper clamp at 24 (GSUtils.cpp:85–89)", () => {
	const gd = gameDataWith({ rmodchr });
	const target = mkTarget();
	target.setBase(IE.IE_CHR, 1);
	assert.equal(getReaction(target, new Actor(), gd, {}), 10, "CHR 1 → col 0");
	target.setBase(IE.IE_CHR, 18);
	assert.equal(getReaction(target, new Actor(), gd, {}), 27, "CHR 18 → col 17");
	// bypass the stat-store clamp (maximumValues caps CHR at 25) to exercise
	// the raw computation: Clamp<int>(0, 25, 24) = max(25, min(0,24)) = 25
	target.Modified[IE.IE_CHR] = 26;
	assert.equal(getReaction(target, new Actor(), gd, {}), 35, "CHR 26 → col 25, NOT clamped to 24");
});

test("GetReaction: 3ed ranger racial-enemy penalty only (GSUtils.cpp:91–95)", () => {
	const is3ed = (f) => f === GFFlags.RULES_3ED;
	const target = mkTarget({ hasFeature: is3ed, getRangerLevel: () => 5 });
	target.setBase(IE.IE_HATEDRACE, 5);
	const sender = new Actor({ hasFeature: is3ed });
	sender.setBase(IE.IE_RACE, 5);
	// floor((5+4)/5) = 1
	assert.equal(getReaction(target, sender, gameDataWith({}), {}, is3ed), 9);
	// non-3ed: the gate never fires, even for a ranger with a hated race
	const bg2Target = mkTarget({ getRangerLevel: () => 5 });
	bg2Target.setBase(IE.IE_HATEDRACE, 5);
	const bg2Sender = new Actor();
	bg2Sender.setBase(IE.IE_RACE, 5);
	assert.equal(getReaction(bg2Target, bg2Sender, gameDataWith({}), {}), 10);
	// non-actor sender: no penalty
	assert.equal(
		getReaction(target, new Scriptable(ScriptableType.ST_DOOR), gameDataWith({}), {}, is3ed),
		10,
	);
});

test("GetHappiness: happy.2da lookup by reputation/alignment (GSUtils.cpp:100–120)", () => {
	const gd = gameDataWith({ happy });
	const a = new Actor();
	a.setBase(IE.IE_ALIGNMENT, IE.AL_GOOD);
	assert.equal(getHappiness(a, 10, gd), 1, "row 0, good col");
	a.setBase(IE.IE_ALIGNMENT, IE.AL_EVIL);
	assert.equal(getHappiness(a, 20, gd), 6, "row 1, evil col");
	a.setBase(IE.IE_ALIGNMENT, IE.AL_GE_NEUTRAL);
	assert.equal(getHappiness(a, 25, gd), 5, "25/10-1 = row 1, neutral col");
	a.setBase(IE.IE_ALIGNMENT, 0);
	assert.equal(getHappiness(a, 10, gd), 2, "unset alignment → neutral");
});

test("GetHappiness: reputation clamp 10..200 and zero arms (GSUtils.cpp:111–119)", () => {
	const gd = gameDataWith({ happy });
	const a = new Actor();
	a.setBase(IE.IE_ALIGNMENT, IE.AL_GE_NEUTRAL);
	assert.equal(getHappiness(a, 5, gd), 2, "clamps up to 10 → row 0");
	assert.equal(getHappiness(a, 250, gd), -99, "clamps to 200 → row 19 → table default");
	assert.equal(getHappiness(a, 10, gameDataWith({})), 0, "no table");
	assert.equal(getHappiness(new Scriptable(ScriptableType.ST_DOOR), 10, gd), 0, "non-actor");
	assert.equal(getHappiness(null, 10, gd), 0, "null sender");
});
