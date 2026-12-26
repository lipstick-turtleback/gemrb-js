// SPDX-License-Identifier: GPL-2.0-or-later
// r2096 pins: the round-8 spell-selection findings (SPB-1…5) in the chargen limbs of
// LUSpellSelection.js. Oracle: GUIScripts/LUSpellSelection.py — the scroll threshold
// (:225–244 with `ButtonCount` 24 and `ExtraSpellButtons()` :683–689), the memorisation
// page's `SpellBook` gate and its 17253 hint (:331–413), the scrollbar id (:45/:136) and
// the classic-only Cancel 29 (:116–121).
//
// The scene is a fake GUICG window whose `getControl` answers only the ids the shipped
// `GUICG.chu` really authors, so an id upstream does not read (BG2:EE's 1000 and 29)
// resolves to null exactly as it does in the game. `getWindow(0, "GUICG")` is satisfied by
// the first scene's main window, registered once with the ScriptEngine (a second alias for
// the same group+id is refused by design).
import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import {
	registerScriptableWindow,
	WindowScriptingRef,
} from "../src/core/GUI/GUIScriptInterface.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { openSpellsWindow } from "../src/GUIScripts/LUSpellSelection.js";
import { Actor } from "../src/index.js";

const STR = {
	33381: "You must pick a specialist spell first.",
	17250: "Select spells to learn.",
	17253: "Select spells to memorize.",
	10345: "Level SPELLLEVEL",
	17189: "Memorize spells",
	11973: "Done",
	13727: "Back",
	34210: "Recommend",
};

/** A 2DA stand-in: `rows` maps rowName -> { colName: value }. */
const table = (rows) => ({
	queryFieldSigned: (row, col) => rows?.[String(row)]?.[String(col)] ?? 0,
	queryField: (row, col) => String(rows?.[String(row)]?.[String(col)] ?? ""),
	getRowCount: () => Object.keys(rows ?? {}).length,
});

/** A control that records what the script does to it. */
function control(id, log) {
	const c = {
		controlId: id,
		text: "",
		disabled: null,
		handler: null,
		hotkey: null,
		state: null,
		setText(t) {
			c.text = String(t);
			return c;
		},
		setDisabled(v) {
			c.disabled = Boolean(v);
			return c;
		},
		setAction(action, fn) {
			// `ControlAction.Click` is an enum member, not a string: any bound function on a
			// control's action list is the click handler the port would dispatch.
			if (typeof fn === "function") c.handler = fn;
			else if (fn === null) c.handler = null;
			log.actions.push([id, typeof fn]);
			return c;
		},
		setHotKey(k) {
			c.hotkey = k;
			return c;
		},
		setState(s) {
			c.state = s;
			log.states.push([id, s]);
			return c;
		},
		setFlags: () => c,
		setTooltip: () => c,
		setBorder: () => c,
		setImage: () => c,
		setPicture: () => c,
		setVisible(v) {
			c.visible = Boolean(v);
			log.visible.push([id, Boolean(v)]);
			return c;
		},
		setValueRange(lo, hi) {
			c.range = [lo, hi];
			log.ranges.push([id, lo, hi]);
			return c;
		},
		setValue(v) {
			c.value = v;
			return c;
		},
		getValue() {
			return c.value ?? 0;
		},
		frame: new Region(0, 0, 16, 16),
		setFrame(region) {
			c.frame = region;
			return c;
		},
	};
	return c;
}

/** A window the scripting layer accepts: `registerScriptableWindow` wants the ref pair. */
function fakeWindow(manager) {
	const win = {
		// positionCharGenWin (CharGenCommon.js:62–67) reads `frame` and calls
		// `setFrameOrigin`; the View API that carries them is what a CHU window has.
		frame: new Region(0, 0, 640, 480),
		Frame() {
			return win.frame;
		},
		setFrame(region) {
			win.frame = region;
			return win;
		},
		setFrameOrigin(point) {
			win.frame = new Region(point.x, point.y, win.frame.w, win.frame.h);
			return win;
		},
		manager,
		scriptingRefs: [],
		firstScriptingRef: () => win.scriptingRefs[0] ?? null,
		// View.assignScriptingRef (View.cpp:937–946) — the alias must reach the ScriptEngine,
		// which is where `getWindow(0, "GUICG")` looks it up.
		assignScriptingRef(id, group) {
			const ref = new WindowScriptingRef(win, id, group);
			if (!ScriptEngine.registerScriptingRef(ref)) return null;
			win.scriptingRefs.push(ref);
			return ref;
		},
		focus() {},
		displayModal() {},
		close() {},
	};
	return win;
}

/** Only the first scene can hold the `GUICG` main alias; later ones reuse it. */
let guiMainRegistered = false;

/**
 * A chargen spell-picker scene. `authored` lists the ids the CHU really has; anything else
 * resolves to null. A classic chargen creates its own scrollbar (1000) through
 * `createScrollbarTemplate`, so those scenes exercise the template path.
 */
function scene({ gameType = "bg1", spells = 3, authored = null } = {}) {
	const log = { actions: [], states: [], visible: [], ranges: [] };
	const main = fakeWindow(null);
	const window = fakeWindow(null);
	const ids = new Set(
		authored ?? [
			0,
			0x10000000,
			0x1000001b,
			27,
			41,
			43,
			24,
			...Array.from({ length: 24 }, (_, i) => i + 2),
		],
	);
	const controls = new Map();
	const get = (id) => {
		if (!controls.has(id)) controls.set(id, control(id, log));
		return controls.get(id);
	};
	for (const id of ids) get(id);
	window.getControl = (id) => controls.get(id) ?? null;
	window.addSubview = (sub) => {
		if (sub?.controlId === undefined) return;
		controls.set(sub.controlId, sub);
		const visible = sub.setVisible?.bind(sub);
		sub.setVisible = (v) => {
			log.visible.push([sub.controlId, Boolean(v)]);
			sub.visible = Boolean(v);
			return visible?.(v) ?? sub;
		};
		const range = sub.setValueRange?.bind(sub);
		sub.setValueRange = (lo, hi) => {
			log.ranges.push([sub.controlId, lo, hi]);
			sub.range = [lo, hi];
			return range?.(lo, hi) ?? sub;
		};
		const action = sub.setAction?.bind(sub);
		sub.setAction = (kind, fn) => {
			log.actions.push([sub.controlId, typeof fn]);
			if (String(kind).toLowerCase().includes("click")) sub.handler = fn ?? null;
			return action?.(kind, fn) ?? sub;
		};
	};
	if (!guiMainRegistered) {
		registerScriptableWindow(main, "GUICG", 0);
		guiMainRegistered = true;
	}
	const spellData = {};
	for (let i = 1; i <= spells; i++) {
		const ref = `SPWI1${String(i).padStart(2, "0")}`;
		spellData[ref] = {
			Name: ref,
			SpellResRef: ref,
			PrimaryType: 0,
			ExclusionSchool: 0,
			SpellLevel: 1,
			SpellName: 1000 + i,
			SpellDesc: 2000 + i,
		};
	}
	const vars = new Map();
	const svc = {
		gameType,
		setVar: (name, value) => vars.set(name, value),
		getVar: (name) => vars.get(name) ?? 0,
		gameData: {
			loadTable: (name) => {
				const ref = String(name).toUpperCase();
				// rows are spell levels; column 1 is the slot gate the script tests first
				if (ref === "MXSPLWIZ") return table({ 1: { 1: 3 }, 2: { 1: 3 } });
				if (ref === "SPELLS") return table({ MAGE: { 1: spells } });
				if (ref === "SPLWIZKN") return table({ 1: { 1: 1 }, 2: { 1: 2 } });
				if (ref === "SPLAUTOP") return table({ 0: { 0: "SPWI101" } });
				return null;
			},
			getSpell: (ref) => spellData[String(ref).toUpperCase()] ?? null,
			getFactoryResource: () => ({
				cycles: [{ FramesCount: 1 }],
				getFrame: () => ({ Frame: { w: 16, h: 16 } }),
			}),
		},
		getString: (ref) => STR[ref] ?? `#${ref}`,
		getTokenDictionary: () => new Map(),
		SetToken() {},
		loadWindow: () => window,
		setNextScript: (name) => {
			log.nextScript = name;
		},
	};
	const pc = new Actor({ gameData: svc.gameData });
	pc.learnSpell = () => 0; // LSR_OK
	return { svc, window, get, log, pc, vars };
}

/** Press a button's click handler, failing loudly when the port left it unbound. */
function press(c) {
	assert.equal(typeof c.handler, "function", `control ${c.controlId} has a click handler`);
	c.handler(c);
}

test("SPB-1: a 25-spell chargen page scrolls at ButtonCount 24 (LUSpellSelection.py:228–241)", () => {
	const full = scene({ gameType: "bg2", spells: 25 });
	openSpellsWindow(full.pc, "MXSPLWIZ", 1, 1, 0, full.svc, { chargen: true });
	assert.deepEqual(full.log.visible.at(-1), [1000, true], "25 spells exceed 24 + 0");
	assert.deepEqual(
		full.log.ranges.at(-1),
		[1000, 0, 1],
		"one row more, and no empty one (LISTTOP-1)",
	);
	assert.equal(full.get(1000).value, 0, "the page opens at the top");

	const fits = scene({ gameType: "bg2", spells: 24 });
	openSpellsWindow(fits.pc, "MXSPLWIZ", 1, 1, 0, fits.svc, { chargen: true });
	assert.deepEqual(fits.log.visible.at(-1), [1000, false], "24 spells fit the grid exactly");
});

test("SPB-1b: a level-up measures from 24 and gates at 24 + ExtraSpellButtons (:228–241)", () => {
	const authored = [0, 40, 41, 42, 43, 0x10000018, ...Array.from({ length: 25 }, (_, i) => i)];
	const at25 = scene({ gameType: "bg2ee", spells: 25, authored });
	openSpellsWindow(at25.pc, "MXSPLWIZ", 2, 1, 0, at25.svc);
	assert.deepEqual(at25.log.visible.at(-1), [1000, false], "24 + 1 = 25, so 25 spells fit");

	const at26 = scene({ gameType: "bg2ee", spells: 26, authored });
	openSpellsWindow(at26.pc, "MXSPLWIZ", 2, 1, 0, at26.svc);
	assert.deepEqual(at26.log.visible.at(-1), [1000, true], "26 exceeds 25");
	assert.deepEqual(at26.log.ranges.at(-1), [1000, 0, 1], "one row more (LISTTOP-1)");
});

test("BG2:EE chargen has a scroll bar for its icons and the Back button its window authors (GRIDBAR-1, CGSPELL-1)", () => {
	// GUICG:7 authors the description's bar at 40 and Back at 42. Upstream looks for 1000 and 29
	// (:45, :116–121) and finds neither, so the spells after the 24th and the way back were out of reach.
	const { svc, pc, log, get } = scene({
		gameType: "bg2ee",
		spells: 30,
		authored: [
			0,
			40,
			41,
			42,
			43,
			0x10000000,
			0x1000001b,
			...Array.from({ length: 24 }, (_, i) => i + 2),
		],
	});
	const win = openSpellsWindow(pc, "MXSPLWIZ", 1, 1, 0, svc, { chargen: true });
	assert.ok(win, "the picker opened");
	assert.deepEqual(log.visible.filter(([id]) => id === 1000).at(-1), [1000, true]);
	assert.deepEqual(log.ranges.at(-1), [1000, 0, 1], "30 spells, 24 icons, six in a row");
	assert.equal(typeof get(42).handler, "function");
	assert.equal(get(42).text, "#15416", "Back, as on every other page");
});

test("SPB-2/3: only the learned picks are offered, and the page carries 17253 (:331–413)", () => {
	const { svc, pc, get } = scene({ gameType: "bg1", spells: 3 });
	const win = openSpellsWindow(pc, "MXSPLWIZ", 1, 1, 0, svc, { chargen: true });
	assert.ok(win);
	assert.equal(get(27).text, STR[17250], "the learn page carries :473's hint");
	press(get(2)); // learn SPWI101 — the single pick of this level
	assert.equal(get(0x1000001b).text, "0", "the pick is spent");
	assert.equal(
		get(27).text,
		"#2001",
		"pressing shows the spell's description (the TLK has no 2001 here)",
	);
	press(get(0)); // Done → the memorisation pass
	assert.equal(get(27).text, STR[17253], "the memorisation page carries :373's hint");
	assert.equal(get(3).handler, null, "SPWI102 was never learned: no handler (:343–349)");
	assert.equal(typeof get(2).handler, "function", "SPWI101 was learned and stays pressable");
});
