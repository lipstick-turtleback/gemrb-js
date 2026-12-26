// SPDX-License-Identifier: GPL-2.0-or-later
// Moves files or folders with `git mv` and puts right what named them: imports, `new URL("…", import.meta.url)`,
// links in Markdown, and paths written from the repository's root (docs, ledger, comments, scripts).
//
//   node scripts/move-files.mjs <from> <to> [<from> <to> …] [--dry]
//
// An import from another package becomes one by name (`@gemrb-js/sdl/webgl`) when that package exports the file, and an
// import by name follows its file to another package.
// The history (HISTORY) keeps its words; only its links follow, since a link must lead somewhere.
// What it cannot do is printed at the end: paths that a moved file puts together itself.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { fileOfName, packageOf, readProjects } from "@gemrb-js/test-kit/projects";

const HISTORY = /^docs\/engine\/(archive\/|decisions\.md|found-issues-archive\.md)/;
const TEXT = /\.(?:m?js|jsx|md|json|html|css|webmanifest)$|(?:^|\/)\.[a-z]+ignore$/;
const CODE = /\.(?:m?js|jsx)$/;
const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 2 ** 28 });

/** Every file of `tracked` that the pairs move, with its new path. A folder takes all it holds. */
export function planMoves(pairs, tracked) {
	const moves = new Map();
	for (const [from, to] of pairs) {
		const inside = tracked.filter((file) => file === from || file.startsWith(`${from}/`));
		if (!inside.length) throw new Error(`move-files: git knows no '${from}'`);
		for (const file of inside) moves.set(file, to + file.slice(from.length));
	}
	return moves;
}

/** Where a path leads after the moves: a file, or a folder that moved whole, or one inside it. */
export function follow(path, moves, folders) {
	const bare = path.replace(/\/$/, "");
	const slash = path.slice(bare.length);
	if (moves.has(bare)) return moves.get(bare) + slash;
	const folder = folders.find(([from]) => bare === from || bare.startsWith(`${from}/`));
	return folder ? folder[1] + bare.slice(folder[0].length) + slash : path;
}

/** The way from one file to a path, as an import or a link writes it. */
export function relativeFrom(file, target) {
	const slash = target.endsWith("/") ? "/" : "";
	const way = posix.relative(posix.dirname(file), target) || ".";
	return (way.startsWith(".") ? way : `./${way}`) + (way.endsWith("/") ? "" : slash);
}

/**
 * The text of a file after the moves.
 * @param {string} text
 * @param {string} file where it was
 * @param {{ moves: Map<string, string>, folders: [string, string][],
 *   byName?: (target: string, file: string) => string|null, named?: (name: string) => string|null }} plan
 *   `byName`: how another package imports a file; `named`: the file behind such a name
 */
export function rewrite(text, file, { moves, folders, byName = () => null, named = () => null }) {
	const now = follow(file, moves, []);
	const moved = now !== file;
	/** A relative path in the old file, as the new one has to write it; null when nothing changes. */
	const turn = (path, named) => {
		const old = posix.join(posix.dirname(file), path);
		if (old.startsWith("..")) return null;
		const target = follow(old, moves, folders);
		if (!moved && target === old) return null;
		const name = named && target !== now ? byName(target, now) : null;
		if (name) return name;
		const way = relativeFrom(now, target);
		return way === path ? null : way;
	};
	let out = text;
	if (CODE.test(file)) {
		out = out.replace(
			/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])(@[\w-]+\/[^"']+)\2/g,
			(whole, lead, quote, name) => {
				const target = moves.get(named(name) ?? "");
				if (!target) return whole;
				return `${lead}${quote}${byName(target, now) ?? relativeFrom(now, target)}${quote}`;
			},
		);
		out = out.replace(
			/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])(\.\.?\/[^"']*)\2/g,
			(whole, lead, quote, path) => {
				const way = turn(path, true);
				return way ? `${lead}${quote}${way}${quote}` : whole;
			},
		);
		out = out.replace(
			/(new URL\(\s*)(["'`])(\.\.?(?:\/[^"'`$]*)?)(\$\{[^`]*)?\2(?=\s*,\s*import\.meta\.url)/g,
			(whole, lead, quote, path, rest = "") => {
				// before a `${…}` only the folders are certain
				const known = rest ? path.slice(0, path.lastIndexOf("/") + 1) : path;
				const way = turn(known, false);
				return way ? `${lead}${quote}${way}${path.slice(known.length)}${rest}${quote}` : whole;
			},
		);
	}
	if (file.endsWith(".md"))
		out = out.replace(
			// code first, since `list[i](…)` in it is no link
			/```[\s\S]*?```|`[^`\n]*`|(\]\()([^)\s#:]+)(#[^)\s]*)?(?=[)\s])/g,
			(whole, lead, path, anchor = "") => {
				if (!lead) return whole;
				const way = turn(decodeURI(path), false);
				return way ? `${lead}${encodeURI(way.replace(/^\.\//, ""))}${anchor}` : whole;
			},
		);
	if (HISTORY.test(file)) return out;
	for (const [from, to] of [...folders, ...moves]) {
		if (!out.includes(from)) continue;
		const plain = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		// a whole path from the root: not the end of a longer one, nor the start of another name
		const whole = new RegExp(`(?<![\\w./-])(\\./)?${plain}(?![\\w-]|\\.\\w)`, "g");
		out = out.replace(whole, (_, dot = "") => dot + to);
	}
	return out;
}

/** Lines of a moved file that build a path by hand: `import.meta.dirname`, or the folder it was started in. */
export const byHand = (text) =>
	text
		.split("\n")
		.flatMap((line, i) =>
			/import\.meta\.dirname|__dirname|process\.cwd\(\)/.test(line)
				? [`${i + 1}: ${line.trim()}`]
				: [],
		);

/** How a file of one package is imported by name from another, or null. */
export function exportName(projects, target, file) {
	const owner = packageOf(projects, target);
	if (!owner?.exports || owner === packageOf(projects, file)) return null;
	const inside = `./${target.slice(owner.folder.length + 1)}`;
	for (const [sub, path] of Object.entries(owner.exports)) {
		if (path === inside) return owner.name + sub.slice(1);
		const [head, tail] = String(path).split("*");
		if (tail !== undefined && inside.startsWith(head) && inside.endsWith(tail))
			return (
				owner.name +
				sub.slice(1).replace("*", inside.slice(head.length, inside.length - tail.length))
			);
	}
	return null;
}

function main(argv) {
	const dry = argv.includes("--dry");
	const paths = argv.filter((arg) => arg !== "--dry").map((path) => path.replace(/\/$/, ""));
	if (!paths.length || paths.length % 2)
		throw new Error("move-files: pairs of <from> <to>, please");
	const pairs = Array.from({ length: paths.length / 2 }, (_, i) => paths.slice(2 * i, 2 * i + 2));
	const tracked = git("ls-files").split("\n").filter(Boolean);
	const moves = planMoves(pairs, tracked);
	for (const to of moves.values())
		if (existsSync(to) && !moves.has(to)) throw new Error(`move-files: '${to}' is there already`);
	const folders = pairs.filter(([from]) => !moves.has(from));
	const projects = readProjects(process.cwd());
	const plan = {
		moves,
		folders,
		byName: (target, file) => exportName(projects, target, file),
		named: (name) => fileOfName(projects, name),
	};
	const changed = [];
	const hand = [];
	for (const file of tracked) {
		if (!TEXT.test(file) || file === "package-lock.json" || !existsSync(file)) continue;
		const text = readFileSync(file, "utf8");
		const now = rewrite(text, file, plan);
		if (now !== text) changed.push([file, now]);
		if (moves.has(file) && CODE.test(file))
			hand.push(...byHand(text).map((line) => `${moves.get(file)}:${line}`));
	}
	console.log(`move-files: ${moves.size} files, and ${changed.length} that name them`);
	for (const line of hand) console.log(`  look at ${line}`);
	if (dry) return;
	for (const [file, text] of changed) writeFileSync(file, text);
	for (const [from, to] of moves) {
		mkdirSync(dirname(to), { recursive: true });
		git("mv", from, to);
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
