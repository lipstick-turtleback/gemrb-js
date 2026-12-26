// r1537 — verify ClearActions/ClearAllActions (ActionLinks.js) against upstream
// Actions.cpp:3618–3659. ClearActions: objects[1] absent → tar=Sender; present →
// GetScriptableFromObject, null → WARNING "Couldn't find target for ClearActions!" +
// objects[1]->dump() and return (:3645–3649); then tar->Stop(3) and, for actors,
// SetModal(Modal::None) (:3654–3658). ClearAllActions: every actor on the map except
// the sender and non-valid targets gets Stop(3)+SetModal(None) (:3622–3628), and if
// the sender is not ST_GLOBAL and the area is a master area, core->GetGame()->Stop()
// (:3634–3637, the baldur.bcs clear).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GA } from "@gemrb-js/formats/includes/ie_stats.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { Modal } from "../src/core/Scriptable/Actor.js";
import { Point, ScriptableType } from "../src/index.js";

const { ST_ACTOR, ST_GLOBAL } = ScriptableType;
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

function mkScriptable(type = ST_ACTOR, over = {}) {
	const calls = { stops: [], modals: [] };
	return {
		Type: type,
		stop(n) {
			calls.stops.push(n);
		},
		setModal(m) {
			calls.modals.push(m);
		},
		validTarget: () => true,
		_calls: calls,
		...over,
	};
}

function rt({ tar = null, game = null } = {}) {
	return {
		matching: { getScriptableFromObject: () => tar, game },
		log() {},
	};
}

test("r1537: ClearActions — self by default, target via objects[1], null-target warning (:3641–3659)", () => {
	// no objects[1] → tar = sender
	const sender = mkScriptable();
	h.clearactions(sender, act(), rt());
	assert.deepEqual(
		sender._calls.stops,
		[3],
		"Stop(3) — clear queue, keep non-interruptible current (:3654)",
	);
	assert.deepEqual(sender._calls.modals, [Modal.None], "actor → SetModal(Modal::None) (:3657)");

	// objects[1] present + target found → target stopped, sender untouched
	const sender2 = mkScriptable();
	const tar = mkScriptable();
	h.clearactions(sender2, act({ objects: [null, { objectName: "T" }] }), rt({ tar }));
	assert.equal(sender2._calls.stops.length, 0);
	assert.deepEqual(tar._calls.stops, [3]);
	assert.deepEqual(tar._calls.modals, [Modal.None]);

	// objects[1] present + target null → warning + dump, NO stop (:3645–3649)
	const sender3 = mkScriptable();
	h.clearactions(sender3, act({ objects: [null, { objectName: "GONE" }] }), rt({ tar: null }));
	assert.equal(sender3._calls.stops.length, 0, "null target → return before Stop");

	// non-actor target → Stop but no SetModal
	const sender4 = mkScriptable();
	const door = mkScriptable(99); // ST_DOOR
	h.clearactions(sender4, act({ objects: [null, {}] }), rt({ tar: door }));
	assert.deepEqual(door._calls.stops, [3]);
	assert.equal(
		door._calls.modals.length,
		0,
		"non-actor tar → no SetModal (:3656 Type==ST_ACTOR gate)",
	);
});

test("r1537: ClearAllActions — map-wide stop except sender/invalid, master-area game->Stop (:3618–3639)", () => {
	const sender = mkScriptable(ST_ACTOR, { getCurrentArea: undefined });
	const other1 = mkScriptable();
	const dead = mkScriptable(ST_ACTOR, { validTarget: () => false });
	const other2 = mkScriptable();
	const map = {
		masterArea: true,
		getActorCount: () => 4,
		getActor: (i) => [sender, other1, dead, other2][i],
	};
	sender.getCurrentArea = () => map;
	let gameStopped = 0;
	const game = { stop: () => gameStopped++ };
	h.clearallactions(sender, act(), rt({ game }));
	assert.deepEqual(other1._calls.stops, [3]);
	assert.deepEqual(other1._calls.modals, [Modal.None]);
	assert.deepEqual(other2._calls.stops, [3]);
	assert.equal(sender._calls.stops.length, 0, "sender itself skipped (:3625)");
	assert.equal(dead._calls.stops.length, 0, "ValidTarget(GA_NO_DEAD) false skipped (:3625)");
	assert.equal(gameStopped, 1, "master area + non-global sender → game->Stop() (:3634–3636)");

	// ST_GLOBAL sender → no game->Stop even in a master area
	const gsender = mkScriptable(ST_GLOBAL);
	gsender.getCurrentArea = () => map;
	gameStopped = 0;
	h.clearallactions(gsender, act(), rt({ game }));
	assert.equal(gameStopped, 0, "ST_GLOBAL sender → game script untouched (:3634)");

	// non-master area → no game->Stop
	const sender2 = mkScriptable();
	sender2.getCurrentArea = () => ({ ...map, masterArea: false });
	gameStopped = 0;
	h.clearallactions(sender2, act(), rt({ game }));
	assert.equal(gameStopped, 0);

	// no area → early return, no crash
	const sender3 = mkScriptable();
	sender3.getCurrentArea = () => null;
	h.clearallactions(sender3, act(), rt({ game }));
});
