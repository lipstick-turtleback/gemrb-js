// SPDX-License-Identifier: GPL-2.0-or-later
// Round 1054: the scripted loot window end-to-end through the REAL control
// chain. gui-container.test.js pins Container.py against fake controls; this
// file pins the wiring those fakes hide: an authored CHU pack is loaded by
// CHUImporter into a real Window anchored by CONTAINER_WINDOW_POS, its
// BUTTON/SCROLLBAR records become real Button/ScrollBar subviews, and a
// synthesized mouse press+release travels the full
// EventMgr → WindowManager → Window.dispatchEvent → subviewAt → Button.onMouseUp
// → doToggle → updateDictValue → performAction path that GemRB runs
// (EventMgr.cpp:381–531, WindowManager.cpp:399–474, Window.cpp:488–614,
// Button.cpp:631–645, Control.cpp:272–286). The handler then reads the value
// the control just pushed into the GUI dictionary and moves the item
// (Container.py:222–247 → GUIScript.cpp:739–779).

import assert from "node:assert/strict";
import test from "node:test";

import { AnimationFactory, CycleEntry } from "@gemrb-js/formats/core/AnimationFactory.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Item } from "@gemrb-js/formats/core/Item.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	log,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControlAction, controlActionKey, INVALID_VALUE } from "../src/core/GUI/Control.js";
import { EventMgr, GEM_MB, mouseDown } from "../src/core/GUI/EventMgr.js";
import { DF_IN_CONTAINER } from "../src/core/GUI/GameControlDefs.js";
import { setGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { CREItem, IE_INV_ITEM, Inventory, ieInventoryType, SLOT } from "../src/core/Inventory.js";
import { Container as AreaContainer, IE_CONTAINER_PILE } from "../src/core/Scriptable/Container.js";
import {
	bindContainer,
	CONTAINER_WINDOW_ID,
	closeContainerWindow,
	getContainerWindowState,
	openContainerWindow,
	setItemButton,
} from "../src/GUIScripts/Container.js";
import { SV_HEIGHT } from "../src/GUIScripts/GameCheck.js";
import { CHUImporter } from "../src/plugins/CHUImporter/CHUImporter.js";
import { getContainer } from "../src/plugins/GUIScript/GUIScript.js";
import { CHU_CONTROL, chuBytes } from "./helpers/chu-pack.js";

// ---------------------------------------------------------------------------
// the authored loot bar (Container.py assumes GUIW window 8)
// ---------------------------------------------------------------------------

const SCREEN = { w: 800, h: 600 };
const font = { LineHeight: 12 };
const WINDOW_W = 320;
const WINDOW_H = 90;
const SLOT_SIZE = 28;

/** Ground slots 0–5: three columns of two rows (Container.py:128 leftDiv). */
function groundXY(i) {
	return { x: 30 + (i % 3) * 32, y: 10 + Math.floor(i / 3) * 32 };
}

/** Backpack slots 10–13: two columns of two rows (Container.py:135). */
function backpackXY(i) {
	return { x: 170 + (i % 2) * 32, y: 10 + Math.floor(i / 2) * 32 };
}

/**
 * The CHU records Container.py needs: ground 0–5, the two scrollbars 52/53,
 * backpack 10–13, type 50, done 51, inventory icon 54 and the gold label
 * 0x10000036. Control 62 (the clock) is deliberately absent, so
 * `createClockButton(window.getControl(62))` no-ops instead of reaching for a
 * CGEAR BAM in CreateClockButton (Clock.py:10–28).
 * Every button is authored with `justification: 0`, i.e. no ButtonFlags —
 * the loot slots are plain push buttons, so `getDictOp()` stays `BitOp.SET`
 * (Button.h:83, Button.cpp:592–595).
 */
function lootBarRecords() {
	const controls = [];
	for (let i = 0; i < 6; i++) {
		const { x, y } = groundXY(i);
		controls.push({
			controlId: i,
			type: CHU_CONTROL.BUTTON,
			x,
			y,
			width: SLOT_SIZE,
			height: SLOT_SIZE,
			image: "BUTTON",
		});
	}
	// The two scrollbars (Container.py:128–135 OnScroll → RedrawContainerWindow).
	controls.push(
		{
			controlId: 52,
			type: CHU_CONTROL.SCROLLBAR,
			x: 10,
			y: 10,
			width: 12,
			height: 64,
			image: "SCROLL",
		},
		{
			controlId: 53,
			type: CHU_CONTROL.SCROLLBAR,
			x: 150,
			y: 10,
			width: 12,
			height: 64,
			image: "SCROLL",
		},
	);
	for (let i = 10; i <= 13; i++) {
		const { x, y } = backpackXY(i - 10);
		controls.push({
			controlId: i,
			type: CHU_CONTROL.BUTTON,
			x,
			y,
			width: SLOT_SIZE,
			height: SLOT_SIZE,
			image: "BUTTON",
		});
	}
	controls.push(
		{
			controlId: 50,
			type: CHU_CONTROL.BUTTON,
			x: 250,
			y: 10,
			width: 60,
			height: 20,
			image: "BUTTON",
		},
		{
			controlId: 51,
			type: CHU_CONTROL.BUTTON,
			x: 250,
			y: 60,
			width: 60,
			height: 20,
			image: "BUTTON",
		},
		{
			controlId: 54,
			type: CHU_CONTROL.BUTTON,
			x: 230,
			y: 10,
			width: 20,
			height: 20,
			image: "BUTTON",
		},
		{
			controlId: 0x10000036,
			type: CHU_CONTROL.LABEL,
			x: 230,
			y: 40,
			width: 80,
			height: 15,
			font: "NUMBER",
		},
		// The two encumbrance labels Container.py:186–191 looks up by
		// (0x10000000 | labelId) for BG2; updateContainerWindow feeds them.
		{
			controlId: 0x10000045,
			type: CHU_CONTROL.LABEL,
			x: 250,
			y: 40,
			width: 40,
			height: 15,
			font: "NUMBER",
		},
		{
			controlId: 0x10000046,
			type: CHU_CONTROL.LABEL,
			x: 290,
			y: 40,
			width: 40,
			height: 15,
			font: "NUMBER",
		},
	);
	return controls;
}

/**
 * A real BAM for the CHU image names: six frames, one cycle, so
 * CHUImporter::GetButton/GetScrollBar actually resolve their images
 * (CHUImporter.cpp:267–281, AnimationFactory.cpp:54–63) instead of silently
 * returning an imageless control.
 */
function makeAnimationFactory(ref, frameSize) {
	const frames = Array.from(
		{ length: 6 },
		() => new Sprite2D(new Region(0, 0, frameSize.w, frameSize.h)),
	);
	return new AnimationFactory(ref, frames, [new CycleEntry(6, 0)], [0, 1, 2, 3, 4, 5]);
}

// ---------------------------------------------------------------------------
// world + services
// ---------------------------------------------------------------------------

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

function applyFlags(value, flags, op) {
	if (op === BitOp.SET) return flags;
	if (op === BitOp.OR) return value | flags;
	if (op === BitOp.NAND) return value & ~flags;
	if (op === BitOp.AND) return value & flags;
	if (op === BitOp.XOR) return value ^ flags;
	return value;
}

/**
 * The world under the loot bar. Two things differ from gui-container.test.js
 * because real controls are in play now:
 * — the GUI dictionary is the installed single store (Interface.cpp:2014–2018),
 *   and `gs.getVar`/`setVar` read/write that same Map *without* coercing to a
 *   32-bit int, so INVALID_VALUE survives a round trip;
 * — `gameData.getAnySprite` returns a Sprite2D with a real `.Frame`, since
 *   `Button::SetPicture` reads `picture->Frame.GetWidth()` (Button.cpp:598–614).
 */
function makeWorld({ pileRefs = [], packed = {}, encumbrance = 90, maxEncumbrance = 100 } = {}) {
	Inventory.init();
	for (let slot = 30; slot <= 37; slot++) Inventory.setInventorySlot(slot);
	const vars = new Map();
	setGuiDictionary(vars);
	const sounds = [];
	const containr = {
		getRowName: () => "row0",
		queryField: (_row, field) => (field === "BAM" ? "BUTTON" : "*"),
	};
	const sprites = new Map();
	const spriteFor = (ref) => {
		let sprite = sprites.get(ref);
		if (!sprite) {
			sprite = Object.assign(new Sprite2D(new Region(0, 0, 20, 20)), { resRef: ref });
			sprites.set(ref, sprite);
		}
		return sprite;
	};
	const bamFactory = makeAnimationFactory("BUTTON", { w: 20, h: 20 });
	const gameData = {
		GoldResRef: "MISC07",
		getItem: (ref) => (ref ? makeItem(ref) : null),
		freeItem: () => {},
		getAnySprite: (ref) => (ref ? spriteFor(ref) : null),
		getBAMSprite: () => null,
		getFactoryResource: (ref) => (ref === "BUTTON" ? bamFactory : null),
		getItemSound: (type, animation, column) => ({ sound: `item:${type}:${animation}:${column}` }),
		loadTable: (name) => (name === "containr" ? containr : null),
	};
	const inventory = new Inventory();
	inventory.InventoryType = ieInventoryType.CREATURE;
	inventory.setSlotCount(39);
	for (const [slot, ref] of Object.entries(packed)) {
		inventory.Slots[Number(slot)] = makeSlot(ref);
	}
	const pile = new AreaContainer({ gameData });
	pile.containerType = IE_CONTAINER_PILE;
	for (const ref of pileRefs) pile.addItem(makeSlot(ref));
	const map = { getPile: () => pile };
	const pc = {
		Pos: new Point(640, 320),
		inventory,
		getCurrentArea: () => map,
		getScriptName: () => "PC",
		getStat: (stat) => (stat === IE.IE_ENCUMBRANCE ? encumbrance : 0),
		getMaxEncumbrance: () => maxEncumbrance,
		reinitQuickSlots() {},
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
	// boot.js's containerAccess ({ container, open }): Interface::UseContainer /
	// CurrentContainer, which the GUI-behaviour loop reads every tick.
	const containerAccess = { container: pile, open: true };
	const gs = {
		gameData,
		// Interface::CanUseItemType (UpdateInventorySlot's overlay law): usable here
		itemTypes: { canUseItemType: () => 1, checkItemType: () => false },
		getGame: () => game,
		// Interface.cpp:3475–3499 GetContainer / GUIScript's current container.
		getCurrentContainer: () => (containerAccess.open ? containerAccess.container : null),
		// Interface::CloseCurrentContainer: UseContainer = false, the access is
		// dropped; the window itself is closed by the next GUI-behaviour tick.
		closeCurrentContainer: () => {
			if (!containerAccess?.container || !containerAccess.open) return -1;
			containerAccess.open = false;
			return 0;
		},
		hasFeature: () => false,
		playSound: (sound) => sounds.push(sound),
		getString: (ref) => `str:${ref}`,
		// core->GetDictionary() (Interface.cpp:2014–2018): the very Map the
		// controls write into, read back un-coerced.
		getVar: (name) => (vars.has(name) ? vars.get(name) : null),
		setVar: (name, value) => vars.set(name, value),
	};
	return { gs, game, gameData, pc, pile, inventory, vars, sounds, containerAccess };
}

// The scripting alias table is process-global (GUIScriptInterface.cpp), so each
// session names its CHU pack freshly; otherwise a window from an earlier test
// answers the (pack, 8) alias lookup.
let packSeq = 0;

/**
 * Open a real loot window: WindowManager.loadWindow → CHUImporter
 * (WindowManager.cpp:87–100, CHUImporter.cpp:377–475), then Container.py's
 * OpenContainerWindow over it. `svc.loadWindow` hands the request to the
 * manager exactly like the host does (boot.js's GUI-script services), and
 * SV_HEIGHT stays below 768 so the BG2 high-res resize is not taken
 * (Container.py:119–124).
 */
function makeSession({ gameType = "bg2", pileRefs = [], packed = {} } = {}) {
	// Container.py:16–21 keeps the open window in module state; close a leftover
	// from a previous test before opening the next one.
	if (getContainerWindowState().window) closeContainerWindow();

	const world = makeWorld({ pileRefs, packed });
	packSeq += 1;
	const pack = `PACK_C${packSeq}`;
	const records = lootBarRecords();
	const bytes = new Map([
		[
			pack,
			chuBytes({
				windows: [
					{
						windowId: CONTAINER_WINDOW_ID,
						x: 80,
						y: 510,
						width: WINDOW_W,
						height: WINDOW_H,
						controlCount: records.length,
						firstControlIndex: 0,
					},
				],
				controls: records,
			}),
		],
	]);
	const scrollFactory = makeAnimationFactory("SCROLL", { w: 12, h: 10 });
	const buttonFactory = makeAnimationFactory("BUTTON", { w: SLOT_SIZE, h: SLOT_SIZE });
	const clock = { ms: 0 };
	const services = {
		getScreenSize: () => SCREEN,
		getMilliseconds: () => clock.ms,
		getBytes: (ref) => bytes.get(ref) ?? null,
		getString: (ref) => `str:${ref}`,
		getFont: () => font,
		getButtonFont: () => font,
		// CHUImporter::GetButton hands back a button only when its BAM loaded
		// (CHUImporter.cpp:88–93), so both authored image names must be served.
		getAnimationFactory: (ref) =>
			ref === "SCROLL" ? scrollFactory : ref === "BUTTON" ? buttonFactory : null,
		hasFeature: () => false,
	};
	const manager = new WindowManager(services);
	// The host seam: a real CHUImporter feeds window creation (WindowManager.cpp:87–100).
	manager.setGUIFactory(new CHUImporter(services));
	const events = new EventMgr({
		windowManager: manager,
		getMilliseconds: () => clock.ms,
	});
	// WindowManager.h:76 — the manager dispatches through the event source.
	manager.setEventMgr(events);

	const views = {
		MSGWIN: {
			visible: true,
			setVisible(v) {
				this.visible = v;
			},
		},
		ACTWIN: {
			visible: true,
			setVisible(v) {
				this.visible = v;
			},
		},
		OPTWIN: {
			focused: false,
			focus() {
				this.focused = true;
			},
		},
		PORTWIN: {
			focused: false,
			focus() {
				this.focused = true;
			},
		},
	};
	const svc = {
		gs: world.gs,
		gameType,
		getWindowPack: () => pack,
		loadWindow: (id, ref, pos) => manager.loadWindow(id, ref, pos),
		getView: (name) => views[name] ?? null,
		getSystemVariable: (id) => (id === SV_HEIGHT ? SCREEN.h : SCREEN.w),
		getFont: () => font,
		getString: (ref) => `str:${ref}`,
		playSound: (sound) => world.sounds.push(sound),
	};
	// Interface.cpp:1962–1976 (boot/effect-context.js:91–103): the GUI-behaviour loop runs
	// OpenContainerWindow on the tick DF_IN_CONTAINER is raised, and
	// CloseContainerWindow once the container or UseContainer is gone. The
	// harness drives that same step instead of calling the scripts directly.
	const dialogueFlags = { value: 0 };
	const handleContainerBehaviour = () => {
		if (world.containerAccess?.container && world.containerAccess.open) {
			if (!(dialogueFlags.value & DF_IN_CONTAINER)) {
				dialogueFlags.value |= DF_IN_CONTAINER;
				openContainerWindow(svc);
			}
		} else if (dialogueFlags.value & DF_IN_CONTAINER) {
			dialogueFlags.value &= ~DF_IN_CONTAINER;
			closeContainerWindow(svc);
		}
	};
	// The Container handlers take no arguments and fall back to the bound
	// service (Container.py handlers use the module-level window), so the
	// binding must exist before any click is dispatched.
	bindContainer(svc);
	handleContainerBehaviour();
	const window = getContainerWindowState().window;
	assert.ok(window, "OpenContainerWindow loaded the CHU loot window");
	// The CHU records really became the control types Container.py expects.
	assert.ok(window.getControl(0) instanceof Button, "ground slot is a Button");
	assert.ok(window.getControl(52) instanceof ScrollBar, "left bar is a ScrollBar");
	return {
		...world,
		manager,
		events,
		svc,
		window,
		clock,
		views,
		pack,
		dialogueFlags,
		handleContainerBehaviour,
		// Leave the container and let the behaviour loop close its window — the
		// same teardown the engine performs (Interface.cpp:1962–1976).
		close() {
			world.containerAccess.open = false;
			world.containerAccess.container = null;
			handleContainerBehaviour();
			return null;
		},
	};
}

/**
 * Press + release at the center of `control`, entering through the EventMgr so
 * the press bookkeeping (mouseButtonFlags, the repeat counter) is upstream's
 * own (EventMgr.cpp:243–282). `Control.repeatDelay` is 0 (Control.cpp:34–96),
 * so the press alone never acts: the action fires on the release
 * (Control.cpp:272–286).
 */
function clickControl(session, control, { button = GEM_MB.ACTION, mod = 0 } = {}) {
	const win = session.window;
	// Event positions are screen-space; Window::DispatchEvent converts once
	// (Window.cpp:518) and the control frames are window-local.
	const pos = new Point(
		win.frame.x + control.frame.x + Math.trunc(control.frame.w / 2),
		win.frame.y + control.frame.y + Math.trunc(control.frame.h / 2),
	);
	const down = EventMgr.createMouseBtnEvent(pos, button, true, mod);
	assert.ok(session.events.dispatchEvent(down), "the press reached a window");
	const up = EventMgr.createMouseBtnEvent(pos, button, false, mod);
	session.events.dispatchEvent(up);
	return { down, up };
}

function inventoryRefs(inventory) {
	return inventory.Slots.filter(Boolean).map((slot) => slot.ItemResRef);
}

// ---------------------------------------------------------------------------
// tests
// ---------------------------------------------------------------------------

test("the CHU records became the control types Container.py expects (CHUImporter.cpp:455–468)", () => {
	const session = makeSession({ pileRefs: ["A"] });
	const win = session.window;
	// The authored ids resolve through Window.controls (Window.js:286–293) even
	// though a label hung on a button registers no scripting alias.
	assert.ok(win.getControl(0) instanceof Button, "ground slot 0");
	assert.ok(win.getControl(10) instanceof Button, "backpack slot 10");
	assert.ok(win.getControl(51) instanceof Button, "done button");
	assert.ok(win.getControl(52) instanceof ScrollBar, "left bar");
	assert.ok(win.getControl(53) instanceof ScrollBar, "right bar");
	// InventoryCommon.py:1154–1184 then writes the two encumbrance labels; a
	// missing one logs "Missing encumbrance label" (rule 12), so assert the text.
	const value = win.getControl(0x10000045);
	const max = win.getControl(0x10000046);
	assert.ok(value instanceof Label, "the value label came from the CHU");
	assert.ok(max instanceof Label, "the maximum label came from the CHU");
	assert.equal(value.queryText(), "90:");
	assert.equal(max.queryText(), "100:");
	// Container.py:36 writes the party gold into the third label.
	assert.equal(win.getControl(0x10000036)?.queryText(), "123");
	session.close();
});

test("clicking a full ground slot takes that pile slot into the backpack (Container.py:222–247)", () => {
	const refs = ["A", "B", "C", "D", "E", "F", "G", "H"];
	const session = makeSession({ pileRefs: refs });
	// CONTAINER_WINDOW_POS = Bottom|Hmid anchors the authored 320×90 bar
	// (Window.cpp:262–280), and the load turned AlphaChannel on (GUIScript.cpp:525–527).
	assert.equal(session.window.frame.x, Math.trunc(SCREEN.w / 2) - Math.trunc(WINDOW_W / 2));
	assert.equal(session.window.frame.y, SCREEN.h - WINDOW_H);

	// Slot 2, not slot 0: the move must follow the value the control carries.
	// The dictionary cannot be inspected for it afterwards: RedrawContainerWindow
	// rebinds all six slots (Container.py:63–70) and every bind writes the
	// dictionary (Control.cpp:179–192 → UpdateDictValue), so the last bound slot
	// owns "LeftIndex" once the redraw is over.
	assert.equal(session.vars.get("LeftIndex"), 5, "the last bound slot owns the variable");
	const before = getContainer(session.gs);
	assert.deepEqual(before, { Type: IE_CONTAINER_PILE, ItemCount: 8 });
	clickControl(session, session.window.getControl(2));

	assert.deepEqual(getContainer(session.gs), { Type: IE_CONTAINER_PILE, ItemCount: 7 });
	// The third pile slot landed in the backpack, so the handler really read 2 —
	// written into the dictionary by DoToggle before the action ran
	// (Button.cpp:592–595 → Control.cpp:148–177).
	assert.deepEqual(inventoryRefs(session.inventory), ["C"]);
	assert.equal(session.vars.get("LeftIndex"), 5, "the redraw re-bound the variable");
	// The update repainted the slot with the item that scrolled up into it.
	assert.equal(session.window.getControl(2).picture?.resRef, "DI");
	// No scroll happened: the bar stays on row 0.
	assert.equal(session.vars.get("LeftTopIndex"), 0);
	session.close();
});

test("an empty ground slot keeps its click handler but moves nothing, because LeftIndex is None (Container.py:264–266)", () => {
	const session = makeSession({ pileRefs: ["A", "B"] });
	const empty = session.window.getControl(5);
	// Container.py:96–98 binds the empty slot to INVALID_VALUE and leaves the
	// OnPress from OpenContainerWindow in place (the redraw never clears it).
	assert.equal(empty.getValue(), INVALID_VALUE);
	assert.ok(empty.supportsAction(ControlAction.Click));

	clickControl(session, empty);
	// takeItemContainer refuses: leftIndex >= container.ItemCount.
	assert.deepEqual(getContainer(session.gs), { Type: IE_CONTAINER_PILE, ItemCount: 2 });
	assert.deepEqual(inventoryRefs(session.inventory), []);
	assert.equal(session.vars.get("LeftIndex"), INVALID_VALUE);
	session.close();
});

test("the left scrollbar drives LeftTopIndex and redraws in column units (Container.py:128, 52–105)", () => {
	const refs = ["A", "B", "C", "D", "E", "F", "G", "H"];
	const session = makeSession({ pileRefs: refs });
	const bar = session.window.getControl(52);
	// updateContainerWindow bound the bar with the row range (Container.py:128):
	// floor((8 − 6 + 3 − 1) / 3) = 1 extra row.
	assert.deepEqual(bar.frame, new Region(10, 10, 12, 64));
	assert.equal(bar.getValue(), 0);

	bar.setValue(1);
	assert.equal(session.vars.get("LeftTopIndex"), 1, "the scrollbar wrote its dict variable");
	// Redraw scrolled by leftDiv = 3 (Container.py:62).
	assert.equal(session.window.getControl(0).getValue(), 3);
	assert.equal(session.window.getControl(0).picture?.resRef, "DI");
	assert.equal(session.window.getControl(3).getValue(), 6);
	assert.equal(session.window.getControl(3).picture?.resRef, "GI");
	assert.equal(session.window.getControl(5).getValue(), INVALID_VALUE);

	// A click now takes the *scrolled* index: the control carries 3, and
	// DoToggle pushes it into "LeftIndex" for the duration of the handler
	// (Button.cpp:592–595). The dictionary afterwards belongs to the redraw.
	assert.equal(session.window.getControl(0).getValue(), 3);
	clickControl(session, session.window.getControl(0));
	assert.deepEqual(inventoryRefs(session.inventory), ["D"], "the scrolled slot moved");
	assert.deepEqual(getContainer(session.gs), { Type: IE_CONTAINER_PILE, ItemCount: 7 });
	// The post-move redraw shifts the visible rows up by one item; the scroll
	// position itself is kept (Container.py:52–105 redraws from LeftTopIndex).
	assert.equal(session.window.getControl(0).picture?.resRef, "EI");
	assert.equal(session.window.getControl(3).picture?.resRef, "HI");
	assert.equal(session.window.getControl(5).getValue(), INVALID_VALUE);

	// Releasing/setting the same value changes nothing (Control.cpp:144–153).
	bar.setValue(1);
	assert.deepEqual(inventoryRefs(session.inventory), ["D"]);
	assert.deepEqual(getContainer(session.gs), { Type: IE_CONTAINER_PILE, ItemCount: 7 });
	session.close();
});

test("clicking a backpack slot puts the item back into the pile (Container.py:135, 249–272)", () => {
	const session = makeSession({ pileRefs: ["X"], packed: { 30: "A" } });
	const backpack = session.window.getControl(10);
	// The first occupied inventory slot (Container.py:135 getSlots).
	assert.equal(backpack.picture?.resRef, "AI");
	// Only one of the four backpack slots is filled, so the redraw bound this one
	// to 0 and the other three to INVALID_VALUE — the last bind owns the variable.
	assert.equal(backpack.getValue(), 0);
	assert.equal(session.vars.get("RightIndex"), INVALID_VALUE);

	clickControl(session, backpack);
	assert.deepEqual(inventoryRefs(session.inventory), []);
	assert.deepEqual(getContainer(session.gs), { Type: IE_CONTAINER_PILE, ItemCount: 2 });
	// The pile received the item the PC held.
	assert.equal(session.pile.inventory.getSlotItem(1)?.ItemResRef, "A");
	session.close();
});

test("a second press inside the double-click window still fires the single click (Control.cpp:279–286)", () => {
	const session = makeSession({ pileRefs: ["A", "B"] });
	const slot = session.window.getControl(0);

	const first = clickControl(session, slot);
	assert.equal(first.down.repeats, 1);
	assert.equal(first.up.repeats, 1);

	// Advance the shared clock inside EventMgr.DCDelay (EventMgr.cpp:47–48), so
	// the counter reaches 2; Control.onMouseUp must fall back to the plain
	// single-click key instead of looking for a DoubleClick handler.
	session.clock.ms = 100;
	const second = clickControl(session, slot);
	assert.equal(second.down.repeats, 2, "the EventMgr counted a double press");
	assert.equal(second.up.repeats, 2);
	assert.ok(!slot.supportsAction(ControlAction.DoubleClick), "no double-click handler bound");

	assert.deepEqual(inventoryRefs(session.inventory), ["A", "B"]);
	assert.deepEqual(getContainer(session.gs), { Type: IE_CONTAINER_PILE, ItemCount: 0 });
	session.close();
});

test("a release without a press dispatches nothing, and closing the window stops delivery (WindowManager.cpp:407–417)", () => {
	const session = makeSession({ pileRefs: ["A", "B"] });
	const slot = session.window.getControl(0);
	const win = session.window;
	const pos = new Point(
		win.frame.x + slot.frame.x + Math.trunc(slot.frame.w / 2),
		win.frame.y + slot.frame.y + Math.trunc(slot.frame.h / 2),
	);
	// No preceding press: EventMgr::MouseDown() is false and there is no
	// trackingWin, so the release is dropped upstream's way.
	const orphan = EventMgr.createMouseBtnEvent(pos, GEM_MB.ACTION, false);
	assert.equal(session.events.dispatchEvent(orphan), false);
	assert.deepEqual(inventoryRefs(session.inventory), []);

	// The done button's handler is LeaveContainer (Container.py:246–247): it only
	// tells the core to drop the container (Interface::CloseCurrentContainer sets
	// UseContainer = false); the window itself goes on the next GUI-behaviour
	// tick (Interface.cpp:1968–1972).
	clickControl(session, session.window.getControl(51));
	assert.equal(session.containerAccess.open, false, "UseContainer went false");
	assert.equal(getContainerWindowState().window, win, "the window is still open");
	assert.ok(win.isVisible());
	session.handleContainerBehaviour();
	assert.equal(getContainerWindowState().window, null, "CloseContainerWindow ran");
	assert.deepEqual(session.manager.windows, [], "the closed loot window left the manager stack");
	assert.equal(mouseDown(), false, "the done-button release cleared mouse bookkeeping");
	// Window::Close ordered the bar back and hid it (Window.cpp:27–46), so a
	// later click can no longer reach it. NextEventWindow falls back to the game
	// window when no CHU window is under the pointer (WindowManager.cpp:457–461).
	const press = EventMgr.createMouseBtnEvent(pos, GEM_MB.ACTION, true);
	assert.equal(session.events.dispatchEvent(press), true, "the game window takes the press");
	// The fallback target consumes the event but does NOT become the tracking
	// window: upstream sets trackingWin only for a *visible* screen-event target
	// (WindowManager.cpp:459–464 `if (event.isScreen && target->IsVisible())`), and
	// gameWin is created Invisible (WindowManager.cpp:57–59:
	// `SetFlags(Windowless | View::Invisible)`). Asserting identity with gameWin
	// here was a harness bug — and a memory bomb, because the failed assertion
	// compares two whole engine object graphs.
	assert.equal(
		session.manager.trackingWin,
		null,
		"an invisible game window is never the tracking window",
	);
	session.events.dispatchEvent(EventMgr.createMouseBtnEvent(pos, GEM_MB.ACTION, false));
	assert.equal(mouseDown(), false, "the press bookkeeping was released");
	assert.deepEqual(inventoryRefs(session.inventory), []);
	session.close();
});

test("PST right-press is keyed on GEM_MB_MENU, not the default click (GUIClasses.py:269–273)", () => {
	const session = makeSession({ pileRefs: ["A"], gameType: "pst" });
	const win = session.window;
	// A loose button parented into the open window so the release hit-tests
	// through the real chain; setItemButton is called directly because the
	// redraw path always passes null for the right-press handler
	// (Container.py:88–96 — only OpenContainerWindow-era PST slots get one).
	const button = new Button(new Region(210, 74, 12, 12));
	win.addSubviewInFrontOfView(button);
	const slot = makeSlot("A");
	const fired = [];
	const press = () => fired.push("press");
	const rightPress = () => fired.push("rightPress");
	setItemButton(session.svc, button, slot, press, rightPress);

	// Both packed keys are present: (Click,0,ACTION,1) and (Click,0,MENU,1).
	const left = controlActionKey(ControlAction.Click, 0, GEM_MB.ACTION, 1);
	const right = controlActionKey(ControlAction.Click, 0, GEM_MB.MENU, 1);
	assert.ok(button.actions.has(left), "the left-click action is the default key");
	assert.ok(button.actions.has(right), "the right-press action is its own key");
	assert.equal(button.actions.get(left), press);
	assert.equal(button.actions.get(right), rightPress);

	clickControl(session, button, { button: GEM_MB.MENU });
	assert.deepEqual(fired, ["rightPress"]);
	fired.length = 0;
	clickControl(session, button);
	assert.deepEqual(fired, ["press"]);

	// An empty PST slot unbinds both handlers (Container.py:96–98).
	setItemButton(session.svc, button, null, press, rightPress);
	assert.equal(button.supportsAction(ControlAction.Click), false);
	assert.equal(button.supportsAction(ControlAction.RightClick), false);
	fired.length = 0;
	clickControl(session, button);
	clickControl(session, button, { button: GEM_MB.MENU });
	assert.deepEqual(fired, []);
	session.close();
});

test("the whole open-and-click cycle logs no refusal at all (rule 12)", () => {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(message) {
			lines.push(message);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	let session = null;
	let probeSeen = false;
	try {
		// Positive control first: the faithful Log()/logMsg pipeline must reach
		// this writer at all, otherwise an empty offender list means nothing.
		log(LogLevel.WARNING, "test-harness", "capture probe");
		session = makeSession({ pileRefs: ["A", "B", "C", "D"] });
		clickControl(session, session.window.getControl(1));
		probeSeen = lines.some((m) => m.message.includes("capture probe"));
	} finally {
		setMainLogLevel(previous);
		if (session) session.close();
	}
	assert.ok(probeSeen, "the writer really sees faithful Log() lines");
	// A mis-wired action selector (Control.js's "Unknown control action
	// selector"), an unloadable BAM (CHUImporter.cpp:88–93), a refused window
	// pack or an unsupported CHU control type would all surface here as ERROR.
	// The tolerated lines are the ScrollView ctor's missing-SBGLOB ERROR for the
	// WindowManager's game window and the container window (WindowManager.cpp:57–59;
	// this harness runs no Main.py:44–50, so the global template is never
	// registered) — the exact FIXME noise upstream logs at ScrollView.cpp:114–118.
	const PRE_SBGLOB = /Unable to add scrollbars: missing default scrollbar template\./;
	const errors = lines.filter((m) => m.level <= LogLevel.ERROR && !PRE_SBGLOB.test(m.message));
	assert.deepEqual(
		errors.map((m) => `${m.owner}: ${m.message}`),
		[],
	);
});
