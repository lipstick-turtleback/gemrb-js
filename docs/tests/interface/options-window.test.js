// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for docs/engine/mechanics/interface/options-window.md.
//
// Two laws from the page, both visible without a CHU: the **three-step recipe** every option
// page opens with (`LoadWindow` → `AddAlias("SUB_WIN", 0|1)` → `SetFlags(WF_BORDERLESS, OP_OR)`,
// `GUIOPT.py:134–136` and five siblings), and the **slider actions** that are the only live
// writers on those pages (`:330–338`). The fakes stand in for the GUI-script facade and hand back
// controls that record what the helpers did to them, so a missing statement fails here rather
// than in a screenshot. The interface's own doubling law (`Interface.cpp:3541–3549`) and the
// difficulty store (`Actor.cpp:1595`, `:1605`) are executed directly.

import assert from "node:assert/strict";
import test from "node:test";
import { setGuiDictionary } from "../../../packages/engine/src/core/GUI/GUIScriptInterface.js";
import { WindowFlags } from "../../../packages/engine/src/core/GUI/Window.js";
import { WindowManager } from "../../../packages/engine/src/core/GUI/WindowManager.js";
import { BitOp, GFFlags } from "../../../packages/engine/src/core/globals.js";
import {
	applyTooltipDelay,
	clearFeature,
	getMouseScrollSpeed,
	setFeature,
	setMouseScrollSpeed,
} from "../../../packages/engine/src/core/Interface.js";
import { updateActorConfig } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import {
	openAudioOptions,
	openAutopauseOptions,
	openCharacterSoundsWindow,
	openFeedbackOptions,
	openGameplayOptions,
	openQuitMsgWindow,
	openVideoOptions,
} from "../../../packages/engine/src/GUIScripts/GUIOPT.js";

/** A control the helpers may talk to: every setter records, every read answers a fixed value. */
function fakeControl(id) {
	const control = {
		controlId: id,
		ControlType: -1, // not SLIDER: Control_SetVarAssoc's slider arm stays out of the way
		tooltip: "",
		frame: { x: 0, y: 0, w: 8, h: 8 },
		flags: 0,
		state: 0,
		text: "",
		actions: [],
		setText(text) {
			this.text = text;
			return this;
		},
		setValue(value) {
			this.value = value;
			return this;
		},
		setFlags(flags, op) {
			this.flags = op === BitOp.OR ? this.flags | flags : flags;
			return this;
		},
		setState(state) {
			this.state = state;
			return this;
		},
		setTooltip(text) {
			this.tooltip = text;
			return this;
		},
		setDisabled(value) {
			this.disabled = value;
			return this;
		},
		setAction(kind, action) {
			this.actions.push([kind, action]);
			return this;
		},
		bindDictVariable() {
			return this;
		},
		updateState() {
			return this;
		},
		getPosition: () => 0,
		assignScriptingRef(id2, group) {
			this.alias = [group, id2];
			return {};
		},
		removeScriptingRef() {
			return true;
		},
	};
	// Anything else a helper reaches for (`makeDefault`, `setHotKey`, `setPicture`, …) is a
	// no-op accessor returning the control itself, so an unmodelled call cannot stop a page
	// half-way and hide the statement this page is about.
	return new Proxy(control, {
		get(target, prop, receiver) {
			if (Reflect.has(target, prop)) return Reflect.get(target, prop, receiver);
			return () => control;
		},
	});
}

/** `View` enough for the openers: flags, the aliases it was given, controls by id. */
function fakeWindow(windowId) {
	const controls = new Map();
	const window = {
		windowId,
		flags: 0,
		aliases: [],
		closed: false,
		getControl(id) {
			if (!controls.has(id)) controls.set(id, fakeControl(id));
			return controls.get(id);
		},
		setFlags(flags, op) {
			window.flags = op === BitOp.OR ? window.flags | flags : flags;
			return window;
		},
		assignScriptingRef(id, group) {
			window.aliases.push([group, id]);
			return {};
		},
		setEventHandler() {},
		setTooltip() {},
		redrawControls() {},
		displayModal() {},
		close() {
			window.closed = true;
		},
	};
	// Same fallback as a control: a statement the page is not about must not stop the opener.
	return new Proxy(window, {
		get(target, prop, receiver) {
			if (Reflect.has(target, prop)) return Reflect.get(target, prop, receiver);
			return () => window;
		},
	});
}

/** The GUI-script facade the openers take, recording what reaches the engine. */
function fakeSvc(dictionary = new Map([["Tooltips", 50]])) {
	const log = { loads: [], windows: [], scrollSpeed: [] };
	const svc = {
		gameType: "bg2ee",
		isEE: true,
		log,
		loadWindow(id, pack) {
			const window = fakeWindow(id);
			log.loads.push([id, pack]);
			log.windows.push(window);
			return window;
		},
		getString: (strref) => `strref:${strref}`,
		getVar: (name) => dictionary.get(name) ?? 0,
		setVar() {},
		getOption: (name) => dictionary.get(name) ?? 0,
		setOption: (name, value) => dictionary.set(name, value),
		getDictionary: () => dictionary,
		// `GemRB.GetView("OPTHELP")` is how the helpers reach the page's help textarea.
		GetView: (name) => {
			if (name !== "OPTHELP") return null;
			log.helpView ??= fakeControl(0);
			return log.helpView;
		},
		saveConfig() {},
		SetMouseScrollSpeed(value) {
			log.scrollSpeed.push(value);
		},
		// `Button_SetSprites` asks the gamedata for the checkbox BAM; a stub frame keeps it quiet.
		gs: { gameData: { getFactoryResource: () => ({ getFrame: () => null }) } },
	};
	return svc;
}

/** The page's `SUB_WIN` alias index, from the oracle's own `AddAlias` lines. */
const RECIPE = [
	["video (GUIOPT.py:135)", openVideoOptions, 6, 0],
	["audio (:212)", openAudioOptions, 7, 0],
	["character sounds (:246)", openCharacterSoundsWindow, 12, 1],
	["gameplay (:297)", openGameplayOptions, 8, 0],
	["feedback (:346)", openFeedbackOptions, 9, 1],
	["autopause (:383)", openAutopauseOptions, 10, 1],
];

test("every option page loads its own GUIOPT window and aliases it SUB_WIN (GUIOPT.py:134–384)", () => {
	for (const [name, open, windowId, aliasIndex] of RECIPE) {
		const svc = fakeSvc();
		open(svc);
		assert.deepEqual(svc.log.loads[0], [windowId, "GUIOPT"], `${name}: LoadWindow id`);
		const window = svc.log.windows[0];
		assert.deepEqual(
			window.aliases,
			[["SUB_WIN", aliasIndex]],
			`${name}: AddAlias("SUB_WIN", ${aliasIndex})`,
		);
		assert.ok(window.flags & WindowFlags.Borderless, `${name}: SetFlags(WF_BORDERLESS, OP_OR)`);
	}
});

test("the quit dialog sets only the borderless flag — no alias (GUIOPT.py:486–487)", () => {
	const svc = fakeSvc();
	openQuitMsgWindow(svc);
	const quit = svc.log.windows.find((window) => window.windowId === 5);
	assert.ok(quit, "GUIOPT.py:486 loads window 5");
	assert.ok(quit.flags & WindowFlags.Borderless, "GUIOPT.py:487 sets WF_BORDERLESS");
	assert.deepEqual(quit.aliases, [], "GUIOPT.py:486–487 adds no alias");
});

test("the Tooltips slider re-applies the delay without closing the page (GUIOPT.py:330–334)", () => {
	const dictionary = new Map([["Tooltips", 50]]);
	// The page's sliders bind through `Control_SetVarAssoc`, which reads and writes the *GUI*
	// dictionary (`GUIScript.cpp:1876–1880`), so the fake facade and the engine share one store.
	setGuiDictionary(dictionary);
	const svc = fakeSvc(dictionary);
	openGameplayOptions(svc);
	const slider = svc.log.windows[0].getControl(1);
	const change = slider.actions.find(([, fn]) => typeof fn === "function");
	assert.ok(change, "the Tooltips slider got an OnChange action");

	// `Interface::ApplyTooltipDelay` (`Interface.cpp:4259–4276`) reads the GUI dictionary, and
	// the ×21 arm belongs to PST alone (`GFFlags::PST_STATE_FLAGS`).
	dictionary.set("Tooltips", 50);
	clearFeature(GFFlags.PST_STATE_FLAGS);
	change[1]();
	assert.equal(WindowManager.ToolTipDelay, 1250, "50 × 25 ms on a non-PST game");
	setFeature(GFFlags.PST_STATE_FLAGS);
	applyTooltipDelay();
	assert.equal(WindowManager.ToolTipDelay, 1050, "50 × 21 ms on PST");
	clearFeature(GFFlags.PST_STATE_FLAGS);
});

test("the Mouse Scroll Speed slider writes through GemRB.SetMouseScrollSpeed (GUIOPT.py:335–338)", () => {
	const dictionary = new Map([["Mouse Scroll Speed", 25]]);
	setGuiDictionary(dictionary);
	const svc = fakeSvc(dictionary);
	openGameplayOptions(svc);
	const slider = svc.log.windows[0].getControl(2);
	const change = slider.actions.find(([, fn]) => typeof fn === "function");
	assert.ok(change, "the Mouse Scroll Speed slider got an OnChange action");
	change[1]();
	assert.deepEqual(svc.log.scrollSpeed, [25], 'SetMouseScrollSpeed(GetVar("Mouse Scroll Speed"))');

	// A harness without the façade binding says so instead of dropping the write (rule 12).
	const bare = fakeSvc(dictionary);
	delete bare.SetMouseScrollSpeed;
	openGameplayOptions(bare);
	const bareChange = bare.log.windows[0]
		.getControl(2)
		.actions.find(([, fn]) => typeof fn === "function");
	assert.doesNotThrow(() => bareChange[1](), "a missing seam must not throw");
});

test("Interface::SetMouseScrollSpeed stores twice the value; GetMouseScrollSpeed reads it back", () => {
	const before = getMouseScrollSpeed();
	setMouseScrollSpeed(15); // Interface.cpp:3541–3544 — the store is `speed * 2`
	assert.equal(getMouseScrollSpeed(), 30);
	setMouseScrollSpeed(0);
	assert.equal(getMouseScrollSpeed(), 0);
	setMouseScrollSpeed(before);
});

test("UpdateActorConfig writes Difficulty Level into the dictionary (Actor.cpp:1595,1605)", () => {
	const written = [];
	const run = (dict) =>
		updateActorConfig({
			game: { hofMode: false, getPartySize: () => 0 },
			getDictionaryValue: (name, fallback) => dict[name] ?? fallback,
			setDictionaryValue: (name, value) => written.push([name, value]),
			applySpell() {},
		});
	run({ "Nightmare Mode": 1, "Difficulty Level": 0 });
	assert.deepEqual(written, [["Difficulty Level", 4]], "Nightmare Mode forces Difficulty::Hard");
	written.length = 0;
	run({ "Nightmare Mode": 0, "Story Mode": 1, "Difficulty Level": 3 });
	assert.deepEqual(written, [["Difficulty Level", 0]], "Story Mode forces Difficulty::Default");
	written.length = 0;
	run({ "Nightmare Mode": 0, "Story Mode": 0, "Difficulty Level": 2 });
	assert.deepEqual(written, [], "an ordinary setting is not overwritten");
});
