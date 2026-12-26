// Interface::SanitizeItem (Interface.cpp:3298–3340): stacked/equipped bits are
// cleared, MAGICBIT converts IWD undroppable→magical, item flags mirror onto
// the slot, stackable items arm STACKED + a 1-count, and non-stackables run
// SanitizeCharges (:3260–3286).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { IE_ITEM } from "@gemrb-js/formats/core/Item.js";
import { sanitizeItem, setGameFeatures } from "../src/core/Interface.js";
import { IE_INV_ITEM } from "../src/core/Inventory.js";

function makeItem(flags = 0, usages = [0, 0, 0]) {
	return { ItemResRef: "sw01", Flags: flags, Usages: usages, MaxStackAmount: 0 };
}

test("stacked and equipped bits reset (:3302–3304)", () => {
	const slot = makeItem(IE_INV_ITEM.STACKED | IE_INV_ITEM.EQUIPPED);
	sanitizeItem(slot, { getItem: () => null });
	assert.equal(slot.Flags & (IE_INV_ITEM.STACKED | IE_INV_ITEM.EQUIPPED), 0);
});

test("MAGICBIT converts undroppable to magical (:3306–3311)", () => {
	setGameFeatures([GFFlags.MAGICBIT]);
	const slot = makeItem(IE_INV_ITEM.UNDROPPABLE);
	sanitizeItem(slot, { getItem: () => null, hasFeature: (f) => f === GFFlags.MAGICBIT });
	assert.equal(slot.Flags & IE_INV_ITEM.MAGICAL, IE_INV_ITEM.MAGICAL);
	assert.equal(slot.Flags & IE_INV_ITEM.UNDROPPABLE, 0);
	setGameFeatures([]);
});

test("stackable arms STACKED and a minimum count (:3322–3327)", () => {
	const slot = makeItem(0, [0]);
	sanitizeItem(slot, {
		getItem: () => ({ Flags: 0, MaxStackAmount: 5 }),
		hasFeature: () => false,
	});
	assert.equal(slot.Flags & IE_INV_ITEM.STACKED, IE_INV_ITEM.STACKED);
	assert.equal(slot.Usages[0], 1);
	assert.equal(slot.MaxStackAmount, 5);
});

test("item flags mirror onto the slot and identify low-lore items (:3331–3340)", () => {
	const slot = makeItem(0);
	sanitizeItem(slot, {
		getItem: () => ({
			Flags: IE_ITEM.ADAMANTINE,
			MaxStackAmount: 0,
			LoreToID: 0,
			UseCharge: () => 0,
			getExtHeader: () => null, // no extended header → charges cleared (:3264–3272)
		}),
		hasFeature: () => false,
	});
	assert.equal(slot.Flags & IE_INV_ITEM.ADAMANTINE, IE_INV_ITEM.ADAMANTINE);
	assert.equal(slot.Flags & IE_INV_ITEM.DESTRUCTIBLE, IE_INV_ITEM.DESTRUCTIBLE);
	assert.equal(slot.Flags & IE_INV_ITEM.IDENTIFIED, IE_INV_ITEM.IDENTIFIED);
});
