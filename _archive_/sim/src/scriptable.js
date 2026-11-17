// Scriptable port: the per-tick script scheduling GemRB does in
// core/Scriptable/Scriptable.cpp. This is the phase-stagger + "should I
// evaluate scripts this tick" layer; BCS execution itself arrives with the
// interpreter (phase 5), so slots here accept any object with
// `update(owner, ctx) -> { fired?, done? }`.
// SPDX-License-Identifier: GPL-2.0-or-later

import { Action, LOG_LEVEL, mainLogger } from "@grb/core";

import {
	CS_PARTY_AI,
	IDLE_TICKS_THRESHOLD,
	IF_FORCEUPDATE,
	IF_JUSTDIED,
	IF_NOINT,
	IF_REALLYDIED,
	MAX_SCRIPTS,
	STAGGER_TICKS,
	STATE_CHARMED,
	STATE_SLEEP,
	TRIGGER_CLICKED,
	TRIGGER_COUNTDOWN,
	TRIGGER_WASINDIALOG,
	TYPE,
} from "./constants.js";
import { describeActor } from "./debug-label.js";
import { isRealStrRef } from "./display.js";
import { dbg } from "./log.js";
import { roll } from "./rng.js";
import { actionNameById, actionSymbolById } from "./script-actions.js";
import { STAT, STATE } from "./stats.js";

/**
 * GetSavingThrow's stat map, `savingThrows` (Actor.cpp:3276) verbatim —
 * the effect SavingThrowType bit i asks for this save stat. Bit order is
 * IESDP's (spl_v1.txt: bit 0 Spells, 1 Breath, 2 Paralyze/Poison/Death, 3
 * Wands, 4 Petrify/Polymorph), which is why it is NOT ascending: bit 0 →
 * SAVEVSSPELL (13), bit 2 → SAVEVSDEATH (9).
 */
const SAVE_STATS_BY_BIT = [
	STAT.SAVEVSSPELL, // 13 :230
	STAT.SAVEVSBREATH, // 12 :229
	STAT.SAVEVSDEATH, // 9  :226
	STAT.SAVEVSWANDS, // 10 :227
	STAT.SAVEVSPOLY, // 11 :228
];

export class Scriptable {
	/**
	 * @param {{ type?: number, globalId?: number, scriptName?: string }} [opts]
	 *   `type` mirrors GemRB ST_* (see constants.js); `globalId` is the
	 *   creation-order id the host must assign (ScriptScheduler port) since
	 *   it fixes the stagger phase and therefore the tick trace.
	 */
	constructor({ type = TYPE.ACTOR, globalId = 0, scriptName = "" } = {}) {
		/** GemRB Pos: the single source of truth for position;
		 * .x/.y below are views so scripts, ARE boot data and movable.js
		 * never drift. */
		this.pos = { x: 0, y: 0 };
		this.type = type;
		this.globalId = globalId;
		this.scriptName = scriptName;
		/** world ticks this scriptable has existed (stagger phase source). */
		this.ticks = 0;
		/** Pending queued actions (Scriptable::actionQueue). Entries are
		 * { action, world } pairs placed by CompiledScript slots. */
		this.actionQueue = [];
		/** Overhead speech bubble — port of GemRB's per-scriptable
		 * OverHeadText (Scriptable.h owns it; BG2 runs a single message
		 * slot). Shape: { strref, text, since } while displayed, null
		 * otherwise. Engine state only: the view projects it over the
		 * actor and stops drawing after expiry (OverHeadText.cpp:134–159)
		 * without ever mutating it. */
		this.overHead = null;
		/** Stored one-shot script events (Scriptable::triggers) — port of
		 * GemRB's TriggerEntry list (Scriptable.h:195: {triggerID, param1,
		 * param2}). Shout() fills these via addTrigger() for every listener
		 * that can hear the shouter; the Heard()/Help() triggers consume them
		 * through MatchTriggerWithObject-style scans. ClearTriggers() is
		 * called after any script pass that fires (Scriptable.cpp:361), so
		 * shout events live at most until the listener's next fired pass. */
		this.triggers = [];
		/** @type {Array<null | { update(owner: any, ctx: any, continuing?: boolean): {fired?: boolean, done?: boolean, continuing?: boolean} | void }>} */
		this.scripts = new Array(MAX_SCRIPTS).fill(null);
		this.currentAction = null;
		this.nextAction = null;
		this.triggerCountdown = 0;
		this.idleTicks = 0;
		this.scriptTicks = 0;
		/** Scriptable::WaitCounter (Scriptable.h): raw ticks a scriptable
		 * refuses to start new actions, armed by SetWait (Scriptable.cpp:565)
		 * — Face/FaceObject and dialog code use it. Consumed at the top of
		 * ProcessActions (Scriptable.cpp:507–510). */
		this.waitCounter = 0;
		/** internal flags (IF_* in constants.js). */
		this.internalFlags = 0;
		/** Scriptable::InterruptCasting (Scriptable.h): set by GetHit when a
		 * casting actor takes damage (Actor.cpp:4135–4137), consumed by the
		 * cast's next SpellCore pass (GSUtils.cpp:2197) and reset at the end
		 * of every Update (Scriptable.cpp:184). */
		this.interruptCasting = false;
		/**
		 * IE_MC_FLAGS fallback for actors without a StatTable (ie_stats.h).
		 * @type {number}
		 */
		this.mcFlags = 0;
		/**
		 * VerbalConstant override: { [verbalSlot]: tlkStrRef }. The greeting
		 * falls back to the CRE's StrRefs (CREImporter.cpp:1338–1340).
		 * @type {null | Record<number, number>}
		 */
		this.verbalRefs = null;
		/**
		 * ARE resRef the actor lives in — diagnostics only (debug-label.js
		 * appends it to every warning so logs are findable by area).
		 * GemRB logs actors with area context via its own Scriptable/Actor
		 * pointers; we carry just the resRef. Set by area-boot.
		 * @type {string}
		 */
		this.areaId = "";
		/**
		 * Viewport/explore/EA forced-evaluation rule (Scriptable.cpp:211-255
		 * `forced_conditions`); the host injects it, sim never decides on
		 * its own. Returning true forces evaluation this tick.
		 * @type {(scriptable: Scriptable) => boolean}
		 */
		this.forcedConditions = () => false;
		/**
		 * Dialog/cutscene suppression per slot (Scriptable.cpp:282+ rules);
		 * host injects, default no suppression.
		 * @type {(slotIndex: number) => boolean}
		 */
		this.suppressed = () => false;
		/**
		 * lastSave port (Actor.h:302 `ieByte savingThrow[5]`) — the five
		 * 1d20s pre-rolled once per save-consuming spell application
		 * (Actor::RollSaves, Actor.cpp:3233–3243). null = never rolled
		 * (see rollSaves' priming deviation). prevType/prevRoll (:303–304,
		 * feedback rate-limiting) are skipped with the feedback layer.
		 */
		this.saveDice = null;
		/** IF_USEDSAVE mirror (Actor.cpp:3281): getSavingThrow arms it,
		 * rollSaves only re-rolls the dice when it was armed — spells whose
		 * effects never ask for a save reuse the dice of the prior pass. */
		this.usedSave = false;
	}

	addScript(slotIndex, script) {
		if (slotIndex < 0 || slotIndex >= MAX_SCRIPTS) {
			throw new RangeError(`script slot ${slotIndex} outside 0..${MAX_SCRIPTS - 1}`);
		}
		this.scripts[slotIndex] = script;
		dbg("Scripting", "{} attach script slot {}", describeActor(this), slotIndex);
		return this;
	}

	/**
	 * Scriptable::SetScript port (Scriptable.cpp:120–139) — the runtime
	 * slot install used by ChangeAIScript (Actions.cpp:897–905), as
	 * opposed to addScript's boot-time attach. Upstream: out-of-range idx
	 * logs an error and does nothing (mirror the silence); a *running*
	 * slot script gets `dead = true` and finishes its current pass,
	 * otherwise the slot is reset immediately — sim scripts are
	 * synchronous (no running lifecycle), so the replacement is always
	 * the immediate reset (documented deviation). A null `script` clears
	 * the slot — the empty/"NONE" resref arm upstream reaches by never
	 * loading anything over the reset (Scriptable.cpp:131–134).
	 */
	replaceScript(slotIndex, script) {
		if (slotIndex < 0 || slotIndex >= MAX_SCRIPTS) return; // upstream error() + return
		this.scripts[slotIndex] = script;
		dbg(
			"Scripting",
			"{} {} script slot {}",
			describeActor(this),
			script ? "change to" : "clear",
			slotIndex,
		);
	}

	/**
	 * OverHeadText::SetText port (OverHeadText.cpp:21–28): an empty entry
	 * invalidates the slot and hides the bubble ("Display(false)"), any
	 * non-empty one replaces slot 0 — GemRB's append path exists only under
	 * the PST-only ONSCREEN_TEXT feature. `since` is the world-gameTime
	 * tick of the call.
	 * @param {{ strref?: number, text?: string, since?: number } | null} [entry]
	 */
	setOverHeadText(entry) {
		if (!entry || (!isRealStrRef(entry.strref) && !entry.text)) {
			this.overHead = null;
			return;
		}
		this.overHead = {
			strref: entry.strref ?? -1,
			text: entry.text || null,
			since: entry.since ?? 0,
		};
	}

	get dead() {
		// REALLYDIED set and JUSTDIED already cleared (Scriptable.cpp:199).
		return (this.internalFlags & (IF_REALLYDIED | IF_JUSTDIED)) === IF_REALLYDIED;
	}

	/**
	 * One world tick: Scriptable::Update (Scriptable.cpp:155). Advances the
	 * personal tick clock, then decides (and possibly runs) script work.
	 *
	 * @param {object} [ctx] passed through to script slots
	 * @returns {boolean} whether scripts ran this tick
	 */
	// .x/.y views over pos — GemRB code paths address Pos.x/Pos.y
	// interchangeably (Actor.h), and both ARE boot and scripts use them.
	get x() {
		return this.pos.x;
	}

	set x(v) {
		this.pos.x = v;
	}

	get y() {
		return this.pos.y;
	}

	set y(v) {
		this.pos.y = v;
	}

	update(ctx = {}) {
		// ScriptScheduler::Remove equivalent: a scriptable turned off by
		// Deactivate() (GameScript.cpp) no longer runs actions or scripts.
		if (this.deactivated) return false;
		this.ticks++;
		const ran = this.tickScripting(ctx);
		this.processActions(ctx);
		this.interruptCasting = false; // Scriptable.cpp:184 — reset every Update tail
		return ran;
	}

	/**
	 * CompiledScript slots push fired-response actions here. Each entry
	 * becomes a { action, world } pair so processActions can resolve the
	 * opcode without the runner owning world state.
	 */
	queueActions(actions, world) {
		for (const action of actions) {
			this.actionQueue.push({ action, world });
			dbg(
				"Scripting",
				"{} queued action {} (queue depth {})",
				describeActor(this),
				actionNameById(world?.scriptRegistry, action.id),
				this.actionQueue.length,
			);
		}
	}

	/**
	 * Scriptable::AddTrigger port (Scriptable.cpp:634): store the event and
	 * flag the scriptable for immediate evaluation — ImmediateEvent sets
	 * IF_FORCEUPDATE (Scriptable.cpp:150), so the listener's scripts run this
	 * very stagger cycle instead of waiting for the next idle-triggered pass.
	 */
	addTrigger(id, param1 = 0, param2 = 0) {
		this.triggers.push({ id, param1, param2 });
		// Scriptable.cpp:634–655. Clicked supplies LastTrigger to BG2
		// switch scripts. Other saved trigger types are pending.
		if (id === TRIGGER_CLICKED) this.lastTrigger = param1;
		this.internalFlags |= IF_FORCEUPDATE;
		dbg(
			"Scripting",
			"{} trigger #{} ({}, {}) stored, force-update set",
			describeActor(this),
			id,
			param1,
			param2,
		);
	}

	/** Scriptable::ClearTriggers (Scriptable.cpp:629). Called after a fired
	 * script pass (Scriptable.cpp:361 `if (changed) ClearTriggers()`). */
	clearTriggers() {
		this.triggers.length = 0;
	}

	/** Scriptable::SetWait (Scriptable.cpp:565): arm the WaitCounter for the
	 * given raw tick count; consumed at the top of ProcessActions
	 * (Scriptable.cpp:507–510) — Face/FaceObject use SetWait(1). */
	setWait(ticks) {
		this.waitCounter = ticks;
		dbg("Scripting", "{} setWait {} ticks (WaitCounter armed)", describeActor(this), ticks);
	}

	/** Scriptable::Stop(3) port (Scriptable.cpp: "Stop(int flags)→ClearActions
	 * (3)") — the queue-wipe the ClearActions/ClearAllActions actions run.
	 * ClearActions(3) semantics (Scriptable.cpp, the skipFlags==3 arm): a
	 * current action that is non-interruptible, or held under IF_NOINT, is
	 * *saved* (kept running and kept in the queue); everything else — queue
	 * included — is dropped. Only after a real wipe do the side resets run:
	 * WaitCounter = 0 and the actor gets Interrupt() (non-actors the opposite,
	 * NoInterrupt() — upstream keeps scripts silenced). objects.LastTarget /
	 * LastTargetPos / LastSpellTarget are not ported (no objects struct yet);
	 * ResetAttackProjectile is unmodelled (no projectile-in-flight state). */
	stop() {
		const saved =
			!!this.currentAction &&
			(this.currentAction.interruptible === false || !!(this.internalFlags & IF_NOINT));
		if (!saved) this.currentAction = null;
		// Upstream pops every queue entry but the saved current one; the sim
		// pops the entry when an action starts, so the current action never
		// occupies a queue slot — a plain wipe is the same set.
		this.actionQueue.length = 0;
		if (saved) {
			dbg("Scripting", "{} stop(): current action saved (non-interruptible)", describeActor(this));
			return;
		}
		this.waitCounter = 0;
		if (this.type === TYPE.ACTOR) this.interrupt();
		else this.noInterrupt();
		dbg("Scripting", "{} stop(): actions cleared, wait reset", describeActor(this));
	}

	/** GUIScript.cpp:10740–10759. The Stop button preserves protected actions.
	 * The sim uses a walk destination and queued orders in place of GemRB's
	 * movement and target-position checks. Modal abilities are not modeled. */
	stopPlayerOrder() {
		if (this.internalFlags & IF_NOINT || this.currentAction?.interruptible === false) return false;
		if (
			!this.movable?.destination &&
			!this.currentAction &&
			!this.actionQueue.length &&
			!this.currentTarget &&
			!this.lastSpellTarget
		)
			return false;
		this.stop();
		this.releaseCurrentAction();
		this.movable?.stop();
		this.currentTarget = null;
		this.lastSpellTarget = 0;
		this.inCombat = false;
		this.nextAttackTick = undefined;
		return true;
	}

	/** Scriptable::Interrupt (Scriptable.cpp:592): clear IF_NOINT so scripts
	 * may start new actions while one is held. Actor-level extras (aborting
	 * a cast) aren't modelled — no casting-stance machine yet here. */
	interrupt() {
		this.internalFlags &= ~IF_NOINT;
		dbg("Scripting", "{} Interrupt(): IF_NOINT cleared", describeActor(this));
	}

	/** Scriptable::NoInterrupt (Scriptable.cpp:597): set IF_NOINT; while a
	 * (next)action is held, script responses stop starting
	 * (GameScript.cpp:1881–1890 — see CompiledScript.update). */
	noInterrupt() {
		this.internalFlags |= IF_NOINT;
		dbg("Scripting", "{} NoInterrupt(): IF_NOINT set", describeActor(this));
	}

	/** Scriptable.cpp:494–504, release the current opcode without clearing the queue. */
	releaseCurrentAction() {
		this.currentAction = null;
		this.currentActionState = 0;
		this.actionWakeTick = undefined;
		this.displayStringWaitUntil = undefined;
		this.currentSpell = null;
	}

	/**
	 * Scriptable::LeftDialog port (Scriptable.cpp:577–580): store
	 * trigger_wasindialog so the actor's scripts can react with WasInDialog()
	 * on the pass this event forces; DialogHandler::EndDialog runs it for both
	 * conversation participants (DialogHandler.cpp:148–151).
	 */
	leftDialog() {
		this.addTrigger(TRIGGER_WASINDIALOG);
	}

	/** GameScript.cpp:2180–2203/2234–2264, BG2 CLEARING_ACTIONOVERRIDE. */
	#dispatchOverride({ action, world }, selector, handler) {
		const registry = world.scriptRegistry;
		const id = action.id >= 0 ? action.id : registry.actionPrototypes?.get(action.name)?.value;
		const instant =
			registry.instantActionIds?.has(id) || handler === registry.actionsByName.get("setinterrupt");
		const target = world.resolveObject?.(selector, this);
		if (!(target instanceof Scriptable)) {
			// GameScript.cpp:2262: `objectFilters[0] >= 21 && objectFilters[0]
			// < 27` — Player1..Player6 are filters 21..26, and overrides that
			// fail on a player object are dropped silently (the player may
			// be mid-cutscene). The old 22-bound was an off-by-one: Player2
			// overrides (the AR0602 cage PlayDead chain) logged instead of
			// being suppressed.
			const filter = selector.fields?.[7];
			if (!(filter >= 21 && filter < 27)) {
				// GemRB logs the failure at ERROR with "ActionOverride failed
				// for object and action:" plus Object::dump()/Action::dump()
				// (GameScript.cpp:2262–2266); the sim has no dump() methods,
				// so one line carries selector, action and owner. GemRB logs
				// per occurrence. The sim dedupes per (area, action, target).
				const selectorLabel = selector.name ? `"${selector.name}"` : `#${filter ?? "?"}`;
				const actionLabel = action.name ?? actionSymbolById(registry, id);
				mainLogger.once(
					`override-${this.areaId}-${action.name ?? id}-${selectorLabel}`,
					LOG_LEVEL.ERROR,
					"GameScript",
					"ActionOverride failed for object and action: {} on {} (owner {})",
					selectorLabel,
					actionLabel,
					describeActor(this),
				);
			}
			return;
		}
		// GemRB retries a dead non-instant selector with GA_NO_DEAD. The
		// sim resolves a single candidate and drops it when ineligible.
		const state = target.stats?.getStat?.(STAT.STATE_ID) ?? target.state ?? 0;
		if ((target.dead || state & STATE.DEAD) && !instant) return;
		if (state & STATE_SLEEP && !registry.sleepActionIds?.has(id)) return;

		// Preserve BCS type and packing while removing the override selector.
		const forwarded =
			action instanceof Action
				? new Action({ ...action, objects: [null, action.objects[1], action.objects[2]] })
				: { ...action, ownerOverride: undefined };
		target.#receiveOverride(forwarded, world, handler, instant);
	}

	#receiveOverride(action, world, handler, instant) {
		// Scriptable.cpp:438–486 ClearActions(1): preserve a running
		// override, and discard the prefix before the first queued override.
		const firstOverride = this.actionQueue.findIndex((entry) => entry.overridden);
		this.actionQueue.splice(0, firstOverride < 0 ? this.actionQueue.length : firstOverride);
		if (!this.currentAction?.overridden) {
			this.releaseCurrentAction();
			this.currentTarget = null;
			this.lastSpellTarget = 0;
			this.waitCounter = 0;
			if (this.type === TYPE.ACTOR) this.interrupt();
			else this.noInterrupt();
		}
		const entry = { action, world, overridden: true, interruptible: Boolean(instant) };
		dbg(
			"Scripting",
			"{} receives ActionOverride {}",
			describeActor(this),
			action.name ?? action.id,
		);
		// Scriptable.cpp:392–410: a mapped idle target executes an instant
		// on receipt; otherwise its own action pass drains the queue.
		if (instant && this.map && !this.currentAction && !this.actionQueue.length) {
			this.currentAction = entry;
			const result = handler({ action, owner: this, world, entry });
			if (result === "done" && this.currentAction === entry) this.currentAction = null;
			return;
		}
		this.actionQueue.push(entry);
	}

	/**
	 * Scriptable::ProcessActions port: at most one action runs at a time and
	 * is re-evaluated every tick until its opcode releases it (undefined =
	 * keep holding, "done" = finished); then the next queued action starts.
	 * Finished opcodes never occupy a tick — GemRB advances through completed
	 * actions in the same ProcessActions pass (including unknown ids it logs
	 * and skips), so one instant action drains on the tick it was queued.
	 */
	processActions(_ctx = {}) {
		// Scriptable::ProcessActions (Scriptable.cpp:507–510): a waiting
		// scriptable spends one tick of the WaitCounter and starts nothing;
		// the tick where the counter hits 0 proceeds (quirk kept — SetWait(1)
		// never blocks a pass by itself).
		if (this.waitCounter) {
			this.waitCounter--;
			if (this.waitCounter) return;
		}
		// Text-compiled dialog actions have no numeric id (GemRB resolves
		// names like EndDialogue through its GUIScript override table, not
		// ACTION.ids); the name binding is the fallback dispatch key. The name is
		// lowercased to match the registration key (script-actions.js:101
		// `actionsByName.set(name.toLowerCase(), …)`), like the trigger lookup.
		const handlerFor = (registry, action) =>
			registry?.actionsById.get(action.id) ??
			registry?.actionsByName.get(action.name?.toLowerCase());
		// A fake/placeholder currentAction without an action record (tests use
		// {busy:true}) just holds the slot, like GemRB's unowned action.
		if (this.currentAction?.action) {
			const { action, world } = this.currentAction;
			const fn = handlerFor(world?.scriptRegistry, action);
			// Re-evaluate until the opcode releases it; without a resolvable
			// opcode the action keeps holding (fake/foreign owners included).
			if (fn) {
				this.currentAction.done =
					fn({ action, owner: this, world, entry: this.currentAction }) === "done";
			}
			// The opcode itself may drop the slot (Continue clears the queue).
			if (this.currentAction?.done) {
				dbg(
					"Scripting",
					"{} finished action {}",
					describeActor(this),
					action.name ?? actionNameById(world?.scriptRegistry, action.id),
				);
				this.currentAction = null;
			}
		}
		while (!this.currentAction && this.actionQueue.length > 0) {
			const entry = this.actionQueue.shift();
			const fn = handlerFor(entry.world.scriptRegistry, entry.action);
			if (!fn) {
				// Binary BCS records carry no names (bcs.js: the 13-int
				// selector only) — resolve the opcode against the game's
				// own ACTION.ids (actionSymbolById) so a missing handler
				// reads "EquipRanged (#174)", the name GemRB's debugger
				// would print, instead of a bare "#174".
				const known =
					entry.action.name ?? actionSymbolById(entry.world.scriptRegistry, entry.action.id);
				mainLogger.once(
					// Area-scoped key: the same opcode failing in two areas
					// must produce two visible reports (the label carries
					// @AREA too — debug-label.js).
					`${this.areaId}:action-${entry.action.name ?? entry.action.id}`,
					LOG_LEVEL.WARNING,
					"GameScript",
					"no handler for action {} (owner {}); action dropped",
					known ? `${known} (#${entry.action.id})` : `#${entry.action.id}`,
					describeActor(this),
				);
				continue;
			}
			const selector =
				entry.action instanceof Action ? entry.action.objects[0] : entry.action.ownerOverride;
			if (selector) {
				this.#dispatchOverride(entry, selector, fn);
				continue;
			}
			dbg(
				"Scripting",
				"{} starts action {}",
				describeActor(this),
				entry.action.name ?? actionNameById(entry.world.scriptRegistry, entry.action.id),
			);
			const res = fn({ action: entry.action, owner: this, world: entry.world, entry });
			entry.done = res === "done";
			this.currentAction = entry;
			if (this.currentAction.done) {
				dbg(
					"Scripting",
					"{} action {} completed same tick",
					describeActor(this),
					actionNameById(entry.world.scriptRegistry, entry.action.id),
				);
				this.currentAction = null;
			}
			// Scriptable.cpp:527: an action armed during the drain (Face's
			// SetWait) stops the same-tick chain; the next action waits.
			if (this.waitCounter) break;
		}
	}

	/** @returns {boolean} whether scripts ran */
	tickScripting(ctx = {}) {
		// Script stagger; freshly loaded area scripts always run (Scriptable.cpp:187).
		if (
			this.ticks % STAGGER_TICKS !== this.globalId % STAGGER_TICKS &&
			(this.type !== TYPE.AREA || this.ticks > 1)
		)
			return false;
		if (this.dead) return false; // Scriptable.cpp:199
		this.scriptTicks++;

		let needsUpdate =
			!this.currentAction || this.triggerCountdown > 0 || this.idleTicks > IDLE_TICKS_THRESHOLD; // :211
		if ((this.internalFlags & IF_FORCEUPDATE) !== 0) {
			needsUpdate = true;
			this.internalFlags &= ~IF_FORCEUPDATE; // :214-217
		}
		if (!needsUpdate && this.forcedConditions(this)) needsUpdate = true;
		// Scriptable.cpp:252–254: charmed actors don't get frequent updates —
		// the needsUpdate verdict is vetoed until 5 idle ticks accumulate.
		if ((this.state ?? 0) & STATE_CHARMED && this.idleTicks < 5) needsUpdate = false;
		if (!needsUpdate) {
			this.idleTicks++;
			return false;
		}

		// Scriptable.cpp:264–272 — the per-pass bookkeeping runs BEFORE
		// ExecuteScript, so it happens on every evaluated tick even when
		// ExecuteScript itself is suppressed (cutscene, IF_NOINT/override,
		// casterhold — Scriptable.cpp:278–340): pending triggers arm the
		// 5-tick re-evaluation window (armed on ANY pending trigger, not on
		// a fire), the idle counter resets, the one last JUSTDIED pass is
		// spent, and the countdown decrements the same tick.
		if (this.triggers.length) this.triggerCountdown = TRIGGER_COUNTDOWN; // :264-266
		this.idleTicks = 0; // :267
		this.internalFlags &= ~IF_JUSTDIED; // :268
		if (this.triggerCountdown > 0) this.triggerCountdown--; // :269-271

		// BG2 suppresses ordinary script passes during a cutscene, but
		// Scriptable.update still drains the action queue (Scriptable.cpp:282–286).
		if (ctx.world?.cutSceneMode) return false;

		// Scriptable.cpp:288–297: a non-interruptible running action or a
		// pending blocking override belongs to the target's action pass,
		// ahead of its scripts (ExecuteScript gate).
		if (this.currentAction?.overridden || this.actionQueue[0]?.interruptible === false)
			return false;

		// Scriptable.cpp:306–307 pauses script evaluation (CASTERHOLD and
		// SUMMONDISABLE). Update() still calls ProcessActions, so existing
		// waits and actions can finish.
		if (
			this.type === TYPE.ACTOR &&
			(this.stats?.getStat(STAT.CASTERHOLD) || this.stats?.getStat(STAT.SUMMONDISABLE))
		)
			return false;

		let fired = false;
		let continuing = false;
		// Scriptable.cpp:335–337. Disabling party AI leaves the override slot
		// and queued actions active, including manual orders and quest scripts.
		const world = ctx.world;
		const partyAiDisabled =
			world?.controlStatus !== undefined &&
			!(world.controlStatus & CS_PARTY_AI) &&
			world.party?.includes(this);
		const scriptCount = partyAiDisabled ? 1 : MAX_SCRIPTS;
		for (let i = 0; i < scriptCount; i++) {
			const script = this.scripts[i];
			if (!script) continue;
			if (this.suppressed(i)) break;
			const result = script.update(this, ctx, continuing) ?? {};
			if (result.fired) fired = true;
			if (result.done) break;
			continuing = result.continuing ?? continuing;
		}
		if (fired) {
			dbg(
				"Scripting",
				"{} script pass FIRED ({} pending trigger(s) consumed)",
				describeActor(this),
				this.triggers.length,
			);
			// Scriptable.cpp:361: stored triggers are consumed by the pass that
			// acted on them; a non-firing pass leaves them pending (this is what
			// lets a Shout reach a staggered listener).
			this.clearTriggers();
		}
		return true;
	}

	/**
	 * Port of Actor::RollSaves (Actor.cpp:3233–3243): pre-roll one die for
	 * each of the five save types (`lastSave.savingThrow`, Actor.h:302) for
	 * the duration of a single spell/fx application — AddAllEffects calls
	 * this once per target before its effect loop (EffectQueue.cpp:662–664).
	 * The dice are re-rolled only when the previous application actually
	 * asked for a save (`IF_USEDSAVE`, :3236/3241), so back-to-back save
	 * spells get fresh dice while a save-less pass keeps the old ones. Dice
	 * sides = miscrule.2da:7 SAVING_THROW_DICE_SIDES = 20 (`RAND<ieByte>(1,
	 * saveDiceSides)` = a fresh 1d20 per slot).
	 * Deviation: upstream primes the dice in the Actor constructor (:285)
	 * with the global core RNG; we have no world there, so the first call
	 * primes instead (saveDice === null) — statistically the same fresh 1d20.
	 * @param {{ rng: () => number }} world
	 */
	rollSaves(world) {
		if (this.saveDice === null || this.usedSave) {
			this.saveDice = new Array(5);
			for (let i = 0; i < 5; i++) {
				this.saveDice[i] = roll(world.rng, 1, 20, 0); // :3238
			}
			this.usedSave = false; // :3241
		}
	}

	/**
	 * Port of Actor::GetSavingThrow (Actor.cpp:3279–3312), the BG2 (non-3ED)
	 * branch: success iff `dice + modifier + GetStat(IE_LUCK) >=
	 * GetStat(saveStat)`. The save index comes from the fixed
	 * `savingThrows` map (Actor.cpp:3276, module-level SAVE_STATS_BY_BIT
	 * below) — NOT ascending: bit 0 rolls vs spells (stat 13), bit 2 vs
	 * death (stat 9). Dead targets fail automatically (:3283). Arming
	 * usedSave happens FIRST (:3281), before the dead return. The dice are
	 * the cached rollSaves values, not a fresh roll per effect — one d20
	 * per save type per spell application.
	 * Deviations: no AdjustSaveVsSchool school bonus (:3286–3292, needs the
	 * fx_save_vs_school opcode, unported), no PST litany term (:3295,
	 * pstflags off), and no "Save Vs Spell 17" overhead feedback
	 * (:3302–3308, no FT_COMBAT feedback layer yet — the rate-limiting
	 * prevType/prevRoll fields are skipped with it). The STATE_DEAD read
	 * (:3283) uses the sim's `dead` flag; the STATE_ID bit is backlog.
	 * @param {number} type save index 0 spells, 1 breath, 2 death, 3 wands, 4 poly
	 * @param {number} modifier the effect's SavingThrowBonus at the call site
	 * @returns {boolean} true when the target made the save
	 */
	getSavingThrow(type, modifier) {
		if (type < 0 || type > 4) return false; // assert(type < 5), :3281
		this.usedSave = true; // :3281 IF_USEDSAVE — set before anything else
		if (this.dead) return false; // :3283 STATE_DEAD → fail (deviation: flag)
		const dice = this.saveDice?.[type] ?? 0; // lastSave default {0}
		const stats = this.stats;
		// GetStat(IE_LUCK) (:3288) and the save stat (:3301) are unclamped
		// Modified reads; no stats table (harness actors) reads 0.
		const luck = stats ? stats.getStat(STAT.LUCK) | 0 : 0;
		const save = stats ? stats.getStat(SAVE_STATS_BY_BIT[type]) | 0 : 0;
		return dice + modifier + luck >= save; // :3301
	}
}

export * from "./constants.js";
