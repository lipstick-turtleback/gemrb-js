// SPDX-License-Identifier: GPL-2.0-or-later
// Rule-21 sweep (r2115): an unconditional loop must have a way out.
//
// AGENTS.md rule 21 asks every loop we write or port to have "a provable progress argument". The
// census behind this test looked for the shape that cannot have one — `while (true)` / `for (;;)`
// with a block body — across the engine, the two platform packages and the host: **19 loops**, and
// every one leaves through a `break`/`return`/`throw` that a data condition drives (a `readLine`
// returning null at EOF, an index past the end, the `MAX_ACTIONS_PER_TICK` budget in
// `Scriptable.ProcessActions`, the one-shot retain of a decompressed PVRZ, …). None is bounded by a
// counter we invented, and none relies on the loop variable wrapping.
//
// The test pins that shape: a new unconditional loop whose body never escapes fails here. It cannot
// prove the escape is *reachable* — that is a read, not a scan — so the flag asks for one; the
// allowlist exists for a loop that genuinely reports "no way out" some other way (a `throw` inside a
// callee, a generator's `return`), which today is none of them.
//
// Keys are `path#ordinal` (the block's index among its file's unconditional loops), so an inserted
// loop shifts the list and a reviewer re-reads it — the same discipline as the rule-12 census.

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import test from "node:test";
import { PORT_ROOTS } from "./port-roots.mjs";

const ROOT = new URL("../", import.meta.url);

const ROOTS = [...PORT_ROOTS, "apps/game", "packages/platform-node", "packages/platform-web"];

/** The unconditional-loop openers whose block body is matched below. */
const OPENER = /\bwhile\s*\(\s*(?:true|1)\s*\)\s*\{|\bfor\s*\(\s*;\s*;\s*\)\s*\{/g;

/** Where a loop can leave. */
const ESCAPE = /\b(break|return|throw)\b/;

/**
 * The unconditional loops that escape some way other than the three keywords, with their reason.
 * Empty today; a name that enters here needs a sentence a reviewer can check.
 */
const ALLOWED = new Map();

/** Drop comments, keeping strings and their braces intact. */
function stripComments(source) {
	let out = "";
	let quote = null;
	for (let i = 0; i < source.length; i++) {
		const ch = source[i];
		if (quote) {
			out += ch;
			if (ch === "\\") {
				out += source[i + 1] ?? "";
				i++;
			} else if (ch === quote) quote = null;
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

/** The `{ … }` block that starts at `start`, braces matched quote-aware. */
function blockAt(source, start) {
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
			if (depth === 0) return source.slice(start, i + 1);
		}
	}
	return source.slice(start);
}

/** Relative `.js` sources under the scanned roots (tests and build output excluded). */
function sources(dir) {
	const out = [];
	const walk = (relative) => {
		let entries;
		try {
			entries = readdirSync(new URL(relative, ROOT));
		} catch {
			return; // a root this checkout does not have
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

test("every unconditional loop has a way out (rule 21)", () => {
	const open = new Map();
	let seen = 0;
	for (const root of ROOTS) {
		for (const path of sources(root)) {
			const source = stripComments(readFileSync(new URL(path, ROOT), "utf8"));
			let ordinal = 0;
			OPENER.lastIndex = 0;
			let match = OPENER.exec(source);
			while (match) {
				const start = match.index + match[0].length - 1;
				const body = blockAt(source, start);
				seen++;
				if (!ESCAPE.test(body)) {
					open.set(`${path}#${ordinal}`, body.replace(/\s+/gu, " ").trim().slice(0, 100));
				}
				ordinal++;
				match = OPENER.exec(source);
			}
		}
	}
	// A scanner that stopped matching would make the assertion vacuous.
	assert.ok(seen >= 15, `the scanner found the port's unconditional loops (${seen})`);
	const unexpected = [...open].filter(([key]) => !ALLOWED.has(key));
	assert.deepEqual(
		unexpected,
		[],
		"an unconditional loop with no break/return/throw — give it a bound and cite it (rule 21), or add it to ALLOWED with its reason",
	);
	const stale = [...ALLOWED.keys()].filter((key) => !open.has(key));
	assert.deepEqual(
		stale,
		[],
		"an ALLOWED loop no longer matches — the loop gained an escape or moved",
	);
});
