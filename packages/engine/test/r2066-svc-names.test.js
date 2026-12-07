// r2066 pins: every `svc.<name>` a GUI script reads must exist on the facade a boot hands it.
//
// The facade is two layers (boot.js:5908 + installPythonBindings, GUIScript.js:4529): the camelCase
// seams, then the upstream Python binding names of GemRBMethods[] (GUIScript.cpp:12810-13136). GUI
// scripts must call the *upstream* name; a camelCase name the facade does not define is a TypeError
// on the window path that uses it, and the unit suite cannot see it because each GUI-script test
// builds its own svc fake that authors the names the module reads (the FA-22 hiding mechanism).
//
// The census (docs/engine/audit-svc-names-r2066.md): 255 distinct names read, 60 unbound, 217 sites.
// The allowlist below is that read-out and is shrink-only: a rename to the upstream name or a ported
// helper removes entries, and a new unbound call fails this test.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

/** The measured unbound set (60 names) — shrink-only, see the audit report. */
const UNBOUND = [
	"getPC",
	"getFont",
	"optionsWin",
	"portraitWin",
	"version",
	"refresh",
	"actionsWin",
	"playDefaultSound",
	"canLevelUp",
	"getBackgroundSprite",
	"getBackpack",
	"getTokenDictionary",
	"helpControl",
	"openLoadWindow",
	"session",
	"classTables",
	"combatDetails",
	"getWindow",
	"inventoryMode",
	"pack",
	"vars",
	"closeTopWindow",
	"createMovement",
	"gameControl",
	"getAnimationFactory",
	"openInventoryWindow",
	"openService",
	"pressQuickWeapon",
	"returnToStart",
	"storeExists",
	"time",
	"canDualClass",
	"displayOverview",
	"evalConsoleCommand",
	"executeStringForActor",
	"gamePath",
	"gears",
	"getActorById",
	"getIniText",
	"getRaceRowName",
	"inCombat",
	"leaveStore",
	"loadReplacesSession",
	"onPaneChange",
	"reopenInventory",
	"setGamedaysAndHourToken",
	"Spellbook_GetKnownSpells",
	"storeRef",
	"tab",
	"tables",
	"toggleRevealDetails",
	"updateJournalNote",
];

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

test("every svc.<name> a GUI script reads exists on the boot facade", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@grb/platform-node/compression");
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
			for (const m of source.matchAll(/svc\.([A-Za-z_][A-Za-z0-9_]*)/g)) used.add(m[1]);
		}
	}
	assert.ok(used.size > 200, `the scan found the GUI scripts' facade reads (${used.size})`);
	const unbound = [...used].filter((name) => svc[name] === undefined).sort();
	assert.deepEqual(unbound, [...UNBOUND].sort());
	// The remaining 52 are Python module helpers and host-bag contracts the port
	// flattened onto svc and never wrote; each needs its .py read (GUISTORE.py:990
	// `def GetPC()` is the largest). Until then this is the census.
	assert.equal(unbound.length, 52);
});

test("the upstream spellings behind the r2067–r2070 renames stay bound", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@grb/platform-node/compression");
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
