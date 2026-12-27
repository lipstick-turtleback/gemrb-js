// Rest door-closing + day/night tileset transition — port of GemRB
// core/Game.cpp:1429–1513, core/TileMap.cpp:113–122, core/Map.cpp:3449–3468,
// core/Scriptable/Door.h:110 (round 648, P2 party-rest-orchestration leaf).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { AreaMap, DOOR_CANTCLOSE, DOOR_LOCKED, Door, Game, TileMap } from "../src/index.js";
import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";

test("Door.cantAutoClose (Door.h:110)", () => {
	const d = new Door({});
	d.Flags = 0;
	assert.equal(d.cantAutoClose(), false);
	d.Flags = DOOR_LOCKED;
	assert.equal(d.cantAutoClose(), true, "locked");
	d.Flags = DOOR_CANTCLOSE;
	assert.equal(d.cantAutoClose(), true, "cantclose");
});

test("TileMap.autoLockDoors bg1 random closing (TileMap.cpp:113)", () => {
	const mkDoor = (flags) => {
		const d = new Door({});
		d.Flags = flags;
		d.opened = null;
		d.setDoorOpen = (open) => {
			d.opened = open;
		};
		return d;
	};
	const open = mkDoor(0);
	const locked = mkDoor(DOOR_LOCKED);
	const tm = new TileMap({ doors: [open, locked] });
	// no RANDOM_BANTER_DIALOGS feature → nothing closes
	tm.autoLockDoors({ hasFeature: () => false, roll: () => 0 });
	assert.equal(open.opened, null);
	// feature on, roll 0 → close the open door, skip the locked one
	tm.autoLockDoors({ hasFeature: () => true, roll: () => 0 });
	assert.equal(open.opened, false, "open door closed");
	assert.equal(locked.opened, null, "locked door skipped");
	// roll 1 → skip (the random guess)
	const open2 = mkDoor(0);
	new TileMap({ doors: [open2] }).autoLockDoors({ hasFeature: () => true, roll: () => 1 });
	assert.equal(open2.opened, null, "roll 1 skips");
});

test("Map.changeMap extended-night tileset swap (Map.cpp:3449)", () => {
	const swaps = [];
	const mk = (areaType, dayNight) =>
		new AreaMap("test", null, {
			AreaType: areaType,
			DayNight: dayNight,
			changeMapTileset: (m, day) => {
				swaps.push(day);
				// AREImporter::ChangeMap (:413) is what sets DayNight on the success path — the
				// port's changeMapTerrain does the same; Map::ChangeMap only touches it inside the
				// night-failure fallback (CLK25-02, r2115).
				m.DayNight = day;
				return true;
			},
		});
	// not extended night → no change
	assert.equal(mk(0, false).changeMap(true), false);
	// already the right tileset → no change
	const same = mk(AREA_TYPE.EXTENDED_NIGHT, true);
	same.tileMap = new TileMap({});
	assert.equal(same.changeMap(true), false);
	// extended night, different tileset → change
	const m = mk(AREA_TYPE.EXTENDED_NIGHT, false);
	assert.equal(m.changeMap(true), true);
	assert.equal(m.DayNight, true);
	assert.deepEqual(swaps, [true]);
});

test("Game.advanceTime closes doors + plays tileset movie (Game.cpp:1480,1496)", () => {
	const movies = [];
	let locked = 0;
	const map = new AreaMap("test", null, { AreaType: AREA_TYPE.EXTENDED_NIGHT, DayNight: false });
	map.autoLockDoors = () => {
		locked++;
	};
	map.changeMap = () => true; // tileset truly changed
	const g = new Game({
		playMovie: (r) => movies.push(r),
		// a real table surface: Game's weather Particles also reads sprklclr (Particles.cpp:64)
		gameData: {
			loadTable: (name) =>
				name !== "moncrate" && {
					getRowCount: () => 0,
					queryField: (row, col) => `MOV${row}_${col}`,
				},
		},
	});
	g.pcs = [];
	g.getCurrentArea = () => map;
	// advance a full hour, day→night transition; fatigue=true plays the movie
	const hourSize = g.time.hour_size;
	g.gameTime = 0;
	g.advanceTime(hourSize, true);
	assert.equal(locked, 1, "doors auto-locked");
	assert.equal(movies.length, 1, "tileset movie played");
	// scripted change (fatigue=false) suppresses the movie
	movies.length = 0;
	map.DayNight = false;
	g.advanceTime(hourSize, false);
	assert.equal(movies.length, 0, "scripted change skips movie");
});
