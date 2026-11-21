// SPDX-License-Identifier: GPL-2.0-or-later
// AREImporter::PutArea and Interface::SwapoutArea on the GPL demo area.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { swapoutArea } from "../src/core/Interface.js";
import { cacheDirectory } from "../src/core/Streams/FileCache.js";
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
	readFileSync(new URL("./fixtures/gemrb-demo/override/AR0100.ARE", import.meta.url)),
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
