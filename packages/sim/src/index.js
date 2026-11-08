// SPDX-License-Identifier: GPL-2.0-or-later

export { bootArea } from "./area-boot.js";
export { attackPass, attackRoll, die, FIST } from "./combat.js";
export {
	COMBAT_COUNTER,
	DS_APPEND,
	DS_AREA,
	DS_CIRCLE,
	DS_CONSOLE,
	DS_CONST,
	DS_HEAD,
	DS_NONAME,
	DS_QUEUE,
	DS_RESOLVED,
	DS_SILENT,
	DS_SPEECH,
	DS_WAIT,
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
	TRIGGER_WASINDIALOG,
	TYPE,
} from "./constants.js";
export {
	CONT_DISABLED,
	CONT_LOCKED,
	CONT_RESET,
	containerAt,
	GroundContainer,
	IE_CONTAINER_PILE,
	inBBox,
	pointInPolygon,
} from "./containers.js";
export { describeActor } from "./debug-label.js";
export {
	createDlgLoader,
	createTableLoader,
	DialogSession,
	openDialog,
	registerDialogActions,
} from "./dialog.js";
export { displayStringCore, isRealStrRef } from "./display.js";
export {
	delayType,
	EffectQueue,
	FX_RESULT,
	needPrepare,
	prepareDuration,
	triggeredEffect,
} from "./effects.js";
export { ADIRF, ORIENT, resolveEntrancePlacement, snapToWalkable } from "./entrance.js";
export { Game } from "./game.js";
export {
	availableActions,
	defaultActionFor,
	EA,
	hoverTarget,
	INTERACT_RANGE_PX,
	inInteractRange,
	isHostileTo,
	isTalkable,
	SKILL_LOCKPICKING,
	SKILL_PICKPOCKET,
} from "./interaction.js";
export {
	JOURNAL_SECTION_MAIN,
	JOURNAL_SECTION_SOLVED,
	JOURNAL_SECTION_UNSOLVED,
	JOURNAL_SECTION_USER,
	JOURNAL_SECTION_USER_BIT,
} from "./journal.js";
export { AreaMap } from "./map.js";
export { DEFAULT_STEP_TIME, IF_RUNNING, Movable, PATH_RETRY_TICKS } from "./movable.js";
export { findPath, normalizeDeltas, scaleDeltas } from "./pathfinder.js";
export {
	createProjectileServer,
	DEFAULT_PROJECTILE,
	PROJECTILE_STATE,
	Projectile,
} from "./projectiles.js";
export { RandomTreasure } from "./random-treasure.js";
export { createRng, roll } from "./rng.js";
export {
	actionNameById,
	bindActionIds,
	registerAction,
	registerCoreActions,
} from "./script-actions.js";
export { buildScriptRegistry } from "./script-registry.js";
export {
	blockFires,
	CompiledScript,
	evaluateCondition,
	evaluateTrigger,
	selectResponse,
} from "./script-runner.js";
export {
	compileTextAction,
	compileTextActions,
	compileTextCondition,
	compileTextTrigger,
	isCommentOnlyTrigger,
	splitStatements,
} from "./script-text.js";
export { bindTriggerIds, registerCoreTriggers, registerTrigger } from "./script-triggers.js";
export { Scriptable } from "./scriptable.js";
export { circleOffsets, Searchmap } from "./searchmap.js";
export {
	applySpellEffects,
	attackedBy,
	canCast,
	castSpellEnd,
	createSpellLoader,
	damageActor,
	FX_DURATION,
	FX_RESISTANCE,
	FX_TARGET,
	getHeaderIndexFromLevel,
	handleCastingStance,
	MAIN_ABILITY_OPCODES,
	OPCODE_DAMAGE,
	OPCODE_HASTE,
	OPCODE_HASTE2,
	OPCODE_SLOW,
	ROUND_SIZE_TICKS,
	SC,
	spellCastingTicks,
	spellCoreAction,
} from "./spells.js";
export {
	buildMaximumValues,
	MAX_LEVEL,
	MAX_STATS,
	MOD_TYPE,
	STAT,
	STATE,
	StatTable,
} from "./stats.js";
export { DEFAULT_TICKS_PER_SEC, GlobalTimer, getHour, timeStruct } from "./time.js";
export { World } from "./world.js";
