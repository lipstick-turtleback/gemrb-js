// SPDX-License-Identifier: GPL-2.0-or-later
// check-test-pins.test.js — pins the test-pin guard (rule 8).
//
// The guard answers one question per engine module: does any suite load it? Its
// failure modes are what matter here. A false "clean" would let an unpinned module
// ship as verified, so the tests build fixture trees where a code-bearing module is
// (a) imported by a test — clean, (b) imported only by another engine module that
// itself loads — clean, (c) imported by nothing — an error naming the file and its
// size, (d) a comment-only ledger counterpart — exempt by construction, and (e) not
// exempt just because it is unimported: it is exempt because its body is empty.
//
// It also asserts the real tree is clean and the counts are not vacuous, because a
// graph walk that resolves nothing reports every module as untested (which is what
// this guard looked like before its first fix) or nothing as untested.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { codeBody, FLOORS, importsOf, scanTestPins, walkSource } from "./check-test-pins.mjs";

const ROOT = join(import.meta.dirname, "..");
const NO_FLOORS = { modules: 0, tests: 0, reached: 0 };
const LICENSE = "// SPDX-License-Identifier: GPL-2.0-or-later";

/** Build a throwaway tree: { "a/b.js": "contents" }. */
function fixture(files) {
	const root = mkdtempSync(join(tmpdir(), "grb-pins-"));
	for (const [path, contents] of Object.entries(files)) {
		mkdirSync(join(root, dirname(path)), { recursive: true });
		writeFileSync(join(root, path), contents);
	}
	return root;
}

test("the repository's own engine is fully loaded by its suite", () => {
	const { modules, tests, reached, unreachable, bodyless, problems } = scanTestPins(ROOT);
	assert.deepEqual(problems, []);
	assert.deepEqual(unreachable, []);
	assert.ok(modules.length > 500, `modules ${modules.length}`);
	assert.ok(tests.length > 1200, `tests ${tests.length}`);
	assert.ok(reached.length > 450, `reached ${reached.length}`);
	assert.ok(bodyless.length > 10, `bodyless ${bodyless.length}`);
	// Every module is either loaded or a comment-only counterpart — no third bucket.
	assert.equal(reached.length + bodyless.length, modules.length);
});

test("a module a test imports is loaded, directly or through another module", () => {
	const root = fixture({
		"packages/engine/src/core/Direct.js": `${LICENSE}\nexport const a = 1;\n`,
		"packages/engine/src/core/Middle.js": `${LICENSE}\nexport const b = 2;\n`,
		"packages/engine/src/core/Indirect.js": `${LICENSE}\nimport { b } from "./Middle.js";\nexport const c = b;\n`,
		"packages/engine/test/one.test.js": `${LICENSE}\nimport { a } from "../src/core/Direct.js";\nimport { c } from "../src/core/Indirect.js";\n`,
	});
	try {
		const { reached, unreachable, problems, trees } = scanTestPins(root, { floors: NO_FLOORS });
		assert.deepEqual(trees, ["packages"]);
		assert.deepEqual(problems, []);
		assert.deepEqual(unreachable, []);
		assert.deepEqual(reached.sort(), [
			"packages/engine/src/core/Direct.js",
			"packages/engine/src/core/Indirect.js",
			"packages/engine/src/core/Middle.js",
		]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a code-bearing module no test reaches is an error naming it", () => {
	const root = fixture({
		"packages/engine/src/core/Loaded.js": `${LICENSE}\nexport const a = 1;\n`,
		"packages/engine/src/core/Orphan.js": `${LICENSE}\n// prose only in the header\nexport function orphan() {\n\treturn 1;\n}\n`,
		"packages/engine/test/one.test.js": `${LICENSE}\nimport { a } from "../src/core/Loaded.js";\n`,
	});
	try {
		const { unreachable, problems } = scanTestPins(root, { floors: NO_FLOORS });
		assert.deepEqual(
			unreachable.map((u) => u.module),
			["packages/engine/src/core/Orphan.js"],
		);
		assert.equal(problems.length, 1);
		assert.equal(problems[0].file, "packages/engine/src/core/Orphan.js");
		assert.match(problems[0].why, /lines of code that no test loads/u);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a comment-only counterpart is exempt, and only because its body is empty", () => {
	const root = fixture({
		// The ledger's `replaced`/`seam` counterpart: header prose, no code.
		"packages/engine/src/core/Callback.js": `${LICENSE}\n// GemRB port metadata (generated)\n// Upstream: core/Callback.h\n// Purpose: std::function/bind — JS functions\n// End GemRB port metadata\n`,
		// Same shape, but one line of real code: no longer exempt.
		"packages/engine/src/core/Fake.js": `${LICENSE}\n// Upstream: core/Fake.h\nconst table = {};\n`,
		"packages/engine/test/one.test.js": `${LICENSE}\nimport assert from "node:assert/strict";\n`,
	});
	try {
		const { bodyless, unreachable, problems } = scanTestPins(root, { floors: NO_FLOORS });
		assert.deepEqual(bodyless, ["packages/engine/src/core/Callback.js"]);
		assert.deepEqual(
			unreachable.map((u) => u.module),
			["packages/engine/src/core/Fake.js"],
		);
		assert.equal(problems.length, 1);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a literal dynamic import loads a module; a computed one is the stated blind spot", () => {
	const root = fixture({
		"packages/engine/src/core/Lazy.js": `${LICENSE}\nexport const a = 1;\n`,
		"packages/engine/src/core/Computed.js": `${LICENSE}\nexport const b = 2;\n`,
		"packages/engine/test/one.test.js": `${LICENSE}\nconst path = "../src/core/Computed.js";\nawait import("../src/core/Lazy.js");\nawait import(path);\n`,
	});
	try {
		const { reached, unreachable } = scanTestPins(root, { floors: NO_FLOORS });
		assert.deepEqual(reached, ["packages/engine/src/core/Lazy.js"]);
		assert.deepEqual(
			unreachable.map((u) => u.module),
			["packages/engine/src/core/Computed.js"],
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a walk that finds too little fails instead of reporting a clean tree", () => {
	const root = fixture({
		"packages/engine/src/core/Only.js": `${LICENSE}\nexport const a = 1;\n`,
		"packages/engine/test/one.test.js": `${LICENSE}\nimport { a } from "../src/core/Only.js";\n`,
	});
	try {
		const { problems } = scanTestPins(root, {
			floors: { modules: 500, tests: 1100, reached: 440 },
		});
		assert.equal(problems.length, 3);
		assert.match(problems[0].why, /below the 500 floor/u);
		assert.match(problems[1].why, /below the 1100 floor/u);
		assert.match(problems[2].why, /below the 440 floor/u);
		// The floors in force by default are the ones the real tree satisfies.
		assert.deepEqual(FLOORS, { modules: 500, tests: 1100, reached: 440 });
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("codeBody strips line and block comments, importsOf resolves relative specs", () => {
	assert.equal(codeBody(`${LICENSE}\n// prose\n/* more\nprose */\n\n`), "");
	assert.equal(codeBody(`${LICENSE}\n/* prose */\nconst a = 1;\n`), "const a = 1;");
	assert.deepEqual(importsOf('import { a } from "./x/y.js";', "packages/engine/src/a.js", "/r"), [
		"packages/engine/src/x/y.js",
	]);
	assert.deepEqual(importsOf('import "../z.js";', "packages/engine/src/core/a.js", "/r"), [
		"packages/engine/src/z.js",
	]);
	// A wrapped specifier list still names its module: the `from` sits on its own line.
	assert.deepEqual(
		importsOf('import {\n\ta,\n\tb,\n} from "./y.js";', "packages/engine/src/a.js", "/r"),
		["packages/engine/src/y.js"],
	);
	assert.deepEqual(importsOf('// from "./ghost.js"', "packages/engine/src/a.js", "/r"), []);
	assert.deepEqual(importsOf(' * from "./ghost.js"', "packages/engine/src/a.js", "/r"), []);
	assert.deepEqual(importsOf('import "bare-package";', "packages/engine/src/a.js", "/r"), []);
});

test("the walk skips non-source trees and dotfiles", () => {
	const root = fixture({
		"packages/engine/src/a.js": `${LICENSE}\n`,
		"packages/engine/src/node_modules/pkg/b.js": `${LICENSE}\n`,
		"packages/engine/src/dist/c.js": `${LICENSE}\n`,
		"packages/engine/src/.cache/d.js": `${LICENSE}\n`,
		"packages/engine/src/e.mjs": `${LICENSE}\n`,
	});
	try {
		assert.deepEqual(walkSource(root, join(root, "packages/engine/src")), [
			"packages/engine/src/a.js",
		]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
