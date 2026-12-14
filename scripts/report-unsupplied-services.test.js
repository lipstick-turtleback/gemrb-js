// SPDX-License-Identifier: GPL-2.0-or-later
// report-unsupplied-services.test.js — pins the W19-S1-08 / W19-S5-09 instrument fix.
//
// Three failures made the report unquotable: it read raw file text (so prose counted as a read,
// and a name defined only in a comment counted as supplied), it only recognised
// `services.<name>` (so every `services.<name>?.()` and `this.services.<name>` in the GUI slice
// was invisible — the family behind W19-S5-02…05), and it printed an unbounded list. Each case
// runs the real script against a throwaway tree (`--root`), so the pinned behaviour is the
// shipped one.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import {
	definedNames,
	NAME_LIMIT,
	serviceReads,
	stripComments,
} from "./report-unsupplied-services.mjs";

const SCRIPT = new URL("./report-unsupplied-services.mjs", import.meta.url).pathname;

/** A throwaway checkout: engine files under packages/engine/src, suppliers under apps/game. */
function fixture(engineFiles, supplierFiles = {}) {
	const root = mkdtempSync(join(tmpdir(), "grb-unsupplied-"));
	for (const [rel, text] of Object.entries(engineFiles)) {
		const path = join(root, "packages/engine/src", rel);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, text);
	}
	for (const [rel, text] of Object.entries(supplierFiles)) {
		const path = join(root, "apps/game", rel);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, text);
	}
	return {
		root,
		run: () => spawnSync(process.execPath, [SCRIPT, "--root", root], { encoding: "utf8" }),
		cleanup: () => rmSync(root, { recursive: true, force: true }),
	};
}

/**
 * The report's first line is the count; every following row is `name sites…`.
 *
 * A child that never ran used to reach the assertions as `NaN`, which read as a wrong report
 * rather than as a broken spawn (rule 12): every case now fails with the child's own status and
 * stderr, so a flake under `npm test` names its cause.
 */
function rows(out) {
	if (out.error)
		throw new Error(`the report child did not run: ${out.error.code} ${out.error.message}`);
	// The report writes plain strings (W24-GATE-1), but the parse still strips ANSI so a future
	// colour escape cannot turn the count into NaN again.
	const ansi = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");
	const lines = out.stdout.replaceAll(ansi, "").trimEnd().split("\n");
	const count = Number(lines[0]);
	if (Number.isNaN(count)) {
		throw new Error(
			`the report printed no count line (status ${out.status}):\nstdout: ${JSON.stringify(out.stdout)}\nstderr:\n${out.stderr}`,
		);
	}
	const names = lines
		.slice(1)
		.filter((line) => !line.startsWith("…"))
		.map((line) => line.split(" ")[0]);
	return { count, names, lines };
}

test("stripComments blanks comments, keeps the line count and never touches a string", () => {
	const text = [
		'const a = "// not a comment";',
		"// services.ghost — prose",
		"/* services.ghost2",
		"   still prose */",
		`const b = \`x \${a} // in a template\`;`,
	].join("\n");
	const out = stripComments(text);
	assert.equal(out.split("\n").length, text.split("\n").length, "line numbers stay usable");
	assert.ok(out.includes('"// not a comment"'), "a string is code");
	assert.ok(!out.includes("services.ghost"), "a line comment is blanked");
	assert.ok(!out.includes("still prose"), "a block comment is blanked across lines");
	assert.ok(out.includes("const b ="), "code after a block comment survives");
});

test("a `services.x` mentioned only in a comment is prose, not a read (W19-S1-08)", () => {
	const f = fixture({
		"A.js": [
			"export function f(services) {",
			"\t// this used to read services.ghost, see services.ghost too",
			"\t/* services.ghostBlock */",
			"\treturn 1;",
			"}",
		].join("\n"),
	});
	try {
		const r = rows(f.run());
		assert.equal(r.count, 0, r.lines.join("\n"));
		assert.deepEqual(r.names, []);
	} finally {
		f.cleanup();
	}
});

test("a name defined only inside a comment is not a supplier either", () => {
	const f = fixture(
		{ "A.js": "export function f(services) {\n\treturn services.phantom?.();\n}\n" },
		{ "B.js": "// const hooks = { phantom: () => 1 };\nexport const nothing = {};\n" },
	);
	try {
		const r = rows(f.run());
		assert.equal(r.count, 1, r.lines.join("\n"));
		assert.equal(r.names[0], "phantom");
	} finally {
		f.cleanup();
	}
});

test("every read shape is seen, including the bracket key the old dot pattern could not", () => {
	const f = fixture({
		"A.js": [
			"export function f(services) {",
			"\tservices.plain?.();",
			"\tservices?.optional?.();",
			"\tthis.services.owned?.(1);",
			"\tthis.services?.ownedOptional?.();",
			"\tgame.services.bagTail?.();",
			'\tthis.services["bracketed"]?.();',
			"\treturn 1;",
			"}",
		].join("\n"),
	});
	try {
		const r = rows(f.run());
		assert.deepEqual(
			[...r.names].sort(),
			["bagTail", "bracketed", "optional", "owned", "ownedOptional", "plain"],
			"the spellings the GUI slice reads its seams through (W19-S5-09)",
		);
	} finally {
		f.cleanup();
	}
});

test("a supplied name stays out of the report", () => {
	const f = fixture(
		{ "A.js": "export function f(services) {\n\treturn services.seam?.() ?? services.other;\n}\n" },
		{ "B.js": "export const hooks = { seam: () => 1, get other() { return 2; } };\n" },
	);
	try {
		const r = rows(f.run());
		assert.equal(r.count, 0, r.lines.join("\n"));
	} finally {
		f.cleanup();
	}
});

test("the report is bounded: at most NAME_LIMIT rows, with the omitted count named (rule 21)", () => {
	const reads = Array.from(
		{ length: NAME_LIMIT + 5 },
		(_, i) => `\tservices.name${String(i).padStart(2, "0")}?.();`,
	);
	const f = fixture({
		"A.js": ["export function f(services) {", ...reads, "\treturn 1;", "}"].join("\n"),
	});
	try {
		const r = rows(f.run());
		assert.equal(r.count, NAME_LIMIT + 5, "the header still counts every name");
		assert.equal(r.names.length, NAME_LIMIT, "the printed rows are capped");
		assert.match(r.lines.at(-1), /5 more name\(s\) not printed/, "the tail is named, not dropped");
	} finally {
		f.cleanup();
	}
});

test("serviceReads reports 1-based lines and ignores a `.service` that is not the bag", () => {
	const reads = serviceReads(
		"const x = 1;\nconst y = this.services.alpha;\nconst z = myservice.beta;\n",
	);
	assert.deepEqual(reads, [{ name: "alpha", line: 2 }]);
	assert.deepEqual([...definedNames(["const hooks = { alpha: 1 };"])], ["alpha"]);
});

test("the report stays plain under FORCE_COLOR (W24-GATE-1)", () => {
	// npm's script environment sets FORCE_COLOR, and Node's `console.log` formatter answers it by
	// wrapping every number in ANSI escapes: the count line became `\x1b[33m0\x1b[39m`, so this
	// file's own parse read NaN and `npm test` was red while the same file passed on its own. The
	// report now writes strings, and a piped report must never carry an escape.
	const f = fixture({
		"A.js": ["export function f(services) {", "\treturn services.nope();", "}"].join("\n"),
	});
	try {
		const r = spawnSync(process.execPath, [SCRIPT, "--root", f.root], {
			encoding: "utf8",
			env: { ...process.env, FORCE_COLOR: "1" },
		});
		assert.equal(r.status, 0, r.stderr);
		assert.equal(
			r.stdout.includes(String.fromCharCode(27)),
			false,
			"no ANSI escape in a piped report",
		);
		assert.equal(
			Number(r.stdout.split("\n")[0]),
			1,
			"the count is still the first line, and plain",
		);
	} finally {
		f.cleanup();
	}
});
