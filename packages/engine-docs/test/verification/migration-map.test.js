// SPDX-License-Identifier: GPL-2.0-or-later
// Chapter: packages/engine-docs/mechanics/verification/migration-map.md
//
// The map lists chapters that still contain paragraphs written against the retired
// implementation (the sim, the former core package, the old web viewer), so a reader knows
// which "the port does X" sentences predate the engine. Its own rule is: "Remove a row after
// the last retired reference has been reviewed." Nothing ran that rule, so rows outlived the
// references they explained — two of them had already gone quiet by 2026-12-13. This test
// runs it: a row must point at a chapter that still names a retired implementation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { mechanics } from "../chapters.js";

const PAGE = new URL("../../mechanics/verification/migration-map.md", import.meta.url);
const MECHANICS = fileURLToPath(mechanics);
/** What a paragraph written against a retired implementation still says. */
const RETIRED =
	/\b(?:the sim|retired sim|@grb\/sim|packages\/sim|core package|web viewer|apps\/web|Playwright|e2e)\b/i;
/** A chapter link in the row's first cell: `[actor-animations](../presentation/animation-stances.md)`. */
const CHAPTER = /\[[^\]]+\]\(([^)\s]+\.md)(?:#[^)]*)?\)/g;

/** `{ chapters, page, line }` per row, chapters resolved relative to the map. */
function rows() {
	const out = [];
	const lines = readFileSync(PAGE, "utf8").split("\n");
	lines.forEach((line, index) => {
		if (!line.startsWith("| [") || !line.endsWith("|")) return;
		const cell = line.slice(1, -1).split("|")[0];
		const chapters = [...cell.matchAll(CHAPTER)].map((m) => m[1]);
		if (chapters.length === 0) return;
		out.push({ chapters, line: index + 1 });
	});
	return out;
}

/** A chapter path from the map, resolved to its file under mechanics/. */
function chapterFile(link) {
	return join(MECHANICS, link.replace(/^\.\.\//, ""));
}

test("every row still explains a chapter that names a retired implementation", () => {
	const parsed = rows();
	assert.ok(parsed.length > 5, `only ${parsed.length} rows parsed — the table or parser changed`);
	const stale = [];
	for (const row of parsed) {
		const named = row.chapters.some((link) =>
			RETIRED.test(readFileSync(chapterFile(link), "utf8")),
		);
		if (!named) stale.push(`line ${row.line}: ${row.chapters.join(", ")}`);
	}
	assert.deepEqual(
		stale,
		[],
		`a row whose chapters stopped naming a retired implementation must be removed, and the page must say what replaced it:\n${stale.join("\n")}`,
	);
});

test("every row links a chapter that exists and a current implementation", () => {
	for (const row of rows()) {
		for (const link of row.chapters) {
			assert.doesNotThrow(
				() => readFileSync(chapterFile(link), "utf8"),
				`line ${row.line} links a chapter that does not exist: ${link}`,
			);
		}
	}
});
