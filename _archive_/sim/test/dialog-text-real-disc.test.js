// End-to-end realism sweep for the dialog stack against the BG2 demo disc:
// every original .dlg in override/ must parse (core DLGImporter port) and
// every state trigger / transition condition / action blob must compile
// through the text-compiler against the disc's own TRIGGER.ids/ACTION.ids.
// A single "Can't compile" warning means the compiler or the IDS binding is
// wrong for real data, so the sweep also counts warnings through a logger
// wrap. Skipped unless GRB_TEST_DATA=1 (and the gitignored demo present).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import {
	buildScriptRegistry,
	compileTextActions,
	compileTextTrigger,
	createDlgLoader,
} from "@grb/sim";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("all demo override .dlg files parse and their script texts compile", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources } = await import("@grb/core");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME),
		{ gamePath: GAME },
		{ compression: nodeCompression },
	);
	// The demo ships the real GemRB-style hex prototype tables (0x4039 etc).
	const triggerIdsText = await scheduler.getText("TRIGGER", 0x03f0);
	const actionIdsText = await scheduler.getText("ACTION", 0x03f0);
	assert.ok(triggerIdsText && actionIdsText, "disc trigger/action ids must exist");
	const registry = buildScriptRegistry({ triggerIdsText, actionIdsText });

	// Count compiler warnings: per-line drops are warnings, not throws.
	const { mainLogger } = await import("@grb/core");
	const realWarning = mainLogger.warning.bind(mainLogger);
	const warnings = [];
	mainLogger.warning = (_tag, msg) => {
		if (typeof msg === "string" && msg.startsWith("Can't compile")) warnings.push(msg);
	};
	const loader = createDlgLoader(
		{ getBytes: (r, t) => scheduler.getBytes(r, t) },
		(await import("@grb/core")).TYPE_BY_EXT,
	);
	try {
		const override = path.join(GAME, "override");
		const names = (await readdir(override))
			.filter((f) => f.toLowerCase().endsWith(".dlg"))
			.map((f) => path.basename(f, ".dlg"));
		assert.ok(names.length >= 16, `expected demo dialogs, found ${names.length}`);
		let triggers = 0;
		let actions = 0;
		for (const name of names) {
			const dlg = await loader.load(name);
			assert.ok(dlg, `${name}: parsed`);
			assert.equal(dlg.order.length, dlg.states.length);
			for (const s of dlg.states) {
				if (s.triggerText === null) continue;
				assert.ok(compileTextTrigger(s.triggerText, registry), `${name} state trigger compiles`);
				triggers++;
			}
			for (const t of dlg.transitions) {
				if (t.conditionText !== null) {
					assert.ok(
						compileTextTrigger(t.conditionText, registry),
						`${name} ${t.textStrRef} cond compiles`,
					);
					triggers++;
				}
				if (t.actionText !== null) {
					assert.ok(compileTextActions(t.actionText, registry).length >= 0);
					actions++;
				}
			}
		}
		assert.ok(triggers > 50, `real dialog scripts should carry many triggers (got ${triggers})`);
		assert.ok(actions > 20, `real dialog scripts should carry actions (got ${actions})`);
		assert.deepEqual(warnings, [], "zero uncompilable lines across the demo corpus");
	} finally {
		mainLogger.warning = realWarning;
	}
});
