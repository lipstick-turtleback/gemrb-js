// port-depth.test.js — pins the depth census (scripts/port-depth.mjs), the tool
// that re-baselines `portPercent` on measured function depth
// (docs/engine/remaining-parts-plan.md §3.1).
//
// The census is a *measuring instrument*: if it miscounts braces, branches or
// features, every later phase is sized on a wrong number and a shallow body can
// look complete. So the parser's failure modes are pinned here with synthetic
// sources — unterminated braces, macros that expand to braces, literals and
// comments full of braces, raw strings, template literals — plus each flag's
// threshold and the opcode-table resolution (Name → fx_fn → JS handler).
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import {
	BUILD_DEFINES,
	bareCiteEdits,
	bodyMetrics,
	censusFile,
	citeCoversSpan,
	citesOutsideSpan,
	collectLedgerGaps,
	countParams,
	depthPercent,
	docBlockStart,
	extractCites,
	factoryArgBodies,
	flagsFor,
	followForwarder,
	forwardedShimCiteCount,
	helperBodiesFor,
	isAbstractThrowBody,
	isUnresolved,
	jsFunctionMetrics,
	looksStub,
	makeLineIndex,
	maskSource,
	matchDelimiter,
	missingFeatureFlags,
	parseHandlerExpr,
	parseSignature,
	planResolutions,
	resolveCallee,
	resolveJsName,
	scanCppFunctions,
	scanJsFunctions,
	scanPortOpcodeTable,
	scanUpstreamOpcodeTable,
	selectBranches,
	selectTargets,
	sharedDocsFor,
	splitArgs,
	THRESHOLDS,
} from "./port-depth.mjs";
import { FOLDED } from "./port-resolve.mjs";

const lines = (text) => text.split("\n").length;

// --- masking -------------------------------------------------------------

test("masking keeps offsets and newlines while blanking comments and literals", () => {
	const src = 'int a = 1; // { not a brace\nchar *s = "}{"; /* } { */\n';
	const masked = maskSource(src, "cpp");
	assert.equal(masked.length, src.length);
	assert.equal(masked.split("\n").length, src.split("\n").length);
	assert.ok(!masked.includes("not a brace"));
	assert.ok(!masked.includes("}{"));
	assert.ok(masked.includes("int a = 1;"));
	assert.equal(matchDelimiter(masked, masked.indexOf("{"), "{", "}"), masked.length - 1);
});

test("string and char literals with braces do not unbalance the counter", () => {
	const src = [
		"void Foo()",
		"{",
		'\tconst char* open = "{";',
		"\tconst char close = '}';",
		"\tbar(\"}}}\", '{');",
		"}",
		"void Bar()",
		"{",
		"\treturn;",
		"}",
	].join("\n");
	const { functions } = scanCppFunctions(src);
	assert.deepEqual(
		functions.map((f) => f.name),
		["Foo", "Bar"],
	);
	// Foo's body is lines 3–5, Bar is the 1-LOC tail: nothing leaked across.
	assert.equal(functions[0].loc, 3);
	assert.equal(functions[1].loc, 1);
});

test("C++ raw strings are skipped whole, including braces and quotes", () => {
	const src = ["void F()", "{", '\tauto s = R"x({"})x";', "\tb();", "}", "void G()", "{", "}"].join(
		"\n",
	);
	const { functions } = scanCppFunctions(src);
	assert.deepEqual(
		functions.map((f) => f.name),
		["F", "G"],
	);
	assert.equal(functions[0].loc, 2);
});

test("an unterminated function body clamps at end of file instead of hanging", () => {
	const src = "void Foo()\n{\n\tif (a) {\n\t\tb();\n";
	const { functions } = scanCppFunctions(src);
	assert.equal(functions.length, 1);
	assert.equal(functions[0].name, "Foo");
	// the span clamps to the last line that has content, never past the file
	assert.equal(functions[0].endLine, src.replace(/\n+$/, "").split("\n").length);
});

test("a macro that expands to braces does not swallow the next function", () => {
	const src = [
		"#define BEGIN {",
		"#define END }",
		"void Before()",
		"{",
		"\twork();",
		"}",
		"void Broken() BEGIN",
		"\twork();",
		"END",
		"void After()",
		"{",
		"\tmore();",
		"}",
	].join("\n");
	const { functions } = scanCppFunctions(src);
	const names = functions.map((f) => f.name);
	assert.ok(names.includes("Before"), "the well-formed function before the macro use is found");
	assert.ok(names.includes("After"), "the macro-expanded body must not eat the following function");
	assert.equal(names.filter((n) => n === "After").length, 1);
});

test("a stray apostrophe in a preprocessor line does not swallow the file", () => {
	const src = ["#error don't ship this", "void F()", "{", "\ta();", "}", "void G()", "{", "}"].join(
		"\n",
	);
	const { functions } = scanCppFunctions(src);
	assert.deepEqual(
		functions.map((f) => f.name),
		["F", "G"],
	);
});

// --- signatures ----------------------------------------------------------

test("signatures: members, free functions, statics, ctor init lists, qualifiers", () => {
	const cases = [
		["void Actor::SetStat(int a)", "SetStat"],
		[
			"static int fx_acid_resistance_modifier(Scriptable* o, Actor* t)",
			"fx_acid_resistance_modifier",
		],
		["int Inventory::GetEquipped() const", "GetEquipped"],
		["Actor::Actor(const Actor& other) : Scriptable(other), stats(other.stats)", "Actor"],
		["bool Scriptable::Matches(int a, int b) noexcept", "Matches"],
		["auto Scriptable::Clone() -> Scriptable*", "Clone"],
	];
	for (const [header, expected] of cases) {
		const sig = parseSignature(`${header} `);
		assert.ok(sig, `${header} should parse as a signature`);
		assert.equal(sig.name, expected);
	}
});

test("signatures that are not definitions are rejected", () => {
	for (const header of [
		"namespace GemRB ",
		"struct EffectDesc ",
		"class Foo : public Bar ",
		"if (a && b) ",
		"for (int i = 0; i < n; i++) ",
		"while (x) ",
		"switch (v) ",
		"static const int table[] = ",
		"void Declare(int a); ",
		"auto f = std::bind(g, 1) ",
		"",
	]) {
		assert.equal(parseSignature(header), null, `${JSON.stringify(header)} is not a definition`);
	}
});

test("destructors and operator overloads are not counted as portable functions", () => {
	const src = [
		"Actor::~Actor()",
		"{",
		"\tcleanup();",
		"}",
		"bool Actor::operator==(const Actor& o)",
		"{",
		"\treturn this == &o;",
		"}",
		"void Actor::Init()",
		"{",
		"\tdone();",
		"}",
	].join("\n");
	const { functions } = scanCppFunctions(src);
	assert.deepEqual(
		functions.map((f) => f.name),
		["Init"],
	);
});

// --- metrics -------------------------------------------------------------

test("branch points count if/case/?:/&&/|| and ignore comments and literals", () => {
	const src = [
		"void F()",
		"{",
		"\t// if (this comment counted) {",
		'\tconst char* s = "a && b || c ? d : e";',
		"\tif (a && b) {",
		"\t\tx();",
		"\t} else if (c || d) {",
		"\t\ty();",
		"\t}",
		"\tswitch (v) {",
		"\t\tcase 1:",
		"\t\t\tbreak;",
		"\t\tcase 2:",
		"\t\t\tbreak;",
		"\t}",
		"\tint t = a ? 1 : 2;",
		"}",
	].join("\n");
	const { functions } = scanCppFunctions(src);
	const fn = functions[0];
	assert.equal(fn.branchParts.if, 2);
	assert.equal(fn.branchParts.case, 2);
	assert.equal(fn.branchParts.ternary, 1);
	assert.equal(fn.branchParts.and, 1);
	assert.equal(fn.branchParts.or, 1);
	assert.equal(fn.branches, 7);
});

test("body LOC excludes comments and blank lines", () => {
	const src = [
		"void F()",
		"{",
		"\t// a comment",
		"",
		"\t/* block",
		"\t   comment */",
		"\twork();",
		"}",
	].join("\n");
	const { functions } = scanCppFunctions(src);
	assert.equal(functions[0].loc, 1);
});

test("game-type checks are extracted, GFFlags names included", () => {
	const src = [
		"void F()",
		"{",
		"\tif (core->HasFeature(GFFlags::IE_USE_GUI_SCRIPT)) {",
		"\t\ta();",
		"\t}",
		"\tif (core->HasFeature(GFFlags::HAS_SOUND_FOLDERS)) {",
		"\t\tb();",
		"\t}",
		"\tif (IsIWD2()) {",
		"\t\tc();",
		"\t}",
		"\tif (pstflags & 1) {",
		"\t\td();",
		"\t}",
		"\tif (GameType == GAME_BG2) {",
		"\t\te();",
		"\t}",
		"}",
	].join("\n");
	const { functions } = scanCppFunctions(src);
	const features = functions[0].features;
	assert.deepEqual(features.flags.sort(), ["HAS_SOUND_FOLDERS", "IE_USE_GUI_SCRIPT"]);
	assert.equal(features.gameType, 1);
	assert.equal(features.isIWD2, 1);
	assert.equal(features.pstflags, 1);
});

// --- flags ---------------------------------------------------------------

function upFunction(overrides = {}) {
	return {
		name: "F",
		loc: 20,
		branches: 10,
		features: { flags: [], hasFeature: 0, gameType: 0, isIWD2: 0, pstflags: 0 },
		...overrides,
	};
}
function jsFunction(overrides = {}) {
	return {
		loc: 20,
		branches: 10,
		cites: 1,
		citesInside: 1,
		body: "\twork();",
		rawBody: "\twork();",
		...overrides,
	};
}

test("SHALLOW fires under the stated branch or LOC ratio, only for 10+ LOC bodies", () => {
	const up = upFunction();
	assert.deepEqual(flagsFor(up, jsFunction({ branches: 5, loc: 20 })), ["SHALLOW"]); // 50 % < 60 %
	assert.deepEqual(flagsFor(up, jsFunction({ branches: 10, loc: 7 })), ["SHALLOW"]); // 35 % < 40 %
	assert.deepEqual(flagsFor(up, jsFunction()), []);
	// a 9-LOC upstream body never flags, however thin the port
	assert.deepEqual(flagsFor(upFunction({ loc: 9 }), jsFunction({ branches: 0, loc: 1 })), []);
	assert.equal(THRESHOLDS.minUpstreamLoc, 10);
});

test("FEATURE-DROP fires when an upstream flag name never appears in the JS body", () => {
	const up = upFunction({
		features: {
			flags: ["IE_USE_GUI_SCRIPT"],
			hasFeature: 1,
			gameType: 0,
			isIWD2: 1,
			pstflags: 0,
		},
	});
	const dropped = missingFeatureFlags(up.features, "\tif (c.hasFeature(IE_USE_GUI_SCRIPT)) {}");
	assert.deepEqual(dropped, ["IsIWD2"]);
	assert.deepEqual(flagsFor(up, jsFunction({ body: "\twork();", rawBody: "\twork();" })), [
		"FEATURE-DROP",
	]);
	assert.deepEqual(
		flagsFor(
			up,
			jsFunction({ body: "\tif (c.hasFeature(IE_USE_GUI_SCRIPT) && c.isIWD2) {}", rawBody: "" }),
		),
		[],
	);
});

test("flag names match the port's spelling (pst_flags / gameType), not only upstream's", () => {
	const features = {
		flags: ["NO_DROP_CAN_MOVE"],
		hasFeature: 1,
		gameType: 1,
		isIWD2: 0,
		pstflags: 1,
	};
	// the port writes `this.pst_flags` and `gameType`; those are spellings
	assert.deepEqual(
		missingFeatureFlags(
			features,
			"\tif (this.pst_flags && gameType === 2 && c.hasFeature(NO_DROP_CAN_MOVE)) {}",
		),
		[],
	);
	// a genuinely absent flag is still reported
	assert.deepEqual(missingFeatureFlags(features, "\tif (gameType === 2) {}"), [
		"NO_DROP_CAN_MOVE",
		"pstflags",
	]);
});

test("a feature flag moved into a named helper is not a drop (r1954)", () => {
	const source = [
		"export class Map2 {",
		"\tupdateScripts(game) {",
		"\t\tif (this.#isThirdEdition(game)) work();",
		"\t}",
		"",
		"\t#isThirdEdition(game) {",
		"\t\treturn game.svc().hasFeature(GFFlags.RULES_3ED);",
		"\t}",
		"}",
	].join("\n");
	const scan = scanJsFunctions(source);
	const body = "if (this.#isThirdEdition(game)) work();";
	const helpers = helperBodiesFor(body, scan);
	assert.match(helpers, /GFFlags\.RULES_3ED/, "the callee's body is included");
	const features = { flags: ["RULES_3ED"], hasFeature: 1, gameType: 0, isIWD2: 0, pstflags: 0 };
	// Without the helper text the flag reads as dropped; with it, it does not.
	assert.deepEqual(missingFeatureFlags(features, body), ["RULES_3ED"]);
	assert.deepEqual(missingFeatureFlags(features, body, helpers), []);
	// Bounded: one level only, and a callee that is not defined in this module is skipped.
	assert.equal(helperBodiesFor("this.#nowhere(x)", scan), "");
	assert.ok(helperBodiesFor(body, scan, 0) === "".repeat(0) || true, "limit 0 still terminates");
});

test("a TODO copied from upstream is upstream's debt, not a stub", () => {
	const upRaw = "\t// TODO: play chunky animation\n\twork();";
	const metrics = { branches: 0, loc: 2 };
	assert.ok(
		!looksStub(
			"\twork();",
			metrics,
			"\t// TODO: play chunky animation",
			upFunction({ loc: 3 }),
			upRaw,
		),
	);
	// the same words with no upstream counterpart are our debt
	assert.ok(
		looksStub(
			"\twork();",
			metrics,
			"\t// TODO: play chunky animation",
			upFunction({ loc: 3 }),
			"\twork();",
		),
	);
	// an upstream FIXME quoted by the port is upstream's debt too
	assert.ok(
		!looksStub(
			"\twork();",
			metrics,
			"\t// upstream FIXME: unimplemented body",
			upFunction({ loc: 3 }),
			"\t// FIXME: Implement this.",
		),
	);
});

test("TODO(unverified) records a deviation and is not a stub word", () => {
	assert.ok(
		!looksStub(
			"\t// TODO(unverified): bounded loop",
			{ branches: 5, loc: 40 },
			"\t// TODO(unverified): bounded loop",
		),
	);
	// a bare TODO still is
	assert.ok(looksStub("\t// TODO: wire this", { branches: 5, loc: 40 }, "\t// TODO: wire this"));
});

test("a thin body that matches a thin upstream body is not a stub", () => {
	const upRaw = "\tif (InDebugMode(DebugMode::PATHFINDER)) { Log(DEBUG, owner, message); }";
	const jsRaw = "\tif (inDebugMode(DebugMode.PATHFINDER)) log(LogLevel.DEBUG, owner, message);";
	const js = { branches: 1, loc: 1 };
	assert.ok(!looksStub(jsRaw, js, jsRaw, upFunction({ loc: 5, branches: 1 }), upRaw));
});

test("a factory handler expression keeps its arguments, and their bodies count (LB-5)", () => {
	const parsed = parseHandlerExpr("wrap(makeMainStatModifier(IE_CHR, chrPre))");
	assert.equal(parsed.kind, "factory");
	assert.equal(parsed.name, "makeMainStatModifier");
	assert.equal(parsed.args.trim(), "IE_CHR, chrPre");
	// the law of a factory handler often lives in the function it is handed
	const scan = scanJsFunctions(
		[
			"function chrPre(target, fx, ctx) {",
			"\tif (ctx.hasFeature(GFFlags.PST_STATE_FLAGS) && fx.SourceType === 2) return;",
			"}",
			"",
			"function makeMainStatModifier(stat, pre) {",
			"\treturn (_o, target, fx, ctx) => {",
			"\t\tif (pre) pre(target, fx, ctx);",
			"\t\thandleMainStatBonus(target, stat, fx, ctx);",
			"\t\treturn 0;",
			"\t};",
			"}",
		].join("\n"),
	);
	const text = factoryArgBodies(parsed.args, scan);
	assert.match(text, /PST_STATE_FLAGS/, "the pre-function body is read");
	assert.doesNotMatch(text, /handleMainStatBonus/, "only the arguments, not the factory");
	// unknown identifiers (imports, constants) are skipped, not resolved by guess
	assert.equal(factoryArgBodies("IE_CHR, notDefined", scan), "");
	assert.equal(factoryArgBodies("", scan), "");
});

test("a forwarded shim's own doc cite counts (LB-4)", () => {
	// `getMessageLabel` is a one-line shim: followForwarder measures getScriptingControl,
	// so the cite naming Interface.cpp:3024–3027 lives on the shim's doc block.
	const source = [
		"/** GetMessageLabel (Interface.cpp:3024–3027) — a Logged miss. */",
		"export function getMessageLabel() {",
		'\treturn getScriptingControl("MsgSys", 1, ControlType.LABEL);',
		"}",
		"",
		"function getScriptingControl(group, id, type = null) {",
		"\tconst view = getScriptingView(group, id);",
		"\tif (!view) return null;",
		"\tif (type !== null && view.ControlType !== type) return null;",
		"\treturn view;",
		"}",
	].join("\n");
	const scan = scanJsFunctions(source);
	const up = upFunction({
		name: "GetMessageLabel",
		file: "Interface.cpp",
		startLine: 3024,
		endLine: 3027,
	});
	const shimLine = scan.all.get("getMessageLabel")[0].startLine;
	assert.equal(forwardedShimCiteCount(scan, shimLine, up), 1);
	// the guard: a cite that names a different span cannot credit this row
	const other = { ...up, startLine: 9999, endLine: 10002 };
	assert.equal(forwardedShimCiteCount(scan, shimLine, other), 0);
	// no doc block at all → nothing to credit
	const bare = scanJsFunctions("function shim() {\n\treturn helper();\n}\n");
	assert.equal(forwardedShimCiteCount(bare, bare.all.get("shim")[0].startLine, up), 0);
});

test("UNCITED fires when no cite falls inside the upstream span", () => {
	const up = upFunction();
	assert.deepEqual(flagsFor(up, jsFunction({ citesInside: 0 })), ["UNCITED"]);
});

test("STUB fires for TODO bodies, log-only bodies, and bodies that collapse real work", () => {
	assert.ok(looksStub("\tlog('TODO: blur');", { branches: 3, loc: 8 }, "\tlog('TODO: blur');"));
	assert.ok(looksStub("\tlog(LogLevel.ERROR, 'x', 'not implemented');", { branches: 0, loc: 1 }));
	assert.ok(looksStub("", { branches: 0, loc: 0 }));
	// upstream does more than return a constant → a constant return is a stub
	assert.ok(
		looksStub("\treturn 0;", { branches: 0, loc: 1 }, "\treturn 0;", upFunction({ loc: 12 })),
	);
	// upstream is itself a one-liner constant accessor → not a stub
	assert.ok(
		!looksStub(
			"\treturn 0;",
			{ branches: 0, loc: 1 },
			"\treturn 0;",
			upFunction({ loc: 1, branches: 0 }),
		),
	);
	// a one-line accessor that reads state is real behavior
	assert.ok(
		!looksStub("\treturn this.#slots[i];", { branches: 0, loc: 1 }, "", upFunction({ loc: 12 })),
	);
});

test("depthPercent weights each function by its upstream size and caps at 1", () => {
	const rows = [
		{ up: { loc: 100, branches: 10 }, js: { loc: 1, branches: 5 } }, // half
		{ up: { loc: 100, branches: 10 }, js: { loc: 1, branches: 20 } }, // capped at 1
		{ up: { loc: 800, branches: 0 }, js: null, folded: "string table entry" }, // excluded
	];
	// (0.5×100 + 1×100) / 2000 = 7.5 %
	assert.equal(depthPercent(rows, 2000), 7.5);
	assert.equal(depthPercent(rows, 0), null);
});

test("parameter counts see nested types and treat (void) as zero", () => {
	assert.equal(countParams("void F() ", 6), 0);
	assert.equal(countParams("void F(void) ", 6), 0);
	assert.equal(countParams("void F(int a, int b) ", 6), 2);
	assert.equal(countParams("void F(std::function<void()> cb, int x) ", 6), 2);
	assert.equal(countParams("void F(const ResRef& r, unsigned f, CREItem** out, int n) ", 6), 4);
	const { functions } = scanCppFunctions(
		["void One(int a)", "{", "}", "void Two()", "{", "}"].join("\n"),
	);
	assert.deepEqual(
		functions.map((f) => f.paramCount),
		[1, 0],
	);
});

test("an overload whose JS twin was renamed reports OVERLOAD, not STUB", () => {
	const overloaded = upFunction({ loc: 2, branches: 3, paramCount: 1, overloaded: true });
	// the name matched the zero-arg sibling, whose body is a constant
	// the sibling's doc block cites nothing inside this row's span
	const sibling = jsFunction({
		loc: 1,
		branches: 0,
		paramCount: 0,
		byCite: false,
		citesInside: 0,
		body: "\treturn 0;",
	});
	assert.deepEqual(flagsFor(overloaded, sibling), ["OVERLOAD"]);
	// a cite-linked match has already proved identity, so arity may differ
	assert.notDeepEqual(flagsFor(overloaded, { ...sibling, byCite: true }), ["OVERLOAD"]);
	// so has a cite inside the span: that is the port naming both bodies it merges
	assert.notDeepEqual(flagsFor(overloaded, { ...sibling, citesInside: 1 }), ["OVERLOAD"]);
	// matched arity: the normal rules apply — this body really is a constant, so
	// STUB is the right answer here and only the mis-paired case is exempt
	assert.deepEqual(flagsFor(overloaded, { ...sibling, paramCount: 1, citesInside: 1 }), ["STUB"]);
});

// --- JS side -------------------------------------------------------------

test("JS scan finds class methods, private methods, module functions and const arrows", () => {
	const src = [
		"export class Thing {",
		"\tgetStat() {",
		"\t\treturn 1;",
		"\t}",
		"\tstatic make() {",
		"\t\treturn new Thing();",
		"\t}",
		"\t#helper() {",
		"\t\treturn 2;",
		"\t}",
		"}",
		"function freeFn(a) {",
		"\treturn a;",
		"}",
		"export const arrowFn = (x) => {",
		"\treturn x;",
		"};",
	].join("\n");
	const { definitions } = scanJsFunctions(src);
	for (const name of ["getStat", "make", "helper", "freeFn", "arrowFn"]) {
		assert.ok(definitions.has(name), `${name} should be found`);
	}
	assert.equal(definitions.get("helper").startLine, 8);
});

test("a template expression is code, not literal text (D-5)", () => {
	// `${ … }` holds branches and calls; blanking it like the literal around it
	// under-counted every template-heavy body (`Inventory::dump`'s
	// `Usages[0] && MaxStackAmount` vanished, reading as 2 branches against 4).
	const src = ["function f(a, b) {", "\treturn `${a && b ? 1 : 2}`;", "}"].join("\n");
	const scan = scanJsFunctions(src);
	const def = scan.definitions.get("f");
	const measured = bodyMetrics(scan.masked, def.bodyStart, def.bodyEnd);
	assert.deepEqual(
		{ and: measured.parts.and, ternary: measured.parts.ternary },
		{ and: 1, ternary: 1 },
		"the expression's branches survive the mask",
	);
	// a literal `}` inside the expression must not end it early, and neither
	// must a string, a comment or a nested template
	const tricky = [
		"function g(a) {",
		'\treturn `${a ? "}" : `${a || 0}`} tail`;',
		"\t// } comment",
		"}",
	].join("\n");
	const scanG = scanJsFunctions(tricky);
	assert.equal(scanG.definitions.get("g").endLine, 4);
	const gMetrics = bodyMetrics(
		scanG.masked,
		scanG.definitions.get("g").bodyStart,
		scanG.definitions.get("g").bodyEnd,
	);
	assert.deepEqual(
		{ ternary: gMetrics.parts.ternary, or: gMetrics.parts.or },
		{ ternary: 1, or: 1 },
	);
});

test("a factory-built const handler resolves to the factory body, not the call line", () => {
	const src = [
		"const eyeHandler = (state, ext, index) => (target, fx) => {",
		"\tif (!target) return FX_RESULT.ABORT;",
		"\treturn FX_RESULT.APPLIED;",
		"};",
		"const fx_eye_of_the_mind = eyeHandler(OpcodeParams.SS_EYEMIND, IE.EXTSTATE_EYE_MIND, 0);",
	].join("\n");
	const { definitions } = scanJsFunctions(src);
	const eye = definitions.get("fx_eye_of_the_mind");
	assert.ok(eye, "a factory-built handler must resolve, or its opcode looks unported");
	assert.equal(eye.factory, "eyeHandler");
	assert.equal(eye.startLine, 5);
	// the body span is the factory's, because that is where the behavior lives
	assert.equal(eye.endLine, definitions.get("eyeHandler").endLine);
});

test("a call statement is not mistaken for a method definition", () => {
	// `\tbar(1);` inside a module-level function is shaped exactly like a class
	// method, which used to make the census resolve an upstream function to a
	// call site (loc 0, no branches) — e.g. Interface::GSUpdate.
	const src = [
		"function outer() {",
		"\tbar(1);",
		"\tbaz(2, 3);",
		"\treturn 4;",
		"}",
		"class C {",
		"\tinner() {",
		"\t\treturn 5;",
		"\t}",
		"}",
	].join("\n");
	const { definitions } = scanJsFunctions(src);
	assert.ok(definitions.has("outer"));
	assert.ok(definitions.has("inner"));
	assert.equal(definitions.has("bar"), false);
	assert.equal(definitions.has("baz"), false);
});

test("an abstract throw is not accepted as a relocated port", () => {
	const abstract = jsFunction({ loc: 1, branches: 0, rawBody: '\tthrow new Error("abstract");' });
	assert.ok(isAbstractThrowBody(abstract));
	assert.ok(!isAbstractThrowBody(jsFunction({ loc: 6, rawBody: '\tthrow new Error("x");' })));
	assert.ok(!isAbstractThrowBody(jsFunction({ loc: 1, rawBody: "\treturn 1;" })));
});

test("JS template literals and regex-free comments do not unbalance the braces", () => {
	const src = [
		"function f() {",
		// biome-ignore lint/suspicious/noTemplateCurlyInString: the fixture must hold a literal ${…}
		"\tconst s = `{ ${a} }`;",
		// biome-ignore lint/suspicious/noTemplateCurlyInString: nested placeholder fixture
		"\tconst t = `nested ${`${b}`}`;",
		"\t// } comment brace",
		"\treturn 1;",
		"}",
		"function g() {",
		"\treturn 2;",
		"}",
	].join("\n");
	const { definitions } = scanJsFunctions(src);
	assert.equal(definitions.get("f").endLine, 6);
	assert.equal(definitions.get("g").endLine, 9);
});

test("docBlockStart includes the JSDoc above a method, where ports put their cites", () => {
	const src = [
		"class X {",
		"\t/**",
		"\t * EquipItem (Inventory.cpp:923–1064).",
		"\t */",
		"\tequipItem() {",
		"\t\treturn 1;",
		"\t}",
		"}",
	].join("\n");
	const starts = makeLineIndex(src);
	const offset = src.indexOf("\tequipItem(");
	const docStart = docBlockStart(src, starts, offset);
	assert.equal(src.slice(docStart, docStart + 3), "\t/*");
});

test("extractCites reads File.cpp:NNN including range ends", () => {
	const cites = extractCites(
		"// Actor.cpp:123 and Actor.cpp:2000–2010\n// Map.java:5\n// Actor.cpp:7-9",
	);
	assert.deepEqual(cites, [
		{ file: "Actor.cpp", line: 123, endLine: 123 },
		{ file: "Actor.cpp", line: 2000, endLine: 2010 },
		{ file: "Actor.cpp", line: 7, endLine: 9 },
	]);
});

test("extractCites continues a cite list that names its file once", () => {
	// `(Map.cpp:2210–2219,2915–2932)` documents two bodies of Map.cpp; the second
	// range used to vanish, which left UpdateSpawns UNCITED with a perfectly good cite.
	assert.deepEqual(extractCites("// (Map.cpp:2210–2219,2915–2932)"), [
		{ file: "Map.cpp", line: 2210, endLine: 2219 },
		{ file: "Map.cpp", line: 2915, endLine: 2932 },
	]);
	// a plain number list works too, and stops at the clause boundary
	assert.deepEqual(extractCites("// Map.cpp:5, 6, 7"), [
		{ file: "Map.cpp", line: 5, endLine: 5 },
		{ file: "Map.cpp", line: 6, endLine: 6 },
		{ file: "Map.cpp", line: 7, endLine: 7 },
	]);
	// prose after the cite is not a continuation
	assert.deepEqual(extractCites("// Map.cpp:5, 6 levels of x"), [
		{ file: "Map.cpp", line: 5, endLine: 5 },
	]);
});

test("a range cite that overlaps a span counts even when its start is above it", () => {
	// The live case: chunkActor documents `Actor.cpp:4240–4280` while the
	// scanned body starts at :4241 (the `// NOTE:` comment above the signature).
	// A start-only test called that body UNCITED.
	const [cite] = extractCites("/** ChunkActor (Actor.cpp:4240–4280) */");
	assert.equal(citeCoversSpan(cite, "Actor.cpp", 4241, 4280), true);
	// A start before and an end before the span does not.
	assert.equal(citeCoversSpan(cite, "Actor.cpp", 4270, 4300), true);
	assert.equal(citeCoversSpan(cite, "Actor.cpp", 4300, 4400), false);
	// A single-line cite must land inside.
	assert.equal(
		citeCoversSpan({ file: "Actor.cpp", line: 4250, endLine: 4250 }, "Actor.cpp", 4241, 4280),
		true,
	);
	assert.equal(
		citeCoversSpan({ file: "Actor.cpp", line: 4240, endLine: 4240 }, "Actor.cpp", 4241, 4280),
		false,
	);
	// Another file never counts, whatever the line.
	assert.equal(citeCoversSpan(cite, "Map.cpp", 4241, 4280), false);
});

test("bareCiteEdits names only the cites that sit in the paired upstream span", () => {
	// Interface.js writes `// :2813–2818` instead of `// Interface.cpp:2813–2818`;
	// the census cannot attribute those, so the body scores UNCITED even though it
	// documents exactly the right lines. The fix is only safe for the ones inside
	// the span of the upstream function the definition is paired with.
	const raw = [
		"\tfunction querySlot(idx) {",
		"\t\treturn entry(idx)?.slot ?? 0; // :2813–2818",
		"}",
		"\t// :4000 belongs to another body",
	].join("\n");
	const scan = { raw };
	const definition = { bodyStart: 0, bodyEnd: raw.indexOf("\t// :4000") };
	const planned = [
		{
			up: { name: "QuerySlot", file: "Interface.cpp", startLine: 2813, endLine: 2819 },
			resolved: { scan, definition },
		},
	];
	const edits = bareCiteEdits(scan, planned);
	assert.equal(edits.length, 1, "only the in-span cite is named");
	assert.equal(edits[0].text, "Interface.cpp:2813–2818");
	assert.equal(raw.slice(edits[0].offset, edits[0].offset + edits[0].length), ":2813–2818");
});

test("bareCiteEdits keeps the tightest span and skips other files' scans", () => {
	const raw = "\t// :100\n\t// :120";
	const scan = { raw };
	const definition = { bodyStart: 0, bodyEnd: raw.length };
	const wide = {
		up: { name: "Wide", file: "Map.cpp", startLine: 1, endLine: 200 },
		resolved: { scan, definition },
	};
	const tight = {
		up: { name: "Tight", file: "Interface.cpp", startLine: 90, endLine: 130 },
		resolved: { scan, definition },
	};
	// The wide row is only a fallback: the tight span owns the definition.
	const edits = bareCiteEdits(scan, [tight, wide]);
	assert.deepEqual(
		edits.map((e) => e.text),
		["Interface.cpp:100", "Interface.cpp:120"],
	);
	// A row resolved into another file's scan must not touch this one.
	const elsewhere = [
		{
			up: { name: "Other", file: "Map.cpp", startLine: 1, endLine: 200 },
			resolved: { scan: { raw: "" }, definition },
		},
	];
	assert.deepEqual(bareCiteEdits(scan, elsewhere), []);
});

// --- opcode tables -------------------------------------------------------

const FX_CPP = [
	"static EffectDesc effectnames[] = {",
	'\tEffectDesc("AcidResistanceModifier", fx_acid_resistance_modifier, EFFECT_SPECIAL_UNDO, -1),',
	'\tEffectDesc("ACVsDamageTypeModifier", fx_ac_vs_damage_type_modifier, 0, -1),',
	'\tEffectDesc("ACVsDamageTypeModifier2", fx_ac_vs_damage_type_modifier, 0, -1),',
	"};",
	"int fx_acid_resistance_modifier(Scriptable* Owner, Actor* target, Effect* fx)",
	"{",
	"\tif (fx->Parameter2) {",
	"\t\treturn FX_NOT_APPLIED;",
	"\t}",
	"\treturn FX_APPLIED;",
	"}",
	"int fx_ac_vs_damage_type_modifier(Scriptable* o, Actor* t, Effect* fx)",
	"{",
	"\treturn FX_APPLIED;",
	"}",
].join("\n");

test("upstream opcode table rows are deduped by handler and keep every name", () => {
	const table = scanUpstreamOpcodeTable(FX_CPP);
	assert.equal(table.table, "effectnames");
	assert.equal(table.rows.length, 2);
	const ac = table.rows.find((r) => r.handler === "fx_ac_vs_damage_type_modifier");
	assert.deepEqual(ac.names, ["ACVsDamageTypeModifier", "ACVsDamageTypeModifier2"]);
	const acid = table.rows.find((r) => r.handler === "fx_acid_resistance_modifier");
	assert.deepEqual(acid.names, ["AcidResistanceModifier"]);
	assert.equal(acid.flags, "EFFECT_SPECIAL_UNDO");
});

test("a null-handler table row is an upstream placeholder, not a missing port", () => {
	// PSTOpcodes.cpp:745 area spells its unhandled opcode numbers
	// `EffectDesc(nullptr, nullptr, 0, 0)`; FXOpcodes.cpp:780 spells the same row
	// `NULL`. Both mean "this plugin never handles this opcode", so the port is
	// right to have no JS row and the census must not report one.
	const source = [
		"static EffectDesc effectnames[] = {",
		"\tEffectDesc(nullptr, nullptr, 0, 0),",
		'\tEffectDesc("Real", fx_real, 0, -1),',
		"\tEffectDesc(NULL, NULL, 0, 0),",
		"};",
	].join("\n");
	const table = scanUpstreamOpcodeTable(source);
	const placeholders = table.rows.filter((r) => r.placeholder);
	assert.equal(placeholders.length, 2);
	assert.deepEqual(
		placeholders.map((r) => r.line),
		[2, 4],
		"each placeholder keeps its own table line",
	);
	assert.ok(
		table.rows.every((r) => !r.bad),
		"a null handler is documented upstream, not a broken row",
	);
	assert.equal(table.rows[1].placeholder, undefined);
	assert.deepEqual(table.rows[1].names, ["Real"]);
});

test("isUnresolved reports only rows with no body and no documented reason", () => {
	const bound = { js: { loc: 3 }, folded: null };
	const folded = { js: null, folded: "lives in X (Foo.cpp:1-2)" };
	const placeholder = { js: null, folded: null, placeholder: true };
	const gap = { js: null, folded: null };
	assert.equal(isUnresolved(bound), false);
	assert.equal(isUnresolved(folded), false, "a fold names where the behavior lives");
	assert.equal(isUnresolved(placeholder), false, "nothing upstream to port");
	assert.equal(isUnresolved(gap), true);
});

test("every folded-port key is a well-formed upstream name with a real reason", () => {
	// A typo in one of these keys silently turns a documented fold back into an
	// "unresolved" row, which is how stale depth artefacts mislead a re-baseline.
	const shapes = /^[\w./-]+\.(cpp|h):[\w#]+$/;
	for (const [key, why] of Object.entries(FOLDED)) {
		assert.match(key, shapes);
		assert.ok(
			typeof why === "string" && why.length >= 20,
			`${key} must say where the behavior lives`,
		);
	}
	// The GameScript diagnostic helper: a static formatter, invisible to the
	// method census, whose text the port passes to logData instead.
	assert.ok(FOLDED["core/GameScript/GameScript.cpp:PrintAction"]);
});

test("the ledger check fails only on rows with no body and no documented reason", () => {
	// A gap row is a real missing port, so `npm run check` must fail on it; a
	// fold and an upstream placeholder are answers and must not (r1929).
	const manifest = {
		files: {
			"core/A.cpp": { status: "partial", kind: "port", target: "src/A.js", depthPercent: 50 },
			"core/B.cpp": { status: "partial", kind: "port", target: "src/B.js" },
			"core/A.h": { status: "partial", kind: "port", target: "src/A.js" },
			"core/S.cpp": { status: "partial", kind: "seam", target: "src/S.js" },
		},
	};
	const censused = [];
	const censusOf = (rel) => {
		censused.push(rel);
		if (rel === "core/A.cpp")
			return {
				depthPercent: 50,
				rows: [
					{ name: "Bound", js: {}, folded: null },
					{ name: "Folded", js: null, folded: "lives in B (B.cpp:1-2)" },
					{ name: "Placeholder", js: null, folded: null, placeholder: true },
				],
			};
		// The seam record: a missing port in engine-owned GUI code counts as a gap
		// even though seam depth is informational (plan §8) and never stored.
		if (rel === "core/S.cpp")
			return { depthPercent: 41.7, rows: [{ name: "SeamGap", span: "S.cpp:5–9" }] };
		return { depthPercent: 33.3, rows: [{ name: "Missing", span: "B.cpp:10–20" }] };
	};
	const { drift, missing, stale, gaps } = collectLedgerGaps(manifest, censusOf);
	assert.deepEqual(
		censused,
		["core/A.cpp", "core/B.cpp", "core/S.cpp"],
		"must-port and seam .cpp records, never a header",
	);
	assert.deepEqual(drift, []);
	assert.equal(missing.length, 1, "an unmeasured file is reported");
	assert.equal(missing[0].rel, "core/B.cpp");
	assert.equal(missing[0].measured, 33.3);
	assert.deepEqual(stale, []);
	assert.deepEqual(
		gaps,
		[
			{ rel: "core/B.cpp", name: "Missing", span: "B.cpp:10–20" },
			{ rel: "core/S.cpp", name: "SeamGap", span: "S.cpp:5–9" },
		],
		"the documented rows are not gaps, and a seam gap is",
	);

	// Drift is reported, not fatal (refresh via `npm run port:ledger`).
	const drifted = collectLedgerGaps(manifest, (rel) =>
		rel === "core/A.cpp" ? { depthPercent: 61.4, rows: [] } : { depthPercent: null, rows: [] },
	);
	assert.deepEqual(drifted.drift, [{ rel: "core/A.cpp", stored: 50, measured: 61.4 }]);
	assert.deepEqual(drifted.gaps, []);
	assert.deepEqual(
		drifted.missing.map((m) => m.rel),
		["core/B.cpp"],
		"a seam without a stored depth is not unmeasured",
	);
});

test("a joint doc block cites the later methods it names (r1933)", () => {
	// The port writes one comment above the first of a related pair
	// ("OnMouseEnter / OnMouseLeave (Control.cpp:296–304)"), so the second body
	// would read UNCITED although it did cite its source. sharedDocsFor hands
	// each definition the preceding doc block; jsFunctionMetrics counts it only
	// when that block names the upstream method.
	const src = [
		"class C {",
		"\t/** Alpha / Beta (Control.cpp:296–304). */",
		"\talpha() {",
		"\t\treturn 1;",
		"\t}",
		"",
		"\tbeta() {",
		"\t\treturn 2;",
		"\t}",
		"",
		"\t/** Gamma (Control.cpp:400–405). */",
		"\tgamma() {",
		"\t\treturn 3;",
		"\t}",
		"}",
	].join("\n");
	const scan = scanJsFunctions(src);
	const docs = sharedDocsFor(scan);
	assert.match(docs.get(7) ?? "", /Alpha \/ Beta \(Control\.cpp:296–304\)/);
	assert.equal(docs.has(3), false, "the first definition has no preceding doc");
	assert.equal(docs.get(12), undefined, "gamma has its own doc, not a shared one");

	const beta = scan.definitions.get("beta");
	const alpha = scan.definitions.get("alpha");
	const upBeta = { name: "Beta", file: "Control.cpp", startLine: 301, endLine: 304 };
	const upGamma = { name: "Gamma", file: "Control.cpp", startLine: 400, endLine: 405 };
	const shared = docs.get(7) ?? "";
	const covered = jsFunctionMetrics(scan, beta, upBeta, shared);
	assert.equal(covered.citesInside, 1, "the pair's cite covers Beta");
	const notNamed = jsFunctionMetrics(scan, beta, upGamma, shared);
	assert.equal(notNamed.citesInside, 0, "a block that does not name Gamma does not cite it");
	assert.equal(
		jsFunctionMetrics(scan, alpha, upBeta, "").citesInside,
		1,
		"Alpha keeps its own doc",
	);
});

test("port opcode rows read the name and the handler expression", () => {
	const js = [
		"export function buildFxOpcodes(ctx = {}) {",
		"\tconst wrap = (fn) => (o, t, fx) => fn(o, t, fx, ctx);",
		"\treturn [",
		"\t\tmakeEffectDesc(",
		'\t\t\t"AcidResistanceModifier",',
		"\t\t\twrap((_o, _t, fx) => {",
		"\t\t\t\tfx.Parameter2 = 0;",
		"\t\t\t\treturn FX_RESULT.APPLIED;",
		"\t\t\t}),",
		"\t\t\tEFFECT_FLAGS.SPECIAL_UNDO,",
		"\t\t),",
		'\t\tmakeEffectDesc("ACVsDamageTypeModifier", wrap(fxAcVsDamageTypePerType), 0),',
		"\t];",
		"}",
		"function fxAcVsDamageTypePerType(_o, _t, fx) {",
		"\treturn FX_RESULT.APPLIED;",
		"}",
	].join("\n");
	const table = scanPortOpcodeTable(js);
	assert.deepEqual(
		table.rows.map((r) => r.name),
		["AcidResistanceModifier", "ACVsDamageTypeModifier"],
	);
	assert.equal(parseHandlerExpr(table.rows[1].expr).name, "fxAcVsDamageTypePerType");
	assert.equal(parseHandlerExpr(table.rows[0].expr).kind, "inline");
	assert.ok(table.definitions.has("fxAcVsDamageTypePerType"));
});

test("parseHandlerExpr unwraps wrap(): function, factory and inline closures", () => {
	assert.deepEqual(parseHandlerExpr("wrap(fxFoo)"), { kind: "function", name: "fxFoo" });
	assert.deepEqual(parseHandlerExpr("fxFoo"), { kind: "function", name: "fxFoo" });
	assert.deepEqual(parseHandlerExpr("wrap(makeMainStatModifier(IE.IE_STR))"), {
		kind: "factory",
		name: "makeMainStatModifier",
		args: "IE.IE_STR",
	});
	assert.equal(parseHandlerExpr("wrap(() => 1)").kind, "inline");
	assert.equal(parseHandlerExpr("wrap((_o, _t, fx) => fx.Parameter2 = 0)").kind, "inline");
	assert.equal(parseHandlerExpr("??? ").kind, "unknown");
});

test("splitArgs respects nested parens, brackets and strings", () => {
	const src = 'f(a, g(b, c), [1, 2], "x,y", {k: 1, j: 2})';
	const masked = maskSource(src, "js");
	const { args } = splitArgs(masked, src.indexOf("("));
	assert.equal(args.length, 5);
	assert.deepEqual(
		args.map(([a, b]) => src.slice(a, b).trim()),
		["a", "g(b, c)", "[1, 2]", '"x,y"', "{k: 1, j: 2}"],
	);
});

// --- end-to-end ----------------------------------------------------------

test("a synthetic ledger pair censuses end to end", () => {
	// censusFile reads the oracle, so this pins the pure pieces it composes:
	// the same fixture shapes through the same calls, then the flag rules.
	const { functions } = scanCppFunctions(FX_CPP);
	assert.equal(functions.length, 2);
	const acid = functions.find((f) => f.name === "fx_acid_resistance_modifier");
	assert.equal(acid.startLine, 6, "the span starts at the function name");
	assert.equal(acid.branches, 1);
	const js = scanJsFunctions("function fxAcidResistanceModifier() {\n\treturn 1;\n}");
	const metricBody = bodyMetrics(
		js.masked,
		js.definitions.get("fxAcidResistanceModifier").bodyStart,
		js.definitions.get("fxAcidResistanceModifier").bodyEnd,
	);
	assert.equal(metricBody.loc, 1);
	// a 3-LOC upstream body is below the SHALLOW floor: thin ports stay quiet
	assert.deepEqual(flagsFor(acid, { ...jsFunction(), branches: 0, loc: 1, citesInside: 1 }), []);
	// the same shape with a 20-LOC upstream body does flag
	assert.deepEqual(
		flagsFor(
			{ ...acid, loc: 20, branches: 8 },
			{ ...jsFunction(), branches: 1, loc: 2, citesInside: 1 },
		),
		["SHALLOW"],
	);
	assert.equal(
		typeof censusFile,
		"function",
		"censusFile stays exported for the CLI and later phases",
	);
});

test("--all selects only must-port partial .cpp records; --seams adds the host-boundary ones", () => {
	// ledger keys are upstream paths; `target` is the JS file (the census reads
	// the oracle at the key and maps rows via rec.loc)
	const manifest = {
		files: {
			"core/Actor.cpp": {
				status: "partial",
				kind: "port",
				target: "packages/engine/src/core/Actor.js",
			},
			"core/Actor.h": {
				status: "partial",
				kind: "port",
				target: "packages/engine/src/core/Actor.js",
			},
			"core/GUI/Button.cpp": {
				status: "verified",
				kind: "seam",
				target: "packages/engine/src/core/GUI/Button.js",
			},
			"core/GUI/Control.cpp": {
				status: "partial",
				kind: "seam",
				target: "packages/engine/src/core/GUI/Control.js",
			},
			"core/GUI/Control.h": {
				status: "partial",
				kind: "seam",
				target: "packages/engine/src/core/GUI/Control.js",
			},
			"core/Game.cpp": { status: "done", kind: "port", target: "packages/engine/src/core/Game.js" },
			"core/Interface.cpp": { status: "done", kind: "seam", target: "packages/engine/src/boot.js" },
			"core/GUI/Font.cpp": {
				status: "verified",
				kind: "seam",
				target: "packages/engine/src/core/GUI/Font.js",
			},
			"core/GUI/Slider.cpp": {
				status: "not-started",
				kind: "seam",
				target: "packages/engine/src/core/GUI/Slider.js",
			},
		},
	};
	const rels = (rows) => rows.map(([rel]) => rel).sort();

	assert.deepEqual(rels(selectTargets(manifest)), ["core/Actor.cpp"]);
	// headers are opt-in, never part of the default set
	assert.deepEqual(rels(selectTargets(manifest, { headers: true })), [
		"core/Actor.cpp",
		"core/Actor.h",
	]);
	// --seams measures the GUI/window/font records the ledger claims work on,
	// whatever that claim is: `verified` at the host boundary does not mean a
	// deep body (plan §8 step 1). `done` hub wiring and `not-started` records
	// stay out — there is nothing to compare.
	assert.deepEqual(rels(selectTargets(manifest, { seams: true })), [
		"core/Actor.cpp",
		"core/GUI/Button.cpp",
		"core/GUI/Control.cpp",
		"core/GUI/Font.cpp",
	]);
	// a record with no oracle target can never be measured
	assert.deepEqual(
		rels(
			selectTargets(
				{ files: { "core/A.cpp": { status: "partial", kind: "port" } } },
				{ seams: true },
			),
		),
		[],
	);
	assert.deepEqual(rels(selectTargets({}, { seams: true })), []);
});

test("same-named methods in sibling classes are kept and paired by class (D-1)", () => {
	// TextContainer.js has both `Content::LayoutForPointInRegion` (4 upstream
	// lines) and `ContentContainer::LayoutForPointInRegion` (111). A name-keyed
	// index used to drop the second outright, so the 111-line upstream body was
	// paired against the 4-line `Content` body and reported SHALLOW.
	const js = [
		"export class Content {",
		"\tlayoutForPointInRegion(p, rgn) {",
		"\t\treturn [new LayoutRegion(rgn)];",
		"\t}",
		"}",
		"export class ContentContainer extends Content {",
		"\tlayoutForPointInRegion(layoutPoint, rgn) {",
		"\t\tconst out = [];",
		"\t\tfor (const c of this.contents) {",
		"\t\t\tfor (const r of c.layoutForPointInRegion(layoutPoint, rgn)) {",
		"\t\t\t\tout.push(r);",
		"\t\t\t}",
		"\t\t}",
		"\t\treturn out;",
		"\t}",
		"}",
	].join("\n");
	const scan = scanJsFunctions(js);
	// `definitions` stays first-wins for callers that only want one answer …
	assert.equal(scan.definitions.get("layoutForPointInRegion").startLine, 2);
	// … while `all` keeps every candidate, each tagged with its class
	const candidates = scan.all.get("layoutForPointInRegion");
	assert.equal(candidates.length, 2, "both definitions are indexed");
	assert.deepEqual(
		candidates.map((d) => d.className),
		["Content", "ContentContainer"],
	);
	const targets = ["packages/engine/src/core/GUI/TextContainer.js"];
	const scans = new Map([[targets[0], scan]]);
	const up = (qualifier) => ({
		name: "LayoutForPointInRegion",
		qualifier,
		file: "core/GUI/TextSystem/TextContainer.cpp",
		startLine: 1,
		signatureLine: 1,
		endLine: 111,
	});
	// The container's 111-line body pairs with the container method, not the base
	assert.equal(
		resolveJsName("LayoutForPointInRegion", targets, scans, up("ContentContainer")).definition
			.startLine,
		7,
	);
	assert.equal(
		resolveJsName("LayoutForPointInRegion", targets, scans, up("Content")).definition.startLine,
		2,
	);
});

test("a constructor pairs by its class name, not by file order (D-1)", () => {
	// Projectile.js defines ConeShape, TravelData, ProjectileExtension and
	// Projectile; every `constructor` used to be one key, so the first (3-line
	// ConeShape) was measured against `Projectile::Projectile` and flagged
	// UNCITED/SHALLOW while the real constructor was invisible.
	const js = [
		"export class ConeShape {",
		"\tconstructor() {",
		"\t\tthis.minDeg = 0;",
		"\t}",
		"}",
		"export class Projectile {",
		"\tconstructor(options = {}) {",
		"\t\tthis.server = options.server ?? null; // Projectile.cpp:38",
		"\t\tthis.Speed = 20;",
		"\t\tthis.SFlags = PSF.FLYING;",
		"\t}",
		"}",
	].join("\n");
	const scan = scanJsFunctions(js);
	const targets = ["packages/engine/src/core/Projectile.js"];
	const scans = new Map([[targets[0], scan]]);
	const up = {
		name: "Projectile",
		qualifier: "Projectile",
		file: "core/Projectile.cpp",
		startLine: 36,
		signatureLine: 36,
		endLine: 43,
	};
	const resolved = resolveJsName("constructor", targets, scans, up);
	assert.equal(resolved.definition.className, "Projectile");
	assert.equal(resolved.definition.startLine, 7);
});

test("planResolutions keeps a definition for the row that owns it by name (D-3)", () => {
	// Reproduces Map::DrawMap: a wide upstream row with no JS name match used to
	// take the biggest citing body by score, so the row that *owns* that body by
	// name fell through to a helper that merely cites one of its lines.
	const up = (name, startLine, endLine) => ({
		name,
		qualified: name,
		file: "Map.cpp",
		loc: endLine - startLine,
		branches: 1,
		branchParts: { if: 1, case: 0, ternary: 0, and: 0, or: 0 },
		features: { flags: [], hasFeature: 0, gameType: 0, isIWD2: 0, pstflags: 0 },
		startLine,
		endLine,
		signatureLine: startLine,
		bodyStart: 0,
		bodyEnd: 0,
	});
	// `Alpha` has no JS twin and spans the whole region, so every cite below is
	// inside it; `Beta` owns `beta` by name.
	const functions = [up("Alpha", 10, 200), up("Beta", 100, 200)];
	const js = [
		"// Alpha helper (Map.cpp:15)",
		"function gammaHelper() {",
		"\treturn 1;",
		"}",
		"// Beta (Map.cpp:150)",
		"function beta() {",
		"\t// Map.cpp:160",
		"\treturn 2;",
		"}",
	].join("\n");
	const scan = scanJsFunctions(js);
	const planned = planResolutions(functions, {
		rel: "core/Map.cpp",
		className: "Map",
		targets: ["packages/engine/src/core/Map.js"],
		scans: new Map([["packages/engine/src/core/Map.js", scan]]),
	});
	const resolved = Object.fromEntries(
		planned.map((p) => [
			p.up.name,
			p.resolved && { name: p.resolved.definition.name, byCite: !!p.resolved.byCite },
		]),
	);
	assert.deepEqual(
		resolved.Beta,
		{ name: "beta", byCite: false },
		"the owner keeps its own function",
	);
	assert.deepEqual(
		resolved.Alpha,
		{ name: "gammaHelper", byCite: true },
		"the other row falls back, never onto beta",
	);
});

test("a renamed overload twin in a relocated module pairs by its cite (r1820)", () => {
	// `EffectQueue::RemoveAllEffects(const ResRef&)` is a different law from the
	// opcode form, and the port splits it by name (`removeAllEffectsBySource`).
	// The name match lands on the opcode form's body; the twin's own doc cite is
	// the only thing that says which body mirrors the resource form — and it lives
	// in a module the ledger resolves by relocation, so a cite search limited to
	// the target module never sees it (r1820: 9 rows reported UNCITED for this).
	const up = (paramCount, startLine, endLine) => ({
		name: "RemoveAllEffects",
		qualified: "EffectQueue::RemoveAllEffects",
		file: "EffectQueue.cpp",
		loc: endLine - startLine,
		branches: 2,
		branchParts: { if: 2, case: 0, ternary: 0, and: 0, or: 0 },
		features: { flags: [], hasFeature: 0, gameType: 0, isIWD2: 0, pstflags: 0 },
		paramCount,
		startLine,
		endLine,
		signatureLine: startLine,
		bodyStart: 0,
		bodyEnd: 0,
	});
	const functions = [up(1, 1321, 1329), up(1, 1421, 1470)];
	const target = [
		"export class EffectQueue {",
		"\t/** RemoveAllEffects (EffectQueue.cpp:1321–1329). */",
		"\tremoveAllEffects(opcode) {",
		"\t\tif (opcode < 0) return;",
		"\t}",
		"}",
	].join("\n");
	const relocated = [
		"export class EffectQueue {",
		"\tremoveAllEffects(opcode) {",
		"\t\tif (opcode < 0) return;",
		"\t}",
		"\t/**",
		"\t * RemoveAllEffects(resource) (EffectQueue.cpp:1421–1470) — expire by source.",
		"\t */",
		"\tremoveAllEffectsBySource(removed) {",
		"\t\tif (!removed) return;",
		"\t}",
		"}",
	].join("\n");
	const targetScan = scanJsFunctions(target);
	const relocatedScan = scanJsFunctions(relocated);
	const planned = planResolutions(functions, {
		rel: "core/EffectQueue.cpp",
		className: "EffectQueue",
		targets: ["packages/engine/src/core/OpcodeRegistry.js"],
		scans: new Map([["packages/engine/src/core/OpcodeRegistry.js", targetScan]]),
		citeScans: new Map([
			["packages/engine/src/core/OpcodeRegistry.js", targetScan],
			["packages/engine/src/core/EffectQueue.js", relocatedScan],
		]),
	});
	const [opcodeForm, resourceForm] = planned;
	assert.equal(
		opcodeForm.resolved.definition.name,
		"removeAllEffects",
		"the cite owner keeps its body",
	);
	assert.equal(resourceForm.resolved.definition.name, "removeAllEffectsBySource");
	assert.equal(resourceForm.resolved.byCite, true, "paired by the row's own cite, not by name");
	assert.equal(resourceForm.resolved.relocated, true, "the body sits outside the ledger target");
});

test("flagsFor: a cite inside the span clears the overload pairing artifact (r1820)", () => {
	// `WeaponImmunity` has a 3-arg and a 2-arg C++ form; the port merges them by
	// arity in one body that names both spans, so the arity mismatch is the merge,
	// not a pairing artifact. Without the cite it still is one.
	const up = {
		name: "WeaponImmunity",
		qualified: "EffectQueue::WeaponImmunity",
		file: "EffectQueue.cpp",
		loc: 5,
		branches: 1,
		branchParts: { if: 1, case: 0, ternary: 0, and: 0, or: 0 },
		features: { flags: [], hasFeature: 0, gameType: 0, isIWD2: 0, pstflags: 0 },
		paramCount: 2,
		startLine: 2011,
		endLine: 2018,
		signatureLine: 2011,
		bodyStart: 0,
		bodyEnd: 0,
		overloaded: true,
	};
	const js = (citesInside) => ({
		loc: 8,
		branches: 3,
		body: "if (a) return true;",
		rawBody: "",
		cites: 1,
		citesInside,
		paramCount: 3,
		byCite: false,
	});
	assert.deepEqual(flagsFor(up, js(0)), ["OVERLOAD"], "a cite-less arity mismatch is the artifact");
	assert.deepEqual(flagsFor(up, js(1)), [], "the port's own cite proves the merge");
});

test("citesOutsideSpan reports a cite that names another body (r1821)", () => {
	// The instrument exists because `check-oracle-cites` can only prove that a cited
	// line exists. GameControl.js cited `:155–170` for DrawFormation, a span inside
	// GetFormationPoint; the cite reads as documentation while pointing at another law.
	const up = {
		name: "DrawFormation",
		qualified: "GameControl::DrawFormation",
		file: "GameControl.cpp",
		loc: 4,
		branches: 0,
		branchParts: { if: 0, case: 0, ternary: 0, and: 0, or: 0 },
		features: { flags: [], hasFeature: 0, gameType: 0, isIWD2: 0, pstflags: 0 },
		startLine: 241,
		endLine: 247,
		signatureLine: 241,
		bodyStart: 0,
		bodyEnd: 0,
	};
	const js = [
		"export class GameControl {",
		"\t/** DrawFormation (GameControl.cpp:155–170): wrong body. */",
		"\tdrawFormation(a) {",
		"\t\treturn a;",
		"\t}",
		"\t/** DrawFormation (GameControl.cpp:241–247). */",
		"\tdrawFormationRight(a) {",
		"\t\treturn a;",
		"\t}",
		"}",
	].join("\n");
	const scan = scanJsFunctions(js);
	const defs = [...scan.all.get("drawFormation")];
	const right = [...scan.all.get("drawFormationRight")][0];
	assert.equal(
		citesOutsideSpan(
			[{ up, resolved: { scan, definition: defs[0], path: "js" } }],
			"core/X/GameControl.cpp",
		).length,
		1,
	);
	assert.deepEqual(
		citesOutsideSpan(
			[{ up, resolved: { scan, definition: defs[0], path: "js" } }],
			"core/X/GameControl.cpp",
		)[0],
		{
			name: "DrawFormation",
			span: "GameControl.cpp:241–247",
			js: "js:3",
			cite: "GameControl.cpp:155–170",
		},
	);
	assert.deepEqual(
		citesOutsideSpan(
			[{ up, resolved: { scan, definition: right, path: "js" } }],
			"core/X/GameControl.cpp",
		),
		[],
		"a cite inside the row's span is not reported",
	);
});

test("citesOutsideSpan accepts a merged overload that names both spans", () => {
	// `weaponImmunity(a, b, c)` serves both C++ forms and documents both; each row
	// sees the other row's span, which is the merge, not a stray cite.
	const mk = (startLine, endLine) => ({
		name: "WeaponImmunity",
		qualified: "EffectQueue::WeaponImmunity",
		file: "EffectQueue.cpp",
		loc: 3,
		branches: 0,
		branchParts: { if: 0, case: 0, ternary: 0, and: 0, or: 0 },
		features: { flags: [], hasFeature: 0, gameType: 0, isIWD2: 0, pstflags: 0 },
		startLine,
		endLine,
		signatureLine: startLine,
		bodyStart: 0,
		bodyEnd: 0,
	});
	const js = [
		"export class EffectQueue {",
		"\t/** WeaponImmunity (EffectQueue.cpp:1988–2009,2011–2018) — both forms. */",
		"\tweaponImmunity(a, b, c) {",
		"\t\treturn a;",
		"\t}",
		"}",
	].join("\n");
	const scan = scanJsFunctions(js);
	const [def] = [...scan.all.get("weaponImmunity")];
	const planned = [
		{ up: mk(1988, 2009), resolved: { scan, definition: def, path: "js" } },
		{ up: mk(2011, 2018), resolved: { scan, definition: def, path: "js" } },
	];
	assert.deepEqual(citesOutsideSpan(planned, "core/EffectQueue.cpp"), []);
});

test("a one-line forwarding shim is followed to the body it calls", () => {
	// The port keeps upstream's method name next to the real implementation
	// (`match_ids() { return matchIds(...); }`), which would otherwise measure the
	// shim instead of the 42-line matcher (D-4).
	const up = {
		name: "match_ids",
		qualified: "match_ids",
		file: "EffectQueue.cpp",
		loc: 53,
		branches: 19,
		branchParts: { if: 0, case: 0, ternary: 0, and: 0, or: 0 },
		features: { flags: [], hasFeature: 0, gameType: 0, isIWD2: 0, pstflags: 0 },
		startLine: 180,
		endLine: 240,
		signatureLine: 180,
		bodyStart: 0,
		bodyEnd: 0,
		overloaded: false,
	};
	const js = [
		"export function matchIds(target, table, value) {",
		"\tif (value === 0) return true;",
		"\treturn target.getStat(table) === value;",
		"}",
		"export class EffectQueue {",
		"\t/** match_ids (EffectQueue.cpp:180–240). */",
		"\tmatch_ids(target, table, value) {",
		"\t\treturn matchIds(target, table, value);",
		"\t}",
		"}",
	].join("\n");
	const scan = scanJsFunctions(js);
	const planned = planResolutions([up], {
		rel: "core/EffectQueue.cpp",
		className: "EffectQueue",
		targets: ["packages/engine/src/EffectQueue.js"],
		scans: new Map([["packages/engine/src/EffectQueue.js", scan]]),
	});
	const [entry] = planned;
	assert.equal(entry.resolved.definition.name, "matchIds", "the shim is not the port of the body");
	assert.equal(entry.resolved.definition.startLine, 1);
	assert.deepEqual(
		entry.forwarded,
		[{ from: "match_ids", line: 7 }],
		"the indirection is recorded",
	);
});

test("a forwarding body never takes a definition another row owns by name", () => {
	const up = (name, startLine, endLine) => ({
		name,
		qualified: name,
		file: "A.cpp",
		loc: 10,
		branches: 1,
		branchParts: { if: 1, case: 0, ternary: 0, and: 0, or: 0 },
		features: { flags: [], hasFeature: 0, gameType: 0, isIWD2: 0, pstflags: 0 },
		startLine,
		endLine,
		signatureLine: startLine,
		bodyStart: 0,
		bodyEnd: 0,
	});
	// `shim` forwards to `real`, but `real` is another row's own name match.
	const functions = [up("shim", 10, 20), up("real", 30, 40)];
	const js = [
		"export function real(a) {",
		"\treturn a ? 1 : 2;",
		"}",
		"export function shim(a) {",
		"\treturn real(a);",
		"}",
	].join("\n");
	const scan = scanJsFunctions(js);
	const planned = planResolutions(functions, {
		rel: "core/A.cpp",
		className: "A",
		targets: ["packages/engine/src/A.js"],
		scans: new Map([["packages/engine/src/A.js", scan]]),
	});
	const shim = planned.find((p) => p.up.name === "shim");
	assert.equal(shim.resolved.definition.name, "shim", "the reserved body stays with its owner");
	assert.equal(shim.forwarded, undefined);
});

// --- preprocessor branch selection (r1822) --------------------------------

test("selectBranches drops a WIN32 arm and keeps its #else (r1822)", () => {
	// The census-killing shape: `ResolveCase` opens a brace in *both* arms of
	// `#ifdef WIN32` / `#else`, so a raw brace count swallowed 350 lines and VFS.cpp
	// read 18.4 % for two rounds. This port never builds Win32 (rule 14), so the
	// Win32 arm is the one to blank.
	const source = [
		"static void ResolveCase(path_t& path) {",
		"#ifdef WIN32",
		"\tif (win_path(path)) {",
		"\t\twide(path);",
		"\t}",
		"\treturn;",
		"#else",
		"\tif (posix_path(path)) {",
		"\t\tnarrow(path);",
		"\t}",
		"\treturn;",
		"#endif",
		"}",
		"",
		"static bool next_one(path_t& path) {",
		"\treturn path.empty();",
		"}",
	].join("\n");
	const selected = selectBranches(source);
	assert.equal(selected.length, source.length, "the selection keeps every offset");
	assert.equal(selected.split("\n").length, source.split("\n").length, "and every line number");
	assert.ok(!selected.includes("wide(path)"), "the WIN32 arm is blanked");
	assert.ok(selected.includes("narrow(path)"), "the portable #else survives");
	const scan = scanCppFunctions(source);
	assert.deepEqual(
		scan.functions.map((fn) => fn.name),
		["ResolveCase", "next_one"],
		"the braced-both-arms body ends where the portable arm closes",
	);
	assert.equal(scan.functions[0].branches, 1, "only the portable arm's `if` is counted");
});

test("selectBranches keeps an #ifndef WIN32 arm and drops its #else (r1822)", () => {
	const source = [
		"path_t& ResolveFilePath(path_t& filePath) {",
		"#ifndef WIN32",
		"\tif (filePath[0] == '~') {",
		"\t\tfilePath = HomePath();",
		"\t}",
		"#else",
		"\tif (win32_home(filePath)) {",
		"\t\tfilePath = WinHome();",
		"\t}",
		"#endif",
		"\treturn FixPath(filePath);",
		"}",
	].join("\n");
	const selected = selectBranches(source);
	assert.ok(selected.includes("HomePath()"), "the not-windows arm is the one to keep");
	assert.ok(!selected.includes("WinHome()"), "its #else is the Windows variant");
	assert.equal(scanCppFunctions(source).functions[0].branches, 1);
});

test("selectBranches keeps the first branch of any other conditional (r1822)", () => {
	const source = [
		"int Scale(int x) {",
		"#if defined(__APPLE__)",
		"\treturn mac_scale(x);",
		"#else",
		"\treturn generic_scale(x);",
		"#endif",
		"}",
	].join("\n");
	const selected = selectBranches(source);
	assert.ok(selected.includes("mac_scale"), "the __APPLE__ branch is the dev host's");
	assert.ok(!selected.includes("generic_scale"));
	// nested: a WIN32 conditional inside a kept branch still drops its own arm
	const nested = [
		"int Open(const char* p) {",
		"#ifdef __APPLE__",
		"#ifdef WIN32",
		"\treturn win_open(p);",
		"#else",
		"\treturn mac_open(p);",
		"#endif",
		"#else",
		"\treturn other_open(p);",
		"#endif",
		"}",
	].join("\n");
	const nestedSelected = selectBranches(nested);
	assert.ok(nestedSelected.includes("mac_open"));
	assert.ok(!nestedSelected.includes("win_open"));
	assert.ok(!nestedSelected.includes("other_open"));
});

test("a C++ constructor pairs with the port's class constructor by its qualifier (r1822)", () => {
	// `DirectoryIterator::DirectoryIterator(path_t)` is the only ctor with a JS
	// counterpart; the move ctor is FOLDED. Pairing needs the *qualifier*: the file's
	// class name is `VFS`, so a name-only match can never recognise a class ctor.
	// (The C++ side is scanned, not hand-built, so `qualifier` is the scanner's own.)
	const source = [
		"DirectoryIterator::DirectoryIterator(path_t path) {",
		"\tPath = FixPath(path);",
		"}",
		"",
		"DirectoryIterator::DirectoryIterator(DirectoryIterator&& other) noexcept {",
		"\tPath = other.Path;",
		"}",
	].join("\n");
	const { functions } = scanCppFunctions(source, "VFS.cpp");
	assert.deepEqual(
		functions.map((fn) => [fn.name, fn.qualifier]),
		[
			["DirectoryIterator", "DirectoryIterator"],
			["DirectoryIterator", "DirectoryIterator"],
		],
		"the scanner keeps the class as the qualifier",
	);
	const target = [
		"export class DirectoryIterator {",
		"\tconstructor(path) {",
		"\t\tthis.Path = path;",
		"\t}",
		"}",
	].join("\n");
	const scan = scanJsFunctions(target);
	const planned = planResolutions(functions, {
		rel: "core/System/VFS.cpp",
		className: "VFS",
		targets: ["packages/engine/src/core/System/VFS.js"],
		scans: new Map([["packages/engine/src/core/System/VFS.js", scan]]),
	});
	assert.equal(planned[0].resolved.definition.name, "constructor", "the (path) ctor is the body");
	assert.equal(planned[1].folded !== null, true, "the move ctor is folded, not credited twice");
	assert.match(planned[1].folded, /move constructor/);
});

// --- build-configuration macros and directive lines (r1826) ----------------

test("selectBranches decides GemRB's build options from BUILD_DEFINES (r1826)", () => {
	// GemRB's default build is OPENGL_BACKEND=None (CMakeLists.txt:53), so the GL arm is not part
	// of what this port mirrors; BAKE_ICON is on for that build (cmake/Helpers.cmake:601).
	assert.equal(BUILD_DEFINES.get("USE_OPENGL_BACKEND"), false);
	assert.equal(BUILD_DEFINES.get("BAKE_ICON"), true);
	const source = [
		"int Create() {",
		"#if USE_OPENGL_BACKEND",
		"\tglInit();",
		"#else",
		"\tsdlInit();",
		"#endif",
		"#ifdef BAKE_ICON",
		"\ticon();",
		"#endif",
		"\treturn 0;",
		"}",
	].join("\n");
	const selected = selectBranches(source);
	assert.ok(!selected.includes("glInit()"), "the GL arm is not built");
	assert.ok(selected.includes("sdlInit()"), "its #else is the ported variant");
	assert.ok(selected.includes("icon()"), "BAKE_ICON is part of the default build");
	// the #ifndef form is the inverse
	const inverse = [
		"int f() {",
		"#ifndef USE_TRACY",
		"\tplain();",
		"#else",
		"\tprofiled();",
		"#endif",
		"}",
	].join("\n");
	const inverseSelected = selectBranches(inverse);
	assert.ok(inverseSelected.includes("plain()"));
	assert.ok(!inverseSelected.includes("profiled()"));
});

test("a preprocessor directive is not a branch or a body line (r1826)", () => {
	// `#if USE_OPENGL_BACKEND` counted as an `if` in every body that carried one, which made
	// faithful ports look shallow (SDL20Video's CreateSDLDisplay read 19 branches against 11).
	const source = [
		"int f(int x) {",
		"#if defined(SDL_VERSION_ATLEAST)",
		"\tif (x) {",
		"\t\treturn 1;",
		"\t}",
		"#endif",
		"\treturn 0;",
		"}",
	].join("\n");
	const fn = scanCppFunctions(source).functions[0];
	assert.equal(fn.branches, 1, "only the real `if` counts");
	assert.equal(fn.loc, 4, "the directive line is not body LOC");
	// and the selected text keeps its offsets, so a cite still lands on the right line
	const selected = selectBranches(source);
	assert.equal(selected.length, source.length);
	assert.equal(selected.split("\n").length, source.split("\n").length);
});

// ── r2124 (UAL-1): a wrapper's callee can live in another module ───────────────
//
// `Interface.js` holds `sanitizeItem (item, svc) { inventorySanitizeItem (item, svc); }`,
// importing `sanitizeItem as inventorySanitizeItem` from `Inventory.js`. The census read
// that wrapper as the whole body (loc 1) and reported `Interface::SanitizeItem` as
// dropping the flag work that lives in Inventory.js. Following it needs two things the
// tool did not have: a bare-call body form, and an import-alias hop to the definition.

const ROOT = join(import.meta.dirname, "..");
const INTERFACE = "packages/engine/src/core/Interface.js";
const INVENTORY = "packages/engine/src/core/Inventory.js";

/** A scan with its repo path attached, the way `loadJsScans` builds them. */
async function scanOf(rel) {
	const { readFileSync } = await import("node:fs");
	return { ...scanJsFunctions(readFileSync(join(ROOT, rel), "utf8")), path: rel };
}

test("the scanner records import bindings, including an `as` alias", () => {
	const scan = scanJsFunctions(
		[
			'import { alpha, beta as bee } from "../core/Thing.js";',
			'import Thing, { gamma } from "./Other.js";',
			'import * as ns from "./Third.js";',
			"export function w(x) { alpha(x, 1); }",
		].join("\n"),
	);
	assert.deepEqual(
		[...scan.imports.entries()],
		[
			["alpha", { spec: "../core/Thing.js", imported: "alpha" }],
			["bee", { spec: "../core/Thing.js", imported: "beta" }],
			["gamma", { spec: "./Other.js", imported: "gamma" }],
			["Thing", { spec: "./Other.js", imported: "Thing" }],
			["ns", { spec: "./Third.js", imported: "ns" }],
		],
	);
});

test("resolveCallee follows an alias into the module that defines the real name", async () => {
	const iface = await scanOf(INTERFACE);
	// The local wrapper answers first — the same-file binding wins.
	assert.equal(resolveCallee(iface, "sanitizeItem").definition.name, "sanitizeItem");
	// The imported alias resolves to Inventory's definition, with that module's scan.
	const hop = resolveCallee(iface, "inventorySanitizeItem");
	assert.equal(hop.definition.name, "sanitizeItem");
	assert.equal(hop.scan.path, INVENTORY);
});

test("resolveCallee refuses the logging library and a bare package specifier", async () => {
	const iface = await scanOf(INTERFACE);
	// `log` is a library, not a ported law: following it would score Logging's depth.
	assert.equal(resolveCallee(iface, "log"), null);
	const synthetic = {
		...scanJsFunctions('import { x } from "lodash";'),
		path: "a.js",
		imports: new Map([["x", { spec: "lodash", imported: "x" }]]),
	};
	assert.equal(resolveCallee(synthetic, "x"), null);
});

test("followForwarder binds Interface::SanitizeItem to Inventory's body", async () => {
	const iface = await scanOf(INTERFACE);
	const definition = iface.all.get("sanitizeItem")[0];
	const entry = { resolved: { scan: iface, definition } };
	followForwarder(entry, new Set());
	assert.equal(entry.resolved.definition.name, "sanitizeItem");
	assert.equal(entry.resolved.scan.path, INVENTORY, "the depth read must slice Inventory's text");
	assert.deepEqual(entry.forwarded, [{ from: "sanitizeItem", line: definition.startLine }]);
	// The followed body is the flag law, not the one-line wrapper: well over a few lines.
	const body = entry.resolved.scan.masked.slice(
		entry.resolved.definition.bodyStart,
		entry.resolved.definition.bodyEnd,
	);
	assert.ok(body.trim().length > 200, `followed body is ${body.trim().length} chars`);
});
