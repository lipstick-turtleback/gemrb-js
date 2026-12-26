// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/NullSource/NullSource.cpp plugins/NullSource/NullSource.h
// Purpose: NullSource implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { ResourceSource } from "@gemrb-js/formats/core/ResourceSource.js";

/**
 * NullSource (NullSource.cpp:12–36) — a source that never has anything. With `GameType=auto` it
 * holds the place of the per-game sets (Interface.cpp:343–344, :396–397) until the type is known.
 */
export class NullSource extends ResourceSource {
	/** NullSource.cpp:12–16: only the description is kept; opening always succeeds. */
	open(_path, description = "") {
		this.description = description;
		return true;
	}

	hasResource() {
		return false;
	}

	getResource() {
		return null;
	}
}
