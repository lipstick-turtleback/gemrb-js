// Dialog runtime tests: FindFirstState over the Order table (missing
// conditions are NOT selectable, comment-only blobs are TRUE),
// GetDialogOptions trigger filtering, the DialogChooseTransition path
// (journal → party line → queued actions → FINAL), external dialog
// redirects through findActorByDialogResRef, the StartDialogue name-dispatch
// entry point, and the createDlgLoader cache/failure behavior.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	DLG_TR_ACTION,
	DLG_TR_FINAL,
	DLG_TR_IMMEDIATE,
	DLG_TR_JOURNAL,
	DLG_TR_TEXT,
	DLG_TR_TRIGGER,
} from "@grb/core";
import { buildScriptRegistry, createDlgLoader, Game, openDialog, Scriptable, TYPE } from "@grb/sim";

const INVALID = 0xffffffff;

// Global's real opcode id (0x400F & 0x3fff = 15) and SetGlobal's — the same
// bindings the disc tables carry, so conditions/actions resolve by id.
const IDS = {
	triggerIdsText: ["0x400F Global(S:Name*,S:Area*,I:Value*)", "0x4023 True()"].join("\n"),
	actionIdsText: ["30 SetGlobal(S:Name*,S:Area*,I:Value*)"].join("\n"),
};

const TLK = {
	100: "A guarded greeting.",
	102: "Farewell then.",
	200: "Not for you.",
	201: "Tell me the rumors.",
	301: "I asked about rumors.",
	120: "The merchant nods.",
	220: "Fine goods.",
};

/** state record as parseDlg produces it (triggerText is the import-time blob). */
const st = ({
	strRef = 0,
	triggerText = null,
	firstTransition = 0,
	transitionsCount = 0,
} = {}) => ({
	strRef,
	firstTransition,
	transitionsCount,
	triggerIndex: 0,
	triggerText,
});

/** transition record as parseDlg produces it. */
const tr = ({
	flags = 0,
	textStrRef = INVALID,
	journalStrRef = INVALID,
	conditionText = null,
	actionText = null,
	dialog = "",
	stateIndex = INVALID,
} = {}) => ({
	flags,
	textStrRef,
	journalStrRef,
	triggerIndex: 0,
	actionIndex: 0,
	dialog,
	stateIndex,
	conditionText,
	actionText,
});

/**
 * Three-state dialog: state 0 has no trigger (NOT selectable in
 * FindFirstState), state 1 has a comment-only trigger (compiles to an
 * empty trigger list → TRUE) and two options — a locked one and a
 * journal/action option that advances to state 2, whose only option is
 * FINAL with a goodbye action.
 */
function makeDlg() {
	const transitions = [
		tr({
			flags: DLG_TR_TEXT | DLG_TR_TRIGGER,
			textStrRef: 200,
			conditionText: 'Global("Locked","GLOBAL",1)',
			stateIndex: 2,
		}),
		tr({
			flags: DLG_TR_TEXT | DLG_TR_JOURNAL | DLG_TR_ACTION,
			textStrRef: 201,
			journalStrRef: 301,
			actionText: 'SetGlobal("Chatted","GLOBAL",1)',
			stateIndex: 2,
		}),
		tr({
			flags: DLG_TR_TEXT | DLG_TR_FINAL | DLG_TR_ACTION,
			textStrRef: 220,
			actionText: 'SetGlobal("Bye","GLOBAL",1)',
		}),
	];
	return {
		version: 104,
		flags: 1,
		states: [
			st({ strRef: 100 }), // null condition: skipped by FindFirstState
			st({
				strRef: 100,
				triggerText: "  // ready when you are\r\n",
				firstTransition: 0,
				transitionsCount: 2,
			}),
			st({ strRef: 102, firstTransition: 2, transitionsCount: 1 }),
		],
		transitions,
		stateTriggers: [null, "  // ready when you are\r\n", null],
		transitionTriggers: [null, null, null],
		actions: transitions.map((t) => t.actionText),
		// GemRB Order: state 1 at slot 1, zero-filled elsewhere — slots 0/2
		// re-evaluate state 0 (skipped: null condition), so state 1 wins.
		order: [1, 0, 0],
	};
}

function makeGame() {
	const scriptRegistry = buildScriptRegistry(IDS);
	const game = new Game({ scriptRegistry, rng: () => 0 });
	game.tlk = { getString: async (s) => TLK[s] ?? null };
	game.dlgLoader = { load: async (r) => (r.toUpperCase() === "TESTDLG" ? makeDlg() : null) };
	const displays = [];
	game.onDisplayString = (ev) => displays.push(ev);
	const target = new Scriptable({ type: TYPE.ACTOR, globalId: 1000, scriptName: "farid" });
	target.dialogResRef = "testdlg";
	game.maps = [{ actors: [target], resref: "AR0000" }];
	const player = new Scriptable({ type: TYPE.ACTOR, globalId: 999, scriptName: "player1" });
	game.party = [player];
	return { game, target, player, displays };
}

/** Drain the target's action queue like the world tick would. */
function drain(target, n = 5) {
	for (let i = 0; i < n; i++) target.update({});
}

test("openDialog runs FindFirstState and displays the opening line", async () => {
	const { game, target, displays } = makeGame();
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "testdlg" });
	assert.ok(session, "dialog opened");
	// State 0 (null trigger) must NOT open; the comment-only state 1 must.
	assert.equal(session.stateIndex, 1);
	assert.equal(game.activeDialog, session);
	assert.deepEqual(
		displays.map((d) => [d.kind, d.strref, d.category]),
		[["speaker", 100, 4]],
	);
	assert.equal(target.lastTalker, game.party[0]);
	assert.equal(game.party[0].lastTalker, target);
});

test("options() filters by trigger condition and resolves TLK text", async () => {
	const { game, target } = makeGame();
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "" });
	assert.ok(session, "empty dialogRef falls back to the target's dialogResRef");
	const opts = await session.options();
	// The locked option (Global("Locked",…) false) is filtered out.
	assert.equal(opts.length, 1);
	assert.equal(opts[0].transition, 1); // raw transition index
	assert.equal(opts[0].text, "Tell me the rumors.");
	assert.equal(opts[0].final, false);
});

test("chooseOption: journal, party line, queued SetGlobal, then FINAL ends", async () => {
	const { game, target, displays } = makeGame();
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "TESTDLG" });
	await session.chooseOption(0);
	assert.deepEqual(
		displays.map((d) => [d.kind, d.strref]),
		[
			["speaker", 100],
			["journal", 301],
			["party", 201],
			["speaker", 102], // state 2 displayed on advance
		],
	);
	assert.equal(session.stateIndex, 2);
	assert.equal(target.actionQueue.length, 1, "SetGlobal queued on the target");
	drain(target);
	assert.equal(game.getVariable("chatted", "global"), 1);
	assert.equal(target.actionQueue.length, 0);

	const opts = await session.options();
	assert.equal(opts.length, 1);
	assert.equal(opts[0].final, true);
	const res = await session.chooseOption(0);
	assert.deepEqual(res, { ended: true });
	assert.equal(session.ended, true);
	assert.equal(game.activeDialog, null, "EndDialog detaches");
	drain(target);
	assert.equal(game.getVariable("bye", "global"), 1);
});

test("IMMEDIATE actions run before the dialog continues", async () => {
	const { game, target } = makeGame();
	const dlg = makeDlg();
	// Make option 0 an immediate SetGlobal (IE_DLG_TR_IMMEDIATE).
	dlg.transitions[1].flags |= DLG_TR_IMMEDIATE;
	game.dlgLoader = { load: async () => dlg };
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "X" });
	await session.chooseOption(0);
	// No manual drain: IMMEDIATE forced processActions right away.
	assert.equal(target.actionQueue.length, 0, "queue flushed by ImmediateEvent");
	assert.equal(game.getVariable("chatted", "global"), 1);
});

test("invalid option slot ends the dialog (GemRB no-valid-options path)", async () => {
	const { game, target } = makeGame();
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "TESTDLG" });
	const res = await session.chooseOption(9);
	assert.deepEqual(res, { ended: true });
	assert.equal(game.activeDialog, null);
});

test("bad action lines are dropped one at a time, the rest still queue", async () => {
	const { game, target } = makeGame();
	const dlg = makeDlg();
	dlg.transitions[1].actionText =
		'SetGlobal("Ok","GLOBAL",1)\r\nNotARealAction(42)\r\nSetGlobal("Also","GLOBAL",2)';
	game.dlgLoader = { load: async () => dlg };
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "X" });
	await session.chooseOption(0);
	assert.equal(target.actionQueue.length, 2, "only the unknown line was dropped");
	drain(target);
	assert.equal(game.getVariable("ok", "global"), 1);
	assert.equal(game.getVariable("also", "global"), 2);
});

test("external dialog link redirects to the actor owning the other .dlg", async () => {
	const { game, target } = makeGame();
	const merchant = new Scriptable({ type: TYPE.ACTOR, globalId: 1001, scriptName: "merchant" });
	merchant.dialogResRef = "shopdlg";
	game.maps[0].actors.push(merchant);
	const other = {
		version: 104,
		flags: 1,
		states: [
			st({ strRef: 999, triggerText: null }), // would be skipped by FindFirstState
			st({ strRef: 120, triggerText: "true", firstTransition: 0, transitionsCount: 1 }),
		],
		transitions: [tr({ flags: DLG_TR_TEXT, textStrRef: 220 })],
		stateTriggers: [],
		transitionTriggers: [],
		actions: [],
		order: [1, 0],
	};
	game.dlgLoader = {
		load: async (r) => (r === "TESTDLG" ? makeDlg() : r === "SHOPDLG" ? other : null),
	};
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "TESTDLG" });
	// Route state 2's continuation into the merchant's dialog.
	const dlg = session.dlg;
	dlg.transitions[2].flags &= ~DLG_TR_FINAL;
	dlg.transitions[2].dialog = "SHOPDLG";
	dlg.transitions[2].stateIndex = 1; // initialState: skip FindFirstState
	await session.chooseOption(0); // state 1 → 2
	const res = await session.chooseOption(0); // state 2's link → SHOPDLG
	assert.equal(res.redirectedTo, "SHOPDLG");
	assert.equal(session.ended, true, "old session closed");
	const active = game.activeDialog;
	assert.equal(active.target, merchant, "talk is now with the merchant");
	assert.equal(active.stateIndex, 1, "initialState honored over FindFirstState");
	assert.equal(await active.currentText(), "The merchant nods.");
});

test("redirect to a missing dialog actor warns and ends", async () => {
	const { game, target } = makeGame();
	const dlg = makeDlg();
	dlg.transitions[2].flags &= ~DLG_TR_FINAL;
	dlg.transitions[2].dialog = "NOBODY";
	game.dlgLoader = { load: async () => dlg };
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "X" });
	await session.chooseOption(0); // state 1 → 2 (action trans, no FINAL)
	const res = await session.chooseOption(0); // state 2 → dialog NOBODY
	assert.deepEqual(res, { ended: true });
	assert.equal(game.activeDialog, null);
});

test("openDialog fails on missing resource or no resolvable target dialog", async () => {
	const { game, target } = makeGame();
	assert.equal(await openDialog({ game, speaker: null, target, dialogRef: "MISSING" }), null);
	target.dialogResRef = "";
	const t2 = new Scriptable({ type: TYPE.ACTOR, globalId: 1002 });
	assert.equal(await openDialog({ game, speaker: null, target: t2, dialogRef: "" }), null);
});

test("StartDialogue action opens the target's own dialog by name dispatch", async () => {
	const { game, target } = makeGame();
	const owner = new Scriptable({ type: TYPE.ACTOR, globalId: 900, scriptName: "ar0000" });
	// registerDialogActions wired it into the registry (buildScriptRegistry).
	const start = game.scriptRegistry.actionsByName.get("startdialogue");
	assert.equal(typeof start, "function");
	const res = start({ action: { objects: [{ name: "farid" }], str0: "" }, owner, world: game });
	assert.equal(res, "done", "fire-and-forget like GemRB's AddAction");
	// openDialog is async inside the handler; let microtasks/timers settle.
	for (let i = 0; i < 5 && !game.activeDialog; i++) await new Promise((r) => setTimeout(r, 0));
	assert.ok(game.activeDialog, "dialog opened by the StartDialogue action");
	assert.equal(game.activeDialog.target, target);
	assert.equal(game.activeDialog.speaker, game.party[0], "first party member speaks");
	assert.equal(game.activeDialog.resRef, "testdlg"); // trimmed, not upper-cased
});

test("createDlgLoader parses bytes once, returns null on failure, caches", async () => {
	// Minimal valid v1.0 DLG image (zero counts).
	const bytes = new Uint8Array(48);
	for (let i = 0; i < 8; i++) bytes[i] = Buffer.from("DLG V1.0", "latin1")[i];
	let reads = 0;
	const scheduler = {
		getBytes: async (r) => {
			reads++;
			if (r === "BROKEN") throw new Error("boom");
			if (r === "EMPTY") return null;
			return bytes;
		},
	};
	const loader = createDlgLoader(scheduler, { dlg: 1011 });
	const ok = await loader.load("testdlg");
	assert.ok(ok && ok.version === 100, "zero-count header parses as an empty v1.0 dialog");
	assert.equal(loader.peek("TestDlg"), ok, "cache keyed upper-case");
	assert.equal(await loader.load("TESTDLG"), ok);
	assert.equal(reads, 1, "second load served from cache");
	assert.equal(await loader.load("BROKEN"), null);
	assert.equal(await loader.load("EMPTY"), null);
	assert.equal(await loader.exists("TESTDLG"), true);
	assert.equal(await loader.exists("EMPTY"), false);
});
