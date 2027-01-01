// SPDX-License-Identifier: GPL-2.0-or-later
// Every script and every talk of a game is read as the engine reads it while playing: nothing may be misunderstood, and
// each command and condition must have its function. A command without one is skipped in the game, where nobody sees it.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { bootEngine, SClassID } from "@gemrb-js/engine";
import { importDialog } from "@gemrb-js/formats/plugins/DLGImporter/DLGImporter.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

/** The least number of scripts and talks, so that an empty list cannot pass. */
const GAMES = [
	["Icewind Dale Enhanced Edition", "GRB_TEST_IWDEE", 1300, 200],
	["Baldur's Gate Enhanced Edition", "GRB_TEST_EE", 1100, 1200],
	["Baldur's Gate II Enhanced Edition", "GRB_TEST_EE", 4300, 2800],
];
/** Only for several players at once, which neither GemRB nor the port has. */
const MULTIPLAYER = ["deathmatchpositionglobal"];

for (const [game, gate, fewestScripts, fewestTalks] of GAMES) {
	const skip =
		(process.env[gate] !== "1" && `set ${gate}=1 to use local game data`) ||
		(!existsSync(gameFolder(game)) && "the game is not here");
	test(`${game}: every script and talk is understood`, { skip }, async () => {
		const complaints = [];
		let reading = "";
		const complain = (...words) => {
			if (reading) complaints.push(`${reading}: ${words.join(" ")}`);
		};
		const quiet = () => {};
		const engine = await bootEngine({
			filesystem: new NodeFilesystem(gameFolder(game)),
			compression: nodeCompression,
			logger: {
				error: complain,
				warning: complain,
				once: complain,
				message: quiet,
				debug: quiet,
				getLevel: () => 5,
			},
		});
		const runtime = engine.scriptRuntime;
		const missing = new Set();
		const need = (functions, id, name) => {
			if (!functions[id] && !MULTIPLAYER.includes(name?.split("(")[0])) missing.add(name ?? id);
		};
		/** What a script or a talk asks and does. */
		const check = (condition, actions) => {
			for (const { triggerID } of condition?.triggers ?? [])
				need(runtime.triggers, triggerID, runtime.getTriggerName?.(triggerID));
			for (const action of actions ?? [])
				if (action) need(runtime.actions, action.actionID, runtime.getActionName(action.actionID));
		};
		let scripts = 0;
		let talks = 0;
		for (const { resRef, type } of engine.key.resources.values()) {
			if (type === SClassID.IE_BCS_CLASS_ID) {
				reading = `${resRef}.BCS`;
				const script = runtime.parser.readScript(runtime.readScriptStream(resRef, type));
				if (!script) continue;
				scripts++;
				for (const { condition, responseSet } of script.responseBlocks)
					check(
						condition,
						responseSet?.responses.flatMap(({ actions }) => actions),
					);
			} else if (type === SClassID.IE_DLG_CLASS_ID) {
				reading = `${resRef}.DLG`;
				const bytes = engine.scheduler.getBytesSync(resRef, type);
				if (!bytes) continue;
				const talk = importDialog({ bytes, name: resRef }, runtime);
				talks++;
				for (const state of talk.initialStates) {
					check(state.condition);
					for (const one of state.transitions) check(one?.condition, one?.actions);
				}
			}
		}
		assert.ok(scripts >= fewestScripts, `${scripts} scripts`);
		assert.ok(talks >= fewestTalks, `${talks} talks`);
		assert.deepEqual(complaints.slice(0, 20), []);
		assert.deepEqual([...missing], []);
	});
}
