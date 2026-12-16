// r2100 — JRNL-STALE-1: the journal is resolved through the Game at call time.
// Upstream reads `core->GetGame()->journal` on every use (Actions.cpp:3853–3869,
// DialogHandler.cpp:35–48) because Interface::LoadGame *replaces* the Game
// (`game = std::move(newGame)`, Interface.cpp:2519). The port keeps one Game and its
// `reset()` re-runs the constructor body, which builds a fresh `Journal` — so a Journal
// captured by the script runtime or the dialog handler at boot pointed at the previous
// game's book after any load: every AddJournalEntry / JournalEntryDone / SetQuestDone
// wrote into an orphan that no save ever exported.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { DialogHandler } from "../src/core/DialogHandler.js";
import { Game } from "../src/core/Game.js";
import { ScriptRuntime } from "../src/core/GameScript/GameScript.js";
import { journalActionLinks } from "../src/core/GameScript/JournalLinks.js";
import { Journal, JournalSection } from "../src/core/Journal.js";

/** The smallest Game that builds a real Journal (r1594's scene shape). */
function mkGame() {
	return new Game({
		hasFeature: () => false,
		getDictionary: (n, d) => d,
		gameData: { loadTable: () => null, exists: () => false },
		loadTable: () => null,
		displaymsg: null,
		getTokenDictionary: () => new Map(),
		setEventFlag: () => {},
	});
}

function mkRuntime(game, options = {}) {
	return new ScriptRuntime({
		triggers: {},
		actions: {},
		rand: () => 0,
		hasFeature: () => false,
		variables: { game },
		...options,
	});
}

test("r2100/JRNL-STALE-1: the runtime reads game.journal, not the one it was built with", () => {
	const game = mkGame();
	const runtime = mkRuntime(game);
	assert.equal(runtime.journal, game.journal, "resolved through the Game at call time");

	// What Game#reset() does on every campaign start and every save load.
	const before = game.journal;
	game.journal = new Journal(game);
	assert.notEqual(game.journal, before, "the reset really swaps the object");
	assert.equal(
		runtime.journal,
		game.journal,
		"after a load the runtime must follow the new Journal (JRNL-STALE-1)",
	);
});

test("r2100/JRNL-STALE-1: an action lands in the live journal after the swap", () => {
	const game = mkGame();
	const runtime = mkRuntime(game);
	const add = journalActionLinks.find(([name]) => name === "addjournalentry")[1];
	game.journal = new Journal(game);
	// the action table hands handlers the runtime as the context: `{ journal }` is the getter
	add(
		{},
		{ int0Parameter: 4242, int1Parameter: JournalSection.Unsolved, int2Parameter: 3 },
		{
			journal: runtime.journal,
		},
	);
	assert.equal(
		game.journal.findJournalEntry(4242)?.strRef,
		4242,
		"the entry is in the journal a save exports",
	);
	assert.equal(game.journal.getJournalCount(), 1);
});

test("r2100/JRNL-STALE-1: the dialog handler follows the Game too", () => {
	const game = mkGame();
	const runtime = mkRuntime(game);
	const handler = new DialogHandler({
		game,
		runtime,
		gameControl: null,
		loadDialog: () => null,
	});
	assert.equal(handler.journal, game.journal, "constructor time");
	game.journal = new Journal(game);
	assert.equal(handler.journal, game.journal, "after the reset swap");
});

test("r2100/JRNL-STALE-1: an explicitly injected journal still wins (test/host seam)", () => {
	const game = mkGame();
	const explicit = new Journal(game);
	const runtime = mkRuntime(game, { journal: explicit });
	game.journal = new Journal(game);
	assert.equal(runtime.journal, explicit, "the constructor argument is the override");
});
