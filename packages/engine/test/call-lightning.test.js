// SPDX-License-Identifier: GPL-2.0-or-later
// Call Lightning (CALLLIGHT-1) and projectiles that hit at once (INSTANTHIT-1): MISSILE.IDS names the chains,
// one strike a round falls on the enemy nearest to the last one, and never on the caster.

import assert from "node:assert/strict";
import test from "node:test";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { PEF, ProjectileState } from "../src/core/Projectile.js";
import { Point, Projectile, ProjectileServer } from "../src/index.js";

const ROUND = 90;
/** MISSILE.IDS counts from 1, projectl.ids from 0. */
const MISSILES = [
	[23, "Call_Lightning"],
	[81, "Call_Lightning_Chain_1"],
	[82, "Call_Lightning_Chain_2"],
	[83, "Call_Lightning_Chain_3"],
	[91, "Something_Else"], // read last, and not the bolt
];
const symbols = (rows) => ({
	getSize: () => rows.length,
	getValueIndex: (i) => rows[i][0],
	getStringIndex: (i) => rows[i][1],
});

/** An area with creatures at these places: { id: [x, y, allegiance] }. */
function thunderstorm(
	creatures,
	projectl = [
		[22, "skybolt"],
		[90, "last"],
	],
) {
	const state = { time: 1000, struck: [], services: null };
	const actors = Object.entries(creatures).map(([id, [x, y, ea]]) => ({
		Pos: new Point(x, y),
		ea,
		getGlobalID: () => Number(id),
		getStat: (stat) => (stat === IE.IE_EA ? ea : 0),
		getOrientation: () => 0,
		validTarget: () => false, // asked by SetupZPos alone
	}));
	const area = {
		projectiles: [],
		actors,
		getActorByGlobalID: (id) => actors.find((a) => a.getGlobalID() === id) ?? null,
		getAllActorsInRadius: (from, flags, feet) => {
			state.asked = { feet, flags };
			return actors.filter((a) => {
				if (flags & GA.NO_ALLY && a.ea <= IE.EA_GOODCUTOFF) return false;
				if (flags & GA.NO_ENEMY && a.ea >= IE.EA_EVILCUTOFF) return false;
				if (flags & GA.NO_NEUTRAL && a.ea > IE.EA_GOODCUTOFF && a.ea < IE.EA_EVILCUTOFF)
					return false;
				return Math.hypot(a.Pos.x - from.x, a.Pos.y - from.y) < 450;
			});
		},
		addProjectile(pro, source, dest) {
			if (source) {
				pro.moveTo(this, source);
				pro.setTarget(dest, false);
			}
			this.projectiles.push(pro);
			return pro;
		},
	};
	class Bolt extends Projectile {
		payload() {
			state.struck.push([state.time - 1000, this.Target, this.Pos.x]);
		}
	}
	const make = () => {
		const pro = new Bolt();
		pro.services = {
			getGameTime: () => state.time,
			time: { round_size: ROUND },
			getProjectileByIndex: (idx) => state.server.getProjectileByIndex(idx),
		};
		pro.Speed = 20;
		pro.ExtFlags = PEF.NO_TRAVEL;
		return pro;
	};
	state.server = new ProjectileServer({
		loadSymbol: (name) =>
			({ projectl: symbols(projectl), missile: symbols(MISSILES) })[name] ?? null,
		isAvailable: () => true,
		getResourceStream: (ref) => ref,
		makeProjectileMgr: () => ({ open: (ref) => ref === "skybolt", getProjectile() {} }),
		makeProjectile: make,
		copyProjectile: make,
	});
	/** Cast chain `n` and let ten rounds pass. */
	state.cast = (n, caster, target) => {
		const pro = state.server.getProjectileByIndex(80 + n - 1);
		pro.setCaster(caster, 10);
		area.addProjectile(pro, area.getActorByGlobalID(caster).Pos, target);
		for (let tick = 0; tick < ROUND * 10; tick++, state.time++) {
			for (const p of [...area.projectiles]) p.update();
		}
		return state.struck.map(([, who]) => who);
	};
	return { state, area, actors };
}
const PC = IE.EA_PC;
const FOE = IE.EA_ENEMY;

test("CALLLIGHT-1: MISSILE.IDS makes each chain a Call Lightning with that many strikes", () => {
	const { state } = thunderstorm({}, [
		[22, "skybolt"],
		[81, "mod"],
		[90, "last"],
	]);
	const { projectiles } = state.server;
	assert.deepEqual([projectiles[80].resname, projectiles[80].strikes], ["skybolt", 1]);
	assert.deepEqual([projectiles[82].resname, projectiles[82].strikes], ["skybolt", 3]);
	assert.deepEqual(
		[projectiles[81].resname, projectiles[81].strikes],
		["mod", undefined],
		"its own",
	);
	for (const again of [1, 2])
		assert.equal(state.server.getProjectileByIndex(82).strikes, 3, `${again}`);
	assert.equal(state.server.getProjectileByIndex(22).strikes, 1);
});

test("CALLLIGHT-1: a strike a round, on the enemy nearest to the last one, never twice in a row", () => {
	const { state } = thunderstorm({
		1: [0, 0, PC],
		2: [150, 0, PC],
		3: [200, 0, FOE],
		4: [260, 0, FOE],
		5: [400, 0, FOE],
		6: [210, 0, 128], // neutral
	});
	assert.deepEqual(state.cast(3, 1, 3), [3, 4, 3], "there, to the next, and back again");
	const [first, second, third] = state.struck.map(([time]) => time);
	assert.ok(
		second - first >= ROUND && second - first <= ROUND + 2,
		`after a round: ${second - first}`,
	);
	assert.ok(
		third - second >= ROUND && third - second <= ROUND + 2,
		`and another: ${third - second}`,
	);
	assert.equal(state.asked.feet, 28, "the usual sight range");
	assert.equal(state.asked.flags & GA.NO_LOS, 0, "in line of sight");
});

test("CALLLIGHT-1: a single enemy is struck once, and the spell is over", () => {
	const { state, area } = thunderstorm({ 1: [0, 0, PC], 2: [10, 0, PC], 3: [200, 0, FOE] });
	assert.deepEqual(state.cast(3, 1, 3), [3]);
	assert.ok(area.projectiles.every((p) => p.state === ProjectileState.EXPIRED || !p.strikeTime));
});

test("CALLLIGHT-1: an enemy's lightning goes from one of the party to another", () => {
	const { state } = thunderstorm({
		1: [0, 0, FOE],
		2: [20, 0, FOE],
		3: [200, 0, PC],
		4: [300, 0, PC],
	});
	assert.deepEqual(state.cast(2, 1, 3), [3, 4]);
});

test("INSTANTHIT-1: what hits at once keeps its target, wherever it goes", () => {
	const { state, area, actors } = thunderstorm({ 1: [0, 0, PC], 3: [200, 0, FOE] });
	const pro = state.server.getProjectileByIndex(80);
	pro.setCaster(1, 10);
	area.addProjectile(pro, actors[0].Pos, 3);
	pro.update();
	actors[1].Pos = new Point(230, 0); // a step aside before it falls
	pro.update();
	assert.deepEqual(state.struck, [[0, 3, 230]], "not the caster (Projectile.cpp:819, :446)");
});
