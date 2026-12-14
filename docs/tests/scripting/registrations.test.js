// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/scripting/registrations.md, "Building the tables": the six
// linking steps driven through the real port linker (initializeIEScript) on synthetic
// IDS tables. GameScript.cpp cites are in each title; the page's index-table counts
// live in registrations.tables.test.js, and the per-symbol tables in
// registrations/{actions,triggers,objects}.test.js — nothing here re-lists a symbol.
import assert from "node:assert/strict";
import test from "node:test";
import {
	AF_HAS_OBJECT,
	TF_CONDITION,
	TF_HAS_OBJECT,
} from "../../../packages/engine/src/core/GameScript/ScriptFlags.js";
import { initializeIEScript } from "../../../packages/engine/src/core/GameScript/ScriptTables.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { parseIds } from "../../../packages/engine/src/plugins/IDSImporter/IDSImporter.js";

const LAYOUT = `2DA V1.0
0
 DATA 1 2
OBJECT_IDS_COUNT 2 race gender
MAX_OBJECT_NESTING 2
EXTRA_PARAMETERS_COUNT 1`;

/** One linker run: synthetic IDS tables, injected links, recorded diagnostics. */
function build({
	trigger = "IDS",
	action = "IDS",
	object = "IDS",
	instant = "IDS",
	gemact = null,
	gemtrig = null,
	links = {},
	layout = LAYOUT,
} = {}) {
	const source = { trigger, action, object, instant, gemact, gemtrig };
	const symbols = new Map();
	for (const [name, text] of Object.entries(source)) {
		if (text !== null) symbols.set(name, parseIds(text, name));
	}
	const logs = [];
	const out = initializeIEScript({
		loadSymbol: (name) => symbols.get(name),
		loadTable: () => new Table(layout),
		links,
		log: (level, message) => logs.push([level, message]),
	});
	return { ...out, logs };
}

test("a shorter IDS token binds a longer registration, and the exact name wins first", () => {
	const wander = () => "wander";
	const alphabet = () => "alphabet";
	const alphabeta = () => "alphabeta";
	// FindLink (GameScript.cpp:1285–1299): the symbol's part before "(" is a prefix.
	const prefix = build({ action: "IDS\n9 Wan()", links: { actions: [["wander", wander]] } });
	assert.equal(prefix.runtime.actions[9], wander);
	// The page's documented deviation: an exact name is preferred before the
	// prefix scan, whatever the link order.
	const exact = build({
		action: "IDS\n9 Alphabet()",
		links: {
			actions: [
				["alphabeta", alphabeta],
				["alphabet", alphabet],
			],
		},
	});
	assert.equal(exact.runtime.actions[9], alphabet);
	// Without an exact name, the first registration in source order wins.
	const first = build({
		action: "IDS\n9 Alphab()",
		links: {
			actions: [
				["alphabet", alphabet],
				["alphabeta", alphabeta],
			],
		},
	});
	assert.equal(first.runtime.actions[9], alphabet);
});

test("the first spelling keeps the slot and a second one cannot add its object flag", () => {
	const alpha = () => "alpha";
	const beta = () => "beta";
	const { runtime, logs } = build({
		action: "IDS\n9 Alpha()\n9 Beta(O:Target*)",
		links: {
			actions: [
				["alpha", alpha],
				["beta", beta],
			],
		},
	});
	// GameScript.cpp:1460–1470 — an occupied slot keeps its handler and flags.
	assert.equal(runtime.actions[9], alpha);
	assert.equal(runtime.actionFlags[9] & AF_HAS_OBJECT, 0);
	assert.ok(
		logs.some(
			([level, message]) => level === "warning" && message.includes("is in collision with"),
		),
		JSON.stringify(logs),
	);
});

test("an unbound name leaves the slot free for a later spelling; only an unbound slot warns", () => {
	const hit = () => "hit";
	const resolved = build({
		action: "IDS\n10 Miss()\n10 Hit()",
		links: { actions: [["hit", hit]] },
	});
	// GameScript.cpp:1497 — the first row stays unresolved, the retry pass sees 10 bound.
	assert.equal(resolved.runtime.actions[10], hit);
	assert.ok(
		!resolved.logs.some(([, message]) =>
			message.includes("Couldn't assign function to action: 10"),
		),
	);
	const lonely = build({ action: "IDS\n11 Nope()", links: { actions: [["hit", hit]] } });
	assert.equal(lonely.runtime.actions[11], undefined);
	assert.ok(
		lonely.logs.some(
			([level, message]) =>
				level === "warning" && message.includes("Couldn't assign function to action: 11 nope()"),
		),
		JSON.stringify(lonely.logs),
	);
});

test("trigger ids mask to fourteen bits and 0x4000 becomes TF_CONDITION", () => {
	const alpha = () => 1;
	const beta = () => 0;
	const { runtime, logs } = build({
		trigger: "IDS\n16401 Alphatrig(O:Target*)\n19 Betatrig()\n300 Alphatrig()",
		links: {
			triggers: [
				["alphatrig", alpha],
				["betatrig", beta],
			],
		},
	});
	// GameScript.cpp:1394–1418 — 16401 & 0x3fff = 17, plus the condition and the o: bits.
	assert.equal(runtime.triggers[17], alpha);
	assert.equal(runtime.triggerFlags[17], TF_CONDITION | TF_HAS_OBJECT);
	assert.equal(runtime.triggers[19], beta);
	assert.equal(runtime.triggerFlags[19], 0);
	// 300 is at the MAX_TRIGGERS limit, so it is rejected before any lookup.
	assert.equal(runtime.triggers[300], undefined);
	assert.ok(logs.some(([level, message]) => level === "error" && message.includes("Trigger 300")));
});

test("AF_FILE_MASK gates the override message but does not truncate the flags", () => {
	const same = () => "same";
	const override = (flags) =>
		build({
			action: "IDS\n9 Alpha()",
			gemact: "IDS\n9 Alphabet()",
			links: {
				actions: [
					["alpha", same, 4],
					["alphabet", same, flags],
				],
			},
		});
	// Same handler, high bits only: GameScript.cpp:1571 compares
	// (flags & AF_FILE_MASK) on both sides, so nothing is reported …
	const quiet = override(0x2004);
	assert.ok(
		!quiet.logs.some(([, message]) => message.includes("overrides existing action")),
		JSON.stringify(quiet.logs),
	);
	// … yet :1585 assigns the whole word, AF_SCR_INSTANT included.
	assert.equal(quiet.runtime.actionFlags[9], 0x2004);
	// A difference inside the mask is reported.
	const louder = override(8);
	assert.ok(louder.logs.some(([, message]) => message.includes("overrides existing action")));
	assert.equal(louder.runtime.actionFlags[9], 8);
});

test("identifier fields need full equality, unlike opcode names", () => {
	const layout = (name) =>
		`2DA V1.0\n0\n DATA 1 2\nOBJECT_IDS_COUNT 1 ${name}\nMAX_OBJECT_NESTING 1`;
	const exact = build({ layout: layout("gender") });
	assert.equal(typeof exact.layout.idTargets[0], "function");
	// FindIdentifier (GameScript.cpp:1300–1311) compares the whole name plus its NUL.
	const prefix = build({ layout: layout("gen") });
	assert.equal(prefix.layout.idTargets[0], undefined);
	assert.ok(prefix.logs.some(([, message]) => message.includes("Couldn't assign ids target: gen")));
});

test("a null registration blocks nothing, warns nothing, and frees the slot", () => {
	// GameScript.cpp:1409–1418 — FindLink returns the *entry* for a table row whose
	// function is NULL (`{ "nexttriggerobject", NULL, 0 }`, :305). Upstream stores the
	// null and does not push the row into the missing list, so `triggers[i]` stays
	// falsy and the next row with the same id binds; no "couldn't assign" line is due.
	const late = () => 1;
	// Alone, the row binds the null and is silent: upstream never pushes it into the
	// missing list, so no "couldn't assign" line is due (the mutant that drops the null
	// bind reports one).
	const solo = build({ action: "IDS\n12 Marker()", links: { actions: [["marker", null]] } });
	assert.equal(solo.runtime.actions[12], null);
	assert.ok(
		!solo.logs.some(([, message]) => message.toLowerCase().includes("marker")),
		JSON.stringify(solo.logs),
	);
	// With a second spelling at the same id, the null leaves the slot free and the next
	// row binds it — and still nothing is logged for the first row.
	const bound = build({
		action: "IDS\n12 Marker()\n12 Real()",
		links: {
			actions: [
				["marker", null],
				["real", late],
			],
		},
	});
	assert.equal(bound.runtime.actions[12], late);
	assert.ok(
		!bound.logs.some(([, message]) => message.toLowerCase().includes("marker")),
		JSON.stringify(bound.logs),
	);
	// Positive control: a name with no registration at all reaches the missing list and
	// does warn, so the silence above is the null-entry rule and not a dropped message.
	const lonely = build({ action: "IDS\n13 Ghost()", links: { actions: [["real", late]] } });
	assert.equal(lonely.runtime.actions[13], undefined);
	assert.ok(
		lonely.logs.some(
			([level, message]) =>
				level === "warning" && message.includes("Couldn't assign function to action: 13 ghost()"),
		),
		JSON.stringify(lonely.logs),
	);
});

test("NextTriggerObject records the masked GEMTRIG id before the function check", () => {
	// GameScript.cpp:1592,1601–1606 — SetupOverrideTriggers resets the marker, masks the
	// row, and compares the whole prototype string with stricmp *before* FindLink, so a
	// null registration (:305) still records its id.
	const marker = build({ gemtrig: "IDS\n16512 NextTriggerObject(O:Object*)" });
	assert.equal(marker.nextTriggerObjectID, 16512 & 0x3fff);
	assert.equal(marker.runtime.triggers[16512 & 0x3fff], null);
	// The compare is the whole prototype: another argument list is not the marker.
	const spelling = build({ gemtrig: "IDS\n225 NextTriggerObject(O:Object)" });
	assert.equal(spelling.nextTriggerObjectID, 0);
	// A fresh run starts from zero, so the marker cannot leak between profiles.
	assert.equal(build({ gemtrig: "IDS\n226 Nothing()" }).nextTriggerObjectID, 0);
});
