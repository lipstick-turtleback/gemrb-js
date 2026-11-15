// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/TileMap.cpp core/TileMap.h
// Purpose: TileMap implementation for core engine behavior.
// Readiness: 70% (partial)
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// TileMap.cpp entity registries and InfoPoint lookup. Tile overlays are separate.

import { ScriptableType } from "./Core.js";
import { Size } from "./Region.js";
import { IE_CONTAINER_PILE } from "./Scriptable/Container.js";
import { InfoPoint } from "./Scriptable/InfoPoint.js";
import { IF, INFO_DOOR, PORTAL_CURSOR, TRAP } from "./Scriptable/Scriptable.js";

export class TileMap {
	constructor({ doors = [], containers = [], XCellCount = 0, YCellCount = 0 } = {}) {
		this.XCellCount = XCellCount;
		this.YCellCount = YCellCount;
		this.doors = doors;
		this.containers = containers;
		this.infoPoints = [];
		this.overlays = []; // tile overlays (TileMap.cpp:125)
		this.rainOverlays = []; // rain overlays (TileMap.cpp:134)
		this.tiles = []; // tiled objects (TileMap.cpp:32)
	}

	getDoors() {
		return this.doors;
	}

	/** AutoLockDoors (TileMap.cpp:113–122) — bg1 random door closing on rest. */
	autoLockDoors(svc = {}) {
		if (!svc.hasFeature?.(75 /* GFFlags.RANDOM_BANTER_DIALOGS */)) return;
		for (const door of this.doors) {
			if (door.cantAutoClose?.()) continue;
			if (svc.roll?.(1, 2, -1)) continue; // just a guess
			door.setDoorOpen?.(false, false, 0);
		}
	}

	getContainers() {
		return this.containers;
	}

	getInfoPoints() {
		return this.infoPoints;
	}

	/** GetTravelTo (TileMap.cpp:325–336). */
	getTravelTo(destination) {
		const key = destination.toLowerCase();
		return (
			this.infoPoints.find(
				(info) => info.Type === ScriptableType.ST_TRAVEL && info.Destination.toLowerCase() === key,
			) ?? null
		);
	}

	/** AddInfoPoint and AREImporter::GetInfoPoint (TileMap.cpp:242–266, AREImporter.cpp:615–699). */
	addInfoPoint(record, map, services) {
		const info = InfoPoint.fromARE(record, map, services);
		if (info) this.infoPoints.push(info);
		return info;
	}

	/** GetInfoPoint index, name and position overloads (TileMap.cpp:270–323). */
	getInfoPoint(indexNameOrPoint, skipSilent = false) {
		if (typeof indexNameOrPoint === "number") return this.infoPoints[indexNameOrPoint] ?? null;
		if (typeof indexNameOrPoint === "string")
			return this.infoPoints.find((info) => info.getScriptName() === indexNameOrPoint) ?? null;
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

	/** Named door/container lookup (TileMap.cpp:96–104,162–170). */
	getDoor(name) {
		return this.doors.find((door) => door.getScriptName() === name) ?? null;
	}

	getContainer(name) {
		return this.containers.find((container) => container.getScriptName() === name) ?? null;
	}

	/** AddContainer / AddDoor (TileMap.cpp) — registry push (host builds the Door). */
	addContainer(c) {
		this.containers.push(c);
	}

	addDoor(door) {
		this.doors.push(door);
		return door;
	}

	/** GetMapSize (TileMap.cpp) — 64px per cell. */
	getMapSize() {
		return new Size(this.XCellCount * 64, this.YCellCount * 64);
	}

	/** GetDoorByPosition (TileMap.cpp) — match either toOpen point. */
	getDoorByPosition(p) {
		for (const door of this.doors) {
			if (door.toOpen?.[0]?.equals?.(p) || door.toOpen?.[1]?.equals?.(p)) return door;
		}
		return null;
	}

	/** GetContainerByPosition (TileMap.cpp) — type filter + empty-pile skip. */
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

	/** CleanupContainer (TileMap.cpp) — remove an emptied ground pile. */
	cleanupContainer(container) {
		if (container.containerType !== IE_CONTAINER_PILE) return 0;
		if (container.inventory.getSlotCount()) return 0;
		const i = this.containers.indexOf(container);
		if (i >= 0) {
			this.containers.splice(i, 1);
			return 1;
		}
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

	/** AddTile (TileMap.cpp) — STUB, not yet ported. */
	addTile(iD, name, flags, openindices, opencount, closeindices, closecount) {
		console.warn("not implemented: TileMap.AddTile");
		return null;
	}

	/** AdjustNearestTravel (TileMap.cpp) — STUB, not yet ported. */
	adjustNearestTravel(p) {
		console.warn("not implemented: TileMap.AdjustNearestTravel");
		return null;
	}

	/** ClearOverlays (TileMap.cpp:25–29) — drop both overlay lists. */
	clearOverlays() {
		this.overlays.length = 0;
		this.rainOverlays.length = 0;
	}

	/** DrawOverlays (TileMap.cpp) — STUB, not yet ported. */
	drawOverlays(viewport, rain, flags) {
		console.warn("not implemented: TileMap.DrawOverlays");
	}

	/** GetTile (TileMap.cpp:45–51) — bounds-checked tiled-object accessor. */
	getTile(idx) {
		if (idx < 0 || idx >= this.tiles.length) return null;
		return this.tiles[idx];
	}

	/** UpdateDoors (TileMap.cpp) — STUB, not yet ported. */
	updateDoors() {
		console.warn("not implemented: TileMap.UpdateDoors");
	}
}
