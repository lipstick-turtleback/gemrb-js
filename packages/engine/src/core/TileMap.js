// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/TileMap.cpp core/TileMap.h
// Purpose: TileMap implementation for core engine behavior.
// Readiness: partial, unmeasured
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// TileMap.cpp entity registries and InfoPoint lookup. Tile overlays are separate.

import { ScriptableType } from "./Core.js";
import { InfoPoint } from "./Scriptable/InfoPoint.js";
import { IF, INFO_DOOR, PORTAL_CURSOR, TRAP } from "./Scriptable/Scriptable.js";

export class TileMap {
	constructor({ doors = [], containers = [], XCellCount = 0, YCellCount = 0 } = {}) {
		this.XCellCount = XCellCount;
		this.YCellCount = YCellCount;
		this.doors = doors;
		this.containers = containers;
		this.infoPoints = [];
	}

	getDoors() {
		return this.doors;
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
}
