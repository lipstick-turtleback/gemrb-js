// r1529 — verify the XP/social action cluster in ActionLinks.js against upstream,
// and fix the one real gap found: AddXPObject dropped upstream's
// HasFeedback(FT_MISC) gate on the XP message (Actions.cpp:2953).
// Covers AddXPObject (:2944–2964), AddExperienceParty (:2988–2992), Enemy/Ally
// (:874–887, charm removal + EA set, familiar guard on Ally), ChangeAIScript
// (:897–904, MAX_SCRIPTS guard), LeaveParty (:3142–3149), PlayDead
// (:3304–3324 countdown/stance law).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { SX } from "../src/core/Game.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { IE_ANI } from "../src/core/Scriptable/Movable.js";
import { DS } from "../src/includes/defsounds.js";
import { HCStrings } from "../src/includes/strrefs.js";
import { MAX_SCRIPTS, Point, ScriptableType } from "../src/index.js";

const { ST_ACTOR } = ScriptableType;
const h = Object.fromEntries(actionLinksBatch.map(([n, fn]) => [n, fn]));

const act = (o = {}) => ({
	actionID: 0,
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	resref0Parameter: "",
	pointParameter: new Point(0, 0),
	objects: [],
	...o,
});

function rt({ object = null, game = {}, feedback = true, displaymsg } = {}) {
	const tokens = [];
	const sounds = [];
	return {
		matching: { getScriptableFromObject: () => object, game },
		hasFeedback: () => feedback,
		setTokenAsString: (n, v) => tokens.push([n, v]),
		displaymsg: displaymsg ?? {
			hasStringReference: (r) => r === HCStrings.GotQuestXP,
			displayConstantStringName: (...a) => tokens.push(["name", ...a]),
			displayConstantStringValue: (...a) => tokens.push(["value", ...a]),
		},
		playDefaultSound: (s, ch) => sounds.push([s, ch]),
		log() {},
		_tokens: tokens,
		_sounds: sounds,
	};
}

function mkActor() {
	return {
		Type: ST_ACTOR,
		xpCalls: [],
		addExperience(xp, flags) {
			this.xpCalls.push([xp, flags]);
		},
		fxqueue: {
			svc: () => ({ resolveEffect: (q) => q }),
			removed: [],
			removeAllEffects(fx) {
				this.removed.push(fx);
			},
		},
		bases: {},
		setBase(id, v) {
			this.bases[id] = v;
		},
		getBase(id) {
			return this.bases[id] ?? 0;
		},
	};
}

test("r1529: AddXPObject — token, feedback gate, message branch, XP, sound (:2944–2964)", () => {
	const actor = mkActor();
	const r = rt({ object: actor, feedback: true });
	h.addxpobject({}, act({ int0Parameter: 500, int1Parameter: 2 }), r);
	assert.deepEqual(r._tokens[0], ["EXPERIENCEAMOUNT", 500], "SetTokenAsString(:2951)");
	assert.deepEqual(
		r._tokens[1],
		["name", HCStrings.GotQuestXP, GUIColors.XPCHANGE, actor],
		"GotQuestXP branch when the strref exists (:2955)",
	);
	assert.deepEqual(
		actor.xpCalls,
		[[500, 2]],
		"AddExperience(xp, int1) — int1 is the SX_* control (:2962)",
	);
	assert.deepEqual(
		r._sounds,
		[[DS.DS_GOTXP, SFXChannel.ACTIONS]],
		"DS_GOTXP on the Actions channel (:2963)",
	);

	// FT_MISC feedback OFF: no message, but XP and sound still happen (Actions.cpp:2953 gate, r1529 fix)
	const r2 = rt({ object: mkActor(), feedback: false });
	h.addxpobject({}, act({ int0Parameter: 100 }), r2);
	assert.deepEqual(r2._tokens, [["EXPERIENCEAMOUNT", 100]], "no display call when FT_MISC is off");
	assert.equal(r2._sounds.length, 1, "sound is not gated");

	// no GotQuestXP strref → GotXP value branch (:2957)
	const actor3 = mkActor();
	const r3 = rt({
		object: actor3,
		displaymsg: {
			hasStringReference: () => false,
			displayConstantStringValue: (...a) => r3._tokens.push(["value", ...a]),
		},
	});
	h.addxpobject({}, act({ int0Parameter: 42 }), r3);
	assert.deepEqual(r3._tokens[1], ["value", HCStrings.GotXP, GUIColors.XPCHANGE, 42]);

	// non-actor target: logged refusal, nothing else
	const r4 = rt({ object: { Type: 99 } });
	const logs = [];
	r4.log = (l, m) => logs.push(m);
	h.addxpobject({}, act({ int0Parameter: 1 }), r4);
	assert.equal(r4._tokens.length, 0);
	assert.ok(logs.some((m) => m.includes("target object not found")));
});

test("r1529: AddExperienceParty shares int0 with SX_DIVIDE and plays DS_GOTXP (:2988–2992)", () => {
	const shared = [];
	const game = { shareXP: (xp, flags) => shared.push([xp, flags]) };
	const r = rt({ game });
	h.addexperienceparty({}, act({ int0Parameter: 1200 }), r);
	assert.deepEqual(shared, [[1200, SX.DIVIDE]]);
	assert.deepEqual(r._sounds, [[DS.DS_GOTXP, SFXChannel.ACTIONS]]);
});

test("r1529: Enemy/Ally remove charm and set EA; Ally skips familiars (:874–887)", () => {
	const a = mkActor();
	h.enemy(a, act(), rt());
	assert.deepEqual(
		a.fxqueue.removed,
		[{ name: "State:Charmed", opcode: -1 }],
		"RemoveAllEffects(fx_charm)",
	);
	assert.equal(a.bases[IE.IE_EA], IE.EA_ENEMY);

	const fam = mkActor();
	fam.bases[IE.IE_EA] = IE.EA_FAMILIAR;
	h.ally(fam, act(), rt());
	assert.equal(fam.bases[IE.IE_EA], IE.EA_FAMILIAR, "familiar guard: no EA change (:880)");
	assert.equal(fam.fxqueue.removed.length, 0, "charm not removed either");

	const b = mkActor();
	h.ally(b, act(), rt());
	assert.equal(b.bases[IE.IE_EA], IE.EA_ALLY);
	assert.equal(b.fxqueue.removed.length, 1);

	h.enemy({ Type: 99 }, act(), rt());
});

test("r1529: ChangeAIScript MAX_SCRIPTS guard and SetScript(resref, slot, false) (:897–904)", () => {
	const scripts = [];
	const sender = { setScript: (...a) => scripts.push(a) };
	h.changeaiscript(sender, act({ resref0Parameter: "BALDUR", int0Parameter: MAX_SCRIPTS }), rt());
	assert.equal(scripts.length, 0, "int0 >= MAX_SCRIPTS: no-op (:898–899)");
	h.changeaiscript(sender, act({ resref0Parameter: "OVERRIDE", int0Parameter: 7 }), rt());
	assert.deepEqual(
		scripts,
		[["OVERRIDE", 7, false]],
		"SetScript(resref, slot, false) — no queue clear (:903)",
	);
});

test("r1529: LeaveParty delegates to Game::LeaveParty (:3142–3149)", () => {
	const left = [];
	const actor = { Type: ST_ACTOR };
	h.leaveparty(actor, act(), rt({ game: { leaveParty: (a) => left.push(a) } }));
	assert.deepEqual(left, [actor]);
	h.leaveparty({ Type: 99 }, act(), rt({ game: { leaveParty: (a) => left.push(a) } }));
	assert.equal(left.length, 1, "non-actor sender: no-op");
});

test("r1529: PlayDead countdown law (:3304–3324)", () => {
	const stances = [];
	const actor = {
		Type: ST_ACTOR,
		setStance: (s) => stances.push(s),
		CurrentActionInterruptible: true,
	};
	const sender = {
		...actor,
		CurrentActionTicks: 0,
		CurrentActionState: 0,
		released: 0,
		releaseCurrentAction() {
			this.released++;
		},
	};
	// first run with int0: countdown armed + DIE stance, not interruptible
	h.playdead(sender, act({ int0Parameter: 3 }), rt());
	assert.equal(sender.CurrentActionInterruptible, false);
	assert.equal(
		sender.CurrentActionState,
		2,
		"armed to 3 on first run, then decremented (:3312–3323)",
	);
	assert.deepEqual(stances, [IE_ANI.DIE]);
	assert.equal(sender.released, 0);

	// ticks running: no re-arm even if int0 set again
	sender.CurrentActionTicks = 5;
	h.playdead(sender, act({ int0Parameter: 9 }), rt());
	assert.equal(sender.CurrentActionState, 1, "no re-arm when CurrentActionTicks set (:3309)");

	// countdown reaches 0 by decrement; the NEXT run sees state<=0 → GET_UP + release
	h.playdead(sender, act({ int0Parameter: 9 }), rt());
	assert.equal(sender.CurrentActionState, 0);
	assert.equal(sender.released, 0, "check is before the decrement (:3316–3320)");
	h.playdead(sender, act({ int0Parameter: 9 }), rt());
	assert.deepEqual(stances, [IE_ANI.DIE, IE_ANI.GET_UP]);
	assert.equal(sender.released, 1);

	// int0 = 0 and state 0: immediate GET_UP + release, no DIE
	const s2 = {
		...actor,
		CurrentActionTicks: 0,
		CurrentActionState: 0,
		released: 0,
		releaseCurrentAction() {
			this.released++;
		},
	};
	h.playdead(s2, act({ int0Parameter: 0 }), rt());
	assert.deepEqual(
		stances,
		[IE_ANI.DIE, IE_ANI.GET_UP, IE_ANI.GET_UP],
		"int0=0 path: straight to GET_UP",
	);
	assert.equal(s2.released, 1);

	// non-actor: release
	const na = {
		releaseCurrentAction() {
			this.r = 1;
		},
	};
	h.playdead(na, act(), rt());
	assert.equal(na.r, 1);
});
