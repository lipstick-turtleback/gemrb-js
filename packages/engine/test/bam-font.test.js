// Real-disc pin for BAMFontManager::loadBamFont (BAMFontManager.cpp): NORMAL font builds
// glyphs with the multi-cycle char mapping; a printable string has positive width.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("loadBamFont: NORMAL font glyphs + string width", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { parseBam } = await import("../src/plugins/BAMImporter/BAMImporter.js");
	const { loadBamFont } = await import("../src/plugins/BAMImporter/BAMFontManager.js");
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
	const bytes = await eng.scheduler.getBytes("NORMAL", extToType("bam"));
	const bam = await parseBam({ name: "NORMAL", bytes }, { compression: nodeCompression });
	const fnt = loadBamFont(bam, "NORMAL");
	assert.ok(fnt, "font built");
	assert.ok(fnt.LineHeight > 0, "line height");
	assert.ok(fnt.glyphs.size > 0, "glyphs present");
	assert.ok(fnt.stringSizeWidth("Hello") > 0, "string has width");
});
