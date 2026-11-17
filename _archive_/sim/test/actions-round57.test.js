// Round 57: the census-driven action port — the demo disc's most-used
// UNKNOWN opcodes (Wait/SmallWait operand fix, SetInterrupt, Face,
// FaceObject, JumpToPoint, MoveToPoint, MoveToPointNoInterrupt, Attack,
// Kill, CutSceneID, ApplySpell, Spell/SpellNoDec, Dialogue/
// StartDialogueNoSet, SetNumTimesTalkedTo) plus the NumTimesTalkedTo*
// trigger trio. Every cite lives with the code; these tests pin the
// observable law (hold-vs-release, operand choice, the two upstream
// quirks kept verbatim). Real ACTION.ids bindings are proven in the
// GRB_TEST_DATA block at the bottom against the demo disc's chitin table.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { PATH_MAP_FLAGS } from "@grb/core";

import {
	AreaMap,
	buildScriptRegistry,
	Game,
	IF_REALLYDIED,
	Movable,
	Scriptable,
	TYPE,
} from "../src/index.js";
import { createRng } from "../src/rng.js";
import { Searchmap } from "../src/searchmap.js";

// Demo-disc ACTION.ids values (census-verified on compiled .bcs), used as
// the synthetic bindings so dispatch goes through the numeric path like a
// shipped script would.
const ACT_IDS = [
	"0x3 Attack(O:OBJECT*)",
	"0x8 Dialogue(O:OBJECT*)",
	"0x17 MoveToPoint(P:LOCATION*,I:MINIMUMDISTANCE*)",
	"0x1F Spell(O:OBJECT*,I:RESREF*)",
	"0x30 JumpToPoint(P:LOCATION*)",
	"0x3F Wait(I:TIME*)",
	"0x53 SmallWait(I:TIME*)",
	"0x54 Face(I:DIRECTION*)",
	"0x56 SetInterrupt(I:ENABLE*)",
	"0x7F CutSceneID(I:SCRIPTID*)",
	"0x83 Kill(O:OBJECT*)",
	"0xA0 ApplySpell(O:OBJECT*,I:RESREF*,I:LEVEL*)",
	"0xA6 SetNumTimesTalkedTo(I:NUM*)",
	"0xBF SpellNoDec(O:OBJECT*,I:RESREF*)",
	"0xC6 StartDialogueNoSet(O:OBJECT*)",
	"0xCF MoveToPointNoInterrupt(P:LOCATION*)",
	"0xE5 FaceObject(O:OBJECT*)",
].join("\n");

const registry = buildScriptRegistry({ actionIdsText: ACT_IDS, triggerIdsText: "" });

const obj = (f0) => ({ fields: [f0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], name: "" });

/** Minimal world: resolves every operand to `target`, exposes rng+clock. */
const fakeWorld = (target) => ({
	scriptRegistry: registry,
	resolveObject: () => target,
	gameTime: 0,
	rng: () => 0.5,
});

const actor = (opts = {}) => Object.assign(new Scriptable({ type: TYPE.ACTOR }), opts);

/** Drain the actor until the current action releases; returns update count. */
function runUntilRelease(a, world, cap = 500) {
	let n = 0;
	// The drain loop starts a queued action inside update(), so the loop
	// condition must also look at the queue — currentAction is still null
	// after queueActions().
	while ((a.currentAction || a.actionQueue?.length) && n < cap) {
		a.update(world);
		n++;
	}
	return n;
}

/* ---------------------------------------------------------------------------
 * Wait / SmallWait — Actions.cpp:1076/:1109, the operand bug fixed this round.
 * ------------------------------------------------------------------------- */

test("Wait(int0 seconds) holds int0 × 10 sim ticks, then releases", () => {
	const a = actor({ globalId: 1 });
	a.queueActions(
		[{ id: 0x3f, int0: 2, int1: 0, int2: 0, str0: "", str1: "", objects: [] }],
		fakeWorld(),
	);
	// ticks 1..20 hold (int0 × TICKS_PER_SECOND = 20), release on tick 21.
	assert.equal(runUntilRelease(a, fakeWorld()), 21);
	assert.equal(a.actionWakeTick, undefined);
});

test("Wait reads int0, not int1 (the pre-fix bug)", () => {
	const a = actor({ globalId: 2 });
	// int0 = 1 second (10 ticks), int1 = 99 — a port reading int1 would run ~10× longer.
	a.queueActions(
		[{ id: 0x3f, int0: 1, int1: 99, int2: 0, str0: "", str1: "", objects: [] }],
		fakeWorld(),
	);
	assert.equal(runUntilRelease(a, fakeWorld()), 11);
});

test("SmallWait counts raw ticks — no ticksPerSec scaling", () => {
	const a = actor({ globalId: 3 });
	a.queueActions(
		[{ id: 0x53, int0: 3, int1: 0, int2: 0, str0: "", str1: "", objects: [] }],
		fakeWorld(),
	);
	assert.equal(runUntilRelease(a, fakeWorld()), 4); // ticks 2, 3, 4
});

/* ---------------------------------------------------------------------------
 * Face / FaceObject / SetInterrupt / SetNumTimesTalkedTo / CutSceneID.
 * ------------------------------------------------------------------------- */

test("Face(4) sets facing and releases; Face(-1) rolls 0..15", () => {
	const w = fakeWorld();
	const a = actor({ globalId: 4 });
	assert.equal(
		registry.actionsById.get(0x54)({ action: { id: 0x54, int0: 4 }, owner: a, world: w }),
		"done",
	);
	assert.equal(a.facing, 4);
	assert.equal(a.waitCounter, 1); // SetWait(1) — "turning takes time" quirk
	const b = actor({ globalId: 5 });
	registry.actionsById.get(0x54)({ action: { id: 0x54, int0: -1 }, owner: b, world: w });
	assert.ok(Number.isInteger(b.facing) && b.facing >= 0 && b.facing < 16);
});

test("FaceObject turns to the object and releases", () => {
	const target = actor({ globalId: 6, x: 100, y: 0 });
	const a = actor({ globalId: 7, x: 0, y: 0 });
	assert.equal(
		registry.actionsById.get(0xe5)({
			action: { id: 0xe5, int0: 0, objects: [obj(6)] },
			owner: a,
			world: fakeWorld(target),
		}),
		"done",
	);
	assert.equal(a.facing, 12); // east on the GemRB ring (Orientation.h: S=0 … E=12)
	assert.equal(a.waitCounter, 1);
});

test("SetInterrupt(0) blocks interrupts; SetInterrupt(1) releases them", () => {
	// Actions.cpp:6777 `int0 ? Interrupt() : NoInterrupt()` — Scriptable.cpp
	// :592/:597: Interrupt **clears** IF_NOINT, NoInterrupt sets it, so 0
	// means "no interrupts" and 1 means "fire away".
	const w = fakeWorld();
	const a = actor({ globalId: 8 });
	registry.actionsById.get(0x56)({ action: { id: 0x56, int0: 0 }, owner: a, world: w });
	assert.ok(a.internalFlags & 0x8); // IF_NOINT
	registry.actionsById.get(0x56)({ action: { id: 0x56, int0: 1 }, owner: a, world: w });
	assert.equal(a.internalFlags & 0x8, 0);
});

test("SetNumTimesTalkedTo writes the SENDER's TalkCount (operand ignored)", () => {
	const other = actor({ globalId: 9, talkCount: 7 });
	const a = actor({ globalId: 10 });
	registry.actionsById.get(0xa6)({
		action: { id: 0xa6, int0: 3, objects: [obj(9)] },
		owner: a,
		world: fakeWorld(other),
	});
	assert.equal(a.talkCount, 3);
	assert.equal(other.talkCount, 7); // untouched — Actor.cpp:3661 SELF-only write
});

test("CutSceneID is a pure log line that still releases (Actions.cpp:857)", () => {
	const a = actor({ globalId: 11 });
	assert.equal(
		registry.actionsById.get(0x7f)({
			action: { id: 0x7f, int0: 12 },
			owner: a,
			world: fakeWorld(),
		}),
		"done",
	);
	assert.equal(a.talkCount, undefined); // and does nothing else
});

/* ---------------------------------------------------------------------------
 * Kill / Attack.
 * ------------------------------------------------------------------------- */

test("Kill drops the target through the sim death chain", () => {
	const target = actor({ globalId: 12, hp: 20, internalFlags: 0 });
	const w = fakeWorld(target);
	assert.equal(
		registry.actionsById.get(0x83)({
			action: { id: 0x83, int0: 0, objects: [obj(12)] },
			owner: actor({ globalId: 13 }),
			world: w,
		}),
		"done",
	);
	assert.equal(target.hp, 0);
	assert.ok(target.internalFlags & IF_REALLYDIED);
});

test("Attack: dead target releases the action immediately (GA_NO_DEAD)", () => {
	const target = actor({ globalId: 14, hp: 0, internalFlags: IF_REALLYDIED });
	const a = actor({ globalId: 15 });
	assert.equal(
		registry.actionsById.get(3)({
			action: { id: 3, int0: 0, objects: [obj(14)] },
			owner: a,
			world: fakeWorld(target),
		}),
		"done",
	);
});

test("Attack on an invisible target fires trigger_targetunreachable and releases", () => {
	// AttackCore (GSUtils.cpp:1540): invisible/unreachable target →
	// trigger #0x26 on the target's globalId, then release.
	const target = actor({
		globalId: 16,
		x: 500,
		y: 0,
		stats: { stateGet: () => 1, getStat: () => 0 }, // invisible bit set, no SEEINVISIBLE
	});
	const a = actor({ globalId: 17, triggers: [] });
	assert.equal(
		registry.actionsById.get(3)({
			action: { id: 3, int0: 0, objects: [obj(16)] },
			owner: a,
			world: fakeWorld(target),
		}),
		"done",
	);
	assert.deepEqual(a.triggers, [{ id: 0x26, param1: 16, param2: 0 }]);
});

test("Attack: within GetWeaponRange swing range faces, else walks to the stop point", () => {
	// AttackCore walk-or-swing limb (GSUtils.cpp:1584): in weapon range ⇒
	// swing; out of it ⇒ MoveNearerTo. Bare hands carry the fist ITM
	// (SetupFist, Actor.cpp:10098–10116) whose Range 0 ⇒ 1 ft
	// (Inventory.cpp:1515, Actor.cpp:7670–7672); MoveNearerTo stops short
	// by Feet2Pixels(1, angle) + 3 × CircleSize2Radius each side
	// (GSUtils.cpp:1606–1643): 16 + 3·3 + 3·3 = 34 px at angle 0.
	const target = actor({ globalId: 18, x: 36, y: 0 }); // personal 12 px ≤ 16 px reach
	const walks = [];
	const w = fakeWorld(target);
	const a = actor({
		globalId: 19,
		x: 0,
		y: 0,
		movable: { stop: () => {}, inMove: false },
	});
	assert.equal(
		registry.actionsById.get(3)({
			action: { id: 3, int0: 0, objects: [obj(18)] },
			owner: a,
			world: w,
		}),
		undefined,
	);
	assert.equal(
		a.currentTarget,
		target,
		"12 px of PersonalDistance is inside 1 ft fist reach — swing, no walk",
	);
	assert.ok(a.nextAttackTick > 0);
	// Out of reach: personal distance 36 px > 16 px ⇒ walk with the
	// MoveNearerTo goal distance.
	const far = actor({ globalId: 22, x: 60, y: 0 });
	const a2 = actor({
		globalId: 23,
		x: 0,
		y: 0,
		movable: { stop: () => {}, walkTo: (d, g) => walks.push([d, g]), inMove: true },
	});
	assert.equal(
		registry.actionsById.get(3)({
			action: { id: 3, int0: 0, objects: [obj(22)] },
			owner: a2,
			world: fakeWorld(far),
		}),
		undefined,
	);
	assert.equal(walks.length, 1);
	assert.deepEqual(walks[0][0], { x: 60, y: 0 });
	assert.equal(walks[0][1], 34, "Feet2Pixels(1 ft, 0) + 3·3 + 3·3 circle radii");
	assert.equal(a2.currentTarget, undefined, "walk pass does not commit the swing");
});

/* ---------------------------------------------------------------------------
 * JumpToPoint / MoveToPoint / MoveToPointNoInterrupt (real Movable pacing).
 * ------------------------------------------------------------------------- */

const openGrid = (width, height = 1) =>
	new Searchmap({
		width,
		height,
		flags: new Uint8Array(width * height).fill(PATH_MAP_FLAGS.PASSABLE),
	});

function movableWorld(width) {
	const game = new Game({ rng: createRng(0xdeadbeef) });
	const map = new AreaMap({ id: "corridor", searchmap: openGrid(width) });
	game.addMap(map);
	// Map.cpp:428–449: scripts (and thus movable advance) only run while a
	// party member stands in the area — stand an inert one in off-grid.
	const stand = new Scriptable({ type: TYPE.ACTOR });
	stand.isPC = true;
	stand.pos = { x: -1000, y: -1000 };
	stand.oldPos = { x: -1000, y: -1000 };
	map.addActor(stand, game);
	const mk = ({ x, y, globalId }) => {
		const a = new Scriptable({ type: TYPE.ACTOR });
		a.pos = { x, y };
		a.oldPos = { x, y };
		a.movementRate = 15;
		a.circleSize = 1;
		a.globalId = globalId;
		map.addActor(a, game);
		a.movable = new Movable({ actor: a, map });
		a.movable.stamp();
		return a;
	};
	return { game, map, mk };
}

test("JumpToPoint teleports, abandons the walk and stamps the new cell", () => {
	const { mk } = movableWorld(16);
	const a = mk({ x: 8, y: 6, globalId: 22 });
	a.movable.walkTo({ x: 72, y: 6 });
	const w = fakeWorld();
	assert.equal(
		registry.actionsById.get(0x30)({ action: { id: 0x30, x: 104, y: 6 }, owner: a, world: w }),
		"done",
	);
	assert.deepEqual(a.pos, { x: 104, y: 6 });
	assert.equal(a.movable.inMove, false); // SetPosition → ResetDestination
	assert.equal(a.movable.destination, null);
});

test("MoveToPoint re-issues the walk and releases on arrival", () => {
	const { game, mk } = movableWorld(16);
	const a = mk({ x: 8, y: 6, globalId: 23 });
	const w = fakeWorld();
	const action = { id: 0x17, x: 72, y: 6, int0: 0 };
	// First pass starts the walk and holds.
	const fn = registry.actionsById.get(0x17);
	assert.equal(fn({ action, owner: a, world: w }), undefined);
	assert.equal(a.movable.inMove, true);
	// Drive the real DoStep pacing (movable.test.js golden traces: 11.32
	// px/tick folded to integer px, 64 px = 8 ticks at movementRate 15).
	let ticks = 0;
	while (a.movable.inMove && ticks < 100) {
		game.advanceTicks(1);
		ticks++;
	}
	assert.ok(ticks > 0 && ticks < 100, "the walk must terminate");
	assert.equal(a.pos.x, 72); // landed exactly on the goal (goal distance 0)
	assert.equal(fn({ action, owner: a, world: w }), "done"); // release pass
});

test("MoveToPoint restarts the walk when the destination changes", () => {
	const { mk } = movableWorld(16);
	const a = mk({ x: 8, y: 6, globalId: 24 });
	const fn = registry.actionsById.get(0x17);
	const w = fakeWorld();
	assert.equal(fn({ action: { id: 0x17, x: 72, y: 6, int0: 0 }, owner: a, world: w }), undefined);
	const d1 = a.movable.destination;
	// Same point again → no re-walk (GemRB `Destination != pointParameter`).
	assert.equal(fn({ action: { id: 0x17, x: 72, y: 6, int0: 0 }, owner: a, world: w }), undefined);
	assert.equal(a.movable.destination, d1);
	// New point → fresh walk.
	fn({ action: { id: 0x17, x: 104, y: 6, int0: 0 }, owner: a, world: w });
	assert.deepEqual(a.movable.destination, { x: 104, y: 6 });
});

test("MoveToPointNoInterrupt walks with the IF_NOINT-as-distance quirk (8 px)", () => {
	const { mk } = movableWorld(16);
	const a = mk({ x: 8, y: 6, globalId: 25 });
	a.internalFlags = 0x8; // pretend an outer source set IF_NOINT
	const fn = registry.actionsById.get(0xcf);
	const w = fakeWorld();
	const action = { id: 0xcf, x: 72, y: 6, int0: 0 };
	assert.equal(fn({ action, owner: a, world: w }), undefined);
	// The quirk kept verbatim: WalkTo's second arg got the constant 8 — the
	// walk's *goal distance*, not the interrupt flag — is 8 px.
	assert.equal(a.movable.requestedGoalDistance, 8);
	// Terminal limb: the release pass needs the walk to have ENDED — an
	// external stop() is not enough, since the next pass would re-issue the
	// walk (`!InMove() || Destination != point`). Simulate arrival by
	// putting the actor onto the destination cell; the next pass re-issues
	// WalkTo, which hits the SAME-CELL STOP (Movable.cpp:838) and leaves
	// InMove false, so the action gives up and clears IF_NOINT + path.
	a.pos.x = 72;
	a.oldPos.x = 72;
	a.movable.clearPath();
	a.movable.destination = null;
	a.movable.inMove = false;
	assert.equal(fn({ action, owner: a, world: w }), "done");
	assert.equal(a.internalFlags & 0x8, 0);
});

/* ---------------------------------------------------------------------------
 * Dialogue / StartDialogueNoSet (banter.js beginConversation).
 * ------------------------------------------------------------------------- */

// Minimal always-open DLG in the parseDlg record shape (dialog.test.js):
// the state's trigger is comment-only → empty trigger list → TRUE.
const openDlg = () => ({
	version: 104,
	flags: 1,
	states: [
		{
			strRef: 100,
			triggerIndex: 0,
			triggerText: "  // ready\r\n",
			firstTransition: 0,
			transitionsCount: 0,
		},
	],
	transitions: [],
	stateTriggers: ["  // ready\r\n"],
	transitionTriggers: [],
	actions: [],
	// zero-filled Order with one state: slot 0 → state 0.
	order: [0],
});

const dialogWorld = (target, extra = {}) => ({
	scriptRegistry: registry,
	resolveObject: () => target,
	activeDialog: null,
	party: [],
	cutSceneMode: true,
	gameTime: 0,
	rng: () => 0.5,
	tlk: { getString: async (s) => `str${s}` },
	dlgLoader: { load: async () => openDlg() },
	...extra,
});

// openDialog is async inside the action (fire-and-forget like GemRB's
// AddAction); settle all pending microtasks/macrotasks before asserting.
const settle = () => new Promise((r) => setImmediate(r));

test("Dialogue walks closer while out of BD_CHECKDIST range, then opens", async () => {
	const target = actor({ globalId: 26, x: 200, y: 0 });
	const speaker = actor({ globalId: 27, x: 0, y: 0, dialogResRef: "DLG027" });
	const w = dialogWorld(target);
	const fn = registry.actionsById.get(0x8);
	// 200 px apart > MAX_OPERATING_DISTANCE (40) + PersonalDistance pad → hold
	assert.equal(
		fn({ action: { id: 0x8, objects: [obj(26)] }, owner: speaker, world: w }),
		undefined,
	);
	assert.equal(speaker.talkCount, undefined); // BD_TALKCOUNT only on open
	// in conversing range (30 px < 40): opens. Neither side is the
	// protagonist → no swap; the file is the Sender's (BD_SOURCE,
	// GSUtils.cpp:1232–1238) and BD_TALKCOUNT lands on the InitDialog
	// *target* — the object operand (DialogChooseInitial,
	// DialogHandler.cpp:233–241) — only once a state was found.
	const close = actor({ globalId: 28, x: 30, y: 0, dialogResRef: "DLG027" });
	const listener = actor({ globalId: 29, x: 0, y: 0 });
	const w2 = dialogWorld(listener, { resolveObject: () => listener });
	assert.equal(fn({ action: { id: 0x8, objects: [obj(29)] }, owner: close, world: w2 }), "done");
	await settle();
	assert.equal(listener.talkCount, 1, "TalkCount++ on the dialog target");
	assert.equal(close.talkCount, undefined, "…not on the UI speaker");
	assert.equal(w2.cutSceneMode, false); // GSUtils.cpp:1220
});

test("StartDialogueNoSet skips the distance check (BD_CHECKDIST absent)", async () => {
	const target = actor({ globalId: 30, x: 200, y: 0 });
	const speaker = actor({ globalId: 31, x: 0, y: 0, dialogResRef: "DLG031" });
	const w = dialogWorld(target);
	assert.equal(
		registry.actionsById.get(0xc6)({
			action: { id: 0xc6, objects: [obj(30)] },
			owner: speaker,
			world: w,
		}),
		"done",
	);
	// no BD_INTERRUPT here either (Actions.cpp:2317 flags), and no
	// BD_CHECKDIST: 200 px away still opens; count on the operand.
	await settle();
	assert.equal(target.talkCount, 1, "TalkCount++ on the dialog target");
	assert.equal(speaker.talkCount, undefined);
});

test("A busy listener refuses the conversation (GSUtils.cpp:1292–1297)", async () => {
	const listener = actor({ globalId: 34, x: 10, y: 0, actionQueue: [{ action: {} }] });
	const speaker = actor({ globalId: 35, x: 0, y: 0, dialogResRef: "DLG035" });
	const w = dialogWorld(listener, { resolveObject: () => listener });
	assert.equal(
		registry.actionsById.get(0x8)({
			action: { id: 0x8, objects: [obj(34)] },
			owner: speaker,
			world: w,
		}),
		"done",
	);
	await settle();
	assert.equal(w.activeDialog, null, "busy2 (non-swap): queued action refuses");
	assert.equal(listener.talkCount, undefined, "refusal never opens or counts");
	assert.equal(w.cutSceneMode, true, "refusal releases before SetCutSceneMode");
});

test("Dialogue with an empty dialogResRef releases without counting", () => {
	const target = actor({ globalId: 32, x: 10, y: 0 });
	const speaker = actor({ globalId: 33, x: 0, y: 0 }); // no dialogResRef
	assert.equal(
		registry.actionsById.get(0x8)({
			action: { id: 0x8, objects: [obj(32)] },
			owner: speaker,
			world: dialogWorld(target),
		}),
		"done",
	);
	assert.equal(speaker.talkCount, undefined); // Actor::GetDialog empty → release
});

/* ---------------------------------------------------------------------------
 * ApplySpell (Interface.cpp:3648–3659 semantics).
 * ------------------------------------------------------------------------- */

const applySpellFx = (effects) => ({
	name: "SPTWRAP",
	spellType: 1,
	spellLevel: 1,
	flags: 0,
	extHeaders: [
		{
			form: 1,
			location: 1,
			target: 2,
			range: 9,
			requiredLevel: 0,
			castingTime: 0,
			effects,
		},
	],
});

test("ApplySpell lands the spell's effect block on the target with no casting", () => {
	// op12 damage 4, instant/permanent, full probability window (like
	// spell-casting.test.js's SPIT938 shape).
	const fx = {
		opcode: 12,
		target: 2,
		power: 0,
		parameter1: 4,
		parameter2: 0x80000,
		timingMode: 1,
		resistance: 1,
		duration: 0,
		probabilityRangeMax: 100,
		probabilityRangeMin: 0,
		resource: "",
		diceThrown: 0,
		diceSides: 4,
		savingThrowType: 0,
		savingThrowBonus: 0,
		isVariable: 0,
		isSaveForHalfDamage: 0,
	};
	const spell = applySpellFx([fx]);
	const target = actor({ globalId: 34, hp: 20 });
	let peeked;
	const w = fakeWorld(target);
	w.spellLoader = {
		peek: (r) => {
			peeked = r;
			return spell;
		},
		load: async () => spell,
	};
	assert.equal(
		registry.actionsById.get(0xa0)({
			action: { id: 0xa0, str0: "SPTWRAP", int0: 0, int1: 1, objects: [obj(34)] },
			owner: actor({ globalId: 35 }),
			world: w,
		}),
		"done",
	);
	assert.equal(peeked, "SPTWRAP");
	assert.ok(target.hp < 20, `op12 damage should have hit: hp=${target.hp}`);
});

test("ApplySpell resolves str0=empty to the int0 spell number", () => {
	let peeked;
	const target = actor({ globalId: 36, hp: 10 });
	const w = fakeWorld(target);
	w.spellLoader = {
		peek: (r) => {
			peeked = r;
			return undefined;
		},
		load: async () => undefined,
	};
	const a = actor({ globalId: 37 });
	// int0 = 938 → spellNumberToResRef → "SPIT938"; loader says "not now"
	assert.equal(
		registry.actionsById.get(0xa0)({
			action: { id: 0xa0, str0: "", int0: 938, int1: 0, objects: [obj(36)] },
			owner: a,
			world: w,
		}),
		undefined, // hold while the async SPL lands (documented deviation)
	);
	assert.equal(peeked, "SPIT938");
	assert.equal(a.applySpellWaitRef, "SPIT938");
	// a second hold pass must not double-kick the load — peek called again
	// with the same ref while the marker stands, verdict unchanged.
	assert.equal(
		registry.actionsById.get(0xa0)({
			action: { id: 0xa0, str0: "", int0: 938, int1: 0, objects: [obj(36)] },
			owner: a,
			world: w,
		}),
		undefined,
	);
});

/* ---------------------------------------------------------------------------
 * Spell / SpellNoDec bindings (the state machine itself is proven in
 * spell-casting.test.js; here the table entries must exist and differ).
 * ------------------------------------------------------------------------- */

test("Spell and SpellNoDec bind as separate SpellCore presets", () => {
	const spell = registry.actionsById.get(0x1f);
	const noDec = registry.actionsById.get(0xbf);
	assert.equal(typeof spell, "function");
	assert.equal(typeof noDec, "function");
	assert.notEqual(spell, noDec); // SC_DEPLETE distinguishes the closures
});

/* ---------------------------------------------------------------------------
 * NumTimesTalkedTo / GT / LT (Triggers.cpp:1347/1361/1375).
 * ------------------------------------------------------------------------- */

const trig = (name, trigger, owner) =>
	registry.triggersByName.get(name.toLowerCase())({
		trigger,
		owner,
		world: { resolveObject: () => null },
	});

test("NumTimesTalkedTo* compares TalkCount with the unsigned int0", () => {
	const a = actor({ globalId: 38, talkCount: 2 });
	assert.ok(trig("NumTimesTalkedTo", { int0: 2 }, a));
	assert.ok(!trig("NumTimesTalkedTo", { int0: 1 }, a));
	assert.ok(trig("NumTimesTalkedToGT", { int0: 1 }, a));
	assert.ok(!trig("NumTimesTalkedToGT", { int0: 2 }, a));
	assert.ok(trig("NumTimesTalkedToLT", { int0: 3 }, a));
	// Unsigned wrap verbatim: negative int0 becomes a huge ieDword — GT can
	// never pass, LT is always true.
	assert.ok(!trig("NumTimesTalkedToGT", { int0: -1 }, a));
	assert.ok(trig("NumTimesTalkedToLT", { int0: -1 }, a));
});

test("NumTimesTalkedTo defaults to the sender; a named actor is read instead", () => {
	const owner = actor({ globalId: 39, talkCount: 0 });
	const other = actor({ globalId: 40, talkCount: 5 });
	assert.ok(!trig("NumTimesTalkedTo", { int0: 5, object: null }, owner));
	const world = { resolveObject: () => other };
	assert.ok(
		registry.triggersByName.get("numtimestalkedto")({
			trigger: { int0: 5, object: obj(40) },
			owner,
			world,
		}),
	);
});

/* ---------------------------------------------------------------------------
 * Real demo-disc bindings (GRB_TEST_DATA=1): the ACTION.ids chitin table
 * must bind every action ported this round to the exact census ids.
 * ------------------------------------------------------------------------- */

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("demo disc ACTION.ids binds all round-57 actions", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@grb/core");
	const { buildScriptRegistry } = await import("@grb/sim");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const actionIdsText = await scheduler.getText("ACTION", TYPE_BY_EXT.ids);
	const disc = buildScriptRegistry({ actionIdsText, triggerIdsText: "" });
	for (const id of [3, 8, 23, 31, 48, 63, 83, 84, 86, 127, 131, 160, 166, 191, 198, 207, 229]) {
		assert.ok(disc.actionsById.get(id), `ACTION.ids #${id} has no handler after binding`);
	}
});
