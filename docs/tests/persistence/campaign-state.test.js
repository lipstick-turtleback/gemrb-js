// SPDX-License-Identifier: GPL-2.0-or-later
// The save-eligibility laws of docs/engine/mechanics/persistence/campaign-state.md, driven
// through the real `canSave` (SaveGameIterator.cpp:453–549). The page says the *order* of the
// checks decides which refusal a player sees, so it is pinned here as a precedence chain: cutscene → store → dialog → combat → AoE projectile(10) → AF_NOSAVE(4) →
// party loop(5,6,7,9) → dialog action near the leader(8). `GEM_ERROR`(-1) marks the three
// oracle seams — no GameControl (:471), no Game (:481), no area (:491) — and, as the port's own
// rule-12 branch, a party with no leader yet (upstream dereferences it at :537); `GEM_OK`(0) a
// save that is allowed.
import assert from "node:assert/strict";
import test from "node:test";
import { GEM_ERROR, GEM_OK } from "../../../packages/engine/src/core/errors.js";
import { AF_DIALOG } from "../../../packages/engine/src/core/GameScript/ScriptFlags.js";
import { canSave } from "../../../packages/engine/src/core/SaveGameIterator.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

/** A save scene whose every refusal can be switched on independently. */
function scene({
	cutscene = false,
	store = false,
	dialog = false,
	combat = 0,
	area = true,
	trap = false,
	noSave = false,
	party = [{ area: "here", state: 0, berserk: 0, enemy: false, rest: null }],
	leader = true,
	nearby = [],
	gameControl = true,
	game = true,
} = {}) {
	const areaObj = {
		name: "here",
		getNextTrap: () => ({ trap: trap ? "SPWI304" : null }),
		isNoSave: () => noSave,
		anyEnemyNearPoint: () => party.some((member) => member.enemy),
		getAllActorsInRadius: () => nearby,
	};
	const members = party.map((member) => ({
		Pos: { x: 1, y: 1 },
		getStat: (stat) => {
			if (stat === IE.IE_STATE_ID) return member.state;
			if (stat === IE.IE_CHECKFORBERSERK) return member.berserk;
			return 0;
		},
		getCurrentArea: () => (member.otherArea ? { name: "elsewhere" } : areaObj),
		fxqueue: {
			hasEffect: () => (member.rest ? { Parameter1: 41234, Parameter2: member.rest } : null),
		},
	}));
	const shown = [];
	return {
		shown,
		args: {
			gameControl: gameControl
				? {
						inCutSceneMode: () => cutscene,
						inDialog: () => dialog,
					}
				: null,
			currentStore: store ? { kind: "store" } : null,
			game: game
				? {
						combatCounter: combat,
						getCurrentArea: () => (area ? areaObj : null),
						getPartySize: () => members.length,
						getPC: (i) => (leader || i > 0 ? members[i] : undefined),
					}
				: null,
			displayMessage: {
				displayMsgCentered: (ref) => shown.push(ref),
				displayStringRef: (ref) => shown.push(ref),
				getColor: () => 0,
			},
			actionFlags: { 42: AF_DIALOG },
		},
	};
}

const code = (options) => {
	const s = scene(options);
	return canSave(s.args);
};

test("the precedence chain: the first refusal wins (SaveGameIterator.cpp:453–545)", () => {
	// every switch on: cutscene is the first check
	assert.equal(code({ cutscene: true, store: true, dialog: true, combat: 1, trap: true }), 1);
	// cutscene off → the store, still before the dialog
	assert.equal(code({ store: true, dialog: true, combat: 1, trap: true }), 1);
	// then the dialog
	assert.equal(code({ dialog: true, combat: 1, trap: true, noSave: true }), 2);
	// then combat
	assert.equal(code({ combat: 1, trap: true, noSave: true }), 3);
	// then the area-of-effect projectile check, before the no-save area flag
	assert.equal(code({ trap: true, noSave: true }), 10);
	// then the area flag, before any party condition
	assert.equal(code({ noSave: true, party: [{ area: "here", state: IE.STATE_MINDLESS }] }), 4);
	// The party loop walks the roster BACKWARDS (`while (i--)`), so the *last* member decides
	// first — a real ordering law the page's "party conditions" hides.
	const split = { otherArea: true };
	const mad = { state: IE.STATE_NOSAVE };
	assert.equal(code({ party: [split, mad] }), 5, "index 1 (mad) is checked before index 0");
	assert.equal(code({ party: [mad, split] }), 6, "and the other way round the split wins");
	assert.equal(code({ party: [{ rest: 1 }, { enemy: true }] }), 7);
	// the resting-disabled opcode sits after the enemy check inside the same loop
	assert.equal(code({ party: [{ rest: 2 }] }), 9);
	// and a dialog about to start near the leader is the last check of all
	assert.equal(code({ nearby: [{ getCurrentAction: () => ({ actionID: 42 }) }] }), 8);
	// nothing in the way
	assert.equal(code(), GEM_OK);
});

test("missing seams are errors, not saves", () => {
	assert.equal(code({ gameControl: false }), GEM_ERROR, "no GameControl");
	assert.equal(code({ game: false }), GEM_ERROR, "no Game");
	assert.equal(code({ area: false }), GEM_ERROR, "no current area");
	// Port addition (rule 12): upstream reaches `game->GetPC(0, true)->Pos` at :537 unchecked.
	assert.equal(code({ leader: false }), GEM_ERROR, "no party leader yet");
});

test("the party conditions are the three named stats", () => {
	for (const state of [IE.STATE_NOSAVE, IE.STATE_MINDLESS]) {
		assert.equal(code({ party: [{ state }] }), 5, `state ${state}`);
	}
	assert.equal(code({ party: [{ berserk: 1 }] }), 5, "IE_CHECKFORBERSERK alone is enough");
	assert.equal(
		code({ party: [{ rest: 1 }] }),
		9,
		"the DisableRest effect (op 322) with Parameter2",
	);
	assert.equal(code({ party: [{ rest: 0 }] }), GEM_OK, "Parameter2 == 0 does not refuse");
});

test("each refusal shows its own reason string", () => {
	// HCStrings CantSaveStore / CantSaveDialog / CantSaveCombat are distinct ids, all shown
	// centered; the port adds one WARNING log line per refusal (rule 12) but no second message.
	const shown = [{ store: true }, { dialog: true }, { combat: 1 }].map((options) => {
		const s = scene(options);
		assert.notEqual(canSave(s.args), GEM_OK);
		assert.equal(s.shown.length, 1, "exactly one centered message");
		return s.shown[0];
	});
	assert.equal(new Set(shown).size, 3, "three different strings");
	for (const ref of shown) assert.equal(typeof ref, "number");
});
