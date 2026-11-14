// GemRB port metadata (generated)
// Upstream: plugins/WMPImporter/WMPImporter.cpp plugins/WMPImporter/WMPImporter.h
// Purpose: WMPImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// WMP (world map) reader — the overland map array. Layout and read order
// verified against GemRB WMPImporter (WMPImporter.cpp Open / GetWorldMap /
// GetAreaEntry / GetAreaLink). The map bitmap (MOS) and location icons (BAM)
// are referenced by resref and resolved by the host, not decoded here.
//
// Header (16 B): signature "WMAPV1.0", map count, maps offset.
// World map entry (184 B): MapResRef(8) Width Height MapNumber AreaName(strref)
//   unknown1 unknown2 AreaEntriesCount AreaEntriesOffset AreaLinksOffset
//   AreaLinksCount MapIconResRef(8) Flags, then 124 B garbage.
// Area entry: AreaName(8) AreaResRef(8) ScriptName(32) status IconSeq x y
//   LocCaptionName(strref) LocTooltipName(strref) LoadScreenResRef(8),
//   8 directions × (linksIndex, linksCount), then 128 B skip.
// Area link: AreaIndex DestEntryPoint(32) DistanceScale DirectionFlags
//   5 × EncounterAreaResRef(8) EncounterChance, then 128 B skip.
// SPDX-License-Identifier: GPL-2.0-or-later

import { UnsupportedFormatError } from "../binary/errors.js";
import { BinaryReader } from "../binary/reader.js";

export const WMP_V1 = "WMAPV1.0";
const MAP_ENTRY_SIZE = 184;
const DIRECTIONS = 8;

/** @param {{ bytes: Uint8Array, name?: string }} source */
export function parseWmp({ bytes, name = "wmp" }) {
	const reader = new BinaryReader(bytes, name);
	const version = reader.readText(8);
	if (version !== WMP_V1) {
		throw new UnsupportedFormatError(`Unsupported WMP version ${JSON.stringify(version)}`, {
			file: name,
		});
	}
	const mapCount = reader.readU32();
	const mapsOffset = reader.readU32();
	const maps = [];
	for (let i = 0; i < mapCount; i++) {
		reader.seek(mapsOffset + i * MAP_ENTRY_SIZE);
		const map = {
			mapResRef: reader.readResRef(),
			width: reader.readU32(),
			height: reader.readU32(),
			mapNumber: reader.readU32(),
			areaNameStrRef: reader.readU32(),
			unknown1: reader.readU32(),
			unknown2: reader.readU32(),
		};
		const areaCount = reader.readU32();
		const areaOffset = reader.readU32();
		const linkOffset = reader.readU32();
		const linkCount = reader.readU32();
		map.iconResRef = reader.readResRef();
		map.flags = reader.readU32();

		map.areas = [];
		reader.seek(areaOffset);
		for (let a = 0; a < areaCount; a++) {
			const area = {
				areaName: reader.readResRef(),
				areaResRef: reader.readResRef(),
				scriptName: reader.readText(32).replace(/\0.*$/, ""),
				status: reader.readU32(),
				iconSeq: reader.readU32(),
				x: reader.readU32(),
				y: reader.readU32(),
				captionStrRef: reader.readU32(),
				tooltipStrRef: reader.readU32(),
				loadScreenResRef: reader.readResRef(),
				links: [],
			};
			for (let d = 0; d < DIRECTIONS; d++) {
				area.links.push({ index: reader.readU32(), count: reader.readU32() });
			}
			reader.skip(128);
			map.areas.push(area);
		}

		map.links = [];
		reader.seek(linkOffset);
		for (let l = 0; l < linkCount; l++) {
			const link = {
				areaIndex: reader.readU32(),
				destEntryPoint: reader.readText(32).replace(/\0.*$/, ""),
				distanceScale: reader.readU32(),
				directionFlags: reader.readU32(),
				encounterAreas: [],
			};
			for (let e = 0; e < 5; e++) link.encounterAreas.push(reader.readResRef());
			link.encounterChance = reader.readU32();
			reader.skip(128);
			map.links.push(link);
		}
		maps.push(map);
	}
	return { version, maps };
}
