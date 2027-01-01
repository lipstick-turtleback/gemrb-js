// r1522 — the Console GUI script reaches the engine's RunFunction registry.
//
// Interface.cpp:858–860 runs `Console.OnLoad` as part of QF_ENTERGAME ("Setting up the Console…"), and
// Console.py:12–31 builds the debug console from the window pack `console`, which GemRB itself ships
// (unhardcoded/shared/console.chu) — so it is an engine feature, not a host one. The port had
// `GUIScripts/Console.js` with a tested `onLoad`, but the module was missing from
// `GUI_SCRIPT_MODULES`, so RunFunction logged `Console.OnLoad not available` and the console window
// was never created (`docs/engine/verification/known-issues.md` carried it as an "interim host gap").
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { onLoad as consoleOnLoad, toggleConsole } from "../src/GUIScripts/Console.js";
import { resolveGUIScriptFunction } from "../src/plugins/GUIScript/ScriptModules.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to boot against retail BG2:EE data";

test("r1522: Console is part of the RunFunction registry", () => {
	// The exact seam Interface.cpp:860 uses: RunFunction("Console", "OnLoad").
	assert.equal(resolveGUIScriptFunction("Console", "OnLoad"), consoleOnLoad);
	// ToggleConsole is reachable the same way (Console.py:33–41).
	assert.equal(resolveGUIScriptFunction("Console", "ToggleConsole"), toggleConsole);
	// The registry stays a whitelist: an unported script is still refused, not silently resolved.
	assert.equal(resolveGUIScriptFunction("NotAScript", "OnLoad"), undefined);
});

test("r1522: a booted engine loads the Console script", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
		config: { gamePath: GAME },
		logger: { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 },
	});
	// LoadScript (GUIScript.cpp) — the same whitelist RunFunction consults.
	assert.equal(eng.guiScriptEngine.loadScript("Console"), true);
	assert.equal(eng.guiScriptEngine.loadScript("GUIWORLD"), true);
	assert.equal(eng.guiScriptEngine.loadScript("ConsoleTypo"), false);
});

test("r1522: the GemRB.LoadWindow seam — host seam wins, a managerless boot logs and returns null", async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const logs = [];
	const logger = {
		warning: (...a) => logs.push(a),
		debug() {},
		message() {},
		error: (...a) => logs.push(a),
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
		config: { gamePath: GAME },
		logger,
	});
	const svc = eng.guiScriptSvc();
	// GUIScript.cpp:518–527 — the binding exists on the RunFunction facade.
	assert.equal(typeof svc.loadWindow, "function");
	// This boot attached no WindowManager (headless), so the canonical binding
	// refuses with a log (rule 12) and returns null instead of throwing —
	// upstream ABORT_IF_NULLs because a WindowManager always exists there.
	assert.equal(svc.loadWindow(0, "console", 0), null);
	assert.ok(
		logs.some((a) => String(a.join(" ")).includes("no window manager attached")),
		"the refusal is logged",
	);
	// A host-supplied loadWindow (apps/game's pack-aware manager) wins over the
	// fallback and receives the exact (id, pack, pos) tuple.
	const calls = [];
	eng.guiHooks.windowServices = {
		loadWindow: (id, pack, pos) => {
			calls.push([id, pack, pos]);
			return "win";
		},
	};
	assert.equal(svc.loadWindow(0, "console", 17), "win");
	assert.deepEqual(calls, [[0, "console", 17]]);
});
