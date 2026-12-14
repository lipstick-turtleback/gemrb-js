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
	destructuredCalls,
	facadeArities,
	HOST_OVERRIDABLE_BINDINGS,
	imports,
	liftedJudgement,
	overflows,
	PARSE_FLOOR,
	parenBody,
	stripComments,
	UNDECIDED_SEAMS,
	unparsed,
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

test("a bare-reference entry takes the arity of the function it names, not nothing", () => {
	// ledger ARITY-COV-1: 39 of the 278 names are written this way (GUIScript.js:3252).
	const text = [
		"\tChangeContainerItem: changeContainerItem,",
		"\tDragItem: dragItem,",
		"",
		"export function changeContainerItem(gs, globalId, slot, action) {",
		"\treturn null;",
		"}",
		"export function dragItem(gs, pc, slot) {",
		"\treturn null;",
		"}",
	].join("\n");
	assert.deepEqual(
		[...bindingArities(text)],
		[
			["ChangeContainerItem", 3],
			["DragItem", 2],
		],
	);
});

test("a string alias takes the arity of the facade seam it names", () => {
	// ledger ARITY-COV-1: 64 names are aliases; `callAlias` forwards the arguments unchanged.
	const bindings = [
		'\tLoadWindow: "loadWindow",',
		'\tGetOption: "getOption",',
		'\tSaveGame: "saveGame",',
		"\tLog: (gs, message) => message,",
	].join("\n");
	const facade = [
		"\tfunction guiScriptSvc() {",
		"\t\tconst svc = {",
		"\t\t\tloadWindow(id, pack, pos) {",
		"\t\t\t\treturn id;",
		"\t\t\t},",
		"\t\t\tgetOption: (name) => name,",
		"\t\t\tsaveGame:",
		"\t\t\t\thostServices?.saveGame ??",
		"\t\t\t\t((save, name) => save),",
		"\t\t\t...coreSeams,",
		"\t\t};",
		"\t\treturn installPythonBindings(svc);",
		"\t}",
		"\tconst coreSeams = {",
		"\t\tlog: (message) => message,",
		"\t\tfeats: new Proxy({}, {}),",
		"\t};",
	].join("\n");
	const arities = bindingArities(bindings, facade);
	assert.deepEqual(
		[...arities].sort(),
		[
			["GetOption", 1],
			["LoadWindow", 3],
			["Log", 1],
		],
		"a host-overridable seam (saveGame) is left out rather than guessed",
	);

	const measured = facadeArities(facade);
	assert.deepEqual(
		measured.undecided.sort((a, b) => a.name.localeCompare(b.name)),
		[
			{ name: "feats", why: "opaque" },
			{ name: "saveGame", why: "host" },
		],
		"each undecided name carries the reason it cannot be read",
	);
});

test("a shorthand seam is followed one hop into the module that exports it", () => {
	// `setFeature,` inside the facade is the imported function; boot.js is written this way.
	const facade = [
		"import {",
		"\tsetFeature,",
		'} from "../../core/Interface.js";',
		"",
		"\tfunction guiScriptSvc() {",
		"\t\tconst svc = {",
		"\t\t\tsetFeature,",
		"\t\t\troll: interfaceRoll,",
		"\t\t};",
		"\t\treturn svc;",
		"\t}",
	].join("\n");
	const modules = new Map([
		["../../core/Interface.js", "export function setFeature(flag) {\n\treturn flag;\n}\n"],
	]);
	const read = (path) => modules.get(path) ?? null;
	assert.deepEqual(
		[...facadeArities(facade, read).arities],
		[["setFeature", 1]],
		"the import is followed; an unimported name is not invented",
	);
	assert.deepEqual(
		facadeArities(facade).undecided.map((row) => [row.name, row.why]),
		[
			["setFeature", "import"],
			["roll", "reference-target"],
		],
		"without a reader the same names are reported, never silently dropped",
	);
	assert.deepEqual(imports(facade), [
		{ local: "setFeature", exported: "setFeature", from: "../../core/Interface.js" },
	]);
});

test("an unparsed call is counted, grouped by name and sampled — not skipped", () => {
	const arities = new Map([["A", 1]]);
	const sites = calls("svc.A(1)\nsvc.B(1)\nsvc.B(2)\nsvc.A(1, 2)");
	const report = unparsed(arities, sites, "GUIFoo.js");
	assert.deepEqual(
		[report.total, report.answered, report.rate],
		[4, 2, 0.5],
		"the answered share is the parse rate",
	);
	assert.deepEqual(report.names, [{ name: "B", count: 2, sample: { file: "GUIFoo.js", line: 2 } }]);
	assert.deepEqual(unparsed(arities, [], "GUIFoo.js").rate, 1, "an empty file is fully parsed");
});

test("the floor is the measurement, and the allowlists are explicit", () => {
	// Measured on the wave-18 tree: 1265 sites (four were inside comments), all resolved;
	// see PARSE_FLOOR's comment.
	assert.equal(PARSE_FLOOR, 1);
	assert.deepEqual([...HOST_OVERRIDABLE_BINDINGS].sort(), [
		"DeleteSaveGame",
		"LoadMusicPL",
		"SaveConfig",
		"SaveGame",
	]);
	assert.ok(UNDECIDED_SEAMS.size > 0, "the facade allowlist is not empty");
	for (const [name, why] of UNDECIDED_SEAMS)
		assert.ok(
			[
				"accessor",
				"ambiguous",
				"host",
				"import",
				"opaque",
				"property",
				"reference-target",
			].includes(why),
			`${name} carries an unknown reason: ${why}`,
		);
});

test("a binding lifted out of the facade is counted by name, and its sites by `calls()` alone", () => {
	// GUISTORE.js lifts `getString` and calls it 50 times, always unqualified: `calls()` sees
	// none of them, which is why `liftedJudgement` below translates them.
	const text = [
		"const { getString, loadWindow: win } = svc;",
		"const a = getString(1);",
		"const b = getString(2, 3);",
		"const c = win(4);",
		"const d = svc.getString(5);",
		"const e = other.getString(6);",
	].join("\n");
	assert.deepEqual(destructuredCalls(text), { names: ["getString", "win"], calls: 3 });
	assert.deepEqual(destructuredCalls("svc.A(1)"), { names: [], calls: 0 });
});

test("a lifted binding is judged against the member it names, at its own line", () => {
	// The GUISTORE shape: `const { getString } = svc;` then `getString(...)` unqualified. The
	// facade's own `getString(gs, str)` takes one script argument, so the two-argument call is an
	// overflow — and it is reported at the call site, not at the destructuring.
	const text = [
		"const { getString, getSpell: spell } = svc;",
		"const a = getString(1, 2);",
		"const b = spell(3);",
		"const c = other.getString(4, 5);", // a different object's method: not this lift
	].join("\n");
	const answered = new Map([
		["getString", 1],
		["getSpell", 2],
	]);
	const judgement = liftedJudgement(text, answered);
	assert.equal(judgement.total, 2);
	assert.equal(judgement.judged, 2);
	assert.deepEqual(
		judgement.sites.map((site) => [site.local, site.name, site.args, site.line]),
		[
			["getString", "getString", 2, 2],
			["spell", "getSpell", 1, 3],
		],
	);
	assert.deepEqual(overflows(answered, judgement.sites), [
		{ file: "", line: 2, name: "getString", args: 2, allowed: 1 },
	]);
});

test("a name the module declares itself shadows the lift and stays unjudged, with its reason", () => {
	const text = [
		"const { getString } = svc;",
		"function getString(a, b, c) {",
		"\treturn a;",
		"}",
		"const a = getString(1, 2, 3);",
	].join("\n");
	const judgement = liftedJudgement(text, new Map([["getString", 1]]));
	assert.equal(judgement.total, 1, "the declaration is not a call site");
	assert.equal(judgement.judged, 0, "a shadowed name is not the facade's function");
	assert.deepEqual(judgement.unjudged, [
		{ local: "getString", member: "getString", reason: "shadowed", sites: 1 },
	]);
	assert.deepEqual(overflows(new Map([["getString", 1]]), judgement.sites), []);
});

test("a call inside a comment is not a call site, and line numbers survive the stripping", () => {
	const text = [
		"const { getString } = svc;",
		"// getString(1, 2, 3) — the oracle's note, not a call",
		"/* getString(4, 5); */",
		"const a = getString(6);",
	].join("\n");
	const judgement = liftedJudgement(text, new Map([["getString", 1]]));
	assert.equal(judgement.total, 1, "only the real call counts");
	assert.equal(judgement.sites[0].line, 4);
	assert.equal(stripComments(text).split("\n").length, text.split("\n").length);
	assert.equal(stripComments("a // b").trimEnd(), "a");
});

test("two facade literals that disagree about an arity are ambiguous, not guessed", () => {
	// `getSpell` is `(ref)` in the GUI facade and `(ref, silent)` in a services bag; object
	// spreads resolve by position, which this scan does not model, so the name must drop out.
	const text = [
		"\tfunction guiScriptSvc() {",
		"\t\treturn {",
		"\t\t\tgetSpell: (ref) => ref,",
		"\t\t\tkeep: (a, b) => a,",
		"\t\t};",
		"\t}",
		"\tconst scriptCoreSeams = {",
		"\t\tgetSpell: (ref, silent) => ref,",
		"\t};",
	].join("\n");
	const { arities, undecided } = facadeArities(text);
	assert.equal(arities.has("getSpell"), false);
	assert.deepEqual(
		undecided.filter((row) => row.name === "getSpell"),
		[{ name: "getSpell", why: "ambiguous" }],
	);
	assert.equal(arities.get("keep"), 2, "a settled name is still answered");
});
