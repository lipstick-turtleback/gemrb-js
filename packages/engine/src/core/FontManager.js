// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/FontManager.cpp core/FontManager.h
// Purpose: FontManager implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/FontManager.h + FontManager.cpp
// (round 380, wave 8).
//
// Base class for font plugins (the TTF/BAM-font importers). GetFont is abstract
// and takes a pixel size, a FontStyle and a background flag. The static ID is
// "FontMgr" (FontManager.cpp:9 — note the upstream spelling).

import { Resource } from "@gemrb-js/formats/core/Resource.js";
import { TypeID } from "@gemrb-js/formats/core/TypeID.js";

/** FontManager (FontManager.h:17–24). */
export class FontManager extends Resource {
	static ID = new TypeID("FontMgr"); // FontManager.cpp:9

	/** GetFont (FontManager.h:23). */
	getFont(_pxSize, _style, _background) {
		throw new Error("FontManager.getFont is abstract — a concrete importer must override it");
	}
}
