// SPDX-License-Identifier: GPL-2.0-or-later
// Archive-index gate (AGENTS.md rule 7: "docs ride the code").
//
// `docs/engine/archive/` keeps 280 pages of history, and its README is the only way in: a
// report nobody indexes is a report nobody cites. In wave 14 that index drifted **twice in
// one wave** — six root pages and thirteen `audit-*` reports that predate the date-naming
// convention were sitting in the tree with no row at all, cited by decisions.md and by the
// ledger, and nothing failed. The link gate cannot see this: a file that no page links is
// not a broken link.
//
// Rules:
//   - every `*.md` under `docs/engine/archive/` is either a README (itself an index) or
//     reachable from one;
//   - reachable means: a README links it directly, or a README links one of its ancestor
//     directories (the review bundles are linked that way on purpose — one row per bundle,
//     not one per supporting report), or
//   - it matches the dated-audit policy the archive README states: a flat `audits/*.md`
//     whose name ends in `-YYYY-MM-DD.md`. Those are history, listed by convention rather
//     than by row; a report that starts with `audit-` and carries no date is *not* covered
//     and needs a row, which is the drift this gate exists for.
//
// Usage: node --max-old-space-size=1024 scripts/check-archive-index.mjs [--root <path>]

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
/** The one tree the gate owns. */
export const ARCHIVE = "docs/engine/archive";
/** A run this small means the walk broke, not that the archive emptied. */
export const FLOOR = 200;

/** Every markdown page under the archive, archive-relative, `/`-separated. */
export function archivePages(root = ROOT) {
	const base = join(root, ARCHIVE);
	const out = [];
	const walk = (dir) => {
		for (const entry of readdirSync(dir)) {
			const full = join(dir, entry);
			if (statSync(full).isDirectory()) walk(full);
			else if (entry.endsWith(".md")) out.push(relative(base, full).split(sep).join("/"));
		}
	};
	walk(base);
	return out.sort();
}

/** Every `[text](target)` in a page, with the target resolved to an archive-relative path. */
export function linksOf(path, root = ROOT) {
	const text = readFileSync(path, "utf8")
		// A link inside a fence or inline code is not a link.
		.replace(/```[\s\S]*?```/gu, "")
		.replace(/`[^`\n]*`/gu, "");
	const dir = dirname(path);
	const out = [];
	for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/gu)) {
		const target = match[1].split("#")[0];
		if (!target || /^[a-z]+:/iu.test(target)) continue;
		const full = resolve(dir, target);
		const base = join(root, ARCHIVE);
		if (!full.startsWith(base)) continue;
		out.push(relative(base, full).split(sep).join("/").replace(/\/$/u, ""));
	}
	return out;
}

/**
 * The pages the index misses.
 *
 * A page is covered when a README links it, when a README links one of its ancestor
 * directories, when it is a README, or when it is a flat dated audit (the README's own
 * policy). Everything else is a row somebody has to write.
 *
 * @param {string} root repository root.
 * @returns {{covered: number, missing: string[]}} the census.
 */
export function indexDrift(root = ROOT) {
	const pages = archivePages(root);
	const base = join(root, ARCHIVE);
	const linkedFiles = new Set();
	const linkedDirs = new Set();
	for (const page of pages) {
		if (!page.endsWith("README.md") && !page.includes("/README.md")) continue;
		for (const target of linksOf(join(base, page), root)) {
			if (existsSync(join(base, target)) && statSync(join(base, target)).isDirectory()) {
				linkedDirs.add(target);
			} else {
				linkedFiles.add(target);
			}
		}
	}
	const dated = /^audits\/[^/]+-\d{4}-\d{2}-\d{2}\.md$/u;
	const missing = [];
	let covered = 0;
	for (const page of pages) {
		const isReadme = page === "README.md" || page.endsWith("/README.md");
		const ancestors = page
			.split("/")
			.slice(0, -1)
			.map((_, i, parts) => parts.slice(0, i + 1).join("/"));
		const ok =
			isReadme ||
			linkedFiles.has(page) ||
			ancestors.some((dir) => linkedDirs.has(dir)) ||
			dated.test(page);
		if (ok) covered++;
		else missing.push(page);
	}
	return { covered, missing };
}

function main() {
	const argRoot = process.argv.indexOf("--root");
	const root = argRoot === -1 ? ROOT : resolve(process.argv[argRoot + 1]);
	const { covered, missing } = indexDrift(root);
	if (covered < FLOOR)
		throw new Error(`archive walk found only ${covered} covered pages (floor ${FLOOR})`);
	if (missing.length) {
		for (const page of missing) console.error(`  unindexed: ${ARCHIVE}/${page}`);
		throw new Error(
			`${missing.length} archive page(s) are in neither a README row nor the dated-audit policy — add a row to ${ARCHIVE}/README.md`,
		);
	}
	console.log(
		`archive index: ${covered} page(s) covered — README rows, linked review bundles and the dated-audit policy (floor ${FLOOR})`,
	);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main();
