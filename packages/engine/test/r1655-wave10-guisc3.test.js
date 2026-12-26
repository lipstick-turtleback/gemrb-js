// SPDX-License-Identifier: GPL-2.0-or-later
// W10-GUISC3-1 / -2 / -4 — three shared-script laws that read as "works" but do not:
//   -1: the pause dial's hour face — GemRB.GetGameTime is SECONDS
//       (GUIScript.cpp:4775–4782: GameTime / core->Time.defaultTicksPerSec), so the
//       clock face must not be fed the raw tick counter;
//   -2: every date token (GAMEDAY/S/HOUR/DAY/MINUTE/DURATION…) from the same seconds
//       (GUICommon.py:115–131);
//   -4: GUICommon.SelectAllOnPress = GemRB.GameSelectPC(0, 1) — the portrait pane's
//       Select All button, which the port wired to a seam nothing supplied.

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "@gemrb-js/engine";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { selectAllOnPress, setGamedaysAndHourToken } from "../src/GUIScripts/GUICommon.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("GemRB.GetGameTime is seconds, and the clock dial reads it as such", async () => {
	const eng = await bootEngine({
		filesystem: new MemoryFilesystem().addFile(
			"override/fonts.2da",
			"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
		),
		logger: quiet,
	});
	const ticksPerSec = eng.time?.defaultTicksPerSec ?? 15;
	eng.game.gameTime = 108000 + 4500 * 3; // 1 day + 3 hours of ticks
	assert.equal(
		eng.guiScript.getGameTime(),
		Math.trunc((108000 + 4500 * 3) / ticksPerSec),
		"the GUI binding divides the tick clock by defaultTicksPerSec",
	);
	// 8100 s → day 1, hour 3 (7200 s/day, 300 s/hour, GUICommon.py:118–120).
	assert.equal(eng.guiScript.getGameTime(), 8100);

	// The dial: Clock.py:46–49 — Hours = (GetGameTime() % 7200) // 300, frame (Hours+12)%24.
	const { updateClock } = await import("../src/GUIScripts/Clock.js");
	const dial = {
		frames: [],
		visible: true,
		isVisible() {
			return true;
		},
		setPicture(sprite) {
			this.picture = sprite;
		},
		setTooltip(text) {
			this.tooltip = text;
		},
	};
	const actions = eng.guiScript.getView?.("ACTWIN") ?? null;
	assert.equal(actions, null, "a bare boot has no ACTWIN");
	const svc = {
		isIWD2: false,
		isBG2OrEE: true,
		gs: eng.guiScript,
		GetGameTime: () => eng.guiScript.getGameTime(),
		SetToken: (name, value) => eng.getTokenDictionary().set(name, String(value)),
		getView: (name) =>
			name === "ACTWIN" ? { getControl: (id) => (id === 62 ? dial : null) } : null,
		getString: (ref) => eng.getString(ref),
	};
	assert.equal(updateClock(svc), true, "the dial refresh finds the action-bar clock");
	// Hour 3 → frame 15. With ticks it would have been a 15×-wrong frame.
	assert.equal(
		String(eng.getTokenDictionary().get("HOUR")),
		"3",
		"the hour token comes from seconds, not ticks",
	);
	// (The CDIAL sprite itself needs real data; with none setBAM sets a null picture,
	// which is why this pin asserts the hour the frame is computed from.)
});

test("the date tokens are seconds-based, so a 3-day game says 3 days", async () => {
	const eng = await bootEngine({
		filesystem: new MemoryFilesystem().addFile(
			"override/fonts.2da",
			"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
		),
		logger: quiet,
	});
	const ticksPerSec = eng.time?.defaultTicksPerSec ?? 15;
	// 3 days + 5 hours of game time, in ticks.
	const seconds = 3 * 7200 + 5 * 300;
	eng.game.gameTime = seconds * ticksPerSec;
	setGamedaysAndHourToken({
		GetGameTime: () => Math.trunc(eng.game.gameTime / ticksPerSec),
		SetToken: (name, value) => eng.getTokenDictionary().set(name, String(value)),
		getString: (ref) => eng.getString(ref),
	});
	const tokens = eng.getTokenDictionary();
	assert.equal(tokens.get("GAMEDAY"), "3", "GAMEDAY");
	assert.equal(tokens.get("GAMEDAYS"), "3", "GAMEDAYS");
	assert.equal(tokens.get("HOUR"), "5", "HOUR");
	assert.equal(tokens.get("DAY"), "3", "DAY (EE extra)");
	assert.equal(tokens.get("MINUTE"), String(Math.trunc(seconds / 60) % 60), "MINUTE");
	// The rendered duration strings use the same day/hour pair.
	const duration = tokens.get("DURATION");
	assert.equal(typeof duration, "string");
	assert.ok(duration.length > 0, "DURATION rendered");
});

test("SelectAllOnPress selects the whole party (GameSelectPC(0, 1))", async () => {
	const selected = [];
	const game = {
		pcs: [],
		selected: [],
		selectActor: (actor, select, mode) => {
			selected.push([actor, select, mode]);
			return true;
		},
	};
	const svc = { game };
	assert.equal(selectAllOnPress(svc), true);
	// Game.js:1960 — GameSelectPC(0, 1) reaches selectActor(null, true).
	assert.deepEqual(selected, [[null, true, undefined]]);
	// No game: a named refusal, not a silent no-op (rule 12).
	assert.equal(selectAllOnPress({}), false);
});
