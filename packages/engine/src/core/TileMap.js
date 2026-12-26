// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/TileMap.cpp core/TileMap.h
// Purpose: TileMap implementation for core engine behavior.
// Readiness: 100% (ported)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// TileMap.cpp entity registries and InfoPoint lookup. Tile overlays are separate.

import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { resRefEquals, variableEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Size } from "@gemrb-js/formats/core/Region.js";
import { roll } from "@gemrb-js/formats/core/RNG.js";
import { ScriptableType, squaredDistance } from "./Core.js";
import { IE_CONTAINER_PILE } from "./Scriptable/Container.js";
import { Door } from "./Scriptable/Door.js";
import { InfoPoint } from "./Scriptable/InfoPoint.js";
import { IF, INFO_DOOR, PORTAL_CURSOR, TRAP } from "./Scriptable/Scriptable.js";
import { TileObject } from "./Scriptable/TileObject.js";

// ie_types.h:103: ieVariable is FixedSizeString<32, strnicmp> — named entity lookup
// compares without case (ie_types.js variableEquals).
const sameVariable = variableEquals;

export class TileMap {
	constructor({ doors = [], containers = [], XCellCount = 0, YCellCount = 0, services = {} } = {}) {
		this.XCellCount = XCellCount;
		this.YCellCount = YCellCount;
		this.doors = doors;
		this.containers = containers;
		this.infoPoints = [];
		this.overlays = []; // tile overlays (TileMap.cpp:125)
		this.rainOverlays = []; // rain overlays (TileMap.cpp:134)
		this.tiles = []; // tiled objects (TileMap.cpp:32)
		this.services = services; // core config/RNG seams used by cleanup and raw entity construction
	}

	getDoors() {
		return this.doors;
	}

	/** GetDoorCount (TileMap.h:41) — verified, unit-tested (batch288-tilemap-finish.test.js). */
	getDoorCount() {
		return this.doors.length;
	}

	/** AutoLockDoors (TileMap.cpp:113–122) — bg1 random door closing on rest. */
	autoLockDoors(svc = this.services) {
		if (typeof svc.hasFeature !== "function") {
			Log(LogLevel.WARNING, "TileMap", "AutoLockDoors requires the HasFeature seam");
			return;
		}
		if (!svc.hasFeature(GFFlags.RANDOM_BANTER_DIALOGS)) return;
		for (const door of this.doors) {
			if (door.cantAutoClose?.()) continue;
			if ((svc.roll ?? roll)(1, 2, -1)) continue; // just a guess
			door.setDoorOpen?.(false, false, 0);
		}
	}

	getContainers() {
		return this.containers;
	}

	/** GetContainerCount (TileMap.h:58) — verified, unit-tested (batch288-tilemap-finish.test.js). */
	getContainerCount() {
		return this.containers.length;
	}

	getInfoPoints() {
		return this.infoPoints;
	}

	/** GetInfoPointCount (TileMap.h:67) — verified, unit-tested (batch288-tilemap-finish.test.js). */
	getInfoPointCount() {
		return this.infoPoints.length;
	}

	/** GetTravelTo (TileMap.cpp:325–336). */
	getTravelTo(destination) {
		return (
			this.infoPoints.find(
				(info) =>
					info.Type === ScriptableType.ST_TRAVEL && resRefEquals(info.Destination, destination),
			) ?? null
		);
	}

	/**
	 * AddInfoPoint (TileMap.cpp:242–269) — verified, unit-tested (batch288-tilemap-finish.test.js).
	 * Upstream form: `(name, type, outline)` — the third argument is the outline whose BBox the
	 * info point takes (:263–266). The decoded-ARE `(record, map, services)` form remains as the
	 * importer compatibility seam, where the third argument is InfoPoint.fromARE's services
	 * (wave-15 W15-34: the parameter used to be named `services` for both).
	 */
	addInfoPoint(record, map, outlineOrServices) {
		if (typeof record !== "string") {
			const info = InfoPoint.fromARE(record, map, outlineOrServices);
			if (info) this.infoPoints.push(info);
			return info;
		}
		const info = new InfoPoint(this.services);
		info.setScriptName(record);
		info.Type =
			map === 1
				? ScriptableType.ST_TRIGGER
				: map === 2
					? ScriptableType.ST_TRAVEL
					: ScriptableType.ST_PROXIMITY;
		const outline = outlineOrServices;
		if (outline) {
			info.outline = outline; // :264
			info.BBox = outline.BBox; // :265
		}
		this.infoPoints.push(info);
		return info;
	}

	/** GetInfoPoint — index (TileMap.cpp:272–305), name (TileMap.cpp:307–315) and
	 * position (TileMap.cpp:317–323) overloads. */
	getInfoPoint(indexNameOrPoint, skipSilent = false) {
		if (typeof indexNameOrPoint === "number") return this.infoPoints[indexNameOrPoint] ?? null;
		if (typeof indexNameOrPoint === "string")
			return (
				this.infoPoints.find((info) => sameVariable(info.getScriptName(), indexNameOrPoint)) ?? null
			);
		const point = indexNameOrPoint;
		for (const info of this.infoPoints) {
			if (info.Flags & (INFO_DOOR | TRAP.DEACTIVATED)) continue;
			if (info.Type === ScriptableType.ST_PROXIMITY && !info.visibleTrap()) continue;
			if (info.isPortal() && !(info.Trapped & PORTAL_CURSOR)) continue;
			if (skipSilent && info.Flags & TRAP.SILENT) continue;
			if (!(info.getInternalFlag() & IF.ACTIVE)) continue;
			if (info.outline ? info.isOver(point) : info.BBox.pointInside(point)) return info;
		}
		return null;
	}

	/** GetDoor — index (TileMap.cpp:67–73), point-hit-test (TileMap.cpp:75–81) and
	 * name (TileMap.cpp:96–103) overloads, told apart by the argument. */
	getDoor(key) {
		if (typeof key === "number") return this.doors[key] ?? null;
		if (typeof key === "string")
			return this.doors.find((door) => sameVariable(door.getScriptName(), key)) ?? null;
		return this.doors.find((door) => door.hitTest?.(key)) ?? null;
	}

	/**
	 * GetContainer — index (TileMap.cpp:154–160), name (TileMap.cpp:162–170)
	 * and point (TileMap.cpp:175–197) overloads. The point form
	 * takes `type` (IE_CONTAINER_PILE for ground piles only); looking for any container
	 * skips empty piles, which have no polygon (the bounding box is enough for them).
	 */
	getContainer(key, type = -1) {
		if (typeof key === "number") return this.containers[key] ?? null;
		if (typeof key === "string")
			return (
				this.containers.find((container) => sameVariable(container.getScriptName(), key)) ?? null
			);
		for (const container of this.containers) {
			if (type !== -1 && type !== container.containerType) continue;
			if (!container.BBox.pointInside(key)) continue;
			if (container.containerType === IE_CONTAINER_PILE) {
				if (type === -1 && !container.inventory.getSlotCount()) continue;
				return container;
			}
			if (container.outline?.pointIn(key)) return container;
		}
		return null;
	}

	/** AddContainer (TileMap.cpp:149–151) — registry push. */
	addContainer(c) {
		this.containers.push(c);
	}

	/**
	 * AddDoor (TileMap.cpp:54–65) — verified, unit-tested (batch288-tilemap-finish.test.js).
	 * A prebuilt Door remains accepted for AREImporter; the raw overload uses the canonical
	 * Door constructor and assigns its overlay/trigger at the thin representation seam.
	 */
	addDoor(door, ...args) {
		if (args.length === 0) {
			this.doors.push(door);
			return door;
		}
		const [name, flags, closedIndex, indices, doorTrigger] = args;
		const created = new Door(this.services, this.overlays[0] ?? null, doorTrigger);
		created.Flags = flags;
		created.closedIndex = closedIndex;
		created.setTiles(indices);
		created.setName(door);
		created.setScriptName(name);
		this.doors.push(created);
		return created;
	}

	/** GetMapSize (TileMap.cpp:357–360) — 64px per cell. */
	getMapSize() {
		return new Size(this.XCellCount * 64, this.YCellCount * 64);
	}

	/** GetDoorByPosition (TileMap.cpp:83–94) — match either toOpen point. */
	getDoorByPosition(p) {
		for (const door of this.doors) {
			if (door.toOpen?.[0]?.equals?.(p) || door.toOpen?.[1]?.equals?.(p)) return door;
		}
		return null;
	}

	/** GetContainerByPosition (TileMap.cpp:199–222) — type filter + empty-pile skip. */
	getContainerByPosition(position, type = -1) {
		for (const container of this.containers) {
			if (type !== -1 && type !== container.containerType) continue;
			if (!container.Pos.equals(position)) continue;
			// don't find empty piles when looking for any container.
			if (
				container.containerType === IE_CONTAINER_PILE &&
				type === -1 &&
				!container.inventory.getSlotCount()
			) {
				continue;
			}
			return container;
		}
		return null;
	}

	/** CleanupContainer (TileMap.cpp:224–239) — remove an emptied ground pile. */
	cleanupContainer(container) {
		if (container.containerType !== IE_CONTAINER_PILE) return 0;
		if (container.inventory.getSlotCount()) return 0;
		if (this.services.useAsLibrary) return 0;
		const i = this.containers.indexOf(container);
		if (i >= 0) {
			this.containers.splice(i, 1);
			return 1;
		}
		Log(
			LogLevel.ERROR,
			"TileMap",
			"Invalid container cleanup: {}",
			container.getScriptName?.() ?? "",
		);
		return 1;
	}

	/**
	 * AddOverlay (TileMap.cpp:125–132) — append a tile overlay (NULL allowed),
	 * growing XCellCount/YCellCount to the overlay's size.
	 */
	addOverlay(overlay) {
		if (overlay) {
			this.XCellCount = Math.max(this.XCellCount, overlay.size.w);
			this.YCellCount = Math.max(this.YCellCount, overlay.size.h);
		}
		this.overlays.push(overlay);
	}

	/** AddRainOverlay (TileMap.cpp:134–141) — same, into the rain overlay list. */
	addRainOverlay(overlay) {
		if (overlay) {
			this.XCellCount = Math.max(this.XCellCount, overlay.size.w);
			this.YCellCount = Math.max(this.YCellCount, overlay.size.h);
		}
		this.rainOverlays.push(overlay);
	}

	/**
	 * AddTile (TileMap.cpp:32–43) — create a tiled object with its open/closed
	 * tile indices and register it. (Upstream notes these are "most closer to a
	 * door and probably obsoleted by it".)
	 */
	addTile(iD, name, flags, openindices, opencount, closeindices, closecount) {
		const tile = new TileObject();
		tile.flags = flags;
		tile.name = name;
		tile.tileset = iD;
		tile.setOpenTiles(openindices, opencount);
		tile.setClosedTiles(closeindices, closecount);
		this.tiles.push(tile);
		return tile;
	}

	/**
	 * AdjustNearestTravel (TileMap.cpp:337–356) — the nearest ST_TRAVEL info
	 * point by squared distance; snaps `p` to its position (out-param) and
	 * returns it, or null when there is none.
	 */
	adjustNearestTravel(p) {
		let min = Infinity;
		let best = null;
		for (const infoPoint of this.infoPoints) {
			if (infoPoint.Type !== ScriptableType.ST_TRAVEL) continue;
			const dist = squaredDistance(p, infoPoint.Pos);
			if (dist < min) {
				min = dist;
				best = infoPoint;
			}
		}
		if (best) {
			p.x = best.Pos.x;
			p.y = best.Pos.y;
		}
		return best;
	}

	/** ClearOverlays (TileMap.cpp:25–29) — drop both overlay lists. */
	clearOverlays() {
		this.overlays.length = 0;
		this.rainOverlays.length = 0;
	}

	/** DrawOverlays (TileMap.cpp:143–146): the base overlay draws, blending in the rain
	 * overlays while it rains. */
	drawOverlays(viewport, rain, flags) {
		const base = this.overlays[0];
		if (!base) {
			Log(LogLevel.WARNING, "TileMap", "DrawOverlays has no base overlay");
			return;
		}
		base.draw(viewport, rain ? this.rainOverlays : this.overlays, flags);
	}

	/** GetTile (TileMap.cpp:45–51) — bounds-checked tiled-object accessor. */
	getTile(idx) {
		if (typeof idx === "string") {
			// TODO(unverified): TileMap.h:72 — GetTile(const char*) is declared upstream but has no definition in TileMap.cpp.
			Log(
				LogLevel.WARNING,
				"TileMap",
				"Named GetTile is undefined upstream and unavailable: {}",
				idx,
			);
			return null;
		}
		if (idx < 0 || idx >= this.tiles.length) return null;
		return this.tiles[idx];
	}

	/** GetTileCount (TileMap.h:73) — verified, unit-tested (batch288-tilemap-finish.test.js). */
	getTileCount() {
		return this.tiles.length;
	}

	/** UpdateDoors (TileMap.cpp:105–110) — point every door at the base overlay. */
	updateDoors() {
		for (const door of this.doors) {
			door.setNewOverlay(this.overlays[0]);
		}
	}
}
