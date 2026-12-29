// SPDX-License-Identifier: GPL-2.0-or-later
// r2123 — round-33 pins (SP33-1…4): a product before a division is the oracle's integer.
//
// `audit-round33-stat-products-2026-12-16.md` measured 68 of 148 probe points diverging for one
// shape: a stat/EFF-parameter product that GemRB evaluates in `int`/`ieDword` (wrapping at 2^32)
// and the port evaluated as a JS float. Four sites, one law (rule 26: "overflow is arithmetic,
// not a guess"): the narrowing is written where C++ writes it, even where today's data cannot
// reach it.
import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { OpcodeParams } from "../src/includes/opcode_params.js";
import { Actor, IE } from "../src/index.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";

const ops = buildFxOpcodes({ game: { gameTime: 100 }, time: {} });
const desc = (name) => {
	const found = ops.find((d) => d.name === name);
	assert.ok(found, `${name} is registered`);
	return found;
};

/** An actor with the two hit-point stats set; `area` is the current area the caller wants. */
function mkActor(hp, maxhp = hp, area = {}) {
	const a = new Actor({
		gameData: { loadTable: () => null },
		game: { getCurrentArea: () => null },
	});
	a.setBase(IE.IE_HITPOINTS, hp);
	a.setBase(IE.IE_MAXHITPOINTS, maxhp);
	a.getCurrentArea = () => area;
	return a;
}

test("SP33-1: MaximumHPModifier's percent arm multiplies in ieDword", () => {
	// FXOpcodes.cpp:1709 — `GetSafeStat(IE_HITPOINTS) * fx->Parameter1 / 100`: both operands are
	// ieDword, so the product wraps and the division is unsigned. `Actor::SetBase` then clamps a
	// positive overflow through ClampStat (Actor.cpp:2508–2525, :2563).
	const pct = (hp, p1) => {
		const a = mkActor(hp);
		desc("MaximumHPModifier").fn(null, a, {
			Parameter1: p1 >>> 0,
			Parameter2: 2, // percent
			TimingMode: FX_DURATION.INSTANT_LIMITED, // not INSTANT_PERMANENT -> the NewStat arm
			IsVariable: 0,
			FirstApply: 1,
		});
		return { max: a.getStat(IE.IE_MAXHITPOINTS) >>> 0, cur: a.getBase(IE.IE_HITPOINTS) >>> 0 };
	};

	// The ordinary case is untouched: +50% of 100 is 150 on both arms.
	assert.deepEqual(pct(100, 150), { max: 150, cur: 150 });
	// 100 * 0x028F5C29 wraps to 4, so /100 is 0: a "−100%" effect sets 0 HP, not 42 949 673.
	assert.deepEqual(pct(100, 0x028f5c29), { max: 0, cur: 0 });
	// 100 * 0xFFFFFFFF wraps to 4 294 967 196 -> 42 949 671, clamped to the 32767 maximum.
	assert.deepEqual(pct(100, 0xffffffff), { max: 32767, cur: 32767 });
	// A float product would answer 4294967295 here — the value the pre-fix port stored.
	assert.notEqual(pct(100, 0xffffffff).cur, 4294967295);
});

test("SP33-2: the blur offset casts the movement rate to int and wraps the product", () => {
	// Actor.cpp:8704–8725 — moving offsets scale the negated products by 1/20 horizontally and 3/80 vertically.
	const OrientdX = [0, -4, -7, -9, -10, -9, -7, -4, 0, 4, 7, 9, 10, 9, 7, 4];
	const OrientdY = [10, 9, 7, 4, 0, -4, -7, -9, -10, -9, -7, -4, 0, 4, 7, 9];
	const cpp = (c, rate, y = false) =>
		Math.trunc(Math.imul(-c * (y ? 3 : 1), rate | 0) / (y ? 80 : 20));
	const box = (face, rate) => {
		const a = mkActor(100, 100, null); // no area: getElevation answers 0
		a.Pos = { x: 100, y: 100 };
		a.Modified[IE.IE_MIRRORIMAGES] = 0;
		a.setOrientation(face, false);
		a.isInMovingStance = () => true;
		a.Modified[IE.IE_STATE_ID] = IE.STATE_BLUR;
		a.Modified[IE.IE_MOVEMENTRATE] = rate >>> 0;
		a.updateDrawingRegion();
		const r = a.drawingRegion();
		// the box starts at Pos and expands to blurBox = BBox shifted by -3*blur per axis
		return { x: r.x - a.Pos.x, y: r.y - a.Pos.y };
	};

	for (let face = 0; face < 16; face++) {
		for (const rate of [0, 140, 0xffffffff, 0xfffffff6, 0x80000000, 0x10000001, 0x7fffffff]) {
			assert.deepEqual(
				box(face, rate),
				{
					// `| 0` also folds the -0 that `-3 * 0` produces (an int field has no -0)
					x: Math.min(0, 3 * cpp(OrientdX[face], rate)) | 0,
					y: Math.min(0, 3 * cpp(OrientdY[face], rate, true)) | 0,
				},
				`face ${face}, rate 0x${rate.toString(16)}`,
			);
		}
	}
	// The two divergences the audit measured: a wrapped rate must not blow the region up, and a
	// face whose table entry is zero must stay put.
	assert.deepEqual(box(12, 0xfffffff6), { x: 0, y: 0 }); // the port answered -6442450929
	assert.deepEqual(box(4, 0xfffffff6), { x: -15, y: 0 }); // the port answered 0
});

test("SP33-3: HPPercentLT's threshold is an unsigned product", () => {
	// FXOpcodes.cpp:6654–6656 — `hp < (IsVariable * GetStat(IE_MAXHITPOINTS)) / 100`.
	const fires = (hp, maxhp, pct) => {
		const target = mkActor(hp, maxhp);
		const casts = [];
		const owner = {
			SpellResRef: "",
			getGlobalID: () => 1,
			setSpellResRef: () => {},
			directlyCastSpell: (_actor, ref) => casts.push(ref),
			Ticks: 0,
			getAdjustedTime: () => 1,
		};
		desc("CastSpellOnCondition").fn(owner, target, {
			Parameter1: 0, // Myself
			Parameter2: OpcodeParams.COND_HP_PERCENT_LT,
			Parameter3: 0,
			Parameter4: 0,
			Parameter5: 0,
			IsVariable: pct >>> 0,
			Resource: "SPLWISH",
			FirstApply: 0,
		});
		return casts.length > 0;
	};

	assert.equal(fires(50, 100, 50), false); // 50 < 50
	assert.equal(fires(10, 100, 50), true); // 10 < 50
	// 100 * 0x028F5C29 wraps to 4 -> threshold 0, so the stored spell never fires. A float
	// product gave a threshold of 42 949 673 and fired it (the pre-fix measurement).
	assert.equal(fires(10, 100, 0x028f5c29), false);
});

test("SP33-4: WingBuffet moves by the wrapped int product, per axis", () => {
	// FXOpcodes.cpp:6844–6845 — `coords[dir][i] * (signed) fx->Parameter1 * ticks / 16 | 12`.
	const coords = [
		[0, 12],
		[-4, 9],
		[-8, 6],
		[-12, 3],
		[-16, 0],
		[-12, -3],
		[-8, -6],
		[-4, -9],
		[0, -12],
		[4, -9],
		[8, -6],
		[12, -3],
		[16, 0],
		[12, 3],
		[8, 6],
		[4, 9],
	];
	const land = (p1, ticks, dir) => {
		const target = mkActor(50);
		target.Pos = { x: 1000, y: 1000 };
		target.getAnims = () => ({ getCircleSize: () => 1, getFlags: () => 0 });
		const moves = [];
		target.setPosition = (p) => moves.push({ x: p.x, y: p.y });
		desc("WingBuffet").fn(null, target, {
			Parameter1: p1 >>> 0,
			Parameter2: 5, // fixed direction
			Parameter3: dir,
			Parameter4: 100 - ticks,
			FirstApply: 0,
		});
		return moves.at(-1) ?? { x: 1000, y: 1000 };
	};

	for (const [p1, ticks, dir] of [
		[10, 1, 4],
		[0x40000000, 1, 4],
		[0x7fffffff, 3, 4],
		[0x20000000, 1, 0],
	]) {
		const px = Math.imul(Math.imul(coords[dir][0], p1 | 0), ticks);
		const py = Math.imul(Math.imul(coords[dir][1], p1 | 0), ticks);
		const want = { x: 1000 + Math.trunc(px / 16), y: 1000 + Math.trunc(py / 12) };
		assert.deepEqual(land(p1, ticks, dir), want, `p1 0x${p1.toString(16)}, ${ticks} tick(s)`);
	}
	// -16 * 0x40000000 wraps to 0, so the actor does not move at all: no teleport to -1e9.
	assert.deepEqual(land(0x40000000, 1, 4), { x: 1000, y: 1000 });
});
