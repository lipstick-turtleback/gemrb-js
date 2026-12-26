// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ImageMgr.cpp core/ImageMgr.h
// Purpose: ImageMgr implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/ImageMgr.h + ImageMgr.cpp (round 380, wave 8).
//
// Base class for image plugins (the BMP/MOS/TIS/PNG importers fulfill it).
// GetSprite2D is abstract (the Region overload collapses to an optional
// argument); GetPalette has a concrete default of -1 (no palette);
// GetImageFactory wraps the decoded sprite in an ImageFactory.

import { ImageFactory } from "./ImageFactory.js";
import { Size } from "./Region.js";
import { Resource } from "./Resource.js";
import { TypeID } from "./TypeID.js";

/** ImageMgr (ImageMgr.h:20–50). */
export class ImageMgr extends Resource {
	static ID = new TypeID("ImageMgr"); // ImageMgr.cpp:11

	constructor(services = {}) {
		super(services);
		this.size = new Size(); // ImageMgr.h:49 (protected Size)
	}

	/** GetSprite2D (ImageMgr.h:26–28) — full image, or a sub-region. */
	getSprite2D(_region) {
		throw new Error("ImageMgr.getSprite2D is abstract — a concrete importer must override it");
	}

	/** GetPalette (ImageMgr.cpp:13–16) — default: no palette (-1). */
	getPalette(_colors, _pal) {
		return -1;
	}

	/** GetSize (ImageMgr.h:39). */
	getSize() {
		return this.size;
	}

	/** GetImageFactory (ImageMgr.cpp:18–21). */
	getImageFactory(ref) {
		return new ImageFactory(ref, this.getSprite2D());
	}
}
