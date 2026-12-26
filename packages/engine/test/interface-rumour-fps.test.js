// Interface::GetAnimationFPS (Interface.cpp:4244–4257) and GetRumour
// (:3551–3570): animfps row lookup with the default fallback; dialog refusal
// logs and returns -1; rerandomize runs before the random state pick.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { ANI_DEFAULT_FRAMERATE } from "@gemrb-js/formats/core/Animation.js";
import { getAnimationFPS, getRumour } from "../src/core/Interface.js";
import { Table } from "../src/core/Table.js";

test("animfps lookup: row name → col 0, misses fall back (:4244–4257)", () => {
	const t = new Table("2DA V1.0\n0\nFPS\nWALK 20\nRUN 30");
	const gd = { loadTable: () => t };
	assert.equal(getAnimationFPS(gd, "WALK"), 20);
	assert.equal(getAnimationFPS(gd, "run"), 30); // case-insensitive ResRef compare
	assert.equal(getAnimationFPS(gd, "NOPE"), ANI_DEFAULT_FRAMERATE);
	assert.equal(getAnimationFPS({ loadTable: () => null }, "WALK"), ANI_DEFAULT_FRAMERATE);
});

test("GetRumour refuses a missing dialog with -1 (:3556–3560)", () => {
	assert.equal(getRumour("dlgnope", { getResourceStream: () => null }), -1);
});

test("GetRumour rerandomizes and returns the state's StrRef (:3561–3568)", () => {
	let reran = 0;
	const dlg = {
		findRandomState: (_pc, _rt) => 2,
		getState: (i) => (i === 2 ? { StrRef: 4001 } : null),
	};
	const ret = getRumour("dlg0001", {
		getResourceStream: () => ({ raw: 1 }),
		makeDialogMgr: (stream) => (stream ? { getDialog: () => dlg } : null),
		getSelectedPCSingle: () => ({ Name: "pc" }),
		rerandomize: () => {
			reran++;
		},
	});
	assert.equal(ret, 4001);
	assert.equal(reran, 1);
});

test("GetRumour returns -1 when no state matches (:3564–3568)", () => {
	assert.equal(
		getRumour("dlg0002", {
			getResourceStream: () => ({ raw: 1 }),
			makeDialogMgr: () => ({
				getDialog: () => ({ findRandomState: () => -1, getState: () => null }),
			}),
			getSelectedPCSingle: () => null,
			rerandomize: () => {},
		}),
		-1,
	);
});
