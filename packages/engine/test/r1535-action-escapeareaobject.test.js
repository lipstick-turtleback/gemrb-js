// r1535 — verify EscapeAreaObject (ActionLinks.js) against upstream
// Actions.cpp:6302–6326: non-actor / no-area / null-target all ReleaseCurrentAction;
// with resref0 → EscapeAreaCore(Sender, tar.Pos, resref, Point(int0,int1),
// EscapeArea::None=0, int2); without → EscapeAreaCore(Sender, tar.Pos, "", tar.Pos,
// EscapeArea::Destroy=1, int0). EscapeAreaCore (GSUtils.cpp:1007–1042, already pinned
// by escape-area.test.js) then logs the generated action, applies setWait(wait),
// releases and re-queues it in front — observed here through those seams.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { Point, ScriptableType } from "../src/index.js";

const { ST_ACTOR } = ScriptableType;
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

const AREA = { getScriptRef: () => "AR0001" };

function mkSender(over = {}) {
	const calls = { released: 0, waits: [], inFront: [], generated: [] };
	return {
		Type: ST_ACTOR,
		Pos: new Point(0, 0),
		CurrentActionTicks: 1000, // past the approach gate (GSUtils.cpp:1008)
		getCurrentArea: () => AREA,
		releaseCurrentAction() {
			calls.released++;
		},
		setWait(w) {
			calls.waits.push(w);
		},
		addActionInFront(a) {
			calls.inFront.push(a);
		},
		inMove: () => false,
		_calls: calls,
		...over,
	};
}

function rt({ tar }) {
	const logs = [];
	return {
		logs,
		matching: { getScriptableFromObject: () => tar, game: { services: {} } },
		generateAction: (s) => ({ generated: s }),
		log: (level, msg) => logs.push([level, msg]),
	};
}

const tar = { Type: ST_ACTOR, Pos: new Point(100, 50) };

test("r1535: EscapeAreaObject guards — non-actor / no area / null target release (:6303–6315)", () => {
	let s = mkSender();
	h.escapeareaobject(
		{
			Type: 99,
			releaseCurrentAction() {
				this.r = (this.r || 0) + 1;
			},
		},
		act({}),
		rt({ tar }),
	);
	s = mkSender({ getCurrentArea: () => null });
	h.escapeareaobject(s, act({}), rt({ tar }));
	assert.equal(s._calls.released, 1, "no current area → release (:6308–6311)");
	s = mkSender();
	h.escapeareaobject(s, act({}), rt({ tar: null }));
	assert.equal(s._calls.released, 1, "null target → release (:6314–6317)");
});

test("r1535: resref branch → EscapeAreaCore(p=tar.Pos, area=resref, enter=(int0,int1), None, wait=int2) (:6319–6322)", () => {
	const s = mkSender();
	const r = rt({ tar });
	h.escapeareaobject(
		s,
		act({ resref0Parameter: "AR1200", int0Parameter: 10, int1Parameter: 20, int2Parameter: 7 }),
		r,
	);
	assert.deepEqual(
		r.logs.filter(([lvl]) => lvl === "message"),
		[["message", 'Executing MoveBetweenAreas("AR1200",[10.20],0) in EscapeAreaCore']],
		"None flag → MoveBetweenAreas action with enter point (int0.int1) (GSUtils.cpp:1033)",
	);
	assert.deepEqual(s._calls.waits, [7], "wait=int2 → setWait (:1036–1038)");
	assert.deepEqual(
		r.logs.filter(([lvl]) => lvl === "warning"),
		[["warning", "But wait a bit... (7)"]],
	);
	assert.equal(s._calls.released, 1, "release (:1040)");
	assert.deepEqual(
		s._calls.inFront,
		[{ generated: 'MoveBetweenAreas("AR1200",[10.20],0)' }],
		"action re-queued in front (:1041)",
	);
});

test('r1535: no-resref branch → EscapeAreaCore(p, "", p, Destroy=1, wait=int0) → DestroySelf (:6323–6324)', () => {
	const s = mkSender();
	const r = rt({ tar });
	h.escapeareaobject(s, act({ int0Parameter: 9 }), r);
	assert.deepEqual(
		r.logs.filter(([lvl]) => lvl === "message"),
		[["message", "Executing DestroySelf() in EscapeAreaCore"]],
		"Destroy flag → DestroySelf() action (GSUtils.cpp:1030–1031)",
	);
	assert.deepEqual(s._calls.waits, [9], "wait=int0 in the no-resref branch (:6324)");
	assert.equal(s._calls.released, 1);
	assert.deepEqual(s._calls.inFront, [{ generated: "DestroySelf()" }]);
});
