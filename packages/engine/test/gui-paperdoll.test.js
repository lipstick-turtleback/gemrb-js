// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { getGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { Region } from "../src/core/Region.js";
import { openPaperDollWindow, updatePaperDoll } from "../src/GUIScripts/PaperDoll.js";
import { IE } from "../src/includes/ie_stats.js";

test("the paperdoll window picks a colour band and Done saves the stats (PaperDoll.py:143–327)", () => {
	const manager = new WindowManager();
	const windows = new Map();
	const make = (id, ids) => {
		const win = manager.createWindow(id, new Region(0, 0, 320, 240));
		for (const cid of ids) {
			const b = new Button(new Region(10, cid * 12, 40, 12));
			b.controlId = cid;
			win.addSubview(b);
		}
		windows.set(id, win);
		return win;
	};
	make(21, [0, 3, 4, 5, 6, 12, 13]);
	make(
		22,
		Array.from({ length: 34 }, (_u, i) => i + 1),
	);

	const stats = {};
	const actor = {
		getStat: (stat) => (stat === IE.IE_HAIR_COLOR ? 4 : 0),
		// SaveStats → GemRB.SetPlayerStat → SetBase + CreateDerivedStats (GUIScript.cpp:223–256)
		setBase: (stat, value) => {
			stats[stat] = value;
		},
		createDerivedStats() {},
		services: null,
	};
	const clowncol = {
		queryField: (row, col) => (col < 20 ? String(col) : "*"),
	};
	const sprite = {
		Frame: { w: 10 },
		copy: () => sprite,
		getPalette: () => ({ colors: [], copyColors() {} }),
	};
	const svc = {
		getPC: () => actor,
		getString: (ref) => `[${ref}]`,
		loadWindow: (id) => windows.get(id) ?? null,
		isBG2: true,
		isIWD2: false,
		hasResource: () => true,
		gs: {
			gameData: {
				loadTable: (name) =>
					name === "clowncol"
						? clowncol
						: {
								getRowIndex: () => 0,
								getColumnIndex: () => 0,
								queryField: () => "c01",
								queryFieldSigned: () => 0,
							},
				getFactoryResource: () => ({
					fps: 12,
					getFrame: (frame) => (frame === 0 ? sprite : { ...sprite, Frame: { w: 10 } }),
					getCycleSize: () => 2,
					getCycle: () => ({ getFrame: () => sprite }),
				}),
				getAnySprite: () => sprite,
			},
			getVar: (name) => getGuiDictionary().get(String(name)) ?? null,
			setVar: (name, value) => getGuiDictionary().set(String(name), value),
			getPalette16: () => Array.from({ length: 16 }, (_u, i) => ({ r: i, g: i, b: i })),
			getPlt: () => ({ getSprite2D: () => sprite }),
			getPalette256: () => ({ colors: [] }),
			getTranslucentShadows: () => false,
			tables: null,
		},
	};
	openPaperDollWindow(svc, actor, "GUIREC");

	// hair button opens the picker on row 0; the current band (4) is re-selected (:303–316)
	windows.get(21).getControl(3).performAction(ControlAction.Click);
	const picker = windows.get(22);
	assert.ok(picker, "picker window 22 opened");
	const selected = picker.getControl(4 + 1); // offset 1 for GUIREC (:262)
	assert.equal(selected.state, ButtonState.SELECTED);
	assert.equal(
		getGuiDictionary().get("PickedColor"),
		4,
		"the value survives the SetVarAssoc sweep",
	);

	// picking band 9 closes the picker and previews the new colour (:188–196).
	// A radio button only toggles on the primary mouse button (Button.cpp:501–505).
	picker.getControl(9 + 1).doToggle();
	picker.getControl(9 + 1).performAction(ControlAction.Click);
	assert.equal(getGuiDictionary().get("PickedColor"), 9);

	// Done saves all seven colour stats (:163–166, :219–221)
	windows.get(21).getControl(12).performAction(ControlAction.Click);
	assert.equal(stats[IE.IE_HAIR_COLOR], 9);
	assert.equal(stats[IE.IE_METAL_COLOR], 0);
});

test("updatePaperDoll probes RES_BAM (0x3E8, ie_restype.py:12) and sets the doll animation", () => {
	// regression: the probe used 0x1 (RES_BMP), so no paperdoll BAM ever matched
	// and the inventory ragdoll stayed blank.
	const doll = "CHMT2INV";
	const asked = [];
	const sprite = { Frame: { w: 10 }, copy: () => sprite };
	const cycle = {
		getFrame: () => sprite,
		currentFrame: () => sprite,
		next: () => {},
		getFrameCount: () => 2,
	};
	const factory = {
		fps: 12,
		getFrame: (frame) => sprite,
		getCycleSize: () => 2,
		getCycle: () => cycle,
	};
	const actor = {
		getStat: () => 0x6402,
		services: { getAvatarStruct: () => ({ getArmourLevel: () => "CHMT2" }) },
	};
	const svc = {
		isIWD2: false,
		hasResource: (ref, type) => {
			asked.push([ref, type]);
			return ref === doll && type === 0x3e8;
		},
		gs: {
			gameData: {
				loadTable: (name) =>
					name === "pdolls"
						? {
								getRowIndex: () => 0,
								getColumnIndex: () => 0,
								queryField: () => doll,
							}
						: null,
				getFactoryResource: (ref) => (ref === doll ? factory : null),
			},
			getPalette16: () => Array.from({ length: 16 }, (_u, i) => ({ r: i, g: i, b: i })),
			getTranslucentShadows: () => false,
		},
	};
	const button = new Button(new Region(0, 0, 100, 100));
	updatePaperDoll(svc, actor, button);
	assert.ok(
		asked.some(([ref, type]) => ref === doll && type === 0x3e8),
		`hasResource must be probed with RES_BAM (0x3E8), got ${JSON.stringify(asked)}`,
	);
	assert.ok(button.animation, "the doll BAM animation is set when the resource exists");
});
