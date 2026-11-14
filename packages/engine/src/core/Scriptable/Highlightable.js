// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Scriptable/Highlightable.cpp core/Scriptable/Highlightable.h
// Purpose: Highlightable implementation for world entities and their state.
// Readiness: partial, unmeasured
// Priority: wave 2
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Highlightable.h and the shared outline and trap state from Highlightable.cpp.

import { GFFlags } from "../globals.js";
import { Point } from "../Region.js";
import { Scriptable, TRIGGER, TriggerEntry } from "./Scriptable.js";

export class Highlightable extends Scriptable {
	outline = null;
	Cursor = 0; // ie_cursors.h:12
	TrapLaunch = new Point(-1, -1);
	TrapDetectionDiff = 0;
	TrapRemovalDiff = 0;
	Trapped = 0;
	TrapDetected = 0;
	KeyResRef = "";
	EnterWav = "";
	OriginalName = "";

	/** IsOver / SetCursor (Highlightable.cpp:18–25,47–50). */
	isOver(point) {
		return this.outline?.pointIn(point) ?? false;
	}

	setCursor(index) {
		this.Cursor = index & 0xff;
	}

	canDetectTrap() {
		return true;
	}

	possibleToSeeTrap() {
		return this.canDetectTrap();
	}

	/** TriggerTrap (Highlightable.cpp:53–79). */
	triggerTrap(_skill, actorID) {
		if (!this.Trapped || (!this.Scripts[0] && !this.EnterWav)) return false;
		if (this.trapResets()) this.addTrigger(new TriggerEntry(TRIGGER.reset, this.getGlobalID()));
		else if (this.svc().hasFeature(GFFlags.RULES_3ED) || this.getScriptName() !== "muck")
			this.Trapped = 0;
		this.addTrigger(new TriggerEntry(TRIGGER.entered, actorID));
		this.addTrigger(new TriggerEntry(TRIGGER.traptriggered, actorID));
		return true;
	}

	/** VisibleTrap / SetTrapDetected (Highlightable.cpp:248–269). */
	visibleTrap(seeAll = false) {
		return Boolean(
			this.Trapped && this.possibleToSeeTrap() && this.Scripts[0] && (seeAll || this.TrapDetected),
		);
	}

	setTrapDetected(detected) {
		if (this.TrapDetected === detected) return;
		this.TrapDetected = detected;
		if (detected) {
			this.services.playFoundSecret?.();
			this.services.autopauseTrap?.(this);
		}
	}
}
