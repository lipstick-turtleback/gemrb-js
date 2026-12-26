// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { getGuiDictionary, registerScriptableWindow } from "../src/core/GUI/GUIScriptInterface.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { openPaperDollWindow, updatePaperDoll } from "../src/GUIScripts/PaperDoll.js";
import { setBAM } from "../src/plugins/GUIScript/GUIScript.js";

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
		GameGetSelectedPCSingle: () => actor,
		getString: (ref) => `[${ref}]`,
		// GemRB.LoadWindow registers the window's scripting ref (WindowManager::LoadWindow);
		// Window::Close fires the Closed handler only for a referenced window (Window.cpp:31–39).
		loadWindow: (id, pack) => {
			const win = windows.get(id) ?? null;
			if (win && !win.firstScriptingRef()) registerScriptableWindow(win, pack, id);
			return win;
		},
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

test("BG2 Inventory stacks both doll halves and the equipped overlays (bg2/GUIINV.py:140–158)", () => {
	const loaded = [];
	const itemSlots = new Map([
		[0, "HELM"],
		[2, "OFFHAND"],
		[9, "SWORD"],
	]);
	const animations = { HELM: "H1", OFFHAND: "D1", SWORD: "S1" };
	const slots = { findSlot: (slot) => slot + 1, querySlot: (slot) => slot - 1 };
	let animationId = 0x6402;
	const pc = {
		getStat: (stat) => (stat === IE.IE_ANIMATION_ID ? animationId : 4),
		inventory: {
			getEquippedSlot: () => 9,
			getSlotItem: (slot) => {
				const ref = itemSlots.get(slot);
				return ref ? { ItemResRef: ref, Usages: [0, 0, 0], Flags: 0 } : null;
			},
		},
	};
	const svc = {
		gs: {
			getGame: () => ({ slotTable: slots }),
			getPlt: () => null,
			getTranslucentShadows: () => false,
			itemTypes: {
				canUseItemType: (type, item) => type === 256 && item.AnimationType === "D1",
				checkItemType: () => false,
			},
			gameData: {
				loadTable: () => ({
					getRowIndex: () => 0,
					getColumnIndex: (name) => (name === "SIZE" ? 0 : 1),
					queryField: (_row, col) => (col === 0 ? "H" : "CHMT2INV"),
				}),
				// a real Item carries its headers; GemRB.GetItem frees what it reads (:9200)
				getItem: (ref) => ({ Name: ref, AnimationType: animations[ref], extHeaders: [] }),
				freeItem: () => {},
				getFactoryResource: (ref) => {
					loaded.push(ref);
					const halves = [20, 72].map((y) => ({
						getPalette: () => null,
						copy: () => ({ ref, Frame: new Region(0, y, 10, 10) }),
					}));
					return { getFrameCount: () => 2, getCycleSize: () => 2, getFrame: (i) => halves[i] };
				},
			},
		},
	};
	const button = new Button(new Region(0, 0, 100, 100));
	updatePaperDoll(svc, pc, button);
	assert.deepEqual(loaded, ["CHMT2INV", "WPHS1INV", "WPHD1OIN", "WPSH1INV"]);
	assert.deepEqual(
		button.pictureList.map(({ ref }) => ref),
		loaded.flatMap((ref) => [ref, ref]),
	);
	assert.deepEqual(
		button.pictureList.slice(0, 2).map((sprite) => sprite.Frame.y),
		[20, -8],
	);
	assert.equal(button.animation, null);

	// DOLLART-1: the small set has no such sword, the next size has
	svc.hasResource = (ref) => ref !== "WPHS1INV";
	loaded.length = 0;
	updatePaperDoll(svc, pc, button);
	assert.deepEqual(loaded, ["CHMT2INV", "WPSS1INV", "WPHD1OIN", "WPSH1INV"]);

	loaded.length = 0;
	animationId = 0x6404; // bg2/GUIINV.py suppresses clothing colours and equipment here.
	updatePaperDoll(svc, pc, button);
	assert.deepEqual(loaded, ["CHMT2INV"]);
	assert.equal(button.pictureList.length, 2, "refresh removes the previous doll's equipment");
});

test("SWATCH-1: a colour stat of a creature file is its byte four times (GUIScript.cpp:3557)", () => {
	const asked = [];
	const sprite = { copy: () => sprite, getPalette: () => palette, setPalette() {} };
	const palette = { copy: () => palette, copyColors() {} };
	const gs = {
		gameData: { getAnySprite: () => sprite },
		getPalette16: (idx) => {
			asked.push(idx);
			return idx < 256 ? [] : null; // the gradient table has one row per byte value
		},
	};
	const button = { setPicture() {} };
	for (const colour of [4, 0x63636363, 0x8e8e8e8e]) setBAM(gs, button, "COLGRAD", 0, 0, colour);
	setBAM(gs, button, "COLGRAD", 0, 0); // no colour given: the picture stays as it is
	assert.deepEqual(asked, [4, 0x63, 0x8e]);
});
