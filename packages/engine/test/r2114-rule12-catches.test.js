// SPDX-License-Identifier: GPL-2.0-or-later
// Rule-12 sweep (r2114): a `catch` that swallows an error without saying so is a bug.
//
// AGENTS.md rule 12 — "No silent failures — every failure is logged to the dev console … A `catch`
// that only updates UI status or returns a value is a bug." The census that produced this test found
// 145 `catch` blocks across the engine, the two platform packages and the host: 140 name the failure
// (through `Log`/`logData`/`logTo`, an injected `log`/`logger` hook, `scriptError`, or a rethrown
// error) and five are deliberate, listed below with their reason. The list is shrink-only, like the
// host-shadow and `svc.*` censuses: a new silent `catch` fails here, and a block that leaves the list
// must leave it in the same round.
//
// The scanner is comment-stripped before it looks for the log call, so a comment that merely says
// "rule 12" cannot satisfy it, and it is quote-aware, so a brace inside a string cannot end a block.

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import test from "node:test";

const ROOT = new URL("../../../", import.meta.url);

const ROOTS = [
	"packages/engine/src",
	"apps/game",
	"packages/platform-node",
	"packages/platform-web",
];

/** A logging, refusal or rethrow site — what makes a `catch` non-silent. */
const REPORTS =
	/(\bLog\s*\(|\blogData\s*\(|LogLevel|\blogTo\s*\(|\.log\s*\??\.?\s*\(|\blog\s*\??\.?\s*\(|\berror\s*\(|\bwarning\s*\(|\bwarnOnce\s*\(|console\.|\bscriptError\s*\(|\bthrow\b|\.event\s*\(|\bonce\s*\??\.?\s*\(|\bfail\s*\(|reportBootFailure\s*\(|setStatus\s*\()/;

/**
 * The five deliberate silences, by `path#ordinal` (the block's index among its file's catches, so a
 * line shift does not churn the list — but an inserted `catch` above one does, which is the reminder
 * to re-read it).
 */
const ALLOWED = new Map([
	// formatObject (r2285): this is the logger itself — a throwing toString is reported inside the
	// line being written ("[toString threw: …]"), since logging from the logger would recurse.
	["packages/engine/src/core/Logging/Logging.js#0", "reported inside the formatted log line"],
	// `failed(error)` logs an ERROR with the movie ref and finishes the modal (:4122). The ordinal moved
	// 3 → 4 in wave 19 because the saveConfig rewrite added a logged catch above it (W19-S1-02).
	["packages/engine/src/core/Interface.js#4", "forwards to failed(), which logs"],
	// The formatter cannot log through itself — the logger formats through this very function.
	["packages/engine/src/core/Strings/Format.js#0", "the logger would recurse into this formatter"],
	// Documented at length: an unknown decoder label keeps its spelling and the *caller* reports it once.
	["packages/engine/src/core/Strings/StringConversion.js#2", "the caller reports the refusal once"],
	// The host's own log console: writing to storage that failed is not an error to report.
	["apps/game/log-console.js#0", "log-console storage is unavailable, defaults stand"],
	["apps/game/log-console.js#1", "log-console storage is unavailable, filter is in-memory"],
	// The debug save bundle's manifest is optional metadata (apps/game/debug-save-transfer.js):
	// a damaged one becomes the `unreadable` field and the *import* logs it before installing a
	// byte, so the reason is refused into a value instead of a log line (rule 12).
	[
		"apps/game/save-bundle.js#1",
		"manifest parse failure travels in `unreadable`; the import logs it",
	],
]);

/** Drop comments, keeping strings and their braces intact. */
function stripComments(source) {
	let out = "";
	let quote = null;
	for (let i = 0; i < source.length; i++) {
		const ch = source[i];
		if (quote) {
			out += ch;
			if (ch === "\\") out += source[i + 1] ?? "";
			else if (ch === quote) quote = null;
			if (ch === "\\") i++;
			continue;
		}
		if (ch === '"' || ch === "'" || ch === "`") {
			quote = ch;
			out += ch;
			continue;
		}
		if (ch === "/" && source[i + 1] === "/") {
			while (i < source.length && source[i] !== "\n") i++;
			out += "\n";
			continue;
		}
		if (ch === "/" && source[i + 1] === "*") {
			i += 2;
			while (i + 1 < source.length && !(source[i] === "*" && source[i + 1] === "/")) i++;
			i++;
			out += " ";
			continue;
		}
		out += ch;
	}
	return out;
}

/** Every `catch` body in a source, braces matched (a quote-aware, always-advancing scan). */
function catchBodies(source) {
	const bodies = [];
	const opener = /\bcatch\s*(?:\([^)]*\))?\s*\{/g;
	let match = opener.exec(source);
	while (match) {
		const start = match.index + match[0].length - 1;
		let depth = 0;
		let quote = null;
		let i = start;
		for (; i < source.length; i++) {
			const ch = source[i];
			if (quote) {
				if (ch === "\\") i++;
				else if (ch === quote) quote = null;
				continue;
			}
			if (ch === '"' || ch === "'" || ch === "`") quote = ch;
			else if (ch === "{") depth++;
			else if (ch === "}") {
				depth--;
				if (depth === 0) break;
			}
		}
		bodies.push(source.slice(start, i + 1));
		match = opener.exec(source);
	}
	return bodies;
}

/** Relative `.js` sources under the scanned roots (tests and build output excluded). */
function sources(dir) {
	const out = [];
	const walk = (relative) => {
		let entries;
		try {
			entries = readdirSync(new URL(relative, ROOT));
		} catch {
			return; // a root the checkout does not have (this is a census, not a manifest)
		}
		for (const entry of entries) {
			const child = `${relative}${entry}`;
			if (statSync(new URL(child, ROOT)).isDirectory()) {
				if (entry === "dist" || entry === "node_modules") continue;
				walk(`${child}/`);
			} else if (entry.endsWith(".js") && !entry.endsWith(".test.js")) {
				out.push(child);
			}
		}
	};
	walk(`${dir}/`);
	return out;
}

test("every catch names what failed (rule 12)", () => {
	const silent = new Map();
	let seen = 0;
	for (const root of ROOTS) {
		for (const path of sources(root)) {
			const source = stripComments(readFileSync(new URL(path, ROOT), "utf8"));
			catchBodies(source).forEach((body, index) => {
				seen++;
				if (!REPORTS.test(body)) {
					silent.set(`${path}#${index}`, body.replace(/\s+/gu, " ").trim().slice(0, 100));
				}
			});
		}
	}
	// A scanner that stopped finding catches would make this test vacuous.
	assert.ok(seen > 100, `the scanner found the port's catches (${seen})`);
	const unexpected = [...silent].filter(([key]) => !ALLOWED.has(key));
	assert.deepEqual(
		unexpected,
		[],
		"a catch that neither logs, refuses nor rethrows — name the failure (rule 12), or add it to ALLOWED with its reason",
	);
	const stale = [...ALLOWED.keys()].filter((key) => !silent.has(key));
	assert.deepEqual(
		stale,
		[],
		"an ALLOWED entry no longer matches a silent catch — the block was fixed or moved; drop the entry",
	);
});
