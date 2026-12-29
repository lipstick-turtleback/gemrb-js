// Synthetic pin for MoveItemCore (GSUtils.cpp:655–739): MIC return codes + transfer.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { getItemDistance, moveItemCore } from "../src/core/GameScript/GSUtils.js";
import { ASI } from "../src/core/Inventory.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

function mkInv(items) {
	const list = Array.isArray(items) ? items : [items];
	return {
		items: list,
		added: null,
		removeItemByRef(resref, flags) {
			for (let i = this.items.length - 1; i >= 0; i--) {
				const item = this.items[i];
				if (!item || item.ItemResRef !== resref) continue;
				if (flags && (flags & item.Flags) !== flags) continue;
				this.items.splice(i, 1);
				return { slot: i, item };
			}
			return { slot: -1, item: null };
		},
		getSlotCount() {
			return this.items.length;
		},
		getSlotItem(i) {
			return this.items[i] ?? null;
		},
		svc: () => ({ checkItemType: (item, slotType) => (item.ItemType & slotType) !== 0 }),
		addSlotItem(it) {
			this.added = it;
			return ASI.SUCCESS;
		},
	};
}
function mkActor(inv) {
	return {
		Type: 0,
		InParty: false,
		inventory: inv,
		Pos: { x: 0, y: 0 },
		getCurrentArea: () => null,
		getBase: () => 0,
	};
}

test("MoveItemCore: no target -> Invalid(-2)", () => {
	const s = mkActor(mkInv(null));
	assert.equal(moveItemCore(s, null, "ITEM", 0, 0, 1, {}), -2);
});

test("MoveItemCore: missing item -> NoItem(0)", () => {
	const s = mkActor(mkInv(null));
	const t = mkActor(mkInv(null));
	const logs = [];
	const runtime = { log: (_level, message) => logs.push(message) };
	assert.equal(moveItemCore(s, t, "ITEM", 0, 0, 1, runtime), 0);
	assert.deepEqual(logs, ["MoveItemCore: game data unavailable while searching ITEM"]);
});

test("MoveItemCore: transfer -> GotItem(1), setflag applied", () => {
	const item = { Flags: 0, ItemResRef: "ITEM" };
	const s = mkActor(mkInv(item));
	const tinv = mkInv(null);
	const t = mkActor(tinv);
	assert.equal(moveItemCore(s, t, "ITEM", 0, 4, 1, {}), 1);
	assert.equal(tinv.added, item);
	assert.equal(item.Flags & 4, 4, "setflag applied");
});

test("MoveItemCore: full target inventory -> Full(-1)", () => {
	const item = { Flags: 0, ItemResRef: "ITEM" };
	const s = mkActor(mkInv(item));
	const tinv = mkInv(null);
	tinv.addSlotItem = () => ASI.FAILED;
	const t = mkActor(tinv);
	const dropped = [];
	s.getCurrentArea = () => ({ addItemToLocation: (p, it) => dropped.push(it) });
	assert.equal(moveItemCore(s, t, "ITEM", 0, 0, 1, {}), -1);
	assert.equal(dropped.length, 1, "dropped at feet");
});

test("MoveItemCore: direct removal scans duplicate slots backward", () => {
	const first = { Flags: 0, ItemResRef: "ITEM" };
	const last = { Flags: 0, ItemResRef: "ITEM" };
	const sinv = mkInv([first, last]);
	const tinv = mkInv(null);
	assert.equal(moveItemCore(mkActor(sinv), mkActor(tinv), "ITEM", 0, 0, 1, {}), 1);
	assert.equal(tinv.added, last);
	assert.deepEqual(sinv.items, [first]);
});

function bagGameData(stock, saved, removed) {
	const sto = {
		ItemResRef: "POTN08",
		Usages: [1, 0, 0],
		Flags: 0,
		Weight: 0,
		MaxStackAmount: 10,
		AmountInStock: stock,
		InfiniteSupply: 0,
	};
	const store = {
		findItem: (ref) => (ref === "POTN08" ? 0 : -1),
		getItem: () => sto,
		removeItem: (item) => removed.push(item),
	};
	return {
		sto,
		getItem: (ref) => (ref === "BAG01" ? { ItemType: 8192 } : null),
		freeItem: () => {},
		getStore: (name) => (name === "BAG01" ? store : null),
		saveStore: () => saved.push(store),
	};
}

test("MoveItemCore: bag fallback normalizes nonpositive count and persists stock depletion", () => {
	const saved = [];
	const removed = [];
	const gd = bagGameData(3, saved, removed);
	const sinv = mkInv({ ItemResRef: "BAG01", Flags: 0 });
	const tinv = mkInv(null);
	assert.equal(moveItemCore(mkActor(sinv), mkActor(tinv), "POTN08", 0, 0, -4, { gameData: gd }), 1);
	assert.equal(tinv.added.ItemResRef, "POTN08");
	assert.deepEqual(tinv.added.Usages, [1, 0, 0]);
	assert.equal(gd.sto.AmountInStock, 2);
	assert.equal(saved.length, 1);
	assert.equal(removed.length, 0);
});

test("MoveItemCore: bag fallback removes exhausted stock and saves the store", () => {
	const saved = [];
	const removed = [];
	const gd = bagGameData(2, saved, removed);
	const sinv = mkInv({ ItemResRef: "BAG01", Flags: 0 });
	const tinv = mkInv(null);
	assert.equal(moveItemCore(mkActor(sinv), mkActor(tinv), "POTN08", 0, 0, 2, { gameData: gd }), 1);
	assert.deepEqual(tinv.added.Usages, [2, 0, 0]);
	assert.equal(removed.length, 1);
	assert.equal(removed[0], gd.sto);
	assert.equal(saved.length, 1);
});

test("MoveItemCore: failed carried-bag lookup returns NoItem", () => {
	const saved = [];
	const removed = [];
	const logs = [];
	const gd = bagGameData(3, saved, removed);
	const sinv = mkInv({ ItemResRef: "BAG01", Flags: 0 });
	const tinv = mkInv(null);
	const runtime = { gameData: gd, log: (_level, message) => logs.push(message) };
	assert.equal(moveItemCore(mkActor(sinv), mkActor(tinv), "MISSING", 0, 0, 1, runtime), 0);
	assert.equal(tinv.added, null);
	assert.equal(saved.length, 0);
	assert.equal(removed.length, 0);
	assert.deepEqual(logs, ["MoveItemCore: no MISSING found in inventory or carried bags"]);
});

test("GetItemDistance releases its cache reference for normal and sentinel distances", () => {
	const freed = [];
	let refs = 0;
	const item = { getCastingDistance: (header) => (header === 0 ? 10 : 0xffffffff) };
	const runtime = {
		gameData: {
			getItem: () => {
				refs++;
				return item;
			},
			freeItem: (...args) => {
				refs--;
				freed.push(args);
			},
		},
	};
	assert.equal(getItemDistance("ITEM", 0, 0, runtime), 160);
	assert.equal(getItemDistance("ITEM", 1, 0, runtime), 0x7fffffff);
	assert.equal(refs, 0);
	assert.deepEqual(freed, [
		[item, "ITEM", false],
		[item, "ITEM", false],
	]);
});

test("GetItemDistance logs missing items without releasing a cache reference", () => {
	let freed = 0;
	const runtime = {
		gameData: { getItem: () => null, freeItem: () => freed++ },
	};
	// r1437: upstream message verbatim via the Log seam (GSUtils.cpp:2086)
	const { lines, result } = captureLogs(() => getItemDistance("MISSING", 0, 0, runtime));
	assert.equal(result, 0);
	assert.equal(freed, 0);
	assert.deepEqual(lines, ["ERROR [GameScript] Item couldn't be found: MISSING."]);
});

test("a slot can be named, so that of two stacks each is moved (TAKEITEMS-1)", () => {
	const arrows = (count) => ({ ItemResRef: "AROW01", Flags: 0, Usages: [count] });
	const slots = [arrows(20), arrows(40)];
	const from = {
		Type: 0,
		getCurrentArea: () => null,
		inventory: Object.assign(mkInv(slots), {
			removeItem(slot) {
				const [item] = this.items.splice(slot, 1, null);
				return item;
			},
		}),
	};
	const got = [];
	const to = {
		Type: 0,
		getCurrentArea: () => null,
		getBase: () => 0,
		inventory: Object.assign(mkInv([]), { addSlotItem: (it) => (got.push(it), ASI.SUCCESS) }),
	};
	const services = { matching: {}, log() {} };
	for (const slot of [0, 1]) moveItemCore(from, to, "AROW01", 0, 0, 0, services, slot);
	assert.deepEqual(
		got.map((item) => item.Usages[0]),
		[20, 40],
	);
});
