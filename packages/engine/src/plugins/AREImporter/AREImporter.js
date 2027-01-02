// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/AREImporter/AREImporter.cpp plugins/AREImporter/AREImporter.h
// Purpose: Decode area geometry, entities, encounters, and persistent exploration.
// Readiness: 100% (ported)
// Priority: wave 1; target packages/engine/src/plugins/AREImporter/AREFormat.js
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

//
// The byte-level decode lives in AREFormat.js (parseAre/parseAreEntities); this module
// mounts the parsed record onto a faithful engine Map, mirroring AREImporter.cpp GetMap and
// Game::LoadArea's actor placement (ledger: verified). Actor CREs are resolved through
// GameData (the CREImporter); position/orientation come from the ARE actor stub, not the CRE.

import { AnimationFactory } from "@gemrb-js/formats/core/AnimationFactory.js";
import { BitOp, GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { clampToOrientation } from "@gemrb-js/formats/core/Orientation.js";
import { GemPolygon } from "@gemrb-js/formats/core/Polygon.js";
import { Point, Region, SearchmapPoint, Size } from "@gemrb-js/formats/core/Region.js";
import { roll as coreRoll } from "@gemrb-js/formats/core/RNG.js";
import {
	stringFromTLK,
	tlkStringFromString,
} from "@gemrb-js/formats/core/Strings/StringConversion.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import {
	decodeCreEffect,
	importEffect,
	putEffectV2,
} from "@gemrb-js/formats/plugins/EFFImporter/EFFImporter.js";
import { getDoorIndices } from "@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js";
import { ANI_PRI_BACKGROUND, AreaAnimation, AreaAnimationFlags } from "../../core/AreaAnimation.js";
import {
	Ambient,
	IE_AMBI_ENABLED,
	IE_AMBI_LOOPING,
	IE_AMBI_MAIN,
	IE_AMBI_NOSAVE,
} from "../../core/Audio/Ambient.js";
import { EffectQueue } from "../../core/EffectQueue.js";
// Interface::HasFeature (Interface.cpp:1398–1401) — the canonical store, the default for an unset seam (UE-UA-5)
import { hasFeature as coreHasFeature, readItem, readItemServices } from "../../core/Interface.js";
import { CREItem, IE_INV_ITEM } from "../../core/Inventory.js";
import { AreaMap } from "../../core/Map.js";
import { EFX_PROFILE_REVERB_INVALID } from "../../core/MapReverb.js";
import { ProjectileState } from "../../core/Projectile.js";
import { DOOR_DETECTABLE, DOOR_SECRET, Door, DoorTrigger } from "../../core/Scriptable/Door.js";
import { OwningTileProps, TileProperty, TileProps } from "../../core/TileProps.js";
import { CREVersion } from "../../core/versions.js";
import { importCreature, putActor } from "../CREImporter/CREImporter.js";
import { ARE_V1_0, hasPstMapNotes, serializeAre } from "./AREFormat.js";

/**
 * GetMap (AREImporter.cpp) — build an engine Map from a parsed ARE record
 * `{ name, header, entities }`. Actors are resolved via gameData.getCreature and placed
 * at their ARE stub position/orientation. tileMap/tileProps may be null until the WED
 * boot step (fog/pathfinding degrade gracefully).
 */
/** SetupMainAmbients (AREImporter.cpp:449–472). */
function setupMainAmbients(mainAmbients) {
	let mainAmbient = ""; // :451
	if (mainAmbients?.ambient1) mainAmbient = mainAmbients.ambient1; // :452–454
	// "the second ambient is always longer ... nowadays we can just skip the first" (:455–457)
	if (mainAmbients?.ambient2) mainAmbient = mainAmbients.ambient2; // :458–460
	if (!mainAmbient) return null; // :461

	const ambi = new Ambient(); // :463
	ambi.flags = IE_AMBI_ENABLED | IE_AMBI_LOOPING | IE_AMBI_MAIN | IE_AMBI_NOSAVE; // :464
	ambi.gain = (mainAmbients.volume ?? 0) & 0xffff; // :465 — static_cast<ieWord>(AmbientVol)
	ambi.sounds.push(mainAmbient); // :467
	ambi.name = mainAmbient; // :468
	ambi.appearance = (1 << 25) - 1; // :469 all 24 hour bits
	ambi.radius = 50; // :470 REFERENCE_DISTANCE
	return ambi; // :471
}

/** GetSongs main-ambient schedule (AREImporter.cpp:474–511). The song indices
 * themselves are already on the loaded record (AREFormat.js:729–739). */
/** GetAmbient (AREImporter.cpp:1216–1253) — one ARE ambient record → Ambient.
 * The record is already ms-normalised in AREFormat.js (interval×1000, sounds trimmed). */
function toAmbient(a) {
	const amb = new Ambient();
	amb.name = a.name ?? "";
	amb.origin = new Point(a.origin?.x ?? 0, a.origin?.y ?? 0); // ReadPoint — ieWordSigned
	amb.radius = a.radius ?? 0;
	amb.pitchVariance = a.pitchVariance ?? 0;
	amb.gainVariance = a.gainVariance ?? 0;
	amb.gain = a.gain ?? 0;
	amb.sounds = [...(a.sounds ?? [])];
	amb.interval = a.interval ?? 0;
	amb.intervalVariance = a.intervalVariance ?? 0;
	amb.appearance = a.appearance ?? 0;
	amb.flags = a.flags ?? 0;
	return amb;
}

function getSongs(songs) {
	const ambients = [];
	if (!songs) return ambients;

	// "check for existence of main ambients (bg1)" (:500–503)
	const dayBits = ((1 << 18) - 1) ^ ((1 << 6) - 1); // :501 day: bits 6-18 per DLTCEP
	let ambi = setupMainAmbients(songs.dayAmbients); // :502
	if (!ambi) return ambients; // :503

	// day/night schedule (:505–515): identical ambients share one source, no restart
	if (songs.dayAmbients?.ambient2 !== songs.nightAmbients?.ambient2) {
		ambi.appearance = dayBits; // :508
		ambients.push(ambi); // :509
		ambi = setupMainAmbients(songs.nightAmbients); // :511
		if (ambi) ambi.appearance ^= dayBits; // :513 night: bits 0-5 + 19-23
	}
	// "bgt ar7300 has a night ambient only in the first slot" (:516–519)
	if (ambi) ambients.push(ambi);
	return ambients;
}

/**
 * MakeTileProps (AREImporter.cpp:183–260): the area's terrain is ONE packed 32-bit image,
 * not four parallel grids — R = searchmap (PathFinderCosts passability), G = material (the
 * raw SR palette index), B = elevation (HT palette red), A = lighting (LM/LN index), sized
 * from the WED's tile extent (`tm->GetMapSize() / SEARCHMAP_TILE_{WIDTH,HEIGHT}`) and never
 * from the bitmaps, so the cells a cropped SR/HT/LM leaves uncovered keep the channel
 * defaults (:227–238, `TileProps::default*`).
 *
 * Port deviation: upstream writes that image through `VideoDriver->CreateSprite` + the
 * sprite iterator's `WriteRGBA` (:213–258). The port has no packed-format sprite writer, so
 * the channels are decoded first (`parseSearchmap`, Searchmap.js) and packed here through
 * the upstream buffer API (`OwningTileProps::MakeEmpty`, `TileProps::SetTileProp`,
 * TileProps.cpp:42–67,182–185). The product is the same packed buffer every consumer reads
 * (`QueryTileProp`, `PaintSearchMap`), so there is exactly one authoritative representation.
 * The lightmap palette that upstream stores on that image (`fmt.palette`, :224) is carried
 * on the props themselves (`propPalette`) — see `TileProps.QueryLighting`.
 *
 * @param {{
 *   width: number, height: number,
 *   flags?: Uint8Array|null,      // SEARCH_MAP channel (resolved PathMapFlags)
 *   material?: Uint8Array|null,   // MATERIAL channel; falls back to `terrain`
 *   terrain?: Uint8Array|null,    // raw SR palette index (upstream's `g = smval`)
 *   elevation?: Uint8Array|null,  // ELEVATION channel (HT palette red)
 *   lighting?: Uint8Array|null,   // LIGHTING channel (LM/LN index)
 *   lightPalette?: {getColorAt: Function}|null, // the LM/LN palette (:224)
 * }|null} channels decoded channels from `parseSearchmap`
 * @returns {import("../../core/TileProps.js").OwningTileProps|null}
 */
export function makeTileProps(channels) {
	if (!channels) return null;
	const { width = 0, height = 0 } = channels;
	if (!(width > 0) || !(height > 0)) {
		Log(LogLevel.ERROR, "AREImporter", "MakeTileProps needs a positive extent: {}", channels);
		return null;
	}
	const props = OwningTileProps.makeEmpty(new Size(width, height));
	// :224 — `fmt.palette = lightmap->GetPalette()`: the packed props image carries the
	// lightmap palette, and that is the ONLY way a LIGHTING index becomes a colour
	// (TileProps::QueryLighting, TileProps.cpp:113–122). Without it every GetLighting
	// returned Color() and the actors/piles/projectiles/area animations that blit with
	// COLOR_MOD came out solid black. Upstream throws when the lightmap is missing
	// (:198–201); the port's loader keeps going, so an index-bearing props build with no
	// palette is reported here instead of silently shading the whole area black.
	props.propPalette = channels.lightPalette ?? null;
	if (!props.propPalette && channels.lighting) {
		Log(
			LogLevel.WARNING,
			"AREImporter",
			"MakeTileProps: LIGHTING indices without a lightmap palette — the area will draw unlit (QueryLighting resolves to black)",
		);
	}
	const material = channels.material ?? channels.terrain ?? null;
	const pos = new SearchmapPoint(0, 0);
	for (let y = 0; y < height; y++) {
		pos.y = y;
		for (let x = 0; x < width; x++) {
			pos.x = x;
			const i = y * width + x;
			// :241–261 — per-cell channel defaults, then the covered bitmaps overwrite them.
			props.setTileProp(
				pos,
				TileProperty.SEARCH_MAP,
				channels.flags?.[i] ?? TileProps.defaultSearchMap,
			);
			props.setTileProp(pos, TileProperty.MATERIAL, material?.[i] ?? TileProps.defaultMaterial);
			props.setTileProp(
				pos,
				TileProperty.ELEVATION,
				channels.elevation?.[i] ?? TileProps.defaultElevation,
			);
			props.setTileProp(
				pos,
				TileProperty.LIGHTING,
				channels.lighting?.[i] ?? TileProps.defaultLighting,
			);
		}
	}
	return props;
}

/**
 * AREImporter.cpp:299–311 — the average party level gates each half of OrigAreaDifficulty:
 * `tmp = orig & 0xff` (low) and `tmp = orig & 0xff00` (high, compared as-is, upstream's own
 * quirk). `AreaDifficulty` starts at 1 for any V9.1 header and only grows when a threshold is
 * both present and reached.
 */
function areaDifficulty(orig, game) {
	let level = 1;
	const partySize = game?.getPartySize?.(false) ?? 0;
	const avg = partySize > 0 ? Math.floor((game.getTotalPartyLevel?.(false) ?? 0) / partySize) : 0;
	const low = orig & 0xff;
	if (low && avg >= low) level = 2;
	const high = orig & 0xff00;
	if (high && avg >= high) level = 4;
	return level;
}

/**
 * PST's note coordinates are in small-map space (AREImporter.cpp:1292–1296, :2369–2371).
 * Port addition (rule 12): upstream dereferences SmallMap unchecked. Without one the scale is 1
 * in both directions, so a note still survives a load and save.
 * @returns {{ map: {w: number, h: number}, small: {w: number, h: number} }}
 */
function noteScale(map) {
	const size = map.getSize();
	const small = map.SmallMap?.Frame;
	if (size?.w && size?.h && small?.w && small?.h) return { map: size, small };
	Log(
		LogLevel.ERROR,
		"AREImporter",
		"{}: no small map to place the map notes with; keeping raw coordinates",
		map.getScriptName(),
	);
	return { map: { w: 1, h: 1 }, small: { w: 1, h: 1 } };
}

/**
 * The FLAG1 note markers PST has only as two bitmaps (AREImporter.cpp:1274–1281): cycle 0 is the
 * built-in note's pin, cycle 1 the player's.
 */
function makeNoteFlags(gameData) {
	if (!gameData?.getFactoryResourceAs) return;
	if (gameData.getFactoryResourceAs("FLAG1", SClassID.IE_BAM_CLASS_ID, true)) return;
	const frames = ["RONOTE", "USERNOTE"].map(
		(ref) => gameData.services?.getImageMgr?.(ref)?.getSprite2D?.() ?? null,
	);
	if (frames.includes(null)) {
		Log(LogLevel.ERROR, "AREImporter", "no FLAG1, RONOTE or USERNOTE to mark map notes with");
		return;
	}
	const cycles = [
		{ FramesCount: 1, FirstFrame: 0 },
		{ FramesCount: 1, FirstFrame: 1 },
	];
	gameData.addFactoryResource(AnimationFactory, "FLAG1", frames, cycles, [0, 1]);
}

/** GetAutomapNotes (AREImporter.cpp:1253–1339). */
function getAutomapNotes(map, notes, hasFeature) {
	if (!hasPstMapNotes(hasFeature)) {
		// Port extension: PST:EE (hasPstMapNotes) uses this record, but like classic PST it does
		// not let the player edit the built-in notes. All 241 of them are colour 0 and FLAG1's two
		// cycles are the two pins, so classic PST's `readonly ? 0 : 1` (:1305) is read backwards.
		const pstee = hasFeature(GFFlags.AUTOMAP_INI);
		for (const n of notes)
			map.addMapNote(
				new Point(n.point.x, n.point.y),
				n.color,
				n.strref,
				pstee && n.color === 0, // BG2 allows editing the built-in notes (:1268–1269)
			);
		return;
	}

	makeNoteFlags(map.services.gameData);
	const autonote = map.services.getAutonoteIni?.() ?? null;
	const scriptName = map.getScriptName();
	const count = autonote?.getKeyAsInt(scriptName, "count", 0) ?? 0;
	if (!notes.length && count <= 0) return;

	const scale = noteScale(map);
	const toMap = (p) =>
		new Point(
			Math.trunc((p.x * scale.map.w) / scale.small.w),
			Math.trunc((p.y * scale.map.h) / scale.small.h),
		);
	// "Load user-added notes, skip any autonote.ini duplicates later" (:1283–1307)
	const encoding = map.services.textEncoding?.() ?? "windows-1252";
	for (const n of notes)
		map.addMapNote(
			toMap(n.smallPoint),
			n.readonly ? 0 : 1,
			stringFromTLK(n.text, { encoding }),
			n.readonly,
			n.unknowns,
		);
	// "Always load (readonly) notes from autonote.ini" (:1309–1338). Upstream's `while (count)`
	// counts down; bound: count strictly decreases to 0, and a negative count adds nothing here
	// where upstream would run away.
	for (let i = count; i > 0; i--) {
		const point = toMap({
			x: autonote.getKeyAsInt(scriptName, `xPos${i}`, 0),
			y: autonote.getKeyAsInt(scriptName, `yPos${i}`, 0),
		});
		if (map.mapNoteAtPoint(point, 1)) continue; // already embedded in the area (:1328–1332)
		map.addMapNote(point, 0, autonote.getKeyAsInt(scriptName, `text${i}`, 0) >>> 0, true);
	}
}

export function importArea(record, deps = {}) {
	if (!record) return null;
	const { name, header, entities } = record;
	const { gameData, game, tileMap = null, tileProps = null, roll = null } = deps;
	// `Interface::HasFeature` is a process global upstream (Interface.cpp), so a caller that
	// omits the seam must not turn into a TypeError: the region path read
	// `services.hasFeature` directly and threw on every record with a region, while the door
	// branch three dozen lines down already defaulted (D19-F3, r2109). Rule 12: the default
	// is logged once per import, never silent.
	let hasFeature = deps.hasFeature;
	if (typeof hasFeature !== "function") {
		Log(
			LogLevel.WARNING,
			"AREImporter",
			"importArea({}): no hasFeature seam; every feature test answers false",
			name,
		);
		hasFeature = () => false;
	}
	const readSvc = readItemServices({ ...(deps.actorServices ?? {}), gameData, game, hasFeature });
	// GetSongs (AREImporter.cpp:474–479) reads the song block into the Map's own
	// SongList/dayAmbients/nightAmbients. AREFormat decoded it onto the entities
	// record; expose it on the area header the Map reads (Map.js:304/:315–322) —
	// without this every area fell back to a zero SongList, i.e. songlist row 0
	// (G3Blank, a silent track) instead of the area's real playlist.
	if (!header.songs && entities?.songs) header.songs = entities.songs;
	const services = {
		area: header,
		areaEntities: entities,
		// Map's ctor takes the built props (Map.cpp:187–191); the ARE importer is what
		// makes them (MakeTileProps, :192–269 above) — Map never packs terrain itself.
		tileProps,
		gameData,
		game,
		hasFeature,
		// AREImporter.cpp:292–311 — V9.1 areas resolve `OrigAreaDifficulty` against the
		// average party level into `AreaDifficulty` (1 = level2 block allowed, 2 = the low
		// byte threshold reached, 4 = the high byte reached). The inverted trigger and
		// IniSpawn.2da's difficulty switch both read it, and the port never supplied it, so
		// every V9.1 area behaved like difficulty 0 (nothing gated, nothing selected).
		// A short header has no such dword: upstream resets AreaDifficulty to 0 (:292) and
		// never touches it again, so ARE V1.0 areas must stay at 0 (wave-13 S2-02).
		origAreaDiff: header.origAreaDifficulty ?? 0,
		AreaDifficulty:
			header.origAreaDifficulty === undefined ? 0 : areaDifficulty(header.origAreaDifficulty, game),
		AreaType: header.areaType ?? 0,
		// GetSongs (AREImporter.cpp:474–511) builds the main-ambient list; the ARE
		// ambient records (GetAmbient :1216–1253) are appended after them (:1589–1592)
		ambients: [...getSongs(header.songs), ...(entities?.ambients ?? []).map(toAmbient)],
	};
	// boot-injected map seams (UpdateActorState / gameControl / scriptRuntime). Copied by
	// descriptor, not spread, so live accessors (core->DitherSprites) stay live
	Object.defineProperties(services, Object.getOwnPropertyDescriptors(deps.mapServices ?? {}));
	if (!tileMap) {
		// AREImporter.cpp:387/:1445 — upstream also fails the load (return false); the port
		// tolerates a null host-injected tileMap (tests mount areas without one), so log only.
		Log(LogLevel.ERROR, "AREImporter", "No tile map available.");
	}
	const map = new AreaMap(name, tileMap, services);
	// AREImporter.cpp:1478 — `map->LastSaveTime = LastSave`, the header dword the parser used
	// to read and drop. A library area keeps its own stamp (PutHeader :1803 writes it back).
	map.LastSaveTime = header.lastSave >>> 0;

	// AREImporter.cpp:1509–1514,1592 — reverb id read after the song block; 0 → invalid
	// (area-type heuristic); then map->SetAmbients(ambients, reverbID)
	let reverbID = header.songs?.reverbID ?? 0;
	if (reverbID === 0) reverbID = EFX_PROFILE_REVERB_INVALID;
	map.setAmbients?.(map.ambients, reverbID);

	// The object order is GemRB's GetMap order (AREImporter.cpp:1520–1627): infoPoints (:1522),
	// containers (:1527), doors (:1532), spawnpoints (:1537), actors (:1546), animations (:1553),
	// entrances (:1560), variables (:1577), ambients (:1589), automap notes (:1595), traps (:1600),
	// tiles (:1607), the explored bitmap (:1612), wallgroups (:1618) and the authored door state
	// (:1620) last, "so actors can be bumped if needed". Three families are folded into the Map
	// constructor instead of a mount call here, because they arrive on the loaded record:
	// spawnpoints (Map.js:390), the explored bitmap (Map.js:409–416) and the ambients
	// (`services.ambients`, set at :262 above); wallgroups come from the WED through
	// Map.setWallGeometry (Map.js:2025). Tiles stay where upstream mounts them (:1607, after the
	// traps), not first: the order is the law even where the lists are disjoint.
	// AREImporter.cpp:1490–1496 — an IWD2 area with an empty Script field gets its own resource
	// name as the script name ("this works only in the iwd branch of the games"), unless the area
	// is being loaded as a library. Then the script runs from the last slot (:1498–1503).
	// The "NONE" test is a port addition: GemRB would build a GameScript for the literal resref,
	// which neither loads nor runs; the port keeps the empty-script outcome instead of logging a
	// failed resource open for every such area (rule 12 would otherwise fire once per area).
	let areaScript = header.scriptName ?? "";
	const useAsLibrary = map.services.useAsLibrary ?? map.services.config?.UseAsLibrary ?? false;
	if (!areaScript && hasFeature?.(GFFlags.FORCE_AREA_SCRIPT) && !useAsLibrary) areaScript = name;
	if (map.services.scriptRuntime && areaScript && areaScript.toUpperCase() !== "NONE") {
		map.setScript(areaScript, 7 /* MAX_SCRIPTS - 1 */);
	}

	// AREImporter.cpp:606–690: regions are live scriptables, not just host
	// polygons. Mount before doors so Door::UpdateDoor can link its region.
	for (const e of entities.infoPoints ?? []) tileMap?.addInfoPoint(e, map);

	// AREImporter.cpp:694–791: containers are scriptables with their own
	// inventory. The host projects this same inventory for its temporary loot UI.
	for (const e of entities.containers ?? []) {
		// GetContainer (AREImporter.cpp:694–791): the outline polygon, when it has vertices.
		// DEVIATION (wave-14 S3-05): upstream builds a Gem_Polygon for any non-zero count
		// (AREImporter.cpp:757–768), but Gem_Polygon asserts >= 3 vertices, a valid bbox and
		// `BBox.h >= 1` (Polygon.cpp:14–25), i.e. a malformed outline aborts upstream. The port
		// keeps the container and drops only the unusable outline, matching the WED reader's
		// r1741 shape; recorded in decisions.md.
		const outline =
			e.polygon?.length >= 3 && e.bbox.w > 0 && e.bbox.h > 0
				? new GemPolygon(
						e.polygon.map((p) => new Point(p.x, p.y)),
						new Region(e.bbox.x, e.bbox.y, e.bbox.w, e.bbox.h),
					)
				: null;
		const c = map.addContainer(e.name, e.type, outline);
		c.OriginalName = e.name; // AREImporter.cpp:769
		c.Pos = new Point(e.pos.x, e.pos.y);
		c.BBox = new Region(e.bbox.x, e.bbox.y, e.bbox.w, e.bbox.h);
		c.LockDifficulty = e.lockDifficulty;
		c.Flags = e.flags;
		c.TrapDetectionDiff = e.trapDetectionDifficulty;
		c.TrapRemovalDiff = e.trapRemovalDifficulty;
		c.Trapped = e.trapped;
		c.TrapDetected = e.trapDetected;
		c.TrapLaunch = new Point(e.launchPos.x, e.launchPos.y);
		c.KeyResRef = e.keyResRef;
		c.OpenFail = e.openFailureText;
		for (const item of (entities.items ?? []).slice(e.itemIndex, e.itemIndex + e.itemCount)) {
			const raw = new CREItem();
			raw.ItemResRef = item.resref;
			raw.Expired = item.expired;
			raw.Usages = [...item.usages];
			raw.Flags = item.flags;
			// c->AddItem(core->ReadItem(str)) (AREImporter.cpp:781): random treasure, SanitizeItem
			const instance = readItem(raw, readSvc);
			if (instance) c.addItem(instance);
		}
		if (e.script && e.script.toUpperCase() !== "NONE" && map.services.scriptRuntime) {
			c.services.scriptRuntime = map.services.scriptRuntime;
			c.setScript(e.script, 0);
		}
	}

	// AREImporter.cpp:793–984: engine doors own the flags, names, outlines and
	// impeded search cells. The WED tile art is projected separately by the host.
	for (const e of entities.doors ?? []) {
		const door = new Door({ ...map.services, hasFeature: hasFeature ?? coreHasFeature });
		door.setScriptName(e.longName);
		door.OriginalName = e.longName; // AREImporter.cpp:942
		door.setName(e.shortName);
		door.setMap(map);
		// AREImporter.cpp:909–916 — the IWD2 workaround: two ar6051 doors act as switches and
		// their traps are detectable in the original engine, yet the flag is missing from the
		// data while the records are marked detected ("it's just bonkers"). Forced here, after
		// the WED indices and the REVERSE_DOOR flip, exactly where upstream forces them.
		const switchDoor = e.longName === "AR6051_Lava_Switch" || e.longName === "AR6051_Acid_Switch";
		door.Flags = switchDoor ? e.flags | DOOR_DETECTABLE : e.flags;
		door.BBox = new Region(e.openedBBox.x, e.openedBBox.y, e.openedBBox.w, e.openedBBox.h);
		door.ClosedBBox = new Region(e.closedBBox.x, e.closedBBox.y, e.closedBBox.w, e.closedBBox.h);
		// DEVIATION (wave-14 S3-05): same Polygon.cpp:14–25 guard as the container outline —
		// upstream constructs the trigger area for any count (AREImporter.cpp:878–901).
		const polygon = (points, bbox) => {
			if (!points || points.length < 3 || bbox.w <= 0 || bbox.h <= 0) return null;
			return new GemPolygon(
				points.map((p) => new Point(p.x, p.y)),
				bbox,
			);
		};
		const openOutline = polygon(e.openPolygon, door.BBox);
		const closedOutline = polygon(e.closedPolygon, door.ClosedBBox);
		door.doorTrigger = new DoorTrigger(openOutline, [], closedOutline, []);
		// AREImporter.cpp:926–938 reads these coordinates directly into SearchmapPoint.
		door.open_ib = (e.openImpeded ?? []).map((p) => new SearchmapPoint(p.x, p.y));
		door.closed_ib = (e.closedImpeded ?? []).map((p) => new SearchmapPoint(p.x, p.y));
		door.toOpen = e.toOpen.map((p) => new Point(p.x, p.y));
		door.LockDifficulty = e.lockDifficulty;
		door.DiscoveryDiff = e.discoveryDifficulty;
		door.TrapDetectionDiff = switchDoor ? 30 : e.trapDetectionDifficulty; // AREImporter.cpp:914
		door.TrapRemovalDiff = e.trapRemovalDifficulty;
		door.Trapped = e.trapped;
		door.TrapDetected = switchDoor ? 0 : e.trapDetected; // AREImporter.cpp:915
		door.TrapLaunch = new Point(e.trapLaunch.x, e.trapLaunch.y);
		door.KeyResRef = e.keyResRef;
		door.LinkedInfo = e.linkedInfo?.replace(/\s/g, "") ?? "";
		door.LockedStrRef = e.openFailureText;
		door.NameStrRef = e.nameStrRef;
		// AREImporter.cpp:961–974 — empty open/close sounds fall back to the
		// defsound.2da defaults (DEF_HOPEN/DEF_HCLOSE for DOOR_SECRET doors).
		const defaults = map.services.gameData?.defaultSounds ?? [];
		const secret = (e.flags & DOOR_SECRET) !== 0;
		door.OpenSound = e.openSound || (secret ? defaults[2] : defaults[0]) || ""; // DEF_HOPEN=2, DEF_OPEN=0
		door.CloseSound = e.closeSound || (secret ? defaults[3] : defaults[1]) || ""; // DEF_HCLOSE=3, DEF_CLOSE=1

		door.Cursor = e.cursor;
		door.hp = e.hp;
		door.ac = e.ac;
		if (e.dialog) door.setDialog(e.dialog);
		if (e.script && e.script.toUpperCase() !== "NONE" && map.services.scriptRuntime)
			door.setScript(e.script, 0);
		// AREImporter.cpp:903–907 — GetDoorIndices(shortName, baseClosed): the door's
		// overlay-0 cells and which run is the closed art, then PST flips the base state.
		// Upstream reads the WED before the door table (:361–422); a caller that has no
		// WED yet (the boot resolves everything in one load) leaves the defaults in place.
		const wed = deps.wed ?? map.services.wed;
		if (wed) {
			const indices = getDoorIndices(wed, e.shortName);
			if (indices) {
				door.setTiles([...indices.tiles]);
				door.closedIndex = Number(
					indices.baseClosed !== Boolean(hasFeature?.(GFFlags.REVERSE_DOOR)),
				);
			}
		}
		tileMap?.addDoor(door);
	}

	// AREImporter.cpp:1091–1171: embedded CRE state wins over an external
	// resource; the area's placement, schedule and nonempty script slots follow.
	// The area entry's non-empty script slots override the CRE's (AREImporter.cpp:1163–1167).
	const scriptSlots = { override: 0, specifics: 2, class: 4, race: 5, general: 6, default: 7 };
	for (const ent of entities.actors ?? []) {
		const actor = ent.embedded
			? ent.embeddedCreature
				? importCreature(ent.embeddedCreature, deps.actorServices ?? {})
				: null // unreadable embedded CRE: skipped (AREImporter.cpp:1098–1102)
			: gameData?.getCreature?.(ent.creResRef);
		if (!actor) {
			Log(LogLevel.ERROR, "AREImporter", "Couldn't read actor: {}!", ent.creResRef); // AREImporter.cpp:1100
			continue;
		}
		// AREImporter.cpp:1105–1110 — PST authors one coaxmetal copy in the mortuary
		// (mrtghost.cre) with MC_KEEP_CORPSE and MC_REMOVE_CORPSE both set while already
		// dead; PST's cleanup never reaches it, so upstream banishes it instead of placing
		// it. `return false` upstream == not added to the map here (r1702 I2).
		if (
			hasFeature?.(GFFlags.PST_STATE_FLAGS) &&
			(actor.getBase(IE.IE_STATE_ID) & IE.STATE_DEAD) !== 0 &&
			(actor.getBase(IE.IE_MC_FLAGS) & IE.MC_REMOVE_CORPSE) !== 0
		) {
			Log(LogLevel.DEBUG, "AREImporter", "banished dead MC_REMOVE_CORPSE actor {}", ent.creResRef);
			continue;
		}
		actor.creResRef = ent.creResRef;
		map.addActor(actor, false);
		actor.setPos(ent.pos);
		const destination = ent.destination ?? ent.pos;
		actor.Destination = new Point(destination.x, destination.y);
		actor.HomeLocation = new Point(destination.x, destination.y);
		actor.maxWalkDistance = ent.maxDistance ?? 0;
		actor.Spawned = ent.spawned ?? 0;
		actor.appearance = ent.schedule ?? actor.appearance;
		// AREImporter.cpp:1122–1127 — AF_NAME_OVERRIDE (== AF_ENABLED, reused by IWD2) or
		// IWD2_SCRIPTNAME: the area entry's variable becomes the scripting name, and the
		// name the CRE carried is kept for the save writer (ignoredFields.origScriptName).
		if (ent.flags & 8 /* AF_NAME_OVERRIDE */ || hasFeature?.(GFFlags.IWD2_SCRIPTNAME)) {
			actor.ignoredFields ??= {};
			actor.ignoredFields.origScriptName = ent.name;
			actor.setScriptName(ent.name);
		}
		// AREImporter.cpp:1128–1152 — IWD2 specific hacks (RULES_3ED): MC flags from the entry's
		// area flags, EA_EVILCUTOFF + MC_ENABLED for an enabled actor, and the difficulty margin
		// that destroys every variant the area's AreaDifficulty does not select (r1962 pins it).
		// W16-S2-01 filed this block as unported against the r1763 snapshot and was right at
		// the time: it landed in r1766, the archive row's own answer (`found-issues-archive.md`,
		// "fixed r1766"; `git log -S AF_SEEN_PARTY` returns that commit alone). Wave-17 S2-02
		// corrected the round number; wave-18 S2-05 dropped the "stale" that contradicted it.
		if (hasFeature?.(GFFlags.RULES_3ED)) {
			if (ent.flags & 2 /* AF_SEEN_PARTY, Map.h:100 */) actor.setMCFlag(IE.MC_SEENPARTY, BitOp.OR);
			if (ent.flags & 4 /* AF_INVULNERABLE */) actor.setMCFlag(IE.MC_INVULNERABLE, BitOp.OR);
			const difficultyMargin = ent.difficultyMargin ?? 0;
			if (ent.flags & 8 /* AF_ENABLED */) {
				actor.BaseStats[IE.IE_EA] = IE.EA_EVILCUTOFF;
				actor.setMCFlag(IE.MC_ENABLED, BitOp.OR);
			} else if (difficultyMargin && !(difficultyMargin & map.AreaDifficulty)) {
				// only enable actors that are difficult enough vs the area difficulty (1/2/4)
				actor.destroySelf();
			}
			// "temporary hack while ar6104 causes pathfinding problems" (:1148–1151); ieVariable
			// and ResRef compare case-insensitively (strnicmp)
			if (
				actor.getScriptName().toLowerCase() === "troll_11" &&
				map.getScriptName().toLowerCase() === "ar6104"
			) {
				actor.destroySelf();
			}
		}
		actor.setOrientation(clampToOrientation(ent.orientation), false);
		actor.TalkCount = ent.talkCount ?? actor.TalkCount;
		if (ent.removalTime !== undefined) actor.Timers.removalTime = ent.removalTime;
		// kept only to write them back (AREImporter.cpp:1051–1061,1081–1087,1153–1156)
		actor.ignoredFields ??= {};
		actor.ignoredFields.difficultyMargin = ent.difficultyMargin ?? 0;
		actor.ignoredFields.maybeStar = ent.maybeStar ? ent.maybeStar.charCodeAt(0) : 0;
		// AREImporter.cpp:1154–1157 — a V1.0 area stores the alt name unconditionally (the
		// ARE writer emits it again at :2267); an EE V9.1 area has no such field.
		if ((map.version ?? header.version) === ARE_V1_0) {
			actor.ignoredFields.altName = ent.altName ?? "";
		}
		if (ent.dialog) actor.setDialog(ent.dialog); // AREImporter.cpp:1161 SetDialog
		if (actor.services.scriptRuntime) {
			for (const [kind, slot] of Object.entries(scriptSlots)) {
				const ref = ent.scripts?.[kind];
				if (ref) actor.setScript(ref, slot);
			}
			if (ent.areaScript)
				actor.setScript(ent.areaScript, 1 /* SCR_AREA, AREImporter.cpp:1081–1083 */);
		}
		actor.refreshEffects();
	}

	// Area animations (AREImporter.cpp:1175 GetAreaAnimation → Map.AddAnimation,
	// height-ordered). The BAM frame pipeline (InitAnimation/AnimationFactory) is
	// the render-fidelity milestone; the host renders the BAM cycle directly from
	// these records meanwhile.
	for (const a of entities.animations ?? []) {
		// AreaAnimation.cpp:46–49 keeps the struct it was built with; the booted game's
		// `gametime.2da` is `map.services.timeStruct` (Interface.cpp:896–917), so an animation
		// must be built with it. Without the seam it fell back to the vendored BG2 table on
		// every game (COREGAME-1): the same numbers for BG2:EE, another game's for IWD2 or PST:EE.
		const anim = new AreaAnimation(null, { timeStruct: map.services.timeStruct });
		anim.Name = a.name;
		anim.BAM = a.bamResRef;
		anim.PaletteRef = a.paletteRef;
		anim.Pos = new Point(a.pos.x, a.pos.y);
		anim.appearance = a.appearance;
		anim.sequence = a.sequence;
		anim.frame = a.frame;
		anim.flags = a.flags;
		// AdjustPSTFlags keeps the raw bits for resave (PutAnimations :2291–2293), so the record
		// carries both the raw and the adjusted value (wave-14 S3-11).
		anim.originalFlags = a.originalFlags ?? a.flags;
		anim.height = a.height;
		// AREImporter.cpp:1188–1191 — IMPLICIT_AREAANIM_BACKGROUND: height += ANI_PRI_BACKGROUND, NoWall (IA-10)
		if (hasFeature(GFFlags.IMPLICIT_AREAANIM_BACKGROUND)) {
			anim.height += ANI_PRI_BACKGROUND;
			anim.flags |= AreaAnimationFlags.NoWall;
		}
		anim.transparency = a.transparency;
		// AREImporter.cpp:1196–1200 — RandStart: frame = RAND(0, startFrameRange-1)
		// (engine RNG via the roll seam); startFrameRange is then cleared unconditionally
		// (never resaved). r1457: was deferred to a Math.random helper.
		if (a.startFrameRange > 0 && a.flags & AreaAnimationFlags.RandStart) {
			anim.frame = (roll ?? coreRoll)(1, a.startFrameRange, -1); // RAND(0, range-1)
		}
		anim.startFrameRange = 0;
		anim.skipcycle = a.skipCycle;
		anim.startchance = a.startChance;
		anim.unknown48 = a.unknown48 ?? 0; // seems utterly unused, but saved (:2302)
		map.addAnimation(anim);
	}

	// Entrances then variables then notes (AREImporter.cpp:1537–1586).
	// Entrances (AddEntranceToMap).
	for (const e of entities.entrances ?? []) {
		// IgnoredGarbage is kept for the save (AREImporter.cpp:1569)
		map.entrances.push({
			name: e.name,
			pos: e.pos,
			face: e.face,
			ignoredGarbage: e.ignoredGarbage,
		});
	}

	// AREImporter.cpp:1572–1584 — a fresh area's empty variable table uses
	// Interface::LoadInitialValues with the area resref; saved locals take precedence.
	if (!entities.variables?.length) {
		if (game?.services?.loadInitialValues) game.services.loadInitialValues(name, map.locals);
		else
			Log(
				LogLevel.DEBUG,
				"AREImporter",
				"Cannot load initial variables for {}: service unavailable",
				name,
			);
	}
	for (const v of entities.variables ?? []) map.locals.set(v.name, v.value);

	getAutomapNotes(map, entities.notes ?? [], hasFeature);

	// GetTrap (AREImporter.cpp:1341–1394). The record uses the one-based missile ID.
	for (const trap of entities.traps ?? []) {
		const projectile = deps.actorServices?.getProjectileByIndex?.((trap.projectileId - 1) >>> 0);
		if (!projectile) continue;
		const queue = deps.actorServices.makeEffectQueue?.() ?? new EffectQueue(projectile.services);
		const useAsLibrary = Boolean(deps.actorServices.useAsLibrary);
		for (const bytes of trap.effects)
			queue.addEffect(importEffect(decodeCreEffect(bytes), { hasFeature, useAsLibrary }));
		projectile.setEffects(queue);
		const caster = game?.findPC(trap.owner + 1);
		if (caster)
			projectile.setCaster(
				caster.getGlobalID(),
				caster.getThiefLevel() || caster.getXPLevel(false),
			);
		if (useAsLibrary) projectile.setState(ProjectileState.AWAITING_TRIGGER);
		const pos = new Point(trap.pos.x, trap.pos.y);
		map.addProjectile(projectile, pos, pos);
	}

	// AREImporter.cpp:1607–1610/1427 — tiled objects (AddTile with null tile indices), mounted
	// twelfth as upstream does, after the traps and before the explored bitmap (:1612).
	for (const t of entities.tiles ?? []) {
		tileMap?.addTile(t.tileset, t.name, t.flags, null, 0, null, 0);
	}

	// AREImporter.cpp:1620–1622: apply the authored door state only after every actor exists
	// ("so actors can be bumped if needed"); locked doors stay locked and the searchmap
	// footprint is painted here, not at door creation.
	for (const door of tileMap?.getDoors?.() ?? [])
		door.setDoorOpen(Boolean(door.isOpen()), false, 0);
	return map;
}

const scriptName = (scriptable, index) => {
	const script = scriptable.Scripts?.[index];
	return script ? (script.getName?.() ?? script.name ?? "") : "";
};
const point = (p) => ({ x: p?.x ?? 0, y: p?.y ?? 0 });
const bbox = (r) => ({ x: r?.x ?? 0, y: r?.y ?? 0, w: r?.w ?? 0, h: r?.h ?? 0 });

/** PutMapnotes (AREImporter.cpp:2359–2402), as the records AREFormat writes. */
function putMapnotes(map, hasFeature) {
	if (!hasPstMapNotes(hasFeature))
		return map.mapnotes.map((mn, i) => ({
			point: { x: mn.Pos.x, y: mn.Pos.y },
			strref: mn.strref >>> 0,
			location: 1,
			color: mn.color,
			id: 11 + i,
		}));
	if (!map.mapnotes.length) return [];
	const scale = noteScale(map);
	const encoding = map.services.textEncoding?.() ?? "windows-1252";
	return map.mapnotes.map((mn) => ({
		smallPoint: {
			x: Math.trunc((mn.Pos.x * scale.small.w) / scale.map.w + 0.5),
			y: Math.trunc((mn.Pos.y * scale.small.h) / scale.map.h + 0.5),
		},
		text: tlkStringFromString(mn.text ?? "", { encoding }),
		readonly: mn.readonly,
		unknowns: mn.unknowns,
	}));
}

/**
 * GetStoredFileSize + PutArea (AREImporter.cpp:1677–2611) for BG2 V1.0 areas: the live map
 * as the record serializeAre lays out, so the ARE layout stays in one writer.
 *
 * The port mounts some area data only on the loaded record the Map keeps
 * (services.area / services.areaEntities): weather, songs, the rest header, the
 * ambients (read live by the ported ambient path, AREImporter.cpp:474–511, and written back
 * from the same record) and the area script name without a script runtime. Those come from that record; everything the game
 * changes at runtime comes from the live objects. Writing tiled objects is pending.
 * @param {import("../../core/Map.js").AreaMap} map
 * @param {{ game?: object, hasFeature?: Function, putActor?: Function }} [services]
 */
export function exportArea(map, services = {}) {
	const hasFeature = services.hasFeature ?? map.services.hasFeature ?? coreHasFeature;
	// core->config.UseAsLibrary (AREImporter.cpp:1803): a library area keeps its own
	// LastSaveTime instead of the running game's clock.
	const useAsLibrary = services.useAsLibrary ?? map.services.useAsLibrary ?? false;
	const header = map.services.area ?? {};
	const loaded = map.services.areaEntities ?? {};
	const writeActor = services.putActor ?? ((actor) => putActor(actor, { ...services, hasFeature }));
	const tileMap = map.getTileMap?.() ?? map.tileMap;
	// this one removes empty heaps and counts items, should be before (:1721–1722)
	map.consolidateContainers();
	const containers = tileMap?.getContainers?.() ?? [];
	const doors = tileMap?.getDoors?.() ?? [];
	const infoPoints = tileMap?.getInfoPoints?.() ?? [];

	// PutVertices (:1984–2024): containers, then doors, then regions share one pool
	const vertices = [];
	const pool = (points) => {
		const first = vertices.length;
		for (const p of points ?? []) vertices.push(point(p));
		return { first, count: (points ?? []).length };
	};
	const containerOutlines = containers.map((c) => pool(c.outline?.vertices));
	const doorOutlines = doors.map((d) => {
		const open = d.openTriggerArea?.() ?? d.doorTrigger?.statePolygon?.(true); // Door::OpenTriggerArea
		const closed = d.closedTriggerArea?.() ?? d.doorTrigger?.statePolygon?.(false); // Door::ClosedTriggerArea
		return {
			open: pool(open?.vertices),
			closed: pool(closed?.vertices),
			openIb: pool(d.open_ib),
			closedIb: pool(d.closed_ib),
		};
	});
	const regionOutlines = infoPoints.map((ip) =>
		ip.outline
			? pool(ip.outline.vertices)
			: pool([ip.BBox.origin ?? { x: ip.BBox.x, y: ip.BBox.y }]),
	);
	const at = (slice) => (slice.count ? slice.first : 0);

	// PutItems + PutContainers (:2026–2100)
	const items = [];
	const containerRecords = containers.map((c, i) => {
		const itemIndex = items.length;
		const count = c.inventory.getSlotCount();
		for (let j = 0; j < count; j++) {
			const ci = c.inventory.getSlotItem(j);
			let flags = ci.Flags >>> 0;
			if (hasFeature(GFFlags.MAGICBIT)) {
				if (flags & IE_INV_ITEM.MAGICAL) flags |= IE_INV_ITEM.UNDROPPABLE;
				else flags &= ~IE_INV_ITEM.UNDROPPABLE;
			}
			items.push({
				resref: ci.ItemResRef.toUpperCase(),
				expired: ci.Expired & 0xffff,
				usages: [0, 1, 2].map((k) => ci.Usages[k] & 0xffff),
				flags: (flags & (IE_INV_ITEM.ACQUIRED - 1)) >>> 0,
			});
		}
		return {
			// PutContainers (AREImporter.cpp:2060) writes `GetOriginalName()` alone — the 32-byte
			// field is the editor's name, not a script name. The fallback saved a heap-composed
			// `heap_77.79` for a pile `Map::GetPile` created at runtime, where GemRB writes zeros
			// (round-48 GP48-1).
			name: c.OriginalName ?? "",
			pos: point(c.Pos),
			type: c.containerType,
			lockDifficulty: c.LockDifficulty,
			flags: c.Flags >>> 0,
			trapDetectionDifficulty: c.TrapDetectionDiff,
			trapRemovalDifficulty: c.TrapRemovalDiff,
			trapped: c.Trapped,
			trapDetected: c.TrapDetected,
			launchPos: point(c.TrapLaunch),
			bbox: bbox(c.BBox),
			itemIndex: count ? itemIndex : 0,
			itemCount: count,
			script: scriptName(c, 0),
			firstIndex: at(containerOutlines[i]),
			vertexCount: containerOutlines[i].count,
			triggerRange: 0, // vertex count is made short
			keyResRef: c.KeyResRef ?? "",
			openFailureText: c.OpenFail >>> 0,
		};
	});

	// PutDoors (:1876–1965). The sounds are "reverted to empty if we sanitized them"
	// (:1921–1932): only the four door rows of defsound.2da count — DEF_HOPEN/DEF_OPEN for the
	// open sound, DEF_HCLOSE/DEF_CLOSE for the close one (defsound.h rows 0–3), not any default
	// sound the table happens to hold (wave-14 S3-06).
	const defaults = services.defaultSounds ?? [];
	const sound = (ref, hiddenRow, plainRow) => {
		const value = String(ref ?? "");
		if (!value) return "";
		const key = value.toUpperCase();
		for (const row of [hiddenRow, plainRow]) {
			const fallback = defaults[row];
			if (fallback && String(fallback).toUpperCase() === key) return "";
		}
		return ref;
	};
	const doorRecords = doors.map((d, i) => {
		const v = doorOutlines[i];
		return {
			longName: d.OriginalName || d.getScriptName(),
			shortName: d.ID,
			flags: d.Flags >>> 0,
			openFirstVertex: at(v.open),
			openVerticesCount: v.open.count,
			closedVerticesCount: v.closed.count,
			closedFirstVertex: at(v.closed),
			openedBBox: bbox(d.OpenBBox ?? d.BBox),
			closedBBox: bbox(d.ClosedBBox),
			openFirstImpeded: at(v.openIb),
			openImpededCount: v.openIb.count,
			closedImpededCount: v.closedIb.count,
			closedFirstImpeded: at(v.closedIb),
			hp: d.hp,
			ac: d.ac,
			openSound: sound(d.OpenSound, 2 /* DEF_HOPEN */, 0 /* DEF_OPEN */),
			closeSound: sound(d.CloseSound, 3 /* DEF_HCLOSE */, 1 /* DEF_CLOSE */),
			cursor: d.Cursor,
			trapDetectionDifficulty: d.TrapDetectionDiff,
			trapRemovalDifficulty: d.TrapRemovalDiff,
			trapped: d.Trapped,
			trapDetected: d.TrapDetected,
			trapLaunch: point(d.TrapLaunch),
			keyResRef: d.KeyResRef ?? "",
			script: scriptName(d, 0),
			discoveryDifficulty: d.DiscoveryDiff,
			lockDifficulty: d.LockDifficulty,
			toOpen: [point(d.toOpen?.[0]), point(d.toOpen?.[1])],
			openFailureText: d.LockedStrRef >>> 0,
			linkedInfo: d.LinkedInfo ?? "",
			nameStrRef: d.NameStrRef >>> 0,
			dialog: d.getDialog?.() ?? "",
		};
	});

	// PutRegions (:2111–2165). ST_PROXIMITY/TRIGGER/TRAVEL (1/2/3) store as 0/1/2.
	const infoRecords = infoPoints.map((ip, i) => ({
		name: ip.OriginalName || ip.getScriptName(),
		type: (ip.Type - 1) & 0xffff,
		bbox: bbox(ip.BBox),
		vertexCount: regionOutlines[i].count,
		firstVertex: regionOutlines[i].first,
		cursor: ip.Cursor,
		destination: (ip.Destination ?? "").toUpperCase(),
		entrance: ip.EntranceName ?? "",
		flags: ip.Flags >>> 0,
		overheadText: ip.StrRef >>> 0,
		trapDetectionDifficulty: ip.TrapDetectionDiff,
		trapRemovalDifficulty: ip.TrapRemovalDiff,
		trapped: ip.Trapped,
		trapDetected: ip.TrapDetected,
		infoLaunchPoint: point(ip.TrapLaunch),
		keyResRef: ip.KeyResRef ?? "",
		script: scriptName(ip, 0),
		usePoint: point(ip.UsePoint),
		// PutInfoPoint's IWD2 tail (:2150–2153) — AlternatePoint travels only for the games that
		// set IWD2_SCRIPTNAME, and only as two dwords before 28 reserved bytes. The record carried
		// it from the reader into the InfoPoint but never back out, so every save wrote 0,0
		// (wave-17 S2-01).
		altPoint: point(ip.AltPoint),
		// PutArea's INFOPOINT_DIALOGS tail (:2149–2160).
		talkPos: point(ip.TalkPos),
		dialogName: ip.DialogName >>> 0,
		dialog: ip.getDialog?.() ?? "",
		enterWav: ip.EnterWav ?? "",
	}));

	// PutActors (:2208–2280): only saved actors; party, familiars and globals live in the GAM
	const actors = [];
	for (let i = 0; i < map.getActorCount(false); i++) {
		const ac = map.getActor(i, false);
		const ignored = ac.ignoredFields ?? {};
		// the reference is kept for save diffing purposes (:2260–2268)
		let creResRef = "";
		if (ac.creVersion === CREVersion.V1_1)
			creResRef = `*${ac.getScriptName().slice(1, 8)}`.toUpperCase();
		const script = (slot) => ac.getScript(slot, true, true) ?? "";
		// only IWD2 writes them all (:2239–2247); the others keep them in the CRE part
		const all = ac.creVersion === CREVersion.V2_2;
		actors.push({
			name: ignored.origScriptName ?? "",
			pos: point(ac.Pos),
			destination: point(ac.HomeLocation),
			flags: 0, // used fields flag always 0 for saved areas
			spawned: ac.Spawned & 0xffff,
			maybeStar: ignored.maybeStar ? String.fromCharCode(ignored.maybeStar) : "",
			difficultyMargin: ignored.difficultyMargin ?? 0,
			animationID: 0,
			orientation: ac.getOrientation(),
			removalTime: ac.Timers.removalTime >>> 0,
			maxDistance: ac.maxWalkDistance & 0xffff,
			schedule: ac.appearance >>> 0,
			talkCount: ac.TalkCount >>> 0,
			dialog: "", // resolved and stored in the CRE part
			scripts: {
				override: all ? script(0) : "",
				general: all ? script(6) : "",
				class: all ? script(4) : "",
				race: all ? script(5) : "",
				default: all ? script(7) : "",
				specifics: script(2),
			},
			areaScript: script(1), // written by V9.1 alone (:2263–2265)
			creResRef,
			altName: ignored.altName ?? "",
			embedded: true,
			embeddedCre: writeActor(ac),
		});
	}

	// PutAnimations (:2282–2314)
	const animations = (map.animations ?? []).map((an) => {
		let height = an.height;
		let flags = an.flags;
		if (hasFeature(GFFlags.IMPLICIT_AREAANIM_BACKGROUND)) {
			height -= ANI_PRI_BACKGROUND;
			flags &= ~AreaAnimationFlags.NoWall;
		}
		if (hasFeature(GFFlags.AUTOMAP_INI))
			flags =
				(an.originalFlags & ~AreaAnimationFlags.Active) | (an.flags & AreaAnimationFlags.Active);
		return {
			name: an.Name,
			pos: point(an.Pos),
			appearance: an.appearance >>> 0,
			bamResRef: an.BAM,
			sequence: an.sequence,
			frame: an.frame,
			flags: flags >>> 0,
			height,
			transparency: an.transparency,
			startFrameRange: an.startFrameRange,
			startChance: an.startchance,
			skipCycle: an.skipcycle,
			paletteRef: an.PaletteRef ?? "",
			unknown48: an.unknown48 ?? 0,
		};
	});

	// PutSpawns (:2167–2201), PutEntrances (:2316–2326), PutVariables (:2328–2338)
	const spawns = map.spawns.map((sp) => ({
		name: sp.name,
		pos: point(sp.pos),
		creatures: [...sp.creatures],
		difficulty: sp.difficulty,
		frequency: sp.frequency,
		method: sp.method,
		spawnDuration: sp.spawnDuration,
		randomWalkDistance: sp.randomWalkDistance,
		otherWalkDistance: sp.otherWalkDistance,
		maximum: sp.maximum,
		enabled: sp.enabled,
		appearance: sp.appearance,
		dayChance: sp.dayChance,
		nightChance: sp.nightChance,
	}));
	const entrances = map.entrances.map((e) => ({
		name: e.name,
		pos: point(e.pos),
		face: e.face,
		ignoredGarbage: e.ignoredGarbage,
	}));
	const variables = [...map.locals.keys()].map((key) => ({
		name: key.toUpperCase(),
		value: map.locals.get(key) >>> 0,
	}));

	// PutAmbients (:2340–2366): only the saved ones
	const ambients = (map.ambients ?? loaded.ambients ?? [])
		.filter((am) => !(am.flags & IE_AMBI_NOSAVE))
		.map((am) => ({ ...am, origin: point(am.origin), sounds: [...(am.sounds ?? [])] }));

	const notes = putMapnotes(map, hasFeature);

	// GetSortedTraps/PutEffects/PutTraps (AREImporter.cpp:2404–2474). The map
	// inserts equal-height projectiles first, so GemRB writes the traps in reverse.
	const traps = [];
	const game = services.game ?? map.services.game;
	for (let entry = map.getNextTrap(0); entry.trap; entry = map.getNextTrap(entry.iter)) {
		const pro = entry.trap;
		const queue = pro.getEffects();
		const effects = [];
		for (
			let saved = queue.getNextSavedEffect();
			saved;
			saved = queue.getNextSavedEffect(saved.next)
		)
			effects.push(putEffectV2(saved.effect, { hasFeature }));
		const resref = pro.getName().toUpperCase();
		const caster = game?.getActorByGlobalID(pro.getCaster());
		traps.push({
			resref,
			projectileId: pro.getType() + 1,
			frequency: resref === "TRAPBOOM" ? 1 : 0,
			duration: 1,
			pos: point(pro.getDestination()),
			z: 0,
			targetType: IE.EA_EVILCUTOFF,
			owner: caster?.InParty ? caster.InParty - 1 : 0xff,
			effects,
		});
	}
	traps.reverse();

	return {
		name: map.getScriptName(),
		// serializeAre writes the signature from this (PutHeader) and gates PutDoors'
		// linkedInfo variant on AUTOMAP_INI (:876–882).
		version: header.version ?? "AREAV1.0",
		hasAutomapIni: hasFeature(GFFlags.AUTOMAP_INI),
		hasPstMapNotes: hasPstMapNotes(hasFeature),
		hasInfopointDialogs: hasFeature(GFFlags.INFOPOINT_DIALOGS),
		// PutInfoPoint's AlternatePoint half (:2141–2144) — the feature the *reader* already used
		// to place the two dwords, so the writer needs the same flag or an IWD2 area round-trips
		// its info points through 0,0 (wave-17 S2-01).
		hasIwd2Scriptname: hasFeature(GFFlags.IWD2_SCRIPTNAME),
		wedResRef: header.wedResRef ?? map.WEDResRef ?? "",
		// AREImporter.cpp:1803 — UseAsLibrary keeps the area's own stamp; a game save
		// stamps the current GameTime.
		lastSave:
			(useAsLibrary
				? (map.LastSaveTime ?? 0)
				: ((services.game ?? map.services.game)?.gameTime ?? 0)) >>> 0,
		areaFlags: map.AreaFlags >>> 0,
		areaType: map.AreaType,
		rainProbability: header.rainProbability ?? 0,
		snowProbability: header.snowProbability ?? 0,
		fogProbability: header.fogProbability ?? 0,
		lightningProbability: header.lightningProbability ?? 0,
		// the saved area script is in the last script slot (:1846–1852)
		scriptName: scriptName(map, 7) || header.scriptName || "",
		dream1: map.dreams?.[0] ?? "",
		dream2: map.dreams?.[1] ?? "",
		entities: {
			actors,
			infoPoints: infoRecords,
			// PutArea's INFOPOINT_DIALOGS tail (AREImporter.cpp:2140–2151).
			hasInfopointDialogs: hasFeature(GFFlags.INFOPOINT_DIALOGS),
			spawns,
			entrances,
			containers: containerRecords,
			items,
			vertices,
			ambients,
			variables,
			exploredBitmap: map.exploredBitmap
				? new Uint8Array(map.exploredBitmap.data())
				: new Uint8Array(),
			doors: doorRecords,
			animations,
			// PutTiles (AREImporter.cpp:2484–2498) — every tiled object of the area's
			// TileMap, in registry order. The two tile-index dwords are written as 0
			// (:2489,2501 "can't write tiles"), so only the counts travel.
			tiles: Array.from({ length: tileMap?.getTileCount?.() ?? 0 }, (_, i) => tileMap.getTile(i))
				.filter(Boolean)
				.map((t) => ({
					name: t.name ?? "",
					tileset: t.tileset ?? "",
					flags: t.flags ?? 0,
					openCount: t.openCount ?? 0,
					closedCount: t.closedCount ?? 0,
				})),
			songs: loaded.songs ?? null,
			restHeader: map.restHeader ?? null,
			notes,
			traps,
		},
	};
}

/** PutArea (AREImporter.cpp:2549–2605) — the live map as ARE bytes. */
export function putArea(map, services = {}) {
	return serializeAre(exportArea(map, services));
}
