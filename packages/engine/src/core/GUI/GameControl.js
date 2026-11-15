// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/GameControl.cpp core/GUI/GameControl.h
// Purpose: GameControl implementation for game controls and interface behavior.
// Readiness: 82% (partial) / 60% (partial)
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the state slice of GemRB core/GUI/GameControl.h +
// GameControlDefs.h (round 430, wave 7 — partial). The game-control state:
// dialogue flags (DF_*), ScreenFlags, TargetMode, scroll bits, zoom, spell
// targeting, and the flag accessors (SetTargetMode/SetScreenFlags/
// SetDialogueFlags/InDialog/SetDisplayText).
//
// Stage: the state + flag accessors are ported. The input handling, viewport
// scrolling, formation drawing and targeting actions are the host GUI seam.
//
// Deviations: EnumBitset<ScreenFlags> becomes a numeric bitmask; the View
// base class (window/cursor) is host-side. SetTargetMode's cursor update is
// injected.

import { IE_CURSOR } from "../../includes/ie_cursors.js";
import { GA, IE } from "../../includes/ie_stats.js";
import { HCStrings } from "../../includes/strrefs.js";
import { GFFlags, setBits } from "../globals.js";
import { Point, Region } from "../Region.js";
import { TRIGGER, TriggerEntry } from "../Scriptable/Scriptable.js";

// Dialogue flags (GameControlDefs.h:12–20).
export const DF = Object.freeze({
	IN_DIALOG: 1,
	TALKCOUNT: 2,
	UNBREAKABLE: 4,
	FREEZE_SCRIPTS: 8,
	INTERACT: 16,
	IN_CONTAINER: 32,
	OPENCONTINUEWINDOW: 64,
	OPENENDWINDOW: 128,
	POSTPONE_SCRIPTS: 256,
});

// Scroll key bits (GameControlDefs.h:7–10).
export const SK = Object.freeze({ LEFT: 1, RIGHT: 2, UP: 4, DOWN: 8 });

/** ScreenFlags (GameControlDefs.h:27–33). */
export const ScreenFlags = Object.freeze({
	CenterOnActor: 0,
	AlwaysCenter: 1,
	Cutscene: 2,
	count: 3,
});

/** TargetMode (GameControlDefs.h:37–44). */
export const TargetMode = Object.freeze({
	None: 0,
	Talk: 1,
	Attack: 2,
	Cast: 3,
	Defend: 4,
	Pick: 5,
});

// Scroll direction bits (GameControl.h:70–73).
export const SCROLL_LEFT = 1 << 0;
export const SCROLL_RIGHT = 1 << 1;
export const SCROLL_UP = 1 << 2;
export const SCROLL_DOWN = 1 << 3;

/** GameControl (GameControl.h:44–100) — the state slice. */
export class GameControl {
	constructor(frame = new Region(), services = {}) {
		this.frame = frame;
		this.services = services;
		// the dialog handler (host-injected) — Protagonist/Gabber read its speaker
		this.dialogHandler = services.dialogHandler ?? null;
		this.lastActorID = 0;
		this.trackerID = 0;
		this.distance = 0;
		this.highlighted = [];
		this.isSelectionRect = false;
		this.isFormationRotation = false;
		this.gameClickPoint = new Point(0, 0);
		this.screenMousePos = new Point(0, 0);
		this.viewport = new Region();
		this.updateVPTimer = true;
		this.formationBaseAngle = 0.0;
		this.targetMode = TargetMode.None;
		this.lastCursor = 0;
		this.vpVector = new Point(0, 0);
		this.numScrollCursor = 0;
		this.screenFlags = 1 << ScreenFlags.CenterOnActor; // EnumBitset default
		this.scrollKeysActive = 0;
		this.scrollKeysDown = 0;
		this.DialogueFlags = DF.FREEZE_SCRIPTS;
		this.DisplayText = "";
		this.DisplayTextTime = 0;
		this.AlwaysRun = false;
		this.user = null;
		this.zoomLevel = 16; // 100%
		this.overMe = null;
		this.spellName = "";
		this.spellOrItem = 0; // -1 = item, otherwise the spell type
		this.spellSlot = 0;
		this.spellIndex = 0;
		this.spellCount = 0;
		this.targetTypes = 0;
	}

	/** GetTargetMode (GameControl.h:158). */
	getTargetMode() {
		return this.targetMode;
	}

	/** SetTargetMode (GameControl.cpp:2652–2659) — cursor update is host-side. */
	setTargetMode(mode) {
		this.targetMode = mode;
	}

	/** GetScreenFlags (GameControl.h:161). */
	getScreenFlags() {
		return this.screenFlags;
	}

	/** SetScreenFlags (GameControl.cpp:2775–2781). */
	setScreenFlags(value, mode) {
		const updated = setBits(this.screenFlags, 1 << value, mode);
		if (updated === null) return false;
		const toggled = updated !== this.screenFlags;
		this.screenFlags = updated;
		return toggled;
	}

	/** GetDialogueFlags (GameControl.h:162). */
	getDialogueFlags() {
		return this.DialogueFlags;
	}

	/** SetDialogueFlags (GameControl.cpp:2783–2787). */
	setDialogueFlags(value, mode) {
		const updated = setBits(this.DialogueFlags, value, mode);
		if (updated !== null) this.DialogueFlags = updated;
		const ignore =
			this.DialogueFlags & DF.IN_DIALOG || this.screenFlags & (1 << ScreenFlags.Cutscene);
		this.services.setIgnoreEvents?.(ignore);
	}

	/** InDialog (GameControl.h:163). */
	inDialog() {
		return !!(this.DialogueFlags & DF.IN_DIALOG);
	}

	/** SetDisplayText (GameControl.cpp:2876–2880). */
	setDisplayText(text, time) {
		this.DisplayTextTime = time;
		this.DisplayText = text;
	}

	/** SetTracker (GameControl.cpp:94–98). */
	setTracker(actor, dist) {
		this.trackerID = actor.getGlobalID();
		this.distance = dist;
	}

	/** ClearMouseState (GameControl.cpp:249–254). */
	clearMouseState() {
		this.isSelectionRect = false;
		this.isFormationRotation = false;
		this.setCursor?.(null);
	}

	/** ConvertPointFromScreen (View) — host viewport transform, injected. */
	convertPointFromScreen(p) {
		return this.services.convertPointFromScreen?.(p) ?? p;
	}

	/** GameMousePos (GameControl.cpp:1662–1665). */
	gameMousePos() {
		const conv = this.convertPointFromScreen(this.screenMousePos);
		return { x: this.viewport.origin.x + conv.x, y: this.viewport.origin.y + conv.y };
	}

	/** Viewport (GameControl.cpp:1797–1800). */
	getViewport() {
		return this.viewport;
	}

	/** ToggleAlwaysRun (GameControl.cpp:2887–2891). */
	toggleAlwaysRun() {
		this.AlwaysRun = !this.AlwaysRun;
		this.services.setDictionary?.("Always Run", this.AlwaysRun);
	}

	/** SetCutSceneMode (GameControl.cpp:2695–2708). */
	setCutSceneMode(active) {
		if (active) {
			this.screenFlags |= 1 << ScreenFlags.Cutscene;
			this.vpVector = { x: 0, y: 0 };
			this.services.setCursorFeedback?.(0 /* MOUSE_NONE */);
		} else {
			this.screenFlags &= ~(1 << ScreenFlags.Cutscene);
			this.services.setCursorFeedback?.(this.services.mouseFeedback ?? 0);
		}
	}

	/** CurrentArea (GameControl.cpp:2789) — the game's current area, injected. */
	getCurrentArea() {
		return this.services.getCurrentArea?.() ?? null;
	}

	/** GetLastActor (GameControl.cpp:2798–2806). */
	getLastActor() {
		const area = this.getCurrentArea();
		return area ? (area.getActorByGlobalID(this.lastActorID) ?? null) : null;
	}

	/** GetOverheadOffset (GameControl.cpp:2893–2900). */
	getOverheadOffset() {
		const actor = this.getLastActor();
		return actor ? actor.overHead.getHeightOffset() : 0;
	}

	/** IsDisabled — host View state (later stage). */
	isDisabled() {
		return this.services.isDisabled?.() ?? false;
	}

	/** IsAnimated (GameControl.h:150) — always redraw unless disabled. */
	isAnimated() {
		return !this.isDisabled();
	}

	/** SetLastActor (GameControl.cpp:2808–2826). */
	setLastActor(lastActor) {
		if (this.lastActorID) {
			const area = this.getCurrentArea();
			if (!area) return;
			const current = area.getActorByGlobalID(this.lastActorID);
			if (current) current.setOver(false);
			this.lastActorID = 0;
		}
		if (lastActor) {
			this.lastActorID = lastActor.getGlobalID();
			lastActor.setOver(true);
		}
	}

	/** IsOverLastActor (GameControl.cpp:2828–2832). */
	isOverLastActor(pos) {
		const lastActor = this.lastActorID !== 0 ? this.getLastActor() : null;
		return (
			!!lastActor &&
			lastActor.isOver({ x: pos.x + this.viewport.origin.x, y: pos.y + this.viewport.origin.y })
		);
	}

	/** GetHoverObject (GameControl.cpp:2834–2838). */
	getHoverObject() {
		const lastActor = this.lastActorID !== 0 ? this.getLastActor() : null;
		return lastActor !== null ? lastActor : this.overMe;
	}

	/** GetScalePercent (GameControl.cpp:2910–2913). */
	getScalePercent() {
		return 20 + this.zoomLevel * 5;
	}

	/** SetScalePercent (GameControl.cpp:2902–2908). */
	setScalePercent(level, force) {
		const oldScale = this.getScalePercent();
		const value = Math.min(Math.max(level, 25), 160);
		this.zoomLevel = Math.floor((value - 20) / 5);
		this.services.scaleViewport?.(force ? oldScale : 100);
	}

	/** ApplyKeyScrolling (GameControl.cpp) — mechanical port, unverified. */
	applyKeyScrolling() {
		console.warn("unverified, mechanically translated: GameControl.ApplyKeyScrolling");
		this.services.applyKeyScrolling?.(this);
	}

	/** CanRun (GameControl.cpp) — mechanical port, unverified. */
	canRun(actor) {
		console.warn("unverified, mechanically translated: GameControl.CanRun");
		if (!actor) return false;
		const hasRun = this.services.generateActionDirect?.("RunToPoint([0.0])", actor) != null;
		if (!hasRun) return false;
		return actor.getEncumbranceFactor?.(true) === 1;
	}

	/** ChangeMap (GameControl.cpp:2726–2764) — mechanical port, unverified (swap to selected PC's area). */
	changeMap(pc, forced) {
		console.warn("unverified, mechanically translated: GameControl.ChangeMap");
		const game = this.services.game;
		if (forced || (pc && pc.AreaName !== game?.currentArea)) {
			// disable so drawing/events don't happen while there is no area
			this.setDisabled?.(true);
			this.clearMouseState();
			this.services.endDialog?.();
			this.overMe = null;
			// this is loadmap, because we need the index, not the pointer
			if (pc) {
				game?.getMap(pc.AreaName, true);
			} else {
				const oldMaster = game.LastMasterArea; // only update it for party travel
				game?.getMap(game.currentArea, true);
				game.LastMasterArea = oldMaster;
			}
			if (!this.services.inCutSceneMode?.()) {
				// don't interfere with any scripted moves of the viewport
				this.screenFlags |= 1 << ScreenFlags.CenterOnActor;
			}
			this.setDisabled?.(false);
			this.services.focusWindow?.();
		}
		// center on first selected actor
		if (pc && this.screenFlags & (1 << ScreenFlags.CenterOnActor)) {
			this.moveViewportTo(pc.Pos, true);
			this.screenFlags &= ~(1 << ScreenFlags.CenterOnActor);
		}
	}

	/** CommandSelectedMovement (GameControl.cpp:2402–2452) — mechanical port, unverified (sorted party movement). */
	commandSelectedMovement(p, formation, append, tryToRun) {
		console.warn("unverified, mechanically translated: GameControl.CommandSelectedMovement");
		const game = this.services.game;
		// construct a sorted party: first from the actual party
		const party = [];
		const max = game?.getPartySize?.(false) ?? 0;
		for (let idx = 1; idx <= max; idx++) {
			const act = game.findPC?.(idx);
			if (act?.isSelected?.()) party.push(act);
		}
		// then summons etc.
		for (const selected of game?.selected ?? []) {
			if (!selected.InParty) party.push(selected);
		}
		if (!party.length) return;
		const angle = this.isFormationRotation
			? (this.services.angleFromPoints?.(this.gameMousePos(), p) ?? 0)
			: this.formationBaseAngle;
		const doWorldMap = this.shouldTriggerWorldMap(party[0]);
		const formationPoints = this.getFormationPoints(p, party, angle);
		for (let i = 0; i < party.length; i++) {
			const actor = party[i];
			// don't stop the party if we're just trying to add a waypoint
			if (!append) actor.stop?.();
			if (formation && party.length > 1) {
				this.createMovement(actor, formationPoints[i], append, tryToRun);
			} else {
				this.createMovement(actor, p, append, tryToRun);
			}
			// don't trigger the travel region, so everyone can bunch up and NIDSpecial2 takes over
			if (doWorldMap) actor.setInternalFlag?.(0x8000 /* IF_PST_WMAPPING */);
		}
		// p is a searchmap travel region or a plain travel region in pst (matching several criteria)
		if (party[0].getCurrentArea()?.getCursor?.(p) === 34 /* IE_CURSOR_TRAVEL */ || doWorldMap) {
			party[0].addAction?.("NIDSpecial2()");
		}
	}

	/** CreateMovement (GameControl.cpp:259–286) — mechanical port, unverified (only PST supports RunToPoint). */
	createMovement(actor, p, append, tryToRun) {
		console.warn("unverified, mechanically translated: GameControl.CreateMovement");
		const run = tryToRun || this.AlwaysRun;
		let action;
		if (append) {
			action = this.services.generateAction?.(`AddWayPoint([${p.x}.${p.y}])`);
		} else {
			// try running (in PST) only if not encumbered
			if (run && this.canRun(actor)) {
				action = this.services.generateAction?.(`RunToPoint([${p.x}.${p.y}])`);
			}
			// check again because GenerateAction can fail (non PST)
			if (!action) {
				action = this.services.generateAction?.(`MoveToPoint([${p.x}.${p.y}])`);
				if (action && this.overMe?.Type === 3 /* ST_TRAVEL */) {
					// gemrb extension to make travel through nearly blocked regions less painful
					action.int0Parameter = Math.floor(400 / 10); // MAX_TRAVELING_DISTANCE / 10, empirical
				}
			}
		}
		actor.commandActor?.(action, !append);
		actor.Destination = p; // just to force target reticle drawing if paused
	}

	/** CurrentArea (GameControl.cpp:2789–2795) — mechanical port, unverified. */
	currentArea() {
		console.warn("unverified, mechanically translated: GameControl.CurrentArea");
		return this.services.game?.getCurrentArea?.() ?? null;
	}

	/** Cursor (GameControl.cpp) — mechanical port, unverified. */
	cursor() {
		console.warn("unverified, mechanically translated: GameControl.Cursor");
		return this.services.getCursorSprite?.() ?? null;
	}

	/** DispatchEvent (GameControl.cpp) — mechanical port, unverified. */
	dispatchEvent(event) {
		console.warn("unverified, mechanically translated: GameControl.DispatchEvent");
		return this.services.dispatchEvent?.(this, event) ?? false;
	}

	/** DisplayString (GameControl.cpp:2711–2724) — mechanical port, unverified (overhead text). */
	displayString(target) {
		console.warn("unverified, mechanically translated: GameControl.DisplayString");
		if (!target || target.overHead?.empty?.() || target.overHead?.isDisplaying?.()) return;
		// add as a "subtitle" to the main message window
		const lookup = this.services.getDictionary?.("Duplicate Floating Text", 0) ?? 0;
		if (lookup) this.services.displayString?.(target.overHead.getText?.());
		target.overHead.display?.(true, 0);
	}

	/** DrawArrowMarker (GameControl.cpp) — mechanical port, unverified. */
	drawArrowMarker(p, color) {
		console.warn("unverified, mechanically translated: GameControl.DrawArrowMarker");
		this.services.drawArrowMarker?.(this, p, color);
	}

	/** DrawFormation (GameControl.cpp) — mechanical port, unverified. */
	drawFormation(actors, formationPoint, angle) {
		console.warn("unverified, mechanically translated: GameControl.DrawFormation");
		const formationPoints = this.getFormationPoints(formationPoint, actors, angle);
		for (let i = 0; i < actors.length; i++) {
			const fp = formationPoints[i];
			this.services.drawTargetReticleForActor?.(this, actors[i], {
				x: fp.x - this.viewport.origin.x,
				y: fp.y - this.viewport.origin.y,
			});
		}
	}

	/** DrawSelf (GameControl.cpp) — mechanical port, unverified. */
	drawSelf(screen, clip) {
		console.warn("unverified, mechanically translated: GameControl.DrawSelf");
		this.services.drawSelf?.(this, screen, clip);
	}

	/** DrawTargetReticle (GameControl.cpp) — mechanical port, unverified. */
	drawTargetReticle(size, color, p, radialOffset) {
		console.warn("unverified, mechanically translated: GameControl.DrawTargetReticle");
		this.services.drawTargetReticle?.(this, size, color, p, radialOffset);
	}

	/** DrawTargetReticles (GameControl.cpp) — mechanical port, unverified. */
	drawTargetReticles() {
		console.warn("unverified, mechanically translated: GameControl.DrawTargetReticles");
		this.services.drawTargetReticles?.(this);
	}

	/** DrawTrackingArrows (GameControl.cpp) — mechanical port, unverified. */
	drawTrackingArrows() {
		console.warn("unverified, mechanically translated: GameControl.DrawTrackingArrows");
		this.services.drawTrackingArrows?.(this);
	}

	/** FlagsChanged (GameControl.cpp:2766–2773) — mechanical port, unverified. */
	flagsChanged(oldflags) {
		console.warn("unverified, mechanically translated: GameControl.FlagsChanged");
		if ((this.controlFlags ?? 0) & 1 /* IgnoreEvents */) {
			this.clearMouseState();
			this.vpVector = new Point(0, 0);
			this.scrollKeysDown = 0;
			this.scrollKeysActive = 0;
		}
	}

	/** GetFormationOffset (GameControl.cpp:131–135) — mechanical port, unverified. */
	getFormationOffset(formation, pos) {
		console.warn("unverified, mechanically translated: GameControl.GetFormationOffset");
		const table = this.services.getFormation?.(formation) ?? [];
		const p = Math.min(pos, (table.length || 10) - 1); // FORMATIONSIZE
		return table[p] ?? new Point(0, 0);
	}

	/** GetFormationPoint (GameControl.cpp:137–229) — mechanical port, unverified (rotate + collision avoidance). */
	getFormationPoint(origin, pos, angle, exclude) {
		console.warn("unverified, mechanically translated: GameControl.GetFormationPoint");
		const rotatePoint = (p, a) =>
			new Point(p.x * Math.cos(a) - p.y * Math.sin(a), p.x * Math.sin(a) + p.y * Math.cos(a));
		const game = this.services.game;
		const area = game?.getCurrentArea?.();
		const radius = 18; // 36 diameter copied from make_formation.py
		const formationid = game?.getFormation?.() ?? 0;
		const formation = this.services.getFormation?.(formationid) ?? [];
		const FORMATIONSIZE = formation.length || 10;
		const stepVec = new Point(0, 0);
		const direction = pos % 2 === 0 ? 1 : -1;
		// correct for the innate orientation of the points
		const a = angle + Math.PI / 2;
		let vec;
		if (pos < FORMATIONSIZE) {
			// rotate formation around (0,0)
			vec = rotatePoint(formation[pos] ?? new Point(0, 0), a);
			stepVec.y = radius;
		} else {
			// line formation perpendicular to the start point, alternating +/-90 degrees
			const p = formation[FORMATIONSIZE - 1] ?? new Point(0, 0);
			vec = rotatePoint(p, a);
			stepVec.x = radius * direction;
		}
		vec.y *= 0.75; // isometric projection
		let dest = new Point(vec.x + origin.x, vec.y + origin.y);
		let step = 0;
		const maxStep = 4;
		let stepAngle = 0.0;
		const start = vec;
		const nextDest = () => {
			// sweep a pi arc a radius away, oriented by direction; grow the radius each sweep
			stepAngle += (Math.PI / 4 / (step + 1)) * direction;
			if (stepAngle > Math.PI || stepAngle < -Math.PI) {
				step++;
				stepAngle = 0.0;
				if (stepVec.y !== 0) stepVec.y += radius;
				else stepVec.x += radius * direction;
			}
			const rotated = rotatePoint(stepVec, a + stepAngle);
			rotated.y *= 0.75; // isometric projection
			return new Point(origin.x + start.x + rotated.x, origin.y + start.y + rotated.y);
		};
		while (step < maxStep) {
			// look for points within some radius
			if (exclude.some((p) => p.isWithinRadius?.(radius, dest))) {
				dest = nextDest();
				continue;
			}
			if (
				area?.isExplored?.(dest) &&
				!((area.getBlocked?.(dest) & (1 | 192)) /* PASSABLE | ACTOR */)
			) {
				dest = nextDest();
				continue;
			}
			break;
		}
		// never found a suitable point; fall back to origin, let the pathfinder sort it out
		if (step === maxStep) return origin;
		return dest;
	}

	/** GetFormationPoints (GameControl.cpp:231–239) — mechanical port, unverified. */
	getFormationPoints(origin, actors, angle) {
		console.warn("unverified, mechanically translated: GameControl.GetFormationPoints");
		const formation = [];
		for (let i = 0; i < actors.length; i++) {
			formation.push(this.getFormationPoint(origin, i, angle, formation));
		}
		return formation;
	}

	/** GetTargetActionCursor (GameControl.cpp:1256–1282) — mechanical port, unverified. */
	getTargetActionCursor(mode) {
		console.warn("unverified, mechanically translated: GameControl.GetTargetActionCursor");
		let curIdx = -1;
		switch (mode) {
			case TargetMode.Talk:
				curIdx = IE_CURSOR.IE_CURSOR_TALK;
				break;
			case TargetMode.Attack:
				curIdx = IE_CURSOR.IE_CURSOR_ATTACK;
				break;
			case TargetMode.Cast:
				curIdx = IE_CURSOR.IE_CURSOR_CAST;
				break;
			case TargetMode.Defend:
				curIdx = IE_CURSOR.IE_CURSOR_DEFEND;
				break;
			case TargetMode.Pick:
				curIdx = IE_CURSOR.IE_CURSOR_PICK;
				break;
			default:
				break;
		}
		if (curIdx !== -1) return this.services.getCursor?.(curIdx) ?? null;
		return null;
	}

	/** HandleActiveRegion (GameControl.cpp:2068–2135) — mechanical port, unverified (infopoint/trap/travel). */
	handleActiveRegion(trap, actor, p) {
		console.warn("unverified, mechanically translated: GameControl.HandleActiveRegion");
		if (actor.getStat(IE.IE_SEX) === 7 /* SEX_ILLUSION */) return false;
		if (this.targetMode === TargetMode.Cast && this.spellCount) {
			// we'll get the active region from the coordinates (if needed)
			this.tryToCast(actor, p);
			return true; // don't bother with this region further
		}
		if (this.targetMode === TargetMode.Pick) {
			this.tryToDisarm(actor, trap);
			return true;
		}
		if (actor.fxqueue?.hasEffectWithParam?.(this.services.puppetRef, 3)) return false;
		switch (trap.Type) {
			case 3 /* ST_TRAVEL */:
				trap.addTrigger?.(new TriggerEntry(TRIGGER.clicked, actor.getGlobalID()));
				actor.objects.LastMarked = trap.getGlobalID();
				// clear the go closer flag
				trap.getCurrentArea().LastGoCloser = 0;
				return false;
			case 2 /* ST_TRIGGER */:
				// pst, eg. ar1500
				if (trap.getDialog?.() && !trap.getDialog().isEmpty?.()) {
					trap.addAction?.("Dialogue([PC])");
					return true;
				}
				// always display overhead text; totsc's ar0511 library relies on it
				this.displayString(trap);
				// only the 'trapped' flag should be honoured; check reset trap and deactivated flags
				if (trap.Scripts?.[0]) {
					if (
						!((trap.Flags & 256) /* TRAP_DEACTIVATED */) &&
						!(this.getDialogueFlags() & DF.FREEZE_SCRIPTS)
					) {
						trap.addTrigger?.(new TriggerEntry(TRIGGER.clicked, actor.getGlobalID()));
						actor.objects.LastMarked = trap.getGlobalID();
						// directly feeding the event, even if there are actions in the queue
						trap.executeScript?.(1);
						trap.processActions?.();
					}
				}
				// pst has an infopoint that needs to trigger but covers two others that also do
				if (trap.Flags & 128 /* TRAP_SILENT */) {
					const map = trap.getCurrentArea();
					const ip2 = map?.tileMap?.getInfoPoint?.(p, true);
					this.displayString(ip2);
				}
				if (trap.getUsePoint?.()) {
					actor.commandActor?.(
						this.services.generateAction?.(`TriggerWalkTo("${trap.getScriptName()}")`),
					);
					return true;
				}
				return true;
			default:
				break;
		}
		return false;
	}

	/** HandleContainer (GameControl.cpp:1993–2033) — mechanical port, unverified. */
	handleContainer(container, actor) {
		console.warn("unverified, mechanically translated: GameControl.HandleContainer");
		if (
			actor.getStat(IE.IE_SEX) === 7 /* SEX_ILLUSION */ ||
			actor.fxqueue?.hasEffectWithParam?.(this.services.puppetRef, 3)
		) {
			return;
		}
		// container is disabled, it should not react
		if (container.Flags & 160 /* CONT_DISABLED */) return;
		if (this.targetMode === TargetMode.Cast && this.spellCount) {
			// we'll get the container back from the coordinates
			this.targetTypes |= GA.POINT;
			this.tryToCast(actor, container.Pos);
			// do not reset target_mode, TryToCast does it for us
			return;
		}
		this.services.setEventFlag?.(2048 /* EF_RESETTARGET */);
		if (this.targetMode === TargetMode.Attack) {
			actor.commandActor?.(
				this.services.generateAction?.(`BashDoor("${container.getScriptName()}")`),
			);
			return;
		}
		if (this.targetMode === TargetMode.Pick) {
			this.tryToPick(actor, container);
			return;
		}
		// familiars can not pick up items
		if (actor.getBase(IE.IE_EA) === IE.EA_FAMILIAR) {
			this.services.displayConstantString?.(HCStrings.FamiliarNoHands, actor);
			return;
		}
		container.addTrigger?.(new TriggerEntry(TRIGGER.clicked, actor.getGlobalID()));
		this.services.setCurrentContainer?.(actor, container);
		actor.commandActor?.(this.services.generateAction?.("UseContainer()"));
	}

	/** HandleDoor (GameControl.cpp:2036–2065) — mechanical port, unverified. */
	handleDoor(door, actor) {
		console.warn("unverified, mechanically translated: GameControl.HandleDoor");
		if (actor.getStat(IE.IE_SEX) === 7 /* SEX_ILLUSION */) return;
		if (this.targetMode === TargetMode.Cast && this.spellCount) {
			// we'll get the door back from the coordinates
			const { point } = door.getClosestApproach(actor.Pos);
			this.tryToCast(actor, point);
			return;
		}
		this.services.setEventFlag?.(2048 /* EF_RESETTARGET */);
		if (this.targetMode === TargetMode.Attack) {
			actor.commandActor?.(this.services.generateAction?.(`BashDoor("${door.getScriptName()}")`));
			return;
		}
		if (this.targetMode === TargetMode.Pick) {
			this.tryToPick(actor, door);
			return;
		}
		door.addTrigger?.(new TriggerEntry(TRIGGER.clicked, actor.getGlobalID()));
		// internal gemrb toggle door action hack - should we use UseDoor instead?
		const toggle = this.services.generateAction?.("NIDSpecial9()");
		if (toggle) toggle.int0Parameter = door.getGlobalID();
		actor.commandActor?.(toggle);
	}

	/** InitFormation (GameControl.cpp:2139–2152) — mechanical port, unverified. */
	initFormation(clickPoint, rotating) {
		console.warn("unverified, mechanically translated: GameControl.InitFormation");
		// single actors don't get rotated, but ensure isFormationRotation is set (OnMouseUp tests it)
		if (this.isFormationRotation || !this.services.game?.selected?.length) return;
		const selectedActor = this.getMainSelectedActor?.();
		this.isFormationRotation = rotating;
		this.formationBaseAngle = this.services.angleFromPoints?.(clickPoint, selectedActor?.Pos) ?? 0;
		this.services.setCursor?.(8 /* IE_CURSOR_USE */);
	}

	/** IsDisabledCursor (GameControl.cpp:1492–1499) — mechanical port, unverified. */
	isDisabledCursor() {
		console.warn("unverified, mechanically translated: GameControl.IsDisabledCursor");
		let isDisabled = this.services.viewIsDisabledCursor?.() ?? false;
		if (this.lastCursor !== IE_CURSOR.IE_CURSOR_INVALID) {
			isDisabled = isDisabled || Boolean(this.lastCursor & IE_CURSOR.IE_CURSOR_GRAY);
		}
		return isDisabled;
	}

	/** MakeSelection (GameControl.cpp:2681–2693) — mechanical port, unverified. */
	makeSelection(extend) {
		console.warn("unverified, mechanically translated: GameControl.MakeSelection");
		const game = this.services.game;
		if (!extend && this.highlighted.length) {
			game?.selectActor(null, false, 0 /* SELECT_NORMAL */);
		}
		for (const act of this.highlighted) {
			act.setOver?.(false);
			game?.selectActor(act, true, 0 /* SELECT_NORMAL */);
		}
	}

	/** MoveViewportTo (GameControl.cpp:1727–1795) — mechanical port, unverified (viewport clamping). */
	moveViewportTo(p, center, speed) {
		console.warn("unverified, mechanically translated: GameControl.MoveViewportTo");
		const area = this.currentArea();
		let canMove = area != null;
		let mwinh = 0;
		const pp = new Point(p.x, p.y);
		const differs = pp.x !== this.viewport.origin.x || pp.y !== this.viewport.origin.y;
		if (center || (!(this.updateVPTimer && speed) && canMove && differs)) {
			mwinh = this.services.messageWindowHeight?.() ?? 0;
		}
		if (this.updateVPTimer && speed) {
			this.updateVPTimer = false;
			// account for message window height (can cover the center at lowest resolutions)
			if (center) pp.y += Math.floor(mwinh / 2);
			this.services.setMoveViewPort?.(pp, speed, center);
		} else if (canMove && differs) {
			this.updateVPTimer = true;
			const mapsize = area.getSize?.() ?? { w: 0, h: 0 };
			if (center) {
				pp.x -= Math.floor(this.viewport.w / 2);
				pp.y -= Math.floor(this.viewport.h / 2);
			}
			// TODO: make the overflow more dynamic
			if (this.viewport.w >= mapsize.w + 64) {
				pp.x = Math.floor((mapsize.w - this.viewport.w) / 2);
				canMove = false;
			} else if (pp.x + this.viewport.w >= mapsize.w + 64) {
				pp.x = mapsize.w - this.viewport.w + 64;
				canMove = false;
			} else if (pp.x < -64) {
				pp.x = -64;
				canMove = false;
			}
			const padding = 50;
			if (this.viewport.h >= mapsize.h + mwinh + padding) {
				pp.y = Math.floor((mapsize.h - this.viewport.h) / 2) + padding;
				canMove = false;
			} else if (pp.y + this.viewport.h >= mapsize.h + mwinh + padding) {
				pp.y = mapsize.h - this.viewport.h + mwinh + padding;
				canMove = false;
			} else if (pp.y < 0) {
				pp.y = 0;
				canMove = false;
			}
			this.moveViewportUnlockedTo(pp, false); // we already handled centering
		} else {
			this.updateVPTimer = true;
			canMove = differs;
		}
		if (canMove) this.services.updateSoundEffects?.();
		return canMove;
	}

	/** MoveViewportUnlockedTo (GameControl.cpp:1716–1725) — mechanical port, unverified. */
	moveViewportUnlockedTo(p, center) {
		console.warn("unverified, mechanically translated: GameControl.MoveViewportUnlockedTo");
		const half = new Point(this.viewport.w / 2, this.viewport.h / 2);
		const pp = new Point(p.x, p.y);
		if (center) {
			pp.x -= half.x;
			pp.y -= half.y;
		}
		this.services.setListenerPosition?.({ x: pp.x + half.x, y: pp.y + half.y });
		this.viewport.origin = pp;
	}

	/** OnCheatKeyRelease (GameControl.cpp) — mechanical port, unverified. */
	onCheatKeyRelease(key, mod) {
		console.warn("unverified, mechanically translated: GameControl.OnCheatKeyRelease");
		return this.services.onCheatKeyRelease?.(this, key, mod) ?? false;
	}

	/** OnControllerButtonDown (GameControl.cpp) — mechanical port, unverified. */
	onControllerButtonDown(ce) {
		console.warn("unverified, mechanically translated: GameControl.OnControllerButtonDown");
		return this.services.onControllerButtonDown?.(this, ce) ?? false;
	}

	/** OnGlobalMouseMove (GameControl.cpp) — mechanical port, unverified. */
	onGlobalMouseMove(e) {
		console.warn("unverified, mechanically translated: GameControl.OnGlobalMouseMove");
		return this.services.onGlobalMouseMove?.(this, e) ?? false;
	}

	/** OnKeyPress (GameControl.cpp) — mechanical port, unverified. */
	onKeyPress(key, mod) {
		console.warn("unverified, mechanically translated: GameControl.OnKeyPress");
		return this.services.onKeyPress?.(this, key, mod) ?? false;
	}

	/** OnKeyRelease (GameControl.cpp) — mechanical port, unverified. */
	onKeyRelease(key, mod) {
		console.warn("unverified, mechanically translated: GameControl.OnKeyRelease");
		return this.services.onKeyRelease?.(this, key, mod) ?? false;
	}

	/** OnMouseDown (GameControl.cpp) — mechanical port, unverified. */
	onMouseDown(me, mod) {
		console.warn("unverified, mechanically translated: GameControl.OnMouseDown");
		return this.services.onMouseDown?.(this, me, mod) ?? false;
	}

	/** OnMouseDrag (GameControl.cpp) — mechanical port, unverified. */
	onMouseDrag(me) {
		console.warn("unverified, mechanically translated: GameControl.OnMouseDrag");
		return this.services.onMouseDrag?.(this, me) ?? false;
	}

	/** OnMouseOver (GameControl.cpp) — mechanical port, unverified. */
	onMouseOver(me) {
		console.warn("unverified, mechanically translated: GameControl.OnMouseOver");
		return this.services.onMouseOver?.(this, me) ?? false;
	}

	/** OnMouseUp (GameControl.cpp) — mechanical port, unverified. */
	onMouseUp(me, mod) {
		console.warn("unverified, mechanically translated: GameControl.OnMouseUp");
		return this.services.onMouseUp?.(this, me, mod) ?? false;
	}

	/** OnMouseWheelScroll (GameControl.cpp) — mechanical port, unverified. */
	onMouseWheelScroll(delta) {
		console.warn("unverified, mechanically translated: GameControl.OnMouseWheelScroll");
		return this.services.onMouseWheelScroll?.(this, delta) ?? false;
	}

	/** OnTouchDown (GameControl.cpp) — mechanical port, unverified. */
	onTouchDown(te, mod) {
		console.warn("unverified, mechanically translated: GameControl.OnTouchDown");
		return this.services.onTouchDown?.(this, te, mod) ?? false;
	}

	/** OnTouchGesture (GameControl.cpp) — mechanical port, unverified. */
	onTouchGesture(gesture) {
		console.warn("unverified, mechanically translated: GameControl.OnTouchGesture");
		return this.services.onTouchGesture?.(this, gesture) ?? false;
	}

	/** OnTouchUp (GameControl.cpp) — mechanical port, unverified. */
	onTouchUp(te, mod) {
		console.warn("unverified, mechanically translated: GameControl.OnTouchUp");
		return this.services.onTouchUp?.(this, te, mod) ?? false;
	}

	/** OutlineContainers (GameControl.cpp) — mechanical port, unverified. */
	outlineContainers() {
		console.warn("unverified, mechanically translated: GameControl.OutlineContainers");
		this.services.outlineContainers?.(this);
	}

	/** OutlineDoors (GameControl.cpp) — mechanical port, unverified. */
	outlineDoors() {
		console.warn("unverified, mechanically translated: GameControl.OutlineDoors");
		this.services.outlineDoors?.(this);
	}

	/** OutlineInfoPoints (GameControl.cpp) — mechanical port, unverified. */
	outlineInfoPoints() {
		console.warn("unverified, mechanically translated: GameControl.OutlineInfoPoints");
		this.services.outlineInfoPoints?.(this);
	}

	/** PerformActionOn (GameControl.cpp:2552–2648) — mechanical port, unverified (clicked-actor action). */
	performActionOn(actor) {
		console.warn("unverified, mechanically translated: GameControl.PerformActionOn");
		const game = this.services.game;
		// determining the type of the clicked actor
		let type = actor.getStat(IE.IE_EA);
		if (type >= 200 /* EA_EVILCUTOFF */ || type === IE.EA_GOODBUTRED) {
			type = 15; // ACT_ATTACK, hostile
		} else if (type > IE.EA_CHARMED) {
			type = 7; // ACT_TALK, neutral
		} else {
			type = 100; // ACT_NONE, party
		}
		if (this.targetMode === TargetMode.Attack) type = 15;
		else if (this.targetMode === TargetMode.Talk) type = 7;
		else if (this.targetMode === TargetMode.Cast) type = 2;
		else if (this.targetMode === TargetMode.Defend) type = 14;
		else if (this.targetMode === TargetMode.Pick) type = 1;
		if (type !== 100 /* ACT_NONE */ && !actor.validTarget?.(this.targetTypes)) return;
		// don't zero this for spell/item (multiple targets; target mode important)
		if (this.targetMode !== TargetMode.Cast || !this.spellCount) this.resetTargetMode();
		let source = null;
		switch (type) {
			case 100: // ACT_NONE
				if (!actor.validTarget?.(GA.SELECT)) return;
				if (actor.InParty) this.selectActor(actor.InParty);
				else if (actor.getStat(IE.IE_EA) <= IE.EA_CHARMED) {
					// select charmed/summoned creatures (EA_CHARMED is the max known)
					game?.selectActor(actor, true, 1 /* SELECT_REPLACE */);
				}
				break;
			case 7: // ACT_TALK — first selected talks
				if (!actor.validTarget?.(GA.TALK)) return;
				if (game?.selected?.length) {
					source = this.getTalkInitiator?.();
					if (source) this.tryToTalk(source, actor);
				}
				break;
			case 15: // ACT_ATTACK — all of them attack the red-circled actor
				for (const selectee of game?.selected ?? []) this.tryToAttack(selectee, actor);
				break;
			case 2: // ACT_CAST — cast on target or use item on target
				source =
					game?.selected?.length === 1
						? this.services.getFirstSelectedActor?.()
						: game?.getSelectedPCSingle?.(true);
				if (source) this.tryToCast(source, actor);
				break;
			case 14: // ACT_DEFEND
				for (const selectee of game?.selected ?? []) this.tryToDefend(selectee, actor);
				break;
			case 1: // ACT_THIEVING
				source =
					game?.selected?.length === 1
						? this.services.getFirstSelectedActor?.()
						: game?.getSelectedPCSingle?.(true);
				if (source) this.tryToPick(source, actor);
				break;
		}
	}

	/** PerformSelectedAction (GameControl.cpp:2352–2400) — mechanical port, unverified. */
	performSelectedAction(p) {
		console.warn("unverified, mechanically translated: GameControl.PerformSelectedAction");
		const game = this.services.game;
		const area = game?.getCurrentArea?.();
		const targetActor = area?.getActor?.(p, this.targetTypes & ~GA.NO_HIDDEN);
		if (targetActor && targetActor.getStat(IE.IE_NOCIRCLE) === 0) {
			this.performActionOn(targetActor);
			return;
		}
		const selectedActor = this.getMainSelectedActor?.();
		if (!selectedActor) return;
		// add a check if you don't want some random monster handle doors and such
		if (
			this.targetMode === TargetMode.Cast &&
			!((this.services.getSpecialSpell?.(this.spellName) & 1) /* SpecialSpell::AreaTarget */)
		) {
			// the player is using an item or spell on the ground
			this.targetTypes |= GA.POINT;
			this.tryToCast(selectedActor, p);
		} else if (!this.overMe) {
			return;
		} else if (this.overMe.Type === 4 /* ST_DOOR */) {
			this.handleDoor(this.overMe, selectedActor);
		} else if (this.overMe.Type === 5 /* ST_CONTAINER */) {
			this.handleContainer(this.overMe, selectedActor);
		} else if (this.overMe.Type === 3 /* ST_TRAVEL */ && this.targetMode === TargetMode.None) {
			const exitID = this.overMe.getGlobalID();
			if (this.services.hasFeature?.(GFFlags.TEAM_MOVEMENT)) {
				// pst forces everyone to travel (eg. ar0201 outside_portal)
				let i = game.getPartySize(false);
				while (i--) game.getPC(i, false)?.useExit?.(exitID);
			} else {
				let i = game.selected.length;
				while (i--) game.selected[i]?.useExit?.(exitID);
			}
			if (this.handleActiveRegion(this.overMe, selectedActor, p)) {
				this.services.setEventFlag?.(2048 /* EF_RESETTARGET */);
			}
		} else if (
			this.overMe.Type === 3 /* ST_TRAVEL */ ||
			this.overMe.Type === 1 /* ST_PROXIMITY */ ||
			this.overMe.Type === 2 /* ST_TRIGGER */
		) {
			if (this.handleActiveRegion(this.overMe, selectedActor, p)) {
				this.services.setEventFlag?.(2048 /* EF_RESETTARGET */);
			}
		}
	}

	/** ResetTargetMode (GameControl.cpp:2661–2665) — mechanical port, unverified. */
	resetTargetMode() {
		console.warn("unverified, mechanically translated: GameControl.ResetTargetMode");
		this.targetTypes = GA.NO_DEAD | GA.NO_HIDDEN | GA.NO_UNSCHEDULED;
		this.setTargetMode(TargetMode.None);
	}

	/** ScaleViewport (GameControl.cpp) — mechanical port, unverified. */
	scaleViewport(lastScale) {
		console.warn("unverified, mechanically translated: GameControl.ScaleViewport");
		// reset to 100% first
		if (lastScale !== 100) this.viewport.unscale?.(lastScale);
		const scale = this.getScalePercent();
		if (scale === 100) return;
		this.viewport.scale?.(scale);
	}

	/** Scroll (GameControl.cpp) — mechanical port, unverified. */
	scroll(amt) {
		console.warn("unverified, mechanically translated: GameControl.Scroll");
		this.moveViewportTo(
			{ x: this.viewport.origin.x + amt.x, y: this.viewport.origin.y + amt.y },
			false,
		);
	}

	/** SelectActor (GameControl.cpp) — mechanical port, unverified. */
	selectActor(whom, type) {
		console.warn("unverified, mechanically translated: GameControl.SelectActor");
		const game = this.services.game;
		if (whom === -1) {
			game?.selectActor(null, true, 0 /* SELECT_NORMAL */);
			return;
		}
		const actor = game?.findPC?.(whom);
		if (!actor) return;
		if (type === 0) {
			game.selectActor(actor, false, 0 /* SELECT_NORMAL */);
			return;
		}
		if (type === 1) {
			game.selectActor(actor, true, 0 /* SELECT_NORMAL */);
			return;
		}
		const wasSelected = actor.isSelected?.();
		if (game.selectActor(actor, true, 1 /* SELECT_REPLACE */)) {
			if (wasSelected || this.screenFlags & (1 << ScreenFlags.AlwaysCenter)) {
				this.screenFlags |= 1 << ScreenFlags.CenterOnActor;
			}
		}
	}

	/** SelectionRect (GameControl.cpp:2672–2679) — mechanical port, unverified. */
	selectionRect() {
		console.warn("unverified, mechanically translated: GameControl.SelectionRect");
		const pos = this.gameMousePos();
		if (this.isSelectionRect) {
			return Region.regionFromPoints(pos, this.gameClickPoint);
		}
		return new Region(pos.x, pos.y, 1, 1);
	}

	/** SetupCasting (GameControl.cpp:2865–2874) — mechanical port, unverified (spell targeting setup). */
	setupCasting(spellname, type, level, idx, targettype, cnt) {
		console.warn("unverified, mechanically translated: GameControl.SetupCasting");
		this.spellName = spellname;
		this.spellOrItem = type;
		this.spellSlot = level;
		this.spellIndex = idx;
		this.setTargetMode(TargetMode.Cast);
		this.targetTypes = targettype;
		this.spellCount = cnt;
	}

	/** SetupItemUse (GameControl.cpp:2846–2856) — mechanical port, unverified. */
	setupItemUse(slot, header, targettype, cnt) {
		console.warn("unverified, mechanically translated: GameControl.SetupItemUse");
		this.spellName = "";
		this.spellOrItem = -1;
		this.spellSlot = slot;
		this.spellIndex = header;
		// item use also uses the casting icon (might be changed in some custom game)
		this.setTargetMode(TargetMode.Cast);
		this.targetTypes = targettype;
		this.spellCount = cnt;
	}

	/** ShouldRun (GameControl.cpp) — mechanical port, unverified. */
	shouldRun(actor) {
		console.warn("unverified, mechanically translated: GameControl.ShouldRun");
		return this.canRun(actor) && this.AlwaysRun;
	}

	/** ShouldTriggerWorldMap (GameControl.cpp:2208–2232) — mechanical port, unverified (PST whitelist). */
	shouldTriggerWorldMap(pc) {
		console.warn("unverified, mechanically translated: GameControl.ShouldTriggerWorldMap");
		if (!this.services.hasFeature?.(GFFlags.TEAM_MOVEMENT)) return false;
		const keyAreaVisited = this.services.checkVariable?.(pc, "AR0500_Visited", "GLOBAL") === 1;
		if (!keyAreaVisited) return false;
		let teamMoved =
			pc.getInternalFlag?.() & 0x1000 /* IF_USEEXIT */ &&
			this.overMe &&
			this.overMe.Type === 3; /* ST_TRAVEL */
		if (!teamMoved) return false;
		teamMoved = false;
		// list of allowed area/exit combinations in pst that trigger worldmap travel
		const pstWMapExits = {
			ar0100: ["to0300", "to0200", "to0101"],
			ar0101: ["to0100"],
			ar0200: ["to0100", "to0301", "to0400"],
			ar0300: ["to0100", "to0301", "to0400"],
			ar0301: ["to0200", "to0300"],
			ar0400: ["to0200", "to0300"],
			ar0500: ["to0405", "to0600"],
			ar0600: ["to0500"],
		};
		const wmapExits = pstWMapExits[pc.getCurrentArea()?.getScriptRef?.()];
		if (wmapExits) {
			for (const exit of wmapExits) {
				if (exit === this.overMe.getScriptName()) {
					teamMoved = true;
					break;
				}
			}
		}
		return teamMoved;
	}

	/** TooltipText (GameControl.cpp) — mechanical port, unverified. */
	tooltipText() {
		console.warn("unverified, mechanically translated: GameControl.TooltipText");
		const area = this.currentArea();
		if (!area) return this.services.viewTooltipText?.() ?? "";
		const gameMousePos = this.gameMousePos();
		if (!area.isVisible?.(gameMousePos)) return this.services.viewTooltipText?.() ?? "";
		const actor = area.getActor?.(gameMousePos, GA.NO_DEAD | GA.NO_UNSCHEDULED);
		if (
			!actor ||
			actor.getStat(IE.IE_MC_FLAGS) & IE.MC_NO_TOOLTIPS ||
			(!actor.InParty && actor.isInvisibleTo?.(null))
		) {
			return this.services.viewTooltipText?.() ?? "";
		}
		// pst ignores TalkCount
		let tip = this.services.hasFeature?.(GFFlags.PST_STATE_FLAGS)
			? actor.getName?.()
			: actor.getDefaultName?.();
		const hp = actor.getStat(IE.IE_HITPOINTS);
		const maxhp = actor.getStat(IE.IE_MAXHITPOINTS);
		if (actor.InParty) {
			tip += this.services.hasFeature?.(GFFlags.ONSCREEN_TEXT) ? ": " : "\n";
			tip += actor.hasVisibleHP?.() ? `${hp}/${maxhp}` : "?";
		} else {
			// a guess at a neutral check; display injured string for non-neutral
			const enemy = actor.getStat(IE.IE_EA) !== IE.EA_NEUTRAL;
			if (enemy) tip += this.services.getInjuredString?.(actor, hp, maxhp) ?? "";
		}
		return tip ?? "";
	}

	/** TryDefaultTalk (GameControl.cpp:2155–2161) — mechanical port, unverified. */
	tryDefaultTalk() {
		console.warn("unverified, mechanically translated: GameControl.TryDefaultTalk");
		const targetActor = this.getLastActor();
		if (targetActor) targetActor.playSelectionSound?.(true);
	}

	/** TryToAttack (GameControl.cpp:1803–1807) — mechanical port, unverified. */
	tryToAttack(source, tgt) {
		console.warn("unverified, mechanically translated: GameControl.TryToAttack");
		if (source.getStat(IE.IE_SEX) === 7 /* SEX_ILLUSION */) return;
		source.commandActor?.(this.services.generateActionDirect?.("NIDSpecial3()", tgt));
	}

	/** TryToCast (GameControl.cpp:1853–1906, point overload) — mechanical port, unverified. */
	tryToCast(source, tgt) {
		console.warn("unverified, mechanically translated: GameControl.TryToCast");
		if (!(this.targetTypes & GA.POINT)) return; // not allowed to target point
		if (!this.spellCount) {
			this.resetTargetMode();
			return; // not casting or using an own item
		}
		source.stop?.();
		this.spellCount--;
		let tmp;
		if (this.spellOrItem >= 0) {
			tmp = this.spellIndex < 0 ? 'SpellPointNoDec("",[0.0])' : 'SpellPoint("",[0.0])';
		} else {
			tmp = 'UseItemPoint("",[0,0],0)'; // using item on target
		}
		const action = this.services.generateAction?.(tmp);
		if (!action) return;
		action.pointParameter = tgt;
		if (this.spellOrItem >= 0) {
			if (this.spellIndex < 0) {
				action.resref0Parameter = this.spellName;
			} else {
				// spell casting at target
				const si = source.spellbook?.getMemorizedSpell?.(
					this.spellOrItem,
					this.spellSlot,
					this.spellIndex,
				);
				if (!si) {
					this.resetTargetMode();
					return;
				}
				action.resref0Parameter = si.SpellResRef;
			}
		} else {
			action.int0Parameter = this.spellSlot;
			action.int1Parameter = this.spellIndex;
			action.int2Parameter = 1 /* UI_SILENT */;
			// for multi-shot items like BG wand of lightning
			if (this.spellCount) action.int2Parameter |= 2 | 4; /* UI_NOAURA | UI_NOCHARGE */
		}
		source.addAction?.(action);
		if (!this.spellCount) this.resetTargetMode();
	}

	/** TryToDefend (GameControl.cpp:1810–1814) — mechanical port, unverified. */
	tryToDefend(source, tgt) {
		console.warn("unverified, mechanically translated: GameControl.TryToDefend");
		source.setModal?.(0 /* Modal::None */);
		source.commandActor?.(this.services.generateActionDirect?.("NIDSpecial4()", tgt));
	}

	/** TryToDisarm (GameControl.cpp:1844–1850) — mechanical port, unverified (only trap-type active regions). */
	tryToDisarm(source, tgt) {
		console.warn("unverified, mechanically translated: GameControl.TryToDisarm");
		if (tgt.Type !== 1 /* ST_PROXIMITY */) return;
		source.setModal?.(0 /* Modal::None */);
		source.commandActor?.(this.services.generateActionDirect?.("RemoveTraps([-1])", tgt));
	}

	/** TryToPick (GameControl.cpp:1819–1841) — mechanical port, unverified (-1 = dynamic target ID). */
	tryToPick(source, tgt) {
		console.warn("unverified, mechanically translated: GameControl.TryToPick");
		source.setModal?.(0 /* Modal::None */);
		let cmdString;
		switch (tgt.Type) {
			case 0 /* ST_ACTOR */:
				cmdString = "PickPockets([-1])";
				break;
			case 4 /* ST_DOOR */:
			case 5 /* ST_CONTAINER */:
				cmdString = tgt.Trapped && tgt.TrapDetected ? "RemoveTraps([-1])" : "PickLock([-1])";
				break;
			default:
				return; // invalid pick target
		}
		source.commandActor?.(this.services.generateActionDirect?.(cmdString, tgt));
	}

	/** TryToTalk (GameControl.cpp:1978–1991) — mechanical port, unverified. */
	tryToTalk(source, tgt) {
		console.warn("unverified, mechanically translated: GameControl.TryToTalk");
		if (
			source.getStat(IE.IE_SEX) === 7 /* SEX_ILLUSION */ ||
			source.fxqueue?.hasEffectWithParam?.(this.services.puppetRef, 3)
		) {
			return;
		}
		// NIDSpecial1 is an unused action existing in all games (non interactive demo)
		source.setModal?.(0 /* Modal::None */);
		this.services.dialogHandler?.setTarget?.(tgt); // this is a hack, but not so deadly
		source.commandActor?.(this.services.generateActionDirect?.("NIDSpecial1()", tgt));
	}

	/** UpdateCursor (GameControl.cpp:1349–1420) — mechanical port, unverified (cursor over entities). */
	updateCursor() {
		console.warn("unverified, mechanically translated: GameControl.UpdateCursor");
		const area = this.currentArea();
		if (!area) {
			this.lastCursor = IE_CURSOR.IE_CURSOR_BLOCKED;
			return;
		}
		const gameMousePos = this.gameMousePos();
		let nextCursor = area.getCursor?.(gameMousePos);
		// make the invisible area really invisible
		if (nextCursor === IE_CURSOR.IE_CURSOR_INVALID) {
			this.lastCursor = IE_CURSOR.IE_CURSOR_BLOCKED;
			return;
		} else if (nextCursor === IE_CURSOR.IE_CURSOR_BLOCKED) {
			// don't leak that an enemy is invisible; treat its space as passable
			const actor = area.getActor?.(gameMousePos, GA.NO_DEAD | GA.NO_UNSCHEDULED | GA.NO_ALLY);
			if (actor?.isInvisibleTo?.(null)) {
				this.lastCursor = IE_CURSOR.IE_CURSOR_WALK;
				return;
			}
		}
		if (this.overMe?.Type === 4 /* ST_DOOR */) this.overMe.Highlight = false;
		if (this.overMe?.Type === 5 /* ST_CONTAINER */) this.overMe.Highlight = false;
		const overDoor = area.tileMap?.getDoor?.(gameMousePos);
		this.overMe = overDoor ?? null;
		// ignore infopoints and containers beneath doors (pst mortuary door test)
		if (overDoor) {
			if (overDoor.visible?.()) {
				nextCursor = overDoor.getCursor?.(this.targetMode, this.lastCursor);
			} else {
				this.overMe = null;
			}
		} else {
			const overInfoPoint = area.tileMap?.getInfoPoint?.(gameMousePos, false);
			this.overMe = overInfoPoint ?? null;
			if (overInfoPoint)
				nextCursor = overInfoPoint.getCursor?.(this.targetMode, this.lastCursor) ?? nextCursor;
		}
		this.lastCursor = nextCursor;
		this.services.setCursorFeedback?.(nextCursor);
	}

	/** UpdateTargetMode (GameControl.cpp:2667–2670) — mechanical port, unverified. */
	updateTargetMode() {
		console.warn("unverified, mechanically translated: GameControl.UpdateTargetMode");
		this.setTargetMode(this.targetMode);
	}

	/** Viewport (GameControl.cpp:1797–1800) — mechanical port, unverified. */
	viewport() {
		console.warn("unverified, mechanically translated: GameControl.Viewport");
		return this.viewport;
	}

	/** WillDraw (GameControl.cpp) — mechanical port, unverified. */
	willDraw(drawFrame, clip) {
		console.warn("unverified, mechanically translated: GameControl.WillDraw");
		this.services.willDraw?.(this, drawFrame, clip);
	}
}
