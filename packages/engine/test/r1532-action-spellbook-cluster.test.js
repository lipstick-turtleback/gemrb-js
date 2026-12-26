// r1532 — verify the spellbook action cluster in ActionLinks.js against upstream:
// RemoveSpell (Actions.cpp:5455–5481, type law 2/1/0), Polymorph (:6143–6150),
// ApplySpell (:6485–6505, actor vs point branch — the point branch uses Pos because
// GetPositionFromScriptable(tar, d, false) is Pos when dest=false, GSUtils.cpp:2080–2084).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { Point, ScriptableType } from "../src/index.js";

const { ST_ACTOR, ST_DOOR } = ScriptableType;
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

function rt({ object = null, gameData } = {}) {
	return {
		matching: { getScriptableFromObject: () => object, game: { services: { gameData } } },
		gameData,
		applySpell: (...a) => rt._applied.push(a),
		applySpellPoint: (...a) => rt._appliedPoint.push(a),
		log() {},
	};
}
rt._applied = [];
rt._appliedPoint = [];

const gameDataStub = { getSpell: (ref) => (ref === "SPWI101" ? { resRef: ref } : null) };

function mkActor() {
	const calls = { removeSpell: [], unmemorizeSpell: [], bases: {} };
	return {
		Type: ST_ACTOR,
		spellbook: {
			removeSpell: (r) => calls.removeSpell.push(r),
			unmemorizeSpell: (r, d, f) => calls.unmemorizeSpell.push([r, d, f]),
		},
		setBase(id, v) {
			calls.bases[id] = v;
		},
		_calls: calls,
	};
}

test("r1532: RemoveSpell type law — 2 removes from book+memorization, 1 memorization only, 0 depletes (:5455–5481)", () => {
	const actor = mkActor();
	// resref present → type from int0
	h.removespell(
		actor,
		act({ resref0Parameter: "SPWI101", int0Parameter: 2 }),
		rt({ gameData: gameDataStub }),
	);
	assert.deepEqual(
		actor._calls.removeSpell,
		["SPWI101"],
		"type 2: RemoveSpell (book + memorization)",
	);
	assert.equal(actor._calls.unmemorizeSpell.length, 0);

	h.removespell(
		actor,
		act({ resref0Parameter: "SPWI101", int0Parameter: 1 }),
		rt({ gameData: gameDataStub }),
	);
	assert.deepEqual(
		actor._calls.unmemorizeSpell,
		[["SPWI101", false, 2]],
		"type 1: UnmemorizeSpell(res, deplete=false, flags=2)",
	);

	h.removespell(
		actor,
		act({ resref0Parameter: "SPWI101", int0Parameter: 0 }),
		rt({ gameData: gameDataStub }),
	);
	assert.deepEqual(
		actor._calls.unmemorizeSpell[1],
		["SPWI101", true, 2],
		"type 0: deplete only (deplete=true)",
	);

	// no resref → int0 is the spell NUMBER (type*1000+id; types SPIT/SPPR/SPWI/SPIN/SPCL,
	// Spell.js:94), type in int1: 2101 → SPWI101, type 2 → book+memorization remove
	h.removespell(
		actor,
		act({ int0Parameter: 2101, int1Parameter: 2 }),
		rt({ gameData: gameDataStub }),
	);
	assert.deepEqual(
		actor._calls.removeSpell[1],
		"SPWI101",
		"int0 2101 → ResolveSpellName (GSUtils.cpp:151–166) builds SPWI101; type from int1 (:5470)",
	);

	// unknown spell → no-op; non-actor → no-op
	h.removespell(actor, act({ resref0Parameter: "XXXX999" }), rt({ gameData: gameDataStub }));
	assert.equal(actor._calls.removeSpell.length, 2);
	h.removespell(
		{ Type: 99 },
		act({ resref0Parameter: "SPWI101", int0Parameter: 2 }),
		rt({ gameData: gameDataStub }),
	);
});

test("r1532: Polymorph sets IE_ANIMATION_ID from int0 (:6143–6150)", () => {
	const actor = mkActor();
	h.polymorph(actor, act({ int0Parameter: 0xe000 }), rt());
	assert.equal(actor._calls.bases[IE.IE_ANIMATION_ID], 0xe000);
	h.polymorph({ Type: 99 }, act({ int0Parameter: 1 }), rt());
});

test("r1532: ApplySpell — actor branch vs point branch with Pos (dest=false → Pos) (:6485–6505)", () => {
	rt._applied.length = 0;
	rt._appliedPoint.length = 0;
	const target = { Type: ST_ACTOR };
	const sender = { Type: ST_ACTOR };
	h.applyspell(
		sender,
		act({ resref0Parameter: "SPWI101", int1Parameter: 4 }),
		rt({ object: target, gameData: gameDataStub }),
	);
	assert.deepEqual(
		rt._applied,
		[["SPWI101", target, sender, 4]],
		"core->ApplySpell(spell, actor, sender, int1)",
	);
	assert.equal(rt._appliedPoint.length, 0);

	const door = { Type: ST_DOOR, Pos: new Point(33, 44), getCurrentArea: () => "AREA" };
	h.applyspell(
		sender,
		act({ resref0Parameter: "SPWI101", int1Parameter: 2 }),
		rt({ object: door, gameData: gameDataStub }),
	);
	assert.deepEqual(
		rt._appliedPoint,
		[["SPWI101", "AREA", door.Pos, sender, 2]],
		"point branch: ApplySpellPoint(spell, area, tar.Pos, sender, int1) — GetPositionFromScriptable(_, _, false) is Pos",
	);

	// unknown spell / null target: no-op (null target logs)
	h.applyspell(
		sender,
		act({ resref0Parameter: "XXXX999" }),
		rt({ object: target, gameData: gameDataStub }),
	);
	assert.equal(rt._applied.length, 1);
	h.applyspell(
		sender,
		act({ resref0Parameter: "SPWI101" }),
		rt({ object: null, gameData: gameDataStub }),
	);
	assert.equal(rt._applied.length, 1);
});
