// SPDX-License-Identifier: GPL-2.0-or-later
// Inventory of documentation tests, not a measure of rule or branch coverage.
import { readdirSync, readFileSync } from "node:fs";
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
// The pairing law only proves a test *exists* for its page. It says nothing about the page
// pointing at the test, and a test linked from nowhere is invisible to the reader who opens the
// page — the three that were orphaned this way (attack-resolution.large, casting-time,
// are-entities.census) each had a page whose link bar stopped one file short. The rule is
// "linked anywhere on the page", not "on line 3": two bars legitimately sit lower.
// The four tooling tests at this folder's root judge the spec tree's own furniture (the index,
// the row table, the proposals register, the runnable examples); they are not a chapter's pin,
// so the law below does not judge them. It fails on a change in this list, the same way the other
// gates treat an allowlist.
const TOOLING_TESTS = new Set(["examples", "index.rows", "proposals", "proposals.status"]);
const unlinked = tests.filter((test) => {
	if (TOOLING_TESTS.has(test)) return false;
	// `pages` holds suffix-stripped names (`world/containers`), the same shape `chapters` has.
	const page = test.split(".")[0];
	if (!pages.includes(page) && !enginePages.includes(page)) return false;
	const source = readFileSync(new URL(`${page}.md`, new URL(mechanics, import.meta.url)), "utf8");
	return !source.includes(`${test.split("/").pop()}.test.js`);
});
// As a step in `npm run check` this is a gate, not a report: a page with no chapter test and
// no executable example fails it. Run `npm run test:docs:coverage` to read the inventory.
if (pending.length) process.exitCode = 1;
for (const test of unlinked) {
	console.error(`Chapter test not linked from its page: ${test}.test.js`);
	process.exitCode = 1;
}
console.log(
	"Mechanics pages:",
	pages.length,
	"With chapter tests:",
	chapters.size,
	"With executable examples:",
	exampleOnly.length,
	"Without either:",
	pending.length,
	"Chapter tests linked from their page:",
	tests.length - unlinked.length,
);
for (const page of pages) {
	console.log(
		chapters.has(page) ? "test   " : examples.includes(page) ? "example" : "gap    ",
		`${page}.md`,
	);
}
