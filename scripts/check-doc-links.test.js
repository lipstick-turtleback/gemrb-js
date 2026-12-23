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

import {
	ANCHOR_FLOOR,
	checkDocLinks,
	FLOOR,
	headingSlugs,
	LINK,
	prose,
} from "./check-doc-links.mjs";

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

test("the real docs tree resolves every anchor, and the heading scan still sees them", () => {
	const report = checkDocLinks();
	assert.ok(
		report.anchors >= ANCHOR_FLOOR,
		`the scan sees ${report.anchors} anchor links (floor ${ANCHOR_FLOOR}) — a broken slugger must not look clean`,
	);
	assert.deepEqual(report.deadAnchors, []);
});

test("an anchor whose heading was renamed is dead, and the report names the page and the anchor", () => {
	const root = mkdtempSync(join(tmpdir(), "grb-docanchors-"));
	try {
		mkdirSync(join(root, "docs"), { recursive: true });
		writeFileSync(
			join(root, "docs", "target.md"),
			"# Target\n\n## 1. The effect record (the universal effect struct)\n",
		);
		writeFileSync(
			join(root, "docs", "page.md"),
			[
				"[renamed](target.md#1-fx-v2-record-the-universal-effect-struct)",
				"[correct](target.md#1-the-effect-record-the-universal-effect-struct)",
				"[same page](#no-such-heading)",
				"",
			].join("\n"),
		);
		const report = checkDocLinks(root);
		assert.deepEqual(report.broken, []);
		assert.deepEqual(
			report.deadAnchors.map((d) => [d.page, d.line, d.target, d.file, d.anchor]),
			[
				[
					join("docs", "page.md"),
					1,
					"target.md#1-fx-v2-record-the-universal-effect-struct",
					join("docs", "target.md"),
					"1-fx-v2-record-the-universal-effect-struct",
				],
				[
					join("docs", "page.md"),
					3,
					"#no-such-heading",
					join("docs", "page.md"),
					"no-such-heading",
				],
			],
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("headingSlugs follows GitHub: inline code stays, punctuation goes, repeats get a suffix", () => {
	const slugs = headingSlugs(
		[
			"# Door open/close law",
			"## 3. `Door::ToggleTiles` (`Door.cpp:103–124`)",
			"## 6. Opcode 98 — regeneration (fx_set_regenerating_state)",
			"## Notes",
			"## Notes",
			"```md",
			"## Not a heading",
			"```",
			"",
		].join("\n"),
	);
	assert.ok(slugs.has("door-openclose-law"), "the slash is dropped, not turned into a hyphen");
	assert.ok(
		slugs.has("3-doortoggletiles-doorcpp103124"),
		"inline code contributes its text and the dash vanishes",
	);
	assert.ok(
		slugs.has("6-opcode-98--regeneration-fx_set_regenerating_state"),
		"an em dash leaves GitHub's double hyphen, and underscores survive",
	);
	assert.ok(
		slugs.has("6-opcode-98-regeneration-fx_set_regenerating_state"),
		"the collapsed spelling is accepted too",
	);
	assert.ok(slugs.has("notes") && slugs.has("notes-1"), "a repeated heading gets -1");
	assert.ok(!slugs.has("not-a-heading"), "a heading inside a fence is not a heading");
});

test("a page nothing links to is an orphan, and an entry page never is", () => {
	// The mirror image of a broken link: the target exists, the reader still cannot get there. A new
	// audit page that nobody wired in looked exactly like a reviewed one, because `check-doc-links`
	// only ever asked "does this link resolve", never "can anything reach this page".
	const root = mkdtempSync(join(tmpdir(), "grb-doclinks-"));
	try {
		mkdirSync(join(root, "docs", "engine"), { recursive: true });
		writeFileSync(join(root, "docs", "README.md"), "start [here](engine/here.md)\n");
		writeFileSync(join(root, "docs", "engine", "here.md"), "the page\n");
		writeFileSync(join(root, "docs", "engine", "lost.md"), "nobody links me\n");
		const report = checkDocLinks(root);
		assert.deepEqual(report.orphans, ["docs/engine/lost.md"]);
		assert.deepEqual(
			report.broken,
			[],
			"an orphan is not a broken link — both must be reported apart",
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a directory link reaches the page that directory's README or index names", () => {
	// The archive index works this way: one row per bundle, linking the directory. Counting only
	// file targets would have called all 281 archived pages orphans.
	const root = mkdtempSync(join(tmpdir(), "grb-doclinks-"));
	try {
		mkdirSync(join(root, "docs", "archive"), { recursive: true });
		writeFileSync(join(root, "docs", "README.md"), "the [archive](archive/)\n");
		writeFileSync(join(root, "docs", "archive", "README.md"), "index\n");
		writeFileSync(join(root, "docs", "archive", "one.md"), "a page\n");
		writeFileSync(join(root, "docs", "archive", "README.md"), "index\n\n[one](one.md)\n");
		const report = checkDocLinks(root);
		assert.deepEqual(
			report.orphans,
			[],
			"a directory link reaches its README, which reaches the page",
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("the real docs tree has no orphan page", () => {
	const report = checkDocLinks();
	assert.deepEqual(report.orphans, [], "every scanned page is linked from another one");
	assert.ok(report.files > 150, `the scan sees ${report.files} pages`);
});
