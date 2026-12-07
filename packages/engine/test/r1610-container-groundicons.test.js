// SPDX-License-Identifier: GPL-2.0-or-later
// r1610 — Container::RefreshGroundIcons pinned (Container.cpp:115–131): the icon
// array is trimmed to min(slotCount, MAX_GROUND_ICON_DRAWN=3) by nulling the
// tail, then each occupied slot's item GroundIcon is resolved through
// gamedata->GetBAMSprite(itm->GroundIcon, 0, 0); an item that fails to load
// leaves the previous icon entry untouched (upstream `continue`).

import assert from "node:assert/strict";
import test from "node:test";
import { Container } from "../src/core/Scriptable/Container.js";
import { MAX_GROUND_ICON_DRAWN } from "../src/core/Scriptable/Scriptable.js";

const mk = (items, itemOk = true) => {
	const c = new Container({});
	c.inventory.Slots = items.map((res) => (res ? { ItemResRef: res } : null));
	const sprites = [];
	c.services = {
		...c.services,
		gameData: {
			getItem: (res) => (itemOk || res !== "BAD" ? { GroundIcon: `ICON_${res}` } : null),
			getBAMSprite: (icon, a, b) => {
				const s = { icon, a, b };
				sprites.push(s);
				return s;
			},
			freeItem: () => {},
		},
	};
	c._sprites = sprites;
	return c;
};

test("r1610 RefreshGroundIcons fills icons bottom-up and nulls the tail (Container.cpp:115–131)", () => {
	assert.equal(MAX_GROUND_ICON_DRAWN, 3);
	const c = mk(["A", "B", "C", "D", "E"]); // 5 slots > 3 drawn
	c.refreshGroundIcons();
	assert.equal(c.groundicons.length, 3, "trimmed to MAX_GROUND_ICON_DRAWN");
	// i = min(5,3) = 3 → slots 2,1,0 drawn; slot 3+ nulled by the tail loop
	assert.deepEqual(
		c.groundicons.map((g) => g?.icon),
		["ICON_A", "ICON_B", "ICON_C"],
		"groundicons[i] = icon of slot i (i runs 2..0)",
	);
	assert.deepEqual(
		c._sprites.map((s) => [s.a, s.b]),
		[
			[0, 0],
			[0, 0],
			[0, 0],
		],
		"GetBAMSprite(icon, 0, 0)",
	);
});

test("r1610 RefreshGroundIcons with fewer slots than max nulls the unused tail", () => {
	const c = mk(["A", "C"]); // 2 slots < MAX_GROUND_ICON_DRAWN
	c.groundicons = ["OLD0", "OLD1", "OLD2"]; // stale entries from a previous refresh
	c.refreshGroundIcons();
	assert.deepEqual(
		c.groundicons.map((g) => (g && g.icon) || null),
		["ICON_A", "ICON_C", null],
	);
	assert.strictEqual(c.groundicons[2], null, "tail beyond min(slotCount, max) nulled (:122–124)");
});

test("r1610 RefreshGroundIcons: unloadable item leaves the old entry (upstream continue, :128)", () => {
	const c = mk(["BAD", "A"], false); // itemOk=false → GetItem("BAD") fails
	c.groundicons = ["STALE", null, null];
	c.refreshGroundIcons();
	assert.equal(
		c.groundicons[0],
		"STALE",
		"slot 0 = BAD → GetItem fails → continue, entry untouched (:128)",
	);
	assert.equal(c.groundicons[1].icon, "ICON_A", "slot 1 loads fine");
});
