// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/Game.py — PST's two entry points.
//
// `EnterGame` is much smaller than bg2's: PST sets the party size to `MAX_PARTY_SIZE`, sets the
// protagonist mode to 0 and hands off to its own `MessageWindow.OnLoad` (which builds the whole bottom
// HUD — see r2024). `CheckKarachUpgrade` is PST's only game-specific hook: Dak'kon is `IE_SPECIFIC == 7`
// and his blade `karach` is upgraded by crossing a fighter-level threshold (prefix "") and a morale
// threshold (prefix g/n/b), then a 1-in-2 roll picks which of the two sounds plays.
//
// `Actions.cpp:3034–3081` runs `CheckKarachUpgrade` through `RunFunction` with three arguments, which is
// why the port's `runGUIScript` had to stop dropping them for the `Game` module.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ProtagonistMode } from "../../core/Game.js";
import { OnLoad as messageWindowOnLoad } from "./MessageWindow.js";

/** GameCheck.py:13 — `MAX_PARTY_SIZE` is a dictionary read, not a compile-time constant. */
function maxPartySize(svc) {
	return Number(svc.maxPartySize ?? 6);
}

/**
 * EnterGame (Game.py:12–16) — the party size, the protagonist mode, then PST's own HUD.
 * @param {object} svc the GUI-script facade
 */
export function enterGame(svc) {
	if (!svc?.game) {
		// Upstream would raise on the missing `GemRB` game; name it instead (rule 12).
		Log(LogLevel.ERROR, "pst/Game", "EnterGame: no game to enter");
		return;
	}
	svc.game.setPartySize(maxPartySize(svc)); // :13 GameSetPartySize(MAX_PARTY_SIZE)
	svc.game.setProtagonistMode(ProtagonistMode.No); // :14 GameSetProtagonistMode(0)
	messageWindowOnLoad(svc); // :16 MessageWindow.OnLoad()
}

/**
 * CheckKarachUpgrade (Game.py:19–66) — Dak'kon's blade upgrade. Three thresholds interact: the fighter
 * level picks the *suffix* ("" at 4, "2" at 7, "3" at 10), the morale picks the *prefix* ("g" at 15,
 * "n" at 6, "b" when morale *drops* through either), and the item is created only when at least one of
 * them actually changed. A zero diff means "no old value", which is why both start at 0 in that case.
 *
 * @param {object} svc the GUI-script facade
 * @param {number|object} pc the global ID (Actions.cpp) or the actor (pst/GUIREC.py:1176)
 * @param {number} moraleDiff the morale change being reported
 * @param {number} levelDiff the fighter-level change being reported
 * @returns {boolean} true when a blade was created
 */
export function checkKarachUpgrade(svc, pc, moraleDiff, levelDiff) {
	// CHU-53: Actions.cpp:3036–3043 passes the actor's *global ID*, so every read and the blade
	// grant go through the GemRB.* bindings (GetPlayerStat, CreateItem), which resolve an id or
	// an actor (actorOf); the camelCase seams take an actor only and threw on the number.
	// :20–21 — only Dak'kon (IE_SPECIFIC 7) has the blade.
	if (Number(svc.GetPlayerStat(pc, IE.IE_SPECIFIC)) !== 7) return false;

	let suffix = null;
	let prefix = null;

	// :26–39 — the fighter-level thresholds, most severe first so a jump of two lands on the higher one.
	let oldLevel = Number(svc.GetPlayerStat(pc, IE.IE_LEVELFIGHTER) ?? 0);
	const level = oldLevel + Number(levelDiff ?? 0);
	if (levelDiff === 0) oldLevel = 0;
	if (oldLevel < 10 && level >= 10) suffix = "3";
	else if (oldLevel < 7 && level >= 7) suffix = "2";
	else if (oldLevel < 4 && level >= 4) suffix = "";
	else {
		// :37–39 — too low a level: no upgrade at all.
		return false;
	}

	// :41–54 — the morale thresholds.
	const morale = Number(svc.GetPlayerStat(pc, IE.IE_MORALE) ?? 0);
	let oldMorale = morale - Number(moraleDiff ?? 0);
	if (moraleDiff === 0) oldMorale = 0;
	if (oldMorale < 15 && morale >= 15) prefix = "g";
	else if (oldMorale < 6 && morale >= 6) prefix = "n";
	else if (oldMorale >= 6 && morale < 6) prefix = "b";
	else if (oldMorale >= 15 && morale < 15) prefix = "n";
	// :53–54 — the unhandled case (morale did not change) falls back to "b".
	else prefix = "b";

	// :56–57 — nothing crossed, nothing to do. An empty suffix (the level-4 threshold) is falsy, so a
	// level-only crossing with a falsy prefix does not create an item — upstream's own `not prefix`
	// test. The else-chain above always yields a prefix, which is why this can only be reached through
	// the suffix being "".
	if (!prefix && !suffix) return false;

	const blade = `${prefix}karach${suffix}`; // :59 `prefix + "karach" + suffix`
	svc.CreateItem(pc, blade, 10); // :60 fist slot — karach is his default weapon

	// :62–65 — a 1-in-2 roll picks the sound.
	const roll = Number(svc.roll?.(1, 2, 0) ?? 1);
	svc.playSound?.(roll === 1 ? "dak082" : "dak083");
	return true;
}

/** The names as the Python module spells them (the dispatcher resolves by name). */
export const EnterGame = enterGame;
export const CheckKarachUpgrade = checkKarachUpgrade;
