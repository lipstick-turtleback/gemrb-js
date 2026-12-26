// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ArchiveImporter.h
// Purpose: ArchiveImporter declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/ArchiveImporter.h (round 379, wave 8).
//
// Abstract archive plugin (the BIF/SAV/CBF importers fulfill it). Save-game
// decompression rides a SaveGameAREExtractor for the retained ARE entries.

import { Plugin } from "@gemrb-js/formats/core/Plugin.js";

/** ArchiveImporter (ArchiveImporter.h:15–22). */
export class ArchiveImporter extends Plugin {
	/** CreateArchive (ArchiveImporter.h:17). */
	createArchive(_stream) {
		throw new Error(
			"ArchiveImporter.createArchive is abstract — a concrete importer must override it",
		);
	}

	/** DecompressSaveGame (ArchiveImporter.h:19) — a .sav, similar to CBF. */
	decompressSaveGame(_compressed, _extractor) {
		throw new Error(
			"ArchiveImporter.decompressSaveGame is abstract — a concrete importer must override it",
		);
	}

	/** AddToSaveGame (ArchiveImporter.h:20). */
	addToSaveGame(_str, _uncompressed) {
		throw new Error(
			"ArchiveImporter.addToSaveGame is abstract — a concrete importer must override it",
		);
	}

	/** AddToSaveGameCompressed (ArchiveImporter.h:21). */
	addToSaveGameCompressed(_str, _compressed) {
		throw new Error(
			"ArchiveImporter.addToSaveGameCompressed is abstract — a concrete importer must override it",
		);
	}
}
