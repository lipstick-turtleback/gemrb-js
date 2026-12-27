#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Silent-failure guard (AGENTS.md rule 12): "No silent failures — every failure is
// logged to the dev console. […] A `catch` that only updates UI status or returns a
// value is a bug." The rule is a hard owner rule and, until this guard, was kept by
// reading: the r2155 sweep found 144 catch bodies across the engine, the three
// platform packages and the browser host, and exactly one of them swallowed its error
// (`apps/game/main.js`'s game-copy path, which painted the status bar and returned).
// Every other body either logged, rethrew, or called a helper that logs
// (`GameData.js`'s `error(…)`, the pathfinder workers' `fail(…)`,
// the retired `video-driver-seams.js`'s `warnOnce(…)`, `Interface.js`'s `failed(…)`).
//
// The guard is deliberately narrow — it checks that a catch body *says something*,
// not that the message is good. A body passes when it contains one of:
//   1. a logging call: any callee whose name matches `LOG_LIKE` (`Log(`, `logTo(`,
//      `mainLogger.warning(`, `error(`, `fail(`, `warnOnce(`, `SDL_SetError(`, …);
//   2. a rethrow (`throw`), which hands the failure to the caller — not silent;
//   3. a `rule 12:` marker comment stating why the failure cannot be reported here.
//      Two sites need it, both because *they are the reporter*: `Strings/Format.js`
//      (logging through the formatter would recurse into the formatter) and
//      `apps/game/debug/log-console.js` (the logger reading its own filter state out of
//      `localStorage`, where a failure means "no persisted filter", not a lost game).
//
// The scan is one linear pass per file with comment/string masking and a brace-depth
// counter clamped at end of file (rule 21); a malformed file can make the guard
// report, never loop.

import { globSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");

/** Every tree that runs user-facing code. `data/` (generated tables) is not code. */
export const SCAN_DIRS = [
	...globSync("packages/{*/src,shadow-finder-training/{commands,examples,learning,reports}}", {
		cwd: ROOT,
	}).sort(),
	"apps/game",
];

/** Directories under a scanned tree that hold no hand-written source. */
export const SKIP_DIRS = new Set(["node_modules", "dist", "data"]);

/**
 * A callee that reports. Any call whose *name* carries a logging word counts:
 * `Log(`, `logData(`, `logTo(`, `mainLogger.warning(`, `error(`, `fail(`,
 * `warnOnce(`, `console.error(`, `SDL_SetError(`, `reportBootFailure(`.
 */
export const LOG_LIKE = /(?:log|warn|error|fail|report)/iu;

/** Every `name(` callee in a masked body. */
export const CALLEE = /([A-Za-z_$][\w$]*)\s*(?:\?\.)?\(/gu;

/**
 * Does a masked catch body contain a reporting call? Both the callee's own name and
 * the receiver of a method call count, so `logger.once?.(…)`, `mainLogger.event(…)`
 * and `this.log?.("warning", …)` are logging calls.
 * @param {string} maskedBody masked body text
 * @returns {boolean}
 */
export function logsIn(maskedBody) {
	// `CALLEE` is a shared `/gu` regex, and `matchAll` seeds its clone from `lastIndex`,
	// so one caller that `.test()`ed it would make every later call start mid-body and
	// report a logged catch as silent. The gate's own `main()` never touches it, which is
	// why the verdicts were right and this was invisible; resetting is the whole guard.
	CALLEE.lastIndex = 0;
	for (const match of maskedBody.matchAll(CALLEE)) {
		const before = maskedBody.slice(0, match.index);
		// `new Error(…)` constructs a value; it does not report anything by itself.
		if (/\bnew\s+$/u.test(before)) continue;
		if (LOG_LIKE.test(match[1])) return true;
		// The receiver of `receiver.name(` — `logger` in `logger.once(…)`.
		const receiver = before.match(/([A-Za-z_$][\w$]*)\s*\??\.\s*$/u);
		if (receiver && LOG_LIKE.test(receiver[1])) return true;
	}
	return false;
}

/**
 * The documented-exemption marker (see the header's third case). It must say
 * `exempt`, because an ordinary fix comment also cites the rule — the r2155 guard
 * was fooled by its own "rule 12: the status bar is not the dev console" line until
 * the marker demanded the word.
 */
export const MARKER = /rule\s*12:\s*exempt/iu;

/**
 * Blank out comments and string/template literals, preserving offsets and newlines,
 * so brace matching and the marker/callee search see code only.
 * @param {string} src source text
 * @returns {string} same-length text with non-code spans replaced by spaces
 */
export function maskSource(src) {
	const out = src.split("");
	const n = src.length;
	let i = 0;
	while (i < n) {
		const c = src[i];
		if (c === "/" && src[i + 1] === "/") {
			while (i < n && src[i] !== "\n") out[i++] = " ";
		} else if (c === "/" && src[i + 1] === "*") {
			out[i++] = " ";
			out[i++] = " ";
			while (i < n && !(src[i] === "*" && src[i + 1] === "/")) {
				if (src[i] !== "\n") out[i] = " ";
				i++;
			}
			out[i++] = " ";
			out[i++] = " ";
		} else if (c === '"' || c === "'" || c === "`") {
			const quote = c;
			out[i++] = " ";
			let closed = false;
			while (i < n) {
				if (src[i] === "\\") {
					out[i++] = " ";
					out[i++] = " ";
					continue;
				}
				if (src[i] === quote) {
					closed = true;
					break;
				}
				// An ordinary literal ends at the newline; a template may span lines.
				if (src[i] === "\n" && quote !== "`") break;
				out[i++] = " ";
			}
			if (closed) out[i++] = " ";
		} else {
			i++;
		}
	}
	return out.join("");
}

/**
 * Blank string/template literals only, keeping comments, so a marker is found in a
 * comment and never in a quoted string.
 * @param {string} src source text
 * @returns {string} same-length text with literals replaced by spaces
 */
export function maskLiterals(src) {
	const out = src.split("");
	const n = src.length;
	let i = 0;
	while (i < n) {
		const c = src[i];
		if (c !== '"' && c !== "'" && c !== "`") {
			i++;
			continue;
		}
		const quote = c;
		out[i++] = " ";
		while (i < n) {
			if (src[i] === "\\") {
				out[i++] = " ";
				out[i++] = " ";
				continue;
			}
			if (src[i] === quote) break;
			if (src[i] === "\n" && quote !== "`") break;
			if (src[i] !== "\n") out[i] = " ";
			i++;
		}
		if (i < n && src[i] === quote) out[i++] = " ";
	}
	return out.join("");
}

/**
 * The body of the `{…}` that starts at or after `from` (brace matched on masked text).
 * Returns `{ start, end, text }` where `text` is the *masked* body; callers that need
 * source text slice the original at the same offsets. Clamped at end of input.
 * @param {string} masked masked source
 * @param {number} from index to search from
 * @returns {{ start: number, end: number }}
 */
export function blockAt(masked, from) {
	const start = masked.indexOf("{", from);
	if (start === -1) return { start: -1, end: -1 };
	let depth = 0;
	for (let i = start; i < masked.length; i++) {
		if (masked[i] === "{") depth++;
		else if (masked[i] === "}") {
			depth--;
			if (depth === 0) return { start, end: i + 1 };
		}
	}
	return { start, end: masked.length };
}

/**
 * Every catch body in one file and whether it reports.
 * @param {string} src source text
 * @param {string} [file] path used in the returned records
 * @returns {{ file: string, line: number, silent: boolean, why: string }[]}
 */
export function scanSource(src, file = "<inline>") {
	const masked = maskSource(src);
	const lineAt = (index) => src.slice(0, index).split("\n").length;
	const found = [];
	const re = /\bcatch\b\s*(?:\([^)]*\))?\s*\{/gu;
	let m = re.exec(masked);
	while (m) {
		const body = blockAt(masked, m.index);
		const maskedBody = masked.slice(body.start, body.end);
		// The marker lives in a comment, which maskSource hides: strip literals only.
		const rawBody = maskLiterals(src.slice(body.start, body.end));
		const logs = logsIn(maskedBody);
		const rethrows = /\bthrow\b/u.test(maskedBody);
		const marked = MARKER.test(rawBody);
		found.push({
			file,
			line: lineAt(m.index),
			silent: !(logs || rethrows || marked),
			why: logs ? "logs" : rethrows ? "rethrows" : marked ? "rule 12 marker" : "silent",
		});
		m = re.exec(masked);
	}
	return found;
}

/**
 * Walk the scanned trees in a deterministic order.
 * @param {string} [root] repository root
 * @returns {string[]} absolute file paths
 */
export function sourceFiles(root = ROOT) {
	const out = [];
	const walk = (dir) => {
		let entries;
		try {
			entries = readdirSync(dir);
		} catch (error) {
			// Rule 12: a missing tree is reported, never skipped quietly.
			console.error(`check-catch-logs: cannot read ${dir}: ${error?.message ?? error}`);
			return;
		}
		entries.sort();
		for (const name of entries) {
			if (SKIP_DIRS.has(name)) continue;
			const path = join(dir, name);
			const stat = statSync(path);
			if (stat.isDirectory()) walk(path);
			else if (name.endsWith(".js")) out.push(path);
		}
	};
	for (const dir of SCAN_DIRS) walk(join(root, dir));
	return out;
}

function main() {
	const files = sourceFiles();
	const rows = files.flatMap((path) =>
		scanSource(readFileSync(path, "utf8"), path.slice(ROOT.length + 1)),
	);
	const silent = rows.filter((row) => row.silent);
	const exempt = rows.filter((row) => row.why === "rule 12 marker");
	console.log(
		`check-catch-logs: ${rows.length} catch bodies in ${files.length} files, ${silent.length} silent, ${exempt.length} marked rule 12`,
	);
	for (const row of silent) {
		console.error(
			`  ${row.file}:${row.line}: catch does not log, rethrow, or carry a "rule 12:" marker`,
		);
	}
	if (silent.length) {
		console.error("Rule 12: every catch either reports the failure or says why it cannot.");
		process.exitCode = 1;
	}
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main();
