// SPDX-License-Identifier: GPL-2.0-or-later
// Installed-data half of docs/engine/mechanics/interface/window-drawing.md: the
// CHU packs and the stock window layouts the page names. Everything here is the
// retail BG2:EE install read through the engine's own KEY/BIF/CHU importers; the
// synthetic laws live in window-drawing.test.js.

import assert from "node:assert/strict";
import test from "node:test";
import { parseChu } from "../../../packages/engine/src/plugins/CHUImporter/CHUImporter.js";
import { indexedBG2EE } from "../indexed-bg2ee.js";

const skip = process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false;
const CHU_TYPE = 0x3ea; // SClassID.IE_CHU_CLASS_ID
const wanted = new Set(["WORLD", "GUIW", "GUIW10", "GUIW13", "GUIW19", "GUIW20"]);

/** The panel stride the port derives: exactly 36 bytes per window means a name prefix. */
function panelStride(bytes) {
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const count = dv.getUint32(8, true);
	const controlsOffset = dv.getUint32(12, true);
	const windowsOffset = dv.getUint32(16, true);
	return {
		count,
		controlsOffset,
		windowsOffset,
		stride: controlsOffset - windowsOffset === count * 36 ? 36 : 28,
	};
}

/** Read the CHU packs this page cites, plus the whole-pack stride census. */
async function readPacks() {
	const packs = new Map();
	let total = 0;
	const byStride = new Map();
	for await (const { name, bytes } of indexedBG2EE((e) => e.type === CHU_TYPE)) {
		total++;
		const { stride } = panelStride(bytes);
		byStride.set(stride, (byStride.get(stride) ?? 0) + 1);
		if (wanted.has(name.toUpperCase())) packs.set(name.toUpperCase(), { bytes, stride });
	}
	return { packs, total, byStride };
}

test("stock BG2:EE carries exactly one 36-byte CHU panel pack: WORLD, derived from its own header", {
	skip,
}, async () => {
	const { packs, total, byStride } = await readPacks();
	assert.equal(total, 35, "CHU resources in the retail KEY");
	assert.deepEqual([...byStride.entries()].sort(), [
		[28, 34],
		[36, 1],
	]);
	const world = packs.get("WORLD");
	assert.ok(world, "WORLD.CHU is installed");
	assert.equal(world.stride, 36);
	const header = panelStride(world.bytes);
	// The gap itself: 7 windows at 36 bytes from offset 20 to the control table at 272.
	assert.deepEqual([header.windowsOffset, header.controlsOffset, header.count], [20, 272, 7]);
	const chu = parseChu(world.bytes, "WORLD");
	assert.deepEqual(
		chu.windows.map((w) => w.windowName),
		["Left", "Right", "Top", "Mage", "Priest", "Fighter", "Default"],
		"each 36-byte record starts with its 8-byte name (NearInfinity Window.read)",
	);
	assert.deepEqual(
		chu.windows.map((w) => [w.backgroundMos, w.firstControlIndex, w.controlCount]),
		[
			["GUILEFT", 0, 7],
			["GUIRIGHT", 7, 6],
			["GUITOP", 13, 0],
			["GUIBOTT", 13, 12],
			["GUIBOTT", 25, 12],
			["GUIBOTT", 37, 12],
			["GUIBOTT", 49, 5],
		],
	);
	assert.equal(chu.controls.length, 54, "the control table is read by firstControlIndex + count");
});

test("the EE portrait pane is GUIW10's window 1; the classic GUIW keeps GUIRSPOR and has no Highlight/scale buttons", {
	skip,
}, async () => {
	const { packs } = await readPacks();
	const window1 = (name) => {
		const chu = parseChu(packs.get(name).bytes, name);
		const win = chu.windows.find((w) => w.windowId === 1);
		return chu.controls.slice(win.firstControlIndex, win.firstControlIndex + win.controlCount);
	};

	const ee = window1("GUIW10");
	assert.equal(ee.length, 11);
	// Six 64×90 GUIRSP10 slots at x = 11, y = 14 + 92·n.
	assert.deepEqual(
		ee.slice(0, 6).map((c) => [c.controlId, c.x, c.y, c.width, c.height, c.image, c.cycle]),
		[0, 1, 2, 3, 4, 5].map((n) => [n, 11, 14 + 92 * n, 64, 90, "GUIRSP10", 0]),
	);
	// The four EE-only buttons and the pane-hide strip, in the page's order.
	const byId = new Map(ee.map((c) => [c.controlId, c]));
	assert.deepEqual(
		[6, 7, 9, 10].map((id) => [id, byId.get(id).image, byId.get(id).cycle]),
		[
			[6, "GUILS10", 10], // AI control
			[7, "GUILS10", 13], // Select All
			[9, "GUILS10", 11], // Highlight
			[10, "GUILS10", 14], // pane scale
		],
	);
	assert.deepEqual(
		[byId.get(8).image, byId.get(8).y],
		["GUIPNL10", 0],
		"the pane-hide strip hugs the top edge",
	);
	assert.deepEqual(
		[9, 10].map((id) => byId.get(id).y).sort((a, b) => a - b),
		[570, 619],
		"the two EE-only buttons sit at y = 570…719",
	);

	// The classic base pack is a different pane: GUIRSPOR 61×91 / 71×91 at y = 10 + 92·n,
	// and only controls 0–8 exist (both cycle-13 GUILS10 buttons plus GUIPNLC).
	const classic = window1("GUIW");
	assert.equal(classic.length, 9);
	assert.deepEqual(
		classic.slice(0, 6).map((c) => [c.image, c.y, c.width, c.height]),
		[
			["GUIRSPOR", 10, 61, 91],
			["GUIRSPOR", 102, 61, 91],
			["GUIRSPOR", 194, 71, 91],
			["GUIRSPOR", 286, 71, 91],
			["GUIRSPOR", 378, 71, 91],
			["GUIRSPOR", 470, 71, 91],
		],
	);
	const classicById = new Map(classic.map((c) => [c.controlId, c]));
	assert.deepEqual(
		[6, 7, 8].map((id) => [classicById.get(id).image, classicById.get(id).cycle]),
		[
			["GUILS10", 13],
			["GUILS10", 13],
			["GUIPNLC", 1],
		],
	);
	assert.equal(classicById.has(9) || classicById.has(10), false, "no Highlight/pane-scale control");
});

test("the EE ladder variants keep the 80-wide pane: GUIW13/19 move the slots to x = 10, GUIW20 doubles them", {
	skip,
}, async () => {
	const { packs } = await readPacks();
	const firstSlots = (name, n = 2) => {
		const chu = parseChu(packs.get(name).bytes, name);
		const win = chu.windows.find((w) => w.windowId === 1);
		return chu.controls
			.slice(win.firstControlIndex, win.firstControlIndex + n)
			.map((c) => [c.image, c.x, c.y, c.width, c.height]);
	};
	assert.deepEqual(firstSlots("GUIW13"), [
		["GUIRSP10", 10, 14, 64, 90],
		["GUIRSP10", 10, 106, 64, 90],
	]);
	assert.deepEqual(firstSlots("GUIW19"), [
		["GUIRSP10", 10, 14, 64, 90],
		["GUIRSP10", 10, 106, 64, 90],
	]);
	// GUIW20 is the 2× sheet: 122×182 slots, the same 181 px step.
	assert.deepEqual(firstSlots("GUIW20"), [
		["GUIRSP20", 24, 20, 122, 182],
		["GUIRSP20", 24, 201, 122, 182],
	]);
});
