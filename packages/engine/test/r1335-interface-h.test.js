// r1335 pins: Interface.h inline-accessor census — the last names without an engine home
// (GetPartyINI/GetBeastsINI/GetQuestsINI h:461–472, SetGame/GetGame h:478–482,
// GetPalette16/32/256 h:400–402, GetResDataINI store h:473–476) are now canonical
// module accessors in Interface.js, wired by boot (Interface.cpp:572–606, 1127–1136).
// Census: all 26 inline accessors in Interface.h now have a named home (others live in
// Core.js TimeStruct, GameData.js ItemList, etc.). See decisions.md r1335.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	EventFlags,
	getBeastsIni,
	getEventFlag,
	getGame,
	getIniResdata,
	getPalette16,
	getPalette32,
	getPalette256,
	getPartyIni,
	getQuestsIni,
	resetEventFlag,
	setBeastsIni,
	setEventFlag,
	setEventFlagValue,
	setGame,
	setIniResdata,
	setPaletteRows,
	setPartyIni,
	setQuestsIni,
} from "../src/core/Interface.js";

// --- GetPalette16/32/256 (Interface.h:400–402) ----------------------------------------

test("palette accessors fall back to palette 0 on an out-of-range idx (Interface.h:400–402)", () => {
	try {
		const p0 = { colors: ["zero"] };
		const p1 = { colors: ["one"] };
		setPaletteRows(16, [p0, p1]);
		setPaletteRows(32, [p0, p1]);
		setPaletteRows(256, [p0, p1]);
		assert.equal(getPalette16(0), p0);
		assert.equal(getPalette16(1), p1);
		assert.equal(getPalette16(200), p0, "idx >= size -> palettes[0] (uint8_t idx)");
		assert.equal(getPalette32(99), p0);
		assert.equal(getPalette256(1), p1);
		// unloaded table -> null (port deviation: upstream indexes [0] of an empty vector)
		setPaletteRows(16, []);
		assert.equal(getPalette16(0), null);
	} finally {
		setPaletteRows(16, []);
		setPaletteRows(32, []);
		setPaletteRows(256, []);
	}
});

// --- SetGame/GetGame (Interface.h:478–482) ---------------------------------------------

test("setGame/getGame is the canonical core->GetGame() home (Interface.h:478–482)", () => {
	assert.equal(getGame(), null, "no game before boot");
	const fake = { kind: "game" };
	setGame(fake);
	assert.equal(getGame(), fake);
	setGame(null);
	assert.equal(getGame(), null);
});

// --- GetPartyINI/GetBeastsINI/GetQuestsINI (Interface.h:461–472) ------------------------

test("party/beasts/quests INI getters default to null (BG2 ships none; Interface.cpp:572–606)", () => {
	assert.equal(getPartyIni(), null);
	assert.equal(getBeastsIni(), null);
	assert.equal(getQuestsIni(), null);
	const ini = { getKeyAsString: () => "x" };
	setPartyIni(ini);
	setBeastsIni(ini);
	setQuestsIni(ini);
	assert.equal(getPartyIni(), ini);
	assert.equal(getBeastsIni(), ini);
	assert.equal(getQuestsIni(), ini);
	setPartyIni(null);
	setBeastsIni(null);
	setQuestsIni(null);
	assert.equal(getPartyIni(), null);
});

// --- GetResDataINI store (Interface.h:473–476, Interface.cpp:1127–1136) ------------------

test("setIniResdata/getIniResdata round trip (Interface::INIresdata)", () => {
	const ini = { getKeyAsInt: () => 3 };
	setIniResdata(ini);
	assert.equal(getIniResdata(), ini);
	setIniResdata(null);
	assert.equal(getIniResdata(), null);
});

// --- SetEventFlag/ResetEventFlag (Interface.h:714–720) — already canonical, pinned here --

test("event flag inline accessors set/reset bits (Interface.h:714–720)", () => {
	setEventFlagValue(0);
	setEventFlag(EventFlags.CONTROL | EventFlags.ACTION);
	assert.equal(getEventFlag(), EventFlags.CONTROL | EventFlags.ACTION);
	resetEventFlag(EventFlags.ACTION);
	assert.equal(getEventFlag(), EventFlags.CONTROL);
	setEventFlagValue(EventFlags.CONTROL); // h:366 default
	assert.equal(getEventFlag(), 1);
});
