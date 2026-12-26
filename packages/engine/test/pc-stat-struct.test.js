// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for PCStatsStruct (core/Scriptable/PCStatStruct.cpp): kill records, quick
// slots, favourites, and portrait-icon states. Pure engine state.

import assert from "node:assert/strict";
import test from "node:test";
import { glyphState } from "../src/core/Scriptable/PCStatStruct.js";
import { ACT, Favourite, MAX_PORTRAIT_ICONS, PCStatsStruct } from "../src/index.js";

test("array defaults use C++ first-element aggregate init (not all-0xffff)", () => {
	const p = new PCStatsStruct();
	assert.deepEqual(p.QuickWeaponSlots, [0xffff, 0, 0, 0, 0, 0, 0, 0]);
	assert.deepEqual(p.QuickItemSlots, [0xffff, 0, 0, 0, 0]);
	assert.deepEqual(p.QuickWeaponHeaders, [0xffff, 0, 0, 0, 0, 0, 0, 0]);
	assert.equal(p.QSlots[0], 0xff);
	assert.equal(p.QSlots[1], 0);
	assert.equal(p.QuickSpellBookType[0], 0xff);
	assert.equal(p.States.length, MAX_PORTRAIT_ICONS);
	assert.equal(p.Interact.length, 24);
});

test("IncrementChapter resets chapter kills only", () => {
	const p = new PCStatsStruct();
	p.notifyKill(50, 1);
	p.notifyKill(30, 2);
	assert.equal(p.KillsChapterXP, 80);
	assert.equal(p.KillsTotalXP, 80);
	p.incrementChapter();
	assert.equal(p.KillsChapterXP, 0);
	assert.equal(p.KillsChapterCount, 0);
	assert.equal(p.KillsTotalXP, 80, "totals preserved");
	assert.equal(p.KillsTotalCount, 2);
});

test("NotifyKill tracks the best kill (<=) and accumulates", () => {
	const p = new PCStatsStruct();
	p.notifyKill(100, 10);
	assert.equal(p.BestKilledXP, 100);
	assert.equal(p.BestKilledName, 10);
	p.notifyKill(50, 20);
	assert.equal(p.BestKilledXP, 100, "lower kill does not replace best");
	p.notifyKill(100, 30);
	assert.equal(p.BestKilledName, 30, "equal XP replaces (<=)");
	assert.equal(p.KillsTotalCount, 3);
	assert.equal(p.KillsTotalXP, 250);
});

test("InitQuickSlot item slots + GetSlotAndIndex", () => {
	const p = new PCStatsStruct();
	p.initQuickSlot(ACT.QSLOT1, 5, 2);
	assert.deepEqual(p.getSlotAndIndex(ACT.QSLOT1), { slot: 5, headerindex: 2 });
	p.initQuickSlot(ACT.QSLOT3, 7, 1);
	assert.deepEqual(p.getSlotAndIndex(ACT.QSLOT3), { slot: 7, headerindex: 1 });
	// IWD quick item alias maps to the same array
	p.initQuickSlot(ACT.IWDQITEM + 1, 9, 3);
	assert.deepEqual(p.getSlotAndIndex(ACT.IWDQITEM + 1), { slot: 9, headerindex: 3 });
	assert.throws(() => p.getSlotAndIndex(999), /Unknown Quickslot/);
});

test("InitQuickSlot weapon slots set the paired offhand slot (slot+1)", () => {
	const p = new PCStatsStruct();
	p.initQuickSlot(ACT.WEAPON1, 3, 0);
	assert.equal(p.QuickWeaponSlots[0], 3);
	assert.equal(p.QuickWeaponHeaders[0], 0);
	assert.equal(p.QuickWeaponSlots[4], 4, "offhand = slot+1");
	assert.equal(p.QuickWeaponHeaders[4], 0);
	// empty (0xffff) keeps both invalid
	p.initQuickSlot(ACT.WEAPON2, 0xffff, 0);
	assert.equal(p.QuickWeaponSlots[1], 0xffff);
	assert.equal(p.QuickWeaponHeaders[1], 0xffff);
	assert.equal(p.QuickWeaponSlots[5], 0xffff);
});

test("InitQuickSlot which=0 updates the header of an existing slot", () => {
	const p = new PCStatsStruct();
	p.initQuickSlot(ACT.QSLOT1, 5, 2);
	p.initQuickSlot(0, 5, 9); // find slot 5, update its header
	assert.deepEqual(p.getSlotAndIndex(ACT.QSLOT1), { slot: 5, headerindex: 9 });
});

test("GetHeaderForSlot searches item then weapon slots, -1 when absent", () => {
	const p = new PCStatsStruct();
	p.initQuickSlot(ACT.QSLOT1, 5, 2);
	p.initQuickSlot(ACT.WEAPON1, 3, 0);
	assert.equal(p.getHeaderForSlot(5), 2, "item slot header");
	assert.equal(p.getHeaderForSlot(3), 0, "weapon slot header");
	assert.equal(p.getHeaderForSlot(4), 0, "offhand weapon slot");
	assert.equal(p.getHeaderForSlot(99), -1, "absent -> -1");
});

test("RegisterFavourite bubbles favourites up by usage count", () => {
	const p = new PCStatsStruct();
	p.registerFavourite("A", Favourite.Spell);
	assert.equal(p.FavouriteSpells[3].first, "A", "new candidate lands in the last slot");
	assert.equal(p.FavouriteSpells[3].second, 1);
	p.registerFavourite("A", Favourite.Spell);
	assert.equal(p.FavouriteSpells[0].first, "A", "used again -> swapped to front");
	assert.equal(p.FavouriteSpells[0].second, 2);
	p.registerFavourite("B", Favourite.Spell);
	assert.equal(p.FavouriteSpells[3].first, "B", "new candidate takes the weakest slot");
	p.registerFavourite("B", Favourite.Spell);
	// PCStatStruct.cpp:196–213 — mincnt stays favorites[0].second (=2, A's count):
	// B's bumped count 2 is NOT > 2, so B keeps the last slot (no swap upstream either).
	assert.equal(p.FavouriteSpells[3].first, "B", "B stays in the last slot (2 is not > mincnt 2)");
	// weapons are a separate list
	p.registerFavourite("SWORD", Favourite.Weapon);
	assert.equal(p.FavouriteWeapons[3].first, "SWORD");
	assert.equal(p.FavouriteSpells[0].first, "A", "spell list untouched");
});

test("RegisterFavourite caps usage at 0xffff", () => {
	const p = new PCStatsStruct();
	p.FavouriteSpells[0] = { first: "A", second: 0xffff };
	p.registerFavourite("A", Favourite.Spell);
	assert.equal(p.FavouriteSpells[0].second, 0xffff, "no overflow past max");
});

test("EnableState/DisableState/GetStateString manage portrait icons", () => {
	const p = new PCStatsStruct();
	assert.equal(p.getStateString(), "");
	p.enableState(3); // char 3+66=69 'E'
	p.enableState(0); // char 66 'B'
	assert.equal(p.getStateString(), "EB");
	// re-enabling an existing icon does not duplicate it
	p.enableState(3);
	assert.equal(p.getStateString(), "EB");
	p.disableState(3);
	assert.equal(p.getStateString(), "B");
	// a disabled icon's slot is reusable
	p.enableState(5);
	assert.equal(p.getStateString(), "BG"); // 5+66=71 'G'
	// STATEICON-1: the sum of 190 and 66 is 0 in upstream's byte and would end the text
	p.enableState(190);
	const code = p.getStateString().charCodeAt(2);
	assert.ok(code > 255, "not a character of the sheet");
	assert.equal(glyphState(code), 190);
	assert.equal(glyphState(71), 5);
});

test("Actor::GetItemSlotInfo reads a quick item slot through GetSlotAndIndex (Actor.cpp:5955–5991)", async () => {
	// The actor used to read {idx, headerIndex} from a camelCase getSlotAndIndex that the
	// PascalCase struct never had, so every quick-item lookup came back empty.
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const { Inventory, ItemExtHeader, CREItem } = await import("../src/index.js");
	const a = new Actor({
		gameData: {
			getItem: () => ({ getExtHeader: (h) => (h === 1 ? { Target: 5, Charges: 3 } : null) }),
		},
	});
	a.PCStats = new PCStatsStruct();
	a.inventory = new Inventory();
	a.inventory.setSlotCount(30);
	a.inventory.Slots[20] = Object.assign(new CREItem(), { ItemResRef: "POTN08", Usages: [1, 4, 0] });
	a.PCStats.initQuickSlot(ACT.QSLOT1, 20, 1);
	const item = new ItemExtHeader();
	a.getItemSlotInfo(item, ACT.QSLOT1, -1);
	assert.equal(item.itemName, "POTN08");
	assert.equal(item.slot, 20);
	assert.equal(item.headerindex, 1);
	assert.equal(item.Charges, 4);
	assert.equal(item.Target, 5);
});

test("a party kill updates the killer's PCStats kill records (Actor.cpp Die → NotifyKill)", () => {
	const p = new PCStatsStruct();
	p.notifyKill(120, 77);
	assert.equal(p.KillsTotalCount, 1);
	assert.equal(p.BestKilledName, 77);
});

// r1742 (wave-13 S3-12): initQuickSlot's unknown-id arm logs at DEBUG (PCStatStruct.cpp:126).
test("initQuickSlot logs an unknown quickslot id at DEBUG", async () => {
	const { LogLevel } = await import("@gemrb-js/formats/core/Logging/Logger.js");
	const { addLogWriter, getMainLogLevel, setMainLogLevel, toggleLogging } = await import(
		"@gemrb-js/formats/core/Logging/Logging.js"
	);
	const lines = [];
	toggleLogging(true);
	const writer = {
		writeLogMessage(m) {
			const name = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${name} [${m.owner}] ${m.message}`);
		},
		flush() {},
	};
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		const p = new PCStatsStruct();
		p.initQuickSlot(1234, 7, 1);
	} finally {
		setMainLogLevel(previous);
		toggleLogging(true);
	}
	assert.ok(
		lines.some((l) => l === "DEBUG [PCSS] InitQuickSlot: unknown which/slot 1234/7"),
		`got: ${JSON.stringify(lines)}`,
	);
});
