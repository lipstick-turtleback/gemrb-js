// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/GameScript.h
// Purpose: BCS script flag words shared by the game script and its links.
// Readiness: 92% (partial)
// Priority: wave 4
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Script record constants from GemRB core/GameScript/GameScript.h.

export const ACF_MISSING_OBJECT = 0x2000; // GameScript.h:71
export const ACF_PRECOMPILED = 0x4000; // GameScript.h:72
/** ACF_FOLLOW_DONE (GameScript.h:73) — verified, unit-tested (game-script.test.js). */
export const ACF_FOLLOW_DONE = 0x10000000;
export const TF_MISSING_OBJECT = 8; // GameScript.h:83
export const TF_PRECOMPILED = 16; // GameScript.h:84
export const MAX_OBJECT_FIELDS = 10; // GameScript.h:86
export const MAX_NESTING = 5; // GameScript.h:87
export const STRING_PARAM_SIZE = 64; // GameScript.h:89

export const TF_HAS_OBJECT = 16; // GameScript.h:263 (trigger metadata)
export const AF_SCRIPTLEVEL = 64; // GameScript.h:309 (action metadata)
export const AF_HAS_OBJECT = 32768; // GameScript.h:320 (action metadata)
export const MAX_TRIGGERS = 300; // GameScript.h:344
export const MAX_ACTIONS = 500; // GameScript.h:345

export const ACF_OVERRIDE = 1; // GameScript.h:69
export const ACF_REALLOW_SCRIPTS = 0x1000; // GameScript.h:70
export const TF_NEGATE = 1; // GameScript.h:80
/** TF_APPLIED (GameScript.h:81) — verified, unit-tested (game-script.test.js). */
export const TF_APPLIED = 2;
/** TF_ADDED (GameScript.h:82) — verified, unit-tested (game-script.test.js). */
export const TF_ADDED = 4;
export const AF_NONE = 0; // GameScript.h:299
export const AF_IMMEDIATE = 1;
export const AF_CONTINUE = 2;
export const AF_MASK = AF_IMMEDIATE | AF_CONTINUE;
export const AF_BLOCKING = 4;
export const AF_ALIVE = 512; // GameScript.h:312
export const AF_SLEEP = 2048;
export const AF_DLG_INSTANT = 4096;
export const AF_SCR_INSTANT = 8192;
export const AF_INSTANT = AF_DLG_INSTANT | AF_SCR_INSTANT;
export const AF_IWD2_OVERRIDE = 16384;

// Host-loading deviation: keep a one-shot action at the head of its queue
// until an asynchronously prepared resource is available.
export const ACTION_DEFERRED = Symbol("action deferred for resource loading");

/** TF_NONE (GameScript.h:256) — verified, unit-tested (game-script.test.js). */
export const TF_NONE = 0;
export const TF_CONDITION = 1; // GameScript.h:257 (trigger metadata)
export const TF_SAVED = 2; // GameScript.h:258 (trigger metadata)
export const AF_CHASE = 1024; // GameScript.h:313
export const AF_FILE_MASK = AF_SCR_INSTANT - 1; // GameScript.h:317
export const MAX_OBJECTS = 256; // GameScript.h:346
export const AF_MERGESTRINGS = 8; // GameScript.h:304
/** AF_RESTRICTED (GameScript.h:307) — verified, unit-tested (game-script.test.js). */
export const AF_RESTRICTED = 16;
export const TF_NEXT_OBJECT = 32; // GameScript.h:262 (trigger metadata)
export const TF_MERGESTRINGS = 8; // GameScript.h:259 (trigger metadata)
export const AF_DIRECT = 256; // GameScript.h:311
export const AF_INVALID = 128; // GameScript.h:310
export const AF_DIALOG = 32; // GameScript.h:308

// DisplayString flags (GameScript.h:29–41). Named DSF to avoid the defsound DS namespace.
export const DSF = Object.freeze({
	WAIT: 1,
	HEAD: 2,
	CONSOLE: 4,
	CONST: 8,
	NONAME: 16,
	SILENT: 32,
	SPEECH: 64,
	AREA: 128,
	QUEUE: 256,
	CIRCLE: 512,
	RESOLVED: 1024,
	APPEND: 2048,
});

/** EscapeArea flags (GameScript.h:23–27). */
export const EscapeArea = Object.freeze({ None: 0, Destroy: 1, DestroyNoSee: 2 });

/** MarkSpellAndObject flags, iwd2 (GameScript.h:40–46). */
export const MSO = Object.freeze({
	IGNORE_SEE: 1,
	IGNORE_INVALID: 2,
	RANDOM_SPELL: 4,
	IGNORE_HAVE: 8,
	IGNORE_RANGE: 16,
	IGNORE_NULL: 32,
});

/** delta.ids modes, pst (GameScript.h:49–51). */
export const DM = Object.freeze({ LOWER: 1, RAISE: 2, SET: 3 });

/** AttackCore flags (GameScript.h:54–55). */
// HIDDEN_TARGET is a port addition (HIDDENTARGET-1), see attackCore.
export const AC = Object.freeze({ NO_SOUND: 1, RUNNING: 2, HIDDEN_TARGET: 4 });

/** SpellCore flags (GameScript.h:58–65). */
export const SC = Object.freeze({
	NO_DEAD: 1,
	RANGE_CHECK: 2,
	DEPLETE: 4,
	SETLEVEL: 8,
	INSTANT: 16,
	AURA_CHECK: 32,
	NOINTERRUPT: 64,
});

/** RunAwayFlags (GameScript.h:322–326). */
export const RunAway = Object.freeze({ LeaveArea: 1, NoInterrupt: 2, UsePoint: 4 });

/** CreateCreature flags (GameScript.h:272–281). */
export const CC = Object.freeze({
	OFFSET: 1,
	OBJECT: 2,
	OFFSCREEN: 3,
	MASK: 3,
	CHECK_IMPASSABLE: 4, // adjust position (searchmap)
	PLAY_ANIM: 8, // play animation
	STRING1: 16, // resref is in second string
	CHECK_OVERLAP: 32, // other actors
	COPY: 64, // copy appearance
	SCRIPTNAME: 128, // scriptname in 2nd string
});

/** BeginDialog flags (GameScript.h:284–297). BD_ITEM is passed by the override wrappers but BeginDialog never reads it. */
export const BD = Object.freeze({
	STRING0: 0,
	TARGET: 1,
	SOURCE: 2,
	RESERVED: 3,
	INTERACT: 4,
	LOCMASK: 7,
	TALKCOUNT: 8,
	SETDIALOG: 16,
	CHECKDIST: 32,
	OWN: 64,
	INTERRUPT: 128,
	NUMERIC: 256, // GameScript.h:295 — verified against upstream; its only use is commented out (Actions.cpp:2241)
	ITEM: 512,
	NOEMPTY: 1024,
});
