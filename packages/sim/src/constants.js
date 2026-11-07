// Shared engine constants with GemRB provenance. Keep this file a leaf —
// no imports.
// SPDX-License-Identifier: GPL-2.0-or-later

/** Script slots per scriptable (Scriptable.h:41 MAX_SCRIPTS). */
export const MAX_SCRIPTS = 8;

/** Script scheduling stagger in ticks (Scriptable.cpp:187). */
export const STAGGER_TICKS = 16;

/** Extra evaluation window after a trigger fires (Scriptable.cpp:265). */
export const TRIGGER_COUNTDOWN = 5;

/** LeftDialog event id (Scriptable.h:178 trigger_wasindialog = 0xa5). The
 * trigger is marked `// pst` there and the BG2 demo KEY's TRIGGER.ids does
 * not list WasInDialog, so BG2 scripts never bind it — but GemRB still
 * stores the entry for both dialog parties (DialogHandler.cpp:148–151). */
export const TRIGGER_WASINDIALOG = 0xa5;

/** Idle scriptables force-evaluate above this many idle ticks (Scriptable.cpp:211). */
export const IDLE_TICKS_THRESHOLD = 15;

/** Tick count of "recent combat" once any script declares an attack (Game.cpp:1619). */
export const COMBAT_COUNTER = 150;

/** GemRB only ever keeps this many maps resident (Game.cpp:67 MAX_MAPS_LOADED). */
export const MAX_MAPS_LOADED = 1;

// Scriptable internal flags (Scriptable.h IF_*; values are ours — the
// bit pattern is a private sim contract, only set/cleared by engine code).
export const IF_REALLYDIED = 0x1; // Scriptable.cpp:199 — dead actors stop scripting
export const IF_JUSTDIED = 0x2;
export const IF_FORCEUPDATE = 0x4; // Scriptable.cpp:214
export const IF_NOINT = 0x8; // Scriptable.cpp:288 — non-interruptible action

// State bits used by the scheduler (ie_stats.h); full STATE_* table comes
// with the effects/actor port.
export const STATE_HELPLESS = 0x00000020; // ie_stats.h:92 — no scripts while set

/** Feeble/helpless/sleep/stunned/dead/deactivated — cannot move (ie_stats.h:137). */
export const STATE_CANTMOVE = 0x180fe9;

// DisplayStringCore flags (GameScript.h:30–43). One int per call decides
// where a message goes; hosts receive this int verbatim on the
// onDisplayString seam (never a legacy "message category"). DS_CONST (sound
// via char audio channel) and DS_APPEND (PST-only onscreen append) are
// declared for the wire but unused while audio/on-screen dialogs are
// mocked. DS_RESOLVED is GemRB's internal "already resolved a queued
// string" marker — queue handling arrives with DS_QUEUE.
export const DS_WAIT = 1; // blocks the scriptable for one round (Actions.cpp:1767)
export const DS_HEAD = 2; // overhead speech bubble (OverHeadText)
export const DS_CONSOLE = 4; // message log window (displaymsg)
export const DS_CONST = 8; // verbal constant — audio mock, no-op
export const DS_NONAME = 16; // no speaker name in the console line
export const DS_SILENT = 32; // no sound (audio mock treats all as silent)
export const DS_SPEECH = 64; // speech; audible-range check arrives with volume
export const DS_AREA = 128; // area-level message (no named speaker actor)
export const DS_QUEUE = 256; // queue until the scriptable is free (later)
export const DS_CIRCLE = 512; // circular fade — overlay GUI, later
export const DS_RESOLVED = 1024;
export const DS_APPEND = 2048; // PST onscreen_dialog_append — never BG2

/** Scriptable types (Scriptable.h ST_*). */
export const TYPE = Object.freeze({
	NONE: 0,
	ACTOR: 1,
	AREA: 2,
	ITEM: 3,
	CONTAINER: 4,
	PORTAL: 5,
	INFOPOINT: 6,
	TRIGGER: 7,
	PROXIMITY: 8,
});
