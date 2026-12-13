// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/party-rest.md — the parts of the rest law the engine
// suite does not already pin in r1594-game-rest-cluster.test.js / rest-interrupt.test.js:
// the item-recharge vector (Inventory.cpp:2070–2091), the roster order and CastOnRest
// placement (Game.cpp:1849–1911), the Enemies boundary (Game.cpp:1784–1792) and the
// pre-rest script walk (GUIScript.cpp:11536–11574).
import assert from "node:assert/strict";
import test from "node:test";
import { GAME_TOB, Game, RestChecks } from "../../../packages/engine/src/core/Game.js";
import { Inventory, ieInventoryType } from "../../../packages/engine/src/core/Inventory.js";
import { IE_ITEM_RECHARGE, ITMExtHeader, Item } from "../../../packages/engine/src/core/Item.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { Point } from "../../../packages/engine/src/core/Region.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { runRestScripts } from "../../../packages/engine/src/plugins/GUIScript/GUIScript.js";

/** Inventory.cpp:2070–2091 — one slot whose header declares `charges` and a recharge mask. */
function makeInventory(slots, items) {
	const inv = new Inventory({ getItem: (ref) => items[ref] ?? null, querySlotType: () => 0 });
	inv.setInventoryType(ieInventoryType.HEAP);
	for (const slot of slots) inv.Slots.push(slot);
	return inv;
}

test("ChargeAllItems recharges by the partial-rest budget, capped per slot (Inventory.cpp:2070–2091)", () => {
	const itm = new Item();
	itm.extHeaders = [
		Object.assign(new ITMExtHeader(), {
			Charges: 30,
			RechargeFlags: IE_ITEM_RECHARGE.RECHARGE,
		}),
	];
	const plain = new Item(); // no recharge bit: never recharged
	plain.extHeaders = [Object.assign(new ITMExtHeader(), { Charges: 9, RechargeFlags: 0 })];
	const inv = makeInventory(
		[
			{ ItemResRef: "WAND", Usages: [3, 0, 0], Weight: 0 },
			{ ItemResRef: "PLAIN", Usages: [2, 0, 0], Weight: 0 },
			{ ItemResRef: "GONE", Usages: [5, 0, 0], Weight: 0 }, // no such ITM
		],
		{ WAND: itm, PLAIN: plain },
	);
	// partial rest passes 10 × hours (Actor.cpp:9321 remaining = hours * 10): 20 for 2 h
	inv.chargeAllItems(20);
	assert.equal(inv.Slots[0].Usages[0], 23, "min(uint16(3 + min(20, 30)), 30)");
	assert.equal(inv.Slots[1].Usages[0], 2, "header without the recharge bit is skipped");
	assert.equal(inv.Slots[2].Usages[0], 5, "a missing ITM is skipped, not thrown on");
	// full rest passes 0: every slot gets its full Charges (:2075,:2083)
	inv.chargeAllItems(0);
	assert.equal(inv.Slots[0].Usages[0], 30, "min(3 + 30, 30)");
	// a second full pass adds nothing on top of the cap
	inv.chargeAllItems(0);
	assert.equal(inv.Slots[0].Usages[0], 30, "the Charges cap is idempotent");
});

/** Game.cpp:1849–1911 — a three-slot roster whose dead slots still occupy their index. */
function makeRestGame(dead = []) {
	const trace = [];
	let next = 0;
	// The Clock GUI function is a services seam; without it advanceTime logs a
	// refusal per crossed hour (rule 12) that this test has no interest in.
	const game = new Game({ guiScriptEngine: { runFunction: () => null } });
	const map = { partyRested: () => trace.push("map:partyrested") };
	Object.assign(map, { changeMap: () => false, autoLockDoors: () => {} });
	for (let index = 0; index < 3; index++) {
		const isDead = dead.includes(index);
		game.pcs.push({
			InParty: index + 1,
			Pos: new Point(10 + index, 10),
			stats: {
				[IE.IE_STATE_ID]: isDead ? IE.STATE_DEAD : 0,
				[IE.IE_HITPOINTS]: 10,
				[IE.IE_MAXHITPOINTS]: 20,
			},
			getStat(stat) {
				return this.stats[stat] ?? 0;
			},
			getBase(stat) {
				return this.stats[stat] ?? 0;
			},
			getCurrentArea: () => map,
			clearPath: () => {},
			setModal: () => {},
			heal: (amount) => trace.push(["heal", index, amount]),
			rest: (hours) => trace.push(["rest", index, hours]),
			partyRested: () => trace.push(["partyRested", index]),
			getConHealAmount: () => 0,
			resetCommentTime: () => {},
			Timers: {},
		});
	}
	game.castOnRest = () => {
		next++;
		trace.push(["cast", next]);
		return false;
	};
	game.getCurrentArea = () => map;
	return { game, trace };
}

test("recovery walks the roster backwards and casts on rest once, before the first Rest (Game.cpp:1882–1900)", () => {
	// Heal passes the hp argument (1 here), Rest the credited 8 hours, and a complete
	// pass (no interrupt) emits PartyRested per actor (Game.cpp:1865–1905).
	const done = (index) => [
		["heal", index, 1],
		["rest", index, 8],
		["partyRested", index],
	];
	const table = [
		[[], [["heal", 2, 1], ["cast", 1], ...done(2).slice(1), ...done(1), ...done(0)]],
		[[0], [["heal", 1, 1], ["cast", 1], ...done(1).slice(1)]],
		// dead slot 1: the loop's top index IS the dead one, so CastOnRest never runs
		// (upstream dereferences the null here — see the page's roster-indexing note)
		[[1], done(0)],
		[[2], [["heal", 1, 1], ["cast", 1], ...done(1).slice(1), ...done(0)]],
	];
	for (const [dead, expected] of table) {
		const { game, trace } = makeRestGame(dead);
		game.restParty(RestChecks.NoCheck, -1, 1);
		assert.deepEqual(
			trace.slice(0, -1),
			expected,
			// GetPartySize(true) counts living PCs; GetPC(i, true) keeps the original index and
			// returns null for a dead occupant (Game.cpp:510–523).
			`dead slot ${dead.join(",") || "none"}`,
		);
		assert.equal(trace.at(-1), "map:partyrested", "the area also gets PartyRested (Game.cpp:2003)");
	}
});

test("GetPartySize(true)/GetPC(i, true) keep the original roster index (Game.cpp:510–523)", () => {
	const { game } = makeRestGame([1]);
	assert.equal(game.getPartySize(true), 2, "two living PCs");
	assert.equal(game.getPartySize(), 3, "three roster slots");
	assert.equal(game.getPC(1, true), null, "dead occupant → null, not the next living actor");
	assert.equal(game.getPC(2, true).InParty, 3, "index 2 is still slot 2");
});

test("the Enemies limb: distance 400 inclusive, EA strictly above EVILCUTOFF (Game.cpp:1784–1792)", () => {
	const mk = (distance, ea) => {
		const game = new Game({});
		const map = new AreaMap("AR0000", null, { game });
		const leader = {
			InParty: 1,
			Pos: new Point(0, 0),
			stats: { [IE.IE_STATE_ID]: 0 },
			getStat(stat) {
				return this.stats[stat] ?? 0;
			},
			getCurrentArea: () => map,
			fxqueue: { hasEffect: () => null },
		};
		game.pcs.push(leader);
		// Map.cpp:1755–1766 — a scheduled, unremoved actor at `distance` with `ea`
		map.actors.push({
			Pos: new Point(distance, 0),
			schedule: () => true,
			getInternalFlag: () => 0,
			getStat: (stat) => (stat === IE.IE_EA ? ea : 0),
		});
		return game;
	};
	assert.equal(
		mk(400, IE.EA_EVILCUTOFF).canPartyRest(RestChecks.Enemies, {}),
		true,
		"EA 200 is not a threat",
	);
	const err = {};
	assert.equal(mk(400, IE.EA_EVILCUTOFF + 1).canPartyRest(RestChecks.Enemies, err), false);
	assert.equal(err.reason, "CantRestMonsters", "400 px is inclusive");
	assert.equal(
		mk(401, IE.EA_EVILCUTOFF + 1).canPartyRest(RestChecks.Enemies, {}),
		true,
		"401 px is out",
	);
});

test("pre-rest scripts walk backwards, skip absent rows and honour the ToB column (GUIScript.cpp:11536–11574)", () => {
	const pdialog = new Table(
		"2DA V1.0\n*\nDREAM_SCRIPT_FILE 25DREAM_SCRIPT_FILE\n" +
			"A DREAM_A TAB_A\nB * TAB_B\nC NONE TAB_C\nD DREAM_D TAB_D\n",
	);
	const ran = [];
	const game = new Game({});
	for (const name of ["A", "B", "C", "D"]) {
		game.pcs.push({
			InParty: game.pcs.length + 1,
			stats: { [IE.IE_STATE_ID]: 0 },
			getStat(stat) {
				return this.stats[stat] ?? 0;
			},
			getScriptName: () => name,
		});
	}
	game.services.scriptRuntime = {
		createScript: (resource, actor) => {
			ran.push([resource, actor.getScriptName()]);
			return { update: () => false, dispose: () => {} };
		},
	};
	const gs = { getGame: () => game, gameData: { loadTable: () => pdialog } };
	assert.equal(runRestScripts(gs), false, "no script asked for rest");
	assert.deepEqual(
		ran,
		[
			["DREAM_D", "D"],
			["DREAM_A", "A"],
		],
		"backwards; B's cell is * and C's is NONE, both skipped (:11547–11548)",
	);
	game.expansion = GAME_TOB;
	ran.length = 0;
	runRestScripts(gs);
	assert.deepEqual(
		ran,
		[
			["TAB_D", "D"],
			["TAB_C", "C"],
			["TAB_B", "B"],
			["TAB_A", "A"],
		],
		"ToB reads 25DREAM_SCRIPT_FILE, so the star/NONE rows get their ToB resref (:11550–11556)",
	);
});
