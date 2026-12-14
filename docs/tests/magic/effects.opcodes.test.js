// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/effects.md §6 "Opcode prose: the eight most-used undocumented ops":
// the observable behaviour of each handler is driven here through the real descriptor table
// (`buildFxOpcodes()`), not restated from the page.
//  - Icon:Display 0x8e (FXOpcodes.cpp:4649–4655) is suppressed by a live Icon:Disable with the
//    same Parameter2; Icon:Disable 0xa9 (:5226–5230) only calls DisablePortraitIcon. Both APPLIED.
//  - State:Set 0x148 (:8324–8341): IsVariable || RULES_3ED → SetSpellState(P2); else P2 < 11 →
//    EXTSTATE_SET(0x40000 << P2); P2 == SS_KAI → Modified[IE_DAMAGELUCK] = 255. Always APPLIED.
//  - Stat:SetStat 0x13e (:8128–8153): 256..386 and > 400 are refused (NOT_APPLIED); 400 becomes
//    IE_ENCUMBRANCE; 387..399 become damage_mod_map[stat-387] and are retargeted at
//    DamageBonusModifier2; anything else is NewStat(stat, P1, P2 >> 16).
//  - AlchemyModifier 0x3d (:2736–2751): Parameter2 0 add / 1 set / 2 set 100 on IE_ALCHEMY;
//    other values touch nothing. Always APPLIED.
//  - Cure:Deafness 0x51 (:3299–3303) and Cure:Panic 0xa1 (:5115–5120) remove every State:Deafness
//    / State:Panic record (panic also cures the base state). Both NOT_APPLIED — the cures never
//    stick.
//  - MirrorImage 0x77 (:3885–3917) rewrites itself into MirrorImageModifier when no modifier is
//    live: images = level/3 + 2 capped at 8 (P2 != 0 means one reflection); an existing modifier is
//    raised to the larger count and promoted to permanent instead. The modifier (:5079–5099) sets
//    STATE_MIRROR, SS_MIRRORIMAGE/SS_REFLECTION and IE_MIRRORIMAGES.
// Stat, state, spell-state, FX_RESULT and opcode numbers are literals from ie_stats.h:88–560,
// opcode_params.h:140–143 and EffectQueue.h:31–40, so a renumbered port constant cannot make this
// file pass by agreeing with itself. The BG2:EE ids (0x3d/0x51/0x77/0x8e/0xa1/0xa9/0x13e/0x148)
// come from gemrb/unhardcoded/bg2ee/effects.ids:63–329.
import assert from "node:assert/strict";
import test from "node:test";
import { buildFxOpcodes, Effect, FX_RESULT, GFFlags } from "../../../packages/engine/src/index.js";

// EffectQueue.h:31–40.
const APPLIED = 1;
const NOT_APPLIED = 3;
// opcode_params.h:140–143.
const SS_REFLECTION = 63;
const SS_KAI = 64;
const SS_MIRRORIMAGE = 66;
// ie_stats.h.
const IE_ENCUMBRANCE = 71;
const IE_ALCHEMY = 115;
const IE_DAMAGELUCK = 145;
const IE_MIRRORIMAGES = 254;
const STATE_PANIC = 0x4;
const STATE_MIRROR = 0x40000000;
// unhardcoded/bg2ee/effects.ids:63–329.
const IDS = {
	AlchemyModifier: 0x3d,
	"Cure:Deafness": 0x51,
	MirrorImage: 0x77,
	"Icon:Display": 0x8e,
	"Cure:Panic": 0xa1,
	"Icon:Disable": 0xa9,
	"State:Panic": 0x18,
	"State:Deafness": 0x50,
	DamageBonusModifier2: 0x11d,
	MirrorImageModifier: 0x9f,
};

/** A target that records every mutation the handler makes; nothing is parsed or rendered. */
function actor({ level = 0, anyLevel = 0, modifier = null } = {}) {
	const calls = { stat: [], newStat: [], icon: [], disabled: [], state: [], spellState: [] };
	calls.extstate = [];
	calls.cured = [];
	calls.removed = [];
	const stats = Object.create(null);
	return {
		calls,
		Modified: {},
		stateGet: () => false,
		stateSet: (s) => calls.state.push(s),
		getStat: (stat) => stats[stat] ?? 0,
		setStat: (stat, value, type) => {
			stats[stat] = value;
			calls.stat.push([stat, value, type]);
		},
		newStat: (stat, value, type) => calls.newStat.push([stat, value, type]),
		addPortraitIcon: (icon) => calls.icon.push(icon),
		disablePortraitIcon: (icon) => calls.disabled.push(icon),
		setSpellState: (s) => calls.spellState.push(s),
		extstateSet: (bits) => calls.extstate.push(bits),
		baseStateCure: (s) => calls.cured.push(s),
		getCasterLevel: () => level,
		getAnyActiveCasterLevel: () => anyLevel,
		fxqueue: {
			hasEffectWithParam: () => false,
			hasEffect: (name) => (modifier && name === "MirrorImageModifier" ? modifier : null),
			removeAllEffects: (opcode) => calls.removed.push(opcode),
		},
	};
}

/** The real descriptor table, with `resolveEffect` bound to the BG2:EE ids above. */
function table({ features = [] } = {}) {
	const set = new Set(features);
	const descs = buildFxOpcodes({
		hasFeature: (flag) => set.has(flag),
		resolveEffect: (name) => {
			assert.ok(name in IDS, `unknown effect name ${name}`);
			return IDS[name];
		},
	});
	return new Map(descs.map((d) => [d.name, d.fn]));
}

const fx = (Parameter1 = 0, Parameter2 = 0) =>
	Object.assign(new Effect(), { Parameter1, Parameter2 });

test("Icon:Display is suppressed by a matching Icon:Disable; the Disable does not draw", () => {
	const h = table();
	const target = actor();
	assert.equal(h.get("Icon:Display")(null, target, fx(0, 41)), APPLIED);
	assert.deepEqual(target.calls.icon, [41], "no Icon:Disable in the queue → the icon is added");
	target.fxqueue.hasEffectWithParam = (opcode, param) =>
		opcode === IDS["Icon:Disable"] && param === 41;
	assert.equal(h.get("Icon:Display")(null, target, fx(0, 41)), APPLIED);
	assert.deepEqual(target.calls.icon, [41], "a live Icon:Disable(41) suppresses the add");
	assert.equal(h.get("Icon:Disable")(null, target, fx(0, 41)), APPLIED);
	assert.deepEqual(target.calls.disabled, [41], "Icon:Disable only disables");
	assert.deepEqual(target.calls.icon, [41], "and never adds an icon of its own");
});

test("Icon:Remove deletes every Icon:Display with the same Parameter2", () => {
	const h = table();
	const removed = [];
	const target = actor();
	target.fxqueue.removeAllEffectsWithParam = (opcode, param) => removed.push([opcode, param]);
	// FXOpcodes.cpp:6951–6955 — the third member of the icon family: 142 adds, 169 disables,
	// 240 removes the display record outright.
	assert.equal(h.get("Icon:Remove")(null, target, fx(0, 41)), NOT_APPLIED);
	assert.deepEqual(removed, [[IDS["Icon:Display"], 41]]);
});

test("State:Set selects spell state, HoW extstate or nothing, then applies the KAI tail", () => {
	const target = actor();
	// fx->IsVariable || RULES_3ED → SetSpellState(P2).
	table({ features: [GFFlags.RULES_3ED] }).get("State:Set")(null, target, fx(0, 3));
	assert.deepEqual(target.calls.spellState, [3]);
	assert.deepEqual(target.calls.extstate, [], "3ED mode never writes extstate");
	// HoW mode: P2 < 11 sets the (P2)th of the last ten extstate bits.
	target.calls.extstate.length = 0;
	table().get("State:Set")(null, target, fx(0, 3));
	assert.deepEqual(target.calls.extstate, [0x40000 << 3]);
	// P2 >= 11 in HoW mode sets no state at all, but still reports APPLIED.
	target.calls.extstate.length = 0;
	assert.equal(table().get("State:Set")(null, target, fx(0, 12)), APPLIED);
	assert.deepEqual(target.calls.extstate, []);
	assert.deepEqual(target.calls.spellState, [3], "no second spell state either");
	// SS_KAI maximises damage luck on every path.
	assert.equal(table().get("State:Set")(null, target, fx(0, SS_KAI)), APPLIED);
	assert.equal(target.Modified[IE_DAMAGELUCK], 255);
});

test("Stat:SetStat refuses the 256..386 and >400 windows, and translates 400 and 387..399", () => {
	const h = table();
	for (const stat of [256, 386, 401, 0xffff]) {
		const target = actor();
		assert.equal(h.get("Stat:SetStat")(null, target, fx(7, stat)), NOT_APPLIED, `stat ${stat}`);
		assert.deepEqual(target.calls.newStat, []);
	}
	const enc = actor();
	assert.equal(h.get("Stat:SetStat")(null, enc, fx(5, 400)), APPLIED);
	assert.deepEqual(enc.calls.newStat, [[IE_ENCUMBRANCE, 5, 0]], "stat 400 means encumbrance");
	// 387..399: damage_mod_map = {4,2,9,3,1,8,6,5,10,7,11,12,13}; the opcode is rewritten.
	const mapped = [4, 2, 9, 3, 1, 8, 6, 5, 10, 7, 11, 12, 13];
	for (const [i, want] of mapped.entries()) {
		const t = actor();
		const record = fx(0, 387 + i);
		h.get("Stat:SetStat")(null, t, record);
		assert.equal(record.Opcode, IDS.DamageBonusModifier2, `387+${i} retargets the effect`);
		assert.equal(record.Parameter2, want, `387+${i} maps to ${want}`);
		assert.deepEqual(t.calls.newStat, [], "the translated effect is a bonus, not a NewStat");
	}
	// The high word is the NewStat type, the low word the stat.
	const typed = actor();
	h.get("Stat:SetStat")(null, typed, fx(9, (2 << 16) | 33));
	assert.deepEqual(typed.calls.newStat, [[33, 9, 2]]);
});

test("AlchemyModifier's three modes write IE_ALCHEMY and nothing else", () => {
	const h = table();
	const add = actor();
	h.get("AlchemyModifier")(null, add, fx(20, 0));
	h.get("AlchemyModifier")(null, add, fx(20, 0));
	assert.deepEqual(
		add.calls.stat,
		[
			[IE_ALCHEMY, 20, 0],
			[IE_ALCHEMY, 40, 0],
		],
		"mode 0 is STAT_ADD, so two records stack on the live value",
	);
	const set = actor();
	h.get("AlchemyModifier")(null, set, fx(35, 1));
	assert.deepEqual(set.calls.stat, [[IE_ALCHEMY, 35, 0]]);
	const max = actor();
	assert.equal(h.get("AlchemyModifier")(null, max, fx(1, 2)), APPLIED);
	assert.deepEqual(max.calls.stat, [[IE_ALCHEMY, 100, 0]], "mode 2 ignores Parameter1");
	const other = actor();
	assert.equal(h.get("AlchemyModifier")(null, other, fx(50, 3)), APPLIED);
	assert.deepEqual(other.calls.stat, [], "mode 3 is not a mode");
});

test("the two cures remove by effect name and never stick", () => {
	const h = table();
	const deaf = actor();
	assert.equal(h.get("Cure:Deafness")(null, deaf, fx()), NOT_APPLIED);
	assert.deepEqual(deaf.calls.removed, [IDS["State:Deafness"]]);
	assert.deepEqual(deaf.calls.cured, [], "deafness is a spell state, so no base state to cure");
	const panic = actor();
	assert.equal(h.get("Cure:Panic")(null, panic, fx()), NOT_APPLIED);
	assert.deepEqual(panic.calls.cured, [STATE_PANIC]);
	assert.deepEqual(panic.calls.removed, [IDS["State:Panic"]]);
});

test("MirrorImage counts images from the caster level, then upgrades a live modifier", () => {
	const h = table();
	const images = (level, anyLevel = 0, p2 = 0) => {
		const target = actor({ level, anyLevel });
		const record = fx(0, p2);
		h.get("MirrorImage")(null, target, record);
		assert.equal(record.Opcode, IDS.MirrorImageModifier);
		return { count: record.Parameter1, target };
	};
	assert.equal(images(1).count, 2, "level 1 → 0 + 2");
	assert.equal(images(6).count, 4, "level 6 → 2 + 2");
	assert.equal(images(0, 9).count, 5, "no wizard level falls back to the active caster level");
	assert.equal(images(30).count, 8, "capped at 8");
	assert.equal(images(9, 0, 1).count, 1, "Parameter2 != 0 is one reflection");
	// The translated modifier's own observable state.
	const { target } = images(6);
	assert.deepEqual(target.calls.state, [STATE_MIRROR]);
	assert.deepEqual(target.calls.spellState, [SS_MIRRORIMAGE]);
	assert.deepEqual(target.calls.stat, [[IE_MIRRORIMAGES, 4, 0]]);
	const reflection = images(9, 0, 1).target;
	assert.deepEqual(reflection.calls.spellState, [SS_REFLECTION]);
	// A live modifier is raised, not replaced, and the better timing wins.
	const live = Object.assign(new Effect(), { Parameter1: 2, TimingMode: 0 });
	const t = actor({ level: 30, modifier: live });
	const record = fx(0, 0);
	record.Opcode = IDS.MirrorImage;
	assert.equal(h.get("MirrorImage")(null, t, record), NOT_APPLIED);
	assert.equal(live.Parameter1, 8, "raised to the larger count");
	assert.deepEqual(t.calls.state, [], "the modifier handler is not re-run");
	assert.equal(record.Opcode, IDS.MirrorImage, "and the spell effect is not translated");
	const weaker = Object.assign(new Effect(), { Parameter1: 8, TimingMode: 0 });
	const t2 = actor({ level: 0, modifier: weaker });
	h.get("MirrorImage")(null, t2, fx(0, 0));
	assert.equal(weaker.Parameter1, 8, "a smaller count never lowers the existing one");
	// The modifier itself refuses a zero count.
	const zero = actor();
	assert.equal(h.get("MirrorImageModifier")(null, zero, fx(0, 0)), NOT_APPLIED);
	assert.deepEqual(zero.calls.state, []);
});
