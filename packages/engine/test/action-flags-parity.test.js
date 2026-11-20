// Every script action's flags (AF_BLOCKING, AF_ALIVE, AF_MERGESTRINGS, ...) match GemRB's
// actionnames table (GameScript.cpp). The effective link is the first one in the order
// ScriptTables builds them. 45 had drifted to 0 — e.g. IncrementGlobal lost AF_MERGESTRINGS,
// so dialog-compiled IncrementGlobal("X","GLOBAL",1) never merged its scope; Face/Formation/
// DropItem lost AF_BLOCKING and ended on their first tick. Needs the local GemRB checkout.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { dialogActionLinks } from "../src/core/GameScript/DialogLinks.js";
import { journalActionLinks } from "../src/core/GameScript/JournalLinks.js";
import * as flags from "../src/core/GameScript/ScriptFlags.js";
import { actionLinks } from "../src/core/GameScript/ScriptLinks.js";
import { travelActionLinks } from "../src/core/GameScript/TravelLinks.js";
import { variableActionLinks } from "../src/core/GameScript/VariableLinks.js";

const SRC = new URL(
	"../../../_blobs_/gemrb-master/gemrb/core/GameScript/GameScript.cpp",
	import.meta.url,
).pathname;

test("action flags match GemRB's actionnames table", {
	skip: existsSync(SRC) ? false : "the local GemRB checkout (_blobs_/gemrb-master) is absent",
}, () => {
	const links = [
		...actionLinks,
		...actionLinksBatch,
		...variableActionLinks,
		...dialogActionLinks,
		...journalActionLinks,
		...travelActionLinks,
	];
	const text = readFileSync(SRC, "utf8");
	const start = text.indexOf("static const ActionLink actionnames[]");
	const table = text.slice(start, text.indexOf("};", start));
	const wrong = [];
	for (const [, name, spec] of table.matchAll(/\{ "(\w+)", [^,]+, ([^}]*?) \}/g)) {
		const want = spec
			.split("|")
			.map((x) => x.trim())
			.filter((x) => x && x !== "0")
			.reduce((acc, x) => acc | flags[x], 0);
		const link = links.find(([l]) => l === name.toLowerCase());
		if (link && (link[2] ?? 0) !== want) wrong.push(`${name}: ${link[2] ?? 0} != ${spec}`);
	}
	assert.deepEqual(wrong, []);
});
