// r1571 — verify SpellPointCore (GSUtils.cpp:2407–2517) in GSUtils.js against upstream:
// resolve fail → release; SpellResRef set (+ lost-spell warning mid-cast); int2 = 1 on first
// tick; SETLEVEL int0/int1; Immobile → release; RANGE_CHECK: personal distance to the point
// > spell distance → MoveNearerToPoint + return; LOS fail → freeSpell in BOTH arms, move only
// when the spell lacks SF_NO_LOS; InMove → return; face point + SetModal(None); AURA_CHECK;
// duration = int2 ? CastSpellPoint(point, …) : CurrentActionState--; ST_DOOR → 0; −1 → release
// (no int2 reset, unlike SpellCore); >0 arms CurrentActionState + int2 = 0 + interrupt check;
// 0 → CastSpellPointEnd when LastTargetPos valid else "lost target" error; release at end.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { SPL_FLAGS } from "@gemrb-js/formats/core/Spell.js";
import { spellPointCore } from "../src/core/GameScript/GSUtils.js";
import { SC } from "../src/core/GameScript/ScriptFlags.js";
import { Modal } from "../src/core/Scriptable/Actor.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { IE_ANI, Point, ScriptableType } from "../src/index.js";

const ST = ScriptableType.ST_ACTOR;

function mkWorld({ spellFlags = 0, spellRange = 5, los = true, castPointDuration = 3 } = {}) {
	const calls = {
		release: 0,
		setSpell: [],
		castPoint: [],
		pointEnd: [],
		logs: [],
		freeSpell: [],
		modal: [],
		orient: [],
		actions: [],
	};
	const gd = {
		getSpell: () => ({
			Flags: spellFlags,
			Range: spellRange,
			getCastingDistance: () => spellRange,
		}),
		freeSpell: (...a) => calls.freeSpell.push(a),
	};
	const area = { isVisibleLOS: () => los };
	const sender = {
		Type: ST,
		Pos: new Point(0, 0),
		SMPos: new Point(0, 0),
		objects: { LastSpellTarget: null, LastTargetPos: new Point(7, 7) },
		SpellResRef: "",
		CurrentActionTicks: 0,
		CurrentActionState: 0,
		InterruptCasting: false,
		InParty: 1,
		services: { gameData: gd },
		immobile: () => false,
		auraPolluted: () => false,
		_moving: false,
		inMove() {
			return this._moving;
		},
		Destination: new Point(-1, -1),
		walkTo(p, f, d) {
			calls.actions.push(["walkTo", p, f, d]);
			this._moving = true;
		},
		useExit: () => {},
		circleSize2Radius: () => 10,
		releaseCurrentAction: () => calls.release++,
		setSpellResRef: (r) => {
			calls.setSpell.push(r);
			sender.SpellResRef = r;
		},
		castSpellPoint: (...a) => {
			calls.castPoint.push(a);
			return castPointDuration;
		},
		castSpellPointEnd: (...a) => calls.pointEnd.push(a),
		setModal: (m) => calls.modal.push(m),
		setOrientationFromPoints: (...a) => calls.orient.push(a),
		getCurrentArea: () => area,
		getInternalFlag: () => IF.ACTIVE | IF.VISIBLE,
		getStat: () => 0,
	};
	const runtime = {
		hasFeature: () => false,
		gameData: gd,
		matching: { game: { services: { gameData: gd }, getActorByGlobalID: () => null } },
		log: (lvl, msg) => calls.logs.push([lvl, msg]),
	};
	return { sender, runtime, calls, gd };
}

const mkAction = (over = {}) => ({
	actionID: 9,
	resref0Parameter: "SPWI201",
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	pointParameter: new Point(3, 0),
	...over,
});

test("r1571: happy path — resolve, int2=1, CastSpellPoint(point,…), duration arms state (:2418–2489)", () => {
	const w = mkWorld({});
	const action = mkAction();
	spellPointCore(w.sender, action, 0, w.runtime);
	assert.deepEqual(w.calls.setSpell, ["SPWI201"]);
	assert.equal(w.calls.castPoint.length, 1);
	assert.equal(w.calls.castPoint[0][0].x, 3, "CastSpellPoint(pointParameter, …)");
	assert.equal(w.calls.castPoint[0][4], 0, "level 0 without SETLEVEL");
	assert.equal(w.sender.CurrentActionState, 3);
	assert.equal(action.int2Parameter, 0);
	assert.equal(w.sender.CurrentActionInterruptible, false);
	assert.deepEqual(w.calls.modal, [Modal.None]);
	assert.deepEqual(
		w.calls.orient[0].slice(0, 2),
		[w.sender.Pos, action.pointParameter],
		"face the point (:2472)",
	);
	assert.equal(w.calls.release, 0);
});

test("r1571: resolve failure → release (:2411–2414)", () => {
	const w = mkWorld({});
	w.gd.getSpell = () => null; // resref does not exist
	spellPointCore(w.sender, mkAction(), 0, w.runtime);
	assert.equal(w.calls.release, 1);
	assert.equal(w.calls.setSpell.length, 0);
});

test("r1571: SETLEVEL — resref set → int0, else int1 (:2429–2434)", () => {
	const w = mkWorld({});
	spellPointCore(w.sender, mkAction({ int0Parameter: 4 }), SC.SETLEVEL, w.runtime);
	assert.equal(w.calls.castPoint[0][4], 4);

	const w2 = mkWorld({});
	// resref empty → int0 is the numeric spell id 2201 → SPWI201
	spellPointCore(
		w2.sender,
		mkAction({ resref0Parameter: "", int0Parameter: 2201, int1Parameter: 7 }),
		SC.SETLEVEL,
		w2.runtime,
	);
	assert.deepEqual(w2.calls.setSpell, ["SPWI201"]);
	assert.equal(w2.calls.castPoint[0][4], 7, "resref0 empty → int1Parameter");
});

test("r1571: immobile → release before anything (:2438–2441)", () => {
	const w = mkWorld({});
	w.sender.immobile = () => true;
	spellPointCore(w.sender, mkAction(), 0, w.runtime);
	assert.equal(w.calls.release, 1);
	assert.equal(w.calls.castPoint.length, 0);
});

test("r1571: RANGE_CHECK — point too far → MoveNearerToPoint + return, no cast (:2443–2447)", () => {
	const w = mkWorld({ spellRange: 2 }); // dist to (200,0) = 32; personal = 200−80 = 120 > 32
	const action = mkAction({ pointParameter: new Point(200, 0) });
	spellPointCore(w.sender, action, SC.RANGE_CHECK, w.runtime);
	assert.equal(w.calls.castPoint.length, 0);
	assert.equal(w.calls.actions.length, 1);
	assert.equal(w.calls.actions[0][0], "walkTo");
	assert.equal(w.calls.release, 0);
});

test("r1571: LOS fail — no NO_LOS flag → freeSpell + move + return; with NO_LOS → freeSpell only, cast proceeds (:2448–2458)", () => {
	const w = mkWorld({ los: false, spellFlags: 0 });
	spellPointCore(
		w.sender,
		mkAction({ pointParameter: new Point(3, 0) }),
		SC.RANGE_CHECK,
		w.runtime,
	);
	assert.equal(w.calls.castPoint.length, 0, "no NO_LOS → move closer");
	assert.equal(w.calls.actions.length, 1, "walkTo queued");
	assert.ok(w.calls.freeSpell.length >= 1, "spell freed on the move arm");

	const w2 = mkWorld({ los: false, spellFlags: SPL_FLAGS.NO_LOS });
	spellPointCore(
		w2.sender,
		mkAction({ pointParameter: new Point(3, 0) }),
		SC.RANGE_CHECK,
		w2.runtime,
	);
	assert.equal(w2.calls.castPoint.length, 1, "NO_LOS spell casts without LOS");
	assert.ok(w2.calls.freeSpell.length >= 1, "spell still freed in the NO_LOS arm (:2456)");
	assert.equal(w2.calls.actions.length, 0, "no move for NO_LOS spells");
});

test("r1571: duration 0 → CastSpellPointEnd when LastTargetPos valid, else lost-target error; −1 → release without int2 reset (:2491–2515)", () => {
	const w = mkWorld({ castPointDuration: 0 });
	const action = mkAction();
	spellPointCore(w.sender, action, 0, w.runtime);
	assert.deepEqual(w.calls.pointEnd[0], [0, false], "CastSpellPointEnd(level, INSTANT)");
	assert.equal(w.calls.release, 1);

	const w2 = mkWorld({ castPointDuration: 0 });
	w2.sender.objects.LastTargetPos = new Point(-1, -1); // invalid
	spellPointCore(w2.sender, mkAction(), 0, w2.runtime);
	assert.equal(w2.calls.pointEnd.length, 0);
	assert.ok(
		w2.calls.logs.some((l) => l[0] === "error" && l[1].includes("lost target")),
		"GSUtils.cpp:2512 error log",
	);
	assert.equal(w2.calls.release, 1);

	const w3 = mkWorld({ castPointDuration: -1 });
	const a3 = mkAction({ int2Parameter: 1 });
	spellPointCore(w3.sender, a3, 0, w3.runtime);
	assert.equal(w3.calls.release, 1);
	assert.equal(w3.calls.pointEnd.length, 0, "duration −1 → error path, no CastSpellPointEnd");
	assert.equal(
		a3.int2Parameter,
		1,
		"SpellPointCore does NOT reset int2 on −1 (unlike SpellCore :2374)",
	);
});

test("r1571: AURA_CHECK polluted mid-cast → return, no cast (:2476–2478)", () => {
	const w = mkWorld({});
	w.sender.auraPolluted = () => true;
	spellPointCore(w.sender, mkAction({ int2Parameter: 1 }), SC.AURA_CHECK, w.runtime);
	assert.equal(w.calls.castPoint.length, 0);
	assert.equal(w.calls.release, 0);
});
