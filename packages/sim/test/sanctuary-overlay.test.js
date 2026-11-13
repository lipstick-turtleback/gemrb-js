// Round 303: pcf_sanctuary overlay re-assert (Actor.cpp:1367–1382) + the
// RefreshEffects sanctuary re-assert (:2869). The IE_SANCTUARY bitfield's changed
// overlay bits notify the host (game.onOverlayChange) to add/remove the overlay VVC —
// presentation (rule 5). OV_SANCTUARY=0, OV_SHIELDGLOBE=3, OV_MINORGLOBE=6.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ensureFxqueue,
	FX_DURATION,
	Game,
	pcfSanctuary,
	refreshActorEffects,
	Scriptable,
	StatTable,
} from "@grb/sim";

const makeActor = () => {
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	return a;
};
const collect = (g) => {
	const events = [];
	g.onOverlayChange = (e) => events.push({ overlay: e.overlay, active: e.active });
	return events;
};

test("pcfSanctuary notifies an overlay set", () => {
	const g = new Game({ rng: () => 0.5 });
	const events = collect(g);
	pcfSanctuary(makeActor(), 0, 1, g); // OV_SANCTUARY bit 0 added
	assert.deepEqual(events, [{ overlay: 0, active: true }]);
});

test("pcfSanctuary notifies an overlay clear", () => {
	const g = new Game({ rng: () => 0.5 });
	const events = collect(g);
	pcfSanctuary(makeActor(), 1, 0, g); // OV_SANCTUARY bit 0 removed
	assert.deepEqual(events, [{ overlay: 0, active: false }]);
});

test("pcfSanctuary no change is a no-op", () => {
	const g = new Game({ rng: () => 0.5 });
	const events = collect(g);
	pcfSanctuary(makeActor(), 1, 1, g);
	assert.deepEqual(events, []);
});

test("pcfSanctuary handles multiple overlay bits", () => {
	const g = new Game({ rng: () => 0.5 });
	const events = collect(g);
	pcfSanctuary(makeActor(), 0, (1 << 0) | (1 << 3), g); // sanctuary + shieldglobe
	assert.deepEqual(events, [
		{ overlay: 0, active: true },
		{ overlay: 3, active: true },
	]);
});

test("the RefreshEffects re-assert fires when SANCTUARY changes", () => {
	const g = new Game({ rng: () => 0.5 });
	const events = collect(g);
	const a = makeActor();
	// op 153 (non-permanent) sets the modified SANCTUARY bitfield during the recompute.
	ensureFxqueue(a).addEffect({
		opcode: 153,
		target: 2,
		parameter1: 0,
		parameter2: 1,
		timingMode: FX_DURATION.INSTANT_LIMITED,
		duration: 99999,
		resistance: 0,
		probabilityRangeMin: 0,
		probabilityRangeMax: 100,
		diceThrown: 0,
		diceSides: 0,
		savingThrowType: 0,
		savingThrowBonus: 0,
		isVariable: 0,
	});
	refreshActorEffects(a, g);
	assert.deepEqual(events, [{ overlay: 0, active: true }]);
});
