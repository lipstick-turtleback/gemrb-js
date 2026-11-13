// Post-change functions (PCFs) — port of GemRB `core/Scriptable/Actor.cpp`
// post_change_functions handlers. The RefreshEffects PCF loop (map.js, round 296)
// dispatches these via game.pcfRegistry (Map stat → handler) for changed stats.
// SPDX-License-Identifier: GPL-2.0-or-later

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
