// r2134 — SL39-F1, the owner-chosen "bounded saves" deviation (2026-12-16).
//
// Upstream re-applies every equipped item's equipping block when an actor gets its first
// area (Actor.cpp:5100–5134 → Inventory::EquipItem/SetEquippedSlot → Inventory::AddSlotEffects,
// Inventory.cpp:173–200) on top of the block a restored CRE already carries, so every
// save/load cycle appends another copy: measured round 39, AR0602's Smoke Mephit held 15
// effects on a fresh load, 22 after one cycle, 29 after two, and the saved ar0602.are grew
// +1 848 B each time. The deviation (EffectQueue.addSavedEffect + Effect.savedSignature +
// Inventory#claimSavedBlock) skips a block effect the restored queue already holds.
//
// Pinned here: the claim itself, that it is one-shot per restored copy, that live equipping
// is untouched (identical items still stack their blocks), that a live move of a restored
// item re-applies its block, and — against the retail BG2:EE disc — that two save/load
// cycles leave the queue and the saved ARE byte-size stable.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Effect } from "@gemrb-js/formats/core/Effect.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { EffectQueue } from "../src/core/EffectQueue.js";
import { CREItem, Inventory, Item, SLOT_EFFECT } from "../src/index.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against the BG2:EE disc";
const EE = gameFolder("Baldur's Gate II Enhanced Edition");

/** The three items the round-39 measurement named: 5 × op267 + 2 × op101, all TimingMode 1. */
const BLOCK = [
	{ Opcode: 267, Parameter1: 14665, Parameter2: 40979 },
	{ Opcode: 267, Parameter1: 41616, Parameter2: 40969 },
	{ Opcode: 267, Parameter1: 40979, Parameter2: 41495 },
	{ Opcode: 267, Parameter1: 40969, Parameter2: 14665 },
	{ Opcode: 267, Parameter1: 41495, Parameter2: 41616 },
	{ Opcode: 101, Parameter1: 0, Parameter2: 134 },
	{ Opcode: 101, Parameter1: 0, Parameter2: 216 },
].map((o) => Object.assign(new Effect(), { Target: 2, Power: 1, TimingMode: 1, ...o }));

function makeInventory(blockEffects) {
	Inventory.init(() => false);
	Inventory.setWeaponSlot(9);
	Inventory.setRangedSlot(12);
	Inventory.setFistSlot(33);
	Inventory.setHeadSlot(0);
	Inventory.setMagicSlot(-1);
	Inventory.setShieldSlot(11);
	const owner = {
		InParty: 0,
		Pos: { x: 1, y: 2 },
		fxqueue: new EffectQueue(),
		setBase: () => {},
	};
	// queue-only stand-in for Actor.addEffects: what matters here is what reaches the queue.
	owner.addEffects = (queue) => {
		for (const fx of queue?.effects ?? []) owner.fxqueue.addEffect(fx);
	};
	const item = new Item();
	item.getEffectBlock = () => {
		const queue = new EffectQueue();
		for (const fx of blockEffects) queue.addEffect(fx);
		return queue;
	};
	const inv = new Inventory({
		getItem: (ref) => (ref === "EPHEM" ? item : null),
		querySlotEffects: () => SLOT_EFFECT.MAGICAL,
		setEventFlag: () => {},
	});
	inv.setOwner(owner);
	inv.setSlotCount(40);
	inv.Slots[20] = Object.assign(new CREItem(), { ItemResRef: "EPHEM" });
	return { inv, owner, item };
}

/** A save/load cycle as the importers see it: every restored entry is registered as such. */
function reloadQueue(owner) {
	const restored = new EffectQueue();
	for (const fx of owner.fxqueue.effects) restored.addSavedEffect(fx.clone());
	owner.fxqueue = restored;
}

test("r2134: a restored queue claims its equipping block instead of duplicating it (SL39-F1)", () => {
	const { inv, owner } = makeInventory(BLOCK);
	for (const fx of BLOCK) owner.fxqueue.addSavedEffect(fx.clone());
	assert.equal(owner.fxqueue.effects.length, 7, "the saved CRE carries the block");

	inv.addSlotEffects(20);

	assert.equal(
		owner.fxqueue.effects.length,
		7,
		"the re-applied block was recognised, not appended",
	);
	assert.equal(
		owner.fxqueue.effects.filter((fx) => fx._fromSave).length,
		0,
		"a claim is one-shot: the markers are consumed",
	);
	// the claim did not touch the queue's content
	for (let i = 0; i < BLOCK.length; i++)
		assert.equal(owner.fxqueue.effects[i].Opcode, BLOCK[i].Opcode);
});

test("r2134: an unmarked queue (live equipping) still receives the whole block", () => {
	const { inv, owner } = makeInventory(BLOCK);
	for (const fx of BLOCK) owner.fxqueue.addEffect(fx.clone()); // live copies, no marker
	inv.addSlotEffects(20);
	assert.equal(owner.fxqueue.effects.length, 14, "nothing is ever skipped for live effects");
});

test("r2134: equipping the same item twice still applies the block twice", () => {
	const { inv, owner } = makeInventory(BLOCK);
	inv.addSlotEffects(20);
	assert.equal(owner.fxqueue.effects.length, 7);
	inv.addSlotEffects(20); // second identical item: its own block must land
	assert.equal(owner.fxqueue.effects.length, 14, "no claim without a marker");
});

test("r2134: moving a restored item off and back re-applies its block", () => {
	const { inv, owner } = makeInventory(BLOCK);
	for (const fx of BLOCK) owner.fxqueue.addSavedEffect(fx.clone());
	inv.addSlotEffects(20); // restore: claimed, nothing added
	assert.equal(owner.fxqueue.effects.length, 7);
	// unequip removes the block (Inventory.cpp:206–215), so the claim has nothing left to match
	owner.fxqueue.effects = owner.fxqueue.effects.filter(() => false);
	inv.addSlotEffects(20);
	assert.equal(owner.fxqueue.effects.length, 7, "the live re-equip applies its block again");
});

test("r2134: repeated save/load cycles stay bounded", () => {
	const { inv, owner } = makeInventory(BLOCK);
	for (const fx of BLOCK) owner.fxqueue.addSavedEffect(fx.clone());
	for (let cycle = 0; cycle < 4; cycle++) {
		inv.addSlotEffects(20); // the first-area equipping pass of this load
		assert.equal(owner.fxqueue.effects.length, 7, `cycle ${cycle} kept the queue at 7`);
		reloadQueue(owner); // the save writes the queue, the next load imports it
	}
});

test("r2134: Effect.savedSignature keys identity, not what a save or an application rewrites", () => {
	const base = Object.assign(new Effect(), {
		Opcode: 267,
		Target: 2,
		Power: 1,
		Parameter1: 14665,
		Parameter2: 134,
		TimingMode: 1,
		SourceType: 1,
		SourceRef: "Immcloud",
		SourceFlags: 0x40,
		InventorySlot: 0,
		CasterLevel: 10,
	});
	const key = Effect.savedSignature(base);
	assert.equal(Effect.savedSignature(base.clone()), key, "a copy keys the same");
	// what applying the block (or FixSaveFlags) rewrites is not identity
	for (const [field, value] of [
		["Parameter2", 0], // fx_protection_from_string clears it (FXOpcodes.cpp:7330–7336)
		["Parameter3", 1],
		["Parameter4", 1],
		["Parameter5", 1],
		["Parameter6", 1],
		["Duration", 30], // PrepareDuration (Effect.cpp:181–185)
		["SavingThrowType", 0x2000000], // FixSaveFlags (EFFImporter.cpp:54–64)
		["SavingThrowBonus", 2],
		["DiceThrown", 2],
		["DiceSides", 6],
		["Resistance", 1],
		["PrimaryType", 5],
		["SecondaryType", 2],
		["CasterID", 99], // addEffectToTarget (:1659–1666)
		["RandomValue", 77],
		["Projectile", 5],
		["Pos", new Point(7, 8)],
		["Source", new Point(9, 10)],
	]) {
		const other = base.clone();
		other[field] = value;
		assert.equal(Effect.savedSignature(other), key, `${field} is not identity`);
	}
	// the identity fields do separate two equipped-block effects
	for (const [field, value] of [
		["Opcode", 101],
		["Target", 3],
		["Power", 2],
		["Parameter1", 1],
		["TimingMode", 2],
		["Resource", "SPWI304"],
		["Resource2", "SPWI304"],
		["Resource3", "SPWI304"],
		["SourceRef", "REGHP1"],
		["InventorySlot", 7],
	]) {
		const other = base.clone();
		other[field] = value;
		assert.notEqual(Effect.savedSignature(other), key, `${field} must be identity`);
	}
	// PutEffectV2 stores TimingMode masked to 16 bits (EFFImporter.cpp:231)
	const masked = base.clone();
	masked.TimingMode = (1 | 0x10000) >>> 0;
	assert.equal(Effect.savedSignature(masked), key, "TimingMode keys its low 16 bits");
});

test("r2134: the claim is counted — a second copy of one family still applies", () => {
	const two = [
		Object.assign(new Effect(), {
			Opcode: 101,
			Target: 1,
			Parameter1: 0,
			Parameter2: 134,
			TimingMode: 1,
		}),
		Object.assign(new Effect(), {
			Opcode: 101,
			Target: 1,
			Parameter1: 0,
			Parameter2: 216,
			TimingMode: 1,
		}),
	];
	const { inv, owner } = makeInventory(two);
	// the save carries one copy of the family (Parameter2 cleared by the handler)
	owner.fxqueue.addSavedEffect(
		Object.assign(new Effect(), {
			Opcode: 101,
			Target: 1,
			Parameter1: 0,
			Parameter2: 0,
			TimingMode: 1,
		}),
	);
	inv.addSlotEffects(20);
	assert.equal(owner.fxqueue.effects.length, 2, "one copy claimed, the other applied");
});

// --- the retail disc: two save/load cycles must not grow the queue or the saved ARE ------

function makeLogger(errors) {
	const fmt = (f, a) => {
		let i = 0;
		return String(f).replace(/\{\}/g, () => String(a[i++]));
	};
	return {
		warning() {},
		debug() {},
		message() {},
		once() {},
		error: (origin, f, ...a) => errors.push(`[${origin}] ${fmt(f, a)}`),
		getLevel: () => 0,
	};
}

async function bootEE(root, errors) {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root, MultipleQuickSaves: true },
		logger: makeLogger(errors),
	});
	eng.guiScriptSvc().setMasterScript("BALDUR", "WORLDMAP");
	return eng;
}

async function loadSlot(eng, name) {
	const slot = eng.getSaveGames().find((s) => s.getName() === name);
	assert.ok(slot, `save slot ${name} is listed`);
	eng.queueLoadGame(slot);
	for (let i = 0; i < 6; i++) await eng.pumpFlags();
	return eng.game.getMap(eng.game.currentArea, true);
}

/** The Smoke Mephit AR0602 ships — the actor the round-39 growth was measured on. */
function mephitCount(map) {
	const found = (map?.actors ?? []).filter((a) => (a.getShortName?.() ?? "") === "Smoke Mephit");
	assert.ok(found.length, `AR0602 carries the Smoke Mephit (${map?.actors?.length ?? 0} actors)`);
	return found[0].fxqueue?.effects?.length ?? 0;
}

/** The ARE inside the slot's BALDUR.sav — what a load restores, in bytes. */
async function savedAreSize(root, slotName) {
	const { readFileSync } = await import("node:fs");
	const { parseSav } = await import("@gemrb-js/formats/plugins/SAVImporter/SAVImporter.js");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const dir = readdirSync(join(root, "save")).find((d) => d.endsWith(`-${slotName}`));
	assert.ok(dir, `save folder of ${slotName}`);
	const bytes = new Uint8Array(readFileSync(join(root, "save", dir, "BALDUR.sav")));
	const sav = parseSav({ name: "x", bytes });
	return sav.getBytesSync("ar0602.are", nodeCompression).length;
}

test("r2134 EE: two save/load cycles leave the restored queue and the saved ARE stable", {
	skip,
}, async (t) => {
	const errors = [];
	const root = mkdtempSync(join(tmpdir(), "grb-sl39f1-ee-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(EE))
		if (!["save", "keymap.ini"].includes(name.toLowerCase()))
			symlinkSync(join(EE, name), join(root, name));
	mkdirSync(join(root, "save"));

	let eng = await bootEE(root, errors);
	await eng.loadCampaignTemplate("BALDUR", "WORLDMAP");
	const hero = eng.createPartyMember({ name: "HERO" });
	hero.AreaName = "AR0602";
	hero.setPos({ x: 3700, y: 2800 });
	eng.game.joinParty(hero, 1 | 2);
	eng.game.currentArea = "AR0602";
	const map = eng.game.getMap("AR0602", true);
	map.addActor(hero);

	const first = mephitCount(map);
	assert.ok(first > 0, `the restored mephit carries its equipping block (${first})`);
	assert.equal(eng.saveGame("S0"), 0, "the fresh game saves");
	const sizes = [await savedAreSize(root, "S0")];
	const counts = [first];

	// The round-39 measurement booted one engine per cycle; do the same and reload S0 → S1 → S2.
	for (const [from, to] of [
		["S0", "S1"],
		["S1", "S2"],
	]) {
		eng = await bootEE(root, errors);
		const loaded = await loadSlot(eng, from);
		assert.equal(mephitCount(loaded), first, `loading ${from} did not duplicate the block`);
		assert.equal(eng.saveGame(to), 0, `save ${to}`);
		sizes.push(await savedAreSize(root, to));
		counts.push(mephitCount(loaded));
	}

	assert.deepEqual(counts, [first, first, first], "the queue never grows across loads");
	assert.deepEqual(
		sizes,
		[sizes[0], sizes[0], sizes[0]],
		"the saved ARE does not grow between cycles",
	);
	assert.equal(
		errors.filter((e) => /requires a fresh game|Unable to load game/i.test(e)).length,
		0,
		"no load was refused",
	);
});
