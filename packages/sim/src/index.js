// SPDX-License-Identifier: GPL-2.0-or-later

export { bootArea } from "./area-boot.js";
export { attackPass, attackRoll, die, FIST } from "./combat.js";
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
	STATE_CANTMOVE,
	STATE_HELPLESS,
	TRIGGER_COUNTDOWN,
	TYPE,
} from "./constants.js";
export { Game } from "./game.js";
export { AreaMap } from "./map.js";
export { DEFAULT_STEP_TIME, IF_RUNNING, Movable, PATH_RETRY_TICKS } from "./movable.js";
export { findPath, normalizeDeltas, scaleDeltas } from "./pathfinder.js";
export { createRng, roll } from "./rng.js";
export { bindActionIds, registerAction, registerCoreActions } from "./script-actions.js";
export { buildScriptRegistry } from "./script-registry.js";
export {
	blockFires,
	CompiledScript,
	evaluateCondition,
	evaluateTrigger,
	selectResponse,
} from "./script-runner.js";
export { bindTriggerIds, registerCoreTriggers, registerTrigger } from "./script-triggers.js";
export { Scriptable } from "./scriptable.js";
export { circleOffsets, Searchmap } from "./searchmap.js";
export { DEFAULT_TICKS_PER_SEC, GlobalTimer, getHour, timeStruct } from "./time.js";
export { World } from "./world.js";
