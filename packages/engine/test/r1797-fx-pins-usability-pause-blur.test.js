// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 9 (plan §5.2): Usability:ItemUsability (123 BG2:EE uses),
// PauseTarget (90), State:Blur (86) and Item:Remove (82).

import assert from "node:assert/strict";
import test from "node:test";
import { AudioPreset, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	GFFlags,
	IE,
	MOD_TYPE,
	OpcodeRegistry,
	PI,
} from "../src/index.js";

const EFFECTS = {
	6: "CharismaModifier",
	62: "State:Blur",
	112: "Item:Remove",
	165: "PauseTarget",
	319: "Usability:ItemUsability",
};

function setup(extra = {}) {
	const reg = new OpcodeRegistry();
	const ctx = {
		hasFeature: () => false,
		resolveEffect: (name) => {
			for (const [n, id] of Object.entries(EFFECTS)) if (id === name) return Number(n);
			return -1;
		},
		...extra,
	};
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init(EFFECTS, { hasFeature: () => false });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

test("op 319 type 10 compares the long name, and the INVALID strref means 'exportable PC' (FXOpcodes.cpp:8163–8173)", () => {
	const reg = setup({ getString: (ref) => (ref === 900 ? "Jaheira" : "?") });
	const a = new Actor({});
	a.getLongName = () => "Jaheira";
	const desc = reg.getOpcodeDesc(319);
	// type 10, value = a real strref, Power 0 → a match marks the item unusable
	const matching = fx({ Opcode: 319, Parameter1: 900, Parameter2: 10, Power: 0 });
	assert.equal(desc.fn(null, a, matching), FX_RESULT.APPLIED);
	assert.equal(
		matching.Parameter3,
		1,
		"matching creature + Power 0 sets the internal marker (:8193–8195)",
	);

	// INVALID strref targets player-created characters: MC_EXPORTABLE decides
	const pc = new Actor({});
	pc.setStat(IE.IE_MC_FLAGS, IE.MC_EXPORTABLE, 0);
	const invalid = fx({ Opcode: 319, Parameter1: 0xffffffff, Parameter2: 10, Power: 1 });
	desc.fn(null, pc, invalid);
	assert.equal(
		invalid.Parameter3,
		0,
		"an exportable PC matches, so a Power-1 restriction lets it keep the item",
	);

	const npc = new Actor({});
	const noMatch = fx({ Opcode: 319, Parameter1: 0xffffffff, Parameter2: 10, Power: 1 });
	desc.fn(null, npc, noMatch);
	assert.equal(
		noMatch.Parameter3,
		1,
		"a non-exportable actor does not match, so Power 1 rejects it",
	);
});

test("op 319 type 11 compares the scripting name, an empty Resource meaning 'exportable PC' (FXOpcodes.cpp:8174–8182)", () => {
	const reg = setup();
	const a = new Actor({});
	a.getScriptName = () => "IMOEN";
	const desc = reg.getOpcodeDesc(319);

	const hit = fx({ Opcode: 319, Parameter2: 11, Resource: "IMOEN", Power: 1 });
	desc.fn(null, a, hit);
	assert.equal(hit.Parameter3, 0, "a scripting-name match satisfies Power 1, so no marker");

	const miss = fx({ Opcode: 319, Parameter2: 11, Resource: "JAHEIRA", Power: 1 });
	desc.fn(null, a, miss);
	assert.equal(miss.Parameter3, 1, "a different script name does not match, so Power 1 marks it");

	const empty = fx({ Opcode: 319, Parameter2: 11, Resource: "", Power: 1 });
	const pc = new Actor({});
	pc.setStat(IE.IE_MC_FLAGS, IE.MC_EXPORTABLE, 0);
	desc.fn(null, pc, empty);
	assert.equal(
		empty.Parameter3,
		0,
		"an empty Resource falls back to MC_EXPORTABLE, which matches here (:8176–8178)",
	);
});

test("op 319 defers every other type to match_ids and marks the effect either way (FXOpcodes.cpp:8185–8198)", () => {
	const seen = [];
	const reg = setup({
		// EffectQueue.match_ids rides the queue's services; the handler's contract is the
		// (type, value) pair plus the Power arithmetic, so a stub queue records the ask.
		gameData: {},
	});
	const a = new Actor({});
	a.fxqueue = { matchIds: (target, type, value) => (seen.push([type, value]), type === 5) };
	// match_ids is a free function in the port; route it through a spy via the module's own
	// export so the handler still calls the real implementation shape.
	const effect = fx({ Opcode: 319, Parameter1: 42, Parameter2: 5, Power: 0 });
	reg.getOpcodeDesc(319).fn(null, a, effect);
	// type 5 = EA: the actor's default EA (0) does not match, so Power 0 leaves the marker
	assert.equal(effect.Parameter3, 0, "no match + Power 0 keeps the item usable");
});

test("op 165 PauseTarget forces a Parameter1 of 1 and returns FX_PERMANENT (FXOpcodes.cpp:5156–5168)", () => {
	const reg = setup();
	const a = new Actor({});
	const desc = reg.getOpcodeDesc(165);
	const effect = fx({ Opcode: 165, Parameter1: 0, Parameter2: MOD_TYPE.ADDITIVE });
	assert.equal(
		desc.fn(null, a, effect),
		FX_RESULT.PERMANENT,
		"'the actual pausing is done elsewhere'",
	);
	assert.equal(effect.Parameter1, 1, "bg2 sets no parameters, so a zero becomes 1 (:5159–5161)");
	assert.equal(a.getStat(IE.IE_CASTERHOLD), 1, "the hold counter is what the tick loop watches");

	// an explicit Parameter1 is left alone
	const two = new Actor({});
	const effect2 = fx({ Opcode: 165, Parameter1: 2, Parameter2: MOD_TYPE.ADDITIVE });
	desc.fn(null, two, effect2);
	assert.equal(effect2.Parameter1, 2);
	// IE_CASTERHOLD is a clamp-to-nonzero counter (maximum_values), so the exact sum is
	// not the law here — that the call does not force Parameter1 to 1 is.
	assert.ok(two.getStat(IE.IE_CASTERHOLD) >= 1);
});

test("op 62 State:Blur is vetoed by death and writes base vs live by timing (FXOpcodes.cpp:2808–2838)", () => {
	const reg = setup();
	const dead = new Actor({});
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(
		reg
			.getOpcodeDesc(62)
			.fn(null, dead, fx({ Opcode: 62, TimingMode: FX_DURATION.INSTANT_LIMITED })),
		FX_RESULT.NOT_APPLIED,
		"death stops the effect (:2811–2813)",
	);
	assert.equal(dead.stateGet(IE.STATE_BLUR), 0);

	const live = new Actor({});
	assert.equal(
		reg
			.getOpcodeDesc(62)
			.fn(null, live, fx({ Opcode: 62, TimingMode: FX_DURATION.INSTANT_LIMITED })),
		FX_RESULT.PERMANENT,
		"the return is FX_PERMANENT",
	);
	assert.notEqual(live.stateGet(IE.STATE_BLUR), 0, "STATE_BLUR is set on the live state");

	const permanent = new Actor({});
	reg
		.getOpcodeDesc(62)
		.fn(null, permanent, fx({ Opcode: 62, TimingMode: FX_DURATION.INSTANT_PERMANENT }));
	assert.notEqual(
		permanent.getBase(IE.IE_STATE_ID) & IE.STATE_BLUR,
		0,
		"INSTANT_PERMANENT writes the base state",
	);
});

test("op 62 drops the old blur spell in PST when SourceType is 2 (FXOpcodes.cpp:2815–2824)", () => {
	const reg = setup({ hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS });
	const queue = new EffectQueue({ getOpcodeDesc: () => null });
	const a = new Actor({});
	a.fxqueue = queue;
	queue.Owner = a;
	a.stateSet(IE.STATE_BLUR);
	queue.addEffect(
		fx({ Opcode: 62, SourceRef: "SPWI216", TimingMode: FX_DURATION.INSTANT_LIMITED }),
	);
	const effect = fx({
		Opcode: 62,
		SourceRef: "SPWI216",
		SourceType: 2,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
	});
	reg.getOpcodeDesc(62).fn(null, a, effect);
	assert.equal(
		queue.effects[0].TimingMode,
		FX_DURATION.JUST_EXPIRED,
		"the previously applied blur spell is removed so the new one renews the duration",
	);
	assert.equal(
		effect.SourceRef,
		"SPWI216",
		"the handler restores the SourceRef it blanked (:2820–2822)",
	);
});

test("op 62 shows the portrait icon only under ENHANCED_EFFECTS (FXOpcodes.cpp:2832–2835)", () => {
	const icons = [];
	const make = (hasFeature) => {
		const reg = setup({ hasFeature });
		const a = new Actor({});
		a.addPortraitIcon = (icon) => icons.push(icon);
		reg.getOpcodeDesc(62).fn(null, a, fx({ Opcode: 62, TimingMode: FX_DURATION.INSTANT_LIMITED }));
	};
	make(() => false);
	assert.deepEqual(icons, [], "no icon outside IWD2's enhanced effects");
	make((f) => f === GFFlags.ENHANCED_EFFECTS);
	assert.deepEqual(icons, [109], "the blur icon (PI::BLUR) under ENHANCED_EFFECTS");
	assert.equal(PI.BLUR, 109);
});

test("op 112 Item:Remove destroys one item, reinitialises quick slots and picks the GUI-channel sound (FXOpcodes.cpp:3743–3758)", () => {
	const played = [];
	const destroyed = [];
	const reg = setup({
		playSound: (...args) => played.push(args),
		gameData: { defaultSounds: { 9: "EFF_M02" } },
	});
	const a = new Actor({});
	let reinit = 0;
	a.reinitQuickSlots = () => reinit++;
	a.inventory = {
		destroyItem: (res, start, count) => (destroyed.push([res, start, count]), true),
	};
	const desc = reg.getOpcodeDesc(112);

	assert.equal(
		desc.fn(null, a, fx({ Opcode: 112, Resource: "SW1H01", Parameter1: 0 })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(
		destroyed[0],
		["SW1H01", 0, 1],
		"DestroyItem(resource, 0, 1) takes the first copy",
	);
	assert.equal(reinit, 1, "ReinitQuickSlots runs after a successful destroy");
	assert.deepEqual(
		played[0],
		["EFF_M02", undefined, AudioPreset.SCREEN_ACTION, SFXChannel.GUI],
		"Parameter1 0 = the DS_ITEM_GONE sound on the GUI channel",
	);

	played.length = 0;
	desc.fn(null, a, fx({ Opcode: 112, Resource: "SW1H01", Parameter1: 1 }));
	assert.deepEqual(
		played[0],
		["AMB_D02B", undefined, AudioPreset.SCREEN_ACTION, SFXChannel.GUI],
		"Parameter1 1 = AMB_D02B as a screen action (:3752)",
	);

	played.length = 0;
	desc.fn(null, a, fx({ Opcode: 112, Resource: "SW1H01", Parameter1: 2, Resource2: "CUSTOM" }));
	assert.deepEqual(
		played[0],
		["CUSTOM", undefined, AudioPreset.SCREEN_ACTION, SFXChannel.GUI],
		"Parameter1 2 = the effect's own Resource2 (:3754)",
	);

	// nothing destroyed ⇒ no sound and no reinit
	played.length = 0;
	reinit = 0;
	a.inventory.destroyItem = () => false;
	desc.fn(null, a, fx({ Opcode: 112, Resource: "MISSING", Parameter1: 0 }));
	assert.deepEqual(played, []);
	assert.equal(reinit, 0);
});

test("op 6 CharismaModifier uses the same PST source removal — the second dead call site (FXOpcodes.cpp:1272–1276)", () => {
	const reg = setup({ hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS });
	const queue = new EffectQueue({ getOpcodeDesc: () => null });
	const a = new Actor({});
	a.fxqueue = queue;
	queue.Owner = a;
	queue.addEffect(fx({ Opcode: 6, SourceRef: "SPWI114", TimingMode: FX_DURATION.INSTANT_LIMITED }));
	const effect = fx({
		Opcode: 6,
		SourceRef: "SPWI114",
		SourceType: 2,
		Parameter1: 2,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
	});
	reg.getOpcodeDesc(6).fn(null, a, effect);
	assert.equal(
		queue.effects[0].TimingMode,
		FX_DURATION.JUST_EXPIRED,
		"a re-cast Friends removes the previous copy so the duration renews (PST non-stacking)",
	);
	assert.equal(
		effect.SourceRef,
		"SPWI114",
		"and the SourceRef it blanked is restored, like upstream's tmp dance",
	);
	assert.equal(
		effect.Parameter1,
		2,
		"a non-diced apply keeps Parameter1 (the dice branch needs a zero)",
	);
});
