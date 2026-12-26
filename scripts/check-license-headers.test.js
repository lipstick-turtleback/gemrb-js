// SPDX-License-Identifier: GPL-2.0-or-later
// check-license-headers.test.js — pins the license-header guard (rule 2).
//
// The guard's whole job is to say "this file has the GPL identifier", so its own
// failure modes matter in both directions: it must fail a file that has none, a
// file whose identifier is a truncated value, and a file whose identifier was
// glued to the tail of a prose line (the shape 21 files had, where the sentence
// and the license ran together and the identifier was invisible as a header);
// and it must pass the placements the tree legitimately uses — first line, after
// a shebang, after the generated GemRB metadata block, inside a port note.
//
// It also asserts the real tree is clean and the walk is not vacuous, because a
// checker that finds no files always reports success.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
	collectSources,
	FLOOR,
	findIdentifier,
	HEADER_WINDOW,
	LICENSE,
	scanHeaders,
} from "./check-license-headers.mjs";

const ROOT = join(import.meta.dirname, "..");
const LINE = `// SPDX-License-Identifier: ${LICENSE}`;

/** Build a throwaway tree: { "a/b.js": "contents" }. */
function fixture(files) {
	const root = mkdtempSync(join(tmpdir(), "grb-lic-"));
	for (const [path, contents] of Object.entries(files)) {
		mkdirSync(join(root, path, ".."), { recursive: true });
		writeFileSync(join(root, path), contents);
	}
	return root;
}

test("the repository's own tree is clean and the walk is not vacuous", () => {
	const { files, problems } = scanHeaders(ROOT);
	assert.deepEqual(problems, []);
	// 2 040 files today; the guard's own floor is what catches a broken walk, this
	// assertion catches the floor being lowered instead.
	assert.ok(files.length > 2000, `walked ${files.length} files`);
	// The trees that are not this project's source stay out.
	for (const skipped of ["_blobs_/", "_tmp_/", "grb-tmp/", "node_modules/"]) {
		assert.equal(
			files.some((file) => file.startsWith(skipped)),
			false,
			`${skipped} leaked into the walk`,
		);
	}
});

test("every accepted placement of the identifier is found", () => {
	const cases = {
		"first.js": `${LINE}\nconst a = 1;\n`,
		"shebang.mjs": `#!/usr/bin/env node\n${LINE}\nconst b = 2;\n`,
		"after-metadata.js": `// GemRB port metadata (generated)\n// Upstream: core/Bitmap.h\n// End GemRB port metadata\n\n// Port note.\n${LINE}\n`,
		"block-comment.js": `/*\n * Prose.\n * SPDX-License-Identifier: ${LICENSE}\n */\n`,
	};
	const root = fixture(cases);
	try {
		for (const [file, text] of Object.entries(cases)) {
			const found = findIdentifier(text);
			assert.ok(found, `${file} should carry the identifier`);
			assert.equal(found.value, LICENSE, file);
		}
		assert.deepEqual(scanHeaders(root, { floor: 0 }).problems, []);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a missing identifier fails, naming the file", () => {
	const root = fixture({
		"ok.js": `${LINE}\n`,
		"nested/deep/headerless.js": `// A description with no license line.\nconst c = 3;\n`,
	});
	try {
		const { problems } = scanHeaders(root, { floor: 0 });
		// The fixture is far below the floor, so the floor problem comes with it.
		const missing = problems.filter((p) => p.file.endsWith("headerless.js"));
		assert.equal(missing.length, 1);
		assert.match(missing[0].why, /no SPDX-License-Identifier/u);
		assert.equal(
			problems.some((p) => p.file === "ok.js"),
			false,
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a truncated or wrong identifier fails, naming the line and the value", () => {
	const root = fixture({
		"short.js": `// SPDX-License-Identifier: GPL-2.0-or-l\nconst d = 4;\n`,
		"other.js": `// SPDX-License-Identifier: MIT\nconst e = 5;\n`,
	});
	try {
		const { problems } = scanHeaders(root, { floor: 0 });
		const short = problems.find((p) => p.file === "short.js");
		assert.match(short.why, /"GPL-2\.0-or-l", not "GPL-2\.0-or-later"/u);
		assert.equal(short.line, 1);
		const other = problems.find((p) => p.file === "other.js");
		assert.match(other.why, /"MIT"/u);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("an identifier glued to the tail of a prose line is not a header", () => {
	// The exact shape 21 files shipped with: the author's tooling appended the
	// identifier to the last line instead of starting a new one, so the sentence
	// ran into the license and no reader (or SPDX parser) sees a header.
	const glued = "// then it stopped. SPDX-License-Identifier: GPL-2.0-or-later\n";
	const root = fixture({
		"glued.js": glued,
		// The prose line that follows the split is the same one, now clean.
		"split.js": `// then it stopped.\n${LINE}\n`,
	});
	try {
		const { problems } = scanHeaders(root, { floor: 0 });
		assert.equal(
			problems.some((p) => p.file === "glued.js"),
			true,
		);
		assert.equal(
			problems.some((p) => p.file === "split.js"),
			false,
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("the window is wide enough for the deepest header in the tree", () => {
	// The deepest today is line 67, inside a port note; the window exists so a long
	// description block is not a violation. Pin that the constant is not shrunk
	// under the files it must accept.
	assert.ok(HEADER_WINDOW >= 120, `window is ${HEADER_WINDOW}`);
	assert.ok(FLOOR > 1000, `floor is ${FLOOR}`);
	const { files } = scanHeaders(ROOT);
	assert.ok(files.length > 0);
});

test("only .js and .mjs are in scope, and the skip trees stay out", () => {
	const root = fixture({
		"a.js": `${LINE}\n`,
		"b.mjs": `${LINE}\n`,
		"c.md": "no license line\n",
		"grb-tmp/probe.js": "// no license line\n",
		"_blobs_/vendor.js": "// no license line\n",
		"node_modules/pkg/index.js": "// no license line\n",
	});
	try {
		const files = collectSources(root).sort();
		assert.deepEqual(files, ["a.js", "b.mjs"]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a package with a license of its own has it in its files, and takes nothing under the GPL", () => {
	const line = (id) => `// SPDX-License-Identifier: ${id}\n`;
	const files = {
		"packages/a/package.json": '{ "license": "MIT" }',
		"packages/a/src/own.js": line("MIT"),
		"packages/a/src/from/others.js": line("BSD-3-Clause"),
		"packages/a/src/gemrb.js": `${LINE}\n`,
		"packages/b/package.json": "{}",
		"packages/b/own.js": line("MIT"),
	};
	const found = (more) => {
		const root = fixture({ ...files, ...more });
		try {
			return scanHeaders(root, { floor: 0 })
				.problems.map(({ file }) => file)
				.sort();
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	};
	const wrong = ["packages/a/src/gemrb.js", "packages/b/own.js"];
	assert.deepEqual(found({ "packages/a/LICENSE": "MIT" }), wrong);
	assert.deepEqual(found({}), ["packages/a", ...wrong]);
});

test("a broken walk is reported, never read as a clean tree", () => {
	const root = fixture({ "only.js": `${LINE}\n` });
	try {
		const { problems } = scanHeaders(root, { floor: 10 });
		assert.equal(problems.length, 1);
		assert.match(problems[0].why, /below the 10 floor/u);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
