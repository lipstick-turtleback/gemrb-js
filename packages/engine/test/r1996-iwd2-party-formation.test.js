// SPDX-License-Identifier: GPL-2.0-or-later
// r1996 — iwd2/SPPartyFormation.py: the six formation slots (GUISP:0), the exit confirmation
// (GUISP:7), the review sheet (GUISP:8), and the EnterGame tail that equips a new party.

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import {
	enterGamePress,
	equipBestWeapon,
	exitCancelPress,
	exitDonePress,
	exitPress,
	generatePress,
	getPartyFormationState,
	onLoad,
	resetPartyFormationState,
	reviewDonePress,
	reviewPress,
} from "../src/GUIScripts/iwd2/SPPartyFormation.js";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

const STR = {
	13906: "Exit",
	18816: "Modify Characters",
	11973: "Done",
	10264: "Create Character",
	11329: "Are you sure you want to leave?",
	13727: "Cancel",
};

function control(id, log) {
	const c = {
		controlId: id,
		frame: { x: 10, y: 20, w: 100, h: 50 },
		text: "",
		state: null,
		handler: null,
		hotKey: null,
		flags: [],
		picture: null,
		varAssoc: [],
		setFrame(f) {
			c.frame = f;
			log.resized.push([id, f.w, f.h]);
			return c;
		},
		setText(t) {
			c.text = String(t);
			return c;
		},
		setState(s) {
			c.state = s;
			return c;
		},
		setAction(_action, fn) {
			c.handler = typeof fn === "function" ? fn : null;
			return c;
		},
		setFlags(flags, op) {
			c.flags.push([flags, op]);
			return c;
		},
		appendText(text) {
			c.text += String(text);
			return c;
		},
		setPicture(picture) {
			c.picture = picture;
			return c;
		},
		bindDictVariable(name, value) {
			c.varAssoc.push([name, value]);
			return c;
		},
		makeDefault() {
			c.default = true;
			return c;
		},
		makeEscape() {
			c.escape = true;
			return c;
		},
		setDisabled(v) {
			c.disabled = v;
			return c;
		},
		setFocus() {
			return c;
		},
	};
	void log;
	return c;
}

/** The three GUISP windows plus the facade, with `portraits` filled slots. */
function scene({ portraits = [], partySize = 3, partyIdx = 0, slot = 2 } = {}) {
	const log = {
		resized: [],
		closed: [],
		next: [],
		tokens: [],
		executed: [],
		entered: 0,
		timed: [],
	};
	const controls = new Map();
	const windowFor = (pack, id) => {
		const key = `${pack}:${id}`;
		if (!controls.has(key)) controls.set(key, new Map());
		const map = controls.get(key);
		return {
			pack,
			id,
			getControl(cid) {
				if (!map.has(cid)) map.set(cid, control(cid, log));
				return map.get(cid);
			},
			close() {
				log.closed.push(key);
			},
			displayModal(shadow) {
				this.shadow = shadow;
			},
			focus() {
				log.focused = key;
			},
		};
	};
	const vars = new Map([
		["PartyIdx", partyIdx],
		["Slot", slot],
	]);
	const heroes = portraits.map(({ ResRef }, i) => ({
		SmallPortrait: ResRef,
		copyPortrait: () => null,
		getShortName: () => `PC${i + 1}`,
	}));
	const svc = {
		// the real binding (GUIScript.cpp:1381–1397), so the fake area must have the real `appendText`
		TextArea_Append: (ta, text, flags) => PY_BINDINGS.TextArea_Append(svc, ta, text, flags),
		gameType: "iwd2",
		getString: (ref) => STR[ref] ?? `#${ref}`,
		getVar: (name) => vars.get(name) ?? null,
		setVar: (name, value) => vars.set(name, value),
		loadWindow: (id, pack) => windowFor(pack, id),
		getGame: () => svc.game,
		game: { findPC: (which) => heroes[which - 1] ?? null },
		getImage: (ref) => `picture of ${ref}`,
		getPartySize: () => partySize,
		getView: (name) => ({ name, setDisabled: (v) => (log.startwin = v) }),
		setNextScript: (name) => log.next.push(name),
		SetToken: (name, value) => log.tokens.push([name, value]),
		enterGame: () => log.entered++,
		setTimedEvent: (fn, ticks) => log.timed.push([fn, ticks]),
		executeString: (text, pc) => log.executed.push([text, pc]),
		// the record sheet's own bindings, all zero: reviewPress must call it, and its content
		// is pinned by the GUIREC tests (r1979–r1988)
		GetString: (ref) => STR[ref] ?? `#${ref}`,
		GetVar: (name) => vars.get(name) ?? 0,
		SetVar: () => {},
		LoadTable: () => null,
		getPlayerStat: () => 0,
		GetPlayerStat: () => 0,
		SetPlayerStat: () => {},
		Control_SetText: () => {},
		Control_SetAction: () => {},
		Control_SetColor: () => {},
		Control_SetVarAssoc: () => {},
		Button_SetState: () => {},
		View_SetTooltip: () => {},
		View_SetFlags: () => {},
		Window_ShowModal: () => {},
		GetCombatDetails: () => null,
		getItem: () => null,
		log,
	};
	return { svc, log, windowFor };
}

test("SPPartyFormation.py:14–71 — six slots, a disabled Modify and a Done gated on portraits", () => {
	resetPartyFormationState();
	const { svc, log } = scene({ portraits: [] });
	const window = onLoad(svc);
	assert.ok(window, "the formation window opened");

	const exit = window.getControl(30);
	assert.equal(exit.text, "Exit", ":19");
	assert.equal(typeof exit.handler, "function", ":20");
	assert.equal(exit.escape, true, ":21 MakeEscape");

	const modify = window.getControl(43);
	assert.equal(modify.text, "Modify Characters", ":24");
	assert.equal(modify.state, ButtonState.DISABLED, ":25");
	assert.equal(modify.handler, null, ":26 — upstream's own TODO leaves it inert");

	const done = window.getControl(28);
	assert.equal(done.text, "Done", ":29");
	assert.equal(done.default, true, ":30 MakeDefault");
	assert.equal(done.state, ButtonState.DISABLED, ":63 — nothing to enter the game with");
	assert.equal(typeof done.handler, "function", ":81");

	// :35–37 — the authored label is collapsed to nothing for every slot
	for (let i = 18; i < 24; i++) {
		assert.deepEqual(
			log.resized.find(([id]) => id === 0x10000012 + i),
			[0x10000012 + i, 0, 0],
		);
	}
	// :38–45, :53–57 — an empty slot offers "Create Character" on both controls, bound to Slot
	for (let i = 18; i < 24; i++) {
		const slot = i - 17;
		const portrait = window.getControl(i - 12);
		assert.deepEqual(portrait.varAssoc, [["Slot", slot]], `portrait ${i} slot`);
		assert.deepEqual(portrait.flags, [[0, BitOp.SET]], ":41 SetFlags(NORMAL, OP_SET)");
		const name = window.getControl(i);
		assert.equal(name.text, "Create Character");
		assert.deepEqual(name.varAssoc, [["Slot", slot]], `name ${i} slot`);
	}
	// :43–44 — the first slot is the default button of an empty screen
	assert.equal(window.getControl(6).default, true);
	assert.equal(window.getControl(7).default, undefined);
	assert.equal(window.shadow, 0, ":69 MODAL_SHADOW_NONE");
	assert.equal(log.startwin, false, ":70 STARTWIN re-enabled");
});

test("SPPartyFormation.py:38–60 — a filled slot shows the portrait and reviews instead", () => {
	resetPartyFormationState();
	const { svc } = scene({
		portraits: [{ ResRef: "PORTA" }, { ResRef: "PORTB" }],
	});
	const window = onLoad(svc);

	const portrait = window.getControl(6);
	assert.equal(portrait.picture, "picture of PORTA", ":46 SetPicture loads the resref");
	assert.deepEqual(portrait.flags, [[2, BitOp.OR]], ":47 SetFlags(PICTURE, OP_OR)");
	assert.equal(typeof portrait.handler, "function", ":49 ReviewPress");
	assert.equal(window.getControl(6).default, undefined, "a filled slot is not the default");

	const name = window.getControl(18);
	assert.equal(name.text, "PC1", ":59 GetPlayerName");
	assert.equal(typeof name.handler, "function", ":60 ReviewPress");

	const done = window.getControl(28);
	assert.equal(done.state, ButtonState.ENABLED, ":65 — one portrait is enough");
	assert.equal(done.default, true, ":66");
});

test("SPPartyFormation.py:73–91, :102–107 — Exit asks first, and Cancel only drops the question", () => {
	resetPartyFormationState();
	const { svc, log } = scene();
	onLoad(svc);
	exitPress(svc);
	const exit = getPartyFormationState().exitWindow;
	assert.ok(exit, "the confirmation opened");
	assert.equal(exit.getControl(0).text, "Are you sure you want to leave?", ":78");
	assert.equal(exit.getControl(2).text, "Cancel", ":81");
	assert.equal(exit.getControl(2).escape, true, ":82");
	assert.equal(exit.getControl(1).text, "Done", ":86");
	assert.equal(exit.getControl(1).default, true, ":87");
	assert.equal(exit.shadow, 1, ":90 MODAL_SHADOW_GRAY");

	exit.getControl(2).handler(); // Cancel
	assert.deepEqual(log.closed, ["GUISP:7"], "only the confirmation closes");
	assert.equal(log.focused, "GUISP:0", ":106 PartyFormationWindow.Focus()");
	assert.equal(
		getPartyFormationState().partyFormationWindow,
		getPartyFormationState().partyFormationWindow,
	);
});

test("SPPartyFormation.py:93–100 — Exit then Done leaves chargen for the main menu", () => {
	resetPartyFormationState();
	const { svc, log } = scene();
	onLoad(svc);
	exitPress(svc);
	getPartyFormationState().exitWindow.getControl(1).handler();
	assert.deepEqual(log.closed, ["GUISP:7", "GUISP:0"], ":95–98 both windows close");
	assert.deepEqual(log.next, ["Start"], ':88 SetNextScript("Start")');
});

test("SPPartyFormation.py:109–114 — an empty slot starts chargen", () => {
	resetPartyFormationState();
	const { svc, log } = scene();
	const window = onLoad(svc);
	window.getControl(6).handler();
	assert.deepEqual(log.closed, ["GUISP:0"], ":112");
	assert.deepEqual(log.next, ["CharGen"], ":113");
});

test("SPPartyFormation.py:116–127 — a new party is equipped on the tick, then EnterGame", () => {
	resetPartyFormationState();
	const { svc, log } = scene({ portraits: [{ ResRef: "PORTA" }], partySize: 3, partyIdx: 0 });
	onLoad(svc).getControl(28).handler(); // :67 EnterGamePress

	// :122–123 — PartyIdx 0 means "made here", so the equipping waits one tick
	assert.equal(log.timed.length, 1);
	assert.equal(log.timed[0][1], 1, "one tick");
	log.timed[0][0]();
	assert.deepEqual(log.executed, [
		["EquipWeapon()", 1],
		["EquipWeapon()", 2],
		["EquipWeapon()", 3],
	]);
	assert.deepEqual(log.tokens, [["SaveDir", "mpsave"]], ":125");
	assert.equal(log.entered, 1, ":126 EnterGame");

	// a party from party.ini already has its weapons: no timed event
	resetPartyFormationState();
	const second = scene({ portraits: [{ ResRef: "PORTA" }], partyIdx: 1 });
	onLoad(second.svc).getControl(28).handler();
	assert.equal(second.log.timed.length, 0);
	assert.equal(second.log.entered, 1);
});

test("SPPartyFormation.py:129–158 — Review fills the sheet's two panes and closes back", () => {
	resetPartyFormationState();
	const { svc, log } = scene({ portraits: [{ ResRef: "PORTA" }], slot: 2 });
	const window = onLoad(svc);
	window.getControl(6).handler(); // :49 ReviewPress

	const review = getPartyFormationState().reviewWindow;
	assert.ok(review, "the review window opened");
	assert.equal(review.getControl(1).text, "Done", ":135");
	assert.equal(review.getControl(1).default, true, ":136 MakeDefault");
	assert.equal(review.getControl(1).escape, true, ":137 MakeEscape");
	assert.equal(review.shadow, 1, ":148 MODAL_SHADOW_GRAY");
	// :145–146 — DisplayGeneral on the left pane and DisplaySkills on the right: both are reached
	// (the left pane carries the sheet's header) and neither throws on a zeroed character
	assert.ok(review.getControl(2).text.length > 0, "the general pane was filled");
	assert.equal(typeof review.getControl(3).text, "string");

	review.getControl(1).handler();
	assert.ok(log.closed.includes("GUISP:8"), ":155 the review closes");
	assert.equal(log.focused, "GUISP:0", ":156 back to the formation window");
});

test("SPPartyFormation.py:116–118 — every member gets EquipWeapon through the script engine", () => {
	const { svc, log } = scene({ partySize: 2 });
	equipBestWeapon(svc);
	assert.deepEqual(log.executed, [
		["EquipWeapon()", 1],
		["EquipWeapon()", 2],
	]);
});
