// SPDX-License-Identifier: GPL-2.0-or-later
// The script-call arity gate's parser. R20-TEST-03 asked for this instrument: a stub that took
// three parameters where the binding takes four silently dropped `ex`, and nothing saw it. The
// gate reads the production side, so what it must be trusted on is the counting.
import assert from "node:assert/strict";
import test from "node:test";
import {
	bindingArities,
	calls,
	countItems,
	overflows,
	parenBody,
} from "./check-script-call-arity.mjs";

test("a parameter list counts its defaults, its rest parameter and its line breaks", () => {
	const table = [
		"\tA: (gs) => {},", // no script arguments
		"\tB: (gs, one) => {},",
		"\tC: (_gs, one, two = 2, three = null) => {},",
		"\tD: (gs, ...rest) => {},",
		"\tE: (\n\t\tgs,\n\t\tone,\n\t\ttwo,\n\t) => {},", // the formatter's multi-line shape
	].join("\n");
	const arities = bindingArities(table);
	assert.deepEqual(
		[...arities],
		[
			["A", 0],
			["B", 1],
			["C", 3],
			["D", Number.POSITIVE_INFINITY],
			["E", 2],
		],
	);
});

test("a trailing comma is formatting, not an argument", () => {
	assert.equal(countItems("a, b, c, d"), 4);
	assert.equal(countItems("a, b, c, d,"), 4);
	assert.equal(countItems("pc,\n\tIE.X,\n\t0,\n"), 3);
	assert.equal(countItems(""), 0);
});

test("commas inside a nested call, an array or a string do not split the list", () => {
	assert.equal(countItems("pc, get(pc, IE.X, 1) + 3, 0"), 3);
	assert.equal(countItems("[1, 2, 3], {a: 1, b: 2}"), 2);
	assert.equal(countItems('"one, two", other'), 2);
	assert.equal(countItems("`a, b`, c"), 2);
});

test("parenBody stops at the matching parenthesis, not the first one", () => {
	const text = "f(a, g(b, c), d) rest";
	assert.equal(parenBody(text, 1).body, "a, g(b, c), d");
});

test("a call site passing more than the binding declares is reported with file and line", () => {
	const arities = bindingArities("\tGetAbilityBonus: (gs, stat, column, value, ex = 0) => {},");
	const text =
		"const ga = (stat, col) => svc.GetAbilityBonus(stat, col, pc.getStat(stat));\n" +
		"const strength = (col) => svc.GetAbilityBonus(IE.IE_STR, col, str, ex);\n" +
		"const over = () => svc.GetAbilityBonus(IE.IE_STR, col, str, ex, 2);\n";
	const bad = overflows(arities, calls(text), "GUIRECCommon.js");
	assert.deepEqual(bad, [
		{ file: "GUIRECCommon.js", line: 3, name: "GetAbilityBonus", args: 5, allowed: 4 },
	]);
});

test("a name that is not a binding is ignored, so svc.* helpers stay legal", () => {
	const arities = bindingArities("\tA: (gs) => {},");
	const bad = overflows(arities, calls("svc.NotABinding(1, 2, 3)"));
	assert.deepEqual(bad, []);
});

test("a table with no binding is a parse failure, not a clean run", () => {
	assert.equal(bindingArities("").size, 0);
});
