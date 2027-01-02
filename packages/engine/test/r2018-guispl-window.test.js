// SPDX-License-Identifier: GPL-2.0-or-later
// r2018 — IWD2's spellbook window and its three sub-windows (iwd2/GUISPL.py slice 2).
//
//   * InitSpellBookWindow (`:21–65`): nine level radios bound backwards with `SpellBookSpellLevel`,
//     24 memorised slots with the black 160-alpha border and `Memorized`, eight locked book buttons
//     whose right press opens the info page, four book radios with `SelectedBook`, the 92/93 cycle
//     arrows carrying GEM_LEFT/GEM_RIGHT, and control 54 as both scrollbar and event proxy.
//   * UpdateSpellBookWindow (`:128–242`): the arrows' end-disabling and direction values, the
//     memorised page's depleted-stack law (partial → unmemorise, whole → ask), the known page from
//     `SpellTopIndex`, the two counter forms (sorcerer books divide by the known count) and the
//     `SpellTopIndex` range `[0, known - 8]`.
//   * The sub-windows (`:261–348`) resolve the spell three different ways and bind their buttons by
//     strref; the memorise path (`:298–324`) flashes the landing slot and repaints on the flash.
//   * UnmemoSpell (`:362–380`) names the missing-index case upstream would call the binding with.

import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, toggleLogging } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { getGuiDictionary, getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import { Window } from "../src/core/GUI/Window.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import {
	changeBook,
	getCurrentPC,
	initSpellBookWindow,
	newSpellBookWindow,
	onSpellBookMemorizeSpell,
	onSpellBookRemoveSpell,
	onSpellBookUnmemorizeSpell,
	openSpellBookSpellInfoWindow,
	openSpellBookSpellRemoveWindow,
	resetCurrentPC,
	selectedNewPlayer,
	spellBookCycle,
	unmemoSpell,
	updateSpellBookWindow,
} from "../src/GUIScripts/iwd2/GUISPL.js";

/* --------------------------------------------------------------------- logging --- */

const lines = [];
addLogWriter({
	writeLogMessage(msg) {
		// The module's own lines plus the shared GUIScript binding refusals they delegate to
		// (UnmemorizeSpell's "Spell not found!", GUIScript.cpp:8769–8771).
		if (msg.owner === "iwd2/GUISPL" || msg.owner === "GUIScript") {
			lines.push([msg.level, msg.message, msg.owner]);
		}
	},
	flush() {},
});
toggleLogging(true);
const taken = () => lines.splice(0, lines.length);

beforeEach(() => {
	ScriptEngine.GUIDict.clear();
	getGuiDictionary().clear();
	hotKeys.length = 0;
	modals.length = 0;
	closedWindows.length = 0;
	resetCurrentPC();
	taken();
});

/* --------------------------------------------------------------------- harness --- */

const hotKeys = [];
const modals = [];
const closedWindows = [];

function makeWindow(ids) {
	const window = new Window(new Region(0, 0, 400, 300));
	const proxies = [];
	// The real SetEventProxy needs an authored ScrollView; the law is "54 becomes the proxy".
	window.setEventProxy = (proxy) => proxies.push(proxy);
	window.proxies = proxies;
	// setHotKey(…, global) registers with the window manager's event tap (Button.cpp:694–702).
	window.manager = {
		// Window.displayModal asks the manager to take the window (Window.cpp:73–77).
		presentModalWindow: (win) => {
			modals.push(win);
			return true;
		},
		dismissModalWindow: (win) => {
			const at = modals.indexOf(win);
			if (at !== -1) modals.splice(at, 1);
		},
		// Window.close() hands a DestroyOnClose window to the manager (Window.cpp:33–40) —
		// WindowManager::CloseWindow deletes it, so the fake drops it from the display here.
		closeWindow: (win) => {
			closedWindows.push(win);
			win.setVisible(false);
		},
		orderBack: () => {},
		events: {
			registerHotKeyCallback: (_fn, key) => {
				hotKeys.push(key);
				return true;
			},
			unregisterHotKeyCallback: () => true,
		},
	};
	for (const id of ids) {
		const button = new Button(new Region(0, 0, 20, 20));
		button.controlId = id;
		window.addSubview(button);
	}
	return window;
}

const MEMO_IDS = Array.from({ length: 24 }, (_, i) => 6 + i);

/** Every control the window touches: levels, memorised slots, book spells, books, arrows, labels. */
const FULL_IDS = [
	...MEMO_IDS,
	88,
	89,
	90,
	91,
	92,
	93,
	54,
	1,
	0xfffffff,
	0x10000004,
	...Array.from({ length: 9 }, (_, i) => 55 + i),
	...Array.from({ length: 8 }, (_, i) => 30 + i),
	...Array.from({ length: 24 }, (_, i) => 0x1000003f + i),
	...Array.from({ length: 8 }, (_, i) => 0x10000025 + i),
];

/** A spellbook that answers every binding the window calls and records the transactions. */
function makeBook({ memorizable = {}, known = {}, memorized = {}, memorizedCount = {} } = {}) {
	const calls = [];
	return {
		calls,
		getMemorizableSpellsCount(type, level) {
			return memorizable[`${type}|${level}`] ?? 0;
		},
		getKnownSpellsCount: (type, level) => known[`${type}|${level}`]?.length ?? 0,
		getKnownSpell: (type, level, index) => known[`${type}|${level}`]?.[index] ?? null,
		getMemorizedSpellsCount: (type, level, castable) => {
			const key = `${type}|${level}`;
			if (memorizedCount[key] === undefined) return memorized[key]?.length ?? 0;
			return castable ? memorizedCount[key] : (memorized[key]?.length ?? 0);
		},
		getMemorizedSpell: (type, level, index) => memorized[`${type}|${level}`]?.[index] ?? null,
		memorizeSpell(ks, usable) {
			calls.push(["memorizeSpell", ks.SpellResRef, usable]);
			return true;
		},
		unmemorizeSpell(ref, deplete, flags) {
			calls.push(["unmemorizeSpell", ref, deplete, flags]);
			return true;
		},
		unmemorizeKnownSpell(ms) {
			calls.push(["unmemorizeKnownSpell", ms.SpellResRef]);
			return true;
		},
	};
}

function makeSvc({ book = makeBook(), subWindows = {}, vars = null, spells = {} } = {}) {
	// One dictionary, as in the game: Control.bindDictVariable re-syncs a bound control
	// from the GUI dictionary (Control.cpp:170–200), so a test-local Map would desync.
	const dict = getGuiDictionary();
	if (vars) for (const [key, value] of vars) dict.set(key, value);
	const pc = {
		InParty: 1,
		getName: () => "Spellcaster",
		getShortName: () => "Spellcaster",
		spellbook: book,
		validTarget: () => true,
		// Button.setPicture fits an oversized sprite by picture.Frame.w (Button.cpp:598–614).
		copyPortrait: () => ({ Frame: { x: 0, y: 0, w: 8, h: 8 } }),
	};
	const sounds = [];
	const wrappedWindows = {};
	const gs = {
		getGame: () => ({ findPC: () => pc }),
		getString: (ref) => `str${ref}`,
		hasFeature: () => false,
		gameData: {
			getSpell: (ref) => spells[ref] ?? { SpellName: 1, SpellDesc: 2, SpellbookIcon: "ISPL" },
			getFactoryResource: () => ({
				cycles: [{ FramesCount: 1 }],
				fps: 0,
				// Button.setPicture needs picture.Frame.w (Button.cpp:598–614).
				getFrame: () => ({ Frame: { x: 0, y: 0, w: 8, h: 8 } }),
				// SpriteAnimation wants currentFrame/nextFrame/flags (GUIAnimation.cpp:62–72).
				getCycle: () => ({
					fps: 0,
					flags: 0,
					gameAnimation: false,
					currentFrame: () => ({ Frame: { x: 0, y: 0, w: 8, h: 8 }, getPalette: () => null }),
					nextFrame: () => null,
					getFrame: () => ({ Frame: { x: 0, y: 0, w: 8, h: 8 }, getPalette: () => null }),
				}),
			}),
			getAnySprite: () => ({ ref: "sprite" }),
		},
	};
	const svc = {
		gs,
		// The shared spellbook law reads the cached Spell through svc.gameData (Spellbook.py:130–151).
		gameData: gs.gameData,
		gameGetSelectedPCSingle: () => pc,
		getString: (ref) => `str${ref}`,
		getVar: (name) => dict.get(name) ?? null,
		setVar(name, value) {
			if (value === null || value === undefined) dict.delete(name);
			else dict.set(name, value);
		},
		loadWindow(id) {
			if (!subWindows[id]) {
				subWindows[id] = makeWindow(id === 3 ? [5, 2, 3, 0x0fffffff] : [3, 0, 1]);
			}
			return subWindows[id];
		},
		getSpell: (ref) => spells[ref] ?? { SpellName: 1, SpellDesc: 2 },
		playSound: (ref) => sounds.push(ref),
	};
	return { svc, gs, pc, book, dict, sounds, subWindows };
}

/** Fire a bound action the way the GUI does (Control::PerformAction). */
const press = (control, action = ControlAction.Click) => control.performAction(action);

/* ------------------------------------------------------------------------ init --- */

test("InitSpellBookWindow binds the level radios, the memorised slots and the book row (:21–65)", () => {
	const window = makeWindow(FULL_IDS);
	const h = makeSvc();
	initSpellBookWindow(window, h.svc);

	for (let i = 0; i < 9; i++) {
		const button = window.getControl(55 + i);
		assert.ok(button.flags & ButtonFlags.RADIOBUTTON, `level ${i} is a radio`);
		assert.deepEqual([button.varName, button.value], ["SpellBookSpellLevel", i]);
		assert.ok(button.actions.size > 0, `level ${i} has its press (:25)`);
	}
	for (let i = 0; i < 24; i++) {
		const button = window.getControl(6 + i);
		assert.ok(button.flags & ButtonFlags.NO_IMAGE, `slot ${i} keeps its own art`);
		assert.ok(button.flags & ButtonFlags.PICTURE, `slot ${i} is a picture button`);
		assert.deepEqual([button.varName, button.value], ["Memorized", i]);
		assert.ok(button.borders[0], `slot ${i} carries the black border (:33)`);
	}
	for (let i = 0; i < 8; i++) {
		const button = window.getControl(30 + i);
		assert.equal(button.state, ButtonState.LOCKED, `book spell ${i} starts locked (:42)`);
		assert.ok(button.actions.size > 0, `book spell ${i} has its right press (:42)`);
	}
	for (let i = 0; i < 4; i++) {
		const button = window.getControl(88 + i);
		assert.ok(button.flags & ButtonFlags.RADIOBUTTON);
		assert.deepEqual([button.varName, button.value], ["SelectedBook", i]);
	}
	assert.ok(hotKeys.includes(GEM_KEY.LEFT), ":55 SetHotKey(GEM_LEFT, 0, True)");
	assert.ok(hotKeys.includes(GEM_KEY.RIGHT), ":57 SetHotKey(GEM_RIGHT, 0, True)");
	assert.equal(window.getControl(54).controlId, 54);
	assert.ok(window.getControl(54).actions.size > 0, "the scrollbar has its OnChange (:61)");
	assert.deepEqual(window.proxies, [window.getControl(54)], ":60 Window.SetEventProxy(ScrollBar)");
});

test("NewSpellBookWindow aliases WIN_SPL, resets the level and paints (:67–71)", () => {
	const window = makeWindow(FULL_IDS);
	const h = makeSvc({ book: makeBook({ memorizable: { "1|0": 2 } }) });
	newSpellBookWindow(window, h.svc);
	assert.ok(getScriptingView("WIN_SPL", 0), 'Window.AddAlias("WIN_SPL") (:68)');
	assert.equal(h.dict.get("SpellBookSpellLevel"), 0);
	assert.equal(window.getControl(0xfffffff).text, "Spellcaster", "the name label (:156)");
});

/* ----------------------------------------------------------------------- cycle --- */

test("SpellBookCycle selects the neighbour radio and repaints (:102–109)", () => {
	const window = makeWindow(FULL_IDS);
	const h = makeSvc({ book: makeBook({ memorizable: { "1|0": 2, "6|0": 1, "0|0": 1 } }) });
	newSpellBookWindow(window, h.svc);
	const right = window.getControl(93);
	right.value = 2; // the cycle arrow's direction, as the last repaint set it
	spellBookCycle(h.svc, right);
	assert.equal(window.getControl(90).state, ButtonState.SELECTED, "radio 88 + 2 selected");
	assert.equal(h.dict.get("SelectedBook"), 2, "the repaint followed the radio");
	right.value = 0;
	getGuiDictionary().set("SelectedBook", 2);
	assert.equal(spellBookCycle(h.svc, right), null, "a keymap press with no book is a no-op");
	assert.equal(getGuiDictionary().get("SelectedBook"), 2);
});

test("SelectedNewPlayer runs once per actor because it resets the scrollbar (:84–96)", () => {
	const window = makeWindow([54]);
	const scrolls = [];
	window.getControl(54).scrollTo = (point) => scrolls.push(point);
	const h = makeSvc();
	selectedNewPlayer(h.svc, window);
	assert.deepEqual(scrolls, [{ x: 0, y: 0 }], ":91 ScrollBar.ScrollTo(0, 0)");
	assert.equal(getCurrentPC(), h.pc);
	const before = scrolls.length;
	selectedNewPlayer(h.svc, window); // the handler runs far more often than the selection changes
	assert.equal(scrolls.length, before, "a second call for the same actor leaves the scroll alone");
});

/** A window with a real book of two pages, its buttons for the names and a list that remembers where it was sent. */
function twoBooks() {
	const window = makeWindow([...FULL_IDS, ...Array.from({ length: 8 }, (_, i) => 46 + i)]);
	const scrolls = [];
	window.getControl(54).scrollTo = (point) => scrolls.push(point);
	const known = { "1|0": [{ SpellResRef: "SPPR101" }, { SpellResRef: "SPPR102" }] };
	known["6|0"] = [{ SpellResRef: "SPWI101" }];
	known["5|0"] = [{ SpellResRef: "SPWI102" }];
	return { window, scrolls, known };
}

test("the left arrow leads back to the first book, and each change goes to the top of the list (BOOKBACK-1, BOOKTOP-1)", () => {
	const { window, scrolls, known } = twoBooks();
	const h = makeSvc({ book: makeBook({ memorizable: { "1|0": 2, "6|0": 1 }, known }) });
	newSpellBookWindow(window, h.svc);
	press(window.getControl(93));
	assert.equal(h.dict.get("SelectedBook"), 1);
	press(window.getControl(92));
	assert.equal(h.dict.get("SelectedBook"), 0);
	press(window.getControl(89));
	press(window.getControl(57));
	assert.deepEqual(scrolls, Array(4).fill({ x: 0, y: 0 }));
});

test("the name of a spell does what its icon does, and nothing for a sorcerer (BOOKNAMES-1)", () => {
	const { window, known } = twoBooks();
	const book = makeBook({ memorizable: { "1|0": 2 }, known });
	const h = makeSvc({ book });
	newSpellBookWindow(window, h.svc);
	press(window.getControl(47));
	assert.deepEqual(book.calls.at(-1)?.slice(0, 2), ["memorizeSpell", "SPPR102"]);
	press(window.getControl(47), ControlAction.RightClick);
	assert.ok(h.subWindows[3], "the page about the spell");
	press(window.getControl(50));
	assert.equal(book.calls.length, 1, "an empty line");

	const sorcerer = makeBook({ memorizable: { "5|0": 3 }, known });
	h.pc.spellbook = sorcerer;
	updateSpellBookWindow(h.svc, window);
	press(window.getControl(46));
	press(window.getControl(30));
	assert.deepEqual(sorcerer.calls, [], "the action of the cleric before is gone");
});

/* ---------------------------------------------------------------------- update --- */

function paintedHarness(opts = {}) {
	const window = makeWindow(FULL_IDS);
	const h = makeSvc(opts);
	initSpellBookWindow(window, h.svc);
	// The level radios carry `SpellBookSpellLevel` by association, so the init loop leaves it at
	// 0 (upstream re-sets it explicitly after Init: `NewSpellBookWindow` :70). A test that wants
	// level 1 does what the player does: set it after the window exists.
	if (opts.level !== undefined) h.dict.set("SpellBookSpellLevel", opts.level);
	// Same for the book row: `SetVarAssoc("SelectedBook", i)` mirrors each bind into the
	// dictionary (Control.cpp:190–192), so Init always leaves the first book selected.
	if (opts.selectedBook !== undefined) h.dict.set("SelectedBook", opts.selectedBook);
	viewAddAliasWindow(window);
	return { ...h, window };
}

/** Register the fake window under WIN_SPL so the animation callbacks find it. */
function viewAddAliasWindow(window) {
	window.assignScriptingRef(0, "WIN_SPL");
}

test("UpdateSpellBookWindow disables the arrows at the ends and carries the neighbour (:137–148)", () => {
	const h = paintedHarness({
		book: makeBook({ memorizable: { "1|0": 2, "6|0": 1 } }),
		selectedBook: 1,
	});
	updateSpellBookWindow(h.svc, h.window);
	const left = h.window.getControl(92);
	const right = h.window.getControl(93);
	assert.equal(left.isDisabled(), false, "not the first book");
	assert.equal(left.value, 0);
	assert.equal(right.isDisabled(), true, "no third book");
	assert.equal(right.value, 2);
	assert.equal(
		h.window.getControl(89).state,
		ButtonState.SELECTED,
		"SelectedBook 1 → the second radio",
	);
});

test("UpdateSpellBookWindow paints the memorised page with the depleted-stack law (:163–196)", () => {
	const book = makeBook({
		memorizable: { "1|0": 2, "1|1": 4 },
		memorized: {
			"1|1": [
				{ SpellResRef: "SPPR101", Flags: 0, SpellIndex: 0 },
				{ SpellResRef: "SPPR101", Flags: 0, SpellIndex: 1 },
				{ SpellResRef: "SPPR102", Flags: 4, SpellIndex: 2 },
			],
		},
	});
	const h = paintedHarness({ book, vars: new Map([["SelectedBook", 0]]), level: 1 });
	updateSpellBookWindow(h.svc, h.window);
	// Two aggregated entries: SPPR101 (MemoCount 0, KnownCount 2) and SPPR102 (4/1).
	assert.equal(h.window.getControl(6).state !== ButtonState.FAKEPRESSED, true);
	assert.equal(h.window.getControl(6).isVisible(), true, "the first memorised slot is shown");
	assert.equal(h.window.getControl(0x1000003f).text, "0/2", "the depleted stack's counter");
	assert.equal(h.window.getControl(7).isVisible(), true);
	assert.equal(h.window.getControl(0x10000040).text, "4/1");
	assert.equal(h.window.getControl(8).isVisible(), false, "everything past the list is hidden");
	assert.equal(h.window.getControl(0x10000041).text, "");
});

test("UpdateSpellBookWindow binds a partial stack to unmemorise and a whole one to the remove page (:183–190)", () => {
	const book = makeBook({
		memorizable: { "1|0": 2, "1|1": 4 },
		memorized: {
			"1|1": [
				{ SpellResRef: "SPPR101", Flags: 0, SpellIndex: 0 },
				{ SpellResRef: "SPPR101", Flags: 0, SpellIndex: 1 },
				{ SpellResRef: "SPPR102", Flags: 4, SpellIndex: 2 },
			],
		},
	});
	const h = paintedHarness({ book, vars: new Map([["SelectedBook", 0]]), level: 1 });
	updateSpellBookWindow(h.svc, h.window);
	press(h.window.getControl(6)); // partial stack (:183–187)
	assert.deepEqual(h.sounds.at(-1), "GAM_44", "UnmemoSpell plays GAM_44 (:375)");
	press(h.window.getControl(7)); // whole stack (:188–190)
	assert.ok(h.subWindows[5], "the remove page was loaded (GUISPL:5)");
});

test("UpdateSpellBookWindow paints the known page from SpellTopIndex and sets the range (:198–242)", () => {
	const book = makeBook({
		memorizable: { "1|0": 2, "1|1": 4 },
		known: {
			"1|1": [{ SpellResRef: "SPPR101" }, { SpellResRef: "SPPR102" }, { SpellResRef: "SPPR103" }],
		},
		// Two memorisations of the same spell aggregate into one KnownCount-2 stack, so the
		// counter (max_mem_cnt - KnownCount sum, GUISPL.py:230–233) reads 4 - 2 = 2.
		memorized: {
			"1|1": [
				{ SpellResRef: "SPPR101", Flags: 0, SpellIndex: 0 },
				{ SpellResRef: "SPPR101", Flags: 0, SpellIndex: 1 },
			],
		},
	});
	const h = paintedHarness({
		book,
		vars: new Map([
			["SelectedBook", 0],
			["SpellTopIndex", 1],
		]),
		level: 1,
	});
	updateSpellBookWindow(h.svc, h.window);
	assert.equal(h.window.getControl(30).value, 1, "slot 0 shows known[1]");
	assert.equal(h.window.getControl(31).value, 2);
	assert.equal(h.window.getControl(32).isVisible(), false, "known[3] does not exist");
	assert.equal(h.window.getControl(0x10000025).text, "str1", "the spell name comes from GetString");
	// maxMemCount 4, trueMemCount 2 → two free slots; the scrollbar range is [0, known - 8].
	assert.equal(h.window.getControl(0x10000004).text, "2");
	const scrollBar = h.window.getControl(54);
	assert.equal(scrollBar.varName, "SpellTopIndex");
	assert.equal(scrollBar.value, 1);
	// :241 SetVarAssoc("SpellTopIndex", 1, 0, known - 8): the binding takes unsigned ints
	// (GUIScript.cpp:1859–1862), so 3 - 8 reaches the control as 0xfffffffb.
	assert.deepEqual([scrollBar.min, scrollBar.max], [0, 0xfffffffb], ":241 SetVarAssoc range");
});

test("UpdateSpellBookWindow's sorcerer books hide the memorised page and divide the counter (:222–235)", () => {
	// Book type 0 is IE_IWD2_SPELL_BARD — a sorcerer-style book.
	const book = makeBook({
		memorizable: { "0|0": 1, "0|1": 6 },
		known: { "0|1": [{ SpellResRef: "SPWI101" }, { SpellResRef: "SPWI102" }] },
		memorized: { "0|1": [{ SpellResRef: "SPWI101", Flags: 4, SpellIndex: 0 }] },
		memorizedCount: { "0|1": 4 },
	});
	const h = paintedHarness({ book, vars: new Map([["SelectedBook", 0]]), level: 1 });
	updateSpellBookWindow(h.svc, h.window);
	assert.equal(h.window.getControl(6).isVisible(), false, "no memorised page for a sorcerer book");
	assert.equal(
		h.window.getControl(0x10000004).text,
		"2/6",
		"true_mem_cnt // known_cnt, over the max",
	);
});

test("UpdateSpellBookWindow names a missing PC or window instead of throwing (rule 12)", () => {
	taken();
	assert.equal(
		updateSpellBookWindow({ gameGetSelectedPCSingle: () => null, gs: {} }, makeWindow([])),
		null,
	);
	assert.ok(taken().some(([level]) => level === LogLevel.WARNING));
	taken();
	assert.equal(updateSpellBookWindow(makeSvc().svc, null), null);
	assert.ok(taken().some(([level, text]) => level === LogLevel.WARNING && /no window/.test(text)));
});

/* ----------------------------------------------------------------- sub-windows --- */

test("OpenSpellBookSpellInfoWindow resolves the spell from the pressing control's variable (:261–297)", () => {
	const known = { "1|1": [{ SpellResRef: "SPPR101" }] };
	const memorized = { "1|1": [{ SpellResRef: "SPPR901", Flags: 0, SpellIndex: 0 }] };
	const h = paintedHarness({
		book: makeBook({ memorizable: { "1|0": 2 }, known, memorized }),
		vars: new Map([["SelectedBook", 0]]),
		level: 1,
		spells: {
			SPPR101: { SpellName: 10, SpellDesc: 11, SpellbookIcon: "ISPL" },
			SPPR901: { SpellName: 20, SpellDesc: 21, SpellbookIcon: "ISPL" },
			SPWI123: { SpellName: 30, SpellDesc: 31, SpellbookIcon: "ISPL" },
		},
	});

	// A memorised slot: the index comes from the button value.
	const memorisedButton = { varName: "Memorized", value: 0 };
	openSpellBookSpellInfoWindow(h.svc, memorisedButton);
	assert.equal(h.subWindows[3].getControl(0x0fffffff).text, "str20");
	assert.equal(h.subWindows[3].getControl(3).text, "str21");
	assert.equal(h.subWindows[3].getControl(5).text, "str15416", "the back button (:264)");

	// The action bar carries its own resref.
	openSpellBookSpellInfoWindow(h.svc, { varName: "ActionBar", spellRef: "SPWI123" });
	assert.equal(h.subWindows[3].getControl(0x0fffffff).text, "str30");

	// A book slot indexes the known list.
	openSpellBookSpellInfoWindow(h.svc, { varName: "", value: 0 });
	assert.equal(h.subWindows[3].getControl(0x0fffffff).text, "str10");
});

test("OnSpellBookMemorizeSpell flashes the landing slot and repaints on the flash (:298–324)", () => {
	const book = makeBook({
		memorizable: { "1|0": 2, "1|1": 4 },
		known: { "1|1": [{ SpellResRef: "SPPR101" }, { SpellResRef: "SPPR102" }] },
		memorized: { "1|1": [{ SpellResRef: "SPPR101", Flags: 0, SpellIndex: 0 }] },
	});
	const h = paintedHarness({ book, vars: new Map([["SelectedBook", 0]]), level: 1 });
	// The pressed control is a real Button: its value is the known-spell index (GUISPL.py:212).
	const knownButton = h.window.getControl(31);
	knownButton.setValue(1); // SPPR102 — a new landing slot at index 1
	onSpellBookMemorizeSpell(h.svc, knownButton);
	assert.deepEqual(
		h.book.calls.at(-1),
		["memorizeSpell", "SPPR102", 0],
		":317 MemorizeSpell (enabled defaults to 0, GUIScript.cpp:8719)",
	);
	assert.equal(h.sounds.at(-1), "GAM_24", ":318 PlaySound(GAM_24)");
	// :319–320 — the *pressed* known-spell button flashes, and its animation end runs
	// Complete(), which flashes the landing slot (6 + the aggregated memorised index).
	press(knownButton, ControlAction.EndReached);
	const animBtn = h.window.getControl(7);
	assert.ok(animBtn.animation, "the landing slot flashes (:312–313)");
	assert.ok(animBtn.actions.size > 0, "the flash end repaints (:315)");
});

test("OpenSpellBookSpellRemoveWindow binds remove and cancel by strref (:325–348)", () => {
	const h = makeSvc();
	openSpellBookSpellRemoveWindow(h.svc, {}, 3);
	const window = h.subWindows[5];
	assert.equal(window.getControl(3).text, "str11824", "the question (:329)");
	assert.equal(window.getControl(0).text, "str17507", "remove (:333)");
	assert.equal(window.getControl(0).value, 3, "the spell index rides the button (:334)");
	press(window.getControl(1)); // cancel (:338)
	assert.equal(window.isVisible(), false, "cancel closes the page");
});

test("OnSpellBookRemoveSpell unmemorises then closes the page (:357–361)", () => {
	const h = paintedHarness({
		book: makeBook({ memorizable: { "1|0": 2, "1|1": 4 } }),
		vars: new Map([["SelectedBook", 0]]),
		level: 1,
	});
	const page = makeWindow([0]);
	const remove = page.getControl(0);
	remove.value = 2;
	onSpellBookRemoveSpell(h.svc, remove);
	assert.equal(page.isVisible(), false, "the page closes after the transaction");
	assert.ok(h.window.getControl(8).animation, "the flash runs on 6 + the button's value");
});

test("UnmemoSpell names a missing spell index instead of calling the binding with undefined (:362–380)", () => {
	const h = paintedHarness({
		book: makeBook({ memorizable: { "1|0": 2, "1|1": 4 } }),
		vars: new Map([["SelectedBook", 0]]),
		level: 1,
	});
	const button = { value: 0 };
	unmemoSpell(h.svc, button);
	const animBtn = h.window.getControl(6);
	// The callback upstream reads `btn.Value` from the *animation* button, which has none.
	press(animBtn, ControlAction.EndReached);
	// The animation button carries no spell index (upstream only ever sets icon, tooltip,
	// actions and label on a memorised slot), so the callback passes the control's unset
	// value and the shared binding refuses it: GemRB's GetMemorizedSpell answers null and
	// GemRB_UnmemorizeSpell raises "Spell not found!" (GUIScript.cpp:8768–8771).
	const error = taken().find(([level]) => level === LogLevel.ERROR);
	assert.ok(error, "the refusal is logged");
	assert.match(error[1], /Spell not found!/);
	assert.equal(error[2], "GUIScript", "the binding owns the refusal");
	assert.equal(h.book.calls.length, 0, "nothing was unmemorised");
});
