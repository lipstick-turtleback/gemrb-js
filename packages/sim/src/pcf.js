// Post-change functions (PCFs) — port of GemRB `core/Scriptable/Actor.cpp`
// post_change_functions handlers. The RefreshEffects PCF loop (map.js, round 296)
// dispatches these via game.pcfRegistry (Map stat → handler) for changed stats.
// SPDX-License-Identifier: GPL-2.0-or-later

import { getHappiness } from "./dialog.js";
import { STAT } from "./stats.js";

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
