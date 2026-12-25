// r1556 — verify AttackedBy/StopAttack/IsInvisibleTo in Actor.js against upstream
// Actor.cpp: AttackedBy (:6633–6642, attackedby trigger, LastAttacker also for the party
// (LASTATTACKER-1), InParty → Autopause(ATTACKED)), StopAttack (:6651–6659, READY stance,
// lastAttack=0, secondround=false, InParty → Autopause(NOTARGET)), IsInvisibleTo
// (:11482–11512, 3ed MC_SEENPARTY + InDialog short-circuits, ankheg full invisibility,
// SEEINVISIBLE only from an Actor checker (:11494–11497 — port fix), flags 1/2/4 =
// stateInvisible/STATE_INVIS2/SS_SANCTUARY, default flags 5).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { AUTOPAUSE } from "../src/core/Interface.js";
import { TRIGGER } from "../src/core/Scriptable/Scriptable.js";
import { OpcodeParams } from "../src/includes/opcode_params.js";
import { Actor, IE, IE_ANI } from "../src/index.js";

function mkActor(services = {}, stats = {}) {
	const a = new Actor(services);
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

test("r1556: AttackedBy — trigger, LastAttacker, autopause (:6633–6642)", () => {
	const triggers = [];
	const pauses = [];
	const a = mkActor({});
	a.addTrigger = (t) => triggers.push(t);
	a.svc = () => ({ autopause: (...args) => pauses.push(args) });
	const attacker = { getGlobalID: () => "ATK1", getStat: (id) => (id === IE.IE_EA ? 30 : 0) };

	a.Modified[IE.IE_EA] = 30;
	a.InParty = 1;
	a.attackedBy(attacker);
	assert.equal(triggers[0].triggerID, TRIGGER.attackedby);
	assert.equal(triggers[0].param1, "ATK1");
	assert.equal(triggers[0].param2, 0, "no style told: only DEFAULT matches");
	assert.equal(a.objects.LastAttacker, "ATK1", "(:6637)");
	assert.deepEqual(pauses, [[AUTOPAUSE.ATTACKED, a]], "InParty → Autopause(ATTACKED) (:6640–6641)");

	// LASTATTACKER-1: a party member counts on either side
	a.objects.LastAttacker = null;
	a.attackedBy({ getGlobalID: () => "PC1", getStat: (id) => (id === IE.IE_EA ? IE.EA_PC : 0) });
	assert.equal(a.objects.LastAttacker, "PC1", "a party member attacked");
	a.Modified[IE.IE_EA] = IE.EA_PC;
	a.attackedBy(attacker);
	assert.equal(a.objects.LastAttacker, "ATK1", "a party member was attacked");

	// not InParty → no autopause
	pauses.length = 0;
	a.InParty = 0;
	a.attackedBy(attacker);
	assert.equal(pauses.length, 0);
});

test("r1556: StopAttack — READY stance, timers, autopause (:6651–6659)", () => {
	const pauses = [];
	const a = mkActor({});
	const stances = [];
	a.setStance = (s) => stances.push(s);
	a.svc = () => ({ autopause: (...args) => pauses.push(args) });
	a.Timers = { lastAttack: 99 };
	a.secondround = true;
	a.InParty = 1;
	a.stopAttack();
	assert.deepEqual(stances, [IE_ANI.READY], "SetStance(IE_ANI_READY) (:6653)");
	assert.equal(a.Timers.lastAttack, 0);
	assert.equal(a.secondround, false);
	assert.deepEqual(pauses, [[AUTOPAUSE.NOTARGET, a]], "InParty → Autopause(NOTARGET) (:6657–6658)");
});

test("r1556: IsInvisibleTo — 3ed short-circuits, ankheg, SEEINVISIBLE actor-only, flags (:11482–11512)", () => {
	const mk = (stats = {}, services = {}) => {
		const a = mkActor(services, stats);
		a.svc = () => ({ stateInvisible: 0x1000, ...services.svcOver });
		a.getStance = () => IE_ANI.AWAKE;
		a.getAnims = () => ({ getAnimType: () => 1 });
		a.hasSpellState = () => false;
		return a;
	};
	const actorChecker = { Type: 0, getSafeStat: (id) => (id === IE.IE_SEEINVISIBLE ? 0 : 0) };

	// 3ed: MC_SEENPARTY → false; in dialog → false
	let a = mk({ [IE.IE_MC_FLAGS]: IE.MC_SEENPARTY }, { svcOver: {} });
	a.third = true;
	a.getSafeStat = (id) =>
		id === IE.IE_MC_FLAGS ? IE.MC_SEENPARTY : id === IE.IE_STATE_ID ? 0x1000 : 0;
	assert.equal(a.isInvisibleTo(actorChecker), false, "3ed MC_SEENPARTY → false (:11484–11485)");
	a = mk();
	a.third = true;
	a.getSafeStat = (id) => (id === IE.IE_STATE_ID ? 0x1000 : 0);
	a.services.gameControl = { inDialog: () => true };
	assert.equal(a.isInvisibleTo(actorChecker), false, "3ed InDialog → false (:11490)");

	// ankheg underground → invisible to everyone
	a = mk();
	a.getStance = () => 10; // IE_ANI_WALK
	a.getAnims = () => ({ getAnimType: () => 17 }); // IE_ANI_TWO_PIECE
	assert.equal(a.isInvisibleTo(null), true, "ankheg stance+animtype → true (:11492–11494)");

	// actor checker with SEEINVISIBLE → false
	a = mk({ [IE.IE_STATE_ID]: 0x1000 });
	a.getSafeStat = (id) => (id === IE.IE_STATE_ID ? 0x1000 : 0);
	const seeInvis = { Type: 0, getSafeStat: (id) => (id === IE.IE_SEEINVISIBLE ? 1 : 0) };
	assert.equal(
		a.isInvisibleTo(seeInvis),
		false,
		"actor checker SEEINVISIBLE → false (:11496–11499)",
	);

	// non-actor checker with getSafeStat → SEEINVISIBLE ignored (port fix, :11494–11497)
	const doorChecker = { Type: 1, getSafeStat: (id) => (id === IE.IE_SEEINVISIBLE ? 1 : 0) };
	assert.equal(
		a.isInvisibleTo(doorChecker),
		true,
		"non-actor checker's SEEINVISIBLE ignored → still invisible",
	);

	// flags: default 5 = 1|4? no: 5 = 1|4 → stateInvisible + sanctuary
	assert.equal(a.isInvisibleTo(null), true, "flags&1 stateInvisible (:11502)");
	a.getSafeStat = (id) => (id === IE.IE_STATE_ID ? IE.STATE_INVIS2 : 0);
	assert.equal(a.isInvisibleTo(null, 2), true, "flags&2 STATE_INVIS2 (:11503)");
	assert.equal(a.isInvisibleTo(null, 1), false, "flags=1 but only INVIS2 set → false");
	a.hasSpellState = (s) => s === OpcodeParams.SS_SANCTUARY;
	assert.equal(a.isInvisibleTo(null, 4), true, "flags&4 SS_SANCTUARY (:11504)");
	a.getSafeStat = () => 0;
	a.hasSpellState = () => false;
	assert.equal(a.isInvisibleTo(null), false, "nothing set → false (:11506)");
});
