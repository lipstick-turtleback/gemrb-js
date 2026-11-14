// GemRB port metadata (generated)
// Upstream: core/Scriptable/Selectable.cpp core/Scriptable/Selectable.h
// Purpose: Selectable implementation for world entities and their state.
// Readiness: 100% (verified)
// Priority: wave 2
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Scriptable/Selectable.h + Selectable.cpp
// (round 322, wave 2). The selection/ground-circle layer between Scriptable
// and Movable. DrawCircle is host presentation (omitted); the hit-test and
// selection law are ported.
// SPDX-License-Identifier: GPL-2.0-or-later

import { SEARCHMAP_TILE_HEIGHT, SEARCHMAP_TILE_WIDTH } from "../Region.js";
import { Color, ColorBlack } from "../RGBAColor.js";
import { Scriptable } from "./Scriptable.js";

export class Selectable extends Scriptable {
	constructor(type, services = {}) {
		super(type, services);
		this.Selected = 0; // 0x80 = unselectable
		this.Over = false;
		this.selectedColor = ColorBlack;
		this.overColor = ColorBlack;
		this.circleBitmap = [null, null];
		this.circleSize = 0;
		this.sizeFactor = 1.0;
	}

	/** SetBBox (Selectable.cpp:12–15). */
	setBBox(newBBox) {
		this.BBox = newBBox;
	}

	/** CircleSize2Radius (Selectable.cpp:18–25) — ×4/×3 pixel radii note. */
	static circleSize2Radius(circleSize) {
		let adjustedSize = (circleSize - 1) * 4;
		if (adjustedSize < 4) adjustedSize = 3;
		return adjustedSize;
	}
	circleSize2Radius() {
		return Selectable.circleSize2Radius(this.circleSize);
	}

	/** IsOver (Selectable.cpp:64–72) — from the searchmap footprint center. */
	isOver(P, centerPos) {
		const center = centerPos ?? this.SMPos.toNavmapCenter();
		return Selectable.isOverCircle(P, center, this.circleSize);
	}

	/** IsOverCircle (Selectable.cpp:74–84). */
	static isOverCircle(P, centerPos, csize) {
		if (csize < 2) {
			const dx = P.x - centerPos.x;
			const dy = P.y - centerPos.y;
			if (dx <= -SEARCHMAP_TILE_WIDTH / 2 || dx > SEARCHMAP_TILE_WIDTH / 2) return false;
			if (dy <= -SEARCHMAP_TILE_HEIGHT / 2 || dy > SEARCHMAP_TILE_HEIGHT / 2) return false;
			return true;
		}
		return P.isWithinEllipse(csize - 1, centerPos);
	}

	/** IsSelected (Selectable.cpp:86–89). */
	isSelected() {
		return this.Selected === 1;
	}

	setOver(over) {
		this.Over = over;
	}

	/** Select (Selectable.cpp:98–103) — 0x80 unselectable guard. */
	select(value) {
		if (this.Selected !== 0x80 || value !== 1) {
			this.Selected = value;
		}
	}

	/** SetCircle (Selectable.cpp:105–115). */
	setCircle(circlesize, factor, color, normalCircle = null, selectedCircle = null) {
		this.circleSize = circlesize;
		this.sizeFactor = factor;
		this.selectedColor = color;
		this.overColor = new Color(color.r >> 1, color.g >> 1, color.b >> 1, color.a);
		this.circleBitmap[0] = normalCircle;
		this.circleBitmap[1] = selectedCircle;
	}
}
