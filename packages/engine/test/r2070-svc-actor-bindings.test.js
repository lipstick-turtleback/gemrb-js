// r2070 pins: FA-23 slice 4 — the actor-vs-global-id trio and the rest-refusal StrRef.
//
// Three separate laws are pinned here, each one a defect the slice found:
//  1. `getPlayerPortrait` is `GemRB.GetPlayerPortrait` (GUIScript.cpp:6029–6075): the
//     GUI scripts pass a *party id*, but the port also lets them pass the Actor object
//     it already holds — the same duck-typed bridge `actorOf` (GUIScript.js:2516) gives
//     every other global-id binding, so `GetPlayerPortrait(pc, 0)` never returns null.
//  2. `RestParty`'s `ErrorMsg` is a **StrRef** (GUIScript.cpp:11622–11635), never the
//     `strings.2da` row name `Game.canPartyRest` reports internally: MenuWindow.py:321–331
//     hands it straight to the message window / PST error window.
//  3. The rest flags a successful rest receives are masked to Area|NoRepeats
//     (GUIScript.cpp:11631), not the full check set.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { RestChecks } from "../src/core/Game.js";
import { HCStrings } from "../src/includes/strrefs.js";
import { getPlayerPortrait, restParty } from "../src/plugins/GUIScript/GUIScript.js";

/** A displaymsg stand-in whose StrRefs are `1000 + strings.2da row`. */
function fakeSvc({ cannotRest, reason, portraits = {}, restResult = false } = {}) {
	const calls = { restParty: [] };
	const game = {
		canPartyRest(_flags, error) {
			if (!cannotRest) return true;
			error.reason = reason;
			return false;
		},
		restParty(flags, dream, hp) {
			calls.restParty.push([flags, dream, hp]);
			return restResult;
		},
		services: {
			displaymsg: {
				getStringReference: (idx) => (idx === undefined ? -1 : 1000 + idx),
			},
		},
	};
	return {
		calls,
		gs: {
			getGame: () => game,
			gameData: { loadTable: () => null },
		},
	};
}

test("REST-1: RestParty reports ErrorMsg as the StrRef of the refusal row", () => {
	const { gs } = fakeSvc({ cannotRest: true, reason: "CantRestMonsters" });
	assert.deepEqual(restParty(gs, 15, 0, 1), {
		Error: true,
		ErrorMsg: 1000 + HCStrings.CantRestMonsters,
		Cutscene: false,
	});
});

test("REST-2: a numeric reason already is a StrRef (the EE no-rest opcode, Game.cpp:1758)", () => {
	const { gs } = fakeSvc({ cannotRest: true, reason: 4242 });
	assert.equal(restParty(gs, 15, 0, 1).ErrorMsg, 4242);
});

test("REST-3: an unresolvable row falls back to MayNotRest (GUIScript.cpp:11611–11617)", () => {
	const { gs } = fakeSvc({ cannotRest: true, reason: "NotAStringRow" });
	assert.equal(restParty(gs, 15, 0, 1).ErrorMsg, 1000 + HCStrings.MayNotRest);
});

test("REST-4: a runnable rest masks the flags to Area|NoRepeats and returns the cutscene flag", () => {
	const { gs, calls } = fakeSvc({ cannotRest: false, restResult: true });
	const info = restParty(
		gs,
		RestChecks.Area | RestChecks.Scattered | RestChecks.Enemies | RestChecks.NoRepeats,
		0,
		1,
	);
	assert.deepEqual(info, { Error: false, ErrorMsg: -1, Cutscene: true });
	assert.deepEqual(calls.restParty, [[RestChecks.Area | RestChecks.NoRepeats, 0, 1]]);
});

test("REST-5: no game is a logged refusal (null), not a TypeError", () => {
	const gs = { getGame: () => null };
	assert.equal(restParty(gs, 15, 0, 1), null);
});

test("PORTRAIT-1: getPlayerPortrait accepts the Actor object a GUI script holds", () => {
	const actor = {
		LargePortrait: "PORTRT01",
		SmallPortrait: "PORTRT01S",
		copyPortrait: (which) => ({ which }),
	};
	const gs = { getGame: () => ({ findPC: () => null }) };
	assert.deepEqual(getPlayerPortrait(gs, actor, 0), {
		Sprite: { which: 0 },
		ResRef: "PORTRT01",
	});
	assert.deepEqual(getPlayerPortrait(gs, actor, 1), {
		Sprite: { which: 1 },
		ResRef: "PORTRT01S",
	});
});

test("PORTRAIT-2: and still resolves a party id through FindPC (GUIScript.cpp:6048–6075)", () => {
	const actor = {
		LargePortrait: "PORTRT02",
		SmallPortrait: "PORTRT02S",
		copyPortrait: () => null,
	};
	const seen = [];
	const gs = {
		getGame: () => ({
			findPC: (id) => {
				seen.push(id);
				return id === 3 ? actor : null;
			},
		}),
	};
	assert.equal(getPlayerPortrait(gs, 3, 0).ResRef, "PORTRT02");
	assert.equal(getPlayerPortrait(gs, 9, 0), null, "an unknown party id is null, not a throw");
	assert.deepEqual(seen, [3, 9]);
});
