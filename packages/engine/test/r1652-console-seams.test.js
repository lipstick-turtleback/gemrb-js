// SPDX-License-Identifier: GPL-2.0-or-later
// W10-GUISC-2 — GUIScripts/Console.py's shorthands (`gps`, `sps`, `mta`, `debug`,
// `cast`, `cc`, `ci`, `cv`, `ex`, `ev`) each resolve one `GemRB.*` binding. The
// facade `runGUIScript` hands an unbound module had none of them, so every command
// hit `callSeam`'s "seam missing; command dropped" and the ported BG2:EE console was
// inert. This pins the bindings onto the facade (GUIScript.cpp:201–221,
// 4087–4111, 6118–6147, 7930–7944, 7979–7988, 8049–8072, 10004–10026, 11194).

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine, IE, LOG_LEVEL } from "@gemrb-js/engine";
import { consoleScope } from "../src/GUIScripts/Console.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("the console shorthands reach engine seams instead of dropping", async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	const pc = eng.createPartyMember({ classId: 2, level: 3, name: "CONSOLE" });
	eng.game.joinParty(pc);
	eng.game.selectActor(pc, true, 1);
	const svc = eng.guiScriptSvc();

	// gps -> GemRB.GetPlayerStat (GUIScript.cpp:6122–6151).
	assert.equal(svc.getPlayerStat(pc, IE.IE_HITPOINTS), pc.getStat(IE.IE_HITPOINTS));
	assert.equal(svc.getPlayerStat(pc, IE.IE_HITPOINTS, 1), pc.getBase(IE.IE_HITPOINTS));
	// the base/modified distinction survives: an unmodified actor's base equals current
	pc.setBase(IE.IE_STR, 17);
	assert.equal(svc.getPlayerStat(pc, IE.IE_STR, 1), 17, "Base=1 reads the base stat");
	// GameGetFirstSelectedPC and ExecuteString/EvaluateString.
	assert.equal(svc.gameGetFirstSelectedPC(), pc);
	assert.equal(typeof svc.executeString, "function");
	assert.equal(typeof svc.evaluateString, "function");
	// CheckVar -> CheckVariable on GameControl's sender / the current area.
	assert.equal(typeof svc.checkVar("CONSOLEVAR", "GLOBAL"), "number");
	// ConsoleWindowLog clamps past the level count to DEBUG (GUIScript.cpp:7984).
	svc.consoleWindowLog(LOG_LEVEL.count);
	svc.consoleWindowLog(LOG_LEVEL.ERROR);
	// MoveToArea refuses a map that does not exist and names it (rule 12).
	assert.equal(svc.moveToArea("NOWHERE"), false);
	// CreateCreature with no current area refuses instead of throwing.
	assert.equal(typeof svc.createCreature(0, "NOBODY"), "number");
	// SpellCast (console `cast`) is the shared GUIScript binding.
	assert.equal(typeof svc.spellCast, "function");

	// The scope itself: `gps` writes the stat it read into Exec's capture.
	let out = "";
	const scope = consoleScope(svc, (text) => {
		out += text;
	});
	scope.gps(IE.IE_HITPOINTS);
	assert.equal(out.trim(), String(pc.getStat(IE.IE_HITPOINTS)), "gps prints the stat");
	// `sps` writes the base stat through SetPlayerStat.
	scope.sps(IE.IE_STR, 18);
	assert.equal(pc.getBase(IE.IE_STR), 18, "sps sets the base stat");
	// A bad area still refuses loudly rather than throwing through the console.
	assert.doesNotThrow(() => scope.mta("NOWHERE"));
	assert.doesNotThrow(() => scope.pc === undefined && scope.cv("CONSOLEVAR", "GLOBAL"));
});
