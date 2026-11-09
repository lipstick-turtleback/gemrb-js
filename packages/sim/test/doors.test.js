// Door laws (round 69): the ARE door record decode, the Door model
// (scriptName/Pos/lock flags/GetClosestApproach), the door variant of
// Highlightable::TryBashLock (Door::TryBashLock), the BashDoor BCS action,
// and AttackCore's door/container lock-mount limb. Behavior follows
// docs/engine/specs/bcs-interpreter.md §12 + decisions.md 2026-11-09.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";

import { parseAre, parseAreEntities } from "@grb/core";
import {
	buildScriptRegistry,
	CONT_LOCKED,
	DOOR_BROKEN,
	DOOR_LOCKED,
	DOOR_OPEN,
	DOOR_TRANSPARENT,
	Door,
	HC,
	makeStringsResolver,
	TRIGGER_UNLOCKED,
	TYPE,
	tryBashDoor,
} from "@grb/sim";

const strings = makeStringsResolver(null); // identity fallback (deviation 4)

/** rng returning a scripted sequence (last value repeats). */
const seq = (values) => {
	let i = 0;
	return () => values[Math.min(i++, values.length - 1)];
};

/** Thieving tables copy (thieving.test.js shape): col 2 = STR→THAC0-ish
 * bonus rows 0..17, row 0 = 0 → a str-0 basher always gets bonus 0. */
const tables = {
	maximumAbility: 18,
	strmod: (() => {
		const rows = 19;
		const out = new Array(4 * rows).fill(0);
		for (let i = 0; i < rows; i++) out[2 * rows + i] = i;
		return out;
	})(),
};

/** Minimal Door record block (ARE decode shape) with overrides. */
const doorBlock = (over = {}) => ({
	longName: "DoorTest",
	shortName: "DOOR0100",
	flags: DOOR_LOCKED,
	lockDifficulty: 10,
	closedBBox: { x: 300, y: 200, w: 20, h: 10 },
	openedBBox: { x: 300, y: 200, w: 20, h: 10 },
	toOpen: [
		{ x: 100, y: 0 },
		{ x: 100, y: 0 },
	],
	...over,
});

const actor = (over = {}) => ({
	type: TYPE.ACTOR,
	globalId: 5,
	strength: 0,
	strengthExtra: 0,
	x: 0,
	y: 0,
	circleSize: 2, // CircleSize2Radius 4 (Selectable.cpp:18–26)
	...over,
});

// ────────────────────────────── ARE decode ──────────────────────────────

test("ARE decode: gemrb-demo ar0100 ships one door (AREImporter.cpp:802–993)", async () => {
	const path = new URL("../../core/test/fixtures/gemrb-demo/override/ar0100.are", import.meta.url);
	const bytes = new Uint8Array(await fs.readFile(path));
	const entities = parseAreEntities(bytes, parseAre({ name: "ar0100", bytes }));
	assert.equal(entities.doors.length, 1);
	const d = entities.doors[0];
	// ieVariable longName @0 keeps case (MakeVariable, ie_types.h:198–209).
	assert.equal(d.longName, "Swirldoor");
	assert.equal(d.shortName, "SWIRDOOR");
	// ar0100 is outdoor → AREImporter.cpp:846 forced DOOR_TRANSPARENT.
	assert.equal(d.flags, DOOR_TRANSPARENT);
	assert.equal(d.lockDifficulty, 0); // lockRemoval @140 → LockDifficulty (:990)
	assert.equal(d.discoveryDifficulty, 0);
	assert.equal(d.hp, 0);
	assert.equal(d.ac, 0);
	assert.equal(d.script, ""); // scriptResRef @128 (stored, not ticked — deviation)
	assert.equal(d.openFailureText, 0xffffffff); // 0 → -1 rewrite for !UseAsLibrary (:986)
	assert.equal(d.keyResRef, "");
	assert.equal(d.openSound, "SPELL_02");
	assert.equal(d.closeSound, "");
	assert.equal(d.cursor, 30);
	assert.deepEqual(d.toOpen, [
		{ x: 533, y: 360 },
		{ x: 533, y: 360 },
	]);
	assert.deepEqual(d.closedBBox, { x: 350, y: 150, w: 10, h: 10 });
	// Impeded blocks are SearchmapPoint CELL pairs (:941–955), consumed by
	// the boot loop's searchmap.setDoorBlocked(x, y, true).
	assert.ok(d.closedImpeded.length > 0);
	assert.deepEqual(d.closedImpeded[0], { x: 31, y: 29 });
	assert.equal(d.openImpeded.length, 0);
});

// ────────────────────────────── Door model ──────────────────────────────

test("Door model: scriptName case-preserved, Pos = closedBBox center (TileMap.cpp:54–65, Door.cpp:70–74)", () => {
	const door = new Door(doorBlock({ longName: "Swirldoor" }));
	assert.equal(door.type, TYPE.DOOR); // Scriptable.h:106–114 (ST_DOOR 4)
	assert.equal(door.scriptName, "Swirldoor"); // case preserved (NOT uppercased)
	assert.equal(door.name, "DOOR0100"); // shortName → SetName
	assert.deepEqual(door.pos, { x: 310, y: 205 }); // 300+20/2, 200+10/2
	// MakeVariable: whitespace dropped, 32-byte truncation.
	const messy = new Door(doorBlock({ longName: "Door 0708 abcdefghijklmnopqrstuvwxyz0123456789" }));
	assert.equal(messy.scriptName, "Door0708abcdefghijklmnopqrstuvwx"); // 8 + 24 chars = 32-byte truncation
});

test("Door.isLocked/setDoorLocked: flag-only, flips when state differs (Door.h:43, Door.cpp:144–160)", () => {
	const door = new Door(doorBlock({ flags: DOOR_TRANSPARENT | 64 | DOOR_LOCKED })); // 578, the AR0700 shape
	assert.equal(door.isLocked(), true);
	door.setDoorLocked(true); // already locked → no-op
	assert.equal(door.flags, 578);
	door.setDoorLocked(false);
	assert.equal(door.isLocked(), false);
	assert.equal(door.flags, DOOR_TRANSPARENT | 64); // other bits untouched, OPEN never touched
	door.setDoorLocked(false); // already open-ish → no-op again
	assert.equal(door.flags, DOOR_TRANSPARENT | 64);
});

test("Door.closestApproach: nearer toOpen, PLAIN hypot, no radius term (Door.cpp:352–361)", () => {
	const door = new Door(
		doorBlock({
			toOpen: [
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
			],
		}),
	);
	const src = { x: 90, y: 0, circleSize: 2 }; // r would be 16 px if PersonalDistance were used
	let r = door.closestApproach(src);
	assert.deepEqual(r.pos, { x: 100, y: 0 });
	assert.equal(r.distance, 10); // plain hypot — no 4×radius subtraction
	r = door.closestApproach({ x: -1, y: 0, circleSize: 2 });
	assert.deepEqual(r.pos, { x: 0, y: 0 });
	assert.equal(r.distance, 1);
});

// ──────────────────────────── Door::TryBashLock ─────────────────────────

test("tryBashDoor: fail keeps the door locked, DisplayMsg failStr only (Highlightable.cpp:134–167, Door.cpp:317–324)", () => {
	const door = new Door(doorBlock());
	const res = tryBashDoor(door, {
		actor: actor(),
		rng: seq([0]), // roll = 1 + 0 bonus < 10
		tables,
		feedback: 0xffff,
		strings,
	});
	assert.equal(res.ok, false);
	assert.equal(door.isLocked(), true);
	assert.equal(door.flags & DOOR_BROKEN, 0);
	assert.deepEqual(res.triggers, []);
	assert.equal(res.events.length, 1);
	assert.equal(res.events[0].strref, HC.DoorBashFail); // 89
});

test("tryBashDoor: success unlocks + marks BROKEN but never opens the door (Door.cpp:320–322)", () => {
	const door = new Door(doorBlock({ flags: DOOR_TRANSPARENT | DOOR_LOCKED }));
	const res = tryBashDoor(door, {
		actor: actor(),
		rng: seq([0.999999]), // roll = 10 ≥ 10
		tables,
		feedback: 0xffff,
		strings,
	});
	assert.equal(res.ok, true);
	assert.equal(door.isLocked(), false); // SetDoorLocked(false, true)
	assert.equal(door.flags & DOOR_BROKEN, DOOR_BROKEN); // Flags |= DOOR_BROKEN
	assert.equal(door.flags & DOOR_OPEN, 0); // bash forces, it does not open
	assert.deepEqual(res.triggers, [{ id: TRIGGER_UNLOCKED, param: 5 }]); // actor->GetGlobalID()
	const display = res.events.find((e) => e.kind === "display");
	assert.equal(display.strref, HC.DoorBashDone); // 88
	assert.ok(res.events.some((e) => e.kind === "ui" && e.action === "reset-target-mode"));
});

test("tryBashDoor: bashing an UNLOCKED door still succeeds (Highlightable.cpp:152 — roll ≥ 0 ≠ 100)", () => {
	const door = new Door(doorBlock({ flags: DOOR_TRANSPARENT, lockDifficulty: 0 }));
	const res = tryBashDoor(door, {
		actor: actor(),
		rng: seq([0]), // roll 1 — ≥ 0, not the 100 case
		tables,
		feedback: 0,
		strings,
	});
	assert.equal(res.ok, true); // upstream law kept verbatim
	assert.equal(door.flags & DOOR_BROKEN, DOOR_BROKEN);
});

test("tryBashDoor: difficulty 100 is bash-proof (Highlightable.cpp:152)", () => {
	const door = new Door(doorBlock({ lockDifficulty: 100 }));
	const res = tryBashDoor(door, {
		actor: actor({ strength: 25, strengthExtra: 100 }),
		rng: seq([0.999999]),
		tables,
		feedback: 0,
		strings,
	});
	assert.equal(res.ok, false);
	assert.equal(door.isLocked(), true);
});

// ───────────────────────────── BashDoor action ──────────────────────────

const makeWorld = (over = {}) => {
	const shown = [];
	const walks = [];
	return {
		shown,
		walks,
		world: {
			resolveObject: (ref) => ref,
			rng: seq([0]),
			feedbackLevel: 0xffff,
			thieving: { tables, strings },
			onDisplayString: (ev) => shown.push(ev),
			...over,
		},
	};
};

const bashdoor = () => buildScriptRegistry().actionsByName.get("bashdoor");
const runBash = (owner, target, world) =>
	bashdoor()({ action: { objects: [target] }, owner, world });

test("BashDoor: beyond 40 px → MoveNearerTo(Point) raw WalkTo, keeps blocking (Actions.cpp:6629–6635, GSUtils.cpp:1650–1680)", () => {
	const owner = actor({ movable: { walkTo: null, inMove: true }, x: 0, y: 0 });
	const calls = [];
	owner.movable = {
		walkTo: (p, d) => calls.push({ p, d }),
		inMove: true,
	};
	const { world } = makeWorld();
	const door = new Door(
		doorBlock({
			toOpen: [
				{ x: 100, y: 0 },
				{ x: 100, y: 0 },
			],
		}),
	);
	const ret = runBash(owner, door, world);
	assert.equal(ret, undefined, "walking — action stays queued");
	assert.equal(calls.length, 1);
	assert.deepEqual(calls[0].p, { x: 100, y: 0 }); // the toOpen waypoint, not the door Pos
	assert.equal(calls[0].d, 40); // MAX_OPERATING_DISTANCE raw — NO radius term (Point overload)
	assert.equal(door.isLocked(), true, "no bash before arrival");
});

test("BashDoor: walk never started (InMove false) → release (GSUtils.cpp:1672–1679, MNT::None)", () => {
	const owner = actor({ movable: { walkTo: () => {}, inMove: false } });
	const { world } = makeWorld();
	const door = new Door(
		doorBlock({
			toOpen: [
				{ x: 100, y: 0 },
				{ x: 100, y: 0 },
			],
		}),
	);
	assert.equal(runBash(owner, door, world), "done");
});

test("BashDoor: door distance uses PLAIN hypot but container uses PersonalDistance (Door.cpp:352–361 vs Core.cpp:78–96)", () => {
	// Same 45 px geometry; owner circleSize 2 → radius 4 → PersonalDistance 45−16=29.
	const walkOwner = actor({ movable: { walkTo: () => {}, inMove: true } });
	const { world: w1 } = makeWorld({ rng: seq([0.999999]) });
	const door = new Door(
		doorBlock({
			toOpen: [
				{ x: 45, y: 0 },
				{ x: 45, y: 0 },
			],
		}),
	);
	assert.equal(
		runBash(walkOwner, door, w1),
		undefined,
		"plain 45 > 40 → the door path still walks (no radius subtraction)",
	);
	const bashOwner = actor({ movable: { walkTo: () => {}, inMove: true } });
	const { world: w2 } = makeWorld({ rng: seq([0.999999]) });
	const container = {
		type: TYPE.CONTAINER,
		globalId: 9,
		pos: { x: 45, y: 0 },
		flags: CONT_LOCKED,
		lockDifficulty: 10,
		isLocked() {
			return (this.flags & CONT_LOCKED) !== 0;
		},
		addTrigger() {},
	};
	assert.equal(
		runBash(bashOwner, container, w2),
		"done",
		"PersonalDistance 29 ≤ 40 → bashes straight away",
	);
	assert.equal(container.flags & CONT_LOCKED, 0, "success cleared CONT_LOCKED");
});

test("BashDoor: in range → bash, triggers land on the DOOR, release either way (Highlightable.cpp:160, Actions.cpp:6641)", () => {
	const owner = actor({ movable: { walkTo: () => {}, inMove: true } });
	const { world, shown } = makeWorld({ rng: seq([0]) });
	const door = new Door(
		doorBlock({
			toOpen: [
				{ x: 20, y: 0 },
				{ x: 20, y: 0 },
			],
		}),
	);
	assert.equal(runBash(owner, door, world), "done", "release even on a failed bash");
	assert.equal(door.isLocked(), true);
	assert.equal(door.triggers.length, 0); // fail → no trigger_unlocked
	assert.equal(shown.length, 1);
	assert.equal(shown[0].strref, HC.DoorBashFail);
	assert.equal(shown[0].owner, owner); // DisplayMsgAtLocation(…, actor) — speaker is the basher

	const winOwner = actor({ movable: { walkTo: () => {}, inMove: true } });
	const { world: w2, shown: shown2 } = makeWorld({ rng: seq([0.999999]) });
	const winDoor = new Door(
		doorBlock({
			toOpen: [
				{ x: 20, y: 0 },
				{ x: 20, y: 0 },
			],
		}),
	);
	assert.equal(runBash(winOwner, winDoor, w2), "done");
	assert.equal(
		winDoor.triggers.length,
		1,
		"trigger_unlocked queued ON THE DOOR (Highlightable.cpp:160)",
	);
	assert.deepEqual(winDoor.triggers[0], { id: TRIGGER_UNLOCKED, param1: 5, param2: 0 });
	assert.ok(shown2.some((ev) => ev.strref === HC.DoorBashDone));
});

test("BashDoor: no target / non-actor sender / other target type → release (Actions.cpp:6598–6631)", () => {
	const owner = actor({ movable: { walkTo: () => {}, inMove: true } });
	const { world } = makeWorld({ resolveObject: () => null });
	assert.equal(
		bashdoor()({ action: { objects: [{}] }, owner, world }),
		"done",
		"GetScriptableFromObject null → release",
	);
	const { world: w2 } = makeWorld();
	const door = new Door(doorBlock());
	assert.equal(
		runBash({ type: TYPE.CONTAINER, x: 0, y: 0 }, door, w2),
		"done",
		"sender not an Actor → release",
	);
	const other = { type: TYPE.ACTOR, x: 0, y: 0, globalId: 1 };
	assert.equal(runBash(owner, other, w2), "done", "ST_ACTOR target → release");
});

// ─────────────────────── AttackCore lock-mount limb ─────────────────────

test("Attack: door mount gets +10 ft and walks with NO target radius term (GSUtils.cpp:1569–1571, 1582–1590)", () => {
	const owner = actor({ movable: { walkTo: null, inMove: true } });
	const calls = [];
	owner.movable = { walkTo: (p, d) => calls.push({ p, d }), inMove: true };
	const { world } = makeWorld();
	// Fists: range 1 ft + 10 = 11 ft; straight north → 12 px/ft → 132 px;
	// MoveNearerTo SCRIPTABLE overload: + 3×r(4)=12 for the mover, 0 for the
	// non-actor door (GSUtils.cpp:1636–1642) → 144.
	// Door Pos at (0, 384) — straight up: Feet2Pixels(11, π/2) = 11 × 12 px/ft
	// exactly (the ellipse's minor axis), so the stop distance is a round 144.
	const door = new Door(doorBlock({ closedBBox: { x: -2, y: 382, w: 4, h: 4 } })); // pos (0, 384)
	const attack = buildScriptRegistry().actionsByName.get("attack");
	assert.equal(attack({ action: { objects: [door] }, owner, world }), undefined, "walking");
	assert.equal(calls.length, 1);
	assert.deepEqual(calls[0].p, { x: 0, y: 384 }); // walks toward the door Pos, not toOpen
	assert.equal(
		calls[0].d,
		132 + 3 * 4,
		"nearerGoalPx: 132 px range + mover 3×r only — door is not ST_ACTOR",
	);
});

test("Attack: in-range LOCKED door is bashed, not swung, and the action releases either way (GSUtils.cpp:1590–1597)", () => {
	// Door Pos at (100,0): hypot 100 ≤ feetToPixels(11, 0) = 176, minus owner
	// radius 16 → in range on the first pass.
	const door = new Door(
		doorBlock({
			closedBBox: { x: 98, y: -2, w: 4, h: 4 },
			toOpen: [
				{ x: 100, y: 0 },
				{ x: 100, y: 0 },
			],
		}),
	);
	const owner = actor({ movable: { walkTo: () => {}, inMove: true } });
	const { world, shown } = makeWorld({ rng: seq([0]) });
	const attack = buildScriptRegistry().actionsByName.get("attack");
	assert.equal(attack({ action: { objects: [door] }, owner, world }), "done");
	assert.equal(shown.length, 1, "bash attempted: DoorBashFail displayed");
	assert.equal(shown[0].strref, HC.DoorBashFail);
	assert.equal(door.isLocked(), true, "failed bash keeps the lock");

	// UNLOCKED door in range: no bash, but the action STILL releases (:1594).
	const free = new Door(
		doorBlock({ flags: 0, lockDifficulty: 0, closedBBox: { x: 98, y: -2, w: 4, h: 4 } }),
	);
	const { world: w2, shown: shown2 } = makeWorld({ rng: seq([0.999999]) });
	assert.equal(
		attack({ action: { objects: [free] }, owner, world: w2 }),
		"done",
		"unlocked mount → release with no bash",
	);
	assert.equal(shown2.length, 0, "no display — TryBashLock never ran");
	assert.equal(free.flags & DOOR_BROKEN, 0);
});

test("TYPE table pinned to Scriptable.h:106–114 (ST_ACTOR…ST_ANY)", () => {
	assert.deepEqual(
		[
			TYPE.ACTOR,
			TYPE.PROXIMITY,
			TYPE.TRIGGER,
			TYPE.TRAVEL,
			TYPE.DOOR,
			TYPE.CONTAINER,
			TYPE.AREA,
			TYPE.GLOBAL,
			TYPE.ANY,
		],
		[0, 1, 2, 3, 4, 5, 6, 7, 8],
	);
});

// ─────────────────────────── real-disc census ───────────────────────────

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;

test("AR0700 census: 8 doors decode, Door0708 is the locked bash target (AREImporter.cpp:802–993)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@grb/core");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const bytes = await scheduler.getBytes("AR0700", TYPE_BY_EXT.are);
	const are = parseAre({ name: "ar0700", bytes });
	assert.equal(are.areaType & 8, 8, "AR0700 is outdoor → every door forced TRANSPARENT");
	const entities = parseAreEntities(bytes, are);
	assert.equal(
		entities.doors.length,
		8,
		"stride-0xc8 door record census (doorsOffset 30708 + 8×200 = vertsOffset)",
	);
	for (const d of entities.doors) {
		assert.ok(d.flags & DOOR_TRANSPARENT, `${d.longName}: outdoor TRANSPARENT bit`);
		// All eight demo doors park both waypoints on one point.
		assert.deepEqual(d.toOpen[0], d.toOpen[1], `${d.longName}: toOpen pair`);
		assert.equal(d.openFailureText, 0xffffffff, `${d.longName}: 0 → -1 fail-text rewrite`);
	}
	const target = entities.doors.find((d) => d.longName === "Door0708");
	assert.ok(target, "Door0708 present");
	assert.equal(target.shortName, "DOOR0710");
	assert.equal(target.flags, DOOR_TRANSPARENT | 64 | DOOR_LOCKED); // 578: TRANSPARENT|LINKED|LOCKED
	assert.equal(target.lockDifficulty, 60);

	// Boot path: the door becomes a model Door, resolvable by scriptName.
	const { Game, bootArea } = await import("@grb/sim");
	const game = new Game({ rng: () => 0.5 });
	const { map } = await bootArea({ scheduler, game, areaResRef: "AR0700" });
	assert.equal(map.doors.length, 8);
	const door = game.findScriptableByName("DOOR0708"); // host case-insensitive extension
	assert.ok(door instanceof Door, "case-insensitive resolve finds the model Door");
	assert.equal(door.scriptName, "Door0708", "model keeps the ARE record's case");
	assert.equal(door.lockDifficulty, 60);
	assert.equal(door.isLocked(), true);
	assert.deepEqual(door.pos, {
		x: target.closedBBox.x + target.closedBBox.w / 2,
		y: target.closedBBox.y + target.closedBBox.h / 2,
	});
});
