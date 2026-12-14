// SPDX-License-Identifier: GPL-2.0-or-later
// The PST:EE game profile (port extension, decisions.md 2026-12-14; audit
// docs/engine/archive/audits/audit-pstee-boot-2026-12-14.md). GemRB has no pstee type
// (GameCheck.py:48–49 names it, nothing else does), so the port composes one from classic pst:
// engine.lua engine_mode 3, pst's unhardcoded set, pst/clastext.2da above the game's own
// CLASTEXT (PSTEE-1), and the pst GUI scripts.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";
import { bootEngine, GUI_SCRIPT_GAME_DIR, resolveGuiScriptModule } from "../src/boot.js";
import {
	detectGameType,
	OVERRIDE_BY_TYPE,
	UNHARDCODED_BY_TYPE,
} from "../src/core/Resources/game-sources.js";
import { UNHARDCODED_PST } from "../src/data/unhardcoded/index.js";
import { isAnyEE, isPST, isPSTEE } from "../src/GUIScripts/GameCheck.js";
import { parse2da } from "../src/plugins/2DAImporter/2DAImporter.js";

function installWith(engineLua) {
	const bytes = new TextEncoder().encode(engineLua);
	return {
		existsSync: (name) => name === "engine.lua",
		openSync: () => ({
			size: bytes.length,
			readSync: (offset, length) => bytes.subarray(offset, offset + length),
			close() {},
		}),
	};
}

test("PST:EE: engine_mode 3 selects pstee (its engine.lua:2)", () => {
	assert.equal(
		detectGameType(
			installWith('engine_name="Planescape Torment - Enhanced Edition"\nengine_mode=3\n'),
		),
		"pstee",
	);
});

test("PST:EE: pst's tables, pst's GUI scripts, and the pst + EE GameCheck answers", () => {
	assert.equal(UNHARDCODED_BY_TYPE.pstee["classes.2da"], UNHARDCODED_PST["classes.2da"]);
	assert.deepEqual(
		Object.keys(UNHARDCODED_BY_TYPE.pstee).sort(),
		Object.keys(UNHARDCODED_PST).sort(),
	);
	assert.equal(GUI_SCRIPT_GAME_DIR.pstee, "pst");
	for (const module of ["Start", "GUIREC", "Game"]) {
		assert.equal(
			resolveGuiScriptModule("pstee", module),
			resolveGuiScriptModule("pst", module),
			module,
		);
	}
	const svc = { gameType: "pstee" };
	assert.equal(isPST(svc), true, "pstee takes every pst branch");
	assert.equal(isPSTEE(svc), true);
	assert.equal(isAnyEE(svc), true, "GameCheck.py:51–52");
	assert.equal(isPSTEE({ gameType: "pst" }), false);
});

test("PSTEE-1: the override set is only pst/clastext.2da, whose rows cover every pst class", () => {
	assert.deepEqual(Object.keys(OVERRIDE_BY_TYPE.pstee), ["clastext.2da"]);
	assert.equal(OVERRIDE_BY_TYPE.pstee["clastext.2da"], UNHARDCODED_PST["clastext.2da"]);
	// InitActorTables indexes levelStats (sized by classes.2da's rows) with CLASSID-1
	// (Actor.cpp:1977–1995): every classes.2da row must read a CLASSID in 0..rowCount.
	const classes = parse2da(UNHARDCODED_PST["classes.2da"]);
	const clastext = parse2da(OVERRIDE_BY_TYPE.pstee["clastext.2da"]);
	const id = clastext.columns.indexOf("CLASSID");
	for (const [row, name] of classes.rowNames.entries()) {
		const at = clastext.rowNames.indexOf(name);
		assert.ok(at >= 0, `${name} has a clastext row`);
		const value = Number(clastext.rowValues[at][id]);
		assert.ok(
			value >= 0 && value <= classes.rowNames.length,
			`${name} CLASSID ${value} (row ${row})`,
		);
	}
});

const path = decodeURIComponent(
	new URL("../../../_blobs_/Planescape Torment Enhanced Edition/", import.meta.url).pathname,
);
test("PSTEE-1: a real PST:EE install boots as pstee", {
	skip: process.env.GRB_TEST_EE !== "1" || !existsSync(`${path}chitin.key`),
}, async () => {
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 },
	});
	assert.equal(eng.gameType, "pstee", "engine.lua engine_mode=3");
	// The mounted CLASTEXT is GemRB's pst table (LOWER = 19748 "Fighter"), not the game's.
	const clastext = eng.gameData.loadTable("clastext", true);
	assert.equal(clastext.queryField("FIGHTER", "LOWER"), "19748");
	assert.equal(clastext.queryField("BARD", "CLASSID"), "5");
});
