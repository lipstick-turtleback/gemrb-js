// SPDX-License-Identifier: GPL-2.0-or-later
// W10-GUISB-10 — the options pages' per-game branches were collapsed to the BG2/EE
// arm, so an IWD1/IWD2 install bound BG2 controls. Upstream dispatches on GameCheck:
//   gameplay   GUIOPT.py:319–327 — Heal Party on Rest (50/48/2241/2242) for BG2/EE,
//              Maximum HP (50/49/17378/15136) for IWD1/IWD2; the Hotkey page (51)
//              exists only for BG2/EE.
//   autopause  GUIOPT.py:399–409 — IWD1/IWD2 use 30/31 (enemy), 26/28 (trap),
//              36/37 (spell) and 33/34 (centre); the other windows that carry
//              control 26 use 26/27 (enemy); BG2/EE use 31/33 (spell), 34/30 (trap)
//              and 37/36 (centre).
//   video      GUIOPT.py:165–168 — IWD1/IWD2 add TranslucentBlt (56/52/14447/15141)
//              and StaticAnims (57/54/14578/18004).

import assert from "node:assert/strict";
import test from "node:test";
import { getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import {
	openAutopauseOptions,
	openGameplayOptions,
	openVideoOptions,
} from "../src/GUIScripts/GUIOPT.js";
import {
	Button,
	ControlAction,
	Label,
	Point,
	Region,
	Slider,
	WindowManager,
} from "../src/index.js";

/** The CHU classes each page carries. `sliders`/`label` are the ids whose control
 * class matters (Slider has setPosition, the OPTHELP area is a TextArea/Label); every
 * other id the page binds is a button. */
function fakeControl(window, id, kind) {
	const frame = new Region(0, id, 60, 18);
	const control =
		kind === "slider"
			? new Slider(frame, new Point(3, 3), 10, 10)
			: kind === "label"
				? new Label(frame)
				: new Button(frame);
	control.controlId = id;
	window.addSubview(control);
	return control;
}

/** One options page: `ids` with the given kind, the rest as buttons. */
function page(manager, windowId, ids, { sliders = [], label = null } = {}) {
	const win = manager.createWindow(windowId, new Region(0, 0, 640, 480));
	for (const id of ids) {
		const kind = sliders.includes(id) ? "slider" : id === label ? "label" : "button";
		fakeControl(win, id, kind);
	}
	return win;
}

const options = { "Auto Pause State": 0, "Auto Pause Center": 0 };
const baseSvc = (windows, gameType) => {
	const opened = [];
	return {
		opened,
		svc: {
			gameType,
			getString: (ref) => `[${ref}]`,
			gs: { gameData: { getFactoryResource: () => null } },
			GetView: getScriptingView,
			getOption: (name) => options[name] ?? 0,
			setOption: (name, value) => {
				options[name] = value;
			},
			saveConfig() {},
			loadWindow: (id) => {
				opened.push(id);
				return windows[id] ?? null;
			},
		},
	};
};

function checkHelp(window, id, ref, hover = false) {
	const control = window.getControl(id);
	const area = getScriptingView("OPTHELP");
	area.setText("before");
	assert.equal(control.tooltip, "");
	if (hover) control.onMouseEnter({});
	else control.performAction(ControlAction.Click);
	assert.equal(area.queryText(), `[${ref}]`, `control ${id} updates the help area`);
}

test("W10-GUISB-10: IWD2 gameplay shows Maximum HP and no Hotkey page", () => {
	const manager = new WindowManager();
	const gameplay = page(
		manager,
		8,
		[1, 2, 3, 12, 14, 19, 42, 47, 50, 48, 49, 21, 22, 23, 24, 25, 27, 44, 46, 40, 5, 6, 7, 20, 51],
		{
			sliders: [1, 2, 3, 12],
			label: 40,
		},
	);
	const { svc } = baseSvc({ 8: gameplay }, "iwd2");
	openGameplayOptions(svc);
	checkHelp(gameplay, 50, 15136, true);
	checkHelp(gameplay, 49, 15136, true);
	gameplay.getControl(49).onMouseLeave({});
	assert.equal(gameplay.getControl(40).queryText(), "[18042]");
	checkHelp(gameplay, 1, 18017, true);
	gameplay.getControl(1).onMouseLeave({});
	assert.equal(gameplay.getControl(40).queryText(), "[18042]");
	assert.equal(gameplay.getControl(48).actions.size, 0);
	assert.equal(gameplay.getControl(51).text, "", "the Hotkey page is not bound outside BG2/EE");
});

test("W10-GUISB-10: BG2:EE gameplay keeps Heal Party on Rest and the Hotkey page", () => {
	const manager = new WindowManager();
	const gameplay = page(
		manager,
		8,
		[1, 2, 3, 12, 14, 19, 42, 47, 50, 48, 49, 21, 22, 23, 24, 25, 27, 44, 46, 40, 5, 6, 7, 20, 51],
		{
			sliders: [1, 2, 3, 12],
			label: 40,
		},
	);
	const { svc } = baseSvc({ 8: gameplay }, "bg2ee");
	openGameplayOptions(svc);
	checkHelp(gameplay, 50, 2242);
	checkHelp(gameplay, 48, 2242);
	assert.equal(gameplay.getControl(51).text, "[816]", "the Hotkey page is bound");
});

test("W10-GUISB-10: the autopause page uses the IWD ids on IWD and the BG2 ids elsewhere", () => {
	for (const gameType of ["iwd2", "bg2ee"]) {
		const manager = new WindowManager();
		const auto = page(
			manager,
			10,
			[
				1, 2, 3, 4, 5, 13, 25, 26, 27, 28, 30, 31, 33, 34, 36, 37, 15, 17, 18, 19, 20, 21, 22, 24,
				11, 14,
			],
			{ label: 15 },
		);
		const { svc } = baseSvc({ 10: auto }, gameType);
		openAutopauseOptions(svc);
		if (gameType === "iwd2") {
			for (const [id, ref] of [
				[26, 18560],
				[28, 18560],
				[30, 23514],
				[36, 26311],
				[33, 24888],
			])
				checkHelp(auto, id, ref, true);
		} else {
			for (const [id, ref] of [
				[26, 23514],
				[31, 31872],
				[34, 58171],
				[37, 10571],
			])
				checkHelp(auto, id, ref);
			assert.equal(auto.getControl(28).actions.size, 0);
		}
	}
});

test("W10-GUISB-10: IWD video options add TranslucentBlt and StaticAnims", () => {
	const manager = new WindowManager();
	const video = page(
		manager,
		6,
		[3, 5, 6, 7, 9, 21, 22, 32, 33, 35, 36, 37, 38, 40, 41, 42, 44, 46, 48, 50, 51, 52, 54, 56, 57],
		{ sliders: [3, 22], label: 33 },
	);
	const { svc } = baseSvc({ 6: video }, "iwd"); // its help comes with a click
	openVideoOptions(svc);
	for (const [id, ref] of [
		[56, 15141],
		[52, 15141],
		[57, 18004],
		[54, 18004],
		[37, 17205],
	])
		checkHelp(video, id, ref);
	// the shared arm still ran
	video.getControl(9).doToggle();
	video.getControl(9).performAction(ControlAction.Click);
	assert.equal(options["Full Screen"], 1, "the Full Screen checkbox still toggles");
});

test("the switches for the video cards of 2002 are gray in Icewind Dale II, and say why (DEADOPT-1)", () => {
	const ids = [3, 5, 6, 7, 9, 21, 22, 32, 33, 35, 36, 37, 38, 40, 41, 42, 44, 46, 48, 50, 51, 52];
	const video = page(new WindowManager(), 6, [...ids, 54, 56, 57], { sliders: [3, 22], label: 33 });
	openVideoOptions(baseSvc({ 6: video }, "iwd2").svc);
	for (const [id, buddy, ref] of [
		[56, 52, 15141],
		[57, 54, 18004],
		[40, 44, 15135],
	]) {
		assert.equal(video.getControl(id).greyWhenDisabled, true, `control ${id}`);
		const area = getScriptingView("OPTHELP");
		area.setText("before");
		video.getControl(buddy).onMouseEnter({});
		video.getControl(buddy).performAction(ControlAction.Click);
		assert.match(area.queryText(), new RegExp(`^\\[${ref}\\]\\n\\n\\w`), `caption ${buddy}`);
	}
});
