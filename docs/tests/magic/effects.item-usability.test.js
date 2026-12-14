// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/effects.md §5, the `Usability:ItemUsability` row: op 0x13f is a
// **marker** opcode. It decides only whether the block applies and records the answer in
// `Parameter3`; nothing here removes an item or blocks an action.
// Oracle spans:
//  - `fx_item_usability` FXOpcodes.cpp:8159–8194 — type 10 is the long name (`ieStrRef::INVALID`
//    means "exportable PCs", via `MC_EXPORTABLE`), type 11 is the scripting name (empty Resource
//    means the same exportable arm, else `fx->Resource == target->GetScriptName()`), anything else
//    is `EffectQueue::match_ids`; then `Power == 0 && match` or `Power == 1 && !match` sets the
//    marker; FX_APPLIED always.
//  - the comparison: `ResRef` is `FixedSizeString<8, strnicmp>` and `ieVariable` is
//    `FixedSizeString<32, strnicmp>` (ie_types.h:103–104); `operator==(StringView)` requires
//    `sv.length() == length()` and compares with `strnicmp` (CString.h:187–193). The port uses
//    `variableEquals` (both strings sliced to 32, lowercased) — see the last test for why that is
//    not a divergence on any record-reachable input.
// Numbers are literals: MC_EXPORTABLE 0x800 (ie_stats.h:188), IE_MC_FLAGS 215 (ie_stats.h:514).
import assert from "node:assert/strict";
import test from "node:test";
import { buildFxOpcodes, Effect } from "../../../packages/engine/src/index.js";
import {
	CRE_EFFECT_V2_SIZE,
	decodeCreEffect,
} from "../../../packages/engine/src/plugins/EFFImporter/EFFImporter.js";

const IE_MC_FLAGS = 215; // ie_stats.h:514
const IE_CLASS = 232; // ie_stats.h:533
const MC_EXPORTABLE = 0x800; // ie_stats.h:188
const APPLIED = 1;

const handler = (ctx = {}) =>
	new Map(
		buildFxOpcodes({ getString: (ref) => `str${ref}`, ...ctx }).map((d) => [d.name, d.fn]),
	).get("Usability:ItemUsability");

/** A target whose long name and script name are settable, plus one CLASS stat. */
function actor({ scriptName = "", longName = "", mcFlags = 0, klass = 0 } = {}) {
	return {
		Modified: {},
		getScriptName: () => scriptName,
		getLongName: () => longName,
		getStat: (stat) => (stat === IE_MC_FLAGS ? mcFlags : 0),
		getActiveClass: () => klass,
		getClassMask: () => 0,
	};
}

const fx = (Parameter1, Parameter2, extra = {}) =>
	Object.assign(new Effect(), { Parameter1, Parameter2, Power: 0 }, extra);

test("the marker polarity: Power 0 blocks a match, Power 1 restricts to it", () => {
	const h = handler();
	const vectors = [
		// [Power, script name, marked?]
		[0, "spin1010", true], // match + Power 0 → the matching creature cannot use it
		[0, "other", false],
		[1, "spin1010", false], // Power 1 inverts: only the non-matching are blocked
		[1, "other", true],
	];
	for (const [power, scriptName, marked] of vectors) {
		const target = actor({ scriptName });
		const record = fx(0, 11, { Resource: "SPIN1010", Power: power });
		assert.equal(h(null, target, record), APPLIED, "always FX_APPLIED");
		assert.equal(record.Parameter3 === 1, marked, `Power ${power}, script ${scriptName}`);
	}
	// Non-matching with Power 0 leaves the marker at its zero default.
	const untouched = fx(0, 11, { Resource: "SPIN1010" });
	handler()(null, actor({ scriptName: "nope" }), untouched);
	assert.equal(untouched.Parameter3, 0);
});

test("the scripting-name arm is 8-wide on the resref side and case-insensitive", () => {
	const h = handler();
	const drive = (resource, scriptName) => {
		const record = fx(0, 11, { Resource: resource, Power: 1 });
		h(null, actor({ scriptName }), record);
		// Power 1: no marker means the names matched
		return record.Parameter3 !== 1;
	};
	assert.equal(drive("SPIN1010", "spin1010"), true, "case differs, length equal");
	assert.equal(drive("SPIN1010", "SPIN1010"), true);
	assert.equal(drive("SPIN1010", "spin101"), false, "7 vs 8: a length mismatch never matches");
	assert.equal(drive("SPIN1010", "spin10100"), false, "9 vs 8, same prefix: still no match");
	// Empty Resource is not "matches the empty name" — it selects exportable PCs.
	const record = fx(0, 11, { Resource: "", Power: 1 });
	h(null, actor({ scriptName: "anything", mcFlags: MC_EXPORTABLE }), record);
	assert.equal(record.Parameter3, 0, "exportable + Power 1 → matched");
	const npc = fx(0, 11, { Resource: "", Power: 1 });
	h(null, actor({ scriptName: "anything", mcFlags: 0 }), npc);
	assert.equal(npc.Parameter3, 1, "non-exportable + Power 1 → marker set");
});

test("type 10 is the long name, and 0xffffffff selects exportable PCs", () => {
	const h = handler();
	const named = fx(4001, 10, { Power: 0 });
	h(null, { ...actor({ longName: "str4001" }), Modified: {} }, named);
	assert.equal(named.Parameter3, 1, "the long name matched (ctx.getString is identity here)");
	const other = fx(4001, 10, { Power: 0 });
	h(null, { ...actor({ longName: "someone else" }), Modified: {} }, other);
	assert.equal(other.Parameter3, 0);
	const invalid = fx(0xffffffff, 10, { Power: 1 });
	h(null, actor({ mcFlags: MC_EXPORTABLE }), invalid);
	assert.equal(invalid.Parameter3, 0, "the exportable arm, not a name compare");
});

test("any other type is the IDS table, not a name", () => {
	const record = fx(5, 5, { Power: 0 }); // CLASS, value 5
	handler()(null, actor({ klass: 5 }), record);
	assert.equal(record.Parameter3, 1, "match_ids(CLASS) matched");
	const miss = fx(6, 5, { Power: 0 });
	handler()(null, actor({ klass: 5 }), miss);
	assert.equal(miss.Parameter3, 0);
});

test("a resref field cannot carry more than eight characters, so 32-wide compare is not looser", () => {
	// The port compares with `variableEquals` (both sides sliced to 32). The oracle compares an
	// 8-byte ResRef with a 32-byte ieVariable. The two rules can only differ for a Resource longer
	// than 8 characters — and the record format cannot produce one: the field is
	// `ReadRTrimString(8)` (DataStream.h:36), here and in SPL/ITM features alike.
	const bytes = new Uint8Array(CRE_EFFECT_V2_SIZE);
	// V2 layout: 8 header bytes, then opcode/target/power/p1/p2 (@8–@24), timing words,
	// duration, probabilities — the resource is @40 (EFFImporter.cpp:117–130).
	for (let i = 0; i < 12; i++) bytes[40 + i] = "ABCDEFGHIJKL".charCodeAt(i);
	const decoded = decodeCreEffect(bytes);
	assert.equal(decoded.resource, "ABCDEFGH", "12 bytes in, 8 characters out");
	// And the handler then compares like the oracle: an 8-char resref against a 12-char name is a
	// length mismatch on both sides, so both mark it as "no match".
	const record = fx(0, 11, { Resource: "ABCDEFGH", Power: 1 });
	handler()(null, actor({ scriptName: "abcdefghijkl" }), record);
	assert.equal(record.Parameter3, 1, "length mismatch → no match → marker under Power 1");
});
