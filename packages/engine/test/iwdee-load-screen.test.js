// SPDX-License-Identifier: GPL-2.0-or-later
// IWDEE-LOAD-1 + GTRBPCAP-1: IWD:EE ships no area-load-screen window (its key has GUILOAD.CHU,
// the save/load list, but no GUILS.CHU, and the EE engine paints the loading screen from
// LOADBAR/LOADCNTR/LOADHINT in `.menu` code). Upstream ships nothing for it either
// (unhardcoded/iwdee/ holds only gametime.2da), so the port authors the window. This pins what
// it is made of: only art IWD:EE actually ships, a cap-less bar of the game's own GTRBPBAR, the
// hint label and an empty picture slot, with the ids the profile's loadScreenControls name.

import assert from "node:assert/strict";
import test from "node:test";
import { iwdee } from "@gemrb-js/game-profiles/iwdee.js";
import { UNHARDCODED_IWDEE } from "../src/data/unhardcoded/iwdee.js";
import { CHU_CONTROL, parseChu } from "../src/plugins/CHUImporter/CHUImporter.js";

const bytes = new Uint8Array(Buffer.from(UNHARDCODED_IWDEE["guils.chu"].b64, "base64"));
const chu = parseChu(bytes, "GUILS");
const [window] = chu.windows;
const control = (id) => chu.controls.find((c) => c.controlId === id);

test("the IWD:EE load-screen window is one 1024×768 field with no background MOS", () => {
	assert.equal(chu.windows.length, 1);
	assert.equal(window.windowId, 0);
	assert.equal(window.width, 1024);
	assert.equal(window.height, 768);
	// IWD:EE's own GUISRSVB is the save/load LIST art — the wrong screen to sit behind a bar.
	assert.equal(window.backgroundMos, "", "no backdrop art is borrowed from another game");
	assert.equal(window.controlCount, chu.controls.length);
});

test("its bar draws IWD:EE's own GTRBPBAR and names no cap sprite IWD:EE lacks", () => {
	const bar = control(0);
	assert.equal(bar.type, CHU_CONTROL.PROGRESSBAR);
	assert.equal(bar.mosFile2, "GTRBPBAR", "the fill is IWD:EE's own bar art (341×22)");
	assert.equal(bar.bamFile, "", "GTRBPCAP is BG1:EE's; IWD:EE ships no end cap");
	assert.equal(bar.knobStepsCount, 0, "a linear bar, not BG2's animated knob bar");
	assert.equal(bar.x, 341, "centred under the 1024-wide field");
	assert.equal(bar.y, 600);
	assert.equal(bar.width, 341, "the control holds the fill sprite's own size");
	assert.equal(bar.height, 22);
});

test("its hint label and picture slot are the ids the profile's loadScreenControls name", () => {
	const { loadScreenControls } = iwdee;
	const hint = control(loadScreenControls.hint);
	assert.equal(hint?.type, CHU_CONTROL.LABEL);
	assert.equal(hint.font, "STONEBIG", "both IWD:EE and BG1:EE ship this BAM font");
	// An empty GUICTRL slot (CHUImporter.cpp:84–86): the picture role resolves and, with the
	// profile's staticLoadArt, the script never replaces it — IWD:EE ships no GTRSK load picture.
	const picture = control(loadScreenControls.picture);
	assert.equal(picture?.type, CHU_CONTROL.BUTTON);
	assert.equal(picture.image, "GUICTRL");
	assert.equal(picture.frameUnpressed, 0, "frame 0 of a GUICTRL slot is the empty-slot marker");
});

test("every resource the window names is one IWD:EE ships", () => {
	const named = new Set();
	for (const c of chu.controls) {
		for (const ref of [c.mosFile, c.mosFile2, c.bamFile, c.image, c.font]) {
			if (ref) named.add(ref);
		}
	}
	// From IWD:EE's chitin.key: GTRBPBAR (MOS), STONEBIG and GUICTRL (BAMs). Adding a name
	// here means adding art to a game that may not ship it.
	assert.deepEqual([...named].sort(), ["GTRBPBAR", "GUICTRL", "STONEBIG"]);
});
