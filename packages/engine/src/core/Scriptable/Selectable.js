// GemRB port metadata (generated)
// Upstream: core/Scriptable/Selectable.cpp core/Scriptable/Selectable.h
// Purpose: Selectable implementation for world entities and their state.
// Readiness: 100% (verified)
// Priority: wave 2
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Scriptable/Selectable.h + Selectable.cpp
// (round 322, wave 2). The selection/ground-circle layer between Scriptable
// and Movable. drawCircle (Selectable.cpp:32) composes the circle through the video seam; the hit-test and
// selection law are ported.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	Point,
	Region,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
} from "@gemrb-js/formats/core/Region.js";
import {
	Color,
	ColorBlack,
	ColorBlue,
	ColorGreen,
	ColorRed,
} from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { globalColorCycle } from "../GUI/GUIAnimation.js";
import { VideoDriver } from "../Video/Video.js";
import { Scriptable } from "./Scriptable.js";

export class Selectable extends Scriptable {
	constructor(type, services = {}) {
		super(type, services);
		this.Selected = 0; // 0x80 = unselectable
		this.circleEllipse = 0; // Port addition (CIRCLE-1)
		this.Over = false;
		this.selectedColor = ColorBlack;
		this.overColor = ColorBlack;
		this.circleBitmap = [null, null];
		this.circleSize = 0;
		this.sizeFactor = 1.0;
		this.dimUnselected = false; // the circle has a color of its own (DEADOPT-1)
	}

	/** SetBBox (Selectable.cpp:12–15). */
	setBBox(newBBox) {
		this.BBox = newBBox;
	}

	/** CircleSize2Radius (Selectable.cpp:27–34) — ×4/×3 pixel radii note. */
	static circleSize2Radius(circleSize) {
		let adjustedSize = (circleSize - 1) * 4;
		if (adjustedSize < 4) adjustedSize = 3;
		return adjustedSize;
	}
	circleSize2Radius() {
		return Selectable.circleSize2Radius(this.circleSize);
	}

	/** Port addition (CIRCLE-1): the radius to draw; the animation's file knows it to the pixel, 4 of them for each step. */
	circleRadius() {
		return this.circleEllipse ? this.circleEllipse / 4 : this.circleSize2Radius();
	}

	/** IsOver (Selectable.cpp:69–77) — from the searchmap footprint center. */
	isOver(P, centerPos) {
		const center = centerPos ?? this.SMPos.toNavmapCenter();
		return Selectable.isOverCircle(P, center, this.circleSize);
	}

	/** IsOverCircle (Selectable.cpp:74–84). */
	static isOverCircle(P, centerPos, csize) {
		if (csize < 2) {
			const dx = P.x - centerPos.x;
			const dy = P.y - centerPos.y;
			// exactly the tile it stands on (upstream 2035b3004, 583b63806; TILEEDGE-1)
			if (dx < -SEARCHMAP_TILE_WIDTH / 2 || dx >= SEARCHMAP_TILE_WIDTH / 2) return false;
			if (dy < -SEARCHMAP_TILE_HEIGHT / 2 || dy >= SEARCHMAP_TILE_HEIGHT / 2) return false;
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

	/**
	 * DrawCircle (Selectable.cpp:32–59): the ground circle at `Pos - p`, the selected BAM
	 * when one is loaded, else an ellipse of CircleSize2Radius × sizeFactor × (8, 6). Hovered
	 * circles blend the over and selected colours via GlobalColorCycle.Blend, whose step the
	 * game loop advances each frame (Interface.cpp:1061 → GUIAnimation.js); PCs dim their base
	 * EA colour.
	 */
	drawCircle(p) {
		if (this.circleSize <= 0) return;
		let col = this.selectedColor;
		let sprite = this.circleBitmap[0];
		if (this.Selected && !this.Over) {
			sprite = this.circleBitmap[1];
		} else if (this.Over) {
			col = globalColorCycle.blend(this.overColor, this.selectedColor); // :45
		} else if (this.isPC?.()) {
			// only dim base EA colors (:48 — Color::operator== includes alpha)
			if (
				this.dimUnselected ||
				col.equals(ColorGreen) ||
				col.equals(ColorBlue) ||
				col.equals(ColorRed)
			)
				col = this.overColor;
		}
		const vd = this.services?.videoDriver ?? VideoDriver;
		const at = new Point(this.Pos.x - p.x, this.Pos.y - p.y);
		if (sprite) {
			vd?.blitSprite(sprite, at, null, BlitFlags.NONE);
		} else {
			const baseSize = this.circleRadius() * this.sizeFactor;
			// Size(int, int) truncates toward zero (Selectable.cpp:55–56), not rounds
			const w = Math.trunc(baseSize * 8);
			const h = Math.trunc(baseSize * 6);
			vd?.drawEllipse(new Region(at.x - (w >> 1), at.y - (h >> 1), w, h), col, BlitFlags.NONE);
		}
	}

	/** SetCircle (Selectable.cpp:105–115). */
	setCircle(circlesize, factor, color, normalCircle = null, selectedCircle = null, ellipse = 0) {
		this.circleSize = circlesize;
		this.circleEllipse = ellipse;
		this.sizeFactor = factor;
		this.selectedColor = color;
		this.overColor = new Color(color.r >> 1, color.g >> 1, color.b >> 1, color.a);
		this.circleBitmap[0] = normalCircle;
		this.circleBitmap[1] = selectedCircle;
	}
}
