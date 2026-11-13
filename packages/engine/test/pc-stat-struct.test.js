// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for PCStatsStruct (core/Scriptable/PCStatStruct.cpp): kill records, quick
// slots, favourites, and portrait-icon states. Pure engine state.

import assert from "node:assert/strict";
import test from "node:test";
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
	p.NotifyKill(50, 1);
	p.NotifyKill(30, 2);
	assert.equal(p.KillsChapterXP, 80);
	assert.equal(p.KillsTotalXP, 80);
	p.IncrementChapter();
	assert.equal(p.KillsChapterXP, 0);
	assert.equal(p.KillsChapterCount, 0);
	assert.equal(p.KillsTotalXP, 80, "totals preserved");
	assert.equal(p.KillsTotalCount, 2);
});

test("NotifyKill tracks the best kill (<=) and accumulates", () => {
	const p = new PCStatsStruct();
	p.NotifyKill(100, 10);
	assert.equal(p.BestKilledXP, 100);
	assert.equal(p.BestKilledName, 10);
	p.NotifyKill(50, 20);
	assert.equal(p.BestKilledXP, 100, "lower kill does not replace best");
	p.NotifyKill(100, 30);
	assert.equal(p.BestKilledName, 30, "equal XP replaces (<=)");
	assert.equal(p.KillsTotalCount, 3);
	assert.equal(p.KillsTotalXP, 250);
});

test("InitQuickSlot item slots + GetSlotAndIndex", () => {
	const p = new PCStatsStruct();
	p.InitQuickSlot(ACT.QSLOT1, 5, 2);
	assert.deepEqual(p.GetSlotAndIndex(ACT.QSLOT1), { slot: 5, headerindex: 2 });
	p.InitQuickSlot(ACT.QSLOT3, 7, 1);
	assert.deepEqual(p.GetSlotAndIndex(ACT.QSLOT3), { slot: 7, headerindex: 1 });
	// IWD quick item alias maps to the same array
	p.InitQuickSlot(ACT.IWDQITEM + 1, 9, 3);
	assert.deepEqual(p.GetSlotAndIndex(ACT.IWDQITEM + 1), { slot: 9, headerindex: 3 });
	assert.throws(() => p.GetSlotAndIndex(999), /Unknown Quickslot/);
});

test("InitQuickSlot weapon slots set the paired offhand slot (slot+1)", () => {
	const p = new PCStatsStruct();
	p.InitQuickSlot(ACT.WEAPON1, 3, 0);
	assert.equal(p.QuickWeaponSlots[0], 3);
	assert.equal(p.QuickWeaponHeaders[0], 0);
	assert.equal(p.QuickWeaponSlots[4], 4, "offhand = slot+1");
	assert.equal(p.QuickWeaponHeaders[4], 0);
	// empty (0xffff) keeps both invalid
	p.InitQuickSlot(ACT.WEAPON2, 0xffff, 0);
	assert.equal(p.QuickWeaponSlots[1], 0xffff);
	assert.equal(p.QuickWeaponHeaders[1], 0xffff);
	assert.equal(p.QuickWeaponSlots[5], 0xffff);
});

test("InitQuickSlot which=0 updates the header of an existing slot", () => {
	const p = new PCStatsStruct();
	p.InitQuickSlot(ACT.QSLOT1, 5, 2);
	p.InitQuickSlot(0, 5, 9); // find slot 5, update its header
	assert.deepEqual(p.GetSlotAndIndex(ACT.QSLOT1), { slot: 5, headerindex: 9 });
});

test("GetHeaderForSlot searches item then weapon slots, -1 when absent", () => {
	const p = new PCStatsStruct();
	p.InitQuickSlot(ACT.QSLOT1, 5, 2);
	p.InitQuickSlot(ACT.WEAPON1, 3, 0);
	assert.equal(p.GetHeaderForSlot(5), 2, "item slot header");
	assert.equal(p.GetHeaderForSlot(3), 0, "weapon slot header");
	assert.equal(p.GetHeaderForSlot(4), 0, "offhand weapon slot");
	assert.equal(p.GetHeaderForSlot(99), -1, "absent -> -1");
});

test("RegisterFavourite bubbles favourites up by usage count", () => {
	const p = new PCStatsStruct();
	p.RegisterFavourite("A", Favourite.Spell);
	assert.equal(p.FavouriteSpells[3].first, "A", "new candidate lands in the last slot");
	assert.equal(p.FavouriteSpells[3].second, 1);
	p.RegisterFavourite("A", Favourite.Spell);
	assert.equal(p.FavouriteSpells[0].first, "A", "used again -> swapped to front");
	assert.equal(p.FavouriteSpells[0].second, 2);
	p.RegisterFavourite("B", Favourite.Spell);
	assert.equal(p.FavouriteSpells[3].first, "B", "new candidate takes the weakest slot");
	p.RegisterFavourite("B", Favourite.Spell);
	assert.equal(p.FavouriteSpells[1].first, "B", "B bubbles past the empty slots");
	// weapons are a separate list
	p.RegisterFavourite("SWORD", Favourite.Weapon);
	assert.equal(p.FavouriteWeapons[3].first, "SWORD");
	assert.equal(p.FavouriteSpells[0].first, "A", "spell list untouched");
});

test("RegisterFavourite caps usage at 0xffff", () => {
	const p = new PCStatsStruct();
	p.FavouriteSpells[0] = { first: "A", second: 0xffff };
	p.RegisterFavourite("A", Favourite.Spell);
	assert.equal(p.FavouriteSpells[0].second, 0xffff, "no overflow past max");
});

test("EnableState/DisableState/GetStateString manage portrait icons", () => {
	const p = new PCStatsStruct();
	assert.equal(p.GetStateString(), "");
	p.EnableState(3); // char 3+66=69 'E'
	p.EnableState(0); // char 66 'B'
	assert.equal(p.GetStateString(), "EB");
	// re-enabling an existing icon does not duplicate it
	p.EnableState(3);
	assert.equal(p.GetStateString(), "EB");
	p.DisableState(3);
	assert.equal(p.GetStateString(), "B");
	// a disabled icon's slot is reusable
	p.EnableState(5);
	assert.equal(p.GetStateString(), "BG"); // 5+66=71 'G'
});
