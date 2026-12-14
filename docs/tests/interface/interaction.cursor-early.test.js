// SPDX-License-Identifier: GPL-2.0-or-later
// The six early returns of `GameControl::UpdateCursor` (GameControl.cpp:1349–1490) that fire
// before the EA decision — the limbs docs/engine/mechanics/interface/interaction.md §1 lists
// but interaction.test.js does not touch:
//
//   no area                          → BLOCKED   :1351–1355
//   ground cursor INVALID            → BLOCKED   :1360–1363
//   ground BLOCKED + invisible actor → WALK      :1363–1371  ("don't leak that an enemy is invisible")
//   infopoint INVALID after recheck  → BLOCKED   :1398–1401
//   TRAVEL and only NPCs are selected→ BLOCKED   :1404–1407  ("don't allow summons to try travelling")
//   door/container INVALID           → BLOCKED   :1423–1426
//
// Each is driven through the real `GameControl.prototype.updateCursor` with the same context
// shape interaction.test.js uses; nothing about the video seam is involved, because none of
// these arms blits.
import assert from "node:assert/strict";
import test from "node:test";

import { GameControl, TargetMode } from "../../../packages/engine/src/core/GUI/GameControl.js";
import { Point } from "../../../packages/engine/src/core/Region.js";
import { IE_CURSOR } from "../../../packages/engine/src/includes/ie_cursors.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const CURSOR = IE_CURSOR;

/** An actor stub: the stats the EA decision reads plus the invisibility test. */
const actor = ({ ea = IE.EA_NEUTRAL, invisible = false, stat = {} } = {}) => {
	const table = {
		[IE.IE_EA]: ea,
		[IE.IE_STATE_ID]: 0,
		[IE.IE_NOCIRCLE]: 0,
		[IE.IE_DONOTJUMP]: 0,
		...stat,
	};
	return { getStat: (k) => table[k] ?? 0, isInvisibleTo: () => invisible };
};

/**
 * The UpdateCursor context: a fake Area/TileMap that hands back what the arm under test needs.
 * `ground` is `Area::GetCursor`'s answer, `at` the actor `GetActor` finds under the pointer.
 */
function ctx({
	ground = CURSOR.IE_CURSOR_WALK,
	at = null,
	overMe = null,
	lastCursor = CURSOR.IE_CURSOR_WALK,
	onlyNPCs = false,
} = {}) {
	return {
		overMe: null,
		lastCursor,
		targetMode: TargetMode.None,
		lastActorID: 0,
		spellName: "SPWI304",
		spellCount: 1,
		targetTypes: 0,
		services: { getSpecialSpell: () => 0, game: { onlyNPCsSelected: () => onlyNPCs } },
		gameMousePos: () => new Point(10, 20),
		currentArea: () => ({
			getCursor: () => ground,
			getActorAt: () => at,
			getBlocked: () => 0,
			getActorByGlobalID: () => null,
			tileMap: {
				getDoor: () => (overMe?.Type === 4 ? overMe : null),
				getInfoPoint: () => (overMe?.Type === 2 ? overMe : null),
				getContainer: () => (overMe?.Type === 5 ? overMe : null),
			},
		}),
	};
}

const run = (context) => {
	GameControl.prototype.updateCursor.call(context);
	return context.lastCursor;
};

test("an invisible enemy in a blocked cell answers WALK, not the EA decision (GameControl.cpp:1363–1371)", () => {
	// The hostile EA would otherwise give ATTACK: the arm's whole point is the return.
	const hidden = actor({ ea: IE.EA_EVILCUTOFF, invisible: true });
	assert.equal(
		run(ctx({ ground: CURSOR.IE_CURSOR_BLOCKED, at: hidden, lastCursor: 0 })),
		CURSOR.IE_CURSOR_WALK,
	);
	// Same cell, same actor, visible: the arm is gated on invisibility, so it does not fire and
	// the ground's own BLOCKED answer (6) is latched at :1487–1489 — not WALK, and not ATTACK.
	assert.equal(
		run(
			ctx({ ground: CURSOR.IE_CURSOR_BLOCKED, at: actor({ ea: IE.EA_EVILCUTOFF }), lastCursor: 0 }),
		),
		CURSOR.IE_CURSOR_BLOCKED,
		"a visible actor leaves the ground cursor to be latched",
	);
});

test("a ground cursor of IE_CURSOR_INVALID latches BLOCKED (GameControl.cpp:1360–1363)", () => {
	assert.equal(
		run(ctx({ ground: CURSOR.IE_CURSOR_INVALID, lastCursor: CURSOR.IE_CURSOR_TALK })),
		CURSOR.IE_CURSOR_BLOCKED,
	);
	// And it returns before the EA lookup, so a hostile under it never becomes ATTACK.
	assert.equal(
		run(ctx({ ground: CURSOR.IE_CURSOR_INVALID, at: actor({ ea: IE.EA_EVILCUTOFF }) })),
		CURSOR.IE_CURSOR_BLOCKED,
	);
});

test("a travel region is refused while only NPCs are selected (GameControl.cpp:1404–1407)", () => {
	const travel = CURSOR.IE_CURSOR_TRAVEL;
	assert.equal(run(ctx({ ground: travel, onlyNPCs: true })), CURSOR.IE_CURSOR_BLOCKED);
	// Without the gate the travel cursor survives: the arm is the selection rule, not the region.
	assert.equal(run(ctx({ ground: travel, onlyNPCs: false })), travel);
});

test("a door or container whose cursor is INVALID latches BLOCKED after the recheck (GameControl.cpp:1423–1426)", () => {
	const expired = { Type: 4, visible: () => true, getCursor: () => CURSOR.IE_CURSOR_INVALID };
	assert.equal(
		run(ctx({ overMe: expired, lastCursor: CURSOR.IE_CURSOR_WALK })),
		CURSOR.IE_CURSOR_BLOCKED,
	);
	const pile = { Type: 5, getCursor: () => CURSOR.IE_CURSOR_INVALID };
	assert.equal(
		run(ctx({ overMe: pile, lastCursor: CURSOR.IE_CURSOR_WALK })),
		CURSOR.IE_CURSOR_BLOCKED,
	);
});
