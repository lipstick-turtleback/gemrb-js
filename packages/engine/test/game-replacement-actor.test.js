// SPDX-License-Identifier: GPL-2.0-or-later
// Game::CheckForReplacementActor (Game.cpp:906–951): npclevel.2da swaps a
// never-recruited NPC for its higher-level variant before the area loads.

import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Game } from "../src/core/Game.js";

function setup({ partyLevel = 12, npcLevel = 3, flags = 0, state = 0, cutscene = false } = {}) {
	const loads = [];
	const removed = [];
	const old = {
		Modified: { [IE.IE_MC_FLAGS]: flags, [IE.IE_STATE_ID]: state },
		getXPLevel: () => npcLevel,
		getScriptName: () => "Jaheira",
		creVersion: 11,
		Pos: new Point(100, 200),
		TalkCount: 4,
		InteractCount: 2,
		AreaName: "AR0602",
	};
	const fresh = {
		setPos(p) {
			this.Pos = p;
		},
	};
	const ctx = {
		npcs: [old],
		npclevels: [
			["JAHEIRA", "JAHEI2", "JAHEI3", "JAHEI4"],
			["MINSC", "MINSC2", "MINSC3", "MINSC4"],
		],
		services: {
			inCutSceneMode: () => cutscene,
			gameData: {
				loadCreature: (...args) => {
					loads.push(args);
					ctx.npcs.push(fresh);
					return ctx.npcs.length - 1;
				},
			},
		},
		getPartySize: () => 2,
		getTotalPartyLevel: () => partyLevel * 2,
		getNPC(i) {
			return this.npcs[i] ?? null;
		},
		inStore(a) {
			return this.npcs.indexOf(a);
		},
		delNPC(i) {
			removed.push(i);
			this.npcs.splice(i, 1);
		},
	};
	return { ctx, old, fresh, loads, removed };
}

test("a low-level NPC is replaced by the variant for the party level, capped by the table", () => {
	const { ctx, old, fresh, loads, removed } = setup({ partyLevel: 12 });
	assert.equal(Game.prototype.checkForReplacementActor.call(ctx, 0), true);
	// safeLevel = min(level, row length) = 4 → column 3
	assert.deepEqual(loads, [["JAHEI4", 0, false, 11]]);
	assert.deepEqual(removed, [0]);
	assert.deepEqual(ctx.npcs, [fresh]);
	assert.deepEqual(
		[fresh.Pos, fresh.TalkCount, fresh.InteractCount, fresh.AreaName],
		[old.Pos, 4, 2, "AR0602"],
	);
	const low = setup({ partyLevel: 3, npcLevel: 2 });
	Game.prototype.checkForReplacementActor.call(low.ctx, 0);
	assert.deepEqual(low.loads, [["JAHEI3", 0, false, 11]]);
});

test("recruited, dead, high-level and cutscene NPCs stay", () => {
	for (const opts of [
		{ flags: IE.MC_BEENINPARTY },
		{ state: IE.STATE_DEAD },
		{ npcLevel: 12 },
		{ partyLevel: 1, npcLevel: 0 },
		{ cutscene: true },
	]) {
		const { ctx, loads } = setup(opts);
		assert.equal(Game.prototype.checkForReplacementActor.call(ctx, 0), false, JSON.stringify(opts));
		assert.deepEqual(loads, []);
	}
});

test("a failed load keeps the original and logs (Game.cpp:936–945)", () => {
	const { ctx, removed } = setup();
	ctx.services.gameData.loadCreature = () => -1;
	assert.equal(Game.prototype.checkForReplacementActor.call(ctx, 0), false);
	assert.deepEqual(removed, []);
});

test("PartyMemberDied prefers a death.2da reaction among living same-area PCs (Game.cpp:1339–1374)", async () => {
	const { Table } = await import("../src/core/Table.js");
	const area = {};
	const pc = (name, extra = {}) => ({
		name,
		stats: {},
		wait: 0,
		getStat(s) {
			return this.stats[s] ?? 0;
		},
		getCurrentArea: () => extra.area ?? area,
		getScriptName: () => name,
		reactToDeath(dead) {
			pc.reacted = `${name}<${dead}`;
			return 1500;
		},
		getWait() {
			return this.wait;
		},
		setWait(w) {
			this.wait = w;
		},
		...extra,
	});
	const dead = pc("Imoen");
	const plain = pc("Minsc");
	const special = pc("Jaheira");
	const away = pc("Aerie", { area: {} });
	const ctx = {
		pcs: [dead, plain, special, away],
		time: { defaultTicksPerSec: 15 },
		services: {
			gameData: {
				loadTable: () => new Table("2DA V1.0\n0\nImoen\nJaheira 1\nMinsc 0\n"),
			},
		},
		hasSpecialDeathReaction: Game.prototype.hasSpecialDeathReaction,
	};
	for (let i = 0; i < 8; i++) {
		special.wait = 0;
		Game.prototype.partyMemberDied.call(ctx, dead);
		assert.equal(pc.reacted, "Jaheira<Imoen");
		assert.equal(special.wait, 22, "15 ticks/s × 1.5 s");
	}
	ctx.pcs = [dead, plain, away];
	Game.prototype.partyMemberDied.call(ctx, dead);
	assert.equal(pc.reacted, "Minsc<Imoen");
});

test("RandomEncounter rolls the reputation band and rewrites the area (Game.cpp:2442–2453)", async () => {
	const { Table } = await import("../src/core/Table.js");
	const exists = [];
	const ctx = {
		reputation: 35,
		services: {
			gameData: {
				loadTable: () => new Table("2DA V1.0\n0\nCHANCE\nR0 0\nR1 0\nR2 0\nR3 100\n"),
				exists: (ref) => (exists.push(ref), ref === "AR2010"),
			},
		},
	};
	const ref = { value: "AR2000" };
	assert.equal(Game.prototype.randomEncounter.call(ctx, ref), true);
	assert.equal(ref.value, "AR2010");
	const other = { value: "AR3000" };
	assert.equal(Game.prototype.randomEncounter.call(ctx, other), false);
	assert.equal(other.value, "AR3010", "rewritten before the existence check");
	ctx.reputation = 20; // 0% band
	const none = { value: "AR2000" };
	assert.equal(Game.prototype.randomEncounter.call(ctx, none), false);
	assert.equal(none.value, "AR2000");
	ctx.reputation = 200; // past the table
	assert.equal(Game.prototype.randomEncounter.call(ctx, { value: "AR2000" }), false);
	assert.deepEqual(exists, ["AR2010", "AR3010"]);
});

test("ChangeSong starts one battle song per battle and day/night in peace (Game.cpp:2251–2274)", () => {
	const played = [];
	const area = { playAreaSong: (...args) => played.push(args) };
	const ctx = { combatCounter: 5, getCurrentArea: () => area };
	for (let i = 0; i < 3; i++) Game.prototype.changeSong.call(ctx, false, true);
	assert.deepEqual(played, [[3, false, true]], "AreaSong::Battle once for the whole party");
	ctx.combatCounter = 0;
	Game.prototype.changeSong.call(ctx, true, false);
	Game.prototype.changeSong.call(ctx, true, false);
	assert.deepEqual(played.slice(1), [
		[0xffff, true, false],
		[0xffff, true, false],
	]);
	ctx.combatCounter = 1;
	Game.prototype.changeSong.call(ctx, false, false);
	assert.deepEqual(played.at(-1), [3, false, false], "a new battle restarts the count");
	assert.equal(
		Game.prototype.changeSong.call({ getCurrentArea: () => null }, false, false),
		undefined,
	);
});
