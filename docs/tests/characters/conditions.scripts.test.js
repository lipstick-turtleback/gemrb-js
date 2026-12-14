// SPDX-License-Identifier: GPL-2.0-or-later
// What a condition *does*, of mechanics/characters/conditions.md — the two laws the
// opcode test (`conditions.test.js`) cannot see:
//  - Map::UpdateScripts skips an actor whose STATE_HELPLESS is set, and only that bit
//    (Map.cpp:505–512): a stun, or a bare STATE_SLEEP with no HELPLESS, still ticks;
//  - State:Helpless (op 39) writes HELPLESS|SLEEP together, and Awaken (op 2) cures
//    only the sleep bit (FXOpcodes.cpp:2225–2227, 1069), so which side the bit landed
//    on decides whether it survives ResetStats.
// The map is the engine's own AreaMap with real Actors; only Actor#update and the
// fxqueue are recorders, because the law is which actors the loop reaches.
import assert from "node:assert/strict";
import test from "node:test";
import { IE_ANI } from "../../../packages/engine/src/core/CharAnimations.js";
import { Effect, FX_DURATION } from "../../../packages/engine/src/core/Effect.js";
import { EffectQueue, FX_RESULT } from "../../../packages/engine/src/core/EffectQueue.js";
import { OpcodeRegistry } from "../../../packages/engine/src/core/OpcodeRegistry.js";
import { Point } from "../../../packages/engine/src/core/Region.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/bg2ee.js";
import { OpcodeParams } from "../../../packages/engine/src/includes/opcode_params.js";
import { AreaMap, Game, GFFlags, IE, IF, TileMap } from "../../../packages/engine/src/index.js";
import { buildFxOpcodes } from "../../../packages/engine/src/plugins/FXOpcodes/handlers.js";
import { parseIds } from "../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";

const IDS = parseIds(UNHARDCODED_BG2EE["effects.ids"], "effects.ids");
const op = (symbol) => IDS.symbolToValue.get(symbol.toUpperCase());

const map = () => new AreaMap("ar0602", new TileMap({ XCellCount: 4, YCellCount: 4 }), {});

/** A party actor queued for the RunScripts pass, with recorders in place. */
function queued(map, game, y) {
	const a = new Actor({ rand: () => 1 });
	a.InParty = 1;
	a.setMap(map);
	a.setPos(new Point(100, y));
	a.InternalFlags |= IF.ACTIVE;
	a.InternalFlags |= IF.JUSTDIED;
	map.actors.push(a);
	a.ran = 0;
	a.cleaned = 0;
	a.update = () => a.ran++;
	a.fxqueue = { cleanup: () => a.cleaned++ };
	return a;
}

test("only STATE_HELPLESS stops the script pass — a stun or bare sleep still ticks", () => {
	const game = new Game();
	const area = map();
	// Reverse walk order is irrelevant here: each actor's own counters say whether the
	// loop reached it, and a skip must still run the fxqueue cleanup that precedes it.
	const helpless = queued(area, game, 100);
	helpless.Modified[IE.IE_STATE_ID] = IE.STATE_HELPLESS;
	const stunned = queued(area, game, 200);
	stunned.Modified[IE.IE_STATE_ID] = IE.STATE_STUNNED; // STILL, not HELPLESS
	const asleep = queued(area, game, 300);
	asleep.Modified[IE.IE_STATE_ID] = IE.STATE_SLEEP; // the Map.cpp:506 comment's case
	const held = queued(area, game, 400);
	held.Modified[IE.IE_STATE_ID] = IE.STATE_HELPLESS | IE.STATE_SLEEP;

	area.updateScripts(game);

	assert.deepEqual(
		[helpless.ran, stunned.ran, asleep.ran, held.ran],
		[0, 1, 1, 0],
		"HELPLESS alone and HELPLESS|SLEEP are skipped; a stun or a bare sleep is not",
	);
	// fxqueue.Cleanup() sits before the check (Map.cpp:501): the skipped actor still got it.
	assert.equal(helpless.cleaned, 1);
	// SetInternalFlag(IF_JUSTDIED, NAND) is the skip's only side effect (Map.cpp:510).
	assert.equal(helpless.getInternalFlag() & IF.JUSTDIED, 0);
	assert.ok(stunned.getInternalFlag() & IF.JUSTDIED, "a skipped-less actor keeps the flag");
});

test("state override lifts the skip; under RULES_3ED race 190 keeps its scripts", () => {
	const game = new Game();
	const area = map();
	const helpless = queued(area, game, 100);
	helpless.Modified[IE.IE_STATE_ID] = IE.STATE_HELPLESS;

	game.stateOverrideFlag = true;
	area.updateScripts(game);
	assert.equal(helpless.ran, 1, "a state override disables the whole block");
	game.stateOverrideFlag = false;

	game.stateOverrideTime = true;
	area.updateScripts(game);
	assert.equal(helpless.ran, 2, "the time cap is the second half of the same gate");
	game.stateOverrideTime = false;

	area.updateScripts(game);
	assert.equal(helpless.ran, 2, "without an override the helpless actor is skipped");

	// #isThirdEdition reads services.hasFeature on the map first (Map.js:909).
	area.services.hasFeature = (flag) => flag === GFFlags.RULES_3ED;
	helpless.BaseStats[IE.IE_RACE] = 190;
	helpless.Modified[IE.IE_RACE] = 190; // GetStat reads Modified
	area.updateScripts(game);
	assert.equal(helpless.ran, 3, "iwd2 kegs boot helpless; race 190 is the exemption");
	helpless.BaseStats[IE.IE_RACE] = 2;
	helpless.Modified[IE.IE_RACE] = 2;
	area.updateScripts(game);
	assert.equal(helpless.ran, 3, "every other race is still skipped");
});

// --- the opcode half -----------------------------------------------------------

function harness() {
	const reg = new OpcodeRegistry();
	const resolveEffect = (ref) =>
		typeof ref === "string" ? (op(ref) ?? -1) : typeof ref === "number" ? ref : -1;
	const ctx = {
		hasFeature: () => false, // HAS_EE_EFFECTS off: Parameter2 lands in SS_NOAWAKE
		inCutSceneMode: () => false,
		resolveEffect,
		roll: (dice) => dice,
		time: { round_size: 90, defaultTicksPerSec: 15 },
		game: { gameTime: 0 },
		gameData: null,
	};
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init(
		new Map(
			// Only symbols BG2:EE's effects.ids actually binds; "State:Sleep" is the iwd name.
			["State:Helpless", "Cure:Sleep", "AnimationStateChange", "Icon:Display"].map((name) => [
				op(name),
				name,
			]),
		),
	);
	return {
		run: (symbol, target, fields = {}) => {
			const fx = Object.assign(new Effect(), {
				Opcode: op(symbol),
				Parameter1: 0,
				Parameter2: 0,
				Duration: 90,
				...fields,
			});
			const desc = reg.getOpcodeDesc(fx.Opcode);
			return { fx, result: desc.fn(null, target, fx) };
		},
	};
}

function sleeper() {
	const a = new Actor({ rand: () => 1, hasFeedback: () => false });
	a.InternalFlags |= IF.INITIALIZED;
	a.fxqueue = new EffectQueue({ resolveEffect: (ref) => (typeof ref === "number" ? ref : -1) });
	a.fxqueue.setOwner(a);
	a.fxqueue.services.resolveEffect = (ref) =>
		typeof ref === "number" ? ref : (op(String(ref)) ?? -1);
	return a;
}

const stateOf = (a) => a.Modified[IE.IE_STATE_ID] & (IE.STATE_HELPLESS | IE.STATE_SLEEP);

test("op 39 sets HELPLESS|SLEEP on the side its timing mode names (FXOpcodes.cpp:2225–2227)", () => {
	const h = harness();
	const duration = sleeper();
	const { fx } = h.run("State:Helpless", duration, { TimingMode: FX_DURATION.INSTANT_LIMITED });
	assert.equal(fx.Parameter2, 0);
	assert.equal(stateOf(duration), IE.STATE_HELPLESS | IE.STATE_SLEEP);
	assert.equal(duration.BaseStats[IE.IE_STATE_ID] & (IE.STATE_HELPLESS | IE.STATE_SLEEP), 0);
	assert.equal(duration.hasSpellState(OpcodeParams.SS_NOAWAKE), true, "Parameter2 0, no EE");
	assert.equal(duration.InterruptCasting, true, "sleep interrupts casting (FXOpcodes.cpp:2240)");

	const permanent = sleeper();
	h.run("State:Helpless", permanent, { TimingMode: FX_DURATION.INSTANT_PERMANENT });
	assert.equal(
		permanent.BaseStats[IE.IE_STATE_ID] & (IE.STATE_HELPLESS | IE.STATE_SLEEP),
		IE.STATE_HELPLESS | IE.STATE_SLEEP,
		"a permanent sleep writes Base, so no refresh can undo it",
	);
});

test("Awaken clears the sleep bit, the sleep effects and nothing else (FXOpcodes.cpp:1069)", () => {
	const h = harness();
	// A duration sleep: HELPLESS lives in Modified, so a refresh drops it with the effect.
	const shortSleep = sleeper();
	h.run("State:Helpless", shortSleep, { TimingMode: FX_DURATION.INSTANT_LIMITED });
	const applied = h.run("Cure:Sleep", shortSleep);
	assert.equal(applied.result, FX_RESULT.NOT_APPLIED);
	assert.equal(shortSleep.Modified[IE.IE_STATE_ID] & IE.STATE_SLEEP, 0, "the sleep bit is cured");
	assert.equal(
		shortSleep.Modified[IE.IE_STATE_ID] & IE.STATE_HELPLESS,
		IE.STATE_HELPLESS,
		"Awaken never touches HELPLESS (the :1064 comment's asymmetry)",
	);
	assert.equal(shortSleep.getStance(), IE_ANI.GET_UP);
	// Nothing in the handler resets stats; the next ResetStats copies Base over Modified.
	shortSleep.resetStats();
	assert.equal(shortSleep.Modified[IE.IE_STATE_ID] & IE.STATE_HELPLESS, 0);

	// A permanent sleep: the same cure leaves HELPLESS in Base, where it stays.
	const longSleep = sleeper();
	h.run("State:Helpless", longSleep, { TimingMode: FX_DURATION.INSTANT_PERMANENT });
	h.run("Cure:Sleep", longSleep);
	assert.equal(longSleep.BaseStats[IE.IE_STATE_ID] & IE.STATE_SLEEP, 0);
	assert.equal(
		longSleep.BaseStats[IE.IE_STATE_ID] & IE.STATE_HELPLESS,
		IE.STATE_HELPLESS,
		"the base HELPLESS survives the cure",
	);
	longSleep.resetStats();
	assert.equal(
		longSleep.Modified[IE.IE_STATE_ID] & IE.STATE_HELPLESS,
		IE.STATE_HELPLESS,
		"so the woken creature is still script-skipped",
	);
});
