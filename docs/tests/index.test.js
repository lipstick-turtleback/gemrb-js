// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for docs/engine/mechanics/index.md — the map of the mechanics tree.
//
// The page is a table of contents, so it cannot pin engine behavior; what it can pin is its own
// contract (AGENTS.md rule 25: one maintained home per topic). Three ways the map rots:
//   1. a page is written and never listed — a reader browsing the index never finds it;
//   2. a listed page is renamed or deleted — the index points at prose that is gone;
//   3. a page is listed twice, or under the wrong subsystem — "one home" stops being true.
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
import { headingSlugs } from "../../scripts/check-doc-links.mjs";

const MECHANICS = join(dirname(fileURLToPath(import.meta.url)), "..", "engine", "mechanics");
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
