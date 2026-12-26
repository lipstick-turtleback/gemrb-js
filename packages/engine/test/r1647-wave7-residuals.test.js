// r1647 pins (report: docs/engine/archive/audits/audit-wave7-report.md): the wave-7 Actor residuals that were
// still open — F8 (`svc()` froze `realTime`/`ticks` at 0, so the "fresh out of chargen" HP guard
// stayed true forever, Actor.cpp:2837–2840), F9 (the plot-critical `DeathWindowPlot` call sat
// before Die()'s tail, Actor.cpp:5746–5749) and F17 (`Math.floor` where upstream's C++ integer
// division truncates toward zero, Actor.cpp:4172,4178).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { RAND, seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

/** The `Actor.svc()` context: super.svc() only needs `services` and the actor's own flags. */
function makeCtx(services) {
	return {
		services,
		third: false,
		pst_flags: false,
		Pos: { x: 0, y: 0 },
		Modified: {},
		BaseStats: {},
		InternalFlags: 0,
		id: 1,
	};
}

test("r1647 wave-7 F8: svc() re-reads Game::RealTime / Game::Ticks on every call", () => {
	const game = { realTime: 5000, Ticks: 7, gameTime: 12, combatCounter: 3 };
	const ctx = makeCtx({ game });
	const first = Actor.prototype.svc.call(ctx);
	assert.equal(first.realTime, 5000, "RealTime comes from the live game, not a frozen 0");
	assert.equal(first.ticks, 7, "Ticks comes from the live game");
	// one tick later the cached layer must not keep serving the old values
	game.realTime = 100; // inside the chargen CON-bonus window again
	game.Ticks = 99;
	const second = Actor.prototype.svc.call(ctx);
	assert.equal(second.realTime, 100, "a cached svc() layer is refreshed from the game");
	assert.equal(second.ticks, 99);
	assert.equal(second.gameTime, 12, "gameTime keeps its own live refresh");
	// injected services still win over the live game (the port's DI law)
	const injected = Actor.prototype.svc.call(makeCtx({ game, realTime: 1, ticks: 2 }));
	assert.equal(injected.realTime, 1);
	assert.equal(injected.ticks, 2);
});

test("r1647 wave-7 F9: the plot-critical death call sits at Die()'s tail, before ImmediateEvent", () => {
	// Structural pin: the ordering only shows with a live actor, an area and a GUI engine, so the
	// slice's call order is read from the source. Upstream ends Die() with the EXTRACOUNT
	// bookkeeping, then the plot-critical hook, then ImmediateEvent (Actor.cpp:5727–5754).
	const src = readFileSync(new URL("../src/core/Scriptable/Actor.js", import.meta.url), "utf8");
	const start = src.indexOf("\tdie(");
	assert.ok(start > 0, "Actor.die() must exist");
	const end = src.indexOf("\n\t/** registerDefaultPCFs", start);
	assert.ok(end > start, "Actor.die() body must be delimited");
	const body = src.slice(start, end);
	const extra = body.indexOf("EXTRACOUNT");
	const plot = body.indexOf('"DeathWindowPlot"');
	const immediate = body.indexOf("this.immediateEvent()");
	assert.ok(extra > 0 && plot > 0 && immediate > 0, "all three tail steps are present");
	assert.ok(extra < plot, "EXTRACOUNT is updated before the plot-critical check");
	assert.ok(plot < immediate, "the plot-critical check precedes ImmediateEvent");
	// and the flag test itself is upstream's third-edition plot-critical bit
	assert.match(body, /this\.third && this\.BaseStats\[IE\.IE_MC_FLAGS\] & IE\.MC_PLOT_CRITICAL/u);
});

/** A synthetic casting actor for CheckSpellDisruption (Actor.cpp:4144–4200). */
function makeDisruptionCtx(checkMode, spellLevel) {
	return {
		objects: { LastSpellTarget: {}, LastTargetPos: { isInvalid: () => false } },
		SpellResRef: "spwi114",
		Modified: { [IE.IE_CON]: -3 }, // negative CON: floor and trunc disagree
		third: false,
		luckyRoll: () => 1, // the first-roll seam must not consume the RNG draw
		services: {
			getSpell: () => ({ SpellLevel: spellLevel }),
			hasFeature: (flag) => flag === GFFlags.HAS_EE_EFFECTS,
			gameData: { loadTable: () => ({ queryFieldSigned: () => checkMode }) },
		},
	};
}

/** The value the single `RAND(1, 20)` draw inside the EE concentration check will produce. */
const seededRoll = (seed) => {
	seedInstance(seed);
	return RAND(1, 20);
};

test("r1647 wave-7 F17: the EE concentration check truncates CON/2 toward zero (mode 2)", () => {
	const seed = 424242n;
	const plainRoll = seededRoll(seed);
	const half = Math.trunc(-3 / 2); // -1; Math.floor would give -2
	const threshold = plainRoll - 1 + half - 5;
	const spellLevel = threshold - 15; // trunc → `threshold < threshold` is false
	const ctx = makeDisruptionCtx(2, spellLevel);
	seedInstance(seed);
	assert.equal(
		Actor.prototype.checkSpellDisruption.call(ctx, 0),
		false,
		"int(CON)/2 truncates: the roll lands exactly on the threshold",
	);
	// the same numbers with floor would break the tie the other way, so the pin is decisive
	assert.equal(plainRoll - 1 + Math.floor(-3 / 2) - 5 < spellLevel + 15, true);
});

test("r1647 wave-7 F17: the damage arm (mode 4) truncates CON/2 too", () => {
	const seed = 987654n;
	const plainRoll = seededRoll(seed);
	const half = Math.trunc(-3 / 2);
	const damage = plainRoll - 1 + half - 5; // equals the roll's threshold exactly
	const ctx = makeDisruptionCtx(4, 0);
	seedInstance(seed);
	assert.equal(Actor.prototype.checkSpellDisruption.call(ctx, damage), false);
	assert.equal(plainRoll - 1 + Math.floor(-3 / 2) - 5 < 0 + damage, true);
});
