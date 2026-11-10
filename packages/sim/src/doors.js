// SPDX-License-Identifier: GPL-2.0-or-later

import { PATH_MAP_FLAGS } from "@grb/core";
import {
	TRIGGER_CLOSED,
	TRIGGER_DETECTED,
	TRIGGER_HARMLESS_CLOSED,
	TRIGGER_HARMLESS_OPENED,
	TRIGGER_OPENED,
	TYPE,
} from "./constants.js";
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
 *   UpdateDoor (Door.cpp:70–74: outline->BBox.x + w/2, y + h/2, SetPos); the
 *   polygon is the ARE open/closed trigger polygon (see Deferred).
 * - Flags: Door.h bits below; AREImporter ORs DOOR_TRANSPARENT for outdoor
 *   areas (AREImporter.cpp:846).
 * - lockDifficulty = ARE u32 at record+140 (AREImporter.cpp:990).
 * - Open/close state machine ported (round 70): SetDoorOpen → ToggleTiles →
 *   UpdateDoor (Door.cpp:231–272, 103–124, 65–101) with ImpedeBlocks search
 *   map repainting (Door.cpp:57–63), InfoPoint INFO_DOOR sync (Door.cpp:91–98,
 *   Scriptable.h:59), triggers (opened 0x52 / closed 0x53 / harmless-opened
 *   0x9d / harmless-closed 0x9e, Scriptable.h), the BG2 auto-unlock-on-open
 *   limb (Door.cpp:257), the load-time paint AREImporter.cpp:424–428 calls
 *   (which is why the Ticks > 0 guard exists — Door.cpp:256 "we shouldn't
 *   touch it on load"), Door::TryUnlock with DOOR_KEY key consumption
 *   (Door.cpp:274–281 → Highlightable.cpp:81–132), Door::TryPickLock
 *   (Door.cpp:310–315), Visible (Door.cpp:299–302) and the door->Update()
 *   tick (Scriptable.cpp:161–163 via Map.cpp:575).
 *
 * Deferred (still): the WED door tile overlay indices (ToggleTiles state→
 * tileIndex loop, Door.cpp:118–120 — presentation, unported WED overlay
 * store) and the WED wall-stencil groups; the STATE-POLYGON UpdateDoor and
 * HitTest use is faithful without them — DoorTrigger::StatePolygon returns
 * the ARE open/closed trigger polygons (Door.cpp:47–50, fed at
 * AREImporter.cpp:931), the WED groups only disable wall stencils
 * (DoorTrigger::SetState Door.cpp:27–40, a presentation concern).
 * BlockedOpen/JumpActors actor push + IE_DONOTJUMP
 * (Door.cpp:201–229 — the sim has no actor-push subsystem, so the playsound
 * blocking gate can never block and the limb is skipped); open/close sounds
 * surface as `{kind:"sound"}` events for the host (no audio subsystem in
 * sim); SetDoorLocked's sounds likewise; DOOR_HIDDEN (Door.h:31) is
 * iwd2-only, never set by our ARE boot.
 */
import { inBBox, pointInPolygon } from "./containers.js";
import { dbg } from "./log.js";
import { Scriptable } from "./scriptable.js";

const { DOOR_OPAQUE, DOOR_IMPASSABLE } = PATH_MAP_FLAGS;
/** TileProps.h:27 — PathMapFlags::IMPASSABLE = 0: the ImpedeBlocks "clear"
 * value (Door.cpp:60-61 paint(p, tmp | 0) after `& NOTDOOR` removes only the
 * door bits, so passing IMPASSABLE clears the door stamp and keeps terrain). */
const IMPASSABLE = 0;

/** INFO_DOOR (Scriptable.h:59): info trigger blocked by a closed door. */
export const INFO_DOOR = 2048;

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
export const DOOR_HIDDEN = 8192; // Door.h:31 (iwd2-only, never set here)
export const DOOR_LOCKEDINFOTEXT = 0x8000; // Door.h:33 (custom LockedStrRef refusal, iwd2)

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
		/** ARE InfoPoint NAME (24 B, AREImporter.cpp:874–877) whose INFO_DOOR
		 * bit the door toggles while open/closed (Door.cpp:91–98;
		 * TileMap::GetInfoPoint TileMap.cpp:307–315 matches case-sensitively
		 * on the script name). GemRB stores it MakeVariable-normalized
		 * (AREImporter.cpp:988), so we normalize the same way: whitespace
		 * dropped, case kept, 32-byte cap (ie_types.h:198). */
		this.linkedInfo = (block.linkedInfo ?? "").replace(/\s/g, "").slice(0, 32);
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
		// Pos = closed-state BBox center — the same position UpdateDoor
		// computes for a closed door from the ARE trigger polygon's BBox
		// (Door.cpp:70–74; AREImporter hands the record bbox to the polygon,
		// AREImporter.cpp:928–931), integer w/2 (ieWord division). ARE load
		// then paints every door closed via SetDoorOpen (AREImporter.cpp:
		// 424–428, area-boot); this is just the pre-boot value.
		const bb = this.closedBBox;
		this.pos = { x: bb ? bb.x + ((bb.w / 2) | 0) : 0, y: bb ? bb.y + ((bb.h / 2) | 0) : 0 };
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

	/** Door.h: bool IsOpen() { return (Flags & DOOR_OPEN); } — the BG2 path
	 * of Door::IsOpen (Door.cpp:163–170): REVERSE_DOOR is off, so the plain
	 * flag is the state. */
	isDoorOpen() {
		return (this.flags & DOOR_OPEN) !== 0;
	}

	/**
	 * Door::SetDoorOpen (Door.cpp:231–272) → ToggleTiles (:103–124) →
	 * UpdateDoor (:65–101). addTrigger defaults TRUE (Door.h:98) — even the
	 * ARE load call (AREImporter.cpp:424–428) queues the harmless-opened/
	 * -closed trigger; only the BCS OpenDoor action suppresses it.
	 * Deviations (header): the playsound actor-push limb BlockedOpen +
	 * JumpActors (:233–242) is skipped; Ticks > 0 guards the auto-unlock
	 * (:255–257, "we shouldn't touch it on load"). Returns { events }.
	 */
	setDoorOpen(open, { playsound = false, openerId = 0, addTrigger = true, map = null } = {}) {
		const events = [];
		// :233–242: on playsound, BlockedOpen may bounce actors out of the
		// doorway (JumpActors). No actor-push model — limb skipped.
		if (open) {
			if (addTrigger) {
				this.addTrigger(this.trapped ? TRIGGER_OPENED : TRIGGER_HARMLESS_OPENED, openerId); // :241
			}
			// :243–258: auto-unlock sits inside the Open branch but OUTSIDE
			// the addTrigger guard — OpenDoor's addTrigger=false still
			// unlocks a timed lock once Ticks > 0.
			if (this.ticks > 0) this.setDoorLocked(false);
		} else if (addTrigger) {
			this.addTrigger(this.trapped ? TRIGGER_CLOSED : TRIGGER_HARMLESS_CLOSED, openerId); // :260–266
		}
		this.toggleTiles(open, playsound, events);
		this.updateDoor(map);
		events.push({ kind: "ui", action: "reset-target-mode" }); // core->SetEventFlag(EF_TARGETMODE) :271
		return { events };
	}

	/**
	 * Door::ToggleTiles (Door.cpp:103–124) without the WED overlay index
	 * loop (:118–120, unported). The sound leg (:109–116) becomes an event;
	 * :123 rewrites the flag — BG2 REVERSE_DOOR off ⇒ flag == requested
	 * state.
	 */
	toggleTiles(open, playsound, events) {
		if (playsound) {
			const resRef = open ? this.openSound : this.closeSound;
			if (resRef) events.push({ kind: "sound", resRef, pos: this.toOpen[0] });
		}
		this.flags = (this.flags & ~DOOR_OPEN) | (open ? DOOR_OPEN : 0); // Door.cpp:123
	}

	/**
	 * Door::UpdateDoor (Door.cpp:65–101). DoorTrigger::StatePolygon(state)
	 * is the ARE trigger polygon of the current state (Door.cpp:47–50),
	 * whose BBox is the record's opened/closedBBox (fed at
	 * AREImporter.cpp:928–931): pos = bbox center when an outline exists
	 * (:70–75). ImpedeBlocks law (:76–90): the cells of the OTHER state get
	 * painted value = IMPASSABLE (0 — TileProps.h:27, clears only the door
	 * bits, NOTDOOR mask), the cells of THIS state get pmdflags =
	 * DOOR_IMPASSABLE for TRANSPARENT doors else OPAQUE|IMPASSABLE. A
	 * linked InfoPoint gets INFO_DOOR while closed, cleared while open
	 * (:91–98; lookup = case-sensitive script-name match,
	 * TileMap::GetInfoPoint TileMap.cpp:307–316).
	 */
	updateDoor(map) {
		const open = this.isDoorOpen();
		const outline = open ? this.openPolygon : this.closedPolygon;
		const bb = open ? this.openedBBox : this.closedBBox;
		if (outline?.length && bb) {
			this.pos = { x: bb.x + ((bb.w / 2) | 0), y: bb.y + ((bb.h / 2) | 0) };
		}
		const pmdflags =
			this.flags & DOOR_TRANSPARENT ? DOOR_IMPASSABLE : DOOR_OPAQUE | DOOR_IMPASSABLE; // :76–83
		const sm = map?.searchmap ?? null;
		// :84–90: closed cells first get cleared, open cells painted —
		// an open door paints its openImpeded set, closed the closedImpeded.
		const clearCells = open ? this.closedImpeded : this.openImpeded;
		const paintCells = open ? this.openImpeded : this.closedImpeded;
		for (const c of clearCells) sm?.paintDoor(c.x, c.y, IMPASSABLE);
		for (const c of paintCells) sm?.paintDoor(c.x, c.y, pmdflags);
		if (this.linkedInfo) {
			// Both sides are script names (ieVariable) upstream: the door's
			// LinkedInfo and the InfoPoint's script name are MakeVariable'd
			// (AREImporter.cpp:988; Scriptable::SetScriptName,
			// Scriptable.cpp:86), and GetInfoPoint compares them exactly
			// (TileMap.cpp:307–316). Our ARE records hold the raw 32/24 B
			// fields, so normalize the InfoPoint side at lookup.
			const key = this.linkedInfo;
			const ip = map?.infoPoints?.find(
				(p) => (p.name ?? "").replace(/\s/g, "").slice(0, 32) === key,
			);
			if (ip) {
				if (open) ip.flags &= ~INFO_DOOR;
				else ip.flags |= INFO_DOOR;
			}
		}
	}

	/**
	 * Door::TryUnlock (Door.cpp:274–281) over Highlightable::TryUnlock
	 * (Highlightable.cpp:81–131): unlocked → true (:276); empty keyResRef →
	 * false (:82). A party member searches the whole party (:84–90),
	 * everyone else only their own inventory; DOOR_KEY doors CONSUME the
	 * key (:279 removeKey = Flags & DOOR_KEY, BG2 REVERSE_DOOR off).
	 * Deviations: the SLOT_BAG store pass (:104–127) is unmodeled (no bag
	 * inventories); the removeItem result check (:110–131) collapses to a
	 * splice of the first matching item.
	 */
	tryUnlock(actor, party = []) {
		if (!this.isLocked()) return true; // Door.cpp:276
		const key = (this.keyResRef ?? "").toLowerCase();
		if (!key) return false; // Highlightable.cpp:82
		const removeKey = (this.flags & DOOR_KEY) !== 0; // Door.cpp:279
		const holders = actor?.party ? actor.party : [actor, ...party]; // :84
		for (const h of holders) {
			if (!h?.items) continue;
			const idx = h.items.findIndex((it) => (it?.resRef ?? "").toLowerCase() === key); // HasItemCore :90–95
			if (idx < 0) continue;
			if (removeKey) h.items.splice(idx, 1); // :104 RemoveItem
			dbg("Door", "{} unlocked by key {}{} ", this.scriptName, key, removeKey ? " (consumed)" : "");
			return true;
		}
		return false;
	}

	/** Door::Visible (Door.cpp:298–302): a secret door is invisible until
	 * found; DOOR_HIDDEN (iwd2) is never set by our ARE boot but the rule
	 * is ported. Presentation only — no consumer until the door UI round. */
	visible() {
		return (
			(!(this.flags & DOOR_SECRET) || (this.flags & DOOR_FOUND) !== 0) &&
			!(this.flags & DOOR_HIDDEN)
		);
	}

	/** Door::CanDetectTrap (Door.cpp:137–142) — the virtual override of
	 * Highlightable::CanDetectTrap (always true, Highlightable.h:21; the
	 * container law lives in thieving.js canDetectTrap ≡ Container.cpp:174–177).
	 * A door's trap is detectable when the door is flagged DOOR_DETECTABLE
	 * (8) and still trapped; the trapDetectionDifficulty word plays no role
	 * here (upstream comment :139–140: detectable on every infopoint type
	 * while the trap is detectable and active). */
	canDetectTrap() {
		return (this.flags & DOOR_DETECTABLE) !== 0 && Boolean(this.trapped); // :141
	}

	/** Door::TryDetectSecret (Door.cpp:283–297): finding a secret door. Law:
	 * only secret doors qualify (:285 `Type != ST_DOOR || !(Flags &
	 * DOOR_SECRET)` — ours is always ST_DOOR), and finding an already
	 * visible door is a no-op (:286). `skill > (signed) DiscoveryDiff`
	 * (:287 — the DiscoveryDiff word is read SIGNED, so >32767 wraps
	 * negative and any skill beats it; quirk kept). Success sets
	 * DOOR_FOUND (:288 — Visible() flips true next frame), plays
	 * DS_FOUNDSECRET on the Hits channel (:289, audio host unported), and
	 * queues trigger_detected 0x54 with the actorID on the BG2 branch
	 * (:293); the HAS_EE_EFFECTS branch (:291 trigger_secreddoordetected —
	 * upstream's typo'd name) is EE-only and dead on BG2. Deviation,
	 * stated: upstream's only caller is the Ctrl+D cheat key
	 * (GameControl.cpp:949), whose cursor law makes it unreachable in
	 * play — UpdateCursor nulls overMe for invisible doors
	 * (GameControl.cpp:1385–1390) and visible ones bail at :286, so the
	 * method only bites when a hidden door becomes hovered, i.e. via our
	 * own duck-typing/tests. Returns whether the door was found. */
	tryDetectSecret(skill, actorId = 0) {
		if (!(this.flags & DOOR_SECRET)) return false; // :285
		if (this.visible()) return false; // :286
		// (signed) DiscoveryDiff quirk: the unsigned 16-bit ARE word above
		// 0x7FFF reads negative in C++; emulate the int16 reinterpretation.
		const diff =
			this.discoveryDifficulty > 32767
				? this.discoveryDifficulty - 65536
				: this.discoveryDifficulty; // :287
		if (skill <= diff) return false; // :287
		this.flags |= DOOR_FOUND; // :288
		// :289 PlayDefaultSound(DS_FOUNDSECRET, SFXChannel::Hits) — audio unported
		this.addTrigger(TRIGGER_DETECTED, actorId); // :293 BG2 branch
		return true;
	}

	/**
	 * Door::HitTest (Scriptable/Door.cpp:171–188) — the mouse-over gate used
	 * by TileMap::GetDoor (round 73). Law: a DOOR_HIDDEN door can never be
	 * hit (:173–175); otherwise DoorTrigger::StatePolygon — the polygon of
	 * the door's CURRENT state, open→openTrigger closed→closedTrigger
	 * (Door.cpp:42–50, fed from the ARE records at AREImporter.cpp:931) —
	 * wins when present (:177–181); the bbox fallback takes OpenBBox while
	 * open, ClosedBBox while closed (:183–187; OpenBBox is just an alias of
	 * the base Highlightable::BBox, Door.h:68 — our openedBBox). The polygon
	 * and bbox legs are exclusive on the far edge like Region::PointInside
	 * (Region.h:139, half-open [x, x+w)); our pointInPolygon raycast is the
	 * same even-odd law the ARE travel-point test uses. Deviation: upstream
	 * keys the polygon leg on the DoorTrigger POINTER being non-null; our
	 * ARE records carry an empty array for "no polygon" (ctor), so
	 * "non-empty polygon wins, else bbox fallback" is the equivalent test —
	 * identical on ARE doors, which always ship both polygons.
	 * @param {{x: number, y: number}} p world position
	 */
	hitTest(p) {
		if (this.flags & DOOR_HIDDEN) return false; // :173–175
		const poly = this.isDoorOpen() ? this.openPolygon : this.closedPolygon; // :177
		if (poly && poly.length >= 3) return pointInPolygon(p, poly); // :177–181
		const bb = this.isDoorOpen() ? this.openedBBox : this.closedBBox; // :183–187
		return bb ? inBBox(p, bb) : false;
	}

	/**
	 * Door tick — Scriptable::Update (Scriptable.cpp:155–163): Ticks++ (the
	 * auto-unlock timer, Door.cpp:255) then the script pass. Map::UpdateScripts
	 * runs doors unconditionally each tick (Map.cpp:574–576). Door scripts
	 * are not slotted yet (ARE script resRef kept), so the script leg is a
	 * no-op; the inherited update() from Scriptable does both.
	 */
}
