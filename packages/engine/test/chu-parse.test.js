// Real-disc pin for CHUImporter::parseChu (CHUImporter.cpp): GUIINV/GUIMG/GUIPR
// parse into windows + controls with the CHUI V1 signature.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("parseChu: GUIINV/GUIMG/GUIPR windows + controls", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { parseChu } = await import("../src/plugins/CHUImporter/CHUImporter.js");
	const { extToType } = await import("../src/core/Resources/resource-types.js");
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const game = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(game),
		compression: nodeCompression,
		config: { gamePath: game },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	for (const name of ["GUIINV", "GUIMG", "GUIPR"]) {
		const bytes = await eng.scheduler.getBytes(name, extToType("chu"));
		assert.ok(bytes?.length, `${name} present`);
		const chu = parseChu(bytes, name);
		assert.equal(chu.signature, "CHUI");
		assert.ok(chu.windows.length > 0, `${name} windows`);
		assert.ok(chu.controls.length > 0, `${name} controls`);
	}
});
