// BCS runner — the compiled-script half of GemRB's script execution:
// walk the response blocks in order; when a block's condition passes
// (GameScript.cpp:2020 Condition::Evaluate), execute its response set
// (GameScript.cpp:2095 ResponseSet::Execute). Actions are queued on the
// owner instead of executing synchronously, matching AddAction's semantics.
// SPDX-License-Identifier: GPL-2.0-or-later

import { LOG_LEVEL, mainLogger } from "@grb/core";
import { IF_NOINT, TYPE } from "./constants.js";
import { describeActor } from "./debug-label.js";

/** Condition::Evaluate port. Trigger results >1 open an OR(n) group; an
 * OR group passes when any of its n triggers is true. Empty condition is
 * true (:2026). AND short-circuits on the first false outside groups. */
export function evaluateCondition(condition, owner, world) {
	const triggers = condition.triggers;
	if (triggers.length === 0) return true;
	let orCount = 0;
	let subResult = true;
	for (const t of triggers) {
		const result = evaluateTrigger(t, owner, world);
		if (result > 1) {
			// an Or(n) block starts here (result = n, the operand count)
			if (orCount && !subResult) return false; // unfinished block, GemRB :2038-2043
			orCount = result;
			subResult = false;
			continue;
		}
		if (orCount) {
			subResult ||= result !== 0;
			if (--orCount) continue;
			// group finished: AND the combined result
			if (!subResult) return false;
			continue;
		}
		if (!result) return false;
	}
	return true; // :2063 (orCount left over would return subResult; finished groups already ANDed)
}

/**
 * Trigger::Evaluate port (:2067): unknown opcode => 0 (the original caches
 * a False and logs); TF_NEGATE (flags & 1) inverts. The numeric return may
 * exceed 1: the Or() pseudo-trigger returns its operand count, which is
 * what drives Condition::Evaluate's OR(n) grouping.
 */
export function evaluateTrigger(trigger, owner, world) {
	// Text-compiled dialog triggers carry no numeric id (id === -1); their
	// handler is resolved by name, same fallback as processActions.
	const registry = world.scriptRegistry;
	const fn = registry?.triggersById.get(trigger.id) ?? registry?.triggersByName.get(trigger.name);
	if (!fn) return 0; // unhandled opcode -> False, like GemRB caching it
	let raw;
	try {
		raw = fn({ trigger, owner, world });
	} catch {
		// A handler that throws (e.g. an unresolvable object in the scene)
		// evaluates false, matching the original's TF_MISSING_OBJECT path
		// rather than taking the whole world tick down with it. Fall
		// through so TF_NEGATE still collapses 0 -> 1 like GemRB's `!ret`.
		raw = false;
	}
	const value = typeof raw === "number" ? raw : raw ? 1 : 0;
	// TF_NEGATE (GameScript.h:80): GemRB's "return !ret", which collapses
	// the Or() operand count to 0 like the original. Real negations live in
	// the trigger entry's own flags word (verified on this disc: MEPAIR01
	// carries !See(NearestEnemyOf) and !Allegiance(155) with flags=1); the
	// opcode's 0x4000 bit is TF_CONDITION, shared by OR() — negating on it
	// would invert every plain condition and break OR(N) counts.
	const negated = (trigger.flags & 0x1) !== 0;
	return negated ? (value ? 0 : 1) : value;
}

/**
 * ResponseSet::Execute port (:2095): one response fires; for >1 responses
 * roll 0..(sum-1) and take the first whose weight exceeds the running roll.
 */
export function selectResponse(responses, rng) {
	if (responses.length === 0) return null;
	if (responses.length === 1) return responses[0];
	let total = 0;
	for (const r of responses) total += r.weight;
	if (total === 0) return null;
	let roll = Math.floor(rng() * total);
	for (const r of responses) {
		if (r.weight > roll) return r;
		roll -= r.weight;
	}
	return null;
}

/**
 * True when the block would fire. GemRB: !rB->condition || !rB->responseSet
 * => block is skipped (GameScript.cpp:1948); an empty trigger list inside a
 * condition is true (Condition::Evaluate:2026).
 */
export function blockFires(block, owner, world) {
	if (!block.conditions?.length) return false;
	return block.conditions.every((c) => evaluateCondition(c, owner, world));
}

/** GameScript.cpp:1936–1991 EvaluateAllBlocks, used by StartCutScene. */
export function queueCutScene(script, owner, world, testConditions) {
	let queued = 0;
	for (const block of script.blocks) {
		if (testConditions) {
			if (!blockFires(block, owner, world)) continue;
			const response = selectResponse(block.responses, world.rng);
			if (response?.actions.length) {
				owner.queueActions(response.actions, world);
				queued++;
			}
			continue;
		}
		// BG2 takes the first response regardless of triggers or weight.
		// Its leading CutSceneID names the action queue for the whole block.
		const actions = block.responses[0]?.actions;
		if (!actions?.length) continue;
		const target = world.resolveObject(actions[0].objects?.[1], owner);
		if (!target?.queueActions) {
			mainLogger.debug("Cutscene", "No runner for a cutscene block from {}", describeActor(owner));
			continue;
		}
		const orders =
			target.type === TYPE.ACTOR
				? actions
				: [
						{ id: -1, name: "setinterrupt", int0: 0 },
						...actions,
						{ id: -1, name: "setinterrupt", int0: 1 },
					];
		target.queueActions(orders, world);
		target.releaseCurrentAction();
		queued++;
	}
	return queued;
}

/**
 * A script slot for Scriptable.addScript(): holds parsed BCS blocks
 * (from @grb/core parseBcs) and runs the evaluate/select/queue cycle once
 * per script pass (GameScript.cpp:1859–1926). Ordinary scripts stop at
 * the first selected response unless it ends in Continue().
 */
export class CompiledScript {
	/** @param {{ blocks: import("@grb/core").ResponseBlock[] }} script */
	constructor(script) {
		this.blocks = script.blocks ?? [];
		// The loader shares parsed scripts across actors. The last response
		// index is per GemRB GameScript owner (GameScript.cpp:1892–1915).
		this.lastResponse = new WeakMap();
		/** diagnostics: number of blocks that fired across all passes */
		this.firedCount = 0;
	}

	update(owner, ctx, priorContinues = false) {
		const world = ctx.world ?? {};
		const rng = ctx.rng ?? Math.random;
		let continuing = priorContinues;
		const registry = world.scriptRegistry;
		const continuation = registry?.actionsByName?.get("continue");
		const isContinue = (action) =>
			action &&
			(action.name === "continue" ||
				(continuation && registry.actionsById?.get(action.id) === continuation));
		let fired = false;
		for (const [index, block] of this.blocks.entries()) {
			if (!block.responses) continue;
			if (!blockFires(block, owner, world)) continue;
			if (!continuing) {
				if (owner.currentAction || owner.actionQueue?.length) {
					if (owner.internalFlags & IF_NOINT || this.lastResponse.get(owner) === index)
						return { fired, done: true };
					owner.stop?.();
					owner.movable?.stop();
				}
				this.lastResponse.set(owner, index);
			}
			const response = selectResponse(block.responses, rng);
			if (!response) return { fired: true, done: true }; // GameScript.cpp:2096–2133
			this.firedCount++;
			fired = true;
			if (mainLogger.getLevel() >= LOG_LEVEL.DEBUG) {
				mainLogger.debug(
					"Script",
					"rule fired on {} → queue {} action(s)",
					describeActor(owner),
					response.actions.length,
				);
			}
			// Response::Execute (GameScript.cpp:2142–2173). Continue is
			// flow control, never a queued opcode. In BG2 queued actions
			// are still pending when the next block evaluates.
			const actions = response.actions;
			continuing = Boolean(isContinue(actions.at(-1)));
			owner.queueActions?.(
				actions.filter((action) => !isContinue(action)),
				world,
			);
			if (!continuing) return { fired, done: true };
		}
		return { fired, continuing };
	}
}
