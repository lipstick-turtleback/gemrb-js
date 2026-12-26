// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { objectLinks } from "../src/core/GameScript/ScriptLinks.js";
import {
	Actor,
	EffectQueue,
	FX_DURATION,
	GA,
	GFFlags,
	GroupType,
	getActorObject,
	getGroup,
	getHPPercent,
	getMyTarget,
	IE,
	isInObjectRect,
	Matching,
	Point,
	Region,
	Scriptable,
	ScriptableType,
	Targets,
	xthNearestDoor,
	xthNearestMyGroupOfType,
	xthNearestOf,
} from "../src/index.js";

function captureLogs(fn) {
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
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

// A stub area must point to itself like GemRB's real Map (Map.cpp:201);
// SetMap guards on GetCurrentArea (Scriptable.cpp:102–106).
const stubMap = (o = {}) => {
	o.getCurrentArea = () => o;
	return o;
};

const { ST_ACTOR, ST_ANY, ST_CONTAINER, ST_DOOR, ST_PROXIMITY, ST_TRIGGER } = ScriptableType;
const anyoneTrigger = { objectParameter: null, flags: 8 };
const ids = (...objectFields) => ({ objectFields });
const named = (objectName) => ({ objectName });
const filter = (...objectFilters) => ({ objectFilters });
const entry = (target, distance = 0) => ({ actor: target, distance });
const actor = (name, x, ea = IE.EA_ENEMY, services = {}) => {
	const a = new Actor(services);
	a.setScriptName(name);
	a.setPos(new Point(x, 0));
	a.setBase(IE.IE_EA, ea);
	a.setBase(IE.IE_VISUALRANGE, 28);
	return a;
};

function scene(actors, { doors = [], containers = [], infoPoints = [], los = () => true } = {}) {
	const byName = (list, name) =>
		list.findLast((e) => e.getScriptName().toLowerCase() === name.toLowerCase());
	const tileMap = {
		getDoor: (name) => byName(doors, name),
		getContainer: (name) => byName(containers, name),
		getInfoPoint: (name) => byName(infoPoints, name),
		getDoors: () => doors,
	};
	const map = {
		getActor: (nameOrIndex, flags) =>
			typeof nameOrIndex === "number"
				? actors[nameOrIndex]
				: byName(
						actors.filter((a) => a.validTarget(flags)),
						nameOrIndex,
					),
		getActorCount: () => actors.length,
		getActorByGlobalID: (id) => actors.find((a) => a.getGlobalID() === id),
		getScriptableByGlobalID: (id) =>
			[...doors, ...containers, ...infoPoints].find((e) => e.getGlobalID() === id) ?? map,
		getScriptRef: () => "ar0001",
		getTileMap: () => tileMap,
		isVisibleLOS: los,
		getCurrentArea: () => map,
	};
	const game = {
		gameTime: 123,
		getMap: (ref, load) => {
			assert.equal(ref, "ar0001");
			assert.equal(load, false);
			return map;
		},
		getActorByGlobalID: map.getActorByGlobalID,
		getGlobalActorByGlobalID: () => null,
		findPC: () => null,
		findNPC: () => null,
	};
	for (const s of [...actors, ...doors, ...containers, ...infoPoints]) s.setMap(map);
	return { map, tileMap, game };
}

function scriptable(type, name, x = 0) {
	const s = new Scriptable(type);
	s.setScriptName(name);
	s.setPos(new Point(x, 0));
	return s;
}

function targets(...entries) {
	const result = new Targets();
	for (const { actor, distance } of entries) result.AddTarget(actor, distance, 0);
	return result;
}

test("additional object rects support disabled, radial and half-open forms, with IWD2 origin gate", () => {
	const pos = new Point(3, 4);
	assert.equal(isInObjectRect(pos, new Region(9, 9, 1, 1), false, false), true);
	assert.equal(isInObjectRect(pos, new Region(-1, 0, 1, 1), true, true), true);
	assert.equal(isInObjectRect(pos, new Region(1, -1, 1, 1), true, true), true);
	assert.equal(isInObjectRect(pos, new Region(1, 1, 0, 1), true, true), true);
	assert.equal(isInObjectRect(pos, new Region(0, 0, 5, -1), true, true), true);
	assert.equal(isInObjectRect(pos, new Region(0, 0, 4, -1), true, false), false);
	assert.equal(isInObjectRect(pos, new Region(2, 3, 5, 5), true, true), false);
	assert.equal(isInObjectRect(pos, new Region(2, 3, 5, 5), true, false), true);
	assert.equal(isInObjectRect(pos, new Region(2, 3, 1, 5), true, false), false);
});

test("no operand sorts all actors with the sender first, and ANYONE pops the first result", () => {
	const sender = actor("sender", 0);
	const a = actor("a", 0);
	const b = actor("b", 0);
	const { map, game } = scene([sender, a, b]);
	const m = new Matching({ game });
	assert.deepEqual(m.getAllObjects(map, sender, null).objects, [entry(sender), entry(b), entry(a)]);
	assert.deepEqual(m.getAllObjects(map, sender, anyoneTrigger).objects, [entry(b), entry(a)]);
	const action = { objects: [null, null], flags: 0x2000 };
	assert.equal(m.getScriptableFromObject(sender, action), b);
	assert.equal(m.getObjectCount(sender, null), 0);
	assert.equal(m.getObjectCount(sender, anyoneTrigger), 2);

	sender.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	assert.deepEqual(m.getAllObjects(map, sender, anyoneTrigger, GA.NO_DEAD).objects, [entry(a)]);
});

test("named selection ignores IDS and prefers actors, then doors, containers and infopoints", () => {
	const sender = actor("sender", 0);
	const dead = actor("shared", 4);
	dead.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	const door = scriptable(ST_DOOR, "shared");
	const container = scriptable(ST_CONTAINER, "shared");
	const info = scriptable(ST_TRIGGER, "shared");
	const { map, game } = scene([sender, dead], {
		doors: [door],
		containers: [container],
		infoPoints: [info],
	});
	const m = new Matching({
		game,
		idTargets: [() => assert.fail("IDS must not run on a named lookup")],
	});
	const object = { ...named("shared"), ...ids(1) };
	assert.equal(m.getScriptableFromObject(sender, object), dead);
	assert.equal(m.getScriptableFromObject(sender, object, GA.NO_DEAD), door);
	assert.equal(
		m.getScriptableFromObject2(sender, { objects: [null, object, named("sender")] }),
		sender,
	);
	assert.equal(m.getAllObjects(map, sender, named("missing")), null);

	const tileMap = map.getTileMap();
	tileMap.getDoor = () => null;
	assert.equal(getActorObject(tileMap, "shared"), container);
	tileMap.getContainer = () => null;
	assert.equal(getActorObject(tileMap, "shared"), info);
});

test("named globals fall back to PCs then NPCs even when the sender has no map", () => {
	const sender = actor("sender", 0);
	const pc = actor("party", 0);
	const npc = actor("global", 0);
	const m = new Matching({
		game: {
			findPC: (name) => (name === "party" ? pc : null),
			findNPC: (name) => (name === "global" ? npc : null),
		},
	});
	assert.equal(m.getScriptableFromObject(sender, named("party")), pc);
	assert.equal(m.getScriptableFromObject(sender, named("global")), npc);
	assert.equal(m.getScriptableFromObject(sender, named("absent")), null);
	assert.equal(m.getScriptableFromObject(sender, null), null);
});

test("internal ID selectors check local actors, non-actor scriptables and global actors in order", () => {
	const sender = actor("sender", 0);
	const local = actor("local", 500);
	const global = actor("global", 0);
	global.globalID = 0xffffffff;
	const door = scriptable(ST_DOOR, "door");
	const { map, game } = scene([sender, local], { doors: [door] });
	game.getGlobalActorByGlobalID = (id) => (id === global.getGlobalID() ? global : null);
	const m = new Matching({ game });
	assert.equal(m.getScriptableFromObject(sender, ids(-1, local.getGlobalID())), local);
	assert.equal(m.getScriptableFromObject(sender, ids(-1, door.getGlobalID())), door);
	assert.equal(m.getScriptableFromObject(sender, ids(-1, -1)), global);
	assert.equal(m.getScriptableFromObject(sender, ids(-1, 999)), null);
	local.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	assert.equal(m.getAllObjects(map, sender, ids(-1, local.getGlobalID()), GA.NO_DEAD).Count(), 0);
});

test("IDS qualifiers scan in reverse order, exclude self except in PST and prune unnamed dead actors", () => {
	const sender = actor("sender", 0);
	const first = actor("first", 6);
	const second = actor("second", -6);
	const dead = actor("dead", 5);
	const mismatch = actor("mismatch", 4, IE.EA_PC);
	dead.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	const { map, game } = scene([sender, first, second, dead, mismatch]);
	const idTargets = [(a, value) => a.getStat(IE.IE_EA) === value];
	const m = new Matching({ game, idTargets });
	assert.deepEqual(m.getAllObjects(map, sender, ids(IE.EA_ENEMY)).objects, [
		entry(second, 36),
		entry(first, 36),
	]);
	assert.equal(m.getAllObjects(map, sender, ids(0)).Count(), 0);
	const pst = new Matching({ game, idTargets, hasFeature: (f) => f === GFFlags.AREA_OVERRIDE });
	assert.equal(pst.getScriptableFromObject(sender, ids(IE.EA_ENEMY)), sender);
});

test("IDS targeting applies invisibility, range, searchmap LOS and Protection:Creature in order", () => {
	const sender = actor("sender", 0, IE.EA_PC);
	const seen = actor("seen", 32);
	const hidden = actor("hidden", 16, IE.EA_ENEMY, {
		isInvisibleTo: (target, checker, flags) => {
			assert.equal(target, hidden);
			assert.equal(checker, sender);
			assert.equal(flags, 5);
			return true;
		},
	});
	const far = actor("far", 600);
	const blocked = actor("blocked", 64);
	const protectedActor = actor("protected", 80);
	const visited = [];
	const { map, game } = scene([sender, seen, hidden, far, blocked, protectedActor], {
		los: (from, to) => {
			assert.equal(from, sender.SMPos);
			visited.push(to);
			return to !== blocked.SMPos;
		},
	});
	const queue = new EffectQueue({
		resolveEffect: ({ name }) => (name === "Protection:Creature" ? 100 : -1),
	});
	protectedActor.fxqueue = queue;
	// Matching.cpp:126–135 — the CLASS slot of the protection loop asks the sender
	// itself (source->GetActiveClass()), not an injected seam (r1487).
	queue.addEffect(queue.createEffect(100, 9, 5, FX_DURATION.INSTANT_LIMITED));
	const m = new Matching({ game, idTargets: [() => true] });
	// a sender of another class is not protected from: the protected actor stays
	sender.setBase(IE.IE_CLASS, 3);
	assert.deepEqual(
		m
			.getAllObjects(map, sender, ids(1))
			.objects.map((e) => e.actor.getScriptName())
			.sort(),
		["protected", "seen"],
	);
	// the sender's own active class matches the effect pair → the target is vetoed
	sender.setBase(IE.IE_CLASS, 9);
	assert.deepEqual(m.getAllObjects(map, sender, ids(1)).objects, [entry(seen, 1024)]);
	assert.deepEqual(visited.slice(-3), [protectedActor.SMPos, blocked.SMPos, seen.SMPos]);
	assert.deepEqual(m.getAllObjects(map, sender, ids(1), GA.DETECT).objects, [
		entry(hidden, 256),
		entry(seen, 1024),
	]);

	// a leftover `getActiveClass` option is not consulted (r1487 removed the seam)
	sender.setBase(IE.IE_CLASS, 3);
	const leftover = new Matching({ game, idTargets: [() => true], getActiveClass: () => 9 });
	assert.equal(
		leftover
			.getAllObjects(map, sender, ids(1))
			.objects.map((e) => e.actor.getScriptName())
			.sort()
			.join(","),
		"protected,seen",
	);

	const nonActor = scriptable(ST_TRIGGER, "trigger");
	nonActor.setMap(map);
	assert.equal(m.getAllObjects(map, nonActor, ids(1)).Count(), 6);
});

test("an enabled positive-area object rect replaces visual range and filters final endpoints", () => {
	const sender = actor("sender", 0);
	const far = actor("far", 600);
	const { map, game } = scene([sender, far]);
	const rect = new Region(550, 0, 80, 10);
	const m = new Matching({ game, idTargets: [() => true], hasAdditionalRect: true });
	assert.equal(m.getScriptableFromObject(sender, { ...ids(1), objectRect: rect }), far);
	assert.equal(m.getAllObjects(map, sender, { ...named("sender"), objectRect: rect }).Count(), 0);
	assert.equal(
		m
			.getAllObjects(map, sender, { ...named("sender"), objectRect: new Region(600, 0, 5, -1) })
			.Count(),
		1,
	);
	assert.equal(
		m.matchActor(sender, sender.getGlobalID(), { objectRect: new Region(600, 0, 5, -1) }),
		false,
	);
});

test("filter-only selectors start empty, skip unknown filters and stop on zero or an empty result", () => {
	const sender = actor("sender", 0);
	const { map, game } = scene([sender]);
	const warnings = [];
	const calls = [];
	const objects = {
		2: (source, list, flags) => {
			assert.equal(list.Count(), 0);
			assert.equal(flags, GA.NO_DEAD);
			list.AddTarget(source, 0, flags);
			calls.push(2);
			return list;
		},
		3: (_source, list) => {
			list.Clear();
			calls.push(3);
			return list;
		},
	};
	const m = new Matching({
		game,
		objects,
		hasFeature: (f) => f === GFFlags.RULES_3ED,
		warn: (msg) => warnings.push(msg),
		getObjectFilterName: () => "Unknown",
	});
	assert.deepEqual(
		m.getAllObjects(map, sender, filter(-2, 9, 2, 0, 3), GA.NO_HIDDEN | GA.NO_DEAD).objects,
		[entry(sender)],
	);
	assert.deepEqual(warnings, ["Unknown object filter: 9 Unknown"]);
	assert.deepEqual(calls, [2]);
	assert.equal(m.getAllObjects(map, sender, filter(3, 2)), null);
	assert.deepEqual(calls, [2, 3]);
});

test("an unsupported nonzero IDS field counts as filtered and warns", () => {
	const sender = actor("sender", 0);
	const near = actor("near", 16);
	const { map, game } = scene([sender, near]);
	const warnings = [];
	const m = new Matching({ game, objectIDSCount: 2, warn: (msg) => warnings.push(msg) });
	assert.equal(m.getAllObjects(map, sender, ids(0, 1)).GetTarget(0, ST_ACTOR), near);
	assert.deepEqual(warnings, ["Unimplemented IDS targeting opcode: 1"]);
	assert.equal(m.getAllObjects(map, sender, ids(0, 0, 1)).Count(), 0);
});

test("MatchActor seeds only an IDS or name match and searches a filter's whole output", () => {
	const sender = actor("sender", 0);
	const other = actor("Other", 32);
	const { game } = scene([sender, other]);
	const m = new Matching({
		game,
		idTargets: [(a, ea) => a.getStat(IE.IE_EA) === ea],
		objects: {
			1: (_sender, list) => {
				assert.equal(list.Count(), 1);
				return list;
			},
			2: (source, list) => {
				assert.equal(list.Count(), 0);
				list.AddTarget(source, 0, 0);
				list.AddTarget(other, 1, 0);
				return list;
			},
		},
	});
	const id = other.getGlobalID();
	assert.equal(m.matchActor(null, id, null), false);
	assert.equal(m.matchActor(sender, id + 1, null), false);
	assert.equal(m.matchActor(sender, id, null), true);
	assert.equal(
		m.matchActor(sender, id, { ...named("OTHER"), ...ids(IE.EA_PC), ...filter(1) }),
		true,
	);
	assert.equal(m.matchActor(sender, id, named("wrong")), false);
	assert.equal(m.matchActor(sender, id, { ...ids(IE.EA_ENEMY), ...filter(1) }), true);
	assert.equal(m.matchActor(sender, id, ids(IE.EA_PC)), false);
	assert.equal(m.matchActor(sender, id, filter(2)), true);
	// Matching.cpp:428 asserts the -1 slot never reaches here; NDEBUG builds fall
	// through to DoObjectFiltering, which skips negative filters (:76). The port
	// logs the assert instead of aborting (r1499).
	const negative = captureLogs(() => m.matchActor(sender, id, filter(-1)));
	assert.equal(negative.result, false);
	assert.ok(
		negative.lines.some((line) => line.includes("global-ID object filter")),
		"the debug assert is logged",
	);
});

test("blocking actions retain filtered actors and refuse invalid or gone targets without reacquiring", () => {
	const sender = actor("sender", 0);
	const a = actor("a", 32);
	const b = actor("b", 48);
	const actors = [sender, a, b];
	const { game } = scene(actors);
	let next = a;
	const m = new Matching({
		game,
		objects: {
			1: (_sender, list) => {
				list.AddTarget(next, 0, 0);
				return list;
			},
		},
	});
	assert.equal(m.getStoredActorFromObject(sender, named("a")), a);
	assert.equal(sender.CurrentActionTarget, 0);
	const action = { objects: [null, filter(1)] };
	assert.equal(m.getStoredActorFromObject(sender, action), a);
	assert.equal(sender.CurrentActionTarget, a.getGlobalID());
	next = b;
	assert.equal(m.getStoredActorFromObject(sender, action), a);
	a.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	assert.equal(m.getStoredActorFromObject(sender, action, GA.NO_DEAD), null);
	actors.splice(1, 1);
	assert.equal(m.getStoredActorFromObject(sender, action), null);
});

test("object count includes scriptables, while level count sums modified actor levels", () => {
	const sender = actor("sender", 0);
	const other = actor("other", 32);
	const door = scriptable(ST_DOOR, "door");
	const { game } = scene([sender, other], { doors: [door] });
	const m = new Matching({
		game,
		getXPLevel: (a, modified) => {
			assert.equal(modified, true);
			return a === sender ? 2 : 3;
		},
	});
	assert.equal(m.getObjectCount(sender, { objectParameter: named("door") }), 1);
	assert.equal(m.getObjectLevelCount(sender, { objectParameter: named("door") }), 0);
	assert.equal(m.getObjectLevelCount(sender, { objectParameter: null }), 0);
	assert.equal(m.getObjectLevelCount(sender, anyoneTrigger), 3);
});

test("GetMyTarget replaces its input using the explicit actor or sender and LastTarget", () => {
	const sender = actor("sender", 0);
	const other = actor("other", 32);
	scene([sender, other]);
	sender.objects.LastTarget = other.getGlobalID();
	other.objects.LastTarget = sender.getGlobalID();
	assert.deepEqual(getMyTarget(sender, null, targets(entry(sender)), 0).objects, [entry(other)]);
	assert.deepEqual(getMyTarget(sender, other, targets(entry(other)), 0).objects, [entry(sender)]);
	assert.equal(
		getMyTarget(scriptable(ST_TRIGGER, "trigger"), null, targets(entry(other)), 0).Count(),
		0,
	);
});

test("ranked door and actor selectors return a single zero-distance entry", () => {
	const origin = actor("origin", 0);
	const near = scriptable(ST_DOOR, "near", 16);
	const far = scriptable(ST_DOOR, "far", 64);
	scene([origin], { doors: [far, near] });
	assert.equal(xthNearestDoor(targets(), 0).Count(), 0);
	assert.deepEqual(xthNearestDoor(targets(entry(origin)), 1).objects, [entry(far)]);
	assert.equal(xthNearestDoor(targets(entry(origin)), 2).Count(), 0);
	assert.equal(xthNearestDoor(targets(entry(origin)), 3).Count(), 0);
	const a = actor("a", 16);
	const b = actor("b", 32);
	const initial = () => targets(entry(a, 16), entry(b, 32), entry(near, 48));
	assert.deepEqual(xthNearestOf(initial(), 1, 0).objects, [entry(b)]);
	assert.deepEqual(xthNearestOf(initial(), -1, 0).objects, [entry(b)]);
	assert.equal(xthNearestOf(targets(entry(near)), -1, 0).Count(), 0);
	assert.equal(xthNearestOf(initial(), 2, 0).Count(), 0);
});

test("group selectors use IE_SPECIFIC and classify allegiance cutoff values inclusively", () => {
	const origin = actor("origin", 0, IE.EA_GOODCUTOFF);
	const a = actor("a", 16, IE.EA_EVILCUTOFF);
	const b = actor("b", 32, IE.EA_NOTEVIL);
	const door = scriptable(ST_DOOR, "door");
	origin.setBase(IE.IE_SPECIFIC, 4);
	b.setBase(IE.IE_SPECIFIC, 4);
	assert.equal(getGroup(origin), GroupType.PC);
	assert.equal(getGroup(a), GroupType.Enemy);
	assert.equal(getGroup(b), GroupType.Neutral);
	assert.deepEqual(
		xthNearestMyGroupOfType(origin, targets(entry(a, 1), entry(door, 2), entry(b, 3)), 0, 0)
			.objects,
		[entry(b)],
	);
	assert.equal(xthNearestMyGroupOfType(door, targets(entry(a)), 0, 0).Count(), 0);
	assert.equal(
		xthNearestMyGroupOfType(origin, targets(entry(door)), 0, 0).GetTarget(0, ST_ANY),
		door,
	);
});

test("ClosestEnemySummoned selects the last scheduled summon, including neutral ones", () => {
	const pc = actor("pc", 0, IE.EA_PC);
	const enemy = actor("enemy", 0, IE.EA_ENEMY);
	const near = actor("near", 16);
	const neutral = actor("neutral", 32, IE.EA_NOTEVIL);
	const unscheduled = actor("unscheduled", 48, IE.EA_ENEMY, {
		schedule: (_actor, time, check) => {
			assert.equal(time, 123);
			assert.equal(check, true);
			return false;
		},
	});
	const ordinary = actor("ordinary", 64, IE.EA_PC);
	for (const a of [near, neutral, unscheduled]) a.setBase(IE.IE_SEX, IE.SEX_SUMMON);
	const { game } = scene([pc, enemy, near, neutral, unscheduled, ordinary]);
	const m = new Matching({ game });
	const initial = () =>
		targets(entry(near, 1), entry(neutral, 2), entry(unscheduled, 3), entry(ordinary, 4));
	assert.deepEqual(m.closestEnemySummoned(pc, initial(), 0).objects, [entry(neutral)]);
	assert.deepEqual(m.closestEnemySummoned(enemy, initial(), 0).objects, [entry(neutral)]);
	assert.equal(m.closestEnemySummoned(neutral, initial(), 0).Count(), 0);
	const door = scriptable(ST_DOOR, "door");
	assert.equal(m.closestEnemySummoned(door, initial(), 0).Count(), 0);
	assert.equal(m.closestEnemySummoned(pc, targets(entry(door)), 0).Count(), 1);
});

test("XthNearestEnemyOfType uses strict cutoffs and excludes unscheduled candidates", () => {
	const pc = actor("pc", 0, IE.EA_PC);
	const enemy = actor("enemy", 0, IE.EA_ENEMY);
	const goodCutoff = actor("goodCutoff", 16, IE.EA_GOODCUTOFF);
	const evilCutoff = actor("evilCutoff", 32, IE.EA_EVILCUTOFF);
	const unscheduled = actor("unscheduled", 48, IE.EA_ENEMY, { schedule: () => false });
	const door = scriptable(ST_DOOR, "door");
	const { game } = scene([pc, enemy, goodCutoff, evilCutoff, unscheduled]);
	const m = new Matching({ game });
	const initial = () =>
		targets(
			entry(goodCutoff, 1),
			entry(evilCutoff, 2),
			entry(unscheduled, 3),
			entry(door, 4),
			entry(pc, 5),
			entry(enemy, 6),
		);
	assert.deepEqual(m.xthNearestEnemyOfType(pc, initial(), 0, 0).objects, [entry(enemy)]);
	assert.deepEqual(m.xthNearestEnemyOfType(enemy, initial(), 0, 0).objects, [entry(pc)]);
	assert.equal(m.xthNearestEnemyOfType(pc, initial(), 1, 0).Count(), 0);
	assert.equal(m.xthNearestEnemyOfType(door, initial(), 0, 0).Count(), 0);
	assert.equal(m.xthNearestEnemyOfType(pc, targets(entry(door)), 0, 0).Count(), 1);
});

test("nearest/farthest scan the origin's map and preserve unsigned zero-distance ordering", () => {
	const pc = actor("pc", 0, IE.EA_PC);
	const zero = actor("zero", 0);
	const near = actor("near", 16, IE.EA_EVILCUTOFF);
	const far = actor("far", 32);
	const dead = actor("dead", 48);
	dead.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	const absent = actor("absent", 64, IE.EA_ENEMY, { schedule: () => false });
	const neutral = actor("neutral", 80, IE.EA_NOTEVIL);
	const { game } = scene([pc, zero, near, far, dead, absent, neutral]);
	const m = new Matching({ game });
	const origin = () => targets(entry(pc));
	assert.deepEqual(m.xthNearestEnemyOf(origin(), 0, 0).objects, [entry(zero)]);
	assert.deepEqual(m.xthNearestEnemyOf(origin(), 1, 0).objects, [entry(near)]);
	assert.deepEqual(m.xthNearestEnemyOf(origin(), 0, 0, true).objects, [entry(zero)]);
	assert.deepEqual(m.xthNearestEnemyOf(origin(), 1, 0, true).objects, [entry(far)]);
	assert.equal(m.xthNearestEnemyOf(origin(), 3, 0).Count(), 0);
	assert.equal(m.xthNearestEnemyOf(targets(entry(neutral)), 0, 0).Count(), 0);
	assert.equal(m.xthNearestEnemyOf(targets(), 0, 0).Count(), 0);
});

test("the object table wires farthestenemyof to upstream's (−1, default) and the ordinals to (i, farthest)", () => {
	// Objects.cpp:805–853. FarthestEnemyOf calls XthNearestEnemyOf(parameters, -1, flags) with the
	// default `farthest = false`, so XthNearestOf takes the LAST of an ascending list; Second…
	// Tenth pass 1…9 with `farthest = true`. Reading the first row as (0, true) — the port once
	// did — returns the closest actor instead of the farthest (found-issues SOBJ-1).
	const pc = actor("pc", 0, IE.EA_PC);
	const zero = actor("zero", 0);
	const near = actor("near", 16, IE.EA_EVILCUTOFF);
	const far = actor("far", 32);
	const { game } = scene([pc, zero, near, far]);
	const m = new Matching({ game });
	const handler = (name) => objectLinks.find(([n]) => n === name)[1];
	assert.deepEqual(handler("farthestenemyof")(null, targets(entry(pc)), 0, m).objects, [
		entry(far),
	]);
	assert.deepEqual(handler("secondfarthestenemyof")(null, targets(entry(pc)), 0, m).objects, [
		entry(far),
	]);
	assert.equal(handler("tenthfarthestenemyof")(null, targets(entry(pc)), 0, m).Count(), 0);
	// The plain Farthest is not the same selector: Objects.cpp:795–803 takes the last *target*.
	assert.deepEqual(handler("farthest")(null, targets(entry(pc), entry(far)), 0, m).objects, [
		entry(far),
	]);
});

test("IWD2 nearest-enemy re-enables hidden filtering and clears the origin's true-seeing bit", () => {
	const origin = actor("enemy", 0);
	origin.setBase(IE.IE_MC_FLAGS, IE.MC_SEENPARTY | IE.MC_NO_TALK);
	const hidden = actor("pc", 16, IE.EA_PC, {
		isInvisibleTo: (_actor, checker) => checker === null,
	});
	const { game } = scene([origin, hidden]);
	const m = new Matching({ game, hasFeature: (f) => f === GFFlags.RULES_3ED });
	assert.equal(m.xthNearestEnemyOf(targets(entry(origin)), 0, 0).Count(), 0);
	assert.equal(origin.getBase(IE.IE_MC_FLAGS), IE.MC_NO_TALK);
	assert.equal(origin.getStat(IE.IE_MC_FLAGS), IE.MC_NO_TALK);
});

test("GetHPPercent: base HP over max, truncation, zero arms (GSUtils.cpp:121–136)", () => {
	const a = actor("hp", 0);
	a.setBase(IE.IE_MAXHITPOINTS, 30);
	a.setBase(IE.IE_HITPOINTS, 10);
	assert.equal(getHPPercent(a), 33, "integer truncation of 33.33");
	// reads BASE hitpoints, not Modified
	a.Modified[IE.IE_HITPOINTS] = 1;
	assert.equal(getHPPercent(a), 33, "GetBase, not GetStat, for current HP");
	a.setBase(IE.IE_HITPOINTS, 60);
	assert.equal(getHPPercent(a), 200, "no clamp above 100");
	// zero arms
	a.setBase(IE.IE_HITPOINTS, 0);
	assert.equal(getHPPercent(a), 0, "current HP < 1");
	a.setBase(IE.IE_HITPOINTS, -5);
	assert.equal(getHPPercent(a), 0, "negative current HP");
	a.setBase(IE.IE_HITPOINTS, 10);
	a.setBase(IE.IE_MAXHITPOINTS, 0);
	assert.equal(getHPPercent(a), 0, "maxHP < 1");
	assert.equal(getHPPercent(scriptable(ST_DOOR, "door")), 0, "non-actor");
	assert.equal(getHPPercent(null), 0, "null sender");
});

// ── object selector link wiring (round 551) ─────────────────────────────────

const link = (name) => objectLinks.find(([n]) => n === name)?.[1];

test("objectLinks: alphabetical table, exact-match priority, typo aliases (GameScript.cpp:1090–1280)", () => {
	assert.equal(objectLinks.length, 139, "138 selectors + myself");
	const names = objectLinks.map(([n]) => n);
	assert.deepEqual(names, [...names].sort(), "alphabetical (FindLink prefix law)");
	// FindLink simulation: every name resolves to its own handler
	for (const [name, handler] of objectLinks) {
		const found = objectLinks.find(([n]) => n.startsWith(name));
		assert.equal(found[1], handler, `${name} resolves to itself`);
	}
	assert.ok(link("eigthnearestenemyof"), "iwd typo alias");
	assert.ok(link("eigthnearestenemyoftype"), "bg2 typo alias");
	assert.ok(link("eigthnearestmygroupoftype"), "bg2 typo alias");
	assert.ok(link("myself"));
});

test("nearest/farthest/allyof/door families index the sorted targets (Objects.cpp:795–1141)", () => {
	const a = actor("a", 0);
	const b = actor("b", 16);
	const c = actor("c", 32);
	const sorted = () => targets(entry(a, 1), entry(b, 2), entry(c, 3));
	assert.deepEqual(link("nearest")(null, sorted(), 0).objects, [entry(a)]);
	assert.deepEqual(link("secondnearest")(null, sorted(), 0).objects, [entry(b)]);
	assert.deepEqual(link("thirdnearest")(null, sorted(), 0).objects, [entry(c)]);
	assert.deepEqual(link("farthest")(null, sorted(), 0).objects, [entry(c)], "last target");
	// allyof adds NO_ENEMY|NO_NEUTRAL to AddTarget's validTarget check — the
	// picked target must pass (XthNearestOf picks first, then validates)
	const pc = actor("pc", 0, IE.EA_PC);
	const enemy = actor("enemy", 16, IE.EA_ENEMY);
	assert.deepEqual(link("nearestallyof")(null, targets(entry(pc, 1), entry(enemy, 2)), 0).objects, [
		entry(pc),
	]);
	assert.equal(
		link("nearestallyof")(null, targets(entry(enemy, 1), entry(pc, 2)), 0).Count(),
		0,
		"picked enemy rejected",
	);
	// door family — the origin (first target) supplies the map's doors
	const doorPC = actor("doorPC", 0);
	const d1 = scriptable(ST_DOOR, "d1", 16);
	const d2 = scriptable(ST_DOOR, "d2", 32);
	scene([doorPC], { doors: [d1, d2] });
	const doorTargets = () => targets(entry(doorPC, 0), entry(d1, 1), entry(d2, 2));
	assert.deepEqual(link("nearestdoor")(doorPC, doorTargets(), 0).objects, [entry(d1)]);
	assert.deepEqual(link("secondnearestdoor")(doorPC, doorTargets(), 0).objects, [entry(d2)]);
});

test("nearestenemyof/farthestenemyof wire the Matching enemy scan (Objects.cpp:805–903)", () => {
	const pc = actor("pc", 0, IE.EA_PC);
	const near = actor("near", 16, IE.EA_ENEMY);
	const far = actor("far", 48, IE.EA_ENEMY);
	const { game } = scene([pc, near, far]);
	const m = new Matching({ game });
	const initial = () => targets(entry(pc, 0));
	assert.deepEqual(link("nearestenemyof")(pc, initial(), 0, m).objects, [entry(near)]);
	assert.deepEqual(link("secondnearestenemyof")(pc, initial(), 0, m).objects, [entry(far)]);
	assert.deepEqual(link("farthestenemyof")(pc, initial(), 0, m).objects, [entry(far)]);
	assert.deepEqual(
		link("eigthnearestenemyof")(pc, initial(), 0, m).objects,
		[],
		"8th enemy absent",
	);
});

test("nearestenemyoftype + nearestenemysummoned wiring (Objects.cpp:905–958)", () => {
	const pc = actor("pc", 0, IE.EA_PC);
	const enemy = actor("enemy", 16, IE.EA_ENEMY);
	const { game } = scene([pc, enemy]);
	const m = new Matching({ game });
	const initial = () => targets(entry(enemy, 1), entry(pc, 2));
	assert.deepEqual(link("nearestenemyoftype")(pc, initial(), 0, m).objects, [entry(enemy)]);
	// summoned: a SEX_SUMMON evil near the PC
	const summon = actor("summon", 16, IE.EA_ENEMY);
	summon.setBase(IE.IE_SEX, IE.SEX_SUMMON);
	const s2 = scene([pc, summon]);
	const m2 = new Matching({ game: s2.game });
	assert.deepEqual(link("nearestenemysummoned")(pc, targets(entry(summon, 1)), 0, m2).objects, [
		entry(summon),
	]);
});

test("nearestmygroupoftype wiring + fourth/fifth/eighth EnemyOfType quirk (GameScript.cpp:1111,1121,1131)", () => {
	const pc = actor("pc", 0, IE.EA_PC);
	pc.setBase(IE.IE_SPECIFIC, 4);
	const allies = [16, 32, 48, 64].map((x, i) => {
		const a = actor(`ally${i}`, x, IE.EA_PC);
		a.setBase(IE.IE_SPECIFIC, 4);
		return a;
	});
	const enemy = actor("enemy", 80, IE.EA_ENEMY);
	enemy.setBase(IE.IE_SPECIFIC, 4);
	const { game } = scene([pc, ...allies, enemy]);
	const m = new Matching({ game });
	const initial = () => targets(...allies.map((a, i) => entry(a, i + 1)), entry(enemy, 5));
	// the real MyGroupOfType picks the nearest same-specific (an ally)
	assert.deepEqual(link("nearestmygroupoftype")(pc, initial(), 0, m).objects, [entry(allies[0])]);
	// the quirky fourth row maps to EnemyOfType: only one enemy → index 3 empty
	assert.equal(
		link("fourthnearestmygroupoftype")(pc, initial(), 0, m).Count(),
		0,
		"quirk: EnemyOfType",
	);
	assert.equal(
		link("fifthnearestmygroupoftype")(pc, initial(), 0, m).Count(),
		0,
		"quirk: EnemyOfType",
	);
	assert.equal(
		link("eighthnearestmygroupoftype")(pc, initial(), 0, m).Count(),
		0,
		"quirk: EnemyOfType",
	);
	// second/third rows use the real helper
	assert.deepEqual(link("secondnearestmygroupoftype")(pc, initial(), 0, m).objects, [
		entry(allies[1]),
	]);
	assert.deepEqual(link("thirdnearestmygroupoftype")(pc, initial(), 0, m).objects, [
		entry(allies[2]),
	]);
});

test("LastTrigger .. LastProtectee (Objects.cpp:156–458): stored-object selectors resolve actor global IDs", () => {
	const pc = actor("pc", 0, IE.EA_PC);
	const other = actor("other", 16, IE.EA_PC);
	const { game } = scene([pc, other]);
	const oid = other.getGlobalID();
	// standard: actor sender's stored field
	pc.objects.LastHelp = oid;
	assert.deepEqual(link("lasthelp")(pc, targets(), 0).objects, [entry(other)]);
	pc.objects.LastAttacker = oid;
	assert.deepEqual(link("lastattackerof")(pc, targets(), 0).objects, [entry(other)]);
	pc.objects.LastFollowed = oid;
	assert.deepEqual(link("leaderof")(pc, targets(), 0).objects, [entry(other)]);
	pc.objects.LastTalker = oid;
	assert.deepEqual(link("lasttalkedtoby")(pc, targets(), 0).objects, [entry(other)]);
	pc.objects.LastSummoner = oid;
	assert.deepEqual(link("lastsummonerof")(pc, targets(), 0).objects, [entry(other)]);
	pc.objects.LastProtector = oid;
	assert.deepEqual(link("protectorof")(pc, targets(), 0).objects, [entry(other)]);
	pc.objects.LastProtectee = oid;
	assert.deepEqual(link("protectedby")(pc, targets(), 0).objects, [entry(other)]);
	pc.objects.LastCommander = oid;
	assert.deepEqual(link("lastcommandedby")(pc, targets(), 0).objects, [entry(other)]);
	pc.objects.LastHitter = oid;
	assert.deepEqual(link("lasthitter")(pc, targets(), 0).objects, [entry(other)]);
	pc.objects.LastHeard = oid;
	assert.deepEqual(link("lastheardby")(pc, targets(), 0).objects, [entry(other)]);
	pc.objects.LastSpellTarget = oid;
	assert.deepEqual(link("spelltarget")(pc, targets(), 0).objects, [entry(other)]);
	// operand actor overrides the sender
	const third = actor("third", 32, IE.EA_PC);
	scene([pc, other, third]);
	third.objects.LastHelp = oid;
	assert.deepEqual(link("lasthelp")(pc, targets(entry(third, 1)), 0).objects, [entry(other)]);
	// missing stored id → empty
	pc.objects.LastHelp = 0;
	assert.equal(link("lasthelp")(pc, targets(), 0).Count(), 0);
	// any-type variants work from a non-actor sender
	const door = scriptable(ST_DOOR, "door");
	const { map } = scene([pc, other]);
	door.setMap(map);
	door.objects.MyTarget = oid;
	assert.deepEqual(link("mytarget")(door, targets(), 0).objects, [entry(other)]);
	door.objects.LastKilled = oid;
	assert.deepEqual(link("lastkilled")(door, targets(), 0).objects, [entry(other)]);
	// lasttargetedby reads LastTarget via GetMyTarget
	pc.objects.LastTarget = oid;
	assert.deepEqual(link("lasttargetedby")(pc, targets(), 0).objects, [entry(other)]);
});

test("lasttrigger/lastmarkedobject/lastseenby special shapes (Objects.cpp:156–229)", () => {
	const pc = actor("pc", 0, IE.EA_PC);
	const other = actor("other", 16, IE.EA_PC);
	const { game } = scene([pc, other]);
	const oid = other.getGlobalID();
	// lasttrigger: operand's LastTrigger wins over sender's
	const operand = actor("operand", 32, IE.EA_PC);
	scene([pc, other, operand]);
	operand.objects.LastTrigger = oid;
	pc.objects.LastTrigger = 999;
	assert.deepEqual(link("lasttrigger")(pc, targets(entry(operand, 1)), 0).objects, [entry(other)]);
	// no operand → sender's LastTrigger
	assert.deepEqual(link("lasttrigger")(pc, targets(), 0).objects, [], "999 unresolved");
	pc.objects.LastTrigger = oid;
	assert.deepEqual(link("lasttrigger")(pc, targets(), 0).objects, [entry(other)]);
	// lastmarkedobject: any-type sender fallback
	const door = scriptable(ST_DOOR, "door");
	const { map } = scene([pc, other]);
	door.setMap(map);
	door.objects.LastMarked = oid;
	assert.deepEqual(link("lastmarkedobject")(door, targets(), 0).objects, [entry(other)]);
	// lastseenby: actor path
	pc.objects.LastSeen = oid;
	assert.deepEqual(link("lastseenby")(pc, targets(), 0).objects, [entry(other)]);
	// lastseenby: iwd2 proximity fallback for non-actor senders
	const ip = scriptable(ST_TRIGGER, "trap");
	ip.Type = ST_PROXIMITY;
	const { map: m2 } = scene([pc, other]);
	ip.setMap(m2);
	ip.objects.LastSeen = oid;
	assert.deepEqual(link("lastseenby")(door, targets(entry(ip, 1)), 0).objects, [entry(other)]);
});

test("groupof selects everyone with the same IE_SPECIFIC (Objects.cpp:265–285)", () => {
	const pc = actor("pc", 0, IE.EA_PC);
	pc.setBase(IE.IE_SPECIFIC, 4);
	const same1 = actor("same1", 16, IE.EA_PC);
	same1.setBase(IE.IE_SPECIFIC, 4);
	const same2 = actor("same2", 32, IE.EA_ENEMY);
	same2.setBase(IE.IE_SPECIFIC, 4);
	const diff = actor("diff", 48, IE.EA_PC);
	diff.setBase(IE.IE_SPECIFIC, 5);
	const { game } = scene([pc, same1, same2, diff]);
	const result = link("groupof")(pc, targets(), 0);
	assert.equal(result.Count(), 3, "pc + same1 + same2 (specific 4)");
	assert.ok(
		result.objects.some((e) => e.actor === same2),
		"enemies included",
	);
	assert.ok(!result.objects.some((e) => e.actor === diff), "different specific excluded");
});

test("party ranking selectors: StrongestOf/WeakestOf/BestAC/WorstAC/damaged (Objects.cpp:633–793)", () => {
	const area = {
		name: "here",
		getCurrentArea() {
			return this;
		},
	};
	const elsewhere = {
		name: "elsewhere",
		getCurrentArea() {
			return this;
		},
	};
	const mk = (name, hp, { sex = IE.SEX_MALE, ac = 0, maxhp = hp, map = area } = {}) => {
		const a = actor(name, 0, IE.EA_PC);
		a.setBase(IE.IE_HITPOINTS, hp);
		a.setBase(IE.IE_MAXHITPOINTS, maxhp);
		a.setBase(IE.IE_SEX, sex);
		a.AC = { GetTotal: () => ac };
		a.setMap(map);
		return a;
	};
	const weak = mk("weak", 10, { ac: 5, maxhp: 30 }); // damage 20
	const strong = mk("strong", 20, { ac: -2, maxhp: 30 }); // damage 10
	const mid = mk("mid", 15, { ac: 8, maxhp: 30 }); // damage 15
	const female = mk("female", 50, { sex: IE.SEX_FEMALE, ac: -10, maxhp: 62 }); // damage 12
	const outsider = mk("outsider", 100, { map: elsewhere });
	const pcs = [weak, strong, mid, female, outsider];
	const game = { gameTime: 0, getPartySize: () => pcs.length, getPC: (i) => pcs[i] };
	const m = new Matching({ game });
	const sender = weak; // area = here
	const run = (name) => link(name)(sender, targets(), 0, m).GetTarget(0, ST_ANY);
	assert.equal(run("strongestof"), female, "highest HP in area (50)");
	assert.equal(run("weakestof"), weak, "lowest HP");
	assert.equal(run("strongestofmale"), strong, "female 50 excluded");
	assert.equal(run("bestac"), female, "lowest AC (-10)");
	assert.equal(run("worstac"), mid, "highest AC (8)");
	assert.equal(run("mostdamagedof"), weak, "maxhp-basehp = 20");
	// upstream bug kept: LeastDamagedOf uses `besthp < hp` (Objects.cpp:784),
	// so it picks the MOST damaged, identical to MostDamagedOf.
	assert.equal(run("leastdamagedof"), weak, "quirk: same as mostdamagedof");
	// outsider (100 HP, other area) never wins
	assert.notEqual(run("strongestof"), outsider);
});

test("Player1/Player6Fill (Objects.cpp:482–631) + Nothing (Objects.cpp:1194) + NearestPC (Objects.cpp:1011–1039)", () => {
	const area = {
		getCurrentArea() {
			return this;
		},
	};
	const mk = (name, x, pid, { dead = false, map = area } = {}) => {
		const a = actor(name, x, IE.EA_PC);
		a.InParty = pid;
		a.setMap(map);
		if (dead) a.Modified[IE.IE_STATE_ID] |= IE.STATE_DEAD;
		return a;
	};
	const p0 = mk("p0", 0, 1);
	const p1 = mk("p1", 16, 2);
	const p2 = mk("p2", 48, 3);
	const dead = mk("dead", 4, 4, { dead: true });
	const away = mk("away", 1, 5, { map: stubMap({}) });
	const pcs = [p0, p1, p2, dead, away];
	const living = pcs.filter((p) => !(p.Modified[IE.IE_STATE_ID] & IE.STATE_DEAD));
	const game = {
		gameTime: 0,
		getPC: (i, alive) => (alive ? living : pcs)[i] ?? null,
		getPartySize: (alive) => (alive ? living : pcs).length,
		findPC: (id) => pcs.find((p) => p.InParty === id) ?? null,
	};
	const m = new Matching({ game });
	const run = (name, sender = p0) => link(name)(sender, targets(), 0, m).GetTarget(0, ST_ANY);
	// PlayerN indexes the portrait array
	assert.equal(run("player1"), p0);
	assert.equal(run("player2"), p1);
	assert.equal(run("player10"), null, "sparse slot");
	// Fill/PartySlot look up by 1-based party ID
	assert.equal(run("player1fill"), p0);
	assert.equal(run("player2fill"), p1);
	assert.equal(run("partyslot3"), p2);
	// Nothing clears
	assert.equal(link("nothing")(p0, targets(entry(p1, 1)), 0, m).Count(), 0);
	// NearestPC: nearest living PC in area, never self
	assert.equal(run("nearestpc", p0), p1, "p1 at 16 beats p2 at 48; dead/away excluded");
	assert.equal(run("nearestpc", p1), p0, "p0 at 0 is nearest to p1");
	// non-actor sender can resolve to itself-slot PC
	const door = scriptable(ST_DOOR, "door");
	door.setMap(area);
	assert.equal(run("nearestpc", door), p0, "door at 0 → p0 nearest");
});

test("map-scan selectors: SelectedCharacter/Familiar/FamiliarSummoner (Objects.cpp:1144–1192)", () => {
	const pc = actor("pc", 0, IE.EA_PC);
	const sel = actor("sel", 16, IE.EA_PC);
	sel.Selected = 1;
	const fam = actor("fam", 32, IE.EA_FAMILIAR);
	const summoner = actor("summoner", 48, IE.EA_PC);
	summoner.fxqueue = { hasEffect: (ref) => ref === "FamiliarMarker" };
	const { game } = scene([pc, sel, fam, summoner]);
	const m = new Matching({ game });
	const run = (name) => link(name)(pc, targets(), 0, m);
	// SelectedCharacter: only the selected actor
	const sc = run("selectedcharacter");
	assert.equal(sc.Count(), 1);
	assert.equal(sc.GetTarget(0, ST_ANY), sel);
	// Familiar: EA_FAMILIAR only
	const f = run("familiar");
	assert.equal(f.Count(), 1);
	assert.equal(f.GetTarget(0, ST_ANY), fam);
	// FamiliarSummoner: the FamiliarMarker effect holder
	const fs = run("familiarsummoner");
	assert.equal(fs.Count(), 1);
	assert.equal(fs.GetTarget(0, ST_ANY), summoner);
	// distance-sorted: a second selected actor nearer than sel
	const sel2 = actor("sel2", 4, IE.EA_PC);
	sel2.Selected = 1;
	scene([pc, sel, sel2]);
	const sc2 = link("selectedcharacter")(pc, targets(), 0, m);
	assert.equal(sc2.GetTarget(0, ST_ANY), sel2, "nearest selected first");
});

test("Gabber/Protagonist: dialog speaker + party fallbacks (Objects.cpp:99–154)", () => {
	const pc0 = actor("pc0", 0, IE.EA_PC);
	pc0.InParty = 1;
	const pc1 = actor("pc1", 16, IE.EA_PC);
	pc1.InParty = 2;
	const speaker = actor("speaker", 32, IE.EA_PC);
	const pcs = [pc0, pc1];
	const game = {
		gameTime: 0,
		selected: [],
		getPC: (i) => pcs[i] ?? null,
		getPartySize: () => pcs.length,
	};
	const gc = { dialogHandler: { getSpeaker: () => speaker } };
	const sender = new Actor({ gameControl: gc });
	sender.setPos(new Point(0, 0));
	sender.setMap(stubMap({}));
	const run = (name, hasFeature = () => false, s = sender) =>
		link(name)(s, targets(), 0, new Matching({ game, hasFeature }));
	// Gabber: the dialog speaker
	assert.equal(run("gabber").GetTarget(0, ST_ANY), speaker);
	// no game control → empty
	const bare = new Actor();
	bare.setMap(stubMap({}));
	assert.equal(link("gabber")(bare, targets(), 0, new Matching({ game })).Count(), 0);
	// Protagonist without CHARNAMEISGABBER → first PC
	assert.equal(run("protagonist").GetTarget(0, ST_ANY), pc0);
	// with CHARNAMEISGABBER + speaker → speaker
	const gab = (f) => f === GFFlags.CHARNAMEISGABBER;
	assert.equal(run("protagonist", gab).GetTarget(0, ST_ANY), speaker);
	// no speaker, 3ed → selected PC with lowest party ID
	const noSpeakerGC = { dialogHandler: { getSpeaker: () => null } };
	const s2 = new Actor({ gameControl: noSpeakerGC });
	s2.setPos(new Point(0, 0));
	s2.setMap(stubMap({}));
	game.selected = [pc1, pc0];
	const both = (f) => f === GFFlags.CHARNAMEISGABBER || f === GFFlags.RULES_3ED;
	assert.equal(run("protagonist", both, s2).GetTarget(0, ST_ANY), pc0, "lowest InParty");
	// no selection → first PC fallback
	game.selected = [];
	assert.equal(run("protagonist", both, s2).GetTarget(0, ST_ANY), pc0);
	// no speaker, non-3ed → nearest party member (pc0 at 0)
	assert.equal(run("protagonist", gab, s2).GetTarget(0, ST_ANY), pc0);
});

test("a global-ID target whose area is not loaded answers null with a WARNING (rule 12, Matching.cpp:180)", () => {
	const sender = actor("sender", 0);
	const { game } = scene([sender]);
	game.getMap = () => null;
	const m = new Matching({ game });
	const { lines, result } = captureLogs(() => m.getScriptableFromObject(sender, ids(-1, 12345)));
	assert.equal(result, null);
	assert.ok(
		lines.some((l) => l.includes("global ID 12345") && l.includes("ar0001")),
		`missing guard log in ${JSON.stringify(lines)}`,
	);
});
