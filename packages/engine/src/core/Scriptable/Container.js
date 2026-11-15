// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Scriptable/Container.cpp core/Scriptable/Container.h
// Purpose: Container implementation for world entities and their state.
// Readiness: 80% (partial) / 85% (partial)
// Priority: wave 2
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Container.cpp / Container.h — ground piles and locked containers.

import { IE_CURSOR } from "../../includes/ie_cursors.js";
import { GFFlags } from "../globals.js";
import { Inventory } from "../Inventory.js";
import { ieStrRef } from "../ie_types.js";
import { Point } from "../Region.js";
import { Highlightable } from "./Highlightable.js";
import { MAX_GROUND_ICON_DRAWN } from "./Scriptable.js";

// Container.h:19–24, TileMap.h:16.
export const CONT_LOCKED = 1;
export const CONT_RESET = 8;
export const CONT_DISABLED = 32 | 128; // bg2 and pst use different, non-overlapping bits
export const IE_CONTAINER_PILE = 4;

export class Container extends Highlightable {
	constructor(services = {}) {
		super(5, services); // ST_CONTAINER (Core.js:42)
		this.toOpen = new Point(-1, -1);
		this.containerType = 0;
		this.Flags = 0;
		this.LockDifficulty = 0;
		this.inventory = new Inventory();
		this.OpenFail = ieStrRef.INVALID;
		this.groundicons = [];
	}

	/** IsLocked / TrapResets (Container.h inline overrides). */
	isLocked() {
		return Boolean(this.Flags & CONT_LOCKED);
	}

	trapResets() {
		return this.Flags & CONT_RESET;
	}

	/** CanDetectTrap (Container.cpp). */
	canDetectTrap() {
		return Boolean(
			this.Trapped && (this.svc().hasFeature(GFFlags.RULES_3ED) || this.TrapDetectionDiff !== 0),
		);
	}

	/** SetContainerLocked (Container.cpp). */
	setContainerLocked(lock) {
		if (lock) this.Flags |= CONT_LOCKED;
		else this.Flags &= ~CONT_LOCKED;
	}

	/** AddItem (Container.cpp) — refresh ground icons for small piles. */
	addItem(item) {
		this.inventory.addItem(item);
		if (
			this.containerType === IE_CONTAINER_PILE &&
			this.inventory.getSlotCount() <= MAX_GROUND_ICON_DRAWN
		) {
			this.refreshGroundIcons();
		}
		return 0; // ASI_SUCCESS
	}

	/** RemoveItem (Container.cpp). */
	removeItem(idx, count) {
		const ret = this.inventory.removeItem(idx, count);
		if (this.containerType === IE_CONTAINER_PILE && idx < MAX_GROUND_ICON_DRAWN) {
			this.refreshGroundIcons();
		}
		return ret;
	}

	/** RefreshGroundIcons (Container.cpp) — host renders the pile sprites. */
	refreshGroundIcons() {
		this.services.refreshGroundIcons?.(this);
	}

	/** GetCursor (Container.cpp). */
	getCursor(targetMode, lastCursor) {
		if (this.Flags & CONT_DISABLED) return lastCursor;
		if (targetMode === 5) {
			// TargetMode::Pick
			if (this.visibleTrap(false)) return IE_CURSOR.IE_CURSOR_TRAP;
			if (this.Flags & CONT_LOCKED) return IE_CURSOR.IE_CURSOR_LOCK2;
		}
		return this.Cursor;
	}

	/** DrawingRegion (Container.cpp). */
	drawingRegion() {
		return this.BBox;
	}

	/** TryPickLock (Container.cpp:133–138) — unlock on success. */
	tryPickLock(actor) {
		if (!super.tryPickLock(actor, this.LockDifficulty, this.OpenFail, "ContNotpickable")) return;
		this.setContainerLocked(false);
	}

	/** TryBashLock (Container.cpp:140–146) — unlock on success. */
	tryBashLock(actor) {
		if (!super.tryBashLock(actor, this.LockDifficulty, "ContBashFail")) return;
		this.services.displayMsg?.("ContBashDone", actor);
		this.setContainerLocked(false);
	}

	/** TryUnlock (Container.cpp:168). */
	tryUnlock(actor) {
		return super.tryUnlock(actor, false);
	}

	/** Draw (Container.cpp) — STUB, not yet ported. */
	draw(highlight, vp, tint, flags) {
		console.warn("not implemented: Container.Draw");
	}
}
