// Pins for scripts/check-doc-links.mjs (r2211, found-issues R20-DOC-01).
//
// The tree carried 313 broken relative doc links — 42 into the archived `packages/sim/`, 250 into
// paths that had moved a directory up or into a sibling audit folder — which is why four stale
// gameplay claims survived a dozen reviews: the reader followed the link, found nothing, and never
// checked the claim. The gate must (a) see the real tree clean, (b) report a link whose target is
// gone, with the page and line, and (c) not be fooled by code fences or by absolute/anchor targets.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { checkDocLinks, FLOOR, LINK, prose } from "./check-doc-links.mjs";

test("the real docs tree has no broken relative links", () => {
	const report = checkDocLinks();
	assert.ok(
		report.links >= FLOOR,
		`the scan sees ${report.links} relative links (floor ${FLOOR}) — a broken scanner must not look clean`,
	);
	assert.deepEqual(report.broken, []);
});

test("a link whose target is gone is reported with page, line and resolved path", () => {
	const root = mkdtempSync(join(tmpdir(), "grb-doclinks-"));
	try {
		mkdirSync(join(root, "docs", "engine"), { recursive: true });
		writeFileSync(
			join(root, "docs", "engine", "here.md"),
			"\nno link on line 1\nsee [gone](missing.md)\n",
		);
		writeFileSync(join(root, "docs", "engine", "there.md"), "fine\n");
		const report = checkDocLinks(root);
		assert.equal(report.broken.length, 1);
		assert.equal(report.broken[0].page, join("docs", "engine", "here.md"));
		assert.equal(report.broken[0].line, 3);
		assert.equal(report.broken[0].target, "missing.md");
		assert.equal(report.broken[0].resolved, join("docs", "engine", "missing.md"));
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("existing targets, anchors, titles and directory links are accepted", () => {
	const root = mkdtempSync(join(tmpdir(), "grb-doclinks-"));
	try {
		mkdirSync(join(root, "docs", "engine", "sub"), { recursive: true });
		writeFileSync(join(root, "docs", "engine", "sub", "target.md"), "x\n");
		writeFileSync(
			join(root, "docs", "engine", "page.md"),
			[
				"[relative](./sub/target.md)",
				'[titled](./sub/target.md "a title")',
				"[anchored](./sub/target.md#a-heading)",
				"[directory](./sub/)",
				"[up](../engine/sub/target.md)",
				"[web](https://gemrb.org)",
				"[anchor only](#local-heading)",
				"",
			].join("\n"),
		);
		const report = checkDocLinks(root);
		assert.equal(report.broken.length, 0, JSON.stringify(report.broken));
		assert.ok(report.links >= 5, `the scan counted ${report.links}`);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a link inside a code fence or inline code is not a link", () => {
	const root = mkdtempSync(join(tmpdir(), "grb-doclinks-"));
	try {
		mkdirSync(join(root, "docs"), { recursive: true });
		writeFileSync(
			join(root, "docs", "snippet.md"),
			[
				"```js",
				"post_change_functions[stat](missing.js)",
				"```",
				"",
				"A `call(missing.js)` in prose.",
				"",
			].join("\n"),
		);
		const report = checkDocLinks(root);
		assert.deepEqual(report.broken, []);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("prose() strips fences and inline code; LINK finds titles and anchors", () => {
	const stripped = prose("a\n```\n[x](y)\n```\n`[z](w)`\n[b](c)\n");
	assert.doesNotMatch(stripped, /\[x\]\(y\)/u);
	assert.doesNotMatch(stripped, /\[z\]\(w\)/u);
	assert.match(stripped, /\[b\]\(c\)/u);
	const targets = [...'[a](./b.md "t") [c](d.md#h)'.matchAll(LINK)].map((m) => m[1]);
	assert.deepEqual(targets, ["./b.md", "d.md#h"]);
});
