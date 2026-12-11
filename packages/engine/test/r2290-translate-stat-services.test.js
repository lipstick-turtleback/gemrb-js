// SPDX-License-Identifier: GPL-2.0-or-later
// r2290 (SOAK-25): Interface::TranslateStat always reaches core->LoadSymbol("stats")
// (Interface.cpp:4154–4170). GameData's table readers called the port's translateStat
// without their services, so a STATS.IDS-only name — POLYSTAT.2da's ANIMATIONID — fell to
// the "Cannot load statistic name mappings" FATAL and ~0: shapechange lost a stat.
import assert from "node:assert/strict";
import { test } from "node:test";
import { GameData } from "../src/core/GameData.js";

test("GetPolymorphStats translates STATS.IDS names through the services' symbol seam", () => {
	const rows = ["ANIMATIONID", "0x10a", "LEVEL"];
	const table = { getRowCount: () => rows.length, queryField: (i) => rows[i] };
	const stats = { getValue: (name) => (name === "ANIMATIONID" ? 201 : -1) };
	const gd = new GameData({ loadSymbol: (name) => (name === "stats" ? stats : null) });
	gd.loadTable = (ref) => (ref === "polystat" ? table : null);
	const out = gd.getPolymorphStats();
	assert.equal(out[0], 201, "ANIMATIONID comes from STATS.IDS, not ~0");
	assert.equal(out[1], 0x10a);
	assert.notEqual(out[2], 0xffffffff, "a built-in stat name still resolves");
});
