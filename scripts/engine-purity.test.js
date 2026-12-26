// SPDX-License-Identifier: GPL-2.0-or-later
// The gate of AGENTS.md rules 4 and 14: the engine names nothing of its platform.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { scanEngine } from "./engine-purity.mjs";
import { PORT_ROOTS } from "./port-roots.mjs";

test("W10-SVC-11: the purity gate flags host clock/process globals in code only", () => {
	const dir = mkdtempSync(join(tmpdir(), "grb-purity-"));
	mkdirSync(join(dir, "core"));
	writeFileSync(
		join(dir, "core", "bad.js"),
		"const t = performance.now();\nconst e = process.env.GRB_X;\n// prose: performance.now() in a comment is not a dependency\n",
	);
	writeFileSync(join(dir, "core", "good.js"), "export const x = 1;\n");
	const { problems, files } = scanEngine(dir, dir);
	assert.equal(files, 2);
	const errors = problems.filter((p) => p.severity === "error");
	assert.deepEqual(
		errors.map((p) => [p.file, p.line, p.why]),
		[
			["core/bad.js", 1, "host performance clock"],
			["core/bad.js", 2, "host process API"],
		],
	);
	// and the real engine tree stays clean under the widened list
	const root = new URL("..", import.meta.url).pathname;
	for (const folder of PORT_ROOTS) {
		const real = scanEngine(join(root, folder), root);
		assert.equal(real.problems.filter((p) => p.severity === "error").length, 0);
	}
});

test("r1702 J2: the gate sees `?.`-hidden host globals, node: imports, and host timers", () => {
	const dir = mkdtempSync(join(tmpdir(), "purity-"));
	mkdirSync(join(dir, "core"));
	writeFileSync(
		join(dir, "core", "sneaky.js"),
		[
			"const env = globalThis.process?.env;",
			'import { inflateSync } from "node:zlib";',
			"const t = window.setTimeout(f, 1);",
			"const node = document.getElementById('x');",
		].join("\n"),
	);
	writeFileSync(join(dir, "core", "fine.js"), "export const x = 1;\n");
	writeFileSync(
		join(dir, "core", "prose.js"),
		"// prose: performance.now() in a comment is not a dependency\n",
	);
	const { problems } = scanEngine(dir, dir);
	const errors = problems.filter((p) => p.severity === "error");
	const whys = errors.map((p) => `${p.line}:${p.why}`).sort();
	assert.deepEqual(whys, [
		"1:host process API",
		"2:host built-in module import (rule 4)",
		"3:host timer",
		"4:DOM document",
		"4:DOM lookup",
	]);
});
