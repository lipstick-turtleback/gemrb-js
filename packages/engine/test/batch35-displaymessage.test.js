// Batch 35 DisplayMessage stage 1 (round 411): GUIColors, the markup format
// strings, color lookup, speaker colors, and the display dispatch (GUI sink
// injected). The StrRefs HCStrings table is stage 2.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import {
	Color,
	DisplayMessage,
	format,
	formatName,
	formatSimple,
	GUIColors,
	HCStrings,
	ScriptableType,
} from "../src/index.js";

test("GUIColors enum (DisplayMessage.h:18–58)", () => {
	assert.equal(GUIColors.TOOLTIP, 0);
	assert.equal(GUIColors.WHITE, 9);
	assert.equal(GUIColors.LIGHTGREY, 11);
	assert.equal(GUIColors.EMPTYCONTAINER, 26);
	// TA_LB_SPOKEN follows EMPTYCONTAINER (DisplayMessage.h:57–58); the index is the colors.2da row.
	assert.equal(GUIColors.TA_LB_SPOKEN, 27);
	assert.equal(GUIColors.count, 28);
});

test("markup format strings (DisplayMessage.cpp:13–18)", () => {
	const red = new Color(0xff, 0, 0, 0xff);
	assert.equal(formatSimple("hi"), "[p]hi[/p]");
	assert.equal(format(red, "hi"), "[p][color=FF0000FF]hi[/color][/p]");
	assert.equal(
		formatName(red, "Bob", red, "hi"),
		"[color=FF0000FF]Bob - [/color][p][color=FF0000FF]hi[/color][/p]",
	);
});

test("getAllColors / getColorName / getColor (DisplayMessage.cpp:228–251)", () => {
	const colorTable = { getRowName: (i) => (i === GUIColors.WHITE ? "WHITE" : `C${i}`) };
	const dm = new DisplayMessage({
		loadTable: (name) => (name === "colors" ? colorTable : null),
		getColor: (name) => (name === "WHITE" ? new Color(255, 255, 255, 255) : null),
	});
	assert.equal(dm.getColorName(GUIColors.WHITE), "WHITE");
	assert.equal(dm.getColorName(999), "");
	assert.equal(dm.getColor(GUIColors.WHITE).r, 255);
});

test("resolveStringRef forwards RESOLVE_TAGS and returns the resolved string (DisplayMessage.cpp:37–40)", () => {
	const calls = [];
	const services = {
		getString(...args) {
			calls.push([this, ...args]);
			return "<resolved>";
		},
	};
	const dm = new DisplayMessage(services);
	assert.equal(dm.resolveStringRef(1234), "<resolved>");
	assert.equal(calls.length, 1);
	assert.equal(calls[0][0], services);
	assert.deepEqual(calls[0].slice(1), [1234, STRING_FLAGS.RESOLVE_TAGS]);
});

test("getSpeakerColor actor major color + dark clamp (DisplayMessage.cpp:143–184)", () => {
	const dm = new DisplayMessage({
		getPalette16: () => Array.from({ length: 16 }, () => new Color(10, 10, 10, 255)),
	});
	const actor = { Type: ScriptableType.ST_ACTOR, getDefaultName: () => "Bob", getBase: () => 5 };
	const { name, color } = dm.getSpeakerColor(actor);
	assert.equal(name, "Bob");
	assert.equal(color.r, 120, "a dark one is made light enough (NAMEDARK-1)");
	assert.equal(dm.getSpeakerColor(null).name, "");
});

test("getSpeakerColor trigger is gray (DisplayMessage.cpp:170–176)", () => {
	const dm = new DisplayMessage({ getString: () => "Door" });
	const trigger = { Type: ScriptableType.ST_TRIGGER, DialogName: 42 };
	const { name, color } = dm.getSpeakerColor(trigger);
	assert.equal(name, "Door");
	assert.equal(color.r, 0xc0);
});

test("displayMarkupString / displayString dispatch to sink (DisplayMessage.cpp:133–221)", () => {
	const appended = [];
	const dm = new DisplayMessage({ displayMarkup: (t) => appended.push(t) });
	dm.displayStringSimple("hello");
	assert.deepEqual(appended, ["[p]hello[/p]"]);
	const overhead = { setText: (t) => (overhead.text = t) };
	const dm2 = new DisplayMessage({});
	dm2.displayString("overhead", new Color(0, 0, 0, 255), { overHead: overhead });
	assert.equal(overhead.text, "overhead");
});

// ── stage 2: StrRefs + DisplayConstantString family ─────────────────────────

const stringsTable = {
	queryFieldAsStrRef: (i) => 1000 + i,
	queryField: (_i, c) => (c === 1 ? "*" : ""),
	queryDefault: () => "*",
};
const colorsTable = { getRowName: (i) => `C${i}` };
const mkDm = (extra = {}) =>
	new DisplayMessage({
		loadTable: (name) =>
			name === "strings" ? stringsTable : name === "colors" ? colorsTable : null,
		getString: (ref) => `str${ref}`,
		getColor: () => new Color(255, 255, 255, 255),
		displayMarkup: (t) => appended.push(t),
		displayMessage: (t) => appended.push(t),
		...extra,
	});
let appended = [];

test("StrRefs loads the strings table (DisplayMessage.cpp:30–66,112–127)", () => {
	const dm = mkDm();
	assert.equal(dm.getStringReference(0), 1000);
	assert.equal(dm.getStringReference(5), 1005);
	assert.equal(dm.hasStringReference(0), true);
	assert.equal(dm.hasStringReference(HCStrings.count + 1), false);
});

test("DisplayConstantString resolves + dispatches (DisplayMessage.cpp:186–192)", () => {
	appended = [];
	const dm = mkDm();
	dm.displayConstantString(0, GUIColors.WHITE, null);
	assert.ok(appended.some((t) => t.includes("str1000")));
});

test("DisplayConstantStringValue formats value (DisplayMessage.cpp:269–275)", () => {
	appended = [];
	const dm = mkDm();
	dm.displayConstantStringValue(0, GUIColors.WHITE, 42);
	assert.ok(appended[0].includes("str1000: 42"));
});

test("DisplayConstantStringName with speaker (DisplayMessage.cpp:292–299)", () => {
	appended = [];
	const dm = mkDm({
		getPalette16: () => Array.from({ length: 16 }, () => new Color(100, 100, 100, 255)),
	});
	const actor = { Type: ScriptableType.ST_ACTOR, getDefaultName: () => "Bob", getBase: () => 5 };
	dm.displayConstantStringName(0, GUIColors.WHITE, actor);
	assert.ok(appended[0].includes("Bob"));
	assert.ok(appended[0].includes("str1000"));
});

test("StrRefs PST personalized flags=-1 (DisplayMessage.cpp:78–84)", () => {
	const pstTable = {
		queryFieldAsStrRef: (i) => 2000 + i,
		queryField: (i, c) => (c === 1 ? (i === 0 ? "5:6" : "0") : ""),
		queryDefault: () => "*",
	};
	const dm = new DisplayMessage({
		loadTable: (name) => (name === "strings" ? pstTable : null),
	});
	// idx 0 has flags=-1, extraRefs [5,6]; specific 8 (Annah) → first ref.
	const annah = { Type: ScriptableType.ST_ACTOR, getStat: () => 8 };
	assert.equal(dm.getStringReference(0, annah), 5);
	const other = { Type: ScriptableType.ST_ACTOR, getStat: () => 3 };
	assert.equal(dm.getStringReference(0, other), 6);
	const tno = { Type: ScriptableType.ST_ACTOR, getStat: () => 2 };
	assert.equal(dm.getStringReference(0, tno), 2000, "TNO uses base table");
});

// ── stage 3: DisplayMsgAtLocation / Centered / RollStringName ───────────────

test("DisplayMsgAtLocation feedback gate + overhead (DisplayMessage.cpp:368–383)", () => {
	appended = [];
	let overheadText = null;
	const owner = { overHead: { setText: (t) => (overheadText = t) } };
	const dm = mkDm({ hasFeedback: () => true, hasFeature: () => true });
	dm.displayMsgAtLocation(0, 1, owner, null);
	assert.equal(overheadText, "str1000", "ONSCREEN_TEXT → overhead");
	// feedback off → nothing
	const dm2 = mkDm({ hasFeedback: () => false });
	appended = [];
	dm2.displayMsgAtLocation(0, 1, owner, null);
	assert.equal(appended.length, 0);
});

test("DisplayMsgCentered dispatch (DisplayMessage.cpp:385–395)", () => {
	let centered = null;
	const dm = mkDm({
		hasFeedback: () => true,
		hasFeature: () => true,
		setDisplayText: (s, t) => (centered = [s, t]),
	});
	dm.displayMsgCentered(0, 1);
	assert.deepEqual(centered, [0, 120]);
	appended = [];
	const dm2 = mkDm({ hasFeedback: () => true, hasFeature: () => false });
	dm2.displayMsgCentered(0, 1);
	assert.ok(
		appended.some((t) => t.includes("str1000")),
		"no ONSCREEN_TEXT → console",
	);
});

test("DisplayRollStringName gated by EnableRollFeedback (DisplayMessage.h:129–138)", () => {
	appended = [];
	const dm = mkDm({
		getDictionary: (k) => (k === "EnableRollFeedback" ? 1 : 0),
		getString: (ref, flags) => (flags === 16 ? "rolled {}" : `str${ref}`),
		getPalette16: () => Array.from({ length: 16 }, () => new Color(100, 100, 100, 255)),
	});
	const actor = { Type: ScriptableType.ST_ACTOR, getDefaultName: () => "Bob", getBase: () => 5 };
	dm.displayRollStringName(99, GUIColors.WHITE, actor, 17);
	assert.ok(appended[0].includes("rolled 17"));
	// disabled → nothing
	appended = [];
	const dm2 = mkDm({ getDictionary: () => 0 });
	dm2.displayRollStringName(99, GUIColors.WHITE, actor, 17);
	assert.equal(appended.length, 0);
});
