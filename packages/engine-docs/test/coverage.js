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
const sources = new Map(
	tests.map((test) => [test, readFileSync(new URL(`${test}.test.js`, import.meta.url), "utf8")]),
);
// The tooling tests at this folder's root judge the spec tree's own furniture (the index, the
// row table, the proposals register, the runnable examples); they are not a chapter's pin, so
// the laws below do not judge them, and a page whose every paired test is furniture is a
// furniture page rather than a chapter with a test. `index` belongs here: `index.test.js` reads
// `mechanics/index.md` as furniture, and `index.rows.test.js` pins the README's row table.
// The list fails on a change, the same way the other gates treat an allowlist.
const TOOLING_TESTS = new Set(["examples", "index", "index.rows", "proposals", "proposals.status"]);
const isTooling = (test) => TOOLING_TESTS.has(test);
const pairOf = (test) => test.split(".")[0];
/** Tests paired to one page, in `tests` order. */
const testsOf = (page) => tests.filter((test) => pairOf(test) === page);
// A page whose every paired test is furniture is named as furniture, never counted as a chapter.
const furniture = pages.filter((page) => {
	const paired = testsOf(page);
	return paired.length > 0 && paired.every(isTooling);
});
const chapters = new Set(tests.filter((test) => !isTooling(test)).map(pairOf));
// A page can have both: a chapter test *and* a fenced model that examples.test.js still runs.
// The label is the strongest check it has, so the example count only names pages that have
// nothing better — otherwise "19 executable examples" counted pages that are already tests.
const exampleOnly = examples.filter((page) => !chapters.has(page));
// A test pairs with its page by relative path, and not every page it can pair with is a
// mechanics chapter: `verification/known-issues` and `verification/test-zones` are process
// pages that live at `docs/engine/verification/`, one directory above `mechanics/`. Two
// tests pinning them were orphans — the report below still counts mechanics chapters only,
// because that is what it measures, but the pairing law looks in both roots.
const enginePages = files(new URL("../../../docs/engine/", import.meta.url), ".md");
for (const chapter of [...chapters, ...examples]) {
	if (!pages.includes(chapter) && !enginePages.includes(chapter))
		throw Error(`Test without a mechanics page: ${chapter}`);
}
const pending = pages.filter(
	(page) => !chapters.has(page) && !furniture.includes(page) && !examples.includes(page),
);

/** Every mechanical dword of a path, so a path is matched as a path. */
const escapePattern = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
/** A page -> test link: `](../../tests/world/doors.test.js)`, not a mention of the name. */
const linksTo = (pageText, test) =>
	new RegExp(`\\]\\([^)\\s]*${escapePattern(test.split("/").pop())}\\.test\\.js[)#\\s]`, "u").test(
		pageText,
	);
/** The page a test's header names: every comment line before the first import. */
const namesPage = (testSource, page) => {
	const lines = testSource.split("\n");
	const stop = lines.findIndex((line) => /^import /u.test(line));
	const head = lines.slice(0, stop < 0 ? lines.length : stop).join("\n");
	return new RegExp(`mechanics/${escapePattern(page)}\\.md`, "u").test(head);
};
const readPage = (page) => {
	for (const root of [mechanics, new URL("../../../docs/engine/", import.meta.url)]) {
		try {
			return readFileSync(new URL(`${page}.md`, root), "utf8");
		} catch {}
	}
	throw Error(`Test without a mechanics page: ${page}`);
};

/** A test shorter than this is a gesture, not a pin. 324 of 324 paired tests clear it (min 25). */
const TEST_MIN_LINES = 20;

/**
 * Primary tests whose header does not name their page yet — the one law the tree does not
 * satisfy wholesale (71 of 95). Each entry is a work item for the test's owner: fixing the
 * header means deleting the entry, and an entry that stops being needed fails the gate.
 */
const HEADER_GAPS = new Set([
	"characters/character-creation",
	"characters/feats",
	"characters/progression",
	"characters/stat-modifiers",
	"combat/resurrection",
	"combat/saving-throws",
	"combat/weapon-immunity",
	"magic/casting-time",
	"magic/effects",
	"magic/spellcasting",
	"persistence/save-files",
	"presentation/movies",
	"resources/spl-format",
	"runtime/game-features",
	"runtime/random-draws",
	"runtime/tick-loop",
	"scripting/banter",
	"scripting/bcs-interpreter",
	"scripting/dialog",
	"scripting/journal",
	"scripting/object-selectors",
	"scripting/script-timers",
	"scripting/registrations/objects",
	"world/area-activation",
]);

// The three laws a pairing must satisfy. The law before this one proved only that the page's
// text contained `<test>.test.js`, so a page could say "This page is not pinned by doors.test.js"
// and pass, and any `.suffix.test.js` counted as a chapter test however short or empty it was.
const unlinked = [];
const unasserting = [];
const short = [];
const unnamed = [];
const paired = tests.filter(
	(test) =>
		!isTooling(test) && (pages.includes(pairOf(test)) || enginePages.includes(pairOf(test))),
);
for (const test of paired) {
	const page = pairOf(test);
	const body = sources.get(test);
	if (!linksTo(readPage(page), test)) unlinked.push(test);
	if (!/\bassert(?:\.\w+)?\(/u.test(body)) unasserting.push(test);
	if (body.split("\n").length - 1 < TEST_MIN_LINES) short.push(test);
	if (test === `${page}.test.js` && !namesPage(body, page) && !HEADER_GAPS.has(page))
		unnamed.push(test);
}
for (const page of HEADER_GAPS) {
	const body = sources.get(page);
	if (!body) throw Error(`HEADER_GAPS names ${page}, which has no primary test`);
	if (namesPage(body, page))
		throw Error(`HEADER_GAPS names ${page}, whose header now names the page — delete the entry`);
}
// As a step in `npm run check` this is a gate, not a report: a page with no chapter test and
// no executable example fails it. Run `npm run test:docs:coverage` to read the inventory.
if (pending.length) process.exitCode = 1;
const fail = (lines) => {
	for (const line of lines) {
		console.error(line);
		process.exitCode = 1;
	}
};
fail(unlinked.map((test) => `Chapter test not linked from its page: ${test}.test.js`));
fail(unasserting.map((test) => `Paired test has no assertion: ${test}.test.js`));
fail(short.map((test) => `Paired test is shorter than ${TEST_MIN_LINES} lines: ${test}.test.js`));
fail(unnamed.map((test) => `Primary test does not name its page: ${test}.test.js`));
console.log(
	"Mechanics pages:",
	pages.length,
	"With chapter tests:",
	chapters.size,
	"Furniture pages:",
	furniture.length,
	"With executable examples:",
	exampleOnly.length,
	"Without either:",
	pending.length,
	"Paired tests linked from their page:",
	`${paired.length - unlinked.length}/${paired.length}`,
);
for (const page of pages) {
	console.log(
		chapters.has(page)
			? "test   "
			: furniture.includes(page)
				? "furniture"
				: examples.includes(page)
					? "example"
					: "gap    ",
		`${page}.md`,
	);
}
