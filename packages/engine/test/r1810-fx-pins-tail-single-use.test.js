// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 22 (plan §5.2): the last seventeen used rows —
// AlwaysBackstab (303), CanUseAnyItem (302), ChangeName (103),
// ChantBadNonCumulative (137), DropWeapon (264), ExistanceDelayModifier (294),
// FistHitModifier (288), Identify (149), LevelModifier (96),
// LuckNonCumulative (133), MeleeDamageModifier (285), MeleeHitModifier (284),
// MissileDamageModifier (286), Reveal:Tracks (307), Sparkle (41),
// StoneSkin2Modifier (314) and Unlock (125).
//
// fx-pin: AlwaysBackstab CanUseAnyItem ChangeName ChantBadNonCumulative DropWeapon ExistanceDelayModifier FistHitModifier Identify LevelModifier LuckNonCumulative MeleeDamageModifier MeleeHitModifier MissileDamageModifier Reveal:Tracks Sparkle StoneSkin2Modifier Unlock

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	FX_RESULT,
	GFFlags,
	IE,
	MOD_TYPE,
	OpcodeParams,
	OpcodeRegistry,
} from "../src/index.js";

const IDS = {
	41: "Sparkle",
	96: "LevelModifier",
	103: "ChangeName",
	125: "Unlock",
	133: "LuckNonCumulative",
	137: "ChantBadNonCumulative",
	149: "Identify",
	264: "DropWeapon",
	284: "MeleeHitModifier",
	285: "MeleeDamageModifier",
	286: "MissileDamageModifier",
	288: "FistHitModifier",
	294: "ExistanceDelayModifier",
	302: "CanUseAnyItem",
	303: "AlwaysBackstab",
	307: "Reveal:Tracks",
	314: "StoneSkin2Modifier",
};

const resolveEffect = (name) => {
	for (const [n, id] of Object.entries(IDS)) if (id === name) return Number(n);
	return -1;
};

function setup(ctx = {}) {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes({ resolveEffect, hasFeature: () => false, ...ctx }));
	reg.init(IDS, { hasFeature: () => false });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

test("the eight plain STAT_SET / STAT_MOD rows (FXOpcodes.cpp:7840–7880)", () => {
	const reg = setup();
	const a = new Actor({});

	// STAT_SET(…, Parameter2)
	const sets = [
		[302, IE.IE_CANUSEANYITEM],
		[303, IE.IE_ALWAYSBACKSTAB],
		[294, IE.IE_EXISTANCEDELAY],
	];
	for (const [opcode, stat] of sets) {
		assert.equal(
			reg.getOpcodeDesc(opcode).fn(null, a, fx({ Opcode: opcode, Parameter2: 1 }), {}),
			FX_RESULT.APPLIED,
		);
		assert.equal(a.getStat(stat), 1, `op ${opcode}`);
	}

	// STAT_MOD(…) rows
	const mods = [
		[284, IE.IE_MELEETOHIT],
		[285, IE.IE_MELEEDAMAGE],
		[286, IE.IE_MISSILEDAMAGE],
		[288, IE.IE_FISTHIT],
		[96, IE.IE_LEVEL],
	];
	for (const [opcode, stat] of mods) {
		a.setBase(stat, 10);
		assert.equal(
			reg
				.getOpcodeDesc(opcode)
				.fn(null, a, fx({ Opcode: opcode, Parameter1: 2, Parameter2: MOD_TYPE.ADDITIVE }), {}),
			FX_RESULT.APPLIED,
		);
		assert.equal(a.getStat(stat), 12, `op ${opcode}`);
	}

	// LevelModifier's comment is explicit: the base stat is deliberately not modified
	assert.equal(a.getBase(IE.IE_LEVEL), 10, "STAT_MOD only");
});

test("op 133 LuckNonCumulative: one state bit, one spell state, one stat add (FXOpcodes.cpp:4301)", () => {
	const reg = setup();
	const a = new Actor({});
	a.setBase(IE.IE_LUCK, 5);
	assert.equal(
		reg.getOpcodeDesc(133).fn(null, a, fx({ Opcode: 133, Parameter1: 3 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_LUCK), 8);
	assert.equal(Boolean(a.stateGet(IE.STATE_LUCK)), true);
	assert.equal(a.hasSpellState(OpcodeParams.SS_LUCK), true);

	// non-cumulative: the second application is refused
	assert.equal(
		reg.getOpcodeDesc(133).fn(null, a, fx({ Opcode: 133, Parameter1: 3 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(a.getStat(IE.IE_LUCK), 8);
});

test("op 137 ChantBadNonCumulative subtracts luck once (FXOpcodes.cpp:4495)", () => {
	const reg = setup();
	const a = new Actor({});
	a.setBase(IE.IE_LUCK, 10);
	assert.equal(
		reg.getOpcodeDesc(137).fn(null, a, fx({ Opcode: 137, Parameter1: 2 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_LUCK), 8, "STAT_SUB, unlike LuckNonCumulative's add");
	assert.equal(Boolean(a.stateGet(IE.STATE_CHANTBAD)), true);
	assert.equal(a.hasSpellState(OpcodeParams.SS_BADCHANT), true);

	assert.equal(
		reg.getOpcodeDesc(137).fn(null, a, fx({ Opcode: 137, Parameter1: 2 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(a.getStat(IE.IE_LUCK), 8);
});

test("ChangeName (FXOpcodes.cpp:3585) and op 149 Identify (FXOpcodes.cpp:4821)", () => {
	const flags = [];
	const reg = setup({ setEventFlag: (f) => flags.push(f) });
	const pc = new Actor({});
	pc.InParty = true;
	const names = [];
	pc.setName = (...args) => names.push(args);

	assert.equal(
		reg.getOpcodeDesc(103).fn(null, pc, fx({ Opcode: 103, Parameter1: 4242 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(names, [[4242, 0]], "SetName(strref, 0)");

	assert.equal(reg.getOpcodeDesc(149).fn(null, pc, fx({ Opcode: 149 }), {}), FX_RESULT.NOT_APPLIED);
	assert.equal(pc.getBase(IE.IE_IDENTIFYMODE), 1, "BASE_SET(IE_IDENTIFYMODE, 1)");
	assert.deepEqual(flags, [64], "EF_IDENTIFY");

	// a non-party target identifies nothing
	flags.length = 0;
	const monster = new Actor({});
	monster.InParty = false;
	reg.getOpcodeDesc(149).fn(null, monster, fx({ Opcode: 149 }), {});
	assert.deepEqual(flags, []);
	assert.equal(monster.getBase(IE.IE_IDENTIFYMODE), 0);
});

test("op 264 DropWeapon: by resource, then by mode (FXOpcodes.cpp:7269)", () => {
	const reg = setup();
	const a = new Actor({});
	const dropped = [];
	a.dropItem = (...args) => dropped.push(args);
	a.inventory = { getEquippedSlot: () => 7 };
	const desc = reg.getOpcodeDesc(264);

	// a Resource short-circuits the mode switch
	assert.equal(
		desc.fn(null, a, fx({ Opcode: 264, Resource: "SW1H01", Parameter2: 1 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(dropped, [["SW1H01", 0]]);

	desc.fn(null, a, fx({ Opcode: 264, Parameter2: 0 }), {});
	desc.fn(null, a, fx({ Opcode: 264, Parameter2: 1 }), {});
	desc.fn(null, a, fx({ Opcode: 264, Parameter2: 9, Parameter1: 42 }), {});
	assert.deepEqual(dropped.slice(1), [
		[-1, 0],
		[7, 0],
		[42, 0],
	]);
});

test("op 125 Unlock opens doors and containers under the effect point (FXOpcodes.cpp:4060)", () => {
	const opened = [];
	const door = { LockDifficulty: 50, setDoorLocked: (...a) => opened.push(["door", a]) };
	const stuck = { LockDifficulty: 100, setDoorLocked: () => opened.push(["stuck"]) };
	const chest = { LockDifficulty: 0, setContainerLocked: (...a) => opened.push(["chest", a]) };
	let byPos = { door, container: null };
	const owner = {
		getCurrentArea: () => ({
			tileMap: {
				getDoorByPosition: () => byPos.door,
				getContainerByPosition: () => byPos.container,
			},
		}),
	};
	const reg = setup();

	assert.equal(
		reg.getOpcodeDesc(125).fn(owner, null, fx({ Opcode: 125 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(opened, [["door", [false, true]]], "SetDoorLocked(false, true)");

	// a hard lock (>= 100) is left alone and still returns at once
	byPos = { door: stuck, container: chest };
	opened.length = 0;
	reg.getOpcodeDesc(125).fn(owner, null, fx({ Opcode: 125 }), {});
	assert.deepEqual(
		opened,
		[],
		"a LockDifficulty of 100 is not opened, and the container is not tried",
	);

	// no door: the container is tried
	byPos = { door: null, container: chest };
	opened.length = 0;
	reg.getOpcodeDesc(125).fn(owner, null, fx({ Opcode: 125 }), {});
	assert.deepEqual(opened, [["chest", [false]]], "SetContainerLocked(false)");

	// no map at all
	const mapless = { getCurrentArea: () => null };
	assert.equal(
		reg.getOpcodeDesc(125).fn(mapless, null, fx({ Opcode: 125 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
});

test("op 41 Sparkle rides the presentation seam (FXOpcodes.cpp:2274)", () => {
	const sparkles = [];
	const reg = setup({ sparkle: (...args) => sparkles.push(args) });
	const desc = reg.getOpcodeDesc(41);

	assert.equal(desc.fn(null, null, fx({ Opcode: 41 }), {}), FX_RESULT.NOT_APPLIED, "no target");

	const mapless = new Actor({});
	mapless.getCurrentArea = () => null;
	assert.equal(
		desc.fn(null, mapless, fx({ Opcode: 41 }), {}),
		FX_RESULT.APPLIED,
		"FX_APPLIED delays",
	);

	const map = { id: "AR0602" };
	const a = new Actor({});
	a.getCurrentArea = () => map;
	const e = fx({ Opcode: 41, Duration: 90, Parameter1: 3, Parameter2: 4, Parameter3: 5 });
	assert.equal(desc.fn(null, a, e, {}), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(sparkles, [[map, 90, 3, 4, e.Pos, 5]]);
});

test("op 307 Reveal:Tracks writes the track string first, then the tracker (FXOpcodes.cpp:7899)", () => {
	const calls = [];
	const reg = setup({
		getGameControl: () => ({ setTracker: (t, d) => calls.push(["tracker", t, d]) }),
	});
	const desc = reg.getOpcodeDesc(307);

	// no map delays
	const mapless = new Actor({});
	mapless.getCurrentArea = () => null;
	assert.equal(desc.fn(null, mapless, fx({ Opcode: 307 }), {}), FX_RESULT.APPLIED);

	// Parameter2 0 → the track string is written and the effect stops there
	const a = new Actor({});
	const displayed = [];
	a.getCurrentArea = () => ({ displayTrackString: (t) => (displayed.push(t), true) });
	const e = fx({ Opcode: 307, Parameter1: 30 });
	assert.equal(desc.fn(null, a, e, {}), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(displayed, [a]);
	assert.equal(e.Parameter2, 1, "the mode is memoised to 1");
	assert.deepEqual(calls, [], "no tracker when the string was displayed");

	// IWD2: no tracker either
	const iwd = setup({ hasFeature: (f) => f === GFFlags.IWD2_SCRIPTNAME });
	const b = new Actor({});
	b.getCurrentArea = () => ({ displayTrackString: () => false });
	assert.equal(
		iwd.getOpcodeDesc(307).fn(null, b, fx({ Opcode: 307, Parameter1: 30 }), {}),
		FX_RESULT.NOT_APPLIED,
	);

	// otherwise the game control highlights the creatures in range
	assert.equal(
		desc.fn(null, a, fx({ Opcode: 307, Parameter1: 30, Parameter2: 1 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.deepEqual(calls, [["tracker", a, 30]]);
});

test("op 314 StoneSkin2Modifier: expiry sound, dead veto, golem stoneskin stat (FXOpcodes.cpp:8013)", () => {
	const sounds = [];
	const reg = setup({ playSound: (...args) => sounds.push(args) });
	const desc = reg.getOpcodeDesc(314);

	// Parameter1 0 plays EFF_E02 and expires
	const a = new Actor({});
	assert.equal(desc.fn(null, a, fx({ Opcode: 314, Parameter1: 0 }), {}), FX_RESULT.NOT_APPLIED);
	assert.equal(sounds.length, 1);
	assert.equal(sounds[0][0], "EFF_E02");

	// dead actors lose it without the stat write
	const dead = new Actor({});
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(desc.fn(null, dead, fx({ Opcode: 314, Parameter1: 3 }), {}), FX_RESULT.NOT_APPLIED);
	assert.equal(dead.getStat(IE.IE_STONESKINSGOLEM), 0);

	// live target: the stat and the fullstone gradient
	const live = new Actor({});
	let locked = null;
	live.setLockedPalette = (g) => {
		locked = g;
	};
	assert.equal(desc.fn(null, live, fx({ Opcode: 314, Parameter1: 4 }), {}), FX_RESULT.APPLIED);
	assert.equal(live.getStat(IE.IE_STONESKINSGOLEM), 4);
	assert.ok(
		Array.isArray(locked),
		"setGradient applies the seven colour slots through SetLockedPalette",
	);
	// setGradient does `g |= g << 16; g |= g << 8;` — two *sequential* ORs, stored unsigned
	let g = locked[0];
	g = (g | (g << 16)) >>> 0;
	g = (g | (g << 8)) >>> 0;
	assert.equal(live.getStat(IE.IE_COLORS), g);
	assert.equal(live.getStat(IE.IE_COLORS + 6), g, "seven colour slots, all set");
});
