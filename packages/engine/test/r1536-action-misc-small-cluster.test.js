// r1536 — verify the small misc cluster in ActionLinks.js against upstream:
// DestroySelf (Actions.cpp:1991–2002, PST_STATE_FLAGS + cutscene-runner →
// SetCutSceneMode(false)), StartMovie (:3670–3674, PlayMovie(resref) + release),
// TextScreen (:3698–3709, SetPause(On, PF_QUIET), game.TextScreen=resref only when
// non-empty, SetEventFlag(EF_TEXTSCREEN=8192)), CutSceneID (:857–861, debug log with
// the script name — "shouldn't get called").
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { EventFlags, PauseFlags, PauseState } from "../src/core/Interface.js";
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

test("r1536: DestroySelf — actor destroy + PST cutscene-runner unwind (:1991–2002)", () => {
	let destroyed = 0;
	const actor = { Type: ST_ACTOR, destroySelf: () => destroyed++ };
	// non-PST: no cutscene unwind even if runner
	let r = {
		hasFeature: (f) => (f === GFFlags.PST_STATE_FLAGS ? false : false),
		getCutSceneRunner: () => actor,
		setCutSceneMode: (v) => (r.csm = v),
		log() {},
	};
	h.destroyself(actor, act(), r);
	assert.equal(destroyed, 1);
	assert.equal(r.csm, undefined, "no PST_STATE_FLAGS → no SetCutSceneMode");

	// PST + actor is the runner → SetCutSceneMode(false)
	r = {
		hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS,
		getCutSceneRunner: () => actor,
		setCutSceneMode: (v) => (r.csm = v),
		log() {},
	};
	h.destroyself(actor, act(), r);
	assert.equal(
		r.csm,
		false,
		"PST_STATE_FLAGS && runner===actor → SetCutSceneMode(false) (:2000–2001)",
	);

	// PST but different runner → no unwind
	const other = { Type: ST_ACTOR, destroySelf: () => destroyed++ };
	r = {
		hasFeature: () => true,
		getCutSceneRunner: () => actor,
		setCutSceneMode: (v) => (r.csm = v),
		log() {},
	};
	h.destroyself(other, act(), r);
	assert.equal(r.csm, undefined, "runner is a different actor → no unwind");

	// non-actor → no-op
	h.destroyself({ Type: 99 }, act(), r);
});

test("r1536: StartMovie — PlayMovie(resref) then release (:3670–3674)", () => {
	const played = [];
	let released = 0;
	const sender = { Type: ST_ACTOR, releaseCurrentAction: () => released++ };
	h.startmovie(sender, act({ resref0Parameter: "TSW1" }), {
		playMovie: (m) => played.push(m),
		log() {},
	});
	assert.deepEqual(played, ["TSW1"], "core->PlayMovie(resref0Parameter) (:3672)");
	assert.equal(released, 1, "ReleaseCurrentAction (:3673)");
});

test("r1536: TextScreen — pause quiet, TextScreen resref only when non-empty, EF_TEXTSCREEN (:3698–3709)", () => {
	const pauses = [];
	const events = [];
	const game = {};
	const rt = {
		matching: { game },
		setPause: (...a) => pauses.push(a),
		setEventFlag: (f) => events.push(f),
		log() {},
	};
	h.textscreen({}, act({ resref0Parameter: "PORTRAIT" }), rt);
	assert.deepEqual(
		pauses,
		[[PauseState.On, PauseFlags.QUIET]],
		"SetPause(PauseState::On, PF_QUIET) (:3700)",
	);
	assert.equal(game.textScreen, "PORTRAIT", "game->TextScreen = resref (:3703)");
	assert.deepEqual(events, [EventFlags.TEXTSCREEN], "SetEventFlag(EF_TEXTSCREEN) (:3708)");

	// empty resref → TextScreen untouched (the IncrementChapter cancel-out guard)
	const game2 = { textScreen: "KEEP" };
	const rt2 = { matching: { game: game2 }, setPause: () => {}, setEventFlag: () => {}, log() {} };
	h.textscreen({}, act({ resref0Parameter: "" }), rt2);
	assert.equal(game2.textScreen, "KEEP", "empty resref must not overwrite (:3702 IsEmpty guard)");
});

test("r1536: CutSceneID — debug log naming the script (:857–861)", () => {
	const logs = [];
	const sender = { Type: ST_ACTOR, getScriptName: () => "CUT01" };
	h.cutsceneid(sender, act(), { log: (lvl, msg) => logs.push([lvl, msg]) });
	assert.deepEqual(
		logs,
		[["debug", "CutSceneID was called by CUT01!"]],
		'Log(DEBUG, "CutSceneID was called by {}!") (:860)',
	);
});
