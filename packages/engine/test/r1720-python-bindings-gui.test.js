// SPDX-License-Identifier: GPL-2.0-or-later
// r1720 (parity wave 13, S5-01/S5-02): the GemRB Python module surface
// (GUIScript.cpp:12811–13136) is kept name for name in PY_BINDINGS and installed
// on the port's facade. These tests pin the GUI/Table half of it.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ScriptableType } from "../src/core/Core.js";
import { MAZE_DATA_SIZE, MAZE_MAX_DIM } from "../src/core/Game.js";
import { ButtonState } from "../src/core/GUI/Button.js";
import {
	ControlAction,
	ControlType,
	controlActionKey,
	INVALID_VALUE,
} from "../src/core/GUI/Control.js";
import {
	closeCurrentStore,
	EventFlags,
	getCurrentStore,
	getEventFlag,
	resetEventFlag,
	setBeastsIni,
	setCurrentStore,
	setPartyIni,
	setQuestsIni,
} from "../src/core/Interface.js";
import { IE_INV_ITEM, ItemExtHeader, SLOT_EFFECT } from "../src/core/Inventory.js";
import { GUIBT_COUNT } from "../src/core/Scriptable/PCStatStruct.js";
import { IF, SCR, TRAP } from "../src/core/Scriptable/Scriptable.js";
import { StoreActionFlags, StoreActionType, StoreType } from "../src/core/Store.js";
import { TABLE_NPOS, Table } from "../src/core/Table.js";
import {
	getGameTypeHint,
	installPythonBindings,
	PY_BINDINGS,
} from "../src/plugins/GUIScript/GUIScript.js";

const arm = "2DA V1.0\n0\n        A       B\nROW1    1       2\nROW2    3       4\n";
// `getImage` is the SpriteFromPy ImageMgr seam (PythonConversions.cpp:94–107): a resref
// argument resolves to the sprite this map answers with, exactly as a game resource does.
const images = { fallback: { Frame: { x: 0, y: 0, w: 1, h: 1 }, ref: "fallback" } };
const facade = (extra = {}) =>
	installPythonBindings({
		loadWindow() {},
		getView() {},
		gameControlGetTargetMode: () => 0,
		getImage: (ref) => images[ref] ?? null,
		...extra,
	});

test("the GUI/Table bindings are installed under their upstream names", () => {
	const svc = facade();
	for (const name of [
		"Button_EnableBorder",
		"Button_SetAnchor",
		"Button_SetBorder",
		"Button_SetHotKey",
		"Button_SetItemIcon",
		"Button_SetOverlay",
		"Button_SetPictureClipping",
		"Button_SetPushOffset",
		"Button_SetState",
		"Button_SetActionIcon",
		"Button_SetAnimation",
		"Button_SetPLT",
		"Button_SetPicture",
		"Button_SetSpellIcon",
		"Button_SetSprites",
		"Control_QueryText",
		"Control_SetAction",
		"Control_SetActionInterval",
		"Control_SetColor",
		"Control_SetFont",
		"Control_SetStatus",
		"Control_SetText",
		"Control_SetValue",
		"Control_SetVarAssoc",
		"View_AddAlias",
		"View_AddSubview",
		"View_Focus",
		"View_GetFrame",
		"View_SetBackground",
		"View_SetEventProxy",
		"View_SetFlags",
		"View_SetFrame",
		"View_SetResizeFlags",
		"View_SetTooltip",
		"Window_Focus",
		"Window_SetAction",
		"Window_ShowModal",
		"Scrollable_Scroll",
		"TextArea_Append",
		"TextEdit_SetBufferLength",
		"Table_FindValue",
		"Table_GetColumnCount",
		"Table_GetColumnIndex",
		"Table_GetColumnName",
		"Table_GetRowCount",
		"Table_GetRowIndex",
		"Table_GetRowName",
		"Symbol_GetValue",
		"LoadSymbol",
	]) {
		assert.equal(typeof svc[name], "function", `${name} is not installed`);
	}
	// the alias form resolves onto the svc's own camelCase seam
	let called = 0;
	svc.loadWindow = () => ++called;
	svc.LoadWindow(7, "GUIW", -1);
	assert.equal(called, 1);
});

test("Table bindings read the TableMgr through the Python index law (npos → null)", () => {
	const t = new Table(arm, "test.2da");
	const svc = facade();
	assert.equal(svc.Table_GetRowCount(t), 2);
	assert.equal(svc.Table_GetColumnCount(t), 2);
	assert.equal(svc.Table_GetRowName(t, 1), "ROW2");
	assert.equal(svc.Table_GetColumnName(t, 1), "B");
	assert.equal(svc.Table_GetRowIndex(t, "ROW2"), 1);
	assert.equal(svc.Table_GetColumnIndex(t, "B"), 1);
	assert.equal(svc.Table_GetRowIndex(t, "NOPE"), null);
	assert.equal(svc.Table_GetColumnIndex(t, "NOPE"), null);
	assert.equal(t.getRowIndex("NOPE"), TABLE_NPOS);
	// FindValue(col, value[, start]) then the named-string overload
	assert.equal(svc.Table_FindValue(t, 0, 3), 1);
	assert.equal(svc.Table_FindValue(t, 0, 99), null);
});

test("Symbol_GetValue dispatches string→value and value→string (SymbolMgr.h:31–32)", () => {
	const svc = facade();
	const symbols = {
		getValue: (key) => (typeof key === "number" ? `S${key}` : key === "HP" ? 2 : 0),
	};
	assert.equal(svc.Symbol_GetValue(symbols, "HP"), 2);
	assert.equal(svc.Symbol_GetValue(symbols, 3), "S3");
	assert.equal(svc.Symbol_GetValue(null, "HP"), null, "a missing table is a logged refusal");
});

function spyButton() {
	return {
		calls: [],
		enableBorder(index, enabled) {
			this.calls.push(["enableBorder", index, enabled]);
		},
		setAnchor(x, y) {
			this.calls.push(["setAnchor", x, y]);
		},
		setBorder(index, color, enabled, filled, rect) {
			this.calls.push(["setBorder", index, color, enabled, filled, rect]);
		},
		setHotKey(key, mods, global) {
			this.calls.push(["setHotKey", key, mods, global]);
		},
		setPictureClipping(clip) {
			this.calls.push(["setPictureClipping", clip]);
		},
		setPushOffset(x, y) {
			this.calls.push(["setPushOffset", x, y]);
		},
		setState(state) {
			this.calls.push(["setState", state]);
		},
		setHorizontalOverlay(clip, src, dest) {
			this.calls.push(["setHorizontalOverlay", clip, src, dest]);
		},
		setPicture(pic) {
			this.calls.push(["setPicture", pic]);
		},
	};
}

test("Button bindings forward with upstream's coercions", () => {
	const svc = facade();
	const btn = spyButton();
	svc.Button_EnableBorder(btn, 1, 1);
	svc.Button_SetAnchor(btn, 4, 5);
	svc.Button_SetBorder(btn, 2, { r: 1 }, 1, 0);
	svc.Button_SetPushOffset(btn, -3, 6);
	svc.Button_SetState(btn, 3);
	svc.Button_SetPictureClipping(btn, 0.5);
	assert.deepEqual(btn.calls, [
		["enableBorder", 1, true],
		["setAnchor", 4, 5],
		["setBorder", 2, { r: 1 }, true, false, null],
		["setPushOffset", -3, 6],
		["setState", 3],
		["setPictureClipping", 0.5],
	]);
	// SetOverlay clamps the ratio to 0…1 (:2453–2456)
	btn.calls.length = 0;
	svc.Button_SetOverlay(btn, 2.5, "src", "dest");
	svc.Button_SetOverlay(btn, -1, "src", "dest");
	assert.deepEqual(btn.calls, [
		["setHorizontalOverlay", 1, "src", "dest"],
		["setHorizontalOverlay", 0, "src", "dest"],
	]);
	// SetHotKey has three forms (:2950–3005): None clears, one char is literal,
	// a longer string is a keymap name.
	btn.calls.length = 0;
	svc.Button_SetHotKey(btn, null);
	svc.Button_SetHotKey(btn, "i", 1, 1);
	assert.deepEqual(btn.calls, [
		["setHotKey", 0, 0, false],
		["setHotKey", "i".charCodeAt(0), 1, true],
	]);
	// SetPicture: None clears without consulting the default (:3380–3382, CHU-51); a picture
	// that fails to load falls back to the default, else clears and logs (:3384–3396). Both
	// arguments go through SpriteFromPy, so a resref is resolved (SFB-1, r1968).
	btn.calls.length = 0;
	svc.Button_SetPicture(btn, null, "fallback");
	svc.Button_SetPicture(btn, "missing", "fallback");
	svc.Button_SetPicture(btn, "missing", null);
	assert.deepEqual(btn.calls, [
		["setPicture", null],
		["setPicture", images.fallback],
		["setPicture", null],
	]);
});

test("Control bindings: SetStatus dispatches on the class, SetText on the argument", () => {
	const svc = facade();
	const button = {
		ControlType: ControlType.BUTTON,
		seen: [],
		setState(s) {
			this.seen.push(["state", s]);
		},
		setValue(v) {
			this.seen.push(["value", v]);
		},
	};
	svc.Control_SetStatus(button, 4);
	const slider = {
		ControlType: ControlType.SLIDER,
		setValue(v) {
			this.value = v;
		},
	};
	svc.Control_SetStatus(slider, 7);
	const worldmap = {
		ControlType: ControlType.WORLDMAP,
		setValue() {
			throw new Error("world map must ignore SetStatus");
		},
	};
	svc.Control_SetStatus(worldmap, 9);
	assert.deepEqual(button.seen, [["state", 4]]);
	assert.equal(slider.value, 7);

	const label = {
		ControlType: ControlType.LABEL,
		text: "x",
		setText(t) {
			this.text = t;
		},
	};
	const gs = { getString: (ref) => `ref${ref}` };
	const installed = facade(gs);
	installed.Control_SetText(label, 42);
	assert.equal(label.text, "ref42");
	installed.Control_SetText(label, null);
	assert.equal(label.text, "");
	installed.Control_SetText(label, "literal");
	assert.equal(label.text, "literal");

	const ctrl = {
		value: null,
		setValue(v) {
			this.value = v;
		},
	};
	installed.Control_SetValue(ctrl, 12);
	assert.equal(ctrl.value, 12);
	installed.Control_SetValue(ctrl, null);
	assert.equal(ctrl.value, INVALID_VALUE);

	// SetAction(handler, Action, button, mod, count) packs through
	// ControlActionKey(type, mod, button, count) (Control.cpp:40).
	const actions = [];
	const control = {
		ControlType: ControlType.BUTTON,
		setAction: (key, fn) => actions.push([key, fn]),
	};
	const fn = () => 1;
	installed.Control_SetAction(control, fn, ControlAction.Click, 1, 2, 3);
	assert.deepEqual(actions, [[controlActionKey(ControlAction.Click, 2, 1, 3), fn]]);

	const timed = { setActionInterval: (i) => (timed.interval = i) };
	installed.Control_SetActionInterval(timed);
	assert.equal(timed.interval, 250);
	installed.Control_SetActionInterval(timed, 40);
	assert.equal(timed.interval, 40);
});

test("View/Window bindings: frames, focus guards, modal refusal, scrolling", () => {
	const svc = facade();
	const view = {
		frame: null,
		Frame: () => ({ x: 1, y: 2, w: 3, h: 4 }),
		setFrame(r) {
			this.frame = r;
		},
		getWindow: () => win,
	};
	const win = {
		focused: null,
		modal: null,
		handlers: new Map(),
		setFocused(v) {
			this.focused = v;
		},
		focus() {
			this.focused = "window";
		},
		displayModal(shadow) {
			this.modal = shadow;
			return this.modalOk ?? true;
		},
		setEventHandler(action, handler) {
			this.handlers.set(action, handler);
		},
	};
	assert.deepEqual(svc.View_GetFrame(view), { x: 1, y: 2, w: 3, h: 4 });
	svc.View_SetFrame(view, { x: 9, y: 9, w: 1, h: 1 });
	assert.deepEqual(view.frame, { x: 9, y: 9, w: 1, h: 1 });
	svc.View_Focus(view);
	assert.equal(win.focused, view);
	svc.Window_Focus(win);
	assert.equal(win.focused, "window");
	svc.Window_Focus(win, view);
	assert.equal(win.focused, view);
	// a view of another window is refused (GUIScript.cpp:1471–1474)
	const otherWindow = { ...win, focused: null };
	const foreignView = { getWindow: () => otherWindow };
	assert.equal(svc.Window_Focus(win, foreignView), null, "a foreign subview is a logged refusal");
	svc.Window_ShowModal(win, 2);
	assert.equal(win.modal, 2);
	win.modalOk = false;
	assert.equal(svc.Window_ShowModal(win, 0), null, "a closed window's modal is a logged refusal");

	const scroller = {
		log: [],
		scrollTo(p) {
			this.log.push(["to", p.x, p.y]);
		},
		scrollDelta(p) {
			this.log.push(["delta", p.x, p.y]);
		},
	};
	svc.Scrollable_Scroll(scroller, 10, 20, 1);
	svc.Scrollable_Scroll(scroller, 10, 20);
	assert.deepEqual(scroller.log, [
		["delta", 10, 20],
		["to", 10, 20],
	]);
});

test("TextArea_Append resolves a StrRef, TextEdit_SetBufferLength forwards", () => {
	const svc = facade({ getString: (ref, flags) => `${ref}/${flags}` });
	const ta = {
		text: "",
		appendText(t) {
			this.text += t;
		},
	};
	svc.TextArea_Append(ta, 12, 3);
	svc.TextArea_Append(ta, "raw");
	assert.equal(ta.text, "12/3raw");
	const edit = { setBufferLength: (n) => (edit.length = n) };
	svc.TextEdit_SetBufferLength(edit, 64);
	assert.equal(edit.length, 64);
});

test("every PY_BINDINGS entry resolves to a function or a real guiScriptSvc seam", () => {
	// The string entries alias the camelCase seams `guiScriptSvc()` builds in boot.js; the
	// minimal local facade cannot answer for them, so the seam set comes from that builder
	// (wave-14 S5-03/S6-07: the old check only looked at three stub seams).
	// The facade is `{ ...dialogGuiSvc(), ... }`, so a seam may be defined in either builder;
	// this smoke check accepts any property/method definition in boot.js, and the EE-gated
	// test in r1749 asserts the authoritative version against the booted facade.
	const bootSrc = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	const seams = new Set([...bootSrc.matchAll(/^\t+([A-Za-z_]\w*)\s*[:(,]/gm)].map((m) => m[1]));
	const svc = facade();
	for (const [name, impl] of Object.entries(PY_BINDINGS)) {
		assert.equal(typeof svc[name], "function", `${name} missing after install`);
		if (typeof impl === "string")
			assert.ok(seams.has(impl), `${name} aliases ${impl}, which the facade does not expose`);
		else assert.equal(typeof impl, "function", `${name} is neither`);
	}
});

test("the GUI/Table half of the oracle method table is covered (oracle-gated)", (t) => {
	let cpp;
	try {
		cpp = readFileSync(
			new URL(
				"../../../_refs_/gemrb-master/gemrb/plugins/GUIScript/GUIScript.cpp",
				import.meta.url,
			),
			"utf8",
		).split("\n");
	} catch {
		t.skip("_refs_/gemrb-master is absent");
		return;
	}
	// Wave-14 S5-03: the whole table is asserted, not a filtered family — the filter used to
	// skip exactly the names that were missing.
	const PENDING = new Set();
	const oracle = new Set();
	for (let i = 12810; i < 13136; i++) {
		const m = cpp[i]?.match(/METHOD\(\s*(?:GemRB,\s*)?(\w+)/);
		if (m) oracle.add(m[1].trim());
	}
	assert.ok(oracle.size > 250, `parsed only ${oracle.size} oracle names`);
	for (const name of oracle) {
		if (PENDING.has(name)) continue;
		assert.ok(name in PY_BINDINGS, `${name} has no counterpart in PY_BINDINGS`);
	}
});

test("the already-ported script helpers are reachable under their upstream names", () => {
	const svc = facade();
	// aliased straight onto the ported export (same `(gs, ...)` convention)
	for (const name of [
		"ChangeContainerItem",
		"ConsolidateLoot",
		"DispelEffect",
		"DragItem",
		"DropDraggedItem",
		"GetContainer",
		"GetContainerItem",
		"GetEffects",
		"GetInventoryInfo",
		"GetKnownSpell",
		"IsDraggingItem",
		"LeaveParty",
		"MemorizeSpell",
		"PrepareSpontaneousCast",
		"RemoveSpell",
		"RunRestScripts",
		"SetEquippedQuickSlot",
		"SetupQuickSlot",
		"UnmemorizeSpell",
		"UseItem",
		"TextArea_ListResources",
		"TextArea_SetChapterText",
		"TextArea_SetOptions",
	]) {
		assert.equal(typeof svc[name], "function", `${name} missing`);
	}
	// the journal bindings take the game from the facade, like upstream's GET_GAME()
	const game = { getJournalCount: () => 0 };
	const installed = facade({ getGame: () => game });
	assert.equal(typeof installed.GetJournalSize, "function");
	assert.equal(installed.GetJournalSize(1), 0);
});

function fakeActor(over = {}) {
	return {
		StrRefs: new Array(100).fill(0),
		InParty: 1,
		getGlobalID: () => 33333,
		getClassLevel: (c) => 4 + c,
		getShortName: () => "short",
		getLongName: () => "long",
		getScriptName: () => "script",
		getDefaultName: () => "default",
		getScript: () => "CLASS",
		getSoundFolder: (full) => (full ? "full" : "short"),
		PCStats: { getStateString: () => "state" },
		setName(name, which) {
			this.named = [name, which];
		},
		setScript(ref, index, ai) {
			this.scripted = [ref, index, ai];
		},
		setSoundFolder(s) {
			this.sound = s;
		},
		setDialog(ref) {
			this.dialog = ref;
		},
		getBase: () => 0,
		setBase(stat, value) {
			this.base = [stat, value];
		},
		getMaxEncumbrance: () => 500,
		getDamageReduction: (stat) => stat,
		getAnims: () => ({ getArmourLevel: (col) => `armour${col}` }),
		isDualWielding: () => 1,
		getSpellFailure: (arcane) => (arcane ? 10 : 20),
		getArmorFailure: () => ({ armor: 5, shield: 2 }),
		...over,
	};
}

test("the player/party readouts follow the oracle's index and slot laws", () => {
	const pc = fakeActor();
	const game = {
		selected: [pc],
		partyGold: 100,
		whichFormation: 2,
		formations: [10, 11, 12, 13, 14],
		expansion: 1,
		currentArea: "AR0602",
		gameTime: 300,
		time: { defaultTicksPerSec: 15 },
		vars: { CHAPTER: 3 },
		getGlobal: (name, fallback) => game.vars[name] ?? fallback,
		findPC: (id) => (id === 1 ? pc : null),
		getActorByGlobalID: (id) => (id === 33333 ? pc : null),
		addGold(g) {
			this.partyGold += g;
		},
	};
	const svc = facade({ game, getGame: () => game });

	assert.equal(svc.GetPlayerLevel(1, 2), 6);
	assert.equal(svc.GetPlayerName(1), "short");
	assert.equal(svc.GetPlayerName(1, 1), "long");
	assert.equal(svc.GetPlayerName(1, 2), "script");
	assert.equal(svc.GetPlayerName(1, -1), "default");
	assert.equal(svc.GetPlayerScript(1), "CLASS");
	assert.equal(svc.GetPlayerSound(1), "short");
	assert.equal(svc.GetPlayerSound(1, 1), "full");
	assert.equal(svc.GetPlayerStates(1), "state");
	assert.equal(svc.GetPlayerString(1, 7), 0);
	assert.equal(svc.GetPlayerString(1, 200), null, "an out-of-range verbal slot is a refusal");

	svc.SetPlayerName(1, "Minsc", 1);
	assert.deepEqual(pc.named, ["Minsc", 1]);
	assert.deepEqual(pc.base, [IE.IE_MC_FLAGS, IE.MC_EXPORTABLE]);
	svc.SetPlayerScript(33333, "MYSCRIPT");
	assert.deepEqual(pc.scripted, ["MYSCRIPT", SCR.CLASS, true]);
	svc.SetPlayerSound(1, "MINSCH");
	assert.equal(pc.sound, "MINSCH");
	svc.SetPlayerDialog(1, "MINSCD");
	assert.equal(pc.dialog, "MINSCD");
	svc.SetPlayerString(1, 3, 42);
	assert.equal(pc.StrRefs[3], 42);

	assert.deepEqual(svc.GetSelectedActors(), [33333]);
	assert.equal(svc.GetSelectedSize(), 1);
	assert.equal(svc.GameGetPartyGold(), 100);
	svc.GameSetPartyGold(50, 1);
	assert.equal(svc.GameGetPartyGold(), 150);
	svc.GameSetPartyGold(7);
	assert.equal(svc.GameGetPartyGold(), 7);
	assert.equal(svc.GameGetFormation(), 2);
	assert.equal(svc.GameGetFormation(1), 11);
	assert.equal(svc.GameGetFormation(9), null);
	svc.GameSetFormation(12, 1);
	assert.equal(game.formations[1], 12);
	svc.GameSetFormation(0x10003);
	assert.equal(game.whichFormation, 3);
	assert.equal(svc.GameGetExpansion(), 1);
	assert.equal(svc.GameGetFirstSelectedActor(), 1);
	assert.equal(svc.GetCurrentArea(), "AR0602");
	assert.equal(svc.GetGameTime(), 20);
	assert.equal(svc.GetGameVar("CHAPTER"), 3);
	assert.equal(svc.GetGameVar("NOPE"), 0);

	assert.equal(svc.GetMaxEncumbrance(1), 500);
	assert.equal(svc.GetDamageReduction(1, 2), IE.IE_RESISTCRUSHING, "crushing is the default stat");
	assert.equal(svc.GetDamageReduction(1, 2, 1), IE.IE_RESISTMISSILE);
	assert.equal(svc.GetAvatarsValue(1, 3), "armour3");
	assert.equal(svc.IsDualWielding(1), 1);
	assert.deepEqual(svc.GetSpellFailure(1), { Total: 10, Armor: 5, Shield: 2 });
	assert.deepEqual(svc.GetSpellFailure(1, 1), { Total: 20, Armor: 5, Shield: 2 });
	// a missing actor is a logged refusal, not a TypeError
	assert.equal(svc.GetPlayerLevel(9, 0), null);
});

test("the flow/modal/debug bindings keep upstream's guards", () => {
	const svc = facade();
	// Roll: Dice d Size + Add, every die in 1…Size
	const rolls = new Set();
	for (let i = 0; i < 40; i++) rolls.add(svc.Roll(1, 6, 0));
	for (const r of rolls) assert.ok(r >= 1 && r <= 6, `roll ${r} out of range`);
	assert.equal(svc.Roll(0, 6, 3), 3);
	assert.equal(svc.Roll(3, 1, 0), 3);
	// SetGamma refuses out-of-range values before touching the driver
	assert.equal(svc.SetGamma(-1, 0), null, "a refusal reads as None");
	// ClearActions: IF_NOINT refuses, an idle actor refuses, a moving one stops
	const logs = [];
	const noInt = {
		getInternalFlag: () => IF.NOINT,
		stop: () => logs.push("stop"),
		setModal: (m) => logs.push(["modal", m]),
	};
	svc.ClearActions(noInt, 1);
	assert.deepEqual(logs, [], "IF_NOINT must not break the action");
	const idle = {
		getInternalFlag: () => 0,
		hasMovementInProgress: () => false,
		Modal: { State: 0 },
		objects: {},
		stop: () => logs.push("stop"),
	};
	const busy = {
		getInternalFlag: () => 0,
		hasMovementInProgress: () => true,
		Modal: { State: 0 },
		objects: {},
		stop: () => logs.push("stop"),
		setModal: (m) => logs.push(["modal", m]),
	};
	const gs = { game: { findPC: () => busy, getActorByGlobalID: () => busy } };
	const installed = facade(gs);
	installed.ClearActions(busy, 1);
	assert.deepEqual(logs, ["stop", ["modal", 0]]);
	// Get/SetModalState ride Actor::Modal
	const modalActor = {
		Modal: { State: 2, Spell: "SPWISH01" },
		setModal: (s) => (modalActor.Modal.State = s),
		setModalSpell: (s, spell) => (modalActor.Modal.Spell = spell),
		modalSpellSkillCheck: () => false,
		applyModal: () => logs.push("applied"),
	};
	const svc2 = facade({ game: { findPC: () => modalActor, getActorByGlobalID: () => modalActor } });
	assert.equal(svc2.GetModalState(1), 2);
	svc2.SetModalState(1, 3, "SPDETECT");
	assert.equal(modalActor.Modal.State, 3);
	assert.equal(modalActor.Modal.Spell, "SPDETECT");
	// AddGameTypeHint keeps the heaviest hint
	svc2.AddGameTypeHint("bg2", 10);
	svc2.AddGameTypeHint("iwd2", 5);
	assert.equal(getGameTypeHint(), "bg2");
	svc2.AddGameTypeHint("pst", 50);
	assert.equal(getGameTypeHint(), "pst");
});

test("game-state, slot and exploration bindings forward to the engine law", () => {
	const calls = [];
	const area = {
		explored: null,
		fillExplored(flag) {
			this.explored = flag;
		},
		exploreMapChunk(pos, range, los) {
			calls.push(["chunk", pos.x, pos.y, range, los]);
			return true;
		},
	};
	const game = {
		reputation: 10,
		setReputation(r) {
			this.reputation = r;
		},
		setPartySize(n) {
			calls.push(["partySize", n]);
		},
		setProtagonistMode(mode) {
			calls.push(["protagonist", mode]);
		},
		setControlStatus(bits, op) {
			calls.push(["controlStatus", bits, op]);
			return true;
		},
		// `Game::CurrentArea` is the resref (Game.h:266); the Map is GetCurrentArea().
		currentArea: "AR0602",
		getCurrentArea: () => area,
	};
	const gameControl = {
		last: undefined,
		setLastActor(a) {
			this.last = a;
		},
	};
	const data = {
		getReputationMod: (which) => (which === 8 ? 100 : which === 4 ? 2 : 0),
		checkSpecialSpell: (ref, actor) => (ref === "SPWISH01" && actor ? 1 : 0),
		getItem: (ref) => (ref === "SW1H01" ? { resref: ref } : null),
		// ChangeStoreItem's purchase sound (GUIScript.cpp:7529–7531, STORE17-F3/r2107) reads the
		// item's DROP sound through OverrideSound → getItemSound (GUIScript.cpp:6865–6882).
		getItemSound: () => null,
		freeItem() {},
	};
	const actor = fakeActor({
		validTarget: (flags, self) => flags === 7 && self === actor,
		inventory: {
			getEquippedSlot: () => 5,
			changeItemFlag: (slot, flags, mode) => slot === 111 && mode === 9, // QuerySlot(11)
		},
	});
	const slots = {
		querySlot: (idx) => idx + 100,
		querySlotEffects: () => SLOT_EFFECT.MISSILE,
		findSlot: (idx) => idx + 1,
	};
	Object.assign(game, {
		slotTable: slots,
		findPC: () => actor,
		getActorByGlobalID: () => actor,
	});
	const svc = facade({
		game,
		gameData: data,
		gameControl,
		itemTypes: { canUseItemType: (...args) => (calls.push(["canUse", ...args]), 1) },
	});

	svc.GameSetReputation(18);
	assert.equal(game.reputation, 18);
	// a donation below the threshold buys nothing (GUIScript.cpp:10713–10716)
	assert.equal(svc.IncreaseReputation(50), 0);
	assert.equal(svc.IncreaseReputation(200), 2);
	assert.equal(game.reputation, 20);
	svc.GameSetPartySize(6);
	svc.GameSetProtagonistMode(0x1ff);
	assert.deepEqual(calls.slice(0, 2), [
		["partySize", 6],
		["protagonist", 0xff],
	]);
	assert.equal(svc.GameSetScreenFlags(4, 2), true);

	svc.GameControlLocateActor(1);
	assert.equal(gameControl.last, actor);
	svc.GameControlLocateActor(-1);
	assert.equal(gameControl.last, null);

	assert.equal(svc.GetEquippedAmmunition(1), 6, "findSlot(equipped) of the missile slot");
	assert.equal(svc.CanUseItemType(2, "MISSING"), 0);
	const canUse = svc.CanUseItemType(2, "SW1H01", 1, 1);
	assert.equal(canUse, 1);
	assert.deepEqual(calls.at(-1).slice(0, 3), ["canUse", 2, { resref: "SW1H01" }]);

	assert.equal(svc.ChangeItemFlag(1, 11, 0, 9), 1);
	assert.equal(svc.CheckSpecialSpell(1, "SPWISH01"), 1);
	assert.equal(svc.ValidTarget(1, 7), true);
	svc.RevealArea(10, 20, 30, 1);
	assert.deepEqual(
		calls.filter((c) => c[0] === "chunk"),
		[["chunk", 10, 20, 30, 1]],
	);
	svc.ExploreArea(1);
	assert.equal(area.explored, true);
	svc.ExploreArea();
	assert.equal(area.explored, false);
});

test("effect and spellbook bindings delegate to the queue and the book", () => {
	const calls = [];
	const book = {
		spellinfo: [
			{ spellName: "spwi101", level: 1, type: 1 },
			{ spellName: "sppr101", level: 1, type: 2 },
		],
		countSpells: (resref, type, flag) => (calls.push(["count", resref, type, flag]), 2),
		getSpellInfoSize: () => book.spellinfo.length,
		getSpellInfo: (_type, i) => book.spellinfo[i],
		findSpellInfoByName: (name) => ({ index: name === "SPWI101" ? 1 : 0, header: null }),
		setMemorizableSpellsCount: (v, t, l, bonus) => calls.push(["memo", v, t, l, bonus]),
	};
	const actor = fakeActor({
		spellbook: book,
		fxqueue: {
			removeAllEffects: (ref) => calls.push(["removeAll", ref]),
			modifyEffectPoint: (ref, px, py) => calls.push(["modify", ref.name, px, py]),
		},
		learnSpell: (spell, flags, mask, level) => (
			calls.push(["learn", spell, flags, mask, level]), 0
		),
	});
	const game = { findPC: () => actor, getActorByGlobalID: () => actor };
	const svc = facade({ game });

	svc.RemoveEffects(1, "SPWI101");
	svc.ModifyEffect(1, "Proximity", 10, 20);
	assert.deepEqual(calls.slice(0, 2), [
		["removeAll", "SPWI101"],
		["modify", "Proximity", 10, 20],
	]);
	assert.equal(svc.CountSpells(1, "SPWI101"), 2);
	assert.deepEqual(calls.at(-1), ["count", "SPWI101", 0xffffffff, 0]);
	assert.equal(svc.CountSpells(1, "SPWI101", 1, 3), 2);
	assert.deepEqual(calls.at(-1), ["count", "SPWI101", 1, 3]);
	assert.deepEqual(svc.GetSpelldata(1), ["SPWI101", "SPPR101"]);
	assert.equal(svc.GetSpelldataIndex(1, "SPWI101", 1), 0);
	assert.equal(svc.GetSpelldataIndex(1, "SPWI999", 1), -1);
	svc.SetMemorizableSpellsCount(1, 4, 1, 2);
	assert.deepEqual(calls.at(-1), ["memo", 4, 1, 2, false]);
	// LearnSpell: booktype is a bit index; the C++ sets EF_ACTION on success (:6022)
	assert.equal(svc.LearnSpell(1, "SPWI101", 0, 2, 3), 0);
	assert.deepEqual(calls.at(-1), ["learn", "SPWI101", 0, 4, 3]);
});

test("the INI bindings read the Interface's party/beasts/quests tables", () => {
	const ini = {
		getTagsCount: () => 3,
		getKeyAsString: (tag, key, def) => `${tag}/${key}:${def}`,
	};
	setPartyIni(ini);
	setBeastsIni(ini);
	setQuestsIni(null);
	try {
		const svc = facade();
		assert.equal(svc.GetINIPartyCount(), 3);
		assert.equal(svc.GetINIPartyKey("PARTY1", "NAME", "?"), "PARTY1/NAME:?");
		assert.equal(svc.GetINIBeastsKey("BEAR", "NAME", "?"), "BEAR/NAME:?");
		// an absent quests.ini is the C++'s logged refusal (:5231–5233), None here
		assert.equal(svc.GetINIQuestsKey("Q", "NAME", "?"), null);
	} finally {
		setPartyIni(null);
		setBeastsIni(null);
		setQuestsIni(null);
	}
	// with nothing loaded the readers refuse instead of throwing
	const svc = facade();
	assert.equal(svc.GetINIBeastsKey("A", "B", "C"), null);
	assert.equal(svc.GetINIPartyCount(), null);
});

test("the maze bindings read and write the GAM importer's stride layout", () => {
	const game = {
		mazedata: null,
		allocateMazeData() {
			this.mazedata = new Uint8Array(MAZE_DATA_SIZE);
			return this.mazedata;
		},
	};
	const svc = facade({ game });
	assert.equal(svc.GetMazeHeader(), null, "no maze reads as None");
	assert.equal(svc.GetMazeEntry(0), null);
	assert.equal(svc.SetMazeData(0, 5), null, "a refusal without a maze");

	svc.SetupMaze(3, 2);
	const header = svc.GetMazeHeader();
	assert.equal(header.MazeX, 3);
	assert.equal(header.MazeY, 2);
	// cells outside the 3x2 rectangle are invalid
	assert.equal(svc.GetMazeEntry(0).Valid, 1);
	assert.equal(svc.GetMazeEntry(2).Valid, 1);
	assert.equal(svc.GetMazeEntry(3).Valid, 0);
	assert.equal(svc.GetMazeEntry(MAZE_MAX_DIM).Valid, 1);

	svc.SetMazeEntry(0, 0, 0xdeadbeef);
	assert.equal(svc.GetMazeEntry(0).Override, 0xdeadbeef);
	assert.equal(svc.SetMazeEntry(0, 1, 1), null, "ME_VALID is refused");
	svc.SetMazeEntry(0, 3, 7);
	assert.deepEqual([svc.GetMazeEntry(0).Trapped, svc.GetMazeEntry(0).Trapped !== -1], [7, true]);
	svc.SetMazeEntry(0, 3, -1);
	assert.equal(svc.GetMazeEntry(0).Trapped, -1);
	// a SOUTH wall mirrors a NORTH wall into the neighbour (GUIScript.cpp:4660–4670)
	svc.SetMazeEntry(0, 4, 1);
	assert.equal(svc.GetMazeEntry(0).Walls, 1);
	assert.equal(svc.GetMazeEntry(1).Walls, 2);
	svc.SetMazeEntry(MAZE_MAX_DIM + 1, 4, 4);
	assert.equal(svc.GetMazeEntry(MAZE_MAX_DIM * 2 + 1).Walls, 8);
	svc.SetMazeEntry(0, 5, 9);
	assert.equal(svc.GetMazeEntry(0).Visited, 9);
	assert.equal(svc.SetMazeEntry(0, 7, 1), null, "ME_VISITED is the last one");

	svc.SetMazeData(0, 11);
	assert.equal(svc.GetMazeHeader().Pos1X, 11);
	svc.SetMazeData(9, 4);
	assert.equal(svc.GetMazeHeader().Inited, 4);
	assert.equal(svc.SetMazeData(12, 1), null, "an unknown header field is refused");
});

test("UI-INT-8: the markup product is ieDword × ieDword and wraps before /100 (:7707)", () => {
	// `int price = item->Price * store->SellMarkup / 100;` — both factors are
	// `ieDword` (Item.h:190, Store.h:140), so the product wraps mod 2^32 first.
	// GODBOW (price 1e9) is the only shipped item whose real product exceeds 2^32,
	// and no shipped store sells it; this is the law, not a symptom.
	const store = {
		Type: 0,
		SellMarkup: 250,
		CuresCount: 0,
		DrinksCount: 0,
		items: [
			{ ItemResRef: "GODBOW", Usages: [1, 0, 0], Flags: 0, InfiniteSupply: 0, AmountInStock: 1 },
		],
		cures: [],
		drinks: [],
		getRealStockSize() {
			return this.items.length;
		},
		getItem(i) {
			return this.items[i];
		},
	};
	const pricey = { Price: 0x40000000, getItemName: () => 1, getItemDesc: () => 2 };
	const svc = facade({
		gameData: { getItem: () => pricey, getSpell: () => null },
		game: { currentArea: { TextScreen: "AR0602" } },
	});
	setCurrentStore("wrapstore", 0, { gamedata: { getStore: () => store } });
	try {
		// 0x40000000 × 250 = 274 877 906 944 → mod 2^32 = 2 147 483 648 → /100 = 21 474 836
		// (the double product would give 2 684 354 560)
		assert.equal(svc.GetStoreItem(0).Price, 21474836, "wrapped, not 2684354560");
	} finally {
		setCurrentStore("", 0, { gamedata: { getStore: () => null } });
	}
});

test("the store bindings read the current store through Interface", () => {
	const store = {
		Type: 0,
		SellMarkup: 150,
		CuresCount: 1,
		DrinksCount: 1,
		items: [
			{
				ItemResRef: "POTN52",
				Usages: [1, 0, 0],
				Flags: 0,
				PurchasedAmount: 0,
				InfiniteSupply: 3,
				AmountInStock: 4,
			},
			{ ItemResRef: "SW1H01", Usages: [0, 0, 0], Flags: 0, InfiniteSupply: -1, AmountInStock: 0 },
		],
		cures: [{ CureResRef: "SPWI101", Price: 20 }],
		drinks: [{ DrinkName: 42, Price: 5, Strength: 3 }],
		getRealStockSize() {
			return this.items.length;
		},
		getCure(i) {
			return this.cures[i];
		},
		getDrink(i) {
			return this.drinks[i];
		},
		getItem(i) {
			return this.items[i];
		},
		findItem(ref) {
			return this.items.findIndex((it) => it.ItemResRef === ref);
		},
	};
	const items = {
		POTN52: { Price: 10, getItemName: () => 100, getItemDesc: () => 101 },
		SW1H01: { Price: 4, getItemName: () => 102, getItemDesc: () => 103 },
	};
	const svc = facade({
		gameData: {
			getItem: (ref) => items[ref] ?? null,
			getSpell: () => ({ SpellDesc: 555 }),
		},
		game: { currentArea: { TextScreen: "AR0602" } },
	});
	setCurrentStore("store1", 0, { gamedata: { getStore: () => store } });
	try {
		assert.deepEqual(svc.GetStoreCure(0), { CureResRef: "SPWI101", Price: 20, Description: 555 });
		assert.equal(svc.GetStoreCure(3), null);
		assert.deepEqual(svc.GetStoreDrink(0), { DrinkName: 42, Price: 5, Strength: 3 });
		const first = svc.GetStoreItem(0);
		assert.equal(first.ItemResRef, "POTN52");
		assert.equal(first.Price, 15, "Price * SellMarkup / 100 * Usages[0]");
		assert.equal(first.Amount, 4);
		assert.equal(first.ItemName, 100);
		assert.equal(svc.GetStoreItem(9), null);
		assert.equal(svc.GetStoreItem(1).Amount, -1, "infinite supply reads -1");
		assert.equal(svc.FindStoreItem("POTN52"), 4);
		assert.equal(svc.FindStoreItem("SW1H01"), 0, "infinite supply reads 0 here");
		assert.equal(svc.FindStoreItem("NOPE"), 0);
		// SetPurchasedAmount clamps to the stock and drives SELECTED (:7120–7126)
		svc.SetPurchasedAmount(0, 99);
		assert.equal(store.items[0].PurchasedAmount, 4);
		assert.ok(store.items[0].Flags & IE_INV_ITEM.SELECTED);
		svc.SetPurchasedAmount(0, 0);
		assert.equal(store.items[0].Flags & IE_INV_ITEM.SELECTED, 0);
		svc.EnterStore("store1");
		assert.equal(getEventFlag() & EventFlags.OPENSTORE, EventFlags.OPENSTORE);
		svc.LeaveStore();
		assert.equal(getCurrentStore(), null);
	} finally {
		closeCurrentStore();
		resetEventFlag(EventFlags.OPENSTORE);
		resetEventFlag(EventFlags.PORTRAIT);
	}
});

test("the area setters reach the map's doors, exits, regions and notes", () => {
	const door = {
		DoorName: "DOOR01",
		open: null,
		setDoorOpen(state) {
			this.open = state;
		},
	};
	const exit = {
		Name: "EXIT01",
		Type: ScriptableType.ST_TRAVEL,
		Flags: 0,
		Destination: "AR0602",
		EntranceName: "START",
	};
	const region = { Name: "REGION01", Type: ScriptableType.ST_TRIGGER, Flags: 0, setScript() {} };
	const notes = [];
	const animations = [];
	const map = {
		tileMap: { getDoors: () => [door], getInfoPoints: () => [exit, region] },
		addMapNote: (p, color, text) => notes.push(["add", p.x, p.y, color, text]),
		removeMapNote: (p) => notes.push(["remove", p.x, p.y]),
		addAnimation: (a) => animations.push(a),
	};
	const svc = facade({ game: { currentArea: "AR0602", getCurrentArea: () => map } });

	svc.SetMapDoor("door01", 1);
	assert.equal(door.open, 1);
	assert.equal(svc.SetMapDoor("NOPE", 1), null, "an unknown door is a logged refusal");

	svc.SetMapExit("EXIT01", null, null);
	assert.ok(exit.Flags & TRAP.DEACTIVATED);
	svc.SetMapExit("EXIT01", "AR0700", "ENTRY2");
	assert.equal(exit.Flags & TRAP.DEACTIVATED, 0);
	assert.equal(exit.Destination, "AR0700");
	assert.equal(exit.EntranceName, "ENTRY2");
	// a non-travel info point is not an exit
	assert.equal(svc.SetMapExit("REGION01", "AR0700"), null);

	svc.SetMapRegion("REGION01", "TRAPSCRIPT");
	assert.equal(region.Flags & TRAP.DEACTIVATED, 0);
	const scripted = region.setScript;
	assert.equal(typeof scripted, "function");
	svc.SetMapRegion("REGION01", null);
	assert.ok(region.Flags & TRAP.DEACTIVATED);
	assert.equal(svc.SetMapRegion("NOPE", "X"), null, "unknown regions are ignored like :4844");

	svc.SetMapnote(10, 20, 5, "hello");
	svc.SetMapnote(10, 20);
	assert.deepEqual(notes, [
		["add", 10, 20, 5, "hello"],
		["remove", 10, 20],
	]);

	svc.SetMapAnimation(5, 6, "torch1");
	svc.SetMapAnimation(7, 8, "torch2", 2, 3, 4);
	assert.deepEqual(animations[0], {
		Pos: { x: 5, y: 6 },
		appearance: 0xffffffff,
		Name: "torch1",
		BAM: "torch1",
		flags: 0x19,
		sequence: 0,
		height: 0x1e,
	});
	assert.equal(animations[1].flags, 2);
	assert.equal(animations[1].sequence, 3);
	assert.equal(animations[1].height, 4);
});

test("the feat/record bindings read the actor and the ability tables", () => {
	const calls = [];
	const actor = fakeActor({
		getFeat: (feat) => (feat === 4 ? 1 : 0),
		setFeatValue: (feat, value, check) => calls.push(["feat", feat, value, check]),
		getActionButtonRow: (row) => {
			for (let i = 0; i < row.length; i++) row[i] = i + 1;
			return row;
		},
		getStat: () => 0,
		weaponInfo: [{}, {}],
		isDualWielding: () => 0,
		getCombatDetails: () => ({ ok: false }),
	});
	const game = {
		findPC: () => actor,
		getSelectedPCSingle: () => 1,
		isBeastKnown: (index) => (index === 7 ? 1 : 0),
	};
	const data = {
		getStrengthBonus: (col, value, ex) => col * 100 + value + ex,
		getDexterityBonus: (col, value) => col * 10 + value,
	};
	const svc = facade({ game, gameData: data });

	assert.equal(svc.HasFeat(1, 4), 1);
	assert.equal(svc.HasFeat(1, 5), 0);
	svc.SetFeat(1, 4, 2);
	assert.deepEqual(calls, [["feat", 4, 2, false]]);
	assert.equal(svc.GameIsBeastKnown(7), 1);
	assert.equal(svc.GameIsBeastKnown(8), 0);
	assert.equal(svc.GetAbilityBonus(IE.IE_STR, 2, 5, 1), 206);
	assert.equal(svc.GetAbilityBonus(IE.IE_DEX, 3, 5), 35);
	// no hitting header means the empty report upstream logs (:12112)
	assert.deepEqual(svc.GetCombatDetails(1, 0), {});
	assert.deepEqual(svc.GetPlayerActionRow(1).slice(0, 3), [1, 2, 3]);
	assert.equal(svc.GetPlayerActionRow(1).length, GUIBT_COUNT);
	// GetRumour's percent gate: 0% can never pass
	assert.equal(svc.GetRumour(0, "RUMOUR1"), -1);
});

test("item and rest bindings use the inventory and the rest law", () => {
	const calls = [];
	const inventory = {
		findItem: (ref, flags) => (calls.push(["find", ref, flags]), 7),
		unEquipItem: (slot, curse) => calls.push(["unequip", slot, curse]),
		removeItem: (slot, count) => (calls.push(["remove", slot, count]), slot === 111 ? {} : null),
	};
	const actor = fakeActor({ inventory });
	const game = {
		slotTable: { querySlot: (slot) => slot + 100 },
		findPC: () => actor,
		getActorByGlobalID: () => actor,
		rest: [],
		canRest: true,
		canPartyRest(flags, error) {
			if (!this.canRest) {
				error.reason = 12345;
				return false;
			}
			return true;
		},
		restParty(flags, dream, hp) {
			this.rest.push([flags, dream, hp]);
		},
	};
	const sprite = { Frame: { w: 1 } };
	const svc = facade({
		game,
		gameData: {
			getBAMSprite: (ref, cycle, frame) => (ref === "MBAM" ? { ...sprite, cycle, frame } : null),
		},
	});

	assert.equal(svc.FindItem(1, "POTN52"), 7);
	assert.deepEqual(calls[0][0], "find");
	assert.equal(calls[0][1], "POTN52");
	// RemoveItem resolves the Interface slot, unequips, then removes
	assert.equal(svc.RemoveItem(1, 11), 1);
	assert.deepEqual(calls.slice(1), [
		["unequip", 111, false],
		["remove", 111, 0],
	]);
	assert.equal(svc.RemoveItem(1, 12), 0);

	assert.deepEqual(svc.GetSprite("MBAM", -1, 2, 3), { ...sprite, cycle: 2, frame: 3 });
	assert.equal(svc.GetSprite("NOPE"), null);

	assert.deepEqual(svc.RestParty(1, 0, 0), { Error: false, ErrorMsg: -1, Cutscene: false });
	assert.deepEqual(game.rest, [[1, 0, 0]]);
	game.canRest = false;
	assert.deepEqual(svc.RestParty(1, 0, 0), { Error: true, ErrorMsg: 12345, Cutscene: false });
	assert.equal(game.rest.length, 1, "a refused rest does not rest");
});

test("SaveGame_* readers and GetPCStats expose the slot and PCStats data", () => {
	const slot = {
		getDate: () => "2026-12-05 10:00",
		getGameDate: () => "1 Mirtul 1369",
		getName: () => "quick save",
		getPortrait: (i) => ({ index: i }),
		getPreview: () => ({ preview: true }),
		getSaveID: () => 42,
	};
	const svc = facade();
	assert.equal(svc.SaveGame_GetDate(slot), "2026-12-05 10:00");
	assert.equal(svc.SaveGame_GetGameDate(slot), "1 Mirtul 1369");
	assert.equal(svc.SaveGame_GetName(slot), "quick save");
	assert.deepEqual(svc.SaveGame_GetPortrait(slot, 2), { index: 2 });
	assert.deepEqual(svc.SaveGame_GetPreview(slot), { preview: true });
	assert.equal(svc.SaveGame_GetSaveID(slot), 42);

	const pcStats = {
		BestKilledName: 111,
		BestKilledXP: 1200,
		AwayTime: 0,
		JoinDate: 1,
		KillsChapterXP: 300,
		KillsChapterCount: 3,
		KillsTotalXP: 900,
		KillsTotalCount: 9,
		FavouriteSpells: [
			{ first: "SPWI304", second: 1 },
			{ first: "SPWI305", second: 7 },
			{ first: "", second: 0 },
		],
		FavouriteWeapons: [{ first: "SW1H01", second: 5 }],
		QuickSpells: ["SPWI101", ""],
		QuickSpellBookType: [1, 0xff],
		QuickItemSlots: [3, 0xffff],
		QuickItemHeaders: [0, 0xffff],
		QuickWeaponSlots: [4, 0xffff],
		QuickWeaponHeaders: [1, 0xffff],
	};
	const pc = fakeActor({ PCStats: pcStats, getFavoredPenalties: () => 0 });
	const game = { findPC: (id) => (id === 1 ? pc : null), getActorByGlobalID: () => pc };
	const installed = facade({
		game,
		gameData: {
			getSpell: (ref) => (ref === "SPWI305" ? { SpellName: "Favourite spell" } : null),
			getItem: (ref) => (ref === "SW1H01" ? { getItemName: () => 777 } : null),
		},
	});
	const stats = installed.GetPCStats(1);
	assert.equal(stats.KillsTotalCount, 9);
	assert.equal(stats.FavouriteSpell, "Favourite spell", "the most-cast spell, not the first");
	assert.equal(stats.FavouriteWeapon, 777);
	assert.deepEqual(stats.QuickSpells, ["SPWI101", ""]);
	assert.equal(stats.QuickSpellsBookType[0], 1, "the C++ key is QuickSpellsBookType");
	assert.deepEqual(stats.QuickWeaponSlots, [4, 0xffff]);
	assert.equal(installed.GetPCStats(9), null, "a missing PC reads as None");
	// r2040: the scripting side carries actor handles where upstream's Python carries the
	// party slot, so the binding accepts either.
	assert.equal(installed.GetPCStats(pc).KillsTotalCount, 9, "an actor handle resolves too");
	assert.equal(installed.GetMultiClassPenalty(1), 0, "a single-class actor has no xp penalty");
});

test("GetStore reports the STO record and its per-type button tuple", () => {
	const store = {
		Type: StoreType.Store,
		StoreName: 1234,
		DrinksCount: 1,
		CuresCount: 2,
		Capacity: 0,
		Flags: StoreActionFlags.Buy | StoreActionFlags.Sell | StoreActionFlags.ID,
		AvailableRooms: 0b0101,
		RoomPrices: [10, 20, 30, 40],
		RumoursTavern: "TAV1",
		RumoursTemple: "TEM1",
		IDPrice: 100,
		Lore: 15,
		getRealStockSize: () => 4,
		getOwnerID: () => 99,
	};
	const svc = facade();
	setCurrentStore("store1", 0, { gamedata: { getStore: () => store } });
	try {
		const info = svc.GetStore();
		assert.equal(info.StoreType, StoreType.Store);
		assert.equal(info.StoreItemCount, 4);
		assert.equal(info.StoreOwner, 99);
		assert.deepEqual(info.StoreRoomPrices, [10, null, 30, null]);
		// buy/sell always shows; identify survives because its flag is set; the rest
		// of the optional buttons are dropped (GUIScript.cpp:7144–7158)
		assert.deepEqual(info.StoreButtons, [
			StoreActionType.BuySell,
			StoreActionType.Identify,
			StoreActionType.None,
			StoreActionType.None,
			StoreActionType.None,
			StoreActionType.None,
			StoreActionType.None,
		]);
		assert.equal(info.IDPrice, 100);
		// an out-of-range type is clamped to the bag
		store.Type = 99;
		assert.equal(svc.GetStore().StoreType, StoreType.Bag);
		store.Type = StoreType.Tavern;
		assert.equal(svc.GetStore().StoreButtons[0], StoreActionType.Drink);
	} finally {
		closeCurrentStore();
	}
	assert.equal(svc.GetStore(), null, "no store reads as None");
});

test("Window_SetupEquipmentIcons fills the use-item bar", () => {
	const calls = [];
	const makeButton = (id) => ({
		ControlType: ControlType.BUTTON,
		id,
		state: null,
		images: {},
		picture: null,
		text: "",
		setAction(key, handler) {
			calls.push(["action", id, handler?.name ?? null]);
		},
		bindDictVariable(name, value) {
			calls.push(["bind", id, name, value]);
		},
		setState(s) {
			this.state = s;
		},
		setFlags(bits) {
			calls.push(["flags", id, bits]);
		},
		setImage(which, sprite) {
			this.images[which] = sprite;
		},
		setPicture(pic) {
			this.picture = pic;
		},
		setTooltip(t) {
			this.tooltip = t;
		},
		setText(t) {
			this.text = t;
		},
	});
	const buttons = Array.from({ length: GUIBT_COUNT + 2 }, (_, i) => makeButton(i));
	const win = { getControl: (id) => buttons[id] ?? null };
	const items = Array.from({ length: GUIBT_COUNT }, () => new ItemExtHeader());
	// first header: an usable icon with charges; the rest empty
	items[0].UseIcon = "SPWI101B";
	items[0].Charges = 3;
	items[0].Tooltip = 4242;
	const actor = fakeActor({
		inventory: {
			getEquipmentInfo: (list) => {
				for (let i = 0; i < list.length; i++) Object.assign(list[i], items[i]);
				return false;
			},
		},
	});
	const game = { findPC: () => actor, getActorByGlobalID: () => actor };
	const bam = { getFrame: (frame, cycle) => ({ frame, cycle }) };
	const gs = {
		game,
		getString: (ref) => `ref${ref}`,
		gameData: {
			loadTable: () => ({ queryField: () => "guibtbut" }),
			getFactoryResource: () => bam,
			getBAMSprite: (ref, cycle) => (ref === "SPWI101B" ? { ref, cycle } : null),
		},
	};
	const svc = facade(gs);
	svc.Window_SetupEquipmentIcons(win, { EquipmentPressed: function EquipmentPressed() {} }, 1);

	assert.deepEqual(buttons[0].images[0], { frame: 0, cycle: 0 });
	assert.deepEqual(buttons[0].images[1], { frame: 0, cycle: 1 });
	assert.deepEqual(buttons[0].images[3], { frame: 0, cycle: 3 });
	assert.deepEqual(buttons[0].picture, { ref: "SPWI101B", cycle: 1 }, "cycle 1 first");
	assert.equal(buttons[0].text, "3", "the charges count is the button text");
	assert.equal(buttons[0].state, ButtonState.UNPRESSED);
	assert.deepEqual(buttons[0].tooltip, "ref4242");
	// an empty header disables its button and drops the image flag
	assert.equal(buttons[1].state, ButtonState.DISABLED);
	assert.equal(buttons[1].tooltip, "");
	assert.ok(calls.some((c) => c[0] === "bind" && c[1] === 0 && c[3] === 0));
});

test("ChangeStoreItem / IsValidStoreItem / StealFailed reach the store through Interface", () => {
	const slots = [];
	const store = {
		Name: "STORE1",
		Type: 0,
		Flags: StoreActionFlags.Buy | StoreActionFlags.Sell | StoreActionFlags.Steal,
		Capacity: 0,
		items: [
			{
				ItemResRef: "SW1H01",
				Usages: [0, 0, 0],
				Flags: 0,
				PurchasedAmount: 0,
				InfiniteSupply: 0,
				AmountInStock: 2,
			},
		],
		getRealStockSize() {
			return this.items.length;
		},
		getItem(i, resolve = false) {
			if (resolve) return this.items[i] ?? null;
			return this.items[i] ?? null;
		},
		removeItem(si) {
			const i = this.items.indexOf(si);
			if (i === -1) return false;
			this.items.splice(i, 1);
			return true;
		},
		addItem(ci) {
			this.items.push({ ...ci, AmountInStock: 1, InfiniteSupply: 0, PurchasedAmount: 0 });
			return true;
		},
		acceptableItemType: () => StoreActionFlags.Sell | StoreActionFlags.Buy,
		isBag: () => false,
		getOwnerID: () => 2,
		removeScriptableStock() {},
	};
	const actor = fakeActor({
		globalID: 12,
		inventory: {
			storeCalls: [],
			getSlotItem: (i) => slots[i] ?? null,
			removeItem: (i) => slots.splice(i, 1)[0] ?? null,
			addStoreItem(item, action) {
				this.storeCalls.push([item, action]);
				// Inventory::AddStoreItem moves PurchasedAmount copies and keeps the
				// remainder in PurchasedAmount (Inventory.cpp:676–709)
				const moved = item.PurchasedAmount;
				if (item.InfiniteSupply !== -1) item.AmountInStock -= moved;
				item.PurchasedAmount = 0;
			},
		},
	});
	const triggers = [];
	let hostile = 0;
	const owner = {
		addTrigger(t) {
			triggers.push(t);
		},
		attackedBy() {
			hostile++;
		},
	};
	const game = {
		reputation: 10,
		setReputation(v) {
			this.reputation = v;
		},
		findPC: (id) => (id === 1 ? actor : null),
		getActorByGlobalID: (id) => (id === 2 ? owner : null),
		getSelectedPCSingle: () => 1,
		slotTable: { querySlot: (s) => s + 100 },
	};
	const svc = facade({
		game,
		getGame: () => game,
		hasFeature: (f) => f === 49, // GFFlags.STEAL_IS_ATTACK
		gameData: {
			getItem: () => ({ Price: 10, ItemType: 5, MaxStackAmount: 0, extHeaders: [] }),
			// the buy's DROP sound (GUIScript.cpp:7529–7531, STORE17-F3/r2107)
			getItemSound: () => null,
			freeItem() {},
			getReputationMod: () => -2,
			getStore: () => store,
		},
	});
	setCurrentStore("STORE1", 0, { gamedata: { getStore: () => store } });
	try {
		// IsValidStoreItem reports the stock entry's bits (:7220–7284)
		assert.ok(svc.IsValidStoreItem(1, 0, 1) & StoreActionFlags.Sell);
		assert.equal(svc.IsValidStoreItem(1, 9, 1), 0);
		// the Select bit toggles PurchasedAmount and answers ASI_SUCCESS
		assert.equal(svc.ChangeStoreItem(1, 0, StoreActionFlags.Buy | StoreActionFlags.Select), 2);
		assert.equal(store.items[0].PurchasedAmount, 1);
		// ... then the actual buy moves the copy with no gold involved
		const gold = 500;
		game.partyGold = gold;
		assert.equal(svc.ChangeStoreItem(1, 0, StoreActionFlags.Buy), 2);
		assert.equal(actor.inventory.storeCalls.at(-1)[1], StoreActionType.BuySell);
		assert.equal(game.partyGold, gold);
		assert.equal(store.items[0].AmountInStock, 1);
		// no current store: the binding refuses and returns null
		closeCurrentStore();
		assert.equal(svc.ChangeStoreItem(1, 0, StoreActionFlags.Buy), null);
		assert.equal(svc.IsValidStoreItem(1, 0, 1), null);
		assert.equal(svc.StealFailed(), null);
		setCurrentStore("STORE1", 0, { gamedata: { getStore: () => store } });
		// StealFailed: reputation hit, the owner's trigger and the attack
		svc.StealFailed();
		assert.equal(game.reputation, 8);
		assert.equal(hostile, 1);
		assert.equal(triggers.length, 1);
	} finally {
		closeCurrentStore();
	}
});

test("CheckFeatCondition compares stat pairs; WorldMap_GetDestinationArea delegates", () => {
	const actor = fakeActor({
		globalID: 3,
		getBase: (stat) => ({ 1: 12, 2: 5 })[stat] ?? 0,
	});
	const game = { findPC: (id) => (id === 3 ? actor : null), getActorByGlobalID: () => null };
	const svc = facade({ game, getGame: () => game });
	// (a|b) & (c|d) over base stats, ops defaulting to GREATER_OR_EQUALS
	assert.equal(svc.CheckFeatCondition(3, 1, 10), 1, "12 >= 10");
	assert.equal(svc.CheckFeatCondition(3, 1, 40), 0);
	assert.equal(svc.CheckFeatCondition(3, 1, 40, 2, 1), 1, "the pair is OR-ed");
	assert.equal(svc.CheckFeatCondition(3, 1, 10, 0, 0, 2, 9), 0, "(c|d) is AND-ed over it");
	assert.equal(svc.CheckFeatCondition(99, 1, 10), null, "no actor");
	assert.equal(svc.CheckFeatCondition(3, "Feat", 0), null, "no Feats module: logged refusal");
	const wmc = {
		getDestinationArea: (evaluate) => ({ Target: "AR0300", Distance: evaluate ? 7 : 3 }),
	};
	assert.deepEqual(svc.WorldMap_GetDestinationArea(wmc), { Target: "AR0300", Distance: 3 });
	assert.deepEqual(svc.WorldMap_GetDestinationArea(wmc, 1), { Target: "AR0300", Distance: 7 });
	assert.equal(svc.WorldMap_GetDestinationArea(null), null);
});

test("CreateView builds a control at runtime; RemoveView/RemoveScriptingRef tombstone it", () => {
	const svc = facade({ getFont: () => null });
	const ref = svc.CreateView(710, ControlType.LABEL, [1, 2, 30, 10], ["FONTN", "Hi", 0]);
	assert.ok(ref?.getObject, "CreateView returns the scripting ref");
	const label = ref.getObject();
	assert.equal(label.text, "Hi");
	assert.equal(label.frame.x, 1);
	assert.equal(label.frame.w, 30);
	assert.equal(ref.Id, 710);
	// RemoveScriptingRef replaces the alias with a "__DEL__" tombstone (View.cpp:962–966)
	svc.RemoveScriptingRef(ref);
	assert.equal(label.scriptingRefs[0].scriptingGroup(), "__DEL__", "the alias is a tombstone");
	// RemoveView(del) clears the refs and drops the view from its superview
	const view = svc.CreateView(711, ControlType.VIEW, { x: 0, y: 0, w: 10, h: 10 });
	const obj = view.getObject();
	let removed = 0;
	obj.removeFromSuperview = () => {
		removed++;
	};
	assert.equal(svc.RemoveView(view, 1), null);
	assert.equal(removed, 1);
	assert.equal(obj.scriptingRefs.length, 0);
	// RemoveView(del=0) detaches one alias and hands back the tombstone ref
	const second = svc.CreateView(712, ControlType.VIEW, [0, 0, 4, 4]);
	second.getObject().removeFromSuperview = () => {};
	const delref = svc.RemoveView(second, 0);
	assert.ok(delref && delref !== second);
	assert.equal(svc.RemoveView(null), null, "invalid view is a logged refusal");
	// out-of-range types are refused
	assert.equal(svc.CreateView(713, 300, [0, 0, 1, 1]), null);
});

test("GetAbilityBonus reads lore and wisdom and uses the selected PC's charisma and party reputation", () => {
	const pc = { getStat: (stat) => (stat === IE.IE_EA ? IE.EA_PC : stat === IE.IE_CHR ? 17 : 10) };
	const game = {
		getSelectedPCSingle: () => 2,
		findPC: (id) => (id === 2 ? pc : null),
		reputation: 150,
	};
	const gameData = {
		getLoreBonus: (col, value) => value - col,
		getWisdomBonus: (col, value) => value + col,
		loadTable: (name) => ({
			getColumnCount: () => 20,
			queryFieldSigned: (row, col) =>
				name === "rmodrep" && col === 14 ? 3 : name === "rmodchr" && col === 16 ? 4 : 0,
		}),
	};
	const svc = facade({ game, gameData });
	assert.equal(svc.GetAbilityBonus(IE.IE_LORE, 0, 15), 15);
	assert.equal(svc.GetAbilityBonus(IE.IE_WIS, 0, 18), 18);
	assert.equal(svc.GetAbilityBonus(IE.IE_REPUTATION, 0, 10), 17);
	assert.equal(svc.GetAbilityBonus(-1, 0, 10), null);
});
