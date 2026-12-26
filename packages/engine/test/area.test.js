// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { WF } from "@gemrb-js/formats/core/Polygon.js";
import { parseTis } from "@gemrb-js/formats/plugins/TISImporter/TISImporter.js";
import {
	parseWed,
	readDoor,
	readPolygon,
	readTileCell,
	readTileIndices,
	readWallGroups,
	TILE_SIZE,
} from "@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { AreaMap } from "../src/core/Map.js";
import { createGameSources } from "../src/core/Resources/game-sources.js";
import { Door, DoorTrigger } from "../src/core/Scriptable/Door.js";
import { TileMap } from "../src/core/TileMap.js";
import { composeAreaView } from "../src/core/Video/AreaView.js";
import { actorCreBytes, parseAre, parseAreEntities } from "../src/plugins/AREImporter/AREFormat.js";

const DEMO = new URL("../../formats/test/fixtures/gemrb-demo/", import.meta.url);
const fixture = (name) =>
	readFileSync(new URL(`../../formats/test/fixtures/gemrb-demo/override/${name}`, import.meta.url));

test("WED AR0100: header and overlay sections", () => {
	const wed = parseWed({ name: "AR0100.WED", bytes: fixture("AR0100.WED") });
	assert.equal(wed.overlays.length, 5);
	assert.equal(wed.doorsCount, 1);

	const base = wed.overlays[0];
	assert.equal(base.size.w, 25);
	assert.equal(base.size.h, 18); // → 1600×1152 px floor, as the BMP maps expect
	assert.equal(base.tileset, "AR0100");
	assert.equal(wed.width, 25);
	assert.equal(wed.height, 18);

	// Secondary header (wall geometry offsets — decoded in the geometry commit).
	assert.equal(wed.secondary.wallPolygonsCount, 6);
});

test("WED AR0100: tilemap cells and index pool", () => {
	const wed = parseWed({ name: "AR0100.WED", bytes: fixture("AR0100.WED") });
	const cell = readTileCell(wed, 0, 0, 0);
	assert.deepEqual(cell, {
		start: 0,
		count: 1,
		secondary: 0xffff,
		overlayMask: 0,
		animSpeed: 0,
	});
	const indices = readTileIndices(wed, 0, cell);
	assert.equal(indices.length, 1);
	assert.ok(indices[0] < 450);

	// A far corner cell still lands inside the index pool.
	const far = readTileCell(wed, 0, 20, 12);
	const farIndices = readTileIndices(wed, 0, far);
	assert.equal(farIndices.length, far.count);

	// Out-of-range access must be bounds-checked.
	assert.throws(() => readTileCell(wed, 0, 25, 0), /outside/);
});

test("WED AR0100: wall polygons, door entry, and spatial groups", () => {
	const wed = parseWed({ name: "AR0100.WED", bytes: fixture("AR0100.WED") });
	const { wallPolygonsCount } = wed.secondary;
	assert.equal(wallPolygonsCount, 6);

	const poly = readPolygon(wed, 0);
	assert.ok(poly);
	assert.equal(poly.flags, 1 | 8); // WF_BASELINE | WF_COVERANIMS
	assert.equal(poly.height, 255);
	assert.equal(poly.points.length, 8);
	assert.ok(poly.base0, "baseline polygon exposes its base segment");
	// The six spire/wall polygons all reference disjoint vertex runs.
	for (let i = 1; i < wallPolygonsCount; i++) assert.ok(readPolygon(wed, i)?.points.length >= 3);
	// Door open/closed polygon table slots exist beyond the wall count.
	assert.equal(readPolygon(wed, wallPolygonsCount), null); // empty door slot

	const door = readDoor(wed, 0);
	assert.equal(door.name, "DOOR0001");
	assert.equal(door.closed, true);
	assert.equal(door.openPolyCount, 1);
	assert.equal(door.closedPolyCount, 1);

	const groups = readWallGroups(wed);
	// ceil(25/10) × ceil(36/15) = 9 buckets, some referencing the spires.
	assert.equal(groups.length, 9);
	const referenced = new Set(groups.flat());
	assert.ok(referenced.has(0) && referenced.has(5));
});

test("door wall groups share WED polygon instances with the map's spatial buckets", () => {
	const bytes = new Uint8Array(fixture("AR0100.WED"));
	const wed = parseWed({ name: "synthetic WED", bytes });
	const { polygonsOffset, pltOffset } = wed.secondary;
	const doorRecord = readDoor(wed, 0);
	// Reuse a valid synthetic polygon header in each of the two door slots, and
	// put those slots into the first two populated spatial buckets.
	const header = bytes.slice(polygonsOffset, polygonsOffset + 18);
	bytes.set(header, doorRecord.openPolyOffset);
	bytes.set(header, doorRecord.closedPolyOffset);
	const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	d.setUint16(pltOffset, 6, true);
	d.setUint16(pltOffset + 2, 7, true);
	const tm = new TileMap({ XCellCount: 25, YCellCount: 18 });
	const map = new AreaMap("TEST", tm);
	const door = new Door({ hasFeature: () => false, setEventFlag() {} }, null, new DoorTrigger());
	door.setName("door0001");
	door.setMap(map);
	tm.addDoor(door);
	map.setWallGeometry(wed);
	const [open] = door.doorTrigger.openWalls;
	const [closed] = door.doorTrigger.closedWalls;
	assert.equal(open, map.wallPolygons[6]);
	assert.equal(closed, map.wallPolygons[7]);
	assert.ok(map.wallGroups.flat().includes(open));
	assert.ok(map.wallGroups.flat().includes(closed));
	assert.ok(open.wallFlag & WF.DISABLED, "closed door disables open polygons");
	assert.equal(closed.wallFlag & WF.DISABLED, 0);
	door.setDoorOpen(true, false, 0);
	assert.equal(open.wallFlag & WF.DISABLED, 0);
	assert.ok(closed.wallFlag & WF.DISABLED, "opening disables the closed polygons");
	door.setDoorOpen(false, false, 0);
	assert.ok(open.wallFlag & WF.DISABLED);
	assert.equal(closed.wallFlag & WF.DISABLED, 0);
});

test("ARE AR0100: header resolves its WED", () => {
	const are = parseAre({ name: "AR0100.ARE", bytes: fixture("ar0100.are") });
	assert.equal(are.version, "AREAV1.0");
	assert.equal(are.wedResRef, "AR0100");
	assert.equal(are.doorsCount, 1);
	// Tilemap geometry lives in the WED for original-format areas.
	assert.equal(are.tileCount, 0);
});

test("composeAreaView AR0100: floor reconstructs from WED tilemap + TIS", async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const filesystem = new NodeFilesystem(DEMO.pathname);
	const { scheduler } = await createGameSources(filesystem, { gamePath: DEMO.pathname });

	const { wed, surface, searchmap } = await composeAreaView({ scheduler, name: "AR0100" });
	assert.equal(surface.width, wed.width * TILE_SIZE);
	assert.equal(surface.height, wed.height * TILE_SIZE);
	assert.equal(`${surface.width}x${surface.height}`, "1600x1152");
	// The demo fixture ships no AR0100SR.bmp — the contract is an explicit
	// null (walk-sim disabled), not a crash. Real-decode coverage lives in
	// searchmap.test.js (synthetic + gated real-disc AR0601SR).
	assert.equal(searchmap, null);

	// Spot check: tile (5,5) frame 0 must be exactly the decoded TIS tile.
	const tis = parseTis({ name: "AR0100.TIS", bytes: fixture("ar0100.tis") });
	const cell = readTileCell(wed, 0, 5, 5);
	const tileRgba = tis.decodeTile(readTileIndices(wed, 0, cell)[0]).rgba;
	const cx = 5 * TILE_SIZE + 31;
	const cy = 5 * TILE_SIZE + 31;
	for (let c = 0; c < 4; c++) {
		const got = surface.data[(cy * surface.width + cx) * 4 + c];
		const want = tileRgba[(31 * TILE_SIZE + 31) * 4 + c];
		assert.equal(got, want, `channel ${c} at tile(5,5) center`);
	}

	// The floor must not be blank anywhere.
	let opaque = 0;
	for (let i = 3; i < surface.data.length; i += 4) if (surface.data[i] > 0) opaque++;
	assert.ok(opaque > surface.width * surface.height * 0.9);
});

test("composeAreaView AR0100: doorArt pairs WED doors with their open variant", async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const filesystem = new NodeFilesystem(DEMO.pathname);
	const { scheduler } = await createGameSources(filesystem, { gamePath: DEMO.pathname });

	const { doorArt } = await composeAreaView({ scheduler, name: "AR0100" });
	// One WED door: DOOR0001 (readDoor), closedIndex = DoorClosed != 0 = true.
	assert.equal(doorArt.length, 1);
	const [door] = doorArt;
	assert.equal(door.name, "DOOR0001");
	assert.equal(door.closed, true);
	// This fixture's door record carries DoorTileCount 0 — GemRB's ToggleTiles
	// loop (Door.cpp:112–121) would iterate zero cells, and our art list is
	// exactly that loop, so no cells and nothing to draw open.
	assert.deepEqual(door.cells, []);
	// The ARE door is named SWIRDOOR — no WED door of that name exists, which
	// is upstream's "Found door without WED entry!" case (AREImporter.cpp:912–915):
	// the host art lookup by short name must find nothing and skip the door.
	assert.equal(
		doorArt.some((d) => d.name === "SWIRDOOR"),
		false,
	);
});

const GAME_PATH = gameFolder("bg2-demo/game/");
const realDisc = process.env.GRB_TEST_DATA === "1";

test("composeAreaView AR0602: every ARE door finds WED art with open variants", {
	skip: realDisc ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const filesystem = new NodeFilesystem(GAME_PATH);
	const { scheduler } = await createGameSources(
		filesystem,
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);

	const { doorArt, entities } = await composeAreaView({ scheduler, name: "AR0602" });
	assert.equal(doorArt.length, 21, "AR0602 WED doors census");
	const byName = new Map(doorArt.map((d) => [d.name, d]));

	// Upstream matches ARE doors to WED doors by short name and errors
	// otherwise ("Found door without WED entry!", AREImporter.cpp:912–915);
	// this area must be clean, and the art keys are those short names.
	for (const block of entities.doors) {
		const art = byName.get(block.shortName.toUpperCase());
		assert.ok(art, `${block.shortName}: WED door art`);
	}

	// Open variants: EVERY AR0602 door cell exposes secondary (anim[1]) tiles
	// — the parallel single-tile index per overlay cell
	// (WEDImporter.cpp:104–132; TISImporter::GetTile(indexes, secondary)
	// TISImporter.cpp:54–79) — each rasterized as a full WED tile.
	let cells = 0;
	let withSecondary = 0;
	for (const d of doorArt) {
		assert.ok(d.cells.length > 0, `${d.name}: ToggleTiles cells`);
		for (const c of d.cells) {
			cells++;
			if (!c.secondary) continue;
			assert.equal(c.secondary.length, TILE_SIZE * TILE_SIZE * 4);
			withSecondary++;
		}
	}
	assert.equal(cells, 87, "AR0602 ToggleTiles cell census");
	assert.equal(withSecondary, cells, "every door cell ships an anim[1] variant");
});

test("ARE AR0100: entity sections decode with verified strides", () => {
	const bytes = fixture("ar0100.are");
	const are = parseAre({ name: "AR0100.ARE", bytes });
	const ents = parseAreEntities(bytes, are);

	assert.equal(ents.vertices.length, 65);
	assert.equal(ents.actors.length, 3);
	assert.equal(ents.infoPoints.length, 7);
	assert.equal(ents.containers.length, 1);
	assert.equal(ents.items.length, 1);
	assert.equal(ents.entrances.length, 2);
	assert.equal(ents.animations.length, 1);

	// Actor stubs: BG2 AREs reference external CREs (AF_CRE_NOT_LOADED set),
	// embedding is a GemRB save-format feature (SliceStream semantics).
	assert.deepEqual(
		ents.actors.map((a) => a.creResRef),
		["RIDDLER", "RABBIT", "RABBIT"],
	);
	for (const actor of ents.actors) {
		assert.ok(!actor.embedded);
		assert.equal(actorCreBytes(bytes, actor), null);
	}

	// InfoPoints: bbox max-corner → w/h transform; polygons resolved from pool.
	const ip = ents.infoPoints[0];
	assert.ok(ip.bbox.w > 0 && ip.bbox.h > 0);
	for (const p of ents.infoPoints) {
		if (p.vertexCount > 2) {
			assert.equal(p.polygon.length, p.vertexCount);
			for (const v of p.polygon) assert.ok(Number.isInteger(v.x));
		} else if (p.vertexCount === 1) {
			// single vertex == bbox origin, or the ±7/±5 fallback bbox
			assert.equal(p.polygon, null);
		}
	}

	// Container 0xC0 stride: first section gap-verified, pile fallback applied
	// exactly when the stored bbox is degenerate.
	const cont = ents.containers[0];
	assert.ok(cont.bbox.w > 0 && cont.bbox.h > 0);
	const items = ents.items.slice(cont.itemIndex, cont.itemIndex + cont.itemCount);
	assert.equal(items.length, cont.itemCount);

	// Entrances keep the 66 B garbage blob verbatim for lossless re-export.
	for (const ent of ents.entrances) assert.equal(ent.ignoredGarbage.length, 66);

	// Animation record (76 B): the demo's single "Swirl" overlay.
	const anim = ents.animations[0];
	assert.equal(anim.name, "Swirl");
	assert.equal(anim.bamResRef, "SWIRL");
});

test("composeAreaView night mode: day-only areas stay day; extended-night swaps in the N tilemap/tileset with day fallback", async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const filesystem = new NodeFilesystem(DEMO.pathname);
	const { scheduler } = await createGameSources(filesystem, { gamePath: DEMO.pathname });
	const asked = [];
	const spy = {
		getBytesSync(ref, type) {
			asked.push(String(ref).toUpperCase());
			return scheduler.getBytesSync(ref, type);
		},
		async getBytes(ref, type) {
			return this.getBytesSync(ref, type);
		},
	};
	// AR0100 has no AT_EXTENDED_NIGHT in its header: night is forced to day (AREImporter.cpp:1434)
	const day = await composeAreaView({ scheduler: spy, name: "AR0100", night: true });
	assert.equal(day.night, false);
	assert.ok(!asked.includes("AR0100N"), "no night tilemap is even requested");

	// Mark the same area extended-night: the N tilemap is looked up, and since the demo ships
	// none, the composer falls back to the day tilemap and still builds the floor.
	const forced = {
		async getBytes(ref, type) {
			return this.getBytesSync(ref, type);
		},
		getBytesSync(ref, type) {
			const bytes = scheduler.getBytesSync(ref, type);
			if (String(ref).toUpperCase() === "AR0100" && type === 0x3f2 && bytes) {
				const copy = Uint8Array.from(bytes);
				const dv = new DataView(copy.buffer);
				dv.setUint16(0x48, dv.getUint16(0x48, true) | 0x40, true); // AreaType |= EXTENDED_NIGHT
				return copy;
			}
			asked.push(String(ref).toUpperCase());
			return bytes;
		},
	};
	asked.length = 0;
	const night = await composeAreaView({ scheduler: forced, name: "AR0100", night: true });
	assert.ok(asked.includes("AR0100N"), "extended-night area asks for the N tilemap");
	assert.equal(night.night, true);
	assert.equal(night.surface.width, night.wed.width * TILE_SIZE, "falls back to the day tilemap");
});
