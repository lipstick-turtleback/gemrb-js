// SPDX-License-Identifier: GPL-2.0-or-later
// r2145 — round-52 pins. Two shapes: a *reference* that the port had modelled as a local, and a
// fallback colour that was the opposite end of the palette. Plus the silent table read that made
// a missing `modal.2da` invisible.
//
//   QSLOT50-3  `ActionButtonRow& myrow = DefaultButtons;` (`Actor.cpp:10061`) is a reference, so
//              `myrow = OtherGUIButtons[i].buttons` assigns *through* it into the static. The port
//              built a local `source` and handed its own array to SetActionButtonRow, so the
//              static never took the row and a later class with no matching row inherited nothing.
//   MW50-5     `GetColor` answers `ColorRed` for a missing colour (`GameData.cpp:564–571`) —
//              upstream's own "unknown is red", the report-the-failure colour.
//   QSLOT50-5  `gamedata->LoadTable("modal")` (`Actor.cpp:1639`) is not silent (`GameData.h:142`
//              defaults `silent` false), so a missing table must log (rule 12).

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { ColorRed } from "@gemrb-js/formats/core/RGBAColor.js";
import { DisplayMessage } from "../src/core/DisplayMessage.js";
import { DefaultButtons } from "../src/core/Scriptable/Actor.js";
import { GUIBT_COUNT } from "../src/core/Scriptable/PCStatStruct.js";
import { Actor, GameData } from "../src/index.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

/** Run `fn` with the module-level static restored afterwards, whatever it does. */
function withStaticDefaultButtons(fn) {
	const saved = DefaultButtons.slice();
	try {
		return fn();
	} finally {
		for (let i = 0; i < GUIBT_COUNT; i++) DefaultButtons[i] = saved[i];
	}
}

const row = (v) => new Array(GUIBT_COUNT).fill(v);

test("QSLOT50-3: a class row is assigned into the static DefaultButtons (Actor.cpp:10061–10072)", () =>
	withStaticDefaultButtons(() => {
		const a = new Actor({});
		a.createStats();
		assert.notDeepEqual(DefaultButtons.slice(0, 3), [11, 11, 11], "precondition: not the test row");
		a.services.classcount = 10;
		a.services.getActionButtonTables = () => ({ guiBTDefaults: { 2: row(11) } });

		a.initButtons(2, true);
		assert.deepEqual(
			Array.from(a.PCStats.QSlots.slice(0, GUIBT_COUNT)),
			row(11),
			"the actor's row",
		);
		// `myrow = GUIBTDefaults[cls]` writes *through* the reference: the static now holds it too.
		assert.deepEqual(Array.from(DefaultButtons), row(11), "the static took the class row");
	}));

test("QSLOT50-3: SetActionButtonRow copies, so later static writes do not move an actor (Actor.cpp:9155–9160)", () =>
	withStaticDefaultButtons(() => {
		const a = new Actor({});
		a.createStats();
		a.services.classcount = 10;
		a.services.getActionButtonTables = () => ({ guiBTDefaults: { 2: row(11) } });
		a.initButtons(2, true);
		DefaultButtons[0] = 99; // someone else's later class write
		assert.equal(a.PCStats.QSlots[0], 11, "the actor owns its copy of the row");
	}));

test("QSLOT50-3: a class with no matching OtherGUIButtons row keeps the static as it stands (Actor.cpp:10062–10071)", () =>
	withStaticDefaultButtons(() => {
		// The oracle's fall-through: `myrow` still refers to DefaultButtons, which the *previous*
		// classed InitButtons left holding that class's row. Nothing resets it, so the late
		// non-player class inherits the last row written — that is upstream's behaviour, not a bug.
		const services = {
			classcount: 10,
			getActionButtonTables: () => ({
				guiBTDefaults: { 2: row(22) },
				otherGUIButtons: [{ clss: 200, buttons: row(33) }],
			}),
		};
		const a = new Actor(services);
		a.createStats();
		a.initButtons(2, true);
		assert.deepEqual(Array.from(DefaultButtons), row(22));

		const b = new Actor(services);
		b.createStats();
		b.initButtons(200, true);
		assert.deepEqual(Array.from(b.PCStats.QSlots.slice(0, GUIBT_COUNT)), row(33), "matched row");
		assert.deepEqual(Array.from(DefaultButtons), row(33), "and the static took it");

		const c = new Actor(services);
		c.createStats();
		c.initButtons(999, true); // >= classcount, no OtherGUIButtons entry
		assert.deepEqual(
			Array.from(c.PCStats.QSlots.slice(0, GUIBT_COUNT)),
			row(33),
			"falls through to whatever the static holds, exactly as the reference does",
		);
	}));

test("MW50-5: no colour seam reads red, once, not black (GameData.cpp:564–571)", () => {
	const dm = new DisplayMessage({});
	const { lines, result } = captureLogs(() => [dm.getColor(9), dm.getColor(9)]);
	assert.equal(result[0].r, ColorRed.r, "red, the failure colour");
	assert.equal(result[0].g, 0);
	assert.equal(result[0].b, 0);
	assert.equal(result[0].a, 0xff);
	assert.deepEqual(result[1], result[0]);
	const said = lines.filter((l) => l.includes("no color seam"));
	assert.equal(said.length, 1, "logged once per instance, not per lookup");
});

test("MW50-5: a seam that answers nothing also reads red (GameData.cpp:564–571)", () => {
	const dm = new DisplayMessage({ getColor: () => null });
	const { lines, result } = captureLogs(() => [dm.getColor(9), dm.getColor(9)]);
	assert.equal(result[0].r, ColorRed.r);
	assert.equal(
		lines.filter((l) => l.includes("no color seam")).length,
		0,
		"the seam exists, so there is nothing to warn about",
	);
});

test("MW50-5: a known row still passes through untouched", () => {
	const dm = new DisplayMessage({
		getColor: (name) => (name === "WHITE" ? { r: 255, g: 255, b: 255, a: 255 } : undefined),
		loadTable: (name) =>
			name === "colors" ? { getRowName: (i) => (i === 9 ? "WHITE" : "") } : null,
	});
	assert.equal(dm.getColor(9).r, 255);
	assert.equal(dm.getColor(9).g, 255);
});

test("QSLOT50-5: modal.2da is read through the non-silent GameData path (Actor.cpp:1639, GameData.h:142)", async () => {
	const { readModalStates } = await import("../src/core/Scriptable/Actor.js");
	// The read goes through GameData::LoadTable (`GameData.cpp:108–129`), whose `silent` defaults
	// to false (`GameData.h:142`) — that default is what makes a missing table log. The port used
	// to pass `true` here, so the boot said nothing at all (rule 12).
	const seen = [];
	const gd = new GameData({
		loadTable(name, silent) {
			seen.push([name, silent]);
			return null;
		},
	});
	const states = readModalStates(gd);
	assert.deepEqual(seen, [["modal", false]], "read once, not silenced");
	assert.equal(states.length, 6, "Modal::count default entries");
	assert.equal(states[0].spell, "");
	assert.equal(states[0].entering_str, 0xffffffff);
});
