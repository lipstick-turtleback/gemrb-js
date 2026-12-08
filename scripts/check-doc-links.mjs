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
//   - every markdown file under `docs/`, plus `README.md` and `AGENTS.md`, is scanned;
//   - code fences and inline code are stripped first (a `foo[bar](...)` in a snippet is not a link);
//   - `http(s):`, `mailto:`, `file:` and pure `#anchor` targets are out of scope;
//   - a target is resolved against the page's own directory, percent-decoded, anchor and title
//     dropped; a trailing `/` is allowed to name a directory;
//   - a link that lands outside the repo is reported like a missing file — a doc must not point
//     into a checkout that is not in the tree.
//
// Usage: node --max-old-space-size=1024 scripts/check-doc-links.mjs [--root <path>]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const SCAN_DIRS = ["docs"];
export const SCAN_FILES = ["README.md", "AGENTS.md"];
/** A broken-link run this high means the scanner broke, not the docs. */
export const FLOOR = 1500;

/** Every markdown page the gate owns. */
export function markdownFiles(root = ROOT) {
	const out = [];
	const walk = (path) => {
		const st = statSync(path, { throwIfNoEntry: false });
		if (!st) return;
		if (st.isDirectory()) {
			for (const entry of readdirSync(path)) walk(join(path, entry));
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
 * Check every relative link. Returns `{ files, links, broken }`, where each broken entry is
 * `{ page, line, target, resolved }` (paths relative to `root`).
 * @param {string} [root]
 */
export function checkDocLinks(root = ROOT) {
	const files = markdownFiles(root);
	const broken = [];
	let links = 0;
	for (const page of files) {
		const lines = prose(readFileSync(page, "utf8")).split("\n");
		lines.forEach((line, index) => {
			for (const match of line.matchAll(LINK)) {
				const target = match[1];
				if (/^(?:https?:|mailto:|file:|#)/u.test(target)) continue;
				const [rawPath, anchor = ""] = target.split("#");
				if (!rawPath) continue;
				links++;
				const decoded = decodeURIComponent(rawPath);
				const resolved = resolve(dirname(page), decoded);
				if (statSync(resolved, { throwIfNoEntry: false })) continue;
				// A directory link may be written with a trailing slash.
				if (
					decoded.endsWith("/") &&
					statSync(resolved.replace(/[\\/]+$/u, ""), { throwIfNoEntry: false })
				)
					continue;
				const rel = relative(root, resolved);
				const inside = rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
				broken.push({
					page: relative(root, page),
					line: index + 1,
					target: anchor ? `${rawPath}#${anchor}` : rawPath,
					resolved: inside ? rel : resolved,
				});
			}
		});
	}
	return { files: files.length, links, broken };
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
	if (report.broken.length === 0) {
		console.log(
			`check-doc-links: ${report.links} relative link(s) in ${report.files} markdown file(s), 0 broken`,
		);
		return 0;
	}
	for (const b of report.broken) console.log(`${b.page}:${b.line}: ${b.target} -> ${b.resolved}`);
	console.error(
		`check-doc-links: ${report.broken.length} broken relative link(s) — repoint each at the file that now holds the code (rule 7), or drop the link and say where it went`,
	);
	return 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
	process.exit(main());
