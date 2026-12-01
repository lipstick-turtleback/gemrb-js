// Every script trigger's flags (TF_CONDITION, TF_SAVED, TF_MERGESTRINGS, TF_MISSING_OBJECT)
// match GemRB's triggernames table (GameScript.cpp:56–484). Those flags decide whether a
// trigger is a condition, gets saved/reloaded, merges its string scope (IncrementGlobal
// style) and which object-resolution mode it uses, so a drifted row silently changes
// behaviour with no other failing test. The action side has had this pin since r1500;
// this is the trigger twin (W10-GS-1). Needs the local GemRB checkout.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { dialogTriggerLinks } from "../src/core/GameScript/DialogLinks.js";
import * as flags from "../src/core/GameScript/ScriptFlags.js";
import { triggerLinks } from "../src/core/GameScript/ScriptLinks.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { variableTriggerLinks } from "../src/core/GameScript/VariableLinks.js";

const SRC = new URL(
	"../../../_blobs_/gemrb-master/gemrb/core/GameScript/GameScript.cpp",
	import.meta.url,
).pathname;

test("trigger flags match GemRB's triggernames table", {
	skip: existsSync(SRC) ? false : "the local GemRB checkout (_blobs_/gemrb-master) is absent",
}, () => {
	const links = [
		...triggerLinks,
		...statTriggerLinks,
		...variableTriggerLinks,
		...dialogTriggerLinks,
	];
	const text = readFileSync(SRC, "utf8");
	const start = text.indexOf("static const TriggerLink triggernames[]");
	assert.ok(start >= 0, "GameScript.cpp still carries the triggernames table");
	const table = text.slice(start, text.indexOf("};", start));
	let seen = 0;
	const wrong = [];
	const missing = [];
	for (const [, name, spec] of table.matchAll(/\{ "(\w+)", [^,]+, ([^}]*?) \}/g)) {
		seen++;
		const want = spec
			.split("|")
			.map((x) => x.trim())
			.filter((x) => x && x !== "0")
			.reduce((acc, x) => acc | flags[x], 0);
		const link = links.find(([l]) => l === name.toLowerCase());
		if (!link) missing.push(name);
		else if ((link[2] ?? 0) !== want) wrong.push(`${name}: ${link[2] ?? 0} != ${spec}`);
	}
	// The table is the whole surface: 425 rows in the audited checkout (W10-GS-1).
	assert.ok(seen >= 400, `parsed ${seen} triggernames rows`);
	assert.deepEqual(missing, [], "every trigger symbol has a port link");
	assert.deepEqual(wrong, [], "every trigger link carries the oracle's flags");
});
