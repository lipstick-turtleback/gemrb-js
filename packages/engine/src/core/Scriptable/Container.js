// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Scriptable/Container.cpp core/Scriptable/Container.h
// Purpose: Container implementation for world entities and their state.
// Readiness: 82% (partial) / 85% (partial)
// Priority: wave 2
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Container.cpp / Container.h — ground piles and locked containers.

import { IE_CURSOR } from "../../includes/ie_cursors.js";
import { GFFlags } from "../globals.js";
import { ASI, Inventory } from "../Inventory.js";
import { ieStrRef } from "../ie_types.js";
import { Point } from "../Region.js";
import { Color } from "../RGBAColor.js";
import { VideoDriver } from "../Video/Video.js";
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

	/** AddItem (Container.cpp:105–113) — refresh ground icons for small piles. */
	addItem(item) {
		this.inventory.addItem(item);
		if (
			this.containerType === IE_CONTAINER_PILE &&
			this.inventory.getSlotCount() <= MAX_GROUND_ICON_DRAWN
		) {
			this.refreshGroundIcons();
		}
		return ASI.SUCCESS; // Container.cpp:112 (was 0 = ASI_FAILED in the port)
	}

	/** RemoveItem (Container.cpp). */
	removeItem(idx, count) {
		const ret = this.inventory.removeItem(idx, count);
		if (this.containerType === IE_CONTAINER_PILE && idx < MAX_GROUND_ICON_DRAWN) {
			this.refreshGroundIcons();
		}
		return ret;
	}

	/** RefreshGroundIcons (Container.cpp:115–131): the first three items' ground-icon BAM
	 * (cycle 0, frame 0), highest slot first; empty slots clear their icon. */
	refreshGroundIcons() {
		const gd = this.services.gameData;
		this.groundicons ??= [];
		let i = Math.min(this.inventory.getSlotCount(), MAX_GROUND_ICON_DRAWN);
		let count = MAX_GROUND_ICON_DRAWN;
		while (count > i) this.groundicons[--count] = null;
		while (i--) {
			const slot = this.inventory.getSlotItem(i); // borrowed reference
			const itm = gd?.getItem?.(slot.ItemResRef, true); // cached reference
			if (!itm) continue;
			// "required in PST, needs more work if some other game is broken by not using -1,0"
			this.groundicons[i] = gd.getBAMSprite(itm.GroundIcon, 0, 0) ?? null;
		}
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
		return !this.isLocked() || super.tryUnlock(actor, false);
	}

	/** Draw (Container.cpp:45–62) — mechanical port, unverified (host blit). */
	draw(highlight, vp, tint, flags) {
		for (const icon of this.groundicons ?? []) {
			if (!icon) continue;
			const p = { x: this.Pos.x - vp.origin.x, y: this.Pos.y - vp.origin.y };
			if (highlight) {
				(this.services?.videoDriver ?? VideoDriver)?.blitGameSprite(icon, p, flags, tint);
			} else {
				// hide palette index 1 (the outline color) while blitting
				const pal = icon.getPalette?.();
				const tmpc = pal?.getColorAt?.(1);
				pal?.setColor?.(1, new Color(0, 0, 0, 0));
				try {
					(this.services?.videoDriver ?? VideoDriver)?.blitGameSprite(icon, p, flags, tint);
				} finally {
					pal?.setColor?.(1, tmpc);
				}
			}
		}
	}
}
