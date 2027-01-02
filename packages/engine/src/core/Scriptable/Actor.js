// GemRB port metadata (generated)
// Upstream: core/Scriptable/Actor.cpp core/Scriptable/Actor.h
// Purpose: Creature stats, movement, equipment, effects, combat, and recovery.
// Readiness: 99% (partial)
// Priority: wave 2
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Scriptable/Actor.h + the stat-system slice
// of Actor.cpp (round 323, wave 2).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Actor extends Movable. This slice ports the stat storage (BaseStats/Modified/
// PrevStats, MAX_STATS 256) + the accessors (GetStat/GetSafeStat/ClampStat/
// SetStat/GetBase/SetBase/SetBaseNoPCF/SetBaseBit) and the maximum_values clamp
// table + the post-change-function (PCF) registry. The PCF bodies, RefreshEffects,
// combat, and the rest of Actor land in subsequent slices; PCFs are registered
// via registerPCF (the PCF slice wires the 51 named functions).

import { AudioPreset, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { FX_DURATION, FX_RESIST, FX_TARGET, SF } from "@gemrb-js/formats/core/Effect.js";
import { BitOp, GFFlags, setBits, validUnsignedNumber } from "@gemrb-js/formats/core/globals.js";
import { CHG, IE_ITEM, ITEM_AT } from "@gemrb-js/formats/core/Item.js";
import {
	ieStrRef,
	isStar,
	RESREF_SIZE,
	resRefEquals,
	signedStat,
	statArray,
	variableEquals,
} from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log, logData } from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	getOrient,
	nextOrientation,
	Orient,
	orientedOffset,
	prevOrientation,
	randomOrientation,
	reduceToHalf,
} from "@gemrb-js/formats/core/Orientation.js";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import { Point, Region, SearchmapPoint, Size } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { roll as coreRoll, RAND } from "@gemrb-js/formats/core/RNG.js";
import {
	getSpellDistance,
	IE_SPL,
	resolveSpellNameFromNumber,
} from "@gemrb-js/formats/core/Spell.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { explode } from "@gemrb-js/formats/core/Strings/String.js";
import { EndsWithFilter } from "@gemrb-js/formats/core/System/FileFilters.js";
import { DirectoryIterator, PathDelimiterW, pathJoin } from "@gemrb-js/formats/core/System/VFS.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { corrects } from "../../games/index.js";
import { DAMAGE } from "../../includes/damages.js";
import { Feat } from "../../includes/ie_feats.js";
import { OpcodeParams, PI } from "../../includes/opcode_params.js";
import { OV } from "../../includes/overlays.js";
import { HCStrings } from "../../includes/strrefs.js";
import { VOODOO_EXISTENCE_DELAY_DEFAULT } from "../../includes/voodooconst.js";
import { ArmorType, Stance } from "../CharAnimations.js";
import {
	defaultTimeStruct,
	ScriptableType,
	schedule,
	withinAudibleRange,
	withinPersonalRange,
	withinRange,
} from "../Core.js";
import { FT, GUIColors } from "../DisplayMessage.js";
import { matchIds } from "../EffectQueue.js";
import { WS, WSB } from "../GameData.js";
import { canSee, getHappiness } from "../GameScript/GSUtils.js";
import { ACF_OVERRIDE, DSF } from "../GameScript/ScriptFlags.js";
import { idAlignment, idClassMask } from "../GameScript/StatTriggerLinks.js";
import { DF_FREEZE_SCRIPTS, DF_IN_DIALOG } from "../GUI/GameControlDefs.js";
// Interface::HasFeature (Interface.cpp:1398–1401) — the canonical store, the default for an unset seam (UE-UA-5)
import {
	AUTOPAUSE,
	hasFeature as coreHasFeature,
	EventFlags,
	getGroundCircle,
	getPalette16,
	applySpellPoint as interfaceApplySpellPoint,
	getConfig as interfaceGetConfig,
	getDeathVarFormat as interfaceGetDeathVarFormat,
	getDictionary as interfaceGetDictionary,
	getDisplayMessage as interfaceGetDisplayMessage,
	getGuiScriptEngine as interfaceGetGuiScriptEngine,
	MAX_CIRCLE_SIZE,
	STAT_CON,
	setFeedbackLevel,
} from "../Interface.js";
import { IE_INV_ITEM, Inventory, ieInventoryType, SLOT, SLOT_EFFECT } from "../Inventory.js";
import { logDebugPathfinder } from "../PathFinder.js";
import { FindPathRequestPriority } from "../PathFinderRequest.js";
import { IE_VVC, P_RELEASE } from "../ScriptedAnimation.js";
import { PATH_MAP_FLAGS } from "../Searchmap.js";
import { memoSvc } from "../ServiceCache.js";
import { spendEye } from "../SevenEyes.js";
import {
	HS_DEPLETE,
	IE_IWD2_SPELL_BARD,
	IE_IWD2_SPELL_CLERIC,
	IE_IWD2_SPELL_DRUID,
	IE_IWD2_SPELL_INNATE,
	IE_IWD2_SPELL_PALADIN,
	IE_IWD2_SPELL_RANGER,
	IE_IWD2_SPELL_SHAPE,
	IE_IWD2_SPELL_SONG,
	IE_IWD2_SPELL_SORCERER,
	IE_IWD2_SPELL_WIZARD,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
	LS_ADDXP,
	LS_LEARN,
	LS_MEMO,
	LS_NOXP,
	LS_STATS,
	LSR_FAILED,
	LSR_INVALID,
	LSR_KNOWN,
	LSR_OK,
	Spellbook,
} from "../Spellbook.js";
import { VideoDriver } from "../Video/Video.js";
import { CREVersion } from "../versions.js";
import { ArmorClass, ToHitStats } from "./CombatInfo.js";
import { IE_ANI, MAX_PATH_TRIES, Movable } from "./Movable.js";
import {
	ACT,
	Favourite,
	GUIBT_COUNT,
	MAX_PORTRAIT_ICONS,
	MAX_QSLOTS,
	ModalFeat,
	PCState,
	PCStatsStruct,
} from "./PCStatStruct.js";
import {
	IF,
	MAX_SCRIPTS,
	Scriptable,
	TEF_PROCESSED_EFFECTS,
	TRIGGER,
	TriggerEntry,
	UNSELECTABLE,
} from "./Scriptable.js";

export const ISCLASSES = 13; // Actor.h:195 — the 2ed class slots (13)
export const MAX_STATS = 256; // Actor.h:41
export const MAX_LEVEL = 128; // Actor.h:42
export const MAX_FEATV = 4294967295; // Actor.cpp:54 (1<<32 - 1)

// LuckyRoll flags (Actor.h:45–47).
export const LR = Object.freeze({ CRITICAL: 1, DAMAGELUCK: 2, NEGATIVE: 4 });

// Difficulty (Actor.h:101–109). The config slider starts at 0; real levels at 1.
export const Difficulty = Object.freeze({
	Default: 0,
	Easy: 1,
	Normal: 2,
	Core: 3,
	Hard: 4,
	Insane: 5,
	Nightmare: 6, // rather check against the ini var where needed
});

// ConfigCache (Actor.cpp:95–116) — the static CFGCache. The combat-relevant fields
// (gameDifficulty + the difficulty-mod trio) drive Damage/saves/LuckyRoll; the
// sound/feedback fields are cached for the (deferred) audio/presentation layer.
export const CFGCache = {
	selectionSndFreq: 0,
	commandSndFreq: 0,
	boredTimeout: 3000,
	footstepSnds: 1,
	warCries: 1,
	critHitShake: 1,
	preferSneakAttack: 0,
	gameDifficulty: Difficulty.Core,
	noExtraDifficultyDmg: 0,
	storyMode: 0,
	difficultyLuckMod: 0,
	difficultyDamageMod: 0,
	difficultySaveMod: 0,
	translucentShadows: 0,
	fistStat: IE.IE_CLASS, // Actor.cpp:110 (SetFistStat)
	qSlotTranslation: false, // Actor.cpp:114 (SetDefaultActions, iwd2)
	// Actor.cpp:97 — upstream's one-time `InitActorTables` gate: `Actor::Actor` calls
	// `InitActorTables()` only when `CFGCache.currentGameType != core->config.GameType`
	// (Actor.cpp:271–277), i.e. once per process per game type. AC-1 (r1954): the port never
	// reads or writes this field, because `initActorTables(gameData)` is a pure function the
	// boot assembly calls per boot (boot/actor-services.js:209) — a second game type in the same process
	// re-derives the tables instead of reusing the first game's. The field stays for upstream
	// parity of the struct; nothing gates on it.
	currentGameType: null,
	stateInvisible: IE.STATE_INVISIBLE, // Actor.cpp:111,1670–1674
	spellStatesSize: 6, // Actor.cpp:112,2065
	checkAbilities: false, // Actor.cpp:113,1677
};

let projectileCountWarningShown = false;

// Actor.cpp:6437 — GetNextStance's `static int Stance` is function-local, i.e. one
// process-global counter shared by all actors (debug stance-cycling hotkey)
let debugStanceCounter = 1; // IE_ANI_AWAKE

/** RollSaves' function-local static (Actor.cpp:3245) — cached once per process. */
let savingThrowDiceSides;

/** VVCSort (Actor.cpp:9320–9323) — depth order for the VVC multiset.
 * — verified, unit-tested (actor-verify.test.js). */
export function vvcSort(lhs, rhs) {
	return lhs.YOffset < rhs.YOffset;
}

// DefaultButtons (Actor.cpp:166–168) — the static default action bar row; SetDefaultActions
// (iwd2 Start.py) rewrites its first three slots.
export const DefaultButtons = [
	ACT.TALK,
	ACT.WEAPON1,
	ACT.WEAPON2,
	ACT.QSPELL1,
	ACT.QSPELL2,
	ACT.QSPELL3,
	ACT.CAST,
	ACT.USE,
	ACT.QSLOT1,
	ACT.QSLOT2,
	ACT.QSLOT3,
	ACT.INNATE,
];

/**
 * The action bar rows of InitActorTables (Actor.cpp:1840–1867): qslots.2da per class (row 0
 * is the default; class rows overwrite the slots after the first three) and qslot2.2da rows
 * for non-player classes, each starting from DefaultButtons.
 */
export function loadActionButtonTables(gameData, classcount) {
	const guiBTDefaults = [];
	let tm = gameData?.loadTable("qslots");
	// leave room for default row at 0
	for (let i = 0; i <= classcount; i++) {
		guiBTDefaults[i] = [...DefaultButtons];
		if (tm && i) {
			for (let j = 0; j < MAX_QSLOTS; j++) {
				guiBTDefaults[i][j + 3] = tm.queryFieldUnsigned(i - 1, j, 8);
			}
		}
	}
	const otherGUIButtons = [];
	tm = gameData?.loadTable("qslot2", true);
	if (tm) {
		const extraSlots = tm.getRowCount();
		for (let i = 0; i < extraSlots; i++) {
			const cls = validUnsignedNumber(tm.queryField(i, 0), 8); // valid_unsignednumber
			const buttons = [...DefaultButtons];
			for (let j = 0; j < GUIBT_COUNT; j++) buttons[j] = tm.queryFieldUnsigned(i, j + 1, 8);
			otherGUIButtons[i] = { clss: cls.ok ? cls.val : 0, buttons };
		}
	}
	return { guiBTDefaults, otherGUIButtons };
}

/**
 * UpdateActorConfig (Actor.cpp:1573–1636) — refresh CFGCache from the config
 * dictionary; called from LoadGame (Interface.cpp:2588) and whenever a relevant
 * GUI variable changes. Sound/feedback fields are cached but only consumed by the
 * deferred audio layer; the difficulty trio feeds the combat pipeline.
 * @param {object} [services]
 * @param {(name: string, def?: number) => number} [services.getDictionaryValue]
 * @param {(name: string, value: number) => void} [services.setDictionaryValue]
 * @param {object|null} [services.game] Game (hofMode/getPartySize/getPC)
 * @param {object|null} [services.gameData] GameData (getDifficultyMod)
 * @param {(ref: string, target: object, owner: object, level: number) => void} [services.applySpell]
 */
export function updateActorConfig(services = {}) {
	const {
		getDictionaryValue = (_n, d) => d,
		setDictionaryValue = () => {},
		game = null,
		gameData = null,
		applySpell = null,
	} = services;
	const get = (name, def) => getDictionaryValue(name, def) ?? def;
	const FT_ACTIONS = 4; // Interface.h:248
	const FT_SELECTION = 16; // Interface.h:250

	CFGCache.critHitShake = get("Critical Hit Screen Shake", 1);
	const effectTextLevel = get("Effect Text Level", 0);
	// Actor.cpp:1577–1578 — core->SetFeedbackLevel; canonical store (Interface.js)
	setFeedbackLevel(effectTextLevel);
	CFGCache.selectionSndFreq = get("Selection Sounds Frequency", 0);
	CFGCache.commandSndFreq = get("Command Sounds Frequency", 0);
	// only pst has the whole gamut for these two options
	if (!(effectTextLevel & FT_SELECTION)) CFGCache.selectionSndFreq = 0;
	if (!(effectTextLevel & FT_ACTIONS)) CFGCache.commandSndFreq = 0;
	CFGCache.boredTimeout = get("Bored Timeout", 3000);
	CFGCache.footstepSnds = get("Footsteps", 1);
	CFGCache.warCries = get("Attack Sounds", 1);
	CFGCache.preferSneakAttack = get("3E Thief Sneak Attack", 0);

	// Handle Game Difficulty and Nightmare Mode
	const nightMare = get("Nightmare Mode", 0);
	if (nightMare || (game && game.hofMode)) {
		CFGCache.gameDifficulty = Difficulty.Insane;
		if (game) game.hofMode = true;
		setDictionaryValue("Difficulty Level", Difficulty.Hard); // also for GUIOPT
	} else {
		const diff = get("Difficulty Level", 0);
		CFGCache.gameDifficulty = diff + 1; // slider starts at 0, real levels at 1
	}
	const newMode = get("Story Mode", 0);
	if (newMode !== CFGCache.storyMode) {
		if (newMode) {
			CFGCache.gameDifficulty = Difficulty.Easy;
			setDictionaryValue("Difficulty Level", Difficulty.Default);
			// add all the immunities and bonuses to party
			for (let i = 0; game && i < game.getPartySize(false); i++) {
				const pc = game.getPC(i, false);
				applySpell?.("OHSMODE1", pc, pc, 0);
			}
		} else {
			// or remove them; they target OHSMODE1, so this is idempotent
			for (let i = 0; game && i < game.getPartySize(false); i++) {
				const pc = game.getPC(i, false);
				applySpell?.("OHSMODE2", pc, pc, 0);
			}
		}
		CFGCache.storyMode = newMode;
	}
	CFGCache.gameDifficulty = Math.min(
		Math.max(CFGCache.gameDifficulty, Difficulty.Easy),
		Difficulty.Insane,
	);
	// cache hot path mods (difflvls.2da: 0=damage, 2=luck, 3=save)
	CFGCache.difficultyLuckMod = gameData?.getDifficultyMod(2, CFGCache.gameDifficulty) ?? 0;
	CFGCache.difficultyDamageMod = gameData?.getDifficultyMod(0, CFGCache.gameDifficulty) ?? 0;
	CFGCache.difficultySaveMod = gameData?.getDifficultyMod(3, CFGCache.gameDifficulty) ?? 0;
	CFGCache.noExtraDifficultyDmg = get("Suppress Extra Difficulty Damage", 0);
	CFGCache.translucentShadows = get("Translucent Shadows", 0);
}
/** The strongest channel of a colored marker (DEADOPT-1). */
const MARKER_STRENGTH = 235;
const defaultScheduleTime = defaultTimeStruct();

// mcwasflags and levelslotsbg (Actor.cpp:127–144). The 23-element BG table ends with
// ISCLASS13, not zero (Actor.cpp:143); it is its *flag* that is 0 (mcwasflags[12]), and
// WasClass returns early while MC_WAS_ANY is clear, so the row can never match.
const mcWasFlags = [
	IE.MC_WAS_FIGHTER,
	IE.MC_WAS_MAGE,
	IE.MC_WAS_THIEF,
	0,
	0,
	IE.MC_WAS_CLERIC,
	IE.MC_WAS_DRUID,
	0,
	0,
	IE.MC_WAS_RANGER,
	0,
	0,
	0,
];
// levelslotsbg (Actor.cpp:142–145): BG class ID to internal class index.
const bgClassSlots = [0, 1, 0, 5, 2, 4, 8, 0, 0, 0, 0, 6, 9, 0, 0, 0, 0, 0, 0, 10, 7, 11, 12];
// levelslotsiwd2 (Actor.cpp:135–137), indexed by internal class.
const iwd2LevelStats = [
	IE.IE_LEVELFIGHTER,
	IE.IE_LEVELMAGE,
	IE.IE_LEVELTHIEF,
	IE.IE_LEVELBARBARIAN,
	IE.IE_LEVELBARD,
	IE.IE_LEVELCLERIC,
	IE.IE_LEVELDRUID,
	IE.IE_LEVELMONK,
	IE.IE_LEVELPALADIN,
	IE.IE_LEVELRANGER,
	IE.IE_LEVELSORCERER,
	IE.IE_LEVELSHAMAN,
	IE.IE_LEVELCLASS13,
];
// Level callbacks that also refresh the spontaneous book (Actor.cpp:982–1046).
const casterLevelStats = new Set([
	IE.IE_LEVELMAGE,
	IE.IE_LEVELBARD,
	IE.IE_LEVELCLERIC,
	IE.IE_LEVELDRUID,
	IE.IE_LEVELPALADIN,
	IE.IE_LEVELRANGER,
	IE.IE_LEVELSORCERER,
]);
// The three shared stat IDs are also IE_LEVEL, IE_LEVEL2 and IE_LEVEL3 in BG.
const levelChangePCFs = iwd2LevelStats
	.filter((stat) => stat <= IE.IE_LEVELSORCERER)
	.map((stat, isClass) => [
		stat,
		(actor, oldValue, newValue) => {
			if (!actor.third && stat >= IE.IE_LEVELBARBARIAN) return;
			const classId = actor.getClassID(isClass);
			pcf_level(actor, oldValue, newValue, classId);
			if (oldValue !== newValue && casterLevelStats.has(stat)) actor.changeSorcererType(classId);
		},
	]);

/** SetTokenAsString (Interface.h:754–757) — core->GetTokenDictionary()[key] = to_string(value). */
function setTokenAsString(actor, key, value) {
	actor.services.getTokenDictionary?.()?.set(key, String(value));
}

/** WEAPON_BYPASS (Actor.h:254). */
const WEAPON_BYPASS = 0x10000;

// core->Time for headless actors without a game (Interface::ReadGameTimeTable on BG2's table)
const DEFAULT_TIME = defaultTimeStruct();
/** core->Time — the game's TimeStruct (Interface.h:101–119). */
function coreTime(actor) {
	return actor.svc().getTime?.() ?? DEFAULT_TIME;
}

/** Actor.cpp:3198 — divide in tick_t before keeping the low 32 bits for FatigueDiff. */
function fatiguePeriods(elapsed, period) {
	if (elapsed >= 0) return Math.trunc(elapsed / period);
	return Number(BigInt.asUintN(32, BigInt.asUintN(64, BigInt(elapsed)) / BigInt(period)));
}

/** PanicMode (Actor.h:93–98). */
export const PanicMode = Object.freeze({ None: 0, Berserk: 1, RunAway: 2, RandomWalk: 3 });

/** MOD_TYPE — stat modifier types (Actor.h:61–71). */
export const MOD_TYPE = Object.freeze({
	ADDITIVE: 0,
	ABSOLUTE: 1,
	PERCENT: 2,
	MULTIPLICATIVE: 3,
	DIVISIVE: 4,
	MODULUS: 5,
	LOGAND: 6,
	LOGOR: 7,
	BITAND: 8,
	BITOR: 9,
	INVERSE: 10,
});

/** DamageFlags (Actor.h:365–378). */
export const DamageFlags = Object.freeze({
	DrainFromTarget: 1,
	DrainFromSource: 2,
	FistOnly: 4,
	DrainFromTargetNC: 8,
	DrainFromSourceNC: 0x10,
	NoFeedback: 0x20,
	CapToTarget: 0x40,
	CapToSource: 0x80,
	SaveForHalf: 0x100,
	FailForHalf: 0x200,
	NoAwake: 0x400,
});

/**
 * savingThrows stat order (Actor.cpp:3270) — indexed by save type bit:
 * 0 spells, 1 breath, 2 death, 3 wands, 4 polymorph.
 */
export const SAVING_THROWS = [
	IE.IE_SAVEVSSPELL,
	IE.IE_SAVEVSBREATH,
	IE.IE_SAVEVSDEATH,
	IE.IE_SAVEVSWANDS,
	IE.IE_SAVEVSPOLY,
];

/** DR_IMMUNE (Actor.h:220) — the "fully immune" sentinel returned by the
 * damage-type modifier pass so callers skip feedback / handle it specially. */
export const DR_IMMUNE = 999999;

/** DNJ_* (Actor.h:75–78) — IE_DONOTJUMP bits; DNJ_BIRD marks non-jumpers. */
export const DNJ = Object.freeze({
	FIT: 1,
	UNHINDERED: 2,
	JUMP: 4,
	BIRD: 1 | 2,
});

// Actor.cpp:8395–8398 — mirror image / blur offsets per orientation.
const OrientdX = [0, -4, -7, -9, -10, -9, -7, -4, 0, 4, 7, 9, 10, 9, 7, 4];
const OrientdY = [10, 9, 7, 4, 0, -4, -7, -9, -10, -9, -7, -4, 0, 4, 7, 9];
const MirrorImageLocation = [4, 12, 8, 0, 6, 14, 10, 2];
// static effect refs (Actor.cpp:219–250, 6580, 7696–7697): name + lazily resolved opcode
const FX_ITEM_USABILITY_REF = { name: "Usability:ItemUsability", opcode: -1 };
const FX_CANT_USE_ITEM_REF = { name: "CantUseItem", opcode: -1 };
const FX_CANT_USE_ITEM_TYPE_REF = { name: "CantUseItemType", opcode: -1 };
const FX_MISSILE_DAMAGE_REDUCTION_REF = { name: "MissileDamageReduction", opcode: -1 };
const FX_DAMAGE_REDUCTION_REF = { name: "DamageReduction", opcode: -1 };
const FX_TO_HIT_MODIFIER_REF = { name: "ToHitModifier", opcode: -1 };
const FX_DAMAGE_BONUS_MODIFIER1_REF = { name: "DamageBonusModifier", opcode: -1 };
const FX_MODAL_MOVEMENT_CHECK_REF = { name: "ModalStateCheck", opcode: -1 };
const FX_DISPLAY_PORTRAIT_ICON_REF = { name: "Icon:Display", opcode: -1 };
const MirrorImageZOrder = [2, 4, 6, 0, 1, 7, 5, 3];

/** WEAPON_* flags (Actor.h:245–256) — the GetDefense / GetCombatDetails mask. */
export const WEAPON = Object.freeze({
	FIST: 0,
	MELEE: 1,
	RANGED: 2,
	STYLEMASK: 15,
	LEFTHAND: 16,
	USESTRENGTH: 32,
	USESTRENGTH_DMG: 64,
	USESTRENGTH_HIT: 128,
	FINESSE: 256,
	BYPASS: 0x10000,
	KEEN: 0x20000,
	BREAKABLE: 0x40000,
});

/** UI_* UseItem flags (Actor.h:169–174). */
export const UI_SILENT = 1; // no sound when used up
export const UI_MISS = 2; // ranged miss (projectile has no effects)
export const UI_CRITICAL = 4; // a critical hit happened
export const UI_FAKE = 8; // deplete the item but don't actually apply its effects
export const UI_NOAURA = 16; // ignore spellcasting aura checks
export const UI_NOCHARGE = 32; // don't deplete the item

// wild surge target-change types (Actor.h:225–227)
export const WSTC = Object.freeze({
	SETTYPE: 1, // change to this target type
	ADDTYPE: 2, // affect also this target type
	RANDOMIZE: 3, // choose a random target
});

/**
 * Verbal (Actor.h:380–437): the sound-slot / StrRefs index of each verbal constant. It was
 * spread over ~30 per-slot service lookups that boot never set (only CritHit/CritMiss), so
 * death cries, damage grunts, battle cries, selection, hide and banter never resolved.
 */
export const Verbal = Object.freeze({
	InitialMeet: 0,
	Panic: 1,
	Happy: 2,
	Unhappy: 3,
	UnhappySerious: 4,
	BreakingPoint: 5,
	Leader: 6,
	Tired: 7,
	Bored: 8,
	BattleCry: 9,
	Attack1: 14,
	Attack2: 15,
	Attack3: 16,
	Attack4: 17,
	Damage: 18,
	Die: 19,
	Hurt: 20,
	AreaForest: 21,
	AreaCity: 22,
	AreaDungeon: 23,
	AreaDay: 24,
	AreaNight: 25,
	Select: 26,
	Select2: 27,
	Select3: 28,
	Select4: 29,
	Select5: 30,
	Select6: 31,
	Command: 32,
	Insult: 44,
	Compliment: 47,
	Special: 50,
	React: 53,
	ReactSpecific: 54,
	Resp2Compliment: 55,
	Resp2Insult: 58,
	Hostile: 61,
	Dialog: 62,
	SelectRare: 63,
	CritHit: 65,
	CritMiss: 66,
	WeaponIneffective: 67,
	InventoryFull: 68,
	PickedPocket: 69,
	Existence1: 69,
	Hide: 70,
	SpellDisrupted: 71,
	TrapSet: 72,
	Existence4: 73,
	Bio: 74,
	Noop: 97,
	Select7: 98,
	Attack0: 99,
	count: 100,
});

// booksiwd2 (Actor.cpp:160–162): isClass -> IWD2 book ID.
export const booksiwd2 = [
	-1,
	IE_IWD2_SPELL_WIZARD,
	-1,
	-1,
	IE_IWD2_SPELL_BARD,
	IE_IWD2_SPELL_CLERIC,
	IE_IWD2_SPELL_DRUID,
	-1,
	IE_IWD2_SPELL_PALADIN,
	IE_IWD2_SPELL_RANGER,
	IE_IWD2_SPELL_SORCERER,
	-1,
	-1,
];

// --- damage animation statics (Actor.cpp:172–207) ---
// DAMAGE_LEVELS (Actor.cpp:172); slot 0 is unused in the original engine.
export const DAMAGE_LEVELS = 19;
// damageMainResources / damageSparks (Actor.cpp:175–193): ANIMATION1/ANIMATION2 defaults;
// damage.2da's MAIN/SPARKS columns overwrite them in InitActorTables (Actor.cpp:1788–1801,
// applyDamageTable below).
export const damageMainResources = [
	"BLOODCR",
	"BLOODS",
	"BLOODM",
	"BLOODL", // blood
	"SPFIRIMP",
	"SPFIRIMP",
	"SPFIRIMP", // fire
	"SPSHKIMP",
	"SPSHKIMP",
	"SPSHKIMP", // spark
	"SPFIRIMP",
	"SPFIRIMP",
	"SPFIRIMP", // ice
	"SHACID",
	"SHACID",
	"SHACID", // acid
	"SPDUSTY2",
	"SPDUSTY2",
	"SPDUSTY2", // disintegrate
];
export const damageSparks = [
	"",
	"",
	"",
	"",
	"SPBURN",
	"SPBURN",
	"SPBURN", // flames
	"SPSPARKS",
	"SPSPARKS",
	"SPSPARKS", // sparks
	"",
	"",
	"",
	"",
	"",
	"",
	"",
	"",
	"",
];
// damageBlendFlags (Actor.cpp:194) — all false until damage.2da says otherwise.
export const damageBlendFlags = new Array(DAMAGE_LEVELS).fill(false);
// damageGradients (Actor.cpp:200–207): BLOOD_GRADIENT=FIRE_GRADIENT=19, ICE_GRADIENT=71
// (STONE_GRADIENT=93 is defined upstream but unused); damage.2da's GRADIENT column overwrites.
export const damageGradients = [
	19, 19, 19, 19, 19, 19, 19, -1, -1, -1, 71, 71, 71, -1, -1, -1, -1, -1, -1,
];

/** InitActorTables clamp mutation (Actor.cpp:1775–1784): maximum_values[ability] =
 * GetMaximumAbility(), and the AC cap is 20 with ReverseToHit, 199 for iwd2.
 * Applied once per game at boot (upstream mutates the global table in
 * InitActorTables, which runs once per process). */
export function applyMaximumValues({ maximumAbility, reverseToHit }) {
	for (const stat of [IE.IE_STR, IE.IE_INT, IE.IE_DEX, IE.IE_CON, IE.IE_CHR, IE.IE_WIS]) {
		MAXIMUM_VALUES[stat] = maximumAbility;
	}
	MAXIMUM_VALUES[IE.IE_ARMORCLASS] = reverseToHit ? 20 : 199;
}

/** The first slot of three levels of damage, by the name dmgtypes.2da has for the type (damages.h:36–39). */
const DAMAGE_SLOTS = { FIRE: 4, ELECTRICITY: 7, COLD: 10, ACID: 13 };

/**
 * damage.2da pass of InitActorTables (Actor.cpp:1788–1806): MAIN/SPARKS/GRADIENT/BLEND per row.
 *
 * Port deviation (owner directive 2026-12-12, rule 25; DMGTYPES-1). The Enhanced Edition says in its own
 * dmgtypes.2da what a hit of each kind shows: ANIMATION1 once, ANIMATION2 lingering (IESDP, dmgtypes.2da).
 * Upstream leaves it for damage.2da, which paints a gradient over the hottest colors of the flame, so that
 * they turn grey with black edges, and lays up to three equal small flames on one spot, which add up to
 * white. Where the game has the table (`types`), it decides; its pictures bring their own colors.
 */
export function applyDamageTable(tm, types = null) {
	if (!tm) return;
	for (let i = 0; i < DAMAGE_LEVELS; i++) {
		const rowName = tm.getRowName(i);
		const main = tm.queryField(rowName, "MAIN");
		damageMainResources[i] = isStar(main) ? "" : main;
		const sparks = tm.queryField(rowName, "SPARKS");
		damageSparks[i] = isStar(sparks) ? "" : sparks;
		damageGradients[i] = tm.queryFieldSigned(rowName, "GRADIENT");
		damageBlendFlags[i] = (tm.queryFieldUnsigned(rowName, "BLEND") ?? 0) > 0;
	}
	for (const [type, slot] of types ? Object.entries(DAMAGE_SLOTS) : []) {
		const [hit, lingering] = ["ANIMATION1", "ANIMATION2"].map((column) => {
			const resource = types.queryField(type, column);
			return isStar(resource) ? "" : resource;
		});
		damageMainResources.fill(hit, slot, slot + 3);
		// upstream plays every level up to the one reached; the first alone makes it one
		damageSparks.fill("", slot, slot + 3)[slot] = lingering;
		damageGradients.fill(-1, slot, slot + 3);
	}
}

/** The types of damage by the name dmgtypes.2da has for them. */
const DAMAGE_WORDS = {
	FIRE: DAMAGE.DAMAGE_FIRE,
	PIERCING: DAMAGE.DAMAGE_PIERCING,
	SLASHING: DAMAGE.DAMAGE_SLASHING,
	CRUSHING: DAMAGE.DAMAGE_CRUSHING,
	MISSILE: DAMAGE.DAMAGE_MISSILE,
	ELECTRICITY: DAMAGE.DAMAGE_ELECTRICITY,
	COLD: DAMAGE.DAMAGE_COLD,
	MAGIC: DAMAGE.DAMAGE_MAGIC,
	ACID: DAMAGE.DAMAGE_ACID,
	POISON: DAMAGE.DAMAGE_POISON,
	MAGICFIRE: DAMAGE.DAMAGE_MAGICFIRE,
	MAGICCOLD: DAMAGE.DAMAGE_MAGICCOLD,
	STUNNING: DAMAGE.DAMAGE_STUNNING,
};
/** The sounds of blows that upstream builds from the armor: HIT_01A … HIT_04D. */
const BLOW_SOUND = /^HIT_0[1-4]$/i;
/** type of damage → its sound, "" for none; @type {Map<number, string>} */
const hitSounds = new Map();
/** @type {import("@gemrb-js/game-profiles").HitSounds|null} */
let blowSounds = null;

/**
 * Port deviation (rule 25; HITSOUND-1): what a hit sounds like, from the SOUND column of the game's dmgtypes.2da, or from
 * the profile of a game without it. Upstream has a list of its own, where flames play "FIRE", which no game ships. What
 * the game names and does not have (`exists`) is silence, as it was in the original.
 */
export function applyHitSounds(types, shipped = null, exists = () => true) {
	hitSounds.clear();
	blowSounds = shipped;
	for (const [word, type] of Object.entries(DAMAGE_WORDS)) {
		const sound = shipped ? shipped.sounds[word] : types?.queryField(word, "SOUND");
		if (sound === undefined || BLOW_SOUND.test(sound)) continue;
		hitSounds.set(type, isStar(sound) || !exists(sound) ? "" : sound);
	}
}

/** The name of a blow in IWD2: what it was dealt with, what it met, and one of several takes, never the same twice. */
function blowSound(actor, damagetype) {
	const weapon = blowSounds.weapons[damagetype];
	if (!weapon) return "";
	const inventory = actor.inventory;
	const worn = inventory?.getSlotItem?.(Inventory.getArmorSlot());
	const item = worn && actor.services.gameData?.getItem?.(worn.ItemResRef, true);
	const code = item?.AnimationType ?? "";
	if (item) actor.services.gameData.freeItem?.(item, worn.ItemResRef, false);
	const size = actor.circleSize ?? 1;
	let met = code[1] === "A" ? blowSounds.armors[code[0]] : undefined;
	if (!met && blowSounds.bones.includes(actor.BaseStats[IE.IE_ANIMATION_ID])) met = "BN";
	met ??= blowSounds.bodies[Math.min(Math.max(size, 1), blowSounds.bodies.length) - 1];
	const takes = weapon.takes[met];
	let take = RAND(1, takes);
	if (actor.lastBlow === `${weapon.name}${met}${take}`) take = (take % takes) + 1;
	actor.lastBlow = `${weapon.name}${met}${take}`;
	return `H_${weapon.name}_${met}${take}`;
}

// armor_types / dmg_types (Actor.cpp:4823–4824): IWD2 hit-sound name fragments.
const armorTypes = ["BN", "CH", "CL", "LR", "ML", "MM", "MS", "PT"];
const dmgTypes = ["PC", "SL", "BL", "ML", "RK"];

// --- avprefix statics (Actor.cpp:252–259), filled by applyAvatarTables ---
// The derived-animation-id chain lives in three *file-statics* upstream (`static int avBase,
// avStance; static std::vector<avType> avPrefix;`), read by UpdateAnimationID
// (Actor.cpp:11589–11619) and filled once by InitActorTables (:2250–2273). The port read them
// as instance fields nothing ever assigned, so `newAnimID` was always 0 and the first guard
// returned 1 every time: the sex-change avatar bump and `GemRB.FillPlayerInfo`'s -1/-2/-3 error
// arms were unreachable (wave-14 S1-01).
let avBase = 0;
let avStance = 0;
/** @type {Array<{ avresref: string, avtable: object|null, stat: number }>} */
const avPrefix = [];

/** The `avprefix.2da` pass of InitActorTables (Actor.cpp:2250–2273).
 * `loadTable(ref)` resolves an `avType.avresref` to a table; `translateStat(name)` is
 * `core->TranslateStat` (`GameData.js:267`). */
export function applyAvatarTables(tm, loadTable, translateStat) {
	avBase = 0;
	avPrefix.length = 0;
	if (!tm) return;
	const avpCount = tm.getRowCount();
	if (!(avpCount > 0 && avpCount < 8)) return; // Actor.cpp:2255
	const fields = avPrefix;
	avBase = tm.queryFieldSigned(0, 0);
	const poi = String(tm.queryField(0, 1) ?? "");
	avStance = poi.startsWith("*") ? -1 : tm.queryFieldSigned(0, 1);
	for (let i = 0; i < avpCount - 1; i++) {
		const avresref = String(tm.queryField(i + 1, 0) ?? "");
		const avtable = loadTable ? loadTable(avresref) : null;
		fields.push({
			avresref,
			avtable,
			stat: avtable && translateStat ? translateStat(avtable.queryField(0, 0)) : 0,
		});
	}
}

/** The module-level avprefix state, for the tests and for `FillPlayerInfo`. */
export function getAvatarTables() {
	return { avBase, avStance, avPrefix };
}

/** The verbal constant of each attack stance (Actor.cpp:4979–4995). */
const SWING_VERBALS = new Map([
	[IE_ANI.ATTACK_SLASH, Verbal.Attack1],
	[IE_ANI.ATTACK_BACKSLASH, Verbal.Attack2],
	[IE_ANI.ATTACK_JAB, Verbal.Attack3],
	[IE_ANI.SHOOT, Verbal.Attack4],
]);
/** ANIMSOUND-1: the slot of an animation's INI file for each verbal constant that upstream looks up in the 2DA. */
const ANIMATION_SOUND_SLOTS = Object.freeze({
	[Verbal.Attack0]: "attack",
	[Verbal.Attack1]: "attack_slash",
	[Verbal.Attack2]: "attack_backslash",
	[Verbal.Attack3]: "attack_jab",
	[Verbal.Attack4]: "shoot",
	[Verbal.Damage]: "damage",
	[Verbal.Die]: "die",
	[Verbal.BattleCry]: "battle_cry",
	[Verbal.Dialog]: "selection",
	[Verbal.Select]: "selection",
	[Verbal.Select2]: "selection",
	[Verbal.Select3]: "selection",
	[Verbal.Select4]: "selection",
	[Verbal.Select5]: "selection",
	[Verbal.Select6]: "selection",
	[Verbal.Select7]: "selection",
});

/** STANCESOUND-1: the sounds that belong to a movement: the slot of the INI file, and the row of the 2DA. */
const STANCE_SOUNDS = new Map([
	[IE_ANI.CAST, { slot: "cast", row: 4 }],
	[IE_ANI.CONJURE, { slot: "conjure", row: 6 }],
	[IE_ANI.HEAD_TURN, { slot: "head_turn", row: 12 }],
	[IE_ANI.EMERGE, { slot: "emerge", row: 28 }],
	[IE_ANI.HIDE, { slot: "hide", row: 30 }],
]);

// --- InitActorTables statics (Actor.cpp:72–93), filled by boot.js ---
// featStats/featMax (Actor.cpp:78–79) from featreq.2da cols 0–1 (Actor.cpp:1877–1894).
export const featStats = new Array(Feat.count).fill(0);
export const featMax = new Array(Feat.count).fill(0);
// csound (Actor.cpp:90) from csound.2da col 0 (Actor.cpp:1820–1836); bg1/bg2 only.
export const csound = new Array(Verbal.count).fill(0);
// VCMap (Actor.cpp:93): verbal constant remap, identity when vcremap.2da is absent
// (Actor.cpp:2153–2169).
export const vcMap = Array.from({ length: Verbal.count }, (_, i) => i);
// skillstats/stat2skill (Actor.cpp:72–73) from skillsta.2da (Actor.cpp:2171–2193).
export const skillStatsTable = [];
export const stat2SkillMap = [];
// raceID2Name (Actor.cpp:88) from the racetext.2da pass (Actor.cpp:2282–2289).
export const raceID2Name = {};
// IWD2HitTable/BABClassMap (Actor.cpp:80–81), filled for 3ed games only (Actor.cpp:1908–1963).
export const iwd2HitTable = new Map(); // ResRef -> [{ level, bab, apr }]
export const babClassMap = {}; // classis (not id!) -> BAB table ResRef
// Port addition (NEXTGAME-2): a boot only writes the rows its game has, so these start empty for each game.
PluginMgr.Get().registerCleanup(() => {
	for (const list of [featStats, featMax, csound]) list.fill(0);
	for (let i = 0; i < vcMap.length; i++) vcMap[i] = i;
	skillStatsTable.length = 0;
	for (const map of [stat2SkillMap, raceID2Name, babClassMap])
		for (const key of Object.keys(map)) delete map[key];
	iwd2HitTable.clear();
});

// GetIWD2BoonBonus (Actor.cpp:5231–5245): iwd2 cleric kits casting a boon innate
// (SPIN263–SPIN271) get +1 caster level.
function getIWD2BoonBonus(act) {
	if (!act.third) return 0;
	if (!act.getClericLevel()) return 0;
	// no need to check for kits, since if you don't have it, you don't get the spell
	if (!act.SpellResRef?.startsWith("SPIN2")) return 0;
	const num = Number.parseInt(act.SpellResRef.slice(4), 10);
	return num >= 263 && num <= 271 ? 1 : 0;
}

// SetLevelBAB (Actor.cpp:6757–6768): the 3ed per-class BAB table lookup. Upstream asserts
// the table exists; the port logs and returns 0 instead (rule 12 — asserts are compiled
// out upstream, where this would read garbage).
function setLevelBAB(level, index) {
	if (!level) return 0;
	const ref = babClassMap[index];
	const table = ref ? iwd2HitTable.get(ref) : undefined;
	if (!table) {
		Log(
			LogLevel.ERROR,
			"Actor",
			"SetLevelBAB: no IWD2 hit table for classis {} (level {})",
			index,
			level,
		); // Actor.cpp:6762–6765
		return 0;
	}
	return table[level - 1]?.bab ?? 0;
}

/** Interaction types (Actor.h:160–166). */
export const I = Object.freeze({
	NONE: 0,
	INSULT: 1,
	COMPLIMENT: 2,
	SPECIAL: 3,
	INSULT_RESP: 4,
	COMPL_RESP: 5,
	DIALOG: 6,
});

/**
 * CheckInteract (Actor.cpp:3671–3711): interact.2da's talker row × target column. One
 * character picks the type; PST cells hold several "<type><slot>" pairs, one chosen at random.
 * It was an unset `checkInteract` service, so V2 banter never started.
 */
function checkInteract(actor, talker, target) {
	const interact = actor.services.gameData?.loadTable?.("interact");
	if (!interact) return I.NONE;
	const value = String(interact.queryField(talker, target) ?? "");
	let offset = 0;
	let x = 0;
	const length = value.length;
	if (length > 1) {
		// PST: we round the length up, so the last * will be also chosen
		x = (actor.services.roll ?? coreRoll)(1, Math.trunc((length + 1) / 2), -1);
		x *= 2;
		// convert '1', '2' and '3' to 0x100, 0x200, 0x300 respectively, all the rest becomes 0
		offset = (value.charCodeAt(x + 1) || 0) - 48;
		if (offset > 3) offset = 0;
		offset <<= 8;
	}
	switch (value[x]) {
		case "*":
			return I.DIALOG;
		case "s":
			return offset + I.SPECIAL;
		case "c":
			return offset + I.COMPLIMENT;
		case "i":
			return offset + I.INSULT;
		case "I":
			return offset + I.INSULT_RESP;
		case "C":
			return offset + I.COMPL_RESP;
		default:
			break;
	}
	return I.NONE;
}

/** GetVarName (Actor.cpp:5548–5556): the IDS symbol for a value, "" when the table is absent. */
function getVarName(actor, table, value) {
	const symbol = actor.services.loadSymbol?.(table);
	if (symbol != null && symbol !== -1) return symbol.getValue(value) ?? "";
	return "";
}

const REF_LIGHTNESS = 43; // Actor.cpp:53 ref_lightness

/**
 * HideFailed (Actor.cpp:11110–11137): a failed hide disables the Stealth button for a round,
 * then (3rd edition only) says why. It was an unset `hideFailed` service, so a failed hide
 * could be retried at once.
 */
function hideFailed(actor, reason = -1, skill = 0, roll = 0, targetDC = 0) {
	const queue = actor.fxqueue;
	const opcode = queue?.svc?.().resolveEffect?.("DisableButton") ?? 0xffffffff;
	const newfx = queue?.createEffect?.(opcode, 0, 0 /* ACT_STEALTH */, FX_DURATION.INSTANT_LIMITED);
	if (newfx) {
		newfx.Duration = coreTime(actor).round_sec;
		actor.services.applyEffect?.(newfx, actor, actor);
	}
	if (!actor.third) return;
	const displaymsg = actor.services.displaymsg;
	const bonus = actor.getAbilityBonus?.(IE.IE_DEX) ?? 0;
	switch (reason) {
		case 0:
			// ~Failed hide in shadows check! Hide in shadows check %d vs. D20 roll %d (%d Dexterity ability modifier)~
			displaymsg?.displayRollStringName(
				ieStrRef.ROLL10,
				GUIColors.LIGHTGREY,
				actor,
				skill,
				roll,
				bonus,
			);
			break;
		case 1:
			// ~Failed hide in shadows because you were seen by creature! …~
			displaymsg?.displayRollStringName(
				ieStrRef.ROLL8,
				GUIColors.LIGHTGREY,
				actor,
				skill,
				targetDC,
				roll,
			);
			break;
		case 2:
			// ~Failed hide in shadows because you were heard by creature! …~
			displaymsg?.displayRollStringName(
				ieStrRef.ROLL7,
				GUIColors.LIGHTGREY,
				actor,
				skill,
				targetDC,
				roll,
			);
			break;
		default:
			// no message
			break;
	}
}

// Modal states (Actor.h:50–58).
export const Modal = Object.freeze({
	None: 0,
	BattleSong: 1,
	DetectTraps: 2,
	Stealth: 3,
	TurnUndead: 4,
	ShamanDance: 5,
});

/** ChunkActor (Actor.cpp:4279–4319) — only the visual part of chunking: the actor
 * becomes a body part and seven script-less, self-removing copies fly apart. */
export function chunkActor(actor) {
	// non-const: ClearSearchMapFor mutates the searchmap now
	const map = actor.getCurrentArea();
	if (!map) return;
	if (!map.isVisible(actor.Pos)) return; // protect against ctrl-shift-y
	// TODO: play chunky animation / particles #128
	// for now fake a fountain by spawning more actors to explode
	actor.setBase(IE.IE_ANIMATION_ID, 0x220);
	// disable movement etc., just in case
	actor.setBaseBit(IE.IE_STATE_ID, IE.STATE_STUNNED, true);
	const game = actor.services.game;
	const removeCreature = actor.fxqueue?.svc().resolveEffect("RemoveCreature") ?? 0xffffffff;
	const bodyParts = [0x200, 0x200, 0x210, 0x220, 0x230, 0x240, 0x240];
	for (const animID of bodyParts) {
		const copy = actor.copySelf(true, false);
		map.clearSearchMapFor(copy);
		copy.setBase(IE.IE_GOLD, 0);
		copy.setStance(IE_ANI.TWITCH); // force only one loop of the animation
		copy.setAnimationID(animID);
		copy.setBase(IE.IE_DONOTJUMP, DNJ.UNHINDERED);
		copy.moveTo(actor.Pos.add(orientedOffset(randomOrientation(), RAND(5, 40))));
		copy.setBase(IE.IE_DONOTJUMP, 0); // revert, so we get occlusion
		for (let i = 0; i < MAX_SCRIPTS; ++i) copy.setScript("", i, false);
		// make it expire
		copy.setInternalFlag(IF.REALLYDIED, BitOp.OR);
		const fx = copy.fxqueue?.createEffect(removeCreature, 0, 0, FX_DURATION.DELAY_PERMANENT);
		if (!fx) {
			Log(
				LogLevel.ERROR,
				"Actor",
				"ChunkActor: no RemoveCreature effect for {}",
				copy.getScriptName(),
			);
			continue;
		}
		fx.Target = FX_TARGET.SELF;
		fx.Duration =
			(game?.gameTime ?? 0) + Math.trunc((game?.time.round_size ?? 0) / 2) + RAND(-30, 30);
		copy.fxqueue.addEffect(fx, true);
	}
	for (let i = 0; i < MAX_SCRIPTS; ++i) actor.setScript("", i, false);
}

/** PersonalizePSTString (Actor.cpp:6583–6595) — PST stealth messages exist once per
 * party member: the strref is offset by the IE_SPECIFIC-derived member index. */
export function personalizePSTString(ref, pc) {
	if (pc.Modal.State !== Modal.Stealth) return ref;
	if (!pc.services.hasFeature?.(GFFlags.PST_STATE_FLAGS)) return ref;
	let pcOffset = 8;
	const specific = pc.getStat(IE.IE_SPECIFIC);
	const spec2offset = [0, 7, 5, 6, 4, 3, 2, 1];
	if (specific >= 2 && specific <= 9) pcOffset = spec2offset[specific - 2];
	return (ref + pcOffset) >>> 0;
}

/**
 * WildSurgeSpellMods (Actor.h:228–236) — zero-initialized per Actor.h:523
 * (`WildSurgeSpellMods wildSurgeMods {};`). ResetCastingState memsets it.
 */
export function makeWildSurgeMods() {
	return {
		num_castings: 0, // number of times to cast
		num_wildrolls: 0, // number of times to roll
		projectile_id: 0, // new projectile id
		target_change_type: 0, // settype, addtype, randomize
		target_type: 0, // type to use when target_change_type is not WSTC_RANDOMIZE
		projectile_speed_mod: 0, // factor in percents
		saving_throw_mod: 0,
	};
}

/** maximum_values clamp table (Actor.cpp:1507–1524) — 0 means no clamp. */
export const MAXIMUM_VALUES = [
	32767, 32767, 20, 100, 100, 100, 100, 25, 10, 25, 25, 25, 25, 25, 200, 200, 200, 200, 200, 200,
	200, 100, 100, 100, 100, 100, 255, 255, 255, 255, 100, 100, 200, 200, 128, 255, 25, 100, 25, 25,
	25, 25, 25, 999999999, 999999999, 999999999, 25, 25, 200, 255, 200, 100, 100, 200, 200, 25, 10,
	100, 1, 1, 255, 1, 1, 0, 1023, 1, 1, 1, 128, 128, 1, 9999, 25, 200, 200, 255, 1, 20, 20, 25, 25,
	1, 1, 255, 25, 25, 255, 255, 25, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
	255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
	255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 4294967295, 4294967295, 4294967295, 255, 100,
	100, 100, 999999, 5, 5, 999999, 1, 1, 1, 25, 25, 255, 1, 1, 1, 25, 0, 100, 100, 1, 255, 255, 255,
	255, 255, 255, 255, 255, 255, 255, 20, 255, 255, 1, 20, 255, 999999999, 999999999, 1, 1,
	999999999, 999999999, 0, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 25, 25, 255,
	255, 255, 65535, 65535, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 128, 255, 65535, 3, 255, 255, 255, 255, 255,
	255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 65535, 65535, 15, 0, 128, 128, 128, 128,
	128, 128, 128, 128, 128, 128, 0, 0, 0, 0, 0, 0,
];

/** PCF name registry (Actor.cpp:1528–1559) — stat index → function name. */
export const PCF_NAMES = Object.freeze({
	0: "pcf_hitpoint",
	1: "pcf_maxhitpoint",
	31: "pcf_intoxication",
	34: "pcf_level_fighter",
	36: "pcf_stat_str",
	38: "pcf_stat_int",
	39: "pcf_stat_wis",
	40: "pcf_stat_dex",
	41: "pcf_stat_con",
	42: "pcf_stat_cha",
	44: "pcf_xp",
	45: "pcf_gold",
	46: "pcf_morale_break",
	48: "pcf_reputation",
	62: "pcf_entangle",
	63: "pcf_sanctuary",
	64: "pcf_minorglobe",
	65: "pcf_shieldglobe",
	66: "pcf_grease",
	67: "pcf_web",
	68: "pcf_level_mage",
	69: "pcf_level_thief",
	83: "pcf_minhitpoint",
	142: "pcf_berserk",
	201: "pcf_avatarremoval",
	204: "pcf_dbutton",
	205: "pcf_animid",
	206: "pcf_state",
	207: "pcf_extstate",
	208: "pcf_color",
	209: "pcf_color",
	210: "pcf_color",
	211: "pcf_color",
	212: "pcf_color",
	213: "pcf_color",
	214: "pcf_color",
	217: "pcf_alignment",
	218: "pcf_dbutton",
	219: "pcf_armorlevel",
	232: "pcf_class",
	234: "pcf_ea",
	240: "pcf_level_barbarian",
	241: "pcf_level_bard",
	242: "pcf_level_cleric",
	243: "pcf_level_druid",
	244: "pcf_level_monk",
	245: "pcf_level_paladin",
	246: "pcf_level_ranger",
	247: "pcf_level_sorcerer",
	252: "pcf_morale",
	253: "pcf_bounce",
});

/** Actor (Actor.h) — stat-system slice. */
export const GD_CHECK = 1;
export const GD_FEEDBACK = 2; // Actor.h:89–91

// Weapon style/usage flags (Actor.h:245–253).
const WEAPON_FIST = 0;
const WEAPON_MELEE = 1;
const WEAPON_RANGED = 2;
const WEAPON_STYLEMASK = 15;
/** ASTYLES.IDS of BG2:EE, the second argument of AttackedBy. */
const ATTACK_STYLE = Object.freeze({ DEFAULT: 0, MELEE: 1, RANGED: 2 });
const WEAPON_LEFTHAND = 16;
const WEAPON_USESTRENGTH = 32;
const WEAPON_USESTRENGTH_HIT = 128;
const WEAPON_FINESSE = 256;
// Actor.cpp:55–56 item types and :609–612 kit ids. These were read from service
// fields nobody set until r1326; the swashbuckler fallback was 0x4009, not 0x400C.
const IT_SCROLL = 11;
const IT_WAND = 35;
const KIT_BASECLASS = 0x4000;
const KIT_SWASHBUCKLER = KIT_BASECLASS + 12;
const KIT_WILDMAGE = KIT_BASECLASS + 30;
const KIT_BARBARIAN = KIT_BASECLASS + 31;
const BG2_KITMASK = 0xffffc000; // Actor.cpp:608
// What the game files hold for the last two (kitlist.2da, kit.ids): usability flags, not
// KIT_BASECLASS plus a row. With upstream's numbers alone neither kit is ever recognised.
const KIT_FLAG_WILDMAGE = 0x80000000;
const KIT_FLAG_BARBARIAN = 0x40000000;
const isWildMageKit = (kit) => kit === KIT_WILDMAGE || kit === KIT_FLAG_WILDMAGE;
const isBarbarianKit = (kit) => kit === KIT_BARBARIAN || kit === KIT_FLAG_BARBARIAN;

/**
 * The kitlist entry of a BG2 kit value, or null for a plain class (0 or 0x4000).
 *
 * Port deviation (KIT-1, AGENTS.md rule 25): Actor.cpp:633, :648, :11765 and :11801 test the
 * value bit by bit against the usability flags. That fits IWD2 and the mage schools. Every
 * other BG2 kit is stored as 0x4000 plus its kitlist row, so Kensai (0x4003) matched the
 * Berserker (flag 1), and without a class upstream gives up (:666). The row is read here
 * instead, as GUICommon.py:309 does; the remaining values are single flags and must be equal.
 */
function findBG2Kit(class2kits, kit) {
	const value = kit >>> 0;
	if (value === 0 || value === KIT_BASECLASS) return null;
	const byRow = (value & BG2_KITMASK) >>> 0 === KIT_BASECLASS;
	const row = value & ~BG2_KITMASK;
	for (const [classID, entry] of Object.entries(class2kits ?? {})) {
		const at = byRow
			? (entry?.indices ?? []).indexOf(row)
			: (entry?.ids ?? []).findIndex((flag) => flag >>> 0 === value);
		if (at >= 0)
			return {
				classID: Number(classID),
				row: entry.indices?.[at] ?? 0,
				name: entry.kitNames?.[at] ?? "",
			};
	}
	return null;
}

/**
 * ApplyClabEntry (Actor.cpp:533–586) — apply/remove one clab cell: AP_ applies a
 * spell (or removes its effects), GA_ grants/removes a spell, FA_/FS_ are IWD2
 * innate/song name strrefs, RA_ removes an ability by id (the port's
 * removeSpellById mirrors upstream's numeric RemoveSpell call).
 * — verified, unit-tested (actor-verify.test.js).
 */
function applyClabEntry(actor, res, remove) {
	const getClabSpellType = (spellRef) => {
		if (!actor.services.hasFeature?.(GFFlags.HAS_SPELLLIST)) return -1;
		const gameData = actor.services.gameData;
		const spl = gameData?.getSpell?.(spellRef, true);
		if (!spl) return -1;
		// in iwd2 kits grant a bunch of regular spells as innates, so force their
		// type; shapes have their own spell type but the spells are marked innate
		let spellbookMask = 1 << IE_IWD2_SPELL_INNATE;
		if (spl.SpellType === IE_SPL.SONG) {
			spellbookMask = 1 << IE_IWD2_SPELL_SONG;
		}
		gameData?.freeSpell?.(spl, spellRef, false);
		return spellbookMask;
	};

	const clabRef = res.slice(3, 3 + RESREF_SIZE);
	// ieVariable::BeginsWith uses strnicmp (ie_types.h:103, CString.h:203–209).
	const prefix = res.slice(0, 3).toUpperCase();
	if (prefix === "AP_") {
		if (remove) {
			actor.fxqueue.removeAllEffectsBySource(clabRef);
		} else {
			actor.services.applySpell?.(clabRef, actor, actor, 0);
		}
	} else if (prefix === "GA_") {
		if (remove) {
			actor.spellbook.removeSpell(clabRef);
		} else {
			actor.learnSpell(clabRef, LS_MEMO, getClabSpellType(clabRef));
		}
	} else if (prefix === "FA_") {
		// iwd2 only: innate name strref — learn just to get the feedback string
		if (remove) {
			actor.fxqueue.removeAllEffectsBySource(clabRef);
		} else {
			actor.learnSpell(clabRef, LS_MEMO | LS_LEARN, 1 << IE_IWD2_SPELL_INNATE);
			actor.spellbook.removeSpell(clabRef);
			actor.services.applySpell?.(clabRef, actor, actor, 0);
		}
	} else if (prefix === "FS_") {
		// iwd2 only: song name strref (used by unused kits)
		if (remove) {
			actor.fxqueue.removeAllEffectsBySource(clabRef);
		} else {
			actor.learnSpell(clabRef, LS_LEARN, 1 << IE_IWD2_SPELL_SONG);
			actor.spellbook.removeSpell(clabRef);
			actor.services.applySpell?.(clabRef, actor, actor, 0);
		}
	} else if (prefix === "RA_") {
		// iwd2 only: remove ability
		const ability = Number.parseInt(res.slice(3), 10) || 0; // atoi
		actor.spellbook.removeSpellById(ability);
	}
}

/**
 * ApplyClab_internal (Actor.cpp:588–606) — iterate the clab table's level columns
 * up to maxLevel (minus diff when removing, so unattained levels' non-sticky
 * permanent effects aren't stripped) and apply/remove each non-star cell.
 * — verified, unit-tested (actor-verify.test.js).
 */
function applyClabInternal(actor, clab, level, remove, diff) {
	// QUIETLOG-8: kits that gain nothing name a table that their game was never shipped with; the loader notes it.
	const table = actor.services.gameData?.loadTable?.(clab, true);
	if (!table) return;
	const row = table.getRowCount();
	let maxLevel = level;
	if (remove) maxLevel -= diff;
	for (let i = 0; i < maxLevel; i++) {
		for (let j = 0; j < row; j++) {
			const res = table.queryField(j, i); // not really a variable, just a big buffer
			if (isStar(res)) continue;
			applyClabEntry(actor, res, remove);
		}
	}
}

/**
 * WeaponSlotMatchesHand (Actor.cpp:9611–9624) — does an effect's weapon-slot filter
 * match the hitting hand: 0 = current weapon (by SourceRef), 1 = main hand,
 * 2 = off-hand, 3 = all weapons. Exported for the headless pin.
 * — verified, unit-tested (actor-verify.test.js).
 */
export function weaponSlotMatchesHand(slot, wi, fx, leftOrRight) {
	if (slot === 0 && fx.SourceRef === wi.item?.Name) return true; // current weapon
	if (slot === 1 && !leftOrRight) return true; // main hand weapon (or its ammo)
	if (slot === 2 && leftOrRight) return true; // off-hand weapon
	if (slot === 3) return true; // both weapons == all weapons
	return false;
}

/**
 * AdjustEnchantment (Actor.cpp:9626–9689) — the weapon's effective enchantment
 * against a target: EnchantmentVsCreatureType overrides it for matching creatures,
 * then EnchantmentBonus adds to it for matching weapon flags (magical/silver/
 * two-handed/cursed/cold-iron and their negations). Exported for the headless pin.
 * — verified, unit-tested (actor-verify.test.js).
 */
export function adjustEnchantment(wielder, target, wi) {
	let enchantment = wi.enchantment;
	let fx = wielder.fxqueue.hasEffect({ name: "EnchantmentVsCreatureType", opcode: -1 });
	if (
		fx &&
		matchIds(target, fx.Parameter2, fx.Parameter1) &&
		(!fx.Parameter4 || fx.Parameter4 === wi.item?.ItemType) &&
		weaponSlotMatchesHand(fx.Parameter3, wi, fx, wielder.usedLeftHand)
	) {
		enchantment = fx.IsVariable;
	}
	fx = wielder.fxqueue.hasEffect({ name: "EnchantmentBonus", opcode: -1 });
	if (
		fx &&
		(!fx.Parameter4 || fx.Parameter4 === wi.item?.ItemType) &&
		weaponSlotMatchesHand(fx.IsVariable, wi, fx, wielder.usedLeftHand)
	) {
		// the same list as fx_immune_to_weapon, but just goes up to 11
		const flags = wi.item?.Flags ?? 0;
		let match;
		switch (fx.Parameter2) {
			case 0: // enchantment level
				match = wi.enchantment <= fx.Parameter1;
				break;
			case 1: // all magical weapons
				match = flags & IE_ITEM.MAGICAL;
				break;
			case 2: // all non-magical weapons
				match = !(flags & IE_ITEM.MAGICAL);
				break;
			case 3: // all silver weapons
				match = flags & IE_ITEM.SILVER;
				break;
			case 4: // all non-silver weapons
				match = !(flags & IE_ITEM.SILVER);
				break;
			case 5: // all non-magical non-silver weapons
				match = !(flags & (IE_ITEM.MAGICAL | IE_ITEM.SILVER));
				break;
			case 6: // all twohanded
				match = flags & IE_ITEM.TWO_HANDED;
				break;
			case 7: // all not twohanded
				match = !(flags & IE_ITEM.TWO_HANDED);
				break;
			case 8: // all cursed
				match = flags & IE_ITEM.CURSED;
				break;
			case 9: // all non-cursed
				match = !(flags & IE_ITEM.CURSED);
				break;
			case 10: // all cold-iron
				match = flags & IE_ITEM.COLD_IRON;
				break;
			case 11: // all non cold-iron
				match = !(flags & IE_ITEM.COLD_IRON);
				break;
			default:
				match = false;
		}
		if (match) enchantment += fx.Parameter1;
	}
	return enchantment >>> 0; // ieDword addition wraps (includes/ie_types.h:30)
}

/** WeaponInfo (Actor.h:258–274) — one hand's cached weapon data. */
function createWeaponInfo() {
	return {
		slot: 0,
		enchantment: 0,
		range: 0,
		itemtype: 0,
		itemflags: 0,
		prof: 0,
		backstabbing: false,
		wflags: 0,
		critmulti: 0,
		critrange: 0,
		profdmgbon: 0,
		launcherDmgBonus: 0,
		launcherTHAC0Bonus: 0,
		item: null,
		extHeader: null,
	};
}

/** A deep data copy that keeps the prototype (the C++ copy constructor for plain structs). */
function structuredCloneWithProto(obj) {
	return Object.assign(Object.create(Object.getPrototypeOf(obj)), structuredClone({ ...obj }));
}

/** Port addition (debugging aid): names for Game.lastPartyAttack, never live objects. */
function partyAttackRecord(attacker, time, target = null) {
	const id = target ?? attacker.area?.getActorByGlobalID?.(attacker.objects?.LastTarget);
	return {
		attacker: attacker.getScriptName?.() || attacker.getName?.() || "?",
		target: id ? id.getScriptName?.() || id.getName?.() || "?" : "?",
		time,
	};
}

/**
 * HARMLESS-1. Port deviation (data over GemRB, which adds the bonuses all the same, Actor.cpp:7590-7600): a weapon without
 * dice and without a bonus of its own does no damage, however strong or skilled its bearer is. IESDP says so of the
 * extended header of ITM V1, and the original Icewind Dale II does the same. The teachers of the tutorial of Baldur's Gate fight with such swords.
 */
export const isHarmlessWeapon = (header, wi) =>
	header.DiceThrown === 0 && header.DamageBonus === 0 && !wi?.launcherDmgBonus;

/**
 * The non-critical half of the hit comparison (Actor.cpp:7601–7615), extracted so its law can be
 * pinned without a live weapon chain (r2210, R20-TEST-01):
 *
 * ```cpp
 * if (target->Immobile() || (target->GetStat(IE_STATE_ID) & STATE_SLEEP)) success = true;
 * else if (roll == 1) success = false;
 * else success = (roll + rollMod) > (ReverseToHit ? tohit : defense);
 * ```
 *
 * Port deviation (rule 25; TIEHITS-1): with THAC0 a roll that exactly meets the number needed hits.
 * The BG2:EE manual says "equal to or greater" and works an example (Mastering Melee and Magic,
 * pp. 15–16); Actor.cpp:7613 asks for more, which cost every attack one chance in twenty. Icewind Dale II
 * does the same in the other direction, and its 20 always hits (`tieHits`, TIEHITS-2).
 *
 * @param {object} a
 * @param {number} a.roll the d20 (or the attacker's own attack-roll dice)
 * @param {number} a.rollMod `tohit`, or `defense` when ReverseToHit is on
 * @param {number} a.defense `target->GetDefense(damagetype, wflags, attacker)`
 * @param {number} a.toHit the attacker's effective THAC0
 * @param {boolean} a.reverseToHit Actor's ReverseToHit (PST-style roll-under)
 * @param {boolean} a.immobile the target is immobile or asleep — always hit
 * @param {boolean} [a.tieHits] a roll that meets the armor class hits, and so does each 20
 * @returns {boolean}
 */
export function resolveNonCriticalAttack({
	roll,
	rollMod,
	defense,
	toHit,
	reverseToHit,
	immobile,
	tieHits = false,
}) {
	if (immobile) return true;
	if (roll === 1) return false;
	if (reverseToHit) return roll + rollMod >= toHit;
	return tieHits ? roll === 20 || roll + rollMod >= defense : roll + rollMod > defense;
}

/** `core->Time.attack_round_size` for any actor-shaped object — the orbit of seven call sites that
 * used to write `services.attackRoundSize ?? 6` and swallow the fallback (round-52 USE52-4). It is a
 * module function because several pins drive `Actor.prototype` methods on duck-typed actors that
 * carry only `services`; the `Actor` method above is the discoverable spelling. */
export function attackRoundSizeOf(actor) {
	const seam = actor.services?.attackRoundSize;
	if (seam != null) return seam;
	const time = actor.svc?.().getTime?.()?.attack_round_size;
	if (time != null) return time;
	if (!noAttackRoundSizeWarned) {
		noAttackRoundSizeWarned = true;
		Log(
			LogLevel.WARNING,
			"Actor",
			"no attackRoundSize seam; the round falls back to the port's 6 ms",
		);
	}
	return 6;
}

let noAttackRoundSizeWarned = false;

export class Actor extends Movable {
	/** IsCriticalEffectEligible (Actor.cpp:7360) — verified, unit-tested (r1603-actor-misc-laws.test.js). Weapon/category/attack-type filters. */
	static isCriticalEffectEligible(wi, fx) {
		// only on the currently hitting weapon?
		// Actor.cpp:7363 — ResRef compare is case-insensitive (strnicmp)
		if (fx.Parameter2 === 1 && !resRefEquals(fx.SourceRef, wi?.item?.Name)) return false;
		// only on the hitting weapon's category?
		if (fx.Parameter3 && fx.Parameter3 !== wi?.item?.ItemType) return false;
		// does the attack type match?
		const at = wi?.extHeader?.AttackType;
		if (fx.IsVariable === 1 && at !== ITEM_AT.MELEE) return false;
		if (fx.IsVariable === 2 && at !== ITEM_AT.BOW && at !== ITEM_AT.PROJECTILE) return false;
		if (fx.IsVariable === 3 && at !== ITEM_AT.MAGIC) return false;
		return true;
	}

	/**
	 * ApplyCriticalEffect (Actor.cpp:7376–7392) — on a critical hit/miss, cast the
	 * wielder's CastSpellOnCriticalHit / CastSpellOnCriticalMiss spell at the target
	 * if the weapon qualifies (IsCriticalEffectEligible). Called from the attack-roll
	 * resolution (Actor.cpp:7658/7660; port: performAttack limbs).
	 * — verified, unit-tested (actor-verify.test.js).
	 */
	static applyCriticalEffect(actor, target, wi, hit) {
		const ref = hit
			? { name: "CastSpellOnCriticalHit", opcode: -1 }
			: { name: "CastSpellOnCriticalMiss", opcode: -1 };
		const fx = actor.fxqueue.hasEffect(ref);
		if (!fx) return;
		if (!Actor.isCriticalEffectEligible(wi, fx)) return;
		actor.services.applySpell?.(fx.Resource, target, actor, actor.getXPLevel(false));
	}

	constructor(services = {}) {
		super(ScriptableType.ST_ACTOR, services);
		// Actor.cpp:249 — pathfinding retry budget starts clean for every actor.
		this.resetPathTries();
		// Actor.h:297–316 — value-initialized timer block; only nextComment is randomized.
		this.Timers = {
			lastOverrideCheck: 0,
			lastAttack: 0,
			nextAttack: 0,
			nextComment: 100 + RAND(0, 350),
			nextWalkSound: 0,
			roundStart: 0,
			removalTime: 0,
			fatigueComplaintDelay: 0,
			lastScriptCheck: 0,
			lastConBonus: 0,
			lastRested: 0,
			lastFatigueCheck: 0,
			remainingTalkSoundTime: 0,
			lastTalkTimeCheckAt: 0,
			checkHP: 2,
			checkHPTime: 0,
		};
		// Inventory inventory (Actor.h:477) — a value member set up in the ctor
		// (Actor.cpp:267–270); ReadInventory (CREImporter.cpp:1092–1149) sizes it.
		// Deviation: an injected `services.inventory` stands in for headless tests.
		this.inventory = services.inventory ?? new Inventory(services);
		if (!services.inventory) {
			this.inventory.setInventoryType(ieInventoryType.CREATURE);
			this.inventory.setOwner(this);
		}
		// Actor.h:515 — WeaponInfo weaponInfo[2]{} is a value member, always present.
		this.weaponInfo = [createWeaponInfo(), createWeaponInfo()];
		// Actor.h:522 — the fx_polymorph cache: the last form's resref and polystat stats.
		this.polymorphCache = null;
		// Actor.cpp:1676 — ReverseToHit = HasFeature(REVERSE_TOHIT); true for every
		// game except IWD2 (static upstream, instance here). BG2 boot injects the flag.
		this.ReverseToHit = services.hasFeature?.(GFFlags.REVERSE_TOHIT) ? 1 : 0;
		// The actor's own effect queue; owner binding is Actor.cpp:269.
		this.fxqueue = services.fxqueue ?? services.createFxqueue?.() ?? null;
		this.fxqueue?.setOwner?.(this);
		// Spellbook is a by-value member upstream (Actor.h:478).
		this.spellbook = services.spellbook ?? new Spellbook(services);

		// InitActorTables is canonical in CharGen.js and runs once during boot, before actors.
		CFGCache.stateInvisible = this.pst_flags ? IE.STATE_PST_INVIS : IE.STATE_INVISIBLE;
		CFGCache.checkAbilities = Boolean(services.hasFeature?.(GFFlags.CHECK_ABILITIES));

		// stats_t is ieDword[] (Actor.h:450–451): the storage *is* the wrap. See
		// ie_types.js `statArray` — a plain array here carried negatives that C++
		// never has (found-issues SIGN-5 and the four sites it hid).
		this.BaseStats = statArray(MAX_STATS);
		this.Modified = statArray(MAX_STATS);
		this.PrevStats = null;
		this.pcfRegistry = new Map(); // stat index → fn(actor, old, new)
		this.maximumValues = MAXIMUM_VALUES;
		// Actor.cpp:280 — hated-race defaults are 0xff, not the zero used by other stats.
		for (let i = 0; i < 7; i++) this.BaseStats[IE.IE_HATEDRACE2 + i] = 0xff;

		// Actor.cpp:284–285 — projectile immunity is sized from the projectile server.
		const projectileCount =
			services.getHighestProjectileNumber?.() ??
			services.projectileServer?.getHighestProjectileNumber?.() ??
			services.game?.projectileServer?.getHighestProjectileNumber?.();
		if (Number.isInteger(projectileCount) && projectileCount >= 0) {
			this.projectileImmunity = new Array(projectileCount).fill(false);
		} else {
			// headless seam missing (r1430: boot now wires projectileServer, so real
			// boots size the array like upstream Actor.cpp:284)
			this.projectileImmunity = [];
			if (!projectileCountWarningShown) {
				projectileCountWarningShown = true;
				Log(
					LogLevel.WARNING,
					"Actor",
					"getHighestProjectileNumber service missing: projectileImmunity left unsized (Actor.cpp:284–285).",
				);
			}
		}

		// Actor.h:453–554 — remaining value-member defaults.
		this.DeathCounters = [0, 0, 0, 0];
		this.BardSong = "";
		this.PCStats = null;
		this.SmallPortrait = "";
		this.LargePortrait = "";
		this.ShortName = "";
		this.LongName = "";
		this.ShortStrRef = -1; // Actor.h:464
		this.LongStrRef = -1; // Actor.h:465
		this.UsedExit = "";
		this.LastArea = "";
		this.ShieldRef = "";
		this.HelmetRef = "";
		this.WeaponRef = "";
		this.multiclass = 0;
		this.GotLUFeedback = false; // Actor.h:498 — level-up feedback latch (pcf_xp)
		this.WMLevelMod = 0; // Actor.h:499 — wild magic caster-level modifier
		this.panicMode = PanicMode.None; // Actor.h:510
		this.vfxDict = new Map();
		this.vfxQueue = [];
		this.castingSound = null;
		this.attackcount = 0;
		this.usedLeftHand = false;
		this.LastDamageType = 0;
		this.LastDamage = 0;
		this.BackstabResRef = "*";
		this.currentStance = { anim: [], shadow: [] };
		/** @type {{sound: string, channel: number, frame: number, stance: number} | null} it waits for its picture (SOUNDFRAME-1) */
		this.lateSound = null;
		this.playedCommandSound = false;
		this.AttackStance = 0;
		this.attackProjectile = null;
		this.secondround = false;
		this.attacksperround = 0;
		this._drawingRegion = new Region();
		this.wildSurgeMods = makeWildSurgeMods();
		this.creVersion = services.creVersion ?? CREVersion.GemRB;
		this.Spawned = Boolean(services.spawned);
		this.InParty = services.InParty ?? 0;
		this.AppearanceFlags = services.AppearanceFlags ?? 0;
		// Actor.h:470–475. BG2 CREs leave them empty (CREImporter.cpp:1386–1387), and
		// CheckOnDeath still sets the empty KillVar global (Actor.cpp CheckOnDeath).
		this.KillVar = "";
		this.IncKillVar = "";
		this.SetDeathVar = 0;
		this.IncKillCount = 0;
		this.deadArea = "";
		// PST:EE SetRenderable (PSTEE-16 port deviation): a draw-only switch, read by draw() and
		// shouldDrawCircle() alone, so a hidden creature stays a valid target. Runtime state only.
		this.renderable = true;
		this.appearance = services.appearance ?? 0xffffff;
		this.InTrap = 0;
		this.disarmTrap = 0;
		this.lastExit = 0;
		this.walkScale = 0;
		this.Modal = {
			State: Modal.None,
			Spell: "",
			LingeringSpell: "",
			LingeringCount: 0,
			LastApplyTime: 0,
			FirstApply: true,
		};
		this.FollowOffset = new Point(0, 0);
		this.TalkCount = services.TalkCount ?? 0;
		this.InteractCount = services.InteractCount ?? 0;
		this.StrRefs = new Array(100).fill(0);
		this.anims = null;
		this.timeStartStep = 0;
		// Actor::previousStates (Actor.cpp:2894–2897) — the PCStats->States snapshot the
		// refresh diff compares against; default-constructed States are all invalid.
		this.previousStates = Array.from({ length: MAX_PORTRAIT_ICONS }, () => new PCState());
		this.weapSlotCount = 4;
		this.lastSave = { savingThrow: [0, 0, 0, 0, 0], prevType: -1, prevRoll: -1 };
		// Actor.cpp:6756 — `static const int BaseAttackBonusDecrement = 5;` (iwd2:
		// tohit points per extra attack per round); used by SetBaseAPRandAB/BAB2APR.
		this.BaseAttackBonusDecrement = 5;
		// Actor.cpp:287 — roll the initial saving throws before constructing AC/ToHit.
		this.rollSaves();
		this.AC = services.AC ?? new ArmorClass(services);
		this.ToHit = services.ToHit ?? new ToHitStats(services);
		this.AC.setOwner(this);
		this.ToHit.setOwner(this);
		this.spellStatesSize = services.spellStatesSize ?? CFGCache.spellStatesSize;
		this.spellStates = new Array(this.spellStatesSize).fill(0);
		this.IWDSound = Boolean(services.hasFeature?.(GFFlags.SOUNDS_INI));
		this.ignoredFields = {
			unknownIWDByte1: 0,
			difficultyMargin: 0,
			pstColorBytes: new Array(10).fill(0),
			pstPersonalSpace: 0,
			pstOverlayOffset: 0,
			pstWord1: 0,
			pstWord2: 0,
			pstBG1colors: new Array(7).fill(0),
			pstDwords: new Array(36).fill(0),
			saveGlobalID: 0,
			savelocalID: 0,
			viewPos: new Point(0, 0),
			CREResRef: "",
			IWDAutoSaveLoc: 0,
			IWDUnknowns: new Array(15).fill(0),
			IWDUnknowns2: new Array(3).fill(0),
			IgnoredGender: 0,
			maybeStar: 0,
			altName: "",
			iwd2XPValue: 0,
			origScriptName: "",
			iwd2DRLevel: 0,
		};
		// post_change_functions (Actor.cpp:1528–1529) is a static table upstream.
		this.registerDefaultPCFs();
	}

	/** Schedule (Actor.cpp:8309–8317). */
	schedule(gameTime, checkHide, time = this.services.game?.time ?? defaultScheduleTime) {
		return (
			(!checkHide || Boolean(this.InternalFlags & IF.VISIBLE)) &&
			schedule(this.appearance, gameTime, time)
		);
	}

	/** ForceScriptCheck (Actor.cpp:8430–8440) — verified, unit-tested (r1604-actor-scriptcheck-feedback.test.js). */
	forceScriptCheck() {
		if (!this.Timers.lastScriptCheck) this.Timers.lastScriptCheck = this.Ticks;
		this.Timers.lastScriptCheck = (this.Timers.lastScriptCheck + 1) >>> 0;
		if ((this.Timers.lastScriptCheck - this.Ticks) >>> 0 < 3) return false;
		this.Timers.lastScriptCheck = this.Ticks;
		return true;
	}

	/** IsInExtendedParty (Actor.cpp:11427–11431). */
	isInExtendedParty() {
		return this.getStat(IE.IE_EA) <= IE.EA_FAMILIAR || this.InParty > 0;
	}

	/** GetXPLevel (Actor.cpp:5200–5228,10723–10736,11816–11822). */
	getXPLevel(modified = false, gameData = this.getCurrentArea()?.game?.services.gameData) {
		const stats = modified ? this.Modified : this.BaseStats;
		if (this.creVersion === CREVersion.V2_2) return stats[IE.IE_CLASSLEVELSUM] >>> 0;
		const data = this.services.gameData ?? gameData;
		const info = data?.getClassLevelInfo?.(this.getBase(IE.IE_CLASS));
		const formerClass = this.getStat(IE.IE_MC_FLAGS) & IE.MC_WAS_ANY;
		const dual = info?.playerClass && formerClass && !(formerClass & (formerClass - 1));
		let total = stats[IE.IE_LEVEL];
		let count = 1;
		if (dual) {
			if (stats[IE.IE_LEVEL2] > 0) {
				count++;
				total += stats[IE.IE_LEVEL2];
			}
		} else if (info?.multiclass) {
			count = info.multiclass.toString(2).replaceAll("0", "").length;
			if (count >= 2) total += stats[IE.IE_LEVEL2];
			if (count >= 3) total += stats[IE.IE_LEVEL3];
		}
		return Math.trunc(Math.fround(Math.fround(total) / count) + 0.5) >>> 0;
	}

	/** GetConHealAmount (Actor.cpp:3168–3181) via GetConstitutionBonus (Interface.cpp:3994–4009). */
	getConHealAmount(game = this.services.game) {
		if (!game) return 0;
		const nameless = game.svc().hasFeature(GFFlags.AREA_OVERRIDE) && game.getPC(0, false) === this;
		const column = nameless ? STAT_CON.TNO_REGEN : STAT_CON.HP_REGEN;
		const constitution = this.Modified[IE.IE_CON];
		const data = this.services.gameData ?? game.services.gameData;
		const rate =
			this.services.getConstitutionBonus?.(column, constitution) ??
			data?.getConstitutionBonus?.(column, constitution) ??
			0;
		return nameless || !rate ? rate : Math.imul(rate, game.time.defaultTicksPerSec);
	}

	/** Heal (Actor.cpp:8205–8214). Nonpositive amounts restore full health. */
	heal(hp) {
		const max = this.getStat(IE.IE_MAXHITPOINTS);
		// Actor.cpp:8208 — `stat_t newHp = BaseStats[IE_HITPOINTS] + hp;` is an
		// UNSIGNED sum, so a downed member's -10 wraps and std::min picks the
		// maximum: healing a corpse restores it to full. `>>> 0` is that sum
		// (r2085 SIGN-5).
		const newHp = (this.getBase(IE.IE_HITPOINTS) + hp) >>> 0;
		this.setBase(IE.IE_HITPOINTS, hp > 0 ? Math.min(newHp, max) : max);
	}

	/** Rest (Actor.cpp:9389–9423). Spellbook charging uses the actor's book interface. */
	rest(hours, game) {
		const inventory = this.inventory;
		const book = this.spellbook ?? this.services.spellbook;
		if (hours < 8) {
			const data = this.services.gameData ?? game.services.gameData;
			const intox = data?.loadTable("intoxcon", true);
			const rate = intox?.queryFieldSigned(String(this.getStat(IE.IE_CON)), "RECOVERY_RATE");
			const detox =
				rate > 0 ? Math.trunc((hours * game.time.hour_sec) / Math.min(100, rate)) : hours * 25;
			this.newBase(IE.IE_INTOXICATION, -detox, MOD_TYPE.ADDITIVE);
			// Actor.cpp:9393–9407 — partial rest restores hours*10 spell levels:
			// RestoreSpellLevel(level, -1) → default typemask ~0. NOTE: FindUnchargedSpell
			// treats SET bits as EXCLUSIONS (Spellbook.cpp:812 "bitfield disabling type"),
			// so ~0 excludes EVERY book and the recharge is a verbatim upstream no-op —
			// the loop still walks levels 1..15 with remaining unchanged. Ported as-is
			// per rule 1 (w7 V4; the wave-7 report's "recharges" premise was misread).
			let remaining = hours * 10;
			inventory?.chargeAllItems(remaining);
			let level = 1;
			while (remaining > 0 && level < 16) {
				const memorizedSpell = this.restoreSpellLevel(level, -1);
				remaining -= memorizedSpell;
				if (memorizedSpell === 0) level += 1;
			}
		} else {
			this.Timers.lastRested = this.Timers.lastFatigueCheck = game.gameTime;
			this.setBase(IE.IE_FATIGUE, 0);
			this.setBase(IE.IE_INTOXICATION, 0);
			inventory?.chargeAllItems(0);
			book?.chargeAllSpells();
		}
		this.resetCommentTime();
	}

	/** GetFindPathRequestPriority / IsInCombat (Actor.cpp:292–301,681–687). */
	getFindPathRequestPriority() {
		if (this.isInExtendedParty()) return FindPathRequestPriority.Highest;
		const { LastTarget, LastSpellTarget, LastTargetPos } = this.objects;
		const inCombat =
			LastTarget ||
			LastSpellTarget ||
			!LastTargetPos.isInvalid() ||
			this.getStat(IE.IE_STATE_ID) & IE.STATE_PANIC;
		return inCombat ? FindPathRequestPriority.High : FindPathRequestPriority.Normal;
	}

	/** SetInTrap (Actor.cpp:8320–8328). */
	setInTrap(index) {
		this.InTrap = index;
		if (index) this.InternalFlags |= IF.INTRAP;
		else this.InternalFlags &= ~IF.INTRAP;
	}

	/** Actor.h:1092–1093 and Actor.cpp:11648–11652. — verified, unit-tested (r1856-actor-unmentioned.test.js). */
	setDisarmingTrap(id) {
		this.disarmTrap = id >>> 0;
	}

	getDisarmingTrap() {
		return this.disarmTrap;
	}

	/** Persistent (Actor.cpp:6372–6378). */
	persistent() {
		return Boolean(this.InParty || this.InternalFlags & IF.FROMGAME);
	}

	/** SetPersistent (Actor.cpp:5793–5814). */
	setPersistent(partyslot) {
		if (partyslot < 0) {
			// demote actor to be saved in area (after moving between areas)
			this.InParty = 0;
			this.InternalFlags &= ~IF.FROMGAME;
			return;
		}
		this.InParty = partyslot & 0xff;
		this.InternalFlags |= IF.FROMGAME;
		// if an actor is coming from a game, it should have these too
		this.createStats();
		// ensure QSlots are set up to be what the class needs
		this.initButtons(this.getActiveClass(), false);
		if (this.PCStats.QuickWeaponSlots?.[0] !== 0xffff) return;
		// ReinitQuickSlots does not take care of weapon slots, so do it manually
		for (let i = 0; i < 4; i++) {
			this.setupQuickSlot(i + 16 /* ACT_WEAPON1 */, Inventory.getWeaponSlotFromQuick(i), 0);
		}
	}

	/** `core->Time.attack_round_size` — the combat round in ms (`Interface.h:108`, filled from the
	 * 2DA cell `ATTACK_ROUND`/`DURATION` at `Interface.cpp:907`), so upstream has **no** default to
	 * copy. The port's `6` is a marked fallback for a boot that never wired the seam; every read used
	 * to take it silently (round-52 USE52-4), so the seven sites share this one accessor and a
	 * missing seam is reported once per actor (rule 12). */
	attackRoundSize() {
		return attackRoundSizeOf(this);
	}

	/** ImmuneToProjectile / AddProjectileImmunity (Actor.cpp:10535–10547) — verified, unit-tested (r1603-actor-misc-laws.test.js). */
	immuneToProjectile(projectile) {
		return this.projectileImmunity[projectile] === true;
	}

	/** AddProjectileImmunity (Actor.cpp:10535–10539). */
	addProjectileImmunity(projectile) {
		this.projectileImmunity[projectile] = true;
	}

	/** BlocksSearchMap (Actor.cpp:10889–10895). */
	blocksSearchMap() {
		return (
			this.getStat(IE.IE_DONOTJUMP) < DNJ.UNHINDERED &&
			!(this.InternalFlags & (IF.REALLYDIED | IF.JUSTDIED)) &&
			!this.getStat(IE.IE_AVATARREMOVAL)
		);
	}

	/** SetPosition (Actor.cpp:5177–5194) and MoveTo (Movable.cpp:917–927). */
	setPosition(position, jump, radius = new Size(), size = -1) {
		this.resetPathTries();
		this.clearPath(true);
		const area = this.getCurrentArea();
		const exact = new Point(position.x, position.y);
		const tile = new SearchmapPoint(exact);
		const original = new SearchmapPoint(tile.x, tile.y);
		if (jump && !(this.getStat(IE.IE_DONOTJUMP) & DNJ.FIT) && size && area) {
			area.clearSearchMapFor(this);
			area.adjustPosition(tile, radius, size);
		}
		this.moveTo(tile.equals(original) ? exact : tile.toNavmapCenter());
	}

	/** MovementCommand (Actor.cpp:11619–11625). */
	movementCommand(command, runtime = this.services.scriptRuntime) {
		this.useExit(0);
		this.stop();
		this.addAction(runtime.generateAction(command), runtime);
		this.processActions(runtime);
	}

	releaseCurrentAction() {
		this.disarmTrap = 0xffffffff;
		super.releaseCurrentAction();
	}

	/** CannotPassEntrance / UseExit (Actor.cpp:10897–10933). */
	cannotPassEntrance(exitID) {
		return (
			this.lastExit !== exitID ||
			Boolean(this.InternalFlags & IF.PST_WMAPPING) ||
			!(this.InternalFlags & IF.USEEXIT)
		);
	}

	/** UseExit (Actor.cpp:10914–10933) — set/clear IF_USEEXIT and remember the exit. */
	useExit(exitID) {
		if (exitID) this.InternalFlags |= IF.USEEXIT;
		else {
			this.InternalFlags &= ~IF.USEEXIT;
			this.LastArea = this.AreaName;
			this.UsedExit =
				this.getCurrentArea()?.getInfoPointByGlobalID?.(this.lastExit)?.getScriptName() ?? "";
		}
		this.lastExit = exitID;
	}

	/** GetSpeed / SetSpeed (Actor.h:719–720, Actor.cpp:5348–5422). */
	getSpeed() {
		return this.walkScale;
	}

	/**
	 * Port deviation (rule 25; MORALEBACK-1): morale comes back only in RefreshPCStats (Actor.cpp:3070–3083),
	 * which skips creatures without a player class, so a commoner who panicked never stopped. Their
	 * files give them a recovery time as well. What is above 10 stays, as upstream leaves it.
	 */
	calmDown() {
		const mrec = this.getStat(IE.IE_MORALERECOVERYTIME);
		if (!mrec || (this.BaseStats[IE.IE_MORALE] | 0) >= 10 || !this.shouldModifyMorale()) return;
		const game = this.svc().game ?? this.getCurrentArea()?.game ?? this.services.game;
		if (game && !(game.gameTime % mrec)) this.newBase(IE.IE_MORALE, 1, MOD_TYPE.ADDITIVE);
	}

	/** ShouldModifyMorale (Actor.cpp:11894–11907). */
	shouldModifyMorale(game = this.getCurrentArea()?.game ?? this.services.game) {
		const pc = this.getStat(IE.IE_EA) === IE.EA_PC;
		if (this.pst_flags) return !pc;
		return !game?.hofMode || (pc && !(this.getStat(IE.IE_SPECFLAGS) & IE.SPECF_DRIVEN));
	}

	/** SetSpeed (Actor.h:720) — walkScale = CalculateSpeed(feedback). */
	setSpeed(feedback) {
		this.walkScale = this.calculateSpeed(feedback);
	}

	/** WalkTo / NewPath (Actor.cpp:8336–8366). */
	walkTo(destination, flags = 0, minDistance = 0, repath = false) {
		this.resetPathTries();
		if (this.InternalFlags & IF.REALLYDIED || !this.walkScale) return;
		this.InternalFlags = (this.InternalFlags & ~IF.RUNFLAGS) | (flags & IF.RUNFLAGS);
		this.resetCommentTime();
		super.walkTo(destination, minDistance, repath);
	}

	newPath() {
		if (this.Destination.equals(this.Pos)) return;
		// Actor.cpp:8336–8354 — WalkTo/FindPath take the first argument by
		// reference, so the debug lines report the saved destination, not a
		// possibly-mutated one.
		const savedDest = this.Destination;
		if (this.pathTries > MAX_PATH_TRIES) {
			logDebugPathfinder(
				"Actor::NewPath",
				"{}: PATH-TRIES ABANDON at {} dest={} after {} tries (max {}), actionID={}",
				this.getScriptName(),
				this.Pos,
				savedDest,
				this.pathTries,
				MAX_PATH_TRIES,
				this.CurrentAction ? this.CurrentAction.actionID | 0 : -1,
			);
			this.clearPath(true);
			this.resetPathTries();
			return;
		}
		logDebugPathfinder(
			"Actor::NewPath",
			"{}: re-path at {} dest={} minDist={} (requestedDist={}), tries={}, state={}",
			this.getScriptName(),
			this.Pos,
			savedDest,
			this.pathfindingDistance,
			this.requestedGoalDistance,
			this.pathTries,
			this.getMovementState() | 0,
		);
		this.walkTo(savedDest, this.InternalFlags, this.pathfindingDistance, true);
	}

	/** DoStep (Actor.cpp:6721–6728). */
	doStep(speed, time, game) {
		if (!this.svc().immobile(this, game)) super.doStep(speed, time, game);
	}

	/** Immobile (Actor.cpp:6702–6718). */
	immobile(game = this.services.game) {
		return Boolean(
			this.getStat(IE.IE_CASTERHOLD) ||
				this.getStat(IE.IE_HELD) ||
				this.getStat(IE.IE_STATE_ID) & IE.STATE_STILL ||
				game?.timeStoppedFor?.(this),
		);
	}

	/** registerPCF — wire a post-change function (PCF slice). */
	registerPCF(statIndex, fn) {
		this.pcfRegistry.set(statIndex, fn);
	}

	/** GetStat (Actor.cpp:443–450). */
	getStat(StatIndex) {
		// Actor.cpp:443–450 — StatIndex is unsigned int; a negative wraps huge
		// and fails the same bound check.
		if (StatIndex < 0 || StatIndex >= MAX_STATS) {
			Log(LogLevel.ERROR, "Actor", "Invalid creature stat queried ({}), using 0!", StatIndex); // Actor.cpp:446
			return 0;
		}
		return this.Modified[StatIndex];
	}

	/** GetSafeStat (Actor.cpp:453–462) — final value, not partial. */
	getSafeStat(StatIndex) {
		if (StatIndex < 0 || StatIndex >= MAX_STATS) {
			Log(
				LogLevel.ERROR,
				"Actor",
				"Invalid creature stat queried ({}), using 0 instead!",
				StatIndex,
			); // Actor.cpp:456
			return 0;
		}
		if (this.PrevStats) return this.PrevStats[StatIndex];
		return this.Modified[StatIndex];
	}

	/**
	 * GetAdjustedTime (Actor.cpp:11773–11784) — haste halves, slow doubles the
	 * interval. Haste mode 2 (walk speed) has no effect, so check the opcode
	 * param indirectly (the haste/slow effect may be later in the queue).
	 */
	getAdjustedTime(time) {
		const q = this.fxqueue;
		if (q?.hasEffectWithParam?.("State:Hasted", 0) || q?.hasEffectWithParam?.("State:Hasted", 1)) {
			return Math.trunc(time / 2);
		}
		if (q?.hasEffect?.("State:Slowed")) return time * 2;
		return time;
	}

	/** GetHighestLevel (Actor.cpp:10877–10887) — max of the three warrior levels. */
	getHighestLevel() {
		return Math.max(
			this.BaseStats[IE.IE_LEVEL],
			this.BaseStats[IE.IE_LEVEL2],
			this.BaseStats[IE.IE_LEVEL3],
		);
	}

	/** GetSubRace (Actor.cpp:11380–11390) — race mangled with subrace for IWD2. */
	getSubRace() {
		let lookup = this.Modified[IE.IE_RACE];
		if (this.third) {
			const subrace = this.Modified[IE.IE_SUBRACE];
			if (subrace) lookup = (lookup << 16) | subrace;
		}
		return lookup;
	}

	/** GetCGGender (Actor.cpp:2628–2639) — illusionary gender from the master. */
	getCGGender() {
		let gender = this.Modified[IE.IE_SEX];
		if (gender === IE.SEX_ILLUSION) {
			const master = this.services.game?.getActorByGlobalID?.(this.Modified[IE.IE_PUPPETMASTERID]);
			if (master) gender = master.Modified[IE.IE_SEX];
		}
		return gender;
	}

	/** GetSkillStat (Actor.cpp:10465–10469) — the stat backing an IWD2 skill.
	 * `skillstats` is the InitActorTables file-static, i.e. the module table (Actor.cpp:72–73,
	 * 2168–2190). Reading `this.skillstats` (never assigned) made this return -1 always, which
	 * broke IWDOpcodes' skill-penalty walk at iteration 0 (wave-14 S1-02). */
	getSkillStat(skill) {
		const skillstats = skillStatsTable;
		if (!skillstats || skill >= skillstats.length) return -1;
		return skillstats[skill][0];
	}

	/** GetBaseCasterLevel (Actor.cpp:5256–5285) — class level by spell type. */
	getBaseCasterLevel(spelltype, flags = 0) {
		const s = this.services;
		let level = 0;
		switch (spelltype) {
			case IE_SPL.PRIEST:
				level = this.getClericLevel();
				if (!level) level = this.getDruidLevel();
				if (!level) level = this.getPaladinLevel();
				// cleric/rangers: can't tell which class a spell is from, so ignore the distinction.
				if (!level) level = this.getRangerLevel();
				if (!level) level = this.getShamanLevel();
				break;
			case IE_SPL.WIZARD:
				level = this.getMageLevel();
				if (!level) level = this.getSorcererLevel();
				if (!level) level = this.getBardLevel();
				break;
			default:
				// Actor.cpp:5277–5279 — non-innate unhandled types log before the average
				// Port deviation (QUIETLOG-1): type 0 is that of the spells behind buttons, such as finding traps.
				if (spelltype !== IE_SPL.INNATE && spelltype !== 0) {
					Log(
						LogLevel.WARNING,
						"Actor",
						"Unhandled SPL type {}, using average casting level!",
						spelltype,
					);
				}
				break;
		}
		// if nothing was found, use the average level.
		if (!level && !flags) level = this.getXPLevel(true);
		return level;
	}

	/** HasPlayerClass (Actor.cpp:11816) — IE_CLASS is a player class. */
	hasPlayerClass() {
		const data = this.services.gameData ?? this.getCurrentArea()?.game?.services.gameData;
		return Boolean(data?.getClassLevelInfo?.(this.getBase(IE.IE_CLASS))?.playerClass);
	}

	/** IsMultiClassed (Actor.cpp:10723). */
	isMultiClassed() {
		const data = this.services.gameData ?? this.getCurrentArea()?.game?.services.gameData;
		return (data?.getClassLevelInfo?.(this.getBase(IE.IE_CLASS))?.multiclass ?? 0) > 0;
	}

	/** IsDualClassed (Actor.cpp:10729) — exactly one MC_WAS bit set (critters have garbage). */
	isDualClassed() {
		if (!this.hasPlayerClass()) return false;
		const was = this.Modified[IE.IE_MC_FLAGS] & IE.MC_WAS_ANY;
		return was.toString(2).replaceAll("0", "").length === 1;
	}

	/** GetAnyActiveCasterLevel (Actor.cpp:5341) — priest + wizard, strict for PCs. */
	getAnyActiveCasterLevel() {
		const strict = this.hasPlayerClass() ? 1 : 0;
		return (
			this.getBaseCasterLevel(IE_SPL.PRIEST, strict) +
			this.getBaseCasterLevel(IE_SPL.WIZARD, strict)
		);
	}

	/** IsInCombat (Actor.cpp:681) — attacking, casting, or fleeing. */
	isInCombat() {
		return Boolean(
			this.objects.LastTarget ||
				this.objects.LastSpellTarget ||
				!this.objects.LastTargetPos.isInvalid() ||
				this.getStat(IE.IE_STATE_ID) & IE.STATE_PANIC,
		);
	}

	/** HasVisibleHP (Actor.cpp:11627) — hidden by MC flag, spell state, or extstate. */
	hasVisibleHP() {
		const s = this.svc();
		if (!s.pstflags && this.getStat(IE.IE_MC_FLAGS) & IE.MC_HIDE_HP) return false;
		if (this.hasSpellState(OpcodeParams.SS_NOHPINFO)) return false;
		if (this.getStat(IE.IE_EXTSTATE_ID) & IE.EXTSTATE_NO_HP) return false;
		return true;
	}

	/** CastingLevelBonus (Actor.cpp:5314–5332). */
	castingLevelBonus(level, type) {
		switch (type) {
			case IE_SPL.PRIEST:
				return this.getStat(IE.IE_CASTINGLEVELBONUSCLERIC);
			case IE_SPL.WIZARD:
				return (this.getWildMod?.(level) ?? 0) + this.getStat(IE.IE_CASTINGLEVELBONUSMAGE);
			case IE_SPL.INNATE:
				return getIWD2BoonBonus(this); // Actor.cpp:5231–5245
			default:
				return 0;
		}
	}

	/** GetCasterLevel (Actor.cpp:5334–5338). */
	getCasterLevel(spelltype) {
		const level = this.getBaseCasterLevel(spelltype);
		return level + this.castingLevelBonus(level, spelltype);
	}

	/** GetStars (Actor.cpp:6892–6897) — proficiency stars, capped. */
	getStars(proficiency) {
		let stars = this.getStat(proficiency) & 0x07; // PROFS_MASK
		if (stars > 3) stars = 3; // STYLE_STAR_MAX
		return stars;
	}

	/** GetProficiency (Actor.cpp:2906–2928) — BG1+BG2 styles, whichever is better. */
	getProficiency(proftype) {
		switch (proftype) {
			case 254: // -2, hand to hand old style
				return 1;
			case 255: // -1, no proficiency
				return 0;
			default: {
				let prof = 0;
				// bg1 style proficiencies
				if (proftype <= IE.IE_EXTRAPROFICIENCY20 - IE.IE_PROFICIENCYBASTARDSWORD) {
					prof = this.getStat(IE.IE_PROFICIENCYBASTARDSWORD + proftype);
				}
				// bg2 style proficiencies (iwd2 feat-based ones share the range)
				if (proftype >= IE.IE_PROFICIENCYBASTARDSWORD && proftype <= IE.IE_EXTRAPROFICIENCY20) {
					prof = Math.max(prof, this.getStat(proftype));
				}
				return prof | 0;
			}
		}
	}

	/** GetArmorWeightClass (Actor.cpp:11509–11524) — IWD2 armor weight class. */
	getArmorWeightClass(armorType) {
		if (!this.third) return 0;
		const penalty = this.services.getArmorPenalty?.(armorType) ?? 0;
		if (penalty >= 1 && penalty < 4) return 1;
		if (penalty >= 4 && penalty < 7) return 2;
		if (penalty >= 7) return 3;
		return 0;
	}

	/** GetSpellFailure (Actor.cpp:2342–2365) — arcane/priest spell failure %. */
	getSpellFailure(arcana) {
		let base = arcana
			? this.Modified[IE.IE_SPELLFAILUREMAGE]
			: this.Modified[IE.IE_SPELLFAILUREPRIEST];
		if (this.hasSpellState(OpcodeParams.SS_DOMINATION)) base += 100;
		// blink's malus of 20% is handled in the effect; IWD2 20, others 50.
		if (this.hasSpellState(OpcodeParams.SS_DEAF)) {
			base += 20;
			if (!this.third) base += 30;
		}
		// Actor.cpp:2342–2365 — the chance and armor terms are ieDword values.
		if (!arcana) return base >>> 0;
		let armor = this.getTotalArmorFailure() >>> 0;
		if (armor) {
			const feat = this.getFeat(Feat.ArmoredArcana) >>> 0;
			if (armor < feat) armor = 0;
			else armor -= feat;
		}
		return (base + armor * 5) >>> 0;
	}

	/**
	 * HandleCastingStance (Actor.cpp:4239–4251) — true aborts the cast: a
	 * depleting cast of an unknown/unmemorized spell (BG2 only; IWD2 casts
	 * anyway). Otherwise sets the casting stance unless instant.
	 */
	handleCastingStance(spellResRef, deplete, instant) {
		const book = this.spellbook ?? this.services.spellbook;
		// iwd2 doesn't care, eg. Izbelah in the Volcano casts Temporal Stasis
		// without having it AND using a normal Spell(Myself,2081)
		if (deplete && !book?.haveSpell(spellResRef, HS_DEPLETE) && !this.third) {
			this.setStance(IE_ANI.READY);
			return true;
		}
		if (!instant) this.setStance(IE_ANI.CAST);
		return false;
	}

	/**
	 * CureInvisibility (Actor.cpp:10996–11021) — casting breaks invisibility:
	 * apply ForceVisible, fire BecameVisible if it worked, and downgrade
	 * improved invisibility (Parameter2 1 → 2) once detected.
	 */
	cureInvisibility() {
		const s = this.svc();
		const queue = this.fxqueue;
		if (this.Modified[IE.IE_STATE_ID] & s.stateInvisible) {
			const opcode = queue ? queue.svc().resolveEffect("ForceVisible") : 0xffffffff;
			const newfx = queue?.createEffect(opcode, 0, 0, FX_DURATION.INSTANT_PERMANENT);
			// Actor.cpp:10998–11000 goes through core->ApplyEffect, i.e. the immunity/bounce
			// gauntlet (Interface.cpp:3677–3716). The port applied straight into the actor's
			// queue, so a protected creature's invisibility was cured regardless of its
			// immunities (w9-SCRIPTABLE-7).
			if (newfx) this.#applyThroughCore(newfx);
			// not sure, but better than nothing
			if (!(this.Modified[IE.IE_STATE_ID] & s.stateInvisible)) {
				this.addTrigger(new TriggerEntry(TRIGGER.becamevisible));
			}
		}
		// change improved to weak invisibility once detected
		if (this.Modified[IE.IE_STATE_ID] & IE.STATE_INVIS2) {
			const invisOpcode = queue ? queue.svc().resolveEffect("State:Invisible") : 0xffffffff;
			for (const fx of queue?.effects ?? []) {
				if (fx.Opcode === invisOpcode && fx.Parameter2 === 1) fx.Parameter2 = 2;
			}
		}
	}

	/**
	 * CureSanctuary (Actor.cpp:11025–11032) — hostile spells break sanctuary:
	 * clear the overlay bit immediately, then apply Cure:Sanctuary.
	 */
	cureSanctuary() {
		// clear the overlay immediately
		pcf_sanctuary(
			this,
			this.Modified[IE.IE_SANCTUARY],
			this.Modified[IE.IE_SANCTUARY] & ~(1 << OV.OV_SANCTUARY),
		);
		const queue = this.fxqueue;
		const opcode = queue ? queue.svc().resolveEffect("Cure:Sanctuary") : 0xffffffff;
		const newfx = queue?.createEffect(opcode, 0, 0, FX_DURATION.INSTANT_PERMANENT);
		// core->ApplyEffect again (Actor.cpp:11029) — immunity first, then the queue.
		if (newfx) this.#applyThroughCore(newfx);
	}

	/** core->ApplyEffect(fx, this, this) — the Interface-level gauntlet
	 * (Interface.cpp:3677–3716). A harness without the seam keeps the old in-queue
	 * application, but says so (rule 12) instead of hiding the immunity bypass. */
	#applyThroughCore(newfx) {
		const core = this.svc().applyEffect;
		if (typeof core === "function") return core(newfx, this, this);
		Log(
			LogLevel.DEBUG,
			"Actor",
			"ApplyEffect: no core apply service; applying into the queue without the immunity check",
		);
		return this.fxqueue?.applyEffect(this, newfx) ?? 0;
	}

	/**
	 * ApplyEffectCopy (Actor.cpp:11696–11709) — clone an effect under a new
	 * opcode with the probability/level/save/resistance fields reset, then apply
	 * it directly. The global core->ApplyEffect immunity wrapper is approximated
	 * by the queue's direct apply (these copies are self-targeted, no resist).
	 */
	applyEffectCopy(oldfx, ref, _owner, param1, param2) {
		const queue = this.fxqueue;
		const opcode = queue ? queue.svc().resolveEffect(ref) : 0xffffffff;
		const newfx = queue?.createEffectCopy(oldfx, opcode, param1, param2);
		if (newfx) {
			newfx.ProbabilityRangeMin = 0;
			newfx.ProbabilityRangeMax = 100;
			newfx.MinAffectedLevel = 0;
			newfx.MaxAffectedLevel = 0;
			newfx.SavingThrowType = 0;
			newfx.Resistance = FX_RESIST.NO_RESIST_CAN_DISPEL;
			queue.applyEffect(this, newfx);
		} else {
			Log(
				LogLevel.ERROR,
				"Actor",
				"Failed to create effect copy for {}! Target: {}, Owner: {}",
				ref.Name ?? ref,
				this.getName?.() ?? "",
				_owner?.getName?.() ?? "",
			); // Actor.cpp:11708
		}
	}

	/** SetOverlay (Actor.cpp:10414–10419) — set an IE_SANCTUARY overlay bit (runs the PCF). */
	setOverlay(overlay) {
		if (overlay >= OVERLAY_COUNT) return;
		this.setStat(IE.IE_SANCTUARY, this.Modified[IE.IE_SANCTUARY] | (1 << overlay), 0);
	}

	/**
	 * ResetCommentTime (Actor.cpp:11433–11442) — re-arm the boredom comment
	 * timer after a cast; with no bored timeout, reset the party boredom
	 * counter instead.
	 */
	resetCommentTime() {
		const game = this.services.game;
		if (!game) return;
		const { roll } = this.svc();
		const boredTimeout = CFGCache.boredTimeout;
		if (boredTimeout) {
			// Actor.cpp:11437 — ieDword wrap
			this.Timers.nextComment = (game.gameTime + roll(5, 1000, Math.trunc(boredTimeout / 2))) >>> 0;
		} else {
			game.nextBored = 0;
			this.Timers.nextComment = (game.gameTime + roll(10, 500, 150)) >>> 0; // Actor.cpp:11440
		}
	}

	/** CheckSilenced (Actor.cpp:4253–4259) — silence, minus the escape hatches. */
	checkSilenced() {
		if (!(this.Modified[IE.IE_STATE_ID] & IE.STATE_SILENCED)) return false;
		// HasFeat (Actor.cpp:10516–10525), not GetFeat: a feat whose mapped stat is 0 is still a feat.
		if (this.hasFeat?.(Feat.SubvocalCasting)) return false;
		if (this.hasSpellState(OpcodeParams.SS_VOCALIZE)) return false;
		return true;
	}

	/**
	 * ConcentrationCheck (Actor.cpp:11656–11693) — IWD2: casting with an enemy
	 * within 5ft needs d20 + Concentration (+4 Combat Casting) vs 15 + spell
	 * level. Driven creatures auto-succeed; no enemies nearby, no check.
	 */
	concentrationCheck() {
		if (!this.third) return true;
		if (this.Modified[IE.IE_SPECFLAGS] & IE.SPECF_DRIVEN) return true;
		// anyone in a 5' radius?
		const neighbours =
			this.getCurrentArea()?.getAllActorsInRadius(
				this.Pos,
				GA.NO_DEAD | GA.NO_NEUTRAL | GA.NO_ALLY | GA.NO_SELF | GA.NO_UNSCHEDULED | GA.NO_HIDDEN,
				5,
				this,
			) ?? [];
		if (!neighbours.length) return true;
		const roll = this.luckyRoll(1, 20, 0);
		const concentration = this.getSkill?.(IE.IE_CONCENTRATION) ?? 0;
		let bonus = 0;
		if (this.hasFeat?.(Feat.CombatCasting)) bonus += 4; // HasFeat (Actor.cpp:10516–10525)
		const { getSpell, freeSpell, displaymsg } = this.svc();
		const spellRef = this.SpellResRef;
		const spl = getSpell(spellRef, true);
		if (!spl) return true;
		// Actor.cpp:11674–11679 — read the signed level before releasing the borrow.
		const difficultyClass = 15 + (spl.SpellLevel | 0);
		freeSpell(spl, spellRef, false);
		if (roll + concentration + bonus < difficultyClass) {
			if (this.InParty) {
				displaymsg?.displayRollStringName(
					ieStrRef.ROLL4,
					GUIColors.LIGHTGREY,
					this,
					roll + concentration,
					difficultyClass,
					bonus,
				);
			} else {
				displaymsg?.displayRollStringName(ieStrRef.ROLL5, GUIColors.LIGHTGREY, this);
			}
			return false;
		}
		if (this.InParty) {
			displaymsg?.displayRollStringName(
				ieStrRef.ROLL3,
				GUIColors.LIGHTGREY,
				this,
				roll + concentration,
				difficultyClass,
				bonus,
			);
		}
		return true;
	}

	/** GetElevation (Actor.cpp:8603–8606). */
	getElevation() {
		const area = this.getCurrentArea();
		return area ? area.getHeight(this.Pos) : 0;
	}

	/** GetScript (Actor.cpp:6569–6580). */
	getScript(scriptIndex, empty = false, skipNone = false) {
		if (this.Scripts[scriptIndex]) {
			const scriptRef = this.Scripts[scriptIndex].getName();
			if (skipNone && resRefEquals(scriptRef, "none")) return "";
			return scriptRef;
		}
		return empty ? "" : "None";
	}

	/** GetNumberOfAttacks (Actor.cpp:6729–6754) — base APR + dual-wield/haste. */
	getNumberOfAttacks() {
		let base = 0;
		let bonus = 0;
		const s = this.services;
		if (this.third) {
			// SetBaseAPRandAB(true) is the actor's own law (Actor.cpp:6734–6738); the seam's
			// missing provider made `third` APR the bonus alone (wave-14 S1-05).
			base = s.setBaseAPRandAB?.(this, true) ?? this.setBaseAPRandAB(true);
			// effects are stored with double values.
			const modified = this.getStat(IE.IE_NUMBEROFATTACKS) | 0; // Actor.cpp:6737 — signed int
			if (modified > base) base = modified;
			const dualWielding = s.isDualWielding?.(this) ?? this.isDualWielding(); // Actor.cpp:6740
			bonus = dualWielding ? 2 : 0;
			const diseased = { name: "State:Diseased", opcode: -1 };
			if (this.fxqueue?.hasEffectWithParam(diseased, OpcodeParams.RPD_SLOW)) bonus -= 2;
			if (this.fxqueue?.hasEffectWithParam(diseased, OpcodeParams.RPD_CONTAGION)) bonus -= 2;
			// iwd2 uses only regular haste.
			if (this.getStat(IE.IE_STATE_ID) & IE.STATE_HASTED) bonus += 2;
		} else {
			base = this.getStat(IE.IE_NUMBEROFATTACKS);
			const inventory = this.inventory;
			if (inventory?.fistsEquipped?.()) {
				bonus = s.getMonkBonus?.(0, this.getMonkLevel(), this) ?? 0;
			}
		}
		return (base + bonus) >>> 0; // Actor.cpp:6729,6754 — ieDword
	}

	/** GetDexterityAC (Actor.cpp:2368–2394) — dex AC bonus with armor cap. */
	getDexterityAC() {
		const s = this.services;
		if (!this.third) {
			return s.getDexterityBonus?.(2 /* STAT_DEX_AC */, this.getStat(IE.IE_DEX)) ?? 0;
		}
		let dexbonus = this.getAbilityBonus(IE.IE_DEX);
		if (dexbonus) {
			// max dex bonus derived from 8-spell failure (robes have no limit).
			const inventory = this.inventory;
			const armtype = inventory?.getArmorItemType?.() ?? 0;
			let armor = s.getArmorFailure?.(armtype) ?? 0;
			if (armor) {
				armor = 8 - armor;
				if (dexbonus > armor) dexbonus = armor;
			}
			// blindness negates the dex bonus.
			if (this.getStat(IE.IE_STATE_ID) & IE.STATE_BLIND && !this.hasFeat?.(Feat.BlindFight)) {
				// HasFeat (:2389)
				dexbonus = 0;
			}
		}
		return dexbonus;
	}

	/** GetWisdomAC (Actor.cpp:2397–2409) — monk wisdom AC bonus. */
	getWisdomAC() {
		if (!this.third || !this.getStat(IE.IE_LEVELMONK)) return 0;
		let bonus = 0;
		// any armor equipped negates the bonus.
		if ((this.getTotalArmorFailure?.() ?? 0) === 0) {
			bonus = this.getAbilityBonus(IE.IE_WIS);
		}
		return bonus;
	}

	/** GetTHAbilityBonus (Actor.cpp:7202–7250) — strength/dexterity to-hit. */
	getTHAbilityBonus(flags) {
		let dexbonus = 0;
		let strbonus = 0;
		const s = this.services;
		// strength bonus (discarded for ranged weapons later).
		if (flags & WEAPON_USESTRENGTH || flags & WEAPON_USESTRENGTH_HIT) {
			if (this.third) strbonus = this.getAbilityBonus(IE.IE_STR);
			else
				strbonus =
					s.getStrengthBonus?.(0, this.getStat(IE.IE_STR), this.getStat(IE.IE_STREXTRA)) ?? 0;
		}
		switch (flags & WEAPON_STYLEMASK) {
			case WEAPON_MELEE:
				if (flags & WEAPON_FINESSE && this.hasFeat?.(Feat.WeaponFinesse)) {
					// HasFeat (:7217)
					if (this.third) dexbonus = this.getAbilityBonus(IE.IE_DEX);
					else
						dexbonus =
							s.getDexterityBonus?.(1 /* STAT_DEX_MISSILE */, this.getStat(IE.IE_DEX)) ?? 0;
					// weapon finesse is not cumulative.
					if (dexbonus > strbonus) strbonus = 0;
					else dexbonus = 0;
				}
				break;
			case WEAPON_RANGED:
				if (this.third) dexbonus = this.getAbilityBonus(IE.IE_DEX);
				else
					dexbonus = s.getDexterityBonus?.(1 /* STAT_DEX_MISSILE */, this.getStat(IE.IE_DEX)) ?? 0;
				strbonus = 0;
				break;
			default:
				break;
		}
		// both bonuses are stored positive only in iwd2.
		if (this.third) {
			let modalFeatBonus = 0;
			if (this.PCStats) {
				modalFeatBonus -= this.PCStats.ExtraSettings[3]; // ModalFeat::EXPERTISE
				modalFeatBonus -= this.PCStats.ExtraSettings[4]; // ModalFeat::POWERATTACK
			}
			this.ToHit.SetAbilityBonus(dexbonus + strbonus + modalFeatBonus);
		} else {
			this.ToHit.SetAbilityBonus(-(dexbonus + strbonus));
		}
	}

	/** GetToHit (Actor.cpp:7110–7190) — the full to-hit roll for an attack. */
	getToHit(flags, target = null) {
		let generic = 0;
		let attacknum = this.attackcount ?? 0;
		const s = this.services;
		// dual-wielding modifier.
		if (s.isDualWielding?.(this) ?? this.isDualWielding()) {
			if (flags & WEAPON_LEFTHAND) {
				generic = this.getStat(IE.IE_HITBONUSLEFT);
				attacknum = 1;
			} else {
				generic = this.getStat(IE.IE_HITBONUSRIGHT);
				attacknum--;
			}
		}
		this.getTHAbilityBonus(flags);
		// armor unproficiency penalty.
		const pen = this.getArmorSkillPenaltyParts?.(1) ?? { armor: 0, shield: 0 };
		this.ToHit.SetArmorBonus(-pen.armor);
		this.ToHit.SetShieldBonus(-pen.shield);
		switch (flags & WEAPON_STYLEMASK) {
			case WEAPON_MELEE:
				generic += this.getStat(IE.IE_MELEETOHIT);
				break;
			case WEAPON_FIST:
				generic += this.getStat(IE.IE_FISTHIT);
				break;
			case WEAPON_RANGED:
				generic += this.getStat(IE.IE_MISSILEHITBONUS);
				break;
			default:
				break;
		}
		if (target) {
			// +4 when meleeing a ranged target. Port deviation (rule 25; BOWTARGET-1): Actor.cpp:7153
			// looks into the target's hand with the *attacker's* hand index, so a blow with the
			// off hand never got it.
			const twflags = target.weaponInfo?.[0]?.wflags ?? 0;
			if ((flags & WEAPON_STYLEMASK) !== WEAPON_RANGED && twflags & WEAPON_RANGED) generic += 4;
			// melee vs. unarmed.
			generic += (target.meleePenalty?.() ?? 0) - (this.meleePenalty?.() ?? 0);
			// +4 vs racial enemies.
			if (this.getRangerLevel()) generic += this.getRacialEnemyBonus?.(target) ?? 0;
			generic +=
				this.fxqueue?.bonusAgainstCreature({ name: "ToHitVsCreature", opcode: -1 }, target) ?? 0;
			// close-quarter ranged penalties (~2 feet).
			if (
				this.third &&
				(flags & WEAPON_STYLEMASK) === WEAPON_RANGED &&
				withinPersonalRange(target, this, 2)
			) {
				generic -= 4;
				if (!this.hasFeat?.(Feat.PreciseShot)) generic -= 4; // HasFeat (:7168)
			}
		}
		// Actor.cpp:7112,7174–7182 — narrow the generic bonus before the THAC0 sign change.
		generic = (generic + this.getStat(IE.IE_HITBONUS)) | 0;
		const reverse = s.isReverseToHit?.(this) ?? s.hasFeature?.(GFFlags.REVERSE_TOHIT);
		if (reverse) {
			this.ToHit.SetGenericBonus(-generic);
			return this.ToHit.GetTotal();
		}
		this.ToHit.SetGenericBonus(generic);
		// rapid shot gives an extra attack at full BAB.
		let rapid = this.hasSpellState(OpcodeParams.SS_RAPIDSHOT);
		rapid = rapid && (flags & WEAPON_STYLEMASK) === WEAPON_RANGED;
		if (rapid) {
			rapid = (this.attackcount ?? 0) + 1 === (this.attacksperround ?? 0);
			if (!rapid && (this.attacksperround ?? 0) > 2 && attacknum > 2) attacknum--;
			else if (rapid) attacknum = 0; // get max to hit
		}
		return this.ToHit.GetTotalForAttackNum(attacknum);
	}

	/** MeleePenalty (Actor.cpp:7102–7107) — unarmed non-monk penalty. */
	meleePenalty() {
		const s = this.services;
		if (this.getMonkLevel()) return 0;
		const inventory = this.inventory;
		if (inventory?.fistsEquipped?.()) return -4;
		return 0;
	}

	/** GetRacialEnemyBonus (Actor.cpp:11058–11081) — ranger hated-race bonus. */
	getRacialEnemyBonus(target) {
		if (!target) return 0;
		const s = this.services;
		if (this.third) {
			const level = this.getRangerLevel();
			if (this.Modified[IE.IE_HATEDRACE] === target.Modified[IE.IE_RACE]) {
				return Math.floor((level + 4) / 5);
			}
			// iwd2 supports multiple racial enemies via level progression.
			for (let i = 0; i < 7; i++) {
				if (this.Modified[IE.IE_HATEDRACE2 + i] === target.Modified[IE.IE_RACE]) {
					return Math.floor((level + 4) / 5) - i - 1;
				}
			}
			return 0;
		}
		if (this.Modified[IE.IE_HATEDRACE] === target.Modified[IE.IE_RACE]) return 4;
		return 0;
	}

	/**
	 * GetArmorSkillPenalty(profcheck) (Actor.cpp:11445–11453) — the 1-arg overload, which
	 * returns the summed penalty int. The parts form is getArmorSkillPenaltyParts
	 * (Actor.cpp:11456–…, `int& armor, int& shield`): upstream has two signatures and a
	 * caller that mixed them up silently got an object where it wanted a number
	 * (wave-7 F19, split r1641).
	 */
	getArmorSkillPenalty(profcheck = 1) {
		return this.getArmorSkillPenaltyParts(profcheck).total;
	}

	/** GetArmorSkillPenalty(profcheck, armor, shield) (Actor.cpp:11456–) — the ref form. */
	getArmorSkillPenaltyParts(profcheck = 1) {
		const result = { armor: 0, shield: 0, total: 0 };
		if (!this.third) return result;
		const s = this.services;
		const inventory = this.inventory;
		const armorType = inventory?.getArmorItemType?.() ?? 0;
		let penalty = s.getArmorPenalty?.(armorType) ?? 0;
		const weightClass = this.getArmorWeightClass(armorType);
		// ignore the penalty if proficient.
		if (profcheck && (this.getFeat?.(Feat.ArmourProficiency) ?? 0) >= weightClass) penalty = 0;
		let magical = false;
		const armorSlot = Inventory.getArmorSlot(); // Actor.cpp:11467
		const armorItem = inventory?.getSlotItem?.(armorSlot);
		if (armorItem) magical = armorItem.Flags & IE_INV_ITEM.MAGICAL; // Inventory.h:94
		if (magical) {
			penalty -= 1;
			if (penalty < 0) penalty = 0;
		}
		result.armor = penalty;
		// shield penalty.
		const shieldType = inventory?.getShieldItemType?.() ?? 0;
		let shieldPenalty = s.getShieldPenalty?.(shieldType) ?? 0;
		magical = false;
		const shieldSlot = inventory?.getShieldSlot?.() ?? -1;
		if (shieldSlot !== -1) {
			const shieldItem = inventory?.getSlotItem?.(shieldSlot);
			if (shieldItem) magical = shieldItem.Flags & IE_INV_ITEM.MAGICAL; // Inventory.h:94
		}
		if (magical) shieldPenalty = Math.max(0, shieldPenalty - 1);
		if (profcheck && this.hasFeat?.(Feat.ShieldProf)) shieldPenalty = 0;
		penalty += shieldPenalty;
		result.shield = shieldPenalty;
		result.total = -penalty;
		return result;
	}

	/** GetMaxEncumbrance (Actor.cpp:10442–10453) — strength-based weight limit. */
	getMaxEncumbrance() {
		const s = this.services;
		let max = s.getStrengthBonus?.(3, this.getStat(IE.IE_STR), this.getStat(IE.IE_STREXTRA)) ?? 0;
		const encMod = s.gameData?.loadTable?.("encmod", true); // Actor.cpp:10445 — optional kit table
		if (encMod) {
			const kit = this.getStat(IE.IE_KIT);
			const mod = encMod.queryFieldSigned?.(this.getKitName?.(kit), "ENCUMBRANCE_MOD_PERCENT") ?? 0;
			// C++ int division truncates (Actor.cpp:10449); operands are non-negative
			// in practice (max >= 0, mod >= -100) but the law is trunc
			max = Math.trunc((max * (mod + 100)) / 100);
		}
		if (this.hasFeat?.(Feat.StrongBack)) max += Math.trunc(max / 2); // HasFeat (:10451)
		return max;
	}

	/** GetEncumbranceFactor (Actor.cpp:5351–5369) — speed divisor by load. */
	getEncumbranceFactor(feedback = false) {
		const inventory = this.inventory;
		const encumbrance = inventory?.getWeight?.() ?? 0;
		const maxWeight = this.getMaxEncumbrance();
		if (encumbrance <= maxWeight || (this.BaseStats[IE.IE_EA] > IE.EA_GOODCUTOFF && !this.third))
			return 1;
		if (encumbrance <= maxWeight * 2) {
			if (feedback && this.services.hasFeedback?.(FT.STATES)) {
				this.services.displaymsg?.displayConstantStringName(
					HCStrings.HalfSpeed,
					GUIColors.WHITE,
					this,
				); // Actor.cpp:5361
			}
			return 2; // half speed
		}
		if (feedback && this.services.hasFeedback?.(FT.STATES)) {
			this.services.displaymsg?.displayConstantStringName(
				HCStrings.CantMove,
				GUIColors.WHITE,
				this,
			); // Actor.cpp:5366
		}
		return 123456789; // large enough to round to 0 as a divisor
	}

	/** ResetAttackProjectile (Actor.h:711) — verified, unit-tested (r1856-actor-unmentioned.test.js). */
	resetAttackProjectile() {
		this.attackProjectile = null;
	}

	/** GetArmorFailure (Actor.cpp:11533–11549) — armor/shield spell failure. */
	getArmorFailure() {
		const result = { armor: 0, shield: 0, total: 0 };
		if (!this.third) return result;
		const s = this.services;
		const inventory = this.inventory;
		const armorType = inventory?.getArmorItemType?.() ?? 0;
		const penalty = s.getArmorFailure?.(armorType) ?? 0;
		result.armor = penalty;
		const shieldType = inventory?.getShieldItemType?.() ?? 0;
		const shieldPenalty = s.getShieldPenalty?.(shieldType) ?? 0;
		result.shield = shieldPenalty;
		result.total = -(penalty + shieldPenalty);
		return result;
	}

	/** GetTotalArmorFailure (Actor.cpp:11526–11531). */
	getTotalArmorFailure() {
		const r = this.getArmorFailure();
		return r.armor + r.shield;
	}

	/** GetKitName (Actor.cpp:11796–11808) — kit name from the class/kit table. */
	getKitName(kitID) {
		const class2kits = this.services.class2kits ?? [];
		if (this.creVersion !== CREVersion.V2_2) return findBG2Kit(class2kits, kitID)?.name ?? "";
		for (const clsKitPair of Object.values(class2kits)) {
			let kitIdx = 0;
			for (const kit of clsKitPair.ids ?? []) {
				if (kitID & kit) return clsKitPair.kitNames?.[kitIdx] ?? "";
				kitIdx++;
			}
		}
		return "";
	}

	/** GetClassName (Actor.cpp:11790–11793). */
	getClassName(classID) {
		const class2kits = this.services.class2kits ?? [];
		return class2kits[classID]?.className ?? "";
	}

	/** GetRaceName (Actor.cpp:11909–11916). */
	getRaceName() {
		return raceID2Name[this.BaseStats[IE.IE_RACE]] ?? "";
	}

	/** GetVerbalConstant (Actor.cpp:3563–3570) — the single pick; the random-range overload
	 * (Actor.cpp:3572–3585) is folded into the same method. */
	getVerbalConstant(index, count = -1) {
		if (count < 0) {
			if (index >= Verbal.count) return -1; // ieStrRef.INVALID
			return this.StrRefs[index] ?? -1;
		}
		// find the first INVALID in [index, index+count), then pick at random.
		// Actor.cpp:3585 — upstream picks with RAND(0, count-1) (the engine RNG),
		// not Math.random; the port rolls through the injected core->Roll seam.
		let n = 0;
		for (let i = 0; i < count; i++) {
			if (this.getVerbalConstant(index + i) === -1) break;
			n++;
		}
		if (n > 0) return this.getVerbalConstant(index + (this.services.roll ?? coreRoll)(1, n, -1));
		return -1;
	}

	/** GetSoundFolder (Actor.cpp:9291–9313) — the sound-set folder path. */
	getSoundFolder(full = false, overrideSet = "") {
		const set = overrideSet || this.PCStats?.SoundSet || "";
		const wSet = this.services.stringFromTLK?.(set) ?? set;
		if (this.services.hasFeature?.(GFFlags.SOUNDFOLDERS)) {
			const folder = this.PCStats?.SoundFolder ?? "";
			// Actor.cpp:9305 — PathDelimiterW, the platform's path separator.
			return full ? `${folder}${PathDelimiterW}${wSet}` : folder;
		}
		return wSet;
	}

	/** GetAnims (Actor.cpp:437–440) — the CharAnimations instance. */
	getAnims() {
		return this.anims;
	}

	/** ClampStat (Actor.cpp:2508–2525) — IE_SANCTUARY is a bitfield, no clamp. */
	clampStat(StatIndex, Value) {
		const v = Value >>> 0; // stat_t is ieDword (unsigned)
		if (StatIndex >= MAX_STATS) return v;
		if (StatIndex === IE.IE_SANCTUARY) return v;
		const max = this.maximumValues[StatIndex];
		if (max > 0 && (v | 0) > 0 && v > max) return max;
		return v;
	}

	/** SetStat (Actor.cpp:2527–2546) — clamp + PCF dispatch. */
	setStat(StatIndex, Value, pcf = 0) {
		if (StatIndex < 0 || StatIndex >= MAX_STATS) return false;
		const v = this.clampStat(StatIndex, Value);
		const previous = this.getSafeStat(StatIndex);
		if (this.Modified[StatIndex] !== v) this.Modified[StatIndex] = v;
		if (previous !== v && pcf) {
			const f = this.pcfRegistry.get(StatIndex);
			if (f) f(this, previous, v);
		}
		return true;
	}

	/** GetBase (Actor.cpp:2548–2555). */
	getBase(StatIndex) {
		if (StatIndex < 0 || StatIndex >= MAX_STATS) return 0xffff;
		return this.BaseStats[StatIndex];
	}

	/** SetBase (Actor.cpp:2558–2574) — preserve the modified diff, PCF if init. */
	setBase(StatIndex, Value) {
		if (StatIndex < 0 || StatIndex >= MAX_STATS) return false;
		const diff = (this.Modified[StatIndex] - this.BaseStats[StatIndex]) >>> 0;
		const v = this.clampStat(StatIndex, Value);
		this.BaseStats[StatIndex] = v;
		this.setStat(StatIndex, (v + diff) >>> 0, this.InternalFlags & IF.INITIALIZED ? 1 : 0);
		return true;
	}

	/** SetBaseNoPCF (Actor.cpp:2576–2588). */
	setBaseNoPCF(StatIndex, Value) {
		if (StatIndex >= MAX_STATS) return false;
		const diff = (this.Modified[StatIndex] - this.BaseStats[StatIndex]) >>> 0;
		const v = this.clampStat(StatIndex, Value);
		this.BaseStats[StatIndex] = v;
		this.setStat(StatIndex, (v + diff) >>> 0, 0);
		return true;
	}

	/** SetBaseBit (Actor.cpp:2590–2610). */
	setBaseBit(StatIndex, Value, setreset) {
		if (StatIndex < 0 || StatIndex >= MAX_STATS) return false;
		// Actor.cpp:2590–2610 — BaseStats is ieDword (unsigned); |= keeps the
		// 32-bit wrap, so store the unsigned result.
		if (setreset) this.BaseStats[StatIndex] = (this.BaseStats[StatIndex] | Value) >>> 0;
		else this.BaseStats[StatIndex] = (this.BaseStats[StatIndex] & ~Value) >>> 0;
		if (setreset)
			this.setStat(
				StatIndex,
				this.Modified[StatIndex] | Value,
				this.InternalFlags & IF.INITIALIZED ? 1 : 0,
			);
		else
			this.setStat(
				StatIndex,
				this.Modified[StatIndex] & ~Value,
				this.InternalFlags & IF.INITIALIZED ? 1 : 0,
			);
		return true;
	}

	// --- STATE_* macros (EffectQueue.h:96–114) — bit ops on IE_STATE_ID /
	// IE_EXTSTATE_ID. These are the primitives every state setter/cure uses. ---

	/** STATE_GET(mod) — Modified[IE_STATE_ID] & mod. */
	stateGet(mod) {
		return this.Modified[IE.IE_STATE_ID] & mod;
	}
	/** STATE_SET(mod) — Modified[IE_STATE_ID] |= mod. */
	stateSet(mod) {
		this.Modified[IE.IE_STATE_ID] = (this.Modified[IE.IE_STATE_ID] | mod) >>> 0;
	}
	/** STATE_CURE(mod) — Modified[IE_STATE_ID] &= ~mod. */
	stateCure(mod) {
		this.Modified[IE.IE_STATE_ID] = (this.Modified[IE.IE_STATE_ID] & ~mod) >>> 0;
	}
	/** EXTSTATE_GET(mod) (EffectQueue.h:100). */
	extstateGet(mod) {
		return this.Modified[IE.IE_EXTSTATE_ID] & mod;
	}
	/** EXTSTATE_SET(mod) (EffectQueue.h:98). */
	extstateSet(mod) {
		this.Modified[IE.IE_EXTSTATE_ID] = (this.Modified[IE.IE_EXTSTATE_ID] | mod) >>> 0;
	}
	/** BASE_STATE_SET(mod) (EffectQueue.h:113). */
	baseStateSet(mod) {
		this.setBaseBit(IE.IE_STATE_ID, mod, true);
	}
	/** BASE_STATE_CURE(mod) (EffectQueue.h:114). */
	baseStateCure(mod) {
		this.setBaseBit(IE.IE_STATE_ID, mod, false);
	}

	/** SetSpellState (Actor.cpp:10422–10430) — bit array; returns true if already set. */
	setSpellState(spellstate) {
		if (spellstate >= this.spellStatesSize << 5) return true;
		const pos = spellstate >> 5;
		const bit = 1 << (spellstate & 31);
		if (this.spellStates[pos] & bit) return true;
		this.spellStates[pos] |= bit;
		return false;
	}
	/** HasSpellState (Actor.cpp:10433–10440) — true if already set. */
	hasSpellState(spellstate) {
		if (spellstate >= this.spellStatesSize << 5) return false;
		const pos = spellstate >> 5;
		const bit = 1 << (spellstate & 31);
		return (this.spellStates[pos] & bit) !== 0;
	}

	/** AddPortraitIcon (Actor.cpp:2610–2619) — `PCStats->EnableState(UnderType(icon))`.
	 * Only actors with a PCStatsStruct (PCs, party members, controlled creatures) carry
	 * portrait icons; a creature without one has nothing to show them on. */
	addPortraitIcon(icon) {
		this.PCStats?.enableState(icon);
	}
	/** DisablePortraitIcon (Actor.cpp:2618–2626). */
	disablePortraitIcon(icon) {
		this.PCStats?.disableState(icon);
	}

	/** GetAbilityBonus (Actor.cpp:10456–10464) — the AD&D ability modifier. */
	getAbilityBonus(ability, value = -1) {
		if (value === -1) return Math.trunc(this.getStat(ability) / 2) - 5;
		return Math.trunc(value / 2) - 5;
	}

	/** NewStat (Actor.cpp:3414–3467) — modify Modified by type; returns the change. */
	newStat(StatIndex, ModifierValue, ModifierType) {
		const oldmod = this.Modified[StatIndex];
		const base = this.BaseStats[StatIndex];
		switch (ModifierType) {
			case MOD_TYPE.ADDITIVE:
				this.setStat(StatIndex, this.Modified[StatIndex] + ModifierValue, 1);
				break;
			case MOD_TYPE.ABSOLUTE:
				this.setStat(StatIndex, ModifierValue, 1);
				break;
			case MOD_TYPE.PERCENT:
				// Actor.cpp:3428 — BaseStats*ModifierValue is ieDword*ieDword: wraps mod 2^32 before the unsigned /100
				// stat_t = ieDword (Actor.h:447): the product wraps UNSIGNED mod 2^32
				// (Math.imul + >>>0 — exact even for products >= 2^53), then /100.
				this.setStat(StatIndex, Math.trunc((Math.imul(base, ModifierValue) >>> 0) / 100), 1);
				break;
			case MOD_TYPE.MULTIPLICATIVE:
				this.setStat(StatIndex, Math.imul(base, ModifierValue) >>> 0, 1);
				break;
			case MOD_TYPE.DIVISIVE:
				if (ModifierValue === 0) {
					Log(
						LogLevel.ERROR,
						"Actor",
						"Invalid modifier value (0) passed to NewStat: {} ({})!",
						ModifierType,
						this.getName(),
					); // Actor.cpp:3435
					break;
				}
				this.setStat(StatIndex, Math.trunc(base / ModifierValue), 1);
				break;
			case MOD_TYPE.MODULUS:
				if (ModifierValue === 0) {
					Log(
						LogLevel.ERROR,
						"Actor",
						"Invalid modifier value (0) passed to NewStat: {} ({})!",
						ModifierType,
						this.getName(),
					); // Actor.cpp:3443
					break;
				}
				this.setStat(StatIndex, base % ModifierValue, 1);
				break;
			case MOD_TYPE.LOGAND:
				this.setStat(StatIndex, base && ModifierValue ? 1 : 0, 1);
				break;
			case MOD_TYPE.LOGOR:
				this.setStat(StatIndex, base || ModifierValue ? 1 : 0, 1);
				break;
			case MOD_TYPE.BITAND:
				this.setStat(StatIndex, base & ModifierValue, 1);
				break;
			case MOD_TYPE.BITOR:
				this.setStat(StatIndex, base | ModifierValue, 1);
				break;
			case MOD_TYPE.INVERSE:
				this.setStat(StatIndex, base ? 0 : 1, 1);
				break;
			default:
				Log(
					LogLevel.ERROR,
					"Actor",
					"Invalid modifier type passed to NewStat: {} ({})!",
					ModifierType,
					this.getName(),
				); // Actor.cpp:3464
				break;
		}
		return this.Modified[StatIndex] - oldmod;
	}

	/** NewBase (Actor.cpp:3469–3522) — modify BaseStats by type; returns the change. */
	newBase(StatIndex, ModifierValue, ModifierType) {
		const oldmod = this.BaseStats[StatIndex];
		const base = this.BaseStats[StatIndex];
		switch (ModifierType) {
			case MOD_TYPE.ADDITIVE:
				this.setBase(StatIndex, this.BaseStats[StatIndex] + ModifierValue);
				break;
			case MOD_TYPE.ABSOLUTE:
				this.setBase(StatIndex, ModifierValue);
				break;
			case MOD_TYPE.PERCENT:
				// Actor.cpp:3484 — product wraps mod 2^32 before the unsigned /100
				this.setBase(StatIndex, Math.trunc((Math.imul(base, ModifierValue) >>> 0) / 100));
				break;
			case MOD_TYPE.MULTIPLICATIVE:
				this.setBase(StatIndex, Math.imul(base, ModifierValue) >>> 0);
				break;
			case MOD_TYPE.DIVISIVE:
				if (ModifierValue === 0) {
					Log(
						LogLevel.ERROR,
						"Actor",
						"Invalid modifier value (0) passed to NewBase: {} ({})!",
						ModifierType,
						this.getName(),
					); // Actor.cpp:3491
					break;
				}
				this.setBase(StatIndex, Math.trunc(base / ModifierValue));
				break;
			case MOD_TYPE.MODULUS:
				if (ModifierValue === 0) {
					Log(
						LogLevel.ERROR,
						"Actor",
						"Invalid modifier value (0) passed to NewBase: {} ({})!",
						ModifierType,
						this.getName(),
					); // Actor.cpp:3499
					break;
				}
				this.setBase(StatIndex, base % ModifierValue);
				break;
			case MOD_TYPE.LOGAND:
				this.setBase(StatIndex, base && ModifierValue ? 1 : 0);
				break;
			case MOD_TYPE.LOGOR:
				this.setBase(StatIndex, base || ModifierValue ? 1 : 0);
				break;
			case MOD_TYPE.BITAND:
				this.setBase(StatIndex, base & ModifierValue);
				break;
			case MOD_TYPE.BITOR:
				this.setBase(StatIndex, base | ModifierValue);
				break;
			case MOD_TYPE.INVERSE:
				this.setBase(StatIndex, base ? 0 : 1);
				break;
			default:
				Log(
					LogLevel.ERROR,
					"Actor",
					"Invalid modifier type passed to NewBase: {} ({})!",
					ModifierType,
					this.getName(),
				); // Actor.cpp:3519
				break;
		}
		return this.BaseStats[StatIndex] - oldmod;
	}

	/**
	 * RollSaves (Actor.cpp:3243–3252) — when IF_USEDSAVE is set, re-roll one
	 * d(SAVING_THROW_DICE_SIDES) per save type and clear the flag. The dice sides
	 * are a function-local static upstream (`Actor.cpp:3245`, cached once per
	 * process from miscrules.2da); the port mirrors that with a module static.
	 * Marked port addition: a missing/zero row falls back to 20 (BG2's row)
	 * instead of upstream's `RAND(1,0)` assert-abort, so synthetic headless
	 * actors without the table stay constructible.
	 * — verified, unit-tested (actor-saves.test.js).
	 */
	rollSaves() {
		const { rand = RAND } = this.svc();
		savingThrowDiceSides ??= this.services.gameData?.getMiscRule?.("SAVING_THROW_DICE_SIDES") || 20; // Actor.cpp:3245
		if (this.InternalFlags & IF.USEDSAVE) {
			for (let i = 0; i < this.lastSave.savingThrow.length; i++) {
				this.lastSave.savingThrow[i] = rand(1, savingThrowDiceSides);
			}
			this.InternalFlags &= ~IF.USEDSAVE;
		}
	}

	/**
	 * LuckyRoll (Actor.cpp:10940–10994) — luck raises each die's minimum but
	 * never creates criticals: with LR_CRITICAL an all-1s roll returns 1 and an
	 * all-max roll returns size*dice; overbearing luck is capped one below the
	 * critical total. Callers with LR_CRITICAL check for 1 or size*dice.
	 */
	luckyRoll(dice, size, add, flags = LR.CRITICAL, opponent = null) {
		let luck = this.getSafeStat(IE.IE_LUCK) | 0;
		// damageluck is additive with regular luck (maximized damage, righteous magic)
		if (flags & LR.DAMAGELUCK) luck = (luck + (this.getSafeStat(IE.IE_DAMAGELUCK) | 0)) | 0; // int wrap, Actor.cpp:10948
		// it is always the opponent's luck that decreases the roll
		if (opponent) luck = (luck - opponent.getSafeStat(IE.IE_LUCK)) | 0;
		if (flags & LR.NEGATIVE) luck = -luck;
		if (dice < 1 || size < 1) return Math.max(add + luck, 1);

		let result = 0;
		let misses = 0;
		let hits = 0;
		for (let i = 0; i < dice; i++) {
			let roll = RAND(1, size);
			if (roll === 1) misses++;
			else if (roll === size) hits++;
			roll += luck;
			if (roll > size) roll = size;
			else if (roll < 1) roll = 1;
			result += roll;
		}

		const critical = flags & LR.CRITICAL;
		if (critical && dice === misses) return 1;
		if (critical && dice === hits) return size * dice;
		// hack for critical mode: overbearing luck must not cause a critical hit
		if (critical && result + add >= size * dice) return size * dice - 1;
		return result + add;
	}

	/** FaceTarget (Actor.cpp:6684–6688). */
	faceTarget(target) {
		if (!target) return;
		this.setOrientationFromPoints(this.Pos, target.Pos, false);
	}

	/**
	 * Actor-level service defaults on top of Scriptable's — the damage pipeline
	 * (HandleDamageTypeMods / ModifyDamage / Damage) reads these. `damageInfo()`
	 * returns GameData's DamageInfoMap (:953, filled by ReadDamageTypeTable at Interface.cpp:938); `third`/`pstflags`/
	 * `iwd2fx` mirror the Globals latches; the difficulty-mod trio is the
	 * CFGCache/game state the upstream Damage consults.
	 */
	svc() {
		const base = super.svc();
		// `self` so the svc() getters below can read the actor: inside an object
		// literal `this` is the literal, not the Actor.
		const self = this;
		// Live game state and config are getters, read only where they are used; the injected services
		// at the end of the literal replace them (a spread defines plain values).
		return memoSvc(this, "_svcActor", base, () => ({
			...base,
			// Globals latches (Interface.h:702–707). They were hard-coded false while
			// `this.third`/`this.pst_flags` already hold the truth, so every 3ed/IWD2/PST
			// branch inside EffectQueue's save/resist pipeline ran the 2ed law (rule 15,
			// w9-SCRIPTABLE-6). `iwd2fx` is the IWD2 special-feature latch upstream keys off
			// HasFeature(GFFlags::ENHANCED_EFFECTS), EffectQueue.cpp:68.
			third: this.third,
			iwd2fx: (this.services.hasFeature ?? coreHasFeature)(GFFlags.ENHANCED_EFFECTS),
			pstflags: this.pst_flags,
			// CFGCache.stateInvisible (Actor.cpp:111,1669–1673)
			get stateInvisible() {
				return self.pst_flags ? IE.STATE_PST_INVIS : IE.STATE_INVISIBLE;
			},
			damageInfo: () => null, // Map<damageBits, DamageInfoStruct>
			resolveEffect: () => -1,
			// CFGCache.gameDifficulty — upstream reads it directly at every difficulty
			// branch (Actor.cpp:4329 CanGetChunked, :5841 check-on-death disintegration,
			// :6465 LearnSpell, :8218 AddExperience). The three port sites already read
			// `svc().gameDifficulty`, but the key was missing from this literal, so each
			// fell back to the `?? 3` default and the configured level never mattered
			// (w10-SCR-1). A getter, not a snapshot: UpdateActorConfig (Actor.cpp:1626)
			// rewrites CFGCache after the cached svc layer was built.
			get gameDifficulty() {
				return CFGCache.gameDifficulty;
			},
			// The five CFGCache audio/feedback options (Actor.cpp:1575–1588) upstream reads
			// directly at CommandActor (:3830), PlaySelectionSound (:3761), PlayWarCry (:3808),
			// UpdateActorState's footsteps (:8006), PlayArmorSound (:11880) and the crit shake
			// (:9988). The sites read `svc().*` but the keys were never in this literal, so war
			// cries never played, both sound frequencies fell to 0 and footsteps/shake were dead
			// (wave-16 W16-S3-01). Live getters, like gameDifficulty: UpdateActorConfig rewrites
			// CFGCache after the cached svc layer was built.
			get commandSndFreq() {
				return CFGCache.commandSndFreq;
			},
			get selectionSndFreq() {
				return CFGCache.selectionSndFreq;
			},
			get warCries() {
				return CFGCache.warCries;
			},
			get footstepSnds() {
				return CFGCache.footstepSnds;
			},
			get critHitShake() {
				return CFGCache.critHitShake;
			},
			// CFGCache (UpdateActorConfig)
			get difficultyDamageMod() {
				return CFGCache.difficultyDamageMod;
			},
			get difficultySaveMod() {
				return CFGCache.difficultySaveMod;
			},
			get difficultyLuckMod() {
				return CFGCache.difficultyLuckMod;
			},
			get noExtraDifficultyDmg() {
				return !!CFGCache.noExtraDifficultyDmg;
			},
			IMM_GUARDIAN: 0x80000000, // EffectQueue.h:77 (PST Guardian Mantle)
			// --- RefreshEffects seams (Actor.cpp:2743–2898) ---
			// presentation (host view, rule 5): locked palette + overlay VVCs
			onOverlayChange: null, // ({ actor, overlay, active }) host seam
			// game + class state the refresh consults (deep slices injected)
			gameActorByGlobalID: () => null, // game->GetActorByGlobalID
			getGlobal: () => 0, // game->GetGlobal (PST APPEARANCE)
			// delayed-HP hack + ValidTarget schedule
			get gameTime() {
				return self.services.game?.gameTime ?? 0;
			},
			// the clock a new game starts with (Actor.cpp:2835)
			get startingTicks() {
				return self.services.startingTicks ?? 0; // core->Time.startingTime * defaultTicksPerSec
			},
			// Game::Ticks (Scriptable.h:278): Game derives from Scriptable. The immobile step reset (Actor.cpp:2896).
			get ticks() {
				return self.services.game?.Ticks ?? 0;
			},
			// Actor.cpp:2743–2898's refresh asks the *actor* for its class levels; the seams
			// exist so a harness can substitute the law. They were `() => 0`, so
			// `if (s.getPaladinLevel(this))` was permanently false and a paladin's
			// lay-on-hands pool / a barbarian's movement bonus never applied (W10-SCR-3).
			getPaladinLevel: (actor) => actor.getPaladinLevel(),
			getBarbarianLevel: (actor) => actor.getBarbarianLevel(),
			// Actor.cpp:2811–2813 asks the actor's own HasPlayerClass (:11816–11823). The former
			// `() => false` was the one gate default that was not the law, so every `{}`-services
			// actor silently skipped RefreshPCStats/RefreshHP (wave-14 S1-04).
			hasPlayerClass: (actor) => actor.hasPlayerClass(),
			// The 3ed save path asks for these three (Actor.cpp:3310–3351) and the seam
			// carried none of them, so every IWD2 poison/fortitude bonus read `undefined`
			// (W10-SCR-4). Same rule as the rest: the default IS the actor's own law.
			hasFeat: (actor, feat) => actor.hasFeat(feat),
			// GetDefense (Actor.cpp:7286–7303) and GetToHit (Actor.cpp:7115–7126) ask the
			// actor for these four and the seam carried *no* default, so
			// `s.isDualWielding?.(this)` was always falsy: the single-weapon ACBase /
			// sword-and-shield ACMissile bonuses, the dual-wield to-hit branch and IWD2's
			// off-hand +2 APR never ran. Same rule as the rest — the default IS the law.
			isDualWielding: (actor) => actor.isDualWielding(),
			getWeapon: (actor, leftOrRight) => actor.getWeapon(leftOrRight),
			// `inventory.GetUsedWeapon(true, slot) == nullptr` (:7291) — the shield hand.
			usedWeaponPresent: (actor) => Boolean(actor.inventory?.getUsedWeapon?.(true)?.item),
			getStars: (actor, proficiency) => actor.getStars(proficiency),
			// GameData::GetWeaponStyleBonus (GameData.cpp:858–875) — the four seams above fall
			// back to the actor's own law, and this one had no fallback at all, so a harness
			// that builds an actor without the key read **0** from the single-weapon and
			// sword-and-shield blocks with nothing in the console (ACSEAM-1). The default is
			// the law again: GameData's own table read, through whatever gameData the actor was
			// built with (0 when there is none, exactly as an absent `stylbonu.2da` is).
			getWeaponStyleBonus: (style, stars, bonusType) =>
				self.services.gameData?.getWeaponStyleBonus?.(style, stars, bonusType) ?? 0,
			getSubRace: (actor) => actor.getSubRace(),
			getMonkLevel: (actor) => actor.getMonkLevel(),
			// Actor.cpp:2811–2828 calls the actor's own law; the seams exist so a harness
			// can substitute it, and their defaults must BE that law (w9-SCRIPTABLE-3:
			// they were null, so a sex-change effect kept the old avatar and a
			// Mislead/Project Image re-link never happened).
			refreshPCStats: (actor) => actor.refreshPCStats?.(),
			updateAnimationID: (actor, derived) => actor.updateAnimationID?.(derived),
			addBonusSpells: (actor) => actor.applyBonusSpells(),
			immobile: (actor, game) => actor.immobile(game),
			checkPuppet: (actor, puppet, type) => actor.checkPuppet?.(puppet, type),
			// --- ValidTarget seams (Actor.cpp:6285) — game/animation law ---
			schedule: (actor, time, checkHide, timeStruct) => actor.schedule(time, checkHide, timeStruct),
			// Actor::IsInvisibleTo(checker, flags) — the actor's own law
			// (Actor.cpp:11556–11586). The seam exists so a harness can substitute the law;
			// its default must be the real method (w9-SCRIPTABLE-1: it was `() => false`,
			// which made invisibility/sanctuary/stealth mechanically inert everywhere).
			// A non-actor Scriptable (a door, an item) has no visibility state, so the
			// missing method reads as "not invisible" — upstream's own answer for those.
			isInvisibleTo: (actor, checker, flags = 5) =>
				typeof actor?.isInvisibleTo === "function" ? !!actor.isInvisibleTo(checker, flags) : false,
			isInMovingStance: (actor) => actor.isInMovingStance(), // Movable.h
			// anims->GetCircleSize() (CharAnimations.cpp:247–251); 0 = bats/birds.
			// r1650 W10-SCR-2: a hard-coded 1 made ValidTarget's TALK guard
			// ("can't talk to bats and birds", Actor.cpp:6285) dead code forever.
			get circleSize() {
				return self.getAnims?.()?.getCircleSize?.() ?? 1;
			},
			get combatCounter() {
				return self.services.game?.combatCounter ?? 0;
			},
			...this.services,
		}));
	}

	// The class-level accessors (Actor.h:1010–1021): GetClassLevel by the ISCLASS index
	// (CharGen.js ISCLASS). EffectQueue's evasion and IWD2 save checks call them on the actor;
	// before 2026-11-20 only getMageLevel existed, so evasion never saw a thief level. A
	// An actor-level XP-level test injection is honoured only if a test supplies it; boot sets none.
	getFighterLevel() {
		return this.services.getFighterLevel?.(this) ?? this.getClassLevel(0);
	}
	getMageLevel() {
		return this.services.getMageLevel?.(this) ?? this.getClassLevel(1);
	}
	getThiefLevel() {
		return this.services.getThiefLevel?.(this) ?? this.getClassLevel(2);
	}
	getBarbarianLevel() {
		return this.services.getBarbarianLevel?.(this) ?? this.getClassLevel(3);
	}
	getBardLevel() {
		return this.services.getBardLevel?.(this) ?? this.getClassLevel(4);
	}
	getClericLevel() {
		return this.services.getClericLevel?.(this) ?? this.getClassLevel(5);
	}
	getDruidLevel() {
		return this.services.getDruidLevel?.(this) ?? this.getClassLevel(6);
	}
	getMonkLevel() {
		return this.services.getMonkLevel?.(this) ?? this.getClassLevel(7);
	}
	getPaladinLevel() {
		return this.services.getPaladinLevel?.(this) ?? this.getClassLevel(8);
	}
	getRangerLevel() {
		return this.services.getRangerLevel?.(this) ?? this.getClassLevel(9);
	}

	/** IsRunning (Actor.h:790) — verified, unit-tested (actor-verify.test.js). */
	isRunning() {
		return Boolean(this.InternalFlags & IF.RUNFLAGS);
	}

	/** IsWarrior (Actor.h:1024) — verified, unit-tested (actor-verify.test.js). */
	isWarrior() {
		return Boolean(
			this.getFighterLevel() ||
				this.getBarbarianLevel() ||
				this.getRangerLevel() ||
				this.getPaladinLevel(),
		);
	}

	getSorcererLevel() {
		return this.services.getSorcererLevel?.(this) ?? this.getClassLevel(10);
	}
	/** GetShamanLevel (Actor.h:1021) — ISSHAMAN = 11. — verified, unit-tested (r1856-actor-unmentioned.test.js). */
	getShamanLevel() {
		return this.services.getShamanLevel?.(this) ?? this.getClassLevel(11);
	}

	/** GetSpecialistSaveBonus (Actor.cpp:614–624) — specialist mage school bonus. */
	getSpecialistSaveBonus(school) {
		let bonus = 0;
		const specialist = this.Modified[IE.IE_KIT];
		if (this.getMageLevel() && specialist !== 0x4000 /* KIT_BASECLASS */) {
			if (specialist & (1 << (school + 5))) bonus = 2;
		}
		return bonus;
	}

	/**
	 * GetSavingThrow (Actor.cpp:3289–3410) — true if the save was made.
	 * 2ed (BG2): the stat is the DC the roll+bonus must reach; 3ed: roll+save+mod
	 * vs 10+spellLevel+saveBonus. The iwd2/3ed limbs are upstream's own law
	 * (trap reflex via trapsave.2da, aura of courage via an area scan, the animal
	 * taming DC from the caster's IE_ANIMALS); the remaining feats/race bonuses ride
	 * the existing svc seams.
	 */
	getSavingThrow(type, modifier, fx) {
		this.InternalFlags |= IF.USEDSAVE;
		let ret = this.lastSave.savingThrow[type];
		if (this.Modified[IE.IE_STATE_ID] & IE.STATE_DEAD) return false;
		const s = this.svc();
		const sfx = this.fxqueue
			? this.fxqueue.hasEffect(
					s.saveVsSchoolBonusRef ?? { name: "SaveVsSchoolModifier", opcode: -1 },
				)
			: null;

		if (!this.third) {
			// 2ed path (BG2)
			ret = (ret + modifier + this.getStat(IE.IE_LUCK)) | 0; // int wrap, Actor.cpp:3298
			if (fx && sfx) ret = adjustSaveVsSchool(ret, fx.PrimaryType, sfx);
			// Actor.cpp:3306–3310 — CheckVariable(nullptr, "Morte_Taunt", "GLOBAL"): the
			// sender is **null** (GLOBAL scope never dereferences it); the seam was passed
			// as ("Morte_Taunt","GLOBAL") and was also never wired (r1702 S2).
			if (this.pst_flags && fx && resRefEquals(fx.SourceRef, "spin101") && fx.Opcode !== 45) {
				ret = (ret - (s.checkVariable?.(null, "Morte_Taunt", "GLOBAL") ?? 0)) | 0;
			}
			const success = ret >= (this.getStat(SAVING_THROWS[type]) | 0);
			// Actor.cpp:3311–3318 — rate-limited FT_COMBAT feedback on successful
			// saves: "Save Vs <type>: <ret>" only for a new (type, roll) pair
			if (
				s.hasFeedback?.(FT.COMBAT) &&
				success &&
				(this.lastSave.prevType !== type || this.lastSave.prevRoll !== ret)
			) {
				const msg = `${s.getHCString?.(HCStrings.SaveSpell + type) ?? ""} ${ret}`;
				s.displaymsg?.displayStringName?.(msg, GUIColors.WHITE, this);
			}
			this.lastSave.prevType = type;
			this.lastSave.prevRoll = ret;
			return success;
		}

		// 3ed path (iwd2)
		const roll = ret;
		const save = this.getStat(SAVING_THROWS[type]) | 0; // Actor.cpp:3326 — int save
		ret = roll + save + modifier;
		// Port deviation (UE-CB-4): upstream asserts that there is an effect (Actor.cpp:3329). A save without one is
		// against 10 here.
		const spellLevel = fx ? fx.SpellLevel | 0 : 0;
		const saveBonus = fx ? fx.SavingThrowBonus | 0 : 0;
		let saveDC = 10 + spellLevel + saveBonus;
		const stat = SAVING_THROWS[type];
		// vs poison (fortitude) hardcoded bonuses
		if (stat === IE.IE_SAVEFORTITUDE && fx && fx.Opcode === 25) {
			if (this.BaseStats[IE.IE_RACE] === 4) ret += 2; // DWARF
			// Actor.cpp:3339–3340 — HasFeat(Feat::…) indexes the IE_FEATS stats; the port
			// passed feat *names*, so it always tested bit 0 instead (w11-SCRIPTABLE-3).
			if (s.hasFeat?.(this, Feat.SnakeBlood)) ret += 2;
			if (s.hasFeat?.(this, Feat.ResistPoison)) ret += 4;
		}
		// trap reflex saves — loop over all classes and add TRAPSAVE.2DA's values
		// (Actor.cpp:3345–3351). The port had an optional `getTrapReflexBonus` service
		// that boot never provided, so an IWD2 reflex save against a trap always used
		// bonus 0 (w9-SCRIPTABLE-4).
		const area = this.getCurrentArea();
		const caster = fx ? area?.getScriptableByGlobalID?.(fx.CasterID) : null;
		if (stat === IE.IE_SAVEREFLEX && caster && caster.Type !== ScriptableType.ST_ACTOR) {
			const gameData = this.services.gameData;
			for (let cls = 0; cls < ISCLASSES; cls++) {
				const level = this.getClassLevel(cls);
				if (!level) continue;
				ret += gameData?.getTrapSaveBonus?.(level, (this.services.classesiwd2 ?? [])[cls]) ?? 0;
			}
		}
		// will save: aura of courage, race, subrace
		if (stat === IE.IE_SAVEWILL) {
			if (this.Modified[IE.IE_EA] < IE.EA_GOODCUTOFF && !resRefEquals(fx?.SourceRef, "SPWI420")) {
				// an ally paladin of at least level 2 within 10 ft, unsilenced, gives +4
				// (Actor.cpp:3354–3367) — the same area scan ConcentrationCheck uses.
				const neighbours =
					area?.getAllActorsInRadius?.(
						this.Pos,
						GA.NO_LOS | GA.NO_DEAD | GA.NO_UNSCHEDULED | GA.NO_ENEMY | GA.NO_NEUTRAL | GA.NO_SELF,
						10,
					) ?? [];
				for (const ally of neighbours) {
					if (ally.getPaladinLevel?.() >= 2 && !ally.checkSilenced?.()) {
						ret += 4;
						break;
					}
				}
			}
			if (fx && fx.Opcode === 24 && this.BaseStats[IE.IE_RACE] === 5) ret += 2; // HALFLING vs fear
			if (s.getSubRace && s.getSubRace(this) === 0x20001) ret += 2; // DROW
			const cleric = caster && caster.Type === ScriptableType.ST_ACTOR ? caster : null;
			// Actor.cpp:3370–3372 — unqualified BaseStats is the SAVING actor's kit
			if (cleric?.getClericLevel() && this.BaseStats[IE.IE_KIT] & 0x200000) saveDC += 1;
		}
		// general bonuses
		if (this.Modified[IE.IE_EA] !== IE.EA_PC) ret += s.difficultySaveMod ?? 0;
		const race = this.BaseStats[IE.IE_RACE];
		if ((race === 2 || race === 3) && fx && fx.PrimaryType === 4) ret += 2; // (half)elf vs enchantment
		if (race === 6 && fx && fx.PrimaryType === 5) ret += 2; // gnome vs illusion
		if (race === 4 && fx && fx.Resistance <= 1) ret += 2; // dwarf vs spells
		if (s.getMonkLevel && s.getMonkLevel(this) >= 3 && fx && fx.PrimaryType === 4) ret += 2;
		if (this.getMageLevel() && fx && (1 << (fx.PrimaryType + 5)) & this.BaseStats[IE.IE_KIT])
			ret += 2;
		// animal taming last — "must roll a Will Save of 5 + player's total skill or
		// higher to save" (Actor.cpp:3396–3402): the DC adds the CASTER's IE_ANIMALS.
		if (fx && !resRefEquals(fx.SourceRef, "SPIN108") && fx.Opcode === 5) {
			saveDC = 5;
			const tamer = s.gameActorByGlobalID?.(fx.CasterID) ?? null;
			if (tamer) saveDC += tamer.getSkill?.(IE.IE_ANIMALS) ?? 0;
		}
		ret = adjustSaveVsSchool(ret | 0, fx ? fx.PrimaryType : 0, sfx);
		// Actor.cpp:3406–3412 — 3ed always shows the roll: ROLL22 on success, ROLL23 on fail
		if (ret >= (saveDC | 0)) {
			s.displaymsg?.displayRollStringName?.(
				ieStrRef.ROLL22,
				GUIColors.LIGHTGREY,
				this,
				roll,
				save,
				modifier,
				spellLevel,
				saveBonus,
			);
			return true;
		}
		s.displaymsg?.displayRollStringName?.(
			ieStrRef.ROLL23,
			GUIColors.LIGHTGREY,
			this,
			roll,
			save,
			modifier,
			spellLevel,
			saveBonus,
		);
		return false;
	}

	/**
	 * SetMap (Actor.cpp:5119–5173) — area attachment + the first-area equipping
	 * init. CRE import delays equipping effects until the actor has an area
	 * (CREImporter.cpp:1110 "the equipping effects are delayed until the actor
	 * gets an area"); this is where armor/shield/etc. slots and the equipped
	 * weapon apply their equipping feature blocks.
	 */
	setMap(map) {
		const effinit = !this.getCurrentArea();
		if (this.area && this.blocksSearchMap()) this.area.clearSearchMapFor?.(this);
		super.setMap(map);
		if (!map) {
			this.InternalFlags &= ~IF.CLEANUP;
			return;
		}
		this.InternalFlags &= ~IF.PST_WMAPPING;
		if (effinit) {
			if (this.InternalFlags & IF.GOTAREA) return;
			this.InternalFlags |= IF.GOTAREA;
			// :5106–5110 — apply feats, then the persistent feat spells. Both are generic
			// (ApplyFeats runs LUCommon.ApplyFeats through the GUI script engine, :6213–6223;
			// ApplyExtraSettings applies mdfeats spell rows, :6225–6235) — there is no `third`
			// gate upstream, so skipping them left every first-area actor without its feats
			// (wave-13 S3-02).
			this.applyFeats();
			this.applyExtraSettings();
			const slotCount = this.inventory.getSlotCount();
			for (let slot = 0; slot < slotCount; slot++) {
				const slottype = this.services.querySlotEffects?.(slot) ?? 0;
				switch (slottype) {
					case 0: // SLOT_EFFECT_NONE
					case 2: // FIST
					case 4: // MELEE
					case 5: // MISSILE
						break;
					default:
						this.#equipWorn(slot);
						break;
				}
			}
			this.#equipWorn(this.inventory.getEquippedSlot());
			this.setEquippedQuickSlot(this.inventory.getEquipped(), this.inventory.getEquippedHeader());
		}
		if (this.blocksSearchMap()) map.blockSearchMapFor?.(this);
	}

	/** EquipItem of the first-area pass; gear given before it counts once (EffectQueue.withoutRepeats). */
	#equipWorn(slot) {
		const ref = this.inventory.getSlotItem(slot)?.ItemResRef;
		if (!ref) return;
		this.fxqueue.withoutRepeats(slot, ref, () => this.inventory.equipItem(slot));
	}

	/** ResetStats (Actor.cpp:2672–2703) — clears effect scratch (color mods, bonus
	 * spells, bard song, VVC immunity, portrait states, spell states, AC/ToHit),
	 * snapshots PrevStats and copies BaseStats back into Modified.
	 * — verified, unit-tested (actor-pcf.test.js). */
	resetStats(init = false) {
		this.anims?.checkColorMod?.(); // Actor.cpp:2674–2676
		this.spellbook?.clearBonus();
		this.BardSong = "";
		this.projectileImmunity.length = 0;
		if (this.PCStats) {
			this.PCStats.States = Array.from({ length: MAX_PORTRAIT_ICONS }, () => new PCState());
		}
		this.spellStates = new Array(this.spellStatesSize).fill(0);
		this.AC?.ResetAll();
		this.ToHit?.ResetAll();
		// `Modified` gets a new array below, so the old one is the snapshot and needs no copy
		const prev = init ? this.BaseStats.slice() : this.Modified;
		if (init) this.InternalFlags |= IF.INITIALIZED;
		this.PrevStats = prev;
		this.Modified = statArray(MAX_STATS, this.BaseStats);
		return prev;
	}

	/**
	 * AddBonusSpells (Actor.cpp:2724–2741) — priest WIS bonus spells, or on IWD2 each
	 * class's casting stat (classskills CASTING column) into its book. r1708: the IWD2 limb
	 * called an `addBonusSpellsIWD2` seam defined nowhere; every piece it needs is ported.
	 */
	applyBonusSpells() {
		const book = this.spellbook ?? this.services.spellbook;
		if (!book) return;
		if (book.isIWDSpellBook()) {
			// check each class separately for the casting stat and booktype (:2728–2736)
			const castingStat = this.services.castingStat ?? [];
			const classesiwd2 = this.services.classesiwd2 ?? [];
			for (let i = 0; i < ISCLASSES; ++i) {
				const level = this.getClassLevel(i);
				const booktype = booksiwd2[i]; // ieIWD2SpellType
				if (!level || booktype === -1) continue;
				const stat = castingStat[classesiwd2[i]];
				if (stat === undefined) {
					Log(LogLevel.ERROR, "Actor", "AddBonusSpells: no CASTING stat for IWD2 class slot {}", i);
					continue;
				}
				book.bonusSpells(booktype, this.Modified[stat]);
			}
			return;
		}
		const cleric = this.getClericLevel();
		const druid = this.getDruidLevel();
		if (cleric || druid) book.bonusSpells(IE_SPELL_TYPE_PRIEST, this.Modified[IE.IE_WIS]);
	}

	/**
	 * LearnSpell (Actor.cpp:6445–6517) — the chance-to-learn roll (specialist
	 * mage adjustment), innate auto-memo, the book-mask lookup, and the XP reward.
	 * The IWD2 kit/book-mask lookups and the presentation ride seams.
	 */
	learnSpell(spellname, flags, bookmask = -1, level = -1) {
		const book = this.spellbook ?? this.services.spellbook;
		const s = this.svc();
		const gameData = s.gameData ?? this.services.gameData;
		const game = s.game ?? this.getCurrentArea()?.game ?? this.services.game;
		// don't fail if the spell is also memorized (for innates)
		if (!(flags & LS_MEMO) && book.haveSpell(spellname, 0)) return LSR_KNOWN;
		const spell = gameData?.getSpell(spellname);
		if (!spell) return LSR_INVALID;
		// innates are always memorized when gained
		let fl = flags;
		if (spell.SpellType === IE_SPL.INNATE) fl |= LS_MEMO;
		const kit = this.getStat(IE.IE_KIT);
		// Actor.cpp:6465 — use the configured difficulty tier.
		if (fl & LS_STATS && s.gameDifficulty > Difficulty.Normal) {
			let roll = this.luckyRoll(1, 100, 0);
			// specialist mages: +15 for their school, -15 otherwise (not bg1)
			// Schools only. GetKitIndex answered 0 for the 0x40xx kits (:666), so a Berserker who
			// became a mage has never been a specialist here.
			const isSchool = (kit & BG2_KITMASK) >>> 0 !== KIT_BASECLASS && this.getKitIndex(kit) > 0;
			if (!s.third && isSchool && spell.PrimaryType) {
				if (kit === 1 << (spell.PrimaryType + 5)) roll += 15;
				else roll -= 15;
			}
			if (roll > (gameData.getIntelligenceBonus(0, this.getStat(IE.IE_INT)) ?? 0)) {
				// Port addition at Actor.cpp:6478–6480 — release the lookup on failure.
				gameData.freeSpell(spell, spellname, false);
				Log(LogLevel.DEBUG, "Actor", "LearnSpell: roll {} failed for {}", roll, spellname);
				return LSR_FAILED;
			}
		}
		// Actor.cpp:6483–6486 — only look it up if none was passed. r1708: this read a
		// `getBookMask` svc seam nothing supplies; the law is the actor's own GetBookMask.
		const mask = bookmask === -1 ? this.getBookMask() : bookmask;
		const explev = book.learnSpell(spell, fl & LS_MEMO, mask, kit, level);
		// Actor.cpp:6488–6501 — the "gained" feedback. r1708: this called a
		// `displayLearnSpell` seam defined nowhere, so the message never showed.
		let message = null;
		if (fl & LS_LEARN) {
			this.services
				.getTokenDictionary?.()
				?.set("SPECIALABILITYNAME", s.getString?.(spell.SpellName) ?? "");
			if (spell.SpellType === IE_SPL.INNATE) message = HCStrings.GotAbility;
			else if (spell.SpellType === IE_SPL.SONG) message = HCStrings.GotSong;
			else message = HCStrings.GotSpell;
		}
		gameData?.freeSpell(spell, spellname, false);
		if (!explev) return LSR_INVALID;
		if (message !== null) {
			// Actor.cpp:6506–6508
			if (s.displaymsg) s.displaymsg.displayConstantStringName(message, GUIColors.XPCHANGE, this);
			else
				Log(LogLevel.WARNING, "Actor", "LearnSpell: no displaymsg for the gained-spell feedback");
		}
		if (fl & LS_ADDXP && !(fl & LS_NOXP)) {
			const xp = gameData?.getXPBonus(2 /* XP_LEARNSPELL */, explev) ?? 0;
			game?.shareXP(xp, 1 /* SX_DIVIDE */);
		}
		return LSR_OK;
	}

	/** Panic (Actor.cpp:4078–4128) — the forced flee/wander/berserk action. */
	panic(attacker, mode, extraFeedback = false) {
		// RunAwayFrom, RunAwayFromNoInterrupt, RandomWalk, Berserk action ids
		const PanicAction = (actionID) =>
			actionID === 184 || actionID === 85 || actionID === 124 || actionID === 29;
		if (this.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD || this.InternalFlags & IF.REALLYDIED) return;
		if (
			this.getStat(IE.IE_STATE_ID) & IE.STATE_PANIC &&
			(!this.CurrentAction || PanicAction(this.CurrentAction.actionID))
		) {
			Log(LogLevel.DEBUG, "Actor", "Already panicked!");
			return;
		}
		const s = this.svc();
		if (this.InParty) s.game?.selectActor(this, false, 0 /* SELECT_NORMAL */);
		// Port deviation (rule 25; RAGETEXT-1): this kind of panic has no state of its own, so upstream says it again at every
		// check while it lasts.
		const raging = mode === PanicMode.Berserk && this.BaseStats[IE.IE_CHECKFORBERSERK] !== 0;
		if (extraFeedback && !raging) {
			s.displaymsg?.displayConstantStringName(
				HCStrings.MoraleBerserk + mode - 1,
				GUIColors.WHITE,
				this,
			);
		}
		this.verbalConstant(Verbal.Panic, s.gameData?.getVBData?.("SPECIAL_COUNT") ?? 0);
		let panicMode = mode;
		if (
			panicMode === PanicMode.RunAway &&
			(!attacker || attacker.Type !== ScriptableType.ST_ACTOR)
		) {
			panicMode = PanicMode.RandomWalk;
		}
		// iwd2 also set a marker field to 1
		let action;
		switch (panicMode) {
			case PanicMode.RunAway:
				// iwd troll scripts are incompatible with full panic
				action = s.hasFeature(GFFlags.IWD_MAP_DIMENSIONS)
					? s.generateActionDirect?.("RunAwayFrom([-1],300)", attacker)
					: s.generateActionDirect?.("RunAwayFromNoInterrupt([-1],300)", attacker);
				this.setBaseBit(IE.IE_STATE_ID, IE.STATE_PANIC, true);
				break;
			case PanicMode.RandomWalk:
				action = s.generateAction?.("RandomWalk()");
				this.setBaseBit(IE.IE_STATE_ID, IE.STATE_PANIC, true);
				break;
			case PanicMode.Berserk:
				action = s.generateAction?.("Berserk()");
				this.BaseStats[IE.IE_CHECKFORBERSERK] = 3;
				break;
			default:
				return;
		}
		if (action) {
			this.releaseCurrentAction(); // iwd2 even cleared the queue
			this.addActionInFront(action);
		} else {
			Log(LogLevel.ERROR, "Actor", "Cannot generate panic action");
		}
	}

	/** SendDiedTrigger (Actor.cpp:5577) — notify neighbours + ally morale hit; rides a seam. */
	sendDiedTrigger() {
		if (this.services.sendDiedTrigger) return this.services.sendDiedTrigger(this);
		const area = this.getCurrentArea();
		if (!area) return;
		const neighbours = area.getAllActorsInRadius(
			this.Pos,
			GA.NO_LOS | GA.NO_DEAD | GA.NO_UNSCHEDULED,
			this.getVisualRange(),
		);
		const ea = this.Modified[IE.IE_EA];
		// [EA.FACTION.TEAM.GENERAL.RACE.CLASS.SPECIFIC.GENDER.ALIGN] must match (Actor.cpp:5559–5575)
		const third = this.third;
		const ofType = (a, b) => {
			const same = [
				IE.IE_EA,
				IE.IE_RACE,
				IE.IE_GENERAL,
				IE.IE_SPECIFIC,
				IE.IE_CLASS,
				IE.IE_TEAM,
				IE.IE_FACTION,
				IE.IE_SEX,
				IE.IE_ALIGNMENT,
			].every((stat) => a.getStat(stat) === b.getStat(stat));
			return same && (!third || a.getStat(IE.IE_SUBRACE) === b.getStat(IE.IE_SUBRACE));
		};
		for (const neighbour of neighbours) {
			// NOTE: upstream also sends the trigger to ourselves (Actor.cpp:5584)
			neighbour.addTrigger(new TriggerEntry(TRIGGER.died, this.getGlobalID()));
			// allies take a hit on morale and nobody cares about neutrals
			if (!neighbour.shouldModifyMorale()) continue;
			const pea = neighbour.getStat(IE.IE_EA);
			if (ea === IE.EA_PC && pea === IE.EA_PC) {
				neighbour.setBase(IE.IE_MORALE, neighbour.getBase(IE.IE_MORALE) - 1);
			} else if (ofType(this, neighbour)) {
				neighbour.setBase(IE.IE_MORALE, neighbour.getBase(IE.IE_MORALE) - 1);
			} else if (Math.abs(ea - pea) > 30) {
				// are we an enemy of neighbour, regardless if we're good or evil?
				neighbour.newBase(IE.IE_MORALE, 2, MOD_TYPE.ADDITIVE);
			}
		}
	}

	/**
	 * Resurrect (Actor.cpp:5493–5546) — revive a dead actor at 1 HP (the resurrect
	 * spell sets max HP in a separate effect), reset the death variable, emerge.
	 */
	resurrect(destPoint) {
		if (!(this.Modified[IE.IE_STATE_ID] & IE.STATE_DEAD)) return;
		this.InternalFlags &= IF.FROMGAME; // keep these flags
		this.InternalFlags |= IF.ACTIVE | IF.VISIBLE;
		this.setBaseBit(IE.IE_STATE_ID, IE.STATE_DEAD, false);
		this.BaseStats[IE.IE_GENERAL] = IE.GEN_HUMANOID;
		this.setBase(IE.IE_STATE_ID, 0);
		this.setBase(IE.IE_AVATARREMOVAL, 0);
		this.deadArea = "";
		if (destPoint && !destPoint.isZero()) this.setPosition(destPoint, true);
		if (this.shouldModifyMorale()) this.setBase(IE.IE_MORALE, 10);
		// resurrect spell sets max HP separately; raise dead leaves it at 1
		this.setBase(IE.IE_HITPOINTS, 1);
		// Port deviation (owner directive, rule 25; BP-RAISE-2): Actor.cpp:5512 always calls Stop().
		// OHBCUT30.BCS runs as Player1 and raises Player1 halfway, so a fallen hero lost the ending.
		if (this.services.getCutsceneRunner?.() !== this) this.stop();
		this.setStance(IE_ANI.EMERGE);
		const s = this.svc();
		const game = s.game ?? this.getCurrentArea()?.game ?? this.services.game;
		// readjust the death variable on resurrection
		const name = this.getScriptName();
		// ieVariable::Format (FixedSizeString<32>, CString.h:156–165) fails on an over-long name:
		// upstream logs both arms (Actor.cpp:5519, :5534) and keeps the truncated key, exactly
		// like IncrementDeathVariable below (wave-16 W16-S3-06 — this path was silent).
		const deathVarOf = (text, suffix) => this.deathVariable(text, name, suffix);
		if (s.hasFeature(GFFlags.HAS_KAPUTZ) && this.AppearanceFlags & 16 /* APP_DEATHVAR */) {
			const deathVar = deathVarOf(`${name}_DEAD`, "");
			const value = game?.kaputz?.find(deathVar)?.value ?? 0;
			if (value > 0) game.kaputz.set(deathVar, value - 1);
		} else if (!s.hasFeature(GFFlags.HAS_KAPUTZ)) {
			const fmt = interfaceGetDeathVarFormat(); // Actor.cpp:5533 Interface::GetDeathVarFormat
			const deathVar = deathVarOf(fmt.replace("{}", name), " (on resurrect)");
			if (game?.locals?.find(deathVar)) game.locals.set(deathVar, 0);
		}
		this.resetCommentTime();
	}

	/** ForceOverrideAction (Actor.cpp:3964–3974) — clear the queue, stop, queue the action.
	 * — verified, unit-tested (r1856-actor-unmentioned.test.js). */
	forceOverrideAction(actionString, runtime = this.services.scriptRuntime) {
		const action = runtime?.generateAction(actionString);
		if (!action) {
			// Upstream asserts here (Actor.cpp:3967) and would dereference null in a
			// release build; a port logs the unparseable action instead (rule 12).
			Log(LogLevel.WARNING, "Actor", `ForceOverrideAction: cannot generate '${actionString}'`);
			return;
		}
		this.stop();
		this.addAction(action, runtime);
	}

	/** CheckCharmOverride (Actor.cpp:3976–4004) — domination/dire charm trivial AI. */
	checkCharmOverride(runtime = this.services.scriptRuntime) {
		if (!(this.getStat(IE.IE_STATE_ID) & IE.STATE_CHARMED)) return false;
		if (this.getBase(IE.IE_EA) > IE.EA_GOODCUTOFF) return false;
		if (this.getStat(IE.IE_EA) !== IE.EA_CHARMEDPC) return false;
		// already running AttackReevaluate? (actionID 134)
		const cur = this.getCurrentAction();
		if (cur && cur.actionID === 134) return false;
		const charm = this.fxqueue?.hasEffect?.("State:Charmed");
		if (!charm) return false;
		// skip regular charm — only the domination/dire-charm modes force attacks
		switch (charm.Parameter2) {
			case 2:
			case 3:
			case 5:
			case 1002:
			case 1003:
			case 1005:
				this.forceOverrideAction("AttackReevaluate([GOODCUTOFF],10)", runtime);
				return true;
			default:
				return false;
		}
	}

	/** CheckConfusionOverride (Actor.cpp:4007–4033) — random confused action each round. */
	checkConfusionOverride(runtime = this.services.scriptRuntime) {
		if (!(this.getStat(IE.IE_STATE_ID) & IE.STATE_CONFUSED)) return false;
		let actionString;
		switch (RAND(1, 3)) {
			case 1:
				actionString = "Attack([ANYONE])";
				break;
			case 2:
				// Port deviation (rule 25; CONFUSE-1): Actor.cpp:4021–4023 gives the EE games
				// "RunAwayFromNoInterruptNoLeaveArea(Nearest,99999999)", but Nearest picks from an
				// empty list (Objects.cpp:1041), so nobody ever moved. The Confusion spell says its
				// victims "wander about" and IESDP (opcode 128) names RandomWalk().
				actionString = "RandomWalk()";
				break;
			default:
				actionString = "NoAction()";
				break;
		}
		this.forceOverrideAction(actionString, runtime);
		// Actor.cpp:4029 — the debug line upstream prints for every override.
		Log(
			LogLevel.DEBUG,
			"Actor",
			"Confusion: added {} at {}",
			actionString,
			Math.trunc(this.svc().game?.gameTime ?? 0),
		);
		return true;
	}

	/**
	 * OverrideActions (Actor.cpp:4036–4073) — forced actions that mess with
	 * scripting (charm/berserk/confusion/feeblemind). The state-override flag+time
	 * suppresses all of them.
	 */
	overrideActions(runtime = this.services.scriptRuntime) {
		const game = this.services.game ?? this.getCurrentArea()?.game;
		if (game?.stateOverrideFlag && game?.stateOverrideTime) return false;
		// domination and dire charm: force the actors to be useful (trivial ai)
		if (this.checkCharmOverride(runtime)) return true;
		// berserking
		if (this.Modified[IE.IE_STATE_ID] & IE.STATE_BERSERK) {
			if (this.BaseStats[IE.IE_CHECKFORBERSERK]) this.BaseStats[IE.IE_CHECKFORBERSERK]--;
			if (this.Modified[IE.IE_CHECKFORBERSERK] && !this.objects.LastTarget) {
				this.forceOverrideAction("Berserk()", runtime);
				return true;
			}
		}
		// each round also re-confuse the actor (combat round size, like skald song)
		const roundSize = this.svc().getTime?.()?.attack_round_size ?? 0;
		const gameTime = game?.gameTime ?? 0;
		const roundPassed =
			(gameTime - this.Timers.lastOverrideCheck) >>> 0 > this.getAdjustedTime(roundSize); // Actor.cpp:4061 — ieDword sub wraps
		if (roundPassed && this.checkConfusionOverride(runtime)) {
			this.Timers.lastOverrideCheck = gameTime;
			return true;
		}
		// feeblemind
		if (this.Modified[IE.IE_STATE_ID] & IE.STATE_FEEBLE) {
			this.forceOverrideAction("NoAction()", runtime);
		}
		return false;
	}

	/** applyHasteApr — the RefreshEffects haste tail (Actor.cpp:2842–2860). */
	applyHasteApr() {
		if (!(this.getStat(IE.IE_STATE_ID) & 0x8000)) return; // STATE_HASTED
		let apr = this.getStat(IE.IE_NUMBEROFATTACKS);
		switch (this.getStat(IE.IE_IMPROVEDHASTE) | 0) {
			case 1:
				apr += apr;
				break; // improved ×2
			case 0:
				apr += 2 - (apr % 2);
				break; // normal +1 round down
			case -1:
				if (apr % 2) apr++;
				break; // weak round up
			default:
				break;
		}
		this.Modified[IE.IE_NUMBEROFATTACKS] = apr;
	}

	/** dispatchPCFs — the RefreshEffects post-change loop (Actor.cpp:2862–2869). */
	dispatchPCFs(first, previous) {
		for (let i = 0; i < MAX_STATS; i++) {
			if (first || this.Modified[i] !== previous[i]) {
				const f = this.pcfRegistry.get(i);
				if (f) f(this, previous[i], this.Modified[i]);
			}
		}
	}

	/**
	 * RefreshEffects (Actor.cpp:2743–2898) — the stat-rebuild orchestration, in
	 * upstream's exact order. This is the loop that makes the effect queue and
	 * the PCF system actually govern an actor each tick:
	 *
	 *   1. deactivate effect-owned spell VVCs (re-asserted by the effects below)
	 *   2. palette changes not owned by persistent effects (petrified / frozen)
	 *   3. the 3ed ability-based save bonuses, BEFORE effects (they may roll)
	 *   4. fxqueue.ApplyAllEffects(this)
	 *   5. puppet re-link, then release PrevStats
	 *   6. trigger pass: mark processed + snap out of charm when the charmer
	 *      attacks us
	 *   7. AC wisdom/dexterity recompute
	 *   8. RefreshPCStats for player-class actors, then the sex-change anim bump
	 *   9. the delayed HP adjustment hack (runs before this tick's PCFs)
	 *  10. the haste APR tail (applyHasteApr)
	 *  11. the PCF dispatch loop (dispatchPCFs)
	 *  12. the manual sanctuary overlay re-assert (no PCF: they'd trample)
	 *  13. bonus spells, iwd2 barbarian speed, portrait-icon diff, Immobile
	 *
	 * Deep game/animation/PCStats limbs ride injected seams (documented per
	 * branch); everything BG2-critical — 1–6, 9–13 — is faithful law here.
	 */
	refreshEffects(preparedFirst, previous = null) {
		// Actor.cpp:2900–2904 — the no-argument overload resets Modified.
		// AddEffects supplies the already-reset pair (Actor.cpp:2705–2721).
		const first = preparedFirst ?? !(this.InternalFlags & IF.INITIALIZED);
		const prev =
			preparedFirst === undefined
				? this.resetStats(first)
				: (previous ?? this.PrevStats ?? this.BaseStats);
		const s = this.svc();

		// 0. special cleanup (Actor.cpp:2673–2679): reset the bonus spell slots
		// before the effects re-apply them (AddBonusSpells runs at the tail).
		(this.spellbook ?? this.services.spellbook)?.clearBonus();

		// 1. VVCs controlled by stats: effect_owned ones go inactive until re-added
		for (const vvc of this.vfxQueue ?? []) {
			if (vvc.effect_owned) vvc.active = false;
		}

		// 2. palette changes not caused by persistent effects (Actor.cpp:2750–2755)
		if (this.Modified[IE.IE_STATE_ID] & IE.STATE_PETRIFIED) this.setLockedPalette(fullstone);
		else if (this.Modified[IE.IE_STATE_ID] & IE.STATE_FROZEN) this.setLockedPalette(fullwhite);

		// 3. 3ed save bonuses, given BEFORE the effects so they may roll extra
		if (s.third) {
			this.Modified[IE.IE_SAVEWILL] += this.getAbilityBonus(IE.IE_WIS);
			this.Modified[IE.IE_SAVEREFLEX] += this.getAbilityBonus(IE.IE_DEX);
			this.Modified[IE.IE_SAVEFORTITUDE] += this.getAbilityBonus(IE.IE_CON);
			// paladins add their charisma modifier to all three saves
			if (s.getPaladinLevel(this)) {
				const chr = this.getAbilityBonus(IE.IE_CHR);
				this.Modified[IE.IE_SAVEWILL] += chr;
				this.Modified[IE.IE_SAVEREFLEX] += chr;
				this.Modified[IE.IE_SAVEFORTITUDE] += chr;
			}
		}

		// 4. the effects themselves
		if (this.fxqueue) this.fxqueue.applyAllEffects(this);

		// 5. puppet re-link + release the previous snapshot
		const puppetId = prev[IE.IE_PUPPETID];
		if (puppetId && s.checkPuppet) {
			s.checkPuppet(this, s.gameActorByGlobalID(puppetId), prev[IE.IE_PUPPETTYPE]);
		}
		this.PrevStats = null;

		// 6. trigger pass — mark processed, and break charm when the charmer hits us
		for (const trigger of this.triggers) {
			trigger.flags |= TEF_PROCESSED_EFFECTS;
			if (trigger.triggerID !== TRIGGER.attackedby) continue;
			const attacker = s.gameActorByGlobalID(this.objects.LastAttacker);
			if (!attacker) continue;
			let revertToEA = 0;
			if (
				this.Modified[IE.IE_EA] === IE.EA_CHARMED &&
				attacker.getStat(IE.IE_EA) <= IE.EA_GOODCUTOFF
			) {
				revertToEA = IE.EA_ENEMY;
			} else if (
				this.Modified[IE.IE_EA] === IE.EA_CHARMEDPC &&
				attacker.getStat(IE.IE_EA) >= IE.EA_EVILCUTOFF
			) {
				revertToEA = IE.EA_PC;
			}
			if (!revertToEA) continue;
			// remove only the plain charm effect
			let charmfx = this.fxqueue?.hasEffectWithParam(
				s.resolveEffect({ name: "State:Charmed", opcode: -1 }),
				1,
			);
			if (!charmfx)
				charmfx = this.fxqueue?.hasEffectWithParam(
					s.resolveEffect({ name: "State:Charmed", opcode: -1 }),
					1001,
				);
			if (charmfx) {
				this.setStat(IE.IE_EA, revertToEA, 1);
				this.fxqueue.removeEffect(charmfx);
			}
		}

		// 7. AC wisdom / dexterity bonuses (recomputed: stats or gear may change).
		// Actor.cpp:2806–2809 calls the actor's OWN GetWisdomAC/GetDexterityAC —
		// the svc seams defaulted to () => 0 and zeroed the bonus on every refresh
		// (w7 V3); the real methods are getWisdomAC/getDexterityAC above.
		if (this.AC) {
			this.AC.SetWisdomBonus(this.getWisdomAC());
			this.AC.SetDexterityBonus(this.getDexterityAC());
		}

		// 8. player-class stat recalc + animation id bump on a sex change
		if (s.hasPlayerClass(this) && s.refreshPCStats) s.refreshPCStats(this);
		else if (!s.hasPlayerClass(this)) this.calmDown();
		let pstAppearance = 0;
		if (s.pstflags) pstAppearance = s.getGlobal("APPEARANCE", 0);
		if (
			this.Modified[IE.IE_SEX] !== this.BaseStats[IE.IE_SEX] &&
			!pstAppearance &&
			s.updateAnimationID
		) {
			s.updateAnimationID(this, true);
		}

		// 9. the delayed HP adjustment hack (fired by last tick's PCFs)
		if (first && this.Timers.checkHP === 2) {
			this.Timers.checkHPTime = s.gameTime; // could not set this in the ctor
		} else if (this.Timers.checkHP && this.Timers.checkHPTime !== s.gameTime) {
			this.Timers.checkHP = 0;
			let newHP = this.BaseStats[IE.IE_HITPOINTS];
			// Actor.cpp:2835 — only right after character generation, not after every load. Port deviation (rule 25;
			// CONHP-1): heroes alone. Whoever the first area has was given the bonus already by initStatsOnLoad.
			if (this.InParty && s.gameTime <= s.startingTicks + 1) newHP += this.Timers.lastConBonus;
			if (!(this.BaseStats[IE.IE_STATE_ID] & IE.STATE_DEAD)) {
				pcf_hitpoint(this, 0, newHP);
			}
		}

		// 10. haste APR — must run after ALL other modifiers (incl. RefreshPCStats)
		this.applyHasteApr();

		// 11. the post-change function pass
		this.dispatchPCFs(first, prev);

		// 12. sanctuary overlays re-asserted manually, without PCFs (they trample)
		if (this.Modified[IE.IE_SANCTUARY] !== this.BaseStats[IE.IE_SANCTUARY]) {
			pcf_sanctuary(this, this.BaseStats[IE.IE_SANCTUARY], this.Modified[IE.IE_SANCTUARY]);
		}

		// 13. bonus spellbooks, iwd2 barbarian speed, portrait diff, Immobile
		if (s.addBonusSpells) s.addBonusSpells(this);
		if (s.third && s.getBarbarianLevel(this)) this.Modified[IE.IE_MOVEMENTRATE] += 1;
		// check if any new portrait icon was removed or added (Actor.cpp:2893–2897)
		if (this.PCStats && this.#portraitStatesChanged()) {
			s.setEventFlag?.(EventFlags.PORTRAIT);
			this.previousStates = this.PCStats.States.map((state) => Object.assign(new PCState(), state));
		}
		if (s.immobile(this)) this.timeStartStep = s.ticks;
	}

	/**
	 * RefreshEffects() no-arg overload (Actor.cpp:2900–2904) — the entry callers
	 * actually use: `first = !(IF_INITIALIZED)`, and Modified is reset from Base
	 * (ResetStats) before the orchestration re-applies every effect.
	 */
	refreshEffectsNow() {
		this.refreshEffects();
	}

	/** `PCStats->States != previousStates` (Actor.cpp:2894) — elementwise State==. */
	#portraitStatesChanged() {
		const states = this.PCStats.States;
		const prev = this.previousStates;
		if (states.length !== prev.length) return true;
		for (let i = 0; i < states.length; i++) {
			if (!states[i].equals(prev[i])) return true;
		}
		return false;
	}

	/**
	 * HandleDamageTypeMods (Actor.cpp:7856–7916) — the damage-resistance law:
	 * look up the dmginfo row for the type, apply its resist_stat percentage,
	 * and flag full immunity. Returns the resisted amount (or DR_IMMUNE).
	 *
	 * 2ed (BG2) path: `resisted = damage × resistance / 100` (C++ int division
	 * toward zero), with the upstream "avoid buggy data" guard zeroing a
	 * resistance that exceeds maximum_values[resist_stat]. The iwd2 (third) flat
	 * resistance + damage-reduction branch and the SPECIFIC_DMG_BONUS attacker
	 * bonus are feature-gated off on BG2.
	 *
	 * Upstream mutates `damage` in place (`int& damage`) and returns the resisted
	 * amount; JS has no out-params, so this returns { damage, resisted }.
	 */
	handleDamageTypeMods(dmgType, attacker, damageIn, weaponEnchantment = 0) {
		const s = this.svc();
		let damage = damageIn; // upstream mutates int& damage in place
		const info = s.damageInfo?.()?.get(dmgType);
		if (!info) {
			Log(LogLevel.ERROR, "ModifyDamage", "Unhandled damagetype: {}", dmgType); // Actor.cpp:7861
			return { damage, resisted: 0 };
		}
		if (!info.resistStat) return { damage, resisted: 0 };

		let resisted = 0;
		// attacker damage bonus vs this type (SPECIFIC_DMG_BONUS — iwd)
		if (s.hasFeature?.(GFFlags.SPECIFIC_DMG_BONUS) && attacker?.fxqueue) {
			// Actor.cpp:229,7872 — the specific-bonus stat is the `DamageBonusModifier2`
			// reference (plain "DamageBonusModifier" is the TouchAttack malus at :228,9663).
			const bonusRef = s.resolveEffect?.({ name: "DamageBonusModifier2", opcode: -1 });
			const bonus = bonusRef >= 0 ? attacker.fxqueue.bonusForParam2(bonusRef, info.iwdModType) : 0;
			if (bonus) {
				// Actor.cpp:7873–7875 — int*int wraps signed, then /100.0 trunc cast
				const neto = Math.trunc(Math.imul(damage, bonus) / 100);
				resisted -= neto;
				Log(
					LogLevel.COMBAT,
					"ModifyDamage",
					"Bonus damage of {}({}{}%), neto: {}",
					neto,
					bonus >= 0 ? "+" : "",
					bonus,
					-resisted,
				);
			}
		}

		// Actor.cpp:7893 — resistance is read as a SIGNED int before the buggy-data guard
		let resistance = this.getSafeStat(info.resistStat) | 0;
		if (s.third) {
			// 3ed flat resistance / damage reduction
			if (attacker && info.reduction) {
				resisted = this.getDamageReduction?.(info.resistStat, weaponEnchantment) ?? 0;
				// special missile types add their flat resists (Actor.cpp:7877–7882)
				if (dmgType === DAMAGE.DAMAGE_PIERCINGMISSILE)
					resisted += this.getSafeStat(IE.IE_RESISTPIERCING) | 0;
				else if (dmgType === DAMAGE.DAMAGE_CRUSHINGMISSILE)
					resisted += this.getSafeStat(IE.IE_RESISTCRUSHING) | 0;
			} else {
				resisted += resistance;
			}
		} else {
			// avoid buggy data (Actor.cpp:7898–7901) — (unsigned)abs(resistance) compare;
			// upstream zeroes BEFORE the log, so the log prints 0 (quirk kept)
			const max = MAXIMUM_VALUES[info.resistStat] ?? 0;
			if (Math.abs(resistance) >>> 0 > max) {
				resistance = 0;
				Log(
					LogLevel.DEBUG,
					"ModifyDamage",
					"Ignoring bad damage resistance value ({}).",
					resistance,
				);
			}
			resisted += Math.trunc(Math.imul(damage, resistance) / 100);
		}
		const before = damage;
		damage -= resisted;
		Log(
			LogLevel.COMBAT,
			"ModifyDamage",
			"Resisted {} of {} at {}% resistance to {}",
			resisted,
			before,
			this.getSafeStat(info.resistStat),
			dmgType,
		);

		// Negative damage heals only where the profile sets HEAL_ON_100PLUS — bg2ee's
		// gemrb.ini:120 has `HealOn100Plus = 1`, so BG2:EE *does* heal (CBT14-3, r2104).
		if (damage <= 0) {
			resisted = DR_IMMUNE;
			if (!s.hasFeature?.(GFFlags.HEAL_ON_100PLUS)) damage = 0;
		}
		return { damage, resisted };
	}

	/**
	 * CanGetChunked (Actor.cpp:4320–4328) — chunky-death eligibility.
	 * A nonzero MINHITPOINTS (a summon / familiar) never chunks, nor does a
	 * chunking-disabled actor, nor PST (no animations).
	 */
	canGetChunked() {
		const s = this.svc();
		if (this.getStat(IE.IE_MINHITPOINTS)) return false;
		if (this.getStat(IE.IE_DISABLECHUNKING)) return false;
		if (s.hasFeature?.(GFFlags.PST_STATE_FLAGS)) return false; // pst lacks the animations
		// ee: MC_IGNORE_RETURN (0x100000, ie_stats.h:199) prevents chunking death
		if (
			s.hasFeature?.(GFFlags.HAS_EE_EFFECTS) &&
			this.getStat(IE.IE_MC_FLAGS) & IE.MC_IGNORE_RETURN
		)
			return false;
		if (!this.InParty) return true;
		// PCs never chunk on Easy/Normal/Core (Difficulty::Normal = 2, Actor.h:101–109)
		if (s.gameDifficulty <= Difficulty.Normal) return false;
		return true;
	}

	/**
	 * ModifyDamage (Actor.cpp:7763–7852) — the pre-resistance damage soak layer.
	 * Guardian Mantle (PST), the PST `spwi102` armor pool, the stoneskin family
	 * (physical damage types only) and the IWD2 ironskin branch, then
	 * HandleDamageTypeMods. Returns the resisted amount.
	 *
	 * Scope note: every limb above is ported, including the PST pool's
	 * `RemoveAllEffects(ResRef)` — the one complete port, removeAllEffectsBySource
	 * (EffectQueue.cpp:1424–1474, both halves; wave-15 W15-18).
	 */
	modifyDamage(hitter, damageIn, damagetype) {
		const s = this.svc();
		let damage = damageIn; // upstream mutates int& damage in place
		let resisted = 0;
		// Scriptable::As<Actor>(hitter) (Actor.cpp:4354); there was no isActor(), so it was always null
		const attacker = hitter?.Type === ScriptableType.ST_ACTOR ? hitter : null;

		// guardian mantle for PST (IE_IMMUNITY bit): a failed attacker save zeroes it
		if (attacker && this.getStat(IE.IE_IMMUNITY) & (s.IMM_GUARDIAN ?? 0)) {
			if (!attacker.getSavingThrow(0, -4)) {
				return { damage: 0, resisted: 0 };
			}
		}

		// the pst armor spell has a pseudo damage soaking effect: every effect of the
		// spell is removed once enough damage has been taken, so the armor does not act
		// like a stoneskin (Actor.cpp:7782–7791). The EffectRefs are upstream's statics
		// (:7765–7770): StoneSkinModifier, Overlay, ACVsDamageTypeModifier.
		if (s.pstflags) {
			const armorRef = { name: "ACVsDamageTypeModifier", opcode: -1 };
			if (this.fxqueue.hasEffectWithSource(armorRef, "spwi102")) {
				// DecreaseParam3OfEffect returns the damage it could NOT soak; a non-zero
				// answer means the pool is exhausted, so the spell dies. Upstream ignores the
				// returned remainder and leaves `damage` untouched (the quirk is kept).
				if (this.fxqueue.decreaseParam3OfEffect(armorRef, damage, -1)) {
					this.fxqueue.removeAllEffectsBySource("spwi102"); // Actor.cpp:7787
					return { damage, resisted };
				}
			}
		}

		// Actor.cpp:7793–7796 — the boolean hand selects a numeric WeaponInfo index.
		const weaponEnchantment =
			attacker?.weaponInfo?.[attacker.usedLeftHand ? 1 : 0]?.enchantment ?? 0;

		// only check stone skins if damage type is physical; DAMAGE_CRUSHING is 0
		// so we can't AND with it — instead mask OFF the physical types
		let stoneskinTypes = DAMAGE.DAMAGE_PIERCING | DAMAGE.DAMAGE_SLASHING | DAMAGE.DAMAGE_MISSILE;
		if (s.third) stoneskinTypes |= DAMAGE.DAMAGE_PIERCINGMISSILE | DAMAGE.DAMAGE_CRUSHINGMISSILE;
		if (!(damagetype & ~stoneskinTypes)) {
			let stoneskins = this.Modified[IE.IE_STONESKINS];
			if (stoneskins) {
				// pst-style cloak of warding soaks the hit first (Actor.cpp:7808–7811,
				// fx_cloak_ref = {"Overlay", -1}); if it absorbs everything, return early
				damage = this.fxqueue.decreaseParam3OfEffect({ name: "Overlay", opcode: -1 }, damage, 0);
				if (!damage) return { damage, resisted };
				// Actor.cpp:7765–7769 — the effect refs, then both charge stacks decrement
				this.fxqueue.decreaseParam1OfEffect({ name: "StoneSkinModifier", opcode: -1 }, 1);
				this.fxqueue.decreaseParam1OfEffect({ name: "Aegis", opcode: -1 }, 1);
				this.Modified[IE.IE_STONESKINS] = (stoneskins - 1) >>> 0;
				damage = 0;
				return { damage: 0, resisted: 0 };
			}
			stoneskins = this.getSafeStat(IE.IE_STONESKINSGOLEM);
			if (stoneskins) {
				this.fxqueue.decreaseParam1OfEffect({ name: "StoneSkin2Modifier", opcode: -1 }, 1);
				this.Modified[IE.IE_STONESKINSGOLEM] = (stoneskins - 1) >>> 0;
				damage = 0;
				return { damage: 0, resisted: 0 };
			}
			// iwd-style ironskins with damage reduction handled below (Actor.cpp:7829–7836)
			if (s.third && this.hasSpellState(OpcodeParams.SS_STONESKIN) && weaponEnchantment < 5) {
				const soak = Math.min(damage, 10);
				this.fxqueue.decreaseParam3OfEffect({ name: "IronSkins", opcode: -1 }, soak, 0);
				this.Modified[IE.IE_RESISTCRUSHING] = 10;
				this.Modified[IE.IE_RESISTPIERCING] = 10;
				this.Modified[IE.IE_RESISTSLASHING] = 10;
				this.Modified[IE.IE_RESISTMISSILE] = 10;
			}
		}

		// HandleDamageTypeMods reduces `damage` in place upstream and returns the
		// resisted amount into ModifyDamage's out-param
		if (damage > 0) {
			const out = this.handleDamageTypeMods(damagetype, attacker, damage, weaponEnchantment);
			damage = out.damage;
			resisted = out.resisted;
		}
		// Actor.cpp:7839–7846 — don't complain when sarevok is 100% resistant in the
		// slayer-form cutscene
		if (damage <= 0 && !s.inCutSceneMode?.()) {
			if (attacker && attacker.InParty) {
				// Actor.cpp:7848 — the *attacker* complains that its weapon did nothing;
				// the autopause target is the defender (`this`, :7851).
				if (s.hasFeedback?.(FT.COMBAT))
					attacker.displayStringOrVerbalConstant?.(
						HCStrings.WeaponIneffective,
						Verbal.WeaponIneffective,
					);
				s.autopause?.(AUTOPAUSE.UNUSABLE, this);
			}
		}
		return { damage, resisted };
	}

	/**
	 * Damage (Actor.cpp:4334–4619) — the full damage entry point: the
	 * already-dead / untargetable guards, the modtype switch, Eye of the Mage
	 * and Mirror Image absorption, the difficulty modifier (keyed on the
	 * hitter's EA), Tortoise Shell, the resistance pass (ModifyDamage) +
	 * combat feedback, chunky-death marking + LastHitter, the stunning
	 * sleep-instead-of-death path, the cap/drain special-flag branches,
	 * innocent-reputation damage, morale threshold drops, GetHit (stance/VB/
	 * sleep-cure/spell-disruption), TookDamage/HitBy triggers, the HP write
	 * (pcf_hitpoint does the clamp + death routing), cleave on the killer,
	 * the damage-animation dispatch and the party autopause.
	 */
	damage(
		dmgIn,
		damagetype,
		hitter,
		modType = 0,
		criticalIn = 0,
		saveflags = 0,
		specialFlagsIn = 0,
	) {
		const s = this.svc();
		let dmg = dmgIn;
		let critical = criticalIn;
		let specialFlags = specialFlagsIn;
		// won't get any more hurt
		if (this.InternalFlags & IF.REALLYDIED) return 0;
		// hidden creatures + non-jumpers (seagulls) are immune
		if (this.Modified[IE.IE_AVATARREMOVAL] || this.Modified[IE.IE_DONOTJUMP] === DNJ.BIRD) return 0;

		// only pst has special crits; specialFlags needs EE effects
		if (!s.pstflags) critical = 0;
		if (!s.hasFeature?.(GFFlags.HAS_EE_EFFECTS)) specialFlags = 0;

		// Actor.cpp:4357 — LastDamageType |= damagetype ("FIXME: what does original do?"),
		// then the modtype switch :4359–4374 (r1398 — the port previously ignored modType)
		this.lastDamageType = (this.lastDamageType | damagetype) >>> 0;
		const damager = hitter?.Type === ScriptableType.ST_ACTOR ? hitter : null; // Scriptable::As<Actor>
		switch (modType) {
			case MOD_TYPE.ADDITIVE:
				// bonus vs creature applies to additive damage only (Actor.cpp:4361–4364)
				if (dmg && damager)
					dmg +=
						damager.fxqueue?.bonusAgainstCreature?.(
							{ name: "DamageVsCreature", opcode: -1 },
							this,
						) ?? 0;
				break;
			case MOD_TYPE.ABSOLUTE:
				dmg = this.getBase(IE.IE_HITPOINTS) - dmg; // :4366 — sets HP to the given value
				break;
			case MOD_TYPE.PERCENT: {
				// :4367 — `damage = GetStat(IE_MAXHITPOINTS) * damage / 100;` with both sides in
				// 32-bit arithmetic: the ieDword stat promotes the int to unsigned, the product
				// wraps mod 2^32 and only then is the unsigned result divided. Math.imul gives
				// that same low 32 bits (double precision would round the product first —
				// r2112 SAVE22-F1), and `>>> 0` reads them unsigned for the division.
				const maxHP = this.getStat(IE.IE_MAXHITPOINTS);
				const product = Math.imul(maxHP, dmg) >>> 0;
				dmg = Math.trunc(product / 100);
				break;
			}
			default:
				// :4369–4372 "this shouldn't happen"
				Log(LogLevel.ERROR, "Actor", "Invalid damage modifier type!");
				return 0;
		}

		// Eye of the Mage — EXTSTATE_EYE_MAGE (Actor.cpp:4379–4387): elemental damage pops the eye
		if (this.getStat(IE.IE_EXTSTATE_ID) & IE.EXTSTATE_EYE_MAGE) {
			if (
				damagetype &
				(DAMAGE.DAMAGE_FIRE | DAMAGE.DAMAGE_COLD | DAMAGE.DAMAGE_ACID | DAMAGE.DAMAGE_ELECTRICITY)
			) {
				spendEye(this, OpcodeParams.EYE_MAGE);
				dmg = 0;
			}
		}

		// Mirror Image — the image pool (Actor.cpp:4390–4400): non-poison damage can hit an image instead
		if (dmg && (damagetype === DAMAGE.DAMAGE_POISON || !(saveflags & SF.BYPASS_MIRROR_IMAGE))) {
			const mirrorimages = this.Modified[IE.IE_MIRRORIMAGES];
			if (mirrorimages && this.luckyRoll(1, mirrorimages + 1, 0) !== 1) {
				this.fxqueue?.decreaseParam1OfEffect({ name: "MirrorImageModifier", opcode: -1 }, 1);
				this.Modified[IE.IE_MIRRORIMAGES] = (mirrorimages - 1) >>> 0;
				dmg = 0;
			}
		}

		// difficulty damage modifier — keyed on the HITTER's EA, not the target's
		// (Actor.cpp:4402–4410; the port previously tested this.EA behind a dead
		// damageModActor seam, so the modifier never applied)
		if (
			damager &&
			!(saveflags & SF.IGNORE_DIFFICULTY) &&
			damager.getStat(IE.IE_EA) > IE.EA_GOODCUTOFF
		) {
			const adjustmentPercent = s.difficultyDamageMod ?? 0;
			if (!s.noExtraDifficultyDmg || adjustmentPercent < 0) {
				// Actor.cpp:4406 — int*int wraps as signed int32 (Math.imul), then /100 truncates toward zero
				dmg += Math.trunc(Math.imul(dmg, adjustmentPercent) / 100);
			}
		}

		// Tortoise Shell (Actor.cpp:4413–4453, IWD2): the shell pool absorbs damage first
		if (this.hasSpellState(OpcodeParams.SS_TORTOISE) && dmg > 0) {
			const fx = this.fxqueue?.hasEffect({ name: "TortoiseShell", opcode: -1 });
			if (fx) {
				const shell = fx.Parameter1;
				if (shell >= dmg) {
					setTokenAsString(this, "AMOUNT", dmg);
					fx.Parameter1 -= dmg;
				} else {
					setTokenAsString(this, "AMOUNT", shell);
					fx.Parameter1 = 0;
					dmg -= shell;
				}
				if (hitter) {
					setTokenAsString(this, "DAMAGER", hitter.getName());
					this.services.displaymsg?.displayStringName(
						this.services.getString?.(ieStrRef.SHELL1) ?? "",
						GUIColors.WHITE,
						this,
					);
				} else {
					this.services.displaymsg?.displayStringName(
						this.services.getString?.(ieStrRef.SHELL2) ?? "",
						GUIColors.WHITE,
						this,
					);
				}
				if (fx.Parameter1 === 0) {
					// Tortoise Shell breaks; the effect cleans up itself and remaining damage continues
					this.services.displaymsg?.displayStringName(
						this.services.getString?.(ieStrRef.SHELLB) ?? "",
						GUIColors.WHITE,
						this,
					);
				} else {
					return 0; // :4451 — fully absorbed by the shell
				}
			}
		}

		// resistance pass (:4455–4458) + combat feedback (:4460–4462)
		let resisted = 0;
		let damage = dmg;
		if (damage) {
			const res = this.modifyDamage(hitter, damage, damagetype);
			damage = res.damage;
			resisted = res.resisted;
		}
		if (!(specialFlags & DamageFlags.NoFeedback)) {
			this.displayCombatFeedback(damage, resisted, damagetype, hitter);
		}

		if (damage > 0) {
			// instant chunky death if petrified or frozen (Actor.cpp:4466–4472)
			let allowChunking = this.canGetChunked();
			if (this.Modified[IE.IE_STATE_ID] & (IE.STATE_FROZEN | IE.STATE_PETRIFIED) && allowChunking) {
				damage = 123456; // arbitrarily high; won't be displayed
				this.lastDamageType = (this.lastDamageType | DAMAGE.DAMAGE_CHUNKING) >>> 0;
			}
			// chunky death below -19 hp (PC) or a type-dependent threshold (:4474–4481)
			let chunkyLimit = 1;
			const info = s.damageInfo?.()?.get(damagetype);
			if (info) chunkyLimit = info.chunking + 1;
			if (chunkyLimit === 1) allowChunking = false;
			chunkyLimit = this.BaseStats[IE.IE_EA] === IE.EA_PC ? 20 : chunkyLimit;
			if (damage >>> 0 >= (this.Modified[IE.IE_HITPOINTS] + chunkyLimit) >>> 0 && allowChunking) {
				this.lastDamageType = (this.lastDamageType | DAMAGE.DAMAGE_CHUNKING) >>> 0;
			}
			// mark LastHitter for repeating damage effects, e.g. melfing trolls (:4493–4496)
			// Port deviation (rule 25; LASTHITTER-1): upstream writes it only while it is empty and never
			// empties it, so HitBy and LastHitter named the first one for ever.
			if (damager) this.objects.LastHitter = damager.getGlobalID();
		}

		// stunning damage on a zero-min-hp target sleeps instead of killing
		// (Actor.cpp:4499–4514; Modified[] is ieDword, so `<= 0` means == 0)
		if (this.BaseStats[IE.IE_HITPOINTS] >>> 0 <= damage >>> 0) {
			// Port deviation (rule 25; FISTDEATH-1): upstream keeps undead and those who cannot sleep at 1 hp for ever. The
			// original engines let them die of a fist.
			if (
				this.Modified[IE.IE_MINHITPOINTS] === 0 &&
				damagetype & DAMAGE.DAMAGE_STUNNING &&
				this.#canBeKnockedOut()
			) {
				const below1hp = (damage - this.BaseStats[IE.IE_HITPOINTS] + 1) >>> 0;
				const sleepRef = { name: "State:Helpless", opcode: -1 };
				const sleep = this.fxqueue?.hasEffectWithParamPair(sleepRef, 0, 0) ?? null;
				if (sleep) {
					sleep.Duration = (sleep.Duration + ((below1hp * 15) >>> 0)) >>> 0;
				} else {
					const fx = this.fxqueue?.createEffect?.(sleepRef, 0, 0, FX_DURATION.INSTANT_LIMITED);
					if (fx) {
						// 2 rounds + 15s per hp below 1 (:4509)
						fx.Duration = (2 * coreTime(this).round_sec + ((below1hp * 15) >>> 0)) >>> 0;
						this.services.applyEffect?.(fx, this, this); // core->ApplyEffect
					}
				}
				damage = (this.Modified[IE.IE_HITPOINTS] - 1) | 0; // keep 1 hp
			}
		}

		// cap/drain limits (Actor.cpp:4494–4516) — EE effect special flags.
		// Port deviation (rule 25; DRAIN-CAP-1): upstream applies the two caps crosswise, so every
		// draining attack did nothing in the hands of an unhurt attacker. IESDP, opcode 12 (BGEE),
		// flag bits 6 and 7: bit 6 caps at what the drained side still has (its MINHITPOINTS kept),
		// bit 7 at what the fed side is missing. The reversed drain bits swap the two sides.
		const invertTarget =
			specialFlags & (DamageFlags.DrainFromSource | DamageFlags.DrainFromSourceNC);
		const chp = this.BaseStats[IE.IE_HITPOINTS] | 0; // (signed) BaseStats[IE_HITPOINTS]
		const casterHP = damager ? damager.getBase(IE.IE_HITPOINTS) | 0 : 0;
		if (damager) {
			const drained = invertTarget ? damager : this;
			const fed = invertTarget ? this : damager;
			if (specialFlags & DamageFlags.CapToTarget) {
				const left =
					(drained.getBase(IE.IE_HITPOINTS) | 0) - (drained.getSafeStat(IE.IE_MINHITPOINTS) | 0);
				damage = Math.min(damage, Math.max(0, left));
			}
			if (specialFlags & DamageFlags.CapToSource) {
				const missing =
					(fed.getSafeStat(IE.IE_MAXHITPOINTS) | 0) - (fed.getBase(IE.IE_HITPOINTS) | 0);
				damage = Math.min(damage, Math.max(0, missing));
			}
		}

		// reputation damage for hurting (but not killing) an innocent
		// (Actor.cpp:4530–4535 — DAMAGE_INNOCENT_REP feature, not BG2)
		if (
			s.hasFeature?.(GFFlags.DAMAGE_INNOCENT_REP) &&
			this.Modified[IE.IE_CLASS] === 155 && // CLASS_INNOCENT (Actor.cpp:57)
			!s.inCutSceneMode?.() &&
			damager &&
			damager.getStat(IE.IE_EA) <= IE.EA_CONTROLLABLE
		) {
			const game = this.services.game;
			const mod = this.services.gameData?.getReputationMod?.(1) ?? 0;
			game?.setReputation?.((game.reputation ?? 0) + mod);
		}

		// :4526; a reversed drain feeds the target, so it cannot kill it
		const killed = !invertTarget && damage > chp && this.Modified[IE.IE_MINHITPOINTS] === 0;
		if (damage > 0) {
			// NoAwake: suppress waking on damage for this hit (:4531–4533)
			if (specialFlags & DamageFlags.NoAwake) {
				this.Modified[IE.IE_EXTSTATE_ID] =
					(this.Modified[IE.IE_EXTSTATE_ID] | IE.EXTSTATE_NO_WAKEUP) >>> 0;
			}
			this.getHit(damage, killed); // :4534 — stance, VB damage, sleep cure, spell disruption
			this.LastDamage = damage; // :4537 — DamageTaken triggers read it
			this.addTrigger(new TriggerEntry(TRIGGER.tookdamage, damage)); // :4538
			this.addTrigger(new TriggerEntry(TRIGGER.hitby, this.objects.LastHitter, damagetype)); // :4539
			// Morale falls when health drops below 50 % and 25 % (:4541–4552). Port deviation (rule 25;
			// WOUNDMORALE-1): upstream takes `chp + damage` for what is left, which is never below a
			// threshold. IESDP names damage as a cause (CRE V1.0, 0x23f). The dying do not flee.
			const left = Math.max(chp - damage, this.Modified[IE.IE_MINHITPOINTS] | 0);
			if (left > 0 && !invertTarget && this.shouldModifyMorale()) {
				const maxhp = this.BaseStats[IE.IE_MAXHITPOINTS] | 0;
				if (maxhp) {
					const currentRatio = Math.trunc(Math.imul(100, chp) / maxhp);
					const newRatio = Math.trunc(Math.imul(100, left) / maxhp);
					if (currentRatio > 50 && newRatio < 25) {
						this.setBase(IE.IE_MORALE, this.getBase(IE.IE_MORALE) - 4);
					} else if (currentRatio > 50 && newRatio < 50) {
						this.setBase(IE.IE_MORALE, this.getBase(IE.IE_MORALE) - 2);
					} else if (currentRatio > 25 && newRatio < 25) {
						this.setBase(IE.IE_MORALE, this.getBase(IE.IE_MORALE) - 2);
					}
				}
			}
			// drains (:4557–4563)
			if (
				damager &&
				specialFlags & (DamageFlags.DrainFromTarget | DamageFlags.DrainFromTargetNC) &&
				!invertTarget
			) {
				damager.setBase(IE.IE_HITPOINTS, casterHP + damage);
			} else if (damager && invertTarget) {
				damager.setBase(IE.IE_HITPOINTS, casterHP - damage);
			}
		}

		// the HP write (Actor.cpp:4566) — a single SetBase; SetBase re-runs
		// SetStat with the PCF bit when initialized, so pcf_hitpoint (r328) does
		// the clamp and the death routing. Negative damage heals through the
		// same line.
		const previousHP = this.getBase(IE.IE_HITPOINTS);
		if (damage !== 0) {
			// Upstream adds the points of a reversed drain (:4558) and takes them away again here,
			// so the target gained nothing (DRAIN-CAP-1). SW1H19: "Inflicts damage upon the
			// wielder and heals the target".
			this.setBase(
				IE.IE_HITPOINTS,
				this.getBase(IE.IE_HITPOINTS) + (invertTarget && damager ? damage : -damage),
			);
			this.services.onDebugEvent?.({
				type: "damage",
				target: this,
				hitter,
				damage,
				damagetype,
				previousHP,
				hp: this.getBase(IE.IE_HITPOINTS),
			});
			// awake targets shake off stun (:4569)
			if (this.hasSpellState(OpcodeParams.SS_AWAKE)) {
				this.fxqueue?.removeAllEffectsWithParam({ name: "State:Stun", opcode: -1 }, 1);
			}
			// a killing blow may let the attacker cleave (:4572–4574)
			if (damager && killed) damager.checkCleave();
		}

		this.InternalFlags = (this.InternalFlags | IF.ACTIVE) >>> 0; // :4577

		// damage animation dispatch (:4578–4607) — damagelevel guesses the blood bam
		let damagelevel;
		if (damage < 10) {
			damagelevel = 0;
		} else if (damage < 20) {
			damagelevel = 1;
		} else {
			damagelevel = 2;
		}
		if (damagetype & DAMAGE.DAMAGE_FIRE) {
			this.playDamageAnimation(DAMAGE.DL_FIRE + damagelevel);
		} else if (!s.third && damagetype & DAMAGE.DAMAGE_MAGICFIRE) {
			this.playDamageAnimation(DAMAGE.DL_FIRE + damagelevel);
		} else if (damagetype & DAMAGE.DAMAGE_COLD) {
			this.playDamageAnimation(DAMAGE.DL_COLD + damagelevel);
		} else if (!s.third && damagetype & DAMAGE.DAMAGE_MAGICCOLD) {
			this.playDamageAnimation(DAMAGE.DL_COLD + damagelevel);
		} else if (damagetype & DAMAGE.DAMAGE_ELECTRICITY) {
			this.playDamageAnimation(DAMAGE.DL_ELECTRICITY + damagelevel);
		} else if (damagetype & DAMAGE.DAMAGE_ACID) {
			this.playDamageAnimation(DAMAGE.DL_ACID + damagelevel);
		} else if (damagetype & (DAMAGE.DAMAGE_MAGIC | DAMAGE.DAMAGE_DISINTEGRATE)) {
			this.playDamageAnimation(DAMAGE.DL_DISINTEGRATE + damagelevel);
		} else if (chp < -10) {
			this.playDamageAnimation(critical << 8);
		} else {
			this.playDamageAnimation(DAMAGE.DL_BLOOD + damagelevel);
		}

		// Actor.cpp:4609–4616 — party autopause. Port deviation (rule 25, WOUNDPAUSE-1): upstream looks at
		// the points before the hit and a tenth of the maximum, so it paused one hit late and then at
		// every hit. The game promises "reduced to fewer than 30% Hit Points" (string 18033).
		if (this.InParty) {
			const serious = Math.imul(this.Modified[IE.IE_MAXHITPOINTS] | 0, 3);
			const left = this.getBase(IE.IE_HITPOINTS) | 0;
			if (chp * 10 >= serious && left * 10 < serious) s.autopause?.(AUTOPAUSE.WOUNDED, this);
			if (damage > 0) {
				this.hurtAt = this.services.game?.gameTime ?? 0; // for the locator arrows (LOCATOR-1)
				s.autopause?.(AUTOPAUSE.HIT, this);
				s.setEventFlag?.(4); // EventFlags.PORTRAIT (Interface.h:158)
			}
		}
		return damage;
	}

	/**
	 * ValidTarget (Actor.cpp:6285–6367) — the targeting law every GA_* flag gate
	 * consults. Each flag is an independent veto; the mask order is upstream's:
	 * NO_SELF, NO_UNSCHEDULED (party only, needs the game schedule), NO_HIDDEN,
	 * NO_ALLY / NO_ENEMY / NO_NEUTRAL (the EA cutoffs), the GA_ACTION switch
	 * (PICK / TALK), NO_DEAD, SELECT (unselectable timer / immobile / mindless /
	 * charmed-by-party / berserk), ONLY_BUMPABLE, CAN_BUMP, BIGBAD (the
	 * animation-id ranges).
	 *
	 * NOTE the upstream XOR idioms: `STATE_CANTLISTEN ^ STATE_SLEEP` and
	 * `STATE_MINDLESS ^ STATE_CHARMED` are literal bit-xors building a mask, not
	 * logical exclusions — STATE_CANTLISTEN (0x8000FA2D) already contains
	 * STATE_SLEEP so the xor clears that bit. Kept exactly.
	 *
	 * Game/animation law (schedule, invisibility, circle size, moving stance,
	 * combat counter) rides injected seams.
	 */
	validTarget(gaFlags, checker = null, game = this.services.game) {
		const s = this.svc();
		const combatCounter = this.services.combatCounter ?? game?.combatCounter ?? s.combatCounter;
		if (gaFlags & GA.NO_SELF) {
			if (checker && checker === this) return false;
		}

		if (gaFlags & GA.NO_UNSCHEDULED && !this.InParty) {
			if (this.Modified[IE.IE_AVATARREMOVAL]) return false;
			const gameTime = this.services.gameTime ?? game?.gameTime ?? s.gameTime;
			if (!s.schedule(this, gameTime, true, game?.time)) return false;
		}

		if (gaFlags & GA.NO_HIDDEN) {
			if (s.isInvisibleTo(this, checker)) return false;
		}

		if (gaFlags & GA.NO_ALLY) {
			if (this.InParty) return false;
			if (this.Modified[IE.IE_EA] <= IE.EA_GOODCUTOFF) return false;
		}

		if (gaFlags & GA.NO_ENEMY) {
			if (!this.InParty && this.Modified[IE.IE_EA] >= IE.EA_EVILCUTOFF) return false;
		}

		if (gaFlags & GA.NO_NEUTRAL) {
			if (this.Modified[IE.IE_EA] > IE.EA_GOODCUTOFF && this.Modified[IE.IE_EA] < IE.EA_EVILCUTOFF)
				return false;
		}

		switch (gaFlags & GA.ACTION) {
			case GA.PICK:
				if (this.Modified[IE.IE_STATE_ID] & IE.STATE_CANTSTEAL) return false;
				break;
			case GA.TALK: {
				// can't talk to dead
				if (this.Modified[IE.IE_STATE_ID] & (IE.STATE_CANTLISTEN ^ IE.STATE_SLEEP)) return false;
				// can't talk to hostile
				if (this.Modified[IE.IE_EA] >= IE.EA_EVILCUTOFF) return false;
				// neither to bats and birds
				if (s.circleSize === 0) return false;
				break;
			}
			default:
				break;
		}

		if (gaFlags & GA.NO_DEAD) {
			if (this.InternalFlags & IF.REALLYDIED) return false;
			if (this.Modified[IE.IE_STATE_ID] & IE.STATE_DEAD) return false;
		}

		if (gaFlags & GA.SELECT) {
			if (this.UnselectableTimer) return false;
			if (s.immobile(this)) return false;
			if (this.Modified[IE.IE_STATE_ID] & (IE.STATE_MINDLESS ^ IE.STATE_CHARMED)) return false;
			// charmed actors are only selectable if they were charmed by the party
			if (
				this.Modified[IE.IE_STATE_ID] & IE.STATE_CHARMED &&
				this.Modified[IE.IE_EA] === IE.EA_CHARMEDPC
			)
				return false;
			if (this.Modified[IE.IE_STATE_ID] & IE.STATE_BERSERK) {
				if (this.Modified[IE.IE_CHECKFORBERSERK]) return false;
			}
		}

		if (gaFlags & GA.ONLY_BUMPABLE) {
			if (combatCounter) return false; // game->CombatCounter
			if (this.getStat(IE.IE_EA) >= IE.EA_EVILCUTOFF) return false;
			// Skip sitting patrons
			const anim = this.getStat(IE.IE_ANIMATION_ID);
			if (anim >= 0x4000 && anim <= 0x4112) return false;
			if (s.isInMovingStance(this)) return false;
		}

		if (gaFlags & GA.CAN_BUMP) {
			if (combatCounter) return false; // game->CombatCounter
			if (!(this.getStat(IE.IE_EA) <= IE.EA_CONTROLLABLE || this.getStat(IE.IE_NPCBUMP)))
				return false;
		}

		if (gaFlags & GA.BIGBAD) {
			const animID = this.Modified[IE.IE_ANIMATION_ID];
			// accept only a subset of ranges 0x1200-0x12FF and 0x1400-0x1FFF
			if (animID < 0x1200 || (animID >= 0x1300 && animID < 0x1400)) return false;
			if (animID >= 0x2000) return false;
			if ((animID & 0xf00) !== 0x200 || (animID & 0xf) >= 9) return false;
		}

		return true;
	}

	/** Port addition (FISTDEATH-1): whether a stunning blow puts this creature to sleep and not to death. */
	#canBeKnockedOut() {
		if (this.getStat(IE.IE_GENERAL) === IE.GEN_UNDEAD) return false;
		const s = this.svc();
		// elven progeny never sleeps under the third edition (FXOpcodes.cpp:2211–2215)
		const race = this.getStat(IE.IE_RACE);
		if (s.third && (race === 2 || race === 3)) return false;
		const sleep = s.resolveEffect?.({ name: "State:Helpless", opcode: -1 }) ?? -1;
		return !["Protection:Opcode", "Protection:Opcode2"].some((name) => {
			const ward = s.resolveEffect?.({ name, opcode: -1 }) ?? -1;
			return ward >= 0 && this.fxqueue?.hasEffectWithParam(ward, sleep);
		});
	}

	/** SetBaseHP (Actor.cpp:1142–1145). */
	setBaseHP(hp) {
		this.BaseStats[IE.IE_HITPOINTS] = hp;
	}

	/**
	 * ConvertDamageType (Actor.cpp:4767–4819) — an ITM extended-header damage
	 * type (0–9) → the damage bits used for the AC-modifier and DamageInfoMap
	 * lookups. Types 6/7/8 pick the *worse* of two types by comparing the
	 * target's resistances (a faithful quirk); 4 becomes PIERCINGMISSILE under
	 * 3ed, MISSILE otherwise; 2 and unknown default to CRUSHING.
	 */
	convertDamageType(headerDmgType) {
		const s = this.svc();
		const getResistance = (dmgType) => {
			const info = s.damageInfo?.()?.get(dmgType);
			return info ? this.getSafeStat(info.resistStat) | 0 : 0;
		};
		let dmgType = DAMAGE.DAMAGE_CRUSHING;
		switch (headerDmgType) {
			case 1:
				dmgType = DAMAGE.DAMAGE_PIERCING;
				break;
			case 3:
				dmgType = DAMAGE.DAMAGE_SLASHING;
				break;
			case 4:
				dmgType = s.third ? DAMAGE.DAMAGE_PIERCINGMISSILE : DAMAGE.DAMAGE_MISSILE;
				break;
			case 5:
				dmgType = DAMAGE.DAMAGE_STUNNING;
				break;
			case 6:
				if (getResistance(DAMAGE.DAMAGE_CRUSHING) > getResistance(DAMAGE.DAMAGE_PIERCING))
					dmgType = DAMAGE.DAMAGE_PIERCING;
				break;
			case 7:
				dmgType = DAMAGE.DAMAGE_SLASHING;
				if (getResistance(DAMAGE.DAMAGE_SLASHING) > getResistance(DAMAGE.DAMAGE_PIERCING))
					dmgType = DAMAGE.DAMAGE_PIERCING;
				break;
			case 8:
				if (getResistance(DAMAGE.DAMAGE_CRUSHING) > getResistance(DAMAGE.DAMAGE_SLASHING))
					dmgType = DAMAGE.DAMAGE_SLASHING;
				break;
			case 9:
				dmgType = DAMAGE.DAMAGE_CRUSHINGMISSILE;
				break;
			default:
				break; // crushing, the default (Actor.cpp:4813)
		}
		return dmgType;
	}

	/**
	 * GetDefense (Actor.cpp:7259–7358) — the armor class for one incoming damage
	 * type. Order: per-damage-type AC modifier stat → single/sword-shield weapon
	 * style bonuses → the AC total (BYPASS strips armor+shield, or just
	 * deflection under ReverseToHit) → attacker-invisibility (backstab strips the
	 * dex bonus; 3ed checks uncanny dodge) → self-invisibility (+4) → PST dead
	 * truce / negative-token → the target's BonusAgainstCreature.
	 *
	 * BG2 has ReverseToHit=1 (gemrb.ini:146, round-308 dig) so the deflection
	 * branch is the live one. Weapon style/proficiency (GetStars/
	 * GetWeaponStyleBonus), dual-wielding and invisibility ride injected seams;
	 * the dead-truce/negative-token block is PST-only (feature-gated off).
	 */
	getDefense(headerDamageType, wflags = 0, attacker = null) {
		const s = this.svc();
		// Actor.cpp:7261–7280 — `int defense += ieDword GetStat` wraps to a signed int
		// (Actor.h:447 stat_t), so a negative stored modifier lowers defense.
		let defense = 0;
		switch (this.convertDamageType(headerDamageType)) {
			case DAMAGE.DAMAGE_CRUSHING:
				defense = (defense + this.getStat(IE.IE_ACCRUSHINGMOD)) | 0;
				break;
			case DAMAGE.DAMAGE_PIERCING:
				defense = (defense + this.getStat(IE.IE_ACPIERCINGMOD)) | 0;
				break;
			case DAMAGE.DAMAGE_SLASHING:
				defense = (defense + this.getStat(IE.IE_ACSLASHINGMOD)) | 0;
				break;
			case DAMAGE.DAMAGE_MISSILE:
				defense = (defense + this.getStat(IE.IE_ACMISSILEMOD)) | 0;
				break;
			case DAMAGE.DAMAGE_PIERCINGMISSILE:
			case DAMAGE.DAMAGE_CRUSHINGMISSILE:
				if (s.third) defense = (defense + this.getStat(IE.IE_ACMISSILEMOD)) | 0;
				break;
			default:
				break; // stunning etc. — "What about stunning ?" (upstream comment)
		}

		// single-weapon / sword-and-shield style AC bonuses
		if (!s.isDualWielding?.(this)) {
			const header = s.getWeapon?.(this, false);
			if (header && header.AttackType === ITEM_AT.MELEE) {
				if (!s.usedWeaponPresent?.(this)) {
					const stars = s.getStars?.(this, IE.IE_PROFICIENCYSINGLEWEAPON) ?? 0;
					defense += s.getWeaponStyleBonus?.(WS.SingleWeapon, stars, WSB.ACBase) ?? 0;
				} else if (this.convertDamageType(headerDamageType) === DAMAGE.DAMAGE_MISSILE) {
					const stars = s.getStars?.(this, IE.IE_PROFICIENCYSWORDANDSHIELD) ?? 0;
					defense += s.getWeaponStyleBonus?.(WS.SwordAndShield, stars, WSB.ACMissile) ?? 0;
				}
			}
		}

		if (wflags & WEAPON.BYPASS) {
			if (s.isReverseToHit?.(this) ?? s.hasFeature?.(GFFlags.REVERSE_TOHIT)) {
				// deflection stores the armor value in AD&D
				defense = this.AC.GetTotal() - this.AC.GetDeflectionBonus() + defense;
			} else {
				defense += this.AC.GetTotal() - this.AC.GetArmorBonus() - this.AC.GetShieldBonus();
			}
		} else if (s.isReverseToHit?.(this) ?? s.hasFeature?.(GFFlags.REVERSE_TOHIT)) {
			defense = this.AC.GetTotal() + defense;
		} else {
			defense += this.AC.GetTotal();
		}

		if (!attacker) return defense;

		// attacker invisible: lose the dex bonus unless uncanny dodge (3ed) / on a
		// melee backstab (2ed)
		if (s.isInvisibleTo?.(attacker, this, 3)) {
			if (s.third) {
				if ((this.getStat(IE.IE_UNCANNY_DODGE) & 0x100) === 0)
					defense -= this.AC.GetDexterityBonus();
			} else if (wflags & WEAPON.MELEE && attacker.getStat(IE.IE_BACKSTABDAMAGEMULTIPLIER) > 1) {
				defense -= this.AC.GetDexterityBonus();
			}
		}

		// self invisible (improved invisibility; 2ed only). Port deviation (rule 25; INVISAC-1):
		// Actor.cpp:7336–7339 adds 4, but a lower armour class is the better one, so the invisible
		// were easier to hit. The game's text says attacks on them "suffer a -4 penalty".
		if (!s.third && s.isInvisibleTo?.(this, attacker, 3)) {
			const reverse = s.isReverseToHit?.(this) ?? s.hasFeature?.(GFFlags.REVERSE_TOHIT);
			defense += reverse ? -4 : 4;
		}

		// PST dead truce + negative token bonuses (feature-gated off on BG2).
		// Actor.cpp:7341–7356 — both ask with a null Sender: CheckVariable(nullptr, …) and
		// GameScript::PartyHasItem(nullptr, {NTOKEN}); the port also passed itself as the
		// item argument, so the seam could never answer (r1702 S2).
		if (s.pstflags) {
			if (
				attacker.getStat(IE.IE_GENERAL) === IE.GEN_UNDEAD &&
				s.checkVariable?.(null, "Dead_Truce", "GLOBAL")
			)
				defense += 4;
			const race = attacker.getStat(IE.IE_RACE);
			if (race >= 53 && race <= 55 && s.partyHasItem?.("NTOKEN")) defense += 3;
		}

		const acvRef = s.resolveEffect?.({ name: "ACVsCreatureType", opcode: -1 }) ?? -1;
		defense -= this.fxqueue?.bonusAgainstCreature(acvRef, attacker) ?? 0;
		return defense;
	}

	/** Die — injected hook (the full Die method is a later slice). */
	/** Die (Actor.cpp:5651–5791) — the death event: flags/stance/triggers/XP/rep.
	 * The STATE_DEAD bit itself lands later in CheckOnDeath (Actor.cpp:5877),
	 * once the dying animation/action clears. services.die stays as the sim override. */
	die(killer, giveXP = true) {
		// Actor.cpp:5653–5655 — the once-only guard comes FIRST, before anything else
		// (the sim `services.die` override must not bypass it)
		if (this.InternalFlags & IF.REALLYDIED) return; // can die only once
		if (this.services.die) return this.services.die(this, killer, giveXP);
		// Port addition (mechanics/runtime/logging.md): the death, for the combat category.
		logData(
			LogLevel.COMBAT,
			"Actor",
			{
				actor: this.getScriptName(),
				killer: killer?.getScriptName?.() ?? null,
				area: this.area?.getScriptName?.() ?? null,
			},
			"{} died (killer: {})",
			this.getScriptName(),
			killer?.getScriptName?.() ?? "none",
		);
		const game = this.services.game;
		const s = this.svc();
		// can't simply set Selected to false, game has its own little list
		game?.selectActor?.(this, false, 0 /* SELECT_NORMAL */);
		this.services.displaymsg?.displayConstantStringName(HCStrings.Death, GUIColors.WHITE, this); // Actor.cpp:5661
		const found = this.verbalConstant(
			Verbal.Die,
			this.services.gameData?.getVBData?.("SPECIAL_COUNT") ?? 0,
		);
		// Port deviation (rule 25; DEATHSOUND-1): Actor.cpp:5663 asks `if (found)`, so a creature without words of its own, as
		// most monsters are, died in silence. Hits (:4159), war cries (:3813) and selection (:3798) ask for none found.
		if (!found) {
			const sound = { ref: "" };
			this.getSoundFromFile(sound, Verbal.Die);
			// Play(sound, Spatial, Monster, Pos) (Actor.cpp:5666)
			this.services.playSound?.(sound.ref, this.Pos, AudioPreset.SPATIAL, SFXChannel.MONSTER);
		}
		// remove poison, hold, casterhold, stun and its icon
		const cure = (name, p1, p2) => {
			const fx = this.fxqueue?.createEffect?.(
				{ name, opcode: -1 },
				p1,
				p2,
				FX_DURATION.INSTANT_PERMANENT,
			);
			if (fx) this.services.applyEffect?.(fx, this, this);
		};
		cure("Cure:Poison", 0, 0);
		cure("Cure:Hold", 0, 0);
		cure("Cure:CasterHold", 0, 100);
		cure("Cure:Stun", 0, 0);
		cure("Icon:Remove", 0, 37);
		// clearing the search map here means it's not blocked during death animations
		this.area?.clearSearchMapFor?.(this);
		// JUSTDIED will be removed after the first script check
		this.InternalFlags |= IF.REALLYDIED | IF.JUSTDIED;
		this.InternalFlags &= ~IF.IDLE; // remove IDLE so the actor gets a chance to die properly
		// core->GetDictionary().Get("Gore", 0) (Actor.cpp:5702)
		// Port addition (ANIMLOOK-1): some creatures, dragons for one, never burst
		const gore =
			(this.getAnimationFile()?.look?.bursts ?? true) &&
			(interfaceGetDictionary().get("Gore") ?? 0);
		if (this.lastDamageType & DAMAGE.DAMAGE_CHUNKING && gore) {
			chunkActor(this);
		} else if (this.getStance() !== IE_ANI.DIE) {
			this.setStance(IE_ANI.DIE);
			// Port addition (rule 25; FALLSOUND-1): upstream's bodies fall in silence
			const falls = this.getAnimationFile()?.fall ?? [];
			if (falls.length)
				this.playAtPicture(falls[RAND(0, falls.length - 1)], "fall", SFXChannel.HITS);
		}
		this.BaseStats[IE.IE_GENERAL] = IE.GEN_DEAD;
		this.addTrigger(new TriggerEntry(TRIGGER.die));
		this.sendDiedTrigger();
		if (s.pstflags && this === game?.getPC?.(0, false)) {
			this.addTrigger(new TriggerEntry(TRIGGER.namelessbitthedust));
		}
		let k = killer;
		if (!k) {
			k = this.area?.getActorByGlobalID?.(this.objects.LastHitter) ?? null;
		}
		if (k) k.objects.LastKilled = this.getGlobalID();
		const act = k?.Type === ScriptableType.ST_ACTOR ? k : null;
		let killerPC = false;
		if (act) {
			// the original only sends the trigger if the killer is ok
			if (!(act.getStat(IE.IE_STATE_ID) & (IE.STATE_DEAD | IE.STATE_PETRIFIED | IE.STATE_FROZEN))) {
				act.addTrigger(new TriggerEntry(TRIGGER.killed, this.getGlobalID()));
				if (act.shouldModifyMorale()) act.newBase(IE.IE_MORALE, 3, MOD_TYPE.ADDITIVE);
			}
			killerPC = act.InParty > 0;
		}
		if (this.InParty) {
			if (this.area) {
				this.sendTriggerToAll(
					new TriggerEntry(TRIGGER.partymemberdied, this.getGlobalID()),
					GA.NO_SELF | GA.NO_ENEMY,
				);
			}
			game?.partyMemberDied?.(this);
			this.svc().autopause?.(AUTOPAUSE.DEAD, this);
		}
		const gaveXP = this.processKillXP(act, giveXP);
		if (gaveXP && act && act.getStat(IE.IE_EA) <= IE.EA_CONTROLLABLE && !s.inCutSceneMode?.()) {
			// adjust reputation if the corpse was an innocent, Flaming Fist or evil
			let repmod = 0;
			if (this.Modified[IE.IE_CLASS] === 155 /* CLASS_INNOCENT (Actor.cpp:57) */) {
				repmod = this.services.gameData?.getReputationMod?.(0) ?? 0;
			} else if (this.Modified[IE.IE_CLASS] === 156 /* CLASS_FLAMINGFIST (Actor.cpp:58) */) {
				repmod = this.services.gameData?.getReputationMod?.(3) ?? 0;
			}
			// ID_Alignment(this, AL_EVIL) — the low-nibble mask check (StatTriggerLinks.cpp)
			if ((this.Modified[IE.IE_ALIGNMENT] & 15) === ((IE.AL_EVIL ?? 3) & 15)) {
				repmod += this.services.gameData?.getReputationMod?.(7) ?? 0;
			}
			if (repmod) game?.setReputation?.((game.reputation ?? 0) + repmod);
		}
		this.releaseCurrentAction();
		this.clearPath?.(true);
		this.setModal(0 /* Modal::None */);
		if (this.InParty && killerPC) {
			this.updateOrCreateVariable(game?.locals, "PM_KILLED", 1); // Actor.cpp:5760
		}
		// EXTRACOUNT is updated at the moment of death (ToB challenge scripts)
		const sex = this.Modified[IE.IE_SEX];
		if (sex === 8 /* SEX_EXTRA */ || (sex >= 10 /* SEX_EXTRA2 */ && sex <= 18) /* SEX_MAXEXTRA */) {
			const varname = sex === 8 ? "EXTRACOUNT" : `EXTRACOUNT${2 + (sex - 10)}`;
			const value = this.area?.getLocal?.(varname, 0) ?? 0;
			// area->locals[varname] = value - 1 (Actor.cpp:5779). This wrote a plain property onto
			// the ieVarsMap, so the ToB challenge counters never went down
			if (value > 0 && this.area?.locals) this.area.locals.set(varname, value - 1);
		}
		// Actor.cpp:5784–5787 — a plot-critical creature has died (iwd2); the check sits at the
		// tail of Die(), after the EXTRACOUNT bookkeeping and before ImmediateEvent (wave-7 F9).
		if (this.third && this.BaseStats[IE.IE_MC_FLAGS] & IE.MC_PLOT_CRITICAL) {
			const gui = interfaceGetGuiScriptEngine(); // core->GetGUIScriptEngine()
			gui?.runFunction?.("GUIWORLD", "DeathWindowPlot", false);
		}
		// ensure that the scripts of the actor will run as soon as possible
		this.immediateEvent();
	}

	/** registerDefaultPCFs — wire the core PCFs (this slice). */
	registerDefaultPCFs() {
		this.registerPCF(IE.IE_HITPOINTS, pcf_hitpoint);
		this.registerPCF(IE.IE_MAXHITPOINTS, pcf_maxhitpoint);
		this.registerPCF(IE.IE_MINHITPOINTS, pcf_minhitpoint);
		this.registerPCF(IE.IE_STR, pcf_stat_str);
		this.registerPCF(IE.IE_DEX, pcf_stat_dex);
		this.registerPCF(IE.IE_CON, pcf_stat_con);
		this.registerPCF(IE.IE_INT, pcf_stat_int);
		this.registerPCF(IE.IE_WIS, pcf_stat_wis);
		this.registerPCF(IE.IE_CHR, pcf_stat_cha);
		this.registerPCF(IE.IE_MORALE, pcf_morale);
		this.registerPCF(IE.IE_MORALEBREAK, pcf_morale_break);
		this.registerPCF(IE.IE_CLASS, pcf_class);
		// the rest of post_change_functions (Actor.cpp:1528–1561), by PCF_NAMES slot
		for (const [stat, name] of Object.entries(PCF_NAMES)) {
			const fn = PCF_FUNCTIONS[name];
			if (fn) this.registerPCF(Number(stat), fn);
		}
		for (const [stat, callback] of levelChangePCFs) this.registerPCF(stat, callback);
	}

	/** GetDialog (Actor.cpp:6527–6544). Feedback carries the actor's short name. */
	getDialog(flags = 0, busy = () => {}) {
		if (!flags) return super.getDialog();
		if (this.getStat(IE.IE_EA) >= IE.EA_EVILCUTOFF) return "";
		if (this.InternalFlags & IF.NOINT && this.CurrentAction) {
			if (flags > GD_CHECK) busy(this.getShortName() || this.getLongName());
			return "";
		}
		return super.getDialog();
	}

	/** DialogInterrupt (Actor.cpp:4138–4152). Speech rides the presentation seam. */
	dialogInterrupt(play) {
		if (this.getStat(IE.IE_MC_FLAGS) & IE.MC_NO_TALK) return;
		if (this.getStat(IE.IE_EA) >= IE.EA_EVILCUTOFF) play("hostile");
		else if (this.TalkCount && this.getVerbalConstant(Verbal.Dialog) !== -1)
			play("dialog"); // :4147
		else play("initialMeet");
	}

	/** GetShortName (Actor.h:677) — the tooltip/short name. The TLK strref from
	 * the CRE resolves through the host's prefetched string cache (getString). */
	getShortName() {
		return this.ShortName || this.services.getString?.(this.ShortStrRef) || "";
	}
	getLongName() {
		return this.LongName || this.services.getString?.(this.LongStrRef) || this.getScriptName();
	}
	/** GetDefaultName (Actor.h:687–690) — verified, unit-tested (actor-verify.test.js). */
	getDefaultName() {
		return this.TalkCount ? this.getLongName() : this.getShortName();
	}
	hasMovementInProgress() {
		return super.hasMovementInProgress();
	}
	/** dump (Actor.cpp:5042–5107) — debug dump logged at DEBUG and returned.
	 * Marked port addition: the format keeps every field but drops fmt's width
	 * padding (debug text only, no behavioral consumer beyond GameControl's
	 * ActorDump.Stats). `print=false` suppresses the log for capture.
	 * — verified, unit-tested (actor-verify.test.js). */
	dump(print = true) {
		const hex = (value) => `0x${(value >>> 0).toString(16)}`;
		const lines = [
			`Debugdump of Actor ${this.getName()} (${this.getShortName()}, ${this.getDefaultName()}):`,
			`Scripts:${this.Scripts.map((script) => ` ${script?.getName?.() ?? "<none>"}`).join("")}`,
			`Area:       ${this.AreaName} ${this.Pos} Dest: ${this.Destination}`,
			`Dialog:     ${this.Dialog}    TalkCount:  ${this.TalkCount}`,
			`Global ID:  ${this.getGlobalID()}   PartySlot: ${this.InParty}`,
			`Script name: ${String(this.scriptName).padEnd(32)}    Current action: ${this.CurrentAction?.actionID ?? -1}    Total: ${this.actionQueue.length}`,
			`Int. Flags: ${hex(this.InternalFlags)}    MC Flags: ${hex(this.Modified[IE.IE_MC_FLAGS])}`,
			`State: ${hex(this.BaseStats[IE.IE_STATE_ID])}     current state: ${hex(this.Modified[IE.IE_STATE_ID])}`,
			`Allegiance: ${this.BaseStats[IE.IE_EA]}   current allegiance: ${this.Modified[IE.IE_EA]}`,
			`Class:      ${this.BaseStats[IE.IE_CLASS]}   current class: ${this.Modified[IE.IE_CLASS]}    Kit: ${this.Modified[IE.IE_KIT]} (base: ${this.BaseStats[IE.IE_KIT]})`,
			`Race:       ${this.BaseStats[IE.IE_RACE]}   current race: ${this.Modified[IE.IE_RACE]}`,
			`Gender:     ${this.BaseStats[IE.IE_SEX]}   current gender: ${this.Modified[IE.IE_SEX]}`,
			`Specifics:  ${this.BaseStats[IE.IE_SPECIFIC]}   current specifics: ${this.Modified[IE.IE_SPECIFIC]}`,
			`Alignment:  ${hex(this.BaseStats[IE.IE_ALIGNMENT])}   current alignment: ${hex(this.Modified[IE.IE_ALIGNMENT])}`,
			`Morale:     ${this.BaseStats[IE.IE_MORALE]}   current morale: ${this.Modified[IE.IE_MORALE]}`,
			`Moralebreak: ${this.Modified[IE.IE_MORALEBREAK]}   Morale recovery: ${this.Modified[IE.IE_MORALERECOVERYTIME]}`,
			`Visualrange: ${this.Modified[IE.IE_VISUALRANGE]} (Explorer: ${this.Modified[IE.IE_EXPLORE]})`,
			`Fatigue: ${this.BaseStats[IE.IE_FATIGUE]}   Luck: ${this.Modified[IE.IE_LUCK] | 0}   Intoxication: ${this.BaseStats[IE.IE_INTOXICATION]}`,
			`Movement rate: ${this.BaseStats[IE.IE_MOVEMENTRATE]} (current: ${this.Modified[IE.IE_MOVEMENTRATE]})`,
			"",
			`Levels (average: ${this.getXPLevel(true)}):`,
		];
		const classNames = [
			"FIGHTER",
			"MAGE",
			"THIEF",
			"BARBARIAN",
			"BARD",
			"CLERIC",
			"DRUID",
			"MONK",
			"PALADIN",
			"RANGER",
			"SORCERER",
			"SHAMAN",
			"CLASS13",
		];
		if (this.services.hasFeature?.(GFFlags.LEVELSLOT_PER_CLASS)) {
			classNames[1] = "WIZARD";
			classNames[2] = "ROGUE";
		}
		let levelLine = "";
		for (let i = 0; i < classNames.length; i++) {
			const level = this.getClassLevel(i);
			if (level) levelLine += `${classNames[i]}: ${level}    `;
		}
		lines.push(
			levelLine,
			`current HP: ${this.BaseStats[IE.IE_HITPOINTS]}`,
			`Mod[IE_ANIMATION_ID]: ${hex(this.Modified[IE.IE_ANIMATION_ID])} ResRef: ${this.anims?.ResRefBase ?? "unknown"} Stance: ${this.getStance()}`,
			`TURNUNDEADLEVEL: ${this.BaseStats[IE.IE_TURNUNDEADLEVEL]} current: ${this.Modified[IE.IE_TURNUNDEADLEVEL]}`,
			"Colors:   ",
		);
		const colorCount = this.services.hasFeature?.(GFFlags.ONE_BYTE_ANIMID)
			? this.Modified[IE.IE_COLORCOUNT]
			: 7;
		for (let i = 0; i < colorCount; i++)
			lines[lines.length - 1] += `   ${this.Modified[IE.IE_COLORS + i]}`;
		lines.push(
			`WaitCounter: ${this.getWait()}`,
			`LastTarget: ${this.objects.LastTarget} ${this.getActorNameByID(this.objects.LastTarget)}    `,
			`LastSpellTarget: ${this.objects.LastSpellTarget} ${this.getActorNameByID(this.objects.LastSpellTarget)}`,
			`LastTalked: ${this.objects.LastTalker} ${this.getActorNameByID(this.objects.LastTalker)}`,
		);
		let buffer = `${lines.join("\n")}\n${this.inventory.dump(false)}${this.spellbook.dump(false)}`;
		buffer += this.fxqueue?.dump?.(false) ?? "";
		if (print) Log(LogLevel.DEBUG, "Actor", "{}", buffer);
		return buffer;
	}

	/** AddAnimation (Actor.cpp:2323–2340) — verified, unit-tested (r1864-actor-tail-2.test.js). */
	addAnimation(resource, gradient, height, flags) {
		const sca = this.services.gameData?.getScriptedAnimation?.(resource, false);
		if (!sca) return;
		// Port deviation (rule 25; BODYMIDDLE-1): a record that follows the height knows its own distance
		if (!(sca.SequenceFlags & IE_VVC.HEIGHT)) sca.ZOffset = height;
		if (flags & 1 /* AA_PLAYONCE */) sca.playOnce?.();
		if (flags & 2 /* AA_BLEND */) sca.setBlend?.(); // pst anims need this?
		if (gradient !== -1) sca.setPalette?.(gradient, 4);
		this.addVVCell(sca);
	}

	/** AddEffects (Actor.cpp:2705–2721) — verified, unit-tested (r1548-actor-xp-effects-cluster.test.js). */
	addEffects(fx) {
		const first = !(this.InternalFlags & IF.INITIALIZED); // initialize base stats
		const prev = this.resetStats(first);
		fx.setOwner?.(this);
		fx.addAllEffects?.(this, this.Pos);
		this.spellStates = new Array(this.spellStatesSize).fill(0);
		// also clear the spell bonuses just given, they will be recalculated below again
		const book = this.spellbook ?? this.services.spellbook;
		book?.clearBonus?.();
		this.refreshEffects(first, prev);
	}

	/** AddExperience (Actor.cpp:8215–8251) — verified, unit-tested (r1548-actor-xp-effects-cluster.test.js). */
	addExperience(exp, combat) {
		let bonus = this.services.getWisdomBonus?.(0, this.Modified[IE.IE_WIS]) ?? 0;
		const adjustmentPercent =
			this.services.gameData?.getDifficultyMod?.(1, this.svc().gameDifficulty) ?? 0;
		// the "Suppress Extra Difficulty Damage" also switches off the XP bonus
		if (combat && (!this.svc().noExtraDifficultyDmg || adjustmentPercent < 0)) {
			bonus += adjustmentPercent;
		}
		bonus += this.getFavoredPenalties();
		let xpStat = IE.IE_XP;
		// decide which particular XP stat to add to (only for TNO's switchable classes)
		const game = this.services.game;
		if (this.svc().pstflags && this === game?.getPC(0, false)) {
			// rule only applies to the protagonist
			switch (this.BaseStats[IE.IE_CLASS]) {
				case 4:
					xpStat = IE.IE_XP_THIEF;
					break;
				case 1:
					xpStat = IE.IE_XP_MAGE;
					break;
				case 2:
				default: // just in case the character was modified
					break;
			}
		}
		// Actor.cpp:8244 `exp = ((exp * (100 + bonus)) / 100) + BaseStats[xpStat];` — `exp` is an
		// `int` parameter (`Actor.h:825`), so the *product* is 32-bit and wraps before the division
		// (rule 26: `Math.imul`), the division truncates toward zero, and the sum narrows back to
		// `int` for the cap test. JS's exact product diverges once one award passes 21 447 483 XP
		// at +100 % (demonstrated: exp 1e9 at +0 % is 12 157 521 upstream, 1e9 here — EXP30-2).
		let e = (Math.trunc(Math.imul(exp, 100 + bonus) / 100) + this.BaseStats[xpStat]) | 0;
		const classID = this.getActiveClass() - 1;
		const xpCap = this.services.xpCap ?? [];
		const classcount = this.services.classcount ?? 0;
		if (classID < classcount && xpCap[classID] > 0 && e > xpCap[classID]) {
			e = xpCap[classID];
		}
		this.setBase(xpStat, e);
	}

	/** AddVVCell (Actor.cpp:9354–9368) — verified, unit-tested (actor-verify.test.js). */
	addVVCell(vvc) {
		vvc.setPos?.(this.Pos);
		this.vfxDict ??= new Map();
		const key = vvc.ResName ?? "";
		if (!this.vfxDict.has(key)) this.vfxDict.set(key, []);
		this.vfxDict.get(key).push(vvc);
		// std::multiset::insert lands at the UPPER bound: equal keys are appended
		// after the existing equal run (insertion order preserved among ties).
		this.vfxQueue ??= [];
		let lo = 0;
		let hi = this.vfxQueue.length;
		while (lo < hi) {
			const mid = (lo + hi) >>> 1;
			if (vvcSort(vvc, this.vfxQueue[mid])) hi = mid;
			else lo = mid + 1;
		}
		this.vfxQueue.splice(lo, 0, vvc);
	}

	/**
	 * Port addition (rule 25; SOUNDFRAME-1): plays a sound of the movement that has just begun, at the picture that the
	 * file of the animation names. One can wait; a new movement brings its own.
	 */
	playAtPicture(sound, slot, channel) {
		const frame = this.getAnimationFile()?.frames?.get(`${slot}:${sound.toLowerCase()}`) ?? 0;
		if (frame) this.lateSound = { sound, channel, frame, stance: this.getStance() };
		else this.services.playSound?.(sound, this.Pos, AudioPreset.SPATIAL, channel);
	}

	#makeLateSound(stance, animation) {
		const { sound, channel, frame, stance: begun } = this.lateSound;
		if (stance === begun && animation) {
			// a shorter movement makes it with its last picture
			const last = animation.getFrameCount() - 1;
			if (animation.getCurrentFrameIndex() < Math.min(frame, last)) return;
		}
		this.lateSound = null;
		// a blow that was broken off makes none, but whoever dies does reach the ground
		if (stance === begun || begun === IE_ANI.DIE)
			this.services.playSound?.(sound, this.Pos, AudioPreset.SPATIAL, channel);
	}

	/** AdvanceAnimations (Actor.cpp:8442–8513) — verified, unit-tested (r1572-actor-advanceanimations.test.js). */
	advanceAnimations() {
		const anims = this.getAnims?.();
		if (!anims) return false;
		anims.pulseRGBModifiers?.();
		this.clearCurrentStanceAnims();
		const stanceID = this.getStance?.();
		const face = this.getNextFace?.();
		const stanceAnim = anims.getAnimation?.(stanceID, face);
		if (!stanceAnim) return false;
		const shadows = anims.getShadowAnimation?.(stanceID, face);
		const partCount = anims.getTotalPartCount?.() ?? 0;
		const zOrder = anims.getZOrder?.(face);
		// display current frames in the right order
		this.currentStance ??= { anim: [], shadow: [] };
		for (let part = 0; part < partCount; part++) {
			const partnum = zOrder ? zOrder[part] : part;
			const anim = stanceAnim[partnum];
			if (anim)
				this.currentStance.anim.push({ first: anim, palette: anims.getPartPalette?.(partnum) });
			if (shadows) {
				const shadowAnim = shadows[partnum];
				if (shadowAnim)
					this.currentStance.shadow.push({
						first: shadowAnim,
						palette: anims.getShadowPalette?.(),
					});
			}
		}
		const first = this.currentStance.anim[0]?.first;
		const firstShadow = this.currentStance.shadow[0]?.first ?? null;
		// advance first (main) animation by one frame (in sync)
		if (this.immobile()) {
			// update animation, continue last-displayed frame
			first?.lastFrame?.();
			firstShadow?.lastFrame?.();
		} else {
			// update animation, maybe advance a frame (if enough time has passed)
			first?.nextFrame?.();
			firstShadow?.nextFrame?.();
		}
		if (this.lateSound) this.#makeLateSound(stanceID, first);
		// update all other animation parts, in sync with the first part
		for (let i = 1; i < this.currentStance.anim.length; i++) {
			this.currentStance.anim[i].first?.getSyncedNextFrame?.(first);
		}
		for (let i = 1; i < this.currentStance.shadow.length; i++) {
			this.currentStance.shadow[i].first?.getSyncedNextFrame?.(firstShadow);
		}
		return true;
	}

	/** ApplyClab (Actor.cpp:816–828) — verified, unit-tested (r1549-actor-kit-cluster.test.js). */
	applyClab(clab, max, remove, diff = 0) {
		if (clab && !isStar(clab) && max) {
			// ApplyKit passes a bool to the C++ int parameter: true is remove-only.
			const mode = Number(remove);
			if (mode !== 2) applyClabInternal(this, clab, max, true, diff);
			if (mode !== 1) applyClabInternal(this, clab, max, false, 0);
		}
	}

	/** ApplyClab2MC (Actor.cpp:736–762) — verified, unit-tested (actor-verify.test.js). */
	applyClab2MC(clab, diff, remove, kitclass) {
		let msk = 1;
		const dualClassed = this.isDualClassed();
		const classcount = this.services.classcount ?? 0;
		for (let i = 1; i < classcount && msk <= this.multiclass; i++) {
			if (!(this.multiclass & msk)) {
				msk += msk;
				continue;
			}
			const max = this.getLevelInClass(i);
			// don't apply/remove the old kit clab if the kit is disabled
			if (i === kitclass && !this.isKitInactive()) {
				// in case of dc reactivation, we already removed the clabs on activation of new class
				// so we shouldn't do it again as some of the effects could be permanent (oozemaster)
				if (dualClassed) this.applyClab(clab, max, 2, 0);
				else this.applyClab(clab, max, remove, diff);
			} else {
				this.applyClab((this.services.class2kits ?? [])[i]?.clab, max, remove, diff);
			}
			msk += msk;
		}
	}

	/** ApplyExtraSettings (Actor.cpp:6265–6275) — verified, unit-tested (actor-hphead.test.js); featSpells wired from mdfeats.2da in boot (Actor.cpp:1870–1876). */
	applyExtraSettings() {
		if (!this.PCStats) return;
		const featSpells = this.services.featSpells ?? [];
		for (let mf = 0; mf < featSpells.length; mf++) {
			if (featSpells[mf] && !isStar(featSpells[mf])) {
				if (this.PCStats.ExtraSettings?.[mf]) {
					this.services.applySpell?.(featSpells[mf], this, this, this.PCStats.ExtraSettings[mf]);
				}
			}
		}
	}

	/** ApplyFeats (Actor.cpp:6253–6263) — verified, unit-tested (actor-feats.test.js). */
	applyFeats() {
		const gui = interfaceGetGuiScriptEngine(); // core->GetGUIScriptEngine()
		if (!gui) {
			Log(LogLevel.ERROR, "Actor", "ApplyFeats: no GUI script engine");
			return;
		}
		// apply scripted feats
		// RunFunction(module, fn, args, report): the id is the script's one argument. The port
		// had passed it bare, where the parameter list goes, so it never arrived (CHU-94).
		if (this.InParty) gui.runFunction?.("LUCommon", "ApplyFeats", [this.InParty], true);
		else gui.runFunction?.("LUCommon", "ApplyFeats", [this.getGlobalID()], true);
	}

	/** ApplyKit (Actor.cpp:764–814) — verified, unit-tested (r1549-actor-kit-cluster.test.js; empty-clab ERROR log restored per rule 12). */
	applyKit(remove, baseclass = 0, diff = 0) {
		const kit = this.getStat(IE.IE_KIT);
		let kitclass = 0;
		const row = this.getKitIndex(kit, baseclass);
		let cls = this.getStat(IE.IE_CLASS);
		// iwd2 has support for multikit characters, so we have more work
		let clab = "";
		if (this.creVersion === CREVersion.V2_2) {
			// GetClabIWD2 (Actor.cpp:689–714): only kits belonging to this class override its CLAB.
			const entry = this.services.class2kits?.[baseclass];
			const match = this.services.getIWD2KitIndex?.(kit, baseclass, true) ?? -1;
			clab = entry?.clabs[entry.indices.indexOf(match)] ?? entry?.clab ?? "";
			cls = baseclass;
		} else if (row) {
			// bg2 kit abilities
			const r = this.services.getClab?.(row, kitclass) ?? { clab: "", kitclass: 0 };
			clab = r.clab;
			kitclass = r.kitclass;
			if (!clab) {
				Log(
					LogLevel.ERROR,
					"Actor",
					"ApplyKit: could not look up the requested kit ({}), skipping!",
					this.getStat(IE.IE_KIT),
				); // Actor.cpp:791–793 (rule 12)
				return false;
			}
		}
		// a negative level diff happens when dualclassing due to three level stats being used
		let d = diff;
		if (d < 0) d = 0;
		// multi class
		if (this.multiclass) {
			this.applyClab2MC(clab, d, remove, kitclass);
			return true;
		}
		// single class
		const classcount = this.services.classcount ?? 0;
		if (cls >= classcount) return false;
		const max = this.getLevelInClass(cls);
		// iwd2 has clabs for kits and classes in the same table
		if (kitclass === cls || this.creVersion === CREVersion.V2_2)
			this.applyClab(clab, max, remove, d);
		else this.applyClab((this.services.class2kits ?? [])[cls]?.clab, max, remove, d);
		return true;
	}

	/** ApplyModal (Actor.cpp:8102–8118) — verified, unit-tested (r1555-actor-modal-cluster.test.js). */
	applyModal(modalSpell) {
		const aoe = this.services.modalStates?.[this.Modal.State]?.aoe_spell ?? 0;
		if (aoe === 1) {
			interfaceApplySpellPoint(modalSpell, this.getCurrentArea(), this.Pos, this, 0); // core->ApplySpellPoint
		} else if (aoe === 2) {
			// target actors around us manually (iwd2 songs, no aoe projectile)
			if (!this.area) return;
			const neighbours =
				this.area.getAllActorsInRadius?.(
					this.Pos,
					GA.NO_LOS | GA.NO_DEAD | GA.NO_UNSCHEDULED,
					Math.trunc(this.getVisualRange() / 2),
				) ?? [];
			for (const neighbour of neighbours) {
				this.services.applySpell?.(modalSpell, neighbour, this, 0);
			}
		} else {
			this.services.applySpell?.(modalSpell, this, this, 0);
		}
	}

	/** AttackedBy (Actor.cpp:6673–6682) — verified, unit-tested (r1556-actor-visibility-cluster.test.js). */
	attackedBy(attacker, style = ATTACK_STYLE.DEFAULT) {
		// Port deviation (rule 25; ATTACKSTYLE-1): upstream sends no style, so AttackedBy(…, MELEE)
		// never matched (Actor.cpp:6675).
		this.addTrigger(new TriggerEntry(TRIGGER.attackedby, attacker.getGlobalID(), style));
		// Port deviation (rule 25; LASTATTACKER-1): Actor.cpp:6676 leaves out every attack by or on a
		// party member, so LastAttackerOf found nobody in a fight with the party.
		this.objects.LastAttacker = attacker.getGlobalID();
		if (this.InParty) this.svc().autopause?.(AUTOPAUSE.ATTACKED, this);
	}

	/** BAB2APR (Actor.cpp:6826–6848) — verified, unit-tested (r1546-actor-combat-bonus-cluster.test.js). */
	bAB2APR(pBAB, pBABDecrement, checkRapidShot) {
		let bab = pBAB;
		if (
			checkRapidShot &&
			this.hasSpellState(OpcodeParams.SS_RAPIDSHOT) &&
			this.weaponInfo[0].extHeader
		) {
			const attackTypeLowBits = this.weaponInfo[0].extHeader.AttackType & 0xff;
			if (attackTypeLowBits === ITEM_AT.BOW || attackTypeLowBits === ITEM_AT.PROJECTILE) {
				// rapid shot gives another attack; monk speedy handy work only for fists
				bab += this.BaseAttackBonusDecrement; // Actor.cpp:6833 = 5
			}
		}
		// C++ int division truncates toward zero (Actor.cpp:6840): with BAB 0 and a
		// decrement > 1 upstream gets APR 1, Math.floor would wrongly give 0
		let apr = Math.trunc((bab - 1) / pBABDecrement) + 1;
		// 5 is the real max, but not without dualwielding or effects
		if (apr > 4) apr = 4;
		// we double the value, since it is stored doubled in other games and effects rely on it
		return apr * 2;
	}

	/** CalculateSpeed (Actor.cpp:5371–5378) — RESDATA_INI games scale by the avatar, the rest
	 * by the movement rate. — verified, unit-tested (r1584-actor-calculatespeed.test.js). */
	calculateSpeed(feedback) {
		if (this.services.hasFeature?.(GFFlags.RESDATA_INI)) {
			return this.calculateSpeedFromINI(feedback);
		}
		return this.calculateSpeedFromRate(feedback);
	}

	/** CalculateSpeedFromINI (Actor.cpp:5398–5423) — verified, unit-tested (r1584-actor-calculatespeed.test.js). */
	calculateSpeedFromINI(feedback) {
		const encumbranceFactor = this.getEncumbranceFactor(feedback);
		let animid = this.BaseStats[IE.IE_ANIMATION_ID];
		if (this.services.hasFeature?.(GFFlags.ONE_BYTE_ANIMID)) animid &= 0xff;
		const avatar = this.services.getAvatarStruct?.(animid) ?? {};
		let newSpeed = 0;
		if (avatar.RunScale && this.getInternalFlag() & IF.RUNNING) newSpeed = avatar.RunScale;
		else if (avatar.WalkScale) newSpeed = avatar.WalkScale;
		// 3 pst animations don't have a walkscale set, but they're immobile, so the default of 0 is fine
		// the speeds are already inverted, so we need to increase them to slow down
		if (encumbranceFactor <= 2) newSpeed *= encumbranceFactor;
		else newSpeed = 0;
		return newSpeed;
	}

	/** CalculateSpeedFromRate (Actor.cpp:5381–5396) — verified, unit-tested (r1584-actor-calculatespeed.test.js). */
	calculateSpeedFromRate(feedback) {
		let movementRate = this.getStat(IE.IE_MOVEMENTRATE);
		const encumbranceFactor = this.getEncumbranceFactor(feedback);
		if (this.BaseStats[IE.IE_EA] > IE.EA_GOODCUTOFF && !this.third) {
			// cheating bastards (drow in ar2401 for example) — no encumbrance slowdown
		} else {
			movementRate = Math.floor(movementRate / encumbranceFactor);
		}
		if (movementRate) return Math.floor(1500 / movementRate);
		return 0;
	}

	/** ChangeSorcererType (Actor.cpp:1065–1094) — sorcerer-style book type.
	 * — verified, unit-tested (r1856-actor-unmentioned.test.js). */
	changeSorcererType(classIdx) {
		let sorcerer = 0;
		const classcount = this.services.classcount ?? 0;
		if (classIdx < classcount) {
			switch ((this.services.bookTypes ?? [])[classIdx]) {
				case 2:
					// arcane sorcerer-style
					if (this.third) sorcerer = 1 << (this.services.iwd2SPLTypes ?? [])[classIdx];
					else sorcerer = 1 << IE_SPELL_TYPE_WIZARD;
					break;
				case 3:
					// divine caster with sorc. style spells
					if (this.third) sorcerer = 1 << (this.services.iwd2SPLTypes ?? [])[classIdx];
					else sorcerer = 1 << IE_SPELL_TYPE_PRIEST;
					break;
				case 5:
					sorcerer = 1 << IE_IWD2_SPELL_SHAPE;
					break;
				default:
					break;
			}
		}
		const book = this.spellbook ?? this.services.spellbook;
		book?.setBookType?.(sorcerer);
	}

	/** ChargeItem (Actor.cpp:9998–10045) — verified, unit-tested (r1554-actor-chargeitem-cluster.test.js; invalid-item WARNING restored per rule 12). */
	chargeItem(slot, header, item, itm, silent, expend = true) {
		let creItem = item;
		let itemObj = itm;
		if (!itemObj) {
			creItem = this.inventory.getSlotItem(slot);
			if (!creItem) return;
			const gameData = this.services.gameData;
			const itemRef = creItem.ItemResRef;
			itemObj = gameData?.getItem(itemRef, true);
			// Port addition: return the reference this fallback acquired (Actor.cpp:10000–10005).
			if (itemObj) gameData.freeItem?.(itemObj, itemRef, false);
		}
		if (!itemObj) {
			Log(LogLevel.WARNING, "Actor", "Invalid quick slot item: {}!", creItem.ItemResRef); // Actor.cpp:10005–10007 (rule 12)
			return; // quick item slot contains invalid item resref
		}
		if (this.isSelected?.()) this.services.setEventFlag?.(8 /* EventFlags.ACTION */);
		if (!silent) {
			let stance = this.services.gameData?.getItemAnimation?.(creItem.ItemResRef) ?? 0;
			if (!stance) stance = this.AttackStance;
			if (stance !== 0xff) {
				this.setStance(stance);
				// play only one cycle of animations
				const anims = this.getAnims?.();
				if (anims) {
					anims.nextStanceID = IE_ANI.READY;
					anims.autoSwitchOnEnd = true;
				}
			}
		}
		const chg = itemObj.useCharge?.(creItem.Usages, header, expend) ?? 0;
		// ChargeItem (Actor.cpp:10031–10044): CHG_BREAK=1 sounds then removes the
		// item (upstream falls through to CHG_NOSOUND=2); CHG_DAY=3 keeps it.
		switch (chg) {
			case CHG.DAY:
				break;
			case CHG.BREAK:
				if (!silent)
					this.services.playDefaultSound?.(9 /* DS_ITEM_GONE (defsounds.h:26) */, SFXChannel.GUI); // Actor.cpp:10036
				this.inventory.breakItemSlot?.(slot);
				break;
			case CHG.NOSOUND: // remove item
				this.inventory.breakItemSlot?.(slot);
				break;
			default: // don't do anything
				break;
		}
	}

	/** CheckCleave (Actor.cpp:4261–4276) — verified, unit-tested (r1585-actor-cleave-stance.test.js). */
	checkCleave() {
		let cleave = this.getFeat(Feat.Cleave);
		// feat level 1 only enables one cleave per round
		if (cleave === 1 && this.fxqueue.hasEffect?.(this.services.fxCleaveRef)) cleave = 0;
		if (cleave) {
			const fx = this.fxqueue.createEffect?.(
				this.services.fxCleaveRef,
				(this.attackcount ?? 0) + 1,
				0,
				FX_DURATION.INSTANT_LIMITED,
			);
			if (fx) {
				fx.Duration = coreTime(this).round_sec;
				this.services.applyEffect?.(fx, this, this);
			}
		}
	}

	/** CheckOnDeath (Actor.cpp:5826–5960): the death pass — the loot drop (with the
	 * Difficulty::Core+ disintegration sweep), the "let him die first" holds, the kaputz /
	 * global death variables and the KILL_CNT counters, then true when the actor is spent.
	 * Actor.cpp:5905–5914 — `${scriptName}_DEAD` goes through `ieVariable`'s 32-character
	 * buffer: an over-long name is logged (ERROR, "Actor") and the key truncated, never
	 * written under a key upstream would not produce (`deathVariable`, :7639–7651).
	 * — verified, unit-tested (r1553-actor-checkondeath.test.js, wave17-s3-stats.test.js). */
	checkOnDeath() {
		if (this.InternalFlags & IF.CLEANUP) return true;
		// drop loot ASAP, in case scripts will DestroySelf the actor before we can clean up
		const game = this.services.game;
		const disintegrated = this.LastDamageType & DAMAGE.DAMAGE_DISINTEGRATE;
		if (this.InternalFlags & IF.JUSTDIED && !(this.InternalFlags & IF.DUMPED)) {
			// disintegration destroys normal items if difficulty level is high enough
			// Difficulty::Core = 3 (Actor.h:101–109: Default/Easy/Normal/Core/Hard/…);
			// default gameDifficulty = Difficulty::Core (Actor.cpp:103)
			if (disintegrated && this.svc().gameDifficulty > Difficulty.Core) {
				// Inventory.h:80 — DESTRUCTIBLE is 0x20; 0x40 (until r1325) was EQUIPPED
				this.inventory.destroyItem?.("", IE_INV_ITEM.DESTRUCTIBLE, ~0);
			}
			// drop everything remaining, but ignore TNO, as he needs to keep his gear
			if (
				game?.protagonistMode !== 0 /* ProtagonistMode::No */ ||
				!variableEquals(this.getScriptName(), game?.getPC(0, false)?.getScriptName())
			) {
				this.dropItem("", 0);
			}
			this.InternalFlags |= IF.DUMPED;
			this.clearCurrentStanceAnims();
		}
		if (
			this.InternalFlags & IF.JUSTDIED ||
			this.CurrentAction ||
			this.getNextAction() ||
			this.getStance?.() === IE_ANI.DIE
		) {
			return false; // actor is currently dying, let him die first
		}
		if (!(this.InternalFlags & IF.REALLYDIED)) return false;
		// don't mess with the already deceased
		if (this.BaseStats[IE.IE_STATE_ID] & IE.STATE_DEAD) {
			// delayed cleanup of chunked actors
			if (
				this.LastDamageType & DAMAGE.DAMAGE_CHUNKING &&
				this.Timers.removalTime < (game?.gameTime ?? 0)
			)
				return true;
			return false;
		}
		// don't destroy actors currently in a dialog
		const gc = this.services.gameControl;
		if (gc?.dialogHandler?.inDialog?.(this)) return false;
		this.clearActions();
		// missed the opportunity of Died()
		this.InternalFlags &= ~IF.JUSTDIED;
		// remove all effects that are not 'permanent after death' here (type 9)
		this.setBaseBit(IE.IE_STATE_ID, IE.STATE_DEAD, true);
		// death variables are updated at the moment of death in the original
		if (this.services.hasFeature?.(GFFlags.HAS_KAPUTZ)) {
			const format = this.AppearanceFlags & 0x40 /* APP_ADDKILL (Actor.h:202) */ ? "KILL_{}" : "{}";
			if (this.AppearanceFlags & 0x20 /* APP_DEATHTYPE (:201) */)
				this.incrementDeathVariable(game.kaputz, format, this.KillVar);
			if (this.AppearanceFlags & 0x80 /* APP_FACTION (:203) */)
				this.incrementDeathVariable(
					game.kaputz,
					format,
					getVarName(this, "faction", this.BaseStats[IE.IE_FACTION]),
				);
			if (this.AppearanceFlags & 0x100 /* APP_TEAM (:204) */)
				this.incrementDeathVariable(
					game.kaputz,
					format,
					getVarName(this, "team", this.BaseStats[IE.IE_TEAM]),
				);
			if (this.AppearanceFlags & 16 /* APP_DEATHVAR */)
				this.incrementDeathVariable(game.kaputz, "{}_DEAD", this.getScriptName());
		} else {
			this.updateOrCreateVariable(game.locals, this.KillVar, 1); // always set to 1, not beyond
			this.incrementDeathVariable(game.locals, this.getDeathVarFormat(), this.getScriptName());
		}
		this.incrementDeathVariable(game.locals, "{}", this.IncKillVar);
		if (this.getScriptName() && this.SetDeathVar) {
			// Actor.cpp:5905–5914 — `ieVariable varname; varname.Format("{}_DEAD", scriptName)`
			// logs the over-long-name ERROR and keeps the truncated 32-char key
			// (CString.h:156–165). This was the third unguarded site of the family.
			const varname = this.deathVariable(`${this.getScriptName()}_DEAD`);
			this.updateOrCreateVariable(game.locals, varname, 1);
			this.incrementDeathVariable(game.locals, "{}_KILL_CNT", this.getScriptName());
		}
		if (this.IncKillCount) {
			// racial dead count
			const race = this.services.loadSymbol?.("race");
			if (race != null && race !== -1)
				this.incrementDeathVariable(
					game.locals,
					"KILL_{}_CNT",
					race.getValue?.(this.Modified[IE.IE_RACE]),
				);
		}
		// death counters for PST: APP_GOOD, APP_LAW, APP_LADY, APP_MURDER
		const CounterNames = ["GOOD", "LAW", "LADY", "MURDER"];
		// APP_GOOD 0x400, doubling through LAW/LADY/MURDER (Actor.h:206–209); the APP_* values
		// in this block were wrong until r1325 (ADDKILL 8, DEATHTYPE 4, FACTION 1, TEAM 2, GOOD 32)
		let j = 0x400;
		for (let i = 0; i < (this.DeathCounters?.length ?? 0); i++) {
			if (this.AppearanceFlags & j)
				this.incrementOrCreateVariable(game.locals, CounterNames[i], this.DeathCounters[i]);
			j += j;
		}
		if (disintegrated) return true;
		// party actors are never removed
		if (this.persistent()) {
			// hide the corpse artificially
			this.deadArea = this.AreaName;
			return false;
		}
		const time = game?.gameTime ?? 0;
		if (!this.svc().pstflags && this.Modified[IE.IE_MC_FLAGS] & IE.MC_REMOVE_CORPSE) {
			this.Timers.removalTime = time;
			return true;
		}
		if (this.Modified[IE.IE_MC_FLAGS] & IE.MC_KEEP_CORPSE) return false;
		this.Timers.removalTime = (time + coreTime(this).day_size) >>> 0; // Actor.cpp:5951 ieDword wrap, keep corpse around for a day
		// if chunked death, don't return true either, so delayed effects and scripts have more time
		if (this.LastDamageType & DAMAGE.DAMAGE_CHUNKING) {
			this.Timers.removalTime = (time + 2 * (this.services.defaultTicksPerSec ?? 15)) >>> 0; // Actor.cpp:5955
			return false;
		}
		return false;
	}

	/** CheckPuppet (Actor.cpp:2641–2671) — verified, unit-tested (r1551-actor-misc-cluster.test.js). */
	checkPuppet(puppet, type) {
		if (!puppet) return;
		if (puppet.Modified[IE.IE_STATE_ID] & IE.STATE_DEAD) return;
		switch (type) {
			case 1:
				this.Modified[IE.IE_STATE_ID] |= this.svc().stateInvisible;
				// also set the improved invisibility flag where available
				if (!this.svc().pstflags) this.Modified[IE.IE_STATE_ID] |= IE.STATE_INVIS2;
				break;
			case 2:
				if (this.InterruptCasting) {
					// dispel the projected image if there is any
					puppet.destroySelf();
					return;
				}
				this.Modified[IE.IE_HELD] = 1;
				this.addPortraitIcon(PI.PROJIMAGE);
				this.Modified[IE.IE_STATE_ID] |= IE.STATE_HELPLESS;
				break;
			case 3:
				// port addition: a simulacrum leaves its caster free. Upstream has no case for it
				// (fx_puppet_marker sets the type, FXOpcodes.cpp:6957) and logs an error every refresh.
				break;
			default:
				Log(LogLevel.ERROR, "Actor", "Unknown puppet type: {}!", type); // Actor.cpp:2665
				break;
		}
		this.Modified[IE.IE_PUPPETTYPE] = type;
		this.Modified[IE.IE_PUPPETID] = puppet.getGlobalID();
	}

	/** CheckSpellDisruption (Actor.cpp:4182–4238) — verified, unit-tested (r1547-actor-gethit-cluster.test.js). */
	checkSpellDisruption(damage) {
		if (!this.objects.LastSpellTarget && this.objects.LastTargetPos.isInvalid()) {
			// not casting, nothing to do
			return false;
		}
		const spellRef = this.SpellResRef;
		const spl = this.services.getSpell?.(spellRef, true);
		if (!spl) return false;
		const spellLevel = spl.SpellLevel | 0; // Actor.cpp:4191 — signed int
		this.services.freeSpell?.(spl, spellRef, false); // Actor.cpp:4192
		const roll = this.luckyRoll(1, 20, 0);
		if (this.services.hasFeature?.(GFFlags.SIMPLE_DISRUPTION)) {
			return roll < damage + spellLevel;
		} else if (this.services.hasFeature?.(GFFlags.HAS_EE_EFFECTS)) {
			const eeConcentration = this.services.gameData?.loadTable?.("concentr", true);
			if (!eeConcentration) return true;
			const checkMode = eeConcentration.queryFieldSigned("CHECK_MODE", "VALUE");
			const plainRoll = RAND(1, 20);
			switch (checkMode) {
				case 0:
					return true;
				case 1:
					return roll - 1 < spellLevel + damage;
				case 3:
					return roll - 1 < spellLevel + 15;
				case 2:
				case 4: {
					// int(Modified[IE_CON]) / 2 (Actor.cpp:4209,4213)
					const constitutionBonus = Math.trunc((this.Modified[IE.IE_CON] | 0) / 2) - 5;
					return plainRoll - 1 + constitutionBonus < spellLevel + (checkMode === 2 ? 15 : damage);
				}
				default:
					return true;
			}
		}
		if (!this.third) return true;
		// IWD2 concentration check
		let concentration = this.getSkill?.(IE.IE_CONCENTRATION) ?? 0;
		let bonus = 0;
		if (this.hasFeat(Feat.CombatCasting)) bonus += 4;
		if (this.getStat(IE.IE_SPECFLAGS) & IE.SPECF_DRIVEN) concentration += 10;
		// no spam for noncasters (CLASSMASK_GROUP_CASTERS 0x6ee)
		// ~Spell Disruption check (d20 + Concentration + Combat Casting bonus) …~ (:4230–4234):
		// three unset services (idClassMask, displayRollStringName, roll19) until 2026-11-20
		if (idClassMask(this, 0x6ee)) {
			this.services.displaymsg?.displayRollStringName(
				ieStrRef.ROLL19,
				GUIColors.LIGHTGREY,
				this,
				roll,
				concentration,
				bonus,
				damage,
				spellLevel,
			);
		}
		return roll + concentration + bonus <= 10 + damage + spellLevel;
	}

	/** CheckUsability (Actor.cpp:10241–10320) — verified, unit-tested (r1561-actor-checkusability.test.js). */
	checkUsability(item) {
		const itembits = [item.UsabilityBitmask, item.KitUsability];
		let kitignore = 0;
		const itemUse = this.services.gameData?.getItemUse?.() ?? [];
		for (let i = 0; i < itemUse.length; i++) {
			const itemvalue = itembits[itemUse[i].which];
			let stat = this.getStat(itemUse[i].stat);
			let mcol = itemUse[i].mcol;
			let noResolve = false;
			// if we have a kit, we just use its index for the lookup
			if (itemUse[i].stat === IE.IE_KIT) {
				if (this.creVersion !== CREVersion.V2_2) {
					if (this.isKitInactive?.()) continue;
					stat = this.getKitIndex(stat);
					mcol = 0xff;
				} else {
					// iwd2: the kit value IS usability; skip undesired kits
					stat &= ~kitignore;
					noResolve = true;
				}
			}
			if (!noResolve) {
				if (this.creVersion !== CREVersion.V2_2 && itemUse[i].stat === IE.IE_CLASS) {
					// account for inactive duals
					stat = this.getActiveClass();
				}
				if (this.creVersion === CREVersion.V2_2 && itemUse[i].stat === IE.IE_CLASS) {
					// in iwd2 any class mixin can enable the use, but the stat only holds the first class
					stat = this.getClassMask();
					// UMD only on wands/scrolls, only by bards/thieves (skilcost.2da restriction)
					if (
						(item.ItemType === IT_WAND || item.ItemType === IT_SCROLL) &&
						this.getSkill(IE.IE_MAGICDEVICE) > 0
					) {
						continue;
					}
					// check everyone else
					if (stat & ~itemvalue) {
						if (this.Modified[IE.IE_KIT] === 0) continue;
					} else {
						return HCStrings.CantUseItem;
					}
					// classes checked out, but we're kitted; ignore kits from "unusable" classes
					for (let j = 0; j < ISCLASSES; j++) {
						if (this.Modified[iwd2LevelStats[j]] === 0) continue;
						const cls = (this.services.classesiwd2 ?? [])[j];
						if ((1 << (cls - 1)) & ~itemvalue) continue;
						for (const kit of (this.services.class2kits ?? [])[cls]?.ids ?? []) kitignore |= kit;
					}
					continue;
				}
				stat =
					this.services.resolveTableValue?.(itemUse[i].table, stat, mcol, itemUse[i].vcol) ?? stat;
			}
			if (stat & itemvalue) return HCStrings.CantUseItem;
		}
		return HCStrings.count;
	}

	/** CheckWeaponQuickSlot (Actor.cpp:6142–6175) — verified, unit-tested (r1544-actor-dualwield-cluster.test.js). */
	checkWeaponQuickSlot(which) {
		if (!this.PCStats) return;
		const Inv = this.inventory.constructor;
		let empty = false;
		// if current quickweaponslot doesn't contain an item, reset it to fist
		const slot = this.PCStats.QuickWeaponSlots[which];
		const header = this.PCStats.QuickWeaponHeaders[which];
		if (this.inventory.isSlotEmpty(slot) || header === 0xffff) {
			// a quiver just went dry, falling back to fist
			empty = true;
		} else if (this.services.querySlotEffects?.(slot) === SLOT_EFFECT.MISSILE) {
			// if current quickweaponslot contains ammo, and bow not found, reset
			const gameData = this.services.gameData;
			const itemRef = this.inventory.getSlotItem(slot)?.ItemResRef;
			const itm = itemRef ? gameData?.getItem(itemRef, true) : null;
			if (!itm) {
				Log(
					LogLevel.DEBUG,
					"Actor",
					"CheckWeaponQuickSlot: missing ammunition '{}' in slot {}",
					itemRef ?? "",
					slot,
				);
				empty = true;
			} else {
				try {
					const ability = itm.getExtHeader?.(header);
					if (ability) {
						const weaponslot = this.inventory.findTypedRangedWeapon?.(ability.ProjectileQualifier);
						empty = weaponslot === Inv.getFistSlot();
					} else {
						Log(
							LogLevel.DEBUG,
							"Actor",
							"CheckWeaponQuickSlot: '{}' has no ammunition header {}",
							itemRef,
							header,
						);
						empty = true;
					}
				} finally {
					gameData.freeItem?.(itm, itemRef, false); // Actor.cpp:6169
				}
			}
		}
		if (empty) this.setupQuickSlot(16 + which, Inv.getFistSlot(), 0); // ACT_WEAPON1 + which
	}

	/** ClearCurrentStanceAnims (Actor.cpp:10107–10111) — verified, unit-tested (r1587-actor-copyself-modalcheck.test.js). */
	clearCurrentStanceAnims() {
		this.currentStance ??= { anim: [], shadow: [] };
		this.currentStance.anim = [];
		this.currentStance.shadow = [];
	}

	/** CommandActor (Actor.cpp:3821–3853) — verified, unit-tested (r1583-actor-command-idle.test.js).
	 * `clearPath` defaults to true (`Actor.h:730`), so a one-argument call stops the walk in
	 * progress: the action-bar cast/use/talk and ConsolidatedLoot seams passed one argument and
	 * left the character sliding to its old destination (found-issues PF-2, r2091). */
	commandActor(action, clearPath = true) {
		this.clearActions(); // stop what you were doing
		if (clearPath) this.clearPath(true);
		this.addAction(action); // now do this new thing
		// pst uses a slider in lieu of buttons, so the frequency value is off by 1
		const freq = (this.svc().commandSndFreq ?? 0) + (this.svc().pstflags ? 1 : 0);
		switch (freq) {
			case 1:
				return;
			case 2:
				if (this.playedCommandSound) return;
				this.playedCommandSound = true;
				// upstream falls through to case 3's PST check
				if (this.svc().pstflags && RAND(1, 100) > 50) return;
				break;
			case 3:
				// PST has 4 states and rare sounds
				if (this.svc().pstflags && RAND(1, 100) > 50) return;
				break;
			case 4:
				if (this.svc().pstflags && RAND(1, 100) > 80) return;
				break;
			default:
				break;
		}
		if (this.services.getFirstSelectedPC?.(false) === this) {
			// bg2 uses up the traditional space for rare select sound slots for more command sounds
			const numCommands = this.services.gameData?.getVBData?.("COMMAND_COUNT") ?? 0;
			this.verbalConstant(Verbal.Command, numCommands, DSF.CIRCLE);
		}
	}

	/** CopyPortrait (Actor.cpp:6518–6525) — verified, unit-tested (gui-partyreform.test.js). */
	copyPortrait(which) {
		const portrait = which ? this.SmallPortrait : this.LargePortrait;
		// `ResRef("none")` compares caseless (ie_types.h, fixed-size strnicmp): the shipped CREs
		// spell it "None", so the `=== "none"` this replaces never fired (SL39-F4 re-measure).
		if (resRefEquals(portrait, "none")) return null; // skip our fallback
		const im = portrait && this.services.gameData?.services.getImageMgr?.(portrait);
		return im?.getSprite2D?.() ?? null;
	}

	/** CopySelf (Actor.cpp:10738–10794) — verified, unit-tested (r1587-actor-copyself-modalcheck.test.js). */
	copySelf(mislead, effects = true) {
		// a real Actor with its own by-value inventory (Actor.h:477), not a bare prototype
		// object: Object.create left the copy without an inventory, effect queue or stats
		const newActor = this.services.createActor?.() ?? new this.constructor(this.services);
		if (!newActor.inventory && this.inventory) {
			newActor.inventory = new this.inventory.constructor(this.services);
			newActor.inventory.setInventoryType(this.inventory.InventoryType);
			newActor.inventory.setOwner(newActor);
		}
		newActor.setName(this.getShortName(), 0);
		newActor.setName(this.getName?.() ?? "", 1);
		newActor.setScriptName?.("COPY");
		newActor.creVersion = this.creVersion;
		newActor.BaseStats = statArray(MAX_STATS, this.BaseStats);
		// illusions aren't worth any xp and don't explore
		newActor.BaseStats[IE.IE_XPVALUE] = 0;
		newActor.BaseStats[IE.IE_EXPLORE] = 0;
		// IF_INITIALIZED shouldn't be set here, yet
		newActor.setMCFlag(IE.MC_EXPORTABLE, BitOp.NAND);
		// adjust EA
		if (newActor.BaseStats[IE.IE_EA] <= IE.EA_GOODCUTOFF) newActor.BaseStats[IE.IE_EA] = IE.EA_ALLY;
		else if (newActor.BaseStats[IE.IE_EA] >= IE.EA_EVILCUTOFF)
			newActor.BaseStats[IE.IE_EA] = IE.EA_ENEMY;
		else newActor.BaseStats[IE.IE_EA] = IE.EA_NEUTRAL;
		// the creature importer does this too
		newActor.Modified = statArray(MAX_STATS, newActor.BaseStats);
		// copy the inventory, but only if it is not the Mislead illusion
		if (mislead) {
			// these need to be called too to have a valid inventory
			newActor.inventory.setSlotCount?.(this.inventory.getSlotCount?.());
		} else {
			newActor.inventory.copyFrom?.(this);
			// a PCStatsStruct copy (make_unique<PCStatsStruct>(*PCStats)): keep the class and
			// copy the arrays, so the copy's quick slots don't alias the original's
			if (this.PCStats) newActor.PCStats = structuredCloneWithProto(this.PCStats);
		}
		// copy the spellbook, if any
		if (!mislead) {
			const book = newActor.spellbook ?? this.services.spellbook;
			book?.copyFrom?.(this);
		}
		newActor.createDerivedStats();
		this.getCurrentArea()?.addActor(newActor, true);
		newActor.setPosition?.(this.Pos, true);
		newActor.setOrientation?.(this.getOrientation(), false);
		newActor.setStance?.(IE_ANI.READY);
		// copy the running effects
		if (effects) newActor.addEffects(this.fxqueue.copyFor(newActor.fxqueue));
		return newActor;
	}

	/** CreateDerivedStats (Actor.cpp:10660–10721) — verified, unit-tested (r1866-actor-derived-quickslots.test.js). */
	createDerivedStats() {
		this.resetMC();
		if (this.third) this.createDerivedStatsIWD2();
		else this.createDerivedStatsBG();
		// check for HoF upgrade
		const game = this.services.game;
		if (
			!this.InParty &&
			game?.hofMode &&
			!(this.BaseStats[IE.IE_MC_FLAGS] & (IE.MC_HOF_UPGRADED | IE.MC_NO_NIGHTMARE_MODS))
		) {
			this.BaseStats[IE.IE_MC_FLAGS] |= IE.MC_HOF_UPGRADED;
			// our summons get less of an hp boost
			if (this.BaseStats[IE.IE_EA] <= IE.EA_CONTROLLABLE) {
				this.BaseStats[IE.IE_MAXHITPOINTS] = 2 * this.BaseStats[IE.IE_MAXHITPOINTS] + 20;
				this.BaseStats[IE.IE_HITPOINTS] = 2 * this.BaseStats[IE.IE_HITPOINTS] + 20;
			} else {
				this.BaseStats[IE.IE_MAXHITPOINTS] = 3 * this.BaseStats[IE.IE_MAXHITPOINTS] + 80;
				this.BaseStats[IE.IE_HITPOINTS] = 3 * this.BaseStats[IE.IE_HITPOINTS] + 80;
			}
			if (this.third) {
				this.BaseStats[IE.IE_CR] += 10;
				this.BaseStats[IE.IE_STR] += 10;
				this.BaseStats[IE.IE_DEX] += 10;
				this.BaseStats[IE.IE_CON] += 10;
				this.BaseStats[IE.IE_INT] += 10;
				this.BaseStats[IE.IE_WIS] += 10;
				this.BaseStats[IE.IE_CHR] += 10;
				for (let i = 0; i < ISCLASSES; i++) {
					const level = this.getClassLevel(i);
					if (!level) continue;
					this.BaseStats[iwd2LevelStats[i]] += 12;
				}
				this.BaseStats[IE.IE_SPECFLAGS] |= IE.SPECF_DRIVEN;
			} else {
				this.BaseStats[IE.IE_NUMBEROFATTACKS] += 2; // 1 more APR
				this.ToHit.HandleFxBonus(5, true);
				if (this.BaseStats[IE.IE_XPVALUE])
					this.BaseStats[IE.IE_XPVALUE] = 2 * this.BaseStats[IE.IE_XPVALUE] + 1000;
				if (this.BaseStats[IE.IE_GOLD]) this.BaseStats[IE.IE_GOLD] += 75;
				if (this.BaseStats[IE.IE_LEVEL]) this.BaseStats[IE.IE_LEVEL] += 12;
				if (this.BaseStats[IE.IE_LEVEL2]) this.BaseStats[IE.IE_LEVEL2] += 12;
				if (this.BaseStats[IE.IE_LEVEL3]) this.BaseStats[IE.IE_LEVEL3] += 12;
				for (const savingThrow of SAVING_THROWS) this.BaseStats[savingThrow]--;
			}
		}
	}

	/** CreateDerivedStatsBG (Actor.cpp:10542–10608) — verified, unit-tested (derived-stats.test.js). */
	createDerivedStatsBG() {
		let turnundeadlevel = 0;
		const classid = this.BaseStats[IE.IE_CLASS];
		const defaultAC = this.services.gameData?.getMiscRule?.("DEFAULT_AC") ?? 10;
		// this works only for PC classes
		const classcount = this.services.classcount ?? 0;
		if (classid >= classcount) return;
		// recalculate all level based changes
		pcf_level(this, 0, 0);
		// barbarian immunity to backstab was hardcoded
		if (this.getBarbarianLevel()) this.BaseStats[IE.IE_DISABLEBACKSTAB] = 1;
		for (let i = 0; i < ISCLASSES; i++) {
			const cls = (this.services.classesiwd2 ?? [])[i];
			if (cls >= classcount) continue;
			const tl = (this.services.turnLevelOffset ?? [])[cls] ?? 0;
			if (!tl) continue;
			const adjustedTL = this.getClassLevel(i) + 1 - tl;
			// adding up turn undead levels, but this is probably moot
			if (adjustedTL > 0) turnundeadlevel += adjustedTL;
		}
		// Port deviation (KIT-2, AGENTS.md rule 25): Actor.cpp:10572–10592 always reads the THIEF
		// row. BG2:EE's backstab.2da also has SHADOWDANCER (one step less, as the kit's text says)
		// and STALKER, who has no thief level and got nothing. A kit's own row and level come first.
		const kitStat = this.BaseStats[IE.IE_KIT];
		const thiefLevel = this.getThiefLevel();
		const backstabKit = findBG2Kit(this.services.class2kits, kitStat);
		const readsTable = (thiefLevel || backstabKit) && kitStat !== KIT_SWASHBUCKLER;
		const tm = readsTable ? this.services.gameData?.loadTable?.("backstab", true) : null;
		const kitRow = backstabKit && tm ? tm.getRowIndex(backstabKit.name) : -1;
		const kitLevel = kitRow >= 0 ? this.getLevelInClass(backstabKit.classID) : 0;
		let backstabdamagemultiplier = thiefLevel || kitLevel;
		if (backstabdamagemultiplier) {
			// swashbucklers can't backstab, and have no row to say so
			if (kitStat === KIT_SWASHBUCKLER) {
				backstabdamagemultiplier = 1;
			} else {
				// `true` above keeps a missing table silent: the fallback is upstream's general rule
				// (bg2 backstab.2da version), not a fault. The assassin's extra steps are an effect
				// (SPCL332) applied later, past the cap.
				if (tm) {
					backstabdamagemultiplier = Math.min(backstabdamagemultiplier, tm.getColumnCount?.() ?? 0);
					backstabdamagemultiplier = tm.queryFieldUnsigned(
						Math.max(kitRow, 0),
						backstabdamagemultiplier,
					);
				} else {
					backstabdamagemultiplier = Math.floor((backstabdamagemultiplier + 7) / 4);
				}
				backstabdamagemultiplier = Math.min(backstabdamagemultiplier, 5);
			}
		}
		this.weapSlotCount = this.services.numWeaponSlots?.[this.getActiveClass()] ?? 0;
		this.reinitQuickSlots();
		// monk's level dictated ac and ac vs missiles bonus (apr bonus handled elsewhere)
		if ((this.services.isclass?.[7 /* ISMONK */] ?? 0) & (1 << classid)) {
			const level = this.getMonkLevel();
			this.AC?.SetNatural?.(defaultAC - (this.services.gameData?.getMonkBonus?.(1, level) ?? 0));
			this.BaseStats[IE.IE_ACMISSILEMOD] = -(this.services.gameData?.getMonkBonus?.(2, level) ?? 0);
		}
		this.BaseStats[IE.IE_TURNUNDEADLEVEL] = turnundeadlevel;
		this.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER] = backstabdamagemultiplier;
		this.BaseStats[IE.IE_LAYONHANDSAMOUNT] = this.getPaladinLevel() * 2;
	}

	/** CreateDerivedStatsIWD2 (Actor.cpp:10610–10644) — 3rd edition rules.
	 * — verified, unit-tested (r1856-actor-unmentioned.test.js). */
	createDerivedStatsIWD2() {
		const classid = this.BaseStats[IE.IE_CLASS];
		// this works only for PC classes
		const classcount = this.services.classcount ?? 0;
		if (classid >= classcount) return;
		// recalculate all level based changes
		pcf_level(this, 0, 0, classid);
		// iwd2 does have backstab.2da but it is both unused and with bad data
		let backstabdamagemultiplier = 0;
		const level = this.getThiefLevel();
		if (level) {
			// +1d6 for each odd level
			backstabdamagemultiplier = Math.floor((level + 1) / 2);
		}
		let turnundeadlevel = 0;
		for (let i = 0; i < ISCLASSES; i++) {
			const cls = (this.services.classesiwd2 ?? [])[i];
			if (cls >= classcount) continue;
			const tl = (this.services.turnLevelOffset ?? [])[cls] ?? 0;
			if (tl) {
				const adjustedTL = this.getClassLevel(i) + 1 - tl;
				if (adjustedTL > 0) turnundeadlevel += adjustedTL; // the levels add up (checked)
			}
		}
		this.BaseStats[IE.IE_TURNUNDEADLEVEL] = turnundeadlevel;
		this.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER] = backstabdamagemultiplier;
	}

	/** CreateStats (Actor.cpp:6562–6567) — verified, unit-tested (small-leaf-batch.test.js). */
	createStats() {
		if (!this.PCStats) this.PCStats = new PCStatsStruct(); // Actor.cpp:6562–6567
	}

	/** DestroySelf (Actor.cpp:5816–5824) — verified, unit-tested (actor-identity.test.js). */
	destroySelf() {
		this.InternalFlags |= IF.CLEANUP;
		this.Timers.removalTime = 0;
		// clear search map so that a new actor can immediately go there (via ChangeAnimationCore)
		if (this.area) this.area.clearSearchMapFor(this);
	}

	/** Disabled (Actor.cpp:10319–10336) — the strref an item-use restriction shows. Verified. */
	disabled(name, type) {
		let fx = this.fxqueue?.hasEffectWithResource?.(FX_CANT_USE_ITEM_REF, name);
		if (fx) return fx.Parameter1;
		fx = this.fxqueue?.hasEffectWithParam?.(FX_CANT_USE_ITEM_TYPE_REF, type);
		if (fx) return fx.Parameter1;
		fx = this.fxqueue?.hasEffectWithSource?.(FX_ITEM_USABILITY_REF, name);
		if (fx && fx.Parameter3 === 1) return fx.IsVariable;
		// `ieStrRef::INVALID` is `ieDword(-1)` (ie_types.h:35–100, ie_types.js:23): the three
		// arms above hand back `Parameter1`/`IsVariable` as the unsigned word they were parsed
		// from, so the fallback must be unsigned too or the caller's guard reads two spellings
		// of "no string" (INV-8, r2140).
		return ieStrRef.INVALID;
	}

	/** DisplayCombatFeedback (Actor.cpp:4621–4718) — verified, unit-tested (r1604-actor-scriptcheck-feedback.test.js; r1332 audit). ONSCREEN_TEXT overhead gets RED for party (cpp:4635–4641) and ieStrRef.DAMAGE; `damageInfo()` is the dmginfo.2da table (one Map seam, r1702 S1). */
	displayCombatFeedback(damage, resisted, damagetype, hitter) {
		// shortcircuit for disintegration, which wouldn't hit any of the below
		if (damage === 0 && resisted === 0) return;
		// TICKLOG-1: poison and disease say it once as long as nothing else is said
		const log = this.services.displaymsg;
		const show = () => this.showCombatFeedback(damage, resisted, damagetype, hitter);
		const ticks = hitter?.Type !== ScriptableType.ST_ACTOR || damagetype === DAMAGE.DAMAGE_POISON;
		if (ticks && log?.displayNews) log.displayNews(show);
		else show();
	}

	/** The lines of displayCombatFeedback. */
	showCombatFeedback(damage, resisted, damagetype, hitter) {
		// skip in dialogs to avoid Saradush spam in non-pausing ones
		if (this.services.gameControl?.inDialog?.()) return;
		// Scriptable::As<Actor>: only an actor can be a damager (Scriptable.h `Type`).
		const damager = hitter?.Type === ScriptableType.ST_ACTOR ? hitter : null;
		let detailed = false;
		let type_name = "unknown";
		if (this.services.hasStringReference?.(HCStrings.DamageDetail1)) {
			// how and iwd2
			// Interface.h `multimap<ieDword, DamageInfoStruct> damageInfo` — one seam, read
			// through the Map (r1702 S1: a second plain-object alias made Item's `.get()`
			// throw and left this reader and that one on different shapes).
			const info = this.services.damageInfo?.()?.get(damagetype) ?? null;
			if (info) type_name = this.services.getString?.(info.strref) ?? "unknown";
			detailed = true;
		}
		const tokens = this.services.getTokenDictionary?.() ?? new Map(); // core->GetTokenDictionary()
		if (damage > 0 && resisted !== DR_IMMUNE) {
			// Actor.cpp:4642
			logData(
				LogLevel.COMBAT,
				"Actor",
				{
					target: this.getScriptName(),
					hitter: hitter?.getScriptName?.() ?? null,
					damage,
					resisted,
					damagetype,
				},
				"{} {} damage taken.",
				damage,
				type_name,
			);
			if (this.services.hasFeedback?.(FT.STATES)) {
				if (detailed) {
					// 3 choices depending on resistance and boni
					tokens.set("TYPE", type_name);
					setTokenAsString(this, "AMOUNT", damage);
					let strref;
					if (resisted < 0) {
						// Takes <AMOUNT> <TYPE> damage from <DAMAGER> (<RESISTED> damage bonus)
						setTokenAsString(this, "RESISTED", Math.abs(resisted));
						strref = HCStrings.DamageDetail3;
					} else if (resisted > 0) {
						// Takes <AMOUNT> <TYPE> damage from <DAMAGER> (<RESISTED> damage resisted)
						setTokenAsString(this, "RESISTED", Math.abs(resisted));
						strref = HCStrings.DamageDetail2;
					} else {
						strref = HCStrings.DamageDetail1;
					}
					if (damager) tokens.set("DAMAGER", damager.getName?.() ?? "");
					else strref -= HCStrings.DamageDetail1 - HCStrings.Damage1; // variant without damager
					const text = damager ? "" : (this.services.getHCString?.(strref) ?? "");
					// Port deviation (rule 25; DAMAGE-AMOUNT-1): BG2:EE's strings.2da names the bare
					// "Damage Taken" for all three, so poison never said how much. The "(damage)" of
					// the bg1 branch below is added when the string has no amount of its own.
					if (text && !text.includes(String(damage)) && !text.includes("<AMOUNT>"))
						this.services.displaymsg?.displayStringName(
							`${text} (${damage})`,
							GUIColors.WHITE,
							this,
						);
					else this.services.displaymsg?.displayConstantStringName(strref, GUIColors.WHITE, this); // Actor.cpp:4671
				} else if (this.services.hasFeature?.(GFFlags.ONSCREEN_TEXT)) {
					// eeeh, no token (Damage: x) — party members get red overhead text (Actor.cpp:4673–4679)
					const color = this.InParty ? GUIColors.RED : GUIColors.WHITE;
					const text = `${this.services.getString?.(ieStrRef.DAMAGE) ?? "Damage"} ${damage}`;
					this.overHead.setText(
						text,
						true,
						true,
						this.services.displaymsg?.getColor?.(color) ?? ColorBlack,
					);
				} else if (!this.services.hasStringReference?.(HCStrings.Damage2) || !damager) {
					// bg1 and iwd, or any traps or self-infliction
					const msg = this.services.getHCString?.(HCStrings.Damage1) ?? "";
					// Actor.cpp:4686 — displaymsg->DisplayStringName(msg + dmg, WHITE, this)
					this.services.displaymsg?.displayStringName(`${msg} (${damage})`, GUIColors.WHITE, this);
				} else {
					// bg2: <DAMAGER> did <AMOUNT> damage to <DAMAGEE>
					tokens.set("DAMAGEE", this.getName?.() ?? "");
					tokens.set("DAMAGER", ""); // wipe so we can color it
					setTokenAsString(this, "AMOUNT", damage);
					this.services.displaymsg?.displayConstantStringName(
						HCStrings.Damage2,
						GUIColors.WHITE,
						hitter,
					); // Actor.cpp:4693
				}
			}
		} else if (resisted === DR_IMMUNE && damager) {
			// Actor.cpp:4696
			Log(
				LogLevel.COMBAT,
				"Actor",
				"is immune to damage type {} from {}.",
				type_name,
				damager.getName?.() ?? "",
			);
			if (detailed) {
				// <DAMAGEE> was immune to my <TYPE> damage
				tokens.set("DAMAGEE", this.getName?.() ?? "");
				tokens.set("TYPE", type_name);
				this.services.displaymsg?.displayConstantStringName(
					HCStrings.DamageImmunity,
					GUIColors.WHITE,
					hitter,
				); // Actor.cpp:4701,4706
			} else if (
				this.services.hasStringReference?.(HCStrings.DamageImmunity) &&
				this.services.hasStringReference?.(HCStrings.Damage1)
			) {
				// bg2: <DAMAGEE> was immune to my damage
				tokens.set("DAMAGEE", this.getName?.() ?? "");
				this.services.displaymsg?.displayConstantStringName(
					HCStrings.DamageImmunity,
					GUIColors.WHITE,
					hitter,
				); // Actor.cpp:4701,4706
			}
		} else if (resisted === DR_IMMUNE) {
			Log(LogLevel.COMBAT, "Actor", "is immune to damage type: {}.", type_name); // Actor.cpp:4709
		}
		// else: mirror image or stoneskin: no message
		// play hit sounds, for pst resdata contains the armor level
		const resdata = this.services.getResDataINI?.();
		this.playHitSound(resdata, damagetype, false);
	}

	/** DisplayHeadHPRatio (Actor.cpp:11637–11646) — verified, unit-tested (actor-hphead.test.js). */
	displayHeadHPRatio(showName = false) {
		if (!this.hasVisibleHP()) return;
		const hp = `${this.Modified[IE.IE_HITPOINTS]}/${this.Modified[IE.IE_MAXHITPOINTS]}`;
		if (showName) {
			this.overHead.setText(`${this.getName?.() ?? ""}\n${hp}`, true, false);
		} else {
			this.overHead.setText(hp, true, false);
		}
	}

	/** DisplayStringOrVerbalConstant (Actor.cpp:3623–3631) — verified, unit-tested (r1863-actor-tail.test.js). */
	displayStringOrVerbalConstant(str, vcStat, vcCount = 1) {
		// Actor.cpp:3625 DisplayMessage::GetStringReference(str); the `services` seam it read
		// was never set, so the string was never shown (CHU-98).
		const messages = interfaceGetDisplayMessage();
		// Port addition (ENGINELINES-1): a line from the game's own list is written as the other news of a
		// fight are, without asking for subtitles, and the hero says it too.
		if (messages?.SRefs?.fromGame.has(str)) {
			messages.displayConstantStringName(str, GUIColors.WHITE, this);
			this.verbalConstant(vcStat, vcCount);
			return;
		}
		const strref = messages?.getStringReference?.(str) ?? -1;
		if (strref != null && strref !== -1) {
			this.services.displayStringCore?.(this, strref, DSF.CONSOLE | DSF.CIRCLE);
		} else {
			this.verbalConstant(vcStat, vcCount);
		}
	}

	/**
	 * Draw (Actor.cpp:8732–8908): videocells under the actor, the ground circle or target
	 * reticle, mirror images and blur copies behind, the shadow, the actor (infravision
	 * tint at night outdoors), blur copies and mirror images in front, videocells over.
	 */
	draw(vp, baseTint, tint, flags) {
		// if an actor isn't visible, should we still draw video cells? assume not, for now
		if (
			!(this.InternalFlags & IF.VISIBLE) ||
			(this.deadArea && !resRefEquals(this.deadArea, this.AreaName))
		)
			return;
		// iwd has this flag saved in the creature
		if (this.Modified[IE.IE_AVATARREMOVAL]) return;
		if (!this.renderable) return; // PST:EE SetRenderable (PSTEE-16): animation and effects hidden
		if (!this.drawingRegion().intersectsRegion(vp)) return;
		// explored or visibilitymap (bird animations are visible in fog); 0 means opaque
		// Actor.cpp:8751 — `std::min<uint8_t>(Modified[IE_TRANSLUCENT], 255)` converts
		// both operands BEFORE comparing, so the stat truncates mod 256 and then clamps
		// (300 → 44 → alpha 211); a plain clamp made 300 invisible (RND-2).
		let trans = Math.min(this.Modified[IE.IE_TRANSLUCENT] & 0xff, 255);
		const State = this.Modified[IE.IE_STATE_ID];
		// Port addition (rule 25; ANIMLOOK-1): air elementals, mists and jellies; a creature's own value wins
		const look = this.getAnimationFile()?.look;
		if (look?.translucent && !trans) trans = 127;
		// adjust invisibility for enemies
		if (this.Modified[IE.IE_EA] > IE.EA_GOODCUTOFF && State & this.svc().stateInvisible)
			trans = 255;
		// Port deviation (rule 25; BLURTRAIL-1): upstream draws the figure and its three copies equally faint
		// (trans = 160, Actor.cpp:8758–8768), so that nobody can tell who stands there, or that he fades. The
		// figure stays readable here, and each copy is fainter than the one before.
		else {
			// Port deviation (rule 25; INVISPULSE-1): the invisible whom one may see pulse between 160 and 240
			// (FXOpcodes.cpp:1794–1809), where they cannot be seen, and stay so while the game is paused.
			if (State & (this.svc().stateInvisible | IE.STATE_INVIS2) && trans <= 240)
				trans = Math.trunc((trans * 5) / 8);
			if (State & IE.STATE_BLUR) trans = Math.max(trans, 80);
		}
		let t = new Color(tint.r, tint.g, tint.b, 255 - trans);
		// Port addition (ANIMLOOK-1): fire and celestials shine by themselves
		if (look?.lightSource) t = new Color(255, 255, 255, t.a);

		// videocells under the actor, not dithered (Actor.cpp:8772–8790)
		let vvcFlags = flags & (BlitFlags.STENCIL_MASK | BlitFlags.ALPHA_MOD);
		if (vvcFlags & BlitFlags.STENCIL_DITHER) {
			vvcFlags &= ~(BlitFlags.STENCIL_ALPHA | BlitFlags.STENCIL_DITHER);
			vvcFlags |= BlitFlags.STENCIL_BLUE;
		}
		const vfx = this.vfxQueue ?? [];
		let it = 0;
		for (; it < vfx.length; it++) {
			if (vfx[it].YOffset >= 0) break;
			vfx[it].draw?.(vp, baseTint, this.bodyMiddle(), vvcFlags);
		}

		const game = this.services.game;
		if (this.shouldDrawCircle()) {
			const gc = this.services.gameControl;
			// attacked, cast at, talked to
			if (game?.isTargeted?.(this.getGlobalID()) || gc?.dialogHandler?.getTarget?.() === this) {
				// Actor.cpp:8799 — the Movable overload (Actor.h DrawTargetReticle)
				gc?.drawTargetReticleForActor?.(this, new Point(this.Pos.x - vp.x, this.Pos.y - vp.y), 5);
			} else {
				this.drawCircle(vp.origin);
			}
		}

		if (!this.currentStance?.anim?.length) return; // something is wrong, ignore the rest

		let f = flags;
		if (this.AppearanceFlags & 2 /* APP_HALFTRANS */) f |= BlitFlags.HALFTRANS;
		if (look?.brightest) f |= BlitFlags.ONE_MINUS_DST; // Port addition (ANIMLOOK-1): a vampire's mist
		const drawPos = new Point(this.Pos.x - vp.x, this.Pos.y - vp.y - this.getElevation());
		const mirrors = this.Modified[IE.IE_MIRRORIMAGES];
		const area = this.getCurrentArea?.();
		const drawMirror = (i) => {
			const m = MirrorImageZOrder[i];
			if (m >= mirrors) return;
			const dir = MirrorImageLocation[m];
			const iPos = new Point(drawPos.x + 3 * OrientdX[dir], drawPos.y + 3 * OrientdY[dir]);
			const blocked =
				area?.getBlocked?.(new Point(iPos.x + vp.x, iPos.y + vp.y)) ?? PATH_MAP_FLAGS.PASSABLE;
			// (GetBlocked & (PASSABLE | ACTOR)) != IMPASSABLE
			if (
				(blocked & (PATH_MAP_FLAGS.PASSABLE | PATH_MAP_FLAGS.ACTOR)) !==
				PATH_MAP_FLAGS.IMPASSABLE
			) {
				this.drawActorSprite(iPos, f, this.currentStance.anim, t);
			}
		};
		// mirror images behind the actor
		for (let i = 0; i < 4; i++) drawMirror(i);
		// Actor.cpp:8850–8854
		const shadowTint = new Color(t.r, t.g, t.b, t.a ? 255 : 0);
		if (this.currentStance.shadow?.length)
			this.drawActorSprite(drawPos, f, this.currentStance.shadow, shadowTint);
		// infravision, independent of the light map and global light
		if (
			this.hasBodyHeat?.() &&
			game?.partyHasInfravision?.() &&
			!game.isDay?.() &&
			area &&
			area.AreaType & 1 /* AT_OUTDOOR */ &&
			!(area.AreaFlags & 8) /* AF_DREAM */
		) {
			// IWD2: infravision is white, not red
			t = this.services.hasFeature?.(GFFlags.RULES_3ED)
				? new Color(255, 255, 255, t.a)
				: new Color(255, 120, 120, t.a);
		}
		// the actor itself
		this.drawActorSprite(drawPos, f, this.currentStance.anim, t);
		// Actor.cpp:8873–8883 — all three copies follow the main sprite.
		if (State & IE.STATE_BLUR) {
			const step = this.getBlurStep();
			for (let i = 1; i <= 3; i++) {
				const pos = new Point(drawPos.x + i * step.x, drawPos.y + i * step.y);
				if (this.currentStance.shadow?.length)
					this.drawActorSprite(pos, f, this.currentStance.shadow, shadowTint);
				// Port deviation (BLURTRAIL-1): retain the approved fade on each copy.
				this.drawActorSprite(
					pos,
					f,
					this.currentStance.anim,
					new Color(t.r, t.g, t.b, Math.trunc((t.a * (4 - i)) / 5)),
				);
			}
		}
		// mirror images in front of the actor
		for (let i = 4; i < 8; i++) drawMirror(i);
		// videocells over the actor
		for (; it < vfx.length; it++) vfx[it].draw?.(vp, baseTint, this.bodyMiddle(), vvcFlags);
	}

	/** DrawActorSprite (Actor.cpp:8368–8392) — verified, unit-tested (actor-drawsprite.test.js). */
	drawActorSprite(p, flags, animParts, tint) {
		if (tint.a === 0) return;
		let f = flags;
		f |= BlitFlags.COLOR_MOD;
		if (tint.a < 255) f |= BlitFlags.ALPHA_MOD;
		for (const part of animParts ?? []) {
			const anim = part.first;
			const palette = part.second ?? part.palette;
			const currentFrame = anim?.currentFrame?.();
			if (currentFrame) {
				if (palette) palette.translucentShadowColor?.(CFGCache.translucentShadows);
				(this.services?.videoDriver ?? VideoDriver)?.blitGameSpriteWithPalette(
					currentFrame,
					palette,
					p,
					f,
					tint,
				);
			}
		}
	}

	/** DropItem (Actor.cpp:5982–5993) — verified, unit-tested (r1863-actor-tail.test.js). */
	dropItem(resrefOrSlot, flags) {
		if (this.inventory.dropItemAtLocation(resrefOrSlot, flags, this.area, this.Pos)) {
			this.reinitQuickSlots();
		}
	}

	/** FindOverlay (Actor.cpp:9346–9352) — verified, unit-tested (r1550-actor-vvc-cluster.test.js). */
	findOverlay(index) {
		if (index >= OVERLAY_COUNT) return null;
		// faster than hasvvccell: knows where to look; returns the vvc for manipulation
		const arr = this.getVVCCells(overrideVVC(this, index));
		return arr[0] ?? null;
	}

	/** Gemrb2IWD2Qslot (Actor.cpp:9173–9202) — verified, unit-tested (r1863-actor-tail.test.js). */
	gemrb2IWD2Qslot(actslot, slotindex) {
		const gemrb2iwd = [
			11, 12, 3, 71, 72, 73, 0, 0, 14, 80, 83, 82, 81, 10, 7, 8, 0, 0, 0, 0, 2, 15, 4, 9, 13, 5,
			119, 0, 0, 0, 0, 0,
		];
		let a = actslot;
		if (CFGCache.qSlotTranslation && slotindex > 2) {
			if (a === 100 /* ACT_NONE */) {
				// do nothing
			} else if (a >= 80 /* ACT_IWDQSONG */) {
				a = 110 + (a % 10); // quick songs
			} else if (a >= 70 /* ACT_IWDQSPEC */) {
				a = 90 + (a % 10); // quick abilities
			} else if (a >= 60 /* ACT_IWDQITEM */) {
				a = 80 + (a % 10); // quick items
			} else if (a >= 50 /* ACT_IWDQSPELL */) {
				a = 70 + (a % 10); // quick spells
			} else if (a >= 40 /* ACT_BARD */) {
				a = 50 + (a % 10); // spellbooks
			} else if (a >= 32) {
				Log(LogLevel.ERROR, "Actor", "Bad slot index passed to SetActionButtonRow!"); // Actor.cpp:9195–9197
			} else {
				a = gemrb2iwd[a];
			}
		}
		return a;
	}

	/** GetActionButtonRow (Actor.cpp:9162–9171) — verified, unit-tested (r1864-actor-tail-2.test.js). */
	getActionButtonRow(ar) {
		// at this point we need the stats for the action button row (only controlled creatures/pcs)
		this.createStats();
		this.initButtons(this.getActiveClass(), false);
		for (let i = 0; i < GUIBT_COUNT; i++) {
			ar[i] = this.iWD2GemrbQslot(i);
		}
		return ar;
	}

	/** GetActiveClass (Actor.cpp:11729–11756) — verified, unit-tested (r1542-actor-class-kit-cluster.test.js). */
	getActiveClass() {
		if (!this.isDualInactive()) {
			// on load, Modified is not populated yet
			if (this.Modified[IE.IE_CLASS] === 0) return this.BaseStats[IE.IE_CLASS];
			return this.Modified[IE.IE_CLASS];
		}
		const mcwas = this.Modified[IE.IE_MC_FLAGS] & IE.MC_WAS_ANY;
		const classesiwd2 = this.services.classesiwd2 ?? [];
		const mcwasflags = mcWasFlags; // Actor.cpp:127 static
		let oldclass = 0;
		for (let isClass = 0; isClass < ISCLASSES; isClass++) {
			oldclass = classesiwd2[isClass];
			if (mcwas === mcwasflags[isClass]) break;
		}
		const multiclass = this.multiclass ?? 0;
		const newclassmask = multiclass & ~(1 << (oldclass - 1));
		for (let newclass = 1, mask = 1; mask <= newclassmask; newclass++, mask <<= 1) {
			if (newclassmask === mask) return newclass;
		}
		// Actor.cpp:11752–11755 — can be hit when starting a dual class (and by EE CREs
		// that carry an MC_WAS flag on a single class, e.g. ARTEMIS); upstream's text.
		Log(
			LogLevel.ERROR,
			"Actor",
			"Dual-classed actor {} (old class {}) has wrong multiclass bits ({}), using old class!",
			this.getName?.() ?? "",
			oldclass,
			this.multiclass ?? 0,
		);
		return oldclass;
	}

	/** GetActorNameByID (Actor.cpp:5109–5116) — verified, unit-tested (actor-name-disable.test.js). */
	getActorNameByID(iD) {
		const actor = this.getCurrentArea()?.getActorByGlobalID?.(iD);
		if (!actor) return "<NULL>";
		return actor.getScriptName();
	}

	/** GetArmorCode (Actor.cpp:11825–11837) — verified, unit-tested (r1603-actor-misc-laws.test.js). */
	getArmorCode() {
		const mageAnimation = (this.BaseStats[IE.IE_ANIMATION_ID] & 0xf00) === 0x200;
		// IE_ARMOR_TYPE + 1 is the armor code, but robes have 3 types
		const slot = Inventory.getArmorSlot();
		// An inventory without the configured slot has no equipped armor.
		if (slot < 0 || slot >= this.inventory.getSlotCount()) return "1";
		const itm = this.inventory.getSlotItem(slot);
		if (!itm) return "1";
		const gameData = this.services.gameData;
		const item = gameData?.getItem?.(itm.ItemResRef, true);
		if (!item) return "1";
		const wearingRobes = item.AnimationType?.[1] === "W";
		const code = mageAnimation !== wearingRobes ? "1" : item.AnimationType[0];
		gameData.freeItem?.(item, itm.ItemResRef, false); // Actor.cpp:11835
		return code;
	}

	/** GetArmorSound (Actor.cpp:11839–11872) — verified, unit-tested (r1863-actor-tail.test.js). */
	getArmorSound() {
		// Character has mage animation or is a non-mage wearing mage robes
		if ((this.BaseStats[IE.IE_ANIMATION_ID] & 0xf00) === 0x200) return "";
		const armorCode = this.getArmorCode();
		// Armor with no look of its own (a creature's hide) has two zero bytes here; upstream then
		// asks for a sound that no game has.
		if (armorCode === "1" || !armorCode?.trim()) return "";
		let maxChar = 6;
		if (armorCode === "4") maxChar = 8;
		if (this.IWDSound) {
			// all three iwds: a_chain1-6, a_lthr1-6, a_plate1-8
			const suffixes = "12345678";
			const idx = RAND(0, maxChar - 1);
			if (armorCode === "2") return `A_LTHR${suffixes[idx]}`;
			if (armorCode === "3") return `A_CHAIN${suffixes[idx]}`;
			return `A_PLATE${suffixes[idx]}`; // 4
		}
		// Nor does any game have steps for the animation codes of a few creatures' armor, such as "SD".
		if (!"234".includes(armorCode)) return "";
		// Port deviation (rule 25; PLATESTEP-1): Baldur's Gate: Enhanced Edition has no ARM_04G and ARM_04H, and upstream's
		// draw (:11864) makes every fifth or so of its steps in plate silent. Only what the game has is drawn.
		const gameData = this.services?.gameData;
		if (maxChar === 8 && gameData && !gameData.exists("ARM_04G", SClassID.IE_WAV_CLASS_ID, true))
			maxChar = 6;
		// generate a 1 letter suffix or emulate an empty string
		const suffixes = "abcdefgh";
		const idx = RAND(0, maxChar);
		const randomASCII = idx < maxChar ? suffixes[idx] : "";
		return `ARM_0${armorCode}${randomASCII}`;
	}

	/** GetBackstabDamage (Actor.cpp:9844–9892) — verified, unit-tested (r1552-actor-backstab-cluster.test.js). */
	getBackstabDamage(target, wi, multiplier, damage) {
		const always = this.Modified[IE.IE_ALWAYSBACKSTAB];
		const invisible = this.Modified[IE.IE_STATE_ID] & this.svc().stateInvisible;
		let backstabDamage = damage;
		// ToBEx compatibility in the ALWAYSBACKSTAB field (0 normal, 1 ignore both, 2 invis, 4 position)
		if (!invisible && !(always & 0x3)) return backstabDamage;
		if (
			(!this.services.hasFeature?.(GFFlags.PROPER_BACKSTAB) || !this.isBehind(target)) &&
			!(always & 0x5)
		) {
			return backstabDamage;
		}
		if (target.Modified[IE.IE_DISABLEBACKSTAB]) {
			// the backstab seems to have failed
			if (this.services.hasFeedback?.(FT.COMBAT))
				this.svc().displaymsg?.displayConstantString(HCStrings.BackstabFail, GUIColors.WHITE);
		} else if (wi.backstabbing) {
			backstabDamage = multiplier * damage;
			if (!this.services.hasFeedback?.(FT.COMBAT)) return backstabDamage;
			// generate "double", "triple", up to "sextuple" strref as needed
			const displaymsg = this.svc().displaymsg;
			let multiplierText;
			// only in tob, but the strings are at a different offset
			if (multiplier >= 7) multiplierText = ieStrRef.TOB_SEPTUPLE + multiplier - 7;
			else
				multiplierText =
					(displaymsg?.getStringReference(HCStrings.BackstabDouble, this) ?? 0) + multiplier - 2;
			if (
				multiplier < 7 ||
				(this.services.hasFeature?.(GFFlags.JOURNAL_HAS_SECTIONS) && multiplier < 10)
			) {
				displaymsg?.displayStringNameRef(multiplierText, GUIColors.WHITE, this, STRING_FLAGS.SOUND);
			} else {
				// display a simple message for all other cases
				displaymsg?.displayConstantStringValue(
					HCStrings.BackstabDamage,
					GUIColors.WHITE,
					multiplier,
				);
			}
		} else if (this.services.hasFeedback?.(FT.COMBAT)) {
			// weapon is unsuitable for backstab
			this.svc().displaymsg?.displayConstantString(HCStrings.BackstabBad, GUIColors.WHITE);
		}
		return backstabDamage;
	}

	/** GetBookMask (Actor.cpp:11367–11377) — verified, unit-tested (r1542-actor-class-kit-cluster.test.js). */
	getBookMask() {
		let bookmask = 0;
		for (let i = 0; i < ISCLASSES; i++) {
			if (this.Modified[iwd2LevelStats[i]] > 0 && booksiwd2[i] >= 0) {
				bookmask |= 1 << booksiwd2[i];
			}
		}
		return bookmask;
	}

	/** GetClassID (Actor.cpp:11785–11788) — verified, unit-tested (actor-identity.test.js). */
	getClassID(isClass) {
		return this.services.classesiwd2?.[isClass] ?? 0;
	}

	/** GetClassLevel (Actor.cpp:10817–10854) — verified, unit-tested (r1542-actor-class-kit-cluster.test.js). */
	getClassLevel(isClass) {
		if (isClass >= ISCLASSES) return 0;
		// return iwd2 value if appropriate
		if (this.creVersion === CREVersion.V2_2) return this.BaseStats[iwd2LevelStats[isClass]];
		// only works with PC's
		let classID = this.BaseStats[IE.IE_CLASS] - 1;
		if (!this.hasPlayerClass()) return 0;
		const levelStats = this.services.levelStats ?? [];
		// barbarians are kits, not in levelStats
		if (
			isClass === 3 /* ISBARBARIAN */ &&
			levelStats[classID]?.[0 /* ISFIGHTER */] &&
			isBarbarianKit(this.BaseStats[IE.IE_KIT])
		) {
			return this.BaseStats[IE.IE_LEVEL];
		}
		// TNO's special case, a fake multiclass (use F/M/T to look up all three levels)
		if (this.svc().pstflags && this.BaseStats[IE.IE_SPECIFIC] === 2) {
			classID = 10 - 1;
		}
		// get the level stat (IE_LEVEL, *2, *3)
		const levelStat = levelStats[classID]?.[isClass];
		if (!levelStat) return 0;
		// do dual-swap: if the old class is inactive and is the one searched, return 0
		if (this.isDualClassed()) {
			const mcwasflags = mcWasFlags; // Actor.cpp:127 static
			if (
				this.isDualInactive() &&
				(this.Modified[IE.IE_MC_FLAGS] & IE.MC_WAS_ANY) === mcwasflags[isClass]
			) {
				return 0;
			}
		}
		return this.BaseStats[levelStat];
	}

	/** GetClassMask (Actor.cpp:11355–11365) — verified, unit-tested (r1542-actor-class-kit-cluster.test.js). */
	getClassMask() {
		const classesiwd2 = this.services.classesiwd2 ?? [];
		let classmask = 0;
		for (let i = 0; i < ISCLASSES; i++) {
			if (this.Modified[iwd2LevelStats[i]] > 0) {
				classmask |= 1 << (classesiwd2[i] - 1);
			}
		}
		return classmask;
	}

	/** GetCombatDetails (Actor.cpp:7025–7100) — verified, unit-tested (r1545-actor-getcombatdetails.test.js; returns {ok, toHit, damageBonus, speed, criticalBonus, style}). */
	getCombatDetails(toHit, leftOrRight, damageBonus, speed, criticalBonus, style, target) {
		// out-params returned as an object
		this.setBaseAPRandAB(true);
		const dualwielding = this.isDualWielding();
		const wi = this.weaponInfo[leftOrRight && dualwielding ? 1 : 0];
		const hittingheader = wi.extHeader;
		if (!hittingheader) return { ok: false, toHit, damageBonus, speed, criticalBonus, style }; // item unsuitable for a fight
		let THAC0Bonus = hittingheader.THAC0Bonus + wi.launcherTHAC0Bonus;
		if (this.ReverseToHit) THAC0Bonus = -THAC0Bonus;
		this.ToHit.SetWeaponBonus(THAC0Bonus);
		let dmg = hittingheader.DamageBonus + wi.launcherDmgBonus;
		// get our dual wielding modifier
		// Actor.cpp:7038–7047 — `damageBonus` is `int&`, so `int + ieDword` converts the
		// stored bit pattern to a signed int: a stored -5 (0xFFFFFFFB) must add -5, not
		// +4294967291 (M-12, the damage sibling of UI-INT-1 below). The accumulator is an
		// `int` too, hence the `| 0` wrap on each add.
		if (dualwielding) {
			const hand = leftOrRight ? IE.IE_DAMAGEBONUSLEFT : IE.IE_DAMAGEBONUSRIGHT;
			dmg = (dmg + signedStat(this.getStat(hand))) | 0;
		}
		dmg = (dmg + signedStat(this.getStat(IE.IE_DAMAGEBONUS))) | 0;
		// add in proficiency bonuses
		let stars = this.getProficiency(wi.prof) & 0x07; // PROFS_MASK
		// tenser's transformation makes the actor proficient in any weapons; conjured weapons wielded without penalties
		if (
			!stars &&
			(this.hasSpellState(OpcodeParams.SS_TENSER) || this.inventory.magicSlotEquipped?.())
		)
			stars = 1;
		wi.profdmgbon = this.services.gameData?.getWSpecialBonus?.(1, stars) ?? 0;
		dmg += wi.profdmgbon;
		// Actor.cpp:7060 — `speed = -(int) GetStat(IE_PHYSICALSPEED);`: the cast is
		// written BEFORE the negation, so a stored -2 (a slower opening attack) adds
		// +2 to the initiative factor. Negating the pattern instead gave -4294967294,
		// which the `spdfactor < 0` clamp below (:7500) turned into the fastest
		// possible attack (found-issues UI-INT-1).
		let spd = -signedStat(this.getStat(IE.IE_PHYSICALSPEED));
		// only bg2 wspecial.2da has this column, but all have 0 as the default
		spd += this.services.gameData?.getWSpecialBonus?.(2, stars) ?? 0;
		// racial enemies suffer 4hp more in all games
		const favoredEnemy = this.getRacialEnemyBonus(target);
		if (this.getRangerLevel() && favoredEnemy) dmg += favoredEnemy;
		let st = 0;
		let crit = 0;
		let prof = this.getNonProficiencyPenalty(stars);
		const pb = this.getProficiencyBonus(st, leftOrRight, dmg, spd, crit);
		prof += pb.prof;
		st = pb.style;
		dmg = pb.damageBonus;
		spd = pb.speedBonus;
		crit = pb.criticalBonus;
		if (this.ReverseToHit) prof = -prof;
		const classBonus = this.services.gameData?.loadTable?.("clasthac", true);
		if (classBonus) {
			// bonuses are stored negative, so we apply them after the inversion above
			const kit = this.Modified[IE.IE_KIT];
			const className = this.getClassName(this.getActiveClass());
			prof += classBonus.queryFieldSigned("BONUS", this.getKitName(kit)) ?? 0;
			prof += classBonus.queryFieldSigned("BONUS", className) ?? 0;
		}
		this.ToHit.SetProficiencyBonus(prof);
		if (this.third) dmg += this.PCStats?.ExtraSettings?.[ModalFeat.POWERATTACK] ?? 0; // Actor.cpp:7686 area, ModalFeat::POWERATTACK
		// get the remaining boni
		const th = this.getToHit(wi.wflags, target);
		// pst increased critical hits
		if (this.svc().pstflags && this.Modified[IE.IE_STATE_ID] & IE.STATE_CRIT_ENH) crit++;
		// `int& damageBonus` is the oracle's out-param type (Actor.cpp:7025), so the value
		// handed to LuckyRoll's `int add` is narrowed once here as well (M-12).
		return {
			ok: true,
			toHit: th,
			damageBonus: dmg | 0,
			speed: spd,
			criticalBonus: crit,
			style: st,
		};
	}

	/** GetCriticalType (Actor.cpp:2412–2420) — verified, unit-tested (r1546-actor-combat-bonus-cluster.test.js). */
	getCriticalType() {
		const tm = this.services.gameData?.loadTable?.("crits", true);
		if (!tm) return 0;
		// the ID of this PC (first 2 rows are empty)
		const row = this.BaseStats[IE.IE_SPECIFIC];
		// defaults to 0
		return tm.queryFieldUnsigned(row, 1);
	}

	/** GetDamageReduction (Actor.cpp:7734–7760) — verified, unit-tested (actor-damage.test.js). */
	getDamageReduction(resistStat, weaponEnchantment) {
		// Actor.cpp:7739–7740 — signed flat resistance ignores enchantment.
		const resisted = this.getSafeStat(resistStat) | 0;
		const ref =
			resistStat === IE.IE_RESISTMISSILE
				? FX_MISSILE_DAMAGE_REDUCTION_REF
				: FX_DAMAGE_REDUCTION_REF;
		const { remaining, total } = this.fxqueue.sumDamageReduction(ref, weaponEnchantment);
		// no reduction effects were found, so only use resistance
		if (remaining === -1) return resisted;
		// Actor.cpp:7754–7758 — log whether enchantment breached reduction.
		if (remaining === total) {
			Log(
				LogLevel.COMBAT,
				"DamageReduction",
				"No weapon enchantment breach — full damage reduction and resistance used.",
			);
		} else {
			Log(
				LogLevel.COMBAT,
				"DamageReduction",
				"Ignoring {} of {} damage reduction due to weapon enchantment breach.",
				total - remaining,
				total,
			);
		}
		return resisted + remaining;
	}

	/** GetFavoredPenalties (Actor.cpp:8255–8306) — verified, unit-tested (actor-favored.test.js); missing-race fallback is 0 (std::map::operator[], Actor.cpp:8264); favoredMap wired from racetext.2da in boot. */
	getFavoredPenalties() {
		if (!this.third) return 0;
		let classLevels = this.listLevels();
		let classCount = classLevels.length;
		if (classCount === 1) return 0;
		const race = this.getSubRace();
		// Actor.cpp:8264 — favoredMap[race] value-initializes to 0 when absent (std::map::operator[]); -1 is only the racetext "any" value
		let favored = (this.services.favoredMap ?? {})[race] ?? 0;
		// shortcuts for special case - "any" favored class
		if (favored === -1 && classCount === 2) return 0;
		let flevel = -1;
		if (favored !== -1) {
			// get the favored class index from ID (different for (fe)males for some races)
			if (this.getStat(IE.IE_SEX) === 1) favored = favored & 15;
			else favored = (favored >> 8) & 15;
			flevel = this.getLevelInClass(favored);
		}
		classLevels.sort((a, b) => a - b); // ascending
		if (flevel === -1) {
			// any class - just remove the highest level
			classLevels.pop();
			classCount--;
		} else {
			// remove all elements with the favored level, then re-add all but one
			const before = classLevels.length;
			classLevels = classLevels.filter((l) => l !== flevel);
			const diff = before - classLevels.length;
			if (diff === classCount) return 0; // all classes were at the same level
			for (let i = 1; i < diff; i++) classLevels.push(flevel);
			classCount = classLevels.length;
			if (classCount === 1) return 0; // only one class besides favored
		}
		// finally compare adjacent levels - if they're more than 1 apart
		let penalty = 0;
		for (let i = 1; i < classLevels.length; i++) {
			if (classLevels[i] - classLevels[i - 1] > 1) penalty++;
		}
		return -20 * penalty;
	}

	/** GetFeat (Actor.cpp:10497–10514) — verified, unit-tested (r1543-actor-skill-feat-cluster.test.js). */
	getFeat(idx) {
		// `Feat` is `enum class Feat : uint8_t` (ie_feats.h:12) and every caller passes the result of
		// a `static_cast<Feat>(…)` (Actions.cpp:7016, GUIScript.cpp:10338), so a parameter outside
		// 0–255 wraps to its low byte *before* the range check. Without the wrap a negative
		// Parameter1 (0xffffffff) folded into a live bit of the feats word (found-issues FEAT-1).
		const feat = idx & 0xff;
		if (feat >= Feat.count) return -1;
		const pos = IE.IE_FEATS1 + (feat >> 5);
		if (this.BaseStats[pos] & (1 << (feat & 31))) {
			// return the numeric stat value, instead of the boolean
			if (featStats[feat]) return this.Modified[featStats[feat]]; // Actor.cpp:78 static
			return 1;
		}
		return 0;
	}

	/** GetHit (Actor.cpp:4154–4177) — verified, unit-tested (r1547-actor-gethit-cluster.test.js). */
	getHit(damage = 0, killingBlow = false) {
		if (!this.immobile() && !(this.InternalFlags & IF.REALLYDIED) && !killingBlow) {
			this.setStance(IE_ANI.DAMAGE);
			const beingHitCount = this.services.gameData?.getVBData?.("BEING_HIT_COUNT") ?? 0;
			if (!this.verbalConstant(Verbal.Damage, beingHitCount)) {
				const sound = { ref: "" };
				this.getSoundFromFile(sound, Verbal.Damage);
				// Play(sound, Spatial, Monster, Pos) (Actor.cpp:4162)
				this.services.playSound?.(sound.ref, this.Pos, AudioPreset.SPATIAL, SFXChannel.MONSTER);
			}
		}
		if (this.Modified[IE.IE_STATE_ID] & IE.STATE_SLEEP) {
			if (
				this.Modified[IE.IE_EXTSTATE_ID] &
					(IE.EXTSTATE_NO_WAKEUP | IE.EXTSTATE_DOESNT_AWAKEN_ON_DAMAGE) || // Actor.cpp:4167
				this.hasSpellState(OpcodeParams.SS_NOAWAKE)
			) {
				return;
			}
			const fx = this.fxqueue.createEffect?.(
				this.services.fxCureSleepRef,
				0,
				0,
				FX_DURATION.INSTANT_PERMANENT,
			);
			if (fx) this.fxqueue.addEffect(fx);
		}
		if (this.checkSpellDisruption(damage)) this.InterruptCasting = true;
	}

	/** GetHpAdjustment (Actor.cpp:6177–6213) — verified, unit-tested (r1547-actor-gethit-cluster.test.js). */
	getHpAdjustment(multiplier, modified = true, spare = true) {
		// only player classes get this bonus; skip dead actors on load so we don't screw their hp
		if (
			!this.hasPlayerClass() ||
			(this.BaseStats[IE.IE_STATE_ID] & IE.STATE_NOSAVE && this.Timers.checkHP === 2)
		) {
			return 0;
		}
		const stats = modified ? this.Modified : this.BaseStats;
		let val;
		// TNO is a special snowflake, but always uses the fighter bonus
		if (this.svc().pstflags && this.BaseStats[IE.IE_SPECIFIC] === 2) {
			val =
				this.services.getConstitutionBonus?.(this.services.statConHpWarrior, stats[IE.IE_CON]) ?? 0;
			const levels = [this.getFighterLevel(), this.getMageLevel(), this.getThiefLevel()];
			return val * Math.max(...levels);
		}
		// GetClassLevel/IsWarrior takes inactive dual-classes into account, so those would fail here
		// IsWarrior() = GetFighterLevel() || GetBarbarianLevel() || GetRangerLevel() || GetPaladinLevel() (Actor.h:1024)
		const isWarrior =
			this.getFighterLevel() ||
			this.getBarbarianLevel() ||
			this.getRangerLevel() ||
			this.getPaladinLevel();
		if (isWarrior) {
			val =
				this.services.getConstitutionBonus?.(this.services.statConHpWarrior, stats[IE.IE_CON]) ?? 0;
		} else {
			val =
				this.services.getConstitutionBonus?.(this.services.statConHpNormal, stats[IE.IE_CON]) ?? 0;
		}
		// ensure the change does not kill the actor; leave them with 1hp/level worth of hp
		// Actor.cpp:6208 — the sum is BaseStats (stat_t, ieDword) + int, so it is
		// unsigned and `<= 0` is reachable only at exactly 0: a downed actor gets the plain adjustment (SIGN-5).
		// Port deviation (rule 25; CONHP-1): one who is alive is spared below 0 too. The prisoners of the ice temple have
		// one hit point and eight levels at -1, and died when their area was loaded.
		const hp = signedStat(this.BaseStats[IE.IE_HITPOINTS]);
		if (spare && hp > 0 && hp + val * multiplier <= 0) return multiplier - hp;
		return val * multiplier;
	}

	/** GetItemSlotInfo (Actor.cpp:5993–6031) — verified, unit-tested (r1864-actor-tail-2.test.js);
	 * invalid quick-slot item logs (cpp:5971–5973) and the cached Item is released on both exits
	 * (cpp:5981, :5987 — the release was missing until r1864). */
	getItemSlotInfo(item, which, header) {
		let idx;
		let headerindex;
		if (header < 0) {
			if (!this.PCStats) return; // not a player character
			const si = this.PCStats.getSlotAndIndex(which); // PCStatsStruct::GetSlotAndIndex
			idx = si.slot;
			headerindex = si.headerindex;
			if (headerindex === 0xffff) return; // headerindex is invalid
		} else {
			idx = which;
			headerindex = header;
		}
		const slot = this.inventory.getSlotItem(idx);
		if (!slot) return; // quick item slot is empty
		const itm = this.services.gameData?.getItem(slot.ItemResRef, true);
		if (!itm) {
			Log(LogLevel.WARNING, "Actor", "Invalid quick slot item: {}!", slot.ItemResRef); // Actor.cpp:6009–6011
			return;
		}
		const ext_header = itm.getExtHeader?.(headerindex);
		// item has no extended header, or header index is wrong
		if (!ext_header) {
			this.services.gameData?.freeItem?.(itm, slot.ItemResRef, false); // Actor.cpp:6019
			return;
		}
		item.copyITMExtHeader?.(ext_header);
		item.itemName = slot.ItemResRef;
		item.slot = idx;
		item.headerindex = headerindex;
		item.Charges = headerindex >= (slot.Usages?.length ?? 0) ? 0 : slot.Usages[headerindex];
		// upstream releases the cached Item on BOTH exits (Actor.cpp:6025) — missing it leaked
		// one cache entry per tooltip/hotbar query (found r1864)
		this.services.gameData?.freeItem?.(itm, slot.ItemResRef, false);
	}

	/** GetKitIndex (Actor.cpp:658–679) — verified, unit-tested (r1542-actor-class-kit-cluster.test.js). */
	getKitIndex(kit, baseclass) {
		if (this.creVersion === CREVersion.V2_2) {
			return this.services.getIWD2KitIndex?.(kit, baseclass) ?? 0;
		}
		const found = findBG2Kit(this.services.class2kits, kit); // KIT-1: by row, not by bits
		if (found) return found.row;
		if (kit && kit >>> 0 !== KIT_BASECLASS)
			Log(LogLevel.ERROR, "Actor", "GetKitIndex: didn't find kit {} for any class, ignoring!", kit); // :652
		return 0;
	}

	/** GetLevelInClass (Actor.cpp:10797–10815) — verified, unit-tested (r1542-actor-class-kit-cluster.test.js). */
	getLevelInClass(classid) {
		let cid = classid >>> 0;
		if (this.creVersion === CREVersion.V2_2) {
			// iwd2
			const classesiwd2 = this.services.classesiwd2 ?? [];
			for (let i = 0; i < ISCLASSES; i++) {
				if (cid === classesiwd2[i]) return this.getClassLevel(i);
			}
			return 0;
		}
		const levelslotsbg = this.services.levelslotsbg ?? bgClassSlots;
		if (cid >= levelslotsbg.length) cid = 0;
		// other, levelslotsbg starts at 0 classid
		return this.getClassLevel(levelslotsbg[cid]);
	}

	/** GetNextAnimation (Actor.cpp:6383–6391) — verified, unit-tested (actor-animcycle.test.js); size_t wraparound on AvatarsRowNum-1 reproduced (cpp:6345). */
	getNextAnimation() {
		const count = this.services.getAvatarsCount?.() ?? 0;
		// AvatarsRowNum is size_t: 0 - 1 wraps to SIZE_MAX, then clamps to count-1 (Actor.cpp:6385–6387)
		let rowNum = ((this.getAnims?.()?.AvatarsRowNum ?? 0) - 1) >>> 0;
		if (rowNum >= count) rowNum = count - 1;
		const newAnimID = this.services.getAvatarStruct?.(rowNum)?.AnimID ?? 0;
		this.setBase(IE.IE_ANIMATION_ID, newAnimID);
	}

	/** GetNextStance (Actor.cpp:6436–6442) — verified, unit-tested (r1544-actor-dualwield-cluster.test.js). */
	getNextStance() {
		if (--debugStanceCounter < 0) debugStanceCounter = 18; // MAX_ANIMS - 1
		this.setStance(debugStanceCounter);
	}

	/** GetNonProficiencyPenalty (Actor.cpp:6900–6926) — verified, unit-tested (r1546-actor-combat-bonus-cluster.test.js). */
	getNonProficiencyPenalty(stars) {
		let prof = 0;
		// iwd2 mode, but everyone is proficient with fists
		if (!this.inventory.fistsEquipped()) {
			prof += this.services.gameData?.getWSpecialBonus?.(0, stars) ?? 0;
		}
		// add non-proficiency penalty for the rest of the games (stored negative)
		if (stars === 0 && !this.third) {
			const clss = this.getActiveClass();
			const classcount = this.services.classcount ?? 0;
			// is it a PC class?
			if (clss < classcount) {
				// but skip fists, since they don't have a proficiency
				if (!this.inventory.fistsEquipped()) {
					prof += this.services.noProfPenalty?.[clss] ?? 0;
				}
			} else {
				// it is not clear what is the penalty for non player classes
				prof -= 4;
			}
		}
		return prof;
	}

	/** GetPartyComment (Actor.cpp:3720–3751) — verified, unit-tested (r1582-actor-interact-cluster.test.js). */
	getPartyComment(target) {
		// V1 interact
		if (this.services.hasFeature?.(GFFlags.RANDOM_BANTER_DIALOGS)) {
			this.handleInteractV1(target);
			return true;
		}
		const type = checkInteract(this, this.getScriptName(), target.getScriptName());
		if (type === I.NONE) return false;
		// V2 interact - banter dialog interaction (was `type === 1`, which is I_INSULT)
		if (type === I.DIALOG) {
			this.objects.LastTalker = target.getGlobalID();
			const action = this.services.generateActionDirect?.("Interact([-1])", target);
			this.addActionInFront?.(action);
			return true;
		}
		// simplified interact
		this.interact(type);
		switch (type) {
			case I.COMPLIMENT:
				target.interact(I.COMPL_RESP);
				break;
			case I.INSULT:
				target.interact(I.INSULT_RESP);
				break;
			default:
				break;
		}
		return true;
	}

	/** GetPrevAnimation (Actor.cpp:6393–6401) — verified, unit-tested (actor-animcycle.test.js). */
	getPrevAnimation() {
		const count = this.services.getAvatarsCount?.() ?? 0;
		let rowNum = (this.getAnims?.()?.AvatarsRowNum ?? 0) + 1;
		if (rowNum >= count) rowNum = 0;
		const newAnimID = this.services.getAvatarStruct?.(rowNum)?.AnimID ?? 0;
		this.setBase(IE.IE_ANIMATION_ID, newAnimID);
	}

	/** GetProficiencyBonus (Actor.cpp:6930–7023) — verified, unit-tested (r1541-actor-getproficiencybonus.test.js; returns {prof, style, damageBonus, speedBonus, criticalBonus}). */
	getProficiencyBonus(style, leftOrRight, damageBonus, speedBonus, criticalBonus) {
		// out-params style/damageBonus/speedBonus/criticalBonus returned alongside prof
		let st = style;
		let dmg = damageBonus;
		let spd = speedBonus;
		let crit = criticalBonus;
		const dualWielding = this.isDualWielding();
		const wi = this.weaponInfo[leftOrRight && dualWielding ? 1 : 0];
		// elves get a racial THAC0 bonus with swords and bows, halflings with slings
		let prof = this.services.gameData?.getRacialTHAC0Bonus?.(wi.prof, this.getRaceName()) ?? 0;
		if (this.third) {
			if (!dualWielding)
				return { prof, style: st, damageBonus: dmg, speedBonus: spd, criticalBonus: crit };
			// rangers wearing light or no armor gain ambidexterity and two-weapon-fighting feats for free
			let ambidextrous = this.hasFeat(Feat.Ambidexterity);
			let twoWeaponFighting = this.hasFeat(Feat.TwoWeaponFighting);
			if (this.getRangerLevel()) {
				const armorType = this.inventory.getArmorItemType?.();
				if (this.getArmorWeightClass(armorType) <= 1) {
					ambidextrous = true;
					twoWeaponFighting = true;
				}
			}
			// penalties and boni for both hands (dwmods.2da)
			const modifierTable = this.services.gameData?.loadTable?.("dwmods");
			const hand = wi.wflags & 16 /* WEAPON_LEFTHAND */ ? "LEFT" : "RIGHT";
			prof += modifierTable?.queryFieldSigned?.("BASE", hand) ?? 0;
			if (ambidextrous) prof += modifierTable?.queryFieldSigned?.("AMBIDEXTERITY", hand) ?? 0;
			if (twoWeaponFighting) prof += modifierTable?.queryFieldSigned?.("2WFIGHTING", hand) ?? 0;
			// this bonus is limited to shortswords and daggers (WEAPON_FINESSE)
			if (this.weaponInfo[1].wflags & WEAPON_FINESSE) {
				// Actor.cpp:6972 (was 64 = USESTRENGTH_DMG until r1325)
				prof += modifierTable?.queryFieldSigned?.("SIMPLEWEAPONS", hand) ?? 0;
			}
			return { prof, style: st, damageBonus: dmg, speedBonus: spd, criticalBonus: crit };
		}
		let styleIdx = WS.None;
		let stars = 0;
		if (dualWielding) {
			// add dual wielding penalty
			stars = this.getStars(IE.IE_PROFICIENCY2WEAPON);
			st = 1000 * stars + IE.IE_PROFICIENCY2WEAPON;
			styleIdx = WS.TwoWeapons;
			// Port deviation (owner directive, rule 25; TWOWEAPON-1): Actor.cpp:6986 adds this. The
			// column is a change of the THAC0 (4 and 8 without skill, IESDP stylbonu.2da), while
			// `prof` is a bonus, negated for THAC0 games at :7076. Adding it made the penalty a bonus.
			prof -=
				this.services.gameData?.getWeaponStyleBonus?.(
					styleIdx,
					stars,
					leftOrRight ? WSB.THAC0Left : WSB.THAC0Right,
				) ?? 0;
			dmg +=
				this.services.gameData?.getWeaponStyleBonus?.(
					styleIdx,
					stars,
					leftOrRight ? WSB.DamageLeft : WSB.DamageRight,
				) ?? 0;
		} else if (
			wi.itemflags & 0x200 /* IE_INV_ITEM_TWOHANDED */ &&
			wi.wflags & 1 /* WEAPON_MELEE */
		) {
			// add two handed profs bonus
			stars = this.getStars(IE.IE_PROFICIENCY2HANDED);
			st = 1000 * stars + IE.IE_PROFICIENCY2HANDED;
			styleIdx = WS.TwoHanded;
		} else if (wi.wflags & 1 /* WEAPON_MELEE */) {
			const used = this.inventory.getUsedWeapon(true);
			if (!used.item) {
				// no weapon means no shield slot
				stars = this.getStars(IE.IE_PROFICIENCYSINGLEWEAPON);
				st = 1000 * stars + IE.IE_PROFICIENCYSINGLEWEAPON;
				styleIdx = WS.SingleWeapon;
			} else {
				// sword and shield
				stars = this.getStars(IE.IE_PROFICIENCYSWORDANDSHIELD);
				st = 1000 * stars + IE.IE_PROFICIENCYSWORDANDSHIELD;
				styleIdx = WS.SwordAndShield;
			}
		}
		// else ranged - no bonus
		if (styleIdx !== WS.None) {
			dmg += this.services.gameData?.getWeaponStyleBonus?.(styleIdx, stars, WSB.DamageLeft) ?? 0;
			spd += this.services.gameData?.getWeaponStyleBonus?.(styleIdx, stars, WSB.Speed) ?? 0;
			crit = this.services.gameData?.getWeaponStyleBonus?.(styleIdx, stars, WSB.CriticalRoll) ?? 0;
			if (styleIdx !== WS.TwoWeapons) {
				// right hand bonus; dualwielding was already considered above
				prof -= this.services.gameData?.getWeaponStyleBonus?.(styleIdx, stars, WSB.THAC0Right) ?? 0;
				dmg += this.services.gameData?.getWeaponStyleBonus?.(styleIdx, stars, WSB.DamageRight) ?? 0;
			}
		}
		return { prof, style: st, damageBonus: dmg, speedBonus: spd, criticalBonus: crit };
	}

	/** GetQuickSlot (Actor.cpp:9426–9436) — pinned by quickslot.test.js. */
	getQuickSlot(slot) {
		const Inv = this.inventory.constructor;
		if (!this.inventory.isSlotEmpty(Inv.getMagicSlot())) {
			return Inv.getMagicSlot();
		}
		if (!this.PCStats) {
			return slot + Inv.getWeaponSlot();
		}
		return this.PCStats.QuickWeaponSlots[slot];
	}

	/** GetSkill (Actor.cpp:10471–10493) — verified, unit-tested (r1543-actor-skill-feat-cluster.test.js). */
	getSkill(skill, ids = false) {
		const index = skill >>> 0;
		// Actor.cpp:10475 — stat2skill[skill] value-initializes to zero on a miss.
		const row = skillStatsTable[ids ? index : (stat2SkillMap[index] ?? 0)];
		if (!row) {
			Log(LogLevel.DEBUG, "Actor", "GetSkill: no row for {} (ids: {})", skill, ids);
			return -1;
		}
		const [stat, modStat, untrained] = row;
		// Actor.cpp:10478–10492 — widen the unsigned stat before applying bonuses.
		let ret = this.getStat(stat) >>> 0;
		const base = this.getBase(stat) >>> 0;
		// only give other boni for trained skills or those that don't require it;
		// untrained trained skills are not usable. DEX handled separately by GetSkillBonus.
		if (base > 0 || untrained) {
			if (modStat !== IE.IE_DEX) ret += this.getAbilityBonus(modStat);
		} else {
			ret = 0;
		}
		if (ret < 0) ret = 0;
		return ret | 0;
	}

	/** GetSkillBonus (Actor.cpp:11394–11426) — verified, unit-tested (r1543-actor-skill-feat-cluster.test.js). */
	getSkillBonus(col) {
		const skilldex = this.services.skilldex ?? [];
		const skillrac = this.services.skillrac ?? [];
		if (!skilldex.length) return 0;
		// race
		let lookup = this.getSubRace();
		let bonus = 0;
		// make sure we have a column (games have different amounts of thieving skills)
		if (skillrac.length && col < skillrac[0].length) {
			for (const row of skillrac) {
				if (row[0] === lookup) {
					bonus = row[col];
					break;
				}
			}
		}
		// dexterity
		lookup = this.Modified[IE.IE_DEX];
		if (skilldex.length && col < skilldex[0].length) {
			for (const row of skilldex) {
				if (row[0] === lookup) {
					bonus += row[col];
					break;
				}
			}
		}
		return bonus;
	}

	/** GetSneakAttackDamage (Actor.cpp:9780–9842) — verified, unit-tested (r1552-actor-backstab-cluster.test.js). */
	getSneakAttackDamage(target, wi, multiplier, weaponImmunity) {
		// out-param multiplier returned alongside damage
		let mult = multiplier;
		const always = this.Modified[IE.IE_ALWAYSBACKSTAB];
		const invisible = this.Modified[IE.IE_STATE_ID] & this.svc().stateInvisible;
		let sneakAttackDamage = 0;
		// rogue is hidden or flanking OR the target is immobile OR a stat override is set
		if (!invisible && !always && !target.immobile() && !this.isBehind(target)) {
			return { damage: 0, multiplier: mult };
		}
		let dodgy = target.getStat(IE.IE_UNCANNY_DODGE) & 0x200;
		// if true, we need to be 4+ levels higher to still manage a sneak attack
		if (dodgy && this.getStat(IE.IE_CLASSLEVELSUM) >= target.getStat(IE.IE_CLASSLEVELSUM) + 4)
			dodgy = false;
		if (!target.Modified[IE.IE_DISABLEBACKSTAB] && !weaponImmunity && !dodgy) {
			if (this.services.hasFeedback?.(FT.COMBAT))
				this.svc().displaymsg?.displayConstantString(HCStrings.BackstabFail, GUIColors.WHITE);
			return { damage: 0, multiplier: mult };
		}
		if (!wi.backstabbing) {
			// weapon is unsuitable for sneak attack
			if (this.services.hasFeedback?.(FT.COMBAT))
				this.svc().displaymsg?.displayConstantString(HCStrings.BackstabBad, GUIColors.WHITE);
			return { damage: 0, multiplier: mult };
		}
		// feats that change the sneak dice: arterial strike (-1d6) and hamstring (-2d6)
		if (!isStar(this.BackstabResRef)) {
			if (this.hasSpellState(OpcodeParams.SS_HAMSTRING)) {
				mult -= 2;
				sneakAttackDamage = this.luckyRoll(mult, 6, 0, 0, target);
				this.services.displaymsg?.displayRollStringName(
					ieStrRef.ROLL18,
					GUIColors.LIGHTGREY,
					this,
					sneakAttackDamage,
				);
			} else if (this.hasSpellState(OpcodeParams.SS_ARTERIAL)) {
				mult--;
				sneakAttackDamage = this.luckyRoll(mult, 6, 0, 0, target);
				this.services.displaymsg?.displayRollStringName(
					ieStrRef.ROLL17,
					GUIColors.LIGHTGREY,
					this,
					sneakAttackDamage,
				);
			}
			// Interface.cpp:3646–3651 — an empty ResRef has no spell to apply.
			if (this.BackstabResRef) this.services.applySpell?.(this.BackstabResRef, target, this, mult);
			this.BackstabResRef = "";
			if (this.hasFeat(Feat.CripplingStrike))
				this.services.applySpell?.("cripstr", target, this, mult);
		}
		if (!sneakAttackDamage) {
			sneakAttackDamage = this.luckyRoll(mult, 6, 0, 0, target);
			if (this.services.hasFeedback?.(FT.COMBAT)) {
				this.svc().displaymsg?.displayConstantStringValue(
					HCStrings.BackstabDamage,
					GUIColors.WHITE,
					sneakAttackDamage,
				);
			}
		}
		return { damage: sneakAttackDamage, multiplier: mult };
	}

	/** Port addition (rule 25; ANIMSOUND-1, FOOTSTEP-1, ANIMLOOK-1): what the INI file of the animation says, or null. */
	getAnimationFile() {
		// these games have one file with the sounds of all creatures (GetSoundFromINI)
		if (this.services.hasFeature?.(GFFlags.RESDATA_INI)) return null;
		return this.services.gameData?.getAnimationFile?.(this.Modified[IE.IE_ANIMATION_ID]) ?? null;
	}

	/**
	 * Port addition (rule 25; ANIMSOUND-1): what that file lists for this verbal constant.
	 * @returns {string[] | null} null when the 2DA has to tell
	 */
	getAnimationSounds(index) {
		const slot = ANIMATION_SOUND_SLOTS[index];
		return (slot && this.getAnimationFile()?.sounds?.get(slot)) ?? null;
	}

	/** The table with the sounds of the creature's art (GetSoundFrom2DA, Actor.cpp:8958–8974). */
	getSoundTable(quiet = false) {
		const anims = this.getAnims?.();
		if (!anims) return { prefix: "", tab: null };
		// check if there is an override (ToBExAL), otherwise use the base animation prefix
		let prefix = anims.ResRefBase;
		const aniSndOverride = this.services.gameData?.loadTable?.("anisndex", true);
		// fmt::format("0x{:4X}", id) (Actor.cpp:8965) — {:4X} is width 4 SPACE-padded,
		// so 0xC8 → "0x  C8" and GetRowIndex's space-sensitive compare needs the spaces
		const row = `0x${this.Modified[IE.IE_ANIMATION_ID].toString(16).toUpperCase().padStart(4, " ")}`;
		// Actor.cpp:8966–8969 — only !IsStar gates the override; an empty/missing cell overrides to "".
		// (A missing anisndex table itself is UB upstream (assert); keep the base prefix there.)
		const file = aniSndOverride ? (aniSndOverride.queryField?.(row, "File") ?? "") : "*";
		if (!isStar(file)) prefix = file;
		return { prefix, tab: this.services.gameData?.loadTable?.(prefix, quiet) ?? null };
	}

	/** GetSoundFrom2DA (Actor.cpp:8956–9021) — verified, unit-tested (r1577-actor-sound-cluster.test.js). */
	getSoundFrom2DA(sound, index) {
		// Port deviation (rule 25; ANIMSOUND-1): the animation's own list comes first
		const own = this.getAnimationSounds(index);
		if (own) {
			sound.ref = own.length ? own[RAND(0, own.length - 1)] : "";
			return true;
		}
		// Port deviation (QUIETLOG-1): most creatures have their sounds in their own file, and no table. Its absence
		// stays a message of the loader, not a warning.
		const { tab, prefix } = this.getSoundTable(true);
		if (!tab) return false;
		let idx = 0;
		const V = Verbal;
		switch (index) {
			case V.Attack0:
				idx = 0;
				break;
			case V.Damage:
				idx = 8;
				break;
			case V.Die:
				idx = 10;
				break;
			case V.BattleCry:
				idx = 34; // Battle_Cry
				break;
			case V.Dialog:
			case V.Select:
			case V.Select2:
			case V.Select3:
			case V.Select4:
			case V.Select5:
			case V.Select6:
			case V.Select7:
				idx = 36; // Selection
				break;
			case V.Attack4:
				idx = 16; // SHOOT
				break;
			case V.Attack1:
				idx = 22; // ATTACK_SLASH
				break;
			case V.Attack2:
				idx = 24; // ATTACK_BACKSLASH
				break;
			case V.Attack3:
				idx = 26; // ATTACK_JAB
				break;
			default:
				Log(
					LogLevel.WARNING,
					"Actor",
					"Cannot determine 2DA rowcount for index {} for {}, let us know!",
					idx,
					this.getLongName?.() ?? "",
				); // Actor.cpp:9012
				return false;
		}
		Log(
			LogLevel.MESSAGE,
			"Actor",
			"Getting sound 2da {} entry: {}",
			prefix,
			tab.getRowName?.(idx) ?? "",
		); // Actor.cpp:9013
		sound.ref = this.pickSound(tab, idx);
		return true;
	}

	/** One name of a row, or "" for silence (Actor.cpp:9015–9020). */
	pickSound(tab, idx) {
		// Port deviation (owner directive, rule 25; SNDROW-1): 414 cells of BG2:EE's creature tables hold
		// several names, because the header names fewer columns than the row has. Upstream's ResRef
		// cuts such a cell to its first eight letters; here every name of the row can be picked.
		const names = [];
		for (let i = 0; i < (tab.getColumnCount?.(idx) ?? 1); i++)
			names.push(...tab.queryField(idx, i).split(" ").filter(Boolean));
		let s = names.length ? names[RAND(0, names.length - 1)] : "";
		if (isStar(s) || s.toLowerCase() === "nosound") s = "";
		return s;
	}

	/**
	 * Port addition (rule 25; STANCESOUND-1): a cow lows and a troll grunts as it looks around, a dragon growls over its
	 * spells, an ankheg digs. Upstream names the slot ("fidget (on IE_ANI_HEAD_TURN?)", Actor.cpp:9046) and plays none.
	 */
	playStanceSound() {
		const own = STANCE_SOUNDS.get(this.getStance());
		if (!own || this.Modified[IE.IE_STATE_ID] & IE.STATE_CANTLISTEN) return;
		if (this.services.hasFeature?.(GFFlags.RESDATA_INI)) return;
		const names = this.getAnimationFile()?.sounds?.get(own.slot);
		let sound = names?.length ? names[RAND(0, names.length - 1)] : "";
		if (!names?.length) {
			const { tab } = this.getSoundTable(true);
			if (tab) sound = this.pickSound(tab, own.row);
		}
		if (sound) this.playAtPicture(sound, own.slot, SFXChannel.MONSTER);
	}

	/** GetSoundFromFile (Actor.cpp:8941–8953) — verified, unit-tested (r1577-actor-sound-cluster.test.js). */
	getSoundFromFile(sound, index) {
		// only dying ignores the incapacity to vocalize
		if (index !== Verbal.Die) {
			if (this.Modified[IE.IE_STATE_ID] & IE.STATE_CANTLISTEN) return false;
		}
		if (this.services.hasFeature?.(GFFlags.RESDATA_INI)) {
			return this.getSoundFromINI(sound, index);
		}
		return this.getSoundFrom2DA(sound, index);
	}

	/** GetSoundFromINI (Actor.cpp:9024–9109) — verified, unit-tested (r1577-actor-sound-cluster.test.js). */
	getSoundFromINI(sound, index) {
		let animid = this.BaseStats[IE.IE_ANIMATION_ID];
		if (this.services.hasFeature?.(GFFlags.ONE_BYTE_ANIMID)) animid &= 0xff;
		const section = String(animid);
		const IWDSound = this.services.hasFeature?.(GFFlags.SOUNDS_INI);
		const resdata = this.services.getResDataINI?.();
		let resource = "";
		const V = Verbal;
		switch (index) {
			case V.Attack0:
				// disabled by design in ees
				if (!this.services.hasFeature?.(GFFlags.HAS_EE_EFFECTS)) {
					resource = resdata?.getKeyAsString?.(section, IWDSound ? "att1" : "at1sound") ?? "";
				}
				break;
			case V.Damage:
				resource = resdata?.getKeyAsString?.(section, IWDSound ? "damage" : "hitsound") ?? "";
				break;
			case V.Die:
				resource = resdata?.getKeyAsString?.(section, IWDSound ? "death" : "dfbsound") ?? "";
				break;
			case V.Select:
				// this isn't in PST, apparently
				if (IWDSound) resource = resdata?.getKeyAsString?.(section, "selected") ?? "";
				break;
			case V.BattleCry:
				if (IWDSound) resource = resdata?.getKeyAsString?.(section, "btlcry") ?? "";
				break;
			case V.Attack1:
			case V.Attack2:
			case V.Attack3:
			case V.Attack4:
				resource = resdata?.getKeyAsString?.(section, IWDSound ? "att2" : "at2sound") ?? "";
				break;
			default:
				Log(
					LogLevel.WARNING,
					"Actor",
					"Cannot determine INI entry for index {} for {}, let us know!",
					index,
					this.getLongName?.() ?? "",
				); // Actor.cpp:9093
				return false;
		}
		const elements = resource.split(/\s+/).filter(Boolean);
		const soundCount = elements.length;
		if (soundCount === 0) return false;
		const choice = (this.services.roll ?? coreRoll)(1, soundCount, -1);
		let s = elements[choice];
		// highly unlikely, but this way we match the expectations from GetSoundFrom2DA
		if (isStar(s) || s === "nosound") s = "";
		sound.ref = s;
		return true;
	}

	/** GetStyleExtraAPR (Actor.cpp:3010–3039) — verified, unit-tested (r1563-actor-style-wildmod.test.js). */
	getStyleExtraAPR(isEligible) {
		// out-param isEligible returned alongside apr
		let eligible = false;
		if (this.third || this.weaponInfo[0].wflags & 2 /* WEAPON_RANGED */)
			return { apr: 0, isEligible: eligible };
		let stars = this.getProficiency(this.weaponInfo[0].prof) & 0x07; // PROFS_MASK
		// tenser's transformation ensures the actor is at least proficient with any weapon
		if (!stars && this.hasSpellState(OpcodeParams.SS_TENSER)) stars = 1;
		if (!stars) return { apr: 0, isEligible: eligible };
		// except monks are marked as receiving the warrior apr bonus, but don't actually get it
		if (this.weaponInfo[0].prof === 254) return { apr: 0, isEligible: eligible };
		const weaponMisc = this.services.gameData?.loadTable?.("clswpbon", true);
		// if a kit is not present in the table, check its class
		const className = this.getClassName(this.getActiveClass());
		eligible = (weaponMisc?.queryFieldSigned?.(className, "GETS_PROF_APR") ?? 0) !== 0;
		if (this.BaseStats[IE.IE_KIT] !== 0x4000 /* KIT_BASECLASS */) {
			const kitName = this.getKitName(this.BaseStats[IE.IE_KIT]);
			eligible = eligible || (weaponMisc?.queryFieldSigned?.(kitName, "GETS_PROF_APR") ?? 0) !== 0;
		}
		const apr = eligible
			? (this.services.gameData?.getWeaponStyleAPRBonus?.(stars, this.getHighestLevel() - 1) ?? 0)
			: (this.services.gameData?.getWeaponStyleAPRBonus?.(stars, 0) ?? 0);
		return { apr, isEligible: eligible };
	}

	/** GetVVCCells (Actor.cpp:9326–9330) — verified, unit-tested (r1550-actor-vvc-cluster.test.js). */
	getVVCCells(resource) {
		// vfxDict is a multimap resource → ScriptedAnimation; return the matching range
		const dict = this.vfxDict ?? new Map();
		return dict.get(resource) ?? [];
	}

	/** GetVerbalConstantSound (Actor.cpp:9111–9152) — verified, unit-tested (r1581-actor-verbalconstant-sound.test.js) (soundset resolution). */
	getVerbalConstantSound(sound, index, resolved) {
		let idx = index;
		if (this.PCStats?.SoundSet) {
			// resolving soundset (bg1/bg2 style)
			// handle nonstandard bg1 "default" soundsets first
			if (this.PCStats.SoundSet === "main") {
				const suffixes = [
					"03",
					"08",
					"09",
					"10",
					"11",
					"17",
					"18",
					"19",
					"20",
					"21",
					"22",
					"38",
					"39",
				];
				const VB2Suffix = [9, 6, 7, 8, 20, 26, 27, 28, 32, 33, 34, 18, 19];
				let found = false;
				for (let i = 0; i < 13; i++) {
					if (VB2Suffix[i] === idx) {
						idx = i;
						found = true;
						break;
					}
				}
				if (!found) {
					sound.ref = "";
					return;
				}
				sound.ref = `${this.PCStats.SoundSet.slice(0, 5)}${suffixes[idx]}`;
				return;
			} else if (csound[idx]) {
				sound.ref = `${this.PCStats.SoundSet}${csound[idx]}`; // Actor.cpp:90 static
				return;
			}
			// icewind style
			const vb = resolved ? idx : (vcMap[idx] ?? idx); // Actor.cpp:93 static
			sound.ref = `${this.PCStats.SoundSet}${String(vb).padStart(2, "0")}`;
			return;
		}
		sound.ref = "";
		if (this.services.hasFeature?.(GFFlags.RESDATA_INI)) {
			this.getSoundFromINI(sound, idx);
		} else {
			this.getSoundFrom2DA(sound, idx);
		}
	}

	/** GetWeapon (Actor.cpp:6429–6434) — verified, unit-tested (r1544-actor-dualwield-cluster.test.js). */
	getWeapon(leftOrRight) {
		// only use the shield slot if we are dual wielding
		const lr = leftOrRight && this.isDualWielding();
		return this.weaponInfo[lr ? 1 : 0].extHeader;
	}

	/**
	 * Whether a blow with the weapon in the given hand would pass the target's weapon immunity,
	 * asked the way ModifyWeaponDamage asks it (Actor.cpp:9691–9694), and with `needDamage` whether
	 * the target's resistance leaves any of its damage (HandleDamageTypeMods, Actor.cpp:7893–7903).
	 * Port addition for the EE triggers upstream leaves as TODOs (Triggers.cpp:4750–4773; WEAPAI-1).
	 * Stone skins do not count: they are a number of blows, and only blows wear them off.
	 */
	weaponWorksOn(target, leftHand, needDamage) {
		const wi = this.weaponInfo[leftHand ? 1 : 0];
		if (!wi.extHeader || (leftHand && !this.isDualWielding())) return false;
		// AdjustEnchantment reads the hand of the current blow, which this question must not change
		const hand = this.usedLeftHand;
		this.usedLeftHand = leftHand;
		const enchantment = adjustEnchantment(this, target, wi);
		this.usedLeftHand = hand;
		if (target.fxqueue.weaponImmunity(enchantment, wi.itemflags)) return false;
		if (!needDamage) return true;
		const type = target.convertDamageType(wi.extHeader.DamageType);
		const stat = target.svc().damageInfo?.()?.get(type)?.resistStat;
		if (!stat) return true;
		const resistance = signedStat(target.getSafeStat(stat));
		return resistance < 100 || resistance > (MAXIMUM_VALUES[stat] ?? 0);
	}

	/** GetWeaponRange (Actor.cpp:7710–7713) — verified, unit-tested (r1546-actor-combat-bonus-cluster.test.js). */
	getWeaponRange(leftOrRight) {
		return Math.min(this.weaponInfo[leftOrRight ? 1 : 0].range, this.getVisualRange());
	}

	/** GetWildMod (Actor.cpp:5287–5312) — verified, unit-tested (r1563-actor-style-wildmod.test.js). */
	getWildMod(level) {
		if (!isWildMageKit(this.getStat(IE.IE_KIT))) return 0;
		// avoid rerolling the mod, since we get called multiple times per cast
		if (this.WMLevelMod) return 0;
		const wmLevelMods = this.services.wmLevelMods ?? [];
		const lvl = Math.max(1, Math.min(level, MAX_LEVEL));
		const modRange = wmLevelMods.length;
		if (!modRange) return 0;
		this.WMLevelMod =
			wmLevelMods[(this.services.roll ?? coreRoll)(1, modRange, -1)]?.[lvl - 1] ?? 0;
		setTokenAsString(this, "LEVELDIF", Math.abs(this.WMLevelMod));
		if (this.services.hasFeedback?.(FT.STATES)) {
			if (this.WMLevelMod > 0)
				this.services.displaymsg?.displayConstantStringName(
					HCStrings.CasterLvlInc,
					GUIColors.WHITE,
					this,
				); // Actor.cpp:5306
			else if (this.WMLevelMod < 0)
				this.services.displaymsg?.displayConstantStringName(
					HCStrings.CasterLvlDec,
					GUIColors.WHITE,
					this,
				); // Actor.cpp:5308
		}
		return this.WMLevelMod;
	}

	/** HandleActorStance (Actor.cpp:8911–8938) — verified, unit-tested (r1585-actor-cleave-stance.test.js). */
	handleActorStance() {
		const ca = this.getAnims?.();
		const stanceID = this.getStance?.();
		if (ca?.autoSwitchOnEnd) {
			this.setStance(ca.nextStanceID);
			ca.autoSwitchOnEnd = false;
			return true;
		}
		const x = RAND(0, 24);
		if (stanceID === IE_ANI.AWAKE && !x) {
			this.setStance(IE_ANI.HEAD_TURN);
			return true;
		}
		// added CurrentAction as part of blocking action fixes
		// Port deviation (rule 25; IDLECYCLE-1): the weapons stay up as long as there is a fight
		if (
			stanceID === IE_ANI.READY &&
			!this.CurrentAction &&
			!this.getNextAction() &&
			!this.services.game?.combatCounter
		) {
			this.setStance(IE_ANI.AWAKE);
			return true;
		}
		if (
			stanceID === IE_ANI.ATTACK ||
			stanceID === IE_ANI.ATTACK_JAB ||
			stanceID === IE_ANI.ATTACK_SLASH ||
			stanceID === IE_ANI.ATTACK_BACKSLASH ||
			stanceID === IE_ANI.SHOOT
		) {
			this.setStance(this.AttackStance);
			return true;
		}
		return false;
	}

	/** HandleInteractV1 (Actor.cpp:3713–3718) — verified, unit-tested (r1582-actor-interact-cluster.test.js). */
	handleInteractV1(target) {
		this.objects.LastTalker = target.getGlobalID();
		const interAction = `Interact("${target.getScriptName()}")`;
		const runtime = this.services.scriptRuntime;
		this.addAction(runtime?.generateAction(interAction), runtime);
	}

	/** HasBodyHeat (Actor.cpp:8594–8600) — verified, unit-tested (r1551-actor-misc-cluster.test.js). */
	hasBodyHeat() {
		const fx = this.fxqueue?.hasEffectWithParam?.(this.services.fxAnimationOverrideDataRef, 1);
		if (fx) return Boolean(fx.Parameter1);
		if (this.Modified[IE.IE_STATE_ID] & (IE.STATE_DEAD | IE.STATE_FROZEN | IE.STATE_PETRIFIED))
			return false;
		// Port deviation (rule 25; ANIMLOOK-1): the animation's own file, then avatars.2da
		const warm = this.getAnimationFile()?.look?.warm;
		if (typeof warm === "boolean") return warm;
		if ((this.getAnims?.()?.getFlags?.() ?? 0) & 1 /* AV_NO_BODY_HEAT */) return false;
		return true;
	}

	/** HasFeat (Actor.cpp:10516–10524) — verified, unit-tested (r1543-actor-skill-feat-cluster.test.js). */
	hasFeat(feat) {
		// `HasFeat(Feat feat)` (Actor.cpp:10516–10524) takes the same 8-bit enum as the three
		// accessors above, so a caller's out-of-range value wraps to its low byte *before* the
		// check — the one method that did not (FEAT-2). `hasFeat(-200)` is feat 56 (false here
		// either way), but `hasFeat(-1)` is feat 255, which the check rejects, while 560 is 48.
		const idx = feat & 0xff;
		if (idx >= Feat.count) return false;
		const pos = IE.IE_FEATS1 + (idx >> 5);
		const bit = 1 << (idx & 31);
		return Boolean(this.BaseStats[pos] & bit);
	}

	/** HasVVCCell (Actor.cpp:9315–9318) — verified, unit-tested (r1550-actor-vvc-cluster.test.js). */
	hasVVCCell(resource) {
		return this.getVVCCells(resource).length > 0;
	}

	/** HibernateIfAble (Actor.cpp:8400–8426) — verified, unit-tested (r1586-actor-hibernate-modal.test.js). */
	hibernateIfAble() {
		// finding an excuse why we don't hibernate the actor
		if (this.Modified[IE.IE_ENABLEOFFSCREENAI]) return false;
		if (this.objects.LastTarget) return false; // currently attacking someone
		if (!this.objects.LastTargetPos.isInvalid()) return false; // currently casting at the ground
		if (this.objects.LastSpellTarget) return false; // currently casting at someone
		if (this.InternalFlags & IF.JUSTDIED) return false; // didn't have a chance to run a script
		if (this.CurrentAction) return false;
		if (this.third && this.Modified[IE.IE_MC_FLAGS] & IE.MC_IGNORE_INHIBIT_AI) return false;
		if (this.inMove?.()) return false;
		if (this.getNextAction()) return false;
		if (this.getWait()) return false; // would never stop waiting
		// the EEs also allow only neutrals (EA < EA_EVILCUTOFF && EA_CONTROLLABLE < EA)
		this.InternalFlags |= IF.IDLE;
		return true;
	}

	/** IWD2GemrbQslot (Actor.cpp:9204–9239) — verified, unit-tested (actor-qslot.test.js). */
	iWD2GemrbQslot(slotIndex) {
		const iwd2gemrb = [
			0, 0, 20, 2, 22, 25, 0, 14, 15, 23, 13, 0, 1, 24, 8, 21, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
			0, 0, 0, 0,
		];
		if (slotIndex >= (this.PCStats?.QSlots?.length ?? 0)) return 0;
		let qslot = this.PCStats.QSlots[slotIndex];
		// the first three buttons are hardcoded in gemrb; don't mess with them
		if (CFGCache.qSlotTranslation && slotIndex > 2) {
			if (qslot === 119) {
				qslot = 26; // ACT_WILDERNESS, yep...
			} else if (qslot === 100 /* ACT_NONE */) {
				// do nothing
			} else if (qslot >= 110) {
				qslot = 80 + (qslot % 10); // ACT_IWDQSONG, quick songs
			} else if (qslot >= 90) {
				qslot = 70 + (qslot % 10); // ACT_IWDQSPEC, quick abilities
			} else if (qslot >= 80) {
				qslot = 60 + (qslot % 10); // ACT_IWDQITEM, quick items
			} else if (qslot >= 70) {
				qslot = 50 + (qslot % 10); // ACT_IWDQSPELL, quick spells
			} else if (qslot >= 50) {
				qslot = 40 + (qslot % 10); // ACT_BARD, spellbooks
			} else if (qslot >= 32) {
				Log(LogLevel.ERROR, "Actor", "Bad slot index passed to IWD2GemrbQslot!"); // Actor.cpp:9233–9235
			} else {
				qslot = iwd2gemrb[qslot];
			}
		}
		return qslot;
	}

	/** IdleActions (Actor.cpp:3855–3892) — verified, unit-tested (r1583-actor-command-idle.test.js). */
	idleActions(nonidle) {
		// do we have an area
		const map = this.getCurrentArea();
		if (!map) return;
		// and not in panic
		if (this.panicMode !== PanicMode.None) return;
		const game = this.services.game;
		// there is no combat
		if (game?.combatCounter) {
			this.resetCommentTime();
			return;
		}
		// and they are on the current area
		if (map !== game?.getCurrentArea?.()) return;
		// don't mess with cutscenes
		if (this.services.inCutSceneMode?.()) {
			this.resetCommentTime();
			return;
		}
		// only party [N]PCs talk but others might play existence sounds
		if (!this.InParty) {
			this.playExistenceSounds?.();
			return;
		}
		if (!nonidle && !this.inMove?.() && !this.immobile()) {
			// display idle animation
			const x = RAND(0, 24);
			if (!x && this.getStance?.() === IE_ANI.AWAKE) {
				this.setStance(IE_ANI.HEAD_TURN);
			}
		}
	}

	/** IncrementDeathVariable (Actor.cpp:5962–5972) — ieVariable is FixedSizeString<32>: an
	 * over-long name logs and is truncated to 32 characters (CString.h:156–165), then still
	 * increments. — verified, unit-tested (actor-verify.test.js). */
	incrementDeathVariable(vars, format, name) {
		if (name) {
			const varname = this.deathVariable(format.replace("{}", name), name); // ieVariable::Format
			this.incrementOrCreateVariable(vars, varname, 1);
		}
	}

	/** ieVariable::Format over the fixed 32-character buffer (CString.h:156–165). Every death
	 * global goes through here: an over-long name is logged (Actor.cpp:5519, :5534, :5909) and
	 * truncated, never silently written under a key upstream would not produce.
	 * @param {string} text the formatted variable
	 * @param {string} [name] the name the message names (defaults to the script name)
	 * @param {string} [suffix] appended to the resurrect-path message
	 * @returns {string} at most 32 characters
	 */
	deathVariable(text, name = this.getScriptName(), suffix = "") {
		if (text.length <= 32) return text;
		Log(
			LogLevel.MESSAGE, // QUIETLOG-1: upstream's error, but Dead() cuts its name the same way and finds it
			"Actor",
			`Scriptname {} (name: {}) is too long for generating death globals${suffix}!`,
			name,
			this.getName(),
		);
		return text.slice(0, 32);
	}

	/** UpdateOrCreateVariable / IncrementOrCreateVariable (Actor.cpp:5606–5614): the game's
	 * variable map, honouring NO_NEW_VARIABLES. These were unset services until 2026-11-20,
	 * so no death variable (SPRITE_IS_DEAD…, KillVar, IncKillVar, …_KILL_CNT) was ever set. */
	updateOrCreateVariable(vars, key, value) {
		vars?.updateOrCreate(key, value, Boolean(this.services.hasFeature?.(GFFlags.NO_NEW_VARIABLES)));
	}

	/** Interface::GetDeathVarFormat — canonical home is Interface.js (:168–169,
	 * 584–586, 919–922); Actor reads the Interface store (the format is armed at
	 * LoadGame from the game's feature flags). */
	getDeathVarFormat() {
		return interfaceGetDeathVarFormat();
	}

	/** IncrementOrCreateVariable (Actor.cpp:5606–5609). */
	incrementOrCreateVariable(vars, key, value) {
		vars?.incrementOrCreate(
			key,
			value,
			Boolean(this.services.hasFeature?.(GFFlags.NO_NEW_VARIABLES)),
		);
	}

	/** InitButtons (Actor.cpp:10052–10073) — verified, unit-tested (small-leaf-batch.test.js).
	 *
	 * `ActionButtonRow& myrow = DefaultButtons;` (`:9985`) is a **reference**, not a copy: a class row
	 * is assigned *into* the file static, so every later `InitButtons` that finds no row of its own
	 * keeps the previous class's bar. The port rebound a local and left the static pristine, which
	 * made a monster's bar differ from the oracle's in four slots (round-50 QSLOT50-3; 96 of the 115
	 * distinct shipped `IE_CLASS` values are above `classcount`). */
	initButtons(cls, forced) {
		if (!this.PCStats) return;
		if (this.PCStats.QSlots?.[0] !== 0xff && !forced) return;
		const classcount = this.services.classcount ?? 0;
		const tables = this.services.getActionButtonTables?.();
		let source = null;
		if (cls >= classcount) {
			for (const otherButtons of tables?.otherGUIButtons ?? []) {
				if (cls === otherButtons.clss) {
					source = otherButtons.buttons;
					break;
				}
			}
		} else {
			source = tables?.guiBTDefaults[cls] ?? null;
		}
		// `myrow = …` on the reference — the static itself takes the row
		if (source) for (let i = 0; i < GUIBT_COUNT; i++) DefaultButtons[i] = source[i];
		this.setActionButtonRow(DefaultButtons);
	}

	/** InitRound (Actor.cpp:6854–6890) — verified, unit-tested (r1557-actor-round-cluster.test.js; COMBAT round log restored per rule 12, Actor.cpp:6883). */
	initRound(gameTime) {
		this.secondround = !this.secondround;
		// reset variables used in PerformAttack
		this.attackcount = 0;
		this.attacksperround = 0;
		this.Timers.nextAttack = 0;
		this.Timers.lastAttack = 0;
		// add one for second round to get an extra attack only if we are x/2 attacks per round
		this.attackcount = this.getNumberOfAttacks();
		if (this.secondround) this.attackcount++;
		// all numbers of attacks are stored at twice their value
		this.attackcount >>= 1;
		// make sure we always get at least 1apr, but only if it wasn't 0 from the start (rats in Candlekeep)
		if (this.attackcount < 1 && this.BaseStats[IE.IE_NUMBEROFATTACKS] !== 0) this.attackcount = 1;
		// set our apr and starting round time
		this.attacksperround = this.attackcount;
		this.Timers.roundStart = gameTime;
		// print a little message :)
		Log(
			LogLevel.COMBAT,
			"InitRound",
			"Name: {} | Attacks: {} | Start: {}",
			this.getShortName(),
			this.attacksperround,
			gameTime,
		); // Actor.cpp:6883
		// this might not be the right place, but let's give it a go
		if (this.attacksperround && this.InParty) this.svc().autopause?.(AUTOPAUSE.ENDROUND, this);
	}

	/** InitStatsOnLoad (Actor.cpp:6217–6251) — load-time stat/stance setup.
	 * — verified, unit-tested (r1856-actor-unmentioned.test.js). */
	initStatsOnLoad() {
		const animID = this.BaseStats[IE.IE_ANIMATION_ID];
		// this is required so the actor has animation already
		this.setAnimationID(animID);
		// setting up derived stats
		if (this.BaseStats[IE.IE_STATE_ID] & IE.STATE_DEAD) {
			this.setStance(IE_ANI.TWITCH);
			this.deactivate?.();
			this.InternalFlags |= IF.REALLYDIED;
		} else if (this.BaseStats[IE.IE_STATE_ID] & IE.STATE_SLEEP) {
			this.setStance(IE_ANI.SLEEP);
		} else if (this.getAnims?.()?.getAnimType?.() === 17 /* IE_ANI_TWO_PIECE */) {
			this.setStance(IE_ANI.EMERGE);
			this.setWait?.(15); // wait for it to play out
		} else {
			this.setStance(IE_ANI.AWAKE);
		}
		this.createDerivedStats();
		this.Modified[IE.IE_CON] = this.BaseStats[IE.IE_CON]; // used by GetHpAdjustment
		this.Modified[IE.IE_MC_FLAGS] = this.BaseStats[IE.IE_MC_FLAGS]; // tells a dual class (CONHP-1)
		const hp = this.BaseStats[IE.IE_HITPOINTS] + this.conHitPoints(false);
		this.setBaseHP(hp);
		this.setupFist();
		// initial setup of modified stats
		this.Modified = statArray(MAX_STATS, this.BaseStats);
		// add wisdom/casting_ability bonus spells (typically done by RefreshEffects)
		this.svc().addBonusSpells?.(this); // AddBonusSpells (Actor.cpp:2724–2741)
	}

	/** Interact (Actor.cpp:3524–3561) — verified, unit-tested (r1582-actor-interact-cluster.test.js). */
	interact(type) {
		let start;
		let queue = false;
		switch (type & 0xff) {
			case I.INSULT:
				start = Verbal.Insult;
				break;
			case I.COMPLIMENT:
				start = Verbal.Compliment;
				break;
			case I.SPECIAL:
				start = Verbal.Special;
				break;
			case I.INSULT_RESP:
				start = Verbal.Resp2Insult;
				queue = true;
				break;
			case I.COMPL_RESP:
				start = Verbal.Resp2Compliment;
				queue = true;
				break;
			default:
				return;
		}
		let choices;
		if (type & 0xff00) {
			// PST style fixed slots
			start += ((type & 0xff00) >> 8) - 1;
			choices = 1;
		} else {
			// BG1 style random slots
			choices = 3;
		}
		this.verbalConstant(start, choices, queue ? DSF.QUEUE : 0);
	}

	/** InvalidSpellTarget (Actor.cpp:11337–11359) — both overloads merged: no spell → dead or sanctuary; with a spell → already affected, uncastable, or out of range. — verified, unit-tested (invalid-spell-target.test.js). */
	invalidSpellTarget(spellnum, caster, range) {
		// no-arg overload: dead/sanctuary
		if (spellnum === undefined) {
			if (this.getSafeStat(IE.IE_STATE_ID) & IE.STATE_DEAD) return true;
			if (this.hasSpellState(OpcodeParams.SS_SANCTUARY)) return true;
			return false;
		}
		const spellRes = { ref: resolveSpellNameFromNumber(spellnum) }; // ResolveSpellName
		// cheap substitute: returns true if already affected by the exact spell
		if (this.fxqueue.hasSource?.(spellRes.ref)) return true;
		// return true if caster cannot cast
		if (!caster.canCast?.(spellRes.ref, false)) return true;
		if (!range) return false;
		const srange = getSpellDistance(spellRes.ref, caster, this.Pos, this.svc().gameData);
		return srange < range;
	}

	/** IsBehind (Actor.cpp:11044–11054) — verified, unit-tested (r1551-actor-misc-cluster.test.js). */
	isBehind(target) {
		const tarOrient = target.getOrientation();
		// computed, since we don't care where we face
		const myOrient = getOrient(this.Pos, target.Pos);
		for (let i = -2; i <= 2; i++) {
			const side = nextOrientation(myOrient, i);
			if (side === tarOrient) return true;
		}
		return false;
	}

	/** IsDualInactive (Actor.cpp:10856–10866) — verified, unit-tested (r1544-actor-dualwield-cluster.test.js). */
	isDualInactive() {
		if (!this.isDualClassed()) return false;
		// we assume the old class is in IE_LEVEL2, unless swapped
		const oldlevel = this.isDualSwap() ? this.BaseStats[IE.IE_LEVEL] : this.BaseStats[IE.IE_LEVEL2];
		// GetXPLevel returns the average of the 2 levels; oldlevel only less when new class surpasses it
		return oldlevel >= this.getXPLevel(false);
	}

	/** IsDualSwap (Actor.cpp:10868–10875) — verified, unit-tested (r1544-actor-dualwield-cluster.test.js). */
	isDualSwap() {
		// the dualswap[class-1] holds the info
		if (!this.isDualClassed()) return false;
		const tmpclass = this.BaseStats[IE.IE_CLASS] - 1;
		if (!this.hasPlayerClass()) return false;
		const dualSwap = this.services.dualSwap ?? [];
		return dualSwap[tmpclass] === (this.Modified[IE.IE_MC_FLAGS] & IE.MC_WAS_ANY);
	}

	/** IsDualWielding (Actor.cpp:6403–6427) — verified, unit-tested (r1544-actor-dualwield-cluster.test.js). */
	isDualWielding() {
		const Inv = this.inventory.constructor;
		// if the shield slot is a weapon, we're dual wielding
		const used = this.inventory.getUsedWeapon(true);
		const wield = used.item;
		const slot = used.slot;
		if (!wield || slot === Inv.getFistSlot() || slot === Inv.getMagicSlot()) return 0;
		const gameData = this.services.gameData;
		const itemRef = wield.ItemResRef;
		const itm = gameData?.getItem(itemRef, true);
		if (!itm) {
			Log(LogLevel.WARNING, "Actor", "Missing or invalid wielded weapon item: {}!", itemRef); // Actor.cpp:6417
			return 0;
		}
		try {
			// if the item is usable in weapon slot, then it is a weapon
			const weapon = this.services.checkItemType?.(itm, SLOT.WEAPON) ?? 0;
			return weapon > 0 ? 1 : 0;
		} finally {
			gameData.freeItem?.(itm, itemRef, false); // Actor.cpp:6423
		}
	}

	/** IsInvisibleTo (Actor.cpp:11556–11586) — verified, unit-tested (r1556-actor-visibility-cluster.test.js; SEEINVISIBLE now Actor-checker-only per :11494–11497). */
	isInvisibleTo(checker, flags = 5) {
		if (this.third) {
			if (this.getSafeStat(IE.IE_MC_FLAGS) & IE.MC_SEENPARTY) return false;
			// also false if the current action is a dialog one
			if (this.services.gameControl?.inDialog?.()) return false;
		}
		// consider underground ankhegs completely invisible to everyone
		if (
			this.getStance?.() === 10 /* IE_ANI_WALK */ &&
			this.getAnims?.()?.getAnimType?.() === 17 /* IE_ANI_TWO_PIECE */
		) {
			return true;
		}
		let canSeeInvisibles = false;
		// upstream: only Scriptable::As<Actor>(checker) gets the SEEINVISIBLE check (:11494–11497)
		if (checker?.Type === 0 /* ST_ACTOR */)
			canSeeInvisibles = checker.getSafeStat(IE.IE_SEEINVISIBLE);
		if (canSeeInvisibles) return false;
		if (flags & 1 && this.getSafeStat(IE.IE_STATE_ID) & this.svc().stateInvisible) return true;
		if (flags & 2 && this.getSafeStat(IE.IE_STATE_ID) & IE.STATE_INVIS2) return true;
		if (flags & 4 && this.hasSpellState(OpcodeParams.SS_SANCTUARY)) return true;
		return false;
	}

	/** IsKitInactive (Actor.cpp:11758–11769) — verified, unit-tested (r1551-actor-misc-cluster.test.js). */
	isKitInactive() {
		if (this.third) return false;
		if (!this.isDualInactive()) return false;
		const baseclass = this.getActiveClass();
		const kit = this.getStat(IE.IE_KIT);
		// KIT-1: the kit belongs to the active class. Matching bits found a kit in almost any class.
		return findBG2Kit(this.services.class2kits, kit)?.classID !== baseclass;
	}

	/** IsReverseToHit (Actor.cpp:10047–10050) — verified, unit-tested (r1547-actor-gethit-cluster.test.js). */
	isReverseToHit() {
		return this.ReverseToHit ?? 0;
	}

	/** ListLevels (Actor.cpp:6546–6558) — verified, unit-tested (actor-levels-flags.test.js). */
	listLevels() {
		if (!this.third) return [];
		const levels = [];
		for (let i = 0; i < ISCLASSES; i++) {
			const level = this.getClassLevel(i);
			if (level) levels.push(level);
		}
		return levels;
	}

	/** ModalSpellSkillCheck (Actor.cpp:11083–11107) — verified, unit-tested (r1587-actor-copyself-modalcheck.test.js). */
	modalSpellSkillCheck() {
		switch (this.Modal.State) {
			case Modal.BattleSong:
				if (this.getBardLevel()) {
					const silenced = this.checkSilenced();
					if (silenced)
						this.services.displaymsg?.displayConstantStringName(
							HCStrings.BardSongSilenced,
							GUIColors.WHITE,
							this,
						); // Actor.cpp:11089
					return !silenced;
				}
				return false;
			case Modal.DetectTraps:
				return this.Modified[IE.IE_TRAPS] > 0;
			case Modal.TurnUndead:
				return this.Modified[IE.IE_TURNUNDEADLEVEL] > 0;
			case Modal.Stealth:
				return this.tryToHide();
			case Modal.ShamanDance:
				return true; // nothing to check
			case Modal.None:
			default:
				return false;
		}
	}

	/** ModifyWeaponDamage (Actor.cpp:9691–9778) — verified, unit-tested (r1565-actor-modifyweapondamage.test.js). */
	modifyWeaponDamage(wi, target, damage, critical) {
		// out-params damage/critical returned as an object
		let dmg = damage;
		let crit = critical;
		// calculate weapon based damage bonuses (strength bonus, dexterity bonus, backstab)
		// ModifyWeaponDamage (Actor.cpp:9691) calls AdjustEnchantment directly (the
		// former unwired adjustEnchantment seam)
		const adjustedEnchantment = adjustEnchantment(this, target, wi);
		const weaponImmunity = target.fxqueue.weaponImmunity?.(adjustedEnchantment, wi.itemflags);
		// GetSneakAttackDamage takes `int& multiplier` (Actor.cpp:9780) and mutates it
		// (hamstring −2 / arterial −1, Actor.cpp:9810–9817); the crit branch below
		// casts "dirty" with that MUTATED multiplier
		// Actor.cpp:9696–9698 — both inputs are signed ints here.
		let multiplier = this.Modified[IE.IE_BACKSTABDAMAGEMULTIPLIER] | 0;
		let extraDamage = 0; // damage unaffected by the critical multiplier
		const level = this.getXPLevel(false) | 0;
		if (this.third) {
			// 3ed sneak attack
			if (multiplier > 0) {
				const r = this.getSneakAttackDamage(target, wi, multiplier, weaponImmunity);
				extraDamage = r?.damage ?? r ?? 0;
				if (r && typeof r === "object" && "multiplier" in r) multiplier = r.multiplier;
			}
		} else if (multiplier > 1) {
			if (CFGCache.preferSneakAttack) {
				const sneakTable = this.services.gameData?.loadTable?.("sneakatt", true);
				if (sneakTable) {
					const rowName = this.getClassName(this.getActiveClass());
					const rowIdx = sneakTable.getRowIndex(rowName);
					const dice = sneakTable.queryFieldSigned(rowIdx, level - 1);
					extraDamage = this.luckyRoll(dice, 6, 0, 0, target);
				} else {
					extraDamage = this.luckyRoll(Math.trunc(level / 4) + 1, 6, 0, 0, target); // 1d6 + 1d6 per 4 levels
				}
			} else {
				// aDnD backstabbing
				dmg = this.getBackstabDamage(target, wi, multiplier, dmg);
			}
			// crippling strike HoW or EE-style
			let spellPower = level;
			// Port deviation (rule 25; BACKSTAB-STAR-1): Actor.cpp:9722 asks IsEmpty(), but "no spell" is
			// "*" (Actor.h:520), as :9739 knows. Every blow asked for a spell named "*", and the
			// penalty below was never given.
			if (this.BackstabResRef && !isStar(this.BackstabResRef)) {
				const cripTable = this.services.gameData?.loadTable?.("crippstr", true);
				if (cripTable && CFGCache.preferSneakAttack) {
					const rowName = this.getClassName(this.getActiveClass());
					const rowIdx = cripTable.getRowIndex(rowName);
					spellPower = cripTable.queryFieldSigned(rowIdx, level - 1) + 1;
				}
				// extra spell delivery via fx_change_backstab
				this.services.applySpell?.(this.BackstabResRef, target, this, spellPower);
			} else if (CFGCache.preferSneakAttack) {
				// Crippling Strike: -1 to hit and damage rolls, expires one turn later
				// Actor.cpp:9733 — `-int((level-1)/4)` truncates toward zero
				const malus = -Math.trunc((level - 1) / 4);
				let fx = this.fxqueue.createEffect?.(
					FX_TO_HIT_MODIFIER_REF,
					malus,
					MOD_TYPE.ADDITIVE,
					FX_DURATION.INSTANT_LIMITED,
				);
				if (fx) {
					fx.Duration = this.services.turnSec ?? 60;
					this.services.applyEffect?.(fx, target, this);
				}
				fx = this.fxqueue.createEffect?.(
					FX_DAMAGE_BONUS_MODIFIER1_REF,
					malus,
					MOD_TYPE.ADDITIVE,
					FX_DURATION.INSTANT_LIMITED,
				);
				if (fx) {
					fx.Duration = this.services.turnSec ?? 60;
					this.services.applyEffect?.(fx, target, this);
				}
			}
		}
		dmg += this.weaponDamageBonus(wi);
		if (weaponImmunity) {
			// 'my weapon has no effect'
			dmg = 0;
			crit = false;
			if (this.InParty) {
				if (this.services.hasFeedback?.(FT.COMBAT)) {
					this.displayStringOrVerbalConstant(HCStrings.WeaponIneffective, Verbal.WeaponIneffective);
				}
				this.svc().autopause?.(AUTOPAUSE.UNUSABLE, this);
			}
			return { damage: dmg, critical: crit };
		}
		// critical protection a la PST
		if (this.svc().pstflags && target.Modified[IE.IE_STATE_ID] & IE.STATE_CRIT_PROT) crit = false;
		if (crit) {
			if (target.inventory.providesCriticalAversion?.()) {
				// critical hit is averted by helmet
				if (this.services.hasFeedback?.(FT.COMBAT))
					this.services.displaymsg?.displayConstantStringName(
						HCStrings.NoCritical,
						GUIColors.WHITE,
						target,
					); // Actor.cpp:9764
				crit = false;
			} else {
				// multiply the damage with the critical multiplier
				dmg *= wi.critmulti;
				// apply the dirty fighting spell
				if (this.hasFeat(Feat.DirtyFighting))
					this.services.applySpell?.("dirty", target, this, multiplier);
			}
		}
		// add damage that is unaffected by criticals
		dmg += extraDamage;
		return { damage: dmg, critical: crit };
	}

	/** PerformAttack (Actor.cpp:7393–7708) — verified, unit-tested (r1332-verify.test.js); `critical` now follows the ModifyWeaponDamage out-param (Actor.cpp:7686) instead of the stale roll. */
	performAttack(gameTime) {
		const attackRollDiceSides =
			this.services.gameData?.getMiscRule?.("ATTACK_ROLL_DICE_SIDES") ?? 20;
		// don't let imprisoned or otherwise missing actors continue their attack
		if (this.Modified[IE.IE_AVATARREMOVAL]) return;
		if (this.InParty) {
			const game = this.services.game;
			if (game) {
				game.partyAttack = true;
				game.lastPartyAttack = partyAttackRecord(this, gameTime);
			}
		}
		if (
			!this.Timers.roundStart ||
			(gameTime - this.Timers.roundStart) >>> 0 > attackRoundSizeOf(this) // Actor.cpp:7407 — ieDword sub wraps
		) {
			this.initRound(gameTime);
		}
		// only return if we don't have any attacks left this round
		if (this.attackcount === 0) {
			this.Timers.lastAttack = gameTime;
			return;
		}
		if (this.attacksperround === 0) {
			Log(LogLevel.COMBAT, "Actor", "APR was 0 in PerformAttack!"); // Actor.cpp:7422
			return;
		}
		// don't continue if we can't make the attack yet
		if (this.Timers.nextAttack > gameTime || gameTime === this.Timers.lastAttack) {
			this.Timers.lastAttack = gameTime;
			return;
		}
		if (this.shouldStopAttack?.()) {
			Log(LogLevel.COMBAT, "Actor", "Attack by dead actor!"); // Actor.cpp:7436
			return;
		}
		if (!this.objects.LastTarget) {
			Log(LogLevel.COMBAT, "Actor", "Attack without valid target ID!"); // Actor.cpp:7441
			return;
		}
		const target = this.area?.getActorByGlobalID?.(this.objects.LastTarget);
		if (!target) {
			Log(LogLevel.COMBAT, "Actor", "Attack without valid target!"); // Actor.cpp:7447
			return;
		}
		// also start CombatCounter if a pc is attacked
		if (!this.InParty && target.isInExtendedParty()) {
			const game = this.services.game;
			if (game) {
				game.partyAttack = true;
				game.lastPartyAttack = partyAttackRecord(this, gameTime, target);
			}
		}
		const ranged = (this.weaponInfo[0]?.wflags & WEAPON_STYLEMASK) === WEAPON_RANGED;
		target.attackedBy(this, ranged ? ATTACK_STYLE.RANGED : ATTACK_STYLE.MELEE);
		const state = this.getStat(IE.IE_STATE_ID);
		if (state & IE.STATE_BERSERK) this.BaseStats[IE.IE_CHECKFORBERSERK] = 3;
		// Actor.cpp:7463
		Log(
			LogLevel.COMBAT,
			"Actor",
			"Performattack for {}, target is: {}",
			this.getShortName?.() || this.getScriptName(),
			target.getShortName?.() || target.getScriptName?.(),
		);
		// which hand is used (main hand first; 3ed only one offhand attack)
		if (this.third) {
			this.usedLeftHand = false;
			if (this.attackcount === 1 && this.isDualWielding()) this.usedLeftHand = true;
		} else {
			// Port deviation (rule 25; OFFHAND-1): `(attacksperround - attackcount) & 1` (Actor.cpp:7478)
			// lets the off hand swing every second time. It has one attack a round, two under Improved Haste.
			const swing = this.attacksperround - this.attackcount;
			const improved =
				this.getStat(IE.IE_STATE_ID) & IE.STATE_HASTED && this.getStat(IE.IE_IMPROVEDHASTE) === 1;
			this.usedLeftHand = swing === 1 || (swing === 3 && !!improved);
		}
		// anything in the left hand at all?
		if (this.usedLeftHand && !this.weaponInfo[1].extHeader) this.usedLeftHand = false;
		const wi = this.weaponInfo[this.usedLeftHand ? 1 : 0];
		const hittingheader = wi.extHeader;
		// will return ok:false on any errors (eg, unusable weapon)
		const cd = this.getCombatDetails(0, this.usedLeftHand, 0, 0, 0, 0, target);
		if (!cd.ok) return;
		const { toHit, damageBonus, speed, criticalBonus } = cd;
		// Actor.cpp:7492 — RegisterFavourite(weapon->Name, Favourite::Weapon);
		// Favourite::Weapon = 1 (PCStatStruct.h:101–104), not Spell (0)
		if (this.PCStats) this.PCStats.registerFavourite(wi.item?.Name, Favourite.Weapon);
		// if this is the first call of the round, we need to update next attack
		if (this.Timers.nextAttack === 0) {
			// initiative calculation (lucky 1d6-1 + item speed + speed stat + constant)
			let spdfactor = hittingheader.Speed + speed;
			if (spdfactor < 0) spdfactor = 0;
			// -3: k/2 hardcoded to 6; -1 for the difference in rolls (original rolled 0-5)
			spdfactor = Math.max(0, Math.min(spdfactor + this.luckyRoll(1, 6, -4, LR.NEGATIVE), 10));
			// Actor.cpp:7505 — the unsigned product wraps before integer division.
			const initiative = Math.imul(attackRoundSizeOf(this), spdfactor) >>> 0;
			const divisor = Math.imul(this.attacksperround, 10) >>> 0;
			this.Timers.nextAttack = (Math.floor(initiative / divisor) + gameTime) >>> 0;
			// we can still attack this round if we have a speed factor of 0
			if (this.Timers.nextAttack > gameTime) return;
		}
		if (
			!this.services.withinPersonalRange?.(this, target, this.getWeaponRange(this.usedLeftHand)) ||
			this.getCurrentArea() !== target.getCurrentArea()
		) {
			Log(LogLevel.COMBAT, "Actor", "Attack action didn't bring us close enough!"); // Actor.cpp:7515
			return;
		}
		this.setStance(this.AttackStance);
		this.playSwingSound(wi);
		// figure out the time for our next attack (old time has the initiative in it)
		this.attackcount--;
		// Actor.cpp:7525 — unsigned integer division followed by an ieDword addition.
		const roundSize = coreTime(this).round_size >>> 0;
		const swingInterval = Math.floor(roundSize / (this.attacksperround >>> 0));
		this.Timers.nextAttack = (this.Timers.nextAttack + swingInterval) >>> 0;
		this.Timers.lastAttack = gameTime;
		// debug messages (Actor.cpp:7528–7539): the "Attack" COMBAT line is built up
		// and emitted once the outcome is known. `attackLog` also carries the
		// structured payload (port addition, mechanics/runtime/logging.md).
		let buffer = this.usedLeftHand ? "(Off) " : "(Main) ";
		if (this.attacksperround) {
			buffer += `Left: ${this.attackcount} | `;
			buffer += `Next: ${this.Timers.nextAttack} `;
		}
		const attackData = {
			attacker: this.getScriptName(),
			target: target.getScriptName?.() ?? null,
			hand: this.usedLeftHand ? "off" : "main",
		};
		const attackLog = (outcome, extra = {}) =>
			logData(
				LogLevel.COMBAT,
				"Attack",
				{ ...attackData, outcome, ...extra },
				"{}",
				buffer + outcome,
			);
		// illusions can't hit
		if (
			this.fxqueue.hasEffectWithParam?.(this.services.fxPuppetmarkerRef, 1) ||
			this.fxqueue.hasEffectWithParam?.(this.services.fxPuppetmarkerRef, 2)
		) {
			this.resetState();
			attackLog("[Missed (puppet)]"); // Actor.cpp:7542
			return;
		}
		// iwd2 smite evil only lasts for one attack, but has an insane duration, so remove it manually
		if (this.hasSpellState(OpcodeParams.SS_SMITEEVIL))
			this.fxqueue.removeAllEffects?.(this.services.fxSmiteEvilRef);
		// Actor.cpp:7553 shifts the unsigned phasing stat before adding target concealment.
		const concealment =
			(this.getStat(IE.IE_ETHEREALNESS) >>> 8) + (target.getStat(IE.IE_ETHEREALNESS) & 0x64);
		if (concealment && this.luckyRoll(1, 100, 0) < concealment) {
			// can we retry?
			if (!this.hasFeat(Feat.BlindFight) || this.luckyRoll(1, 100, 0) < concealment) {
				const tokens = this.services.getTokenDictionary?.() ?? new Map(); // core->GetTokenDictionary()
				tokens.set("TARGETNAME", target.getDefaultName?.() ?? "");
				if (this.services.hasFeedback?.(FT.COMBAT))
					this.services.displaymsg?.displayConstantStringName(
						HCStrings.ConcealedMiss,
						GUIColors.WHITE,
						this,
					); // Actor.cpp:7559
				attackLog("[Concealment Miss]"); // Actor.cpp:7561
				this.resetState();
				return;
			}
		}
		let roll = this.luckyRoll(1, attackRollDiceSides, 0, LR.CRITICAL);
		const criticalHitBonus = this.getStat(IE.IE_CRITICALHITBONUS) | 0; // Actor.cpp:7571,7574
		let criticalroll = roll + criticalHitBonus + criticalBonus;
		let threat = false;
		let confirmRoll = 0;
		if (this.third) {
			// IWD2 rolls separately against the weapon's adjusted threat range (Actor.cpp:7572–7582).
			const threatRangeMin = wi.critrange - criticalHitBonus;
			threat = roll >= threatRangeMin;
			criticalroll = this.luckyRoll(1, attackRollDiceSides, 0, LR.CRITICAL);
			confirmRoll = criticalroll;
			if (criticalroll < threatRangeMin || this.getStat(IE.IE_SPECFLAGS) & IE.SPECF_CRITIMMUNITY)
				criticalroll = 1;
			else criticalroll = attackRollDiceSides;
		}
		// damage type is? modify defense with damage type (Actor.cpp:7588–7706).
		// This replaces the former unwired resolveAttack host seam with the faithful
		// hit chain: dice → defense → roll → crit/miss → ModifyWeaponDamage → UseItem
		// (the attack projectile carries the Damage effect; payload applies it).
		const damagetype = hittingheader.DamageType;
		let damage = 0;
		if (hittingheader.DiceThrown < 256) {
			// another bizarre 2E feature that's unused, but working
			if (
				!this.third &&
				hittingheader.AltDiceSides &&
				target.getStat(IE.IE_MC_FLAGS) & IE.MC_LARGE_CREATURE
			) {
				// make sure not to discard other damage bonuses from above
				const dmgBon = damageBonus - hittingheader.DamageBonus + hittingheader.AltDamageBonus;
				damage += this.luckyRoll(
					hittingheader.AltDiceThrown,
					hittingheader.AltDiceSides,
					dmgBon,
					LR.DAMAGELUCK,
				);
			} else {
				damage += this.luckyRoll(
					hittingheader.DiceThrown,
					hittingheader.DiceSides,
					damageBonus,
					LR.DAMAGELUCK,
				);
			}
			if (damage <= 0) damage = 1; // bad luck, effects and/or profs on lowlevel chars
		}
		// `bool& critical` out-param of ModifyWeaponDamage (Actor.h:863): immunity/crit
		// protection/helmet aversion clear it (Actor.cpp:9748–9765), so it must stay mutable
		let critical = criticalroll >= attackRollDiceSides;
		let success = critical;
		const defense = target.getDefense(damagetype, wi.wflags, this);
		const rollMod = this.ReverseToHit ? defense : toHit;
		const tieHits = corrects(this.services, "TIEHITS-2");
		// Port deviation (rule 25; CRITCONFIRM-1): a roll in the range of the weapon only threatens, and the second roll has
		// to hit the armor too. Upstream says so above its own code (Actor.cpp:7568) and then lets the range alone decide,
		// so that a blow which missed by far was critical. Whom no critical hit can harm is the target, not the attacker.
		if (this.third && corrects(this.services, "CRITCONFIRM-1")) {
			critical =
				threat &&
				!(target.getStat(IE.IE_SPECFLAGS) & IE.SPECF_CRITIMMUNITY) &&
				resolveNonCriticalAttack({ roll: confirmRoll, rollMod, defense, toHit, tieHits });
			success = critical;
		}
		// Actor.cpp:7601–7615, extracted so the comparison is pinnable on its own (R20-TEST-01).
		if (!critical) {
			success = resolveNonCriticalAttack({
				roll,
				rollMod,
				defense,
				toHit,
				reverseToHit: this.ReverseToHit,
				tieHits,
				// autohit immobile enemies (true for atleast stun, sleep, timestop)
				immobile: target.immobile() || Boolean(target.getStat(IE.IE_STATE_ID) & IE.STATE_SLEEP),
			});
		}
		if (target.getStat(IE.IE_EXTSTATE_ID) & IE.EXTSTATE_EYE_SWORD) {
			spendEye(target, OpcodeParams.EYE_SWORD);
			success = false;
			roll = 2; // avoid chance critical misses
		}
		const gc = this.services.gameControl;
		const inDialog = gc?.inDialog?.() ?? false;
		if (this.services.hasFeedback?.(FT.TOHIT) && !inDialog) {
			// log the roll
			let leftRight;
			if (
				this.usedLeftHand &&
				(this.services.hasStringReference?.(HCStrings.AttackRollLeft) ?? false)
			) {
				leftRight = this.services.getHCString?.(HCStrings.AttackRollLeft) ?? "";
			} else {
				leftRight = this.services.getHCString?.(HCStrings.AttackRoll) ?? "";
			}
			const hitMiss = this.services.getHCString?.(success ? HCStrings.Hit : HCStrings.Miss) ?? "";
			const sign = rollMod >= 0 ? "+" : "-";
			const rollLog = `${leftRight} ${roll} ${sign} ${Math.abs(rollMod)} = ${roll + rollMod} : ${hitMiss}`;
			// Actor.cpp:7641 — displaymsg->DisplayStringName(rollLog, WHITE, this)
			this.services.displaymsg?.displayStringName(rollLog, GUIColors.WHITE, this);
		}
		let critMissThreshold = 1;
		const cmfx = this.fxqueue?.hasEffect?.(
			this.services.fxCriticalMissRef ?? { name: "CriticalMissModifier", opcode: -1 },
		);
		if (cmfx && Actor.isCriticalEffectEligible(wi, cmfx)) {
			// Actor.cpp:7648 adds the dword and assigns the result back to a signed int.
			critMissThreshold = (critMissThreshold + cmfx.Parameter1) | 0;
		}
		this.services.onDebugEvent?.({
			type: "attack-roll",
			attacker: this,
			target,
			roll,
			rollMod,
			defense,
			toHit,
			hit: success && roll > critMissThreshold,
			critical,
		});
		const rollData = { roll, rollMod, toHit, defense, damage, damagetype };
		if (roll <= critMissThreshold) {
			// critical failure
			attackLog("[Critical Miss]", rollData); // Actor.cpp:7653
			if (!inDialog) {
				this.services.displaymsg?.displayMsgAtLocation(
					HCStrings.CriticalMiss,
					FT.COMBAT,
					this,
					this,
					GUIColors.WHITE,
				); // Actor.cpp:7655
				this.verbalConstant(Verbal.CritMiss);
			}
			Actor.applyCriticalEffect(this, target, wi, false);
			if (wi.wflags & WEAPON.RANGED) {
				// no need for this with melee weapons!
				this.useItem(wi.slot, -2, target, UI_MISS | UI_NOAURA);
			} else if (this.services.hasFeature?.(GFFlags.BREAKABLE_WEAPONS) && this.InParty) {
				// break sword: a random roll on-hit in 0,5% (1d20*1d10==1) cases
				if (wi.wflags & WEAPON.BREAKABLE && (this.services.roll ?? coreRoll)(1, 10, 0) === 1) {
					this.inventory.breakItemSlot(wi.slot);
					this.inventory.equipBestWeapon(1 /* EQUIP_MELEE */);
				}
			}
			this.resetState();
			return;
		}
		if (!success) {
			// hit failed
			if (wi.wflags & WEAPON.RANGED) {
				// launch the projectile anyway
				this.useItem(wi.slot, -2, target, UI_MISS | UI_NOAURA);
			}
			this.resetState();
			attackLog("[Missed]", rollData); // Actor.cpp:7681
			return;
		}
		const md = this.modifyWeaponDamage(wi, target, damage, critical);
		damage = md.damage;
		critical = md.critical; // Actor.cpp:7686 — the by-ref out-param, not the roll
		if (isHarmlessWeapon(hittingheader, wi)) damage = 0;
		if (this.third && target.getStat(IE.IE_MC_FLAGS) & IE.MC_INVULNERABLE) {
			Log(LogLevel.COMBAT, "Actor", "Attacking invulnerable target, nulifying damage!"); // Actor.cpp:7688
			damage = 0;
		}
		if (critical) {
			// critical success
			attackLog("[Critical Hit]", { ...rollData, damage }); // Actor.cpp:7695
			if (!inDialog) {
				this.services.displaymsg?.displayMsgAtLocation(
					HCStrings.CriticalHit,
					FT.COMBAT,
					this,
					this,
					GUIColors.WHITE,
				); // Actor.cpp:7697
				this.verbalConstant(
					Verbal.CritHit,
					this.services.gameData?.getVBData?.("SPECIAL_COUNT") ?? 0,
				);
			}
			Actor.applyCriticalEffect(this, target, wi, true);
		} else {
			attackLog("[Hit]", { ...rollData, damage }); // Actor.cpp:7704 — normal success
		}
		this.useItem(
			wi.slot,
			wi.wflags & WEAPON.RANGED ? -2 : -1,
			target,
			(critical ? UI_CRITICAL : 0) | UI_NOAURA,
			damage,
		);
		this.resetState();
	}

	/** PlayArmorSound (Actor.cpp:11874–11892) — verified, unit-tested (r1578-actor-playsounds.test.js). */
	playArmorSound() {
		// don't try immediately upon loading
		if (!this.Ticks) return;
		if (this.Modified[IE.IE_STATE_ID] & IE.STATE_SILENCED) return;
		// peculiar original behaviour: always for pcs, the rest only clank if footstep sounds are on
		if (!this.svc().footstepSnds && !this.InParty) return;
		// pst is missing the resources
		if (this.svc().pstflags) return;
		const game = this.services.game;
		if (!game) return;
		if (game.combatCounter) return;
		const armorSound = this.getArmorSound();
		// Play(armorSound, Spatial, Armor, Pos) (Actor.cpp:11890)
		if (armorSound)
			this.services.playSound?.(armorSound, this.Pos, AudioPreset.SPATIAL, SFXChannel.ARMOR);
	}

	/** PlayCritDamageAnimation (Actor.cpp:2423–2433) — verified, unit-tested (r1863-actor-tail.test.js). */
	playCritDamageAnimation(type) {
		const tm = this.services.gameData?.loadTable?.("crits");
		if (!tm) return;
		// the IDs are in column 1, selected by specifics via GetCriticalType
		const row = tm.findTableValue?.(1, type);
		if (row !== -1 /* TableMgr::npos */) {
			// the animations are listed in column 0
			this.addAnimation?.(tm.queryField(row, 0), -1, 45, 1 | 2 /* AA_PLAYONCE | AA_BLEND */);
		}
	}

	/** PlayDamageAnimation (Actor.cpp:2435–2505) — verified, unit-tested (r1334-actor-statics.test.js); case-0 fall-through to blood restored, default logs (Actor.cpp:2496–2497). */
	playDamageAnimation(type, hit = true) {
		const anims = this.getAnims?.();
		if (!anims) return;
		let flags = 1; // AA_PLAYONCE
		let height = 22;
		if (this.svc().pstflags) height = 45; // empirical like in fx_visual_spell_hit
		if (damageBlendFlags[type]) flags |= 2; // AA_BLEND — Actor.cpp:194 static
		let sparkType = 0;
		let gradientType = damageGradients[type] ?? 0; // Actor.cpp:200 static
		switch (type & 255) {
			// biome-ignore lint/suspicious/noFallthroughSwitchClause: case 0 falls through to the blood case (Actor.cpp:2456–2457)
			case 0:
				// PST specific personal criticals
				if (type & 0xff00) {
					this.playCritDamageAnimation(type >> 8);
					break;
				}
			// fall through to blood (Actor.cpp:2456–2457)
			case 1:
			case 2:
			case 3: {
				// blood
				// Port deviation (rule 25; ANIMLOOK-1): the animation's own file, then bloodclr.2da
				gradientType =
					this.getAnimationFile?.()?.look?.blood ||
					anims.getBloodColor?.() ||
					damageGradients[type] ||
					0;
				const fx = this.fxqueue.hasEffectWithParam?.(this.services.fxAnimationOverrideDataRef, 2);
				if (fx) gradientType = fx.Parameter1;
				break;
			}
			case 4:
			case 5:
			case 6: // fire
				sparkType = DAMAGE.DL_FIRE; // damages.h:36
				break;
			case 7:
			case 8:
			case 9: // electricity
				sparkType = DAMAGE.DL_ELECTRICITY; // damages.h:37
				break;
			case 10:
			case 11:
			case 12: // cold
				sparkType = DAMAGE.DL_COLD; // damages.h:38
				break;
			case 13:
			case 14:
			case 15: // acid
				sparkType = DAMAGE.DL_ACID; // damages.h:39
				break;
			case 16:
			case 17:
			case 18: // disintegrate
				break;
			default:
				Log(LogLevel.ERROR, "Actor", "Unknown damage animation type: {} ({})!", type & 255, type); // Actor.cpp:2496–2497
				return;
		}
		// a kind of damage without a picture has an empty name, which is not a failure to report
		const show = (resource) => resource && this.addAnimation(resource, gradientType, height, flags);
		if (hit) show(damageMainResources[type]); // Actor.cpp:175 static
		for (let i = sparkType; i && i <= type; i++) show(damageSparks[i]); // Actor.cpp:185 static
	}

	/** PlayExistenceSounds (Actor.cpp:3894–3963) — verified, unit-tested (r1580-actor-selection-existence-sounds.test.js). */
	playExistenceSounds() {
		// only non-joinable chars can have existence sounds
		if (this.persistent()) return;
		const game = this.services.game;
		const time = game?.gameTime ?? 0;
		if (Math.floor(time / (this.Timers.nextComment || 1)) > 1) {
			// first run, not adjusted for game time yet
			this.Timers.nextComment = (this.Timers.nextComment + time) >>> 0; // Actor.cpp:3902 ieDword wrap
		}
		if (this.Timers.nextComment >= time) return;
		let delay = this.Modified[IE.IE_EXISTANCEDELAY];
		if (delay === 0xffffffff) return;
		if (delay === 0) delay = VOODOO_EXISTENCE_DELAY_DEFAULT; // voodooconst.h:38 (=300; was 30 before r1334)
		// Actor.cpp:3941/3913/3926 — delay is an ieDword stat: delay*7 wraps, time+rand wraps
		const nextDelay = () =>
			(time + RAND(Math.floor(delay / 4), Math.floor(((delay * 7) >>> 0) / 4))) >>> 0;
		// Actor.cpp:3914–3938: the audio driver's listener, then the global WithinAudibleRange.
		// Both used to be optional calls nobody supplied, so the arm never ran and nothing said
		// so (wave-16 W16-S3-02). The range law is the Core.js port itself unless a test
		// injects one; a host without a listener seam is named (rule 12) and skips the arm.
		if (typeof this.services.getListenerPosition !== "function") {
			Log(
				LogLevel.WARNING,
				"Actor",
				"PlayExistenceSounds: no getListenerPosition seam for {}",
				this.getScriptName?.() ?? "",
			);
			this.Timers.nextComment = nextDelay();
			return;
		}
		// :3902 `Point listener = { audioPoint.x, audioPoint.y }` — the driver hands back a
		// 3-D position; the range law's AngleFromPoints wants a Point.
		const audioPoint = this.services.getListenerPosition();
		const listener = new Point(audioPoint?.x ?? 0, audioPoint?.y ?? 0);
		const inAudibleRange =
			this.services.withinAudibleRange ??
			((a, dest) =>
				withinAudibleRange(a, dest, {
					hasFeature: (f) => (this.services.hasFeature ?? coreHasFeature)(f),
				}));
		if (this.Timers.nextComment && !this.immobile() && inAudibleRange(this, listener)) {
			const strref = this.getVerbalConstant(Verbal.Existence1, 5);
			if (strref == null || strref === -1) {
				this.Timers.nextComment = nextDelay();
				return;
			}
			const sb = this.services.getStringBlock?.(strref);
			if (!sb?.Sound) {
				this.Timers.nextComment = nextDelay();
				return;
			}
			// Play(sb.Sound, SpatialVoice, Char0, Pos) (Actor.cpp:3951)
			const handle = this.services.playSound?.(
				sb.Sound,
				this.Pos,
				AudioPreset.SPATIAL_VOICE,
				SFXChannel.CHAR0,
			);
			const length = handle?.getLengthMs?.() ?? 0;
			if (length > 0) this.setAnimatedTalking(length);
		}
		this.Timers.nextComment = nextDelay();
	}

	/** PlayHitSound (Actor.cpp:4828–4941) — verified, unit-tested (r1579-actor-hitswing-sounds.test.js). */
	playHitSound(resdata, damagetype, suffix) {
		const own = hitSounds.get(damagetype) ?? (blowSounds ? blowSound(this, damagetype) : undefined);
		if (own !== undefined) {
			if (own) this.services.playSound?.(own, this.Pos, AudioPreset.SPATIAL, SFXChannel.HITS);
			return;
		}
		let type;
		let levels = true;
		// SOUND column in ee dmgtypes.2da
		switch (damagetype) {
			case DAMAGE.DAMAGE_PIERCING:
				type = 1;
				break;
			case DAMAGE.DAMAGE_SLASHING:
				type = 2;
				break;
			case DAMAGE.DAMAGE_CRUSHING:
				type = 3;
				break;
			case DAMAGE.DAMAGE_MISSILE:
				type = 4;
				break;
			case DAMAGE.DAMAGE_ELECTRICITY:
				type = 5;
				levels = false;
				break;
			case DAMAGE.DAMAGE_COLD:
				type = 6;
				levels = false;
				break;
			case DAMAGE.DAMAGE_MAGICCOLD: // and DAMAGE_CRUSHINGMISSILE
				if (this.third) type = 3;
				else {
					type = 6;
					levels = false;
				}
				break;
			case DAMAGE.DAMAGE_MAGIC:
				type = 7;
				levels = false;
				break;
			case DAMAGE.DAMAGE_STUNNING:
				type = -3;
				break;
			case DAMAGE.DAMAGE_FIRE: // the only odd one out
				// Play("FIRE", Spatial, Hits, Pos) (Actor.cpp:4871)
				this.services.playSound?.("FIRE", this.Pos, AudioPreset.SPATIAL, SFXChannel.HITS);
				return;
			case DAMAGE.DAMAGE_MAGICFIRE: // and DAMAGE_PIERCINGMISSILE
				if (this.third) type = 4;
				else {
					// Play("FIRE", Spatial, Hits, Pos) (Actor.cpp:4877)
					this.services.playSound?.("FIRE", this.Pos, AudioPreset.SPATIAL, SFXChannel.HITS);
					return;
				}
				break;
			default:
				return; // other
		}
		let armor = 0;
		if (resdata) {
			let animid = this.BaseStats[IE.IE_ANIMATION_ID];
			if (this.services.hasFeature?.(GFFlags.ONE_BYTE_ANIMID)) animid &= 0xff;
			const section = String(animid);
			if (type < 0) type = -type;
			else armor = resdata.getKeyAsInt?.(section, "armor", 0) ?? 0;
			if (armor < 0 || armor > 35) return;
		} else {
			// hack for stun (always first armortype)
			if (type < 0) type = -type;
			else armor = this.Modified[IE.IE_ARMOR_TYPE];
		}
		let Sound;
		if (this.services.hasFeature?.(GFFlags.IWD2_SCRIPTNAME)) {
			// TODO: RE and unhardcode, especially the "armor" mapping
			if (type > 5) type = 5;
			armor = this.Modified[IE.IE_ARMOR_TYPE];
			switch (armor) {
				case ArmorType.NO_ARMOR:
					armor = 5;
					break;
				case ArmorType.LIGHT_ARMOR:
					armor = (this.services.roll ?? coreRoll)(1, 2, 1);
					break;
				case ArmorType.MEDIUM_ARMOR:
					armor = 1;
					break;
				case ArmorType.HEAVY_ARMOR:
					armor = 7;
					break;
				default:
					armor = 6;
					break;
			}
			Sound = `H_${dmgTypes[type - 1]}_${armorTypes[armor]}${RAND(1, 3)}`; // Actor.cpp:4823–4824 statics
		} else if (levels) {
			// Actor.cpp:4937 — third arg is `suffix ? '1' : 0` as {:c}: int 0 writes a NUL byte,
			// which truncates the FixedSizeString<8> C-string, so no suffix char at all
			Sound = `HIT_0${type}${String.fromCharCode(armor + 65)}${suffix ? "1" : ""}`;
		} else {
			Sound = `HIT_0${type}${suffix ? "1" : ""}`; // same NUL-truncation, Actor.cpp:4939
		}
		// Play(Sound, Spatial, Hits, Pos) (Actor.cpp:4942)
		this.services.playSound?.(Sound, this.Pos, AudioPreset.SPATIAL, SFXChannel.HITS);
	}

	/** PlaySelectionSound (Actor.cpp:3755–3804) — verified, unit-tested (r1580-actor-selection-existence-sounds.test.js). */
	playSelectionSound(force = false) {
		this.playedCommandSound = false;
		// pst uses a slider in lieu of buttons, so the frequency value is off by 1
		let frequency = (this.svc().selectionSndFreq ?? 0) + (this.svc().pstflags ? 1 : 0);
		if (force || (!this.svc().pstflags && frequency > 2)) frequency = 5;
		switch (frequency) {
			case 1:
				return;
			case 2:
				if (RAND(1, 100) > 20) return;
				break;
			case 3: // pst-only
				if (RAND(1, 100) > 50) return;
				break;
			case 4:
				if (RAND(1, 100) > 80) return;
				break;
			default:
				break;
		}
		// drop the rare selection comment a small % of the time
		let found = false;
		const rareSelectChance = this.services.gameData?.getMiscRule?.("RARE_SELECT_CHANCE") ?? 5;
		if (this.InParty && RAND(1, 100) <= rareSelectChance) {
			const numRareSelects = this.services.gameData?.getVBData?.("RARE_SELECT_SOUNDS") ?? 0;
			found = this.verbalConstant(Verbal.SelectRare, numRareSelects, DSF.CIRCLE);
		} else {
			// in some games there are fewer soundset slots/files than the VBs
			const key = this.PCStats?.SoundSet ? "MC_SELECT_SOUNDS" : "SELECT_SOUNDS";
			const numSelects = this.services.gameData?.getVBData?.(key) ?? 0;
			found = this.verbalConstant(Verbal.Select, numSelects, DSF.CIRCLE);
		}
		// if nothing was found, fall back to 2da/ini sounds
		if (!found) {
			const sound = { ref: "" };
			this.getSoundFromFile(sound, Verbal.Select);
			// Play(sound, EnvVoice, Char0+InParty-1) — no position (Actor.cpp:3801–3802)
			const selChannel = (SFXChannel.CHAR0 + (this.InParty ?? 0) - 1) & 0xff;
			this.services.playSound?.(sound.ref, null, AudioPreset.ENV_VOICE, selChannel);
		}
	}

	/** PlaySwingSound (Actor.cpp:4969–5025) — verified, unit-tested (r1579-actor-hitswing-sounds.test.js). */
	playSwingSound(wi) {
		// VBs: there's the 4 attack ones, but there's 5 in the 2da (attack + 3x melee + shoot)
		const sound = { ref: "" };
		const stance = this.getStance?.();
		// Port deviation (rule 25; ANIMSOUND-1): where the animation lists its sounds, each belongs to one movement, and
		// "attack" is for those without another. Upstream's two would be the same cry twice.
		if (!this.getAnimationSounds(SWING_VERBALS.get(stance))?.length) {
			this.getSoundFrom2DA(sound, Verbal.Attack0);
			// Play(sound, Spatial, Swings, Pos) (Actor.cpp:4975)
			this.playAtPicture(sound.ref, "attack", SFXChannel.SWINGS);
		}
		// the CRE attack was played only if the itemtype was 0/misc (TobEx/Infinity Sounds prefer both)
		const vb = SWING_VERBALS.get(stance) ?? Verbal.count;
		if (vb === Verbal.count) {
			Log(
				LogLevel.WARNING,
				"Actor",
				"Unknown attack stance detected ({}) for {}, not playing creature swing sound!",
				stance,
				this.getLongName?.() ?? "",
			); // Actor.cpp:4996
		}
		if (vb !== Verbal.count) {
			// limit to once per round so high APR actors don't spam
			if (!this.InParty || this.attackcount === this.attacksperround) {
				this.verbalConstant(vb);
			}
			// retry with 2da for soundsets, since they only checked one thing
			const sound2 = { ref: "" };
			this.getSoundFromFile(sound2, vb);
			if (sound.ref !== sound2.ref)
				this.playAtPicture(sound2.ref, ANIMATION_SOUND_SLOTS[vb], SFXChannel.SWINGS); // :5010
		}
		// finally actual swing sounds (Actor.cpp:5016–5024)
		const itemType = wi.itemtype;
		const isCount = this.services.gameData?.getSwingCount?.(itemType) ?? -2;
		if (isCount !== -2) {
			// swing sounds start at column 3 (index 2); AnimRef() is an empty temporary,
			// so the PST 'xA' remap in GetItemSound is skipped (GameData.cpp:440)
			const isChoice = (this.services.roll ?? coreRoll)(1, isCount, -1) + 2;
			const r = this.services.gameData?.getItemSound?.(itemType, "", isChoice);
			if (!r?.ok) return;
			sound.ref = r.sound;
		}
		// Actor.cpp:5024 — also replays Attack0 when isCount == -2; Play(sound, Spatial, Swings, Pos)
		this.services.playSound?.(sound.ref, this.Pos, AudioPreset.SPATIAL, SFXChannel.SWINGS);
	}

	/** PlayWalkSound (Actor.cpp:4720–4754) — verified, unit-tested (r1578-actor-playsounds.test.js). */
	playWalkSound() {
		const thisTime = this.services.getMilliseconds?.() ?? 0;
		if (thisTime < (this.Timers.nextWalkSound ?? 0)) return;
		// Port deviation (rule 25; FOOTSTEP-1): the animation's own file names the steps of some creatures, and times all
		const own = this.getAnimationFile()?.steps;
		const named = typeof own?.sound === "string";
		let chosenWalkSnd = named ? own.count : (this.getAnims?.()?.getWalkSoundCount?.() ?? 0);
		if (!chosenWalkSnd) return;
		chosenWalkSnd = (this.services.roll ?? coreRoll)(1, chosenWalkSnd, -1);
		const walkSound = named ? own.sound : (this.getAnims?.()?.getWalkSound?.() ?? "");
		let Sound = this.area?.resolveTerrainSound?.(walkSound, this.Pos) ?? "";
		if (!Sound) Sound = walkSound;
		if (!Sound || isStar(Sound)) return;
		const soundBase = Sound;
		let suffix = "";
		const l = Sound.length & 0xff; // Actor.cpp:4734 — uint8_t length (wraps mod 256)
		// IWD1, HOW, IWD2 sometimes append numbers here, not letters
		if (this.services.hasFeature?.(GFFlags.SOUNDFOLDERS) && Sound.startsWith("FS_")) {
			suffix = String.fromCharCode(chosenWalkSnd + 0x31);
		} else if (chosenWalkSnd) {
			suffix = String.fromCharCode(chosenWalkSnd + 0x60); // 'a'-'g'
		}
		if (l < 8 && suffix) {
			Sound = `${soundBase.slice(0, 8)}${suffix}`;
		}
		// Play(Sound, Spatial, InParty ? WalkChar : WalkMonster, Pos) (Actor.cpp:4746–4747)
		const walkChannel = this.InParty ? SFXChannel.WALK_CHAR : SFXChannel.WALK_MONSTER;
		const handle = this.services.playSound?.(Sound, this.Pos, AudioPreset.SPATIAL, walkChannel);
		// half a tick less, so that the tick itself is not missed; a sound that did not play is tried again at once, as upstream
		const length =
			handle && own?.ticks
				? ((own.ticks - 0.5) * 1000) / (this.services.defaultTicksPerSec ?? 15)
				: (handle?.getLengthMs?.() ?? 0);
		// Port deviation (WALKSOUND-1): Actor.cpp:4752 narrows to ieDword. Upstream's steady_clock
		// (globals.h:161–165) fits it; the host's calendar time does not, so the narrowed value was
		// always in the past and a walker played a step on every tick, filling all channels.
		this.Timers.nextWalkSound = thisTime + length;
	}

	/** PlayWarCry (Actor.cpp:3806–3817) — verified, unit-tested (r1578-actor-playsounds.test.js). */
	playWarCry(range) {
		if (!this.svc().warCries) return;
		const found = this.verbalConstant(Verbal.BattleCry, range, DSF.CIRCLE);
		// for monsters also try their 2da/ini file sounds
		if (!found && !this.InParty) {
			const sound = { ref: "" };
			this.getSoundFromFile(sound, Verbal.BattleCry);
			// Play(sound, Spatial, Monster, Pos) (Actor.cpp:3816)
			this.services.playSound?.(sound.ref, this.Pos, AudioPreset.SPATIAL, SFXChannel.MONSTER);
		}
	}

	/** ProcessKillXP (Actor.cpp:5611–5649) — party, controlled-summon and familiar kills share
	 * the victim's XPVALUE as divided combat XP (CR-resolved only with CHALLENGERATING); PC
	 * kills also count in the killer's stats; party members and IWD2 kegs grant nothing.
	 * — verified, unit-tested (actor-constants.test.js). */
	processKillXP(killerActor, grantXP) {
		if (this.InParty || !grantXP || !killerActor) return false;
		const race = this.getStat(IE.IE_RACE);
		// exclude iwd2 kegs, war drums and the like
		const isKeg = this.third && (race === 190 || (race === 0 && this.getStat(IE.IE_GENERAL) === 0));
		if (isKeg) return false;
		let grant = false;
		// pc kills grant xp
		if (killerActor.InParty > 0) {
			// adjust kill statistics here
			let xp = this.Modified[IE.IE_XPVALUE];
			if (this.third) xp = this.services.game?.getXPFromCR?.(xp) ?? xp;
			const stat = killerActor.PCStats;
			if (stat) stat.notifyKill(xp, this.ShortStrRef);
			grant = true;
		}
		// friendly party summons' kills also grant xp
		if (
			killerActor.Modified[IE.IE_SEX] === IE.SEX_SUMMON &&
			killerActor.Modified[IE.IE_EA] === IE.EA_CONTROLLED
		) {
			grant = true;
		} else if (killerActor.Modified[IE.IE_EA] === IE.EA_FAMILIAR) {
			// familiar's kills also grant xp
			grant = true;
		}
		if (!grant) return false;
		// finally give experience to party, taking CR into account if needed
		// Game.h:38–40: SX_DIVIDE 1, SX_CR 2, SX_COMBAT 4 (literals: Game.js imports this module).
		// These were swapped until r1324, so every BG2 kill shared XP through the CR table.
		let shareXP = 1 | 4; // SX_DIVIDE | SX_COMBAT
		if (this.services.hasFeature?.(GFFlags.CHALLENGERATING)) shareXP |= 2; // SX_CR
		this.services.game?.shareXP?.(this.Modified[IE.IE_XPVALUE], shareXP);
		return true;
	}

	/** ReactToDeath (Actor.cpp:3633–3669) — death.2da: 0 → React, 1 → ReactSpecific, else a
	 * random sound from the Explode list; without the table (IWDs) the SPECIAL_COUNT React.
	 * Audio is a skipped seam (boot plan): the Dialog preset/Char channel are not modelled.
	 * — verified, unit-tested (actor-verify.test.js). */
	reactToDeath(deadname) {
		const tm = this.services.gameData?.loadTable?.("death");
		if (!tm) {
			// iwds don't have joinable npcs, so they don't ship a death.2da
			this.verbalConstant(
				Verbal.React,
				this.services.gameData?.getVBData?.("SPECIAL_COUNT") ?? 0,
				DSF.QUEUE,
			);
			return 0;
		}
		// lookup value based on died's scriptingname and ours
		const value = tm.queryField(this.getScriptName(), deadname);
		if (value[0] === "0") {
			this.verbalConstant(Verbal.React, 1, DSF.QUEUE);
			return 0;
		} else if (value[0] === "1") {
			this.verbalConstant(Verbal.ReactSpecific, 1, DSF.QUEUE);
			return 0;
		}
		// there can be several entries to choose from, eg.: NOR103,NOR104,NOR105 — Explode
		// trims leading/trailing blanks and keeps empty fields (String.h:121–157)
		const elements = explode(value);
		const count = elements.length;
		if (count <= 0) return 0;
		const choice = (this.services.roll ?? coreRoll)(1, count, -1);
		const resRef = elements[choice];
		// Play(resRef, Dialog, Char0+InParty-1) — no position (Actor.cpp:3662–3663)
		const channel = (SFXChannel.CHAR0 + (this.InParty ?? 0) - 1) & 0xff;
		const handle = this.services.playSound?.(resRef, null, AudioPreset.DIALOG, channel);
		if (!handle) return 0;
		return handle.getLengthMs?.() ?? 0;
	}

	/**
	 * The hit points that the constitution gives, by class and level: the first half of RefreshHP (Actor.cpp:2935–2992).
	 * Port deviation (rule 25; CONHP-1): loading (:6239) and saving (CREImporter.cpp:2040) ask it too, with `modified` false.
	 * Upstream counts all levels there, and of a dual class the active one, so Nalia came wounded and high levels were healed.
	 */
	conHitPoints(modified = true) {
		const stats = modified ? this.Modified : this.BaseStats;
		if (!modified) {
			if (!this.hasPlayerClass()) return 0;
			if (this.BaseStats[IE.IE_STATE_ID] & IE.STATE_NOSAVE && this.Timers.checkHP === 2) return 0;
		}
		// calculate the hp bonus for each level (single/dual/multi class rules per upstream)
		let bonus;
		let bonlevel = this.getXPLevel(modified);
		const bonindex = this.BaseStats[IE.IE_CLASS] - 1;
		const maxLevelForHpRoll = this.services.maxLevelForHpRoll ?? [];
		// we must limit the levels to the max allowable
		if (!this.third && bonlevel > (maxLevelForHpRoll[bonindex] ?? 0))
			bonlevel = maxLevelForHpRoll[bonindex] ?? 0;
		if (this.isDualClassed()) {
			let oldbonus = 0;
			// just the old constitution bonus
			let oldlevel = this.isDualSwap?.()
				? this.BaseStats[IE.IE_LEVEL]
				: this.BaseStats[IE.IE_LEVEL2];
			bonlevel = this.isDualSwap?.() ? this.BaseStats[IE.IE_LEVEL2] : this.BaseStats[IE.IE_LEVEL];
			oldlevel =
				oldlevel > (maxLevelForHpRoll[bonindex] ?? 0)
					? (maxLevelForHpRoll[bonindex] ?? 0)
					: oldlevel;
			// give the bonus only for the levels where there were actually rolls
			if (oldlevel === (maxLevelForHpRoll[bonindex] ?? 0)) {
				bonlevel = 0;
			} else {
				bonlevel -= oldlevel; // the actual number of "rolling" levels for the new bonus
				if (bonlevel + oldlevel > (maxLevelForHpRoll[bonindex] ?? 0))
					bonlevel = (maxLevelForHpRoll[bonindex] ?? 0) - oldlevel;
			}
			if (bonlevel < 0) bonlevel = 0;
			if (stats[IE.IE_MC_FLAGS] & (IE.MC_WAS_FIGHTER | IE.MC_WAS_RANGER)) {
				oldbonus =
					this.services.getConstitutionBonus?.(this.services.statConHpWarrior, stats[IE.IE_CON]) ??
					0;
			} else {
				oldbonus =
					this.services.getConstitutionBonus?.(this.services.statConHpNormal, stats[IE.IE_CON]) ??
					0;
			}
			bonus = oldbonus * oldlevel;
			// but if the class is already reactivated ...
			if (!this.isDualInactive?.()) {
				// add in the bonus for the levels of the new class (no warrior-to-warrior duals)
				if (stats[IE.IE_MC_FLAGS] & (IE.MC_WAS_FIGHTER | IE.MC_WAS_RANGER)) {
					bonus +=
						bonlevel *
						(this.services.getConstitutionBonus?.(
							this.services.statConHpNormal,
							stats[IE.IE_CON],
						) ?? 0);
				} else {
					bonus += this.getHpAdjustment(bonlevel, modified, !modified);
				}
			}
		} else {
			// Port deviation (rule 25; CONHP-1): upstream lets the hit points that are left decide on the bonus, so those of
			// a wounded weakling went up and down at every refresh.
			bonus = this.getHpAdjustment(bonlevel, modified, !modified);
		}
		return bonus;
	}

	/** RefreshHP (Actor.cpp:2931–3008) — verified, unit-tested (r1566-actor-refreshhp.test.js). */
	refreshHP() {
		let bonus = this.conHitPoints();
		if (bonus < 0 && this.Modified[IE.IE_MAXHITPOINTS] + bonus <= 0)
			bonus = 1 - this.Modified[IE.IE_MAXHITPOINTS];
		// we still apply the maximum bonus to dead characters, but don't apply to current HP
		this.Modified[IE.IE_MAXHITPOINTS] += bonus;
		// temporary con bonuses also modify current HP; this can kill! (EE behavior)
		// but skip on game load, while old bonuses are still re-applied
		if (
			!(this.BaseStats[IE.IE_STATE_ID] & IE.STATE_DEAD) &&
			this.Timers.checkHP !== 2 &&
			bonus !== this.Timers.lastConBonus
		) {
			this.setBaseHP(this.BaseStats[IE.IE_HITPOINTS] + bonus - (this.Timers.lastConBonus ?? 0));
		}
		this.Timers.lastConBonus = bonus;
	}

	/** RefreshPCStats (Actor.cpp:3041–3166) — verified, unit-tested (r1558-actor-refreshpcstats.test.js). */
	refreshPCStats() {
		this.refreshHP();
		// handle intoxication
		const game = this.services.game;
		const intoxMod = this.services.gameData?.loadTable?.("intoxmod", true);
		const intoxCon = this.services.gameData?.loadTable?.("intoxcon", true);
		let intoxLuck = 0; // applied further down with other luck modifiers
		let intoxMorale = 0;
		if (this.BaseStats[IE.IE_INTOXICATION] > 0 && intoxCon) {
			const con = String(this.getStat(IE.IE_CON));
			const rate = Math.min(100, intoxCon.queryFieldSigned(con, "RECOVERY_RATE"));
			if (!(game.gameTime % ((this.services.defaultTicksPerSec ?? 15) * rate)))
				this.BaseStats[IE.IE_INTOXICATION]--;
		}
		if (this.BaseStats[IE.IE_INTOXICATION] > 0 && intoxMod) {
			const intoxLevel = String(this.BaseStats[IE.IE_INTOXICATION]);
			intoxLuck = intoxMod.queryFieldSigned(intoxLevel, "LUCK");
			intoxMorale = intoxMod.queryFieldSigned(intoxLevel, "MORALE");
		}
		// the cutoff is at half of max, coinciding with where the intoxmod penalties start
		if (this.BaseStats[IE.IE_INTOXICATION] >= 50) this.addPortraitIcon(PI.DRUNK);
		else this.disablePortraitIcon(PI.DRUNK); // was an unset service: the icon never cleared
		// morale recovery every xth AI cycle ... except for pst pcs
		const mrec = this.getStat(IE.IE_MORALERECOVERYTIME);
		if (mrec) {
			if (this.shouldModifyMorale() && !(game.gameTime % mrec)) {
				// Actor.cpp:3074 — `int morale = (signed) BaseStats[IE_MORALE]`
				const morale = this.BaseStats[IE.IE_MORALE] | 0;
				if (morale < 10) this.newBase(IE.IE_MORALE, 1 + intoxMorale, MOD_TYPE.ADDITIVE);
				else if (morale > 10 + intoxMorale)
					this.setBase(IE.IE_MORALE, this.getBase(IE.IE_MORALE) - 1);
			}
		} else {
			this.setBase(IE.IE_MORALE, 10);
		}
		// get the wspattack bonuses for proficiencies
		const header = this.getWeapon(false);
		if (header && !this.third) {
			// haste and monk bonuses are added on top, later
			let defaultattacks = 2 + 2 * this.isDualWielding();
			const se = this.getStyleExtraAPR();
			const bonus = se.apr;
			if (bonus) {
				// in bg2 the proficiency and warrior level bonus is added after effects
				defaultattacks += bonus;
				if (se.isEligible) {
					const mod = this.Modified[IE.IE_NUMBEROFATTACKS] - this.BaseStats[IE.IE_NUMBEROFATTACKS];
					this.BaseStats[IE.IE_NUMBEROFATTACKS] = defaultattacks;
					if (this.fxqueue.hasEffectWithParam?.(this.services.fxAttacksPerRoundModifierRef, 1)) {
						this.Modified[IE.IE_NUMBEROFATTACKS] += bonus; // launcher sets base APR, no default
					} else {
						this.Modified[IE.IE_NUMBEROFATTACKS] = this.BaseStats[IE.IE_NUMBEROFATTACKS] + mod;
					}
				} else {
					this.setBase(IE.IE_NUMBEROFATTACKS, defaultattacks);
				}
			} else {
				// unproficient user - force defaultattacks
				this.setBase(IE.IE_NUMBEROFATTACKS, defaultattacks);
			}
		}
		// apply the intelligence and wisdom bonus to lore
		this.Modified[IE.IE_LORE] +=
			(this.services.getLoreBonus?.(0, this.Modified[IE.IE_INT]) ?? 0) +
			(this.services.getLoreBonus?.(0, this.Modified[IE.IE_WIS]) ?? 0);
		this.updateFatigue();
		// add luck bonus from difficulty and drinking
		this.Modified[IE.IE_LUCK] += (this.svc().difficultyLuckMod ?? 0) + intoxLuck;
		// regenerate actors with high enough constitution
		const rate = this.getConHealAmount() >>> 0; // Actor.cpp:3128–3129 — unsigned GameTime modulo
		if (rate && !(game.gameTime % rate)) {
			this.newBase(IE.IE_HITPOINTS, 1, MOD_TYPE.ADDITIVE);
			if (
				this.services.hasFeature?.(GFFlags.ONSCREEN_TEXT) &&
				this.InParty &&
				this.Modified[IE.IE_HITPOINTS] < this.Modified[IE.IE_MAXHITPOINTS]
			) {
				// eeeh, no token (Heal: 1)
				this.overHead.setText(
					`${this.services.getString?.(ieStrRef.HEAL) ?? "Heal"} 1`, // ieStrRef.HEAL = 28895
				);
			}
		}
		// adjust thieving skills with dex and race (Actor.cpp:3138–3153). Upstream
		// does this inline, and so does the port now (the former adjustThievingSkills
		// seam is gone). GetSkillBonus reads skilldex/skillrac
		// (absent on the demo disc → 0 there, faithful for full installs).
		this.Modified[IE.IE_PICKPOCKET] += this.getSkillBonus(1);
		if (this.Modified[IE.IE_RACE] === 153 && !this.third) {
			this.Modified[IE.IE_PICKPOCKET] += 20; // tieflings: hardcoded, no table row
		}
		this.Modified[IE.IE_LOCKPICKING] += this.getSkillBonus(2);
		// iwd2 governs these by other stats (int) or lacks them (set traps)
		if (!this.third) {
			this.Modified[IE.IE_TRAPS] += this.getSkillBonus(3);
			this.Modified[IE.IE_DETECTILLUSIONS] += this.getSkillBonus(6);
			this.Modified[IE.IE_SETTRAPS] += this.getSkillBonus(7);
		}
		this.Modified[IE.IE_STEALTH] += this.getSkillBonus(4);
		this.Modified[IE.IE_HIDEINSHADOWS] += this.getSkillBonus(5);
		if (this.third) {
			let lay = this.getPaladinLevel();
			if (lay) {
				const mod = this.getAbilityBonus(IE.IE_CHR, this.Modified[IE.IE_CHR]);
				if (mod > 1) lay *= mod;
			}
			this.BaseStats[IE.IE_LAYONHANDSAMOUNT] = lay;
			this.Modified[IE.IE_LAYONHANDSAMOUNT] = lay;
		}
	}

	/** ReinitQuickSlots (Actor.cpp:6033–6139) — verified, unit-tested (r1866-actor-derived-quickslots.test.js). */
	reinitQuickSlots() {
		if (!this.PCStats) return;
		const Inv = this.inventory.constructor;
		const quickSlot = Inv.getQuickSlot();
		const qslots = this.PCStats.QSlots ?? [];
		let i = qslots.length;
		while (i--) {
			let slot;
			const which = this.iWD2GemrbQslot(i);
			switch (which) {
				case 16:
				case 17:
				case 18:
				case 19: // ACT_WEAPON1-4
					this.checkWeaponQuickSlot(which - 16);
					slot = 0;
					break;
				case 9: // ACT_QSLOT1
					slot = quickSlot;
					break;
				case 11: // ACT_QSLOT2
					slot = quickSlot + 1;
					break;
				case 12: // ACT_QSLOT3
					slot = quickSlot + 2;
					break;
				case 10: // ACT_QSLOT4
					slot = quickSlot + 3;
					break;
				case 31: // ACT_QSLOT5
					slot = quickSlot + 4;
					break;
				case 60: // ACT_IWDQITEM
					slot = quickSlot;
					break;
				case 61:
					slot = quickSlot + 1;
					break;
				case 62:
					slot = quickSlot + 2;
					break;
				case 63:
					slot = quickSlot + 3;
					break;
				case 64:
					slot = quickSlot + 4;
					break;
				default:
					slot = 0;
			}
			if (!slot) continue;
			// if magic items are equipped the equipping info doesn't change (afaik)
			// if slot is empty, reset quickslot to 0xffff/0xffff
			if (this.inventory.isSlotEmpty(slot)) {
				this.setupQuickSlot(which, 0xffff, 0xffff);
			} else {
				const si = this.PCStats.getSlotAndIndex(which);
				if (si.slot !== slot || si.headerindex === 0xffff) {
					// if slot just became filled, set it to filled
					this.setupQuickSlot(which, slot, 0);
				}
			}
		}
		// these are always present
		this.checkWeaponQuickSlot(0);
		this.checkWeaponQuickSlot(1);
		if (this.weapSlotCount > 2) {
			for (let j = 2; j < this.weapSlotCount; j++) this.checkWeaponQuickSlot(j);
		} else {
			// disabling quick weapon slots for certain classes
			for (let j = 0; j < 2; j++) {
				const which = 18 + j; // ACT_WEAPON3 + i
				if (qslots[j + 3] !== which) this.setupQuickSlot(which, 0xffff, 0xffff);
			}
		}
	}

	/** RemoveVVCells (Actor.cpp:9332–9342) — verified, unit-tested (r1550-actor-vvc-cluster.test.js). */
	removeVVCells(vvcIdx) {
		for (const vvc of this.getVVCCells(overrideVVC(this, vvcIdx))) {
			vvc.setPhase?.(2 /* P_RELEASE */);
		}
	}

	/** RequiresUMD (Actor.cpp:9479–9513) — verified, unit-tested (r1562-actor-umd-cluster.test.js). */
	requiresUMD(item) {
		if (!this.third) return false;
		if (item.ItemType !== IT_WAND && item.ItemType !== IT_SCROLL) return false;
		// repeat usability checks in case a thief/bard got access via multiclassing
		if (!this.getThiefLevel() && !this.getBardLevel()) return false;
		// go through each class and check again
		let levelSum = this.BaseStats[IE.IE_CLASSLEVELSUM];
		for (let i = 0; i < ISCLASSES; i++) {
			if (!levelSum) break;
			const level = this.getClassLevel(i);
			if (!level) continue;
			levelSum -= level;
			// check if this class grants usability (stolen from CheckUsability)
			const classBit = 1 << ((this.services.classesiwd2 ?? [])[i] - 1);
			const itemvalue = item.UsabilityBitmask;
			if (classBit & ~itemvalue) return false;
		}
		return true;
	}

	/** ResetMC (Actor.cpp:10644–10655) — verified, unit-tested (state-cluster.test.js). */
	resetMC() {
		if (this.creVersion === CREVersion.V2_2) {
			this.multiclass = 0;
		} else {
			const cls = this.BaseStats[IE.IE_CLASS] - 1;
			const classcount = this.services.classcount ?? 0;
			if (cls >= classcount) {
				this.multiclass = 0;
			} else {
				this.multiclass = this.services.multiclassIDs?.[cls] ?? 0;
			}
		}
	}

	/** ResetState (Actor.cpp:11034–11040) — verified, unit-tested (state-cluster.test.js). */
	resetState() {
		this.cureInvisibility();
		this.cureSanctuary();
		this.setModal(0 /* Modal::None */);
		this.resetCommentTime();
	}

	/** RestoreSpellLevel (Actor.cpp:9364–9386) — verified, unit-tested (r1628-wave7-pins.test.js). */
	restoreSpellLevel(maxlevel, type) {
		const level = maxlevel | 0; // Actor.cpp:9379 — int loop counter
		if (level <= 0) return 0;
		let typemask;
		switch (type) {
			case 0: // allow only mage
				typemask = ~2;
				break;
			case 1: // allow only cleric
				typemask = ~1;
				break;
			default: // allow any (including innates)
				typemask = ~0;
		}
		const book = this.spellbook ?? this.services.spellbook;
		// Actor.cpp:9379–9385 searches the same level each iteration. A miss cannot
		// change the result of the next read-only lookup (Spellbook.cpp:814–836).
		const cms = book?.findUnchargedSpell?.(typemask, level);
		if (!cms) return 0;
		book.chargeSpell?.(cms);
		return level;
	}

	/** SeeAnyOne (Actor.cpp:11141–11169) — verified, unit-tested (actor-targeting.test.js); seenby range defaults to VOODOO_VISUAL_RANGE=28 (Scriptable.cpp:34), was 0. */
	seeAnyOne(enemy, seenby) {
		if (!this.area) return false;
		let flag = (seenby ? 0 : GA.NO_HIDDEN) | GA.NO_DEAD | GA.NO_UNSCHEDULED | GA.NO_SELF;
		if (enemy) {
			const ea = this.getSafeStat(IE.IE_EA);
			if (ea >= 200 /* EA_EVILCUTOFF */) {
				flag |= GA.NO_ENEMY | GA.NO_NEUTRAL;
			} else if (ea <= IE.EA_GOODCUTOFF) {
				flag |= GA.NO_ALLY | GA.NO_NEUTRAL;
			} else {
				return false; // neutrals got no enemy
			}
		}
		const range = seenby
			? Scriptable.VOODOO_VISUAL_RANGE / 2 // Scriptable.cpp:34
			: Math.trunc(this.getVisualRange() / 2);
		const visActors = this.area.getAllActorsInRadius?.(this.Pos, flag, range, this) ?? [];
		let seeEnemy = false;
		// we need to look harder if we look for seenby anyone
		for (const toCheck of visActors) {
			if (seenby) {
				if (withinRange(toCheck, this.Pos, Math.trunc(toCheck.getVisualRange() / 2)))
					seeEnemy = true;
			} else {
				seeEnemy = true;
			}
		}
		return seeEnemy;
	}

	/** SetActionButtonRow (Actor.cpp:9155–9160) — verified, unit-tested (small-leaf-batch.test.js). */
	setActionButtonRow(ar) {
		for (let i = 0; i < GUIBT_COUNT; i++) {
			this.PCStats.QSlots[i] = ar[i];
		}
	}

	/** SetAnimatedTalking (Actor.cpp:11810–11814) — verified, unit-tested (actor-reticle.test.js). */
	setAnimatedTalking(length) {
		this.Timers.remainingTalkSoundTime = Math.max(this.Timers.remainingTalkSoundTime ?? 0, length);
		this.Timers.lastTalkTimeCheckAt = this.services.getMilliseconds?.() ?? 0;
	}

	/** SetAnimationID (Actor.cpp:347–435) — verified, unit-tested (r1573-actor-setanimationid.test.js; fixes: PST warning COLORCOUNT guard :367, {:#04x} moverate key :410, restored no-moverate MESSAGE :413). */
	setAnimationID(animID) {
		// if the palette is locked, then it will be transferred to the new animation
		let recover = null;
		let paletteResRef = "";
		this.clearCurrentStanceAnims();
		const oldAnims = this.getAnims?.();
		if (oldAnims) {
			if (oldAnims.paletteLocked) recover = oldAnims.PartPalettes?.[0 /* PaletteType::MAIN */];
			// take ownership so the palette won't be deleted
			if (recover) {
				paletteResRef = oldAnims.PaletteResRef?.[0] ?? "";
				if (recover.isNamed?.()) recover = this.services.gameData?.getPalette?.(paletteResRef);
			}
		}
		// hacking PST no palette
		if (this.services.hasFeature?.(GFFlags.ONE_BYTE_ANIMID) && (animID & 0xf000) === 0xe000) {
			if (this.BaseStats[IE.IE_COLORCOUNT]) {
				Log(
					LogLevel.WARNING,
					"Actor",
					// Actor.cpp:371 — upstream's {:#x} hex format, pre-rendered
					"Animation ID 0x{} is supposed to be real colored (no recoloring), patched creature",
					animID.toString(16),
				);
			}
			this.BaseStats[IE.IE_COLORCOUNT] = 0;
		}
		const anims = this.services.createCharAnimations?.(
			animID & 0xffff,
			this.BaseStats[IE.IE_ARMOR_TYPE],
		);
		if (!anims || !anims.ResRefBase) {
			this.anims = null;
			Log(LogLevel.ERROR, "Actor", "Missing animation for {}", this.getName()); // Actor.cpp:379
			return;
		}
		this.anims = anims;
		anims.setOffhandRef?.(this.ShieldRef);
		anims.setHelmetRef?.(this.HelmetRef);
		anims.setWeaponRef?.(this.WeaponRef);
		// if we have a recovery palette, then set it back
		anims.PartPalettes ??= [];
		anims.PartPalettes[0] = recover;
		if (recover) {
			anims.paletteLocked = true;
			anims.PaletteResRef ??= [];
			anims.PaletteResRef[0] = paletteResRef;
		}
		// bird animations are not hindered by searchmap (space 0 in avatars.2da)
		if ((anims.getCircleSize?.() ?? 0) !== 0) this.BaseStats[IE.IE_DONOTJUMP] = 0;
		else this.BaseStats[IE.IE_DONOTJUMP] = DNJ.BIRD;
		this.setCircleSize();
		// stats_t is a Uint32Array now; the animation seam takes plain numbers
		// (C++ passes `&Modified[IE_COLORS]`, an ieDword*).
		anims.setColors?.(Array.from(this.BaseStats.slice(IE.IE_COLORS, IE.IE_COLORS + 7)));
		// PST and EE 2.0+ use an ini to define animation data, including walk and run speed
		this.setBase(IE.IE_MOVEMENTRATE, 9); // just a fallback
		if (this.services.hasFeature?.(GFFlags.RESDATA_INI)) {
			this.setSpeed(false);
			return;
		}
		// Actor.cpp:401–431: a profile may supply a native animation rate
		// before the stock table and walk-frame fallback (IWE-8).
		const animationRate = this.services.getAnimationMovementRate?.(animID);
		if (animationRate != null) {
			this.setBase(IE.IE_MOVEMENTRATE, animationRate);
			this.setSpeed(false);
			return;
		}
		// handle default speed and per-animation overrides
		let row = -1;
		const extspeed = this.services.gameData?.loadTable?.("moverate", true);
		if (extspeed) {
			const animHex = `0x${animID.toString(16).padStart(2, "0")}`; // {:#04x}: width 4 incl. "0x" → hex digits min 2 (Actor.cpp:412)
			row = extspeed.findTableValue?.(0, animHex) ?? -1;
			if (row !== -1) {
				const rate = extspeed.queryFieldSigned(row, 1);
				this.setBase(IE.IE_MOVEMENTRATE, rate);
			}
		} else {
			Log(
				LogLevel.MESSAGE,
				"Actor",
				"No moverate.2da found, using animation (0x{}) for speed fallback!",
				animID.toString(16),
			); // Actor.cpp:415–417
		}
		if (row === -1) {
			const anim = anims.getAnimation?.(IE_ANI.WALK, 0 /* S */);
			// Actor.cpp:426–429 — `SetBase(IE_MOVEMENTRATE, anim->at(0)->GetFrameCount())`.
			// A walk animation whose first part cannot be read has no frame count upstream
			// either (it would deref null), so the port names it instead of inventing the
			// magic 9 the movement rate used to get silently (rule 12, wave-7 F10).
			const walkFrames = anim?.[0]?.getFrameCount?.();
			if (typeof walkFrames === "number") this.setBase(IE.IE_MOVEMENTRATE, walkFrames);
			// Actor.cpp:429 — upstream's {:#x} hex format, pre-rendered
			else
				Log(
					LogLevel.WARNING,
					"Actor",
					"Unable to determine movement rate for animation 0x{}!",
					animID.toString(16),
				);
		}
		// set internal speed too, since we may need it in the same tick (eg. csgolem in the bg2 intro)
		this.setSpeed(false);
	}

	/** SetBaseAPRandAB (Actor.cpp:6771–6824) — verified, unit-tested (r1557-actor-round-cluster.test.js). */
	setBaseAPRandAB(checkRapidShot) {
		let pBAB = 0;
		let pBABDecrement = this.BaseAttackBonusDecrement; // Actor.cpp:6756 = 5
		let monkLevel = 0;
		let levelSum = 0;
		if (!this.third) {
			this.ToHit.SetBase(this.BaseStats[IE.IE_TOHIT]);
			return 0;
		}
		for (let i = 0; i < ISCLASSES; i++) {
			const level = this.getClassLevel(i);
			if (!level) continue;
			// silly monks, always wanting to be special
			if (i === 7 /* ISMONK (Actor.h:188; was 10 = ISSORCERER until r1325) */) {
				monkLevel = level;
				if (monkLevel + levelSum === this.Modified[IE.IE_CLASSLEVELSUM]) break;
				continue;
			}
			pBAB += setLevelBAB(level, i); // Actor.cpp:6757–6768 static fn
			levelSum += level;
			if (levelSum === this.Modified[IE.IE_CLASSLEVELSUM]) {
				this.ToHit.SetBase(pBAB);
				this.ToHit.SetBABDecrement(pBABDecrement);
				return this.bAB2APR(pBAB, pBABDecrement, checkRapidShot);
			}
		}
		if (monkLevel) {
			// act as a rogue unless barefisted and without armor
			if (!this.inventory.fistsEquipped() || this.getTotalArmorFailure()) {
				pBAB += setLevelBAB(monkLevel, 2 /* ISTHIEF (Actor.h:183) */);
			} else {
				pBABDecrement = 3;
				pBAB = setLevelBAB(monkLevel, 7 /* ISMONK */);
			}
			levelSum += monkLevel;
		}
		this.ToHit.SetBase(pBAB);
		this.ToHit.SetBABDecrement(pBABDecrement);
		return this.bAB2APR(pBAB, pBABDecrement, checkRapidShot);
	}

	/**
	 * Port addition (rule 25, DEADOPT-1): BG2:EE's switch "Colored Markers" (string 77525) gives the
	 * circle of a party member the primary color of the clothes. The gradients are the dark cloth
	 * colors of the figures, so their lightest tone is raised to full strength.
	 * @returns {Color | null} null for the usual green
	 */
	#ownMarkerColor() {
		if (!this.InParty || !interfaceGetDictionary().get("Colored Markers")) return null;
		const tones = getPalette16(this.Modified[IE.IE_MAJOR_COLOR] & 0xff)?.colors ?? [];
		const strength = (tone) => Math.max(tone.r, tone.g, tone.b);
		const tone = tones.reduce((a, b) => (strength(b) > strength(a) ? b : a), ColorBlack);
		if (strength(tone) === 0) return null;
		const raise = (part) => Math.round((part * MARKER_STRENGTH) / strength(tone));
		return new Color(raise(tone.r), raise(tone.g), raise(tone.b), 255);
	}

	/** SetCircleSize (Actor.cpp:472–530) — verified, unit-tested (r1574-actor-circle-color.test.js). */
	setCircleSize() {
		const anims = this.getAnims?.();
		if (!anims) return;
		const gc = this.services.gameControl;
		let oscillationFactor = 1.0;
		let color;
		let ownColor = null;
		let normalIdx;
		const EA = this.services.ea ?? {};
		if (this.UnselectableTimer && !(this.UnselectableType & UNSELECTABLE.PLAIN_CIRCLE)) {
			color = this.services.colorMagenta;
			normalIdx = 4;
		} else if (
			this.Modified[IE.IE_STATE_ID] & IE.STATE_PANIC ||
			(this.Modified[IE.IE_STATE_ID] & IE.STATE_BERSERK && this.Modified[IE.IE_CHECKFORBERSERK])
		) {
			color = this.services.colorYellow;
			normalIdx = 5;
		} else if (
			gc &&
			((gc.inDialog?.() && gc.dialogHandler?.isTarget?.(this)) ||
				this.Timers.remainingTalkSoundTime > 0)
		) {
			color = this.services.colorWhite;
			normalIdx = 3;
			if (this.Timers.remainingTalkSoundTime > 0) {
				// approximation: pulsating at about 2Hz over a notable radius growth
				oscillationFactor =
					1.1 + Math.sin((this.Timers.remainingTalkSoundTime * 4 * Math.PI) / 1000) * 0.1;
			}
		} else {
			switch (this.Modified[IE.IE_EA]) {
				case EA.PC:
				case EA.FAMILIAR:
				case EA.ALLY:
				case EA.CONTROLLED:
				case EA.CHARMED:
				case EA.EVILBUTGREEN:
				case EA.GOODCUTOFF:
					ownColor = this.#ownMarkerColor();
					color = ownColor ?? this.services.colorGreen;
					normalIdx = 0;
					break;
				case EA.EVILCUTOFF:
					color = this.services.colorYellow;
					normalIdx = 5;
					break;
				case EA.ENEMY:
				case EA.GOODBUTRED:
				case EA.CHARMEDPC:
					color = this.services.colorRed;
					normalIdx = 1;
					break;
				default:
					color = this.services.colorCyan;
					normalIdx = 2;
					break;
			}
		}
		// circle size 0 won't display, so we can ignore it when clamping
		const csize = Math.max(1, Math.min(anims.getCircleSize?.() ?? 1, MAX_CIRCLE_SIZE)) - 1;
		const selectedIdx = normalIdx === 0 ? 3 : normalIdx;
		// core->GroundCircles[csize][…] (Actor.cpp:530) — the table Interface::LoadSprites fills
		this.setCircle?.(
			anims.getCircleSize?.() ?? 1,
			oscillationFactor,
			color,
			getGroundCircle(csize, normalIdx),
			getGroundCircle(csize, selectedIdx),
			anims.ellipse ?? 0,
		);
		this.dimUnselected = ownColor !== null; // as the usual green (Selectable.cpp:48)
	}

	/** SetColor (Actor.cpp:8123–8158) — verified, unit-tested (r1574-actor-circle-color.test.js). */
	setColor(idx, grd) {
		const gradient = grd & 255;
		let index = idx & 15;
		let shift = Math.floor(idx / 16);
		// invalid value, would crash original IE
		if (index > 6 && shift !== 15) return;
		// don't modify the modified stats if the colors were locked (for this ai cycle)
		const anims = this.getAnims?.();
		if (anims?.paletteLocked && (anims.lockEquipment || shift === 0 || shift === 15)) return;
		let value;
		if (shift === 15) {
			// put gradient in all four bytes of value
			value = gradient;
			value |= value << 8;
			value |= value << 16;
			for (index = 0; index < 7; index++) {
				this.Modified[IE.IE_COLORS + index] = value;
			}
		} else {
			// invalid value, would crash original IE
			if (shift > 3) return;
			shift *= 8;
			value = gradient << shift;
			value |= this.Modified[IE.IE_COLORS + index] & ~(255 << shift);
			this.Modified[IE.IE_COLORS + index] = value;
		}
	}

	/** SetColorMod (Actor.cpp:8160–8195) — verified, unit-tested (small-leaf-batch.test.js). */
	setColorMod(location, type, speed, color, phase = -1) {
		const ca = this.getAnims?.();
		if (!ca) return;
		if (location === 0xff) {
			if (phase && ca.GlobalColorMod.locked) return;
			ca.GlobalColorMod.locked = !phase;
			ca.GlobalColorMod.type = type;
			ca.GlobalColorMod.speed = speed;
			ca.GlobalColorMod.rgb = color;
			if (phase >= 0) {
				ca.GlobalColorMod.phase = phase;
			} else if (ca.GlobalColorMod.phase > 2 * speed) {
				ca.GlobalColorMod.phase = 0;
			}
			return;
		}
		// 00xx0yyy --> 000xxyyy
		if (location & 0xffffffc8) return; // invalid location
		const loc = (location & 7) | ((location >> 1) & 0x18);
		if (phase && ca.ColorMods[loc].locked) return;
		ca.ColorMods[loc].type = type;
		ca.ColorMods[loc].speed = speed;
		ca.ColorMods[loc].rgb = color;
		if (phase >= 0) {
			ca.ColorMods[loc].phase = phase;
		} else if (ca.ColorMods[loc].phase > 2 * speed) {
			ca.ColorMods[loc].phase = 0;
		}
	}

	/** SetDefaultActions (Actor.cpp:308–314) — verified, unit-tested (actor-actions.test.js). */
	setDefaultActions(qslot, slot1, slot2, slot3) {
		CFGCache.qSlotTranslation = qslot;
		DefaultButtons[0] = slot1;
		DefaultButtons[1] = slot2;
		DefaultButtons[2] = slot3;
	}

	/** SetEquippedQuickSlot (Actor.cpp:9439–9475) — verified, unit-tested (equip-cluster.test.js). */
	setEquippedQuickSlot(slot, header) {
		const Inv = this.inventory.constructor;
		if (!this.PCStats) {
			this.inventory.setEquippedSlot(slot, Math.max(0, header));
			return HCStrings.count;
		}
		let s = slot;
		let h = header;
		if (s < 0 || s === 1000 /* IW_NO_EQUIPPED */) {
			if (s === 1000 /* IW_NO_EQUIPPED */) s = Inv.getFistSlot();
			let i;
			for (i = 0; i < 8 /* MAX_QUICKWEAPONSLOT */; i++) {
				if (s + Inv.getWeaponSlot() === this.PCStats.QuickWeaponSlots[i]) {
					s = i;
					break;
				}
			}
			// if it is the fist slot and not currently used, then set it up
			if (i === 8 /* MAX_QUICKWEAPONSLOT */) {
				this.inventory.setEquippedSlot(1000 /* IW_NO_EQUIPPED */, 0);
				return HCStrings.count;
			}
		}
		if (h === -1) {
			h = this.PCStats.QuickWeaponHeaders[s];
		} else {
			this.PCStats.QuickWeaponHeaders[s] = h;
		}
		s = Inv.getWeaponQuickSlot(this.PCStats.QuickWeaponSlots[s]);
		if (this.inventory.setEquippedSlot(s, h)) {
			return HCStrings.count;
		}
		return HCStrings.MagicWeapon;
	}

	/** SetFeat (Actor.cpp:10075–10085) — verified, unit-tested (r1856-actor-unmentioned.test.js). */
	setFeat(idx, mode) {
		// The uint8_t wrap of `Feat` (ie_feats.h:12) — see getFeat.
		const feat = idx & 0xff;
		if (feat >= Feat.count) return;
		const pos = IE.IE_FEATS1 + (feat >> 5);
		const bit = 1 << (feat & 31);
		this.BaseStats[pos] = setBits(this.BaseStats[pos], bit, mode);
	}

	/** SetFeatValue (Actor.cpp:10087–10105) — verified, unit-tested (r1334-actor-statics.test.js). */
	setFeatValue(idx, value, init = true) {
		const feat = idx & 0xff;
		if (feat >= Feat.count) return;
		// featMax/featStats are the Actor.cpp:78–79 statics (featreq.2da pass)
		const v = Math.max(0, Math.min(value, featMax[feat] ?? 0));
		if (v) {
			this.setFeat(feat, BitOp.OR);
			if (featStats[feat]) this.setBase(featStats[feat], v);
		} else {
			this.setFeat(feat, BitOp.NAND);
			if (featStats[feat]) this.setBase(featStats[feat], 0);
		}
		if (init) this.applyFeats?.();
	}

	/** SetFistStat (Actor.cpp:303–306) — verified, unit-tested (actor-animcycle.test.js). */
	setFistStat(stat) {
		CFGCache.fistStat = stat;
	}

	/** SetGradient (Actor.cpp:10404–10411) — verified, unit-tested (actor-palette.test.js). */
	setGradient(gradient) {
		let g = gradient;
		g |= g << 16;
		g |= g << 8;
		for (let i = 0; i < 7; i++) {
			this.Modified[IE.IE_COLORS + i] = g;
		}
	}

	/** SetLeader (Actor.cpp:8197–8202) — verified, unit-tested (actor-leader.test.js). */
	setLeader(actor, offset = 0) {
		this.objects.LastFollowed = actor.getGlobalID();
		this.FollowOffset ??= new Point(0, 0);
		this.FollowOffset.x = offset;
		this.FollowOffset.y = offset;
	}

	/** SetLockedPalette (Actor.cpp:2310–2314) — verified, unit-tested (fxopcodes.test.js). */
	setLockedPalette(gradients, equipment = false) {
		const anims = this.getAnims?.();
		if (!anims) return; // cannot apply it (yet)
		// Actor.cpp:2310–2314 — r1708: this called `anims.LockPalette?.()`, a method that does
		// not exist (CharAnimations.lockPalette), so no palette ever locked.
		anims.lockPalette(gradients, equipment);
	}

	/** SetMCFlag (Actor.cpp:4131–4136) — verified, unit-tested (r1863-actor-tail.test.js). */
	setMCFlag(arg, op) {
		const flags = setBits(this.BaseStats[IE.IE_MC_FLAGS], arg, op);
		this.setBase(IE.IE_MC_FLAGS, flags);
	}

	/** SetModal (Actor.cpp:6597–6654) — verified, unit-tested (r1555-actor-modal-cluster.test.js) (modal state toggle + lingering song).
	 * `force` defaults to true (Actor.h:827); only the callers that pass false let a repeated
	 * call toggle the state off. */
	setModal(newstate, force = true) {
		switch (newstate) {
			case Modal.None:
			case Modal.BattleSong:
			case Modal.DetectTraps:
			case Modal.Stealth:
			case Modal.TurnUndead:
			case Modal.ShamanDance:
				break;
			default:
				return;
		}
		if (this.Modal.State !== newstate) {
			this.Modal.FirstApply = true;
			// potentially remove fx_modal_movement_check and its parent spell
			const fx = this.fxqueue.hasEffect?.(FX_MODAL_MOVEMENT_CHECK_REF);
			if (fx && newstate === Modal.None) {
				// remove this effect and any other effects applied by the same spell.
				// Actor.cpp:6624 passes `fx->SourceRef`, so the ResRef overload is the one
				// upstream means (EffectQueue.cpp:1424–1473); the opcode overload resolves a
				// resref to −1 and removes nothing (r2324 MODAL-1).
				this.fxqueue.removeAllEffectsBySource?.(fx.SourceRef);
			}
		}
		if (
			this.Modal.State === Modal.BattleSong &&
			this.Modal.State !== newstate &&
			this.hasFeat(Feat.LingeringSong)
		) {
			this.Modal.LingeringSpell = this.Modal.Spell;
			this.Modal.LingeringCount = 2;
		}
		if (this.isSelected?.()) {
			// display the turning-off message
			if (this.Modal.State !== Modal.None && this.services.hasFeedback?.(FT.MISC)) {
				const leaving = personalizePSTString(
					this.services.modalStates?.[this.Modal.State]?.leaving_str,
					this,
				);
				// Actor.cpp:6637 — `leaving` is a strref (PersonalizePSTString), so this is the
				// ieStrRef overload with SOUND | SPEECH, not the text one.
				this.services.displaymsg?.displayStringNameRef(
					leaving,
					GUIColors.WHITE,
					this,
					STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH,
				);
			}
			// update the action bar
			if (this.Modal.State !== newstate || newstate !== Modal.None) {
				this.services.setEventFlag?.(8 /* EventFlags.ACTION */);
			}
			// when called with the same state twice, toggle to MS_NONE
			if (!force && this.Modal.State === newstate) {
				this.Modal.State = Modal.None;
			} else {
				this.Modal.State = newstate;
			}
		} else {
			this.Modal.State = newstate;
		}
	}

	/** SetModalSpell (Actor.cpp:6656–6672) — verified, unit-tested (r1555-actor-modal-cluster.test.js). */
	setModalSpell(state, spell) {
		if (spell) {
			this.Modal.Spell = spell;
		} else {
			const modalStates = this.services.modalStates ?? [];
			if (state >= MODAL_COUNT) {
				this.Modal.Spell = "";
			} else {
				if (state === Modal.BattleSong && this.BardSong) {
					this.Modal.Spell = this.BardSong;
					return;
				}
				this.Modal.Spell = modalStates[state]?.spell ?? "";
			}
		}
	}

	/** SetName (Actor.cpp:316–345) — verified, unit-tested (actor-identity.test.js). */
	setName(str, type) {
		// strref overload resolves the string first
		let value = str;
		if (typeof str === "number") {
			value = this.services.getString?.(str) ?? "";
			if (type <= 1) {
				this.LongStrRef = str;
				if (type === 0) this.ShortStrRef = str;
			} else {
				this.ShortStrRef = str;
			}
		}
		const name = (value ?? "").trim();
		if (type === 1) {
			this.LongName = name;
		} else {
			this.ShortName = name;
		}
		if (type === 0) this.LongName = this.ShortName;
	}

	/** SetPortrait (Actor.cpp:9242–9262) — verified, unit-tested (actor-portrait.test.js). */
	setPortrait(portraitRef, which = 0) {
		if (!portraitRef) return;
		if (this.InParty) this.services.setEventFlag?.(4 /* EventFlags.PORTRAIT */);
		if (which !== 1) this.SmallPortrait = portraitRef;
		if (which !== 2) this.LargePortrait = portraitRef;
		if (!which) {
			// ensure they're properly terminated
			this.SmallPortrait = `${this.SmallPortrait.slice(0, 7)}S`;
			this.LargePortrait = `${this.LargePortrait.slice(0, 7)}M`;
		}
	}

	/** SetRunFlags (Actor.cpp:8330–8334) — verified, unit-tested (actor-levels-flags.test.js). */
	setRunFlags(flags) {
		this.InternalFlags &= ~IF.RUNFLAGS;
		this.InternalFlags |= flags & IF.RUNFLAGS;
	}

	/** SetSoundFolder (Actor.cpp:9264–9290) — verified, unit-tested (r1577-actor-sound-cluster.test.js). */
	setSoundFolder(soundset) {
		if (!this.services.hasFeature?.(GFFlags.SOUNDFOLDERS)) {
			this.PCStats.SoundSet = soundset;
			return;
		}
		this.PCStats.SoundFolder = soundset;
		// Actor.cpp:9273–9288 — DirectoryIterator over <GamePath>/sounds/<folder> with
		// EndsWithFilter("01") (extension ignored, FileFilters.h:29–50) and the Directories
		// flag. r1708: this read a `listSoundFolder` seam nothing supplies and matched a raw
		// `endsWith("01")`, which the extension-bearing names never satisfied.
		const dirIt = new DirectoryIterator(
			// core->config.GamePath; `services.gamePath` was never set (CHU-98)
			pathJoin(interfaceGetConfig()?.GamePath ?? "", "sounds", String(soundset)),
		);
		dirIt.setFilterPredicate(new EndsWithFilter("01"));
		dirIt.setFlags(DirectoryIterator.Directories);
		for (; dirIt.valid(); dirIt.next()) {
			const name = dirIt.getName();
			const end = name.indexOf("."); // FindFirstOf(name, ".")
			if (end !== -1) {
				// truncate the "01" from the name, eg. HaFT_01.wav -> HaFT (:9208–9210)
				this.PCStats.SoundSet = name.slice(0, Math.max(0, end - 2));
				break;
			}
		}
	}

	/** SetUsedHelmet (Actor.cpp:10158–10169) — verified, unit-tested (r1554-actor-chargeitem-cluster.test.js). */
	setUsedHelmet(animationType) {
		this.HelmetRef = animationType;
		const anims = this.getAnims?.();
		if (!anims) return;
		anims.setHelmetRef?.(animationType);
		this.clearCurrentStanceAnims();
		if (this.InParty) this.services.setEventFlag?.(16 /* EF_UPDATEANIM */);
	}

	/** SetUsedShield (Actor.cpp:10144–10156) — verified, unit-tested (r1554-actor-chargeitem-cluster.test.js). */
	setUsedShield(animationType, wt = 100 /* IE_ANI_WEAPON_INVALID */) {
		this.ShieldRef = animationType;
		const anims = this.getAnims?.();
		if (!anims) return;
		anims.setOffhandRef?.(animationType);
		anims.setWeaponType?.(wt);
		this.clearCurrentStanceAnims();
		if (this.InParty) this.services.setEventFlag?.(16 /* EF_UPDATEANIM */);
	}

	/** SetUsedWeapon (Actor.cpp:10113–10142) — verified, unit-tested (r1554-actor-chargeitem-cluster.test.js). */
	setUsedWeapon(animationType, meleeAnimation, wt = 100 /* IE_ANI_WEAPON_INVALID */) {
		this.WeaponRef = animationType;
		const anims = this.getAnims?.();
		if (!anims) return;
		anims.setWeaponRef?.(animationType);
		anims.setWeaponType?.(wt);
		this.advanceAnimations?.(); // clear and recreate stance anims (TNO starts on the table)
		this.setAttackMoveChances?.(meleeAnimation);
		if (this.InParty) this.services.setEventFlag?.(16 /* EF_UPDATEANIM */);
		const header = this.getWeapon(false);
		if (header && header.AttackType === ITEM_AT.PROJECTILE && !header.ProjectileQualifier) {
			this.AttackStance = 11; // IE_ANI_ATTACK_SLASH — that's it, "throw" it
			return;
		}
		if (header && this.weaponInfo[0].wflags & 2 /* WEAPON_RANGED */) {
			if (header.ProjectileQualifier === 0) return; // no ammo yet?
			this.AttackStance = 8; // IE_ANI_SHOOT
			anims.setRangedType?.(header.ProjectileQualifier - 1);
			// bows ARE one handed, from an anim POV at least
			anims.setWeaponType?.(0); // IE_ANI_WEAPON_1H
			return;
		}
		this.AttackStance = 0; // IE_ANI_ATTACK
	}

	/** SetupFist (Actor.cpp:10172–10187) — verified, unit-tested (state-cluster.test.js). */
	setupFist() {
		const slot = this.services.querySlot?.(0) ?? 0;
		const slotCount = this.inventory?.getSlotCount?.() ?? Infinity;
		if (!this.inventory || slot < 0 || slot >= slotCount) return;
		const row = this.getBase(CFGCache.fistStat);
		let col = this.getXPLevel(false);
		// workaround for monk multiclasses: consider just their monk level, not the average
		const monkLevel = this.getMonkLevel();
		if (monkLevel) col = monkLevel;
		col = Math.max(1, Math.min(col, MAX_LEVEL));
		const ItemResRef = this.services.gameData?.getFist?.(row, col);
		if (!ItemResRef) return;
		const currentFist = this.inventory.getSlotItem(slot);
		if (!currentFist || !resRefEquals(currentFist.ItemResRef, ItemResRef)) {
			this.inventory.setSlotItemRes(ItemResRef, slot);
		}
	}

	/** SetupQuickSlot (Actor.cpp:6277–6283) — verified, unit-tested (equip-cluster.test.js). */
	setupQuickSlot(which, slot, headerIndex) {
		if (!this.PCStats) return;
		this.PCStats.initQuickSlot(which, slot, headerIndex);
		// something changed about the quick items
		this.services.setEventFlag?.(8 /* EventFlags.ACTION */);
	}

	/** ShouldDrawCircle (Actor.cpp:8521–8584) — verified, unit-tested (actor-palette.test.js); cutscene mask fixed to 1<<ScreenFlags.Cutscene (=4, GameControlDefs.h:30). */
	shouldDrawCircle() {
		if (this.Modified[IE.IE_NOCIRCLE]) return false;
		if (!this.renderable) return false; // PST:EE SetRenderable (PSTEE-16)
		const State = this.Modified[IE.IE_STATE_ID];
		if (State & IE.STATE_DEAD || this.InternalFlags & IF.REALLYDIED) return false;
		// adjust invisibility for enemies
		if (this.Modified[IE.IE_EA] > IE.EA_GOODCUTOFF && State & this.svc().stateInvisible)
			return false;
		const gc = this.services.gameControl;
		// import cycle forces the literal: ScreenFlags::Cutscene = 2 (GameControlDefs.h:30), mask 1<<2
		if (gc?.getScreenFlags?.() & (1 << 2)) {
			// ground circles are not drawn in cutscenes, except for the speaker
			if (!gc.dialogHandler?.isTarget?.(this)) return false;
		}
		// underground ankhegs
		if (
			this.getStance?.() === 10 /* IE_ANI_WALK */ &&
			this.getAnims?.()?.getAnimType?.() === 17 /* IE_ANI_TWO_PIECE */
		) {
			return false;
		}
		let drawcircle = true; // we always show circle/target on pause
		if (gc?.inDialog?.() && gc.dialogHandler?.isTarget?.(this)) return true;
		if (!((gc?.getDialogueFlags?.() & 8) /* DF_FREEZE_SCRIPTS */)) {
			// check marker feedback level (bg2 had one level more)
			const extraLevel = this.services.hasFeature?.(GFFlags.JOURNAL_HAS_SECTIONS) ? 1 : 0;
			// Actor.cpp:8561 core->GetDictionary().Get("GUI Feedback Level", 4). The port read a
			// `services.getDictionary` nothing sets, so the option never applied (CHU-98).
			const markerfeedback = interfaceGetDictionary().get("GUI Feedback Level") ?? 4;
			if (this.Over)
				drawcircle = markerfeedback >= 1; // hovered creature
			else if (this.Selected)
				drawcircle = markerfeedback >= 2; // selected creature
			else if (this.isPC?.())
				drawcircle = markerfeedback >= 3; // selectable
			else if (
				this.Modified[IE.IE_EA] >= 200 /* EA_EVILCUTOFF */ &&
				this.services.game?.isTargeted?.(this.getGlobalID())
			) {
				drawcircle = markerfeedback >= 4; // hostile targeted
			} else if (this.Modified[IE.IE_EA] >= 200 /* EA_EVILCUTOFF */ && extraLevel) {
				drawcircle = markerfeedback >= 5; // hostile
			} else {
				drawcircle = markerfeedback >= 5 + extraLevel; // all
			}
		}
		return drawcircle;
	}

	/** ShouldDrawReticle (Actor.cpp:8586–8592) — verified, unit-tested (actor-reticle.test.js). */
	shouldDrawReticle() {
		if (this.shouldDrawCircle()) {
			return (
				!(this.InternalFlags & IF.NORETICLE) &&
				this.Modified[IE.IE_EA] <= IE.EA_CONTROLLABLE &&
				(this.Destination.x !== this.Pos.x || this.Destination.y !== this.Pos.y)
			);
		}
		return false;
	}

	/** ShouldStopAttack (Actor.cpp:8516–8519). — verified, unit-tested (actor-verify.test.js). */
	shouldStopAttack() {
		return Boolean(this.InternalFlags & IF.STOPATTACK);
	}

	/** StopAttack (Actor.cpp:6691–6699) — verified, unit-tested (r1556-actor-visibility-cluster.test.js). */
	stopAttack() {
		this.setStance(IE_ANI.READY);
		this.Timers.lastAttack = 0;
		this.secondround = false;
		if (this.InParty) this.svc().autopause?.(AUTOPAUSE.NOTARGET, this);
	}

	/** TouchAttack (Actor.cpp:11918–11962) — verified, unit-tested (r1865-actor-stealth-touch.test.js). */
	touchAttack(pro) {
		if (!(pro.ExtFlags & 0x1000000)) return false; // PEF_TOUCH (Projectile.h:91)
		const caster = this.services.game?.getActorByGlobalID?.(pro.getCaster?.());
		if (!caster) return false;
		const attackRollDiceSides =
			this.services.gameData?.getMiscRule?.("ATTACK_ROLL_DICE_SIDES") ?? 20;
		const roll = caster.luckyRoll(1, attackRollDiceSides, 0);
		if (roll === 1) return false; // critical failure
		if (!(this.getStat(IE.IE_STATE_ID) & IE.STATE_CRIT_PROT)) {
			// Actor.cpp:11933 — `(int) caster->GetStat(IE_CRITICALHITBONUS)`: read as signed.
			if (roll >= attackRollDiceSides - (caster.getStat(IE.IE_CRITICALHITBONUS) | 0)) return true; // critical success
		}
		// handle attack type here, weapon depends on it too
		let attackType = 0; // WEAPON_FIST
		if (pro.form === ITEM_AT.MELEE)
			attackType = 1; // WEAPON_MELEE
		else if (pro.form % 2 === 0) attackType = 2; // WEAPON_RANGED
		// PST:EE's projectile "THAC0 bonus" (0x5c). Port deviation (owner directive 2026-12-14,
		// AGENTS.md rule 25; PSTEE-15): set only on PEF_TOUCH files, so it is this roll's bonus.
		// Its "non-actor" twin is -127 wherever set, which the caster check above already is.
		const toHit = caster.getToHit(attackType, this) + (pro.psteeFields?.thac0Bonus ?? 0);
		// damage type, should be generic? ignore the armor bonus
		const defense = this.getDefense(0, WEAPON_BYPASS, caster);
		let fail;
		if (this.isReverseToHit()) fail = roll + defense < toHit;
		else fail = toHit + roll < defense;
		return !fail;
	}

	/** TryToHide (Actor.cpp:11173–11243) — verified, unit-tested (r1564-actor-trytohide.test.js). */
	tryToHide() {
		// ACT_STEALTH is 0 (PCStatStruct.h:29); this tested bit 3, the QSPELL1 button
		if (this.Modified[IE.IE_DISABLEDBUTTON] & (1 << 0) /* ACT_STEALTH */) {
			hideFailed(this);
			return false;
		}
		// iwd2 is like the others only when trying to hide for the first time
		const continuation = this.Modified[IE.IE_STATE_ID] & this.svc().stateInvisible;
		if (this.third && continuation) return this.tryToHideIWD2();
		// Actor.cpp:11186–11194 — the armor-adjusted roll is stored as ieDword.
		let roll = this.luckyRoll(1, this.third ? 20 : 100, this.getArmorSkillPenalty(0)) >>> 0;
		if (!this.third && roll === 1) {
			hideFailed(this);
			return false;
		}
		const seen = this.seeAnyOne(true, true);
		let skill = this.getStat(IE.IE_STEALTH) >>> 0;
		if (this.services.hasFeature?.(GFFlags.HAS_HIDE_IN_SHADOWS)) {
			// Actor.cpp:11202–11207 — wrap the stat sum before dividing by two.
			skill = (this.getStat(IE.IE_HIDEINSHADOWS) + skill) >>> 1;
		}
		// hide in plain sight: a shadowdancer may hide in shadows even while being observed
		const shadow = this.getThiefLevel() && (this.BaseStats[IE.IE_KIT] & 0xffffbfff) === 0x21;
		if (seen && !shadow) hideFailed(this, 1);
		const game = this.services.game;
		// check how bright our spot is
		const lightness = game?.getCurrentArea?.()?.getLightLevel?.(this.Pos) ?? 0;
		// int light_diff = (lightness - ref_lightness) * 100 / (100 - ref_lightness) / 2;
		// Signed since upstream a8370210f (2026-12). It wrapped before, and no thief ever failed on a
		// spot darker than 43 (HIDEDARK-1).
		const lightDiff = Math.trunc(
			Math.trunc(((lightness - REF_LIGHTNESS) * 100) / (100 - REF_LIGHTNESS)) / 2,
		);
		// ieDword chance = (100 - light_diff) * skill / 100;
		let chance = Math.trunc((Math.imul(100 - lightDiff, skill) >>> 0) / 100);
		if (this.third) {
			const creLight = this.services.gameData?.loadTable?.("crelight", true);
			const hideMod = creLight?.queryFieldSigned?.(this.getRaceName(), "LIGHTMOD") ?? 0;
			// Actor.cpp:11227 — unsigned lightness and skill make the product unsigned.
			const lightPenalty = Math.trunc(
				(Math.imul(Math.imul(lightness, hideMod), skill) >>> 0) / 10000,
			);
			chance = (skill - lightPenalty + 10) >>> 0;
			skill = chance; // improve feedback
			roll = (roll + 1) >>> 0;
		}
		if (roll > chance) {
			hideFailed(this, 0, skill | 0, roll | 0);
			return false;
		}
		if (!continuation) this.verbalConstant(Verbal.Hide);
		if (!this.third) return true;
		this.services.displaymsg?.displayRollStringName(
			ieStrRef.ROLL9,
			GUIColors.LIGHTGREY,
			this,
			skill,
			roll,
			this.getAbilityBonus(IE.IE_DEX),
		);
		return true;
	}

	/** TryToHideIWD2 (Actor.cpp:11245–11317) — verified, unit-tested (r1865-actor-stealth-touch.test.js). */
	tryToHideIWD2() {
		let flags = GA.NO_DEAD | GA.NO_NEUTRAL | GA.NO_SELF | GA.NO_UNSCHEDULED;
		const ea = this.getSafeStat(IE.IE_EA);
		if (ea >= 200 /* EA_EVILCUTOFF */) flags |= GA.NO_ENEMY;
		else if (ea <= IE.EA_GOODCUTOFF) flags |= GA.NO_ALLY;
		const neighbours =
			this.area?.getAllActorsInRadius?.(
				this.Pos,
				flags,
				Math.trunc(this.getVisualRange() / 2),
				this,
			) ?? [];
		const roll = this.luckyRoll(1, 20, this.getArmorSkillPenalty(0)) >>> 0;
		let targetDC = 0;
		// visibility check, you can try hiding while enemies are nearby
		let skill = this.getSkill(IE.IE_HIDEINSHADOWS) >>> 0;
		for (const toCheck of neighbours) {
			if (toCheck.getStat(IE.IE_STATE_ID) & IE.STATE_CANTSEE) continue;
			// additional visual range check from the perspective of the observer
			if (!withinRange(toCheck, this.Pos, Math.trunc(toCheck.getVisualRange() / 2))) continue;
			// racial bonus (crehidemd.2da) — we use their search skill directly
			// Actor.cpp:11271–11272 — signed DC, unsigned roll and opposing total.
			targetDC =
				(toCheck.getStat(IE.IE_CLASSLEVELSUM) +
					toCheck.getAbilityBonus(IE.IE_WIS) +
					toCheck.getStat(IE.IE_SEARCH)) |
				0;
			const seen = skill < (roll + targetDC) >>> 0;
			if (seen) {
				hideFailed(this, 1, skill | 0, roll | 0, targetDC);
				return false;
			}
			this.services.displaymsg?.displayRollStringName(
				ieStrRef.ROLL2,
				GUIColors.LIGHTGREY,
				this,
				skill,
				targetDC,
				roll,
			);
		}
		// we're stationary, so no need to check if we're making movement sounds
		if (!this.inMove?.()) return true;
		// separate move silently check
		skill = this.getSkill(IE.IE_STEALTH) >>> 0;
		for (const toCheck of neighbours) {
			if (
				toCheck.hasSpellState?.(OpcodeParams.SS_DEAF) ||
				toCheck.getStat(IE.IE_STATE_ID) & IE.STATE_CANTLISTEN
			)
				continue;
			// NOTE: pretending there is no hearing range, just as in the original
			targetDC =
				(toCheck.getStat(IE.IE_CLASSLEVELSUM) +
					toCheck.getAbilityBonus(IE.IE_WIS) +
					toCheck.getStat(IE.IE_SEARCH)) |
				0;
			const heard = skill < (roll + targetDC) >>> 0;
			if (heard) {
				hideFailed(this, 2, skill | 0, roll | 0, targetDC);
				return false;
			}
			this.services.displaymsg?.displayRollStringName(
				ieStrRef.ROLL0,
				GUIColors.LIGHTGREY,
				this,
				skill,
				targetDC,
				roll,
			);
		}
		return true;
	}

	/** TryUsingMagicDevice (Actor.cpp:9515–9560) — verified, unit-tested (r1562-actor-umd-cluster.test.js; DAMAGE.MAGIC→DAMAGE_MAGIC fix :9482). */
	tryUsingMagicDevice(item, header) {
		if (!this.requiresUMD(item)) return true;
		// single class thief/bard (or useless mixin); must have positive skill to get this far
		const skill = this.getSkill(IE.IE_MAGICDEVICE); // includes the charisma mod
		const roll = this.luckyRoll(1, 20, 0);
		// wands use effects directly -> fx.Power; scrolls use fx_cast_spell -> fx.Parameter1
		const effects = item.getExtHeader?.(header)?.features ?? [];
		const fx = effects[0];
		const level = (fx?.Power || fx?.Parameter1) | 0; // Actor.cpp:9532–9535 — signed int
		// the string seems to be true in the original, which is also much more lenient
		const success = skill + roll >= level + 20;
		this.services.displaymsg?.displayRollStringName(
			ieStrRef.ROLL14,
			GUIColors.LIGHTGREY,
			this,
			skill + roll,
			level + 20,
			level,
		);
		if (success) {
			if (this.services.hasFeedback?.(FT.CASTING)) {
				this.services.displaymsg?.displayStringNameRef(ieStrRef.MD_SUCCESS, GUIColors.WHITE, this); // 24198 (Actor.cpp:9546 resolves the strref first)
			}
			return true;
		}
		// don't play with powers you don't comprehend!
		if (this.services.hasFeedback?.(FT.CASTING)) {
			this.services.displaymsg?.displayStringNameRef(ieStrRef.MD_FAIL, GUIColors.WHITE, this); // 24197
		}
		this.damage((this.services.roll ?? coreRoll)(level, 6, 0), DAMAGE.DAMAGE_MAGIC, null); // Actor.cpp:9556 DAMAGE_MAGIC (was DAMAGE.MAGIC — undefined)
		return false;
	}

	/** Turn (Actor.cpp:5425–5491) — turn undead: paladins only panic under an evil cleric (the
	 * panic spell when it exists); undead die, or are controlled by evil clerics, past the
	 * death margin and panic past the panic margin. Spell existence uses IE_SPL_CLASS_ID
	 * (an unset service field until r1326). — verified, unit-tested (actor-constants.test.js). */
	turn(cleric, turnlevel) {
		if (!turnlevel) return;
		// determine if we see the cleric (distance)
		if (!canSee(cleric, this, true, GA.NO_DEAD, (f) => this.svc().hasFeature(f))) return;
		const turnPanicLevelMod = this.services.gameData?.getMiscRule?.("TURN_PANIC_LVL_MOD") ?? 0;
		const turnDeathLevelMod = this.services.gameData?.getMiscRule?.("TURN_DEATH_LVL_MOD") ?? 0;
		let evilcleric = false;
		if (cleric?.Type === ScriptableType.ST_ACTOR && idAlignment(cleric, IE.AL_EVIL)) {
			evilcleric = true;
		}
		let level = this.getXPLevel(true);
		const tl = turnlevel + RAND(0, 3);
		// this is safely hardcoded i guess
		if (this.Modified[IE.IE_GENERAL] !== IE.GEN_UNDEAD) {
			level = this.getPaladinLevel();
			if (!(evilcleric && level)) return;
			this.addTrigger(new TriggerEntry(TRIGGER.turnedby, cleric.getGlobalID())); // Actor.cpp:5454
			if (tl >= level + turnDeathLevelMod) {
				if (this.services.gameData?.exists?.("panic", SClassID.IE_SPL_CLASS_ID)) {
					this.services.applySpell?.("panic", this, cleric, level);
				} else {
					Log(LogLevel.DEBUG, "Actor", "Panic from turning!");
					this.panic(cleric, PanicMode.RunAway);
				}
			}
			return;
		}
		// determine alignment (if equals, then no turning)
		this.addTrigger(new TriggerEntry(TRIGGER.turnedby, cleric.getGlobalID())); // Actor.cpp:5468
		// determine panic or destruction/control
		if (tl >= level + turnDeathLevelMod) {
			if (evilcleric) {
				let fx = this.fxqueue.createEffect?.(
					{ name: "ControlCreature", opcode: -1 }, // control_creature_ref (Actor.cpp:233)
					IE.GEN_UNDEAD,
					3,
					FX_DURATION.INSTANT_LIMITED,
				);
				if (!fx)
					fx = this.fxqueue.createEffect?.(
						{ name: "ControlUndead2", opcode: -1 }, // control_undead_ref (Actor.cpp:238)
						IE.GEN_UNDEAD,
						3,
						FX_DURATION.INSTANT_LIMITED,
					);
				if (fx) {
					fx.Duration = coreTime(this).round_sec * 10;
					fx.Target = FX_TARGET.PRESET;
					this.services.applyEffect?.(fx, this, cleric);
					return;
				}
				// fallthrough for bg1
			}
			this.die?.(cleric);
		} else if (tl >= level + turnPanicLevelMod) {
			Log(LogLevel.DEBUG, "Actor", "Panic from turning!");
			this.panic(cleric, PanicMode.RunAway);
		}
	}

	/** UnlockPalette (Actor.cpp:2316–2321) — verified, unit-tested (r1863-actor-tail.test.js). */
	unlockPalette() {
		const anims = this.getAnims?.();
		if (!anims) return;
		anims.paletteLocked = false;
		anims.setColors?.(Array.from(this.Modified.slice(IE.IE_COLORS, IE.IE_COLORS + 7)));
	}

	/** Untargetable (Actor.cpp:11316–11327) — SF_TARGETS_INVISIBLE spells ignore invisibility;
	 * otherwise IsInvisibleTo(source, 7). The spell cache reference is released on both paths.
	 * — verified, unit-tested (actor-verify.test.js). */
	untargetable(spellRef, source) {
		if (spellRef) {
			const gameData = this.services.gameData;
			const spl = gameData?.getSpell?.(spellRef, true);
			const targetsInvisible = Boolean(spl && spl.Flags & 0x1000000); // SF_TARGETS_INVISIBLE
			// both upstream paths release the reference (:11247–11249)
			gameData?.freeSpell?.(spl, spellRef, false);
			if (targetsInvisible) return false;
		}
		return this.isInvisibleTo(source, 7);
	}

	/** Unusable (Actor.cpp:10339–10403) — verified, unit-tested (r1332-verify.test.js). */
	unusable(item) {
		// skip regular usability check if permission is granted by effect or HLA
		const fx = this.fxqueue.hasEffectWithSource?.(FX_ITEM_USABILITY_REF, item.Name);
		if (fx && fx.Parameter3 === 1) return HCStrings.CantUseItem;
		if (!this.getStat(IE.IE_CANUSEANYITEM) && !fx) {
			const unusable = this.checkUsability(item);
			if (unusable !== HCStrings.count) return unusable;
		}
		// iwd2 has a table that determines it for level and all 6 main stats
		if (this.third && item.Name !== "00ax2h94") {
			const table = this.services.gameData?.loadTable?.("itemabil", true);
			const row = table?.getRowIndex?.(item.Name);
			if (row === -1 /* TableMgr::npos */ || table.queryFieldSigned(row, 0) === 0)
				return HCStrings.count;
		}
		// Actor.cpp:10364–10401 — level and ability requirements (tail was missing)
		if (item.MinLevel > this.getXPLevel(true)) return HCStrings.CantUseItem; // :10364–10366
		if (!CFGCache.checkAbilities) return HCStrings.count; // :10368–10371
		if (item.MinStrength > this.getStat(IE.IE_STR)) return HCStrings.CantUseItem; // :10373–10375
		if (item.MinStrength === 18 && this.getStat(IE.IE_STR) === 18) {
			if (item.MinStrengthBonus > this.getStat(IE.IE_STREXTRA)) return HCStrings.CantUseItem; // :10377–10381
		}
		if (item.MinIntelligence > this.getStat(IE.IE_INT)) return HCStrings.CantUseItem; // :10383–10385
		if (item.MinDexterity > this.getStat(IE.IE_DEX)) return HCStrings.CantUseItem; // :10386–10388
		if (item.MinWisdom > this.getStat(IE.IE_WIS)) return HCStrings.CantUseItem; // :10389–10391
		if (item.MinConstitution > this.getStat(IE.IE_CON)) return HCStrings.CantUseItem; // :10392–10394
		if (item.MinCharisma > this.getStat(IE.IE_CHR)) return HCStrings.CantUseItem; // :10395–10397
		// note, weapon proficiencies shouldn't be checked here (Actor.cpp:10399–10400)
		return HCStrings.count;
	}

	/** UpdateActorState (Actor.cpp:7917–8013) — verified, unit-tested (r1559-actor-updateactorstate.test.js). */
	updateActorState() {
		if (this.InTrap) this.area?.clearTrap?.(this, this.InTrap - 1);
		const game = this.services.game;
		// make actor unselectable/unselected when dead/petrified/frozen/paralysed/unavailable (skip paused)
		if (
			!this.getStat(IE.IE_CASTERHOLD) &&
			!this.validTarget(GA.SELECT | GA.NO_ENEMY | GA.NO_NEUTRAL)
		) {
			game?.selectActor?.(this, false, 0 /* SELECT_NORMAL */);
		}
		if (this.Timers.remainingTalkSoundTime > 0) {
			const currentTick = this.services.getMilliseconds?.() ?? 0;
			const diffTime = currentTick - (this.Timers.lastTalkTimeCheckAt ?? 0);
			this.Timers.lastTalkTimeCheckAt = currentTick;
			if (diffTime >= this.Timers.remainingTalkSoundTime) this.Timers.remainingTalkSoundTime = 0;
			else this.Timers.remainingTalkSoundTime -= diffTime;
			this.setCircleSize();
		}
		// display pc hitpoints if requested (limit invocation count to save resources)
		// Actor.cpp:7947 core->GetDictionary().Get("HP Over Head", 0). The port read a
		// `services.getDictionary` the actor bag never carried, so the option was dead (BAG-1).
		const overheadHP = interfaceGetDictionary().get("HP Over Head") ?? 0;
		if (
			overheadHP &&
			this.persistent() &&
			game.gameTime % Math.floor(coreTime(this).round_size / 2) === 0
		) {
			this.displayHeadHPRatio();
		}
		const anim = this.currentStance?.anim ?? [];
		if (this.attackProjectile) {
			// default so that the projectile fires if we dont have an animation for some reason
			const frameCount = anim.length ? (anim[0].first.getFrameCount?.() ?? 9) : 9;
			const currentFrame = anim.length ? (anim[0].first.getCurrentFrameIndex?.() ?? 8) : 8;
			// in BG1/BG2 this is at the ninth frame (some critters have shorter animations)
			if (
				(frameCount > 8 && currentFrame === 8) ||
				(frameCount <= 8 && currentFrame === Math.floor(frameCount / 2))
			) {
				this.getCurrentArea()?.addProjectile?.(
					this.attackProjectile,
					this.Pos,
					this.objects.LastTargetPersistent,
					false,
				);
				this.attackProjectile = null;
			}
		}
		if (!anim.length) {
			// try auto-switching to a valid stance or a fall back instead of staying invisible
			const ca = this.getAnims?.();
			if (ca?.autoSwitchOnEnd) this.handleActorStance();
			else {
				// The engine runs without animation data (the host decodes sprites), so GemRB's
				// "animation ended → next stance" hand-off never fires. Forcing AWAKE every tick
				// erased the casting stance one tick after it was set (cutscene spells never
				// showed a cast animation). Emulate the animation clock instead: CAST loops until
				// CastSpellEnd switches to CONJURE; CONJURE is a one-shot (~9 frames at 15 fps)
				// that then falls back to READY. Deviation documented in
				// docs/engine/archive/decisions/2026-11-17-to-18.md ("Cast stance", 2026-11-18).
				const st = this.getStance();
				if (st === IE_ANI.CAST) {
					this.fallbackStanceTicks = 0;
				} else if (st === IE_ANI.CONJURE) {
					this.fallbackStanceTicks = (this.fallbackStanceTicks ?? 0) + 1;
					if (this.fallbackStanceTicks >= 9) {
						this.fallbackStanceTicks = 0;
						this.setStance(IE_ANI.READY);
					}
				} else {
					this.fallbackStanceTicks = 0;
					this.setStance(IE_ANI.AWAKE);
				}
			}
			this.updateModalState(game.gameTime);
			return;
		}
		const first = anim[0].first;
		// Port deviation (rule 25; IDLECYCLE-1): Animation::NextFrame has no end for a movement that loops (Animation.cpp:116),
		// and the two that HandleActorStance leaves for another, AWAKE and READY, both loop. So upstream nobody but the party
		// looks around, and whoever stood ready for a fight does so for ever.
		const stance = this.getStance?.();
		const circled = first.looped && (stance === IE_ANI.AWAKE || stance === IE_ANI.READY);
		first.looped = false;
		if (first.endReached || circled) {
			// possible stance change
			if (this.handleActorStance()) {
				// restart animation for next time it is needed
				first.endReached = false;
				first.setFrame?.(0);
				const firstShadow = this.currentStance.shadow?.[0]?.first;
				if (firstShadow) {
					firstShadow.endReached = false;
					firstShadow.setFrame?.(0);
				}
			}
		} else {
			// check if walk sounds need to be played (dialog, pause game)
			if (!(this.services.gameControl?.getDialogueFlags?.() & (DF_IN_DIALOG | DF_FREEZE_SCRIPTS))) {
				// footsteps option set, stance
				if (this.svc().footstepSnds && this.getStance?.() === IE_ANI.WALK) this.playWalkSound();
			}
		}
		this.updateModalState(game.gameTime);
	}

	/** UpdateAnimationID (Actor.cpp:11588–11617) — verified, unit-tested (r1575-actor-updanimationid.test.js).
	 * The chain rides the module-level `avprefix.2da` statics (Actor.cpp:252–259, applyAvatarTables);
	 * reading them as instance fields made this method a permanent no-op (wave-14 S1-01). */
	updateAnimationID(derived) {
		// the base animation id
		let newAnimID = avBase;
		const curAnimID = derived ? this.getSafeStat(IE.IE_ANIMATION_ID) : avBase;
		if (newAnimID === 0 || curAnimID < newAnimID || curAnimID > newAnimID + 0x1000) return 1; // no change
		if (!this.InParty) return 1; // too many bugs caused by buggy game data, we change only PCs
		// tables for additive modifiers of the animation id (race, gender, class)
		for (const av of avPrefix) {
			const tm = av.avtable;
			if (!tm) return -3;
			const animModStat = derived ? this.getSafeStat(av.stat) : this.getBase(av.stat);
			newAnimID += tm.queryFieldUnsigned(animModStat, 0);
		}
		if (this.BaseStats[IE.IE_ANIMATION_ID] !== newAnimID)
			this.setBase(IE.IE_ANIMATION_ID, newAnimID);
		if (!derived) {
			this.setAnimationID(newAnimID);
			// setting PST's starting stance to 18 (IE_ANI_PST_START)
			if (avStance !== -1) this.setStance(avStance);
		}
		return 0;
	}

	/**
	 * From the feet to the middle of the body, as the creature stands.
	 *
	 * Port deviation (owner directive 2026-12-12, rule 25; BODYMIDDLE-1). Upstream lifts effects that ask for
	 * their bearer's height by the whole bounding box (Actor.cpp:8693, 8723, 8848). That holds the weapon at
	 * its widest, so effects stood above the head and jumped with every swing. The pictures tell what is
	 * meant: shields, flames and sparks around a body are painted around this point, and the stars of
	 * confusion, which belong over the head, ask for 32 more.
	 */
	bodyMiddle() {
		const anims = this.getAnims?.();
		if (!anims?.getAnimation) return this.BBox.h >> 1;
		if (anims.bodyMiddle === undefined) {
			const { stanceID, nextStanceID } = anims;
			const frame = anims.getAnimation(Stance.AWAKE, Orient.S)?.[0]?.getFrame?.(0);
			Object.assign(anims, { stanceID, nextStanceID });
			anims.bodyMiddle = frame?.Frame.y > 0 ? frame.Frame.y >> 1 : null;
			if (anims.bodyMiddle === null)
				Log(
					LogLevel.DEBUG,
					"Actor",
					"{} has no standing picture; effects use its box",
					this.getName(),
				);
		}
		return anims.bodyMiddle ?? this.BBox.h >> 1;
	}

	/** UpdateDrawingRegion (Actor.cpp:8646–8699) — verified, unit-tested (r1576-actor-drawingregion.test.js). */
	updateDrawingRegion() {
		// Region box(Pos, Size()) — Size() is a default-constructed Size (0,0), expanded below
		const box = { x: this.Pos.x, y: this.Pos.y, w: 0, h: 0 };
		// a Region's x/y/w/h are prototype getters, so copy them explicitly (not by spread)
		const rect = (r) => ({ x: r.x, y: r.y, w: r.w, h: r.h });
		// Region::ExpandToRegion — grow box to cover r (plain-object regions here)
		const expandBox = (b, r) => {
			const minX = Math.min(b.x, r.x);
			const minY = Math.min(b.y, r.y);
			const maxX = Math.max(b.x + b.w, r.x + r.w);
			const maxY = Math.max(b.y + b.h, r.y + r.h);
			b.x = minX;
			b.y = minY;
			b.w = maxX - minX;
			b.h = maxY - minY;
		};
		const expandForParts = (parts) => {
			for (const part of parts ?? []) {
				const anim = part.first ?? part[0];
				const animframe = anim?.currentFrame?.();
				if (!animframe) continue;
				const partBBox = rect(animframe.Frame);
				partBBox.x = this.Pos.x - partBBox.x;
				partBBox.y = this.Pos.y - partBBox.y;
				expandBox(box, partBBox);
			}
		};
		expandForParts(this.currentStance?.anim);
		expandForParts(this.currentStance?.shadow);
		box.y -= this.getElevation();
		// BBox is the box containing the actor and all its equipment, but nothing else
		this.setBBox?.(box);
		const mirrorimages = this.Modified[IE.IE_MIRRORIMAGES];
		for (let i = 0; i < mirrorimages; i++) {
			const dir = MirrorImageLocation[i];
			const mirrorBox = rect(this.BBox);
			mirrorBox.x += 3 * OrientdX[dir];
			mirrorBox.y += 3 * OrientdY[dir];
			expandBox(box, mirrorBox);
		}
		if (this.Modified[IE.IE_STATE_ID] & IE.STATE_BLUR) {
			const step = this.getBlurStep();
			const blurBox = rect(this.BBox);
			blurBox.x += step.x * 3;
			blurBox.y += step.y * 3;
			expandBox(box, blurBox);
		}
		for (const vvc of this.vfxQueue ?? []) {
			const r = vvc.drawingRegion?.();
			if (r) {
				if (vvc.SequenceFlags & IE_VVC.HEIGHT /* :8656 (was 2 = LIGHTSPOT until r1325) */)
					r.y -= this.bodyMiddle();
				expandBox(box, r);
			}
		}
		// drawingRegion is the box containing all gfx attached to the actor (Actor.h:526)
		this._drawingRegion = new Region(box.x, box.y, box.w, box.h);
	}

	/** GetBlurStep (Actor.cpp:8704–8725) */
	getBlurStep() {
		const face = this.getOrientation();
		const paced = this.Modified[IE.IE_STATE_ID] & (IE.STATE_HASTED | IE.STATE_SLOWED);
		const stats =
			paced && !this.services.hasFeature?.(GFFlags.RULES_3ED) ? this.BaseStats : this.Modified;
		const rate = signedStat(stats[IE.IE_MOVEMENTRATE]);
		if (this.isInMovingStance())
			return new Point(
				Math.trunc(Math.imul(-OrientdX[face], rate) / 20),
				Math.trunc(Math.imul(-3 * OrientdY[face], rate) / 80),
			);
		const main = reduceToHalf(face);
		const x = OrientdX[main],
			y = OrientdY[main];
		return new Point(
			x === 0 ? 0 : x < 0 ? Math.trunc(((rate + 1) | 0) / 2) : -Math.trunc(rate / 2),
			-Math.sign(y) * Math.trunc(Math.imul(rate, 3) / 8),
		);
	}
	/** DrawingRegion (Actor.h:901, Actor.cpp:8727–8730): the box UpdateDrawingRegion last computed. */
	drawingRegion() {
		return this._drawingRegion ?? super.drawingRegion();
	}

	/** Actor::UpdateDrawingState's VVC pass (Actor.cpp:8608–8636) — verified, unit-tested (fx-play-vvc.test.js). */
	updateVvcCells() {
		const queue = this.vfxQueue ?? [];
		for (let i = 0; i < queue.length; ) {
			const vvc = queue[i];
			// skip two overlays if fx_disable_overlay_modifier is in effect (bg2 demi-liches)
			if (
				this.Modified[IE.IE_DISABLEOVERLAY] &&
				(vvc.ResName === overrideVVC(this, OV.OV_BOUNCE) ||
					vvc.ResName === overrideVVC(this, OV.OV_SPELLTRAP))
			) {
				i++;
				continue;
			}
			if (!(vvc.SequenceFlags & IE_VVC.STATIC)) {
				vvc.setPos?.(this.Pos);
			}
			const endReached = vvc.updateDrawingState?.(this.getOrientation());
			if (endReached) {
				// make sure to delete only one element from the multimap
				const arr = this.vfxDict.get(vvc.ResName);
				if (arr) {
					const k = arr.indexOf(vvc);
					if (k >= 0) arr.splice(k, 1);
					if (!arr.length) this.vfxDict.delete(vvc.ResName);
				}
				queue.splice(i, 1);
				continue;
			}
			if (!vvc.active) vvc.setPhase?.(P_RELEASE);
			i++;
		}
	}

	/** UpdateDrawingState (Actor.cpp:8608–8644). */
	updateDrawingState() {
		this.updateVvcCells();
		if (!this.advanceAnimations?.()) return false;
		this.updateDrawingRegion();
		return true;
	}

	/** UpdateFatigue (Actor.cpp:3184–3239) — verified, unit-tested (r1567-actor-updatefatigue.test.js). */
	updateFatigue() {
		const game = this.services.game;
		const gc = this.services.gameControl;
		if (
			!this.InParty ||
			!game?.gameTime ||
			!gc ||
			gc.inDialog?.() ||
			this.services.inCutSceneMode?.()
		)
			return;
		let updated = false;
		const hourSize = coreTime(this).hour_size;
		if (!this.Timers.lastRested) {
			// just loaded the game; approximate last rest
			this.Timers.lastRested =
				(game.gameTime - Math.imul(2 * hourSize, 2 * this.getBase(IE.IE_FATIGUE) + 1)) >>> 0; // Actor.cpp:3195 — unsigned clock and hour_size
			updated = true;
		} else if (this.Timers.lastFatigueCheck) {
			const period = 4 * hourSize;
			const current = fatiguePeriods(game.gameTime - this.Timers.lastRested, period);
			const previous = fatiguePeriods(
				this.Timers.lastFatigueCheck - this.Timers.lastRested,
				period,
			);
			const fatigueDiff = (current - previous) >>> 0;
			if (fatigueDiff) {
				this.newBase(IE.IE_FATIGUE, fatigueDiff, MOD_TYPE.ADDITIVE);
				updated = true;
			}
		}
		this.Timers.lastFatigueCheck = game.gameTime;
		if (!this.services.hasFeature?.(GFFlags.AREA_OVERRIDE)) {
			// pst has TNO regeneration stored there
			const fatigueBonus =
				this.services.getConstitutionBonus?.(
					4 /* STAT_CON_FATIGUE (Interface.h:210) */,
					this.Modified[IE.IE_CON],
				) ?? 0;
			// Actor.cpp:3212–3215 — signed comparison, unsigned stat storage.
			if ((this.Modified[IE.IE_FATIGUE] | 0) >= fatigueBonus)
				this.Modified[IE.IE_FATIGUE] = (this.Modified[IE.IE_FATIGUE] - fatigueBonus) >>> 0;
			else this.Modified[IE.IE_FATIGUE] = 0;
		}
		// core->ResolveStatBonus(this, "luck") (Actor.cpp:3219) — fatigmod.2da
		const luckMod = this.services.gameData?.resolveStatBonus(this, "luck") ?? 0;
		this.Modified[IE.IE_LUCK] += luckMod;
		if (luckMod < 0) {
			this.addPortraitIcon(PI.FATIGUE);
			if (updated) {
				// stagger the complaint, so long travels don't cause a fatigue choir
				this.Timers.fatigueComplaintDelay =
					(this.services.roll ?? coreRoll)(3, coreTime(this).round_size, 0) * 5;
			}
		} else {
			// the icon can be added manually; eg. by spcl321 in bg2 (berserker enrage)
			if (!this.fxqueue.hasEffectWithParam?.(FX_DISPLAY_PORTRAIT_ICON_REF, PI.FATIGUE)) {
				this.disablePortraitIcon(PI.FATIGUE);
			}
			this.Timers.fatigueComplaintDelay = 0;
		}
		if (this.Timers.fatigueComplaintDelay) {
			this.Timers.fatigueComplaintDelay--;
			if (!this.Timers.fatigueComplaintDelay) {
				this.verbalConstant(
					Verbal.Tired,
					this.services.gameData?.getVBData?.("SPECIAL_COUNT") ?? 0,
				);
			}
		}
	}

	/** UpdateModalState (Actor.cpp:8015–8100) — verified, unit-tested (r1586-actor-hibernate-modal.test.js). */
	updateModalState(gameTime) {
		if (this.Modal.LastApplyTime === gameTime) return;
		// use the combat round size as the original; also skald song duration matches it
		// Actor.cpp:8022 — ieDword sub wraps, then unsigned % before the int narrowing
		const roundFraction =
			((gameTime - (this.Modal.LastApplyTime ?? 0)) >>> 0) %
			this.getAdjustedTime(attackRoundSizeOf(this));
		// iwd2 has autosearch, also useful for dayblindness; apply about every second
		if (
			this.InParty &&
			this.services.hasFeature?.(GFFlags.AUTOSEARCH_HIDDEN) &&
			(this.third || roundFraction % (this.services.defaultTicksPerSec ?? 15) === 0)
		) {
			this.services.applySpell?.("detect", this, this, 0);
		}
		// HACK: reset attacks when the target wandered away (action code should be responsible)
		if (
			this.objects.LastTarget &&
			this.Timers.lastAttack &&
			this.Timers.lastAttack < (gameTime - 1) >>> 0 // Actor.cpp:8035 — gameTime-1 wraps at gameTime==0
		) {
			const target = this.area?.getActorByGlobalID?.(this.objects.LastTarget);
			if (
				!target ||
				target.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD ||
				(target.getStance?.() === IE_ANI.WALK &&
					target.getAnims?.()?.getAnimType?.() === 17) /* IE_ANI_TWO_PIECE */
			) {
				this.stopAttack();
			} else {
				Log(LogLevel.COMBAT, "Attack", "(Leaving attack)"); // Actor.cpp:8041–8043
			}
			this.Timers.lastAttack = 0;
		}
		if (this.Modal.State === Modal.None && !this.Modal.LingeringCount) return;
		const state = this.Modified[IE.IE_STATE_ID];
		const game = this.services.game;
		// apply the modal effect on the beginning of each round
		if (roundFraction === 0) {
			// handle lingering modal spells like bardsong in iwd2
			if (this.Modal.LingeringCount && this.Modal.LingeringSpell) {
				this.Modal.LingeringCount--;
				this.applyModal(this.Modal.LingeringSpell);
			}
			if (this.Modal.State === Modal.None) return;
			// some states and timestop disable modal actions (original omits DISABLED/FROZEN/PETRIFIED)
			if (
				this.immobile() ||
				state &
					(IE.STATE_CONFUSED |
						IE.STATE_DEAD |
						IE.STATE_HELPLESS |
						IE.STATE_PANIC |
						IE.STATE_BERSERK |
						IE.STATE_SLEEP)
			) {
				return;
			}
			// we can set this to 0
			this.Modal.LastApplyTime = gameTime;
			if (!this.Modal.Spell) {
				Log(
					LogLevel.WARNING,
					"Actor",
					"Modal Spell Effect was not set! {}, state {}",
					this.getScriptName() || this.getName(),
					this.Modal.State,
				); // Actor.cpp:8075
				this.Modal.Spell = "*";
			} else if (!isStar(this.Modal.Spell)) {
				if (this.modalSpellSkillCheck()) {
					this.applyModal(this.Modal.Spell);
					// some modals notify each round, some only initially
					const feedback =
						(this.services.modalStates ?? [])[this.Modal.State]?.repeat_msg ||
						this.Modal.FirstApply;
					this.Modal.FirstApply = false;
					if (this.isInExtendedParty() && feedback && this.services.hasFeedback?.(FT.MISC)) {
						const entering = personalizePSTString(
							(this.services.modalStates ?? [])[this.Modal.State]?.entering_str,
							this,
						);
						// Actor.cpp:8086 — strref + SOUND | SPEECH
						this.services.displaymsg?.displayStringNameRef(
							entering,
							GUIColors.WHITE,
							this,
							STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH,
						);
					}
				} else {
					if (this.isInExtendedParty() && this.services.hasFeedback?.(FT.MISC)) {
						const failed = personalizePSTString(
							(this.services.modalStates ?? [])[this.Modal.State]?.failed_str,
							this,
						);
						// Actor.cpp:8091 — strref + SOUND | SPEECH
						this.services.displaymsg?.displayStringNameRef(
							failed,
							GUIColors.WHITE,
							this,
							STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH,
						);
					}
					this.Modal.State = Modal.None;
				}
			}
			// shut everyone up, so they don't whine on a long hiding-in-shadows recon mission
			game?.resetPartyCommentTimes?.();
		}
	}

	/** UseItem (Actor.cpp:9893–9996) — verified, unit-tested (r1560-actor-useitem-cluster.test.js; invalid-item WARNING logs restored per rule 12 (:9842, :9507)). */
	useItem(slot, header, target, flags, damage = 0) {
		const tar = target?.Type === 0 /* ST_ACTOR */ ? target : null;
		if (!tar) return this.useItemPoint(slot, header, target.Pos, flags);
		// HACK: disable use when stunned (remove if stunned/petrified/etc actors stop running scripts)
		if (this.immobile()) return false;
		// only one potion per round; skip for our internal attack projectile
		if (!(flags & UI_NOAURA) && this.auraPolluted?.()) return false;
		const item = this.inventory.getSlotItem(slot);
		if (!item) return false;
		const itemRef = item.ItemResRef;
		const gameData = this.services.gameData;
		const itm = gameData?.getItem(itemRef);
		if (!itm) {
			Log(LogLevel.WARNING, "Actor", "Invalid quick slot item: {}!", itemRef); // Actor.cpp:9919
			return false; // quick item slot contains invalid item resref
		}
		gameData.freeItem?.(itm, itemRef, false); // Actor.cpp:9922
		if (!this.tryUsingMagicDevice(itm, header)) {
			this.chargeItem(slot, header, item, itm, flags & UI_SILENT, !(flags & UI_NOCHARGE));
			this.AuraCooldown = attackRoundSizeOf(this);
			return false;
		}
		// item is depleted for today (CHG_DAY=3, Item.h:98)
		if (itm.useCharge?.(item.Usages, header, false) === CHG.DAY) return false;
		const pro = itm.getProjectile?.(
			this,
			header,
			target.Pos,
			slot,
			flags & UI_MISS,
			this.services.itemServices ?? {},
		);
		// ChargeItem can break the item, now invalidating everything, so look things up in advance
		let weaponTypeIdx = 0;
		const ranged = header === -2;
		let projectileAnim = 0;
		if (header < 0 && !(flags & UI_MISS)) {
			// using a weapon
			const which = itm.getWeaponHeader?.(ranged);
			if (!which) return false;
			weaponTypeIdx = which.DamageType;
			projectileAnim = which.ProjectileAnimation;
		}
		this.chargeItem(slot, header, item, itm, flags & UI_SILENT, !(flags & UI_NOCHARGE));
		if (!(flags & UI_NOAURA)) this.AuraCooldown = attackRoundSizeOf(this);
		this.resetCommentTime();
		if (!pro) return false;
		pro.setCaster?.(
			this.getGlobalID(),
			this.services.gameData?.getMiscRule?.("ITEM_CASTERLEVEL") ?? 0,
		);
		pro.SFlags &= ~2; // PSF_FLYING (Projectile.h:56)
		if (flags & UI_FAKE) {
			return true;
		} else if (header < 0 && !(flags & UI_MISS)) {
			// using a weapon
			const AttackEffect = this.fxqueue.createEffect?.(
				this.services.fxDamageRef ?? { name: "Damage", opcode: -1 },
				damage,
				this.convertDamageType(weaponTypeIdx) << 16,
				FX_DURATION.INSTANT_LIMITED,
			);
			if (AttackEffect) {
				AttackEffect.Projectile = projectileAnim;
				AttackEffect.Target = 2; // FX_TARGET_PRESET
				AttackEffect.Parameter3 = 1;
				AttackEffect.SourceType = 1;
				AttackEffect.SourceRef = itemRef;
				AttackEffect.CasterID = this.getGlobalID();
				AttackEffect.VariableName = this.getScriptName();
				AttackEffect.IsVariable = this.svc().pstflags
					? this.getCriticalType()
					: flags & UI_CRITICAL;
				pro.getEffects?.().addEffect?.(AttackEffect, true);
			}
			if (ranged) {
				this.fxqueue.addWeaponEffects?.(
					pro.getEffects?.(),
					this.services.fxRangedRef ?? { name: "SetRangedEffect", opcode: -1 },
				);
			} else {
				// EEs add a single bit to fx_melee for only applying with monk fists
				const param2 = this.inventory.fistsEquipped() && this.getMonkLevel() ? 4 : 0;
				this.fxqueue.addWeaponEffects?.(
					pro.getEffects?.(),
					this.services.fxMeleeRef ?? { name: "SetMeleeEffect", opcode: -1 },
					param2,
				);
				// ignore timestop
				pro.travelData.flags |= 0x4000; // TravelData::PTF_TIMELESS (Projectile.h:182)
			}
			this.attackProjectile = pro;
			// check if critical hit needs a screenshake
			const pm = this.InParty || (target.Type === 0 /* ST_ACTOR */ && target.InParty);
			if (flags & UI_CRITICAL && this.svc().critHitShake && pm) this.attackProjectile.Shake = 10;
		} else {
			// launch it now as we are not attacking
			this.setOrientationFromPoints(this.Pos, target.Pos, false);
			this.getCurrentArea()?.addProjectile?.(pro, this.Pos, tar.getGlobalID(), false);
		}
		return true;
	}

	/** UseItemPoint (Actor.cpp:9562–9611) — verified, unit-tested (r1560-actor-useitem-cluster.test.js). */
	useItemPoint(slot, header, target, flags) {
		const item = this.inventory.getSlotItem(slot);
		if (!item) return false;
		// HACK: disable use when stunned (remove if stunned/petrified/etc actors stop running scripts)
		if (this.immobile()) return false;
		// only one potion/wand per round
		if (!(flags & UI_NOAURA) && this.auraPolluted?.()) return false;
		const itemRef = item.ItemResRef;
		const gameData = this.services.gameData;
		const itm = gameData?.getItem(itemRef, true);
		if (!itm) {
			Log(LogLevel.WARNING, "Actor", "Invalid quick slot item: {}!", itemRef); // Actor.cpp:9580
			return false; // quick item slot contains invalid item resref
		}
		gameData.freeItem?.(itm, itemRef, false); // Actor.cpp:9583
		if (!this.tryUsingMagicDevice(itm, header)) {
			this.chargeItem(slot, header, item, itm, flags & UI_SILENT, !(flags & UI_NOCHARGE));
			this.AuraCooldown = attackRoundSizeOf(this);
			return false;
		}
		// item is depleted for today (CHG_DAY=3, Item.h:98)
		if (itm.useCharge?.(item.Usages, header, false) === CHG.DAY) return false;
		const pro = itm.getProjectile?.(
			this,
			header,
			target,
			slot,
			flags & UI_MISS,
			this.services.itemServices ?? {},
		);
		this.chargeItem(slot, header, item, itm, flags & UI_SILENT, !(flags & UI_NOCHARGE));
		if (!(flags & UI_NOAURA)) this.AuraCooldown = attackRoundSizeOf(this);
		this.resetCommentTime();
		if (pro) {
			pro.setCaster?.(
				this.getGlobalID(),
				this.services.gameData?.getMiscRule?.("ITEM_CASTERLEVEL") ?? 0,
			);
			this.setOrientationFromPoints(this.Pos, target, false);
			this.getCurrentArea()?.addProjectile?.(pro, this.Pos, target);
			return true;
		}
		return false;
	}

	/** VerbalConstant (Actor.cpp:3587–3621) — verified, unit-tested (r1581-actor-verbalconstant-sound.test.js) (soundset wav vs strref). */
	verbalConstant(start, count = 1, flags = 0) {
		const vb = vcMap[start] ?? start; // Actor.cpp:93 static, VCMap[start] at :3590
		if (vb !== Verbal.Die) {
			// can't talk when dead
			if (this.Modified[IE.IE_STATE_ID] & IE.STATE_CANTLISTEN) return false;
		}
		// Actor.cpp:3596 — toggle DS_CONSOLE | DS_SPEECH | DS_CIRCLE (GameScript.h:30–41 values;
		// until r1325 this used 1|2|4, i.e. WAIT|HEAD|CONSOLE)
		const f = flags ^ (DSF.CONSOLE | DSF.SPEECH | DSF.CIRCLE);
		// if we are main character (has SoundSet) we have to check a corresponding wav file exists
		let found = false;
		if (this.PCStats?.SoundSet) {
			const soundRef = { ref: "" };
			let n = count;
			do {
				n--;
				const firstVB = vb;
				this.getVerbalConstantSound(soundRef, firstVB + n);
				const soundFolder = this.getSoundFolder(1, soundRef.ref);
				if (
					this.services.gameData?.exists?.(soundFolder, SClassID.IE_WAV_CLASS_ID, true) ||
					this.services.gameData?.exists?.(soundFolder, SClassID.IE_OGG_CLASS_ID, true)
				) {
					this.services.displayStringCoreVC?.(
						this,
						firstVB + RAND(0, n),
						f | DSF.CONST | DSF.RESOLVED, // :3598 (was 16|32 = NONAME|SILENT)
					);
					found = true;
					break;
				}
			} while (n > 0);
		} else {
			// if we are anyone else we have to check there is a corresponding strref
			const str = this.getVerbalConstant(vb, count);
			if (str != null && str !== -1) {
				this.services.displayStringCore?.(this, str, f);
				found = true;
			}
		}
		return found;
	}

	/** WasClass (Actor.cpp:11714–11726) — verified, unit-tested (r1603-actor-misc-laws.test.js). */
	wasClass(oldClassID) {
		const levelslotsbg = this.services.levelslotsbg ?? bgClassSlots;
		const classID = oldClassID >>> 0;
		if (classID >= levelslotsbg.length) return false;
		const mcWas = this.getBase(IE.IE_MC_FLAGS) & IE.MC_WAS_ANY;
		if (!mcWas) return false;
		return mcWasFlags[levelslotsbg[classID]] === mcWas; // Actor.cpp:127 static
	}

	/** WeaponDamageBonus (Actor.cpp:7715–7730) — strength damage: 3rd-edition ability bonus
	 * (×1.5 two-handed, ×0.5 offhand, C int division truncating toward zero for penalties),
	 * else the STRMOD table. — verified, unit-tested (actor-verify.test.js). */
	weaponDamageBonus(wi) {
		if (wi.wflags & 32 /* WEAPON_USESTRENGTH */ || wi.wflags & 64 /* WEAPON_USESTRENGTH_DMG */) {
			if (this.third) {
				let bonus = this.getAbilityBonus(IE.IE_STR);
				// 150% bonus for twohanders
				if (wi.itemflags & 0x200 /* IE_INV_ITEM_TWOHANDED */) bonus += Math.trunc(bonus / 2);
				// only 50% for the offhand
				if (wi.wflags & 16 /* WEAPON_LEFTHAND */) bonus = Math.trunc(bonus / 2);
				return bonus;
			}
			return (
				this.svc().getStrengthBonus?.(1, this.getStat(IE.IE_STR), this.getStat(IE.IE_STREXTRA)) ?? 0
			);
		}
		return 0;
	}

	/**
	 * dumpMaxValues — a debug helper whose upstream body is **inside `#if 0`**
	 * (Actor.cpp:5028–5041): it is never compiled, and nothing in the oracle calls it
	 * (`dumpMaxValues` has exactly that one hit, the dead definition). So there is no
	 * upstream behaviour to be faithful to here — the port keeps the function as a
	 * diagnostic of its own, and the only law it can be pinned against is the one it
	 * reads: `maximumValues`, the array `MAXIMUM_VALUES` fills in the constructor and
	 * `getStat` clamps against. (`maximum_values` — the `#if 0` body's spelling — is a
	 * member that exists only in that dead block; W19-S3-03/S3-05.)
	 * — port addition, pinned for what it reads (wave19-s3-actordump.test.js), no
	 * parity claim.
	 */
	dumpMaxValues() {
		const sym = this.services.loadSymbol?.("stats");
		if (sym != null && sym !== -1) {
			for (let i = 0; i < MAX_STATS; i++) {
				Log(LogLevel.DEBUG, "Actor", "{}({}) {}", i, sym.getValue?.(i), this.maximumValues?.[i]);
			}
		}
	}

	/** getSizeCategory (Actor.cpp:11964–11967) — verified, unit-tested (actor-speed.test.js). */
	getSizeCategory() {
		return this.circleSize;
	}
}

/** AdjustSaveVsSchool (Actor.cpp:3255–3267) — SaveVsSchoolModifier effect. */
function adjustSaveVsSchool(base, school, fx) {
	if (fx && fx.IsVariable === (school & 0xffff)) {
		if (fx.Parameter2 === MOD_TYPE.ABSOLUTE) return fx.Parameter1 | 0;
		if (fx.Parameter2 === MOD_TYPE.PERCENT)
			return Math.trunc((Math.imul(base, fx.Parameter1) >>> 0) / 100);
		return (base + fx.Parameter1) | 0;
	}
	return base;
}

// --- Post-change functions (Actor.cpp:1147–1212) — module-level, faithful to
// the upstream static functions. Registered via Actor.registerDefaultPCFs. ---

/** pcf_level (Actor.cpp:951–972) — recompute levels and fist, apply CLAB on a change. */
function pcf_level(actor, oldValue, newValue, baseClass = 0) {
	const sum =
		actor.getFighterLevel() +
		actor.getMageLevel() +
		actor.getThiefLevel() +
		// a BG2 Barbarian is a fighter kit, and that level is counted above
		(actor.creVersion === CREVersion.V2_2 ? actor.getBarbarianLevel() : 0) +
		actor.getBardLevel() +
		actor.getClericLevel() +
		actor.getDruidLevel() +
		actor.getMonkLevel() +
		actor.getPaladinLevel() +
		actor.getRangerLevel() +
		actor.getSorcererLevel() +
		actor.getShamanLevel();
	actor.setBase(IE.IE_CLASSLEVELSUM, sum);
	actor.setupFist();
	if (newValue !== oldValue) actor.applyKit(false, baseClass, newValue - oldValue);
	actor.GotLUFeedback = false; // Actor.cpp:971
}

/** pcf_class (Actor.cpp:1048–1062) prepares class state before level callbacks run. */
function pcf_class(actor, _oldValue, newValue) {
	const iwd2 = actor.creVersion === CREVersion.V2_2;
	actor.resetMC();
	actor.initButtons(actor.getActiveClass(), !iwd2);
	if (iwd2 && actor.Ticks === 0 && actor.PCStats) {
		for (let i = 0; i < 3; i++) actor.PCStats.QSlots[i] = DefaultButtons[i];
	}
	actor.changeSorcererType(newValue);
}

/** pcf_hitpoint (Actor.cpp:1147–1177) — clamp HP to max/min, Die at <= 0, else the hurt cry
 * on crossing below a third of max HP. */
export function pcf_hitpoint(actor, oldValue, hp) {
	if (actor.Timers.checkHP === 2) return;
	if (actor.getInternalFlag() & IF.REALLYDIED) return;
	let h = hp | 0;
	const maxhp = actor.getSafeStat(IE.IE_MAXHITPOINTS) | 0;
	// ERWAN.CRE has max 0 and still survives — maxhp 0 means no clamp
	if (maxhp && h > maxhp) h = maxhp;
	const minhp = actor.getSafeStat(IE.IE_MINHITPOINTS) | 0;
	if (minhp && h < minhp) h = minhp;
	if (h <= 0) {
		actor.die(null);
	} else if (Math.imul(3, oldValue | 0) > maxhp && Math.imul(3, h) < maxhp) {
		// :1163–1168 — the hurt cry when HP crosses below a third (testing put it at 25–39%).
		// Actor.cpp:1163–1165 uses signed ieDword multiply (wraps mod 2^32) — Math.imul keeps it.
		actor.verbalConstant(
			Verbal.Hurt,
			actor.services.gameData?.getVBData?.("SPECIAL_COUNT") ?? 0,
			DSF.QUEUE,
		);
	}
	actor.setBaseHP(h);
	actor.Modified[IE.IE_HITPOINTS] = h;
	// Actor.cpp:1173–1176 — HP change on a party member raises EF_PORTRAIT
	if (oldValue !== h && actor.InParty) {
		actor.services.setEventFlag?.(EventFlags.PORTRAIT);
	}
}

/** pcf_maxhitpoint (Actor.cpp:1179–1186) — arm the delayed-HP timer. */
export function pcf_maxhitpoint(actor, _oldValue, _newValue) {
	if (!actor.Timers.checkHP) {
		actor.Timers.checkHP = 1;
		actor.Timers.checkHPTime = actor.svc().getGameTime();
	}
}

/** pcf_minhitpoint (Actor.cpp:1188–1196). */
export function pcf_minhitpoint(actor, _oldValue, hp) {
	if ((hp | 0) > (actor.BaseStats[IE.IE_HITPOINTS] | 0)) {
		actor.setBaseHP(hp);
		pcf_hitpoint(actor, 0, hp);
	}
}

/**
 * pcf_morale (Actor.cpp:829–864) — panic on low morale, recover when it rises,
 * clamp to 20. The state-override (flag+time), cutscene and ACF_OVERRIDE action
 * all suppress panic; oldValue 0 (first run) also suppresses it.
 */
export function pcf_morale(actor, oldValue, newValue) {
	if (!actor.shouldModifyMorale()) return;
	if ((actor.BaseStats[IE.IE_MORALE] | 0) < 0) {
		actor.BaseStats[IE.IE_MORALE] = 0;
		actor.Modified[IE.IE_MORALE] = 0;
	}
	const s = actor.svc();
	const game = s.game ?? actor.getCurrentArea()?.game ?? actor.services.game;
	const diff = (newValue | 0) - (oldValue | 0);
	const cur = actor.getCurrentAction();
	let overriding = !!(cur && cur.flags & ACF_OVERRIDE);
	overriding =
		overriding || !!s.inCutSceneMode?.() || !!(game?.stateOverrideFlag && game?.stateOverrideTime);
	overriding = overriding || oldValue === 0; // first run
	const panicked = actor.BaseStats[IE.IE_STATE_ID] & IE.STATE_PANIC;
	const lowMorale = actor.Modified[IE.IE_MORALE] <= actor.Modified[IE.IE_MORALEBREAK];
	if (!panicked && lowMorale && actor.Modified[IE.IE_MORALEBREAK] !== 0 && !overriding) {
		// iwd2 biases heavily towards running (80/10/10); BG2 uniform 1..3
		const panicMode = RAND(1, 3);
		const attacker = game?.getActorByGlobalID?.(actor.objects.LastAttacker) ?? null;
		actor.panic(attacker, panicMode, true);
	} else if (panicked && diff > 0) {
		// recover only if we have really just recovered (not panic from elsewhere).
		// Actor.cpp:854 — `Modified[] - diff` is an ieDword minus an int, so C++ subtracts and
		// compares **unsigned**: a rise from below zero wraps past MORALEBREAK and never recovers.
		const recovered =
			(actor.Modified[IE.IE_MORALE] - diff) >>> 0 <= actor.Modified[IE.IE_MORALEBREAK] &&
			!lowMorale;
		if (recovered || actor.Modified[IE.IE_MORALEBREAK] === 0) {
			actor.setBaseBit(IE.IE_STATE_ID, IE.STATE_PANIC, false);
			actor.clearActions();
		}
	} else if (actor.BaseStats[IE.IE_MORALE] > 20) {
		actor.BaseStats[IE.IE_MORALE] = 20;
	}
	s.setCircleSize?.(actor); // for new colour
}

/** pcf_morale_break (Actor.cpp:866–870) — massage params so diff works for both. */
export function pcf_morale_break(actor, oldValue, newValue) {
	pcf_morale(actor, 0, newValue - oldValue);
}

/** pcf_stat (Actor.cpp:1198–1209) — death-on-zero-stat or floor 1. */
export function pcf_stat(actor, newValue, stat) {
	if ((newValue | 0) <= 0) {
		const { hasFeature } = actor.svc();
		// HasEffectWithParam is EffectQueue's own law (EffectQueue.js:488, EffectQueue.cpp:1793);
		// asking svc() for it read a key no services object has, so `!undefined` made every actor
		// mortal under DEATH_ON_ZERO_STAT (wave-14 S1-03).
		const protectedByMinimumBaseStats = Boolean(
			actor.fxqueue?.hasEffectWithParam?.("MinimumBaseStats", 1),
		);
		if (hasFeature(GFFlags.DEATH_ON_ZERO_STAT) && !protectedByMinimumBaseStats) {
			actor.die(null);
		} else {
			actor.Modified[stat] = 1;
		}
	}
}

/** pcf_stat_str (Actor.cpp:1208–1211). */
export function pcf_stat_str(actor, _o, n) {
	pcf_stat(actor, n, IE.IE_STR);
}

/** pcf_stat_int (Actor.cpp:1213–1216). */
export function pcf_stat_int(actor, _o, n) {
	pcf_stat(actor, n, IE.IE_INT);
}

/**
 * pcf_stat_wis (Actor.cpp:1218–1232) — the wisdom modifier also moves the will
 * save (3ed) or, on the 2ed games, the `luckbon.2da` luck bonus (+1 at 15, 18
 * and 25).
 */
export function pcf_stat_wis(actor, oldValue, newValue) {
	pcf_stat(actor, newValue, IE.IE_WIS);
	if (actor.third) {
		const oldBonus = actor.getAbilityBonus(IE.IE_WIS, oldValue);
		actor.Modified[IE.IE_SAVEWILL] += actor.getAbilityBonus(IE.IE_WIS) - oldBonus;
	} else {
		// also gives a +1 Luck bonus at 15, 18, and 25
		const luckbon = actor.svc().gameData?.loadTable?.("luckbon", true) ?? null;
		if (luckbon) {
			const oldBonus = luckbon.queryFieldSigned(oldValue, 0);
			actor.Modified[IE.IE_LUCK] += luckbon.queryFieldSigned(newValue, 0) - oldBonus;
		}
	}
}

/** pcf_stat_dex (Actor.cpp:1234–1241) — the 3ed reflex save follows the dex modifier. */
export function pcf_stat_dex(actor, oldValue, newValue) {
	pcf_stat(actor, newValue, IE.IE_DEX);
	if (actor.third) {
		const oldBonus = actor.getAbilityBonus(IE.IE_DEX, oldValue);
		actor.Modified[IE.IE_SAVEREFLEX] += actor.getAbilityBonus(IE.IE_DEX) - oldBonus;
	}
}

/**
 * pcf_stat_con (Actor.cpp:1243–1253) — a constitution change re-derives hp
 * (unless the delayed-HP timer is running) and, on 3ed, the fortitude save.
 */
export function pcf_stat_con(actor, oldValue, newValue) {
	pcf_stat(actor, newValue, IE.IE_CON);
	if (!actor.Timers.checkHP) {
		pcf_hitpoint(actor, 0, actor.BaseStats[IE.IE_HITPOINTS]);
	}
	if (actor.third) {
		const oldBonus = actor.getAbilityBonus(IE.IE_CON, oldValue);
		actor.Modified[IE.IE_SAVEFORTITUDE] += actor.getAbilityBonus(IE.IE_CON) - oldBonus;
	}
}

/** pcf_stat_cha (Actor.cpp:1255–1258). */
export function pcf_stat_cha(actor, _o, n) {
	pcf_stat(actor, n, IE.IE_CHR);
}

/** OVERLAY_COUNT (overlays.h:14) — the IE_SANCTUARY bitfield width. */
export const OVERLAY_COUNT = 32;

// EE overlay-graphic overrides (OverrideVVC, Actor.cpp:1296–1309): the effect's Resource
// replaces the overlay.2da bam when one of these effects is active with Parameter2 1
const OVERLAY_REFS = {
	[OV.OV_SANCTUARY]: "Overlay:Sanctuary",
	[OV.OV_ENTANGLE]: "Overlay:Entangle",
	[OV.OV_MINORGLOBE]: "Overlay:MinorGlobe",
	[OV.OV_SHIELDGLOBE]: "Overlay:ShieldGlobe",
	[OV.OV_WEB]: "Overlay:Web",
	[OV.OV_GREASE]: "Overlay:Grease",
};

/**
 * OverrideVVC (Actor.cpp:1291–1324) — the VVC/BAM resref of overlay `idx`: the
 * overlay.2da column 0 entry (hcOverlays, loaded by InitActorTables), an active
 * EE Overlay:* effect's resource, or the big resilient sphere for large actors.
 */
export function overrideVVC(actor, idx) {
	let overlayGfx = actor.svc().hcOverlays?.[idx]?.bam ?? "";
	if (idx <= OV.OV_MINORGLOBE && idx !== OV.OV_SPELLTRAP) {
		const fx = actor.fxqueue?.hasEffectWithParam(OVERLAY_REFS[idx], 1);
		if (fx?.Resource) overlayGfx = fx.Resource;
	}
	// iwds have two sizes for Otiluke's resilient sphere spwi413; bg2 uses the GOI overlay number
	if (idx === OV.OV_RESILIENT && actor.circleSize > 2) overlayGfx = "ORSPHEB";
	return overlayGfx;
}

/** handle_overlay (Actor.cpp:1326–1352) — attach overlay `idx`'s VVC once. */
export function handle_overlay(actor, idx) {
	if (idx >= OVERLAY_COUNT || actor.findOverlay(idx)) return;
	const overlayGfx = overrideVVC(actor, idx);
	const sca = actor.services.gameData?.getScriptedAnimation?.(overlayGfx, false) ?? null;
	if (!sca) return;
	// many are stored as bams and can't be translucent by default
	sca.setBlend();
	// always drawn for party members; the rest must not be invisible to have it
	// (IE_AVATARREMOVAL and unscheduled are handled by not drawing at all)
	if (
		!actor.InParty &&
		actor.Modified[IE.IE_STATE_ID] & (actor.svc().stateInvisible ?? 0) &&
		!((actor.svc().hcOverlays?.[idx]?.flags ?? 0) & HC_INVISIBLE)
	) {
		return;
	}
	// the UNDER column: drawn below the actor
	if ((actor.svc().hcLocations ?? 0) & (1 << idx)) sca.ZOffset = -1;
	actor.addVVCell(sca);
}
const HC_INVISIBLE = 1; // Actor.cpp:215

/** pcf_entangle (Actor.cpp:1354–1363) — de/activates the entangle overlay. */
export function pcf_entangle(actor, oldValue, newValue) {
	if (newValue & 1) handle_overlay(actor, OV.OV_ENTANGLE);
	if (oldValue & 1) actor.removeVVCells(OV.OV_ENTANGLE);
}

/**
 * pcf_sanctuary (Actor.cpp:1365–1384) — de/activates the sanctuary and the other
 * overlays: unlike the IE, GemRB uses this stat as the overlay.2da bitfield.
 */
export function pcf_sanctuary(actor, oldValue, newValue) {
	const changed = (newValue ^ oldValue) >>> 0;
	if (!changed) return;
	for (let i = 0; i < OVERLAY_COUNT; i++) {
		const mask = (1 << i) >>> 0;
		if (changed & mask) {
			if (newValue & mask) handle_overlay(actor, i);
			else if (oldValue & mask) actor.removeVVCells(i);
		}
	}
}

/** The single-overlay PCFs — Actor.cpp:1386–1446: bit 0 (any value for bounce) adds it. */
function overlayPCF(idx, anyValue = false) {
	return (actor, oldValue, newValue) => {
		if (anyValue ? newValue : newValue & 1) {
			handle_overlay(actor, idx);
			return;
		}
		if (anyValue ? oldValue : oldValue & 1) actor.removeVVCells(idx);
	};
}
export const pcf_shieldglobe = overlayPCF(OV.OV_SHIELDGLOBE);
export const pcf_minorglobe = overlayPCF(OV.OV_MINORGLOBE);
export const pcf_grease = overlayPCF(OV.OV_GREASE);
// the web effect also immobilizes the actor
export const pcf_web = overlayPCF(OV.OV_WEB);
export const pcf_bounce = overlayPCF(OV.OV_BOUNCE, true);

// Locked palettes for petrified/frozen actors (Actor.cpp:198–199, 1099–1101)
const ICE_GRADIENT = 71;
const STONE_GRADIENT = 72;
const fullwhite = Object.freeze(new Array(7).fill(ICE_GRADIENT));
const fullstone = Object.freeze(new Array(7).fill(STONE_GRADIENT));

/**
 * UpdateHappiness (Actor.cpp:872–905) — party mood from happy.2da at the party
 * reputation; on change (after startup) speak the mood line, and at the
 * breaking point leave the party unless IgnoreReputationBreakingPoint is active.
 */
function UpdateHappiness(actor) {
	if (!actor.InParty) return;
	const s = actor.svc();
	if (!s.hasFeature?.(GFFlags.HAPPINESS)) return;
	if (!actor.PCStats) return;
	const game = s.game;
	const newHappiness = getHappiness(actor, game?.reputation ?? 0, s.gameData);
	if (newHappiness === actor.PCStats.Happiness) return;
	actor.PCStats.Happiness = newHappiness;
	if (!actor.Ticks) return; // skip feedback on startup
	switch (newHappiness) {
		case -80:
			actor.verbalConstant(Verbal.Unhappy, 1, DSF.QUEUE);
			break;
		case -160:
			actor.verbalConstant(Verbal.UnhappySerious, 1, DSF.QUEUE);
			break;
		case -300: {
			actor.verbalConstant(Verbal.BreakingPoint, 1, DSF.QUEUE);
			const fx = actor.fxqueue?.hasEffect("IgnoreReputationBreakingPoint");
			if (!fx && actor !== game?.getPC(0, false)) game?.leaveParty(actor);
			break;
		}
		case 80:
			actor.verbalConstant(Verbal.Happy, 1, DSF.QUEUE);
			break;
		default:
			break; // case 0
	}
}

/** pcf_reputation (Actor.cpp:906–933) — rangers/paladins fall at low reputation. */
export function pcf_reputation(actor, oldValue, newValue) {
	if (oldValue === newValue) return;
	const s = actor.svc();
	const reputationFallCutOff = 10 * (s.gameData?.getMiscRule?.("REPUTATION_FALL_CUT_OFF") ?? 0);
	if (actor.InParty && newValue >>> 0 <= reputationFallCutOff) {
		let match = 0;
		if (actor.getRangerLevel()) match = 1;
		else if (actor.getPaladinLevel()) match = 2;
		if (match === 0) return;
		// check if there is an exception for this kit
		const tm = s.gameData?.loadTable("fallen", true);
		if (tm) {
			const kit = actor.getStat(IE.IE_KIT);
			if (tm.queryFieldSigned(actor.getKitName(kit), "FALLEN") === 0) return;
		}
		// GameScript::RemoveRangerHood / RemovePaladinHood (Actions.cpp:4090–4118)
		if (match === 1) s.removeRangerHood?.(actor);
		else s.removePaladinHood?.(actor);
	}
	UpdateHappiness(actor);
}

/** pcf_berserk (Actor.cpp:935–939) — the berserk circle colour. */
export function pcf_berserk(actor) {
	actor.setCircleSize();
}

/** pcf_ea (Actor.cpp:941–947) — enemies can't stay selected. */
export function pcf_ea(actor, _oldValue, newValue) {
	if (actor.Selected && newValue > IE.EA_GOODCUTOFF) {
		actor.svc().game?.selectActor(actor, false, 0 /* SELECT_NORMAL */);
	}
	actor.setCircleSize();
}

/** pcf_animid (Actor.cpp:1096–1099). */
export function pcf_animid(actor, _oldValue, newValue) {
	actor.setAnimationID(newValue);
}

/** pcf_state (Actor.cpp:1105–1119) — stone/ice palettes, else infravision + unlock. */
export function pcf_state(actor, oldValue, State) {
	if (actor.InParty) actor.svc().setEventFlag?.(EventFlags.PORTRAIT);
	// Port deviation (rule 25; PANICRING-1): panic and rage colour the circle (Actor.cpp:484), but upstream
	// colours it anew only for morale, sides and talks, so the ring of a fear spell came late or never went.
	if ((oldValue ^ State) & (IE.STATE_PANIC | IE.STATE_BERSERK)) actor.setCircleSize();
	if (State & IE.STATE_PETRIFIED) {
		actor.setLockedPalette(fullstone);
		return;
	}
	if (State & IE.STATE_FROZEN) {
		actor.setLockedPalette(fullwhite);
		return;
	}
	// it is not enough to check the new state
	actor.svc().game?.infravision();
	actor.unlockPalette();
}

/** pcf_extstate (Actor.cpp:1123–1140) — the seven eyes overlays face by eye count. */
export function pcf_extstate(actor, oldValue, State) {
	if ((oldValue ^ State) & IE.EXTSTATE_SEVEN_EYES) {
		let eyeCount = 7; // NNW
		for (let mask = IE.EXTSTATE_EYE_MIND; mask <= IE.EXTSTATE_EYE_STONE; mask = mask * 2) {
			if (State & mask) eyeCount = prevOrientation(eyeCount);
		}
		actor.findOverlay(OV.OV_SEVENEYES)?.setOrientation(eyeCount);
		actor.findOverlay(OV.OV_SEVENEYES2)?.setOrientation(eyeCount);
	}
}

/**
 * pcf_xp (Actor.cpp:1260–1277) — announce a possible level up once. The
 * GUIScript call LUCommon.CanLevelUp is the injected `canLevelUp` (core/LevelUp.js port).
 */
export function pcf_xp(actor) {
	const pc = actor.InParty;
	const s = actor.svc();
	if (pc && !actor.GotLUFeedback && s.canLevelUp) {
		if (!s.canLevelUp(actor)) return;
		if (s.hasFeature(GFFlags.ONSCREEN_TEXT)) {
			const ref = s.displaymsg?.getStringReference?.(HCStrings.LevelUp, actor);
			actor.overHead.setText(s.getString?.(ref) ?? "");
		} else {
			s.displaymsg?.displayConstantStringName(HCStrings.LevelUp, GUIColors.WHITE, actor);
			s.setEventFlag?.(EventFlags.PORTRAIT);
		}
		actor.GotLUFeedback = true;
	}
}

/** pcf_gold (Actor.cpp:1279–1289) — party members donate gold to the pool (GemRB-only). */
export function pcf_gold(actor) {
	const s = actor.svc();
	// disabled for test runners, so saves appear identical
	if (actor.InParty && !s.useAsLibrary) {
		s.game?.addGold(actor.BaseStats[IE.IE_GOLD]);
		actor.BaseStats[IE.IE_GOLD] = 0;
	}
}

/** pcf_alignment (Actor.cpp:1448–1451). */
export function pcf_alignment(actor) {
	UpdateHappiness(actor);
}

/** pcf_avatarremoval (Actor.cpp:1453–1463) — removed avatars leave the search map. */
export function pcf_avatarremoval(actor, _oldValue, newValue) {
	const map = actor.getCurrentArea();
	if (!map) return;
	if (newValue) map.clearSearchMapFor(actor);
	else map.blockSearchMapFor(actor);
}

/** pcf_dbutton (Actor.cpp:1465–1471) — refresh the action bar for disabled buttons. */
export function pcf_dbutton(actor) {
	if (actor.isSelected()) actor.svc().setEventFlag?.(EventFlags.ACTION);
}

/** pcf_intoxication (Actor.cpp:1473–1489) — capped by intoxcon.2da, permanent. */
export function pcf_intoxication(actor, oldValue, newValue) {
	const intoxCon = actor.svc().gameData?.loadTable("intoxcon", true);
	let maxIntox = 100; // maximum_values[IE_INTOXICATION]
	let diff = (newValue - oldValue) | 0;
	if (intoxCon) {
		const con = String(actor.getStat(IE.IE_CON));
		maxIntox = intoxCon.queryFieldUnsigned(con, "INTOXICATION_CAP");
		const intoxRate = intoxCon.queryFieldSigned(con, "INTOXICATION_RATE");
		// not capped for negatives (curing), so it can happen faster during rest
		diff = Math.min(diff, intoxRate);
	}
	// not below zero: that wrapped, lost to the cap and made the sober fully drunk
	// (upstream a614007a1; SOBER-1)
	const sum = ((oldValue | 0) + diff) | 0;
	actor.BaseStats[IE.IE_INTOXICATION] = Math.min(Math.max(0, sum), maxIntox);
	actor.Modified[IE.IE_INTOXICATION] = actor.BaseStats[IE.IE_INTOXICATION];
}

/** pcf_color (Actor.cpp:1491–1497). */
export function pcf_color(actor) {
	actor.getAnims()?.setColors(actor.Modified.slice(IE.IE_COLORS, IE.IE_COLORS + 7));
}

/** pcf_armorlevel (Actor.cpp:1499–1505). */
export function pcf_armorlevel(actor, _oldValue, newValue) {
	actor.getAnims()?.setArmourLevel(newValue);
}

/**
 * post_change_functions (Actor.cpp:1528–1561) by name. The level slots are wired
 * through levelChangePCFs.
 */
const PCF_FUNCTIONS = {
	pcf_intoxication,
	pcf_xp,
	pcf_gold,
	pcf_reputation,
	pcf_entangle,
	pcf_sanctuary,
	pcf_minorglobe,
	pcf_shieldglobe,
	pcf_grease,
	pcf_web,
	pcf_berserk,
	pcf_avatarremoval,
	pcf_dbutton,
	pcf_animid,
	pcf_state,
	pcf_extstate,
	pcf_color,
	pcf_alignment,
	pcf_armorlevel,
	pcf_ea,
	pcf_bounce,
};

const MODAL_COUNT = 6; // Modal::count (Actor.h:50–59)

/**
 * ReadModalStates (Actor.cpp:1637–1655) — modal.2da: per modal state the spell, action,
 * entering/leaving/failed strrefs, the AoE-spell flag and the repeat-message flag. Always
 * Modal::count entries (default-initialized when the table is missing).
 */
export function readModalStates(gameData) {
	const states = Array.from({ length: MODAL_COUNT }, () => ({
		spell: "",
		action: "",
		entering_str: ieStrRef.INVALID,
		leaving_str: ieStrRef.INVALID,
		failed_str: ieStrRef.INVALID,
		aoe_spell: 0,
		repeat_msg: 0,
	}));
	// `gamedata->LoadTable("modal")` (Actor.cpp:1639) is *not* silent (`GameData.h:142` defaults
	// `silent` false), so a missing table logs there and answers six empty states here (round-50
	// QSLOT50-5, rule 12).
	const table = gameData?.loadTable("modal");
	if (!table) return states;
	if (table.getRowCount() > MODAL_COUNT) {
		Log(LogLevel.ERROR, "Actor", "Found new modal state in data! Nothing will happen.");
	}
	for (let i = 0; i < MODAL_COUNT; i++) {
		states[i] = {
			spell: table.queryField(i, 0),
			action: table.queryField(i, 1),
			entering_str: table.queryFieldAsStrRef(i, 2),
			leaving_str: table.queryFieldAsStrRef(i, 3),
			failed_str: table.queryFieldAsStrRef(i, 4),
			aoe_spell: table.queryFieldUnsigned(i, 5),
			repeat_msg: table.queryFieldUnsigned(i, 6),
		};
	}
	return states;
}

/**
 * The wild magic level modifiers of InitActorTables (Actor.cpp:2137–2151): lvlmodwm.2da,
 * one column per roll, MAX_LEVEL rows each. Levels past the table read row `maxrow` (one past
 * the end), i.e. the table's default value — upstream's `if (j < row) row = j` as written.
 */
export function loadWMLevelMods(gameData) {
	const tm = gameData?.loadTable("lvlmodwm", true);
	if (!tm) return [];
	const modRange = tm.getColumnCount();
	const maxrow = tm.getRowCount();
	const mods = [];
	for (let i = 0; i < modRange; i++) {
		mods[i] = new Array(MAX_LEVEL);
		for (let j = 0; j < MAX_LEVEL; j++) {
			let row = maxrow;
			if (j < row) row = j;
			mods[i][j] = tm.queryFieldSigned(row, i);
		}
	}
	return mods;
}

/**
 * Overlay tables (InitActorTables, Actor.cpp:1808–1817): overlay.2da column 0 is the
 * VVC, column 1 the UNDER flag (hcLocations bit), column 2 FLAGS (HC_INVISIBLE).
 */
export function loadOverlayTables(gameData) {
	const hcOverlays = Array.from({ length: OVERLAY_COUNT }, () => ({ bam: "", flags: 0 }));
	let hcLocations = 0;
	const tm = gameData?.loadTable("overlay", true);
	if (tm) {
		for (let i = 0; i < OVERLAY_COUNT; i++) {
			hcOverlays[i] = { bam: tm.queryField(i, 0), flags: tm.queryFieldSigned(i, 2) };
			if (tm.queryFieldSigned(i, 1)) hcLocations = (hcLocations | (1 << i)) >>> 0;
		}
	}
	return { hcOverlays, hcLocations };
}
