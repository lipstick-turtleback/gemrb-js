// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: GUIScripts/demo/Start.py NewGame + demo/SetupGame.py, for any game's dev entry.
// DevStart / DevSetup — the developer quickstart, modelled 1:1 on GemRB's own demo pack:
// demo/Start.py `NewGame()` = `GemRB.LoadGame(None)` + `GemRB.SetNextScript("SetupGame")`, and
// demo/SetupGame.py `OnLoad` = create the party, `GameSetScreenFlags(GS_PARTYAI, OP_OR)`,
// `GemRB.EnterGame()`. Port addition (mechanics/runtime/boot-order.md §3): upstream ships these only for its
// demo game; the port runs the same two-script chain for any game when a host dev entry arms
// `DevStart` with `SetNextScript` in place of `Start`. The host supplies only the recipe — which
// party, or which save — through `svc.devEntry`; every step into play still goes through
// HandleFlags (QF_CHANGESCRIPT → QF_ENTERGAME), exactly as a real start does.
//
// svc.devEntry: {
//   saveSlot?: string                   // GUILOAD.LoadGamePress path: a slot under the save root
//   saveWorldMap?: string              // campaign hint when bypassing the menus
//   setupParty?: (svc) => Promise<"enter"|"script"|false>
//       "enter"  — the party is built; DevSetup raises EnterGame (demo/SetupGame.py:21)
//       "script" — the recipe armed an upstream script that enters itself (CharGenEnd)
//       false    — refused; the recipe logged why
// }

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { setSaveDir } from "./GUICommon.js";
import { GS } from "./MessageWindow.js";
import { selectSavedCampaign } from "./Start.js";

/** Port addition: a refused dev entry must settle the host's pre-game wait. */
function fail(svc, moduleName, error) {
	const failure = error instanceof Error ? error : new Error(String(error));
	Log(LogLevel.ERROR, moduleName, "Dev entry failed: {}", failure.message);
	svc.entryFailed?.(failure);
	return false;
}

/** demo/Start.py OnLoad → NewGame (:37–41), or GUILOAD.LoadGamePress (:135–150) for a save. */
export async function onLoad(svc) {
	const entry = svc.devEntry;
	if (!entry) return fail(svc, "DevStart", "DevStart armed without a dev entry recipe");
	try {
		if (entry.saveSlot) {
			selectSavedCampaign(svc, entry.saveWorldMap);
			// GUILOAD.LoadGamePress (GUILOAD.py:135–150): GemRB.LoadGame (Games[Pos]) queues
			// the slot (SetupLoadGame), then StartLoadScreen and EnterGame; HandleFlags loads
			// it and enters the loaded game (Interface.cpp:845–884).
			setSaveDir(svc); // GUILOAD.py:28, for IWD's saves are in `mpsave` (SAVEDIR-1)
			const save = findSaveSlot(svc.getSaveGames?.() ?? [], entry.saveSlot);
			if (!save) {
				// findSaveSlot already logs the requested slot and the available slots.
				svc.entryFailed?.(new Error(`Save slot "${entry.saveSlot}" was not found`));
				return false;
			}
			svc.setupLoadGame(save);
			entry.onSaveQueued?.(save);
			svc.startLoadScreen?.();
			svc.enterGame();
			return true;
		}
		// GemRB.LoadGame(None): the port's async campaign-template load (Start2.beginCampaign).
		if (svc.prepareCampaign) await svc.prepareCampaign();
		// "this is needed, so the game loop runs and the load happens before other code
		// (eg. CreatePlayer) depending on it is run" (demo/Start.py:39–40)
		svc.setNextScript("DevSetup");
		return true;
	} catch (error) {
		return fail(svc, "DevStart", error);
	}
}

/** demo/SetupGame.py OnLoad (:8–22): the recipe builds the party, then party AI and EnterGame. */
export async function setupOnLoad(svc) {
	const entry = svc.devEntry;
	if (!entry?.setupParty) return fail(svc, "DevSetup", "DevSetup armed without a party recipe");
	try {
		const result = await entry.setupParty(svc);
		if (result === "script") return true;
		if (result !== "enter") {
			return fail(svc, "DevSetup", "The party setup could not finish");
		}
		svc.setGUIFlags(GS.PARTYAI, BitOp.OR); // demo/SetupGame.py:18
		svc.enterGame(); // demo/SetupGame.py:21
		return true;
	} catch (error) {
		return fail(svc, "DevSetup", error);
	}
}

/**
 * Port addition: the `?save=` slot among GetSaveGames (SaveGameIterator.cpp:301–306), by its
 * folder path relative to the save root or its folder name. A miss is refused with the
 * slots that do exist (rule 12).
 * @param {Array<{getPath(): string, getSlotName?(): string}>} saves
 * @param {string} wanted
 */
export function findSaveSlot(saves, wanted) {
	const norm = (p) => String(p).replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
	const want = norm(wanted);
	const tail = want.split("/").at(-1);
	const save =
		saves.find((s) => norm(s.getPath()) === want || norm(s.getPath()).endsWith(`/${want}`)) ??
		saves.find((s) => norm(s.getPath()).split("/").at(-1) === tail) ??
		null;
	if (!save)
		Log(
			LogLevel.ERROR,
			"DevStart",
			"no save slot '{}' under the save root; found: {}",
			wanted,
			saves.map((s) => s.getPath()).join(", ") || "none",
		);
	return save;
}
