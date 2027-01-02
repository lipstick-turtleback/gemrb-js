// r1856 — the nine Actor.js methods that no test named (§7.2 item 3 slice):
//   getDisarmingTrap / resetAttackProjectile / getShamanLevel / forceOverrideAction /
//   changeSorcererType / createDerivedStatsIWD2 / initStatsOnLoad / setFeat / dumpMaxValues.
// Each was read against its Actor.cpp / Actor.h counterpart in
// audit-actor-unmentioned-2026-12-06.md before these pins were written.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE_ANI } from "../src/core/CharAnimations.js";
import { Actor, BitOp, Feat, IE, IF } from "../src/index.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.owner ?? ""} ${m.level} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("getDisarmingTrap answers the stored id as an unsigned dword (Actor.h:1092–1093)", () => {
	const a = new Actor();
	a.setDisarmingTrap(-1);
	assert.equal(a.getDisarmingTrap(), 0xffffffff);
	a.setDisarmingTrap(0x1234);
	assert.equal(a.getDisarmingTrap(), 0x1234);
});

test("resetAttackProjectile forgets the cached projectile, and getShamanLevel is class 11 (Actor.h:711,1021)", () => {
	const a = new Actor();
	a.attackProjectile = { tag: "arrow" };
	a.resetAttackProjectile();
	assert.equal(a.attackProjectile, null);

	const asked = [];
	a.getClassLevel = (cls) => {
		asked.push(cls);
		return 9;
	};
	assert.equal(a.getShamanLevel(), 9);
	assert.deepEqual(asked, [11]);
	// The injected seam wins when it is wired.
	a.services.getShamanLevel = () => 4;
	assert.equal(a.getShamanLevel(), 4);
});

test("forceOverrideAction stops and queues a generated action, and logs an unparseable one (Actor.cpp:3964–3974)", () => {
	const a = new Actor();
	const calls = [];
	a.stop = () => calls.push("stop");
	a.addAction = (action) => calls.push(action);
	const runtime = { generateAction: (s) => ({ actionID: 7, text: s }) };
	a.forceOverrideAction("AttackReevaluate([GOODCUTOFF],10)", runtime);
	assert.deepEqual(calls, ["stop", { actionID: 7, text: "AttackReevaluate([GOODCUTOFF],10)" }]);

	const bad = new Actor();
	bad.stop = () => calls.push("bad-stop");
	bad.addAction = () => calls.push("bad-add");
	const before = calls.length;
	const { lines } = captureLogs(() =>
		bad.forceOverrideAction("Nonsense()", { generateAction: () => null }),
	);
	assert.equal(calls.length, before, "nothing is stopped or queued");
	assert.ok(
		lines.some((l) => l.includes("ForceOverrideAction: cannot generate 'Nonsense()'")),
		`missing log in ${JSON.stringify(lines)}`,
	);
});

test("changeSorcererType maps bookTypes onto the spellbook's sorcerer mask (Actor.cpp:1065–1094)", () => {
	const make = ({ third = false, bookTypes = [], classcount = 3 } = {}) => {
		const seen = [];
		const a = new Actor({ classcount, bookTypes, iwd2SPLTypes: [3, 4, 5], spellbook: null });
		a.third = third;
		a.spellbook = { setBookType: (v) => seen.push(v) };
		return { a, seen };
	};
	let { a, seen } = make({ bookTypes: [2] });
	a.changeSorcererType(0);
	assert.deepEqual(seen, [1 << 1], "arcane sorcerer: 1 << IE_SPELL_TYPE_WIZARD (1)");
	({ a, seen } = make({ bookTypes: [3] }));
	a.changeSorcererType(0);
	assert.deepEqual(seen, [1 << 0], "divine sorcerer: 1 << IE_SPELL_TYPE_PRIEST (0)");
	({ a, seen } = make({ bookTypes: [0, 0, 5] }));
	a.changeSorcererType(2);
	assert.deepEqual(seen, [1 << 10], "IE_IWD2_SPELL_SHAPE (10)");
	// 3E: the per-class iwd2SPLTypes entry replaces the fixed book ids.
	({ a, seen } = make({ third: true, bookTypes: [2] }));
	a.changeSorcererType(0);
	assert.deepEqual(seen, [1 << 3], "3E: 1 << iwd2SPLTypes[0] (3)");
	// Out-of-range class and unknown book type both clear the mask.
	({ a, seen } = make({ bookTypes: [9] }));
	a.changeSorcererType(0);
	assert.deepEqual(seen, [0]);
	({ a, seen } = make({ bookTypes: [2], classcount: 1 }));
	a.changeSorcererType(4);
	assert.deepEqual(seen, [0]);
});

test("createDerivedStatsIWD2 guards PC classes and derives backstab + turn undead (Actor.cpp:10610–10644)", () => {
	// A non-PC class id (>= classcount) leaves the derived stats untouched.
	const npc = new Actor({ classcount: 2 });
	npc.BaseStats[IE.IE_CLASS] = 5;
	npc.BaseStats[IE.IE_TURNUNDEADLEVEL] = 77;
	npc.createDerivedStatsIWD2();
	assert.equal(npc.BaseStats[IE.IE_TURNUNDEADLEVEL], 77);

	const pc = new Actor({
		classcount: 2,
		// one class slot maps to class 0; the rest are out of range and skipped.
		classesiwd2: [0, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9],
		turnLevelOffset: [2],
	});
	pc.BaseStats[IE.IE_CLASS] = 0;
	pc.setupFist = () => {};
	pc.getThiefLevel = () => 3;
	pc.getClassLevel = () => 5;
	for (const name of [
		"getFighterLevel",
		"getMageLevel",
		"getBarbarianLevel",
		"getBardLevel",
		"getClericLevel",
		"getDruidLevel",
		"getMonkLevel",
		"getPaladinLevel",
		"getRangerLevel",
		"getSorcererLevel",
		"getShamanLevel",
	]) {
		pc[name] = () => 0;
	}
	pc.createDerivedStatsIWD2();
	assert.equal(pc.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER], 2, "(3+1)/2");
	assert.equal(pc.BaseStats[IE.IE_TURNUNDEADLEVEL], 4, "level + 1 - offset for the one class");
});

test("initStatsOnLoad picks the stance from STATE_ID/animation and re-derives the stats (Actor.cpp:6217–6251)", () => {
	const make = ({ state = 0, animType = 0 } = {}) => {
		const calls = [];
		const a = new Actor({ classcount: 2, getString: () => "" });
		a.BaseStats[IE.IE_STATE_ID] = state;
		a.BaseStats[IE.IE_ANIMATION_ID] = 3;
		a.BaseStats[IE.IE_HITPOINTS] = 20;
		a.BaseStats[IE.IE_CON] = 16;
		a.setAnimationID = (id) => calls.push(["anim", id]);
		a.setStance = (s) => calls.push(["stance", s]);
		a.deactivate = () => calls.push(["deactivate"]);
		a.getAnims = () => ({ getAnimType: () => animType });
		a.setWait = (w) => calls.push(["wait", w]);
		a.createDerivedStats = () => calls.push(["derived"]);
		a.getHpAdjustment = () => 4;
		a.setBaseHP = (hp) => calls.push(["hp", hp]);
		a.setupFist = () => calls.push(["fist"]);
		a.svc().addBonusSpells = (actor) => calls.push(["bonus", actor === a]);
		return { a, calls };
	};

	let { a, calls } = make({ state: IE.STATE_DEAD });
	a.initStatsOnLoad();
	assert.deepEqual(calls.slice(0, 4), [
		["anim", 3],
		["stance", IE_ANI.TWITCH],
		["deactivate"],
		["derived"],
	]);
	assert.ok(a.InternalFlags & IF.REALLYDIED);
	assert.ok(
		calls.some(([k, v]) => k === "hp" && v === 24),
		"base hp + adjustment",
	);
	assert.ok(calls.some(([k]) => k === "bonus"));
	assert.equal(a.Modified[IE.IE_CON], 16, "IE_CON is refreshed before GetHpAdjustment");

	({ a, calls } = make({ state: IE.STATE_SLEEP }));
	a.initStatsOnLoad();
	assert.equal(calls.find(([k]) => k === "stance")[1], IE_ANI.SLEEP);

	({ a, calls } = make({ animType: 17 }));
	a.initStatsOnLoad();
	assert.deepEqual(
		calls.filter(([k]) => k === "stance" || k === "wait"),
		[
			["stance", IE_ANI.EMERGE],
			["wait", 15],
		],
	);
	assert.equal(a.InternalFlags & IF.REALLYDIED, 0);

	({ a, calls } = make());
	a.initStatsOnLoad();
	assert.equal(calls.find(([k]) => k === "stance")[1], IE_ANI.AWAKE);
});

test("setFeat writes the Feat bitfield over IE_FEATS1, honouring Feat.count and the BitOp (Actor.cpp:10075–10085)", () => {
	const a = new Actor();
	const last = Feat.count - 1;
	a.setFeat(0, BitOp.OR);
	assert.equal(a.BaseStats[IE.IE_FEATS1] & 1, 1);
	a.setFeat(0, BitOp.NAND);
	assert.equal(a.BaseStats[IE.IE_FEATS1] & 1, 0);
	// 32 feats per stat word.
	a.setFeat(32, BitOp.OR);
	assert.equal(a.BaseStats[IE.IE_FEATS1 + 1] & 1, 1, "feat 32 lives in the next word");
	a.setFeat(last, BitOp.OR);
	const word = IE.IE_FEATS1 + (last >> 5);
	assert.equal(a.BaseStats[word] & (1 << (last & 31)), 1 << (last & 31));
	const snapshot = Array.from(a.BaseStats);
	a.setFeat(Feat.count, BitOp.OR);
	assert.deepEqual(Array.from(a.BaseStats), snapshot, "out-of-range feats are ignored");
});

test("a feat index outside 0–255 wraps to its low byte, because the enum is uint8_t (ie_feats.h:12)", () => {
	// The BCS action and the Python binding both hand SetFeatValue/GetFeat a
	// \`static_cast<Feat>(intParameter)\` (Actions.cpp:7016, GUIScript.cpp:10338) and \`Feat\` is
	// \`enum class Feat : uint8_t\`, so -1 becomes 255 and is out of range — it must not fold into a
	// live bit of the last feats word (found-issues FEAT-1).
	const a = new Actor();
	const snapshot = Array.from(a.BaseStats);
	a.setFeat(-1, BitOp.OR);
	a.setFeatValue(-1, 5);
	assert.deepEqual(Array.from(a.BaseStats), snapshot, "0xffffffff is feat 255, above Feat.count");
	assert.equal(a.getFeat(-1), -1, "and reads back as out of range too");

	// The wrap is the storage, not a clamp: -200 is 56 in a uint8_t, so it is a real feat.
	a.setFeat(-200, BitOp.OR);
	const word = IE.IE_FEATS1 + (56 >> 5);
	assert.equal(a.BaseStats[word] & (1 << (56 & 31)), 1 << (56 & 31));
	assert.equal(a.getFeat(-200), 1);
	// The modulus on the positive side too: a `% 96` "fix" would make 300 a live feat.
	a.setFeat(300, BitOp.OR);
	assert.equal(a.getFeat(300), 1);
	assert.equal(a.getFeat(44), 1);
	assert.equal(a.getFeat(95), 0, "300 wraps to 44; feat 95 stays clear");
});

test("dumpMaxValues logs every stat through the injected symbol table (Actor.cpp:5029–5038, #if 0)", () => {
	// The field is `maximumValues` (MAXIMUM_VALUES, Actor.js:1023) — `maximum_values` is the
	// spelling of the dead `#if 0` body and exists nowhere in the port (W19-S3-03).
	const a = new Actor({
		loadSymbol: (table) => (table === "stats" ? { getValue: (i) => `stat${i}` } : null),
	});
	a.maximumValues = new Array(4).fill(7);
	const { lines } = captureLogs(() => a.dumpMaxValues());
	assert.ok(lines.length >= 4, `expected a line per stat, got ${JSON.stringify(lines)}`);
	assert.ok(
		lines.some((l) => l.includes("0(stat0) 7")),
		`got ${JSON.stringify(lines)}`,
	);
	// No symbol table → nothing to name the stats, nothing logged.
	const silent = new Actor({ loadSymbol: () => null });
	const second = captureLogs(() => silent.dumpMaxValues());
	assert.deepEqual(second.lines, []);
});
