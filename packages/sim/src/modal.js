// Modal ability state machine — Actor::SetModal (Actor.cpp:6557–6614) and the
// Modal enum (Actor.h:50–58). The foundational state layer the modal abilities
// (bard song / detect traps / stealth / turn undead / shaman dance) build on;
// the per-tick modal-spell processing and the ModalStates table are follow-ups.
// SPDX-License-Identifier: GPL-2.0-or-later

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

/** The Modal struct (Actor.h:293 + the FirstApply/Spell/Lingering fields),
 * zero-initialized. Stored on actor.modal. */
export function makeModalState() {
	return {
		state: MODAL.NONE,
		firstApply: false,
		spell: null,
		lingeringSpell: null,
		lingeringCount: 0,
	};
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
