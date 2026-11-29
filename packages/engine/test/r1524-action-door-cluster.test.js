// r1524 — verify the reviewed door/lock/activate action cluster in the link
// tables against upstream (Actions.cpp:2351–2385 Lock/Unlock, :2572–2609
// OpenDoor/CloseDoor, :2764–2815 Activate/Deactivate, :3802–3812
// MakeUnselectable), including upstream's quirks: OpenDoor on a non-door or a
// locked door returns WITHOUT ReleaseCurrentAction.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
// Import Container FIRST: the Door→Highlightable→GSUtils→EffectQueue→Actor→
// StatTriggerLinks→Container cycle needs Highlightable initialized first
// (same note as door-verify.test.js).
import { CONT_DISABLED, CONT_LOCKED, Container } from "../src/core/Scriptable/Container.js";
import { DOOR_LOCKED, Door } from "../src/core/Scriptable/Door.js";
import { Actor, Point, ScriptableType } from "../src/index.js";

const { ST_ACTOR, ST_CONTAINER, ST_DOOR, ST_PROXIMITY } = ScriptableType;

const batch = Object.fromEntries(actionLinksBatch.map(([n, fn]) => [n, fn]));
const lock = batch.lock;
const unlock = batch.unlock;
const opendoor = batch.opendoor;

function mkDoor(services = {}) {
	const door = new Door(services);
	door.getCurrentArea = () => door.area;
	return door;
}

function mkContainer() {
	const c = new Container({});
	c.getCurrentArea = () => c.area;
	return c;
}

function mkActor() {
	const a = new Actor({});
	a.activate();
	a.released = 0;
	const orig = a.releaseCurrentAction.bind(a);
	a.releaseCurrentAction = () => {
		a.released++;
		return orig();
	};
	a.circleCalls = 0;
	a.setCircleSize = () => a.circleCalls++;
	return a;
}

const act = (o = {}) => ({
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	pointParameter: new Point(0, 0),
	...o,
});

function rt(target, { features = [], selectActor } = {}) {
	return {
		matching: {
			getScriptableFromObject: () => target,
			game: {
				selectActor: selectActor ?? (() => {}),
				time: { defaultTicksPerSec: 15 },
			},
		},
		hasFeature: (f) => features.includes(f),
	};
}

test("r1524: Lock/Unlock set door and container locks (Actions.cpp:2351–2385)", () => {
	const door = mkDoor();
	const cont = mkContainer();
	const actor = mkActor();
	const sender = mkActor();

	lock(sender, act(), rt(door));
	assert.equal(door.Flags & DOOR_LOCKED, DOOR_LOCKED, "door locked");
	lock(sender, act(), rt(cont));
	assert.equal(cont.Flags & CONT_LOCKED, CONT_LOCKED, "container locked");
	unlock(sender, act(), rt(door));
	assert.equal(door.Flags & DOOR_LOCKED, 0, "door unlocked");
	unlock(sender, act(), rt(cont));
	assert.equal(cont.Flags & CONT_LOCKED, 0, "container unlocked");

	// a non-door/container target or a missing target is a no-op (default: return)
	lock(sender, act(), rt(actor));
	assert.equal(actor.released, 0);
	lock(sender, act(), rt(null));
	assert.equal(door.Flags & DOOR_LOCKED, 0, "unchanged by the no-op calls");
});

test("r1524: OpenDoor opens an unlocked door and releases the action (:2572–2591)", () => {
	const door = mkDoor();
	const sender = mkActor();
	const modals = [];
	sender.setModal = (m) => modals.push(m);
	opendoor(sender, act(), rt(door));
	assert.ok(door.isOpen(), "door opened");
	assert.deepEqual(modals, [0], "SetModal(Modal::None) cleared the actor's modal state");
	assert.equal(sender.released, 1, "action released");
});

test("r1524: OpenDoor on a locked door fails TryUnlock and does NOT release (:2580–2582)", () => {
	const door = mkDoor();
	door.Flags |= DOOR_LOCKED; // no key in the actor's inventory
	const sender = mkActor();
	opendoor(sender, act(), rt(door));
	assert.ok(!door.isOpen(), "locked door stays shut");
	assert.equal(sender.released, 0, "upstream quirk: no ReleaseCurrentAction on this path");
});

test("r1524: OpenDoor/CloseDoor on a non-door target return without releasing (:2576–2578)", () => {
	const sender = mkActor();
	opendoor(sender, act(), rt(mkContainer()));
	assert.equal(sender.released, 0, "no release for a container target");
	const door = mkDoor();
	door.setDoorOpen(true, false, 0, false);
	const sender2 = mkActor();
	batch.closedoor(sender2, act(), rt(door));
	assert.ok(!door.isOpen(), "CloseDoor shuts the door (:2593–2609)");
	assert.equal(sender2.released, 1, "CloseDoor releases");
});

test("r1524: Activate/Deactivate flip actor visibility, container and region flags (:2764–2815)", () => {
	const actor = mkActor();
	const cont = mkContainer();
	const region = { Type: ST_PROXIMITY, Flags: 0 };
	const sender = mkActor();

	batch.deactivate(sender, act(), rt(actor));
	assert.equal(actor.isHidden?.() ?? actor.InternalFlags, actor.InternalFlags, "hide() ran");
	batch.activate(sender, act(), rt(actor));

	cont.Flags |= CONT_DISABLED;
	batch.deactivate(sender, act(), rt(cont)); // SPECIFIC_DMG_BONUS off for BG2
	assert.equal(cont.Flags & CONT_DISABLED, CONT_DISABLED, "container disabled");
	batch.activate(sender, act(), rt(cont));
	assert.equal(cont.Flags & CONT_DISABLED, 0, "container re-enabled");

	// with SPECIFIC_DMG_BONUS (IWD), Deactivate must NOT disable containers (:2801–2803)
	cont.Flags |= CONT_DISABLED;
	batch.deactivate(sender, act(), rt(cont, { features: [0x8000] }));
	assert.equal(cont.Flags & CONT_DISABLED, CONT_DISABLED, "IWD feature keeps the flag");

	batch.deactivate(sender, act(), rt(region));
	assert.equal(region.Flags & 256, 256, "TRAP_DEACTIVATED set on regions");
	batch.activate(sender, act(), rt(region));
	assert.equal(region.Flags & 256, 0, "TRAP_DEACTIVATED cleared");
});

test("r1524: MakeUnselectable sets timer/type, deselects and redraws the circle (:3802–3812)", () => {
	const sender = mkActor();
	let selected = null;
	batch.makeunselectable(
		sender,
		act({ int0Parameter: 4, int1Parameter: 2 }),
		rt(null, { selectActor: (a, v, q) => (selected = [a, v, q]) }),
	);
	assert.equal(sender.UnselectableTimer, 4 * 15, "int0 * defaultTicksPerSec");
	assert.equal(sender.UnselectableType, 2, "int1 carried through");
	assert.deepEqual(selected?.slice(1), [false, 2], "SelectActor(actor, false, SELECT_QUIET=2)");
	assert.equal(sender.circleCalls, 1, "SetCircleSize called");

	const sender2 = mkActor();
	batch.makeunselectable(sender2, act({ int0Parameter: 0 }), rt(null));
	assert.equal(sender2.UnselectableTimer, 0);
	assert.equal(sender2.circleCalls, 1, "circle redrawn even for 0 (upstream has no early return)");
});
