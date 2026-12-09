// SPDX-License-Identifier: GPL-2.0-or-later
// CHU-68 — the HUD bag (`hudServices` in gui-window.js) spreads the engine facade and then
// adds host members. A host member with a facade name shadows the ported binding: the
// `onDropItemToPC` copy gated item drops on the inventory page being open, which upstream's
// OnDropItemToPC (InventoryCommon.py:161–171) never does. This census keeps the shadow set
// shrink-only: a new host member that overrides a facade name fails here.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { bootEngine } from "../../packages/engine/src/boot.js";
import { MemoryFilesystem } from "../../packages/engine/src/core/Resources/memory-fs.js";
import { buildTlk } from "../../packages/engine/test/helpers/fixtures.js";

/** The members the HUD bag still shadows, each the same read or a host-only value. */
const ALLOWED = new Set([
	"gs", // eng.guiScript — the same object
	"game",
	"isEE",
	"isBG1",
	"isBG2",
	"isIWD1",
	"isIWD2",
	"isPST",
	"isBG2OrEE",
	"hasHOW",
	"getView", // hudView: the scripting view first, then the HUD pane manager
	"getPartySize", // game.getPartySize(false), as GemRB.GetPartySize
	"gameSelectPCSingle", // game.selectPCSingle(pcID)
]);

/** The member names a `const <name> = hud && { … }` block declares at its top level. */
function blockKeys(source, opener) {
	const lines = source.split("\n");
	const start = lines.findIndex((l) => l.includes(opener));
	assert.ok(start >= 0, `found ${opener}`);
	const keys = [];
	let depth = 0;
	for (let i = start; i < lines.length; i++) {
		const line = lines[i];
		if (depth === 1) {
			const m = /^\t\t(?:get |async )?([A-Za-z_]\w*)\s*(?::|\(|,)/.exec(line);
			if (m) keys.push(m[1]);
		}
		depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
		if (i > start && depth <= 0) break;
	}
	return keys;
}

/** The window bag's remaining shadows: host-owned values or a platform boundary. */
const ALLOWED_WINDOW = new Set([
	"gs",
	"game",
	"gameType",
	"isEE",
	"isBG1",
	"isBG2",
	"isBG2OrEE",
	"isGemRBDemo",
	"isIWD1",
	"isIWD2",
	"isPST",
	"isTOB",
	"getWindowPack", // the host owns the CHU pack it resolved
	"loadWindow", // the facade's own loadWindow defers to this host manager
	"getPartySize",
	"maxPartySize", // the same MaxPartySize variable
	"getView",
	"getString",
	"gameData",
	"saveConfig", // the browser's settings storage (filesystem boundary)
	"loadGame", // the page reload that loads a save (host boundary)
]);

test("the HUD bag shadows no facade binding outside the allowlist (CHU-68)", async () => {
	const filesystem = new MemoryFilesystem()
		.addFile("dialog.tlk", buildTlk({ strings: [{ text: "" }], encode: () => Uint8Array.of(0x41) }))
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const engine = await bootEngine({ filesystem, config: { gameType: "bg2" }, logger: quiet });
	const facade = engine.guiScriptSvc();
	const source = readFileSync(new URL("./gui-window.js", import.meta.url), "utf8");
	const keys = blockKeys(source, "const hudServices = hud && {");
	assert.ok(keys.length > 10, "the census read the bag");
	const shadows = keys.filter((k) => k in facade && !ALLOWED.has(k));
	assert.deepEqual(shadows, [], "host members that override a facade binding");
	for (const name of ["onDropItemToPC", "gameSelectPC", "actOnPC", "maxPartySize"])
		assert.ok(!keys.includes(name), `${name} comes from the facade`);
	// CHU-69: the window bag's copies of GameSelectPCSingle, HasResource (which dropped the
	// `silent` flag, so a miss never logged), UpdatePortraitWindow and CloseContainerWindow.
	const windowKeys = blockKeys(source, "const hostWindowServices = {");
	assert.ok(windowKeys.length > 10, "the census read the window bag");
	const windowShadows = windowKeys.filter((k) => k in facade && !ALLOWED_WINDOW.has(k));
	assert.deepEqual(windowShadows, [], "window-bag members that override a facade binding");
});
