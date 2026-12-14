// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/characters/thieving.md §Pickpocket. The three flags the action runs on are
// not constants: `turnHostile` starts as HasFeature(STEAL_IS_ATTACK), `reportFailure` as
// HasFeedback(FT_MISC) (both `static` locals, so computed once) and `breakInvisibility`
// as true, and **ppbehave.2da overrides all three on every call**
// (`Actions.cpp:4676–4681`; REPORT_FAILURE is ANDed in). The failure branch then splits
// on `turnHostile && !HAS_EE_EFFECTS` between `AttackedBy` and `trigger_pickpocketfailed`
// (`:4734–4738`). The gold quirk is here too: after a successful *item* steal `ret` is
// still `MIC::NoItem`, so the money branch runs as well (`:4754–4775`).
// Engine: `core/GameScript/ActionLinks.js`, the `pickpockets` action.
import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../../../packages/engine/src/core/Core.js";
import { actionLinksBatch } from "../../../packages/engine/src/core/GameScript/ActionLinks.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { ASI } from "../../../packages/engine/src/core/Inventory.js";
import { TRIGGER } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { HCStrings } from "../../../packages/engine/src/includes/strrefs.js";

const PICKPOCKETS = actionLinksBatch.find(([name]) => name === "pickpockets");
assert.ok(PICKPOCKETS, "the pickpockets action is registered");

/** A ppbehave.2da stand-in: `queryFieldSigned(row, "VALUE")`. */
function ppbehave(values) {
	return {
		queryFieldSigned: (row, col) => {
			assert.equal(col, "VALUE");
			return values[row] ?? 0;
		},
	};
}

/** Two actors at the same point (distance 0), a victim and a thief. */
function scene({ gold = 0, victimPick = 0, thiefPick = 60, table = null, feature = true } = {}) {
	const log = {
		msgs: [],
		triggers: [],
		attacked: [],
		modal: [],
		cured: 0,
		released: 0,
		shared: [],
	};
	const mk = (pick, isThief) => ({
		Type: ScriptableType.ST_ACTOR,
		Pos: { x: 0, y: 0 },
		circleSize2Radius: () => 0,
		getScriptName: () => (isThief ? "thief" : "victim"),
		getCurrentArea: () => ({ addItemToLocation: () => {} }),
		getGlobalID: () => (isThief ? 7 : 9),
		getStat: (s) =>
			s === IE.IE_PICKPOCKET ? pick : s === IE.IE_GOLD ? gold : s === IE.IE_EA ? 0 : 0,
		getBase: (s) => (s === IE.IE_GOLD ? gold : 0),
		setBase: (s, v) => {
			if (s === IE.IE_GOLD) gold = v;
		},
		getSkill: () => 0,
		luckyRoll: () => 0,
		getXPLevel: () => 1,
		getAbilityBonus: () => 0,
		InParty: true,
		inventory: {
			findStealableItem: () => -1, // no item: the money branch is the one under test
			removeItem: () => null,
			addSlotItem: () => ASI.SUCCESS,
		},
		addTrigger: (t) => log.triggers.push(t),
		setModal: (m) => log.modal.push(m),
		cureInvisibility: () => log.cured++,
		attackedBy: (a) => log.attacked.push(a),
		releaseCurrentAction: () => log.released++,
		verbalConstant: () => {},
	});
	const thief = mk(thiefPick, true);
	const victim = mk(victimPick, false);
	const tables = { ppbehave: table, sltsteal: null };
	const runtime = {
		matching: {
			getStoredActorFromObject: () => victim,
			game: { services: { gameData: null }, shareXP: (xp, flags) => log.shared.push([xp, flags]) },
		},
		hasFeature: (f) => (f === GFFlags.STEAL_IS_ATTACK ? feature : false),
		hasFeedback: () => true,
		gameData: {
			loadTable: (name) => tables[name] ?? null,
			getXPBonus: () => 0,
			GoldResRef: "MISC07",
		},
		randomNumValue: 3, // 3 % gold = 3, +1 → 4 gold
		roll: () => 1,
		displaymsg: { displayMsgAtLocation: (str) => log.msgs.push(str) },
		displayStringCoreVC: () => {},
	};
	return { thief, victim, runtime, log };
}

const run = ({ thief, victim, runtime }) => PICKPOCKETS[1](thief, {}, runtime) ?? victim;

test("no ppbehave: the feature decides the hostility and the trigger is not taken", () => {
	const s = scene({ victimPick: 60 }); // skill 60 - 60 = 0 < DC 50 → noticed
	run(s);
	assert.ok(s.log.msgs.includes(HCStrings.PickpocketFail), "PickpocketFail (81) shown");
	assert.equal(s.log.attacked.length, 1, "AttackedBy on the BCaS classic arm");
	assert.deepEqual(s.log.triggers, [], "no trigger on that arm");
	assert.equal(s.log.modal.length, 1);
	assert.equal(s.log.cured, 1, "invisibility is cured by default");
});

test("ppbehave TURN_HOSTILE=0 takes the trigger arm instead of AttackedBy", () => {
	const s = scene({ victimPick: 60, table: ppbehave({ TURN_HOSTILE: 0 }) });
	run(s);
	assert.deepEqual(s.log.attacked, []);
	assert.equal(s.log.triggers.length, 1);
	assert.equal(s.log.triggers[0].triggerID, TRIGGER.pickpocketfailed);
	assert.equal(TRIGGER.pickpocketfailed, 0x5d);
});

test("ppbehave REPORT_FAILURE=0 suppresses PickpocketFail but not the hostility", () => {
	const s = scene({ victimPick: 60, table: ppbehave({ REPORT_FAILURE: 0, TURN_HOSTILE: 1 }) });
	run(s);
	assert.ok(!s.log.msgs.includes(HCStrings.PickpocketFail), "no message with the row at 0");
	assert.equal(s.log.attacked.length, 1, "turnHostile still true");
});

test("ppbehave BREAK_INVISIBILITY=0 keeps the thief invisible on a failed attempt", () => {
	const s = scene({ victimPick: 60, table: ppbehave({ BREAK_INVISIBILITY: 0 }) });
	run(s);
	assert.deepEqual(s.log.modal, []);
	assert.equal(s.log.cured, 0);
});

test("stealing gold: the money branch runs even though no item was taken", () => {
	const s = scene({ gold: 100 });
	run(s);
	// money = (RandomNumValue % gold) + 1 = (3 % 100) + 1 = 4 (Actions.cpp:4758)
	assert.equal(s.victim.getStat(IE.IE_GOLD), 96, "victim debited 4 gold");
	assert.ok(s.log.msgs.includes(HCStrings.PickpocketDone), "PickpocketDone (79)");
	assert.equal(s.log.shared.length, 1, "XP shared (XP_PICKPOCKET)");
	assert.equal(s.log.shared[0][1], 1, "SX_DIVIDE");
});
