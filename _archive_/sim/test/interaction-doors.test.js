// Round 73 law: doors under the cursor. Door::HitTest feeds TileMap::GetDoor,
// which GameControl's hover pass consults BEFORE InfoPoints/containers and
// whose INVISIBLE result still blanks overMe (GameControl.cpp:1382–1390,
// "pst mortuary door"); the door action list is HandleDoor's cursor verbs
// (:2036–2064, TryToPick :1830–1836) projected as menu data (web float-menu
// deviation, docs/engine/specs/interaction.md). Left-click default on a door
// is always "open" — HandleDoor queues ToggleDoor whatever the lock state
// (:2059). Docs: decisions.md 2026-11-10 (round 73).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	availableActions,
	DOOR_HIDDEN,
	DOOR_LOCKED,
	defaultActionFor,
	doorAt,
	hoverTarget,
	TYPE,
} from "@grb/sim";

/** Minimal duck-typed Door record (doors.js ctor shape) with a globalId. */
const door = (over = {}) => ({
	flags: 0,
	scriptName: "DOOR0100",
	isLocked() {
		return (this.flags & DOOR_LOCKED) !== 0;
	},
	isDoorOpen() {
		return (this.flags & 1) !== 0;
	},
	visible() {
		return !(this.flags & DOOR_HIDDEN);
	},
	hitTest(p) {
		return p.x >= this.x && p.x < this.x + this.w && p.y >= this.y && p.y < this.y + this.h;
	},
	pos: { x: 0, y: 0 },
	x: 100,
	y: 100,
	w: 40,
	h: 20,
	...over,
});

const container = (over = {}) => ({
	containerType: 0, // non-pile: never skipped by containerAt
	contains() {
		return true;
	},
	pos: { x: 110, y: 110 },
	...over,
});

const pickNone = () => null;
const hover = (doors, containers, pos = { x: 110, y: 110 }, pickActor = pickNone) =>
	hoverTarget({ map: { doors, containers }, pos, pickActor });

test("doorAt: first HitTest winner in ARE record order (TileMap.cpp:75–80)", () => {
	const a = door({ scriptName: "A" });
	const b = door({ scriptName: "B" });
	assert.equal(doorAt([a, b], { x: 110, y: 110 }), a);
	assert.equal(doorAt([b, a], { x: 110, y: 110 }), b, "linear scan, insertion order decides");
	assert.equal(doorAt([{ ...a, hitTest: () => false }, b], { x: 110, y: 110 }), b);
	assert.equal(doorAt(null, { x: 0, y: 0 }), null, "maps without doors are hoverable");
});

test("hoverTarget: an actor under the cursor wins over the door (GameControl.cpp:2353–2356)", () => {
	const d = door();
	const actor = { type: TYPE.ACTOR, globalId: 5, pos: { x: 110, y: 110 } };
	const t = hover([d], [], { x: 110, y: 110 }, () => actor);
	assert.equal(t.kind, "actor");
	assert.equal(t.actor, actor);
});

test("hoverTarget: a visible door beats a container on the same pixel (:1382–1418)", () => {
	const d = door();
	const c = container();
	const t = hover([d], [c]);
	assert.equal(t.kind, "door");
	assert.equal(t.door, d);
});

test("hoverTarget: an invisible door still swallows the container beneath it (:1385–1390)", () => {
	const hidden = door({ flags: DOOR_HIDDEN });
	assert.equal(hidden.visible(), false);
	assert.equal(hover([hidden], [container()]).kind, "point", "no fall-through, no menu");
});

test("hoverTarget: without a door under the cursor containers keep working", () => {
	const c = container();
	const t = hover([door({ hitTest: () => false })], [c]);
	assert.equal(t.kind, "container");
	assert.equal(t.container, c);
});

test("doorActions: open is NEVER grayed — ToggleDoor resolves lock/key itself (:2059, Actions.cpp:2632–2646)", () => {
	const actor = { thieving: { lockpicking: 51 } };
	const locked = door({ flags: DOOR_LOCKED, lockDifficulty: 40 });
	const actions = availableActions({ actor, target: { kind: "door", door: locked } });
	const ids = Object.fromEntries(actions.map((a) => [a.id, a]));
	assert.equal(ids.open.enabled, true, "upstream queues ToggleDoor on a locked door anyway");
	assert.equal(ids.move.enabled, true);
	assert.equal(ids.bash.enabled, true, "Attack mode over a door issues BashDoor (:2045–2047)");
	assert.match(ids.open.label, /DOOR0100/);
});

test("doorActions: lockpick needs a lock AND skill (TryToPick ST_DOOR limb, :1832–1836)", () => {
	const skilled = { thieving: { lockpicking: 51 } };
	const unskilled = { thieving: { lockpicking: 0 } };
	const locked = door({ flags: DOOR_LOCKED });
	const unlocked = door();
	const pick = (t, actor) =>
		availableActions({ actor, target: { kind: "door", door: t } }).find((a) => a.id === "lockpick");
	assert.equal(pick(locked, skilled).enabled, true);
	assert.equal(pick(locked, unskilled).enabled, false, "no skill → grayed (:1836 refusal law)");
	assert.equal(pick(unlocked, skilled).enabled, false, "nothing to pick (:1834 gate)");
});

test("doorActions: Remove traps shows enabled only trapped AND detected (:1833)", () => {
	const trapped = { thieving: { lockpicking: 51 } };
	const mk = (over) => door({ trapped: 1, ...over });
	const find = (t) =>
		availableActions({ actor: trapped, target: { kind: "door", door: t } }).find(
			(a) => a.id === "disarm",
		);
	assert.equal(find(mk({ trapDetected: 1 })).enabled, true);
	assert.equal(find(mk({ trapDetected: 0 })).enabled, false, "trap undetected");
	assert.equal(find(door({})).enabled, false, "no trap");
});

test("defaultActionFor: a door click always means open — locked or not (:2375 → HandleDoor)", () => {
	assert.deepEqual(defaultActionFor(null, { kind: "door", door: door() }), { id: "open" });
	assert.deepEqual(
		defaultActionFor(null, { kind: "door", door: door({ flags: DOOR_LOCKED }) }),
		{ id: "open" },
		"unlike the locked-container deviation which walks instead (:2313)",
	);
});
