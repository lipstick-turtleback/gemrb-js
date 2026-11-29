// r1540 — verify DisplayStringHeadOwner (ActionLinks.js) against upstream
// Actions.cpp:1683–1696: scan the party (GetPartySize(true)/GetPC(i, true), reverse
// order) and for every PC whose inventory HasItem(resref0, 0) call
// DisplayStringCore(actor, int0, DS_CONSOLE | DS_HEAD).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { DSF } from "../src/core/GameScript/ScriptFlags.js";
import { Point } from "../src/index.js";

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

test("r1540: DisplayStringHeadOwner — reverse party scan, holders get DS_CONSOLE|DS_HEAD (:1683–1696)", () => {
	const shown = [];
	const mkPC = (has) => ({
		inventory: { hasItem: (res, flags) => has && res === "ITEM1" && flags === 0 },
	});
	const pcs = [mkPC(false), mkPC(true), mkPC(true)];
	const game = { getPartySize: () => pcs.length, getPC: (i) => pcs[i] };
	const rt = {
		matching: { game },
		displayStringCore: (actor, strref, flags) => shown.push([actor, strref, flags]),
		log() {},
	};
	h.displaystringheadowner({}, act({ resref0Parameter: "ITEM1", int0Parameter: 12345 }), rt);
	assert.equal(shown.length, 2, "only holders");
	assert.deepEqual(
		shown.map(([a, s, f]) => [pcs.indexOf(a), s, f]),
		[
			[2, 12345, DSF.CONSOLE | DSF.HEAD],
			[1, 12345, DSF.CONSOLE | DSF.HEAD],
		],
		"reverse scan order (i-- from GetPartySize), DSF.CONSOLE|DSF.HEAD (:1693)",
	);

	// no game → no-op (port guard)
	h.displaystringheadowner({}, act({ resref0Parameter: "ITEM1" }), {
		matching: { game: null },
		log() {},
	});
});
