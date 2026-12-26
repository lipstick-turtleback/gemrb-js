// SPDX-License-Identifier: GPL-2.0-or-later
// LSB-1 and PSTEE-30 on a booted PST:EE: a GUI script's background picture, and the scroll table
// the random treasure rows name.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { bootEngine } from "../src/boot.js";
import { viewSetBackground } from "../src/plugins/GUIScript/GUIScript.js";

const path = decodeURIComponent(
	new URL("../../../_blobs_/Planescape Torment Enhanced Edition/", import.meta.url).pathname,
);
const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	event() {},
	getLevel: () => 0,
};

test("a booted PST:EE paints its load screens and rolls its scrolls", {
	skip:
		(process.env.GRB_TEST_EE !== "1" || !existsSync(`${path}chitin.key`)) &&
		"needs GRB_TEST_EE=1 and the PST:EE install",
}, async () => {
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	try {
		// LSB-1: the scripts pass `svc.gs` (pst/LoadScreen.js:98, Start2.js:61, StartOpt.js:35,
		// iwd2/LoadScreen.js:100, pst/GUIMA.js:224), so that bag needs the ImageMgr lookup too
		// (PythonConversions.cpp:94–107).
		const view = {
			setBackground(sprite) {
				this.sprite = sprite;
			},
		};
		viewSetBackground(view, "GUILS17", eng.guiScriptSvc().gs);
		assert.equal(view.sprite?.Frame?.w, 640, "the load screen's mosaic");

		// PSTEE-30: RNDSCR01 is a row of RNDSCROL.2DA, and every cell of it is a scroll.
		for (const ref of ["RNDSCR01", "RNDSCR02"]) {
			const item = { ItemResRef: ref, Usages: [0, 0, 0], Flags: 0 };
			assert.equal(eng.gameData.resolveRandomItem(item), true, ref);
			assert.match(String(item.ItemResRef), /^spwi\d{3}$/i, ref);
		}
	} finally {
		eng.close?.();
	}
});
