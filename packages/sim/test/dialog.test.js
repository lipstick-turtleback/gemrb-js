// Dialog runtime tests: FindFirstState over the Order table (missing
// conditions are NOT selectable, comment-only blobs are TRUE),
// GetDialogOptions trigger filtering, the DialogChooseTransition path
// (journal → party line → queued actions → FINAL), external dialog
// redirects (area owner + interdia.2da banter fallback), the StartDialogue
// name-dispatch entry point, and the dialog/table loader cache behavior.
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
	DLG_TR_UNSOLVED,
} from "@grb/core";
import {
	buildScriptRegistry,
	createDlgLoader,
	createTableLoader,
	evaluateTrigger,
	Game,
	JOURNAL_SECTION_UNSOLVED,
	openDialog,
	Scriptable,
	TRIGGER_WASINDIALOG,
	TYPE,
} from "@grb/sim";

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
		displays.map((d) => [d.kind, d.strref]),
		[["speaker", 100]],
	);
	// objects.LastTalker holds globalIds (DialogHandler.cpp:80–81).
	assert.equal(target.lastTalker, game.party[0].globalId);
	assert.equal(game.party[0].lastTalker, target.globalId);
});

test("DialogInterrupt suppresses the CRE greeting and allows the conversation", async () => {
	const { game, player, target, displays } = makeGame();
	target.verbalRefs = { 0: 120, 62: 102 };
	game.subtitles = true;
	game.tlk.getEntry = async () => ({ flags: 2, soundRef: "greeting" });
	const sounds = [];
	game.onPlaySound = (sound) => sounds.push(sound);
	const toggle = (value) => {
		target.queueActions([{ name: "dialoginterrupt", int0: value }], game);
		drain(target);
	};
	toggle(0);
	const muted = await openDialog({ game, speaker: player, target, talkCount: true });
	assert.ok(muted);
	assert.deepEqual(
		displays.map((event) => event.strref),
		[100],
	);
	assert.deepEqual(sounds, []);
	muted.end();
	toggle(1);
	const voiced = await openDialog({ game, speaker: player, target, talkCount: true });
	assert.ok(voiced);
	assert.deepEqual(
		displays.map((event) => event.strref),
		[100, 102, 100],
	);
	assert.deepEqual(sounds, [{ resref: "greeting", speech: true }]);
});

test("end() runs LeftDialog for both sides (DialogHandler.cpp:148–151)", async () => {
	const { game, target } = makeGame();
	const pc = game.party[0];
	const session = await openDialog({ game, speaker: pc, target, dialogRef: "testdlg" });
	assert.ok(session);
	session.end();
	// Scriptable::LeftDialog (Scriptable.cpp:577–580) stores the event;
	// addTrigger also forces the script pass that will read it.
	for (const actor of [pc, target]) {
		assert.deepEqual(
			actor.triggers.at(-1),
			{ id: TRIGGER_WASINDIALOG, param1: 0, param2: 0 },
			`${actor.scriptName} stored trigger_wasindialog`,
		);
	}
	// The WasInDialog handler (Triggers.cpp:849) reads the stored entry back
	// until a fired pass clears it (Scriptable.cpp:361).
	const wasInDialog = { id: -1, name: "wasindialog" };
	assert.equal(evaluateTrigger(wasInDialog, pc, game), 1);
	pc.clearTriggers();
	assert.equal(evaluateTrigger(wasInDialog, pc, game), 0);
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
	// Engine-side record (Game::AddJournalEntry port): no UNSOLVED/SOLVED
	// bits → sectionMap[0] = UserBit, the BG2 "journal" tab
	// (DialogHandler.cpp:29–31); group 0 from the flags' high word.
	assert.deepEqual(game.journal, [
		{ strRef: 301, gameTime: game.gameTime, chapter: 0, section: 4, group: 0 },
	]);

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

test("journal transition flags pick section and quest group (DialogHandler.cpp:38–47)", async () => {
	const { game, target } = makeGame();
	const dlg = makeDlg();
	// IE_DLG_UNSOLVED | quest group 7 in the flags' high word.
	dlg.transitions[1].flags |= DLG_TR_UNSOLVED | (7 << 16);
	game.dlgLoader = { load: async () => dlg };
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "X" });
	await session.chooseOption(0);
	assert.deepEqual(
		game.journal.map((e) => [e.strRef, e.section, e.group]),
		[[301, JOURNAL_SECTION_UNSOLVED, 7]],
	);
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

// interdia.2da banter fallback (FindBanter, DialogHandler.cpp:180–194): a
// redirect resref nobody owns can still resolve through the table, which
// maps FILE → owning actor's script name.
const BANTER_TABLE = ["2DA V2.0", "", "\tFILE", "brj\tBRUBANT"].join("\r\n");

test("redirect falls back to interdia.2da's banter owner", async () => {
	const { game, target } = makeGame();
	const banter = new Scriptable({ type: TYPE.ACTOR, globalId: 1002, scriptName: "brj" });
	game.maps[0].actors.push(banter); // no dialogResRef — banter owns it via table
	const banterDlg = {
		version: 104,
		flags: 1,
		states: [st({ strRef: 121, triggerText: "true", firstTransition: 0, transitionsCount: 1 })],
		transitions: [tr({ flags: DLG_TR_TEXT, textStrRef: 230 })],
		stateTriggers: [],
		transitionTriggers: [],
		actions: [],
		order: [0],
	};
	const dlg = makeDlg();
	dlg.transitions[2].flags &= ~DLG_TR_FINAL;
	dlg.transitions[2].dialog = "BRUBANT";
	game.dlgLoader = {
		load: async (r) => (r === "TESTDLG" ? dlg : r === "BRUBANT" ? banterDlg : null),
	};
	game.tableLoader = createTableLoader(
		{ getText: async (r, t) => (r === "INTERDIA" && t === 0x03f4 ? BANTER_TABLE : null) },
		{ "2da": 0x03f4 },
	);
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "TESTDLG" });
	await session.chooseOption(0); // state 1 → 2
	const res = await session.chooseOption(0); // state 2 → banter dialog
	assert.deepEqual(res, { ended: false, redirectedTo: "BRUBANT" });
	assert.equal(game.activeDialog.resRef, "BRUBANT");
	assert.equal(game.activeDialog.target, banter);
});

test("banter table miss still ends the redirect (no owner anywhere)", async () => {
	const { game, target } = makeGame();
	const dlg = makeDlg();
	dlg.transitions[2].flags &= ~DLG_TR_FINAL;
	dlg.transitions[2].dialog = "NOBODY";
	game.dlgLoader = { load: async () => dlg };
	game.tableLoader = createTableLoader({ getText: async () => BANTER_TABLE }, { "2da": 0x03f4 });
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "X" });
	await session.chooseOption(0);
	const res = await session.chooseOption(0);
	assert.deepEqual(res, { ended: true });
	assert.equal(game.activeDialog, null);
});

test("createTableLoader caches parses and nulls, survives scheduler errors", async () => {
	const calls = [];
	const scheduler = {
		getText: async (r) => {
			calls.push(r);
			if (r === "BOOM") throw new Error("boom");
			return r === "INTERDIA" ? BANTER_TABLE : null;
		},
	};
	const loader = createTableLoader(scheduler, { "2da": 0x03f4 });
	const t = await loader.load("interdia");
	assert.deepEqual(t.rowNames, ["BRJ"], "parse2da uppercases row names");
	assert.equal(t.findRowByColumn("FILE", "brubant"), 0);
	assert.equal(await loader.load("INTERDIA"), t); // cache hit, same object
	assert.equal(await loader.load("missing"), null);
	assert.equal(await loader.load("boom"), null);
	assert.equal(calls.filter((c) => c === "INTERDIA").length, 1, "parsed once");
	assert.equal(loader.peek("missing"), null);
});

test("openDialog fails on missing resource or no resolvable target dialog", async () => {
	const { game, target } = makeGame();
	assert.equal(await openDialog({ game, speaker: null, target, dialogRef: "MISSING" }), null);
	target.dialogResRef = "";
	const t2 = new Scriptable({ type: TYPE.ACTOR, globalId: 1002 });
	assert.equal(await openDialog({ game, speaker: null, target: t2, dialogRef: "" }), null);
});

test("StartDialogueNoSet from the NPC swaps onto the protagonist's view", async () => {
	const { game, target, player } = makeGame();
	// ROUND-59 law: the BD-law binding (Actions.cpp:2317
	// BD_TALKCOUNT|BD_SOURCE — no CHECKDIST/INTERRUPT/TARGET flags) is
	// the ONLY registration; the old naive startdialogue* overrides were
	// deleted (EndDialogue alone rides the executor's name fallback).
	const start = game.scriptRegistry.actionsByName.get("startdialoguenoset");
	assert.equal(typeof start, "function");
	// The real greeting shape: the NPC's script fires the action with
	// object operand LeaderOf (OBJECT.ids id 2). GemRB resolves LeaderOf
	// as the subject's objects.LastFollowed globalId in the subject's
	// current area (Objects.cpp:408–421; "gemrb extension",
	// Scriptable.h:223) — set only by follow-action scripts
	// (Actions.cpp:7156/7178/7215/7249, Actor::SetLeader Actor.cpp:8156;
	// JoinParty never sets it). A plain town NPC has LastFollowed unset →
	// Nothing → BeginDialog's null-target release: exactly why real GemRB
	// never runs these NPC↔NPC greetings.
	assert.equal(
		game.resolveObject({ fields: [2] }, target),
		null,
		"LeaderOf(unfollowed) = Nothing (Objects.cpp:416)",
	);
	assert.equal(
		start({
			action: { id: 198, objects: [{ fields: [2] }], str0: "" },
			owner: target,
			world: game,
		}),
		"done",
	);
	await new Promise((r) => setTimeout(r, 0));
	assert.equal(game.activeDialog, null, "unfollowed NPC's LeaderOf greeting stays dead");
	// Make farid actually follow the protagonist (the law's precondition).
	target.lastFollowed = player.globalId;
	game.maps[0].actors.push(player);
	const res = start({
		action: { id: 198, objects: [{ fields: [2] }], str0: "" },
		owner: target,
		world: game,
	});
	assert.equal(res, "done", "fire-and-forget like GemRB's AddAction");
	// openDialog is async inside the handler; let microtasks/timers settle.
	for (let i = 0; i < 5 && !game.activeDialog; i++) await new Promise((r) => setTimeout(r, 0));
	assert.ok(game.activeDialog, "dialog opened by the StartDialogueNoSet action");
	// Swap (GSUtils.cpp:1162–1166): listener === protagonist → the UI
	// speaker is the party member…
	assert.equal(game.activeDialog.target, target);
	assert.equal(game.activeDialog.speaker, player, "first party member speaks");
	// …while the *file* stays the pre-swap Sender's — farid's own CRE
	// dialog (BD_SOURCE, GSUtils.cpp:1232–1238).
	assert.equal(game.activeDialog.resRef, "testdlg"); // trimmed, not upper-cased
	assert.equal(target.talkCount, 1, "BD_TALKCOUNT lands on the NPC (DialogHandler.cpp:233–241)");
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

// ——— GetDialogOptions auto continue/end (DialogHandler.cpp:195–226) ———

/**
 * BG2-structured dialog: state 0 = textless transition at slot 0 (the
 * BG2 "exit dialogue" / continue transition) with two text options above
 * it; state 1 is the farewell.
 */
function makeAutoDlg({ final = false } = {}) {
	return {
		version: 104,
		flags: 0x7, // opt out of DF_FREEZE_SCRIPTS so worldTick stays live here
		states: [
			st({ strRef: 120, triggerText: "True()", firstTransition: 0, transitionsCount: 3 }),
			st({ strRef: 102 }),
		],
		transitions: [
			tr({ flags: final ? DLG_TR_FINAL : 0, stateIndex: 1 }), // textless → auto
			tr({ flags: DLG_TR_TEXT, textStrRef: 200, stateIndex: 1 }),
			tr({ flags: DLG_TR_TEXT, textStrRef: 201, stateIndex: 1 }),
		],
		stateTriggers: ["True()", null],
		transitionTriggers: [],
		actions: [],
		order: [0, 0],
	};
}

const autoGame = (dlg) => {
	const g = makeGame();
	g.game.dlgLoader = { load: async () => dlg };
	return g;
};

test("textless top transition is the auto continue option, options sit above it", async () => {
	const { game, target } = autoGame(makeAutoDlg());
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "X" });
	assert.deepEqual(session.autoOption(), {
		slot: 0,
		transition: 0,
		kind: "continue",
		final: false,
	});
	const opts = await session.options();
	assert.deepEqual(
		opts.map((o) => o.text),
		["Not for you.", "Tell me the rumors."],
	);
	// Picking the auto transition advances like any other DialogChoose.
	assert.deepEqual(await session.chooseOption(0), { ended: false, stateIndex: 1 });
	assert.equal(session.stateIndex, 1);
});

test("FINAL textless transition is the end-dialogue option", async () => {
	const { game, target } = autoGame(makeAutoDlg({ final: true }));
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "X" });
	assert.deepEqual(session.autoOption(), { slot: 0, transition: 0, kind: "end", final: true });
	assert.equal((await session.options()).length, 2);
	assert.deepEqual(await session.chooseOption(0), { ended: true });
	assert.equal(game.activeDialog, null);
});

test("descending scan hides text options below the textless barrier", async () => {
	const dlg = makeAutoDlg();
	// slot 0 text A, slot 1 textless continue, slot 2 text B: only B shows.
	dlg.transitions[0].flags = DLG_TR_TEXT;
	dlg.transitions[0].textStrRef = 220;
	dlg.transitions[1].flags = 0; // textless barrier at slot 1
	dlg.transitions[1].textStrRef = INVALID; // as parseDlg invalidates without DLG_TR_TEXT
	dlg.transitions[2].flags = DLG_TR_TEXT;
	dlg.transitions[2].textStrRef = 200;
	const { game, target } = autoGame(dlg);
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "X" });
	assert.deepEqual(session.autoOption(), {
		slot: 1,
		transition: 1,
		kind: "continue",
		final: false,
	});
	const opts = await session.options();
	assert.deepEqual(
		opts.map((o) => o.text),
		["Not for you."],
	);
});

test("DLG header pause bits drive DF_FREEZE_SCRIPTS (DialogHandler.cpp:118–124)", async () => {
	const { game, target } = makeGame(); // makeDlg's flags: 1 → pause bit 0 set → no freeze
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "TESTDLG" });
	assert.equal(session.freezeScripts, false);
	session.end();
	const dlg = makeDlg();
	dlg.flags = 0; // all three pause bits clear → the conversation freezes scripts
	game.dlgLoader = { load: async () => dlg };
	const frozen = await openDialog({ game, speaker: game.party[0], target, dialogRef: "X" });
	assert.equal(frozen.freezeScripts, true);
	assert.equal(frozen.ended, false);
	frozen.end();
	assert.equal(frozen.ended, true);
});

test("worldTick freezes while a non-pausing dialog is open (DF_FREEZE_SCRIPTS)", async () => {
	const { game, target } = makeGame();
	const dlg = makeDlg();
	dlg.flags = 0; // freeze
	game.dlgLoader = { load: async () => dlg };
	// makeGame's stub map only carries actors; worldTick also wants update*.
	const noop = () => {};
	game.maps = [
		{
			actors: [target],
			resref: "AR0000",
			updateFog: noop,
			updateEffects: noop,
			updateProjectiles: noop,
			updateScripts: noop,
		},
	];
	const before = game.gameTime;
	await game.advanceTicks(2);
	assert.equal(game.gameTime, before + 2, "no dialog: time flows");
	const session = await openDialog({ game, speaker: game.party[0], target, dialogRef: "X" });
	await game.advanceTicks(3);
	assert.equal(game.gameTime, before + 2, "dialog open: no time, no scripts");
	session.end();
	await game.advanceTicks(2);
	assert.equal(game.gameTime, before + 4, "unfrozen after EndDialog");
});
