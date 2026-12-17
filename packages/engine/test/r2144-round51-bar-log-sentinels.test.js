// SPDX-License-Identifier: GPL-2.0-or-later
// r2144 — round-51 pins for the round-50 findings that were real defects
// (QSLOT50-1, QSLOT50-2, MW50-1, MW50-2, MW50-3; MW50-4 is a recorded deviation).
//
// The bar and the log share one shape: a value written in one spelling and read in another. The
// button's *drawing* state is not its press gate (`Button.cpp:321–322`), the quick-spell book type
// is a bitmask read from the low end (`ActionsWindow.py:1670–1671`), an `HCStrings` index is an
// `index_t` = `uint32_t` (`TableMgr.h:35`), and the "is this strref INVALID" test is the unsigned
// all-ones in every one of its five spellings.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { DisplayMessage, STRREF_INVALID } from "../src/core/DisplayMessage.js";
import { ButtonState } from "../src/core/GUI/Button.js";
import { getString } from "../src/core/Interface.js";
import { Timer } from "../src/core/Timer.js";
import { applyActionButtonState, unshiftBookType } from "../src/GUIScripts/ActionsWindow.js";
import { HCStrings } from "../src/includes/strrefs.js";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

const recordingButton = () => ({
	calls: [],
	state: null,
	disabled: null,
	setState(state) {
		this.calls.push(["state", state]);
		this.state = state;
	},
	setDisabled(flag) {
		this.calls.push(["disabled", flag]);
		this.disabled = flag;
	},
});

test("QSLOT50-1: a state write also writes the press gate (ActionsWindow.py:1308–1314)", () => {
	// The ordinary profile: the button is *drawn* disabled, but the press is not gated, because
	// Button::SetState already set the flag and the script overrides it straight after.
	const btn = recordingButton();
	applyActionButtonState({ gameType: "bg2ee" }, btn, ButtonState.DISABLED);
	assert.equal(btn.state, ButtonState.DISABLED, "the state is what draws it");
	assert.equal(btn.disabled, false, "and the flag is cleared, so the press lands");
	assert.deepEqual(btn.calls, [
		["state", ButtonState.DISABLED],
		["disabled", false],
	]);

	// An enabled slot keeps its state and stays pressable.
	const enabled = recordingButton();
	applyActionButtonState({ gameType: "bg2ee" }, enabled, ButtonState.UNPRESSED);
	assert.equal(enabled.state, ButtonState.UNPRESSED);
	assert.equal(enabled.disabled, false);

	// BG1: the disabled frames in guibtbut are the pressed, saturated ones, so the script swaps in
	// UNPRESSED and gates the press on the flag instead.
	const bg1 = recordingButton();
	applyActionButtonState({ gameType: "bg1" }, bg1, ButtonState.DISABLED);
	assert.equal(bg1.state, ButtonState.UNPRESSED, "BG1 never draws the disabled state");
	assert.equal(bg1.disabled, true, "it gates the press instead");

	// …and a non-disabled BG1 slot is written plainly.
	const bg1ok = recordingButton();
	applyActionButtonState({ gameType: "bg1" }, bg1ok, ButtonState.UNPRESSED);
	assert.equal(bg1ok.state, ButtonState.UNPRESSED);
	assert.equal(bg1ok.disabled, false);
});

test("QSLOT50-2: UnshiftBookType is the lowest set bit (ActionsWindow.py:1670–1671)", () => {
	// `bin(v)[::-1].index("1")` — the first set bit counting from the right.
	assert.equal(unshiftBookType(0xff), 0, "0xff is the priest book");
	assert.equal(unshiftBookType(0xfe), 1, "0xfe is the wizard book");
	assert.equal(unshiftBookType(0x06), 1, "priest|wizard reads the wizard bit");
	assert.equal(unshiftBookType(0x04), 2, "innate");
	assert.equal(unshiftBookType(0x01), 0);
	assert.equal(unshiftBookType(0), 0, "an empty mask answers 0 and terminates");
	// the law the old highest-bit version broke: 0xfe is a *wizard* book
	assert.notEqual(unshiftBookType(0xfe), 7, "not the highest bit");
});

const stringsTable = {
	queryFieldAsStrRef: (row) => 1000 + row,
	queryField: () => "0",
	queryDefault: () => "0",
	getRowName: () => "",
};
const mkDisplay = (extra = {}) =>
	new DisplayMessage({
		loadTable: (name) => (name === "strings" ? stringsTable : null),
		getString: (ref) => `str${ref}`,
		getColor: () => ({ r: 255, g: 255, b: 255, a: 255 }),
		...extra,
	});

test("MW50-2: an HCStrings index is uint32_t, so -1 is INVALID (TableMgr.h:35)", () => {
	const dm = mkDisplay();
	assert.equal(dm.getStringReference(0), 1000, "the table still answers in range");
	assert.equal(dm.getStringReference(5), 1005);
	assert.equal(
		dm.getStringReference(-1),
		STRREF_INVALID,
		"DisplayMessage.cpp:110 — out of range answers ieStrRef::INVALID, not undefined",
	);
	assert.equal(dm.hasStringReference(-1), false, "…so HasStringReference(-1) is false");
	assert.equal(dm.getStringReference(HCStrings.count + 1), STRREF_INVALID);
	assert.equal(dm.hasStringReference(HCStrings.count + 1), false);
	assert.equal(dm.hasStringReference(0), true);
	// the log line the defect printed: a negative index resolved to TLK strref 6
	assert.equal(dm.getStringReference("0"), 1000, "a numeric string still resolves (JS keying)");
});

test("MW50-3: GetString(-1) is INVALID in the unsigned spelling (Interface.cpp:1369)", () => {
	const calls = [];
	const seams = {
		getStringFrom: (ref) => {
			calls.push(["main", ref]);
			return `main:${ref}`;
		},
		strings2: {
			getString: (ref) => {
				calls.push(["alt", ref]);
				return `alt:${ref}`;
			},
		},
		dictionary: { get: () => 0 },
		hasFeature: () => false,
	};
	// a real ALTREF strref still goes to the alternate table
	// ALTREF is 0x0100000 (ie_types.js:29), not the sign bit
	assert.equal(getString(0x0010_1234, 0, seams), "alt:1053236");
	assert.deepEqual(calls.at(-1), ["alt", 1053236]);
	// INVALID in either spelling must not: `-1 & ALTREF` is truthy, which is how the port sent the
	// sentinel to dialogf.tlk where the oracle reads the main table
	calls.length = 0;
	assert.equal(getString(-1, 0, seams), "main:-1");
	assert.deepEqual(calls, [["main", -1]]);
	calls.length = 0;
	assert.equal(getString(STRREF_INVALID, 0, seams), "main:4294967295");
	assert.deepEqual(calls, [["main", 4294967295]]);
});

test("MW50-1: the history trim is armed as a repeat, not a one-shot (Interface.h:739)", () => {
	// The site: `setTimer(() => this.trimHistory(lines), 500)` — no third argument, so the default
	// `repeats = -1` applies and TrimHistory's early return during a dialogue cannot spend it.
	const source = readFileSync(join(SRC, "core/GUI/TextArea.js"), "utf8");
	assert.match(
		source,
		/this\.historyTimer = setTimer\(\(\) => this\.trimHistory\(lines\), 500\);/u,
	);
	assert.doesNotMatch(
		source,
		/trimHistory\(lines\), 500, 0\)/u,
		"the one-shot spelling is what round-50 MW50-1 measured as a dead timer",
	);
	// …and the mechanism it relies on: a -1 timer keeps running after a fire, a 0 timer does not.
	let now = 0;
	const getMilliseconds = () => now;
	const forever = new Timer(500, () => {}, -1, getMilliseconds);
	const once = new Timer(500, () => {}, 0, getMilliseconds);
	now = 600;
	forever.update(now);
	once.update(now);
	assert.equal(forever.isRunning(), true, "repeats = -1 survives its own fire");
	assert.equal(once.isRunning(), false, "repeats = 0 is spent");
});
