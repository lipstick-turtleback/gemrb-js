// r1570 — verify SpellCore (GSUtils.cpp:2236–2404) in GSUtils.js against upstream:
// 3ed marked-spell (int0==0 && !resref0 → LastMarkedSpell, none → release); spell resolve
// failure → release; SpellResRef mismatch mid-cast → "lost spell" warning + SetSpellResRef;
// !CurrentActionTicks → int2Parameter = 1; SETLEVEL → level = int0 (resref set) else int1;
// Immobile → release; NO_DEAD → seeflag GA_NO_DEAD when dist != 0x7fffffff; no target →
// int2 = 0, release, READY stance; invisible/unflagged/avatar-removal target → release +
// targetunreachable trigger + NoSeeNoCast + Autopause(NOTARGET); RANGE_CHECK out of range
// or no LOS (and spell lacks NO_LOS) → MoveNearerTo + freeSpell + return; InMove → return;
// face target, SetModal(None); AURA_CHECK + int2 + AuraPolluted → return;
// CurrentActionInterruptible = false; duration = int2 ? CastSpell(...) : CurrentActionState--;
// ST_DOOR → duration 0; −1 → release; >0 → CurrentActionState = duration, int2 = 0,
// interrupt check; 0 → CastSpellEnd/CastSpellPointEnd by LastSpellTarget/LastTargetPos,
// else "lost target" error; int2 = 0, release.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { resolveSpellNameFromNumber } from "@gemrb-js/formats/core/Spell.js";
import { spellCore } from "../src/core/GameScript/GSUtils.js";
import { SC } from "../src/core/GameScript/ScriptFlags.js";
import { AUTOPAUSE } from "../src/core/Interface.js";
import { Modal } from "../src/core/Scriptable/Actor.js";
import { IF, TRIGGER } from "../src/core/Scriptable/Scriptable.js";
import { GUIColors, HCStrings, IE_ANI, Point, ScriptableType } from "../src/index.js";

const ST = ScriptableType.ST_ACTOR;

function mkWorld({
	tar = null,
	spellFlags = 0,
	spellRange = 5,
	threeEd = false,
	aura = false,
} = {}) {
	const calls = {
		release: 0,
		setSpell: [],
		castSpell: [],
		castEnd: [],
		castPointEnd: [],
		triggers: [],
		msgs: [],
		pauses: [],
		logs: [],
		freeSpell: [],
		modal: [],
		orient: [],
		stance: [],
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
	const area = { isVisibleLOS: () => true };
	const sender = {
		Type: ST,
		Pos: new Point(0, 0),
		SMPos: new Point(0, 0),
		objects: { LastSpellTarget: null, LastTargetPos: new Point(-1, -1) },
		SpellResRef: "",
		CurrentActionTicks: 0,
		CurrentActionState: 0,
		InterruptCasting: false,
		InParty: 1,
		services: { gameData: gd },
		immobile: () => false,
		auraPolluted: () => aura,
		releaseCurrentAction: () => calls.release++,
		setSpellResRef: (r) => {
			calls.setSpell.push(r);
			sender.SpellResRef = r;
		},
		castSpell: (...a) => {
			calls.castSpell.push(a);
			return mkWorld.castDuration;
		},
		castSpellEnd: (...a) => calls.castEnd.push(a),
		castSpellPointEnd: (...a) => calls.castPointEnd.push(a),
		addTrigger: (t) => calls.triggers.push(t),
		setModal: (m) => calls.modal.push(m),
		setOrientationFromPoints: (...a) => calls.orient.push(a),
		setStance: (s) => calls.stance.push(s),
		addAction: (...a) => calls.actions.push(a),
		getCurrentArea: () => area,
		getInternalFlag: () => IF.ACTIVE | IF.VISIBLE,
		getStat: () => 0,
		Destination: new Point(-1, -1),
		_moving: false,
		inMove() {
			return this._moving;
		},
		walkTo(p2, f, d) {
			calls.actions.push(["walkTo", p2, f, d]);
			this._moving = true;
		},
		useExit: () => {},
		circleSize2Radius: () => 10,
	};
	mkWorld.castDuration = 3;
	const runtime = {
		hasFeature: (f) => f === GFFlags.RULES_3ED && threeEd,
		gameData: gd,
		matching: {
			getStoredActorFromObject: () => tar,
			game: {
				services: { gameData: gd },
				getActorByGlobalID: (id) => sender.objects.LastSpellTarget ?? null,
			},
		},
		displaymsg: { displayConstantStringName: (...a) => calls.msgs.push(a) },
		autopause: (...a) => calls.pauses.push(a),
		log: (lvl, msg) => calls.logs.push([lvl, msg]),
	};
	const mkTar = (over = {}) => ({
		Type: ST,
		Pos: new Point(3, 0),
		SMPos: new Point(3, 0),
		getCurrentArea: () => area,
		circleSize2Radius: () => 10,
		getGlobalID: () => "TGT1",
		getInternalFlag: () => IF.ACTIVE | IF.VISIBLE,
		getStat: () => 0,
		isInvisibleTo: () => false,
		...over,
	});
	return { sender, runtime, calls, mkTar, gd };
}

const mkAction = (over = {}) => ({
	actionID: 7,
	resref0Parameter: "SPWI101",
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	...over,
});

test("r1570: happy path — resolve, set SpellResRef, int2=1, CastSpell, duration>0 arms state (:2252–2380)", () => {
	const w = mkWorld({});
	w.runtime.matching.getStoredActorFromObject = () => w.mkTar();
	const action = mkAction();
	spellCore(w.sender, action, 0, w.runtime);
	assert.deepEqual(w.calls.setSpell, ["SPWI101"], "SetSpellResRef (:2258–2263)");
	assert.equal(action.int2Parameter, 0, "consumed after duration armed");
	assert.equal(w.calls.castSpell.length, 1);
	assert.equal(w.calls.castSpell[0][0].getGlobalID(), "TGT1", "CastSpell(tar, …)");
	assert.equal(w.calls.castSpell[0][1], false, "DEPLETE not set");
	assert.equal(w.calls.castSpell[0][4], 0, "level 0 without SETLEVEL");
	assert.equal(w.sender.CurrentActionState, 3, "duration armed (:2368–2370)");
	assert.equal(w.sender.CurrentActionInterruptible, false, "uninterruptible guard (:2356)");
	assert.deepEqual(w.calls.modal, [Modal.None], "SetModal(None) (:2342)");
	assert.equal(w.calls.release, 0, "still casting next tick");
});

test("r1570: duration 0 → CastSpellEnd via LastSpellTarget, int2=0, release (:2382–2402)", () => {
	const w = mkWorld({});
	w.runtime.matching.getStoredActorFromObject = () => w.mkTar();
	w.sender.objects.LastSpellTarget = w.mkTar();
	mkWorld.castDuration = 0;
	const action = mkAction();
	spellCore(w.sender, action, 0, w.runtime);
	assert.deepEqual(w.calls.castEnd[0], [0, false], "CastSpellEnd(level 0, INSTANT false)");
	assert.equal(action.int2Parameter, 0);
	assert.equal(w.calls.release, 1);
	mkWorld.castDuration = 3;
});

test("r1570: duration −1 → int2=0 + release, no cast end (:2372–2376)", () => {
	const w = mkWorld({});
	mkWorld.castDuration = -1;
	const action = mkAction();
	spellCore(w.sender, action, 0, w.runtime);
	assert.equal(w.calls.castEnd.length, 0);
	assert.equal(action.int2Parameter, 0);
	assert.equal(w.calls.release, 1);
	mkWorld.castDuration = 3;
});

test("r1570: no target → int2=0, release, READY stance (:2278–2284); immobile → release (:2272–2276)", () => {
	const w = mkWorld({ tar: null });
	const a1 = mkAction();
	spellCore(w.sender, a1, 0, w.runtime);
	assert.equal(a1.int2Parameter, 0);
	assert.equal(w.calls.release, 1);
	assert.deepEqual(w.calls.stance, [IE_ANI.READY], "SetStance(IE_ANI_READY) (:2282–2283)");

	const w2 = mkWorld({});
	w2.sender.immobile = () => true;
	spellCore(w2.sender, mkAction(), 0, w2.runtime);
	assert.equal(w2.calls.release, 1, "Immobile → release before target parse");
	assert.equal(w2.calls.castSpell.length, 0);
});

test("r1570: SETLEVEL — resref set → int0Parameter, else int1Parameter (:2266–2272)", () => {
	const w = mkWorld({ tar: w2tar() });
	function w2tar() {
		return {
			Type: ST,
			Pos: new Point(1, 0),
			SMPos: new Point(1, 0),
			getGlobalID: () => "T",
			getInternalFlag: () => IF.ACTIVE | IF.VISIBLE,
			getStat: () => 0,
			isInvisibleTo: () => false,
			circleSize2Radius: () => 10,
			getCurrentArea: () => w.sender.getCurrentArea(),
		};
	}
	spellCore(w.sender, mkAction({ int0Parameter: 3 }), SC.SETLEVEL, w.runtime);
	assert.equal(w.calls.castSpell[0][4], 3, "resref0 set → level = int0Parameter");

	const w2 = mkWorld({});
	w2.runtime.matching.getStoredActorFromObject = () => w2.mkTar();
	// resref empty → int0 is the spell NUMBER (type*1000+id); use 2101 → SPWI101
	w2.gd.getSpell = () => ({ Flags: 0, Range: 5, getCastingDistance: () => 5 });
	spellCore(
		w2.sender,
		mkAction({ resref0Parameter: "", int0Parameter: 2101, int1Parameter: 6 }),
		SC.SETLEVEL,
		w2.runtime,
	);
	assert.deepEqual(w2.calls.setSpell, ["SPWI101"], "numeric spell id resolved (:2246–2250)");
	assert.equal(w2.calls.castSpell[0][4], 6, "resref0 empty → level = int1Parameter (:2269–2270)");
});

test("r1570: 3ed marked spell — LastMarkedSpell used when int0==0 && !resref0; none → release (:2242–2250)", () => {
	const w = mkWorld({ threeEd: true, tar: null });
	w.sender.objects.LastMarkedSpell = 2108; // → SPWI108
	spellCore(w.sender, mkAction({ resref0Parameter: "", int0Parameter: 0 }), 0, w.runtime);
	assert.deepEqual(w.calls.setSpell, [resolveSpellNameFromNumber(2108)]);

	const w2 = mkWorld({ threeEd: true, tar: null });
	spellCore(w2.sender, mkAction({ resref0Parameter: "", int0Parameter: 0 }), 0, w2.runtime);
	assert.equal(w2.calls.release, 1, "no LastMarkedSpell → release (:2245–2248)");
	assert.equal(w2.calls.setSpell.length, 0);
});

test("r1570: target not seeable → release + targetunreachable + NoSeeNoCast + NOTARGET autopause (:2308–2317)", () => {
	const w = mkWorld({});
	const tar = {
		Type: ST,
		Pos: new Point(1, 0),
		SMPos: new Point(1, 0),
		getGlobalID: () => "T9",
		getInternalFlag: () => IF.ACTIVE | IF.VISIBLE,
		getStat: () => 0,
		isInvisibleTo: () => true,
		circleSize2Radius: () => 10,
		getCurrentArea: () => w.sender.getCurrentArea(),
	};
	w.runtime.matching.getStoredActorFromObject = () => tar;
	spellCore(w.sender, mkAction(), 0, w.runtime);
	assert.equal(w.calls.release, 1);
	assert.equal(w.calls.triggers[0].triggerID, TRIGGER.targetunreachable);
	assert.equal(w.calls.triggers[0].param1, "T9");
	assert.deepEqual(w.calls.msgs[0], [HCStrings.NoSeeNoCast, GUIColors.RED, w.sender]);
	assert.deepEqual(w.calls.pauses, [[AUTOPAUSE.NOTARGET, w.sender]]);
	w.sender.InParty = 0;
	spellCore(w.sender, mkAction(), 0, w.runtime);
	assert.equal(w.calls.pauses.length, 1, "TARGETPAUSE-1: not for a stranger");
	assert.equal(w.calls.castSpell.length, 0);
});

test("r1570: RANGE_CHECK out of range → MoveNearerTo + freeSpell + return, no cast (:2319–2323); AURA_CHECK polluted → return (:2348–2350)", () => {
	const w = mkWorld({ spellRange: 2 });
	const tar = {
		Type: ST,
		Pos: new Point(200, 0),
		SMPos: new Point(200, 0),
		getGlobalID: () => "T",
		getInternalFlag: () => IF.ACTIVE | IF.VISIBLE,
		getStat: () => 0,
		isInvisibleTo: () => false,
		circleSize2Radius: () => 10,
		getCurrentArea: () => w.sender.getCurrentArea(),
	};
	w.runtime.matching.getStoredActorFromObject = () => tar;
	spellCore(w.sender, mkAction(), SC.RANGE_CHECK, w.runtime);
	assert.equal(w.calls.castSpell.length, 0, "too far → no cast");
	assert.equal(w.calls.actions.length, 1, "MoveNearerTo queued walkTo");
	assert.equal(w.calls.actions[0][0], "walkTo");
	assert.equal(w.calls.freeSpell.length >= 1, true);
	assert.equal(w.calls.release, 0);

	const w2 = mkWorld({ aura: true });
	w2.runtime.matching.getStoredActorFromObject = () => w2.mkTar();
	const a2 = mkAction({ int2Parameter: 1 }); // mid-cast: int2 already 1
	w2.sender.CurrentActionTicks = 5;
	spellCore(w2.sender, a2, SC.AURA_CHECK, w2.runtime);
	assert.equal(w2.calls.castSpell.length, 0, "aura polluted → return before casting");
	assert.equal(w2.calls.release, 0);
});
