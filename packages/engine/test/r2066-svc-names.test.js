// r2066 pins: every `svc.<name>` a GUI script reads must exist on the facade a boot hands it —
// including the `svcInner.`/`svc2.` aliases of the same bag (r2210, R20-TEST-02).
//
// The facade is two layers (boot/item-moves.js:21 + installPythonBindings, GUIScript.js:4547): the camelCase
// seams, then the upstream Python binding names of GemRBMethods[] (GUIScript.cpp:12830-13157). GUI
// scripts must call the *upstream* name; a camelCase name the facade does not define is a TypeError
// on the window path that uses it, and the unit suite cannot see it because each GUI-script test
// builds its own svc fake that authors the names the module reads (the FA-22 hiding mechanism).
//
// The census (docs/engine/archive/audits/audit-svc-names-r2066.md): 255 distinct names read, 60 unbound, 217 sites.
// The allowlist below is that read-out and is shrink-only: a rename to the upstream name or a ported
// helper removes entries, and a new unbound call fails this test.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { prepareINIKeyList } from "../src/GUIScripts/GUIOPTExtra.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");

/** The measured unbound set — EMPTY since r2108: every name a GUI script reads is bound
 * on the boot facade (or gone). Keep it empty; a new entry is a new defect. */
const UNBOUND = [];

/** The 8 renames r2067–r2070 landed (FA-23 slices 1–4): the GUI scripts now call
 * the upstream binding name, and the camelCase spelling is gone from src. If a
 * call site drifts back, it reappears in UNBOUND above and this list fails. */
const RENAMED = [
	"UseItem",
	"GetCombatDetails",
	"GetPlayerPortrait",
	"LoadSymbol",
	"PrepareSpontaneousCast",
	"RestParty",
	"RunRestScripts",
	"SetEquippedQuickSlot",
];

test("every svc.<name> (or svcInner./svc2.) a GUI script reads exists on the boot facade", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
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
	const svc = eng.guiScriptSvc();
	const used = new Set();
	for (const dir of ["", "iwd2", "pst"]) {
		const path = new URL(`../src/GUIScripts${dir ? `/${dir}` : ""}/`, import.meta.url);
		for (const file of readdirSync(path)) {
			if (!file.endsWith(".js")) continue;
			// Comments are stripped first: a doc block that *names* a facade member is not a call.
			const source = readFileSync(new URL(file, path), "utf8")
				.replaceAll(/\/\*[\s\S]*?\*\//g, "")
				.replaceAll(/\/\/.*$/gm, "");
			// Every alias of the same bag counts (r2210, R20-TEST-02): the r2208 store defects hid
			// behind `svcInner.`, which the census's literal `svc.` never matched, so it reported
			// "0 unbound" while two bindings were dead. `svcInner`/`svc2` are local aliases of the
			// same parameter in the store/rent modules, not a different object.
			for (const m of source.matchAll(/(?:svc|svcInner|svc2)\.([A-Za-z_][A-Za-z0-9_]*)/g))
				used.add(m[1]);
		}
	}
	assert.ok(used.size > 200, `the scan found the GUI scripts' facade reads (${used.size})`);
	const unbound = [...used].filter((name) => svc[name] === undefined).sort();
	assert.deepEqual(unbound, [...UNBOUND].sort());
	// The sweep that started at 60 names / 217 sites is complete: every name a GUI
	// script reads is either an upstream binding on the facade, a ported module function
	// the script imports, or a documented port addition bound in boot.js.
	assert.equal(unbound.length, 0);
});

test("the console and ini stands the scripts read carry the boot's own values", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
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
	const svc = eng.guiScriptSvc();
	// core->config.GamePath: Console.cpp:142,152 join the history file onto it. The
	// port's filesystem is already rooted at the install, so the engine-side value is
	// the empty mount root and the history file lands next to the game data, exactly
	// where upstream's `<GamePath>/gemrb_console.txt` resolves.
	assert.equal(svc.gamePath, "");
	// GetIniText: GUIOPTExtra.py:124–127 hands it `gem-<INIConfig>`; a missing file is
	// null (logged by the caller), never a throw.
	assert.equal(typeof svc.getIniText, "function");
	// GUIOPTExtra.py:133–136 lists the settings SaveConfig has just written, so the page has a
	// value for each of its rows whether or not a file exists (CONFLIST-1).
	svc.setVar("Maximum Frame Rate", 45);
	const rows = prepareINIKeyList(svc);
	const settingOf = (key) => rows.find(([name]) => name === key)?.[2];
	assert.equal(settingOf("Maximum Frame Rate"), "45");
	assert.match(settingOf("Bored Timeout") ?? "", /^\d+$/u);
	assert.match(
		settingOf("Volume Music") ?? "",
		/^\d+$/u,
		"a setting outside inimeta.2da is listed",
	);
	const missingIni = svc.getIniText("gem-definitely-missing");
	assert.ok(
		missingIni === "" || missingIni === null,
		`a missing ini reads empty, never a throw (got ${JSON.stringify(missingIni)})`,
	);
});

test("the upstream spellings behind the r2067–r2070 renames stay bound", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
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
	const svc = eng.guiScriptSvc();
	const missing = RENAMED.filter((name) => typeof svc[name] !== "function");
	assert.deepEqual(missing, []);
});
