// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/effects.md §"The protection setters — opcode 101, 206, 267 and 324"
// and §"`Spell:Remove` — opcode 172": the five handlers driven through the real FX table
// (`buildFxOpcodes`) and the real queue gates, not restated.
//  - 101 Protection:Opcode (`FXOpcodes.cpp:3565–3569`) only sets `IE_IMMUNITY |= IMM_OPCODE`; the
//    refusal is `CheckOpcodeImmunity` (`EffectQueue.cpp:746–762`, called at `:1099`) matching the
//    record's **Parameter2** against `fx->Opcode` (`HasOpcodeWithParam`, `:1771–1781`, `MATCH_PARAM2`
//    at `:1314`) on a live timing mode (`IsLive`, `:1300–1304`). `Protection:Opcode2` shares the
//    handler (`FXOpcodes.cpp:647`) but its scan returns `FX_ABORT` (`EffectQueue.cpp:755–760`).
//  - 206 Protection:Spell (`:5890–5898`) is read by the *source-resref* scan at `EffectQueue.cpp:794`
//    (skipped for an empty SourceRef, `:792`); the handler's own `Resource != SourceRef` arm decides
//    whether the record is the spell being protected against.
//  - 267 Protection:String (`:7332–7336`) forces `Parameter2 = 0`; the display gate
//    (`EffectQueue.cpp:1241–1246`) suppresses the effect's own descriptor string on first apply when
//    the target holds that pair.
//  - 324 Protection:Spell3 (`:8216–8262`) runs the IWD ids gate, rewrites its own opcode to
//    `Protection:Spell2` (`:8224`), then the 206 test; the equal arm resolves the resource name,
//    writes the RESOURCE token and shows HCStrings::ResResisted (`:8233–8254`).
//  - 172 Spell:Remove (`:5259–5281`) edits the spellbook: default arm `RemoveSpell(Resource,
//    Resource.length() == 8)`, arm 1 `do {} while (HaveSpell(…, HS_DEPLETE))`, arm 2
//    `while (fx->Parameter1--)`, so the persisted field ends at 0xFFFFFFFF.
// Numbers are literals from `unhardcoded/bg2ee/effects.ids:103,174,208,269,325,350`, `EffectQueue.h:63–68`
// (IMM_*) and `:31–40` (FX_RESULT). `Protection:Opcode2` has no BG2:EE id (IWD-only name,
// `unhardcoded/iwd/effects.ids`); the pin gives it a distinct synthetic one so the two scans cannot be
// confused. Not pinned here: the rendered text (the message service is a spy), and `CheckIWDTargeting`'s
// other 17 `STI_*` arms — only the "anything" arm is driven, through the real `getSpellProt` service.
import assert from "node:assert/strict";
import test from "node:test";
import { getTokenDictionary } from "../../../packages/engine/src/core/Interface.js";
import { resRefEquals } from "../../../packages/engine/src/core/ie_types.js";
import {
	buildFxOpcodes,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	IE,
	IMM,
} from "../../../packages/engine/src/index.js";

// gemrb/unhardcoded/bg2ee/effects.ids:103,208,269,325,350 + the IWD-only names of the same family.
const IDS = {
	"Protection:Opcode": 0x65,
	"Protection:Opcode2": 0x1d1, // IWD-only; a distinct number keeps the two scans apart
	"Protection:Spell": 0xce,
	"Protection:String": 0x10b,
	"Protection:Spell2": 0x15b,
	"Protection:Spell3": 0x144,
	"State:Panic": 0x18,
};
// Handlers pass a name string; the queue gates pass an `{ name, opcode }` ref.
const resolve = (ref) =>
	typeof ref === "number" ? ref : (IDS[typeof ref === "string" ? ref : ref.name] ?? -1);
const queue = (extra = {}) => new EffectQueue({ resolveEffect: resolve, ...extra });

/** One queued record; timing mode 0 is live (`fx_live[]`, EffectQueue.cpp:250–264). */
function record(opcode, fields = {}) {
	return Object.assign(new Effect(), { Opcode: opcode, ...fields });
}

/** An actor-shaped target whose queue holds `effects` and whose stats are recorded. */
function actor(effects = [], extra = {}) {
	const stats = Object.create(null);
	const q = queue();
	q.effects.push(...effects);
	return {
		fxqueue: q,
		stats,
		Pos: { x: 0, y: 0 },
		getStat: (stat) => stats[stat] ?? 0,
		setStat: (stat, value) => {
			stats[stat] = value;
		},
		getSafeStat: () => 0,
		getXPLevel: () => 1,
		hasSpellState: () => false,
		...extra,
	};
}

const handlers = (ctx = {}) =>
	new Map(buildFxOpcodes({ resolveEffect: resolve, ...ctx }).map((d) => [d.name, d.fn]));

test("101 refuses by Parameter2 on a live record; Parameter1 and a spent record do not count", () => {
	const q = queue();
	const hit = actor([record(IDS["Protection:Opcode"], { Parameter2: 0x18 })]);
	assert.equal(
		q.checkOpcodeImmunity(record(IDS["State:Panic"]), hit),
		FX_RESULT.NOT_APPLIED,
		"Parameter2 = 24 blocks opcode 24",
	);
	assert.equal(
		q.checkResistances(record(IDS["State:Panic"]), hit),
		FX_RESULT.NOT_APPLIED,
		"and the refusal reaches the effect pipeline (:1099)",
	);
	// The protected opcode is Parameter2, never Parameter1.
	const swapped = actor([record(IDS["Protection:Opcode"], { Parameter1: 0x18, Parameter2: 7 })]);
	assert.equal(q.checkOpcodeImmunity(record(IDS["State:Panic"]), swapped), -1);
	assert.equal(q.checkOpcodeImmunity(record(7), swapped), FX_RESULT.NOT_APPLIED);
	// IsLive (:1300–1304): a spent record protects nothing.
	const spent = actor([
		record(IDS["Protection:Opcode"], { Parameter2: 0x18, TimingMode: FX_DURATION.JUST_EXPIRED }),
	]);
	assert.equal(q.checkOpcodeImmunity(record(IDS["State:Panic"]), spent), -1);
});

test("101 sets the IMM_OPCODE mirror bit and returns APPLIED; Opcode2's scan aborts the block", () => {
	const h = handlers();
	const target = actor();
	assert.equal(
		h.get("Protection:Opcode")(null, target, record(IDS["Protection:Opcode"])),
		FX_RESULT.APPLIED,
	);
	assert.equal(target.stats[IE.IE_IMMUNITY], IMM.OPCODE, "IE_IMMUNITY |= 2 (EffectQueue.h:64)");
	assert.equal(IMM.OPCODE, 2);
	// The fatal half of the family: same handler, different scan (EffectQueue.cpp:755–760).
	const q = queue();
	const opcode2 = actor([record(IDS["Protection:Opcode2"], { Parameter2: 0x18 })]);
	assert.equal(q.checkOpcodeImmunity(record(IDS["State:Panic"]), opcode2), FX_RESULT.ABORT);
});

test("206's handler: a foreign source sets the mirror bit, its own source aborts", () => {
	const h = handlers();
	const fn = h.get("Protection:Spell");
	const target = actor();
	assert.equal(
		fn(
			null,
			target,
			record(IDS["Protection:Spell"], { Resource: "SPWI304", SourceRef: "SPWI500" }),
		),
		FX_RESULT.APPLIED,
	);
	assert.equal(target.stats[IE.IE_IMMUNITY], IMM.RESOURCE);
	assert.equal(IMM.RESOURCE, 32);
	assert.equal(
		fn(
			null,
			target,
			record(IDS["Protection:Spell"], { Resource: "SPWI304", SourceRef: "SPWI304" }),
		),
		FX_RESULT.ABORT,
		"the protecting spell's own block stops at the record (:5896–5897)",
	);
});

test("206's scan matches the record's Resource against the effect's SourceRef, case-insensitively", () => {
	const q = queue();
	const holder = (resource) => actor([record(IDS["Protection:Spell"], { Resource: resource })]);
	const from = (source) => record(12, { SourceRef: source, SecondaryType: 0 });
	assert.equal(q.checkType(holder("SPWI304"), from("spwi304")), 0, "resisted by source immunity");
	assert.equal(q.checkType(holder("SPWI304"), from("SPWI305")), 1, "another spell is not resisted");
	// An unspecified source is never resisted (:792).
	assert.equal(q.checkType(holder("SPWI304"), from("")), 1);
});

test("267 zeroes Parameter2, and only that pair suppresses the effect's own string", () => {
	const h = handlers();
	const fx = record(IDS["Protection:String"], { Parameter1: 0x2a, Parameter2: 5 });
	assert.equal(h.get("Protection:String")(null, actor(), fx), FX_RESULT.APPLIED);
	assert.equal(fx.Parameter2, 0, "the handler's whole body (:7332–7336)");

	const shown = [];
	const q = queue({
		getOpcodeDesc: () => ({ flags: 0, strref: 0x99, fn: () => FX_RESULT.APPLIED }),
		displayStringName: (ref) => shown.push(ref),
	});
	const display = (guard) => {
		shown.length = 0;
		const target = actor(guard);
		q.applyEffect(target, record(12, { Parameter1: 0x2a }), 1, 0);
		return shown.length;
	};
	assert.equal(display([]), 1, "no guard → the descriptor string is shown");
	assert.equal(
		display([record(IDS["Protection:String"], { Parameter1: 0x2a, Parameter2: 0 })]),
		0,
		"a 267 record with the same strref and Parameter2 0 suppresses it",
	);
	assert.equal(
		display([record(IDS["Protection:String"], { Parameter1: 0x2a, Parameter2: 5 })]),
		1,
		"the pair test is exact — that is why the handler zeroes the field",
	);
	assert.equal(
		display([record(IDS["Protection:String"], { Parameter1: 0x2b, Parameter2: 0 })]),
		1,
		"another strref does not suppress",
	);
});

/** A gamedata double: `exists` answers for one resref, the rest is recorded. */
function gameData(spellName, { item = false } = {}) {
	const asked = [];
	return {
		asked,
		exists: (res, type) => {
			asked.push([res, type]);
			return res === "SPWI304";
		},
		getItem: () => ({ ItemName: spellName }),
		getSpell: () => ({ SpellName: spellName }),
		item,
	};
}

test("324 refuses before the rewrite when the ids gate cannot match", () => {
	const h = handlers({ gameData: gameData(0x1234) });
	const target = actor(); // its queue has no getSpellProt service → the gate is dead
	const fx = record(IDS["Protection:Spell3"], { Resource: "SPWI304", SourceRef: "SPWI304" });
	assert.equal(h.get("Protection:Spell3")(null, target, fx), FX_RESULT.NOT_APPLIED);
	assert.equal(
		fx.Opcode,
		IDS["Protection:Spell3"],
		"nothing is rewritten: the rewrite sits after the gate (:8218–8224)",
	);
});

test("324's IWD ids gate: the 'anything' row takes its value from Parameter1", () => {
	const q = queue({
		getSpellProt: () => ({ stat: 0x10d /* STI_CLASS */, value: 0xffffffff, relation: 1 }),
	});
	const target = actor([], { getStat: (stat) => (stat === IE.IE_CLASS ? 2 : 0) });
	const pass = record(IDS["Protection:Spell3"], { Parameter1: 2, Parameter2: 0 });
	const fail = record(IDS["Protection:Spell3"], { Parameter1: 3, Parameter2: 0 });
	assert.equal(q.checkIWDTargeting(null, target, pass.Parameter1, pass.Parameter2, pass), true);
	assert.equal(q.checkIWDTargeting(null, target, fail.Parameter1, fail.Parameter2, fail), false);
	// No service at all → no match, and it says so instead of failing silently.
	const bare = queue();
	assert.equal(bare.checkIWDTargeting(null, target, 2, 0, record(IDS["Protection:Spell3"])), false);
});

test("324 past the gate: rewrite to Spell2, APPLIED on a foreign source, ABORT plus message on its own", () => {
	const gate = () => true;
	const mk = (gd, shown) => {
		const h = handlers({
			gameData: gd,
			getString: () => "Fireball",
			displayConstantStringName: (ref) => shown.push(ref),
		});
		return h.get("Protection:Spell3");
	};
	const q = queue();
	q.checkIWDTargeting = gate; // the gate itself is pinned in the test above
	const target = actor();
	target.fxqueue.checkIWDTargeting = gate;

	const shown = [];
	const fn = mk(gameData(0x1234), shown);
	const foreign = record(IDS["Protection:Spell3"], { Resource: "SPWI304", SourceRef: "SPWI500" });
	assert.equal(fn(null, target, foreign), FX_RESULT.APPLIED);
	assert.equal(foreign.Opcode, IDS["Protection:Spell2"], "the record degrades to Spell2 (:8224)");
	assert.deepEqual(shown, [], "no message when the source does not match");

	const own = record(IDS["Protection:Spell3"], { Resource: "SPWI304", SourceRef: "SPWI304" });
	getTokenDictionary().delete("RESOURCE");
	assert.equal(fn(null, target, own), FX_RESULT.ABORT);
	assert.equal(own.Opcode, IDS["Protection:Spell2"]);
	assert.deepEqual(shown.length, 1, "HCStrings::ResResisted reaches the message service");
	assert.equal(getTokenDictionary().get("RESOURCE"), "Fireball", "the RESOURCE token is written");
});

test("172's arms: the 8-character policy, the deplete loop and the 0xFFFFFFFF residue", () => {
	const h = handlers();
	const fn = h.get("Spell:Remove");
	const book = (copies, answer = true) => {
		const calls = { remove: [], deplete: 0 };
		return {
			calls,
			removeSpell: (res, onlyknown) => calls.remove.push([res, onlyknown]),
			countSpells: () => copies,
			haveSpell: () => {
				calls.deplete++;
				return answer;
			},
		};
	};
	const withBook = (b) => ({ spellbook: b, services: {} });

	// default arm: the length test only chooses the memorisation policy (:5266–5270). Most shipped
	// spell resrefs are 7 characters ("SPWI304"), so `onlyknown` is normally false.
	const seven = book(0);
	const fx = record(172, { Resource: "SPWI304", Parameter2: 0 });
	assert.equal(fn(null, withBook(seven), fx), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(seven.calls.remove, [["SPWI304", false]]);
	const eight = book(0);
	fn(null, withBook(eight), record(172, { Resource: "SPWI3040", Parameter2: 0 }));
	assert.deepEqual(eight.calls.remove, [["SPWI3040", true]]);
	// ... and a truncated resref cannot match the stored name (ResRef compares length first).
	assert.equal(resRefEquals("SPWI30", "SPWI304"), false);
	// a value that is not a case falls into default: the switch has arms 1 and 2 only.
	const three = book(0);
	fn(null, withBook(three), record(172, { Resource: "SPWI304", Parameter2: 3 }));
	assert.deepEqual(three.calls.remove, [["SPWI304", false]]);

	// arm 1: deplete until the book says no; at least one attempt (:5274–5276).
	const one = book(4, true);
	fn(null, withBook(one), record(172, { Resource: "SPWI304", Parameter2: 1 }));
	assert.equal(one.calls.deplete, 5, "countSpells + 1 bounds the do/while (rule 21)");
	const empty = book(0, false);
	fn(null, withBook(empty), record(172, { Resource: "SPWI304", Parameter2: 1 }));
	assert.equal(empty.calls.deplete, 1, "the do body always runs once");

	// arm 2: Parameter1 copies, and the persisted field keeps the post-decrement residue.
	const two = book(10, true);
	const counted = record(172, { Resource: "SPWI304", Parameter1: 5, Parameter2: 2 });
	fn(null, withBook(two), counted);
	assert.equal(two.calls.deplete, 5);
	assert.equal(counted.Parameter1, 0xffffffff);
	const zero = book(10, true);
	const none = record(172, { Resource: "SPWI304", Parameter1: 0, Parameter2: 2 });
	fn(null, withBook(zero), none);
	assert.equal(zero.calls.deplete, 0, "`while (fx->Parameter1--)` with 0 removes nothing");
	assert.equal(none.Parameter1, 0xffffffff, "but still decrements once");
});

test("172's deplete arms are bounded even when the book never reports an empty copy", () => {
	const h = handlers();
	const calls = { deplete: 0 };
	const greedy = {
		countSpells: () => 1 << 20,
		haveSpell: () => {
			calls.deplete++;
			return true;
		},
	};
	h.get("Spell:Remove")(
		null,
		{ spellbook: greedy, services: {} },
		record(172, {
			Resource: "SPWI304",
			Parameter2: 1,
		}),
	);
	assert.equal(calls.deplete, 1025, "min(countSpells, 1024) + 1 — rule 21, not an infinite loop");
	const arm2 = { deplete: 0 };
	const greedy2 = {
		countSpells: () => 0,
		haveSpell: () => {
			arm2.deplete++;
			return true;
		},
	};
	h.get("Spell:Remove")(
		null,
		{ spellbook: greedy2, services: {} },
		record(172, {
			Resource: "SPWI304",
			Parameter1: 1 << 20,
			Parameter2: 2,
		}),
	);
	assert.equal(arm2.deplete, 1024, "arm 2 clamps to the same ceiling");
});
