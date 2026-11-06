// SPDX-License-Identifier: GPL-2.0-or-later

export {
	COMBAT_COUNTER,
	IDLE_TICKS_THRESHOLD,
	IF_FORCEUPDATE,
	IF_JUSTDIED,
	IF_NOINT,
	IF_REALLYDIED,
	MAX_MAPS_LOADED,
	MAX_SCRIPTS,
	STAGGER_TICKS,
	STATE_HELPLESS,
	TRIGGER_COUNTDOWN,
	TYPE,
} from "./constants.js";
export { Game } from "./game.js";
export { AreaMap } from "./map.js";
export { createRng, roll } from "./rng.js";
export { Scriptable } from "./scriptable.js";
export { DEFAULT_TICKS_PER_SEC, GlobalTimer, getHour, timeStruct } from "./time.js";
export { World } from "./world.js";
