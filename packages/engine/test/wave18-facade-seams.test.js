// Wave 18 W18-S5-03 — the GUI-script facade carries every name its binding bodies read.
//
// `installPythonBindings` installs 278 `GemRB.*` entries on the object `boot.js` builds
// (`guiScriptSvc()` = `{ ...dialogGuiSvc(), ...scriptCoreSeams, … }`). Wave 17 closed that row
// claiming "the eleven guarded reads are plain calls"; wave 18 found **eight of the thirteen**
// are still `gs.<name>?.()` on names the object does not carry — four on no bag at all
// (`loadSymbol`, `getWorldMap`, `worldMapSeams`, `cache`) and four one hop away on the
// host-facing `guiScript` bag (`keyMap`, `runKeymapFunction`, `getLocalizedSoundDirectory`,
// `closeCurrentContainer`). Nothing failed, because every read is optional.
//
// The fix has two halves and this pins both:
//   * the facade now supplies the names — the eight the report named plus `getResourceDirectory`,
//     which the census found — and the two `gs.cache.*` reads are gone: the binding uses the
//     canonical `getAnimationFactory`/`getScrollbarTemplate` seams instead;
//   * a census so a new binding body cannot read a name the facade lacks.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { bootEngine } from "../src/boot.js";
import { MemoryFilesystem } from "../src/core/Resources/memory-fs.js";
import { buildTlk } from "./helpers/fixtures.js";

const SRC = new URL("../src/", import.meta.url).pathname;
const read = (rel) => readFileSync(join(SRC, rel), "utf8");

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

/** The smallest engine that still builds every service bag (the r2060 harness). */
async function bootTiny() {
	const filesystem = new MemoryFilesystem()
		.addFile(
			"dialog.tlk",
			buildTlk({ strings: [{ text: "" }, { text: "" }], encode: () => Uint8Array.of(0x41) }),
		)
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("override/alignmnt.ids", "IDS V1.0\n8\n0 NONE\n1 LAWFUL_GOOD\n");
	return bootEngine({ filesystem, config: { gameType: "bg2" }, logger: quiet });
}

test("the facade supplies the names its binding bodies read", async () => {
	const engine = await bootTiny();
	const facade = engine.guiScriptSvc();
	for (const name of [
		"loadSymbol", // GUIScript.cpp:923–935
		"getWorldMap", // Interface.cpp:1292–1296
		"updateWorldMap", // Interface.cpp:2624–2652 (the core-> action)
		"getAnimationFactory", // CreateView's Button/ScrollView sub-bag
		"getScrollbarTemplate", // ScrollView.cpp:114–118
		"keyMap", // GUIScript.cpp:2972
		"runKeymapFunction", // GUIScript.cpp:2986–2996
		"getLocalizedSoundDirectory", // TextArea_ListResources
		"closeCurrentContainer", // GUIScript.cpp's CloseCurrentContainer
	]) {
		assert.notEqual(facade[name], undefined, `the facade carries ${name}`);
	}
	// The four that used to be one hop away answer the same object the host bag does.
	assert.equal(facade.keyMap, engine.guiScript.keyMap, "keyMap is the one KeyMap");
	assert.equal(typeof facade.loadSymbol("ALIGN"), "object", "LoadSymbol answers the ids table");
	assert.equal(typeof facade.getAnimationFactory("FLAG1"), "object", "a BAM factory or null");
});

test("no binding body reads a gs.<name> the facade does not carry", async () => {
	const engine = await bootTiny();
	const facade = engine.guiScriptSvc();
	const module = read("plugins/GUIScript/GUIScript.js");
	// Only code counts: a name in a doc block is not a read.
	const code = module
		.replaceAll(/\/\*[\s\S]*?\*\//g, "")
		.split("\n")
		.filter((line) => !line.trim().startsWith("//"))
		.join("\n");
	const readNames = new Set([...code.matchAll(/\bgs\.([A-Za-z_$][\w$]*)/g)].map((m) => m[1]));
	assert.ok(readNames.size > 20, `the census sees the module's gs reads (${readNames.size})`);
	// `gs.lifecycle`-style internal helpers are not facade names; the exclusion list is explicit.
	// `_actionButtons` is the module's own memo written onto the facade (GUIScript.js:1497/1512),
	// and `game`/`gameData`/`log` are the module's internal reach.
	const INTERNAL = new Set(["game", "gameData", "log", "_actionButtons"]);
	const missing = [...readNames].filter((n) => !INTERNAL.has(n) && facade[n] === undefined);
	assert.deepEqual(
		missing,
		[],
		`binding bodies read unreachable facade names: ${missing.join(", ")}`,
	);
});

test("UpdateWorldMap reaches the core law with a real seam bag", async () => {
	const engine = await bootTiny();
	const facade = engine.guiScriptSvc();
	// No WMP in the tiny install: the law must answer through its own log, not a TypeError.
	const before = facade.updateWorldMap("WORLDMA");
	assert.equal(before, undefined, "the seam returns nothing, like core->UpdateWorldMap");
	assert.equal(typeof facade.updateWorldMap, "function");
});
