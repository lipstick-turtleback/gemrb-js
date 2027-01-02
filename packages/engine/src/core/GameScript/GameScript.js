// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/GameScript.cpp core/GameScript/GameScript.h
// Purpose: GameScript implementation for game script evaluation and dispatch.
// Readiness: 99% (partial)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// GemRB GameScript.cpp runtime. One GameScript per owner and script slot, with
// the dispatch tables and RandomNumValue shared by a game's ScriptRuntime.

import { DebugMode, inDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { BitOp, GFFlags } from "@gemrb-js/formats/core/globals.js";
import {
	IE_VARIABLE_SIZE,
	RESREF_SIZE,
	scriptNameEquals,
} from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { defaultRuntimeLog, log as Log, logData } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { roll as coreRoll, RAND } from "@gemrb-js/formats/core/RNG.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { RCCache } from "../Cache.js";
import { defaultTimeStruct, ScriptableType } from "../Core.js";
import { DF_IN_DIALOG, DF_POSTPONE_SCRIPTS } from "../GUI/GameControlDefs.js";
import { Journal } from "../Journal.js";
import { IF } from "../Scriptable/Scriptable.js";
import { defineStringUnion } from "./ActionParams.js";
import { ownAction, paramCopyNoOverride, ScriptVariables } from "./GSUtils.js";
import { ParseBCS } from "./ParseBCS.js";
import {
	ACF_OVERRIDE,
	ACF_REALLOW_SCRIPTS,
	ACTION_DEFERRED,
	AF_ALIVE,
	AF_BLOCKING,
	AF_CONTINUE,
	AF_IMMEDIATE,
	AF_INSTANT,
	AF_MASK,
	AF_NONE,
	AF_SCR_INSTANT,
	AF_SLEEP,
	MAX_NESTING,
	MAX_OBJECT_FIELDS,
	MAX_TRIGGERS,
	TF_NEGATE,
	TF_SAVED,
} from "./ScriptFlags.js";

const { ST_ACTOR } = ScriptableType;
const falseTrigger = () => 0;
const noAction = () => {}; // Actions.cpp:98–101
const QUIET_ACTIONS = new Set([
	"noaction",
	"wait",
	"waitsync",
	"waitrandom",
	"smallwait",
	"continue",
	"breakinstants",
	"setinterrupt",
	"cutsceneid",
]);

// ScriptDebugLog lives in its own leaf module so `Scriptable` can use it without
// closing an import cycle through this file (see ScriptDebugLog.js). Imported for
// local use as well: a bare re-export creates no binding here.
import { scriptDebugLog } from "./ScriptDebugLog.js";

export { scriptDebugLog };

/** Is it an animation, a sound or a spawn point of the area that this name means? Their actions look for it themselves. */
function namesAreaPart(sender, name) {
	if (!name) return false;
	const area = sender.getCurrentArea?.();
	return Boolean(
		area?.getAnimation?.(name) ||
			area?.getSpawn?.(name) ||
			area
				?.getAmbients?.()
				?.some((ambient) => scriptNameEquals(ambient.getName?.() ?? ambient.name, name)),
	);
}

const nameAlias = (size, enumerable) => ({
	get() {
		return this.objectName.slice(0, size);
	},
	set(value) {
		this.objectName = value;
	},
	enumerable,
	configurable: true,
});
/** The two names of an object's string; one set for all objects (SCRIPTMEM-1). */
const NAME_UNION = {
	objectNameVar: nameAlias(IE_VARIABLE_SIZE, true),
	objectNameRef: nameAlias(RESREF_SIZE, false),
};

/** Object (GameScript.h:121–139) — verified, unit-tested (game-script.test.js). */
export function makeObject() {
	const object = {
		objectFields: Array(MAX_OBJECT_FIELDS).fill(0),
		objectFilters: Array(MAX_NESTING).fill(0),
		objectRect: new Region(),
		objectName: "",
	};
	return Object.defineProperties(object, NAME_UNION);
}

/** Trigger (GameScript.h:143–172) — verified, unit-tested (game-script.test.js). */
export function makeTrigger() {
	return defineStringUnion({
		triggerID: 0,
		int0Parameter: 0,
		flags: 0,
		int1Parameter: 0,
		int2Parameter: 0,
		pointParameter: new Point(),
		objectParameter: null,
		string0Parameter: "",
		string1Parameter: "",
	});
}

/** Action::MakeAction (GameScript.cpp:2410–2414) — verified, unit-tested (game-script.test.js). */
export function makeAction() {
	return defineStringUnion({
		actionID: 0,
		objects: [null, null, null],
		int0Parameter: 0,
		pointParameter: new Point(),
		int1Parameter: 0,
		int2Parameter: 0,
		string0Parameter: "",
		string1Parameter: "",
		flags: 0,
	});
}

// TODO(unverified): Canary::AssertCanary calls (GameScript.cpp:2352,2393,2417) have no JS lifetime analogue.
/** Object::dump (GameScript.cpp:2351–2372) — verified, unit-tested (game-script.test.js). */
export function dumpObject(object, print = true) {
	let buffer;
	if (object.objectName?.[0]) {
		buffer = `Object: ${object.objectName}\n`;
		if (print) Log(LogLevel.DEBUG, "GameScript", "{}", buffer);
		return buffer;
	}
	buffer = `IDS Targeting: ${object.objectFields.map((field) => `${field} `).join("")}\n`;
	buffer += `Filters: ${object.objectFilters.map((filter) => `${filter} `).join("")}\n`;
	if (print) Log(LogLevel.DEBUG, "GameScript", "{}", buffer);
	return buffer;
}

/** Object::isNull (GameScript.cpp:2375–2389) — verified, unit-tested (game-script.test.js). */
export function objectIsNull(object, objectFieldsCount = 7) {
	if (object.objectName?.[0]) return false;
	if (object.objectFilters[0]) return false;
	for (let i = 0; i < objectFieldsCount; i++) {
		if (object.objectFields[i]) return false;
	}
	return true;
}

/** Trigger::dump (GameScript.cpp:2391–2408) — verified, unit-tested (game-script.test.js). */
export function dumpTrigger(trigger) {
	const point = trigger.pointParameter;
	let buffer = `Trigger: ${trigger.triggerID}\n`;
	buffer += `Int parameters: ${trigger.int0Parameter} ${trigger.int1Parameter} ${trigger.int2Parameter}\n`;
	buffer += `Point: (${point.x}, ${point.y})\n`;
	buffer += `String0: ${trigger.string0Parameter}\n`;
	buffer += `String1: ${trigger.string1Parameter}\n`;
	buffer += trigger.objectParameter ? dumpObject(trigger.objectParameter, false) : "No object\n";
	buffer += "\n";
	Log(LogLevel.DEBUG, "GameScript", "{}", buffer);
	return buffer;
}

/** Action::dump (GameScript.cpp:2416–2435) — verified, unit-tested (game-script.test.js). */
export function dumpAction(action) {
	const point = action.pointParameter;
	let buffer = `Int0: ${action.int0Parameter}, Int1: ${action.int1Parameter}, Int2: ${action.int2Parameter}\n`;
	buffer += `String0: ${action.string0Parameter}, String1: ${action.string1Parameter}\n`;
	buffer += `Point: (${point.x}, ${point.y})\n`;
	for (let i = 0; i < 3; i++) {
		buffer += action.objects[i]
			? `${i + 1}. ${dumpObject(action.objects[i], false)}`
			: `${i + 1}. Object - NULL\n`;
	}
	// Action::dump also prints the C++ reference count (GameScript.cpp:2432), which JavaScript does not have.
	buffer += `actionID: ${action.actionID}\n`;
	Log(LogLevel.DEBUG, "GameScript", "{}", buffer);
	return buffer;
}

/** JSON-friendly action payload for logs (PrintAction role, GameScript.cpp:1563). */
function actionLogData(name, sender, action) {
	return {
		action: name,
		sender: sender?.getScriptName?.() || null,
		objects: action.objects?.map((o) => (o ? dumpObject(o, false) : null)) ?? [],
		int: [action.int0Parameter, action.int1Parameter, action.int2Parameter],
		str: [action.string0Parameter, action.string1Parameter].filter(Boolean),
		point: action.pointParameter ? [action.pointParameter.x, action.pointParameter.y] : null,
	};
}

/**
 * Fill the `core->` seams a runtime built outside `boot.js` lacks, from the game's service bag
 * (port addition, wave-14 S6-03). Upstream's runtime *is* `core->`, so every field exists by
 * construction; the port's stand-ins are boot-patched, and an optional call then dropped the AddXP
 * line and its sound with no trace. Remaining absences are logged once per construction (rule 12).
 * @param {object} runtime the runtime instance being constructed
 * @returns {string[]} the names still absent after the fill
 */
export function fillCoreSeams(runtime) {
	const services = runtime.variables?.game?.services ?? {};
	const candidates = {
		gameData: () => services.gameData ?? services.gameDataMgr ?? null,
		displaymsg: () => services.displayMessage ?? services.displaymsg ?? null,
		gameControl: () => services.gameControl ?? null,
		timer: () => services.timer ?? services.globalTimer ?? null,
		dialogHandler: () => services.dialogHandler ?? null,
		autopause: () => services.autopause ?? null,
		checkItemType: () => services.checkItemType ?? null,
		generateAction: () => services.generateAction ?? null,
		timeStruct: () => services.timeStruct ?? null,
		playDefaultSound: () => services.playDefaultSound ?? null,
	};
	const missing = [];
	for (const [name, resolve] of Object.entries(candidates)) {
		if (runtime[name] != null) continue;
		const value = resolve();
		if (value == null) missing.push(name);
		else runtime[name] = value;
	}
	if (missing.length)
		// DEBUG: boot builds the runtime before it patches the late seams, so an inventory of
		// what is still absent is normal there and must not read as a failure. The bodies that
		// drop behaviour log on their own when it matters (addXPCore's message/sound, wave-14
		// S6-03); this line is how a harness sees what it never supplied.
		Log(LogLevel.DEBUG, "GameScript", "core seams absent for this runtime: {}", missing.join(", "));
	return missing;
}

/** The game-wide state and dispatch services used by GameScript.cpp:2047–2349. */
export class ScriptRuntime {
	constructor({
		triggers = [],
		actions = [],
		actionFlags = [],
		triggerFlags = [],
		hasFeature = () => false,
		rand = RAND,
		// core->Roll(dice, size, add) (Interface.cpp:2255–2270) — the dice limb used by
		// StartRandomTimer (Actions.cpp:132–136) and SetGlobalRandom (:113–125). Declared
		// here so a runtime that is not the booted one still rolls instead of silently
		// falling back to 0 (wave-13 S6-04); boot overwrites it with Interface::roll.
		roll = coreRoll,
		log = defaultRuntimeLog,
		getTriggerName = () => "",
		getActionName = () => "",
		matching,
		variables,
		journal,
		journalOptions,
		inDialog,
		isFading = () => false,
		reallowScripts,
		dialogHandler = null,
		dialogTokens = new Map(),
		// core->GetDictionary() (Triggers.cpp:3574), with the caller's defaults.
		dictionary,
		// core->GetTokenDictionary() — the global dialog/text token substitution map.
		tokenDictionary = new Map(),
		// core->GetString(strref) — TLK resolution is a host seam.
		getString = () => "",
		tlkEncoding = { encoding: "windows-1252" }, // StringConversion.cpp:70–80
		// Presentation seams (rule 5): the DisplayString/PlaySound actions resolve
		// the target + flags, then hand off to the host. DisplayStringCore's
		// subtitle/console/sound policy lives in the host, not the engine.
		displayString = () => {},
		getCurrentContainer,
		setCurrentContainer,
		onDebugEvent = () => {},
		setCutSceneRunner = () => {},
		getCutSceneRunner = () => null,
		setCutSceneMode = () => {},
		inCutSceneMode,
		generateAction,
		generateActionDirect = (text, target) => generateAction(text),
		generateTrigger,
		readScriptStream = () => null,
		parser,
		timeStruct,
		// The `core->` seams the action/trigger bodies read unconditionally (wave-14 S6-03).
		// Declared so the contract is visible instead of arriving only through the
		// `Object.assign(this, extraOptions)` below; `fillCoreSeams` fills them from the
		// game's services and names the ones still absent.
		gameData = null,
		displaymsg = null,
		hasFeedback = null,
		gameControl = null,
		timer = null,
		playDefaultSound = null,
		...extraOptions
	} = {}) {
		this.triggers = triggers;
		this.actions = actions;
		this.actionFlags = actionFlags;
		this.triggerFlags = triggerFlags;
		// Explicit fields for the declared core seams, so a runtime built outside boot.js
		// reads `null` (and fillCoreSeams/log below say so) instead of `undefined`.
		this.gameData = gameData;
		this.displaymsg = displaymsg;
		this.hasFeedback = hasFeedback;
		this.gameControl = gameControl;
		this.timer = timer;
		this.playDefaultSound = playDefaultSound;
		this.hasFeature = hasFeature;
		this.rand = rand;
		this.roll = roll;
		this.log = log;
		/** What #logMissing told already. */
		this.missingTold = new Set();
		this.getTriggerName = getTriggerName;
		this.getActionName = getActionName;
		this.matching = matching;
		this.variables =
			variables ??
			new ScriptVariables(matching?.game, {
				noCreate: hasFeature(GFFlags.NO_NEW_VARIABLES),
				hasKaputz: hasFeature(GFFlags.HAS_KAPUTZ),
			});
		// core->GetGame()->journal, resolved at call time (Actions.cpp:3856–3872),
		// DialogHandler.cpp:35–48). Game#reset() builds a fresh Journal — Interface::LoadGame
		// replaces the whole Game upstream (Interface.cpp:2613) — so a Journal captured here
		// goes stale on the first load and every AddJournalEntry/JournalEntryDone/SetQuestDone
		// after it writes into an orphan (JRNL-STALE-1). The explicit option stays the override
		// the unit tests use; the getter below is the live answer.
		this.journalOverride = journal ?? null;
		this.journalFallback =
			journal ?? new Journal(this.variables.game ?? {}, { ...journalOptions, hasFeature });
		this.dialogHandler = dialogHandler;
		this.dialogTokens = dialogTokens;
		this.dictionary = dictionary;
		this.tokenDictionary = tokenDictionary;
		this.getString = getString;
		this.tlkEncoding = tlkEncoding;
		this.displayString = displayString;
		this.getCurrentContainer = getCurrentContainer;
		this.setCurrentContainer = setCurrentContainer;
		this.onDebugEvent = onDebugEvent;
		this.maxOperatingDistance = hasFeature(GFFlags.AREA_OVERRIDE) ? 120 : 40; // GameScript.cpp:57,1743–1745
		this.inDialog =
			inDialog ??
			(() => Boolean(this.dialogHandler?.gameControl?.getDialogueFlags() & DF_IN_DIALOG));
		this.isFading = isFading;
		this.reallowScripts =
			reallowScripts ??
			(() => this.dialogHandler?.gameControl?.setDialogueFlags(DF_POSTPONE_SCRIPTS, BitOp.NAND));
		// Port addition (rule 1/13): the runtime stands in for upstream's `core->`, whose
		// whole surface is reachable from a script. Copying only the parameters declared
		// above silently dropped every other option the caller supplied — that is how
		// `switchPlayList` (StartSong, Actions.cpp:1884) vanished while boot passed it.
		Object.assign(this, extraOptions);
		// Port addition (rule 1/12): upstream's runtime *is* `core->`, so every seam exists by
		// construction; a runtime built outside boot.js (a harness, a unit test) got none of the
		// boot-patched ones and `this.displaymsg?.…` then dropped the XP line and its sound with
		// no trace (wave-14 S6-03). Fill what the game's own services can answer, and say once
		// which core seams are still absent.
		fillCoreSeams(this);
		this.setCutSceneRunner = setCutSceneRunner;
		this.getCutSceneRunner = getCutSceneRunner;
		this.setCutSceneMode = setCutSceneMode;
		this.inCutSceneMode =
			inCutSceneMode ??
			(() => {
				const game = this.variables.game;
				const control =
					game?.getCurrentArea?.()?.services.gameControl ?? game?.services.gameControl;
				return control?.inCutSceneMode?.() ?? control?.inCutscene?.() ?? false;
			});
		this.generateAction = generateAction;
		this.generateActionDirect = generateActionDirect;
		this.generateTrigger = generateTrigger;
		this.randomNumValue = 0;
		this.readScriptStream = readScriptStream;
		this.parser = parser ?? new ParseBCS({ actionFlags, triggerFlags, log });
		// core->Time — the game clock the Time/TimeOfDay triggers read (Interface.h:101).
		this.timeStruct = timeStruct ?? defaultTimeStruct();
		this.bcsCache = new RCCache();
	}

	/**
	 * The live journal: `core->GetGame()->journal` at call time (Actions.cpp:3856–3872,
	 * DialogHandler.cpp:35–48). `Game#reset()` builds a fresh `Journal` (the port's stand-in
	 * for Interface::LoadGame's `game = std::move(newGame)`, Interface.cpp:2613), so a journal
	 * captured at construction is an orphan after the first load — every AddJournalEntry,
	 * JournalEntryDone and SetQuestDone would then update a journal no save ever writes
	 * (JRNL-STALE-1). A journal passed to the constructor (tests, hosts) still wins.
	 */
	get journal() {
		return this.journalOverride ?? this.variables?.game?.journal ?? this.journalFallback;
	}

	/** Trigger metadata used by Scriptable::SetLastTrigger (Scriptable.cpp:645–648). */
	isSavedTrigger(id) {
		return Boolean(this.triggerFlags[id] & TF_SAVED);
	}

	/** CacheScript (GameScript.cpp:1816–1857) — verified, unit-tested (script-tick.test.js). */
	cacheScript(name, ai = false) {
		// ResRef comparison folds case, and the cache key excludes the resource type.
		const key = name.toLowerCase();
		const cachedScript = this.bcsCache.getResource(key);
		if (cachedScript) return cachedScript;
		const type = ai ? SClassID.IE_BS_CLASS_ID : SClassID.IE_BCS_CLASS_ID;
		const stream = this.readScriptStream(name, type);
		if (!stream) {
			// Upstream is silent here (GameScript.cpp:1828–1841). The games name hundreds of scripts that they do not
			// have, of areas most of all, so this is a note and no warning (QUIETLOG-1).
			Log(LogLevel.MESSAGE, "GameScript", `Script file "${name}" not found`);
			return null;
		}
		const script = this.parser.readScript(stream);
		if (script) this.bcsCache.setAt(key, script);
		return script;
	}

	/** createScript (GameScript.cpp:1804–1809) — verified, unit-tested (script-tick.test.js). */
	createScript(name, owner, level = 0, ai = false) {
		const key = name.toLowerCase();
		const script = this.cacheScript(name, ai);
		const instance = new GameScript(name, owner, script, this, level);
		if (script) instance.releaseCachedScript = () => this.bcsCache.decRef(key, true);
		return instance;
	}

	/** Condition::Evaluate (GameScript.cpp:2047–2091). */
	evaluateCondition(condition, sender) {
		let remaining = 0;
		let result = 0;
		let matched = true;
		for (const trigger of condition.triggers) {
			if (!this.hasFeature(GFFlags.EFFICIENT_OR) || !remaining || !matched) {
				result = this.evaluateTrigger(trigger, sender) >>> 0;
			}
			if (result > 1) {
				if (remaining) {
					this.log("warning", "Unfinished OR block encountered! 1");
					if (!matched) return false;
				}
				remaining = result | 0;
				matched = false;
				continue;
			}
			if (remaining) {
				matched ||= result !== 0;
				if (--remaining) continue;
				result = Number(matched);
			}
			if (!result) return false;
		}
		if (remaining) {
			this.log("warning", "Unfinished OR block encountered! 2");
			return matched;
		}
		return true;
	}

	/** Trigger::Evaluate (GameScript.cpp:2094–2126). */
	evaluateTrigger(trigger, sender) {
		const id = trigger.triggerID;
		if (id >= MAX_TRIGGERS) {
			this.log("error", `Corrupted (too high) trigger code: ${id}`);
			return 0;
		}
		// GameScript.cpp:2111–2116: the trigger behind NextTriggerObject is evaluated as that object.
		// When the object cannot be found it is false, negated or not.
		if (trigger.senderObject) {
			const { senderObject, ...own } = trigger;
			const target = this.matching.getScriptableFromObject(sender, senderObject);
			return target ? this.evaluateTrigger(own, target) : 0;
		}
		const evaluate = this.triggers[id];
		// :2101–2104 — the name is looked up for every trigger, handled or not, because the
		// TRIGGERS trace below names it too (wave-15 W15-24)
		const name = this.getTriggerName(id) || this.getTriggerName(id | 0x4000);
		if (!evaluate) {
			this.triggers[id] = falseTrigger;
			this.log("warning", `Unhandled trigger code: 0x${id.toString(16)} ${name}`);
			return 0;
		}
		// :2117 ScriptDebugLog(DebugMode::TRIGGERS, …)
		scriptDebugLog(
			DebugMode.TRIGGERS,
			"Executing trigger code: {} {} (Sender: {} / {})",
			`0x${id.toString(16)}`,
			name,
			sender?.getScriptName?.() ?? sender?.scriptName ?? "",
			sender?.getName?.() ?? "",
		);
		const result = evaluate(sender, trigger, this) | 0;
		return trigger.flags & TF_NEGATE ? Number(!result) : result;
	}

	/** ResponseSet::Execute (GameScript.cpp:2128–2168). */
	executeResponseSet(responseSet, sender) {
		const { responses } = responseSet;
		if (!responses.length) return 0;
		if (responses.length === 1) return this.executeResponse(responses[0], sender);
		if (sender.weightsAsCases || sender.caseSelected) {
			const response = responses.find((entry) => entry.weight === sender.weightsAsCases);
			sender.weightsAsCases = 0;
			sender.caseSelected = false; // SWITCH-1: tells "case 0" from "no case"
			return response ? this.executeResponse(response, sender) : 0;
		}
		const total = responses.reduce((sum, response) => sum + response.weight, 0);
		let weight = total ? this.rand(0, total - 1) : 0;
		for (const response of responses) {
			if (response.weight > weight) return this.executeResponse(response, sender);
			weight -= response.weight;
		}
		return 0;
	}

	/** Response::Execute (GameScript.cpp:2175–2206) — the three action-flow limbs. Deviation
	 * (r1955): upstream caches `static bool startActive = core->HasFeature(GFFlags::START_ACTIVE)`
	 * on the first call (:2177); the port asks per action. Behaviour is identical while the
	 * feature table is fixed for a boot, and it avoids a process-global latch that would leak a
	 * first game's flag into a second — the same reasoning as `CFGCache.currentGameType` (AC-1). */
	executeResponse(response, sender) {
		const { actions } = response;
		if (!actions.length) return 0;
		const lastFlags = this.actionFlags[actions.at(-1).actionID];
		const iwd2Continue = this.hasFeature(GFFlags.EFFICIENT_OR) && lastFlags & AF_CONTINUE;
		let result = 0;
		for (const action of actions) {
			const flags = this.actionFlags[action.actionID];
			const flow = flags & AF_MASK;
			if (flow === AF_IMMEDIATE || (iwd2Continue && flags & AF_SCR_INSTANT)) {
				sender.setInternalFlag(IF.ACTIVE, BitOp.OR);
				if (this.hasFeature(GFFlags.START_ACTIVE)) sender.setInternalFlag(IF.IDLE, BitOp.NAND);
				this.executeAction(sender, action);
				result = 0;
			} else if (flow === AF_NONE) {
				sender.addAction(ownAction(action), this); // SHAREDACTION-1
				result = 0;
			} else if (flow === AF_MASK) {
				result = 1;
			}
		}
		return result;
	}

	/** HandleActionOverride (GameScript.cpp:2213–2240). */
	#handleActionOverride(target, action, flags) {
		const next = paramCopyNoOverride(action);
		next.flags |= ACF_OVERRIDE;
		if (this.hasFeature(GFFlags.CLEARING_ACTIONOVERRIDE)) {
			target.clearActions(1, this);
		} else if (!this.hasFeature(GFFlags.RULES_3ED) || target.CurrentActionInterruptible) {
			target.releaseCurrentAction();
		}
		target.addAction(next, this);
		if (!(flags & AF_INSTANT)) target.CurrentActionInterruptible = false;
	}

	/** CheckSleepException (GameScript.cpp:2242–2253). */
	#sleepException(sender, flags) {
		return (
			sender.Type === ST_ACTOR &&
			!(flags & AF_SLEEP) &&
			Boolean(sender.getStat(IE.IE_STATE_ID) & IE.STATE_SLEEP)
		);
	}

	/**
	 * Port addition (QUIETLOG-1): an order whose target is not here. It is told once for each script: that of Yxunomei sends
	 * her first form away at every turn, long after it went. Who was here and is gone is a note, a name that nobody had is not.
	 */
	#logMissing(sender, level, name, text) {
		if (this.missingTold.has(text)) return this.log("debug", text);
		if (this.missingTold.size >= 500) this.missingTold.clear();
		this.missingTold.add(text);
		const gone = name && sender.getCurrentArea?.()?.hadActor?.(name);
		this.log(gone ? "message" : level, text);
	}

	/** ExecuteAction (GameScript.cpp:2267–2349). */
	executeAction(sender, action) {
		const id = action.actionID;
		const flags = this.actionFlags[id];
		// Debug seam: blocking actions dispatch on every tick. Report only their
		// first dispatch, excluding waits/interpreter bookkeeping. This observes
		// GameScript.cpp:2267–2349 without changing action execution.
		const actionName = this.getActionName(id) || `action ${id}`;
		const verb = actionName.split("(")[0].toLowerCase();
		if ((sender.CurrentAction !== action || !sender.CurrentActionTicks) && !QUIET_ACTIONS.has(verb))
			this.onDebugEvent({ type: "script-action", sender, action, name: actionName });
		if (action.flags & ACF_REALLOW_SCRIPTS) this.reallowScripts();
		const overrider = action.objects[0];
		if (overrider) {
			let target = this.matching.getScriptableFromObject(sender, overrider);
			// CheckDeadException (GameScript.cpp:2256–2265) applies only to the override lookup.
			if (
				target?.Type === ST_ACTOR &&
				target.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD &&
				!(flags & AF_INSTANT)
			) {
				target = this.matching.getScriptableFromObject(sender, overrider, GA.NO_DEAD);
			}
			sender.releaseCurrentAction();
			if (target) {
				if (this.#sleepException(target, flags)) {
					scriptDebugLog(
						DebugMode.ACTIONS,
						"Sender {} tried to run ActionOverride on a sleeping {} with incompatible action {}",
						sender.getScriptName?.(),
						target.getScriptName?.(),
						id,
					);
				} else {
					scriptDebugLog(
						DebugMode.ACTIONS,
						"Sender {} ran ActionOverride on {}",
						sender.getScriptName?.(),
						target.getScriptName?.(),
					);
					this.#handleActionOverride(target, action, flags);
				}
			} else {
				const filter = overrider.objectFilters[0];
				// Who is not there to be taken away is not missed (QUIETLOG-10): scripts do so before a scene, to be safe.
				if (!(filter >= 21 && filter < 27))
					this.#logMissing(
						sender,
						verb === "destroyself" ? "message" : "error",
						overrider.objectName,
						`ActionOverride failed: target ${dumpObject(overrider, false).trim()}, action ${this.getActionName(id)} (${id}), sender ${sender.scriptName || sender.Type}`,
					);
			}
			return;
		}
		if (this.#sleepException(sender, flags)) {
			scriptDebugLog(
				DebugMode.ACTIONS,
				"Sleeping sender {} tried to run non-compatible action {}",
				sender.getScriptName?.(),
				id,
			);
			sender.releaseCurrentAction();
			return;
		}
		// GameScript.cpp:2309–2314 — the ACTIONS trace. Deviations: logged once per
		// action start (blocking actions re-dispatch every tick; same filter as the
		// debug event above) and at MESSAGE, not WARNING: upstream picks WARNING only
		// to survive its single global LogLevel; the per-category filter makes that
		// unnecessary and warnings stay reserved for problems (mechanics/runtime/logging.md).
		const firstDispatch =
			(sender.CurrentAction !== action || !sender.CurrentActionTicks) && !QUIET_ACTIONS.has(verb);
		if (firstDispatch && inDebugMode(DebugMode.ACTIONS)) {
			// GameScript.cpp:2208–2211 (PrintAction: "Action: {id} {ids value}") and
			// :2309–2314 ("Sender: {script name}") — the buffer's exact shape, so a
			// trace reads the same as upstream's.
			logData(
				LogLevel.MESSAGE,
				"GameScript",
				actionLogData(actionName, sender, action),
				"Action: {} {}\nSender: {}",
				id,
				actionName,
				sender.getScriptName?.() ?? "",
			);
		}
		// Port addition (owner request: no silent target failures): an action whose
		// target object selects nothing is reported once per start, here, with its name; what the actions say of it
		// themselves is for debugging (QUIETLOG-9). Player2–6 are
		// exempt for the same reason as ActionOverride above (GameScript.cpp:2295).
		const targetObject = action.objects?.[1];
		if (firstDispatch && targetObject && this.matching?.getScriptableFromObject) {
			const filter = targetObject.objectFilters?.[0];
			if (
				!(filter >= 21 && filter < 27) &&
				!this.matching.getScriptableFromObject(sender, targetObject) &&
				!namesAreaPart(sender, targetObject.objectName)
			) {
				// A name says that somebody is missed; "the nearest enemy" may just be dead by now (QUIETLOG-1).
				// Nobody misses whom the order would have hidden anyway (QUIETLOG-5).
				const hides = verb === "hidecreature" && action.int0Parameter;
				this.#logMissing(
					sender,
					targetObject.objectName && !hides ? "warning" : "message",
					targetObject.objectName,
					`${actionName}: target ${dumpObject(targetObject, false).trim()} not found (sender ${sender.getScriptName?.() || sender.Type})`,
				);
			}
		}
		const execute = this.actions[id];
		if (!execute) {
			this.actions[id] = noAction;
			this.log("warning", `Unknown Action: ${id} ${this.getActionName(id) ?? ""}`);
			sender.releaseCurrentAction();
			return;
		}
		if (sender.Type === ST_ACTOR) {
			sender.activate();
			if (flags & AF_ALIVE && sender.getInternalFlag() & IF.STOPATTACK) {
				this.log("message", "Aborted action due to death!"); // QUIETLOG-1: upstream warns
				sender.releaseCurrentAction();
				return;
			}
		}
		if (execute(sender, action, this) === ACTION_DEFERRED) return;
		if (!(flags & (AF_IMMEDIATE | AF_BLOCKING))) sender.releaseCurrentAction();
	}

	/** ExecuteString / EvaluateString (GameScript.cpp:2002–2026). Text generation is injected. */
	executeString(sender, text) {
		if (!text) return;
		const action = this.generateAction(text);
		if (action) sender.addActionInFront(action);
	}

	evaluateString(sender, text) {
		if (!text) return 0;
		const trigger = this.generateTrigger(text);
		return trigger ? this.evaluateTrigger(trigger, sender) : 0;
	}
}

export class GameScript {
	/** GameScript (GameScript.cpp:1811–1816) — verified, unit-tested (game-script.test.js). */
	constructor(name, owner, script, runtime, scriptLevel = 0) {
		this.name = name;
		this.owner = owner;
		this.script = script;
		this.runtime = runtime;
		this.scriptlevel = scriptLevel;
		this.lastResponseBlock = -1;
		this.running = false;
		this.dead = false;
		this.releaseCachedScript = null;
	}

	/** GetName (GameScript.h:370). */
	getName() {
		return this.name;
	}

	/** Cache lifetime follows slot ownership (GameScript.cpp:1811–1814). */
	dispose() {
		this.releaseCachedScript?.();
		this.releaseCachedScript = null;
		this.script = null;
	}

	/** Update (GameScript.cpp:1867–1935). The optional objects carry bool* output values. */
	update(continuing, done) {
		const sender = this.owner;
		if (!sender || !this.script || !(sender.getInternalFlag() & IF.ACTIVE)) return false;
		let keepGoing = continuing?.value ?? false;
		this.runtime.randomNumValue = this.runtime.rand();
		for (const [index, block] of this.script.responseBlocks.entries()) {
			if (!this.runtime.evaluateCondition(block.condition, sender)) continue;
			if (!keepGoing) {
				if (sender.getCurrentAction() || sender.getNextAction()) {
					if (sender.getInternalFlag() & IF.NOINT || this.lastResponseBlock === index) {
						if (done) done.value = true;
						return false;
					}
					sender.stop();
				}
				this.lastResponseBlock = index;
			}
			this.running = true;
			try {
				keepGoing = this.runtime.executeResponseSet(block.responseSet, sender) !== 0;
			} finally {
				this.running = false;
			}
			if (continuing) continuing.value = keepGoing;
			if (!keepGoing) {
				if (done) done.value = true;
				return true;
			}
		}
		return keepGoing;
	}

	/** EvaluateAllBlocks (GameScript.cpp:1944–2000). */
	evaluateAllBlocks(testConditions = false) {
		const sender = this.owner;
		if (!sender || !(sender.getInternalFlag() & IF.ACTIVE) || !this.script) return;
		for (const { condition, responseSet } of this.script.responseBlocks) {
			if (testConditions) {
				if (condition && responseSet && this.runtime.evaluateCondition(condition, sender)) {
					this.runtime.executeResponseSet(responseSet, sender);
				}
				continue;
			}
			const response = responseSet.responses[0];
			const firstAction = response?.actions[0];
			if (!firstAction) continue;
			const target = this.runtime.matching.getScriptableFromObject(sender, firstAction.objects[1]);
			if (!target) {
				// GemRB logs the bare message + dumps the object in CUTSCENE debug mode
				// (GameScript.cpp:1978–1981); retain the cutscene and sender as context.
				const obj = firstAction.objects[1];
				// "Player5" is nobody in a smaller party; a name says that somebody is missed (QUIETLOG-1).
				this.runtime.log(
					obj?.objectName && !sender.getCurrentArea?.()?.hadActor?.(obj.objectName)
						? "error"
						: "message",
					`Failed to find CutSceneID target in cutscene "${this.name}" (sender "${sender.getScriptName?.()}"): ${obj ? dumpObject(obj, false).trim() : "no object"}`,
				);
				if (inDebugMode(DebugMode.CUTSCENE) && obj) dumpObject(obj);
				continue;
			}
			this.runtime.setCutSceneRunner(target);
			if (target.Type !== ST_ACTOR) {
				// GemRB inserts these into the shared response itself on each run.
				response.actions.unshift(this.runtime.generateAction("SetInterrupt(FALSE)"));
				response.actions.push(this.runtime.generateAction("SetInterrupt(TRUE)"));
			}
			this.runtime.executeResponse(response, target);
			target.releaseCurrentAction();
		}
	}
}
