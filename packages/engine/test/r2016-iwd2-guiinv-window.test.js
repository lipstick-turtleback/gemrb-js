// SPDX-License-Identifier: GPL-2.0-or-later
// r2016 — the IWD2 inventory window (iwd2/GUIINV.py) and the two laws it exposed.
//
//   * InitInventoryWindow (:32–129): the six transposed ground controls (no STONSLOT sprites), the
//     four colour pickers (62/63 clothing, 82/83 hair/skin), portrait control 84, the removed info
//     label (0x1000003f) and the 167-pixel shrink, `SetFont("NUMFONT")` on every slot and the four
//     INVBUT3 quick-weapon radios.
//   * UpdateInventoryWindow (:139–167): the *two-column* TopIndex clamp `max(0, (Count - 6 + 1) // 2)`
//     — bg2's is `count - 4` — and the `Equipped` radios read through `GetEquippedQuickSlot(pc, 1)`.
//   * RefreshInventoryWindow (:172–264): name/AC/hp/gold, the four COLGRAD swatches, the animated
//     paperdoll and the ground pile in `HorizontalSlots` order at `TopIndex * 2`.
//   * GetActorPaperDollIWD2 (PaperDoll.py:85–115): the derived animation id (race + class + gender
//     prefixes) and the CEMB1 fallback.
//   * GemRB.GetEquippedQuickSlot (GUIScript.cpp:11023–11047) answers the quick index with `noTrans`,
//     and IDLUCommon.GetRace reads the facade spelling the boot svc actually has (both were wrong
//     in a way only a headless boot could not see).

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { WindowAction } from "../src/core/GUI/Window.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import {
	getInventoryWindow,
	initInventoryWindow,
	refreshInventoryWindow,
	updateInventoryWindow,
} from "../src/GUIScripts/iwd2/GUIINV.js";
import { getRace } from "../src/GUIScripts/iwd2/IDLUCommon.js";
import { getActorPaperDoll, getStanceAnim, setStanceAnim } from "../src/GUIScripts/PaperDoll.js";

/* --------------------------------------------------------------------- harness --- */

function fakeControl(id) {
	return {
		controlId: id,
		text: "",
		state: null,
		value: undefined,
		flags: 0,
		font: null,
		tooltip: "",
		picture: undefined,
		animation: undefined,
		actions: new Map(),
		images: [],
		varAssoc: null,
		borders: [],
		setText(t) {
			this.text = t;
		},
		setState(s) {
			this.state = s;
		},
		setValue(v) {
			this.value = v;
		},
		setFlags(f, op) {
			this.flags = op === 1 /* BitOp.OR */ ? this.flags | f : f;
		},
		setFont(f) {
			this.font = f;
		},
		setTooltip(t) {
			this.tooltip = t;
		},
		setPicture(p) {
			this.picture = p;
		},
		setAnimation(a) {
			this.animation = a;
		},
		setAction(type, fn) {
			this.actions.set(type, fn);
		},
		setImage(state, frame) {
			this.images.push([state, frame]);
		},
		bindDictVariable(name, value) {
			this.varAssoc = [name, value];
		},
		setBorder(index, color, a, b) {
			this.borders[index] = { color, a, b };
		},
		enableBorder(index, on) {
			this.borders[index] = { ...(this.borders[index] ?? {}), enabled: on };
		},
		setAnchor() {},
		setColor(c) {
			this.color = c;
		},
		markDirty() {},
		makeDefault() {
			return this;
		},
	};
}

function windowHarness({ controls = [], width = 640, height = 480 } = {}) {
	const map = new Map(controls.map((id) => [id, fakeControl(id)]));
	for (const control of map.values())
		control.removeFromSuperview = () => window.removeSubview(control);
	const removed = [];
	const aliases = [];
	const handlers = new Map();
	const disabled = [];
	const frameSizes = [];
	const placed = [];
	const window = {
		getControl: (id) => map.get(id) ?? null,
		addControl(id) {
			map.set(id, fakeControl(id));
			return map.get(id);
		},
		removeSubview(view) {
			removed.push(view);
			map.delete(view.controlId);
		},
		Dimensions: () => ({ w: width, h: height }),
		setFrameSize(size) {
			frameSizes.push(size);
		},
		setPosition: (position) => placed.push([position, frameSizes.length]),
		setEventHandler: (action, fn) => handlers.set(action, fn),
		setDisabled: (value) => disabled.push(value),
		assignScriptingRef(controlId, group) {
			aliases.push([group, controlId]);
			return { getObject: () => window, removeScriptingRef() {} };
		},
	};
	return { window, map, removed, aliases, handlers, disabled, frameSizes, placed };
}

/** The 2DA stand-in: `tableGetValue` asks by column *name*, so answer by resolved index. */
function fake2DA({ rowName = 0, rows = {}, fallback = "*" } = {}) {
	return {
		getRowIndex: (name) => (rows[name] !== undefined ? rows[name] : -1),
		getRowName: () => "ROW",
		getColumnIndex: () => 0,
		queryField: (row, col) => (row < 0 ? fallback : (rows[`${row}|${col}`] ?? fallback)),
		findTableValue: () => rowName,
		queryFieldSigned: () => 0,
	};
}

const SLOTS = {
	slots: Array.from({ length: 6 }, () => ({})),
	querySlot: (i) => i,
	querySlotEffects: () => 0,
	querySlotType: () => 0,
	querySlotID: () => -1, // updateSlot's early exit: no control for these rows
	querySlotTip: () => 0,
	querySlotFlags: () => 0,
	querySlotResRef: () => "*",
};

function harness({ grRefs = [], items = {} } = {}) {
	const controls = [
		66,
		50,
		84,
		62,
		63,
		82,
		83,
		0x10000030,
		0x10000032,
		0x10000038,
		0x10000039,
		0x1000003a,
		0x1000003f,
		0x10000040,
		0x10000042,
		...Object.keys({ 68: 0, 69: 0, 70: 0, 71: 0, 72: 0, 81: 0 }).map(Number),
		...Array.from({ length: 4 }, (_, i) => 109 + i),
	];
	const h = windowHarness({ controls });
	const factoryRefs = [];
	const sprites = [];
	// The pile at the actor's feet: getContainer(pc, 1) / GetContainerItem read it.
	const pile = {
		containerType: 0,
		getScriptName: () => "PILE",
		slots: new Map(),
		// Explicit when a test wants holes (a pile may hold slot 7 and nothing before it).
		slotCount: null,
		inventory: {
			getSlotCount: () => pile.slotCount ?? pile.slots.size,
			getSlotItem: (index) => pile.slots.get(index) ?? null,
		},
	};
	const pc = {
		InParty: 1,
		getName: () => "Test PC",
		getShortName: () => "Test PC",
		getStat: (stat) =>
			({
				[IE.IE_ARMORCLASS]: 5,
				[IE.IE_HITPOINTS]: 12,
				[IE.IE_MAXHITPOINTS]: 20,
				[IE.IE_ENCUMBRANCE]: 30,
				[IE.IE_CLASS]: 2,
				[IE.IE_SEX]: 1,
				[IE.IE_RACE]: 1,
				[IE.IE_SUBRACE]: 0,
			})[stat] ?? 0,
		getBase: (stat) =>
			({
				[IE.IE_MAJOR_COLOR]: 0x1ab,
				[IE.IE_MINOR_COLOR]: 0x2cd,
				[IE.IE_HAIR_COLOR]: 3,
				[IE.IE_SKIN_COLOR]: 4,
			})[stat] ?? 0,
		getMaxEncumbrance: () => 100,
		validTarget: () => true,
		Pos: { x: 0, y: 0 },
		getCurrentArea: () => ({ getPile: () => pile }),
		copyPortrait: () => ({ ref: "PORTRAIT" }),
		inventory: { getSlotItem: () => null },
	};
	const game = { partyGold: 77, slotTable: SLOTS, findPC: () => pc };
	const gs = {
		getGame: () => game,
		getString: (ref) => `str${ref}`,
		gameData: {
			getItem: (ref) =>
				items.item ?? {
					ItemResRef: ref,
					ItemIcon: "ISW1H01",
					ItemType: 0,
					extHeaders: [],
					AnimationType: "",
					MaxStackAmount: 1,
					ItemExcl: 0,
					getExtHeader: () => null,
					getWeaponHeader: () => null,
					getItemName: () => "Sword",
					getItemDesc: () => "A sword.",
				},
			freeItem() {}, // the reference every GetItem owes (INV-30…36)
			getAnySprite: (ref) => {
				sprites.push(ref);
				return { ref };
			},
			getFactoryResource: (ref) => {
				factoryRefs.push(ref);
				return {
					fps: 0,
					getFrame: () => ({ ref }),
					getCycle: () => ({ getFrame: () => ({ getPalette: () => null }) }),
				};
			},
			loadTable: (name) => (grRefs.includes(name) ? fake2DA() : null),
		},
		slotTable: SLOTS,
		itemTypes: { checkItemType: () => false, canUseItemType: () => 1 },
		resolveEffect: () => -1,
	};
	const svc = {
		gs,
		isIWD2: true,
		GameGetSelectedPCSingle: () => pc,
		gameGetSelectedPCSingle: () => pc,
		getFont: () => ({ font: true }),
		getString: (ref) => `str${ref}`,
		getVar: (name) => (name === "TopIndex" ? 0 : undefined),
		setVar(name, value) {
			this.vars[name] = value;
		},
		vars: {},
		getEquippedQuickSlot: (who, noTrans) => (noTrans ? 2 : 0),
		getWindow: () => null,
		hasResource: () => false,
	};
	return { ...h, pc, gs, svc, game, sprites, factoryRefs, pile };
}

/* ------------------------------------------------------------------------ init --- */

test("InitInventoryWindow aliases WIN_INV, installs the stance and keeps the window global", () => {
	setStanceAnim("");
	const h = harness();
	initInventoryWindow(h.window, h.svc);
	assert.deepEqual(h.aliases[0], ["WIN_INV", 0], 'Window.AddAlias("WIN_INV") (:36)');
	assert.equal(getInventoryWindow(), h.window, ":38 InventoryWindow = Window");
	assert.equal(getStanceAnim(), "G11", ":23 PaperDoll.StanceAnim = G11, applied at mount");
	setStanceAnim("");
});

test("InitInventoryWindow binds the ground, colour, paperdoll and portrait controls", () => {
	const h = harness();
	initInventoryWindow(h.window, h.svc);
	const get = (id) => h.map.get(id);
	assert.equal(
		typeof get(66).actions.get(ControlAction.ValueChange),
		"function",
		":42 scrollbar OnChange",
	);
	// Ground: hover pair only — IWD2 never calls SetSprites("STONSLOT") on them (:44–48).
	for (const cid of [68, 69, 70, 71, 72, 81]) {
		assert.equal(
			typeof get(cid).actions.get(ControlAction.HoverBegin),
			"function",
			`ground ${cid} hover`,
		);
		assert.equal(get(cid).images.length, 0, `ground ${cid} keeps the CHU art`);
	}
	// The four colour pickers: picture flag, tooltip and the picker press (:50–66).
	const expect = [
		[62, 12007],
		[63, 12008],
		[82, 37560],
		[83, 37559],
	];
	for (const [id, tip] of expect) {
		const control = get(id);
		assert.ok(control.flags & ButtonFlags.PICTURE, `colour ${id} is a picture button`);
		assert.equal(control.tooltip, `str${tip}`, `colour ${id} tooltip`);
		assert.equal(typeof control.actions.get(ControlAction.Click), "function", `colour ${id} press`);
	}
	// Paperdoll 50 is the auto-equip drop target; portrait 84 is locked and picture-only (:68–77).
	assert.equal(get(50).state, ButtonState.LOCKED);
	assert.equal(typeof get(50).actions.get(ControlAction.DragDropDest), "function");
	assert.equal(get(84).state, ButtonState.LOCKED);
	assert.ok(get(84).flags & ButtonFlags.NO_IMAGE);
	// AC + hp tooltips (:79–88).
	assert.equal(get(0x10000038).tooltip, "str17183");
	assert.equal(get(0x10000039).tooltip, "str17184");
	assert.equal(get(0x1000003a).tooltip, "str17378");
});

test("InitInventoryWindow removes the pack's info label and shrinks the window by 167", () => {
	const h = harness();
	const label = h.map.get(0x1000003f);
	label.clearScriptingRefs = () => {
		label.cleared = true;
	};
	initInventoryWindow(h.window, h.svc);
	assert.deepEqual(h.removed, [label], ":98 Window.RemoveSubview(Label, True)");
	assert.equal(
		label.cleared,
		true,
		"it is deleted, so the next window gets its name (LABELGONE-1)",
	);
	assert.equal(h.frameSizes[0].w, 640, ":101–104 SetSize(width, height - 167)");
	assert.equal(h.frameSizes[0].h, 480 - 167);
	assert.deepEqual(h.placed, [[0x0c | 0x01, 1]], "placed again once it is smaller (IWD2CENTRE-1)");
});

test("InitInventoryWindow binds the four INVBUT3 quick-weapon radios", () => {
	const h = harness();
	initInventoryWindow(h.window, h.svc);
	for (let i = 0; i < 4; i++) {
		const button = h.map.get(109 + i);
		assert.ok(button.flags & ButtonFlags.RADIOBUTTON, `:126 radio flag on ${109 + i}`);
		assert.deepEqual(button.varAssoc, ["Equipped", i], `:124 SetVarAssoc("Equipped", ${i})`);
		assert.equal(typeof button.actions.get(ControlAction.Click), "function");
	}
	// SetSprites("INVBUT3", i, 0, 1, 2, 3) — one factory request per radio (:127).
	const requested = h.factoryRefs.filter((ref) => ref === "INVBUT3");
	assert.equal(requested.length, 4);
	assert.equal(h.svc.vars.TopIndex, 0, ':117 GemRB.SetVar("TopIndex", 0)');
});

/* ---------------------------------------------------------------------- update --- */

test("the ground list keeps its row while it exists, in a bar as long as the pile (:145–146; GROUNDLIST-1)", () => {
	for (const [count, row, shown, last] of [
		[0, 0, 0, 0],
		[6, 0, 0, 0],
		[7, 0, 0, 1],
		[12, 2, 2, 3],
		[9, 3, 2, 2], // the last row went with its items
	]) {
		const h = harness();
		for (let i = 0; i < count; i++)
			h.pile.slots.set(i, { ItemResRef: "MISC07", Usages: [1, 0, 0] });
		initInventoryWindow(h.window, h.svc);
		h.svc.getVar = (name) => (name === "TopIndex" ? row : undefined);
		const bound = [];
		h.map.get(66).bindDictVariable = (...args) => bound.push(args);
		updateInventoryWindow(h.window, h.svc);
		assert.deepEqual(bound, [["TopIndex", shown, [0, last]]], `${count} items, row ${row}`);
	}
});

test("a slot lets its item go to any place that takes items (Control.cpp:253–263; DRAGDROP-1)", () => {
	const h = harness();
	initInventoryWindow(h.window, h.svc);
	for (const control of h.map.values())
		assert.notEqual(control.varAssoc?.[0], "ItemButton", `control ${control.controlId}`);
});

test("UpdateInventoryWindow selects the quick radio GetEquippedQuickSlot reports (:150–160)", () => {
	const h = harness();
	h.svc.getEquippedQuickSlot = (pc, noTrans) => (noTrans === 1 ? 2 : 0);
	initInventoryWindow(h.window, h.svc);
	updateInventoryWindow(h.window, h.svc);
	assert.equal(h.svc.vars.Equipped, 2);
	assert.equal(h.map.get(111).state, ButtonState.SELECTED, "the equipped radio");
	assert.equal(h.map.get(109).state, ButtonState.ENABLED, "the others stay enabled");
});

/* --------------------------------------------------------------------- refresh --- */

test("RefreshInventoryWindow paints the IWD2 labels and the four swatches (:178–230)", () => {
	const h = harness();
	initInventoryWindow(h.window, h.svc);
	refreshInventoryWindow(h.svc);
	const get = (id) => h.map.get(id);
	assert.equal(get(0x10000032).text, "Test PC");
	assert.equal(get(0x10000038).text, "5");
	assert.equal(get(0x10000039).text, "12");
	assert.equal(get(0x1000003a).text, "20");
	assert.equal(get(0x10000040).text, "77");
	// The swatches are COLGRAD BAMs of the BASE stat's low byte; major/secondary keep 0xab/0xcd.
	assert.equal(h.sprites.filter((ref) => ref === "COLGRAD").length, 4);
	assert.equal(get(62).picture?.ref, "COLGRAD");
	assert.equal(get(82).picture?.ref, "COLGRAD");
});

test("RefreshInventoryWindow maps the ground pile through HorizontalSlots at TopIndex * 2", () => {
	const h = harness();
	h.svc.getVar = () => 1; // TopIndex * 2 → the visible page starts at slot 2
	h.pile.slotCount = 8; // slots 0–1 are empty; GetContainerItem must still reach 2–7
	for (let slot = 2; slot <= 7; slot++) {
		h.pile.slots.set(slot, { ItemResRef: "SW1H01", Usages: [1, 0, 0], Flags: 0 });
	}
	initInventoryWindow(h.window, h.svc);
	refreshInventoryWindow(h.svc);
	// HorizontalSlots: 68→68, 69→70, 70→72, 71→69, 72→71, 81→81, so the *left-to-right*
	// slot index is min(5, mapped - 68): the control ids are authored transposed and the
	// refresh undoes that. With TopIndex * 2 = 2 every control carries its LTR slot + 2.
	const ltr = { 68: 2, 71: 3, 69: 4, 72: 5, 70: 6, 81: 7 };
	for (const [cid, slotID] of Object.entries(ltr)) {
		const button = h.map.get(Number(cid));
		assert.equal(button.value, slotID, `control ${cid} carries ground slot ${slotID}`);
		assert.notEqual(button.state, ButtonState.LOCKED, `control ${cid} is enabled`);
	}
});

/* ---------------------------------------------------------------- paperdoll arm --- */

function dollSvc({ avatarRow = "CEMX", stance = "G11" } = {}) {
	setStanceAnim(stance);
	const svc = {
		isIWD2: true,
		GetPlayerStat: undefined,
		getPlayerStat: (pc, stat) => (stat === IE.IE_RACE ? 1 : 0),
		tables: null,
		gs: {
			gameData: {
				loadTable: (name) => {
					if (name === "avatars") {
						return {
							getRowIndex: (key) => (key === "0x6003" ? 0 : -1),
							getColumnIndex: () => 0,
							queryField: () => avatarRow,
						};
					}
					if (name === "avprefr") return fake2DA({ rows: { "0|0": "0" } });
					if (name === "avprefc") return fake2DA({ rows: { "0|0": "1" } });
					if (name === "avprefg") return fake2DA({ rows: { "0|0": "2" } });
					return null;
				},
			},
		},
	};
	loadCommonTables({
		...svc,
		loadTable: (name) =>
			name === "racetext"
				? {
						findTableValue: () => 0,
						getRowName: () => "HUMAN",
						getRowIndex: () => 0,
						getColumnIndex: () => 0,
						queryField: () => "1",
					}
				: svc.gs.gameData.loadTable(name),
		hasResource: () => false,
	});
	const pc = {
		getStat: (stat) => ({ [IE.IE_CLASS]: 2, [IE.IE_SEX]: 1, [IE.IE_RACE]: 1 })[stat] ?? 0,
	};
	return { svc, pc };
}

test("GetActorPaperDollIWD2 derives the animation id and appends the stance (:85–115)", () => {
	const { svc, pc } = dollSvc();
	try {
		// 0x6000 + avprefr RACE 0 + avprefc PREFIX 1 + avprefg 2 = 0x6003 → avatars AT_1.
		assert.equal(getActorPaperDoll(svc, pc), "CEMXG11");
	} finally {
		resetCommonTables();
		setStanceAnim("");
	}
});

test("GetActorPaperDollIWD2 falls back to the elven CEMB1 doll (:107–110)", () => {
	const { svc, pc } = dollSvc({ avatarRow: "*" });
	try {
		assert.equal(getActorPaperDoll(svc, pc), "CEMB1G11");
	} finally {
		resetCommonTables();
		setStanceAnim("");
	}
});

/* ------------------------------------------------------------------- race seam --- */

test("IDLUCommon.GetRace reads the facade spelling the boot svc has (r2016)", () => {
	const tables = { Races: { findTableValue: (col, value) => (value === 1 ? 0 : -1) } };
	// The camelCase facade is what boot.js publishes; the capitalised one never existed there.
	assert.equal(
		getRace({ getPlayerStat: (pc, stat) => (stat === IE.IE_RACE ? 1 : 0), tables }, {}, tables),
		0,
	);
	// The Python-side binder's name still wins when a caller supplies it.
	assert.equal(
		getRace({ GetPlayerStat: (pc, stat) => (stat === IE.IE_RACE ? 1 : 0), tables }, {}, tables),
		0,
	);
	assert.equal(
		getRace({ getPlayerStat: () => 7, tables }, {}, tables),
		null,
		"an unknown race is null",
	);
});
