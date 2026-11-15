// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Scriptable/Door.cpp core/Scriptable/Door.h
// Purpose: Door implementation for world entities and their state.
// Readiness: 76% (partial) / 75% (partial)
// Priority: wave 2
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Door.cpp / Door.h — open/close/lock state, secret doors, and the lock picks.
// Tile-overlay rendering and wall-polygon impeded blocks are host-side seams.

import { IE_CURSOR } from "../../includes/ie_cursors.js";
import { distance } from "../Core.js";
import { GFFlags } from "../globals.js";
import { ieStrRef } from "../ie_types.js";
import { Point, Region } from "../Region.js";
import { Highlightable } from "./Highlightable.js";
import { TRIGGER, TriggerEntry } from "./Scriptable.js";

// Door.h:18–31.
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
export const DOOR_HIDDEN = 8192;

export class Door extends Highlightable {
	constructor(services = {}) {
		super(4, services); // ST_DOOR (Core.js:41)
		this.LinkedInfo = "";
		this.ID = "";
		this.overlay = null;
		this.tiles = [];
		this.Flags = 0;
		this.closedIndex = 0;
		this.doorTrigger = null;
		this.ClosedBBox = new Region(0, 0, 0, 0);
		this.open_ib = [];
		this.closed_ib = [];
		this.toOpen = [new Point(-1, -1), new Point(-1, -1)];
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

	/** IsOpen (Door.cpp) — REVERSE_DOOR (pst) inverts the flag. */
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

	/** SetDoorOpen (Door.cpp) — the blocking-actor push is a host seam. */
	setDoorOpen(open, playsound = false, openerID = 0, addTrigger = true) {
		if (open) this.Flags |= DOOR_OPEN;
		else this.Flags &= ~DOOR_OPEN;
		this.toggleTiles(open ? 1 : 0, playsound);
		if (addTrigger && openerID) {
			this.addTrigger(new TriggerEntry(open ? TRIGGER.opened : TRIGGER.closed, openerID));
		}
		this.updateDoor();
	}

	/** SetDoorLocked (Door.cpp). */
	setDoorLocked(locked, playsound = false) {
		if (locked) {
			if (this.Flags & DOOR_LOCKED) return;
			this.Flags |= DOOR_LOCKED;
			// pst closes the door on lock (Dead Nations).
			if (this.svc().hasFeature(GFFlags.REVERSE_DOOR)) this.setDoorOpen(false, playsound, 0);
			if (playsound && this.LockSound) this.services.playSound?.(this.LockSound);
		} else {
			if (!(this.Flags & DOOR_LOCKED)) return;
			this.Flags &= ~DOOR_LOCKED;
			if (playsound && this.UnLockSound) this.services.playSound?.(this.UnLockSound);
		}
	}

	/** CanDetectTrap / TrapResets (Door.cpp / Door.h). */
	canDetectTrap() {
		return Boolean(this.Flags & DOOR_DETECTABLE && this.Trapped);
	}

	trapResets() {
		return this.Flags & DOOR_RESET;
	}

	/** Visible (Door.cpp) — secret doors hide until found. */
	visible() {
		return Boolean(
			(!(this.Flags & DOOR_SECRET) || this.Flags & DOOR_FOUND) && !(this.Flags & DOOR_HIDDEN),
		);
	}

	/** GetCursor (Door.cpp). */
	getCursor(targetMode, lastCursor) {
		if (!this.visible()) {
			if (targetMode === 0) return this.services.getAreaCursor?.(this.Pos) ?? lastCursor;
			return lastCursor | IE_CURSOR.IE_CURSOR_GRAY;
		}
		if (targetMode === 5) {
			// TargetMode::Pick
			if (this.visibleTrap(false)) return IE_CURSOR.IE_CURSOR_TRAP;
			if (this.Flags & DOOR_LOCKED) return IE_CURSOR.IE_CURSOR_LOCK2;
		}
		return this.Cursor;
	}

	/** TryDetectSecret (Door.cpp). */
	tryDetectSecret(skill, actorID) {
		if (this.Type !== 4 || !(this.Flags & DOOR_SECRET)) return;
		if (this.visible()) return;
		if (skill > this.DiscoveryDiff) {
			this.Flags |= DOOR_FOUND;
			this.services.playFoundSecret?.();
			if (this.svc().hasFeature(GFFlags.HAS_EE_EFFECTS)) {
				this.addTrigger(new TriggerEntry(TRIGGER.secreddoordetected, this.getGlobalID()));
			}
			this.services.displayMsg?.("SecretDoorFound", actorID);
		}
	}

	/** HitTest (Door.cpp) — state polygon or the open/closed bbox. */
	hitTest(p) {
		if (this.Flags & DOOR_HIDDEN) return false;
		const poly = this.doorTrigger?.statePolygon?.();
		if (poly) {
			if (!poly.pointIn(p)) return false;
		} else if (this.Flags & DOOR_OPEN) {
			if (!this.BBox.pointInside(p)) return false;
		} else if (!this.ClosedBBox.pointInside(p)) {
			return false;
		}
		return true;
	}

	/** TryBashLock (Door.cpp) — bash marks the door broken. */
	tryBashLock(actor) {
		if (!super.tryBashLock(actor, this.LockDifficulty, "DoorBashFail")) return;
		this.services.displayMsg?.("DoorBashDone", actor);
		this.setDoorLocked(false, true);
		this.Flags |= DOOR_BROKEN;
	}

	/** TryPickLock (Door.cpp). */
	tryPickLock(actor) {
		if (!super.tryPickLock(actor, this.LockDifficulty, this.LockedStrRef, "DoorNotPickable"))
			return;
		this.setDoorLocked(false, true);
	}

	/** TryUnlock (Door.cpp) — pst never removes the key. */
	tryUnlock(actor) {
		if (!(this.Flags & DOOR_LOCKED)) return true;
		const removekey = !this.svc().hasFeature(GFFlags.REVERSE_DOOR) && this.Flags & DOOR_KEY;
		return super.tryUnlock(actor, Boolean(removekey));
	}

	/** ToggleTiles / UpdateDoor (Door.cpp) — overlay redraw is a host seam. */
	toggleTiles(state, playsound = false) {
		this.services.toggleDoorTiles?.(this, state, playsound);
	}

	updateDoor() {
		this.services.updateDoor?.(this);
	}

	/** BlockedOpen (Door.cpp) — STUB, not yet ported. */
	blockedOpen(open, forceOpen) {
		console.warn("not implemented: Door.BlockedOpen");
		return false;
	}

	/** ClosedTriggerArea (Door.cpp) — STUB, not yet ported. */
	closedTriggerArea() {
		console.warn("not implemented: Door.ClosedTriggerArea");
		return 0;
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

	/** ImpedeBlocks (Door.cpp) — STUB, not yet ported. */
	impedeBlocks(points, value) {
		console.warn("not implemented: Door.ImpedeBlocks");
	}

	/** OpenTriggerArea (Door.cpp) — STUB, not yet ported. */
	openTriggerArea() {
		console.warn("not implemented: Door.OpenTriggerArea");
		return 0;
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
}
