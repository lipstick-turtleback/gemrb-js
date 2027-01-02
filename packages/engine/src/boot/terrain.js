// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// Day and night of an area: another picture and other light for the same ground (Map::ChangeMap).

import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LOG_LEVEL, logTo } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { getDoorIndices, getTileMap } from "@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js";
import { TileOverlay } from "../core/TileOverlay.js";

/** @param {object} boot what `bootEngine` has by then; what comes or changes later is read from it at each use */
export function createTerrain(boot) {
	const { cache, getMilliseconds, hf, logger, mapImage } = boot;

	/**
	 * The WED/TIS half of AREImporter::GetMap and ChangeMap (AREImporter.cpp:361–422): read
	 * the day or the `N` night WED into the TileMap, then the door tile indices
	 * (GetDoorIndices). On a day/night change the doors keep their open state. Returns the
	 * WED, or null when the tileset is missing ("No tile map available").
	 */
	function changeMapTerrain(map, wedName, day, keepDoorState) {
		const ref = day ? wedName : `${wedName.slice(0, 7)}N`;
		const wed = cache.peekWed(ref);
		if (!wed) {
			logTo(logger, LOG_LEVEL.ERROR, "AREImporter", `No tile map available (${ref}).`);
			return null;
		}
		const tm = map.tileMap;
		tm.clearOverlays();
		getTileMap(wed, tm, {
			getTis: (r) => cache.peekTis(r),
			existsTis: (r) => cache.existsTis(r),
			makeOverlay: (size) => new TileOverlay(size, { game: boot.game, hasFeature: hf }),
			extendedNight: !day,
			getMilliseconds,
		});
		// AREImporter.cpp:395–401,1447–1456 — use the matching small map.
		// Night art is optional and a missing replacement keeps the current map.
		map.SmallMap = mapImage(ref) ?? map.SmallMap ?? (day ? null : mapImage(wedName));
		map.DayNight = day;
		tm.updateDoors();
		// door tiles: each door's WED entry names its tile cells and which slot is closed
		// (WEDImporter::GetDoorIndices, WEDImporter.cpp:223–259 — the miss logs the ERROR).
		for (const door of tm.getDoors()) {
			const d = getDoorIndices(wed, String(door.ID ?? ""));
			if (!d) continue;
			const oldOpen = door.isOpen();
			door.setTiles([...d.tiles]);
			// GetDoor (AREImporter.cpp:904–907) reverses the base state for PST.
			// ChangeMap (AREImporter.cpp:414–420) only replaces tile indices.
			if (!keepDoorState)
				door.closedIndex = Number(d.baseClosed !== Boolean(hf(GFFlags.REVERSE_DOOR)));
			// reset the open state to the one in the old wed (AREImporter.cpp:415–419)
			if (keepDoorState) door.setDoorOpen(oldOpen, false, 0);
		}
		tm.updateDoors();
		return wed;
	}
	return changeMapTerrain;
}
