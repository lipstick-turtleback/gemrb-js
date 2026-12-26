// r1848 — the two GameData cores that had no pin of their own:
//   * GetCreature (GameData.cpp:49–58) — the refuse/empty and failed-load logging contract.
//   * UpgradeRandomItem (Interface.cpp:3359–3400) — the IWD random-loot "UP" tier walk.
// Everything else in the file's ten bare markers is asserted by gamedata-cores.test.js
// and gamedata.test.js.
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
import { upgradeRandomItem } from "../src/core/GameData.js";
import { GameData } from "../src/index.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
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

test("GetCreature forwards resref + party slot and returns the loader's actor (GameData.cpp:49–58)", () => {
	const calls = [];
	const actor = { tag: "actor" };
	const gd = new GameData({
		loadCreature(ref, slot) {
			calls.push([ref, slot]);
			return ref === "IMOEN" ? actor : null;
		},
	});
	assert.equal(gd.getCreature("IMOEN", 3), actor);
	assert.deepEqual(calls, [["IMOEN", 3]]);
	assert.equal(gd.getCreature("IMOEN"), actor, "partySlot defaults to 0");
	assert.deepEqual(calls[1], ["IMOEN", 0]);
});

test("GetCreature logs both refusals instead of failing silently (rule 12)", () => {
	const gd = new GameData({ loadCreature: () => null });
	const empty = captureLogs(() => gd.getCreature(""));
	assert.equal(empty.result, null);
	assert.ok(
		empty.lines.some(
			(m) => m.includes("WARNING") && m.includes("GetCreature refused an empty resref"),
		),
		`missing empty-ref log in ${JSON.stringify(empty.lines)}`,
	);
	const miss = captureLogs(() => gd.getCreature("NOPE", 2));
	assert.equal(miss.result, null);
	assert.ok(
		miss.lines.some(
			(m) => m.includes("WARNING") && m.includes("GetCreature could not load NOPE (slot 2)"),
		),
		`missing load-failure log in ${JSON.stringify(miss.lines)}`,
	);
	// Without the seam at all the call still answers null rather than throwing.
	assert.equal(new GameData({}).getCreature("IMOEN"), null);
});

test("UpgradeRandomItem walks the lmrvvvvv tier by the picked entry's last char (Interface.cpp:3359–3400)", () => {
	// work resref ends in 'l' → progression index 0; the picked cell is "UP<n>" and
	// only its last character matters (1/2/3 → +1/+2/+3 tiers).
	assert.equal(upgradeRandomItem("UP1", "sw1h_l"), "sw1h_m");
	assert.equal(upgradeRandomItem("UP2", "sw1h_l"), "sw1h_r");
	assert.equal(upgradeRandomItem("UP3", "sw1h_l"), "sw1h_v");
	// the bare "UP" (length 2) is +1, while a longer "…p" cell is an invalid input.
	assert.equal(upgradeRandomItem("UP", "sw1h_l"), "sw1h_m");
	assert.equal(upgradeRandomItem("UPp", "sw1h_l"), "sw1h_l");
	// the work resref is lowercased first, so an uppercase one upgrades in lower case.
	assert.equal(upgradeRandomItem("up1", "SW1H_L"), "sw1h_m");
});

test("UpgradeRandomItem returns the (lowercased) resref unchanged on every invalid input", () => {
	assert.equal(upgradeRandomItem("UP1", "sw1h_z"), "sw1h_z", "last char outside lmrvvvvv");
	assert.equal(upgradeRandomItem("UPX", "sw1h_l"), "sw1h_l", "unknown picked tier");
	assert.equal(upgradeRandomItem("UP9", "sw1h_l"), "sw1h_l");
	// A tier already at the picked level is not advanced again ('v' is progression[3],
	// the first 'v', +3 lands on 'v').
	assert.equal(upgradeRandomItem("UP3", "sw1h_v"), "sw1h_v");
});
