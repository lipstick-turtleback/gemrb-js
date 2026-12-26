// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ImageFactory.cpp core/ImageFactory.h
// Purpose: ImageFactory implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/ImageFactory.h + ImageFactory.cpp
// (round 379, wave 8).
//
// A FactoryObject wrapping a decoded bitmap (Sprite2D). The constructor tags
// it IE_BMP_CLASS_ID (ImageFactory.cpp:12); GetSprite2D is a bare getter. The
// sprite is an opaque decoded-image object here (the raster lives host-side).

import { SClassID } from "../includes/SClassID.js";
import { FactoryObject } from "./FactoryObject.js";

/** ImageFactory (ImageFactory.h:15–23). */
export class ImageFactory extends FactoryObject {
	constructor(resref, bitmap) {
		super(resref, SClassID.IE_BMP_CLASS_ID); // ImageFactory.cpp:12
		this.bitmap = bitmap; // ImageFactory.h:17
	}

	/** GetSprite2D (ImageFactory.h:22). */
	getSprite2D() {
		return this.bitmap;
	}
}
