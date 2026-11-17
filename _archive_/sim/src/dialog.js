// Dialog runtime — port of GemRB `core/Dialog.cpp` + `core/DialogHandler.cpp`
// (InitDialog :51, EndDialog :131, FindFirstState, DialogChoose :369,
// DialogChooseTransition). A dialog is a resource loaded from a .dlg file;
// states (speaker lines) hold transition lists (player options), each with a
// trigger condition (compiled from raw script text — see script-text.js), an
// action list and an optional link to another dialog/state.
//
// Deviations from GemRB, by design:
//  * Resource loading is async (scheduler/tlk return promises), so
//    openDialog/chooseOption are async where GemRB is synchronous.
//  * DF_FREEZE_SCRIPTS is modelled on the session: freezeScripts mirrors the
//    dialog-start check (DialogHandler.cpp:118–124) and Game.worldTick skips
//    the whole tick while such a dialog is open (GlobalTimer.cpp:168–177);
//    dialog actions still land on the target's normal action queue, which is
//    GemRB's AddAction path anyway.
//  * Journal entries (IE_DLG_TR_JOURNAL) record into Game.journal (the
//    AddJournalEntry port) and are also reported through display hooks.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	BinaryFormatError,
	DLG_TR_ACTION,
	DLG_TR_FINAL,
	DLG_TR_IMMEDIATE,
	DLG_TR_JOURNAL,
	DLG_TR_SOLVED,
	DLG_TR_TEXT,
	DLG_TR_UNSOLVED,
	LOG_LEVEL,
	mainLogger,
	TLK_FLAG_SOUND,
} from "@grb/core";
import { immobileTarget } from "./combat.js";
import {
	AL_GE_MASK,
	AL_GE_NEUTRAL,
	DS_CONSOLE,
	DS_SPEECH,
	EA,
	IF_NOINT,
	MC_NO_TALK,
	STATE_CANTLISTEN,
	TYPE,
} from "./constants.js";

import { describeActor } from "./debug-label.js";
import { displayStringCore } from "./display.js";
import {
	JOURNAL_SECTION_MAIN,
	JOURNAL_SECTION_SOLVED,
	JOURNAL_SECTION_UNSOLVED,
	JOURNAL_SECTION_USER_BIT,
} from "./journal.js";
import { compileTextActions, compileTextCondition } from "./script-text.js";
import { STAT } from "./stats.js";

/** Read a signed cell from a reaction table — a 2da-like object (queryField) or
 * a plain 2D array (the injectable seam for the retail rmodrep/rmodchr/happy). */
function reactionCell(table, row, col) {
	if (!table) return 0;
	if (typeof table.queryField === "function") return Number(table.queryField(row, col)) || 0;
	return Number(table[row]?.[col]) || 0;
}
function reactionColumns(table) {
	if (typeof table?.getColumnCount === "function") return table.getColumnCount();
	return table?.[0]?.length ?? 0;
}

/**
 * GetReaction (GSUtils.cpp:69–98): the base-10 reaction adjusted by the
 * reputation modifier (rmodrep — the party reputation for a PC target, the
 * target's IE_REPUTATION otherwise, /10−1 clamped to the table columns) and the
 * charisma modifier (rmodchr — IE_CHR−1 clamped to [0,24]). The 3ed racial-enemy
 * penalty (:93) is dead on BG2. The tables are retail data — injected via
 * game.rmodRep / game.rmodChr (absent → the base 10 stands).
 */
export function getReaction(target, _sender, game) {
	let reaction = 10; // :71
	const repMod = game?.rmodRep;
	if (repMod) {
		const ea = target.stats?.getStat(STAT.EA) ?? 0;
		const repSource =
			ea === EA.PC ? (game.reputation ?? 100) : (target.stats?.getStat(STAT.REPUTATION) ?? 0);
		let rep = Math.floor(repSource / 10) - 1; // :77/:79
		rep = Math.max(0, Math.min(rep, reactionColumns(repMod) - 1)); // :81
		reaction += reactionCell(repMod, 0, rep); // :82
	}
	const chrMod = game?.rmodChr;
	if (chrMod) {
		const chr = Math.max(0, Math.min((target.stats?.getStat(STAT.CHR) ?? 0) - 1, 24)); // :87
		reaction += reactionCell(chrMod, 0, chr); // :88
	}
	return reaction; // :97 (the 3ed racial-enemy limb :93 is dead on BG2)
}

/**
 * GetHappiness (GSUtils.cpp:100–119): the happy-table lookup by reputation
 * (clamped [10,200], /10−1 row) and the sender's good/evil alignment band
 * (IE_ALIGNMENT & AL_GE_MASK, unset → AL_GE_NEUTRAL; alignment−1 column). The
 * happy table is retail data — injected via game.happy (absent → 0).
 */
export function getHappiness(sender, reputation, game) {
	if (!sender?.stats) return 0; // :103
	let alignment = sender.stats.getStat(STAT.ALIGNMENT) & AL_GE_MASK; // :107
	if (!alignment) alignment = AL_GE_NEUTRAL; // :109
	const rep = Math.max(10, Math.min(reputation, 200)); // :112
	const happy = game?.happy;
	if (happy) return reactionCell(happy, Math.floor(rep / 10) - 1, alignment - 1); // :116
	return 0; // :118
}

// DialogHandler ctor (DialogHandler.cpp:28–32): on games with
// JOURNAL_HAS_SECTIONS (BG2, globals.h:94) the transition's section bits
// (UpdateJournalForTransition :38–43, index = UNSOLVED | SOLVED<<1) map
// onto the JournalSection enum; plain games use all-Main (skipped here).
const JOURNAL_SECTION_MAP_BG2 = [
	JOURNAL_SECTION_USER_BIT,
	JOURNAL_SECTION_UNSOLVED,
	JOURNAL_SECTION_SOLVED,
	JOURNAL_SECTION_MAIN,
];

const INVALID = 0xffffffff;

// GSUtils.cpp:1318–1340 and Actor.cpp:4100–4113. This is the verbal cue
// before the first DLG state, played without a spatial position. Audio
// resolves asynchronously, so it does not hold the dialogue open.
function greet(game, target) {
	const stats = target.stats;
	const flags = stats?.getStat(STAT.MC_FLAGS) ?? target.mcFlags;
	if (
		flags & MC_NO_TALK ||
		immobileTarget(target) ||
		(stats?.getStat(STAT.STATE_ID) ?? target.state) & STATE_CANTLISTEN ||
		target.appearanceFlags & 0x4000 // APP_NOTURN, Actor.h:210
	) {
		return;
	}
	// Actor.h:383/419–420. The CRE importer reads these from StrRefs
	// (CREImporter.cpp:1338–1340); tests may inject the same slots.
	const refs = target.verbalRefs ?? target.cre?.strrefs;
	const valid = (ref) => ref != null && ref >>> 0 !== INVALID;
	const slot =
		target.allegiance >= EA.EVILCUTOFF ? 61 : target.talkCount && valid(refs?.[62]) ? 62 : 0;
	const strref = refs?.[slot];
	if (!valid(strref)) return;
	if (game.subtitles) displayStringCore(game, target, { strref, flags: DS_CONSOLE | DS_SPEECH });
	if (game.onPlaySound && game.tlk?.getEntry) {
		void game.tlk.getEntry(strref).then(
			(entry) => {
				if (entry?.flags & TLK_FLAG_SOUND && entry.soundRef)
					game.onPlaySound({ resref: entry.soundRef, speech: true });
			},
			(error) =>
				mainLogger.warning("Dialog", "Could not load greeting {}: {}", strref, error.message),
		);
	}
}

/**
 * Loader with parse cache, mirroring createSpellLoader (spells.js:661):
 * scheduler bytes → parseDlg, `null` on any failure (GemRB GetDialog).
 * @param {{ getBytes: (ref: string, type: number) => Promise<Uint8Array|null|undefined> }} scheduler
 * @param {Record<string, number>} typeByExt TYPE_BY_EXT from @grb/core
 */
export function createDlgLoader(scheduler, typeByExt) {
	const cache = new Map();
	/** @returns {Promise<import("@grb/core").parseDlg extends any ? any : any>|null} */
	const load = async (resRef) => {
		const key = resRef.toUpperCase();
		if (cache.has(key)) return cache.get(key);
		let entry = null;
		try {
			const bytes = await scheduler.getBytes(key, typeByExt.dlg);
			if (bytes) {
				const { parseDlg } = await import("@grb/core");
				entry = parseDlg({ name: key, bytes });
			}
		} catch (err) {
			mainLogger.warning(
				"Resources",
				"dialog {} could not be loaded: {}",
				key,
				err instanceof BinaryFormatError ? err.message : String(err?.message ?? err),
			);
			entry = null;
		}
		mainLogger.log(
			LOG_LEVEL.DEBUG,
			"Dialog",
			"dialog {} loaded ({} states, {} transitions)",
			key,
			entry?.states?.length ?? 0,
			entry?.transitions?.length ?? 0,
		);
		cache.set(key, entry);
		return entry;
	};
	return {
		load,
		peek: (resRef) => cache.get(resRef.toUpperCase()),
		exists: async (resRef) => (await load(resRef)) !== null,
	};
}

/**
 * Lazy 2DA loader — GemRB's gamedata->LoadTable (which itself caches
 * TableMgr instances). Today only the banter lookup needs it (interdia.2da
 * via FindBanter, DialogHandler.cpp:183).
 * @param {{ getText: (ref: string, type: number) => Promise<string|null|undefined> }} scheduler
 * @param {Record<string, number>} typeByExt TYPE_BY_EXT from @grb/core
 */
export function createTableLoader(scheduler, typeByExt) {
	const cache = new Map();
	const load = async (resRef) => {
		const key = resRef.toUpperCase();
		if (cache.has(key)) return cache.get(key);
		let entry = null;
		try {
			const text = await scheduler.getText(key, typeByExt["2da"]);
			if (text) {
				const { parse2da } = await import("@grb/core");
				entry = parse2da(text, key);
			}
		} catch (err) {
			mainLogger.warning(
				"Resources",
				"table {} could not be loaded: {}",
				key,
				err instanceof BinaryFormatError ? err.message : String(err?.message ?? err),
			);
			entry = null;
		}
		cache.set(key, entry);
		return entry;
	};
	return { load, peek: (resRef) => cache.get(resRef.toUpperCase()) };
}

/** Text cache + await-safe tlk access (getString may be sync or async). */
async function resolveText(game, strRef) {
	if (typeof strRef !== "number" || strRef === INVALID || strRef < 0) return null;
	const tlk = game?.tlk;
	if (!tlk?.getString) return null;
	try {
		return (await tlk.getString(strRef)) ?? null;
	} catch {
		return null;
	}
}

/**
 * A dialog session — the ported shape of GemRB's Dialog + DialogHandler
 * state. Exactly one is `game.activeDialog` while a conversation runs.
 */
export class DialogSession {
	/**
	 * @param {{ game: object, speaker: object|null, target: object, resRef: string, dlg: object }} init
	 */
	constructor({ game, speaker, target, resRef, dlg }) {
		this.game = game;
		/** the player-controlled scriptable driving the conversation */
		this.speaker = speaker;
		/** NPC the dialog belongs to (conditions/actions evaluate on it) */
		this.target = target;
		this.resRef = resRef;
		this.dlg = dlg;
		/** current state record index, null once ended */
		this.stateIndex = null;
		/** transition indices currently selectable (DialogChoose's list) */
		this.validTransitions = [];
		/** per-dialog compile caches (GemRB compiles once at import) */
		this._conditions = new Map();
		this._actions = new Map();
	}

	get ended() {
		return this.stateIndex === null;
	}

	/**
	 * DF_FREEZE_SCRIPTS start condition port (DialogHandler.cpp:118–124):
	 * the conversation freezes the world unless the DLG header pause bits
	 * (low 3 — which also pick hostile-speaker behaviour) are set. GemRB
	 * ORs this into the GameControl dialogue flags when the dialog begins;
	 * the session is our GameControl, so it is exposed as a getter.
	 */
	get freezeScripts() {
		return (this.dlg.flags & 7) === 0;
	}

	/**
	 * Compile+cache a script-text blob into a condition record, or null when
	 * it means "no trigger" (missing/zero-length blob). GemRB semantics:
	 * a missing condition is skipped by FindFirstState and treated as always
	 * valid by GetDialogOptions; comment-only or all-uncompilable blobs
	 * compile to an empty trigger list, which evaluates TRUE
	 * (GameScript.cpp:2026, "a // comment counts as true()").
	 */
	conditionFor(text) {
		if (text === null || text === undefined || text === "") return null;
		if (this._conditions.has(text)) return this._conditions.get(text);
		const cond = compileTextCondition(text, this.game.scriptRegistry);
		this._conditions.set(text, cond);
		return cond;
	}

	actionsFor(text) {
		if (text === null || text === undefined || text.trim() === "") return null;
		if (this._actions.has(text)) return this._actions.get(text);
		const actions = compileTextActions(text, this.game.scriptRegistry);
		this._actions.set(text, actions);
		return actions;
	}

	/**
	 * Dialog::FindFirstState port: walk the import Order table; a state
	 * without a (valid) trigger condition is NOT selectable here, matching
	 * GemRB's `state->condition && …->Evaluate` check.
	 * @returns {number|null} state record index
	 */
	findFirstState() {
		const { order, states } = this.dlg;
		// Order slots for unreachable states stay 0 (zero-filled Order), so a
		// duplicate first-state candidate may be evaluated twice — same as
		// GemRB. No FindRandomState fallback here: GemRB's InitDialog path
		// only reports failure.
		for (let i = 0; i < order.length; i++) {
			const stateIdx = order[i];
			if (stateIdx < 0 || stateIdx >= states.length) continue;
			const cond = this.conditionFor(states[stateIdx].triggerText);
			if (!cond) continue;
			if (evaluate(cond, this.target, this.game)) return stateIdx;
		}
		return null;
	}

	/** Set the current state: display its line and compute selectable options. */
	setState(stateIndex) {
		this.stateIndex = stateIndex;
		const state = this.dlg.states[stateIndex];
		const first = state.firstTransition;
		const end = Math.min(first + state.transitionsCount, this.dlg.transitions.length);
		this.validTransitions = [];
		for (let t = first; t < end; t++) {
			const trans = this.dlg.transitions[t];
			// GetDialogOptions (DialogHandler.cpp:203–209): a transition is
			// selectable unless it has a trigger condition that evaluates
			// false — missing or empty conditions are always true.
			const cond = this.conditionFor(trans.conditionText);
			if (!cond || evaluate(cond, this.target, this.game)) this.validTransitions.push(t);
		}
		mainLogger.log(
			LOG_LEVEL.DEBUG,
			"Dialog",
			"{} state {} ({} options)",
			this.resRef,
			stateIndex,
			this.validTransitions.length,
		);
	}

	/**
	 * GemRB DialogHandler.cpp:195–226 (GetDialogOptions): scan the current
	 * state's selectable transitions from the top (descending slot order,
	 * "the order is descending (a la IE)"); the first one without text
	 * (textStrRef INVALID — textless transitions are never a clickable
	 * choice) ends the scan and *is* the pseudo option: FINAL becomes the
	 * end window (DF_OPENENDWINDOW), anything else the continue window
	 * (DF_OPENCONTINUEWINDOW). Clicking it selects that transition itself
	 * (DialogOption = x → DialogChoose). GemRB signals this through GUI
	 * flags; here it is returned as data so any host can present it.
	 * @returns {{slot: number, transition: number, kind: "end"|"continue", final: boolean}|null}
	 */
	autoOption() {
		if (this.ended) return null;
		for (let slot = this.validTransitions.length - 1; slot >= 0; slot--) {
			const t = this.validTransitions[slot];
			if (this.dlg.transitions[t].textStrRef === INVALID) {
				const final = (this.dlg.transitions[t].flags & DLG_TR_FINAL) !== 0;
				return { slot, transition: t, kind: final ? "end" : "continue", final };
			}
		}
		return null;
	}

	/**
	 * DialogChoose(-1)/options port: the selectable text options of the
	 * current state with their (resolved) text. Transitions without
	 * IE_DLG_TR_TEXT carry no clickable line (textStrRef invalidated at
	 * import), and like GemRB's descending scan the option list stops at the
	 * first textless transition — anything below it is never presented.
	 * @returns {Promise<Array<{slot: number, transition: number, text: string|null, textStrRef: number, journalStrRef: number, final: boolean, flags: number}>>}
	 */
	async options() {
		if (this.ended) return [];
		const auto = this.autoOption();
		// The descending scan breaks at the highest-slot textless transition,
		// so only text transitions above it are shown (BG2 authors put the
		// textless exit/continue transition at slot 0, options above it).
		const start = auto ? auto.slot + 1 : 0;
		const out = [];
		for (let slot = start; slot < this.validTransitions.length; slot++) {
			const t = this.validTransitions[slot];
			const trans = this.dlg.transitions[t];
			const text = await resolveText(this.game, trans.textStrRef);
			out.push({
				slot,
				transition: t,
				text,
				textStrRef: trans.textStrRef,
				journalStrRef: trans.journalStrRef,
				final: (trans.flags & DLG_TR_FINAL) !== 0,
				flags: trans.flags,
			});
		}
		return out;
	}

	/** Current speaker line (state StrRef), resolved through the TLK. */
	async currentText() {
		if (this.ended) return null;
		return resolveText(this.game, this.dlg.states[this.stateIndex].strRef);
	}

	/** Display the current state's line (InitDialog's DisplayString call). */
	async displayState() {
		const strRef = this.dlg.states[this.stateIndex]?.strRef;
		const text = await resolveText(this.game, strRef);
		mainLogger.log(
			LOG_LEVEL.DEBUG,
			"Dialog",
			"{} speaks {} {} {}",
			this.resRef,
			this.stateIndex,
			strRef,
			JSON.stringify(text ?? "<no tlk>"),
		);
		this.game.onDisplayString?.({
			owner: this.target,
			strRef: strRef ?? INVALID,
			strref: strRef ?? INVALID,
			kind: "speaker",
			text: text ?? undefined,
		});
		return text;
	}

	/**
	 * DialogChooseTransition port: apply the chosen option — journal text,
	 * party line, transition actions queued on the target (GemRB AddAction),
	 * FINAL/external-link/next-state handling. Deviation: GemRB's GUI passes
	 * the raw transition index into DialogChoose (the "DialogOption"
	 * dictionary set by GetDialogOptions); this API takes a slot into
	 * options()/autoOption()'s validTransitions list instead.
	 * @param {number} slot index into options()
	 * @returns {Promise<{ended: boolean, stateIndex?: number, redirectedTo?: string}>}
	 */
	async chooseOption(slot) {
		if (this.ended) return { ended: true };
		mainLogger.debug(
			"Dialog",
			"{} choose option {} (state {})",
			this.resRef,
			slot,
			this.stateIndex,
		);
		const t = this.validTransitions[slot];
		if (t === undefined) {
			// GemRB DialogChoose: an invalid selection warns and ends the
			// dialog ("There were no valid dialog options!" + OpenEndWindow).
			mainLogger.warning("Dialog", "There were no valid dialog options! ({})", slot);
			this.end();
			return { ended: true };
		}
		const trans = this.dlg.transitions[t];

		// Journal (UpdateJournalForTransition, DialogHandler.cpp:35–50):
		// section bits → enum, quest group in the transition flags' high
		// word, then the engine-side AddJournalEntry.
		if ((trans.flags & DLG_TR_JOURNAL) !== 0) {
			const sectionBits =
				((trans.flags & DLG_TR_UNSOLVED) !== 0 ? 1 : 0) |
				((trans.flags & DLG_TR_SOLVED) !== 0 ? 2 : 0);
			const group = (trans.flags >>> 16) & 0xffff; // ieByte(tr->Flags >> 16)
			this.game.addJournalEntry?.(trans.journalStrRef, JOURNAL_SECTION_MAP_BG2[sectionBits], group);
			const text = await resolveText(this.game, trans.journalStrRef);
			this.game.onDisplayString?.({
				owner: this.target,
				strref: trans.journalStrRef,
				kind: "journal",
				text: text ?? undefined,
			});
		}
		// Party line: the transition's own text (player's chosen answer).
		// GemRB prints the player's reply under the PLAYER's name, so the
		// owner is the dialog speaker (PC), not the NPC target.
		if ((trans.flags & DLG_TR_TEXT) !== 0) {
			const text = await resolveText(this.game, trans.textStrRef);
			this.game.onDisplayString?.({
				owner: this.speaker,
				strref: trans.textStrRef,
				kind: "party",
				text: text ?? undefined,
			});
		}

		// Actions run on the dialog target's script queue (AddAction path).
		const actions = this.actionsFor(trans.actionText);
		if (actions?.length) {
			mainLogger.log(
				LOG_LEVEL.DEBUG,
				"Dialog",
				"{} transition {} queues {} actions",
				this.resRef,
				t,
				actions.length,
			);
			this.target.queueActions?.(actions, this.game);
			// IE_DLG_TR_IMMEDIATE: run before the dialog continues
			// (DialogChooseTransition: target->ImmediateEvent()).
			if ((trans.flags & DLG_TR_IMMEDIATE) !== 0) this.target.processActions?.({});
		} else if ((trans.flags & DLG_TR_ACTION) !== 0) {
			mainLogger.log(
				LOG_LEVEL.DEBUG,
				"Dialog",
				"{} transition {} action failed to compile",
				this.resRef,
				t,
			);
		}

		// FINAL ends the conversation (checked after actions, like GemRB).
		if ((trans.flags & DLG_TR_FINAL) !== 0) {
			this.end();
			return { ended: true };
		}

		// External dialog link: a non-empty Dialog resref different from the
		// current one redirects the conversation (DialogChooseTransition).
		if (trans.dialog !== "" && trans.dialog.toUpperCase() !== this.resRef.toUpperCase()) {
			// GemRB's resolution chain (DialogHandler.cpp:330–348): current
			// area by dialog resref, then interdia.2da's banter mapping.
			// (PST's inventory-item dialog search needs AREA_OVERRIDE — out
			// of scope for BG2-era data.)
			let newTarget = this.game.findActorByDialogResRef?.(trans.dialog) ?? null;
			if (!newTarget) newTarget = await this.findBanterOwner(trans.dialog);
			if (!newTarget) {
				// GemRB: "Can't redirect dialog" + EndDialog.
				mainLogger.warning(
					"Dialog",
					"can't redirect dialog {} (no actor with dialog {})",
					this.resRef,
					trans.dialog,
				);
				this.end();
				return { ended: true };
			}
			this.end();
			const session = await openDialog({
				game: this.game,
				speaker: this.speaker,
				target: newTarget,
				dialogRef: trans.dialog,
				initialState: trans.stateIndex,
			});
			return session ? { ended: false, redirectedTo: trans.dialog } : { ended: true };
		}

		// Same-dialog continuation.
		const next = trans.stateIndex;
		if (next === INVALID || next >= this.dlg.states.length) {
			// No state to continue to: the conversation runs out (GemRB would
			// show an empty transcript and close).
			this.end();
			return { ended: true };
		}
		this.setState(next);
		await this.displayState();
		return { ended: false, stateIndex: next };
	}

	/** EndDialog port: clear state and detach from the world. */
	end() {
		// Scriptable-visible half of DialogHandler::EndDialog
		// (DialogHandler.cpp:131–172): both sides call LeftDialog(), storing
		// trigger_wasindialog for their next forced script pass
		// (DialogHandler.cpp:148–151). The rest of EndDialog is GemRB host
		// state we do not model here: dialog-flag clear (SetDialogueFlags(0,
		// SET) — our world derives the freeze from activeDialog === null),
		// originalTargetID, TextArea teardown, and the selection-circle
		// refresh (the renderer reads activeDialog directly).
		if (this.ended) return; // repeat end() calls must not re-fire scripts or logs
		this.speaker?.leftDialog?.();
		this.target?.leftDialog?.();
		this.stateIndex = null;
		this.validTransitions = [];
		if (this.game.activeDialog === this) this.game.activeDialog = null;
		mainLogger.message(
			"Dialog",
			"{} ended ({} ↔ {})",
			this.resRef,
			this.speaker ? describeActor(this.speaker) : "none",
			describeActor(this.target),
		);
	}

	/**
	 * DialogHandler::FindBanter port (DialogHandler.cpp:180–194): when no
	 * area actor owns a redirect dialog, interdia.2da may still assign it —
	 * the FILE column holds the dialog resref and the row name is the
	 * owning actor's script name (GemRB reads 25FILE for ToB; BG2/SOA here).
	 * The engine lets banter dialogs ride normal conversations, so this is
	 * a legitimate redirect target, not an error path.
	 */
	async findBanterOwner(dialog) {
		const table = await this.game.tableLoader?.load?.("interdia");
		if (!table) return null;
		const row = table.findRowByColumn("FILE", dialog);
		if (row < 0) return null;
		const scriptName = String(table.rowNames[row] ?? "");
		if (scriptName === "") return null;
		return this.game.findActorByScriptName?.(scriptName.toUpperCase()) ?? null;
	}
}

/** evaluateCondition indirection keeps the import surface small for tests. */
import { evaluateCondition } from "./script-runner.js";

const evaluate = (cond, owner, world) => evaluateCondition(cond, owner, world);

/**
 * Dialog::InitDialog + DialogHandler::StartDialog port (Dialog.cpp:51–100,
 * DialogHandler.cpp:55–128): load the .dlg, cross-set LastTalker, and pick
 * the opening state via FindFirstState unless an `initialState` is given
 * (external dialog links). An empty/"*" dialogRef
 * falls back to the target's CRE dialog field — GemRB does that lookup in
 * the callers (e.g. GameScript::StartDialogue), we absorb it here.
 * @returns {Promise<DialogSession|null>}
 */
export async function openDialog({
	game,
	speaker,
	target,
	dialogRef = "",
	initialState,
	talkCount = false,
} = {}) {
	if (!target) {
		// GemRB: "invalid dialog object"
		mainLogger.warning("Dialog", "InitDialog without a target");
		return null;
	}
	let resRef = String(dialogRef ?? "").trim();
	if (resRef === "" || resRef === "*") resRef = String(target.dialogResRef ?? "").trim();
	if (resRef === "") {
		// GemRB: "no dialog object specified, dialog will not run"
		mainLogger.log(LOG_LEVEL.DEBUG, "Dialog", "no dialog specified for target; aborting");
		return null;
	}
	if (
		initialState === undefined &&
		speaker !== target &&
		target.type === TYPE.ACTOR &&
		!game.cutSceneMode
	)
		greet(game, target);
	const dlg = await game.dlgLoader?.load(resRef);
	if (!dlg) {
		mainLogger.warning(
			"Dialog",
			"{}: dialog resource not found — conversation with {} aborted",
			resRef,
			describeActor(target),
		);
		return null;
	}

	const session = new DialogSession({ game, speaker, target, resRef, dlg });

	// LastTalker cross-set (DialogHandler.cpp:77–82, inside StartDialog):
	// each side remembers the other's *globalId* (objects.LastTalker feeds
	// the LastTalkedToBy object selector, Objects.cpp:424–437). GemRB only
	// does it for actor targets, which every dialog here has.
	if (speaker) speaker.lastTalker = target.globalId;
	target.lastTalker = speaker?.globalId ?? 0;

	const stateIndex =
		initialState !== undefined && initialState < dlg.states.length
			? initialState
			: session.findFirstState();
	if (stateIndex === null || stateIndex === undefined) {
		mainLogger.warning("Dialog", "{}: could not find a proper state to run!", resRef);
		return null;
	}

	// DialogHandler.cpp:230–255: count the successful talk after checking
	// the entry conditions. BG2 stops the target's previous orders here.
	if (talkCount) target.talkCount = (target.talkCount ?? 0) + 1;
	if (initialState === undefined && !(target.internalFlags & IF_NOINT)) {
		target.stop?.();
		target.movable?.stop?.(); // Movable.cpp:943–947
	}
	// Publish after the opening state exists so hosts can render it as soon
	// as they observe the new session.
	session.setState(stateIndex);
	game.activeDialog = session;
	mainLogger.message(
		"Dialog",
		"{} started ({} ↔ {}) — state {}",
		resRef,
		speaker ? describeActor(speaker) : "none",
		describeActor(target),
		stateIndex,
	);
	await session.displayState();
	return session;
}

/**
 * Register the dialog-only opcodes. EndDialogue has no ACTION.ids entry
 * (BG2 disc census over ACTION.ids: 8 Dialogue, 150 StartStore, 198
 * StartDialogueNoSet, 265 DialogueForceInterrupt, 267
 * StartDialogueNoSetInterrupt — no EndDialogue) and no GemRB C++ handler,
 * so it dispatches through the executor's name fallback (scriptable.js
 * processActions).
 *
 * ROUND-59 FIX: this function used to (re-)register naive handlers for
 * dialogue/startdialogue/startdialoguenoset "last", silently overriding
 * the BD-law bindings in script-actions.js (beginConversation →
 * DialogHandler-side semantics, target-busy refusal, talkCount). Since
 * the disc scripts use those ids constantly, every greeting skipped the
 * approach/talkCount/no-interrupt law. They are ported there and are not
 * touched here anymore.
 * @param {object} registry buildScriptRegistry result
 */
export function registerDialogActions(registry) {
	registry.actionsByName.set("enddialogue", ({ world }) => {
		world.activeDialog?.end();
		return "done";
	});
}
