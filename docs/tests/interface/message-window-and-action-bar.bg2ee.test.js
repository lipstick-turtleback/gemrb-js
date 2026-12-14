// SPDX-License-Identifier: GPL-2.0-or-later
// Installed-data half of docs/engine/mechanics/interface/message-window-and-action-bar.md
// §"The action bar: twelve slots, and the controls around them": the stock BG2:EE
// GUIW packs' window 3 (action bar) and window 12 (message pane) control maps,
// read through the port's CHUImporter. Oracle: ActionsWindow.py:22–26,41–43,
// 123–127,1322–1325; MessageWindow.py:31–38,145–152,186–194.

import assert from "node:assert/strict";
import test from "node:test";
import {
	CHU_CONTROL,
	parseChu,
} from "../../../packages/engine/src/plugins/CHUImporter/CHUImporter.js";
import { indexedBG2EE } from "../indexed-bg2ee.js";

const skip = process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false;

/** Every window of one GUIW pack, each with its controls in CHU order. */
async function packWindows(resref) {
	let bytes = null;
	for await (const entry of indexedBG2EE(
		(e) => e.type === 0x3ea && e.resRef.toUpperCase() === resref,
	)) {
		bytes = entry.bytes;
	}
	assert.ok(bytes, `${resref}.CHU is installed`);
	const chu = parseChu(bytes, resref);
	const windows = new Map();
	for (const win of chu.windows) {
		windows.set(win.windowId, {
			win,
			controls: chu.controls.slice(win.firstControlIndex, win.firstControlIndex + win.controlCount),
		});
	}
	return windows;
}

test("window 3 is twelve action slots (controls 0–11) in every stock BG2:EE pack", {
	skip,
}, async () => {
	for (const pack of ["GUIW08", "GUIW10", "GUIW13", "GUIW19", "GUIW20"]) {
		const windows = await packWindows(pack);
		const bar = windows.get(3);
		assert.ok(bar, `${pack} has window 3`);
		const ids = bar.controls.map((c) => c.controlId);
		// ActionsWindow.py:26 GUIBT_COUNT = 12; the IWD2 +6 offset (:22–24) does not apply here.
		for (let i = 0; i < 12; i++) assert.ok(ids.includes(i), `${pack} slot ${i}`);
		assert.ok(
			bar.controls.filter((c) => c.controlId < 12).every((c) => c.type === CHU_CONTROL.BUTTON),
			`${pack}: the twelve slots are buttons`,
		);
	}
});

test("the extras split by pack: 63 (loot) in GUIW10/13, 60/61/62 in GUIW08/19/20", {
	skip,
}, async () => {
	// ActionsWindow.py:1322–1325 (control 63, EE loot), MessageWindow.py:65–69 (60 menu,
	// 61 portrait pane), ActionsWindow.py:123–127 + MessageWindow.py:145–152 (62 clock).
	const expected = new Map([
		["GUIW10", [63]],
		["GUIW13", [63]],
		["GUIW08", [60, 61, 62]],
		["GUIW19", [60, 61, 62]],
		["GUIW20", [60, 61, 62]],
	]);
	for (const [pack, extras] of expected) {
		const windows = await packWindows(pack);
		const ids = windows.get(3).controls.map((c) => c.controlId);
		assert.deepEqual(
			ids.filter((id) => id > 11),
			extras,
			`${pack}: extras after the twelve slots`,
		);
	}
});

test("window 12 is expand / text area / scrollbar / contract in that id order", {
	skip,
}, async () => {
	// MessageWindow.py:31–38 (1 = text area, 2 = scrollbar) and :186–194 (0 expand, 3 contract).
	for (const pack of ["GUIW08", "GUIW10", "GUIW13", "GUIW19", "GUIW20"]) {
		const windows = await packWindows(pack);
		const pane = windows.get(12);
		assert.ok(pane, `${pack} has window 12`);
		assert.deepEqual(
			pane.controls.map((c) => [c.controlId, c.type]),
			[
				[0, CHU_CONTROL.BUTTON],
				[1, CHU_CONTROL.TEXTAREA],
				[2, CHU_CONTROL.SCROLLBAR],
				[3, CHU_CONTROL.BUTTON],
			],
			`${pack}: pane control map`,
		);
	}
});

test("in GUIW10 the authored pane sits exactly on top of the bar", { skip }, async () => {
	// MessageWindow.py:47–49 moves the pane to `bar.y - pane.h`; the default pack is
	// already authored that way (570 + 140 = 710), which is why the script's move is a no-op there.
	const windows = await packWindows("GUIW10");
	const bar = windows.get(3).win;
	const pane = windows.get(12).win;
	assert.equal(pane.y + pane.height, bar.y);
});
