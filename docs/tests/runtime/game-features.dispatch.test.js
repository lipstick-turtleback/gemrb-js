// SPDX-License-Identifier: GPL-2.0-or-later
//
// game-features.md §"Selection and lifetime": the per-type gemrb.ini dispatch.
//
// Oracle: Interface::LoadGemRBINI asks the resource manager for the `gemrb` resref
// (core/Interface.cpp:1499); the mounted `unhardcoded/<GameType>` source answers it
// (:388–402), and every GFFlags slot is set from that one file (:1584–1591). So a game
// type reads its own engine setup, never bg2's.
// Port: boot.js GEMRB_INI_BY_TYPE (:2418–2438) and loadGemRBINI (:2444–2468); a type with
// no vendored set warns and falls back to bg2 (:2446–2457).
//
// The vector below is written out by hand — the type's StepTime and HasEXPTABLE as the
// vendored INI carries them — rather than read back from boot's own map, so a misrouted
// entry fails even when the two sets happen to agree on the value being tested.
import assert from "node:assert/strict";
import test from "node:test";

import { loadGemRBINI } from "../../../packages/engine/src/boot.js";
import { game_flags } from "../../../packages/engine/src/core/Interface.js";
import {
	UNHARDCODED_BG1,
	UNHARDCODED_BG2,
	UNHARDCODED_BG2EE,
	UNHARDCODED_BGEE,
	UNHARDCODED_HOW,
	UNHARDCODED_IWD,
	UNHARDCODED_IWD2,
	UNHARDCODED_IWDEE,
	UNHARDCODED_PST,
} from "../../../packages/engine/src/data/unhardcoded/index.js";
import { parseIni } from "../../../packages/engine/src/plugins/INIImporter/INIImporter.js";

const quiet = {
	message() {},
	warning() {},
	error() {},
	debug() {},
	once() {},
	getLevel: () => 0,
};

/** [vendored set, StepTime, HasEXPTABLE] as shipped — measured, not derived from boot.js. */
const SETS = {
	bg1: [UNHARDCODED_BG1, 425, false],
	bg2: [UNHARDCODED_BG2, 566, false],
	iwd: [UNHARDCODED_IWD, 637, true],
	how: [UNHARDCODED_HOW, 637, true],
	bgee: [UNHARDCODED_BGEE, 566, false],
	bg2ee: [UNHARDCODED_BG2EE, 566, false],
	iwdee: [UNHARDCODED_IWDEE, 566, false],
	iwd2: [UNHARDCODED_IWD2, 637, true],
	pst: [UNHARDCODED_PST, 472, false],
};

test("every shipped game type dispatches to its own engine setup", () => {
	for (const [gameType, [, stepTime, exptable]] of Object.entries(SETS)) {
		const ini = loadGemRBINI(gameType, quiet);
		assert.equal(ini.getKeyAsInt("resources", "StepTime", -1), stepTime, gameType);
		assert.equal(ini.getKeyAsBool("resources", "HasEXPTABLE", false), exptable, gameType);
	}
});

test("the dispatched table is that type's own file, feature for feature", () => {
	assert.equal(game_flags.length, 91);
	for (const [gameType, [set]] of Object.entries(SETS)) {
		const dispatched = loadGemRBINI(gameType, quiet);
		const own = parseIni(set["gemrb.ini"]);
		for (const flag of game_flags) {
			assert.equal(
				dispatched.getKeyAsBool("resources", flag, false),
				own.getKeyAsBool("resources", flag, false),
				`${gameType}:${flag}`,
			);
		}
	}
});

test("an unknown type warns and gets bg2's setup; a shipped one does not", () => {
	const warnings = [];
	const logger = { ...quiet, warning: (...args) => warnings.push(args.join(" ")) };
	const unknown = loadGemRBINI("iwd3", logger);
	assert.equal(unknown.getKeyAsInt("resources", "StepTime", -1), 566);
	assert.ok(
		warnings.some((line) => line.includes("unhardcoded/iwd3/gemrb.ini")),
		`expected a fallback warning, got: ${warnings.join(" | ")}`,
	);
	warnings.length = 0;
	loadGemRBINI("how", logger);
	assert.deepEqual(warnings, []);
});
