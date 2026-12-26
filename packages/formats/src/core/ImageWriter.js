// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ImageWriter.h
// Purpose: ImageWriter declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/ImageWriter.h (round 379, wave 8).
//
// Abstract image-writing plugin (the BMPWriter replacement). PutImage writes a
// Sprite2D to a stream and frees it (JS garbage-collects the sprite).

import { Plugin } from "./Plugin.js";

/** ImageWriter (ImageWriter.h:15–19). */
export class ImageWriter extends Plugin {
	/** PutImage (ImageWriter.h:18) — write a sprite to a stream. */
	putImage(_output, _sprite) {
		throw new Error("ImageWriter.putImage is abstract — a concrete plugin must override it");
	}
}
