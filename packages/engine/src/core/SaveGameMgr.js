// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/SaveGameMgr.h
// Purpose: SaveGameMgr declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/SaveGameMgr.h (round 378, wave 8).
//
// Abstract loader for save games (the GAM importer fulfills it). LoadGame
// takes a fresh Game and a version override defaulting to GAMVersion::GemRB.

import { ImporterBase } from "@gemrb-js/formats/core/ResourceMgr.js";
import { GAMVersion } from "./versions.js";

/** SaveGameMgr (SaveGameMgr.h:12–18). */
export class SaveGameMgr extends ImporterBase {
	/** LoadGame (SaveGameMgr.h:14) — populate newGame from a stored save.
	 * The verOverride default is GAMVersion::GemRB; JS binds defaults to the
	 * concrete override, so a real loader re-declares it (C++ binds it here). */
	loadGame(_newGame, _verOverride = GAMVersion.GemRB) {
		throw new Error("SaveGameMgr.loadGame is abstract — a concrete importer must override it");
	}

	/** GetStoredFileSize (SaveGameMgr.h:16) — serialized save size. */
	getStoredFileSize(_game) {
		throw new Error(
			"SaveGameMgr.getStoredFileSize is abstract — a concrete importer must override it",
		);
	}

	/** PutGame (SaveGameMgr.h:17) — write a save to a stream. */
	putGame(_stream, _game) {
		throw new Error("SaveGameMgr.putGame is abstract — a concrete importer must override it");
	}
}
