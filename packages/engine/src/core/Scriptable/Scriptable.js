// GemRB port metadata (generated)
// Upstream: core/Scriptable/Scriptable.cpp core/Scriptable/Scriptable.h
// Purpose: Common world-object state, action queues, triggers, and script ticks.
// Readiness: 99% (partial)
// Priority: wave 2
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Scriptable/Scriptable.h + the state/accessor/
// trigger/timer/action-queue slice of Scriptable.cpp (round 321, wave 2),
// plus the spell-cast pipeline and its trigger broadcasts. Spell and projectile
// factories are injected through the engine's services.
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Scriptable is the base for Actor/Door/Container/InfoPoint/Area. This slice
// ports the state fields, the constant vocabularies, and the non-executor
// methods. Script scheduling and queue processing use GameScript. Actor
// policy and game-control queries arrive through engine services.
// Host reads (HasFeature, GameTime, trigger flags, area lookup) injected.

import { AudioPreset, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { DebugMode } from "@gemrb-js/formats/core/Debug.js";
import { FX_TARGET } from "@gemrb-js/formats/core/Effect.js";
// Interface::HasFeature (Interface.cpp:1398–1401) — the canonical store, the default for an unset seam (UE-UA-5)
import {
	hasFeature as coreHasFeature,
	GFFlags,
	setBits,
	strtosigned,
} from "@gemrb-js/formats/core/globals.js";
import { ieStrRef, ieVarsMap, makeVariable } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { error, log, logData } from "@gemrb-js/formats/core/Logging/Logging.js";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import { Point, Region, SearchmapPoint } from "@gemrb-js/formats/core/Region.js";
import {
	defaultQueue,
	getSpellDistance,
	IE_SPL,
	resolveSpellNumber,
	SPL_FLAGS,
	spellResourceExists,
} from "@gemrb-js/formats/core/Spell.js";
import { explode } from "@gemrb-js/formats/core/Strings/String.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { HCStrings } from "../../includes/strrefs.js";
import { AREA_TYPE } from "./../../plugins/AREImporter/AREFormat.js";
import { ScriptableType } from "../Core.js";
import { FT, GUIColors } from "../DisplayMessage.js";
import { SpecialSpell } from "../GameData.js";
import { scriptDebugLog } from "../GameScript/ScriptDebugLog.js";
import {
	ACF_OVERRIDE,
	AF_DLG_INSTANT,
	AF_IWD2_OVERRIDE,
	AF_SCR_INSTANT,
	AF_SCRIPTLEVEL,
	MAX_TRIGGERS,
} from "../GameScript/ScriptFlags.js";
import { DF_POSTPONE_SCRIPTS } from "../GUI/GameControlDefs.js";
import { memoSvc } from "../ServiceCache.js";
import { OverHeadText } from "./OverHeadText.js";
import { Favourite } from "./PCStatStruct.js";

/** One warning per process for the `getGameTime` fallback (round-48 GT48-2). */
let gameTimeFallbackWarned = false;

export const MAX_GROUND_ICON_DRAWN = 3;
export const MAX_TRAVELING_DISTANCE = 400;

// script levels / slots (scrlev.ids) (Scriptable.h:42–51)
export const SCR = Object.freeze({
	OVERRIDE: 0,
	AREA: 1,
	SPECIFICS: 2,
	RESERVED: 3,
	CLASS: 4,
	RACE: 5,
	GENERAL: 6,
	DEFAULT: 7,
});
export const MAX_SCRIPTS = 8;
const PROJECTILE_BURNING_DOWN = 6; // ProjectileState.BURNING_DOWN; importing it would close a cycle
export const AI_SCRIPT_LEVEL = 4; // GameScript.h:347
const CS_PARTY_AI = 1; // Game.h:68
const SELECT_QUIET = 2; // Game.h:58
// EF_PORTRAIT / EF_ACTION (Interface.h:158–159) mirror Interface.js EventFlags. They are
// local because importing Interface.js here closes Interface -> Actor -> Selectable ->
// Scriptable before `class Selectable extends Scriptable` can evaluate.
const EF_PORTRAIT = 4;
const EF_ACTION = 8;
const BATTLE_SONG = 1; // Actor.h:50–56
const SHAMAN_DANCE = 5;

// pst trap flags (portal) (Scriptable.h:54–55)
export const PORTAL_CURSOR = 1;
export const PORTAL_TRAVEL = 2;

// trigger flags (Scriptable.h:58–70)
export const TRAP = Object.freeze({
	INVISIBLE: 1,
	RESET: 2,
	DETECTABLE: 8,
	TUTORIAL: 32,
	NPC: 64,
	SILENT: 128,
	DEACTIVATED: 256,
});
export const TRAVEL_PARTY = 4;
export const _TRAVEL_NONPC = 512;
export const _TRAP_USEPOINT = 1024;
export const INFO_DOOR = 2048;

// internal actor flags (Scriptable.h:73–95)
export const IF = Object.freeze({
	JUSTDIED: 2,
	FROMGAME: 4,
	REALLYDIED: 8,
	NORETICLE: 16,
	NOINT: 32,
	CLEANUP: 64,
	RUNNING: 128,
	RUNFLAGS: 128 | 16 | 32,
	INITIALIZED: 0x200,
	USEDSAVE: 0x400,
	GOTAREA: 0x800,
	USEEXIT: 0x1000,
	INTRAP: 0x2000,
	PST_WMAPPING: 0x8000,
	ACTIVE: 0x10000,
	VISIBLE: 0x40000,
	IDLE: 0x100000,
	FORCEUPDATE: 0x400000,
	TRIGGER_AP: 0x800000,
	DUMPED: 0x1000000,
	STOPATTACK: 2 | 8 | 64 | 0x100000,
});

// CheckTravel return values (Scriptable.h:98–104)
export const CT = Object.freeze({
	CANTMOVE: 0,
	ACTIVE: 1,
	GO_CLOSER: 2,
	WHOLE: 3,
	SELECTED: 4,
	MOVE_SELECTED: 5,
});

// xp bonus types (xpbonus.2da) (Scriptable.h:107–110)
export const XP = Object.freeze({ LOCKPICK: 0, DISARM: 1, LEARNSPELL: 2, PICKPOCKET: 3 });

// trigger IDs (Scriptable.h:120–186)
export const TRIGGER = Object.freeze({
	acquired: 0x1,
	attackedby: 0x2,
	help: 0x3,
	joins: 0x4,
	leaves: 0x5,
	receivedorder: 0x6,
	said: 0x7,
	turnedby: 0x8,
	unusable: 0x9,
	alignment: 0xa,
	allegiance: 0xb,
	class: 0xc,
	exists: 0xd,
	general: 0xe,
	hpgt: 0x11,
	morale: 0x14,
	race: 0x17,
	range: 0x18,
	reputation: 0x19,
	specifics: 0x1d,
	hitby: 0x20,
	hotkey: 0x21,
	timerexpired: 0x22,
	trigger: 0x24,
	die: 0x25,
	targetunreachable: 0x26,
	heard: 0x2f,
	becamevisible: 0x33,
	oncreation: 0x36,
	statecheck: 0x37,
	reaction: 0x3c,
	inparty: 0x43,
	checkstat: 0x44,
	died: 0x4a,
	killed: 0x4b,
	entered: 0x4c,
	gender: 0x4c,
	opened: 0x52,
	closed: 0x53,
	detected: 0x54,
	reset: 0x55,
	disarmed: 0x56,
	unlocked: 0x57,
	breakingpoint: 0x5c,
	pickpocketfailed: 0x5d,
	stealfailed: 0x5e,
	disarmfailed: 0x5f,
	picklockfailed: 0x60,
	clicked: 0x70,
	triggerclick: 0x79,
	traptriggered: 0x87,
	partymemberdied: 0x88,
	spellcast: 0x91,
	partyrested: 0x93,
	vacant: 0x94,
	summoned: 0x97,
	harmlessopened: 0x9d,
	harmlessclosed: 0x9e,
	harmlessentered: 0x9f,
	spellcastonme: 0xa1,
	nulldialog: 0xa4,
	wasindialog: 0xa5,
	spellcastpriest: 0xa6,
	spellcastinnate: 0xa7,
	namelessbitthedust: 0xab,
	failedtoopen: 0xaf,
	tookdamage: 0xcc,
	walkedtotrigger: 0xd6,
	secreddoordetected: 0x100,
});
export const TEF_PROCESSED_EFFECTS = 1;

const ClearActionsID = 133; // Scriptable.cpp:33
const AF_DEADMAGIC = 4; // Map.h:58 — area dead-magic flag (see canCast quirk)
// wild surge target-change types (Actor.h:225–227) — local copies: importing
// Actor.js/Projectile.js here would close top-level-extends import cycles.
const WSTC_SETTYPE = 1;
const WSTC_ADDTYPE = 2;
const WSTC_RANDOMIZE = 3;
const PEF_WALL = 32768; // Projectile.h — PEF_WALL
const AUTOPAUSE_SPELLCAST = 9; // Interface.h:182
const IE_ANI_CONJURE = 3; // Movable.h — IE_ANI_CONJURE (local: Movable import cycle)
const IE_ANI_READY = 7; // Movable.h — IE_ANI_READY

/** TriggerEntry (Scriptable.h:200–210). */
export class TriggerEntry {
	constructor(triggerID, param1 = 0, param2 = 0) {
		this.triggerID = triggerID;
		this.param1 = param1;
		this.param2 = param2;
		this.flags = 0;
	}
}

/**
 * Upstream passes TriggerEntry by value (Scriptable.cpp:917, 634) — every
 * recipient stores an independent copy, so flag edits never leak across
 * scriptables. JS objects are references; clone per recipient.
 */
function cloneTrigger(entry) {
	const copy = new TriggerEntry(entry.triggerID, entry.param1, entry.param2);
	copy.flags = entry.flags;
	return copy;
}

/** StoredObjects (Scriptable.h:210). */
export class StoredObjects {
	constructor() {
		this.LastAttacker = 0;
		this.LastCommander = 0;
		this.LastProtector = 0;
		this.LastProtectee = 0;
		this.LastHitter = 0;
		this.LastHelp = 0;
		this.LastTrigger = 0;
		this.LastSeen = 0;
		this.LastTalker = 0;
		this.LastHeard = 0;
		this.LastSummoner = 0;
		this.LastFollowed = 0;
		this.LastMarked = 0;
		this.MyTarget = 0;
		this.LastKilled = 0;
		this.LastMarkedSpell = 0;
		this.LastSpellTarget = 0;
		this.LastTargetPos = new Point(-1, -1); // ResetCastingState, Scriptable.cpp:60,933–938.
		this.LastTarget = 0;
		this.LastTargetPersistent = 0;
		this.LastTargetNamed = 0; // whom the log named as attacked; a port addition (ATTACKLOG-1)
		this.LastSpellOnMe = 0xffffffff;
	}
}

// global ID counter (Scriptable.cpp:29) — starts at 10000
let globalActorCounter = 10000;
/** The next game counts anew, as a new process does upstream: who acts in which tick goes by the number (NEXTGAME-2). */
export function resetGlobalActorCounter() {
	globalActorCounter = 10000;
}
PluginMgr.Get().registerCleanup(resetGlobalActorCounter);

/** Scriptable (Scriptable.h:240–420). */
/** Rule-21 bound for ProcessActions' unbounded upstream loop (w10 SCR-8). */
const MAX_ACTIONS_PER_TICK = 1000;

/** UnselectableType: 1 is GemRB's (Scriptable.cpp:315), 2 a port addition (UNSELECT-1). */
export const UNSELECTABLE = Object.freeze({ WITH_SCRIPTS: 1, PLAIN_CIRCLE: 2 });

export class Scriptable {
	constructor(type, services = {}) {
		this.services = services;
		const hasFeature = services.hasFeature ?? coreHasFeature;
		this.startActive = hasFeature(GFFlags.START_ACTIVE);
		this.third = hasFeature(GFFlags.RULES_3ED);
		this.pst_flags = hasFeature(GFFlags.PST_STATE_FLAGS);

		globalActorCounter = (globalActorCounter + 1) >>> 0;
		this.globalID = globalActorCounter;
		// Scriptable.cpp:46–48 — upstream error() is FATAL+abort; JS throws (r1455)
		if (globalActorCounter === 0) {
			error("Scriptable", "GlobalID overflowed, quitting due to too many actors.");
		}

		this.Type = type;
		this.resetScriptableState();
	}

	/**
	 * The field set a *fresh* Scriptable of `this.Type` carries (Scriptable.cpp's ctor).
	 * `Game#reset` reuses it, because the port keeps one Game instance where upstream
	 * destroys the object and constructs another (`game.reset()`, Interface.cpp:2496;
	 * `game = std::move(newGame)`, :2613). One home for the fields, so a reset cannot
	 * drift from the constructor. `globalID` is deliberately kept: it is the process-wide
	 * handle (Scriptable.cpp:29) that identifies this object for its whole lifetime.
	 */
	resetScriptableState() {
		const type = this.Type;
		this.WaitCounter = 0;
		this.scriptTimers = new Map();
		this.triggers = [];
		this.area = null;
		this.scriptName = "";
		this.InternalFlags = 0;
		this.Dialog = "";
		this.actionQueue = [];
		this.CurrentAction = null;
		this.Pos = new Point(0, 0);
		this.SMPos = new SearchmapPoint(0, 0);
		// Scriptable.h:292 — the floating-text queue owned by every scriptable.
		this.overHead = new OverHeadText(this, this.services);
		this.BBox = new Region();
		this.DialogName = ieStrRef.INVALID;
		this.CurrentActionState = 0;
		this.CurrentActionTarget = 0;
		this.CurrentActionInterruptible = true;
		this.CurrentActionTicks = 0;
		this.Scripts = new Array(MAX_SCRIPTS).fill(null);
		this.scriptLevel = 0;
		this.Ticks = 0;
		this.AdjustedTicks = 0;
		this.ScriptTicks = 0;
		this.IdleTicks = 0;
		this.AuraCooldown = 0;
		this.TriggerCountdown = 0;
		this.locals = new ieVarsMap();
		this.objects = new StoredObjects();
		this.UnselectableTimer = 0;
		this.UnselectableType = 0;
		this.weightsAsCases = 0;
		this.caseSelected = false; // set by the Switch trigger (SWITCH-1)
		this.SpellHeader = 0;
		this.SpellResRef = "";
		this.InterruptCasting = false;

		if (type === ScriptableType.ST_ACTOR) {
			this.InternalFlags = IF.VISIBLE | IF.USEDSAVE;
			if (this.startActive) this.InternalFlags |= IF.ACTIVE;
		} else {
			this.InternalFlags = IF.ACTIVE | IF.VISIBLE | IF.NOINT;
		}
		this.resetCastingState();
		this.clearTriggers();
		this.addTrigger(new TriggerEntry(TRIGGER.oncreation));
	}

	svc() {
		return memoSvc(this, "_svcScriptable", null, () => ({
			hasFeature: () => false,
			getGameTime: () => {
				const time =
					this.services.game?.gameTime ?? this.services.scriptRuntime?.variables.game?.gameTime;
				if (time === undefined) {
					// Rule 12: a silent 0 makes `TimerActive` true forever and `TimerExpired` never
					// fire, so a hand-built Scriptable would look like a broken script (round-48
					// GT48-2). The live boot always supplies one of the two (boot.js:3283,
					// AREImporter.js:248), so this line is the diagnostic for a missing seam.
					if (!gameTimeFallbackWarned) {
						gameTimeFallbackWarned = true;
						log(
							LogLevel.WARNING,
							"Scriptable",
							"getGameTime has no game or script runtime; script timers read 0",
						);
					}
					return 0;
				}
				return time;
			},
			defaultTicksPerSec: 15,
			triggerSaved: (id) => this.services.scriptRuntime?.isSavedTrigger(id) ?? false,
			getScriptableByGlobalID: () => null,
			// DisplaySpellCastMessage seams: feedback off unless the host enables
			// it (then it must also supply getString + displaymsg).
			hasFeedback: () => false,
			getString: () => "",
			// Interface::GetString(HCStrings) overload: HCStrings index → strings.2da strref → text.
			getHCString: () => "",
			displaymsg: null,
			// SpellcraftCheck/SpellCast seams. Upstream reaches the global gamedata
			// (Scriptable.cpp:1351 `gamedata->GetSpell(SpellResRef)`) for EVERY scriptable
			// type, so the default must be that global, not a null stub: with a null stub
			// every non-actor cast (an InfoPoint's ForceSpellPoint) saw a missing spell —
			// CanCast then refused the cast and SpellCast threw on the null (r1767). The
			// injection seam still wins: a caller-supplied services.getSpell overrides it
			// via the spread below (same convention as getSpecialSpell next to it).
			getSpell: (ref, silent) => this.services.gameData?.getSpell(ref, silent) ?? null,
			freeSpell: (spell, ref, free) => this.services.gameData?.freeSpell?.(spell, ref, free),
			roll: (dice, _sides, adj) => (adj | 0) + dice,
			// CanCast seam
			getSpecialSpell: (ref) => this.services.gameData?.getSpecialSpell(ref) ?? 0,
			// SpellCast seams — the live TimeStruct (Game.time) and the queue
			// factory (same injection pattern as Actor.fxqueue; importing
			// EffectQueue here would close a top-level-extends import cycle).
			getTime: () => this.services.game?.time ?? null,
			makeEffectQueue: () => null,
			// ModifyProjectile's ADDTYPE arm applies features to the caster
			applyEffect: (fx, target, _caster) => target.fxqueue?.applyEffect(target, fx),
			// HandleHardcodedSurge's '+' arm casts an extra spell first
			applySpell: () => {},
			...this.services,
		}));
	}

	/** GetLocal (Scriptable.cpp:73–81). */
	getLocal(key, fallback) {
		const entry = this.locals.find(key);
		return entry !== undefined ? entry.value : fallback;
	}

	/** SetScriptName (Scriptable.cpp:83–88) — MakeVariable strips spaces. */
	setScriptName(text) {
		this.scriptName = makeVariable(text);
	}
	/** GetScriptName (Scriptable.cpp:90–93). */
	getScriptName() {
		return this.scriptName;
	}

	/** SetDialog (Scriptable.cpp:95–100). */
	setDialog(resref) {
		if (resref !== "") this.Dialog = resref;
	}
	getDialog() {
		return this.Dialog;
	}

	/** GetCurrentArea (Scriptable.cpp:102–106). */
	getCurrentArea() {
		return this.area;
	}
	/** SetMap (Scriptable.cpp:108–115) — a real map points to itself; anything
	 * else is a broken back-reference and GemRB's error() aborts. */
	setMap(map) {
		if (map && map.getCurrentArea() !== map) {
			error("Scriptable", "Invalid map set!");
		}
		this.area = map;
	}

	/** SetScript (Scriptable.cpp:120–138) — running script gets dead, not reset; NONE inert unless library mode; ai only at AI_SCRIPT_LEVEL. — verified, unit-tested (movable-verify.test.js). */
	setScript(name, index, ai = false) {
		if (!Number.isInteger(index) || index < 0 || index >= MAX_SCRIPTS) {
			// Scriptable.cpp:122–124: error() aborts. JS safety addition: a negative
			// index is also rejected (C++ would corrupt the array).
			error("Scriptable", "Invalid script index!");
		}
		const previous = this.Scripts[index];
		if (previous?.running) {
			previous.dead = true;
		} else {
			previous?.dispose();
		}
		// A running script stays in its slot when it clears itself. The slot
		// loop releases it after Update, unless a replacement has taken over.
		if (!previous?.running) this.Scripts[index] = null;
		if (name && (this.services.useAsLibrary || name.toLowerCase() !== "none")) {
			this.Scripts[index] = this.services.scriptRuntime.createScript(
				name,
				this,
				index,
				ai && index === AI_SCRIPT_LEVEL,
			);
		}
	}

	/** SetSpellResRef (Scriptable.cpp:140–143). */
	setSpellResRef(resref) {
		this.SpellResRef = resref;
	}

	/** DrawingRegion (Scriptable.cpp:145–148). */
	drawingRegion() {
		return this.BBox;
	}

	/** ImmediateEvent (Scriptable.cpp:150–153). */
	immediateEvent() {
		this.InternalFlags |= IF.FORCEUPDATE;
	}

	/** IsPC (Scriptable.cpp:155–159) — EA <= CHARMED. */
	isPC() {
		if (this.Type !== ScriptableType.ST_ACTOR) return false;
		return this.getStat(IE.IE_EA) <= IE.EA_CHARMED;
	}

	/** Update (Scriptable.cpp:161–185). */
	update() {
		this.Ticks++;
		this.AdjustedTicks++;
		if (this.AuraCooldown) this.AuraCooldown--;
		if (this.UnselectableTimer && --this.UnselectableTimer === 0) {
			if (this.Type === ScriptableType.ST_ACTOR) {
				// Scriptable.cpp:171 actor->SetCircleSize(); the port called a `services` seam
				// nothing sets, so the circle never came back after the timer (CHU-98).
				this.setCircleSize();
				if (this.InParty) {
					this.services.game?.selectActor(this, true, SELECT_QUIET);
					this.services.setEventFlag?.(EF_PORTRAIT);
				}
			}
			this.UnselectableType = 0;
		}
		this.tickScripting();
		this.processActions();
		this.InterruptCasting = false;
	}

	/** Exploration part of TickScripting (Scriptable.cpp:221–235). */
	#isScriptRegionExplored(actor, region) {
		if (!this.area) return true;
		if (!actor) return this.area.isExplored(this.Pos);
		const right = region.x + region.w;
		const bottom = region.y + region.h;
		return (
			this.area.isExplored(new Point(right, bottom)) ||
			this.area.isExplored(new Point(right, region.y)) ||
			this.area.isExplored(region.origin) ||
			this.area.isExplored(new Point(region.x, bottom))
		);
	}

	/** TickScripting (Scriptable.cpp:187–277). */
	tickScripting() {
		if (
			this.Ticks % 16 !== this.globalID % 16 &&
			(this.Type !== ScriptableType.ST_AREA || this.Ticks > 1)
		)
			return;
		const actor = this.Type === ScriptableType.ST_ACTOR;
		const state = actor ? this.getStat(IE.IE_STATE_ID) : 0;
		if ((this.InternalFlags & (IF.REALLYDIED | IF.JUSTDIED)) === IF.REALLYDIED) return;

		this.ScriptTicks++;
		let needsUpdate = !this.CurrentAction || this.TriggerCountdown > 0 || this.IdleTicks > 15;
		if (this.InternalFlags & IF.FORCEUPDATE) {
			needsUpdate = true;
			this.InternalFlags &= ~IF.FORCEUPDATE;
		}
		const viewport = this.services.gameControl?.viewport?.() ?? new Region();
		const region = actor ? this.drawingRegion() : null;
		const explored = this.#isScriptRegionExplored(actor, region);
		if (!needsUpdate && viewport.pointInside(this.Pos) && explored) needsUpdate = true;

		if (actor && !this.startActive) {
			const forced =
				this.getSafeStat(IE.IE_MC_FLAGS) & IE.MC_IGNORE_INHIBIT_AI ||
				this.getSafeStat(IE.IE_ENABLEOFFSCREENAI);
			if (!forced) {
				const ea = this.getSafeStat(IE.IE_EA);
				if (
					ea > IE.EA_CONTROLLABLE &&
					ea < IE.EA_EVILCUTOFF &&
					(!explored || !region.intersectsRegion(viewport))
				)
					return;
			}
		}
		if (state & IE.STATE_CHARMED && this.IdleTicks < 5) needsUpdate = false;
		if (!needsUpdate) {
			this.IdleTicks++;
			return;
		}
		if (this.triggers.length) this.TriggerCountdown = 5;
		this.IdleTicks = 0;
		this.InternalFlags &= ~IF.JUSTDIED;
		if (this.TriggerCountdown > 0) this.TriggerCountdown--;
		this.executeScript(MAX_SCRIPTS);
	}

	/** ExecuteScript (Scriptable.cpp:279–372). */
	executeScript(scriptCount = MAX_SCRIPTS) {
		const { hasFeature, gameControl, game } = this.svc();
		const areaCutscenes = hasFeature(GFFlags.CUTSCENE_AREASCRIPTS);
		// Port addition (CUTSKIP-1): BG2 area scripts rest during a cutscene, but a skipped one is
		// wound up by the script the scene itself put in the area (SetAreaScript("cutskip2",OVERRIDE)).
		const skipped =
			this.Type === ScriptableType.ST_AREA && Boolean(gameControl?.cutSceneBroken?.());
		if (
			!skipped &&
			gameControl?.inCutscene?.() &&
			!(
				areaCutscenes &&
				(this.Type === ScriptableType.ST_AREA || this.Type === ScriptableType.ST_PROXIMITY)
			)
		)
			return;

		const busy = this.CurrentAction || this.getNextAction();
		if (this.InternalFlags & IF.NOINT && busy) return;
		if (!this.CurrentActionInterruptible) {
			// Scriptable.cpp:299 — error("Scriptable", "No current action and no next
			// action."): FATAL log + exit(1) (Logging.h:39–43), mirrored as the port's
			// FATAL log + throw (r1500).
			if (!busy) error("Scriptable", "No current action and no next action.");
			return;
		}
		if (this.CurrentAction?.flags & ACF_OVERRIDE) return;

		const actor = this.Type === ScriptableType.ST_ACTOR;
		if (actor && (this.getStat(IE.IE_CASTERHOLD) || this.getStat(IE.IE_SUMMONDISABLE))) return;
		if (
			this.UnselectableTimer &&
			!(this.UnselectableType & UNSELECTABLE.WITH_SCRIPTS) &&
			(!actor || !this.InParty || this.getName() !== "Edwin")
		)
			return;
		if (
			this.Type === ScriptableType.ST_AREA &&
			!areaCutscenes &&
			gameControl?.getDialogueFlags?.() & DF_POSTPONE_SCRIPTS
		)
			return;
		if (
			gameControl?.inDialog?.() &&
			gameControl.hasDialogParticipant?.(this) &&
			(!actor || !this.getStat(IE.IE_IGNOREDIALOGPAUSE))
		)
			return;

		let count = scriptCount;
		if (actor) {
			// Scriptable.cpp:340 narrows with `game->ControlStatus` and has no missing-game arm;
			// the port's `game` is an injected seam, so a host that never installs it would run
			// all eight slots for an in-party actor (measured 96 slot evaluations against the
			// oracle's 12). Boot installs it (boot.js:1481/3369/3829), so this is a fail-open
			// seam, not a live defect — and rule 12 wants it named rather than silent
			// (AI23-F2). Logged once per actor: executeScript runs every tick.
			if (this.InParty && !game && !this.loggedMissingGameSeam) {
				this.loggedMissingGameSeam = true;
				log(
					LogLevel.WARNING,
					"Scriptable",
					`${this.scriptName ?? "Scriptable"} is in the party but the game seam is missing: party-AI narrowing skipped (rule-12 port addition)`,
				);
			}
			if (this.InParty && game) {
				const modal = this.Modal?.State; // act->Modal.State (:331); was an unset service
				if (
					game.nextBored > 100 &&
					(this.CurrentAction || modal === BATTLE_SONG || modal === SHAMAN_DANCE) &&
					this.validTarget(GA.SELECT)
				) {
					game.nextBored = 0;
				}
				if (!(game.controlStatus & CS_PARTY_AI)) count = 1;
			}
			// hardcoded action overrides like charm, confusion, panic and berserking
			// (act->OverrideActions(), Scriptable.cpp:343)
			if (this.overrideActions()) {
				this.clearTriggers();
				return;
			}
		}

		let changed = false;
		const continuing = { value: false };
		const done = { value: false };
		for (this.scriptLevel = 0; this.scriptLevel < count; this.scriptLevel++) {
			if (skipped && this.scriptLevel !== SCR.OVERRIDE) continue;
			const script = this.Scripts[this.scriptLevel];
			if (script) {
				try {
					changed = script.update(continuing, done) || changed;
				} catch (error) {
					// Port deviation (rule 12/21, UE-SCR-1; decisions.md Round 80): Scriptable.cpp:354
					// has no handler, so a fault in GameScript::Update ends the C++ process. Here a
					// throw is a port defect, and catching it keeps the tick alive. It is logged once
					// per script instance and message, because ExecuteScript runs every tick and an
					// unbounded ERROR per script per tick floods the console (the remembered message
					// is one string per slot, at most scriptCount of them).
					const message = String(error?.message ?? error);
					if (script.lastUpdateFailure !== message) {
						script.lastUpdateFailure = message;
						log(
							LogLevel.ERROR,
							"Scriptable",
							`Script ${script.getName?.() ?? this.scriptName} failed: ${message} (repeats of this failure are not logged)`,
						);
					}
				}
				// DELIBERATE DEVIATION (r1707, docs/engine/decisions.md; rule 13/21):
				// Scriptable.cpp:352–357 copies the Holder, so `script.reset()` only drops
				// that local reference and the SLOT keeps a dead script; GameScript::Update
				// has no `dead` test (GameScript.cpp:1867–1883), so upstream keeps
				// re-evaluating the blocks of a script that cleared itself (GameScript.h:367
				// says it "should be deleted when done running" — the code does not do it).
				// The port honours the header's intent: dispose and release the slot, so a
				// self-cleared script stops running and its cached BCS is released.
				if (script.dead) {
					script.dispose();
					if (this.Scripts[this.scriptLevel] === script) this.Scripts[this.scriptLevel] = null;
				}
			}
			if (done.value) break;
		}
		if (changed) this.clearTriggers();
		if (actor) this.idleActions(this.CurrentAction !== null); // act->IdleActions (Scriptable.cpp:370)
	}

	/** SetWait (Scriptable.cpp:570–573). */
	setWait(time) {
		this.WaitCounter = time;
	}
	/** GetWait (Scriptable.cpp:575–578). */
	getWait() {
		return this.WaitCounter;
	}

	/** LeftDialog (Scriptable.cpp:580–583) — verified, unit-tested (r1607-leftdialog-tryequipall.test.js). */
	leftDialog() {
		this.addTrigger(new TriggerEntry(TRIGGER.wasindialog));
	}
	/** Hide (Scriptable.cpp:585–588). */
	hide() {
		this.InternalFlags &= ~IF.VISIBLE;
	}
	/** Unhide (Scriptable.cpp:590–593). */
	unhide() {
		this.InternalFlags |= IF.VISIBLE;
	}
	/** Interrupt (Scriptable.cpp:595–598). */
	interrupt() {
		this.InternalFlags &= ~IF.NOINT;
	}
	/** NoInterrupt (Scriptable.cpp:600–603). */
	noInterrupt() {
		this.InternalFlags |= IF.NOINT;
	}
	/** Deactivate (Scriptable.cpp:606–609). */
	deactivate() {
		this.InternalFlags &= ~(IF.ACTIVE | IF.IDLE);
	}
	/** Activate (Scriptable.cpp:611–615). */
	activate() {
		this.InternalFlags |= IF.ACTIVE;
		this.InternalFlags &= ~IF.IDLE;
	}
	/** PartyRested (Scriptable.cpp:617–620). */
	partyRested() {
		this.addTrigger(new TriggerEntry(TRIGGER.partyrested));
	}

	/** GetInternalFlag (Scriptable.cpp:622–625). */
	getInternalFlag() {
		return this.InternalFlags;
	}
	/** SetInternalFlag (Scriptable.cpp:627–630). */
	/** SetInternalFlag (Scriptable.h) — SetBits (globals.h:228–250) leaves the flags
	 * untouched and returns false on an unknown mode; logged (rule 12). */
	setInternalFlag(value, mode) {
		const flags = setBits(this.InternalFlags, value, mode);
		if (flags === null) {
			log(LogLevel.ERROR, "Scriptable", "SetInternalFlag: invalid BitOp {} for {}", mode, value);
			return;
		}
		this.InternalFlags = flags;
	}

	// --- triggers (Scriptable.cpp:632–697) ---
	clearTriggers() {
		this.triggers = [];
	}
	addTrigger(trigger) {
		// Scriptable.cpp:637–641 stores the TriggerEntry BY VALUE — clone so a
		// caller-mutated entry can't retroactively change the queued trigger
		const copy = cloneTrigger(trigger);
		this.triggers.push(copy);
		this.immediateEvent();
		this.setLastTrigger(copy.triggerID, copy.param1);
	}
	/**
	 * SetLastTrigger (Scriptable.cpp:645–660) — only triggers flagged `TF_SAVED`
	 * record a last trigger, and the name of the scriptable is resolved for the
	 * TRIGGERS debug line before the id is stored. Upstream asserts the id is
	 * below MAX_TRIGGERS; a JS throw would turn a caller bug into a crash, so the
	 * guard logs and refuses (rule 12).
	 */
	setLastTrigger(triggerID, scriptableID) {
		if (triggerID >= MAX_TRIGGERS) {
			log(LogLevel.ERROR, "Scriptable", `SetLastTrigger: trigger ${triggerID} is out of range`);
			return;
		}
		const { triggerSaved } = this.svc();
		if (!triggerSaved(triggerID)) return;
		let name = "none";
		const area = this.area;
		if (area) {
			const scr = area.getScriptableByGlobalID?.(scriptableID);
			if (scr) name = scr.getScriptName();
		}
		scriptDebugLog(
			DebugMode.TRIGGERS,
			"{}: Added LastTrigger: {} ({}) for trigger {}",
			this.scriptName,
			scriptableID,
			name,
			triggerID,
		);
		this.objects.LastTrigger = scriptableID;
	}
	/** MatchTrigger (Scriptable.cpp:662–673). */
	matchTrigger(id, param = 0) {
		for (const trigger of this.triggers) {
			if (trigger.triggerID !== id) continue;
			if (param && trigger.param1 !== param) continue;
			return true;
		}
		return false;
	}
	/** MatchTriggerWithObject (Scriptable.cpp:675–685) — unsigned param2, object via MatchActor. */
	matchTriggerWithObject(id, obj, param = 0) {
		const matching = this.services.scriptRuntime?.matching;
		const filter = param >>> 0;
		for (const trigger of this.triggers) {
			if (trigger.triggerID !== id) continue;
			if (filter && trigger.param2 >>> 0 !== filter) continue;
			if (!matching?.matchActor(this, trigger.param1, obj)) continue;
			return true;
		}
		return false;
	}
	/** GetMatchingTrigger (Scriptable.cpp:687–696). */
	getMatchingTrigger(id, notflags = 0) {
		for (const trigger of this.triggers) {
			if (trigger.triggerID !== id) continue;
			if (notflags & trigger.flags) continue;
			return trigger;
		}
		return null;
	}

	/**
	 * SendTriggerToAll (Scriptable.cpp:917–930).
	 * NOTE: currently includes the sender (upstream comment).
	 */
	sendTriggerToAll(entry, extraFlags = 0) {
		const flags = GA.NO_DEAD | GA.NO_UNSCHEDULED | extraFlags;
		const nearActors = this.area.getAllActorsInRadius(this.Pos, flags, 15);
		for (const neighbour of nearActors) {
			neighbour.addTrigger(cloneTrigger(entry));
		}
		const nearOthers = this.area.getScriptablesInRect(this.Pos, 15);
		for (const neighbour of nearOthers) {
			neighbour.addTrigger(cloneTrigger(entry));
		}
		this.area.addTrigger(cloneTrigger(entry));
	}

	// --- action queue (Scriptable.cpp:374–508) ---
	/** AddAction(string) (Scriptable.cpp:374–378) — GenerateAction then AddAction(holder); seam failures logged (rule 12). — verified, unit-tested (scriptable.test.js). */
	addActionString(actStr, runtime = this.services.scriptRuntime) {
		const s = this.svc();
		const generateAction = s.generateAction ?? runtime?.generateAction;
		if (typeof generateAction !== "function") {
			log(LogLevel.ERROR, "Scriptable", `AddAction(${actStr}): missing GenerateAction seam`);
			return;
		}
		try {
			this.addAction(generateAction(actStr), runtime);
		} catch (error) {
			log(LogLevel.ERROR, "Scriptable", `AddAction(${actStr}) failed: ${error.message}`);
		}
	}

	/** AddAction (Scriptable.cpp:380–414). Upstream declares the queue entry as two
	 * overloads — `AddAction(std::string)` (:374–378, compile the text, then queue the
	 * record) and `AddAction(Holder<Action>)` (:380–414). JS has one name, so the text
	 * limb is resolved here: the GUI passes upstream's literal command strings
	 * (GameControl.cpp:997 `LeaveParty()`, :1040 `JoinParty()`, :2126 `Dialogue([PC])`,
	 * :2483 `NIDSpecial2()`), and a string that reached the queue as if it were a record
	 * made the next ProcessActions throw on `action.objects[0]` (GameScript.js:572) — the
	 * travel-region click crash, repeating every tick once the poisoned entry was popped. */
	addAction(aC, runtime = this.services.scriptRuntime) {
		if (typeof aC === "string") {
			this.addActionString(aC, runtime);
			return;
		}
		if (!aC) {
			runtime?.log("warning", `AA: NULL action encountered for ${this.scriptName}!`);
			return;
		}
		this.InternalFlags |= IF.ACTIVE;
		if (this.startActive) this.InternalFlags &= ~IF.IDLE;
		const flags = runtime?.actionFlags[aC.actionID] ?? 0;
		if (flags & AF_SCRIPTLEVEL) aC.int0Parameter = this.scriptLevel;
		const next = this.getNextAction();
		const ignoreQueue = !next || (this.third && next.objects?.[0]);
		if (!this.CurrentAction && ignoreQueue && this.area && runtime) {
			const instant = runtime.inDialog() ? AF_DLG_INSTANT : AF_SCR_INSTANT;
			if (flags & instant) {
				this.CurrentAction = aC;
				runtime.executeAction(this, aC);
				return;
			}
		}
		this.actionQueue.push(aC);
	}

	/** AddActionInFront (Scriptable.cpp:416–424). */
	addActionInFront(aC) {
		if (!aC) {
			this.services.scriptRuntime?.log(
				"warning",
				`AAIF: null action encountered for ${this.scriptName}!`,
			);
			return;
		}
		this.InternalFlags |= IF.ACTIVE;
		this.actionQueue.unshift(aC);
	}
	getCurrentAction() {
		return this.CurrentAction;
	}
	/** GetNextAction (Scriptable.cpp:426–430). */
	getNextAction() {
		return this.actionQueue.length ? this.actionQueue[0] : null;
	}
	/** PopNextAction (Scriptable.cpp:432–439). */
	popNextAction() {
		return this.actionQueue.length ? this.actionQueue.shift() : null;
	}
	/** ReleaseCurrentAction (Scriptable.cpp:497–507). */
	releaseCurrentAction() {
		this.CurrentAction = null;
		this.CurrentActionState = 0;
		this.CurrentActionTarget = 0;
		this.CurrentActionInterruptible = true;
		this.CurrentActionTicks = 0;
	}
	/** ClearActions (Scriptable.cpp:442–490) — skipFlags preservation law. */
	clearActions(skipFlags = 0, runtime = this.services.scriptRuntime) {
		// clear dialog target if it was us that wanted to talk (:444–448): the reticle goes back
		// to a circle. This called a `clearDialogTarget` service nothing set
		if (this.CurrentAction?.actionID === 70) {
			const gc = this.services.gameControl;
			(gc?.services?.dialogHandler ?? gc?.dialogHandler)?.setTarget?.(null); // as GameControl:1738
		}
		let savedCurrentAction = false;
		const current = this.CurrentAction;
		const preserve = (action) => {
			if (skipFlags === 1) return Boolean(action?.flags & ACF_OVERRIDE);
			return skipFlags === 2 && Boolean(runtime?.actionFlags[action?.actionID] & AF_IWD2_OVERRIDE);
		};

		if (this.pst_flags && current?.actionID === ClearActionsID) {
			this.releaseCurrentAction();
		} else {
			savedCurrentAction =
				preserve(current) ||
				(skipFlags === 3 &&
					(!this.CurrentActionInterruptible || Boolean(this.InternalFlags & IF.NOINT)));
			if (!savedCurrentAction) this.releaseCurrentAction();
			// Upstream repeatedly inspects front(), even when it preserves a
			// queue entry. This leaves the entire suffix at the first protected action.
			while (this.actionQueue.length) {
				const next = this.actionQueue[0];
				if (
					preserve(next) ||
					(skipFlags === 3 && next === this.CurrentAction && savedCurrentAction)
				)
					break;
				this.actionQueue.shift();
			}
		}
		if (savedCurrentAction) return;
		this.WaitCounter = 0;
		this.objects.LastTarget = 0;
		this.objects.LastTargetPos.invalidate();
		this.objects.LastSpellTarget = 0;
		if (this.Type === ScriptableType.ST_ACTOR) {
			this.interrupt();
			// As<Actor>(this)->ResetAttackProjectile() (:485; Actor.h:711): a swing interrupted by
			// ClearActions must not fire its pending projectile later. This was a service nothing set
			if (skipFlags !== 4) this.resetAttackProjectile?.();
		} else {
			this.noInterrupt();
		}
	}
	/** Stop (Scriptable.cpp:492–495). */
	stop(flags = 0) {
		this.clearActions(flags);
	}

	/** ProcessActions (Scriptable.cpp:509–557). One invocation advances one tick.
	 *
	 * Upstream loops until an action waits, blocks, fades or moves; it has no iteration
	 * bound because its action list only shrinks. The port runs data-driven BCS actions,
	 * so an action that re-queues itself (or a `Continue()` chain that never waits) would
	 * spin the area update forever — a frozen host tab, exactly the rule-21 failure class.
	 * The loop therefore stops after MAX_ACTIONS_PER_TICK actions and logs it (port
	 * addition, w10 SCR-8; a real script runs a handful of actions per tick, so 1000 is
	 * far above any authored content). */
	processActions(runtime = this.services.scriptRuntime) {
		if (this.WaitCounter && --this.WaitCounter) return;
		let lastAction = -1;
		let executed = 0;
		// bound: MAX_ACTIONS_PER_TICK — a rule-21 cap upstream does not have; the break below logs it.
		while (true) {
			if (++executed > MAX_ACTIONS_PER_TICK) {
				log(
					LogLevel.ERROR,
					"Scriptable",
					"ProcessActions ran {} actions in one tick — action at {} re-queues forever?",
					executed,
					lastAction,
				);
				break;
			}
			this.CurrentActionInterruptible = true;
			if (this.CurrentAction) {
				this.CurrentActionTicks = (this.CurrentActionTicks + 1) >>> 0; // Scriptable.cpp:526 — ieDword wrap
			} else {
				if (this.CurrentActionTicks !== 0 || this.CurrentActionState !== 0) {
					// Scriptable.cpp:520–522: upstream logs the stale state (the assert is
					// debug-only) and continues with PopNextAction — no throw.
					log(LogLevel.ERROR, "Scriptable", "Last action: {}", lastAction);
				}
				this.CurrentAction = this.popNextAction();
			}
			if (!this.CurrentAction) {
				this.clearActions(4, runtime);
				break;
			}
			lastAction = this.CurrentAction.actionID;
			runtime.executeAction(this, this.CurrentAction);
			if (this.WaitCounter || this.CurrentAction || runtime.isFading() || this.inMove()) break;
		}
	}

	/** InMove (Scriptable.cpp:559–568) — Actor movement state. */
	inMove() {
		if (this.Type !== ScriptableType.ST_ACTOR) return false;
		return this.hasMovementInProgress();
	}

	// --- timers (Scriptable.cpp:1657–1690) ---
	timerActive(ID) {
		const t = this.scriptTimers.get(ID >>> 0);
		if (t === undefined) return false;
		return t > this.svc().getGameTime();
	}
	/** TimerExpired (Scriptable.cpp:1666–1678). */
	timerExpired(ID) {
		const t = this.scriptTimers.get(ID >>> 0);
		if (t === undefined) return false;
		if (t <= this.svc().getGameTime()) {
			this.scriptTimers.delete(ID >>> 0); // expired timers become inactive
			return true;
		}
		return false;
	}
	/** StartTimer (Scriptable.cpp:1680–1689). */
	startTimer(ID, expiration) {
		const { getGameTime, defaultTicksPerSec } = this.svc();
		const newTime = (getGameTime() + Math.imul(expiration, defaultTicksPerSec)) >>> 0;
		this.scriptTimers.set(ID >>> 0, newTime);
	}

	getGlobalID() {
		return this.globalID;
	}

	/** GetVisualRange (Scriptable.cpp:1647–1655). */
	getVisualRange() {
		if (this.pst_flags || this.Type !== ScriptableType.ST_ACTOR) {
			return Scriptable.VOODOO_VISUAL_RANGE;
		}
		return this.getStat(IE.IE_VISUALRANGE);
	}

	/** AuraPolluted (Scriptable.cpp:1629–1645). */
	auraPolluted() {
		if (this.Type !== ScriptableType.ST_ACTOR || this.AuraCooldown === 0) return false;
		if (this.getStat(IE.IE_AURACLEANSING)) {
			this.AuraCooldown = 0;
			// Scriptable.cpp:1637–1640 — feedback message on aura cleansing
			const { hasFeedback, displaymsg } = this.svc();
			if (hasFeedback?.(FT.STATES))
				displaymsg?.displayConstantStringName?.(HCStrings.AuraCleansed, GUIColors.WHITE, this);
			return false;
		}
		return true;
	}

	/** GetName (Scriptable.cpp:1603–1623). */
	getName() {
		switch (this.Type) {
			case ScriptableType.ST_PROXIMITY:
				return "Proximity";
			case ScriptableType.ST_TRIGGER:
				return "Trigger";
			case ScriptableType.ST_TRAVEL:
				return "Travel";
			case ScriptableType.ST_DOOR:
				return "Door";
			case ScriptableType.ST_CONTAINER:
				return "Container";
			case ScriptableType.ST_AREA:
				return "Area";
			case ScriptableType.ST_GLOBAL:
				return "Global";
			case ScriptableType.ST_ACTOR:
				return this.getLongName();
			default:
				return "NONE";
		}
	}

	/**
	 * DisplaySpellCastMessage (Scriptable.cpp:884–915) — "Casts spell : target"
	 * feedback, actors only, gated on FT_CASTING. Innate spells skip the
	 * "Casts " prefix (the originals erroneously left the space in). The
	 * target resolves in the caster's area first, then party-wide.
	 */
	displaySpellCastMessage(tgt, spl) {
		const { hasFeedback, getString, getHCString, displaymsg } = this.svc();
		if (!hasFeedback(FT.CASTING)) return;
		let target = null;
		if (tgt) {
			target = this.area?.getActorByGlobalID(tgt) ?? null;
			if (!target) target = this.services.game?.getActorByGlobalID(tgt) ?? null;
		}
		const spell = getString(spl.SpellName) ?? "";
		if (spell !== "" && this.Type === ScriptableType.ST_ACTOR) {
			let str;
			if (target) {
				if (spl.SpellType === IE_SPL.INNATE) {
					str = `${spell} : ${target.getName()}`;
				} else {
					const msg = getHCString(HCStrings.ActionCast); // Scriptable.cpp:906
					str = `${msg} ${spell} : ${target.getName()}`;
				}
			} else {
				str = `${spell} : ${this.getName()}`;
			}
			displaymsg.displayStringName(str, GUIColors.WHITE, this);
		}
	}

	/** Clone before GetEffectBlock edits the cached spell's feature records (Scriptable.cpp:802–803,1351–1352). */
	#copySpell(spellRef) {
		const { getSpell, freeSpell } = this.svc();
		const base = getSpell(spellRef);
		if (!base) return null;
		try {
			return base.clone?.() ?? base;
		} finally {
			freeSpell(base, spellRef, false); // Scriptable.cpp:881,1414
		}
	}

	/** Resource-only check (Scriptable.cpp:1224,1246,1480). */
	#hasSpellResource(spellRef) {
		return spellResourceExists(this.services.gameData, spellRef, this.svc());
	}

	/**
	 * CanCast (Scriptable.cpp:1102–1183) — casting sanity: spell exists, area
	 * and personal dead magic, indoors restriction, silence, miscast magic
	 * (priest/wizard armor failure, innate failure), IWD2 concentration.
	 * Non-actors skip the personal checks.
	 *
	 * Quirks kept: the area dead-magic arm reads InternalFlags, but
	 * AF_DEADMAGIC is only ever set on AreaFlags (Game.cpp:1832 reads the
	 * right field) — so that arm never fires upstream; personal dead magic
	 * is the working check. And the miscast chance defaults to 1000, so
	 * spell types other than priest/wizard/innate always fail the roll.
	 */
	canCast(spellRef, verbose = true) {
		const { getSpell, freeSpell, getSpecialSpell, displaymsg } = this.svc();
		const spl = getSpell(spellRef);
		if (!spl) {
			this.SpellHeader = -1;
			log(LogLevel.ERROR, "Scriptable", "Spell not found, aborting cast!");
			return 0;
		}
		const { Flags: flags, Name: name, SpellType: type } = spl;
		freeSpell(spl, spellRef, false); // Port addition (Scriptable.cpp:1104–1181).
		// check for area dead magic (InternalFlags quirk, see above)
		if (this.area.getInternalFlag() & AF_DEADMAGIC && !(flags & SPL_FLAGS.HLA)) {
			displaymsg.displayConstantStringName(HCStrings.DeadmagicFail, GUIColors.WHITE, this);
			return 0;
		}
		if (flags & SPL_FLAGS.NOT_INDOORS && !(this.area.AreaType & AREA_TYPE.OUTDOOR)) {
			displaymsg.displayConstantStringName(HCStrings.IndoorFail, GUIColors.WHITE, this);
			return 0;
		}
		// various individual checks
		if (this.Type !== ScriptableType.ST_ACTOR) return 1;
		// check for silence — only a handful of spells lack a verbal component
		if (this.checkSilenced()) {
			if (!(getSpecialSpell(name) & SpecialSpell.Silence) && !(flags & SPL_FLAGS.IGNORES_SILENCE)) {
				// Scriptable.cpp:1135 warns; it is an everyday event of a fight (QUIETLOG-1)
				log(LogLevel.MESSAGE, "Scriptable", "Tried to cast while silenced!");
				return 0;
			}
		}
		// check for personal dead magic
		if (this.Modified[IE.IE_DEADMAGIC] && !(flags & SPL_FLAGS.HLA)) {
			displaymsg.displayConstantStringName(HCStrings.DeadmagicFail, GUIColors.WHITE, this);
			return 0;
		}
		// check for miscast magic and similar
		const roll = this.luckyRoll(1, 100, 0, 0);
		let failed = false;
		let chance = 1000;
		switch (type) {
			case IE_SPL.PRIEST:
				chance = this.getSpellFailure(false);
				break;
			case IE_SPL.WIZARD:
				chance = this.getSpellFailure(true);
				break;
			case IE_SPL.INNATE:
				chance = this.Modified[IE.IE_SPELLFAILUREINNATE];
				break;
			default:
				break;
		}
		if (chance >= roll) failed = true;
		if (verbose && chance && this.third) {
			// ~Spell Failure check: Roll d100 %d vs. Spell failure chance %d~
			displaymsg.displayRollStringName(ieStrRef.ROLL21, GUIColors.LIGHTGREY, this, roll, chance);
		}
		if (failed) {
			displaymsg.displayConstantStringName(HCStrings.MiscastMagic, GUIColors.WHITE, this);
			return 0;
		}
		// iwd2: make a concentration check if needed
		if (!this.concentrationCheck()) return 0;
		return 1;
	}

	/**
	 * SpellcraftCheck (Scriptable.cpp:1185–1218) — IWD2: party members near an
	 * enemy caster may identify the spell (d20 + Spellcraft + int mod vs
	 * spell level + 15). The first successful detective announces it overhead
	 * and logs the roll.
	 */
	spellcraftCheck(caster, spellRef) {
		if (!this.third || !caster || caster.getStat(IE.IE_EA) <= IE.EA_CONTROLLABLE || !this.area)
			return;
		const { getSpell, freeSpell, roll, getString, getHCString, displaymsg } = this.svc();
		const spl = getSpell(spellRef);
		// upstream asserts; only a bad surge could make this fail
		if (!spl) {
			log(LogLevel.ERROR, "Scriptable", "SpellcraftCheck: missing spell '{}'", spellRef);
			return;
		}
		const { SpellLevel: spellLevel, SpellName: spellNameRef } = spl;
		freeSpell(spl, spellRef, false); // Scriptable.cpp:1217
		const adjustedSpellLevel = (spellLevel + 15) | 0; // Scriptable.cpp:1193
		const neighbours = this.area.getAllActorsInRadius(
			caster.Pos,
			GA.NO_DEAD | GA.NO_ENEMY | GA.NO_SELF | GA.NO_UNSCHEDULED,
			caster.getVisualRange(),
			this,
		);
		for (const detective of neighbours) {
			// disallow neutrals from helping the party
			if (detective.getStat(IE.IE_EA) > IE.EA_CONTROLLABLE) continue;
			if ((detective.getSkill?.(IE.IE_SPELLCRAFT) ?? 0) <= 0) continue;
			// Scriptable.cpp:1205 — the d20 and stored stat sum is a signed int.
			const spellcraft = (roll(1, 20, 0) + detective.getStat(IE.IE_SPELLCRAFT)) | 0;
			const intMod = detective.getAbilityBonus(IE.IE_INT);
			const check = spellcraft + intMod;
			if (check > adjustedSpellLevel) {
				// eg. .:Casts Word of Recall:.
				const castmsg = getHCString(HCStrings.Casts);
				const spellname = getString(spellNameRef);
				this.overHead.setText(`.:${castmsg} ${spellname}:.`);
				displaymsg.displayRollStringName(
					ieStrRef.ROLL15,
					GUIColors.LIGHTGREY,
					detective,
					check,
					adjustedSpellLevel,
					intMod,
				);
				break;
			}
		}
	}

	/**
	 * SpellCast (Scriptable.cpp:1349–1417) — the common cast-start: resolve
	 * level/header, compute the casting time (mental speed, casting-speed
	 * modifier cap), apply the casting glow and the casting feature block,
	 * clear the one-shot force-surge, re-arm comments. Returns the duration
	 * in ticks (0 when instant). Upstream copies the cached spell (`Spell spl(*splBase)`,
	 * Scriptable.cpp:1351) because GetEffectBlock/GetProjectile mutate the feature
	 * records in place — clone so repeated casts don't compound on the cache.
	 */
	spellCast(instant, target = null, level = 0) {
		const { getTime } = this.svc();
		const spl = this.#copySpell(this.SpellResRef); // this was checked before we got here
		// Port addition (rule 12, r1767): upstream copies `Spell spl(*splBase)`
		// unconditionally (Scriptable.cpp:1351–1352) — a null there is UB/a crash in C++.
		// A script can still name a spell this install lacks and reach SpellCast without
		// CanCast (ForceSpellPoint sets NOINTERRUPT, Scriptable.cpp:1267–1299), so abort
		// the cast loudly instead of throwing the whole action loop.
		if (!spl) {
			log(LogLevel.ERROR, "Scriptable", `Spell ${this.SpellResRef} not found, aborting cast!`);
			this.SpellResRef = "";
			this.SpellHeader = -1;
			if (this.Type === ScriptableType.ST_ACTOR) this.setStance(IE_ANI_READY);
			return -1;
		}
		const actor = this.Type === ScriptableType.ST_ACTOR ? this : null;
		let casterLevel = level;
		if (actor) {
			// the ext. index is here to calculate the casting time
			if (!casterLevel) casterLevel = actor.getCasterLevel(spl.SpellType);
			this.SpellHeader = spl.getHeaderIndexFromLevel(casterLevel);
		} else {
			this.SpellHeader = 0;
		}
		const header = spl.getExtHeader(this.SpellHeader);
		// Port addition (rule 12, r1767): upstream dereferences the header pointer
		// immediately (:1358–1359). A SPL with no extended header at that index (a
		// display-only spell, or a level above the file's header count) would be UB there.
		if (!header) {
			log(
				LogLevel.ERROR,
				"Scriptable",
				`Spell ${this.SpellResRef} has no extended header ${this.SpellHeader}, aborting cast!`,
			);
			this.SpellResRef = "";
			this.SpellHeader = -1;
			if (actor) actor.setStance(IE_ANI_READY);
			return -1;
		}
		let castingTime = header.CastingTime | 0; // Scriptable.cpp:1363 — signed int
		if (actor) {
			// mental speed shortens/lengthens; a special maximum may cap it
			const fx = actor.fxqueue?.hasEffectWithParam("CastingSpeedModifier", 2) ?? null;
			const max = fx ? fx.Parameter1 | 0 : 1000; // Scriptable.cpp:1369–1372
			if (max < 10 && castingTime > max) castingTime = max;
			else castingTime -= actor.Modified[IE.IE_MENTALSPEED] | 0; // Scriptable.cpp:1377
			castingTime = Math.max(0, Math.min(castingTime, 10));
		}
		// approximately right (same as the bg2 manual, except it may be a
		// combat round instead)
		const ticks = Math.imul(castingTime, getTime()?.round_size ?? 0) >>> 0; // Scriptable.cpp:1383
		let duration = Math.trunc(ticks / 10);
		if (instant) duration = 0;
		if (actor) {
			const { makeEffectQueue } = this.svc();
			// cfb: the casting glow is always on the caster
			if (!(actor.Modified[IE.IE_AVATARREMOVAL] || instant)) {
				const glowQueue = makeEffectQueue();
				if (glowQueue) {
					const gender = actor.getCGGender();
					glowQueue.setOwner(actor);
					spl.addCastingGlow(glowQueue, duration, gender, this.services);
					glowQueue.addAllEffects(actor, new Point());
				}
			}
			// actual cfb (getEffectBlock builds its own queues via makeQueue — a real
			// EffectQueue always, see the comment at makeQueue)
			const fxqueue = spl.getEffectBlock(this, this.Pos, -1, casterLevel, 0, {
				...this.services,
				// A real EffectQueue either way: the injected factory, else Spell's own
				// default (Spell.cpp:189 returns the queue by value). r1686 W10-FXA-10:
				// this inline plain-object fallback had no setOwner/checkImmunity, so the
				// casting block silently degraded whenever the factory was absent.
				makeQueue: () => makeEffectQueue() ?? defaultQueue(),
			});
			if (typeof fxqueue.setOwner === "function") {
				fxqueue.setOwner(actor);
				if (target && target.Type === ScriptableType.ST_ACTOR) {
					fxqueue.addAllEffects(target, target.Pos);
				} else {
					fxqueue.addAllEffects(actor, actor.Pos);
				}
			}
			actor.WMLevelMod = 0;
			if (actor.Modified[IE.IE_FORCESURGE] === 1) {
				// affects only the next spell cast, but the timing is permanent,
				// so we have to remove it manually
				const opcode = actor.fxqueue ? actor.fxqueue.svc().resolveEffect("ForceSurgeModifier") : -1;
				actor.fxqueue?.removeAllEffectsWithParam(opcode, 1);
			}
			actor.resetCommentTime();
		}
		// in case it was cast from a quickspell slot, so we update the count
		this.services.setEventFlag?.(EF_ACTION);
		return duration;
	}

	/**
	 * ModifyProjectile (Scriptable.cpp:699–798) — wild surge payload surgery
	 * on the spell COPY: target-type changes (set/add/randomize), saving
	 * throw bonus, projectile swap and speed factor. Returns the projectile
	 * (upstream takes it by reference; the re-fetch arms replace it).
	 */
	modifyProjectile(pro, spl, tgt, level) {
		const mods = this.wildSurgeMods;
		const { roll, applyEffect } = this.svc();
		let result = pro;
		const refetch = () => {
			const p = spl.getProjectile(
				this,
				this.SpellHeader,
				level,
				this.objects.LastTargetPos,
				this.services,
			);
			p?.setCaster(this.getGlobalID(), level);
			return p;
		};
		switch (mods.target_change_type) {
			case WSTC_SETTYPE: {
				const seh = spl.ext_headers[this.SpellHeader];
				for (const feature of seh.features) feature.Target = mods.target_type;
				// refetch so the effect queue is created (skipped above)
				result = refetch();
				break;
			}
			case WSTC_ADDTYPE: {
				const seh = spl.ext_headers[this.SpellHeader];
				for (const feature of seh.features) {
					if (feature.Target === FX_TARGET.SELF) {
						feature.Target = mods.target_type;
					} else {
						// also apply to the caster
						applyEffect(feature.clone(), this, this);
					}
				}
				result = refetch();
				break;
			}
			case WSTC_RANDOMIZE: {
				const count = this.area.getActorCount(false);
				let newact = this.area.getActor(roll(1, count, -1), false);
				if (count > 1 && newact === this) {
					while (newact === this) newact = this.area.getActor(roll(1, count, -1), false);
				}
				if (tgt) {
					this.objects.LastSpellTarget = newact.getGlobalID();
					this.objects.LastTargetPos = new Point(newact.Pos.x, newact.Pos.y); // value copy
				} else {
					// no better idea; I wonder if the original randomized point targets at all
					this.objects.LastTargetPos = new Point(newact.Pos.x, newact.Pos.y); // value copy
				}
				// make it also work for self-targeting spells: change the payload
				const seh = spl.ext_headers[this.SpellHeader];
				for (const feature of seh.features) {
					if (feature.Target === FX_TARGET.SELF) feature.Target = FX_TARGET.PRESET;
				}
				result = refetch();
				break;
			}
			default: // 0 — do nothing
				break;
		}
		// apply the saving throw mod
		if (mods.saving_throw_mod) {
			const seh = spl.ext_headers[this.SpellHeader];
			for (const feature of seh.features) feature.SavingThrowBonus += mods.saving_throw_mod;
		}
		// change the projectile
		if (mods.projectile_id) {
			spl.ext_headers[this.SpellHeader].ProjectileAnimation = mods.projectile_id;
			// make it also work for self-targeting spells: change the payload
			const seh = spl.ext_headers[this.SpellHeader];
			for (const feature of seh.features) {
				if (feature.Target === FX_TARGET.SELF) feature.Target = FX_TARGET.PRESET;
			}
			// refetch so the new one is used
			result = refetch();
		}
		// check for the speed mod
		if (mods.projectile_speed_mod && result) {
			result.Speed = Math.trunc((result.Speed * mods.projectile_speed_mod) / 100);
			if (!result.Speed) result.Speed = 1;
		}
		return result;
	}

	/**
	 * CreateProjectile (Scriptable.cpp:800–882) — build the spell's projectile
	 * (possibly several: wild surge num_castings, PST Enoll Eva duplication),
	 * apply the surge mods, launch from the caster (traps use TrapLaunch),
	 * then fire the spellcast triggers/feedback and the combat autopause.
	 */
	createProjectile(spellResRef, tgt, level, fake, instant = false) {
		const spl = this.#copySpell(spellResRef);
		if (!spl) {
			log(LogLevel.ERROR, "Scriptable", "CreateProjectile: missing spell '{}'", spellResRef);
			return;
		}
		// Spell.cpp:291–304 uses core's projectile server for actors and area scriptables.
		const spellServices = this.services.getProjectileByIndex
			? this.services
			: (this.area?.services?.spellServices ?? this.services);
		const caster = this.Type === ScriptableType.ST_ACTOR ? this : null;
		// PST has a weird effect, called Enoll Eva's duplication: it creates
		// every projectile of the affected actor twice
		let projectileCount = 1;
		if (caster) {
			if (spl.Flags & (SPL_FLAGS.HOSTILE | SPL_FLAGS.BREAK_SANCTUARY)) caster.cureSanctuary();
			// check if a wild surge ordered us to replicate the projectile
			projectileCount = Math.max(1, caster.wildSurgeMods.num_castings);
			if (this.pst_flags && caster.getStat(IE.IE_STATE_ID) & IE.STATE_EE_DUPL) {
				// seriously, wild surges and EE in the same game? anyway, it
				// would be too many duplications
				projectileCount = 2;
			}
		}
		while (projectileCount--) {
			let pro = null;
			// jump through hoops to skip applying selftargeting spells to the
			// caster if we'll be changing the target
			const tct = caster ? caster.wildSurgeMods.target_change_type : 0;
			if (!caster || !tct || tct === WSTC_ADDTYPE || !caster.wildSurgeMods.projectile_id) {
				pro = spl.getProjectile(
					this,
					this.SpellHeader,
					level,
					this.objects.LastTargetPos,
					spellServices,
				);
				if (!pro) {
					log(
						LogLevel.ERROR,
						"Scriptable",
						"CreateProjectile: no projectile for '{}', header {}",
						spellResRef,
						this.SpellHeader,
					);
					return;
				}
				pro.setCaster(this.getGlobalID(), level);
			}
			let origin = this.Pos;
			if (
				this.Type === ScriptableType.ST_TRIGGER ||
				this.Type === ScriptableType.ST_PROXIMITY ||
				this.Type === ScriptableType.ST_DOOR
			) {
				// try and make projectiles start from the right trap position
				// (bg2 duergar/assassin battle; iwd2 ar6050 doors, ar6100 traps)
				origin = this.TrapLaunch;
			}
			// Port deviation (owner directive, rule 25; AREACAST-1): an area has no position, so upstream
			// lets its spells fly in from the map's corner. In the Enhanced Editions they start at the target.
			const areaCast =
				this.Type === ScriptableType.ST_AREA && this.svc().hasFeature(GFFlags.HAS_EE_EFFECTS);
			if (areaCast)
				origin = this.area.getScriptableByGlobalID(tgt)?.Pos ?? this.objects.LastTargetPos;
			if (caster) pro = this.modifyProjectile(pro, spl, tgt, level);
			if (!pro) {
				log(
					LogLevel.ERROR,
					"Scriptable",
					"CreateProjectile: could not shape projectile for '{}'",
					spellResRef,
				);
				return;
			}
			// only one wall of the same type can be up at the same time
			if (pro.ExtFlags & PEF_WALL && !this.area.isProjectileUnique(pro.getType())) {
				// the games silently discarded the spell
				continue;
			}
			if (tgt) this.area.addProjectile(pro, origin, tgt, fake);
			else this.area.addProjectile(pro, origin, this.objects.LastTargetPos);
			// …and a ReallyForceSpell goes off before the script's next action: OHBARE2.BCS clears the
			// arena with OHBRSET and then places its own creatures. Bound: NEW → TRAVELLING → EXPLODING → off.
			if (areaCast && instant && pro.Extension)
				for (let step = 0; step < 4 && pro.state < PROJECTILE_BURNING_DOWN; step++) pro.update();
		}
		const spellnum = resolveSpellNumber(spellResRef);
		if (spellnum !== 0xffffffff) {
			this.area.seeSpellCast(this, spellnum);
			// spellcasting feedback: iwd2 only displays it for party friendly
			// creatures — enemies require a successful spellcraft check
			if (!this.third || (caster && caster.getStat(IE.IE_EA) <= IE.EA_CONTROLLABLE)) {
				this.displaySpellCastMessage(tgt, spl);
			}
		}
		// only trigger the autopause when in combat or buffing gets very annoying
		const game = this.services.game;
		if (game?.combatCounter && caster && caster.isInExtendedParty()) {
			this.services.autopause?.(AUTOPAUSE_SPELLCAST, this);
		}
	}

	/**
	 * CastSpellPointEnd (Scriptable.cpp:944–1022) — finish a ground-targeted
	 * cast: conjure stance, level fallback, header/target validity gates,
	 * favourite registration, completion sound, the projectile, the
	 * spellcast trigger broadcast + spellcastonme on the target scriptable,
	 * then reset. LastTrigger is saved/restored (bg2 otygrate.bcs relies on
	 * it; the broadcast mangles it for the caster).
	 */
	castSpellPointEnd(level, keepStance) {
		const { getSpell, freeSpell } = this.svc();
		const spl = getSpell(this.SpellResRef); // this was checked before we got here
		if (!spl) {
			log(LogLevel.DEBUG, "Scriptable", "castSpellPointEnd: missing spell '{}'", this.SpellResRef);
			return;
		}
		const { SpellType: nSpellType, CompletionSound: completionSound } = spl;
		freeSpell(spl, this.SpellResRef, false); // Scriptable.cpp:951
		const caster = this.Type === ScriptableType.ST_ACTOR ? this : null;
		if (caster && !keepStance) caster.setStance(IE_ANI_CONJURE);
		let casterLevel = level;
		if (casterLevel === 0) {
			// default caster level is 1
			casterLevel = caster ? caster.getCasterLevel(nSpellType) : 1;
		}
		if (this.SpellHeader === -1) {
			this.objects.LastTargetPos.invalidate();
			return;
		}
		if (this.objects.LastTargetPos.isInvalid()) {
			this.SpellHeader = -1;
			return;
		}
		if (this.SpellResRef === "") return;
		if (!this.area) {
			log(
				LogLevel.ERROR,
				"Scriptable",
				`CastSpellPointEnd: lost area, skipping ${this.SpellResRef}!`,
			);
			this.resetCastingState(caster);
			return;
		}
		// a candidate for favourite spell? Not if we're forced cast (fx_cast_spell)
		if (caster?.PCStats && !keepStance) {
			caster.PCStats.registerFavourite(this.SpellResRef, Favourite.Spell);
		}
		if (!keepStance) {
			// yep, the original didn't use the casting channel for this!
			// Play(spl->CompletionSound, Spatial, Missile, Pos) (Scriptable.cpp:992/1065)
			this.services.playSound?.(completionSound, this.Pos, AudioPreset.SPATIAL, SFXChannel.MISSILE);
		}
		this.createProjectile(this.SpellResRef, 0, casterLevel, false, keepStance);
		this.#finishCast(nSpellType, () =>
			this.area.getScriptable(this.objects.LastTargetPos, GA.NO_UNSCHEDULED | GA.NO_HIDDEN),
		);
		this.resetCastingState(caster);
	}

	/**
	 * CastSpellEnd (Scriptable.cpp:1024–1100) — finish an actor-targeted cast.
	 * Same shape as CastSpellPointEnd, but the projectile follows the stored
	 * target unless the spell needs no distance (fake = targeting mode 3).
	 */
	castSpellEnd(level, keepStance) {
		const { getSpell, freeSpell } = this.svc();
		const spl = getSpell(this.SpellResRef); // this was checked before we got here
		if (!spl) {
			log(LogLevel.DEBUG, "Scriptable", "castSpellEnd: missing spell '{}'", this.SpellResRef);
			return;
		}
		const { SpellType: nSpellType, CompletionSound: completionSound } = spl;
		freeSpell(spl, this.SpellResRef, false); // Scriptable.cpp:1031
		const caster = this.Type === ScriptableType.ST_ACTOR ? this : null;
		if (caster && !keepStance) caster.setStance(IE_ANI_CONJURE);
		let casterLevel = level;
		if (casterLevel === 0) {
			casterLevel = caster ? caster.getCasterLevel(nSpellType) : 1;
		}
		if (this.SpellHeader === -1) {
			this.objects.LastSpellTarget = 0;
			return;
		}
		if (!this.objects.LastSpellTarget) {
			this.SpellHeader = -1;
			return;
		}
		if (this.SpellResRef === "") return;
		if (!this.area) {
			log(LogLevel.ERROR, "Scriptable", `CastSpellEnd: lost area, skipping ${this.SpellResRef}!`);
			this.resetCastingState(caster);
			return;
		}
		if (caster?.PCStats && !keepStance) {
			caster.PCStats.registerFavourite(this.SpellResRef, Favourite.Spell);
		}
		if (!keepStance) {
			// Play(spl->CompletionSound, Spatial, Missile, Pos) (Scriptable.cpp:992/1065)
			this.services.playSound?.(completionSound, this.Pos, AudioPreset.SPATIAL, SFXChannel.MISSILE);
		}
		// if the projectile doesn't need to follow the target, use its position
		const fake =
			getSpellDistance(this.SpellResRef, this, new Point(), this.services.gameData) === 0x7fffffff;
		this.createProjectile(
			this.SpellResRef,
			this.objects.LastSpellTarget,
			casterLevel,
			fake,
			keepStance,
		);
		this.#finishCast(nSpellType, () =>
			this.area.getScriptableByGlobalID(this.objects.LastSpellTarget),
		);
		this.resetCastingState(caster);
	}

	/**
	 * The shared tail of CastSpell*End (Scriptable.cpp:996–1020,1074–1098):
	 * spellcast trigger broadcast by spell type, spellcastonme on the target,
	 * LastTrigger save/restore.
	 */
	#finishCast(nSpellType, findTarget) {
		// the original engine saves lasttrigger only in case of SpellCast
		const oldLastTrigger = this.objects.LastTrigger;
		// NOTE: unused in iwd2, so no stored spelltype is of no consequence
		const spellID = resolveSpellNumber(this.SpellResRef);
		switch (nSpellType) {
			case IE_SPL.WIZARD:
				this.sendTriggerToAll(new TriggerEntry(TRIGGER.spellcast, this.getGlobalID(), spellID));
				break;
			case IE_SPL.PRIEST:
				this.sendTriggerToAll(
					new TriggerEntry(TRIGGER.spellcastpriest, this.getGlobalID(), spellID),
				);
				break;
			default:
				this.sendTriggerToAll(
					new TriggerEntry(TRIGGER.spellcastinnate, this.getGlobalID(), spellID),
				);
				break;
		}
		const target = findTarget();
		if (target) {
			target.addTrigger(new TriggerEntry(TRIGGER.spellcastonme, this.getGlobalID(), spellID));
			target.objects.LastSpellOnMe = spellID;
		}
		// restore LastTrigger as bg2 otygrate.bcs relies on it
		this.objects.LastTrigger = oldLastTrigger;
	}

	/**
	 * CheckWildSurge (Scriptable.cpp:1428–1496) — anyone with wildness has a
	 * 5% chance of a surge when casting (most innates excluded as nonmagic).
	 * d100 + surgemod (+ caster level unless already in a complicated surge);
	 * chaos shield averts it; 1..99 looks up wildmag.2da and either swaps the
	 * spell or runs the hardcoded case. Returns 1 if substitution failed.
	 */
	checkWildSurge() {
		// no need to check 3ed rules: surgemod/forcesurge must be nonzero
		if (this.Type !== ScriptableType.ST_ACTOR) return 0;
		const gc = this.services.gameControl;
		if (gc?.inCutSceneMode?.() ?? gc?.inCutscene?.()) return 0; // core->InCutSceneMode() (Scriptable.cpp:1434)
		const { roll, getSpell, freeSpell, getString, getHCString, displaymsg } = this.svc();
		const dice = roll(1, 100, 0);
		if (!((dice <= 5 && this.Modified[IE.IE_SURGEMOD]) || this.Modified[IE.IE_FORCESURGE])) {
			return 0;
		}
		const oldSpellResRef = this.SpellResRef;
		const spl = getSpell(oldSpellResRef); // this was checked before we got here
		if (!spl) {
			log(LogLevel.ERROR, "Scriptable", "CheckWildSurge: missing spell '{}'", oldSpellResRef);
			return 1;
		}
		try {
			// ignore non-magic "spells"
			if (spl.Flags & (SPL_FLAGS.HLA | SPL_FLAGS.TRIGGER)) return 0;
			// some effects, if present, disable wild surges for the whole spell
			if (spl.containsTamingOpcode(this.services)) return 0;
			let check = dice + this.Modified[IE.IE_SURGEMOD];
			if (this.Modified[IE.IE_FORCESURGE] !== 7) {
				// skip the caster level bonus if we're already in a complicated surge
				check += this.getCasterLevel(spl.SpellType);
			}
			if (this.Modified[IE.IE_CHAOSSHIELD]) {
				// avert the surge and decrease the chaos shield counter
				check = 0;
				const opcode = this.fxqueue ? this.fxqueue.svc().resolveEffect("ChaosShieldModifier") : -1;
				this.fxqueue?.decreaseParam1OfEffect(opcode, 1);
				displaymsg?.displayConstantStringName(HCStrings.ChaosShield, GUIColors.LIGHTGREY, this);
			}
			// hundred or more means a normal cast; same for negative values
			if (check > 0 && check < 100) {
				const surgeSpell = this.services.gameData?.getSurgeSpell(check - 1);
				if (!surgeSpell) return 0;
				const s1 = getHCString(HCStrings.WildSurge);
				const s2 = getString(surgeSpell.message, 0);
				displaymsg?.displayStringName(`${s1} ${s2}`, GUIColors.WHITE, this);
				if (!this.#hasSpellResource(surgeSpell.spell)) {
					// handle the hardcoded cases — they'll also fail here
					if (!this.handleHardcodedSurge(surgeSpell.spell, spl, this)) return 1;
				} else {
					// finally change the spell (the hardcoded bunch does it on its own)
					this.SpellResRef = surgeSpell.spell;
				}
			}
			return 0;
		} finally {
			// Scriptable.cpp:1450,1484,1494. Port addition: also release when a taming opcode prevents the surge.
			freeSpell(spl, oldSpellResRef, false);
		}
	}

	/**
	 * HandleHardcodedSurge (Scriptable.cpp:1498–1601) — the wildmag.2da rows
	 * that aren't real spells: format ID, ID.param1 or +SPELLREF. Cases 0/1/
	 * 2/4/5/6/8 set wildSurgeMods, 7 picks a random known spell of the same
	 * level, 3 rerolls the surge recursively, '+' casts an extra spell first.
	 */
	handleHardcodedSurge(surgeSpell, spl, caster) {
		const { roll, applySpell } = this.svc();
		const book = caster.spellbook ?? caster.services.spellbook;
		const types = book?.getTypes() ?? 0;
		const lvl = spl.SpellLevel - 1;
		const parts = explode(surgeSpell, ".", 2);
		const level = caster.getCasterLevel(spl.SpellType);
		const param1 = () => strtosigned(parts[1] ?? "").val;
		switch (surgeSpell[0]) {
			case "+": // cast normally, but also cast SPELLREF first
				applySpell(surgeSpell.slice(1), caster, caster, level);
				break;
			case "0": // cast spell param1 times
				caster.wildSurgeMods.num_castings = param1();
				break;
			case "1": // change projectile (id) to param1
				caster.wildSurgeMods.projectile_id = param1();
				break;
			case "2": // also target target type param1
				caster.wildSurgeMods.target_type = param1();
				caster.wildSurgeMods.target_change_type = WSTC_ADDTYPE;
				break;
			case "3": {
				// (wild surge) roll param1 more times; force the surge roll to
				// be < 100 so we cast a spell from the surge table
				const count = param1();
				const tmp = caster.Modified[IE.IE_FORCESURGE];
				// also save caster level; the original didn't reroll the bonus
				const tmp3 = caster.WMLevelMod;
				caster.Modified[IE.IE_FORCESURGE] = 7;
				let target = null;
				let targetpos = new Point(-1, -1);
				if (this.objects.LastSpellTarget) {
					target = this.area.getActorByGlobalID(this.objects.LastSpellTarget);
					if (!target)
						target = this.services.game?.getActorByGlobalID(this.objects.LastSpellTarget);
				}
				// quirk kept: the invalid branch assigns the invalid position
				if (this.objects.LastTargetPos.isInvalid()) {
					targetpos = this.objects.LastTargetPos;
				} else if (target) {
					targetpos = target.Pos;
				}
				// SpellResRef still contains the original spell and we need to
				// keep it that way, as any reroll could result in a normal cast
				for (let i = 0; i < count; i++) {
					let newSpell;
					if (target) {
						caster.castSpell(target, false, true, false, level);
						newSpell = this.SpellResRef;
						caster.WMLevelMod = tmp3;
						caster.castSpellEnd(level, true);
					} else {
						caster.castSpellPoint(targetpos, false, true, false, level);
						newSpell = this.SpellResRef;
						caster.WMLevelMod = tmp3;
						caster.castSpellPointEnd(level, true);
					}
					// reset the ref, since CastSpell*End destroyed it
					this.SpellResRef = newSpell;
				}
				caster.Modified[IE.IE_FORCESURGE] = tmp;
				break;
			}
			case "4": // change the target type to param1
				caster.wildSurgeMods.target_type = param1();
				caster.wildSurgeMods.target_change_type = WSTC_SETTYPE;
				break;
			case "5": // change the target to a random actor
				caster.wildSurgeMods.target_change_type = WSTC_RANDOMIZE;
				break;
			case "6": // change saving throw (+param1)
				caster.wildSurgeMods.saving_throw_mod = param1();
				break;
			case "7": // random spell of the same level
				// change this if we ever want the surges to respect the original type
				for (let i = 0; i < types; i++) {
					const spellCount = book.getKnownSpellsCount(i, lvl);
					if (!spellCount) continue;
					const id = roll(1, spellCount, -1);
					const ck = book.getKnownSpell(i, lvl, id);
					if (ck) {
						this.SpellResRef = ck.SpellResRef;
						break;
					}
				}
				break;
			case "8": // set projectile speed to param1 %
				caster.wildSurgeMods.projectile_speed_mod = param1();
				break;
			default:
				this.SpellHeader = -1;
				this.SpellResRef = "";
				log(LogLevel.ERROR, "Scriptable", "New spell not found, aborting cast mid-surge!");
				caster.setStance(IE_ANI_READY);
				return false;
		}
		return true;
	}

	/**
	 * Port deviation (QUIETLOG-1): upstream's line is an error (Scriptable.cpp:1273, :1310). The games' scripts order spells
	 * without asking whether they are left, as the High Ritualist of Dragon's Eye does: that is a note. In the party it is not.
	 */
	#spellIsGone() {
		const level = this.InParty ? LogLevel.ERROR : LogLevel.MESSAGE;
		log(level, "Scriptable", `Spell ${this.SpellResRef} not known or memorized, aborting cast!`);
	}

	/**
	 * CastSpellPoint (Scriptable.cpp:1267–1299) — set a ground target and
	 * cast: stance/deplete gate, aura cooldown, CanCast, wild surge, then
	 * SpellCast; non-instant successful casts trigger spellcraft + break
	 * invisibility.
	 */
	castSpellPoint(target, deplete, instant = false, noInterrupt = false, level = 0) {
		this.objects.LastSpellTarget = 0;
		this.objects.LastTargetPos.invalidate();
		const actor = this.Type === ScriptableType.ST_ACTOR ? this : null;
		if (actor?.handleCastingStance(this.SpellResRef, deplete, instant)) {
			this.#spellIsGone();
			return -1;
		}
		if (!instant && !noInterrupt) {
			this.AuraCooldown = this.svc().getTime()?.attack_round_size ?? 0;
		}
		if (!noInterrupt && !this.canCast(this.SpellResRef)) {
			this.SpellResRef = "";
			actor?.setStance(IE_ANI_READY);
			return -1;
		}
		// upstream Point assignment copies by value — sharing the reference would
		// let ResetCastingState's invalidate() corrupt the caller's live Point.
		this.objects.LastTargetPos = new Point(target.x, target.y);
		// Port addition (mechanics/runtime/logging.md): the cast start, for the spell category.
		logData(
			LogLevel.MESSAGE,
			"Spell",
			{
				caster: this.getScriptName(),
				spell: this.SpellResRef,
				point: [target.x, target.y],
				instant,
			},
			"{} casts {} at [{}.{}]",
			this.getScriptName(),
			this.SpellResRef,
			target.x,
			target.y,
		);
		if (this.checkWildSurge()) return -1;
		const duration = this.spellCast(instant, null, level);
		// Port addition (r1767): SpellCast's illegal-spell/header abort (-1) is a failed
		// cast, but `duration` truthiness would run the success arms (spellcraft check +
		// CureInvisibility) — upstream never returns -1 there, so guard the new limb.
		if (duration === -1) return -1;
		if (!instant && duration) {
			this.spellcraftCheck(actor, this.SpellResRef);
			actor?.cureInvisibility();
		}
		return duration;
	}

	/**
	 * CastSpell (Scriptable.cpp:1304–1347) — set an actor target and cast.
	 * Self-targeted non-hostile spells keep invisibility (target != this).
	 */
	castSpell(target, deplete, instant = false, noInterrupt = false, level = 0) {
		this.objects.LastSpellTarget = 0;
		this.objects.LastTargetPos.invalidate();
		const actor = this.Type === ScriptableType.ST_ACTOR ? this : null;
		if (actor?.handleCastingStance(this.SpellResRef, deplete, instant)) {
			this.#spellIsGone();
			return -1;
		}
		if (!instant && !noInterrupt) {
			this.AuraCooldown = this.svc().getTime()?.attack_round_size ?? 0;
		}
		if (!noInterrupt && !this.canCast(this.SpellResRef)) {
			this.SpellResRef = "";
			actor?.setStance(IE_ANI_READY);
			return -1;
		}
		this.objects.LastTargetPos = new Point(target.Pos.x, target.Pos.y); // value copy
		// Port addition (mechanics/runtime/logging.md): the cast start, for the spell category.
		logData(
			LogLevel.MESSAGE,
			"Spell",
			{
				caster: this.getScriptName(),
				spell: this.SpellResRef,
				target: target.getScriptName?.() ?? null,
				instant,
			},
			"{} casts {} at {}",
			this.getScriptName(),
			this.SpellResRef,
			target.getScriptName?.() ?? target.Type,
		);
		if (
			target.Type === ScriptableType.ST_ACTOR ||
			target.Type === ScriptableType.ST_CONTAINER ||
			target.Type === ScriptableType.ST_DOOR
		) {
			this.objects.LastSpellTarget = target.getGlobalID();
		}
		if (this.checkWildSurge()) return -1;
		const duration = this.spellCast(instant, target, level);
		// Port addition (r1767): see CastSpellPoint — SpellCast's -1 abort is a failure.
		if (duration === -1) return -1;
		if (!instant && duration) {
			this.spellcraftCheck(actor, this.SpellResRef);
			// self-targeted spells that are not hostile maintain invisibility
			if (actor && target !== this) actor.cureInvisibility();
		}
		return duration;
	}

	/**
	 * DirectlyCastSpellPoint (Scriptable.cpp:1222–1242) — internal shortcut
	 * with no casting time; saves/restores the casting targets so repeated
	 * fx_cast_spell doesn't interrupt a GUI-triggered cast (true seeing).
	 */
	directlyCastSpellPoint(target, spellRef, level, keepStance, deplete) {
		if (!this.#hasSpellResource(spellRef)) {
			log(LogLevel.DEBUG, "Scriptable", "DirectlyCastSpellPoint: missing spell '{}'", spellRef);
			return;
		}
		// upstream copies by value — the cast invalidates the live Point
		const tmpPos = new Point(this.objects.LastTargetPos.x, this.objects.LastTargetPos.y);
		const tmpTarget = this.objects.LastSpellTarget;
		const tmpHeader = this.SpellHeader;
		this.setSpellResRef(spellRef);
		this.castSpellPoint(target, deplete, true, true, level);
		this.castSpellPointEnd(level, keepStance);
		this.objects.LastTargetPos = tmpPos;
		this.objects.LastSpellTarget = tmpTarget;
		this.SpellHeader = tmpHeader;
	}

	/** DirectlyCastSpell (Scriptable.cpp:1244–1265) — actor-target shortcut. */
	directlyCastSpell(target, spellRef, level, keepStance, deplete) {
		if (!this.#hasSpellResource(spellRef)) {
			log(LogLevel.DEBUG, "Scriptable", "DirectlyCastSpell: missing spell '{}'", spellRef);
			return;
		}
		// upstream copies by value — the cast invalidates the live Point
		const tmpPos = new Point(this.objects.LastTargetPos.x, this.objects.LastTargetPos.y);
		const tmpTarget = this.objects.LastSpellTarget;
		const tmpHeader = this.SpellHeader;
		this.setSpellResRef(spellRef);
		this.castSpell(target, deplete, true, true, level);
		this.castSpellEnd(level, keepStance);
		this.objects.LastTargetPos = tmpPos;
		this.objects.LastSpellTarget = tmpTarget;
		this.SpellHeader = tmpHeader;
	}

	/** SetPos (Scriptable.h:398–402). */
	setPos(pos) {
		this.Pos = new Point(pos.x, pos.y);
		// SearchmapPoint(const Point&) needs a real Point — a plain {x,y} record
		// would land in the (x,y) numeric overload and corrupt the tile coords.
		this.SMPos = new SearchmapPoint(this.Pos);
	}

	/**
	 * ResetCastingState (Scriptable.cpp:933–942). SpellHeader becomes -1 (the
	 * "no header" sentinel CastSpell*End check), not 0. InterruptCasting is
	 * NOT touched here — Update() clears it (Scriptable.cpp:184).
	 */
	resetCastingState(caster = null) {
		this.SpellHeader = -1;
		this.SpellResRef = "";
		this.objects.LastTargetPos.invalidate();
		this.objects.LastSpellTarget = 0;
		if (caster) {
			// memset(&caster->wildSurgeMods, 0, sizeof(WildSurgeSpellMods))
			const mods = caster.wildSurgeMods;
			mods.num_castings = 0;
			mods.num_wildrolls = 0;
			mods.projectile_id = 0;
			mods.target_change_type = 0;
			mods.target_type = 0;
			mods.projectile_speed_mod = 0;
			mods.saving_throw_mod = 0;
		}
	}

	// --- abstract: filled by Actor / later slices (GameScript wave 4) ---
	getStat(_id) {
		throw new Error("Scriptable.getStat is abstract (Actor)");
	}
	getLongName() {
		throw new Error("Scriptable.getLongName is abstract (Actor)");
	}
	hasMovementInProgress() {
		throw new Error("Scriptable.hasMovementInProgress is abstract (Movable)");
	}
	dump() {
		throw new Error("Scriptable.dump is abstract");
	}

	// The Scriptable constructor is ported as `constructor` above; the round-650
	// generator emitted a `Class::Class` duplicate stub (removed r659).
}

Scriptable.VOODOO_VISUAL_RANGE = 28; // Scriptable.cpp:34
