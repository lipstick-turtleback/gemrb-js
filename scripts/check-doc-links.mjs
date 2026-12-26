// SPDX-License-Identifier: GPL-2.0-or-later
// Doc-link gate (AGENTS.md rule 7: "docs ride the code").
//
// The docs' links are the evidence trail: a spec page that says "see the reader" and links the
// file that implements it is checkable; a page that links a file that no longer exists is not.
// The tree that carried wave 19 had **313 broken relative links** across 154 targets — 42 into
// `packages/sim/` (archived rounds earlier), 250 into paths that had moved one directory up or
// into a sibling audit folder — and that is how four stale gameplay claims survived a dozen
// reviews (found-issues R20-DOC-01..04): the reader follows the link, finds nothing, and the
// claim is never checked. r2211 repaired every one of them and this gate keeps it that way.
//
// Rules:
//   - every markdown file under `docs/`, plus `README.md`, `CONTRIBUTING.md` and `AGENTS.md`, is scanned;
//   - code fences and inline code are stripped first (a `foo[bar](...)` in a snippet is not a link);
//   - `http(s):`, `mailto:` and `file:` targets are out of scope;
//   - a target is resolved against the page's own directory, percent-decoded, anchor and title
//     dropped; a trailing `/` is allowed to name a directory;
//   - a link that lands outside the repo is reported like a missing file — a doc must not point
//     into a checkout that is not in the tree;
//   - the `#anchor` of a markdown target (and a bare `#anchor`) must name one of that page's
//     headings under GitHub's slug rules. The file check alone missed this: a renamed heading left
//     five links pointing at a section that no longer existed, and the text around them still read
//     as evidence. Headings inside fenced blocks are skipped; inline code in a heading is part of
//     its slug, which is why the slugger unwraps backticks instead of dropping them.
//
//   - a scanned page must be **reachable**: some other scanned page links it (directly, or by
//     linking its directory). A link to a page that is gone and a page nothing links to are the
//     same defect seen from two ends — the reader cannot get there — and the second one used to be
//     invisible: `docs/engine/archive/audits/audit-*.md` was reachable only because the archive
//     index happened to list it, and a new page nobody wired in looked exactly like a page that
//     was reviewed. The four entry pages (the two READMEs, AGENTS.md and the engine doc guide)
//     are the roots by definition.
//
// Usage: node --max-old-space-size=1024 scripts/check-doc-links.mjs [--root <path>]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const SCAN_DIRS = ["apps", "docs", "gallery", "packages", "tests", "training"];
/** Folders of other people's pages, or of what a tool writes. */
const NOT_OURS = new Set(["node_modules", "dist", "output"]);
export const SCAN_FILES = ["README.md", "CONTRIBUTING.md", "AGENTS.md"];
/** A broken-link run this high means the scanner broke, not the docs. */
export const FLOOR = 1500;
/** Same for anchors: the heading scan must keep seeing them. */
export const ANCHOR_FLOOR = 300;
/** Pages with no inbound link by definition: the reader arrives from the repo or from git. */
export const ORPHAN_ROOTS = ["README.md", "AGENTS.md", "docs/README.md", "docs/engine/README.md"];

/** Every markdown page the gate owns. */
export function markdownFiles(root = ROOT) {
	const out = [];
	const walk = (path) => {
		const st = statSync(path, { throwIfNoEntry: false });
		if (!st) return;
		if (st.isDirectory()) {
			for (const entry of readdirSync(path)) if (!NOT_OURS.has(entry)) walk(join(path, entry));
			return;
		}
		if (path.endsWith(".md")) out.push(path);
	};
	for (const rel of SCAN_DIRS) walk(join(root, rel));
	for (const rel of SCAN_FILES) walk(join(root, rel));
	return out.sort();
}

/** A markdown file minus its code fences and inline code (a snippet's brackets are not links). */
export function prose(source) {
	return source.replaceAll(/```[\s\S]*?```/g, "").replaceAll(/`[^`\n]*`/g, "");
}

/** Markdown link targets: `[text](target)` and `[text](target "title")`. Images count too. */
export const LINK = /\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

/**
 * Check every relative link. Returns `{ files, links, anchors, broken, deadAnchors }`, where each
 * broken entry is `{ page, line, target, resolved }` (paths relative to `root`) and each dead
 * anchor is `{ page, line, target, file, anchor }`.
 * @param {string} [root]
 */
export function checkDocLinks(root = ROOT) {
	const files = markdownFiles(root);
	const broken = [];
	const deadAnchors = [];
	const inbound = new Set();
	const slugs = new Map();
	let links = 0;
	let anchors = 0;
	for (const page of files) {
		const lines = prose(readFileSync(page, "utf8")).split("\n");
		lines.forEach((line, index) => {
			for (const match of line.matchAll(LINK)) {
				const target = match[1];
				const [rawPath, anchor = ""] = target.split("#");
				const where = { page: relative(root, page), line: index + 1 };
				if (/^(?:https?:|mailto:|file:)/u.test(target)) continue;
				// A bare `#anchor` names this page; a path link names another file's.
				if (!rawPath) {
					if (!anchor) continue;
					anchors++;
					if (!slugsOf(page).has(decodeAnchor(anchor))) {
						deadAnchors.push({ ...where, target, file: where.page, anchor });
					}
					continue;
				}
				links++;
				const decoded = decodeURIComponent(rawPath);
				const resolved = resolve(dirname(page), decoded);
				// Reachability is counted even for a link that is otherwise fine: a directory target
				// reaches the page its own index names, which is how the archive index works.
				const reached = directoryPage(resolved) ?? resolved;
				if (reached.endsWith(".md")) inbound.add(reached);
				if (!statSync(resolved, { throwIfNoEntry: false })) {
					// A directory link may be written with a trailing slash.
					if (
						!(
							decoded.endsWith("/") &&
							statSync(resolved.replace(/[\\/]+$/u, ""), { throwIfNoEntry: false })
						)
					) {
						const rel = relative(root, resolved);
						const inside = rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
						broken.push({ ...where, target, resolved: inside ? rel : resolved });
					}
					continue;
				}
				// An anchor into a markdown page must name one of its headings.
				if (!anchor || !resolved.endsWith(".md")) continue;
				anchors++;
				if (!slugsOf(resolved).has(decodeAnchor(anchor))) {
					deadAnchors.push({ ...where, target, file: relative(root, resolved), anchor });
				}
			}
		});
	}
	// A page nothing links to is unreachable, and an unreachable page is never reviewed. The four
	// roots are exempt: they are where a reader starts, not where a link takes them.
	const orphans = files
		.map((page) => relative(root, page))
		.filter((page) => !ORPHAN_ROOTS.includes(page))
		.filter((page) => !inbound.has(resolve(root, page)))
		.sort();
	return { files: files.length, links, anchors, broken, deadAnchors, orphans };

	/** The markdown page a directory link lands on, if the directory has one. */
	function directoryPage(path) {
		const st = statSync(path, { throwIfNoEntry: false });
		if (!st?.isDirectory()) return null;
		for (const name of ["README.md", "index.md"]) {
			const candidate = join(path, name);
			if (statSync(candidate, { throwIfNoEntry: false })) return candidate;
		}
		return null;
	}

	/** Heading slugs of one page, memoized per run. */
	function slugsOf(page) {
		let set = slugs.get(page);
		if (set) return set;
		set = headingSlugs(readFileSync(page, "utf8"));
		slugs.set(page, set);
		return set;
	}
}

/** Anchor fragments may be percent-encoded; malformed ones are compared raw. */
export function decodeAnchor(anchor) {
	try {
		return decodeURIComponent(anchor);
	} catch {
		return anchor;
	}
}

/**
 * GitHub's heading slugs for one markdown page — what an `#anchor` in a link has to name.
 *
 * The algorithm is GitHub's: take the heading text, drop markdown link targets but keep their text,
 * unwrap inline code (its content is part of the slug), lowercase it, remove everything that is not
 * a letter, digit, space, hyphen or underscore, then turn spaces into hyphens. A repeated heading
 * gets `-1`, `-2`, … appended. GitHub leaves runs of hyphens alone (`a — b` becomes `a--b`), so a
 * dash-heavy heading can be linked either way and this returns both spellings rather than calling a
 * working link dead.
 * @param {string} source markdown file contents
 * @returns {Set<string>}
 */
export function headingSlugs(source) {
	const seen = new Map();
	const out = new Set();
	// Fenced blocks are not headings; inline code *is* part of a heading's text.
	const body = source.replaceAll(/```[\s\S]*?```/g, "");
	for (const raw of body.split("\n")) {
		const atx = /^ {0,3}(#{1,6})\s+(.*)$/u.exec(raw);
		if (!atx) continue;
		let text = atx[2]
			.replaceAll(/\[([^\]]*)\]\([^)]*\)/gu, "$1")
			.replaceAll(/<[^>]+>/gu, "")
			.replaceAll(/[*`~]/gu, "")
			.replace(/\s+#+\s*$/u, "")
			.trim()
			.toLowerCase()
			.replaceAll(/[^\p{L}\p{N}\p{M} _-]/gu, "")
			.replaceAll(/\s/gu, "-");
		const base = text;
		const count = seen.get(base) ?? 0;
		seen.set(base, count + 1);
		if (count > 0) text = `${base}-${count}`;
		out.add(text);
		out.add(text.replaceAll(/-+/gu, "-"));
	}
	return out;
}

function main() {
	const args = process.argv.slice(2);
	const root = args.includes("--root") ? resolve(args[args.indexOf("--root") + 1]) : ROOT;
	const report = checkDocLinks(root);
	// A scanner that stops seeing links must not report a clean tree.
	if (report.links < FLOOR) {
		console.error(`check-doc-links: only ${report.links} relative link(s) found — the scan broke`);
		return 1;
	}
	if (report.anchors < ANCHOR_FLOOR) {
		console.error(
			`check-doc-links: only ${report.anchors} anchor link(s) found — the heading scan broke`,
		);
		return 1;
	}
	for (const o of report.orphans) console.log(`orphan: ${o} — no scanned page links it`);
	for (const b of report.broken) console.log(`${b.page}:${b.line}: ${b.target} -> ${b.resolved}`);
	for (const d of report.deadAnchors)
		console.log(`${d.page}:${d.line}: ${d.target} — ${d.file} has no heading "#${d.anchor}"`);
	if (report.broken.length || report.deadAnchors.length || report.orphans.length) {
		console.error(
			`check-doc-links: ${report.broken.length} broken relative link(s), ${report.deadAnchors.length} dead anchor(s), ${report.orphans.length} orphan page(s) — repoint each at the file or heading that now holds the code (rule 7), or drop the link and say where it went; an orphan gets a link from the page that owns it`,
		);
		return 1;
	}
	console.log(
		`check-doc-links: ${report.links} relative link(s) and ${report.anchors} anchor link(s) in ${report.files} markdown file(s), 0 broken, 0 orphan`,
	);
	return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
	process.exit(main());
