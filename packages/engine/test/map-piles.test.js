// Synthetic pins for Map::ConsolidateContainers (item count) + ActorSpottedByPlayer
// (bestiary known), Map.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { AreaMap } from "../src/core/Map.js";
import { makeTileProps } from "./helpers/tileprops.js";

test("ConsolidateContainers: sums slot counts of live containers", () => {
	const c = (n) => ({ inventory: { getSlotCount: () => n } });
	const ctx = { tileMap: { getContainers: () => [c(3), c(2)], cleanupContainer: () => false } };
	assert.equal(AreaMap.prototype.consolidateContainers.call(ctx), 5);
});

test("ActorSpottedByPlayer: marks bestiary known", () => {
	let known = null;
	const ctx = {
		services: {
			hasFeature: () => true,
			getAvatarsCount: () => 10,
			getAvatarStruct: () => ({ Bestiary: 7 }),
			game: {
				setBeastKnown: (b) => {
					known = b;
				},
			},
		},
	};
	AreaMap.prototype.actorSpottedByPlayer.call(ctx, { BaseStats: { [IE.IE_ANIMATION_ID]: 5 } });
	assert.equal(known, 7);
});

test("ConsolidateContainers drops the stencils of removed piles (Map.cpp:3141–3155)", () => {
	const empty = { inventory: { getSlotCount: () => 0 } };
	const full = { inventory: { getSlotCount: () => 4 } };
	const stencils = new Map([
		[empty, ["of the empty pile"]],
		[full, ["of the full pile"]],
	]);
	const freed = [];
	const ctx = {
		objectStencils: stencils,
		forgetStencil: AreaMap.prototype.forgetStencil,
		videoDriver: () => ({ destroyBuffer: (b) => freed.push(b) }),
		tileMap: { getContainers: () => [full, empty], cleanupContainer: (c) => c === empty },
	};
	assert.equal(AreaMap.prototype.consolidateContainers.call(ctx), 4);
	assert.deepEqual([...stencils.keys()], [full]);
	assert.deepEqual(freed, ["of the empty pile"]);
});

test("MoveVisibleGroundPiles merges explored piles, tops up stacks, regroups copies (Map.cpp:3158–3240)", async () => {
	const { GameData } = await import("../src/core/GameData.js");
	const { PATH_MAP_FLAGS: F } = await import("../src/core/Searchmap.js");
	const { TileMap } = await import("../src/core/TileMap.js");
	const { Point } = await import("@gemrb-js/formats/core/Region.js");
	const { IE_INV_ITEM } = await import("../src/core/Inventory.js");
	const items = {
		ARROW: { MaxStackAmount: 40, ItemType: 5 },
		SWORD: { MaxStackAmount: 0, ItemType: 20 },
		GEM: { MaxStackAmount: 10, ItemType: 34 },
	};
	const gameData = new GameData({});
	gameData.getItem = (ref) => (items[ref] ? { ...items[ref], ItemResRef: ref } : null);
	gameData.freeItem = () => {};
	const map = new AreaMap("area", new TileMap({ XCellCount: 16, YCellCount: 12 }), {
		tileProps: makeTileProps({
			width: 64,
			height: 64,
			flags: new Uint8Array(4096).fill(F.PASSABLE),
		}),
		hasFeature: () => false,
		gameData,
	});
	const item = (ref, count = 1) => ({
		ItemResRef: ref,
		Usages: [count, 0, 0],
		MaxStackAmount: items[ref].MaxStackAmount,
		// SanitizeItem (Interface.cpp:3298–3356) sets STACKED for MaxStackAmount items
		Flags: items[ref].MaxStackAmount ? IE_INV_ITEM.STACKED : 0,
		Expired: 0,
	});
	const here = new Point(16, 12);
	const far = new Point(160, 120);
	const hidden = new Point(320, 240);
	map.addItemToLocation(here, item("ARROW", 30));
	map.addItemToLocation(here, item("SWORD"));
	map.addItemToLocation(far, item("ARROW", 25));
	map.addItemToLocation(far, item("GEM", 2));
	map.addItemToLocation(hidden, item("GEM", 5));
	map.isExplored = (pos) => pos.x < 300; // the pile at `hidden` is unexplored
	map.moveVisibleGroundPiles(here);
	const pile = map.getPile(here);
	const contents = () =>
		Array.from({ length: pile.inventory.getSlotCount() }, (_, i) => {
			const it = pile.inventory.getSlotItem(i);
			return `${it.ItemResRef}:${it.Usages[0]}`;
		});
	// 25 arrows top up the 30-stack to 40; the remaining 15 get a new slot, and
	// the two arrow slots are regrouped at the end
	assert.deepEqual(contents().sort(), ["ARROW:15", "ARROW:40", "GEM:2", "SWORD:1"]);
	assert.equal(map.getPile(far).inventory.getSlotCount(), 0, "the far pile is emptied");
	assert.equal(map.getPile(hidden).inventory.getSlotCount(), 1, "unexplored piles stay");
});
