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
export const TRIGGER_JOINS = 0x4; // Scriptable.h:120
export const TRIGGER_DIED = 0x4a; // Scriptable.h:150 — Died(O:Object*)

export const TRAVEL_PARTY = 0x4; // Scriptable.h:50, gather the whole party
export const TRAVEL_DEACTIVATED = 0x100; // TRAP_DEACTIVATED, Scriptable.h:56
export const TRAP_RESET = 0x2; // TRAP_RESET, Scriptable.h:49 — trap re-arms after firing
export const CS_PARTY_AI = 0x01; // Game.h:68
export const CS_HIDEGUI = 0x10; // CS_HIDEGUI, Game.h:73 — HideGUI/UnhideGUI controlStatus bit

/** Animation stances (CharAnimations.h) — model-only mirror. Our sim has no
 * stance animation machine (scriptable.js); hosts may consume the field. */
export const ANI = Object.freeze({
	DIE: 5, // CharAnimations.h:36 IE_ANI_DIE
	READY: 7, // CharAnimations.h:38 IE_ANI_READY
	GET_UP: 17, // CharAnimations.h:49 IE_ANI_GET_UP
});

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
export const IF_USEEXIT = 0x1000; // Scriptable.h:74 — using an exit, blocks map eviction
export const IF_INTRAP = 0x20; // Scriptable.h:75 — actor currently in a trap (sim private bit)

// InfoPoint region flags (Scriptable.h:54–58) — ARE data values.
export const TRAP_NPC = 64; // Scriptable.h:54 — "trap set off by NPC"
export const TRAP_USEPOINT = 1024; // Scriptable.h:58 — override usage point

// State bits used by the scheduler (ie_stats.h); full STATE_* table comes
// with the effects/actor port.
export const STATE_SLEEP = 0x00000001; // ie_stats.h:86 — auto-hit by PerformAttack (Actor.cpp:7568)
export const STATE_STUNNED = 0x00000008; // ie_stats.h:89

// trigger_targetunreachable (Core/Scriptable/Scriptable.h:142), fired by
// SpellCore (GSUtils.cpp:2313) and AttackCore (GSUtils.cpp:1528) when the
// action's target turns invisible/dead/unreachable — the scriptable then
// "notices" via its own scripts (TriggerUnreachableCondition etc.).
export const TRIGGER_TARGETUNREACHABLE = 0x26;
export const STATE_INVISIBLE = 0x00000010; // ie_stats.h:90 — the invisibility bit IsInvisibleTo checks (Actor.cpp:11507, CFGCache.stateInvisible = STATE_INVISIBLE, Actor.cpp:1670)
export const STATE_HELPLESS = 0x00000020; // ie_stats.h:92 — no scripts while set
export const STATE_CHARMED = 0x00002000; // ie_stats.h:101 — charmed actors throttle script evaluation (Scriptable.cpp:252–254)
export const STATE_FROZEN = 0x00000040; // ie_stats.h:93
export const STATE_PETRIFIED = 0x00000080; // ie_stats.h:94
/** Stunned|Frozen|Petrified — "not animated", Actor::Immobile consults it
 * (ie_stats.h:132, Actor.cpp:6662–6678). */
export const STATE_STILL = 0x000000c8;
export const STATE_INVIS2 = 0x00400000; // ie_stats.h:116 — the second invisibility stack, IsInvisibleTo's flags&2 half (Actor.cpp:11508)

/** Feeble/helpless/sleep/stunned/dead/deactivated — cannot move (ie_stats.h:137). */
export const STATE_CANTMOVE = 0x180fe9;

/** CANTSEE|STUNNED|MINDLESS minus CHARMED|FEEBLE — can't speak Verbal
 * constants (ie_stats.h:140, gate in Actor.cpp:3584). Derived once here;
 * the full STATE_* bit table still rides the effects port. */
export const STATE_CANTLISTEN = 0x80080fef;

/** IE_MC_FLAGS bit — "exportable" (hireable follower, not a real party
 * member); excluded from banter partner scans (ie_stats.h:188,
 * Game.cpp:2527). */
export const MC_EXPORTABLE = 0x0800;

/** IE_MC_FLAGS bit — "creature is subject to alternative melee damage
 * (BG2)", overlaps with MC_PLOT_CRITICAL (ie_stats.h:191). Gates the
 * AltDice damage-dice swap in the hit path (Actor.cpp:7551–7555). */
export const MC_LARGE_CREATURE = 0x2000;
export const MC_FALLEN_PALADIN = 0x0200; // ie_stats.h:186
export const MC_FALLEN_RANGER = 0x0400; // ie_stats.h:187
export const MC_LIMBO_CREATURE = 0x4000; // ie_stats.h:192 — limbo creature, blocks map eviction
export const MC_BEENINPARTY = 0x8000; // Actions.cpp:3737–3738
export const MC_NO_TALK = 0x80000; // ie_stats.h:198, Actor.cpp:4103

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

// Trigger ids the thieving port emits (Scriptable.h:150–167). Containers are
// not Scriptables in our model, so triggers ride as events on the law
// results and the host feeds them to the area script (deviation documented
// in thieving.js). Values verbatim; trigger_entered collides with
// trigger_gender (0x4c) — same int, different receiver, as in GemRB.
export const TRIGGER_ATTACKEDBY = 0x2; // Scriptable.h:118 trigger_attackedby (charm break)
export const TRIGGER_TURNEDBY = 0x8; // Scriptable.h:124 trigger_turnedby (turn undead)
export const TRIGGER_ENTERED = 0x4c; // Scriptable.h:152 trigger_entered
export const TRIGGER_OPENED = 0x52; // Scriptable.h:154
export const TRIGGER_CLOSED = 0x53; // Scriptable.h:155
export const TRIGGER_DETECTED = 0x54; // Scriptable.h:156
export const TRIGGER_RESET = 0x55; // Scriptable.h:157
export const TRIGGER_DISARMED = 0x56; // Scriptable.h:158
export const TRIGGER_UNLOCKED = 0x57; // Scriptable.h:159
export const TRIGGER_PICKPOCKET_FAILED = 0x5d; // Scriptable.h:162 trigger_pickpocketfailed
export const TRIGGER_DISARM_FAILED = 0x5f; // Scriptable.h:164 trigger_disarmfailed
export const TRIGGER_PICKLOCK_FAILED = 0x60; // Scriptable.h:165 trigger_picklockfailed
export const TRIGGER_CLICKED = 0x70; // Scriptable.h:165 trigger_clicked
export const TRIGGER_TRAP_TRIGGERED = 0x87; // Scriptable.h:167 (bg2)
export const TRIGGER_HARMLESS_OPENED = 0x9d; // Scriptable.h:173 trigger_harmlessopened
export const TRIGGER_HARMLESS_CLOSED = 0x9e; // Scriptable.h:174 trigger_harmlessclosed
export const TRIGGER_FAILEDTOOPEN = 0xaf; // Scriptable.h:182 trigger_failedtoopen (pst)

// XP bonus rows of XPBONUS.2DA, positional (Scriptable.h:98–101).
// XP_PICKPOCKET is a gemrb extension — absent from the BG2 demo table, which
// is exactly why pickpocket XP resolves to 0 there (GameData.cpp:1019–1037).
export const XP_LOCKPICK = 0;
export const XP_DISARM = 1;
export const XP_LEARNSPELL = 2;
export const XP_PICKPOCKET = 3;

/** Enemy-Ally values (ie_stats.h:20–40, EA.IDS). */
export const EA = {
	INANIMATE: 1,
	PC: 2,
	FAMILIAR: 3, // ie_stats.h:22 — IsInExtendedParty EA ceiling
	ALLY: 4,
	CHARMED: 6,
	CONTROLLABLE: 15, // ie_stats.h:27 — EA ceiling for the EF_ACTION refresh (op 144)
	GOODBUTRED: 28,
	GOODCUTOFF: 30,
	NEUTRAL: 128,
	EVILCUTOFF: 200,
	CHARMEDPC: 254, // ie_stats.h:40 — EVILBYCHARM in the original; a charmed PC
	ENEMY: 255,
};
export const EA_EVILCUTOFF = EA.EVILCUTOFF;

/** Action-bar button ids (PCStatStruct.h:29–35) — IE_DISABLEDBUTTON bits. */
export const ACT_STEALTH = 0; // :29 — HideFailed / fallen ranger
export const ACT_CAST = 2; // :31 — fallen paladin/ranger
export const ACT_TURN = 6; // :35 — fallen paladin

/** GENERAL.IDS race-general values (ie_stats.h:44/47) — the turning gate. */
export const GEN_HUMANOID = 1;
export const GEN_UNDEAD = 4; // ie_stats.h:47 — turnable undead

/** ALIGNMENT good/evil band (ie_stats.h:66/68) — GetHappiness row selector. */
export const AL_GE_MASK = 3;
export const AL_GE_NEUTRAL = 2;

/** Weather bits (Game.h:78–97) — the ChangeWeather opcode (op 320). */
export const WB_NORMAL = 0;
export const WB_RAIN = 1;
export const WB_SNOW = 2;
export const WB_FOG = 3;
export const WB_TYPEMASK = 3;
export const WB_HASWEATHER = 0x200;

// Feedback channels (Interface.h:243–252). `HasFeedback(type) =
// FeedbackLevel & type` (Interface.cpp:3040–3042); FeedbackLevel defaults to
// 0 (Interface.h:697) so a headless engine suppresses every
// DisplayMsgAtLocation message — GemRB exposes "Effect Text Level" as a GUI
// option (Actor.cpp:1571–1575). We mirror the engine default on the world
// (`world.feedbackLevel`) and let the host raise it; deviation: the web host
// turns on FT_ACTIONS|FT_MISC so thieving feedback reaches the log.
export const FT_TOHIT = 1; // Interface.h:244
export const FT_COMBAT = 2; // Interface.h:245
export const FT_ACTIONS = 4; // Interface.h:246
export const FT_STATES = 8; // Interface.h:247
export const FT_SELECTION = 16; // Interface.h:248
export const FT_MISC = 32; // Interface.h:249
export const FT_CASTING = 64; // Interface.h:250
export const FT_ANY = 0xffff; // Interface.h:252

/** Scriptable types — Scriptable.h:106–114 `ST_*` verbatim. Round 69
 *  corrected an earlier invented table; ST_ACTOR really is 0, and upstream
 *  defaults an unset member to ST_ACTOR (Scriptable.h:261). ST_ANY is the
 *  wildcard used by GetTarget (Targets.cpp:31), not a stored type. */
export const TYPE = Object.freeze({
	ACTOR: 0, // ST_ACTOR
	PROXIMITY: 1, // ST_PROXIMITY
	TRIGGER: 2, // ST_TRIGGER
	TRAVEL: 3, // ST_TRAVEL
	DOOR: 4, // ST_DOOR
	CONTAINER: 5, // ST_CONTAINER
	AREA: 6, // ST_AREA
	GLOBAL: 7, // ST_GLOBAL — Game (Game.cpp:70 : Scriptable(ST_GLOBAL))
	ANY: 8, // ST_ANY
});
