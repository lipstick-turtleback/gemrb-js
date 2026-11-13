// Post-change functions (PCFs) — port of GemRB `core/Scriptable/Actor.cpp`
// post_change_functions handlers. The RefreshEffects PCF loop (map.js, round 296)
// dispatches these via game.pcfRegistry (Map stat → handler) for changed stats.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	ACT_CAST,
	ACT_STEALTH,
	ACT_TURN,
	MC_FALLEN_PALADIN,
	MC_FALLEN_RANGER,
} from "./constants.js";
import { getHappiness } from "./dialog.js";
import { FX_DURATION } from "./effects.js";
import { ensureFxqueue, OPCODE_PANIC } from "./spells.js";
import { STAT, STATE } from "./stats.js";

// 10 * miscrule.2da REPUTATION_FALL_CUT_OFF(6) — the ×10 reputation scale.
const REPUTATION_FALL_CUT_OFF = 60;

/** Apply a permanent op-144 DisableButton effect for an action-bar button. The
 * upstream AddEffect lands it on the next refresh; applyEffectOnTarget applies it
 * now (and queues it) — equivalent for a permanent effect. */
function disableButton(actor, button, game) {
	ensureFxqueue(actor).applyEffectOnTarget(
		{
			opcode: 144,
			target: 2,
			parameter1: 0,
			parameter2: button,
			timingMode: FX_DURATION.INSTANT_PERMANENT,
			duration: 0,
			resistance: 0,
			probabilityRangeMin: 0,
			probabilityRangeMax: 100,
			diceThrown: 0,
			diceSides: 0,
			savingThrowType: 0,
			savingThrowBonus: 0,
			isVariable: 0,
		},
		actor,
		game,
	);
}

/**
 * GameScript::RemovePaladinHood (Actions.cpp:4076–4089): a fallen paladin loses the
 * kit (ApplyKit seam), gains MC_FALLEN_PALADIN, and the turn/cast buttons disable.
 * Deviation: ApplyKit (kit removal) is the actor.applyKit host seam; the PaladinFall
 * feedback rides game.onDisplayString.
 */
export function removePaladinHood(actor, game) {
	actor.applyKit?.(true, "PALADIN"); // :4082 ApplyKit seam
	actor.mcFlags = (actor.mcFlags ?? 0) | MC_FALLEN_PALADIN; // :4083
	disableButton(actor, ACT_TURN, game); // :4084
	disableButton(actor, ACT_CAST, game); // :4086
	if (actor.isPC) game?.onDisplayString?.({ kind: "paladinFall", actor }); // :4088
}

/**
 * GameScript::RemoveRangerHood (Actions.cpp:4091–4104): a fallen ranger loses the
 * kit (ApplyKit seam), gains MC_FALLEN_RANGER, and the stealth/cast buttons disable.
 */
export function removeRangerHood(actor, game) {
	actor.applyKit?.(true, "RANGER"); // :4097 ApplyKit seam
	actor.mcFlags = (actor.mcFlags ?? 0) | MC_FALLEN_RANGER; // :4098
	disableButton(actor, ACT_STEALTH, game); // :4099
	disableButton(actor, ACT_CAST, game); // :4101
	if (actor.isPC) game?.onDisplayString?.({ kind: "rangerFall", actor }); // :4103
}

/**
 * pcf_reputation (Actor.cpp:905–931): when a party member's reputation drops to/below
 * the fall cutoff, a ranger/paladin falls (RemoveRangerHood/RemovePaladinHood) unless
 * the kit's fallen-table FALLEN column exempts it; then UpdateHappiness. Deviations:
 * GetRangerLevel/GetPaladinLevel read actor.rangerLevel/actor.paladinLevel seams; the
 * fallen table is game.fallenTable (kit name → FALLEN value); GetKitName reads
 * actor.kitName.
 */
export function pcfReputation(actor, oldValue, newValue, game) {
	if (oldValue === newValue) return; // :908
	if (actor.isPC && newValue <= REPUTATION_FALL_CUT_OFF) {
		// :909
		let match = 0;
		if (actor.rangerLevel)
			match = 1; // :911
		else if (actor.paladinLevel) match = 2; // :913
		if (match === 0) return; // :916
		const fallen = game?.fallenTable; // :919
		if (fallen && fallen[actor.kitName] === 0) return; // :922 FALLEN==0 exempts
		if (match === 1)
			removeRangerHood(actor, game); // :925
		else removePaladinHood(actor, game); // :927
	}
	updateHappiness(actor, game); // :930
}

/**
 * pcf_gold (Actor.cpp:1277–1287): a party member automatically donates their
 * carried gold to the party pool (a GemRB convenience, not the original engine).
 * UseAsLibrary (test runners) disables it so saves appear identical. The gold is
 * read from the BASE stat (the upstream reads BaseStats[IE_GOLD]) and zeroed.
 */
export function pcfGold(actor, _oldValue, _newValue, game) {
	if (!actor.isPC || game?.useAsLibrary) return; // :1282 InParty && !UseAsLibrary
	const gold = actor.stats?.getBase(STAT.GOLD) ?? 0;
	game.addGold(gold); // :1284
	actor.stats?.setBase(STAT.GOLD, 0); // :1285
}

/**
 * UpdateHappiness (Actor.cpp:870–902) — the companion-approval mechanic: a party
 * member's happiness tracks the party reputation via the happy table (GetHappiness,
 * r291); a change plays a verbal constant and, at the −300 breaking point, the
 * companion leaves the party (the protagonist never does). Deviations: the HAPPINESS
 * feature is BG2-on (assumed); PCStats.Happiness is actor.happiness; the verbal
 * constants ride the game.onVerbal host seam and LeaveParty the game.onLeaveParty
 * seam (rule 5); the IgnoreReputationBreakingPoint effect is not in bg2/effects.ids
 * (an IWD2 generic) — a follow-up; the startup `Ticks` guard reads actor.ticks.
 */
export function updateHappiness(actor, game) {
	if (!actor.isPC) return; // :872 InParty
	const newHappiness = getHappiness(actor, game.reputation, game); // :876
	if (newHappiness === (actor.happiness ?? 0)) return; // :877
	actor.happiness = newHappiness; // :879
	if (!actor.ticks) return; // :880 skip feedback on startup
	switch (newHappiness) {
		case -80: // :885
			game.onVerbal?.({ actor, verbal: "unhappy" });
			break;
		case -160: // :888
			game.onVerbal?.({ actor, verbal: "unhappySerious" });
			break;
		case -300: // :891 breaking point
			game.onVerbal?.({ actor, verbal: "breakingPoint" });
			if (game.party?.[0] !== actor) game.onLeaveParty?.(actor); // :894 (not PC(0))
			break;
		case 80: // :896
			game.onVerbal?.({ actor, verbal: "happy" });
			break;
		default:
			break; // :900 case 0
	}
}

/**
 * pcf_morale (Actor.cpp) — the morale-break / recovery mechanic. ShouldModifyMorale
 * is BG2-true (the pst/HoF branches are dead). Base morale clamps to [0,20]; when
 * morale falls to/below MORALEBREAK (and not already panicked / overridden) the actor
 * panics (op-24 flee from LastAttacker); when a panicked actor's morale rises back
 * above the break it recovers (clear STATE_PANIC + actions). Deviations: the
 * ACF_OVERRIDE current-action flag and the random PanicMode (1–3) are simplified —
 * the panic rides the op-24 effect; LastAttacker is the sim's attacker reference.
 */
export function pcfMorale(actor, oldValue, newValue, game) {
	const stats = actor.stats;
	if (!stats) return; // ShouldModifyMorale (BG2 → true)
	if ((stats.getBase(STAT.MORALE) | 0) < 0) {
		stats.setBase(STAT.MORALE, 0);
		stats.setModifiedRaw(STAT.MORALE, 0);
	}
	const diff = newValue - oldValue;
	const overriding =
		game?.cutSceneMode || (game?.stateOverrideFlag && game?.stateOverrideTime) || oldValue === 0; // first run
	const panicked = (stats.getBase(STAT.STATE_ID) & STATE.PANIC) !== 0;
	const morale = stats.getStat(STAT.MORALE);
	const moraleBreak = stats.getStat(STAT.MORALEBREAK);
	const lowMorale = morale <= moraleBreak;
	if (!panicked && lowMorale && moraleBreak !== 0 && !overriding) {
		const fx = {
			opcode: OPCODE_PANIC,
			target: 2,
			parameter1: 0,
			parameter2: 0,
			// INSTANT_PERMANENT → baseStateSet (the GemRB Panic sets the base state;
			// the morale recovery above clears it when morale rises).
			timingMode: FX_DURATION.INSTANT_PERMANENT,
			duration: 0,
			resistance: 0,
			probabilityRangeMin: 0,
			probabilityRangeMax: 100,
			diceThrown: 0,
			diceSides: 0,
			savingThrowType: 0,
			savingThrowBonus: 0,
			isVariable: 0,
			caster: actor.lastAttacker ?? null,
		};
		ensureFxqueue(actor).applyEffectOnTarget(fx, actor, game);
	} else if (panicked && diff > 0) {
		const recovered = morale - diff <= moraleBreak && !lowMorale;
		if (recovered || moraleBreak === 0) {
			stats.baseStateCure(STATE.PANIC);
			actor.releaseCurrentAction?.(); // ClearActions
		}
	} else if ((stats.getBase(STAT.MORALE) | 0) > 20) {
		stats.setBase(STAT.MORALE, 20);
	}
}

/**
 * pcf_xp (Actor.cpp:1258–1275) — the level-up feedback. When a party member's XP
 * changes and they can level up (and have not already had the feedback), display the
 * "Level Up" message once (GotLUFeedback). Deviations: the GUIScriptEngine CanLevelUp
 * check is the game.canLevelUp host seam (the actual advancement is game.checkLevelUp);
 * the ONSCREEN_TEXT overhead-vs-displaymsg branch is the onDisplayString seam (rule 5).
 */
export function pcfXp(actor, _oldValue, _newValue, game) {
	if (!actor.isPC || actor.gotLUFeedback) return; // :1262 InParty && !GotLUFeedback
	const canLevel = game?.canLevelUp?.(actor) ?? false; // :1263 CanLevelUp seam
	if (!canLevel) return; // :1264
	game?.onDisplayString?.({ kind: "levelUp", actor }); // :1266–1271
	actor.gotLUFeedback = true; // :1273
}

/**
 * pcf_sanctuary (Actor.cpp:1367–1382) — the sanctuary/overlay bitfield re-assert.
 * Walks the changed overlay bits (newValue ^ oldValue) over OVERLAY_COUNT(32) and
 * notifies the host to add (handle_overlay) or remove (RemoveVVCells) each overlay's
 * VVC. This is presentation (rule 5): the sim models the IE_SANCTUARY bitfield and
 * rides the game.onOverlayChange seam ({actor, overlay, active}); the host renders.
 * OV_SANCTUARY=0, OV_SHIELDGLOBE=3, OV_MINORGLOBE=6 (overlays.h).
 */
export function pcfSanctuary(actor, oldValue, newValue, game) {
	const changed = (newValue ^ oldValue) >>> 0; // :1369
	if (!changed) return; // :1371
	for (let i = 0; i < 32; i++) {
		// OVERLAY_COUNT
		const mask = (1 << i) >>> 0;
		if (changed & mask) {
			if (newValue & mask)
				game?.onOverlayChange?.({ actor, overlay: i, active: true }); // :1375
			else if (oldValue & mask) game?.onOverlayChange?.({ actor, overlay: i, active: false }); // :1377
		}
	}
}
