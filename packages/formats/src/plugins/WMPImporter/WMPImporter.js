// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/WMPImporter/WMPImporter.cpp plugins/WMPImporter/WMPImporter.h
// Purpose: WMPImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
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

import { UnsupportedFormatError } from "../../core/errors.js";
import { BitOp } from "../../core/globals.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { ByteWriter } from "../../core/Streams/ByteWriter.js";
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

/** WMPImporter::Open + GetWorldMap (WMPImporter.cpp). IA-8: `bytes2`/`name2` carry the
 * optional second WMAPV1.0 file (IWD/PST); its maps merge after the first file's
 * (GetWorldMapArray concatenates both streams' entries, WMPImporter.cpp:17–60,64–85). */
export function parseWmp({ bytes, name = "wmp", bytes2 = null, name2 = `${name}2` }) {
	const all = parseWmpFile(bytes, name);
	if (bytes2) {
		// WMPImporter.cpp:86–90 — `if (index && str == str2) WorldMapsOffset = WorldMapsOffset2;
		// else WorldMapsOffset = WorldMapsOffset1;`. The guard needs a NON-zero index, so the
		// second stream's map 0 is decoded at the FIRST stream's WorldMapsOffset (:94), i.e.
		// from the wrong place in its own bytes. Ported verbatim (rule 11): a caller comparing
		// GetWorldMapArray() against GemRB sees the same malformed first entry.
		const second = parseWmpFile(bytes2, name2, { firstMapOffset: all.mapsOffset });
		all.maps.push(...second.maps);
		// WMPImporter.h: WorldMapsOffset2 is the second file's own header word; PutWorldMap
		// writes the memorised values back (WMPImporter.cpp:230–244, wave-17 S2-05).
		all.mapsOffset2 = second.mapsOffset;
	}
	return all;
}

function parseWmpFile(bytes, name, { firstMapOffset = null } = {}) {
	const ms = new MemoryStream(name, bytes);
	const version = readFixed(ms, 8);
	if (version !== WMP_V1) {
		// WMPImporter.cpp:31–33 — rule 12 log at the refusal site
		Log(LogLevel.ERROR, "WMPImporter", "'{}' is not a valid WMP File", name);
		throw new UnsupportedFormatError(`Unsupported WMP version ${JSON.stringify(version)}`, {
			file: name,
		});
	}
	const mapCount = ms.readDword();
	const mapsOffset = ms.readDword();
	const maps = [];
	for (let i = 0; i < mapCount; i++) {
		// the second stream's map 0 uses the first stream's offset (see parseWmp)
		ms.seek(
			(i === 0 && firstMapOffset !== null ? firstMapOffset : mapsOffset) + i * MAP_ENTRY_SIZE,
			GEM_STREAM_START,
		);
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
		map.endGarbage = new Uint8Array(ms.read(124)); // kept for PutMap (WMPImporter.cpp:340)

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
	return { version, mapsOffset, maps };
}

/**
 * Build a WorldMapArray from a parsed WMP (WMPImporter::GetWorldMapArray /
 * GetWorldMap / GetAreaEntry / GetAreaLink, WMPImporter.cpp:64–182).
 * @param {{version: string, maps: object[]}} parsed parseWmp output
 * @param {object} [services] WorldMap services (getString/hasFeature/loadTable/…)
 * @returns {import("../../core/WorldMap.js").WorldMapArray}
 */
export function buildWorldMapArray(parsed, services = {}) {
	const array = new WorldMapArray(parsed.maps.length, services);
	// PORT ADDITION (wave-17 S2-05): the importer remembers the file's WorldMapsOffset1/2
	// (WMPImporter.h:24–25) so PutWorldMap can write them back (WMPImporter.cpp:230–244).
	array.mapsOffset = parsed.mapsOffset;
	array.mapsOffset2 = parsed.mapsOffset2 ?? null;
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
		// WMPImporter.cpp:106–123 — bind the bitmap and the location icon factory
		// when the campaign WMP is built, before its GUI is opened.
		if (services.getMapSprite && src.mapResRef) {
			const image = services.getMapSprite(src.mapResRef);
			if (image) m.setMapMOS(image);
			else Log(LogLevel.ERROR, "WMPImporter", "World map image '{}' is unavailable", src.mapResRef);
		}
		if (services.getAnimationFactory && src.iconResRef) {
			const icons = services.getAnimationFactory(src.iconResRef);
			if (icons) m.setMapIcons(icons);
			else
				Log(
					LogLevel.WARNING,
					"WMPImporter",
					"World map icons '{}' are unavailable",
					src.iconResRef,
				);
		}
		if (src.endGarbage) m.endGarbage = new Uint8Array(src.endGarbage);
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

const fixed = (w, text, size) => {
	for (let i = 0; i < size; i++) w.u8(i < text.length ? text.charCodeAt(i) & 0xff : 0);
};

/**
 * PutMap (WMPImporter.cpp:307–360) — the worldmaps the file holds: all of them when
 * single, else map 0 in the first file and the rest in the second.
 */
function putMap(maps, mapsOffset = 16) {
	const w = new ByteWriter();
	fixed(w, WMP_V1, 8);
	// WMPImporter.cpp:230–244 — the header carries the offset memorised by Open(), not a
	// computed 16; the body layout starts where that offset says (wave-17 S2-05).
	w.u32(maps.length).u32(mapsOffset);
	let areaEntriesOffset = mapsOffset + maps.length * 184;
	let areaLinksOffset = areaEntriesOffset;
	for (const map of maps) areaLinksOffset += map.area_entries.length * 240;
	for (const map of maps) {
		w.resRef(map.MapResRef).u32(map.Width).u32(map.Height).u32(map.MapNumber);
		w.u32(map.AreaName >>> 0)
			.u32(map.unknown1)
			.u32(map.unknown2);
		w.u32(map.area_entries.length).u32(areaEntriesOffset);
		w.u32(areaLinksOffset).u32(map.area_links.length);
		w.resRef(map.MapIconResRef).u32(map.Flags >>> 0);
		w.bytes(map.endGarbage);
		areaEntriesOffset += map.area_entries.length * 240;
		areaLinksOffset += map.area_links.length * 216;
	}
	// PutAreas (:266–294)
	for (const map of maps) {
		for (const ae of map.area_entries) {
			w.resRef(ae.AreaName.toUpperCase()).resRef(ae.AreaResRef.toUpperCase());
			fixed(w, ae.ScriptName, 32);
			w.u32(ae.getAreaStatus(true) >>> 0).u32(ae.IconSeq);
			w.u32(ae.pos.x >>> 0).u32(ae.pos.y >>> 0);
			w.u32(ae.LocCaptionName >>> 0).u32(ae.LocTooltipName >>> 0);
			w.resRef(ae.LoadScreenResRef);
			for (let d = 0; d < 4; d++) w.u32(ae.AreaLinksIndex[d]).u32(ae.AreaLinksCount[d]);
			w.pad(128);
		}
	}
	// PutLinks (:247–264)
	for (const map of maps) {
		for (const al of map.area_links) {
			w.u32(al.AreaIndex);
			fixed(w, al.DestEntryPoint, 32);
			w.u32(al.DistanceScale).u32(al.DirectionFlags >>> 0);
			for (const ref of al.EncounterAreaResRef) w.resRef((ref ?? "").toUpperCase());
			w.u32(al.EncounterChance);
			w.pad(128);
		}
	}
	return w.build();
}

/**
 * GetStoredFileSize + PutWorldMap (WMPImporter.cpp:184–245): the live world map array as
 * one file, or two when it is not single.
 * @param {import("../../core/WorldMap.js").WorldMapArray} wmap
 * @returns {[Uint8Array, Uint8Array | null]}
 */
export function putWorldMap(wmap) {
	const maps = Array.from({ length: wmap.getMapCount() }, (_, i) => wmap.getWorldMap(i));
	// WMPImporter.cpp:230–244 writes WorldMapsOffset1/2 as Open() memorised them. A map array
	// built without a parsed file has no memorised offset; the 16-byte header is then the only
	// layout the writer can produce, so it says so (rule 12) instead of silently guessing.
	const offsetOf = (value, index) => {
		if (Number.isFinite(value)) return value;
		Log(
			LogLevel.DEBUG,
			"WMPImporter",
			"PutWorldMap: no memorised WorldMapsOffset{}; writing the 16-byte header layout",
			index,
		);
		return 16;
	};
	const first = offsetOf(wmap.mapsOffset, 1);
	if (wmap.isSingle()) return [putMap(maps, first), null];
	return [putMap(maps.slice(0, 1), first), putMap(maps.slice(1), offsetOf(wmap.mapsOffset2, 2))];
}
