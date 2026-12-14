// SPDX-License-Identifier: GPL-2.0-or-later
// Installed-data half of docs/engine/mechanics/interface/control-drawing.md: the
// stock BG2:EE GUIOPT windows the page's control tables describe. The page's
// draw laws are synthetic (control-drawing.test.js); these rows are the authored
// data the GUIScripts bind to: control id, CHU type and the frame the draw runs in.

import assert from "node:assert/strict";
import test from "node:test";
import {
	CHU_CONTROL,
	parseChu,
} from "../../../packages/engine/src/plugins/CHUImporter/CHUImporter.js";
import { indexedBG2EE } from "../indexed-bg2ee.js";

const skip = process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false;

/** GUIOPT windows the page's tables describe, keyed by windowId. */
async function guioptWindows() {
	let bytes = null;
	for await (const entry of indexedBG2EE(
		(e) => e.type === 0x3ea && e.resRef.toUpperCase() === "GUIOPT",
	)) {
		bytes = entry.bytes;
	}
	assert.ok(bytes, "GUIOPT.CHU is installed");
	const chu = parseChu(bytes, "GUIOPT");
	const windows = new Map();
	for (const win of chu.windows) {
		const controls = chu.controls.slice(
			win.firstControlIndex,
			win.firstControlIndex + win.controlCount,
		);
		windows.set(win.windowId, { win, controls });
	}
	return windows;
}

test("GUIOPT window 8 (gameplay options) authors the page's sliders, checkboxes, buddy labels and help box", {
	skip,
}, async () => {
	const windows = await guioptWindows();
	const { win, controls } = windows.get(8);
	assert.deepEqual([win.width, win.height, win.backgroundMos], [864, 710, "GOPGAMB"]);
	const byId = new Map(controls.map((c) => [c.controlId, c]));
	// Sliders 1, 2, 3, 12 (CHU type SLIDER); the labels 21/22/23/24 are the buddies.
	assert.deepEqual(
		[1, 2, 3, 12].map((id) => [id, byId.get(id).type]),
		[1, 2, 3, 12].map((id) => [id, CHU_CONTROL.SLIDER]),
	);
	// Checkboxes 14, 19, 42, 47, 50 all carry the ROUNDBUT chrome (OptCheckbox).
	assert.deepEqual(
		[14, 19, 42, 47, 50].map((id) => [id, byId.get(id).image, byId.get(id).cycle]),
		[14, 19, 42, 47, 50].map((id) => [id, "ROUNDBUT", 0]),
	);
	// Buddy labels: 21/22/23/24 for the sliders, 25/27/44/46/48 for the checkboxes.
	assert.deepEqual(
		[21, 22, 23, 24, 25, 27, 44, 46, 48].map((id) => byId.get(id)?.image),
		Array(9).fill("GUICTRL"),
	);
	// Help box 40 with its scrollbar, Done 7 and Cancel 20, plus button 51 (Assign Keys).
	assert.deepEqual([byId.get(40).type, byId.get(41).image], [CHU_CONTROL.TEXTAREA, "GUISCRCW"]);
	assert.deepEqual(
		[7, 20, 51].map((id) => [byId.get(id).image, byId.get(id).y]),
		[
			["GUIOSTUL", 639],
			["GUIOSTUR", 639],
			["GUICHLNG", 95],
		],
	);
});

test("GUIOPT window 12 (character sounds) authors its three checkboxes, two radio groups and help text", {
	skip,
}, async () => {
	const windows = await guioptWindows();
	const { controls } = windows.get(12);
	const byId = new Map(controls.map((c) => [c.controlId, c]));
	// Subtitles / Attack Sounds / Footsteps.
	assert.deepEqual(
		[5, 6, 7].map((id) => byId.get(id).image),
		["ROUNDBUT", "ROUNDBUT", "ROUNDBUT"],
	);
	// Command Sounds (8, 9, 10) and Selection Sounds (58, 59, 60) radio groups.
	assert.deepEqual(
		[8, 9, 10, 58, 59, 60].map((id) => byId.get(id)?.image),
		Array(6).fill("ROUNDBUT"),
	);
	// Buddy labels 20/18/19 (checkboxes) and 21/57 (the two groups).
	assert.deepEqual(
		[20, 18, 19, 21, 57].map((id) => byId.get(id)?.image),
		Array(5).fill("GUICTRL"),
	);
	assert.equal(byId.get(16).type, CHU_CONTROL.TEXTAREA, "help control 16");
	assert.deepEqual(
		[byId.get(24).image, byId.get(25).image],
		["GUIOSTUL", "GUIOSTUR"],
		"Done 24 / Cancel 25",
	);
	// The child window is the same 864×710 sound-options sheet the parent uses.
	assert.equal(windows.get(12).win.backgroundMos, "GOPSNDSB");
});
