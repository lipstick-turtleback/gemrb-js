// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Scriptable/Door.cpp core/Scriptable/Door.h
// Purpose: Door implementation for world entities and their state.
// Readiness: 99% (partial)
// Priority: wave 2
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Door.cpp / Door.h — open/close/lock state, secret doors, and the lock picks.
// Tile-overlay rendering and wall-polygon impeded blocks are host-side seams.

import { AudioPreset, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	Point,
	Region,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
} from "@gemrb-js/formats/core/Region.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { IE_CURSOR } from "../../includes/ie_cursors.js";
import { HCStrings } from "../../includes/strrefs.js";
import { distance } from "../Core.js";
import { FT, GUIColors } from "../DisplayMessage.js";
import { PATH_MAP_FLAGS } from "./../Searchmap.js";
import { DNJ } from "./Actor.js";
import { Highlightable, playFoundSecret } from "./Highlightable.js";
import { INFO_DOOR, TRIGGER, TriggerEntry } from "./Scriptable.js";

// Door.h:18–34.
export const DOOR_OPEN = 1;
export const DOOR_LOCKED = 2;
export const DOOR_RESET = 4;
export const DOOR_DETECTABLE = 8;
export const DOOR_BROKEN = 16;
export const DOOR_CANTCLOSE = 32;
export const DOOR_LINKED = 64;
export const DOOR_SECRET = 128;
export const DOOR_FOUND = 256;
export const DOOR_TRANSPARENT = 512;
export const DOOR_KEY = 1024;
export const DOOR_SLIDE = 2048;
export const DOOR_WARNINGTEXTDISPLAYED = 0x1000;
export const DOOR_HIDDEN = 8192;
export const DOOR_USEUPKEY = 0x4000;
export const DOOR_LOCKEDINFOTEXT = 0x8000; // Door.h:33 — iwd2, custom locked text
export const DOOR_WARNINGINFOTEXT = 0x10000;

const EF_TARGETMODE = 4096; // Interface.h:166
const missingStencilReset = new WeakSet();
const missingActorQuery = new WeakSet();
const legacyDoorTriggers = new WeakSet();

/** DoorTrigger (Door.cpp:22–50) — open/closed wall groups + trigger polygons; SetState disables the opposite group and forces a stencil refresh (:27–40). — verified, unit-tested (door-verify.test.js). */
export class DoorTrigger {
	/** DoorTrigger (Door.cpp:22–25) — the member-init list becomes field assignment. The four
	 * parameters keep upstream's order (openTrigger, openWalls, closedTrigger, closedWalls), which
	 * differs from the order the fields are declared in; both are copied as-is. */
	constructor(openTrigger = null, openWalls = [], closedTrigger = null, closedWalls = []) {
		this.openWalls = openWalls;
		this.closedWalls = closedWalls;
		this.openTrigger = openTrigger;
		this.closedTrigger = closedTrigger;
		this.isOpen = false;
	}

	/** SetState (Door.cpp:27–40) — verified, unit-tested (door-verify.test.js). */
	setState(open, map) {
		this.isOpen = Boolean(open);
		for (const wall of this.openWalls) wall.setDisabled(!this.isOpen);
		for (const wall of this.closedWalls) wall.setDisabled(this.isOpen);
		// Door.cpp:39 invalidates the stencil after wall visibility changes.
		if (typeof map?.resetStencilViewport === "function") map.resetStencilViewport();
		else if (map && !missingStencilReset.has(map)) {
			missingStencilReset.add(map);
			Log(LogLevel.WARNING, "DoorTrigger", "SetState: map lacks ResetStencilViewport");
		}
	}

	/** StatePolygon (Door.cpp:47–50) — open trigger polygon when open, else the closed one. The
	 * census sees an OVERLOAD merge here and it is one: upstream has `StatePolygon()` =>
	 * `StatePolygon(isOpen)` (:42–45) and `StatePolygon(bool)` (:47–50); the default parameter is
	 * the first, so a call with no argument still reads `isOpen`. — verified, unit-tested
	 * (door-verify.test.js). */
	statePolygon(open = this.isOpen) {
		return open ? this.openTrigger : this.closedTrigger;
	}
}

export class Door extends Highlightable {
	/** Door (Door.cpp:52–55) — ST_DOOR Highlightable with overlay + trigger. — verified, unit-tested (door-verify.test.js). */
	constructor(services = {}, overlay = null, trigger = null) {
		super(4, services); // ST_DOOR (Core.js:44)
		this.LinkedInfo = "";
		this.ID = "";
		this.overlay = overlay;
		this.tiles = [];
		this.Flags = 0;
		this.closedIndex = 0;
		this.doorTrigger = trigger ?? new DoorTrigger();
		this.ClosedBBox = new Region(0, 0, 0, 0);
		this.open_ib = [];
		this.closed_ib = [];
		this.toOpen = [new Point(0, 0), new Point(0, 0)]; // Door.h:74 — (0,0) default, ARE overwrites
		this.OpenSound = "";
		this.CloseSound = "";
		this.LockSound = "";
		this.UnLockSound = "";
		this.DiscoveryDiff = 0;
		this.LockDifficulty = 0;
		this.LockedStrRef = ieStrRef.INVALID;
		this.NameStrRef = ieStrRef.INVALID;
		this.hp = 0;
		this.ac = 0;
	}

	/** OpenBBox is an alias for the base BBox (Door.h). */
	get OpenBBox() {
		return this.BBox;
	}

	/** IsOpen (Door.cpp:163–170) — REVERSE_DOOR (pst) inverts the flag. */
	isOpen() {
		let ret = this.svc().hasFeature(GFFlags.REVERSE_DOOR) ? 1 : 0;
		if (this.Flags & DOOR_OPEN) ret = ret ? 0 : 1;
		return ret;
	}

	/** IsLocked (Door.h:108). */
	isLocked() {
		return Boolean(this.Flags & DOOR_LOCKED);
	}

	/** CantAutoClose (Door.h:110). */
	cantAutoClose() {
		return Boolean(this.Flags & (DOOR_CANTCLOSE | DOOR_LOCKED));
	}

	/** SetDoorOpen (Door.cpp:231–272) — push actors (blocked close refuses), Trapped vs harmless triggers, auto-unlock only past Ticks and outside REVERSE_DOOR/RULES_3ED, ToggleTiles, UpdateDoor, EF_TARGETMODE. No-area guard is a rule-12 addition (:233 assumes area). — verified, unit-tested (door-verify.test.js). */
	setDoorOpen(open, playsound = false, openerID = 0, addTrigger = true) {
		if (playsound) {
			const area = this.getCurrentArea();
			if (!area) {
				Log(LogLevel.ERROR, "Door", `SetDoorOpen ${this.ID}: no current area for actor push`);
				return;
			}
			if (this.blockedOpen(open, 0) && !open) {
				area.jumpActors(false);
				return;
			}
			area.jumpActors(true);
		}
		if (addTrigger) {
			const trigger = open
				? this.Trapped
					? TRIGGER.opened
					: TRIGGER.harmlessopened
				: this.Trapped
					? TRIGGER.closed
					: TRIGGER.harmlessclosed;
			this.addTrigger(new TriggerEntry(trigger, openerID));
		}
		if (
			open &&
			this.Ticks > 0 &&
			!this.svc().hasFeature(GFFlags.REVERSE_DOOR) &&
			!this.svc().hasFeature(GFFlags.RULES_3ED)
		)
			this.setDoorLocked(false, playsound);
		this.toggleTiles(open ? 1 : 0, playsound);
		this.updateDoor();
		const s = this.svc();
		if (typeof s.setEventFlag === "function") s.setEventFlag(EF_TARGETMODE);
		else Log(LogLevel.WARNING, "Door", `SetDoorOpen ${this.ID}: missing SetEventFlag seam`);
	}

	/**
	 * `core->GetAudioPlayback().Play(sound, AudioPreset::Spatial, SFXChannel::Actions, pos)`
	 * (Door.cpp:152,158 for lock/unlock, :110,115 for open/close; the port named :157/:163/:116/
	 * :122 — guards and a comment — until R15-02, r2105). r1694f: the port passed only
	 * (ref, pos), so the seam's `preset`/`channel` stayed undefined and every door sound lost
	 * its spatial preset and the Actions channel — a positional door creak became a generic
	 * one-shot on whatever channel the host defaulted to.
	 */
	playDoorSound(ref, pos) {
		this.services.playSound?.(ref, pos, AudioPreset.SPATIAL, SFXChannel.ACTIONS);
	}

	/** SetDoorLocked (Door.cpp:144–161) — idempotent flag flip; PST REVERSE_DOOR closes on lock; sounds only with playsound + resref. — verified, unit-tested (door-verify.test.js). */
	setDoorLocked(locked, playsound = false) {
		if (locked) {
			if (this.Flags & DOOR_LOCKED) return;
			this.Flags |= DOOR_LOCKED;
			// pst closes the door on lock (Dead Nations).
			if (this.svc().hasFeature(GFFlags.REVERSE_DOOR)) this.setDoorOpen(false, playsound, 0);
			if (playsound && this.LockSound) this.playDoorSound(this.LockSound, this.toOpen[0]);
		} else {
			if (!(this.Flags & DOOR_LOCKED)) return;
			this.Flags &= ~DOOR_LOCKED;
			if (playsound && this.UnLockSound) this.playDoorSound(this.UnLockSound, this.toOpen[0]);
		}
	}

	/** CanDetectTrap / TrapResets (Door.cpp:137–142 / Door.h). */
	canDetectTrap() {
		return Boolean(this.Flags & DOOR_DETECTABLE && this.Trapped);
	}

	trapResets() {
		return this.Flags & DOOR_RESET;
	}

	/** Visible (Door.cpp:299–302) — secret doors hide until found. */
	visible() {
		return Boolean(
			(!(this.Flags & DOOR_SECRET) || this.Flags & DOOR_FOUND) && !(this.Flags & DOOR_HIDDEN),
		);
	}

	/** GetCursor (Door.cpp:327–350) — invisible doors give the area cursor in None mode (no giveaway) and gray lastCursor otherwise; Pick shows trap/lock/stealth. — verified, unit-tested (door-verify.test.js). */
	getCursor(targetMode, lastCursor) {
		if (!this.visible()) {
			if (targetMode === 0) {
				const area = this.getCurrentArea();
				if (typeof area?.getCursor === "function") return area.getCursor(this.Pos);
				Log(LogLevel.WARNING, "Door", `GetCursor ${this.ID}: missing area cursor seam`);
				return lastCursor;
			}
			return lastCursor | IE_CURSOR.IE_CURSOR_GRAY;
		}
		if (targetMode === 5) {
			// TargetMode::Pick
			if (this.visibleTrap(false)) return IE_CURSOR.IE_CURSOR_TRAP;
			if (this.Flags & DOOR_LOCKED) return IE_CURSOR.IE_CURSOR_LOCK;
			return IE_CURSOR.IE_CURSOR_STEALTH | IE_CURSOR.IE_CURSOR_GRAY;
		}
		return this.Cursor;
	}

	/** TryDetectSecret (Door.cpp:283–296) — secret+undiscovered only; skill strictly above DiscoveryDiff; EE games fire secreddoordetected(GetGlobalID) else detected(actorID). — verified, unit-tested (door-verify.test.js). */
	tryDetectSecret(skill, actorID) {
		if (this.Type !== 4 || !(this.Flags & DOOR_SECRET)) return;
		if (this.visible()) return;
		if (skill > (this.DiscoveryDiff | 0)) {
			this.Flags |= DOOR_FOUND;
			playFoundSecret(); // Door.cpp:289
			if (this.svc().hasFeature(GFFlags.HAS_EE_EFFECTS)) {
				this.addTrigger(new TriggerEntry(TRIGGER.secreddoordetected, this.getGlobalID()));
			} else {
				this.addTrigger(new TriggerEntry(TRIGGER.detected, actorID));
			}
		}
	}

	/** HitTest (Door.cpp:172–188) — state polygon or the open/closed bbox. */
	hitTest(p) {
		if (this.Flags & DOOR_HIDDEN) return false;
		const poly = this.doorTrigger?.statePolygon?.(Boolean(this.Flags & DOOR_OPEN));
		if (poly) {
			if (!poly.pointIn(p)) return false;
		} else if (this.Flags & DOOR_OPEN) {
			if (!this.BBox.pointInside(p)) return false;
		} else if (!this.ClosedBBox.pointInside(p)) {
			return false;
		}
		return true;
	}

	/** TryBashLock (Door.cpp:317–324) — HCStrings strref constants, not names
	 * (DisplayMessage::StrRefs maps HCStrings idx → TLK, :112–118); bashing
	 * unlocks permanently and marks the door broken. — verified, unit-tested (batch67-door.test.js). */
	tryBashLock(actor) {
		if (!super.tryBashLock(actor, this.LockDifficulty, HCStrings.DoorBashFail)) return;
		const s = this.svc();
		if (s.displaymsg) {
			s.displaymsg.displayMsgAtLocation(
				HCStrings.DoorBashDone,
				FT.ANY,
				actor,
				actor,
				GUIColors.XPCHANGE,
			);
		} else {
			Log(LogLevel.WARNING, "Door", "TryBashLock: missing displaymsg; bash message dropped");
		}
		this.setDoorLocked(false, true);
		this.Flags |= DOOR_BROKEN;
	}

	/** TryPickLock (Door.cpp:310–315) — custom LockedStrRef at difficulty 100,
	 * HCStrings.DoorNotPickable otherwise. */
	tryPickLock(actor) {
		if (
			!super.tryPickLock(actor, this.LockDifficulty, this.LockedStrRef, HCStrings.DoorNotPickable)
		)
			return;
		this.setDoorLocked(false, true);
	}

	/** TryUnlock (Door.cpp:274–281) — pst never removes the key. */
	tryUnlock(actor) {
		if (!(this.Flags & DOOR_LOCKED)) return true;
		const removekey = !this.svc().hasFeature(GFFlags.REVERSE_DOOR) && this.Flags & DOOR_KEY;
		return super.tryUnlock(actor, Boolean(removekey));
	}

	/**
	 * ToggleTiles (Door.cpp:103–124): point the door's overlay tiles at the open or
	 * closed animation (`closedIndex` says which slot is the closed one), play the
	 * open/close sound, and store the open flag (inverted with REVERSE_DOOR).
	 */
	toggleTiles(State, playsound = false) {
		let state;
		if (State) {
			state = this.closedIndex ? 0 : 1;
			if (playsound && this.OpenSound) this.playDoorSound(this.OpenSound, this.toOpen?.[0]);
		} else {
			state = this.closedIndex;
			if (playsound && this.CloseSound) this.playDoorSound(this.CloseSound, this.toOpen?.[0]);
		}
		for (const tile of this.tiles ?? []) {
			const t = this.overlay?.tiles?.[tile];
			if (t) t.tileIndex = state;
		}
		// set door_open as state — Door.cpp:123 compares the raw int State against
		// `!REVERSE_DOOR` (0/1), so any State ∉ {0,1} (ChangeTileState) is not "open"
		const reverse = this.svc().hasFeature(GFFlags.REVERSE_DOOR);
		this.Flags = (this.Flags & ~DOOR_OPEN) | (State === (reverse ? 0 : 1) ? DOOR_OPEN : 0);
	}

	/** UpdateDoor (Door.cpp:65–101) — trigger state + outline, Pos = outline BBox center, searchmap repaint (transparent door = DOOR_IMPASSABLE only), linked InfoPoint INFO_DOOR toggle. — verified, unit-tested (door-verify.test.js). */
	updateDoor() {
		const area = this.getCurrentArea();
		const open = Boolean(this.Flags & DOOR_OPEN);
		if (typeof this.doorTrigger?.setState === "function") {
			this.doorTrigger.setState(open, area);
		} else {
			// Compatibility with callers supplying an older polygon-only trigger.
			if (!legacyDoorTriggers.has(this)) {
				legacyDoorTriggers.add(this);
				Log(
					LogLevel.WARNING,
					"Door",
					`UpdateDoor ${this.ID}: legacy trigger lacks SetState/wall groups`,
				);
			}
			if (this.doorTrigger) this.doorTrigger.isOpen = open;
		}
		this.outline = this.doorTrigger?.statePolygon?.(open) ?? null;
		if (this.outline?.BBox) {
			this.Pos = new Point(
				this.outline.BBox.x + Math.trunc(this.outline.BBox.w / 2),
				this.outline.BBox.y + Math.trunc(this.outline.BBox.h / 2),
			);
			this.setPos(this.Pos); // Door.cpp:74 — keep SMPos synchronized
		}
		const pmdflags =
			this.Flags & DOOR_TRANSPARENT
				? PATH_MAP_FLAGS.DOOR_IMPASSABLE
				: PATH_MAP_FLAGS.DOOR_OPAQUE | PATH_MAP_FLAGS.DOOR_IMPASSABLE;
		if (open) {
			this.impedeBlocks(this.closed_ib, PATH_MAP_FLAGS.IMPASSABLE);
			this.impedeBlocks(this.open_ib, pmdflags);
		} else {
			this.impedeBlocks(this.open_ib, PATH_MAP_FLAGS.IMPASSABLE);
			this.impedeBlocks(this.closed_ib, pmdflags);
		}
		// Door.cpp:96 — `area->TMap->GetInfoPoint(LinkedInfo)` is unconditional, and an empty
		// `ieVariable` equals any InfoPoint whose script name is blank (`ie_types.h:198–211`
		// trims), so a door with no `linkedInfo` still marks such a region as a door.
		// The port's `this.LinkedInfo &&` short-circuit left that region hoverable while the
		// door was closed, where the oracle hides it (TileMap.cpp:277 skips INFO_DOOR) —
		// D19-F1, r2109.
		const info = area?.tileMap?.getInfoPoint(this.LinkedInfo ?? "");
		if (info) info.Flags = open ? info.Flags & ~INFO_DOOR : info.Flags | INFO_DOOR;
		// Door.cpp:65–101 ends here. r1694f deleted a `services.updateDoor?.(this)` call the port
		// had invented: no supplier existed (boot defines TileMap.updateDoors, not this), so it
		// was dead code that would also have hidden a genuinely missing renderer refresh.
	}

	/** BlockedOpen (Door.cpp:201–229) — actor-stamped impeded cells flag DNJ_JUMP actors; DOOR_SLIDE/ForceOpen never block. Missing tile properties log (rule 12). — verified, unit-tested (door-verify.test.js). */
	blockedOpen(open, forceOpen) {
		const points = open ? this.open_ib : this.closed_ib;
		let blocked = false;
		const area = this.getCurrentArea();
		if (!area?.tileProps) {
			Log(LogLevel.WARNING, "Door", `BlockedOpen ${this.ID}: missing area tile properties`);
			return false;
		}
		// DR-1 (r1951): upstream calls area->GetActorsInRect unconditionally (:215). A host area
		// without it would silently find nobody to flag for a jump — the actors standing in the
		// closing door would be crushed with no trace — so the skip is logged once per area.
		const canQueryActors = typeof area.getActorsInRect === "function";
		if (!canQueryActors && !missingActorQuery.has(area)) {
			missingActorQuery.add(area);
			Log(
				LogLevel.WARNING,
				"Door",
				`BlockedOpen ${this.ID}: area has no getActorsInRect — blocked actors are never flagged for a jump`,
			);
		}
		// getting all impeded actors flagged for jump
		const rgn = new Region(0, 0, SEARCHMAP_TILE_WIDTH, SEARCHMAP_TILE_HEIGHT);
		for (const p of points) {
			rgn.origin = p.toNavmapOrigin();
			const tmp = area.tileProps.querySearchMap(p) & PATH_MAP_FLAGS.ACTOR;
			if (tmp !== PATH_MAP_FLAGS.IMPASSABLE) {
				const actors = canQueryActors
					? area.getActorsInRect(rgn, GA.NO_DEAD | GA.NO_UNSCHEDULED)
					: [];
				for (const actor of actors) {
					if (actor.getBase(IE.IE_DONOTJUMP)) continue;
					actor.setBase(IE.IE_DONOTJUMP, DNJ.JUMP); // Actor.h:77
					blocked = true;
				}
			}
		}
		if (this.Flags & DOOR_SLIDE || forceOpen) return false;
		return blocked;
	}

	/** ClosedTriggerArea (Door.cpp:195–198) — DoorTrigger::StatePolygon(false). — verified, unit-tested (door-verify.test.js). */
	closedTriggerArea() {
		return this.doorTrigger?.statePolygon?.(false) ?? null;
	}

	/**
	 * GetClosestApproach (Door.cpp:352–363) — the nearer of the two toOpen
	 * approach points to src. The upstream `unsigned int& distance` out-param
	 * becomes the returned `{ point, distance }`.
	 */
	getClosestApproach(src) {
		let p = this.toOpen[0];
		const dist1 = distance(this.toOpen[0], src);
		const dist2 = distance(this.toOpen[1], src);
		let dist = dist1;
		if (dist1 > dist2) {
			p = this.toOpen[1];
			dist = dist2;
		}
		return { point: p, distance: dist };
	}

	/** ImpedeBlocks (Door.cpp:57–63) — clear door bits (NOTDOOR = ACTOR|AREAMASK, TileProps.h:32–40) then paint the requested state. — verified, unit-tested (door-verify.test.js). */
	impedeBlocks(points, value) {
		const tileProps = this.getCurrentArea()?.tileProps;
		if (!tileProps) {
			Log(LogLevel.WARNING, "Door", `ImpedeBlocks ${this.ID}: missing area tile properties`);
			return;
		}
		for (const point of points) {
			const tmp = tileProps.querySearchMap(point) & 207; // NOTDOOR = ACTOR|AREAMASK
			tileProps.paintSearchMap(point, tmp | value);
		}
	}

	/** OpenTriggerArea (Door.cpp:190–193) — DoorTrigger::StatePolygon(true). — verified, unit-tested (door-verify.test.js). */
	openTriggerArea() {
		return this.doorTrigger?.statePolygon?.(true) ?? null;
	}

	/** SetName (Door.cpp:127–130) — the door's script name is its ID. */
	setName(name) {
		this.ID = name;
	}

	/**
	 * SetNewOverlay (Door.cpp:304–308) — swap the tile overlay and re-toggle the
	 * tiles for the current open state (the overlay redraw itself is the host
	 * seam via toggleTiles).
	 */
	setNewOverlay(overlay) {
		this.overlay = overlay;
		this.toggleTiles(this.isOpen() ? 1 : 0, false);
	}

	/** SetTiles (Door.cpp:132–135) — replace the door's tile indices. */
	setTiles(tiles) {
		this.tiles = tiles;
	}

	/** dump (Door.cpp:365–385) — DEBUG one-shot door state (open/locked/trap/secret/script/key/dialog). — verified, unit-tested (door-verify.test.js). */
	dump() {
		const yesNo = (value) => (value ? "Yes" : "No");
		let buffer = `Debugdump of Door ${this.getScriptName()}:\n`;
		buffer += `Door Global ID: ${this.getGlobalID()}\n`;
		buffer += `Position: (${this.Pos.x}, ${this.Pos.y})\n`; // Region.h:259–262 Point formatter
		buffer += `Door Open: ${yesNo(this.isOpen())}\n`;
		buffer += `Door Locked: ${yesNo(this.Flags & DOOR_LOCKED)}\tDifficulty: ${this.LockDifficulty}\n`;
		buffer += `Door Trapped: ${yesNo(this.Trapped)}\tDifficulty: ${this.TrapRemovalDiff}\n`;
		if (this.Trapped) {
			buffer += `Trap Permanent: ${yesNo(this.Flags & DOOR_RESET)} Detectable: ${yesNo(this.Flags & DOOR_DETECTABLE)}\n`;
		}
		buffer += `Secret door: ${yesNo(this.Flags & DOOR_SECRET)} (Found: ${yesNo(this.Flags & DOOR_FOUND)})\n`;
		const script = this.Scripts[0]?.getName?.() ?? "NONE";
		buffer += `Script: ${script}, Key (${this.KeyResRef}) removed: ${yesNo(this.Flags & DOOR_KEY)}, Dialog: ${this.Dialog}\n`;
		Log(LogLevel.DEBUG, "Door", buffer);
		return buffer;
	}
}
