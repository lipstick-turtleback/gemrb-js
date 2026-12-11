// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: GUIScripts/demo/Start.py NewGame + demo/SetupGame.py, for any game's dev entry.
// DevStart / DevSetup — the developer quickstart, modelled 1:1 on GemRB's own demo pack:
// demo/Start.py `NewGame()` = `GemRB.LoadGame(None)` + `GemRB.SetNextScript("SetupGame")`, and
// demo/SetupGame.py `OnLoad` = create the party, `GameSetScreenFlags(GS_PARTYAI, OP_OR)`,
// `GemRB.EnterGame()`. Port addition (specs/boot-order.md §3): upstream ships these only for its
// demo game; the port runs the same two-script chain for any game when a host dev entry arms
// `DevStart` with `SetNextScript` in place of `Start`. The host supplies only the recipe — which
// party, or which save — through `svc.devEntry`; every step into play still goes through
// HandleFlags (QF_CHANGESCRIPT → QF_ENTERGAME), exactly as a real start does.
//
// svc.devEntry: {
//   loadSave?: () => Promise<boolean>   // GUILOAD.LoadGamePress path: load, then enter
//   setupParty?: (svc) => Promise<"enter"|"script"|false>
//       "enter"  — the party is built; DevSetup raises EnterGame (demo/SetupGame.py:21)
//       "script" — the recipe armed an upstream script that enters itself (CharGenEnd)
//       false    — refused; the recipe logged why
// }

import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { GS } from "./MessageWindow.js";

/** demo/Start.py OnLoad → NewGame (:37–41), or GUILOAD.LoadGamePress (:135–150) for a save. */
export async function onLoad(svc) {
	const entry = svc.devEntry;
	if (!entry) {
		Log(LogLevel.ERROR, "DevStart", "DevStart armed without a dev entry recipe");
		return false;
	}
	try {
		if (entry.loadSave) {
			if (!(await entry.loadSave())) {
				Log(LogLevel.ERROR, "DevStart", "the dev entry's save did not load");
				return false;
			}
			svc.startLoadScreen?.(); // LoadScreen.StartLoadScreen ()
			svc.enterGame(); // GemRB.EnterGame ()
			return true;
		}
		// GemRB.LoadGame(None): the port's async campaign-template load (Start2.beginCampaign).
		if (svc.prepareCampaign) await svc.prepareCampaign();
		// "this is needed, so the game loop runs and the load happens before other code
		// (eg. CreatePlayer) depending on it is run" (demo/Start.py:39–40)
		svc.setNextScript("DevSetup");
		return true;
	} catch (error) {
		Log(LogLevel.ERROR, "DevStart", "dev entry failed: {}", error?.message ?? error);
		return false;
	}
}

/** demo/SetupGame.py OnLoad (:8–22): the recipe builds the party, then party AI and EnterGame. */
export async function setupOnLoad(svc) {
	const entry = svc.devEntry;
	if (!entry?.setupParty) {
		Log(LogLevel.ERROR, "DevSetup", "DevSetup armed without a party recipe");
		return false;
	}
	try {
		const result = await entry.setupParty(svc);
		if (result === "script") return true;
		if (result !== "enter") {
			Log(LogLevel.ERROR, "DevSetup", "the dev party recipe refused (see the log above)");
			return false;
		}
		svc.setGUIFlags(GS.PARTYAI, BitOp.OR); // demo/SetupGame.py:18
		svc.enterGame(); // demo/SetupGame.py:21
		return true;
	} catch (error) {
		Log(LogLevel.ERROR, "DevSetup", "dev party recipe failed: {}", error?.message ?? error);
		return false;
	}
}
