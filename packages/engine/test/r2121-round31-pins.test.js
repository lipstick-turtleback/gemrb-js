// SPDX-License-Identifier: GPL-2.0-or-later
// r2121 — round-31 pins (REST30-1): `ieStrRef::INVALID` is the *unsigned* value, in every guard.
//
// A strref reaches the port from four places that disagree about JS's sign: a 2DA cell
// (`queryFieldAsStrRef`, unsigned), a hardcoded constant, a caller that writes `-1`, and a test stub.
// C++ has no such disagreement — `ieStrRef` is unsigned (`ie_types.h:35–100`) — so the guards must
// normalise instead of comparing, exactly as `DisplayMessage.cpp:201–205` does. BG2:EE's `strings.2da`
// rows 193/194 are `-1`: the table stored 4294967295, the old `-1` guard never fired, `getString`
// answered "" and every rest appended a blank line to the message window (REST30-1).
import assert from "node:assert/strict";
import test from "node:test";
import { ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { DisplayMessage, isInvalidStrRef, STRREF_INVALID } from "../src/core/DisplayMessage.js";
import { HCStrings } from "../src/includes/strrefs.js";

/** A `strings.2da`-shaped table whose cells answer `cell(row)`, as the real importer would. */
function stringTable(cell) {
	return {
		queryFieldAsStrRef: (row) => cell(row),
		queryField: () => "0",
		queryDefault: () => "0",
	};
}

/** A DisplayMessage over `table`, recording every line that reaches `displayString`. */
function mkDisplay(table, lines) {
	const dm = new DisplayMessage({
		loadTable: (name) => (name === "strings" ? table : null),
		getString: (ref) => `str${ref >>> 0}`,
	});
	dm.getColor = () => ColorBlack;
	dm.displayString = (text) => lines.push(text);
	return dm;
}

test("REST30-1: the invalid strref is one unsigned law, and both JS signs read as invalid", () => {
	assert.equal(STRREF_INVALID, 0xffffffff, "ieDword(-1)");
	assert.equal(isInvalidStrRef(-1), true, "a caller that writes -1");
	assert.equal(isInvalidStrRef(0xffffffff), true, "a 2DA cell read as unsigned");
	assert.equal(isInvalidStrRef(4294967295), true);
	assert.equal(isInvalidStrRef("" >>> 0), false);
	assert.equal(isInvalidStrRef(0), false);
	assert.equal(isInvalidStrRef(HCStrings.HealingRest), false);
});

test("REST30-1: a strings.2da cell of -1 suppresses the healing line (no blank line on rest)", () => {
	// BG2:EE ships rows 193/194 as -1; the importer hands back the signed value here, which is the
	// shape that used to slip past the guard. `Game.cpp:1937` resolves first and passes the ref on:
	// `DisplayString(GetStringReference(idx), GUIColors::WHITE, NONE)`.
	const lines = [];
	const dm = mkDisplay(
		stringTable(() => -1),
		lines,
	);
	const ref = dm.getStringReference(HCStrings.HealingRest);
	assert.equal(ref, -1, "the cell as read");
	assert.equal(dm.hasStringReference(HCStrings.HealingRest), false);
	dm.displayStringRef(ref, 1, 0);
	dm.displayStringNameRef(ref, 1, null, 0);
	assert.deepEqual(lines, [], "DisplayMessage.cpp:203's guard fired for both overloads");

	// ... and the unsigned spelling of the same cell behaves identically.
	const unsigned = [];
	const dm2 = mkDisplay(
		stringTable(() => 0xffffffff),
		unsigned,
	);
	dm2.displayStringRef(dm2.getStringReference(HCStrings.HealingRest), 1, 0);
	assert.deepEqual(unsigned, []);
});

test("REST30-1: a profile that ships the string still prints it", () => {
	// Preservation (classic BG1/PST carry HEALING_REST): a real ref is not invalid in either sign.
	const lines = [];
	const dm = mkDisplay(
		stringTable((row) => (row === HCStrings.HealingRest ? 42000 : -1)),
		lines,
	);
	assert.equal(dm.hasStringReference(HCStrings.HealingRest), true);
	dm.displayStringRef(dm.getStringReference(HCStrings.HealingRest), 1, 0);
	assert.deepEqual(lines, ["str42000"]);
});
