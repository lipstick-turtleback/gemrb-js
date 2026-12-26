// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the walking-core batch verified r1222: Movable ~Movable (:164–169),
// GetNextStep (Movable.h:141 → PathFinder.h:109–117), SetStance (:49–93),
// SetOrientation (:95–105), GetMostLikelyPosition (:26–42), ScheduleFindPath
// (:644–697, runAway call shape Map.cpp:2693), BumpBack (:270–309), and
// Scriptable SetScript (:120–138) / AddAction(string) (:371–375).

import assert from "node:assert/strict";
import test from "node:test";
import { Orient } from "@gemrb-js/formats/core/Orientation.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ScriptableType } from "../src/core/Core.js";
import { PF } from "../src/core/PathFinder.js";
import { FindPathRequestType } from "../src/core/PathFinderRequest.js";
import { IE_ANI, MAX_ANIMS, Movable, MovementState } from "../src/core/Scriptable/Movable.js";
import { AI_SCRIPT_LEVEL, IF, Scriptable } from "../src/core/Scriptable/Scriptable.js";
import { PATH_MAP_FLAGS } from "../src/core/Searchmap.js";

const mkMovable = (type = ScriptableType.ST_ACTOR, svc = {}) => {
	const mv = new Movable(type, svc);
	mv.playArmorSound = () => mv.sounds.push("armor");
	mv.sounds = [];
	mv.validTarget = () => false;
	mv.blocksSearchMap = () => false;
	mv.getScriptName = () => "stub";
	return mv;
};

test("GetNextStep: currentStep + offset, zero node past the end (PathFinder.h:109–117)", () => {
	const mv = mkMovable();
	mv.path = [
		{ point: new Point(10, 20), orient: 3, waypoint: false },
		{ point: new Point(30, 40), orient: 3, waypoint: false },
	];
	mv.currentStep = 0;
	assert.equal(mv.getNextStep(1).point.x, 30, ":112 next node");
	mv.currentStep = 1;
	assert.deepEqual(
		[mv.getNextStep(1).point.x, mv.getNextStep(1).point.y],
		[0, 0],
		"past end → {} node (:115)",
	);
});

test("GetMostLikelyPosition: halfway node (+8,6), Destination fallback, bare Pos (:26–42)", () => {
	const mv = mkMovable();
	mv.Pos = new Point(5, 5);
	assert.deepEqual(
		[mv.getMostLikelyPosition().x, mv.getMostLikelyPosition().y],
		[5, 5],
		"no path → Pos (:29–31)",
	);
	mv.path = [
		{ point: new Point(0, 0), orient: 0 }, // halfway (len/2 = 1) node zero
		{ point: new Point(0, 0), orient: 0 },
	];
	mv.currentStep = 0;
	mv.Destination = new Point(99, 88);
	assert.deepEqual(
		[mv.getMostLikelyPosition().x, mv.getMostLikelyPosition().y],
		[99, 88],
		"zero node → Destination (:40)",
	);
	mv.path = [
		{ point: new Point(10, 10), orient: 0 },
		{ point: new Point(20, 20), orient: 0 },
		{ point: new Point(40, 40), orient: 0 }, // halfway index 1
	];
	assert.deepEqual(
		[mv.getMostLikelyPosition().x, mv.getMostLikelyPosition().y],
		[28, 26],
		"node.point + Point(8,6) (:38)",
	);
});

test("SetStance: death gate, invalid→AWAKE, conjure release, attack ladder, armor sound (:49–93)", () => {
	const mk = () => {
		const mv = mkMovable();
		mv.getInternalFlag = () => mv.InternalFlags ?? 0;
		mv.setStanceDirect = (s) => {
			mv.StanceID = s;
			mv.stances.push(s);
		};
		mv.stances = [];
		return mv;
	};

	// dead actor refuses stance changes (but TWITCH→TWITCH passes)
	const dead = mk();
	mvStance(dead, IE_ANI.DIE);
	dead.InternalFlags = IF.REALLYDIED;
	dead.setStance(IE_ANI.AWAKE);
	assert.equal(dead.StanceID, IE_ANI.DIE, ":51–57 death override refused");
	assert.deepEqual(dead.stances, [], "no stance change applied");
	dead.setStance(IE_ANI.TWITCH);
	assert.equal(dead.StanceID, IE_ANI.TWITCH, "TWITCH target allowed (:51 condition)");

	// invalid stance id → AWAKE
	const bad = mk();
	bad.setStance(MAX_ANIMS);
	assert.deepEqual(bad.stances, [IE_ANI.AWAKE], ":59–63");

	// conjure → casting sound released when changing stance
	const conj = mk();
	conj.castingSound = { stop: () => conj.sounds.push("cast-stop") };
	conj.StanceID = IE_ANI.CONJURE;
	conj.setStance(IE_ANI.AWAKE);
	assert.deepEqual(conj.sounds, ["cast-stop", "armor"], ":65–70 + actor tail :90–92");
	const same = mk();
	same.castingSound = { stop: () => same.sounds.push("cast-stop") };
	same.StanceID = IE_ANI.CONJURE;
	same.setStance(IE_ANI.CONJURE);
	assert.deepEqual(same.sounds, ["armor"], "same stance keeps the sound (:65)");

	// random attack ladder from AttackMovements chances
	const atk = mk();
	atk.AttackMovements = [30, 40, 30];
	atk.svc = () => ({ rand: () => 25 });
	atk.setStance(IE_ANI.ATTACK);
	assert.equal(atk.StanceID, IE_ANI.ATTACK_BACKSLASH, ":76–78 (<30)");
	atk.svc = () => ({ rand: () => 55 });
	atk.StanceID = IE_ANI.STAND;
	atk.setStance(IE_ANI.ATTACK);
	assert.equal(atk.StanceID, IE_ANI.ATTACK_SLASH, ":79–80 (<70)");
	atk.svc = () => ({ rand: () => 95 });
	atk.StanceID = IE_ANI.STAND;
	atk.setStance(IE_ANI.ATTACK);
	assert.equal(atk.StanceID, IE_ANI.ATTACK_JAB, ":81–82 else");

	// non-actors never play the armor sound
	const door = mkMovable(ScriptableType.ST_DOOR);
	door.setStanceDirect = (s) => (door.StanceID = s);
	door.setStance(IE_ANI.STAND);
	assert.deepEqual(door.sounds, [], ":88–92 caster-only");
});

function mvStance(mv, s) {
	mv.StanceID = s;
}

test("SetOrientation: slow defers facing; actors only announce changes (:95–105)", () => {
	const mv = mkMovable();
	mv.setOrientation(Orient.E, true);
	assert.equal(mv.NewOrientation, Orient.E, ":96");
	assert.equal(mv.Orientation, Orient.S, "slow keeps old facing (:102–104)");
	assert.deepEqual(mv.sounds, ["armor"], "change announced (:97–101)");
	mv.setOrientation(Orient.E, true);
	assert.deepEqual(mv.sounds, ["armor", "armor"], "slow re-announces until applied (:97)");
	mv.setOrientation(Orient.N, false);
	assert.equal(mv.Orientation, Orient.N, "not slow applies immediately (:103)");
	assert.deepEqual(mv.sounds, ["armor", "armor", "armor"], "S→N announced (:97)");
	const door = mkMovable(ScriptableType.ST_DOOR);
	door.setOrientation(Orient.W, false);
	assert.equal(door.Orientation, Orient.W);
	assert.deepEqual(door.sounds, [], "ST_ACTOR gate (:98)");
});

test("~Movable / cancelPathRequest: pending request cancelled once (:164–169)", () => {
	const cancels = [];
	const scheduler = {
		requestPath: () => 42,
		cancelPath: (id) => cancels.push(id),
	};
	const area = { getPathFinderScheduler: () => scheduler, game: {} };
	const mv = mkMovable();
	mv.getCurrentArea = () => area;
	mv.scheduleFindPath(FindPathRequestType.WalkTo, new Point(0, 0), new Point(10, 0), 0);
	assert.equal(mv.pathRequestId, 42, "request filed (:695)");
	mv.dispose();
	assert.deepEqual(cancels, [42], ":165–168 cancel");
	mv.dispose();
	assert.deepEqual(cancels, [42], "no request → no cancel (:165 IsNull)");
});

test("ScheduleFindPath: flags, repath privilege, state, cancel-first (:644–697)", () => {
	const filed = [];
	const cancels = [];
	const scheduler = {
		requestPath: (r) => {
			filed.push(r);
			return filed.length;
		},
		cancelPath: (id) => cancels.push(id),
	};
	const area = { getPathFinderScheduler: () => scheduler, game: {} };
	const mv = mkMovable();
	mv.getCurrentArea = () => area;
	mv.getScriptName = () => "pc1";
	mv.getSpeed = () => 9;
	mv.circleSize = 24;
	mv.SMPos = { x: 100, y: 200 };
	mv.blocksSearchMap = () => true;
	mv.validTarget = (flag) => flag === GA.CAN_BUMP;

	mv.scheduleFindPath(
		FindPathRequestType.WalkTo,
		new Point(1, 2),
		new Point(30, 40),
		5,
		null,
		PF.BACKAWAY,
	);
	const r = filed[0];
	assert.equal(r.requestType, FindPathRequestType.WalkTo);
	assert.equal(r.pathfindingFlags, PF.SIGHT | PF.BACKAWAY | PF.ACTORS_ARE_BLOCKING, ":659–662");
	assert.equal(r.canRePathIgnoringActors, true, ":660 CAN_BUMP privilege");
	assert.equal(r.selfBumpable, false, ":653 ONLY_BUMPABLE false → token contributed");
	assert.equal(r.actorSpeed, 9, ":654 actor speed read now (:652 comment)");
	assert.equal(r.minDistance, 5);
	assert.equal(mv.movementState, MovementState.FindPathScheduled, ":692");
	assert.equal(cancels.length, 0, "nothing pending → no cancel (:646 IsNull)");
	mv.scheduleFindPath(FindPathRequestType.AddWaypoint, new Point(30, 40), new Point(60, 40), 0);
	assert.deepEqual(cancels, [1], "the pending request is cancelled before filing (:646–649)");
	assert.equal(filed[1].pathfindingFlags, PF.SIGHT, "waypoint: no ACTORS_ARE_BLOCKING (:659)");
	assert.equal(filed[1].canRePathIgnoringActors, false, "repath privilege only for WalkTo (:660)");

	// no map at all: upstream always has area; JS resolves an empty path
	const orphan = mkMovable();
	orphan.validTarget = () => false;
	orphan.blocksSearchMap = () => false;
	orphan.getCurrentArea = () => null;
	orphan.getScriptName = () => "orphan";
	orphan.onPathCalculated = (path) => orphan.paths.push(path);
	orphan.paths = [];
	orphan.scheduleFindPath(FindPathRequestType.WalkTo, new Point(0, 0), new Point(5, 5), 0);
	assert.deepEqual(orphan.paths, [[]], "logged fallback keeps the loop alive");
	assert.equal(orphan.movementState, MovementState.FindPathScheduled);
});

test("BumpBack: passable, self-blocked, re-block + give-up law (:270–309)", () => {
	const mkArea = (blocked, actorAt) => {
		const calls = [];
		return {
			calls,
			clearSearchMapFor: (a) => calls.push("clear"),
			blockSearchMapFor: (a) => calls.push("block"),
			getBlocked: () => blocked,
			getActorAt: () => actorAt ?? null,
		};
	};

	const mkBumper = (blocked, selfBlocked, ea = 10) => {
		const mv = mkMovable();
		mv.getStat = (stat) => (stat === IE.IE_EA ? ea : 0);
		mv.circleSize = 4;
		mv.Pos = new Point(50, 50);
		mv.oldPos = new Point(20, 20);
		mv.Destination = new Point(60, 60);
		mv.bumped = true;
		mv.bumpBackTries = 0;
		mv.moveTo = (p) => {
			mv.Pos = p;
			mv.moves.push([p.x, p.y]);
		};
		mv.moves = [];
		mv.clearPath = (reset) => mv.moves.push(`clearPath:${reset}`);
		const area = mkArea(blocked, selfBlocked ? mv : null);
		mv.getCurrentArea = () => area;
		mv.area = area;
		return mv;
	};

	// spot free again → un-bump
	const free = mkBumper(PATH_MAP_FLAGS.PASSABLE, false);
	free.bumpBack();
	assert.deepEqual(free.moves, [[20, 20]], ":275–280 MoveTo(oldPos)");
	assert.equal(free.bumped, false);
	assert.equal(free.bumpBackTries, 0);

	// blocked, but the blocker IS this actor → move back anyway (:283–288)
	const self = mkBumper(PATH_MAP_FLAGS.ACTOR, true);
	self.bumpBack();
	assert.deepEqual(self.moves, [[20, 20]], "self-blocking un-bumps");

	// blocked by someone else → re-block and try
	const stuck = mkBumper(PATH_MAP_FLAGS.NO_SEE, false);
	stuck.bumpBack();
	assert.deepEqual(stuck.moves, [], "no move");
	assert.deepEqual(stuck.area.calls, ["clear", "block"], ":291 re-block");
	assert.equal(stuck.bumpBackTries, 1);

	// EA above GOODCUTOFF never increments (:292)
	const high = mkBumper(PATH_MAP_FLAGS.NO_SEE, false, IE.EA_GOODCUTOFF + 1);
	high.bumpBack();
	assert.equal(high.bumpBackTries, 0, ":292 EA_GOODCUTOFF gate");

	// tries exhausted within the circle radius → oldPos snaps; dest nearby → clearPath
	const done = mkBumper(PATH_MAP_FLAGS.NO_SEE, false);
	done.bumpBackTries = 16; // MAX_BUMP_BACK_TRIES
	done.Destination = new Point(51, 51); // < circleSize*32 = 128 away
	done.bumpBack();
	assert.equal(done.oldPos.x, 50, ":295–298 oldPos = Pos");
	assert.equal(done.bumped, false);
	assert.equal(done.bumpBackTries, 0);
	assert.deepEqual(done.moves, ["clearPath:true"], ":303–304 abandon near destination");

	// tries exhausted but far from destination → snap without clearing
	const far = mkBumper(PATH_MAP_FLAGS.NO_SEE, false);
	far.bumpBackTries = 16;
	far.Destination = new Point(300, 300);
	far.bumpBack();
	assert.equal(far.oldPos.x, 50);
	assert.deepEqual(far.moves, [], "still walking; path kept (:303 gate)");

	// non-actor → logged refusal (rule-12 addition; upstream :271 silent)
	const door = mkMovable(ScriptableType.ST_DOOR);
	assert.doesNotThrow(() => door.bumpBack());
});

test("Scriptable SetScript: dead-not-reset for running, NONE inert, ai level gate (:120–138)", () => {
	const mk = () => {
		const holder = {
			scripts: [],
			createScript: (name, sc, idx, ai) => {
				holder.scripts.push({ name, idx, ai });
				return { name, running: true, dead: false, dispose: () => {} };
			},
		};
		const sv = new ScriptableStub(holder);
		return { sv, holder };
	};
	function ScriptableStub(holder) {
		const s = Object.create(Scriptable.prototype);
		s.Scripts = [];
		s.services = { useAsLibrary: false, scriptRuntime: holder };
		return s;
	}

	const { sv, holder } = mk();
	sv.setScript("sc1", 0, false);
	assert.deepEqual(holder.scripts, [{ name: "sc1", idx: 0, ai: false }]);

	// replacing a RUNNING script marks it dead, keeps the slot, then reassigns
	const old = sv.Scripts[0];
	sv.setScript("sc2", 0, false);
	assert.equal(old.dead, true, ":126–127 running → dead");
	assert.equal(holder.scripts.length, 2);
	assert.equal(sv.Scripts[0].name, "sc2");

	// a non-running script is disposed and the slot cleared (:128–131)
	const sv2 = ScriptableStub({
		createScript: () => ({ name: "x", running: false, dead: false, dispose: () => {} }),
	});
	const stale = {
		running: false,
		dead: false,
		disposed: false,
		dispose: () => (stale.disposed = true),
	};
	sv2.Scripts[1] = stale;
	sv2.setScript("", 1, false); // empty name + library off → slot stays reset
	assert.equal(stale.disposed, true);
	assert.equal(sv2.Scripts[1], null, ":131 reset");

	// NONE is inert unless library mode (:133–135); reset leaves the slot null
	const sv3 = ScriptableStub(holder);
	sv3.setScript("NONE", 2, false);
	assert.equal(sv3.Scripts[2], null, "NONE not loaded (:136)");
	const sv4 = ScriptableStub(holder);
	sv4.services.useAsLibrary = true;
	sv4.setScript("NONE", 2, false);
	assert.equal(holder.scripts.at(-1).idx, 2, "library mode loads NONE");

	// ai flag only honored at AI_SCRIPT_LEVEL (=4, GameScript.h:340) (:135)
	const sv5 = ScriptableStub(holder);
	sv5.setScript("sc3", 1, true);
	assert.equal(holder.scripts.at(-1).ai, false, ":135 idx!=AI → ai=false");
	const sv6 = ScriptableStub(holder);
	sv6.setScript("sc4", AI_SCRIPT_LEVEL, true);
	assert.equal(holder.scripts.at(-1).ai, true, "AI_SCRIPT_LEVEL arms the AI script");
});
