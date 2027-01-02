// SPDX-License-Identifier: GPL-2.0-or-later
// Round 1052: Container.py plus the GUIScript container/color bindings.

import assert from "node:assert/strict";
import test from "node:test";
import { composeAreaView } from "@gemrb-js/engine";
import {
	IE_FONT_ALIGN_LEFT,
	IE_FONT_ALIGN_TOP,
	IE_FONT_NO_CALC,
	IE_FONT_SINGLE_LINE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp, GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Item } from "@gemrb-js/formats/core/Item.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import {
	Color,
	ColorBlack,
	ColorRed,
	ColorWhite,
	ColorYellow,
} from "@gemrb-js/formats/core/RGBAColor.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction, ControlType, INVALID_VALUE } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { DF_IN_CONTAINER } from "../src/core/GUI/GameControlDefs.js";
import { getScriptingView, viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { LabelFlags } from "../src/core/GUI/Label.js";
import { COLOR_TYPE } from "../src/core/GUI/TextArea.js";
import { View } from "../src/core/GUI/View.js";
import { WindowPosition } from "../src/core/GUI/Window.js";
import {
	ASI,
	CREItem,
	IE_INV_ITEM,
	Inventory,
	ieInventoryType,
	SLOT,
} from "../src/core/Inventory.js";
import { Container, IE_CONTAINER_PILE } from "../src/core/Scriptable/Container.js";
import {
	bindContainer,
	closeContainerWindow,
	dropItemContainer,
	getContainerWindowState,
	leaveContainerAction,
	openContainerWindow,
	redrawContainerWindow,
	takeItemContainer,
} from "../src/GUIScripts/Container.js";
import { SV_HEIGHT } from "../src/GUIScripts/GameCheck.js";
import { createWindowLabel } from "../src/GUIScripts/GUIClasses.js";
import { setEncumbranceLabels } from "../src/GUIScripts/InventoryCommon.js";
import {
	changeContainerItem,
	controlSetColor,
	getContainer,
	getContainerItem,
	getSlots,
} from "../src/plugins/GUIScript/GUIScript.js";

const font = { LineHeight: 12 };
const align = IE_FONT_ALIGN_LEFT | IE_FONT_ALIGN_TOP | IE_FONT_SINGLE_LINE;

function applyFlags(value, flags, op) {
	if (op === BitOp.SET) return flags;
	if (op === BitOp.OR) return value | flags;
	if (op === BitOp.NAND) return value & ~flags;
	if (op === BitOp.AND) return value & flags;
	if (op === BitOp.XOR) return value ^ flags;
	return value;
}

class FakeControl {
	constructor(id, type = ControlType.BUTTON) {
		this.controlId = id;
		this.ControlType = type;
		this.frame = new Region(0, 0, 40, 20);
		this.actions = new Map();
		this.subviews = [];
		this.variables = new Map();
		this.flags = 0;
		this.state = ButtonState.UNPRESSED;
		this.text = "";
		this.tooltip = "";
		this.font = null;
		this.picture = null;
		this.pictures = [];
		this.visible = true;
		this.hotkey = null;
		this.textColor = null;
		this.textBackground = false;
		this.colors = null;
		this.palette = new Map();
		this.dirty = 0;
	}

	setAction(action, callback) {
		this.actions.set(action, callback);
	}

	setFlags(flags, op = BitOp.SET) {
		this.flags = applyFlags(this.flags, flags, op);
	}

	setState(state) {
		this.state = state;
	}

	setText(text) {
		this.text = String(text);
	}

	setTooltip(tooltip) {
		this.tooltip = tooltip;
	}

	// Button::SetBorder / EnableBorder / SetAnchor (Button.cpp) — UpdateInventorySlot overlays
	setBorder(index, color, enabled = false, filled = false) {
		this.borders ??= [];
		this.borders[index] = { color, enabled, filled };
	}

	enableBorder(index, enabled) {
		if (this.borders?.[index]) this.borders[index].enabled = enabled;
	}

	setAnchor(x, y) {
		this.anchor = { x, y };
	}

	setPicture(picture) {
		this.picture = picture;
	}

	setImage(type, image) {
		this.images ??= new Map();
		this.images.set(type, image);
	}

	stackPicture(picture) {
		this.pictures.push(picture);
	}

	setVisible(visible) {
		this.visible = visible;
	}

	setFont(value) {
		this.font = value;
	}

	markDirty() {
		this.dirty++;
	}

	// MakeDefault/MakeEscape from the real Button (GUIClasses.py:346–350)
	makeDefault(glob = false) {
		return Button.prototype.makeDefault.call(this, glob);
	}
	makeEscape(glob = false) {
		return Button.prototype.makeEscape.call(this, glob);
	}
	setHotKey(...args) {
		this.hotkey = args;
	}

	bindDictVariable(name, value, range = null) {
		this.variables.set(name, { value, range });
		if (range) this.valueRange = range;
	}

	setTextColor(color, background = false) {
		this.textColor = color;
		this.textBackground = background;
	}

	setColors(text, background) {
		this.colors = [text, background];
	}

	setColor(color, index) {
		this.palette.set(index, color);
	}

	addSubview(view) {
		this.subviews.push(view);
	}
}

class FakeWindow {
	constructor() {
		this.frame = new Region(10, 500, 600, 100);
		this.controls = new Map();
		this.subviews = [];
		this.closed = false;
		this.eventProxy = null;
	}

	add(control) {
		this.controls.set(control.controlId, control);
		return control;
	}

	addSubview(view) {
		this.subviews.push(view);
		this.controls.set(view.controlId, view);
	}

	getControl(id) {
		const direct = this.controls.get(id);
		if (direct) return direct;
		for (const control of this.controls.values()) {
			const nested = control.subviews?.find((view) => view.controlId === id);
			if (nested) return nested;
		}
		return null;
	}

	setEventProxy(proxy) {
		this.eventProxy = proxy;
	}

	setFrameSize(size) {
		this.frame.w = size.w;
		this.frame.h = size.h;
	}

	setFrameOrigin(origin) {
		this.frame.x = origin.x;
		this.frame.y = origin.y;
	}

	close() {
		this.closed = true;
	}
}

function makeItem(ref, values = {}) {
	return Object.assign(
		new Item(),
		{
			Name: ref,
			ItemResRef: ref,
			ItemName: 1000,
			ItemNameIdentified: 1001,
			ItemDesc: 2000,
			ItemDescIdentified: 2001,
			ItemType: 3,
			AnimationType: 4,
			ItemIcon: `${ref}I`,
			MaxStackAmount: 1,
			Weight: 0,
		},
		values,
	);
}

function makeSlot(ref, values = {}) {
	return Object.assign(
		new CREItem(),
		{
			ItemResRef: ref,
			Usages: [1, 0, 0],
			Flags: IE_INV_ITEM.MOVABLE | IE_INV_ITEM.IDENTIFIED,
			Weight: 0,
			MaxStackAmount: 1,
		},
		values,
	);
}

function makeWorld({
	items = {},
	pileRefs = [],
	packed = {},
	encumbrance = 90,
	maxEncumbrance = 100,
	hasPickSound = false,
} = {}) {
	Inventory.init();
	for (let slot = 30; slot <= 37; slot++) Inventory.setInventorySlot(slot);
	const vars = new Map();
	const sounds = [];
	const soundCalls = [];
	const pileLookups = [];
	const containr = {
		getRowName: () => "row0",
		queryField: () => "*",
	};
	const gameData = {
		GoldResRef: "MISC07",
		getItem: (ref) => items[ref] ?? null,
		freeItem: () => {},
		getAnySprite: (ref) => (ref ? { resRef: ref } : null),
		getBAMSprite: () => null,
		getItemSound: (type, animation, column) => {
			soundCalls.push([type, animation, column]);
			return { sound: `item:${type}:${animation}:${column}` };
		},
		loadTable: (name) => (name === "containr" ? containr : null),
	};
	const inventory = new Inventory();
	inventory.InventoryType = ieInventoryType.CREATURE;
	inventory.setSlotCount(39);
	for (const [slot, value] of Object.entries(packed)) {
		const ref = typeof value === "string" ? value : value.ref;
		inventory.Slots[Number(slot)] = makeSlot(ref, typeof value === "string" ? {} : value);
	}
	const pile = new Container({ gameData });
	pile.containerType = IE_CONTAINER_PILE;
	for (const ref of pileRefs) pile.addItem(makeSlot(ref));
	const map = {
		getPile(position) {
			pileLookups.push(position);
			return pile;
		},
	};
	const pc = {
		Pos: new Point(640, 320),
		inventory,
		getCurrentArea: () => map,
		getScriptName: () => "PC",
		getStat: (stat) => (stat === IE.IE_ENCUMBRANCE ? encumbrance : 0),
		getMaxEncumbrance: () => maxEncumbrance,
		reinitQuickSlots() {
			this.quickSlotResets = (this.quickSlotResets ?? 0) + 1;
		},
	};
	const slotTable = {
		slots: new Array(39),
		querySlot: (row) => row,
		querySlotType: (slot) => (slot >= 30 && slot <= 37 ? SLOT.INVENTORY : SLOT.ANY),
	};
	const game = {
		partyGold: 123,
		controlStatus: 0,
		slotTable,
		getFirstSelectedPC: () => pc,
		setControlStatus(flag, op) {
			this.controlStatus = applyFlags(this.controlStatus, flag, op);
		},
	};
	inventory.services = {
		getItem: gameData.getItem,
		querySlotType: slotTable.querySlotType,
	};
	let closeCalls = 0;
	const gs = {
		gameData,
		// Interface::CanUseItemType (UpdateInventorySlot's overlay law): usable here
		itemTypes: { canUseItemType: () => 1, checkItemType: () => false },
		getGame: () => game,
		getCurrentContainer: () => pile,
		closeCurrentContainer: () => {
			closeCalls++;
			return 0;
		},
		hasFeature: (flag) => hasPickSound && flag === GFFlags.HAS_PICK_SOUND,
		playSound: (sound) => sounds.push(sound),
		getString: (ref) => `str:${ref}`,
		getVar: (name) => vars.get(name) ?? null,
		setVar: (name, value) => vars.set(name, Number(value) | 0),
	};
	return {
		gs,
		game,
		gameData,
		pc,
		pile,
		inventory,
		map,
		vars,
		sounds,
		soundCalls,
		pileLookups,
		containr,
		get closeCalls() {
			return closeCalls;
		},
	};
}

function makeContainerSvc(world, { gameType = "bg2", withIcon = false, screenHeight = 768 } = {}) {
	const window = new FakeWindow();
	const iwd2 = gameType === "iwd2";
	for (let i = 0; i < (iwd2 ? 10 : 6); i++) window.add(new FakeControl(i));
	for (let i = 10; i <= 13; i++) window.add(new FakeControl(i));
	window.add(new FakeControl(50));
	window.add(new FakeControl(51));
	window.add(new FakeControl(52));
	window.add(new FakeControl(53));
	window.add(new FakeControl(0x10000036));
	if (withIcon) window.add(new FakeControl(54));
	const views = {
		MSGWIN: new FakeControl(1),
		ACTWIN: new FakeControl(2),
		OPTWIN: new FakeControl(3),
		PORTWIN: new FakeControl(4),
	};
	const loads = [];
	const svc = {
		gs: world.gs,
		gameType,
		getWindowPack: () => "PACK",
		loadWindow: (...args) => {
			loads.push(args);
			return window;
		},
		getView: (name) => views[name] ?? null,
		getSystemVariable: (id) => (id === SV_HEIGHT ? screenHeight : screenHeight * 2),
		getFont: () => font,
		getString: (ref) => `str:${ref}`,
	};
	return { svc, window, views, loads };
}

function itemNames(inventory) {
	return inventory.Slots.filter(Boolean).map((slot) => slot.ItemResRef);
}

test("GetContainer resolves PartyID 0, autoselects the PC's pile, and reports type/count (GUIScript.cpp:6771–6805)", () => {
	const world = makeWorld({ pileRefs: ["A", "B"] });
	assert.deepEqual(getContainer(world.gs, null, 1), { Type: IE_CONTAINER_PILE, ItemCount: 2 });
	assert.equal(world.pileLookups.length, 1);
	assert.equal(world.pileLookups[0], world.pc.Pos);
	assert.deepEqual(getContainer(world.gs), { Type: IE_CONTAINER_PILE, ItemCount: 2 });
	world.gs.getGame = () => ({ ...world.game, getFirstSelectedPC: () => null });
	assert.equal(getContainer(world.gs), null);
});

test("GetContainerItem translates the item dict and rejects out-of-range heap slots (GUIScript.cpp:6833–6873)", () => {
	const world = makeWorld({
		items: { A: makeItem("A") },
		pileRefs: ["A"],
	});
	const item = getContainerItem(world.gs, null, 0);
	assert.equal(item.ItemResRef, "A");
	assert.equal(item.Usages0, 1);
	assert.equal(item.ItemName, 1001);
	assert.equal(item.ItemDesc, 2001);
	assert.equal(getContainerItem(world.gs, world.pc, 0).ItemResRef, "A");
	assert.equal(getContainerItem(world.gs, null, 1), null);
	assert.equal(getContainerItem(world.gs, null, -1), null);
});

test("GetSlots returns slot-table row indices and applies filled/empty/all flags (GUIScript.cpp:9012–9069)", () => {
	const world = makeWorld({ packed: { 30: "A", 33: "D" } });
	world.game.slotTable = {
		slots: new Array(4),
		querySlot: (row) => [30, 31, 32, 33][row],
		querySlotType: (slot) => (slot === 31 ? SLOT.ARMOUR : SLOT.INVENTORY),
	};
	assert.deepEqual(getSlots(world.gs, world.pc, SLOT.INVENTORY), [0, 3]);
	assert.deepEqual(getSlots(world.gs, world.pc, SLOT.INVENTORY, -1), [2]);
	assert.deepEqual(getSlots(world.gs, world.pc, SLOT.INVENTORY, 0), [0, 2, 3]);
});

test("ChangeContainerItem moves pile→backpack→pile, queries real slots, and plays one directional item sound (GUIScript.cpp:6924–7028)", () => {
	const world = makeWorld({ items: { A: makeItem("A") }, pileRefs: ["A"] });
	changeContainerItem(world.gs, 0, 0, 1);
	assert.deepEqual(itemNames(world.pile.inventory), []);
	assert.equal(world.inventory.getSlotItem(30).ItemResRef, "A");
	assert.deepEqual(world.sounds, ["item:3:4:0"]);
	changeContainerItem(world.gs, 0, 30, 0);
	assert.deepEqual(itemNames(world.pile.inventory), ["A"]);
	assert.equal(world.inventory.getSlotItem(30), null);
	assert.equal(world.pc.quickSlotResets, 1);
	assert.deepEqual(world.sounds, ["item:3:4:0", "item:3:4:1"]);
	assert.deepEqual(world.soundCalls, [
		[3, 4, 0],
		[3, 4, 1],
	]);
});

test("OverrideSound gives HAS_PICK_SOUND replacement/description icons precedence over itemsnd (GUIScript.cpp:6883–6900)", () => {
	const world = makeWorld({
		items: { A: makeItem("A", { ReplacementItem: "REPL", DescriptionIcon: "DESC" }) },
		pileRefs: ["A"],
		hasPickSound: true,
	});
	changeContainerItem(world.gs, 0, 0, 1);
	assert.deepEqual(world.sounds, ["REPL"]);
	changeContainerItem(world.gs, 0, 30, 0);
	assert.deepEqual(world.sounds, ["REPL", "DESC"]);
	assert.deepEqual(world.soundCalls, []);
});

test("ChangeContainerItem converts coin stacks to party gold without creating an inventory item (GUIScript.cpp:6950–7012)", () => {
	const world = makeWorld({
		items: { MISC07: makeItem("MISC07") },
		pileRefs: ["MISC07"],
	});
	world.pile.inventory.getSlotItem(0).Usages[0] = 25;
	changeContainerItem(world.gs, 0, 0, 1);
	assert.equal(world.game.partyGold, 148);
	assert.equal(world.pile.inventory.getSlotCount(), 0);
	assert.equal(world.inventory.getSlotItem(30), null);
	world.inventory.Slots[30] = makeSlot("MISC07", { Usages: [7, 0, 0] });
	changeContainerItem(world.gs, 0, 30, 0);
	assert.equal(world.game.partyGold, 155);
	assert.equal(world.pile.inventory.getSlotCount(), 0);
});

test("ChangeContainerItem resolves a nonzero PartyID against that actor's ground pile (GUIScript.cpp:6942–6953)", () => {
	const world = makeWorld({ items: { A: makeItem("A") } });
	const remote = new Container({ gameData: world.gameData });
	remote.containerType = IE_CONTAINER_PILE;
	remote.addItem(makeSlot("A"));
	// The oracle resolves the pile through the tile map (`GUIScript.cpp:6947`), never through
	// `Map::GetPile`, which would create one on a miss (found-issues INV-5, r2093).
	world.map.tileMap = { getContainer: () => remote };
	world.game.findPC = (id) => (id === 1 ? world.pc : null);
	world.gs.getCurrentContainer = () => null;
	changeContainerItem(world.gs, 1, 0, 1);
	assert.equal(remote.inventory.getSlotCount(), 0);
	assert.equal(world.inventory.getSlotItem(30).ItemResRef, "A");
});

test("ChangeContainerItem refuses a full backpack and restores an item rejected by AddSlotItem (GUIScript.cpp:6995)", () => {
	const packed = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [30 + i, `B${i}`]));
	const world = makeWorld({ items: { A: makeItem("A") }, pileRefs: ["A"], packed });
	changeContainerItem(world.gs, 0, 0, 1);
	assert.deepEqual(itemNames(world.pile.inventory), ["A"]);
	assert.deepEqual(world.sounds, []);

	world.inventory.Slots.fill(null);
	world.inventory.addSlotItem = () => ASI.FAILED;
	changeContainerItem(world.gs, 0, 0, 1);
	assert.deepEqual(itemNames(world.pile.inventory), ["A"]);
	assert.deepEqual(world.sounds, ["item:3:4:0"]);
});

test("Control_SetColor follows button/label/textarea laws (GUIScript.cpp:1222–1247)", () => {
	const button = new FakeControl(1, ControlType.BUTTON);
	controlSetColor({}, button, ColorRed, COLOR_TYPE.BACKGROUND);
	assert.deepEqual(button.textColor, ColorRed);
	assert.equal(button.textBackground, true);
	controlSetColor({}, button, ColorWhite);
	assert.equal(button.textBackground, false);

	const label = new FakeControl(2, ControlType.LABEL);
	controlSetColor({}, label, ColorYellow);
	assert.deepEqual(label.colors, [ColorYellow, ColorBlack]);
	assert.equal(label.flags & LabelFlags.UseColor, LabelFlags.UseColor);

	const text = new FakeControl(3, ControlType.TEXTAREA);
	controlSetColor({}, text, ColorRed, COLOR_TYPE.OPTIONS);
	assert.deepEqual(text.palette.get(COLOR_TYPE.OPTIONS), ColorRed);

	// a script's dict becomes a Color (:1235; IWD2COLOR-1): plain, it broke the drawing of the font
	controlSetColor({}, label, { r: 1, g: 2, b: 3 });
	assert.ok(label.colors[0] instanceof Color);
	assert.deepEqual(label.colors[0], new Color(1, 2, 3, 255));
});

test("SetEncumbranceLabels preserves BG2 font thresholds and IWD2/PST text/color branches (InventoryCommon.py:1156–1194)", () => {
	for (const [weight, expected] of [
		[50, "NUMBER"],
		[80, "NUMBER"],
		[81, "NUMBER2"],
		[101, "NUMBER3"],
	]) {
		const window = new FakeWindow();
		window.add(new FakeControl(1));
		window.add(new FakeControl(2));
		const pc = { getStat: () => weight, getMaxEncumbrance: () => 100 };
		setEncumbranceLabels(window, 1, 2, pc, (name) => ({ name }));
		assert.equal(window.getControl(1).text, `${weight}:`);
		assert.equal(window.getControl(2).text, "100:");
		assert.equal(window.getControl(1).font.name, expected);
	}

	const window = new FakeWindow();
	window.add(new FakeControl(1));
	window.add(new FakeControl(2));
	const colors = [];
	const pc = { getStat: () => 90, getMaxEncumbrance: () => 100 };
	setEncumbranceLabels(window, 1, 2, pc, () => font, {
		isIWD2: true,
		getString: () => " lb",
		setColor: (control, color) => colors.push(color),
	});
	assert.equal(window.getControl(1).text, "90:");
	assert.equal(colors[0], ColorYellow);
	setEncumbranceLabels(window, 1, null, pc, () => font, {
		isIWD2: true,
		getString: () => " lb",
		setColor: (control, color) => colors.push(color),
	});
	assert.equal(window.getControl(1).text, "90/100 lb");
	setEncumbranceLabels(window, 1, 2, pc, () => font, {
		isPST: true,
		setColor: (control, color) => colors.push(color),
	});
	assert.equal(window.getControl(1).text, "90:\n\n100:");
	assert.deepEqual(
		colors.slice(-2),
		[ColorYellow, ColorWhite],
		"the limit stays plain (MAXWEIGHT-1)",
	);
	pc.getStat = () => 101;
	setEncumbranceLabels(window, 1, null, pc, () => font, {
		isPST: true,
		setColor: (control, color) => colors.push(color),
	});
	assert.equal(colors.at(-1), ColorRed);
});

test("GWindow.CreateLabel creates an aligned label child at the requested frame (GUIClasses.py:171–173)", () => {
	const window = new FakeWindow();
	const label = createWindowLabel(window, 77, 3, 4, 50, 15, font, "hello", align);
	assert.equal(window.getControl(77), label);
	assert.deepEqual([label.frame.x, label.frame.y, label.frame.w, label.frame.h], [3, 4, 50, 15]);
	assert.equal(label.text, "hello");
	assert.equal(label.alignment, align | IE_FONT_NO_CALC);
});

test("a failed container window load leaves the HUD visible and releases container access", () => {
	const world = makeWorld();
	const { svc, views } = makeContainerSvc(world);
	svc.loadWindow = () => null;
	assert.equal(openContainerWindow(svc), null);
	assert.equal(getContainerWindowState().window, null);
	assert.equal(views.MSGWIN.visible, true);
	assert.equal(views.ACTWIN.visible, true);
	assert.equal(world.closeCalls, 1);
});

test("Container.py open wires the BG2 loot window, scroll ranges, slot actions, labels and Done escape (Container.py:107–220)", () => {
	const pileRefs = Array.from({ length: 8 }, (_, i) => `A${i}`);
	const packed = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [30 + i, `B${i}`]));
	const world = makeWorld({
		items: Object.fromEntries(
			[...pileRefs, ...Object.values(packed)].map((ref) => [ref, makeItem(ref)]),
		),
		pileRefs,
		packed,
	});
	const { svc, window, views, loads } = makeContainerSvc(world);
	// Interface::StartGameControl aliases the control as "GC" (Interface.cpp:701–710); alias a
	// real View there so the proxy assertion below cannot pass on two nulls.
	const gameControl = new View();
	viewAddAlias(gameControl, "GC", 0);
	bindContainer(svc);
	try {
		assert.equal(openContainerWindow(), window);
		assert.deepEqual(loads, [[8, "PACK", WindowPosition.Bottom | WindowPosition.Hmid]]);
		// Container.py:128 — `ContainerWindow.SetEventProxy (GUICommon.GameControl)`, the module's
		// GView over the "GC" scripting group (GUICommon.py:770, Interface.cpp:707).
		assert.equal(window.eventProxy, gameControl);
		assert.equal(window.eventProxy, getScriptingView("GC", 0));
		assert.equal(views.MSGWIN.visible, false);
		assert.equal(views.ACTWIN.visible, false);
		assert.deepEqual([window.frame.w, window.frame.h, window.frame.y], [600, 90, 678]);
		assert.equal(window.getControl(50).state, ButtonState.LOCKED);
		assert.equal(window.getControl(52).visible, true);
		assert.equal(window.getControl(53).visible, true);
		assert.deepEqual(window.getControl(52).valueRange, [0, 1]);
		assert.deepEqual(window.getControl(53).valueRange, [0, 1]);
		assert.equal(window.getControl(0).variables.get("LeftIndex").value, 0);
		assert.equal(window.getControl(10).variables.get("RightIndex").value, 0);
		assert.equal(window.getControl(0).picture.resRef, "A0I");
		assert.equal(window.getControl(10).picture.resRef, "B0I");
		assert.equal(typeof window.getControl(0).actions.get(ControlAction.Click), "function");
		assert.equal(typeof window.getControl(52).actions.get(ControlAction.ValueChange), "function");
		assert.equal(window.getControl(0x10000036).text, "123");
		assert.equal(window.getControl(0x10000045).text, "90:");
		assert.equal(window.getControl(0x10000046).text, "100:");
		assert.deepEqual(
			[window.getControl(0x10000045).frame.x, window.getControl(0x10000045).frame.y],
			[323, 14],
		);
		assert.deepEqual(window.getControl(51).hotkey, [GEM_KEY.ESCAPE, 0, false]);
		assert.equal(world.vars.get("LeftTopIndex"), 0);
		assert.equal(world.vars.get("RightTopIndex"), 0);
		assert.equal(openContainerWindow(), null);
		assert.equal(loads.length, 1);
		window.getControl(51).actions.get(ControlAction.Click)();
		assert.equal(world.closeCalls, 1);
		assert.equal(getContainerWindowState().window, window);
		closeContainerWindow();
		assert.equal(window.closed, true);
		assert.equal(views.MSGWIN.visible, true);
		assert.equal(views.ACTWIN.visible, true);
		assert.equal(getContainerWindowState().window, null);
	} finally {
		closeContainerWindow(svc);
		bindContainer(null);
		gameControl.clearScriptingRefs?.();
	}
});

test("B-F1: a missing containr.2da aborts OpenContainerWindow before Done, as the raise does (Container.py:198)", () => {
	const world = makeWorld();
	world.gameData.loadTable = () => null;
	const { svc, window } = makeContainerSvc(world);
	bindContainer(svc);
	try {
		assert.equal(openContainerWindow(), window, "the window was already loaded and shown");
		assert.equal(
			window.getControl(51).actions.get(ControlAction.Click),
			undefined,
			"no Done action",
		);
		assert.notDeepEqual(window.getControl(51).hotkey, [GEM_KEY.ESCAPE, 0, false], "no MakeEscape");
		assert.equal(world.vars.has("LeftTopIndex"), false, "the scroll reset never ran");
	} finally {
		closeContainerWindow(svc);
		bindContainer(null);
	}
});

test("RedrawContainerWindow scrolls in column units and shades a full backpack icon (Container.py:52–105)", () => {
	const pileRefs = Array.from({ length: 8 }, (_, i) => `A${i}`);
	const packed = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [30 + i, `B${i}`]));
	const world = makeWorld({
		items: Object.fromEntries(
			[...pileRefs, ...Object.values(packed)].map((ref) => [ref, makeItem(ref)]),
		),
		pileRefs,
		packed,
	});
	const { svc, window } = makeContainerSvc(world, { withIcon: true });
	bindContainer(svc);
	try {
		openContainerWindow();
		world.vars.set("LeftTopIndex", 1);
		world.vars.set("RightTopIndex", 1);
		redrawContainerWindow();
		assert.equal(window.getControl(0).variables.get("LeftIndex").value, 3);
		assert.equal(window.getControl(0).picture.resRef, "A3I");
		assert.equal(window.getControl(4).picture.resRef, "A7I");
		assert.equal(window.getControl(5).flags & ButtonFlags.PICTURE, 0);
		assert.equal(window.getControl(5).variables.get("LeftIndex").value, INVALID_VALUE);
		assert.equal(window.getControl(10).variables.get("RightIndex").value, 2);
		assert.equal(window.getControl(10).picture.resRef, "B2I");
		assert.equal(window.getControl(54).state, ButtonState.LOCKED);
		world.vars.set("LeftTopIndex", 0);
		window.getControl(52).actions.get(ControlAction.ValueChange)();
		assert.equal(window.getControl(0).picture.resRef, "A0I");
		world.inventory.Slots[36] = makeSlot("B6");
		world.inventory.Slots[37] = makeSlot("B7");
		redrawContainerWindow();
		assert.equal(window.getControl(54).state, ButtonState.PRESSED);
	} finally {
		closeContainerWindow(svc);
		bindContainer(null);
	}
});

test("TakeItemContainer and DropItemContainer move through the real binding and refresh the window (Container.py:249–272)", () => {
	const world = makeWorld({ items: { A: makeItem("A") }, pileRefs: ["A"] });
	const { svc, window } = makeContainerSvc(world);
	bindContainer(svc);
	try {
		openContainerWindow();
		world.vars.set("LeftIndex", 0);
		takeItemContainer();
		assert.equal(world.pile.inventory.getSlotCount(), 0);
		assert.equal(world.inventory.getSlotItem(30).ItemResRef, "A");
		assert.equal(window.getControl(0).flags & ButtonFlags.PICTURE, 0);
		world.vars.set("RightIndex", 0);
		dropItemContainer();
		assert.equal(world.inventory.getSlotItem(30), null);
		assert.equal(world.pile.inventory.getSlotItem(0).ItemResRef, "A");
		assert.equal(window.getControl(0).picture.resRef, "AI");
		assert.deepEqual(world.sounds, ["item:3:4:0", "item:3:4:1"]);
	} finally {
		closeContainerWindow(svc);
		bindContainer(null);
	}
});

test("Container.py PST uses one encumbrance button, numeric stacks and preserves hidden-GUI state (Container.py:23–50, 107–242)", () => {
	const world = makeWorld({
		items: { P: makeItem("P", { MaxStackAmount: 5 }) },
		pileRefs: ["P"],
	});
	world.pile.inventory.getSlotItem(0).Usages[0] = 3;
	world.pile.inventory.getSlotItem(0).Flags &= ~IE_INV_ITEM.IDENTIFIED;
	world.game.controlStatus = 16;
	const { svc, window, views } = makeContainerSvc(world, { gameType: "pst", withIcon: true });
	bindContainer(svc);
	try {
		openContainerWindow();
		assert.equal(world.game.controlStatus, 0);
		assert.equal(views.MSGWIN.visible, true);
		assert.equal(window.getControl(54).flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE);
		assert.equal(window.getControl(54).text, "90:\n\n100:");
		assert.deepEqual(window.getControl(54).textColor, ColorYellow);
		assert.equal(window.getControl(0).text, "3");
		assert.equal(window.getControl(0).tooltip, "str:1000");
		assert.equal(window.getControl(50).flags & ButtonFlags.NO_IMAGE, ButtonFlags.NO_IMAGE);
		assert.equal(window.getControl(51).text, "str:1403");
		closeContainerWindow();
		assert.equal(world.game.controlStatus, 16);
		assert.equal(views.MSGWIN.visible, true);
	} finally {
		closeContainerWindow(svc);
		bindContainer(null);
	}
});

test("Container.py IWD2 uses ten ground slots, five-column scrolling and the wider scroll range (Container.py:16–21, 23–50)", () => {
	const pileRefs = Array.from({ length: 12 }, (_, i) => `A${i}`);
	const packed = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [30 + i, `B${i}`]));
	const world = makeWorld({
		items: Object.fromEntries(
			[...pileRefs, ...Object.values(packed)].map((ref) => [ref, makeItem(ref)]),
		),
		pileRefs,
		packed,
	});
	const { svc, window } = makeContainerSvc(world, { gameType: "iwd2", withIcon: true });
	bindContainer(svc);
	try {
		openContainerWindow();
		assert.ok(window.getControl(9));
		assert.equal(window.getControl(10).variables.get("RightIndex").value, 0);
		assert.deepEqual(window.getControl(52).valueRange, [0, 1]);
		assert.deepEqual(window.getControl(53).valueRange, [0, 2]);
		assert.equal(window.getControl(54).state, ButtonState.PRESSED);
	} finally {
		closeContainerWindow(svc);
		bindContainer(null);
	}
});

test("LeaveContainer informs the core; the loop owns window close (Container.py:244–247)", () => {
	const world = makeWorld();
	const { svc } = makeContainerSvc(world);
	bindContainer(svc);
	try {
		leaveContainerAction();
		assert.equal(world.closeCalls, 1);
	} finally {
		bindContainer(null);
	}
});

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	event() {},
	once() {},
	getLevel: () => 0,
};
for (const [edition, install, env, gameType] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA", "bg2"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE", "bg2ee"],
])
	test(`boot ${edition} container access opens and closes the bound window through the game loop`, {
		skip: process.env[env] === "1" ? false : `set ${env}=1 to use local game data`,
	}, async (t) => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const GAME = gameFolder(`${install}/`);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(GAME),
			compression: nodeCompression,
			config: { gamePath: GAME },
			logger: quiet,
		});
		const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0601", logger: quiet });
		eng.cache.setSearchmap("AR0601", area.searchmap);
		await eng.cache.prefetchArea("AR0601");
		const map = eng.game.getMap("AR0601", true);
		map.actors.length = 0;
		map.Scripts.fill(null);
		const pc = eng.createPartyMember({ classId: 2, level: 7, name: "LOOTER" });
		pc.setPos(new Point(3666, 2878), true);
		map.addActor(pc, true);
		eng.game.joinParty(pc);
		eng.game.selectActor(pc, true, 1);
		const other = eng.createPartyMember({ classId: 2, level: 7, name: "OTHER" });
		const pile = map.getPile(pc.Pos);
		let opened = 0;
		let closed = 0;
		eng.onContainerOpen = () => opened++;
		eng.onContainerClose = () => closed++;

		const { svc, window } = makeContainerSvc({ gs: eng.guiScript }, { gameType });
		bindContainer(svc);
		t.after(() => {
			closeContainerWindow(svc);
			bindContainer(null);
		});
		eng.guiScript.setCurrentContainer(other, pile, true);
		assert.equal(eng.guiScript.getCurrentContainer(), null);
		assert.equal(opened, 0);
		eng.guiScript.setCurrentContainer(pc, pile, true);
		assert.equal(eng.guiScript.getCurrentContainer(), pile);
		assert.equal(opened, 1);
		eng.updateGameLoop();
		assert.ok(eng.control.getDialogueFlags() & DF_IN_CONTAINER);
		assert.equal(getContainerWindowState().window, window, "loop opens the bound container window");
		assert.equal(eng.guiScript.closeCurrentContainer(), 0);
		assert.equal(eng.guiScript.getCurrentContainer(), null);
		assert.equal(map.tileMap.getContainers().includes(pile), false, "empty pile cleaned on close");
		assert.equal(closed, 1);
		eng.updateGameLoop();
		assert.equal(eng.control.getDialogueFlags() & DF_IN_CONTAINER, 0);
		assert.equal(getContainerWindowState().window, null, "loop closes the bound container window");
		assert.equal(eng.guiScript.closeCurrentContainer(), -1);
	});
