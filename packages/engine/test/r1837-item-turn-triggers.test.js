// SPDX-License-Identifier: GPL-2.0-or-later
// r1837 (plan §7.1 step 2): the last five StatTriggerLinks markers, which all need inventory or
// item-data seams. Oracles: HasItemCategory (Triggers.cpp:4709–4737), CanTurn (:4805–4817),
// CanEquipRanged (:4819–4829), CurrentAmmo (:4676–4696), INI (:4765–4778).

import assert from "node:assert/strict";
import test from "node:test";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ScriptableType } from "../src/core/Core.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { IE_INV_ITEM, SLOT_EFFECT } from "../src/core/Inventory.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));

/** An actor with one inventory seam and the stats the turn laws read. */
function mkActor({ stats = {}, inventory = null, xpLevel = 1, paladinLevel = 0 } = {}) {
	return {
		Type: ScriptableType.ST_ACTOR,
		inventory,
		getStat: (stat) => stats[stat] ?? 0,
		getXPLevel: () => xpLevel,
		getPaladinLevel: () => paladinLevel,
		getClassLevel: () => paladinLevel,
		getGlobalID: () => 7,
	};
}

const rt = ({ target = null, game = null } = {}) => ({
	matching: { getScriptableFromObject: () => target, game },
});

const trig = (o = {}) => ({ int0Parameter: 0, int1Parameter: 0, ...o });

test("HasItemCategory scans slots for the type, honouring the EQUIPPED filter (Triggers.cpp:4709–4737)", () => {
	const freed = [];
	const entries = [
		{ ItemResRef: "SW1H01", Flags: 0 },
		{ ItemResRef: "HELM01", Flags: IE_INV_ITEM.EQUIPPED },
	];
	const inventory = {
		hasItemType: (category) => category === 5,
		getSlotCount: () => entries.length,
		getSlotItem: (slot) => entries[slot],
	};
	const gameData = {
		getItem: (ref) => ({ ItemType: ref === "SW1H01" ? 5 : 2 }),
		freeItem: (item, ref) => freed.push(ref),
	};
	const runtime = rt({ target: mkActor({ inventory }), game: { services: { gameData } } });

	// int1 = 0 → only unequipped entries; SW1H01 is the type-5 sword.
	assert.equal(handlers.hasitemcategory(null, trig({ int0Parameter: 5 }), runtime), 1);
	assert.deepEqual(freed, ["SW1H01"], "each inspected item is freed");
	// The equipped helm is type 2, so the sword is not found with the EQUIPPED filter set.
	freed.length = 0;
	assert.equal(
		handlers.hasitemcategory(
			null,
			trig({ int0Parameter: 5, int1Parameter: IE_INV_ITEM.EQUIPPED }),
			runtime,
		),
		0,
	);
	assert.deepEqual(freed, ["HELM01"]);
	// A category the inventory's mask does not claim short-circuits before any slot walk.
	assert.equal(handlers.hasitemcategory(null, trig({ int0Parameter: 9 }), runtime), 0);
	// A missing item header is skipped, not treated as a match.
	const brokenData = { getItem: () => null, freeItem: () => {} };
	assert.equal(
		handlers.hasitemcategory(
			null,
			trig({ int0Parameter: 5 }),
			rt({ target: mkActor({ inventory }), game: { services: { gameData: brokenData } } }),
		),
		0,
	);
});

test("CanTurn gates on undead-or-fallen-paladin before the level difference (Triggers.cpp:4815–4827)", () => {
	const turner = (level, alignment) =>
		mkActor({ stats: { [IE.IE_TURNUNDEADLEVEL]: level, [IE.IE_ALIGNMENT]: alignment } });
	// An undead target skips the paladin gate entirely.
	const undead = mkActor({ stats: { [IE.IE_GENERAL]: IE.GEN_UNDEAD }, xpLevel: 4 });
	assert.equal(
		handlers.canturn(turner(10, 0), trig({ int0Parameter: 6 }), rt({ target: undead })),
		1,
	);
	assert.equal(
		handlers.canturn(turner(9, 0), trig({ int0Parameter: 6 }), rt({ target: undead })),
		0,
		"the difference (9−4) is below int0",
	);
	// A living, non-paladin target needs an evil turner.
	const living = mkActor({ stats: { [IE.IE_GENERAL]: 1 }, xpLevel: 2 });
	assert.equal(
		handlers.canturn(turner(10, IE.AL_EVIL), trig({ int0Parameter: 1 }), rt({ target: living })),
		0,
	);
	const fallen = mkActor({ stats: { [IE.IE_GENERAL]: 1 }, xpLevel: 2, paladinLevel: 5 });
	assert.equal(
		handlers.canturn(turner(10, IE.AL_EVIL), trig({ int0Parameter: 1 }), rt({ target: fallen })),
		1,
		"a fallen-paladin target lets the evil turner through",
	);
	assert.equal(
		handlers.canturn(turner(10, 0), trig({ int0Parameter: 1 }), rt({ target: fallen })),
		0,
		"a non-evil turner still fails",
	);
});

test("CanEquipRanged asks the inventory and answers with its ok flag (Triggers.cpp:4829–4839)", () => {
	const withInventory = (ok) => mkActor({ inventory: { canEquipRanged: () => ({ ok }) } });
	assert.equal(handlers.canequipranged(withInventory(true), trig()), 1);
	assert.equal(handlers.canequipranged(withInventory(false), trig()), 0);
	assert.equal(
		handlers.canequipranged({ Type: ScriptableType.ST_CONTAINER }, trig()),
		0,
		"non-actor → 0",
	);
});

test("CurrentAmmo only fires for a missile weapon and asks its ammo slot (Triggers.cpp:4686–4706)", () => {
	const inventory = {
		getEquippedSlot: () => 4,
		hasItemInSlot: (ref, slot) => ref === "AROW01" && slot === 5,
	};
	const slots = (effect, ammoSlot) => ({
		querySlotEffects: () => effect,
		findSlot: () => ammoSlot,
	});
	const actor = mkActor({ inventory });
	const game = (effect, ammoSlot) => ({ slotTable: slots(effect, ammoSlot) });

	assert.equal(
		handlers.currentammo(
			null,
			trig({ resref0Parameter: "AROW01" }),
			rt({ target: actor, game: game(SLOT_EFFECT.MISSILE, 5) }),
		),
		1,
	);
	assert.equal(
		handlers.currentammo(
			null,
			trig({ resref0Parameter: "AROW02" }),
			rt({ target: actor, game: game(SLOT_EFFECT.MISSILE, 5) }),
		),
		0,
		"a different ammo ref does not match",
	);
	assert.equal(
		handlers.currentammo(
			null,
			trig({ resref0Parameter: "AROW01" }),
			rt({ target: actor, game: game(SLOT_EFFECT.MELEE, 5) }),
		),
		0,
		"a non-missile weapon has no ammo slot",
	);
	assert.equal(
		handlers.currentammo(
			null,
			trig({ resref0Parameter: "AROW01" }),
			rt({ target: actor, game: game(SLOT_EFFECT.MISSILE, -1) }),
		),
		0,
		"findSlot -1 refuses",
	);
	assert.equal(
		handlers.currentammo(
			null,
			trig({ resref0Parameter: "AROW01" }),
			rt({ target: actor, game: {} }),
		),
		0,
		"no slot table → 0",
	);
});

test("INI answers 0 when the game exposes no baldur/engine lua stream (Triggers.cpp:4775–4788)", () => {
	// The stream is cached module-wide on first use, so this anchor test must run against a
	// runtime with no game data at all — the branch hosts without the lua config take.
	const gameData = { getResourceStream: () => null };
	assert.equal(
		handlers.ini(
			null,
			trig({ string0Parameter: "Volume", int0Parameter: 100 }),
			rt({ game: { services: { gameData } } }),
		),
		0,
	);
	assert.equal(
		handlers.ini(
			null,
			trig({ string0Parameter: "Volume", int0Parameter: 100 }),
			rt({ game: null }),
		),
		0,
		"the cached null keeps answering 0",
	);
});

test("INI asks the next game for its own stream (NEXTGAME-1)", () => {
	let asked = 0;
	const gameData = { getResourceStream: () => void asked++ };
	const ask = () =>
		handlers.ini(
			null,
			trig({ string0Parameter: "Volume", int0Parameter: 100 }),
			rt({ game: { services: { gameData } } }),
		);
	PluginMgr.Get().runCleanup();
	ask();
	ask();
	assert.equal(asked, 2, "baldur and engine, once for a game");
	PluginMgr.Get().runCleanup();
	ask();
	assert.equal(asked, 4);
	PluginMgr.Get().runCleanup();
});
