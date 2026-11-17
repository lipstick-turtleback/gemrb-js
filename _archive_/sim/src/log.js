// Shared logging helpers for the sim — the "anything that changes world
// state says so" layer. GemRB logs through the global Log(level, owner, …)
// from every subsystem (e.g. Actor.cpp:4604 COMBAT damage lines); we mirror
// that with level-mapped helpers so a run can be traced without touching
// game logic.
//
// Level law (Logger.h:27–36, higher = chattier; the sink shows a line when
// level >= its threshold, Logging.cpp:80):
//   DEBUG   — every routine world-state mutation: walking, pathfinding,
//             stat/effect/item/script bookkeeping. The default "anything
//             that can change the world" tier.
//   COMBAT  — the combat math a player cares about: hits, misses, damage,
//             death (GemRB's own choice, e.g. Actor.cpp:4604).
//   MESSAGE — rare, important world events worth reading at the default
//             level: conversations opening/closing, area transitions,
//             day/night changes, journal entries.
//   WARNING — a rule refused or degraded a request (missing resource,
//             rejected destination): the world did NOT change as asked.
// ERROR/FATAL are used directly through mainLogger where a call genuinely
// fails.
//
// dbg() additionally gates argument evaluation (describeActor etc.) behind
// DEBUG; the plain wrappers only wrap cheap primitives.
// SPDX-License-Identifier: GPL-2.0-or-later

import { LOG_LEVEL, mainLogger } from "@grb/core";

/** True when DEBUG lines will be emitted — guard expensive argument building. */
export function dbgEnabled() {
	return mainLogger.getLevel() >= LOG_LEVEL.DEBUG;
}

/** DEBUG tier, lazily evaluated — safe for per-tick hot paths. */
export function dbg(owner, fmt, ...args) {
	if (mainLogger.getLevel() >= LOG_LEVEL.DEBUG) mainLogger.debug(owner, fmt, ...args);
}

/** MESSAGE tier — important world events; pass only cheap args. */
export function info(owner, fmt, ...args) {
	mainLogger.message(owner, fmt, ...args);
}

/** COMBAT tier — hits/damage/death (GemRB COMBAT level). */
export function combat(owner, fmt, ...args) {
	mainLogger.combat(owner, fmt, ...args);
}

/** WARNING tier — refused/degraded requests. */
export function warn(owner, fmt, ...args) {
	mainLogger.warning(owner, fmt, ...args);
}
