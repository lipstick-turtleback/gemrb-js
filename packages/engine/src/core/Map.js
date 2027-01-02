// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Map.cpp core/Map.h
// Purpose: Area script ticks, actors, regions, movement, exploration, and spawning.
// Readiness: 99% (partial)
// Priority: wave 5
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Map.cpp area script pass and actor/scriptable registries.

import { AudioPreset, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { BitOp, GFFlags, WB } from "@gemrb-js/formats/core/globals.js";
import {
	ieStrRef,
	isStar,
	RESREF_SIZE,
	resRefEquals,
	scriptNameEquals,
	variableEquals,
} from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { error as fatalError, log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Orient } from "@gemrb-js/formats/core/Orientation.js";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import {
	Point,
	Region,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
	SearchmapPoint,
	Size,
} from "@gemrb-js/formats/core/Region.js";
import {
	Color,
	ColorBlack,
	ColorBlue,
	ColorBlueDark,
	ColorGray,
	ColorGreen,
	ColorGreenDark,
	ColorMagenta,
	ColorOrange,
	ColorRed,
	ColorViolet,
	ColorWhite,
	ColorYellow,
} from "@gemrb-js/formats/core/RGBAColor.js";
import { roll as coreRoll, RAND } from "@gemrb-js/formats/core/RNG.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { WMPDirection } from "@gemrb-js/formats/core/WorldMap.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	buildPolygonTable,
	readWallGroups,
} from "@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js";
import { IE_CURSOR } from "../includes/ie_cursors.js";
import { HCStrings } from "../includes/strrefs.js";
import { AREA_TYPE } from "./../plugins/AREImporter/AREFormat.js";
import { AreaAnimation, AreaAnimationFlags } from "./AreaAnimation.js";
import { Bitmap } from "./Bitmap.js";
import {
	distance,
	feet2Pixels,
	personalDistance,
	ScriptableType,
	schedule,
	withinAudibleRange,
	withinRange,
} from "./Core.js";
import { FT, GUIColors } from "./DisplayMessage.js";
import { CELL_SIZE, FogMapData, FogPoint } from "./FogRenderer.js";
import { RestChecks, SELECT_QUIET } from "./Game.js";
import { MAX_VISIBILITY } from "./GameData.js";
import { GroupType, getGroup } from "./GameScript/GSUtils.js";
import { AF_CHASE } from "./GameScript/ScriptFlags.js";
import { DF_FREEZE_SCRIPTS, DF_IN_DIALOG } from "./GUI/GameControlDefs.js";
import { IniSpawn } from "./IniSpawn.js";
import {
	AUTOPAUSE,
	getConfig,
	checkItemType as interfaceCheckItemType,
	getGameControl as interfaceGetGameControl,
	inCutSceneMode as interfaceInCutSceneMode,
} from "./Interface.js";
import { ASI, IE_INV_ITEM } from "./Inventory.js";
import { P_EMPTY, P_FADE, P_GROW, Particles, SP_PATH, SP_SPAWN, SP_TYPE } from "./Particles.js";
import {
	adjustPosition,
	blockSearchMapFor,
	calculateLineEnd,
	calculateLinePath,
	calculateRandomWalkPoint,
	calculateRunAwayPoint,
	clearSearchMapFor,
	getBlockedInRadiusTile,
	getBlockedTile,
	isVisibleLOS,
	isWalkableTo,
	logDebugPathfinder,
	PF,
} from "./PathFinder.js";
import { FindPathRequest, FindPathRequestType } from "./PathFinderRequest.js";
import { PathFinderScheduler } from "./PathFinderScheduler.js";
import { calculateRequestedPath } from "./PathFinderWorker.js";
import { DNJ } from "./Scriptable/Actor.js"; // runtime-only use (cycle-safe) // Game.h:100; runtime-only use (cycle-safe, like Interface.js:92)
import { Container, IE_CONTAINER_PILE } from "./Scriptable/Container.js";
import { DOOR_FOUND, DOOR_OPEN, DOOR_SECRET } from "./Scriptable/Door.js";
import { IE_ANI, MAX_PATH_TRIES } from "./Scriptable/Movable.js";
import {
	CT,
	IF,
	PORTAL_TRAVEL,
	Scriptable,
	TRAP,
	TRIGGER,
	TriggerEntry,
} from "./Scriptable/Scriptable.js";
import { PATH_MAP_FLAGS } from "./Searchmap.js";
import { SPF, Spawn } from "./Spawn.js";
import { TileProperty } from "./TileProps.js";
import { TraversabilityCache } from "./TraversabilityCache.js";
import { BufferFormat, VideoDriver } from "./Video/Video.js";
import { AREVersion } from "./versions.js";

// ieVariable comparison (ie_types.h:103): no case, 32 characters
const sameName = variableEquals;
/** MustSave (Map.cpp:178–186) — a non-party actor that did not come from the GAM
 * (Actor.cpp:6372–6377). */
const mustSave = (actor) => !actor.InParty && !(actor.getInternalFlag() & IF.FROMGAME);
const Priority = Object.freeze({ RunScripts: 0, Display: 1, Ignore: 2 });
export const ADIRF = Object.freeze({ NORTH: 1, EAST: 2, SOUTH: 4, WEST: 8, CENTER: 16 }); // Map.h:105–109
// sparkle types (Map.h:115–118)
export const SPARKLE_PUFF = 1;
export const SPARKLE_EXPLOSION = 2; // not in the original engine
export const SPARKLE_SHOWER = 3;
const immediatePathFinder = new PathFinderScheduler();
const WAITING_SPAWN = SPF.NOSPAWN | SPF.WAIT;
const SPAWN_RANGE = 400; // Map.h:47
// the MAP_DEBUG_FLAGS bits (Map.h:228–245), read through GameControl::DebugFlags
const DEBUG_SHOW_INFOPOINTS = 0x01;
const DEBUG_SHOW_CONTAINERS = 0x02;
const DEBUG_SHOW_DOORS = 0x04;
const DEBUG_SHOW_DOORS_SECRET = 0x08;
const DEBUG_SHOW_DOORS_DISABLED = 0x10;
const DEBUG_SHOW_DOORS_ALL = DEBUG_SHOW_DOORS | DEBUG_SHOW_DOORS_SECRET | DEBUG_SHOW_DOORS_DISABLED;
const DEBUG_SHOW_SEARCHMAP = 0x20;
const DEBUG_SHOW_MATERIALMAP = 0x40;
const DEBUG_SHOW_HEIGHTMAP = 0x80;
const DEBUG_SHOW_LIGHTMAP = 0x0100;
const DEBUG_SHOW_MAPS_ALL =
	DEBUG_SHOW_LIGHTMAP | DEBUG_SHOW_HEIGHTMAP | DEBUG_SHOW_MATERIALMAP | DEBUG_SHOW_SEARCHMAP;
/**
 * Is this IE_DONOTJUMP value a bird's? Port deviation (rule 25, CAGE-DRAW-1): Map.cpp:1035 and
 * :1330 test `& DNJ_BIRD`, which either bit passes. Opcode 184 sets DNJ_FIT alone on creatures
 * placed in tight spots, so the caged animals of AR0700 were drawn over their bars and through
 * the fog. GameControl.cpp:1438 and Actor.cpp:4342 compare with the whole value, as this does.
 */
const isBird = (value) => (value & DNJ.BIRD) === DNJ.BIRD;

const DEBUG_SHOW_WALLS = 0x0200;
const DEBUG_SHOW_WALLS_ANIM_COVER = 0x0400;
const DEBUG_SHOW_WALLS_ALL = DEBUG_SHOW_WALLS | DEBUG_SHOW_WALLS_ANIM_COVER;
const DEBUG_SHOW_FOG_UNEXPLORED = 0x0800;
const DEBUG_SHOW_FOG_INVISIBLE = 0x1000;
const DEBUG_SHOW_FOG_ALL = DEBUG_SHOW_FOG_UNEXPLORED | DEBUG_SHOW_FOG_INVISIBLE;
export const MapDebugFlags = Object.freeze({
	SHOW_INFOPOINTS: DEBUG_SHOW_INFOPOINTS,
	SHOW_CONTAINERS: DEBUG_SHOW_CONTAINERS,
	SHOW_DOORS: DEBUG_SHOW_DOORS,
	SHOW_DOORS_SECRET: DEBUG_SHOW_DOORS_SECRET,
	SHOW_DOORS_DISABLED: DEBUG_SHOW_DOORS_DISABLED,
	SHOW_DOORS_ALL: DEBUG_SHOW_DOORS_ALL,
	SHOW_SEARCHMAP: DEBUG_SHOW_SEARCHMAP,
	SHOW_MATERIALMAP: DEBUG_SHOW_MATERIALMAP,
	SHOW_HEIGHTMAP: DEBUG_SHOW_HEIGHTMAP,
	SHOW_LIGHTMAP: DEBUG_SHOW_LIGHTMAP,
	SHOW_MAPS_ALL: DEBUG_SHOW_MAPS_ALL,
	SHOW_WALLS: DEBUG_SHOW_WALLS,
	SHOW_WALLS_ANIM_COVER: DEBUG_SHOW_WALLS_ANIM_COVER,
	SHOW_WALLS_ALL: DEBUG_SHOW_WALLS_ALL,
	SHOW_FOG_UNEXPLORED: DEBUG_SHOW_FOG_UNEXPLORED,
	SHOW_FOG_INVISIBLE: DEBUG_SHOW_FOG_INVISIBLE,
	SHOW_FOG_ALL: DEBUG_SHOW_FOG_ALL,
});
const AF_DREAM = 8; // Map.h:60
const ANI_PRI_BACKGROUND = -9999; // AreaAnimation.h:18
/**
 * DrawDebugOverlay's debug palettes (Map.cpp:1449–1498) — upstream builds them once in a
 * function-static, so the port does the same lazily. Three quirks are kept: the searchmap
 * loop writes the SIDEWALL *index* (`buffer[uint8_t(SIDEWALL)]`, not `buffer[i]`), the
 * material palette copies only its 16 real entries, and the height ramp stops at 254.
 */
let debugPalettes = null;
function debugPalettesFor() {
	if (debugPalettes) return debugPalettes;
	const clear = () => new Color(0, 0, 0, 0);
	const searchMap = Array.from({ length: 256 }, clear);
	searchMap[0] = new Color(128, 64, 64, 128); // index 0 is the blocked tile, red-ish
	for (let i = 1; i < 255; i++) {
		if (i & PATH_MAP_FLAGS.SIDEWALL) {
			searchMap[PATH_MAP_FLAGS.SIDEWALL] = new Color(64, 64, 128, 128); // blues-ish
		} else if (i & PATH_MAP_FLAGS.ACTOR) {
			searchMap[i] = new Color(128, 64, 128, 128); // actor, purple-ish
		} else if ((i & PATH_MAP_FLAGS.PASSABLE) === 0) {
			searchMap[i] = ColorGray; // anything else that is not PASSABLE
		}
	}
	const materialMap = Array.from({ length: 256 }, clear);
	materialMap[0] = ColorBlack; // impassable, light blocking
	materialMap[1] = new Color(0xb9, 0xab, 0x79, 128); // sand
	materialMap[2] = new Color(0x6c, 0x4d, 0x2e, 128); // wood
	materialMap[3] = new Color(0x6c, 0x4d, 0x2e, 128); // wood
	materialMap[4] = new Color(0x84, 0x86, 0x80, 128); // stone
	materialMap[5] = new Color(0, 0xff, 0, 128); // grass
	materialMap[6] = ColorBlue; // water
	materialMap[7] = new Color(0x84, 0x86, 0x80, 128); // stone
	materialMap[8] = ColorWhite; // obstacle, non light blocking
	materialMap[9] = new Color(0x6c, 0x4d, 0x2e, 128); // wood
	materialMap[10] = ColorGray; // wall, impassable
	materialMap[11] = ColorBlue; // water
	materialMap[12] = ColorBlueDark; // water, impassable
	materialMap[13] = new Color(0xff, 0x00, 0xff, 128); // roof
	materialMap[14] = new Color(128, 0, 128, 128); // exit
	materialMap[15] = new Color(0, 0xff, 0, 128); // grass
	const heightMap = Array.from({ length: 256 }, clear);
	for (let i = 0; i < 255; i++) heightMap[i] = new Color(i, i, i, 128);
	debugPalettes = { searchMap, materialMap, heightMap };
	return debugPalettes;
}

const WF_BASELINE = 1; // Polygon.h:53
const WF_DITHER = 2; // Polygon.h:54
const WF_COVERANIMS = 8; // Polygon.h:58
const WF_DISABLED = 0x80; // Polygon.h:64
// PlayAreaSong's function-static silentAreas (Map.cpp:2222): shared by every map for the
// process lifetime, so a reloaded area still remembers it gave up.
const silentAreas = new Set();
// Port addition (NEXTGAME-1): upstream keeps it until the process ends. Here the next game may be another one.
PluginMgr.Get().registerCleanup(() => silentAreas.clear());
// MapReverb.h:9 — MapReverb::id_t is uint8_t; 0xFF marks "no reverb id" (was -1 until r1325).
const EFX_PROFILE_REVERB_INVALID = 0xff;
// DrawPortal's statics (Map.cpp:403–405): the hardcoded PST portal effect and its refresh window.
const PORTAL_RESREF = "EF03TPR3";
const PORTAL_TIME = 15;
const emptyRestHeader = () => ({
	strrefs: new Array(10).fill(0),
	creatureRefs: new Array(10).fill(""),
	creatureNum: 0,
	difficulty: 0,
	duration: 0,
	randomWalkDistance: 0,
	followDistance: 0,
	maximum: 0,
	enabled: 0,
	dayChance: 0,
	nightChance: 0,
});

/** AnimationObjectType (Map.h) — what SelectObject picks next. */
const ObjectType = Object.freeze({
	ACTOR: 0,
	PILE: 1,
	AREA: 2,
	SCRIPTED: 3,
	SPARK: 4,
	PROJECTILE: 5,
});

/**
 * SelectObject (Map.cpp:86–140): the next object of the painter merge. A dead actor
 * candidate wins outright, then any pile, then the lowest height (ties: projectile,
 * spark, area animation, scripted animation, actor). Display-queue actors count as 0.
 */
export function selectObject(actor, q, a, sca, spark, pro, pile) {
	const MAX = 0x7fffffff;
	let actorh = MAX;
	if (actor) actorh = q ? 0 : actor.Pos.y;
	const aah = a ? a.Pos.y + a.getHeight() : MAX;
	const scah = sca ? sca.Pos.y : MAX; // +sca->ZPos
	const spah = spark ? spark.getHeight() : MAX;
	const proh = pro ? pro.getHeight() : MAX;
	// piles should always be drawn last, except if there is a corpse in the way
	if (actor && actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) return ObjectType.ACTOR;
	if (pile) return ObjectType.PILE;
	const lowest = Math.min(proh, spah, aah, scah, actorh);
	if (lowest === proh) return ObjectType.PROJECTILE;
	if (lowest === spah) return ObjectType.SPARK;
	if (lowest === aah) return ObjectType.AREA;
	if (lowest === scah) return ObjectType.SCRIPTED;
	return ObjectType.ACTOR;
}
export { ObjectType as AnimationObjectType };

/**
 * Port deviation (rule 25; PIECEORDER-1): the projectiles as they are drawn, from the top of the map to
 * its bottom. Upstream draws an explosion as one thing at the place of its center (Projectile.cpp:1458–1464),
 * so flames far behind a creature covered it. Here each piece has the height of its own place.
 * @param {any[]} projectiles
 * @returns {{ pro: any, piece: any, getHeight(): number }[]}
 */
export function projectileLayers(projectiles) {
	const layers = [];
	const add = (pro, piece) => {
		const height = (piece ?? pro).getHeight();
		layers.push({ pro, piece, getHeight: () => height });
	};
	for (const pro of projectiles) {
		add(pro, null);
		for (const piece of pro.shownPieces?.() ?? []) add(pro, piece);
	}
	return layers.sort((a, b) => a.getHeight() - b.getHeight());
}

/** A Region from a drawing region that may be a plain {x, y, w, h}. */
const toRegion = (r) =>
	r instanceof Region ? r : new Region(r?.x ?? 0, r?.y ?? 0, r?.w ?? 0, r?.h ?? 0);
const AF_NOSAVE = 1; // Map.h:56

/** MapNote::GetColor table (Map.cpp:158–176) — index 0..8. */
const MAP_NOTE_COLORS = Object.freeze([
	ColorBlack,
	ColorGray,
	ColorViolet,
	ColorGreen,
	ColorOrange,
	ColorRed,
	ColorBlue,
	ColorBlueDark,
	ColorGreenDark,
]);

/** MapNote (Map.h:147–162) — a map note anchored at Pos; a StrRef note resolves
 * its text through core->GetString (Map.cpp:152–156). */
export class MapNote {
	constructor(strref, color, readonly, services = null) {
		this.strref = strref ?? ieStrRef.INVALID;
		this.color = Math.max(0, Math.min(8, color | 0));
		this.text = null;
		this.Pos = new Point();
		this.readonly = Boolean(readonly);
		this.unknowns = [0, 0, 0, 0, 0];
		if (
			typeof this.strref === "number" &&
			this.strref !== Number(ieStrRef.INVALID) &&
			services?.getString
		) {
			this.text = services.getString(this.strref);
		}
	}

	/** MapNote::GetColor (Map.cpp:160–176). */
	getColor() {
		return MAP_NOTE_COLORS[this.color];
	}
}

/** Reported once per map object: a map whose tile grid has not been mounted yet (port addition,
 * `Map.cpp:673–676` — upstream's Map never exists without its TileProps). */
const noTileGridWarned = new WeakSet();

function warnNoTileGrid(map) {
	if (noTileGridWarned.has(map)) return;
	noTileGridWarned.add(map);
	log(
		LogLevel.WARNING,
		"Map",
		`UpdateTraversabilityCache: area ${map.getScriptRef?.() ?? ""} has no tile properties; the cache reports "not updated"`,
	);
}

/**
 * core->GetGameControl() (Interface.h:532), as every Map.cpp call site reads it: the map's
 * seam, then the game's, then the one control `StartGameControl` stored
 * (Interface.cpp:701–710). UE-WR-3: an unset seam used to read `undefined` and silently
 * drop the DF_FREEZE_SCRIPTS gate and the fog/draw gates.
 */
function mapGameControl(map, game = map.game) {
	return (
		map.services?.gameControl ??
		(game ?? map.game)?.services?.gameControl ??
		interfaceGetGameControl()
	);
}

/** core->InCutSceneMode() (Interface.cpp:2457–2468) over the resolved control: the facade's
 * own method where it has one, else the Interface law over the GameControl itself. */
function mapInCutSceneMode(control) {
	if (typeof control?.inCutSceneMode === "function") return control.inCutSceneMode();
	return interfaceInCutSceneMode(() => control);
}

/** Port addition (QUIETLOG-1): a script that still calls somebody who was here has lost nobody. */
function noteGone(map, actor) {
	const name = actor.getScriptName?.();
	if (name && map.goneNames?.size < 500) map.goneNames.add(name);
}

export class AreaMap extends Scriptable {
	constructor(name, tileMap, services = {}) {
		super(ScriptableType.ST_AREA, services);
		this.setScriptName(name);
		// Map.cpp:197 — the ctor assigns the self-reference directly, bypassing the
		// SetMap guard (area is still null before this line).
		this.area = this;
		this.tileMap = tileMap;
		// Map.cpp:187–191 — the ctor takes the props the ARE importer already built
		// (MakeTileProps). The map never assembles terrain itself, and the packed buffer is
		// the only representation (TileProps.h:42–127).
		this.tileProps = services.tileProps ?? null;
		this.actors = [];
		/** Port addition (QUIETLOG-1): who was here and is not any more, by script name; 500 names at most. */
		this.goneNames = new Set();
		this.traversabilityCache = new TraversabilityCache(this); // Map.cpp:195
		this.projectiles = []; // Map.h — active projectiles
		this.mapnotes = []; // Map.h — map notes
		this.SmallMap = services.smallMap ?? null; // Map.h:287 — the MapControl MOS
		this.runQueue = [];
		this.displayQueue = [];
		this.hostilesVisible = false;
		this.lastGoCloser = 0;
		this.masterArea = services.masterArea ?? services.game?.masterArea(name) ?? false; // Map.cpp:198
		this.INISpawn = services.INISpawn ?? null;
		this.Rain = services.Rain ?? services.area?.rainProbability ?? 0;
		this.Snow = services.Snow ?? services.area?.snowProbability ?? 0;
		this.Fog = services.Fog ?? services.area?.fogProbability ?? 0;
		this.Lightning = services.Lightning ?? services.area?.lightningProbability ?? 0;
		this.version = services.version ?? services.area?.version ?? AREVersion.V1_0;
		this.WEDResRef = services.WEDResRef ?? services.area?.wedResRef ?? "";
		this.Background = services.Background ?? null;
		this.BgDuration = services.BgDuration ?? 0;
		this.LastSaveTime = services.LastSaveTime ?? 0;
		this.AreaDifficulty = services.AreaDifficulty ?? 0;
		this.origAreaDiff = services.origAreaDiff ?? this.AreaDifficulty;
		this.SongList = services.SongList ?? services.area?.songs?.songList ?? new Array(10).fill(0);
		this.debugFlags = services.debugFlags ?? 0;
		this.tracking = services.tracking ?? {
			areaName: "",
			text: ieStrRef.INVALID,
			enabled: false,
			difficulty: 0,
		};
		this.animations = services.animations ?? [];
		this.wallPolygons = services.wallPolygons ?? [];
		this.wallGroups = services.wallGroups ?? [];
		this.vvcCells = services.vvcCells ?? [];
		this.particles = services.particles ?? [];
		this.ambients = services.ambients ?? [];
		this.wallStencil = services.wallStencil ?? null;
		this.stencilViewport = services.stencilViewport ?? new Region();
		this.objectStencils = services.objectStencils ?? new Map();
		this.reverb = services.reverb ?? null;
		this.reverbID = services.reverbID ?? EFX_PROFILE_REVERB_INVALID; // Map.h:352
		this.dayAmbients = services.dayAmbients ?? {
			Ambient1: services.area?.songs?.dayAmbients?.ambient1 ?? "",
			Ambient2: services.area?.songs?.dayAmbients?.ambient2 ?? "",
			AmbientVol: services.area?.songs?.dayAmbients?.volume ?? 0,
		};
		this.nightAmbients = services.nightAmbients ?? {
			Ambient1: services.area?.songs?.nightAmbients?.ambient1 ?? "",
			Ambient2: services.area?.songs?.nightAmbients?.ambient2 ?? "",
			AmbientVol: services.area?.songs?.nightAmbients?.volume ?? 0,
		};
		// Map.h — the area type flags (AT_*), loaded from the ARE header.
		this.AreaType = services.AreaType ?? services.area?.areaType ?? AREA_TYPE.UNINITIALIZED;
		this.DayNight = services.DayNight ?? false; // Map.h — current day/night tileset
		this.AreaFlags = services.AreaFlags ?? services.area?.areaFlags ?? 0;
		this.entrances = [];
		this.spawns = (services.spawns ?? services.areaEntities?.spawns ?? []).map(
			(record) => new Spawn(record),
		);
		// AREImporter.cpp:1476–1477. Slot zero is night and slot one is day.
		this.dreams = [services.area?.dream1 ?? "", services.area?.dream2 ?? ""];
		this.restHeader =
			services.restHeader ??
			services.areaEntities?.restHeader ??
			services.area?.restHeader ??
			emptyRestHeader();
		const hasFeature = services.hasFeature ?? services.game?.services.hasFeature;
		this.largeFog = !hasFeature?.(GFFlags.SMALL_FOG);
		const fogSize = this.fogMapSize();
		this.exploredBitmap = fogSize ? new Bitmap(fogSize) : null;
		this.visibleBitmap = fogSize ? new Bitmap(fogSize) : null;
		const explored = services.exploredBitmap ?? services.areaEntities?.exploredBitmap;
		if (this.exploredBitmap && explored) {
			// AREImporter.cpp:1612–1615. Copy only the bytes that fit this map.
			this.exploredBitmap.data().set(explored.subarray(0, this.exploredBitmap.getBytes()));
		}
	}

	/** GetScriptRef (Map.h:435). */
	getScriptRef() {
		return this.getScriptName().slice(0, RESREF_SIZE);
	}

	getTileMap() {
		return this.tileMap;
	}

	/** GetSize (Map.cpp:3000–3003). */
	getSize() {
		return this.tileMap?.getMapSize?.() ?? null;
	}

	/** HasActor (Map.cpp:2571–2579). */
	hasActor(actor) {
		return this.actors.includes(actor);
	}

	/** DeleteActor (Map.cpp:1755–1777): stop, demote a PC to NPC, clear the
	 * search-map footprint, drop the area reference and the object stencil.
	 * Upstream frees the actor unless a store still holds it; JS relies on GC,
	 * so only the store-held case differs (no dead reference on save). */
	deleteActor(idx) {
		const actor = this.actors[idx];
		if (actor) {
			noteGone(this, actor);
			const game = this.game ?? this.services.game;
			actor.stop(); // Map.cpp:1759 just in case
			// game->LeaveParty(actor): a PC is demoted to NPC (Map.cpp:1760–1762)
			(this.services.leaveParty ?? ((a, g) => g?.leaveParty(a)))(actor, game);
			this.clearSearchMapFor(actor); // Map.cpp:1764 frees the feet-circle slot
			actor.setMap(null); // Map.cpp:1766 remove the area reference
			actor.AreaName = ""; // Map.cpp:1767 ResRef::Reset
			this.forgetStencil(actor); // Map.cpp:1768
			// Map.cpp:1770–1772: a store-held actor must survive for the save (JS: GC)
		}
		this.actors.splice(idx, 1); // Map.cpp:1775 remove from the area's list
	}

	/** CountSummons (Map.cpp:1626–1639). */
	countSummons(flags, sex) {
		let count = 0;
		for (const actor of this.actors) {
			if (!actor.validTarget(flags)) continue;
			if (actor.getStat(IE.IE_SEX) === sex) count++;
		}
		return count;
	}

	/** GetProjectileCount (Map.cpp:873–877) — iterator to begin, count returned. — verified, unit-tested (map-verify.test.js). */
	getProjectileCount(iter) {
		if (iter && typeof iter === "object") {
			if ("value" in iter) iter.value = 0;
			else iter.index = 0;
		}
		return this.projectiles.length;
	}

	/** IsProjectileUnique (Map.cpp:844–854). */
	isProjectileUnique(proType) {
		for (const pro of this.projectiles) {
			if (pro.getType() === proType) return false;
		}
		return true;
	}

	/**
	 * AddProjectile (Map.cpp:2468–2494) — the three overloads collapse into
	 * one: a numeric dest is an actor ID (fake targets don't expire the
	 * projectile), a Point is a ground target. Insertion keeps the list
	 * sorted by ascending height.
	 */
	addProjectile(pro, source, dest, fake = false) {
		if (source !== undefined) {
			pro.moveTo(this, source);
			pro.setupZPos();
			pro.setTarget(dest, fake);
		}
		const height = pro.getHeight();
		let i = 0;
		while (i < this.projectiles.length && this.projectiles[i].getHeight() < height) i++;
		this.projectiles.splice(i, 0, pro);
		return pro;
	}

	/**
	 * SeeSpellCast (Map.cpp:3461–3475) — the caster gets the spellcast
	 * trigger. Quirk kept (upstream FIXME): the type split is >=3000 innate,
	 * <2000 priest, else wizard — matching old GemRB behaviour.
	 */
	seeSpellCast(caster, spell) {
		if (caster.Type !== ScriptableType.ST_ACTOR) return;
		let triggerType = TRIGGER.spellcast;
		if (spell >= 3000) triggerType = TRIGGER.spellcastinnate;
		else if (spell < 2000) triggerType = TRIGGER.spellcastpriest;
		caster.addTrigger(new TriggerEntry(triggerType, caster.getGlobalID(), spell));
	}

	/** GetMapNoteCount (Map.h:573). */
	getMapNoteCount() {
		return this.mapnotes.length;
	}

	/** GetMapNote (Map.h:571). */
	getMapNote(i) {
		return this.mapnotes[i];
	}

	/** MapNoteAtPoint (Map.cpp:2790–2799). */
	mapNoteAtPoint(point, radius) {
		for (let i = this.mapnotes.length - 1; i >= 0; i--) {
			if (distance(point, this.mapnotes[i].Pos) < radius) return this.mapnotes[i];
		}
		return null;
	}

	/** MarkVisited (Map.cpp:1713–1722). */
	markVisited(actor) {
		const hasFeature = this.services.hasFeature ?? this.services.game?.services.hasFeature;
		if (actor.InParty && hasFeature?.(GFFlags.AREA_VISITED_VAR)) {
			const key = `${this.getScriptName()}_visited`;
			this.services.game?.locals?.set(key, 1);
		}
	}

	/** GetActorByResource (Map.cpp:2165–2173). */
	getActorByResource(resref) {
		for (const actor of this.actors) {
			if (actor.getScriptName().startsWith(resref)) return actor; // temporarily!
		}
		return null;
	}

	/** GetAllActors (Map.h:447) — the live actor vector, no filtering. */
	getAllActors() {
		return this.actors;
	}

	/** GetAmbients (Map.h:563) — the live ambient list. */
	getAmbients() {
		return this.ambients;
	}

	/** GetAnimationCount (Map.h:413). */
	getAnimationCount() {
		return this.animations.length;
	}

	/** GetFirstAnimation (Map.h:396) — iterator cursor over animations; JS mirrors
	 * the C++ iterator with an index cursor object consumed by getNextAnimation. */
	getFirstAnimation() {
		return { i: 0 };
	}

	/** GetNextAnimation (Map.h:430–437) — returns the entry and advances the cursor. */
	getNextAnimation(iter) {
		if (!iter || iter.i >= this.animations.length) return null;
		return this.animations[iter.i++];
	}

	/** SetWallGroups (Map.h:439–442). */
	setWallGroups(walls) {
		this.wallGroups = walls;
	}

	/** ResetStencilViewport (Map.h:444–447). */
	resetStencilViewport() {
		this.stencilViewport = new Region();
	}

	/** GetActorsInRect (Map.cpp:2185–2199). */
	getActorsInRect(rgn, excludeFlags = 0) {
		const list = [];
		for (const actor of this.actors) {
			if (!actor.validTarget(excludeFlags)) continue;
			// imagine a tiny box inside the circle, but not over the center.
			if (!rgn.pointInside(actor.Pos) && !actor.isOver(rgn.origin)) continue;
			list.push(actor);
		}
		return list;
	}

	/** GetAllActorsInRadius (Map.cpp:1930–1949) — verified, unit-tested (r1605-map-fog-radius.test.js). */
	getAllActorsInRadius(p, flags, radius, see = null) {
		const neighbours = [];
		for (const actor of this.actors) {
			if (!withinRange(actor, p, radius)) continue;
			if (!actor.validTarget(flags, see)) continue;
			// line-of-sight visibility.
			const isLosRequired = !(flags & GA.NO_LOS);
			const isOutOfSight = isLosRequired && !this.isVisibleLOS(actor.Pos, p);
			if (isOutOfSight) continue;
			neighbours.push(actor);
		}
		return neighbours;
	}

	/** GetScriptablesInRect (Map.cpp:1881–1902) — doors/containers/infopoints. */
	getScriptablesInRect(p, radius) {
		const neighbours = [];
		const rect = new Region(p, new Size(0, 0));
		const r = feet2Pixels(radius, 0);
		rect.expandAllSides(r);
		rect.y += Math.floor(r / 4);
		rect.h -= Math.floor(r / 2);
		for (const door of this.tileMap?.getDoors() ?? []) {
			if (door.BBox.intersectsRegion(rect)) neighbours.push(door);
		}
		for (const cont of this.tileMap?.getContainers() ?? []) {
			if (cont.BBox.intersectsRegion(rect)) neighbours.push(cont);
		}
		for (const ip of this.tileMap?.getInfoPoints() ?? []) {
			if (ip.BBox.intersectsRegion(rect)) neighbours.push(ip);
		}
		return neighbours;
	}

	/** WhichEdge (Map.cpp:2715–2737) — the world-map edge of a travel region. */
	whichEdge(s) {
		if (!(this.getBlocked(s) & PATH_MAP_FLAGS.TRAVEL)) {
			log(LogLevel.DEBUG, "Map", "Not a travel region {}?", s); // Map.cpp:2718
			return WMPDirection.NONE;
		}
		const mapSize = this.tileProps.size;
		const tileP = new SearchmapPoint(s);
		tileP.x *= mapSize.h;
		tileP.y *= mapSize.w;
		if (tileP.x > tileP.y) {
			// north or east
			if (mapSize.w * mapSize.h > tileP.x + tileP.y) return WMPDirection.NORTH;
			return WMPDirection.EAST;
		}
		// south or west
		if (mapSize.w * mapSize.h < tileP.x + tileP.y) return WMPDirection.SOUTH;
		return WMPDirection.WEST;
	}

	/** AnyPCSeesEnemy (Map.cpp:1737–1748) — a visible scheduled enemy exists. */
	anyPCSeesEnemy() {
		const game = this.game ?? this.services.game;
		const gametime = game?.gameTime ?? 0;
		for (const actor of this.actors) {
			if (actor.Modified[IE.IE_EA] >= IE.EA_EVILCUTOFF) {
				if (this.isVisible(actor.Pos) && actor.schedule(gametime, true, game?.time)) return true;
			}
		}
		return false;
	}

	/** GetRandomEnemySeen (Map.cpp:3485–3507) — a random visible enemy of origin. */
	getRandomEnemySeen(origin) {
		const type = getGroup(origin);
		if (type === GroupType.Neutral) return null; // no enemies
		const flags = GA.NO_HIDDEN | GA.NO_DEAD | GA.NO_UNSCHEDULED | GA.NO_SELF;
		const neighbours = this.getAllActorsInRadius(
			origin.Pos,
			flags,
			origin.getVisualRange(),
			origin,
		);
		// upstream indexes an empty vector here; nobody to pick is the defined outcome
		if (neighbours.length === 0) return null;
		const victim = neighbours[RAND(0, neighbours.length - 1)];
		if (type === GroupType.PC) {
			if (victim.getStat(IE.IE_EA) >= IE.EA_EVILCUTOFF) return victim;
		} else if (victim.getStat(IE.IE_EA) <= IE.EA_GOODCUTOFF) {
			return victim;
		}
		return null;
	}

	/** GetPile (Map.cpp:3230–3247) — the ground pile in this point's searchmap cell. */
	getPile(position) {
		const smPos = new SearchmapPoint(position);
		const pileName = `heap_${smPos.x}.${smPos.y}`;
		const center = smPos.toNavmapCenter();
		// Map.cpp:3238 — `TMap->GetContainer(center, IE_CONTAINER_PILE)`, the *bounding-box*
		// lookup (TileMap.cpp:175–197). `GetContainerByPosition` (TileMap.cpp:199–222) is the
		// exact-`Pos` form, so a cell that already held a shipped ARE pile answered "none" and
		// every item dropped there became a second `heap_x.y` the loot window never showed
		// (found-issues INFOPOINTS-DOORS-1).
		let container = this.tileMap?.getContainer(center, IE_CONTAINER_PILE);
		if (!container) {
			// upstream calls the map's own AddContainer (Map.cpp:3255–3268), not a seam
			container = this.addContainer(pileName, IE_CONTAINER_PILE, null);
			if (!container) return null;
			container.setPos?.(center);
			// bounding box covers the search square.
			const upperLeft = smPos.toNavmapOrigin();
			container.BBox = Region.regionFromPoints(
				upperLeft,
				new Point(upperLeft.x + SEARCHMAP_TILE_WIDTH, upperLeft.y + SEARCHMAP_TILE_HEIGHT),
			);
		}
		return container;
	}

	/** AddItemToLocation (Map.cpp:3249–3253) — drop an item into the ground pile. */
	addItemToLocation(position, item) {
		const container = this.getPile(position);
		container?.addItem?.(item);
	}

	/** GetHeight (Map.cpp:2273–2277) — the search-map elevation at a point. */
	getHeight(p) {
		const tilePos = new SearchmapPoint(p);
		return this.tileProps?.queryElevation?.(tilePos) ?? 0;
	}

	/**
	 * GetLighting (Map.cpp:2279–2283) — the lightmap color at a point.
	 *
	 * `Color GetLighting(…) const` returns a `Color` BY VALUE (Map.h:438), and the
	 * palette entry behind it must never be written: `ApplyGlobalTint(Color&, …)`
	 * (Game.cpp:2311) takes a reference to the caller's copy and `ShaderTint`
	 * modulates it in place, so handing out the live entry let every drawn NoShadow
	 * area animation and every pile multiply the map's palette cell once per frame —
	 * dusk and night decayed it toward black, permanently (found-issues RND-1).
	 */
	getLighting(p) {
		const tilePos = new SearchmapPoint(p);
		const c = this.tileProps?.queryLighting?.(tilePos);
		if (!c) return new Color(255, 255, 255, 255);
		return new Color(c.r, c.g, c.b, c.a);
	}

	/** GetLightLevel (Map.cpp:3429–3438) — perceived brightness (0-100). Upstream returns
	 * unsigned int with C++ truncating division: Math.trunc + >>> 0, not Math.floor. */
	getLightLevel(p) {
		const c = this.getLighting(p);
		const tint = this.services.game?.getStealthTint();
		if (tint) {
			return (
				Math.trunc(((c.r - tint.r) * 114 + (c.g - tint.g) * 587 + (c.b - tint.b) * 299) / 2550) >>>
				0
			);
		}
		return Math.trunc((c.r * 114 + c.g * 587 + c.b * 299) / 2550) >>> 0;
	}

	/**
	 * gamedata->GetStepTime() (GameData.h:225) — ONE resolver upstream: every caller goes
	 * through `core->GetGameData()`, there is no per-map or per-actor step time and no `0`
	 * fallback. `services.stepTime` is the port's harness override for a headless map that has
	 * no game data mounted (tests), documented here rather than hidden in the chain.
	 * @param {object} [actor] kept for call compatibility; the step time never came from an actor
	 * @param {object} [game] the game whose gameData is the canonical source
	 */
	getStepTime(actor, game = this.game) {
		const gameData = game?.services?.gameData ?? this.services.gameData ?? null;
		const stepTime = this.services.stepTime ?? gameData?.getStepTime?.();
		if (stepTime === undefined || stepTime === null) {
			// rule 12 — upstream would dereference core->GetGameData(); the port says so and
			// leaves the movement law with its authored default instead of a silent 0.
			log(
				LogLevel.ERROR,
				"Map",
				"{}: no gameData step time (harness override or GameData missing)",
				this.getScriptName?.() ?? "area",
			);
			return 0;
		}
		return stepTime;
	}

	/** RunAway / RandomWalk (Map.cpp:2679–2692). */
	runAway(actor, threat, length, backAway) {
		if (!this.tileProps || !actor.getSpeed()) return;
		const point = calculateRunAwayPoint(
			this.tileProps,
			actor.Pos,
			threat,
			length,
			actor.getSpeed(),
			actor.circleSize,
			this.getStepTime(actor),
			this.services.randomFlip,
		);
		if (point) {
			// Map.cpp:2686 — (RunAway, s, p, minDistance, this, extraFlags)
			actor.scheduleFindPath(
				FindPathRequestType.RunAway,
				actor.Pos,
				point,
				actor.circleSize,
				this,
				backAway ? PF.BACKAWAY : 0,
			);
		}
	}

	randomWalkStep(actor, radius, rand) {
		if (!this.tileProps) return null;
		const blocks = actor.blocksSearchMap();
		if (blocks) this.clearSearchMapFor(actor);
		try {
			return calculateRandomWalkPoint(
				this.tileProps,
				actor.Pos,
				actor.circleSize,
				radius,
				actor.getSpeed(),
				this.getStepTime(actor),
				rand,
			);
		} finally {
			if (blocks) this.blockSearchMapFor(actor);
		}
	}

	/** GetLinePath (Map.cpp:2694–2697) / GetLineEnd (Map.cpp:2699–2702). */
	getLinePath(start, dest, speed, orientation, flags) {
		return this.tileProps
			? calculateLinePath(this.tileProps, start, dest, speed, orientation, flags)
			: [];
	}

	/** GetLineEnd (Map.cpp:2699–2702). */
	getLineEnd(point, steps, orientation) {
		return this.tileProps ? calculateLineEnd(this.tileProps, point, steps, orientation) : null;
	}

	/** UpdateEffects (Map.cpp:1584–1591). An effect can detach its own actor. */
	updateEffects() {
		for (let index = this.actors.length - 1; index >= 0; index--)
			this.actors[index].refreshEffectsNow();
	}

	/** UpdateScripts (Map.cpp:424–628). Movement, spawn and region primitives are injected. */
	updateScripts(game) {
		this.traversabilityCache.markNewFrame(); // Map.cpp:426
		const hasPCs = this.actors.some((actor) => actor.InParty);
		this.generateQueues(game);
		this.sortQueues();
		if (!hasPCs && !(this.masterArea && this.actors.length)) return;
		if (hasPCs) this.update();
		else this.processActions();

		const control = mapGameControl(this, game);
		if (control?.getDialogueFlags?.() & DF_FREEZE_SCRIPTS) return; // Map.cpp:472
		if (!game.isTimestopActive()) game.timestopper = null;
		const time = game.Ticks;
		const runQueue = this.runQueue;
		const third = this.#isThirdEdition(game);
		for (let index = runQueue.length - 1; index >= 0; index--) {
			const actor = runQueue[index];
			if (actor.getCurrentArea() !== this || game.timeStoppedFor(actor)) continue;
			actor.fxqueue?.cleanup();
			if (
				!game.stateOverrideFlag &&
				!game.stateOverrideTime &&
				actor.getStat(IE.IE_STATE_ID) & IE.STATE_HELPLESS &&
				(!third || actor.getStat(IE.IE_RACE) !== 190)
			) {
				// Port deviation (rule 25; SLEEPDEATH-1): upstream skips one that dies asleep or held as well (Map.cpp:510–513).
				// Its script never learned of the death, and the order it had kept it from dying until it woke. It gets its turn
				// now: what it was about to do is forgotten, its script runs with Die(), and then it is dead.
				if (
					!(actor.InternalFlags & IF.REALLYDIED) ||
					actor.getBase(IE.IE_STATE_ID) & IE.STATE_DEAD
				) {
					actor.InternalFlags &= ~IF.JUSTDIED;
					continue;
				}
				if (actor.InternalFlags & IF.JUSTDIED) actor.clearActions();
			}
			actor.update();
			// First limb of UpdateActorState (Actor.cpp:7917–7921).
			if (actor.InTrap) actor.getCurrentArea()?.clearTrap(actor, actor.InTrap - 1);
			this.services.updateActorState?.(actor);
			actor.setSpeed(false);
			this.#updateMovement(actor, time, game);
		}

		for (let index = this.displayQueue.length - 1; index >= 0; index--)
			this.displayQueue[index].fxqueue?.cleanup();
		for (const door of this.tileMap?.getDoors() ?? []) door.update();
		for (const container of this.tileMap?.getContainers() ?? []) container.update();
		this.#updateInfoPoints(runQueue, control, game);
		this.updateSpawns(game);
		this.generateQueues(game);
		this.sortQueues();
	}

	/** SetPriority (Map.cpp:2388–2425). Visibility comes from the area fog map. */
	#setPriority(actor, game) {
		const stance = actor.getStance();
		const flags = actor.getInternalFlag();
		const scheduled = actor.schedule(game.gameTime, false, game.time);
		if (flags & IF.ACTIVE) {
			if (this.isVisible(actor.Pos) && !actor.getStat(IE.IE_AVATARREMOVAL)) {
				// Map.cpp:2405 hostilesNew |= HandleAutopauseForVisible(actor, !hostilesVisible)
				if (this.handleAutopauseForVisible(actor, !this.hostilesVisible)) this.#hostilesNew = true;
			}
			if (stance === IE_ANI.TWITCH && flags & IF.IDLE) return Priority.Display;
			return scheduled ? Priority.RunScripts : Priority.Ignore;
		}
		if (stance === IE_ANI.TWITCH || stance === IE_ANI.DIE) return Priority.Display;
		const visible = this.isVisible(actor.Pos);
		if (!scheduled || !(visible || actor.forceScriptCheck())) return Priority.Ignore;
		actor.activate();
		if (visible && !actor.getStat(IE.IE_AVATARREMOVAL)) {
			// ActorSpottedByPlayer's avatar/bestiary table lookup (Map.cpp:1666–1680).
			this.actorSpottedByPlayer(actor);
			// Map.cpp:2419 — the same call (audit-pause-2026-12-12 PAU-5: one port, not two)
			if (this.handleAutopauseForVisible(actor, !this.hostilesVisible)) this.#hostilesNew = true;
		}
		return Priority.RunScripts;
	}

	#hostilesNew = false;

	// one-time rule-12 reports for host seams that are absent (r1332)
	#iniSpawnWarned = false;
	#searchMapWarned = false;
	#fogWarned = false;

	#isThirdEdition(game) {
		return (this.services.hasFeature ?? game.svc().hasFeature)(GFFlags.RULES_3ED);
	}

	/** GenerateQueues / SortQueues (Map.cpp:2429–2465). JS preserves insertion order for equal Y. */
	generateQueues(game) {
		this.runQueue = [];
		this.displayQueue = [];
		this.#hostilesNew = false;
		for (let index = this.actors.length - 1; index >= 0; index--) {
			const actor = this.actors[index];
			// CheckOnDeath finalization is injected pending the Actor death port.
			if (actor.getInternalFlag() & IF.CLEANUP || this.services.checkOnDeath?.(actor, game)) {
				this.deleteActor(index);
				continue;
			}
			const priority = this.#setPriority(actor, game);
			if (priority === Priority.RunScripts) this.runQueue.push(actor);
			else if (priority === Priority.Display) this.displayQueue.push(actor);
		}
		this.hostilesVisible = this.#hostilesNew;
	}

	/** SortQueues (Map.cpp:2458–2465) — by descending Y; JS keeps insertion order for ties. */
	sortQueues() {
		const descendingY = (a, b) => b.Pos.y - a.Pos.y;
		this.runQueue.sort(descendingY);
		this.displayQueue.sort(descendingY);
	}

	/** Movement phase (Map.cpp:531–541). Only an expired backoff requests a new path. — verified, unit-tested (map-update.test.js). */
	#updateMovement(actor, time, game) {
		if (actor.getRandomBackoff()) {
			actor.decreaseBackoff();
			if (!actor.getRandomBackoff() && actor.getSpeed() > 0) {
				// Map.cpp:533–537 — the backoff expiry is reported before the re-path so a
				// pathfinder debug build shows why the actor moved again.
				logDebugPathfinder(
					"Map::UpdateScripts",
					"{}: backoff expired at {}, re-pathing to {}",
					actor.getScriptName(),
					`${actor.Pos.x}.${actor.Pos.y}`,
					`${actor.Destination.x}.${actor.Destination.y}`,
				);
				this.#newPath(actor);
			}
			return;
		}
		this.doStepForActor(actor, time, game);
	}

	/** NewPath's guards (Actor.cpp:8336–8354). */
	#newPath(actor) {
		if (this.tileProps) {
			actor.newPath();
			return;
		}
		if (actor.Destination.equals(actor.Pos)) return;
		if (actor.getPathTries() > MAX_PATH_TRIES) {
			actor.clearPath(true);
			actor.resetPathTries();
			return;
		}
		if (this.services.walkToFromNewPath) {
			this.services.walkToFromNewPath(
				actor,
				new Point(actor.Destination.x, actor.Destination.y),
				actor.getInternalFlag(),
				actor.pathfindingDistance,
			);
		} else {
			// no searchmap and no host seam: upstream still runs Actor::NewPath
			// (Actor.cpp:8336–8354) — fall back to it, logged (rule 12)
			log(
				LogLevel.WARNING,
				"Map",
				"No searchmap or walkToFromNewPath seam for {}; falling back to Actor::NewPath",
				actor.getScriptRef?.() ?? "?",
			);
			actor.newPath();
		}
	}

	/** DoStepForActor (Map.cpp:660–671). */
	doStepForActor(actor, time, game) {
		const speed = actor.getSpeed();
		if (
			actor.svc().immobile(actor, game) ||
			!speed ||
			actor.getCurrentArea() !== this ||
			!actor.validTarget(GA.NO_DEAD) ||
			actor.getBase(IE.IE_STATE_ID) & IE.STATE_CANTMOVE
		)
			return;
		if (this.tileProps) actor.doStep(speed, time, game);
		else if (this.services.doStep) this.services.doStep(actor, speed, time);
		else {
			// no searchmap and no host seam: upstream still steps (rule-12 logged fallback)
			log(
				LogLevel.WARNING,
				"Map",
				"No searchmap or doStep seam for {}; falling back to Actor::DoStep",
				actor.getScriptRef?.() ?? "?",
			);
			actor.doStep(speed, time, game);
		}
	}

	/** InfoPoint script phase (Map.cpp:564–624). */
	#updateInfoPoints(runQueue, control, game) {
		const infoPoints = this.tileMap?.getInfoPoints() ?? [];
		for (let index = 0; infoPoints[index]; index++) {
			const info = infoPoints[index];
			if (info.isPortal?.()) this.drawPortal(info, info.Trapped & PORTAL_TRAVEL); // Map.cpp:569–571
			if (info.Flags & TRAP.DEACTIVATED && info.Type !== ScriptableType.ST_TRAVEL) continue;
			if (info.Type !== ScriptableType.ST_TRIGGER) {
				let enteredTrap = false;
				for (let i = runQueue.length - 1; i >= 0; i--) {
					const actor = runQueue[i];
					if (info.Type === ScriptableType.ST_PROXIMITY) {
						if (info.entered?.(actor)) {
							this.services.onDebugEvent?.({ type: "region-enter", region: info, actor });
							actor.setInTrap(index + 1);
							enteredTrap = true;
						}
					} else if (!actor.cannotPassEntrance(info.getGlobalID())) {
						if (control?.getDialogueFlags?.() & DF_IN_DIALOG)
							// Map.cpp:601–607
							this.services.displaymsg?.displayConstantString(
								HCStrings.DialogNoAreaMove,
								GUIColors.WHITE,
								actor,
							);
						else if (info.entered(actor)) this.useExit(actor, info, game);
					}
				}
				// Play the PST specific enter sound (Map.cpp:619–622) — the spatial audio
				// seam is live, so the info point's own EnterWav plays on its channel.
				// Play(ip->EnterWav, Spatial, Actions, ip->TrapLaunch) (Map.cpp:620)
				if (enteredTrap)
					this.services.playSound?.(
						info.EnterWav,
						info.TrapLaunch,
						AudioPreset.SPATIAL,
						SFXChannel.ACTIONS,
					);
			}
			info.update();
		}
	}

	/** AddEntrance / GetEntrance (Map.cpp:2551–2571). */
	addEntrance(name, pos, face) {
		this.entrances.push({ name, pos: new Point(pos.x, pos.y), face: face & 0xffff });
	}

	/** GetEntrance (Map.cpp:2561–2569) + Map.h:507 index overload — names compare
	 * case-insensitively (ieVariable ==). — verified, unit-tested (map-verify.test.js). */
	getEntrance(nameOrIndex) {
		if (typeof nameOrIndex === "number") return this.entrances[nameOrIndex] ?? null;
		return this.entrances.find((entrance) => sameName(entrance.name, nameOrIndex)) ?? null;
	}

	/** GetEntranceCount (Map.h:508) — verified, unit-tested (map-verify.test.js). */
	getEntranceCount() {
		return this.entrances.length;
	}

	/** Entrance placement (Map.cpp:284–330). */
	resolveEntrance(name, direction) {
		const entrance = name ? this.getEntrance(name) : null;
		if (entrance) {
			const { face, pos } = entrance;
			let x = pos.x;
			if (face > Orient.W && face < Orient.E) x -= 32;
			else if (face < Orient.W || face > Orient.E) x += 32;
			return { pos: new Point(x, pos.y), face };
		}
		// Map.cpp:287 — logged by MoveToNewArea for the destination map
		if (name)
			log(LogLevel.ERROR, "Map", "Invalid entrance '{}' for area {}", name, this.getScriptRef());
		const width = (this.tileMap?.XCellCount ?? 0) * 64;
		const height = (this.tileMap?.YCellCount ?? 0) * 64;
		let pos;
		if (direction & ADIRF.NORTH) pos = new Point(width / 2, 64);
		else if (direction & ADIRF.EAST) pos = new Point(width, height / 2);
		else if (direction & ADIRF.SOUTH) pos = new Point(width / 2, height - 64);
		else if (direction & ADIRF.WEST) pos = new Point(0, height / 2);
		else if (direction & ADIRF.CENTER) pos = new Point(width / 2, height / 2);
		else {
			// crashes in original engine (Map.cpp:313–316)
			log(
				LogLevel.WARNING,
				"Map",
				"WARNING!!! EntryPoint '{}' does not exist and direction {} is invalid",
				name,
				direction,
			);
			pos = new Point(width, height);
		}
		return { pos, face: -1 };
	}

	/** MoveToNewArea (Map.cpp:258–354). The port reports whether it issued a movement command. */
	moveToNewArea(newArea, entrance, direction, travel, actor, game) {
		const destination = game.getMap(newArea, false);
		const movingRoster = travel & (CT.GO_CLOSER | CT.SELECTED);
		const eligible = (member, isNPC) =>
			member.getCurrentArea() === this &&
			(!(travel & CT.SELECTED) || member.isSelected()) &&
			(!(isNPC && travel & CT.GO_CLOSER) || member.getStat(IE.IE_EA) < IE.EA_GOODCUTOFF);
		const noActors = () => {
			log(
				LogLevel.WARNING,
				"Map",
				"No eligible actors to travel from {} to {}",
				this.getScriptRef(),
				newArea,
			);
			return false;
		};
		// Oracle order: the `CT_GO_CLOSER` block runs **before** anything looks at the roster
		// (`Map.cpp:266–278`), so the world-map position and the autosave move even when the walk
		// below dispatches nothing. A pre-check here returned first and lost both (round-52
		// WMT52-3); the "nobody eligible" report belongs at the end of the walk, where upstream's
		// own `ActorCount` guard leaves it.
		if (travel & CT.GO_CLOSER) {
			const entry = game.services.getWorldMap?.()?.findNearestEntry(newArea);
			if (entry) game.worldMapArea = entry.AreaName;
			if (destination && !destination.isNoSave()) game.services.autosaveTravel?.();
		}
		if (!destination) {
			// A host resource-cache miss may persist for many ticks while the party stands
			// on an exit. Surface it once per destination, not once per simulation tick.
			this._unavailableDestinations ??= new Set();
			const key = newArea.toUpperCase();
			if (!this._unavailableDestinations.has(key)) {
				this._unavailableDestinations.add(key);
				log(LogLevel.ERROR, "Map", "Invalid map: {}", newArea); // Map.cpp:281
				this.services.onDebugEvent?.({ type: "travel-unavailable", area: newArea, actor });
			}
			return false;
		}
		this._unavailableDestinations?.delete(newArea.toUpperCase());
		const { pos, face } = destination.resolveEntrance(entrance, direction);
		const command = `LeaveArea("${newArea}",[${pos.x}.${pos.y}],${face})`;
		const runtime = this.services.scriptRuntime ?? game.services.scriptRuntime;
		if (!movingRoster) {
			actor.movementCommand(command, runtime);
			return true;
		}
		let dispatched = false;
		for (const roster of [game.pcs, game.npcs]) {
			for (let i = roster.length - 1; i >= 0; i--) {
				const member = roster[i];
				if (!eligible(member, roster === game.npcs)) continue;
				member.movementCommand(command, runtime);
				dispatched = true;
			}
		}
		return dispatched || noActors();
	}

	/** UseExit (Map.cpp:357–395). */
	useExit(actor, info, game) {
		const travel = info.checkTravel(actor, game);
		if (travel === CT.GO_CLOSER) {
			if (this.lastGoCloser < game.Ticks) {
				// Map.cpp:364
				this.services.displaymsg?.displayMsgCentered(HCStrings.WholeParty, FT.ANY, GUIColors.WHITE);
				this.lastGoCloser = game.Ticks + game.time.round_size;
			}
			if (game.everyoneStopped()) info.Flags &= ~TRAP.RESET;
			return;
		}
		if (travel === CT.CANTMOVE || travel === CT.SELECTED) return;
		if (travel !== CT.ACTIVE && travel !== CT.WHOLE && travel !== CT.MOVE_SELECTED) {
			log(LogLevel.ERROR, "Map", "Unknown EveryOne value: {}", travel); // Map.cpp:380
		}
		if (info.Destination) {
			this.moveToNewArea(info.Destination, info.EntranceName, 0, travel, actor, game);
		} else if (info.Scripts[0]) {
			info.addTrigger(new TriggerEntry(TRIGGER.entered, actor.getGlobalID()));
			info.executeScript(1);
			info.processActions();
		}
	}

	/** ClearTrap (Map.cpp:3380–3391). A bbox-only region clears on the next actor-state pass. */
	clearTrap(actor, index) {
		const trap = this.tileMap?.getInfoPoints()[index];
		if (!trap?.outline?.pointIn(actor.Pos)) actor.setInTrap(0);
	}

	/** CanFree (Map.cpp:2600–2629). */
	canFree(game) {
		const actionFlags = (this.services.scriptRuntime ?? game.services.scriptRuntime)?.actionFlags;
		const cutsceneRunner = this.services.getCutsceneRunner ?? game.services.getCutsceneRunner;
		for (const actor of this.actors) {
			if (actor.isInExtendedParty() || actor.getInternalFlag() & IF.USEEXIT) return false;
			const action = actor.getCurrentAction();
			if (action && actionFlags?.[action.actionID] & AF_CHASE) {
				const target = this.getActorByGlobalID(actor.CurrentActionTarget);
				if (target?.InParty) return false;
			}
			if (actor === cutsceneRunner?.() || actor.getStat(IE.IE_MC_FLAGS) & IE.MC_LIMBO_CREATURE)
				return false;
		}
		return true;
	}

	/** AddActor (Map.cpp:1724–1735). */
	addActor(actor, init) {
		actor.AreaName = this.getScriptName();
		if (!this.actors.includes(actor)) this.actors.push(actor);
		if (init) {
			// SetMap owns the searchmap stamping (Actor.cpp:5173) and the
			// first-area equipping init. Upstream never calls SetSpeed in AddActor —
			// speed is derived in SetAnimationID (Actor.cpp:434); the port keeps the
			// call here as the headless stand-in for animation-less actors (recorded
			// deviation W-4 in docs/engine/decisions.md). r1707: the call is now
			// UNCONDITIONAL — it used to depend on `tileProps`, so the same addActor
			// overwrote walkScale on a decoded area and not on a synthetic one.
			actor.setMap(this);
			actor.setSpeed(false);
			this.markVisited(actor); // Map.cpp:1733 (AREA_VISITED_VAR globals)
			this.services.markVisited?.(actor, this); // host observer seam
		}
	}

	/** RemoveActor (Map.cpp:2581–2597). Queued actions survive the area change. */
	removeActor(actor) {
		const index = this.actors.lastIndexOf(actor);
		if (index < 0) {
			log(LogLevel.WARNING, "Map", "RemoveActor: actor not found?"); // Map.cpp:2595
			return;
		}
		noteGone(this, actor);
		actor.clearPath(true);
		this.clearSearchMapFor(actor);
		actor.setMap(null);
		actor.AreaName = "";
		this.actors.splice(index, 1);
	}

	/** Port addition (QUIETLOG-1): was somebody of this scripting name here, and is gone or lies dead? */
	hadActor(name) {
		// the areas of V9.1 have a set of creatures for each strength of the party, and their scripts name them all
		if (this.AreaDifficulty) return true;
		for (const gone of this.goneNames) if (scriptNameEquals(gone, name)) return true;
		return this.actors.some((actor) => scriptNameEquals(actor.getScriptName?.(), name));
	}

	/**
	 * ClearSearchMapFor / BlockSearchMapFor (Map.cpp:683–691) — one unconditional limb
	 * each: `tileProps` is a by-value member upstream, so there is no "no search map"
	 * state and every caller paints/unpaints the feet circle. The port tolerates an area
	 * whose tile properties were never decoded, but says so once per map instead of
	 * forwarding to a seam no host provides (the former `else` made both total, silent
	 * no-ops — r1707, rule 12).
	 */
	#noTileProps(what) {
		if (this.#searchMapWarned) return;
		this.#searchMapWarned = true;
		log(
			LogLevel.WARNING,
			"Map",
			`${what}: area ${this.getScriptRef?.() ?? ""} has no tile properties; actor footprints not painted`,
		);
	}

	#noFogBitmap() {
		if (this.#fogWarned) return;
		this.#fogWarned = true;
		log(
			LogLevel.WARNING,
			"Map",
			`UpdateFog: area ${this.getScriptRef?.() ?? ""} has no fog bitmap; only the actor/spawn pass runs`,
		);
	}

	/** ClearSearchMapFor (Map.cpp:688–691). */
	clearSearchMapFor(actor) {
		if (!this.tileProps) return this.#noTileProps("ClearSearchMapFor");
		clearSearchMapFor(this.tileProps, this.actors, actor, this.game);
	}

	blockSearchMapFor(actor) {
		if (!this.tileProps) return this.#noTileProps("BlockSearchMapFor");
		blockSearchMapFor(this.tileProps, actor);
	}

	/** AdjustPosition (Map.cpp:2673–2676) — nudge a blocked goal to the nearest free tile. */
	adjustPosition(point, radius = new Size(), size = -1) {
		if (this.tileProps)
			adjustPosition(this.tileProps, point, radius, size, this.services.randomFlip);
		else this.services.adjustPosition?.(point, radius, size);
	}

	/** GetBlocked / GetBlockedTile / GetBlockedInRadius (Map.cpp:2287–2303). */
	getBlocked(point) {
		return this.getBlockedTile(new SearchmapPoint(point));
	}

	/** GetBlockedTile (Map.cpp:2293–2296). */
	getBlockedTile(point) {
		return this.tileProps ? getBlockedTile(this.tileProps, point) : PATH_MAP_FLAGS.IMPASSABLE;
	}

	/** GetBlockedInRadius (Map.cpp:2299–2302). */
	getBlockedInRadius(point, size, stopOnImpassable = true) {
		return this.tileProps
			? getBlockedInRadiusTile(this.tileProps, new SearchmapPoint(point), size, stopOnImpassable)
			: PATH_MAP_FLAGS.IMPASSABLE;
	}

	getPathFinderScheduler() {
		const scheduler = this.game?.pathFinderScheduler;
		return scheduler?.requestPath ? scheduler : immediatePathFinder;
	}

	pathFinderOptions() {
		return {
			randomFlip: this.services.randomFlip,
			getMilliseconds: this.services.getMilliseconds,
		};
	}

	/** Immediate search against live tile flags (PathFinderScheduler.cpp:766–786). */
	calculateImmediatePath(request) {
		if (!this.tileProps) return [];
		// PathFinderScheduler.cpp:93: one snapshot per tick (TraversabilityCache::Update runs
		// only on the first call after MarkNewFrame), not one per request
		this.updateTraversabilityCache();
		const traversability = this.getTraversabilityCacheData();
		const actor = request.instigatorIdentity;
		if (request.blocksSearchMaps) this.clearSearchMapFor(actor);
		try {
			return calculateRequestedPath(
				traversability,
				this.tileProps,
				request,
				this.pathFinderOptions(),
			);
		} finally {
			if (request.blocksSearchMaps) this.blockSearchMapFor(actor);
		}
	}

	/** Direct query for callers that need the route without submitting a movement order. */
	findPath(
		actor,
		destination,
		minDistance = 0,
		flags = PF.SIGHT,
		retryIgnoringActors = false,
		source = actor.Pos,
	) {
		return this.calculateImmediatePath(
			new FindPathRequest({
				instigatorIdentity: actor,
				instigatorScriptName: actor.getScriptName?.(), // as Movable.cpp:655 PutBasicRequestData
				map: this,
				source,
				destination,
				actorSMPos: actor.SMPos,
				actorCircleSize: actor.circleSize,
				minDistance,
				pathfindingFlags: flags,
				canRePathIgnoringActors: retryIgnoringActors,
				blocksSearchMaps: actor.blocksSearchMap(),
				selfBumpable: actor.validTarget(GA.ONLY_BUMPABLE, null, this.game),
			}),
		);
	}

	/** GetActor name and index overloads (Map.cpp:1951–1967,2075–2087). */
	getActor(indexOrName, flagsOrAny) {
		if (typeof indexOrName === "string") {
			return (
				this.actors.findLast(
					(actor) =>
						scriptNameEquals(actor.getScriptName(), indexOrName) && actor.validTarget(flagsOrAny),
				) ?? null
			);
		}
		return (flagsOrAny ? this.actors : this.actors.filter(mustSave))[indexOrName] ?? null;
	}

	/** GetActor(Point, flags, checker) (Map.cpp:1904–1916). */
	getActorAt(point, flags, checker, game = this.game) {
		return (
			this.actors.find((actor) => actor.isOver(point) && actor.validTarget(flags, checker, game)) ??
			null
		);
	}

	/** GetActorCount (Map.cpp:1969–1981). */
	getActorCount(any) {
		return any ? this.actors.length : this.actors.filter(mustSave).length;
	}

	/** GetActorByScriptName (Map.cpp:2175–2183). This lookup scans forwards. */
	getActorByScriptName(name) {
		return this.actors.find((actor) => scriptNameEquals(actor.getScriptName(), name)) ?? null;
	}

	/** GetActorByGlobalID (Map.cpp:1841–1852). */
	getActorByGlobalID(id) {
		return id ? (this.actors.find((actor) => actor.getGlobalID() === id) ?? null) : null;
	}

	/** GetActorInRadius (Map.cpp:1917–1929) — verified, unit-tested (r1605-map-fog-radius.test.js). */
	getActorInRadius(pos, flags, radius, checker, game) {
		return (
			this.actors.find(
				(actor) =>
					personalDistance(pos, actor) <= radius && actor.validTarget(flags, checker, game),
			) ?? null
		);
	}

	/** GetInfoPointByGlobalID (Map.cpp:1829–1839). */
	getInfoPointByGlobalID(id) {
		return id
			? (this.tileMap?.getInfoPoints().find((info) => info.getGlobalID() === id) ?? null)
			: null;
	}

	/** GetScriptableByGlobalID (Map.cpp:1779–1839). */
	getScriptableByGlobalID(id) {
		if (!id) return null;
		const matches = (entity) => entity.getGlobalID() === id;
		return (
			this.getActorByGlobalID(id) ??
			this.getInfoPointByGlobalID(id) ??
			this.tileMap?.getContainers().find(matches) ??
			this.tileMap?.getDoors().find(matches) ??
			(this.getGlobalID() === id ? this : null)
		);
	}

	/** GetScriptable(Point, flags, checker) (Map.cpp:1860–1878). */
	getScriptable(p, flags, checker = null) {
		const actor = this.getActorAt(p, flags, checker);
		if (actor) return actor;
		for (const door of this.tileMap?.getDoors() ?? []) {
			if (door.isOver(p)) return door;
		}
		for (const cont of this.tileMap?.getContainers() ?? []) {
			if (cont.isOver(p)) return cont;
		}
		for (const ip of this.tileMap?.getInfoPoints() ?? []) {
			if (ip.isOver(p)) return ip;
		}
		return null;
	}

	/** GetScriptableByDialog (Map.cpp:2089–2117). */
	getScriptableByDialog(name) {
		const matches = (entity) => sameName(entity.getDialog(), name);
		const actor = this.actors.find(matches);
		if (actor || !this.svc().hasFeature(GFFlags.INFOPOINT_DIALOGS)) return actor ?? null;
		return (
			this.tileMap?.getInfoPoints().find(matches) ?? this.tileMap?.getDoors().find(matches) ?? null
		);
	}

	/** FogMapSize (Map.cpp:693–699). Synthetic maps can derive the extent from their search grid. */
	fogMapSize() {
		const w =
			this.tileMap?.XCellCount * 2 ||
			Math.ceil(((this.tileProps?.size.w ?? 0) * SEARCHMAP_TILE_WIDTH) / 32);
		const h =
			this.tileMap?.YCellCount * 2 ||
			Math.ceil(((this.tileProps?.size.h ?? 0) * SEARCHMAP_TILE_HEIGHT) / 32);
		return w && h ? new Size(w + Number(this.largeFog), h + Number(this.largeFog)) : null;
	}

	/** IsVisible and IsExplored (Map.cpp:2709–2712,2704–2712). */
	isVisible(pos) {
		return Boolean(
			this.services.getDebugFlags?.() & DEBUG_SHOW_FOG_INVISIBLE ||
				(this.visibleBitmap?.getAt(new FogPoint(pos), false) ?? this.services.isVisible?.(pos)),
		);
	}

	/** IsExplored (Map.cpp:2709–2712) — the fog bit, or always true under the debug flag. */
	isExplored(pos) {
		return Boolean(
			this.services.getDebugFlags?.() & DEBUG_SHOW_FOG_UNEXPLORED ||
				(this.exploredBitmap?.getAt(new FogPoint(pos), false) ?? this.services.isExplored?.(pos)),
		);
	}

	/** FillExplored (Map.cpp:3005–3008) / ExploreTile (Map.cpp:3010–3023). */
	fillExplored(explored) {
		this.exploredBitmap?.fill(explored ? 0xff : 0);
	}

	/** AutoLockDoors (Map.cpp:253–256) — delegate to the tilemap. */
	autoLockDoors(svc = {}) {
		this.tileMap?.autoLockDoors(svc);
	}

	/**
	 * ChangeMap (Map.cpp:3442–3461) — swap the day/night tileset for extended-
	 * night areas; the lightmap/minimap/tileset reload rides a seam. Returns true
	 * only when the area truly changed its tileset.
	 */
	changeMap(dayOrNight) {
		// no need of change if the area is not extended night
		if (!(this.AreaType & AREA_TYPE.EXTENDED_NIGHT)) return false;
		// no need of change if the area already has the right tilemap
		if (this.DayNight === dayOrNight && this.tileMap) return false;
		const ok = this.services.changeMapTileset?.(this, dayOrNight);
		if (!ok && !dayOrNight) {
			// Map.cpp:3449–3457 — invalid night lightmap, fall back to day lightmap. On the
			// success path `DayNight` belongs to the importer (AREImporter.cpp:404, the port's
			// changeMapTerrain in boot.js) and the fallback assigns the *requested* flag, so a
			// failed **day** load must leave it untouched — assigning it here unconditionally
			// defeated the `(DayNight == day_or_night) && GetTileMap()` early-out above
			// (CLK25-02, r2115).
			log(LogLevel.WARNING, "Map", "Invalid night lightmap, falling back to day lightmap.");
			this.services.changeMapTileset?.(this, true);
			this.DayNight = dayOrNight;
		}
		return true;
	}

	/** ExploreTile (Map.cpp:3010–3023) — verified, unit-tested (r1605-map-fog-radius.test.js). */
	exploreTile(point, fogOnly) {
		if (!this.exploredBitmap?.size.pointInside(point)) return false;
		this.exploredBitmap.setPoint(point, true);
		if (!fogOnly) this.visibleBitmap.setPoint(point, true);
		return true;
	}

	/** ExploreMapChunk (Map.cpp:3025–3077) over gamedata->Visibility.Get(): each
	 * perimeter ray from the last, a blocked ray exploring one more sample. */
	exploreMapChunk(pos, range, los, updateSFX = true) {
		if (!this.exploredBitmap) return false;
		const gameData = this.services.gameData ?? this.game?.services.gameData;
		const explore = gameData?.Visibility?.get();
		if (!explore) {
			log(LogLevel.ERROR, "Map", "ExploreMapChunk: no GameData visibility rays");
			return false;
		}
		const end = Math.min(range, MAX_VISIBILITY); // Explore::MaxVisibility
		// Map.cpp:3027–3028 declares `tile` and `fogTile` once and reassigns them per sample;
		// so does the port (ALC-4, audit-render-perf-2026-12-19), instead of two objects per
		// sample. Both are read within the sample only (querySearchMap, Bitmap.setPoint).
		const tile = new SearchmapPoint(0, 0);
		const fogTile = new FogPoint(0, 0);
		let explored = false;
		let p = explore.VisibilityPerimeter;
		while (p--) {
			let pass = 2;
			let block = false;
			let sidewall = false;
			let fogOnly = false;
			for (let i = 0; i < end; i++) {
				const mask = explore.VisibilityMasks[i][p];
				tile.x = pos.x + mask.x; // pos + VisibilityMasks[i][p] (Map.cpp:3042)
				tile.y = pos.y + mask.y;
				// FogPoint(tile) (Map.cpp:3043): the navmap origin, C++ int division by the cell
				fogTile.x = ((tile.x * SEARCHMAP_TILE_WIDTH) / CELL_SIZE) | 0;
				fogTile.y = ((tile.y * SEARCHMAP_TILE_HEIGHT) / CELL_SIZE) | 0;
				if (!los) {
					if (this.exploreTile(fogTile, fogOnly)) explored = true;
					continue;
				}
				if (!block) {
					const type = this.getBlockedTile(tile);
					if (type & PATH_MAP_FLAGS.NO_SEE) {
						block = true;
					} else if (type & PATH_MAP_FLAGS.SIDEWALL) {
						sidewall = true;
					} else if (sidewall) {
						block = true;
						// outdoor doors are automatically transparent (DOOR_TRANSPARENT)
						// as a heuristic, exclude cities to avoid unnecessary shrouding
					} else if (
						type & PATH_MAP_FLAGS.DOOR_IMPASSABLE &&
						this.AreaType & AREA_TYPE.OUTDOOR &&
						!(this.AreaType & AREA_TYPE.CITY)
					) {
						fogOnly = true;
					}
				}
				if (block) {
					pass--;
					if (!pass) break;
				}
				if (this.exploreTile(fogTile, fogOnly)) explored = true;
			}
		}
		if (explored && updateSFX) this.updateFogSoundEffects();
		return explored;
	}

	updateFogSoundEffects() {
		const update = this.services.updateSoundEffects ?? this.game?.services.updateSoundEffects;
		update?.();
	}

	/** UpdateFog (Map.cpp:3079–3111). */
	updateFog() {
		const control = mapGameControl(this);
		// Map.cpp:3082 fills the visible bitmap only when not in cutscene mode. The port
		// used to bail out entirely when the map had no fog bitmap and forward to a seam no
		// host provides, which also skipped the actor/exploration/spawn half below — so
		// TriggerSpawn never fired on such a map (r1707). Guard only the fill.
		if (!mapInCutSceneMode(control)) {
			if (this.visibleBitmap) this.visibleBitmap.fill(0);
			else this.#noFogBitmap();
		}
		let explored = false;
		const potentialSpawns = new Set();
		for (const actor of this.actors) {
			if (!actor.Modified[IE.IE_EXPLORE]) continue;
			const state = actor.Modified[IE.IE_STATE_ID];
			const anims = actor.getAnims();
			if (state & IE.STATE_CANTSEE || !anims) continue; // Map.cpp:3093
			let vis2 = actor.getVisualRange();
			if (state & IE.STATE_BLIND || vis2 < 2) vis2 = 2; // can see only themselves
			if (this.exploreMapChunk(actor.SMPos, vis2 + anims.getCircleSize(), true, false))
				explored = true;
			const spawn = this.getSpawnRadius(actor.Pos, SPAWN_RANGE);
			if (spawn) potentialSpawns.add(spawn);
		}
		if (explored) this.updateFogSoundEffects();
		// Map.cpp:3109–3111 walks a `std::set<Spawn*>`, i.e. pointer order — authored order
		// for sequentially allocated spawns, and independent of which actor was scanned
		// first. A JS Set iterates in insertion (actor) order, which handed the two dice
		// rolls of one fog pass to the wrong points whenever the two orders differed
		// (SPAWN-R25-F2, r2115).
		for (const spawn of this.spawns) {
			if (potentialSpawns.has(spawn)) this.triggerSpawn(spawn);
		}
	}

	/** SpawnCreature (Map.cpp:2812–2859). The budget and count are shared by the spawn point. */
	spawnCreature(pos, ref, radius, walkDistance, budget) {
		const data = this.services.gameData ?? this.game?.services.gameData;
		if (!data) return 0;
		const group = data.getSpawnGroup(ref);
		const first = !budget?.count;
		const level = budget?.difficulty ?? this.game?.getTotalPartyLevel(true) ?? 0;
		if (group && !first && level < group.level) return 0;

		const refs = group?.creatures ?? [ref];
		let spawned = 0;
		for (let index = refs.length - 1; index >= 0; index--) {
			const creature = data.getCreature(refs[index]);
			if (!creature) continue;
			const power = creature.getStat(IE.IE_XP) || 1;
			if (!group && !first && level < power) continue;

			this.addActor(creature, true);
			creature.setPosition(pos, true, radius);
			creature.HomeLocation = new Point(pos.x, pos.y);
			creature.maxWalkDistance = walkDistance;
			creature.Spawned = true;
			creature.refreshEffects();
			if (budget) {
				budget.count++;
				if (!group) budget.difficulty -= power;
			}
			spawned = creature.getGlobalID();
		}
		if (spawned && group && budget) budget.difficulty -= group.level;
		return spawned;
	}

	/** TriggerSpawn (Map.cpp:2861–2906). */
	triggerSpawn(spawn, game = this.game) {
		if (!game || !spawn.enabled || (spawn.method & WAITING_SPAWN) === WAITING_SPAWN) return;
		const time = game.gameTime;
		if (!schedule(spawn.appearance, time, game.time)) return;
		const rand = this.services.rand ?? game.services.rand ?? RAND;
		const chance = game.isDay() ? spawn.dayChance : spawn.nightChance;
		if (rand(0, 99) > chance) {
			this.#waitForSpawn(spawn, game);
			return;
		}
		const budget = { difficulty: spawn.difficulty * game.getTotalPartyLevel(true), count: 0 };
		const { creatures } = spawn;
		// Upstream indexes an empty vector (Map.cpp:2890), which is SIZE_MAX — this guard is a
		// port addition, and rule 12 says a refusal names itself instead of looking like a spawn
		// point that never fires.
		if (creatures.length === 0)
			log(LogLevel.WARNING, "Map", "Spawn point at {} lists no creatures; skipping", spawn.pos);
		else {
			let index = rand(0, creatures.length - 1);
			while (budget.difficulty >= 0 && budget.count < spawn.maximum) {
				if (
					!this.spawnCreature(
						spawn.pos,
						creatures[index],
						new Size(),
						spawn.randomWalkDistance,
						budget,
					)
				)
					break;
				index = (index + 1) % creatures.length;
			}
		}
		if (spawn.method & SPF.ONCE || !(spawn.method & SPF.NOSPAWN)) spawn.enabled = 0;
		else this.#waitForSpawn(spawn, game);
	}

	#waitForSpawn(spawn, game) {
		spawn.nextSpawn = (game.gameTime + spawn.frequency * game.time.defaultTicksPerSec * 60) >>> 0;
		spawn.method |= SPF.WAIT;
	}

	/** AnyEnemyNearPoint (Map.cpp:1641–1664). */
	anyEnemyNearPoint(pos, game = this.game) {
		return this.actors.some(
			(actor) =>
				actor.schedule(game.gameTime, true, game.time) &&
				!(actor.getInternalFlag() & IF.STOPATTACK) &&
				!actor.getStat(IE.IE_AVATARREMOVAL) &&
				distance(actor.Pos, pos) <= SPAWN_RANGE &&
				actor.getStat(IE.IE_EA) > IE.EA_EVILCUTOFF,
		);
	}

	/** AF_NOSAVE gates both travel autosaves and resting (Map.h:56, Game.cpp:1824). */
	isNoSave() {
		return Boolean(this.AreaFlags & AF_NOSAVE);
	}

	/** CheckRestInterruptsAndPassTime (Map.cpp:2936–2998). Returns hours left. */
	checkRestInterruptsAndPassTime(pos, hours, day, game = this.game) {
		const header = this.restHeader;
		const hourSize = game.time.hour_size;
		const rand = this.services.rand ?? game.services.rand ?? RAND;
		if (
			!header?.creatureNum ||
			!header.enabled ||
			!header.maximum ||
			rand(0, 99) >= (day ? header.dayChance : header.nightChance)
		) {
			game.advanceTime(hours * hourSize);
			return 0;
		}

		const data = this.services.gameData ?? game.services.gameData;
		// displaymsg->DisplayString(RestHeader.Strref[idx], GOLD, STRING_FLAGS::SOUND) (Map.cpp:2964,2989)
		const displaymsg = this.services.displaymsg ?? game.services.displaymsg;
		const announce = (strref) =>
			displaymsg
				? displaymsg.displayStringRef(strref, GUIColors.GOLD, STRING_FLAGS.SOUND)
				: log(LogLevel.ERROR, "Map", "Rest interrupt: no displaymsg for strref {}", strref);
		const radius = new Size(20, 20); // Map.cpp:2968,2991.
		const hasFeature = this.services.hasFeature ?? game.services.hasFeature;
		if (hasFeature?.(GFFlags.IWD_REST_SPAWNS)) {
			game.advanceTime(hourSize);
			const index = rand(0, header.creatureNum - 1);
			const ref = header.creatureRefs[index];
			if (!data?.getCreature(ref)) return 0;
			announce(header.strrefs[index]);
			const attempts = Math.max(1, header.maximum + rand(-2, 2)) + Number(Boolean(game.hofMode));
			for (let i = 0; i < attempts; i++) {
				if (!this.spawnCreature(pos, ref, radius, header.randomWalkDistance)) break;
			}
			return hours - 1;
		}

		const budget = {
			difficulty: Math.max(1, game.getTotalPartyLevel(true) * header.difficulty),
			count: 0,
		};
		for (let slept = 0; slept < hours; slept++) {
			const index = rand(0, header.creatureNum - 1);
			const ref = header.creatureRefs[index];
			// GemRB probes the raw CRE before attempting the possibly grouped spawn.
			if (!data?.getCreature(ref)) {
				game.advanceTime(hourSize);
				continue;
			}
			announce(header.strrefs[index]);
			while (budget.difficulty > 0 && budget.count < header.maximum) {
				if (!this.spawnCreature(pos, ref, radius, header.randomWalkDistance, budget)) break;
			}
			return hours - slept;
		}
		return 0;
	}

	/** SpawnsAlive and UpdateSpawns (Map.cpp:2908–2925,2908–2925). */
	updateSpawns(game = this.game) {
		if (!game || !this.spawns.length) return;
		const living = GA.NO_DEAD | GA.NO_UNSCHEDULED;
		if (this.actors.some((actor) => actor.Spawned && actor.validTarget(living, null, game))) return;
		const nearby = living | GA.NO_ENEMY | GA.NO_NEUTRAL;
		for (const spawn of this.spawns) {
			if ((spawn.method & WAITING_SPAWN) !== WAITING_SPAWN) continue;
			if (
				spawn.nextSpawn < game.gameTime &&
				!this.isVisible(spawn.pos) &&
				!this.getActorInRadius(spawn.pos, nearby, SPAWN_RANGE * 2, null, game)
			)
				spawn.method &= ~SPF.WAIT;
		}
	}

	/** GetSpawn (Map.cpp:3114–3122) — name scan, case-insensitive (ieVariable ==). — verified, unit-tested (map-verify.test.js). */
	getSpawn(nameOrIndex) {
		if (typeof nameOrIndex === "number") return this.spawns[nameOrIndex] ?? null;
		return this.spawns.find((spawn) => scriptNameEquals(spawn.name, nameOrIndex)) ?? null;
	}

	/** GetSpawnCount (Map.h:589) — verified, unit-tested (map-verify.test.js). */
	getSpawnCount() {
		return this.spawns.length;
	}

	/** GetSpawnRadius (Map.cpp:3124–3132). First authored spawn inside the strict radius. */
	getSpawnRadius(pos, radius) {
		return this.spawns.find((spawn) => distance(pos, spawn.pos) < radius) ?? null;
	}

	/** IsVisibleLOS (Map.cpp:2305–2308, 2310–2313) — the Point and the SearchmapPoint overloads. */
	isVisibleLOS(from, to) {
		return this.tileProps
			? isVisibleLOS(this.tileProps, from, to)
			: (this.services.isVisibleLOS?.(from, to) ?? false);
	}

	/** IsWalkableTo (Map.cpp:2316–2319, 2321–2325) — the Point and the SearchmapPoint overloads. */
	isWalkableTo(from, to, actorsAreBlocking, caller) {
		return Boolean(
			this.tileProps &&
				isWalkableTo(this.tileProps, from, to, actorsAreBlocking, caller?.circleSize),
		);
	}

	/** GetItemByDialog (Map.cpp:2123–2162) — PST: a party member carrying the item
	 * whose dialog is `resref` gets an invisible surrogate talker spawned beside them
	 * (only dmhead/mertwyn is known). Verified. */
	getItemByDialog(resref) {
		const game = this.services.game;
		const gameData = this.services.gameData;
		// choose the owner of the dialog via passed dialog ref
		if (!resRefEquals(resref, "dmhead")) {
			log(
				LogLevel.WARNING,
				"Map",
				"Encountered new candidate item for GetItemByDialog? {}",
				resref,
			);
			return null;
		}
		const itemref = "mertwyn";
		let i = game?.getPartySize(true) ?? 0;
		while (i--) {
			const pc = game.getPC(i, true);
			const slot = pc.inventory.findItem(itemref, 0);
			if (slot === -1) continue;
			const citem = pc.inventory.getSlotItem(slot);
			if (!citem) continue;
			const item = gameData?.getItem(citem.ItemResRef);
			if (!item) continue;
			if (!resRefEquals(item.Dialog, resref)) {
				gameData.freeItem(item, citem.ItemResRef, false);
				continue;
			}
			gameData.freeItem(item, citem.ItemResRef, false);
			// finally, spawn (dmhead.cre) from our override as a substitute talker
			// the cre file is set up to be invisible, invincible and immune to several things
			const surrogate = gameData.getCreature(resref);
			if (!surrogate) {
				// error is fatal
				fatalError(
					"Map",
					"GetItemByDialog found the right item, but creature is missing: {}!",
					resref,
				);
			}
			const map = pc.getCurrentArea();
			map.addActor(surrogate, true);
			surrogate.setPosition(pc.Pos, false);
			return surrogate;
		}
		return null;
	}

	/** ActorSpottedByPlayer (Map.cpp:1666–1680) — marks the spotted creature known in the bestiary. */
	actorSpottedByPlayer(actor) {
		if (this.services.hasFeature?.(GFFlags.HAS_BEASTS_INI)) {
			let animID = actor.BaseStats[IE.IE_ANIMATION_ID];
			if (this.services.hasFeature?.(GFFlags.ONE_BYTE_ANIMID)) animID &= 0xff;
			const count = this.services.getAvatarsCount?.() ?? 0;
			if (animID < count) {
				const avatar = this.services.getAvatarStruct?.(animID);
				this.services.game?.setBeastKnown?.(avatar?.Bestiary);
			}
		}
	}

	/** AddAnimation (Map.cpp:1570–1582) — verified (insert in height order). */
	addAnimation(src) {
		this.animations ??= [];
		// Map.cpp:1570–1580 stores a copy, and the copy constructor (AreaAnimation.cpp:46–49)
		// delegates to operator=, which calls InitAnimation (:41 → :51–105): that is where
		// the BAM cycles load.
		let anim = src;
		if (src instanceof AreaAnimation) {
			anim = new AreaAnimation(src, {
				getFactoryResource: this.services.getFactoryResource,
				// AreaAnimation.cpp:111 gamedata->GetPalette. `services.getPalette` was never set,
				// so a Palette-flagged animation drew without its palette (CHU-98).
				getPalette: (ref) => this.services.gameData?.getPalette?.(ref) ?? null,
				timeStruct: src.timeStruct,
				films: this.services.films,
			});
		}
		if (this.services.useAsLibrary) {
			this.animations.push(anim);
			return;
		}
		const height = anim.getHeight?.() ?? 0;
		let i = 0;
		while (i < this.animations.length && (this.animations[i].getHeight?.() ?? 0) < height) i++;
		this.animations.splice(i, 0, anim);
	}

	/** AddContainer (Map.cpp:3255–3268). Verified. */
	addContainer(name, cType, outline) {
		const gameData = this.services.gameData ?? this.services.game?.services?.gameData;
		// r2299 (MECH-3): a container reaches the same core seams as every other
		// Highlightable — displaymsg, GetXPBonus, ResetTargetMode, the script runtime —
		// so its bag starts from the map's services, as AREImporter builds a door's
		// (`new Door({ ...map.services })`). The hand-picked bag dropped every lock/trap
		// message ("Missing displaymsg … message dropped") and the lockpick/disarm XP.
		const c = new Container({
			...this.services,
			autopauseTrap: this.services.autopauseTrap,
			game: this.services.game,
			hasFeature: this.services.hasFeature,
			gameData,
			// core->CheckItemType (Inventory.cpp:291) — the container's own inventory
			// (bag search, CountItems) reads it, and containers are not Actors, so no
			// services bundle ever supplied it (the seam defaulted to "never a bag").
			checkItemType: this.services.checkItemType ?? interfaceCheckItemType,
			// Inventory::CalculateWeight and SanitizeItem use gamedata (Inventory.cpp:145–153).
			getItem: (ref, silent) => gameData?.getItem?.(ref, silent) ?? null,
			freeItem: (item, ref, free) => gameData?.freeItem?.(item, ref, free),
		});
		c.setScriptName(name);
		c.containerType = cType;
		c.outline = outline;
		c.setMap(this);
		if (outline) c.BBox = outline.BBox;
		this.tileMap?.addContainer(c);
		return c;
	}

	/**
	 * AddMapNote(point, note) (Map.cpp:277–282) — replace any editable note at the
	 * point, then append the note anchored there. (The text/strref convenience
	 * overloads construct a MapNote and delegate here.)
	 */
	addMapNote(point, noteOrColor, textOrStrref, readonly = false, unknowns = null) {
		// the two AddMapNote overloads — Map.cpp:2763–2778: (point, MapNote) | (point, color, strref|text, readonly[, unknowns]).
		// fx_set_map_note (FXOpcodes.cpp:7152) uses the (point, color, strref) form.
		let note;
		if (typeof noteOrColor === "object" && noteOrColor !== null) {
			note =
				noteOrColor instanceof MapNote
					? noteOrColor
					: new MapNote(noteOrColor.strref, noteOrColor.color, noteOrColor.readonly, this.services);
			if (noteOrColor.text != null) note.text = noteOrColor.text;
			if (noteOrColor.unknowns != null) note.unknowns = noteOrColor.unknowns;
		} else if (typeof textOrStrref === "string") {
			// MapNote(txt, c, readonly, garbage) (Map.cpp:149–153): color clamped in the
			// ctor, and the text is allocated a dynamic strref via core->UpdateString
			// (Interface.cpp:1345–1352 → TLK override). The text stays inline as well so
			// hosts without a writable TLK override still render (r1457 wiring).
			note = new MapNote(ieStrRef.INVALID, noteOrColor, readonly, this.services);
			note.text = textOrStrref;
			if (unknowns) note.unknowns = [...unknowns]; // else the ctor's `garbage {}` zeros
			const ref = this.services?.updateString?.(ieStrRef.INVALID, textOrStrref);
			if (typeof ref === "number" && ref !== ieStrRef.INVALID) note.strref = ref >>> 0;
		} else {
			note = new MapNote(textOrStrref, noteOrColor, readonly, this.services);
		}
		this.removeMapNote(point);
		this.mapnotes.push(note);
		this.mapnotes[this.mapnotes.length - 1].Pos = new Point(point.x, point.y); // Point value copy
	}

	/** AddSpawn (Map.cpp:2541–2550) — verified. */
	addSpawn(name, p, creatures) {
		// GemRB default-constructs then assigns; the JS Spawn ctor is record-based,
		// so seed it with the same fields (Map.cpp:2440–2449).
		const sp = new Spawn({ name, pos: p, creatures });
		// Upstream has a single `Name`, `MakeVariable`'d in the field (Map.cpp:2544), which the
		// ctor already does. The port also wrote an upstream-styled `Name`/`Pos`/`Creatures`
		// that nothing reads: two homes for one name, and the wrong one for any future caller
		// (SPAWN-R25-F3, r2115).
		this.spawns.push(sp);
		return sp;
	}

	/** AddVVCell (Map.cpp:2518–2521, 2523–2529) — verified (insert in height order). */
	addVVCell(vvc) {
		this.vvcCells ??= [];
		let i = 0;
		while (i < this.vvcCells.length && this.vvcCells[i].Pos.y < vvc.Pos.y) i++;
		this.vvcCells.splice(i, 0, vvc);
	}

	/** DrawMap's scripted animation expiry (Map.cpp:1082–1088) — verified, unit-tested (fx-play-vvc.test.js). */
	updateVVCells() {
		const cells = this.vvcCells;
		if (!cells) return;
		for (let i = 0; i < cells.length; ) {
			const cell = cells[i];
			// GemRB's VEF wrapper keeps the orientation of a standalone VVC
			// when passed -1 (VEFObject.cpp:127–130).
			if (cell.updateDrawingState?.(cell.Orientation ?? -1)) {
				cells.splice(i, 1);
				this.forgetStencil(cell.getSingleObject?.() ?? cell);
			} else i++;
		}
	}

	/** AdjustPositionNavmap (Map.cpp:2666–2671) — verified. */
	adjustPositionNavmap(goal, radius = new Size()) {
		const smptGoal = new SearchmapPoint(goal); // C++ int division truncates toward zero
		this.adjustPosition(smptGoal, radius);
		const center = smptGoal.toNavmapCenter();
		goal.x = center.x;
		goal.y = center.y;
		return goal;
	}

	/** Load the WED wall geometry (polygon table + spatial groups) for occlusion
	 * queries (BehindWall / WallsIntersectingRegion). Groups resolve to WallPolygon
	 * objects by polygon index (ReadWallPolygons / GetWallGroups). */
	setWallGeometry(wed) {
		this.wed = wed;
		const { polygons: polys, doorGroups } = buildPolygonTable(
			wed,
			Boolean(this.services.hasFeature?.(GFFlags.PST_STATE_FLAGS)),
		);
		this.wallPolygons = polys;
		this.wallGroups = readWallGroups(wed).map((bucket) =>
			bucket.map((i) => polys[i]).filter(Boolean),
		);
		// Door wall polygons: Port deviation (owner directive 2026-12-11 wording, rule 25;
		// D19-F4, r2109). The oracle hands **every** door the one range left in WEDImporter's
		// members (`WEDImporter.cpp:209–221` reads `ClosedPolyOffset/Count` after the door loop
		// overwrote them, `:262–276`, and `AREImporter.cpp:918–921` takes one group per door),
		// so in a multi-door area all doors share the *last* door's stencil. Per-door ranges are
		// what the data means and what the renderer needs; the deviation is visual only (door
		// wall stencils) and is recorded on mechanics/world/doors.md and in the ledger.
		for (const door of this.tileMap?.getDoors?.() ?? []) {
			const group = doorGroups.get(String(door.ID).toUpperCase());
			if (!group) continue; // GetDoorIndices reports missing WED entries during terrain loading.
			door.doorTrigger.openWalls = group.openWalls;
			door.doorTrigger.closedWalls = group.closedWalls;
			// Door::UpdateDoor uses the stored DOOR_OPEN bit, including REVERSE_DOOR games.
			door.doorTrigger.setState(Boolean(door.Flags & DOOR_OPEN), this);
		}
	}

	/** BehindWall (Map.cpp:2382–2386) — is the point occluded by a wall covering r. */
	behindWall(pos, r) {
		const polys = this.wallsIntersectingRegion(r, false, pos);
		return Boolean(polys.first?.length);
	}

	/** ConsolidateContainers (Map.cpp:3134–3148) — drop empty piles (and their
	 * stencils), counting the items left in every container. Verified. */
	consolidateContainers() {
		let itemcount = 0;
		// CleanupContainer potentially removes the container
		const containers = this.tileMap?.getContainers?.() ?? [];
		let containerCount = containers.length;
		while (containerCount--) {
			const c = containers[containerCount];
			if (this.tileMap?.cleanupContainer?.(c)) {
				this.forgetStencil(c);
				continue;
			}
			itemcount += c.inventory.getSlotCount();
		}
		return itemcount;
	}

	/** DisplayTrackString (Map.cpp:3399–3424) — the tracking skill check and its feedback. */
	displayTrackString(target) {
		// this stat isn't saved; chance: +5% per three levels and +5% per point of wisdom
		let skill = target.getStat(IE.IE_TRACKING);
		let success;
		if (this.services.hasFeature?.(GFFlags.RULES_3ED)) {
			// ~Wilderness Lore check (skill + D20 + WIS modifier) vs (difficulty/5 + 10)
			skill += (target.luckyRoll?.(1, 20, 0) ?? 0) + (target.getAbilityBonus?.(IE.IE_WIS) ?? 0);
			success = skill > this.tracking.difficulty / 5 + 10;
		} else {
			skill += Math.floor(target.getStat(IE.IE_LEVEL) / 3) * 5 + target.getStat(IE.IE_WIS) * 5;
			success = (this.services.roll ?? coreRoll)(1, 100, this.tracking.difficulty) > skill;
		}
		const displaymsg = this.services.displaymsg;
		if (!success) {
			displaymsg?.displayConstantStringName(HCStrings.TrackingFailed, GUIColors.LIGHTGREY, target);
			return true;
		}
		if (this.tracking.enabled) {
			const text = this.services.getString?.(this.tracking.text) ?? "";
			this.services.getTokenDictionary?.()?.set("CREATURE", text);
			displaymsg?.displayConstantStringName(HCStrings.Tracking, GUIColors.LIGHTGREY, target);
			return false;
		}
		displaymsg?.displayStringNameRef(
			this.tracking.text,
			GUIColors.LIGHTGREY,
			target,
			STRING_FLAGS.NONE,
		);
		return false;
	}

	/**
	 * DrawDebugOverlay (Map.cpp:1446–1566) — the tile-colour debug raster plus the
	 * pathfinder waypoints when the searchmap flag is on. Developer-only flags, never set
	 * in normal play, but it draws through the video driver like every other map layer
	 * (rule 13: no host stand-in).
	 */
	drawDebugOverlay(viewport, dFlags) {
		const vp = viewport;
		const { searchMap, materialMap, heightMap } = debugPalettesFor();
		const video = this.videoDriver();
		const props = this.tileProps;
		const block = new Region(0, 0, SEARCHMAP_TILE_WIDTH, SEARCHMAP_TILE_HEIGHT);
		const w = Math.trunc(vp.w / SEARCHMAP_TILE_WIDTH) + 2;
		const h = Math.trunc(vp.h / SEARCHMAP_TILE_HEIGHT) + 2;
		let flags = BlitFlags.BLENDED;
		if (dFlags & DEBUG_SHOW_LIGHTMAP) flags |= BlitFlags.HALFTRANS;
		const origin = new SearchmapPoint({ x: vp.x, y: vp.y });
		for (let x = 0; x < w; x++) {
			for (let y = 0; y < h; y++) {
				block.x = x * SEARCHMAP_TILE_WIDTH - (vp.x % SEARCHMAP_TILE_WIDTH);
				block.y = y * SEARCHMAP_TILE_HEIGHT - (vp.y % SEARCHMAP_TILE_HEIGHT);
				const p = new SearchmapPoint(x, y).add(origin);
				let col = new Color(0, 0, 0, 0);
				if (dFlags & DEBUG_SHOW_SEARCHMAP) {
					col = searchMap[props?.queryTileProp?.(p, TileProperty.SEARCH_MAP) ?? 0];
				} else if (dFlags & DEBUG_SHOW_MATERIALMAP) {
					col = materialMap[props?.queryTileProp?.(p, TileProperty.MATERIAL) ?? 0];
				} else if (dFlags & DEBUG_SHOW_HEIGHTMAP) {
					col = heightMap[props?.queryTileProp?.(p, TileProperty.ELEVATION) ?? 0];
				} else if (dFlags & DEBUG_SHOW_LIGHTMAP) {
					col = props?.queryLighting?.(p) ?? new Color(0, 0, 0, 0);
				}
				video.drawRect(block, col, true, flags);
			}
		}
		if (!(dFlags & DEBUG_SHOW_SEARCHMAP)) return;
		// draw the pathfinding waypoints of the selection (Map.cpp:1515–1534)
		const game = this.services.game;
		const drawWaypoints = (act) => {
			if (!act) return;
			const path = act.getPath?.();
			if (!path?.length) return;
			const waypoint = new Color(0, 64 * (act.getGlobalID() % 4), 128, 128); // darker blue-ish
			block.w = 8;
			block.h = 6;
			for (const step of path) {
				block.x = step.point.x - vp.x;
				block.y = step.point.y - vp.y;
				video.drawRect(block, waypoint);
			}
		};
		const selected = game?.selected ?? [];
		if (selected.length === (game?.getPartySize?.(true) ?? -1)) {
			for (const actor of this.actors) drawWaypoints(actor);
		} else {
			drawWaypoints(game?.getFirstSelectedActor?.());
		}
	}

	/** The engine-wide video driver, or an injected one (tests). */
	videoDriver() {
		return this.services.videoDriver ?? VideoDriver;
	}

	/**
	 * DrawHighlightables (Map.cpp:710–754): container, door and info-point outlines.
	 * Piles are drawn in the main queue; containers behind closed doors are skipped.
	 */
	drawHighlightables(viewport) {
		const color = (c) => this.services.displaymsg?.getColor?.(c) ?? null;
		// Port deviation (rule 25, EMPTYCOLOR-1): upstream asks core->config.GUIEnhancements (Map.cpp:726),
		// which the switch of the options window never changes, and leaves the last color while it is off.
		const emptyInGrey = (this.services?.getDictionaryValue?.("GUIEnhancements", 1) ?? 1) & 1;
		for (const c of this.tileMap?.getContainers?.() ?? []) {
			if (c.containerType === IE_CONTAINER_PILE) continue;
			// how's ar9103 chest has a Pos outside itself, so check the bounding box
			const door = this.tileMap?.getDoor?.(c.BBox?.center?.());
			if (door && !((door.Flags & (1 /* DOOR_OPEN */ | 512)) /* DOOR_TRANSPARENT */)) continue;
			if (c.Highlight) {
				c.drawOutline?.(viewport.origin);
			} else if (this.debugFlags & DEBUG_SHOW_CONTAINERS) {
				const grey = emptyInGrey && !c.inventory.getSlotCount();
				const which = grey ? GUIColors.EMPTYCONTAINER : GUIColors.ALTCONTAINER;
				c.outlineColor = color(which) ?? c.outlineColor;
				c.drawOutline?.(viewport.origin);
			}
		}
		for (const d of this.tileMap?.getDoors?.() ?? []) {
			if (d.Highlight) {
				d.drawOutline?.(viewport.origin);
			} else if (this.debugFlags & DEBUG_SHOW_DOORS && !(d.Flags & DOOR_SECRET)) {
				d.outlineColor = color(GUIColors.ALTDOOR) ?? d.outlineColor;
				d.drawOutline?.(viewport.origin);
			} else if (this.debugFlags & DEBUG_SHOW_DOORS_SECRET && d.Flags & DOOR_FOUND) {
				d.outlineColor = new Color(0xff, 0, 0xff, 0xff); // ColorMagenta
				d.drawOutline?.(viewport.origin);
			}
		}
		for (const ip of this.tileMap?.getInfoPoints?.() ?? []) {
			if (ip.Highlight) {
				ip.drawOutline?.(viewport.origin);
			} else if (this.debugFlags & DEBUG_SHOW_INFOPOINTS) {
				ip.outlineColor = ip.visibleTrap?.(true)
					? (color(GUIColors.TRAPCOLOR) ?? ip.outlineColor)
					: new Color(0, 0, 0xff, 0xff); // ColorBlue
				ip.drawOutline?.(viewport.origin);
			}
		}
	}

	/** TMap->DrawOverlays (Map.cpp DrawMap → TileMap.cpp:143–146) — the WED/TIS terrain. */
	drawOverlays(viewport, rain, flags) {
		this.tileMap?.drawOverlays(viewport, rain, flags);
	}

	/**
	 * DrawMap (Map.cpp:902–1162) — the area render loop. Layer order, the SelectObject
	 * painter merge and the wall stencils follow mechanics/presentation/draw-order.md. `viewport` is a
	 * Region in world coordinates; everything draws through the video driver at
	 * `world - viewport.origin`.
	 */
	drawMap(viewport, fogRenderer, dFlags) {
		this.debugFlags = dFlags;
		const game = this.services.game;
		const vd = this.videoDriver();
		if (!game || !vd) {
			// Port addition: GemRB's globals are required here; report a missing seam.
			log(
				LogLevel.WARNING,
				"Map",
				"Cannot draw {}: {} unavailable",
				this.getScriptName(),
				!game ? "game" : "video driver",
			);
			return;
		}
		const gametime = game.gameTime; // Game::GameTime (was undefined: no PascalCase field)
		let timestop = game.isTimestopActive?.() ?? false;
		const gc = mapGameControl(this, game);
		// Also grey on pause. Port deviation (rule 25; TALKGREY-1): not during a conversation, which
		// freezes the scripts as well; the game calls the effect "grayscale on pause" (string 103190).
		const dialogueFlags = gc?.getDialogueFlags?.() ?? 0;
		if (
			this.services.hasFeature?.(GFFlags.HAS_EE_EFFECTS) &&
			dialogueFlags & DF_FREEZE_SCRIPTS &&
			!(dialogueFlags & DF_IN_DIALOG)
		) {
			timestop = true;
		}
		// area specific spawn.ini files (a PST feature)
		this.INISpawn?.checkSpawn?.();

		// 1. background / overlays (Map.cpp:934–959)
		let bgoverride = false;
		if (this.Background) {
			if (this.BgDuration < gametime) {
				this.Background = null;
			} else {
				vd.blitSprite(this.Background, new Point(0, 0), null, BlitFlags.NONE);
				bgoverride = true;
			}
		}
		if (!bgoverride) {
			let rain = 0;
			let flags = BlitFlags.NONE;
			if (timestop) flags = BlitFlags.GREY;
			else if (this.AreaFlags & AF_DREAM) flags = BlitFlags.SEPIA;
			if (this.hasWeather?.()) rain = (game.weather?.getPhase?.() ?? P_EMPTY) - P_EMPTY;
			this.drawOverlays(viewport, rain, flags);
		}

		// 2. reticles before actors, then the wall stencils (Map.cpp:962–967)
		gc?.drawTargetReticles?.();
		const viewportWalls = this.wallsIntersectingRegion(viewport, false);
		this.redrawScreenStencil(viewport, viewportWalls.first);
		vd.setStencilBuffer(this.wallStencil);

		// 3. background area animations (Map.cpp:969–1001)
		let aniidx = 0;
		let masterAreaAnimation = null; // save one for syncing purposes
		const nextAnim = () => {
			const r = this.getNextAreaAnimation(aniidx, gametime);
			aniidx = r.iter;
			return r.animation;
		};
		const drawAreaAnimation = (anim) => {
			if (anim.isFilm && !anim.drawingRegion().intersectsRegion(viewport)) return nextAnim(); // it can rest
			let flags =
				this.setDrawingStencilForAreaAnimation(anim, viewport) |
				BlitFlags.COLOR_MOD |
				BlitFlags.BLENDED;
			if (timestop) flags |= BlitFlags.GREY;
			let tint = new Color(0xff, 0xff, 0xff, 0xff);
			// a film has a picture for the day and one for the night (AREAFILM-1)
			if (anim.flags & AreaAnimationFlags.NoShadow && !anim.isFilm)
				tint = this.getLighting(anim.Pos);
			({ tint, flags } = game.applyGlobalTint(tint, flags));
			anim.draw(viewport, tint, flags);
			anim.update(masterAreaAnimation);
			if (!masterAreaAnimation && anim.flags & AreaAnimationFlags.Sync) masterAreaAnimation = anim;
			return nextAnim();
		};
		let a = nextAnim();
		while (a && a.getHeight() === ANI_PRI_BACKGROUND) a = drawAreaAnimation(a);

		// 4. outlines (Map.cpp:1003–1005)
		if (!bgoverride) this.drawHighlightables(viewport);

		// 5. the merged painter queue (Map.cpp:1006–1125)
		let q = Priority.Display;
		let index = this.displayQueue.length;
		const nextActor = () => {
			const r = this.getNextActor(q, index);
			q = r.q;
			index = r.index;
			return r.actor;
		};
		let actor = nextActor();
		let scaidx = 0;
		let proidx = 0;
		let spaidx = 0;
		let pileIdx = 0;
		const nextPile = () => {
			const r = this.getNextPile(pileIdx);
			pileIdx = r.index;
			return r.pile;
		};
		let pile = nextPile();
		let sca = this.getNextScriptedAnimation(scaidx);
		const layers = projectileLayers(this.projectiles ?? []);
		/** The pieces of explosions in this picture. */
		const pieces = new Set();
		let pro = layers[proidx];
		let spark = this.getNextSpark(spaidx);
		this.vvcCells ??= [];
		this.particles ??= [];

		while (actor || a || sca || spark || pro || pile) {
			switch (selectObject(actor, q, a, sca, spark, pro, pile)) {
				case ObjectType.ACTOR: {
					let visible = false;
					// always update the animations even if we aren't visible
					if (actor.updateDrawingState() && this.isExplored(actor.Pos)) {
						// apparently birds and the dead are always visible
						visible =
							this.isVisible(actor.Pos) ||
							isBird(actor.Modified[IE.IE_DONOTJUMP]) ||
							Boolean(actor.InternalFlags & IF.REALLYDIED);
						if (visible) {
							let flags = this.setDrawingStencilForScriptable(actor, viewport);
							// when time stops almost everything turns grey, the caster and immune
							// actors being the most notable exceptions
							if (game.timeStoppedFor?.(actor)) flags |= BlitFlags.GREY;
							const baseTint = this.getLighting(actor.Pos);
							let tint = new Color(baseTint.r, baseTint.g, baseTint.b, baseTint.a);
							({ tint, flags } = game.applyGlobalTint(tint, flags));
							actor.draw(viewport, baseTint, tint, flags | BlitFlags.BLENDED);
						}
					}
					if (
						!visible ||
						(actor.InternalFlags & (IF.REALLYDIED | IF.ACTIVE)) === (IF.REALLYDIED | IF.ACTIVE)
					) {
						actor.setInternalFlag?.(IF.TRIGGER_AP, BitOp.NAND);
						// turning actor inactive if there is no action next turn
						actor.hibernateIfAble?.();
					}
					actor = nextActor();
					break;
				}
				case ObjectType.PILE:
					if (!bgoverride) {
						let flags =
							this.setDrawingStencilForScriptable(pile, viewport) |
							BlitFlags.COLOR_MOD |
							BlitFlags.BLENDED;
						if (timestop) flags |= BlitFlags.GREY;
						let tint = this.getLighting(pile.Pos);
						({ tint, flags } = game.applyGlobalTint(tint, flags));
						pile.draw(
							Boolean(pile.Highlight || this.debugFlags & DEBUG_SHOW_CONTAINERS),
							viewport,
							tint,
							flags,
						);
						pile = nextPile();
					}
					break;
				case ObjectType.AREA:
					a = drawAreaAnimation(a);
					break;
				case ObjectType.SCRIPTED: {
					// a VEF wrapper keeps a standalone VVC's orientation with -1
					// (VEFObject.cpp:127–130); this port stores bare ScriptedAnimations too
					const endReached = sca.updateDrawingState(
						sca.getSingleObject ? -1 : (sca.Orientation ?? -1),
					);
					if (endReached) {
						this.vvcCells.splice(scaidx, 1);
						this.forgetStencil(sca.getSingleObject?.() ?? sca);
					} else {
						vd.setStencilBuffer(this.wallStencil);
						const t = this.getLighting(sca.Pos);
						let tint = new Color(t.r, t.g, t.b, 255);
						let flags = this.setDrawingStencilForScriptedAnimation(
							sca.getSingleObject?.() ?? sca,
							viewport,
							0,
						);
						if (timestop) flags |= BlitFlags.GREY;
						({ tint, flags } = game.applyGlobalTint(tint, flags));
						sca.draw(viewport, tint, 0, flags);
						scaidx++;
					}
					sca = this.getNextScriptedAnimation(scaidx);
					break;
				}
				case ObjectType.PROJECTILE: {
					const { pro: whole, piece } = pro;
					// Port deviation (rule 25; PIECEWALL-1): each piece asks for the walls in front of its own place.
					// Upstream asks once, for the center (Map.cpp:1431–1444), so a table behind a cloud cut into it.
					const flags = this.setDrawingStencilForProjectile(piece ?? whole, viewport);
					if (piece) {
						pieces.add(piece);
						piece.drawTravel(viewport, flags);
					} else whole.drawView(viewport, flags, false);
					pro = layers[++proidx];
					break;
				}
				case ObjectType.SPARK: {
					const drawn = gametime > this.oldGameTime ? spark.update() : 1;
					if (drawn) {
						// no wallgroup stenciling needed, in the original these were always drawn
						spark.draw(viewport.origin);
						spaidx++;
					} else {
						this.particles.splice(spaidx, 1);
					}
					spark = this.getNextSpark(spaidx);
					break;
				}
				default:
					throw new Error("Map: trying to draw unknown animation type");
			}
		}

		vd.setStencilBuffer(null);
		// a mask lives as long as its piece is shown
		for (const piece of this.maskedPieces ?? []) if (!pieces.has(piece)) this.forgetStencil(piece);
		this.maskedPieces = pieces;

		// 6. weather, debug overlays, fog (Map.cpp:1127–1152)
		const updateScripts = ((gc?.getDialogueFlags?.() ?? 0) & DF_FREEZE_SCRIPTS) === 0;
		game.drawWeather(viewport, updateScripts); // Map.cpp:1135 — unconditional (W15-10)
		// Map.cpp:1137–1139 — the debug overlay gate (was missing; r1332)
		if (dFlags & DEBUG_SHOW_MAPS_ALL) {
			this.drawDebugOverlay?.(viewport, dFlags);
		}
		if (!this.exploredBitmap || !this.visibleBitmap || !fogRenderer) {
			// Upstream has no such state: both bitmaps are members built in the
			// constructor (Map.cpp:193–194) and the renderer is a reference
			// (Map.cpp:1141–1152). Report it instead of drawing no fog (rule 12, W15-09).
			log(
				LogLevel.WARNING,
				"Map",
				"Cannot draw fog for {}: {} missing",
				this.getScriptName(),
				[
					!this.exploredBitmap && "explored bitmap",
					!this.visibleBitmap && "visible bitmap",
					!fogRenderer && "fog renderer",
				]
					.filter(Boolean)
					.join(", "),
			);
		} else {
			const exploredBits = dFlags & DEBUG_SHOW_FOG_UNEXPLORED ? null : this.exploredBitmap;
			const visibleBits = dFlags & DEBUG_SHOW_FOG_INVISIBLE ? null : this.visibleBitmap;
			const mapSize = this.getSize(); // Map.cpp:1144–1152; TileMap.cpp:361–363
			const fogSize = this.fogMapSize();
			if (mapSize && fogSize) {
				fogRenderer.drawFog(
					new FogMapData(exploredBits, visibleBits, viewport, mapSize, fogSize, this.largeFog),
				);
			} else {
				log(
					LogLevel.WARNING,
					"Map",
					"Cannot draw fog for {}: {} unavailable",
					this.getScriptName(),
					mapSize ? "fog size" : "tile-map size",
				);
			}
		}

		// 7. "This must go AFTER the fog!" (Map.cpp:1154–1155)
		this.drawOverheadText();
		this.oldGameTime = gametime;
		if (this.debugFlags & (DEBUG_SHOW_WALLS_ALL | DEBUG_SHOW_DOORS_DISABLED)) {
			this.drawWallPolygons?.(viewport);
		}
	}

	/**
	 * objectStencils.erase (Map.cpp:1768, 2069, 3149, 3208). Upstream's VideoBufferPtr gives the
	 * buffer back to the driver when its owner goes (Video.cpp:76–78); here that has to be said.
	 * Port addition (rule 21; STENCILFREE-1): upstream forgets only actors and containers, so every
	 * spell effect and projectile that passed a wall kept its buffer until the area was left.
	 */
	forgetStencil(object) {
		const pair = this.objectStencils?.get(object);
		if (!pair) return;
		this.objectStencils.delete(object);
		this.videoDriver().destroyBuffer(pair[0]);
	}

	/** The buffer half of `delete map` (Game.cpp:820): the wall masks go with the area. */
	releaseBuffers() {
		for (const object of [...(this.objectStencils?.keys() ?? [])]) this.forgetStencil(object);
		if (this.wallStencil) this.videoDriver().destroyBuffer(this.wallStencil);
		this.wallStencil = null;
		this.stencilViewport = new Region();
	}

	/** SetDrawingStencilForObject (Map.cpp:1274–1323): the shared wall stencil, or a
	 * per-object one when the object is both behind and in front of walls. */
	setDrawingStencilForObject(object, objectRgn, walls, viewPortOrigin) {
		const vd = this.videoDriver();
		let stencil = null;
		let debugColor = new Color(0x80, 0x80, 0x80, 0xff); // ColorGray
		const behindWall = walls.first.length > 0;
		const inFrontOfWall = walls.second.length > 0;
		this.objectStencils ??= new Map();
		if (behindWall && inFrontOfWall) {
			// a custom stencil when both behind and in front of a wall
			const pair = this.objectStencils.get(object);
			if (pair?.[1].rectInside(objectRgn)) {
				stencil = pair[0]; // still good
				// Port deviation (rule 25, CAGE-STENCIL-1): the buffer's origin is a screen position,
				// and upstream leaves the one it was made at. After a scroll, a creature that stays
				// inside its old box looked its walls up in the wrong place and was drawn over them.
				stencil.setOrigin(new Point(pair[1].x - viewPortOrigin.x, pair[1].y - viewPortOrigin.y));
			}
			if (!stencil) {
				const stencilRgn = new Region(
					objectRgn.x - viewPortOrigin.x,
					objectRgn.y - viewPortOrigin.y,
					objectRgn.w,
					objectRgn.h,
				);
				if (stencilRgn.size.isInvalid()) {
					stencil = this.wallStencil;
				} else {
					if (pair) vd.destroyBuffer(pair[0]);
					stencil = vd.createBuffer(stencilRgn, BufferFormat.DISPLAY_ALPHA);
					this.drawStencil(stencil, objectRgn, walls.first);
					this.objectStencils.set(object, [stencil, new Region(objectRgn)]);
				}
			}
			debugColor = new Color(0xff, 0, 0, 0xff);
		} else {
			stencil = this.wallStencil;
			if (behindWall) debugColor = new Color(0, 0, 0xff, 0xff);
			else if (inFrontOfWall) debugColor = new Color(0xff, 0, 0xff, 0xff);
		}
		vd.setStencilBuffer(stencil);
		if (this.debugFlags & DEBUG_SHOW_WALLS) {
			const r = new Region(
				objectRgn.x - viewPortOrigin.x,
				objectRgn.y - viewPortOrigin.y,
				objectRgn.w,
				objectRgn.h,
			);
			vd.drawRect(r, debugColor, false, BlitFlags.NONE);
		}
	}

	/** SetDrawingStencilForScriptable (Map.cpp:1325–1374). */
	setDrawingStencilForScriptable(scriptable, vp) {
		if (scriptable.Type === ScriptableType.ST_ACTOR) {
			// birds are never occluded (Map.cpp:1330)
			if (isBird(scriptable.getStat(IE.IE_DONOTJUMP))) return BlitFlags.NONE;
		}
		const bbox = toRegion(scriptable.drawingRegion());
		if (!bbox.intersectsRegion(vp)) return BlitFlags.NONE;
		const walls = this.wallsIntersectingRegion(bbox, false, scriptable.Pos);
		this.setDrawingStencilForObject(scriptable, bbox, walls, vp.origin);
		// check this after SetDrawingStencilForObject for debug drawing purposes
		if (walls.first.length === 0) return BlitFlags.NONE; // not behind a wall
		const alwaysDither = this.services.getDictionaryValue?.("Always Dither", 0) ?? 0;
		let flags = BlitFlags.STENCIL_DITHER; // TODO: make dithering configurable
		if (alwaysDither) {
			flags |= BlitFlags.STENCIL_ALPHA;
		} else if (this.services.ditherSprites === false) {
			flags |= BlitFlags.STENCIL_BLUE; // dithering is set to disabled
		} else if (scriptable.Type === ScriptableType.ST_ACTOR) {
			flags |=
				scriptable.isSelected?.() || scriptable.Over
					? BlitFlags.STENCIL_ALPHA
					: BlitFlags.STENCIL_RED;
		} else if (scriptable.Type === ScriptableType.ST_CONTAINER) {
			flags |= scriptable.Highlight ? BlitFlags.STENCIL_ALPHA : BlitFlags.STENCIL_RED;
		}
		return flags;
	}

	/** SetDrawingStencilForAreaAnimation (Map.cpp:1376–1397). */
	setDrawingStencilForAreaAnimation(anim, vp) {
		const bbox = toRegion(anim.drawingRegion());
		if (!bbox.intersectsRegion(vp)) return BlitFlags.NONE;
		const p = new Point(anim.Pos.x, anim.Pos.y + anim.height);
		// a film is placed by its upper left corner; it stands on the middle of its lower edge (AREAFILM-1)
		if (anim.isFilm) [p.x, p.y] = [bbox.x + (bbox.w >> 1), bbox.y + bbox.h];
		const walls = this.wallsIntersectingRegion(bbox, false, p);
		this.setDrawingStencilForObject(anim, bbox, walls, vp.origin);
		if (walls.first.length === 0) return BlitFlags.NONE; // not behind a wall
		// Deviation (owner product call, 2026-11-18; decisions.md): animated map parts always
		// draw over the static art, so WF_COVERANIMS walls do not hide them. Upstream returns
		// STENCIL_GREEN here unless the animation has NoWall.
		if (
			this.services.honourCoverAnims ||
			(anim.isFilm && anim.flags & AreaAnimationFlags.Stenciled)
		) {
			return anim.flags & AreaAnimationFlags.NoWall ? BlitFlags.NONE : BlitFlags.STENCIL_GREEN;
		}
		return BlitFlags.NONE;
	}

	/** SetDrawingStencilForScriptedAnimation (Map.cpp:1399–1422). */
	setDrawingStencilForScriptedAnimation(anim, viewPort, height) {
		const bbox = toRegion(anim.drawingRegion());
		if (!bbox.intersectsRegion(viewPort)) return BlitFlags.NONE;
		// a composite VEF has no offsets of its own (VEFPLAY-1); Map.cpp:1093 passes null there
		const p = new Point(
			anim.Pos.x + (anim.XOffset ?? 0),
			anim.Pos.y - (anim.ZOffset ?? 0) + (anim.YOffset ?? 0),
		);
		if (
			anim.SequenceFlags &
			4 /* IE_VVC_HEIGHT (ScriptedAnimation.h:60; was 2 = LIGHTSPOT until r1325) */
		)
			p.y -= height;
		const walls = this.wallsIntersectingRegion(bbox, false, p);
		this.setDrawingStencilForObject(anim, bbox, walls, viewPort.origin);
		if (walls.first.length === 0) return BlitFlags.NONE;
		return this.services.ditherSprites === false ? BlitFlags.STENCIL_RED : BlitFlags.STENCIL_BLUE;
	}

	/** SetDrawingStencilForProjectile (Map.cpp:1424–1444). */
	setDrawingStencilForProjectile(pro, viewPort) {
		const bbox = toRegion(pro.drawingRegion(viewPort));
		if (!bbox.intersectsRegion(viewPort)) return BlitFlags.NONE;
		// Port deviation (rule 25, FLIGHTWALL-1): Map.cpp:1431–1433 subtracts flight height, putting shots behind props they have passed. Use ground depth.
		const walls = this.wallsIntersectingRegion(bbox, false, pro.Pos);
		this.setDrawingStencilForObject(pro, bbox, walls, viewPort.origin);
		if (walls.first.length === 0) return BlitFlags.NONE;
		return this.services.ditherSprites === false ? BlitFlags.STENCIL_RED : BlitFlags.STENCIL_BLUE;
	}

	/** RedrawScreenStencil (Map.cpp:2327–2348): rebuilt only when the viewport changes. */
	redrawScreenStencil(vp, walls) {
		if (this.stencilViewport?.equals?.(vp) && this.wallStencil) return;
		this.stencilViewport = new Region(vp);
		const vd = this.videoDriver();
		const size = this.wallStencil?.size();
		if (!this.wallStencil || size.w !== vp.w || size.h !== vp.h) {
			if (this.wallStencil) vd.destroyBuffer(this.wallStencil);
			this.wallStencil = vd.createBuffer(new Region(0, 0, vp.w, vp.h), BufferFormat.DISPLAY_ALPHA);
		}
		this.wallStencil.clear();
		this.drawStencil(this.wallStencil, vp, walls);
	}

	/**
	 * DrawStencil (Map.cpp:2350–2379): r = the wall's native value (0x80 for WF_DITHER,
	 * else 0xff); g = r for WF_COVERANIMS walls, else 0; b always 0xff; a always 0x80.
	 */
	drawStencil(stencilBuffer, vp, walls) {
		const vd = this.videoDriver();
		const stencilcol = new Color(0, 0, 0xff, 0x80);
		vd.pushDrawingBuffer(stencilBuffer);
		stencilBuffer.covered = [];
		for (const wp of walls) {
			const origin = new Point(wp.BBox.x - vp.x, wp.BBox.y - vp.y);
			stencilBuffer.covered.push(new Region(origin.x, origin.y, wp.BBox.w, wp.BBox.h)); // WALLMASK-1
			stencilcol.r = wp.wallFlag & WF_DITHER ? 0x80 : 0xff;
			stencilcol.g = wp.wallFlag & WF_COVERANIMS ? stencilcol.r : 0;
			vd.drawPolygon(
				wp,
				origin,
				new Color(stencilcol.r, stencilcol.g, stencilcol.b, stencilcol.a),
				true,
				BlitFlags.NONE,
			);
		}
		vd.popDrawingBuffer();
	}

	/** DrawOverheadText (Map.cpp:1165–1183) — engine-side, painted by OverHeadText. The texts of one frame share a list
	 * of the places they take, so that none covers another (OVERHEAD-1). */
	drawOverheadText() {
		const tileMap = this.tileMap;
		const taken = [];
		for (const owner of [
			...(tileMap?.getInfoPoints?.() ?? []),
			...(tileMap?.getContainers?.() ?? []),
			...(tileMap?.getDoors?.() ?? []),
			// Map.cpp:1179–1181 count-- walks in reverse. Here whoever stands lower comes first, and keeps the place.
			...this.actors.toReversed().sort((a, b) => (b.Pos?.y ?? 0) - (a.Pos?.y ?? 0)),
		]) {
			owner.overHead?.draw(taken);
		}
	}

	/** DrawPortal (Map.cpp:401–422) — an enabled PST travel portal keeps its EF03TPR3 effect
	 * alive: unless a cell there still has more than 15 ticks left, add a blended play-once
	 * VVC exactly at the portal, ZOffset = the remaining time (time order, not height). The
	 * disabled branch does nothing upstream. Replaces a host drawPortal hook (rule 13).
	 * — verified, unit-tested (map-accessors.test.js). */
	drawPortal(ip, enable) {
		const gotPortal = this.hasVVCCell(PORTAL_RESREF, ip.Pos);
		if (!enable) return;
		if (gotPortal > PORTAL_TIME) return;
		const gameData = this.services.gameData ?? this.services.game?.services?.gameData;
		const sca = gameData?.getScriptedAnimation?.(PORTAL_RESREF, false) ?? null;
		if (!sca) {
			log(LogLevel.ERROR, "Map", "DrawPortal: {} unavailable", PORTAL_RESREF);
			return;
		}
		sca.setBlend();
		sca.playOnce();
		sca.setPos(ip.Pos);
		sca.ZOffset = gotPortal;
		this.addVVCell(sca);
	}

	/**
	 * DrawWallPolygons (Map.cpp:1185–1218) — the wall debug raster: disabled walls in
	 * half-transparent grey, live walls in yellow (the red and green channels drop by
	 * 0x80 when the wall covers animations), plus the magenta baseline of a WF_BASELINE
	 * wall. Developer-only flags, drawn through the video driver (rule 13).
	 */
	drawWallPolygons(viewport) {
		const vd = this.videoDriver();
		const flags = BlitFlags.BLENDED | BlitFlags.HALFTRANS;
		const { first } = this.wallsIntersectingRegion(viewport, true);
		for (const poly of first ?? []) {
			const origin = new Point(poly.BBox.x - viewport.x, poly.BBox.y - viewport.y);
			if (poly.wallFlag & WF_DISABLED) {
				if (this.debugFlags & DEBUG_SHOW_DOORS_DISABLED) {
					vd.drawPolygon(poly, origin, ColorGray, true, flags);
				}
				continue;
			}
			if ((this.debugFlags & (DEBUG_SHOW_WALLS | DEBUG_SHOW_WALLS_ANIM_COVER)) === 0) continue;
			let c = ColorYellow;
			if (this.debugFlags & DEBUG_SHOW_WALLS_ANIM_COVER) {
				if (poly.wallFlag & WF_COVERANIMS) {
					// darker yellow for walls with WF_COVERANIMS
					c = new Color(c.r - 0x80, c.g - 0x80, c.b, c.a);
				}
			} else if ((this.debugFlags & DEBUG_SHOW_WALLS) === 0) {
				continue;
			}
			vd.drawPolygon(poly, origin, c, true, flags);
			if (poly.wallFlag & WF_BASELINE) {
				vd.drawLine(
					new Point(poly.base0.x - viewport.x, poly.base0.y - viewport.y),
					new Point(poly.base1.x - viewport.x, poly.base1.y - viewport.y),
					ColorMagenta,
				);
			}
		}
	}

	/** FadeSparkle (Map.cpp:3308–3321) — verified. */
	fadeSparkle(pos, forced) {
		for (const particle of this.particles ?? []) {
			if (particle.matchPos?.(pos)) {
				particle.setPhase?.(forced ? P_EMPTY : P_FADE);
				return;
			}
		}
	}

	/** FogTileUncovered (Map.cpp:702–708) — verified. */
	fogTileUncovered(p, mask) {
		if (!mask) return true;
		// out of bounds is always foggy
		return mask.getAt(new FogPoint(p), false);
	}

	/** GetAnimation (Map.cpp:2531–2539) — verified. Capitals do not count in an ieVariable, nor do spaces here (SPACENAME-1).
	 * No name asks for nothing: upstream gives the first animation without a name. */
	getAnimation(name) {
		if (!name) return null;
		for (const anim of this.animations ?? []) {
			if (scriptNameEquals(anim.Name, name)) return anim;
		}
		return null;
	}

	/** GetContainerByGlobalID (Map.cpp:1818–1827) — container lookup by global ID. */
	getContainerByGlobalID(objectID) {
		return objectID
			? (this.tileMap?.getContainers().find((c) => c.getGlobalID() === objectID) ?? null)
			: null;
	}

	/**
	 * GetCursor (Map.cpp:3270–3283) — the cursor for a point: invalid when
	 * unexplored, else blocked/walk/travel from the searchmap passable|travel bits.
	 */
	getCursor(p) {
		if (!this.isExplored(p)) return IE_CURSOR.IE_CURSOR_INVALID;
		switch (this.getBlocked(p) & (PATH_MAP_FLAGS.PASSABLE | PATH_MAP_FLAGS.TRAVEL)) {
			case PATH_MAP_FLAGS.IMPASSABLE:
				return IE_CURSOR.IE_CURSOR_BLOCKED;
			case PATH_MAP_FLAGS.PASSABLE:
				return IE_CURSOR.IE_CURSOR_WALK;
			default:
				return IE_CURSOR.IE_CURSOR_TRAVEL;
		}
	}

	/** GetDoorByGlobalID (Map.cpp:1805–1815) — door lookup by global ID. */
	getDoorByGlobalID(objectID) {
		return objectID
			? (this.tileMap?.getDoors().find((d) => d.getGlobalID() === objectID) ?? null)
			: null;
	}

	/** GetNextActor (Map.cpp:772–791) — Display queue newest-first, then RunScripts, then null.
	 * Returns {actor, q, index} for the int&/size_t& out-params; upstream's exhausted index wraps
	 * (size_t post-decrement) where ours stays 0, unobservable because q = -1 always yields null.
	 * — verified, unit-tested (map-accessors.test.js). */
	getNextActor(q, index) {
		const queue = [this.runQueue, this.displayQueue];
		let qq = q;
		let i = index;
		// bound: each pass returns, or decrements qq through the two priority buckets.
		while (true) {
			switch (qq) {
				case Priority.RunScripts:
					if (i > 0) {
						i--;
						return { actor: queue[qq][i], q: qq, index: i };
					}
					qq--;
					return { actor: null, q: qq, index: i };
				case Priority.Display:
					if (i > 0) {
						i--;
						return { actor: queue[qq][i], q: qq, index: i };
					}
					qq--;
					i = queue[qq]?.length ?? 0;
					break;
				default:
					return { actor: null, q: qq, index: i };
			}
		}
	}

	/** GetNextAreaAnimation (Map.cpp:793–825) — schedule + fog-visibility vertex check.
	 * Returns {animation, iter}. Pinned by map-area-animation.test.js. */
	getNextAreaAnimation(iter, gametime) {
		let i = iter;
		const anims = this.animations ?? [];
		// bound: i advances to anims.length, where the walk returns.
		while (true) {
			if (i >= anims.length) return { animation: null, iter: i };
			const a = anims[i++];
			if (!a.schedule?.(gametime)) continue;
			// check drawing-region vertices (and midpoints for big ones) to avoid sudden appearances
			let visible = false;
			const bbox = a.drawingRegion?.();
			// Port addition (AREAFILM-1): a river is longer than what is explored; the fog is drawn over it
			if (a.isFilm) return { animation: a, iter: i };
			if (bbox) {
				const verts = [
					bbox.origin,
					bbox.maximum?.(),
					{ x: bbox.x + bbox.w, y: bbox.y },
					{ x: bbox.x, y: bbox.y + bbox.h },
				];
				if (bbox.w > 150 || bbox.h > 150) {
					verts.push({ x: bbox.x, y: bbox.y + bbox.h / 2 });
					verts.push({ x: bbox.x + bbox.w, y: bbox.y + bbox.h / 2 });
					verts.push({ x: bbox.x + bbox.w / 2, y: bbox.y });
					verts.push({ x: bbox.x + bbox.w / 2, y: bbox.y + bbox.h });
				}
				for (const point of verts) {
					const vis =
						a.flags & AreaAnimationFlags.NotInFog
							? this.isVisible?.(point)
							: this.isExplored(point);
					if (vis) {
						visible = true;
						break;
					}
				}
			}
			if (!visible) continue;
			return { animation: a, iter: i };
		}
	}

	/** GetNextPile (Map.cpp:759–770) — verified. Returns {pile, index} (size_t& out-param). */
	getNextPile(index) {
		const containers = this.tileMap?.getContainers?.() ?? [];
		let i = index;
		let c = containers[i++];
		while (c) {
			if (c.containerType === IE_CONTAINER_PILE) return { pile: c, index: i };
			c = containers[i++];
		}
		return { pile: null, index: i };
	}

	/** GetNextProjectile (Map.cpp:836–843) — verified (doesn't advance: may erase). */
	getNextProjectile(iter) {
		if (iter >= this.projectiles.length) return null;
		return this.projectiles[iter];
	}

	/** GetNextScriptedAnimation (Map.cpp:893–900) — verified (doesn't advance: may erase). */
	getNextScriptedAnimation(iter) {
		if (iter >= (this.vvcCells?.length ?? 0)) return null;
		return this.vvcCells[iter];
	}

	/** GetNextSpark (Map.cpp:827–833) — verified (index-based iterator). */
	getNextSpark(iter) {
		if (iter >= (this.particles?.length ?? 0)) return null;
		return this.particles[iter];
	}

	/** GetNextTrap (Map.cpp:856–872) — verified. Returns {trap, iter}. */
	getNextTrap(iter, flags = 0) {
		let i = iter;
		let pro;
		do {
			pro = this.getNextProjectile(i);
			if (!pro) break;
			i++;
			// find dormant traps (thieves', skull traps, glyphs of warding ...)
			if (flags === 0 && pro.isWaitingForTrigger?.()) break;
			// find AOE projectiles like stinking cloud
			if (flags === 1 && pro.Extension && !pro.isWaitingForTrigger?.()) break;
		} while (pro);
		return { trap: pro ?? null, iter: i };
	}

	/** GetReverbProperties (Map.cpp:244–251) — verified. */
	getReverbProperties() {
		if (this.reverb) return this.reverb.properties;
		return { type: 0 /* EFX_REVERB_GENERIC */, enabled: true };
	}

	/** GetTrapCount (Map.cpp:879–889) — verified. */
	getTrapCount(iter) {
		let cnt = 0;
		let i = 0; // iter = projectiles.begin()
		// bound: getNextTrap answers the next index, so the walk advances; no trap ends it.
		while (true) {
			const r = this.getNextTrap(i, 0);
			if (!r.trap) break;
			cnt++;
			i = r.iter;
		}
		return cnt;
	}

	/** GetTraversabilityCacheData (Map.cpp:678–681) — verified, unit-tested (map-reverb.test.js). */
	getTraversabilityCacheData() {
		return this.traversabilityCache.getData();
	}

	/** GetWeather (Map.cpp:3293–3306) — verified. */
	getWeather() {
		const roll = () => (this.services.roll ?? coreRoll)(1, 100, 0); // core->Roll (was a constant 50)
		if ((this.Rain ?? 0) >= roll()) {
			// Map.cpp:3299–3301 — a rare-lightning day rides on top of the rain type.
			if ((this.Lightning ?? 0) >= roll()) return WB.RARELIGHTNING | WB.RAIN;
			return WB.RAIN;
		}
		if ((this.Snow ?? 0) >= roll()) return WB.SNOW;
		// TODO: handle WB_FOG the same way when we start drawing it
		return WB.NORMAL;
	}

	/** HandleAutopauseForVisible (Map.cpp:1686–1698) — the one port; SetPriority calls it
	 * (Map.cpp:2405,2419). core->HasFeature comes from the map's services or, as
	 * #isThirdEdition reads it, the game's. — verified. */
	handleAutopauseForVisible(actor, doPause) {
		const hasFeature = this.services.hasFeature ?? this.services.game?.svc?.().hasFeature;
		// this MC_ENABLED use looks more like MC_BEENINPARTY it replaced; leftover?
		if (
			actor.Modified[IE.IE_EA] > IE.EA_EVILCUTOFF &&
			!(actor.getInternalFlag() & IF.STOPATTACK) &&
			(!hasFeature?.(GFFlags.RULES_3ED) || !(actor.getSafeStat(IE.IE_MC_FLAGS) & IE.MC_ENABLED))
		) {
			if (doPause && !(actor.getInternalFlag() & IF.TRIGGER_AP)) {
				this.services.autopause?.(AUTOPAUSE.ENEMY, actor);
			}
			actor.setInternalFlag(IF.TRIGGER_AP, BitOp.OR);
			return true;
		}
		return false;
	}

	/** HasVVCCell (Map.cpp:2496–2516) — verified (remaining VVC duration at point). */
	hasVVCCell(resource, p) {
		let ret = 0;
		for (const vvc of this.vvcCells ?? []) {
			if (!p.isInvalid?.() && (vvc.Pos.x !== p.x || vvc.Pos.y !== p.y)) continue;
			if (resource !== vvc.ResName) continue;
			// This port also stores bare ScriptedAnimations (Map.addVVCell).
			const sca = vvc.getSingleObject?.() ?? (vvc.getSequenceDuration ? vvc : null);
			if (sca) {
				const tmp =
					((sca.getSequenceDuration(this.services.defaultTicksPerSec ?? 15) ?? 0) -
						(sca.getCurrentFrame?.() ?? 0)) >>>
					0;
				if (tmp > ret) ret = tmp;
			} else {
				ret = 1;
			}
		}
		return ret;
	}

	/** HasWeather (Map.cpp:3285–3291) — verified. */
	hasWeather() {
		if (
			(this.AreaType & (AREA_TYPE.WEATHER | AREA_TYPE.OUTDOOR)) !==
			(AREA_TYPE.WEATHER | AREA_TYPE.OUTDOOR)
		) {
			return false;
		}
		// core->GetDictionary().Get("Weather", true); the map seam is getDictionaryValue
		const weather = this.services.getDictionaryValue?.("Weather", 1) ?? 1;
		return Boolean(weather);
	}

	/** InitActors (Map.cpp:1700–1710) — SetMap and MarkVisited for every actor, back to
	 * front so actors added by the SetMap effects are skipped. Verified. */
	initActors() {
		if (this.services.useAsLibrary) return;
		// setting the map can run effects; ignore any actors that might get added
		let i = this.actors.length;
		while (i--) {
			const actor = this.actors[i];
			actor.setMap(this);
			this.markVisited(actor);
		}
	}

	/** JumpActors (Map.cpp:1983–1995) — DNJ_JUMP actors settle on a free navmap spot
	 * (unless any DNJ_BIRD bit is set), then the flag clears. Verified. */
	jumpActors(jump) {
		for (const actor of this.actors) {
			if (actor.Modified[IE.IE_DONOTJUMP] & DNJ.JUMP) {
				if (jump && !(actor.getStat(IE.IE_DONOTJUMP) & DNJ.BIRD)) {
					this.clearSearchMapFor(actor);
					this.adjustPositionNavmap(actor.Pos, { w: 0, h: 0 });
					actor.impedeBumping?.();
				}
				actor.setBase(IE.IE_DONOTJUMP, 0);
			}
		}
	}

	/** LoadIniSpawn (Map.cpp:2802–2810) — the only caller is gated on GFFlags::SPAWN_INI
	 * ("pst, iwd, iwd2", globals.h:72; Game.cpp:897–901), so BG2 never reaches it. */
	loadIniSpawn() {
		// Map.cpp:2802–2810 — the ref is the script name under RESDATA_INI, else the WED.
		// r1708: this was a host hook nothing supplied; the IniSpawn law is engine code.
		const services = this.services.iniSpawnServices;
		if (!services) {
			if (!this.#iniSpawnWarned) {
				this.#iniSpawnWarned = true;
				log(
					LogLevel.WARNING,
					"Map",
					"LoadIniSpawn: {} has no IniSpawn services",
					this.getScriptName?.() ?? "?",
				);
			}
			return;
		}
		const ref = this.services.hasFeature?.(GFFlags.RESDATA_INI)
			? this.getScriptName().slice(0, RESREF_SIZE)
			: this.WEDResRef;
		this.INISpawn = new IniSpawn(this, ref, services);
	}

	/** MoveVisibleGroundPiles (Map.cpp:3188–3233) — merge every explored pile into
	 * the pile at `pos`, then regroup duplicate items at the end. Verified. */
	moveVisibleGroundPiles(pos) {
		// creating the container at the given position
		const othercontainer = this.getPile(pos);
		if (!othercontainer) return;
		const containers = this.tileMap?.getContainers?.() ?? [];
		let containerCount = containers.length;
		while (containerCount--) {
			const c = containers[containerCount];
			if (c.containerType === IE_CONTAINER_PILE && c !== othercontainer && this.isExplored(c.Pos)) {
				// transfer the pile to the other container
				this.#mergePiles(c, othercontainer);
				// remove now empty pile immediately
				if (this.tileMap?.cleanupContainer?.(c)) {
					this.forgetStencil(c);
				}
			}
		}
		// reshuffle the items so they are sorted
		let i = othercontainer.inventory.getSlotCount();
		if (i < 3) return; // nothing to do
		// sort by removing all items that have copies and readding them at the end
		while (i--) {
			const item = othercontainer.inventory.getSlotItem(i);
			let count = othercontainer.inventory.countItems(item.ItemResRef, false);
			if (count === 1) continue;
			while (count) {
				const slot = othercontainer.inventory.findItem(item.ItemResRef, 0, --count);
				if (slot === -1) continue;
				// containers don't really care about position, so every new item is placed at the last spot
				const newItem = othercontainer.removeItem(slot, 0);
				othercontainer.addItem(newItem);
			}
		}
	}

	/** MergePiles (Map.cpp:3151–3186) — merges pile 1 into pile 2, topping up partial
	 * stacks before adding new slots. Verified. */
	#mergePiles(donorPile, pile) {
		let i = donorPile.inventory.getSlotCount();
		while (i--) {
			const item = donorPile.removeItem(i, 0);
			const count = pile.inventory.countItems(item.ItemResRef, false);
			if (count === 0) {
				pile.addItem(item);
				continue;
			}
			// ensure slots are stacked fully before adding new ones
			let skipped = count;
			let c = count;
			while (c) {
				const slot = pile.inventory.findItem(item.ItemResRef, 0, --c);
				// Map.cpp:3164 `assert(slot != -1)`: CountItems counts by resref, while
				// FindItem(resref, 0, skip) also skips IE_INV_ITEM_UNDROPPABLE, so an undroppable
				// duplicate exhausts the search and upstream aborts. The port logs the
				// unreconciled count and gives the item its own slot instead of dereferencing
				// undefined (rule 12; round-48 GP48-2).
				if (slot === -1) {
					log(
						LogLevel.WARNING,
						"Map",
						"MergePiles: {} counted {} time(s) but FindItem found no slot at skip {}",
						item.ItemResRef,
						count,
						c,
					);
					pile.addItem(item);
					skipped = 1;
					break;
				}
				const otheritem = pile.inventory.getSlotItem(slot);
				if (otheritem.Usages[0] === otheritem.MaxStackAmount) {
					// already full (or nonstackable), nothing to do here
					skipped--;
					continue;
				}
				if (pile.inventory.mergeItems(slot, item) !== ASI.SUCCESS) {
					// merge failed (add whole) or went over the limit (add remainder)
					pile.addItem(item);
				}
				skipped = 1;
				break;
			}
			// all found slots were unsuitable, so dump the item to a new one
			if (!skipped) pile.addItem(item);
		}
	}

	/** PlayAreaSong (Map.cpp:2213–2272) — -2 picks the day/night song, -1 continues the last master
	 * area's, unresolvable areas go silent process-wide, Battle arms CombatCounter. The music
	 * manager is a skipped audio seam (boot plan). — verified, unit-tested (map-music.test.js). */
	playAreaSong(songType, restart = true, hard = false) {
		const musicMgr = this.services.musicMgr;
		const scriptName = this.getScriptName();
		if (silentAreas.has(scriptName.toLowerCase())) {
			// already gave up on this one; avoid reloading master area every script update
			musicMgr?.end?.();
			return;
		}
		let st = songType;
		let songTypeIdx = st;
		if (
			st === 0xffff /* AreaSong::Invalid */ ||
			this.SongList?.[songTypeIdx] === 0xfffffffe /* -2 */
		) {
			// select AreaSong::Day or AreaSong::Night (dusk/dawn/night treated as night)
			st = this.services.timeOfDay?.() === 1 ? 0 : 1;
			songTypeIdx = st;
		}
		let pl = this.SongList?.[songTypeIdx] ?? 0;
		const hasContinuation = this.services.hasFeature?.(GFFlags.HAS_CONTINUATION);
		const game = this.services.game;
		// handle -1 (last master area's song); keep subareas quiet which disable music with pl=0
		let poi = this.services.getMusicPlaylist?.(pl) ?? "";
		if (isStar(poi) && pl && !this.masterArea && hasContinuation) {
			const bc1Idx = 19; // fallback to first BG1 battle music, should never be hit
			const lastMasterArea = game?.getMap?.(game.lastMasterArea, false);
			pl = lastMasterArea ? lastMasterArea.SongList[songTypeIdx] : bc1Idx;
			poi = this.services.getMusicPlaylist?.(pl) ?? "";
			if (isStar(poi)) silentAreas.add(scriptName.toLowerCase());
		}
		if (isStar(poi)) {
			// ease off the music if possible; playlists without exit segment are forcefully ended
			musicMgr?.end?.();
			return;
		}
		// check if restart needed (either forced or the current song is different)
		if (!restart && musicMgr?.isCurrentPlayList?.(poi)) return;
		const ret = musicMgr?.switchPlayList?.(poi, hard);
		if (ret) {
			this.services.disableMusicPlaylist?.(pl); // disable the faulty musiclist entry
			return;
		}
		if (st === 3 /* AreaSong::Battle */) {
			game.combatCounter = 150;
		}
	}

	/** Map.cpp:2006–2014 — petrified statues survive both cleanup passes. */
	isExpiredCorpse(ac) {
		return (
			Boolean(ac.Modified[IE.IE_STATE_ID] & (IE.STATE_NOSAVE & ~IE.STATE_PETRIFIED)) &&
			!(ac.Modified[IE.IE_MC_FLAGS] & IE.MC_KEEP_CORPSE) &&
			(ac.Timers?.removalTime ?? 0) <= ((this.game ?? this.services.game)?.gameTime ?? 0) &&
			!ac.persistent?.()
		);
	}
	/** RemoveExpiredCorpses (Map.cpp:2017–2025) */
	removeExpiredCorpses() {
		for (let i = this.actors.length - 1; i >= 0; i--) {
			const ac = this.actors[i];
			if (ac.Timers?.removalTime && this.isExpiredCorpse(ac)) this.deleteActor(i);
		}
	}
	/** PurgeArea (Map.cpp:2028–2073) — cleanup before the area is written out. Verified. */
	purgeArea(items) {
		this.InternalFlags |= IF.JUSTDIED; // area marked for swapping out
		// 1. remove dead actors without 'keep corpse' flag
		let i = this.actors.length;
		while (i--) {
			const ac = this.actors[i];
			ac.setMap(null); // clear the reference (dropping map from memory)
			if (this.isExpiredCorpse(ac)) this.deleteActor(i);
		}
		// 2. remove any non critical items
		if (items) {
			const containers = this.tileMap?.getContainers?.() ?? [];
			let containerCount = containers.length;
			while (containerCount--) {
				const c = containers[containerCount];
				if (c.containerType === IE_CONTAINER_PILE) {
					let j = c.inventory.getSlotCount();
					while (j--) {
						const itemslot = c.inventory.getSlotItem(j);
						if (itemslot.Flags & IE_INV_ITEM.CRITICAL) continue;
						c.inventory.removeItem(j);
					}
				}
				this.tileMap?.cleanupContainer?.(c);
				this.forgetStencil(c);
			}
		}
		// 3. reset living neutral actors to their HomeLocation (mirroring original behaviour)
		for (const actor of this.actors) {
			if (!actor.getRandomWalkCounter?.()) continue;
			if (actor.getStat(IE.IE_MC_FLAGS) & IE.MC_IGNORE_RETURN) continue;
			if (!actor.validTarget?.(GA.NO_DEAD | GA.NO_UNSCHEDULED | GA.NO_ALLY | GA.NO_ENEMY)) continue;
			const hl = actor.HomeLocation;
			if (
				hl &&
				!hl.isZero?.() &&
				!hl.isInvalid?.() &&
				(actor.Pos.x !== hl.x || actor.Pos.y !== hl.y)
			) {
				actor.setPos(hl);
			}
		}
	}

	/** RandomWalk (Map.cpp:2689–2692) — delegates CalculateRandomWalkPoint with game step time (gamedata->GetStepTime via DI seam). — verified, unit-tested (map-verify.test.js). */
	randomWalk(s, size, radius, caller, outStep) {
		const step = calculateRandomWalkPoint(
			this.tileProps,
			s,
			size,
			radius,
			caller?.getSpeed?.() ?? 0,
			caller ? this.getStepTime(caller) : 0,
		);
		if (!step) return false;
		if (outStep && typeof outStep === "object") Object.assign(outStep, step);
		return true;
	}

	/** the debug dump of area state — Map.cpp:2633–2662: scripts list, global
	 * id, outdoor/daynight/extended-night/weather flags, city|forest|dungeon
	 * subtype, rest availability, projectile count, and (when asked) live actors.
	 * Point renders as x,y (fmt parity). — verified, unit-tested (map-verify.test.js). */
	dump(showActors = false, game = this.services?.game ?? this.game) {
		const yesNo = (value) => (value ? "Yes" : "No");
		let buffer = `Debugdump of Area ${this.getScriptName()}:\nScripts:`;
		for (const script of this.Scripts) {
			buffer += ` ${script?.getName?.() ?? "<none>"}`;
		}
		buffer += "\n";
		buffer += `Area Global ID:  ${this.getGlobalID()}\n`;
		buffer += `OutDoor: ${yesNo(this.AreaType & AREA_TYPE.OUTDOOR)}\n`;
		buffer += `Day/Night: ${yesNo(this.AreaType & AREA_TYPE.DAYNIGHT)}\n`;
		buffer += `Extended night: ${yesNo(this.AreaType & AREA_TYPE.EXTENDED_NIGHT)}\n`;
		buffer += `Weather: ${yesNo(this.AreaType & AREA_TYPE.WEATHER)}\n`;
		buffer += `Area Type: ${this.AreaType & (AREA_TYPE.CITY | AREA_TYPE.FOREST | AREA_TYPE.DUNGEON)}\n`;
		buffer += `Can rest: ${yesNo(game?.canPartyRest(RestChecks.Area) ?? false)}\n`;
		buffer += `Projectile count: ${this.projectiles.length}\n`;
		if (showActors) {
			buffer += "\n";
			for (const actor of this.actors) {
				if (actor.validTarget(GA.NO_DEAD | GA.NO_UNSCHEDULED)) {
					buffer += `Actor: ${actor.getName()} (${actor.getGlobalID()} ${actor.getScriptName()}) at ${actor.Pos.x},${actor.Pos.y}\n`;
				}
			}
		}
		log(LogLevel.DEBUG, "Map", buffer);
		return buffer;
	}

	/** RemoveMapNote (Map.cpp:2780–2788) — drop the first editable note at the point. */
	removeMapNote(point) {
		for (let i = 0; i < this.mapnotes.length; i++) {
			const note = this.mapnotes[i];
			if (!note.readonly && note.Pos.equals(point)) {
				this.mapnotes.splice(i, 1);
				break;
			}
		}
	}

	/** ResolveTerrainSound (Map.cpp:630–658) — terrain.2da sound groups keyed by a
	 * case-insensitive ResRefMap, indexed by the searchmap material. Verified. */
	resolveTerrainSound(resref, p) {
		// lazy-load the terrain.2da sound groups (static in upstream)
		if (!this._terrainSounds) {
			this._terrainSounds = new Map();
			const tm =
				this.services.gameData?.loadTable?.("terrain") ?? this.services.loadTable?.("terrain");
			if (tm) {
				// Map.cpp:639–648 — only the named row supplies material sounds.
				const r = tm.getRowIndex("SOUND");
				if (r >= 0) {
					const group = String(tm.getRowName(r)).toUpperCase();
					const refs = [];
					for (let i = 0; i < 16; i++) refs.push(tm.queryField(r, i));
					this._terrainSounds.set(group, refs);
				}
			} else {
				// upstream asserts the table exists
				log(LogLevel.ERROR, "Map", "ResolveTerrainSound: terrain.2da is missing");
			}
		}
		const key = String(resref ?? "").toUpperCase();
		if (this._terrainSounds.has(key)) {
			const type = this.tileProps.queryMaterial(new SearchmapPoint(p));
			return this._terrainSounds.get(key)[type] ?? "";
		}
		return "";
	}

	/** SelectActors (Map.cpp:1997–2004) — quietly select every controllable actor. Verified. */
	selectActors() {
		for (const actor of this.actors) {
			if (actor.Modified[IE.IE_EA] < IE.EA_CONTROLLABLE) {
				this.services.game?.selectActor(actor, true, SELECT_QUIET);
			}
		}
	}

	/** SetAmbients (Map.cpp:2740–2754) — drop the old ambients from the manager, adopt the new set and build the reverb from the id, or from the WED ref when invalid. — verified, unit-tested (map-accessors.test.js). */
	setAmbients(ambs, id = EFX_PROFILE_REVERB_INVALID) {
		this.services.ambientMgr?.removeAmbients?.(this.ambients);
		this.ambients = ambs;
		this.reverbID = id;
		if (id !== EFX_PROFILE_REVERB_INVALID) {
			this.reverb = this.services.createMapReverb?.(this.AreaType, id);
		} else {
			this.reverb = this.services.createMapReverb?.(this.AreaType, this.WEDResRef);
		}
	}

	/** SetBackground (Map.cpp:3477–3483) — the ImageMgr sprite and its duration. Upstream
	 * dereferences a missing image; the port logs it (rule 12). — verified, unit-tested (map-accessors.test.js). */
	setBackground(bgResRef, duration) {
		const bmp = this.services.getImageMgr?.(bgResRef);
		if (!bmp) log(LogLevel.ERROR, "Map", "SetBackground: image {} unavailable", bgResRef);
		this.Background = bmp?.getSprite2D?.() ?? null;
		this.BgDuration = duration;
	}

	// SetPriority is ported as the private #setPriority above (private upstream);
	// the round-650 public duplicate stub was removed (r659).

	/** SetTileMapProps (Map.cpp:239–242). — verified, unit-tested (map-accessors.test.js). */
	setTileMapProps(props) {
		this.tileProps = props;
	}

	/** SetTrackString (Map.cpp:3392–3397) — verified. */
	setTrackString(strref, flg, difficulty) {
		this.tracking ??= {};
		this.tracking.text = strref;
		this.tracking.enabled = flg;
		this.tracking.difficulty = difficulty;
	}

	/** SetupAmbients (Map.cpp:2756–2761) — Reset, then hand over this map's ambients.
	 * — verified, unit-tested (map-accessors.test.js). */
	setupAmbients() {
		const ambim = this.services.ambientMgr;
		ambim?.reset?.();
		ambim?.setAmbients?.(this.ambients);
	}

	/** Shout (Map.cpp:1605–1627) — propagate heard/help triggers to listeners in
	 * audible range (or all, if global), skipping the shouter. Verified; pinned by
	 * map-shout.test.js. */
	shout(actor, shoutID, global) {
		for (const listener of this.actors) {
			// skip the shouter so gpshout's InMyGroup(LastHeardBy(Myself)) gets two distinct actors
			if (listener === actor) continue;
			if (!global && !withinAudibleRange(actor, listener.Pos, this.services)) continue;
			if (shoutID) {
				listener.addTrigger?.(new TriggerEntry(TRIGGER.heard, actor.getGlobalID(), shoutID));
				listener.objects.LastHeard = actor.getGlobalID();
			} else {
				listener.addTrigger?.(new TriggerEntry(TRIGGER.help, actor.getGlobalID()));
				listener.objects.LastHelp = actor.getGlobalID();
			}
		}
	}

	/** Sparkle (Map.cpp:3323–3373) — spawn a particle system ordered by height.
	 * Verified. */
	sparkle(duration, color, type, pos, fragAnimID = 0, zpos = 0) {
		const Zpos = zpos || 30;
		let path = SP_PATH.FLIT;
		let grow = SP_SPAWN.SOME;
		let size = 100;
		let width = 40;
		let ttl = duration;
		// the high word is ignored in the original engine (compatibility hack)
		switch (type & 0xffff) {
			case SPARKLE_SHOWER: // simple falling sparks
				path = SP_PATH.FALL;
				grow = SP_SPAWN.FULL;
				size = 100;
				width = 40;
				ttl = duration;
				break;
			case SPARKLE_PUFF:
				path = SP_PATH.FOUNT; // sparks go up and down
				grow = SP_SPAWN.SOME;
				size = 40;
				width = 40;
				ttl = (this.services.game.gameTime + Zpos) >>> 0; // Map.cpp:3348 — timetolive is ieDword (Particles.h:113)
				break;
			case SPARKLE_EXPLOSION: // this isn't in the original engine, but it is a nice effect to have
				path = SP_PATH.EXPL;
				grow = SP_SPAWN.FULL; // all at once (SPARKTRAIL-1): the next ones come from the next place
				size = 10;
				width = 40;
				ttl = (this.services.game.gameTime + Zpos) >>> 0; // Map.cpp:3355 — timetolive is ieDword
				break;
			default:
				break;
		}
		// new Particles(size): the particle clock and video stay Particles' own defaults
		const sparkles = new Particles(size, {
			game: this.services.game,
			loadTable: (name) => this.services.gameData?.loadTable(name),
			createCharAnimations: this.services.createCharAnimations,
		});
		sparkles.setOwner(this);
		sparkles.setRegion(pos.x - ((width / 2) | 0), pos.y - Zpos, width, Zpos);
		sparkles.setTimeToLive(ttl);
		let style = SP_TYPE.POINT;
		if (fragAnimID) {
			style = SP_TYPE.BITMAP;
			sparkles.setBitmap(fragAnimID);
		}
		sparkles.setType(style, path, grow);
		sparkles.setColorIndex(color);
		sparkles.setPhase(P_GROW);
		this.particles ??= [];
		let i = 0;
		while (i < this.particles.length && this.particles[i].getHeight() < pos.y) i++;
		this.particles.splice(i, 0, sparkles);
	}

	/** SpawnsAlive (Map.cpp:2201–2211) — verified. */
	spawnsAlive() {
		for (const actor of this.actors) {
			if (!actor.validTarget?.(GA.NO_DEAD | GA.NO_UNSCHEDULED)) continue;
			if (actor.Spawned) return true;
		}
		return false;
	}

	/**
	 * UpdateProjectiles (Map.cpp:1592–1603) — verified, unit-tested
	 * (r1592-map-projectiles-clickcore.test.js, r2095-projectiles.test.js).
	 *
	 * The oracle walks a `std::list` with an iterator bound to the *node* it updated
	 * (`it = projectiles.begin(); (*it)->Update(); … erase(it)`), so a projectile may insert
	 * children into the same list mid-update (`Map.cpp:2468–2476` sorts the insert by height)
	 * without disturbing the walk. A numeric index over the JS array is not that iterator: an
	 * insert at or before `i` shifts the projectile down, so the old loop updated the spawner a
	 * second time and walked the fresh child in the same tick, and the `splice(i, 1)` of an
	 * expired one removed the *child* instead of the spawner (PROJ-1). Re-anchoring on the
	 * object after every update restores the list semantics: children that sorted ahead of it
	 * stay unvisited this tick (the `begin()…it` prefix is never revisited), the ones that
	 * sorted behind it are reached, and the erase names the projectile that expired.
	 */
	updateProjectiles() {
		let i = 0;
		while (i < this.projectiles.length) {
			const pro = this.projectiles[i];
			pro.update?.();
			const at = this.projectiles.indexOf(pro);
			if (pro.isStillIntact?.()) {
				i = at < 0 ? i + 1 : at + 1;
			} else {
				if (at >= 0) this.projectiles.splice(at, 1);
				this.forgetStencil(pro);
				i = at >= 0 ? at : i + 1;
			}
		}
	}

	/** UpdateTraversabilityCache (Map.cpp:673–676) — verified, unit-tested (batch68-traversability.test.js).
	 * Port addition: upstream's Map is only constructed together with its TileProps, while our Map exists
	 * from `new AreaMap(area, new TileMap(), …)` before any WED is loaded (`tileProps` null until
	 * `setTileMap`). The scheduler now walks *every* map on the frame a request arrives
	 * (PathFinderScheduler.cpp:477–481), so an authored map with no tile grid must log and report "not
	 * updated" instead of dereferencing the missing grid (rule 12). */
	updateTraversabilityCache() {
		if (!this.tileProps) {
			// module-level (not `#noTileProps`) so the guard also answers for the delegation the
			// `batch68-traversability` pin drives through `AreaMap.prototype … .call(map)`.
			warnNoTileGrid(this);
			return false;
		}
		return this.traversabilityCache.update();
	}

	/** WallsIntersectingRegion (Map.cpp:1220–1270) — 640×480 wall-group buckets; negative origins clip
	 * (a fully off-map region then fails IntersectsRegion, as upstream's unsigned span does); with loc,
	 * walls the point is behind go first. — verified, unit-tested (map-accessors.test.js). */
	wallsIntersectingRegion(r, includeDisabled, loc) {
		if (!this.wallGroups && this.wed) this.setWallGeometry(this.wed);
		// WallGroups: collections of wall polygons intersecting a 640x480 region
		const groupHeight = 480;
		const groupWidth = 640;
		const rr = new Region(r);
		if (rr.x < 0) {
			rr.w += rr.x;
			rr.x = 0;
		}
		if (rr.y < 0) {
			rr.h += rr.y;
			rr.y = 0;
		}
		const ceilDiv = (a, b) => Math.ceil(a / b);
		const pitch = ceilDiv((this.tileMap?.XCellCount ?? 0) * 64, groupWidth);
		const ymin = Math.floor(rr.y / groupHeight);
		const maxHeight = ceilDiv((this.tileMap?.YCellCount ?? 0) * 64, groupHeight);
		const ymax = Math.min(maxHeight, ceilDiv(rr.y + rr.h, groupHeight));
		const xmin = Math.floor(rr.x / groupWidth);
		const xmax = Math.min(pitch, ceilDiv(rr.x + rr.w, groupWidth));
		const set = { first: [], second: [] };
		const infront = set.first;
		const behind = set.second;
		for (let y = ymin; y < ymax; y++) {
			for (let x = xmin; x < xmax; x++) {
				const group = this.wallGroups?.[y * pitch + x] ?? [];
				for (const wp of group) {
					if (wp.wallFlag & WF_DISABLED && !includeDisabled) continue;
					if (!rr.intersectsRegion(wp.BBox)) continue;
					if (!loc || wp.pointBehind(loc)) infront.push(wp);
					else behind.push(wp);
				}
			}
		}
		return set;
	}
}
