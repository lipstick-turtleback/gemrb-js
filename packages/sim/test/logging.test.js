// Flight-recorder logging tests: the world-visible events that must always
// reach a MESSAGE-level log (variable writes, dialog start/end, area mount/
// eviction) vs. the per-tick chatter that must stay hidden below DEBUG
// (ticks, queued script actions, scheduler hits). Guards the level policy
// documented in decisions.md ("2026-11-07 — flight-recorder logging").
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { DLG_TR_FINAL, DLG_TR_TEXT, LOG_LEVEL, mainLogger } from "@grb/core";
import { CompiledScript, Game, openDialog, registerAction, Scriptable, TYPE } from "@grb/sim";

/**
 * Swap mainLogger's sink + level for the duration of fn, then restore —
 * the sim modules log through the singleton, so this is how tests listen.
 * @returns {Promise<string[]>} rendered log lines captured at `level` and below
 */
async function capture(level, fn) {
	const lines = [];
	const sink0 = mainLogger.sink;
	const level0 = mainLogger.getLevel();
	mainLogger.sink = (entry) => lines.push(entry.text);
	mainLogger.setLevel(level);
	try {
		await fn();
	} finally {
		mainLogger.sink = sink0;
		mainLogger.setLevel(level0);
	}
	return lines;
}

const owners = (lines, owner) => lines.filter((l) => l.includes(`[${owner}]`));

test("setVariable is a MESSAGE-level world-state event with old→new", async () => {
	const game = new Game();
	const lines = await capture(LOG_LEVEL.MESSAGE, () => {
		game.setVariable("quest", "GLOBAL", 1);
		game.setVariable("quest", "GLOBAL", 2);
	});
	const v = owners(lines, "Vars");
	assert.equal(v.length, 2);
	assert.match(v[0], /GLOBAL:QUEST = 1 \(was unset\)/);
	assert.match(v[1], /GLOBAL:QUEST = 2 \(was 1\)/);
});

test("world ticks are DEBUG-only chatter", async () => {
	const game = new Game();
	const loud = await capture(LOG_LEVEL.DEBUG, () => game.worldTick());
	assert.ok(owners(loud, "Engine").some((l) => /tick \d+ gameTime/.test(l)));
	const quiet = await capture(LOG_LEVEL.WARNING, () => game.worldTick());
	assert.deepEqual(owners(quiet, "Engine"), []);
});

test("a dialog freeze turns each tick into a frozen DEBUG line", async () => {
	const game = new Game();
	game.activeDialog = { ended: false, freezeScripts: true, resRef: "TESTDLG" };
	const lines = await capture(LOG_LEVEL.DEBUG, () => game.worldTick());
	assert.ok(owners(lines, "Engine").some((l) => /tick 1 frozen \(dialog TESTDLG/.test(l)));
	// gameTime must NOT have advanced (freeze skips advanceTime).
	assert.equal(game.gameTime, 0);
	game.activeDialog = null;
});

test("script action execution is traced at DEBUG, silent below", async () => {
	const registry = { actionsByName: new Map() };
	let ran = 0;
	registerAction(registry, "TestOp", () => {
		ran++;
		return 42;
	});
	const owner = new Scriptable({ type: TYPE.ACTOR, globalId: 500, scriptName: "ruler" });
	const lines = await capture(LOG_LEVEL.DEBUG, () => {
		assert.equal(registry.actionsByName.get("testop")({ action: { id: 999 }, owner }), 42);
	});
	assert.equal(ran, 1);
	assert.ok(owners(lines, "Action").some((l) => /exec TestOp on RULER/.test(l)));
	const quiet = await capture(LOG_LEVEL.WARNING, () => {
		registry.actionsByName.get("testop")({ action: { id: 999 }, owner });
	});
	assert.equal(ran, 2);
	assert.deepEqual(owners(quiet, "Action"), []);
});

test("a firing BCS rule logs rule-fired at DEBUG with the action count", async () => {
	const script = new CompiledScript({
		blocks: [
			{
				conditions: [{ triggers: [] }], // empty trigger list: TRUE
				responses: [{ weight: 1, actions: [{ id: 1 }, { id: 2 }] }],
			},
		],
	});
	const queued = [];
	const owner = new Scriptable({ type: TYPE.ACTOR, globalId: 501, scriptName: "mage" });
	owner.queueActions = (actions) => queued.push(...actions);
	const lines = await capture(LOG_LEVEL.DEBUG, () => script.update(owner, { world: {} }));
	assert.equal(queued.length, 2, "actions still queued");
	assert.ok(owners(lines, "Script").some((l) => /rule fired on MAGE.*queue 2 action/.test(l)));
});

/** Minimal TESTDLG: state 0 unselectable (no trigger), state 1 comment-only. */
function makeTinyDlg() {
	const transitions = [
		{
			flags: DLG_TR_TEXT | DLG_TR_FINAL,
			textStrRef: 220,
			journalStrRef: -1,
			triggerIndex: 0,
			actionIndex: 0,
			dialog: "",
			stateIndex: -1,
			conditionText: null,
			actionText: null,
		},
	];
	return {
		version: 104,
		flags: 1,
		states: [
			{ strRef: 100, firstTransition: 0, transitionsCount: 0, triggerIndex: 0, triggerText: null },
			{
				strRef: 102,
				firstTransition: 0,
				transitionsCount: 1,
				triggerIndex: 0,
				triggerText: "  // ready when you are\r\n",
			},
		],
		transitions,
		stateTriggers: [null, "  // ready when you are\r\n"],
		transitionTriggers: [null],
		actions: transitions.map((t) => t.actionText),
		order: [1, 0],
	};
}

function dialogHarness() {
	const game = new Game();
	game.tlk = { getString: async (s) => `tlk${s}` };
	game.dlgLoader = { load: async (r) => (r.toUpperCase() === "TESTDLG" ? makeTinyDlg() : null) };
	const speaker = new Scriptable({ type: TYPE.ACTOR, globalId: 999, scriptName: "player1" });
	const target = new Scriptable({ type: TYPE.ACTOR, globalId: 1000, scriptName: "npc" });
	target.dialogResRef = "testdlg"; // not a constructor field — set like the dialog tests do
	return { game, speaker, target };
}

test("dialog start and end are MESSAGE-level events; end fires once", async () => {
	const { game, speaker, target } = dialogHarness();
	let session;
	const lines = await capture(LOG_LEVEL.MESSAGE, async () => {
		session = await openDialog({ game, speaker, target });
	});
	const d = owners(lines, "Dialog");
	assert.ok(session, "dialog opened");
	assert.ok(d.some((l) => /testdlg started \(PLAYER1.*↔ NPC/.test(l)));
	const closed = await capture(LOG_LEVEL.MESSAGE, () => {
		session.end();
		session.end(); // repeat end must not re-fire the goodbye half of the log
	});
	assert.ok(owners(closed, "Dialog").some((l) => /testdlg ended \(PLAYER1.*↔ NPC/.test(l)));
	assert.equal(owners(closed, "Dialog").length, 1);
});

test("a missing DLG resource is a WARNING naming the target", async () => {
	const { game, speaker, target } = dialogHarness();
	target.dialogResRef = "nosuchdlg";
	let session;
	const lines = await capture(LOG_LEVEL.WARNING, async () => {
		session = await openDialog({ game, speaker, target });
	});
	assert.equal(session, null);
	assert.ok(
		owners(lines, "Dialog").some((l) => /nosuchdlg: dialog resource not found.*NPC/.test(l)),
	);
});
