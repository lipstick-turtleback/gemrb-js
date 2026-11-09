// Thieving laws (lockpick/bash/detect/disarm/open/pickpocket + STRMOD,
// STRMODEX, XPBONUS, STRINGS, SLOTTYPE math) against synthetic tables.
// Behavior follows docs/engine/specs/thieving.md; real-disc table values
// live in thieving-real-disc.test.js.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	CONT_LOCKED,
	CONT_RESET,
	canDetectTrap,
	detectTrap,
	equippedSlots,
	findStealableItem,
	HC,
	LR_CRITICAL,
	luckyRoll,
	makeStringsResolver,
	openContainer,
	pickpocket,
	prepareThievingTables,
	readAbilityTable,
	shareXp,
	strengthBonus,
	TRIGGER_DETECTED,
	TRIGGER_DISARM_FAILED,
	TRIGGER_DISARMED,
	TRIGGER_ENTERED,
	TRIGGER_PICKLOCK_FAILED,
	TRIGGER_PICKPOCKET_FAILED,
	TRIGGER_RESET,
	TRIGGER_TRAP_TRIGGERED,
	TRIGGER_UNLOCKED,
	triggerTrap,
	tryBashLock,
	tryDisarm,
	tryPickLock,
	tryUnlockKey,
	xpBonus,
} from "@grb/sim";

/** rng returning a scripted sequence (last value repeats). */
const seq = (values) => {
	let i = 0;
	return () => values[Math.min(i++, values.length - 1)];
};

const feedback = { off: 0, all: 0xffff, misc: 32, actions: 4 };

/** DisplayMsgAtLocation-style gate: nonzero when any FT_ANY bit is set. */
const displays = (events) => events.filter((e) => e.kind === "display");

/** Tables bundle: xpbonus row0 = lockpick [250, 500], row1 = disarm [150]. */
const tables = {
	maximumAbility: 18,
	strmod: (() => {
		const rows = 19;
		const out = new Array(4 * rows).fill(0);
		for (let i = 0; i < rows; i++) {
			out[2 * rows + i] = i < 17 ? i : i === 17 ? 18 : 20; // col2 demo-ish
		}
		return out;
	})(),
	strmodex: (() => {
		const out = new Array(4 * 101).fill(0);
		for (let ex = 0; ex <= 100; ex += 10) out[2 * 101 + ex] = ex / 2; // ex50→25? no: 50/2=25? 25 at ex50 → 50/2=25 ✓
		return out;
	})(),
	xpbonus: [
		[250, 500], // XP_LOCKPICK
		[150], // XP_DISARM
	],
};

const strings = makeStringsResolver(null); // fallback: identity (deviation 4)

/** Fake ARE container (containers.js field shape). */
const container = (over = {}) => ({
	containerType: 1,
	globalId: 7,
	name: "crate",
	flags: 0,
	lockDifficulty: 0,
	trapDetectionDifficulty: 0,
	trapRemovalDifficulty: 0,
	trapped: 0,
	trapDetected: 0,
	script: "AR0603", // any script: hasScript gate
	items: [],
	opened: false,
	...over,
});

const lockpickActor = { id: 21, thieving: { lockpicking: 12, traps: 10, pickpocket: 0, luck: 0 } };
const bashActor = { id: 21, strength: 18, strengthExtra: 50, cre: {} };

test("luckyRoll: dice/size<1 returns add+luck clamped to ≥1", () => {
	assert.equal(luckyRoll(seq([0.5]), { dice: 0, size: 10, add: 3, luck: 0, flags: 0 }), 3); // Actor.cpp:10875–10877
	assert.equal(luckyRoll(seq([0.5]), { dice: 1, size: 0, add: 3, luck: 0, flags: 0 }), 3);
	assert.equal(luckyRoll(seq([0.5]), { dice: 0, size: 0, add: 0, luck: 0, flags: 0 }), 1);
});

test("luckyRoll: critical tail (LR_CRITICAL)", () => {
	// all raw ones → 1 (:10909)
	assert.equal(luckyRoll(seq([0]), { dice: 1, size: 10, add: 5, flags: LR_CRITICAL }), 1);
	// all max → size*dice (:10910)
	assert.equal(luckyRoll(seq([0.999999]), { dice: 1, size: 10, add: 5, flags: LR_CRITICAL }), 10);
	// overflow clamp: 5 + add 9 ≥ 10 → 9 (:10911–10913)
	assert.equal(luckyRoll(seq([0.4]), { dice: 1, size: 10, add: 9, flags: LR_CRITICAL }), 9);
	// flags=0 (TryBashLock, :149): no clamp, add passes through
	assert.equal(luckyRoll(seq([0.4]), { dice: 1, size: 10, add: 45, flags: 0 }), 50); // 1+floor(0.4·10)=5 → 5+45
});

test("luckyRoll: LR_NEGATIVE negates luck before the early return", () => {
	// Actor.cpp:10871: luck = -luck; dice<1 path then uses the negated value
	assert.equal(luckyRoll(seq([0]), { dice: 0, size: 0, add: 3, luck: 2, flags: 4 }), 1); // 3-2=1… >1? no → 1
});

test("readAbilityTable: fix-hack loads first row into leading slots", () => {
	// Interface.cpp:148–153: row name "1" → fix=1; slot0 = row0 value, row i → slot i+1
	const parsed = {
		rowNames: ["1", "2", "3"],
		columns: ["A", "B"],
		rows: new Map([
			["1", ["9", "8"]], // header row
			["2", ["7", "6"]],
			["3", ["5", "4"]],
		]),
	};
	const out = readAbilityTable(parsed, 4); // 2 cols × 4 rows, column-major
	// GemRB verbatim (Interface.cpp:148–160): the fix loop pre-loads file row 0
	// into slot 0..fix-1, then the main loop loads file row i into slot i+fix —
	// row 0 lands TWICE (slots 0 and 1). Real tables (STRMOD/STRMODEX start at
	// "0") have fix=0, so the duplication never bites.
	assert.deepEqual(out, [9, 9, 7, 5, 8, 8, 6, 4]);
});

test("strengthBonus: column-major lookup + STRMODEX at 18/xx", () => {
	assert.equal(strengthBonus(tables, 2, 10, 0), 10); // col2 row10
	assert.equal(strengthBonus(tables, 2, 17, 0), 18); // demo bend-bars: 17 → 18
	assert.equal(strengthBonus(tables, 2, 18, 0), 20); // 18/00 → 20
	assert.equal(strengthBonus(tables, 2, 18, 50), 20 + 25); // STRMODEX col2 ex50 = 25 (:3962–3966)
	assert.equal(strengthBonus(tables, 2, 19, 0), 20); // clamped to MaximumAbility=18
	assert.equal(strengthBonus(tables, 5, 10, 0), -9999); // out-of-range column (:3957)
});

test("xpBonus + shareXp: positional rows, missing row → 0", () => {
	assert.equal(xpBonus(tables, 0, 1), 250); // GameData.cpp:1019–1037 positional
	assert.equal(xpBonus(tables, 0, 3), 500); // clamped to column count
	assert.equal(xpBonus(tables, 3, 1), 0); // XP_PICKPOCKET row absent (BG2 demo quirk)
	assert.equal(xpBonus({ maximumAbility: 18 }, 0, 1), 0); // missing table → 0
	assert.deepEqual(shareXp(250, 2), { xp: 250, individual: 125 }); // Game.cpp:1236 SX_DIVIDE
	assert.deepEqual(shareXp(1, 2), { xp: 1, individual: 0 }); // share <1 → never granted
});

test("makeStringsResolver: positional STRINGS rows, identity fallback", () => {
	// STRINGS.2DA is one row per HCStrings index — positional (DisplayMessage.cpp:45–75)
	const names = Array.from({ length: 72 }, (_, i) => String(i));
	const parsed = {
		rowNames: names,
		columns: ["STRREF"],
		rows: new Map(names.map((n) => [n, [n === "71" ? "16517" : n]])),
	};
	const resolve = makeStringsResolver(parsed);
	assert.equal(resolve(71), 16517); // LockpickDone on the demo disc
	assert.equal(resolve(999), 999); // GetStringReference fallback: raw number
});

test("triggerTrap: gates, reset semantics, trigger order", () => {
	const plain = container({ trapped: 0 });
	assert.deepEqual(triggerTrap(plain, 21), { triggered: false, triggers: [] }); // :54 not trapped

	const scripted = container({ trapped: 1, script: "AR0603" });
	// no script → false (:57; ARE containers carry no EnterWav, deviation 1)
	const noScript = container({ trapped: 1, script: "" });
	assert.deepEqual(triggerTrap(noScript, 21), { triggered: false, triggers: [] });

	const res = triggerTrap(scripted, 21);
	assert.equal(res.triggered, true);
	assert.equal(scripted.trapped, 0); // BG2 non-3ED spends the trap (:68–69)
	assert.deepEqual(
		res.triggers.map((t) => t.id),
		[TRIGGER_ENTERED, TRIGGER_TRAP_TRIGGERED],
	); // :76–77 order

	const resetting = container({ trapped: 1, flags: CONT_RESET });
	const rr = triggerTrap(resetting, 21);
	assert.deepEqual(
		rr.triggers.map((t) => t.id),
		[TRIGGER_RESET, TRIGGER_ENTERED, TRIGGER_TRAP_TRIGGERED],
	);
	assert.equal(resetting.trapped, 1); // reset keeps the trap armed (:67)

	const muck = container({ trapped: 1, script: "MUCK" });
	triggerTrap(muck, 21);
	assert.equal(muck.trapped, 1); // script == "muck" is excluded from spending (:68)
});

test("tryPickLock: fail below difficulty, success on equal", () => {
	const c = container({ flags: CONT_LOCKED, lockDifficulty: 5 });
	const r = tryPickLock(c, {
		actor: { ...lockpickActor, thieving: { lockpicking: 4 } },
		tables,
		feedback: feedback.all,
		strings,
		partySize: 1,
	});
	assert.equal(r.ok, false);
	assert.deepEqual(
		r.triggers.map((t) => t.id),
		[TRIGGER_PICKLOCK_FAILED],
	); // :197
	assert.equal(
		r.events.some((e) => e.kind === "sound" && e.name === "DS_PICKFAIL"),
		true,
	); // :198
	assert.equal(displays(r.events)[0].strref, HC.LockpickFailed); // :196
	assert.equal(c.flags & CONT_LOCKED, CONT_LOCKED); // stays locked

	const ok = tryPickLock(c, {
		actor: lockpickActor,
		tables,
		feedback: feedback.all,
		strings,
		partySize: 2,
	});
	assert.equal(ok.ok, true); // 12 ≥ 5 — success on equal too (:195 uses strict <)
	assert.deepEqual(
		ok.triggers.map((t) => t.id),
		[TRIGGER_UNLOCKED],
	);
	assert.equal(c.flags & CONT_LOCKED, 0); // SetContainerLocked(false)
	const xp = ok.events.find((e) => e.kind === "xp");
	assert.deepEqual(xp, { kind: "xp", xp: 250, individual: 125 }); // XP_LOCKPICK level 1 = 250, SX_DIVIDE
});

test("tryPickLock: difficulty 100 fails before stats; custom OpenFail ungated", () => {
	const custom = container({ flags: CONT_LOCKED, lockDifficulty: 100, openFailureText: 12345 });
	// feedback 0: the ARE custom string still shows (DisplayStringName path, :173–175 — not HasFeedback-gated)
	const r = tryPickLock(custom, {
		actor: { ...lockpickActor, thieving: { lockpicking: 99 } },
		tables,
		feedback: feedback.off,
		strings,
		partySize: 1,
	});
	assert.equal(r.ok, false);
	assert.deepEqual(displays(r.events), [
		{ kind: "display", strref: 12345, color: "XPCHANGE", flags: 4 | 64 },
	]); // DS_CONSOLE|DS_SPEECH
	assert.deepEqual(r.triggers, []);

	const plain = container({ flags: CONT_LOCKED, lockDifficulty: 100 });
	const off = tryPickLock(plain, {
		actor: lockpickActor,
		tables,
		feedback: feedback.off,
		strings,
		partySize: 1,
	});
	assert.deepEqual(displays(off.events), []); // ContNotpickable is FT_ANY-gated → suppressed at 0
	assert.deepEqual(
		displays(
			tryPickLock(plain, {
				actor: lockpickActor,
				tables,
				feedback: feedback.all,
				strings,
				partySize: 1,
			}).events,
		)[0].strref,
		HC.ContNotpickable,
	);
});

test("tryBashLock: STR bonus wins rolls, difficulty 100 bash-proof, no XP/sound", () => {
	const low = container({ flags: CONT_LOCKED, lockDifficulty: 10 });
	// str 0 → bonus 0: roll 1 fails (< 10); roll 10 succeeds (not < 10)
	const fail = tryBashLock(low, {
		actor: { id: 1, strength: 3 },
		rng: seq([0]),
		tables,
		feedback: feedback.all,
		strings,
	});
	assert.equal(fail.ok, false);
	assert.deepEqual(displays(fail.events)[0].strref, HC.ContBashFail); // :155–156
	const win = tryBashLock(low, {
		actor: { id: 1, strength: 3 },
		rng: seq([0.999999]),
		tables,
		feedback: feedback.all,
		strings,
	});
	assert.equal(win.ok, true);
	assert.deepEqual(
		win.triggers.map((t) => t.id),
		[TRIGGER_UNLOCKED],
	);
	assert.equal(
		win.events.some((e) => e.kind === "sound" || e.kind === "xp"),
		false,
	); // bash pays nothing

	// strength 18/50 → bonus 20+25=45: best bash roll 10+45=55 — beats any
	// difficulty ≤ 55 (the humanly-max bend-bars, STRMODEX ex100, verified)
	const hard = container({ flags: CONT_LOCKED, lockDifficulty: 55 });
	const huge = tryBashLock(hard, {
		actor: bashActor,
		rng: seq([0.999999]),
		tables,
		feedback: feedback.off,
		strings,
	});
	assert.equal(huge.ok, true); // 55 is not < 55
	assert.equal(huge.events.length, 1); // reset-target-mode only (feedback 0, flags=0 LuckyRoll → no crit clamp)

	const proof = container({ flags: CONT_LOCKED, lockDifficulty: 100 });
	const p = tryBashLock(proof, {
		actor: bashActor,
		rng: seq([0.999999]),
		tables,
		feedback: feedback.all,
		strings,
	});
	assert.equal(p.ok, false); // lockDifficulty==100 fails regardless of roll (:155)
	assert.equal(proof.flags & CONT_LOCKED, CONT_LOCKED);
});

test("detectTrap: ≥100 clamp, 256 sure, strict >, DS_FOUNDSECRET once", () => {
	const mk = (diff) => container({ trapped: 1, trapDetectionDifficulty: diff });
	assert.equal(canDetectTrap(mk(0)), false); // TrapDetectionDiff 0 → undetectable (Container.cpp:176)

	const c = mk(3);
	// skill 4 → half 2, roll 2 → check 4 > 3 → detected
	const r = detectTrap(c, {
		skill: 4,
		actorId: 21,
		rng: seq([0.999999]),
		feedback: feedback.all,
		strings,
	});
	assert.equal(r.detected, true);
	assert.deepEqual(
		r.triggers.map((t) => t.id),
		[TRIGGER_DETECTED],
	);
	assert.equal(c.trapDetected, 1);
	assert.equal(c.events === undefined, true);
	assert.equal(
		r.events.some((e) => e.kind === "sound" && e.name === "DS_FOUNDSECRET"),
		true,
	); // :263
	assert.equal(
		r.events.some((e) => e.kind === "autopause"),
		true,
	); // :264 ungated
	assert.deepEqual(displays(r.events)[0].strref, HC.TrapFound); // :234 gated → shown at FT_ANY

	// strict >: skill 4, roll 1 → check 3, diff 3 → not detected
	const strict = detectTrap(mk(3), {
		skill: 4,
		actorId: 21,
		rng: seq([0]),
		feedback: feedback.off,
		strings,
	});
	assert.equal(strict.detected, false);
	assert.deepEqual(displays(strict.events), []); // TrapFound is FT_ANY-gated → suppressed at 0

	// skill ≥100 clamps to 100, 256 bypasses the clamp (both detect a diff-8 trap)
	for (const skill of [100, 256, 5000]) {
		assert.equal(
			detectTrap(mk(8), { skill, actorId: 21, rng: seq([0]), feedback: feedback.all, strings })
				.detected,
			true,
		);
	}
	// already detected → silent no-op
	const twice = detectTrap(c, {
		skill: 100,
		actorId: 21,
		rng: seq([0.5]),
		feedback: feedback.all,
		strings,
	});
	assert.equal(twice.detected, false);
	assert.deepEqual(twice.events, []);
});

test("tryDisarm: refuses silently, strict >, fail springs trap, XP on success", () => {
	const silent = tryDisarm(container({ trapped: 0, trapDetected: 0 }), {
		actor: lockpickActor,
		rng: seq([0.5]),
		tables,
		feedback: feedback.all,
		strings,
	});
	assert.equal(silent.refused, true); // Highlightable.cpp:271 — void law, no messages
	assert.deepEqual(silent.events, []);

	const c = container({ trapped: 1, trapDetected: 1, trapRemovalDifficulty: 3 });
	// traps skill 10 → half 5, roll 1 → check 6 > 3 → disarmed
	const ok = tryDisarm(c, {
		actor: lockpickActor,
		rng: seq([0]),
		tables,
		feedback: feedback.all,
		strings,
		partySize: 2,
	});
	assert.equal(ok.ok, true);
	assert.equal(c.trapped, 0); // :298
	assert.deepEqual(
		ok.triggers.map((t) => t.id),
		[TRIGGER_DISARMED],
	);
	assert.deepEqual(
		ok.events.find((e) => e.kind === "xp"),
		{ kind: "xp", xp: 150, individual: 75 },
	); // XP_DISARM=150 ÷2
	assert.equal(
		ok.events.some((e) => e.name === "DS_DISARMED"),
		true,
	); // :310

	const fail = tryDisarm(container({ trapped: 1, trapDetected: 1, trapRemovalDifficulty: 20 }), {
		actor: lockpickActor,
		rng: seq([0]),
		tables,
		feedback: feedback.all,
		strings,
	});
	assert.equal(fail.ok, false);
	assert.deepEqual(
		fail.triggers.map((t) => t.id),
		[TRIGGER_DISARM_FAILED, TRIGGER_ENTERED, TRIGGER_TRAP_TRIGGERED],
	); // :312 + :318 springs it
	assert.equal(displays(fail.events)[0].strref, HC.DisarmFail); // :317
});

test("openContainer: lock check with FT_MISC gate, key unlocks, trap springs on open", () => {
	const locked = container({ flags: CONT_LOCKED });
	const denied = openContainer(locked, { actor: lockpickActor, feedback: feedback.misc, strings });
	assert.equal(denied.ok, false);
	assert.equal(denied.locked, true);
	assert.deepEqual(displays(denied.events)[0].strref, HC.ContLocked); // Actions.cpp:5848 FT_MISC → shown at FT_MISC
	assert.deepEqual(
		displays(
			openContainer(locked, { actor: lockpickActor, feedback: feedback.actions, strings }).events,
		),
		[],
	); // FT_ACTIONS ≠ FT_MISC → suppressed
	assert.deepEqual(
		displays(
			openContainer(locked, { actor: lockpickActor, feedback: feedback.off, strings }).events,
		),
		[],
	); // 0 → suppressed

	const keyHolder = { id: 9, items: [{ resRef: "KEY01", flags: 0 }] };
	const keyed = container({ flags: CONT_LOCKED, keyResRef: "KEY01" });
	const withKey = openContainer(keyed, { actor: keyHolder, feedback: feedback.misc, strings });
	assert.equal(withKey.ok, true); // TryUnlock via party scan (:90–95)

	const untrapped = openContainer(container({}), {
		actor: lockpickActor,
		feedback: feedback.all,
		strings,
	});
	assert.equal(untrapped.ok, true);
	assert.deepEqual(
		untrapped.triggers.map((t) => t.id),
		[0x9d],
	); // harmless-opened, Actions.cpp:5856

	const trapped = container({ trapped: 1, script: "AR0603" });
	const spring = openContainer(trapped, { actor: lockpickActor, feedback: feedback.all, strings });
	assert.deepEqual(
		spring.triggers.map((t) => t.id),
		[0x52, TRIGGER_ENTERED, TRIGGER_TRAP_TRIGGERED],
	); // opened + TriggerTrap(0), :5854–5858
	assert.equal(trapped.trapped, 0);
});

test("tryUnlockKey: unlocked passes before key check; no key res → false", () => {
	assert.equal(tryUnlockKey(container({ flags: 0 }), lockpickActor, []), true); // Container.cpp:169
	assert.equal(tryUnlockKey(container({ flags: CONT_LOCKED }), lockpickActor, []), true === false); // empty keyResRef → false (:82)
	const party = [{ id: 2, items: [{ resRef: "key02" }] }];
	assert.equal(
		tryUnlockKey(
			container({ flags: CONT_LOCKED, keyResRef: "KEY02" }),
			{ id: 1, items: [] },
			party,
		),
		true,
	); // case-insensitive (GemRB compares names case-insensitively)
	assert.equal(
		tryUnlockKey(
			container({ flags: CONT_LOCKED, keyResRef: "KEY03" }),
			{ id: 1, items: [{ resRef: "KEY02" }] },
			party,
		),
		false,
	);
});

test("findStealableItem: wrap-around walk, flag mask, equipped/shield skip", () => {
	// 4 slots; start=0 (rng 0) → walk 3,2,1,0
	const layout = { slotFlags: [1, 1, 1, 1] };
	const items = [
		{ resRef: "MISC04", flags: 0x400 }, // slot 0 stealable
		{ resRef: "MISC01", flags: 0x400 }, // slot 1 = equipped → skip
		{ resRef: "MISC02", flags: 0x402 }, // slot 2 movable|unstealable → skip
		null, // slot 3 empty (and shield slot) → skip
	];
	const slot = findStealableItem({
		rng: seq([0]),
		items,
		slotFlags: layout.slotFlags,
		slotCount: 4,
		equippedSlot: 1,
		shieldSlot: 3,
	});
	assert.equal(slot, 0);

	// odd start (rng 0.75 → start 3) → walk (3+3+i) % 4 = 2,3,0,1 — first stealable is 0
	assert.equal(
		findStealableItem({
			rng: seq([0.75]),
			items,
			slotFlags: layout.slotFlags,
			slotCount: 4,
			equippedSlot: 1,
			shieldSlot: 3,
		}),
		0,
	);

	// nothing stealable (all equipped-flag) → -1 (Inventory.cpp:2114 mask)
	const none = findStealableItem({
		rng: seq([0]),
		items: [{ flags: 0x440 }, { flags: 0x40 }, { flags: 0x440 }, { flags: 0x442 }],
		slotFlags: layout.slotFlags,
		slotCount: 4,
		equippedSlot: -1,
		shieldSlot: -1,
	});
	assert.equal(none, -1);
});

test("equippedSlots: BG2 sentinel → fist; CRE word indexes the melee band", () => {
	const layout = { fist: 10, left: 9, melee: 38 };
	assert.deepEqual(equippedSlots({ itemSlots: new Array(40).fill(0xffff) }, layout), {
		equipped: 10,
		shield: 9,
	}); // IW_NO_EQUIPPED → SLOT_FIST (Inventory.cpp:1293–1309)
	assert.deepEqual(equippedSlots({ itemSlots: [...new Array(38).fill(0xffff), 0, 0] }, layout), {
		equipped: 38,
		shield: 9,
	}); // GemRB: Equipped + SLOT_MELEE (offset quirk preserved)
});

test("pickpocket: evil victims abort before any roll", () => {
	const victim = { id: 5, ea: 201, gold: 100 };
	const r = pickpocket({
		sender: { thieving: { pickpocket: 99 } },
		victim,
		rng: seq([1]),
		tables,
		feedback: feedback.misc,
		strings,
	});
	assert.equal(r.ok, false);
	assert.equal(r.reason, "evil");
	assert.equal(victim.gold, 100);
	assert.deepEqual(displays(r.events)[0].strref, HC.PickpocketEvil); // :4681 FT_MISC-gated
	assert.deepEqual(
		displays(
			pickpocket({
				sender: { thieving: { pickpocket: 99 } },
				victim,
				rng: seq([1]),
				tables,
				feedback: feedback.actions,
				strings,
			}).events,
		),
		[],
	);
});

test("pickpocket: victim sentinel 255 guarantees failure and hostility", () => {
	const victim = { id: 5, ea: 0, gold: 10, thieving: { pickpocket: 255 } };
	const r = pickpocket({
		sender: { thieving: { pickpocket: 999, luck: 0 } },
		victim,
		rng: seq([0.5, 0.5]),
		tables,
		feedback: feedback.misc,
		strings,
	});
	assert.equal(r.ok, false);
	assert.equal(r.reason, "check"); // skill = 0 < 50 (:4724)
	assert.equal(
		r.events.some((e) => e.kind === "attacked"),
		true,
	); // BG2 STEAL_IS_ATTACK → AttackedBy (:4735–4737, globals.h:88)
	assert.deepEqual(r.triggers, []); // no trigger on the BG2 path
	assert.deepEqual(displays(r.events)[0].strref, HC.PickpocketFail); // :4731
	assert.equal(victim.gold, 10); // untouched

	// turnHostile=false (EE branch) → pickpocketfailed trigger instead (:4739)
	const ee = pickpocket({
		sender: { id: 21, thieving: { pickpocket: 0 } },
		victim,
		rng: seq([0.5, 0.5]),
		tables,
		feedback: feedback.misc,
		strings,
		turnHostile: false,
	});
	assert.deepEqual(
		ee.triggers.map((t) => t.id),
		[TRIGGER_PICKPOCKET_FAILED],
	);
});

test("pickpocket: item AND gold taken (MIC::NoItem quirk), XP from victim level", () => {
	const victim = {
		id: 5,
		ea: 0,
		gold: 100,
		thieving: { pickpocket: 20 },
		items: [null, { resRef: "GLOB01", flags: 0x400 }, null],
	};
	// r = 0x12345679: r&3=1 → slot search; r%100=97 → 98 gold
	const rng = seq([0x12345679 / 0x100000000, 0.5]);
	const r = pickpocket({
		sender: { id: 21, thieving: { pickpocket: 40, luck: 0 } },
		victim,
		rng,
		tables,
		feedback: feedback.misc,
		strings,
		findSlot: () => 1,
	});
	assert.equal(r.ok, true);
	assert.equal(r.gold, 98);
	assert.equal(victim.items[1], null); // RemoveItem (:4745)
	assert.equal(victim.gold, 2);
	assert.deepEqual(
		r.events.map((e) => e.kind),
		["steal-item", "steal-gold", "display", "verbal"],
	);
	assert.equal(displays(r.events)[0].strref, HC.PickpocketDone); // :4778
	assert.equal(
		r.events.some((e) => e.kind === "verbal" && e.id === "PickedPocket"),
		true,
	); // :4779 ungated
	// skill 40-20+50 = 70 ≥ 50; XP_PICKPOCKET row absent → no xp event (:4781–4782)
});

test("pickpocket: empty pockets → PickpocketNone and no XP (quirk kept)", () => {
	const victim = { id: 5, ea: 0, gold: 0, items: [null, null] };
	const r = pickpocket({
		sender: { id: 21, thieving: { pickpocket: 999 } },
		victim,
		rng: seq([0.5, 0.999999]),
		tables,
		feedback: feedback.misc,
		strings,
		findSlot: () => -1,
	});
	assert.equal(r.ok, false);
	assert.equal(r.reason, "nothing"); // :4758–4764: no money → release, no verbal, no XP
	assert.deepEqual(displays(r.events)[0].strref, HC.PickpocketNone);
	assert.deepEqual(
		r.events.filter((e) => e.kind === "verbal"),
		[],
	);
});

test("prepareThievingTables: flattens STRMOD/XPBONUS, resolves STRINGS + SLOTTYPE", () => {
	const rows = (names, cols) => ({
		rowNames: names.map(String),
		columns: cols.map((c) => c[0].toUpperCase()),
		rows: new Map(names.map((n, i) => [String(n).toUpperCase(), cols[i]])),
	});
	const {
		tables: t,
		strings: s,
		slot,
	} = prepareThievingTables({
		strmod: rows(
			[0, 1],
			[
				["1", "2"],
				["3", "4"],
			],
		),
		strmodex: rows([0, 1], [["5"], ["6"]]),
		xpbonus: rows(["PICK_LOCK", "DISARM_TRAP"], [["250", "500"], ["150"]]),
		strings: {
			rowNames: Array.from({ length: 72 }, (_, i) => String(i)),
			columns: ["STRREF"],
			rows: new Map(
				Array.from({ length: 72 }, (_, i) => [String(i), [i === 71 ? "16517" : String(i)]]),
			),
		},
		slottype: rows(
			[0, 1, 2],
			[
				["x", "x", "x", "x", "2", "1", "0"],
				["x", "x", "x", "x", "6", "1", "0"],
				["x", "x", "x", "x", "4", "1", "0"],
			],
		), // EFFECT(4), FLAGS(5)
	});
	// STRMOD flattened with rows = maximumAbility+1 = 26 (Interface.cpp:1581
	// default) → column stride 26: col0 row0=1 row1=3, col1 starts at index 26
	assert.deepEqual(t.strmod.slice(0, 2), [1, 3]);
	assert.equal(t.strmod[26], 2); // col1 row0
	assert.equal(t.strmod[27], 4); // col1 row1
	assert.deepEqual(t.xpbonus, [[250, 500], [150]]); // positional
	assert.equal(s(71), 16517);
	assert.deepEqual(
		{ fist: slot.fist, left: slot.left, melee: slot.melee },
		{ fist: 0, left: 1, melee: 2 },
	);
});
