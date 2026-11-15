// Round 672 (Batch 295): Game SelectActor.
// Faithful pin for SelectActor (Game.cpp:575–640): single/all (de)selection,
// SELECT_REPLACE / SELECT_QUIET, invalid targets, selection sound and event.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game, SELECT_QUIET, SELECT_REPLACE } from "../src/index.js";

const map = {
	selectActorsCalls: 0,
	selectActors() {
		this.selectActorsCalls++;
	},
};
const mkActor = (o = {}) => ({
	Selected: 0,
	InParty: 1,
	over: false,
	soundCalls: 0,
	validTarget: () => true,
	isSelected() {
		return this.Selected === 1;
	},
	select(v) {
		this.Selected = v;
	},
	setOver(v) {
		this.over = v;
	},
	playSelectionSound() {
		this.soundCalls++;
	},
	getCurrentArea: () => map,
	getStat: () => 0,
	getRaceName: () => "HUMAN",
	...o,
});

function setup() {
	const g = new Game({ setEventFlag: (f) => g.events.push(f), getDictionary: () => 0 });
	g.area = map;
	g.pcs = [];
	g.events = [];
	return g;
}

test("SelectActor: select adds to selection, fires event + sound (Game.cpp:594–620)", () => {
	const g = setup();
	const a = mkActor();
	assert.equal(g.selectActor(a, true), true);
	assert.equal(a.Selected, 1);
	assert.deepEqual(g.selected, [a]);
	assert.equal(a.soundCalls, 1, "first selection plays sound");
	assert.ok(g.events.includes(128), "EF_SELECTION fired");
});

test("SelectActor: already selected (non-replace) is a no-op (Game.cpp:605–607)", () => {
	const g = setup();
	const a = mkActor();
	g.selectActor(a, true);
	assert.equal(g.selectActor(a, true), true);
	assert.equal(g.selected.length, 1, "no duplicate");
});

test("SelectActor: invalid target returns false (Game.cpp:595–596)", () => {
	const g = setup();
	const a = mkActor({ validTarget: () => false });
	assert.equal(g.selectActor(a, true), false);
	assert.equal(g.selected.length, 0);
	assert.equal(a.Selected, 0);
});

test("SelectActor: SELECT_REPLACE deselects the rest (Game.cpp:598–604)", () => {
	const g = setup();
	const a = mkActor();
	const b = mkActor({ InParty: 2 });
	g.selectActor(a, true);
	g.selectActor(b, true, SELECT_REPLACE);
	assert.deepEqual(g.selected, [b]);
	assert.equal(a.Selected, 0, "a deselected");
	assert.equal(b.Selected, 1);
});

test("SelectActor: SELECT_REPLACE on the already-only selection is a no-op (Game.cpp:599–602)", () => {
	const g = setup();
	const a = mkActor();
	g.selectActor(a, true);
	assert.equal(g.selectActor(a, true, SELECT_REPLACE), true);
	assert.deepEqual(g.selected, [a]);
});

test("SelectActor: deselect removes from selection (Game.cpp:622–633)", () => {
	const g = setup();
	const a = mkActor();
	g.selectActor(a, true);
	assert.equal(g.selectActor(a, false), true);
	assert.equal(a.Selected, 0);
	assert.deepEqual(g.selected, []);
	// deselecting a non-selected actor is a no-op
	assert.equal(g.selectActor(a, false), true);
});

test("SelectActor: null actor deselects all (Game.cpp:577–592)", () => {
	const g = setup();
	const a = mkActor();
	const b = mkActor({ InParty: 2 });
	g.selectActor(a, true);
	g.selectActor(b, true);
	assert.equal(g.selectActor(null, false), true);
	assert.deepEqual(g.selected, []);
	assert.equal(a.Selected, 0);
	assert.equal(b.Selected, 0);
	assert.equal(a.over, false);
});

test("SelectActor: null actor + select asks the area to select (Game.cpp:583–585)", () => {
	const g = setup();
	map.selectActorsCalls = 0;
	assert.equal(g.selectActor(null, true), true);
	assert.equal(map.selectActorsCalls, 1);
});

test("SelectActor: SELECT_QUIET suppresses the event and sound (Game.cpp:617,635)", () => {
	const g = setup();
	const a = mkActor();
	g.selectActor(a, true, SELECT_QUIET);
	assert.equal(a.soundCalls, 0, "no sound when quiet");
	assert.equal(g.events.length, 0, "no event when quiet");
	assert.equal(a.Selected, 1, "still selected");
});
