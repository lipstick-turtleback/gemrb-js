// Modal ability state machine — Actor::SetModal (Actor.cpp:6557–6614),
// SetModalSpell (:6616–6631), the Modal enum (Actor.h:50–58) and the modal.2da
// table (ReadModalStates, Actor.cpp:1634–1651). The foundational state layer the
// modal abilities (bard song / detect traps / stealth / turn undead / shaman
// dance) build on; the per-tick modal-spell processing (UpdateModalState) is a
// follow-up.
// SPDX-License-Identifier: GPL-2.0-or-later

import { parse2da, UNHARDCODED_BG2 } from "@grb/core";
import { STAT, STATE } from "./stats.js";

/** Modal enum (Actor.h:50–58). */
export const MODAL = {
	NONE: 0,
	BATTLE_SONG: 1,
	DETECT_TRAPS: 2,
	STEALTH: 3,
	TURN_UNDEAD: 4,
	SHAMAN_DANCE: 5,
};

/** ModalStateCheck opcode (fx_modal_movement_check, FXOpcodes.cpp:607 — 0x16b). */
export const OPCODE_MODAL_STATE_CHECK = 363;

/** The ModalState struct (Actor.h:292–299), zero-initialized. Stored on
 * actor.modal. (FirstApply starts true upstream; setModal arms it on a change.) */
export function makeModalState() {
	return {
		state: MODAL.NONE,
		firstApply: false,
		spell: null,
		lingeringSpell: null,
		lingeringCount: 0,
		lastApplyTime: 0,
	};
}

/**
 * ReadModalStates (Actor.cpp:1634–1651): parse the modal.2da engine table
 * (vendored under core data/) into game.modalStates, indexed by the Modal enum.
 * Columns: SPELL / ACTION / STR_ON / STR_OFF / STR_FAIL / AOESPELL / REPEAT_MSG.
 * The table ships 5 rows (NONE..TURNUNDEAD); ShamanDance (row 5) is absent, so it
 * reads the "*" default — faithful to QueryField past the row count. A host may
 * inject game.modalStates to override.
 */
export function ensureModalStates(game) {
	if (!game || game.modalStates) return;
	const text = UNHARDCODED_BG2["modal.2da"];
	if (!text) return;
	const table = parse2da(text, "modal");
	const states = [];
	for (let i = 0; i <= MODAL.SHAMAN_DANCE; i++) {
		const row = table.getRowByIndex(i) ?? [];
		states.push({
			spell: row[0] ?? "*",
			action: row[1] ?? "*",
			entering_str: row[2] ?? "0",
			leaving_str: row[3] ?? "0",
			failed_str: row[4] ?? "0",
			aoe_spell: Number.parseInt(row[5] ?? "0", 10) || 0,
			repeat_msg: Number.parseInt(row[6] ?? "0", 10) || 0,
		});
	}
	game.modalStates = states;
}

/**
 * Actor::SetModalSpell (Actor.cpp:6616–6631). Resolves the modal spell to apply
 * once per round: an explicit spell wins (:6618–6619); an out-of-range state
 * resets it (:6621–6622); BattleSong uses the actor's BardSong when set
 * (:6624–6626); otherwise the modal.2da row's SPELL (:6628).
 * @param {object} actor
 * @param {number} state a MODAL value
 * @param {string|null} spell an explicit modal spell resref (or null)
 * @param {object} [game]
 */
export function setModalSpell(actor, state, spell, game) {
	if (!actor.modal) actor.modal = makeModalState();
	const modal = actor.modal;
	if (spell) {
		modal.spell = spell; // :6619
	} else if (!Number.isInteger(state) || state < MODAL.NONE || state > MODAL.SHAMAN_DANCE) {
		modal.spell = null; // :6622 (size_t(state) >= Modal::count)
	} else {
		if (state === MODAL.BATTLE_SONG && actor.bardSong) {
			modal.spell = actor.bardSong; // :6625
			return;
		}
		ensureModalStates(game);
		modal.spell = game?.modalStates?.[state]?.spell ?? null; // :6628
	}
}

/**
 * Actor::SetModal (Actor.cpp:6557–6614). Validates the state, arms FirstApply on
 * a change, drops the ModalStateCheck effect's source spell when turning off
 * (:6580–6585), and applies the selected-actor toggle law (same state twice →
 * None unless force, :6605–6610). Deviations: the LingeringSong feat limb
 * (:6588–6591, no feat system), the leaving-message / action-bar display
 * (:6593–6603, the onModalChange host seam), and IsSelected (the `selected`
 * option — selection is host-side) are unported/seamed.
 * @param {object} actor
 * @param {number} newstate a MODAL value
 * @param {{force?: boolean, selected?: boolean, game?: object}} [opts]
 */
export function setModal(actor, newstate, { force = false, selected = false, game } = {}) {
	// :6559–6574 the switch validates the state; default → return (no-op).
	if (!Number.isInteger(newstate) || newstate < MODAL.NONE || newstate > MODAL.SHAMAN_DANCE) {
		return;
	}
	if (!actor.modal) actor.modal = makeModalState();
	const modal = actor.modal;
	if (modal.state !== newstate) {
		modal.firstApply = true; // :6577
		// :6580–6585 turning off removes the ModalStateCheck effect and every
		// other effect its source spell applied.
		if (newstate === MODAL.NONE) {
			const fx = actor.fxqueue?.hasEffectByOpcode?.(OPCODE_MODAL_STATE_CHECK);
			if (fx) actor.fxqueue.removeAllEffectsBySource(fx.sourceRef);
		}
	}
	// :6588–6591 LingeringSong (BattleSong → LingeringSpell/Count=2) — unported.
	if (selected) {
		// :6593–6603 leaving message + action-bar refresh — host seam.
		game?.onModalChange?.({ actor, from: modal.state, to: newstate });
		// :6605–6610 same state twice toggles to None unless forced.
		modal.state = !force && modal.state === newstate ? MODAL.NONE : newstate;
	} else {
		modal.state = newstate; // :6612
	}
}

/**
 * CheckSilenced (Actor.cpp:4215–4220): the STATE_SILENCED gate. Deviations: the
 * SubvocalCasting feat (:4217) and SS_VOCALIZE spell-state (:4218) exemptions are
 * follow-ups (no feat / spell-state system).
 */
export function checkSilenced(actor) {
	return ((actor.stats?.getStat(STAT.STATE_ID) ?? 0) & STATE.SILENCED) !== 0;
}

/**
 * TryToHide — the hide-in-shadows skill check (Actor.cpp:11036+, HideFailed /
 * SeeAnyOne). Unported follow-up: returns false (the Stealth modal fails its
 * skill check until it lands). A host/test may override via actor.tryToHide.
 */
export function tryToHide(actor, _game) {
	return actor.tryToHide?.() ?? false;
}

/**
 * Actor::ModalSpellSkillCheck (Actor.cpp:11009–11034) — the per-state skill gate
 * UpdateModalState runs before applying the modal spell. BattleSong needs a bard
 * level and no silence; DetectTraps/TurnUndead need their skill stat > 0; Stealth
 * runs TryToHide; ShamanDance always passes; None/default fails. Deviations:
 * GetBardLevel (GetClassLevel(ISBARD), Actor.h:1014) reads the actor.bardLevel
 * seam (the class-level system is unported); the Stealth TryToHide is a follow-up.
 * @param {object} actor
 * @param {object} [game]
 */
export function modalSpellSkillCheck(actor, game) {
	const modal = actor.modal;
	if (!modal) return false;
	switch (modal.state) {
		case MODAL.BATTLE_SONG: {
			if (!(actor.bardLevel ?? 0)) return false; // :11013 GetBardLevel()
			const silenced = checkSilenced(actor); // :11014
			if (silenced) game?.onModalFeedback?.({ actor, kind: "BardSongSilenced" }); // :11015
			return !silenced; // :11016
		}
		case MODAL.DETECT_TRAPS:
			return (actor.stats?.getStat(STAT.TRAPS) ?? 0) > 0; // :11020
		case MODAL.TURN_UNDEAD:
			return (actor.stats?.getStat(STAT.TURNUNDEADLEVEL) ?? 0) > 0; // :11023
		case MODAL.STEALTH:
			return tryToHide(actor, game); // :11026
		case MODAL.SHAMAN_DANCE:
			return true; // :11028
		default:
			return false; // :11030–11032 None/default
	}
}
