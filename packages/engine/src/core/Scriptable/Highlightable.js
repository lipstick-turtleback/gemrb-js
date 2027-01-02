// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Scriptable/Highlightable.cpp core/Scriptable/Highlightable.h
// Purpose: Highlightable implementation for world entities and their state.
// Readiness: 99% (partial)
// Priority: wave 2
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Highlightable.h and the shared outline and trap state from Highlightable.cpp.

import { SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef, variableEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { HCStrings } from "../../includes/strrefs.js";
import { FT, GUIColors } from "../DisplayMessage.js";
import { hasItemCore, removeStoreItem } from "../GameScript/GSUtils.js";
import { getAudioPlayback, checkItemType as interfaceCheckItemType } from "../Interface.js";
import { SLOT } from "../Inventory.js";
import { VideoDriver } from "../Video/Video.js";
import { Scriptable, TRIGGER, TriggerEntry } from "./Scriptable.js";

// defsounds.h:27–30 (the port cited :26/:27/:28 — off by two; R17-TH-04, r2107)
const DS_FOUNDSECRET = 10; // defsounds.h:27
const DS_PICKLOCK = 11; // defsounds.h:28
const DS_PICKFAIL = 12; // defsounds.h:29
const DS_DISARMED = 13; // defsounds.h:30

/** core->GetAudioPlayback().PlayDefaultSound(id, SFXChannel::Hits) — the shared limb
 * for the defsound macros. The port used to hand the *macro name* to the resref
 * shaped `playSound` seam, so lock-pick, lock-pick-failure and disarm were silent
 * (plus a misleading missing-resource WARNING from the loader); w9-SCRIPTABLE-8. */
function playDefSound(id, owner) {
	const playback = getAudioPlayback();
	if (playback) playback.playDefaultSound(id, SFXChannel.HITS);
	else Log(LogLevel.DEBUG, owner, `PlayDefaultSound(${id}): no audio playback`);
}

/** core->GetAudioPlayback().PlayDefaultSound(DS_FOUNDSECRET, SFXChannel::Hits)
 * (Highlightable.cpp:265, Door.cpp:289); without playback (sounds skipped) it is a
 * debug-logged no-op. */
export function playFoundSecret() {
	const playback = getAudioPlayback();
	if (playback) playback.playDefaultSound(DS_FOUNDSECRET, SFXChannel.HITS);
	else Log(LogLevel.DEBUG, "Highlightable", "PlayDefaultSound(DS_FOUNDSECRET): no audio playback");
}

export class Highlightable extends Scriptable {
	constructor(type, services = {}) {
		super(type, services);
		// Highlightable.h:28–40 member defaults. There was no constructor, so outlineColor was
		// undefined and DrawOutline crashed in ApplyFlagsForColor on the first container hover
		this.outline ??= null;
		this.outlineColor = new Color(0, 0, 0, 0xff); // ColorBlack
		this.Cursor = 0; // IE_CURSOR_NORMAL
		this.Highlight = false;
		this.lineOnly = false; // port addition (REGIONLINE-1)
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

	/** IsOver / SetCursor (Highlightable.cpp:47–50,47–50). */
	isOver(point) {
		return this.outline?.pointIn(point) ?? false;
	}

	/** IsLocked (Highlightable.h:25) — base default; Door/Container override. */
	isLocked() {
		return false;
	}

	/** GetOriginalName (Highlightable.h:58–58) — verified, unit-tested (batch63-highlightable.test.js). */
	getOriginalName() {
		return this.OriginalName;
	}

	// DisplayMessage.cpp:153–180,194–203,343–348 — boot wires the canonical
	// displaymsg into actorServices; without it the message is dropped with an ERROR
	// (rule 12). r1708 removed the legacy host message seam (rule 13).
	#feedback(method, ...args) {
		const s = this.svc();
		if (typeof s.displaymsg?.[method] === "function") {
			s.displaymsg[method](...args);
			return;
		}
		// r1708: the legacy `displayMsg`/`displayRoll` fallbacks were host stand-ins nothing
		// supplied (rule 13); without displaymsg the message is reported, not invented.
		Log(LogLevel.ERROR, "Highlightable", `Missing displaymsg.${method}; message dropped`);
	}

	/** SetCursor (Highlightable.cpp:47–50). */
	setCursor(index) {
		this.Cursor = index & 0xff;
	}

	canDetectTrap() {
		return true;
	}

	/** PossibleToSeeTrap (Highlightable.cpp:240–243). */
	possibleToSeeTrap() {
		return this.canDetectTrap();
	}

	/** TriggerTrap (Highlightable.cpp:53–79) — verified, unit-tested (r1598-highlightable-triggertrap.test.js). */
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

	/** SetTrapDetected (Highlightable.cpp:259–268) — a change to 1 plays the found-secret
	 * sound and asks for the TRAP autopause; 1 → 0 is silent. Upstream's
	 * `core->Autopause(AUTOPAUSE::TRAP, this)` is the injected `autopauseTrap` seam
	 * (boot wires it); a host without it gets a log instead of a silent no-pause (rule 12). */
	setTrapDetected(detected) {
		if (this.TrapDetected === detected) return;
		this.TrapDetected = detected;
		if (!detected) return;
		playFoundSecret();
		if (this.services.autopauseTrap) this.services.autopauseTrap(this);
		else
			Log(
				LogLevel.DEBUG,
				"Highlightable",
				"SetTrapDetected: no autopauseTrap seam; TRAP autopause skipped",
			);
	}

	/** DetectTrap (Highlightable.cpp:215–238) — verified, unit-tested (batch63-highlightable.test.js). */
	detectTrap(skill, actorID) {
		if (!this.canDetectTrap() || this.TrapDetected || !this.Scripts[0]) return;
		// Highlightable.cpp:215 — the parameter is an `int`, so a stored ieDword whose signed form
		// is negative must not fall into the `>= 100` cap (THF34-2); 256 stays the sentinel.
		let sk = skill | 0;
		if (sk >= 100 && sk !== 256) sk = 100;
		const s = this.services;
		const detective = s.game?.getActorByGlobalID?.(actorID);
		let check = 0;
		// upstream is `assert(detective)` (Highlightable.cpp:222) — a no-op in release,
		// and `detective` is only used as the success message's speaker, so detection
		// still runs; keep the rule-12 log, then proceed (port addition vs release UB).
		if (!detective) {
			Log(LogLevel.ERROR, "Highlightable", `DetectTrap: actor ${actorID} not found`);
		}
		if (this.svc().hasFeature(GFFlags.RULES_3ED)) {
			const bonus = detective?.getAbilityBonus(IE.IE_INT) ?? 0;
			if (detective) {
				this.#feedback(
					"displayRollStringName",
					ieStrRef.ROLL13,
					GUIColors.LIGHTGREY,
					detective,
					sk - bonus,
					Math.floor(this.TrapDetectionDiff / 5),
					bonus,
				);
			}
			check = sk * 7;
		} else {
			// Highlightable.cpp:231 — C++ int division truncates toward zero; a negative
			// modified IE_TRAPS (level drain) must not floor (floor(-3/2) = -2, upstream -1)
			check = Math.trunc(sk / 2) + (s.roll?.(1, Math.trunc(sk / 2), 0) ?? 0);
		}
		if (check > this.TrapDetectionDiff) {
			this.setTrapDetected(1);
			this.addTrigger(new TriggerEntry(TRIGGER.detected, actorID));
			if (detective) {
				this.#feedback(
					"displayMsgAtLocation",
					HCStrings.TrapFound,
					FT.ANY,
					detective,
					detective,
					GUIColors.WHITE,
				);
			}
		}
	}

	/** TryBashLock (Highlightable.cpp:134–169) — verified, unit-tested (batch63-highlightable.test.js). */
	tryBashLock(actor, lockDifficulty, failStr) {
		const s = this.services;
		// Highlightable.cpp:134 — the parameter is an `ieWord`, so C++ truncates at the call
		// (THF34-3): 0x10064 bashes as difficulty 100, 0x10000 as 0.
		const difficulty = lockDifficulty & 0xffff;
		let bonus;
		let roll;
		let adjLockDiff = difficulty;
		if (this.svc().hasFeature(GFFlags.RULES_3ED)) {
			bonus = actor.getAbilityBonus(IE.IE_STR);
			roll = ((s.roll?.(1, 20, 0) ?? 0) + bonus) >>> 0; // Highlightable.cpp:138,143 — unsigned int
			adjLockDiff = Math.floor(difficulty / 6) + 9;
		} else {
			bonus = s.getStrengthBonus?.(2, actor.getStat(IE.IE_STR), actor.getStat(IE.IE_STREXTRA)) ?? 0;
			roll = actor.luckyRoll(1, 10, bonus, 0) >>> 0; // Highlightable.cpp:138,149 — unsigned int
		}
		actor.faceTarget(this);
		if (this.svc().hasFeature(GFFlags.RULES_3ED)) {
			this.#feedback(
				"displayRollStringName",
				ieStrRef.ROLL1,
				GUIColors.LIGHTGREY,
				actor,
				roll,
				bonus,
				adjLockDiff,
			);
		}
		if (roll < adjLockDiff || difficulty === 100) {
			this.#feedback("displayMsgAtLocation", failStr, FT.ANY, actor, actor, GUIColors.XPCHANGE);
			return false;
		}
		this.addTrigger(new TriggerEntry(TRIGGER.unlocked, actor.getGlobalID()));
		this.immediateEvent();
		s.resetTargetMode?.();
		return true;
	}

	/** TryPickLock (Highlightable.cpp:171–210) — verified, unit-tested (batch63-highlightable.test.js). */
	tryPickLock(actor, lockDifficulty, customFailStr, failStr) {
		const s = this.services;
		// Highlightable.cpp:171 / Highlightable.h:57 — the parameter is an `ieWord`, so a dword
		// lock value narrows at the call: 0x10064 is difficulty 100, 0x10000 is 0 (THF34-3).
		const difficulty = lockDifficulty & 0xffff;
		if (difficulty === 100) {
			if (customFailStr && customFailStr !== ieStrRef.INVALID) {
				this.#feedback(
					"displayStringNameRef",
					customFailStr,
					GUIColors.XPCHANGE,
					actor,
					STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH,
				);
			} else {
				this.#feedback("displayMsgAtLocation", failStr, FT.ANY, actor, actor, GUIColors.XPCHANGE);
			}
			return false;
		}
		let stat = actor.getStat(IE.IE_LOCKPICKING) | 0; // Highlightable.cpp:182
		if (this.svc().hasFeature(GFFlags.RULES_3ED)) {
			const skill = actor.getSkill?.(IE.IE_LOCKPICKING) ?? stat;
			stat = skill === 0 ? 0 : stat * 7; // trained skill; ×7 to percent
			if (skill !== 0) {
				const dexmod = actor.getAbilityBonus(IE.IE_DEX);
				this.#feedback(
					"displayRollStringName",
					ieStrRef.ROLL11,
					GUIColors.LIGHTGREY,
					actor,
					stat - dexmod,
					difficulty,
					dexmod,
				);
			}
		}
		if (stat < difficulty) {
			this.#feedback(
				"displayMsgAtLocation",
				HCStrings.LockpickFailed,
				FT.ANY,
				actor,
				actor,
				GUIColors.XPCHANGE,
			);
			this.addTrigger(new TriggerEntry(TRIGGER.picklockfailed, actor.getGlobalID()));
			playDefSound(DS_PICKFAIL, "Highlightable");
			return false;
		}
		s.resetTargetMode?.();
		this.#feedback("displayMsgAtLocation", HCStrings.LockpickDone, FT.ANY, actor, actor);
		playDefSound(DS_PICKLOCK, "Highlightable");
		this.addTrigger(new TriggerEntry(TRIGGER.unlocked, actor.getGlobalID()));
		this.immediateEvent();
		// XP_LOCKPICK = 0 — GetXPBonus takes the numeric row index (Scriptable.h:98–101)
		const xp = s.getXPBonus?.(0 /* XP_LOCKPICK */, actor.getXPLevel(1)) ?? 0;
		s.game?.shareXP?.(xp, 1); // SX_DIVIDE
		return true;
	}

	/** TryUnlock (Highlightable.cpp:81–132) — verified, unit-tested (batch63-highlightable.test.js). */
	tryUnlock(actor, removeKey = false) {
		if (!this.KeyResRef) return false;
		const s = this.svc();
		const gameData = s.gameData ?? s.game?.services?.gameData;
		// core->CheckItemType (Highlightable.cpp:121–123) is a core global; its canonical
		// home is Interface's item-type table, exactly as GSUtils::HasItemCore reads it.
		// Highlightables are not Actors, so no map/door/container services bundle ever
		// carried the seam: in the live game the key check always refused (r1710 —
		// AR0602 Cell01's MISC4B key could not open the cell door).
		const checkItemType = s.checkItemType ?? interfaceCheckItemType;
		if (!gameData) {
			Log(LogLevel.ERROR, "Highlightable", `TryUnlock ${this.KeyResRef}: missing gameData`);
			return false;
		}
		const hasItem = (a) =>
			a?.inventory && hasItemCore(a.inventory, this.KeyResRef, 0, gameData, checkItemType);
		let haskey = null;
		if (actor.InParty) {
			const game = s.game;
			const size = game?.getPartySize?.(false) ?? 0;
			for (let idx = 0; idx < size; idx++) {
				const pc = game?.findPC?.(idx + 1);
				if (!pc) continue;
				if (hasItem(pc)) {
					haskey = pc;
					break;
				}
			}
		} else if (hasItem(actor)) {
			haskey = actor;
		}
		if (!haskey) return false;
		if (!removeKey) return true;
		const result = haskey.inventory.removeItemByRef(this.KeyResRef, 0, 0);
		if (result.slot === -1) {
			let i = haskey.inventory.getSlotCount();
			while (i--) {
				const itemSlot = haskey.inventory.getSlotItem(i);
				if (!itemSlot) continue;
				const itemStore = gameData.getItem(itemSlot.ItemResRef);
				if (!itemStore) continue;
				try {
					if (checkItemType(itemStore, SLOT.BAG)) {
						removeStoreItem(itemSlot.ItemResRef, this.KeyResRef, gameData, 0, (level, message) =>
							Log(level === "error" ? LogLevel.ERROR : LogLevel.WARNING, "Highlightable", message),
						);
					}
				} finally {
					gameData.freeItem(itemStore, itemSlot.ItemResRef);
				}
			}
		}
		return true;
	}

	/** TryDisarm (Highlightable.cpp:274–317) — verified, unit-tested (batch63-highlightable.test.js). */
	tryDisarm(actor) {
		if (!this.Trapped || !this.TrapDetected) return;
		const s = this.services;
		let skill = actor.getStat(IE.IE_TRAPS) | 0; // Highlightable.cpp:274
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
			// Highlightable.cpp:287–288 — trunc toward zero, same negative-skill law as above
			roll = s.roll?.(1, Math.trunc(skill / 2), 0) ?? 0;
			skill = Math.trunc(skill / 2);
		}
		if (skill + roll + bonus > trapDC) {
			this.addTrigger(new TriggerEntry(TRIGGER.disarmed, actor.getGlobalID()));
			this.Trapped = 0;
			if (this.svc().hasFeature(GFFlags.RULES_3ED)) {
				this.#feedback(
					"displayRollStringName",
					ieStrRef.ROLL6,
					GUIColors.LIGHTGREY,
					actor,
					roll,
					skill - bonus,
					bonus,
					trapDC,
				);
			}
			this.#feedback("displayMsgAtLocation", HCStrings.DisarmDone, FT.ANY, actor, actor);
			// XP_DISARM = 1 — numeric row index (Scriptable.h:98–101)
			const xp = s.getXPBonus?.(1 /* XP_DISARM */, actor.getXPLevel(1)) ?? 0;
			s.game?.shareXP?.(xp, 1); // SX_DIVIDE
			s.resetTargetMode?.();
			playDefSound(DS_DISARMED, "Highlightable");
		} else {
			this.addTrigger(new TriggerEntry(TRIGGER.disarmfailed, actor.getGlobalID()));
			if (this.svc().hasFeature(GFFlags.RULES_3ED)) {
				this.#feedback(
					"displayRollStringName",
					ieStrRef.ROLL6,
					GUIColors.LIGHTGREY,
					actor,
					roll,
					skill - bonus,
					bonus,
					trapDC,
				);
			}
			this.#feedback("displayMsgAtLocation", HCStrings.DisarmFail, FT.ANY, actor, actor);
			this.triggerTrap(skill, actor.getGlobalID());
		}
		this.immediateEvent();
	}

	/** DrawOutline (Highlightable.cpp:26–44) — verified, unit-tested (batch63-highlightable.test.js). */
	drawOutline(origin) {
		if (!this.outline) return;
		const o = new Point(
			this.outline.BBox.origin.x - origin.x,
			this.outline.BBox.origin.y - origin.y,
		);
		const highlightOutlineOnly =
			this.lineOnly || this.svc().hasFeature(GFFlags.HIGHLIGHT_OUTLINE_ONLY);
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
