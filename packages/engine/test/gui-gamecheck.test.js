// SPDX-License-Identifier: GPL-2.0-or-later
// GameCheck.py — the game-family and installation probes.

import assert from "node:assert/strict";
import test from "node:test";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import {
	hasBGT,
	hasHOW,
	hasMod,
	hasTOB,
	hasTobEx,
	hasTutu,
	hasWideScreenMod,
	isAnyEE,
	isBG1,
	isBG1OrEE,
	isBG2,
	isBG2Demo,
	isBG2OrEE,
	isBGEE,
	isBGT,
	isGemRBDemo,
	isHOW,
	isIWD,
	isIWD1,
	isIWD2,
	isPST,
	isPSTEE,
	isTOB,
	MAX_PARTY_SIZE,
	maxPartySize,
	usesBG2GUI,
} from "../src/GUIScripts/GameCheck.js";
import { RES } from "../src/GUIScripts/ieRestype.js";

function makeSvc({ gameType = "bg2", resources = [], vars = {}, files = {}, ...rest } = {}) {
	return {
		gameType,
		bg2Demo: rest.bg2Demo,
		getVar: (name) => vars[name] ?? null,
		getSystemVariable: (id) => (id === 3 ? (rest.gamePath ?? "C:/BG2") : null),
		get gamePath() {
			return rest.gamePath;
		},
		hasResource: (name, type) =>
			resources.some((r) => (Array.isArray(r) ? r[0] === name && r[1] === type : r === name)),
		readTextFile: rest.readTextFile ?? ((path) => files[path] ?? null),
	};
}

test("MAX_PARTY_SIZE default and the dictionary override", () => {
	assert.equal(MAX_PARTY_SIZE, 6);
	assert.equal(maxPartySize({}), 6);
	assert.equal(maxPartySize(makeSvc({ vars: { MaxPartySize: 8 } })), 8);
});

test("family predicates map each game type", () => {
	assert.ok(isPST(makeSvc({ gameType: "pst" })));
	assert.ok(isIWD(makeSvc({ gameType: "iwd" })));
	assert.ok(isHOW(makeSvc({ gameType: "how" })));
	assert.ok(isIWD1(makeSvc({ gameType: "iwd" })));
	assert.ok(isIWD1(makeSvc({ gameType: "how" })), "HOW shares IWD1");
	assert.ok(isIWD2(makeSvc({ gameType: "iwd2" })));
	assert.ok(isBG1(makeSvc({ gameType: "bg1" })));
	assert.ok(isBG2(makeSvc({ gameType: "bg2" })));
	assert.ok(isBG2OrEE(makeSvc({ gameType: "bg2ee" })));
	assert.ok(!isBG2OrEE(makeSvc({ gameType: "bgee" })), "bgee is not bg2");
	assert.ok(isBG1OrEE(makeSvc({ gameType: "bgee" })));
	assert.ok(!isBG1OrEE(makeSvc({ gameType: "bg2ee" })));
	assert.ok(isGemRBDemo(makeSvc({ gameType: "demo" })));
	assert.ok(!isPST(makeSvc()));
});

test("EE family and the BG2Demo flag", () => {
	assert.ok(isBGEE(makeSvc({ gameType: "bgee" })));
	assert.ok(isPSTEE(makeSvc({ gameType: "pstee" })));
	for (const gameType of ["bgee", "bg2ee", "pstee"]) {
		assert.ok(isAnyEE(makeSvc({ gameType })), gameType);
	}
	assert.ok(!isAnyEE(makeSvc({ gameType: "bg2" })));
	assert.ok(isBG2Demo(makeSvc({ gameType: "bg2", bg2Demo: true })));
	assert.ok(!isBG2Demo(makeSvc({ gameType: "bg2" })));
});

test("UsesBG2GUI includes bg2/bg2ee/bgee and the BG2 demo", () => {
	assert.ok(usesBG2GUI(makeSvc({ gameType: "bg2" })));
	assert.ok(usesBG2GUI(makeSvc({ gameType: "bgee" })));
	assert.ok(usesBG2GUI(makeSvc({ gameType: "demo", bg2Demo: true })));
	assert.ok(!usesBG2GUI(makeSvc({ gameType: "demo" })));
	assert.ok(!usesBG2GUI(makeSvc({ gameType: "bg1" })));
});

test("resource probes: ToB/HOW/BGT/Tutu/TOTSC/CA", () => {
	const tob = makeSvc({ resources: [["worldm25", RES.RES_WMP]] });
	assert.ok(hasTOB(tob));
	assert.ok(!hasTOB(makeSvc({ gameType: "bgee", resources: [["worldm25", RES.RES_WMP]] })));
	assert.ok(!hasTOB(makeSvc()));
	assert.ok(isTOB({ ...tob, getVar: () => 0 }));
	assert.ok(!isTOB({ ...tob, getVar: () => 1 }), "oldgame set → not ToB");

	assert.ok(hasHOW(makeSvc({ resources: [["expmap", RES.RES_WMP]] })));
	assert.ok(hasBGT(makeSvc({ resources: [["ar7200", RES.RES_ARE]] })));
	assert.ok(hasTutu(makeSvc({ resources: [["fw0125", RES.RES_ARE]] })));
	// A same-named resource of another class does not count.
	assert.ok(!hasBGT(makeSvc({ resources: [["ar7200", RES.RES_2DA]] })));
});

test("IsBGT needs BGT or Tutu plus the PlayMode row", () => {
	const bgt = makeSvc({ resources: [["ar7200", RES.RES_ARE]], vars: { PlayMode: 1 } });
	assert.ok(isBGT(bgt, "soa"));
	assert.ok(!isBGT(bgt, "tob"));
	assert.ok(!isBGT(makeSvc({ vars: { PlayMode: 1 } })), "no conversion → false");
	assert.ok(!isBGT(bgt, "toe"), "unknown mode logs and refuses");
});

test("HasMod scans weidu.log for the marker outside Uninstalled lines", () => {
	const path = "C:/BG2/weidu.log";
	const installed = makeSvc({
		files: { [path]: "~SETUP-A/TP2\r\n~WIDESCREEN/SETUP-WIDESCREEN/TP2\r\n" },
	});
	assert.ok(hasWideScreenMod(installed));
	assert.equal(installed.getSystemVariable(3), "C:/BG2");

	const uninstalled = makeSvc({
		files: { [path]: "~WIDESCREEN/A.TP2 ~ WIDESCREEN ~ Uninstalled in component 0\r\n" },
	});
	assert.ok(!hasWideScreenMod(uninstalled));

	assert.ok(hasTobEx(makeSvc({ files: { [path]: "~TOBEX/SETUP.TP2\r\n" } })));
	assert.ok(!hasTobEx(makeSvc({ files: {} })), "missing log → false");

	const noSeam = makeSvc();
	delete noSeam.readTextFile;
	assert.equal(hasMod(noSeam, "~X/"), false);

	const throwing = makeSvc({
		readTextFile: () => {
			throw new Error("EACCES");
		},
	});
	assert.equal(hasMod(throwing, "~X/"), false);
});

test("ieRestype mirrors the SClassID values it shares", () => {
	assert.equal(RES.RES_2DA, SClassID.IE_2DA_CLASS_ID);
	assert.equal(RES.RES_ARE, SClassID.IE_ARE_CLASS_ID);
	assert.equal(RES.RES_ITM, SClassID.IE_ITM_CLASS_ID);
	assert.equal(RES.RES_WMP, SClassID.IE_WMP_CLASS_ID);
	assert.equal(RES.RES_BS, SClassID.IE_BS_CLASS_ID);
	assert.equal(RES.RES_GUI_SCRIPT, SClassID.IE_GUI_SCRIPT_CLASS_ID);
});
