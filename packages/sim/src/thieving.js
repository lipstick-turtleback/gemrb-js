// Thieving laws port: lockpick / bash / detect / disarm / open-container /
// pickpocket on containers, plus the table math they lean on (STRMOD,
// STRMODEX, XPBONUS, STRINGS.2DA, SLOTTYPE.2DA).
//
// Oracle bodies (GemRB, GPL-2.0-or-later — behavioral port, cites inline):
//   core/Scriptable/Highlightable.cpp:53   TriggerTrap
//   core/Scriptable/Highlightable.cpp:81   TryUnlock (key check)
//   core/Scriptable/Highlightable.cpp:134  TryBashLock
//   core/Scriptable/Highlightable.cpp:171  TryPickLock
//   core/Scriptable/Highlightable.cpp:215  DetectTrap
//   core/Scriptable/Highlightable.cpp:259  SetTrapDetected
//   core/Scriptable/Highlightable.cpp:270  TryDisarm
//   core/Scriptable/Container.cpp:133–145  Container::TryPickLock/TryBashLock
//   core/Scriptable/Container.cpp:168      Container::TryUnlock
//   core/Scriptable/Container.cpp:174      CanDetectTrap
//   core/Scriptable/Container.h:44         TrapResets()
//   core/GameScript/Actions.cpp:4647–4790  PickPockets action
//   core/GameScript/Actions.cpp:5820–5862  UseContainer action
//   core/Scriptable/Actor.cpp:10866        LuckyRoll
//   core/Interface.cpp:140                 ReadAbilityTable
//   core/Interface.cpp:3955                GetStrengthBonus
//   core/GameData.cpp:1019                 GetXPBonus
//   core/Game.cpp:1228                     ShareXP
//   core/Inventory.cpp:2094–2118           FindStealableItem
//
// Deviations, stated here and in docs/engine/specs/thieving.md:
// 1. Containers are plain model objects, not Scriptables: GemRB's
//    AddTrigger/ImmediateEvent on the container are returned as `triggers`
//    on the result so the host can feed the area script (script execution
//    of container reactions is not ported); state mutations we DO apply to
//    the model (trapped/trapDetected/CONT_LOCKED/victim gold).
// 2. RULES_3ED (IWD2) branches never exist in BG2 and are not ported — the
//    non-3ED path is the whole law here.
// 3. FeedbackLevel (Interface.h:697, default 0 → every FT_*-gated message
//    suppressed; only Actor.cpp:1575 sets it from "Effect Text Level") is
//    mirrored as ctx.feedback; DisplayMsgAtLocation's `HasFeedback(type)`
//    gate (Interface.cpp:3040–3042) is applied inside the laws.
// 4. No audio/overhead-GUI here: sounds ride as {kind:"sound"} events;
//    messages as {kind:"display"} with the resolved numeric strref (HCStrings
//    → STRINGS.2DA positional, DisplayMessage.cpp:45–75).
// 5. No PC inventory yet: stolen item/gold are returned as events for the
//    host; victim-side removal/gold mutation is applied.
// 6. Actor stats come from an explicit seam, not CRE bytes (CRE skill bytes
//    are legacy ×10 scale, u8-wide — see spec); actor.thieving is the port.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	DS_AREA,
	DS_CONSOLE,
	DS_SPEECH,
	EA_EVILCUTOFF,
	FT_ANY,
	FT_MISC,
	TRIGGER_DETECTED,
	TRIGGER_DISARM_FAILED,
	TRIGGER_DISARMED,
	TRIGGER_ENTERED,
	TRIGGER_OPENED,
	TRIGGER_PICKLOCK_FAILED,
	TRIGGER_PICKPOCKET_FAILED,
	TRIGGER_RESET,
	TRIGGER_TRAP_TRIGGERED,
	TRIGGER_UNLOCKED,
	XP_DISARM,
	XP_LOCKPICK,
	XP_PICKPOCKET,
} from "./constants.js";
import { CONT_LOCKED, CONT_RESET } from "./containers.js";

/** HCStrings constant indices (includes/strrefs.h; enum begins at 0 on line 22). */
export const HC = Object.freeze({
	DoorLocked: 2,
	ContLocked: 4,
	DoorNotPickable: 67,
	ContNotpickable: 68,
	LockpickDone: 71,
	LockpickFailed: 72,
	PickpocketDone: 79,
	PickpocketNone: 80,
	PickpocketFail: 81,
	PickpocketEvil: 82,
	DisarmDone: 86,
	DisarmFail: 87,
	DoorBashDone: 88,
	DoorBashFail: 89,
	ContBashDone: 90,
	ContBashFail: 91,
	InventoryFull: 110,
	PickpocketInventoryFull: 185,
	TrapFound: 189,
});

/** LuckyRoll flags (Actor.h:45–47; LR_CRITICAL is the default, Actor.h:1035). */
export const LR_CRITICAL = 1;
export const LR_DAMAGELUCK = 2;
export const LR_NEGATIVE = 4;

// Item inventory flags needed by FindStealableItem (Inventory.h:73/82/90);
// stealable iff (flags & ITM_STEALING) === IE_INV_ITEM_MOVABLE
// (Inventory.cpp:2093–2118, `#define ITM_STEALING 0x442`).
export const IE_INV_ITEM_UNSTEALABLE = 2;
export const IE_INV_ITEM_EQUIPPED = 0x40;
export const IE_INV_ITEM_MOVABLE = 0x400;
export const ITM_STEALING = 0x442;

/** IW_NO_EQUIPPED — CRE "equipped slot" sentinel (Inventory.h:62). */
export const IW_NO_EQUIPPED = 1000;

/** Slottype row indices by effect (SLOT_EFFECT_FIST/LEFT, Interface.h:218–227);
 * resolved from BG2 SLOTTYPE.2DA at load (see loadThievingTables). */
export const SLOT_EFFECT_FIST = 2;
export const SLOT_EFFECT_LEFT = 6;
export const SLOT_EFFECT_MELEE = 4;

// ── stat seam ────────────────────────────────────────────────────────────
// GemRB reads IE_LOCKPICKING/IE_TRAPS/IE_PICKPOCKET/IE_LUCK from the actor's
// stat block, seeded from CRE skills only on 3E rules
// (Actor.cpp:3131–3140, :10397). BG2 CREs store legacy ×10 u8 skill bytes
// (IDRYAD skills[2]=95 → lore 9.5) which the engine does not use, so the
// port carries explicit stats on actor.thieving (host-set for PCs, 0 for
// everyone else — monsters fail thieving checks, exactly as in GemRB where
// their skills are unset/0).
export function thievingOf(actor) {
	return actor?.thieving ?? { lockpicking: 0, traps: 0, pickpocket: 0, luck: 0 };
}

/** GemRB IE_STR/IE_STREXTRA (bash bonus); CRE bytes are the model truth. */
function strengthOf(actor) {
	return [
		actor?.strength ?? actor?.cre?.strength ?? 0,
		actor?.strengthExtra ?? actor?.cre?.strengthExtra ?? 0,
	];
}

/** GemRB GetXPLevel(1) — XP-worth level; class vs XP level distinction deferred. */
function xpLevelOf(actor) {
	return actor?.level ?? actor?.cre?.level ?? 1;
}

function eaOf(actor) {
	return actor?.ea ?? actor?.cre?.ea ?? 0;
}

function goldOf(actor) {
	return actor?.gold ?? actor?.cre?.gold ?? 0;
}

/** GemRB actor->GetGlobalID() — model id seam (containers carry globalId). */
function actorId(actor) {
	return actor?.globalId ?? actor?.id ?? 0;
}

// ── table math ───────────────────────────────────────────────────────────

/**
 * ReadAbilityTable port (Interface.cpp:140–162): flatten a 2DA to one
 * column-major array `out[rows*column + row]`. The "fix hack" at :148–152:
 * if the first row name is not "0", its integer value `fix` is a header
 * count — the first `fix` entries of each column take the first row's value,
 * and the remaining file rows load from index `fix` on.
 * @param {object} table parsed 2DA ({rowNames, rows})
 * @param {number} rows row count to materialize (e.g. MaximumAbility+1)
 */
export function readAbilityTable(table, rows) {
	const file = [...table.rows.values()]; // file order (Map insertion order)
	const columns = table.columns.length;
	const out = new Array(columns * rows).fill(0);
	const fix =
		file.length > 0 && (table.rowNames[0]?.[0] ?? "0") !== "0"
			? Number.parseInt(table.rowNames[0], 10) || 0
			: 0;
	for (let j = 0; j < columns; j++) {
		for (let i = 0; i < fix && i < rows; i++) {
			out[rows * j + i] = Number.parseInt(file[0]?.[j] ?? "0", 10) || 0; // Interface.cpp:149
		}
		for (let i = 0; i + fix < rows; i++) {
			out[rows * j + i + fix] = Number.parseInt(file[i]?.[j] ?? "0", 10) || 0; // :153
		}
	}
	return out;
}

/**
 * GetStrengthBonus port (Interface.cpp:3955–3970). `column` 0..3
 * (TO_HIT, DAMAGE, BEND_BARS_LIFT_GATES, WEIGHT_ALLOWANCE); out-of-range →
 * -9999. value clamped [0, MaximumAbility]; value===18 (non-3ED) adds
 * strmodex[column*101 + clamp(ex,0,100)]; returns
 * strmod[column*(max+1)+value] + bonus.
 */
export function strengthBonus(tables, column, value, ex) {
	if (column < 0 || column > 3) return -9999; // Interface.cpp:3957
	const max = tables.maximumAbility;
	const val = Math.max(0, Math.min(value, max)); // :3959 Clamp
	let bonus = 0;
	if (val === 18) {
		const exClamped = Math.max(0, Math.min(ex, 100));
		bonus = (tables.strmodex ?? [])[column * 101 + exClamped] ?? 0; // :3962–3965
	}
	return (tables.strmod[column * (max + 1) + val] ?? 0) + bonus; // :3967
}

/**
 * GetXPBonus port (GameData.cpp:1019–1037): rows of XPBONUS.2DA by
 * positional row index (bonusType enum, Scriptable.h:98–101); level clamped
 * to the column count; a missing row/column → 0 (XP_PICKPOCKET is exactly
 * such a missing row in the BG2 demo). A missing table makes every bonus 0
 * (the static `ignore` at :1022–1025).
 */
export function xpBonus(tables, bonusType, level) {
	const rows = tables.xpbonus;
	if (!rows) return 0;
	const columns = rows[0]?.length ?? 0;
	const lvl = Math.min(level, columns); // GameData.cpp:1030
	if (lvl < 1) return 0;
	return rows[bonusType]?.[lvl - 1] ?? 0; // QueryFieldSigned(row, level-1)
}

/**
 * ShareXP port (Game.cpp:1228–1248): with SX_DIVIDE the pool is split
 * equally among living party; a share below 1 is never granted. The XP
 * ledger is deferred (host decides what to do with the event).
 */
export function shareXp(xp, partySize, divide = true) {
	const individual = divide ? Math.trunc(xp / (partySize || 1)) : xp; // Game.cpp:1236
	if (individual < 1) return { xp, individual: 0 };
	return { xp, individual };
}

/**
 * LuckyRoll port (Actor.cpp:10866–10917). Per-die raw roll counted for
 * miss/hit BEFORE the luck clamp (:10884–10891 — misses/hits are raw),
 * each die clamped to [1, size]; tail :10908–10917: all-raw-rolls → 1,
 * all-max → size*dice, result+add ≥ size*dice → size*dice−1 (LR_CRITICAL
 * only). LR_DAMAGELUCK/opponent-luck omitted: no combat luck here (deviation).
 */
export function luckyRoll(rng, { dice, size, add = 0, luck = 0, flags = LR_CRITICAL }) {
	if (flags & LR_NEGATIVE) luck = -luck; // Actor.cpp:10871
	if (dice < 1 || size < 1) return Math.max(1, add + luck); // :10875–10877 "(add+luck>1?add+luck:1)"
	let result = 0;
	let misses = 0;
	let hits = 0;
	for (let i = 0; i < dice; i++) {
		let roll = 1 + Math.floor(rng() * size); // RAND(1, size)
		if (roll === 1)
			misses++; // counted from the raw roll, :10884–10885
		else if (roll === size) hits++;
		roll += luck; // :10887–10888 then clamp [1,size]
		if (roll > size) roll = size;
		else if (roll < 1) roll = 1;
		result += roll;
	}
	const critical = flags & LR_CRITICAL; // :10908–10917 verbatim tail
	if (critical && dice === misses) return 1;
	if (critical && dice === hits) return size * dice;
	if (critical && result + add >= size * dice) return size * dice - 1;
	return result + add;
}

// ── HCStrings → strref ───────────────────────────────────────────────────

/**
 * HCStrings → numeric strref, positional (DisplayMessage.cpp:45–75 loads
 * "STRINGS.2DA" with QueryFieldSigned(ROW, 0) by enum index; :113–121
 * GetStringReference falls back to the raw number).
 */
export function makeStringsResolver(parsedTable) {
	if (!parsedTable) return (hc) => hc;
	const rows = [...parsedTable.rows.values()];
	return (hc) => {
		const v = Number.parseInt(rows[hc]?.[0] ?? "", 10);
		return Number.isNaN(v) ? hc : v; // GetStringReference fallback
	};
}

// ── container laws ──────────────────────────────────────────────────────

function scriptName(container) {
	return (container.script ?? "").toLowerCase(); // GemRB Scripts[0]->GetName()
}

function hasScript(container) {
	return Boolean(container.script);
	// ARE containers carry no EnterWav (AREImporter never sets it), so
	// Highlightable.cpp:58's `!Scripts[0] && EnterWav.IsEmpty()` reduces to
	// the script test alone for containers.
}

/**
 * TriggerTrap port (Highlightable.cpp:53–79). No trap → false; no script →
 * false. TrapResets (CONT_RESET, Container.h:44) → trigger_reset on the
 * container itself and keep Trapped; else (BG2, script ≠ "muck") the trap
 * is spent (`Trapped = false`). entered+traptriggered are added last, in
 * that order (:75–77, "so LastTrigger points to the trap triggerer").
 */
export function triggerTrap(container, actorId) {
	if (!container.trapped) return { triggered: false, triggers: [] }; // :54
	if (!hasScript(container)) return { triggered: false, triggers: [] }; // :57
	const triggers = [];
	if (container.flags & CONT_RESET) {
		triggers.push({ id: TRIGGER_RESET, param: container.globalId }); // :67
	} else if (scriptName(container) !== "muck") {
		container.trapped = 0; // :68–69
	}
	triggers.push({ id: TRIGGER_ENTERED, param: actorId }); // :76
	triggers.push({ id: TRIGGER_TRAP_TRIGGERED, param: actorId }); // :77
	return { triggered: true, triggers };
}

/** CanDetectTrap port (Container.cpp:174–177, BG2 branch). */
export function canDetectTrap(container) {
	return Boolean(container.trapped) && container.trapDetectionDifficulty !== 0;
}

/**
 * SetTrapDetected port (Highlightable.cpp:259–266): no-op when unchanged;
 * on 1 → found-secret sound + autopause (audio mocked; message law: none).
 */
function setTrapDetected(container, events) {
	if (container.trapDetected) return; // :260
	container.trapDetected = 1; // :261
	events.push({ kind: "sound", name: "DS_FOUNDSECRET" }); // :263
	events.push({ kind: "autopause", reason: "trap" }); // :264
}

/**
 * DetectTrap port (Highlightable.cpp:215–239). skill 256 = "sure" (bypasses
 * the ≥100 clamp); BG2 check = skill/2 + Roll(1, skill/2, 0) (Interface::Roll
 * returns the addend when dice/sides < 1, Interface.cpp:2250–2256, so skill
 * 0/1 contributes 0); success is STRICT `>` (trap DC 0 is undetectable —
 * parity with CanDetectTrap's ≠0 gate anyway).
 */
export function detectTrap(container, { skill, actorId, rng, feedback, strings }) {
	const triggers = [];
	const events = [];
	if (!canDetectTrap(container)) return { detected: false, triggers, events }; // :216
	if (container.trapDetected) return { detected: false, triggers, events }; // :217
	if (!hasScript(container)) return { detected: false, triggers, events }; // :218
	if (skill >= 100 && skill !== 256) skill = 100; // :219
	const half = Math.floor(skill / 2);
	const check = half + (half < 1 ? 0 : 1 + Math.floor(rng() * half)); // :230
	if (check > container.trapDetectionDifficulty) {
		setTrapDetected(container, events); // :232
		triggers.push({ id: TRIGGER_DETECTED, param: actorId }); // :233
		if (feedback & FT_ANY) {
			events.push({
				kind: "display",
				strref: strings(HC.TrapFound),
				color: "WHITE",
				flags: DS_CONSOLE | DS_AREA, // DisplayMsgAtLocation → console + overhead
			}); // :234
		}
		return { detected: true, triggers, events };
	}
	return { detected: false, triggers, events };
}

/**
 * TryDisarm port (Highlightable.cpp:270–316, BG2 path). VOID law: refuses
 * silently when not trapped or not detected. skill=IE_TRAPS;
 * roll=Roll(1,skill/2,0); skill/=2; check=skill+roll > TrapRemovalDiff
 * STRICT. Fail: disarmfailed trigger, DisarmFail message, then the trap
 * springs — TriggerTrap with the already-halved skill (:315; the param is
 * ignored by TriggerTrap anyway).
 */
export function tryDisarm(container, { actor, rng, tables, feedback, strings, partySize = 1 }) {
	const triggers = [];
	const events = [];
	if (!container.trapped || !container.trapDetected)
		return { ok: false, refused: true, triggers, events }; // :271
	let skill = thievingOf(actor).traps; // :273
	const half = Math.floor(skill / 2);
	const roll = half < 1 ? 0 : 1 + Math.floor(rng() * half); // :290
	skill = half; // :291
	const check = skill + roll; // :295 (bonus 0, non-3ED)
	if (check > container.trapRemovalDifficulty) {
		triggers.push({ id: TRIGGER_DISARMED, param: actorId(actor) }); // :296–298
		container.trapped = 0; // :298
		if (feedback & FT_ANY) {
			events.push({
				kind: "display",
				strref: strings(HC.DisarmDone),
				color: "XPCHANGE",
				flags: DS_CONSOLE | DS_AREA,
			}); // :305
		}
		const xp = xpBonus(tables, XP_DISARM, xpLevelOf(actor)); // :306
		const share = shareXp(xp, partySize); // :307–308
		if (share.individual) events.push({ kind: "xp", ...share });
		events.push({ kind: "ui", action: "reset-target-mode" }); // :309
		events.push({ kind: "sound", name: "DS_DISARMED" }); // :310
		return { ok: true, triggers, events };
	}
	triggers.push({ id: TRIGGER_DISARM_FAILED, param: actorId(actor) }); // :312
	if (feedback & FT_ANY) {
		events.push({
			kind: "display",
			strref: strings(HC.DisarmFail),
			color: "XPCHANGE",
			flags: DS_CONSOLE | DS_AREA,
		}); // :317
	}
	triggers.push(...triggerTrap(container, actorId(actor)).triggers); // :318
	return { ok: false, triggers, events };
}

/**
 * TryPickLock port — Container::TryPickLock wrapper (Container.cpp:133–137:
 * difficulty = LockDifficulty, customFailStr = the ARE OpenFail text,
 * failStr = CONT_NOTPICKABLE) around Highlightable::TryPickLock
 * (:171–213). Difficulty 100 fails FIRST, before the stat check; a real
 * ARE OpenFail strref shows that custom string ungated via
 * DisplayStringName (SPEECH; SOUND — audio mocked, :173–175). Success is on
 * EQUAL (`stat < difficulty` fails, :195); failure plays the pickfail sound
 * (:200) and no XP is ever granted. Success: message, sound, unlocked
 * trigger, ResetTargetMode, XP_LOCKPICK share (:203–212). SetContainerLocked
 * (Container.cpp:83–88) clears the CONT_LOCKED bit (called by the
 * Container wrapper after success).
 */
export function tryPickLock(container, { actor, tables, feedback, strings, partySize = 1 }) {
	const difficulty = container.lockDifficulty ?? 0;
	const triggers = [];
	const events = [];
	if (difficulty === 100) {
		const custom = container.openFailureText;
		if (custom && custom !== -1) {
			events.push({
				kind: "display",
				strref: custom,
				color: "XPCHANGE",
				flags: DS_CONSOLE | DS_SPEECH, // SOUND|SPEECH (:174), audio mocked
			});
		} else if (feedback & FT_ANY) {
			events.push({
				kind: "display",
				strref: strings(HC.ContNotpickable),
				color: "XPCHANGE",
				flags: DS_CONSOLE | DS_AREA,
			});
		}
		return { ok: false, triggers, events };
	}
	const stat = thievingOf(actor).lockpicking; // :183
	if (stat < difficulty) {
		if (feedback & FT_ANY) {
			events.push({
				kind: "display",
				strref: strings(HC.LockpickFailed),
				color: "XPCHANGE",
				flags: DS_CONSOLE | DS_AREA,
			}); // :196
		}
		triggers.push({ id: TRIGGER_PICKLOCK_FAILED, param: actorId(actor) }); // :197
		events.push({ kind: "sound", name: "DS_PICKFAIL" }); // :198
		return { ok: false, triggers, events };
	}
	events.push({ kind: "ui", action: "reset-target-mode" }); // :203
	if (feedback & FT_ANY) {
		events.push({
			kind: "display",
			strref: strings(HC.LockpickDone),
			color: "XPCHANGE",
			flags: DS_CONSOLE | DS_AREA,
		}); // :204
	}
	events.push({ kind: "sound", name: "DS_PICKLOCK" }); // :205
	triggers.push({ id: TRIGGER_UNLOCKED, param: actorId(actor) }); // :206
	const xp = xpBonus(tables, XP_LOCKPICK, xpLevelOf(actor)); // :210
	const share = shareXp(xp, partySize); // :211–212 (Game.cpp:1228–1248)
	if (share.individual) events.push({ kind: "xp", ...share });
	container.flags &= ~CONT_LOCKED; // SetContainerLocked(false), Container.cpp:83–88
	return { ok: true, triggers, events };
}

/**
 * TryBashLock port — Container::TryBashLock wrapper (Container.cpp:140–145:
 * failStr = CONT_BASH_FAIL; CONT_BASH_DONE shown only by the wrapper after
 * success; no XP, no sound ever) around Highlightable::TryBashLock
 * (:134–167, BG2 path): bonus = GetStrengthBonus(2 /* BEND_BARS_LIFT_GATES *\/,
 * STR, STREXTRA); roll = LuckyRoll(1, 10, bonus, 0 /* no LR flags *\/);
 * fail iff `roll < lockDifficulty || lockDifficulty === 100` (:155 — a
 * difficulty-100 lock is bash-proof no matter the roll). Success:
 * trigger_unlocked + ResetTargetMode. FaceTarget is a visual, skipped.
 */
export function tryBashLock(container, { actor, rng, tables, feedback, strings }) {
	const difficulty = container.lockDifficulty ?? 0;
	const triggers = [];
	const events = [];
	const [str, strEx] = strengthOf(actor); // :146–147
	const bonus = strengthBonus(tables, 2, str, strEx); // Interface.cpp:3955
	const roll = luckyRoll(rng, { dice: 1, size: 10, add: bonus, luck: 0, flags: 0 }); // :149
	if (roll < difficulty || difficulty === 100) {
		if (feedback & FT_ANY) {
			events.push({
				kind: "display",
				strref: strings(HC.ContBashFail),
				color: "XPCHANGE",
				flags: DS_CONSOLE | DS_AREA,
			}); // :155–156
		}
		return { ok: false, triggers, events };
	}
	triggers.push({ id: TRIGGER_UNLOCKED, param: actorId(actor) }); // :160–161
	events.push({ kind: "ui", action: "reset-target-mode" }); // :163
	if (feedback & FT_ANY) {
		// Container::TryBashLock success message (Container.cpp:143) — the
		// Highlightable body itself is silent on bash success.
		events.push({
			kind: "display",
			strref: strings(HC.ContBashDone),
			color: "XPCHANGE",
			flags: DS_CONSOLE | DS_AREA,
		});
	}
	container.flags &= ~CONT_LOCKED;
	return { ok: true, triggers, events };
}

/**
 * Key check — Highlightable::TryUnlock port (:81–110) through
 * Container::TryUnlock (Container.cpp:168–172). Not-locked containers return
 * TRUE *before* the key check (:169 — GemRB quirk, kept). Empty KeyResRef →
 * false. A party member holding the key unlocks; BG2 never consumes the key
 * (removeKey=false path, :104–109 omitted).
 */
export function tryUnlockKey(container, actor, party = []) {
	if (!(container.flags & CONT_LOCKED)) return true; // Container.cpp:169
	const key = (container.keyResRef ?? "").toLowerCase();
	if (!key) return false; // Highlightable.cpp:82
	const holders = actor?.party ? actor.party : [actor, ...party]; // :87
	for (const h of holders) {
		if (!h) continue;
		for (const it of itemsOf(h)) {
			if ((it?.resRef ?? "").toLowerCase() === key) return true; // :90–95 HasItemCore
		}
	}
	return false;
}

/** Item list seam: model actors keep items on .items (host-owned inventory). */
function itemsOf(actor) {
	return actor?.items ?? [];
}

/** trigger_harmlessopened value (Scriptable.h:173, "pst" — GemRB uses the
 * same trigger for untrapped containers in all games). */
export const TRIGGER_HARMLESS_OPENED = 0x9d;

/**
 * OpenContainer port — the UseContainer action law (Actions.cpp:5820–5862,
 * the in-range branch): a locked container refuses and shows CONT_LOCKED at
 * FT_MISC (:5848–5850); unlocking happens silently through the key check
 * first (:5846). Unlocked (or just unlocked): trigger_opened when trapped,
 * harmless-opened otherwise (:5853–5857), then TriggerTrap(0) — traps can
 * spring on the very open (:5858). The host then opens its container window
 * (SetCurrentContainer :5859). Distance/walk handling lives in the host
 * (pendingAction walk-to, Actions.cpp:5820–5835 retries skipped).
 */
export function openContainer(container, { actor, feedback, strings }) {
	const triggers = [];
	const events = [];
	if (!(container.flags & CONT_LOCKED)) {
		// not-locked path of TryUnlock (Container.cpp:169)
	} else if (!tryUnlockKey(container, actor, [actor])) {
		if (feedback & FT_MISC) {
			events.push({
				kind: "display",
				strref: strings(HC.ContLocked),
				color: "XPCHANGE",
				flags: DS_CONSOLE | DS_AREA,
			}); // Actions.cpp:5848
		}
		return { ok: false, locked: true, triggers, events };
	}
	const id = actorId(actor);
	if (container.trapped) {
		triggers.push({ id: TRIGGER_OPENED, param: id }); // Actions.cpp:5854
	} else {
		triggers.push({ id: TRIGGER_HARMLESS_OPENED, param: id }); // :5856
	}
	triggers.push(...triggerTrap(container, id).triggers); // :5858
	return { ok: true, locked: false, triggers, events };
}

// ── pickpocket ───────────────────────────────────────────────────────────

/**
 * SLOTTYPE.2DA → per-slot facts (Inventory.cpp:1080–1110 loader): rows are
 * addressed by ROW NAME (atoi), not file index; `slotFlags` (col 5) says
 * whether the slot exists for the game, `slotEffect` (col 4 = EFFECT; BG2
 * header SLOTTYPE,ID,RESREF,TOOLTIP,EFFECT,FLAGS,SAVEORDER — verified on the
 * demo disc) names fist / shield-left / melee rows. GemRB derives
 * SLOT_FIST/SLOT_LEFT/SLOT_MELEE from these effect rows (last MELEE row wins
 * SLOT_MELEE; BG2 demo: fist=10, left=9, melee rows 35–38 → SLOT_MELEE=38).
 */
export function deriveSlotLayout(parsedTable) {
	const slotFlags = [];
	const slotEffect = [];
	let fist = -1;
	let left = -1;
	let melee = -1;
	for (const [name, cols] of parsedTable.rows) {
		const idx = Number.parseInt(name, 10);
		if (Number.isNaN(idx)) continue;
		slotFlags[idx] = Number.parseInt(cols[5] ?? "0", 10) || 0; // FLAGS
		const eff = Number.parseInt(cols[4] ?? "0", 10) || 0; // EFFECT (Interface.h:218–227)
		slotEffect[idx] = eff;
		if (eff === SLOT_EFFECT_FIST) fist = idx;
		else if (eff === SLOT_EFFECT_LEFT) left = idx;
		else if (eff === SLOT_EFFECT_MELEE) melee = idx; // last wins, as in GemRB
	}
	return { slotFlags, slotEffect, fist, left, melee };
}

/**
 * BG2 GetShieldSlot / GetEquippedSlot seam (Inventory.cpp:1279–1309):
 * BG2 shield slot is SLOT_LEFT; unequipped CRE (eq word IW_NO_EQUIPPED or
 * absent) → SLOT_FIST, else the CRE "equipped slot" word indexes the melee
 * row band (GemRB returns Equipped + SLOT_MELEE — a GemRB-side offset quirk
 * preserved: 0-based weapon index lands past the 35..38 band; only
 * weapon-wielding monsters ever set it, none in the demo).
 */
export function equippedSlots(cre, layout) {
	const eq = cre?.itemSlots?.[38];
	const equipped =
		eq === undefined || eq === IW_NO_EQUIPPED || eq === 0xffff ? layout.fist : layout.melee + eq;
	return { equipped, shield: layout.left };
}

/**
 * FindStealableItem port (Inventory.cpp:2094–2118). Picks a RANDOM movable,
 * non-equipped, stealable slot from the walk `start → start±1 ±1 …`:
 * start = Roll(1, slotCount, -1); direction +1 when start is odd else -1;
 * skips slots that don't exist for the game (SLOTTYPE slotFlags bit 0), the
 * equipped and shield slots, and anything failing
 * `(flags & 0x442) === 0x400` (movable, not equipped, not unstealable).
 * Returns the inventory slot index or -1 ("nothing to steal").
 */
export function findStealableItem({ rng, items, slotFlags, slotCount, equippedSlot, shieldSlot }) {
	const count = slotCount ?? items?.length ?? 0;
	if (count < 1) return -1;
	const start = 1 + Math.floor(rng() * count) - 1; // Roll(1, slotcnt, -1) — Inventory.cpp:2103
	const inc = start & 1 ? 1 : -1; // :2104
	for (let i = 0; i < count; i++) {
		const slot = (((count - 1 + start + i * inc) % count) + count) % count; // :2106 (wrap kept, JS-safe)
		const item = items?.[slot];
		if (!item) continue; // :2107
		if (!(slotFlags[slot] & 1)) continue; // QuerySlotFlags — :2108
		if (slot === equippedSlot || slot === shieldSlot) continue; // QuerySlot==GetEquippedSlot/GetShieldSlot — :2111
		if ((item.flags & ITM_STEALING) !== IE_INV_ITEM_MOVABLE) continue; // :2114
		return slot;
	}
	return -1;
}

/**
 * PickPockets action port (Actions.cpp:4647–4790, BG2 non-3ED path).
 * GemRB's RandomNumValue is one u32 rolled per script tick
 * (GSUtils.cpp:65, GameScript.cpp:1874) reused for both the `&3` slot/no-slot
 * roll and the `% gold` amount — one draw here too (drawn from rng as a
 * u32; deviation: GemRB caches per-tick, we take per-call).
 * Laws kept verbatim:
 *  - EA > EA_EVILCUTOFF aborts *before any roll* (:4680–4684) — even if the
 *    player wanted to.
 *  - checkDC 50 unless SLTSTEAL.2DA (absent in the BG2 demo) (:4693–4699).
 *  - Victim IE_PICKPOCKET == 255 ("undroppable" sentinel) → skill = 0,
 *    guaranteed failure (BG2 "original engine has no random" comment, :4720).
 *  - else skill = ours - victim's + LuckyRoll(1, 100, 0); fail iff < 50 (:4725–4726).
 *  - Failure: victim becomes hostile (STEAL_IS_ATTACK "bg2 for sure",
 *    globals.h:88; :4734–4738 AttackedBy — the pickpocketfailed trigger
 *    path only exists on EE titles; deviation: no invisibility port).
 *  - Success: item slot may be -1 (only-gold roll when victim has gold),
 *    gold = (r % victim.gold) + 1; no money at all → PickpocketNone and
 *    NO XP (:4752–4758); PickpocketDone is gated on FT_MISC *live*, not the
 *    cached reportFailure (:4778); the PickedPocket verbal constant fires
 *    ungated (:4779); XP uses the VICTIM's XP level (:4781) — 0 in the
 *    demo since XPBONUS.2DA has no PICKPOCKET row.
 */
export function pickpocket({
	sender,
	victim,
	rng,
	tables,
	feedback,
	strings,
	partySize = 1,
	turnHostile = true,
	findSlot,
}) {
	const triggers = [];
	const events = [];
	const reportFailure = Boolean(feedback & FT_MISC); // :4672 static HasFeedback(FT_MISC); ppbehave.2DA absent
	if (eaOf(victim) > EA_EVILCUTOFF) {
		if (reportFailure) {
			events.push({
				kind: "display",
				strref: strings(HC.PickpocketEvil),
				color: "WHITE",
				flags: DS_CONSOLE | DS_AREA,
			});
		}
		return { ok: false, reason: "evil", triggers, events };
	}
	const randomNumValue = Math.floor(rng() * 0x100000000); // u32 draw, reused for &3 and %gold (:4690/:4757)
	const gold = goldOf(victim);
	let slot = -1;
	if (randomNumValue & 3 || gold <= 0) {
		slot = findSlot?.(victim) ?? -1; // FindStealableItem seam, host supplies the victim's slots (:4692)
	}
	const checkDC = 50; // SLTSTEAL.2DA absent (:4693–4695)
	let skill = thievingOf(sender).pickpocket; // :4702
	const tgt = thievingOf(victim).pickpocket; // :4703
	if (tgt !== 255) {
		skill -= tgt;
		skill += luckyRoll(rng, { dice: 1, size: 100, add: 0, luck: thievingOf(sender).luck }); // :4721–4723
	} else {
		skill = 0; // :4724 the "undroppable" sentinel
	}
	if (skill < checkDC) {
		if (reportFailure) {
			events.push({
				kind: "display",
				strref: strings(HC.PickpocketFail),
				color: "WHITE",
				flags: DS_CONSOLE | DS_AREA,
			}); // :4731
		}
		if (turnHostile) {
			// BG2: AttackedBy(snd) — victim turns hostile; no trigger (:4735–4737)
			events.push({ kind: "attacked", victim, actor: sender });
		} else {
			triggers.push({ id: TRIGGER_PICKPOCKET_FAILED, param: actorId(sender) }); // :4739 (EE path)
		}
		return { ok: false, noticed: true, reason: "check", triggers, events };
	}
	// success — item first, then the gold block. GemRB's `ret == MIC::NoItem`
	// gold branch runs even after a successful item steal (MIC::Full cannot
	// happen here: no PC inventory yet, deviation 5) — a victim with both an
	// item and gold loses both, faithfully to :4744–4774.
	if (slot !== -1 && victim.items?.[slot]) {
		const item = victim.items[slot]; // RemoveItem (:4745)
		victim.items[slot] = null;
		events.push({ kind: "steal-item", slot, item }); // host-side AddSlotItem (deviation 5)
	}
	let money = 0;
	if (gold > 0) money = (randomNumValue % gold) + 1; // :4757
	if (!money) {
		// no gold at all — even with an item already taken above the engine
		// says "nothing to steal" and grants NO XP (:4758–4764; quirk kept)
		if (reportFailure) {
			events.push({
				kind: "display",
				strref: strings(HC.PickpocketNone),
				color: "WHITE",
				flags: DS_CONSOLE | DS_AREA,
			}); // :4761
		}
		return { ok: false, reason: "nothing", triggers, events };
	}
	victim.gold = gold - money; // SetBase(IE_GOLD - money) (:4766)
	events.push({ kind: "steal-gold", amount: money }); // :4765–4774 (Full/drop path deferred with PC inventory)
	if (reportFailure) {
		events.push({
			kind: "display",
			strref: strings(HC.PickpocketDone),
			color: "WHITE",
			flags: DS_CONSOLE | DS_AREA,
		}); // :4778 live FT_MISC gate
	}
	events.push({ kind: "verbal", id: "PickedPocket", flags: DS_CONSOLE }); // DisplayStringCoreVC (:4779), ungated
	const xp = xpBonus(tables, XP_PICKPOCKET, xpLevelOf(victim)); // :4781 VICTIM's level — 0 in the demo
	const share = shareXp(xp, partySize); // :4782
	if (share.individual) events.push({ kind: "xp", ...share });
	return { ok: true, gold: money, triggers, events };
}

// ── table prep (host loads bytes; thieving stays sync/zero-dep) ─────────

/**
 * Prepare every table the thieving laws need from parsed 2DAs (host reads
 * the bytes). STRMOD/STRMODEX are flattened through the ReadAbilityTable
 * fix-hack; XPBONUS stays positional rows of ints; STRINGS becomes the
 * HC→strref resolver; SLOTTYPE becomes the slot layout.
 * @param {object} parsed {strings?, strmod?, strmodex?, xpbonus?, slottype?} Table2da-ish
 */
export function prepareThievingTables(parsed, maximumAbility = 18) {
	const tables = { maximumAbility };
	if (parsed.strmod) tables.strmod = readAbilityTable(parsed.strmod, maximumAbility + 1); // Interface.cpp:140
	if (parsed.strmodex) tables.strmodex = readAbilityTable(parsed.strmodex, 101);
	if (parsed.xpbonus) {
		tables.xpbonus = [...parsed.xpbonus.rows.values()].map((cols) =>
			cols.map((c) => Number.parseInt(c, 10) || 0),
		);
	}
	const strings = makeStringsResolver(parsed.strings);
	const slot = parsed.slottype ? deriveSlotLayout(parsed.slottype) : null;
	return { tables, strings, slot };
}
