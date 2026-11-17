// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/WMPImporter/WMPImporter.cpp plugins/WMPImporter/WMPImporter.h
// Purpose: WMPImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): the WMP byte decode lives HERE, inside the engine
// plugin, reading through the faithful core/Streams DataStream — GemRB's
// WMPImporter.cpp shape (Open / GetWorldMap / GetAreaEntry / GetAreaLink off one
// stream). Replaces the invented @grb/core formats/wmp.js + BinaryReader (owner
// directive: mirror GemRB names/locations; absorb core into engine). Layout + read
// order verified against WMPImporter; the map bitmap (MOS) and icons (BAM) are
// referenced by resref and resolved by the host. ResRefs are NUL-trimmed,
// case-preserved (BinaryReader.readResRef semantics); the 32-byte script/entry
// names are NUL-truncated. Parser deviation carried: bad version throws.

import { UnsupportedFormatError } from "./../../core/errors.js";
import { BitOp } from "../../core/globals.js";
import { GEM_STREAM_START } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { WMPAreaEntry, WMPAreaLink, WMPDirection, WorldMapArray } from "../../core/WorldMap.js";

export const WMP_V1 = "WMAPV1.0";
const MAP_ENTRY_SIZE = 184;
const DIRECTIONS = 4; // WMPDirection: NORTH/WEST/SOUTH/EAST (WorldMap.h:27-34)

/** NUL-trimmed, case-preserved ResRef (BinaryReader.readResRef semantics). */
function readResRef(ms) {
	const b = ms.read(8);
	let out = "";
	for (let i = 0; i < 8; i++) {
		if (b[i] === 0) break;
		out += String.fromCharCode(b[i]);
	}
	return out;
}

/** NUL-truncated fixed string (readText(n).replace(/\0.*$/, "") semantics). */
function readFixed(ms, n) {
	const text = new TextDecoder("windows-1252", { fatal: false }).decode(ms.read(n));
	const nul = text.indexOf("\0");
	return nul === -1 ? text : text.slice(0, nul);
}

/** WMPImporter::Open + GetWorldMap (WMPImporter.cpp). @param {{ bytes: Uint8Array, name?: string }} source */
export function parseWmp({ bytes, name = "wmp" }) {
	const ms = new MemoryStream(name, bytes);
	const version = readFixed(ms, 8);
	if (version !== WMP_V1) {
		throw new UnsupportedFormatError(`Unsupported WMP version ${JSON.stringify(version)}`, {
			file: name,
		});
	}
	const mapCount = ms.readDword();
	const mapsOffset = ms.readDword();
	const maps = [];
	for (let i = 0; i < mapCount; i++) {
		ms.seek(mapsOffset + i * MAP_ENTRY_SIZE, GEM_STREAM_START);
		const map = {
			mapResRef: readResRef(ms),
			width: ms.readDword(),
			height: ms.readDword(),
			mapNumber: ms.readDword(),
			areaNameStrRef: ms.readDword(),
			unknown1: ms.readDword(),
			unknown2: ms.readDword(),
		};
		const areaCount = ms.readDword();
		const areaOffset = ms.readDword();
		const linkOffset = ms.readDword();
		const linkCount = ms.readDword();
		map.iconResRef = readResRef(ms);
		map.flags = ms.readDword();

		map.areas = [];
		ms.seek(areaOffset, GEM_STREAM_START);
		for (let a = 0; a < areaCount; a++) {
			const area = {
				areaName: readResRef(ms),
				areaResRef: readResRef(ms),
				scriptName: readFixed(ms, 32),
				status: ms.readDword(),
				iconSeq: ms.readDword(),
				x: ms.readDword(),
				y: ms.readDword(),
				captionStrRef: ms.readDword(),
				tooltipStrRef: ms.readDword(),
				loadScreenResRef: readResRef(ms),
				links: [],
			};
			for (let d = 0; d < DIRECTIONS; d++) {
				area.links.push({ index: ms.readDword(), count: ms.readDword() });
			}
			ms.read(128); // garbage tail (GetAreaEntry skip)
			map.areas.push(area);
		}

		map.links = [];
		ms.seek(linkOffset, GEM_STREAM_START);
		for (let l = 0; l < linkCount; l++) {
			const link = {
				areaIndex: ms.readDword(),
				destEntryPoint: readFixed(ms, 32),
				distanceScale: ms.readDword(),
				directionFlags: ms.readDword(),
				encounterAreas: [],
			};
			for (let e = 0; e < 5; e++) link.encounterAreas.push(readResRef(ms));
			link.encounterChance = ms.readDword();
			ms.read(128); // garbage tail (GetAreaLink skip)
			map.links.push(link);
		}
		maps.push(map);
	}
	return { version, maps };
}

/**
 * Build a WorldMapArray from a parsed WMP (WMPImporter::GetWorldMapArray /
 * GetWorldMap / GetAreaEntry / GetAreaLink, WMPImporter.cpp:64–182). The map
 * bitmap (MOS) and location icons (BAM) are host raster and loaded separately
 * by the world-map UI; this builds the travel structure (entries + links).
 * @param {{version: string, maps: object[]}} parsed parseWmp output
 * @param {object} [services] WorldMap services (getString/hasFeature/loadTable/…)
 * @returns {import("../../core/WorldMap.js").WorldMapArray}
 */
export function buildWorldMapArray(parsed, services = {}) {
	const array = new WorldMapArray(parsed.maps.length, services);
	for (let i = 0; i < parsed.maps.length; i++) {
		const src = parsed.maps[i];
		const m = array.getWorldMap(i);
		m.MapResRef = src.mapResRef;
		m.Width = src.width;
		m.Height = src.height;
		m.MapNumber = src.mapNumber;
		m.AreaName = src.areaNameStrRef;
		m.unknown1 = src.unknown1;
		m.unknown2 = src.unknown2;
		m.MapIconResRef = src.iconResRef;
		m.Flags = src.flags;
		for (const a of src.areas) {
			const ae = new WMPAreaEntry();
			ae.AreaName = a.areaName;
			ae.AreaResRef = a.areaResRef;
			ae.ScriptName = a.scriptName;
			ae.IconSeq = a.iconSeq;
			ae.setAreaStatus(a.status, BitOp.SET); // GetAreaEntry: status set after IconSeq
			ae.pos.x = a.x;
			ae.pos.y = a.y;
			ae.LocCaptionName = a.captionStrRef;
			ae.LocTooltipName = a.tooltipStrRef;
			ae.LoadScreenResRef = a.loadScreenResRef;
			for (let d = 0; d < WMPDirection.count; d++) {
				ae.AreaLinksIndex[d] = a.links[d]?.index ?? 0;
				ae.AreaLinksCount[d] = a.links[d]?.count ?? 0;
			}
			m.addAreaEntry(ae);
		}
		for (const l of src.links) {
			const al = new WMPAreaLink();
			al.AreaIndex = l.areaIndex;
			al.DestEntryPoint = l.destEntryPoint;
			al.DistanceScale = l.distanceScale;
			al.DirectionFlags = l.directionFlags;
			al.EncounterAreaResRef = [...l.encounterAreas];
			al.EncounterChance = l.encounterChance;
			m.addAreaLink(al);
		}
	}
	return array;
}
