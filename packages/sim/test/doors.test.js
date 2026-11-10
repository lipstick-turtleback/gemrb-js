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
	DOOR_DETECTABLE,
	DOOR_FOUND,
	DOOR_HIDDEN,
	DOOR_LOCKED,
	DOOR_LOCKEDINFOTEXT,
	DOOR_OPEN,
	DOOR_SECRET,
	DOOR_TRANSPARENT,
	Door,
	detectTrap,
	HC,
	makeStringsResolver,
	TRIGGER_DETECTED,
	TRIGGER_DISARM_FAILED,
	TRIGGER_DISARMED,
	TRIGGER_ENTERED,
	TRIGGER_FAILEDTOOPEN,
	TRIGGER_TRAP_TRIGGERED,
	TRIGGER_UNLOCKED,
	TYPE,
	tryBashDoor,
	tryPickDoorLock,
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
	// Impeded blocks are SearchmapPoint CELL pairs (:941–955), painted/cleared
	// by the door's own UpdateDoor (Door.cpp:57–63) via searchmap.paintDoor —
	// boot calls SetDoorOpen(false) (AREImporter.cpp:424–428, area-boot).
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

// ──────────────────────── Door open/close (round 70) ────────────────────

/** Fake map: record searchmap paints, InfoPoints, no real searchmap. */
const fakeMap = (infoPoints = [], paints = []) => ({
	searchmap: { paintDoor: (x, y, v) => paints.push({ x, y, v }) },
	infoPoints,
	paints,
});

test("setDoorOpen(false) boot-path: harmlessclosed, closed cells painted, INFO_DOOR set, lock kept at Ticks 0 (Door.cpp:231–272, 65–101)", () => {
	const ip = [{ name: "DOORTRIGGER", flags: 0 }];
	const map = fakeMap(ip);
	const door = new Door(
		doorBlock({
			linkedInfo: "DOORTRIGGER",
			closedImpeded: [{ x: 5, y: 6 }],
			openImpeded: [{ x: 7, y: 8 }],
		}),
	);
	door.ticks = 0; // ARE load (AREImporter.cpp:424–428)
	const { events } = door.setDoorOpen(false, { map });
	assert.deepEqual(
		door.triggers,
		[{ id: 0x9e, param1: 0, param2: 0 }],
		"harmlessclosed, openerID 0",
	);
	// Opaque (no TRANSPARENT) → pmdflags DOOR_OPAQUE|DOOR_IMPASSABLE = 48 on
	// the CLOSED cells; the open set is cleared to IMPASSABLE = 0 (Door.cpp:76–90).
	assert.deepEqual(map.paints, [
		{ x: 7, y: 8, v: 0 },
		{ x: 5, y: 6, v: 48 },
	]);
	assert.equal(ip[0].flags, 2048, "INFO_DOOR set while closed (Door.cpp:96–98)");
	assert.equal(door.isDoorOpen(), false);
	assert.equal(door.isLocked(), true, "auto-unlock needs Ticks > 0 (Door.cpp:255–257)");
	assert.deepEqual(events, [{ kind: "ui", action: "reset-target-mode" }]); // :271
});

test("setDoorOpen(true): harmlessopened+openerId, TRANSPARENT paints 32, INFO_DOOR cleared, auto-unlock at Ticks>0 (Door.cpp:241–258, 76–90)", () => {
	const ip = [{ name: "DOORTRIGGER", flags: 2048 }];
	const map = fakeMap(ip);
	const door = new Door(
		doorBlock({
			flags: DOOR_TRANSPARENT | DOOR_LOCKED | DOOR_OPEN, // already "open" in ARE bits
			linkedInfo: "DOORTRIGGER",
			closedImpeded: [{ x: 5, y: 6 }],
			openImpeded: [{ x: 7, y: 8 }],
		}),
	);
	door.ticks = 11; // live world, not load
	const { events } = door.setDoorOpen(true, { openerId: 42, map });
	assert.deepEqual(
		door.triggers,
		[{ id: 0x9d, param1: 42, param2: 0 }],
		"harmlessopened, opener GID",
	);
	assert.deepEqual(map.paints, [
		{ x: 5, y: 6, v: 0 }, // closed cells cleared (Door.cpp:80–83)
		{ x: 7, y: 8, v: 32 }, // TRANSPARENT ⇒ DOOR_IMPASSABLE only (:76–79)
	]);
	assert.equal(ip[0].flags, 0, "INFO_DOOR cleared while open (Door.cpp:96–97)");
	assert.equal(door.isDoorOpen(), true);
	assert.equal(door.isLocked(), false, "BG2 auto-unlock-on-open (Door.cpp:255–257)");
	assert.equal(events.length, 1);
});

test("trapped doors queue the TRAPED trigger pair opened 0x52 / closed 0x53 (Door.cpp:241, 260–266)", () => {
	const door = new Door(doorBlock({ trapped: 1 }), {});
	door.setDoorOpen(false);
	assert.deepEqual(door.triggers, [{ id: 0x53, param1: 0, param2: 0 }]);
	door.triggers.length = 0;
	door.ticks = 5;
	door.setDoorOpen(true);
	assert.deepEqual(door.triggers, [{ id: 0x52, param1: 0, param2: 0 }]);
});

test("addTrigger=false suppresses the trigger but NOT the auto-unlock (Door.cpp:241–258 nesting)", () => {
	const door = new Door(doorBlock(), {});
	door.ticks = 3;
	door.setDoorOpen(true, { addTrigger: false });
	assert.equal(door.triggers.length, 0, "BCS OpenDoor passes addTrigger=false (Actions.cpp:2590)");
	assert.equal(door.isLocked(), false, "auto-unlock sits OUTSIDE the addTrigger guard");
	const door2 = new Door(doorBlock({ flags: DOOR_OPEN }), {});
	door2.setDoorOpen(false, { addTrigger: false });
	assert.equal(door2.triggers.length, 0);
	assert.equal(door2.isDoorOpen(), false);
});

test("UpdateDoor recenters pos from the state BBox with INTEGER halves, only when the outline exists (Door.cpp:70–75)", () => {
	const door = new Door(
		doorBlock({
			closedBBox: { x: 300, y: 200, w: 21, h: 11 },
			openedBBox: { x: 100, y: 50, w: 10, h: 10 },
			openPolygon: [{ x: 100, y: 50 }], // outline present → pos follows openedBBox
		}),
	);
	assert.deepEqual(door.pos, { x: 310, y: 205 }, "ctor pos: (21/2)|0=10, (11/2)|0=5 (ieWord)");
	door.updateDoor(null); // closed, closedPolygon = [] → NO recenter (Door.cpp:70 `if (outline)`)
	assert.deepEqual(door.pos, { x: 310, y: 205 });
	door.ticks = 1;
	door.setDoorOpen(true, { addTrigger: false });
	assert.deepEqual(door.pos, { x: 105, y: 55 }, "open outline → openedBBox center");
});

test("playsound=true surfaces open/close sounds as events (Door.cpp:109–116, audio unported)", () => {
	const door = new Door(
		doorBlock({
			openSound: "DOOROPEN",
			closeSound: "DOORCLOSE",
			toOpen: [
				{ x: 11, y: 22 },
				{ x: 11, y: 22 },
			],
			flags: 0,
		}),
		{},
	);
	const { events } = door.setDoorOpen(true, { playsound: true, addTrigger: false });
	assert.deepEqual(events[0], { kind: "sound", resRef: "DOOROPEN", pos: { x: 11, y: 22 } });
	const { events: ev2 } = door.setDoorOpen(false, { playsound: true, addTrigger: false });
	assert.deepEqual(ev2[0], { kind: "sound", resRef: "DOORCLOSE", pos: { x: 11, y: 22 } });
	// Empty sound resRef plays nothing (:109 `!Sound.IsEmpty()`).
	const quiet = new Door(doorBlock({ flags: 0 }), {});
	assert.equal(quiet.setDoorOpen(true, { playsound: true, addTrigger: false }).events.length, 1); // ui only
});

test("Door tick inherits Scriptable::Update Ticks++ (Scriptable.cpp:155–163, Map.cpp:574–576)", () => {
	const door = new Door(doorBlock(), {});
	assert.equal(door.ticks, 0);
	door.update({}); // map.js:270 passes the game as ctx; no script slotted
	assert.equal(door.ticks, 1, "door Ticks feed the auto-unlock timer (Door.cpp:255)");
});

// ──────────────────────────── Door::TryUnlock ───────────────────────────

test("tryUnlock: unlocked → true, no key → false, key WITHOUT DOOR_KEY stays in inventory (Door.cpp:274–281)", () => {
	const free = new Door(doorBlock({ flags: 0 }), {});
	assert.equal(free.tryUnlock(actor()), true, "Door.cpp:276");
	const door = new Door(doorBlock({ keyResRef: "KEY01" }), {});
	const noKey = actor({ items: [] });
	assert.equal(door.tryUnlock(noKey), false, "Highlightable.cpp:82/:130");
	const holder = actor({ items: [{ resRef: "key01" }] }); // case-insensitive HasItemCore
	assert.equal(door.tryUnlock(holder), true);
	assert.equal(holder.items.length, 1, "no DOOR_KEY flag → key NOT consumed (Door.cpp:279)");
});

test("tryUnlock: party scan + DOOR_KEY consumes the key (Highlightable.cpp:84–90, Door.cpp:279)", () => {
	const door = new Door(doorBlock({ keyResRef: "KEY01", flags: DOOR_LOCKED | 1024 }), {}); // DOOR_KEY 1024
	const lone = actor({ items: [] });
	const holder = actor({ inv: { items: [{ resref: "KEY01" }] } });
	assert.equal(
		door.tryUnlock(lone, [holder]),
		false,
		"non-party actors can only use their own key",
	);
	assert.equal(
		door.tryUnlock(lone, [lone, holder]),
		true,
		"party members searched (Highlightable.cpp:84–90)",
	);
	assert.equal(holder.inv.items.length, 0, "DOOR_KEY door eats the key (BG2 REVERSE_DOOR off)");
	// Actor with its own party array beats the party param.
	const door2 = new Door(doorBlock({ keyResRef: "KEY02", flags: DOOR_LOCKED | 1024 }), {});
	const buddy = actor({ items: [{ resRef: "KEY02" }] });
	const self = actor({ items: [], party: [buddy] });
	assert.equal(door2.tryUnlock(self), true);
	assert.equal(buddy.items.length, 0);
});

// ────────────────────────── Door::TryPickLock ───────────────────────────

test("tryPickDoorLock: difficulty 100 refuses with HC.DoorNotPickable (Door.cpp:310–315)", () => {
	const door = new Door(doorBlock({ lockDifficulty: 100, flags: 0 }), {});
	const thief = actor({ thieving: { lockpicking: 100 } });
	const r = tryPickDoorLock(door, { actor: thief, tables, feedback: 0xffff, strings });
	assert.equal(r.ok, false);
	assert.equal(r.events[0].strref, HC.DoorNotPickable, "the DOOR string, not ContNotpickable");
	assert.equal(
		door.isLocked(),
		false,
		"refusal never unlocks (Door.cpp:310–314 returns before SetDoorLocked)",
	);
});

test("tryPickDoorLock: custom OpenFailureText shows even at 100, 0xffffffff INVALID falls back (Highlightable.cpp:173, AREImporter.cpp:985–986)", () => {
	const custom = new Door(doorBlock({ lockDifficulty: 100, flags: 0, openFailureText: 123 }), {});
	const thief = actor({ thieving: { lockpicking: 100 } });
	const r = tryPickDoorLock(custom, { actor: thief, tables, feedback: 0xffff, strings });
	assert.equal(r.events[0].strref, 123, "door.LockedStrRef = ARE OpenFailureText");
	const invalid = new Door(doorBlock({ lockDifficulty: 100, flags: 0 }), {}); // parsed 0 → 0xffffffff
	const r2 = tryPickDoorLock(invalid, { actor: thief, tables, feedback: 0xffff, strings });
	assert.equal(r2.events[0].strref, HC.DoorNotPickable, "unsigned INVALID does NOT display");
});

test("tryPickDoorLock: success unlocks the door and queues TRIGGER_UNLOCKED (Door.cpp:314, Highlightable.cpp:203–206)", () => {
	const door = new Door(doorBlock(), {}); // locked, difficulty 10
	const thief = actor({ thieving: { lockpicking: 10 } });
	const r = tryPickDoorLock(door, { actor: thief, tables, feedback: 0xffff, strings });
	assert.equal(r.ok, true, "success on EQUAL stat === difficulty (Highlightable.cpp:195)");
	assert.equal(door.isLocked(), false, "SetDoorLocked(false) (Door.cpp:314)");
	assert.equal(
		r.triggers[0].id,
		TRIGGER_UNLOCKED,
		"unlocked trigger lands on the door at the call site",
	);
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

// ────────────────────────── OpenDoor/CloseDoor ──────────────────────────

const opendoor = () => buildScriptRegistry().actionsByName.get("opendoor");
const closedoor = () => buildScriptRegistry().actionsByName.get("closedoor");

test("OpenDoor: null door → NO release (Actions.cpp:2576–2578)", () => {
	const { world } = makeWorld({ resolveObject: () => null });
	assert.equal(
		opendoor()({ action: { objects: ["DOORX"] }, owner: actor({ map: null }), world }),
		undefined,
		"upstream returns WITHOUT ReleaseCurrentAction — the script retries",
	);
});

test("OpenDoor: locked door without key → NO release, stays closed (Actions.cpp:2583–2589)", () => {
	const { world } = makeWorld();
	const door = new Door(doorBlock({ keyResRef: "KEY01" }), {});
	door.ticks = 2;
	assert.equal(
		opendoor()({ action: { objects: [door] }, owner: actor({ items: [], map: null }), world }),
		undefined,
		"TryUnlock refused → return, no release",
	);
	assert.equal(door.isDoorOpen(), false);
	assert.equal(door.isLocked(), true);
});

test("OpenDoor: success opens WITHOUT any trigger, queues EF_TARGETMODE, releases (Actions.cpp:2579–2591)", () => {
	let resets = 0;
	const { world } = makeWorld({
		resolveObject: (ref) => ref,
		onResetTargetMode: () => resets++,
	});
	const door = new Door(doorBlock({ flags: 0 }), {});
	door.ticks = 4;
	const owner = actor({ globalId: 77, map: null });
	assert.equal(opendoor()({ action: { objects: [door] }, owner, world }), "done");
	assert.equal(door.isDoorOpen(), true);
	assert.equal(door.triggers.length, 0, "addTrigger=false suppresses harmlessopened (:2590)");
	assert.equal(resets, 1, "EF_TARGETMODE projected to the host");
});

test("CloseDoor: success queues harmlessclosed with openerID 0 and releases (Actions.cpp:2602–2610)", () => {
	const { world } = makeWorld();
	const door = new Door(doorBlock({ flags: DOOR_OPEN }), {});
	door.ticks = 4;
	assert.equal(
		closedoor()({ action: { objects: [door] }, owner: actor({ map: null }), world }),
		"done",
	);
	assert.equal(door.isDoorOpen(), false);
	assert.deepEqual(
		door.triggers,
		[{ id: 0x9e, param1: 0, param2: 0 }],
		"addTrigger defaults TRUE (:2609)",
	);
});

test("CloseDoor: null door → NO release; locked-without-key → NO release (Actions.cpp:2598–2600, 2605–2606)", () => {
	const { world: w1 } = makeWorld({ resolveObject: () => null });
	assert.equal(
		closedoor()({ action: { objects: ["X"] }, owner: actor({ map: null }), world: w1 }),
		undefined,
	);
	const { world: w2 } = makeWorld();
	const door = new Door(doorBlock({ keyResRef: "KEY01", flags: DOOR_OPEN | DOOR_LOCKED }), {});
	assert.equal(
		closedoor()({ action: { objects: [door] }, owner: actor({ items: [], map: null }), world: w2 }),
		undefined,
	);
	assert.equal(door.isDoorOpen(), true, "refusal never closes");
});

// ────────────────── ToggleDoor / PickLock (round 71) ───────────────────

const toggledoor = () => buildScriptRegistry().actionsByName.get("toggledoor");
const picklock = () => buildScriptRegistry().actionsByName.get("picklock");

/** Actor in the door's operating range (doorBlock() toOpen is (100,0)). */
const nearActor = (over = {}) =>
	actor({ x: 95, y: 0, setWait: (t) => (over.waits ?? []).push(t), ...over });

test("ToggleDoor: null door RELEASES — unlike OpenDoor's retry (Actions.cpp:2624–2627)", () => {
	const { world } = makeWorld();
	assert.equal(
		toggledoor()({
			action: { int0: 999 },
			owner: { type: TYPE.ACTOR, map: { doors: [] } },
			world,
		}),
		"done",
		"GetDoorByGlobalID miss → ReleaseCurrentAction",
	);
});

test("ToggleDoor: sender is not an Actor → release (Actions.cpp:2614–2618)", () => {
	const { world } = makeWorld();
	assert.equal(
		toggledoor()({ action: { int0: 1 }, owner: { type: TYPE.ITEM, map: { doors: [] } }, world }),
		"done",
	);
});

test("ToggleDoor: locked refusal queues failedtoopen on the door, says DoorLocked, releases without SetWait (Actions.cpp:2632–2646)", () => {
	const { world, shown } = makeWorld();
	const waits = [];
	const door = new Door(doorBlock()); // DOOR_LOCKED, no key → TryUnlock false
	const owner = nearActor({ globalId: 77, map: { doors: [door] }, setWait: (t) => waits.push(t) });
	assert.equal(toggledoor()({ action: { int0: door.globalId }, owner, world }), "done");
	assert.equal(door.isDoorOpen(), false, "the refusal never opens the door");
	assert.deepEqual(
		door.triggers,
		[{ id: TRIGGER_FAILEDTOOPEN, param1: 77, param2: 0 }],
		"trigger_failedtoopen 0xaf on the DOOR with the actor gid (:2640)",
	);
	assert.equal(shown.length, 1, "FT_MISC message (:2638)");
	assert.equal(shown[0].strref, HC.DoorLocked); // identity strings resolver
	assert.equal(waits.length, 0, "the refusal path never SetWaits (:2645)");
});

test("ToggleDoor: DOOR_LOCKEDINFOTEXT shows the custom LockedStrRef ungated (Actions.cpp:2634–2636)", () => {
	const { world, shown } = makeWorld();
	const door = new Door(
		doorBlock({ flags: DOOR_LOCKED | DOOR_LOCKEDINFOTEXT, openFailureText: 1234 }),
		{ globalId: 11 },
	);
	assert.equal(
		toggledoor()({
			action: { int0: 11 },
			owner: nearActor({ map: { doors: [door] } }),
			world,
		}),
		"done",
	);
	assert.equal(shown.length, 1);
	assert.equal(shown[0].strref, 1234, "the ARE OpenFailureText, not HCStrings");
});

test("ToggleDoor: success toggles with playsound+triggers on, and SetWaits before release (Actions.cpp:2647–2654)", () => {
	const { world } = makeWorld();
	const door = new Door(doorBlock({ flags: 0 }), { globalId: 7 });
	const waits = [];
	const owner = nearActor({ globalId: 77, map: { doors: [door] }, setWait: (t) => waits.push(t) });
	assert.equal(toggledoor()({ action: { int0: 7 }, owner, world }), "done");
	assert.equal(door.isDoorOpen(), true);
	assert.deepEqual(
		door.triggers,
		[{ id: 0x9d, param1: 77, param2: 0 }],
		"addTrigger default TRUE + openerId=actor gid — the opposite of OpenDoor (:2647)",
	);
	assert.deepEqual(waits, [1], "SetWait(1) (:2653)");
	// Toggle back: an open door closes with harmlessclosed.
	door.triggers = [];
	assert.equal(toggledoor()({ action: { int0: 7 }, owner, world }), "done");
	assert.equal(door.isDoorOpen(), false);
	assert.deepEqual(door.triggers, [{ id: 0x9e, param1: 77, param2: 0 }]);
});

test("ToggleDoor: out of range walks to the closest approach, no release while the walk runs (Actions.cpp:2648–2652)", () => {
	const { walks } = makeWorld();
	const door = new Door(doorBlock()); // toOpen (100,0) — 100 px from (0,0)
	const owner = actor({
		map: { doors: [door] },
		movable: { walkTo: (p, d) => walks.push({ p, d }), inMove: true },
	});
	assert.equal(
		toggledoor()({ action: { int0: door.globalId }, owner, world: { currentMap: null } }),
		undefined,
		"walk pending → action keeps running",
	);
	assert.deepEqual(walks, [{ p: { x: 100, y: 0 }, d: 40 }], "MoveNearerTo Point overload, 40 px");
	// MNT::None: a walk that never started still releases (GSUtils law).
	owner.movable.inMove = false;
	assert.equal(
		toggledoor()({ action: { int0: door.globalId }, owner, world: { currentMap: null } }),
		"done",
	);
});

test("PickLock: open door releases with no message and no pick (Actions.cpp:2536–2541)", () => {
	const { world, shown } = makeWorld();
	const door = new Door(doorBlock({ flags: DOOR_OPEN | DOOR_LOCKED }), { globalId: 9 });
	const owner = nearActor({ map: { doors: [door] } });
	assert.equal(picklock()({ action: { objects: [door] }, owner, world }), "done");
	assert.equal(door.isLocked(), true, "an open door is never picked");
	assert.equal(shown.length, 0, "upstream prints nothing here");
});

test("PickLock: locked door in range picks it — unlocked trigger on the door, SetWait(1), release (Highlightable.cpp core, Door.cpp:314)", () => {
	const { world, shown } = makeWorld();
	const door = new Door(doorBlock({ flags: DOOR_LOCKED, lockDifficulty: 3 }), { globalId: 9 });
	const waits = [];
	const owner = nearActor({
		globalId: 77,
		map: { doors: [door] },
		thieving: { lockpicking: 50, traps: 0, pickpocket: 0, luck: 0 },
		setWait: (t) => waits.push(t),
	});
	assert.equal(picklock()({ action: { objects: [door] }, owner, world }), "done");
	assert.equal(door.isLocked(), false, "Door::TryPickLock success → SetDoorLocked(false) (:314)");
	assert.deepEqual(door.triggers, [{ id: TRIGGER_UNLOCKED, param1: 77, param2: 0 }]);
	assert(shown.some((s) => s.strref === HC.LockpickDone));
	assert.deepEqual(waits, [1], "SetWait(1) (:2567)");
});

test("PickLock: unlocked target is a no-op but still SetWaits and releases (Actions.cpp:2558–2561)", () => {
	const { world } = makeWorld();
	const door = new Door(doorBlock({ flags: 0 }), { globalId: 9 });
	const waits = [];
	const owner = nearActor({ map: { doors: [door] }, setWait: (t) => waits.push(t) });
	assert.equal(picklock()({ action: { objects: [door] }, owner, world }), "done");
	assert.equal(door.triggers.length, 0, "IsLocked() gate skips the pick entirely");
	assert.deepEqual(waits, [1]);
});

const groundPile = (over = {}) => ({
	type: TYPE.CONTAINER,
	globalId: 42,
	pos: { x: 10, y: 0 },
	flags: CONT_LOCKED,
	lockDifficulty: 3,
	openFailureText: 0xffffffff,
	triggers: [],
	isLocked() {
		return (this.flags & CONT_LOCKED) !== 0;
	},
	addTrigger(id, param1 = 0, param2 = 0) {
		this.triggers.push({ id, param1, param2 });
	},
	...over,
});

test("PickLock: container limb — personal distance, unlock clears CONT_LOCKED, triggers land on the container (Actions.cpp:2543–2546)", () => {
	const { world } = makeWorld();
	const pile = groundPile();
	const owner = actor({ thieving: { lockpicking: 50 }, setWait: () => {} });
	assert.equal(picklock()({ action: { objects: [pile] }, owner, world }), "done");
	assert.equal(
		pile.flags & CONT_LOCKED,
		0,
		"core fallback clears the lock bit (Container.cpp:83–88)",
	);
	assert.deepEqual(pile.triggers, [{ id: TRIGGER_UNLOCKED, param1: 5, param2: 0 }]);
});

test("PickLock: container limb gates on PLAIN Distance — no radius term (Actions.cpp:2545, Core.cpp:36–42)", () => {
	const { world } = makeWorld();
	// 42 px from a circle-size-2 actor: personal distance would be 42−16=26 and
	// pick; upstream Distance(Point,Scriptable) has no radius term → 42 > 40 walks.
	const pile = groundPile({ pos: { x: 42, y: 0 } });
	const walks = [];
	const owner = actor({
		thieving: { lockpicking: 50 },
		movable: { walkTo: (p, d) => walks.push({ p, d }), inMove: true },
		setWait: () => {},
	});
	assert.equal(picklock()({ action: { objects: [pile] }, owner, world }), undefined);
	assert.deepEqual(walks, [{ p: { x: 42, y: 0 }, d: 40 }]);
	assert.equal(pile.isLocked(), true, "no pick happened on the way");
	// Exactly 40 px is in range (≤ MAX_OPERATING_DISTANCE).
	const pile2 = groundPile({ pos: { x: 40, y: 0 } });
	assert.equal(picklock()({ action: { objects: [pile2] }, owner, world }), "done");
	assert.equal(pile2.isLocked(), false);
});

test("PickLock: other target types release, walk branch keeps running (Actions.cpp:2547–2549, 2563–2566)", () => {
	const { world } = makeWorld();
	const actorTarget = actor();
	assert.equal(
		picklock()({ action: { objects: [actorTarget] }, owner: nearActor(), world }),
		"done",
		"ST_ACTOR → default → release (:2547–2549)",
	);
});

test("PickLock: non-Actor sender and unresolved target release (Actions.cpp:2523–2531)", () => {
	const { world } = makeWorld();
	assert.equal(
		picklock()({ action: { objects: [{ type: TYPE.DOOR }] }, owner: { type: TYPE.ITEM }, world }),
		"done",
	);
	const { world: w2 } = makeWorld({ resolveObject: () => null });
	assert.equal(
		picklock()({ action: { objects: ["NOPE"] }, owner: nearActor(), world: w2 }),
		"done",
	);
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

// ───────────────────────── RemoveTraps (round 74) ──────────────────────

const removetraps = () => buildScriptRegistry().actionsByName.get("removetraps");

/** Trapped, detected door at the harness doorBlock (toOpen (100,0)). */
const trappedDoor = (over = {}) =>
	new Door(
		doorBlock({
			flags: 0,
			trapped: 1,
			trapDetected: 1,
			trapRemovalDifficulty: 10,
			...over,
		}),
		{ globalId: 31 },
	);

/** Basher… disarmer: traps skill 80 → half 40, roll 1 (rng 0) → check 41. */
const disarmer = (over = {}) =>
	nearActor({ globalId: 77, thieving: { traps: 80 }, setWait: () => {}, ...over });

const runRemove = (owner, target, world) =>
	removetraps()({ action: { objects: [target] }, owner, world });

test("RemoveTraps: non-Actor sender and unresolved target release (Actions.cpp:2442–2451)", () => {
	const { world } = makeWorld();
	assert.equal(removetraps()({ action: {}, owner: { type: TYPE.ITEM }, world }), "done");
	const w2 = makeWorld({ resolveObject: () => null });
	assert.equal(
		removetraps()({
			action: { objects: [{}] },
			owner: disarmer(),
			world: w2.world,
		}),
		"done",
	);
});

test("RemoveTraps: open door releases silently, no triggers no wait (Actions.cpp:2464–2468)", () => {
	const { world, shown } = makeWorld();
	const door = trappedDoor({ flags: DOOR_OPEN });
	const waits = [];
	const owner = disarmer({ map: { doors: [door] }, setWait: (t) => waits.push(t) });
	assert.equal(runRemove(owner, door, world), "done");
	assert.deepEqual(door.triggers, []);
	assert.equal(door.trapped, 1, "the release limb never disarms");
	assert.deepEqual(waits, [], "release returns before the unconditional SetWait(1)");
	assert.equal(shown.length, 0, "no message — upstream 'already open' is silent");
});

test("RemoveTraps: other target types release (Actions.cpp:2488–2490 — incl. the unported ST_PROXIMITY)", () => {
	const { world } = makeWorld();
	const other = { type: TYPE.ACTOR, pos: { x: 10, y: 0 }, globalId: 9 };
	assert.equal(runRemove(disarmer(), other, world), "done");
});

test("RemoveTraps: trap flags false is a SILENT no-op that still SetWaits and releases (Actions.cpp:2493, 2509–2517)", () => {
	const { world, shown } = makeWorld();
	const cases = [
		{ trapped: 1, trapDetected: 0, why: "undetected" },
		{ trapped: 0, trapDetected: 1, why: "not trapped" },
	];
	for (const c of cases) {
		const door = trappedDoor({ trapped: c.trapped, trapDetected: c.trapDetected });
		const waits = [];
		const owner = disarmer({ map: { doors: [door] }, setWait: (t) => waits.push(t) });
		assert.equal(runRemove(owner, door, world), "done", c.why);
		assert.deepEqual(door.triggers, [], `${c.why}: no disarm trigger`);
		assert.equal(shown.length, 0, `${c.why}: 'no trap here' carries no message`);
		assert.deepEqual(waits, [1], `${c.why}: SetWait(1) runs UNCONDITIONALLY (:2516)`);
	}
});

test("RemoveTraps: trapped+detected in range disarms — DisarmDone, trigger 0x56, SetWait(1) (Highlightable.cpp:296–309)", () => {
	const { world, shown } = makeWorld();
	const door = trappedDoor();
	const waits = [];
	const owner = disarmer({ map: { doors: [door] }, setWait: (t) => waits.push(t) });
	assert.equal(runRemove(owner, door, world), "done");
	assert.equal(door.trapped, 0, "Trapped=0 on success (:298)");
	assert.deepEqual(door.triggers, [{ id: TRIGGER_DISARMED, param1: 77, param2: 0 }]);
	assert.deepEqual(waits, [1]);
	assert.equal(shown.length, 1, "DisarmDone under FT_ANY (:305)");
	assert.equal(shown[0].strref, HC.DisarmDone, "identity STRINGS resolver");
});

test("RemoveTraps: failed disarm SPRINGS the trap — 0x5f+0x4c+0x87, trapped cleared, DisarmFail (Highlightable.cpp:312–318)", () => {
	const { world, shown } = makeWorld();
	// difficulty 100 > check 41 → fail; a scripted door makes TriggerTrap run (:57).
	const door = trappedDoor({ trapRemovalDifficulty: 100, script: "traptst" });
	const owner = disarmer({ map: { doors: [door] } });
	assert.equal(runRemove(owner, door, world), "done");
	assert.deepEqual(
		door.triggers,
		[
			{ id: TRIGGER_DISARM_FAILED, param1: 77, param2: 0 }, // :312
			{ id: TRIGGER_ENTERED, param1: 77, param2: 0 }, // :76 (spring, LastTrigger law)
			{ id: TRIGGER_TRAP_TRIGGERED, param1: 77, param2: 0 }, // :77
		],
		"fail appends the TriggerTrap triggers — the disarm fail springs the trap",
	);
	assert.equal(door.trapped, 0, "non-reset spring spends the trap (:68–69)");
	assert.equal(shown.length, 1);
	assert.equal(shown[0].strref, HC.DisarmFail);
});

test("RemoveTraps: out of range walks the closest approach 40 px and keeps running (Actions.cpp:2513–2514)", () => {
	const { walks } = makeWorld();
	const door = trappedDoor();
	const owner = actor({
		map: { doors: [door] },
		thieving: { traps: 80 },
		movable: { walkTo: (p, d) => walks.push({ p, d }), inMove: true },
	});
	assert.equal(runRemove(owner, door, makeWorld().world), undefined);
	assert.deepEqual(walks, [{ p: { x: 100, y: 0 }, d: 40 }], "MoveNearerTo Point overload");
	assert.equal(door.trapped, 1, "no disarm attempt before arrival");
	owner.movable.inMove = false;
	assert.equal(
		runRemove(owner, door, makeWorld().world),
		"done",
		"MNT::None never started → release",
	);
});

test("RemoveTraps: container limb — plain Pos distance, disarm on the container (Actions.cpp:2473–2477)", () => {
	const { world } = makeWorld();
	const pile = {
		...groundPile(),
		trapped: 1,
		trapDetected: 1,
		trapRemovalDifficulty: 10,
	};
	const waits = [];
	// (0,0) against the pile pos (10,0) — in range; nearActor would walk instead.
	const owner = actor({
		globalId: 77,
		thieving: { traps: 80 },
		setWait: (t) => waits.push(t),
	});
	assert.equal(runRemove(owner, pile, world), "done");
	assert.equal(pile.trapped, 0);
	assert.deepEqual(pile.triggers, [{ id: TRIGGER_DISARMED, param1: 77, param2: 0 }]);
	assert.deepEqual(waits, [1]);
});

test("RemoveTraps: container limb gates on PLAIN Distance — no radius term (Actions.cpp:2476, Core.cpp:36–42)", () => {
	const { world } = makeWorld();
	const pile = {
		...groundPile({ pos: { x: 42, y: 0 } }),
		trapped: 1,
		trapDetected: 1,
	};
	const walks = [];
	const owner = actor({
		thieving: { traps: 80 },
		movable: { walkTo: (p, d) => walks.push({ p, d }), inMove: true },
	});
	assert.equal(runRemove(owner, pile, world), undefined);
	assert.deepEqual(walks, [{ p: { x: 42, y: 0 }, d: 40 }]);
});

test("RemoveTraps: ACTION.ids 28 RemoveTraps(O:Trap*) binds the handler", () => {
	const registry = buildScriptRegistry({ actionIdsText: "28 RemoveTraps(O:Trap*)\n" });
	assert.equal(registry.actionsById.get(28), registry.actionsByName.get("removetraps"));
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
	assert.equal(
		door.isLocked(),
		true,
		"locked stays locked at load: Ticks 0 skips auto-unlock (Door.cpp:255)",
	);
	assert.deepEqual(door.pos, {
		x: target.closedBBox.x + ((target.closedBBox.w / 2) | 0),
		y: target.closedBBox.y + ((target.closedBBox.h / 2) | 0),
	}); // ieWord integer halves (Door.cpp:70–74), w=37 here
	// ARE load paints every door into its OWN state via
	// SetDoorOpen(IsOpen(), false, 0) (AREImporter.cpp:1627–1631 for v3; the
	// v1 path :424–428 is the same law) and addTrigger defaults TRUE
	// (Door.h:98), so each untrapped closed door queued trigger_harmlessclosed
	// with openerID 0 — upstream does the same (the door scripts in AR0700 are
	// idle). AR0700 authors no DOOR_OPEN door, so every one boots closed.
	for (const d of map.doors) {
		assert.equal(d.isDoorOpen(), false, `${d.scriptName}: booted closed`);
		assert.equal(d.ticks, 0, `${d.scriptName}: no tick ran before boot paint`);
		assert.deepEqual(
			d.triggers,
			[{ id: 0x9e, param1: 0, param2: 0 }],
			`${d.scriptName}: harmlessclosed`,
		);
		// All eight doors link a "Tran…" InfoPoint; UpdateDoor (:91–98)
		// must have flagged INFO_DOOR on the exact script-name match.
		const ip = map.infoPoints.find((p) => p.name === d.linkedInfo);
		assert.ok(ip, `${d.scriptName}: linkedInfo "${d.linkedInfo}" names an InfoPoint`);
		assert.ok(ip.flags & 2048, `${d.scriptName}: INFO_DOOR set while closed`);
	}
});

test("AR2900 boot law: ARE-authored DOOR_OPEN doors boot OPEN (AREImporter.cpp:1627–1631, Door.h:18)", {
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
	const bytes = await scheduler.getBytes("AR2900", TYPE_BY_EXT.are);
	const are = parseAre({ name: "ar2900", bytes });
	const entities = parseAreEntities(bytes, are);

	// The Watcher's Temple eyes are the demo's DOOR_OPEN-authored doors: five
	// of six (EYE01–EYE05, flags 0x1) — the only areas-wide census hit.
	const authored = entities.doors.filter((d) => (d.flags & 1) !== 0);
	assert.equal(authored.length, 5, "demo census: five authored-open doors");
	assert.equal(entities.doors.length, 6);

	const { Game, bootArea } = await import("@grb/sim");
	const game = new Game({ rng: () => 0.5 });
	const { map } = await bootArea({ scheduler, game, areaResRef: "AR2900" });
	assert.equal(map.doors.length, 6);

	// The boot call is SetDoorOpen(door->IsOpen(), false, 0) — TileMap::AddDoor
	// copies Flags verbatim, so the model's open state must equal the ARE bit
	// for every door, with no tick run (Door.cpp:255 Ticks 0 skips auto-unlock
	// of these unlocked doors) and the harmlessOPENED trigger (0x9d,
	// Door.cpp:260–266) queued instead of harmlessclosed.
	for (const d of map.doors) {
		const block = entities.doors.find((b) => b.shortName === d.name);
		assert.ok(block, `${d.name}: ARE block`);
		assert.equal(d.isDoorOpen(), (block.flags & 1) !== 0, `${d.name}: boots in its authored state`);
		assert.equal(d.ticks, 0);
		const id = d.isDoorOpen() ? 0x9d : 0x9e;
		assert.deepEqual(
			d.triggers,
			[{ id, param1: 0, param2: 0 }],
			`${d.name}: harmless ${d.isDoorOpen() ? "opened" : "closed"}`,
		);
	}
});

// ────────────────── Door::HitTest (round 73) ────────────────────

test("Door::HitTest: DOOR_HIDDEN can never be hit (Door.cpp:173–175)", () => {
	const door = new Door(doorBlock({ flags: DOOR_LOCKED | DOOR_HIDDEN }), { globalId: 9 });
	assert.equal(door.hitTest({ x: 305, y: 205 }), false, "even dead-center in the bbox");
});

test("Door::HitTest: no state polygon → the CURRENT state's bbox, half-open (Door.cpp:177–187, Region.h:139)", () => {
	const door = new Door(doorBlock({ flags: DOOR_LOCKED }), { globalId: 9 });
	assert.equal(door.hitTest({ x: 301, y: 205 }), true, "closedBBox interior (closed state)");
	assert.equal(door.hitTest({ x: 299, y: 205 }), false, "left of bbox");
	assert.equal(
		door.hitTest({ x: 320, y: 205 }),
		false,
		"far edge exclusive: x < X+W (Region.h:139)",
	);
	assert.equal(door.hitTest({ x: 301, y: 210 }), false, "bottom edge exclusive");
	door.flags |= DOOR_OPEN; // state flip alone switches the fallback bbox leg
	const opened = new Door(
		doorBlock({ flags: DOOR_OPEN, openedBBox: { x: 0, y: 0, w: 10, h: 10 } }),
		{ globalId: 9 },
	);
	assert.equal(opened.hitTest({ x: 5, y: 5 }), true, "openedBBox while open");
	assert.equal(opened.hitTest({ x: 305, y: 205 }), false, "closedBBox ignored while open");
});

test("Door::HitTest: the state polygon wins over the bbox when present (Door.cpp:177–181)", () => {
	const poly = [
		{ x: 0, y: 0 },
		{ x: 20, y: 0 },
		{ x: 20, y: 20 },
		{ x: 0, y: 20 },
	];
	const door = new Door(
		doorBlock({ closedPolygon: poly, openedBBox: { x: 100, y: 100, w: 40, h: 20 } }),
		{ globalId: 9 },
	);
	assert.equal(door.hitTest({ x: 10, y: 10 }), true, "inside the closed trigger polygon");
	assert.equal(door.hitTest({ x: 305, y: 205 }), false, "closedBBox ignored — polygon took over");
	door.flags |= DOOR_OPEN; // open state → openPolygon (empty here) → openedBBox fallback
	assert.equal(door.hitTest({ x: 305, y: 205 }), false, "closedBBox unused while open");
	assert.equal(door.hitTest({ x: 110, y: 110 }), true, "openedBBox interior while open");
});

// ── Round 75: trap detection on doors (Door.cpp:137–142, 283–297) ──────────

test("Door.canDetectTrap: DOOR_DETECTABLE && Trapped, difficulty ignored (Door.cpp:137–142)", () => {
	const base = { script: "d0100", trapped: 1, trapDetectionDifficulty: 0 };
	const det = new Door(doorBlock({ ...base, flags: DOOR_DETECTABLE }));
	assert.equal(det.canDetectTrap(), true); // :141 — DETECTABLE + trapped
	const plain = new Door(doorBlock({ ...base, flags: 0 }));
	assert.equal(plain.canDetectTrap(), false, "no DOOR_DETECTABLE → undetectable");
	const clean = new Door(doorBlock({ ...base, flags: DOOR_DETECTABLE, trapped: 0 }));
	assert.equal(clean.canDetectTrap(), false, "not trapped → nothing to detect");
});

test("detectTrap runs the Door override via virtual dispatch, not the container law", () => {
	// Door.cpp:137–142: detectable by flag even with difficulty 0; and a
	// DOOR_DETECTABLE door with difficulty 255 still yields to skill 256
	// (Highlightable.cpp:219 keeps 256 unclamped; check 128+1..128 > 255
	// only fails on the impossible 0 roll — deterministic rng here).
	const door = new Door(
		doorBlock({
			flags: DOOR_DETECTABLE,
			trapped: 1,
			trapDetectionDifficulty: 255,
			script: "d0100",
		}),
	);
	const rng = () => 0.999999; // floor(0.999999×128)=127 → check = 128 + 1 + 127 = 256
	const r = detectTrap(door, { skill: 256, actorId: 7, rng, feedback: 0, strings });
	assert.equal(r.detected, true, "skill 256 sentinel beats any 8-bit difficulty");
	assert.equal(door.trapDetected, 1); // Highlightable.cpp:232
	assert.deepEqual(r.triggers, [{ id: TRIGGER_DETECTED, param: 7 }]); // :233 (host stamps via addTrigger)
	// Undetectable door (no flag) never gets there despite trapped+difficulty
	// (whereas the container law would, Container.cpp:177):
	const hidden = new Door(
		doorBlock({ flags: 0, trapped: 1, trapDetectionDifficulty: 3, script: "d0101" }),
	);
	const r2 = detectTrap(hidden, { skill: 256, actorId: 7, rng, feedback: 0, strings });
	assert.equal(r2.detected, false, "Door::CanDetectTrap override says no");
	assert.deepEqual(hidden.triggers, []);
	// Plain containers keep the container law (diff 0 → undetectable).
	const chest = { trapped: 1, trapDetectionDifficulty: 0, script: "d0102" };
	assert.equal(
		detectTrap(chest, { skill: 256, actorId: 7, rng, feedback: 0, strings }).detected,
		false,
	);
});

test("Door.tryDetectSecret: secret-only, skill > (signed) discoveryDiff, DOOR_FOUND + 0x54 (Door.cpp:283–297)", () => {
	const base = { flags: DOOR_SECRET, discoveryDifficulty: 100 };
	const notSecret = new Door(doorBlock({ ...base, flags: 0 }));
	assert.equal(notSecret.tryDetectSecret(256, 9), false, "non-secret door bails :285");

	const secret = new Door(doorBlock(base));
	assert.equal(secret.visible(), false, "secret + not found → invisible (Door.cpp:299–302)");
	assert.equal(
		secret.tryDetectSecret(100, 9),
		false,
		"skill must be strictly > DiscoveryDiff :287",
	);
	assert.equal(secret.flags & DOOR_FOUND, 0, "failed roll leaves the door hidden");
	assert.deepEqual(secret.triggers, []);
	assert.equal(secret.tryDetectSecret(101, 9), true, "skill > DiscoveryDiff finds it :287");
	assert.notEqual(secret.flags & DOOR_FOUND, 0, "DOOR_FOUND set :288");
	assert.equal(secret.visible(), true, "found → visible");
	// :293 BG2 branch: trigger_detected with the ACTOR id (EE branch :291
	// would use the door's own globalID — HAS_EE_EFFECTS is false on BG2).
	assert.deepEqual(secret.triggers, [{ id: TRIGGER_DETECTED, param1: 9, param2: 0 }]);
	// Already-visible door bails at :286 even against a huge skill.
	assert.equal(secret.tryDetectSecret(256, 9), false);
	assert.equal(secret.triggers.length, 1, "no second trigger");

	// (signed) DiscoveryDiff quirk: 0xFFFF reads -1, so skill 0 beats it :287.
	const wrapped = new Door(doorBlock({ flags: DOOR_SECRET, discoveryDifficulty: 0xffff }));
	assert.equal(
		wrapped.tryDetectSecret(0, 9),
		true,
		"16-bit word wraps negative under the signed cast",
	);
});
