// SPDX-License-Identifier: GPL-2.0-or-later
// wave 17 S5-01 — one bag for the scripts' `GemRB` and a binding's `gs`.
//
// GUIScript.cpp installs its method table on the very object it hands the scripts, so upstream's
// `gs` and the scripts' `GemRB` are the same dictionary: `GemRB.UseItem` reads `gs->gameControl`
// (GUIScript.cpp:11194–11279) and that is the GameControl the scripts call through. The port had
// split the `core`/`displaymsg` seams across two objects — `guiScriptSvc()` for the scripts and
// `guiScript` for the plugin's module services — and the facade was missing `gameControl`,
// `itemTypes`, `generateAction`, `setCurrentContainer`, `getPlt`, `getPalette256` and
// `getTranslucentShadows`. So `svc.UseItem(...)` from `InventoryCommon.js`'s quick-item press threw
// `Cannot read properties of undefined` on a default BG2 path.
//
// These pin the bag on a real BG2:EE boot (the default real-data target), not a stub.

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	return await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: quiet,
			error: quiet,
			message: quiet,
			debug: quiet,
			once: quiet,
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
}

test("the GUI-script facade carries every seam the bindings read off `gs`", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();

	// The seven that only lived on `guiScript` before r2182.
	const expected = {
		gameControl: "object",
		itemTypes: "object",
		generateAction: "function",
		setCurrentContainer: "function",
		getPlt: "function",
		getPalette256: "function",
		getTranslucentShadows: "function",
	};
	for (const [key, kind] of Object.entries(expected)) {
		assert.equal(typeof svc[key], kind, `guiScriptSvc().${key}`);
	}

	// `GemRB.UseItem`'s own dereference — the exact read that threw.
	assert.equal(typeof svc.gameControl.setupItemUse, "function", "gs.gameControl.setupItemUse");
	assert.equal(typeof svc.gameControl.tryToCast, "function", "gs.gameControl.tryToCast");

	// The plugin's module services keep theirs: one canonical home spread into both bags.
	assert.equal(typeof eng.guiScript.setCurrentContainer, "function");
	assert.equal(eng.guiScript.gameControl, svc.gameControl, "the same GameControl, not a copy");
});

test("the bindings keep their upstream names (no camel aliases on the facade)", {
	skip,
}, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.UseItem, "function", "the binding itself is installed");
	assert.equal(svc.useItem, undefined, "and not under a camel alias");
	assert.equal(typeof svc.Controls_SetText, "undefined", "GUIScript.cpp spells it Control_SetText");
	assert.equal(typeof svc.Control_SetText, "function");
});
