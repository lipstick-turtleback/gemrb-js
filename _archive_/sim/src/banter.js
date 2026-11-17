// Automatic banter + area comments — the world-clock chatter port.
//
// This is the sim-side port of the tick block
// `if (!game->CheckPartyBanter()) game->CheckAreaComment();`
// (GlobalTimer.cpp:170–182, run by the host right after AdvanceTime —
// see game.js worldTick). The full upstream law, every cite and every
// quirk, lives in docs/engine/specs/banter.md (AGENTS.md rule 10); the
// code comments here only point at the lines being executed.
//
// Fidelity note: the BG2 demo ships none of the five tables this needs
// (banttimg / interact / interdia / comment / vcremap — measured, see
// spec "Demo data reality"), so on real data every path early-outs.
// Tests drive it with synthetic tables.
// SPDX-License-Identifier: GPL-2.0-or-later

import { LOG_LEVEL, mainLogger } from "@grb/core";

import {
	DS_CIRCLE,
	DS_CONSOLE,
	DS_QUEUE,
	DS_SPEECH,
	IF_NOINT,
	IF_REALLYDIED,
	MC_EXPORTABLE,
	STATE_CANTLISTEN,
} from "./constants.js";
import { openDialog } from "./dialog.js";
import { displayStringCore } from "./display.js";
import { roll } from "./rng.js";
import { personalDistancePx } from "./spells.js";
import { STAT } from "./stats.js";
import { getHour } from "./time.js";

/* ------------------------------------------------------------------ *
 * Interaction types — core/Scriptable/Actor.h:160–166 (C defines).    *
 * ------------------------------------------------------------------ */
export const I_NONE = 0;
export const I_INSULT = 1;
export const I_COMPLIMENT = 2;
export const I_SPECIAL = 3;
export const I_INSULT_RESP = 4;
export const I_COMPL_RESP = 5;
export const I_DIALOG = 6;

/* Verbal constant slots — core/Scriptable/Actor.h:382–432 (only the     *
 * ones banter/comments use). Area* 21–25 are the comment.2da targets    *
 * ("handled through comment.2da / Actor::GetAreaComment" upstream).     */
export const VERBAL = Object.freeze({
	BORED: 8, // Actor.h:391
	DIE: 19,
	AREA_FOREST: 21,
	AREA_CITY: 22,
	AREA_DUNGEON: 23,
	AREA_DAY: 24,
	AREA_NIGHT: 25,
	INSULT: 44,
	COMPLIMENT: 47,
	SPECIAL: 50,
	RESP2_COMPLIMENT: 55,
	RESP2_INSULT: 58,
});

/** MC_EXPORTABLE re-exported for tests/consumers; the bit lives in
 * constants.js (ie_stats.h:188, Game.cpp:2527). */
export { MC_EXPORTABLE };

// ieStrRef::INVALID = ieDword(-1) (includes/ie_types.h:35–37); our seam
// stores plain numbers, missing entries read as undefined.
const ieStrRef = (v) => v === undefined || v === null || v >>> 0 === 0xffffffff;

/** GemRB RAND(1,n) inclusive roll from the game's injected rng. */
const rand1 = (rng, n) => roll(rng, 1, n);

/* ------------------------------------------------------------------ *
 * Banter tables. GemRB LoadTable()s them synchronously per call;      *
 * resources here are async, so the first tick kicks off one preload   *
 * and the tables appear a tick later (documented deviation — the      *
 * demo ships none of them, so nothing visible changes). Hosts/tests   *
 * may also inject `game.banterTables = { banttimg, interact, comment, *
 * interdia, vcremap }` (Table2da instances or null per miss) directly.*
 * ------------------------------------------------------------------ */
const BANTER_TABLES = ["banttimg", "interact", "comment", "interdia", "vcremap"];

export function ensureBanterTables(game) {
	if (game.banterTables || !game.tableLoader || game._banterLoading) return;
	game._banterLoading = true;
	(async () => {
		const out = {};
		for (const name of BANTER_TABLES) {
			try {
				out[name] = (await game.tableLoader.load(name)) ?? null;
			} catch {
				out[name] = null; // a scheduler miss is silent, like LoadTable
			}
		}
		game.banterTables = out;
	})();
}

/** vcremap: row i col0 → col1 verbal-slot remap, identity default        *
 * (Actor.cpp:2150–2164 — rows are read positionally, col0 is the slot,   *
 * not the row name). Rows out of Verbal range are skipped upstream; our  *
 * slots are open-ended, so any integer pair applies.                     */
function vcremap(game, start) {
	const t = game.banterTables?.vcremap;
	if (!t) return start;
	for (const rowName of t.rowNames) {
		const row = t.getRowByIndex(t.rowNames.indexOf(rowName));
		const from = Number.parseInt(row[0] ?? rowName, 10);
		const to = Number.parseInt(row[1] ?? "", 10);
		if (!Number.isNaN(from) && from === start && !Number.isNaN(to)) return to;
	}
	return start;
}

/* ------------------------------------------------------------------ *
 * VerbalConstant pipeline — Actor.cpp:3577–3612.                      *
 * ------------------------------------------------------------------ */

/** Pick the strref GemRB would say: among the LEADING RUN of valid      *
 * StrRefs entries in [start, start+count), uniformly at random          *
 * (GetVerbalConstant(start,count), Actor.cpp:3562–3573). `actor.        *
 * verbalRefs` is this port's seam for automatic banter. The dialogue   *
 * greeting also reads CRE StrRefs directly (CREImporter.cpp:1338–1340). */
function pickVerbalRef(game, actor, start, count) {
	const refs = actor.verbalRefs;
	if (!refs) return undefined; // == ieStrRef::INVALID
	const valid = [];
	for (let i = 0; i < count; i++) {
		const ref = refs[start + i];
		if (ieStrRef(ref)) break; // the scan stops at the first INVALID
		valid.push(ref);
	}
	if (valid.length === 0) return undefined; // ieStrRef::INVALID
	return valid[Math.floor(game.rng() * valid.length)]; // RAND(0,count-1)
}

/**
 * Actor::VerbalConstant(start, count, flags) — Actor.cpp:3577–3612.
 * The PC-with-SoundSet branch (sound resources first) is a no-op here:
 * automatic banter has no playback yet (see the spec).
 * @returns {boolean} whether anything was said
 */
export function verbalConstant(game, actor, startIn, count = 1, flagsIn = 0) {
	const start = vcremap(game, startIn);
	if (start !== VERBAL.DIE) {
		// "can't talk when dead" — Modified[IE_STATE_ID] & STATE_CANTLISTEN.
		// The sim actor keeps its StatTable on `actor.stats` (area-boot.js:288).
		const states = actor.stats?.getStat?.(STAT.STATE_ID) ?? 0;
		if ((states & STATE_CANTLISTEN) !== 0) return false;
	}
	// Upstream XORs these off; no caller passes them, so it is a no-op —
	// kept for the trace ("flags ^= DS_CONSOLE | DS_SPEECH | DS_CIRCLE").
	let flags = flagsIn ^ (DS_CONSOLE | DS_SPEECH | DS_CIRCLE);

	const str = pickVerbalRef(game, actor, start, count);
	if (ieStrRef(str)) return false;

	// DisplayStringCore's subtitles law (GSUtils.cpp:472–491): with the
	// "Subtitles" GUI var off, an ST_ACTOR sender gets DS_CONSOLE cleared
	// — audio only, no console text. On (the web host turns it on), the
	// console echo is added. Implementing it here because VerbalConstant
	// never passes DS_CONSOLE itself (see the XOR above).
	if (game.subtitles) flags |= DS_CONSOLE;
	else flags &= ~DS_CONSOLE;
	displayStringCore(game, actor, { strref: str, flags });
	return true;
}

/**
 * Actor::Interact(int type) — Actor.cpp:3514–3552. Only the c/i/s/resp
 * types get here; I_DIALOG/I_NONE never do (GetPartyComment routes
 * dialogs through the Interact() script action instead).
 */
export function actorInteract(game, actor, type) {
	let start;
	let queue = false;
	switch (type & 0xff) {
		case I_INSULT:
			start = VERBAL.INSULT;
			break;
		case I_COMPLIMENT:
			start = VERBAL.COMPLIMENT;
			break;
		case I_SPECIAL:
			start = VERBAL.SPECIAL;
			break;
		case I_INSULT_RESP:
			start = VERBAL.RESP2_INSULT;
			queue = true;
			break;
		case I_COMPL_RESP:
			start = VERBAL.RESP2_COMPLIMENT;
			queue = true;
			break;
		default:
			return; // I_NONE / I_DIALOG never reach Actor::Interact
	}
	// PST "fixed slot" offset (type & 0xff00, choices=1): BG2's
	// INTERACT.2DA cells are single chars so the offset is never set —
	// skipped, deviation noted in the spec.
	// BG style: three candidate slots, VerbalConstant picks one.
	verbalConstant(game, actor, start, 3, queue ? DS_QUEUE : 0);
}

/* ------------------------------------------------------------------ *
 * CheckInteract — Actor.cpp:3661–3699. INTERACT.2DA: row = talker's   *
 * script name, column = target's script name (QueryField is row-first,*
 * TableMgr.h:51). BG2 cells: '*' dialog, 's' special, 'c' compliment, *
 * 'i' insult, 'I' insult-response, 'C' compliment-response, else none.*
 * Multi-char PST cells would roll for an 0xff00 slot offset — never    *
 * happen on BG1/BG2 data, skipped (deviation, same reason as above).   *
 * ------------------------------------------------------------------ */
export function checkInteract(game, talkerScript, targetScript) {
	const t = game.banterTables?.interact;
	if (!t) return I_NONE;
	const cell = String(
		t.getField(String(talkerScript ?? "").toUpperCase(), String(targetScript ?? "").toUpperCase()),
	).trim();
	switch (cell[0]) {
		case "*":
			return I_DIALOG;
		case "s":
			return I_SPECIAL;
		case "c":
			return I_COMPLIMENT;
		case "i":
			return I_INSULT;
		case "I":
			return I_INSULT_RESP;
		case "C":
			return I_COMPL_RESP;
		default:
			return I_NONE;
	}
}

/**
 * BeginDialog(Sender, params, BD_INTERACT | BD_NOEMPTY) — i.e. the
 * GameScript::Interact action (Actions.cpp:2331–2334), banter flow of
 * GSUtils.cpp:1109–1363. Speaker/target swap per the protagonist rule
 * (:1157–1166), InDialog and BanterBlock aborts (:1244, :1255),
 * INTERDIA.2DA FILE column lookup (:1258–1266), target busy check, and
 * the BD_NOEMPTY silent abort when INTERDIA has nothing for this pair.
 * Deviations (documented in the spec): no IF_VISIBLE / STATE_DEAD /
 * orientation-stance staging, DF_INTERACT journal counter (not ported),
 * and the action runs inline instead of going through the sender's
 * action queue (AddActionInFront lands with the compiled-BCS seam).
 * @returns {Promise<object|null>} the dialog session, or null
 */
export async function beginBanter(game, senderIn, targetIn) {
	let sender = senderIn;
	let target = targetIn;
	// BanterBlock truthiness gate — GSUtils.cpp:1255 (note: bare ||, not
	// the `> GameTime` comparison CheckPartyBanter uses).
	if (game.banterBlockFlag || game.banterBlockTime) {
		mainLogger.log(LOG_LEVEL.DEBUG, "Script", "Banterblock disabled interaction.");
		return null;
	}
	// Swap so the conversation reads from the party's side —
	// GSUtils.cpp:1157–1166 (protagonist = GetPC(0,false); our party[0]).
	const protagonist = game.party[0];
	if (target === protagonist || (sender !== protagonist && game.party.includes(target))) {
		[sender, target] = [target, sender];
	}
	if (game.activeDialog) {
		// "Dialog cannot be initiated because there is already one."
		return null;
	}
	game.cutSceneMode = false; // GSUtils.cpp:1220 — starting a dialog ends cutscenes

	const interdia = game.banterTables?.interdia;
	// GAME_TOB's 25FILE column is ToB-only; SoA (our target game) reads FILE.
	const resRef = interdia
		? String(interdia.getField(String(sender.scriptName ?? "").toUpperCase(), "FILE")).trim()
		: "";
	if (resRef === "" || resRef === "*") {
		// BD_NOEMPTY → "Nothing to say" is suppressed; silent abort.
		return null;
	}
	// Target busy (IF_NOINT / pending actions, GSUtils.cpp:1273–1300
	// simplified): a banter may not interrupt what the target is doing.
	if (target.currentAction || target.nextAction || (target.internalFlags ?? 0) & 0x8) {
		return null;
	}
	return openDialog({ game, speaker: sender, target, dialogRef: resRef });
}

/**
 * Game::BeginDialog — the scripted conversation behind the Dialogue (8,
 * BD_SOURCE|BD_TALKCOUNT|BD_CHECKDIST, Actions.cpp:2045) and
 * StartDialogueNoSet (198, BD_TALKCOUNT|BD_SOURCE — no BD_INTERRUPT,
 * Actions.cpp:2317) script actions (GSUtils.cpp:1109–1357). It shares
 * beginBanter's simplifications (no red strings, no GUI dialogset load, the
 * open lands inline instead of through the sender's action queue). Two
 * roles the C++ pins down precisely (round-59 dig, this function had both
 * inverted):
 *
 * • The dialog **file** comes from the pre-swap **Sender** (BD_SOURCE,
 *   GSUtils.cpp:1232–1238: `speaker ? speaker->GetDialog(swap ? GD_NORMAL :
 *   GD_FEEDBACK)`, `speaker` = Scriptable::As<Actor>(scr), scr = Sender at
 *   :1109–1122 since neither action sets BD_OWN). GD_FEEDBACK (the busy
 *   "feedback dialog" variant) is unmodelled — BG2 CREs carry one dialog
 *   field, so both land on the CRE dialogResRef (Actor.cpp:6487–6502).
 * • The swap (GSUtils.cpp:1162–1166) only decides who the UI treats as
 *   speaker: `target == protagonist` (GetPC(0,false)) or
 *   `speaker != protagonist && target->InParty` — an NPC greeting the PC
 *   becomes "PC speaks, NPC's file plays".
 * • BD_TALKCOUNT does not increment anyone at begin time
 *   (GSUtils.cpp:1346–1349 just ORs DF_TALKCOUNT); the real TalkCount++
 *   fires in DialogChooseInitial (DialogHandler.cpp:233–241) on the
 *   **InitDialog target**, which is the post-swap tar — i.e. the NPC whose
 *   file is playing, not the PC-facing speaker.
 *
 * @param {object} opts
 * @param {boolean} opts.checkDist BD_CHECKDIST — approach to
 * MAX_OPERATING_DISTANCE (40 px, GSUtils.cpp:1183) + IE_DIALOGRANGE
 * (unset = 0 on BG2) before opening; the *Sender* walks toward the object
 * operand (MoveNearerTo(Sender, target, …)).
 * @param {boolean} opts.talkCount BD_TALKCOUNT — increment the conversation
 * partner (post-swap target) once the dialog opens.
 * @returns {"done"|undefined} script-action verdict — undefined holds the
 * action while approaching, "done" releases it.
 */
export function beginConversation(
	game,
	speakerIn,
	targetIn,
	{ checkDist = false, talkCount = false } = {},
) {
	// Pre-swap names follow the C++ exactly: scr = Sender (no BD_OWN on
	// either action, GSUtils.cpp:1109–1122), tar = the object operand.
	const sender = speakerIn;
	const listener = targetIn;
	const protagonist = game.party?.[0];
	const swap = listener === protagonist || (sender !== protagonist && !!listener?.isPC);
	// GSUtils.cpp:1162–1166 — the UI reads the conversation from the
	// party's side; the dialog *file* (below) stays the Sender's.
	const [speaker, target] = swap ? [listener, sender] : [sender, listener];
	if (game.activeDialog) {
		// one dialog at a time (GSUtils.cpp:1205–1216: error + release;
		// these two flags carry no BD_INTERRUPT, so no forced end)
		return "done";
	}
	if (checkDist && listener !== sender) {
		const range = 40; // MAX_OPERATING_DISTANCE + IE_DIALOGRANGE (0, BG2)
		if (personalDistancePx(sender, listener) > range) {
			// MoveNearerTo(Sender, target, 40, MNT::FinalDistance) — GSUtils.cpp:1183
			sender.movable?.walkTo({ x: listener.x, y: listener.y }, range);
			return undefined; // hold; re-checked next pass
		}
	}
	// Busy check 1 (GSUtils.cpp:1264–1271, pre-swap names): a listener with
	// IF_NOINT that has a queued-but-not-current action refuses.
	if (
		sender !== listener &&
		((listener.internalFlags ?? 0) & IF_NOINT) !== 0 &&
		!listener.currentAction &&
		listener.actionQueue?.length
	) {
		return "done";
	}
	// Busy check 2 (GSUtils.cpp:1292–1297): without a swap and without
	// BD_INTERRUPT, any current-or-queued action on the operand refuses;
	// a swap skips it entirely (upstream comment: a swapped speaker must
	// not be blocked).
	if (!swap && (listener.currentAction || listener.actionQueue?.length)) {
		return "done";
	}
	game.cutSceneMode = false; // GSUtils.cpp:1220 — a dialog ends cutscenes
	const dialogRef = (sender.dialogResRef ?? "").trim();
	if (!dialogRef) {
		// Actor::GetDialog(GD_NORMAL/GD_FEEDBACK) empty (Actor.cpp:6487)
		// → release; GD_FEEDBACK ≈ dialogResRef (deviation, see doc).
		// IE_EA >= EA_EVILCUTOFF also returns empty (Actor.cpp:6494) —
		// unmodelled, no alignment read in the sim.
		return "done";
	}
	void openDialog({ game, speaker, target, dialogRef, talkCount });
	return "done";
}

/**
 * Actor::GetPartyComment(target) — Actor.cpp:3710–3741.
 * @returns {boolean} whether any banter fired
 */
export function getPartyComment(game, originator, target) {
	if (game.randomBanterDialogs) {
		// BG1-style whole scripted banter (RANDOM_BANTER_DIALOGS, off on
		// BG2 — gemrb.ini:144). HandleInteractV1 queues the Interact
		// script action; our compiled-BCS seam is absent, so go direct.
		game.lastTalker = target.globalId; // objects.LastTalker (Actor.cpp:3653)
		originator.lastTalker = target.globalId;
		void beginBanter(game, originator, target);
		return true;
	}
	const type = checkInteract(game, originator.scriptName, target.scriptName);
	if (type === I_NONE) return false;
	if (type === I_DIALOG) {
		// objects.LastTalker = target's GlobalID, then
		// AddActionInFront(Interact([-1])) — Actor.cpp:3724–3730. Inline
		// call deviation as above; BeginDialog itself re-checks the block.
		game.lastTalker = target.globalId;
		void beginBanter(game, originator, target);
		return true;
	}
	// Simplified interact: the originator speaks, the target answers.
	actorInteract(game, originator, type);
	switch (type) {
		case I_COMPLIMENT:
			actorInteract(game, target, I_COMPL_RESP);
			break;
		case I_INSULT:
			actorInteract(game, target, I_INSULT_RESP);
			break;
		default:
			break;
	}
	return true;
}

/**
 * Game::CheckPartyBanter — Game.cpp:2496–2543.
 * @returns {boolean} whether a banter fired
 */
export function checkPartyBanter(game) {
	const pcs = game.party;
	if (pcs.length < 2) return false;
	if (game.banterBlockFlag || game.banterBlockTime > game.gameTime) return false;
	if (game.cutSceneMode) return false;
	if (game.combatCounter) return false;

	const t = game.banterTables?.banttimg;
	// Upstream asserts the table exists (debug abort); missing → skip
	// banters (documented deviation).
	if (!t) return false;
	// QueryField is row-first (TableMgr.h:51): row FREQUENCY, column VALUE.
	const frequency = t.getFieldInt("FREQUENCY", "VALUE", 0);
	if (frequency <= 0 || game.gameTime % frequency !== 0) return false;
	const probability = t.getFieldInt("PROBABILITY", "VALUE", 0);
	if (rand1(game.rng, 100) > probability) return false;

	const size = pcs.length;
	const offset = rand1(game.rng, size); // 1..size
	const originator = pcs[offset - 1];
	// Upstream also demands originator->GetCurrentArea() == this area;
	// the sim's single-party-area model makes that always true (deviation
	// noted in the spec — walk-sim keeps the whole party in one map).
	// static prevPC repeat guard (Game.cpp:2521–2525) — a per-game field
	// here so tests stay pure.
	const specialProbability = t.getFieldInt("SPECIALPROBABILITY", "VALUE", 0);
	if (game.banterState.prevOriginator === originator && rand1(game.rng, 100) > specialProbability) {
		return false;
	}
	game.banterState.prevOriginator = originator;

	for (let idx = offset; idx < offset + size; idx++) {
		const pc = pcs[idx % size];
		if (pc === originator) continue;
		if (((pc.mcFlags ?? 0) & MC_EXPORTABLE) !== 0) continue;
		// other-area skip: see the originator note above — same deviation.
		// ValidTarget(GA_SELECT) is approximated by "not killed" — the
		// GA_SELECT table semantics are not ported (spec "Still not dug").
		if (pc.dead || ((pc.internalFlags ?? 0) & IF_REALLYDIED) !== 0) continue;
		// First surviving candidate is the partner (Game.cpp:2535).
		return getPartyComment(game, originator, pc);
	}
	return false;
}

/** Game::IsDay — Game.cpp:2241–2249: day is 6:00–20:59 inclusive. */
export function isDay(game) {
	const hour = getHour(game.gameTime, game.time);
	return !(hour < 6 || hour > 20);
}

/** Numeric cell of comment.2DA by row/column index (QueryFieldSigned). */
function cellInt(table, row, column) {
	const raw = String(table.queryField?.(row, column) ?? "").trim();
	if (raw === "" || raw === "*") return 0;
	const v = Number.parseInt(raw, 10);
	return Number.isNaN(v) ? 0 : v;
}

/**
 * Game::CheckAreaComment — Game.cpp:2545–2576. One slot every 600 game
 * ticks, 16 % hardcoded chance, then bottom-up comment.2DA row matching
 * the area-type mask wins; col2≠0 and night → vc++ (night variant of the
 * same verbal constant, slots AREA_* 21–25).
 * @returns {boolean} whether a comment fired
 */
export function areaCommentTick(game) {
	if (game.combatCounter) return false;
	if (game.cutSceneMode) return false;
	if (game.gameTime % 600 !== 0) return false;
	if (rand1(game.rng, 100) > 16) return false; // "yep, the original used 16 %"

	const pcs = game.party;
	if (pcs.length === 0) return false;
	const pc = pcs[rand1(game.rng, pcs.length) - 1];
	// second independent static prevPC (Game.cpp:2555–2560): same actor as
	// the last comment only survives a 1-in-10 roll.
	if (game.banterState.prevCommenter === pc && rand1(game.rng, 10) !== 1) return false;
	game.banterState.prevCommenter = pc;

	const t = game.banterTables?.comment;
	if (!t) return false;
	const areaType = game.currentMap?.areaType ?? 0;
	let rows = t.rowNames.length;
	while (rows-- > 0) {
		const mask = cellInt(t, rows, 0);
		if ((areaType & mask) === 0) continue;
		let vc = cellInt(t, rows, 1);
		if (cellInt(t, rows, 2) !== 0 && !isDay(game)) vc++;
		return verbalConstant(game, pc, vc, 1, 0);
	}
	return false;
}

/**
 * The per-tick banter block — GlobalTimer.cpp:175–177:
 * party banter has priority; the area comment runs only when it misses.
 * Called by Game.worldTick right after advanceTime(1).
 */
/**
 * Game::CheckBored — Game.cpp:2465–2494. After Bored Timeout/2 ticks a random
 * orderable PC complains (Verbal::Bored); on a complaint the counter resets,
 * otherwise it backs off by a round. The "SPECIAL_COUNT" verbal count comes from
 * vbdata (absent on the demo) — count 1 is the documented fallback.
 */
export function checkBored(game) {
	const boredTimeout = game.vars?.["Bored Timeout"] ?? 3000;
	if (!boredTimeout) return;
	if (game.cutSceneMode) return;
	game.nextBored = (game.nextBored ?? 0) + 1;
	if (game.nextBored < boredTimeout / 2) return;
	const pcs = game.party ?? [];
	const size = pcs.length;
	if (!size) return;
	const offset = rand1(game.rng, size);
	let complained = false;
	for (let idx = offset; idx < offset + size; idx++) {
		const pc = pcs[idx % size];
		// ValidTarget(GA_SELECT): alive + selectable; the sim approximates with
		// the dead flag (the full GA_SELECT mask is a documented deviation).
		if (!pc || pc.dead) continue;
		verbalConstant(game, pc, VERBAL.BORED, 1);
		complained = true;
		break;
	}
	if (complained) game.nextBored = 0;
	else game.nextBored -= game.time?.roundSize ?? 90;
}

/**
 * Actor::ResetCommentTime (Actor.cpp:11359–11368). Resets the per-actor banter
 * comment timer (Timers.nextComment) after a time skip; with no Bored Timeout
 * config it also zeroes the CheckBored counter (game.nextBored). Called per PC
 * by AdvanceTime's >= 1h limb (Game.cpp:1462) before the fast-forward heal. The
 * boredTimeout source matches checkBored (game.vars["Bored Timeout"] ?? 3000,
 * the config default GetDictionary().Get("Bored Timeout", 3000), Game.cpp:2467).
 * Deviation: the audible-range UpdateComment consumer (Actor.cpp:3888–3926) is
 * unported; the nextComment timer is set faithfully here for it to read later.
 */
export function resetCommentTime(actor, game) {
	const boredTimeout = game.vars?.["Bored Timeout"] ?? 3000;
	if (boredTimeout) {
		// :11363 GameTime + Roll(5, 1000, boredTimeout/2)
		actor.nextComment = game.gameTime + roll(game.rng, 5, 1000, Math.floor(boredTimeout / 2));
	} else {
		// :11365–11366 nextBored = 0; GameTime + Roll(10, 500, 150)
		game.nextBored = 0;
		actor.nextComment = game.gameTime + roll(game.rng, 10, 500, 150);
	}
}

export function banterTick(game) {
	ensureBanterTables(game);
	const bantered = checkPartyBanter(game);
	if (!bantered) areaCommentTick(game);
	checkBored(game); // GlobalTimer.cpp:181 — after banter/area comment
	return bantered;
}
