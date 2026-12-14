// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/time-stop.md, the "Projectile" row of "Which updates run": with only
// a time stop running, ordinary projectiles stop and PTF_TIMELESS ones keep flying.
//   Projectile::Update (Projectile.cpp:1303–1331), in this order:
//     state == EXPIRED                     → return (nothing runs)
//     state == NEW                         → Setup(), state = TRAVELLING, return
//     core->IsFreezed()                    → return   (:1315–1318)
//     IsTimestopActive() && !PTF_TIMELESS  → return   (:1320–1323)
//     otherwise the per-state Step/Trigger dispatch
//   PTF_TIMELESS is 0x4000 (Projectile.h:182) and is a GemRB extension: the original engine has no
//   timeless flag, so this row is the port's own reading of "the projectile update keeps running".
// The two early returns are also laws in their own right: a NEW projectile is set up and leaves
// NEW *before* the freeze and stop gates, so the first update after a cast always happens.
// `Projectile#doStep` is a recorder here — the law is *whether* the step runs, and the step itself
// is pinned by projectiles.motion.test.js.
import assert from "node:assert/strict";
import test from "node:test";
import { Projectile, ProjectileState, PTF } from "../../../packages/engine/src/index.js";

/** A travelling projectile whose step is observable, plus the two gates as plain functions. */
function scene({
	frozen = false,
	stopped = false,
	flags = 0,
	state = ProjectileState.TRAVELLING,
} = {}) {
	const steps = [];
	const setups = [];
	const pro = new Projectile();
	pro.state = state;
	pro.travelData.flags = flags;
	pro.setup = () => setups.push(state);
	pro.doStep = () => {
		steps.push(state);
		return ProjectileState.TRAVELLING;
	};
	const ctx = {
		isFreezed: () => frozen,
		getGame: () => ({ isTimestopActive: () => stopped }),
	};
	return { pro, ctx, steps, setups };
}

test("a NEW projectile is set up and leaves NEW even under a freeze and a time stop (Projectile.cpp:1309–1313)", () => {
	const { pro, ctx, steps, setups } = scene({
		frozen: true,
		stopped: true,
		state: ProjectileState.NEW,
	});
	pro.update(ctx);
	assert.deepEqual(setups, [ProjectileState.NEW], "Setup runs on the first update");
	assert.equal(pro.state, ProjectileState.TRAVELLING);
	assert.deepEqual(steps, [], "and the step does not: NEW returns before the gates");
});

test("an EXPIRED projectile is a no-op, gates or not (Projectile.cpp:1305–1307)", () => {
	const { pro, ctx, steps, setups } = scene({ state: ProjectileState.EXPIRED });
	pro.update(ctx);
	assert.equal(pro.state, ProjectileState.EXPIRED);
	assert.deepEqual(steps, []);
	assert.deepEqual(setups, []);
});

test("a frozen world does not step, and PTF_TIMELESS does not exempt the freeze (Projectile.cpp:1315–1318)", () => {
	const { pro, ctx, steps } = scene({ frozen: true });
	pro.update(ctx);
	assert.deepEqual(steps, [], "a frozen world does not step, stop or no stop");

	// the two gates return in the same way, so their *order* is source-level only (Update reads the
	// freeze first, then the stop); what is observable is that the flag only exempts the stop
	const timeless = scene({ frozen: true, stopped: true, flags: PTF.TIMELESS });
	timeless.pro.update(timeless.ctx);
	assert.deepEqual(timeless.steps, [], "PTF_TIMELESS is not an exemption from the freeze");
});

test("with only a time stop, an ordinary projectile holds and a PTF_TIMELESS one flies (Projectile.cpp:1320–1323)", () => {
	const ordinary = scene({ stopped: true });
	ordinary.pro.update(ordinary.ctx);
	assert.deepEqual(ordinary.steps, [], "the stop holds ordinary projectiles");

	const timeless = scene({ stopped: true, flags: PTF.TIMELESS });
	timeless.pro.update(timeless.ctx);
	assert.deepEqual(timeless.steps, [ProjectileState.TRAVELLING], "0x4000 keeps flying");
	assert.equal(PTF.TIMELESS, 0x4000, "Projectile.h:182");

	// without a stop both fly, so the flag is only ever consulted while one is active
	const open = scene();
	open.pro.update(open.ctx);
	assert.deepEqual(open.steps, [ProjectileState.TRAVELLING]);
});
