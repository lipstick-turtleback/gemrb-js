// SPDX-License-Identifier: GPL-2.0-or-later
// check-span-edges.test.js — pins the span-edge gate.
//
// The gate exists because wave 24 measured that a span ending on the blank line after a body is a
// defect 25 times out of 25, and no gate in the chain looked at span edges at all
// (`check-spec-cites` checks bounds, `check-spec-bare-cites` checks which file a bare `:NNN`
// belongs to). The cases build a two-file oracle and a handful of pages, because the real tree is
// inside the ceiling today and its numbers move while other passes edit it: the fixture is the law,
// the summary line is the measurement.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
	CEILING,
	classify,
	indexOracle,
	ratchetErrors,
	treeSuspects,
	verdict,
} from "./check-span-edges.mjs";
import { indexPort } from "./check-spec-cites.mjs";

/** The fixture oracle: one C++ file and one Python file with every edge shape the gate names. */
const CPP = [
	"#include <x>", // 1 code (a preprocessor line is not a comment)
	"", // 2 blank
	"// lead comment", // 3 comment, attached to 4
	"void f() {", // 4
	"    int a = 1;", // 5
	"", // 6 blank
	"    // banner that introduces g", // 7 comment, detached (8 is blank)
	"", // 8 blank
	"void g() {", // 9
	"    int b = 2;", // 10
	"}", // 11
	"", // 12 blank
	"// trailing note about g", // 13 comment, detached (12 is blank)
	"", // 14 blank
	"/* block banner", // 15 comment
	"   second line", // 16 comment
	"*/", // 17 comment
	"",
].join("\n");
const PY = [
	"def f():", // 1
	"    # lead", // 2 comment, attached to 3
	"    return 1", // 3
	"", // 4 blank
	"",
].join("\n");

/** The SPANEDGE-3 fixture: a helper that ends on its own brace, and one whose body runs on. */
const CUT_CPP = [
	"int One() {", // 1
	"    return 1;", // 2
	"}", // 3
	"", // 4 blank
	"int Two() {", // 5 head, body ends 11
	"    if (1) {", // 6 a block opener that defines nothing
	"        return 2;", // 7
	"    } else if (2) {", // 8 a block opener on a closing brace
	"        return 3;", // 9
	"    }", // 10
	"}", // 11
].join("\n");
/** The port fixture: a `.js` span resolves here, not in the oracle (SPANEDGE-1's second half). */
const PORT_JS = [
	"export function first() {", // 1
	"\treturn 1;", // 2
	"}", // 3
	"", // 4 blank
	"// a banner for second", // 5 detached comment
	"", // 6 blank
	"export function second() {", // 7
	"\treturn 2;", // 8
	"}", // 9
].join("\n");
const CUT_PY = [
	"def long():", // 1
	"    value = 1", // 2
	"    return value", // 3
	"", // 4 blank
	"def short():", // 5 head, body ends 6 (a bare `return` is a house-style tail)
	"    return 2", // 6
	"def wide():", // 7 head, body ends 9 — a substantive tail after line 7
	"    value = 3", // 8
	"    return value", // 9
].join("\n");

/**
 * A fixture tree: `docs` under the mechanics dir, the oracle under the vendored path shape.
 * @param {Record<string, string>} [docs] page name → markdown
 * @returns {{dirs: string[], index: Map<string, string[]>, root: string, cleanup: () => void}}
 */
function tree(docs = {}) {
	const root = mkdtempSync(join(tmpdir(), "span-edges-"));
	const write = (rel, text) => {
		const full = join(root, rel);
		mkdirSync(join(full, ".."), { recursive: true });
		writeFileSync(full, text);
	};
	write("_refs_/gemrb-master/gemrb/core/A.cpp", CPP);
	write("_refs_/gemrb-master/gemrb/GUIScripts/B.py", PY);
	write("packages/engine/src/core/Port.js", PORT_JS);
	write("_refs_/gemrb-master/gemrb/core/Cut.cpp", CUT_CPP);
	write("_refs_/gemrb-master/gemrb/GUIScripts/Cut.py", CUT_PY);
	for (const [name, text] of Object.entries(docs))
		write(`packages/engine-docs/mechanics/${name}`, text);
	return {
		root,
		dirs: [join(root, "packages/engine-docs/mechanics")],
		index: indexOracle(join(root, "_refs_/gemrb-master/gemrb")),
		portIndex: indexPort([{ label: "the port", root: join(root, "packages") }]),
		cleanup: () => rmSync(root, { recursive: true, force: true }),
	};
}

/** Audit a fixture page and clean up. */
const page = (markdown) => {
	const fixture = tree({ "page.md": `${markdown}\n` });
	try {
		return treeSuspects({
			dirs: fixture.dirs,
			index: fixture.index,
			portIndex: fixture.portIndex,
			root: fixture.root,
		});
	} finally {
		fixture.cleanup();
	}
};

test("a span whose two edges sit on the body is clean", () => {
	const result = page("`A.cpp:4–5` is the body.");
	assert.deepEqual(result.suspects, []);
	assert.equal(result.stats.spans, 1);
	assert.equal(result.stats.ok, 1);
});

test("a blank end fails, naming the end and quoting the oracle line it found", () => {
	const result = page("`A.cpp:4–6` runs one line past the closing brace.");
	assert.equal(result.suspects.length, 1);
	assert.equal(result.suspects[0].kind, "blank");
	assert.match(result.suspects[0].detail, /end blank/u);
	assert.equal(result.suspects[0].span, "4–6");
	assert.equal(result.suspects[0].got, "");
});

test("a blank start fails: a span cannot open on a line that holds nothing", () => {
	const result = page("`A.cpp:6–9` opens on the gap above g.");
	assert.equal(result.suspects.length, 1);
	assert.match(result.suspects[0].detail, /start blank/u);
});

test("a one-line cite to a blank line fails, a one-line cite of a comment does not", () => {
	const blank = page("see `A.cpp:6` for the gap");
	assert.equal(blank.suspects.length, 1);
	assert.equal(blank.suspects[0].kind, "blank");
	// A comment line carries text: `the comment at A.cpp:3435 says …` is a legal claim, and the
	// gate cannot judge it, so it is a decision, not an oversight (see the gate's header).
	const comment = page("`A.cpp:3` says what f does");
	assert.deepEqual(comment.suspects, []);
	assert.equal(comment.stats.spans, 1);
});

test("a comma group is judged span by span, not as one cite", () => {
	const result = page("`A.cpp:4–5,10–12` and `A.cpp:4–5,9–11`.");
	assert.equal(result.stats.cites, 2);
	assert.equal(result.stats.spans, 4);
	assert.equal(result.suspects.length, 1, "only 10–12 ends on a blank line");
	assert.equal(result.suspects[0].span, "10–12");
});

test("a lead comment and a trailing comment are exempt, and counted", () => {
	const lead = page("`A.cpp:3–5` starts at the block's lead comment.");
	assert.deepEqual(lead.suspects, []);
	assert.deepEqual(
		lead.exemptions.map((entry) => `${entry.kind}:${entry.side}`),
		["attached:start"],
	);
});

test("a whole comment block is exempt: the page is citing the comment itself", () => {
	const result = page('`A.cpp:15–17` — "block banner, second line".');
	assert.deepEqual(result.suspects, []);
	assert.deepEqual(
		result.exemptions.map((entry) => `${entry.kind}:${entry.side}`),
		["comment-block:start", "comment-block:end"],
	);
});

test("a comment edge that names its object as a comment is exempt within the window", () => {
	const result = page("the comment at `A.cpp:9–13` explains g");
	assert.deepEqual(result.suspects, []);
	assert.deepEqual(
		result.exemptions.map((entry) => `${entry.kind}:${entry.side}`),
		["cue:comment:end"],
	);
});

test("a detached comment edge fails when the sentence never calls it a comment", () => {
	const result = page("`A.cpp:9–13` is the pair of functions");
	assert.equal(result.suspects.length, 1);
	assert.equal(result.suspects[0].kind, "comment");
	assert.match(result.suspects[0].detail, /end comment/u);
	assert.equal(result.suspects[0].got, "// trailing note about g");
});

test("a Python `#` line is a comment edge; its block form is exempt when attached", () => {
	const result = page("`B.py:2–3` is the body, `B.py:3–4` is not.");
	assert.equal(result.suspects.length, 1);
	assert.equal(result.suspects[0].span, "3–4");
	assert.equal(result.exemptions.length, 1);
	assert.equal(result.exemptions[0].kind, "attached");
});

test("the docs' placeholder is not a cite", () => {
	const result = page("`File.cpp:1–2` is the shape, not a file.");
	assert.equal(result.stats.cites, 0);
	assert.deepEqual(result.suspects, []);
});

test("classify: block comments, preprocessor lines, dereferences and strings", () => {
	const text = [
		"#include <x>", // code, not a Python comment
		"/* opens", // comment
		"   *continuation", // comment
		"*/", // comment
		"*ptr = 1;", // code: a dereference is not a comment
		'\tconst char *url = "http://x"; // trailing', // code
		"", // blank
	].join("\n");
	assert.deepEqual(classify(text, "A.cpp"), [
		"code",
		"comment",
		"comment",
		"comment",
		"code",
		"code",
		"blank",
	]);
	assert.deepEqual(classify("# a comment\nx = 1\n", "B.py"), ["comment", "code", "blank"]);
});

test("a planted bad span turns a clean fixture red (the gate bites)", () => {
	const fixture = tree({ "page.md": "`A.cpp:4–5` is clean.\n" });
	try {
		const before = treeSuspects({ dirs: fixture.dirs, index: fixture.index, root: fixture.root });
		assert.deepEqual(before.suspects, []);
		writeFileSync(join(fixture.dirs[0], "page.md"), "`A.cpp:4–5` then `A.cpp:5–14` drifted.\n");
		const after = treeSuspects({ dirs: fixture.dirs, index: fixture.index, root: fixture.root });
		assert.equal(after.suspects.length, 1);
		assert.equal(after.suspects[0].span, "5–14");
		assert.equal(after.suspects[0].kind, "blank");
		assert.match(after.suspects[0].detail, /end blank/u);
	} finally {
		fixture.cleanup();
	}
});

test("the floor guard fires: a scanner that stops seeing spans must not look clean", () => {
	const result = verdict({ spans: 3, files: 1 }, 0, {
		check: true,
		floors: { spans: 10, files: 1 },
	});
	assert.equal(result.failed, true);
	assert.match(result.errors[0], /check-span-edges: only 3 span\(s\) in 1 file\(s\)/u);
	assert.match(result.errors[0], /floors 10\/1/u);
});

test("a too-eager ratchet fails: the ceiling may not sit below the measured backlog", () => {
	// The ceiling is a *claim* about the tree, so it can only be measured, never guessed. Audit a
	// fixture, take the backlog the gate itself counts, and show both sides of the error: one below
	// the measurement fails, the measurement itself passes.
	const result = page("`A.cpp:4–6` and `A.cpp:5–14`.");
	const backlog = result.suspects.length;
	assert.equal(backlog, 2);
	const floors = { spans: 1, files: 1 };
	const eager = verdict(result.stats, backlog, { check: true, ceiling: backlog - 1, floors });
	assert.equal(eager.failed, true);
	assert.match(
		eager.errors[0],
		new RegExp(
			`check-span-edges: ${backlog} span\\(s\\) with a bad edge exceed the ceiling ${backlog - 1}`,
			"u",
		),
	);
	assert.equal(
		verdict(result.stats, backlog, { check: true, ceiling: backlog, floors }).failed,
		false,
	);
	// And the tree-wide constant is a whole number, not a fraction somebody shaved.
	assert.ok(Number.isInteger(CEILING) && CEILING >= 0);
});

test("the ceiling is a ratchet: at the ceiling it passes, above it fails", () => {
	assert.equal(CEILING >= 0, true);
	const stats = { spans: 100, files: 10 };
	const floors = { spans: 10, files: 1 };
	assert.equal(verdict(stats, 2, { check: true, ceiling: 2, floors }).failed, false);
	const over = verdict(stats, 3, { check: true, ceiling: 2, floors });
	assert.equal(over.failed, true);
	assert.match(over.errors[0], /exceed the ceiling 2/u);
	// Without --check the same tree only reports: the ratchet is the gate's, not the reader's.
	assert.equal(verdict(stats, 3, { check: false, ceiling: 2, floors }).failed, false);
});

test("a span that stops inside the definition it just reached is a head cut", () => {
	// SPANEDGE-3. `int Two() {` is the span's last line and its body runs to 11, so the span names a
	// fragment: this is the shape that read `strrefs.h:21–215` as the whole `HCStrings` enum while 9
	// enumerators sat outside it.
	const cpp = page("`Cut.cpp:1–5` stops on `Two`'s own head.");
	assert.equal(cpp.suspects.length, 1);
	assert.equal(cpp.suspects[0].kind, "head");
	assert.match(cpp.suspects[0].detail, /end inside Two, whose body ends 11/u);
	// The second-to-last line counts too: `SetControlStatus`'s `{` sat one line above the span end.
	const beside = page("`Cut.cpp:1–6` stops one line into `Two`.");
	assert.equal(beside.suspects.length, 1);
	assert.match(beside.suspects[0].detail, /end inside Two/u);
	// Python is measured by indentation, so a `def` on the last line cuts the same way.
	const py = page("`Cut.py:1–7` stops on `wide`'s own line.");
	assert.equal(py.suspects.length, 1);
	assert.match(py.suspects[0].detail, /end inside wide, whose body ends 9/u);
});

test("a span that ends on the body's own last line is not a head cut", () => {
	const helper = page("`Cut.cpp:1–3` is all of `One`.");
	assert.deepEqual(helper.suspects, []);
	const whole = page("`Cut.cpp:5–11` is all of `Two`.");
	assert.deepEqual(whole.suspects, []);
	const py = page("`Cut.py:1–3` is all of `long`.");
	assert.deepEqual(py.suspects, []);
	// A one-line cite names a line, not a body: `Cut.cpp:5` cannot cut anything.
	const single = page("see `Cut.cpp:5` for the head");
	assert.deepEqual(single.suspects, []);
});

test("a block opener on a closing brace is not a definition head", () => {
	// `} else if (2) {` ends with `{` and carries `(`, so the naive shape test calls it a head. The
	// three suspects this rule reported on landing were all this shape; the keyword strip after the
	// brace run is what keeps the tree at zero.
	const result = page("`Cut.cpp:5–8` stops on the `else if` limb.");
	assert.deepEqual(result.suspects, []);
	assert.equal(result.stats.spans, 1);
});

test("a `.js` span is judged against the port, not skipped", () => {
	// SPANEDGE-1's second half: `.js` was missing from the cite pattern, so every port-to-port span
	// was invisible. Measured on landing, the extension found 25 defects in 357 spans.
	const clean = page("`Port.js:1–2` is the top of `first`.");
	assert.deepEqual(clean.suspects, []);
	const blank = page("`Port.js:1–4` runs one line past the closing brace.");
	assert.equal(blank.suspects.length, 1);
	assert.equal(blank.suspects[0].kind, "blank");
	// Bounds are the sibling gate's law: a span past EOF is *unresolved* here, never judged.
	const orphan = page("`Port.js:9–12` is past the end of the file.");
	assert.equal(orphan.suspects.length, 0);
	assert.equal(orphan.stats.unresolved, 1);
	// A JS cite the port does not have is unresolved too, not silently clean.
	const unknown = page("`Nope.js:1–2` names a file the port does not have.");
	assert.equal(unknown.suspects.length, 0);
	assert.equal(unknown.stats.unresolved, 1);
});

test("a span that stops on the last statement, with only closing braces left, is house style", () => {
	// SPANEDGE-4's tail exemption, measured on the tree at 105 spans: the style stops on the last
	// statement and leaves the `}` lines out. `Cut.cpp:1–9` ends on `return 3;`; only `}` `}` follow.
	const result = page("`Cut.cpp:1–9` stops on the last statement of `Two`.");
	assert.deepEqual(result.suspects, []);
	assert.deepEqual(
		result.exemptions.map((entry) => entry.kind),
		["tail"],
	);
});

test("a fragment kept on purpose must say `slice`", () => {
	// A slice and a sloppy cut are structurally identical, so only the sentence can decide — and the
	// gate makes it say so. Measured on landing: 5 spans needed the word.
	const unmarked = page("`Cut.cpp:1–6` stops inside `Two`.");
	assert.equal(unmarked.suspects.length, 1);
	assert.equal(unmarked.suspects[0].kind, "head");
	const marked = page("`Cut.cpp:1–6` is a slice of `Two`.");
	assert.deepEqual(marked.suspects, []);
	assert.deepEqual(
		marked.exemptions.map((entry) => entry.kind),
		["slice:slice"],
	);
});

test("the history ratchet fails only above the allowance, and names both numbers", () => {
	// `decisions.md` cannot be held to zero: it quotes spans as they stood and rule 7 forbids
	// rewriting an entry. So the law is "never worse", and this pins it without spawning the gate.
	const file = "docs/engine/decisions.md";
	const problems = (count) => Array.from({ length: count }, () => ({ file }));
	const ratchet = new Map([[file, 3]]);
	assert.deepEqual(ratchetErrors(problems(0), ratchet), []);
	assert.deepEqual(ratchetErrors(problems(3), ratchet), [], "at the allowance is allowed");
	const over = ratchetErrors(problems(4), ratchet);
	assert.equal(over.length, 1);
	assert.match(over[0], /has 4 bad edge\(s\), above its ratchet of 3/u);
	assert.match(over[0], /a history file may not get worse/u);
	// A file the ratchet does not name is never judged here: it belongs to the ceiling law.
	assert.deepEqual(ratchetErrors([{ file: "packages/engine-docs/mechanics/x.md" }], ratchet), []);
});
