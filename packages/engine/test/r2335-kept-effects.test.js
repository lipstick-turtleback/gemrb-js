// SPDX-License-Identifier: GPL-2.0-or-later
// DRAIN-SAVES-1, NESTED-ITEM-1, SRC-THIS-1, WORN-TWICE-1: an effect that stays in the queue
// runs on every refresh, so it must not add to a base value, make its item again or repeat
// what a worn item already gives. The same laws on the game's own data are in
// tests/integration/kept-effects.test.js.
import assert from "node:assert/strict";
import test from "node:test";
import { SrcMgr } from "../src/core/SrcMgr.js";
import {
	Actor,
	buildFxOpcodes,
	buildIwdOpcodes,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	GFFlags,
	IE,
} from "../src/index.js";

const fx = (fields) => Object.assign(new Effect(), fields);
const OPCODES = { "Item:Remove": 112, "Item:RemoveInventory": 123, "Item:CreateMagic": 111 };
const ctx = {
	resolveEffect: (name) => OPCODES[name] ?? 0xffff,
	// BG2:EE: descending saves and the Enhanced Edition effects
	hasFeature: (flag) => flag === GFFlags.REVERSE_TOHIT || flag === GFFlags.HAS_EE_EFFECTS,
	roll: () => 4,
};
const handler = (name, more = {}) =>
	buildFxOpcodes({ ...ctx, ...more }).find((desc) => desc.name === name).fn;

function body() {
	const a = new Actor({ hasFeature: ctx.hasFeature });
	a.createStats();
	for (const [stat, value] of [
		[IE.IE_MAXHITPOINTS, 60],
		[IE.IE_HITPOINTS, 60],
		[IE.IE_SAVEVSDEATH, 7],
		[IE.IE_SAVEVSWANDS, 11],
		[IE.IE_SAVEVSPOLY, 10],
		[IE.IE_SAVEVSBREATH, 13],
		[IE.IE_SAVEVSSPELL, 12],
		[IE.IE_TOHIT, 16],
		[IE.IE_ARMORCLASS, 4],
	]) {
		a.BaseStats[stat] = value;
		a.Modified[stat] = value;
	}
	return a;
}

const HELD = [
	["LevelDrainModifier", 2, 9],
	["AidNonCumulative", 1, 6],
	["BlessNonCumulative", 1, 7],
	["State:Blind", 0, 7],
	["State:Invisible", 1, 3, 1],
];
for (const [name, amount, death, kind = 0] of HELD) {
	test(`${name} with permanent timing leaves the base alone, however often it runs`, () => {
		const a = body();
		const base = [...a.BaseStats];
		const record = fx({
			Parameter1: amount,
			Parameter2: kind,
			TimingMode: FX_DURATION.INSTANT_PERMANENT,
			FirstApply: 0,
		});
		const run = handler(name);
		for (let refresh = 0; refresh < 4; refresh++) {
			a.Modified.set(a.BaseStats); // Actor::ResetStats
			a.AC.ResetAll();
			a.ToHit.ResetAll();
			assert.equal(run(a, a, record), FX_RESULT.APPLIED, "the effect stays");
			assert.equal(a.getStat(IE.IE_SAVEVSDEATH), death, `save on refresh ${refresh}`);
		}
		assert.deepEqual([...a.BaseStats], base);
	});
}

// HELD-IWD-1: the same law for the effects of the Icewind Dale games
const HELD_IWD = [
	["Recitation", 5],
	["RecitationBad", 9],
	["Prayer2", 6],
	["Curse2", 8],
	["ProtectionFromEvil", 5],
];
for (const [name, breath] of HELD_IWD) {
	test(`${name} with permanent timing leaves the base alone, however often it runs`, () => {
		const a = body();
		a.BaseStats[IE.IE_SAVEVSBREATH] = 7;
		const base = [...a.BaseStats];
		const record = fx({ TimingMode: FX_DURATION.INSTANT_PERMANENT, FirstApply: 0 });
		const run = buildIwdOpcodes(ctx).find((desc) => desc.name === name).fn;
		for (let refresh = 0; refresh < 4; refresh++) {
			a.Modified.set(a.BaseStats); // Actor::ResetStats
			a.spellStates?.fill(0);
			a.AC.ResetAll();
			a.ToHit.ResetAll();
			assert.equal(run(a, a, record), FX_RESULT.APPLIED, "the effect stays");
			assert.equal(a.getStat(IE.IE_SAVEVSBREATH), breath, `save on refresh ${refresh}`);
		}
		assert.deepEqual([...a.BaseStats], base);
	});
}

test("a random line is read from the text list, through the manager that keeps it", () => {
	const SrcManager = new SrcMgr({ getResource: () => null });
	SrcManager.srcs.set("OHHDRAI2", { isEmpty: () => false, randomRef: () => 1234 });
	const shown = [];
	const a = body();
	const run = handler("DisplayString", {
		gameData: { SrcManager },
		displayStringCore: (_target, ref) => shown.push(ref),
	});
	run(a, a, fx({ Resource: "ohhdrai2" }));
	assert.deepEqual(shown, [1234]);
});

test("a created weapon inside an applied effect leaves only the record that removes it", () => {
	const made = [];
	const a = body();
	a.inventory = {
		setSlotItemRes: (ref) => made.push(ref),
		getItemFlag: () => 0,
		setEquippedSlot() {},
	};
	const gameData = {
		getEffect: () => fx({ Opcode: OPCODES["Item:CreateMagic"], Resource: "PAWS" }),
		getItem: () => ({ EquippingFeatureCount: 7 }),
	};
	const create = handler("Item:CreateMagic", { gameData });
	const queued = [];
	a.fxqueue = {
		applyEffect: (target, effect) => create(target, target, effect),
		addEffect: (effect) => queued.push(effect),
	};
	const parent = fx({ Resource: "PLYPAWS", Duration: 900, FirstApply: 1, Pos: { x: 0, y: 0 } });
	assert.equal(handler("ApplyEffect", { gameData })(a, a, parent), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(made, ["PAWS"]);
	assert.deepEqual(
		queued.map((e) => [e.Opcode, e.Resource, e.TimingMode, e.Duration]),
		[[OPCODES["Item:Remove"], "PAWS", FX_DURATION.DELAY_PERMANENT, 900]],
	);
});

test("gear put on before the first area counts once, and a later copy still counts", () => {
	const queue = new EffectQueue();
	const worn = () =>
		fx({ Opcode: 33, Parameter1: 1, TimingMode: 2, SourceRef: "CLCK01", InventorySlot: 4 });
	queue.addEffect(worn());
	// a spell's record: slot 0 by default, so the item's name has to match as well
	queue.addEffect(fx({ Opcode: 33, Parameter1: 1, TimingMode: 2, SourceRef: "SPWI001" }));
	const again = () => queue.withoutRepeats(4, "clck01", () => queue.claimSavedEffects([worn()]));
	assert.deepEqual(again(), [], "already held");
	assert.deepEqual(again(), [], "and still held on the next pass");
	assert.equal(queue.claimSavedEffects([worn()]).length, 1, "live equipping is not matched");
	assert.equal(queue.effects.length, 2);
});

test("a copied actor gets the running effects but not a second set of its items' ones", () => {
	const item = () =>
		fx({ Opcode: 33, Parameter1: 1, TimingMode: 2, SourceRef: "CLCK01", InventorySlot: 4 });
	const source = new EffectQueue();
	const caster = body();
	source.setOwner(caster);
	source.addEffect(item());
	source.addEffect(fx({ Opcode: 218, Parameter1: 5, SourceRef: "SPWI408" }));
	const holder = new EffectQueue();
	holder.addEffect(item());
	const copy = source.copyFor(holder);
	assert.deepEqual(
		copy.effects.map((e) => e.SourceRef),
		["SPWI408"],
	);
	assert.notEqual(copy.effects[0], source.effects[1], "copied, not shared");
	copy.setOwner(body());
	assert.equal(source.getOwner(), caster, "the caster keeps the list");
	assert.equal(source.copyFor(new EffectQueue()).effects.length, 2, "a bare illusion takes all");
});

test("a simulacrum leaves its caster free to act", () => {
	const a = body();
	a.checkPuppet(body(), 3);
	assert.equal(a.getStat(IE.IE_HELD), 0);
	assert.equal(a.getStat(IE.IE_STATE_ID), 0);
});
