// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Scriptable/InfoPoint.cpp core/Scriptable/InfoPoint.h
// Purpose: InfoPoint implementation for world entities and their state.
// Readiness: 99% (partial)
// Priority: wave 2
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// InfoPoint.cpp / InfoPoint.h, mounted from the decoded ARE record.

import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { GemPolygon } from "@gemrb-js/formats/core/Polygon.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { personalDistance, ScriptableType } from "../Core.js";
import { ENP } from "../Game.js";
import { TargetMode } from "../GUI/GameControlDefs.js";
import { Highlightable } from "./Highlightable.js";
import {
	_TRAP_USEPOINT,
	_TRAVEL_NONPC,
	CT,
	IF,
	TRAP,
	TRAVEL_PARTY,
	TRIGGER,
	TriggerEntry,
} from "./Scriptable.js";

const Cursor = Object.freeze({
	Walk: 4,
	Door: 30,
	Stealth: 36,
	Trap: 38,
	Pass: 42,
	Portal: 48,
	Gray: 128,
});
const ARE_TYPES = [
	ScriptableType.ST_PROXIMITY,
	ScriptableType.ST_TRIGGER,
	ScriptableType.ST_TRAVEL,
];
const toPoint = (p) => new Point(p?.x ?? -1, p?.y ?? -1);

export class InfoPoint extends Highlightable {
	/** InfoPoint (InfoPoint.cpp:24–40). */
	constructor(services = {}) {
		super(ScriptableType.ST_TRIGGER, services);
		this.Flags = 0;
		this.Destination = "";
		this.EntranceName = "";
		this.StrRef = ieStrRef.INVALID;
		this.UsePoint = toPoint();
		this.TalkPos = toPoint();
		this.AltPoint = toPoint();

		// InfoPoint.cpp:20–37. Keep the campaign feature choice local to the engine instance.
		const { hasFeature } = this.svc();
		this.usePointFlag = hasFeature(GFFlags.USEPOINT_400)
			? _TRAP_USEPOINT
			: hasFeature(GFFlags.USEPOINT_200)
				? _TRAVEL_NONPC
				: 0;
	}

	/** Reset (InfoPoint.cpp:42–45) — re-evaluate the use-point feature flag.
	 * Upstream clears a static one-time-init latch; the engine keeps the choice
	 * per instance, so reset recomputes it. */
	reset() {
		const { hasFeature } = this.svc();
		this.usePointFlag = hasFeature(GFFlags.USEPOINT_400)
			? _TRAP_USEPOINT
			: hasFeature(GFFlags.USEPOINT_200)
				? _TRAVEL_NONPC
				: 0;
	}

	/** TileMap.cpp:246–270, AREImporter.cpp:606–690. */
	static fromARE(record, map, services = map.services) {
		if (record.bogus) return null;
		const info = new InfoPoint(services);
		info.Type = ARE_TYPES[record.type] ?? ScriptableType.ST_PROXIMITY;
		info.setMap(map);
		info.setScriptName(record.name);
		info.OriginalName = record.name;
		const { x, y, w, h } = record.bbox;
		const bbox = new Region(x, y, w, h);
		// AREImporter.cpp:610–618 — degenerate polygon (vertexCount <= 1) with an invalid
		// ARE bbox: approximate a small bounding box around the use point
		if (!record.polygon && bbox.size.isInvalid?.()) {
			const up = toPoint(record.usePoint);
			bbox.x = up.x - 7;
			bbox.y = up.y - 5;
			bbox.w = 16;
			bbox.h = 12;
		}
		if (record.polygon)
			info.outline = new GemPolygon(record.polygon, bbox.size.isInvalid() ? null : bbox);
		info.BBox = info.outline?.BBox ?? bbox;
		info.TrapDetectionDiff = record.trapDetectionDifficulty;
		info.TrapRemovalDiff = record.trapRemovalDifficulty;
		info.Trapped = record.trapped;
		info.TrapDetected = record.trapDetected;
		info.TrapLaunch = toPoint(record.infoLaunchPoint);
		info.Cursor = record.cursor === Cursor.Door ? Cursor.Pass : record.cursor;
		info.StrRef = record.overheadText;
		info.overHead.setText(services.getString?.(info.StrRef) ?? "", false);
		info.Flags = record.flags;
		info.UsePoint = toPoint(record.usePoint);
		info.AltPoint = toPoint(record.altPoint);
		info.Pos = info.getUsePoint() ? toPoint(info.UsePoint) : info.BBox.center();
		info.Destination = record.destination;
		info.EntranceName = record.entrance;
		info.KeyResRef = record.keyResRef;
		info.TalkPos = toPoint(record.talkPos);
		info.DialogName = record.dialogName ?? ieStrRef.INVALID;
		// AREImporter.cpp:679–685 — "PST has garbage here and there": the gate is
		// `ResRef::IsASCII()`, i.e. **no byte with the high bit set** (CString.h:301–304), not
		// printable ASCII and not a non-empty test. Control bytes pass upstream, so 24 PST:EE
		// regions keep their authored dialog and a save writes 79 `EnterWav` + 77 `Dialog`
		// fields the port used to blank (WT-27-1, r2117).
		const asciiRef = (ref) => {
			if (!ref) return false;
			for (let i = 0; i < ref.length; i++) if (ref.charCodeAt(i) > 0x7f) return false;
			return true;
		};
		if (asciiRef(record.dialog)) info.setDialog(record.dialog);
		if (asciiRef(record.enterWav)) info.setEnter(record.enterWav);
		// AREImporter.cpp:606–690: missing/empty script means no script slot.
		// A standalone importer may not have the runtime installed yet.
		// AREImporter.cpp:686–689 tests only IsEmpty() — no "NONE" special case
		if (record.script && services.scriptRuntime) info.setScript(record.script, 0);
		return info;
	}

	/** SetEnter / GetUsePoint (InfoPoint.cpp:44–55). */
	setEnter(name) {
		// gamedata->Exists(resref, IE_WAV_CLASS_ID) (InfoPoint.cpp:47–52)
		if (this.services.gameData?.exists(name, SClassID.IE_WAV_CLASS_ID, true)) this.EnterWav = name;
	}

	/** GetUsePoint (InfoPoint.cpp:54–57). */
	getUsePoint() {
		return this.Flags & this.usePointFlag;
	}

	/** TryBashLock (InfoPoint.h:32) — regions have no lock, so this is an intentional no-op. — verified, unit-tested (info-point.test.js). */
	tryBashLock(_actor) {}

	/** TryPickLock (InfoPoint.h:33) — regions have no lock, so this is an intentional no-op. — verified, unit-tested (info-point.test.js). */
	tryPickLock(_actor) {}

	/** CheckTravel (InfoPoint.cpp:62–87). */
	checkTravel(actor, game = this.services.game) {
		if (this.Flags & TRAP.DEACTIVATED) return CT.CANTMOVE;
		const extendedParty = actor.isInExtendedParty();
		if (this.usePointFlag !== _TRAVEL_NONPC && !extendedParty && this.Flags & _TRAVEL_NONPC)
			return CT.CANTMOVE;
		const teamMove = this.svc().hasFeature(GFFlags.TEAM_MOVEMENT);
		const area = actor.getCurrentArea();
		if (extendedParty && (teamMove || this.Flags & TRAVEL_PARTY)) {
			return teamMove || game.everyoneNearPoint(area, actor.Pos, ENP.CanMove | ENP.Familiars)
				? CT.WHOLE
				: CT.GO_CLOSER;
		}
		if (actor.isSelected()) {
			return game.everyoneNearPoint(area, actor.Pos, ENP.CanMove | ENP.OnlySelect)
				? CT.MOVE_SELECTED
				: CT.SELECTED;
		}
		return CT.ACTIVE;
	}

	/** Trap/cursor predicates (InfoPoint.cpp:90–127, InfoPoint.h:29). */
	trapResets() {
		return this.Flags & TRAP.RESET;
	}

	/** CanDetectTrap (InfoPoint.cpp:96–101). */
	canDetectTrap() {
		return Boolean(this.Flags & TRAP.DETECTABLE) && !(this.Flags & TRAP.DEACTIVATED);
	}

	/** PossibleToSeeTrap (InfoPoint.cpp:90–94) — only a detectable proximity region. */
	possibleToSeeTrap() {
		return this.canDetectTrap() && this.Type === ScriptableType.ST_PROXIMITY;
	}

	/** IsPortal (InfoPoint.cpp:105–110). */
	isPortal() {
		return (
			this.Type === ScriptableType.ST_TRAVEL &&
			this.Cursor === Cursor.Portal &&
			this.svc().hasFeature(GFFlags.REVERSE_DOOR)
		);
	}

	/** GetCursor (InfoPoint.cpp:113–127) — Pick mode only asks whether a trap is visible
	 * (GameControlDefs.h:37–44); every other mode shows Walk over a trap region and the
	 * authored cursor otherwise. SHALLOW because upstream's three `if`s collapse to two
	 * ternaries after the Pick case is taken out. */
	getCursor(targetMode) {
		if (targetMode === TargetMode.Pick) {
			return this.visibleTrap() ? Cursor.Trap : Cursor.Stealth | Cursor.Gray;
		}
		if (this.Type === ScriptableType.ST_PROXIMITY) return Cursor.Walk;
		return this.Cursor;
	}

	/** Port addition (REGIONLINE-1): does a click here do anything? Some regions are left over, with no text, talk or script. */
	answersClick() {
		if (this.Type === ScriptableType.ST_TRAVEL) return true;
		return Boolean(
			this.overHead.getText() || this.Scripts[0] || this.getDialog() || this.getUsePoint(),
		);
	}

	/** TriggerTrap (InfoPoint.cpp:130–149) — a non-proximity infopoint is always "triggered";
	 * an untrapped one sends `harmlessentered`, never `entered` (upstream's comment: "while
	 * only pst has this trigger, sending the normal trigger_entered in other games breaks
	 * them — see git history for three attempts"). */
	triggerTrap(skill, actorID) {
		if (this.Type !== ScriptableType.ST_PROXIMITY) return true;
		if (this.Flags & TRAP.DEACTIVATED) return false;
		if (!this.Trapped) {
			// we have to set Entered somewhere, here seems best.. (upstream FIXME)
			this.addTrigger(new TriggerEntry(TRIGGER.harmlessentered, actorID));
			return true;
		} else if (super.triggerTrap(skill, actorID)) {
			return true;
		}
		return false;
	}

	/**
	 * Port deviation (rule 25; EXITNEAR-1): has the walk to this way out ended beside it? Where the ground in a doorway is
	 * blocked, the walk goes to the next free place, and upstream leaves the walker there until a second click. Its own
	 * comment has the idea ("maybe we should really be checking for distance from the outline", InfoPoint.cpp:174–175).
	 * Only somebody who was sent through is asked about (Actor::CannotPassEntrance).
	 */
	#stoppedBeside(actor, { x, y, w, h }, range) {
		if (actor.inMove()) return false;
		const nearest = {
			x: Math.min(Math.max(actor.Pos.x, x), x + w),
			y: Math.min(Math.max(actor.Pos.y, y), y + h),
		};
		return personalDistance(nearest, actor) < range;
	}

	/** Entered (InfoPoint.cpp:151–211). */
	entered(actor) {
		const travel = this.Type === ScriptableType.ST_TRAVEL;
		const range =
			this.services.scriptRuntime?.maxOperatingDistance ??
			(this.svc().hasFeature(GFFlags.AREA_OVERRIDE) ? 120 : 40); // GameScript.cpp:57,1744
		const bbox = this.outline?.BBox ?? this.BBox;
		const inside = this.outline
			? (travel && bbox.pointInside(actor.Pos)) || this.outline.pointIn(actor.Pos)
			: !bbox.size.isInvalid() && bbox.pointInside(actor.Pos);
		if (
			!inside &&
			!(
				travel &&
				(personalDistance(this.TrapLaunch, actor) < range ||
					personalDistance(this.TalkPos, actor) < range ||
					this.#stoppedBeside(actor, bbox, range))
			) &&
			!(this.getUsePoint() && personalDistance(this.UsePoint, actor) < range)
		)
			return false;
		if (!travel) {
			if (actor.getInternalFlag() & IF.INTRAP) return false;
			if (
				this.Type === ScriptableType.ST_PROXIMITY &&
				actor.getDisarmingTrap() === this.getGlobalID()
			)
				return false;
			// Keep the bitwise XOR: TRAP.NPC is 64, so a set flag permits either allegiance.
			if (!((this.Flags & TRAP.NPC) ^ Number(actor.isInExtendedParty()))) return false;
			if (!this.triggerTrap(0, actor.getGlobalID())) return false;
		}
		actor.objects.LastMarked = this.getGlobalID();
		return true;
	}

	/** dump (InfoPoint.cpp:213–256) — verified, unit-tested (info-point.test.js). */
	dump() {
		const yesNo = (value) => (value ? "Yes" : "No");
		const point = (p) => `(${p.x}, ${p.y})`; // Region.h:259–262 Point formatter
		const headings = {
			[ScriptableType.ST_TRIGGER]: "InfoPoint",
			[ScriptableType.ST_PROXIMITY]: "Trap",
			[ScriptableType.ST_TRAVEL]: "Travel",
		};
		let buffer = `Debugdump of ${headings[this.Type] ?? "Unsupported"} Region ${this.getScriptName()}:\n`;
		buffer += `Region Global ID: ${this.getGlobalID()}\n`;
		buffer += `Position: ${point(this.Pos)}\n`;
		buffer += `TalkPos: ${point(this.TalkPos)}\n`;
		buffer += `UsePoint: ${point(this.UsePoint)}  (on: ${yesNo(this.getUsePoint())})\n`;
		buffer += `TrapLaunch: ${point(this.TrapLaunch)}\n`;
		if (this.Type === ScriptableType.ST_TRAVEL) {
			buffer += `Destination Area: ${this.Destination} Entrance: ${this.EntranceName}\n`;
		} else if (this.Type === ScriptableType.ST_PROXIMITY) {
			buffer += `TrapDetected: ${this.TrapDetected}, Trapped: ${yesNo(this.Trapped)}\n`;
			buffer += `Trap detection: ${this.TrapDetectionDiff}%, Trap removal: ${this.TrapRemovalDiff}%\n`;
		} else if (this.Type === ScriptableType.ST_TRIGGER) {
			buffer += `InfoString: ${this.overHead.getText()}\n`;
		}
		const script = this.Scripts[0]?.getName?.() ?? "NONE";
		buffer += `Script: ${script}, Key: ${this.KeyResRef}, Dialog: ${this.Dialog}\n`;
		buffer += `Deactivated: ${yesNo(this.Flags & TRAP.DEACTIVATED)}\n`;
		buffer += `Active: ${yesNo(this.InternalFlags & IF.ACTIVE)}\n`;
		Log(LogLevel.DEBUG, "InfoPoint", buffer);
		return buffer;
	}
}
