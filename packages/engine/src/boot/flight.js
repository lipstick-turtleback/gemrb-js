// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// Where somebody in panic runs.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";

/**
 * fx_set_panic_state's flight (FXOpcodes.cpp:1903–1923), "a simplified Actor::Panic": deselect,
 * the panic verbal, then a round-long RunAwayFrom (IWD map dimensions) / RunAwayFromNoInterrupt
 * from the caster, or RandomWalk without one, marked int2Parameter = 1 so the next round's copy
 * replaces it. Upstream `assert(action)`s (:1917); the port logs both ways the action can be
 * missing instead of returning silently (rule 12, DMA-1).
 * @param {object} target the panicking actor
 * @param {object|null} caster the effect's caster object, or null
 * @param {{game?: object|null, vbSpecialCount?: number, compiler?: object|null,
 *   iwdMapDimensions?: boolean, roundSize: number}} deps
 */
export function panicFleeCore(target, caster, deps) {
	const {
		game = null,
		vbSpecialCount = 0,
		compiler = null,
		iwdMapDimensions = false,
		roundSize,
	} = deps;
	if (target.InParty) game?.selectActor(target, false, 0 /* SELECT_NORMAL */);
	target.verbalConstant(1 /* Verbal::Panic */, vbSpecialCount);
	const text = caster
		? iwdMapDimensions
			? "RunAwayFrom([-1],300)" // iwd troll scripts are incompatible with full panic
			: "RunAwayFromNoInterrupt([-1],300)"
		: "RandomWalk()";
	if (!compiler) {
		Log(
			LogLevel.ERROR,
			"FXOpcodes",
			"fx_set_panic_state: no script compiler to generate {} for {}",
			text,
			target.getScriptName?.() ?? "?",
		);
		return;
	}
	const action = caster
		? compiler.generateActionDirect(text, caster)
		: compiler.generateAction(text);
	if (!action) {
		Log(
			LogLevel.ERROR,
			"FXOpcodes",
			"fx_set_panic_state: could not generate {} for {}",
			text,
			target.getScriptName?.() ?? "?",
		);
		return;
	}
	action.int0Parameter = roundSize;
	action.int2Parameter = 1; // mark as our own
	const current = target.getCurrentAction();
	if (current && current.int2Parameter === 1) target.releaseCurrentAction();
	target.addActionInFront(action);
}
