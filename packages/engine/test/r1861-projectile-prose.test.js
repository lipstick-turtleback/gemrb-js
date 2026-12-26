// Projectile's four draw/trail helpers the prose scan found with no pin: AddTrail
// (Projectile.cpp:650–680), DrawExplosion (:1808–1821), DrawLine (:1850–1870) and DrawPopping
// (:1902–1928). They are host seams (VEF cell, sparkle, blit) and were only ever exercised end to
// end, so the flag arithmetic and the pop-in/pop-out cycle had no assertion behind them (r1861).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { PAF, PEF, Projectile, PTF } from "../src/core/Projectile.js";
import { IE_VVC } from "../src/core/ScriptedAnimation.js";

// ── AddTrail (:650–680) ─────────────────────────────────────────────────────

/**
 * A VEF whose single object records every call upstream makes on it.
 * `duration` is what GetSequenceDuration answers; the caller's tick rate is passed through.
 */
const vefCtx = (over = {}) => {
	const calls = [];
	const sca = {
		Tint: null,
		Transparency: 0,
		setPalette: (...a) => calls.push(["setPalette", ...a]),
		setOrientation: (o) => calls.push(["setOrientation", o]),
		playOnce: () => calls.push(["playOnce"]),
		setBlend: () => calls.push(["setBlend"]),
		setPos: (p) => calls.push(["setPos", p]),
		getSequenceDuration: (ticks) => {
			calls.push(["getSequenceDuration", ticks]);
			return 77;
		},
	};
	const vef = { getSingleObject: () => sca, ...over.vef };
	return {
		calls,
		sca,
		ctx: {
			Orientation: 9,
			Pos: { x: 3, y: 4 },
			ExtFlags: 0,
			area: { addVVCell: (v) => calls.push(["addVVCell", v]) },
			services: {
				getVEFObject: () => vef,
				defaultTicksPerSec: 30,
				...over.services,
			},
			...over.ctx,
		},
	};
};

test("AddTrail: no VEF or no single object answers 0 and touches nothing (:652–658)", () => {
	const none = vefCtx({ services: { getVEFObject: () => null } });
	assert.equal(Projectile.prototype.addTrail.call(none.ctx, "TRAIL", null), 0);
	assert.deepEqual(none.calls, []);
	const noSca = vefCtx({ vef: { getSingleObject: () => null } });
	assert.equal(Projectile.prototype.addTrail.call(noSca.ctx, "TRAIL", null), 0);
	assert.deepEqual(noSca.calls, [], "a VEF without a single object is dropped, not played");
});

test("AddTrail: PEF_TINT takes palette entry PALSIZE/2 into Tint + COLOR_MOD (:662–666)", () => {
	const { ctx, sca, calls } = vefCtx({
		ctx: { ExtFlags: PEF.TINT },
		services: { getPalette32: (v) => Array.from({ length: 32 }, (_, i) => `p${v}-${i}`) },
	});
	assert.equal(Projectile.prototype.addTrail.call(ctx, "TRAIL", [7]), 77);
	assert.equal(sca.Tint, "p7-16", "PALSIZE / 2 = 16, not the old 128");
	assert.equal(sca.Transparency & BlitFlags.COLOR_MOD, BlitFlags.COLOR_MOD);
	assert.equal(
		calls.filter((c) => c[0] === "setPalette").length,
		0,
		"the tint path does not also install the seven gradients",
	);
});

test("AddTrail: without TINT the seven gradients land at 4 + i*PALSIZE (:668–670)", () => {
	const pal = ["a", "b", "c", "d", "e", "f", "g"];
	const { ctx, calls } = vefCtx();
	Projectile.prototype.addTrail.call(ctx, "TRAIL", pal);
	const sets = calls.filter((c) => c[0] === "setPalette");
	assert.deepEqual(
		sets,
		pal.map((p, i) => ["setPalette", p, 4 + i * 32]),
	);
});

test("AddTrail: orientation/playOnce/blend/pos, the VVC cell, and the duration at the default tick rate", () => {
	const { ctx, calls } = vefCtx();
	const dur = Projectile.prototype.addTrail.call(ctx, "TRAIL", null);
	assert.equal(dur, 77, "GetSequenceDuration's answer is the return value");
	const named = calls.map((c) => c[0]);
	assert.deepEqual(named, [
		"setOrientation",
		"playOnce",
		"setBlend",
		"setPos",
		"addVVCell",
		"getSequenceDuration",
	]);
	assert.equal(calls[0][1], 9, "this->Orientation");
	assert.deepEqual(calls[3][1], { x: 3, y: 4 }, "this->Pos");
	// the cell handed to the area is the VEF itself, not the single object
	assert.equal(calls[4][1].getSingleObject !== undefined, true, "area->AddVVCell(vef)");
	// no pal → no palette calls at all
	assert.equal(calls.filter((c) => c[0] === "setPalette").length, 0);
	assert.equal(calls.at(-1)[1], 30, "core->Time.defaultTicksPerSec is forwarded");
});

test("SMOKEPUFF-1: smoke is see-through, and colored in steps of 12 only where the record says so", () => {
	const smoke = (flags) => {
		const { ctx, sca, calls } = vefCtx({
			ctx: { smokebam: "PUFF", SmokeGrad: [65, 65, 65, 65, 65, 65, 65], travelData: { flags } },
		});
		Projectile.prototype.addSmoke.call(ctx);
		return { sca, calls };
	};
	const colored = smoke(PTF.SMOKE | PTF.SMOKE_COLOUR);
	assert.deepEqual(
		colored.calls.filter((c) => c[0] === "setPalette").map((c) => c[2]),
		[4, 16, 28, 40, 52, 64, 76],
	);
	assert.equal(colored.sca.Transparency & IE_VVC.TRANSPARENT, IE_VVC.TRANSPARENT);
	assert.ok(
		!colored.calls.some((c) => c[0] === "setBlend"),
		"its light is not added to the ground",
	);
	assert.ok(colored.calls.some((c) => c[0] === "addVVCell"));
	const plain = smoke(PTF.SMOKE);
	assert.ok(!plain.calls.some((c) => c[0] === "setPalette"), "the grey of the picture stays");
});

test("AddTrail: a host with no default tick rate falls back to 15", () => {
	const { ctx, calls } = vefCtx({ services: { defaultTicksPerSec: undefined } });
	Projectile.prototype.addTrail.call(ctx, "TRAIL", null);
	assert.equal(calls.at(-1)[1], 15);
});

// ── DrawExplosion (:1808–1821) ───────────────────────────────────────────────

test("DrawExplosion: children first, then the fragment sparkle at its place on the map (:1811–1820, SPARKTRAIL-1)", () => {
	const order = [];
	const ctx = {
		Pos: { x: 100, y: 200 },
		ZPos: 30,
		Extension: { AFlags: PAF.FRAGMENT, ExplColor: 5, FragAnimID: 6 },
		area: { sparkle: (...a) => order.push(["sparkle", ...a]) },
		drawChildren: (vp, f) => order.push(["children", vp, f]),
	};
	Projectile.prototype.drawExplosion.call(ctx, { origin: { x: 10, y: 20 } }, 3);
	assert.equal(order[0][0], "children", "DrawChildren runs before the sparkle");
	assert.deepEqual(order[1], [
		"sparkle",
		0,
		5,
		2 /* SPARKLE_EXPLOSION */,
		{ x: 100, y: 200 },
		6,
		30,
	]);
});

test("DrawExplosion: without PAF_FRAGMENT only the children are drawn", () => {
	const order = [];
	const ctx = {
		Pos: { x: 0, y: 0 },
		ZPos: 0,
		Extension: { AFlags: 0 },
		area: { sparkle: () => order.push(["sparkle"]) },
		drawChildren: () => order.push(["children"]),
	};
	Projectile.prototype.drawExplosion.call(ctx, { origin: { x: 0, y: 0 } }, 0);
	assert.deepEqual(order, [["children"]]);
});

// ── DrawLine (:1850–1870) ────────────────────────────────────────────────────

const lineCtx = (timestop, flags = 0, over = {}) => {
	const draws = [];
	const anim = {
		lastFrame: () => "LAST",
		nextFrame: () => "NEXT",
	};
	return {
		draws,
		ctx: {
			ZPos: 12,
			tint: "TINT",
			path: [{ point: { x: 50, y: 80 } }, { point: { x: 60, y: 90 } }],
			travelData: { flags, anim: { 3: anim } },
			services: { getGame: () => ({ isTimestopActive: () => timestop }) },
			draw: (...a) => draws.push(a),
			...over,
		},
	};
};

test("DrawLine: one blit per path segment, offset by the viewport origin and ZPos (:1861–1867)", () => {
	const { ctx, draws } = lineCtx(false);
	Projectile.prototype.drawLine.call(ctx, { origin: { x: 10, y: 20 } }, 3, 0);
	assert.equal(draws.length, 2, "every waypoint gets a blit");
	assert.deepEqual(draws[0], ["NEXT", { x: 40, y: 48 }, 0, "TINT"]);
	assert.deepEqual(draws[1], ["NEXT", { x: 50, y: 58 }, 0, "TINT"]);
});

test("DrawLine: a timestop uses the last frame + GREY, unless the projectile is timeless (:1855–1859)", () => {
	const frozen = lineCtx(true);
	Projectile.prototype.drawLine.call(frozen.ctx, { origin: { x: 0, y: 0 } }, 3, 1);
	assert.deepEqual(frozen.draws[0], ["LAST", { x: 50, y: 68 }, 1 | BlitFlags.GREY, "TINT"]);

	const timeless = lineCtx(true, PTF.TIMELESS);
	Projectile.prototype.drawLine.call(timeless.ctx, { origin: { x: 0, y: 0 } }, 3, 0);
	assert.equal(timeless.draws[0][0], "NEXT", "PTF_TIMELESS keeps advancing through a timestop");
	assert.equal(timeless.draws[0][2], 0, "and keeps the caller's flags");
});

// ── DrawPopping (:1902–1928) ─────────────────────────────────────────────────

test("DrawPopping: a timestop blits the last frame in GREY and returns (:1906–1911)", () => {
	const draws = [];
	const ctx = {
		ExtFlags: 0,
		travelData: { flags: 0, anim: { 2: { lastFrame: () => "LAST", nextFrame: () => "NEXT" } } },
		shadowAnim: [],
		services: { getGame: () => ({ isTimestopActive: () => true }) },
		draw: (...a) => draws.push(a),
	};
	Projectile.prototype.drawPopping.call(ctx, 2, "POS", 4, "POP");
	assert.deepEqual(draws, [["LAST", "POS", 4 | BlitFlags.GREY, "POP"]]);
	assert.equal(ctx.ExtFlags, 0, "the pop cycle does not advance during a timestop");
});

test("DrawPopping: the forward pass flips to reversed on the last frame and starts the shadow (:1913–1923)", () => {
	const draws = [];
	const travel = {
		nextFrame: () => "FWD",
		endReached: true,
		playReversed: false,
		setFrame: (f) => draws.push(["setFrame", f]),
	};
	const shadow = { nextFrame: () => "SHDW" };
	const ctx = {
		ExtFlags: 0,
		travelData: { flags: 0, anim: { 0: travel } },
		shadowAnim: [shadow],
		services: { getGame: () => ({ isTimestopActive: () => false }) },
		draw: (...a) => draws.push(a),
	};
	Projectile.prototype.drawPopping.call(ctx, 0, "P", 1, "T");
	assert.equal(travel.playReversed, true, "the animation now runs backwards");
	assert.deepEqual(draws[0], ["setFrame", 0], "and is rewound to frame 0");
	assert.equal(ctx.ExtFlags & PEF.UNPOP, PEF.UNPOP, "PEF_UNPOP marks the reversing pass");
	assert.deepEqual(draws.at(-1), ["SHDW", "P", 1, "T"], "the shadow frame is what gets drawn");
});

test("DrawPopping: the UNPOP pass draws the shadow and clears the flag at its end (:1913–1918)", () => {
	const shadow = { nextFrame: () => "SHDW", endReached: true };
	const ctx = {
		ExtFlags: PEF.UNPOP,
		travelData: { flags: 0, anim: { 0: {} } },
		shadowAnim: [shadow],
		services: { getGame: () => ({ isTimestopActive: () => false }) },
		draw: () => {},
	};
	Projectile.prototype.drawPopping.call(ctx, 0, "P", 0, "T");
	assert.equal(ctx.ExtFlags & PEF.UNPOP, 0, "the pop is over");
});

// ── DrawChildren (:1455–1461) ────────────────────────────────────────────────

test("DrawChildren: every child draws through DrawTravel with the caller's viewport and flags (:1457–1460)", () => {
	// Upstream deliberately ignores each child's own state: "regardless of the state, always use
	// this draw method". Pinning the call shape keeps a future refactor from routing children
	// through Draw (which would apply the child's state machine a second time).
	const seen = [];
	const ctx = {
		children: [
			{ state: 99, drawTravel: (...a) => seen.push(["a", ...a]) },
			{ state: 0, drawTravel: (...a) => seen.push(["b", ...a]) },
		],
	};
	const vp = { origin: { x: 0, y: 0 } };
	Projectile.prototype.drawChildren.call(ctx, vp, 7);
	assert.deepEqual(seen, [
		["a", vp, 7],
		["b", vp, 7],
	]);
	assert.equal(Projectile.prototype.drawChildren.call({ children: [] }, vp, 0), undefined);
});
