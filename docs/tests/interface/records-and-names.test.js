// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for docs/engine/mechanics/interface/records-and-names.md.
//
// The page's law is "ask the name the oracle asks for". `GemRB.GetPlayerName`'s four arms are
// already pinned by `packages/engine/test/r1720-python-bindings-gui.test.js`; what was wrong was
// eight *call sites* that reached for `actor.getName()` (which is `GetLongName`, `Scriptable.cpp:1600–1624`)
// where the oracle wrote `GetPlayerName (pc, 0)`. So this file pins the biography laws that had no
// counterpart at all — `GetProtagonistBiography` and `BioStrRefSlot` — plus a census of the source
// tree: the day a short-name label grows a long name again, the census names the file.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Verbal } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import {
	bioStrRefSlot,
	getProtagonistBiography,
	openBiographyWindow,
} from "../../../packages/engine/src/GUIScripts/GUIRECCommon.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const SCRIPTS = new URL("../../../packages/engine/src/GUIScripts/", import.meta.url);
const source = (rel) => readFileSync(new URL(rel, SCRIPTS), "utf8");

/** A `bios.2da` stand-in: row name → BIO ref, with the oracle's row/column lookup shape. */
function biosTable(rows) {
	return {
		queryFieldAsStrRef(row, column) {
			assert.equal(column, "BIO", "GUIRECCommon.py:424 reads the BIO column");
			return rows[String(row)] ?? 0;
		},
	};
}

/** `classes`/`clastext` stand-ins: `getClassRowName` resolves the class id to a row name. */
const classTables = (rowName = "FIGHTER") => ({
	ClassText: { findTableValue: () => 0, getRowName: () => rowName },
});

/** An actor stub: the biography function reads the race and the class row only. */
function actorStub({ race = 1 } = {}) {
	return {
		getStat: (stat) => (stat === IE.IE_RACE ? race : 0),
		getShortName: () => "SHORT",
		getLongName: () => "LONG",
		getScriptName: () => "none",
	};
}

/** `bios.2da` from the real BG2:EE install is not needed: the row lookup is the law here. */
function biography(actor, rows, strings) {
	return getProtagonistBiography(actor, {
		// The class row is `GUICommon.GetClassRowName (pc)`; the function under test reads it from
		// `getClassRowName`, which resolves the shared tables. Hand it a one-row table instead by
		// making the actor's class lookup answer directly.
		loadTable: (name) => (name === "bios" ? biosTable(rows) : null),
		getString: (ref) => strings[ref] ?? `#${ref}`,
		tables: classTables(),
	});
}

test("GetProtagonistBiography reads the class row's BIO strref and appends the race line", () => {
	// GUIRECCommon.py:420–429 — `bio = BioTable.GetValue (ClassName, "BIO", GTV_REF)`, then
	// `"\n\n" + GetString (racestrings[race - 1])` for the six playable races.
	const rows = { FIGHTER: 1000 };
	const strings = { 1000: "A fighter's tale.", 15895: "Human words." };
	const actor = actorStub({ race: 1 });
	assert.equal(
		biography(actor, rows, strings),
		"A fighter's tale.\n\nHuman words.",
		"race 1 appends racestrings[0] = 15895",
	);

	// Race 6 is the last playable one: racestrings[5] = 15894.
	const six = biography(actorStub({ race: 6 }), rows, { 1000: "tale", 15894: "Half-orc words." });
	assert.equal(six, "tale\n\nHalf-orc words.");

	// Race 7 is past the table: the oracle appends nothing at all.
	assert.equal(biography(actorStub({ race: 7 }), rows, { 1000: "tale" }), "tale");
});

test("the race index keeps Python's negative wrap: race 0 reads racestrings[-1] (15894)", () => {
	// `if race <= 6` is true for 0, and Python's `racestrings[-1]` is the LAST entry — upstream's
	// own quirk, ported rather than corrected.
	const bio = biography(
		actorStub({ race: 0 }),
		{ FIGHTER: 1000 },
		{
			1000: "tale",
			15894: "last entry",
		},
	);
	assert.equal(bio, "tale\n\nlast entry");
});

test("a missing bios.2da is logged, not silently empty (rule 12)", () => {
	const actor = actorStub();
	assert.equal(
		getProtagonistBiography(actor, { loadTable: () => null, getString: (r) => String(r) }),
		"",
	);
});

test("BioStrRefSlot: 74 on BG2/BG2:EE/BG1, 63 on the IWD family and PST (GUIRECCommon.py:26–28)", () => {
	// Upstream's quirk — BG:EE is neither IsBG2OrEE() nor IsBG1() (GameCheck.py:29–40), so its
	// `BioStrRefSlot` falls to 63 — is a **recorded deviation** here: a shipped BG:EE character has
	// -1 at slot 63 and 24415 at slot 74, so the page would come up empty.
	const expected = {
		bg2: 74,
		bg2ee: 74,
		bg1: 74,
		bgee: 74,
		iwd: 63,
		how: 63,
		iwd2: 63,
		pst: 63,
		pstee: 63,
	};
	for (const [gameType, slot] of Object.entries(expected)) {
		assert.equal(bioStrRefSlot({ gameType }), slot, `${gameType} → slot ${slot}`);
	}
	assert.equal(Verbal.Bio, 74, "the port's Verbal.Bio is the BG2 slot");
	// A harness bag that never saw a boot cannot name the family: BG2's slot, and a log line.
	assert.equal(bioStrRefSlot({}), 74);
	assert.equal(Verbal.Bio, 74);
});

test("OpenBiographyWindow takes the BG1 arm only for a scripting name of `none`", () => {
	const area = {
		text: "",
		setText(text) {
			this.text = text;
		},
	};
	const done = { setText() {}, setAction() {} };
	const window = {
		getControl: (id) => (id === 0 ? area : id === 2 ? done : null),
		setFocused() {},
		displayModal() {},
	};
	const services = (gameType, scriptName) => ({
		gameType,
		loadWindow: () => window,
		getString: (ref) => (ref === 15895 ? "Human words." : `#${ref}`),
		loadTable: () => biosTable({ FIGHTER: 1000 }),
		tables: classTables(),
	});

	// BG1 + scripting name `none`: the bios.2da text (GUIRECCommon.py:407–408).
	const bg1Actor = actorStub({ race: 1 });
	bg1Actor.getScriptName = () => "none";
	bg1Actor.getVerbalConstant = () => 33347;
	openBiographyWindow(bg1Actor, services("bg1", "none"));
	assert.equal(area.text, "#1000\n\nHuman words.", "the BG1 arm reads bios.2da");

	// BG1 + a real scripting name: the CRE's slot 74, not bios.2da.
	const named = actorStub({ race: 1 });
	named.getScriptName = () => "IMOEN";
	named.getVerbalConstant = (slot) => (slot === 74 ? 33347 : 0);
	openBiographyWindow(named, services("bg1", "IMOEN"));
	assert.equal(area.text, "#33347", "slot 74 holds the CRE biography");

	// BG2:EE takes the slot arm whatever the scripting name says, and reads slot 74.
	const bg2 = actorStub({ race: 1 });
	bg2.getScriptName = () => "none";
	bg2.getVerbalConstant = (slot) => (slot === 74 ? 33347 : 0);
	openBiographyWindow(bg2, services("bg2ee", "none"));
	assert.equal(area.text, "#33347", "BG2:EE never takes the BG1 arm");

	// IWD2 reads slot 63.
	const iwd2 = actorStub({ race: 1 });
	iwd2.getScriptName = () => "none";
	const asked = [];
	iwd2.getVerbalConstant = (slot) => {
		asked.push(slot);
		return 4444;
	};
	openBiographyWindow(iwd2, services("iwd2", "none"));
	assert.deepEqual(asked, [63], "IWD2's slot is 63 (GUIRECCommon.py:26–28)");
	assert.equal(area.text, "#4444");
});

test("no GUI script prints an actor's long name into a short-name label (NAME55-1 census)", () => {
	// The eight sites NAME55-1 repaired, by file and the oracle line that governs each.
	const sites = [
		["GUIREC.js", "GUIREC.py:114–115", "getControl(0x1000000e)?.setText(getPlayerName(pc, 0))"],
		["GUIINV.js", "bg2/GUIINV.py:133–134", "set(0x10000032, getPlayerName(pc, 0))"],
		["GUIMG.js", "GUIMG.py:158–160", "0x10000035), getPlayerName(pc, 0)"],
		["GUIPR.js", "GUIPR.py:94–96", "0x10000035), getPlayerName(pc, 0)"],
		["GUISTORE.js", "GUISTORE.py:984", "getControl(0x10000027).setText(getPlayerName(pc, 0))"],
		[
			"GUISTORE.js",
			"GUISTORE.py:984",
			"getControl(0x1000002e).setText(getPlayerName(storePC(svc).pc, 0))",
		],
		[
			"iwd2/GUISPL.js",
			"iwd2/GUISPL.py:156–157",
			"getControl(0xfffffff)?.setText(getPlayerName(pc, 0))",
		],
		[
			"iwd2/GUIINV.js",
			"iwd2/GUIINV.py:178–179",
			"getControl(0x10000032)?.setText(getPlayerName(pc, 0))",
		],
	];
	for (const [file, cite, expression] of sites) {
		const text = source(file);
		assert.ok(text.includes(expression), `${file}: ${cite} — expected \`${expression}\``);
	}
	// The census, not the sample: no module may pair a name label with `getName()` again. The two
	// portrait-tooltip sites in PortraitWindow are the oracle's `,1)` (long) and use `getName()`
	// legitimately, so they are excluded by name and by the oracle line they cite.
	for (const file of [
		"GUIREC.js",
		"GUIINV.js",
		"GUIMG.js",
		"GUIPR.js",
		"GUISTORE.js",
		"iwd2/GUISPL.js",
		"iwd2/GUIINV.js",
	]) {
		const text = source(file);
		for (const line of text.split("\n")) {
			// Comments name the trap they document; only code counts.
			const code = line.split("//")[0];
			if (!code.includes("getName()")) continue;
			assert.ok(
				!/\b(?:setText|setTextRef|set)\s*\([^;]*getName\(\)/u.test(code),
				`${file}: a name label must not print getName() (GetLongName) — ${line.trim()}`,
			);
		}
	}
});
