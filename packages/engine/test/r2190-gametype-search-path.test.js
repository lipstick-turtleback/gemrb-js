// SPDX-License-Identifier: GPL-2.0-or-later
// UE-UA-2 — `GameType=auto` votes against the mounted game. Interface.cpp:342–422 builds the whole
// search path with two null placeholders, runs GUIScript::Autodetect, then swaps in the detected
// type's own sets. A stock install keeps every probe file inside its BIFs, so a vote that reads
// only the directory listing never finds one. An unset type is `auto`, upstream's default.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { buildBif, buildKey } from "@gemrb-js/formats/testing/fixtures";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { createGameSources } from "../src/core/Resources/game-sources.js";
import { FILES as BG2, isBg2Demo } from "../src/GUIScripts/Autodetect.js";
import { FILES as BG1 } from "../src/GUIScripts/bg1/Autodetect.js";
import { FILES_HOW as HOW, FILES as IWD } from "../src/GUIScripts/iwd/Autodetect.js";
import { FILES as IWD2 } from "../src/GUIScripts/iwd2/Autodetect.js";
import { FILES as PST } from "../src/GUIScripts/pst/Autodetect.js";

const quiet = { warning() {}, error() {}, debug() {}, message() {}, once() {}, getLevel: () => 0 };
const T2DA = SClassID.IE_2DA_CLASS_ID;
const TABLE = "2DA V1.0\n0\nA\n0 1\n";

/** An install whose probe files live only in a BIF, with whatever loose files are given. */
function install(probes, loose = {}) {
	// A KEY's type field is 16 bits wide, so GemRB's own pseudo-types (VAR, 0x90000) can only be
	// loose files: PST's VAR.VAR sits beside its chitin.key.
	const entries = probes
		.filter(([, , type]) => type <= 0xffff)
		.map(([ref, , type], locator) => ({ ref, type, locator }));
	const fs = new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile(
			"data/Game.bif",
			buildBif({ files: entries.map(({ type, locator }) => ({ type, locator, data: TABLE })) }),
		)
		.addFile("chitin.key", buildKey({ bifs: [{ name: "data\\Game.bif" }], resources: entries }));
	for (const [ref, ext, type] of probes) if (type > 0xffff) fs.addFile(`${ref}.${ext}`, TABLE);
	for (const [path, data] of Object.entries(loose)) fs.addFile(path, data);
	return fs;
}

const boot = (filesystem, config = {}) => bootEngine({ filesystem, config, logger: quiet });

const CLASSIC = { bg1: BG1, bg2: BG2, iwd: IWD, how: [...IWD, ...HOW], iwd2: IWD2, pst: PST };

for (const [type, probes] of Object.entries(CLASSIC)) {
	test(`UE-UA-2: a BIF-only ${type} install is detected, unset or auto`, async () => {
		// Heavier votes from the previous install must not leak into this one: the loop order
		// puts bg1 (80) first, so go through iwd2 (100) before every case.
		assert.equal((await boot(install(IWD2), { gameType: "auto" })).gameType, "iwd2");
		assert.equal((await boot(install(probes), { gameType: "auto" })).gameType, type);
		assert.equal((await boot(install(probes))).gameType, type, "unset is auto");
	});
}

test("UE-UA-2: the detected sets replace the placeholders in place", async () => {
	const paths = async (config, autodetect) => {
		const { resourceManager } = await createGameSources(install(IWD2), config, {
			logger: quiet,
			autodetect,
		});
		return resourceManager.searchPath.map((s) => `${s.getDescription()}=${s.path ?? ""}`);
	};
	let during = null;
	const voted = await paths({ gameType: "auto" }, (rm) => {
		during = rm.searchPath.map((s) => s.getDescription());
		assert.equal(rm.exists("SUBRACES", T2DA, true), true, "the BIF is mounted before the vote");
		return "iwd2";
	});
	assert.deepEqual(voted, await paths({ gameType: "iwd2" }), "same sources, same order");
	assert.ok(during.indexOf("GemRB Override") < during.indexOf("chitin.key"));
	assert.ok(during.indexOf("chitin.key") < during.indexOf("GemRB Unhardcoded data"));
});

test("UE-UA-2: an engine.lua names the EE game before BG2's probe files can", async () => {
	// Every EE install carries bg2's five files, and no Autodetect.py exists for an EE type.
	for (const [mode, type] of [
		[0, "bgee"],
		[1, "bg2ee"],
		[2, "iwdee"],
		[3, "pstee"],
	]) {
		const loose = { "engine.lua": `engine_mode = ${mode}\n` };
		for (const config of [{}, { gameType: "auto" }])
			assert.equal((await boot(install(BG2, loose), config)).gameType, type);
	}
});

test("UE-UA-2: an explicit bg2 still finds the demo when its tables are in a BIF", async () => {
	// bg2/Autodetect.py:26–29 tests the five BG2 files before the two loose demo fonts.
	const fonts = { "benevent.ttf": "x", "feine22.ttf": "x" };
	await boot(install(BG2, fonts), { gameType: "bg2" });
	assert.equal(isBg2Demo(), true);
	await boot(install(BG2), { gameType: "bg2" });
	assert.equal(isBg2Demo(), false);
});

const REAL = {
	bgee: "Baldur's Gate Enhanced Edition",
	bg2ee: "Baldur's Gate II Enhanced Edition",
	iwdee: "Icewind Dale Enhanced Edition",
	pstee: "Planescape Torment Enhanced Edition",
};
for (const [type, folder] of Object.entries(REAL)) {
	const path = gameFolder(`${folder}/`);
	test(`UE-UA-2: the real ${folder} install resolves to ${type} under auto`, {
		skip: process.env.GRB_TEST_EE !== "1" || !existsSync(`${path}chitin.key`),
	}, async () => {
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path, gameType: "auto" },
			logger: quiet,
		});
		assert.equal(eng.gameType, type);
	});
}
