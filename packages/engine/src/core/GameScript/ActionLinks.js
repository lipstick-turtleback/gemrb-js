// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/Actions.cpp core/GameScript/GameScript.cpp
// Purpose: Dispatch authored BCS actions to the direct engine.
// Readiness: 100% (ported) / 91% (partial)
// Priority: wave 4
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Ported action handlers from the ordered link table in GameScript.cpp
// (Actions.cpp). Each handler is (sender, action, runtime), matching
// ScriptLinks.js. Presentation (DisplayStringCore / audio) rides the runtime's
// displayString / playSound host seams (rule 5) — the actions resolve the target
// and compute the flags; the host renders.

import { DS } from "../../includes/defsounds.js";
import { GA, IE } from "../../includes/ie_stats.js";
import { SClassID } from "../../includes/SClassID.js";
import { HCStrings } from "../../includes/strrefs.js";
import { AREA_TYPE } from "./../../plugins/AREImporter/AREFormat.js";
import { AnimationFlags } from "../Animation.js";
import { AreaAnimationFlags } from "../AreaAnimation.js";
import {
	distance,
	feet2Pixels,
	personalDistance,
	personalDistanceScriptables,
	ScriptableType,
	withinPersonalRange,
} from "../Core.js";
import { GUIColors } from "../DisplayMessage.js";
import { FX_DURATION } from "../Effect.js";
import { ENP, JP_JOIN, JP_OVERRIDE, SELECT_QUIET } from "../Game.js";
import { angleFromPoints } from "../Geometry.js";
import { DF, ScreenFlags } from "../GUI/GameControl.js";
import { CursorFeedback } from "../GUI/WindowManager.js";
import { BitOp, GFFlags, setBits } from "../globals.js";
import {
	AUTOPAUSE,
	checkItemType,
	getConfig,
	getWindowManager,
	readItemServices,
} from "../Interface.js";
import {
	ASI,
	CREItem,
	EQUIP,
	IE_INV_ITEM,
	Inventory,
	SLOT,
	SLOT_AUTOEQUIP,
	SLOT_ONLYINVENTORY,
	sanitizeItem,
} from "../Inventory.js";
import { IE_ITEM } from "../Item.js";
import { ieStrRef, resRefEquals } from "../ie_types.js";
import { LogLevel } from "../Logging/Logger.js";
import { log as Log, logData } from "../Logging/Logging.js";
import {
	clampToOrientation,
	nextOrientation,
	prevOrientation,
	randomOrientation,
} from "../Orientation.js";
import { ProHeights } from "../Projectile.js";
import { Point, Region, SearchmapPoint, Size } from "../Region.js";
import { Color } from "../RGBAColor.js";
import { RAND } from "../RNG.js";
import { LR, MOD_TYPE, Modal, Verbal } from "../Scriptable/Actor.js";
import { CONT_DISABLED, IE_CONTAINER_PILE } from "../Scriptable/Container.js";
import {
	DOOR_FOUND,
	DOOR_KEY,
	DOOR_LOCKED,
	DOOR_LOCKEDINFOTEXT,
	DOOR_OPEN,
	DOOR_SECRET,
	DOOR_TRANSPARENT,
} from "../Scriptable/Door.js";
import { IE_ANI } from "../Scriptable/Movable.js";
import {
	AI_SCRIPT_LEVEL,
	IF,
	MAX_SCRIPTS,
	Scriptable,
	TRIGGER,
	TriggerEntry,
} from "../Scriptable/Scriptable.js";
import { PATH_MAP_FLAGS } from "./../Searchmap.js";
import { SPL_FLAGS, getSpellDistance as spellGetSpellDistance } from "../Spell.js";
import { TABLE_NPOS } from "../Table.js";
import { WMP_ENTRY, WMPDirection } from "../WorldMap.js";
import { defineStringUnion } from "./ActionParams.js";
import {
	canSee,
	createItemCore,
	createMovementEffect,
	createVisualEffectCore,
	createVisualEffectCorePoint,
	getItemContainer,
	getNearestEnemyOf,
	getNearestOf,
	moveActorWithTravelEffect,
	moveBetweenAreasCore,
	ORIGIN_SEES_ENEMY,
	paramCopyNoOverride,
	removeStoreItem,
	resolveItemName,
	resolveSpellName,
	resolveSpellNameFromNumber,
	scriptTravelPending,
	setMarkedSpell,
} from "./GSUtils.js";
import {
	AC,
	ACF_PRECOMPILED,
	ACTION_DEFERRED,
	AF_ALIVE,
	AF_BLOCKING,
	AF_DIRECT,
	AF_DLG_INSTANT,
	AF_INSTANT,
	AF_IWD2_OVERRIDE,
	AF_MERGESTRINGS,
	AF_SCRIPTLEVEL,
	DSF,
	MAX_OBJECT_FIELDS,
} from "./ScriptFlags.js";
import { overrideStatsIDS } from "./StatTriggerLinks.js";

const { ST_ACTOR, ST_DOOR, ST_CONTAINER, ST_GLOBAL, ST_TRAVEL, ST_PROXIMITY, ST_TRIGGER } =
	ScriptableType;
const asActor = (entity) => (entity?.Type === ST_ACTOR ? entity : null);
const FLEE = Object.freeze({ LeaveArea: 1, NoInterrupt: 2, UsePoint: 4 });

// Actions.cpp:646–651,663–696,1538–1558 call synchronous area loads in
// sequence. Prepare every destination before mutating the party or locations.
function partyLocationsPending(game, count, getEntry) {
	for (let i = 0; i < game.getPartySize(false); i++) {
		const actor = game.getPC(i, false);
		if (!actor) continue;
		const entry = getEntry(Math.min(i, count - 1));
		if (entry && scriptTravelPending(game, actor, entry.area)) return true;
	}
	return false;
}

function familiarsTravelPending(game, area) {
	for (let i = 0; i < game.getNPCCount(); i++) {
		const actor = game.getNPC(i);
		if (
			actor.getBase(IE.IE_EA) === IE.EA_FAMILIAR &&
			actor.getCurrentArea() &&
			scriptTravelPending(game, actor, area)
		)
			return true;
	}
	return false;
}

function partyAndFamiliarsPending(game, area) {
	for (let i = 0; i < game.getPartySize(false); i++) {
		const actor = game.getPC(i, false);
		if (actor && scriptTravelPending(game, actor, area)) return true;
	}
	return familiarsTravelPending(game, area);
}

/** RunAwayFromCore (GSUtils.cpp:2617–2679). LeaveArea currently only controls morale. */
function flee(sender, action, runtime, flags) {
	const actor = asActor(sender);
	if (!actor || sender.getInternalFlag() & IF.STOPATTACK) {
		sender.releaseCurrentAction();
		return;
	}
	const noInterrupt = action.int1Parameter || flags & FLEE.NoInterrupt;
	if (actor.CurrentActionState > 0) {
		actor.CurrentActionState--;
		return;
	}
	if (actor.CurrentActionTicks > 0) {
		if (noInterrupt) actor.interrupt();
		actor.releaseCurrentAction();
		return;
	}
	actor.CurrentActionState = action.int0Parameter;
	const threat =
		flags & FLEE.UsePoint
			? action.pointParameter
			: runtime.matching.getStoredActorFromObject(actor, action)?.Pos;
	if (!threat) {
		actor.releaseCurrentAction();
		return;
	}
	const speed = actor.getSpeed();
	const area = actor.getCurrentArea();
	const length =
		speed && area
			? Math.trunc(Math.fround(Math.imul(action.int0Parameter, area.getStepTime(actor)) / speed))
			: action.int0Parameter;
	if (noInterrupt) actor.noInterrupt();
	actor.runAwayFrom(threat, length);
	if (flags & FLEE.LeaveArea && actor.shouldModifyMorale()) actor.setBase(IE.IE_MORALE, 20);
}

/** RandomWalk/Run and continuous aliases (Actions.cpp:5730–5778). */
function randomWalk(sender, runtime, run) {
	const actor = asActor(sender);
	if (actor) actor.randomWalk(true, run, runtime);
	else sender.releaseCurrentAction();
}

function randomWalkContinuous(sender, _action, runtime) {
	const actor = asActor(sender);
	const area = actor?.getCurrentArea();
	const step = area?.randomWalkStep(actor, Math.max(5, actor.maxWalkDistance), runtime.rand);
	if (step) {
		const move = runtime.generateAction("MoveToPoint()");
		const repeat = runtime.generateAction("RandomWalkContinuous()");
		if (move && repeat) {
			move.pointParameter = step.point;
			actor.addActionInFront(repeat);
			actor.addActionInFront(move);
		}
	}
	sender.releaseCurrentAction();
}

/** RandomTurn (Actions.cpp:6089–6110). */
function randomTurn(sender, action, runtime) {
	const actor = asActor(sender);
	if (action.int0Parameter > 1) action.int0Parameter--;
	if (!actor || action.int0Parameter === 1) {
		sender.releaseCurrentAction();
		return;
	}
	const area = actor.getCurrentArea();
	const control = area?.services.gameControl ?? area?.game?.services.gameControl;
	const visible = control?.viewport?.().pointInside(actor.Pos);
	actor.setOrientation(runtime.rand(0, 15), true);
	actor.setWait(actor.svc().defaultTicksPerSec * runtime.rand(1, visible ? 10 : 40));
}

/** RandomFly (Actions.cpp:5781–5796). */
function randomFly(sender, _action, runtime) {
	const actor = asActor(sender);
	if (!actor) {
		sender.releaseCurrentAction();
		return;
	}
	const heading = actor.getOrientation();
	const roll = runtime.rand(0, 31);
	if (roll < 10) actor.setOrientation(prevOrientation(heading), false);
	else if (roll > 20) actor.setOrientation(nextOrientation(heading), false);
	actor.moveLine(20, actor.getOrientation());
}

/** MoveToPoint and walk/run variants (Actions.cpp:1199–1272,1313–1338). */
function moveToPoint(sender, action, flags, useHome = false) {
	const actor = asActor(sender);
	if (!actor) {
		sender.releaseCurrentAction();
		return;
	}
	if (useHome && action.pointParameter.x < 0) action.pointParameter = actor.HomeLocation;
	const point = action.pointParameter;
	if (!actor.inMove() || !actor.Destination.equals(point)) {
		if (!useHome && flags & IF.RUNNING) actor.setOrientationFromPoints(actor.Pos, point, false);
		actor.walkTo(point, flags);
	}
	if (!actor.inMove()) {
		if (!useHome && flags & IF.NOINT) actor.interrupt();
		actor.clearPath(true);
		actor.releaseCurrentAction();
	}
}

/** GetScriptableFromObject with the DisplayString "fall back to Sender" rule. */
function displayTarget(sender, action, runtime) {
	return runtime.matching.getScriptableFromObject(sender, action) ?? sender;
}

/** The SetFaction/SetTeam/SetHP target rule: objects[1] if present, else sender. */
function statTarget(sender, action, runtime) {
	const scr = action.objects[1] ? runtime.matching.getScriptableFromObject(sender, action) : sender;
	return asActor(scr);
}

/** SpawnPtActivate, SpawnPtDeactivate and SpawnPtSpawn (Actions.cpp:6451–6483). */
function setSpawnPoint(sender, action, enabled, trigger = false) {
	const name = action.objects[1]?.objectName;
	const area = sender.getCurrentArea();
	const spawn = name && area?.getSpawn(name);
	if (!spawn) return;
	spawn.enabled = enabled;
	if (trigger) area.triggerSpawn(spawn);
}

/** RestParty, RestPartyEx and RestUntilHealed (Actions.cpp:5520–5537,5565–5570). */
function restParty(sender, runtime, dream, hp, fee = 0) {
	const game = runtime.matching.game;
	if (game) {
		game.partyGold = (game.partyGold - fee) >>> 0;
		game.restParty(0, dream, hp); // RestChecks::NoCheck.
	}
	sender.releaseCurrentAction();
}

/** Rest and RestNoSpells (Actions.cpp:5543–5563). */
function restActor(sender, restoreSpells) {
	const actor = asActor(sender);
	if (!actor) return;
	if (restoreSpells) (actor.spellbook ?? actor.services.spellbook)?.chargeAllSpells();
	const queue = actor.fxqueue;
	if (queue) {
		const fatigue = queue.svc().resolveEffect({ name: "FatigueModifier", opcode: -1 });
		if (fatigue >= 0) queue.removeAllEffects(fatigue);
	}
	actor.setBase(IE.IE_FATIGUE, 0);
}

/** MoveNearerTo point overload (GSUtils.cpp:1648–1682) — verified: walkTo with
 * NORETICLE|RUNNING, NoRelease guard, release when unable to move. Pinned by
 * attack-approach.test.js. Returns the MNT result (GSUtils.cpp:1666–1681):
 * the passed flags when the actor cannot move and NoRelease was asked,
 * MNT.None (0) otherwise; EscapeAreaCore keys off this value (:1014). */
function moveNearerToPoint(sender, p, distance, flags, runtime) {
	const actor = asActor(sender);
	if (!actor) {
		runtime.log?.("error", "MoveNearerTo only works with actors");
		sender.releaseCurrentAction();
		return 0; // MNT::None
	}
	if (!actor.inMove() || !actor.Destination.equals(p)) {
		const f = IF.NORETICLE | (runtime.gameControl?.shouldRun?.(actor) ? IF.RUNNING : 0);
		actor.walkTo(p, f, distance);
	}
	if (!actor.inMove()) {
		// didn't release: give the caller the flag value (target unreachable)
		if (flags & 1 /* MNT.NoRelease */) return flags;
		sender.releaseCurrentAction(); // can't walk any nearer, give up
	}
	return 0; // MNT::None
}

/** MoveNearerTo scriptable overload (GSUtils.cpp:1606–1645) — verified: cross-area
 * travel exit + personal-distance (circleSize2Radius*3 both) unless FinalDistance. */
function moveNearerTo(sender, target, distance, flags, runtime) {
	const mover = asActor(sender);
	if (!mover) {
		sender.releaseCurrentAction();
		return;
	}
	const myarea = sender.getCurrentArea();
	const hisarea = target.getCurrentArea();
	let dest = target;
	if (hisarea && hisarea !== myarea) {
		dest = myarea?.getTileMap()?.getTravelTo?.(hisarea.getScriptRef());
		if (!dest) {
			sender.releaseCurrentAction();
			return;
		}
		mover.useExit(dest.getGlobalID());
	} else {
		mover.useExit(0);
	}
	const p = dest.Pos; // GetPositionFromScriptable(target, p, false)
	// account for PersonalDistance (caller uses it, pathfinder doesn't)
	let dist = distance;
	if (!((flags & 2) /* MNT.FinalDistance */) && dist) {
		dist += mover.circleSize2Radius() * 3;
		if (dest.Type === ST_ACTOR) dist += dest.circleSize2Radius() * 3;
	}
	moveNearerToPoint(sender, p, dist, flags, runtime);
}

/** AttackCore (GSUtils.cpp:1512–1603) — verified: immobile/puppet/self/invisible-dead
 * guards, weapon equip fallback, range+LOS approach, door bash, faceTarget+performAttack.
 * Pinned by attack-core.test.js. */
function attackCore(sender, target, flags, runtime) {
	const attacker = asActor(sender);
	if (!attacker || !target) return;
	// if held or disabled, etc, cannot start or continue attacking
	if (attacker.immobile()) {
		attacker.Timers.roundStart = 0;
		sender.releaseCurrentAction();
		return;
	}
	// mislead and projected images can't attack
	const puppet = attacker.getStat(IE.IE_PUPPETMASTERTYPE);
	if (puppet && puppet < 3) return;
	const tar = asActor(target);
	if (attacker === tar) {
		sender.releaseCurrentAction();
		return;
	}
	if (tar) {
		// release if target is invisible/dead/removed to sender
		if (
			tar.isInvisibleTo(sender) ||
			tar.getSafeStat(IE.IE_STATE_ID) & IE.STATE_DEAD ||
			(tar.getInternalFlag() & (IF.ACTIVE | IF.VISIBLE)) !== (IF.ACTIVE | IF.VISIBLE) ||
			tar.getStat(IE.IE_AVATARREMOVAL)
		) {
			attacker.stopAttack();
			sender.releaseCurrentAction();
			attacker.addTrigger(new TriggerEntry(TRIGGER.targetunreachable, tar.getGlobalID()));
			return;
		}
	}
	const leftOrRight = false;
	const header = attacker.getWeapon(leftOrRight);
	if (!header) {
		attacker.stopAttack();
		attacker.inventory.equipBestWeapon(1 /* EQUIP_MELEE */);
		sender.releaseCurrentAction();
		if (tar) attacker.addTrigger(new TriggerEntry(TRIGGER.unusable, tar.getGlobalID()));
		return;
	}
	let weaponRange = attacker.getWeaponRange(leftOrRight);
	if (target.Type === ST_DOOR || target.Type === ST_CONTAINER) weaponRange += 10;
	if (!(flags & AC.NO_SOUND) && !sender.CurrentActionTicks && !runtime.gameControl?.inDialog?.()) {
		// if the target changed, scream and display the attack message
		if (target.getGlobalID() !== sender.objects.LastTargetPersistent) {
			runtime.displayConstantStringAction?.(HCStrings.ActionAttack, sender, target);
			attacker.playWarCry(5);
		}
	}
	const angle = angleFromPoints(attacker.Pos, target.Pos);
	if (
		attacker.getCurrentArea() !== target.getCurrentArea() ||
		!withinPersonalRange(attacker, target, weaponRange) ||
		!attacker.getCurrentArea()?.isVisibleLOS(attacker.Pos, target.Pos) ||
		!canSee(attacker, target, true, 0, runtime.hasFeature)
	) {
		moveNearerTo(sender, target, feet2Pixels(weaponRange, angle), 0, runtime);
		return;
	} else if (target.Type === ST_DOOR || target.Type === ST_CONTAINER) {
		// forcing a lock does not launch the trap
		if (target.isLocked?.()) target.tryBashLock?.(attacker);
		sender.releaseCurrentAction();
		return;
	}
	// action performed
	attacker.faceTarget(target);
	sender.objects.LastTarget = target.getGlobalID();
	sender.objects.LastTargetPersistent = sender.objects.LastTarget;
	attacker.performAttack(runtime.matching.game?.gameTime ?? 0);
}

/** Attack / Backstab (Actions.cpp:5295–5316) — verified: actor/target-type/STOPATTACK
 * guards then AttackCore. */
/**
 * The core->/gamedata-> reach of CreateItemCore (GSUtils.cpp:1485–1512): ResolveRandomItem,
 * GetItem (default charges) and SanitizeItem. No caller passed it, so random treasure was never
 * resolved, CreateItem(…, -1) kept zero charges and created items were never sanitized.
 */
function itemCoreSvc(runtime) {
	const gameData = runtime?.gameData ?? runtime?.matching?.game?.services?.gameData ?? null;
	const svc = readItemServices({ gameData, hasFeature: (f) => runtime?.hasFeature?.(f) ?? false });
	return { ...svc, sanitizeItem: (item) => sanitizeItem(item, svc) };
}

/**
 * FloatMessageAtPoint (Actions.cpp:1696–1703, static): the area's overhead text, fixed at a
 * point. It was an unset `runtime.floatMessageAtPoint` hook.
 */
function floatMessageAtPoint(sender, pos, msgRef, runtime) {
	const map = sender.getCurrentArea?.();
	if (!map?.overHead) return;
	const msg = runtime?.getString?.(msgRef) ?? "";
	map.overHead.setText(msg);
	map.overHead.fixPos?.(pos);
}

/**
 * PermanentStatChangeFeedback (Actions.cpp:296–335, PST): the personalized "… increased
 * permanently" string for the party member (TNO, Morte, Annah, …). The IE_FREESLOTS offset adds
 * the raw IE_ARMORCLASS stat number, as upstream does.
 */
function permanentStatChangeFeedback(stat, actor, runtime) {
	const spec2offset = [0, 7, 5, 6, 4, 3, 2, 1];
	const pcOffset = spec2offset[actor.getStat(IE.IE_SPECIFIC) - 2] ?? 0;
	let ref = ieStrRef.PST_STR_MOD + pcOffset;
	const say = (r) => runtime.displaymsg?.displayStringRef(r, GUIColors.WHITE, 2 /* SOUND */);
	if (stat === IE.IE_STR) return say(ref);
	// the strings follow the main stat order and are back to back (only ruined by IE_STREXTRA)
	if (stat >= IE.IE_INT && stat <= IE.IE_CHR) return say(ref + 8 * (stat - IE.IE_INT + 1));
	// these two have strrefs right after
	if (stat === IE.IE_MAXHITPOINTS || stat === IE.IE_ARMORCLASS) {
		return say(ref + 8 * (IE.IE_CHR - IE.IE_INT + 1 + stat - IE.IE_MAXHITPOINTS + 1));
	}
	if (stat === IE.IE_FREESLOTS) {
		ref += 8 * (IE.IE_CHR - IE.IE_INT + 1 + IE.IE_ARMORCLASS + 1);
		return say(ref);
	}
}

function attackAction(sender, action, runtime) {
	if (sender.Type !== ST_ACTOR) {
		sender.releaseCurrentAction();
		return;
	}
	// using auto target
	const tar = runtime.matching.getStoredActorFromObject(sender, action, GA.NO_DEAD);
	if (
		!tar ||
		(tar.Type !== ST_ACTOR && tar.Type !== ST_DOOR && tar.Type !== ST_CONTAINER) ||
		tar === sender
	) {
		sender.releaseCurrentAction();
		return;
	}
	// actor is already incapable of attack
	if (sender.getInternalFlag() & IF.STOPATTACK) {
		sender.releaseCurrentAction();
		return;
	}
	attackCore(sender, tar, 0, runtime);
}

/** AddXPCore (GSUtils.cpp:2519–2548) — verified: exptable/xplist lookup, P_ prefix
 * party split, divide flag, DS_GOTXP. Pinned by xp-core.test.js. */
export function addXPCore(action, runtime, divide) {
	const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
	const game = runtime.matching.game;
	const xptable = gameData?.loadTable(
		runtime.hasFeature(GFFlags.HAS_EXPTABLE) ? "exptable" : "xplist",
	);
	if (action.int0Parameter > 0 && (runtime.hasFeedback?.(32 /* FT_MISC */) ?? true))
		runtime.displayString?.(action.int0Parameter); // XPCHANGE feedback
	if (!xptable) return;
	const xpvalue = String(xptable.queryField(action.string0Parameter, "0") ?? "0"); // level unused
	const atoi = (str) => Number.parseInt(str, 10) || 0;
	// GSUtils.cpp:1067–1076: AddXPVar forces a party divide on the raw value (atoi, so a
	// "P_" value gives 0); otherwise "P_" divides, and anything else goes to everyone
	if (divide) game?.shareXP(atoi(xpvalue), 1 /* SX_DIVIDE */);
	else if (xpvalue.startsWith("P_")) game?.shareXP(atoi(xpvalue.slice(2)), 1 /* SX_DIVIDE */);
	else game?.shareXP(atoi(xpvalue), 0);
	runtime.playDefaultSound?.(31 /* DS_GOTXP, defsounds.h:43 */);
}

// CreateCreature flags (GameScript.h:265–274).
export const CC = Object.freeze({
	OFFSET: 1,
	OBJECT: 2,
	OFFSCREEN: 3,
	MASK: 3,
	CHECK_IMPASSABLE: 4,
	PLAY_ANIM: 8,
	STRING1: 16,
	CHECK_OVERLAP: 32,
	COPY: 64,
	SCRIPTNAME: 128,
});

/** PolymorphCopyCore (GSUtils.cpp:732–744) — verified: copies animation id, armor
 * type, 7 colors, short/long name. Pinned by polymorph-copy.test.js. */
export function polymorphCopyCore(src, tar) {
	tar.setBase(IE.IE_ANIMATION_ID, src.getStat(IE.IE_ANIMATION_ID));
	tar.setBase(IE.IE_ARMOR_TYPE, src.getStat(IE.IE_ARMOR_TYPE));
	for (let i = 0; i < 7; i++) tar.setBase(IE.IE_COLORS + i, src.getStat(IE.IE_COLORS + i));
	tar.setName(src.getShortName(), 0);
	tar.setName(src.getName(), 1);
}

/** InspectEdges (GSUtils.cpp:746–788) — verified: the four viewport edges with
 * offset bounds. Pinned by offscreen-point.test.js. */
export function inspectEdges(vp, currentStep, offset, runtime) {
	switch (currentStep) {
		case 0:
			return offset < vp.w ? { x: vp.x + offset, y: vp.y } : null;
		case 1:
			return offset < vp.w ? { x: vp.x + offset, y: vp.y + vp.h } : null;
		case 2:
			return offset < vp.h ? { x: vp.x, y: vp.y + offset } : null;
		case 3:
			return offset < vp.h ? { x: vp.x + vp.w, y: vp.y + offset } : null;
		default:
			// GSUtils.cpp:781 — unreachable unless the caller broke the step cycle
			runtime?.log?.("error", "Someone broke FindOffScreenPoint, file a bug!", "GSUtils");
			return null;
	}
}

/** FindOffScreenPoint (GSUtils.cpp:790–847) — verified: 640x480 centered viewport,
 * random edge walk, passable + walkable-to-goal, phase fallback to center. */
function findOffScreenPoint(sender, flags, phase, runtime) {
	const vp0 = runtime.gameControl?.getViewport?.() ?? { x: 0, y: 0, w: 640, h: 480 };
	// aim for 640x480 so large viewports interfere less with scripting
	const vp = {
		x: vp0.x + Math.trunc((vp0.w - 640) / 2), // C++ int division truncates toward zero
		y: vp0.y + Math.trunc((vp0.h - 480) / 2),
		w: 640,
		h: 480,
	};
	const vpCenter = { x: vp.x + Math.floor(vp.w / 2), y: vp.y + Math.floor(vp.h / 2) };
	const maxRand = Math.max(vp.w, vp.h);
	// RAND is inclusive (uniform_int_distribution), so "maxRandExclusive" itself can come up
	const firstRandStep = runtime.rand(0, maxRand);
	let currentStep = runtime.rand(0, 3);
	let slowlyIncrements = 0;
	const map = sender.getCurrentArea();
	const walkableGoal = flags & CC.OBJECT ? sender.Pos : vpCenter;
	do {
		const finalRandStep = (firstRandStep + slowlyIncrements) % maxRand;
		for (let attempt = 0; attempt < 4; attempt++) {
			const p = inspectEdges(vp, currentStep, phase ? slowlyIncrements : finalRandStep, runtime);
			currentStep = (currentStep + 1) % 4;
			if (!p) continue;
			if (!(map.getBlocked(p) & PATH_MAP_FLAGS.PASSABLE)) continue;
			if (flags & CC.OBJECT) {
				if (map.isWalkableTo(p, walkableGoal, true, null)) return p;
			} else {
				return p;
			}
		}
		slowlyIncrements += 10;
	} while (slowlyIncrements < maxRand);
	return phase ? vpCenter : { x: 0, y: 0 };
}

/** CreateCreatureCore (GSUtils.cpp:849–931) — verified: copy guard, STRING1 resref,
 * offscreen/object/offset/at-feet placement, addActor+position+orientation, LastMarked,
 * play-anim/death-variable, polymorph copy. Pinned by creature-core.test.js. */
export function createCreatureCore(sender, action, flags, runtime) {
	const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
	const tmp = runtime.matching.getScriptableFromObject(sender, action);
	// if there is nothing to copy, don't spawn anything
	if (flags & CC.COPY && (!tmp || tmp.Type !== ST_ACTOR)) return;
	const creRef = flags & CC.STRING1 ? action.resref1Parameter : action.resref0Parameter;
	const ab = gameData?.getCreature(creRef);
	if (!ab) {
		// upstream logs ERROR naming the script's string0 parameter (GSUtils.cpp:863–865)
		runtime.log?.(
			"error",
			`Failed to create creature! (missing creature file ${action.string0Parameter}?)`,
		);
		return;
	}
	// iwd2 allows an optional scriptname; bg2 doesn't, but this works for both
	if (flags & CC.SCRIPTNAME && action.variable1Parameter)
		ab.setScriptName(action.variable1Parameter);
	let pnt;
	let referer = sender;
	let origin = sender; // CC_OBJECT retargets the spawn origin (upstream reassigns Sender)
	switch (flags & CC.MASK) {
		case CC.OFFSCREEN:
			if (flags & CC.OBJECT && tmp) referer = tmp;
			pnt = findOffScreenPoint(referer, flags, 0, runtime);
			if (pnt.x === 0 && pnt.y === 0) pnt = findOffScreenPoint(referer, flags, 1, runtime);
			break;
		case CC.OBJECT:
			if (tmp) origin = tmp;
			pnt = {
				x: action.pointParameter.x + origin.Pos.x,
				y: action.pointParameter.y + origin.Pos.y,
			};
			break;
		case CC.OFFSET:
			pnt = {
				x: action.pointParameter.x + origin.Pos.x,
				y: action.pointParameter.y + origin.Pos.y,
			};
			break;
		default:
			// absolute point, but -1,-1 means AtFeet
			pnt = action.pointParameter;
			if (pnt && !(pnt.isInvalid?.() ?? (pnt.x === -1 && pnt.y === -1))) break;
			// only trap regions launch from TrapLaunch (GSUtils.cpp:897–901); doors use Pos
			pnt =
				origin.Type === ScriptableType.ST_PROXIMITY || origin.Type === ScriptableType.ST_TRIGGER
					? origin.TrapLaunch
					: origin.Pos;
			break;
	}
	const map = origin.getCurrentArea();
	if (!map) {
		// port addition (rule 12): upstream derefs the map unconditionally
		runtime.log?.("error", `CreateCreature: sender has no area; ${creRef} not spawned`);
		return;
	}
	map.addActor(ab, true);
	ab.setPosition(pnt, !!(flags & CC.CHECK_IMPASSABLE));
	ab.setOrientation(clampToOrientation(action.int0Parameter), false);
	// also set as Sender's LastMarkedObject (fixes worg rider dismount killing players)
	if (origin.Type === ST_ACTOR) origin.objects.LastMarked = ab.getGlobalID();
	if (flags & CC.PLAY_ANIM) {
		createVisualEffectCorePoint(ab, ab.Pos, action.resref1Parameter, 1, runtime); // (Scriptable, Point) overload
	} else if (action.variable1Parameter) {
		ab.setScriptName(action.variable1Parameter); // death variable if it exists (iwd2)
	}
	if (flags & CC.COPY) polymorphCopyCore(tmp, ab);
}

// SpellCore flags (GameScript.h:61–67).
const SC = Object.freeze({
	NO_DEAD: 1,
	RANGE_CHECK: 2,
	DEPLETE: 4,
	SETLEVEL: 8,
	INSTANT: 16,
	AURA_CHECK: 32,
	NOINTERRUPT: 64,
});

/** GetSpellDistance (GSUtils.cpp:2019–2046) — the one port lives in Spell.js; this is the
 * script-side entry point over the runtime's gamedata (target may be a plain point or null). */
export function getSpellDistance(spellRes, sender, target, runtime) {
	const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
	const point = target ? new Point(target.x, target.y) : new Point();
	return spellGetSpellDistance(spellRes, sender, point, gameData);
}

/** InterruptSpellcasting (GSUtils.cpp:2191–2233) — verified: hit disruption +
 * dead/petrified/frozen target abort unless the spell targets the dead. */
function interruptSpellcasting(sender, runtime) {
	const caster = asActor(sender);
	if (!caster) return false;
	// ouch, we got hit
	if (sender.InterruptCasting) {
		if (caster.InParty) runtime.displayConstantString?.(HCStrings.SpellDisrupted);
		else runtime.displayConstantStringName?.(HCStrings.SpellFailed, sender);
		runtime.displayStringCoreVC?.(sender, Verbal.SpellDisrupted, 1 /* DS_CONSOLE */);
		return true;
	}
	// abort casting on invisible or dead targets (some spells target the dead)
	if (sender.objects.LastSpellTarget) {
		const target = runtime.matching.game?.getActorByGlobalID(sender.objects.LastSpellTarget);
		if (!target) return false;
		const state = target.getStat(IE.IE_STATE_ID);
		if (!(state & IE.STATE_DEAD) || (state & ~(IE.STATE_PETRIFIED | IE.STATE_FROZEN)) !== state) {
			return false;
		}
		const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
		const spl = gameData?.getSpell(sender.SpellResRef, true);
		if (!spl) {
			runtime.log?.("warning", `Cast spell ${sender.SpellResRef} not found`);
			return false;
		}
		const seh = spl.getExtHeader(0);
		const invalidTarget = seh && seh.Target !== 3 /* TARGET_DEAD */;
		if (!invalidTarget) return false;
		if (caster.InParty) runtime.autopause?.(AUTOPAUSE.NOTARGET, caster);
		caster.setStance(IE_ANI.READY);
		return true;
	}
	return false;
}

/** SpellCore (GSUtils.cpp:2236–2404) — reviewed against upstream (line-by-line, every branch matches).
 * Deviations: the red colour argument of the NoSeeNoCast message is a host concern; a missing spell
 * resource is tolerated (C++ would dereference null). FreeSpell calls and the lost-spell/lost-target
 * logs mirror upstream (:2263, :2313–2345, :2398). */
function spellCore(sender, action, flags, runtime) {
	const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
	let spellRes = "";
	let level = 0;
	// iwd2 marked spell casting (MARKED_SPELL is 0)
	if (
		runtime.hasFeature(GFFlags.RULES_3ED) &&
		action.int0Parameter === 0 &&
		!action.resref0Parameter
	) {
		if (!sender.objects.LastMarkedSpell) {
			sender.releaseCurrentAction();
			return;
		}
		spellRes = resolveSpellNameFromNumber(sender.objects.LastMarkedSpell);
	}
	if (!spellRes) {
		const r = resolveSpellName(action, gameData);
		if (!r.ok) {
			sender.releaseCurrentAction();
			return;
		}
		spellRes = r.spellRes;
	}
	if (!sender.SpellResRef || sender.SpellResRef !== spellRes) {
		if (sender.CurrentActionTicks) {
			// GSUtils.cpp:2263 — the action lost its spell mid-cast
			runtime.log?.("warning", `SpellCore: Action (${action.actionID}) lost spell somewhere!`);
		}
		sender.setSpellResRef(spellRes);
	}
	if (!sender.CurrentActionTicks) action.int2Parameter = 1;
	if (flags & SC.SETLEVEL)
		level = action.resref0Parameter ? action.int0Parameter : action.int1Parameter;
	const act = asActor(sender);
	if (act && act.immobile()) {
		sender.releaseCurrentAction();
		return;
	}
	let seeflag = 0;
	let dist = getSpellDistance(spellRes, sender, null, runtime);
	if (flags & SC.NO_DEAD && dist !== 0x7fffffff) seeflag = GA.NO_DEAD;
	const tar = runtime.matching.getStoredActorFromObject(sender, action, seeflag);
	if (!tar) {
		action.int2Parameter = 0;
		sender.releaseCurrentAction();
		if (act) act.setStance(IE_ANI.READY);
		return;
	}
	dist = getSpellDistance(spellRes, sender, tar.Pos, runtime);
	if (act) {
		const target = asActor(tar);
		const spl = gameData?.getSpell(sender.SpellResRef, true);
		// make sure we can still see the target
		if (
			sender !== tar &&
			target &&
			!(flags & SC.NOINTERRUPT) &&
			((!(spl?.Flags & SPL_FLAGS.TARGETS_INVISIBLE) && target.isInvisibleTo(sender, 7)) ||
				(tar.getInternalFlag() & (IF.ACTIVE | IF.VISIBLE)) !== (IF.ACTIVE | IF.VISIBLE) ||
				target.getStat(IE.IE_AVATARREMOVAL))
		) {
			sender.releaseCurrentAction();
			sender.addTrigger(new TriggerEntry(TRIGGER.targetunreachable, tar.getGlobalID()));
			runtime.displayConstantStringName?.(HCStrings.NoSeeNoCast, sender);
			runtime.autopause?.(AUTOPAUSE.NOTARGET, sender);
			gameData?.freeSpell(spl, sender.SpellResRef, false); // GSUtils.cpp:2313
			return;
		}
		// move near to target
		if (flags & SC.RANGE_CHECK && dist !== 0x7fffffff) {
			if (personalDistanceScriptables(tar, sender) > dist) {
				gameData?.freeSpell(spl, sender.SpellResRef, false); // :2320
				moveNearerTo(sender, tar, dist, 2 /* MNT.FinalDistance */, runtime);
				return;
			}
			if (!sender.getCurrentArea()?.isVisibleLOS(sender.SMPos, tar.SMPos)) {
				if (!(spl?.Flags & SPL_FLAGS.NO_LOS)) {
					gameData?.freeSpell(spl, sender.SpellResRef, false); // :2326
					moveNearerTo(sender, tar, dist, 2 /* MNT.FinalDistance */, runtime);
					return;
				}
			}
			if (act.inMove()) {
				gameData?.freeSpell(spl, sender.SpellResRef, false); // :2335 (finish approach first)
				return; // finish approach before casting
			}
		}
		if (tar !== sender) act.setOrientationFromPoints(act.Pos, tar.Pos, false);
		act.setModal(Modal.None); // stop doing anything else
		gameData?.freeSpell(spl, sender.SpellResRef, false); // :2345
	}
	if (flags & SC.AURA_CHECK && action.int2Parameter && sender.auraPolluted()) return;
	sender.CurrentActionInterruptible = false; // guard the casting part
	let duration;
	if (!action.int2Parameter) {
		duration = sender.CurrentActionState--;
	} else {
		duration = sender.castSpell(
			tar,
			!!(flags & SC.DEPLETE),
			!!(flags & SC.INSTANT),
			!!(flags & SC.NOINTERRUPT),
			level,
		);
	}
	if (sender.Type === ST_DOOR) duration = 0;
	if (duration === -1) {
		action.int2Parameter = 0;
		sender.releaseCurrentAction();
		return;
	} else if (duration > 0) {
		if (action.int2Parameter) {
			sender.CurrentActionState = duration;
			action.int2Parameter = 0;
		}
		if (!(flags & SC.NOINTERRUPT) && interruptSpellcasting(sender, runtime)) {
			action.int2Parameter = 0;
			sender.releaseCurrentAction();
		}
		return;
	}
	if (!(flags & SC.NOINTERRUPT) && interruptSpellcasting(sender, runtime)) {
		action.int2Parameter = 0;
		sender.releaseCurrentAction();
		return;
	}
	if (sender.objects.LastSpellTarget) {
		sender.castSpellEnd(level, !!(flags & SC.INSTANT));
	} else if (!sender.objects.LastTargetPos.isInvalid()) {
		sender.castSpellPointEnd(level, !!(flags & SC.INSTANT));
	} else {
		// GSUtils.cpp:2398 — the cast lost its target mid-flight
		runtime.log?.("error", `SpellCore: Action (${action.actionID}) lost target somewhere!`);
	}
	action.int2Parameter = 0;
	sender.releaseCurrentAction();
}

/** SpellPointCore (GSUtils.cpp:2407–2517) — reviewed against upstream (line-by-line, every branch matches).
 * Deviation: a missing spell resource is tolerated (C++ would dereference null). */
function spellPointCore(sender, action, flags, runtime) {
	const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
	let level = 0;
	const r = resolveSpellName(action, gameData);
	if (!r.ok) {
		sender.releaseCurrentAction();
		return;
	}
	const spellRes = r.spellRes;
	if (!sender.SpellResRef || sender.SpellResRef !== spellRes) {
		if (sender.CurrentActionTicks) {
			// GSUtils.cpp:2413
			runtime.log?.("warning", `SpellPointCore: Action (${action.actionID}) lost spell somewhere!`);
		}
		sender.setSpellResRef(spellRes);
	}
	if (!sender.CurrentActionTicks) action.int2Parameter = 1;
	if (flags & SC.SETLEVEL)
		level = action.resref0Parameter ? action.int0Parameter : action.int1Parameter;
	const act = asActor(sender);
	if (act) {
		if (act.immobile()) {
			sender.releaseCurrentAction();
			return;
		}
		if (flags & SC.RANGE_CHECK) {
			const dist = getSpellDistance(spellRes, sender, action.pointParameter, runtime);
			if (personalDistance(action.pointParameter, sender) > dist) {
				moveNearerToPoint(sender, action.pointParameter, dist, 2 /* MNT.FinalDistance */, runtime);
				return;
			}
			const spl = gameData?.getSpell(sender.SpellResRef, true);
			if (
				!sender
					.getCurrentArea()
					?.isVisibleLOS(sender.SMPos, new SearchmapPoint(action.pointParameter))
			) {
				// GSUtils.cpp:2446–2453: free the spell in BOTH arms of the LOS check
				if (!(spl?.Flags & SPL_FLAGS.NO_LOS)) {
					gameData?.freeSpell(spl, sender.SpellResRef, false);
					moveNearerToPoint(
						sender,
						action.pointParameter,
						dist,
						2 /* MNT.FinalDistance */,
						runtime,
					);
					return;
				}
				gameData?.freeSpell(spl, sender.SpellResRef, false);
			}
			if (act.inMove()) return;
		}
		act.setOrientationFromPoints(act.Pos, action.pointParameter, false);
		act.setModal(Modal.None);
	}
	if (flags & SC.AURA_CHECK && action.int2Parameter && sender.auraPolluted()) return;
	sender.CurrentActionInterruptible = false;
	let duration;
	if (!action.int2Parameter) {
		duration = sender.CurrentActionState--;
	} else {
		duration = sender.castSpellPoint(
			action.pointParameter,
			!!(flags & SC.DEPLETE),
			!!(flags & SC.INSTANT),
			!!(flags & SC.NOINTERRUPT),
			level,
		);
	}
	if (sender.Type === ST_DOOR) duration = 0;
	if (duration === -1) {
		sender.releaseCurrentAction();
		return;
	} else if (duration > 0) {
		if (action.int2Parameter) {
			sender.CurrentActionState = duration;
			action.int2Parameter = 0;
		}
		if (!(flags & SC.NOINTERRUPT) && interruptSpellcasting(sender, runtime))
			sender.releaseCurrentAction();
		return;
	}
	if (!(flags & SC.NOINTERRUPT) && interruptSpellcasting(sender, runtime)) {
		sender.releaseCurrentAction();
		return;
	}
	if (!sender.objects.LastTargetPos.isInvalid()) {
		sender.castSpellPointEnd(level, !!(flags & SC.INSTANT));
	} else {
		// GSUtils.cpp:2512 — the point cast lost its target mid-flight
		runtime.log?.("error", `SpellPointCore: Action (${action.actionID}) lost target somewhere!`);
	}
	sender.releaseCurrentAction();
}

/** MoveGlobalObjectCore (GSUtils.cpp:2681–2707) — verified: target/to resolution,
 * offscreen dest, persistent/movement-effect gate, MoveBetweenAreasCore + familiars
 * for the protagonist. Pinned by move-global.test.js. */
export function moveGlobalObjectCore(sender, action, flags, runtime) {
	const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
	if (!actor) {
		runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
		return;
	}
	const to = runtime.matching.getScriptableFromObject2(sender, action);
	if (!to) return;
	const map = to.getCurrentArea();
	if (!map) return;
	let dest = to.Pos;
	if (flags & CC.OFFSCREEN) {
		dest = findOffScreenPoint(to, CC.OBJECT, 0, runtime);
		if (dest.x === 0 && dest.y === 0) dest = findOffScreenPoint(to, CC.OBJECT, 1, runtime);
	}
	const game = runtime.matching.game;
	if (actor.persistent() || !createMovementEffect(game, actor, map.getScriptRef(), dest, 0)) {
		moveBetweenAreasCore(game, actor, map.getScriptRef(), dest, -1, true);
		if (actor === game?.getPC(0, false)) {
			game.moveFamiliars(map.getScriptRef(), dest, -1);
		}
	}
}

/** MoveToObjectCore (GSUtils.cpp:1425–1483) — verified: area guard, offset/use-point
 * dest, untilsee LastSeen, personal-distance release, walkTo, retry decrement.
 * Pinned by move-to-object.test.js. */
export function moveToObjectCore(sender, action, flags, untilsee, runtime) {
	const actor = asActor(sender);
	if (!actor) {
		sender.releaseCurrentAction();
		return;
	}
	const target = runtime.matching.getStoredActorFromObject(sender, action);
	if (!target) {
		sender.releaseCurrentAction();
		return;
	}
	// avoid repeated expensive pathfinding (fighter2 bg1 keeps actor near protagonist)
	if (target.getCurrentArea() !== sender.getCurrentArea()) {
		sender.releaseCurrentAction();
		return;
	}
	let dest = {
		x: target.Pos.x + action.pointParameter.x,
		y: target.Pos.y + action.pointParameter.y,
	}; // MoveToObjectOffset adds an offset
	if (target.Type === ST_TRIGGER && target.getUsePoint()) dest = target.UsePoint;
	if (untilsee && canSee(actor, target, true, 0, runtime.hasFeature)) {
		sender.objects.LastSeen = target.getGlobalID();
		sender.releaseCurrentAction();
		actor.clearPath(true);
		return;
	} else if (personalDistanceScriptables(actor, target) < (runtime.maxOperatingDistance ?? 40)) {
		if (flags & IF.NOINT) actor.interrupt();
		sender.releaseCurrentAction();
		return;
	}
	if (!actor.inMove() || actor.Destination.x !== dest.x || actor.Destination.y !== dest.y) {
		actor.walkTo(dest, flags);
	}
	// hopefully this hack will prevent lockups
	if (!actor.inMove()) {
		if (flags & IF.NOINT) actor.interrupt();
		sender.releaseCurrentAction();
		return;
	}
	// try just a few times (unused in original data)
	if (action.int0Parameter) {
		action.int0Parameter--;
		if (!action.int0Parameter) {
			actor.interrupt();
			sender.releaseCurrentAction();
		}
	}
}

/** FindEscapePosition (Actions.cpp:6214–6231) — verified: adjustNearestTravel,
 * viewport-edge intercept fallback. Pinned by escape-position.test.js. */
export function findEscapePosition(pos, escapee, runtime) {
	const map = escapee.getCurrentArea();
	if (!map) return false;
	const found = map.getTileMap()?.adjustNearestTravel(pos);
	const vp = runtime.gameControl?.getViewport?.();
	if (!found && vp?.pointInside(pos)) {
		// no travel region found; direct to viewport edge (simplified from originals)
		const alt = vp.intercept(pos);
		pos.x = alt.x;
		pos.y = alt.y;
	}
	return true;
}

/** NearEdge (GSUtils.cpp:1002–1005) — verified: SMPos tile has TRAVEL flag. */
export function nearEdge(escapee) {
	return !!(escapee.getCurrentArea()?.getBlockedTile(escapee.SMPos) & PATH_MAP_FLAGS.TRAVEL);
}

/** EscapeAreaCore (GSUtils.cpp:1007–1042) — verified: approach-then-escape gate,
 * Destroy/DestroyNoSee -> DestroySelf else MoveBetweenAreas, wait, action-in-front.
 * Pinned by escape-area.test.js. */
export function escapeAreaCore(sender, p, area, enter, flags, wait, runtime) {
	if (sender.CurrentActionTicks < 100) {
		const invalid = p.isInvalid ? p.isInvalid() : p.x === -1 && p.y === -1;
		if (!invalid && personalDistance(p, sender) > (runtime.maxOperatingDistance ?? 40)) {
			// MoveNearerTo returns 0 while the actor is in move, the flags value
			// (unreachable); blocking only when it is still moving and not near an edge
			// (GSUtils.cpp:1012–1020).
			const ret = moveNearerToPoint(
				sender,
				p,
				runtime.maxOperatingDistance ?? 40,
				1 /* MNT.NoRelease */,
				runtime,
			);
			if (!ret && !nearEdge(sender)) {
				if (!sender.inMove?.()) {
					runtime.log?.("warning", "At least it said so...", "GSUtils");
				}
				// ensure the action doesn't get interrupted (Nalia Coronet #253)
				sender.CurrentActionInterruptible = false;
				return;
			}
		}
	}
	let tmp;
	if (flags === 1 /* EscapeArea.Destroy */ || flags === 2 /* EscapeArea.DestroyNoSee */) {
		tmp = "DestroySelf()";
	} else {
		tmp = `MoveBetweenAreas("${area}",[${enter.x}.${enter.y}],0)`;
	}
	runtime.log?.("message", `Executing ${tmp} in EscapeAreaCore`, "GSUtils");
	if (wait) {
		runtime.log?.("warning", `But wait a bit... (${wait})`, "GSUtils");
		sender.setWait(wait);
	}
	sender.releaseCurrentAction();
	sender.addActionInFront(runtime.generateAction(tmp));
}

/** MoveItemCore (GSUtils.cpp:646–730) — verified, unit-tested: MIC Invalid=-2/Full=-1/NoItem=0/
 * GotItem=1; reverse-slot actor/container removal, carried-bag fallback, familiar
 * retarget, setflag, drop-at-feet on full, lost/got feedback. Pinned by move-item.test.js. */
export function moveItemCore(sender, target, resref, flags, setflag, count, runtime) {
	if (!target) return -2; // MIC.Invalid
	const map = sender.getCurrentArea();
	let myinv;
	let lostitem = false;
	let gotitem = false;
	if (sender.Type === ST_ACTOR) {
		const tmp = asActor(sender);
		myinv = tmp?.inventory;
		if (tmp?.InParty) lostitem = true;
	} else if (sender.Type === ST_CONTAINER) {
		myinv = sender.inventory;
	} else {
		return -2; // MIC.Invalid
	}
	if (!myinv) return -2;
	let item = myinv.removeItemByRef(resref, flags, count).item;
	if (!item) {
		const gameData = runtime.gameData ?? runtime.matching?.game?.services?.gameData;
		if (!gameData) {
			runtime.log?.("warning", `MoveItemCore: game data unavailable while searching ${resref}`);
			return 0; // MIC.NoItem
		}
		const itemTypeChecker = myinv.svc?.().checkItemType ?? runtime.checkItemType ?? checkItemType;
		item = new CREItem();
		if (!getItemContainer(item, myinv, resref, count <= 0 ? 1 : count, gameData, itemTypeChecker)) {
			runtime.log?.("warning", `MoveItemCore: no ${resref} found in inventory or carried bags`); // port addition: upstream returns MIC.NoItem silently
			return 0; // MIC.NoItem
		}
	}
	item.Flags |= setflag;
	let targetActor = asActor(target);
	if (target.Type === ST_ACTOR) {
		if (targetActor?.getBase(IE.IE_EA) === IE.EA_FAMILIAR) {
			targetActor = runtime.matching.game?.findPC(1);
		}
		myinv = targetActor?.inventory;
		if (targetActor?.InParty) gotitem = true;
	} else if (target.Type === ST_CONTAINER) {
		myinv = target.inventory;
	} else {
		myinv = null;
	}
	if (lostitem && !gotitem) runtime.displayMsgCentered?.(HCStrings.LostItem);
	if (!myinv) return 1; // MIC.GotItem (actually lost, not gained)
	if (myinv.addSlotItem(item, SLOT_ONLYINVENTORY) !== ASI.SUCCESS) {
		map?.addItemToLocation(target.Pos, item); // drop at feet
		if (gotitem && targetActor?.InParty) {
			targetActor.verbalConstant?.(Verbal.InventoryFull, 1, 0);
			runtime.displayMsgCentered?.(HCStrings.InventoryFullItemDrop);
		}
		return -1; // MIC.Full
	}
	if (gotitem && !lostitem) runtime.displayMsgCentered?.(HCStrings.GotItem);
	return 1; // MIC.GotItem
}

/** TransformItemCore (GSUtils.cpp:351–367) — verified: scan slots, match resref0,
 * setSlotItemRes(resref1, charges), onlyone break. Pinned by transform-item.test.js. */
export function transformItemCore(actor, action, onlyone) {
	let i = actor.inventory.getSlotCount();
	while (i--) {
		const item = actor.inventory.getSlotItem(i);
		if (!item) continue;
		if (!resRefEquals(item.ItemResRef, action.resref0Parameter)) continue;
		actor.inventory.setSlotItemRes(
			action.resref1Parameter,
			i,
			action.int0Parameter,
			action.int1Parameter,
			action.int2Parameter,
		);
		if (onlyone) break;
	}
}

/** JoinParty (Actions.cpp:3097–3141) — verified: same-area guard, been-in-party flag,
 * EA_PC, DPLAYER scripts, pdialog join file (ToB variant), JP_JOIN/JP_OVERRIDE.
 * Pinned by join-party.test.js. */
export function joinPartyCore(sender, action, runtime) {
	const act = asActor(sender);
	if (!act) return;
	const game = runtime.matching.game;
	if (!game) return;
	// same area, else Dynaheir joins when Minsc does but she's elsewhere
	if (act.getCurrentArea() !== game.getCurrentArea()) return;
	act.setMCFlag(IE.MC_BEENINPARTY, BitOp.OR); // SetBeenInPartyFlags
	act.setBase(IE.IE_EA, IE.EA_PC);
	if (runtime.hasFeature(GFFlags.HAS_DPLAYER)) {
		act.setScript("DEFAULT", AI_SCRIPT_LEVEL, true);
		act.setScript("", 5 /* SCR_RACE */, true);
		act.setScript("", 6 /* SCR_GENERAL */, true);
		act.setScript("DPLAYER2", 7 /* SCR_DEFAULT */, false);
	}
	const gameData = runtime.gameData ?? game.services?.gameData;
	const pdtable = gameData?.loadTable("pdialog");
	if (pdtable) {
		const scriptname = act.getScriptName();
		if (pdtable.getRowIndex(scriptname) !== TABLE_NPOS) {
			const resRef =
				game.expansion === 5 /* GAME_TOB */
					? pdtable.queryField(scriptname, "25JOIN_DIALOG_FILE")
					: pdtable.queryField(scriptname, "JOIN_DIALOG_FILE");
			act.setDialog(resRef);
		}
	}
	let flags = JP_JOIN;
	if (action.actionID > 19) flags |= JP_OVERRIDE; // ugly way to distinguish JoinPartyOverride
	game.joinParty(act, flags);
}

/** ChangeAnimationCore (GSUtils.cpp:982–1000) — verified: HP copy, orientation,
 * destroySelf + addActor replacement, position with effect size, spsmpuff VVC.
 * Pinned by change-animation.test.js. */
export function changeAnimationCore(src, replacement, effect, runtime) {
	const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
	const tar = gameData?.getCreature(replacement);
	if (!tar) {
		runtime.log?.("warning", `ChangeAnimation: creature ${replacement} not found`);
		return;
	}
	const map = src.getCurrentArea();
	const pos = src.Pos;
	// copy the HP, to avoid things like magically-healing trolls
	tar.BaseStats[IE.IE_HITPOINTS] = src.BaseStats[IE.IE_HITPOINTS];
	tar.setOrientation(src.getOrientation(), false);
	src.destroySelf();
	// can't SetPosition while the old actor is taking the spot
	map?.addActor(tar, true);
	tar.setPosition(pos, true, new Size(8 * effect, 8 * effect));
	if (effect) createVisualEffectCorePoint(tar, tar.Pos, "spsmpuff", 1, runtime); // point overload
}

/** GetItemDistance (GSUtils.cpp:2050–2067) — verified, unit-tested: cache item released before return. */
export function getItemDistance(itemres, header, angle, runtime) {
	const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
	const itm = gameData?.getItem(itemres);
	if (!itm) {
		runtime.log?.("warning", `Item ${itemres} not found`);
		return 0;
	}
	const dist = itm.getCastingDistance(header);
	gameData.freeItem(itm, itemres, false);
	// special return values (0x7fffffff = item needs no distance, targeting mode 3)
	if (dist > 0xff000000) return 0x7fffffff;
	return feet2Pixels(dist, angle);
}

/** ClickCore (GSUtils.cpp:263–292) — reviewed against upstream (matches; timer/gameControl are optional host seams). */
function clickCore(sender, me, speed, runtime) {
	const mp = me.Pos;
	const map = sender.getCurrentArea();
	if (!map) {
		sender.releaseCurrentAction();
		return;
	}
	const size = map.getTileMap()?.getMapSize();
	const r = new Region(0, 0, size?.w ?? 0, size?.h ?? 0);
	if (!r.pointInside(mp)) {
		sender.releaseCurrentAction();
		return;
	}
	const timer = runtime.timer;
	timer?.setMoveViewPort(mp, speed, true);
	timer?.doStep(0);
	if (timer?.viewportIsMoving()) {
		sender.addActionInFront(sender.getCurrentAction());
		sender.setWait(1);
		sender.releaseCurrentAction();
		return;
	}
	const gc = runtime.gameControl;
	gc?.onMouseDown(me, 0);
	gc?.onMouseUp(me, 0);
	sender.releaseCurrentAction();
}

/** Look up a registered action handler by name (for NIDSpecial synonyms). */
function lookupActionHandler(name) {
	return actionLinksBatch.find(([n]) => n === name)?.[1];
}

/** ToggleDoor (Actions.cpp:2612–2655) — verified (2026-11-20 sweep). */
function toggleDoor(sender, action, runtime) {
	const actor = asActor(sender);
	if (!actor) {
		sender.releaseCurrentAction();
		return;
	}
	actor.setModal(Modal.None);
	const door = actor.getCurrentArea()?.getDoorByGlobalID(action.int0Parameter);
	if (!door) {
		sender.releaseCurrentAction();
		return;
	}
	const { point: p, distance } = door.getClosestApproach(actor);
	const maxDist = runtime.maxOperatingDistance ?? 40;
	if (distance <= maxDist) {
		actor.setOrientationFromPoints(actor.Pos, p, false);
		if (!door.tryUnlock(actor)) {
			if (door.Flags & DOOR_LOCKEDINFOTEXT && door.LockedStrRef !== ieStrRef.INVALID) {
				// displaymsg->DisplayString(strref, LIGHTGREY, SOUND | SPEECH) (:2632): the message
				// window, not overhead text
				runtime.displaymsg?.displayStringRef(door.LockedStrRef, GUIColors.LIGHTGREY, 2 | 4);
			} else {
				runtime.displayMsgAtLocation?.(HCStrings.DoorLocked, door, actor);
			}
			door.addTrigger(new TriggerEntry(TRIGGER.failedtoopen, actor.getGlobalID()));
			// playsound unsuccessful opening of door
			runtime.playDefaultSound?.(door.isOpen() ? DS.DS_CLOSE_FAIL : DS.DS_OPEN_FAIL);
			sender.releaseCurrentAction();
			return; // don't open door
		}
		// trap scripts are triggered by SetDoorOpen
		door.setDoorOpen(!door.isOpen(), true, actor.getGlobalID());
	} else {
		// ToggleDoor passes the closest-approach Point → the Point overload
		// (Actions.cpp:2648 MoveNearerTo(Sender, *p, …); GSUtils.cpp:1650).
		moveNearerToPoint(sender, p, maxDist, 0, runtime);
		return;
	}
	sender.setWait(1);
	sender.releaseCurrentAction();
}

/** PlaySequenceCore (GSUtils.cpp:294–349) — verified: target/animation arm, AWAKE↔EMERGE
 * swap, stance set, then the blocking-duration tail (:338–349). */
function playSequenceCore(sender, action, value, runtime) {
	let tar;
	if (action.objects[1]) {
		tar = runtime.matching.getScriptableFromObject(sender, action);
		if (!tar) {
			// could be an animation
			const anim = sender.getCurrentArea()?.getAnimation(action.objects[1].objectNameVar);
			if (anim) {
				anim.sequence = value;
				anim.frame = 0;
				anim.animation.length = 0;
				anim.initAnimation();
			}
			return;
		}
	} else {
		tar = sender;
	}
	const actor = asActor(tar);
	if (!actor) return;
	// WTF: AWAKE and EMERGE are reversed in iwd2
	let v = value;
	if (v === IE_ANI.AWAKE) v = IE_ANI.EMERGE;
	else if (v === IE_ANI.EMERGE) v = IE_ANI.AWAKE;
	// plays out the sequence once and stops; does not reset the stance back
	actor.setStance(v);
	// pst keeps the action non-blocking (ONE_BYTE_ANIMID, GSUtils.cpp:338)
	if (runtime.hasFeature(GFFlags.ONE_BYTE_ANIMID)) return;
	// give some time for 1 cycle of the new stance animation to play out (:342–349)
	const ca = actor.getAnims?.();
	const face = actor.getOrientation();
	const stanceAnim = ca?.getAnimation(v, face)?.[0] ?? null;
	if (!stanceAnim) {
		// port addition (rule 12): upstream would deref at(0) unconditionally
		runtime.log?.("warning", `PlaySequence: stance animation ${v} missing for ${actor.Name}`);
		return;
	}
	const duration = Math.trunc(
		(stanceAnim.getFrameCount() * runtime.timeStruct.defaultTicksPerSec) / stanceAnim.fps,
	);
	actor.setWait(duration);
}

/** AmbientActivateCore (GSUtils.cpp:2130–2152) — verified (2026-11-20 sweep). */
function ambientActivateCore(sender, action, flag, runtime) {
	const map = sender.getCurrentArea();
	let anim = map?.getAnimation(action.variable0Parameter);
	if (!anim) anim = map?.getAnimation(action.objects[1]?.objectNameVar);
	if (!anim) {
		// iwd2 expects this behaviour in ar6001 by (de)activating sound_portal
		const ambientmgr = runtime.ambientManager;
		if (flag) ambientmgr?.activate(action.objects[1]?.objectName);
		else ambientmgr?.deactivate(action.objects[1]?.objectName);
		return;
	}
	const op = flag ? BitOp.OR : BitOp.NAND;
	anim.flags = setBits(anim.flags, AreaAnimationFlags.Active, op);
	for (let i = 0; i < anim.animation.length; ++i) {
		anim.animation[i].flags = setBits(anim.animation[i].flags, AnimationFlags.Active, op);
	}
}

/** SetupWishCore (GSUtils.cpp:2070–2127) — verified (2026-11-20 sweep). */
function setupWishCore(sender, column, picks, runtime) {
	// in the original, picks was at first the number of wish choices, then hard coded to 5
	let n = picks;
	if (n === 1) n = 5;
	const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
	const tm = gameData?.loadTable("wish");
	if (!tm) return;
	const selects = new Array(n).fill(-1);
	const count = tm.getRowCount();
	// SetupWishObject passes WIS instead of a column; cut the 1-25 range into four pieces
	const cols = tm.getColumnCount();
	let col = column;
	if (col > cols) {
		col = Math.trunc((col - 1) / 6);
		if (col === 4) col = runtime.rand(0, 3);
	}
	for (let i = 0; i < 99; i++) {
		const varname = `wishpower${String(i).padStart(2, "0")}`;
		if (runtime.variables.checkVariable(sender, varname, "GLOBAL")) {
			runtime.variables.setVariable(sender, varname, 0, "GLOBAL");
		}
	}
	if (count < n) {
		for (let i = 0; i < count; i++) selects[i] = i;
	} else {
		for (let i = 0; i < n; i++) {
			selects[i] = runtime.rand(0, count - 1);
			let j = 0;
			while (j < i) {
				if (selects[i] === selects[j]) {
					selects[i]++;
					j = 0; // retry from the start
					continue;
				}
				j++;
			}
		}
	}
	for (let i = 0; i < n; i++) {
		if (selects[i] < 0) continue;
		const cell = tm.queryField(selects[i], col - 1);
		if (cell === "*") continue;
		const spnum = parseInt(cell, 10) || 0; // atoi: non-numeric is 0, not NaN
		const varname = `wishpower${String(spnum).padStart(2, "0")}`;
		runtime.variables.setVariable(sender, varname, 1, "GLOBAL");
	}
}

export const actionLinksBatch = [
	["rest", (sender) => restActor(sender, true), AF_ALIVE],
	["restnospells", (sender) => restActor(sender, false), 0],
	[
		"restparty",
		(sender, action, runtime) =>
			restParty(sender, runtime, action.int0Parameter, action.int1Parameter),
		0,
	],
	[
		"restpartyex",
		(sender, action, runtime) => {
			const fee = action.int0Parameter;
			restParty(
				sender,
				runtime,
				fee ? 1 : action.int2Parameter ? -1 : 0,
				action.int1Parameter + 1,
				fee,
			);
		},
		0,
	],
	["restuntilhealed", (sender, _action, runtime) => restParty(sender, runtime, 0, 0), 0],

	["spawnptactivate", (sender, action) => setSpawnPoint(sender, action, 1), 0],
	["spawnptdeactivate", (sender, action) => setSpawnPoint(sender, action, 0), 0],
	["spawnptspawn", (sender, action) => setSpawnPoint(sender, action, 1, true), 0],
	...[
		["runawayfrom", FLEE.LeaveArea],
		["runawayfromex", FLEE.LeaveArea],
		["runawayfromnointerrupt", FLEE.NoInterrupt | FLEE.LeaveArea],
		["runawayfromnoleavearea", 0],
		["runawayfromnointerruptnoleavearea", FLEE.NoInterrupt],
		["runawayfrompoint", FLEE.LeaveArea | FLEE.UsePoint],
	].map(([name, flags]) => [
		name,
		(sender, action, runtime) => flee(sender, action, runtime, flags),
		AF_BLOCKING | AF_ALIVE,
	]),
	[
		"randomwalk",
		(sender, _action, runtime) => randomWalk(sender, runtime, false),
		AF_BLOCKING | AF_ALIVE,
	],
	[
		"randomwalktime",
		(sender, _action, runtime) => randomWalk(sender, runtime, false),
		AF_BLOCKING | AF_ALIVE,
	],
	[
		"randomrun",
		(sender, _action, runtime) => randomWalk(sender, runtime, true),
		AF_BLOCKING | AF_ALIVE,
	],
	["randomwalkcontinuous", randomWalkContinuous, AF_BLOCKING | AF_ALIVE],
	["randomwalkcontinuoustime", randomWalkContinuous, AF_BLOCKING | AF_ALIVE],
	["randomturn", randomTurn, AF_BLOCKING],
	["randomfly", randomFly, AF_BLOCKING | AF_ALIVE],
	[
		"addwaypoint",
		(sender, action) => {
			asActor(sender)?.addWayPoint(action.pointParameter);
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	// TimedMoveToPoint (Actions.cpp:1275–1311).
	[
		"timedmovetopoint",
		(sender, action) => {
			const actor = asActor(sender);
			if (actor) {
				const point = action.pointParameter;
				if (action.int0Parameter <= 0) {
					if (!actor.Pos.equals(point)) actor.setPosition(point, true);
				} else {
					if (!actor.inMove() || !actor.Destination.equals(point))
						actor.walkTo(point, 0, action.int1Parameter);
					if (!actor.inMove()) actor.clearPath(true);
					else {
						const next = paramCopyNoOverride(action);
						next.int0Parameter--;
						actor.addActionInFront(next);
						actor.setWait(1);
					}
				}
			}
			sender.releaseCurrentAction();
		},
		AF_BLOCKING | AF_ALIVE,
	],
	[
		"movetopoint",
		(sender, action) => moveToPoint(sender, action, action.int0Parameter, true),
		AF_BLOCKING | AF_ALIVE,
	],
	[
		"movetopointnointerrupt",
		(sender, action) => moveToPoint(sender, action, IF.NOINT),
		AF_BLOCKING | AF_ALIVE,
	],
	[
		"movetopointnorecticle",
		(sender, action) => moveToPoint(sender, action, IF.NORETICLE),
		AF_BLOCKING | AF_ALIVE,
	],
	["runtopoint", (sender, action) => moveToPoint(sender, action, IF.RUNNING), AF_BLOCKING],
	[
		"runtopointnorecticle",
		(sender, action) => moveToPoint(sender, action, IF.RUNNING | IF.NORETICLE),
		AF_BLOCKING | AF_ALIVE,
	],
	// DisplayString (Actions.cpp:1750–1765)
	[
		"displaystring",
		(sender, action, runtime) => {
			const target = displayTarget(sender, action, runtime);
			let flags = DSF.CONSOLE;
			if (sender.Type !== ST_ACTOR) flags |= DSF.AREA;
			runtime.displayString(target, action.int0Parameter, flags);
		},
		0,
	],
	// DisplayStringHead (Actions.cpp:1656–1671) — float message over the target.
	[
		"displaystringhead",
		(sender, action, runtime) => {
			const target = displayTarget(sender, action, runtime);
			let flags = DSF.HEAD | DSF.SPEECH;
			let strRef = action.int0Parameter;
			if (runtime.hasFeature(GFFlags.ONSCREEN_TEXT) && strRef > 1000000) {
				flags |= DSF.APPEND; // force append so several messages can queue
				strRef -= 1000000;
			}
			runtime.displayString(target, strRef, flags);
		},
		0,
	],
	// DisplayStringNoName (Actions.cpp:1624–1637)
	[
		"displaystringnoname",
		(sender, action, runtime) => {
			const target = displayTarget(sender, action, runtime);
			const flags =
				sender.Type === ST_ACTOR ? DSF.CONSOLE | DSF.NONAME : DSF.AREA | DSF.CONSOLE | DSF.NONAME;
			runtime.displayString(target, action.int0Parameter, flags);
		},
		0,
	],
	// DisplayStringNoNameHead (Actions.cpp:1639–1648)
	[
		"displaystringnonamehead",
		(sender, action, runtime) => {
			const target = displayTarget(sender, action, runtime);
			runtime.displayString(target, action.int0Parameter, DSF.HEAD | DSF.CONSOLE | DSF.NONAME);
		},
		0,
	],
	// DisplayMessage (Actions.cpp:1650–1653) — console message on the sender.
	[
		"displaymessage",
		(sender, action, runtime) => {
			runtime.displayString(sender, action.int0Parameter, DSF.CONSOLE | DSF.NONAME);
		},
		0,
	],
	// DisplayStringWait (Actions.cpp:1767–1788) — DisplayStringHead, but blocking.
	[
		"displaystringwait",
		(sender, action, runtime) => {
			const gt = (runtime.matching.game?.gameTime ?? sender.svc().getGameTime()) >>> 0;
			if (sender.CurrentActionState) {
				// The speech wait lands asynchronously (resolveSpeech); once set, honor
				// the audio length from the action start instead of the round fallback.
				const wait = sender.getWait();
				const deadline =
					wait > 0 ? (action.int1Parameter >>> 0) + wait : action.int2Parameter >>> 0;
				if (gt >= deadline) sender.releaseCurrentAction();
				return;
			}
			const target = displayTarget(sender, action, runtime);
			const flags = DSF.CONSOLE | DSF.WAIT | DSF.SPEECH | DSF.HEAD;
			runtime.displayString(target, action.int0Parameter, flags);
			// GSUtils.cpp:524–557 — play the voice and set the wait from its length.
			runtime.resolveSpeech?.(target, action.int0Parameter, flags);
			sender.CurrentActionState = 1;
			// int1Parameter stores the start tick; int2Parameter the provisional deadline
			// (one round so strings without audio still have time to display).
			action.int1Parameter = gt;
			const waitCounter = target.getWait();
			action.int2Parameter = gt + (waitCounter > 0 ? waitCounter : runtime.timeStruct.round_size);
		},
		AF_BLOCKING,
	],
	// Face (Actions.cpp:1800–1819) — -1 means a random facing.
	[
		"face",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			if (action.int0Parameter === -1) actor.setOrientation(randomOrientation(), false);
			else actor.setOrientation(clampToOrientation(action.int0Parameter), false);
			// PST cutscene visibility hack (1500cs14), Actions.cpp:1812–1816.
			if (runtime.inCutSceneMode?.())
				actor.getCurrentArea()?.exploreMapChunk?.(actor.SMPos, 10, true);
			actor.setWait(1);
			sender.releaseCurrentAction();
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// FaceObject (Actions.cpp:1821–1838)
	[
		"faceobject",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			const target = runtime.matching.getScriptableFromObject(sender, action);
			if (!target) {
				sender.releaseCurrentAction();
				return;
			}
			actor.setOrientationFromPoints(actor.Pos, target.Pos, false);
			actor.setWait(1);
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	// ForceFacing (Actions.cpp:1789–1798) — orient the TARGET, release only on failure.
	[
		"forcefacing",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			actor.setOrientation(clampToOrientation(action.int0Parameter), false);
		},
		0,
	],
	// IncrementGlobal (Actions.cpp:3428–3433)
	[
		"incrementglobal",
		(sender, action, { variables }) => {
			const value = variables.checkVariable(sender, action.string0Parameter);
			variables.setVariable(sender, action.string0Parameter, (value ?? 0) + action.int0Parameter);
		},
		AF_MERGESTRINGS,
	],
	// GlobalSubGlobal (Actions.cpp:3450–3458)
	[
		"globalsubglobal",
		(sender, action, { variables }) => {
			const value1 = variables.checkVariable(sender, action.string0Parameter);
			const value2 = variables.checkVariable(sender, action.string1Parameter);
			variables.setVariable(sender, action.string0Parameter, (value1 ?? 0) - (value2 ?? 0));
		},
		AF_MERGESTRINGS,
	],
	// Explore, UndoExplore and ExploreMapChunk (Actions.cpp:5406–5426).
	["explore", (sender) => sender.getCurrentArea()?.fillExplored(true), 0],
	["undoexplore", (sender) => sender.getCurrentArea()?.fillExplored(false), 0],
	[
		"exploremapchunk",
		(sender, action) =>
			sender
				.getCurrentArea()
				?.exploreMapChunk(new SearchmapPoint(action.pointParameter), action.int1Parameter, false),
		0,
	],
	// SetVisualRange (Actions.cpp:3780–3799) — 0 resets to the voodoo default.
	[
		"setvisualrange",
		(sender, action) => {
			const actor = asActor(sender);
			if (!actor) return;
			let range = action.int0Parameter;
			if (range === 0) range = Scriptable.VOODOO_VISUAL_RANGE;
			actor.setBase(IE.IE_VISUALRANGE, range);
			if (actor.getStat(IE.IE_EA) < IE.EA_EVILCUTOFF) actor.setBase(IE.IE_EXPLORE, 1);
			// Ensure the fog update happens this tick (Actions.cpp:3796–3799).
			sender.getCurrentArea()?.updateFog?.();
		},
		0,
	],
	// PlaySound (Actions.cpp:1933–1944) — int0 selects speech vs spatial sound.
	[
		"playsound",
		(sender, action, runtime) => {
			runtime.playSound(sender, action.string0Parameter, action.int0Parameter);
		},
		0,
	],
	// EE-only actions GemRB leaves as TODO stubs (Actions.cpp:7884–7890,7947–7952: no function is
	// bound, so its action table logs "Couldn't assign function"). We bind them so EE area/script
	// loading is warning-free (documented deviation). FollowPath() is an unused EE id (37).
	["followpath", () => {}, 0],
	// IESDP: ContinueGame clears the "Last Save" in baldur.lua — host/menu state, nothing in-engine.
	["continuegame", () => {}, 0],
	// IESDP: DisableAI toggles creature scripts for the target; cutscene logic already
	// suppresses them, so there is no extra engine state to flip.
	["disableai", () => {}, 0],
	// No voice channel is modelled (audio is a host seam): the channel is always ready.
	["waitforvoicechannel", () => {}, 0],
	// PlaySoundThroughVoice(S:Sound*) — through the speaker's voice channel = speech playback.
	[
		"playsoundthroughvoice",
		(sender, action, runtime) => {
			runtime.playSound(sender, action.string0Parameter, 1);
		},
		0,
	],
	// SetFaction / SetTeam / SetHP (Actions.cpp:438,501,452) — objects[1] or self.
	[
		"setfaction",
		(sender, action, runtime) => {
			statTarget(sender, action, runtime)?.setBase(IE.IE_FACTION, action.int0Parameter);
		},
		0,
	],
	[
		"setteam",
		(sender, action, runtime) => {
			statTarget(sender, action, runtime)?.setBase(IE.IE_TEAM, action.int0Parameter);
		},
		0,
	],
	[
		"sethp",
		(sender, action, runtime) => {
			statTarget(sender, action, runtime)?.setBase(IE.IE_HITPOINTS, action.int0Parameter);
		},
		0,
	],
	// SetSavedLocation (Actions.cpp:981–998) — iwd2 (zero point) vs pst.
	[
		"setsavedlocation",
		(sender, action) => {
			const actor = asActor(sender);
			if (!actor) return;
			if (action.pointParameter.isZero()) {
				// iwd2: save the current position/facing
				actor.setBase(IE.IE_SAVEDXPOS, actor.Pos.x);
				actor.setBase(IE.IE_SAVEDYPOS, actor.Pos.y);
				actor.setBase(IE.IE_SAVEDFACE, actor.getOrientation());
				return;
			}
			// pst: save the given point + facing
			actor.setBase(IE.IE_SAVEDXPOS, action.pointParameter.x);
			actor.setBase(IE.IE_SAVEDYPOS, action.pointParameter.y);
			actor.setBase(IE.IE_SAVEDFACE, action.int0Parameter);
		},
		0,
	],
	// SetAreaScript (Actions.cpp:936–941) — resref rides string0Parameter.
	[
		"setareascript",
		(sender, action) => {
			const map = sender.getCurrentArea();
			if (!map) return;
			map.setScript(action.string0Parameter, action.int0Parameter, false);
		},
		0,
	],
	// SetMusic (Actions.cpp:1922–1930) — int0 is the song slot (<10).
	[
		"setmusic",
		(sender, action) => {
			if (action.int0Parameter >= 10) return;
			const map = sender.getCurrentArea();
			if (!map) return;
			if (!map.SongList) map.SongList = [];
			map.SongList[action.int0Parameter] = action.int1Parameter;
		},
		0,
	],
	// StartCutSceneMode / EndCutSceneMode (Actions.cpp:840–848).
	["startcutscenemode", (_sender, _action, runtime) => runtime.setCutSceneMode(true), 0],
	["endcutscenemode", (_sender, _action, runtime) => runtime.setCutSceneMode(false), 0],
	// GivePartyGold (Actions.cpp:2884–2898) — sender contributes up to its own gold.
	[
		"givepartygold",
		(sender, action, runtime) => {
			let gold = action.int0Parameter >>> 0;
			const act = asActor(sender);
			if (act) {
				const mygold = act.getStat(IE.IE_GOLD);
				gold >>>= 0; // ieDword gold: a negative variable caps at the actor's gold
				if (mygold >>> 0 < gold) gold = mygold;
				// will get saved, not adjusted
				act.setBase(IE.IE_GOLD, act.getBase(IE.IE_GOLD) - gold);
			}
			runtime.matching.game?.addGold(gold);
		},
		0,
	],
	// DestroyPartyGold (Actions.cpp:2900–2908).
	[
		"destroypartygold",
		(_sender, action, runtime) => {
			const game = runtime.matching.game;
			if (!game) return;
			let gold = game.partyGold;
			if (gold > action.int0Parameter) gold = action.int0Parameter;
			game.addGold(-gold);
		},
		0,
	],
	// TakePartyGold (Actions.cpp:2910–2921) — non-party sender receives the gold.
	[
		"takepartygold",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (!game) return;
			let gold = game.partyGold;
			if (gold > action.int0Parameter) gold = action.int0Parameter;
			game.addGold(-(gold | 0));
			const act = asActor(sender);
			// fixes PST limlim shop: party members don't receive the taken gold
			if (act && !act.InParty) act.setBase(IE.IE_GOLD, act.getBase(IE.IE_GOLD) + gold);
		},
		0,
	],
	// SetToken (Actions.cpp:3278–3283) — strref text into a token (TLK via host seam).
	[
		"settoken",
		(_sender, action, runtime) => {
			runtime.tokenDictionary.set(action.string0Parameter, runtime.getString(action.int0Parameter));
		},
		0,
	],
	// SetTokenGlobal (Actions.cpp:3286–3290) — a numeric variable into a token.
	[
		"settokenglobal",
		(sender, action, runtime) => {
			const value = runtime.variables.checkVariable(sender, action.string0Parameter);
			runtime.tokenDictionary.set(action.string1Parameter, String(value ?? 0));
		},
		AF_MERGESTRINGS,
	],
	// SetTokenObject (Actions.cpp:3292–3302) — the target's short name into a token.
	[
		"settokenobject",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			runtime.tokenDictionary.set(action.string0Parameter, actor.getShortName());
		},
		0,
	],
	// Simple stat-change actions (Actions.cpp:211–540) — SetBase on the target.
	...[
		["changeenemyally", IE.IE_EA],
		["changeallegiance", IE.IE_EA], // alias of ChangeEnemyAlly
		["changegeneral", IE.IE_GENERAL],
		["changerace", IE.IE_RACE],
		["changeclass", IE.IE_CLASS],
		["changespecifics", IE.IE_SPECIFIC],
		["changegender", IE.IE_SEX],
		["changealignment", IE.IE_ALIGNMENT],
		["setfaction", IE.IE_FACTION],
		["changefaction", IE.IE_FACTION], // pst alias
		["setteam", IE.IE_TEAM],
		["changeteam", IE.IE_TEAM], // pst alias
		["sethp", IE.IE_HITPOINTS],
	].map(([name, stat]) => [
		name,
		(sender, action, runtime) => {
			const actor = statTarget(sender, action, runtime);
			if (actor) actor.setBase(stat, action.int0Parameter);
		},
		0,
	]),
	// SetTeamBit (Actions.cpp:517–535) — set or clear team bits.
	[
		"setteambit",
		(sender, action, runtime) => {
			const actor = statTarget(sender, action, runtime);
			if (!actor) return;
			const team = actor.getStat(IE.IE_TEAM);
			actor.setBase(
				IE.IE_TEAM,
				action.int1Parameter ? team | action.int0Parameter : team & ~action.int0Parameter,
			);
		},
		0,
	],
	// ChangeStat (Actions.cpp:371–392) — OverrideStatsIDS + optional additive.
	[
		"changestat",
		(sender, action, runtime) => {
			const actor = statTarget(sender, action, runtime);
			if (!actor) return;
			let value = action.int1Parameter;
			if (action.flags & ACF_PRECOMPILED) value = overrideStatsIDS(value, runtime.hasFeature);
			if (action.int2Parameter === 1) value += actor.getBase(action.int0Parameter);
			actor.setBase(action.int0Parameter, value);
		},
		0,
	],
	// ChangeStatGlobal (Actions.cpp:394–408) — value from a variable.
	[
		"changestatglobal",
		(sender, action, runtime) => {
			const actor = statTarget(sender, action, runtime);
			if (!actor) return;
			let value =
				runtime.variables.checkVariable(sender, action.string0Parameter, action.string1Parameter) ??
				0;
			if (action.int1Parameter === 1) value += actor.getBase(action.int0Parameter);
			actor.setBase(action.int0Parameter, value);
		},
		0,
	],
	// SetHPPercent (Actions.cpp:466–483) — int1: percent of current, else of max.
	[
		"sethppercent",
		(sender, action, runtime) => {
			const actor = statTarget(sender, action, runtime);
			if (!actor) return;
			if (action.int1Parameter) {
				actor.newBase(IE.IE_HITPOINTS, action.int0Parameter, MOD_TYPE.PERCENT);
			} else {
				actor.newBase(
					IE.IE_HITPOINTS,
					Math.trunc((actor.getStat(IE.IE_MAXHITPOINTS) * action.int0Parameter) / 100),
					MOD_TYPE.ABSOLUTE,
				);
			}
		},
		0,
	],
	// AddHP (Actions.cpp:485–498).
	[
		"addhp",
		(sender, action, runtime) => {
			const actor = statTarget(sender, action, runtime);
			if (actor) actor.newBase(IE.IE_HITPOINTS, action.int0Parameter, MOD_TYPE.ADDITIVE);
		},
		0,
	],
	// AddFeat (Actions.cpp:6977–6993) — verified (2026-11-20 sweep):
	[
		"addfeat",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			let value = action.int1Parameter;
			if (!value) value = 1; // default is increase by 1
			const feat = action.int0Parameter;
			value += actor.getFeat(feat);
			actor.setFeatValue(feat, value); // SetFeatValue handles edges
		},
		0,
	],
	// AddKit (Actions.cpp:7033–7045) — verified (2026-11-20 sweep):
	[
		"addkit",
		(sender, action) => {
			const scr = asActor(sender);
			if (!scr) return;
			scr.applyKit(true); // remove previous kit stuff
			scr.setBase(IE.IE_KIT, action.int0Parameter);
			scr.applyKit(false); // adds the current level abilities
		},
		0,
	],
	// AddGlobals (Actions.cpp:3410–3415) — verified (2026-11-20 sweep):
	[
		"addglobals",
		(sender, action, runtime) => {
			const v1 = runtime.variables.checkVariable(sender, action.string0Parameter, "GLOBAL") ?? 0;
			const v2 = runtime.variables.checkVariable(sender, action.string1Parameter, "GLOBAL") ?? 0;
			runtime.variables.setVariable(sender, action.string0Parameter, v1 + v2, "GLOBAL");
		},
		0,
	],
	// AdvanceTime (Actions.cpp:5496–5500) — verified (2026-11-20 sweep):
	[
		"advancetime",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			game?.advanceTime?.(action.int0Parameter * (game?.time?.defaultTicksPerSec ?? 15));
			game?.resetPartyCommentTimes?.();
		},
		0,
	],
	// Ally (Actions.cpp:885–894) — verified (2026-11-20 sweep):
	[
		"ally",
		(sender) => {
			const actor = asActor(sender);
			if (!actor || actor.getBase(IE.IE_EA) === IE.EA_FAMILIAR) return;
			const charm = actor.fxqueue.svc().resolveEffect({ name: "State:Charmed", opcode: -1 });
			actor.fxqueue.removeAllEffects(charm);
			actor.setBase(IE.IE_EA, IE.EA_ALLY);
		},
		0,
	],
	// Calm (Actions.cpp:5081–5091) — verified (2026-11-20 sweep):
	[
		"calm",
		(sender) => {
			const act = asActor(sender);
			if (!act) return;
			const ref = act.fxqueue.svc().resolveEffect({ name: "Cure:Berserk", opcode: -1 });
			const fx = act.fxqueue.createEffect(ref, 0, 0, FX_DURATION.INSTANT_PERMANENT);
			if (fx) act.services.applyEffect?.(fx, act, sender);
		},
		0,
	],
	// BattleSong (Actions.cpp:6015–6022) — verified (2026-11-20 sweep):
	["battlesong", (sender) => asActor(sender)?.setModal(Modal.BattleSong), AF_ALIVE],
	// FindTraps (Actions.cpp:6024–6031) — verified (2026-11-20 sweep):
	["findtraps", (sender) => asActor(sender)?.setModal(Modal.DetectTraps), 0],
	// Hide (Actions.cpp:6033–6043) — reviewed against upstream (body matches).
	[
		"hide",
		(sender) => {
			const actor = asActor(sender);
			if (!actor) return;
			if (actor.tryToHide()) actor.setModal(Modal.Stealth);
		},
		0,
	],
	// AddAreaFlag (Actions.cpp:66–70) — verified (2026-11-20 sweep):
	[
		"addareaflag",
		(sender, action) => {
			const map = sender.getCurrentArea();
			if (map) map.AreaFlags |= action.int0Parameter;
		},
		0,
	],
	// RemoveAreaFlag (Actions.cpp:72–76) — verified (2026-11-20 sweep):
	[
		"removeareaflag",
		(sender, action) => {
			const map = sender.getCurrentArea();
			if (map) map.AreaFlags &= ~action.int0Parameter;
		},
		0,
	],
	// AddAreaType (Actions.cpp:86–90) — verified (2026-11-20 sweep):
	[
		"addareatype",
		(sender, action) => {
			const map = sender.getCurrentArea();
			if (map) map.AreaType |= action.int0Parameter; // MapEnv cast
		},
		0,
	],
	// RemoveAreaType (Actions.cpp:92–96) — verified (2026-11-20 sweep):
	[
		"removeareatype",
		(sender, action) => {
			const map = sender.getCurrentArea();
			if (map) map.AreaType &= ~action.int0Parameter;
		},
		0,
	],
	// AddSuperKit (Actions.cpp:7047–7056) — doesn't remove old kit; verified (2026-11-20 sweep):
	[
		"addsuperkit",
		(sender, action) => {
			const scr = asActor(sender);
			if (!scr) return;
			scr.setBase(IE.IE_KIT, action.int0Parameter);
			scr.applyKit(false);
		},
		0,
	],
	// BitClear (Actions.cpp:3543–3549) — verified (2026-11-20 sweep):
	[
		"bitclear",
		(sender, action, runtime) => {
			const v = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			runtime.variables.setVariable(sender, action.string0Parameter, v & ~action.int0Parameter);
		},
		AF_MERGESTRINGS,
	],
	// BitSet → GlobalBOr (GameScript.cpp:538) — verified (2026-11-20 sweep):
	[
		"bitset",
		(sender, action, runtime) => {
			const v = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			runtime.variables.setVariable(sender, action.string0Parameter, v | action.int0Parameter);
		},
		AF_MERGESTRINGS,
	],
	// GlobalShL (Actions.cpp:3551–3562) — verified (2026-11-20 sweep):
	[
		"globalshl",
		(sender, action, runtime) => {
			let v = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			const n = action.int0Parameter >>> 0; // ieDword value2: a negative count is > 31
			v = n > 31 ? 0 : v << n;
			runtime.variables.setVariable(sender, action.string0Parameter, v);
		},
		AF_MERGESTRINGS,
	],
	// ApplyDamage (Actions.cpp:4943–4958) — reviewed against upstream (body matches).
	[
		"applydamage",
		(sender, action, runtime) => {
			const damagee = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!damagee) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const damager = asActor(sender) ?? damagee;
			damagee.damage(action.int0Parameter, action.int1Parameter >> 16, damager);
		},
		0,
	],
	// SetAreaRestFlag → AllowAreaResting (Actions.cpp:55–64) — verified (2026-11-20 sweep):
	[
		"allowarearesting",
		(sender, action) => {
			const map = sender.getCurrentArea();
			if (!map) return;
			if (action.int0Parameter)
				map.AreaType |= 0x80; // AT_CAN_REST_INDOORS (Map.h:76)
			else map.AreaType &= ~0x80;
		},
		0,
	],
	// GlobalAddGlobal (Actions.cpp:3418–3425) — verified (2026-11-20 sweep):
	[
		"globaladdglobal",
		(sender, action, runtime) => {
			const v1 = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			const v2 = runtime.variables.checkVariable(sender, action.string1Parameter) ?? 0;
			runtime.variables.setVariable(sender, action.string0Parameter, v1 + v2);
		},
		AF_MERGESTRINGS,
	],
	// DayNight (Actions.cpp:5505–5513) — reviewed against upstream (body matches).
	[
		"daynight",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (!game) return;
			const hourSize = game.time.hour_size;
			const daySize = game.time.day_size ?? 24 * hourSize;
			let delta = action.int0Parameter * hourSize - (game.gameTime % daySize);
			if (delta < 0) delta += daySize;
			game.advanceTime(delta, false);
		},
		0,
	],
	// AddXPWorth (Actions.cpp:2976–2986) — verified (2026-11-20 sweep):
	[
		"addxpworth",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const xp = actor.getStat(IE.IE_XPVALUE);
			if (action.int0Parameter) actor.setBase(IE.IE_XPVALUE, 0);
			runtime.matching.game?.shareXP(xp, 1 /* SX_DIVIDE */);
			runtime.playDefaultSound?.(31 /* DS_GOTXP */);
		},
		0,
	],
	// AddExperienceParty (Actions.cpp:2988–2992) — reviewed against upstream (body matches).
	[
		"addexperienceparty",
		(sender, action, runtime) => {
			runtime.matching.game?.shareXP(action.int0Parameter, 1 /* SX_DIVIDE */);
			runtime.playDefaultSound?.(31 /* DS_GOTXP */);
		},
		0,
	],
	// AddExperiencePartyCR (Actions.cpp:2995–2998) — verified (2026-11-20 sweep):
	[
		"addexperiencepartycr",
		(sender, action, runtime) => {
			runtime.matching.game?.shareXP(action.int0Parameter, 1 | 2 /* SX_DIVIDE | SX_CR */);
		},
		0,
	],
	// AddExperiencePartyGlobal (Actions.cpp:3000–3005) — verified (2026-11-20 sweep):
	[
		"addexperiencepartyglobal",
		(sender, action, runtime) => {
			const xp =
				runtime.variables.checkVariable(sender, action.string0Parameter, action.string1Parameter) ??
				0;
			runtime.matching.game?.shareXP(xp, 1 /* SX_DIVIDE */);
			runtime.playDefaultSound?.(31 /* DS_GOTXP */);
		},
		0,
	],
	// SetMoraleAI (Actions.cpp:3009–3015) — verified (2026-11-20 sweep):
	[
		"setmoraleai",
		(sender, action) => {
			const act = asActor(sender);
			if (act) act.setBase(IE.IE_MORALE, action.int0Parameter);
		},
		0,
	],
	// IncMoraleAI (Actions.cpp:3017–3024) — verified (2026-11-20 sweep):
	[
		"incmoraleai",
		(sender, action) => {
			const act = asActor(sender);
			if (act) act.setBase(IE.IE_MORALE, action.int0Parameter + act.getBase(IE.IE_MORALE));
		},
		0,
	],
	// MoraleSet (Actions.cpp:3027–3045) — verified (2026-11-20 sweep):
	[
		"moraleset",
		(sender, action, runtime) => {
			const act = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!act) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const oldMorale = act.getBase(IE.IE_MORALE);
			act.setBase(IE.IE_MORALE, action.int0Parameter);
			if (runtime.hasFeature(GFFlags.PST_STATE_FLAGS)) {
				// host GUI-script seam: CheckKarachUpgrade(globalID, moraleDelta, 0)
				runtime.guiScriptEngine?.runFunction?.("Game", "CheckKarachUpgrade", [
					act.getGlobalID(),
					act.getBase(IE.IE_MORALE) - oldMorale,
					0,
				]);
			}
		},
		0,
	],
	// MoraleInc (Actions.cpp:3047–3063) — verified (2026-11-20 sweep):
	[
		"moraleinc",
		(sender, action, runtime) => {
			const act = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!act) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			act.setBase(IE.IE_MORALE, act.getBase(IE.IE_MORALE) + action.int0Parameter);
			if (runtime.hasFeature(GFFlags.PST_STATE_FLAGS)) {
				runtime.guiScriptEngine?.runFunction?.("Game", "CheckKarachUpgrade", [
					act.getGlobalID(),
					action.int0Parameter,
					0,
				]);
			}
		},
		0,
	],
	// MoraleDec (Actions.cpp:3065–3081) — verified (2026-11-20 sweep):
	[
		"moraledec",
		(sender, action, runtime) => {
			const act = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!act) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			act.setBase(IE.IE_MORALE, act.getBase(IE.IE_MORALE) - action.int0Parameter);
			if (runtime.hasFeature(GFFlags.PST_STATE_FLAGS)) {
				runtime.guiScriptEngine?.runFunction?.("Game", "CheckKarachUpgrade", [
					act.getGlobalID(),
					-action.int0Parameter,
					0,
				]);
			}
		},
		0,
	],
	// ResetMorale (Actions.cpp:3084–3094) — verified (2026-11-20 sweep):
	[
		"resetmorale",
		(sender, action) => {
			const act = asActor(sender);
			if (!act) return;
			act.setBase(IE.IE_MORALEBREAK, 1);
			act.setBase(IE.IE_MORALE, action.int0Parameter ? 0 : 10);
		},
		0,
	],
	// Attack (Actions.cpp:5295–5316) — verified (2026-11-20 sweep):
	["attack", attackAction, AF_BLOCKING | AF_ALIVE],
	// Backstab → Attack (GameScript.cpp:530; actually hide+attack) — verified (2026-11-20 sweep):
	["backstab", attackAction, AF_BLOCKING | AF_ALIVE],
	// AttackNoSound (Actions.cpp:5251–5271) — verified (2026-11-20 sweep):
	[
		"attacknosound",
		(sender, action, runtime) => {
			if (sender.Type !== ST_ACTOR) {
				sender.releaseCurrentAction();
				return;
			}
			const tar = runtime.matching.getStoredActorFromObject(sender, action, GA.NO_DEAD);
			if (!tar || (tar.Type !== ST_ACTOR && tar.Type !== ST_DOOR && tar.Type !== ST_CONTAINER)) {
				sender.releaseCurrentAction();
				return;
			}
			if (sender.getInternalFlag() & IF.STOPATTACK) {
				sender.releaseCurrentAction();
				return;
			}
			attackCore(sender, tar, AC.NO_SOUND, runtime);
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// ApplySpell (Actions.cpp:6485–6505) — reviewed against upstream (point branch uses tar.Pos, not GetPositionFromScriptable's door TrapLaunch).
	[
		"applyspell",
		(sender, action, runtime) => {
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			const { ok, spellRes } = resolveSpellName(action, gameData);
			if (!ok) return;
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			if (tar.Type === ST_ACTOR) {
				runtime.applySpell?.(spellRes, tar, sender, action.int1Parameter);
			} else {
				// apply spell on point
				runtime.applySpellPoint?.(
					spellRes,
					tar.getCurrentArea(),
					tar.Pos,
					sender,
					action.int1Parameter,
				);
			}
		},
		AF_IWD2_OVERRIDE,
	],
	// ApplySpellPoint (Actions.cpp:6508–6516) — verified (2026-11-20 sweep):
	[
		"applyspellpoint",
		(sender, action, runtime) => {
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			const { ok, spellRes } = resolveSpellName(action, gameData);
			if (!ok) return;
			runtime.applySpellPoint?.(
				spellRes,
				sender.getCurrentArea(),
				action.pointParameter,
				sender,
				action.int1Parameter,
			);
		},
		0,
	],
	// GetStat (Actions.cpp:6519–6530, gemrb extension) — verified (2026-11-20 sweep):
	[
		"getstat",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			const value = actor ? actor.getStat(action.int0Parameter) : 0;
			runtime.variables.setVariable(sender, action.string0Parameter, value);
		},
		0,
	],
	// ApplyDamagePercent (Actions.cpp:4958–4975) — verified (2026-11-20 sweep):
	[
		"applydamagepercent",
		(sender, action, runtime) => {
			const damagee = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!damagee) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const damager = asActor(sender) ?? damagee;
			// percent calculated from current hp
			damagee.damage(
				Math.trunc((action.int0Parameter * damagee.Modified[IE.IE_HITPOINTS]) / 100),
				action.int1Parameter >> 16,
				damager,
			);
		},
		0,
	],
	// AttackOneRound (Actions.cpp:5197–5227) — reviewed against upstream (body matches).
	[
		"attackoneround",
		(sender, action, runtime) => {
			if (sender.Type !== ST_ACTOR) {
				sender.releaseCurrentAction();
				return;
			}
			const tar = runtime.matching.getStoredActorFromObject(sender, action, GA.NO_DEAD);
			if (!tar || (tar.Type !== ST_ACTOR && tar.Type !== ST_DOOR && tar.Type !== ST_CONTAINER)) {
				sender.releaseCurrentAction();
				return;
			}
			if (sender.getInternalFlag() & IF.STOPATTACK) {
				sender.releaseCurrentAction();
				return;
			}
			if (!sender.CurrentActionState) {
				sender.CurrentActionState = runtime.matching.game?.time?.round_size ?? 100;
			}
			attackCore(sender, tar, 0, runtime);
			if (sender.CurrentActionState <= 1) sender.releaseCurrentAction();
			else sender.CurrentActionState--;
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// AttackReevaluate (Actions.cpp:5340–5388) — reviewed against upstream (body matches).
	[
		"attackreevaluate",
		(sender, action, runtime) => {
			if (sender.Type !== ST_ACTOR) {
				sender.releaseCurrentAction();
				return;
			}
			const game = runtime.matching.game;
			if (sender.CurrentActionState) {
				// check if our target is still ok, otherwise reevaluate it
				const curTar = game?.getActorByGlobalID(sender.CurrentActionTarget);
				const curAct = asActor(curTar);
				if (
					!curTar ||
					(curAct && !curAct.validTarget(GA.NO_DEAD | GA.NO_UNSCHEDULED | GA.NO_HIDDEN))
				) {
					sender.CurrentActionTarget = 0; // grab the target object anew below
				}
			} else {
				sender.CurrentActionState = action.int0Parameter;
			}
			const tar = runtime.matching.getStoredActorFromObject(sender, action, GA.NO_DEAD);
			if (!tar || (tar.Type !== ST_ACTOR && tar.Type !== ST_DOOR && tar.Type !== ST_CONTAINER)) {
				sender.releaseCurrentAction();
				return;
			}
			if (sender.getInternalFlag() & IF.STOPATTACK) {
				sender.releaseCurrentAction();
				return;
			}
			// same target as before: don't play the war cry again
			let flags = 0;
			if (sender.objects.LastTargetPersistent === tar.getGlobalID()) flags = AC.NO_SOUND;
			attackCore(sender, tar, flags, runtime);
			action.int2Parameter = 1;
			// moving between areas: stop the normal flow
			if (sender.getInternalFlag() & IF.USEEXIT) return;
			sender.CurrentActionState--;
			if (sender.CurrentActionState <= 0) sender.releaseCurrentAction();
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// RunningAttack (Actions.cpp:5229–5249) — verified (2026-11-20 sweep):
	[
		"runningattack",
		(sender, action, runtime) => {
			if (sender.Type !== ST_ACTOR) {
				sender.releaseCurrentAction();
				return;
			}
			const tar = runtime.matching.getStoredActorFromObject(sender, action, GA.NO_DEAD);
			if (!tar || (tar.Type !== ST_ACTOR && tar.Type !== ST_DOOR && tar.Type !== ST_CONTAINER)) {
				sender.releaseCurrentAction();
				return;
			}
			if (sender.getInternalFlag() & IF.STOPATTACK) {
				sender.releaseCurrentAction();
				return;
			}
			attackCore(sender, tar, AC.RUNNING, runtime);
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// RunningAttackNoSound (Actions.cpp) — verified (2026-11-20 sweep):
	[
		"runningattacknosound",
		(sender, action, runtime) => {
			if (sender.Type !== ST_ACTOR) {
				sender.releaseCurrentAction();
				return;
			}
			const tar = runtime.matching.getStoredActorFromObject(sender, action, GA.NO_DEAD);
			if (!tar || (tar.Type !== ST_ACTOR && tar.Type !== ST_DOOR && tar.Type !== ST_CONTAINER)) {
				sender.releaseCurrentAction();
				return;
			}
			if (sender.getInternalFlag() & IF.STOPATTACK) {
				sender.releaseCurrentAction();
				return;
			}
			attackCore(sender, tar, AC.RUNNING | AC.NO_SOUND, runtime);
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// BashDoor (Actions.cpp:6594–6647) — verified (2026-11-20 sweep):
	[
		"bashdoor",
		(sender, action, runtime) => {
			const gc = runtime.gameControl;
			const actor = asActor(sender);
			if (!gc || !actor) {
				sender.releaseCurrentAction();
				return;
			}
			const target = runtime.matching.getScriptableFromObject(sender, action);
			if (!target) {
				sender.releaseCurrentAction();
				return;
			}
			let pos;
			let dist;
			if (target.Type === ST_DOOR) {
				const r = target.getClosestApproach(sender);
				pos = r.point;
				dist = r.distance;
			} else if (target.Type === ST_CONTAINER) {
				pos = target.Pos;
				dist = personalDistance(pos, sender);
			} else {
				sender.releaseCurrentAction();
				return;
			}
			const maxDist =
				runtime.maxOperatingDistance ?? (runtime.hasFeature(GFFlags.AREA_OVERRIDE) ? 120 : 40);
			if (dist > maxDist) {
				moveNearerToPoint(sender, pos, maxDist, 0, runtime);
				return;
			}
			// bashing makes the actor visible
			actor.cureInvisibility();
			gc.setTargetMode?.(2 /* TargetMode.Attack */);
			target.tryBashLock?.(actor);
			sender.releaseCurrentAction();
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// SetAreaFlags (Actions.cpp:78–84) — verified (2026-11-20 sweep):
	[
		"setareaflags",
		(sender, action) => {
			const map = sender.getCurrentArea();
			if (!map) return;
			const v = setBits(map.AreaFlags, action.int0Parameter, action.int1Parameter);
			if (v !== null) map.AreaFlags = v;
		},
		0,
	],
	// RemoveStoreItem (Actions.cpp:7811–7814) — verified (2026-11-20 sweep):
	[
		"removestoreitem",
		(sender, action, runtime) => {
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			removeStoreItem(
				action.resref0Parameter,
				action.resref1Parameter,
				gameData,
				action.int0Parameter,
				runtime.log,
			);
		},
		0,
	],
	// AddStoreItem (Actions.cpp:7816–7838) — reviewed against upstream (body matches).
	[
		"addstoreitem",
		(sender, action, runtime) => {
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			const store = gameData?.getStore(action.resref0Parameter);
			if (!store) return;
			const itm = new CREItem();
			if (!createItemCore(itm, action.resref1Parameter, 1, 0, 0, 0, itemCoreSvc(runtime))) return;
			itm.Flags |= action.int1Parameter;
			let n = action.int0Parameter;
			while (n--) store.addItem(itm); // AddItem handles stacking
			gameData.saveStore(store); // store changed, save it
		},
		0,
	],
	// AddMapnote (Actions.cpp:5185–5189) — verified (2026-11-20 sweep):
	[
		"addmapnote",
		(sender, action) => {
			const map = sender.getCurrentArea();
			if (!map) return;
			map.addMapNote(action.pointParameter, {
				strref: action.int0Parameter,
				color: Math.min(8, action.int1Parameter & 0xffff), // Clamp<ieWord>(c, 0, 8): ieWord first (Map.cpp:155)
				readonly: false,
			});
		},
		0,
	],
	// RemoveMapnote (Actions.cpp:5191–5195) — verified (2026-11-20 sweep):
	[
		"removemapnote",
		(sender, action) => {
			sender.getCurrentArea()?.removeMapNote(action.pointParameter);
		},
		0,
	],
	// AddSpecialAbility (Actions.cpp:5441–5450) — verified (2026-11-20 sweep):
	[
		"addspecialability",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) return;
			actor.learnSpell(
				action.resref0Parameter,
				action.int0Parameter | 2 | 8 /* LS_LEARN | LS_MEMO */,
			);
			runtime.setEventFlag?.(8 /* EF_ACTION */);
		},
		0,
	],
	// BanterBlockFlag (Actions.cpp:7701–7704) — verified (2026-11-20 sweep):
	[
		"banterblockflag",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			// Game.banterBlockFlag is what CheckPartyBanter reads (Game.cpp:2503); this wrote a
			// PascalCase field nothing read, so scripts could never block banter
			if (game) game.banterBlockFlag = action.int0Parameter;
		},
		0,
	],
	// BanterBlockTime (Actions.cpp:7706–7709) — verified (2026-11-20 sweep):
	[
		"banterblocktime",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (game) game.banterBlockTime = action.int0Parameter; // see BanterBlockFlag
		},
		0,
	],
	// ClearActions (Actions.cpp:3641–3659) — reviewed against upstream (body matches).
	[
		"clearactions",
		(sender, action, runtime) => {
			let tar = sender;
			if (action.objects[1]) {
				tar = runtime.matching.getScriptableFromObject(sender, action);
				if (!tar) return;
			}
			tar.stop(3);
			if (tar.Type === ST_ACTOR) tar.setModal(Modal.None);
		},
		0,
	],
	// ClearAllActions (Actions.cpp:3618–3639) — reviewed against upstream (body matches).
	[
		"clearallactions",
		(sender, action, runtime) => {
			const map = sender.getCurrentArea();
			if (!map) return;
			let i = map.getActorCount(true);
			while (i--) {
				const act = map.getActor(i, true);
				if (act && act !== sender && act.validTarget(GA.NO_DEAD)) {
					act.stop(3);
					act.setModal(Modal.None);
				}
			}
			// clear the game script if the sender is in a master area
			if (sender.Type !== ST_GLOBAL && map.masterArea) {
				runtime.matching.game?.stop?.();
			}
		},
		0,
	],
	// AddPartyExperience → AddExperienceParty synonym (Actions.cpp) — verified against the actionnames table (2026-11-20 sweep):
	[
		"addpartyexperience",
		(sender, action, runtime) => {
			runtime.matching.game?.shareXP(action.int0Parameter, 1 /* SX_DIVIDE */);
			runtime.playDefaultSound?.(31 /* DS_GOTXP */);
		},
		0,
	],
	// AddXPWorthOnce → AddXPWorth synonym (Actions.cpp) — verified against the actionnames table (2026-11-20 sweep):
	[
		"addxpworthonce",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const xp = actor.getStat(IE.IE_XPVALUE);
			if (action.int0Parameter) actor.setBase(IE.IE_XPVALUE, 0);
			runtime.matching.game?.shareXP(xp, 1 /* SX_DIVIDE */);
			runtime.playDefaultSound?.(31 /* DS_GOTXP */);
		},
		0,
	],
	// AddXP2DA (Actions.cpp:2966–2969) — verified (2026-11-20 sweep) with AddXPCore:
	["addxp2da", (sender, action, runtime) => addXPCore(action, runtime, false), 0],
	// AddXPVar (Actions.cpp:2971–2974) — verified (2026-11-20 sweep) with AddXPCore:
	["addxpvar", (sender, action, runtime) => addXPCore(action, runtime, true), AF_INSTANT],
	// AddXPObject (Actions.cpp:2944–2964) — reviewed against upstream (body matches).
	[
		"addxpobject",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const xp = action.int0Parameter;
			runtime.setTokenAsString?.("EXPERIENCEAMOUNT", xp);
			if (runtime.hasStringReference?.(HCStrings.GotQuestXP)) {
				runtime.displayConstantStringName?.(HCStrings.GotQuestXP, actor);
			} else {
				runtime.displayConstantStringValue?.(HCStrings.GotXP, xp);
			}
			actor.addExperience(xp, action.int1Parameter);
			runtime.playDefaultSound?.(31 /* DS_GOTXP */);
		},
		0,
	],
	// ChangeAIScript (Actions.cpp:897–904) — reviewed against upstream (body matches).
	[
		"changeaiscript",
		(sender, action) => {
			if (action.int0Parameter >= MAX_SCRIPTS) return;
			sender.setScript(action.resref0Parameter, action.int0Parameter, false);
		},
		0,
	],
	// DestroySelf (Actions.cpp:1991–2002) — reviewed against upstream (body matches).
	[
		"destroyself",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) return;
			actor.destroySelf();
			// needed in pst #532, but softly breaks bg2 #1179
			if (runtime.hasFeature(GFFlags.PST_STATE_FLAGS) && runtime.getCutSceneRunner?.() === actor) {
				runtime.setCutSceneMode?.(false);
			}
		},
		0,
	],
	// CreatePartyGold (Actions.cpp:2879–2882) — verified (2026-11-20 sweep):
	[
		"createpartygold",
		(sender, action, runtime) => {
			runtime.matching.game?.addGold(action.int0Parameter);
		},
		0,
	],
	// DestroyGold (Actions.cpp:3945–3955) — verified (2026-11-20 sweep):
	[
		"destroygold",
		(sender, action) => {
			const act = asActor(sender);
			if (!act) return;
			let max = act.getStat(IE.IE_GOLD);
			if (action.int0Parameter !== 0 && max > action.int0Parameter) max = action.int0Parameter;
			act.setBase(IE.IE_GOLD, act.getBase(IE.IE_GOLD) - max);
		},
		0,
	],
	// ScreenShake (Actions.cpp:2004–2012) — reviewed against upstream (body matches).
	[
		"screenshake",
		(sender, action, runtime) => {
			const p = action.int1Parameter
				? { x: action.int1Parameter, y: action.int2Parameter }
				: action.pointParameter;
			runtime.timer?.setScreenShake?.(p, action.int0Parameter);
		},
		0,
	],
	// DestroyItem (Actions.cpp:3921–3927) — reviewed against upstream (body matches).
	[
		"destroyitem",
		(sender, action) => {
			const inv =
				sender.Type === ST_ACTOR
					? asActor(sender)?.inventory
					: sender.Type === ST_CONTAINER
						? sender.inventory
						: null;
			inv?.destroyItem(action.resref0Parameter, 0, 1); // destroy one
		},
		AF_DLG_INSTANT,
	],
	// CreateItem (Actions.cpp:4209–4259) — reviewed against upstream (body matches).
	[
		"createitem",
		(sender, action, runtime) => {
			let tar;
			if (action.objects[1]) {
				tar = runtime.matching.getScriptableFromObject(sender, action);
				// originals fell back to Player1 if Player1-6 failed to match
				const f0 = action.objects[1].objectFilters?.[0];
				if (!tar && f0 >= 21 && f0 < 27) tar = runtime.matching.game?.getPC(0, false);
			} else {
				tar = sender;
			}
			if (!tar) return;
			const myinv =
				tar.Type === ST_ACTOR
					? asActor(tar)?.inventory
					: tar.Type === ST_CONTAINER
						? tar.inventory
						: null;
			if (!myinv) return;
			const item = new CREItem();
			if (
				!createItemCore(
					item,
					action.resref0Parameter,
					action.int0Parameter,
					action.int1Parameter,
					action.int2Parameter,
					0,
					itemCoreSvc(runtime),
				)
			)
				return;
			if (tar.Type === ST_CONTAINER) {
				myinv.addItem(item);
				return;
			}
			const act = asActor(tar);
			if (myinv.addSlotItem(item, SLOT_ONLYINVENTORY) !== ASI.SUCCESS) {
				tar.getCurrentArea()?.addItemToLocation(tar.Pos, item); // drop at feet
				if (act?.InParty) {
					act.verbalConstant(Verbal.InventoryFull, 1);
					runtime.displayMsgCentered?.(HCStrings.InventoryFullItemDrop);
				}
			} else if (act?.InParty) {
				runtime.displayMsgCentered?.(HCStrings.GotItem);
			}
		},
		0,
	],
	// CreateItemNumGlobal (Actions.cpp:4261–4292) — verified (2026-11-20 sweep):
	[
		"createitemnumglobal",
		(sender, action, runtime) => {
			const myinv =
				sender.Type === ST_ACTOR
					? asActor(sender)?.inventory
					: sender.Type === ST_CONTAINER
						? sender.inventory
						: null;
			if (!myinv) return;
			const value = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			const item = new CREItem();
			if (!createItemCore(item, action.resref1Parameter, value, 0, 0, 0, itemCoreSvc(runtime)))
				return;
			if (sender.Type === ST_CONTAINER) {
				myinv.addItem(item);
				return;
			}
			const act = asActor(sender);
			if (myinv.addSlotItem(item, SLOT_ONLYINVENTORY) !== ASI.SUCCESS) {
				sender.getCurrentArea()?.addItemToLocation(sender.Pos, item); // drop it at my feet
				// party feedback (Actions.cpp:4283–4290) was missing
				if (act?.InParty) {
					act.verbalConstant(Verbal.InventoryFull);
					runtime.displayMsgCentered?.(HCStrings.InventoryFullItemDrop);
				}
			} else if (act?.InParty) {
				runtime.displayMsgCentered?.(HCStrings.GotItem);
			}
		},
		0,
	],
	// FadeToColor (Actions.cpp:562–566) — reviewed against upstream (body matches).
	[
		"fadetocolor",
		(sender, action, runtime) => {
			runtime.timer?.setFadeToColor(action.pointParameter.x);
			sender.releaseCurrentAction();
		},
		0,
	],
	// FadeFromColor (Actions.cpp:568–572) — reviewed against upstream (body matches).
	[
		"fadefromcolor",
		(sender, action, runtime) => {
			runtime.timer?.setFadeFromColor(action.pointParameter.x);
			sender.releaseCurrentAction();
		},
		0,
	],
	// FadeToAndFromColor (Actions.cpp:574–579) — verified (2026-11-20 sweep):
	[
		"fadetoandfromcolor",
		(sender, action, runtime) => {
			runtime.timer?.setFadeToColor(action.pointParameter.x);
			runtime.timer?.setFadeFromColor(action.pointParameter.x);
			sender.releaseCurrentAction();
		},
		0,
	],
	// MoveGlobal (Actions.cpp:732–743) — verified (2026-11-20 sweep):
	[
		"moveglobal",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const game = runtime.matching.game;
			return moveActorWithTravelEffect(
				game,
				actor,
				action.resref0Parameter,
				action.pointParameter,
				-1,
				{
					effectFace: 0,
				},
			);
		},
		0,
	],
	// CreateCreature (Actions.cpp:757–760) — verified (2026-11-20 sweep) against CreateCreatureCore:
	[
		"createcreature",
		(sender, action, runtime) =>
			createCreatureCore(
				sender,
				action,
				CC.CHECK_IMPASSABLE | CC.CHECK_OVERLAP | CC.SCRIPTNAME,
				runtime,
			),
		0,
	],
	// CreateCreatureDoor (Actions.cpp:765–768) — verified (2026-11-20 sweep, flags checked against upstream):
	[
		"createcreaturedoor",
		(sender, action, runtime) =>
			createCreatureCore(
				sender,
				action,
				CC.CHECK_IMPASSABLE | CC.CHECK_OVERLAP | CC.PLAY_ANIM,
				runtime,
			),
		0,
	],
	// CreateCreatureObject → CreateCreatureObjectOffset synonym (Actions.cpp) — verified against the actionnames table (2026-11-20 sweep):
	// NOTE: must precede createcreatureobject* — findLink is a startsWith prefix match.
	[
		"createcreatureobject",
		(sender, action, runtime) =>
			createCreatureCore(
				sender,
				action,
				CC.OBJECT | CC.CHECK_IMPASSABLE | CC.CHECK_OVERLAP | CC.PLAY_ANIM,
				runtime,
			),
		0,
	],
	// CreateCreatureObjectDoor (Actions.cpp:773–776) — verified (2026-11-20 sweep, flags checked against upstream):
	[
		"createcreatureobjectdoor",
		(sender, action, runtime) =>
			createCreatureCore(
				sender,
				action,
				CC.OBJECT | CC.CHECK_IMPASSABLE | CC.CHECK_OVERLAP | CC.PLAY_ANIM,
				runtime,
			),
		0,
	],
	// CreateCreatureImpassable (Actions.cpp:779–782) — verified (2026-11-20 sweep, flags checked against upstream):
	[
		"createcreatureimpassable",
		(sender, action, runtime) => createCreatureCore(sender, action, CC.CHECK_OVERLAP, runtime),
		0,
	],
	// CreateCreatureImpassableAllowOverlap (Actions.cpp:784–787) — verified (2026-11-20 sweep, flags checked against upstream):
	[
		"createcreatureimpassableallowoverlap",
		(sender, action, runtime) => createCreatureCore(sender, action, 0, runtime),
		0,
	],
	// CreateCreatureAtFeet (Actions.cpp:790–793) — verified (2026-11-20 sweep, flags checked against upstream):
	[
		"createcreatureatfeet",
		(sender, action, runtime) =>
			createCreatureCore(
				sender,
				action,
				CC.OFFSET | CC.CHECK_IMPASSABLE | CC.CHECK_OVERLAP,
				runtime,
			),
		0,
	],
	// CreateCreatureOffScreen (Actions.cpp:795–798) — verified (2026-11-20 sweep, flags checked against upstream):
	[
		"createcreatureoffscreen",
		(sender, action, runtime) =>
			createCreatureCore(
				sender,
				action,
				CC.OFFSCREEN | CC.CHECK_IMPASSABLE | CC.CHECK_OVERLAP,
				runtime,
			),
		0,
	],
	// CreateCreatureObjectCopy (Actions.cpp:801–804) — verified (2026-11-20 sweep, flags checked against upstream):
	[
		"createcreatureobjectcopy",
		(sender, action, runtime) =>
			createCreatureCore(
				sender,
				action,
				CC.OBJECT | CC.CHECK_IMPASSABLE | CC.CHECK_OVERLAP | CC.COPY | CC.PLAY_ANIM,
				runtime,
			),
		0,
	],
	// CreateCreatureCopyPoint (Actions.cpp:806–809) — verified (2026-11-20 sweep, flags checked against upstream):
	[
		"createcreaturecopypoint",
		(sender, action, runtime) =>
			createCreatureCore(
				sender,
				action,
				CC.CHECK_IMPASSABLE | CC.CHECK_OVERLAP | CC.COPY | CC.PLAY_ANIM,
				runtime,
			),
		0,
	],
	// CreateCreatureObjectOffset (Actions.cpp:811–814) — verified (2026-11-20 sweep, flags checked against upstream):
	[
		"createcreatureobjectoffset",
		(sender, action, runtime) =>
			createCreatureCore(
				sender,
				action,
				CC.OBJECT | CC.CHECK_IMPASSABLE | CC.CHECK_OVERLAP | CC.PLAY_ANIM,
				runtime,
			),
		0,
	],
	// CreateCreatureObjectOffScreen (Actions.cpp:816–819) — verified (2026-11-20 sweep, flags checked against upstream):
	[
		"createcreatureobjectoffscreen",
		(sender, action, runtime) =>
			createCreatureCore(
				sender,
				action,
				CC.OFFSCREEN | CC.OBJECT | CC.CHECK_IMPASSABLE | CC.CHECK_OVERLAP,
				runtime,
			),
		0,
	],
	// CloseDoor (Actions.cpp:2593–2609) — reviewed against upstream (body matches).
	[
		"closedoor",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (tar?.Type !== ST_DOOR) return;
			const actor = asActor(sender);
			if (actor && !tar.tryUnlock(actor)) return;
			tar.setDoorOpen(false, false, 0);
			sender.releaseCurrentAction();
		},
		0,
	],
	// ContainerEnable (Actions.cpp:2656–2668) — verified (2026-11-20 sweep):
	[
		"containerenable",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (tar?.Type !== ST_CONTAINER) return;
			if (action.int0Parameter) tar.Flags &= ~CONT_DISABLED;
			else tar.Flags |= CONT_DISABLED;
		},
		0,
	],
	// DetectSecretDoor (Actions.cpp:2337–2348) — verified (2026-11-20 sweep):
	[
		"detectsecretdoor",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action, GA.NO_DEAD);
			if (tar?.Type !== ST_DOOR) return;
			if (tar.Flags & DOOR_SECRET) tar.Flags |= DOOR_FOUND;
		},
		0,
	],
	// ChangeTileState (Actions.cpp:2073–2082) — verified (2026-11-20 sweep):
	[
		"changetilestate",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action, GA.NO_DEAD);
			if (tar?.Type !== ST_DOOR) return;
			tar.toggleTiles(action.int0Parameter); // default playsound=false
		},
		0,
	],
	// StaticStart (Actions.cpp:2084–2092) — verified (2026-11-20 sweep):
	[
		"staticstart",
		(sender, action) => {
			const anim = sender.getCurrentArea()?.getAnimation(action.objects[1]?.objectNameVar);
			if (!anim) return;
			anim.flags &= ~AreaAnimationFlags.Once;
		},
		0,
	],
	// StaticStop (Actions.cpp:2094–2102) — verified (2026-11-20 sweep):
	[
		"staticstop",
		(sender, action) => {
			const anim = sender.getCurrentArea()?.getAnimation(action.objects[1]?.objectNameVar);
			if (!anim) return;
			anim.flags |= AreaAnimationFlags.Once;
		},
		0,
	],
	// StartMovie (Actions.cpp:3670–3674) — reviewed against upstream (body matches).
	[
		"startmovie",
		(sender, action, runtime) => {
			runtime.playMovie?.(action.resref0Parameter);
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	// GroupAttack (Actions.cpp:5391–5405) — attack creatures with the same specific value; verified (2026-11-20 sweep):
	[
		"groupattack",
		(sender, action, runtime) => {
			const scr = runtime.matching.getScriptableFromObject(sender, action, GA.NO_DEAD);
			if (scr?.Type !== ST_ACTOR) return;
			const actor = asActor(scr);
			const specific = actor.getStat(IE.IE_SPECIFIC);
			sender.releaseCurrentAction(); // it's not an instant
			const attack = runtime.generateAction("Attack()");
			if (attack?.objects[1]) attack.objects[1].objectFields[4] = specific;
			actor.addActionInFront(attack);
		},
		0,
	],
	// Spell (Actions.cpp:2687–2690) — reviewed against upstream (SC_* flags match).
	[
		"spell",
		(sender, action, runtime) =>
			spellCore(sender, action, SC.NO_DEAD | SC.RANGE_CHECK | SC.DEPLETE | SC.AURA_CHECK, runtime),
		AF_BLOCKING | AF_ALIVE | AF_IWD2_OVERRIDE,
	],
	// SpellPoint (Actions.cpp:2693–2696) — reviewed against upstream (SC_* flags match).
	[
		"spellpoint",
		(sender, action, runtime) =>
			spellPointCore(sender, action, SC.RANGE_CHECK | SC.DEPLETE | SC.AURA_CHECK, runtime),
		AF_BLOCKING | AF_ALIVE | AF_IWD2_OVERRIDE,
	],
	// SpellNoDec (Actions.cpp:2700–2703) — not depleted; verified (2026-11-20 sweep):
	[
		"spellnodec",
		(sender, action, runtime) =>
			spellCore(sender, action, SC.NO_DEAD | SC.RANGE_CHECK | SC.AURA_CHECK, runtime),
		AF_BLOCKING | AF_ALIVE | AF_IWD2_OVERRIDE,
	],
	// SpellPointNoDec (Actions.cpp:2707–2710) — not depleted; verified (2026-11-20 sweep):
	[
		"spellpointnodec",
		(sender, action, runtime) =>
			spellPointCore(sender, action, SC.RANGE_CHECK | SC.AURA_CHECK, runtime),
		AF_BLOCKING | AF_ALIVE | AF_IWD2_OVERRIDE,
	],
	// ForceAttack (Actions.cpp:5318–5338) — verified (2026-11-20 sweep):
	[
		"forceattack",
		(sender, action, runtime) => {
			const scr = runtime.matching.getScriptableFromObject(sender, action, GA.NO_DEAD);
			if (scr?.Type !== ST_ACTOR) return;
			const tar = runtime.matching.getScriptableFromObject2(sender, action, GA.NO_DEAD);
			if (!tar || (tar.Type !== ST_ACTOR && tar.Type !== ST_DOOR && tar.Type !== ST_CONTAINER))
				return;
			if (tar.Type === ST_ACTOR) {
				// save the target object ID via the NIDSpecial3 gui action
				if (runtime.gameControl) {
					scr.addAction(runtime.generateActionDirect("NIDSpecial3()", tar), runtime);
				}
			} else {
				scr.addAction(runtime.generateAction(`BashDoor(${tar.getScriptName()})`), runtime);
			}
		},
		0,
	],
	// MoveGlobalObject (Actions.cpp:746–749) — verified (2026-11-20 sweep):
	[
		"moveglobalobject",
		(sender, action, runtime) => moveGlobalObjectCore(sender, action, 0, runtime),
		0,
	],
	// MoveGlobalObjectOffScreen (Actions.cpp:751–754) — verified (2026-11-20 sweep):
	[
		"moveglobalobjectoffscreen",
		(sender, action, runtime) => moveGlobalObjectCore(sender, action, CC.OFFSCREEN, runtime),
		0,
	],
	// CreateCreatureAtLocation (Actions.cpp:1043–1052) — point from a variable; verified (2026-11-20 sweep, flags checked against upstream):
	[
		"createcreatureatlocation",
		(sender, action, runtime) => {
			const value = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			action.pointParameter.y = value & 0xffff;
			action.pointParameter.x = (value >> 16) & 0xffff;
			createCreatureCore(sender, action, CC.CHECK_IMPASSABLE | CC.STRING1, runtime);
		},
		0,
	],
	// CreateCreatureObjectCopyEffect → CreateCreatureObjectCopy synonym (Actions.cpp) — verified against the actionnames table (2026-11-20 sweep):
	[
		"createcreatureobjectcopyeffect",
		(sender, action, runtime) =>
			createCreatureCore(
				sender,
				action,
				CC.OBJECT | CC.CHECK_IMPASSABLE | CC.CHECK_OVERLAP | CC.COPY | CC.PLAY_ANIM,
				runtime,
			),
		0,
	],
	// WaitRandom (Actions.cpp:1054–1073) — verified (2026-11-20 sweep):
	[
		"waitrandom",
		(sender, action, runtime) => {
			if (!sender.CurrentActionState) {
				let width = action.int1Parameter - action.int0Parameter;
				if (width < 2) width = action.int0Parameter;
				else width = runtime.rand(0, width - 1) + action.int0Parameter;
				sender.CurrentActionState = width * (runtime.matching.game?.time?.defaultTicksPerSec ?? 15);
			} else {
				sender.CurrentActionState--;
			}
			if (!sender.CurrentActionState) sender.releaseCurrentAction();
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// AddFamiliar (Actions.cpp:193–200) — verified (2026-11-20 sweep):
	[
		"addfamiliar",
		(sender) => {
			const actor = asActor(sender);
			if (!actor || !actor.persistent()) return;
			actor.setBase(IE.IE_EA, IE.EA_FAMILIAR);
		},
		0,
	],
	// RemoveFamiliar (Actions.cpp:202–209) — verified (2026-11-20 sweep):
	[
		"removefamiliar",
		(sender) => {
			const actor = asActor(sender);
			if (!actor) return;
			actor.setBase(IE.IE_EA, IE.EA_NEUTRAL);
		},
		0,
	],
	// AddWorldmapAreaFlag (Actions.cpp:5113–5120) — verified (2026-11-20 sweep):
	[
		"addworldmapareaflag",
		(sender, action, runtime) => {
			runtime.worldmap
				?.getArea(action.resref0Parameter)
				?.setAreaStatus(action.int0Parameter, BitOp.OR);
		},
		0,
	],
	// RemoveWorldmapAreaFlag (Actions.cpp:5122–5129) — verified (2026-11-20 sweep):
	[
		"removeworldmapareaflag",
		(sender, action, runtime) => {
			runtime.worldmap
				?.getArea(action.resref0Parameter)
				?.setAreaStatus(action.int0Parameter, BitOp.NAND);
		},
		0,
	],
	// GlobalBOr (Actions.cpp:3503–3509) — verified (2026-11-20 sweep):
	[
		"globalbor",
		(sender, action, runtime) => {
			const v = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			runtime.variables.setVariable(sender, action.string0Parameter, v | action.int0Parameter);
		},
		AF_MERGESTRINGS,
	],
	// GlobalBOrGlobal (Actions.cpp:3476–3483) — verified (2026-11-20 sweep):
	[
		"globalborglobal",
		(sender, action, runtime) => {
			const v1 = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			const v2 = runtime.variables.checkVariable(sender, action.string1Parameter) ?? 0;
			runtime.variables.setVariable(sender, action.string0Parameter, v1 | v2);
		},
		AF_MERGESTRINGS,
	],
	// GlobalMax (Actions.cpp:3527–3533) — verified (2026-11-20 sweep). Upstream quirk:
	// it only re-writes the current value when it is already larger; never clamps up.
	[
		"globalmax",
		(sender, action, runtime) => {
			const v = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			if (v > action.int0Parameter)
				runtime.variables.setVariable(sender, action.string0Parameter, v);
		},
		AF_MERGESTRINGS,
	],
	// GlobalMaxGlobal (Actions.cpp:3577–3584) — verified (2026-11-20 sweep):
	[
		"globalmaxglobal",
		(sender, action, runtime) => {
			const v1 = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			const v2 = runtime.variables.checkVariable(sender, action.string1Parameter) ?? 0;
			// ieDword compare (Actions.cpp:3579–3581)
			if (v1 >>> 0 < v2 >>> 0) runtime.variables.setVariable(sender, action.string0Parameter, v2);
		},
		AF_MERGESTRINGS,
	],
	// GlobalMin (Actions.cpp:3535–3541) — verified (2026-11-20 sweep). Upstream quirk:
	// it only re-writes the current value when it is already smaller; never clamps down.
	[
		"globalmin",
		(sender, action, runtime) => {
			const v = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			if (v < action.int0Parameter)
				runtime.variables.setVariable(sender, action.string0Parameter, v);
		},
		AF_MERGESTRINGS,
	],
	// GlobalMinGlobal (Actions.cpp:3586–3593) — verified (2026-11-20 sweep):
	[
		"globalminglobal",
		(sender, action, runtime) => {
			const v1 = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			const v2 = runtime.variables.checkVariable(sender, action.string1Parameter) ?? 0;
			// ieDword compare (Actions.cpp:3588–3590)
			if (v1 >>> 0 > v2 >>> 0) runtime.variables.setVariable(sender, action.string0Parameter, v2);
		},
		AF_MERGESTRINGS,
	],
	// GlobalXor (Actions.cpp:3519–3525) — verified (2026-11-20 sweep):
	[
		"globalxor",
		(sender, action, runtime) => {
			const v = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			runtime.variables.setVariable(sender, action.string0Parameter, v ^ action.int0Parameter);
		},
		AF_MERGESTRINGS,
	],
	// GlobalXorGlobal (Actions.cpp:3494–3501) — verified (2026-11-20 sweep):
	[
		"globalxorglobal",
		(sender, action, runtime) => {
			const v1 = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			const v2 = runtime.variables.checkVariable(sender, action.string1Parameter) ?? 0;
			runtime.variables.setVariable(sender, action.string0Parameter, v1 ^ v2);
		},
		AF_MERGESTRINGS,
	],
	// GlobalAndGlobal (Actions.cpp:3458–3465) — logical AND stored as 0/1;
	// verified (2026-11-20 sweep).
	[
		"globalandglobal",
		(sender, action, runtime) => {
			const v1 = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			const v2 = runtime.variables.checkVariable(sender, action.string1Parameter) ?? 0;
			runtime.variables.setVariable(sender, action.string0Parameter, v1 && v2 ? 1 : 0);
		},
		AF_MERGESTRINGS,
	],
	// GlobalOrGlobal (Actions.cpp:3467–3474) — logical OR stored as 0/1;
	// verified (2026-11-20 sweep).
	[
		"globalorglobal",
		(sender, action, runtime) => {
			const v1 = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			const v2 = runtime.variables.checkVariable(sender, action.string1Parameter) ?? 0;
			runtime.variables.setVariable(sender, action.string0Parameter, v1 || v2 ? 1 : 0);
		},
		AF_MERGESTRINGS,
	],
	// GlobalBAndGlobal (Actions.cpp:3485–3492) — bitwise AND of two variables;
	// verified (2026-11-20 sweep).
	[
		"globalbandglobal",
		(sender, action, runtime) => {
			const v1 = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			const v2 = runtime.variables.checkVariable(sender, action.string1Parameter) ?? 0;
			runtime.variables.setVariable(sender, action.string0Parameter, v1 & v2);
		},
		AF_MERGESTRINGS,
	],
	// GlobalBAnd (Actions.cpp:3511–3517) — registered as "globalband"
	// (GameScript.cpp:730); bitwise AND with int0. — verified, unit-tested.
	[
		"globalband",
		(sender, action, runtime) => {
			const v = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			runtime.variables.setVariable(sender, action.string0Parameter, v & action.int0Parameter);
		},
		AF_MERGESTRINGS,
	],
	// BitGlobal (Actions.cpp:3765–3770) — HandleBitMod/SetBits on int0 with the
	// int1 BitOp; unknown op leaves the value unchanged (SetVariable still
	// writes it). — verified, unit-tested.
	[
		"bitglobal",
		(sender, action, runtime) => {
			let v = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			const mod = setBits(v, action.int0Parameter, action.int1Parameter);
			if (mod !== null) v = mod;
			runtime.variables.setVariable(sender, action.string0Parameter, v);
		},
		AF_MERGESTRINGS,
	],
	// GlobalBitGlobal (Actions.cpp:3772–3778) — HandleBitMod/SetBits on str0's
	// value with str1's value as the operand and int1 as the BitOp.
	// — verified, unit-tested.
	[
		"globalbitglobal",
		(sender, action, runtime) => {
			let v1 = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			const v2 = runtime.variables.checkVariable(sender, action.string1Parameter) ?? 0;
			const mod = setBits(v1, v2, action.int1Parameter);
			if (mod !== null) v1 = mod;
			runtime.variables.setVariable(sender, action.string0Parameter, v1);
		},
		AF_MERGESTRINGS,
	],
	// FullHeal (Actions.cpp:4060–4072) — 0 means full healing; verified (2026-11-20 sweep):
	[
		"fullheal",
		(sender, action, runtime) => {
			const scr = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (scr) scr.heal(0);
		},
		0,
	],
	// SendTrigger (Actions.cpp:5131–5138) — verified (2026-11-20 sweep):
	[
		"sendtrigger",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action, GA.NO_DEAD);
			if (tar) tar.addTrigger(new TriggerEntry(TRIGGER.trigger, action.int0Parameter));
		},
		0,
	],
	// Shout (Actions.cpp:5140–5152) — reviewed against upstream (body matches).
	[
		"shout",
		(sender, action) => {
			const actor = asActor(sender);
			if (!actor || actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) return;
			sender.getCurrentArea()?.shout(actor, action.int0Parameter, false);
		},
		0,
	],
	// GlobalShout (Actions.cpp:5154–5162) — reviewed against upstream (body matches).
	[
		"globalshout",
		(sender, action) => {
			const actor = asActor(sender);
			if (!actor || actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) return;
			sender.getCurrentArea()?.shout(actor, action.int0Parameter, true);
		},
		0,
	],
	// Help (Actions.cpp:5164–5172) — shout 0 — reviewed against upstream (body matches).
	[
		"help",
		(sender) => {
			const actor = asActor(sender);
			if (actor) sender.getCurrentArea()?.shout(actor, 0, false);
		},
		0,
	],
	// IncrementExtraProficiency (Actions.cpp:3842–3850) — verified (2026-11-20 sweep):
	[
		"incrementextraproficiency",
		(sender, action, runtime) => {
			const target = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!target) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			target.setBase(IE.IE_FREESLOTS, target.getBase(IE.IE_FREESLOTS) + action.int0Parameter);
		},
		0,
	],
	// IncrementProficiency (Actions.cpp:3827–3840) — verified (2026-11-20 sweep):
	[
		"incrementproficiency",
		(sender, action, runtime) => {
			const idx = action.int0Parameter >>> 0; // unsigned int idx: negatives are out of range
			if (idx > 31) return;
			const target = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!target) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			target.newBase(IE.IE_PROFICIENCYBASTARDSWORD + idx, action.int1Parameter, MOD_TYPE.ADDITIVE);
		},
		0,
	],
	// MakeGlobal (Actions.cpp:2817–2824) — verified (2026-11-20 sweep):
	[
		"makeglobal",
		(sender, action, runtime) => {
			const act = asActor(sender);
			if (act) runtime.matching.game?.addNPC(act);
		},
		0,
	],
	// MakeUnselectable (Actions.cpp:3802–3812) — reviewed against upstream (body matches).
	[
		"makeunselectable",
		(sender, action, runtime) => {
			sender.UnselectableTimer =
				action.int0Parameter * (runtime.matching.game?.time?.defaultTicksPerSec ?? 15);
			sender.UnselectableType = action.int1Parameter; // hidden EE mode option
			// update colour (Actions.cpp:3808–3818): an unselectable actor is deselected, circle redrawn
			const actor = asActor(sender);
			if (!actor) return;
			if (action.int0Parameter) runtime.matching.game?.selectActor(actor, false, SELECT_QUIET);
			actor.setCircleSize();
		},
		0,
	],
	// Lock (Actions.cpp:2351–2367) — reviewed against upstream (body matches).
	[
		"lock",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (tar?.Type === ST_DOOR) tar.setDoorLocked(true, true);
			else if (tar?.Type === ST_CONTAINER) tar.setContainerLocked(true);
		},
		0,
	],
	// Unlock (Actions.cpp:2369–2385) — reviewed against upstream (body matches).
	[
		"unlock",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (tar?.Type === ST_DOOR) tar.setDoorLocked(false, true);
			else if (tar?.Type === ST_CONTAINER) tar.setContainerLocked(false);
		},
		0,
	],
	// OpenDoor (Actions.cpp:2572–2591) — reviewed against upstream (body matches).
	[
		"opendoor",
		(sender, action, runtime) => {
			const door = runtime.matching.getScriptableFromObject(sender, action);
			if (door?.Type !== ST_DOOR) return;
			const gid = sender.getGlobalID();
			const actor = asActor(sender);
			if (actor) {
				actor.setModal(Modal.None);
				if (!door.tryUnlock(actor)) return;
			}
			door.setDoorOpen(true, false, gid, false);
			sender.releaseCurrentAction();
		},
		0,
	],
	// SetScriptName (Actions.cpp:5484–5491) — verified (2026-11-20 sweep):
	[
		"setscriptname",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (tar?.Type === ST_ACTOR) tar.setScriptName(action.variable0Parameter);
		},
		0,
	],
	// SetBeenInPartyFlags (Actions.cpp:3731–3739) — bit 15 of MC flags; verified (2026-11-20 sweep):
	[
		"setbeeninpartyflags",
		(sender) => {
			const actor = asActor(sender);
			if (actor) actor.setMCFlag(IE.MC_BEENINPARTY, BitOp.OR);
		},
		0,
	],
	// SetMasterArea (Actions.cpp:5033–5036) — verified (2026-11-20 sweep):
	[
		"setmasterarea",
		(sender, action, runtime) => {
			runtime.matching.game?.setMasterArea(action.resref0Parameter);
		},
		0,
	],
	// SetExtendedNight (Actions.cpp:45–53) — verified (2026-11-20 sweep):
	[
		"setextendednight",
		(sender, action) => {
			const map = sender.getCurrentArea();
			if (!map) return;
			if (action.int0Parameter) map.AreaType |= AREA_TYPE.EXTENDED_NIGHT;
			else map.AreaType &= ~AREA_TYPE.EXTENDED_NIGHT;
		},
		0,
	],
	// SetInternal (Actions.cpp:3871–3884) — verified (2026-11-20 sweep):
	[
		"setinternal",
		(sender, action, runtime) => {
			const idx = action.int0Parameter >>> 0; // unsigned int idx: negatives are out of range
			if (idx > 15) return;
			const target = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (target) target.setBase(IE.IE_INTERNAL_0 + idx, action.int1Parameter);
		},
		0,
	],
	// SetDialogue (Actions.cpp:2179–2186) — verified (2026-11-20 sweep):
	[
		"setdialogue",
		(sender, action) => {
			const target = asActor(sender);
			if (target) target.setDialog(action.resref0Parameter);
		},
		0,
	],
	// StopMoving (Actions.cpp:4933–4941) — verified (2026-11-20 sweep):
	[
		"stopmoving",
		(sender) => {
			const actor = asActor(sender);
			if (actor) actor.clearPath();
		},
		0,
	],
	// Unhide (Actions.cpp:6047–6058) — verified (2026-11-20 sweep):
	[
		"unhide",
		(sender) => {
			const actor = asActor(sender);
			if (!actor) return;
			if (actor.Modal.State === Modal.Stealth) actor.setModal(Modal.None);
			const invis = actor.fxqueue.svc().resolveEffect({ name: "State:Invisible", opcode: -1 });
			actor.fxqueue.removeAllEffects(invis);
		},
		0,
	],
	// SetSelection (Actions.cpp:7058–7066) — verified (2026-11-20 sweep):
	[
		"setselection",
		(sender, action, runtime) => {
			runtime.gameControl?.selectActor(action.int0Parameter, action.int1Parameter);
		},
		0,
	],
	// StartCombatCounter (Actions.cpp:1914–1919) — battle area song; verified (2026-11-20 sweep):
	[
		"startcombatcounter",
		(sender) => {
			sender.getCurrentArea()?.playAreaSong(3 /* AreaSong.Battle */, true, true);
		},
		0,
	],
	// EquipMostDamagingMelee (Actions.cpp:6718–6725) — reviewed against upstream (body matches).
	[
		"equipmostdamagingmelee",
		(sender) => {
			const actor = asActor(sender);
			if (actor) actor.inventory.equipBestWeapon(EQUIP.MELEE);
		},
		0,
	],
	// EquipRanged (Actions.cpp:6727–6734) — reviewed against upstream (body matches).
	[
		"equipranged",
		(sender) => {
			const actor = asActor(sender);
			if (actor) actor.inventory.equipBestWeapon(EQUIP.RANGED);
		},
		0,
	],
	// EquipWeapon (Actions.cpp:6737–6744) — regardless of range; verified (2026-11-20 sweep):
	[
		"equipweapon",
		(sender) => {
			const actor = asActor(sender);
			if (actor) actor.inventory.equipBestWeapon(EQUIP.MELEE | EQUIP.RANGED);
		},
		0,
	],
	// ChangeColor (Actions.cpp:7018–7030) — clownrge/clownclr.ids; verified (2026-11-20 sweep):
	[
		"changecolor",
		(sender, action) => {
			const scr = asActor(sender);
			if (!scr) return;
			let stat = action.int0Parameter;
			if (stat < 9 || stat > 14) return;
			stat += IE.IE_COLORS - 9;
			scr.setBase(stat, (scr.getBase(stat) & ~255) | (action.int1Parameter & 255));
		},
		0,
	],
	// ChangeDialogue (Actions.cpp:2188–2196) — verified (2026-11-20 sweep):
	[
		"changedialogue",
		(sender, action, runtime) => {
			const target = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (target) target.setDialog(action.resref0Parameter);
		},
		0,
	],
	// ClearPartyEffects (Actions.cpp:5574–5582) — verified (2026-11-20 sweep):
	[
		"clearpartyeffects",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (!game) return;
			let i = game.getPartySize(false);
			while (i--) {
				const tar = game.getPC(i, false);
				tar?.fxqueue.removeExpiredEffects(0xffffffff);
			}
		},
		0,
	],
	// ClearSpriteEffects (Actions.cpp:5585–5594) — verified (2026-11-20 sweep):
	[
		"clearspriteeffects",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (actor) actor.fxqueue.removeExpiredEffects(0xffffffff);
		},
		0,
	],
	// ChangeDestination (Actions.cpp:6688–6695) — alter travel-region destination; verified (2026-11-20 sweep):
	[
		"changedestination",
		(sender, action) => {
			const ip = sender
				.getCurrentArea()
				?.getTileMap()
				?.getInfoPoint(action.objects[1]?.objectNameVar);
			if (ip && ip.Type === ST_TRAVEL) ip.Destination = action.resref0Parameter;
		},
		0,
	],
	// IncInternal (Actions.cpp:3886–3901) — verified (2026-11-20 sweep):
	[
		"incinternal",
		(sender, action, runtime) => {
			const idx = action.int0Parameter >>> 0; // unsigned int idx: negatives are out of range
			if (idx > 15) return;
			const target = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!target) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const stat = IE.IE_INTERNAL_0 + idx;
			target.setBase(stat, target.getBase(stat) + action.int1Parameter);
		},
		0,
	],
	// SetNamelessClass (Actions.cpp:267–274) — same as protagonist; verified (2026-11-20 sweep):
	[
		"setnamelessclass",
		(sender, action, runtime) => {
			const actor = runtime.matching.game?.getPC(0, false);
			if (!actor) return;
			actor.setBase(IE.IE_CLASS, action.int0Parameter);
			actor.inventory.enforceUsability(); // dump newly incompatible items
		},
		0,
	],
	// HideGUI (Actions.cpp:2020–2024) — verified (2026-11-20 sweep):
	[
		"hidegui",
		(sender, action, runtime) => {
			runtime.matching.game?.setControlStatus(16 /* CS_HIDEGUI */, BitOp.OR);
		},
		0,
	],
	// UnhideGUI (Actions.cpp:2014–2018) — reviewed against upstream (body matches).
	[
		"unhidegui",
		(sender, action, runtime) => {
			runtime.matching.game?.setControlStatus(16 /* CS_HIDEGUI */, BitOp.NAND);
		},
		0,
	],
	// SetMyTarget (Actions.cpp:2154–2163) — Nothing invalidates; verified (2026-11-20 sweep):
	[
		"setmytarget",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			sender.objects.MyTarget = tar ? tar.getGlobalID() : 0;
		},
		0,
	],
	// MarkObject (Actions.cpp:5596–5608) — verified (2026-11-20 sweep):
	[
		"markobject",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) return;
			const tar = runtime.matching.getScriptableFromObject(sender, action, GA.NO_DEAD);
			if (tar?.Type === ST_ACTOR) actor.objects.LastMarked = tar.getGlobalID();
		},
		0,
	],
	// SetOriginalClass (Actions.cpp:7750–7767) — verified (2026-11-20 sweep):
	[
		"setoriginalclass",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			const classBit = action.int0Parameter & IE.MC_WAS_ANY;
			if (!actor || !classBit) return;
			let op = action.int1Parameter;
			if (op === 0) {
				// only reset the class bits
				actor.setMCFlag(IE.MC_WAS_ANY, BitOp.NAND);
				op = BitOp.OR;
			}
			actor.setMCFlag(classBit, op);
		},
		0,
	],
	// SetNamelessDisguise (Actions.cpp:276–280) — verified (2026-11-20 sweep):
	[
		"setnamelessdisguise",
		(sender, action, runtime) => {
			runtime.variables.setVariable(sender, "APPEARANCE", action.int0Parameter, "GLOBAL");
			runtime.setEventFlag?.(16 /* EF_UPDATEANIM */);
		},
		0,
	],
	// GiveOrder (Actions.cpp:5175–5183) — verified (2026-11-20 sweep):
	[
		"giveorder",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (tar) {
				tar.addTrigger(
					new TriggerEntry(TRIGGER.receivedorder, sender.getGlobalID(), action.int0Parameter),
				);
				tar.objects.LastCommander = sender.getGlobalID();
			}
		},
		0,
	],
	// ForceAIScript (Actions.cpp:906–919) — verified (2026-11-20 sweep):
	[
		"forceaiscript",
		(sender, action, runtime) => {
			if (action.int0Parameter >= MAX_SCRIPTS) return;
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (actor) actor.setScript(action.resref0Parameter, action.int0Parameter, false);
		},
		0,
	],
	// SetStartPos (Actions.cpp:1020–1027) — verified (2026-11-20 sweep):
	[
		"setstartpos",
		(sender, action) => {
			const actor = asActor(sender);
			// a Point value copy (actor->HomeLocation = parameters->pointParameter)
			if (actor) actor.HomeLocation = new Point(action.pointParameter.x, action.pointParameter.y);
		},
		0,
	],
	// SetHomeLocation (Actions.cpp:5021–5030) — verified (2026-11-20 sweep):
	[
		"sethomelocation",
		(sender, action, runtime) => {
			const movable = asActor(runtime.matching.getScriptableFromObject(sender, action));
			// a Point is copied by value upstream; don't alias the action's parameter
			if (movable)
				movable.HomeLocation = new Point(action.pointParameter.x, action.pointParameter.y);
		},
		0,
	],
	// JumpToPoint (Actions.cpp:581–596) — reviewed against upstream (body matches).
	[
		"jumptopoint",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) return;
			actor.setPosition(action.pointParameter, true);
			const game = runtime.matching.game;
			// familiars jump to the protagonist instantly
			if (actor === game?.getPC(0, false)) {
				game.moveFamiliars(actor.AreaName, actor.Pos, -1);
			}
		},
		0,
	],
	// JumpToPointInstant (Actions.cpp:598–606) — reviewed against upstream (body matches).
	[
		"jumptopointinstant",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (actor) actor.setPosition(action.pointParameter, true);
		},
		0,
	],
	// JumpToObject (Actions.cpp:625–644) — verified (2026-11-20 sweep):
	[
		"jumptoobject",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) return;
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const map = tar.getCurrentArea();
			if (!map) return;
			if (action.resref0Parameter) {
				createVisualEffectCorePoint(sender, sender.Pos, action.resref0Parameter, 0, runtime);
			}
			const game = runtime.matching.game;
			if (
				actor.persistent() ||
				!createMovementEffect(game, actor, map.getScriptRef(), tar.Pos, 0)
			) {
				moveBetweenAreasCore(game, actor, map.getScriptRef(), tar.Pos, -1, true);
			}
		},
		0,
	],
	// JumpToSavedLocation (Actions.cpp:610–623) — verified (2026-11-20 sweep):
	[
		"jumptosavedlocation",
		(sender, action, runtime) => {
			let tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) tar = sender;
			const actor = asActor(tar);
			if (!actor) return;
			const p = new Point(actor.getStat(IE.IE_SAVEDXPOS), actor.getStat(IE.IE_SAVEDYPOS));
			actor.setPosition(p, true);
			actor.setOrientation(clampToOrientation(actor.getStat(IE.IE_SAVEDFACE)), false);
		},
		0,
	],
	// TeleportParty (Actions.cpp:646–651) — verified (2026-11-20 sweep):
	[
		"teleportparty",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (game && partyAndFamiliarsPending(game, action.resref0Parameter)) return ACTION_DEFERRED;
			game?.movePCs(action.resref0Parameter, action.pointParameter, action.int0Parameter);
			game?.moveFamiliars(action.resref0Parameter, action.pointParameter, action.int0Parameter);
		},
		0,
	],
	// SaveLocation (Actions.cpp:979–986) — verified (2026-11-20 sweep):
	[
		"savelocation",
		(sender, action, runtime) => {
			// variable0Parameter aliases string0Parameter (GameScript.h:155–163 union): the
			// default name was missing, so SaveLocation() with no name saved nowhere
			if (!action.variable0Parameter) action.variable0Parameter = "LOCALSsavedlocation";
			runtime.variables.setPointVariable(sender, action.string0Parameter, action.pointParameter);
		},
		0,
	],
	// SetDoorFlag (Actions.cpp:2403–2436) — verified (2026-11-20 sweep):
	[
		"setdoorflag",
		(sender, action, runtime) => {
			const door = runtime.matching.getScriptableFromObject(sender, action);
			if (door?.Type !== ST_DOOR) return;
			let flag = action.int0Parameter;
			// special flags handled via their setters
			if (flag & DOOR_LOCKED) {
				flag &= ~DOOR_LOCKED;
				door.setDoorLocked(action.int1Parameter !== 0, false);
			}
			if (flag & DOOR_OPEN) {
				flag &= ~DOOR_OPEN;
				door.setDoorOpen(action.int1Parameter !== 0, false, 0);
			}
			// iwd2 flag bit difference (FixIWD2DoorFlags): DOOR_KEY requests SEETHROUGH
			if (runtime.hasFeature(GFFlags.RULES_3ED) && flag === DOOR_KEY) flag = DOOR_TRANSPARENT;
			if (action.int1Parameter) door.Flags |= flag;
			else door.Flags &= ~flag;
			if (flag & DOOR_TRANSPARENT) door.updateDoor();
		},
		0,
	],
	// Activate (Actions.cpp:2764–2788) — reviewed against upstream (body matches).
	[
		"activate",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				// it could still be an area animation, PST allows deactivating them via Activate
				ambientActivateCore(sender, action, true, runtime);
				return;
			}
			if (tar.Type === ST_ACTOR) {
				tar.unhide();
				return;
			}
			if (tar.Type === ST_CONTAINER) {
				tar.Flags &= ~CONT_DISABLED; // PST
				return;
			}
			if (tar.Type === ST_PROXIMITY || tar.Type === ST_TRAVEL || tar.Type === ST_TRIGGER) {
				tar.Flags &= ~256 /* TRAP_DEACTIVATED */;
			}
		},
		0,
	],
	// Deactivate (Actions.cpp:2790–2815) — reviewed against upstream (body matches).
	[
		"deactivate",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				// it could still be an area animation, PST allows deactivating them via Deactivate
				ambientActivateCore(sender, action, false, runtime);
				return;
			}
			if (tar.Type === ST_ACTOR) {
				tar.hide();
				return;
			}
			// PST deactivates containers, IWD doesn't (ar9705 chests)
			if (tar.Type === ST_CONTAINER && !runtime.hasFeature(GFFlags.SPECIFIC_DMG_BONUS)) {
				tar.Flags |= CONT_DISABLED;
				return;
			}
			if (tar.Type === ST_PROXIMITY || tar.Type === ST_TRAVEL || tar.Type === ST_TRIGGER) {
				tar.Flags |= 256 /* TRAP_DEACTIVATED */;
			}
		},
		0,
	],
	// CreateVisualEffect (Actions.cpp:1986–1989) — reviewed against upstream (VEF branch deferred, see createVisualEffectCorePoint).
	[
		"createvisualeffect",
		(sender, action, runtime) => {
			createVisualEffectCorePoint(
				sender,
				action.pointParameter,
				action.resref0Parameter,
				action.int0Parameter,
				runtime,
			);
		},
		0,
	],
	// CreateVisualEffectObject (Actions.cpp:1962–1969) — reviewed against upstream (VEF branch deferred).
	[
		"createvisualeffectobject",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			createVisualEffectCorePoint(
				tar,
				tar.Pos,
				action.resref0Parameter,
				action.int0Parameter,
				runtime,
			);
		},
		0,
	],
	// ForceHide (Actions.cpp:3181–3193) — verified (2026-11-20 sweep):
	[
		"forcehide",
		(sender, action, runtime) => {
			let tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) tar = sender;
			const actor = asActor(tar);
			if (actor) actor.setBase(IE.IE_AVATARREMOVAL, 1);
		},
		0,
	],
	// PlayDead (Actions.cpp:3304–3324) — reviewed against upstream (body matches).
	[
		"playdead",
		(sender, action) => {
			const actor = asActor(sender);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			actor.CurrentActionInterruptible = false;
			if (!sender.CurrentActionTicks && action.int0Parameter) {
				sender.CurrentActionState = action.int0Parameter; // countdown on first run
				actor.setStance(IE_ANI.DIE);
			}
			if (sender.CurrentActionState <= 0) {
				actor.setStance(IE_ANI.GET_UP);
				sender.releaseCurrentAction();
				return;
			}
			sender.CurrentActionState--;
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// SetGabber (Actions.cpp:4035–4047) — verified (2026-11-20 sweep):
	[
		"setgabber",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (tar?.Type !== ST_ACTOR) return;
			const gc = runtime.gameControl;
			if (gc?.inDialog?.()) gc.dialogHandler?.setSpeaker?.(tar);
		},
		0,
	],
	// ReputationSet (Actions.cpp:4049–4052) — verified (2026-11-20 sweep):
	[
		"reputationset",
		(sender, action, runtime) => {
			runtime.matching.game?.setReputation(action.int0Parameter * 10);
		},
		0,
	],
	// ReputationInc (Actions.cpp:4054–4058) — verified (2026-11-20 sweep):
	[
		"reputationinc",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (game) game.setReputation(game.reputation + action.int0Parameter * 10);
		},
		0,
	],
	// PlayDeadInterruptible (Actions.cpp:3326–3345) — verified (2026-11-20 sweep):
	[
		"playdeadinterruptible",
		(sender, action) => {
			const actor = asActor(sender);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			if (!sender.CurrentActionTicks && action.int0Parameter) {
				sender.CurrentActionState = action.int0Parameter; // countdown on first run
				actor.setStance(IE_ANI.DIE);
			}
			if (sender.CurrentActionState <= 0) {
				actor.setStance(IE_ANI.GET_UP);
				sender.releaseCurrentAction();
				return;
			}
			sender.CurrentActionState--;
		},
		AF_BLOCKING,
	],
	// SetAreaRestFlag (Actions.cpp:55–64) — 'can rest other' bit; verified (2026-11-20 sweep):
	[
		"setarearestflag",
		(sender, action) => {
			const map = sender.getCurrentArea();
			if (!map) return;
			if (action.int0Parameter) map.AreaType |= AREA_TYPE.CAN_REST_INDOORS;
			else map.AreaType &= ~AREA_TYPE.CAN_REST_INDOORS;
		},
		0,
	],
	// SetRestEncounterChance (Actions.cpp:4869–4874) — verified (2026-11-20 sweep):
	[
		"setrestencounterchance",
		(sender, action) => {
			const map = sender.getCurrentArea();
			if (!map?.restHeader) return;
			map.restHeader.dayChance = action.int0Parameter & 0xffff; // (ieWord)
			map.restHeader.nightChance = action.int1Parameter & 0xffff;
		},
		0,
	],
	// Turn (Actions.cpp:6060–6075) — turn undead; verified (2026-11-20 sweep):
	[
		"turn",
		(sender) => {
			const actor = asActor(sender);
			if (!actor) return;
			if (actor.getStat(IE.IE_DISABLEDBUTTON) & (1 << 6) /* ACT_TURN */) return;
			const skill = actor.getStat(IE.IE_TURNUNDEADLEVEL);
			if (skill < 1) return;
			actor.setModal(Modal.TurnUndead);
		},
		0,
	],
	// Weather (Actions.cpp:5915–5932) — verified (2026-11-20 sweep):
	[
		"weather",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (!game) return;
			switch (action.int0Parameter & 3 /* WB_FOG */) {
				case 0: // WB_NORMAL
					game.startRainOrSnow(false, 0);
					break;
				case 1: // WB_RAIN | WB_RARELIGHTNING
					game.startRainOrSnow(true, 1 | 0x40);
					break;
				case 2: // WB_SNOW
					game.startRainOrSnow(true, 2);
					break;
				case 3: // WB_FOG
					game.startRainOrSnow(true, 3);
					break;
				default:
					break;
			}
		},
		0,
	],
	// TurnAMT (Actions.cpp:6077–6088) — verified (2026-11-20 sweep):
	[
		"turnamt",
		(sender, action) => {
			const actor = asActor(sender);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			actor.setOrientation(nextOrientation(actor.getOrientation(), action.int0Parameter), true);
			actor.setWait(1);
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	// RemovePaladinHood (Actions.cpp:4076–4089) — verified (2026-11-20 sweep):
	[
		"removepaladinhood",
		(sender, action, runtime) => {
			const act = asActor(sender);
			if (!act) return;
			act.applyKit(true, act.getClassID(8 /* ISPALADIN */));
			act.setMCFlag(IE.MC_FALLEN_PALADIN, BitOp.OR);
			const disableButton = act.fxqueue.svc().resolveEffect({ name: "DisableButton", opcode: -1 });
			act.fxqueue.addEffect(
				act.fxqueue.createEffect(disableButton, 0, 6 /* ACT_TURN */, FX_DURATION.INSTANT_PERMANENT),
				false,
			);
			act.fxqueue.addEffect(
				act.fxqueue.createEffect(disableButton, 0, 2 /* ACT_CAST */, FX_DURATION.INSTANT_PERMANENT),
				false,
			);
			if (act.InParty && (runtime.hasFeedback?.(8 /* FT_STATES */) ?? true))
				runtime.displayConstantStringName?.(HCStrings.PaladinFall, act);
		},
		0,
	],
	// RegainPaladinHood (Actions.cpp:4106–4120) — verified (2026-11-20 sweep):
	[
		"regainpaladinhood",
		(sender, action, runtime) => {
			const act = asActor(sender);
			if (!act) return;
			const game = runtime.matching.game;
			if (game && game.reputation < 100) game.setReputation(100); // prevent refalling
			act.setMCFlag(IE.MC_FALLEN_PALADIN, BitOp.NAND);
			const disableButton = act.fxqueue.svc().resolveEffect({ name: "DisableButton", opcode: -1 });
			act.fxqueue.removeAllEffectsWithParam(disableButton, 2 /* ACT_CAST */);
			act.fxqueue.removeAllEffectsWithParam(disableButton, 6 /* ACT_TURN */);
			act.applyKit(false, act.getClassID(8 /* ISPALADIN */));
		},
		0,
	],
	// RemoveRangerHood (Actions.cpp:4091–4104) — verified (2026-11-20 sweep):
	[
		"removerangerhood",
		(sender, action, runtime) => {
			const act = asActor(sender);
			if (!act) return;
			act.applyKit(true, act.getClassID(9 /* ISRANGER */));
			act.setMCFlag(IE.MC_FALLEN_RANGER, BitOp.OR);
			const disableButton = act.fxqueue.svc().resolveEffect({ name: "DisableButton", opcode: -1 });
			act.fxqueue.addEffect(
				act.fxqueue.createEffect(
					disableButton,
					0,
					0 /* ACT_STEALTH */,
					FX_DURATION.INSTANT_PERMANENT,
				),
				false,
			);
			act.fxqueue.addEffect(
				act.fxqueue.createEffect(disableButton, 0, 2 /* ACT_CAST */, FX_DURATION.INSTANT_PERMANENT),
				false,
			);
			if (act.InParty && (runtime.hasFeedback?.(8 /* FT_STATES */) ?? true))
				runtime.displayConstantStringName?.(HCStrings.RangerFall, act);
		},
		0,
	],
	// RegainRangerHood (Actions.cpp:4122–4136) — verified (2026-11-20 sweep):
	[
		"regainrangerhood",
		(sender, action, runtime) => {
			const act = asActor(sender);
			if (!act) return;
			const game = runtime.matching.game;
			if (game && game.reputation < 100) game.setReputation(100); // prevent refalling
			act.setMCFlag(IE.MC_FALLEN_RANGER, BitOp.NAND);
			const disableButton = act.fxqueue.svc().resolveEffect({ name: "DisableButton", opcode: -1 });
			act.fxqueue.removeAllEffectsWithParam(disableButton, 2 /* ACT_CAST */);
			act.fxqueue.removeAllEffectsWithParam(disableButton, 0 /* ACT_STEALTH */);
			act.applyKit(false, act.getClassID(9 /* ISRANGER */));
		},
		0,
	],
	// LeaveParty (Actions.cpp:3142–3149) — reviewed against upstream (body matches).
	[
		"leaveparty",
		(sender, action, runtime) => {
			const act = asActor(sender);
			if (act) runtime.matching.game?.leaveParty(act);
		},
		0,
	],
	// Swing (Actions.cpp:3348–3356) — verified (2026-11-20 sweep):
	[
		"swing",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) return;
			actor.setStance(IE_ANI.ATTACK);
			actor.setWait((runtime.matching.game?.time?.defaultTicksPerSec ?? 15) * 2);
		},
		AF_ALIVE,
	],
	// SwingOnce (Actions.cpp:3359–3367) — reviewed against upstream (body matches).
	[
		"swingonce",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) return;
			actor.setStance(IE_ANI.ATTACK);
			actor.setWait(runtime.matching.game?.time?.defaultTicksPerSec ?? 15);
		},
		AF_ALIVE,
	],
	// Recoil (Actions.cpp:3369–3377) — verified (2026-11-20 sweep):
	[
		"recoil",
		(sender) => {
			const actor = asActor(sender);
			if (!actor) return;
			actor.setStance(IE_ANI.DAMAGE);
			actor.setWait(1);
		},
		AF_ALIVE,
	],
	// Follow (Actions.cpp:7130–7139) — verified (2026-11-20 sweep):
	[
		"follow",
		(sender, action, runtime) => {
			if (sender.Type !== ST_ACTOR) return;
			const tmp = `MoveToPointNoRecticle([${action.pointParameter.x}.${action.pointParameter.y}])`;
			sender.addAction(runtime.generateAction(tmp), runtime);
		},
		AF_ALIVE,
	],
	// FollowCreature (Actions.cpp:7141–7161) — verified (2026-11-20 sweep):
	[
		"followcreature",
		(sender, action, runtime) => {
			const scr = asActor(sender);
			if (!scr) {
				sender.releaseCurrentAction();
				return;
			}
			const actor = asActor(runtime.matching.getStoredActorFromObject(sender, action));
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			scr.objects.LastFollowed = actor.getGlobalID();
			// FollowOffset.Invalidate(): keep the Point (a plain object lost isInvalid & co.)
			if (scr.FollowOffset?.invalidate) scr.FollowOffset.invalidate();
			else scr.FollowOffset = new Point(-1, -1);
			if (!scr.inMove() || scr.Destination.x !== actor.Pos.x || scr.Destination.y !== actor.Pos.y) {
				scr.walkTo(actor.Pos, 0, 1);
			}
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// RunFollow (Actions.cpp:7163–7182) — verified (2026-11-20 sweep):
	[
		"runfollow",
		(sender, action, runtime) => {
			const scr = asActor(sender);
			if (!scr) {
				sender.releaseCurrentAction();
				return;
			}
			const actor = asActor(runtime.matching.getStoredActorFromObject(sender, action));
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			scr.objects.LastFollowed = actor.getGlobalID();
			// FollowOffset.Invalidate(): keep the Point (a plain object lost isInvalid & co.)
			if (scr.FollowOffset?.invalidate) scr.FollowOffset.invalidate();
			else scr.FollowOffset = new Point(-1, -1);
			if (!scr.inMove() || scr.Destination.x !== actor.Pos.x || scr.Destination.y !== actor.Pos.y) {
				scr.walkTo(actor.Pos, IF.RUNNING, 1);
			}
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// AnkhegEmerge (Actions.cpp:3379–3389) — verified (2026-11-20 sweep):
	[
		"ankhegemerge",
		(sender) => {
			const actor = asActor(sender);
			if (!actor) return;
			if (actor.getStance() !== IE_ANI.EMERGE) {
				actor.setStance(IE_ANI.EMERGE);
				actor.setWait(1);
			}
		},
		AF_ALIVE,
	],
	// AnkhegHide (Actions.cpp:3391–3401) — verified (2026-11-20 sweep):
	[
		"ankheghide",
		(sender) => {
			const actor = asActor(sender);
			if (!actor) return;
			if (actor.getStance() !== IE_ANI.HIDE) {
				actor.setStance(IE_ANI.HIDE);
				actor.setWait(1);
			}
		},
		AF_ALIVE,
	],
	// ProtectPoint (Actions.cpp:7185–7198) — verified (2026-11-20 sweep):
	[
		"protectpoint",
		(sender, action) => {
			const scr = asActor(sender);
			if (!scr) {
				sender.releaseCurrentAction();
				return;
			}
			if (
				!scr.inMove() ||
				scr.Destination.x !== action.pointParameter.x ||
				scr.Destination.y !== action.pointParameter.y
			) {
				scr.walkTo(action.pointParameter, 0, 1);
			}
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	// ProtectObject (Actions.cpp:7200–7226) — verified (2026-11-20 sweep):
	[
		"protectobject",
		(sender, action, runtime) => {
			const scr = asActor(sender);
			if (!scr) {
				sender.releaseCurrentAction();
				return;
			}
			const tar = runtime.matching.getStoredActorFromObject(sender, action);
			const actor = asActor(tar);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			scr.objects.LastFollowed = actor.getGlobalID();
			scr.objects.LastProtectee = actor.getGlobalID();
			actor.objects.LastProtector = scr.getGlobalID();
			// not exactly range; set on the existing Point (FollowOffset.x/.y), not a plain object
			scr.FollowOffset ??= new Point(0, 0);
			scr.FollowOffset.x = action.int0Parameter;
			scr.FollowOffset.y = action.int0Parameter;
			if (!scr.inMove() || scr.Destination.x !== tar.Pos.x || scr.Destination.y !== tar.Pos.y) {
				scr.walkTo(tar.Pos, 0, runtime.maxOperatingDistance ?? 40);
			}
			sender.releaseCurrentAction();
		},
		0,
	],
	// FollowObjectFormation (Actions.cpp:7229–7257) — verified (2026-11-20 sweep):
	[
		"followobjectformation",
		(sender, action, runtime) => {
			const gc = runtime.gameControl;
			if (!gc) {
				sender.releaseCurrentAction();
				return;
			}
			const scr = asActor(sender);
			if (!scr) {
				sender.releaseCurrentAction();
				return;
			}
			const actor = asActor(runtime.matching.getStoredActorFromObject(sender, action));
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			scr.objects.LastFollowed = actor.getGlobalID();
			scr.FollowOffset = gc.getFormationOffset(action.int0Parameter, action.int1Parameter);
			if (!scr.inMove() || scr.Destination.x !== actor.Pos.x || scr.Destination.y !== actor.Pos.y) {
				scr.walkTo(actor.Pos, 0, 1);
			}
			sender.releaseCurrentAction();
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// Formation (Actions.cpp:7260–7284) — walk to a formation offset of target; verified (2026-11-20 sweep):
	[
		"formation",
		(sender, action, runtime) => {
			const gc = runtime.gameControl;
			if (!gc) {
				sender.releaseCurrentAction();
				return;
			}
			const scr = asActor(sender);
			if (!scr) {
				sender.releaseCurrentAction();
				return;
			}
			const tar = runtime.matching.getStoredActorFromObject(sender, action);
			if (!tar) {
				sender.releaseCurrentAction();
				return;
			}
			const offset = gc.getFormationOffset(action.int0Parameter, action.int1Parameter);
			const followOffset = { x: offset.x + tar.Pos.x, y: offset.y + tar.Pos.y };
			if (
				!scr.inMove() ||
				scr.Destination.x !== followOffset.x ||
				scr.Destination.y !== followOffset.y
			) {
				scr.walkTo(followOffset, 0, 1);
			}
		},
		AF_BLOCKING,
	],
	// HideCreature (Actions.cpp:3155–3178) — hides visuals only, scripts keep running; verified (2026-11-20 sweep):
	[
		"hidecreature",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			actor.setBase(IE.IE_AVATARREMOVAL, action.int0Parameter);
			const map = actor.getCurrentArea();
			if (!map || !actor.blocksSearchMap()) return;
			if (action.int0Parameter === 0) {
				// move feet lice away — we may have "spawned" on others
				const flags = GA.NO_DEAD | GA.NO_LOS | GA.NO_UNSCHEDULED | GA.NO_SELF;
				const neighbours = map.getAllActorsInRadius(actor.Pos, flags, actor.circleSize, actor);
				for (const neighbour of neighbours) neighbour.setPosition(neighbour.Pos, true);
			} else {
				map.clearSearchMapFor(actor);
			}
		},
		0,
	],
	// SetDialogueRange (Actions.cpp:5705–5712) — iwd2; verified (2026-11-20 sweep):
	[
		"setdialoguerange",
		(sender, action) => {
			const actor = asActor(sender);
			if (actor) actor.setBase(IE.IE_DIALOGRANGE, action.int0Parameter);
		},
		0,
	],
	// SetArmourLevel (Actions.cpp:5720–5729) — upstream uses Sender (quirk kept); verified (2026-11-20 sweep):
	[
		"setarmourlevel",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (tar?.Type !== ST_ACTOR) return;
			const actor = asActor(sender);
			if (actor) actor.setBase(IE.IE_ARMOR_TYPE, action.int0Parameter);
		},
		0,
	],
	// SetPlayerSound (Actions.cpp:944–957) — reviewed against upstream (body matches).
	[
		"setplayersound",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			if (action.int1Parameter >= 100) return; // invalid index
			actor.StrRefs[action.int1Parameter] = action.int0Parameter;
		},
		0,
	],
	// VerbalConstant (Actions.cpp:969–976) — verified (2026-11-20 sweep):
	[
		"verbalconstant",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (tar?.Type !== ST_ACTOR) return;
			runtime.displayStringCoreVC?.(tar, action.int0Parameter, DSF.CONSOLE);
		},
		0,
	],
	// VerbalConstantHead (Actions.cpp:960–967) — verified (2026-11-20 sweep):
	[
		"verbalconstanthead",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (tar?.Type !== ST_ACTOR) return;
			runtime.displayStringCoreVC?.(tar, action.int0Parameter, DSF.HEAD | DSF.CONSOLE);
		},
		0,
	],
	// DisplayStringHeadNoLog (Actions.cpp:1740–1747) — verified (2026-11-20 sweep):
	[
		"displaystringheadnolog",
		(sender, action, runtime) => {
			const target = runtime.matching.getScriptableFromObject(sender, action);
			if (!target) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const msg = runtime.getString?.(action.int0Parameter) ?? "";
			target.overHead.setText?.(msg);
		},
		0,
	],
	// DisplayStringHeadOwner (Actions.cpp:1683–1696) — party member holding the item — reviewed against upstream (body matches).
	[
		"displaystringheadowner",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (!game) return;
			let i = game.getPartySize(true);
			while (i--) {
				const actor = game.getPC(i, true);
				if (actor?.inventory.hasItem(action.resref0Parameter, 0)) {
					runtime.displayStringCore?.(actor, action.int0Parameter, DSF.CONSOLE | DSF.HEAD);
				}
			}
		},
		0,
	],
	// SaveObjectLocation (Actions.cpp:1029–1040) — verified (2026-11-20 sweep):
	[
		"saveobjectlocation",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			if (!action.variable0Parameter) action.variable0Parameter = "LOCALSsavedlocation"; // :1035
			runtime.variables.setPointVariable(sender, action.string0Parameter, tar.Pos);
		},
		0,
	],
	// Enemy (Actions.cpp:874–883) — reviewed against upstream (body matches).
	[
		"enemy",
		(sender) => {
			const actor = asActor(sender);
			if (!actor) return;
			const charm = actor.fxqueue.svc().resolveEffect({ name: "State:Charmed", opcode: -1 });
			actor.fxqueue.removeAllEffects(charm);
			actor.setBase(IE.IE_EA, IE.EA_ENEMY);
		},
		0,
	],
	// MoveToSavedLocation (Actions.cpp:1341–1355) — verified (2026-11-20 sweep):
	[
		"movetosavedlocation",
		(sender, action, runtime) => {
			let tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) tar = sender;
			const actor = asActor(tar);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			const p = runtime.variables.checkPointVariable(sender, action.string0Parameter);
			actor.setPosition(p, true);
			sender.releaseCurrentAction();
		},
		AF_MERGESTRINGS | AF_BLOCKING,
	],
	// ReturnToSavedLocation (Actions.cpp:1360–1384) — iwd2 stats variant; verified (2026-11-20 sweep):
	[
		"returntosavedlocation",
		(sender, action, runtime) => {
			let tar = runtime.matching.getScriptableFromObject(sender, action, GA.NO_DEAD);
			if (!tar) tar = sender;
			const actor = asActor(tar);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			const p = new Point(actor.getBase(IE.IE_SAVEDXPOS), actor.getBase(IE.IE_SAVEDYPOS));
			if (p.x === 0 && p.y === 0) {
				sender.releaseCurrentAction();
				return;
			}
			if (!actor.inMove() || actor.Destination.x !== p.x || actor.Destination.y !== p.y) {
				actor.walkTo(p, 0);
			}
			if (!actor.inMove()) {
				actor.clearPath();
				sender.releaseCurrentAction();
			}
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// FaceSavedLocation (Actions.cpp:1838–1853) — verified (2026-11-20 sweep):
	[
		"facesavedlocation",
		(sender, action, runtime) => {
			const target = runtime.matching.getScriptableFromObject(sender, action);
			const actor = asActor(target);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			if (!action.variable0Parameter) action.variable0Parameter = "LOCALSsavedlocation"; // :1846
			const p = runtime.variables.checkPointVariable(target, action.string0Parameter);
			actor.setOrientationFromPoints(actor.Pos, p, false);
			actor.setWait(1);
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	// RunToSavedLocation (Actions.cpp:1387–1415) — PST; verified (2026-11-20 sweep):
	[
		"runtosavedlocation",
		(sender, action, runtime) => {
			let tar = runtime.matching.getScriptableFromObject(sender, action, GA.NO_DEAD);
			if (!tar) tar = sender;
			const actor = asActor(tar);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			let p = new Point(actor.getBase(IE.IE_SAVEDXPOS), actor.getBase(IE.IE_SAVEDYPOS));
			if (p.x === 0 && p.y === 0) p = actor.HomeLocation; // stat not set by default as in iwds
			if (p.x === 0 && p.y === 0) {
				sender.releaseCurrentAction();
				return;
			}
			if (!actor.inMove() || actor.Destination.x !== p.x || actor.Destination.y !== p.y) {
				actor.walkTo(p, IF.RUNNING);
			}
			if (!actor.inMove()) {
				actor.clearPath();
				sender.releaseCurrentAction();
			}
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// FillSlot (Actions.cpp:4437–4462) — verified (2026-11-20 sweep):
	[
		"fillslot",
		(sender, action) => {
			const actor = asActor(sender);
			if (!actor) return;
			let slot = action.int0Parameter;
			const tmp = actor.inventory.removeItem(slot); // free up target slot
			actor.inventory.tryEquipAll(slot);
			if (tmp) {
				if (!actor.inventory.isSlotEmpty(slot)) slot = SLOT_ONLYINVENTORY;
				// reequip original item; on failure it is dropped (GC)
				actor.inventory.addSlotItem(tmp, slot);
			}
		},
		0,
	],
	// DropInventory (Actions.cpp:4543–4551) — reviewed against upstream (body matches).
	[
		"dropinventory",
		(sender) => {
			const scr = asActor(sender);
			if (scr) scr.dropItem("", 0);
		},
		0,
	],
	// EquipItem (Actions.cpp:4466–4510) — iwd2 EquipUnEquip flag; verified (2026-11-20 sweep):
	[
		"equipitem",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) return;
			const slot = actor.inventory.findItem(action.resref0Parameter, IE_INV_ITEM.UNDROPPABLE);
			if (slot < 0) return;
			const zeroEquips = !runtime.hasFeature(GFFlags.RULES_3ED);
			const slot2 =
				action.int0Parameter === (zeroEquips ? 1 : 0) ? SLOT_ONLYINVENTORY : SLOT_AUTOEQUIP;
			const si = actor.inventory.removeItem(slot);
			if (!si) {
				actor.reinitQuickSlots();
				return;
			}
			// try the same slot first if it would be eligible
			if (slot2 === SLOT_AUTOEQUIP && actor.inventory.addSlotItem(si, slot) !== ASI.FAILED) {
				actor.reinitQuickSlots();
				return;
			}
			if (actor.inventory.addSlotItem(si, slot2) === ASI.FAILED) {
				const map = sender.getCurrentArea();
				if (map) map.addItemToLocation(sender.Pos, si); // drop at feet, don't destroy
			}
			actor.reinitQuickSlots();
		},
		0,
	],
	// DropItem (Actions.cpp:4512–4541) — verified (2026-11-20 sweep):
	[
		"dropitem",
		(sender, action, runtime) => {
			const scr = asActor(sender);
			if (!scr) {
				sender.releaseCurrentAction();
				return;
			}
			const point = action.pointParameter.x === -1 ? sender.Pos : action.pointParameter;
			// Distance(point, Sender) (:4524): centre to point, not the personal distance
			if (distance(point, sender) > 10) {
				moveNearerToPoint(sender, point, 10, 0 /* MNT.None */, runtime);
				return;
			}
			const map = sender.getCurrentArea();
			if (action.resref0Parameter) {
				scr.inventory.dropItemAtLocation(action.resref0Parameter, 0, map, point);
			} else {
				scr.inventory.dropItemAtLocation(action.int0Parameter, 0, map, point);
			}
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	// DropInventoryEX (Actions.cpp:4555–4574) — keeps resref0 items; verified (2026-11-20 sweep):
	[
		"dropinventoryex",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const inv = tar.inventory;
			if (!inv) return;
			let x = inv.getSlotCount();
			const area = tar.getCurrentArea();
			while (x--) {
				if (action.resref0Parameter) {
					const itemRef = inv.getSlotItem(x)?.ItemResRef;
					if (resRefEquals(itemRef, action.resref0Parameter)) continue;
				}
				inv.dropItemAtLocation(x, 0, area, tar.Pos);
			}
		},
		0,
	],
	// Damage (Actions.cpp:4976–5019) — bones.ids dice + delta.ids mode; verified (2026-11-20 sweep):
	[
		"damage",
		(sender, action, runtime) => {
			const damager = sender;
			const damagee = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!damagee) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const diceNum = (action.int1Parameter >> 12) & 15;
			const diceSize = (action.int1Parameter >> 4) & 255;
			const diceAdd = action.int1Parameter & 15;
			let damage = 0;
			const damager2 = asActor(sender);
			if (damager2 && damager2 !== damagee) {
				damage = damager2.luckyRoll(diceNum, diceSize, diceAdd, LR.DAMAGELUCK, damagee);
			} else {
				damage = runtime.roll?.(diceNum, diceSize, diceAdd) ?? 0;
			}
			let type = MOD_TYPE.ADDITIVE;
			switch (action.int0Parameter) {
				case 1: // DM_LOWER
					break;
				case 2: // DM_RAISE
					damage = -damage;
					break;
				case 3: // DM_SET
					type = MOD_TYPE.ABSOLUTE;
					break;
				case 4: // GemRB extension
					type = MOD_TYPE.PERCENT;
					break;
				default:
					// forge.d calls missing a parameter, eg Damage(Protagonist, 15)
					damage = action.int0Parameter;
					break;
			}
			damagee.damage(damage, 0, damager, type); // damagetype always 0
		},
		0,
	],
	// GlobalShLGlobal (Actions.cpp:3595–3605) — verified (2026-11-20 sweep):
	[
		"globalshlglobal",
		(sender, action, runtime) => {
			let v1 = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			const v2 = (runtime.variables.checkVariable(sender, action.string1Parameter) ?? 0) >>> 0; // ieDword
			v1 = v2 > 31 ? 0 : v1 << v2;
			runtime.variables.setVariable(sender, action.string0Parameter, v1);
		},
		AF_MERGESTRINGS,
	],
	// GlobalShR (Actions.cpp:3564–3575) — verified (2026-11-20 sweep):
	[
		"globalshr",
		(sender, action, runtime) => {
			let v1 = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			const v2 = action.int0Parameter >>> 0; // ieDword: a negative count is > 31
			v1 = v2 > 31 ? 0 : (v1 >>> 0) >>> v2; // ieDword >>=: a logical shift
			runtime.variables.setVariable(sender, action.string0Parameter, v1);
		},
		AF_MERGESTRINGS,
	],
	// GlobalShRGlobal (Actions.cpp:3606–3616) — verified (2026-11-20 sweep):
	[
		"globalshrglobal",
		(sender, action, runtime) => {
			let v1 = runtime.variables.checkVariable(sender, action.string0Parameter) ?? 0;
			const v2 = (runtime.variables.checkVariable(sender, action.string1Parameter) ?? 0) >>> 0; // ieDword
			v1 = v2 > 31 ? 0 : (v1 >>> 0) >>> v2; // ieDword >>=: a logical shift
			runtime.variables.setVariable(sender, action.string0Parameter, v1);
		},
		AF_MERGESTRINGS,
	],
	// Leader (Actions.cpp:7118–7127) — verified (2026-11-20 sweep):
	[
		"leader",
		(sender, action, runtime) => {
			if (sender.Type !== ST_ACTOR) return;
			const tmp = `MoveToPoint([${action.pointParameter.x}.${action.pointParameter.y}])`;
			sender.addAction(runtime.generateAction(tmp), runtime);
		},
		AF_ALIVE,
	],
	// Panic (Actions.cpp:5070–5078) — verified (2026-11-20 sweep):
	[
		"panic",
		(sender) => {
			const act = asActor(sender);
			if (act) act.panic(null, 3 /* PanicMode.RandomWalk */);
		},
		AF_ALIVE,
	],
	// MatchHP (Actions.cpp:6994–7016) — verified (2026-11-20 sweep):
	[
		"matchhp",
		(sender, action, runtime) => {
			if (sender.Type !== ST_ACTOR) return;
			const scr = asActor(sender);
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			switch (action.int0Parameter) {
				case 1: // hpflags are not the same as stats
					actor.setBase(IE.IE_HITPOINTS, scr.getBase(IE.IE_HITPOINTS));
					break;
				case 0:
					actor.setBase(IE.IE_MAXHITPOINTS, scr.getBase(IE.IE_MAXHITPOINTS));
					break;
				default: // gemrb extension
					actor.setBase(action.int0Parameter, scr.getBase(action.int0Parameter));
					break;
			}
		},
		0,
	],
	// SetDoorLocked (Actions.cpp:2387–2401) — pst "FALSE" data bug; verified (2026-11-20 sweep):
	[
		"setdoorlocked",
		(sender, action, runtime) => {
			const door = runtime.matching.getScriptableFromObject(sender, action);
			if (door?.Type !== ST_DOOR) return;
			let locked = action.int0Parameter;
			if (locked === -1) locked = 0; // two pst dialog states use quoted "FALSE"
			door.setDoorLocked(locked !== 0, false);
		},
		0,
	],
	// SetCriticalPathObject (Actions.cpp:3716–3729) — verified (2026-11-20 sweep):
	[
		"setcriticalpathobject",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			actor.setMCFlag(IE.MC_PLOT_CRITICAL, action.int0Parameter ? BitOp.OR : BitOp.NAND);
		},
		0,
	],
	// SetTrackString (Actions.cpp:7684–7689) — verified (2026-11-20 sweep):
	[
		"settrackstring",
		(sender, action) => {
			const map = sender.getCurrentArea();
			if (map) map.setTrackString(action.int0Parameter, action.int1Parameter, action.int2Parameter);
		},
		0,
	],
	// StateOverrideFlag (Actions.cpp:7691–7694) — verified (2026-11-20 sweep):
	[
		"stateoverrideflag",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (game) game.stateOverrideFlag = action.int0Parameter;
		},
		0,
	],
	// StateOverrideTime (Actions.cpp:7696–7699) — verified (2026-11-20 sweep):
	[
		"stateoverridetime",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (game) game.stateOverrideTime = action.int0Parameter;
		},
		0,
	],
	// SetRestEncounterProbabilityDay (Actions.cpp:4856–4860) — verified (2026-11-20 sweep):
	[
		"setrestencounterprobabilityday",
		(sender, action) => {
			const map = sender.getCurrentArea();
			if (map?.restHeader) map.restHeader.dayChance = action.int0Parameter & 0xffff; // (ieWord)
		},
		0,
	],
	// SetRestEncounterProbabilityNight (Actions.cpp:4862–4866) — verified (2026-11-20 sweep):
	[
		"setrestencounterprobabilitynight",
		(sender, action) => {
			const map = sender.getCurrentArea();
			if (map?.restHeader) map.restHeader.nightChance = action.int0Parameter & 0xffff; // (ieWord)
		},
		0,
	],
	// SetEncounterProbability (Actions.cpp:6437–6449) — worldmap link chance; verified (2026-11-20 sweep):
	[
		"setencounterprobability",
		(sender, action, runtime) => {
			// core->GetWorldMap(resref0) (:6439): the map holding that area, not the current one
			const wmap = runtime.matching.game?.services?.getWorldMap?.(action.resref0Parameter) ?? null;
			if (!wmap) return;
			const link = wmap.getLink(action.resref0Parameter, action.resref1Parameter);
			if (link) link.EncounterChance = action.int0Parameter;
		},
		0,
	],
	// MoveToObject (Actions.cpp:1494–1497) — reviewed against upstream (body matches).
	[
		"movetoobject",
		(sender, action, runtime) => moveToObjectCore(sender, action, 0, false, runtime),
		AF_BLOCKING | AF_ALIVE,
	],
	// MoveToObjectNoInterrupt (Actions.cpp:1484–1487) — reviewed against upstream (body matches).
	[
		"movetoobjectnointerrupt",
		(sender, action, runtime) => moveToObjectCore(sender, action, IF.NOINT, false, runtime),
		AF_BLOCKING | AF_ALIVE,
	],
	// MoveToObjectUntilSee (Actions.cpp:1499–1502) — reviewed against upstream (body matches).
	[
		"movetoobjectuntilsee",
		(sender, action, runtime) => moveToObjectCore(sender, action, 0, true, runtime),
		AF_BLOCKING | AF_ALIVE,
	],
	// MoveToObjectFollow (Actions.cpp:1504–1523) — follow leader from distance 5 — reviewed against upstream (body matches).
	[
		"movetoobjectfollow",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			const target = runtime.matching.getStoredActorFromObject(sender, action);
			const tar = asActor(target);
			if (!tar) {
				sender.releaseCurrentAction();
				return;
			}
			actor.setLeader(tar, 5);
			moveNearerTo(sender, target, runtime.maxOperatingDistance ?? 40, 0, runtime);
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// RunToObject (Actions.cpp:1489–1492) — verified (2026-11-20 sweep):
	[
		"runtoobject",
		(sender, action, runtime) => moveToObjectCore(sender, action, IF.RUNNING, false, runtime),
		AF_BLOCKING | AF_ALIVE,
	],
	// SetSavedLocationPoint (Actions.cpp:1007–1016) — verified (2026-11-20 sweep):
	[
		"setsavedlocationpoint",
		(sender, action) => {
			const actor = asActor(sender);
			if (!actor) return;
			actor.setBase(IE.IE_SAVEDXPOS, action.int0Parameter);
			actor.setBase(IE.IE_SAVEDYPOS, action.int1Parameter);
			actor.setBase(IE.IE_SAVEDFACE, action.int2Parameter);
		},
		0,
	],
	// MoveViewPoint (Actions.cpp:1152–1158) — reviewed against upstream (body matches).
	[
		"moveviewpoint",
		(sender, action, runtime) => {
			// disable centering if anything enabled it before us (LeaveAreaLUA movie02a.bcs)
			runtime.gameControl?.setScreenFlags(ScreenFlags.CenterOnActor, BitOp.NAND);
			runtime.timer?.setMoveViewPort(action.pointParameter, action.int0Parameter << 1, true);
		},
		0,
	],
	// MoveViewObject (Actions.cpp:1160–1168) — reviewed against upstream (body matches).
	[
		"moveviewobject",
		(sender, action, runtime) => {
			const scr = runtime.matching.getScriptableFromObject(sender, action);
			if (!scr) {
				sender.releaseCurrentAction();
				return;
			}
			runtime.timer?.setMoveViewPort(scr.Pos, action.int0Parameter << 1, true);
		},
		0,
	],
	// MoveViewPointUntilDone (Actions.cpp:1170–1186) — verified (2026-11-20 sweep):
	[
		"moveviewpointuntildone",
		(sender, action, runtime) => {
			if (sender.CurrentActionTicks) {
				// skip after first run
				if (runtime.timer?.viewportIsMoving()) return;
				sender.releaseCurrentAction();
				return;
			}
			runtime.gameControl?.setScreenFlags(ScreenFlags.CenterOnActor, BitOp.NAND);
			runtime.timer?.setMoveViewPort(action.pointParameter, action.int0Parameter << 1, true);
		},
		AF_BLOCKING,
	],
	// EscapeArea / EscapeAreaMove (Actions.cpp:6235–6258) — verified (2026-11-20 sweep):
	[
		"escapearea",
		(sender, action, runtime) => {
			if (sender.Type !== ST_ACTOR) {
				sender.releaseCurrentAction();
				return;
			}
			const p = new Point(sender.Pos.x, sender.Pos.y);
			if (!findEscapePosition(p, sender, runtime)) {
				sender.releaseCurrentAction();
				return;
			}
			if (action.resref0Parameter) {
				const q = { x: action.int0Parameter, y: action.int1Parameter };
				escapeAreaCore(
					sender,
					p,
					action.resref0Parameter,
					q,
					0 /* None */,
					action.int2Parameter,
					runtime,
				);
			} else {
				escapeAreaCore(
					sender,
					p,
					action.resref0Parameter,
					p,
					1 /* Destroy */,
					action.int0Parameter,
					runtime,
				);
			}
		},
		AF_BLOCKING,
	],
	// EscapeAreaMove → EscapeArea synonym (upstream table) — verified against the actionnames table (2026-11-20 sweep):
	[
		"escapeareamove",
		(sender, action, runtime) => {
			if (sender.Type !== ST_ACTOR) {
				sender.releaseCurrentAction();
				return;
			}
			const p = new Point(sender.Pos.x, sender.Pos.y);
			if (!findEscapePosition(p, sender, runtime)) {
				sender.releaseCurrentAction();
				return;
			}
			if (action.resref0Parameter) {
				const q = { x: action.int0Parameter, y: action.int1Parameter };
				escapeAreaCore(
					sender,
					p,
					action.resref0Parameter,
					q,
					0 /* None */,
					action.int2Parameter,
					runtime,
				);
			} else {
				escapeAreaCore(
					sender,
					p,
					action.resref0Parameter,
					p,
					1 /* Destroy */,
					action.int0Parameter,
					runtime,
				);
			}
		},
		AF_BLOCKING,
	],
	// EscapeAreaNoSee (Actions.cpp:6260–6281) — verified (2026-11-20 sweep):
	[
		"escapeareanosee",
		(sender, action, runtime) => {
			if (sender.Type !== ST_ACTOR) {
				sender.releaseCurrentAction();
				return;
			}
			const p = new Point(sender.Pos.x, sender.Pos.y);
			if (!findEscapePosition(p, sender, runtime)) {
				sender.releaseCurrentAction();
				return;
			}
			if (action.resref0Parameter) {
				const q = { x: action.int0Parameter, y: action.int1Parameter };
				escapeAreaCore(
					sender,
					p,
					action.resref0Parameter,
					q,
					0 /* None */,
					action.int2Parameter,
					runtime,
				);
			} else {
				escapeAreaCore(
					sender,
					p,
					action.resref0Parameter,
					p,
					2 /* DestroyNoSee */,
					action.int0Parameter,
					runtime,
				);
			}
		},
		AF_BLOCKING,
	],
	// EscapeAreaDestroy (Actions.cpp:6284–6299) — verified (2026-11-20 sweep, flags checked against upstream):
	[
		"escapeareadestroy",
		(sender, action, runtime) => {
			if (sender.Type !== ST_ACTOR) {
				sender.releaseCurrentAction();
				return;
			}
			const p = new Point(sender.Pos.x, sender.Pos.y);
			if (!findEscapePosition(p, sender, runtime)) {
				sender.releaseCurrentAction();
				return;
			}
			escapeAreaCore(
				sender,
				p,
				action.resref0Parameter,
				p,
				1 /* Destroy */,
				action.int0Parameter,
				runtime,
			);
		},
		AF_BLOCKING,
	],
	// EscapeAreaObject (Actions.cpp:6302–6326) — reviewed against upstream (body matches).
	[
		"escapeareaobject",
		(sender, action, runtime) => {
			if (sender.Type !== ST_ACTOR) {
				sender.releaseCurrentAction();
				return;
			}
			if (!sender.getCurrentArea()) {
				sender.releaseCurrentAction();
				return;
			}
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				sender.releaseCurrentAction();
				return;
			}
			const p = { x: tar.Pos.x, y: tar.Pos.y };
			if (action.resref0Parameter) {
				const q = { x: action.int0Parameter, y: action.int1Parameter };
				escapeAreaCore(
					sender,
					p,
					action.resref0Parameter,
					q,
					0 /* None */,
					action.int2Parameter,
					runtime,
				);
			} else {
				escapeAreaCore(sender, p, "", p, 1 /* Destroy */, action.int0Parameter, runtime);
			}
		},
		AF_BLOCKING,
	],
	// EscapeAreaObjectNoSee (Actions.cpp:6331–6356) — verified (2026-11-20 sweep):
	[
		"escapeareaobjectnosee",
		(sender, action, runtime) => {
			if (sender.Type !== ST_ACTOR) {
				sender.releaseCurrentAction();
				return;
			}
			if (!sender.getCurrentArea()) {
				sender.releaseCurrentAction();
				return;
			}
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				sender.releaseCurrentAction();
				return;
			}
			const p = { x: tar.Pos.x, y: tar.Pos.y };
			sender.setWait(action.int0Parameter);
			if (action.resref0Parameter) {
				const q = { x: action.int0Parameter, y: action.int1Parameter };
				escapeAreaCore(
					sender,
					p,
					action.resref0Parameter,
					q,
					0 /* None */,
					action.int2Parameter,
					runtime,
				);
			} else {
				escapeAreaCore(sender, p, "", p, 2 /* DestroyNoSee */, action.int0Parameter, runtime);
			}
		},
		AF_BLOCKING,
	],
	// TakePartyItem (Actions.cpp:4151–4161) — reviewed against upstream (body matches).
	[
		"takepartyitem",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (!game) return;
			let i = game.getPartySize(false);
			while (i--) {
				const pc = game.getPC(i, false);
				const res = moveItemCore(
					pc,
					sender,
					action.string0Parameter,
					IE_INV_ITEM.UNDROPPABLE,
					IE_INV_ITEM.UNSTEALABLE,
					0,
					runtime,
				);
				if (res !== 0 /* MIC.NoItem */) return;
			}
		},
		0,
	],
	// TakePartyItemNum (Actions.cpp:4163–4176) — verified (2026-11-20 sweep):
	[
		"takepartyitemnum",
		(sender, action, runtime) => {
			let count = action.int0Parameter;
			const game = runtime.matching.game;
			if (!game) return;
			let i = game.getPartySize(false);
			while (i-- && count) {
				const pc = game.getPC(i, false);
				const res = moveItemCore(
					pc,
					sender,
					action.string0Parameter,
					IE_INV_ITEM.UNDROPPABLE,
					IE_INV_ITEM.UNSTEALABLE,
					1,
					runtime,
				);
				if (res === 1 /* MIC.GotItem */) {
					i++;
					count--;
				}
			}
		},
		0,
	],
	// TakePartyItemRange (Actions.cpp:4178–4188) — verified (2026-11-20 sweep):
	[
		"takepartyitemrange",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (!game) return;
			let i = game.getPartySize(false);
			while (i--) {
				const ac = game.getPC(i, false);
				// Distance(Sender, ac) (:4183): centre to centre, not the personal distance
				if (distance(sender, ac) < (runtime.maxOperatingDistance ?? 40)) {
					while (
						moveItemCore(
							ac,
							sender,
							action.string0Parameter,
							IE_INV_ITEM.UNDROPPABLE,
							IE_INV_ITEM.UNSTEALABLE,
							0,
							runtime,
						) === 1
					) {}
				}
			}
		},
		0,
	],
	// TakePartyItemAll (Actions.cpp:4190–4198) — reviewed against upstream (body matches).
	[
		"takepartyitemall",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (!game) return;
			let i = game.getPartySize(false);
			while (i--) {
				while (
					moveItemCore(
						game.getPC(i, false),
						sender,
						action.string0Parameter,
						IE_INV_ITEM.UNDROPPABLE,
						IE_INV_ITEM.UNSTEALABLE,
						0,
						runtime,
					) === 1
				) {}
			}
		},
		0,
	],
	// GiveItem (Actions.cpp:4200–4205) — verified (2026-11-20 sweep):
	[
		"giveitem",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			moveItemCore(sender, tar, action.string0Parameter, 0, 0, 0, runtime);
		},
		0,
	],
	// GetItem (Actions.cpp:4141–4148) — verified (2026-11-20 sweep):
	[
		"getitem",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			moveItemCore(tar, sender, action.string0Parameter, 0, 0, 0, runtime);
		},
		0,
	],
	// GivePartyAllEquipment (Actions.cpp:4577–4592) — verified (2026-11-20 sweep):
	[
		"givepartyallequipment",
		(sender, action, runtime) => {
			const scr = asActor(sender);
			if (!scr) return;
			const game = runtime.matching.game;
			if (!game) return;
			for (let i = 0; i < game.getPartySize(false); i++) {
				const tar = game.getPC(i, false);
				if (tar === scr) continue; // don't give self, it would be an infinite loop
				while (moveItemCore(sender, tar, "", 0, 0, 0, runtime) !== 0 /* MIC.NoItem */) {}
			}
		},
		0,
	],
	// TakeItemReplace (Actions.cpp:4334–4355) — reviewed against upstream (body matches).
	[
		"takeitemreplace",
		(sender, action, runtime) => {
			const scr = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!scr) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const slot = scr.inventory.findItem(action.string1Parameter, IE_INV_ITEM.UNDROPPABLE);
			const item = slot >= 0 ? scr.inventory.removeItem(slot) : new CREItem();
			if (!createItemCore(item, action.resref0Parameter, -1, 0, 0, 0, itemCoreSvc(runtime))) return;
			if (scr.inventory.addSlotItem(item, slot) !== ASI.SUCCESS) {
				const map = scr.getCurrentArea();
				map?.addItemToLocation(sender.Pos, item);
			}
		},
		0,
	],
	// Plunder (Actions.cpp:4595–4627) — loot a dead actor; verified (2026-11-20 sweep):
	[
		"plunder",
		(sender, action, runtime) => {
			if (sender.Type !== ST_ACTOR) {
				sender.releaseCurrentAction();
				return;
			}
			const tar = runtime.matching.getStoredActorFromObject(sender, action);
			if (!tar || tar === sender) {
				sender.releaseCurrentAction();
				return;
			}
			const scr = asActor(tar);
			if (scr && !(scr.getBase(IE.IE_STATE_ID) & IE.STATE_DEAD)) {
				sender.releaseCurrentAction(); // can plunder only dead actors
				return;
			}
			if (personalDistanceScriptables(sender, tar) > (runtime.maxOperatingDistance ?? 40)) {
				moveNearerToPoint(
					sender,
					tar.Pos,
					runtime.maxOperatingDistance ?? 40,
					0 /* MNT.None */,
					runtime,
				);
				return;
			}
			while (moveItemCore(tar, sender, "", 0, 0, 0, runtime) !== 0 /* MIC.NoItem */) {}
			sender.releaseCurrentAction();
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// SetTextColor (Actions.cpp:3757–3763) — float text colors; verified (2026-11-20 sweep):
	[
		"settextcolor",
		(sender, action, runtime) => {
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			const c = Color.fromABGR(action.int0Parameter);
			gameData?.modifyColor(GUIColors.FLOAT_TXT_ACTOR, c);
			gameData?.modifyColor(GUIColors.FLOAT_TXT_INFO, c);
			gameData?.modifyColor(GUIColors.FLOAT_TXT_OTHER, c);
		},
		0,
	],
	// MoveInventory → transferinventory (Actions.cpp:4629–4645) — verified (2026-11-20 sweep):
	[
		"transferinventory",
		(sender, action, runtime) => {
			const src = runtime.matching.getScriptableFromObject(sender, action);
			if (src?.Type !== ST_ACTOR) return;
			const tar = runtime.matching.getScriptableFromObject2(sender, action);
			if (!tar || src === tar) return; // don't move to self (infinite loop)
			while (moveItemCore(src, tar, "", 0, 0, 0, runtime) !== 0 /* MIC.NoItem */) {}
		},
		0,
	],
	// SetMazeEasier (Actions.cpp:5878–5884) — pst; verified (2026-11-20 sweep):
	[
		"setmazeeasier",
		(sender, action, runtime) => {
			const value = runtime.variables.checkVariable(sender, "MAZEDIFFICULTY", "GLOBAL") ?? 0;
			if (value > 0) runtime.variables.setVariable(sender, "MAZEDIFFICULTY", value - 1, "GLOBAL");
		},
		0,
	],
	// SetMazeHarder (Actions.cpp:5886–5892) — pst; verified (2026-11-20 sweep):
	[
		"setmazeharder",
		(sender, action, runtime) => {
			const value = runtime.variables.checkVariable(sender, "MAZEDIFFICULTY", "GLOBAL") ?? 0;
			if (value < 2) runtime.variables.setVariable(sender, "MAZEDIFFICULTY", value + 1, "GLOBAL");
		},
		0,
	],
	// TransformItem (Actions.cpp:7286–7293) — reviewed against upstream (body matches).
	[
		"transformitem",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (tar?.Type !== ST_ACTOR) return;
			transformItemCore(asActor(tar), action, true);
		},
		0,
	],
	// TransformPartyItem (Actions.cpp:7295–7303) — verified (2026-11-20 sweep):
	[
		"transformpartyitem",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (!game) return;
			let i = game.getPartySize(false);
			while (i--) transformItemCore(game.getPC(i, false), action, true);
		},
		0,
	],
	// TransformItemAll (Actions.cpp:7305–7312) — verified (2026-11-20 sweep):
	[
		"transformitemall",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (tar?.Type !== ST_ACTOR) return;
			transformItemCore(asActor(tar), action, false);
		},
		0,
	],
	// TransformPartyItemAll (Actions.cpp:7314–7322) — verified (2026-11-20 sweep):
	[
		"transformpartyitemall",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (!game) return;
			let i = game.getPartySize(false);
			while (i--) transformItemCore(game.getPC(i, false), action, false);
		},
		0,
	],
	// GeneratePartyMember (Actions.cpp:7325–7342) — pst spawning; verified (2026-11-20 sweep):
	[
		"generatepartymember",
		(sender, action, runtime) => {
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			const pcs = gameData?.loadTable("bios");
			if (!pcs) return;
			const string = pcs.getRowName(action.int0Parameter);
			const game = runtime.matching.game;
			const actor = game?.findNPC(string);
			if (!actor) return;
			if (!actor.getCurrentArea()) game.getCurrentArea()?.addActor(actor, true);
			actor.setOrientation(clampToOrientation(action.int1Parameter), false);
			actor.moveTo(action.pointParameter);
			actor.die(null);
			actor.setBaseBit(IE.IE_STATE_ID, IE.STATE_DEAD, true);
		},
		0,
	],
	// SetNoOneOnTrigger (Actions.cpp:6553–6577) — verified (2026-11-20 sweep):
	[
		"setnooneontrigger",
		(sender, action, runtime) => {
			let ip;
			if (action.objects[1]) {
				ip = sender.getCurrentArea()?.getTileMap()?.getInfoPoint(action.objects[1].objectName);
			} else {
				ip = sender;
			}
			if (!ip || (ip.Type !== ST_TRIGGER && ip.Type !== ST_TRAVEL && ip.Type !== ST_PROXIMITY)) {
				return;
			}
			ip.clearTriggers();
			// reset IF_INTRAP for actors inside so subsequent triggers aren't skipped
			const nearActors = sender
				.getCurrentArea()
				?.getAllActorsInRadius(
					ip.Pos,
					GA.NO_LOS | GA.NO_DEAD | GA.NO_UNSCHEDULED,
					runtime.maxOperatingDistance ?? 40,
				);
			for (const candidate of nearActors ?? []) candidate.setInTrap(false);
		},
		0,
	],
	// UseDoor (Actions.cpp:6578–6590) — resetTargetMode + OpenDoor; verified (2026-11-20 sweep):
	[
		"usedoor",
		(sender, action, runtime) => {
			const gc = runtime.gameControl;
			if (!gc) {
				sender.releaseCurrentAction();
				return;
			}
			gc.resetTargetMode();
			lookupActionHandler("opendoor")?.(sender, action, runtime); // OpenDoor(Sender, parameters)
			sender.releaseCurrentAction(); // this is blocking, OpenDoor is not
		},
		AF_BLOCKING,
	],
	// MakeGlobalOverride (Actions.cpp:2827–2846) — replace same-scriptname global; verified (2026-11-20 sweep):
	[
		"makeglobaloverride",
		(sender, action, runtime) => {
			const act = asActor(sender);
			if (!act) return;
			const game = runtime.matching.game;
			if (!game || game.inStore(act) !== -1) return; // already global
			const target = game.findNPC(act.getScriptName());
			if (target) {
				const slot = game.inStore(target);
				game.delNPC(slot);
				target.setPersistent(-1);
			}
			game.addNPC(act);
		},
		0,
	],
	// UnMakeGlobal (Actions.cpp:2849–2861) — gemrb extension; verified (2026-11-20 sweep):
	[
		"unmakeglobal",
		(sender, action, runtime) => {
			const act = asActor(sender);
			if (!act) return;
			const game = runtime.matching.game;
			const slot = game?.inStore(act);
			if (slot >= 0) {
				game.delNPC(slot);
				act.setPersistent(-1);
			}
		},
		0,
	],
	// JoinParty (Actions.cpp:3097–3141) — verified (2026-11-20 sweep):
	["joinparty", (sender, action, runtime) => joinPartyCore(sender, action, runtime), 0],
	// JoinPartyOverride → JoinParty synonym (actionID>19 sets JP_OVERRIDE, Actions.cpp:3136) — verified (2026-11-20 sweep):
	["joinpartyoverride", (sender, action, runtime) => joinPartyCore(sender, action, runtime), 0],
	// LockScroll (Actions.cpp:2026–2033) — verified (2026-11-20 sweep):
	[
		"lockscroll",
		(sender, action, runtime) => {
			const gc = runtime.gameControl;
			if (gc) {
				gc.setScreenFlags(ScreenFlags.CenterOnActor, BitOp.OR);
				gc.setScreenFlags(ScreenFlags.AlwaysCenter, BitOp.OR);
			}
		},
		0,
	],
	// GivePartyGoldGlobal (Actions.cpp:2864–2877) — verified (2026-11-20 sweep):
	[
		"givepartygoldglobal",
		(sender, action, runtime) => {
			let gold =
				runtime.variables.checkVariable(sender, action.string0Parameter, action.string1Parameter) ??
				0;
			const act = asActor(sender);
			if (act) {
				const mygold = act.getStat(IE.IE_GOLD);
				gold >>>= 0; // ieDword gold: a negative variable caps at the actor's gold
				if (mygold >>> 0 < gold) gold = mygold;
				act.setBase(IE.IE_GOLD, act.getBase(IE.IE_GOLD) - gold); // will get saved, not adjusted
			}
			runtime.matching.game?.addGold(gold);
		},
		0,
	],
	// Kill (Actions.cpp:4023–4033) — reviewed against upstream (body matches).
	[
		"kill",
		(sender, action, runtime) => {
			const target = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!target) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const death = target.fxqueue.svc().resolveEffect({ name: "Death", opcode: -1 });
			const fx = target.fxqueue.createEffect(death, 0, 0, FX_DURATION.INSTANT_PERMANENT);
			target.fxqueue.addEffect(fx, false);
		},
		0,
	],
	// IncrementChapter (Actions.cpp:3710–3714) — verified (2026-11-20 sweep):
	[
		"incrementchapter",
		(sender, action, runtime) => {
			runtime.matching.game?.incrementChapter();
			lookupActionHandler("textscreen")?.(sender, action, runtime);
		},
		0,
	],
	// MoveToOffset (Actions.cpp:1580–1595) — reviewed against upstream (body matches).
	[
		"movetooffset",
		(sender, action) => {
			const actor = asActor(sender);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			const p = {
				x: sender.Pos.x + action.pointParameter.x,
				y: sender.Pos.y + action.pointParameter.y,
			};
			if (!actor.inMove() || actor.Destination.x !== p.x || actor.Destination.y !== p.y) {
				actor.walkTo(p, 0);
			}
			if (!actor.inMove()) {
				actor.clearPath();
				sender.releaseCurrentAction();
			}
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// SetItemFlags (Actions.cpp:4301–4332) — verified (2026-11-20 sweep):
	[
		"setitemflags",
		(sender, action, runtime) => {
			const tar = action.objects[1]
				? runtime.matching.getScriptableFromObject(sender, action)
				: sender;
			if (!tar) return;
			let myinv;
			if (tar.Type === ST_ACTOR) myinv = asActor(tar)?.inventory;
			else if (tar.Type === ST_CONTAINER) myinv = tar.inventory;
			else return;
			if (!myinv) return;
			const slot = myinv.findItem(action.resref0Parameter, 0);
			if (slot === -1) return;
			const op = action.int1Parameter ? BitOp.OR : BitOp.NAND;
			myinv.changeItemFlag(slot, action.int0Parameter, op);
		},
		0,
	],
	// UnlockScroll (Actions.cpp:2035–2042) — verified (2026-11-20 sweep):
	[
		"unlockscroll",
		(sender, action, runtime) => {
			const gc = runtime.gameControl;
			if (gc) {
				gc.setScreenFlags(ScreenFlags.CenterOnActor, BitOp.NAND);
				gc.setScreenFlags(ScreenFlags.AlwaysCenter, BitOp.NAND);
			}
		},
		0,
	],
	// SmallWaitRandom (Actions.cpp:1124–1141) — verified (2026-11-20 sweep):
	[
		"smallwaitrandom",
		(sender, action, runtime) => {
			if (!sender.CurrentActionState) {
				let random = action.int1Parameter - action.int0Parameter;
				if (random < 1) random = 1;
				sender.CurrentActionState = runtime.rand(0, random - 1) + action.int0Parameter;
			} else {
				sender.CurrentActionState--;
			}
			if (!sender.CurrentActionState) sender.releaseCurrentAction();
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// StartRainNow (Actions.cpp:5910–5913) — verified (2026-11-20 sweep):
	[
		"startrainnow",
		(sender, action, runtime) => {
			runtime.matching.game?.startRainOrSnow(false, 1 | 0x40 /* WB_RAIN | WB_RARELIGHTNING */);
		},
		0,
	],
	// StartRandomTimer (Actions.cpp:132–136) — verified (2026-11-20 sweep):
	[
		"startrandomtimer",
		(sender, action, runtime) => {
			const value =
				runtime.roll?.(1, action.int2Parameter - action.int1Parameter, action.int2Parameter - 1) ??
				0;
			sender.startTimer(action.int0Parameter, value);
		},
		0,
	],
	// StartMusic (Actions.cpp:1884–1912) — area song, mflags.ids; verified (2026-11-20 sweep):
	[
		"startmusic",
		(sender, action) => {
			if (action.int0Parameter >= 10) return; // don't break on bad values
			const map = sender.getCurrentArea();
			if (!map) return;
			let force;
			let restart;
			switch (action.int1Parameter) {
				case 1: // force switch
					force = true;
					restart = true;
					break;
				case 3: // QUICK_FADE
					force = false;
					restart = true;
					break;
				default: // 2 play / 4 SLOW_FADE
					force = false;
					restart = false;
					break;
			}
			map.playAreaSong(action.int0Parameter, restart, force);
		},
		0,
	],
	// GiveObjectGoldGlobal (Actions.cpp:2933–2942) — verified (2026-11-20 sweep):
	[
		"giveobjectgoldglobal",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const gold =
				runtime.variables.checkVariable(sender, action.string0Parameter, action.resref1Parameter) ??
				0;
			actor.setBase(IE.IE_GOLD, actor.getBase(IE.IE_GOLD) + gold);
		},
		0,
	],
	// HideAreaOnMap (Actions.cpp:5103–5111) — verified (2026-11-20 sweep):
	[
		"hideareaonmap",
		(sender, action, runtime) => {
			// WMP_ENTRY.ADJACENT so revealed bg2 areas stay unreachable from city gates
			runtime.worldmap
				?.getArea(action.resref0Parameter)
				?.setAreaStatus(WMP_ENTRY.VISIBLE | WMP_ENTRY.ADJACENT, BitOp.NAND);
		},
		0,
	],
	// RevealAreaOnMap (Actions.cpp:5092–5101) — verified (2026-11-20 sweep):
	[
		"revealareaonmap",
		(sender, action, runtime) => {
			runtime.worldmap
				?.getArea(action.resref0Parameter)
				?.setAreaStatus(WMP_ENTRY.VISIBLE | WMP_ENTRY.ADJACENT, BitOp.OR);
			runtime.displayConstantString?.(HCStrings.WorldmapChange);
		},
		0,
	],
	// SetBestWeapon (Actions.cpp:6746–6762) — verified (2026-11-20 sweep):
	[
		"setbestweapon",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) return;
			const target = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!target) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			if (withinPersonalRange(actor, target, action.int0Parameter)) {
				actor.inventory.equipBestWeapon(EQUIP.MELEE);
			} else {
				actor.inventory.equipBestWeapon(EQUIP.RANGED);
			}
		},
		0,
	],
	// XEquipItem (Actions.cpp:4391–4434) — equip to a specific slot; verified (2026-11-20 sweep):
	[
		"xequipitem",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const slot = actor.inventory.findItem(action.resref0Parameter, IE_INV_ITEM.UNDROPPABLE);
			if (slot < 0) return;
			const slot2 = action.int0Parameter;
			const equip = action.int1Parameter;
			if (equip) {
				if (slot !== slot2) {
					// swap them first, so we equip to the desired slot
					const si = actor.inventory.removeItem(slot);
					const si2 = actor.inventory.removeItem(slot2);
					actor.inventory.addSlotItem(si, slot2);
					if (si2) actor.inventory.addSlotItem(si2, slot);
				}
				actor.inventory.equipItem(slot2);
			} else {
				const si = actor.inventory.removeItem(slot);
				if (si && actor.inventory.addSlotItem(si, SLOT_ONLYINVENTORY) === ASI.FAILED) {
					const map = sender.getCurrentArea();
					if (map) map.addItemToLocation(sender.Pos, si); // drop at feet, don't destroy
				}
			}
			actor.reinitQuickSlots();
		},
		0,
	],
	// ForceSpell family (Actions.cpp:2719–2764) — Res variants are synonyms; reviewed against upstream (every SC_* flag set matches).
	[
		"forcespell",
		(s, a, r) => spellCore(s, a, SC.NOINTERRUPT | SC.SETLEVEL, r),
		AF_BLOCKING | AF_ALIVE | AF_IWD2_OVERRIDE,
	],
	[
		"forcespellpoint",
		(s, a, r) => spellPointCore(s, a, SC.NOINTERRUPT | SC.SETLEVEL, r),
		AF_BLOCKING | AF_ALIVE | AF_IWD2_OVERRIDE,
	],
	[
		"forcespellpointrange",
		(s, a, r) => spellPointCore(s, a, SC.NOINTERRUPT | SC.RANGE_CHECK, r),
		AF_BLOCKING | AF_ALIVE,
	],
	[
		"forcespellpointrangeres",
		(s, a, r) => spellPointCore(s, a, SC.NOINTERRUPT | SC.RANGE_CHECK, r),
		AF_BLOCKING | AF_ALIVE,
	],
	[
		"forcespellpointres",
		(s, a, r) => spellPointCore(s, a, SC.NOINTERRUPT | SC.SETLEVEL, r),
		AF_BLOCKING | AF_ALIVE | AF_IWD2_OVERRIDE,
	],
	[
		"forcespellrange",
		(s, a, r) => spellCore(s, a, SC.NOINTERRUPT | SC.RANGE_CHECK, r),
		AF_BLOCKING | AF_ALIVE,
	],
	[
		"forcespellrangeres",
		(s, a, r) => spellCore(s, a, SC.NOINTERRUPT | SC.RANGE_CHECK, r),
		AF_BLOCKING | AF_ALIVE,
	],
	[
		"forcespellres",
		(s, a, r) => spellCore(s, a, SC.NOINTERRUPT | SC.SETLEVEL, r),
		AF_BLOCKING | AF_ALIVE | AF_IWD2_OVERRIDE,
	],
	[
		"forcespellresnofeedback",
		(s, a, r) => spellCore(s, a, SC.NOINTERRUPT | SC.SETLEVEL, r),
		AF_BLOCKING | AF_ALIVE | AF_IWD2_OVERRIDE,
	],
	[
		"reallyforcespell",
		(s, a, r) => spellCore(s, a, SC.NOINTERRUPT | SC.SETLEVEL | SC.INSTANT, r),
		AF_BLOCKING | AF_ALIVE | AF_IWD2_OVERRIDE,
	],
	// ReallyForceSpellDead: no AF_ALIVE so dead Sender may cast
	[
		"reallyforcespelldead",
		(s, a, r) => spellCore(s, a, SC.NOINTERRUPT | SC.SETLEVEL | SC.INSTANT, r),
		AF_BLOCKING,
	],
	[
		"reallyforcespelldeadres",
		(s, a, r) => spellCore(s, a, SC.NOINTERRUPT | SC.SETLEVEL | SC.INSTANT, r),
		AF_BLOCKING,
	],
	[
		"reallyforcespelllevel",
		(s, a, r) => spellCore(s, a, SC.NOINTERRUPT | SC.SETLEVEL | SC.INSTANT, r),
		AF_BLOCKING | AF_ALIVE,
	],
	[
		"reallyforcespellpoint",
		(s, a, r) => spellPointCore(s, a, SC.NOINTERRUPT | SC.SETLEVEL | SC.INSTANT, r),
		AF_BLOCKING | AF_ALIVE,
	],
	[
		"reallyforcespellpointres",
		(s, a, r) => spellPointCore(s, a, SC.NOINTERRUPT | SC.SETLEVEL | SC.INSTANT, r),
		AF_BLOCKING | AF_ALIVE,
	],
	[
		"reallyforcespellres",
		(s, a, r) => spellCore(s, a, SC.NOINTERRUPT | SC.SETLEVEL | SC.INSTANT, r),
		AF_BLOCKING | AF_ALIVE | AF_IWD2_OVERRIDE,
	],
	// Polymorph (Actions.cpp:6143–6150) — reviewed against upstream (body matches).
	[
		"polymorph",
		(sender, action) => {
			const act = asActor(sender);
			if (act) act.setBase(IE.IE_ANIMATION_ID, action.int0Parameter);
		},
		0,
	],
	// PolymorphCopy (Actions.cpp:6152–6165) — verified (2026-11-20 sweep):
	[
		"polymorphcopy",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) return;
			const target = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!target) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			polymorphCopyCore(target, actor);
		},
		0,
	],
	// PolymorphCopyBase (Actions.cpp:6167–6180) — copies only animation ID; verified (2026-11-20 sweep):
	[
		"polymorphcopybase",
		(sender, action, runtime) => {
			const act = asActor(sender);
			if (!act) return;
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			act.setBase(IE.IE_ANIMATION_ID, actor.getBase(IE.IE_ANIMATION_ID));
		},
		0,
	],
	// ChangeAnimation (Actions.cpp:6123–6130) — verified (Actor guard, effect=true):
	[
		"changeanimation",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (actor) changeAnimationCore(actor, action.resref0Parameter, true, runtime);
		},
		0,
	],
	// ChangeAnimationNoEffect (Actions.cpp:6132–6139) — verified (Actor guard, effect=false):
	[
		"changeanimationnoeffect",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (actor) changeAnimationCore(actor, action.resref0Parameter, false, runtime);
		},
		0,
	],
	// TakeCreatureItems (Actions.cpp:4357–4387) — takeitm.ids slot types; verified (2026-11-20 sweep):
	[
		"takecreatureitems",
		(sender, action, runtime) => {
			const victim = asActor(runtime.matching.getScriptableFromObject(sender, action));
			const taker = asActor(sender);
			if (!victim || !taker) return;
			// slot types are special, see takeitm.ids; 2 EQUIPPED handled separately
			const takeItm = [SLOT.ALL, SLOT.INVENTORY, 0, SLOT.WEAPON, SLOT.ITEM];
			if (action.int0Parameter === 2) {
				const eqs = victim.inventory.getEquippedSlot();
				const slot = victim.inventory.getSlotItem(eqs);
				if (!slot) return;
				moveItemCore(victim, taker, slot.ItemResRef, 0, 0, 0, runtime);
				return;
			}
			const svc = victim.inventory.svc();
			// core->SlotTypes: the slottype.2da row count, not this inventory's slot count
			const maxCount =
				runtime.matching.game?.slotTable?.slots?.length ?? victim.inventory.getSlotCount();
			for (let i = 0; i < maxCount; i++) {
				const id = svc.querySlot(i);
				const sType = svc.querySlotType(id);
				if (!(sType & takeItm[action.int0Parameter])) continue;
				const slot = victim.inventory.getSlotItem(id);
				if (!slot) continue;
				moveItemCore(victim, taker, slot.ItemResRef, 0, 0, 0, runtime);
			}
		},
		0,
	],
	// MoveCursorPoint (Actions.cpp:6697–6702) — does nothing per IESDP; verified (2026-11-20 sweep):
	["movecursorpoint", () => {}, 0],
	// SetCutSceneBreakable (Actions.cpp:866–870) — not implemented upstream; verified (2026-11-20 sweep):
	["setcutscenebreakable", () => {}, 0],
	// PauseGame (Actions.cpp:6540–6551) — verified (2026-11-20 sweep):
	[
		"pausegame",
		(sender, action, runtime) => {
			const gc = runtime.gameControl;
			if (gc) {
				gc.setDialogueFlags(DF.FREEZE_SCRIPTS, BitOp.OR);
				runtime.displayConstantString?.(HCStrings.ScriptPaused);
			}
			sender.setWait(1); // force a wait so actions don't continue
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	// OverrideAreaDifficulty (Actions.cpp:7864–7869) — verified (2026-11-20 sweep):
	[
		"overrideareadifficulty",
		(sender, action, runtime) => {
			const map = runtime.matching.game?.getMap(action.resref0Parameter, false);
			if (!map) return;
			map.AreaDifficulty = action.int0Parameter;
		},
		0,
	],
	// ZoomLock (Actions.cpp:7894–7900) — verified (2026-11-20 sweep):
	[
		"zoomlock",
		(sender, action, runtime) => {
			runtime.gameControl?.setScalePercent(100, true);
			runtime.dictionary?.set("Zoom Lock", action.int0Parameter);
		},
		0,
	],
	// StoreZoomLevel (Actions.cpp:7929–7934) — verified (2026-11-20 sweep):
	[
		"storezoomlevel",
		(sender, action, runtime) => {
			runtime.dictionary?.set("Zoom Save", runtime.gameControl?.getScalePercent());
		},
		0,
	],
	// RestoreZoomLevel (Actions.cpp:7938–7945) — verified (2026-11-20 sweep):
	[
		"restorezoomlevel",
		(sender, action, runtime) => {
			if ((runtime.dictionary?.get("Zoom Lock") ?? 0) === 1) return;
			const gc = runtime.gameControl;
			gc?.setScalePercent(runtime.dictionary?.get("Zoom Save") ?? gc?.getScalePercent());
		},
		0,
	],
	// EnableFogDither (Actions.cpp:7345–7348) — DEBUG_SHOW_FOG_ALL=0x1800; verified (2026-11-20 sweep):
	[
		"enablefogdither",
		(sender, action, runtime) => {
			const gc = runtime.gameControl;
			if (gc) gc.debugFlags = (gc.debugFlags ?? 0) | 0x1800;
		},
		0,
	],
	// DisableFogDither (Actions.cpp:7350–7353) — verified (2026-11-20 sweep):
	[
		"disablefogdither",
		(sender, action, runtime) => {
			const gc = runtime.gameControl;
			if (gc) gc.debugFlags = (gc.debugFlags ?? 0) & ~0x1800;
		},
		0,
	],
	// EnableSpriteDither (Actions.cpp:7355–7358) — verified (2026-11-20 sweep):
	[
		"enablespritedither",
		(sender, action, runtime) => {
			runtime.ditherSprites = true;
		},
		0,
	],
	// DisableSpriteDither (Actions.cpp:7360–7363) — verified (2026-11-20 sweep):
	[
		"disablespritedither",
		(sender, action, runtime) => {
			runtime.ditherSprites = false;
		},
		0,
	],
	// KillFloatMessage (Actions.cpp:1673–1681) — verified (2026-11-20 sweep):
	[
		"killfloatmessage",
		(sender, action, runtime) => {
			let target = runtime.matching.getScriptableFromObject(sender, action);
			if (!target) target = sender;
			target.overHead.display(false, 0);
		},
		0,
	],
	// ForceMarkedSpell (Actions.cpp:5678–5685) — unconditional LastMarkedSpell
	// stamp (no HaveSpell / already-set guard, unlike SetMarkedSpell).
	// — verified, unit-tested.
	[
		"forcemarkedspell",
		(sender, action) => {
			const actor = asActor(sender);
			if (!actor) return;
			actor.objects.LastMarkedSpell = action.int0Parameter;
		},
		0,
	],
	// SetMarkedSpell (Actions.cpp:5687–5703) — verified, unit-tested.
	["setmarkedspell", (sender, action) => setMarkedSpell(sender, action.int0Parameter), 0],
	// MarkSpellAndObject (Actions.cpp:5611–5676) — MSO flags GameScript.h:44–49; verified (2026-11-20 sweep):
	[
		"markspellandobject",
		(sender, action, runtime) => {
			const me = asActor(sender);
			if (!me || me.objects.LastMarkedSpell) return;
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			} // target died on us
			const actor = asActor(tar);
			const flags = action.int0Parameter;
			const MSO_IGNORE_SEE = 1,
				MSO_IGNORE_INVALID = 2,
				MSO_RANDOM_SPELL = 4;
			const MSO_IGNORE_HAVE = 8,
				MSO_IGNORE_RANGE = 16,
				MSO_IGNORE_NULL = 32;
			if (!(flags & MSO_IGNORE_NULL) && !actor) return;
			if (!(flags & MSO_IGNORE_INVALID) && actor && actor.invalidSpellTarget()) return;
			if (!(flags & MSO_IGNORE_SEE) && actor && !canSee(sender, actor, true, 0, runtime.hasFeature))
				return;
			let len = action.string0Parameter.length;
			if (!len || len & 3) return; // only allow multiples of 4
			len = Math.floor(len / 4);
			const max = len;
			let pos = 0;
			if (flags & MSO_RANDOM_SPELL) pos = runtime.roll?.(1, len, -1) ?? 0;
			while (len--) {
				const splnum = parseInt(action.string0Parameter.substr(pos * 4, 4), 10) || 0;
				let ok = true;
				if (!(flags & MSO_IGNORE_HAVE) && !me.spellbook.haveSpellById(splnum, 0)) ok = false;
				if (ok) {
					const range = flags & MSO_IGNORE_RANGE || !actor ? 0 : distance(me, actor); // Distance(me, actor) (:5653)
					if (!(flags & MSO_IGNORE_INVALID) && actor && actor.invalidSpellTarget(splnum, me, range))
						ok = false;
				}
				if (ok) {
					// mark spell and target
					me.objects.LastMarkedSpell = splnum;
					me.objects.LastSpellTarget = tar.getGlobalID();
					break;
				}
				pos++;
				if (pos === max) pos = 0;
			}
		},
		0,
	],
	// UseItem (Actions.cpp:6820–6921) — 4 signatures — reviewed against upstream (body matches).
	[
		"useitem",
		(sender, action, runtime) => {
			const act = asActor(sender);
			if (!act) {
				sender.releaseCurrentAction();
				return;
			}
			const tar = runtime.matching.getStoredActorFromObject(sender, action);
			const target = asActor(tar);
			if (!tar) {
				sender.releaseCurrentAction();
				return;
			}
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			let Slot;
			let header;
			let flags = 0; // aura pollution is on for everyone
			if (action.resref0Parameter) {
				Slot = act.inventory.findItem(action.resref0Parameter, IE_INV_ITEM.UNDROPPABLE);
				// UseItemAbility passes both resref and slot; be stricter to deplete the right item
				if (action.int0Parameter) {
					let skip = 0;
					while (Slot !== -1 && Slot !== action.int0Parameter) {
						Slot = act.inventory.findItem(action.resref0Parameter, IE_INV_ITEM.UNDROPPABLE, ++skip);
					}
				}
				header = action.int0Parameter; // this IS in the original game code (ability)
				flags |= action.int1Parameter;
			} else {
				Slot = action.int0Parameter;
				header = action.int1Parameter; // not in the original game code
				flags |= action.int2Parameter;
			}
			if (Slot === -1) {
				sender.releaseCurrentAction();
				return;
			}
			const r = resolveItemName(act, Slot, gameData);
			if (!r.ok) {
				sender.releaseCurrentAction();
				return;
			}
			const itemres = r.itemres;
			// make sure we can still see the target
			const itm = gameData?.getItem(itemres, true);
			if (
				sender !== tar &&
				!(itm?.Flags & IE_ITEM.NO_INVIS) &&
				target &&
				target.isInvisibleTo(sender)
			) {
				sender.releaseCurrentAction();
				sender.addTrigger(new TriggerEntry(TRIGGER.targetunreachable, tar.getGlobalID()));
				runtime.displayConstantStringName?.(HCStrings.NoSeeNoCast, sender);
				return;
			}
			const hh = itm?.getExtHeader(header);
			if (!hh) {
				sender.releaseCurrentAction();
				return;
			}
			const inactive =
				(tar.getInternalFlag() & (IF.ACTIVE | IF.VISIBLE)) !== (IF.ACTIVE | IF.VISIBLE);
			const removed = target && target.getStat(IE.IE_AVATARREMOVAL);
			if (hh.Target === 3 /* TARGET_DEAD */) {
				if (
					!target ||
					target.validTarget(GA.NO_DEAD) ||
					(target.InParty === 0 && (inactive || removed)) ||
					(target.InParty && removed)
				) {
					sender.releaseCurrentAction();
					return;
				}
			} else if ((target && target.getStat(IE.IE_AVATARREMOVAL)) || inactive) {
				sender.releaseCurrentAction();
				return;
			}
			const angle = angleFromPoints(sender.Pos, tar.Pos);
			const dist = getItemDistance(itemres, header, angle, runtime);
			if (personalDistanceScriptables(sender, tar) > dist) {
				moveNearerTo(sender, tar, dist, 0, runtime);
				return;
			}
			// only one use per round; skip for our internal attack projectile
			if (!((flags & 16) /* UI_NOAURA */) && act.auraPolluted()) return;
			sender.releaseCurrentAction();
			act.useItem(Slot, header, tar, flags);
		},
		AF_BLOCKING,
	],
	// UseItemPoint (Actions.cpp:6923–6970) — verified (2026-11-20 sweep):
	[
		"useitempoint",
		(sender, action, runtime) => {
			const act = asActor(sender);
			if (!act) {
				sender.releaseCurrentAction();
				return;
			}
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			let Slot;
			let header;
			let flags;
			if (action.resref0Parameter) {
				Slot = act.inventory.findItem(action.resref0Parameter, 0);
				header = action.int0Parameter; // this IS in the original game code (ability)
				flags = action.int1Parameter;
			} else {
				Slot = action.int0Parameter;
				header = action.int1Parameter; // not in the original game code
				flags = action.int2Parameter;
			}
			if (Slot === -1) {
				sender.releaseCurrentAction();
				return;
			}
			const r = resolveItemName(act, Slot, gameData);
			if (!r.ok) {
				sender.releaseCurrentAction();
				return;
			}
			const angle = angleFromPoints(sender.Pos, action.pointParameter);
			const dist = getItemDistance(r.itemres, header, angle, runtime);
			if (personalDistance(action.pointParameter, sender) > dist) {
				moveNearerToPoint(sender, action.pointParameter, dist, 0 /* MNT.None */, runtime);
				return;
			}
			// only one use per round; skip for our internal attack projectile
			if (!((flags & 16) /* UI_NOAURA */) && act.auraPolluted()) return;
			sender.releaseCurrentAction();
			act.useItemPoint(Slot, header, action.pointParameter, flags);
		},
		AF_BLOCKING,
	],
	// Click family (Actions.cpp:7570–7638) — GEM_MB_ACTION=1; RButton names map to LButton handlers per upstream table; verified against GameScript.cpp:571–644, 826–836 (2026-11-20 sweep):
	[
		"clicklbuttonobject",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				sender.releaseCurrentAction();
				return;
			}
			clickCore(
				sender,
				{ Pos: tar.Pos, Button: 1, Down: true, repeats: 1 },
				action.int0Parameter,
				runtime,
			);
		},
		AF_BLOCKING,
	],
	[
		"clicklbuttonpoint",
		(sender, action, runtime) => {
			clickCore(
				sender,
				{ Pos: action.pointParameter, Button: 1, Down: true, repeats: 1 },
				action.int0Parameter,
				runtime,
			);
		},
		AF_BLOCKING,
	],
	[
		"clickrbuttonobject",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				sender.releaseCurrentAction();
				return;
			}
			clickCore(
				sender,
				{ Pos: tar.Pos, Button: 1, Down: true, repeats: 1 },
				action.int0Parameter,
				runtime,
			);
		},
		AF_BLOCKING,
	],
	[
		"clickrbuttonpoint",
		(sender, action, runtime) => {
			clickCore(
				sender,
				{ Pos: action.pointParameter, Button: 1, Down: true, repeats: 1 },
				action.int0Parameter,
				runtime,
			);
		},
		AF_BLOCKING,
	],
	[
		"doubleclicklbuttonobject",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				sender.releaseCurrentAction();
				return;
			}
			clickCore(
				sender,
				{ Pos: tar.Pos, Button: 1, Down: true, repeats: 2 },
				action.int0Parameter,
				runtime,
			);
		},
		AF_BLOCKING,
	],
	[
		"doubleclicklbuttonpoint",
		(sender, action, runtime) => {
			clickCore(
				sender,
				{ Pos: action.pointParameter, Button: 1, Down: true, repeats: 2 },
				action.int0Parameter,
				runtime,
			);
		},
		AF_BLOCKING,
	],
	[
		"doubleclickrbuttonobject",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				sender.releaseCurrentAction();
				return;
			}
			clickCore(
				sender,
				{ Pos: tar.Pos, Button: 1, Down: true, repeats: 2 },
				action.int0Parameter,
				runtime,
			);
		},
		AF_BLOCKING,
	],
	[
		"doubleclickrbuttonpoint",
		(sender, action, runtime) => {
			clickCore(
				sender,
				{ Pos: action.pointParameter, Button: 1, Down: true, repeats: 2 },
				action.int0Parameter,
				runtime,
			);
		},
		AF_BLOCKING,
	],
	// NIDSpecial3–12 (GameScript.cpp table) — internal hacks aliasing existing handlers; verified against GameScript.cpp:571–644, 826–836 (2026-11-20 sweep):
	["nidspecial3", (s, a, r) => attackAction(s, a, r), AF_BLOCKING | AF_DIRECT | AF_ALIVE],
	[
		"nidspecial4",
		(s, a, r) => lookupActionHandler("protectobject")?.(s, a, r),
		AF_BLOCKING | AF_DIRECT | AF_ALIVE,
	],
	[
		"nidspecial5",
		(s, a, r) => lookupActionHandler("useitem")?.(s, a, r),
		AF_BLOCKING | AF_DIRECT | AF_ALIVE,
	],
	[
		"nidspecial6",
		(s, a, r) => spellCore(s, a, SC.NO_DEAD | SC.RANGE_CHECK | SC.DEPLETE | SC.AURA_CHECK, r),
		AF_BLOCKING | AF_DIRECT | AF_ALIVE,
	],
	[
		"nidspecial7",
		(s, a, r) => spellCore(s, a, SC.NO_DEAD | SC.RANGE_CHECK | SC.AURA_CHECK, r),
		AF_BLOCKING | AF_DIRECT | AF_ALIVE,
	],
	[
		"nidspecial8",
		(s, a, r) => spellPointCore(s, a, SC.RANGE_CHECK | SC.DEPLETE | SC.AURA_CHECK, r),
		AF_BLOCKING | AF_ALIVE,
	],
	// NIDSpecial9 → ToggleDoor (GameScript.cpp table); verified against GameScript.cpp:571–644, 826–836 (2026-11-20 sweep):
	["nidspecial9", (s, a, r) => toggleDoor(s, a, r), AF_BLOCKING],
	// nidspecial10/11/12 (NoAction) live in DialogLinks after nidspecial1 to avoid prefix-shadow
	// UseContainer (Actions.cpp:5799–5862) — verified (2026-11-20 sweep):
	[
		"usecontainer",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			// "cannot use container in dialog or cutscene" — but upstream tests only the cutscene
			if (runtime.inCutSceneMode?.()) {
				sender.releaseCurrentAction();
				return;
			}
			const container = runtime.getCurrentContainer?.(actor);
			if (!container) {
				// Actions.cpp:5817 — only Interface::SetCurrentContainer (Interface.cpp:3494–3501)
				// arms this for the first selected PC, so a command from an unselected actor
				// (or one superseded by a new selection) lands here and must say so.
				runtime.log?.(
					"warning",
					`UseContainer: no container selected for ${sender.getScriptName?.()}`,
				);
				sender.releaseCurrentAction();
				return;
			}
			if (action.int2Parameter > 20) {
				runtime.log?.(
					"warning",
					`UseContainer: could not get close enough to container ${container.getScriptName?.()}`,
				); // Actions.cpp:5822
				sender.releaseCurrentAction(); // could not get close enough
				return;
			}
			const distance = personalDistanceScriptables(sender, container);
			let needed = runtime.maxOperatingDistance ?? 40;
			// give up the strictness after 10 retries from the same spot
			if (!action.int2Parameter) {
				action.int1Parameter = distance;
				action.int2Parameter = 1;
			} else if (action.int1Parameter === distance) {
				action.int2Parameter++;
			} else {
				action.int1Parameter = distance;
			}
			if (container.containerType === IE_CONTAINER_PILE && action.int2Parameter < 10) {
				needed = 0; // less than a search square (width)
			}
			if (distance <= needed) {
				if (!container.tryUnlock(actor)) {
					runtime.displayMsgAtLocation?.(HCStrings.ContLocked, container, actor);
					sender.releaseCurrentAction();
					return;
				}
				actor.setModal(Modal.None);
				if (container.Trapped) {
					container.addTrigger(new TriggerEntry(TRIGGER.opened, actor.getGlobalID()));
				} else {
					container.addTrigger(new TriggerEntry(TRIGGER.harmlessopened, actor.getGlobalID()));
				}
				container.triggerTrap?.(0, actor.getGlobalID());
				runtime.setCurrentContainer?.(actor, container, true);
				sender.releaseCurrentAction();
				return;
			}
			moveNearerTo(sender, container, needed, 1 /* MNT.NoRelease */, runtime);
		},
		AF_BLOCKING,
	],
	// ForceUseContainer (Actions.cpp:5865–5876) — verified (2026-11-20 sweep):
	[
		"forceusecontainer",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar || tar.Type !== ST_ACTOR) {
				sender.releaseCurrentAction();
				return;
			}
			const newaction = runtime.generateAction("UseContainer()");
			tar.addActionInFront(newaction);
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	// Berserk (Actions.cpp:5038–5068) — verified (2026-11-20 sweep):
	[
		"berserk",
		(sender, action, runtime) => {
			const act = asActor(sender);
			if (!act) return;
			const map = sender.getCurrentArea();
			if (!map) return;
			let target;
			if (!act.getStat(IE.IE_BERSERKSTAGE2) && runtime.rand?.(0, 1)) {
				// anyone
				target = getNearestEnemyOf(map, act, ORIGIN_SEES_ENEMY, runtime.hasFeature);
			} else {
				target = getNearestOf(map, act, ORIGIN_SEES_ENEMY, runtime.hasFeature);
			}
			if (!target) {
				sender.setWait(6);
			} else {
				// generate attack action
				const newaction = runtime.generateActionDirect("NIDSpecial3()", target);
				if (newaction) sender.addActionInFront(newaction);
			}
			sender.releaseCurrentAction();
		},
		AF_ALIVE,
	],
	// StartSong (Actions.cpp:1861–1880) — music playlist seams; verified (2026-11-20 sweep):
	[
		"startsong",
		(sender, action, runtime) => {
			// the force play logic should be handled by SwitchPlayList
			const poi = runtime.getMusicPlaylist?.(action.int0Parameter);
			if (poi == null || poi === "*") return; // IsStar
			// if fade parameter is force, force the music, otherwise schedule for next
			const force = action.int1Parameter === 1;
			const ret = runtime.switchPlayList?.(poi, force);
			if (ret) runtime.disableMusicPlaylist?.(action.int0Parameter);
		},
		0,
	],
	// SetCreatureAreaFlag (Actions.cpp:3742–3754) — verified (2026-11-20 sweep):
	[
		"setcreatureareaflag",
		(sender, action) => {
			const actor = asActor(sender);
			if (!actor) return;
			actor.setMCFlag(action.int0Parameter, action.int1Parameter ? BitOp.OR : BitOp.NAND);
		},
		0,
	],
	// RemoveSpell (Actions.cpp:5455–5481) — reviewed against upstream (body matches).
	[
		"removespell",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) return;
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			const r = resolveSpellName(action, gameData);
			if (!r.ok) return;
			const spellRes = r.spellRes;
			// resref present → type in int0; else spell number in int0, type in int1
			const type = action.resref0Parameter ? action.int0Parameter : action.int1Parameter;
			if (type === 2) {
				// remove spell from both book and memorization
				actor.spellbook.removeSpell(spellRes);
				return;
			}
			// type==1 remove only from memorization; type==0 deplete only
			actor.spellbook.unmemorizeSpell(spellRes, !type, 2);
		},
		0,
	],
	// ResetPlayerAI (Actions.cpp:921–933) — verified (2026-11-20 sweep):
	[
		"resetplayerai",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			const partyAI = gameData?.loadTable("partyai", true);
			if (!partyAI) return;
			const defaultAI = partyAI.queryField(actor.getScriptName(), "AI_SCRIPT");
			actor.setScript(defaultAI, AI_SCRIPT_LEVEL, false);
		},
		0,
	],
	// SetLeavePartyDialogFile (Actions.cpp:3676–3695) — verified (2026-11-20 sweep):
	[
		"setleavepartydialogfile",
		(sender, action, runtime) => {
			const act = asActor(sender);
			if (!act) return;
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			const pdtable = gameData?.loadTable("pdialog");
			if (!pdtable) return;
			const scriptname = act.getScriptName();
			if (pdtable.getRowIndex(scriptname) !== TABLE_NPOS) {
				let resRef;
				if (runtime.matching.game?.expansion === 5 /* GAME_TOB */) {
					resRef = pdtable.queryField(scriptname, "25POST_DIALOG_FILE");
				} else {
					resRef = pdtable.queryField(scriptname, "POST_DIALOG_FILE");
				}
				act.setDialog(resRef);
			}
		},
		0,
	],
	// SetCursorState (Actions.cpp:827–839) — CS_HIDEGUI=16 — reviewed against upstream (body matches).
	// r1145: cursor feedback goes through the canonical WindowManager instance
	// (core->GetWindowManager) and core->config.MouseFeedback, not a host seam.
	[
		"setcursorstate",
		(sender, action, runtime) => {
			const active = action.int0Parameter;
			runtime.matching.game?.setControlStatus(16 /* CS_HIDEGUI */, active ? BitOp.OR : BitOp.NAND);
			const wm = getWindowManager();
			if (active) {
				wm?.setCursorFeedback(CursorFeedback.MOUSE_NONE);
			} else {
				wm?.setCursorFeedback(getConfig()?.MouseFeedback ?? CursorFeedback.MOUSE_ALL);
			}
		},
		0,
	],
	// TextScreen (Actions.cpp:3698–3709) — PauseState.On=1, PF_QUIET=1, EF_TEXTSCREEN=8192 — reviewed against upstream (body matches).
	[
		"textscreen",
		(sender, action, runtime) => {
			runtime.setPause?.(1 /* PauseState.On */, 1 /* PF_QUIET */);
			// bg2 sometimes calls IncrementChapter("") right after a TextScreen, so don't cancel out
			if (action.resref0Parameter) {
				const game = runtime.matching.game;
				if (game) game.textScreen = action.resref0Parameter;
			}
			runtime.setEventFlag?.(8192 /* EF_TEXTSCREEN */);
		},
		0,
	],
	// NIDSpecial2 (Actions.cpp:2241–2308) — worldmap travel hack; verified (2026-11-20 sweep):
	[
		"nidspecial2",
		(sender, action, runtime) => {
			let actor = asActor(sender);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			const game = runtime.matching.game;
			if (!game.everyoneStopped()) {
				sender.setWait(game.time?.defaultTicksPerSec ?? 1); // wait for a while
				return;
			}
			const map = actor.getCurrentArea();
			if (!game.everyoneNearPoint(map, actor.Pos, ENP.CanMove | ENP.Familiars)) {
				// we abort the command, everyone should be here
				// game->Ticks, the clock Map's own LastGoCloser check uses (was gameTime)
				if (map.lastGoCloser < game.Ticks) {
					runtime.displayMsgCentered?.(HCStrings.WholeParty, GUIColors.WHITE);
					map.lastGoCloser = game.Ticks + (game.time?.round_size ?? 0);
				}
				sender.releaseCurrentAction();
				return;
			}
			// travel direction passed to guiscript; notoriously flaky — try other party members too
			let direction = sender.getCurrentArea()?.whichEdge(actor.Pos) ?? WMPDirection.NONE;
			if (direction === WMPDirection.NONE) {
				const directions = [-1, -1, -1, -1];
				for (let i = 0; i < game.getPartySize(false); i++) {
					actor = game.getPC(i, false);
					if (actor === sender) continue;
					const partydir = actor.getCurrentArea()?.whichEdge(actor.Pos) ?? WMPDirection.NONE;
					if (partydir !== WMPDirection.NONE) directions[partydir]++;
				}
				let best = 0;
				for (let i = 1; i < 4; ++i) {
					if (directions[i] > directions[best]) best = i;
				}
				if (directions[best] !== -1) direction = best;
			}
			// pst enables worldmap travel only after visiting the lower ward
			const keyAreaVisited =
				runtime.hasFeature(GFFlags.TEAM_MOVEMENT) &&
				runtime.variables.checkVariable(sender, "AR0500_Visited", "GLOBAL") === 1;
			if (direction === WMPDirection.NONE && !keyAreaVisited) {
				sender.releaseCurrentAction();
				return;
			}
			// pst ignores the direction and dumps you to the FROMMAP entrance
			if (direction === WMPDirection.NONE && keyAreaVisited) direction = WMPDirection.WEST;
			runtime.openTravelWindow?.(direction);
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	// ChangeAIType (Actions.cpp:1010–1053) — objectFields → base stats by object.ids names; verified (2026-11-20 sweep):
	[
		"changeaitype",
		(sender, action, runtime) => {
			const scr = asActor(sender);
			if (!scr) return;
			const ob = action.objects[1];
			if (!ob) return;
			const names = runtime.matching.objectIDSTableNames;
			for (let i = 0; i < MAX_OBJECT_FIELDS; i++) {
				const val = ob.objectFields[i];
				if (!val) continue;
				const name = names[i];
				if (name === "ea") {
					scr.setBase(IE.IE_EA, val);
				} else if (name === "general") {
					scr.setBase(IE.IE_GENERAL, val);
				} else if (name === "race") {
					scr.setBase(IE.IE_RACE, val);
				} else if (name === "class") {
					scr.setBase(IE.IE_CLASS, val);
				} else if (name === "gender") {
					scr.setBase(IE.IE_SEX, val);
				} else if (name === "specific") {
					scr.setBase(IE.IE_SPECIFIC, val);
				} else if (name === "align") {
					scr.setBase(IE.IE_ALIGNMENT, val);
				}
			}
		},
		0,
	],
	// SetNamelessDeath (Actions.cpp:7711–7720) — PST nameless respawn; verified (2026-11-20 sweep):
	[
		"setnamelessdeath",
		(sender, action) => {
			const area = `AR${String(action.int0Parameter).padStart(4, "0")}`;
			const sp = sender.getCurrentArea()?.INISpawn;
			if (!sp) return;
			sp.setNamelessDeath(area, action.pointParameter, action.int1Parameter);
		},
		0,
	],
	// SetNamelessDeathParty (Actions.cpp:7722–7729) — verified (2026-11-20 sweep):
	[
		"setnamelessdeathparty",
		(sender, action) => {
			const sp = sender.getCurrentArea()?.INISpawn;
			if (!sp) return;
			sp.setNamelessDeathParty(action.pointParameter, action.int0Parameter); // int is reserved
		},
		0,
	],
	// ChangeStoreMarkup (Actions.cpp:6408–6435) — iwd2; store seams; verified (2026-11-20 sweep):
	[
		"changestoremarkup",
		(sender, action, runtime) => {
			let has_current = false;
			let current;
			let owner;
			let store = runtime.getCurrentStore?.();
			if (!store) {
				store = runtime.setCurrentStore?.(action.resref0Parameter, 0);
			} else if (!resRefEquals(store.Name, action.resref0Parameter)) {
				// not the current store, we need some dirty hack
				has_current = true;
				current = store.Name;
				owner = store.getOwnerID();
				store = runtime.setCurrentStore?.(action.resref0Parameter, 0);
			}
			if (!store) return;
			store.SellMarkup = action.int0Parameter;
			store.BuyMarkup = action.int1Parameter;
			store.DepreciationRate = action.int2Parameter; // additional markup (depreciation)
			runtime.closeCurrentStore?.(); // will also save it
			if (has_current) {
				// setting back old store (this will save our current store)
				runtime.setCurrentStore?.(current, owner);
			}
		},
		0,
	],
	// PlaySequence (Actions.cpp:2166–2170) — verified (2026-11-20 sweep):
	[
		"playsequence",
		(sender, action, runtime) => {
			playSequenceCore(sender, action, action.int0Parameter, runtime);
		},
		0,
	],
	// PlaySequenceGlobal (Actions.cpp:2173–2177) — value from a variable; verified (2026-11-20 sweep):
	[
		"playsequenceglobal",
		(sender, action, runtime) => {
			const value = runtime.variables.checkVariable(sender, action.string0Parameter);
			playSequenceCore(sender, action, value, runtime);
		},
		0,
	],
	// PlaySoundPoint (Actions.cpp:1945–1949) — spatial audio; verified (2026-11-20 sweep):
	[
		"playsoundpoint",
		(sender, action, runtime) => {
			runtime.playSound?.(sender, action.string0Parameter, action.pointParameter);
		},
		0,
	],
	// PlaySoundNotRanged (Actions.cpp:1951–1955) — screen action audio; verified (2026-11-20 sweep):
	[
		"playsoundnotranged",
		(sender, action, runtime) => {
			runtime.playSound?.(sender, action.string0Parameter);
		},
		0,
	],
	// PickLock (Actions.cpp:2520–2569) — verified (2026-11-20 sweep):
	[
		"picklock",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				sender.releaseCurrentAction();
				return;
			}
			let dist;
			let p;
			if (tar.Type === ST_DOOR) {
				if (tar.isOpen()) {
					// door is already open
					sender.releaseCurrentAction();
					return;
				}
				const r = tar.getClosestApproach(actor);
				p = r.point;
				dist = r.distance;
			} else if (tar.Type === ST_CONTAINER) {
				p = tar.Pos;
				dist = distance(p, actor); // Distance(*p, Sender) (:2549), not personal
			} else {
				sender.releaseCurrentAction();
				return;
			}
			const locked = tar.isLocked();
			// SetOrientation(Pos, *p, false): the from/to overload. This passed the Point as the
			// orientation value, corrupting the facing of every lockpicker
			actor.setOrientationFromPoints(actor.Pos, p, false);
			const maxDist = runtime.maxOperatingDistance ?? 40;
			if (dist <= maxDist) {
				if (locked) tar.tryPickLock(actor);
			} else {
				moveNearerToPoint(sender, p, maxDist, 0 /* MNT.None */, runtime);
				return;
			}
			sender.setWait(1);
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	// PickUpItem (Actions.cpp:6361–6406) — from GUIScript with trivial changes; verified (2026-11-20 sweep):
	[
		"pickupitem",
		(sender, action, runtime) => {
			const scr = asActor(sender);
			if (!scr) return;
			const map = scr.getCurrentArea();
			const c = map?.getPile(scr.Pos);
			if (!c) return; // this shouldn't happen, but prepare for the worst
			const Slot = c.inventory.findItem(action.resref0Parameter, 0);
			if (Slot < 0) return;
			const res = runtime.canMoveItem?.(c.inventory.getSlotItem(Slot));
			if (!res) return; // cannot move
			const item = c.removeItem(Slot, 0);
			if (!item) return;
			if (res !== -1) {
				// it is gold and we got the party pool
				if (scr.isInExtendedParty()) {
					runtime.matching.game.partyGold += res;
				} else {
					scr.setBase(IE.IE_GOLD, scr.getBase(IE.IE_GOLD) + res);
				}
				return;
			}
			let receiver = scr;
			if (scr.getBase(IE.IE_EA) === IE.EA_FAMILIAR) {
				receiver = runtime.matching.game.findPC(1);
			}
			const r = receiver.inventory.addSlotItem(item, SLOT_ONLYINVENTORY);
			if (r !== ASI.SUCCESS) {
				c.addItem(item); // putting it back
			}
		},
		0,
	],
	// PlaySequenceTimed (Actions.cpp:2115–2131) — pst; verified (2026-11-20 sweep):
	[
		"playsequencetimed",
		(sender, action, runtime) => {
			const tar = action.objects[1]
				? runtime.matching.getScriptableFromObject(sender, action)
				: sender;
			const actor = asActor(tar);
			if (!actor) return;
			actor.setStance(action.int0Parameter);
			actor.setWait(action.int1Parameter);
		},
		0,
	],
	// StaticPalette (Actions.cpp:2104–2112) — verified (2026-11-20 sweep):
	[
		"staticpalette",
		(sender, action) => {
			const anim = sender.getCurrentArea()?.getAnimation(action.objects[1]?.objectNameVar);
			if (!anim) return;
			anim.setPalette(action.resref0Parameter);
		},
		0,
	],
	// WaitAnimation (Actions.cpp:2134–2151) — iwd2; verified (2026-11-20 sweep):
	[
		"waitanimation",
		(sender, action, runtime) => {
			let tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) tar = sender;
			const actor = asActor(tar);
			if (!actor) return;
			// HACK: avoid too long waits due to buggy AI evaluation
			const roundSize = runtime.matching.game?.time?.round_size ?? 0;
			if (actor.getStance() !== action.int0Parameter || action.int1Parameter > roundSize) {
				sender.releaseCurrentAction();
				return;
			}
			action.int1Parameter++;
		},
		AF_BLOCKING,
	],
	// MoveToCenterOfScreen (Actions.cpp:1560–1578) — verified (2026-11-20 sweep):
	[
		"movetocenterofscreen",
		(sender, action, runtime) => {
			const actor = asActor(sender);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			const vp = runtime.gameControl?.getViewport();
			const p = vp?.center();
			if (!p) return;
			if (!actor.inMove?.() || actor.Destination.x !== p.x || actor.Destination.y !== p.y) {
				actor.walkTo(p, IF.NOINT);
			}
			if (!actor.inMove?.()) {
				// we should probably instead keep retrying until we reach dest
				actor.interrupt();
				actor.clearPath();
				sender.releaseCurrentAction();
			}
		},
		AF_BLOCKING,
	],
	// PickPockets (Actions.cpp:4647–4789) — FT_MISC=32, XP_PICKPOCKET=3, Verbal PickedPocket=69; verified (2026-11-21 sweep):
	[
		"pickpockets",
		(sender, action, runtime) => {
			const snd = asActor(sender);
			if (!snd) {
				Log(LogLevel.WARNING, "PickPockets", "{} is not an actor", sender.getScriptName());
				sender.releaseCurrentAction();
				return;
			}
			const tar = runtime.matching.getStoredActorFromObject(sender, action);
			const scr = asActor(tar);
			if (!scr) {
				Log(LogLevel.WARNING, "PickPockets", "{} has no pickpocket target", sender.getScriptName());
				sender.releaseCurrentAction();
				return;
			}
			const map = sender.getCurrentArea();
			if (!map) {
				Log(LogLevel.WARNING, "PickPockets", "{} has no current area", sender.getScriptName());
				sender.releaseCurrentAction();
				return;
			}
			// Actions.cpp:4668 uses PersonalDistance(Scriptable*, Scriptable*), counting both circles.
			if (personalDistanceScriptables(sender, tar) > 10) {
				moveNearerTo(sender, tar, 10, 0, runtime);
				return;
			}
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			let turnHostile = runtime.hasFeature(GFFlags.STEAL_IS_ATTACK);
			let reportFailure = runtime.hasFeedback?.(32 /* FT_MISC */) ?? false;
			let breakInvisibility = true;
			const ppBehave = gameData?.loadTable("ppbehave", true);
			if (ppBehave) {
				turnHostile = ppBehave.queryFieldSigned("TURN_HOSTILE", "VALUE") === 1;
				reportFailure = reportFailure && ppBehave.queryFieldSigned("REPORT_FAILURE", "VALUE") === 1;
				breakInvisibility = ppBehave.queryFieldSigned("BREAK_INVISIBILITY", "VALUE") === 1;
			}
			// Port addition (specs/logging.md): each PickPockets outcome is logged
			// under the "PickPockets" owner (steal category); upstream is silent.
			const ppLog = (level, outcome, extra = {}) =>
				logData(
					level,
					"PickPockets",
					{ thief: sender.getScriptName(), victim: scr.getScriptName(), outcome, ...extra },
					"{} pickpockets {}: {}",
					sender.getScriptName(),
					scr.getScriptName(),
					outcome,
				);
			if (scr.getStat(IE.IE_EA) > IE.EA_EVILCUTOFF) {
				ppLog(LogLevel.MESSAGE, "hostile target");
				if (reportFailure) runtime.displayMsgAtLocation?.(HCStrings.PickpocketEvil, sender, sender);
				sender.releaseCurrentAction();
				return;
			}
			// determine slot to steal from and potentially adjust difficulty
			let slot = -1;
			if (runtime.randomNumValue & 3 || scr.getStat(IE.IE_GOLD) <= 0) {
				slot = scr.inventory.findStealableItem();
			}
			let checkDC = 50;
			const slotStealDC = gameData?.loadTable("sltsteal", true);
			if (slotStealDC && slot !== -1) {
				const realSlot = scr.inventory.svc().querySlot(slot);
				checkDC = slotStealDC.queryFieldSigned(realSlot, 0);
			}
			let skill = snd.getStat(IE.IE_PICKPOCKET);
			const tgt = scr.getStat(IE.IE_PICKPOCKET);
			let check;
			if (runtime.hasFeature(GFFlags.RULES_3ED)) {
				skill = snd.getSkill(IE.IE_PICKPOCKET);
				const roll = runtime.roll?.(1, 20, 0) ?? 0;
				const level = scr.getXPLevel(true);
				const wismod = scr.getAbilityBonus(IE.IE_WIS);
				// ~Pick pocket check. (10 + skill w/Dex bonus) %d vs. ((d20 + level) + Wisdom) %d + %d.~
				runtime.displaymsg?.displayRollStringName(
					ieStrRef.ROLL12,
					GUIColors.LIGHTGREY,
					snd,
					10 + skill,
					roll + level,
					wismod,
				);
				check = 10 + skill > roll + level + wismod;
				if (skill === 0) check = true; // a trained skill, make sure we fail
			} else {
				// the original engine has no random here
				if (tgt !== 255) {
					skill -= tgt;
					skill += snd.luckyRoll(1, 100, 0);
				} else {
					skill = 0;
				}
				check = skill < checkDC;
			}
			if (check) {
				// noticed attempt
				ppLog(LogLevel.MESSAGE, "noticed", { skill, checkDC });
				if (reportFailure) runtime.displayMsgAtLocation?.(HCStrings.PickpocketFail, sender, sender);
				if (breakInvisibility) {
					snd.setModal(Modal.None);
					snd.cureInvisibility();
				}
				if (turnHostile && !runtime.hasFeature(GFFlags.HAS_EE_EFFECTS)) {
					scr.attackedBy(snd);
				} else {
					tar.addTrigger(new TriggerEntry(TRIGGER.pickpocketfailed, snd.getGlobalID()));
				}
				sender.releaseCurrentAction();
				return;
			}
			let ret = 0; // MIC.NoItem
			if (slot !== -1) {
				const item = scr.inventory.removeItem(slot);
				const rc = snd.inventory.addSlotItem(item, SLOT_ONLYINVENTORY);
				if (rc !== ASI.SUCCESS) {
					map.addItemToLocation(snd.Pos, item);
					ret = -1; // MIC.Full
				}
			}
			if (ret === 0) {
				// go for money too
				let money = 0;
				if (scr.getStat(IE.IE_GOLD) > 0) {
					money = (runtime.randomNumValue % scr.getStat(IE.IE_GOLD)) + 1;
				}
				if (!money) {
					// no stuff to steal
					ppLog(LogLevel.MESSAGE, "nothing to steal");
					if (reportFailure)
						runtime.displayMsgAtLocation?.(HCStrings.PickpocketNone, sender, sender);
					sender.releaseCurrentAction();
					return;
				}
				const item = new CREItem();
				const created = createItemCore(
					item,
					(runtime.gameData ?? runtime.matching.game?.services?.gameData)?.GoldResRef ??
						"MISC07" /* core->GoldResRef */,
					money,
					0,
					0,
					0,
					itemCoreSvc(runtime),
				);
				// Actions.cpp:4771–4773 reports creation failure before debiting the victim.
				if (!created) {
					ppLog(LogLevel.ERROR, "could not create stolen gold", { money });
					sender.releaseCurrentAction();
					return;
				}
				scr.setBase(IE.IE_GOLD, scr.getBase(IE.IE_GOLD) - money);
				if (ASI.SUCCESS !== snd.inventory.addSlotItem(item, SLOT_ONLYINVENTORY)) {
					map.addItemToLocation(snd.Pos, item); // drop it at my feet
					ret = -1; // MIC.Full
				}
			}
			if (runtime.hasFeedback?.(32 /* FT_MISC */)) {
				runtime.displayMsgAtLocation?.(HCStrings.PickpocketDone, sender, sender);
			}
			ppLog(LogLevel.MESSAGE, ret === -1 ? "stolen (dropped: inventory full)" : "stolen", { slot });
			runtime.displayStringCoreVC?.(snd, 69 /* Verbal.PickedPocket */, DSF.CONSOLE);
			const xp = gameData?.getXPBonus(3 /* XP_PICKPOCKET */, scr.getXPLevel(1)) ?? 0;
			runtime.matching.game?.shareXP(xp, 1 /* SX_DIVIDE */);
			if (ret === -1 && snd.InParty) {
				if (!runtime.hasFeature(GFFlags.PST_STATE_FLAGS))
					snd.verbalConstant(Verbal.InventoryFull /* was 110; Actor.h: 68 */, 1);
				if (reportFailure)
					runtime.displayMsgAtLocation?.(HCStrings.PickpocketInventoryFull, sender, sender);
			}
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	// TakeItemList (Actions.cpp:4792–4807) — gemrb extension; verified (2026-11-20 sweep):
	[
		"takeitemlist",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar || tar.Type !== ST_ACTOR) return;
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			const tab = gameData?.loadTable(action.resref0Parameter);
			if (!tab) return;
			const rows = tab.getRowCount();
			for (let i = 0; i < rows; ++i) {
				moveItemCore(tar, sender, tab.queryField(i, 0), 0, IE_INV_ITEM.UNSTEALABLE, 0, runtime);
			}
		},
		0,
	],
	// TakeItemListParty (Actions.cpp:4809–4824) — verified (2026-11-20 sweep):
	[
		"takeitemlistparty",
		(sender, action, runtime) => {
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			const tab = gameData?.loadTable(action.resref0Parameter);
			if (!tab) return;
			const game = runtime.matching.game;
			const rows = tab.getRowCount();
			for (let i = 0; i < rows; ++i) {
				let j = game.getPartySize(false);
				while (j--) {
					const tar = game.getPC(j, false);
					moveItemCore(tar, sender, tab.queryField(i, 0), 0, IE_INV_ITEM.UNSTEALABLE, 0, runtime);
				}
			}
		},
		0,
	],
	// TakeItemListPartyNum (Actions.cpp:4826–4853) — verified (2026-11-20 sweep):
	[
		"takeitemlistpartynum",
		(sender, action, runtime) => {
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			const tab = gameData?.loadTable(action.resref0Parameter);
			if (!tab) return;
			const game = runtime.matching.game;
			const rows = tab.getRowCount();
			let count = action.int0Parameter;
			for (let i = 0; i < rows; ++i) {
				let j = game.getPartySize(false);
				while (j--) {
					const tar = game.getPC(j, false);
					const res = moveItemCore(
						tar,
						sender,
						tab.queryField(i, 0),
						0,
						IE_INV_ITEM.UNSTEALABLE,
						0,
						runtime,
					);
					if (res === 1 /* MIC.GotItem */) {
						j++;
						count--;
					}
					if (!count) break;
				}
			}
			if (count === 1) {
				// grant the default table item to the Sender in regular games
				// (keep the string/resref union intact on the cloned record)
				const granted = defineStringUnion({ ...action });
				granted.resref0Parameter = tab.queryDefault();
				lookupActionHandler("createitem")?.(sender, granted, runtime);
			}
		},
		0,
	],
	// IncrementKillStat (Actions.cpp:7386–7402) — beasts.ini killvar; verified (2026-11-20 sweep):
	[
		"incrementkillstat",
		(sender, action, runtime) => {
			const ini = runtime.beastsINI?.();
			if (!ini) return;
			const key = String(action.int0Parameter);
			const cstr = ini.getKeyAsString?.(key, "killvar");
			if (!cstr) return;
			const value = runtime.variables.checkVariable(sender, cstr, "GLOBAL") + 1;
			runtime.variables.setVariable(sender, cstr, value, "GLOBAL");
		},
		0,
	],
	// AmbientActivate (Actions.cpp:2068–2071) — verified (2026-11-20 sweep):
	[
		"ambientactivate",
		(sender, action, runtime) => {
			ambientActivateCore(sender, action, action.int0Parameter, runtime);
		},
		0,
	],
	// SetApparentName (Actions.cpp:3993–4001) — verified (2026-11-20 sweep; SetName maps here):
	[
		"setapparentname",
		(sender, action, runtime) => {
			const target = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!target) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			target.setName(action.int0Parameter, 1);
		},
		0,
	],
	// SetRegularName (Actions.cpp:4003–4011) — verified (2026-11-20 sweep):
	[
		"setregularname",
		(sender, action, runtime) => {
			const target = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!target) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			target.setName(action.int0Parameter, 2);
		},
		0,
	],
	// SetToken2DA (Actions.cpp:7665–7681) — GemRB specific; verified (2026-11-20 sweep):
	[
		"settoken2da",
		(sender, action, runtime) => {
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			const tm = gameData?.loadTable(action.resref0Parameter);
			if (!tm) return;
			const count = tm.getRowCount();
			for (let i = 0; i < count; i++) {
				// roll a random number between 0 and column #
				const j = (runtime.rand ?? RAND)(0, tm.getColumnCount(i) - 1);
				const tokenname = tm.getRowName(i);
				// core->GetTokenDictionary()[tokenname] = StringFromTLK(cell) (Actions.cpp:7679): the
				// cell text itself. This wrote a property onto the Map and looked the cell up in the TLK
				runtime.tokenDictionary.set(tokenname, tm.queryField(i, j));
			}
		},
		0,
	],
	// Synonyms from the actionnames table (GameScript.cpp); verified against the actionnames table (2026-11-21 sweep):
	["setname", (s, a, r) => lookupActionHandler("setapparentname")?.(s, a, r), 0],
	["setapparentnamestrref", (s, a, r) => lookupActionHandler("setapparentname")?.(s, a, r), 0],
	["setregularnamestrref", (s, a, r) => lookupActionHandler("setregularname")?.(s, a, r), 0],
	["setcorpseenabled", (s, a, r) => lookupActionHandler("ambientactivate")?.(s, a, r), 0],
	["fadefromblack", (s, a, r) => lookupActionHandler("fadefromcolor")?.(s, a, r), 0],
	["fadetoblack", (s, a, r) => lookupActionHandler("fadetocolor")?.(s, a, r), 0],
	["resetfogofwar", (s, a, r) => lookupActionHandler("undoexplore")?.(s, a, r), 0],
	["setanimstate", (s, a, r) => lookupActionHandler("playsequence")?.(s, a, r), AF_ALIVE],
	["setsequence", (s, a, r) => lookupActionHandler("playsequence")?.(s, a, r), 0],
	["setdialog", (s, a, r) => lookupActionHandler("setdialogue")?.(s, a, r), 0],
	["setdialogrange", (s, a, r) => lookupActionHandler("setdialoguerange")?.(s, a, r), 0],
	["setnowaitx", () => {}, 0], // a stub in ees too
	// More actionnames-table synonyms (GameScript.cpp); verified against the actionnames table (2026-11-20 sweep):
	["useitemability", (s, a, r) => lookupActionHandler("useitem")?.(s, a, r), AF_BLOCKING],
	["useitemslot", (s, a, r) => lookupActionHandler("useitem")?.(s, a, r), AF_BLOCKING],
	["useitemslotability", (s, a, r) => lookupActionHandler("useitem")?.(s, a, r), AF_BLOCKING],
	["useitempointslot", (s, a, r) => lookupActionHandler("useitempoint")?.(s, a, r), AF_BLOCKING],
	[
		"movetoobjectoffset",
		(s, a, r) => lookupActionHandler("movetoobject")?.(s, a, r),
		AF_BLOCKING | AF_ALIVE,
	],
	[
		"movetosavedlocationn",
		(s, a, r) => lookupActionHandler("movetosavedlocation")?.(s, a, r),
		AF_MERGESTRINGS | AF_BLOCKING,
	],
	["vequip", (s, a, r) => lookupActionHandler("setarmourlevel")?.(s, a, r), 0],
	// SetWorldmap (Actions.cpp:7857–7860) — verified (2026-11-20 sweep):
	[
		"setworldmap",
		(sender, action, runtime) => {
			runtime.updateWorldMap?.(action.resref0Parameter);
		},
		0,
	],
	// StorePartyLocation (Actions.cpp:1525–1536) — verified (2026-11-20 sweep):
	[
		"storepartylocations",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			for (let i = 0; i < game.getPartySize(false); i++) {
				const act = game.getPC(i, false);
				const gle = game.getSavedLocationEntry(i);
				if (act && gle) {
					gle.x = act.Pos.x;
					gle.y = act.Pos.y;
					gle.area = act.AreaName;
				}
			}
		},
		0,
	],
	// RestorePartyLocation (Actions.cpp:1538–1558) — verified (2026-11-20 sweep):
	[
		"restorepartylocations",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			if (
				partyLocationsPending(game, game.getSavedLocationCount(), (i) =>
					game.getSavedLocationEntry(i),
				)
			)
				return ACTION_DEFERRED;
			for (let i = 0; i < game.getPartySize(false); i++) {
				const act = game.getPC(i, false);
				if (act) {
					let gle;
					if (game.getSavedLocationCount() <= i) {
						// no location: actor joined after the save; reuse the last valid location
						gle = game.getSavedLocationEntry(game.getSavedLocationCount() - 1);
					} else {
						gle = game.getSavedLocationEntry(i);
					}
					if (gle) moveBetweenAreasCore(game, act, gle.area, { x: gle.x, y: gle.y }, -1, true);
				}
			}
			// presumably this is correct
			game.clearSavedLocations();
		},
		0,
	],
	// SelectWeaponAbility (Actions.cpp:6786–6818) — MAX_QUICKWEAPONSLOT=8, MAX_QUICKITEMSLOT=5 — reviewed against upstream (body matches).
	[
		"selectweaponability",
		(sender, action, runtime) => {
			const scr = asActor(sender);
			if (!scr) return;
			let slot = action.int0Parameter;
			const slotType = scr.inventory.svc().querySlotType(slot);
			// weapon
			if (slotType & SLOT.WEAPON) {
				slot = Inventory.getWeaponQuickSlot(slot);
				if (slot < 0 || slot >= 8 /* MAX_QUICKWEAPONSLOT */) return;
				// nothing to do? Then don't disrupt by reequipping
				if (
					slot === scr.inventory.getEquipped() &&
					action.int1Parameter === scr.inventory.getEquippedHeader()
				)
					return;
				scr.setEquippedQuickSlot(slot, action.int1Parameter);
				runtime.setEventFlag?.(8 /* EF_ACTION */);
				return;
			}
			// quick item
			if (slotType & SLOT.ITEM) {
				slot -= Inventory.getQuickSlot();
				if (slot < 0 || slot >= 5 /* MAX_QUICKITEMSLOT */) return;
				if (scr.PCStats) {
					scr.PCStats.QuickItemHeaders[slot] = action.int1Parameter;
				}
			}
		},
		0,
	],
	// PlayBardSong (Actions.cpp:6003–6013) — songs array Actions.cpp:6002; verified (2026-11-20 sweep):
	[
		"playbardsong",
		(sender, action) => {
			const actor = asActor(sender);
			const songIdx = action.int0Parameter;
			if (!actor || songIdx < 0 || songIdx > 5) return;
			const songs = ["SPIN151", "SPIN144", "SPIN145", "SPIN146", "SPIN147", "SPIN148"];
			actor.setModalSpell(Modal.BattleSong, songs[songIdx]);
			actor.setModal(Modal.BattleSong);
		},
		AF_ALIVE,
	],
	// Debug (Actions.cpp:3821–3825) — verified (2026-11-20 sweep):
	[
		"debug",
		(sender, action, runtime) => {
			runtime.setDebugMode?.(action.int0Parameter);
			runtime.log?.("warning", `DEBUG: ${action.string0Parameter}`);
		},
		0,
	],
	// More actionnames-table synonyms (GameScript.cpp); verified against the actionnames table (2026-11-20 sweep):
	[
		"changecurrentscript",
		(s, a, r) => lookupActionHandler("changeaiscript")?.(s, a, r),
		AF_SCRIPTLEVEL,
	],
	["changedialog", (s, a, r) => lookupActionHandler("changedialogue")?.(s, a, r), 0],
	["debugoutput", (s, a, r) => lookupActionHandler("debug")?.(s, a, r), 0],
	["log", (s, a, r) => lookupActionHandler("debug")?.(s, a, r), 0],
	["fullhealex", (s, a, r) => lookupActionHandler("fullheal")?.(s, a, r), 0],
	["giveexperience", (s, a, r) => lookupActionHandler("addxpobject")?.(s, a, r), 0],
	["givegoldforce", (s, a, r) => lookupActionHandler("createpartygold")?.(s, a, r), 0],
	["giveitemcreate", (s, a, r) => lookupActionHandler("createitem")?.(s, a, r), 0],
	["incrementinternal", (s, a, r) => lookupActionHandler("incinternal")?.(s, a, r), 0],
	["layhands", () => {}, 0], // broken in released engines; a spell is cleaner
	[
		"playdeadinterruptable",
		(s, a, r) => lookupActionHandler("playdeadinterruptible")?.(s, a, r),
		AF_BLOCKING | AF_ALIVE,
	],
	["playsong", (s, a, r) => lookupActionHandler("startsong")?.(s, a, r), 0],
	["setcutscenelite", (s, a, r) => lookupActionHandler("setcursorstate")?.(s, a, r), 0],
	["reserved", () => {}, 0],
	// QuitGame (Actions.cpp:4912–4920) — verified (2026-11-20 sweep):
	[
		"quitgame",
		(sender, action, runtime) => {
			lookupActionHandler("clearallactions")?.(sender, action, runtime);
			runtime.dictionary?.set("QuitGame1", action.int0Parameter);
			runtime.dictionary?.set("QuitGame2", action.int1Parameter);
			runtime.dictionary?.set("QuitGame3", action.int2Parameter);
			runtime.setNextScript?.("QuitGame");
		},
		0,
	],
	// DemoEnd (Actions.cpp:4923–4931) — BG2 demo end; verified (2026-11-20 sweep):
	[
		"demoend",
		(sender, action, runtime) => {
			lookupActionHandler("clearallactions")?.(sender, action, runtime);
			runtime.dictionary?.set("QuitGame1", 0);
			runtime.dictionary?.set("QuitGame2", 0);
			runtime.dictionary?.set("QuitGame3", -1);
			runtime.setNextScript?.("QuitGame");
		},
		0,
	],
	// FloatMessageFixed (Actions.cpp:1706–1709) — verified (2026-11-20 sweep):
	[
		"floatmessagefixed",
		(sender, action, runtime) => {
			floatMessageAtPoint(sender, action.pointParameter, action.int0Parameter, runtime);
		},
		0,
	],
	// FloatMessageRnd (Actions.cpp:1724–1738) — verified (2026-11-20 sweep):
	[
		"floatmessagernd",
		(sender, action, runtime) => {
			let target = runtime.matching.getScriptableFromObject(sender, action);
			if (!target) target = sender;
			const strList = (
				runtime.gameData ?? runtime.matching.game?.services?.gameData
			)?.SrcManager?.getSrc(action.resref0Parameter); // gamedata->SrcManager (was an unset runtime.srcManager);
			if (!strList || strList.isEmpty?.()) return;
			runtime.displayStringCore?.(target, strList.randomRef?.(), DSF.CONSOLE | DSF.HEAD);
		},
		0,
	],
	// More actionnames-table synonyms (GameScript.cpp); verified against the actionnames table (2026-11-20 sweep):
	["displaystringheaddead", (s, a, r) => lookupActionHandler("displaystringhead")?.(s, a, r), 0],
	["floatmessage", (s, a, r) => lookupActionHandler("displaystringhead")?.(s, a, r), 0],
	["displaystringnonamedlg", (s, a, r) => lookupActionHandler("displaystringnoname")?.(s, a, r), 0],
	["displaystringpoint", (s, a, r) => lookupActionHandler("floatmessagefixed")?.(s, a, r), 0],
	["displaystringpointlog", (s, a, r) => lookupActionHandler("floatmessagefixed")?.(s, a, r), 0],
	["endgame", (s, a, r) => lookupActionHandler("quitgame")?.(s, a, r), 0],
	["gameover", (s, a, r) => lookupActionHandler("quitgame")?.(s, a, r), 0],
	["gotostartscreen", (s, a, r) => lookupActionHandler("quitgame")?.(s, a, r), 0],
	["losegame", (s, a, r) => lookupActionHandler("quitgame")?.(s, a, r), 0],
	[
		"setleavepartydialoguefile",
		(s, a, r) => lookupActionHandler("setleavepartydialogfile")?.(s, a, r),
		0,
	],
	// TakeObjectGoldGlobal (Actions.cpp:2922–2930) — verified (2026-11-20 sweep):
	[
		"takeobjectgoldglobal",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const gold = actor.getBase(IE.IE_GOLD);
			actor.setBase(IE.IE_GOLD, 0);
			runtime.variables.setVariable(
				sender,
				action.variable0Parameter,
				gold,
				action.resref1Parameter,
			);
		},
		0,
	],
	// SaveLocation (Actions.cpp:979–985) — verified (2026-11-20 sweep):
	[
		"saveplace",
		(sender, action, runtime) => {
			if (!action.variable0Parameter) action.variable0Parameter = "LOCALSsavedlocation";
			runtime.variables.setPointVariable(sender, action.string0Parameter, action.pointParameter);
		},
		0,
	],
	// ReturnToSavedPlace → ReturnToSavedLocation (Actions.cpp:1360–1384) — verified (2026-11-20 sweep):
	[
		"returntosavedplace",
		(sender, action, runtime) => {
			let tar = runtime.matching.getScriptableFromObject(sender, action, GA.NO_DEAD);
			if (!tar) tar = sender;
			const actor = asActor(tar);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			const p = new Point(actor.getBase(IE.IE_SAVEDXPOS), actor.getBase(IE.IE_SAVEDYPOS));
			if (p.x === 0 && p.y === 0) {
				sender.releaseCurrentAction();
				return;
			}
			if (!actor.inMove?.() || actor.Destination.x !== p.x || actor.Destination.y !== p.y) {
				actor.walkTo(p, 0);
			}
			if (!actor.inMove?.()) {
				actor.clearPath();
				sender.releaseCurrentAction();
			}
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// MoveGlobalsTo (Actions.cpp:698–731) — verified (2026-11-20 sweep):
	[
		"moveglobalsto",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			// Actions.cpp:698–711 loads the destination synchronously for the first
			// matching PC. Wait before mutating any roster while resources prepare.
			const destination = action.resref1Parameter;
			if (destination && game.services.prepareScriptTravel) {
				for (let n = game.getPartySize(false); n--; ) {
					const pc = game.getPC(n, false);
					if (
						resRefEquals(pc.AreaName, action.resref0Parameter) &&
						!resRefEquals(pc.getCurrentArea()?.getScriptRef() ?? "", destination) &&
						!game.getMap(destination, false) &&
						game.services.prepareScriptTravel(destination, pc) === "pending"
					)
						return ACTION_DEFERRED;
				}
			}
			let i = game.getPartySize(false);
			while (i--) {
				const tar = game.getPC(i, false);
				if (!resRefEquals(tar.AreaName, action.resref0Parameter)) continue;
				// party members are always moved immediately
				moveBetweenAreasCore(game, tar, action.resref1Parameter, action.pointParameter, -1, true);
			}
			i = game.getNPCCount();
			while (i--) {
				const tar = game.getNPC(i);
				if (!resRefEquals(tar.AreaName, action.resref0Parameter)) continue;
				// if the actor is currently in a loaded area, remove it from there
				const map = tar.getCurrentArea();
				if (map) map.removeActor(tar);
				tar.AreaName = action.resref1Parameter;
				// if the destination area is currently loaded, move the actor there now
				if (game.findMap(tar.AreaName) >= 0) {
					moveBetweenAreasCore(game, tar, action.resref1Parameter, action.pointParameter, -1, true);
				}
			}
		},
		0,
	],
	// CreateItemNumGlobal (Actions.cpp:4261–4296) — verified (2026-11-20 sweep):
	[
		"createitemglobal",
		(sender, action, runtime) => {
			let myinv;
			if (sender.Type === ST_ACTOR || sender.Type === ST_CONTAINER) {
				myinv = sender.inventory;
			} else {
				return;
			}
			const value = runtime.variables.checkVariable(sender, action.string0Parameter);
			const item = new CREItem();
			if (!createItemCore(item, action.resref1Parameter, value, 0, 0, 0, itemCoreSvc(runtime)))
				return;
			if (sender.Type === ST_CONTAINER) {
				myinv.addItem(item);
				return;
			}
			if (ASI.SUCCESS !== myinv.addSlotItem(item, SLOT_ONLYINVENTORY)) {
				const map = sender.getCurrentArea();
				map?.addItemToLocation(sender.Pos, item); // drop it at my feet
				if (sender.InParty)
					sender.verbalConstant(Verbal.InventoryFull /* was 110; Actor.h: 68 */, 1);
			}
		},
		0,
	],
	// SaveGame (Actions.cpp:6194–6212). Boot routes requests through the host's save storage.
	[
		"savegame",
		(sender, action, runtime) => {
			if (runtime.hasFeature(GFFlags.STRREF_SAVEGAME)) {
				const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
				let basename = "Auto-Save";
				const tab = gameData?.loadTable("savegame");
				if (tab) basename = runtime.getString?.(tab.queryDefault()) ?? basename;
				const str = runtime.getString?.(action.int0Parameter) ?? "";
				runtime.requestSaveGame?.(`${basename} - ${str}`);
			} else {
				runtime.requestSaveGame?.(action.int0Parameter);
			}
		},
		0,
	],
	["finalsave", (s, a, r) => lookupActionHandler("savegame")?.(s, a, r), 0],
	// MoveToExpansion (Actions.cpp:654–660) — verified (2026-11-20 sweep):
	[
		"movetoexpansion",
		(sender, action, runtime) => {
			runtime.matching.game?.setExpansion(action.int0Parameter);
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	// MoveToCampaign (Actions.cpp:7877–7881) — not implemented upstream; verified (2026-11-20 sweep):
	[
		"movetocampaign",
		(sender, action, runtime) => {
			runtime.log?.("error", "MoveToCampaign is not implemented yet!");
			runtime.updateWorldMap?.(action.resref0Parameter);
		},
		AF_BLOCKING,
	],
	// ReturnToSavedLocationDelete (Actions.cpp:1418–1445) — verified (2026-11-20 sweep):
	[
		"returntosavedlocationdelete",
		(sender, action, runtime) => {
			let tar = runtime.matching.getScriptableFromObject(sender, action, GA.NO_DEAD);
			if (!tar) tar = sender;
			const actor = asActor(tar);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			const p = new Point(actor.getBase(IE.IE_SAVEDXPOS), actor.getBase(IE.IE_SAVEDYPOS));
			actor.setBase(IE.IE_SAVEDXPOS, 0);
			actor.setBase(IE.IE_SAVEDYPOS, 0);
			if (p.x === 0 && p.y === 0) {
				sender.releaseCurrentAction();
				return;
			}
			if (!actor.inMove?.() || actor.Destination.x !== p.x || actor.Destination.y !== p.y) {
				actor.walkTo(p, 0);
			}
			if (!actor.inMove?.()) {
				actor.clearPath();
				sender.releaseCurrentAction();
			}
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// EndCredits (Actions.cpp:4877–4886) — verified (2026-11-20 sweep):
	[
		"endcredits",
		(sender, action, runtime) => {
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			if (gameData?.exists?.("25ecred", SClassID.IE_2DA_CLASS_ID, true)) {
				// ToB
				runtime.executeString?.(sender, 'TextScreen("25ecred")');
			} else {
				runtime.playMovie?.("credits");
				lookupActionHandler("quitgame")?.(sender, action, runtime);
			}
		},
		0,
	],
	// ExpansionEndCredits (Actions.cpp:4889–4905) — verified (2026-11-20 sweep):
	[
		"expansionendcredits",
		(sender, action, runtime) => {
			runtime.playMovie?.("ecredit");
			// end the game for HoW-only runs, else teleport back to Kuldahar for full iwd runs
			const howOnly = runtime.variables.checkVariable(sender, "JOIN_POSSE", "GLOBAL") === 0;
			if (howOnly) {
				lookupActionHandler("quitgame")?.(sender, action, runtime);
			} else {
				const game = runtime.matching.game;
				game.movePCs("ar2109", { x: 275, y: 235 }, -1);
				game.moveFamiliars("ar2109", { x: 275, y: 235 }, -1);
			}
		},
		0,
	],
	// ExitPocketPlane (Actions.cpp:663–696) — verified (2026-11-20 sweep):
	[
		"exitpocketplane",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			const count = game.getPlaneLocationCount();
			if (partyLocationsPending(game, count, (i) => game.getPlaneLocationEntry(i)))
				return ACTION_DEFERRED;
			const first = game.getPC(0, false) && count ? game.getPlaneLocationEntry(0) : null;
			if (first && familiarsTravelPending(game, first.area)) return ACTION_DEFERRED;
			let pos = { x: 0, y: 0 };
			let area = "";
			const cnt = game.getPartySize(false);
			for (let i = 0; i < cnt; i++) {
				const act = game.getPC(i, false);
				if (act) {
					let gle;
					if (game.getPlaneLocationCount() <= i) {
						// no location: actor joined after the save; reuse the last valid location
						gle = game.getPlaneLocationEntry(game.getPlaneLocationCount() - 1);
					} else {
						gle = game.getPlaneLocationEntry(i);
					}
					if (!gle) continue;
					// save player1 location for familiar movement
					if (!i) {
						pos = { x: gle.x, y: gle.y };
						area = gle.area;
					}
					moveBetweenAreasCore(game, act, gle.area, { x: gle.x, y: gle.y }, -1, true);
				}
			}
			// move familiars; don't clear locations!
			game.moveFamiliars(area, pos, -1);
		},
		0,
	],
	// DestroyAllEquipment (Actions.cpp:3913–3919) — verified (2026-11-20 sweep):
	[
		"destroyallequipment",
		(sender) => {
			const inv =
				sender.Type === ST_ACTOR
					? asActor(sender)?.inventory
					: sender.Type === ST_CONTAINER
						? sender.inventory
						: null;
			inv?.destroyItem("", 0, ~0); // destroy any and all
		},
		0,
	],
	// DestroyAllDestructableEquipment (Actions.cpp:3930–3942) — verified (2026-11-20 sweep):
	[
		"destroyalldestructableequipment",
		(sender, action) => {
			const inv =
				sender.Type === ST_ACTOR
					? asActor(sender)?.inventory
					: sender.Type === ST_CONTAINER
						? sender.inventory
						: null;
			// bits are from itemflag.ids, identical to Item flags, not CREItem
			let flags = action.int0Parameter | IE_INV_ITEM.DESTRUCTIBLE;
			if (flags & IE_ITEM.INV_USABLE /* IE_ITEM_ADAMANTINE */) {
				flags = (flags | IE_INV_ITEM.ADAMANTINE) & ~IE_ITEM.INV_USABLE;
			}
			inv?.destroyItem("", flags, ~0);
		},
		0,
	],
	[
		"destroyallfragileequipment",
		(s, a, r) => lookupActionHandler("destroyalldestructableequipment")?.(s, a, r),
		0,
	],
	// DestroyPartyItem (Actions.cpp:3958–3975) — verified (2026-11-20 sweep):
	[
		"destroypartyitem",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			let i = game.getPartySize(false);
			const count = action.int0Parameter ? 0 : 1;
			while (i--) {
				const inv = game.getPC(i, false)?.inventory;
				if (!inv) continue;
				const res = inv.destroyItem(action.resref0Parameter, 0, count);
				if (count === 1 && res) break;
			}
		},
		0,
	],
	// UnloadArea (Actions.cpp:4014–4020) — verified (2026-11-20 sweep):
	[
		"unloadarea",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			const map = game.findMap(action.resref0Parameter);
			if (map >= 0) game.delMap(map, action.int0Parameter);
		},
		0,
	],
	// StartStore (Actions.cpp:5428–5437) — verified (2026-11-20 sweep):
	[
		"startstore",
		(sender, action, runtime) => {
			if (runtime.getCurrentStore?.()) return;
			runtime.setCurrentStore?.(action.resref0Parameter, sender.getGlobalID());
			runtime.setEventFlag?.(256 /* EF_OPENSTORE */);
			sender.releaseCurrentAction();
		},
		0,
	],
	// StartCutScene (Actions.cpp:851–855) — evaluate a fresh script — reviewed against upstream (body matches).
	[
		"startcutscene",
		(sender, action, runtime) => {
			runtime.startCutScene?.(action.resref0Parameter, sender, action.int0Parameter);
		},
		0,
	],
	["startcutsceneex", (s, a, r) => lookupActionHandler("startcutscene")?.(s, a, r), 0],
	// DestroyGroundPiles (Actions.cpp:7841–7855) — verified (2026-11-20 sweep):
	[
		"destroygroundpiles",
		(sender) => {
			const map = sender.getCurrentArea();
			if (!map) return;
			const tm = map.getTileMap();
			const piles = tm.getContainers();
			for (let i = piles.length; i--; ) {
				const pile = piles[i];
				if (pile.containerType !== IE_CONTAINER_PILE) continue;
				pile.inventory.destroyItem("", 0, ~0); // destroy any and all
				pile.removeItem(0, 0); // force ground icon refresh
				tm.cleanupContainer(pile);
			}
		},
		0,
	],
	// CopyGroundPilesTo (Actions.cpp:5936–5962) — verified (2026-11-20 sweep):
	[
		"copygroundpilesto",
		(sender, action, runtime) => {
			const map = sender.getCurrentArea();
			const othermap = runtime.matching.game.getMap(action.resref0Parameter, false);
			if (!map || !othermap) return;
			for (const pile of map.getTileMap().getContainers()) {
				if (pile.containerType !== IE_CONTAINER_PILE) continue;
				// pointParameter.IsInvalid() is (-1,-1) (Region.h:44); (0,0) is a valid target point
				const pp = action.pointParameter;
				const pos = !pp || (pp.x === -1 && pp.y === -1) ? pile.Pos : pp;
				const otherPile = othermap.getPile(pos);
				if (!otherPile) continue;
				// transfer the pile to the other container
				let i = pile.inventory.getSlotCount();
				while (i--) {
					const item = pile.removeItem(i, 0);
					if (item) otherPile.addItem(item);
				}
			}
		},
		0,
	],
	// More actionnames-table synonyms (GameScript.cpp); verified against the actionnames table (2026-11-20 sweep):
	[
		"spellwait",
		(s, a, r) => lookupActionHandler("spell")?.(s, a, r),
		AF_BLOCKING | AF_ALIVE | AF_IWD2_OVERRIDE,
	],
	["staticsequence", (s, a, r) => lookupActionHandler("playsequence")?.(s, a, r), 0],
	// ForceRandomEncounter (Actions.cpp:7795–7809) — verified (2026-11-20 sweep):
	[
		"forcerandomencounter",
		(sender, action, runtime) => {
			const worldMap = runtime.worldmap;
			const link = worldMap?.getLink(
				sender.getCurrentArea()?.getScriptName(),
				action.resref0Parameter,
			);
			if (!link) return;
			if (action.variable1Parameter) {
				link.DestEntryPoint = action.variable1Parameter;
				runtime.matching.game.randomEncounterEntry = action.variable1Parameter;
			}
			worldMap.setEncounterArea(action.resref0Parameter, link);
			runtime.matching.game.randomEncounterArea = action.resref0Parameter;
		},
		0,
	],
	[
		"forcerandomencounterentry",
		(s, a, r) => lookupActionHandler("forcerandomencounter")?.(s, a, r),
		0,
	],
	// ReturnToStartLocation (Actions.cpp:1447–1471) — iwd2; verified (2026-11-20 sweep):
	[
		"returntostartloc",
		(sender, action, runtime) => {
			let tar = runtime.matching.getScriptableFromObject(sender, action, GA.NO_DEAD);
			if (!tar) tar = sender;
			const actor = asActor(tar);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			const p = actor.HomeLocation;
			if (!p || (p.x === 0 && p.y === 0)) {
				sender.releaseCurrentAction();
				return;
			}
			if (!actor.inMove?.() || actor.Destination.x !== p.x || actor.Destination.y !== p.y) {
				actor.walkTo(p, 0, action.int0Parameter);
			}
			if (!actor.inMove?.()) {
				actor.clearPath();
				sender.releaseCurrentAction();
			}
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// FloatMessageFixedRnd (Actions.cpp:1712–1722) — unused in the original; verified (2026-11-20 sweep):
	[
		"floatmessagefixedrnd",
		(sender, action, runtime) => {
			const strList = (
				runtime.gameData ?? runtime.matching.game?.services?.gameData
			)?.SrcManager?.getSrc(action.resref0Parameter); // gamedata->SrcManager (was an unset runtime.srcManager);
			if (!strList || strList.isEmpty?.()) return;
			floatMessageAtPoint(sender, action.pointParameter, strList.randomRef?.(), runtime);
		},
		0,
	],
	// ActivatePortalCursor (Actions.cpp:6642–6663) — PORTAL_CURSOR=1 (Scriptable.h:44); verified (2026-11-20 sweep):
	[
		"activateportalcursor",
		(sender, action) => {
			const ip = action.objects[1]
				? sender.getCurrentArea()?.getTileMap()?.getInfoPoint(action.objects[1].objectNameVar)
				: sender;
			if (!ip) return;
			if (ip.Type !== ScriptableType.ST_PROXIMITY && ip.Type !== ScriptableType.ST_TRAVEL) return;
			if (action.int0Parameter)
				ip.Trapped |= 1; // PORTAL_CURSOR
			else ip.Trapped &= ~1;
		},
		0,
	],
	// EnablePortalTravel (Actions.cpp:6665–6686) — PORTAL_TRAVEL=2 (Scriptable.h:45); verified (2026-11-20 sweep):
	[
		"enableportaltravel",
		(sender, action) => {
			const ip = action.objects[1]
				? sender.getCurrentArea()?.getTileMap()?.getInfoPoint(action.objects[1].objectNameVar)
				: sender;
			if (!ip) return;
			if (ip.Type !== ScriptableType.ST_PROXIMITY && ip.Type !== ScriptableType.ST_TRAVEL) return;
			if (action.int0Parameter)
				ip.Trapped |= 2; // PORTAL_TRAVEL
			else ip.Trapped &= ~2;
		},
		0,
	],
	// CutSceneID (Actions.cpp:857–861) — shouldn't get called — reviewed against upstream (body matches).
	[
		"cutsceneid",
		(sender, action, runtime) => {
			runtime.log?.("debug", `CutSceneID was called by ${sender.getScriptName()}!`);
		},
		0,
	],
	// deathmatchposition* are nullptr stubs in the actionnames table (GameScript.cpp:604–606): upstream warns "Unknown" once, then NoAction; verified (2026-11-21 sweep):
	["deathmatchpositionarea", () => {}, 0],
	["deathmatchpositionglobal", () => {}, 0],
	["deathmatchpositionlocal", () => {}, 0],
	// SoundActivate (Actions.cpp:2056–2064) — reviewed against upstream (body matches).
	[
		"soundactivate",
		(sender, action, runtime) => {
			const ambientmgr = runtime.ambientManager;
			if (action.int0Parameter) ambientmgr?.activate(action.objects[1]?.objectName);
			else ambientmgr?.deactivate(action.objects[1]?.objectName);
		},
		0,
	],
	// AttachTransitionToDoor (Actions.cpp:6111–6120) — verified (2026-11-20 sweep):
	[
		"attachtransitiontodoor",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (tar?.Type !== ST_DOOR) return;
			tar.LinkedInfo = action.variable0Parameter;
		},
		0,
	],
	// FixEngineRoom (Actions.cpp:5899–5908) — verified (2026-11-20 sweep):
	[
		"fixengineroom",
		(sender, action, runtime) => {
			const value = runtime.variables.checkVariable(sender, "EnginInMaze", "GLOBAL");
			if (value) {
				runtime.variables.setVariable(sender, "EnginInMaze", 0, "GLOBAL");
				// works only because the engine room exit depends only on EnginInMaze
				runtime.guiScriptEngine?.runFunction("Maze", "CustomizeArea");
			}
		},
		0,
	],
	// TriggerWalkTo (Actions.cpp:1473–1482) — verified (2026-11-20 sweep):
	[
		"triggerwalkto",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action, 0);
			if (!tar) {
				sender.releaseCurrentAction();
				return;
			}
			moveToObjectCore(sender, action, 0, false, runtime);
			tar.addTrigger(new TriggerEntry(TRIGGER.walkedtotrigger, sender.getGlobalID()));
		},
		AF_BLOCKING | AF_ALIVE,
	],
	// More actionnames-table synonyms / stubs (GameScript.cpp:503, 540, 900, 1064); verified (2026-11-21 sweep):
	["addmapnotecolor", (s, a, r) => lookupActionHandler("addmapnote")?.(s, a, r), 0],
	["buystuff", () => {}, 0],
	["stopjoinrequests", () => {}, 0],
	["resetjoinrequests", () => {}, 0],
	// ExportParty (Actions.cpp:6182–6192) — verified (2026-11-20 sweep):
	[
		"exportparty",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			let i = game.getPartySize(false);
			while (i--) {
				const actor = game.getPC(i, false);
				const fname = `${action.string0Parameter}${i + 1}`;
				runtime.writeCharacter?.(fname, actor);
			}
			runtime.displayConstantString?.(HCStrings.Exported, GUIColors.XPCHANGE);
		},
		0,
	],
	// FakeEffectExpiryCheck (Actions.cpp:6766–6775) — verified (2026-11-20 sweep):
	[
		"fakeeffectexpirycheck",
		(sender, action, runtime) => {
			const target = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!target) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			target.fxqueue.removeExpiredEffects(action.int0Parameter * target.svc().defaultTicksPerSec);
		},
		0,
	],
	// MultiPlayerSync (Actions.cpp:7744–7747) — verified (2026-11-20 sweep):
	[
		"multiplayersync",
		(sender) => {
			sender.setWait(2);
		},
		0,
	],
	// More actionnames-table synonyms (GameScript.cpp); verified against the actionnames table (2026-11-20 sweep):
	["calllightning", (s, a, r) => lookupActionHandler("kill")?.(s, a, r), 0],
	["dropinventoryexexclude", (s, a, r) => lookupActionHandler("dropinventoryex")?.(s, a, r), 0],
	["sinisterpoof", (s, a, r) => lookupActionHandler("createvisualeffect")?.(s, a, r), 0],
	["tomsstringdisplayer", (s, a, r) => lookupActionHandler("displaymessage")?.(s, a, r), 0],
	["polymorphex", (s, a, r) => lookupActionHandler("polymorph")?.(s, a, r), 0],
	// SetZoomViewport (Actions.cpp:7904–7925) — verified (2026-11-20 sweep):
	[
		"setzoomviewport",
		(sender, action, runtime) => {
			if ((runtime.dictionary?.get("Zoom Lock") ?? 0) === 1) return;
			const gc = runtime.gameControl;
			const gcWidth = runtime.windowManager?.getGameWindow?.()?.Frame?.w ?? 640;
			const newWidth = action.pointParameter.x;
			let bestScale = -1;
			let minDiff = (gcWidth * 150) / 100 - newWidth;
			for (let i = 0; i < 27; i++) {
				const scale = 20 + i * 5; // mimicking GameControl::GetScalePercent()
				if ((gcWidth * scale) / 100 - newWidth < minDiff) {
					minDiff = (gcWidth * scale) / 100 - newWidth;
					bestScale = scale;
				}
			}
			if (bestScale !== -1) gc?.setScalePercent(bestScale, true);
		},
		0,
	],
	// TriggerActivation (Actions.cpp:535–559) — reviewed against upstream (body matches).
	[
		"triggeractivation",
		(sender, action, runtime) => {
			let ip = sender;
			if (action.objects[1]) {
				ip = runtime.matching.getScriptableFromObject(sender, action);
			}
			if (!ip || (ip.Type !== ST_TRIGGER && ip.Type !== ST_TRAVEL && ip.Type !== ST_PROXIMITY)) {
				return;
			}
			if (action.int0Parameter !== 0) {
				ip.Flags &= ~256; // TRAP_DEACTIVATED
				if (ip.trapResets?.()) {
					ip.Trapped = 1;
					sender.addTrigger(new TriggerEntry(TRIGGER.reset, ip.getGlobalID()));
				}
			} else {
				ip.Flags |= 256; // TRAP_DEACTIVATED
			}
		},
		0,
	],
	// MoveContainerContents (Actions.cpp:5964–5998) — verified (2026-11-20 sweep):
	[
		"movecontainercontents",
		(sender, action, runtime) => {
			const game = runtime.matching.game;
			let map1 = sender.getCurrentArea();
			let map2 = map1;
			let con1;
			let con2;
			// container names may carry area prefixes, eg "BD0120*Imoen_import_eq"
			let parts = (action.string0Parameter ?? "").split("*");
			if (parts.length > 1) {
				map1 = game.getMap(parts[0], false);
				if (!map1) return;
				con1 = parts[1];
			} else {
				con1 = action.variable0Parameter;
			}
			parts = (action.string1Parameter ?? "").split("*");
			if (parts.length > 1) {
				map2 = game.getMap(parts[0], false);
				if (!map2) return;
				con2 = parts[1];
			} else {
				con2 = action.variable1Parameter;
			}
			const cont1 = map1?.getTileMap()?.getContainer(con1);
			const cont2 = map2?.getTileMap()?.getContainer(con2);
			if (!cont1 || !cont2) return;
			let i = cont1.inventory.getSlotCount();
			while (i--) {
				const item = cont1.removeItem(i, 0);
				if (item) cont2.addItem(item);
			}
		},
		0,
	],
	// ChunkCreature (Actions.cpp:7732–7742) — should be more graphical; verified (2026-11-20 sweep):
	[
		"chunkcreature",
		(sender, action, runtime) => {
			const target = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!target) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const death = target.fxqueue.svc().resolveEffect({ name: "Death", opcode: -1 });
			const fx = target.fxqueue.createEffect(death, 0, 8, FX_DURATION.INSTANT_PERMANENT);
			target.fxqueue.addEffect(fx, false);
		},
		0,
	],
	// RemoveTraps (Actions.cpp:2439–2517) — verified (2026-11-20 sweep):
	[
		"removetraps",
		(sender, action, runtime) => {
			// only actors may try to disarm a trap
			const actor = asActor(sender);
			if (!actor) {
				sender.releaseCurrentAction();
				return;
			}
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				sender.releaseCurrentAction();
				return;
			}
			let dist;
			let p;
			let flags;
			const type = tar.Type;
			if (type === ST_DOOR) {
				if (tar.isOpen()) {
					// door is already open
					sender.releaseCurrentAction();
					return;
				}
				const r = tar.getClosestApproach(actor);
				p = r.point;
				dist = r.distance;
				flags = tar.Trapped && tar.TrapDetected;
			} else if (type === ST_CONTAINER) {
				p = tar.Pos;
				dist = distance(p, actor); // Distance(*p, Sender) (:2481)
				flags = tar.Trapped && tar.TrapDetected;
			} else if (type === ST_PROXIMITY) {
				// this point is incorrect! will cause actor to enter trap
				p = tar.Pos;
				dist = distance(tar, actor); // Distance(tar, Sender) (:2489)
				flags = tar.Trapped && tar.TrapDetected && tar.canDetectTrap();
				actor.setDisarmingTrap(tar.getGlobalID());
			} else {
				sender.releaseCurrentAction();
				return;
			}
			actor.setOrientationFromPoints(actor.Pos, p, false);
			const maxDist = runtime.maxOperatingDistance ?? 40;
			if (dist <= maxDist) {
				if (flags) tar.tryDisarm(actor);
				// else: no trap here
			} else {
				// RemoveTrap passes the approach Point → the Point overload
				// (GSUtils.cpp:1650 MoveNearerTo(Sender, p, …)).
				moveNearerToPoint(sender, p, maxDist, 0 /* MNT.None */, runtime);
				return;
			}
			sender.setWait(1);
			sender.releaseCurrentAction();
		},
		AF_BLOCKING,
	],
	// GenerateMaze (Actions.cpp:5894–5897) — verified (2026-11-20 sweep):
	[
		"generatemodronmaze",
		(sender, action, runtime) => {
			runtime.setEventFlag?.(1024 /* EF_CREATEMAZE */);
		},
		0,
	],
	// CreateVisualEffectObjectSticky (Actions.cpp:1972–1983) — verified (2026-11-20 sweep):
	[
		"stickysinisterpoof",
		(sender, action, runtime) => {
			const tar = runtime.matching.getScriptableFromObject(sender, action);
			if (!tar) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			if (tar.Type === ST_ACTOR) {
				// sticky: the actor overload (GSUtils.cpp:952)
				createVisualEffectCore(tar, action.resref0Parameter, action.int0Parameter, runtime);
			} else {
				createVisualEffectCorePoint(
					tar,
					tar.Pos,
					action.resref0Parameter,
					action.int0Parameter,
					runtime,
				);
			}
		},
		0,
	],
	// FloatRebus (Actions.cpp:7365–7384) — PST hardcoded DABUS rebus; verified (2026-11-20 sweep):
	[
		"floatrebus",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			// the PST crew apparently loved hardcoding stuff
			const rebusResRef = "DABUS" + String.fromCharCode(runtime.roll?.(1, 5, 48) ?? 49);
			const gameData = runtime.gameData ?? runtime.matching.game?.services?.gameData;
			const vvc = gameData?.getScriptedAnimation(rebusResRef, false);
			if (vvc) {
				vvc.ZOffset = actor.circleSize * 20; // setting the height
				vvc.playOnce?.();
				vvc.setDefaultDuration?.(20); // maybe this needs setting up some time
				actor.addVVCell?.(vvc);
			}
		},
		0,
	],
	// SetupWish (Actions.cpp:7645–7648) — verified (2026-11-20 sweep):
	[
		"setupwish",
		(sender, action, runtime) => {
			setupWishCore(sender, action.int0Parameter, action.int1Parameter, runtime);
		},
		0,
	],
	// SetupWishObject (Actions.cpp:7652–7660) — column from target wisdom; verified (2026-11-20 sweep):
	[
		"setupwishobject",
		(sender, action, runtime) => {
			const target = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!target) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			setupWishCore(sender, target.getStat(IE.IE_WIS), action.int0Parameter, runtime);
		},
		0,
	],
	// PermanentStatChange (Actions.cpp:337–369) — pst; DM_LOWER=1/DM_RAISE=2/DM_SET=3; verified (2026-11-20 sweep):
	[
		"permanentstatchange",
		(sender, action, runtime) => {
			let scr = sender;
			if (action.objects[1]) scr = runtime.matching.getScriptableFromObject(sender, action);
			const actor = asActor(scr);
			if (!actor) return;
			const stat = action.int0Parameter;
			// int1 is from delta.ids; int2 supposed to support bones.ids but nothing uses it
			let value;
			switch (action.int1Parameter) {
				case 1: // DM_LOWER
					value = actor.getBase(stat) - action.int2Parameter;
					break;
				case 2: // DM_RAISE
					value = actor.getBase(stat) + action.int2Parameter;
					if (actor.InParty) permanentStatChangeFeedback(stat, actor, runtime); // was missing
					break;
				case 3: // DM_SET
				default:
					value = action.int2Parameter;
					break;
			}
			actor.setBase(stat, value);
		},
		0,
	],
	// SetPCStatsTokens/setfavouritestokens (Actions.cpp:7768–7793) — verified (2026-11-21 sweep):
	[
		"setfavouritestokens",
		(sender, action, runtime) => {
			const actor = asActor(runtime.matching.getScriptableFromObject(sender, action));
			if (!actor || !actor.PCStats) return;
			const setfav = (favs, favtok, cnttok) => {
				let fav = favs[0];
				for (const f of favs) if (f.second > fav.second) fav = f;
				// StringFromTLK(fav->first): the spell/weapon resref as text (Actions.cpp:7781)
				const token = fav.second !== 0 ? String(fav.first) : "/";
				runtime.tokenDictionary.set(favtok, token);
				runtime.setTokenAsString?.(cnttok, fav.second);
			};
			setfav(actor.PCStats.FavouriteSpells, "FAVOURITESPELL", "FAVOURITESPELLNUM");
			setfav(actor.PCStats.FavouriteWeapons, "FAVOURITEWEAPON", "FAVOURITEWEAPONNUM");
			// kill stats
			runtime.setTokenAsString?.("KILLCOUNT", actor.PCStats.KillsTotalCount);
			runtime.setTokenAsString?.("KILLCOUNTCHAPTER", actor.PCStats.KillsChapterCount);
			// core->GetTokenDictionary()["BESTKILL"] (:7792): this wrote a property onto the Map
			runtime.tokenDictionary.set(
				"BESTKILL",
				runtime.getString?.(actor.PCStats.BestKilledName) ?? "",
			);
		},
		0,
	],
	// SpellCastEffect (Actions.cpp:7419–7474) — iwd casting glow + voice; verified (2026-11-20 sweep):
	[
		"spellcasteffect",
		(sender, action, runtime) => {
			const src = runtime.matching.getScriptableFromObject(sender, action);
			const actor = asActor(src);
			if (!actor) return;
			const sparkle = action.int0Parameter;
			// fx_iwd_casting_glow_ref = { "CastingGlow2", -1 } (Actions.cpp:7417); "IWDCastingGlow"
			// is not an effect name, so the glow never resolved
			const opcode = actor.fxqueue.svc().resolveEffect({ name: "CastingGlow2", opcode: -1 });
			const fx = actor.fxqueue.createEffect(opcode, 0, 0, FX_DURATION.INSTANT_LIMITED_TICKS);
			if (!fx) return;
			// voice (SFXChannel by party/EA); string1 is the starting sound on the Casting channel
			runtime.playSound?.(sender, action.string0Parameter, sender.Pos);
			const caster = asActor(sender);
			let adjustedDuration = 0;
			if (caster) {
				adjustedDuration = action.int1Parameter - caster.getStat(IE.IE_MENTALSPEED);
				if (adjustedDuration < 0) adjustedDuration = 0;
			}
			adjustedDuration *= 10; // it's really not core->Time.defaultTicksPerSec
			fx.Parameter4 = 1; // tell the effect to not use the main casting glow
			fx.ProbabilityRangeMax = 100;
			fx.ProbabilityRangeMin = 0;
			fx.Parameter2 = sparkle; // animation type
			fx.TimingMode = FX_DURATION.INSTANT_LIMITED_TICKS;
			fx.Duration = adjustedDuration;
			fx.Target = 2; // FX_TARGET_PRESET
			fx.Resource = action.string1Parameter;
			runtime.applyEffect?.(fx, actor, src);
			// keep the action alive until the effect is over
			sender.setWait(adjustedDuration);
		},
		0,
	],
	// SpellHitEffectSprite (Actions.cpp:7481–7531) — vvc over target; verified (2026-11-20 sweep):
	[
		"spellhiteffectsprite",
		(sender, action, runtime) => {
			const src = runtime.matching.getScriptableFromObject(sender, action);
			if (!src) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const tar = runtime.matching.getScriptableFromObject2(sender, action);
			const target = asActor(tar);
			if (!target) return;
			const opcode = target.fxqueue.svc().resolveEffect({ name: "IWDVisualSpellHit", opcode: -1 });
			const fx = target.fxqueue.createEffect(
				opcode,
				0,
				0,
				FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES,
			);
			if (!fx) return;
			// these projectiles hardcoded a -100 y offset
			const exceptions = [69, 74, 76, 98, 104, 105, 106, 107, 108];
			fx.Pos = { x: tar.Pos.x, y: tar.Pos.y + ProHeights.Normal }; // negate future ZPos
			if (exceptions.includes(action.int0Parameter)) fx.Pos.y -= 100;
			fx.Parameter2 = action.int0Parameter + 0x1001; // vvc type
			fx.Parameter4 = 1; // mark for special treatment
			fx.ProbabilityRangeMax = 100;
			fx.ProbabilityRangeMin = 0;
			fx.TimingMode = FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES;
			fx.Target = 2; // FX_TARGET_PRESET
			runtime.applyEffect?.(fx, target, src);
			sender.setWait(3);
		},
		0,
	],
	// SpellHitEffectPoint (Actions.cpp:7533–7567) — vvc at point; verified (2026-11-20 sweep):
	[
		"spellhiteffectpoint",
		(sender, action, runtime) => {
			const src = runtime.matching.getScriptableFromObject(sender, action);
			if (!src) {
				runtime.log?.("warning", `Action ${action.actionID}: target object not found`);
				return;
			}
			const opcode = src.fxqueue.svc().resolveEffect({ name: "IWDVisualSpellHit", opcode: -1 });
			const fx = src.fxqueue.createEffect(
				opcode,
				0,
				0,
				FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES,
			);
			if (!fx) return;
			fx.Parameter2 = action.int0Parameter; // vvc type
			fx.Parameter1 = action.int1Parameter; // height
			fx.Parameter4 = 1; // mark for special treatment
			fx.ProbabilityRangeMax = 100;
			fx.ProbabilityRangeMin = 0;
			fx.TimingMode = FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES;
			// iwd2 with [-1.-1] again
			fx.Pos =
				action.pointParameter.x === -1
					? { x: src.Pos.x, y: src.Pos.y }
					: { x: action.pointParameter.x, y: action.pointParameter.y };
			fx.Pos.y += ProHeights.Normal; // negate future ZPos
			fx.Target = 2; // FX_TARGET_PRESET
			runtime.applyEffect?.(fx, null, src);
			sender.setWait(1);
		},
		0,
	],
];
