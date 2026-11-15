// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/GameControl.cpp core/GUI/GameControl.h
// Purpose: GameControl implementation for game controls and interface behavior.
// Readiness: 60% (partial)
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

import { setBits } from "../globals.js";
import { Point, Region } from "../Region.js";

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
}
