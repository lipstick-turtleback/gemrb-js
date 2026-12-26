// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Tile.h
// Purpose: Tile declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Tile.h (round 386, wave 6).
//
// A map tile holding up to two animations (base terrain + an alternate, e.g.
// an open/closed door). GetAnimation() returns the tileIndex-selected
// animation, falling back to slot 0; the indexed overload returns a specific
// slot. tileIndex selects the active slot; om is the overlay mask.

/** Tile (Tile.h:23–56). */
export class Tile {
	constructor(a1, a2 = null) {
		this.anim = [a1, a2]; // Tile.h:51 (unique_ptr<Animation>[2])
		this.tileIndex = 0; // Tile.h:47
		this.om = 0; // Tile.h:48
	}

	/** GetAnimation (Tile.h:41–51) — the no-arg fallback and the indexed
	 * overload collapse to one method (idx omitted → tileIndex selection). */
	getAnimation(idx) {
		if (idx === undefined) {
			return this.anim[this.tileIndex] ?? this.anim[0];
		}
		return this.anim[idx];
	}
}
