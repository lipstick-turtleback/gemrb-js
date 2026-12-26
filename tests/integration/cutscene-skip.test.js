// SPDX-License-Identifier: GPL-2.0-or-later
// Skipping the campaign's opening scene, played headlessly from the shipped files
// (packages/engine-docs/mechanics/scripting/cutscenes.md, "Enhanced Edition skipping").

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine, resetCommonTables } from "@gemrb-js/engine";
import { ScreenFlags } from "@gemrb-js/engine/core/GUI/GameControlDefs.js";
import { destroyInterface } from "@gemrb-js/engine/core/Interface.js";
import { getInstance, seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { devEntryRecipe } from "@gemrb-js/scenarios";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const skip = process.env.GRB_TEST_EE === "1" ? false : "set GRB_TEST_EE=1 to check against BG2:EE";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("BG2:EE: a skipped opening scene ends where the played one does", { skip }, async (t) => {
	let now = 1e6;
	seedInstance(1);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME, Width: 1366, Height: 768 },
		logger: quiet,
		getMilliseconds: () => now,
	});
	t.after(() => {
		seedInstance();
		getInstance();
		destroyInterface();
		resetCommonTables();
	});
	let seed = 5;
	const rand = () => {
		seed = (seed * 1103515245 + 12345) & 0x7fffffff;
		return seed / 0x7fffffff;
	};
	eng.armDevStart(devEntryRecipe(eng, { randomHero: true, rand, startArea: "AR0602" }));
	let entered = false;
	eng.guiHooks.enterGame = () => {
		entered = true;
	};
	for (let i = 0; i < 600 && !entered; i++) {
		eng.updatePregameLoop();
		await new Promise((resolve) => setImmediate(resolve));
	}
	const { game, control } = eng;
	control.setFrameSize(1366, 768);
	const spoken = [];
	eng.onDialogEvent = (event) => event.type === "line" && spoken.push(event.strRef);
	/** Run frames until `done` holds; answers how many it took. */
	const play = async (frames, done) => {
		for (let frame = 0; frame < frames; frame++) {
			if (done()) return frame;
			now += 34;
			eng.updateGameLoop();
			if (frame % 50 === 0) await new Promise((resolve) => setImmediate(resolve));
		}
		return assert.fail(`not reached in ${frames} frames`);
	};
	const inCutscene = () => Boolean(control.getScreenFlags() & (1 << ScreenFlags.Cutscene));
	const present = (name) =>
		game.getCurrentArea().actors.some((a) => a.scriptName.toLowerCase() === name);

	await play(200, () => control.cutSceneBreakable);
	await play(100, () => present("csjon"));
	assert.ok(inCutscene());
	assert.ok(control.breakCutScene());
	// played through, the scene takes about 2800 frames; the fade alone lasts two seconds (FADETIME-1)
	await play(200, () => spoken.length > 0);
	assert.deepEqual(spoken, [19752], "Imoen's first line");
	assert.equal(inCutscene(), false);
	assert.equal(present("csjon"), false, "Irenicus is gone");
	const imoen = game.getCurrentArea().actors.find((a) => a.scriptName === "Imoen");
	assert.ok(Math.hypot(imoen.Pos.x - 3677, imoen.Pos.y - 2868) < 40);
	assert.equal(game.getGlobal("BD_CUTSCENE_BREAKABLE", 0), 0);
	assert.equal(control.cutSceneBroken(), false);
});
