// AbilityTables loader law (Interface.cpp:75–163): every failed table read logs
// the upstream ERROR, strmodex only errors at classic ability caps, wisxpbon is
// Exists-probed, and RULES_3ED games read neither lorebon nor dexmod.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { GameData, Table } from "../src/index.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? JSON.stringify(m)}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

function gameDataFor({
	tables = {},
	hasFeature = () => false,
	exists = () => false,
	maxAbility = 25,
}) {
	return new GameData({
		loadTable: (name) => tables[name] ?? null,
		exists,
		hasFeature,
		getMaximumAbility: () => maxAbility,
	});
}

const strmodTable = new Table(
	"2DA V1.0\n\nSTR MOD HP WEIGHT\n1 -1 2 3\n2 -2 4 5\n", // rows start at 1: the offset hack applies
);

test("missing ability tables log the upstream ERROR lines (Interface.cpp:88–130)", () => {
	const { lines } = captureLogs(() => gameDataFor({}).getAbilityTables());
	assert.ok(lines.some((l) => l.includes("unable to read 'strmod' ability table!")));
	assert.ok(lines.some((l) => l.includes("unable to read 'intmod' ability table!")));
	assert.ok(lines.some((l) => l.includes("unable to read 'hpconbon' ability table!")));
	assert.ok(lines.some((l) => l.includes("unable to read 'chrmodst' ability table!")));
	assert.ok(
		lines.some((l) => l.includes("unable to read 'strmodex' ability table!")),
		"classic cap 25",
	);
	assert.ok(
		!lines.some((l) => l.includes("wisxpbon")),
		"wisxpbon is Exists-probed, not read blindly",
	);
});

test("strmodex stays silent for RULES_3ED caps above 25 (Interface.cpp:94–97)", () => {
	const { lines } = captureLogs(() =>
		gameDataFor({ maxAbility: 40, hasFeature: (f) => f === 37 /* RULES_3ED */ }).getAbilityTables(),
	);
	assert.ok(!lines.some((l) => l.includes("strmodex")));
	assert.ok(!lines.some((l) => l.includes("lorebon")));
	assert.ok(!lines.some((l) => l.includes("dexmod")));
});

test("wisxpbon is read only when it exists (Interface.cpp:132–136)", () => {
	const wis = new Table("2DA V1.0\n\nXP\n0 10\n1 20\n");
	const { lines, result } = captureLogs(() =>
		gameDataFor({ tables: { wisxpbon: wis }, exists: () => true }).getAbilityTables(),
	);
	assert.equal(result.wisbon.length, 26, "tableSize = maximumAbility + 1");
	assert.deepEqual(result.wisbon.slice(0, 2), [10, 20]);
	assert.ok(!lines.some((l) => l.includes("wisxpbon")), "a readable wisxpbon logs nothing");
});

test("a present but unreadable wisxpbon logs the ERROR (Interface.cpp:133–135)", () => {
	const { lines } = captureLogs(() =>
		gameDataFor({ exists: () => true, tables: { wisxpbon: null } }).getAbilityTables(),
	);
	assert.ok(lines.some((l) => l.includes("unable to read 'wisxpbon' ability table!")));
});

test("the row-name offset hack shifts rows starting above 0 (Interface.cpp:145–152)", () => {
	const { result } = captureLogs(() =>
		gameDataFor({ tables: { strmod: strmodTable } }).getAbilityTables(),
	);
	// fix=1: row 0 fills slot 0 of every column, then rows shift by the fix
	assert.equal(result.strmod[0], -1, "col0 slot 0 = row 0");
	assert.equal(result.strmod[26], 2, "col1 slot 0 = row 0 (column stride = tableSize = 26)");
	assert.equal(result.strmod[1], -1, "shifted fill restarts at row 0 (upstream i-loop)");
	assert.equal(result.strmod[2], -2, "table row 1 lands at slot 2");
	assert.equal(result.strmod[3], 0, "unfilled slots stay zero");
});
