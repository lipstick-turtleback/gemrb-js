// r1553 — verify Actor.checkOnDeath (Actor.js) against upstream Actor.cpp:5788–5922:
// CLEANUP → true; JUSTDIED&&!DUMPED loot drop (disintegrate destroy on difficulty > Core,
// TNO protagonist keeps gear, DUMPED set, stance anims cleared); dying guard
// (JUSTDIED/CurrentAction/next action/stance DIE → false); !REALLYDIED → false;
// already STATE_DEAD: chunked + removalTime < gameTime → true; in-dialog → false;
// full death: ClearActions, JUSTDIED cleared, STATE_DEAD set, death vars (kaputz vs
// locals law, SetDeathVar tail, IncKillCount race, PST GOOD/LAW/LADY/MURDER counters),
// disintegrated → true; persistent → deadArea + false; MC_REMOVE_CORPSE (non-pst) →
// removalTime=now + true; MC_KEEP_CORPSE → false; else removalTime = now + day_size,
// chunking → now + 2*ticksPerSec, both false.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { IE_INV_ITEM } from "../src/core/Inventory.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { DAMAGE } from "../src/includes/damages.js";
import { Actor, IE, IE_ANI } from "../src/index.js";

function mkActor({ flags = 0, dmg = 0, features = [], pst = false } = {}) {
	const vars = () => {
		const calls = [];
		return {
			calls,
			updateOrCreate: (k, v, f) => calls.push(["updateOrCreate", k, v]),
			incrementOrCreate: (k, v, f) => calls.push(["incrementOrCreate", k, v]),
		};
	};
	const game = {
		protagonistMode: 0,
		getPC: () => ({ getScriptName: () => "TNO" }),
		gameTime: 100,
		locals: vars(),
		kaputz: vars(),
	};
	const rec = {
		destroyed: [],
		dropped: [],
		stanceClears: 0,
		clearActions: 0,
		deathVars: [],
		updates: [],
		incCreates: [],
	};
	const a = new Actor({
		game,
		gameControl: { dialogHandler: { inDialog: () => false } },
		hasFeature: (f) => features.includes(f),
		loadSymbol: () => -1,
	});
	a.svc = () => ({
		gameDifficulty: 2,
		pstflags: pst,
		getTime: () => ({ day_size: 21600, defaultTicksPerSec: 15 }),
	});
	a.InternalFlags = flags;
	a.LastDamageType = dmg;
	a.CurrentAction = null;
	a.getNextAction = () => null;
	a.getStance = () => IE_ANI.AWAKE;
	a.getScriptName = () => "MOB01";
	a.AppearanceFlags = 0;
	a.KillVar = "KillVar";
	a.IncKillVar = "IncKill";
	a.SetDeathVar = 1;
	a.IncKillCount = 0;
	a.DeathCounters = [];
	a.Timers = { removalTime: 0 };
	a.AreaName = "AR0001";
	a.inventory = {
		destroyItem: (...args) => rec.destroyed.push(args),
	};
	a.dropItem = (...args) => rec.dropped.push(args);
	a.clearCurrentStanceAnims = () => rec.stanceClears++;
	a.clearActions = () => rec.clearActions++;
	a.incrementDeathVariable = (v, fmt, name) =>
		rec.deathVars.push([v === game.kaputz ? "kaputz" : "locals", fmt, name]);
	a.updateOrCreateVariable = (v, k, val) =>
		rec.updates.push([v === game.kaputz ? "kaputz" : "locals", k, val]);
	a.incrementOrCreateVariable = (v, k, val) =>
		rec.incCreates.push([v === game.kaputz ? "kaputz" : "locals", k, val]);
	a.getDeathVarFormat = () => "DEAD_{}";
	a.persistent = () => Boolean(a.InParty);
	a._rec = rec;
	a._game = game;
	return a;
}

test("r1553: CLEANUP / loot drop / dying guards (:5788–5816)", () => {
	// CLEANUP → true immediately
	let a = mkActor({ flags: IF.CLEANUP });
	assert.equal(a.checkOnDeath(), true, "IF_CLEANUP → true (:5789–5791)");

	// JUSTDIED && !DUMPED, TNO protagonist → no drop, but DUMPED set + stance cleared, then dying guard → false
	a = mkActor({ flags: IF.JUSTDIED });
	a.getScriptName = () => "TNO";
	assert.equal(a.checkOnDeath(), false, "still JUSTDIED → dying guard false (:5808–5812)");
	assert.equal(a._rec.dropped.length, 0, "TNO keeps his gear (:5799–5803)");
	assert.equal(a.InternalFlags & IF.DUMPED, IF.DUMPED, "DUMPED set (:5804)");
	assert.equal(a._rec.stanceClears, 1, "ClearCurrentStanceAnims (:5805)");

	// JUSTDIED + disintegrated: destruction only when gameDifficulty > Difficulty::Core
	// (Core = 3, Actor.cpp:5803 + Actor.h:101–109; default Core, Actor.cpp:103)
	a = mkActor({ flags: IF.JUSTDIED, dmg: DAMAGE.DAMAGE_DISINTEGRATE });
	a.svc = () => ({
		gameDifficulty: 3, // Core — NOT past the threshold
		pstflags: false,
		getTime: () => ({ day_size: 21600, defaultTicksPerSec: 15 }),
	});
	assert.equal(a.checkOnDeath(), false);
	assert.deepEqual(a._rec.destroyed, [], "Core difficulty keeps DESTRUCTIBLE (:5803)");
	assert.deepEqual(a._rec.dropped, [["", 0]], "drop everything remaining (:5806)");

	// Hard (4) > Core → DESTRUCTIBLE destroyed, then drop
	a = mkActor({ flags: IF.JUSTDIED, dmg: DAMAGE.DAMAGE_DISINTEGRATE });
	a.svc = () => ({
		gameDifficulty: 4,
		pstflags: false,
		getTime: () => ({ day_size: 21600, defaultTicksPerSec: 15 }),
	});
	assert.equal(a.checkOnDeath(), false);
	assert.deepEqual(
		a._rec.destroyed,
		[["", IE_INV_ITEM.DESTRUCTIBLE, ~0]],
		"disintegrate past Core destroys DESTRUCTIBLE (:5803)",
	);
	assert.deepEqual(a._rec.dropped, [["", 0]], "drop everything remaining (:5806)");

	// !REALLYDIED → false
	a = mkActor({ flags: 0 });
	assert.equal(a.checkOnDeath(), false, "!REALLYDIED → false (:5814–5816)");

	// dying: CurrentAction present → false
	a = mkActor({ flags: IF.REALLYDIED });
	a.CurrentAction = {};
	assert.equal(a.checkOnDeath(), false, "CurrentAction → false (:5809)");
	a = mkActor({ flags: IF.REALLYDIED });
	a.getStance = () => IE_ANI.DIE;
	assert.equal(a.checkOnDeath(), false, "stance DIE → false (:5811)");
});

test("r1553: full death pipeline — vars, STATE_DEAD, corpse timers (:5818–5922)", () => {
	// plain death, no MC flags: removalTime = gameTime + day_size, return false
	let a = mkActor({ flags: IF.REALLYDIED });
	assert.equal(a.checkOnDeath(), false);
	assert.equal(a._rec.clearActions, 1, "ClearActions (:5826)");
	assert.equal(a.InternalFlags & IF.JUSTDIED, 0, "JUSTDIED cleared (:5829)");
	assert.ok(a.BaseStats[IE.IE_STATE_ID] & IE.STATE_DEAD, "STATE_DEAD set (:5834)");
	assert.deepEqual(
		a._rec.updates,
		[
			["locals", "KillVar", 1],
			["locals", "MOB01_DEAD", 1],
		],
		"KillVar=1 + scriptname_DEAD=1 (:5849,5855–5860)",
	);
	assert.deepEqual(
		a._rec.deathVars,
		[
			["locals", "DEAD_{}", "MOB01"],
			["locals", "{}", "IncKill"],
			["locals", "{}_KILL_CNT", "MOB01"],
		],
		"death var format + IncKillVar + KILL_CNT (:5850–5862)",
	);
	assert.equal(a.Timers.removalTime, 100 + 21600, "corpse kept for a day (:5911)");

	// disintegrated → true right after counters
	a = mkActor({ flags: IF.REALLYDIED, dmg: DAMAGE.DAMAGE_DISINTEGRATE });
	assert.equal(a.checkOnDeath(), true, "disintegrated → true (:5894)");

	// persistent (InParty) → deadArea set, false
	a = mkActor({ flags: IF.REALLYDIED });
	a.InParty = 1;
	assert.equal(a.checkOnDeath(), false);
	assert.equal(a.deadArea, "AR0001", "corpse hidden artificially (:5898–5900)");

	// MC_REMOVE_CORPSE (non-pst) → removalTime = now, true
	a = mkActor({ flags: IF.REALLYDIED });
	a.Modified[IE.IE_MC_FLAGS] = IE.MC_REMOVE_CORPSE;
	assert.equal(a.checkOnDeath(), true, "MC_REMOVE_CORPSE → true (:5906–5908)");
	assert.equal(a.Timers.removalTime, 100);

	// MC_REMOVE_CORPSE under pst → gate skipped, falls through to the day timer
	a = mkActor({ flags: IF.REALLYDIED, pst: true });
	a.Modified[IE.IE_MC_FLAGS] = IE.MC_REMOVE_CORPSE;
	assert.equal(a.checkOnDeath(), false, "pstflags → MC_REMOVE_CORPSE ignored (:5906)");
	assert.equal(a.Timers.removalTime, 100 + 21600);

	// MC_KEEP_CORPSE → false, timer untouched
	a = mkActor({ flags: IF.REALLYDIED });
	a.Modified[IE.IE_MC_FLAGS] = IE.MC_KEEP_CORPSE;
	assert.equal(a.checkOnDeath(), false);
	assert.equal(a.Timers.removalTime, 0, "KEEP_CORPSE → return before the day timer (:5910)");

	// chunked → removalTime = now + 2*ticksPerSec, false
	a = mkActor({ flags: IF.REALLYDIED, dmg: DAMAGE.DAMAGE_CHUNKING });
	assert.equal(a.checkOnDeath(), false);
	assert.equal(a.Timers.removalTime, 100 + 2 * 15, "chunking → 2s delayed removal (:5916–5918)");

	// already STATE_DEAD + chunked + removalTime < gameTime → true (delayed cleanup)
	a = mkActor({ flags: IF.REALLYDIED, dmg: DAMAGE.DAMAGE_CHUNKING });
	a.BaseStats[IE.IE_STATE_ID] = IE.STATE_DEAD;
	a.Timers.removalTime = 50;
	assert.equal(a.checkOnDeath(), true, "chunked corpse past removalTime → true (:5820–5822)");
	a.Timers.removalTime = 500;
	assert.equal(a.checkOnDeath(), false, "removalTime still in future → false (:5823)");

	// in dialog → false before ClearActions
	a = mkActor({ flags: IF.REALLYDIED });
	a.services.gameControl = { dialogHandler: { inDialog: () => true } };
	assert.equal(a.checkOnDeath(), false, "in dialog → false (:5825–5827)");
	assert.equal(a._rec.clearActions, 0);
});

test("r1553: HAS_KAPUTZ branch + PST counters (:5836–5892)", () => {
	// kaputz: format KILL_{} with APP_ADDKILL(0x40); APP_DEATHTYPE(0x20) → KillVar; APP_DEATHVAR(16) → {}_DEAD
	const a = mkActor({ flags: IF.REALLYDIED, features: [GFFlags.HAS_KAPUTZ] });
	a.AppearanceFlags = 0x40 | 0x20 | 16;
	assert.equal(a.checkOnDeath(), false);
	assert.deepEqual(
		a._rec.deathVars.slice(0, 2),
		[
			["kaputz", "KILL_{}", "KillVar"],
			["kaputz", "{}_DEAD", "MOB01"],
		],
		"kaputz table, KILL_{} format with ADDKILL, DEATHTYPE→KillVar, DEATHVAR→{}_DEAD (:5837–5868)",
	);
	// locals still gets the generic increments
	assert.deepEqual(a._rec.deathVars.slice(2), [
		["locals", "{}", "IncKill"],
		["locals", "{}_KILL_CNT", "MOB01"],
	]);

	// PST counters: APP_GOOD=0x400 → GOOD, then doubling
	const b = mkActor({ flags: IF.REALLYDIED });
	b.AppearanceFlags = 0x400 | 0x2000; // GOOD (0x400) + MURDER (0x400*8 = 0x2000)
	b.DeathCounters = [3, 0, 0, 7];
	b.checkOnDeath();
	assert.deepEqual(
		b._rec.incCreates,
		[
			["locals", "GOOD", 3],
			["locals", "MURDER", 7],
		],
		"APP_GOOD..MURDER doubling from 0x400 (:5885–5891)",
	);
});
