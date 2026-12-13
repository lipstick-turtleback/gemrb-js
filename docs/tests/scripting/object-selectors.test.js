// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { TF_MISSING_OBJECT } from "../../../packages/engine/src/core/GameScript/ScriptFlags.js";
import { idsLinks, objectLinks } from "../../../packages/engine/src/core/GameScript/ScriptLinks.js";
import {
	Actor,
	GA,
	IE,
	Matching,
	ParseBCS,
	Point,
	Region,
	Scriptable,
	ScriptableType,
	Targets,
} from "../../../packages/engine/src/index.js";

const ids = new Map(idsLinks),
	links = new Map(objectLinks);
function scene(coords, overrides = {}) {
	const actors = coords.map(([x, y = 0, ea = 255], i) => {
		const actor = new Actor();
		actor.setScriptName(`a${i}`);
		actor.setPos(new Point(x, y));
		actor.setBase(IE.IE_EA, ea);
		actor.setBase(IE.IE_VISUALRANGE, 28);
		return actor;
	});
	const local = (id) => actors.find((a) => a.getGlobalID() === id);
	const map = {
		getCurrentArea: () => map,
		getActorCount: () => actors.length,
		getActor: (n, f) =>
			typeof n === "number"
				? actors[n]
				: actors.findLast(
						(a) => a.getScriptName().toLowerCase() === n.toLowerCase() && a.validTarget(f),
					),
		getActorByGlobalID: local,
		getScriptableByGlobalID: local,
		isVisibleLOS: () => true,
		getTileMap: () => ({ getDoor: () => null, getContainer: () => null, getInfoPoint: () => null }),
	};
	for (const actor of actors) actor.setMap(map);
	const game = {
		gameTime: 100,
		getMap: () => map,
		getActorByGlobalID: local,
		findPC: () => null,
		findNPC: () => null,
		getGlobalActorByGlobalID: () => null,
	};
	const objects = {
		1: links.get("myself"),
		12: links.get("nearestenemyof"),
		18: links.get("lastseenby"),
	};
	const m = new Matching({ game, objects, idTargets: [ids.get("ea")], ...overrides });
	return { actors, map, game, m };
}
function seeded(...actors) {
	const t = new Targets();
	for (const actor of actors) t.AddTarget(actor, 0, 0);
	return t;
}
const names = (t) => t.objects.map((e) => e.actor.getScriptName().toLowerCase());
test("all byte pairs match independent alignment and allegiance predicates", () => {
	const ea = ids.get("ea"),
		align = ids.get("alignmen");
	for (let value = 0; value <= 255; value++) {
		const actor = { getStat: () => value };
		const cases = new Map([
			[0, true],
			[30, value <= 30],
			[31, value >= 31],
			[126, true],
			[198, value <= 30 || value >= 200],
			[199, value <= 199],
			[200, value >= 200],
		]);
		for (let q = 0; q < 256; q++) {
			assert.equal(Boolean(ea(actor, q)), cases.get(q) ?? q === value);
			const ok = [1, 16].every((base) => {
				const digit = Math.floor(q / base) % 16;
				return digit === 0 || digit === Math.floor(value / base) % 16;
			});
			assert.equal(Boolean(align(actor, q)), ok);
		}
	}
});
test("class groups consult level accessors independently of exact active class", () => {
	const match = ids.get("class");
	for (const [name, group] of Object.entries({
		Mage: 202,
		Sorcerer: 202,
		Fighter: 203,
		Monk: 203,
		Cleric: 204,
		Thief: 205,
		Bard: 206,
		Paladin: 207,
		Druid: 208,
		Shaman: 208,
		Ranger: 209,
	})) {
		const actor = { getActiveClass: () => 15, [`get${name}Level`]: () => 1 };
		assert.ok(match(actor, 15));
		assert.ok(!match(actor, 14));
		for (let q = 202; q <= 209; q++) assert.equal(Boolean(match(actor, q)), q === group, name);
	}
});
test("null, ANYONE and an explicit all-zero object follow different routes", () => {
	const {
		actors: [sender, b, c],
		m,
		map,
	} = scene([[0, 0, 2], [5], [5, 1]]);
	assert.deepEqual(names(m.getAllObjects(map, sender, null)), ["a0", "a2", "a1"]);
	assert.equal(m.getObjectCount(sender, null), 0);
	const anyone = { objectParameter: null, flags: TF_MISSING_OBJECT };
	assert.deepEqual(names(m.getAllObjects(map, sender, anyone)), ["a2", "a1"]);
	assert.equal(m.getObjectCount(sender, anyone), 2);
	sender.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	assert.deepEqual(names(m.getAllObjects(map, sender, anyone, GA.NO_DEAD)), ["a1"]);
	assert.deepEqual(names(m.getAllObjects(map, sender, { objectFields: [126] })), ["a1", "a2"]);
	const zero = { objectFields: [0] };
	assert.equal(m.getAllObjects(map, sender, zero).Count(), 0);
	assert.ok(m.matchActor(sender, c.getGlobalID(), zero));
	assert.ok(m.matchActor(sender, b.getGlobalID(), null));
});
test("a name can miss, fail in a filter or resolve to an empty rectangle result", () => {
	const {
		actors: [sender, b],
		map,
		m,
		game,
	} = scene([[0], [25]], { hasAdditionalRect: true });
	const global = new Actor();
	game.findPC = () => global;
	const named = { objectName: "a1", objectFields: [2] };
	assert.equal(m.getScriptableFromObject(sender, named), b);
	assert.equal(
		m.getScriptableFromObject(sender, { objectName: "absent", objectFilters: [1] }),
		global,
	);
	assert.equal(m.getScriptableFromObject(sender, { ...named, objectFilters: [18] }), global);
	const clipped = { ...named, objectRect: new Region(0, 0, 25, 10) };
	assert.equal(m.getAllObjects(map, sender, clipped).Count(), 0);
	assert.equal(m.getScriptableFromObject(sender, clipped), null);
	game.getGlobalActorByGlobalID = () => global;
	assert.equal(
		m.getScriptableFromObject(sender, {
			objectFields: [-1, b.getGlobalID()],
			objectRect: clipped.objectRect,
		}),
		global,
	);
});
test("IWD rectangles use endpoints, circular direct matching and half-open list clipping", () => {
	const parse = new ParseBCS({ hasAdditionalRect: true });
	const decode = (field, rect) =>
		parse.decodeObject(`${field} 0 0 0 0 0 0 0 0 0 0 0 [${rect}] ""OB`);
	const {
		actors: [sender, a, b],
		map,
		m,
	} = scene([[0], [13, 14], [14, 14]], { hasAdditionalRect: true });
	assert.equal(decode(0, "10.10.14.16"), null);
	assert.deepEqual(names(m.getAllObjects(map, sender, decode(126, "10.10.14.16"))), ["a1"]);
	const radial = decode(126, "10.10.15.10");
	assert.ok(m.matchActor(sender, a.getGlobalID(), radial));
	assert.ok(!m.matchActor(sender, b.getGlobalID(), radial));
	assert.equal(m.getAllObjects(map, sender, radial).Count(), 2);
	map.isVisibleLOS = () => false;
	assert.equal(m.getAllObjects(map, sender, radial, GA.DETECT).Count(), 0);
	assert.ok(m.matchActor(sender, a.getGlobalID(), radial));
});
test("nested selectors run inside out and blocking actions never retarget a missing cached actor", () => {
	const {
		actors: [sender, a, b],
		game,
		m,
	} = scene([[0], [3], [5]]);
	const operand = new ParseBCS().decodeObject('0 0 0 0 0 0 0 1 18 0 0 0 ""OB');
	sender.objects.LastSeen = a.getGlobalID();
	assert.equal(m.getStoredActorFromObject(sender, operand), a);
	sender.objects.LastSeen = b.getGlobalID();
	assert.equal(m.getStoredActorFromObject(sender, operand), a);
	game.getActorByGlobalID = () => null;
	assert.equal(m.getStoredActorFromObject(sender, operand), null);
	sender.releaseCurrentAction();
	assert.equal(m.getStoredActorFromObject(sender, operand), b);
});
test("the plain farthest helper uses the last ascending actor while later ranks negate the key", () => {
	for (const [coords, expected] of [
		[
			[[0, 0, 2], [0], [16], [32]],
			["a3", "a3"],
		],
		[
			[[0, 0, 2], [32], [-32], [16]],
			["a1", "a1"],
		],
		[
			[[0, 0, 2], [8], [16], [32]],
			["a3", "a2"],
		],
	]) {
		const {
			actors: [pc],
			m,
		} = scene(coords);
		const first = m.xthNearestEnemyOf(seeded(pc), -1, 0);
		const second = links.get("secondfarthestenemyof")(pc, seeded(pc), 0, m);
		assert.deepEqual([...names(first), ...names(second)], expected);
	}
});
test("strict typed enemy cutoff, inclusive area scan and last eligible summon", () => {
	const {
		actors: [pc, edge, enemy, neutral],
		m,
	} = scene([
		[0, 0, 30],
		[2, 0, 200],
		[5, 0, 201],
		[8, 0, 100],
	]);
	assert.deepEqual(names(m.xthNearestEnemyOf(seeded(pc), 0, 0)), ["a1"]);
	assert.deepEqual(names(m.xthNearestEnemyOfType(pc, seeded(edge, enemy), 0, 0)), ["a2"]);
	for (const a of [enemy, neutral]) a.setBase(IE.IE_SEX, IE.SEX_SUMMON);
	assert.deepEqual(names(m.closestEnemySummoned(pc, seeded(enemy, neutral), 0)), ["a3"]);
});
test("ranking counts only actors, keeps duplicates, and rechecks ally flags after choosing", () => {
	const {
		actors: [enemy, ally],
		m,
	} = scene([[5], [6, 0, 2]]);
	const door = new Scriptable(ScriptableType.ST_DOOR);
	const t = seeded(door, enemy, enemy, ally);
	assert.equal(t.Count(), 4);
	assert.equal(t.GetTarget(1, ScriptableType.ST_ACTOR), enemy);
	assert.equal(links.get("nearestallyof")(ally, t, 0, m).Count(), 0);
});
