// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// What scripts and window scripts share of the game.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	getCurrentContainer as interfaceGetCurrentContainer,
	setEventFlag,
} from "../core/Interface.js";

/** @param {object} boot what `bootEngine` has by then; what comes or changes later is read from it at each use */
export function createScriptSeams(boot) {
	const {
		cache,
		coreGameControl,
		dictionary,
		hcString,
		itemTypes,
		palettes256At,
		setCurrentContainer,
	} = boot;

	/**
	 * The `core`/`displaymsg` seams a `GemRB.*` binding reads off its first argument (`gs`).
	 *
	 * GUIScript.cpp installs its method table on the very object it hands the scripts, so upstream's
	 * `gs` and the scripts' `GemRB` are one bag. The port had split these seven onto `guiScript` (the
	 * plugin's module services) alone, so `GemRB.UseItem`'s `gs.gameControl` (GUIScript.cpp:11213–11298,
	 * reached from `InventoryCommon.js`'s quick-item press) read `undefined` and threw. One canonical
	 * home, spread into both bags.
	 */
	const scriptCoreSeams = {
		gameControl: coreGameControl,
		itemTypes,
		generateAction: (text) => boot.script?.textCompiler.generateAction(text) ?? null,
		// SetCurrentContainer (GUIScript.cpp) — the container the actor is looking into.
		setCurrentContainer: (actor, container) => setCurrentContainer(actor, container),
		/** core->GetCurrentContainer — what `GetContainerItem`/`ChangeContainerItem` read; without
		 * this name the module's guarded read fell back to null and both bindings always answered
		 * "no container" (wave-17 W17-S5-02). */
		getCurrentContainer: () => interfaceGetCurrentContainer(),
		/** `Log(INFO, "GUIScript", …)` (GUIScript.cpp:11257–11264) — the script-level trace line the
		 * spell/item paths print through; the facade had no such name, so all seven fell silent. */
		log: (message) => Log(LogLevel.MESSAGE, "GUIScript", "{}", message), // CHU-88: no INFO level
		/** GemRB.SetEventFlag (GUIScript.cpp) — the selection-change repaint seam. */
		setEventFlag: (flag) => setEventFlag(flag),
		getPlt: cache.peekPlt,
		getPalette256: palettes256At,
		getTranslucentShadows: () => dictionary.get("Translucent Shadows") ?? 0,
		/** `core->GetString(HCStrings)` (`Interface.cpp:1377–1380`) — the ordinal is a row of
		 * `strings.2da`, never a TLK strref (`DisplayMessage.cpp:112–125`). Every control that
		 * shows a constant string needs this name, not the raw `getString` (round-52 WMT52-1:
		 * `WorldMapControl`'s travel-time tooltip printed TLK 184, a Nalia line, where the row
		 * resolves to "Traveling Hours"). */
		getHCString: hcString,
		/** gamedata->GetResourceHolder<ImageMgr> (PythonConversions.cpp:94–107):
		 * every ImageMgr plugin in the order the engine tries them — MOS first
		 * (MOSImporter : ImageMgr, so `SetBackground("STARTOLD")` is a mosaic),
		 * then the static image formats. Same order as this file's `mapImage`.
		 * It lives here because `SetBackground` reaches it through `svc.gs` (LSB-1). */
		getImage: (ref) => cache.peekPicture(ref),
	};
	return scriptCoreSeams;
}
