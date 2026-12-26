// r1582 — verify Interact (Actor.cpp:3514–3551), HandleInteractV1 (:3703–3708) and
// GetPartyComment (:3710–3732) in Actor.js against upstream. Interact: type&0xff selects
// the Verbal start (Insult/Compliment/Special/Resp2Insult/Resp2Compliment), *_RESP set
// queue → DS_QUEUE flag; type&0xff00 → PST fixed slot (start += slot-1, choices=1), else
// BG1 random choices=3; default → return. HandleInteractV1: LastTalker = target global id,
// AddAction(GenerateAction(`Interact("<scriptname>")`)). GetPartyComment:
// RANDOM_BANTER_DIALOGS → HandleInteractV1 + true; else CheckInteract (interact.2da):
// I_NONE → false; I_DIALOG ("*") → LastTalker + GenerateActionDirect("Interact([-1])",
// target) + AddActionInFront + true; else Interact(type) and the target answers with
// I_COMPL_RESP / I_INSULT_RESP.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { DSF } from "../src/core/GameScript/ScriptFlags.js";
import { I, Verbal } from "../src/core/Scriptable/Actor.js";
import { Actor } from "../src/index.js";

function mkActor({ features = [], interactCell = "" } = {}) {
	const verbals = [];
	const actions = [];
	const front = [];
	const directs = [];
	const generated = [];
	const a = new Actor({
		hasFeature: (f) => features.includes(f),
		scriptRuntime: {
			isSavedTrigger: () => false,
			generateAction: (s) => (generated.push(s), { tag: s }),
		},
		generateActionDirect: (s, t) => (directs.push([s, t]), { tag: s }),
	});
	a.objects = { LastTalker: null };
	a.ScriptName = "TALKER";
	a.verbalConstant = (...args) => {
		verbals.push(args);
		return true;
	};
	a.addAction = (act) => actions.push(act);
	a.addActionInFront = (act) => front.push(act);
	a.services.gameData = {
		loadTable: (name) => (name === "interact" ? { queryField: () => interactCell } : null),
	};
	return { a, verbals, actions, front, directs, generated };
}

function mkTarget() {
	const t = new Actor({});
	t.ScriptName = "TARGET";
	t.GlobalID = "TGT1";
	t.interactCalls = [];
	t.interact = (type) => t.interactCalls.push(type);
	t.getGlobalID = () => "TGT1";
	t.getScriptName = () => "TARGET";
	return t;
}

test("r1582: Interact — verbal start, queue flag, PST fixed slot, BG1 random 3 (:3518–3550)", () => {
	const { a, verbals } = mkActor({});
	a.interact(I.INSULT);
	assert.deepEqual(verbals[0], [Verbal.Insult, 3, 0], "I_INSULT → Insult, choices 3, no queue");
	a.interact(I.COMPLIMENT);
	assert.deepEqual(verbals[1], [Verbal.Compliment, 3, 0]);
	a.interact(I.SPECIAL);
	assert.deepEqual(verbals[2], [Verbal.Special, 3, 0]);
	a.interact(I.INSULT_RESP);
	assert.deepEqual(
		verbals[3],
		[Verbal.Resp2Insult, 3, DSF.QUEUE],
		"*_RESP → DS_QUEUE (:3535, :3550)",
	);
	a.interact(I.COMPL_RESP);
	assert.deepEqual(verbals[4], [Verbal.Resp2Compliment, 3, DSF.QUEUE]);

	// PST fixed slot: type 0x200 | I_COMPLIMENT → slot 2 → start = Compliment + 1, choices 1
	a.interact(0x200 | I.COMPLIMENT);
	assert.deepEqual(
		verbals[5],
		[Verbal.Compliment + 1, 1, 0],
		"type&0xff00 → slot-1 offset, choices=1 (:3542–3544)",
	);

	a.interact(0); // I_NONE → default → return
	assert.equal(verbals.length, 6, "default → no VerbalConstant (:3548–3549)");
});

test("r1582: HandleInteractV1 — LastTalker + generated Interact action (:3703–3708)", () => {
	const { a, actions, generated } = mkActor({});
	const t = mkTarget();
	a.handleInteractV1(t);
	assert.equal(a.objects.LastTalker, "TGT1");
	assert.deepEqual(
		generated,
		['Interact("TARGET")'],
		'GenerateAction(fmt "Interact(\\"{}\\")") (:3706)',
	);
	assert.equal(actions.length, 1, "AddAction (:3707)");
});

test("r1582: GetPartyComment — V1 random banter, V2 dialog, simplified + response (:3710–3741)", () => {
	// RANDOM_BANTER_DIALOGS → HandleInteractV1
	const v1 = mkActor({ features: [GFFlags.RANDOM_BANTER_DIALOGS], interactCell: "i" });
	const t1 = mkTarget();
	assert.equal(v1.a.getPartyComment(t1), true);
	assert.equal(v1.a.objects.LastTalker, "TGT1");
	assert.deepEqual(v1.generated, ['Interact("TARGET")'], "V1 → HandleInteractV1 (:3712–3715)");

	// interact.2da cell "*" → I_DIALOG → V2: LastTalker + Interact([-1]) in front
	const v2 = mkActor({ interactCell: "*" });
	const t2 = mkTarget();
	assert.equal(v2.a.getPartyComment(t2), true);
	assert.equal(v2.a.objects.LastTalker, "TGT1");
	assert.deepEqual(v2.directs, [["Interact([-1])", t2]], "GenerateActionDirect (:3722)");
	assert.equal(v2.front.length, 1, "AddActionInFront (:3724)");

	// empty cell → I_NONE → false
	const none = mkActor({ interactCell: "" });
	assert.equal(none.a.getPartyComment(mkTarget()), false, "I_NONE → false (:3718)");

	// "c" → I_COMPLIMENT → simplified interact + target answers I_COMPL_RESP
	const comp = mkActor({ interactCell: "c" });
	const tc = mkTarget();
	assert.equal(comp.a.getPartyComment(tc), true);
	assert.deepEqual(comp.verbals[0], [Verbal.Compliment, 3, 0], "Interact(I_COMPLIMENT) (:3728)");
	assert.deepEqual(tc.interactCalls, [I.COMPL_RESP], "target->Interact(I_COMPL_RESP) (:3731–3733)");

	// "i" → I_INSULT → target answers I_INSULT_RESP
	const ins = mkActor({ interactCell: "i" });
	const ti = mkTarget();
	ins.a.getPartyComment(ti);
	assert.deepEqual(ins.verbals[0], [Verbal.Insult, 3, 0]);
	assert.deepEqual(ti.interactCalls, [I.INSULT_RESP], "(:3735–3737)");

	// "s" → I_SPECIAL → interact, no response
	const sp = mkActor({ interactCell: "s" });
	const ts = mkTarget();
	sp.a.getPartyComment(ts);
	assert.deepEqual(sp.verbals[0], [Verbal.Special, 3, 0]);
	assert.equal(ts.interactCalls.length, 0, "I_SPECIAL → no response (:3738–3740)");
});
