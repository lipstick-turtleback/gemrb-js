// SPDX-License-Identifier: GPL-2.0-or-later
// PSTEE-16 (docs/engine/archive/audits/audit-pstee-only-actions-2026-12-14.md): PST:EE-only actions
// and the trigger GemRB has no handler for, built from IESDP + the nearest GemRB mechanism
// (port deviation, owner directive 2026-12-14, AGENTS.md rule 25).
import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch as actionLinks } from "../src/core/GameScript/ActionLinks.js";
import { actionAliases } from "../src/core/GameScript/ScriptTables.js";
import { statTriggerLinks as triggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { Actor, IE, ScriptableType } from "../src/index.js";

const { ST_ACTOR, ST_TRAVEL, ST_PROXIMITY, ST_TRIGGER } = ScriptableType;
const action = (name) => actionLinks.find(([n]) => n === name)?.[1];
const trigger = (name) => triggerLinks.find(([n]) => n === name)?.[1];

test("SetPortalCursor sets or clears portal.ids bits on Trapped (Actions.cpp:6642–6685, Scriptable.h:44–45)", () => {
	const region = { Type: ST_TRAVEL, Trapped: 0 };
	const run = (value, set) =>
		action("setportalcursor")(region, { objects: [], int0Parameter: value, int1Parameter: set });
	run(3, 1);
	assert.equal(region.Trapped, 3, "PORTAL_VISIBLE_AND_ENABLED sets cursor and travel");
	run(1, 0);
	assert.equal(region.Trapped, 2, "clearing PORTAL_CURSOR_VISIBLE keeps PORTAL_ENABLED");
	run(2, 0);
	assert.equal(region.Trapped, 0);
	const proximity = { Type: ST_PROXIMITY, Trapped: 0 };
	action("setportalcursor")(proximity, { objects: [], int0Parameter: 2, int1Parameter: 1 });
	assert.equal(proximity.Trapped, 2, "proximity regions too, as classic's");
	const info = { Type: ST_TRIGGER, Trapped: 0 };
	action("setportalcursor")(info, { objects: [], int0Parameter: 3, int1Parameter: 1 });
	assert.equal(info.Trapped, 0, "an info point is refused, as classic's type check");
	// A named region is looked up in the sender's area.
	const named = { Type: ST_TRAVEL, Trapped: 0 };
	const sender = {
		getCurrentArea: () => ({
			getTileMap: () => ({ getInfoPoint: (n) => (n === "Portal1" ? named : null) }),
		}),
	};
	action("setportalcursor")(sender, {
		objects: [null, { objectNameVar: "Portal1" }],
		int0Parameter: 1,
		int1Parameter: 1,
	});
	assert.equal(named.Trapped, 1);
});

test("RandomFace turns to a random orientation once and releases (Face's -1 branch, Actions.cpp:1800–1819)", () => {
	const calls = [];
	const actor = {
		Type: ST_ACTOR,
		setOrientation: (o, slow) => calls.push(["orient", o, slow]),
		setWait: (w) => calls.push(["wait", w]),
		releaseCurrentAction: () => calls.push(["release"]),
	};
	action("randomface")(actor, {});
	assert.equal(calls[0][0], "orient");
	assert.ok(calls[0][1] >= 0 && calls[0][1] < 16, "a valid orientation");
	assert.deepEqual(calls.slice(1), [["wait", 1], ["release"]]);
});

test("RandomRunContinuous queues a running step and itself, like RandomWalkContinuous (Actions.cpp:5750–5779)", () => {
	const front = [];
	const actor = {
		Type: ST_ACTOR,
		maxWalkDistance: 3,
		getCurrentArea: () => ({ randomWalkStep: () => ({ point: { x: 5, y: 6 } }) }),
		addActionInFront: (a) => front.unshift(a),
		releaseCurrentAction() {
			this.released = true;
		},
	};
	const runtime = { rand: () => 0, generateAction: (text) => ({ text }) };
	action("randomruncontinuous")(actor, {}, runtime);
	assert.deepEqual(
		front.map((a) => a.text),
		["RunToPoint()", "RandomRunContinuous()"],
	);
	assert.deepEqual(front[0].pointParameter, { x: 5, y: 6 });
	assert.equal(actor.released, true);
});

test("RunToObjectFollow runs after the target and keeps the action; a vanished target ends it", () => {
	const walks = [];
	const target = { Type: ST_ACTOR, Pos: { x: 40, y: 50 }, getGlobalID: () => 77 };
	const scr = {
		Type: ST_ACTOR,
		objects: {},
		FollowOffset: null,
		Destination: { x: 0, y: 0 },
		inMove: () => false,
		walkTo: (p, flags, dist) => walks.push([p, flags, dist]),
		releaseCurrentAction() {
			this.released = true;
		},
	};
	const runtime = { matching: { getStoredActorFromObject: () => target } };
	action("runtoobjectfollow")(scr, {}, runtime);
	assert.equal(scr.objects.LastFollowed, 77);
	assert.equal(walks.length, 1);
	assert.equal(walks[0][1], IF.RUNNING, "running, where FollowCreature passes 0");
	assert.equal(scr.released, undefined, "the action stays current, as FollowCreature's");
	action("runtoobjectfollow")(scr, {}, { matching: { getStoredActorFromObject: () => null } });
	assert.equal(scr.released, true);
});

test("RunToSavedPlace is RunToSavedLocation with no object (Actions.cpp:1387–1415)", () => {
	assert.equal(actionAliases.get("runtosavedplace"), "runtosavedlocation");
});

test("DestroyItemObject destroys one, or all with All=TRUE, from the target's inventory", () => {
	const calls = [];
	const target = { Type: ST_ACTOR, inventory: { destroyItem: (...a) => calls.push(a) } };
	const runtime = { matching: { getScriptableFromObject: () => target } };
	action("destroyitemobject")({}, { resref0Parameter: "KEYPR", int0Parameter: 0 }, runtime);
	action("destroyitemobject")({}, { resref0Parameter: "KEYPR", int0Parameter: 1 }, runtime);
	assert.deepEqual(calls, [
		["KEYPR", 0, 1],
		["KEYPR", 0, 0],
	]);
});

test("PartyScriptsActive reads the party-AI toggle (CS_PARTY_AI, Game.h:68)", () => {
	const run = (status) =>
		trigger("partyscriptsactive")({}, {}, { matching: { game: { controlStatus: status } } });
	assert.equal(run(1), 1);
	assert.equal(run(0), 0);
	assert.equal(run(2), 0, "only bit 1");
});

test("SetRenderable hides drawing and the circle only; the creature stays targetable", () => {
	const actor = new Actor({});
	actor.activate();
	assert.equal(actor.renderable, true);
	const runtime = { matching: { getScriptableFromObject: () => actor } };
	action("setrenderable")({}, { int0Parameter: 0 }, runtime);
	assert.equal(actor.renderable, false);
	assert.equal(actor.shouldDrawCircle(), false);
	actor.drawingRegion = () => {
		throw new Error("draw went past the renderable check");
	};
	actor.draw({}, null, null, 0);
	// Targeting flags are untouched (GSUtils.cpp:1545, GSUtils.cpp:2310 checks IF_VISIBLE and AVATARREMOVAL).
	assert.equal(actor.Modified[IE.IE_AVATARREMOVAL], 0);
	assert.notEqual(actor.InternalFlags & 0x40000, 0, "IF_VISIBLE kept");
	action("setrenderable")({}, { int0Parameter: 1 }, runtime);
	assert.equal(actor.renderable, true);
});

test("ShowFirstTimeHelp is bound and does nothing but log", () => {
	assert.equal(typeof action("showfirsttimehelp"), "function");
	assert.doesNotThrow(() => action("showfirsttimehelp")({}, {}));
});
