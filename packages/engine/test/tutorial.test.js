// SPDX-License-Identifier: GPL-2.0-or-later
// TUTORIAL-1: the tutorial opens from both start pages, and only where the game has one.
// SCRIPTCLICK-1: the click of a script lands where the script says, at any zoom.
import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { hasTutorial } from "../src/GUIScripts/GameCheck.js";
import { runStartBG1EE } from "../src/GUIScripts/Start.js";
import { onLoad } from "../src/GUIScripts/Start2.js";

/** START.CHU, as far as the menus need it. */
function menus(gameType, areas) {
	const windows = new Map();
	const loadWindow = (id) => {
		if (!windows.has(id)) {
			const controls = new Map();
			const getControl = (cid) => {
				if (id === 0 && cid === 7) return null; // the emblem of the campaign
				if (!controls.has(cid)) {
					const one = { frame: { x: 0, y: 0, w: 10, h: 10 }, text: null, off: false };
					Object.assign(one, {
						setText: (text) => Object.assign(one, { text }),
						setAction: (_event, press) => Object.assign(one, { press }),
						setDisabled: (off) => Object.assign(one, { off }),
						setState() {},
						setHotKey() {},
						makeEscape() {},
						setPicture() {},
						setFrameOrigin() {},
					});
					controls.set(cid, one);
				}
				return controls.get(cid);
			};
			windows.set(id, {
				windowId: id,
				frame: { x: 0, y: 0, w: 640, h: 480 },
				getControl,
				addSubview() {},
				focus() {},
				close() {},
				setDisabled() {},
				displayModal() {},
				scriptingRefs: [],
				firstScriptingRef: () => null,
				assignScriptingRef: () => ({}),
			});
		}
		return windows.get(id);
	};
	const vars = new Map([["oldgame", 1]]);
	const scripts = [];
	const films = [];
	const svc = {
		gameType,
		gs: {},
		loadWindow,
		getString: (ref) => `#${ref}`,
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, value) => vars.set(name, value),
		loadTable: (name) =>
			name === "STARTARE" ? { getRowIndex: () => 0, queryField: () => areas.tutorial } : null,
		hasResource: (name) => areas.there.includes(name),
		setNextScript: (name) => scripts.push(name),
		setMasterScript() {},
		loadMusicPL() {},
		SetToken() {},
		playMovie: (name) => films.push(name),
	};
	return { svc, loadWindow, vars, scripts, films };
}

test("the title page of Baldur's Gate opens the tutorial and the credits", async () => {
	const { svc, loadWindow, vars, scripts, films } = menus("bgee", {
		tutorial: "TU0015",
		there: ["TU0015"],
	});
	runStartBG1EE(svc);
	loadWindow(7).getControl(6).press();
	const page = loadWindow(5);
	assert.equal(page.getControl(1).text, "#24353", "the words of this game, not of BG2:EE");
	await page.getControl(10).press();
	assert.equal(vars.get("PlayMode"), 1, "the tutorial's column of STARTARE.2DA");
	assert.equal(scripts.length, 1);
	loadWindow(7).getControl(3).press();
	assert.deepEqual(films, ["ENDCRDIT"]);
});

test("Single Player offers the tutorial where its area is there", () => {
	for (const [gameType, areas, offered] of [
		["bg2ee", { tutorial: "AR0015", there: ["AR0015"] }, true],
		["iwdee", { tutorial: "TU0015", there: [] }, false],
		["bg2ee", { tutorial: undefined, there: [] }, false],
	]) {
		const { svc, loadWindow } = menus(gameType, areas);
		assert.equal(hasTutorial(svc), offered, gameType);
		onLoad(svc);
		const window = loadWindow(0);
		window.getControl(0).press();
		const { text, off } = window.getControl(2);
		assert.equal(Boolean(text) && !off, offered, gameType);
	}
});

test("SCRIPTCLICK-1: a script clicks on a place of the map, and the pointer counts again afterwards", () => {
	for (const scale of [100, 50, 200]) {
		const clicks = [];
		const pointer = { x: 3, y: 4 };
		const control = Object.assign(Object.create(GameControl.prototype), {
			frame: new Region(0, 0, 800, 600),
			viewport: new Region(300, 200, 800, 600),
			screenMousePos: pointer,
			getScalePercent: () => scale,
			convertPointToScreen: ({ x, y }) => ({ x: x + 40, y }),
			onMouseDown: (me) => clicks.push(me),
			onMouseUp: (me) => clicks.push(me),
			onMouseOver: (me) => clicks.push(me),
		});
		control.clickMap({ Pos: { x: 400, y: 260 }, Button: 1, repeats: 1 });
		const [down, up, after] = clicks;
		assert.equal(down, up);
		const at = { 100: [140, 60], 50: [200, 120], 200: [50, 30] }[scale];
		assert.deepEqual([down.x, down.y, down.button, down.repeats], [...at, 1, 1], `${scale} %`);
		assert.equal(after, pointer);
	}
});
