// r1756 (wave-14 batch B8) — the small bugs: the PST armour pool, the boolean feat gates,
// the overlay blend decision and the AreaView record.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { featStats } from "../src/core/Scriptable/Actor.js";
import { overlayCellBlend } from "../src/core/Video/AreaView.js";
import { Feat } from "../src/includes/ie_feats.js";
import {
	Actor,
	EFFECT_FLAGS,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	GFFlags,
	IE,
	makeEffectDesc,
	OpcodeRegistry,
} from "../src/index.js";

const fx = (o) => Object.assign(new Effect(), o);

// --- S1-09 — the boolean feat gates use HasFeat, not GetFeat ---------------------------

test("r1756 S1-09: a feat whose mapped stat is 0 still passes the boolean gates", () => {
	// GetFeat returns the feat's mapped stat value (or 1, or 0/-1); HasFeat is the bitfield
	// (Actor.cpp:10423–10452). In boolean position only HasFeat is right: a feat mapped to a
	// stat that happens to be 0 must still count. StrongBack is the limb we can observe
	// through GetMaxEncumbrance (:10377, half again).
	const a = new Actor({ getStrengthBonus: () => 100 });
	const featBit = (f) => 1 << (f & 31);
	const featStat = IE.IE_FEATS1 + (Feat.StrongBack >> 5);
	a.BaseStats[featStat] = featBit(Feat.StrongBack);
	a.Modified[featStat] = a.BaseStats[featStat];
	const previous = featStats[Feat.StrongBack];
	try {
		// featreq.2da maps StrongBack onto IE_KIT, whose value here is 0.
		featStats[Feat.StrongBack] = IE.IE_KIT;
		assert.equal(a.getFeat(Feat.StrongBack), 0, "GetFeat answers the mapped stat (0)");
		assert.equal(a.hasFeat(Feat.StrongBack), true, "HasFeat answers the bit");
		assert.equal(a.getMaxEncumbrance(), 150, "the gate takes HasFeat: 100 + 50");
		// Unmapped feat (featStats 0) behaves the same, as it always did.
		featStats[Feat.StrongBack] = 0;
		assert.equal(a.getMaxEncumbrance(), 150);
	} finally {
		featStats[Feat.StrongBack] = previous;
	}
});

// --- S1-08 — the PST spwi102 pseudo soak ----------------------------------------------

/** A queue whose resolver knows ACVsDamageTypeModifier = 0x?? (any id) and its own svc. */
function pstQueue() {
	const registry = new OpcodeRegistry();
	registry.registerOpcodes([makeEffectDesc("ACVsDamageTypeModifier", () => FX_RESULT.APPLIED)]);
	registry.init({ 42: "ACVsDamageTypeModifier" });
	return new EffectQueue({ resolveEffect: (ref) => registry.resolveEffect(ref) });
}

test("r1756 S1-08: the PST armour pool soaks, then dies on overflow (Actor.cpp:7742–7751)", () => {
	const queue = pstQueue();
	const armour = fx({
		Opcode: 42,
		SourceRef: "spwi102",
		Parameter2: 0xffffffff, // the -1 param2 the block matches
		Parameter3: 5,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
	});
	queue.addEffect(armour);
	// Scriptable's PST_STATE_FLAGS latch (:283) — a real PST actor, before svc() is memoised.
	const a = new Actor({ hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS });
	assert.equal(a.pst_flags, true, "the feature sets the actor's PST latch");
	a.fxqueue = queue;
	const stored = queue.effects[0];
	// 3 damage against a 5-point pool: absorbed, and the effect stays alive with 2 left.
	const first = a.modifyDamage(null, 3, 0);
	assert.equal(first.damage, 3, "the pipeline continues with the damage (upstream quirk)");
	assert.equal(stored.Parameter3, 2, "the pool was consumed");
	assert.notEqual(stored.TimingMode, FX_DURATION.JUST_EXPIRED, "the spell survives");
	// 10 damage against 2 left: the pool is exhausted, the spell's effects expire and
	// ModifyDamage returns with the damage UNCHANGED (upstream ignores the remainder).
	const second = a.modifyDamage(null, 10, 0);
	assert.equal(second.damage, 10, "an overflow hit is not soaked (the quirk)");
	assert.equal(stored.Parameter3, 0);
	assert.equal(stored.TimingMode, FX_DURATION.JUST_EXPIRED, 'RemoveAllEffects("spwi102")');
});

test("r1756 S1-08: the pool limb is PST-gated; B65/classic never sees it", () => {
	const queue = pstQueue();
	const armour = fx({
		Opcode: 42,
		SourceRef: "spwi102",
		Parameter2: 0xffffffff,
		Parameter3: 5,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
	});
	queue.addEffect(armour);
	const a = new Actor({ hasFeature: () => false });
	assert.equal(a.pst_flags, false);
	a.fxqueue = queue;
	a.modifyDamage(null, 3, 0);
	assert.equal(queue.effects[0].Parameter3, 5, "no PST flag → the pool is untouched");
});

// --- S5-11 — the overlay blend is feature-gated ---------------------------------------

test("r1756 S5-11: LAYERED_WATER_TILES halves the water and blends the secondary tile", () => {
	// TileOverlay.cpp:75 — HALFTRANS only with the feature; :81–87 blends the tile's own
	// secondary animation; without it (:88–92) the BASE animation is the mask.
	const cell = { secondary: 7 };
	const indices = [3, 4];
	assert.deepEqual(overlayCellBlend(true, cell, indices), { alpha: 0.5, maskIndex: 7 });
	assert.deepEqual(overlayCellBlend(false, cell, indices), { alpha: 1, maskIndex: 3 });
	// No secondary index → nothing to blend with the feature; no base → nothing without it.
	assert.equal(overlayCellBlend(true, { secondary: 0xffff }, indices).maskIndex, null);
	assert.equal(overlayCellBlend(false, { secondary: 7 }, []).maskIndex, null);
});

// --- S2-10 — the movie loop's SwapBuffers(0) ------------------------------------------

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { MoviePlayer } from "../src/core/MoviePlayer.js";

test("r1756 S2-10: the movie loop asks for the refresh cap (0), not the seam's 30", () => {
	// MoviePlayer.cpp:91 — SwapBuffers(0): 0 means GetVirtualRefreshCap (Video.cpp:121–140),
	// while the seam's own default is 30, which silently capped every >30 fps movie.
	const calls = [];
	class Fake extends MoviePlayer {
		decodeFrame() {
			this.frames = (this.frames ?? 0) + 1;
			return this.frames < 3; // three frames, then the decoder ends
		}
	}
	const mp = new Fake({ video: { swapBuffers: (...args) => (calls.push(args), 0) } });
	mp.play(null);
	assert.equal(calls.length, 3);
	assert.ok(
		calls.every((args) => args.length === 1 && args[0] === 0),
		`every swap carries the refresh-cap 0 — ${JSON.stringify(calls)}`,
	);
});

test("r1756 S2-10: a missing swap seam stops the movie instead of spinning", () => {
	// Upstream's driver failure is loud; `undefined !== false` used to mean "keep playing",
	// so an endless codec spun forever (rule 21).
	let frames = 0;
	class Endless extends MoviePlayer {
		decodeFrame() {
			frames++;
			return true; // never ends
		}
	}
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
		const mp = new Endless({});
		mp.play(null);
	} finally {
		setMainLogLevel(previous);
	}
	// Upstream leaves isPlaying alone when the swap fails (it only exits the loop); the law
	// that matters is that the loop ENDS and says why.
	assert.equal(frames, 1, `one frame, then the loop ends (${frames})`);
	assert.ok(
		lines.some((l) => l.includes("no swapBuffers")),
		`rule 12 wants the missing driver named — ${lines.join(" | ")}`,
	);
});
