// SPDX-License-Identifier: GPL-2.0-or-later
// CommonTables.py — the lazy shared 2DA cache.

import assert from "node:assert/strict";
import test from "node:test";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import { RES } from "../src/GUIScripts/ieRestype.js";

function makeSvc({ gameType = "bg2", optional = [] } = {}) {
	const calls = [];
	return {
		gameType,
		calls,
		loadTable(name, silent) {
			calls.push([name, silent]);
			return { name };
		},
		hasResource: (name, type) => type === RES.RES_2DA && optional.includes(name),
	};
}

test.beforeEach(() => resetCommonTables());

test("Load pulls the required tables in upstream order, silently", () => {
	const svc = makeSvc({
		optional: ["kitlist", "pdolls", "aligns", "weapprof", "charprof", "clastext"],
	});
	assert.equal(getCommonTables(), null);
	const tables = loadCommonTables(svc);
	assert.ok(tables.loaded);
	assert.deepEqual(
		svc.calls.map(([name]) => name),
		[
			"classes",
			"clskills",
			"racetext",
			"racedata",
			"xplevel",
			"strmod",
			"strmodex",
			"spldisp",
			"itemtype",
			"ability",
			"kitlist",
			"pdolls",
			"aligns",
			"weapprof",
			"charprof",
			"clastext",
		],
	);
	assert.ok(
		svc.calls.every(([, silent]) => silent === true),
		"every load is silent",
	);
	assert.equal(tables.Classes.name, "classes");
	assert.equal(tables.RaceData.name, "racedata");
	assert.equal(tables.ClassText.name, "clastext");
	assert.equal(tables.KitList.name, "kitlist");
});

test("missing optional tables stay null without a load attempt", () => {
	const svc = makeSvc({ optional: ["kitlist"] });
	const tables = loadCommonTables(svc);
	assert.equal(tables.KitList.name, "kitlist");
	assert.equal(tables.Pdolls, null);
	assert.equal(tables.Aligns, null);
	assert.equal(tables.WeapProfs, null);
	assert.equal(tables.CharProfs, null);
	assert.equal(tables.ClassText, null);
	assert.ok(!svc.calls.some(([name]) => name === "pdolls"));
});

test("IWD2 aliases RaceData and ClassText onto racetext/classes", () => {
	const svc = makeSvc({ gameType: "iwd2", optional: ["clastext"] });
	const tables = loadCommonTables(svc);
	assert.equal(tables.RaceData.name, "racetext");
	assert.equal(tables.Races.name, "racetext");
	assert.equal(tables.ClassText, tables.Classes);
	assert.ok(!svc.calls.some(([name]) => name === "racedata"));
	assert.ok(!svc.calls.some(([name]) => name === "clastext"), "clastext skipped on IWD2");
});

test("Load is idempotent: the cache wins over the seam", () => {
	const svc = makeSvc();
	const first = loadCommonTables(svc);
	const loads = svc.calls.length;
	const second = loadCommonTables(makeSvc());
	assert.equal(second, first);
	assert.equal(svc.calls.length, loads);
	assert.equal(getCommonTables(), first);
});

test("resetCommonTables clears the process cache", () => {
	const svc = makeSvc();
	loadCommonTables(svc);
	resetCommonTables();
	assert.equal(getCommonTables(), null);
	const fresh = loadCommonTables(svc);
	assert.notEqual(fresh, null);
});
