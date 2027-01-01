// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Palette } from "@gemrb-js/formats/core/Palette.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { parsePlt } from "@gemrb-js/formats/plugins/PLTImporter/PLTImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { createItemCore } from "../src/core/GameScript/GSUtils.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction, ControlDragOp } from "../src/core/GUI/Control.js";
import { EventMgr, EventType, GEM_KEY, GEM_MB, GEM_MOD } from "../src/core/GUI/EventMgr.js";
import { Window } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { getDraggedItem, updateTimers } from "../src/core/Interface.js";
import { ASI, CREItem, IE_INV_ITEM, Inventory, SLOT } from "../src/core/Inventory.js";
import { CREKnownSpell, IE_SPELL_TYPE_WIZARD } from "../src/core/Spellbook.js";
import { STOItem, Store, StoreActionFlags, StoreType } from "../src/core/Store.js";
import { StoreSession } from "../src/core/StoreSession.js";
import { bindStoreShoppingWindow, bindStoreStealWindow } from "../src/GUIScripts/GUISTORE.js";
import { inventoryClosed, onDragItem } from "../src/GUIScripts/InventoryCommon.js";
import { DS } from "../src/includes/defsounds.js";
import { createWindowFromChu, parseChu } from "../src/plugins/CHUImporter/CHUImporter.js";
import {
	dragItem,
	dropDraggedItem,
	getContainerItem,
	getSlotItem,
	getSlotType,
	isDraggingItem,
} from "../src/plugins/GUIScript/GUIScript.js";

test("A control drag starts over the pressed control and hands the release to the destination", () => {
	const order = [];
	const win = new Window(new Region(0, 0, 100, 40), { services: {} });
	const source = new Button(new Region(0, 0, 30, 30));
	const dest = new Button(new Region(50, 0, 30, 30));
	win.addSubview(source);
	win.addSubview(dest);
	source.setAction(ControlAction.DragDropCreate, () => {
		// Control.cpp:238–250 — "we have to use a timer so that the dragop is set
		// before the callback is called": the window already holds the operation.
		assert.ok(win.drag instanceof ControlDragOp, "the drag operation is installed first");
		assert.equal(win.drag.dragView, source);
		order.push("create");
	});
	source.setAction(ControlAction.DragDropSource, () => order.push("source"));
	dest.setAction(ControlAction.DragDropDest, () => order.push("dest"));
	// Press inside the source control, then pass the 10 px drag radius without
	// leaving it: a drag starts only while the tracked view is also hovered
	// (Window.cpp:376–379), and the hover target follows the pointer.
	win.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(15, 15), GEM_MB.ACTION, true));
	assert.equal(win.drag, null, "a press alone drags nothing");
	win.dispatchEvent({
		type: EventType.MouseMove,
		pos: new Point(20, 15),
		buttonStates: GEM_MB.ACTION,
	});
	assert.equal(win.drag, null, "still inside the mouse-drag radius (EventMgr.h:250–251)");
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
	// (Control.cpp:253–263) and the release becomes a drop: Window.cpp:409–421 runs
	// the source and destination actions, tells the source its drag is over, and
	// the mouse-up itself reaches nobody.
	assert.ok(
		win.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(55, 15), GEM_MB.ACTION, false)),
	);
	assert.deepEqual(order, ["create", "source", "dest"]);
	assert.equal(win.drag, null, "drag = NULL after the dispatch (Window.cpp:420)");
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
			// ChangeStoreItem's one transfer home is AddStoreItem (Inventory.cpp:690–713), so a
			// bag take goes through it too — this stub answers like the real loop does.
			addStoreItem(item, action) {
				return Inventory.prototype.addStoreItem.call(this, item, action);
			},
			svc: () => ({ hasFeature: () => false }),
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
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = gameFolder(`${install}/`);
	const logger = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger,
	});
	// This harness drives the HUD and event flags directly instead of running the pre-game
	// start flow, so it drops the script Interface::Init armed (Interface.cpp:408) like the
	// host's dev entries: a pending CHANGESCRIPT would make the first updateGameLoop clear
	// the EF_OPENSTORE this suite queues.
	eng.clearNextScript();
	return eng;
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
	inventoryClosed({ gs, GameGetSelectedPCSingle: () => pc });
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
	inventoryClosed({ gs, GameGetSelectedPCSingle: () => pc });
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
	onDragItem({ gs, GameGetSelectedPCSingle: () => pc, refresh() {} }, { value: bag });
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

function bindShopping(eng, session, windowId = 2, services = {}, loads = null) {
	const bytes = eng.scheduler.getBytesSync("GUISTORE", extToType("chu"));
	const chu = parseChu(bytes, "GUISTORE");
	const manager = new WindowManager();
	const loadWindow = (id) => {
		loads?.push([id, "GUISTORE"]);
		return createWindowFromChu(
			chu,
			chu.windows.findIndex((win) => win.windowId === id),
			{
				windowManager: manager,
				getString: eng.getString,
				getFont: eng.cache.peekBamFont,
				getAnimationFactory: eng.cache.peekBamFactory,
			},
		);
	};
	const window = loadWindow(windowId);
	const footer = loadWindow(3);
	const bind = windowId === 6 ? bindStoreStealWindow : bindStoreShoppingWindow;
	const shop = bind(window, footer, {
		session,
		gs: eng.guiScript,
		// GemRB.GetSlots answers slot-table ROWS; GUISTORE translates them with the game's
		// slot table (Interface.cpp:2818–2824), so the harness bag needs the real game
		game: eng.game,
		gameType: eng.gameType, // GameCheck reads GemRB.GameType, as the host svc carries it
		isEE: eng.isEE,
		GameGetSelectedPCSingle: () => eng.game.getSelectedPCSingle(),
		// the real binding: slot-table rows in, rows out (GUIScript.cpp:9012–9069)
		GetSlots: (pc, slotType, flag) => eng.guiScriptSvc().GetSlots(pc, slotType, flag),
		// GemRB.SetToken (GUIScript.cpp:3910–3923) — the store rows publish ITEMNAME/ITEMCOST
		SetToken: (name, value) => eng.getTokenDictionary().set(name, String(value)),
		getFont: eng.cache.peekBamFont,
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		loadWindow,
		...services,
	});
	return { window, footer, manager, shop, loadWindow };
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

		// RedrawStoreShoppingWindow (GUISTORE.py:1245–1248): buying needs a free backpack slot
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
		// GUISTORE.py:71–104 — a footer tab is the module's own dispatch now, so the pin is
		// the pane it loads: steal opens GUISTORE:6, buy opens GUISTORE:2.
		const loaded = [];
		const buying = bindShopping(eng, session, 2, {}, loaded);
		const service = session.store.Flags & StoreActionFlags.ID ? 3 : 2;
		buying.footer.getControl(service).performAction(ControlAction.Click);
		assert.deepEqual(loaded.at(-1), [6, "GUISTORE"], "the steal tab runs the dispatch");
		const { window, footer, shop, manager } = bindShopping(eng, session, 6, {}, loaded);
		assert.equal(footer.getControl(service).state, ButtonState.SELECTED);
		const item = window.getControl(4);
		const steal = window.getControl(1);
		// InitStoreStealWindow's SetupBorders (GUISTORE.py:267–280) armed all three overlays
		assert.ok(item.borders.slice(0, 3).every((border) => border?.filled));
		assert.equal(steal.state, ButtonState.DISABLED);

		eng.game.selectPCSingle(fighter.InParty);
		fighter.setBase(IE.IE_PICKPOCKET, 0);
		shop.selectPC();
		assert.equal(item.state, ButtonState.DISABLED);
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

		// The buy tab runs the same module dispatch the steal case pinned above; it is not
		// clicked again here because the harness's service bar rebinds this footer's
		// controls for the pane's own actions.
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
	assert.ok(eng.scriptRuntime.setCurrentStore("RIBALD3", pc.getGlobalID()), "RIBALD3 is installed");
	eng.scriptRuntime.setEventFlag(256); // EF_OPENSTORE (Interface.cpp)
	// HandleEvents dispatches CONTROL before OPENSTORE (Interface.cpp:746–776).
	eng.updateGameLoop();
	eng.updateGameLoop();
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
	quantity.setText("2");
	quantity.performAction(ControlAction.CustomAction);
	assert.equal(manager.modalWindow()?.windowId, 16, "the text action keeps the amount window open");
	amount.getControl(2).performAction(ControlAction.Click); // Done (GUISTORE.py:1362–1365)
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
	// the right column follows GemRB.GetSlots' slot-table ROW order (GUISTORE.py:451), mapped to
	// the ids Inventory.getSlotItem takes (:8851), not the id-ordered slot layout
	const rows = eng.guiScriptSvc().GetSlots(first, 32768);
	const slots = rows.map((row) => eng.game.slotTable.querySlot(row));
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
		setInventoryRefreshHandler,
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

	const manager = new WindowManager({
		getScreenSize: () => ({ w: 1280, h: 756 }),
		getDraggedItem: () => getDraggedItem(eng.gameData),
	});
	let now = 0;
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => now });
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
	const swordSlot = eng.slotLayout().backpack.at(-1);
	fighter.inventory.addSlotItemRes("SW1H02", swordSlot, 1, 0, 0);
	const sword = fighter.inventory.getSlotItem(swordSlot);
	assert.equal(sword?.ItemResRef, "SW1H02");
	sword.Flags &= ~IE_INV_ITEM.IDENTIFIED;
	const swordResource = eng.gameData.getItem(sword.ItemResRef, true);
	await eng.cache.prefetchArea("AR0601");
	const area = eng.game.getMap("AR0601", true);
	area.addActor(fighter, true);
	fighter.setPos(new Point(1500, 800), true);
	for (let quantity = 1; quantity <= 10; quantity++) {
		const arrows = new CREItem();
		assert.ok(createItemCore(arrows, "AROW01", quantity, 0, 0, 0, fighter.inventory.svc()));
		area.addItemToLocation(fighter.Pos, arrows);
	}
	assert.equal(eng.game.selectPCSingle(fighter.InParty), true);

	const gamePause = (mode = 0, flags = 0) => {
		if (mode === 3) return eng.isPaused() ? 1 : 0;
		const on = mode === 2 ? !eng.isPaused() : mode === 1;
		eng.setPause(on, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
		return eng.isPaused() ? 1 : 0;
	};
	let inCombat = false;
	const svc = {
		gs: eng.guiScript,
		game: eng.game,
		gameData: eng.gameData,
		GetCombatDetails: (pc, hand) => eng.combatDetails(pc, hand),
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
		GameGetSelectedPCSingle: () => eng.game.getSelectedPCSingle(),
		// bg2/GUIINV.py:100,115,195 — the real bindings; the port's invented `vars` bag is
		// gone (r2087/FA-48) and GUIINV must not read it back.
		SetVar: (name, value) => eng.dictionary.set(name, value),
		GetVar: (name) => eng.dictionary.get(name) ?? null,
		// InventoryCommon.py:92 — the armour-switch refusal asks this exact trigger through
		// GemRB.EvaluateString; the invented `svc.inCombat` never existed (r2095/FA-60).
		evaluateString: (text) => {
			assert.equal(text, "ActuallyInCombat()");
			return inCombat;
		},
		updatePortraitWindow: () => false,
		closeContainerWindow: () => false,
		playSound: () => false,
	};
	// The drop handlers' repaint is the module-level host seam (FA-46), the same one
	// apps/game registers; the facade carries no `refresh` member any more.
	setInventoryRefreshHandler(() => {
		const win = getScriptingView("WIN_INV", 0);
		if (win) updateInventoryWindow(win, svc);
	});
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
	assert.ok(page.getControl(50).pictureList.length >= 2, "stock doll renders both BAM halves");
	const feedback = page.getControl(64);
	assert.ok(
		feedback && getScriptingView("MsgSys", 1) === feedback,
		"Inventory owns its feedback area",
	);
	const armorClass = page.getControl(0x10000038);
	const equippedAC = String(fighter.getStat(IE.IE_ARMORCLASS));
	assert.equal(armorClass.text, equippedAC);
	assert.ok(armorClass.tooltipText().startsWith(`${eng.getString(17183)}: ${equippedAC}\n`));
	assert.ok(armorClass.hitTest(new Point(5, 5)), "the label takes the pointer for its hint");
	assert.ok(page.getControl(0x10000032)?.text.length > 0, "name label filled");

	const clickControl = (
		control,
		y = Math.floor(control.frame.h / 2),
		mod = 0,
		mouse = GEM_MB.ACTION,
	) => {
		const position = control.convertPointToScreen(new Point(Math.floor(control.frame.w / 2), y));
		now += events.DCDelay + 1;
		events.dispatchEvent(EventMgr.createMouseMotionEvent(position, mod));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(position, mouse, true, mod));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(position, mouse, false, mod));
	};
	const pressKey = (key) => {
		events.dispatchEvent(EventMgr.createKeyEvent(key, true));
		events.dispatchEvent(EventMgr.createKeyEvent(key, false));
	};
	const swordButton = page.getControl(
		getSlotType(eng.guiScript, eng.game.slotTable.findSlot(swordSlot), fighter).ID,
	);
	const openSwordInfo = () => {
		clickControl(swordButton, undefined, 0, GEM_MB.MENU);
		const info = manager.modalWindow();
		assert.equal(info?.windowId, 5);
		return info;
	};
	const swordInfo = openSwordInfo();
	assert.equal(
		swordInfo.getControl(0x10000000).text,
		eng.getString(swordResource.getItemName(false)),
	);
	assert.equal(swordInfo.getControl(0x1000000b).text, eng.getString(17108));
	assert.ok(
		swordInfo.getControl(7).pictureList.length > 0,
		`the item description art appears (${swordResource.DescriptionIcon})`,
	);
	clickControl(swordInfo.getControl(8));
	let identify = manager.modalWindow();
	assert.equal(identify?.windowId, 9);
	assert.equal(identify.getControl(0).state, ButtonState.DISABLED);
	assert.equal(identify.getControl(1).state, ButtonState.DISABLED);
	pressKey(GEM_KEY.ESCAPE);
	assert.equal(manager.modalWindow(), swordInfo, "Cancel returns to the item description");
	assert.equal(sword.Flags & IE_INV_ITEM.IDENTIFIED, 0, "Cancel leaves the item unidentified");

	const identifySpell = new CREKnownSpell("SPWI110", 0, IE_SPELL_TYPE_WIZARD);
	fighter.spellbook.setMemorizableSpellsCount(1, IE_SPELL_TYPE_WIZARD, 0);
	assert.equal(fighter.spellbook.addKnownSpell(identifySpell), true);
	assert.equal(fighter.spellbook.memorizeSpell(identifySpell, true), true);
	clickControl(swordInfo.getControl(8));
	identify = manager.modalWindow();
	assert.equal(identify.getControl(0).state, ButtonState.UNPRESSED);
	clickControl(identify.getControl(0));
	assert.equal(fighter.spellbook.haveSpell("SPWI110"), false, "Identify consumes the spell");
	assert.ok(sword.Flags & IE_INV_ITEM.IDENTIFIED);
	assert.equal(manager.modalWindow(), swordInfo, "Identify returns to the refreshed description");
	assert.equal(
		swordInfo.getControl(0x10000000).text,
		eng.getString(swordResource.getItemName(true)),
	);
	// DESCTEXT-1: a requirement stands on the line of its heading, and nothing else of the text changes
	const words = (text) => text.split(/\s+/).join(" ");
	assert.match(swordInfo.getControl(5).queryText(), /^Requires: 11 Strength$/m);
	assert.equal(
		words(swordInfo.getControl(5).queryText()),
		words(eng.getString(swordResource.getItemDesc(true))),
	);
	assert.equal(swordInfo.getControl(0x1000000b).text, "");
	assert.equal(swordInfo.getControl(8).supportsAction(ControlAction.Click), false);
	pressKey(GEM_KEY.RETURN);
	assert.equal(manager.modalWindow()?.windowId, undefined, "Enter closes the item description");

	const scroll = page.getControl(66);
	const firstGroundSlot = page.getControl(68);
	clickControl(scroll, scroll.frame.h - 1);
	assert.equal(eng.dictionary.get("TopIndex"), 1, "the first down click advances by one item");
	assert.equal(scroll.value, 1, "the thumb and displayed index agree");
	assert.equal(firstGroundSlot.value, 1, "the first displayed slot now addresses the second item");
	clickControl(firstGroundSlot, undefined, GEM_MOD.SHIFT);
	const split = manager.modalWindow();
	assert.equal(split?.windowId, 4, "Shift-click opens the authored ground-stack split window");
	assert.equal(split.getControl(6).queryText(), "1", "the dialog uses the visible two-arrow stack");
	events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true));
	events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, false));
	assert.equal(manager.modalWindow()?.windowId, undefined);
	clickControl(firstGroundSlot);
	assert.equal(
		getSlotItem(eng.guiScript, null, 0)?.Usages0,
		2,
		"picks the visible two-arrow stack",
	);
	assert.equal(
		getContainerItem(eng.guiScript, fighter, 0).Usages0,
		1,
		"the hidden stack stays put",
	);
	clickControl(firstGroundSlot);
	assert.equal(isDraggingItem(eng.guiScript), false, "clicking the pile returns the stack");
	assert.equal(page.getControl(75).supportsAction(ControlAction.DoubleClick), true);

	for (let i = 0; i < 5; i++) clickControl(scroll, scroll.frame.h - 1);
	assert.equal(eng.dictionary.get("TopIndex"), 6, "scrolling stops with the last four items");
	const emptyGroundSlot = page.getControl(75);
	assert.equal(emptyGroundSlot.supportsAction(ControlAction.DoubleClick), false);
	assert.equal(emptyGroundSlot.supportsAction(ControlAction.DragDropDest), true);
	clickControl(firstGroundSlot);
	assert.equal(getSlotItem(eng.guiScript, null, 0)?.Usages0, 8);
	assert.equal(scroll.value, 5, "a smaller pile clamps the thumb");
	assert.equal(eng.dictionary.get("TopIndex"), 5, "a smaller pile also clamps the visible offset");
	assert.equal(firstGroundSlot.value, 5);
	clickControl(emptyGroundSlot);
	assert.equal(isDraggingItem(eng.guiScript), false, "an empty slot remains a drop target");
	assert.equal(getContainerItem(eng.guiScript, fighter, 9)?.Usages0, 8);
	assert.equal(eng.dictionary.get("TopIndex"), 5, "returning the stack preserves the offset");

	clickControl(firstGroundSlot, undefined, GEM_MOD.SHIFT);
	assert.equal(manager.modalWindow()?.getControl(6).queryText(), "3");
	events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
	events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, false));
	assert.equal(manager.modalWindow()?.windowId, undefined);
	assert.equal(getSlotItem(eng.guiScript, null, 0)?.Usages0, 3, "Enter splits the scrolled stack");
	assert.equal(getContainerItem(eng.guiScript, fighter, 5).Usages0, 4);
	clickControl(emptyGroundSlot);
	assert.equal(isDraggingItem(eng.guiScript), false, "the split stack can be put on the ground");

	const armor = eng.game.slotTable.findSlot(eng.slotLayout().armor);
	const armorButton = page.getControl(getSlotType(eng.guiScript, armor, fighter).ID);
	inCombat = true;
	clickControl(armorButton);
	assert.equal(isDraggingItem(eng.guiScript), false, "combat blocks the armor pickup");
	assert.ok(feedback.queryText().includes(eng.getString(62024)), "refusal appears in Inventory");
	assert.equal(armorClass.text, equippedAC, "the blocked action keeps the equipped AC");
	inCombat = false;
	clickControl(armorButton);
	assert.equal(isDraggingItem(eng.guiScript), true, "the same slot responds outside combat");
	assert.equal(feedback.queryText(), "", "successful pickup clears stale feedback");
	assert.equal(armorClass.text, String(fighter.getStat(IE.IE_ARMORCLASS)));
	assert.notEqual(armorClass.text, equippedAC, "taking armor off refreshes the AC readout");

	toggleInventoryWindow(svc, null);
	assert.equal(getScriptingView("WIN_TOP", 0), null);
	assert.ok(!getScriptingView("MsgSys", 1), "closing Inventory releases its feedback area");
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
	} = await import("@gemrb-js/engine");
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
	const potionCase = eng.gameData.getStore("BAG06");
	assert.ok(potionCase, "stock potion case mounted");
	const potion = new CREItem();
	assert.ok(createItemCore(potion, "POTN08", 1, 0, 0, 0, fighter.inventory.svc()));
	potion.Flags &= ~IE_INV_ITEM.IDENTIFIED;
	const caseStock = new STOItem(potion);
	caseStock.AmountInStock = 3;
	potionCase.items.unshift(caseStock);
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
		SetToken: (name, value) => eng.guiScript.setToken(name, value),
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) =>
			name === "OPTWIN" ? menu : name === "GAMEWIN" ? manager.gameWin : getScriptingView(name, 0),
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUISTORE", pos),
		GameGetSelectedPCSingle: () => eng.game.getSelectedPCSingle(),
		// the real binding: slot-table rows in, rows out (GUIScript.cpp:9012–9069)
		GetSlots: (pc, slotType, flag) => eng.guiScriptSvc().GetSlots(pc, slotType, flag),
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

	const click = (control, y = Math.floor(control.frame.h / 2), mouse = GEM_MB.ACTION) => {
		const point = control.convertPointToScreen(new Point(Math.floor(control.frame.w / 2), y));
		events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, mouse, true));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, mouse, false));
	};
	const stockBar = shop.getControl(11);
	click(stockBar, stockBar.frame.h - 1);
	assert.equal(eng.guiScript.getVar("LeftTopIndex"), 1);
	const visibleStock = session.store.items[1];
	const stockButton = shop.getControl(5);
	const item = eng.gameData.getItem(visibleStock.ItemResRef);
	assert.equal(
		stockButton.tooltip,
		eng.getString(item.getItemName(Boolean(visibleStock.Flags & 1))),
	);
	click(stockButton);
	const buyingPrice = String(session.purchasePrice(visibleStock, fighter));
	assert.equal(shop.getControl(0x1000002b).text, buyingPrice);
	click(stockBar, 0);
	assert.equal(eng.guiScript.getVar("LeftTopIndex"), 0);
	assert.equal(shop.getControl(0x1000002b).text, buyingPrice, "the selected stock keeps its price");
	click(stockBar, stockBar.frame.h - 1);
	assert.equal(stockButton.state, ButtonState.SELECTED);

	assert.equal(shop.getControl(13 + bagRow).performAction(ControlAction.DoubleClick), true);
	assert.equal(getScriptingView("WIN_TOP", 0), shop, "the existing shop owns the bag");
	assert.equal(shop.getControl(50).state, ButtonState.UNPRESSED);
	assert.equal(
		shop.getControl(0x1000002b).text,
		"0",
		"opening the case clears the previous buy selection",
	);
	const sellStock = shop.getControl(13);
	assert.equal(sellStock.performAction(ControlAction.DoubleClick), true);
	const amount = manager.modalWindow();
	assert.equal(amount?.windowId, 16);
	click(amount.getControl(3));
	assert.equal(amount.getControl(6).queryText(), "2");
	events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
	events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, false));
	assert.equal(manager.modalWindow()?.windowId, undefined);
	assert.equal(shop.getControl(0x1000002c).text, "1", "an unidentified bag row quotes one gold");
	const gold = eng.game.partyGold;
	click(shop.getControl(3));
	assert.equal(eng.game.partyGold, gold + 1, "the shop pays the displayed quote");
	assert.equal(caseStock.AmountInStock, 1, "the selected quantity left the case");
	assert.equal(shop.getControl(50).performAction(ControlAction.Click), true);
	assert.equal(getScriptingView("WIN_TOP", 0), shop, "closing the case keeps the shop open");
	assert.equal(shop.getControl(50).state, ButtonState.LOCKED);

	// Roger's footer radios: 2=identify (GUISTORE:4), 3=steal (GUISTORE:6).
	const identifySlots = backpack.slice(3, 11);
	for (const [i, slot] of identifySlots.entries()) {
		fighter.inventory.addSlotItemRes(i === 0 ? "SW1H02" : "POTN08", slot, 1, 0, 0);
		const entry = fighter.inventory.getSlotItem(slot);
		assert.ok(entry);
		entry.Flags &= ~IE_INV_ITEM.IDENTIFIED;
	}
	const occupiedSlots = backpack.filter((slot) => fighter.inventory.getSlotItem(slot));
	const targetIndex = occupiedSlots.indexOf(identifySlots[0]) + 1;
	const target = fighter.inventory.getSlotItem(occupiedSlots[targetIndex]);
	assert.equal(target.ItemResRef, "POTN08");
	const targetITM = eng.gameData.getItem(target.ItemResRef);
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
	const identifyBar = ident.getControl(7);
	// At the last page all six rows address unidentified stock.
	identifyBar.setValue(identifyBar.max);
	for (let i = 0; i < 6; i++) {
		const button = ident.getControl(8 + i);
		const slot = occupiedSlots[identifyBar.max + i];
		const item = fighter.inventory.getSlotItem(slot);
		const flags = item.Flags;
		click(button);
		assert.equal(item.Flags, flags ^ IE_INV_ITEM.SELECTED);
		assert.equal(ident.getControl(0x10000003).queryText(), String(session.store.IDPrice));
		click(button);
		assert.equal(item.Flags, flags);
		assert.equal(ident.getControl(0x10000003).queryText(), "0");
	}
	identifyBar.setValue(0);
	assert.equal(identifyBar.max, occupiedSlots.length - 6, "scrolls only through occupied slots");
	for (let i = 0; i < targetIndex; i++) click(identifyBar, identifyBar.frame.h - 1);
	assert.equal(eng.guiScript.getVar("TopIndex"), targetIndex);
	const identifyRow = ident.getControl(8);
	click(identifyRow, undefined, GEM_MB.MENU);
	const itemInfo = manager.modalWindow();
	assert.equal(itemInfo?.windowId, 12, "right-click opens the item on the scrolled row");
	assert.equal(itemInfo.getControl(0x10000000).text, eng.getString(targetITM.getItemName(false)));
	assert.equal(itemInfo.getControl(5).queryText(), eng.getString(targetITM.getItemDesc(false)));
	click(itemInfo.getControl(4));

	click(identifyRow);
	assert.equal(ident.getControl(0x10000003).text, String(session.store.IDPrice));
	click(ident.getControl(5), undefined, GEM_MB.MENU);
	const selectedInfo = manager.modalWindow();
	assert.equal(
		selectedInfo?.getControl(0x10000000).text,
		eng.getString(targetITM.getItemName(false)),
	);
	click(selectedInfo.getControl(4));
	eng.game.addGold(-eng.game.partyGold);
	click(ident.getControl(5));
	const tooCostly = manager.modalWindow();
	assert.equal(tooCostly?.windowId, 10);
	assert.equal(target.Flags & IE_INV_ITEM.IDENTIFIED, 0);
	assert.equal(ident.getControl(0x10000003).text, String(session.store.IDPrice));
	click(tooCostly.getControl(0));
	eng.game.addGold(session.store.IDPrice);
	click(ident.getControl(5));
	assert.equal(eng.game.partyGold, 0, "Identify charges the quoted price");
	assert.ok(target.Flags & IE_INV_ITEM.IDENTIFIED);
	assert.equal(fighter.inventory.getSlotItem(identifySlots[0]).Flags & IE_INV_ITEM.IDENTIFIED, 0);
	assert.ok(
		ident
			.getControl(23)
			.queryText()
			.includes(eng.getString(targetITM.getItemName(true))),
	);
	assert.ok(
		ident
			.getControl(23)
			.queryText()
			.includes(eng.getString(targetITM.getItemDesc(true))),
	);
	assert.equal(ident.getControl(0x10000003).text, "0");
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
	} = await import("@gemrb-js/engine");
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
		SetToken: (name, value) => eng.guiScript.setToken(name, value),
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) =>
			name === "OPTWIN" ? menu : name === "GAMEWIN" ? manager.gameWin : getScriptingView(name, 0),
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUISTORE", pos),
		GameGetSelectedPCSingle: () => eng.game.getSelectedPCSingle(),
		// the real binding: slot-table rows in, rows out (GUIScript.cpp:9012–9069)
		GetSlots: (pc, slotType, flag) => eng.guiScriptSvc().GetSlots(pc, slotType, flag),
		gamePause: (mode = 0, flags = 0) => {
			if (mode === 3) return eng.isPaused() ? 1 : 0;
			eng.setPause(mode === 1, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
			return eng.isPaused() ? 1 : 0;
		},
		leaveStore: () => {},
		getSpell: (ref) => eng.gameData.getSpell?.(ref, true) ?? null,
		// GemRB.ApplySpell (globalID, resref[, casterID]) — the binding, not the engine face
		// (GUIScript.cpp:11301–11339; r2089/FA-51).
		ApplySpell: (globalID, ref, casterID = 0) =>
			eng.scriptRuntime?.applySpell?.(
				ref,
				globalID,
				casterID ? (eng.game.getActorByGlobalID?.(casterID) ?? globalID) : globalID,
				0,
			),
		playSound: (ref) => eng.scriptRuntime?.playSound?.(null, ref),
	};

	const bar = openStoreWindow(svc);
	assert.equal(bar?.windowId, 3, "service bar");
	// The temple row of `StoreButtons` (GUIScript.cpp:7097–7104): Cure is the first action.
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

	// Pick a cure the living PC can receive (GUISTORE.py:764–776 shades non-living).
	const store = session.store;
	let row = -1;
	for (let i = 0; i < store.CuresCount; i++) {
		const c = store.getCure(i);
		const spell = eng.gameData.getSpell(c.CureResRef, true);
		if (spell && spell.ext_headers?.[0]?.Target !== 3) {
			row = i;
			break;
		}
	}
	assert.ok(row >= 0, "the temple offers a cure for a living PC");
	const click = (button, mouse = GEM_MB.ACTION, y = Math.floor(button.frame.h / 2)) => {
		const point = button.convertPointToScreen(new Point(Math.floor(button.frame.w / 2), y));
		events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, mouse, true));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, mouse, false));
	};
	for (let i = 0; i < 6; i++) {
		const button = cure.getControl(8 + i);
		if (button.isDisabled()) continue;
		const entry = store.getCure(i);
		const spell = eng.gameData.getSpell(entry.CureResRef, true);
		click(button);
		assert.equal(eng.guiScript.getVar("Index"), i);
		assert.equal(cure.getControl(0x10000003).queryText(), String(entry.Price));
		click(button, GEM_MB.MENU);
		const dialog = manager.modalWindow();
		assert.equal(dialog?.windowId, 14);
		assert.equal(dialog.getControl(0x10000000).queryText(), eng.getString(spell.SpellName));
		click(dialog.getControl(5));
		assert.equal(eng.game.partyGold, 5000, "previews never charge the party");
	}
	const details = eng.gameData.getSpell(store.getCure(2).CureResRef, true);
	click(cure.getControl(10), GEM_MB.MENU);
	const info = manager.modalWindow();
	assert.equal(info?.windowId, 14);
	assert.equal(info.getControl(0x10000000).queryText(), eng.getString(details.SpellName));
	click(info.getControl(5));

	const scrollbar = cure.getControl(7);
	click(scrollbar, GEM_MB.ACTION, scrollbar.frame.h - 1);
	assert.equal(eng.guiScript.getVar("TopIndex"), 1);
	// The last row initially shows Raise Dead. Scroll it to a valid
	// service and check that both preview and quoted price use the new index.
	const lastCure = store.getCure(6);
	const lastSpell = eng.gameData.getSpell(lastCure.CureResRef, true);
	click(cure.getControl(13), GEM_MB.MENU);
	const scrolledInfo = manager.modalWindow();
	assert.equal(scrolledInfo?.windowId, 14);
	assert.equal(scrolledInfo.getControl(0x10000000).queryText(), eng.getString(lastSpell.SpellName));
	click(scrolledInfo.getControl(5));
	click(cure.getControl(13));
	assert.equal(eng.guiScript.getVar("Index"), 5);
	assert.equal(cure.getControl(0x10000003).queryText(), String(lastCure.Price));
	cure.getControl(11).performAction(ControlAction.Click); // row 3 is valid at offset 1
	click(scrollbar, GEM_MB.ACTION, scrollbar.frame.h - 1); // row 3 now shows Raise Dead
	assert.equal(eng.guiScript.getVar("TopIndex"), 2);
	assert.equal(cure.getControl(11).isDisabled(), true);
	assert.equal(cure.getControl(5).isDisabled(), true, "Heal cannot buy Raise Dead for a living PC");
	click(cure.getControl(5));
	assert.equal(eng.game.partyGold, 5000);
	click(scrollbar, GEM_MB.ACTION, 0);
	click(scrollbar, GEM_MB.ACTION, 0);

	cure.getControl(8 + row).performAction(ControlAction.Click);
	assert.equal(
		cure.getControl(5)?.state === ButtonState.DISABLED,
		false,
		"Heal enabled for the selection",
	);
	assert.equal(cure.getControl(0x10000003)?.text, String(store.getCure(row).Price), "price label");

	const goldBefore = eng.game.partyGold;
	await eng.cache.prefetchArea("AR0706");
	const area = eng.game.getMap("AR0706", true);
	area.addActor(fighter, true);
	const hp = fighter.getStat(IE.IE_MAXHITPOINTS) - 12;
	fighter.setBase(IE.IE_HITPOINTS, hp);
	click(cure.getControl(5));
	assert.equal(
		eng.game.partyGold,
		goldBefore - store.getCure(row).Price,
		"BuyHeal charges the cure",
	);
	assert.ok(fighter.getStat(IE.IE_HITPOINTS) > hp, "the real cure heals the selected character");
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
	} = await import("@gemrb-js/engine");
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
		SetToken: (name, value) => eng.guiScript.setToken(name, value),
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) =>
			name === "OPTWIN" ? menu : name === "GAMEWIN" ? manager.gameWin : getScriptingView(name, 0),
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUISTORE", pos),
		GameGetSelectedPCSingle: () => eng.game.getSelectedPCSingle(),
		// the real binding: slot-table rows in, rows out (GUIScript.cpp:9012–9069)
		GetSlots: (pc, slotType, flag) => eng.guiScriptSvc().GetSlots(pc, slotType, flag),
		gamePause: (mode = 0, flags = 0) => {
			if (mode === 3) return eng.isPaused() ? 1 : 0;
			eng.setPause(mode === 1, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
			return eng.isPaused() ? 1 : 0;
		},
		leaveStore: () => {},
		getSpell: (ref) => eng.gameData.getSpell?.(ref, true) ?? null,
		// GemRB.ApplySpell (globalID, resref[, casterID]) — the binding, not the engine face
		// (GUIScript.cpp:11301–11339; r2089/FA-51).
		ApplySpell: (globalID, ref, casterID = 0) =>
			eng.scriptRuntime?.applySpell?.(
				ref,
				globalID,
				casterID ? (eng.game.getActorByGlobalID?.(casterID) ?? globalID) : globalID,
				0,
			),
		playSound: (ref) => eng.scriptRuntime?.playSound?.(null, ref),
		// The binding name the ported GUISTORE reads (GUIScript.js:4356, r2208).
		GetRumour: (percent, ref) => eng.getRumour?.(percent, ref) ?? -1,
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

	const field = donateWin.getControl(5);
	const key = (code) => {
		events.dispatchEvent(EventMgr.createKeyEvent(code, true));
		events.dispatchEvent(EventMgr.createKeyEvent(code, false));
	};
	donateWin.setFocused(field);
	key(GEM_KEY.BACKSPACE);
	events.dispatchEvent(EventMgr.createTextEvent("a"));
	assert.equal(field.queryText(), "", "the amount rejects letters");
	key(GEM_KEY.RETURN);
	assert.equal(eng.game.partyGold, 299, "Enter with an empty amount leaves gold intact");

	eng.game.setReputation(100);
	const reputationBefore = eng.game.reputation;
	const increase = eng.gameData.getReputationMod(4);
	const gold = Math.max(299, eng.gameData.getReputationMod(8));
	assert.ok(increase > 0, "the table allows a reputation increase at this reputation");
	eng.game.addGold(gold - eng.game.partyGold);
	events.dispatchEvent(EventMgr.createTextEvent(String(gold * 10)));
	assert.equal(field.queryText(), String(gold), "typed amounts clamp to party gold");
	key(GEM_KEY.RETURN);
	assert.equal(eng.game.partyGold, 0, "Enter pays the displayed donation once");
	assert.equal(eng.game.reputation, reputationBefore + increase);
	assert.equal(donateWin.getControl(0x10000008).queryText(), "0", "the balance redraws");
	assert.ok(donateWin.getControl(0).queryText().includes(eng.getString(10468)));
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
	} = await import("@gemrb-js/engine");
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
	assert.equal(session.store.drinks.length, 7, "the stock tavern fills the EE drink rows");
	session.store.drinks.push(...session.store.drinks.slice(0, 2).map((drink) => ({ ...drink })));
	session.store.DrinksCount = session.store.drinks.length;
	getScriptingView("GUISTORE", 8)?.close();
	getScriptingView("GUISTORE", 3)?.close();
	getScriptingView("WIN_TOP", 0)?.close();
	getScriptingView("WIN_STORE", 0)?.close();

	const rumourRequests = [];
	const sounds = [];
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
		SetToken: (name, value) => eng.guiScript.setToken(name, value),
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) =>
			name === "OPTWIN" ? menu : name === "GAMEWIN" ? manager.gameWin : getScriptingView(name, 0),
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUISTORE", pos),
		GameGetSelectedPCSingle: () => eng.game.getSelectedPCSingle(),
		// the real binding: slot-table rows in, rows out (GUIScript.cpp:9012–9069)
		GetSlots: (pc, slotType, flag) => eng.guiScriptSvc().GetSlots(pc, slotType, flag),
		gamePause: (mode = 0, flags = 0) => {
			if (mode === 3) return eng.isPaused() ? 1 : 0;
			eng.setPause(mode === 1, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
			return eng.isPaused() ? 1 : 0;
		},
		leaveStore: () => {},
		getSpell: (ref) => eng.gameData.getSpell?.(ref, true) ?? null,
		// GemRB.ApplySpell (globalID, resref[, casterID]) — the binding, not the engine face
		// (GUIScript.cpp:11301–11339; r2089/FA-51).
		ApplySpell: (globalID, ref, casterID = 0) =>
			eng.scriptRuntime?.applySpell?.(
				ref,
				globalID,
				casterID ? (eng.game.getActorByGlobalID?.(casterID) ?? globalID) : globalID,
				0,
			),
		playSound: (ref) => eng.scriptRuntime?.playSound?.(null, ref),
		// The binding name GUISTORE reads (GUIScript.js:4356, r2208).
		GetRumour: (percent, ref) => {
			rumourRequests.push([percent, ref]);
			return session.store.getDrink(1).DrinkName;
		},
		PlaySound: (sound) => sounds.push(sound),
	};

	const bar = openStoreWindow(svc);
	assert.equal(bar?.windowId, 3, "service bar");
	// The tavern row of `StoreButtons` (GUIScript.cpp:7090–7096): Drink is the mandatory first action.
	const rumour = getScriptingView("WIN_TOP", 0);
	assert.equal(rumour?.windowId, 8, "rumour pane opened as the tavern's first service");
	assert.equal(bar.frame.y, rumour.frame.y + rumour.frame.h, "bar snaps under the rumour pane");
	assert.equal(rumour.getControl(11)?.queryText?.(), eng.getString(14144), "rumours label");
	assert.equal(rumour.getControl(12)?.state, ButtonState.LOCKED, "tavern quality image locked");
	assert.equal(bar.getControl(1)?.state, ButtonState.SELECTED, "drinks radio selected");

	const scrollbar = rumour.getControl(7);
	const click = (control, y = Math.floor(control.frame.h / 2)) => {
		const point = control.convertPointToScreen(new Point(Math.floor(control.frame.w / 2), y));
		events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, true));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, false));
	};
	click(scrollbar, scrollbar.frame.h - 1);
	assert.equal(eng.guiScript.getVar("TopIndex"), 1, "the authored drink scrollbar moves one row");
	assert.equal(scrollbar.getValueRange()[1], 2, "seven visible drink rows");
	const drink = session.store.getDrink(1);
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
	click(rumour.getControl(0));
	assert.equal(eng.game.partyGold, goldBefore - drink.Price, "GulpDrink charges the drink");
	// GulpDrink raises intoxication by the drink's Strength (GUISTORE.py:1929);
	// SetPlayerStat clamps to the stats-table max, so only the increase is pinned.
	assert.ok(fighter.getStat(IE.IE_INTOXICATION) > intoxBefore, "intoxication rises");
	assert.deepEqual(rumourRequests, [[drink.Strength, session.store.RumoursTavern]]);
	const body = rumour.getControl(13);
	assert.ok(body.queryText().includes(eng.getString(drink.DrinkName)));
	assert.equal(rumour.getControl(11).queryText(), eng.getString(14144), "the header stays fixed");
	assert.deepEqual(sounds, [DS.DS_DRUNK]);
	// Fixture for the refusal branch. SetBase rate-limits each increase.
	fighter.BaseStats[IE.IE_INTOXICATION] = 81;
	click(rumour.getControl(0));
	assert.equal(eng.game.partyGold, goldBefore - drink.Price, "a refused drink costs nothing");
	assert.ok(body.queryText().includes(eng.getString(10832)), "the refusal is written in the body");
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
	} = await import("@gemrb-js/engine");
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

	const restCalls = [];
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
		SetToken: (name, value) => eng.guiScript.setToken(name, value),
		getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) =>
			name === "OPTWIN" ? menu : name === "GAMEWIN" ? manager.gameWin : getScriptingView(name, 0),
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUISTORE", pos),
		GameGetSelectedPCSingle: () => eng.game.getSelectedPCSingle(),
		// the real binding: slot-table rows in, rows out (GUIScript.cpp:9012–9069)
		GetSlots: (pc, slotType, flag) => eng.guiScriptSvc().GetSlots(pc, slotType, flag),
		gamePause: (mode = 0, flags = 0) => {
			if (mode === 3) return eng.isPaused() ? 1 : 0;
			eng.setPause(mode === 1, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
			return eng.isPaused() ? 1 : 0;
		},
		leaveStore: () => {},
		getSpell: (ref) => eng.gameData.getSpell?.(ref, true) ?? null,
		// GemRB.ApplySpell (globalID, resref[, casterID]) — the binding, not the engine face
		// (GUIScript.cpp:11301–11339; r2089/FA-51).
		ApplySpell: (globalID, ref, casterID = 0) =>
			eng.scriptRuntime?.applySpell?.(
				ref,
				globalID,
				casterID ? (eng.game.getActorByGlobalID?.(casterID) ?? globalID) : globalID,
				0,
			),
		playSound: (ref) => eng.scriptRuntime?.playSound?.(null, ref),
		// The binding name the ported GUISTORE reads (GUIScript.js:4356, r2208).
		GetRumour: (percent, ref) => eng.getRumour?.(percent, ref) ?? -1,
		// The inn pin stubs RestParty (GUIScript.cpp:11617–11655) so no area check
		// or day advance runs; the RentConfirm law around it stays engine-owned. The name is the
		// binding's own (GUIScript.js:4391, r2208).
		RestParty: (...args) => {
			restCalls.push(args);
			return { Error: false, ErrorMsg: -1, Cutscene: false };
		},
	};

	const bar = openStoreWindow(svc);
	assert.equal(bar?.windowId, 3, "service bar");
	// The inn row of `StoreButtons` (GUIScript.cpp:7093–7100): RoomRent is the mandatory first action.
	const rent = getScriptingView("WIN_TOP", 0);
	assert.equal(rent?.windowId, 7, "rent pane opened as the inn's first service");
	assert.equal(bar.frame.y, rent.frame.y + rent.frame.h, "bar snaps under the rent pane");
	assert.equal(rent.getControl(11)?.text, eng.getString(14293).toUpperCase(), "Rent button label");
	assert.equal(rent.getControl(4)?.text, eng.getString(14294).toUpperCase(), "first room name");
	// RT-1 (GUISTORE.py:907–914 + GUIScript.cpp:1872–1883): the seed lands on tier 0 and
	// the SetVarAssoc loop then leaves RentIndex on the LAST truthy-price tier — BERNARD
	// offers rooms 0 and 1, so the pane opens on room 1.
	assert.equal(rent.getControl(0x1000000d)?.text, "6", "price label for the seeded room");
	assert.equal(rent.getControl(5).state, ButtonState.SELECTED, "selection matches the quoted room");
	assert.equal(
		rent.getControl(11)?.state,
		ButtonState.ENABLED,
		"Rent enabled with a room selected",
	);

	assert.equal(rent.getControl(2).state, ButtonState.DISABLED, "unavailable room icon");
	assert.equal(rent.getControl(6).state, ButtonState.DISABLED, "unavailable room radio");
	assert.equal(rent.getControl(6).performAction(ControlAction.Click), false);
	assert.equal(rent.getControl(0x1000000d).text, "6", "unavailable room leaves price unchanged");

	const click = (control) => {
		const point = control.convertPointToScreen(
			new Point(Math.floor(control.frame.w / 2), Math.floor(control.frame.h / 2)),
		);
		events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, true));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, false));
	};
	const key = (code) => {
		events.dispatchEvent(EventMgr.createKeyEvent(code, true));
		events.dispatchEvent(EventMgr.createKeyEvent(code, false));
	};
	click(rent.getControl(0)); // room 0's picture updates the matching radio label
	assert.equal(rent.getControl(0x1000000d)?.text, "1", "price follows RentIndex");
	assert.equal(rent.getControl(4).state, ButtonState.SELECTED);
	click(rent.getControl(1)); // back to room 1, the one this test rents below
	assert.equal(rent.getControl(0x1000000d)?.text, "6", "price follows RentIndex back");

	rent.getControl(11).performAction(ControlAction.Click); // RentRoom
	const confirm = manager.windows.find((w) => w.windowId === 11 && !w.closed);
	assert.ok(confirm, "rent confirm modal opened");
	assert.equal(confirm.getControl(0)?.text, eng.getString(17199).toUpperCase(), "Rest label");
	assert.equal(confirm.getControl(1)?.text, eng.getString(13727).toUpperCase(), "Cancel label");
	assert.equal(confirm.getControl(3)?.text, eng.getString(15358), "confirmrest text");

	const goldBefore = eng.game.partyGold;
	key(GEM_KEY.ESCAPE);
	assert.equal(manager.modalWindow()?.windowId, undefined);
	assert.equal(eng.game.partyGold, goldBefore, "Escape cancels without charging");
	assert.equal(restCalls.length, 0);
	click(rent.getControl(11));
	key(GEM_KEY.RETURN);
	await Promise.resolve(); // RentConfirm awaits the RestParty result before repainting.
	assert.deepEqual(restCalls, [[18, 1, 2]], "Enter sends the merchant room's healing amount");
	assert.equal(eng.game.partyGold, goldBefore - 6, "the room price was charged");
	assert.equal(rent.getControl(12)?.text, eng.getString(16476), "restedfor feedback");
	assert.equal(rent.getControl(11)?.state, ButtonState.DISABLED, "Rent disabled after resting");
	assert.equal(rent.getControl(0x10000009).text, String(goldBefore - 6), "gold label refreshed");
	assert.equal(
		manager.windows.find((w) => w.windowId === 11 && !w.closed),
		undefined,
		"confirm window closed",
	);

	svc.RestParty = eng.syncRestParty;
	const deniedTime = eng.game.gameTime;
	click(rent.getControl(0));
	click(rent.getControl(11));
	key(GEM_KEY.RETURN);
	await Promise.resolve();
	const denied = manager.modalWindow();
	assert.equal(denied?.windowId, 10, "a party without an active area gets the rest refusal");
	assert.ok(denied.getControl(3).queryText().length > 0);
	assert.equal(eng.game.gameTime, deniedTime);
	assert.equal(
		rent.getControl(0x10000009).text,
		String(goldBefore - 6),
		"a refused rest costs nothing (RENT-REFUND-1)",
	);
	click(denied.getControl(0));

	await eng.cache.prefetchArea("AR0406");
	const area = eng.game.getMap("AR0406", true);
	assert.ok(area, "the Copper Coronet area is active");
	area.addActor(fighter, true);
	const hp = fighter.getStat(IE.IE_MAXHITPOINTS) - 10;
	fighter.setBase(IE.IE_HITPOINTS, hp);
	const timeBefore = eng.game.gameTime;
	click(rent.getControl(0)); // peasant room heals one hit point
	click(rent.getControl(11));
	key(GEM_KEY.RETURN);
	await Promise.resolve();
	assert.equal(fighter.getStat(IE.IE_HITPOINTS), hp + 1, "the real inn rest heals one hit point");
	assert.equal(eng.game.gameTime, timeBefore + 8 * eng.game.time.hour_size);
	assert.equal(eng.game.partyGold, goldBefore - 7);
});
