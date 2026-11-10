// Area-entry placement law: Map::MoveToNewArea, core/Map.cpp:258–338.
// Traveling in lands the party on the destination ARE *Entrance* record
// named by the source travel region / door (Map.cpp:285–290; AREEntrances
// are parsed in core/formats are.js as AREImporter.cpp:1567). A name that
// does not resolve logs an error and falls through to the direction-flag
// branch (Map.cpp:292–313), which picks an edge or the center of the map.
// No name and no direction is the combination GemRB marks "crashes in
// original engine" (Map.cpp:314–321): we log a WARNING and place at the
// far corner like GemRB does.
// NOTE: ARE *spawn points* (AREImporter.cpp:996) are monster spawners —
// (name, position, creature resrefs, frequency) — not party entrances.
// SPDX-License-Identifier: GPL-2.0-or-later

import { mainLogger } from "@grb/core";

/** Default sink for the `log` seam: mainLogger with "Entrance" as owner. */
function defaultLog(level, fmt, ...args) {
	if (level === "ERROR") mainLogger.error("Entrance", fmt, ...args);
	else if (level === "WARNING") mainLogger.warning("Entrance", fmt, ...args);
	else mainLogger.message("Entrance", fmt, ...args);
}

/** ADIRF_* travel direction flags — Map.h:105–109. */
export const ADIRF = Object.freeze({
	NORTH: 0x01,
	EAST: 0x02,
	SOUTH: 0x04,
	WEST: 0x08,
	CENTER: 0x10, // GemRB extension, not in the original engine (Map.h:109)
});

/** 16-point compass — Orientation.h:16–45: S=0, W=4, N=8, E=12 clockwise.
 * Canonical home is orientation.js (single law); re-exported here for the
 * entrance placement callers. */
import { clampOrientation, ORIENT } from "./orientation.js";

export { ORIENT };

// Map.cpp:323–326: "testing in candlekeep shows that actors are offset
// from the entrance position" — north-facing entrances land 2 tiles west,
// south-facing 2 tiles east (tile = 16 px here = GemRB's 2*16).
const ENTRANCE_X_OFFSET_PX = 2 * 16;

/** Game::InitActorPos (Game.cpp:393–431). START names the rows, and the
 * zero-based party slot selects the column in STARTPOS. Missing data
 * leaves the viewer to choose its preview placement. */
export function resolveCampaignStart(start, startPos, startAre, partySlot = 0) {
	if (!start || !startPos || !startAre) return null;
	const mode = "NORMAL";
	const area = startAre.getRow(start.getField(mode, "AREA"))?.[0];
	const coordinate = (column) =>
		Number.parseInt(startPos.getRow(start.getField(mode, column))?.[partySlot], 10);
	const x = coordinate("XPOS");
	const y = coordinate("YPOS");
	if (!area || area === "*" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
	return { area, pos: { x, y }, face: clampOrientation(coordinate("ROT") || 0) };
}

/**
 * Resolve where an actor materializes when entering `map` (law:
 * MoveToNewArea, Map.cpp:258–338).
 * @param {{ id?: string, entrances: { name: string, pos: {x:number,y:number}, face: number }[] }} map
 * @param {{ entranceName?: string, entrance?: {name:string,pos:{x:number,y:number},face:number}|null, direction?: number, widthPx: number, heightPx: number, log?: (level: string, msg: string, ...args: any[]) => void }} opts
 *   widthPx/heightPx are the area's pixel size — GemRB derives the edge
 *   spawns from TMap cell counts (`XCellCount * 64` = full width, cells
 *   64 px), the host passes the background bitmap size directly.
 * @returns {{ pos: {x:number,y:number}, face: number }} face = -1 keeps
 *   the actor's current facing (GemRB passes face -1 to LeaveArea,
 *   Map.cpp:296).
 */
export function resolveEntrancePlacement(map, opts) {
	const {
		entranceName = "",
		entrance = null,
		direction = 0,
		widthPx,
		heightPx,
		log = defaultLog,
	} = opts;
	const name = String(entranceName ?? "").trim();
	let ent = null;
	if (name !== "") {
		ent = map.entrances.find((e) => String(e.name ?? "").trim() === name) ?? null;
		if (!ent) {
			// Map.cpp:288 — invalid name does not abort, it falls through.
			log?.("ERROR", "Invalid entrance '{}' for area {}", name, map.id ?? "?");
		}
	}
	// Deviation — first-boot spawn anchor. GemRB restores the party position
	// from the GAM (fresh games start via GUIScripts/bg2/Start.py at authored
	// points); we boot an area straight from its ARE with no GAM, so the host
	// passes the first ARE entrance as a placement anchor. The entrance
	// geometry/offset law below is identical.
	ent ??= entrance ?? null;
	if (ent) {
		const face = ent.face ?? 0;
		let x = ent.pos.x;
		// Map.cpp:323–330: due west and due east keep the entrance's x.
		if (face > ORIENT.W && face < ORIENT.E) {
			x -= ENTRANCE_X_OFFSET_PX;
		} else if (face < ORIENT.W || face > ORIENT.E) {
			x += ENTRANCE_X_OFFSET_PX;
		}
		return { pos: { x, y: ent.pos.y }, face };
	}
	// Direction-flag branch, Map.cpp:296–313 (GemRB tries north first;
	// the comment notes the original order differs "but it doesn't seem
	// to matter").
	if (direction & ADIRF.NORTH) return { pos: { x: widthPx / 2, y: 64 }, face: -1 };
	if (direction & ADIRF.EAST) return { pos: { x: widthPx, y: heightPx / 2 }, face: -1 };
	if (direction & ADIRF.SOUTH) return { pos: { x: widthPx / 2, y: heightPx - 64 }, face: -1 };
	if (direction & ADIRF.WEST) return { pos: { x: 0, y: heightPx / 2 }, face: -1 };
	if (direction & ADIRF.CENTER) return { pos: { x: widthPx / 2, y: heightPx / 2 }, face: -1 };
	// Map.cpp:314–321 — GemRB: "crashes in original engine" + WARNING.
	log?.(
		"WARNING",
		"WARNING!!! EntryPoint '{}' does not exist and direction {} is invalid",
		name || "(none)",
		direction,
	);
	return { pos: { x: widthPx, y: heightPx }, face: -1 };
}

/**
 * Deviation — snap the landing point to the nearest passable searchmap
 * cell. `Map::MoveToNewArea` just `SetPos` (`Map.cpp:312`): in the shipped
 * game every entrance and WMP point is authored on walkable ground. Our
 * emulated `ADIRF.CENTER` first-load spawn (and demo-trimmed terrain) can
 * land on impassable ground, and `packages/sim/src/pathfinder.js`
 * `cellBlocked` then refuses every path from the PC — the actor is stuck.
 * Spiral outward in cell steps until `SearchMap.isBlocked` (Map::IsBlocked)
 * says free; log when we moved the actor.
 * @param {{ searchmap?: { isBlocked(x:number,y:number,o:{allowActors:boolean}):boolean, cellFromPixels(x:number,y:number):{cx:number,cy:number}, cellCenter(cx:number,cy:number):{x:number,y:number}, inBounds(cx:number,cy:number):boolean } }} map
 * @param {{x:number,y:number}} pos placement point, map px
 * @param {(level:string,msg:string,...args:any[])=>void} [log]
 * @param {{ allowActors?: boolean }} [options] false for successive party arrivals
 * @returns {{x:number,y:number}} pos, or the center of the nearest free cell
 */
export function snapToWalkable(map, pos, log = defaultLog, { allowActors = true } = {}) {
	const sm = map?.searchmap;
	if (!sm) return pos;
	const options = { allowActors };
	const { cx, cy } = sm.cellFromPixels(pos.x, pos.y);
	if (sm.inBounds(cx, cy) && !sm.isBlocked(pos.x, pos.y, options)) return pos;
	// Chebyshev spiral, generous radius (64 cells ≈ one screen).
	const R = 64;
	for (let r = 1; r <= R; r++) {
		for (let dy = -r; dy <= r; dy++) {
			for (let dx = -r; dx <= r; dx++) {
				if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; // ring only
				const x = cx + dx;
				const y = cy + dy;
				if (!sm.inBounds(x, y)) continue;
				const c = sm.cellCenter(x, y);
				if (!sm.isBlocked(c.x, c.y, options)) {
					log?.(
						"WARNING",
						"snapToWalkable: entry point ({}, {}) is impassable, snapped to ({}, {})",
						pos.x,
						pos.y,
						c.x,
						c.y,
					);
					return c;
				}
			}
		}
	}
	log?.("WARNING", "snapToWalkable: no passable cell within {} cells of ({}, {})", R, pos.x, pos.y);
	return pos;
}
