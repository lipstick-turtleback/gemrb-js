// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "../src/boot.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction, ControlDragOp } from "../src/core/GUI/Control.js";
import { EventMgr, EventType, GEM_MB } from "../src/core/GUI/EventMgr.js";
import { Window } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { updateTimers } from "../src/core/Interface.js";
import { ASI, CREItem, IE_INV_ITEM, SLOT } from "../src/core/Inventory.js";
import { Palette } from "../src/core/Palette.js";
import { Point, Region } from "../src/core/Region.js";
import { extToType } from "../src/core/Resources/resource-types.js";
import { Color } from "../src/core/RGBAColor.js";
import { Store, StoreActionFlags, StoreType } from "../src/core/Store.js";
import { StoreSession } from "../src/core/StoreSession.js";
import { STRING_FLAGS } from "../src/core/StringMgr.js";
import { bindStoreShoppingWindow, bindStoreStealWindow } from "../src/GUIScripts/GUISTORE.js";
import { inventoryClosed, onDragItem } from "../src/GUIScripts/InventoryCommon.js";
import { IE } from "../src/includes/ie_stats.js";
import { createWindowFromChu, parseChu } from "../src/plugins/CHUImporter/CHUImporter.js";
import {
	dragItem,
	dropDraggedItem,
	getContainerItem,
	getSlotItem,
	isDraggingItem,
} from "../src/plugins/GUIScript/GUIScript.js";
import { parsePlt } from "../src/plugins/PLTImporter/PLTImporter.js";

test("A control drag starts over the pressed control and hands the release to the destination", () => {
	const order = [];
	const win = new Window(new Region(0, 0, 100, 40), { services: {} });
	const source = new Button(new Region(0, 0, 30, 30));
	const dest = new Button(new Region(50, 0, 30, 30));
	win.addSubview(source);
	win.addSubview(dest);
	source.setAction(ControlAction.DragDropCreate, () => {
		// Control.cpp:236–248 — "we have to use a timer so that the dragop is set
		// before the callback is called": the window already holds the operation.
		assert.ok(win.drag instanceof ControlDragOp, "the drag operation is installed first");
		assert.equal(win.drag.dragView, source);
		order.push("create");
	});
	source.setAction(ControlAction.DragDropSource, () => order.push("source"));
	dest.setAction(ControlAction.DragDropDest, () => order.push("dest"));
	// Press inside the source control, then pass the 10 px drag radius without
	// leaving it: a drag starts only while the tracked view is also hovered
	// (Window.cpp:373–376), and the hover target follows the pointer.
	win.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(15, 15), GEM_MB.ACTION, true));
	assert.equal(win.drag, null, "a press alone drags nothing");
	win.dispatchEvent({
		type: EventType.MouseMove,
		pos: new Point(20, 15),
		buttonStates: GEM_MB.ACTION,
	});
	assert.equal(win.drag, null, "still inside the mouse-drag radius (EventMgr.h:249–250)");
	win.dispatchEvent({
		type: EventType.MouseMove,
		pos: new Point(26, 15),
		buttonStates: GEM_MB.ACTION,
	});
	const op = win.drag;
	assert.ok(op instanceof ControlDragOp, "past the radius the tracked view hands out an op");
	assert.deepEqual(order, [], "the create action waits for the timer sweep");
	updateTimers();
	assert.deepEqual(order, ["create"]);
	// Out over the destination: no second operation, the same one rides along.
	win.dispatchEvent({
		type: EventType.MouseMove,
		pos: new Point(55, 15),
		buttonStates: GEM_MB.ACTION,
	});
	assert.equal(win.drag, op);
	// The two controls share no variable name, so they accept each other
	// (Control.cpp:251–261) and the release becomes a drop: Window.cpp:406–418 runs
	// the source and destination actions, tells the source its drag is over, and
	// the mouse-up itself reaches nobody.
	assert.ok(
		win.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(55, 15), GEM_MB.ACTION, false)),
	);
	assert.deepEqual(order, ["create", "source", "dest"]);
	assert.equal(win.drag, null, "drag = NULL after the dispatch (Window.cpp:417)");
	assert.equal(win.trackingView, null);
});

test("PLT decodes bottom-up pixel bands using the selected equipment model colors", () => {
	const bytes = new Uint8Array(28);
	bytes.set(new TextEncoder().encode("PLT V1  "));
	bytes[16] = 1;
	bytes[20] = 2;
	bytes.set([255, 0, 6, 0], 24);
	const palette = new Palette();
	palette.setColor(6, new Color(12, 34, 56, 255));
	const colors = [0, 0, 0, 5 << 8, 0, 0, 0, 0];
	const sprite = parsePlt({ name: "TEST", bytes }).getSprite2D(1, colors, (id) =>
		id === 5 ? palette : null,
	);
	assert.deepEqual([...sprite.pixels], [12, 34, 56, 255, 0, 0, 0, 0]);
	assert.throws(() => parsePlt({ name: "TEST", bytes: bytes.subarray(0, 26) }));
});

test("store-backed bags retain stock on refusal and transfer equipment without changing gold", () => {
	const store = new Store();
	store.Type = StoreType.BG2Cont;
	store.Name = "BAG";
	store.Flags = StoreActionFlags.Buy | StoreActionFlags.Sell;
	store.purchased_categories = [4];
	store.Capacity = 1;
	const arrow = new CREItem();
	arrow.ItemResRef = "ARROW";
	arrow.Flags = IE_INV_ITEM.RESELLABLE | IE_INV_ITEM.STACKED;
	arrow.Usages[0] = 12;
	arrow.MaxStackAmount = 20;
	let slotItem = arrow;
	let space = false;
	const pc = {
		inventory: {
			getSlotItem: () => slotItem,
			removeItem: () => {
				const item = slotItem;
				slotItem = null;
				return item;
			},
			addSlotItem: (item) => {
				if (!space) return ASI.FAILED;
				slotItem = item;
				return ASI.SUCCESS;
			},
		},
	};
	const game = { partyGold: 12 };
	const session = new StoreSession(store, {
		game,
		services: { getItem: () => ({ ItemType: 4 }), makeItem: (item) => new CREItem(item) },
	});
	assert.deepEqual(session.sell(pc, 0), { ok: true, gain: 0 });
	assert.equal(slotItem, null);
	assert.equal(store.getBagDepositRefusal(arrow, 4, pc), "bag-full");
	assert.deepEqual(session.buy(pc, 0), { ok: false, reason: "space" });
	assert.equal(store.items[0].Usages[0] * store.items[0].AmountInStock, 12);
	space = true;
	assert.deepEqual(session.buy(pc, 0), { ok: true, cost: 0 });
	assert.equal(slotItem.Usages[0], 1);
	assert.equal(store.items[0].AmountInStock, 11);
	assert.equal(game.partyGold, 12);
});

const enabled = process.env.GRB_TEST_DATA === "1";

async function bootInventory(install) {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const path = decodeURIComponent(
		new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
	);
	const logger = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	return bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger,
	});
}

test("BG2 inventory lifts stacks, swaps equipment, passes items, and drops them on close", {
	skip: !enabled && "set GRB_TEST_DATA=1 to use the BG2 demo disc",
}, async () => {
	const eng = await bootInventory("bg2-demo/game");
	await eng.cache.prefetchArea("AR0601");
	const map = eng.game.getMap("AR0601", true);
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "TEST" });
	const recipient = eng.createPartyMember({ classId: 1, level: 7, name: "MAGE" });
	for (const actor of [pc, recipient]) {
		eng.game.joinParty(actor);
		map.addActor(actor, true);
		actor.setPos(new Point(1500, 800), true);
	}
	eng.game.selectPCSingle(pc.InParty);
	const gs = eng.guiScript;
	const layout = eng.slotLayout();
	const slots = eng.game.slotTable;
	const armor = slots.findSlot(layout.armor);
	const pack = slots.findSlot(layout.backpack[2]);
	const arrows = slots.findSlot(layout.backpack[3]);
	const equipped = pc.inventory.getSlotItem(layout.armor);
	assert.ok(equipped);
	assert.ok(pc.getBase(IE.IE_ENCUMBRANCE) > 0);
	dragItem(gs, pc, armor);
	assert.equal(pc.inventory.getSlotItem(layout.armor), null);
	assert.equal(dropDraggedItem(gs, pc, pack), ASI.SUCCESS);
	assert.equal(pc.inventory.getSlotItem(layout.backpack[2]), equipped);
	dragItem(gs, pc, pack);
	assert.equal(dropDraggedItem(gs, recipient, slots.findSlot(layout.armor)), ASI.FAILED);
	recipient.setPos(new Point(5000, 800), true);
	assert.equal(dropDraggedItem(gs, recipient, -3), ASI.FAILED);
	recipient.setPos(pc.Pos, true);
	assert.equal(dropDraggedItem(gs, pc, -1), ASI.SUCCESS);
	assert.equal(pc.inventory.getSlotItem(layout.armor), equipped);
	equipped.Flags |= IE_INV_ITEM.CURSED;
	dragItem(gs, pc, armor);
	assert.equal(isDraggingItem(gs), false);
	assert.equal(pc.inventory.getSlotItem(layout.armor), equipped);
	equipped.Flags &= ~IE_INV_ITEM.CURSED;

	pc.inventory.addSlotItemRes("AROW01", layout.backpack[3], 9, 0, 0);
	assert.equal(getSlotItem(gs, pc, arrows).Usages0, 9);
	dragItem(gs, pc, arrows, 4);
	assert.equal(getSlotItem(gs, pc, arrows).Usages0, 5);
	assert.equal(getSlotItem(gs, null, 0).Usages0, 4);
	assert.equal(dropDraggedItem(gs, recipient, -3), ASI.SUCCESS);
	assert.ok(recipient.inventory.Slots.some((i) => i?.ItemResRef === "AROW01" && i.Usages[0] === 4));

	dragItem(gs, pc, arrows);
	assert.equal(dropDraggedItem(gs, pc, -2), ASI.SUCCESS);
	assert.equal(getContainerItem(gs, pc, 0).Usages0, 5);
	assert.equal(isDraggingItem(gs), false);
	dragItem(gs, pc, 0, 0, 1);
	inventoryClosed({ gs, getPC: () => pc });
	assert.equal(isDraggingItem(gs), false);
	assert.ok(pc.inventory.Slots.some((i) => i?.ItemResRef === "AROW01" && i.Usages[0] === 5));
	assert.equal(getContainerItem(gs, pc, 0), null);

	const swapSlot = layout.backpack.at(-1);
	pc.inventory.addSlotItemRes("POTN08", swapSlot, 1, 0, 0);
	const existing = pc.inventory.getSlotItem(swapSlot);
	assert.ok(existing);
	dragItem(gs, pc, armor);
	assert.equal(dropDraggedItem(gs, pc, slots.findSlot(swapSlot)), ASI.SWAPPED);
	assert.equal(pc.inventory.getSlotItem(swapSlot), equipped);
	assert.equal(getSlotItem(gs, null, 0).ItemResRef, existing.ItemResRef);
	inventoryClosed({ gs, getPC: () => pc });
});

test("BG2:EE equipment categories and bag transfers use GemRB's slot rules", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
}, async () => {
	const eng = await bootInventory("Baldur's Gate II Enhanced Edition");
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "TEST" });
	eng.game.joinParty(pc);
	const gs = eng.guiScript;
	const layout = eng.slotLayout();
	const slots = eng.game.slotTable;
	const [potSlot, bagSlot] = layout.backpack.slice(-2);
	const potion = slots.findSlot(potSlot);
	const bag = slots.findSlot(bagSlot);
	const quick = slots.findSlot(layout.quick[0]);
	pc.inventory.addSlotItemRes("POTN08", potSlot, 1, 0, 0);
	pc.inventory.addSlotItemRes("BAG06", bagSlot, 1, 0, 0);
	dragItem(gs, pc, potion);
	assert.equal(dropDraggedItem(gs, pc, quick), ASI.SUCCESS);
	dragItem(gs, pc, quick);
	onDragItem({ gs, getPC: () => pc, getWindow: () => null, refresh() {} }, { value: bag });
	assert.equal(isDraggingItem(gs), false);
	assert.equal(pc.inventory.getSlotItem(bagSlot).ItemResRef, "BAG06");
	const session = await eng.openStoreSession("BAG06");
	const index = session.store.items.findIndex((item) => item.ItemResRef === "POTN08");
	assert.ok(index >= 0);
	const gold = eng.game.partyGold;
	assert.deepEqual(session.buy(pc, index), { ok: true, cost: 0 });
	assert.equal(eng.game.partyGold, gold);
	assert.ok(pc.inventory.Slots.some((item) => item?.ItemResRef === "POTN08"));
});

function bindShopping(eng, session, windowId = 2, services = {}) {
	const bytes = eng.scheduler.getBytesSync("GUISTORE", extToType("chu"));
	const chu = parseChu(bytes, "GUISTORE");
	const manager = new WindowManager();
	const loadWindow = (id) =>
		createWindowFromChu(
			chu,
			chu.windows.findIndex((win) => win.windowId === id),
			{
				windowManager: manager,
				getString: eng.getString,
				getFont: eng.cache.peekBamFont,
				getAnimationFactory: eng.cache.peekBamFactory,
			},
		);
	const window = loadWindow(windowId);
	const footer = loadWindow(3);
	const bind = windowId === 6 ? bindStoreStealWindow : bindStoreShoppingWindow;
	const shop = bind(window, footer, {
		session,
		gs: eng.guiScript,
		gameType: eng.gameType, // GameCheck reads GemRB.GameType, as the host svc carries it
		isEE: eng.isEE,
		getPC: () => eng.game.getSelectedPCSingle(),
		getBackpack: () => eng.slotLayout().backpack,
		getFont: eng.cache.peekBamFont,
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		loadWindow,
		...services,
	});
	return { window, footer, manager, shop };
}

for (const [root, dataFlag] of [
	["bg2-demo/game", "GRB_TEST_DATA"],
	["Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`GUISTORE shopping slots carry the SetupBorders/SetupItems overlays (${root})`, {
		skip: process.env[dataFlag] !== "1" && `set ${dataFlag}=1 to load the game data`,
	}, async () => {
		const eng = await bootInventory(root);
		const pc = eng.createPartyMember({ classId: 2, name: "FIGHTER", level: 5 });
		eng.game.joinParty(pc);
		eng.game.selectPCSingle(pc.InParty);
		const session = await eng.openStoreSession("ROGER");
		const entry = session.store.items[0];
		entry.Flags &= ~IE_INV_ITEM.IDENTIFIED;
		const { window } = bindShopping(eng, session, 2, {});
		const button = window.getControl(5);
		// GUISTORE.py:267–280: three filled overlays, BG2/EE's navy ID color
		assert.deepEqual(
			button.borders.slice(0, 3).map((b) => b.filled),
			[true, true, true],
		);
		assert.deepEqual([button.borders[0].color.b, button.borders[0].color.a], [128, 160]);
		// :1705–1707 — the unidentified first stock entry lights border 0
		assert.equal(button.borders[0].enabled, true);
		const usable = eng.guiScript.itemTypes.canUseItemType(
			SLOT.ANY,
			eng.gameData.getItem(entry.ItemResRef, true),
			pc,
		);
		assert.equal(button.borders[1].enabled, !usable, ":1667–1668 unusable overlay");

		// RedrawStoreShoppingWindow (GUISTORE.py:1244–1247): buying needs a free backpack slot
		const buy = window.getControl(2);
		const backpack = eng.slotLayout().backpack;
		const filled = backpack.filter((slot) => !pc.inventory.getSlotItem(slot));
		for (const slot of filled) pc.inventory.setSlotItem(new CREItem(entry), slot);
		button.performAction(ControlAction.Click);
		assert.equal(button.state, ButtonState.SELECTED);
		assert.equal(buy.state, ButtonState.DISABLED, "a full backpack disables Buy");
		for (const slot of filled) pc.inventory.setSlotItem(null, slot);
		button.performAction(ControlAction.Click);
		button.performAction(ControlAction.Click);
		assert.equal(buy.state, ButtonState.UNPRESSED, "room again: Buy is enabled");
	});

	test(`GUISTORE Steal opens from the service bar and uses the selected thief (${root})`, {
		skip: process.env[dataFlag] !== "1" && `set ${dataFlag}=1 to load the game data`,
	}, async () => {
		const eng = await bootInventory(root);
		const thief = eng.createPartyMember({ classId: 4, name: "THIEF", level: 5 });
		const fighter = eng.createPartyMember({ classId: 2, name: "FIGHTER", level: 5 });
		for (const pc of [thief, fighter]) eng.game.joinParty(pc);
		eng.game.selectPCSingle(thief.InParty);
		const session = await eng.openStoreSession("ROGER");
		const entry = session.store.items[0];
		assert.ok(session.canSteal(entry), "Roger's authored store offers stealable stock");
		entry.InfiniteSupply = 0;
		entry.AmountInStock = 2;
		let tab;
		const services = {
			openService: (name) => {
				tab = name;
			},
		};
		const buying = bindShopping(eng, session, 2, services);
		const service = session.store.Flags & StoreActionFlags.ID ? 3 : 2;
		buying.footer.getControl(service).performAction(ControlAction.Click);
		assert.equal(tab, "steal");
		const { window, footer, shop, manager } = bindShopping(eng, session, 6, services);
		assert.equal(footer.getControl(service).state, ButtonState.SELECTED);
		const item = window.getControl(4);
		const steal = window.getControl(1);
		// InitStoreStealWindow's SetupBorders (GUISTORE.py:561–577) armed all three overlays
		assert.ok(item.borders.slice(0, 3).every((border) => border?.filled));
		assert.equal(steal.state, ButtonState.DISABLED);

		eng.game.selectPCSingle(fighter.InParty);
		fighter.setBase(IE.IE_PICKPOCKET, 0);
		shop.selectPC();
		assert.equal(item.state, ButtonState.LOCKED);
		assert.equal(steal.state, ButtonState.DISABLED);

		eng.game.selectPCSingle(thief.InParty);
		thief.setBase(IE.IE_PICKPOCKET, 200);
		session.sv.roll = () => 30;
		shop.selectPC();
		item.performAction(ControlAction.RightClick);
		assert.equal(manager.modalWindow()?.windowId, 12);
		manager.modalWindow().close();

		item.performAction(ControlAction.Click);
		assert.equal(item.state, ButtonState.SELECTED);
		assert.equal(steal.state, ButtonState.UNPRESSED);
		const backpack = eng.slotLayout().backpack;
		const emptySlots = backpack.filter((slot) => !thief.inventory.getSlotItem(slot));
		for (const slot of emptySlots) thief.inventory.setSlotItem(new CREItem(entry), slot);
		shop.selectPC();
		item.performAction(ControlAction.Click);
		assert.equal(steal.state, ButtonState.DISABLED, "a full pack prevents the theft check");
		for (const slot of emptySlots) thief.inventory.setSlotItem(null, slot);
		shop.selectPC();
		item.performAction(ControlAction.Click);
		const gold = eng.game.partyGold;
		steal.performAction(ControlAction.Click);
		assert.equal(eng.game.partyGold, gold);
		assert.equal(entry.AmountInStock, 1);
		assert.ok(
			thief.inventory.Slots.some(
				(slot) => slot?.ItemResRef === entry.ItemResRef && slot.Flags & IE_INV_ITEM.STOLEN,
			),
		);

		footer.getControl(1).performAction(ControlAction.Click);
		assert.equal(tab, "buy");
		let caught;
		session.sv.stealFailed = (pc) => {
			caught = pc;
		};
		thief.setBase(IE.IE_PICKPOCKET, 1);
		thief.refreshEffectsNow();
		session.sv.roll = () => 100;
		assert.equal(steal.state, ButtonState.UNPRESSED);
		steal.performAction(ControlAction.Click);
		assert.ok(caught === thief);
		assert.equal(entry.AmountInStock, 1);
		assert.equal(manager.isOpenWindow(window), false);
	});
}

test("BG2 GUISTORE opens a merchant, shows stock information and charges the selected total", {
	skip: !enabled && "set GRB_TEST_DATA=1 to use the BG2 demo disc",
}, async () => {
	const eng = await bootInventory("bg2-demo/game");
	const pc = eng.createPartyMember({ classId: 2, name: "BUYER", level: 7 });
	eng.game.joinParty(pc);
	eng.game.selectPCSingle(pc.InParty);
	let opened;
	let closed = false;
	eng.onStoreOpen = (ref) => {
		opened = ref;
	};
	eng.onStoreClose = () => {
		closed = true;
	};
	eng.scriptRuntime.setCurrentStore("RIBALD3", pc.getGlobalID());
	eng.scriptRuntime.setEventFlag(256); // EF_OPENSTORE (Interface.cpp)
	assert.equal(opened, "RIBALD3");
	const session = await eng.openStoreSession(opened);
	const { window, footer, manager } = bindShopping(eng, session);
	const entry = session.store.items[0];
	entry.AmountInStock = 3;
	const cost = session.purchasePrice(entry);
	const row = window.getControl(5);
	const buy = window.getControl(2);
	assert.equal(buy.state, ButtonState.DISABLED);
	assert.ok(window.getControl(0x10000012).text.includes(row.tooltip));
	row.performAction(ControlAction.RightClick);
	assert.equal(manager.modalWindow().windowId, 12);
	manager.modalWindow().close();
	row.performAction(ControlAction.Click);
	assert.equal(row.state, ButtonState.SELECTED);
	assert.equal(window.getControl(0x1000002b).text, String(cost));
	row.onMouseUp(new Point(), { button: GEM_MB.ACTION, repeats: 2 });
	const amount = manager.modalWindow();
	assert.equal(amount.windowId, 16);
	const quantity = amount.getControl(6);
	quantity.textInput({ text: "xyz" });
	assert.equal(quantity.queryText(), "1", "merchant quantity also rejects letters");
	amount.getControl(6).setText("2");
	amount.getControl(6).performAction(ControlAction.CustomAction);
	assert.equal(window.getControl(0x1000002b).text, String(2 * cost));

	buy.performAction(ControlAction.Click);
	assert.equal(manager.modalWindow().windowId, 10);
	assert.equal(eng.game.partyGold, 0);
	assert.equal(session.store.items[0], entry);
	manager.modalWindow().close();

	eng.game.addGold(2 * cost + 1);
	buy.performAction(ControlAction.Click);
	assert.equal(eng.game.partyGold, 1);
	assert.equal(entry.AmountInStock, 1);
	assert.ok(
		eng
			.slotLayout()
			.backpack.some((i) => pc.inventory.getSlotItem(i)?.ItemResRef === entry.ItemResRef),
	);
	footer.getControl(0).performAction(ControlAction.Click);
	assert.equal(manager.isOpenWindow(window), false);
	eng.leaveStore(opened);
	assert.equal(eng.scriptRuntime.getCurrentStore(), null);
	assert.ok(closed);
});

test("BG2:EE GUISTORE deposits and withdraws with no gold and follows the selected party member", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
}, async () => {
	const eng = await bootInventory("Baldur's Gate II Enhanced Edition");
	const first = eng.createPartyMember({ classId: 2, name: "FIRST", level: 7 });
	const second = eng.createPartyMember({ classId: 2, name: "SECOND", level: 7 });
	for (const pc of [first, second]) eng.game.joinParty(pc);
	eng.game.selectPCSingle(first.InParty);
	const [potion, bag] = eng.slotLayout().backpack.slice(-2);
	first.inventory.addSlotItemRes("POTN08", potion, 1, 0, 0);
	first.inventory.addSlotItemRes("BAG06", bag, 1, 0, 0);
	const session = await eng.openStoreSession("BAG06");
	const { shop, window } = bindShopping(eng, session);
	const transfer = window.getControl(3);
	const stock = session.store.items.length;
	const gold = eng.game.partyGold;
	const slots = eng.slotLayout().backpack;
	const potionIndex = slots.filter((i) => first.inventory.getSlotItem(i)).indexOf(potion);
	assert.ok(potionIndex >= 0 && potionIndex < 6);
	window.getControl(13 + potionIndex).performAction(ControlAction.Click);
	assert.equal(transfer.state, ButtonState.UNPRESSED);

	eng.game.selectPCSingle(second.InParty);
	shop.selectPC();
	assert.equal(transfer.state, ButtonState.DISABLED);
	assert.ok(first.inventory.getSlotItem(potion));
	eng.game.selectPCSingle(first.InParty);
	shop.selectPC();
	window.getControl(13 + potionIndex).performAction(ControlAction.Click);
	transfer.performAction(ControlAction.Click);
	assert.equal(first.inventory.getSlotItem(potion), null);
	assert.equal(session.store.items.length, stock + 1);

	const index = session.store.items.findIndex((item) => item.ItemResRef === "POTN08");
	window.getControl(11).setValue(index);
	const visible = index - window.getControl(11).value;
	window.getControl(5 + visible).performAction(ControlAction.Click);
	window.getControl(2).performAction(ControlAction.Click);
	assert.ok(slots.some((i) => first.inventory.getSlotItem(i)?.ItemResRef === "POTN08"));
	assert.equal(eng.game.partyGold, gold);
	assert.equal(session.store.items.length, stock);
	eng.leaveStore("BAG06");
	assert.equal((await eng.openStoreSession("BAG06")).store.items.length, stock);
});

test("BG2:EE stock GUIINV opens behind the top-window law and pauses the game", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
}, async () => {
	const {
		BitOp,
		CHUImporter,
		getScriptingView,
		selectionChanged,
		SV_HEIGHT,
		SV_WIDTH,
		toggleInventoryWindow,
		updateInventoryWindow,
		viewAddAlias,
		WindowFlags,
		WindowPosition,
	} = await import("../src/index.js");
	const eng = await bootInventory("Baldur's Gate II Enhanced Edition");
	await eng.loadCampaignTemplate();

	const manager = new WindowManager({ getScreenSize: () => ({ w: 1280, h: 756 }) });
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 0 });
	manager.setEventMgr(events);
	viewAddAlias(manager.gameWin, "GAMEWIN", 0, true);
	manager.setGUIFactory(
		new CHUImporter({
			windowManager: manager,
			getString: (ref) => eng.getString(ref),
			getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
			getButtonFont: () => null,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			hasFeature: eng.gameData.services.hasFeature,
			getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
		}),
	);

	const hudChu = parseChu(eng.scheduler.getBytesSync("GUIW10", extToType("chu")), "GUIW10");
	const createHudWindow = (id) =>
		createWindowFromChu(
			hudChu,
			hudChu.windows.findIndex((w) => w.windowId === id),
			{
				windowManager: manager,
				getString: (ref) => eng.getString(ref),
				getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
				getButtonFont: () => null,
				getBackgroundSprite: eng.cache.peekMosSprite,
				getAnimationFactory: eng.cache.peekBamFactory,
				hasFeature: eng.gameData.services.hasFeature,
			},
		);
	const menu = createHudWindow(0);
	const actions = createHudWindow(3);
	const messages = createHudWindow(12);
	menu.setPosition(WindowPosition.Left | WindowPosition.Vmid);
	actions.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
	messages.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
	menu.setFlags(WindowFlags.Borderless, BitOp.OR);
	actions.setFlags(WindowFlags.Borderless, BitOp.OR);
	messages.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewAddAlias(menu, "OPTWIN", 0, true);
	viewAddAlias(actions, "ACTWIN", 0, true);
	viewAddAlias(messages, "MSGWIN", 0, true);
	const views = { OPTWIN: menu, ACTWIN: actions, MSGWIN: messages, GAMEWIN: manager.gameWin };

	const fighter = eng.createPartyMember({ classId: 2, level: 5, name: "FIGHTER" });
	eng.game.joinParty(fighter);
	assert.equal(eng.game.selectPCSingle(fighter.InParty), true);

	const gamePause = (mode = 0, flags = 0) => {
		if (mode === 3) return eng.isPaused() ? 1 : 0;
		const on = mode === 2 ? !eng.isPaused() : mode === 1;
		eng.setPause(on, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
		return eng.isPaused() ? 1 : 0;
	};
	const svc = {
		gs: eng.guiScript,
		game: eng.game,
		gameData: eng.gameData,
		gameType: eng.gameType,
		isEE: true,
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		getString: (ref) => eng.getString(ref),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) => views[name] ?? null,
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUIINV", pos),
		gamePause,
		getPC: () => eng.game.getSelectedPCSingle(),
		vars: eng.dictionary,
		getWindow: () => getScriptingView("WIN_INV", 0),
		refresh: () => {
			const win = getScriptingView("WIN_INV", 0);
			if (win) updateInventoryWindow(win, svc);
		},
		inCombat: () => false,
		updatePortraitWindow: () => false,
		closeContainerWindow: () => false,
		playSound: () => false,
	};
	eng.guiHooks.selectionChanged = () => selectionChanged(svc);

	// Close any GUIINV alias left by earlier tests in this process (Window.cpp:38–39).
	getScriptingView("GUIINV", 2)?.close();

	toggleInventoryWindow(svc, null);
	const page = getScriptingView("WIN_TOP", 0);
	assert.equal(page.windowId, 2, "authored inventory page");
	assert.equal(eng.isPaused(), true, "bg2/GUIINV.py:124 pauses");
	assert.equal(manager.gameWin.isDisabled(), true);
	assert.equal(actions.isVisible(), false);
	assert.equal(messages.isVisible(), false);

	// InitInventoryWindow bound the EE paperdoll and the text-area message sys
	assert.equal(page.getControl(50)?.state, ButtonState.LOCKED, "portrait slot locked");
	assert.notEqual(page.getControl(64), null, "EE message text area (control 64)");
	assert.ok(page.getControl(0x10000032)?.text.length > 0, "name label filled");

	toggleInventoryWindow(svc, null);
	assert.equal(getScriptingView("WIN_TOP", 0), null);
	assert.equal(eng.isPaused(), false);
	assert.equal(manager.gameWin.isDisabled(), false);
	assert.equal(actions.isVisible(), true);
	assert.equal(messages.isVisible(), true);
});

test("BG2:EE stock GUISTORE opens the service bar under the shopping top window", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
}, async () => {
	const {
		BitOp,
		ButtonState,
		CHUImporter,
		extToType,
		getScriptingView,
		openStoreWindow,
		parseChu,
		SV_HEIGHT,
		SV_WIDTH,
		viewAddAlias,
		WindowFlags,
		WindowManager,
		WindowPosition,
		createWindowFromChu,
		ControlAction,
	} = await import("@grb/engine");
	const eng = await bootInventory("Baldur's Gate II Enhanced Edition");

	const manager = new WindowManager({ getScreenSize: () => ({ w: 1280, h: 756 }) });
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 0 });
	manager.setEventMgr(events);
	viewAddAlias(manager.gameWin, "GAMEWIN", 0, true);
	const factory = new CHUImporter({
		windowManager: manager,
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getButtonFont: () => null,
		getBackgroundSprite: eng.cache.peekMosSprite,
		getAnimationFactory: eng.cache.peekBamFactory,
		hasFeature: eng.gameData.services.hasFeature,
		getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
	});
	manager.setGUIFactory(factory);

	const chu = parseChu(eng.scheduler.getBytesSync("GUIW10", extToType("chu")), "GUIW10");
	const menu = createWindowFromChu(
		chu,
		chu.windows.findIndex((w) => w.windowId === 0),
		{
			windowManager: manager,
			getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
			getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
			getButtonFont: () => null,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			hasFeature: eng.gameData.services.hasFeature,
		},
	);
	menu.setPosition(WindowPosition.Left | WindowPosition.Vmid);
	menu.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewAddAlias(menu, "OPTWIN", 0, true);

	const fighter = eng.createPartyMember({ classId: 2, level: 5, name: "FIGHTER" });
	eng.game.joinParty(fighter);
	eng.game.selectPCSingle(fighter.InParty);

	const session = await eng.openStoreSession("ROGER");
	const backpack = eng.slotLayout().backpack;
	const bagSlot = backpack.find((slot) => !fighter.inventory.getSlotItem(slot));
	fighter.inventory.addSlotItemRes("BAG06", bagSlot, 1, 0, 0);
	assert.equal(fighter.inventory.getSlotItem(bagSlot)?.ItemResRef, "BAG06");
	const bagRow = backpack.filter((slot) => fighter.inventory.getSlotItem(slot)).indexOf(bagSlot);
	assert.ok(bagRow >= 0 && bagRow < 6, "the case is visible in the first page");
	assert.ok(eng.gameData.getStore("BAG06"), "stock potion case mounted");
	// Clear stale GUISTORE aliases left by the harness binds above (Window.cpp:38–39).
	getScriptingView("GUISTORE", 2)?.close();
	getScriptingView("GUISTORE", 3)?.close();
	getScriptingView("GUISTORE", 6)?.close();
	getScriptingView("WIN_TOP", 0)?.close();
	getScriptingView("WIN_STORE", 0)?.close();

	const svc = {
		gs: eng.guiScript,
		game: eng.game,
		gameData: eng.gameData,
		gameType: eng.gameType,
		isEE: true,
		session,
		tab: "buy",
		storeRef: "ROGER",
		storeExists: (ref) => Boolean(eng.gameData.getStore(ref)),
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		setToken: (name, value) => eng.guiScript.setToken(name, value),
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) =>
			name === "OPTWIN" ? menu : name === "GAMEWIN" ? manager.gameWin : getScriptingView(name, 0),
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUISTORE", pos),
		getPC: () => eng.game.getSelectedPCSingle(),
		getBackpack: () => eng.slotLayout().backpack,
		gamePause: (mode = 0, flags = 0) => {
			if (mode === 3) return eng.isPaused() ? 1 : 0;
			eng.setPause(mode === 1, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
			return eng.isPaused() ? 1 : 0;
		},
		leaveStore: () => {},
	};

	const bar = openStoreWindow(svc);
	assert.equal(bar?.windowId, 3, "GUISTORE service bar");
	const shop = getScriptingView("WIN_TOP", 0);
	assert.equal(shop?.windowId, 2, "shopping window is the top window");
	// PositionStoreWinRelativeTo (GUISTORE.py:146–162): the bar snaps below the shop.
	assert.equal(bar.frame.y, shop.frame.y + shop.frame.h, "bar sits under the service window");
	assert.equal(eng.isPaused(), true, "a store with no inventory open pauses (GUISTORE.py:202)");
	assert.equal(menu.isDisabled(), true, "the menu is dimmed while shopping (GUISTORE.py:225)");
	assert.equal(bar.getControl(0)?.text, eng.getString(11973).toUpperCase(), "Done label");
	assert.equal(bar.getControl(1)?.state, ButtonState.SELECTED, "buy radio selected");
	assert.ok(shop.getControl(0x10000003)?.text, "store name label");

	assert.equal(shop.getControl(13 + bagRow).performAction(ControlAction.DoubleClick), true);
	assert.equal(getScriptingView("WIN_TOP", 0), shop, "the existing shop owns the bag");
	assert.equal(shop.getControl(50).state, ButtonState.UNPRESSED);
	assert.equal(shop.getControl(50).performAction(ControlAction.Click), true);
	assert.equal(getScriptingView("WIN_TOP", 0), shop, "closing the case keeps the shop open");
	assert.equal(shop.getControl(50).state, ButtonState.LOCKED);

	// Roger's footer radios: 2=identify (GUISTORE:4), 3=steal (GUISTORE:6).
	bar.getControl(2).performAction(ControlAction.Click);
	const ident = getScriptingView("WIN_TOP", 0);
	assert.equal(ident?.windowId, 4, "identify window opened");
	assert.equal(bar.frame.y, ident.frame.y + ident.frame.h, "bar follows the identify window");
	// UpdateStoreCommon (:969–988) and the aggregate price (:1441–1449).
	assert.equal(
		ident.getControl(0x10000000)?.text,
		eng.getString(session.store.StoreName).toUpperCase(),
	);
	assert.equal(ident.getControl(0x10000003)?.text, "0", "no selected items → price 0");
	assert.equal(
		ident.getControl(5)?.state,
		ButtonState.DISABLED,
		"Identify disabled until selected",
	);
	bar.getControl(3).performAction(ControlAction.Click);
	const steal = getScriptingView("WIN_TOP", 0);
	assert.equal(steal?.windowId, 6, "steal window opened");
	assert.equal(bar.frame.y, steal.frame.y + steal.frame.h, "bar follows the service window");

	// CloseStoreWindow (GUISTORE.py:112–137): unpause, menu live, windows gone.
	bar.getControl(0).performAction(ControlAction.Click);
	assert.equal(getScriptingView("WIN_STORE", 0), null);
	assert.equal(getScriptingView("WIN_TOP", 0), null);
	assert.equal(menu.isDisabled(), false);
	assert.equal(eng.isPaused(), false);
});

test("BG2:EE temple store opens the cure pane as its first service", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
}, async () => {
	const {
		BitOp,
		ButtonState,
		CHUImporter,
		createWindowFromChu,
		extToType,
		getScriptingView,
		openStoreWindow,
		parseChu,
		SV_HEIGHT,
		SV_WIDTH,
		STRING_FLAGS,
		viewAddAlias,
		WindowFlags,
		WindowManager,
		WindowPosition,
		ControlAction,
	} = await import("@grb/engine");
	const eng = await bootInventory("Baldur's Gate II Enhanced Edition");

	const manager = new WindowManager({ getScreenSize: () => ({ w: 1280, h: 756 }) });
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 0 });
	manager.setEventMgr(events);
	viewAddAlias(manager.gameWin, "GAMEWIN", 0, true);
	const factory = new CHUImporter({
		windowManager: manager,
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getButtonFont: () => null,
		getBackgroundSprite: eng.cache.peekMosSprite,
		getAnimationFactory: eng.cache.peekBamFactory,
		hasFeature: eng.gameData.services.hasFeature,
		getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
	});
	manager.setGUIFactory(factory);

	const chu = parseChu(eng.scheduler.getBytesSync("GUIW10", extToType("chu")), "GUIW10");
	const menu = createWindowFromChu(
		chu,
		chu.windows.findIndex((w) => w.windowId === 0),
		{
			windowManager: manager,
			getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
			getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
			getButtonFont: () => null,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			hasFeature: eng.gameData.services.hasFeature,
		},
	);
	menu.setPosition(WindowPosition.Left | WindowPosition.Vmid);
	menu.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewAddAlias(menu, "OPTWIN", 0, true);

	const fighter = eng.createPartyMember({ classId: 2, level: 5, name: "FIGHTER" });
	eng.game.joinParty(fighter);
	eng.game.selectPCSingle(fighter.InParty);
	eng.game.addGold(5000);

	const session = await eng.openStoreSession("TEMHELM");
	getScriptingView("GUISTORE", 5)?.close();
	getScriptingView("GUISTORE", 3)?.close();
	getScriptingView("WIN_TOP", 0)?.close();
	getScriptingView("WIN_STORE", 0)?.close();

	const svc = {
		gs: eng.guiScript,
		game: eng.game,
		gameData: eng.gameData,
		gameType: eng.gameType,
		isEE: true,
		session,
		storeRef: "TEMHELM",
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		setToken: (name, value) => eng.guiScript.setToken(name, value),
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) =>
			name === "OPTWIN" ? menu : name === "GAMEWIN" ? manager.gameWin : getScriptingView(name, 0),
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUISTORE", pos),
		getPC: () => eng.game.getSelectedPCSingle(),
		getBackpack: () => eng.slotLayout().backpack,
		gamePause: (mode = 0, flags = 0) => {
			if (mode === 3) return eng.isPaused() ? 1 : 0;
			eng.setPause(mode === 1, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
			return eng.isPaused() ? 1 : 0;
		},
		leaveStore: () => {},
		getSpell: (ref) => eng.gameData.getSpell?.(ref, true) ?? null,
		applySpell: (ref, target, caster, level) =>
			eng.scriptRuntime?.applySpell?.(ref, target, caster, level),
		playSound: (ref) => eng.scriptRuntime?.playSound?.(null, ref),
		getActorById: (id) => eng.game.getActorByGlobalID?.(id) ?? null,
	};

	const bar = openStoreWindow(svc);
	assert.equal(bar?.windowId, 3, "service bar");
	// Temple StoreButtons (GUIScript.cpp:7079–7086): Cure is the first action.
	const cure = getScriptingView("WIN_TOP", 0);
	assert.equal(cure?.windowId, 5, "cure pane opened as the store's first service");
	assert.equal(bar.frame.y, cure.frame.y + cure.frame.h, "bar snaps under the cure pane");
	assert.equal(bar.getControl(1)?.state, ButtonState.SELECTED, "cure radio selected");
	assert.equal(cure.getControl(0x10000001)?.text, String(eng.game.partyGold), "party gold label");
	assert.equal(
		cure.getControl(5)?.text,
		eng.getString(8786).toUpperCase(),
		"Heal label (strref 8786)",
	);

	// Pick a cure the living PC can receive (GUISTORE.py:764–775 shades non-living).
	const store = session.store;
	let row = -1;
	for (let i = 0; i < store.CuresCount; i++) {
		const c = store.getCure(i);
		const spell = eng.gameData.getSpell(c.CureResRef, true);
		if (spell?.extHeaders?.[0]?.Target !== 3) {
			row = i;
			break;
		}
	}
	assert.ok(row >= 0, "the temple offers a cure for a living PC");
	cure.getControl(8 + row).performAction(ControlAction.Click);
	assert.equal(
		cure.getControl(5)?.state === ButtonState.DISABLED,
		false,
		"Heal enabled for the selection",
	);
	assert.equal(cure.getControl(0x10000003)?.text, String(store.getCure(row).Price), "price label");

	const goldBefore = eng.game.partyGold;
	cure.getControl(5).performAction(ControlAction.Click);
	assert.equal(
		eng.game.partyGold,
		goldBefore - store.getCure(row).Price,
		"BuyHeal charges the cure",
	);
});

test("BG2:EE temple donate pane: numeric entry, gold clamp, reputation feedback", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
}, async () => {
	const {
		BitOp,
		ButtonState,
		CHUImporter,
		createWindowFromChu,
		extToType,
		getScriptingView,
		openStoreWindow,
		parseChu,
		SV_HEIGHT,
		SV_WIDTH,
		STRING_FLAGS,
		viewAddAlias,
		WindowFlags,
		WindowManager,
		WindowPosition,
		ControlAction,
	} = await import("@grb/engine");
	const eng = await bootInventory("Baldur's Gate II Enhanced Edition");

	const manager = new WindowManager({ getScreenSize: () => ({ w: 1280, h: 756 }) });
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 0 });
	manager.setEventMgr(events);
	viewAddAlias(manager.gameWin, "GAMEWIN", 0, true);
	const factory = new CHUImporter({
		windowManager: manager,
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getButtonFont: () => null,
		getBackgroundSprite: eng.cache.peekMosSprite,
		getAnimationFactory: eng.cache.peekBamFactory,
		hasFeature: eng.gameData.services.hasFeature,
		getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
	});
	manager.setGUIFactory(factory);

	const chu = parseChu(eng.scheduler.getBytesSync("GUIW10", extToType("chu")), "GUIW10");
	const menu = createWindowFromChu(
		chu,
		chu.windows.findIndex((w) => w.windowId === 0),
		{
			windowManager: manager,
			getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
			getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
			getButtonFont: () => null,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			hasFeature: eng.gameData.services.hasFeature,
		},
	);
	menu.setPosition(WindowPosition.Left | WindowPosition.Vmid);
	menu.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewAddAlias(menu, "OPTWIN", 0, true);

	const fighter = eng.createPartyMember({ classId: 2, level: 5, name: "FIGHTER" });
	eng.game.joinParty(fighter);
	eng.game.selectPCSingle(fighter.InParty);
	eng.game.addGold(300);

	const session = await eng.openStoreSession("TEMHELM");
	getScriptingView("GUISTORE", 9)?.close();
	getScriptingView("GUISTORE", 3)?.close();
	getScriptingView("WIN_TOP", 0)?.close();
	getScriptingView("WIN_STORE", 0)?.close();

	const svc = {
		gs: eng.guiScript,
		game: eng.game,
		gameData: eng.gameData,
		gameType: eng.gameType,
		isEE: true,
		session,
		storeRef: "TEMHELM",
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		setToken: (name, value) => eng.guiScript.setToken(name, value),
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) =>
			name === "OPTWIN" ? menu : name === "GAMEWIN" ? manager.gameWin : getScriptingView(name, 0),
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUISTORE", pos),
		getPC: () => eng.game.getSelectedPCSingle(),
		getBackpack: () => eng.slotLayout().backpack,
		gamePause: (mode = 0, flags = 0) => {
			if (mode === 3) return eng.isPaused() ? 1 : 0;
			eng.setPause(mode === 1, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
			return eng.isPaused() ? 1 : 0;
		},
		leaveStore: () => {},
		getSpell: (ref) => eng.gameData.getSpell?.(ref, true) ?? null,
		applySpell: (ref, target, caster, level) =>
			eng.scriptRuntime?.applySpell?.(ref, target, caster, level),
		playSound: (ref) => eng.scriptRuntime?.playSound?.(null, ref),
		getActorById: (id) => eng.game.getActorByGlobalID?.(id) ?? null,
		getRumour: (percent, ref) => eng.getRumour?.(percent, ref) ?? -1,
	};

	const bar = openStoreWindow(svc);
	// TEMHELM's flag-gated sequence: cure, donate, buy, identify (radio 2).
	bar.getControl(2).performAction(ControlAction.Click);
	const donateWin = getScriptingView("WIN_TOP", 0);
	assert.equal(donateWin?.windowId, 9, "donate window opened");
	assert.equal(
		bar.frame.y,
		donateWin.frame.y + donateWin.frame.h,
		"bar snaps below the donate window",
	);
	assert.equal(donateWin.getControl(5)?.queryText?.(), "0", "entry starts at 0");
	// SetDisabled (Button.cpp:315–335) marks the view flag; the state stays UNPRESSED.
	assert.equal(donateWin.getControl(3)?.isDisabled?.(), true, "Donate disabled with no amount");

	donateWin.getControl(6).performAction(ControlAction.Click); // STOPLUS
	assert.equal(donateWin.getControl(5)?.queryText?.(), "1", "plus raises the amount");
	assert.equal(donateWin.getControl(3)?.isDisabled?.(), false, "Donate enabled");

	const goldBefore = eng.game.partyGold;
	donateWin.getControl(3).performAction(ControlAction.Click);
	assert.equal(eng.game.partyGold, goldBefore - 1, "DonateGold charges the entry");
	assert.ok(
		donateWin.getControl(0)?.queryText?.().includes(eng.getString(10469)),
		"donor feedback text",
	);
});

test("BG2:EE tavern store opens the rumour pane first and GulpDrink intoxicates", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
}, async () => {
	const {
		BitOp,
		ButtonState,
		CHUImporter,
		createWindowFromChu,
		extToType,
		getScriptingView,
		IE,
		openStoreWindow,
		parseChu,
		SV_HEIGHT,
		SV_WIDTH,
		STRING_FLAGS,
		viewAddAlias,
		WindowFlags,
		WindowManager,
		WindowPosition,
		ControlAction,
	} = await import("@grb/engine");
	const eng = await bootInventory("Baldur's Gate II Enhanced Edition");

	const manager = new WindowManager({ getScreenSize: () => ({ w: 1280, h: 756 }) });
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 0 });
	manager.setEventMgr(events);
	viewAddAlias(manager.gameWin, "GAMEWIN", 0, true);
	const factory = new CHUImporter({
		windowManager: manager,
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getButtonFont: () => null,
		getBackgroundSprite: eng.cache.peekMosSprite,
		getAnimationFactory: eng.cache.peekBamFactory,
		hasFeature: eng.gameData.services.hasFeature,
		getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
	});
	manager.setGUIFactory(factory);

	const chu = parseChu(eng.scheduler.getBytesSync("GUIW10", extToType("chu")), "GUIW10");
	const menu = createWindowFromChu(
		chu,
		chu.windows.findIndex((w) => w.windowId === 0),
		{
			windowManager: manager,
			getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
			getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
			getButtonFont: () => null,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			hasFeature: eng.gameData.services.hasFeature,
		},
	);
	menu.setPosition(WindowPosition.Left | WindowPosition.Vmid);
	menu.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewAddAlias(menu, "OPTWIN", 0, true);

	const fighter = eng.createPartyMember({ classId: 2, level: 5, name: "FIGHTER" });
	eng.game.joinParty(fighter);
	eng.game.selectPCSingle(fighter.InParty);
	eng.game.addGold(1000);

	const session = await eng.openStoreSession("GORCH");
	getScriptingView("GUISTORE", 8)?.close();
	getScriptingView("GUISTORE", 3)?.close();
	getScriptingView("WIN_TOP", 0)?.close();
	getScriptingView("WIN_STORE", 0)?.close();

	const svc = {
		gs: eng.guiScript,
		game: eng.game,
		gameData: eng.gameData,
		gameType: eng.gameType,
		isEE: true,
		session,
		storeRef: "GORCH",
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		setToken: (name, value) => eng.guiScript.setToken(name, value),
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) =>
			name === "OPTWIN" ? menu : name === "GAMEWIN" ? manager.gameWin : getScriptingView(name, 0),
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUISTORE", pos),
		getPC: () => eng.game.getSelectedPCSingle(),
		getBackpack: () => eng.slotLayout().backpack,
		gamePause: (mode = 0, flags = 0) => {
			if (mode === 3) return eng.isPaused() ? 1 : 0;
			eng.setPause(mode === 1, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
			return eng.isPaused() ? 1 : 0;
		},
		leaveStore: () => {},
		getSpell: (ref) => eng.gameData.getSpell?.(ref, true) ?? null,
		applySpell: (ref, target, caster, level) =>
			eng.scriptRuntime?.applySpell?.(ref, target, caster, level),
		playSound: (ref) => eng.scriptRuntime?.playSound?.(null, ref),
		getActorById: (id) => eng.game.getActorByGlobalID?.(id) ?? null,
		getRumour: (percent, ref) => eng.getRumour?.(percent, ref) ?? -1,
	};

	const bar = openStoreWindow(svc);
	assert.equal(bar?.windowId, 3, "service bar");
	// Tavern StoreButtons (GUIScript.cpp:7072–7078): Drink is the mandatory first action.
	const rumour = getScriptingView("WIN_TOP", 0);
	assert.equal(rumour?.windowId, 8, "rumour pane opened as the tavern's first service");
	assert.equal(bar.frame.y, rumour.frame.y + rumour.frame.h, "bar snaps under the rumour pane");
	assert.equal(rumour.getControl(11)?.queryText?.(), eng.getString(14144), "rumours label");
	assert.equal(rumour.getControl(12)?.state, ButtonState.LOCKED, "tavern quality image locked");
	assert.equal(bar.getControl(1)?.state, ButtonState.SELECTED, "drinks radio selected");

	const drink = session.store.getDrink(0);
	assert.ok(drink, "the tavern sells drinks");
	// ITEMNAMECOST (10162) renders "<name>—<price> GP" from the row's tokens;
	// update() runs row-by-row, so tokens resolve against this row at draw time.
	assert.ok(
		rumour.getControl(0)?.text.includes(eng.getString(drink.DrinkName).toUpperCase()),
		"row label carries the drink name",
	);
	assert.ok(
		rumour.getControl(0)?.text.includes(String(drink.Price)),
		"row label carries the price",
	);

	const goldBefore = eng.game.partyGold;
	const intoxBefore = fighter.getStat(IE.IE_INTOXICATION);
	rumour.getControl(0).performAction(ControlAction.Click);
	assert.equal(eng.game.partyGold, goldBefore - drink.Price, "GulpDrink charges the drink");
	// GulpDrink raises intoxication by the drink's Strength (GUISTORE.py:1922–1924);
	// SetPlayerStat clamps to the stats-table max, so only the increase is pinned.
	assert.ok(fighter.getStat(IE.IE_INTOXICATION) > intoxBefore, "intoxication rises");
});

test("BG2:EE inn store opens the rent pane first and RentConfirm rests the party", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
}, async () => {
	const {
		BitOp,
		ButtonState,
		CHUImporter,
		createWindowFromChu,
		extToType,
		getScriptingView,
		openStoreWindow,
		parseChu,
		SV_HEIGHT,
		SV_WIDTH,
		STRING_FLAGS,
		viewAddAlias,
		WindowFlags,
		WindowManager,
		WindowPosition,
		ControlAction,
	} = await import("@grb/engine");
	const eng = await bootInventory("Baldur's Gate II Enhanced Edition");

	const manager = new WindowManager({ getScreenSize: () => ({ w: 1280, h: 756 }) });
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 0 });
	manager.setEventMgr(events);
	viewAddAlias(manager.gameWin, "GAMEWIN", 0, true);
	const factory = new CHUImporter({
		windowManager: manager,
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getButtonFont: () => null,
		getBackgroundSprite: eng.cache.peekMosSprite,
		getAnimationFactory: eng.cache.peekBamFactory,
		hasFeature: eng.gameData.services.hasFeature,
		getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
	});
	manager.setGUIFactory(factory);

	const chu = parseChu(eng.scheduler.getBytesSync("GUIW10", extToType("chu")), "GUIW10");
	const menu = createWindowFromChu(
		chu,
		chu.windows.findIndex((w) => w.windowId === 0),
		{
			windowManager: manager,
			getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
			getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
			getButtonFont: () => null,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			hasFeature: eng.gameData.services.hasFeature,
		},
	);
	menu.setPosition(WindowPosition.Left | WindowPosition.Vmid);
	menu.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewAddAlias(menu, "OPTWIN", 0, true);

	const fighter = eng.createPartyMember({ classId: 2, level: 5, name: "FIGHTER" });
	eng.game.joinParty(fighter);
	eng.game.selectPCSingle(fighter.InParty);
	eng.game.addGold(50);

	const session = await eng.openStoreSession("BERNARD");
	getScriptingView("GUISTORE", 7)?.close();
	getScriptingView("GUISTORE", 11)?.close();
	getScriptingView("GUISTORE", 3)?.close();
	getScriptingView("WIN_TOP", 0)?.close();
	getScriptingView("WIN_STORE", 0)?.close();

	let restCalls = 0;
	const svc = {
		gs: eng.guiScript,
		game: eng.game,
		gameData: eng.gameData,
		gameType: eng.gameType,
		isEE: true,
		session,
		storeRef: "BERNARD",
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		setToken: (name, value) => eng.guiScript.setToken(name, value),
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) =>
			name === "OPTWIN" ? menu : name === "GAMEWIN" ? manager.gameWin : getScriptingView(name, 0),
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUISTORE", pos),
		getPC: () => eng.game.getSelectedPCSingle(),
		getBackpack: () => eng.slotLayout().backpack,
		gamePause: (mode = 0, flags = 0) => {
			if (mode === 3) return eng.isPaused() ? 1 : 0;
			eng.setPause(mode === 1, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
			return eng.isPaused() ? 1 : 0;
		},
		leaveStore: () => {},
		getSpell: (ref) => eng.gameData.getSpell?.(ref, true) ?? null,
		applySpell: (ref, target, caster, level) =>
			eng.scriptRuntime?.applySpell?.(ref, target, caster, level),
		playSound: (ref) => eng.scriptRuntime?.playSound?.(null, ref),
		getActorById: (id) => eng.game.getActorByGlobalID?.(id) ?? null,
		getRumour: (percent, ref) => eng.getRumour?.(percent, ref) ?? -1,
		// The inn pin stubs RestParty (GUIScript.cpp:11597–11635) so no area check
		// or day advance runs; the RentConfirm law around it stays engine-owned.
		restParty: () => {
			restCalls++;
			return { Error: false, ErrorMsg: -1, Cutscene: false };
		},
	};

	const bar = openStoreWindow(svc);
	assert.equal(bar?.windowId, 3, "service bar");
	// Inn StoreButtons (GUIScript.cpp:7075–7082): RoomRent is the mandatory first action.
	const rent = getScriptingView("WIN_TOP", 0);
	assert.equal(rent?.windowId, 7, "rent pane opened as the inn's first service");
	assert.equal(bar.frame.y, rent.frame.y + rent.frame.h, "bar snaps under the rent pane");
	assert.equal(rent.getControl(11)?.text, eng.getString(14293).toUpperCase(), "Rent button label");
	assert.equal(rent.getControl(4)?.text, eng.getString(14294).toUpperCase(), "first room name");
	assert.equal(rent.getControl(0x1000000d)?.text, "1", "price label for room 0");
	assert.equal(
		rent.getControl(11)?.state,
		ButtonState.ENABLED,
		"Rent enabled with a room selected",
	);

	assert.equal(rent.getControl(2).state, ButtonState.DISABLED, "unavailable room icon");
	assert.equal(rent.getControl(6).state, ButtonState.DISABLED, "unavailable room radio");
	assert.equal(rent.getControl(6).performAction(ControlAction.Click), false);
	assert.equal(rent.getControl(0x1000000d).text, "1", "unavailable room leaves price unchanged");

	rent.getControl(5).performAction(ControlAction.Click); // radio room 1
	assert.equal(rent.getControl(0x1000000d)?.text, "6", "price follows RentIndex");

	rent.getControl(11).performAction(ControlAction.Click); // RentRoom
	const confirm = manager.windows.find((w) => w.windowId === 11 && !w.closed);
	assert.ok(confirm, "rent confirm modal opened");
	assert.equal(confirm.getControl(0)?.text, eng.getString(17199).toUpperCase(), "Rest label");
	assert.equal(confirm.getControl(1)?.text, eng.getString(13727).toUpperCase(), "Cancel label");
	assert.equal(confirm.getControl(3)?.text, eng.getString(15358), "confirmrest text");

	const goldBefore = eng.game.partyGold;
	confirm.getControl(0).performAction(ControlAction.Click); // RentConfirm
	// Async press path: RentConfirm awaits restParty then rewrites the pane.
	await new Promise((resolve) => setTimeout(resolve, 30));
	assert.equal(restCalls, 1, "RestParty ran once");
	assert.equal(eng.game.partyGold, goldBefore - 6, "the room price was charged");
	assert.equal(rent.getControl(12)?.text, eng.getString(16476), "restedfor feedback");
	assert.equal(rent.getControl(11)?.state, ButtonState.DISABLED, "Rent disabled after resting");
	assert.equal(
		manager.windows.find((w) => w.windowId === 11 && !w.closed),
		undefined,
		"confirm window closed",
	);
});
