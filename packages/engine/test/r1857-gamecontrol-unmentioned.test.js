// r1857 — the six GameControl.js methods no test named (§7.2 item 4):
//   GetMainSelectedActor (GameControl.cpp:83–88), GetTalkInitiator (:2531–2550),
//   CommandSelectedMovement (:2402–2452), FlagsChanged (:2766–2773),
//   GetTargetActionCursor (:1256–1282) and ScaleViewport (:2476–2489).
// Read against the oracle in audit-gamecontrol-unmentioned-2026-12-06.md.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { TargetMode } from "../src/core/GUI/GameControlDefs.js";
import { IE_CURSOR } from "../src/includes/ie_cursors.js";
import { BitOp, GFFlags, IE, Point, Region, ViewFlags } from "../src/index.js";

const actor = (over = {}) => ({ InParty: 1, ...over });

test("getMainSelectedActor prefers the first selected PC, then any selection (GameControl.cpp:83–88)", () => {
	const pc = actor({ tag: "pc" });
	const other = actor({ tag: "other" });
	let gc = new GameControl(new Region(), {
		game: { getFirstSelectedPC: () => pc, selected: [other] },
	});
	assert.equal(gc.getMainSelectedActor(), pc);
	gc = new GameControl(new Region(), {
		game: { getFirstSelectedPC: () => null, selected: [other] },
	});
	assert.equal(gc.getMainSelectedActor(), other);
	gc = new GameControl(new Region(), { game: { selected: [] } });
	assert.equal(gc.getMainSelectedActor(), null);
});

test("getTalkInitiator: PROTAGONIST_TALKS → protagonist, else first PC, else a familiar (GameControl.cpp:2531–2550)", () => {
	const protagonist = actor({ tag: "protagonist" });
	const pc = actor({ tag: "pc" });
	const familiar = actor({
		tag: "familiar",
		getBase: (stat) => (stat === IE.IE_EA ? IE.EA_FAMILIAR : 0),
	});
	const game = {
		getPC: () => protagonist,
		getFirstSelectedPC: () => pc,
		selected: [familiar],
	};
	let gc = new GameControl(new Region(), {
		game,
		hasFeature: (f) => f === GFFlags.PROTAGONIST_TALKS,
	});
	assert.equal(gc.getTalkInitiator(), protagonist);

	gc = new GameControl(new Region(), { game, hasFeature: () => false });
	assert.equal(gc.getTalkInitiator(), pc);

	// No selected PC at all: the familiar in the selection starts the talk.
	gc = new GameControl(new Region(), {
		game: { ...game, getFirstSelectedPC: () => null },
		hasFeature: () => false,
	});
	assert.equal(gc.getTalkInitiator(), familiar);

	// Nothing selected and no familiar.
	gc = new GameControl(new Region(), {
		game: { getFirstSelectedPC: () => null, selected: [] },
		hasFeature: () => false,
	});
	assert.equal(gc.getTalkInitiator(), null);
});

test("commandSelectedMovement sorts party before summons and stops only without append (GameControl.cpp:2402–2452)", () => {
	const calls = [];
	const pc1 = actor({
		getCurrentArea: () => ({ getCursor: () => 0 }),
		stop: () => calls.push(["stop", "pc1"]),
		setInternalFlag: (flag, op) => calls.push(["flag", "pc1", flag, op]),
		isSelected: () => true,
	});
	const pc2 = actor({
		getCurrentArea: () => ({ getCursor: () => 0 }),
		stop: () => calls.push(["stop", "pc2"]),
		setInternalFlag: (flag, op) => calls.push(["flag", "pc2", flag, op]),
		isSelected: () => true,
	});
	const summon = actor({
		InParty: 0,
		getCurrentArea: () => ({ getCursor: () => 0 }),
		stop: () => calls.push(["stop", "summon"]),
		setInternalFlag: (flag, op) => calls.push(["flag", "summon", flag, op]),
		isSelected: () => true,
	});
	const game = {
		getPartySize: () => 2,
		findPC: (idx) => (idx === 1 ? pc1 : pc2),
		selected: [summon],
	};
	const gc = new GameControl(new Region(), { game });
	gc.isFormationRotation = false;
	gc.formationBaseAngle = 1.25;
	gc.getFormationPoints = (p, party, angle) => {
		calls.push(["points", party.length, angle]);
		return [new Point(1, 1), new Point(2, 2), new Point(3, 3)];
	};
	gc.shouldTriggerWorldMap = () => true;
	gc.createMovement = (a, p, append, run) => calls.push(["move", p, append, run]);
	gc.commandSelectedMovement(new Point(5, 6), true, false, false);
	assert.deepEqual(
		calls.filter(([k]) => k === "stop").map(([, who]) => who),
		["pc1", "pc2", "summon"],
		"party first (in roster order), then the summon",
	);
	assert.deepEqual(
		calls.find(([k]) => k === "points"),
		["points", 3, 1.25],
		"formation uses the base angle",
	);
	// Formation points for each of the three, and the world-map flag on all of them.
	assert.deepEqual(
		calls.filter(([k]) => k === "move").map(([, p]) => [p.x, p.y]),
		[
			[1, 1],
			[2, 2],
			[3, 3],
		],
	);
	assert.deepEqual(
		calls.filter(([k]) => k === "flag").map(([, who, flag, op]) => [who, flag, op]),
		[
			["pc1", 0x8000, BitOp.OR],
			["pc2", 0x8000, BitOp.OR],
			["summon", 0x8000, BitOp.OR],
		],
	);

	// append keeps everyone moving; no formation with a single actor.
	calls.length = 0;
	const solo = actor({
		getCurrentArea: () => ({ getCursor: () => 0 }),
		stop: () => calls.push(["stop"]),
		isSelected: () => true,
	});
	const soloGc = new GameControl(new Region(), {
		game: { getPartySize: () => 1, findPC: () => solo, selected: [] },
	});
	soloGc.shouldTriggerWorldMap = () => false;
	soloGc.createMovement = (a, p, append) => calls.push(["move", p, append]);
	soloGc.commandSelectedMovement(new Point(9, 9), true, true, true);
	assert.deepEqual(calls, [["move", new Point(9, 9), true]]);
});

test("commandSelectedMovement nudges NIDSpecial2 through a travel cursor or the world map (GameControl.cpp:2447–2451)", () => {
	const run = (cursor) => {
		const actions = [];
		const pc = actor({
			getCurrentArea: () => ({ getCursor: () => cursor }),
			isSelected: () => true,
			stop: () => {},
			// GameControl.cpp:2450 is the string overload (Scriptable.cpp:371–375)
			addActionString: (text) => actions.push(text),
		});
		const gc = new GameControl(new Region(), {
			game: { getPartySize: () => 1, findPC: () => pc, selected: [] },
		});
		gc.createMovement = () => {};
		gc.shouldTriggerWorldMap = () => false;
		gc.commandSelectedMovement(new Point(1, 1), false, false, false);
		return actions;
	};
	assert.deepEqual(run(IE_CURSOR.IE_CURSOR_TRAVEL), ["NIDSpecial2()"]);
	assert.deepEqual(run(0), []);
});

test("flagsChanged clears the mouse/scroll state only for IgnoreEvents (GameControl.cpp:2766–2773)", () => {
	const gc = new GameControl(new Region(), {});
	let cleared = 0;
	gc.clearMouseState = () => cleared++;
	gc.vpVector = new Point(3, 4);
	gc.scrollKeysDown = 9;
	gc.scrollKeysActive = 9;
	gc.flags = 0;
	gc.flagsChanged(0);
	assert.deepEqual([cleared, gc.vpVector.x, gc.scrollKeysDown, gc.scrollKeysActive], [0, 3, 9, 9]);

	gc.flags = ViewFlags.IgnoreEvents;
	gc.flagsChanged(0);
	assert.deepEqual(
		[cleared, gc.vpVector.x, gc.vpVector.y, gc.scrollKeysDown, gc.scrollKeysActive],
		[1, 0, 0, 0, 0],
	);
});

test("getTargetActionCursor maps every TargetMode onto its IE_CURSOR (GameControl.cpp:1256–1282)", () => {
	const asked = [];
	const gc = new GameControl(new Region(), {
		cursorAt: (idx) => {
			asked.push(idx);
			return { cursor: idx };
		},
	});
	for (const [mode, idx] of [
		[TargetMode.Talk, IE_CURSOR.IE_CURSOR_TALK],
		[TargetMode.Attack, IE_CURSOR.IE_CURSOR_ATTACK],
		[TargetMode.Cast, IE_CURSOR.IE_CURSOR_CAST],
		[TargetMode.Defend, IE_CURSOR.IE_CURSOR_DEFEND],
		[TargetMode.Pick, IE_CURSOR.IE_CURSOR_PICK],
	]) {
		assert.deepEqual(gc.getTargetActionCursor(mode), { cursor: idx });
	}
	assert.deepEqual(asked, [18, 12, 20, 16, 40]);
	assert.equal(gc.getTargetActionCursor(TargetMode.None), null, "None installs no cursor");
	assert.equal(asked.length, 5);
	// A host without cursors answers null, not a broken sprite.
	const bare = new GameControl(new Region(), {});
	assert.equal(bare.getTargetActionCursor(TargetMode.Talk), null);
});

test("scaleViewport unscales the old percentage, keeps 100% untouched and scales otherwise (GameControl.cpp:2476–2489)", () => {
	const calls = [];
	const gc = new GameControl(new Region(), {});
	gc.viewport = {
		scale: (p) => calls.push(["scale", p]),
		unscale: (p) => calls.push(["unscale", p]),
	};
	gc.getScalePercent = () => 75;
	gc.scaleViewport(150);
	assert.deepEqual(calls, [
		["unscale", 150],
		["scale", 75],
	]);

	calls.length = 0;
	gc.getScalePercent = () => 100;
	gc.scaleViewport(150);
	assert.deepEqual(calls, [["unscale", 150]], "a 100% target needs no scale call");

	calls.length = 0;
	gc.getScalePercent = () => 100;
	gc.scaleViewport(100);
	assert.deepEqual(calls, [], "already 100%: nothing to do");
});
