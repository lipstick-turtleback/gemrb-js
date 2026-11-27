// Interface::GetFirstSelectedPC (Interface.cpp:3573–3594) and
// GetFirstSelectedActor (:3596–3603): lowest InParty slot among selected PCs,
// forced fallback to FindPC(1), selected[0] for the actor getter.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { getFirstSelectedActor, getFirstSelectedPC } from "../src/core/Interface.js";

const pc = (inParty, selected) => ({ InParty: inParty, isSelected: () => selected });

function fakeGame(pcs, fallback = null) {
	return {
		getPartySize: () => pcs.length,
		getPC: (i) => pcs[i],
		findPC: (slot) => (slot === 1 ? fallback : null),
		selected: [],
	};
}

test("no party returns null (:3576–3578)", () => {
	assert.equal(getFirstSelectedPC(fakeGame([])), null);
});

test("lowest InParty slot wins among selected PCs (:3583–3588)", () => {
	const first = pc(1, true);
	const second = pc(2, true);
	assert.equal(getFirstSelectedPC(fakeGame([second, first])), first);
});

test("forced falls back to FindPC(1) (:3589–3591)", () => {
	const fallback = pc(1, false);
	assert.equal(getFirstSelectedPC(fakeGame([fallback], fallback), true), fallback);
	assert.equal(getFirstSelectedPC(fakeGame([fallback], fallback), false), null);
});

test("GetFirstSelectedActor reads selected[0] (:3596–3603)", () => {
	const a = { Name: "a" };
	const game = { selected: [a, { Name: "b" }] };
	assert.equal(getFirstSelectedActor(game), a);
	assert.equal(getFirstSelectedActor({ selected: [] }), null);
});
