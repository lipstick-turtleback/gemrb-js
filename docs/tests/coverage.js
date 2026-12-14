// SPDX-License-Identifier: GPL-2.0-or-later
// Inventory of documentation tests, not a measure of rule or branch coverage.
import { readdirSync } from "node:fs";
import { sep } from "node:path";
import { examples, mechanics } from "./chapters.js";

function files(root, suffix) {
	return readdirSync(root, { recursive: true })
		.map((path) => path.split(sep).join("/"))
		.filter((path) => path.endsWith(suffix))
		.map((path) => path.slice(0, -suffix.length))
		.sort();
}
const pages = files(mechanics, ".md");
const tests = files(new URL("./", import.meta.url), ".test.js").filter(
	(name) => name !== "examples",
);
const chapters = new Set(tests.map((path) => path.split(".")[0]));
// A page can have both: a chapter test *and* a fenced model that examples.test.js still runs.
// The label is the strongest check it has, so the example count only names pages that have
// nothing better — otherwise "19 executable examples" counted pages that are already tests.
const exampleOnly = examples.filter((page) => !chapters.has(page));
// A test pairs with its page by relative path, and not every page it can pair with is a
// mechanics chapter: `verification/known-issues` and `verification/test-zones` are process
// pages that live at `docs/engine/verification/`, one directory above `mechanics/`. Two
// tests pinning them were orphans — the report below still counts mechanics chapters only,
// because that is what it measures, but the pairing law looks in both roots.
const enginePages = files(new URL("../engine/", import.meta.url), ".md");
for (const chapter of [...chapters, ...examples]) {
	if (!pages.includes(chapter) && !enginePages.includes(chapter))
		throw Error(`Test without a mechanics page: ${chapter}`);
}
const pending = pages.filter((page) => !chapters.has(page) && !examples.includes(page));
console.log(
	"Mechanics pages:",
	pages.length,
	"With chapter tests:",
	chapters.size,
	"With executable examples:",
	exampleOnly.length,
	"Without either:",
	pending.length,
);
for (const page of pages) {
	console.log(
		chapters.has(page) ? "test   " : examples.includes(page) ? "example" : "gap    ",
		`${page}.md`,
	);
}
