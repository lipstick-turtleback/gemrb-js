// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Compressor.h
// Purpose: Compressor declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Compressor.h (round 379, wave 8).
//
// Abstract compression plugin (the ZLibManager replacement fulfills it via the
// platform compression adapters). Decompress takes an optional size guess.

import { Plugin } from "./Plugin.js";

/** Compressor (Compressor.h:14–20). */
export class Compressor extends Plugin {
	/** Decompress (Compressor.h:17) — source→dest, optional size guess. */
	decompress(_dest, _source, _sizeGuess = 0) {
		throw new Error("Compressor.decompress is abstract — a concrete plugin must override it");
	}

	/** Compress (Compressor.h:19) — source→dest. */
	compress(_dest, _source) {
		throw new Error("Compressor.compress is abstract — a concrete plugin must override it");
	}
}
