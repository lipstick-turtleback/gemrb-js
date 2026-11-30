// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/Actions.cpp core/GameScript/Triggers.cpp
// Purpose: BCS variable reads, writes, and comparisons.
// Readiness: 100% (ported)
// Priority: wave 4
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp, GFFlags, setBits } from "../globals.js";
import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import { Color } from "../RGBAColor.js";
import { roll } from "../RNG.js";
import { AF_MERGESTRINGS, TF_MERGESTRINGS } from "./ScriptFlags.js";

const equal = (a, b) => a === b;
const greater = (a, b) => a > b;
const less = (a, b) => a < b;

/** Signed comparisons, with an invalid-scope veto (Triggers.cpp:666–735). */
function compareVariable(compare, context = "") {
	return (sender, trigger, { variables }) => {
		const value = variables.checkVariable(sender, trigger.string0Parameter, context);
		return value !== null && compare(value | 0, trigger.int0Parameter);
	};
}

function compareVariables(compare, context = "") {
	return (sender, trigger, { variables }) => {
		const first = variables.checkVariable(sender, trigger.string0Parameter, context);
		if (first === null) return false;
		const second = variables.checkVariable(sender, trigger.string1Parameter, context);
		if (second === null) return false;
		// Explicit Globals/Locals compare unsigned words (Triggers.cpp:737–777).
		return context ? compare(first, second) : compare(first | 0, second | 0);
	};
}

function clock(sender, runtime, real) {
	const game = runtime.variables.game;
	return (real ? (game?.realTime ?? 0) : (game?.gameTime ?? sender.svc().getGameTime())) >>> 0;
}

/** Global and real-time timer comparisons (Triggers.cpp:779–837). */
function compareTimer(compare, real = false, allowZero = () => false) {
	return (sender, trigger, runtime) => {
		const value = runtime.variables.checkVariable(
			sender,
			trigger.string0Parameter,
			trigger.string1Parameter,
		);
		return (
			value !== null &&
			(value !== 0 || allowZero(runtime)) &&
			compare(value, clock(sender, runtime, real))
		);
	};
}

/** Absolute timer deadline (Actions.cpp:138–182). */
function writeTimer(sender, action, runtime, seconds, real = false) {
	const ticks = Math.imul(seconds, sender.svc().defaultTicksPerSec);
	runtime.variables.setVariable(
		sender,
		action.string0Parameter,
		ticks + clock(sender, runtime, real),
	);
}

const setGlobal = (sender, action, { variables }) =>
	variables.setVariable(sender, action.string0Parameter, action.int0Parameter); // Actions.cpp:108–111
const globalsEqual = compareVariables(equal, "GLOBAL"); // Triggers.cpp:737–742
const incrementOnce = (sender, action, { variables }) => {
	if (variables.checkVariable(sender, action.string0Parameter)) return;
	variables.setVariable(sender, action.string0Parameter, 1);
	const value = variables.checkVariable(sender, action.string1Parameter);
	variables.setVariable(sender, action.string1Parameter, value + action.int0Parameter);
}; // Actions.cpp:3437–3447

export const variableActionLinks = [
	["globalset", setGlobal, AF_MERGESTRINGS],
	[
		"globalsetglobal",
		(sender, action, { variables }) => {
			const value = variables.checkVariable(sender, action.string0Parameter);
			variables.setVariable(sender, action.string1Parameter, value);
		},
		AF_MERGESTRINGS,
	], // Actions.cpp:3403–3407
	[
		"incrementglobal",
		(sender, action, { variables }) => {
			const value = variables.checkVariable(sender, action.string0Parameter);
			variables.setVariable(sender, action.string0Parameter, value + action.int0Parameter);
		},
		AF_MERGESTRINGS,
	], // Actions.cpp:3428–3433
	["incrementglobalonce", incrementOnce, AF_MERGESTRINGS],
	["incrementglobalonceex", incrementOnce, 0],
	[
		"realsetglobaltimer",
		(sender, action, runtime) => writeTimer(sender, action, runtime, action.int0Parameter, true),
		AF_MERGESTRINGS,
	],
	["setglobal", setGlobal, AF_MERGESTRINGS],
	[
		"setglobaltimer",
		(sender, action, runtime) => writeTimer(sender, action, runtime, action.int0Parameter),
		AF_MERGESTRINGS,
	],
	// SetGlobalRandom (Actions.cpp:113–125) — verified, unit-tested:
	// (kept in VariableLinks after setglobal: findLink is a startsWith prefix match, so a
	//  setglobalrandom entry in an earlier array would shadow setglobal)
	[
		"setglobalrandom",
		(sender, action, runtime) => {
			const max = action.int1Parameter - action.int0Parameter + 1;
			let value = 0;
			if (action.int2Parameter) {
				value = (runtime.roll ?? roll)(
					action.int0Parameter,
					action.int1Parameter,
					action.int2Parameter,
				);
			} else if (max > 0) {
				value = (runtime.randomNumValue % max) + action.int0Parameter;
			}
			runtime.variables.setVariable(
				sender,
				action.string0Parameter,
				value,
				action.resref1Parameter,
			);
		},
		AF_MERGESTRINGS,
	],
	// SetGlobalTint (Actions.cpp:5714–5718) — verified, unit-tested:
	// (kept in VariableLinks after setglobal: findLink is a startsWith prefix match, so a
	//  setglobaltint entry in an earlier array would shadow setglobal)
	[
		"setglobaltint",
		(sender, action, runtime) => {
			const manager = runtime.getWindowManager?.();
			if (!manager) {
				Log(LogLevel.WARNING, "GameScript", "SetGlobalTint: window manager unavailable");
				return;
			}
			manager.fadeColor = new Color(
				action.int0Parameter,
				action.int1Parameter,
				action.int2Parameter,
				0xff,
			);
		},
		0,
	],
	[
		"setglobaltimeronce",
		(sender, action, runtime) => {
			if (!runtime.variables.checkVariable(sender, action.string0Parameter)) {
				writeTimer(sender, action, runtime, action.int0Parameter);
			}
		},
		AF_MERGESTRINGS,
	],
	[
		"setglobaltimerrandom",
		(sender, action, runtime) => {
			const lo = Math.min(action.int0Parameter, action.int1Parameter);
			const hi = Math.max(action.int0Parameter, action.int1Parameter);
			const seconds = (runtime.randomNumValue % (hi - lo + 1)) + lo;
			writeTimer(sender, action, runtime, seconds);
		},
		AF_MERGESTRINGS,
	],
	[
		"sg",
		(sender, action, { variables }) =>
			variables.setVariable(sender, action.string0Parameter, action.int0Parameter, "GLOBAL"),
		0,
	], // Actions.cpp:103–106
	[
		"starttimer",
		(sender, action) => sender.startTimer(action.int0Parameter >>> 0, action.int1Parameter >>> 0),
		0,
	], // Actions.cpp:127–130
];

export const variableTriggerLinks = [
	["g", compareVariable(equal, "GLOBAL"), 0],
	["ggt", compareVariable(greater, "GLOBAL"), 0],
	["glt", compareVariable(less, "GLOBAL"), 0],
	["global", compareVariable(equal), TF_MERGESTRINGS],
	["globalequalsglobal", globalsEqual, TF_MERGESTRINGS],
	["globalgt", compareVariable(greater), TF_MERGESTRINGS],
	["globalgtglobal", compareVariables(greater), TF_MERGESTRINGS],
	["globallt", compareVariable(less), TF_MERGESTRINGS],
	["globalltglobal", compareVariables(less), TF_MERGESTRINGS],
	["globalsequal", globalsEqual, 0],
	["globalsgt", compareVariables(greater, "GLOBAL"), 0],
	["globalslt", compareVariables(less, "GLOBAL"), 0],
	["globaltimerexact", compareTimer(equal, false, () => true), 0],
	[
		"globaltimerexpired",
		compareTimer(less, false, (runtime) => runtime.hasFeature(GFFlags.ZERO_TIMER_IS_VALID)),
		0,
	],
	["globaltimernotexpired", compareTimer(greater), 0],
	[
		"globaltimerstarted",
		(sender, trigger, { variables }) =>
			variables.variableExists(sender, trigger.string0Parameter, trigger.string1Parameter),
		0,
	], // Triggers.cpp:840–846
	["localsequal", compareVariables(equal, "LOCALS"), 0],
	["localsgt", compareVariables(greater, "LOCALS"), 0],
	["localslt", compareVariables(less, "LOCALS"), 0],
	["realglobaltimerexact", compareTimer(equal, true), 0],
	["realglobaltimerexpired", compareTimer(less, true), 0],
	["realglobaltimernotexpired", compareTimer(greater, true), 0],
	[
		"switch",
		(sender, trigger, { variables }) => {
			sender.weightsAsCases =
				variables.checkVariable(sender, trigger.string0Parameter, trigger.string1Parameter) & 0xff;
			return 0;
		},
		0,
	], // Triggers.cpp:4881–4886
	["timeractive", (sender, trigger) => sender.timerActive(trigger.int0Parameter >>> 0), 0], // Triggers.cpp:4072–4078
	["timerexpired", (sender, trigger) => sender.timerExpired(trigger.int0Parameter >>> 0), 0], // Triggers.cpp:4064–4070
	// BitCheck / GlobalBit combinations (Triggers.cpp:507–622). The valid flag
	// is the engine's null-scope veto (checkVariable returns null when absent).
	[
		"bitcheck", // also "globalband" (GameScript.cpp:160 alias)
		(sender, trigger, { variables }) => {
			const value = variables.checkVariable(sender, trigger.string0Parameter, "");
			return value !== null && value & trigger.int0Parameter ? 1 : 0;
		},
		TF_MERGESTRINGS,
	],
	[
		"bitcheckexact",
		(sender, trigger, { variables }) => {
			const value = variables.checkVariable(sender, trigger.string0Parameter, "");
			if (value === null) return 0;
			// Triggers.cpp — ieDword unsigned compare; bit 31 must match under >>> 0
			const tmp = trigger.int0Parameter >>> 0;
			return (value & tmp) >>> 0 === tmp ? 1 : 0;
		},
		TF_MERGESTRINGS,
	],
	[
		"bitglobal",
		(sender, trigger, { variables }) => {
			let value = variables.checkVariable(sender, trigger.string0Parameter, "");
			if (value === null) return 0;
			const mod = setBits(value, trigger.int0Parameter, trigger.int1Parameter);
			if (mod !== null) value = mod;
			return value !== 0 ? 1 : 0;
		},
		TF_MERGESTRINGS,
	],
	[
		"globalorglobal",
		(sender, trigger, { variables }) => {
			const v1 = variables.checkVariable(sender, trigger.string0Parameter, "");
			if (v1 === null) return 0;
			if (v1) return 1;
			const v2 = variables.checkVariable(sender, trigger.string1Parameter, "");
			return v2 !== null && v2 ? 1 : 0;
		},
		TF_MERGESTRINGS,
	],
	[
		"globalandglobal",
		(sender, trigger, { variables }) => {
			const v1 = variables.checkVariable(sender, trigger.string0Parameter, "");
			if (v1 === null || !v1) return 0;
			const v2 = variables.checkVariable(sender, trigger.string1Parameter, "");
			return v2 !== null && v2 ? 1 : 0;
		},
		TF_MERGESTRINGS,
	],
	[
		"globalbandglobal",
		(sender, trigger, { variables }) => {
			const v1 = variables.checkVariable(sender, trigger.string0Parameter, "");
			if (v1 === null) return 0;
			const v2 = variables.checkVariable(sender, trigger.string1Parameter, "");
			return v2 !== null && (v1 & v2) !== 0 ? 1 : 0;
		},
		TF_MERGESTRINGS,
	],
	[
		"globalbandglobalexact",
		(sender, trigger, { variables }) => {
			const v1 = variables.checkVariable(sender, trigger.string0Parameter, "");
			if (v1 === null) return 0;
			const v2 = variables.checkVariable(sender, trigger.string1Parameter, "");
			// unsigned ieDword compare — bit 31 must match under >>> 0
			return v2 !== null && (v1 & v2) >>> 0 === v2 >>> 0 ? 1 : 0;
		},
		TF_MERGESTRINGS,
	],
	[
		"globalbitglobal",
		(sender, trigger, { variables }) => {
			let v1 = variables.checkVariable(sender, trigger.string0Parameter, "");
			if (v1 === null) return 0;
			const v2 = variables.checkVariable(sender, trigger.string1Parameter, "");
			if (v2 === null) return 0;
			const mod = setBits(v1, v2, trigger.int1Parameter);
			if (mod !== null) v1 = mod;
			return v1 !== 0 ? 1 : 0;
		},
		TF_MERGESTRINGS,
	],
	[
		"triggersetglobal", // iwd2, never used (Triggers.cpp:608–613)
		(sender, trigger, { variables }) => {
			variables.setVariable(sender, trigger.string0Parameter, trigger.int0Parameter);
			return 1;
		},
		0,
	],
	[
		"xor",
		(sender, trigger, { variables }) => {
			const value = variables.checkVariable(sender, trigger.string0Parameter, "");
			return value !== null && (value ^ trigger.int0Parameter) !== 0 ? 1 : 0;
		},
		TF_MERGESTRINGS,
	],
];
// "globalband" is an alias of BitCheck (GameScript.cpp:160).
variableTriggerLinks.push([
	"globalband",
	variableTriggerLinks.find(([n]) => n === "bitcheck")[1],
	TF_MERGESTRINGS,
]);
