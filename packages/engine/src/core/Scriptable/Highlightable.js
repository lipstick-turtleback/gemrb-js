// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Scriptable/Highlightable.cpp core/Scriptable/Highlightable.h
// Purpose: Highlightable implementation for world entities and their state.
// Readiness: 87% (partial) / 90% (partial)
// Priority: wave 2
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Highlightable.h and the shared outline and trap state from Highlightable.cpp.

import { IE } from "../../includes/ie_stats.js";
import { GFFlags } from "../globals.js";
import { variableEquals } from "../ie_types.js";
import { Point } from "../Region.js";
import { Color } from "../RGBAColor.js";
import { BlitFlags } from "../Sprite2D.js";
import { VideoDriver } from "../Video/Video.js";
import { Scriptable, TRIGGER, TriggerEntry } from "./Scriptable.js";

export class Highlightable extends Scriptable {
	constructor(type, services = {}) {
		super(type, services);
		// Highlightable.h:28–40 member defaults. There was no constructor, so outlineColor was
		// undefined and DrawOutline crashed in ApplyFlagsForColor on the first container hover
		this.outline ??= null;
		this.outlineColor = new Color(0, 0, 0, 0xff); // ColorBlack
		this.Cursor = 0; // IE_CURSOR_NORMAL
		this.Highlight = false;
		this.TrapLaunch = new Point(-1, -1);
		this.TrapDetectionDiff = 0;
		this.TrapRemovalDiff = 0;
		this.Trapped = 0;
		this.TrapDetected = 0;
		this.KeyResRef = "";
		this.EnterWav = "";
		this.OriginalName = "";
	}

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

	/** IsLocked (Highlightable.h:25) — base default; Door/Container override. */
	isLocked() {
		return false;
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
		else if (
			this.svc().hasFeature(GFFlags.RULES_3ED) ||
			!variableEquals(this.getScriptName(), "muck")
		)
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

	/** DetectTrap (Highlightable.cpp:81–104) — search skill vs trap difficulty. */
	detectTrap(skill, actorID) {
		if (!this.canDetectTrap() || this.TrapDetected || !this.Scripts[0]) return;
		let sk = skill;
		if (sk >= 100 && sk !== 256) sk = 100;
		const s = this.services;
		const detective = s.game?.getActorByGlobalID?.(actorID);
		let check = 0;
		if (this.svc().hasFeature(GFFlags.RULES_3ED)) {
			const bonus = detective?.getAbilityBonus?.(IE.IE_INT) ?? 0;
			s.displayRoll?.(13, detective, sk - bonus, Math.floor(this.TrapDetectionDiff / 5), bonus);
			check = sk * 7;
		} else {
			check = Math.floor(sk / 2) + (s.roll?.(1, Math.floor(sk / 2), 0) ?? 0);
		}
		if (check > this.TrapDetectionDiff) {
			this.setTrapDetected(1);
			this.addTrigger(new TriggerEntry(TRIGGER.detected, actorID));
			s.displayMsg?.("TrapFound", detective);
		}
	}

	/** TryBashLock (Highlightable.cpp:106–137) — strength check vs lock DC. */
	tryBashLock(actor, lockDifficulty, failStr) {
		const s = this.services;
		let bonus;
		let roll;
		let adjLockDiff = lockDifficulty;
		if (this.svc().hasFeature(GFFlags.RULES_3ED)) {
			bonus = actor.getAbilityBonus(IE.IE_STR);
			roll = (s.roll?.(1, 20, 0) ?? 0) + bonus;
			adjLockDiff = Math.floor(lockDifficulty / 6) + 9;
		} else {
			bonus = s.getStrengthBonus?.(2, actor.getStat(IE.IE_STR), actor.getStat(IE.IE_STREXTRA)) ?? 0;
			roll = actor.luckyRoll(1, 10, bonus, 0);
		}
		actor.faceTarget(this);
		if (roll < adjLockDiff || lockDifficulty === 100) {
			s.displayMsg?.(failStr, actor);
			return false;
		}
		this.addTrigger(new TriggerEntry(TRIGGER.unlocked, actor.getGlobalID()));
		this.immediateEvent();
		s.resetTargetMode?.();
		return true;
	}

	/** TryPickLock (Highlightable.cpp:139–180) — open-lock skill vs difficulty. */
	tryPickLock(actor, lockDifficulty, customFailStr, failStr) {
		const s = this.services;
		if (lockDifficulty === 100) {
			s.displayMsg?.(customFailStr || failStr, actor);
			return false;
		}
		let stat = actor.getStat(IE.IE_LOCKPICKING);
		if (this.svc().hasFeature(GFFlags.RULES_3ED)) {
			const skill = actor.getSkill?.(IE.IE_LOCKPICKING) ?? stat;
			stat = skill === 0 ? 0 : stat * 7; // trained skill; ×7 to percent
		}
		if (stat < lockDifficulty) {
			s.displayMsg?.("LockpickFailed", actor);
			this.addTrigger(new TriggerEntry(TRIGGER.picklockfailed, actor.getGlobalID()));
			s.playSound?.("DS_PICKFAIL");
			return false;
		}
		s.resetTargetMode?.();
		s.displayMsg?.("LockpickDone", actor);
		s.playSound?.("DS_PICKLOCK");
		this.addTrigger(new TriggerEntry(TRIGGER.unlocked, actor.getGlobalID()));
		this.immediateEvent();
		const xp = s.getXPBonus?.("XP_LOCKPICK", actor.getXPLevel(1)) ?? 0;
		s.game?.shareXP?.(xp, 1); // SX_DIVIDE
		return true;
	}

	/** TryUnlock (Highlightable.cpp:182–224) — key check across the party. */
	tryUnlock(actor, removeKey = false) {
		if (!this.KeyResRef) return false;
		const s = this.services;
		const hasItem = (a) => (a.inventory?.countItems?.(this.KeyResRef) ?? 0) > 0;
		let haskey = null;
		if (actor.InParty) {
			const game = s.game;
			const size = game?.getPartySize?.(false) ?? 0;
			for (let idx = 0; idx < size; idx++) {
				const pc = game?.findPC?.(idx + 1);
				if (pc && hasItem(pc)) {
					haskey = pc;
					break;
				}
			}
		} else if (hasItem(actor)) {
			haskey = actor;
		}
		if (!haskey) return false;
		if (!removeKey) return true;
		haskey.inventory?.removeItem?.(this.KeyResRef, 0);
		return true;
	}

	/** TryDisarm (Highlightable.cpp:226–246) — disarm skill vs trap DC. */
	tryDisarm(actor) {
		if (!this.Trapped || !this.TrapDetected) return;
		const s = this.services;
		let skill = actor.getStat(IE.IE_TRAPS);
		let roll = 0;
		let bonus = 0;
		let trapDC = this.TrapRemovalDiff;
		if (this.svc().hasFeature(GFFlags.RULES_3ED)) {
			skill = actor.getSkill?.(IE.IE_TRAPS) ?? skill;
			roll = s.roll?.(1, 20, 0) ?? 0;
			bonus = actor.getAbilityBonus(IE.IE_INT);
			trapDC = Math.floor(this.TrapRemovalDiff / 7) + 10; // original oddity
			if (skill === 0) trapDC = 100; // trained skill
		} else {
			roll = s.roll?.(1, Math.floor(skill / 2), 0) ?? 0;
			skill = Math.floor(skill / 2);
		}
		if (skill + roll + bonus > trapDC) {
			this.addTrigger(new TriggerEntry(TRIGGER.disarmed, actor.getGlobalID()));
			this.Trapped = 0;
			s.displayMsg?.("DisarmDone", actor);
			const xp = s.getXPBonus?.("XP_DISARM", actor.getXPLevel(1)) ?? 0;
			s.game?.shareXP?.(xp, 1); // SX_DIVIDE
			s.resetTargetMode?.();
			s.playSound?.("DS_DISARMED");
		} else {
			this.addTrigger(new TriggerEntry(TRIGGER.disarmfailed, actor.getGlobalID()));
			s.displayMsg?.("DisarmFail", actor);
			this.triggerTrap(skill, actor.getGlobalID());
		}
		this.immediateEvent();
	}

	/** DrawOutline (Highlightable.cpp:26–44) — mechanical port, unverified (host polygon). */
	drawOutline(origin) {
		if (!this.outline) return;
		const o = new Point(
			this.outline.BBox.origin.x - origin.x,
			this.outline.BBox.origin.y - origin.y,
		);
		const highlightOutlineOnly = this.svc().hasFeature(GFFlags.HIGHLIGHT_OUTLINE_ONLY);
		const pstStateFlags = this.svc().hasFeature(GFFlags.PST_STATE_FLAGS);
		if (!highlightOutlineOnly) {
			const flag = BlitFlags.HALFTRANS | (pstStateFlags ? BlitFlags.MOD : BlitFlags.BLENDED);
			(this.services?.videoDriver ?? VideoDriver)?.drawPolygon(
				this.outline,
				o,
				this.outlineColor,
				true,
				flag,
			);
		}
		if (highlightOutlineOnly || !pstStateFlags) {
			(this.services?.videoDriver ?? VideoDriver)?.drawPolygon(
				this.outline,
				o,
				this.outlineColor,
				false,
			);
		}
	}
}
