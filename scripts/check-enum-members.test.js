// SPDX-License-Identifier: GPL-2.0-or-later
// check-enum-members.test.js — pins the undefined-constant guard.
//
// The fixtures reproduce the r2239–r2240 defects in their own shapes: a stat read through a
// misspelled key (`IE.CLASS`), a bit OR'd from the wrong enum (`ViewFlags.Borderless`), a
// constant defaulted with `?? 0`. The parsing cases that matter: an enum name inside a string
// or comment is not a read (`SClassID.js` in an import path was the first false positive), an
// assignment target is not a read, and a non-enum export (a service bag) is never judged.

import assert from "node:assert/strict";
import test from "node:test";
import { isEnumLike, namedImports, scanSource } from "./check-enum-members.mjs";

const IE = Object.freeze({ IE_CLASS: 232, IE_SEX: 35 });
const ViewFlags = Object.freeze({ IgnoreEvents: 4 });
const exports = { "./ie_stats.js": { IE }, "./View.js": { ViewFlags, svc: { run() {} } } };
const resolve = (spec, name) => exports[spec]?.[name];

test("a misspelled stat key is reported with its line (CHU-83's IE.CLASS)", () => {
	const src = 'import { IE } from "./ie_stats.js";\n\nconst c = pc.getStat(IE.CLASS);\n';
	assert.deepEqual(scanSource(src, resolve), [
		{ line: 3, local: "IE", member: "CLASS", spec: "./ie_stats.js" },
	]);
});

test("a bit from the wrong enum and a `?? 0` default are both reads (CHU-85, CHU-84)", () => {
	const src = [
		'import { ViewFlags } from "./View.js";',
		'import { IE as Stats } from "./ie_stats.js";',
		"win.setFlags(ViewFlags.Borderless | ViewFlags.IgnoreEvents);",
		"const book = Stats.IE_IWD2_SPELL_BARD ?? 0;",
	].join("\n");
	const rows = scanSource(src, resolve).map((r) => `${r.line}:${r.local}.${r.member}`);
	assert.deepEqual(rows, ["3:ViewFlags.Borderless", "4:Stats.IE_IWD2_SPELL_BARD"]);
});

test("defined keys, strings, comments and assignments are not reported", () => {
	const src = [
		'import { IE } from "./ie_stats.js";',
		"const a = IE.IE_CLASS;",
		'const s = "IE.CLASS in a string";',
		"// IE.CLASS in a comment",
		"/* IE.CLASS */",
		"IE.EXTRA = 1;",
		"if (IE.IE_SEX === 1) {}",
	].join("\n");
	assert.deepEqual(scanSource(src, resolve), []);
});

test("a longer identifier or a property chain is not the imported name", () => {
	const src = 'import { IE } from "./ie_stats.js";\nconst x = BIGIE.CLASS + obj.IE.CLASS;\n';
	assert.deepEqual(scanSource(src, resolve), []);
});

test("only enum-like exports are judged; service bags and unknown imports are skipped", () => {
	const src = 'import { svc, Missing } from "./View.js";\nsvc.anything(); Missing.X;\n';
	assert.deepEqual(scanSource(src, resolve), []);
	assert.equal(isEnumLike(IE), true, "frozen");
	assert.equal(isEnumLike({ a: 1, b: "x" }), true, "a plain object of primitives");
	assert.equal(isEnumLike({ run() {} }), false, "holds a function");
	assert.equal(isEnumLike([1, 2]), false, "an array");
	assert.equal(isEnumLike(null), false);
});

test("namedImports reads aliases and skips default", () => {
	assert.deepEqual(namedImports('import { A, B as C, default as D } from "../x.js";'), [
		{ local: "A", name: "A", spec: "../x.js" },
		{ local: "C", name: "B", spec: "../x.js" },
	]);
});
