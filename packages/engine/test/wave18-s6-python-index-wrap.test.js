// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-18 S6-06 — HandleSpecFlagExclusion's same-class probe (W18-S6-06).
//
// GUIREC.py:1286 reads `GemRB.GetPlayerStat (pc, IDLUCommon.Levels[lucls-1])`. `lucls` is a
// classes.2da row index, so the most common level-up (index 0) asks for `Levels[-1]` — which in
// Python **wraps** to the last entry, IE_LEVEL2, the wizard level (iwd2/IDLUCommon.py:22–24).
// In JS `LEVELS[-1]` is `undefined`, `getPlayerStat(pc, undefined)` answers `undefined`, and the
// `> 0` test was therefore always false: a monk/paladin multiclass levelling in class index 0
// always took the "new class" branch and could set SPECF_MONKOFF / SPECF_PALADINOFF instead of
// keeping the order.

import assert from "node:assert/strict";
import { test } from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { handleSpecFlagExclusion } from "../src/GUIScripts/iwd2/GUIREC.js";
import { LEVELS } from "../src/GUIScripts/iwd2/IDLUCommon.js";

/** A stat map plus the two writes the exclusion can make. `kit` is the base IE_KIT read. */
function fakeSvc(stats = {}) {
	const writes = [];
	const reads = [];
	let kit = stats[IE.IE_KIT] ?? 0;
	const svc = {
		writes,
		reads,
		getPlayerStat: (_pc, stat, base = 0) => {
			reads.push([stat, base]);
			if (stat === undefined) return undefined; // what the buggy arm produced
			if (base) return stat === IE.IE_KIT ? kit : (stats[`${stat}:base`] ?? stats[stat] ?? 0);
			return stats[stat] ?? 0;
		},
		SetPlayerStat: (_pc, stat, value) => writes.push([stat, value]),
	};
	svc.setKit = (value) => {
		kit = value;
	};
	return svc;
}

const pc = {};

test("W18-S6-06: Levels[-1] wraps to IE_LEVEL2 — a monk levelling class index 0 keeps the order", () => {
	// a monk (so the :1269–1270 guard does not fire) who is levelling classes.2da row 0
	const svc = fakeSvc({ [IE.IE_LEVELMONK]: 3, [IE.IE_LEVEL2]: 2 });
	handleSpecFlagExclusion(svc, pc, 0, 0);
	assert.deepEqual(
		svc.reads.filter(([stat]) => stat === IE.IE_LEVEL2).length,
		1,
		"the same-class probe reads the wizard level, as `Levels[-1]` does",
	);
	assert.deepEqual(svc.writes, [], ":1285–1288 — same class, kitless: nothing to exclude");
});

test("W18-S6-06: the wrap is the last entry whatever the class index, and 0 still reads the wizard level", () => {
	// the wizard level is 0: the same-class probe is false, so the new-class branch runs
	const excluded = fakeSvc({ [IE.IE_LEVELMONK]: 3, [IE.IE_LEVEL2]: 0 });
	handleSpecFlagExclusion(excluded, pc, 0, 0);
	assert.deepEqual(
		excluded.writes,
		[[IE.IE_SPECFLAGS, IE.SPECF_MONKOFF]],
		":1312–1315 — a new class outside the order's favourites",
	);

	// class index 10 (the sorcerer row) probes LEVELS[9]; only index 0 wraps
	const sorcerer = fakeSvc({ [IE.IE_LEVELMONK]: 3, [IE.IE_LEVELSORCERER]: 4 });
	handleSpecFlagExclusion(sorcerer, pc, 10, 0);
	assert.deepEqual(sorcerer.writes, []);
	assert.deepEqual(LEVELS[LEVELS.length - 1], IE.IE_LEVEL2, "IDLUCommon.py:22–24 order");
});
