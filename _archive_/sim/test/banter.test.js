// Banter + area-comment timer tests — the demo disc ships none of the five
// tables this subsystem needs (measured; docs/engine/specs/banter.md "Demo
// data reality"), so every case drives synthetic tables through the ported
// law: frequency/probability gates, the SPECIALPROBABILITY repeat guard, the
// ring scan with its exportable/dead skips, the INTERACT.2DA cell mapping,
// verbal-constant slot picking, vcremap, BD_INTERACT BeginDialog aborts, the
// 16 % area comment with its night variant, and the tick-order integration.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { parse2da } from "@grb/core";
import {
	actorInteract,
	areaCommentTick,
	beginBanter,
	buildScriptRegistry,
	checkBored,
	checkInteract,
	checkPartyBanter,
	Game,
	I_COMPL_RESP,
	I_COMPLIMENT,
	I_DIALOG,
	I_INSULT,
	I_INSULT_RESP,
	I_NONE,
	I_SPECIAL,
	isDay,
	MC_EXPORTABLE,
	Scriptable,
	STATE_CANTLISTEN,
	TYPE,
	VERBAL,
	verbalConstant,
} from "@grb/sim";

import { STAT } from "../src/stats.js";

const IDS = {
	triggerIdsText: "",
	actionIdsText: [
		"0 BanterBlockFlag(I:flag*)",
		"1 BanterBlockTime(I:time*)",
		"2 Interact(O:Object*)",
	].join("\n"),
};

const parse = (name, text) => parse2da(text, name);

const BANTTIMING = (frequency = 1, probability = 100, specialProbability = 50) =>
	parse(
		"banttimg",
		`2DA V2.0

	VALUE
FREQUENCY	${frequency}
PROBABILITY	${probability}
SPECIALPROBABILITY	${specialProbability}`,
	);

const COMMENT = (rows) =>
	parse(
		"comment",
		`2DA V2.0

	MASK	VC	NIGHT
${rows.map(([mask, vc, night], i) => `${i}	${mask}	${vc}	${night}`).join("\n")}`,
	);

/**
 * Build a headless game with speakable party members. `interact` is the
 * INTERACT.2DA cell grid: { talker: { target: cell } }.
 */
function setup({
	rng = () => 0,
	party = ["PC1", "PC2"],
	interact = { PC1: { PC2: "c" } },
	interdia = null,
	comment = null,
	vcremap = null,
	frequency = 1,
	probability = 100,
	specialProbability = 50,
} = {}) {
	const game = new Game({ rng });
	game.subtitles = true;
	const first = interact[Object.keys(interact)[0]];
	game.banterTables = {
		banttimg: BANTTIMING(frequency, probability, specialProbability),
		// The defaultValue line is "*" — forced by upstream: QueryField maps
		// a literal `*` cell to the default (2DAImporter.cpp:110–112), so
		// CheckInteract's `case '*'` (Actor.cpp:3666) is only reachable in
		// BG2 data when the default itself is "*". Unlisted pairs therefore
		// answer I_DIALOG too (BeginDialog's BD_NOEMPTY aborts them).
		interact: parse(
			"interact",
			`2DA V2.0
*
	${Object.keys(first).join("\t")}
${Object.entries(interact)
	.map(([talker, cols]) => `${talker}\t${Object.values(cols).join("\t")}`)
	.join("\n")}`,
		),
		comment,
		interdia,
		vcremap,
	};
	const displays = [];
	game.onDisplayString = (ev) => displays.push(ev);
	const pcs = party.map(
		(name, i) =>
			new Scriptable({
				type: TYPE.ACTOR,
				globalId: 100 + i,
				scriptName: name,
			}),
	);
	// slot 44/47 = the talker, 55/58 = the answerer; 21–25 for area comments
	for (const [i, pc] of pcs.entries()) {
		pc.verbalRefs = {
			[VERBAL.INSULT]: 1440 + i,
			[VERBAL.COMPLIMENT]: 1470 + i,
			[VERBAL.SPECIAL]: 1500 + i,
			[VERBAL.RESP2_INSULT]: 1580 + i,
			[VERBAL.RESP2_COMPLIMENT]: 1550 + i,
			[VERBAL.AREA_FOREST]: 2100 + i,
			[VERBAL.AREA_CITY]: 2200 + i,
			[VERBAL.AREA_DUNGEON]: 2300 + i,
			[VERBAL.AREA_DAY]: 2400 + i,
			[VERBAL.AREA_NIGHT]: 2500 + i,
		};
	}
	game.party = pcs;
	return { game, pcs, displays };
}

const strrefs = (displays) => displays.map((d) => d.strref);

/* ------------------------------------------------------------------ *
 * checkInteract — INTERACT.2DA cell mapping (Actor.cpp:3661–3699).    *
 * ------------------------------------------------------------------ */

test("checkInteract maps every documented BG2 cell", () => {
	const { game } = setup({
		interact: { PC1: { PC2: "i", PC3: "c", PC4: "s", PC5: "*", PC6: "I", PC7: "C", PC8: "@" } },
	});
	const t = game.banterTables.interact;
	const g = { banterTables: { interact: t } };
	assert.equal(checkInteract(g, "pc1", "PC2"), I_INSULT, "lowercase row name");
	assert.equal(checkInteract(g, "PC1", "PC3"), I_COMPLIMENT);
	assert.equal(checkInteract(g, "PC1", "PC4"), I_SPECIAL);
	assert.equal(checkInteract(g, "PC1", "PC5"), I_DIALOG);
	assert.equal(checkInteract(g, "PC1", "PC6"), I_INSULT_RESP);
	assert.equal(checkInteract(g, "PC1", "PC7"), I_COMPL_RESP);
	assert.equal(checkInteract(g, "PC1", "PC8"), I_NONE, "unrecognized cell");
	assert.equal(checkInteract(g, "PC2", "PC1"), I_DIALOG, "unlisted pair falls to the default *");
});

/* ------------------------------------------------------------------ *
 * checkPartyBanter — Game.cpp:2496–2543 gates.                        *
 * ------------------------------------------------------------------ */

test("banter fires the compliment + response pair", () => {
	const { game, pcs, displays } = setup();
	assert.equal(checkPartyBanter(game), true);
	// rng ()=>0 → offset 1 → originator PC1, partner PC2; 'c' cell:
	// PC1 says slot 47 (1470), PC2 answers slot 55 (1551).
	assert.deepEqual(strrefs(displays), [1470, 1551]);
	assert.equal(game.banterState.prevOriginator, pcs[0]);
	assert.ok(
		displays.every((d) => (d.flags & 4) !== 0),
		"DS_CONSOLE echo with subtitles on",
	);
});

test("banter fires the insult + response pair", () => {
	const { game, displays } = setup({ interact: { PC1: { PC2: "i" } } });
	assert.equal(checkPartyBanter(game), true);
	assert.deepEqual(strrefs(displays), [1440, 1581]); // 44 then 58
});

test("frequency gate: no roll when gameTime is not a multiple", () => {
	const { game } = setup({ frequency: 15 });
	game.gameTime = 7;
	assert.equal(checkPartyBanter(game), false);
	game.gameTime = 15;
	assert.equal(checkPartyBanter(game), true);
});

test("probability gate: a high roll skips the banter", () => {
	const { game, displays } = setup({ probability: 1, rng: () => 0.5 });
	assert.equal(checkPartyBanter(game), false); // RAND(1,100)=51 > 1
	assert.equal(displays.length, 0);
});

test("banter needs a second party member", () => {
	const { game } = setup();
	game.party = [game.party[1]];
	assert.equal(checkPartyBanter(game), false);
});

test("banter is muted during combat", () => {
	const { game } = setup();
	game.combatCounter = 1;
	assert.equal(checkPartyBanter(game), false);
});

test("banterBlockFlag mutes; BanterBlockTime only while ahead of GameTime", () => {
	const one = setup();
	one.game.banterBlockFlag = 1;
	assert.equal(checkPartyBanter(one.game), false);

	const t2 = setup();
	t2.game.gameTime = 100;
	t2.game.banterBlockTime = 101; // GameTime < BanterBlockTime → blocked
	assert.equal(checkPartyBanter(t2.game), false);

	const t3 = setup();
	t3.game.gameTime = 100;
	// Upstream's comparison is `BanterBlockTime > GameTime` while the value
	// ticks down (Game.cpp:1632), so a *stale* block below GameTime passes.
	t3.game.banterBlockTime = 95;
	assert.equal(checkPartyBanter(t3.game), true);
});

test("repeat originator only survives the SPECIALPROBABILITY roll", () => {
	// rng ()=>0 → RAND(1,100)=1; special probability 0 → repeat blocked.
	const { game, pcs } = setup({ probability: 100, specialProbability: 0 });
	assert.equal(checkPartyBanter(game), true); // 1 > 0 only matters on a repeat
	assert.equal(game.banterState.prevOriginator, pcs[0]);
	assert.equal(checkPartyBanter(game), false, "same originator again, roll 1 > 0");

	// With special probability 100 → the repeat is allowed.
	const ok = setup({ probability: 100, specialProbability: 100 });
	assert.equal(checkPartyBanter(ok.game), true);
	assert.equal(checkPartyBanter(ok.game), true);
});

test("ring scan skips the originator, exportable members and the dead", () => {
	const mk = (mutate) => {
		const s = setup({
			interact: { PC1: { PC2: "c", PC3: "i" } },
			party: ["PC1", "PC2", "PC3"],
		});
		mutate(s.pcs);
		assert.equal(checkPartyBanter(s.game), true);
		return s.displays;
	};
	// partner is PC3 (insult row) — PC2 is a hireable follower / dead.
	assert.deepEqual(strrefs(mk((pcs) => (pcs[1].mcFlags = MC_EXPORTABLE))), [1440, 1582]);
	assert.deepEqual(strrefs(mk((pcs) => (pcs[1].internalFlags = 0x1))), [1440, 1582]); // IF_REALLYDIED
});

/* ------------------------------------------------------------------ *
 * VerbalConstant pipeline (Actor.cpp:3577–3612).                      *
 * ------------------------------------------------------------------ */

test("actorInteract maps type → slot; responses queue", () => {
	const { game, displays } = setup();
	actorInteract(game, game.party[0], I_COMPLIMENT);
	assert.equal(displays[0].strref, 1470);
	assert.equal((displays[0].flags & 256) !== 0, false, "non-response not DS_QUEUE");
	actorInteract(game, game.party[0], I_COMPL_RESP);
	assert.equal(displays[1].strref, 1550); // RESP2_COMPLIMENT of PC1
	assert.ok(displays[1].flags & 256, "DS_QUEUE for the response (Actor.cpp:3548)");
	const before = displays.length;
	actorInteract(game, game.party[0], I_DIALOG); // never reaches Actor::Interact
	actorInteract(game, game.party[0], I_NONE);
	assert.equal(displays.length, before);
});

test("verbal pick runs over the leading valid slots only", () => {
	const { game, pcs, displays } = setup();
	pcs[0].verbalRefs = { [VERBAL.INSULT]: 10, [VERBAL.INSULT + 1]: 11, [VERBAL.INSULT + 3]: 13 };
	// slots 44,45 valid; 46 missing stops the scan — 47 (13) is unreachable.
	verbalConstant(game, pcs[0], VERBAL.INSULT, 3);
	assert.deepEqual(strrefs(displays), [10], "rng 0 → first of the run");
	// rng mid-range picks the second candidate: RAND(0, count-1).
	game.rng = () => 0.75;
	verbalConstant(game, pcs[0], VERBAL.INSULT, 3);
	assert.deepEqual(strrefs(displays).slice(1), [11]);
	// A run starting on a missing slot says nothing at all.
	assert.equal(verbalConstant(game, pcs[0], VERBAL.INSULT + 2, 2), false);
});

test("STATE_CANTLISTEN silences verbal constants except Die", () => {
	const { game, pcs, displays } = setup();
	pcs[0].stats = { getStat: (id) => (id === STAT.STATE_ID ? STATE_CANTLISTEN : 0) };
	pcs[0].verbalRefs = { [VERBAL.INSULT]: 10, [VERBAL.DIE]: 19 };
	assert.equal(verbalConstant(game, pcs[0], VERBAL.INSULT, 1), false);
	assert.equal(verbalConstant(game, pcs[0], VERBAL.DIE, 1), true);
	assert.deepEqual(strrefs(displays), [19]);
});

test("vcremap remaps the verbal slot before picking", () => {
	const vcremap = parse(
		"vcremap",
		`2DA V2.0

	FROM	TO
R0	44	59`,
	);
	const { game, pcs, displays } = setup({ vcremap });
	pcs[0].verbalRefs = { 44: 10, 59: 11 };
	verbalConstant(game, pcs[0], 44, 1);
	assert.deepEqual(strrefs(displays), [11], "44 → 59");
});

test("subtitles off suppresses the console echo (GSUtils.cpp:476–491)", () => {
	const { game, pcs, displays } = setup();
	game.subtitles = false;
	assert.equal(verbalConstant(game, pcs[0], VERBAL.COMPLIMENT, 3), true);
	assert.equal(displays.length, 0, "subtitles off: no console route");
	game.subtitles = true;
	verbalConstant(game, pcs[0], VERBAL.COMPLIMENT, 3);
	assert.equal(displays.length, 1, "subtitles on: echo appears");
});

/* ------------------------------------------------------------------ *
 * beginBanter — BeginDialog(BD_INTERACT|BD_NOEMPTY) (GSUtils.cpp).    *
 * ------------------------------------------------------------------ */

function dialogStub() {
	const calls = [];
	return {
		calls,
		dlgLoader: {
			async load(resRef) {
				calls.push(resRef);
				return null; // aborts after the load — the call is what we assert
			},
		},
	};
}

const INTERDIA_2 = (r1, r2) =>
	parse(
		"interdia",
		`2DA V2.0

	FILE
PC1	${r1}
PC2	${r2}`,
	);

test("beginBanter looks up INTERDIA FILE and reaches the dialog loader", async () => {
	const { game, pcs } = setup({ interdia: INTERDIA_2("BAN01", "*") });
	const stub = dialogStub();
	game.dlgLoader = stub.dlgLoader;
	const session = await beginBanter(game, pcs[0], pcs[1]);
	assert.equal(session, null, "stub loader aborts — but see the call");
	assert.deepEqual(stub.calls, ["BAN01"]);
});

test("beginBanter swaps so the protagonist speaks", async () => {
	const { game, pcs } = setup({ interdia: INTERDIA_2("BAN01", "BAN02") });
	const stub = dialogStub();
	game.dlgLoader = stub.dlgLoader;
	// speaker=PC2, target=PC1 (party[0]) → swapped, INTERDIA row = PC1.
	await beginBanter(game, pcs[1], pcs[0]);
	assert.deepEqual(stub.calls, ["BAN01"]);
});

test("beginBanter aborts on the truthy block, an active dialog, and a busy target", async () => {
	const { game, pcs } = setup({ interdia: INTERDIA_2("BAN01", "*") });
	const stub = dialogStub();
	game.dlgLoader = stub.dlgLoader;

	// BanterBlockTime truthy (even in the past!) — BD_INTERACT uses a bare
	// || where CheckPartyBanter compares against GameTime (GSUtils.cpp:1255).
	game.banterBlockTime = 1;
	assert.equal(await beginBanter(game, pcs[0], pcs[1]), null);
	assert.deepEqual(stub.calls, []);
	game.banterBlockTime = 0;

	game.activeDialog = {};
	assert.equal(await beginBanter(game, pcs[0], pcs[1]), null);
	game.activeDialog = null;

	pcs[1].currentAction = {};
	assert.equal(await beginBanter(game, pcs[0], pcs[1]), null);
	pcs[1].currentAction = null;

	// BD_NOEMPTY: INTERDIA "*" for this speaker → silent abort, no load.
	game.banterTables.interdia = INTERDIA_2("*", "*");
	assert.equal(await beginBanter(game, pcs[0], pcs[1]), null);
	assert.deepEqual(stub.calls, [], "no dialog load attempted");
});

test("banter with an I_DIALOG cell routes through INTERDIA", async () => {
	const { game, pcs, displays } = setup({
		interact: { PC1: { PC2: "*" } },
		interdia: INTERDIA_2("BAN03", "*"),
	});
	const stub = dialogStub();
	game.dlgLoader = stub.dlgLoader;
	assert.equal(checkPartyBanter(game), true);
	assert.equal(game.lastTalker, pcs[1].globalId, "objects.LastTalker (Actor.cpp:3724)");
	// dialog path: no verbal constants, but the loader sees the resref.
	assert.equal(displays.length, 0);
	await new Promise((r) => setImmediate(r)); // let the fire-and-forget run
	assert.deepEqual(stub.calls, ["BAN03"]);
});

/* ------------------------------------------------------------------ *
 * CheckAreaComment — Game.cpp:2545–2576.                              *
 * ------------------------------------------------------------------ */

test("area comment picks the bottom-up matching row", () => {
	const comment = COMMENT([
		[1, 21, 0],
		[2, 22, 0],
	]);
	const { game, displays } = setup({ comment });
	game.currentMap = { id: "ar0100", actors: [], areaType: 2 }; // day: gameTime 0
	assert.equal(areaCommentTick(game), true);
	assert.deepEqual(strrefs(displays), [2200], "row 1 (bottom) wins, vc 22");
});

test("area comment night variant bumps the verbal slot", () => {
	const comment = COMMENT([[1, 24, 1]]);
	const { game, displays } = setup({ comment });
	game.currentMap = { id: "ar0100", actors: [], areaType: 1 };
	game.gameTime = 22 * 4500; // hour 22 → night
	assert.equal(areaCommentTick(game), true);
	assert.deepEqual(strrefs(displays), [2500], "24+1 → AREA_NIGHT");
});

test("area comment: 600-tick cadence and the 16 % roll", () => {
	const comment = COMMENT([[1, 21, 0]]);
	const slow = setup({ comment, rng: () => 0 });
	slow.game.currentMap = { id: "a", actors: [], areaType: 1 };
	slow.game.gameTime = 1; // not a multiple of 600
	assert.equal(areaCommentTick(slow.game), false);
	slow.game.gameTime = 600;
	assert.equal(areaCommentTick(slow.game), true);

	const unlucky = setup({ comment, rng: () => 0.5 }); // RAND(1,100)=51 > 16
	unlucky.game.currentMap = { id: "a", actors: [], areaType: 1 };
	unlucky.game.gameTime = 600;
	assert.equal(areaCommentTick(unlucky.game), false);
});

test("the comment keeps its own prevPC guard (1-in-10)", () => {
	const comment = COMMENT([[1, 21, 0]]);
	const { game } = setup({ comment, rng: () => 0.1 });
	game.currentMap = { id: "a", actors: [], areaType: 1 };
	game.gameTime = 600;
	// rng 0.1 → RAND(1,100)=11 ≤ 16 passes, RAND(1,2)=1 → pcs[0] sticks.
	assert.equal(areaCommentTick(game), true);
	// RAND(1,10)=2 ≠ 1 → the same actor cannot repeat.
	assert.equal(areaCommentTick(game), false);
});

test("isDay boundaries: 6:00–20:59", () => {
	const { game } = setup();
	game.gameTime = 5 * 4500;
	assert.equal(isDay(game), false);
	game.gameTime = 6 * 4500;
	assert.equal(isDay(game), true);
	game.gameTime = 20 * 4500 + 4499;
	assert.equal(isDay(game), true);
	game.gameTime = 21 * 4500;
	assert.equal(isDay(game), false);
});

/* ------------------------------------------------------------------ *
 * Game integration — tick order + BanterBlockTime decrement.          *
 * ------------------------------------------------------------------ */

test("worldTick runs the banter block and ticks BanterBlockTime down", () => {
	const { game, displays } = setup();
	game.banterBlockTime = 5;
	// Tick order (GlobalTimer.cpp:175–177): the block is checked at the
	// tick's gameTime; the decrement belongs to updateScripts afterwards.
	game.advanceTicks(2);
	assert.equal(game.banterBlockTime, 3, "one decrement per world tick (Game.cpp:1632)");
	assert.equal(displays.length, 0, "still BanterBlockTime > GameTime");
	game.advanceTicks(1); // gameTime 3, block 3 → 3 > 3 false → the banter passes
	assert.ok(displays.length >= 2, "banter fires once the block no longer leads GameTime");
});

test("banterBlockFlag is never auto-decremented", () => {
	const { game, displays } = setup();
	game.banterBlockFlag = 1;
	game.advanceTicks(5);
	assert.equal(game.banterBlockFlag, 1);
	assert.equal(displays.length, 0);
});

test("script actions BanterBlockFlag/BanterBlockTime/Interact wire to the game", async () => {
	const registry = buildScriptRegistry(IDS);
	const { game, pcs } = setup({ interdia: INTERDIA_2("BAN09", "*") });
	const stub = dialogStub();
	game.dlgLoader = stub.dlgLoader;
	game.resolveObject = () => pcs[1];

	registry.actionsByName.get("banterblocktime")({
		action: { int0: 42 },
		owner: pcs[0],
		world: game,
	});
	assert.equal(game.banterBlockTime, 42);
	registry.actionsByName.get("banterblockflag")({
		action: { int0: 1 },
		owner: pcs[0],
		world: game,
	});
	assert.equal(game.banterBlockFlag, 1);
	// Interact with the block set → BeginDialog aborts before any load.
	registry.actionsByName.get("interact")({
		action: { objects: [pcs[1].globalId] },
		owner: pcs[0],
		world: game,
	});
	await new Promise((r) => setImmediate(r));
	assert.deepEqual(stub.calls, []);

	game.banterBlockFlag = 0;
	game.banterBlockTime = 0;
	registry.actionsByName.get("interact")({
		action: { objects: [pcs[1].globalId] },
		owner: pcs[0],
		world: game,
	});
	await new Promise((r) => setImmediate(r));
	assert.deepEqual(stub.calls, ["BAN09"]);
});

test("checkBored: a random PC complains after Bored Timeout/2 ticks", () => {
	const game = new Game({ rng: () => 0 });
	game.subtitles = true;
	const displays = [];
	game.onDisplayString = (ev) => displays.push(ev);
	const pc = new Scriptable({ type: TYPE.ACTOR, globalId: 1, scriptName: "PC1" });
	pc.verbalRefs = { [VERBAL.BORED]: 9000 };
	game.party = [pc];
	game.vars = { "Bored Timeout": 100 };
	// below the threshold: no complaint
	game.nextBored = 48; // +1 = 49 < 50
	checkBored(game);
	assert.equal(displays.length, 0);
	assert.equal(game.nextBored, 49);
	// at the threshold: the PC complains and the counter resets
	checkBored(game); // 50 >= 50
	assert.equal(displays.length, 1);
	assert.equal(displays[0].strref, 9000);
	assert.equal(game.nextBored, 0);
});

test("checkBored: disabled by a zero timeout or a cutscene", () => {
	const game = new Game({ rng: () => 0 });
	const pc = new Scriptable({ type: TYPE.ACTOR, globalId: 1, scriptName: "PC1" });
	pc.verbalRefs = { [VERBAL.BORED]: 9000 };
	game.party = [pc];
	game.vars = { "Bored Timeout": 0 };
	game.nextBored = 9999;
	checkBored(game);
	assert.equal(game.nextBored, 9999, "zero timeout is a no-op");
	game.vars = { "Bored Timeout": 100 };
	game.cutSceneMode = true;
	checkBored(game);
	assert.equal(game.nextBored, 9999, "cutscene is a no-op");
});
