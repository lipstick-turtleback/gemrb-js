// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Scriptable/Container.cpp core/Scriptable/Container.h
// Purpose: Container implementation for world entities and their state.
// Readiness: 100% (ported)
// Priority: wave 2
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Container.cpp / Container.h — ground piles and locked containers.

import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { IE_CURSOR } from "../../includes/ie_cursors.js";
import { HCStrings } from "../../includes/strrefs.js";
import { FT } from "../DisplayMessage.js";
import { TargetMode } from "../GUI/GameControlDefs.js";
import { ASI, Inventory, ieInventoryType } from "../Inventory.js";
import { VideoDriver } from "../Video/Video.js";
import { Highlightable } from "./Highlightable.js";
import { MAX_GROUND_ICON_DRAWN } from "./Scriptable.js";

// Container.h:19–24, TileMap.h:16.
export const CONT_LOCKED = 1;
export const CONT_RESET = 8;
export const CONT_DISABLED = 32 | 128; // bg2 and pst use different, non-overlapping bits
export const IE_CONTAINER_PILE = 4;

export class Container extends Highlightable {
	/** Container (Container.cpp:23–27, Container.h:22–25) — verified, unit-tested (batch65-container.test.js). */
	constructor(services = {}) {
		super(5, services); // ST_CONTAINER (Core.js:45)
		this.toOpen = new Point(0, 0); // Container.h:52 — Point's default ctor (Region.h:31)
		this.containerType = 0;
		this.Flags = 0;
		this.LockDifficulty = 0;
		this.inventory = new Inventory(services);
		this.inventory.setInventoryType(ieInventoryType.HEAP);
		this.OpenFail = ieStrRef.INVALID;
		this.groundicons = [null, null, null];
	}

	/** IsLocked / TrapResets (Container.h inline overrides). */
	isLocked() {
		return Boolean(this.Flags & CONT_LOCKED);
	}

	trapResets() {
		return this.Flags & CONT_RESET;
	}

	/** CanDetectTrap (Container.cpp:175–178). */
	canDetectTrap() {
		return Boolean(
			this.Trapped && (this.svc().hasFeature(GFFlags.RULES_3ED) || this.TrapDetectionDiff !== 0),
		);
	}

	/** SetContainerLocked (Container.cpp:83–90). */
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

	/** RemoveItem (Container.cpp:93–101). */
	removeItem(idx, count) {
		const ret = this.inventory.removeItem(idx, count);
		if (this.containerType === IE_CONTAINER_PILE && idx < MAX_GROUND_ICON_DRAWN) {
			this.refreshGroundIcons();
		}
		return ret;
	}

	/** RefreshGroundIcons (Container.cpp:115–131) — verified, unit-tested
	 * (r1610-container-groundicons.test.js). Two docs used to sit here (a prepended
	 * annotation, the r1821 lessons rule); the survivor carried a drifted span. */
	refreshGroundIcons() {
		const gd = this.services.gameData;
		if (!gd) {
			Log(
				LogLevel.ERROR,
				"Container",
				`RefreshGroundIcons ${this.getScriptName()}: missing gameData`,
			);
			return;
		}
		this.groundicons ??= [null, null, null];
		let i = Math.min(this.inventory.getSlotCount(), MAX_GROUND_ICON_DRAWN);
		let count = MAX_GROUND_ICON_DRAWN;
		while (count > i) this.groundicons[--count] = null;
		while (i--) {
			const slot = this.inventory.getSlotItem(i); // borrowed reference
			const itm = gd.getItem(slot.ItemResRef); // cached reference
			if (!itm) continue;
			try {
				// "required in PST, needs more work if some other game is broken by not using -1,0"
				this.groundicons[i] = gd.getBAMSprite(itm.GroundIcon, 0, 0) ?? null;
			} finally {
				gd.freeItem(itm, slot.ItemResRef); // decref
			}
		}
	}

	/** GetCursor (Container.cpp:64–81) — verified, unit-tested (batch65-container.test.js). */
	getCursor(targetMode, lastCursor) {
		if (this.Flags & CONT_DISABLED) return lastCursor;
		if (targetMode === TargetMode.Pick) {
			if (this.visibleTrap(false)) return IE_CURSOR.IE_CURSOR_TRAP;
			if (this.Flags & CONT_LOCKED) return IE_CURSOR.IE_CURSOR_LOCK2;
			return IE_CURSOR.IE_CURSOR_STEALTH | IE_CURSOR.IE_CURSOR_GRAY;
		}
		return IE_CURSOR.IE_CURSOR_TAKE;
	}

	/** DrawingRegion (Container.cpp:29–43) — verified, unit-tested (batch65-container.test.js). */
	drawingRegion() {
		const r = new Region(this.Pos.x, this.Pos.y, 0, 0);
		for (const icon of this.groundicons) {
			if (!icon) continue;
			const frame = new Region(icon.Frame.x, icon.Frame.y, icon.Frame.w, icon.Frame.h);
			frame.x = this.Pos.x - frame.x;
			frame.y = this.Pos.y - frame.y;
			r.expandToRegion(frame);
		}
		return r;
	}

	/** TryPickLock (Container.cpp:133–138) — unlock on success; HCStrings
	 * strref constants (DisplayMessage.cpp:112–118), not names. */
	tryPickLock(actor) {
		if (!super.tryPickLock(actor, this.LockDifficulty, this.OpenFail, HCStrings.ContNotpickable))
			return;
		this.setContainerLocked(false);
	}

	/** TryBashLock (Container.cpp:140–146) — HCStrings constants; bash unlocks
	 * (no broken flag — containers stay reusable). — verified, unit-tested (batch63-highlightable.test.js). */
	tryBashLock(actor) {
		if (!super.tryBashLock(actor, this.LockDifficulty, HCStrings.ContBashFail)) return;
		const s = this.svc();
		if (s.displaymsg)
			s.displaymsg.displayMsgAtLocation(HCStrings.ContBashDone, FT.ANY, actor, actor);
		else {
			Log(LogLevel.WARNING, "Container", "TryBashLock: missing displaymsg; bash message dropped");
		}
		this.setContainerLocked(false);
	}

	/** TryUnlock (Container.cpp:168–173) — an unlocked container is always usable;
	 * otherwise the Highlightable check runs with `removeLock = false` — verified,
	 * unit-tested (batch65-container.test.js). */
	tryUnlock(actor) {
		return !this.isLocked() || super.tryUnlock(actor, false);
	}

	/** dump (Container.cpp:148–166) — verified, unit-tested (batch65-container.test.js). */
	dump() {
		const yesNo = (value) => (value ? "Yes" : "No");
		const script = this.Scripts[0]?.getName?.() ?? "NONE";
		const buffer =
			`Debugdump of Container ${this.getScriptName()}\n` +
			`Container Global ID: ${this.getGlobalID()}\n` +
			`Position: (${this.Pos.x}, ${this.Pos.y})\n` + // Region.h:259–262 Point formatter
			`Type: ${this.containerType}, Locked: ${yesNo(this.Flags & CONT_LOCKED)}, LockDifficulty: ${this.LockDifficulty}\n` +
			`Flags: ${this.Flags}, Trapped: ${yesNo(this.Trapped)}, Detected: ${this.TrapDetected}\n` +
			`Trap detection: ${this.TrapDetectionDiff}%, Trap removal: ${this.TrapRemovalDiff}%\n` +
			`Script: ${script}, Key: ${this.KeyResRef}\n` +
			this.inventory.dump(false);
		Log(LogLevel.DEBUG, "Container", buffer);
		return buffer;
	}

	/** Draw (Container.cpp:45–62) — verified, unit-tested (batch65-container.test.js). */
	draw(highlight, vp, tint, flags) {
		for (const icon of this.groundicons ?? []) {
			if (!icon) continue;
			const p = { x: this.Pos.x - vp.origin.x, y: this.Pos.y - vp.origin.y };
			if (highlight) {
				(this.services?.videoDriver ?? VideoDriver)?.blitGameSprite(icon, p, flags, tint);
			} else {
				// hide palette index 1 (the outline color) while blitting
				const pal = icon.getPalette?.();
				// Container.cpp:56–58 copies the entry (`Color tmpc = p->GetColorAt(1)`)
				// before hiding it: the palette stores values (Palette.cpp:58–62), so a
				// live reference here would be overwritten by the transparent write and
				// never restore the outline colour (r1504).
				const saved = pal?.getColorAt?.(1);
				const tmpc = saved && new Color(saved.r, saved.g, saved.b, saved.a);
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
