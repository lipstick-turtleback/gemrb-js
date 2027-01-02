// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// Creatures that an area's INI brings (IniSpawn.cpp).

import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { parseIni } from "@gemrb-js/formats/plugins/INIImporter/INIImporter.js";
import { JP_INITPOS } from "../core/Game.js";
import { moveBetweenAreasCore } from "../core/GameScript/GSUtils.js";

/** @param {object} boot what `bootEngine` has by then; what comes or changes later is read from it at each use */
export function createSpawnServices(boot) {
	const { dictionary, gameControl, gameData, gameRef, scheduler, timeStruct } = boot;

	/** The services IniSpawn reads (IniSpawn.cpp: GetIniFile, core->, gamedata->). */
	function iniSpawnServices() {
		return {
			get game() {
				return gameRef.game;
			},
			timeStruct,
			getDictionary: () => dictionary,
			// GetIniFile (IniSpawn.cpp:30–49): a missing INI is normal, so it stays silent.
			openIni: (ref) => {
				const bytes = scheduler.getBytesSync(ref, extToType("ini"));
				return bytes ? parseIni(new TextDecoder("windows-1252").decode(bytes), ref) : null;
			},
			checkVariable: (sender, name, context) =>
				boot.script?.runtime?.variables?.checkVariable(sender, name, context) ?? 0,
			setVariable: (sender, name, value, context) =>
				boot.script?.runtime?.variables?.setVariable(sender, name, value, context),
			checkPointVariable: (sender, name, context) =>
				boot.script?.runtime?.variables?.checkPointVariable(sender, name, context),
			setPointVariable: (sender, name, point, context) =>
				boot.script?.runtime?.variables?.setPointVariable(sender, name, point, context),
			getObjectCount: (sender, object, anyone) =>
				boot.script?.runtime?.matching?.getObjectCount(sender, object, anyone) ?? 0,
			getCreature: (ref) => gameData.getCreature(ref),
			moveBetweenAreasCore: (actor, area, position, face, adjust) =>
				moveBetweenAreasCore(gameRef.game, actor, area, position, face, adjust),
			runFunction: (module, fn) => boot.guiScriptEngine.runFunction(module, fn),
			JP_INITPOS,
			SELECT_NORMAL: 0,
			changeMap: (pc, forced) => gameControl.changeMap(pc, forced),
		};
	}
	return iniSpawnServices;
}
