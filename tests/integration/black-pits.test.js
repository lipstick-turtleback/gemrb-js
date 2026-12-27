// SPDX-License-Identifier: GPL-2.0-or-later
// The Black Pits, played headlessly from the shipped files: the tavern capture and the first arena
// fight (packages/engine-docs/mechanics/world/black-pits.md).

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine, IE, resetCommonTables } from "@gemrb-js/engine";
import { ProtagonistMode } from "@gemrb-js/engine/core/Game.js";
import { destroyInterface } from "@gemrb-js/engine/core/Interface.js";
import { IE_ANI } from "@gemrb-js/engine/core/Scriptable/Movable.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { getInstance, seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { devEntryRecipe } from "@gemrb-js/scenarios";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const skip = process.env.GRB_TEST_EE === "1" ? false : "set GRB_TEST_EE=1 to check against BG2:EE";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const DEAD = IE.STATE_DEAD;

test("BG2:EE: The Black Pits plays from a lost brawl to a won and a lost arena fight", {
	skip,
}, async (t) => {
	const lines = [];
	const writer = {
		level: 9,
		writeLogMessage: (message) => lines.push(String(message.message ?? message)),
		flush() {},
	};
	addLogWriter(writer);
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
		removeLogWriter(writer);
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
	eng.armDevStart(
		devEntryRecipe(eng, { randomHero: true, campaign: "blackpits", rand, startArea: "AR0602" }),
	);
	let entered = false;
	eng.guiHooks.enterGame = () => {
		entered = true;
	};
	for (let i = 0; i < 600 && !entered; i++) {
		eng.updatePregameLoop();
		await new Promise((resolve) => setImmediate(resolve));
	}
	const { game } = eng;
	const global = (name, value) =>
		value === undefined ? game.getGlobal(name, 0) : game.locals.set(name, value);
	eng.control.setFrameSize(1366, 768);
	eng.config.EdgeScrollOffset = -1e7;

	assert.equal(game.protagonistMode, ProtagonistMode.Team, "the hero's death is not the end");
	assert.equal(game.scriptedDefeatArea, "OH8000");

	const events = [];
	eng.onDialogEvent = (event) => events.push(event);
	/** Run frames until `done` holds; answers every conversation with its first reply. */
	const play = async (frames, done) => {
		for (let frame = 0; frame < frames; frame++) {
			now += 34;
			eng.updateGameLoop();
			if (frame % 50 === 0) await new Promise((resolve) => setImmediate(resolve));
			for (const event of events.splice(0)) {
				// without a reply to pick, the Continue button takes the transition the engine chose
				if (event.type === "options")
					eng.chooseDialogOption(event.options?.[0]?.index ?? eng.dictionary.get("DialogOption"));
				if (event.type === "continue") eng.continueDialog();
				if (event.type === "close" || event.type === "end-choice") eng.closeDialogChoice();
			}
			// nothing draws here, so the end of a falling animation is given by hand
			for (const actor of game.getCurrentArea().actors)
				if (actor.getStance() === IE_ANI.DIE) actor.setStance(IE_ANI.TWITCH);
			if (done()) return true;
		}
		return false;
	};
	const kill = (actors) => {
		for (const actor of actors) {
			actor.setBase(IE.IE_HITPOINTS, 0);
			actor.die(null);
		}
	};
	const isDead = (actor) => Boolean(actor.getStat(IE.IE_STATE_ID) & DEAD);

	// 1. the brawl: everybody falls, nobody stays dead, and the view follows them
	game.getMap("OH8000", true);
	assert.ok(await play(2500, () => global("OHB_BP2_CAPTURE") === 4), "the brawl starts");
	kill(game.pcs);
	assert.ok(await play(200, () => game.pcs.every(isDead)));
	assert.equal(game.everyoneDead(), true);
	assert.ok(await play(2500, () => game.currentArea === "OH8100"), "the party is carried off");
	assert.equal(game.protagonistMode, ProtagonistMode.Team, "a scripted defeat is no game over");
	assert.deepEqual(
		game.pcs.map((pc) => isDead(pc)),
		[false, false, false, false, false, false],
	);
	const voghiln = () => game.getCurrentArea().actors.find((a) => a.scriptName === "ohbvoghi");
	const talked = () => voghiln()?.locals.get("OHB_TALKED_VOGHI") ?? 0;
	assert.ok(await play(1200, () => talked() === 1), "Voghiln greets the living hero");
	await play(60, () => false);

	// 2. a won arena fight in which the hero fell: Dennaton talks to a survivor, then all are raised
	const fight = async () => {
		global("OHB_101", 1);
		global("OHB_ARENA", 1);
		global("OHB_START_BATTLE", 1);
		assert.ok(await play(2500, () => global("OHB_START_BATTLE") === 4), "the fight begins");
		return game.getCurrentArea().actors.filter((a) => /^OHBORC/i.test(a.scriptName));
	};
	const orcs = await fight();
	assert.equal(game.currentArea, "OH8200");
	assert.equal(orcs.length, 6);
	kill(orcs);
	kill([game.pcs[0]]);
	assert.ok(await play(2500, () => game.currentArea === "OH8100"), "the victory leads back");
	assert.ok(lines.some((line) => line.includes("answers for the fallen hero")));
	assert.equal(global("OHB_LAST_BATTLE"), 101, "the won fight is written down");
	assert.ok(await play(600, () => !isDead(game.pcs[0])));
	assert.equal(talked(), 1, "Voghiln remembers the talk across two saves of the area");

	// 3. a lost fight ends the game through OHBDEF01's own GameOver
	await play(300, () => false);
	await fight();
	assert.equal(game.scriptedDefeatArea, "OH8000");
	kill(game.pcs);
	assert.ok(await play(600, () => game.protagonistMode === ProtagonistMode.No), "game over");
	assert.ok(game.eventHandler, "DeathWindow ran and armed its own timer");
});
