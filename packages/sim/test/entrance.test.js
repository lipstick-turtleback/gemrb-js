// Law tests for the MoveToNewArea placement (Map.cpp:258–338).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { parse2da } from "@grb/core";

import {
	ADIRF,
	resolveCampaignStart,
	resolveEntrancePlacement,
	snapToWalkable,
} from "../src/entrance.js";

const MAP = {
	id: "AR0604",
	entrances: [
		// face 10 = NE (north-facing): expect the 32 px west offset.
		{ name: "EXIT0600", pos: { x: 1000, y: 200 }, face: 10 },
		// face 2 = SW (south-facing): expect the 32 px east offset.
		{ name: "Exit0605", pos: { x: 2000, y: 3000 }, face: 2 },
	],
};
const SIZE = { widthPx: 4096, heightPx: 2048 };

test("campaign placement uses the normal start row and the party slot column", () => {
	const start = parse2da("2DA V1.0\n*\nAREA XPOS YPOS ROT\nNORMAL MAP PX PY FACE");
	const positions = parse2da("2DA V1.0\n*\n1 2\nPX 0 420\nPY 30 80\nFACE * 18");
	const areas = parse2da("2DA V1.0\n*\nVALUE\nMAP ARTEST\nPX 300\nPY 600");
	assert.deepEqual(resolveCampaignStart(start, positions, areas), {
		area: "ARTEST",
		pos: { x: 0, y: 30 },
		face: 0,
	});
	assert.deepEqual(resolveCampaignStart(start, positions, areas, 1), {
		area: "ARTEST",
		pos: { x: 420, y: 80 },
		face: 2,
	});
	assert.equal(resolveCampaignStart(start, positions, areas, 2), null);
});

test("named entrance lands on its pos with the compass x-offset", () => {
	const logs = [];
	const log = (level, msg, ...args) => logs.push([level, msg, ...args]);
	const north = resolveEntrancePlacement(MAP, {
		entranceName: "EXIT0600",
		...SIZE,
		log,
	});
	assert.deepEqual(north.pos, { x: 1000 - 32, y: 200 }); // north-facing → west
	assert.equal(north.face, 10);
	const south = resolveEntrancePlacement(MAP, { entranceName: "Exit0605", ...SIZE, log });
	assert.deepEqual(south.pos, { x: 2000 + 32, y: 3000 }); // south-facing → east
	assert.equal(south.face, 2);
	assert.equal(logs.length, 0); // valid names log nothing
});

test("name match trims padding (parser cuts at NUL, reader.js:149; spaces are the remaining risk)", () => {
	const padded = { ...MAP, entrances: [{ name: "Exit0605  ", pos: { x: 5, y: 6 }, face: 0 }] };
	const r = resolveEntrancePlacement(padded, { entranceName: "Exit0605 ", ...SIZE });
	assert.deepEqual(r.pos, { x: 5 + 32, y: 6 }); // face 0 = due south → east offset
});

test("a due west or east entrance keeps its authored x coordinate", () => {
	for (const face of [4, 12]) {
		const entrance = { name: "Gate", pos: { x: 50, y: 60 }, face };
		const map = { ...MAP, entrances: [entrance] };
		assert.deepEqual(resolveEntrancePlacement(map, { ...SIZE, entranceName: "Gate" }), {
			pos: entrance.pos,
			face,
		});
	}
});

test("unknown entrance name logs ERROR then falls to the direction branch", () => {
	const logs = [];
	const log = (level, msg, ...args) => logs.push([level, msg, ...args]);
	const r = resolveEntrancePlacement(MAP, {
		entranceName: "NoSuchDoor",
		direction: ADIRF.NORTH,
		...SIZE,
		log,
	});
	assert.equal(logs.length, 1);
	assert.equal(logs[0][0], "ERROR");
	assert.match(logs[0][1], /Invalid entrance/);
	assert.equal(logs[0][2], "NoSuchDoor");
	// Map.cpp:298 north: X = XCells*32 = half width, Y = 64.
	assert.deepEqual(r.pos, { x: 2048, y: 64 });
	assert.equal(r.face, -1); // keep current facing
});

test("direction flags pick the map edge — north first (Map.cpp:296)", () => {
	const noLog = resolveEntrancePlacement(MAP, { direction: ADIRF.NORTH | ADIRF.SOUTH, ...SIZE });
	assert.deepEqual(noLog.pos, { x: 2048, y: 64 }); // north wins over south
	assert.deepEqual(resolveEntrancePlacement(MAP, { direction: ADIRF.EAST, ...SIZE }).pos, {
		x: 4096,
		y: 1024,
	});
	assert.deepEqual(resolveEntrancePlacement(MAP, { direction: ADIRF.SOUTH, ...SIZE }).pos, {
		x: 2048,
		y: 2048 - 64,
	});
	assert.deepEqual(resolveEntrancePlacement(MAP, { direction: ADIRF.WEST, ...SIZE }).pos, {
		x: 0,
		y: 1024,
	});
	assert.deepEqual(resolveEntrancePlacement(MAP, { direction: ADIRF.CENTER, ...SIZE }).pos, {
		x: 2048,
		y: 1024,
	});
});

test("no entrance and no direction logs WARNING, lands off the far corner", () => {
	const logs = [];
	const log = (level, msg, ...args) => logs.push([level, msg, ...args]);
	const r = resolveEntrancePlacement(MAP, { ...SIZE, log });
	assert.equal(logs.length, 1);
	assert.equal(logs[0][0], "WARNING");
	assert.match(logs[0][1], /does not exist and direction/);
	assert.equal(logs[0][2], "(none)");
	assert.equal(logs[0][3], 0);
	assert.deepEqual(r.pos, { x: 4096, y: 2048 }); // original engine crashes here
});

test("snapToWalkable: passable point is left untouched", () => {
	const map = fakeMap(() => false); // nothing blocked
	const logs = [];
	assert.deepEqual(
		snapToWalkable(map, { x: 400, y: 300 }, (l, m, ...a) => logs.push([l, m, ...a])),
		{
			x: 400,
			y: 300,
		},
	);
	assert.equal(logs.length, 0);
});

test("snapToWalkable: impassable spawn spirals out to the cell center, logs once", () => {
	// blocked() says true for the cell containing (400,300) only.
	const blocked = (x, y) => Math.floor(x / 16) === 25 && Math.floor(y / 12) === 25;
	const map = fakeMap(blocked);
	const logs = [];
	const p = snapToWalkable(map, { x: 400, y: 300 }, (l, m, ...a) => logs.push([l, m, ...a]));
	assert.notDeepEqual(p, { x: 400, y: 300 });
	assert.equal(Math.floor(p.x / 16) !== 25 || Math.floor(p.y / 12) !== 25, true); // left the bad cell
	assert.equal(logs.length, 1);
	assert.equal(logs[0][0], "WARNING");
	assert.match(logs[0][1], /impassable, snapped/);
});

test("snapToWalkable: fully blocked map logs and keeps the original point", () => {
	const map = fakeMap(() => true);
	const logs = [];
	assert.deepEqual(
		snapToWalkable(map, { x: 10, y: 10 }, (l, m, ...a) => logs.push([l, m, ...a])),
		{
			x: 10,
			y: 10,
		},
	);
	assert.equal(logs.length, 1);
	assert.match(logs[0][1], /no passable cell/);
});

/** Minimal searchmap shim: 64×64 cells of 16×12 px with a predicate. */
function fakeMap(blocked) {
	const W = 16;
	const H = 12;
	const cells = 64;
	return {
		searchmap: {
			inBounds: (cx, cy) => cx >= 0 && cy >= 0 && cx < cells && cy < cells,
			cellFromPixels: (x, y) => ({ cx: Math.floor(x / W), cy: Math.floor(y / H) }),
			cellCenter: (cx, cy) => ({ x: cx * W + W / 2, y: cy * H + H / 2 }),
			isBlocked: (x, y) => blocked(x, y),
		},
	};
}
