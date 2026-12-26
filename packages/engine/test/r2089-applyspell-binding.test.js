// r2089 pins: GemRB.ApplySpell is upstream's `(globalID, resref[, casterID])`, and both
// actor arguments go through GET_ACTOR_GLOBAL.
//
// The binding (GUIScript.cpp:11282–11320) parses `"iO|i"`: the target is a global/party id,
// the spell a resref, the optional caster an id. It resolves the target with GET_ACTOR_GLOBAL
// (:11308) and the caster with upstream's chain — `casterID < 1000 → game->FindPC`,
// otherwise the *current area's* `GetActorByGlobalID`, then the game's, and finally the
// target itself (:11310–11318) — then calls `core->ApplySpell(resref, actor, caster, 0)`.
//
// The port had `ApplySpell: "applySpell"` in the binding table: a bare alias to the engine
// face, whose order is `(ref, target, caster, level)`. Every script that called it in
// upstream's order therefore applied the *actor object* as the resref, and the one script
// that used the engine order had to re-implement GET_ACTOR_GLOBAL itself
// (`svc.getActorById`, GUISTORE's temple cures). Both are gone.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { addLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { installPythonBindings } from "../src/plugins/GUIScript/GUIScript.js";

const sink = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg.owner === "GUIScript") sink.push(msg.message);
	},
	flush() {},
});
const taken = () => sink.splice(0, sink.length);

/** A live Actor as GET_ACTOR_GLOBAL recognises one: it must carry `getStat`. */
const actor = (who) => ({ who, getStat: () => 0 });

/** A facade whose engine-face applySpell records what the binding handed it. */
function harness({ area = null, game = {} } = {}) {
	const calls = [];
	const svc = {
		applySpell: (ref, target, caster, level) => {
			calls.push({ ref, target, caster, level });
			return true;
		},
		game: {
			// The area resref property stays a string; the Map is GetCurrentArea().
			currentArea: "AR0600",
			getCurrentArea: () => area,
			findPC: (id) => (id === 3 ? actor(`pc${id}`) : null),
			getActorByGlobalID: (id) => (id === 5000 ? actor(`game${id}`) : null),
			...game,
		},
	};
	return { svc: installPythonBindings(svc), calls };
}

test("APPLY-1: the argument order is upstream's (globalID, resref), caster defaulting to the target", () => {
	const { svc, calls } = harness();
	const pc = actor("the pc");
	assert.equal(svc.ApplySpell(pc, "SPIN661"), null);
	assert.deepEqual(calls, [
		// GUIScript.cpp:11318 — `if (!caster) caster = actor`.
		{ ref: "SPIN661", target: pc, caster: pc, level: 0 },
	]);
});

test("APPLY-2: casterID < 1000 is a party index (game->FindPC)", () => {
	const { svc, calls } = harness();
	svc.ApplySpell(actor("target"), "SPIN661", 3);
	assert.equal(calls[0].caster.who, "pc3", "GUIScript.cpp:11312–11313");
});

test("APPLY-3: a global caster id resolves through the current area first, then the game", () => {
	const inArea = actor("area5000");
	const { svc, calls } = harness({
		area: { getActorByGlobalID: (id) => (id === 5000 ? inArea : null) },
	});
	svc.ApplySpell(actor("target"), "SPIN661", 5000);
	assert.equal(calls[0].caster, inArea, "map->GetActorByGlobalID wins (:11314–11316)");

	// Not in the area: the game-wide lookup answers, and an unknown id falls back to the target.
	const second = harness();
	second.svc.ApplySpell(actor("target"), "SPIN661", 5000);
	assert.equal(second.calls[0].caster.who, "game5000", ":11317");
	const third = harness();
	const target = actor("target");
	third.svc.ApplySpell(target, "SPIN661", 9999);
	assert.equal(third.calls[0].caster, target, ":11318 — an unreachable caster is the target");
});

test("APPLY-4: a missing actor or resref is a logged refusal, never a cast", () => {
	taken();
	const { svc, calls } = harness();
	assert.equal(svc.ApplySpell(null, "SPIN661"), null);
	assert.match(taken().join(" "), /actor not found/);
	taken();
	assert.equal(svc.ApplySpell(actor("pc"), ""), null);
	assert.match(taken().join(" "), /no spell resref/);
	assert.deepEqual(calls, [], "nothing reaches core->ApplySpell");
});

test("APPLY-5: the engine-face order is no longer what the binding speaks", () => {
	// The old alias called `applySpell(pc, "SPIN661")`, i.e. an actor object as the resref.
	const { svc, calls } = harness();
	const pc = actor("the pc");
	svc.ApplySpell(pc, "SPIN661");
	assert.equal(typeof calls[0].ref, "string");
	assert.equal(calls[0].ref, "SPIN661");
	assert.equal(calls[0].target, pc);
});

test("APPLY-6: core->ApplySpell returns nothing, and that is not an error", () => {
	taken();
	const svc = installPythonBindings({ applySpell: () => {}, game: {} });
	svc.ApplySpell(actor("pc"), "SPIN661");
	assert.deepEqual(taken(), [], "a cast that ran is not reported as a missing service");
	const bare = installPythonBindings({ game: {} });
	bare.ApplySpell(actor("pc"), "SPIN661");
	assert.match(taken().join(" "), /no spell service/);
});
