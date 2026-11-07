// Scriptable port: the per-tick script scheduling GemRB does in
// core/Scriptable/Scriptable.cpp. This is the phase-stagger + "should I
// evaluate scripts this tick" layer; BCS execution itself arrives with the
// interpreter (phase 5), so slots here accept any object with
// `update(owner, ctx) -> { fired?, done? }`.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	IDLE_TICKS_THRESHOLD,
	IF_FORCEUPDATE,
	IF_JUSTDIED,
	IF_REALLYDIED,
	MAX_SCRIPTS,
	STAGGER_TICKS,
	TRIGGER_COUNTDOWN,
	TYPE,
} from "./constants.js";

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
		for (const action of actions) this.actionQueue.push({ action, world });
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
	}

	/** Scriptable::ClearTriggers (Scriptable.cpp:629). Called after a fired
	 * script pass (Scriptable.cpp:361 `if (changed) ClearTriggers()`). */
	clearTriggers() {
		this.triggers.length = 0;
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
		if (this.currentAction) {
			const { action, world } = this.currentAction;
			const fn = world?.scriptRegistry?.actionsById.get(action.id);
			// Re-evaluate until the opcode releases it; without a resolvable
			// opcode the action keeps holding (fake/foreign owners included).
			if (fn) this.currentAction.done = fn({ action, owner: this, world }) === "done";
			// The opcode itself may drop the slot (Continue clears the queue).
			if (this.currentAction?.done) this.currentAction = null;
		}
		while (!this.currentAction && this.actionQueue.length > 0) {
			const entry = this.actionQueue.shift();
			const fn = entry.world.scriptRegistry?.actionsById.get(entry.action.id);
			if (!fn) continue; // unbindable opcode: no-op and advance (GemRB R_ERROR-ish)
			const res = fn({ action: entry.action, owner: this, world: entry.world });
			this.currentAction = { ...entry, done: res === "done" };
			if (this.currentAction.done) this.currentAction = null;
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
