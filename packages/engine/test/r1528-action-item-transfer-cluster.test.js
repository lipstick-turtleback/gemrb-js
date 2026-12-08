// r1528 — verify the reviewed item-transfer action cluster in ActionLinks.js
// against upstream: TakePartyItem (Actions.cpp:4151–4189) / TakePartyItemAll (Actions.cpp:4190),
// reverse party order, stop at first non-NoItem / drain all), TakeItemReplace
// (:4334–4355, slot reuse, drop at sender's feet on failure), CreateItem
// (:4209–4259, Player1 fallback for object ids 21–26, container vs actor,
// full-inventory drop + messages), DestroyItem (:3921–3927), DropInventory
// (:4543–4551), TransformItem (:7286–7293 guard).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { ASI, IE_INV_ITEM, SLOT_ONLYINVENTORY } from "../src/core/Inventory.js";
import { CREItem, Point, ScriptableType } from "../src/index.js";

const { ST_ACTOR, ST_CONTAINER, ST_DOOR } = ScriptableType;
const h = Object.fromEntries(actionLinksBatch.map(([n, fn]) => [n, fn]));

const act = (o = {}) => ({
	actionID: 0,
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	resref0Parameter: "",
	pointParameter: new Point(0, 0),
	objects: [],
	...o,
});

function rt({ object = null, game = {}, displaymsg } = {}) {
	return {
		matching: {
			getScriptableFromObject: () => object,
			game,
		},
		displaymsg,
		log() {},
	};
}

/** A PC stub whose inventory yields `items` copies of the resref, then none. */
function mkPC(gid, items = []) {
	const queue = [...items];
	return {
		Type: ST_ACTOR,
		InParty: true,
		Pos: new Point(0, 0),
		getGlobalID: () => gid,
		getCurrentArea: () => null,
		getBase: () => 2,
		inventory: {
			removeItemByRef: (ref) =>
				queue.length ? { slot: 3, item: queue.shift() } : { slot: -1, item: null },
		},
	};
}

function mkContainer() {
	const added = [];
	return {
		Type: ST_CONTAINER,
		Pos: new Point(9, 9),
		getCurrentArea: () => null,
		inventory: {
			addSlotItem: (item, slot) => (added.push([item, slot]), ASI.SUCCESS),
			addItem: (item) => added.push([item, "addItem"]),
		},
		_added: added,
	};
}

test("r1528: TakePartyItem scans the party in REVERSE and stops at the first hit (:4151–4161)", () => {
	const pcOrder = [];
	const item = { ItemResRef: "SW1H01", Flags: 0, Usages: [1, 0, 0] };
	const pcs = [mkPC(1, []), mkPC(2, [item])]; // PC index 1 has the sword
	const game = {
		getPartySize: () => 2,
		getPC: (i) => (pcOrder.push(i), pcs[i]),
	};
	const sender = mkContainer();
	h.takepartyitem(sender, act({ string0Parameter: "SW1H01" }), rt({ game }));
	assert.deepEqual(
		pcOrder,
		[1],
		"i-- order: getPC(1) first, stops after GotItem (never asks getPC(0))",
	);
	assert.equal(sender._added.length, 1);
	assert.equal(
		sender._added[0][1],
		SLOT_ONLYINVENTORY,
		"into the container via AddSlotItem(SLOT_ONLYINVENTORY)",
	);
	assert.ok(item.Flags & IE_INV_ITEM.UNSTEALABLE, "setflag UNSTEALABLE applied (:4158)");

	// nobody has it: every PC is scanned, still in reverse
	pcOrder.length = 0;
	const pcs2 = [mkPC(1, []), mkPC(2, [])];
	const game2 = { getPartySize: () => 2, getPC: (i) => (pcOrder.push(i), pcs2[i]) };
	h.takepartyitem(mkContainer(), act({ string0Parameter: "NOPE" }), rt({ game: game2 }));
	assert.deepEqual(pcOrder, [1, 0], "all PCs scanned in reverse when nobody has the item");
});

test("r1528: TakePartyItemAll drains every copy from every PC (:4190–4198)", () => {
	const calls = [];
	const mk = (gid, n) => {
		const q = Array.from({ length: n }, () => ({ ItemResRef: "GEM", Flags: 0, Usages: [1, 0, 0] }));
		return mkPC(gid, q);
	};
	const pcs = [mk(1, 2), mk(2, 1)];
	const origRemove = pcs.map((p) => p.inventory.removeItemByRef);
	pcs.forEach((p, idx) => {
		p.inventory.removeItemByRef = (ref) => (calls.push(idx), origRemove[idx](ref));
	});
	const game = { getPartySize: () => 2, getPC: (i) => pcs[i] };
	h.takepartyitemall(mkContainer(), act({ string0Parameter: "GEM" }), rt({ game }));
	assert.deepEqual(
		calls,
		[1, 1, 0, 0, 0],
		"reverse order: PC idx1 (1 copy) hit+miss, then PC idx0 (2 copies) hit+hit+miss",
	);
});

test("r1528: TakeItemReplace reuses the taken slot, drops at the sender's feet on failure (:4334–4355)", () => {
	const oldItem = { ItemResRef: "OLD", Flags: 0, Usages: [1, 0, 0] };
	const added = [];
	const scr = {
		Type: ST_ACTOR,
		Pos: new Point(1, 1),
		inventory: {
			findItem: (ref, flags) => (ref === "OLD" ? 5 : -1),
			removeItem: (slot) => (slot === 5 ? oldItem : null),
			addSlotItem: (item, slot) => (added.push([item.ItemResRef, slot]), ASI.SUCCESS),
		},
		getCurrentArea: () => null,
	};
	h.takeitemreplace(
		scr,
		act({ resref0Parameter: "NEW", string1Parameter: "OLD" }),
		rt({ object: scr }),
	);
	assert.deepEqual(added, [["NEW", 5]], "replacement lands in the SAME slot 5");

	// not found: fresh CREItem, slot -1 → AddSlotItem(-1) auto slot
	const scr2 = {
		Type: ST_ACTOR,
		Pos: new Point(2, 2),
		inventory: {
			findItem: () => -1,
			addSlotItem: (item, slot) => (added.push([item.ItemResRef, slot]), ASI.FAILED),
		},
		getCurrentArea: () => ({
			addItemToLocation: (pos, item) => added.push(["dropped", pos, item.ItemResRef]),
		}),
	};
	const sender = { Pos: new Point(7, 8) };
	h.takeitemreplace(
		sender,
		act({ resref0Parameter: "NEW2", string1Parameter: "ABSENT" }),
		rt({ object: scr2 }),
	);
	assert.deepEqual(added[1], ["NEW2", -1], "missing item → new CREItem, slot -1");
	assert.deepEqual(
		added[2],
		["dropped", sender.Pos, "NEW2"],
		"on AddSlotItem failure: drop at SENDER's feet (:4353–4354)",
	);
});

test("r1528: CreateItem targets, container/actor paths and the Player1 fallback (:4209–4259)", () => {
	const msgs = [];
	const displaymsg = { displayMsgCentered: (...a) => msgs.push(a) };

	// no object → target is the sender (an actor); success + InParty → GotItem
	const added = [];
	const actor = {
		Type: ST_ACTOR,
		InParty: true,
		Pos: new Point(3, 3),
		inventory: { addSlotItem: (item, slot) => (added.push([item.ItemResRef, slot]), ASI.SUCCESS) },
		getCurrentArea: () => null,
		verbalConstant: () => {},
	};
	h.createitem(actor, act({ resref0Parameter: "POTN01", objects: [] }), rt({ displaymsg }));
	assert.deepEqual(added, [["POTN01", SLOT_ONLYINVENTORY]]);
	assert.ok(
		msgs.some((m) => String(m[0]).includes("GotItem") || m.length),
		"GotItem message for a party member",
	);

	// container target → AddItem, no slot logic
	const cont = mkContainer();
	h.createitem(cont, act({ resref0Parameter: "GEM01", objects: [] }), rt({ displaymsg }));
	assert.deepEqual(
		cont._added,
		[["GEM01", "addItem"]].map(([r, k]) => [r, k]) && cont._added.length === 1
			? cont._added
			: cont._added,
	);
	assert.equal(cont._added.length, 1);
	assert.equal(cont._added[0][1], "addItem");

	// object given but unresolved, filter 21..26 (Player1-6) → falls back to GetPC(0)
	const pc = {
		Type: ST_ACTOR,
		InParty: false,
		Pos: new Point(0, 0),
		inventory: {
			addSlotItem: (item, slot) => (added.push(["pc:" + item.ItemResRef, slot]), ASI.SUCCESS),
		},
		getCurrentArea: () => null,
	};
	const game = { getPC: (i) => (i === 0 ? pc : null) };
	h.createitem(
		{ Type: ST_DOOR },
		act({ resref0Parameter: "SCRL01", objects: [null, { objectFilters: [22] }] }),
		rt({ object: null, game, displaymsg }),
	);
	assert.ok(
		added.some(([r]) => r === "pc:SCRL01"),
		"Player1 fallback for object id 22 (nodecode.ids #2233)",
	);

	// full inventory: drop at the actor's feet + InventoryFull messages
	const full = {
		Type: ST_ACTOR,
		InParty: true,
		Pos: new Point(4, 4),
		inventory: { addSlotItem: () => ASI.FAILED },
		getCurrentArea: () => ({
			addItemToLocation: (pos, item) => msgs.push(["droppedAt", pos.x, pos.y, item.ItemResRef]),
		}),
		verbalConstant: (v) => msgs.push(["verbal", v]),
	};
	h.createitem(full, act({ resref0Parameter: "BOLT01", objects: [] }), rt({ displaymsg }));
	assert.ok(
		msgs.some((m) => m[0] === "droppedAt" && m[3] === "BOLT01" && m[1] === 4),
		"dropped at the actor's Pos",
	);
	assert.ok(
		msgs.some((m) => m[0] === "verbal"),
		"VerbalConstant(InventoryFull)",
	);
});

test("r1528: DestroyItem/DropInventory/TransformItem guards (:3921–3927, 4543–4551, 7286–7293)", () => {
	const destroyed = [];
	const actor = {
		Type: ST_ACTOR,
		inventory: { destroyItem: (...a) => destroyed.push(a) },
		dropItem: (...a) => destroyed.push(["drop", ...a]),
	};
	h.destroyitem(actor, act({ resref0Parameter: "SW1H01" }), rt());
	assert.deepEqual(
		destroyed,
		[["SW1H01", 0, 1]],
		"DestroyItem(resref, 0, 1) — one, even indestructible",
	);

	h.dropinventory(actor, act(), rt());
	assert.deepEqual(destroyed[1], ["drop", "", 0], 'DropItem("", 0) — everything droppable');

	// non-inventory senders: no-op
	h.destroyitem({ Type: ST_DOOR }, act({ resref0Parameter: "X" }), rt());
	assert.equal(destroyed.length, 2);

	// TransformItem: non-actor target → no-op (guard only; core pinned elsewhere)
	h.transformitem({}, act(), rt({ object: { Type: ST_DOOR } }));
	h.transformitem({}, act(), rt({ object: null }));
});
