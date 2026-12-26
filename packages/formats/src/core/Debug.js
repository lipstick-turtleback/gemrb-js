// GemRB port metadata (generated)
// Upstream: core/Debug.cpp core/Debug.h
// Purpose: Debug implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Debug.h + core/Debug.cpp (round 309, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The static DebugModes word (Debug.cpp:12) becomes module state; the
// DebugMode enum is a frozen numeric map (JS bitwise ops are the EnumFlags.h
// template machinery's direct equivalent — that header is `replaced`).

import { BitOp, setBits } from "./globals.js";

/** DebugMode (Debug.h:14–28). */
export const DebugMode = Object.freeze({
	NONE: 0,
	REFERENCE: 1, // unused
	CUTSCENE: 2,
	VARIABLES: 4,
	ACTIONS: 8,
	TRIGGERS: 16,
	VIEWS: 32,
	WINDOWS: 64,
	FONTS: 128,
	TEXT: 256,
	PATHFINDER: 512,
	PROJECTILES: 1024,
});

let debugModes = DebugMode.NONE;

/** InDebugMode (Debug.cpp:14–17) — any of the masked bits set. */
export function inDebugMode(mode) {
	return (debugModes & mode) !== DebugMode.NONE;
}

/**
 * SetDebugMode (Debug.cpp:19–22) — returns true on a valid op (upstream
 * SetBits bool); the module word is updated in place.
 */
export function setDebugMode(modes, op = BitOp.SET) {
	const next = setBits(debugModes, modes, op);
	if (next === null) return false;
	debugModes = next;
	return true;
}

/** Port accessor (no upstream getter; Debug.cpp:12 is file-static) — the raw bit word for host tooling. */
export function getDebugModes() {
	return debugModes;
}
