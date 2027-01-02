// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the census and the consumer constants in
// packages/engine-docs/mechanics/runtime/clocks.md §"Ruleset time": the six DURATION rows of
// every gametime.2da GemRB ships and the port vendors, the fields
// `Interface::ReadGameTimeTable` derives from them (`Interface.cpp:903–913`), and the
// two values that are NOT derived — ATTACK_ROUND is copied (`:907`), hour/day are the
// hardcoded 300 s × 24 (`:908,910`, with upstream's own "move to table" comment).
// The vendored tables are real inputs, so a drift between the port's packs and GemRB's
// unhardcoded/ directories fails here; the synthetic tables prove the derivation is
// not merely reading a consistent file.
import assert from "node:assert/strict";
import test from "node:test";
import { TimeStruct } from "@gemrb-js/engine/core/Core.js";
import { UNHARDCODED_BY_TYPE } from "@gemrb-js/engine/core/Resources/game-sources.js";
import {
	UNHARDCODED_BG1,
	UNHARDCODED_BG2,
	UNHARDCODED_BG2EE,
	UNHARDCODED_BGEE,
	UNHARDCODED_IWD,
	UNHARDCODED_IWD2,
	UNHARDCODED_IWDEE,
	UNHARDCODED_PST,
	UNHARDCODED_SHARED,
} from "@gemrb-js/engine/data/unhardcoded/index.js";
import { parse2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";

const PACKS = {
	bg1: UNHARDCODED_BG1,
	bg2: UNHARDCODED_BG2,
	bg2ee: UNHARDCODED_BG2EE,
	bgee: UNHARDCODED_BGEE,
	iwd: UNHARDCODED_IWD,
	iwd2: UNHARDCODED_IWD2,
	iwdee: UNHARDCODED_IWDEE,
	pst: UNHARDCODED_PST,
	shared: UNHARDCODED_SHARED,
};

/** Read the six DURATION rows out of one pack's gametime.2da. */
function rowsOf(pack) {
	const text = pack["gametime.2da"];
	assert.ok(text, "the pack ships gametime.2da");
	const table = parse2da(text, "gametime.2da");
	const read = (row) => table.getFieldInt(row, "DURATION");
	return {
		ROUND_SECONDS: read("ROUND_SECONDS"),
		TURN_SECONDS: read("TURN_SECONDS"),
		ATTACK_ROUND: read("ATTACK_ROUND"),
		FADE_RESET: read("FADE_RESET"),
		FADE_DEFAULT: read("FADE_DEFAULT"),
		STARTING_TIME: read("STARTING_TIME"),
	};
}

/** Interface.cpp:903–913 on a query that answers from a literal row map. */
function derive(rows) {
	const time = new TimeStruct();
	time.readGameTimeTable((row, col) => {
		assert.equal(col, "DURATION", "the reader only asks for DURATION");
		assert.ok(row in rows, `${row} is a gametime.2da row`);
		return rows[row];
	});
	return time;
}

test("every shipped pack carries one of three gametime.2da configurations", () => {
	// Measured from _refs_/gemrb-master/gemrb/unhardcoded/<type>/gametime.2da this pass;
	// the port's packs must agree row for row. iwdee is a composition (bg2ee's values).
	assert.deepEqual(rowsOf(PACKS.bg1), {
		ROUND_SECONDS: 6,
		TURN_SECONDS: 60,
		ATTACK_ROUND: 100,
		FADE_RESET: 75,
		FADE_DEFAULT: 20,
		STARTING_TIME: 2100,
	});
	for (const name of ["bg2", "bg2ee", "bgee", "iwdee"]) {
		assert.deepEqual(
			rowsOf(PACKS[name]),
			{
				ROUND_SECONDS: 6,
				TURN_SECONDS: 60,
				ATTACK_ROUND: 100,
				FADE_RESET: 150,
				FADE_DEFAULT: 20,
				STARTING_TIME: name === "bg2" ? 0 : 2100,
			},
			name,
		);
	}
	for (const name of ["iwd", "iwd2"]) {
		assert.deepEqual(
			rowsOf(PACKS[name]),
			{
				ROUND_SECONDS: 7,
				TURN_SECONDS: 70,
				ATTACK_ROUND: 100,
				FADE_RESET: 75,
				FADE_DEFAULT: 20,
				STARTING_TIME: 2100,
			},
			name,
		);
	}
	assert.deepEqual(rowsOf(PACKS.pst), {
		ROUND_SECONDS: 5,
		TURN_SECONDS: 50,
		ATTACK_ROUND: 50,
		FADE_RESET: 75,
		FADE_DEFAULT: 20,
		STARTING_TIME: 0,
	});
	// The shared pack carries no clock: GemRB has no unhardcoded/shared/gametime.2da.
	assert.equal(PACKS.shared["gametime.2da"], undefined);
});

test("rounds_per_turn is ten in every configuration, and round_size is 15 × ROUND_SECONDS", () => {
	for (const [name, seconds, turn, ticks] of [
		["bg2", 6, 60, 90],
		["iwd", 7, 70, 105],
		["pst", 5, 50, 75],
	]) {
		const time = derive(rowsOf(PACKS[name]));
		assert.equal(time.round_size, ticks, `${name}: round_size`);
		// 60/6, 70/7 and 50/5 are all ten — the field never separates the games.
		assert.equal(time.rounds_per_turn, 10, `${name}: rounds_per_turn`);
		assert.equal(time.rounds_per_turn, turn / seconds);
		assert.equal(time.hour_sec, 300, `${name}: hour_sec is the hardcoded 300`);
		assert.equal(time.hour_size, 4500);
		assert.equal(time.day_sec, 7200);
		assert.equal(time.day_size, 108000);
	}
});

test("ATTACK_ROUND is a copied tick count, never derived from the round", () => {
	// IWD's spell round is 105 ticks while its attack round stays 100.
	const iwd = derive({
		ROUND_SECONDS: 7,
		TURN_SECONDS: 70,
		ATTACK_ROUND: 100,
		FADE_RESET: 75,
		FADE_DEFAULT: 20,
		STARTING_TIME: 2100,
	});
	assert.equal(iwd.round_size, 105);
	assert.equal(iwd.attack_round_size, 100);
	// PST halves both: 5-second rounds (75 ticks) and a 50-tick attack round.
	const pst = derive({
		ROUND_SECONDS: 5,
		TURN_SECONDS: 50,
		ATTACK_ROUND: 50,
		FADE_RESET: 75,
		FADE_DEFAULT: 20,
		STARTING_TIME: 0,
	});
	assert.equal(pst.round_size, 75);
	assert.equal(pst.attack_round_size, 50);
});

test("hour and day ignore the table, even when it carries HOUR_SECONDS rows", () => {
	// Interface.cpp:908,910 hardcode 300 s and 24 h with a "move to table" comment; a
	// table that grew those rows must still produce 4500/108000 ticks.
	const time = derive({
		ROUND_SECONDS: 6,
		TURN_SECONDS: 60,
		ATTACK_ROUND: 100,
		FADE_RESET: 150,
		FADE_DEFAULT: 20,
		STARTING_TIME: 0,
		HOUR_SECONDS: 1,
		DAY_SECONDS: 1,
	});
	assert.equal(time.hour_sec, 300);
	assert.equal(time.hour_size, 4500);
	assert.equal(time.day_sec, 7200);
	assert.equal(time.day_size, 108000);
});

test("every upstream game type is keyed, and how reads 7/70/100/75 rather than bg2's rows", () => {
	// GemRB ships unhardcoded/{bg1,bg2,bg2ee,bgee,how,iwd,iwd2,pst}/gametime.2da and the mount
	// map keys all of them (UNHARDCODED-HOW-1 closed the last gap in wave 22), so the CLK-4 bg2
	// fallback is unreachable for an upstream type.
	for (const name of ["bg1", "bg2", "bg2ee", "bgee", "how", "iwd", "iwd2", "iwdee", "pst"]) {
		assert.ok(
			UNHARDCODED_BY_TYPE[name]?.["gametime.2da"],
			`${name} is keyed and carries the table`,
		);
	}
	const how = derive(rowsOf(UNHARDCODED_BY_TYPE.how));
	assert.equal(how.round_size, 105, "how's 7-second round, not bg2's 6");
	assert.equal(how.fade_reset, 75);
	assert.equal(how.attack_round_size, 100);
	assert.notEqual(UNHARDCODED_BY_TYPE.how, UNHARDCODED_BY_TYPE.iwd, "how is not an alias of iwd");
	assert.equal(UNHARDCODED_BY_TYPE.iwdee["gametime.2da"].includes("FADE_RESET      150"), true);
});
