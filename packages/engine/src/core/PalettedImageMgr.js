// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/PalettedImageMgr.cpp core/PalettedImageMgr.h
// Purpose: PalettedImageMgr implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/PalettedImageMgr.h + PalettedImageMgr.cpp
// (round 380, wave 8).
//
// Base class for false-color image plugins (the BAM/PLT importers): the sprite
// is combined with palette data to produce a real image. GetSprite2D takes a
// palette type and an 8-entry palette-index array.

import { Resource } from "@gemrb-js/formats/core/Resource.js";
import { TypeID } from "@gemrb-js/formats/core/TypeID.js";

/** PalettedImageMgr (PalettedImageMgr.h:19–31). */
export class PalettedImageMgr extends Resource {
	static ID = new TypeID("PalettedImageMgr"); // PalettedImageMgr.cpp:9

	/** GetSprite2D (PalettedImageMgr.h:30) — colored with the given palettes. */
	getSprite2D(_type, _paletteIndex) {
		throw new Error(
			"PalettedImageMgr.getSprite2D is abstract — a concrete importer must override it",
		);
	}
}
