// GemRB.SpellCast / GemRB.UseItem (GUIScript.cpp:11347–11426) arming GameControl's cast
// target mode, and the click that resolves it (TryToCast, GameControl.cpp:1853–1976).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { GA } from "@gemrb-js/formats/includes/ie_stats.js";
import { GameControl, TargetMode } from "../src/core/GUI/GameControl.js";
import { UI_NOAURA, UI_NOCHARGE, UI_SILENT } from "../src/core/Scriptable/Actor.js";
import { spellCast, TARGET, useItem } from "../src/plugins/GUIScript/GUIScript.js";

/** A caster whose spell info list is `infos` (SpellExtHeader-shaped). */
function caster(infos, items = {}) {
	return {
		Pos: new Point(10, 10),
		actions: [],
		stats: {},
		getStat: () => 0,
		stop() {},
		addAction(a) {
			this.actions.push(a);
		},
		untargetable: () => false,
		spellbook: {
			cleared: 0,
			clearSpellInfo() {
				this.cleared++;
			},
			getSpellInfo: (type, i) => infos.filter((s) => type & (1 << s.type))[i] ?? null,
			getMemorizedSpell: (type, level, idx) =>
				infos.find((s) => s.type === type && s.level === level && s.slot === idx)
					? { SpellResRef: infos.find((s) => s.slot === idx).spellName }
					: null,
		},
		getItemSlotInfo(item, slot, header) {
			const it = items[slot];
			if (!it) return;
			Object.assign(item, it, { slot, headerindex: header, itemName: it.itemName });
		},
		useItem(slot, header, target, flags) {
			this.used = [slot, header, target, flags];
		},
	};
}

function setup() {
	const generated = [];
	const gc = new GameControl(new Region(), {
		generateAction: (text) => {
			const a = { text };
			generated.push(a);
			return a;
		},
		generateActionDirect: (text, target) => {
			const a = { text, target };
			generated.push(a);
			return a;
		},
	});
	const applied = [];
	// `gs.log` is the facade's GUIScript trace line (GUIScript.cpp:11238-11245), now unguarded.
	const gs = {
		gameControl: gc,
		applySpell: (...args) => applied.push(args),
		log: () => {},
		// GemRB.UseItem maps the GUI slot through core->QuerySlot (GUIScript.cpp:11379);
		// these fixtures are engine-slot indexed, so the table is the identity.
		getGame: () => ({ slotTable: { querySlot: (slot) => slot } }),
	};
	return { gc, gs, generated, applied };
}

const spell = (spellName, Target, extra = {}) => ({
	spellName,
	Target,
	type: 1, // priest
	level: 0,
	slot: 0,
	TargetNumber: 1,
	...extra,
});

test("SpellCast on a creature spell arms the cast target mode (TARGET_CREA → SetupCasting GA_NO_DEAD)", () => {
	const { gc, gs } = setup();
	const pc = caster([spell("SPPR103", TARGET.CREA)]);
	assert.equal(spellCast(gs, pc, 2, 0), true);
	assert.equal(gc.getTargetMode(), TargetMode.Cast);
	assert.equal(gc.spellName, "SPPR103");
	assert.equal(gc.targetTypes, GA.NO_DEAD);
	assert.equal(gc.spellCount, 1);
	assert.equal(pc.actions.length, 0, "nothing cast until the target click");
});

test("the target click casts at the actor through NIDSpecial6 and resets the mode (TryToCast, :1909–1976)", () => {
	const { gc, gs, generated } = setup();
	const pc = caster([spell("SPPR103", TARGET.CREA)]);
	spellCast(gs, pc, 2, 0);
	const target = { getStat: () => 0, untargetable: () => false };
	gc.tryToCast(pc, target);
	assert.equal(generated.at(-1).text, "NIDSpecial6()");
	assert.equal(generated.at(-1).target, target);
	assert.equal(generated.at(-1).resref0Parameter, "SPPR103", "the memorized spell's resref");
	assert.equal(pc.actions.at(-1), generated.at(-1));
	assert.equal(gc.getTargetMode(), TargetMode.None, "the last target resets the mode");
});

test("SpellCast on a self spell casts at once (TARGET_SELF → TryToCast(actor, actor))", () => {
	const { gc, gs, generated } = setup();
	const pc = caster([spell("SPPR101", TARGET.SELF)]);
	spellCast(gs, pc, 2, 0);
	assert.equal(generated.at(-1).text, "NIDSpecial6()");
	assert.equal(generated.at(-1).target, pc);
	assert.equal(gc.getTargetMode(), TargetMode.None);
});

test("SpellCast on an area spell takes points; the ground click casts SpellPoint", () => {
	const { gc, gs, generated } = setup();
	const pc = caster([spell("SPWI304", TARGET.AREA, { type: 0 })]);
	spellCast(gs, pc, 1, 0);
	assert.equal(gc.targetTypes, GA.POINT | GA.NO_DEAD);
	gc.tryToCast(pc, new Point(300, 200));
	assert.equal(generated.at(-1).text, 'SpellPoint("",[0.0])');
	assert.deepEqual(
		[generated.at(-1).pointParameter.x, generated.at(-1).pointParameter.y],
		[300, 200],
	);
});

test("SpellCast: TARGET_NONE applies at once without spending; a wrong book type is refused", () => {
	const { gc, gs, applied } = setup();
	const pc = caster([spell("SPIN101", TARGET.NONE, { type: 2 })]);
	assert.equal(spellCast(gs, pc, 4, 0), true);
	assert.deepEqual(applied[0].slice(0, 3), ["SPIN101", pc, pc]);
	assert.equal(gc.getTargetMode(), TargetMode.None);
	assert.equal(spellCast(gs, caster([spell("X", TARGET.CREA)]), 2, 5), false, "no such entry");
	assert.equal(spellCast(gs, pc, -1, 0), true, "-1 only reinits the list");
	assert.equal(pc.spellbook.cleared, 1);
});

test("UseItem: a self item (potion) is used at once through NIDSpecial5 with its slot and header", () => {
	const { gc, gs, generated } = setup();
	const pc = caster([], { 18: { itemName: "POTN08", Target: TARGET.SELF, TargetNumber: 1 } });
	assert.equal(useItem(gs, pc, 18, 0), true);
	const a = generated.at(-1);
	assert.equal(a.text, "NIDSpecial5()");
	assert.equal(a.target, pc);
	assert.deepEqual([a.int0Parameter, a.int1Parameter, a.int2Parameter], [18, 0, 1 /* UI_SILENT */]);
	assert.equal(gc.getTargetMode(), TargetMode.None);
});

test("UseItem: a creature-target item arms the cast mode as an item (SetupItemUse)", () => {
	const { gc, gs } = setup();
	const pc = caster([], { 19: { itemName: "SCRL03", Target: TARGET.CREA, TargetNumber: 1 } });
	useItem(gs, pc, 19, 0);
	assert.equal(gc.getTargetMode(), TargetMode.Cast);
	assert.equal(gc.spellOrItem, -1);
	assert.equal(gc.spellSlot, 19);
	assert.equal(useItem(gs, pc, 30, 0), false, "an empty slot");
});

test("multi-target items spend the charge and apply aura cooldown on the final shot", () => {
	const { gc, gs } = setup();
	const pc = caster([], { 19: { itemName: "WAND07", Target: TARGET.AREA, TargetNumber: 3 } });
	assert.equal(useItem(gs, pc, 19, 1), true);
	const first = new Point(25, 10);
	const final = new Point(45, 10);
	gc.tryToCast(pc, first);
	assert.equal(gc.getTargetMode(), TargetMode.Cast);
	gc.tryToCast(pc, { getStat: () => 0, untargetable: () => false });
	assert.equal(gc.getTargetMode(), TargetMode.Cast);
	gc.tryToCast(pc, final);
	assert.equal(gc.getTargetMode(), TargetMode.None);
	assert.deepEqual(
		pc.actions.map((a) => [a.text, a.int0Parameter, a.int1Parameter, a.int2Parameter]),
		[
			['UseItemPoint("",[0,0],0)', 19, 1, UI_SILENT | UI_NOAURA | UI_NOCHARGE],
			["NIDSpecial5()", 19, 1, UI_SILENT | UI_NOAURA | UI_NOCHARGE],
			['UseItemPoint("",[0,0],0)', 19, 1, UI_SILENT],
		],
	);
	assert.equal(pc.actions[0].pointParameter, first);
	assert.equal(pc.actions[2].pointParameter, final);
});
