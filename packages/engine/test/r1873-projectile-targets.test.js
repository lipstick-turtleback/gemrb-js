// §7.2 item 6, third slice (r1873): the branches the projectile-cluster pins left alone —
// SecondaryTarget's wall pass (the per-actor counter and the recently-hit memory),
// SpawnChild's SPCCOLDL four-follower fan and its APF_FILL spot replay, the missing-default-
// projectile refusal, and GetTarget's empty-payload check against a REAL EffectQueue (the
// cluster pin used a stub with an `effects` array, which is the port's internal shape).
// Read against Projectile.cpp:1189–1300, :1560–1672 and :340–380.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { APF } from "../src/core/Projectile.js";
import { EffectQueue, FX_TARGET, PAF, PEF, Point, Projectile } from "../src/index.js";

/** A target actor stub at `pos`. */
const actor = (id, pos = new Point(0, 0)) => ({
	Pos: pos,
	getGlobalID: () => id,
	getStat: () => 0,
});

/** Collect the log lines a block emits, plus its result. */
const captureLogs = (fn) => {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	};
	toggleLogging(true);
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	let result;
	try {
		result = fn();
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
	return { lines, result };
};

// ── SecondaryTarget's wall pass (Projectile.cpp:1226–1246) ─────────────────

test("SecondaryTarget: the wall pass counts every candidate and remembers real hits (:1226–1246)", () => {
	const touched = [];
	const inside = new Point(0, 0);
	const outside = new Point(500, 500);
	const a = actor(11, inside);
	const b = actor(12, inside); // will already be in lineTargets
	const c = actor(13, outside);
	const children = [];
	const mkChild = () => {
		const child = {
			calls: [],
			setEffectsCopy: () => child.calls.push(["fx"]),
			setCaster() {},
			moveTo: () => child.calls.push(["move"]),
			setTarget: () => child.calls.push(["target"]),
		};
		children.push(child);
		return child;
	};
	const pro = new Projectile({
		services: { getProjectileByIndex: () => mkChild() },
	});
	pro.ExtFlags = PEF.WALL;
	pro.Caster = 1;
	pro.Speed = 10;
	pro.Pos = new Point(0, 0);
	pro.Extension = {
		APFlags: 0,
		AFlags: 0,
		ExplosionRadius: 100,
		TriggerRadius: 40,
		DiceCount: 0,
		ExplProjIdx: 5,
		Delay: 10,
		wall: { pointIn: (p) => p === inside },
	};
	pro.area = {
		getScriptableByGlobalID: () => ({ owner: true }),
		getAllActorsInRadius: () => [a, b, c],
		addProjectile: (_p, _pos, id) => touched.push(id),
	};
	pro.calculateTargetFlag = () => 0;
	pro.failedIDS = () => false;
	// b was hit at game time 5; Delay 10 makes it "recent" while time stays 5
	pro.lineTargets.set(12, 5);
	pro.services.getGameTime = () => 5;
	pro.secondaryTarget();

	assert.equal(pro.extensionExplosionCount, 3, "the counter rises for every wall candidate");
	assert.deepEqual(touched, [11], "only the actor actually inside the polygon spawns a child");
	assert.equal(pro.lineTargets.get(11), 5, "the new hit is remembered at the current game time");
	assert.equal(pro.lineTargets.get(12), 5, "and a recently-hit actor keeps its older stamp");
	assert.equal(pro.lineTargets.has(13), false, "an actor outside the polygon is never stamped");
	// radius = max(ExplosionRadius, TriggerRadius) / 8 for walls, not /16
	assert.equal(children.length, 1);
});

test("SecondaryTarget: a wall's radius is max(ExplosionRadius, TriggerRadius)/8 (:1213–1215)", () => {
	let seen;
	const pro = new Projectile({ services: { getProjectileByIndex: () => null } });
	pro.ExtFlags = PEF.WALL;
	pro.Pos = new Point(0, 0);
	pro.Extension = {
		APFlags: 0,
		AFlags: 0,
		ExplosionRadius: 40,
		TriggerRadius: 200,
		DiceCount: 0,
		ExplProjIdx: 9,
		wall: { pointIn: () => true },
	};
	pro.area = {
		getScriptableByGlobalID: () => null,
		getAllActorsInRadius: (_p, _f, radius) => {
			seen = radius;
			return [];
		},
	};
	pro.calculateTargetFlag = () => 0;
	pro.secondaryTarget();
	assert.equal(seen, 25, "max(40, 200) / 8 = 25");
});

// ── SpawnChild (Projectile.cpp:1560–1672) ──────────────────────────────────

/** A recording child stub. */
const childStub = (children) => {
	const child = {
		calls: [],
		travelData: { anim: [], flags: 0 },
		setEffects: () => child.calls.push(["fx"]),
		moveTo: (_a, p) => child.calls.push(["move", p.x, p.y]),
		setTarget: (p) => child.calls.push(["target", p.x, p.y]),
		setGradient: (g, t) => child.calls.push(["gradient", g, t]),
		setDelay: (d) => child.calls.push(["delay", d]),
		update: () => child.calls.push(["update"]),
	};
	children.push(child);
	return child;
};

test("SpawnChild: SPCCOLDL fans four followers from the first explosion and forces Aim 5 (:1580–1592)", () => {
	const children = [];
	const pro = new Projectile({
		services: { createDefaultProjectile: () => childStub(children) },
	});
	pro.Pos = new Point(100, 100);
	pro.Destination = new Point(200, 200);
	pro.Speed = 10;
	pro.Aim = 9;
	pro.Extension = {
		APFlags: 0,
		AFlags: 0,
		ExplosionRadius: 50,
		Spread: "SPCCOLDL",
		Secondary: "",
	};
	pro.spawnChild(0, true, { x: 0, y: 0 });
	assert.equal(children.length, 5, "the parent plus four followers");
	for (const c of children) assert.equal(c.Aim, 5, "cone of cold pins Aim to 'don't orient'");
	// the followers are the recursive call, so they come FIRST in the list
	const offsets = children
		.slice(0, 4)
		.map((c) => c.calls.find((call) => call[0] === "move").slice(1));
	assert.equal(new Set(offsets.map((o) => o.join(","))).size, 4, "four distinct follower offsets");
});

test("SpawnChild: a later explosion replays the APF_FILL spot instead of rolling a new one (:1637–1645)", () => {
	const children = [];
	const pro = new Projectile({
		services: { createDefaultProjectile: () => childStub(children) },
	});
	pro.Pos = new Point(0, 0);
	pro.Destination = new Point(50, 50);
	pro.Speed = 10;
	pro.Extension = {
		APFlags: APF.FILL,
		AFlags: 0,
		ExplosionRadius: 60,
		Spread: "SPWISH",
		Secondary: "",
		Delay: 3,
	};
	pro.extensionExplosionCount = 2;
	pro.spawnChild(0, true, { x: 0, y: 0 });
	const first = pro.childLocations[0];
	assert.ok(first, "the first explosion records its spot");
	assert.deepEqual([first.x, first.y], children[0].calls.find((c) => c[0] === "target").slice(1));

	pro.spawnChild(0, false, { x: 0, y: 0 });
	const second = children[1].calls.find((c) => c[0] === "target").slice(1);
	assert.deepEqual(second, [first.x, first.y], "the replay uses the stored spot, not the RNG");
	assert.equal(pro.childLocations.length, 1, "and only the first explosion records");
	// FILL also spreads the delay: Delay * explosionCount + Delay, both from Extension.Delay
	const delay = children[1].calls.find((c) => c[0] === "delay")[1];
	assert.ok(delay >= 3 && delay <= 3 * 2 + 3, `delay ${delay} stays inside the spread law`);
});

test("SpawnChild: no default projectile is refused and logged (port addition, rule 12) (:1569)", () => {
	const children = [];
	const pro = new Projectile({ services: { createDefaultProjectile: () => null } });
	pro.Extension = { APFlags: 0, AFlags: 0, ExplosionRadius: 10, Spread: "X", Secondary: "" };
	const { lines } = captureLogs(() => pro.spawnChild(0, true, { x: 0, y: 0 }));
	assert.equal(children.length, 0);
	assert.equal(pro.children.length, 0);
	assert.ok(
		lines.some((l) => l.includes("SpawnChild") && l.includes("no default projectile")),
		"the refusal names itself",
	);
});

// ── GetTarget's empty-payload check (Projectile.cpp:347–349) ────────────────

test("GetTarget: a real empty EffectQueue returns the target untouched (:347–349)", () => {
	const caster = actor(1);
	const victim = actor(2);
	const pro = new Projectile();
	pro.area = { getActorByGlobalID: (id) => (id === 1 ? caster : id === 2 ? victim : null) };
	pro.Caster = 1;
	pro.Target = 2;
	pro.effects = new EffectQueue({});
	pro.effects.checkImmunity = () => {
		throw new Error("checkImmunity must not run for an empty payload");
	};
	assert.equal(pro.getTarget(), victim);
});

test("GetTarget: a hostile-free self-cast owns itself through the real queue (:350–353)", () => {
	const caster = actor(1);
	const pro = new Projectile();
	pro.area = { getActorByGlobalID: () => caster };
	pro.Caster = 1;
	pro.Target = 1;
	pro.effects = new EffectQueue({});
	const fx = new (class {
		constructor() {
			this.Target = FX_TARGET.SELF;
			this.Opcode = 1;
		}
	})();
	pro.effects.effects = [fx];
	pro.effects.hasHostileEffects = () => false;
	pro.getTarget();
	assert.equal(
		pro.effects.getOwner?.() ?? pro.effects.Owner,
		caster,
		"the queue adopts the target",
	);
});

test("GetTarget: a missing target actor short-circuits before any immunity work (:343–345)", () => {
	const pro = new Projectile();
	pro.area = { getActorByGlobalID: () => null };
	pro.Caster = 1;
	pro.Target = 99;
	pro.effects = new EffectQueue({});
	pro.effects.checkImmunity = () => {
		throw new Error("nothing to check immunity against");
	};
	assert.equal(pro.getTarget(), null);
});

test("PAF/APF constants still read as the header does (Projectile.h:98–145)", () => {
	// guards the flag tables the branches above depend on
	assert.equal(PAF.TARGET, PAF.ENEMY | PAF.PARTY);
	assert.equal(APF.COUNT_HD, 1024);
	assert.equal(APF.PLAYONCE, 8192);
});
