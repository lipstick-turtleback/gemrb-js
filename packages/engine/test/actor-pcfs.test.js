// The post_change_functions table (Actor.cpp:1528–1561) and the PCF bodies outside the
// overlay family (Actor.cpp:872–1505): state palettes, EA selection, avatar removal,
// intoxication, gold pooling, reputation falls and the happiness feedback.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	Actor,
	PCF_NAMES,
	pcf_avatarremoval,
	pcf_ea,
	pcf_extstate,
	pcf_gold,
	pcf_intoxication,
	pcf_reputation,
	pcf_state,
	pcf_xp,
	Verbal,
} from "../src/core/Scriptable/Actor.js";
import { OV } from "../src/includes/overlays.js";

function mkActor(services = {}) {
	const a = new Actor({ rand: (lo) => lo, ...services });
	a.registerDefaultPCFs();
	return a;
}

test("every post_change_functions slot is registered (Actor.cpp:1528–1561)", () => {
	const a = mkActor();
	for (const [stat, name] of Object.entries(PCF_NAMES)) {
		assert.equal(typeof a.pcfRegistry.get(Number(stat)), "function", `${name} @${stat}`);
	}
});

test("pcf_state locks stone/ice palettes, else re-runs infravision and unlocks (Actor.cpp:1105–1119)", () => {
	let infra = 0;
	const a = mkActor({ game: { infravision: () => infra++ } });
	const locked = [];
	let unlocked = 0;
	a.setLockedPalette = (g) => locked.push([...g]);
	a.unlockPalette = () => unlocked++;
	pcf_state(a, 0, IE.STATE_PETRIFIED);
	assert.deepEqual(locked[0], new Array(7).fill(72), "STONE_GRADIENT");
	pcf_state(a, 0, IE.STATE_FROZEN);
	assert.deepEqual(locked[1], new Array(7).fill(71), "ICE_GRADIENT");
	assert.equal(infra + unlocked, 0);
	pcf_state(a, 0, 0);
	assert.equal(infra, 1);
	assert.equal(unlocked, 1);
});

test("PANICRING-1: the circle is coloured anew when panic or rage begins or ends, and only then", () => {
	const a = mkActor({ game: { infravision: () => {} } });
	let rings = 0;
	a.setCircleSize = () => rings++;
	a.unlockPalette = () => {};
	pcf_state(a, 0, IE.STATE_PANIC);
	assert.equal(rings, 1, "fear begins");
	pcf_state(a, IE.STATE_PANIC, IE.STATE_PANIC | IE.STATE_BLUR);
	assert.equal(rings, 1, "another state leaves the ring alone");
	pcf_state(a, IE.STATE_PANIC | IE.STATE_BLUR, 0);
	assert.equal(rings, 2, "fear ends");
	pcf_state(a, 0, IE.STATE_BERSERK);
	assert.equal(rings, 3, "rage begins");
});

test("pcf_ea deselects actors turning hostile (Actor.cpp:941–947)", () => {
	const calls = [];
	const a = mkActor({ game: { selectActor: (...args) => calls.push(args) } });
	a.setCircleSize = () => {};
	a.Selected = 1;
	pcf_ea(a, 0, IE.EA_GOODCUTOFF);
	assert.equal(calls.length, 0, "EA_GOODCUTOFF itself stays selected");
	pcf_ea(a, 0, IE.EA_GOODCUTOFF + 1);
	assert.deepEqual(calls, [[a, false, 0]]);
});

test("pcf_avatarremoval clears or blocks the search map (Actor.cpp:1453–1463)", () => {
	const a = mkActor();
	const ops = [];
	a.getCurrentArea = () => ({
		clearSearchMapFor: () => ops.push("clear"),
		blockSearchMapFor: () => ops.push("block"),
	});
	pcf_avatarremoval(a, 0, 1);
	pcf_avatarremoval(a, 1, 0);
	assert.deepEqual(ops, ["clear", "block"]);
});

test("pcf_intoxication caps by intoxcon.2da and rate-limits rises (Actor.cpp:1473–1489)", () => {
	const table = {
		queryFieldUnsigned: (row, col) => (row === "10" && col === "INTOXICATION_CAP" ? 50 : 0),
		queryFieldSigned: (row, col) => (row === "10" && col === "INTOXICATION_RATE" ? 15 : 0),
	};
	const a = mkActor({ gameData: { loadTable: () => table } });
	a.Modified[IE.IE_CON] = 10;
	pcf_intoxication(a, 20, 60);
	assert.equal(a.BaseStats[IE.IE_INTOXICATION], 35, "+40 limited to the rate 15");
	assert.equal(a.Modified[IE.IE_INTOXICATION], 35);
	pcf_intoxication(a, 45, 60);
	assert.equal(a.BaseStats[IE.IE_INTOXICATION], 50, "capped");
	pcf_intoxication(a, 50, 10);
	assert.equal(a.BaseStats[IE.IE_INTOXICATION], 10, "curing is not rate-limited");
	pcf_intoxication(a, 10, -15);
	assert.equal(a.BaseStats[IE.IE_INTOXICATION], 0, "sober is the end of it (SOBER-1)");
	assert.equal(a.Modified[IE.IE_INTOXICATION], 0);
});

test("pcf_gold pools party gold unless used as a library (Actor.cpp:1279–1289)", () => {
	let pool = 0;
	const game = { addGold: (g) => (pool += g) };
	const a = mkActor({ game });
	a.InParty = 1;
	a.BaseStats[IE.IE_GOLD] = 25;
	pcf_gold(a);
	assert.equal(pool, 25);
	assert.equal(a.BaseStats[IE.IE_GOLD], 0);
	const b = mkActor({ game, useAsLibrary: true });
	b.InParty = 1;
	b.BaseStats[IE.IE_GOLD] = 7;
	pcf_gold(b);
	assert.equal(b.BaseStats[IE.IE_GOLD], 7);
});

test("the first RefreshEffects of a party member runs pcf_gold (Actor.cpp:2863–2869, LI57-2)", () => {
	// A restored PC with carried gold donates it on its first refresh after a load:
	// `first` runs every post-change function regardless of the stat's change. This is
	// upstream's GemRB-only donation, not a load defect.
	let pool = 0;
	const game = { addGold: (g) => (pool += g), infravision() {} };
	const pc = mkActor({ game });
	pc.InParty = 1;
	pc.BaseStats[IE.IE_GOLD] = 100;
	pc.refreshEffects();
	assert.equal(pool, 100);
	assert.equal(pc.BaseStats[IE.IE_GOLD], 0);
	pc.refreshEffects();
	assert.equal(pool, 100, "an unchanged stat runs no post-change function after the first pass");
	const npc = mkActor({ game });
	npc.BaseStats[IE.IE_GOLD] = 40;
	npc.refreshEffects();
	assert.equal(npc.BaseStats[IE.IE_GOLD], 40, "outside the party the purse is untouched");
	assert.equal(pool, 100);
});

test("pcf_reputation: rangers fall at the cut-off unless fallen.2da exempts the kit (Actor.cpp:906–933)", () => {
	const fell = [];
	const exempt = { value: 1 };
	const services = {
		gameData: {
			getMiscRule: (n) => (n === "REPUTATION_FALL_CUT_OFF" ? 6 : 0),
			loadTable: (n) => (n === "fallen" ? { queryFieldSigned: () => exempt.value } : null),
		},
		removeRangerHood: (actor) => fell.push(["ranger", actor]),
		removePaladinHood: (actor) => fell.push(["paladin", actor]),
	};
	const a = mkActor(services);
	a.InParty = 1;
	a.getRangerLevel = () => 5;
	a.getPaladinLevel = () => 0;
	a.getKitName = () => "STALKER";
	pcf_reputation(a, 70, 70);
	pcf_reputation(a, 70, 61);
	assert.equal(fell.length, 0, "unchanged or above 60");
	pcf_reputation(a, 70, 60);
	assert.deepEqual(fell, [["ranger", a]]);
	exempt.value = 0;
	pcf_reputation(a, 70, 50);
	assert.equal(fell.length, 1, "FALLEN 0 exempts the kit");
});

test("UpdateHappiness: breaking point speaks and leaves the party (Actor.cpp:872–905)", () => {
	const left = [];
	const spoke = [];
	const leader = {};
	const game = {
		reputation: 20,
		getPC: () => leader,
		leaveParty: (actor) => left.push(actor),
	};
	const happy = { queryFieldSigned: () => -300 };
	const a = mkActor({
		game,
		hasFeature: (f) => f === GFFlags.HAPPINESS,
		gameData: {
			getMiscRule: () => 0,
			loadTable: (n) => (n === "happy" ? happy : null),
		},
	});
	a.verbalConstant = (vc) => spoke.push(vc);
	a.InParty = 2;
	a.PCStats = { Happiness: 0 };
	a.Ticks = 100;
	pcf_reputation(a, 30, 20);
	assert.equal(a.PCStats.Happiness, -300);
	assert.deepEqual(spoke, [Verbal.BreakingPoint]);
	assert.deepEqual(left, [a]);
	// unchanged mood → no repeat
	pcf_reputation(a, 20, 30);
	assert.equal(spoke.length, 1);
});

test("pcf_extstate faces the seven eyes overlays by eye count (Actor.cpp:1123–1140)", () => {
	const a = mkActor();
	const faced = {};
	a.findOverlay = (idx) => ({ setOrientation: (o) => (faced[idx] = o) });
	pcf_extstate(a, 0, IE.EXTSTATE_EYE_MIND | IE.EXTSTATE_EYE_STONE);
	assert.equal(faced[OV.OV_SEVENEYES], 5, "NNW stepped back twice");
	assert.equal(faced[OV.OV_SEVENEYES2], 5);
});

test("pcf_xp announces a possible level up once per level (Actor.cpp:1260–1277, 969)", () => {
	const said = [];
	const flags = [];
	let can = false;
	const a = mkActor({
		hasFeature: () => false,
		canLevelUp: () => can,
		displaymsg: { displayConstantStringName: (idx, _c, actor) => said.push([idx, actor]) },
		setEventFlag: (f) => flags.push(f),
	});
	pcf_xp(a);
	assert.equal(said.length, 0, "not in the party");
	a.InParty = 1;
	pcf_xp(a);
	assert.equal(said.length, 0, "CanLevelUp false");
	can = true;
	pcf_xp(a);
	pcf_xp(a);
	assert.equal(said.length, 1, "latched by GotLUFeedback");
	assert.equal(said[0][1], a);
	assert.deepEqual(flags, [4], "EF_PORTRAIT");
	a.GotLUFeedback = false; // pcf_level resets it after the level up
	pcf_xp(a);
	assert.equal(said.length, 2);
});
