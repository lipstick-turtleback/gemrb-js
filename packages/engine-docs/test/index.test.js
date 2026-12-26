// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for packages/engine-docs/mechanics/index.md — the map of the mechanics tree.
//
// The page is a table of contents, so it cannot pin engine behavior; what it can pin is its own
// contract (AGENTS.md rule 25: one maintained home per topic). Three ways the map rots:
//   1. a page is written and never listed — a reader browsing the index never finds it;
//   2. a listed page is renamed or deleted — the index points at prose that is gone;
//   3. a page is listed twice, or under the wrong subsystem — "one home" stops being true;
//   4. a row's scope cell promises what the page does not deliver — the cell is how a reader
//      chooses a page, so a stale word sends them to prose that is not there. The matcher is
//      literal (four characters and up, page prose only, no synonyms of its own): an alias that
//      exists to make a false phrase match is a gate defect dressed as data, which is why the
//      curated register is empty and the row is what gets rewritten.
// It also has to keep local anchors honest: a heading renamed in a chapter page leaves the row's
// `#anchor` pointing at nothing, and the file-level gate in scripts/check-doc-links.mjs only
// resolves those fragments against GitHub slugs, which is why the slugger is imported rather than
// re-invented here.
//
// Everything is read from the real tree: no fixture, no copy of the page.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { headingSlugs } from "../../../scripts/check-doc-links.mjs";
import { SCOPE_ALIASES, SCOPE_DEFECTS, scopeMisses } from "./index-aliases.js";

const MECHANICS = join(dirname(fileURLToPath(import.meta.url)), "..", "mechanics");
const INDEX = join(MECHANICS, "index.md");
const source = readFileSync(INDEX, "utf8");

/** Every page an `index.md` link may name: a relative markdown path inside the mechanics tree. */
const LINK = /\]\(([^)\s]+)(?:\s+"[^"]*")?\)/gu;

/** The mechanics pages, as `runtime/clocks.md`-style paths relative to the mechanics root. */
function pages(dir = MECHANICS, prefix = "") {
	const out = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
		if (entry.isDirectory()) out.push(...pages(join(dir, entry.name), rel));
		else if (entry.name.endsWith(".md")) out.push(rel);
	}
	return out.sort();
}

/** Link targets in one slice of the index, split into path and anchor, mechanics-local only. */
function links(slice) {
	return [...slice.matchAll(LINK)]
		.map((match) => match[1])
		.filter((target) => target && !/^(?:https?:|mailto:|file:)/u.test(target))
		.map((target) => {
			const [path, anchor = ""] = target.split("#");
			return { target, path, anchor };
		});
}

/** The index split into its `## ` sections. */
function sections(text) {
	const out = new Map();
	let title = "";
	for (const line of text.split("\n")) {
		const heading = /^## (.+)$/u.exec(line);
		if (heading) {
			title = heading[1].trim();
			out.set(title, []);
		} else if (title) out.get(title).push(line);
	}
	return new Map([...out].map(([title, lines]) => [title, lines.join("\n")]));
}

const LAW = "Engine law, by subsystem";
const law = sections(source).get(LAW);
const allPages = pages().filter((page) => page !== "index.md");

test("every mechanics page is listed exactly once under the subsystem law", () => {
	assert.ok(law, `the index has no "${LAW}" section`);
	assert.ok(allPages.length > 80, `only ${allPages.length} mechanics pages found — the walk broke`);
	assert.deepEqual(
		links(law)
			.filter((link) => link.path && !link.path.startsWith("../"))
			.map((link) => link.path)
			.sort()
			.filter((path, index, list) => list.indexOf(path) !== index),
		[],
		"a page listed twice under the subsystem law",
	);
	const listed = new Set(
		links(law)
			.map((link) => link.path)
			.filter(Boolean),
	);
	const orphans = allPages.filter((page) => !listed.has(page));
	assert.deepEqual(orphans, [], "mechanics pages that no index row links");
	const phantoms = [...listed].filter(
		(path) => !path.startsWith("../") && !allPages.includes(path) && path !== "index.md",
	);
	assert.deepEqual(phantoms, [], "index rows that link a page the tree does not have");
});

test("every anchor the index uses names a real heading of the page it points at", () => {
	const slugs = new Map();
	const slugsOf = (page) => {
		const file = page === "index.md" ? INDEX : join(MECHANICS, page);
		let set = slugs.get(file);
		if (!set) {
			set = headingSlugs(readFileSync(file, "utf8"));
			slugs.set(file, set);
		}
		return set;
	};
	const dead = [];
	for (const { target, path, anchor } of links(source)) {
		if (!anchor) continue;
		const page = path || "index.md";
		if (page.startsWith("../") || (!allPages.includes(page) && page !== "index.md")) continue;
		if (!slugsOf(page).has(anchor)) dead.push(target);
	}
	assert.deepEqual(dead, [], "dead anchors in the index");
});

test("the gameplay order is a contiguous 1..N sequence, and each row starts at a listed page", () => {
	const order = sections(source).get("Gameplay order");
	assert.ok(order, "the index has no gameplay-order table");
	const rows = order
		.split("\n")
		.filter((line) => /^\|\s*\d+\s*\|/u.test(line))
		.map((line) => line.split("|").map((cell) => cell.trim()));
	assert.ok(rows.length >= 9, `only ${rows.length} gameplay rows`);
	assert.deepEqual(
		rows.map((cells) => Number(cells[1])),
		rows.map((_, index) => index + 1),
		"the priority column must read 1, 2, 3 … with no gap",
	);
	const listed = new Set(
		links(law)
			.map((link) => link.path)
			.filter(Boolean),
	);
	for (const cells of rows) {
		const target = /\]\(([^)\s]+)\)/u.exec(cells[2])?.[1];
		assert.ok(target, `row ${cells[1]} has no "Start here" link`);
		assert.ok(
			listed.has(target),
			`row ${cells[1]} starts at ${target}, which no subsystem row lists`,
		);
		assert.ok(cells[3].length > 20, `row ${cells[1]} has no scope sentence`);
	}
});

test("every subsystem table row is a chapter plus a scope sentence", () => {
	const rows = law
		.split("\n")
		.filter((line) => line.startsWith("|") && !/^\|\s*-+/u.test(line))
		.filter((line) => !/^\|\s*Chapter\s*\|/u.test(line));
	assert.ok(rows.length >= 80, `only ${rows.length} subsystem rows`);
	const bad = rows.filter((line) => {
		const cells = line.split("|").map((cell) => cell.trim());
		return !/\]\([^)\s]+\)/u.test(cells[1] ?? "") || (cells[2] ?? "").length < 5;
	});
	assert.deepEqual(bad, [], "rows without a linked chapter or a scope cell");

	// The scope column is what a reader chooses a page by; the "host"/"gap" phrasing is load-bearing
	// history (a page that once described the host's own drawing), so a row must not promise one.
	const stale = rows.filter((line) => /host gaps|port gaps/iu.test(line));
	assert.deepEqual(stale, [], "a scope cell still advertises a host-era gap list");
});

/**
 * The scope cell is the row's promise to a reader. `scopeMisses` folds inflections and honours the
 * curated map in `index-aliases.js`; what it does not do is let a word slide because the page
 * happens to be about the right subject. A miss is either fixed in the row (the page is the
 * maintained home, so the page wins) or registered in `SCOPE_DEFECTS` for the index's owner.
 */
const readPage = (page) => {
	try {
		return readFileSync(join(MECHANICS, page), "utf8");
	} catch {
		return null;
	}
};

// Both scope checks read all 88 pages, so the walk runs once here rather than once per test.
const scopeMeasured = scopeMisses(source, readPage);
const scopeBaseline = scopeMisses(source, readPage, {});

test("each row's scope words are on the page it links, or a registered alias or defect", () => {
	const measured = scopeMeasured;
	const registered = Object.entries(SCOPE_DEFECTS)
		.flatMap(([page, words]) => words.map((word) => `${page}: ${word}`))
		.sort();
	assert.ok(
		measured.length >= registered.length,
		"the scope walk found fewer misses than the register",
	);
	assert.deepEqual(
		measured.map(({ page, word }) => `${page}: ${word}`).sort(),
		registered,
		"scope words missing from their page and not registered as a known defect",
	);
});

test("a scope word is satisfied only by the page, an alias, or the defect register", () => {
	// A fixture, so the matcher's own contract is pinned independently of today's prose: the real
	// tree can satisfy it by accident, a fixture cannot.
	const index = [
		"| Chapter | Scope |",
		"| --- | --- |",
		"| [Alpha](area/alpha.md) | opcode dispatch, queue lifecycle |",
		"| [Beta](area/beta.md) | flight, **caching** |",
		"| [Gamma](area/gamma.md) | unreachable |",
	].join("\n");
	const pages = {
		"area/alpha.md": "The Opcode Dispatch table. The effect queue and its lifecycles end here.",
		"area/beta.md": "A projectile travel rule; ranked targets only.",
	};
	const aliases = { "area/beta.md": { flight: ["travel"] } };
	const read = (page) => pages[page] ?? null;
	assert.deepEqual(
		scopeMisses(index, read, aliases).map(({ page, word }) => `${page}: ${word}`),
		["area/beta.md: caching", "area/gamma.md: <missing page>"],
		"the matcher must report exactly the words no page and no alias carries",
	);
	// And the alias is what rescues `flight`: drop it and the miss appears instead.
	assert.deepEqual(
		scopeMisses(index, read, {}).map(({ page, word }) => `${page}: ${word}`),
		["area/beta.md: flight", "area/beta.md: caching", "area/gamma.md: <missing page>"],
		"an alias must be load-bearing",
	);
});

test("no alias is decorative: each rescues a word the page alone does not satisfy", () => {
	// The map is maintenance debt; an entry that no longer rescues anything is a lie about the
	// page's vocabulary and hides the next genuine drift in a pile of dead entries.
	const baseline = new Set(scopeBaseline.map(({ page, word }) => `${page}: ${word}`));
	const stale = Object.entries(SCOPE_ALIASES).flatMap(([page, groups]) =>
		Object.keys(groups)
			.filter((word) => !baseline.has(`${page}: ${word}`))
			.map((word) => `${page}: ${word}`),
	);
	assert.deepEqual(stale, [], "aliases for scope words the page already satisfies");
});

test("the scope floor is four characters, so a four-letter promise cannot hide", () => {
	// INDEX-SCOPE-1: a five-character floor let `every log site` pass — "every" is stop-listed and
	// "site" is four letters — so a cell promised a law the page did not carry. A fixture, because
	// today's tree would have to lie to reproduce it.
	const index = [
		"| Chapter | Scope |",
		"| --- | --- |",
		"| [Alpha](area/alpha.md) | dispatch, log site |",
		"| [Beta](area/beta.md) | dispatch, log sites |",
	].join("\n");
	const read = (page) =>
		page === "area/alpha.md" ? "Opcode dispatch only." : "The log sites and their dispatch.";
	assert.deepEqual(
		scopeMisses(index, read, {}).map(({ page, word }) => `${page}: ${word}`),
		["area/alpha.md: site"],
		"a four-letter word the page does not carry must be a miss",
	);
});

test("a scope word is satisfied by the page's prose, not by a fence or a link path", () => {
	// Measured live: `time-stop.md`'s "immunity" lived only in a JS fence and `events.md`'s
	// "visibility" only in a link path. A symbol is not a promise the text keeps.
	const index = [
		"| Chapter | Scope |",
		"| --- | --- |",
		"| [Alpha](area/alpha.md) | immunity |",
		"| [Beta](area/beta.md) | visibility |",
		"| [Gamma](area/gamma.md) | expiry |",
	].join("\n");
	const read = (page) =>
		({
			"area/alpha.md": "The stat is checked here.\n\n```js\nconst immune = { disable: 1 };\n```\n",
			"area/beta.md": "See [the flag](../events.md#effect-visibility) for the record.\n",
			"area/gamma.md": "The deadline expires on its own; expiry is the law here.",
		})[page] ?? null;
	assert.deepEqual(
		scopeMisses(index, read, {}).map(({ page, word }) => `${page}: ${word}`),
		["area/alpha.md: immunity", "area/beta.md: visibility"],
		"a fence and a link path must not satisfy a scope word",
	);
});

test("the alias register is empty by law, and the defect register with it", () => {
	// A synonym whose only job is to make a phrase match is a gate defect dressed as data: it hides
	// the next genuine drift in a pile of dead entries. Wave 31 emptied the register by rewriting 30
	// rows to the pages' own words; an entry here must therefore justify itself against a page that
	// has not changed, which no rewrite leaves behind.
	assert.deepEqual(Object.keys(SCOPE_ALIASES), [], "the alias register is empty by law");
	assert.deepEqual(Object.keys(SCOPE_DEFECTS), [], "no row may defer its scope to the register");
});
