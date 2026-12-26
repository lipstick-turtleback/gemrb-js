// r2056 — the game-family flags have one home: GUIScripts/GameCheck.js.
//
// `GameCheck.py` is the whole of GemRB's game-type dispatch, and the port has it — every
// function, cited. But boot re-derived six of its answers inline as `gameType === "bg2ee"`
// and friends, and those guesses are not the module's law: `IsAnyEE` is
// `bg2ee or bgee or pstee` (GameCheck.py:51–52), `IsBG2OrEE` is `bg2 | bg2ee` (:39–40), and
// `IsIWD2` is `iwd2` (:27–28). This round routes the call sites through the module so a
// bg2ee-shaped shortcut cannot answer for bgee/pstee again.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import {
	isAnyEE,
	isBG1,
	isBG1OrEE,
	isBG2OrEE,
	isIWD2,
	isPSTEE,
} from "../src/GUIScripts/GameCheck.js";

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

/** GameCheck.py's own membership lists, typed out from the oracle. */
const ANY_EE = new Set(["bg2ee", "bgee", "pstee", "iwdee"]);
const ALL_TYPES = [
	"bg1",
	"bgee",
	"bg2",
	"bg2ee",
	"iwd",
	"how",
	"iwd2",
	"pst",
	"pstee",
	"iwdee", // upstream leaves IWD:EE out of IsAnyEE (:51–52); r2275's profile puts it in via IsBG2EE
	"demo",
];

test("GameCheck.IsAnyEE is bg2ee | bgee | pstee (:51–52), plus the r2275 iwdee profile", () => {
	for (const gameType of ALL_TYPES) {
		assert.equal(isAnyEE({ gameType }), ANY_EE.has(gameType), gameType);
	}
	// Upstream's GameCheck has no IWD:EE profile and leaves it out; the port's r2275 profile
	// runs IWD:EE on the bg2ee GUI branches (IsBG2EE, decisions.md r2275), so it is AnyEE.
	assert.equal(isAnyEE({ gameType: "iwdee" }), true);
	assert.equal(isPSTEE({ gameType: "pstee" }), true);
});

test("the family membership lists are upstream's, not a bg2ee guess", () => {
	assert.equal(isBG2OrEE({ gameType: "bg2" }), true);
	assert.equal(isBG2OrEE({ gameType: "bg2ee" }), true);
	assert.equal(isBG2OrEE({ gameType: "pst" }), false);
	assert.equal(isBG1OrEE({ gameType: "bgee" }), true);
	assert.equal(isBG1({ gameType: "how" }), false);
	assert.equal(isIWD2({ gameType: "iwd2" }), true);
	assert.equal(isIWD2({ gameType: "iwdee" }), false);
});

function bootFs() {
	return new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
}

async function boot(gameType) {
	return bootEngine({
		filesystem: bootFs(),
		config: { gameType },
		logger: quiet,
	});
}

test("boot reports GameCheck.IsAnyEE to the GUIScripts (bg2ee only among the BG2 pair)", async () => {
	const ee = await boot("bg2ee");
	assert.equal(ee.guiScriptSvc().isEE, true);
	const bg2 = await boot("bg2");
	assert.equal(bg2.guiScriptSvc().isEE, false);
	// pst has its own GameCheck.  `isEE` false there is the module's answer, not a bug.
	const pst = await boot("pst");
	assert.equal(pst.guiScriptSvc().isEE, false);
});

test("the façade exposes the module's flags, not a second derivation", async () => {
	// `isEE` is what GUIINV/InventoryCommon/GUIOPT/GUISTORE/PortraitWindow branch on; before
	// r2056 boot answered with `gameType === "bg2ee"`, which is not GameCheck.IsAnyEE (:51–52).
	const ee = await boot("bg2ee");
	const svc = ee.guiScriptSvc();
	assert.equal(svc.gameType, "bg2ee");
	assert.equal(svc.isEE, isAnyEE({ gameType: "bg2ee" }));
	const iwd2 = await boot("iwd2");
	assert.equal(iwd2.guiScriptSvc().isEE, isAnyEE({ gameType: "iwd2" }));
	// The family list itself is the module's, so an EE type the port cannot boot yet (bgee,
	// pstee) is still answered correctly if one is ever reached.
	assert.equal(isAnyEE({ gameType: "bgee" }), true);
	// The façade carries the family object too, so a GUIScript can ask the module's own name.
	assert.equal(iwd2.guiScriptSvc().isAnyEE, false);
	assert.equal(ee.guiScriptSvc().isBG2OrEE, true);
});
