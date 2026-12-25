// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/party-rest.md §"One pass of recovery" and §"Repetition, dreams and
// completion" — the two interruption limbs and the repeated-rest accounting. Oracle:
// Game::RestPartyInternal's hoursLeft block (Game.cpp:1859–1872), the recovery loop
// (Game.cpp:1877–1905), and RestParty's repeat loop and display (Game.cpp:1927–1954).
// Port: core/Game.js:806–852 (private pass) and :948–983 (wrapper).
import assert from "node:assert/strict";
import test from "node:test";
import { Game, RestChecks } from "../../../packages/engine/src/core/Game.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { HCStrings } from "../../../packages/engine/src/includes/strrefs.js";
import { AREA_TYPE } from "../../../packages/engine/src/plugins/AREImporter/AREFormat.js";

/**
 * One living PC on a map whose encounter reader answers `left` (hours still unslept).
 * `dictionary` is the "Heal Party on Rest" preference; `castAnswers` is the CastOnRest
 * script, one answer per ask.
 */
function fixture({ left = 8, hp = 0, dictionary = 0, castAnswers = [], dream = -1 } = {}) {
	const calls = [];
	const advances = [];
	const constants = [];
	const texts = [];
	const tokens = new Map();
	const answers = [...castAnswers];
	const game = new Game({
		guiScriptEngine: { runFunction: () => null },
		getDictionary: (key, fallback) => (key === "Heal Party on Rest" ? dictionary : fallback),
		getTokenDictionary: () => ({ set: (key, value) => tokens.set(key, value) }),
		displaymsg: {
			getStringReference: (id) => id,
			displayString: (text) => texts.push(text),
			// Game.cpp:1938/1953 — the ieStrRef overload; the port now hands it the strref
			// itself (R-02, r2099), so this records exactly what DisplayString receives.
			displayStringRef: (id) => constants.push(id),
			getColor: (color) => color,
			services: { getString: () => "x" },
		},
	});
	game.changeSong = () => {};
	const map = {
		AreaType: AREA_TYPE.DUNGEON,
		AreaFlags: 0,
		isNoSave: () => false,
		checkRestInterruptsAndPassTime: () => left,
		partyRested: () => calls.push("map:partyrested"),
	};
	let missing = castAnswers.length; // hit points; every rest gives one back
	const pc = {
		Pos: { x: 1, y: 1 },
		getCurrentArea: () => map,
		getStat: (stat) => (stat === IE.IE_MAXHITPOINTS ? missing : 0),
		clearPath: () => calls.push("clearPath"),
		setModal: () => calls.push("setModal"),
		heal: (amount) => {
			missing--;
			calls.push(["heal", amount]);
		},
		rest: (hours) => calls.push(["rest", hours]),
		partyRested: () => calls.push("partyRested"),
	};
	game.pcs.push(pc);
	game.getCurrentArea = () => map;
	game.castOnRest = () => {
		calls.push("castOnRest");
		return Boolean(answers.shift());
	};
	game.partyRested = () => calls.push("game:partyRested");
	game.advanceTime = (ticks) => {
		advances.push({ ticks, at: game.gameTime });
		game.gameTime = (game.gameTime + ticks) >>> 0;
	};
	game.gameTime = 7 * game.time.hour_size;
	const run = () => game.restParty(RestChecks.Area, dream, hp);
	return { run, game, calls, advances, constants, texts, tokens, answers, map };
}

test("a rest that sleeps nothing restores nothing and never reaches the presentation (Game.cpp:1869–1871)", () => {
	const f = fixture({ left: 8, hp: 5, dictionary: 1, castAnswers: [true] });
	assert.equal(f.run(), false, "a fully interrupted rest returns the no-cutscene answer");
	assert.deepEqual(f.calls, [], "no clearPath, heal, rest, PartyRested or CastOnRest");
	assert.deepEqual(f.advances, [], "the encounter reader owns the clock; Game adds nothing");
	assert.deepEqual(f.constants, [], "no healing summary");
	assert.deepEqual(f.texts, [], "no 'rested for' line");
	assert.deepEqual([...f.tokens.keys()], [], "no HOUR token");
	assert.deepEqual(f.answers, [true], "CastOnRest was never asked");
});

test("a partial rest restores only the slept hours and suppresses the repeat (Game.cpp:1861–1872,1907–1909)", () => {
	const f = fixture({ left: 4, hp: 5, castAnswers: [true] });
	assert.equal(f.run(), false, "a partial rest returns before the dream block");
	assert.deepEqual(
		f.calls,
		["clearPath", "setModal", ["heal", 2], "castOnRest", ["rest", 4]],
		"hp 5 over 4 slept of 8 hours → max(1, trunc(20 / 8)) = 2; no PartyRested per actor",
	);
	assert.deepEqual(f.answers, [], "CastOnRest's yes was recorded but cannot request a repeat");
	assert.deepEqual(f.constants, [], "no healing summary on the partial limb");
});

test("the heal allowance floors at one when the slept fraction rounds to zero (Game.cpp:1865)", () => {
	const f = fixture({ left: 7, hp: 1, castAnswers: [] });
	assert.equal(f.run(), false);
	assert.deepEqual(f.calls, ["clearPath", "setModal", ["heal", 1], "castOnRest", ["rest", 1]]);
});

test("the repeat loop follows CastOnRest with no pass cap and credits eight hours per pass (Game.cpp:1939–1953)", () => {
	// First pass asks for more; then true, true, false — three extra passes, no counter stops it.
	const f = fixture({ left: 0, hp: 1, dictionary: 1, castAnswers: [true, true, true, false] });
	assert.equal(f.run(), false, "no dream requested");
	assert.equal(f.tokens.get("HOUR"), "24", "8 initial + 8 + 8 credited passes");
	assert.equal(f.advances.length, 4, "three repeat passes plus the fake final transition");
	assert.ok(f.advances.every((entry) => entry.ticks === 8 * f.game.time.hour_size));
	assert.equal(
		f.advances.at(-1).at,
		f.game.gameTime - 8 * f.game.time.hour_size,
		"the fake transition rewinds 8h, then advances 8h (Game.cpp:1948–1950)",
	);
	assert.deepEqual(f.constants, [HCStrings.HealingRestFull], "one full-heal summary");
	assert.deepEqual(f.answers, [], "every scripted answer was consumed — no cap truncated the loop");
});

test("repetition allowed but not needed prints no healing summary at all (Game.cpp:1935–1939)", () => {
	const f = fixture({ left: 0, hp: 1, dictionary: 1, castAnswers: [false] });
	assert.equal(f.run(), false);
	assert.equal(f.advances.length, 0, "the repeat loop never ran");
	assert.equal(f.tokens.get("HOUR"), "8");
	assert.deepEqual(f.constants, [], "neither HealingRest (193) nor HealingRestFull (194)");
	assert.equal(f.texts.length, 1, "only the 'rested for' line");
});
