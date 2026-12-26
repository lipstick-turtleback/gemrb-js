// r1893 — the inventory window's refresh/init handlers (bg2/GUIINV.py) and the paperdoll
// stance suffix (PaperDoll.py). What this round closed:
//
//   * `PaperDoll.StanceAnim` did not exist in the port at all, so `GetActorPaperDoll`'s
//     demo arm (`PaperDoll.py:80–83`) was missing and the demo pack could never name a
//     doll. The suffix now lives in PaperDoll.js and the game pack installs it on import
//     (`bg2/GUIINV.py:22`), exactly as upstream.
//   * `RefreshInventoryWindow` re-sets the two hp tooltips (`:170`, `:176`); the port set
//     them in `InitInventoryWindow` only (`:77`, `:81`).
//
// The rest pins what was ported but unpinned: the ground slot states and press handlers
// (`:196–221`), the armour-class / hp / gold / colour-swap labels (`:164–188`), the dead
// and unselectable arms (`:191–193`, `:224`), the scrollbar clamp (`:107–116`) and the
// init bindings (`:30–100`).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, toggleLogging } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { WindowAction } from "../src/core/GUI/Window.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import {
	initInventoryWindow,
	refreshInventoryWindow,
	updateInventoryWindow,
} from "../src/GUIScripts/GUIINV.js";
import { getActorPaperDoll, getStanceAnim, setStanceAnim } from "../src/GUIScripts/PaperDoll.js";

/* ---------------------------------------------------------------- paperdoll --- */

function dollHarness({ demo = false } = {}) {
	const looks = [];
	const pdolls = {
		getRowIndex: () => 0,
		getColumnIndex: (name) => (String(name).startsWith("LEVEL") ? 0 : -1),
		queryField: () => "CPLM1",
	};
	const svc = {
		isGemRBDemo: demo,
		isIWD2: false,
		hasResource: () => true,
		gs: { gameData: { loadTable: (name) => (name === "pdolls" ? pdolls : null) } },
	};
	const pc = {
		getStat: (stat) => {
			looks.push(stat);
			if (stat === IE.IE_ANIMATION_ID) return 0x6000;
			if (stat === IE.IE_ARMOR_TYPE) return 2;
			return 0;
		},
		// GemRB.GetAvatarsValue (GUIScript.cpp:9769–9785).
		getAnims: () => ({ getArmourLevel: (level) => `AVATAR${level}` }),
		services: { getAvatarStruct: () => ({ getArmourLevel: (level) => `AVATAR${level}` }) },
	};
	return { svc, pc, looks };
}

test("GetActorPaperDoll's demo arm appends StanceAnim (:80–83)", () => {
	setStanceAnim("WK");
	const h = dollHarness({ demo: true });
	assert.equal(getActorPaperDoll(h.svc, h.pc), "AVATAR2WK");
	// The demo arm reads the armour TYPE (GetPlayerStat(pc, IE_ARMOR_TYPE)), not pdolls.
	assert.ok(h.looks.includes(IE.IE_ARMOR_TYPE));
	setStanceAnim("");
});

test("GetActorPaperDoll0 never appends StanceAnim, even when the pack set it (:117–141)", () => {
	setStanceAnim("G11");
	const h = dollHarness({ demo: false });
	assert.equal(getActorPaperDoll(h.svc, h.pc), "CPLM1", "the BG2 doll keeps its bare resref");
	assert.equal(getStanceAnim(), "G11", "the suffix is installed, just not used here");
	setStanceAnim("");
});

/* ------------------------------------------------------------- GUIINV window --- */

/** A control that records state/text/tooltip/value and the handlers bound to it. */
function fakeControl(id) {
	return {
		id,
		text: "",
		state: null,
		value: undefined,
		tooltip: "",
		frame: { x: 0, y: 0, w: 10, h: 10 },
		actions: new Map(),
		subviews: [],
		setText(t) {
			this.text = t;
		},
		setState(s) {
			this.state = s;
		},
		setValue(v) {
			this.value = v;
		},
		setTooltip(t) {
			this.tooltip = t;
		},
		setAction(type, fn) {
			this.actions.set(type, fn);
		},
		setFlags() {},
		markDirty() {},
		setBorder() {},
		setAnchor() {},
		enableBorder() {},
		setColor() {},
		setSize() {},
		makeDefault() {
			return this;
		},
		makeEscape() {
			return this;
		},
		setActionInterval() {},
		setSprites() {},
		pictures: [],
		setPicture(picture) {
			this.pictures.push(picture);
		},
		images: [],
		setImage(state, frame) {
			this.images.push([state, frame]);
		},
		stackPicture() {},
		clearPictureList() {},
		addSubview(view) {
			this.subviews.push(view);
		},
		// Scripting alias registration (GUIScriptInterface.cpp): record and accept.
		assignScriptingRef(controlId, group) {
			this.alias = [group, controlId];
			return { getObject: () => this, removeScriptingRef() {} };
		},
	};
}

/** The ITM view UpdateInventorySlot asks for (name/desc/icon/…). */
const fakeItem = {
	ItemIcon: "ISW1H01",
	AnimationType: "",
	MaxStackAmount: 1,
	ItemType: 0,
	extHeaders: [],
	ItemExcl: 0,
	getItemName: () => "Long Sword",
	getItemDesc: () => "A sword.",
	getExtHeader: () => null,
	getWeaponHeader: () => null,
};

function windowHarness({
	ee = true,
	dead = false,
	selectable = true,
	ground = 2,
	items = null,
} = {}) {
	// GetContainerItem never null-checks the CREItem it reads (GUIScript.cpp:6815–6848), so a
	// hole must be modelled as out-of-range: by default every counted pile slot is occupied.
	const occupied = items ?? ground;
	const controls = new Map();
	const disabled = [];
	const closes = [];
	const binds = [];
	const window = {
		getControl: (id) => controls.get(id) ?? null,
		setDisabled: (value) => disabled.push(value),
		setEventHandler: (action, fn) => {
			if (action === WindowAction.Closed) closes.push(fn);
		},
	};
	const strings = [];
	const containerReads = [];
	const svc = {
		isEE: ee,
		// The GUI variable dictionary through the upstream binding only (bg2/GUIINV.py:100,115,195
		// are GemRB.SetVar/GetVar). `vars` is a throwing getter: the port's invented facade bag
		// must never come back (r2087, FA-48).
		get vars() {
			throw new Error("GUIINV must use SetVar/GetVar, not a facade vars bag");
		},
		dict: new Map(),
		SetVar(k, v) {
			svc.dict.set(k, v);
		},
		GetVar(k) {
			return svc.dict.has(k) ? svc.dict.get(k) : null;
		},
		GameGetSelectedPCSingle: () => pc,
		// InventoryCommon.py:756 — `Window = GemRB.GetView ("WIN_INV")`. A facade
		// `getWindow` is an invented name (r2088/FA-50), so reading it must be fatal.
		get getWindow() {
			throw new Error("UpdateSlot must read the WIN_INV view alias, not svc.getWindow");
		},
		getString: (ref) => `<${ref}>`,
		getFont: () => ({ name: "NUMBER" }),
		gameData: { getMiscRule: () => 0, freeItem: () => {}, getItemSound: () => null },
		GetCombatDetails: null,
		gs: {
			getVar: () => 0,
			gameData: {
				getItemSound: () => null,
				freeItem: () => {},
				getMiscRule: () => 0,
				loadTable: () => null,
				getFactoryResource: () => ({ getCycleSize: () => 5, getFrame: () => ({ frame: "bam" }) }),
				getAnySprite: (ref) => ({ ref, Frame: { x: 0, y: 0, w: 10, h: 10 } }),
				getItem: () => fakeItem,
			},
			game: { partyGold: 1234 },
			getString: (ref) => `<${ref}>`,
			displaymsg: { displayStringRef: (ref) => strings.push(ref) },
			itemTypes: { canUseItemType: () => 0, checkItemType: () => false },
			getGame: () => svc.gs.game,
			getContainer: (...args) => {
				containerReads.push(args);
				return { ItemCount: ground };
			},
		},
	};
	const pileItems = Array.from({ length: occupied }, () => ({
		ItemResRef: "SW1H01",
		Usages: [1, 0, 0],
		Flags: 0,
	}));
	const pile = {
		addItem: () => 2,
		inventory: {
			getSlotCount: () => ground,
			getSlotItem: (i) => pileItems[i] ?? null,
		},
	};
	const slots = Array.from({ length: 6 }, () => ({}));
	const slotTable = {
		slots,
		querySlot: (i) => i,
		querySlotType: () => 0x8000, // SLOT.INVENTORY
		querySlotEffects: () => 0,
		querySlotID: (i) => (i === -1 ? 0 : 30 + i),
		querySlotTip: () => 7,
		querySlotFlags: () => 0,
		querySlotResRef: () => "SW1H01",
	};
	svc.gs.getGame = () => ({ slotTable, partyGold: 1234, getSelectedPCSingle: () => pc });
	const pc = {
		InParty: 1,
		Pos: { x: 0, y: 0 },
		getScriptName: () => "PC1",
		getName: () => "CHARNAME",
		getShortName: () => "CHARNAME",
		getStat: (stat) => {
			if (stat === IE.IE_TITLE1) return 7000;
			if (stat === IE.IE_HITPOINTS) return 44;
			if (stat === IE.IE_MAXHITPOINTS) return 55;
			if (stat === IE.IE_ARMORCLASS) return 3;
			if (stat === IE.IE_STATE_ID) return dead ? IE.STATE_DEAD : 0;
			if (stat === IE.IE_ENCUMBRANCE) return 40;
			if (stat === IE.IE_ANIMATION_ID) return 0x6000;
			return 0;
		},
		getBase: (stat) => {
			binds.push(["getBase", stat]);
			return stat === IE.IE_MAJOR_COLOR ? 0x1ff : 0x22;
		},
		getMaxEncumbrance: () => 80,
		// The slot law (GetSlotItem/DropDraggedItem) reads the actor's inventory.
		inventory: {
			getSlotItem: () => null,
			getEquipExclusion: () => 0,
			getUsedWeapon: () => ({ item: null }),
			addSlotItem: () => 2,
			whyCantEquip: () => 0,
			unEquipItem: () => true,
			removeItem: () => null,
		},
		validTarget: () => selectable,
		// The ground pile: `ground` items in the container, `items` of them occupied.
		getCurrentArea: () => ({ getPile: () => pile }),
	};
	svc.gameData = svc.gs.gameData;
	// bg2/GUIINV.py:27 — `Window.AddAlias("WIN_INV")`: the alias is how every other module
	// reaches the inventory page (InventoryCommon.py:756), so the harness registers it the
	// same way the window itself does. The window is a plain object here, so it carries the
	// one View method the alias needs.
	window.removeScriptingRef = (ref) => ScriptEngine.unregisterScriptingRef(ref);
	window.assignScriptingRef = (id, group) => {
		const ref = {
			Id: id,
			scriptingGroup: () => group,
			getObject: () => window,
			removeScriptingRef: (self) => ScriptEngine.unregisterScriptingRef(self),
		};
		return ScriptEngine.registerScriptingRef(ref) ? ref : null;
	};
	// A previous harness in this file may still own the group; the registry is process-global
	// (ScriptEngine.GUIDict), so the fake clears it before aliasing itself.
	ScriptEngine.GUIDict.delete("win_inv");
	viewAddAlias(window, "WIN_INV", 0, true);
	return {
		svc,
		window,
		controls,
		disabled,
		closes,
		binds,
		strings,
		containerReads,
		pc,
		addControl(id) {
			const control = fakeControl(id);
			controls.set(id, control);
			return control;
		},
	};
}

/** Every control id RefreshInventoryWindow touches, so nothing silently no-ops. */
function populate(h, groundSlots = 8) {
	for (const id of [
		0x10000032, 0x10000042, 0x10000043, 0x10000044, 0x10000038, 0x10000039, 0x1000003a, 0x10000040,
		62, 63,
	])
		h.addControl(id);
	for (let i = 0; i < groundSlots; i++) h.addControl(i + 68);
}

test("RefreshInventoryWindow labels, tooltips, gold and the BASE-stat swatches (:164–188)", () => {
	const h = windowHarness();
	populate(h);
	refreshInventoryWindow(h.window, h.svc);
	const get = (id) => h.controls.get(id);
	assert.equal(get(0x10000032).text, "CHARNAME");
	assert.equal(get(0x10000042).text, "<7000>", "the class title is a strref lookup");
	assert.equal(get(0x10000039).text, "44");
	assert.equal(get(0x1000003a).text, "55");
	// :170/:176 — the refresh sets both hp tooltips, not only InitInventoryWindow.
	assert.equal(get(0x10000039).tooltip, "<17184>");
	assert.equal(get(0x1000003a).tooltip, "<17378>");
	assert.equal(get(0x10000040).text, "1234", "party gold");
	// :182–188 — the swatches read GetPlayerStat(pc, …, 1), i.e. the BASE stat, not the
	// modified one; `& 0xFF` keeps only the palette index.
	assert.ok(
		h.binds.some(([what, stat]) => what === "getBase" && stat === IE.IE_MAJOR_COLOR),
		"the major colour comes from getBase",
	);
	assert.ok(
		h.binds.some(([what, stat]) => what === "getBase" && stat === IE.IE_MINOR_COLOR),
		"the minor colour too",
	);
	assert.ok(get(62).pictures.length > 0, "the COLGRAD swatch is drawn (:184)");
	// Encumbrance (:161) and armour class (:164) ride along on the same refresh.
	assert.equal(get(0x10000043).text, "40:");
	assert.equal(get(0x10000044).text, "80:");
	assert.equal(get(0x10000038).text, "3", "IE_ARMORCLASS plus the style bonus");
});

test("RefreshInventoryWindow ground slots: states, values and press handlers (:196–221)", () => {
	// One occupied pile slot at index 0 (TopIndex 0); the rest are out of range.
	const h = windowHarness({ ground: 1, items: 1 });
	populate(h);
	refreshInventoryWindow(h.window, h.svc);
	const first = h.controls.get(68);
	assert.equal(first.state, ButtonState.UNPRESSED, "an occupied ground slot is enabled (:204)");
	assert.equal(first.value, 0, "SetValue(i + TopIndex)");
	assert.equal(typeof first.actions.get(ControlAction.Click), "function");
	assert.equal(first.actions.get(ControlAction.DragDropDest) !== undefined, true);
	// Empty slots are locked and their press handlers are cleared (:201–212).
	const second = h.controls.get(69);
	assert.equal(second.state, ButtonState.LOCKED);
	assert.equal(second.actions.get(ControlAction.Click), null);
	assert.equal(second.actions.get(ControlAction.DoubleClick), null);
});

test("RefreshInventoryWindow shades a dead character and never reads the pile (:191–193)", () => {
	const h = windowHarness({ dead: true });
	populate(h);
	refreshInventoryWindow(h.window, h.svc);
	assert.deepEqual(h.disabled, [true], "AdjustWindowVisibility disables the window");
	assert.equal(h.controls.get(68).state, null, "the ground loop never ran");
});

test("RefreshInventoryWindow disables the window for an unselectable PC (:224)", () => {
	const h = windowHarness({ selectable: false });
	populate(h);
	refreshInventoryWindow(h.window, h.svc);
	assert.deepEqual(h.disabled, [true], "pc.validTarget(SELECT|NO_DEAD) is false");
});

test("UpdateInventoryWindow clamps TopIndex to the pile and closes through InventoryClosed", () => {
	const h = windowHarness({ ground: 6 });
	populate(h);
	const scrollBar = h.addControl(66);
	scrollBar.bindDictVariable = (name, value, range) => {
		scrollBar.bound = [name, value, range];
	};
	h.svc.SetVar("TopIndex", 1);
	updateInventoryWindow(h.window, h.svc);
	assert.deepEqual(scrollBar.bound, ["TopIndex", 1, [0, 2]], "max(0, ItemCount - 4)");
	assert.equal(h.closes.length, 1, "Window.OnClose(InventoryCommon.InventoryClosed) (:107)");
});

test("UpdateInventoryWindow gives a dead PC the empty scroll range (:109–110)", () => {
	const h = windowHarness({ dead: true });
	populate(h);
	const scrollBar = h.addControl(66);
	scrollBar.bindDictVariable = (name, value, range) => {
		scrollBar.bound = [name, value, range];
	};
	updateInventoryWindow(h.window, h.svc);
	assert.deepEqual(scrollBar.bound[2], [0, 0]);
});

test("InitInventoryWindow binds the EE feedback control, the slots and TopIndex (:27–100)", () => {
	const h = windowHarness({ ee: true });
	const aliases = [];
	h.window.assignScriptingRef = (controlId, group) => {
		aliases.push([group, controlId]);
		return null;
	};
	const feedback = h.addControl(64);
	const scrollBar = h.addControl(66);
	scrollBar.setAction = (type, fn) => {
		scrollBar.change = [type, fn];
	};
	for (let i = 0; i < 8; i++) h.addControl(i + 68);
	h.addControl(62);
	h.addControl(63);
	h.addControl(50);
	h.addControl(67);
	h.addControl(0x10000039);
	h.addControl(0x1000003a);
	const slotButtons = [];
	for (let i = 1; i <= 5; i++) slotButtons.push(h.addControl(30 + i));
	initInventoryWindow(h.window, h.svc);
	assert.deepEqual(aliases[0], ["WIN_INV", 0], 'Window.AddAlias("WIN_INV") (:27)');
	assert.deepEqual(feedback.alias, ["MsgSys", 1], "the feedback control is MsgSys:1 (:35)");
	assert.equal(h.controls.has(64), true, "the EE pack uses control 64, not 0x1000003f (:30–34)");
	assert.equal(feedback.text, "", 'Feedback.SetText("")');
	assert.equal(scrollBar.change?.[0], ControlAction.ValueChange, "the scrollbar OnChange (:40)");
	// GetSlotType(-1).Count = slots.length - 1 = 5; every slot with an ID gets its button
	// bound with `SetVarAssoc(\"ItemButton\", slot+1)` (:88–98).
	assert.deepEqual(
		slotButtons.map((button) => button.value),
		[1, 2, 3, 4, 5],
	);
	assert.equal(h.svc.GetVar("TopIndex"), 0, 'GemRB.SetVar("TopIndex", 0) (:100)');
});

test("InitInventoryWindow logs a pack with no feedback control (rule 12)", () => {
	// 0x1000003f is the pre-EE label: a pack without it must say so, not silently skip
	// the MsgSys:1 alias every DisplayMessage in this window routes through.
	const lines = [];
	addLogWriter({
		writeLogMessage(msg) {
			if (msg.owner === "GUIScript") lines.push([msg.level, msg.message]);
		},
		flush() {},
	});
	toggleLogging(true);
	const h = windowHarness({ ee: false });
	h.window.assignScriptingRef = () => null;
	populate(h);
	h.addControl(66);
	initInventoryWindow(h.window, h.svc);
	const warning = lines.find(([, text]) => /no feedback control/.test(text));
	assert.ok(warning, "the missing feedback control is reported");
	assert.equal(warning[0], LogLevel.WARNING);
});
