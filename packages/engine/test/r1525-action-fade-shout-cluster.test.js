// r1525 — verify the reviewed cutscene/UI action cluster in ActionLinks.js against
// upstream: FadeToColor/FadeFromColor/FadeToAndFromColor (Actions.cpp:562–577),
// ScreenShake (:2004–2015, IWD2 point branch + no release), JumpToPoint/
// JumpToPointInstant (:581–606, familiar move for the protagonist), Shout/
// GlobalShout/Help (:5140–5172 — note Help has NO STATE_DEAD guard upstream),
// UnhideGUI (:2014–2018, CS_HIDEGUI NAND).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { Actor, Point, ScriptableType } from "../src/index.js";

const { ST_ACTOR } = ScriptableType;
const h = Object.fromEntries(actionLinksBatch.map(([n, fn]) => [n, fn]));

function mkActor() {
	const a = new Actor({});
	a.activate();
	a.released = 0;
	const orig = a.releaseCurrentAction.bind(a);
	a.releaseCurrentAction = () => {
		a.released++;
		return orig();
	};
	return a;
}

const act = (o = {}) => ({
	actionID: 0,
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	pointParameter: new Point(0, 0),
	...o,
});

function rt({ target = null, game = {}, timer } = {}) {
	return {
		matching: { getScriptableFromObject: () => target, game },
		timer,
	};
}

test("r1525: fade actions drive the timer and release; ScreenShake never releases", () => {
	const calls = [];
	const timer = {
		setFadeToColor: (d) => calls.push(["to", d]),
		setFadeFromColor: (d) => calls.push(["from", d]),
		setScreenShake: (p, d) => calls.push(["shake", p, d]),
	};
	const sender = mkActor();
	h.fadetocolor(sender, act({ pointParameter: new Point(7, 0) }), rt({ timer }));
	assert.deepEqual(calls, [["to", 7]]);
	assert.equal(sender.released, 1, "FadeToColor releases (Actions.cpp:565)");

	h.fadefromcolor(sender, act({ pointParameter: new Point(9, 0) }), rt({ timer }));
	assert.deepEqual(calls[1], ["from", 9]);
	assert.equal(sender.released, 2);

	h.fadetoandfromcolor(sender, act({ pointParameter: new Point(5, 0) }), rt({ timer }));
	assert.deepEqual(
		calls.slice(2),
		[
			["to", 5],
			["from", 5],
		],
		"both fades set (:573–576)",
	);
	assert.equal(sender.released, 3);

	// ScreenShake: point branch (int1 == 0) and IWD2 branch (int1 != 0); no release (:2004–2015)
	h.screenshake(
		sender,
		act({ pointParameter: new Point(1027, -252), int0Parameter: 30 }),
		rt({ timer }),
	);
	assert.equal(calls[4][0], "shake");
	assert.equal(calls[4][1].x, 3);
	assert.equal(calls[4][1].y, 4);
	assert.equal(calls[4][2], 30, "point branch: low bytes of each axis + int0 (:2011–2013)");
	h.screenshake(
		sender,
		act({ int0Parameter: 12, int1Parameter: 262, int2Parameter: -8 }),
		rt({ timer }),
	);
	assert.equal(calls[5][1].x, 262);
	assert.equal(calls[5][1].y, -8);
	assert.equal(calls[5][2], 12, "IWD2 profile packs int1/int2 into the Point (:2006–2008)");
	assert.equal(sender.released, 3, "ScreenShake does not release the action");
});

test("r1525: JumpToPoint moves the actor and pulls familiars when it is the protagonist (:581–596)", () => {
	const sender = mkActor();
	sender.AreaName = "AR0602";
	const familiars = [];
	const game = {
		getPC: (i, flag) => (i === 0 ? sender : null),
		moveFamiliars: (area, pos, gid) => familiars.push([area, pos, gid]),
	};
	h.jumptopoint(sender, act({ pointParameter: new Point(111, 222) }), rt({ game }));
	assert.equal(sender.Pos.x, 111);
	assert.equal(sender.Pos.y, 222);
	assert.deepEqual(familiars, [["AR0602", sender.Pos, -1]], "MoveFamiliars for the protagonist");

	// a non-protagonist actor jumps without the familiar move
	const other = mkActor();
	const game2 = { getPC: () => sender, moveFamiliars: () => familiars.push("x") };
	h.jumptopoint(other, act({ pointParameter: new Point(5, 6) }), rt({ game: game2 }));
	assert.equal(other.Pos.x, 5);
	assert.equal(familiars.length, 1, "no familiar move for non-protagonist");

	// non-actor sender: no-op
	h.jumptopoint({ Type: 99 }, act({ pointParameter: new Point(1, 1) }), rt({ game }));
});

test("r1525: JumpToPointInstant moves the resolved target, not the sender (:598–606)", () => {
	const target = mkActor();
	const sender = mkActor();
	h.jumptopointinstant(sender, act({ pointParameter: new Point(77, 88) }), rt({ target }));
	assert.equal(target.Pos.x, 77);
	assert.equal(sender.Pos.x, 0, "sender untouched");
	h.jumptopointinstant(sender, act({ pointParameter: new Point(1, 1) }), rt({ target: null }));
	assert.equal(sender.Pos.x, 0, "null target: no-op");
});

test("r1525: Shout/GlobalShout skip the dead, Help does not (upstream quirk) (:5140–5172)", () => {
	const shouts = [];
	const area = { shout: (actor, id, global) => shouts.push([actor, id, global]) };
	const alive = mkActor();
	alive.getCurrentArea = () => area;
	const dead = mkActor();
	dead.BaseStats[IE.IE_STATE_ID] = IE.STATE_DEAD;
	dead.Modified[IE.IE_STATE_ID] = IE.STATE_DEAD;
	dead.getCurrentArea = () => area;

	h.shout(alive, act({ int0Parameter: 42 }), rt({}));
	assert.deepEqual(shouts, [[alive, 42, false]], "Shout passes int0, global=false");
	h.globalshout(alive, act({ int0Parameter: 43 }), rt({}));
	assert.deepEqual(shouts[1], [alive, 43, true], "GlobalShout: global=true");
	h.shout(dead, act({ int0Parameter: 1 }), rt({}));
	h.globalshout(dead, act({ int0Parameter: 1 }), rt({}));
	assert.equal(shouts.length, 2, "dead actors are skipped (paladin-ogre guard, :5144–5147)");
	h.help(dead, act(), rt({}));
	assert.deepEqual(shouts[2], [dead, 0, false], "Help has NO dead guard upstream (:5164–5172)");
});

test("r1525: UnhideGUI clears CS_HIDEGUI with NAND (:2014–2018)", () => {
	const statuses = [];
	const game = { setControlStatus: (bit, op) => statuses.push([bit, op]) };
	const sender = mkActor();
	h.unhidegui(sender, act(), rt({ game }));
	assert.deepEqual(statuses, [[16, BitOp.NAND]], "CS_HIDEGUI (16), BitOp::NAND");
	h.hidegui(sender, act(), rt({ game }));
	assert.deepEqual(statuses[1], [16, BitOp.OR], "HideGUI sets with BitOp::OR");
});
