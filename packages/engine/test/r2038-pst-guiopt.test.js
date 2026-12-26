// SPDX-License-Identifier: GPL-2.0-or-later
// r2038 — PST's options pages (`GUIScripts/pst/GUIOPT.py`).

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { getGuiDictionary, setGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { ModalShadow, WindowAction } from "../src/core/GUI/Window.js";
import {
	gammaFeedback,
	getLastKeyAction,
	initOptionsWindow,
	KEY_LIST,
	KEYS_PAGE_COUNT,
	KEYS_PAGE_SIZE,
	openAudioOptionsWindow,
	openAutopauseOptionsWindow,
	openFeedbackOptionsWindow,
	openGameplayOptionsWindow,
	openKeyboardMappingsWindow,
	openLoadMsgWindow,
	openMoviesWindow,
	openQuitMsgWindow,
	openVideoOptionsWindow,
	quitGame,
	saveGame,
	trySavingConfiguration,
	updateMouseSpeed,
	updateTooltips,
	updateVolume,
} from "../src/GUIScripts/pst/GUIOPT.js";

/** Capture the engine log while `fn` runs (rule 12: refusals must be visible). */
function captureLogs(fn) {
	const lines = [];
	const writer = { writeLogMessage: (m) => lines.push(`${m.owner}: ${m.message}`), flush() {} };
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
	}
	return lines;
}

function makeControl(id, kind = "button") {
	const ctl = {
		id,
		kind,
		flags: 0,
		state: ButtonState.UNPRESSED,
		text: "",
		tooltip: "",
		value: 0,
		images: {},
		actions: {},
		vars: {},
		hotKey: null,
		disabled: false,
		frame: { x: 100, y: 200, w: 40, h: 20 },
		knobStepsCount: kind === "slider" ? 11 : 0,
		scriptingRefs: [],
	};
	ctl.setFlags = (flags, op) => {
		if (op === BitOp.OR) ctl.flags |= flags;
		else if (op === BitOp.NAND) ctl.flags &= ~flags;
		else if (op === BitOp.SET) ctl.flags = flags;
		else ctl.flags = flags;
	};
	ctl.setAction = (action, fn) => {
		ctl.actions[action] = fn;
	};
	ctl.setText = (text) => {
		ctl.text = text;
	};
	ctl.setTooltip = (text) => {
		ctl.tooltip = text;
	};
	ctl.setState = (state) => {
		ctl.state = state;
	};
	ctl.setValue = (value) => {
		ctl.value = value;
	};
	ctl.getValue = () => ctl.value;
	ctl.setDisabled = (disabled) => {
		ctl.disabled = disabled;
	};
	ctl.setHotKey = (key, mod, global) => {
		ctl.hotKey = [key, mod, global];
	};
	ctl.setImage = (slot, image) => {
		ctl.images[slot] = image;
	};
	ctl.setPicture = () => {};
	ctl.setSelectOptions = (opts) => {
		ctl.options = opts;
	};
	ctl.bindDictVariable = (name, value) => {
		ctl.vars[name] = value;
	};
	ctl.assignScriptingRef = (group, overwrite) => {
		ctl.scriptingRefs.push([group, overwrite]);
	};
	ctl.clearScriptingRefs = () => {};
	ctl.removeScriptingRef = () => {};
	// MakeDefault/MakeEscape are the GButton wrappers over SetHotKey (CHU-61).
	ctl.makeDefault = Button.prototype.makeDefault;
	ctl.makeEscape = Button.prototype.makeEscape;
	return ctl;
}

/** Controls that the fixture authors per pack: sliders vs plain buttons. */
function makeWindow(spec = {}) {
	const controls = new Map();
	const win = {
		controls,
		subviews: [],
		flags: 0,
		closed: false,
		modal: null,
		focused: null,
		handlers: {},
		getControl: (id) => controls.get(id) ?? null,
		addSubview(view) {
			win.subviews.push(view);
			if (view.id != null) controls.set(view.id, view);
			return view;
		},
		setFlags(flags, op) {
			win.flags = op === BitOp.OR ? win.flags | flags : flags;
		},
		setEventHandler(event, fn) {
			win.handlers[event] = fn;
		},
		displayModal(shadow) {
			win.modal = shadow;
		},
		setFocused(view) {
			win.focused = view;
		},
		redrawControls() {},
		assignScriptingRef(group, overwrite) {
			win.scriptingRefs ??= [];
			win.scriptingRefs.push([group, overwrite]);
		},
		removeScriptingRef() {},
		setEventProxy() {},
		close() {
			win.closed = true;
			win.handlers[WindowAction.Closed]?.();
		},
	};
	for (const [id, kind] of Object.entries(spec))
		controls.set(Number(id), makeControl(Number(id), kind));
	return win;
}

function makeGs() {
	const bam = (resref) => ({ resref, getFrame: (frame) => ({ resref, frame }) });
	return {
		getString: (ref) => `STR:${ref}`,
		gameData: {
			getFactoryResource: (ref) => bam(ref),
			getAnySprite: (ref, pal, which) => ({ ref, pal, which }),
			loadTable: (name) => {
				if (name === "MOVIDESC") {
					return {
						getRowCount: () => 2,
						// MOVIDESC's column 0 holds strrefs; GetValue answers ints (CHU-62).
						queryField: (row) => String(1000 + row),
						getRowName: (row) => `MOVIE${row}`,
					};
				}
				return null;
			},
		},
	};
}

function makeSvc({ views = {} } = {}) {
	const options = new Map();
	// ... and it must BE the engine dictionary: `Control_SetVarAssoc` (GUIScript.cpp:1863–1880)
	// and `Slider::UpdateState` (Slider.cpp:84–90) read `core->GetDictionary()`, so the slider's
	// starting knob position comes from here, not from the script's `GetVar` seam.
	setGuiDictionary(options);
	const calls = {
		pause: [],
		saveConfig: 0,
		updateVolume: [],
		gamma: [],
		tooltipDelay: 0,
		mouseSpeed: [],
		quit: 0,
		nextScript: [],
		movies: [],
		tokens: new Map(),
		loads: [],
	};
	const gs = makeGs();
	const svc = {
		gameType: "pst",
		gs,
		calls,
		windows: {},
		getString: gs.getString,
		getOption: (variable) => options.get(variable) ?? 0,
		setOption: (variable, value) => options.set(variable, value),
		getVar: (variable) => options.get(variable) ?? 0,
		setVar: (variable, value) => options.set(variable, value),
		SetToken: (name, value) => calls.tokens.set(name, value),
		gamePause: (state, which) => calls.pause.push([state, which]),
		saveConfig: () => {
			calls.saveConfig += 1;
			return true;
		},
		updateVolume: (group) => calls.updateVolume.push(group),
		SetGamma: (brightness, contrast) => calls.gamma.push([brightness, contrast]),
		UpdateTooltipDelay: () => {
			calls.tooltipDelay += 1;
		},
		SetMouseScrollSpeed: (speed) => calls.mouseSpeed.push(speed),
		quitGame: () => {
			calls.quit += 1;
		},
		setNextScript: (name) => calls.nextScript.push(name),
		playMovie: (name, flags) => calls.movies.push([name, flags]),
		getView: (name) => views[name] ?? null,
		loadWindow: (id, pack) => {
			calls.loads.push([id, pack]);
			const window = makeWindow(WINDOW_SPECS[`${pack}:${id}`] ?? {});
			svc.windows[`${pack}:${id}`] = window;
			return window;
		},
		// GUIOPT.py:75 reads GemRB.Version, which the module does not define (FA-45); the port
		// reads the constant GUIScript.cpp:13204 publishes.
		GEMRB_VERSION: "v1.1.0000",
		options,
	};
	return svc;
}

/** The controls the fixture authors for each page (sliders need a knob count). */
const WINDOW_SPECS = {
	"GUIOPT:0": {
		0: "button",
		1: "button",
		2: "button",
		3: "button",
		4: "button",
		5: "button",
		6: "button",
		7: "button",
		9: "button",
		268435463: "label",
	},
	"GUIOPT:1": {
		1: "slider",
		2: "slider",
		4: "button",
		5: "button",
		6: "button",
		7: "button",
		8: "button",
		9: "label",
		10: "button",
		11: "button",
		13: "button",
		14: "button",
		15: "button",
	},
	"GUIOPT:3": { 0: "button", 1: "button", 3: "label" },
	"GUIOPT:4": { 0: "button", 1: "button", 2: "button", 3: "label" },
	"GUIOPT:5": {
		1: "slider",
		2: "slider",
		3: "slider",
		4: "slider",
		5: "slider",
		6: "button",
		7: "button",
		8: "button",
		9: "label",
		10: "button",
		11: "button",
		12: "button",
		13: "button",
		14: "button",
		15: "button",
		16: "button",
		17: "button",
		18: "button",
		19: "button",
	},
	"GUIOPT:6": {
		1: "slider",
		2: "slider",
		3: "slider",
		4: "slider",
		5: "button",
		6: "button",
		8: "button",
		9: "button",
		10: "button",
		11: "button",
		12: "label",
		13: "button",
		14: "button",
		15: "button",
		16: "button",
		17: "button",
		18: "button",
		20: "button",
		21: "button",
		22: "button",
		23: "button",
	},
	"GUIOPT:8": {
		1: "slider",
		2: "slider",
		3: "button",
		4: "button",
		5: "button",
		6: "button",
		7: "button",
		8: "button",
		9: "label",
		10: "button",
		11: "button",
		12: "button",
		13: "button",
		14: "button",
		15: "button",
		17: "button",
		19: "button",
		20: "slider",
		21: "button",
		22: "slider",
		23: "button",
	},
	"GUIOPT:9": {
		1: "label",
		2: "button",
		3: "button",
		4: "button",
		5: "button",
		6: "button",
		7: "button",
		8: "button",
		9: "button",
		10: "button",
		11: "button",
		12: "button",
		13: "button",
		14: "button",
		15: "button",
		16: "button",
		17: "button",
	},
	"GUIKEYS:0": Object.fromEntries([
		[0x10000001, "label"],
		[3, "button"],
		[4, "button"],
		[5, "button"],
		...Array.from({ length: 12 }, (_, i) => [0x10000005 + i, "label"]),
		...Array.from({ length: 12 }, (_, i) => [0x10000041 + i, "label"]),
	]),
	"GUIMOVIE:0": { 0: "list", 2: "button", 3: "button", 4: "button" },
};

test("the literal key map and its page arithmetic are the Python ones (:339–357)", () => {
	assert.equal(KEYS_PAGE_SIZE, 60);
	assert.equal(KEYS_PAGE_COUNT, 1, "twelve rows fit one page");
	assert.deepEqual(KEY_LIST[0], ["GemRB", null], "a section header has no key");
	assert.deepEqual(KEY_LIST[1], ["Grab pointer", "^G"]);
	assert.deepEqual(KEY_LIST[11], ["", null], "the trailing blank row ends the list");
});

test("TrySavingConfiguration logs a refused SaveConfig (:88–90)", () => {
	const svc = makeSvc();
	assert.deepEqual(
		captureLogs(() => trySavingConfiguration(svc)),
		[],
	);
	assert.equal(svc.calls.saveConfig, 1);
	const refusing = { saveConfig: () => false };
	const lines = captureLogs(() => trySavingConfiguration(refusing));
	assert.match(lines.join("\n"), /could not write the config/);
});

test("the main page pauses once, saves the config and buttons every row (:31–83)", () => {
	const svc = makeSvc();
	const window = makeWindow(WINDOW_SPECS["GUIOPT:0"]);
	svc.getString = (ref) => (ref === 2592 ? "  Load   Game " : `STR:${ref}`);
	initOptionsWindow(svc, window);
	assert.deepEqual(svc.calls.pause, [[1, 1]]);
	assert.equal(svc.calls.saveConfig, 1);
	assert.equal(window.getControl(0).text, "STR:28638");
	assert.equal(window.getControl(1).text, "STR:2595");
	assert.equal(window.getControl(2).text, "Load Game", "whitespace is squished (:52–54)");
	assert.equal(window.getControl(3).text, "STR:20639");
	assert.equal(window.getControl(4).text, "STR:28781");
	assert.equal(window.getControl(5).text, "STR:29720");
	assert.equal(window.getControl(6).text, "STR:29722");
	assert.equal(window.getControl(7).text, "STR:29723");
	assert.equal(window.getControl(9).text, "STR:38156");
	assert.equal(window.getControl(0x10000007).text, "v1.1.0000");
	for (const id of [0, 1, 2, 3, 4, 5, 6, 7, 9]) {
		assert.equal(
			typeof window.getControl(id).actions[ControlAction.Click],
			"function",
			`button ${id}`,
		);
	}
	// the GemRB options button is created from the Audio button's frame (:80–81)
	const extra = window.subviews.at(-1);
	assert.equal(extra?.constructor?.name, "Button", "a real Button at the Audio frame + (115, 80)");
	assert.equal(extra.frame.x, 215);
	assert.equal(extra.frame.y, 280);
});

test("the main page's Quit/Load presses open their question windows (:47, :55)", () => {
	const svc = makeSvc();
	const window = makeWindow(WINDOW_SPECS["GUIOPT:0"]);
	initOptionsWindow(svc, window);
	window.getControl(1).actions[ControlAction.Click]();
	assert.deepEqual(svc.calls.loads.at(-1), [4, "GUIOPT"]);
	window.getControl(2).actions[ControlAction.Click]();
	assert.deepEqual(svc.calls.loads.at(-1), [3, "GUIOPT"]);
});

test("the video page binds its sliders, checkboxes and the Done/Cancel pair (:94–116)", () => {
	const svc = makeSvc();
	svc.GetView = (name) => (name === "OPTHELP" ? svc.windows["GUIOPT:1"].getControl(9) : null);
	const window = openVideoOptionsWindow(svc);
	const buddy = window.getControl(15);
	assert.equal(buddy.text, "STR:30898");
	buddy.actions[ControlAction.HoverBegin]();
	assert.equal(window.getControl(9).text, "STR:31221");
	buddy.actions[ControlAction.HoverEnd]();
	assert.deepEqual(svc.calls.loads.at(-1), [1, "GUIOPT"]);
	assert.equal(window.getControl(9).text, "STR:31052", "OptHelpText's default (:104)");
	assert.equal(window.getControl(9).value, 31052, ":140 keeps the strref as the value");
	assert.deepEqual(window.getControl(9).scriptingRefs.at(-1), [0, "OPTHELP"]);
	assert.equal(
		window.getControl(7).text,
		"STR:1403",
		"Done: PST's STR_OPT_DONE (GUIOPTControls.py:15–17, CHU-72)",
	);
	assert.equal(window.getControl(8).text, "STR:4196", "Cancel: PST's STR_OPT_CANCEL");
	assert.equal(window.getControl(7).vars.Cancel, 0, "PST's Done binds Cancel=0 (:118–119)");
	assert.equal(window.getControl(8).vars.Cancel, 1, "and Cancel binds 1 (:130–131)");
	assert.equal(window.getControl(1).knobStepsCount, 11);
	assert.equal(window.modal, ModalShadow.Gray);
	// OPT53-9: OptDone only makes Done the RETURN default (GUIOPTControls.py:109–116), never focus
	assert.equal(window.focused, null, "Done is not focused");
});

test("the gamma sliders re-apply brightness/5 and contrast/20 as they move (:118–121)", () => {
	const svc = makeSvc();
	svc.options.set("Brightness Correction", 10);
	svc.options.set("Gamma Correction", 40);
	const window = openVideoOptionsWindow(svc);
	window.getControl(1).actions[ControlAction.ValueChange](window.getControl(1));
	assert.deepEqual(svc.calls.gamma.at(-1), [2, 2]);
	assert.equal(window.getControl(9).text, "STR:31431", "the slider shows its help strref");
	gammaFeedback(svc, window, 31459);
	assert.equal(window.getControl(9).text, "STR:31459");
	assert.deepEqual(svc.calls.gamma.at(-1), [2, 2]);
});

test("the audio page snapshots its options and Cancel restores them (:125–162)", () => {
	const svc = makeSvc();
	svc.options.set("Volume Ambients", 4);
	const window = openAudioOptionsWindow(svc);
	assert.equal(window.getControl(9).text, "STR:31210");
	// move a slider, then cancel
	svc.options.set("Volume Ambients", 9);
	svc.options.set("Cancel", 1);
	window.close();
	assert.equal(svc.options.get("Volume Ambients"), 4, "the snapshot is restored (:136–137)");
	assert.equal(svc.calls.updateVolume.at(-1), 2, "and the ambients are refreshed (:138)");
	assert.equal(svc.calls.saveConfig, 1, "OnClose saves either way (:140)");
	// Done keeps the new value
	const svc2 = makeSvc();
	const win2 = openAudioOptionsWindow(svc2);
	svc2.options.set("Volume SFX", 7);
	win2.close();
	assert.equal(svc2.options.get("Volume SFX"), 7);
});

test("UpdateVolume writes the help line and refreshes music then ambients (:164–169)", () => {
	const svc = makeSvc();
	const window = makeWindow(WINDOW_SPECS["GUIOPT:5"]);
	updateVolume(svc, window, 31227);
	assert.equal(window.getControl(9).text, "STR:31227");
	assert.deepEqual(svc.calls.updateVolume.slice(-2), [1, 2]);
});

test("the gameplay page re-applies tooltips and the mouse speed live (:173–210)", () => {
	const svc = makeSvc();
	svc.options.set("Mouse Scroll Speed", 3);
	const window = openGameplayOptionsWindow(svc);
	assert.deepEqual(svc.calls.loads.at(-1), [6, "GUIOPT"]);
	window.getControl(1).actions[ControlAction.ValueChange]();
	assert.equal(svc.calls.tooltipDelay, 1);
	assert.equal(window.getControl(12).text, "STR:31232");
	window.getControl(2).actions[ControlAction.ValueChange]();
	assert.deepEqual(svc.calls.mouseSpeed.at(-1), 3);
	assert.equal(window.getControl(12).text, "STR:31230");
	// the two PST-only page buttons show their help on press (:492–496)
	window.getControl(8).actions[ControlAction.Click]();
	assert.equal(window.getControl(12).text, "STR:31213");
	assert.deepEqual(svc.calls.loads.at(-1), [8, "GUIOPT"], "the feedback page opened");
});

test("the feedback page maps the circle slider to GUI Feedback Level (:214–243)", () => {
	const svc = makeSvc();
	svc.options.set("GUI Feedback Level", 4);
	const window = openFeedbackOptionsWindow(svc);
	assert.equal(svc.options.get("Circle Feedback"), 3);
	// optSlider re-publishes the GUI dictionary's value before OnChange runs, so a moved
	// slider is "dict first, then the page's own variable" (GUIOPTControls.py:40–45).
	getGuiDictionary().set("Circle Feedback", 5);
	svc.options.set("Circle Feedback", 5);
	window.getControl(1).actions[ControlAction.ValueChange]();
	assert.equal(svc.options.get("GUI Feedback Level"), 6);
	assert.deepEqual(svc.calls.loads.at(-1), [8, "GUIOPT"]);
});

test("the autopause page binds seven bits of one variable (:247–266)", () => {
	const svc = makeSvc();
	const window = openAutopauseOptionsWindow(svc);
	assert.deepEqual(svc.calls.loads.at(-1), [9, "GUIOPT"]);
	assert.equal(window.getControl(1).text, "STR:31214");
	assert.equal(window.getControl(16).text, "STR:1403");
	assert.equal(window.getControl(17).text, "STR:4196");
	for (const [id, bit] of [
		[2, 4],
		[3, 8],
		[4, 16],
		[5, 2],
		[6, 1],
		[7, 32],
		[8, 64],
	]) {
		assert.equal(window.getControl(id).vars["Auto Pause State"] >>> 0, bit, `button ${id}`);
	}
});

test("the load and quit questions carry their strrefs and actions (:271–335)", () => {
	const svc = makeSvc();
	const load = openLoadMsgWindow(svc);
	assert.equal(load.getControl(0).text, "STR:28648");
	assert.equal(load.getControl(1).text, "STR:4196");
	assert.equal(load.getControl(3).text, "STR:39432");
	load.getControl(0).actions[ControlAction.Click]();
	assert.equal(svc.calls.quit, 1);
	assert.deepEqual(svc.calls.nextScript, ["GUILOAD"]);

	const quit = makeSvc();
	const quitWindow = openQuitMsgWindow(quit);
	assert.equal(quitWindow.getControl(0).text, "STR:28645");
	assert.equal(quitWindow.getControl(0).state, ButtonState.DISABLED, "no GC view means no save");
	assert.equal(quitWindow.getControl(3).text, "STR:39430");
	assert.deepEqual(quitWindow.getControl(2).hotKey, [GEM_KEY.ESCAPE, 0, false]);
	quitWindow.getControl(1).actions[ControlAction.Click]();
	assert.deepEqual(quit.calls.nextScript, ["Start"]);

	const withGC = makeSvc({ views: { GC: { name: "gamecontrol" } } });
	const enabled = openQuitMsgWindow(withGC);
	assert.equal(enabled.getControl(0).state, ButtonState.ENABLED);

	saveGame(withGC);
	assert.equal(withGC.options.get("QuitAfterSave"), 1);
	assert.deepEqual(withGC.calls.loads.at(-1), [0, "GUISAVE"], "PST's save page (:335)");
	quitGame(withGC);
	assert.equal(withGC.calls.quit, 1);
});

test("the key map fills its page from the literal table (:359–416)", () => {
	const svc = makeSvc();
	const window = openKeyboardMappingsWindow(svc);
	assert.deepEqual(svc.calls.loads.at(-1), [0, "GUIKEYS"]);
	assert.equal(window.getControl(3).text, "STR:49051");
	assert.equal(window.getControl(4).text, "STR:1403");
	assert.equal(window.getControl(5).text, "STR:4196");
	assert.deepEqual(window.getControl(4).hotKey, [GEM_KEY.RETURN, 0, false]);
	assert.deepEqual(window.getControl(5).hotKey, [GEM_KEY.ESCAPE, 0, false]);
	assert.equal(svc.calls.tokens.get("PAGE"), "1");
	assert.equal(svc.calls.tokens.get("NUMPAGES"), String(KEYS_PAGE_COUNT));
	assert.equal(window.getControl(0x10000001).text, "STR:49053");
	// row 0 is the "GemRB" section header: blank key cell, cyan label
	assert.equal(window.getControl(0x10000005).text, "");
	assert.equal(window.getControl(0x10000041).text, "GemRB");
	// row 1 is the "Grab pointer" action: key text plus the KeyAction binding
	assert.equal(window.getControl(0x10000006).text, "^G");
	assert.equal(window.getControl(0x10000042).text, "Grab pointer");
	assert.equal(window.getControl(0x10000006).vars.KeyAction, 1);
	assert.equal(window.getControl(0x10000042).vars.KeyAction, 1);
	// rows past the table are blank section headers
	assert.equal(window.getControl(0x10000005 + 11).text, "");
});

test("the movie list comes from MOVIDESC and plays the row name (:442–479)", () => {
	const svc = makeSvc();
	const window = openMoviesWindow(svc);
	assert.deepEqual(svc.calls.loads.at(-1), [0, "GUIMOVIE"]);
	assert.equal(svc.options.get("SelectedMovie"), 0);
	assert.equal(window.modal, ModalShadow.Black);
	// :464 — the strrefs resolve and the list binds SelectedMovie with value -1 (CHU-62).
	assert.deepEqual(
		window.getControl(0).options.map((o) => o.text),
		["STR:1000", "STR:1001"],
	);
	assert.equal(window.getControl(0).vars.SelectedMovie, 0xffffffff, "-1 as the ieDword value");
	assert.equal(window.getControl(2).text, "STR:33034");
	assert.equal(window.getControl(4).text, "STR:1403");
	window.getControl(2).actions[ControlAction.Click]();
	assert.deepEqual(svc.calls.movies.at(-1), ["MOVIE0", 1]);
	svc.options.set("SelectedMovie", 1);
	window.getControl(2).actions[ControlAction.Click]();
	assert.deepEqual(svc.calls.movies.at(-1), ["MOVIE1", 1]);
	window.getControl(3).actions[ControlAction.Click]();
	assert.deepEqual(svc.calls.movies.at(-1), ["CREDITS", 1]);
});

test("the key-map press colours the row it selects (:420–436)", () => {
	const svc = makeSvc();
	const window = openKeyboardMappingsWindow(svc);
	assert.equal(getLastKeyAction(), null, "opening resets the highlight (:362)");
	svc.options.set("KeyAction", 2);
	// onActionLabelPress is not bound upstream (both OnPress lines are comments)
	assert.equal(window.getControl(0x10000005).actions[ControlAction.Click], undefined);
});
