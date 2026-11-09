// SPDX-License-Identifier: GPL-2.0-or-later

export {
	CON_HP_REGEN_COLUMN,
	ensureHpConMod,
	ensureStrMods,
	hpConModTables,
	readAbilityTable,
	STR_DAMAGE,
	STR_TO_HIT,
	strengthBonus,
	strModTables,
	WEAPON_USESTRENGTH_DMG_FLAGS,
	WEAPON_USESTRENGTH_HIT_FLAGS,
} from "./ability-bonuses.js";
export { bootArea } from "./area-boot.js";
export {
	actorInteract,
	areaCommentTick,
	banterTick,
	beginBanter,
	checkInteract,
	checkPartyBanter,
	ensureBanterTables,
	getPartyComment,
	I_COMPL_RESP,
	I_COMPLIMENT,
	I_DIALOG,
	I_INSULT,
	I_INSULT_RESP,
	I_NONE,
	I_SPECIAL,
	isDay,
	VERBAL,
	verbalConstant,
} from "./banter.js";
export { COLOR_SLOTS, makeDefaultPC, PC_ANIM_IDS } from "./chargen.js";
export { applyHasteApr, attackPass, attackRoll, attacksPerRound, die, FIST } from "./combat.js";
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
	EA_EVILCUTOFF,
	FT_ACTIONS,
	FT_ANY,
	FT_CASTING,
	FT_COMBAT,
	FT_MISC,
	FT_SELECTION,
	FT_STATES,
	FT_TOHIT,
	IDLE_TICKS_THRESHOLD,
	IF_FORCEUPDATE,
	IF_JUSTDIED,
	IF_NOINT,
	IF_REALLYDIED,
	MAX_MAPS_LOADED,
	MAX_SCRIPTS,
	MC_EXPORTABLE,
	MC_LARGE_CREATURE,
	STAGGER_TICKS,
	STATE_CANTLISTEN,
	STATE_CANTMOVE,
	STATE_FROZEN,
	STATE_HELPLESS,
	STATE_PETRIFIED,
	STATE_SLEEP,
	STATE_STILL,
	STATE_STUNNED,
	TRIGGER_COUNTDOWN,
	TRIGGER_DETECTED,
	TRIGGER_DISARM_FAILED,
	TRIGGER_DISARMED,
	TRIGGER_ENTERED,
	TRIGGER_PICKLOCK_FAILED,
	TRIGGER_PICKPOCKET_FAILED,
	TRIGGER_RESET,
	TRIGGER_TRAP_TRIGGERED,
	TRIGGER_UNLOCKED,
	TRIGGER_WASINDIALOG,
	TYPE,
	XP_DISARM,
	XP_LEARNSPELL,
	XP_LOCKPICK,
	XP_PICKPOCKET,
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
export { convertDamageType, DAMAGE_TYPE, ensureDmgInfo, parseDamageInfoTable } from "./dmginfo.js";
export {
	delayType,
	EffectQueue,
	FX_RESULT,
	isEquippedTiming,
	needPrepare,
	prepareDuration,
	triggeredEffect,
} from "./effects.js";
export { ADIRF, ORIENT, resolveEntrancePlacement, snapToWalkable } from "./entrance.js";
export {
	autoEquip,
	buildSlotMatrix,
	canEquipType,
	deriveSlotTypes,
	equipEntry,
	equippedBySlot,
	SLOT_ANY,
	SLOT_INVENTORY,
	SLOT_MASK,
	unequipSlot,
} from "./equip.js";
export {
	applyEquipEffects,
	ITEM_CASTERLEVEL,
	removeEquipEffects,
	SLOT_ALL,
} from "./equip-effects.js";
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
	addGold,
	addItem,
	isGroundPile,
	makeInventory,
	makeStack,
	putIntoContainer,
	removeItem,
	stackCount,
	takeFromContainer,
	takeGold,
} from "./inventory.js";
export {
	JOURNAL_SECTION_MAIN,
	JOURNAL_SECTION_SOLVED,
	JOURNAL_SECTION_UNSOLVED,
	JOURNAL_SECTION_USER,
	JOURNAL_SECTION_USER_BIT,
} from "./journal.js";
export { AreaMap, refreshActorEffects } from "./map.js";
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
	applyConRegen,
	applySpellEffects,
	attackedBy,
	canCast,
	castSpellEnd,
	createSpellLoader,
	damageActor,
	ensureFxqueue,
	FX_DURATION,
	FX_RESISTANCE,
	FX_TARGET,
	getHeaderIndexFromLevel,
	handleCastingStance,
	MAIN_ABILITY_OPCODES,
	OPCODE_AC,
	OPCODE_DAMAGE,
	OPCODE_HASTE,
	OPCODE_HASTE2,
	OPCODE_MAGICDAMAGERESISTANCE,
	OPCODE_REGENERATION,
	OPCODE_SLOW,
	OPCODE_TOHIT,
	RESISTANCE_OPCODES,
	ROUND_SIZE_TICKS,
	ROUNDS_PER_TURN,
	RPD_MODE,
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
export {
	canDetectTrap,
	deriveSlotLayout,
	detectTrap,
	equippedSlots,
	findStealableItem,
	HC,
	IE_INV_ITEM_EQUIPPED,
	IE_INV_ITEM_MOVABLE,
	IE_INV_ITEM_UNSTEALABLE,
	ITM_STEALING,
	IW_NO_EQUIPPED,
	LR_CRITICAL,
	LR_DAMAGELUCK,
	LR_NEGATIVE,
	luckyRoll,
	makeStringsResolver,
	openContainer,
	pickpocket,
	prepareThievingTables,
	SLOT_EFFECT_FIST,
	SLOT_EFFECT_LEFT,
	SLOT_EFFECT_MELEE,
	shareXp,
	TRIGGER_HARMLESS_OPENED,
	thievingOf,
	triggerTrap,
	tryBashLock,
	tryDisarm,
	tryPickLock,
	tryUnlockKey,
	xpBonus,
} from "./thieving.js";
export { DEFAULT_TICKS_PER_SEC, GlobalTimer, getHour, timeStruct } from "./time.js";
export { World } from "./world.js";
