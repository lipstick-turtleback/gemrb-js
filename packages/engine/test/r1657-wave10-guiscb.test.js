// SPDX-License-Identifier: GPL-2.0-or-later
// W10-SVC-3 / -GUISB-5 / -GUISB-6 — three wave-10 MED findings around the shared
// script seams:
//   SVC-3   the script-text queue must survive a throwing display limb. Upstream is
//           synchronous (Interface.cpp:1353–1372), so a JS rejection must not end
//           the queue: a rejected promise stays rejected, so every later script and
//           overhead string was dropped for the rest of the session.
//   GUISB-5 the farsight map (GUIMA.showMap) binds ShowMapNotes to
//           IE_GUI_MAP_REVEAL_MAP (GUIMA.py:51, GUIDefines.py:128–131), not to the
//           VIEW_NOTES mode InitMapWindow uses (:87–89).
//   GUISB-6 the mouse-scroll-speed slider. The audit read the missing
//           `DisplayHelpMouseScrollingSpeed` action as "SetMouseScrollSpeed never
//           runs"; the effect is in fact applied by the option write itself
//           (Interface::SetMouseScrollSpeed, Interface.cpp:3541–3544 — ported in
//           boot's setGameplayOption), so the row is disproven and pinned here.

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "@gemrb-js/engine";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { Button } from "../src/core/GUI/Button.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { getGuiDictionary, setGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { MapNoteState } from "../src/core/GUI/MapControl.js";
import { Slider } from "../src/core/GUI/Slider.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { hasMapNotes, showMap } from "../src/GUIScripts/GUIMA.js";
import { gameplayOptionDefaults, openGameplayOptions } from "../src/GUIScripts/GUIOPT.js";

const makeLog = () => {
	const lines = [];
	const push =
		(level) =>
		(msg, ...args) =>
			lines.push([level, String(msg), ...args]);
	const logger = {
		warning: push("W"),
		debug: push("D"),
		message: push("M"),
		error: push("E"),
		once: push("O"),
		getLevel: () => 0,
	};
	return { logger, lines };
};

/** A working script runtime needs the IDS pair + script.2da (GameScript.cpp:1752–1762);
 * this is the smallest fixture boot.test.js uses for the same purpose. */
const idsFixture = () =>
	new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("override/script.2da", "2DA V1.0\n0\nDATA\nOBJECT_IDS_COUNT 0\nMAX_OBJECT_NESTING 0")
		.addFile("override/action.ids", "IDS\n12 SetGlobalTint()")
		.addFile("override/trigger.ids", "IDS\n1 True()")
		.addFile("override/object.ids", "IDS\n1 Myself")
		.addFile("override/instant.ids", "IDS\n");

test("W10-SVC-3: a throwing display limb logs and leaves the script-text queue usable", async () => {
	const { logger, lines } = makeLog();
	const eng = await bootEngine({ filesystem: idsFixture(), logger });
	assert.ok(eng.scriptRuntime, "the fixture builds a script runtime");
	eng.dictionary.set("Subtitles", 1); // makes displayStringCore read the sender area

	// A sender whose Type probe throws: the display limb dies inside the queue
	// (the read at GSUtils.cpp:481–487).
	const boom = {
		get Type() {
			throw new Error("boom-type");
		},
	};
	eng.scriptRuntime.displayStringCore(boom, 5, 1 /* DSF.HEAD */);

	// Anything queued afterwards must still run: this sender's Type is read by the
	// console-suppression test at GSUtils.cpp:481–487.
	let touched = 0;
	const good = {
		get Type() {
			touched++;
			return 1;
		},
		getCurrentArea: () => null,
		overHead: { setText() {}, fixPos() {} },
		Pos: { x: 0, y: 0 },
	};
	eng.scriptRuntime.displayStringCore(good, 6, 0);

	await eng.flushScriptText();
	assert.ok(touched > 0, "the string queued after the failure still reached DisplayStringCore");
	assert.ok(
		lines.some((l) => l[0] === "E" && l.join(" ").includes("DisplayString 5")),
		"the failure is logged with the strref (rule 12)",
	);
	// The chain resolves now: a second flush must not reject.
	await eng.flushScriptText();
});

test("W10-GUISB-5: the farsight map binds ShowMapNotes to REVEAL_MAP, the journal map to VIEW_NOTES", () => {
	const manager = new WindowManager({});
	const win = manager.createWindow(2, new Region(0, 0, 640, 480));
	for (const id of [1, 2, 3, 0x10000003]) {
		const button = new Button(new Region(0, id, 10, 10));
		button.controlId = id;
		win.addSubview(button);
	}
	const svc = {
		isBG2OrEE: true,
		loadWindow: () => win,
		getView: () => null,
		getVar: () => 0,
		setVar() {},
		gamePause: () => 0,
		getSystemVariable: () => 0,
		getPartySize: () => 0,
		gameGetSelectedPCSingle: () => null,
		gs: { getGame: () => ({ controlStatus: 0 }) },
		game: { controlStatus: 0, setControlStatus() {} },
	};
	assert.equal(hasMapNotes(svc), true, "BG2/EE installs have map notes (GUIMA.py:31–33)");
	showMap(svc);
	// InitMapWindow's ReplaceSubview(2, IE_GUI_MAP) (GUIMA.py:76–81) and then
	// showMap's own binding (:51) act on the live control — the reveal mode, not
	// initMapWindow's VIEW_NOTES (:87–89).
	const map = win.getControl(2);
	assert.equal(map.varName, "ShowMapNotes", "the farsight map is bound to the notes variable");
	assert.equal(map.getValue(), MapNoteState.REVEAL, "and to IE_GUI_MAP_REVEAL_MAP (3)");
	assert.equal(MapNoteState.REVEAL, 3, "GUIDefines.py:131");
});

test("W10-GUISB-6 (disproven): moving the mouse-scroll slider applies SetMouseScrollSpeed", async () => {
	const { logger } = makeLog();
	const eng = await bootEngine({ filesystem: idsFixture(), logger });
	// Interface::SetMouseScrollSpeed (Interface.cpp:3541–3547) stores the step * 2 and
	// GetMouseScrollSpeed returns it; the GUIOPT slider's OnChange writes the option
	// through svc.setOption (GUIOPTControls.js:47–50), which is this method.
	// `Interface::Main` derives the startup step once (Interface.cpp:996–1013) and the canonical
	// `Interface::mousescrollspd` is the law afterwards; the dinner bell is
	// `SetMouseScrollSpeed`, not a dictionary write (round-53 OPT53-6 retired the boot-private
	// shadow that used to make this method the writer).
	eng.setGameplayOption("Mouse Scroll Speed", 30);
	const derived = eng.getMouseScrollSpeed();
	assert.ok(derived > 0, "Interface::Main derived a step");
	eng.setGameplayOption("Mouse Scroll Speed", 40);
	assert.equal(eng.getMouseScrollSpeed(), derived, "a dictionary write does not move the store");
	eng.guiScriptSvc().SetMouseScrollSpeed(40);
	// EDGESPEED-1: the step is derived as at the start; without a known frame rate that is speed + 1
	assert.equal(eng.getMouseScrollSpeed(), 82, "SetMouseScrollSpeed does (Interface.cpp:996–1013)");

	// GUIOPT-level: the slider really carries a ValueChange action, and moving it
	// writes the option through svc.setOption (GUIOPTControls.js:47–50).
	const manager = new WindowManager({});
	const win = manager.createWindow(8, new Region(0, 0, 640, 480));
	const sliders = {};
	for (const id of [1, 2, 3, 12]) {
		const slider = new Slider(new Region(10, id * 25, 60, 20), new Point(3, 3), 10, 10);
		slider.controlId = id;
		sliders[id] = slider;
		win.addSubview(slider);
	}
	for (const id of [21, 22, 23, 24, 25, 27, 44, 46, 48, 40, 5, 6, 7, 20, 51, 14, 19, 42, 47, 50]) {
		const control =
			id === 40
				? new Label(new Region(10, 430, 200, 30))
				: new Button(new Region(10, id * 25, 80, 20));
		control.controlId = id;
		win.addSubview(control);
	}
	const options = { "Mouse Scroll Speed": 20, Tooltips: 50 };
	// The fake store must be the engine dictionary: `Control_SetVarAssoc`/`Slider::UpdateState`
	// (GUIScript.cpp:1863–1880, Slider.cpp:84–90) set the knob from `core->GetDictionary()`, and
	// the two `setGameplayOption` calls above wrote THIS boot's dictionary — so the knob starts
	// at the live 40, not at the test's 20, unless the test installs its own (OPT-27-1, r2117).
	setGuiDictionary(new Map(Object.entries(options)));
	openGameplayOptions({
		loadWindow: () => win,
		getString: (ref) => `[${ref}]`,
		gs: { gameData: { getFactoryResource: () => null } },
		getOption: (name) => getGuiDictionary().get(name) ?? gameplayOptionDefaults[name],
		setOption: (name, value) => {
			options[name] = value;
			getGuiDictionary().set(name, value);
			eng.setGameplayOption(name, value);
		},
		// The two bindings DisplayHelpMouseScrollingSpeed reaches (GUIOPT.py:335–338).
		getVar: (name) => getGuiDictionary().get(name) ?? 0,
		SetMouseScrollSpeed: (speed) => eng.guiScriptSvc().SetMouseScrollSpeed(speed),
		saveConfig() {},
	});
	const initial = eng.getMouseScrollSpeed();
	// Upstream has no keyboard path into a Slider at all (Slider.h/.cpp define no
	// OnKeyPress; r1702 G2 deleted the invented one). Move the knob the way the engine
	// does: a mouse-down outside the knob jumps it to that step (Slider::OnMouseDown /
	// SetPosition(Point), Slider.cpp:56–81,112–127).
	const slider = sliders[2];
	const knobX = slider.knobPos.x + (slider.getPosition() + 1) * slider.knobStep;
	slider.onMouseDown(new Point(knobX, slider.knobPos.y), { buttonStates: 1 });
	assert.equal(
		options["Mouse Scroll Speed"],
		20 + 5,
		"the slider steps by its factor (GUIOPT.py:306)",
	);
	assert.equal(
		eng.getMouseScrollSpeed(),
		52,
		"and the engine's scroll speed follows, (25 + 1) * 2 at an unknown frame rate",
	);
	assert.notEqual(eng.getMouseScrollSpeed(), initial);
});
