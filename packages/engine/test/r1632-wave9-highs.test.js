// r1632 — wave-9 HIGH follow-ups (report: docs/engine/archive/audits/audit-wave9-report.md,
// ledger: docs/engine/found-issues.md). Pins:
//  · w9-GUISC-28  GUIScript name aliasing bridges an uppercase acronym run
//                 (MenuWindow.AIPress → aiPress, GUICommon.GetGUISpellButtonCount)
//  · w9-UI-2      keymap.2da rows dispatch through the script registry, not a
//                 hard-coded list (KeyMap.cpp:125–126)
//  · w9-SCRIPTABLE-1  Actor::IsInvisibleTo is the real law at every consumer
//                 (ValidTarget/GA_NO_HIDDEN, getDefense's attacker/self arms,
//                 Matching::DoObjectChecks)
//  · w9-EFFECTS-1 Spell::AddCastingGlow plays the casting sound on
//                 SFXChannel::Casting and stores the handle on the caster
//  · w9-GAMESCRIPT-1  journal feedback reaches the message window + sound
//  · w9-GUISC-2   bg2/StartOpt.py + bg2/QuitGame.py are ported and registered
//  · MG-4         one owning site for the GetPaperdollImage not-found warning
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY as BUTTON_GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { Table } from "../src/core/Table.js";
import {
	Actor,
	EffectQueue,
	GA,
	IE,
	IF,
	OpcodeParams,
	ScriptableType,
	WEAPON,
} from "../src/index.js";
import { resolveGUIScriptFunction } from "../src/plugins/GUIScript/ScriptModules.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, event() {}, getLevel: () => 0 };

function mkActor(services = {}, stats = {}) {
	const actor = new Actor({ rand: (lo) => lo, ...services });
	actor.registerDefaultPCFs();
	actor.InternalFlags |= IF.INITIALIZED;
	for (const [key, value] of Object.entries(stats)) {
		actor.BaseStats[key] = value;
		actor.Modified[key] = value;
	}
	actor.fxqueue = new EffectQueue(services);
	return actor;
}

// ── w9-GUISC-28: the name alias bridges acronym runs ────────────────────────

test("r1632 w9-GUISC-28: an uppercase acronym run resolves to the camelCase export", () => {
	// MenuWindow.py:277 `def AIPress` is exported as aiPress; the old single-char
	// lowerFirst produced aIPress and the BG2:EE `A` key was dead.
	const aiPress = resolveGUIScriptFunction("MenuWindow", "AIPress");
	assert.equal(typeof aiPress, "function");
	assert.equal(aiPress, resolveGUIScriptFunction("MenuWindow", "aiPress"));
	// GUICommon.py:112 `GetGUISpellButtonCount` → getGUISpellButtonCount
	assert.equal(
		resolveGUIScriptFunction("GUICommon", "GetGUISpellButtonCount"),
		resolveGUIScriptFunction("GUICommon", "getGUISpellButtonCount"),
	);
});

test("r1632 w9-GUISC-28: exact and lowerFirst still win, and a miss stays undefined", () => {
	assert.equal(
		resolveGUIScriptFunction("MenuWindow", "RestPress"),
		resolveGUIScriptFunction("MenuWindow", "restPress"),
	);
	assert.equal(resolveGUIScriptFunction("MenuWindow", "NoSuchFunction"), undefined);
	assert.equal(resolveGUIScriptFunction("NoSuchModule", "Anything"), undefined);
});

// ── w9-UI-2: keymap rows reach the registry ─────────────────────────────────

test("r1632 w9-UI-2: a keymap row outside the old hard-coded list dispatches engine-side", async () => {
	const filesystem = new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("keymap.ini", "Toggle Always Run=R\n");
	const eng = await bootEngine({ filesystem, logger: quiet });
	const control = eng.guiScript.gameControl;
	assert.ok(control, "boot supplies the game control");
	const before = control.AlwaysRun;
	// keymap.2da row `Toggle_Always_Run → GUICommonWindows.ToggleAlwaysRun`
	// (GUICommonWindows.py:388–389) was one of the rows the hard-coded list dropped.
	const handled = eng.guiScript.runKeymapFunction("GUICommonWindows", "ToggleAlwaysRun");
	assert.equal(handled, true, "the registry dispatches the row");
	assert.equal(control.AlwaysRun, !before, "and the ported function actually ran");
});

test("r1632 w9-UI-2: an unported row is still reported (rule 12) and reports unhandled", async () => {
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	const eng = await bootEngine({ filesystem, logger: quiet });
	// (r1654: ActionsWindow's rows all resolve now, so the unported example is a
	// module this port does not carry at all.)
	assert.equal(
		eng.guiScript.runKeymapFunction("FloatMenuWindow", "FloatMenuSelectPreviousPC"),
		false,
	);
});

// ── w9-SCRIPTABLE-1: the real IsInvisibleTo law is consulted ────────────────

test("r1632 w9-SCRIPTABLE-1: GA_NO_HIDDEN consults the real IsInvisibleTo (Actor.cpp:11556–11586)", () => {
	const hidden = mkActor({}, { [IE.IE_STATE_ID]: IE.STATE_INVISIBLE });
	assert.equal(hidden.validTarget(GA.NO_HIDDEN, null), false, "invisible target refused");
	// a SEEINVISIBLE actor checker sees through it (:11494–11497)
	const seer = mkActor({}, { [IE.IE_SEEINVISIBLE]: 1 });
	assert.equal(seer.Type, ScriptableType.ST_ACTOR);
	assert.equal(hidden.validTarget(GA.NO_HIDDEN, seer), true, "the seer bypasses the veto");
	// sanctuary counts under flags&4
	const sanctuary = mkActor();
	sanctuary.hasSpellState = (state) => state === OpcodeParams.SS_SANCTUARY;
	assert.equal(sanctuary.isInvisibleTo(null, 4), true);
	assert.equal(sanctuary.validTarget(GA.NO_HIDDEN, null), false);
});

test("r1632 w9-SCRIPTABLE-1: getDefense strips the dex bonus to an invisible attacker (Actor.cpp:7323–7335)", () => {
	const target = mkActor({ damageInfo: () => null });
	target.AC.SetNatural(5);
	target.AC.SetDexterityBonus(3, 1);
	const visible = mkActor();
	const hiddenAttacker = mkActor(
		{},
		{
			[IE.IE_STATE_ID]: IE.STATE_INVISIBLE,
			[IE.IE_BACKSTABDAMAGEMULTIPLIER]: 2,
		},
	);
	// ArmorClass.GetTotal() = natural + dex = 8 either way; the invisible melee
	// backstabber strips the 3-point dex bonus on top.
	assert.equal(target.getDefense(0, WEAPON.MELEE, visible), 8);
	assert.equal(target.getDefense(0, WEAPON.MELEE, hiddenAttacker), 5);
});

test("r1632 w9-SCRIPTABLE-1: getDefense adds +4 AC while the target itself is invisible (Actor.cpp:7337–7339)", () => {
	const target = mkActor({ third: false, damageInfo: () => null });
	target.AC.SetNatural(5);
	target.Modified[IE.IE_STATE_ID] |= IE.STATE_INVISIBLE;
	const attacker = mkActor();
	assert.equal(target.getDefense(0, 0, attacker), 9, "5 + 4 for improved invisibility");
});

// ── w9-GUISC-2: StartOpt / QuitGame / DemoEnd are ported and registered ─────

/** A Window stand-in carrying only what the pages touch. */
function mkWindow(controls, pack = "") {
	const win = {
		windowId: 0,
		frame: { x: 0, y: 0, w: 1024, h: 768 },
		pack,
		controls: new Map(Object.entries(controls)),
		closed: false,
		focused: false,
		bg: null,
		getControl: (id) => win.controls.get(String(id)) ?? null,
		addSubview: (view) => view,
		deleteControl: (id) => win.controls.delete(String(id)),
		close() {
			win.closed = true;
		},
		focus() {
			win.focused = true;
		},
		setBackground(mosaic) {
			win.bg = mosaic;
		},
	};
	return win;
}

function mkControl() {
	return {
		text: "",
		state: 0,
		disabled: true,
		actions: new Map(),
		setText(v) {
			this.text = v;
		},
		setDisabled(v) {
			this.disabled = v;
		},
		setAction(type, fn) {
			this.actions.set(type, fn);
		},
		// GButton.MakeDefault/MakeEscape (GUIClasses.py:349–353) are the REAL
		// Button methods: the mock only records SetHotKey. A mock that defined
		// makeEscape/makeDefault itself could not fail if Button lost them
		// (W10-GUISB-2/-3, r1656).
		setHotKey(key, mod, global) {
			this.hotKey = { key, mod, global };
			return true;
		},
		makeEscape: Button.prototype.makeEscape,
		makeDefault: Button.prototype.makeDefault,
		setState(v) {
			this.state = v;
		},
		setFlags(v, op) {
			this.flags = op === BitOp.OR ? (this.flags | v) >>> 0 : v;
		},
		setPicture(p) {
			this.picture = p;
		},
	};
}

test("r1632 w9-GUISC-2: StartOpt binds the GUIOPT 13 page to the ported option screens (StartOpt.py:12–56)", async () => {
	const { onLoad } = await import("../src/GUIScripts/StartOpt.js");
	const controls = {};
	for (const id of [7, 8, 9, 11, 12, 13, 15]) controls[id] = mkControl();
	for (const id of [7, 8, 9, 11]) controls[id].state = ButtonState.DISABLED;
	const win = mkWindow(controls, "GUIOPT");
	controls[13].removeFromSuperview = () => win.controls.delete("13");
	const scripts = [];
	const services = [];
	const svc = {
		gameType: "bg2ee",
		oldgame: 0,
		version: "test",
		getVar: () => 0,
		getString: (ref) => `str${ref}`,
		getScreenSize: () => ({ w: 800, h: 600 }),
		getFont: () => null,
		getMosaic: () => ({}),
		loadWindow: (id, pack) => (pack === "GUIOPT" && id === 13 ? win : null),
		setNextScript: (name) => scripts.push(name),
		soundCount: 0,
		gs: {},
	};
	const page = onLoad(svc);
	assert.equal(page, win);
	// StartOpt.py:33 — BG2:EE drops one of its two titles (which: OPTTITLE-1, gui-start.test.js)
	// and fills the Movies button (:28–31)
	assert.equal(win.getControl(13), null, "control 13 deleted");
	assert.equal(controls[12].text, "str15415");
	controls[12].actions.get(ControlAction.Click)();
	assert.deepEqual(scripts, ["GUIMOVIE"]);
	// the three option buttons and the Return button are enabled and labelled (:44–54)
	for (const [id, ref] of [
		[8, 17164],
		[9, 17165],
		[7, 17162],
		[11, 12896],
	]) {
		// SetStatus(IE_GUI_BUTTON_ENABLED) → Button::SetState (GUIScript.cpp:1773–1796)
		assert.equal(controls[id].state, ButtonState.UNPRESSED, `control ${id} enabled`);
		assert.equal(controls[id].text, `str${ref}`);
	}
	controls[11].actions.get(ControlAction.Click)();
	assert.equal(win.closed, true, "Return closes the page");
	assert.equal(controls[11].hotKey?.key, BUTTON_GEM_KEY.ESCAPE, "and is the ESC key (MakeEscape)");
	assert.equal(win.focused, true);
	void services;
});

test("r1632 w9-GUISC-2: QuitGame quits and hands over to DemoEnd or Start (QuitGame.py:10–17)", async () => {
	const { onLoad } = await import("../src/GUIScripts/QuitGame.js");
	const scripts = [];
	let quits = 0;
	const svc = (varValue) => ({
		quitGame: () => quits++,
		getVar: (name) => (name === "QuitGame3" ? varValue : 0),
		setNextScript: (name) => scripts.push(name),
	});
	onLoad(svc(-1));
	onLoad(svc(0));
	assert.equal(quits, 2, "GemRB.QuitGame on both paths");
	assert.deepEqual(scripts, ["DemoEnd", "Start"]);
});

test("r1632 w9-GUISC-2: DemoEnd walks splashsc one picture at a time (DemoEnd.py:18–45)", async () => {
	const demoEnd = await import("../src/GUIScripts/DemoEnd.js");
	const controls = { 0: mkControl() };
	const win = mkWindow(controls, "demoend");
	// A real core Table, not a mock: the port once read `table.getValue`, which the
	// Table class never had, so every slide was blank on real data (CHU-28).
	const splashsc = new Table("2DA V1.0\n*\n RESREF\n0 SPLASH1\n1 SPLASH2\n", "SPLASHSC");
	let nextScript = null;
	controls[0].flags = 0x8000; // a stray bit OP_SET must clear (DemoEnd.py:23)
	const svc = {
		loadWindow: (id, pack) => (id === 0 && pack === "demoend" ? win : null),
		loadTable: () => splashsc,
		getPicture: (ref) => ({ ref }),
		setNextScript: (name) => {
			nextScript = name;
		},
	};
	assert.equal(demoEnd.onLoad(svc), win);
	assert.equal(controls[0].picture.ref, "SPLASH1", "first slide");
	assert.equal(controls[0].flags, ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, ":23 OP_SET, not OR");
	assert.equal(controls[0].hotKey?.key, BUTTON_GEM_KEY.RETURN, "MakeDefault binds GEM_RETURN");
	assert.equal(win.focused, true);
	demoEnd.nextPress(svc);
	assert.equal(controls[0].picture.ref, "SPLASH2", "second slide");
	demoEnd.nextPress(svc);
	assert.equal(nextScript, "Start", "past the last row → main menu");
});

// ── w9-GAMESCRIPT-2 / w9-SCRIPTABLE-5: rule-21 bound + live clock seams ─────

test("r1632 w9-GAMESCRIPT-2: AddStoreItem refuses a negative repeat count instead of looping forever (Actions.cpp:7860)", async () => {
	const { actionLinksBatch } = await import("../src/core/GameScript/ActionLinks.js");
	const handler = Object.fromEntries(actionLinksBatch.map(([name, fn]) => [name, fn])).addstoreitem;
	const added = [];
	const store = { addItem: (item) => added.push(item) };
	const gameData = {
		getStore: (ref) => (ref === "STO1" ? store : null),
		saveStore() {},
		getItem: () => null,
		freeItem() {},
	};
	const runtime = {
		gameData,
		matching: { game: { services: { gameData } } },
		hasFeature: () => false,
	};
	const action = (repeat) => ({
		int0Parameter: repeat,
		int1Parameter: 0,
		int2Parameter: 0,
		string0Parameter: "",
		string1Parameter: "",
		resref0Parameter: "STO1",
		resref1Parameter: "SW1H01",
		objects: [],
	});
	// upstream's `while (int0--)` would never terminate on a negative count and the
	// store would grow until the process died — the port refuses it (rule 21).
	handler(null, action(-1), runtime);
	assert.equal(added.length, 0, "negative count adds nothing");
	handler(null, action(3), runtime);
	assert.equal(added.length, 3, "a positive count still repeats");
});

test("r1632 w9-SCRIPTABLE-5: the actor services read the live RealTime/Ticks clock (Actor.cpp:2842–2845, 2886)", () => {
	const game = { gameTime: 100, realTime: 500, Ticks: 42, combatCounter: 0 };
	const actor = mkActor({ game });
	const svc = actor.svc();
	assert.equal(svc.realTime, 500, "Game::RealTime reaches the chargen guard");
	assert.equal(svc.ticks, 42, "Game::Ticks reaches the immobile step reset");
	// the seams are re-read per call, so a rotating clock is visible immediately
	game.realTime = 5000;
	game.Ticks = 99;
	assert.equal(actor.svc().realTime, 5000);
	assert.equal(actor.svc().ticks, 99);
});
