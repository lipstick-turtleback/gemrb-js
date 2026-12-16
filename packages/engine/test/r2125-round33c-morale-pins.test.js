// SPDX-License-Identifier: GPL-2.0-or-later
// r2125 — round-33 morale pins (MOR30-1…3), from `audit-round33-morale-2026-12-16.md`
// (251 277 probe points, 1 331 mismatched, three defects).
//
// MOR30-1: `pcf_morale`'s `recovered` test (`Actor.cpp:852`) is `Modified[IE_MORALE] - diff <=
// Modified[IE_MORALEBREAK]` — an `ieDword` minus an `int`, so C++ subtracts **unsigned** and a
// morale rise from below zero wraps past the break value. Written as a JS number it came out
// negative, "recovered", and cleared `STATE_PANIC` + the action queue where upstream keeps both.
//
// MOR30-2: the per-frame recovery reads `int morale = (signed) BaseStats[IE_MORALE]`
// (`Actor.cpp:3064`); unsigned, a stored −1 takes the "high morale" arm and loses a point where
// upstream takes the low arm and gains `1 + intoxMorale`.
//
// MOR30-3: `MoraleSet`'s PST delta (`Actions.cpp:3040`) is `GetBase(IE_MORALE) - oldMorale`, two
// `ieDword`s, so it wraps; `ScriptEngine::Parameter` then stores an `unsigned long`
// (`ScriptEngine.h:139–148`) and PST's `CheckKarachUpgrade` receives 4294967286 for a −10 drop.
import assert from "node:assert/strict";
import test from "node:test";
import * as Links from "../src/core/GameScript/ActionLinks.js";
import { setGuiScriptEngine } from "../src/core/Interface.js";
import { pcf_morale } from "../src/core/Scriptable/Actor.js";
import { Actor, IE } from "../src/index.js";

test("MOR30-1: a morale rise from below zero keeps the panic (unsigned recovered test)", () => {
	const calls = [];
	const actor = new Actor({
		game: {},
		gameData: { loadTable: () => null },
	});
	actor.shouldModifyMorale = () => true;
	actor.svc = () => ({ game: null, inCutSceneMode: () => false });
	actor.panic = (attacker, mode, force) => calls.push({ panicked: { attacker, mode, force } });
	actor.clearActions = () => calls.push({ cleared: true });
	actor.setBaseBit = () => {};
	actor.getCurrentAction = () => null;
	actor.objects = {};

	// A panicked actor whose stored morale sits at 2 and whose break value is 1.
	actor.BaseStats[IE.IE_MORALE] = 5; // positive, so the pcf's own "below zero" clamp does not fire
	actor.Modified[IE.IE_MORALE] = 2;
	actor.Modified[IE.IE_MORALEBREAK] = 1;
	actor.BaseStats[IE.IE_STATE_ID] = IE.STATE_PANIC;

	// diff = +5: in C++ `2 - 5` wraps to 0xFFFFFFFD, which is not <= 1, so the panic survives.
	// As a JS number it is −3, which is <= 1, so the pre-fix port "recovered".
	pcf_morale(actor, 0, 5);
	assert.deepEqual(calls, [], "the panic and the action queue survive");
	assert.equal(actor.BaseStats[IE.IE_STATE_ID] & IE.STATE_PANIC, IE.STATE_PANIC);

	// The plain recovery still works: morale 5 with break 1 and a rise of 5 leaves `Modified - diff`
	// at 0, which is <= the break value, so the panic clears and the queue is dropped.
	actor.Modified[IE.IE_MORALE] = 5;
	pcf_morale(actor, 0, 5);
	assert.deepEqual(calls, [{ cleared: true }], "panic cleared and actions cleared");
});

test("MOR30-2: the recovery tick reads the stored morale signed", () => {
	const actor = new Actor({ game: { gameTime: 60 } });
	actor.refreshHP = () => {};
	actor.updateFatigue = () => {};
	actor.getWeapon = () => null;
	actor.getConHealAmount = () => 0;
	actor.getSkillBonus = () => 0;
	actor.addPortraitIcon = () => {};
	actor.disablePortraitIcon = () => {};
	actor.shouldModifyMorale = () => true;
	actor.services.intoxmod = null;
	// a real intoxmod row 60 -> MORALE 4, and the base morale at −1 as stored (0xFFFFFFFF)
	actor.services.gameData = {
		loadTable: (ref) =>
			ref?.toUpperCase?.() === "INTOXMOD"
				? { queryFieldSigned: (_row, col) => (col === "MORALE" ? 4 : 0) }
				: null,
	};
	actor.Modified[IE.IE_MORALERECOVERYTIME] = 60;
	actor.BaseStats[IE.IE_INTOXICATION] = 60;
	actor.BaseStats[IE.IE_MORALE] = 0xffffffff;
	actor.refreshPCStats();
	// Actor.cpp:3064 — (-1) < 10, so NewBase(MORALE, 1 + 4): −1 + 5 = 4. Unsigned it would have
	// taken the "high morale" arm and stored 0xFFFFFFFE.
	assert.equal(actor.getBase(IE.IE_MORALE), 4);
});

/** Every action row in `Links`, the same walk `actionlinks-sweep.test.js` uses. */
const handler = (name) =>
	Object.values(Links)
		.filter(Array.isArray)
		.flat()
		.filter((e) => Array.isArray(e) && typeof e[0] === "string")
		.find(([n]) => n === name)?.[1];

test("MOR30-3: MoraleSet's PST delta is an ieDword", () => {
	const seen = [];
	const previous = { runFunction: () => {} };
	setGuiScriptEngine({ runFunction: (mod, fn, params) => seen.push({ mod, fn, params }) });
	try {
		const actor = new Actor({ game: { gameTime: 0 }, gameData: { loadTable: () => null } });
		const base = new Uint32Array(1000);
		base[IE.IE_MORALE] = 11;
		actor.BaseStats = base;
		actor.getBase = (stat) => actor.BaseStats[stat];
		actor.setBase = (stat, value) => {
			actor.BaseStats[stat] = value;
		};
		actor.getGlobalID = () => 42;
		const runtime = {
			hasFeature: () => true, // PST_STATE_FLAGS
			matching: { getScriptableFromObject: () => actor },
			log: () => {},
		};
		const fn = handler("moraleset");
		assert.ok(fn, "moraleset is registered");
		// 11 -> 1: the delta is −10 as a signed number, 4294967286 as the oracle's unsigned long.
		fn(null, { int0Parameter: 1, int1Parameter: 0, int2Parameter: 0 }, runtime);
		assert.equal(seen.length, 1);
		assert.equal(seen[0].fn, "CheckKarachUpgrade");
		assert.equal(seen[0].params[1], 4294967286, "−10 as an unsigned long, not −10");
	} finally {
		setGuiScriptEngine(previous);
	}
});
