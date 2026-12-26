// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { Label } from "../src/core/GUI/Label.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { findPortraitRow, openPortraitWindow } from "../src/GUIScripts/GUIPortraitCommon.js";

test("the portrait page cycles by gender and applies FillPlayerInfo on Done (GUIPortraitCommon.py:46–286)", () => {
	const manager = new WindowManager();
	const win = manager.createWindow(18, new Region(0, 0, 320, 240));
	for (const id of [0, 1, 2, 3, 4, 5]) {
		const b = new Button(new Region(10, id * 30, 60, 24));
		b.controlId = id;
		win.addSubview(b);
	}
	const applied = [];
	const pc = {
		InParty: 1,
		// resrefs are lowercase; the large suffix "M" lands as "m" (:26–28, :144–148)
		LargePortrait: "p1qm",
		SmallPortrait: "p1qs",
		copyPortrait: () => null,
		getStat: (stat) => (stat === IE.IE_SEX ? 0 : 0),
		setPortrait: (ref, which) => applied.push(["portrait", which, ref]),
		updateAnimationID: () => 0,
		setOver: (v) => applied.push(["over", v]),
		initButtons: (cls, forced) => applied.push(["buttons", cls, forced]),
	};
	const table = {
		getRowCount: () => 3,
		getRowName: (i) => ["p0", "p1q", "p2"][i],
		queryFieldSigned: (row) => (row === 1 ? 1 : 0),
	};
	const pictures = [];
	const svc = {
		GameGetSelectedPCSingle: () => pc,
		getString: (ref) => `[${ref}]`,
		loadWindow: () => win,
		gameType: "bg2ee",
		// SpriteFromPy's ImageMgr lookup (PythonConversions.cpp:94–107) — the seam the
		// shared Button_SetPicture binding reads (CHU-32: no BAM fallback).
		getImage: (ref) => {
			pictures.push(ref);
			return { Frame: { w: 10 } };
		},
		gs: {
			gameData: {
				loadTable: () => table,
			},
			getGame: () => ({ findPC: () => pc }),
			hasFeature: () => false,
		},
	};
	openPortraitWindow(svc);

	// Python rstrip("[ms]") strips the whole trailing run: p1qm → p1q → row 1;
	// the preview draws row name + "L" (:144–154, :420–425)
	assert.equal(pictures[0], "p1qL");
	assert.equal(findPortraitRow(table, "p1mm", svc), 0, "p1mm strips to p1, no row");
	// PORTRAIT-CASE-1: the games store capitals, and a name may itself end in M
	assert.equal(findPortraitRow(table, "P1QM", svc), 1);
	const names = ["NCERND", "NYOSHIM"];
	const pictureTable = { getRowCount: () => names.length, getRowName: (i) => names[i] };
	assert.equal(findPortraitRow(pictureTable, "NYOSHIMM", svc), 1);
	assert.equal(win.getControl(0).state, ButtonState.LOCKED);

	// cycling skips rows of the other gender (:213–233)
	win.getControl(2).performAction(ControlAction.Click);
	assert.equal(pictures[1], "p2L");
	win.getControl(1).performAction(ControlAction.Click);
	assert.equal(pictures[2], "p0L");

	// Done: PortraitApplySelection → FillPlayerInfo with M/S suffixes (:273–286)
	win.getControl(3).performAction(ControlAction.Click);
	assert.deepEqual(applied, [
		["portrait", 1, "p0M"],
		["portrait", 2, "p0S"],
		["over", false],
		["buttons", 0, true],
	]);
	assert.equal(manager.windows.length, 0, "the appearance window closes on Done");
});

test("the custom portrait page has the title of the page that opened it, and the portrait in use (PORTTITLE-1, PORTNOW-1)", () => {
	const manager = new WindowManager();
	const page = manager.createWindow(18, new Region(0, 0, 320, 240));
	for (let id = 0; id < 8; id++) {
		const button = new Button(new Region(10, id * 30, 60, 24));
		button.controlId = id;
		page.addSubview(button);
	}
	const custom = manager.createWindow(19, new Region(0, 0, 320, 240));
	const title = new Label(new Region(0, 0, 100, 20));
	title.controlId = 0x10000009;
	custom.addSubview(title);
	const frames = [0, 1].map((id) => {
		const button = new Button(new Region(0, 0, 60, 60));
		button.controlId = id;
		custom.addSubview(button);
		return button;
	});
	const asked = [];
	const pc = {
		InParty: 1,
		LargePortrait: "p0m",
		SmallPortrait: "p0s",
		getStat: () => 0,
		copyPortrait: () => null,
	};
	const table = { getRowCount: () => 1, getRowName: () => "p0", queryFieldSigned: () => 0 };
	openPortraitWindow({
		GameGetSelectedPCSingle: () => pc,
		getString: (ref) => `[${ref}]`,
		loadWindow: (id) => (id === 19 ? custom : page),
		gameType: "bg2ee",
		getImage: (name) => {
			asked.push(name);
			return { Frame: { w: 10, h: 10 } };
		},
		gs: {
			gameData: { loadTable: () => table },
			getGame: () => ({ findPC: () => pc }),
			hasFeature: () => false,
		},
	});
	asked.length = 0;
	page.getControl(5).performAction(ControlAction.Click);
	assert.equal(title.text, "[11961]");
	assert.deepEqual(asked, ["p0M", "p0S"], "the portrait in use, large and small");
	for (const button of frames) assert.equal(button.state, ButtonState.LOCKED);
	custom.close();
	page.close();
});
