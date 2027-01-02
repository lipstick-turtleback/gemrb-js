// SPDX-License-Identifier: GPL-2.0-or-later
// r1887 — the item-info window's family texts and family-only arms
// (audit: docs/engine/archive/audits/audit-inventory-iteminfo-2026-12-07.md).
//   INV-10: the seven caption strrefs are per family (InventoryCommon.py:386–395);
//   INV-11: BG2/EE recolours the description's initials (:410–413);
//   INV-12: PST cycles through the slot's items from the description window (:544–569);
//   INV-13: `drink` is promoted by PST's CONVERSABLE bit *before* the branch chain
//           (:487–490) and the consumable arm is `drink and not dialog`;
//   INV-14: the container caption covers IWD2 *and* HoW (:508–514);
//   INV-15: a container press is `OpenItemWindow` = EnterStore → EF_OPENSTORE (:953–958),
//           an engine chain, not a host `openBag` hook;
//   INV-16: the description icon (control 7) is skipped on IWD1/IWD2 (:439–446);
//   INV-17: IWD2 gates spell learning on IE_LEVELMAGE, other families on class names
//           (:457–469);
//   INV-18: ConsumeItem passes header 0 and `force = 5` (:872–878);
//   INV-19: ItemPress closes the window *after* the action (:363–368).

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { COLOR_TYPE } from "../src/core/GUI/TextArea.js";
import {
	closeCurrentStore,
	EventFlags,
	getCurrentStore,
	getEventFlag,
	resetEventFlag,
} from "../src/core/Interface.js";
import { IE_INV_ITEM, SLOT } from "../src/core/Inventory.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { openItemInfoWindow } from "../src/GUIScripts/InventoryCommon.js";

const SWORD = "SW1H01";

const lines = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg.owner === "GUIINV") lines.push(msg.message);
	},
	flush() {},
});
// Logging.cpp:28–36 — no Logger exists until ToggleLogging creates one, and without it a
// writer sees nothing (logMsg drops the message when `logger` is null).
toggleLogging(true);
function withDebug(run) {
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.DEBUG);
	try {
		return run();
	} finally {
		setMainLogLevel(previous);
	}
}
const taken = () => lines.splice(0, lines.length);

/** A control that records the last text/state/flags and the bound press handler. */
function fakeControl() {
	return {
		text: "",
		state: null,
		flags: 0,
		action: null,
		hotKey: null,
		colors: [],
		frame: { x: 0, y: 0, w: 100, h: 100 },
		pictureList: [],
		setFrame(frame) {
			this.frame = frame;
		},
		setVisible(visible) {
			this.visible = visible;
		},
		setText(t) {
			this.text = t;
		},
		setState(s) {
			this.state = s;
		},
		setFlags(f) {
			this.flags |= f;
		},
		setAction(type, action) {
			if (type === ControlAction.Click) this.action = action;
		},
		setHotKey(key, mod, global) {
			this.hotKey = [key, mod, global];
		},
		setColor(color, attr) {
			this.colors.push([color, attr]);
		},
		setPicture(picture) {
			this.picture = picture;
		},
		stackPicture(picture) {
			this.picture = picture;
		},
		setTooltip() {},
		makeDefault() {
			return this;
		},
		makeEscape() {
			return this;
		},
	};
}

/**
 * `svc` for one open of the info window. `items` maps slot-table row → CREItem, and
 * `item` is the game-data item the row resolves to. Every press is recorded in `calls`
 * together with whether the window was already closed, which is what ItemPress pins.
 */
function harness({
	gameType = "bg2ee",
	items = { 1: { ItemResRef: SWORD, Flags: IE_INV_ITEM.IDENTIFIED, Usages: [1, 0, 0], Header: 0 } },
	item = {},
	types = {},
	enhancements = 0,
	slot = 1,
	ground = false,
	stats = {},
} = {}) {
	const controls = new Map();
	const calls = [];
	const windows = [];
	const pc = {
		inventory: { getSlotItem: (row) => items[row] ?? null },
		PCStats: { getHeaderForSlot: () => 0 },
		getStat: (stat) => stats[stat] ?? 1,
	};
	const game = {
		slotTable: {
			slots: Array.from({ length: 54 }, () => ({})),
			querySlot: (i) => i,
		},
	};
	const gs = {
		getGame: () => game,
		getVar: () => enhancements,
		gameData: {
			getItemSound: () => null,
			freeItem: () => {},
			getItem: () => ({
				ItemResRef: SWORD,
				ItemType: 0,
				Dialog: "",
				DialogName: "ITEMTALK",
				extHeaders: [{}, {}],
				ExtHeaders: [],
				ItemIcon: "ISW1H01",
				DescriptionIcon: "ISW1H01D",
				getExtHeader: () => null,
				// GemRB.GetItem publishes strrefs (GUIScript.cpp:9146–9150), and every real Item
				// carries its LoreToID; 100 keeps the lore check from identifying it here.
				LoreToID: 100,
				getItemName: (identified) => (identified ? 501 : 500),
				getItemDesc: (identified) => (identified ? 601 : 600),
				...item,
			}),
			// setItemIcon resolves through GetAnySprite (GUIScript.js:1405–1421).
			getAnySprite: (ref) =>
				ref ? { ref, Frame: { x: 0, y: 0, w: 8, h: 8 }, isPixelTransparent: () => false } : null,
			// itemFunction's CAN_STUFF arm asks for the bag's store file (:9200).
			exists: () => true,
			// Interface::SetCurrentStore's lookup (Interface.cpp:3525).
			getStore: (ref) => ({ Name: ref }),
			// the resolver's home, which GemRB.GetItem's Function bits read (r2132)
			services: { resolveEffect: () => 146 },
		},
		itemTypes: {
			checkItemType: (it, type) => Boolean(types[type]),
			canUseItemType: () => SLOT.ALL,
		},
		resolveEffect: () => 146,
	};
	const svc = {
		gs,
		gameType,
		GameGetSelectedPCSingle: () => pc,
		getString: (ref) => (typeof ref === "number" ? `@${ref}` : String(ref)),
		refresh: () => calls.push(["refresh"]),
		loadWindow: (id, pack) => {
			const controlsById = new Map();
			const win = {
				id,
				pack,
				closed: false,
				controlsById,
				getControl(cid) {
					if (!controlsById.has(cid)) controlsById.set(cid, fakeControl());
					return controlsById.get(cid);
				},
				close() {
					win.closed = true;
					calls.push(["close"]);
				},
				setEventProxy() {},
				displayModal() {},
				setFocused() {},
			};
			controls.set(id, win);
			windows.push(win);
			return win;
		},
		UseItem: (...args) => calls.push(["UseItem", ...args, win().closed]),
	};
	const win = () => windows[windows.length - 1];
	// `dialogItemWindow` is module-internal; its effect is observed through the press
	// handler closing the window, so record the calls on the shared list.
	return { svc, gs, pc, calls, windows, win, slot, ground };
}

function open(opts = {}) {
	const h = harness(opts);
	withDebug(() => openItemInfoWindow(h.svc, { value: opts.slot ?? h.slot }, opts.ground ?? false));
	return h;
}

test("INV-10: the caption set is per family — BG2/EE keeps 11973/14133/11960/19392/17108", () => {
	const h = open({ types: { [SLOT.POTION]: true } });
	const control = (id) => h.win().getControl(id);
	assert.equal(control(4).text, "@11973", "done");
	assert.equal(control(0x1000000b).text, "", "an identified item carries no banner");
	assert.equal(control(9).text, "@19392", "use item");
	// Unidentified: the banner and the Identify button appear.
	const raw = open({ items: { 1: { ItemResRef: SWORD, Flags: 0, Usages: [1, 0, 0] } } });
	assert.equal(raw.win().getControl(0x1000000b).text, "@17108", "not-identified banner");
	assert.equal(raw.win().getControl(8).text, "@14133", "identify");
	// An identified selectable item offers Abilities (11960).
	const selectable = open({ item: { extHeaders: [{}, {}, {}] } });
	assert.equal(selectable.win().getControl(8).text, "@11960", "abilities");
});

test("INV-10: PST and the GemRB demo carry their own seven strrefs", () => {
	const pst = open({ gameType: "pst", types: { [SLOT.POTION]: true } });
	assert.equal(pst.win().getControl(4).text, "@1403", "PST done");
	assert.equal(pst.win().getControl(9).text, "@4251", "PST use item");
	const pstRaw = open({
		gameType: "pst",
		items: { 1: { ItemResRef: SWORD, Flags: 0, Usages: [1, 0, 0] } },
	});
	assert.equal(pstRaw.win().getControl(0x1000000b).text, "@4279", "PST banner");
	// PST never offers Abilities (the branch is `not IsPST`), only Identify.
	assert.equal(pstRaw.win().getControl(8).text, "@4256", "PST identify");

	const demo = open({ gameType: "demo" });
	assert.equal(demo.win().getControl(4).text, "@84", "demo done");
	const demoRaw = open({
		gameType: "demo",
		items: { 1: { ItemResRef: SWORD, Flags: 0, Usages: [1, 0, 0] } },
	});
	assert.equal(demoRaw.win().getControl(0x1000000b).text, "@108", "demo banner");
	assert.equal(demoRaw.win().getControl(8).text, "@105", "demo identify");
});

test("INV-11: only BG2/EE recolours the description's initials (:410–413)", () => {
	const bg2 = open({ gameType: "bg2ee" });
	const colors = bg2.win().getControl(5).colors;
	assert.equal(colors.length, 1, "the BG2:EE description is recoloured");
	assert.equal(colors[0][1], COLOR_TYPE.INITIALS);
	assert.deepEqual(
		[colors[0][0].r, colors[0][0].g, colors[0][0].b, colors[0][0].a],
		[215, 215, 215, 255],
		"GUIDefines.py:71 ColorWhitish",
	);
	for (const family of ["iwd", "iwd2", "pst", "demo"]) {
		assert.equal(
			open({ gameType: family }).win().getControl(5).colors.length,
			0,
			`${family} has no colour`,
		);
	}
});

test("INV-14: the container caption covers IWD2 and HoW, BG2/EE, and falls back", () => {
	const stuff = { types: { [SLOT.BAG]: true } };
	assert.equal(
		open({ gameType: "iwd2", ...stuff })
			.win()
			.getControl(9).text,
		"@24891",
		"IWD2",
	);
	assert.equal(
		open({ gameType: "how", ...stuff })
			.win()
			.getControl(9).text,
		"@24891",
		"HoW",
	);
	assert.equal(
		open({ gameType: "bg2ee", ...stuff })
			.win()
			.getControl(9).text,
		"@44002",
		"BG2/EE",
	);
	assert.equal(
		open({ gameType: "iwd", ...stuff })
			.win()
			.getControl(9).text,
		"Open container",
		"IWD1",
	);
});

test("INV-13: a drinkable item with a dialog takes the dialog arm but keeps 'use item'", () => {
	const h = open({ types: { [SLOT.POTION]: true }, item: { Dialog: "ITEMDLG" } });
	assert.equal(h.win().getControl(9).text, "@19392", "drink wins the caption");
	// The press opens the dialog: the window closes (ItemPress) and nothing is used.
	h.win().getControl(9).action();
	assert.equal(h.win().closed, true);
});

test("INV-13: PST's CONVERSABLE promotes the use-item arm for a non-potion, dialog-less item", () => {
	const conversation = open({
		gameType: "pst",
		items: {
			1: {
				ItemResRef: SWORD,
				Flags: IE_INV_ITEM.IDENTIFIED | IE_INV_ITEM.CONVERSABLE,
				Usages: [1, 0, 0],
			},
		},
	});
	assert.equal(conversation.win().getControl(9).text, "@4251", "the promoted arm");
	conversation.win().getControl(9).action();
	assert.deepEqual(
		conversation.calls[0],
		["UseItem", conversation.pc, 1, 0, 5, false],
		"before the close",
	);
	assert.deepEqual(conversation.calls[1], ["close"]);
});

test("INV-18/INV-19: ConsumeItem passes header 0 and force 5, and ItemPress closes after", () => {
	const h = open({ types: { [SLOT.POTION]: true } });
	h.win().getControl(9).action();
	assert.deepEqual(
		h.calls[0],
		["UseItem", h.pc, 1, 0, 5, false],
		"UseItem(pc, slot, 0, 5) runs while the window is still open",
	);
	assert.deepEqual(h.calls[1], ["close"], "ItemPress closes afterwards");
});

test("INV-12: PST's description window cycles to the next occupied slot", () => {
	const items = {
		3: { ItemResRef: SWORD, Flags: IE_INV_ITEM.IDENTIFIED, Usages: [1, 0, 0] },
		8: { ItemResRef: "SW1H02", Flags: IE_INV_ITEM.IDENTIFIED, Usages: [1, 0, 0] },
	};
	const h = open({ gameType: "pst", items, slot: 3 });
	const right = h.win().getControl(14);
	assert.ok(right.action, "the right scroll arrow is bound");
	assert.deepEqual(right.hotKey, [0x82, 0, true], "GEM_RIGHT, global");
	right.action();
	assert.equal(h.windows.length, 2, "a second info window opened for the next item");
	assert.equal(h.windows[1].getControl(0x10000000).text, "@501", "the identified name");

	// Exhausted: an inventory that answers nothing at all → a WARNING, not a hang
	// (rule 21/12). The wrap finds the current slot again otherwise, exactly as upstream.
	const lonely = open({ gameType: "pst", items: { 3: items[3] }, slot: 3 });
	lonely.pc.inventory.getSlotItem = () => null;
	taken();
	// NOT under withDebug: logMsg shows `level >= LL`, so LL = DEBUG (5) *hides* a
	// WARNING (2). The default LL = 0 passes every level.
	lonely.win().getControl(14).action();
	const warnings = taken().filter((line) => /CycleDisplayItem: no item found/.test(line));
	assert.equal(warnings.length, 1);
	assert.equal(lonely.windows.length, 1, "no window opened");
});

test("A non-PST family binds no cycle arrows", () => {
	const h = open({ gameType: "bg2ee" });
	assert.equal(h.win().getControl(13).action, null);
	assert.equal(h.win().getControl(14).action, null);
});

test("The ground path shows only display controls (no identify, no use)", () => {
	const h = harness({ ground: true });
	h.svc.gs.getGame = () => ({
		slotTable: { slots: Array.from({ length: 54 }, () => ({})), querySlot: (i) => i },
	});
	h.pc.getCurrentArea = () => ({
		getPile: () => ({
			inventory: {
				getSlotCount: () => 1,
				getSlotItem: () => ({
					ItemResRef: SWORD,
					Flags: IE_INV_ITEM.IDENTIFIED,
					Usages: [1, 0, 0],
				}),
			},
		}),
	});
	withDebug(() => openItemInfoWindow(h.svc, { value: 0 }, true));
	const win = h.win();
	assert.equal(win.getControl(9).state, ButtonState.LOCKED, "nothing to use on the ground");
	assert.equal(win.getControl(8).state, ButtonState.LOCKED, "nothing to identify on the ground");
	assert.equal(win.getControl(4).text, "@11973", "the done button still closes it");
});

test("INV-15: a container press is EnterStore → EF_OPENSTORE, not a host hook", () => {
	const h = open({ types: { [SLOT.BAG]: true } });
	const button = h.win().getControl(9);
	assert.equal(button.text, "@44002", "BG2/EE's container caption");
	assert.equal(typeof button.action, "function", "the press is bound");
	closeCurrentStore();
	button.action();
	try {
		assert.equal(
			getCurrentStore()?.Name,
			SWORD,
			"OpenItemWindow (:953–958) made the bag the current store",
		);
		assert.ok(
			getEventFlag() & EventFlags.OPENSTORE,
			"EnterStore armed EF_OPENSTORE for GUISTORE's OpenStoreWindow (Interface.cpp:773–776)",
		);
		assert.deepEqual(h.calls.at(-1), ["close"], "ItemPress closes the page afterwards");
	} finally {
		resetEventFlag(EventFlags.OPENSTORE);
		closeCurrentStore();
	}
});

test("INV-16: the description icon is skipped on IWD1/IWD2 (:439–446)", () => {
	const bg2 = open({ gameType: "bg2ee" }).win().getControl(7);
	assert.notEqual(bg2.flags, 0, "BG2 paints the larger description art");
	assert.equal(typeof bg2.picture, "object", "from the item's DescriptionIcon");
	for (const family of ["iwd", "iwd2"]) {
		const control = open({ gameType: family }).win().getControl(7);
		assert.equal(control.flags, 0, `${family} leaves control 7 untouched`);
		assert.equal(control.picture, undefined, `${family} sets no icon`);
		assert.equal(control.state, null, `${family} leaves it unlocked`);
	}
});

/** A copyable scroll: ext header 1 carries the Spell:Learn feature (:457–469). */
const SCROLL = {
	extHeaders: [{}, { features: [{ Opcode: 146, Resource: "SPWI101" }] }],
};

test("INV-17: IWD2 gates the read arm on IE_LEVELMAGE, not the class name", () => {
	const scroll = { types: { [SLOT.SCROLL]: true }, item: SCROLL };
	const mage = open({ gameType: "iwd2", ...scroll, stats: { [IE.IE_LEVELMAGE]: 2 } });
	assert.equal(mage.win().getControl(9).text, "@17104", "a mage can copy it");
	assert.equal(typeof mage.win().getControl(9).action, "function");
	const fighter = open({ gameType: "iwd2", ...scroll, stats: { [IE.IE_LEVELMAGE]: 0 } });
	assert.equal(fighter.win().getControl(9).text, "", "no level → no read arm");
	assert.equal(fighter.win().getControl(9).action, null);
	assert.equal(fighter.win().getControl(9).state, ButtonState.LOCKED);

	// The other families never read LEVELMAGE: the same zero-level PC still reads when
	// the class table says MAGE (`if GameCheck.IsIWD2(): … else:` at :458–469).
	const bg2 = harness({ gameType: "bg2ee", ...scroll, stats: { [IE.IE_LEVELMAGE]: 0 } });
	bg2.svc.loadTable = () => ({ findTableValue: () => 0, getRowName: () => "MAGE" });
	bg2.svc.hasResource = (name) => name === "clastext";
	loadCommonTables(bg2.svc);
	try {
		withDebug(() => openItemInfoWindow(bg2.svc, { value: 1 }, false));
	} finally {
		resetCommonTables();
	}
	assert.equal(
		bg2.win().getControl(9).text,
		"@17104",
		"BG2's class-name branch, not the IWD2 stat",
	);
});

test("CHU-72: PST's talk caption is strref 4254, not the item's DialogName (InventoryCommon.py:385–386)", () => {
	const pst = open({ gameType: "pst", item: { Dialog: "ITEMDLG", DialogName: 777 } });
	assert.equal(pst.win().getControl(9).text, "@4254");
	const bg2 = open({ item: { Dialog: "ITEMDLG", DialogName: 777 } });
	assert.equal(bg2.win().getControl(9).text, "@777", "the rest name the item's own dialog");
});
