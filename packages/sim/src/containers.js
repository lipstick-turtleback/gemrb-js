// Ground containers mounted from ARE CONTAINER blocks. The law:
// Map::AddContainer (Map.cpp:3262–3275) stores every ARE container in the
// TileMap; TileMap::GetContainer (TileMap.cpp:175–197) is the hit-test.
// Piles (containerType == IE_CONTAINER_PILE, TileMap.h:16) use their bbox
// (AREImporter.cpp:755–766 gives piles an approximate one); everything else
// must have a polygon outline and uses point-in-polygon.
// SPDX-License-Identifier: GPL-2.0-or-later

/** TileMap.h:16 — IE_CONTAINER_PILE. Other GemRB types: 1 inventory, 2 dragon, 3 spellholding, 4 pile. */
export const IE_CONTAINER_PILE = 4;

// Container.h flag bits the viewer/menu cares about.
import { TYPE } from "./constants.js";

export const CONT_LOCKED = 1; // <<0
export const CONT_RESET = 8; // <<3 (GemRB never clears it for ARE containers in BG2)
export const CONT_DISABLED = 32 | 128; // <<5 | <<7 — container must not react (GameControl.cpp:1999)

/**
 * `gd::Rect::PointInside` (GDALib vendored header, not in the GemRB
 * checkout): half-open interval — the max edge itself is outside. GemRB
 * TileMap.cpp:181 tests exactly this for every container.
 */
export function inBBox(pos, bbox) {
	return pos.x >= bbox.x && pos.x < bbox.x + bbox.w && pos.y >= bbox.y && pos.y < bbox.y + bbox.h;
}

/** Even-odd raycast, same law as AreaMap.findTravelTarget (map.js). */
export function pointInPolygon(pos, polygon) {
	if (!polygon || polygon.length < 3) return false;
	let inside = false;
	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		const a = polygon[i];
		const b = polygon[j];
		if (a.y === b.y) continue;
		if (a.y > pos.y !== b.y > pos.y) {
			const xAt = ((pos.y - a.y) * (b.x - a.x)) / (b.y - a.y) + a.x;
			if (pos.x < xAt) inside = !inside;
		}
	}
	return inside;
}

/**
 * One ARE CONTAINER block. Container.cpp:16–27 makes the inventory a HEAP
 * (pile) or INVENTORY — we store the flat resolved item list either way;
 * stack moves to/from the PC go through inventory.js (whole-entry moves;
 * GUI partial-stack merging remains unported).
 */
export class GroundContainer {
	constructor({ block, items, globalId = 0 }) {
		/** Scriptable::Type = ST_CONTAINER (TileMap::AddContainer makes a Container, Map.cpp:3262). */
		this.type = TYPE.CONTAINER;
		/** ARE block type — 4 is a ground pile (TileMap.h:16). */
		this.containerType = block.type;
		this.globalId = globalId;
		this.name = block.name;
		/** Map::AddContainer Map.cpp:3266 `c->SetScriptName(Name)` — the ARE record's raw name is the scripting name; MakeVariable (ie_types.h:198–209) skips whitespace, truncates to 32 bytes, PRESERVES case. */
		this.scriptName = (block.name ?? "").replace(/\s/g, "").slice(0, 32);
		this.pos = block.pos;
		/** Map.cpp:3268–3271: outlined containers carry their own bbox; piles got the approximate one in core/are.js. */
		this.bbox = block.bbox;
		/** null polygon = pile (no outline, AREImporter.cpp:755). */
		this.polygon = block.polygon;
		this.flags = block.flags;
		this.lockDifficulty = block.lockDifficulty;
		this.trapDetectionDifficulty = block.trapDetectionDifficulty;
		this.trapRemovalDifficulty = block.trapRemovalDifficulty;
		this.trapped = block.trapped;
		this.trapDetected = block.trapDetected;
		this.launchPos = block.launchPos;
		this.script = block.script;
		this.keyResRef = block.keyResRef;
		this.openFailureText = block.openFailureText;
		/** Resolved ITM resrefs + charges, random treasure already rolled (Interface.cpp:3407 at AREImporter.cpp:790). */
		this.items = items ?? [];
		/** Our state, not GemRB's: OpenContainer flips it; scripts may reset (CONT_RESET). */
		this.opened = false;
	}

	/** TileMap.cpp:175–197: piles test bbox, outlined containers test the outline. */
	contains(pos) {
		if (this.containerType === IE_CONTAINER_PILE) {
			return inBBox(pos, this.bbox);
		}
		// TileMap.cpp:187 tests bbox first, then outline->PointIn; a polygon
		// is contained in its own bbox, so the polygon test alone is the law.
		return pointInPolygon(pos, this.polygon);
	}

	/** Container.h:43 — `Flags & CONT_LOCKED` inline. */
	isLocked() {
		return (this.flags & CONT_LOCKED) !== 0;
	}

	/** Scriptable::Pos views — the attack/BashDoor laws read x/y (GSUtils.cpp:1582, Actions.cpp:6623). */
	get x() {
		return this.pos.x;
	}
	get y() {
		return this.pos.y;
	}

	get locked() {
		return (this.flags & CONT_LOCKED) !== 0;
	}

	get disabled() {
		// GameControl.cpp:1999: a disabled container does not react at all.
		return (this.flags & CONT_DISABLED) !== 0;
	}

	get isEmpty() {
		return this.items.length === 0;
	}
}

/**
 * TileMap::GetContainer (TileMap.cpp:175–197), verbatim law:
 * iterate in mount (insertion) order; with type == -1 empty piles are
 * invisible; otherwise only containers of exactly that type. Piles hit-test
 * their bbox, everything else its polygon.
 * @param {GroundContainer[]} containers
 * @param {{x: number, y: number}} pos
 * @param {number} [type] -1 = any (empty piles skipped)
 * @returns {GroundContainer|null}
 */
export function containerAt(containers, pos, type = -1) {
	for (const c of containers) {
		if (type === -1) {
			if (c.containerType === IE_CONTAINER_PILE && c.isEmpty) continue;
		} else if (c.containerType !== type) {
			continue;
		}
		if (c.contains(pos)) return c;
	}
	return null;
}
