// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-17 W17-S5-02 pin: the GUI-script facade must expose the three names the ported module
// reads without a guard — `core->GetCurrentContainer` (GUIScript.cpp:11530 region),
// `Log(INFO, "GUIScript", …)` (GUIScript.cpp:11238–11245) and `GemRB.SetEventFlag`.
// Before the seam existed the module wrote `gs.getCurrentContainer?.()` and friends, so the
// container bindings always answered "no container" and seven refusal traces never printed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const boot = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
const mod = readFileSync(new URL("../src/plugins/GUIScript/GUIScript.js", import.meta.url), "utf8");

test("W17-S5-02: scriptCoreSeams carries getCurrentContainer / log / setEventFlag", () => {
	const start = boot.indexOf("const scriptCoreSeams = {");
	assert.ok(start > 0, "scriptCoreSeams missing");
	const body = boot.slice(start, boot.indexOf("\n\t};\n", start));
	for (const name of ["getCurrentContainer", "log", "setEventFlag", "setCurrentContainer"]) {
		assert.match(body, new RegExp(`\\b${name}:`), `scriptCoreSeams must expose ${name}`);
	}
});

test("W17-S5-02: GUIScript.js no longer guards the three seam reads", () => {
	for (const guarded of ["gs.log?.(", "gs.setEventFlag?.(", "gs.getCurrentContainer?.()"]) {
		assert.equal(mod.includes(guarded), false, `unguarded call required: ${guarded}`);
	}
	assert.ok(mod.includes("gs.log("), "guiscript must call gs.log");
	assert.ok(mod.includes("gs.getCurrentContainer()"), "guiscript must read the container seam");
	assert.ok(mod.includes("gs.setEventFlag("), "guiscript must call setEventFlag");
});
