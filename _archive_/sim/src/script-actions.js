// Action registry for the script runner — same shape as script-triggers:
// implementations register under BG2 ACTION.ids names; bindActionIds maps
// numeric ids through an IdsTable; the runner queues (action, world) pairs
// on the owner and Scriptable.processActions() drains them one per tick,
// honoring GemRB's "one current action, queue waits" model
// (Scriptable::ProcessActions). Unknown opcodes are treated as instant
// no-ops (GemRB logs and skips).
// SPDX-License-Identifier: GPL-2.0-or-later

import { spellNumberToResRef } from "@grb/core";
import { beginBanter, beginConversation } from "./banter.js";
import {
	attackPass,
	consumeAmmo,
	die,
	feetToPixels,
	getWeaponRange,
	isInvisibleTo,
	nearerGoalPx,
	withinPersonalRangeFeet,
} from "./combat.js";
import {
	ANI,
	CS_HIDEGUI,
	CS_PARTY_AI,
	DS_AREA,
	DS_CONSOLE,
	DS_HEAD,
	DS_NONAME,
	DS_SPEECH,
	DS_WAIT,
	EA,
	FT_ANY,
	FT_MISC,
	IF_NOINT,
	IF_REALLYDIED,
	MAX_SCRIPTS,
	MC_NO_TALK,
	TRAP_RESET,
	TRAVEL_DEACTIVATED,
	TRIGGER_FAILEDTOOPEN,
	TRIGGER_TARGETUNREACHABLE,
	TYPE,
} from "./constants.js";
import { CONT_LOCKED } from "./containers.js";
import { describeActor } from "./debug-label.js";
import { displayStringCore } from "./display.js";
import { DOOR_LOCKEDINFOTEXT } from "./doors.js";
import { snapToWalkable } from "./entrance.js";
// MoveItemCore + MIC feed the TakeItemList* family; makeInventory/makeStack/
// addItem back the Take* actions' IE_GOLD limb and default-item grant.
import {
	addItem,
	destroyItem,
	IE_INV_ITEM_UNDROPPABLE,
	MIC,
	makeInventory,
	makeStack,
	moveItemCore,
} from "./inventory.js";
import { dbg, dbgEnabled, info, warn } from "./log.js";
import { teleportActor } from "./movable.js";
import { getOrient } from "./orientation.js";
import { DEFAULT_PROJECTILE, Projectile } from "./projectiles.js";
import { isRealResRef } from "./script-loader.js";
import { queueCutScene } from "./script-runner.js";
import { readScriptVariable, writeScriptVariable } from "./script-variables.js";
import {
	applySpellEffects,
	distancePx,
	getHeaderIndexFromLevel,
	personalDistancePx,
	SC,
	spellCoreAction,
	spellPointCoreAction,
} from "./spells.js";
import { isImmobile, MOD_TYPE, STAT } from "./stats.js";
import {
	HC,
	IE_INV_ITEM_UNSTEALABLE,
	tryBashDoor,
	tryBashLock,
	tryDisarm,
	tryPickDoorLock,
	tryPickLock,
} from "./thieving.js";

/**
 * fn({ action, owner, world }) -> undefined|"done" — "done" releases the
 * current action so the next queued one may start.
 *
 * The wrapper is the engine-wide "an opcode ran on an actor" flight
 * recorder line (DEBUG tier); SetGlobal & friends add their own
 * world-state-visible lines on top of it.
 */
export function registerAction(registry, name, fn) {
	const traced = (ctx) => {
		if (dbgEnabled()) dbg("Action", "exec {} on {}", name, describeActor(ctx.owner));
		return fn(ctx);
	};
	registry.actionsByName.set(name.toLowerCase(), traced);
	return registry;
}

/** Bind numeric ids for every registered name found in an IdsTable. */
/**
 * The first real selector of a compiled action. parseBcs stores an EE .bcs
 * action's up-to-three object operands in `action.objects`; the operand the
 * opcode acts on is the first non-null one (verified on AR0601: AttackReevaluate
 * keeps NearestEnemyOf(Myself) in objects[1], objects[0] is the null
 * placeholder). `action.object` is kept for the hand-built actions tests.
 */
export function actionObject(action) {
	return action.objects?.find((o) => o !== null && o !== undefined) ?? action.object ?? null;
}

export function bindActionIds(registry, ids) {
	for (const [symbol, value] of ids.symbolToValue ?? []) {
		const fn = registry.actionsByName.get(symbol.split("(")[0].toLowerCase());
		if (fn) registry.actionsById.set(value, fn);
	}
	return registry;
}

const TICKS_PER_SECOND = 10; // sim runs at 10 Hz (M2)

/** The first slice of the action table: enough to run ACT01-style area scripts. */
/**
 * Resolve a trigger opcode's numeric id the way the disc does: the runner
 * dispatches by id from the game's TRIGGER.ids, so stored events must carry
 * the same id the evaluator will look up. Reverse-scan triggersById for the
 * named handler. Returns undefined when the registry has no binding (the
 * event is then simply never stored, matching GemRB's never-arriving
 * TriggerEntry when the opcode table is missing).
 */
export function triggerIdByName(registry, name) {
	const fn = registry?.triggersByName?.get(name.toLowerCase());
	if (!fn) return undefined;
	for (const [id, f] of registry.triggersById ?? new Map()) if (f === fn) return id;
	return undefined;
}

/**
 * Debug aid: human name for a numeric action opcode. Aliases share one impl
 * fn (e.g. ForceSpell/ReallyForceSpell), so we cache a fn→name map built
 * from actionsByName and take the first name seen for the handler; unknown
 * ids print as "#id".
 */
const nameMaps = new WeakMap();
export function actionNameById(registry, id) {
	if (!registry) return `#${id}`;
	let entry = nameMaps.get(registry);
	const source = registry.actionsByName ?? new Map();
	if (!entry || entry.size !== source.size) {
		const byFn = new Map();
		for (const [name, fn] of source) if (!byFn.has(fn)) byFn.set(fn, name);
		entry = { size: source.size, byFn };
		nameMaps.set(registry, entry);
	}
	const name = entry.byFn.get(registry.actionsById.get(id));
	return name ? `${name}#${id}` : `#${id}`;
}

/**
 * Opcode **name** for a numeric action id, resolved against the game's own
 * ACTION.ids table regardless of whether a handler exists (actionNameById
 * only names bound handlers). Binary compiled BCS records carry no names —
 * only the 13-int selector (bcs.js format) — so "no handler for action #174"
 * would otherwise print a number where GemRB's debugger prints a symbol.
 * Scans the IDS pair list in file order (first pair wins, mirroring
 * GemRB's reverse FindString, IDSImporter.cpp:36–52) and strips the
 * prototype suffix the way bindActionIds does.
 */
export function actionSymbolById(registry, id) {
	const ids = registry?.idsTables?.get("action");
	if (!ids) return undefined;
	for (const { value, symbol } of ids.entries ?? []) {
		if (value === id) return symbol.split("(")[0];
	}
	return undefined;
}

// GemRB audible distance for BG2 (Core.cpp:188 WithinAudibleRange):
// BETTER_OF_HEARING gives (3 * GetVisualRange()) / 2. GetVisualRange reads
// the IE_VISUALRANGE stat (Scriptable.cpp:1644–1652), which CRE import seeds
// 28 (CREImporter.cpp:827 ← VOODOO_VISUAL_RANGE, Scriptable.cpp:34) — so 42
// feet.
const AUDIBLE_RANGE_FT = 42;

// Feet2Pixels itself lives in combat.js (Core.cpp:175 ellipse — see there).

/**
 * Core.cpp:201 WithinRange(shouter, listenerPos, 42): Euclidean pixel
 * distance must not exceed Feet2Pixels at the connecting angle. The angle
 * sign is irrelevant because only sin²/cos² enter Feet2Pixels.
 */
function withinAudibleRange(shouter, listener) {
	const dx = shouter.x - listener.x;
	const dy = shouter.y - listener.y;
	return Math.hypot(dx, dy) <= feetToPixels(AUDIBLE_RANGE_FT, Math.atan2(dy, dx));
}

/**
 * Map::Shout port (Map.cpp:1623), shared by Shout/GlobalShout/Help
 * (Actions.cpp:5140/5153/5166). Broadcast is scoped to the shouter's area
 * (Sender->GetCurrentArea()), the shouter itself is skipped (so
 * LastHeardBy(Myself) can distinguish actors, Map.cpp:1626), and listeners
 * outside the 42-foot ellipse are skipped unless the shout is "global"
 * (GlobalShout passes global=true only to cancel the distance gate — it is
 * still one map). shoutID!=0 stores TriggerEntry(trigger_heard, shouter,
 * shoutID) + objects.LastHeard; shoutID==0 (Help()) stores
 * TriggerEntry(trigger_help, shouter) + objects.LastHelp. There is no
 * dead-listener filter — dead actors "hear" too (Map.cpp:1628).
 */
function broadcastShout(owner, world, shoutID, unlimitedRange) {
	// Actions.cpp:5142-5144: Scriptable::As<Actor> fails for non-actors, and
	// STATE_DEAD shouters are skipped ("skip dead ones or the paladin ogres
	// turn Garren hostile").
	if (owner?.type !== TYPE.ACTOR || owner.dead) return;
	const map = owner.map ?? world.maps?.find((m) => m.actors?.includes(owner)); // GetCurrentArea()
	if (!map) return;
	const heardId = triggerIdByName(world.scriptRegistry, "Heard");
	const helpId = triggerIdByName(world.scriptRegistry, "Help");
	let reached = 0;
	for (const listener of map.actors) {
		if (listener === owner) continue; // Map.cpp:1626 skip the shouter
		if (!unlimitedRange && !withinAudibleRange(owner, listener)) continue; // :1632
		if (shoutID) {
			if (heardId === undefined) continue;
			listener.addTrigger?.(heardId, owner.globalId, shoutID); // :1635
			listener.lastHeard = owner.globalId; // :1636 objects.LastHeard
		} else {
			if (helpId === undefined) continue;
			listener.addTrigger?.(helpId, owner.globalId); // :1638
			listener.lastHelp = owner.globalId; // :1639 objects.LastHelp
		}
		reached++;
	}
	dbg(
		"GameScript",
		"{} shout({}) reached {} listener(s)",
		describeActor(owner),
		shoutID ?? "help",
		reached,
	);
}

export function registerCoreActions(registry) {
	registerAction(registry, "Wait", ({ action, owner }) => {
		// GameScript::Wait (Actions.cpp:1076–1091): on the first pass
		// CurrentActionState = int0Parameter * defaultTicksPerSec (**seconds**
		// — the previous port read int1Parameter; wrong operand, fixed this
		// round), then decrements until it reads 0. Set the deadline once on
		// start; re-evaluations only check it.
		if (owner.actionWakeTick === undefined) {
			owner.actionWakeTick = owner.ticks + action.int0 * TICKS_PER_SECOND;
			dbg(
				"Action",
				"{} Wait armed: {} s, wakes at tick {}",
				describeActor(owner),
				action.int0,
				owner.actionWakeTick,
			);
		}
		if (owner.ticks < owner.actionWakeTick) return undefined; // still waiting
		owner.actionWakeTick = undefined;
		return "done";
	});
	registerAction(registry, "SmallWait", ({ action, owner }) => {
		// GameScript::SmallWait (Actions.cpp:1109–1122): identical to Wait
		// but int0Parameter counts **raw scheduler ticks** — no
		// defaultTicksPerSec scaling. The cutscene micro-pause.
		if (owner.actionWakeTick === undefined) {
			owner.actionWakeTick = owner.ticks + action.int0;
			dbg(
				"Action",
				"{} SmallWait armed: {} ticks, wakes at tick {}",
				describeActor(owner),
				action.int0,
				owner.actionWakeTick,
			);
		}
		if (owner.ticks < owner.actionWakeTick) return undefined;
		owner.actionWakeTick = undefined;
		return "done";
	});
	registerAction(registry, "DestroySelf", ({ owner }) => {
		if (owner.type !== TYPE.ACTOR) return "done"; // Actions.cpp:1991–1997
		info("GameScript", "{} destroyed itself (DestroySelf)", describeActor(owner));
		// Actor.cpp:5778–5785 clears the searchmap before removal.
		owner.movable?.stop("destroyed");
		owner.movable?.unstamp();
		owner.destroyed = true;
		owner.internalFlags = (owner.internalFlags ?? 0) | IF_REALLYDIED;
		owner.actionQueue.length = 0;
		return "done";
	});
	// DisplayString(O:OBJECT,I:STRREF*) — Actions.cpp:1749–1764. The strref
	// is int0Parameter; the object operand names the message target and
	// falls back to the sender — compiled BG2 leaves it empty (verified on
	// all 2 725 demo .bcs), so in practice every line hangs off the sender.
	// Flags: DS_CONSOLE, plus DS_AREA for a non-actor sender (:1757). The
	// previous in-file comment claiming int1 was a "message category" was
	// fabricated — the compiled format carries no category int, DS_* flags
	// are the whole story (display.js; docs/engine/decisions.md).
	registerAction(registry, "DisplayString", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner) ?? owner;
		let flags = DS_CONSOLE;
		if (owner.type !== TYPE.ACTOR) flags |= DS_AREA; // Actions.cpp:1757 Sender->Type
		displayStringCore(world, target, {
			strref: action.int0,
			text: action.str0 || undefined,
			flags,
		});
		return "done";
	});
	// DisplayStringHead(O:OBJECT,I:STRREF*) — Actions.cpp:1656–1670: the
	// speaker's words go to the overhead bubble only (DS_HEAD|DS_SPEECH).
	// GemRB's Subtitles console echo for on-screen speakers is skipped —
	// documented deviation in display.js.
	registerAction(registry, "DisplayStringHead", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner) ?? owner;
		displayStringCore(world, target, {
			strref: action.int0,
			text: action.str0 || undefined,
			flags: DS_HEAD | DS_SPEECH,
		});
		return "done";
	});
	// DisplayStringNoName(O:OBJECT,I:STRREF*) — Actions.cpp:1624–1638:
	// actor sender → DS_CONSOLE|DS_NONAME; non-actor sender adds DS_AREA
	// (area chatter like "you hear a noise" has no name to print).
	registerAction(registry, "DisplayStringNoName", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner) ?? owner;
		let flags = DS_CONSOLE | DS_NONAME;
		if (owner.type !== TYPE.ACTOR) flags |= DS_AREA;
		displayStringCore(world, target, {
			strref: action.int0,
			text: action.str0 || undefined,
			flags,
		});
		return "done";
	});
	// DisplayStringWait(O:OBJECT,I:STRREF*) — Actions.cpp:1767–1786, the
	// two-phase cutscene line: first pass displays with
	// DS_CONSOLE|DS_WAIT|DS_SPEECH|DS_HEAD and holds the action until the
	// deadline. GemRB stores the deadline in int2Parameter (GameTime minus
	// the target's GetWait() stat); we keep it on the owner because
	// compiled action records are shared between scriptables here, unlike
	// GemRB's per-scriptable Action copies. GetWait() is unmodeled → the
	// full ROUND_TICKS hold.
	registerAction(registry, "DisplayStringWait", ({ action, owner, world }) => {
		if (owner.displayStringWaitUntil === undefined) {
			const target = world.resolveObject?.(actionObject(action), owner) ?? owner;
			displayStringCore(world, target, {
				strref: action.int0,
				text: action.str0 || undefined,
				flags: DS_CONSOLE | DS_WAIT | DS_SPEECH | DS_HEAD,
			});
			owner.displayStringWaitUntil = (world.gameTime ?? 0) + ROUND_TICKS;
			return undefined; // hold: current action stays occupied
		}
		if ((world.gameTime ?? 0) < owner.displayStringWaitUntil) return undefined;
		owner.displayStringWaitUntil = undefined;
		return "done";
	});
	// Actions.cpp:108–111 SetGlobal: write the addressed quest flag.
	registerAction(registry, "SetGlobal", ({ action, owner, world }) => {
		writeScriptVariable(action, owner, world, action.int0);
		return "done";
	});
	// Actions.cpp:5428–5437 StartStore(O:*,I:*,S:resref): set the current store
	// (resref0 + sender globalID) and raise EF_OPENSTORE; the host seam opens the
	// merchant UI. Upstream bails if a store is already open — the host owns that
	// guard (openStore replaces the session), so we always forward.
	registerAction(registry, "StartStore", ({ action, owner, world }) => {
		world.onStartStore?.(action.str0 ?? "", owner?.globalId);
		return "done";
	});
	// GameScript.cpp BanterBlock(I:FLAG) / BanterBlockTime(I:TIME) —
	// Actions.cpp:7701–7709: raw ints onto the game, no translation.
	registerAction(registry, "BanterBlockFlag", ({ action, world }) => {
		world.banterBlockFlag = action.int0;
		info("GameScript", "banterBlockFlag = {}", action.int0);
		return "done";
	});
	registerAction(registry, "BanterBlockTime", ({ action, world }) => {
		world.banterBlockTime = action.int0;
		info("GameScript", "banterBlockTime = {}", action.int0);
		return "done";
	});
	// GameScript.cpp StateOverrideFlag(I:FLAG) / StateOverrideTime(I:TIME) —
	// Actions.cpp:7691–7698: raw ints onto the game. While active they override
	// the HELPLESS script-skip (Map.cpp:505); Time self-decrements per world tick
	// (Game.cpp:1631–1632), Flag never ticks.
	registerAction(registry, "StateOverrideFlag", ({ action, world }) => {
		world.stateOverrideFlag = action.int0;
		info("GameScript", "stateOverrideFlag = {}", action.int0);
		return "done";
	});
	registerAction(registry, "StateOverrideTime", ({ action, world }) => {
		world.stateOverrideTime = action.int0;
		info("GameScript", "stateOverrideTime = {}", action.int0);
		return "done";
	});
	// GameScript.cpp SetGlobalTimer(S:TimerName*, I:Seconds) —
	// Actions.cpp:138–145: the addressed variable holds the absolute expiry tick:
	// `int0 * defaultTicksPerSec + GameTime`. The readers compare the value
	// against GameTime (GlobalTimerExpired / NotExpired, Triggers.cpp:818–839).
	registerAction(registry, "SetGlobalTimer", ({ action, owner, world }) => {
		const tps = world.time?.ticksPerSec ?? TICKS_PER_SECOND;
		writeScriptVariable(action, owner, world, (action.int0 ?? 0) * tps + (world.gameTime ?? 0));
		return "done";
	});
	// GameScript::RealSetGlobalTimer(S:Name*, S:Area*, I:Seconds) —
	// Actions.cpp:176–182: the same absolute-expiry-variable trick as
	// SetGlobalTimer, but stamped on `Game::RealTime` (Game.h:254) — the
	// ticks-spent-in-the-engine clock that also runs during frozen dialogs,
	// fades and pauses (GlobalTimer.cpp:30/161/186). Read back by the
	// RealGlobalTimer* triggers (Triggers.cpp:778–805). Demo users:
	// globaljaheiraromance (Jaheira.bcs), 1 s … 36000 s.
	registerAction(registry, "RealSetGlobalTimer", ({ action, owner, world }) => {
		const tps = world.time?.ticksPerSec ?? TICKS_PER_SECOND;
		writeScriptVariable(action, owner, world, (action.int0 ?? 0) * tps + (world.realTime ?? 0));
		return "done";
	});
	// GameScript::ChangeAIScript(S:ScriptFile*, I:ScriptLevel) —
	// Actions.cpp:897–905: `if (int0 >= MAX_SCRIPTS) return;
	// Sender->SetScript(resref0, int0, false)` — acts on the **Sender**,
	// the object operand is unused (the disc uses slot 2/6/7 incl. empty
	// resrefs to clear). Scriptable::SetScript (Scriptable.cpp:120–139):
	// running script → `dead = true` (retires after its current pass),
	// else reset the slot; an empty resref or "NONE" (BG2, UseAsLibrary
	// off) leaves the slot empty. Deviations: sim scripts are synchronous,
	// so there is no running/dead lifecycle — the swap is atomic; and the
	// `.bs` AI-script limb (`ai` is true only for idx 4 = AI_SCRIPT_LEVEL,
	// GameScript.h:340) is out of scope — the sim compiles `.bcs` only.
	registerAction(registry, "ChangeAIScript", ({ action, owner, world }) => {
		const slot = action.int0 ?? 0;
		// upstream's guard is on unsigned ieDword; the text-compiled path
		// stores -1 (ParseBCS.cpp:252), which wraps to >= MAX_SCRIPTS.
		if (slot < 0 || slot >= MAX_SCRIPTS) return "done";
		const resRef = action.str0 ?? "";
		if (!isRealResRef(resRef)) {
			owner.replaceScript?.(slot, null); // Scriptable.cpp:126–139 empty/"NONE"
			return "done";
		}
		const loader = world.scriptLoader;
		const compiled = loader?.peek?.(resRef);
		if (compiled === undefined) {
			if (!loader) return "done";
			if (owner.changeAIScriptWaitRef !== resRef.toUpperCase()) {
				owner.changeAIScriptWaitRef = resRef.toUpperCase();
				loader.load(resRef).catch(() => {});
			}
			return undefined; // hold one-action while the async .bcs lands
		}
		owner.changeAIScriptWaitRef = undefined;
		owner.replaceScript?.(slot, compiled); // null = dangling ref, inert slot
		return "done";
	});
	// GameScript::SetAreaScript(S:ScriptFile*, I:ScriptLevel) — Actions.cpp:936:
	// map->SetScript(resref0, int0, false). Same peek/hold seam as ChangeAIScript
	// but targeting the area script (the map's ST_AREA Scriptable).
	registerAction(registry, "SetAreaScript", ({ action, owner, world }) => {
		const map = owner.map;
		const areaScript = map?.script;
		if (!areaScript) return "done";
		const slot = action.int0 ?? 0;
		if (slot < 0 || slot >= MAX_SCRIPTS) return "done";
		const resRef = action.str0 ?? "";
		if (!isRealResRef(resRef)) {
			areaScript.replaceScript?.(slot, null);
			return "done";
		}
		const loader = world.scriptLoader;
		const compiled = loader?.peek?.(resRef);
		if (compiled === undefined) {
			if (!loader) return "done";
			if (areaScript.changeAIScriptWaitRef !== resRef.toUpperCase()) {
				areaScript.changeAIScriptWaitRef = resRef.toUpperCase();
				loader.load(resRef).catch(() => {});
			}
			return undefined; // hold while the async .bcs lands
		}
		areaScript.changeAIScriptWaitRef = undefined;
		areaScript.replaceScript?.(slot, compiled);
		return "done";
	});
	// GameScript.cpp StartTimer(I:TimerID, I:Duration) — Actions.cpp:127–130
	// → Scriptable::StartTimer (Scriptable.cpp:1677–1687): per-scriptable
	// scriptTimers map, TimerID → absolute expiry `GameTime + Duration*tps`
	// (an existing timer is overwritten, not stacked). TimerExpired reads it.
	registerAction(registry, "StartTimer", ({ action, owner, world }) => {
		const tps = world.time?.ticksPerSec ?? TICKS_PER_SECOND;
		if (!owner.scriptTimers) owner.scriptTimers = new Map();
		owner.scriptTimers.set(action.int0 ?? 0, (action.int1 ?? 0) * tps + (world.gameTime ?? 0));
		return "done";
	});
	// GameScript.cpp StartCombatCounter — Actions.cpp:1914–1919: the name is
	// misleading; upstream ignores its parameter and plays the area's battle
	// song (`map->PlayAreaSong(AreaSong::Battle, true, true)`). The sim has
	// no audio model → logged no-op (deviation noted here, not in the code).
	registerAction(registry, "StartCombatCounter", () => {
		info("GameScript", "StartCombatCounter: battle song requested (audio unported)");
		return "done";
	});
	// GameScript.cpp Interact(O:Object*) — Actions.cpp:2331–2334:
	// BeginDialog(BD_INTERACT | BD_NOEMPTY). The dialog itself is async
	// here (resource loads); the action completes immediately, matching
	// GemRB's R_DONE — banter.md documents the queue-inline deviation.
	registerAction(registry, "Interact", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner);
		if (target) void beginBanter(world, owner, target);
		return "done";
	});
	// GameScript.cpp Deactivate(): the target script leaves the scheduler;
	// no object arg means "myself", which is how area scripts switch off.
	// GameScript.cpp MoveToObject(O) + MoveToObjectNoInterrupt(O) —
	// Actions.cpp:1471–1480 and :1484–1487 are the same MoveToObjectCore
	// (GSUtils.cpp:1425–1475) with and without IF_NOINT. The core:
	// PersonalDistance (Core.cpp:84–97 — hypot minus both circles ×
	// DistanceFactor 4) already below MAX_OPERATING_DISTANCE (40 px,
	// GameScript.cpp:53; BG2 never takes the ×3 AREA_OVERRIDE branch,
	// :1744) → release, and with IF_NOINT also Scriptable::Interrupt()
	// (Scriptable.cpp:592 — just clears the IF_NOINT internal flag);
	// otherwise re-path to target+point offset only when not moving or the
	// destination differs, and a WalkTo that files nothing (!InMove)
	// releases the same way. Deviations: cross-area targets release
	// instead of arming an area transition; InfoPoint ST_TRIGGER
	// destinations and the `untilsee` limb are unported; and our collision
	// model stops short instead of bumping into the target (movement spec
	// §8), so the walk is stopped when the personal-distance limb releases
	// — without it the retry loop would ping-pong the action forever.
	// In practice disc use (tiana.bcs ×3) passes an empty operand → the
	// sender resolves to itself → personal distance 0 → immediate
	// release+interrupt, which is exactly what the compiled script means
	// ("stop walking, accept interrupts again").
	const MAX_OPERATING_DISTANCE_PX = 40; // GameScript.cpp:53
	function moveToObjectCore({ action, owner, world, flags }) {
		const mv = owner.movable;
		const target = world.resolveObject?.(actionObject(action), owner);
		if (!mv || !target) return "done"; // GemRB R_ERROR ends the action too
		const noInt = (flags & IF_NOINT) !== 0;
		if (personalDistancePx(owner, target) < MAX_OPERATING_DISTANCE_PX) {
			if (noInt) owner.interrupt?.(); // Scriptable.cpp:592
			mv.stop("within operating distance"); // sim-only, see deviation
			return "done";
		}
		const dest = { x: target.x + (action.x ?? 0), y: target.y + (action.y ?? 0) };
		if (!mv.inMove || mv.destination?.x !== dest.x || mv.destination?.y !== dest.y) {
			// goal slack mirrors the MoveToPointNoInterrupt port's use of the
			// walk seam (upstream passes IF_NOINT as WalkTo flags there too).
			mv.walkTo(dest, noInt ? IF_NOINT : 0);
		}
		if (!mv.inMove) {
			if (noInt) owner.interrupt?.();
			return "done";
		}
		return undefined; // still walking — hold the queue
	}
	registerAction(registry, "MoveToObject", (ctx) => moveToObjectCore({ ...ctx, flags: 0 }));
	registerAction(registry, "MoveToObjectNoInterrupt", (ctx) =>
		moveToObjectCore({ ...ctx, flags: IF_NOINT }),
	);
	// GemRB turns to face the target before attacking (Actor::Attack does
	// Stop + SetOrientation). 16 compass dirs on the GemRB enum: 0 = south,
	// clockwise through the west half (Orientation.h:16–45; the law is
	// GetOrient, Orientation.h:99–109 — orientation.js).
	function faceTarget(owner, target) {
		const dx = target.x - owner.x;
		const dy = target.y - owner.y;
		if (dx || dy) {
			owner.facing = getOrient(owner.x, owner.y, target.x, target.y);
		}
	}
	// Combat resolution runs through beginAttack: the action queues stand
	// the actor, face the target and record GemRB's combat bookkeeping on
	// every pass (AttackedBy/LastAttackerOf keep firing while the actor is
	// held in AttackReevaluate), and once per combat round it rolls real
	// THAC0 swings + weapon damage through combat.attackPass.
	const ROUND_TICKS = 60; // one 6 s GemRB combat round at the 10 Hz sim tick
	// Party AI auto-engage (gap review P0): when a party member fights, idle
	// companions join against the same foe; when a party member is struck, the
	// rest rally to its attacker. Gated by CS_PARTY_AI (Game.h:68) and only
	// orders actors with no current action/queue/movement, so it terminates.
	function partyAssist(world, combatant, enemy) {
		if (!world || !((world.controlStatus ?? 0) & CS_PARTY_AI)) return;
		const party = world.party ?? [];
		if (!party.includes(combatant) || !enemy || enemy.dead) return;
		if (enemy.stats?.getStat(STAT.SANCTUARY)) return; // can't target the sanctified
		for (const p of party) {
			if (p === combatant || p.dead || p === enemy) continue;
			if (p.currentAction || p.actionQueue?.length || p.movable?.inMove) continue;
			if (p.currentTarget === enemy) continue;
			p.queueActions(
				[
					{
						id: 3,
						name: "attack",
						int0: 0,
						int1: 0,
						int2: 0,
						str0: "",
						str1: "",
						object: { fields: [enemy.globalId, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], name: "" },
					},
				],
				world,
			);
		}
	}
	// Dual-wield off-hand swing (Actor.cpp:6940–6948 two-weapon fighting): an
	// extra off-hand attack at a THAC0 penalty reduced by Two-Weapon style
	// stars (IE_PROFICIENCY2WEAPON). Deviation: penalty = max(2, 8 − 2·stars)
	// stands in for the dwmods/style-bonus tables; main-hand penalty unmodeled;
	// a shield projects no off-hand weapon (no-op for sword-and-board).
	function offhandSwing(owner, target, world) {
		const off = owner.offhandWeapon;
		if (!off || target.dead) return;
		const stars = owner.stats?.getStat(STAT.PROFICIENCY2WEAPON) ?? 0;
		const penalty = Math.max(2, 8 - 2 * stars);
		const mainWeapon = owner.weapon;
		const mainThac0 = owner.thac0;
		owner.weapon = off;
		owner.thac0 = (mainThac0 ?? 20) + penalty;
		attackPass({ game: world, attacker: owner, target });
		owner.weapon = mainWeapon;
		owner.thac0 = mainThac0;
	}
	function beginAttack(owner, target, world) {
		// Sanctuary (Actor.cpp:10951–10963): a sanctified actor cannot be
		// targeted by attacks, and making an attack breaks the attacker's own
		// sanctuary. Refuse the swing against a sanctified target.
		if (target?.stats?.getStat(STAT.SANCTUARY)) return;
		if (owner.stats?.getStat(STAT.SANCTUARY)) {
			owner.stats.newStat(STAT.SANCTUARY, 0, MOD_TYPE.ABSOLUTE);
		}
		owner.movable?.stop(); // GemRB Stop() before turning to attack
		faceTarget(owner, target);
		owner.currentTarget = target;
		owner.inCombat = true;
		// GemRB combat bookkeeping: the victim records its attacker so
		// AttackedBy/LastAttackerOf/LastHitter can fire. The real chain
		// fires on the attack roll; our pass-based pacing records the
		// latest hit, close enough for the scripts that read it.
		owner.lastAttackTarget = target;
		target.lastAttacker = owner;
		if (!target.attackers) target.attackers = new Set();
		target.attackers.add(owner);
		target.lastAttackedTick = world?.gameTime ?? 0;
		const now = world?.gameTime ?? 0;
		if (owner.nextAttackTick === undefined || now >= owner.nextAttackTick) {
			owner.nextAttackTick = now + ROUND_TICKS;
			// Ranged weapons (bow range ≫ melee) launch a projectile whose
			// impact delivers the attack roll (Actor::PerformAttack →
			// CreateProjectile). Ammo consumption is a documented deviation.
			const map = owner.map ?? world?.maps?.find((m) => m.actors?.includes(owner));
			if (getWeaponRange(owner) > 4 && map && consumeAmmo(owner)) {
				const def = world?.projectiles?.get(0) ?? DEFAULT_PROJECTILE;
				map.addProjectile(
					new Projectile({
						def,
						caster: owner,
						map,
						target,
						onImpact: (t) => attackPass({ game: world, attacker: owner, target: t }),
					}),
				);
			} else {
				// out of ammo (or melee): swing instead of shooting
				attackPass({ game: world, attacker: owner, target });
				offhandSwing(owner, target, world);
			}
		}
		partyAssist(world, owner, target); // attackers join
		partyAssist(world, target, owner); // defenders rally
	}
	// GameScript::AttackCore walk-or-swing limb (GSUtils.cpp:1582–1590):
	// out of `weaponRange` feet — Actor::GetWeaponRange = min(header Range+1,
	// visual range) (Actor.cpp:7670–7672, Inventory.cpp:1483/1515) — OR not
	// in line of sight (IsVisibleLOS :1585, Map.cpp:2314–2317) — walk to the
	// MoveNearerTo stop point instead of swinging: Feet2Pixels ellipse
	// (Core.cpp:175–181) plus MoveNearerTo's personal-radius compensation
	// (GSUtils.cpp:1636–1642, CircleSize2Radius × lower DistanceFactor 3).
	// Deviations (decisions.md 2026-11-09 rounds 65/67/69): doors/containers
	// get +10 ft (:1569–1571) and bash the lock instead of swinging
	// (:1590–1597) — landed round 69 via thieving.js; the CanSee leg (:1586)
	// also redirects to the walk — no LOS bitmap (same deviation as the See
	// trigger); the cross-area leg (:1583) is unreachable, the sim is
	// single-area; the "Weapon unusable" limb (:1555–1566) equips fists and
	// releases with trigger_unusable — our bare hands always carry the fist
	// ITM (SetupFist, Actor.cpp:10098–10116), so it cannot be reached.
	// @returns {"done"|undefined} "done" mirrors the release for an
	// immobile attacker (:1521) or an in-range door/container (:1596),
	// regardless of whether the lock needed or survived a bash.
	function attackCore(owner, target, world) {
		// GSUtils.cpp:1519–1522 clears roundStart and releases the attack.
		if (isImmobile(owner)) {
			owner.nextAttackTick = undefined;
			return "done";
		}
		const lockMount = target.type === TYPE.DOOR || target.type === TYPE.CONTAINER;
		const feet = getWeaponRange(owner) + (lockMount ? 10 : 0); // :1569–1571
		const map = owner.map ?? world.maps?.find((m) => m.actors?.includes(owner)); // GetCurrentArea()
		if (
			withinPersonalRangeFeet(owner, target, feet) &&
			(map?.isVisibleLOS?.(owner, target) ?? true)
		) {
			if (lockMount) {
				// Forcing a lock does not launch the trap (GSUtils.cpp:1591) —
				// no trap limb here at all; IsLocked gate (:1592–1593), the
				// release regardless (:1594).
				if (target.isLocked?.()) bashLockMount(target, owner, world);
				return "done";
			}
			beginAttack(owner, target, world);
			return;
		}
		const angle = Math.atan2((target.y ?? 0) - (owner.y ?? 0), (target.x ?? 0) - (owner.x ?? 0));
		owner.movable?.walkTo?.(
			{ x: target.x, y: target.y },
			nearerGoalPx(feetToPixels(feet, angle), owner, target),
		);
	}
	// MAX_OPERATING_DISTANCE, GameScript.cpp:53 — 40 px on BG2 classic
	// (the EE AREA_OVERRIDE ×3 rewrite at :1744 does not apply).
	const MAX_OPERATING_DISTANCE = 40;
	/**
	 * The bash seam shared by the BashDoor action and AttackCore's
	 * door/container limb. Dispatches the thieving wrapper's result:
	 * triggers land on the TARGET — Highlightable.cpp:160 is `this->AddTrigger`,
	 * and `this` is the lock mount (Door.cpp:317–324 calls the Highlightable
	 * body directly) — display events through the same onDisplayString seam
	 * the DisplayString actions use, and the reset-target-mode UI event to
	 * an optional host seam.
	 */
	function bashLockMount(target, owner, world) {
		const bash = target.type === TYPE.DOOR ? tryBashDoor : tryBashLock;
		const thieving = world.thieving ?? {};
		const res = bash(target, {
			actor: owner,
			rng: world.rng,
			// Degraded fallback when no thieving tables are loaded (synthetic
			// worlds/tests): maximumAbility 25 with an empty strmod ⇒ bonus 0,
			// which is strmod's own "no row" result (decisions.md round 69).
			tables: thieving.tables ?? { maximumAbility: 25, strmod: [] },
			feedback: world.feedbackLevel ?? FT_ANY,
			strings: thieving.strings ?? ((hc) => hc),
		});
		for (const t of res.triggers) target.addTrigger?.(t.id, t.param);
		for (const ev of res.events) {
			if (ev.kind === "display") {
				displayStringCore(world, owner, { strref: ev.strref, text: null, flags: ev.flags });
			} else if (ev.kind === "ui" && ev.action === "reset-target-mode") {
				world.onResetTargetMode?.(); // GameControl::ResetTargetMode (Highlightable.cpp:163)
			}
		}
		return res;
	}
	// GameScript::BashDoor (Actions.cpp:6594–6641, registered GameScript.cpp:533
	// AF_BLOCKING | AF_ALIVE): resolve the target (null → release); non-Actor
	// sender → release; ST_DOOR → pos = GetClosestApproach (plain Distance to
	// the nearer toOpen waypoint, Door.cpp:352–361 — NO personal-radius term);
	// ST_CONTAINER → pos = target->Pos, distance = PersonalDistance (Core.cpp:
	// 78–96 Point overload: sender radius ×4 only); any other type → release.
	// Beyond MAX_OPERATING_DISTANCE (40 px) → MoveNearerTo(Point), the Point
	// overload GSUtils.cpp:1650–1680: raw WalkTo(pos, 40) with NO radius
	// correction, and MNT::None means a walk that never started releases the
	// action (InMove() false → ReleaseCurrentAction). In range: CureInvisibility
	// + SetTargetMode(Attack) + TryBashLock + ReleaseCurrentAction.
	// Deviations (decisions.md 2026-11-09 round 69): the CureInvisibility and
	// GameControl target-mode legs touch UI/invisibility state the sim's
	// basher does not model — the bash itself proceeds identically; FaceTarget
	// (Highlightable.cpp:156) is a visual, skipped.
	registerAction(registry, "BashDoor", ({ action, owner, world }) => {
		if (owner.type !== TYPE.ACTOR) return "done"; // :6602–6605 not an Actor → release
		const target = world.resolveObject?.(actionObject(action), owner);
		if (!target) return "done"; // GetScriptableFromObject null → release
		let pos;
		let distance;
		if (target.type === TYPE.DOOR) {
			({ pos, distance } = target.closestApproach(owner)); // Door.cpp:352–361
		} else if (target.type === TYPE.CONTAINER) {
			pos = target.pos; // :6623 — *pos = &target->Pos
			distance = personalDistancePx(pos, owner); // PersonalDistance Point overload
		} else {
			return "done"; // :6628–6631 any other type → release
		}
		if (distance > MAX_OPERATING_DISTANCE) {
			owner.movable?.walkTo?.(pos, MAX_OPERATING_DISTANCE); // Point overload: no radius term
			if (owner.movable && !owner.movable.inMove) return "done"; // MNT::None give-up
			return undefined; // walking — blocking action keeps running
		}
		bashLockMount(target, owner, world);
		return "done"; // :6641 ReleaseCurrentAction
	});
	// Actions.cpp:2369–2385 Unlock(): clear the lock on the selected door
	// or container. The door's lock sound is outside the sim audio model.
	registerAction(registry, "Unlock", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner);
		if (target?.type === TYPE.DOOR) target.setDoorLocked(false);
		else if (target?.type === TYPE.CONTAINER) target.flags &= ~CONT_LOCKED;
		return "done";
	});
	// GameScript::OpenDoor (Actions.cpp:2572–2592, registered "opendoor"
	// GameScript.cpp:839): the door is re-resolved every pass; a null target
	// returns WITHOUT ReleaseCurrentAction — the action retries on the next
	// tick (:2576–2578). An Actor sender clears its modal state (Modal::None —
	// no modal model in the sim, deviation) and must pass door->TryUnlock
	// (:2583–2589), which also returns without release (keeps retrying while
	// no key turns up). Success: SetDoorOpen(true, playsound=false, sender
	// GlobalID, addTrigger=FALSE — the opened/harmlessopened trigger is
	// deliberately suppressed here, Door.cpp:234–237) + release (:2590–2591).
	registerAction(registry, "OpenDoor", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner);
		const door = target?.type === TYPE.DOOR ? target : null;
		if (!door) return undefined; // :2576–2578 null door: return, NO release
		if (owner.type === TYPE.ACTOR && !door.tryUnlock(owner, world.party ?? [])) return undefined; // :2586–2587 unlock refused: NO release
		const map = owner.map ?? world.currentMap;
		const { events } = door.setDoorOpen(true, {
			playsound: false, // :2590 arg2
			openerId: owner.globalId ?? 0, // :2579 gid (addTrigger=false makes it inert)
			addTrigger: false, // :2590 arg4 — the one BCS caller passing false
			map,
		});
		for (const ev of events) {
			if (ev.kind === "ui" && ev.action === "reset-target-mode") world.onResetTargetMode?.(); // SetEventFlag(EF_TARGETMODE), Door.cpp:270
		}
		return "done"; // :2591 ReleaseCurrentAction
	});
	// GameScript::CloseDoor (Actions.cpp:2594–2611, registered "closedoor"
	// GameScript.cpp:575): the same null-door (:2598–2600) and unlock-fail
	// (:2605–2606) quirks (no release → retry), but openerID 0 and
	// addTrigger defaults TRUE, so a closing pass queues
	// trigger_closed/harmlessclosed (Door.cpp:260–266).
	registerAction(registry, "CloseDoor", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner);
		const door = target?.type === TYPE.DOOR ? target : null;
		if (!door) return undefined; // :2598–2600 null door: return, NO release
		if (owner.type === TYPE.ACTOR && !door.tryUnlock(owner, world.party ?? [])) return undefined; // :2605–2606 unlock refused: NO release
		const map = owner.map ?? world.currentMap;
		const { events } = door.setDoorOpen(false, {
			playsound: false, // :2609 arg2
			openerId: 0, // :2609 arg3
			addTrigger: true, // Door.h:98 default
			map,
		});
		for (const ev of events) {
			if (ev.kind === "ui" && ev.action === "reset-target-mode") world.onResetTargetMode?.(); // SetEventFlag(EF_TARGETMODE), Door.cpp:270
		}
		return "done"; // :2610 ReleaseCurrentAction
	});
	/**
	 * Highlightable::TryPickLock dispatch (Actions.cpp:2561 `lockMount->TryPickLock`)
	 * shared by the PickLock action's door/container limbs. Triggers land on
	 * the lock MOUNT (`this->AddTrigger`, Highlightable.cpp:197 — Door:: and
	 * Container::TryPickLock call the core body directly); display and the
	 * reset-target-mode UI event go through the usual seams. The container
	 * unlock bit is cleared by the caller, mirroring the Container wrapper's
	 * SetContainerLocked(false) (Container.cpp:83–88); the door wrapper does
	 * its setDoorLocked(false) internally (Door.cpp:314).
	 * Deviation: the core's "sound" events ride unported audio, and its
	 * "xp" events wait for Game::PartyGiveXP (Game.cpp:1228–1248) — the
	 * host UI path still consumes both.
	 */
	function pickLockMount(target, owner, world) {
		const thieving = world.thieving ?? {};
		const args = {
			actor: owner,
			tables: thieving.tables ?? { maximumAbility: 25, strmod: [] }, // degraded fallback, round 69 law
			feedback: world.feedbackLevel ?? FT_ANY,
			strings: thieving.strings ?? ((hc) => hc),
		};
		const res =
			target.type === TYPE.DOOR
				? tryPickDoorLock(target, { ...args, partySize: world.party?.length || 1 })
				: tryPickLock(target, {
						...args,
						partySize: world.party?.length || 1,
						// no onUnlock: the core clears CONT_LOCKED itself (thieving.js :416 ≡ Container.cpp:83–88)
					});
		for (const t of res.triggers) target.addTrigger?.(t.id, t.param);
		for (const ev of res.events) {
			if (ev.kind === "display") {
				displayStringCore(world, owner, { strref: ev.strref, text: null, flags: ev.flags });
			} else if (ev.kind === "ui" && ev.action === "reset-target-mode") {
				world.onResetTargetMode?.(); // GameControl::ResetTargetMode (Highlightable.cpp:203)
			}
		}
		return res;
	}
	/**
	 * Highlightable::TryDisarm dispatch (Actions.cpp:2494–2501 `tar->TryDisarm`),
	 * the RemoveTraps action's door/container limb. Triggers land on the trap
	 * MOUNT (Highlightable.cpp:270–316 — success disarm + the spring-on-fail
	 * TriggerTrap (:318) both `this->AddTrigger`); a failed disarm SPRINGS the
	 * trap and (non-reset) clears `trapped` there. Display and the
	 * reset-target-mode UI event go through the usual seams.
	 * Deviation: the core's "xp" events wait for Game::PartyGiveXP
	 * (Game.cpp:1228–1248) and "sound" rides unported audio — pickLockMount law.
	 */
	function disarmMount(target, owner, world) {
		const thieving = world.thieving ?? {};
		const res = tryDisarm(target, {
			actor: owner,
			rng: world.rng,
			tables: thieving.tables ?? { maximumAbility: 25, strmod: [] }, // degraded fallback, round 69 law
			strings: thieving.strings ?? ((hc) => hc),
			feedback: world.feedbackLevel ?? FT_ANY,
			partySize: world.party?.length || 1,
		});
		for (const t of res.triggers) target.addTrigger?.(t.id, t.param);
		for (const ev of res.events) {
			if (ev.kind === "display") {
				displayStringCore(world, owner, { strref: ev.strref, text: null, flags: ev.flags });
			} else if (ev.kind === "ui" && ev.action === "reset-target-mode") {
				world.onResetTargetMode?.(); // Highlightable.cpp:309
			}
		}
		return res;
	}
	// GameScript::RemoveTraps (Actions.cpp:2439–2518, registered "removetraps"
	// GameScript.cpp:894; ACTION.ids 28 RemoveTraps(O:Trap*) — bindActionIds
	// binds the id). Engine action queued by the GUI disarm verb; unlike
	// PickLock its gate is NOT IsLocked but the Highlightable trap flags
	// Trapped && TrapDetected (:2471/:2477 — TryToPick's RemoveTraps limb,
	// GameControl.cpp:1833, shows the verb under exactly this gate).
	// Non-Actor (:2442–2446) / unresolved (:2447–2451) / other type
	// (:2488–2490) → release. ST_DOOR already open → silent release
	// (:2464–2468); pos/distance via GetClosestApproach (:2470).
	// ST_CONTAINER: plain Pos + Distance Point overload, NO radius term
	// (:2475, Core.cpp:36–42 — same law as the PickLock container limb).
	// In range: TryDisarm runs ONLY when the trap flags hold (:2493–2494);
	// else a SILENT no-op ("no trap here" comment, :2509–2511) — then
	// SetWait(1) + release UNCONDITIONALLY on every non-walk path
	// (:2516–2517), unlike PickLock's gated pick. Out of range: MoveNearerTo
	// Point overload (MNT::None no-start ⇒ release), keep running (:2513–2514).
	// Deviations (decisions.md 2026-11-10 round 74): SetOrientation (:2492)
	// visual; the ST_PROXIMITY limb (:2479–2487) is unported — InfoPoint trap
	// regions have no resolvable Scriptable identity yet (no globalId
	// allocation at boot), upstream itself flags its waypoint "incorrect!
	// will cause actor to enter trap" (:2481–2482), and its disarm-gate adds
	// CanDetectTrap (:2485) plus the unconditional actor->SetDisarmingTrap
	// (Actor.h:1092–1093) whose only consumer is InfoPoint.cpp:196's
	// "allow entering trap when trying to disarm" leg of the trap-arming law
	// (IF_INTRAP, unported) — the whole InfoPoint trap subsystem is backlog.
	registerAction(registry, "RemoveTraps", ({ action, owner, world }) => {
		if (owner.type !== TYPE.ACTOR) return "done"; // :2442–2446
		const target = world.resolveObject?.(actionObject(action), owner);
		if (!target) return "done"; // :2447–2451
		let pos;
		let distance;
		let trapped;
		if (target.type === TYPE.DOOR) {
			if (target.isDoorOpen()) return "done"; // :2464–2468 "door is already open"
			({ pos, distance } = target.closestApproach(owner)); // :2470 Door.cpp:352–361
			trapped = Boolean(target.trapped) && Boolean(target.trapDetected); // :2471
		} else if (target.type === TYPE.CONTAINER) {
			pos = target.pos; // :2475
			distance = distancePx(pos, owner); // :2476 no radius term (Core.cpp:36–42)
			trapped = Boolean(target.trapped) && Boolean(target.trapDetected); // :2477
		} else {
			return "done"; // :2488–2490 default (incl. the unported ST_PROXIMITY)
		}
		if (distance > MAX_OPERATING_DISTANCE) {
			owner.movable?.walkTo?.(pos, MAX_OPERATING_DISTANCE); // :2513–2514
			if (owner.movable && !owner.movable.inMove) return "done"; // MNT::None never started
			return undefined;
		}
		if (trapped) disarmMount(target, owner, world); // :2493–2511
		// else :2509–2511 "no trap here" — upstream silent, no message
		owner.setWait?.(1); // :2516
		return "done"; // :2517
	});
	// GameScript::PickLock (Actions.cpp:2520–2569, registered "picklock"
	// GameScript.cpp:844 AF_BLOCKING): the Pick-cursor engine action queued by
	// GameControl::TryToPick's ST_DOOR/ST_CONTAINER limb (GameControl.cpp:
	// 1826–1832). Non-Actor or unresolved target → release (:2523–2531).
	// ST_DOOR already open → release, NO message (:2536–2541); pos/distance
	// via GetClosestApproach for the door (:2542), plain Pos + Personal-
	// Distance for the container (:2543–2546); any other type → release
	// (:2547–2549). In range: TryPickLock runs ONLY when IsLocked()
	// (:2558–2561); beyond MAX_OPERATING_DISTANCE: MoveNearerTo Point
	// overload (MNT::None no-start ⇒ release), keep running (:2563–2566).
	// SetWait(1) then release (:2567–2568). Deviations: SetOrientation
	// (:2557) visual.
	registerAction(registry, "PickLock", ({ action, owner, world }) => {
		if (owner.type !== TYPE.ACTOR) return "done"; // :2523–2526
		const target = world.resolveObject?.(actionObject(action), owner);
		if (!target) return "done"; // :2528–2531
		let pos;
		let distance;
		if (target.type === TYPE.DOOR) {
			if (target.isDoorOpen()) return "done"; // :2536–2541 "door is already open"
			({ pos, distance } = target.closestApproach(owner)); // :2542 Door.cpp:352–361
		} else if (target.type === TYPE.CONTAINER) {
			pos = target.pos; // :2544 *pos = &container->Pos
			distance = distancePx(pos, owner); // :2545 Distance Point overload (Core.cpp:36–42) — NO radius term, unlike BashDoor's container limb (Core.cpp:44, :6625)
		} else {
			return "done"; // :2547–2549 default → release
		}
		if (distance > MAX_OPERATING_DISTANCE) {
			owner.movable?.walkTo?.(pos, MAX_OPERATING_DISTANCE); // :2563–2566
			if (owner.movable && !owner.movable.inMove) return "done"; // MNT::None never started
			return undefined;
		}
		if (target.isLocked()) pickLockMount(target, owner, world); // :2558–2561
		owner.setWait?.(1); // :2567
		return "done"; // :2568
	});
	// GameScript::ToggleDoor (Actions.cpp:2612–2655, registered "nidspecial9"
	// GameScript.cpp:834 AF_BLOCKING — an internal hack with NO ACTION.ids
	// entry): GemRB's door-USE action, queued by GameControl::HandleDoor when
	// the player left-clicks a door in normal target mode with
	// int0Parameter = door->GetGlobalID() (GameControl.cpp:2036–2064).
	// Differences from OpenDoor/CloseDoor kept verbatim:
	//   - the door is looked up by GLOBAL ID in the actor's area
	//     (GetDoorByGlobalID, :2622), not resolved from an object reference;
	//   - null door AND unlock-refusal RELEASE the action (:2624–2627,
	//     :2645) where OpenDoor/CloseDoor keep running;
	//   - out of range walks (MoveNearerTo Point overload, MNT::None,
	//     :2651–2652) instead of giving up;
	//   - unlock refusal announces HCStrings::DoorLocked under FT_MISC, or
	//     the iwd2 DOOR_LOCKEDINFOTEXT (Door.h:33, 0x8000) custom string
	//     ungated (:2634–2638), and queues trigger_failedtoopen 0xaf on the
	//     DOOR with the actor globalID (:2640);
	//   - success calls SetDoorOpen(!IsOpen(), TRUE, actorGID) (:2647) —
	//     playsound TRUE and addTrigger default TRUE, the opposite of
	//     OpenDoor's trigger-less pass; SetWait(1) before release (:2653).
	// Deviations (decisions.md 2026-11-10 round 71): SetModal(None) (:2620)
	// and SetOrientation (:2631) unmodelled; the refusal DS_OPEN_FAIL/
	// DS_CLOSE_FAIL sounds (:2642–2644) and the success open/close sounds
	// ride audio, not yet ported; the custom string's LIGHTGREY and the
	// HC message's door location are host-side presentation.
	registerAction(registry, "ToggleDoor", ({ action, owner, world }) => {
		if (owner.type !== TYPE.ACTOR) return "done"; // :2614–2618
		const map = owner.map ?? world.currentMap;
		// :2622 — TileMap::GetDoorByGlobalID over the area's doors
		const door = map?.doors?.find((d) => d.globalId === action.int0);
		if (!door) return "done"; // :2624–2627 null → RELEASE (unlike OpenDoor)
		const { pos, distance } = door.closestApproach(owner); // :2629–2630
		if (distance > MAX_OPERATING_DISTANCE) {
			owner.movable?.walkTo?.(pos, MAX_OPERATING_DISTANCE); // :2651 Point overload
			if (owner.movable && !owner.movable.inMove) return "done"; // MNT::None never started
			return undefined;
		}
		if (!door.tryUnlock(owner, world.party ?? [])) {
			const strings = world.thieving?.strings ?? ((hc) => hc);
			if (door.flags & DOOR_LOCKEDINFOTEXT && door.openFailureText !== 0xffffffff) {
				// :2634–2636 DisplayString(LockedStrRef, LIGHTGREY, SOUND|SPEECH)
				displayStringCore(world, owner, {
					strref: door.openFailureText,
					text: null,
					flags: DS_CONSOLE | DS_SPEECH,
				});
			} else if ((world.feedbackLevel ?? FT_ANY) & FT_MISC) {
				// :2638 DisplayMsgAtLocation(HCStrings::DoorLocked, FT_MISC)
				displayStringCore(world, owner, {
					strref: strings(HC.DoorLocked),
					text: null,
					flags: DS_CONSOLE | DS_AREA,
				});
			}
			door.addTrigger?.(TRIGGER_FAILEDTOOPEN, owner.globalId ?? 0); // :2640 trigger_failedtoopen
			// :2642–2644 PlayDefaultSound(IsOpen() ? DS_CLOSE_FAIL : DS_OPEN_FAIL) — audio unported
			return "done"; // :2645–2646 ReleaseCurrentAction + "don't open door"
		}
		const { events } = door.setDoorOpen(!door.isDoorOpen(), {
			playsound: true, // :2647 arg2 TRUE — OpenDoor passed false
			openerId: owner.globalId ?? 0, // :2647 arg3
			addTrigger: true, // Door.h:98 default — OpenDoor passed false
			map,
		});
		for (const ev of events) {
			if (ev.kind === "ui" && ev.action === "reset-target-mode") world.onResetTargetMode?.(); // Door.cpp:270
		}
		owner.setWait?.(1); // :2653
		return "done"; // :2654
	});
	// Actions.cpp:3097–3139. Joining never moves or selects the actor.
	registerAction(registry, "JoinParty", ({ owner, world }) => {
		world.joinParty(owner);
		return "done";
	});
	// GameScript.cpp:660 binds EraseJournalEntry to RemoveJournalEntry
	// (Actions.cpp:3866–3869).
	registerAction(registry, "EraseJournalEntry", ({ action, world }) => {
		world.deleteJournalEntry(action.int0);
		return "done";
	});
	const isDead = (a) => (a.internalFlags ?? 0) & IF_REALLYDIED;
	// Actions.cpp:872–883 Enemy(): clear charm and change the actor's EA.
	registerAction(registry, "Enemy", ({ owner }) => {
		if (owner.type === TYPE.ACTOR) {
			owner.fxqueue?.removeAllEffectsByOpcode(5); // FXOpcodes.cpp:720, State:Charmed
			owner.allegiance = EA.ENEMY;
			info("Action", "{} turns hostile", describeActor(owner));
		}
		return "done";
	});
	// GameScript/Actions.cpp:5197 AttackOneRound: the stored object is
	// re-resolved every pass (invalid → release, GA_NO_DEAD); the first
	// pass opens CurrentActionState = core->Time.round_size (60), AttackCore
	// runs every pass, and the action releases when the round drains.
	// beginAttack's nextAttackTick clock is the swing gate, mirroring
	// Actor::Attack's round check under GemRB's per-pass AttackCore.
	registerAction(registry, "AttackOneRound", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner);
		if (!target || isDead(target)) return "done"; // R_ERROR
		const state = owner.currentActionState ?? 0;
		// Upstream runs AttackCore on every pass of the round (:5214), so a
		// fleeing target gets walked after, not just swung at. A
		// door/container hit in range makes AttackCore release the current
		// action itself (GSUtils.cpp:1594) — mirror that here.
		if (attackCore(owner, target, world) === "done") {
			owner.currentActionState = 0;
			return "done";
		}
		const next = state === 0 ? ROUND_TICKS - 1 : state - 1; // open round_size, then drain
		if (next <= 0) {
			owner.currentActionState = 0;
			return "done";
		}
		owner.currentActionState = next;
		return undefined;
	});
	// GameScript/Actions.cpp:5340 AttackReevaluate(O, I:Recheck): the hold
	// window is int0 ticks (30 on disc). Each pass re-resolves the object —
	// GemRB drops the cached CurrentActionTarget when the stored actor fails
	// ValidTarget(GA_NO_DEAD|GA_NO_UNSCHEDULED|GA_NO_HIDDEN), letting the
	// selector re-evaluate (e.g. to a fresh NearestEnemyOf). On window
	// expiry it releases *even if the target lives*: the script itself then
	// re-runs and re-issues the action, and that re-issue is the
	// reevaluation loop. int0 = 0 degenerates to a single pass.
	registerAction(registry, "AttackReevaluate", ({ action, owner, world }) => {
		const state = owner.currentActionState ?? 0;
		const target = world.resolveObject?.(actionObject(action), owner);
		if (!target || isDead(target)) return "done";
		// AttackCore every pass (:5375) — tracks a fleeing target; the
		// door/container limb releases the action (:1594).
		if (attackCore(owner, target, world) === "done") {
			owner.currentActionState = 0;
			return "done";
		}
		const next = state === 0 ? action.int0 - 1 : state - 1;
		if (next <= 0) {
			owner.currentActionState = 0;
			return "done";
		}
		owner.currentActionState = next;
		return undefined;
	});
	// Actions.cpp:3428–3433 IncrementGlobal: adds, creating from 0.
	registerAction(registry, "IncrementGlobal", ({ action, owner, world }) => {
		const current = readScriptVariable(action, owner, world);
		if (current !== undefined) writeScriptVariable(action, owner, world, current + action.int0);
		return "done";
	});
	// Actions.cpp:1957–1959 has an empty opcode body. Response::Execute
	// handles compiled Continue as flow control before the action queue.
	registerAction(registry, "Continue", () => "done");
	// ACTION.ids 106 Shout(I:ID*): area-local, distance-gated broadcast;
	// Heard() is the matching predicate (see broadcastShout).
	registerAction(registry, "Shout", ({ action, owner, world }) => {
		broadcastShout(owner, world, action.int0, false);
		return "done";
	});
	// ACTION.ids 212 GlobalShout(I:ID*): same as Shout with the distance
	// limit cancelled (Actions.cpp:5153; still the shouter's area only).
	registerAction(registry, "GlobalShout", ({ action, owner, world }) => {
		broadcastShout(owner, world, action.int0, true);
		return "done";
	});
	// ACTION.ids 17 Help(): Map::Shout(actor, 0, false) (Actions.cpp:5166)
	// — the shoutID==0 path stores trigger_help instead of trigger_heard.
	registerAction(registry, "Help", ({ owner, world }) => {
		broadcastShout(owner, world, 0, false);
		return "done";
	});
	registerAction(registry, "Deactivate", ({ action, owner, world }) => {
		// Actions.cpp:2790–2815. A missing named target only falls back to
		// area animation lookup (pending), never to hiding the sender.
		const selector = actionObject(action);
		const target = selector ? world.resolveObject?.(selector, owner) : owner;
		if (target?.type !== TYPE.ACTOR) return "done";
		target.deactivated = true;
		if (dbgEnabled()) dbg("Action", "Deactivate: {} leaves the scheduler", describeActor(target));
		return "done";
	});
	// Actions.cpp:757–760 / GSUtils.cpp:849–918. CRE lookup is async in
	// the sim. Hold the source slot and mount only on its next action pass.
	registerAction(registry, "CreateCreature", ({ action, owner, world, entry }) => {
		const map = owner.map ?? world.currentMap;
		if (!entry || !map?.prepareCreature) return "done";
		if (!entry.creatureLoad) {
			const point = action.point ?? { x: action.x, y: action.y };
			const pos = point.x === -1 && point.y === -1 ? { ...owner.pos } : point;
			const load = { map, settled: false, actor: null, error: null };
			entry.creatureLoad = load;
			void map
				.prepareCreature({
					resRef: action.str0,
					scriptName: action.str1,
					pos,
					orientation: action.int0,
				})
				.then(
					(actor) => {
						load.actor = actor;
						load.settled = true;
					},
					(error) => {
						load.error = error;
						load.settled = true;
					},
				);
			return undefined;
		}
		const load = entry.creatureLoad;
		if (!load.settled) return undefined;
		if (!load.actor) {
			warn(
				"Action",
				"CreateCreature {} failed: {}",
				action.str0,
				load.error?.message ?? "CRE missing",
			);
		} else if (load.map === map) map.addActor(load.actor, world);
		return "done";
	});
	// Spell-casting wrappers of SpellCore (GSUtils.cpp:2236). Flags per
	// Actions.cpp: ForceSpell (:2721) = SC_NOINTERRUPT|SC_SETLEVEL — no
	// range check, no spellbook; ReallyForceSpell (:2745) adds SC_INSTANT.
	// Both run the multi-pass state machine in spells.js.
	registerAction(registry, "ForceSpell", spellCoreAction(SC.NOINTERRUPT | SC.SETLEVEL));
	registerAction(
		registry,
		"ReallyForceSpell",
		spellCoreAction(SC.NOINTERRUPT | SC.SETLEVEL | SC.INSTANT),
	);
	// GameScript::ForceSpellPoint (114, AF_BLOCKING, Actions.cpp:2731–2734):
	// SpellPointCore(SC_NOINTERRUPT | SC_SETLEVEL) — point-cast twin;
	// ForceSpellPointRange (319, :2736–2739) swaps SETLEVEL for
	// SC_RANGE_CHECK (walk to the point before casting). Both ride the
	// multi-pass machine in spells.js spellPointCoreAction; the target is
	// the **point** (action x/y slots — ParseBCS.cpp:241 layout) and the
	// payload lands per the projectile caster-fallback law
	// (Projectile.cpp:436–441).
	registerAction(registry, "ForceSpellPoint", spellPointCoreAction(SC.NOINTERRUPT | SC.SETLEVEL));
	// GameScript::ReallyForceSpellPoint (Actions.cpp:2751): the instant point-cast
	// twin (adds SC_INSTANT) — the op-148 Spell:CastPoint instant bridge.
	registerAction(
		registry,
		"ReallyForceSpellPoint",
		spellPointCoreAction(SC.NOINTERRUPT | SC.SETLEVEL | SC.INSTANT),
	);
	registerAction(
		registry,
		"ForceSpellPointRange",
		spellPointCoreAction(SC.NOINTERRUPT | SC.RANGE_CHECK),
	);
	// GameScript::Spell (31, AF_BLOCKING|AF_ALIVE, Actions.cpp:2689): the
	// canonical AI cast — SpellCore with SC_NO_DEAD|SC_RANGE_CHECK|
	// SC_DEPLETE|SC_AURA_CHECK; SpellNoDec (191, :2702) drops SC_DEPLETE
	// and is interruptible like every non-SC_NOINTERRUPT SpellCore run.
	// SC_DEPLETE is a no-op in the sim (actors carry no spellbook;
	// Actor.cpp:4203 spell-scan skipped); RANGE/AURA live in spells.js
	// spellCorePass. AF_ALIVE = "abort if sender has IF_STOPATTACK"
	// (GameScript.cpp:2297 — the sim never sets that flag, dead senders
	// simply keep running their queue like GemRB's dying ones briefly do).
	registerAction(
		registry,
		"Spell",
		spellCoreAction(SC.NO_DEAD | SC.RANGE_CHECK | SC.DEPLETE | SC.AURA_CHECK),
	);
	registerAction(
		registry,
		"SpellNoDec",
		spellCoreAction(SC.NO_DEAD | SC.RANGE_CHECK | SC.AURA_CHECK),
	);
	// Spellbook casting window (round 261): castSpellNow queues this instead of
	// delivering instantly. SETLEVEL reads the caster level from int0; NO_DEAD
	// re-resolves the target per pass; NO SC.NOINTERRUPT → a damaging hit disrupts
	// the cast (the window). No RANGE_CHECK (the host validated the target) and no
	// DEPLETE (castSpellNow depletes at cast start, lost on disruption).
	registerAction(registry, "SpellbookCast", spellCoreAction(SC.SETLEVEL | SC.NO_DEAD));
	// GameScript::ApplySpell (160, non-blocking, Actions.cpp:6485): resolve
	// the spell (str0 resref else int0 spell number — ResolveSpellName) and
	// the object operand; ST_ACTOR → core->ApplySpell(res, tar, Sender,
	// int1) = Interface::ApplySpell (Interface.cpp:3648–3659): spell lookup
	// → GetHeaderIndexFromLevel(level) → the header's effect block goes
	// straight onto the target's fxqueue — no casting, no projectile, no
	// range or line-of-sight. The ST_POINT limb (:6502, ApplySpellPoint)
	// is unported: compiled disc scripts resolve the operand to actors.
	registerAction(registry, "ApplySpell", ({ action, owner, world }) => {
		const resRef = action.str0 ? action.str0.toUpperCase() : spellNumberToResRef(action.int0);
		if (!resRef) return "done";
		const target = world.resolveObject?.(actionObject(action), owner);
		if (!target) return "done";
		const loader = world.spellLoader;
		const spell = loader?.peek?.(resRef);
		if (spell === undefined) {
			if (!loader) return "done";
			if (owner.applySpellWaitRef !== resRef) {
				owner.applySpellWaitRef = resRef;
				loader.load(resRef).catch(() => {});
			}
			return undefined; // hold one-action while the async SPL lands
		}
		owner.applySpellWaitRef = undefined;
		if (!spell?.extHeaders?.length) return "done"; // Exists() false → return
		const level = action.int1;
		applySpellEffects(
			owner,
			spell,
			getHeaderIndexFromLevel(spell.extHeaders, level, spell.flags),
			level,
			target,
			world,
		);
		return "done";
	});
	// GameScript::Kill (131, non-blocking, Actions.cpp:4023): resolve the
	// operand (non-actors ignored) and queue fx_death
	// (FX_DURATION_INSTANT_PERMANENT) on it. The sim's combat.js die() is
	// the death-chain equivalent — used directly instead of an fxqueue
	// round-trip (documented deviation); re-killing an already dead target
	// is as idempotent upstream as here.
	registerAction(registry, "Kill", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner);
		if (target) die(target);
		return "done";
	});
	// Actions.cpp:840–855. The load holds the source slot until the named
	// program is ready. Explicit area previews can opt out of cinematics.
	registerAction(registry, "StartCutSceneMode", ({ world }) => {
		if (world.cutscenesEnabled !== false) world.cutSceneMode = true;
		return "done";
	});
	registerAction(registry, "EndCutSceneMode", ({ world }) => {
		world.cutSceneMode = false;
		return "done";
	});
	registerAction(registry, "StartCutScene", ({ action, owner, world, entry }) => {
		if (world.cutscenesEnabled === false) return "done";
		const loader = world.scriptLoader;
		const program = loader?.peek(action.str0);
		if (loader && program === undefined) {
			if (!entry.cutSceneLoading) {
				entry.cutSceneLoading = true;
				void loader.load(action.str0);
			}
			return undefined;
		}
		const queued = program ? queueCutScene(program, owner, world, Boolean(action.int0)) : 0;
		if (!queued) {
			// With an incomplete install, keep the viewer usable if the
			// program is missing or no recipient could take its actions.
			world.cutSceneMode = false;
			warn("Cutscene", "{} has no runnable responses", action.str0);
		} else {
			info("Cutscene", "{} dispatched {} response(s)", action.str0, queued);
		}
		return "done";
	});
	// Actions.cpp:857–861. EvaluateAllBlocks reads the recipient from this
	// action before execution; its opcode body itself only logs.
	registerAction(registry, "CutSceneID", ({ owner }) => {
		dbg("GameScript", "CutSceneID was called by {}!", describeActor(owner));
		return "done";
	});
	// GameScript::SetInterrupt (86, AF_INSTANT, Actions.cpp:6777):
	// int0 ? Interrupt() : NoInterrupt() — the IF_NOINT switch the
	// script-runner gate (round 56) consumes. GemRB's Actor::Interrupt also
	// aborts casting/attacks directly; the sim's gate drops trigger dispatch
	// while IF_NOINT holds instead (deviation: a cast in flight finishes).
	registerAction(registry, "SetInterrupt", ({ action, owner }) => {
		if (action.int0) owner.interrupt?.();
		else owner.noInterrupt?.();
		return "done";
	});
	// GameScript::Face (84, AF_BLOCKING, Actions.cpp:1799): int0 == -1 →
	// RandomOrientation() — RAND(0,15), Orientation.h:58 — else
	// ClampToOrientation; SetOrientation; SetWait(1) burns one script pass
	// ("turning takes time", the `// todo, blocking?` quirk kept verbatim);
	// release. Random facing goes through Math.random rather than the sim's
	// seeded dice (scripts rarely need determinism for a shrug).
	registerAction(registry, "Face", ({ action, owner }) => {
		owner.facing =
			action.int0 === -1 ? Math.floor(Math.random() * 16) : Math.max(0, Math.min(15, action.int0));
		owner.setWait?.(1);
		return "done";
	});
	// GameScript::FaceObject (229, AF_BLOCKING, Actions.cpp:1823): resolve
	// the object (invalid → plain release), face it, SetWait(1), release.
	registerAction(registry, "FaceObject", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner);
		if (target) faceTarget(owner, target);
		owner.setWait?.(1);
		return "done";
	});
	// GameScript::JumpToPoint (48, non-blocking, Actions.cpp:581):
	// actor->SetPosition(pointParameter, true) — movable.js teleportActor
	// (unstamp/stamp); no searchmap-fit AdjustPosition and the
	// protagonist branch's MoveFamiliars follower drag are unmodelled.
	registerAction(registry, "JumpToPoint", ({ action, owner }) => {
		teleportActor(owner, action.x, action.y);
		return "done";
	});
	// GemRB `Destination != pointParameter` point-equality gate.
	const samePoint = (p, x, y) => !!p && p.x === x && p.y === y;
	// GameScript::MoveToPoint (23, AF_BLOCKING, Actions.cpp:1313): re-issue
	// the walk while `!InMove() || Destination != point` (goal distance
	// int0); give up the moment the walk stops — arrival or a failed path
	// search both land in ClearPath + release (the `// we should probably
	// instead keep retrying` comment stands). Upstream's IWD2-only
	// x<0 → HomeLocation limb is skipped (BG2 never emits it; no home
	// locations on sim actors).
	registerAction(registry, "MoveToPoint", ({ action, owner }) => {
		const mv = owner.movable;
		if (!mv) return "done"; // GemRB's Actor cast failing → release
		if (!mv.inMove || !samePoint(mv.destination, action.x, action.y)) {
			mv.walkTo({ x: action.x, y: action.y }, action.int0);
		}
		if (!mv.inMove) {
			mv.clearPath();
			return "done";
		}
		return undefined;
	});
	// GameScript::MoveToPointNoInterrupt (207, AF_BLOCKING, Actions.cpp:1219):
	// the same walk loop, but it passes the **IF_NOINT constant (0x8) as
	// WalkTo's goal-distance argument** — Movable.h:183's second parameter
	// is MinDistance, so despite the name the action never touches IF_NOINT
	// at all (the upstream `// should we always force IF_NOINT here?`
	// comment marks the confusion). Kept verbatim: walk to within 8 px, and
	// on the release pass call Interrupt() + ClearPath() — clearing a flag
	// this action never set.
	registerAction(registry, "MoveToPointNoInterrupt", ({ action, owner }) => {
		const mv = owner.movable;
		if (!mv) return "done";
		if (!mv.inMove || !samePoint(mv.destination, action.x, action.y)) {
			mv.walkTo({ x: action.x, y: action.y }, 8); // IF_NOINT as distance!
		}
		if (!mv.inMove) {
			owner.interrupt?.();
			mv.clearPath();
			return "done";
		}
		return undefined;
	});
	// GameScript::Attack (3, AF_BLOCKING|AF_ALIVE, Actions.cpp:5295) →
	// AttackCore (GSUtils.cpp:1512–1602): re-resolve the stored object every
	// pass (GA_NO_DEAD resolve: dead/invalid/self → release); the
	// invisible-or-unreachable limb queues trigger_targetunreachable
	// (0x26) on the target's globalId and releases; the walk-or-swing limb
	// is `!WithinPersonalRange(attacker, target, weaponRange)` where
	// weaponRange = GetWeaponRange(left hand/right hand), +10 for
	// doors/containers (GSUtils.cpp:1568–1571, limb :1584) — walk to
	// Feet2Pixels(weaponRange) away (MoveNearerTo stop point), else swing
	// through beginAttack (round-gated by nextAttackTick — the established
	// AttackOneRound deviation). Unlike AttackReevaluate it never times
	// out: upstream holds the action until the target goes invalid.
	// Deviations: single-handed weaponInfo (no dual-wielding max of both
	// hands), no StopAttack/IF_STOPATTACK write, no line-of-sight/CanSee
	// limb (GSUtils.cpp:1585–1586). Doors/containers resolve through
	// world.resolveObject (round 69, Matching.cpp:281–302 order) and bash
	// the lock via AttackCore's door/container limb.
	registerAction(registry, "Attack", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner);
		if (!target || isDead(target) || target === owner) return "done";
		if (isInvisibleTo(target, owner)) {
			owner.addTrigger?.(TRIGGER_TARGETUNREACHABLE, target.globalId);
			return "done";
		}
		if (attackCore(owner, target, world) === "done") return "done"; // door/container limb (:1594)
		return undefined;
	});
	// GameScript::Dialogue (8) / StartDialogueNoSet (198), Actions.cpp:2045
	// and :2317: BeginDialog(BD_SOURCE|BD_TALKCOUNT|BD_CHECKDIST) versus
	// BeginDialog(BD_TALKCOUNT|BD_SOURCE) — the only difference is the
	// 40 px approach limb. Both are AF_BLOCKING (GameScript.cpp:624/:1047),
	// so banter.js beginConversation's approach-hold lands here.
	registerAction(registry, "Dialogue", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner);
		if (!target) return "done";
		return beginConversation(world, owner, target, { checkDist: true, talkCount: true });
	});
	registerAction(registry, "StartDialogueNoSet", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner);
		if (!target) return "done";
		return beginConversation(world, owner, target, { checkDist: false, talkCount: true });
	});
	// GameScript::SetNumTimesTalkedTo (166, non-blocking, Actions.cpp:3661):
	// TalkCount is an Actor member and the object operand is ignored — the
	// write lands on the sender even if the script names someone else.
	registerAction(registry, "SetNumTimesTalkedTo", ({ action, owner }) => {
		owner.talkCount = action.int0;
		return "done";
	});
	// GameScript::NoAction (Actions.cpp:98-101): installs ACT_NONE as the
	// current action when the scriptable is idle — a no-op queue filler.
	// Our runner releases the action on "done", leaving the same idle
	// state; the upstream "busy ⇒ refused" limb needs no analogue because
	// a running action never executes this one.
	// Equip opcode family — AR0603 census: placed duergars/shadow thieves
	// run the stock combat-entry block `EquipMostDamagingMelee()` /
	// `EquipRanged()` from their binary BCS.
	registerAction(registry, "EquipMostDamagingMelee", ({ owner }) => {
		// GameScript::EquipMostDamagingMelee (Actions.cpp:6718–6725) is a
		// bare wrapper: Inventory::EquipBestWeapon(EQUIP_MELEE)
		// (Inventory.cpp:1784–1823). That scan only sees CRE item slots
		// (SLOT_MELEE..LAST_MELEE, Inventory.cpp:1800–1817); the sim boots
		// placed CREs stat-only with no item-slot model
		// (docs/engine/specs/inventory.md deviations), so damage stays -1,
		// bestSlot stays SLOT_FIST (:1786) and EquipItem(SLOT_FIST) (:1822)
		// is GemRB's "go bare-handed" — the exact no-op an unarmed monster
		// performs upstream. Deviation (documented in decisions.md this
		// round): a monster whose CRE *has* equipped weapons upstream would
		// re-pick its best melee slot; ours keeps current state because
		// there is nothing to scan.
		if (dbgEnabled())
			dbg(
				"Action",
				"{} EquipMostDamagingMelee: empty slot scan → SLOT_FIST no-op (Inventory.cpp:1784–1822)",
				describeActor(owner),
			);
		return "done";
	});
	registerAction(registry, "EquipRanged", ({ owner }) => {
		// GameScript::EquipRanged (Actions.cpp:6727–6734) → EquipBestWeapon
		// (EQUIP_RANGED): CanEquipRanged (Inventory.cpp:1752–1779) scans
		// ranged+melee slots for GetDamagePotential(true) and returns false
		// when nothing is found, so the `bestSlot == SLOT_FIST &&
		// !checkAll` guard (:1797) **returns before EquipItem** — an even
		// stricter no-op than the melee limb. Same empty-scan deviation as
		// EquipMostDamagingMelee above.
		if (dbgEnabled())
			dbg(
				"Action",
				"{} EquipRanged: CanEquipRanged finds no ranged item → early return (Inventory.cpp:1795–1798)",
				describeActor(owner),
			);
		return "done";
	});
	registerAction(registry, "NoAction", () => "done");
	// GameScript::ClearActions (Actions.cpp:3641-3659): target is the
	// object operand (objects[1] upstream; our EE-layout actionObject()
	// convention), defaulting to the sender; an unresolvable operand is a
	// logged refusal, not an error. Stop(3) = our stop() (Scriptable::Stop
	// keeps a non-interruptible current action — ported in scriptable.js).
	// DEV: SetModal(Modal::None) has no sim analogue (modal states are not
	// modelled yet).
	registerAction(registry, "ClearActions", ({ action, owner, world }) => {
		const sel = actionObject(action);
		let target = owner;
		if (sel) {
			target = world.resolveObject?.(sel, owner) ?? null;
			if (!target) {
				warn("GameScript", "Couldn't find target for ClearActions!");
				return "done";
			}
		}
		target.stop?.();
		return "done";
	});
	// GameScript::ClearAllActions (Actions.cpp:3618-3637): every other
	// living actor in the sender's area is stopped (GA_NO_DEAD). DEV: the
	// GetActor(i, true) visible-subset flag is ignored (no display
	// partition in the sim — all placed actors are iterated),
	// SetModal(None) is unmodelled, and the master-area "stop the game
	// script" limb is unported (BG2 areas are never master areas).
	registerAction(registry, "ClearAllActions", ({ owner, world }) => {
		const map = owner.map ?? world.currentMap;
		for (const act of map?.actors ?? []) {
			if (act === owner || act.dead) continue;
			act.stop?.();
		}
		return "done";
	});
	// GameScript::AddJournalEntry (Actions.cpp:3853-3856): straight
	// Game::AddJournalEntry(int0 strref, int1 section, int2 group) — the
	// dedupe/SOLVED-group law already lives in game.js addJournalEntry.
	registerAction(registry, "AddJournalEntry", ({ action, world }) => {
		world.addJournalEntry?.(action.int0, action.int1, action.int2);
		return "done";
	});
	// Actions.cpp:2988–2992. Audio/Playback.cpp:124–144 indexes defsound.2da
	// by DS_GOTXP (defsounds.h:43); it fires even if no XP could be shared.
	registerAction(registry, "AddExperienceParty", ({ action, world }) => {
		world.shareExperience(action.int0 | 0);
		const resref = world.tableLoader?.peek("defsound")?.queryField(31, 0);
		if (isRealResRef(resref)) world.onPlaySound?.({ resref, speech: false });
		return "done";
	});
	// Actions.cpp:4051/4057 SetReputation / IncReputation (×10 scale).
	registerAction(registry, "SetReputation", ({ action, world }) => {
		world.setReputation?.((action.int0 | 0) * 10);
		return "done";
	});
	registerAction(registry, "IncReputation", ({ action, world }) => {
		world.setReputation?.((world.reputation ?? 100) + (action.int0 | 0) * 10);
		return "done";
	});
	// Actions.cpp:2944–2963 AddXPObject(O:OBJECT*,I:XP*): award XP to one actor
	// (wisdom bonus + class cap via Game::addExperience).
	registerAction(registry, "AddXPObject", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner) ?? owner;
		if (target?.type === TYPE.ACTOR) world.addExperience?.(target, action.int0 | 0);
		return "done";
	});
	// Actions.cpp:4207–4240 CreateItem / GiveItemCreate(S:ResRef,I:*,I:*,I:*):
	// create a stack and place it in the target's inventory (Sender if no
	// object). Charges map to the CREItem usages; count defaults to 1.
	const giveItem = ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner) ?? owner;
		const inv = target?.inv ?? target?.inventory;
		if (!inv || !action.str0) return "done";
		addItem(
			inv,
			makeStack({
				resref: action.str0,
				count: 1,
				usages: [action.int0 || 1, action.int1 || 0, action.int2 || 0],
			}),
		);
		return "done";
	};
	registerAction(registry, "CreateItem", giveItem);
	registerAction(registry, "GiveItemCreate", giveItem);

	// Actions.cpp:6705–6716. MC_NO_TALK gates the opening verbal cue.
	registerAction(registry, "DialogInterrupt", ({ action, owner }) => {
		if (owner.type === TYPE.ACTOR) {
			const flags = owner.stats?.getBase(STAT.MC_FLAGS) ?? owner.mcFlags;
			owner.mcFlags = action.int0 ? flags & ~MC_NO_TALK : flags | MC_NO_TALK;
			owner.stats?.setBase(STAT.MC_FLAGS, owner.mcFlags);
		}
		return "done";
	});

	// Game::AddGold (Game.cpp:1414–1426) — the single funnel into the party
	// gold pool, shared by Take/Give/Destroy/Create*Gold: `if (!add) return;`
	// (the silent-zero limb); the pool clamps at ≥0 (`std::max(0, signed+add)`)
	// and DisplayConstantStringValue(GotGold 16 / LostGold 17, GOLD, delta)
	// prints the **post-clamp actual** delta — so draining an already-empty
	// pool prints a "lost 0" line instead of staying silent (quirk kept).
	// Deviations: the pool lives on party[0].inv.gold (no Game::PartyGold
	// global in this model — gold is engine state on the leader), so a world
	// without a party is a no-op (upstream keeps a party-less PartyGold); the
	// GOLD color and the `": value"` DisplayFormatValue join are host
	// presentation — the sim carries the raw delta through `param`.
	const addGold = (world, add) => {
		if (!add) return;
		const pool = world.party?.[0]?.inv ?? null;
		if (!pool) return; // DEV: nowhere to store the pool (see above)
		const old = pool.gold;
		pool.gold = Math.max(0, old + add);
		const grew = old < pool.gold;
		const strings = world.thieving?.strings ?? ((hc) => hc);
		displayStringCore(world, null, {
			strref: strings(grew ? HC.GotGold : HC.LostGold),
			text: null,
			flags: DS_CONSOLE | DS_NONAME,
			param: grew ? pool.gold - old : old - pool.gold,
		});
	};
	// GameScript::TakePartyGold (Actions.cpp:2908–2920):
	//   gold = PartyGold; if (gold > (ieDword)int0) gold = int0;
	//   AddGold(-(int)gold);
	//   act = As<Actor>(Sender); if (act && !act->InParty)
	//       act->SetBase(IE_GOLD, GetBase(IE_GOLD) + gold);  // "fixes PST
	//       limlim shop, partymembers don't receive the taken gold"
	// Game::AddGold lives once in `addGold` above — a zero-take prints
	// nothing (int0=0 → silent); the "text: value" join is
	// DisplayMessage.cpp:274–280 + DisplayFormatValue :26. Deviations: the
	// party pool lives on party[0].inv.gold, not a separate Game::PartyGold
	// global (host law: gold is engine state on the leader); IE_GOLD lives
	// on inv.gold too (no stat-table gold slot); GOLD color and the ":
	// value" rendering are host presentation (the sim carries `param`
	// through onDisplayString). int0=-1 compares unsigned upstream → takes
	// everything; the `>>> 0` keeps that quirk.
	registerAction(registry, "TakePartyGold", ({ action, owner, world }) => {
		const pool = world.party?.[0]?.inv ?? null;
		const want = (action.int0 ?? 0) >>> 0; // unsigned compare law
		let gold = pool?.gold ?? 0;
		if (gold > want) gold = want;
		addGold(world, -gold); // AddGold(-(int)gold), silent on zero
		const inParty = world.party?.some((p) => p === owner) ?? false;
		if (owner?.type === TYPE.ACTOR && !inParty) {
			if (!owner.inv) owner.inv = makeInventory();
			owner.inv.gold += gold; // SetBase(IE_GOLD, +gold) limb
		}
		return "done";
	});
	// Actions.cpp:4151–4160, last party slot first, one whole stack.
	registerAction(registry, "TakePartyItem", ({ action, owner, world }) => {
		const party = world.party ?? [];
		for (let i = party.length - 1; i >= 0; i--) {
			const result = moveItemCore(world, party[i], owner, action.str0, {
				flags: IE_INV_ITEM_UNDROPPABLE,
				setflag: IE_INV_ITEM_UNSTEALABLE,
			});
			if (result !== MIC.NoItem) break;
		}
		return "done";
	});
	// GameScript::TakeItemListPartyNum (Actions.cpp:4826–4854, a gemrb
	// extension): loads the 2DA named in str0, then for each row's column-0
	// resref walks the party top-down, MoveItemCore(party-member → sender,
	// flags=0, setflag=IE_INV_ITEM_UNSTEALABLE, count=0 = whole stack); on
	// a success j++ re-consults the same member (they may hold more stacks)
	// and count--; the inner break stops as soon as count hits 0 (count=0
	// takes everything, and `if (!count)` also breaks immediately when the
	// first try failed). Quirk kept: `if (count == 1)` grants the table's
	// default value (line-2 second token, QueryDefault ≡ Table2da
	// .defaultValue) to the Sender — count can only land on 1 by
	// decrementing from 2, i.e. exactly one successful take.
	// Deviations: LoadTable is async here — an uncached table holds the
	// action one tick and re-checks next pass (the ChangeAIScript seam,
	// Actions.cpp:897 precedent; awaitable-loader doctrine); a cached miss
	// bails like upstream's `if (!tab) return`; the default item is a bare
	// makeStack, not CreateItem (no ITM item dictionary on the sim path);
	// GetPC(j,false) excludes followers = our whole world.party.
	registerAction(registry, "TakeItemListPartyNum", ({ action, owner, world }) => {
		const tl = world.tableLoader;
		if (!tl || typeof tl.peek !== "function" || typeof tl.load !== "function") return "done";
		const table = action.str0 ?? "";
		const tab = tl.peek(table);
		if (tab === undefined) {
			tl.load(table).catch(() => {});
			return undefined; // hold — the 2DA lands on a later tick
		}
		if (tab === null) return "done"; // upstream `if (!tab) return;`
		let count = action.int0 | 0; // signed: count=0/negative → take all
		for (const row of tab.rows.values()) {
			const resref = row[0] ?? "";
			let j = (world.party ?? []).length;
			while (j--) {
				const tar = world.party[j];
				const res = moveItemCore(world, tar, owner, resref, { setflag: IE_INV_ITEM_UNSTEALABLE });
				if (res === MIC.GotItem) {
					j++; // re-consult this member, they may hold more
					count--;
				}
				if (!count) break;
			}
		}
		if (count === 1) {
			// CreateItem(Sender) deviation: bare stack, no ITM-derived stats.
			const def = tab.defaultValue ?? "";
			if (def && def !== "*") {
				if (!owner.inv) owner.inv = makeInventory();
				addItem(owner.inv, makeStack({ resref: def }));
			}
		}
		return "done";
	});
	// GameScript::TakeItemList (Actions.cpp:4792–4806, O:Target/S:ResRef):
	// resolve the operand; a null or non-actor target bails (:4795–4797),
	// then for each 2DA row column-0 resref MoveItemCore(target → Sender,
	// flags=0, setflag=IE_INV_ITEM_UNSTEALABLE, count=0 = whole stack) —
	// no count, no default grant, return value ignored. Deviations: demo
	// ACTION.ids carries no TakeItemList row (census), and the async table
	// hold follows the TakeItemListPartyNum seam above.
	registerAction(registry, "TakeItemList", ({ action, owner, world }) => {
		const target = world.resolveObject?.(actionObject(action), owner);
		if (!target || target.type !== TYPE.ACTOR) return "done";
		const tl = world.tableLoader;
		if (!tl || typeof tl.peek !== "function" || typeof tl.load !== "function") return "done";
		const table = action.str0 ?? "";
		const tab = tl.peek(table);
		if (tab === undefined) {
			tl.load(table).catch(() => {});
			return undefined; // hold — the 2DA lands on a later tick
		}
		if (tab === null) return "done"; // upstream `if (!tab) return;`
		for (const row of tab.rows.values()) {
			moveItemCore(world, target, owner, row[0] ?? "", {
				setflag: IE_INV_ITEM_UNSTEALABLE,
			});
		}
		return "done";
	});
	// GameScript::TakeItemListParty (Actions.cpp:4808–4824, S:ResRef):
	// table-driven steal from the whole party — for each row walk
	// GetPC(j,false) top-down and MoveItemCore(member → Sender, 0,
	// UNSTEALABLE), one call per member per row. Unlike the Num sibling
	// there is NO j++ re-consult and no count: a member holding two
	// separate stacks of one row's resref loses only the reverse-scan
	// FIRST one (STACKED entries go whole via count=0) — quirk kept.
	// No default grant. GetPC(j,false) excludes followers = our whole
	// world.party.
	registerAction(registry, "TakeItemListParty", ({ action, owner, world }) => {
		const tl = world.tableLoader;
		if (!tl || typeof tl.peek !== "function" || typeof tl.load !== "function") return "done";
		const table = action.str0 ?? "";
		const tab = tl.peek(table);
		if (tab === undefined) {
			tl.load(table).catch(() => {});
			return undefined; // hold — the 2DA lands on a later tick
		}
		if (tab === null) return "done";
		for (const row of tab.rows.values()) {
			const resref = row[0] ?? "";
			const n = (world.party ?? []).length;
			for (let j = n - 1; j >= 0; j--) {
				moveItemCore(world, world.party[j], owner, resref, {
					setflag: IE_INV_ITEM_UNSTEALABLE,
				});
			}
		}
		return "done";
	});
	// GameScript::GivePartyGold (Actions.cpp:2884–2897) and its variable-fed
	// twin GivePartyGoldGlobal (:2864–2877): the mirror of TakePartyGold —
	// `gold = (ieDword)int0` (Global: CheckVariable(Sender, str0, str1));
	// when the Sender is an Actor clamp against their OWN gold and subtract
	// it from their own gold ("will get saved, not adjusted" — SetBase of
	// IE_GOLD; and unlike Take there is NO InParty gate, party members pay
	// from their own purses), then the pool grows via AddGold. Deviations:
	// Modified ≡ Base on the single inv.gold slot (upstream clamps on
	// GetStat and writes Base — Modified < Base could unsigned-wrap, not
	// modelled); the pool self-transfer from party[0] nets zero, which is
	// exactly upstream when the first member IS the PartyGold store; the
	// Global twin resolves through readScriptVariable (unset key and
	// invalid scope ≡ CheckVariable's 0).
	const givePartyGoldCore = (world, owner, want) => {
		let gold = (want ?? 0) >>> 0; // (ieDword) cast — unsigned
		if (owner?.type === TYPE.ACTOR) {
			const mygold = (owner.inv?.gold ?? 0) >>> 0;
			if (mygold < gold) gold = mygold; // clamp to own purse
			if (owner.inv) owner.inv.gold -= gold; // SetBase(IE_GOLD, −gold)
		}
		addGold(world, gold);
	};
	registerAction(registry, "GivePartyGold", ({ action, owner, world }) => {
		givePartyGoldCore(world, owner, action.int0);
		return "done";
	});
	registerAction(registry, "GivePartyGoldGlobal", ({ action, owner, world }) => {
		givePartyGoldCore(world, owner, readScriptVariable(action, owner, world));
		return "done";
	});
	// GameScript::CreatePartyGold (Actions.cpp:2879–2882): `AddGold(int0)`
	// straight — SIGNED, no sender, no clamp, so a negative "give" removes
	// (GotGold/LostGold follow the helper's post-clamp delta, including the
	// lost-0 quirk on an empty pool). Chitin's `GiveGoldForce` (demo opcode
	// 171) maps to the SAME body — "this is the same"
	// (GameScript.cpp:596/720) — so both names share one handler; the name
	// CreatePartyGold itself has no chitin row (census).
	const giveGoldForce = ({ action, world }) => {
		addGold(world, action.int0 ?? 0);
		return "done";
	};
	registerAction(registry, "GiveGoldForce", giveGoldForce);
	registerAction(registry, "CreatePartyGold", giveGoldForce);
	// GameScript::DestroyPartyGold (Actions.cpp:2899–2906), chitin name
	// `DestroyGold` (demo 260): `int gold = PartyGold; if (gold > int0)
	// gold = int0; AddGold(-gold);` — the compare is against the raw SIGNED
	// int0 (TakePartyGold's is unsigned: that asymmetry is the law), so
	// `DestroyGold(-1)` sets gold = −1 and AddGold(+1) MINTS a coin — even
	// from an empty pool (0 > −1). Quirk kept verbatim.
	registerAction(registry, "DestroyGold", ({ action, world }) => {
		const pool = world.party?.[0]?.inv ?? null;
		const want = action.int0 ?? 0; // raw signed int0 — compare law
		let gold = pool?.gold ?? 0;
		if (gold > want) gold = want;
		addGold(world, -gold);
		return "done";
	});

	// ─────────────────────────────────────────────────────────────────
	// The AR0602–AR0607 log census: every opcode whose absence generated
	// a "no handler for action" warning in a real-disc scripted boot.
	// GemRB law cited inline; deviations listed in
	// docs/engine/specs/bcs-interpreter.md §8.
	// ─────────────────────────────────────────────────────────────────

	// GameScript::TriggerActivation (Actions.cpp:535–559). GemRB falls
	// back to `Sender` when the second object operand is null, but an
	// area/actor scripter is never a TRIGGER/TRAVEL/PROXIMITY, so the
	// "No Trigger Named" warning limb covers both shapes. **Deviation**:
	// only name-form object selectors are resolvable (cross-area id-form
	// lookup unported); the trigger_reset event is posted only once the
	// "Reset" trigger exists in our registry (Scriptable.h:157).
	registerAction(registry, "TriggerActivation", ({ action, owner, world }) => {
		// Actions.cpp:538–542: the warning prints string0Parameter when no
		// object resolves, so that is the fallback name; an object operand
		// overwrites it (GemRB's object array is 1-based, hence objects[1]).
		const name = (action.objects?.[1]?.name ?? action.str0 ?? "").trim();
		// TileMap.cpp:245/307–315 uses SetScriptName, which strips spaces
		// (Scriptable.cpp:83–87). The ARE still carries the display name.
		const key = name.replace(/\s/g, "").toUpperCase();
		const matches = (p) => (p.name ?? "").replace(/\s/g, "").toUpperCase() === key;
		const map = owner.map ?? world.currentMap;
		const ip = key ? map?.infoPoints?.find(matches) : null;
		if (!ip) {
			warn("Actions", 'Script error: No Trigger Named "{}"', name); // Actions.cpp:547
			return "done";
		}
		if ((action.int0 ?? 0) !== 0) {
			// Re-arm limb (Actions.cpp:549–554): clear TRAP_DEACTIVATED
			// (Scriptable.h:56); a TRAP_RESET trap (Scriptable.h:49)
			// re-traps and posts trigger_reset on its globalId.
			ip.flags = (ip.flags ?? 0) & ~TRAVEL_DEACTIVATED;
			if (ip.flags & TRAP_RESET) {
				ip.trapped = 1;
				const rid = triggerIdByName(world.scriptRegistry, "Reset");
				if (rid !== undefined) owner.addTrigger(rid, ip.globalId ?? 0);
			}
		} else {
			ip.flags = (ip.flags ?? 0) | TRAVEL_DEACTIVATED; // :557 deactivate
		}
		// area-boot.js copies the region flags into travelRegions — the two
		// views of the same region must stay in sync.
		for (const t of map?.travelRegions ?? []) {
			if (matches(t)) t.flags = ip.flags;
		}
		return "done";
	});

	// GameScript::DestroyAllEquipment (Actions.cpp:3913–3917):
	// GetInventory(Sender)->DestroyItem("", 0, ~0). The sim's flat stack
	// list makes the SLOT_FIST exclusion moot (Inventory.cpp:486). The
	// LostItem (HC 21) centered message prints only when a party member
	// actually lost something (Inventory.cpp:522–524, `Owner->InParty`).
	registerAction(registry, "DestroyAllEquipment", ({ owner, world }) => {
		if (!owner.inv) return "done"; // containers handled by the CRE gate below
		const destructed = destroyItem(owner.inv.items, "", 0, Infinity);
		if (destructed && (owner.isPC || world.party?.includes(owner))) {
			const strings = world.thieving?.strings ?? ((hc) => hc);
			displayStringCore(world, null, {
				strref: strings(HC.LostItem),
				flags: DS_CONSOLE | DS_NONAME, // DisplayMsgCentered → console, no name
			});
		}
		return "done";
	});

	// GameScript::PlayDead (Actions.cpp:3304–3324) + PlayDeadInterruptible
	// (:3326–3346): the pair differs only in CurrentActionInterruptible,
	// which our permissive interrupt model already matches, so they share
	// the body. First pass: state = int0 **raw** — one decrement per action
	// re-execution tick, i.e. int0 × 0.1 s of hold; IESDP's "seconds"
	// label is GemRB's own inexactness (cf. :3347), stance IE_ANI_DIE.
	// Each pass decrements; at zero: IE_ANI_GET_UP + release.
	// **Deviation**: the
	// stance writes a model field only — the sim has no stance animation
	// machine (scriptable.js), hosts may consume owner.stance.
	const playDeadAction = ({ action, owner }) => {
		if (owner.type !== TYPE.ACTOR) {
			owner.releaseCurrentAction?.(); // GemRB Actor cast guard (:3308)
			return "done";
		}
		// Parity law (Actions.cpp:3304–3325): CurrentActionState = int0 raw,
		// decremented **once per action re-execution tick** — in the sim the
		// held currentAction runs every world tick (debug shows `exec
		// PlayDead` on consecutive ticks), matching GemRB's per-tick
		// decrement, so int0 × 0.1 s of hold; IESDP's "seconds" label is
		// GemRB's own inexactness (cf. the `not correct, see #92` Swing
		// comment at :3347). PlayDead also clears CurrentActionInterruptible
		// (:3314); PlayDeadInterruptible leaves it (:3332–3343, the only
		// diff). The sim has no per-action interrupt flag, so the stance
		// hold + queue block is the observable.
		if (owner.actionState === undefined && (action.int0 ?? 0) > 0) {
			owner.actionState = action.int0; // GemRB :3315 raw countdown
			owner.stance = ANI.DIE; // CharAnimations.h:36
		}
		if (!owner.actionState) {
			owner.stance = ANI.GET_UP; // CharAnimations.h:49
			owner.actionState = undefined;
			return "done";
		}
		owner.actionState--;
		return undefined;
	};
	registerAction(registry, "PlayDead", playDeadAction);
	registerAction(registry, "PlayDeadInterruptible", playDeadAction);
	// BG2EE ACTION.ids ships id 290 twice with **two spellings** (rows 292
	// "PlayDeadInterruptable" / 293 "PlayDeadInterruptible" — GemRB's
	// dispatcher binds by id so the collision is moot; the alias keeps both
	// names resolvable for the sim's name-keyed table).
	registerAction(registry, "PlayDeadInterruptable", playDeadAction);

	// Map-free part of MoveBetweenAreasCore (GSUtils.cpp:1382–1418).
	// Same-area or destination-loaded → Map.moveActorTo (the RemoveActor +
	// AddActor limb, Map.cpp:2588–2600/:1742–1754, incl. SetStance
	// IE_ANI_READY and ClampToOrientation(face)); destination absent →
	// the sim keeps the actor until the host mounts the destination. Worldmap
	// VISIBLE|VISITED marking (:1401) is unported. CenterOnActor for
	// party members (:1413) is host-side.
	const moveBetweenAreasCore = (actor, world, area, x, y, face, adjust = false) => {
		info(
			"GameScript",
			"MoveBetweenAreas: {} to {} [{}.{}] face: {}",
			describeActor(actor),
			area,
			x,
			y,
			face,
		); // GSUtils.cpp:1389
		if (!actor.map) return;
		actor.stance = ANI.READY; // CharAnimations.h:38 (GSUtils.cpp:1411)
		const pos = { x, y };
		const name = area.toUpperCase();
		if (
			name &&
			name !== actor.map.id.toUpperCase() &&
			world.party?.includes(actor) &&
			world.onScriptedAreaTransfer?.({ actor, dest: name, pos, face, adjust })
		)
			return;
		const dest = !area
			? actor.map
			: (world.maps ?? []).find((m) => (m.id ?? "").toUpperCase() === name);
		if (dest) {
			const landing = adjust ? snapToWalkable(dest, pos) : pos;
			actor.map.moveActorTo(actor, dest, { pos: landing, face });
			if (adjust && world.party?.[0] === actor && world.currentMap !== dest) world.addMap?.(dest);
		} else {
			world.deferAreaTransfer(actor, area, pos, face);
		}
	};

	// GameScript::MoveBetweenAreas (Actions.cpp:2671–2686; the disc's
	// ACTION.ids also names id 225 MoveBetweenAreasEffect). Actor cast
	// guard → CreateMovementEffect (GSUtils.cpp:1365–1380, the
	// fx_movetoarea effect) whose creation fails for same-area moves —
	// and its opcode is absent from our table anyway, so every reachable
	// path is the MoveBetweenAreasCore fallthrough (:2680–2685). The str1
	// departure visual (:2675) is the same presentation skip as op 215.
	const moveBetweenAreasAction = ({ action, owner, world }) => {
		if (owner.type !== TYPE.ACTOR) return "done";
		moveBetweenAreasCore(
			owner,
			world,
			(action.str0 ?? "").trim(),
			action.x ?? 0,
			action.y ?? 0,
			action.int0 ?? -1,
		);
		return "done";
	};
	registerAction(registry, "MoveBetweenAreas", moveBetweenAreasAction);
	registerAction(registry, "MoveBetweenAreasEffect", moveBetweenAreasAction);

	// Actions.cpp:3216–3235/3263–3275. Panic records the loading artwork
	// and leaves the following LeaveAreaLUA in charge of the actual move.
	const leaveAreaLua = ({ action, owner, world }, panic = false) => {
		if (owner?.type !== TYPE.ACTOR) return "done";
		if (isRealResRef(action.str1)) world.loadMos = action.str1;
		if (!panic) {
			moveBetweenAreasCore(
				owner,
				world,
				(action.str0 ?? "").trim(),
				action.x ?? 0,
				action.y ?? 0,
				action.int0 ?? -1,
				true,
			);
		}
		return "done";
	};
	registerAction(registry, "LeaveAreaLUA", leaveAreaLua);
	registerAction(registry, "LeaveAreaLUAPanic", (ctx) => leaveAreaLua(ctx, true));
	registerAction(registry, "LeaveAreaLUAPanicEntry", (ctx) => leaveAreaLua(ctx, true));

	// GameScript::MoveGlobalsTo (Actions.cpp:698–727): every party member
	// with AreaName == str0 moves (GSUtils limb), every other loaded
	// actor with the same AreaName is removed from its map and retargeted
	// — moved for real only when the destination is loaded (:712–726).
	// **Deviation**: the loaded-actor iteration walks all loaded maps
	// (no global-NPC store yet); AreaName reads actor.areaId.
	registerAction(registry, "MoveGlobalsTo", ({ action, world }) => {
		const from = (action.str0 ?? "").trim().toUpperCase();
		const to = (action.str1 ?? "").trim();
		if (!from) return "done";
		const maps = world.maps ?? [];
		for (const actor of maps.flatMap((m) => [...(m.actors ?? [])])) {
			if ((actor.areaId ?? "").toUpperCase() !== from) continue;
			if (actor.isPC || world.party?.includes(actor)) {
				moveBetweenAreasCore(actor, world, to, action.x ?? 0, action.y ?? 0, -1);
				continue;
			}
			const dest = maps.find((m) => (m.id ?? "").toUpperCase() === to.toUpperCase());
			if (dest && actor.map !== dest) {
				moveBetweenAreasCore(actor, world, to, action.x ?? 0, action.y ?? 0, -1);
			} else if (actor.map) {
				actor.areaName = to; // :719 retarget without a loaded destination
				actor.movable?.stop("area travel");
				actor.movable?.unstamp();
				actor.destroyed = true; // RemoveActor limb :716–718
			}
		}
		return "done";
	});

	// FindEscapePosition (Actions.cpp:6214–6232): GemRB asks the tilemap
	// for the nearest travel region (AdjustNearestTravel) and falls back
	// to a viewport edge. **Deviation**: nearest travel-region polygon
	// centroid (no TMap), no viewport fallback (presentation) — with no
	// travel regions the action releases, as GemRB's early return does.
	const findEscapePoint = (owner) => {
		let best = null;
		let bestD = Infinity;
		for (const t of owner.map?.travelRegions ?? []) {
			const poly = t.polygon ?? [];
			if (poly.length < 3) continue;
			let x = 0;
			let y = 0;
			for (const v of poly) {
				x += v.x;
				y += v.y;
			}
			x /= poly.length;
			y /= poly.length;
			const d = Math.hypot(x - owner.pos.x, y - owner.pos.y);
			if (d < bestD) {
				bestD = d;
				best = { x, y };
			}
		}
		return best;
	};

	// EscapeAreaCore (GSUtils.cpp:1007–1042): walk until within
	// MAX_OPERATING_DISTANCE (GameScript.cpp:53 — 40 px; the ×3 rewrite at
	// :1743 only arms under the PST-only AreaOverride flag, see
	// unhardcoded/bg2/gemrb.ini), then SetWait(wait) (+ the "But wait a
	// bit..." trace at :1034) and either DestroySelf or
	// MoveBetweenAreasCore. Held until the arrival pass — the two-phase
	// shape of the upstream blocking action (AddActionInFront limb :1038 →
	// our inline payload).
	const escapeAreaCore = ({ owner, world, p, area, dest, wait, entry }) => {
		// GSUtils.cpp:1009 — the walking limb applies only while
		// CurrentActionTicks < 100 (after that the actor escapes regardless
		// of position); entry.age is the sim stand-in for the action's own
		// counter (action records are shared between scriptables, so the
		// state lives on the queue entry). The gate is PersonalDistance(p) >
		// MAX_OPERATING_DISTANCE = 40 px on BG2 (`AreaOverride = 0` in
		// unhardcoded/bg2/gemrb.ini — the `40 * 3` limb at
		// GameScript.cpp:1743 only arms for PST; the earlier 120 there
		// quoted the PST value). `NearEdge` bypass (:1014) unported.
		if (entry.escapeStartTick === undefined) entry.escapeStartTick = owner.ticks;
		if (
			owner.ticks - entry.escapeStartTick < 100 &&
			Math.hypot(p.x - owner.pos.x, p.y - owner.pos.y) > MAX_OPERATING_DISTANCE
		) {
			const mv = owner.movable;
			if (mv && (!mv.inMove || !samePoint(mv.destination, p.x, p.y))) mv.walkTo(p);
			return undefined;
		}
		entry.escapeStartTick = undefined;
		// GSUtils.cpp:1023–1029: the follow-up action string is logged at
		// MESSAGE before anything runs; Destroy family → "DestroySelf()",
		// else the generated MoveBetweenAreas text (enter point printed as
		// `[x.y]`, face hardcoded to 0 — the action's face parameter is
		// never passed upstream). GemRB queues that text via
		// GenerateAction + AddActionInFront (:1036–1039); the sim runs the
		// equivalent core inline.
		info(
			"GSUtils",
			"Executing {} in EscapeAreaCore",
			area ? `MoveBetweenAreas("${area}",[${dest.x}.${dest.y}],0)` : "DestroySelf()",
		);
		// GSUtils.cpp:1032–1035: the wait warning precedes the follow-up.
		// (The "At least it said so..." limb at :1014 needs a
		// pathfinding-failure signal plus NearEdge; unported deviation.)
		if (wait) {
			warn("GSUtils", "But wait a bit... ({})", wait);
			owner.setWait?.(wait);
		}
		if (area) moveBetweenAreasCore(owner, world, area, dest.x, dest.y, 0);
		else {
			// DestroySelf() queued "in front" upstream (GSUtils.cpp:1038 →
			// Actions.cpp:1991–2015): the same law inline.
			owner.movable?.stop("destroyed");
			owner.movable?.unstamp();
			owner.destroyed = true;
			owner.internalFlags = (owner.internalFlags ?? 0) | IF_REALLYDIED;
			owner.actionQueue.length = 0;
		}
		return "done";
	};

	// GameScript::EscapeArea (Actions.cpp:6234–6255; the disc's ACTION.ids
	// duplicate id 108 also names it EscapeAreaMove — bindActionIds binds
	// both): no str0 → EscapeAreaCore(..., "", p, Destroy, int0); with an
	// area → (str0, point int0/int1, None, int2).
	const escapeAreaAction = ({ action, owner, world, entry }) => {
		if (owner.type !== TYPE.ACTOR) return "done"; // :6235 cast guard
		const p = findEscapePoint(owner);
		if (!p) return "done";
		const area = (action.str0 ?? "").trim();
		return escapeAreaCore({
			owner,
			world,
			p,
			area,
			dest: { x: action.int0 ?? 0, y: action.int1 ?? 0 },
			wait: area ? (action.int2 ?? 0) : (action.int0 ?? 0), // :6246 vs :6252
			entry,
		});
	};
	registerAction(registry, "EscapeArea", escapeAreaAction);
	registerAction(registry, "EscapeAreaMove", escapeAreaAction);
	registerAction(registry, "EscapeAreaNoSee", escapeAreaAction); // :6266 (DestroyNoSee ≡ Destroy here)
	registerAction(registry, "EscapeAreaDestroy", ({ action, owner, world, entry }) => {
		// Actions.cpp:6284–6299: force the DestroySelf follow-up even when
		// an area name is present.
		if (owner.type !== TYPE.ACTOR) return "done";
		const p = findEscapePoint(owner);
		if (!p) return "done";
		return escapeAreaCore({
			owner,
			world,
			p,
			area: "",
			dest: p,
			wait: action.int0 ?? 0,
			entry,
		});
	});
	const escapeAreaObjectAction = ({ action, owner, world, entry }) => {
		// Actions.cpp:6301–6321: the walk is done by the *owner*, the
		// escape point comes from the resolved target's position.
		// **Deviation**: the InParty/enmity gate (:6307) is unported —
		// no alignment dictionary on the sim path — so any resolved,
		// positioned target escapes; an unresolvable target releases
		// silently (:6305).
		const tar = world.resolveObject?.(actionObject(action), owner);
		if (!tar?.pos) return "done";
		if (owner.type !== TYPE.ACTOR) return "done";
		const p = { x: tar.pos.x, y: tar.pos.y };
		const area = (action.str0 ?? "").trim();
		return escapeAreaCore({
			owner,
			world,
			p,
			area,
			dest: { x: action.int0 ?? 0, y: action.int1 ?? 0 },
			wait: area ? (action.int2 ?? 0) : (action.int0 ?? 0),
			entry,
		});
	};
	registerAction(registry, "EscapeAreaObject", escapeAreaObjectAction);
	registerAction(registry, "EscapeAreaObjectNoSee", escapeAreaObjectAction); // :6338
	registerAction(registry, "EscapeAreaObjectMove", escapeAreaObjectAction); // :6314 (id 277's winning row)

	// ─── RandomWalk family ───
	// Movable::RandomWalk (Movable.cpp:855–935) leans on the viewport
	// (off-screen → SetWait(tps × Roll(1,40))), RandomFlip spins and
	// MAX_RAND_WALK recalls the actor HomeLocation, and the step itself
	// is Area::RandomWalk searching the walkable map. **Deviation**: no
	// viewport and no TMap here, so a step is a random point 4–10 search
	// squares away (48–120 px at 12 px squares) through the same
	// walkTo → pathfinder, which rejects unwalkable goals itself; the
	// recall/turn/wait limbs are unported. RandomWalk (Actions.cpp:5729)
	// blocks until arrival; RandomRun (:5740) is RandomWalk(true, true) —
	// the run-stance speed limb is presentation, same law.
	const randomStep = (owner, world) => {
		const roll = typeof world.rng === "function" ? world.rng : () => Math.random();
		const ang = roll() * Math.PI * 2;
		const r = 48 + Math.floor(roll() * 72);
		return {
			x: Math.round(owner.pos.x + Math.cos(ang) * r),
			y: Math.round(owner.pos.y + Math.sin(ang) * r),
		};
	};
	const randomWalkAction = ({ owner, world, entry }) => {
		if (owner.type !== TYPE.ACTOR) return "done"; // Actions.cpp:5730 cast guard
		if (!entry.walked) {
			entry.walked = true;
			owner.movable?.walkTo(randomStep(owner, world));
		}
		return owner.movable?.inMove ? undefined : "done";
	};
	registerAction(registry, "RandomWalk", randomWalkAction);
	registerAction(registry, "RandomRun", randomWalkAction);
	registerAction(registry, "RandomWalkContinuous", ({ owner, world }) => {
		// Actions.cpp:5749–5780: unlike RandomWalk this never blocks —
		// it clears the actor's searchmap cell, queues a new payload step
		// and releases immediately. **Deviation**: no payload requeue;
		// the action holds while a walk is live and steps again when
		// idle — the same cadence, one action instead of a new one.
		if (owner.type !== TYPE.ACTOR) return "done"; // :5750 cast guard
		if (!owner.movable) return "done";
		if (!owner.movable.inMove) owner.movable.walkTo(randomStep(owner, world));
		return undefined;
	});

	// ─── RunAwayFrom family (flee) ───
	// GameScript::RunAwayFrom / RunAwayFromNoInterrupt (Actions.cpp:1598/1608) →
	// RunAwayFromCore (GSUtils.cpp:2617). Scoped port: resolve the threat, flee
	// via Movable::runAwayFrom, hold while the walk is live, release on arrival.
	// Deviations: the CurrentActionState countdown is driven by the fear handler
	// re-queuing each round; the NoInterrupt/LeaveArea flags and the LeaveArea
	// morale reset (GSUtils.cpp:2676) are unported — the flee movement is the
	// model side. maxDistance = int0 × stepTime / speed (GSUtils.cpp:2662–2666).
	const runAwayFromAction = ({ owner, world, action, entry }) => {
		if (owner.type !== TYPE.ACTOR) return "done"; // GSUtils.cpp:2619 cast guard
		if (!owner.movable) return "done";
		if (!entry.fled) {
			entry.fled = true;
			const obj = actionObject(action);
			const threat = obj?.pos ? obj : (world.resolveObject?.(obj, owner) ?? owner.lastAttacker);
			const src = threat?.pos ?? owner.pos;
			const speed = owner.movable.speed();
			let maxDistance = action.int0 ?? 0;
			if (speed) maxDistance = Math.floor((maxDistance * owner.movable.stepTime) / speed);
			owner.movable.runAwayFrom(src, maxDistance, world.rng);
		}
		return owner.movable.inMove ? undefined : "done";
	};
	registerAction(registry, "RunAwayFrom", runAwayFromAction);
	registerAction(registry, "RunAwayFromNoInterrupt", runAwayFromAction);
	registerAction(registry, "RunAwayFromNoLeaveArea", runAwayFromAction);
	registerAction(registry, "RunAwayFromNoInterruptNoLeaveArea", runAwayFromAction);

	// ─── Presentation actions ───
	// GemRB writes these into GUI/timer state (core->timer, game->
	// controlStatus, audio channels, VEF/VVC cells) which the web host —
	// not the sim — owns (rule 5). They release immediately; the model
	// side of each is carried where it is model state (controlStatus,
	// onPlaySound seam), the rest is traced.

	// GameScript::HideGUI / UnhideGUI (Actions.cpp:2017–2029):
	// game->SetControlStatus(CS_HIDEGUI, OR / NAND) — controlStatus is
	// game model state; the host reads it.
	registerAction(registry, "HideGUI", ({ world }) => {
		world.controlStatus = (world.controlStatus ?? 0) | CS_HIDEGUI;
		return "done";
	});
	registerAction(registry, "UnhideGUI", ({ world }) => {
		world.controlStatus = (world.controlStatus ?? 0) & ~CS_HIDEGUI;
		return "done";
	});

	// GameScript::FadeToColor / FadeFromColor / FadeToAndFromColor
	// (Actions.cpp:562–580): core->timer.SetFadeToColor(point.x) etc. —
	// presentation timers; the color/time ride the compiled point fields.
	for (const [name, args] of [
		["FadeToColor", "color={}"],
		["FadeFromColor", "time={}"],
		["FadeToAndFromColor", "color={}"],
	]) {
		registerAction(registry, name, ({ action }) => {
			dbg(
				"Action",
				"{} {}={} (presentation, unrendered)",
				name,
				args.replace(/=\{\}$/, ""),
				action.x ?? 0,
			);
			return "done";
		});
	}

	// GameScript::MoveViewPoint (Actions.cpp:1152–1160): uncenter the
	// viewport + timer.SetMoveViewPort(x, y, int0 × tps/2) — camera, host.
	registerAction(registry, "MoveViewPoint", ({ action }) => {
		dbg(
			"Action",
			"MoveViewPoint ({},{}) over {} ticks (presentation, unrendered)",
			action.x ?? 0,
			action.y ?? 0,
			(action.int0 ?? 0) * 10,
		);
		return "done";
	});

	// Actions.cpp:6194–6212, GameScript.cpp:929: BG2 passes int0 as the
	// numbered slot and releases immediately. The injected save iterator
	// owns eligibility, state capture and storage. The optional GUI preview
	// and the named STRREF_SAVEGAME branch are unported (BG2 disables it).
	registerAction(registry, "SaveGame", ({ action, world }) => {
		const slot = action.int0 ?? 0;
		if (!world.onSaveGame) {
			warn("SaveGame", "SaveGame({}) unavailable: no save backend", slot);
			return "done";
		}
		const reportFailure = (error) => warn("SaveGame", "SaveGame({}) failed: {}", slot, error);
		try {
			Promise.resolve(world.onSaveGame(slot, world)).catch(reportFailure);
		} catch (error) {
			reportFailure(error);
		}
		return "done";
	});

	// GameScript::PlaySound (Actions.cpp:1933–1951): Log(MESSAGE) first,
	// then the audio channel split by int0 (speech vs effect). Audio is a
	// host concern; the seam is optional like onDisplayString.
	registerAction(registry, "PlaySound", ({ action, world }) => {
		info("Actions", "PlaySound({})", action.str0 ?? ""); // :1936 verbatim trace
		world.onPlaySound?.({ resref: action.str0 ?? "", speech: Boolean(action.int0) });
		return "done";
	});

	// GameScript::CreateVisualEffect (Actions.cpp:1986–2000, point form)
	// and CreateVisualEffectObject (:1962–1984, target form — unresolvable
	// target releases **silently**, :1970): both funnel into
	// CreateVisualEffectCore (GSUtils.cpp:952–979), a VEF floor cell or a
	// VVC attached to the actor — presentation only (same class as op 215).
	for (const [name, follow] of [
		["CreateVisualEffect", false],
		["CreateVisualEffectObject", true],
	]) {
		registerAction(registry, name, ({ action, owner, world }) => {
			let x = action.x ?? 0;
			let y = action.y ?? 0;
			if (follow) {
				const tar = world.resolveObject?.(actionObject(action), owner);
				if (!tar) return "done"; // :1970 silent
				x = tar.pos?.x ?? x;
				y = tar.pos?.y ?? y;
			}
			dbg(
				"Action",
				"CreateVisualEffect {} x{} at ({},{}) (presentation, unrendered)",
				action.str0 ?? "",
				action.int0 ?? 0,
				x,
				y,
			);
			return "done";
		});
	}

	// GameScript::MultiPlayerSync (183, non-blocking, Actions.cpp:7743–
	// 7746): the whole body is `Sender->SetWait(2)` — a two-tick pause used
	// by PST multiplayer to hold scripts for network sync; parameters are
	// ignored. WaitCounter = 2 (Scriptable.cpp:567–570), consumed by the
	// per-tick decrement in the scheduler → the owner skips one update
	// (the tick that reaches 0 still processes, :508–510).
	registerAction(registry, "MultiPlayerSync", ({ owner }) => {
		owner.setWait?.(2);
		return "done";
	});

	// GameScript::ScreenShake (254, non-blocking, Actions.cpp:2004–2012):
	// core->timer.SetScreenShake — pure camera jitter, never model state.
	// int1 ≠ 0 selects the IWD2 profile limb Point(int1, int2) (dead on
	// BG2: unhardcoded/bg2/gemrb.ini has no IWD2 profile); otherwise the
	// point rides the compiled x/y slots and the duration is int0.
	registerAction(registry, "ScreenShake", ({ action }) => {
		dbg(
			"Action",
			"ScreenShake {}x{} for {} ticks (presentation, unrendered)",
			action.int1 ?? action.x ?? 0,
			action.int1 ? (action.int2 ?? 0) : (action.y ?? 0),
			action.int0 ?? 0,
		);
		return "done";
	});

	return registry;
}
