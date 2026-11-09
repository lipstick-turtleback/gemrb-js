// SPDX-License-Identifier: GPL-2.0-or-later

import { TYPE } from "./constants.js";
/**
 * Doors mounted from ARE V1 door records (0xC8 stride, AREImporter::GetDoor
 * plugins/AREImporter/AREImporter.cpp:802–993). The law:
 * - Door : Highlightable : Scriptable (Door.h:35), owned by TileMap
 *   (TileMap.cpp:54–65 AddDoor: SetName(shortName), SetScriptName(longName)).
 * - scriptName = MakeVariable(longName) — up to 32 bytes with whitespace
 *   skipped, CASE PRESERVED (Scriptable.cpp:86 → ie_types.h:198); the BCS
 *   operand name is likewise copied verbatim (ParseBCS.cpp:37–46) and
 *   TileMap::GetDoor(ieVariable) TileMap.cpp:96–102 is a case-SENSITIVE
 *   exact scriptName match — BG2 scripts name doors exactly as the ARE
 *   stores them. (That is where BCS object-operand names land,
 *   Matching.cpp:280–302; our resolveObject matches case-insensitively as a
 *   host convenience, same extension the actor path already makes.)
 * - Pos = center of the door's current state-polygon BBox, recomputed in
 *   UpdateDoor (Door.cpp:70–74: outline->BBox.x + w/2, y + h/2, SetPos).
 *   DEVIATION: the state polygon comes from the WED DoorTrigger
 *   (TileMapMgr::GetDoorIndices), unported; the ARE closedBBox center is the
 *   faithful stand-in for a door that starts CLOSED (our model never opens
 *   one — see "Deferred" below).
 * - Flags: Door.h bits below; AREImporter ORs DOOR_TRANSPARENT for outdoor
 *   areas (AREImporter.cpp:846).
 * - lockDifficulty = ARE u32 at record+140 (AREImporter.cpp:990).
 *
 * Deferred (this round ports only the lock-bash limb): SetDoorOpen/ToggleTiles
 * (Door.cpp:188–229), the UpdateDoor/DoorTrigger state machine, WED door tile
 * indices (baseClosed), LinkedInfo/InfoPoint pairing (Door.cpp:128–142), the
 * trap limb, open/close sounds (SetSound), and the door->Update() script tick
 * (Map.cpp:575) — the ARE script resRef is kept verbatim for a later round.
 * Door::Update is overridden empty so the map tick (map.js) never runs a door
 * script until that tick is ported.
 */
import { dbg } from "./log.js";
import { Scriptable } from "./scriptable.js";

/** Door.h flag bits. */
export const DOOR_OPEN = 1;
export const DOOR_LOCKED = 2;
export const DOOR_RESET = 4;
export const DOOR_DETECTABLE = 8;
export const DOOR_BROKEN = 16;
export const DOOR_CANTCLOSE = 32;
export const DOOR_LINKED = 64;
export const DOOR_SECRET = 128;
export const DOOR_FOUND = 256;
export const DOOR_TRANSPARENT = 512; // AREImporter.cpp:846 (outdoor areas)
export const DOOR_KEY = 1024;
export const DOOR_SLIDE = 2048;

/**
 * A placed door. Bash law lives in thieving.js (tryBashDoor), mirroring the
 * upstream split Highlightable::TryBashLock / Door::TryBashLock.
 */
export class Door extends Scriptable {
	constructor(block, { globalId = 0 } = {}) {
		super({ type: TYPE.DOOR, globalId });
		/** longName → SetScriptName (TileMap.cpp:62); MakeVariable keeps case,
		 * drops whitespace, truncates to 32 bytes (ie_types.h:198). */
		this.scriptName = (block.longName ?? "").replace(/\s/g, "").slice(0, 32);
		/** shortName → SetName (TileMap.cpp:61), the door art/tile ResRef. */
		this.name = block.shortName ?? "";
		this.flags = block.flags ?? 0;
		this.hp = block.hp ?? 0;
		this.ac = block.ac ?? 0;
		this.lockDifficulty = block.lockDifficulty ?? 0; // AREImporter.cpp:990
		this.discoveryDifficulty = block.discoveryDifficulty ?? 0;
		this.keyResRef = block.keyResRef ?? "";
		this.openSound = block.openSound ?? "";
		this.closeSound = block.closeSound ?? "";
		this.cursor = block.cursor ?? 0;
		this.trapDetectionDifficulty = block.trapDetectionDifficulty ?? 0;
		this.trapRemovalDifficulty = block.trapRemovalDifficulty ?? 0;
		this.trapped = block.trapped ?? 0;
		this.trapDetected = block.trapDetected ?? 0;
		this.trapLaunch = block.trapLaunch ?? null;
		this.openFailureText = block.openFailureText ?? 0xffffffff;
		this.nameStrRef = block.nameStrRef ?? 0xffffffff;
		this.dialog = block.dialog ?? "";
		/** ARE door script resRef; the Map.cpp:575 tick is unported. */
		this.script = block.script ?? "";
		this.openedBBox = block.openedBBox ?? null;
		this.closedBBox = block.closedBBox ?? null;
		/** World-coordinate outlines (AREImporter ReadRegion asPoints). */
		this.openPolygon = block.openPolygon ?? [];
		this.closedPolygon = block.closedPolygon ?? [];
		/** Searchmap cell indices of the impeded blocks (Door.cpp:57–63). */
		this.openImpeded = block.openImpeded ?? [];
		this.closedImpeded = block.closedImpeded ?? [];
		/** Two approach waypoints the engine walks actors to (Door.h toOpen). */
		this.toOpen = block.toOpen ?? [
			{ x: 0, y: 0 },
			{ x: 0, y: 0 },
		];
		// Pos = state-polygon BBox center (Door.cpp:70–74); we start CLOSED,
		// so the ARE closedBBox center stands in for the WED StatePolygon
		// (deviation documented in the header).
		const bb = this.closedBBox;
		this.pos = { x: bb ? bb.x + bb.w / 2 : 0, y: bb ? bb.y + bb.h / 2 : 0 };
	}

	/** Door.h: bool IsLocked() { return (Flags & DOOR_LOCKED); } */
	isLocked() {
		return (this.flags & DOOR_LOCKED) !== 0;
	}

	/**
	 * Door::SetDoorLocked (Door.cpp:144–160). The flag only flips when the
	 * door is not already in the requested state (locked on an already-locked
	 * door is a no-op, same for unlock); the sound (last param) and the
	 * REVERSE_DOOR auto-close limb (BG2: feature off) are unported.
	 */
	setDoorLocked(locked) {
		if (locked) {
			if (this.flags & DOOR_LOCKED) return;
			this.flags |= DOOR_LOCKED;
		} else {
			if (!(this.flags & DOOR_LOCKED)) return;
			this.flags &= ~DOOR_LOCKED;
		}
		dbg("Door", "{} locked={}", this.scriptName, locked);
	}

	/**
	 * Door::GetClosestApproach (Door.cpp:352–361): the nearer of the two
	 * toOpen waypoints, with the distance measured by the PLAIN
	 * Distance(Point, Point) — hypot, no personal-radius term (unlike
	 * PersonalDistance). Returns { pos, distance }.
	 */
	closestApproach(src) {
		const a = this.toOpen[0];
		const b = this.toOpen[1];
		const da = Math.hypot(a.x - src.x, a.y - src.y);
		const db = Math.hypot(b.x - src.x, b.y - src.y);
		return db < da ? { pos: b, distance: db } : { pos: a, distance: da };
	}

	/**
	 * The map tick calls update() on doors (map.js), but the upstream
	 * door->Update() script tick (Map.cpp:575) is unported — see header.
	 */
	update() {}
}
