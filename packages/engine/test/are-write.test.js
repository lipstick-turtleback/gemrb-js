// SPDX-License-Identifier: GPL-2.0-or-later
// AREImporter::PutArea and Interface::SwapoutArea on the GPL demo area.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Effect } from "@gemrb-js/formats/core/Effect.js";
import {
	Point,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
} from "@gemrb-js/formats/core/Region.js";
import { cacheDirectory } from "@gemrb-js/formats/core/Streams/FileCache.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { swapoutArea } from "../src/core/Interface.js";
import { ProjectileState } from "../src/core/Projectile.js";
import { PATH_MAP_FLAGS } from "../src/core/Searchmap.js";
import { TileMap } from "../src/core/TileMap.js";
import { parseAre, parseAreEntities } from "../src/plugins/AREImporter/AREFormat.js";
import { exportArea, importArea, putArea } from "../src/plugins/AREImporter/AREImporter.js";
import {
	Cre,
	importCreature,
	parseCre,
	serializeCre,
} from "../src/plugins/CREImporter/CREImporter.js";

const bytes = new Uint8Array(
	readFileSync(
		new URL("../../formats/test/fixtures/gemrb-demo/override/AR0100.ARE", import.meta.url),
	),
);
const json = (v) => JSON.stringify(v, (_k, x) => (ArrayBuffer.isView(x) ? [...x] : x));

function load(source = bytes, name = "AR0100") {
	const header = parseAre({ name, bytes: source });
	const entities = parseAreEntities(source, header);
	for (const actor of entities.actors)
		if (actor.embedded)
			actor.embeddedCreature = parseCre({
				name: actor.name,
				bytes:
					actor.embeddedCre ?? source.subarray(actor.creOffset, actor.creOffset + actor.creSize),
			});
	const creature = () => importCreature(parseCre({ name: "STUB", bytes: serializeCre(new Cre()) }));
	return {
		header,
		entities,
		map: importArea(
			{ name, header, entities },
			{ tileMap: new TileMap({}), gameData: { getCreature: creature }, hasFeature: () => false },
		),
	};
}

test("PutArea writes the live demo area with its regions, doors, containers and state", () => {
	const { header, entities, map } = load();
	map.locals.set("visited", 2);
	const out = putArea(map);
	const after = parseAre({ name: "AR0100", bytes: out });
	const written = parseAreEntities(out, after);
	for (const key of [
		"wedResRef",
		"areaFlags",
		"areaType",
		"rainProbability",
		"scriptName",
		"dream1",
		"dream2",
	])
		assert.equal(after[key], header[key], key);
	// shapes survive although PutVertices re-pools them (containers, doors, then regions)
	const shapes = (e) =>
		json([
			e.infoPoints.map((ip) => [ip.name, ip.polygon, ip.destination, ip.flags]),
			e.containers.map((c) => [c.name, c.polygon, c.itemCount]),
			e.doors.map((d) => [
				d.longName,
				d.shortName,
				d.openPolygon,
				d.closedPolygon,
				d.openImpeded,
				d.closedImpeded,
			]),
		]);
	assert.equal(shapes(written), shapes(entities));
	assert.equal(json(written.entrances), json(entities.entrances));
	assert.equal(written.actors.length, entities.actors.length);
	assert.ok(
		written.actors.every((a) => a.embedded && a.creSize > 0),
		"every saved actor embeds its CRE",
	);
	assert.deepEqual(
		written.variables.find((v) => v.name === "VISITED"),
		{ name: "VISITED", value: 2 },
	);

	// written once, the area reloads to the same bytes (a fixpoint)
	const reloaded = putArea(load(out).map);
	assert.deepEqual(reloaded, out);
});

test("ARE door collision locates actors within imported impediment cells", () => {
	const { entities, map } = load();
	const [record] = entities.doors;
	const door = map.tileMap.getDoor(record.longName);
	assert.ok(door);
	const [cell] = record.closedImpeded;
	const pos = new Point(cell.x * SEARCHMAP_TILE_WIDTH + 1, cell.y * SEARCHMAP_TILE_HEIGHT + 1);
	let jump = 0;
	map.actors = [
		{
			Pos: pos,
			validTarget: () => true,
			isOver: () => false,
			getBase: () => jump,
			setBase(stat, value) {
				assert.equal(stat, IE.IE_DONOTJUMP);
				jump = value;
			},
		},
	];
	map.tileProps = {
		querySearchMap: (p) => (p.x === cell.x && p.y === cell.y ? PATH_MAP_FLAGS.PC : 0),
	};
	assert.equal(door.blockedOpen(false, 0), true);
	assert.equal(jump, 4);
});

test("SwapoutArea caches the area, and drops AF_NOSAVE areas from the cache", (t) => {
	t.after(() => {
		for (const key of [...cacheDirectory.keys()])
			if (/ar0100\.are$/i.test(key)) cacheDirectory.delete(key);
	});
	const { map } = load();
	assert.equal(swapoutArea(map), 0);
	const cached = [...cacheDirectory].find(([key]) => /ar0100\.are$/i.test(key));
	assert.ok(cached, "written into CachePath");
	assert.deepEqual(cached[1], putArea(map));

	map.AreaFlags |= 1; // AF_NOSAVE, eg. an ambush
	const logs = [];
	assert.equal(swapoutArea(map, { log: (...args) => logs.push(args) }), 0);
	assert.equal(
		[...cacheDirectory.keys()].some((key) => /ar0100\.are$/i.test(key)),
		false,
	);
	assert.deepEqual(logs, [["DEBUG", "Core", "Not saving area AR0100"]]);
	assert.equal(exportArea(map).areaFlags & 1, 1);
});

test("PutTraps writes dormant projectile traps and GetTrap restores them", () => {
	const { map } = load();
	const fx = new Effect();
	fx.Opcode = 12; // damage
	fx.Parameter1 = 7;
	fx.TimingMode = 0;
	fx.Duration = 0;
	fx.Probability1 = 100;
	const live = (name, type, height, waiting, x) => ({
		getHeight: () => height,
		isWaitingForTrigger: () => waiting,
		getEffects: () => ({
			getNextSavedEffect: (i = 0) => (i === 0 ? { effect: fx, next: 1 } : null),
		}),
		getName: () => name,
		getType: () => type,
		getDestination: () => ({ x, y: 40 }),
		getCaster: () => 77,
	});
	// two dormant traps of equal height and one active AoE cloud, which is not a trap
	map.addProjectile(live("trapboom", 5, 0, true, 10));
	map.addProjectile(live("glyph", 9, 0, true, 20));
	map.addProjectile(live("cloud", 3, 0, false, 30));
	const game = { getActorByGlobalID: (id) => (id === 77 ? { InParty: 2 } : null) };
	const out = putArea(map, { game });
	const header = parseAre({ name: "AR0100", bytes: out });
	const entities = parseAreEntities(out, header);
	// GetSortedTraps: equal heights insert first, so the writer reverses map order
	// (AREImporter.cpp:2413–2483); the missile ID is one-based and TRAPBOOM repeats.
	assert.deepEqual(
		entities.traps.map((t) => [t.resref, t.projectileId, t.frequency, t.duration, t.pos, t.owner]),
		[
			["TRAPBOOM", 6, 1, 1, { x: 10, y: 40 }, 1],
			["GLYPH", 10, 0, 1, { x: 20, y: 40 }, 1],
		],
	);
	assert.ok(
		entities.traps.every((t) => t.targetType === IE.EA_EVILCUTOFF && t.effects.length === 1),
	);

	// GetTrap (AREImporter.cpp:1350–1403): rebuild each projectile with its effects and caster.
	const made = [];
	const caster = { getGlobalID: () => 501, getThiefLevel: () => 0, getXPLevel: () => 9 };
	const actorServices = {
		useAsLibrary: true,
		makeEffectQueue: () => ({
			list: [],
			addEffect(e) {
				this.list.push(e);
			},
		}),
		getProjectileByIndex: (index) => {
			const pro = {
				index,
				height: 0,
				moveTo(area, p) {
					this.area = area;
					this.pos = p;
				},
				setupZPos() {},
				setTarget(p) {
					this.dest = { x: p.x, y: p.y };
				},
				getHeight() {
					return this.height;
				},
				setEffects(q) {
					this.queue = q;
				},
				setCaster(id, level) {
					this.caster = [id, level];
				},
				setState(s) {
					this.state = s;
				},
			};
			made.push(pro);
			return pro;
		},
	};
	const back = importArea(
		{ name: "AR0100", header, entities },
		{
			tileMap: new TileMap({}),
			gameData: { getCreature: () => null },
			game: { masterArea: () => false, findPC: (slot) => (slot === 2 ? caster : null) },
			hasFeature: () => false,
			actorServices,
		},
	);
	assert.deepEqual(
		made.map((p) => [
			p.index,
			p.dest,
			p.caster,
			p.state,
			p.queue.list.length,
			p.queue.list[0].Opcode,
		]),
		[
			[5, { x: 10, y: 40 }, [501, 9], ProjectileState.AWAITING_TRIGGER, 1, 12],
			[9, { x: 20, y: 40 }, [501, 9], ProjectileState.AWAITING_TRIGGER, 1, 12],
		],
	);
	assert.equal(made[0].queue.list[0].Parameter1, 7);
	assert.ok(made.every((p) => p.area === back && back.projectiles.includes(p)));
});

test("Map::LastSaveTime is decoded and written back for a library area (AREImporter.cpp:285, :1487, :1812)", () => {
	const { header, map } = load();
	assert.equal(
		map.LastSaveTime,
		header.lastSave >>> 0,
		"importArea keeps the header value (:1487)",
	);
	map.LastSaveTime = 4242;

	const game = { gameTime: 123456 };
	const saved = parseAre({ name: "AR0100", bytes: putArea(map, { game }) });
	assert.equal(saved.lastSave, 123456, "a game save stamps the running GameTime (:1812)");

	const library = parseAre({ name: "AR0100", bytes: putArea(map, { game, useAsLibrary: true }) });
	assert.equal(library.lastSave, 4242, "UseAsLibrary writes the area's own stamp");
});

test("AF_NAME_OVERRIDE keeps the area variable as origScriptName (AREImporter.cpp:1131–1136)", () => {
	const { header, entities } = load();
	const stub = entities.actors[0];
	stub.flags |= 8; // AF_NAME_OVERRIDE
	stub.name = "OverrideName";
	const tileMap = new TileMap({});
	const map = importArea(
		{ name: "AR0100", header, entities },
		{
			tileMap,
			hasFeature: () => false,
			gameData: {
				getCreature: () =>
					importCreature(parseCre({ name: "STUB", bytes: serializeCre(new Cre()) })),
			},
		},
	);
	const actor = map.getActor(0, false);
	assert.equal(actor.getScriptName(), "OverrideName", "SetScriptName(defaultName)");
	assert.equal(
		actor.ignoredFields.origScriptName,
		"OverrideName",
		"the save writer emits it (:2227)",
	);
	// and it round-trips: PutActors writes ignoredFields.origScriptName as the name
	const written = parseAreEntities(putArea(map), parseAre({ name: "AR0100", bytes: putArea(map) }));
	assert.equal(written.actors[0].name.replace(/\0+$/, ""), "OverrideName");
});

test("a V1.0 area stores ignoredFields.altName even when empty (AREImporter.cpp:1163–1166)", () => {
	const { header, entities } = load();
	assert.equal(header.version, "AREAV1.0");
	const stub = entities.actors[0];
	stub.altName = "";
	const tileMap = new TileMap({});
	const map = importArea(
		{ name: "AR0100", header, entities },
		{
			tileMap,
			hasFeature: () => false,
			gameData: {
				getCreature: () =>
					importCreature(parseCre({ name: "STUB", bytes: serializeCre(new Cre()) })),
			},
		},
	);
	const actor = map.getActor(0, false);
	assert.equal("altName" in actor.ignoredFields, true, "stored unconditionally for V1_0");
	assert.equal(actor.ignoredFields.altName, "");
});

test("PutTiles writes the area's tiled objects (AREImporter.cpp:2493–2508)", () => {
	const { header, entities } = load();
	const tileMap = new TileMap({});
	const map = importArea(
		{ name: "AR0100", header, entities },
		{
			tileMap,
			hasFeature: () => false,
			gameData: {
				getCreature: () =>
					importCreature(parseCre({ name: "STUB", bytes: serializeCre(new Cre()) })),
			},
		},
	);
	// upstream keeps tiled objects on the TileMap; add one after the import
	tileMap.addTile("TIS0001", "TileObject", 3, [10, 11], 2, [20, 21], 2);
	const out = putArea(map);
	const afterHeader = parseAre({ name: "AR0100", bytes: out });
	assert.equal(afterHeader.tileCount, 1, "TileCount = TMap->GetTileCount() (:1790)");
	// PutTiles writes 0x6c records with all-dword counts and 0 in the two tile-index slots
	// (:2494–2503), which the disc reader's 0x68 layout does not mirror — assert the bytes.
	const dv = new DataView(out.buffer, out.byteOffset, out.byteLength);
	const o = afterHeader.tileOffset;
	const name = new TextDecoder().decode(out.subarray(o, o + 32)).replace(/\0+$/, "");
	const tileset = new TextDecoder().decode(out.subarray(o + 32, o + 40)).replace(/\0+$/, "");
	assert.equal(name, "TileObject");
	assert.equal(tileset, "TIS0001");
	assert.equal(dv.getUint32(o + 40, true), 3, "flags");
	assert.equal(dv.getUint32(o + 44, true), 2, "openCount");
	assert.equal(dv.getUint32(o + 48, true), 0, "open tile index is not written (:2498)");
	assert.equal(dv.getUint32(o + 52, true), 2, "closedCount");
	assert.equal(dv.getUint32(o + 56, true), 0, "closed tile index is not written (:2501)");
	assert.equal(dv.getUint32(o + 60, true), 0, "the 48-byte filling starts here");
});

test("ARE-CRESIZE-1: an embedded creature of size 0 is the named creature file", () => {
	const source = bytes.slice();
	const header = parseAre({ name: "AR0100", bytes: source });
	const view = new DataView(source.buffer);
	const actor = view.getUint32(0x54, true);
	view.setUint32(actor + 0x28, 0, true); // not "not loaded"
	view.setUint32(actor + 0x88, 0x100, true);
	const embedded = (size) => {
		view.setUint32(actor + 0x8c, size, true);
		return parseAreEntities(source, header).actors[0].embedded;
	};
	assert.equal(embedded(0), false);
	assert.equal(embedded(0x2d4), true);
});
