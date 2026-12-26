// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/GameControlDefs.h
// Purpose: GameControlDefs declarations for game controls and interface behavior.
// Readiness: 100% (verified)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/GUI/GameControlDefs.h — the one home of all four
// blocks: the dialog flags (:9–17), the scroll-key bits (:20–23), ScreenFlags
// (:27–33) and TargetMode (:37–44). r1708 (V12-6 / found-issues row 96): the DF block
// used to live in a separate core/DialogFlags.js and GameControl.js carried a second,
// partial DF object; both are folded into this module.

// dialog flags (GameControlDefs.h:9–17)
export const DF_IN_DIALOG = 1;
export const DF_TALKCOUNT = 2;
export const DF_UNBREAKABLE = 4;
export const DF_FREEZE_SCRIPTS = 8;
export const DF_INTERACT = 16;
export const DF_IN_CONTAINER = 32;
export const DF_OPENCONTINUEWINDOW = 64;
export const DF_OPENENDWINDOW = 128;
export const DF_POSTPONE_SCRIPTS = 256;

/** The DF_* block as one frozen object (GameControl's historic `DF.*` spelling). */
export const DF = Object.freeze({
	IN_DIALOG: DF_IN_DIALOG,
	TALKCOUNT: DF_TALKCOUNT,
	UNBREAKABLE: DF_UNBREAKABLE,
	FREEZE_SCRIPTS: DF_FREEZE_SCRIPTS,
	INTERACT: DF_INTERACT,
	IN_CONTAINER: DF_IN_CONTAINER,
	OPENCONTINUEWINDOW: DF_OPENCONTINUEWINDOW,
	OPENENDWINDOW: DF_OPENENDWINDOW,
	POSTPONE_SCRIPTS: DF_POSTPONE_SCRIPTS,
});

// scroll flags for tracking arrow key scrolling (GameControlDefs.h:20–23)
export const SK = Object.freeze({ LEFT: 1, RIGHT: 2, UP: 4, DOWN: 8 });

/** ScreenFlags (GameControlDefs.h:27–33) — keep synchronized with GUIDefines.py. */
export const ScreenFlags = Object.freeze({
	CenterOnActor: 0,
	AlwaysCenter: 1,
	Cutscene: 2, // don't push new actions onto the action queue
	count: 3,
});

/** TargetMode (GameControlDefs.h:37–44) — keep synchronized with GUIDefines.py. */
export const TargetMode = Object.freeze({
	None: 0,
	Talk: 1,
	Attack: 2,
	Cast: 3,
	Defend: 4,
	Pick: 5,
});
