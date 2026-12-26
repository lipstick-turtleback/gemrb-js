// SPDX-License-Identifier: GPL-2.0-or-later
// Moves the line numbers of `File.js:12` cites after the cited file was edited: from the committed lines to those of
// the working tree. History (decisions, archives) keeps the numbers it was written with. It may run as often as you
// like: it remembers the state it left (`.git/shift-cites`), and a line written since then is taken to be right.
//
//   npm run cites:shift              every changed source file
//   npm run cites:shift -- --dry     say what would change

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const HISTORY = /^docs\/engine\/(archive\/|decisions\.md|found-issues-archive\.md)/;
const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 2 ** 28 });
const lines = (text) => text.split("\n").filter(Boolean);

/**
 * Where a committed line is now, by a diff without context lines.
 * @returns {(line: number) => number|null} null when the line itself was changed
 */
export function mover(diff) {
	const hunks = [...diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m) =>
		[m[1], m[2] ?? 1, m[3], m[4] ?? 1].map(Number),
	);
	return (line) => {
		let by = 0;
		for (const [from, gone, to, come] of hunks) {
			// a hunk that removes nothing stands after its line
			if (line < from || (!gone && line === from)) break;
			if (line < from + gone) return gone === come ? line - from + to : null;
			by += come - gone;
		}
		return line + by;
	};
}

/**
 * @param {string} text
 * @param {string} file the edited file, from the repository's root
 * @param {(line: number) => number|null} move
 * @param {{ alone?: boolean, lost?: (cite: string) => void }} [options] `alone`: no other file has this name, so a
 *   cite without its folder means this one
 */
export function moveCites(text, file, move, { alone = true, lost = () => {} } = {}) {
	const name = basename(file).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const cite = new RegExp(`(?<![\\w./-])((?:[\\w.-]+/)*${name}):(\\d+)(?:([-–])(\\d+))?`, "g");
	return text.replace(cite, (whole, path, from, dash, to) => {
		if (path.includes("/") ? !`/${file}`.endsWith(`/${path}`) : !alone) return whole;
		const [a, b] = [move(Number(from)), dash ? move(Number(to)) : 0];
		if (a === null || b === null) {
			lost(whole);
			return whole;
		}
		return `${path}:${a}${dash ? dash + b : ""}`;
	});
}

/** Which lines of `text` were there `before`; the others were written since, with the numbers of now. */
export function oldLines(text, before) {
	const old = new Set(before.split("\n"));
	return text.split("\n").map((line) => old.has(line));
}

/** What the numbers are right for: the state the last run left, as long as nothing was committed since; else HEAD. */
function lastState(note, head) {
	if (!existsSync(note)) return head;
	const [on, state] = readFileSync(note, "utf8").trim().split(" ");
	if (on !== head) return head;
	try {
		git("cat-file", "-e", `${state}^{commit}`);
		return state;
	} catch (error) {
		// moving from HEAD would move twice what was moved already
		throw new Error(
			`shift-cites: the state in ${note} is gone; check the cites, then delete that file`,
			{
				cause: error,
			},
		);
	}
}

function main(argv) {
	const dry = argv.includes("--dry");
	const head = git("rev-parse", "HEAD").trim();
	const note = join(git("rev-parse", "--git-dir").trim(), "shift-cites");
	const base = lastState(note, head);
	const files = lines(git("diff", "--name-only", "--diff-filter=M", base, "--", "*.js", "*.mjs"));
	const tracked = lines(git("ls-files", "*.md", "*.js", "*.mjs", "port-manifest*.json"));
	const texts = new Map(
		tracked
			.filter((path) => !HISTORY.test(path) && existsSync(path))
			.map((path) => [path, readFileSync(path, "utf8")]),
	);
	const before = new Map(texts);
	const known = new Set(lines(git("ls-tree", "-r", "--name-only", base)));
	const marks = new Map(); // which lines may be moved; a moved line keeps its place
	const markOf = (path) => {
		if (!marks.has(path))
			marks.set(
				path,
				oldLines(before.get(path), known.has(path) ? git("show", `${base}:${path}`) : ""),
			);
		return marks.get(path);
	};
	for (const file of files) {
		const move = mover(git("diff", "-U0", base, "--", file));
		const alone = tracked.filter((path) => basename(path) === basename(file)).length === 1;
		for (const [path, text] of texts) {
			if (!text.includes(`${basename(file)}:`)) continue;
			const old = markOf(path);
			const lost = (cite) => console.log(`${path}: ${cite} was itself edited; look at it`);
			const moved = (line, i) => (old[i] ? moveCites(line, file, move, { alone, lost }) : line);
			texts.set(path, text.split("\n").map(moved).join("\n"));
		}
	}
	let changed = 0;
	for (const [path, text] of texts) {
		if (text === before.get(path)) continue;
		changed++;
		if (!dry) writeFileSync(path, text);
	}
	// `stash create` only writes objects: the stash list, the index and the files stay as they are
	if (!dry) writeFileSync(note, `${head} ${git("stash", "create").trim() || head}\n`);
	console.log(
		`shift-cites: ${files.length} edited files, cites moved in ${changed} files${dry ? " (dry)" : ""}`,
	);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
