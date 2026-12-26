// r1583 — verify CommandActor (Actor.cpp:3808–3840) and IdleActions (:3842–3879) in
// Actor.js against upstream. CommandActor: ClearActions, ClearPath(true) only when
// clearPath, AddAction; freq = commandSndFreq + pstflags — case 1 return, case 2
// playedCommandSound gate + set + intentional fallthrough into case 3's PST RAND gate,
// case 3/4 PST-only RAND gates; then if GetFirstSelectedPC(false)==this →
// VerbalConstant(Verbal::Command, GetVBData("COMMAND_COUNT"), DS_CIRCLE). IdleActions:
// no area → return; panicMode != None → return; CombatCounter → ResetCommentTime + return;
// not on current area → return; cutscene → ResetCommentTime + return; !InParty →
// PlayExistenceSounds; else if !nonidle && !InMove && !Immobile: x = RAND(0,24), x==0 &&
// stance AWAKE → SetStance(IE_ANI_HEAD_TURN).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { RAND, seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { DSF } from "../src/core/GameScript/ScriptFlags.js";
import { PanicMode, Verbal } from "../src/core/Scriptable/Actor.js";
import { Actor, IE_ANI } from "../src/index.js";

function mkActor({ freq = 5, pst = false, selected = true, commandCount = 4 } = {}) {
	const calls = {
		cleared: 0,
		paths: [],
		actions: [],
		verbals: [],
		resets: 0,
		existence: 0,
		stances: [],
	};
	const a = new Actor({
		getFirstSelectedPC: () => (selected ? a : null),
	});
	a.svc = () => ({ commandSndFreq: freq, pstflags: pst });
	a.playedCommandSound = false;
	a.clearActions = () => calls.cleared++;
	a.clearPath = (b) => calls.paths.push(b);
	a.addAction = (act) => calls.actions.push(act);
	a.verbalConstant = (...args) => (calls.verbals.push(args), true);
	a.services.gameData = { getVBData: (k) => (k === "COMMAND_COUNT" ? commandCount : 0) };
	return { a, calls };
}

test("r1583: CommandActor — clear, path, action, freq switch, first-selected VB (:3810–3840)", () => {
	const { a, calls } = mkActor({ freq: 5 });
	const act = { tag: "atk" };
	a.commandActor(act, true);
	assert.equal(calls.cleared, 1, "ClearActions (:3810)");
	assert.deepEqual(calls.paths, [true], "ClearPath(true) when clearPath (:3811–3813)");
	assert.deepEqual(calls.actions, [act], "AddAction (:3814)");
	assert.deepEqual(
		calls.verbals[0],
		[Verbal.Command, 4, DSF.CIRCLE],
		"first selected PC → Command VB, DS_CIRCLE (:3837–3840)",
	);

	const np = mkActor({ freq: 5, selected: false });
	np.a.commandActor(act, false);
	assert.equal(np.calls.paths.length, 0, "clearPath=false → no ClearPath");
	assert.equal(np.calls.verbals.length, 0, "not first selected → no command sound (:3836)");

	const f1 = mkActor({ freq: 1 });
	f1.a.commandActor(act, false);
	assert.equal(f1.calls.verbals.length, 0, "freq 1 → return (:3817)");

	// freq 2: first call sets playedCommandSound and (non-pst) falls through to play
	const f2 = mkActor({ freq: 2 });
	f2.a.commandActor(act, false);
	assert.equal(f2.a.playedCommandSound, true, "case 2 sets playedCommandSound (:3820)");
	assert.equal(
		f2.calls.verbals.length,
		1,
		"non-pst falls through case 3 gate → plays (:3821–3824)",
	);
	f2.a.commandActor(act, false);
	assert.equal(f2.calls.verbals.length, 1, "second command: playedCommandSound → return (:3819)");
});

test("r1583: CommandActor — PST freq gates (fallthrough + RAND) (:3822–3830)", () => {
	// pst + commandSndFreq 1 → freq 2 → case 2 fallthrough into case 3: pstflags && RAND>50 → return
	for (const [seed, expectPlay] of [
		[3, null],
		[11, null],
	]) {
		seedInstance(seed);
		const r = RAND(1, 100);
		const w = mkActor({ freq: 1, pst: true });
		seedInstance(seed);
		w.a.commandActor({ tag: "x" }, false);
		const played = w.calls.verbals.length === 1;
		assert.equal(
			played,
			r <= 50,
			`pst freq2: RAND=${r} ${r > 50 ? ">" : "<="} 50 → ${r > 50 ? "return" : "play"} (fallthrough :3821–3826)`,
		);
	}
});

function mkIdle({
	area = true,
	panic = false,
	combat = 0,
	current = true,
	cutscene = false,
	inParty = 1,
	nonidle = false,
	moving = false,
	immobile = false,
	stance = IE_ANI.AWAKE,
} = {}) {
	const calls = { resets: 0, existence: 0, stances: [] };
	const map = { tag: "MAP" };
	const game = { combatCounter: combat, getCurrentArea: () => (current ? map : { tag: "OTHER" }) };
	const a = new Actor({
		game,
		inCutSceneMode: () => cutscene,
	});
	a.getCurrentArea = () => (area ? map : null);
	a.panicMode = panic ? PanicMode.RunAway : PanicMode.None;
	a.InParty = inParty;
	a.inMove = () => moving;
	a.immobile = () => immobile;
	a.getStance = () => stance;
	a.setStance = (s) => calls.stances.push(s);
	a.resetCommentTime = () => calls.resets++;
	a.playExistenceSounds = () => calls.existence++;
	return { a, calls };
}

test("r1583: IdleActions — gates and non-PC existence sounds (:3846–3872)", () => {
	assert.equal(mkIdle({ area: false }).a.idleActions(false), undefined, "no area → return (:3847)");
	assert.equal(mkIdle({ panic: true }).a.idleActions(false), undefined, "panic → return (:3849)");
	const c = mkIdle({ combat: 2 });
	c.a.idleActions(false);
	assert.equal(c.calls.resets, 1, "combat → ResetCommentTime + return (:3853–3856)");
	assert.equal(
		mkIdle({ current: false }).a.idleActions(false),
		undefined,
		"not current area → return (:3859)",
	);
	const cs = mkIdle({ cutscene: true });
	cs.a.idleActions(false);
	assert.equal(cs.calls.resets, 1, "cutscene → ResetCommentTime + return (:3862–3865)");
	const npc = mkIdle({ inParty: 0 });
	npc.a.idleActions(false);
	assert.equal(npc.calls.existence, 1, "!InParty → PlayExistenceSounds (:3868–3871)");
});

test("r1583: IdleActions — idle head-turn fidget on RAND(0,24)==0 while AWAKE (:3873–3878)", () => {
	// find seeds giving x==0 and x!=0
	let zeroSeed = -1;
	let nonzeroSeed = -1;
	for (let s = 1; s < 200 && (zeroSeed < 0 || nonzeroSeed < 0); s++) {
		seedInstance(s);
		const x = RAND(0, 24);
		if (x === 0 && zeroSeed < 0) zeroSeed = s;
		if (x !== 0 && nonzeroSeed < 0) nonzeroSeed = s;
	}
	const z = mkIdle({});
	seedInstance(zeroSeed);
	z.a.idleActions(false);
	assert.deepEqual(
		z.calls.stances,
		[IE_ANI.HEAD_TURN],
		`RAND(0,24)==0 && AWAKE → HEAD_TURN (seed ${zeroSeed}) (:3875–3877)`,
	);

	const nz = mkIdle({});
	seedInstance(nonzeroSeed);
	nz.a.idleActions(false);
	assert.equal(nz.calls.stances.length, 0, `RAND!=0 → no stance change (seed ${nonzeroSeed})`);

	const mv = mkIdle({ moving: true });
	seedInstance(zeroSeed);
	mv.a.idleActions(false);
	assert.equal(mv.calls.stances.length, 0, "InMove → no fidget (:3874)");

	const ni = mkIdle({ nonidle: true });
	seedInstance(zeroSeed);
	ni.a.idleActions(true);
	assert.equal(ni.calls.stances.length, 0, "nonidle → no fidget");

	const other = mkIdle({ stance: IE_ANI.WALK });
	seedInstance(zeroSeed);
	other.a.idleActions(false);
	assert.equal(other.calls.stances.length, 0, "stance != AWAKE → no fidget (:3876)");
});
