// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/interface/interaction.md §1/§2: the cursor selection law
// (UpdateCursor, GameControl.cpp:1428–1490) and the target-mode → sprite map.
// docs/tests/world/doors.test.js already pins the door share of the hover/click law.

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl, TargetMode } from "../../../packages/engine/src/core/GUI/GameControl.js";
import { Point } from "../../../packages/engine/src/core/Region.js";
import { PATH_MAP_FLAGS } from "../../../packages/engine/src/core/Searchmap.js";
import { IE_CURSOR } from "../../../packages/engine/src/includes/ie_cursors.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const GRAY = IE_CURSOR.IE_CURSOR_GRAY;

/** An actor stub: only the stats UpdateCursor reads. */
function actor(stat = {}) {
	const table = {
		[IE.IE_EA]: IE.EA_NEUTRAL,
		[IE.IE_STATE_ID]: 0,
		[IE.IE_NOCIRCLE]: 0,
		[IE.IE_DONOTJUMP]: 0,
		...stat,
	};
	return { getStat: (k) => table[k] ?? 0 };
}

/**
 * A GameControl context with just the state and services UpdateCursor touches, so
 * the method can run without the ctor (same shape as gamecontrol-cursor.test.js).
 */
function cursorCtx({
	base = IE_CURSOR.IE_CURSOR_WALK,
	lastActor = null,
	overMe = null,
	lastCursor = 0,
	targetMode = TargetMode.None,
	searchmap = 0,
	special = 0,
	targetTypes = 0,
} = {}) {
	const ctx = {
		overMe: null,
		lastCursor,
		targetMode,
		lastActorID: lastActor ? 7 : 0,
		spellName: "SPWI304",
		spellCount: 1,
		targetTypes,
		services: { getSpecialSpell: () => special },
		gameMousePos: () => new Point(10, 20),
		currentArea: () => ({
			// Area::GetCursor (Map.cpp:939–948 hands the ground cursor); the door/region
			// overrides below stand in for TileMap's own GetCursor calls.
			getCursor: () => base,
			getActorAt: () => null,
			getBlocked: () => searchmap,
			getActorByGlobalID: (id) => (id === 7 ? lastActor : null),
			tileMap: {
				getDoor: () => (overMe?.Type === 4 ? overMe : null),
				getInfoPoint: () => (overMe && overMe.Type >= 2 && overMe.Type <= 3 ? overMe : null),
				getContainer: () => (overMe?.Type === 5 ? overMe : null),
			},
		}),
	};
	return ctx;
}

const run = (ctx) => {
	GameControl.prototype.updateCursor.call(ctx);
	return ctx.lastCursor;
};

test("UpdateCursor: EA decision — hostile, goodbutred, talkable, else normal (GameControl.cpp:1433–1446)", () => {
	// >= EA_EVILCUTOFF (200) → attack
	assert.equal(
		run(cursorCtx({ lastActor: actor({ [IE.IE_EA]: 200 }) })),
		IE_CURSOR.IE_CURSOR_ATTACK,
	);
	assert.equal(
		run(cursorCtx({ lastActor: actor({ [IE.IE_EA]: 255 }) })),
		IE_CURSOR.IE_CURSOR_ATTACK,
	);
	// EA_GOODBUTRED (28) is hostile-looking but not >= 200: the explicit == arm catches it
	assert.equal(
		run(cursorCtx({ lastActor: actor({ [IE.IE_EA]: 28 }) })),
		IE_CURSOR.IE_CURSOR_ATTACK,
	);
	// > EA_CHARMED (6) → talk; 7 is the first talkable value, 6 (charmed) is not
	assert.equal(run(cursorCtx({ lastActor: actor({ [IE.IE_EA]: 7 }) })), IE_CURSOR.IE_CURSOR_TALK);
	assert.equal(run(cursorCtx({ lastActor: actor({ [IE.IE_EA]: 6 }) })), IE_CURSOR.IE_CURSOR_NORMAL);
	// a PC (2) is below CHARMED → the plain cursor, not talk
	assert.equal(run(cursorCtx({ lastActor: actor({ [IE.IE_EA]: 2 }) })), IE_CURSOR.IE_CURSOR_NORMAL);
});

test("UpdateCursor: NOCIRCLE and bird early-returns leave lastCursor alone (GameControl.cpp:1430–1437)", () => {
	// A bird (DNJ_BIRD = 3) returns before the EA decision — even a hostile one.
	const bird = actor({ [IE.IE_EA]: 255, [IE.IE_DONOTJUMP]: 3 });
	assert.equal(
		run(cursorCtx({ lastActor: bird, lastCursor: IE_CURSOR.IE_CURSOR_WALK })),
		IE_CURSOR.IE_CURSOR_WALK,
	);
	// NOCIRCLE returns inside the talkable arm only, so the attack arm above still wins.
	const noCircle = actor({ [IE.IE_EA]: 100, [IE.IE_NOCIRCLE]: 1 });
	assert.equal(
		run(cursorCtx({ lastActor: noCircle, lastCursor: IE_CURSOR.IE_CURSOR_WALK })),
		IE_CURSOR.IE_CURSOR_WALK,
	);
	// …and it does not shadow the hostile arm.
	const hostileNoCircle = actor({ [IE.IE_EA]: 255, [IE.IE_NOCIRCLE]: 1 });
	assert.equal(run(cursorCtx({ lastActor: hostileNoCircle })), IE_CURSOR.IE_CURSOR_ATTACK);
});

test("UpdateCursor: the frozen/stoned gray bit is `& (STATE_CANTMOVE ^ STATE_SLEEP)` (GameControl.cpp:1440–1443)", () => {
	const talk = (state) =>
		run(cursorCtx({ lastActor: actor({ [IE.IE_EA]: 100, [IE.IE_STATE_ID]: state }) }));
	// STATE_SLEEP is INSIDE STATE_CANTMOVE, so the upstream XOR drops it: a sleeping
	// creature keeps the plain talk cursor.
	assert.equal(talk(IE.STATE_SLEEP), IE_CURSOR.IE_CURSOR_TALK);
	// Stunned is in the XOR mask → gray talk.
	assert.equal(talk(IE.STATE_STUNNED), IE_CURSOR.IE_CURSOR_TALK | GRAY);
	// Both bits: the stun still greys it though the sleep bit was dropped.
	assert.equal(talk(IE.STATE_SLEEP | IE.STATE_STUNNED), IE_CURSOR.IE_CURSOR_TALK | GRAY);
});

test("UpdateCursor: target modes override the hover cursor and add their gray rules (GameControl.cpp:1449–1485)", () => {
	// Talk with no actor is gray; with a healthy actor it is not.
	assert.equal(run(cursorCtx({ targetMode: TargetMode.Talk })), IE_CURSOR.IE_CURSOR_TALK | GRAY);
	assert.equal(
		run(cursorCtx({ targetMode: TargetMode.Talk, lastActor: actor() })),
		IE_CURSOR.IE_CURSOR_TALK,
	);
	// Attack: gray only when nothing is hovered or the hover is a plain trigger/region.
	assert.equal(
		run(cursorCtx({ targetMode: TargetMode.Attack })),
		IE_CURSOR.IE_CURSOR_ATTACK | GRAY,
	);
	const travel = { Type: 3, getCursor: () => IE_CURSOR.IE_CURSOR_TRAVEL };
	assert.equal(
		run(cursorCtx({ targetMode: TargetMode.Attack, overMe: travel })),
		IE_CURSOR.IE_CURSOR_ATTACK,
	);
	// Cast: upstream's `blocked` local is the cell's PASSABLE|TRAVEL|ACTOR mask, so it is
	// TRUE on walkable ground; gray = not-AreaTarget AND (ground not walkable OR (spell
	// takes no point AND nothing is hovered)).
	const IMPASSABLE = 0;
	const WALKABLE = PATH_MAP_FLAGS.PASSABLE;
	assert.equal(
		run(cursorCtx({ targetMode: TargetMode.Cast, searchmap: IMPASSABLE })),
		IE_CURSOR.IE_CURSOR_CAST | GRAY,
	);
	// walkable ground, but a creature-only spell with no actor under the cursor: still gray
	assert.equal(
		run(cursorCtx({ targetMode: TargetMode.Cast, searchmap: WALKABLE })),
		IE_CURSOR.IE_CURSOR_CAST | GRAY,
	);
	// a hovered actor satisfies the target requirement
	assert.equal(
		run(cursorCtx({ targetMode: TargetMode.Cast, searchmap: WALKABLE, lastActor: actor() })),
		IE_CURSOR.IE_CURSOR_CAST,
	);
	// An AreaTarget special spell (32) ignores the search map entirely…
	assert.equal(
		run(cursorCtx({ targetMode: TargetMode.Cast, searchmap: IMPASSABLE, special: 32 })),
		IE_CURSOR.IE_CURSOR_CAST,
	);
	// A point-target spell (GA_POINT = 64) needs no hovered actor on walkable ground…
	assert.equal(
		run(cursorCtx({ targetMode: TargetMode.Cast, searchmap: WALKABLE, targetTypes: 64 })),
		IE_CURSOR.IE_CURSOR_CAST,
	);
	// …but it cannot make impassable ground castable: `!blocked` alone greys that.
	assert.equal(
		run(cursorCtx({ targetMode: TargetMode.Cast, searchmap: IMPASSABLE, targetTypes: 64 })),
		IE_CURSOR.IE_CURSOR_CAST | GRAY,
	);
	// Defend is gray without an actor.
	assert.equal(
		run(cursorCtx({ targetMode: TargetMode.Defend })),
		IE_CURSOR.IE_CURSOR_DEFEND | GRAY,
	);
	// Pick: an actor → pick; nothing hovered → the gray stealth cursor.
	assert.equal(
		run(cursorCtx({ targetMode: TargetMode.Pick, lastActor: actor() })),
		IE_CURSOR.IE_CURSOR_PICK,
	);
	assert.equal(run(cursorCtx({ targetMode: TargetMode.Pick })), IE_CURSOR.IE_CURSOR_STEALTH | GRAY);
});

test("UpdateCursor: an invalid ground cursor latches BLOCKED; a negative nextCursor keeps lastCursor (GameControl.cpp:1360–1363,1487–1489)", () => {
	assert.equal(run(cursorCtx({ base: IE_CURSOR.IE_CURSOR_INVALID })), IE_CURSOR.IE_CURSOR_BLOCKED);
	// Pick mode over a travel region: the region's cursor is INVALID for a non-travel mode,
	// which latches BLOCKED before the actor test — not STEALTH.
	const travel = { Type: 3, getCursor: () => IE_CURSOR.IE_CURSOR_INVALID };
	assert.equal(
		run(cursorCtx({ targetMode: TargetMode.Pick, overMe: travel })),
		IE_CURSOR.IE_CURSOR_BLOCKED,
	);
});

test("GetTargetActionCursor: each target mode names its cursor (GameControl.cpp:1256–1282)", () => {
	const seen = [];
	const ctx = {
		services: {
			cursorAt(i) {
				seen.push(i);
				return { index: i };
			},
		},
	};
	const map = [
		[TargetMode.Talk, IE_CURSOR.IE_CURSOR_TALK],
		[TargetMode.Attack, IE_CURSOR.IE_CURSOR_ATTACK],
		[TargetMode.Cast, IE_CURSOR.IE_CURSOR_CAST],
		[TargetMode.Defend, IE_CURSOR.IE_CURSOR_DEFEND],
		[TargetMode.Pick, IE_CURSOR.IE_CURSOR_PICK],
	];
	for (const [mode, index] of map) {
		assert.equal(GameControl.prototype.getTargetActionCursor.call(ctx, mode).index, index);
	}
	assert.equal(GameControl.prototype.getTargetActionCursor.call(ctx, TargetMode.None), null);
	assert.deepEqual(
		seen,
		map.map(([, i]) => i),
	);
});
