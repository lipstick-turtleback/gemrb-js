// GemRB port metadata (generated)
// Upstream: core/GameScript/GameScript.h
// Purpose: ScriptDebugLog — the DebugMode-gated DEBUG channel shared by the script engine and Scriptable; a leaf module because…
// Readiness: 92% (partial)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// ScriptDebugLog (GameScript.h:343–349) — the DEBUG channel a DebugMode bit gates.
//
// Lives in its own leaf module rather than in `GameScript.js`: `Scriptable` needs
// it (`Scriptable::SetLastTrigger`'s TRIGGERS line, Scriptable.cpp:654), and
// `GameScript.js` reaches `Scriptable` for `IF` (`GameScript.js:26`), so importing
// the class module from `Scriptable` closes a cycle that leaves `Selectable`
// uninitialized at module-eval time. `GameScript.js` re-exports this, so every
// existing importer is unchanged.
// SPDX-License-Identifier: GPL-2.0-or-later

import { inDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";

/** ScriptDebugLog (GameScript.h:343–349) — a DEBUG "GameScript" line gated by a DebugMode bit. */
export function scriptDebugLog(bit, message, ...args) {
	if (!inDebugMode(bit)) return;
	Log(LogLevel.DEBUG, "GameScript", message, ...args);
}
