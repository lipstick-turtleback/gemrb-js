// Interface::itemTypeTable queries (Interface.cpp:2869–2922) over the canonical
// store: failures/penalties default 0, crit multiplier defaults 2, crit range
// defaults 20, and the fallbacks when the table isn't installed yet.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	canUseItemType,
	checkItemType,
	getArmorFailure,
	getArmorPenalty,
	getCriticalMultiplier,
	getCriticalRange,
	getItemTypeTable,
	getShieldFailure,
	getShieldPenalty,
	setItemTypeTable,
} from "../src/core/Interface.js";

test("queries fall back before InitItemTypes installs the table", () => {
	setItemTypeTable(null);
	assert.equal(getArmorFailure(1), 0);
	assert.equal(getCriticalMultiplier(1), 2); // :2906 default
	assert.equal(getCriticalRange(1), 20); // :2915 default
	assert.equal(canUseItemType(1, { ItemType: 1 }), 0);
	assert.equal(checkItemType({ ItemType: 1 }, 1), 0);
});

test("queries delegate to the canonical table (:2869–2922)", () => {
	const table = {
		getArmorFailure: (t) => t * 10,
		getShieldFailure: (t) => t * 11,
		getArmorPenalty: (t) => t * 12,
		getShieldPenalty: (t) => t * 13,
		getCriticalMultiplier: (t) => t * 2,
		getCriticalRange: (t) => t * 20,
		canUseItemType: (st, item, actor, feedback, equipped, say) => st | item.ItemType,
		checkItemType: (item, slot) => slot & item.ItemType,
	};
	setItemTypeTable(table);
	assert.equal(getItemTypeTable(), table);
	assert.equal(getArmorFailure(3), 30);
	assert.equal(getShieldFailure(3), 33);
	assert.equal(getArmorPenalty(3), 36);
	assert.equal(getShieldPenalty(3), 39);
	assert.equal(getCriticalMultiplier(4), 8);
	assert.equal(getCriticalRange(4), 80);
	assert.equal(
		canUseItemType(1, { ItemType: 2 }, null, false, false, () => {}),
		3,
	);
	assert.equal(checkItemType({ ItemType: 3 }, 2), 2);
	setItemTypeTable(null);
});
