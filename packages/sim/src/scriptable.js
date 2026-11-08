// Scriptable port: the per-tick script scheduling GemRB does in
// core/Scriptable/Scriptable.cpp. This is the phase-stagger + "should I
// evaluate scripts this tick" layer; BCS execution itself arrives with the
// interpreter (phase 5), so slots here accept any object with
// `update(owner, ctx) -> { fired?, done? }`.
// SPDX-License-Identifier: GPL-2.0-or-later

import { LOG_LEVEL, mainLogger } from "@grb/core";
import {
	IDLE_TICKS_THRESHOLD,
	IF_FORCEUPDATE,
	IF_JUSTDIED,
	IF_REALLYDIED,
	MAX_SCRIPTS,
	STAGGER_TICKS,
	TRIGGER_COUNTDOWN,
	TRIGGER_WASINDIALOG,
	TYPE,
} from "./constants.js";
import { describeActor } from "./debug-label.js";
import { isRealStrRef } from "./display.js";
import { actionNameById } from "./script-actions.js";

/** Verbose-mode gate: debug lines only build their args when DEBUG is on. */
function dbg(owner, fmt, ...args) {
	if (mainLogger.getLevel() >= LOG_LEVEL.DEBUG) mainLogger.debug(owner, fmt, ...args);
}

export class Scriptable {
	/**
	 * @param {{ type?: number, globalId?: number, scriptName?: string }} [opts]
	 *   `type` mirrors GemRB ST_* (see constants.js); `globalId` is the
	 *   creation-order id the host must assign (ScriptScheduler port) since
	 *   it fixes the stagger phase and therefore the tick trace.
	 */
	constructor({ type = TYPE.NONE, globalId = 0, scriptName = "" } = {}) {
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
		/** @type {Array<null | { update(owner: any, ctx: any): {fired?: boolean, done?: boolean} | void }>} */
		this.scripts = new Array(MAX_SCRIPTS).fill(null);
		this.currentAction = null;
		this.nextAction = null;
		this.triggerCountdown = 0;
		this.idleTicks = 0;
		this.scriptTicks = 0;
		/** internal flags (IF_* in constants.js). */
		this.internalFlags = 0;
		/**
		 * IE_MC_FLAGS bits seam (ie_stats.h). Only MC_EXPORTABLE (0x0800,
		 * hireable follower) is consumed so far — the banter partner scan
		 * (Game.cpp:2527, banter.js). Hosts set it from CRE data when the
		 * full MC stat decomposition lands.
		 * @type {number}
		 */
		this.mcFlags = 0;
		/**
		 * VerbalConstant strref seam: { [verbalSlot]: tlkStrRef }. Upstream
		 * reads Actor::StrRefs (Actor.h:467) which no BG2 data ever loads
		 * (open finding, docs/engine/specs/banter.md) — so this stays a
		 * synthetic seam for tests/hosts; no real data populates it.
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
	}

	addScript(slotIndex, script) {
		if (slotIndex < 0 || slotIndex >= MAX_SCRIPTS) {
			throw new RangeError(`script slot ${slotIndex} outside 0..${MAX_SCRIPTS - 1}`);
		}
		this.scripts[slotIndex] = script;
		return this;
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

	/**
	 * Scriptable::LeftDialog port (Scriptable.cpp:577–580): store
	 * trigger_wasindialog so the actor's scripts can react with WasInDialog()
	 * on the pass this event forces; DialogHandler::EndDialog runs it for both
	 * conversation participants (DialogHandler.cpp:148–151).
	 */
	leftDialog() {
		this.addTrigger(TRIGGER_WASINDIALOG);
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
		// Text-compiled dialog actions have no numeric id (GemRB resolves
		// names like EndDialogue through its GUIScript override table, not
		// ACTION.ids); the name binding is the fallback dispatch key.
		const handlerFor = (registry, action) =>
			registry?.actionsById.get(action.id) ?? registry?.actionsByName.get(action.name);
		// ActionOverride port: the override target takes the helm for this
		// one action (GemRB reserves objects[0]; we carry the target in an
		// explicit field). Unresolvable target ⇒ action dropped.
		const executorFor = (entry, owner) =>
			entry.action.ownerOverride
				? (entry.world.resolveObject?.(entry.action.ownerOverride, owner) ?? null)
				: owner;
		// A fake/placeholder currentAction without an action record (tests use
		// {busy:true}) just holds the slot, like GemRB's unowned action.
		if (this.currentAction?.action) {
			const { action, world } = this.currentAction;
			const fn = handlerFor(world?.scriptRegistry, action);
			const executor = executorFor(this.currentAction, this);
			// Re-evaluate until the opcode releases it; without a resolvable
			// opcode the action keeps holding (fake/foreign owners included).
			if (executor && fn) {
				this.currentAction.done = fn({ action, owner: executor, world }) === "done";
			} else if (action.ownerOverride) {
				mainLogger.once(
					`override-${action.name ?? action.id}`,
					LOG_LEVEL.WARNING,
					"GameScript",
					"ActionOverride target unresolvable for {}; action dropped",
					describeActor(this),
				);
				this.currentAction = null;
			}
			// The opcode itself may drop the slot (Continue clears the queue).
			if (this.currentAction?.done) {
				dbg(
					"Scripting",
					"{} finished action {}",
					describeActor(executor ?? this),
					action.name ?? actionNameById(world?.scriptRegistry, action.id),
				);
				this.currentAction = null;
			}
		}
		while (!this.currentAction && this.actionQueue.length > 0) {
			const entry = this.actionQueue.shift();
			const fn = handlerFor(entry.world.scriptRegistry, entry.action);
			const executor = executorFor(entry, this);
			if (!fn || !executor) {
				// unbindable opcode / dead override: no-op and advance (GemRB R_ERROR-ish)
				if (!fn) {
					mainLogger.once(
						// Area-scoped key: the same opcode failing in two areas
						// must produce two visible reports (the label carries
						// @AREA too — debug-label.js).
						`${this.areaId}:action-${entry.action.name ?? entry.action.id}`,
						LOG_LEVEL.WARNING,
						"GameScript",
						"no handler for action {} (owner {}); action dropped",
						entry.action.name ?? `#${entry.action.id}`,
						describeActor(this),
					);
				} else {
					mainLogger.once(
						`${this.areaId}:override-${entry.action.name ?? entry.action.id}`,
						LOG_LEVEL.WARNING,
						"GameScript",
						"ActionOverride target unresolvable for {}; action dropped",
						describeActor(this),
					);
				}
				continue;
			}
			dbg(
				"Scripting",
				"{} starts action {}",
				describeActor(executor),
				entry.action.name ?? actionNameById(entry.world.scriptRegistry, entry.action.id),
			);
			const res = fn({ action: entry.action, owner: executor, world: entry.world });
			this.currentAction = { ...entry, done: res === "done" };
			if (this.currentAction.done) {
				dbg(
					"Scripting",
					"{} action {} completed same tick",
					describeActor(this),
					actionNameById(entry.world.scriptRegistry, entry.action.id),
				);
				this.currentAction = null;
			}
		}
	}

	/** @returns {boolean} whether scripts ran */
	tickScripting(ctx = {}) {
		// Script stagger; freshly loaded area scripts always run (Scriptable.cpp:187).
		if (this.ticks % STAGGER_TICKS !== this.globalId % STAGGER_TICKS) {
			if (!(this.type === TYPE.AREA && this.ticks > 1)) return false;
		}
		if (this.dead) return false; // Scriptable.cpp:199
		this.scriptTicks++;

		let needsUpdate =
			!this.currentAction || this.triggerCountdown > 0 || this.idleTicks > IDLE_TICKS_THRESHOLD; // :211
		if ((this.internalFlags & IF_FORCEUPDATE) !== 0) {
			needsUpdate = true;
			this.internalFlags &= ~IF_FORCEUPDATE; // :214-217
		}
		if (!needsUpdate && this.forcedConditions(this)) needsUpdate = true;
		if (!needsUpdate) {
			this.idleTicks++;
			return false;
		}

		let fired = false;
		for (let i = 0; i < MAX_SCRIPTS; i++) {
			const script = this.scripts[i];
			if (!script) continue;
			if (this.suppressed(i)) break;
			const result = script.update(this, ctx) ?? {};
			if (result.fired) fired = true;
			if (result.done) break;
		}
		if (fired) {
			this.triggerCountdown = TRIGGER_COUNTDOWN; // :265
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
		if (this.triggerCountdown > 0) this.triggerCountdown--; // :269-271 (same tick)
		this.idleTicks = 0; // :267
		return true;
	}
}

export * from "./constants.js";
