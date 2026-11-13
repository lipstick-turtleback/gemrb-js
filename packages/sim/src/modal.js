// Modal ability state machine — Actor::SetModal (Actor.cpp:6557–6614),
// SetModalSpell (:6616–6631), the Modal enum (Actor.h:50–58) and the modal.2da
// table (ReadModalStates, Actor.cpp:1634–1651). The foundational state layer the
// modal abilities (bard song / detect traps / stealth / turn undead / shaman
// dance) build on; the per-tick modal-spell processing (UpdateModalState) is a
// follow-up.
// SPDX-License-Identifier: GPL-2.0-or-later

import { parse2da, UNHARDCODED_BG2 } from "@grb/core";
import { resetCommentTime } from "./banter.js";
import { immobileTarget, isInvisibleTo, luckyRoll } from "./combat.js";
import { ACT_STEALTH, EA } from "./constants.js";
import { FX_DURATION } from "./effects.js";
import { FEAT, hasFeat } from "./feats.js";
import { applySpellEffects, ensureFxqueue, getHeaderIndexFromLevel } from "./spells.js";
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
 * (:6580–6585), the LingeringSong limb (:6588–6591, the actor.lingeringSong feat
 * seam), and applies the selected-actor toggle law (same state twice → None
 * unless force, :6605–6610). Deviations: the leaving-message / action-bar display
 * (:6593–6603, the onModalChange host seam) and IsSelected (the `selected`
 * option — selection is host-side) are seamed; HasFeat reads actor.lingeringSong.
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
	// :6588–6591 LingeringSong: leaving BattleSong with the feat keeps the song
	// running for 2 more rounds (UpdateModalState applies LingeringSpell per round).
	// HasFeat(Feat::LingeringSong) reads the IE_FEATS bitfield (feats.js); the
	// actor.lingeringSong boolean seam is kept as a host convenience fallback.
	const lingering = hasFeat(actor, FEAT.LingeringSong) || actor.lingeringSong;
	if (modal.state === MODAL.BATTLE_SONG && newstate !== MODAL.BATTLE_SONG && lingering) {
		modal.lingeringSpell = modal.spell;
		modal.lingeringCount = 2;
	}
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

/** VOODOO_VISUAL_RANGE (Interface.cpp:1595) — the broad seenby query radius. */
const VOODOO_VISUAL_RANGE = 34;
/** ref_lightness (Actor.cpp:53) — the reference light level for the hide chance. */
const REF_LIGHTNESS = 43;

/**
 * Actor::SeeAnyOne (Actor.cpp:11067–11097) — does the actor see an enemy
 * (enemy=true, seenby=false) or is it seen by an enemy (seenby=true)? The GA
 * flag EA filter (ValidTarget, Actor.cpp:6264–6275): a good hider (EA ≤
 * GOODCUTOFF) looks for evil actors (GA_NO_ALLY|GA_NO_NEUTRAL); an evil hider
 * (EA ≥ EVILCUTOFF) looks for good/party actors (GA_NO_ENEMY|GA_NO_NEUTRAL); a
 * neutral has no enemy. Deviations: GA_NO_UNSCHEDULED (the schedule/avatar-removal
 * filter) is unported (no schedule system); the seenby radius uses the fixed
 * VOODOO_VISUAL_RANGE/2 broad filter then each watcher's own visualRange/2.
 */
export function seeAnyOne(actor, enemy, seenby, game) {
	const map = actor.map ?? game?.maps?.find((m) => m.actors?.includes(actor));
	if (!map || !actor.pos) return false;
	const ea = actor.stats?.getStat(STAT.EA) ?? actor.allegiance ?? 0;
	let lookForEvil = true;
	if (enemy) {
		if (ea >= EA.EVILCUTOFF) lookForEvil = false;
		else if (ea <= EA.GOODCUTOFF) lookForEvil = true;
		else return false; // :11081 neutrals got no enemy
	}
	const broadRadius = seenby
		? VOODOO_VISUAL_RANGE / 2
		: (actor.stats?.getStat(STAT.VISUALRANGE) ?? 0) / 2;
	for (const other of map.actors) {
		if (other === actor || other.dead || !other.pos) continue; // GA_NO_SELF | GA_NO_DEAD
		const oea = other.stats?.getStat(STAT.EA) ?? other.allegiance ?? 0;
		const inParty = other.isPC || game?.party?.includes(other);
		if (enemy) {
			if (oea > EA.GOODCUTOFF && oea < EA.EVILCUTOFF) continue; // GA_NO_NEUTRAL
			if (lookForEvil) {
				if (inParty || oea <= EA.GOODCUTOFF) continue; // GA_NO_ALLY
			} else if (!inParty && oea >= EA.EVILCUTOFF) continue; // GA_NO_ENEMY
		}
		if (!seenby && isInvisibleTo(other, actor)) continue; // GA_NO_HIDDEN
		const dist = Math.hypot(other.pos.x - actor.pos.x, other.pos.y - actor.pos.y);
		if (dist > broadRadius) continue;
		if (seenby) {
			// :11091 WithinRange(toCheck, Pos, toCheck->GetVisualRange()/2)
			const watcherRange = (other.stats?.getStat(STAT.VISUALRANGE) ?? 0) / 2;
			if (dist > watcherRange) continue;
		}
		return true;
	}
	return false;
}

/**
 * HideFailed (Actor.cpp:11036–11064) — applies a 1-round DisableButton
 * (op 144, ACT_STEALTH) effect so the stealth button stays disabled for a round.
 * The 3ed roll-feedback messages (:11042+) are dead on BG2.
 */
export function hideFailed(actor, game) {
	const fx = {
		opcode: 144,
		target: 2,
		parameter1: 0,
		parameter2: ACT_STEALTH,
		timingMode: FX_DURATION.INSTANT_LIMITED,
		duration: game?.time?.roundSec ?? 6, // :11039 round_sec (seconds; prepareDuration ×tps)
		resistance: 0,
		resource: "",
		source: "HideFailed",
	};
	ensureFxqueue(actor).applyEffectOnTarget(fx, actor, game);
}

/**
 * Actor::TryToHide (Actor.cpp:11099–11168) — the Stealth modal's hide-in-shadows
 * skill check, BG2 (non-3ed) path. GetArmorSkillPenalty is 0 on BG2 (:11382), so
 * the roll is LuckyRoll(1,100,0); a raw 1 is a critical failure. An enemy seeing
 * the hider (SeeAnyOne(true,true)) fails the hide unless the hider is a
 * shadowdancer (hide in plain sight). The chance scales with the spot's light
 * level. Deviations: GetLightLevel reads the map.getLightLevel seam (the lightmap
 * is unported; default ref_lightness=43 → no light penalty); GetThiefLevel reads
 * the actor.thiefLevel seam (no class-level system); the 3ed branches
 * (TryToHideIWD2, crelight, d20) are dead on BG2; the Hide verbal rides
 * onModalFeedback. A host/test may still override via actor.tryToHide.
 */
export function tryToHide(actor, game) {
	if (actor.tryToHide) return actor.tryToHide();
	const stats = actor.stats;
	// :11101 the stealth button is disabled (a recent failed hide).
	if ((stats?.getStat(STAT.DISABLEDBUTTON) ?? 0) & (1 << ACT_STEALTH)) {
		hideFailed(actor, game);
		return false;
	}
	// :11116 roll = LuckyRoll(1, 100, GetArmorSkillPenalty(0)=0 on BG2).
	const roll = luckyRoll({
		rng: game?.rng ?? Math.random,
		roller: actor,
		dice: 1,
		sides: 100,
		add: 0,
	});
	if (roll === 1) {
		// :11118 critical failure.
		hideFailed(actor, game);
		return false;
	}
	const seen = seeAnyOne(actor, true, true, game); // :11126
	const skill = stats?.getStat(STAT.STEALTH) ?? 0; // :11132 IE_STEALTH (BG2)
	// :11136 shadowdancer hide-in-plain-sight.
	const shadow = (actor.thiefLevel ?? 0) && ((stats?.getStat(STAT.KIT) ?? 0) & 0xffffbfff) === 0x21;
	if (seen && !shadow) hideFailed(actor, game); // :11137 (reason 1)
	// :11143–11147 the spot's light level scales the chance.
	const lightness = game?.currentMap?.getLightLevel?.(actor.pos) ?? REF_LIGHTNESS;
	const lightDiff = Math.trunc(
		Math.trunc(((lightness - REF_LIGHTNESS) * 100) / (100 - REF_LIGHTNESS)) / 2,
	);
	const chance = Math.trunc(((100 - lightDiff) * skill) / 100);
	if (roll > chance) {
		// :11158 failed the skill check (reason 0).
		hideFailed(actor, game);
		return false;
	}
	game?.onModalFeedback?.({ actor, kind: "hide" }); // :11162 VerbalConstant(Hide)
	return true;
}

/**
 * Actor::ModalSpellSkillCheck (Actor.cpp:11009–11034) — the per-state skill gate
 * UpdateModalState runs before applying the modal spell. BattleSong needs a bard
 * level and no silence; DetectTraps/TurnUndead need their skill stat > 0; Stealth
 * runs TryToHide; ShamanDance always passes; None/default fails. Deviations:
 * GetBardLevel (GetClassLevel(ISBARD), Actor.h:1014) reads the actor.bardLevel
 * seam (the class-level system is unported); the Stealth TryToHide is ported
 * (round 284, the BG2 hide-in-shadows skill check).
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

/**
 * Actor::ApplyModal (Actor.cpp:8062–8078). Applies the modal spell by the
 * ModalStates aoe_spell routing: 1 → at the caster's Pos (ApplySpellPoint),
 * 2 → to each living actor within visualRange/2 (iwd2 songs), else (0) → on
 * self. Deviation: the spell is read from the hot cache (spellLoader.peek); a
 * cold cache kicks the async load and skips this application (the sim's
 * async-load deviation, same as the cast/surge patterns). The point route passes
 * opts.position (the sim has no separate ApplySpellPoint area target).
 */
export function applyModal(actor, modalSpellResRef, game) {
	const modal = actor.modal;
	if (!modal || !modalSpellResRef || modalSpellResRef === "*") return;
	ensureModalStates(game);
	const aoe = game?.modalStates?.[modal.state]?.aoe_spell ?? 0;
	const loader = game?.spellLoader;
	const spell = loader?.peek?.(modalSpellResRef);
	if (!spell) {
		loader?.load?.(modalSpellResRef); // cold cache — kick the load
		return;
	}
	const hi = getHeaderIndexFromLevel(spell.extHeaders, 0, spell.flags);
	if (aoe === 1) {
		// :8065 ApplySpellPoint at Pos.
		applySpellEffects(actor, spell, hi, 0, actor, game, { position: actor.pos });
	} else if (aoe === 2) {
		// :8071–8074 actors within visualRange/2 (GA_NO_DEAD).
		const map = actor.map ?? game?.maps?.find((m) => m.actors?.includes(actor));
		const radius = (actor.stats?.getStat(STAT.VISUALRANGE) ?? 0) / 2;
		for (const n of map?.actors ?? []) {
			if (n.dead || !n.pos || !actor.pos) continue;
			if (Math.hypot(n.pos.x - actor.pos.x, n.pos.y - actor.pos.y) <= radius) {
				applySpellEffects(actor, spell, hi, 0, n, game);
			}
		}
	} else {
		applySpellEffects(actor, spell, hi, 0, actor, game); // :8076 self
	}
}

/**
 * Actor::UpdateModalState (Actor.cpp:7975–8060) — the per-tick modal processing.
 * Once per tick (:7977), on the combat-round boundary (:7982/:8015) it applies
 * the lingering spell, then (unless disabled by immobility / a blocking state,
 * :8027) the modal spell when ModalSpellSkillCheck passes, with entering/failed
 * feedback, and resets the party comment times (:8058). Deviations: the
 * AUTOSEARCH_HIDDEN limb (:7987) is dead on BG2; the StopAttack hack (:7995–8005,
 * objects.LastTarget / Timers.lastAttack) is unported; GetAdjustedTime uses the
 * round size directly; the feedback display rides the onModalFeedback host seam.
 */
export function updateModalState(actor, gameTime, game) {
	const modal = actor.modal;
	if (!modal) return;
	if (modal.lastApplyTime === gameTime) return; // :7977
	const roundSize = game?.time?.roundSize ?? 60;
	const roundFraction = (gameTime - modal.lastApplyTime) % roundSize; // :7982
	if (modal.state === MODAL.NONE && !modal.lingeringCount) return; // :8007
	if (roundFraction !== 0) return; // :8015 round start only
	// :8017–8020 lingering modal spells (iwd2 bard song).
	if (modal.lingeringCount && modal.lingeringSpell) {
		modal.lingeringCount--;
		applyModal(actor, modal.lingeringSpell, game);
	}
	if (modal.state === MODAL.NONE) return; // :8021
	// :8027 immobility + the blocking states (NOT DISABLED/FROZEN/PETRIFIED).
	const state = actor.stats?.getStat(STAT.STATE_ID) ?? 0;
	const blocked =
		STATE.CONFUSED | STATE.DEAD | STATE.HELPLESS | STATE.PANIC | STATE.BERSERK | STATE.SLEEP;
	if (immobileTarget(actor) || state & blocked) return;
	modal.lastApplyTime = gameTime; // :8032
	if (!modal.spell || modal.spell === "*") {
		modal.spell = "*"; // :8034–8036 not set — warn (host seam), no application
	} else if (modalSpellSkillCheck(actor, game)) {
		applyModal(actor, modal.spell, game); // :8039
		const feedback = game?.modalStates?.[modal.state]?.repeat_msg || modal.firstApply; // :8042
		modal.firstApply = false; // :8043
		if (feedback) game?.onModalFeedback?.({ actor, kind: "entering", state: modal.state }); // :8044–8047
	} else {
		game?.onModalFeedback?.({ actor, kind: "failed", state: modal.state }); // :8049–8052
		modal.state = MODAL.NONE; // :8053
	}
	// :8058 ResetPartyCommentTimes — keep the party quiet on long recon missions.
	for (const pc of game?.party ?? []) resetCommentTime(pc, game);
}
