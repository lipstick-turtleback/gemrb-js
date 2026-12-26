// SPDX-License-Identifier: GPL-2.0-or-later
// r2108 — round 18 pins (audit: docs/engine/archive/audits/audit-round18-dialog-piles-triggers-2026-12-16.md).
//
//   LANEA-F1  a corrupt DLG threw out of the StartDialog action instead of leaving
//             `GetDialog()` null the way DialogHandler.cpp:55–66 does.
//   B-F2      `ConsolidateLoot` built the UseContainer action before merging the piles
//             (GUIScript.cpp:8000–8012 merges first and builds the action last).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseDlg } from "@gemrb-js/formats/plugins/DLGImporter/DLGImporter.js";
import { DialogHandler } from "../src/core/DialogHandler.js";
import { consolidateLoot } from "../src/plugins/GUIScript/GUIScript.js";

test("LANEA-F1: a corrupt DLG leaves the handler with no dialog, and says why", () => {
	// The importer still throws — that is its own contract for direct callers.
	assert.throws(() => parseDlg({ name: "BAD", bytes: Uint8Array.of(0, 1, 2) }));
	// DialogHandler.cpp:63–66 — a null dialog logs "Cannot start dialog" and returns false;
	// nothing propagates to the caller of the StartDialog action.
	const logged = [];
	const handler = new DialogHandler({
		game: {},
		loadDialog: () => null,
		runtime: { log: (level, msg) => logged.push([level, msg]), hasFeature: () => false },
	});
	const speaker = { getName: () => "SPK" };
	const target = { getName: () => "TGT" };
	assert.equal(handler.initDialog(speaker, target, "BADDlg"), false);
	assert.equal(handler.dlg, null);
	assert.ok(
		logged.some(([, msg]) => msg.includes("Cannot start dialog")),
		"the failure is logged (rule 12)",
	);
});

test("LANEA-F1 wiring: boot's dialog loader catches the importer's throw", () => {
	const boot = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	const loader = boot.match(/loadDialog: \(ref\) => \{[\s\S]{0,1200}?\n\t\t\t\},/);
	assert.ok(loader, "the dialog loader moved; re-derive this pin");
	assert.match(loader[0], /try \{\s*return importDialog\(/, "importDialog must be wrapped");
	assert.match(loader[0], /catch \(e\)/, "and the throw must be caught");
	assert.match(loader[0], /return null;/, "answering null is what InitDialog logs");
});

test("B-F2: ConsolidateLoot merges the visible piles before it builds the action", () => {
	const calls = [];
	const pile = { name: "PILE" };
	const map = {
		moveVisibleGroundPiles: (pos) => calls.push(["merge", pos]),
		getPile: (pos) => (calls.push(["getPile", pos]), pile),
		getScriptName: () => "AR0600",
	};
	const pc = { Pos: { x: 10, y: 20 }, commandActor: (a) => calls.push(["command", a]) };
	const gs = {
		getGame: () => ({ getFirstSelectedPC: () => pc, getCurrentArea: () => map }),
		setCurrentContainer: (who, what) => calls.push(["container", who, what]),
		generateAction: (name) => (calls.push(["action", name]), { name }),
	};
	assert.equal(consolidateLoot(gs), true);
	assert.deepEqual(
		calls.map((c) => c[0]),
		["merge", "getPile", "container", "action", "command"],
		"GUIScript.cpp:8000–8012: merge, GetPile, SetCurrentContainer, GenerateAction, CommandActor",
	);

	// A host that cannot resolve the action still consolidated the loot (the old order
	// returned before the merge).
	calls.length = 0;
	gs.generateAction = () => (calls.push(["action"]), null);
	assert.equal(consolidateLoot(gs), null, "the refusal is reported");
	assert.deepEqual(
		calls.map((c) => c[0]),
		["merge", "getPile", "container", "action"],
		"the piles were merged before the action was asked for",
	);
});
