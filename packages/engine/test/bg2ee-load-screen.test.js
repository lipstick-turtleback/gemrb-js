// SPDX-License-Identifier: GPL-2.0-or-later
// BG2EE-LOADBAR-1: GemRB's vendored `unhardcoded/bg2ee/guils.chu` is the classic 640×480 BG2
// window and draws its bar from BAM `COADBAR` with 200 knob steps. BG2:EE does not ship that
// name — its key has `COADBAR_`, a single 70 × 61 frame — so the port's loading screen showed its
// backdrop with no bar at all and logged a missing animation factory on every window load. This
// pins the authored replacement: the game's own `GPROGBAR` backdrop and `GTRBPBAR` filling bar,
// the classic labels and the empty picture slot, with the ids the GUI script names.

import assert from "node:assert/strict";
import test from "node:test";
import { UNHARDCODED_BG2EE as VENDORED } from "../src/data/unhardcoded/bg2ee.js";
import { UNHARDCODED_BG2EE } from "../src/data/unhardcoded/index.js";
import { CHU_CONTROL, parseChu } from "../src/plugins/CHUImporter/CHUImporter.js";

const bytes = new Uint8Array(Buffer.from(UNHARDCODED_BG2EE["guils.chu"].b64, "base64"));
const chu = parseChu(bytes, "GUILS");
const [window] = chu.windows;
const control = (id) => chu.controls.find((c) => c.controlId === id);

test("BG2:EE's load screen replaces the vendored window and nothing unexpected", () => {
	assert.notEqual(
		UNHARDCODED_BG2EE["guils.chu"],
		VENDORED["guils.chu"],
		"the vendored COADBAR window is replaced",
	);
	// Every other deviation from upstream's set is one of the port's own corrections
	// (CREATUREART-1, DOLLART-1, HITPUFF-1, STEPCOUNT-1, BGEE-EQUIP-1, SEQUENCER-1, DMGTEXT-1).
	const changed = Object.keys(VENDORED).filter(
		(name) => UNHARDCODED_BG2EE[name] !== VENDORED[name],
	);
	assert.deepEqual(changed.sort(), [
		"avatars.2da",
		"effects.ids",
		"gemact.ids",
		"guils.chu",
		"pdolls.2da",
		"shtable.2da",
		"strings.2da",
		"walksnd.2da",
	]);
});

test("it keeps the classic 640×480 window and BG2:EE's own GPROGBAR backdrop", () => {
	assert.equal(chu.windows.length, 1);
	assert.equal(window.windowId, 0);
	assert.equal(window.width, 640);
	assert.equal(window.height, 480);
	assert.equal(window.backgroundMos, "GPROGBAR", "BG2:EE's own skull screen, 640×480");
	assert.equal(window.controlCount, chu.controls.length);
});

test("its bar is the linear GTRBPBAR in the backdrop's black band, with no cap", () => {
	const bar = control(0);
	assert.equal(bar.type, CHU_CONTROL.PROGRESSBAR);
	assert.equal(bar.mosFile2, "GTRBPBAR");
	assert.equal(bar.bamFile, "", "BG2:EE ships neither COADBAR nor GTRBPCAP");
	assert.equal(bar.knobStepsCount, 0, "linear, not the classic 200-knob animation");
	assert.equal(bar.width, 341);
	assert.equal(bar.height, 22);
	// GPROGBAR's black band runs from row 369 to 459 (measured from the MOS); the bar sits at
	// the bottom of it, centred: (640 − 341) / 2 = 149.5 → 150.
	assert.equal(bar.x, 150);
	assert.equal(bar.y, 430);
});

test("the labels and the picture slot keep the ids LoadScreen.py names", () => {
	// LoadScreen.js's default loadScreenControls, which BG2:EE does not override.
	const title = control(1);
	assert.equal(title?.type, CHU_CONTROL.LABEL);
	assert.equal(title.textStrRef, 9888, "the classic loading caption");
	const hint = control(2);
	assert.equal(hint?.type, CHU_CONTROL.LABEL);
	assert.equal(hint.font, "STONEBIG");
	const picture = control(3);
	assert.equal(picture?.type, CHU_CONTROL.BUTTON);
	assert.equal(picture.image, "GUICTRL");
	assert.equal(picture.frameUnpressed, 0, "frame 0 of a GUICTRL slot is the empty-slot marker");
});

test("every resource the window names is one BG2:EE ships", () => {
	const named = new Set([window.backgroundMos]);
	for (const c of chu.controls) {
		for (const ref of [c.mosFile, c.mosFile2, c.bamFile, c.image, c.font]) {
			if (ref) named.add(ref);
		}
	}
	named.delete("");
	// From BG2:EE's chitin.key: GPROGBAR (MOS), GTRBPBAR (MOS), STONEBIG and GUICTRL (BAMs).
	assert.deepEqual([...named].sort(), ["GPROGBAR", "GTRBPBAR", "GUICTRL", "STONEBIG"]);
});
