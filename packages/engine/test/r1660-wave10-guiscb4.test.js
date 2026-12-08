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
			getView: () => null,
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
	assert.equal(gameplay.getControl(50).tooltip, "[17378]", "Maximum HP strref (GUIOPT.py:322)");
	assert.equal(gameplay.getControl(49).tooltip, "[17378]", "and its buddy label is 49");
	assert.equal(gameplay.getControl(48).tooltip, "", "the BG2 Heal Party buddy is untouched");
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
	assert.equal(gameplay.getControl(50).tooltip, "[2241]", "Heal Party on Rest");
	assert.equal(gameplay.getControl(51).text, "[816]", "the Hotkey page is bound");
});

test("W10-GUISB-10: the autopause page uses the IWD ids on IWD and the BG2 ids elsewhere", () => {
	for (const [gameType, expected] of [
		[
			"iwd2",
			{ enemy: 30, trap: 26, spell: 36, centre: 33, bg2Spell: 31, bg2Trap: 34, bg2Centre: 37 },
		],
		[
			"bg2ee",
			{ enemy: 26, trap: 34, spell: 31, centre: 37, bg2Spell: 31, bg2Trap: 34, bg2Centre: 37 },
		],
	]) {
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
		assert.equal(auto.getControl(expected.enemy).tooltip, "[23516]", `${gameType}: enemy row`);
		// Control 31 is the IWD enemy row's buddy and the BG2 spell button, so the
		// discriminating assertions are the rows that only one family binds.
		// Control 26 is the trap button on IWD (26/28) and the enemy button on the other
		// windows (26/27), which makes it the cleanest discriminator; 36 exists only in
		// the IWD arm and 37/31 only in the BG2 one.
		if (gameType === "iwd2") {
			assert.equal(auto.getControl(26).tooltip, "[16519]", "iwd: trap row 26");
			assert.equal(auto.getControl(28).tooltip, "[16519]", "iwd: trap buddy 28");
			assert.equal(auto.getControl(30).tooltip, "[23516]", "iwd: enemy row 30");
			assert.equal(auto.getControl(36).tooltip, "[26310]", "iwd: spell row 36");
			assert.equal(auto.getControl(33).tooltip, "[10574]", "iwd: centre row 33");
		} else {
			assert.equal(auto.getControl(26).tooltip, "[23516]", "bg2: enemy row 26");
			assert.equal(auto.getControl(31).tooltip, "[31875]", "bg2: spell row 31");
			assert.equal(auto.getControl(34).tooltip, "[57354]", "bg2: trap row 34");
			assert.equal(auto.getControl(37).tooltip, "[10574]", "bg2: centre row 37");
			assert.equal(auto.getControl(28).tooltip, "", "the IWD trap buddy 28 is never bound here");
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
	const { svc } = baseSvc({ 6: video }, "iwd2");
	openVideoOptions(svc);
	assert.equal(video.getControl(56).tooltip, "[14447]", "TranslucentBlt (GUIOPT.py:167)");
	assert.equal(video.getControl(52).tooltip, "[14447]", "with buddy 52");
	assert.equal(video.getControl(57).tooltip, "[14578]", "StaticAnims (GUIOPT.py:168)");
	assert.equal(video.getControl(54).tooltip, "[14578]", "with buddy 54");
	// the shared arm still ran
	video.getControl(9).doToggle();
	video.getControl(9).performAction(ControlAction.Click);
	assert.equal(options["Full Screen"], 1, "the Full Screen checkbox still toggles");
});
