// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Support for the wave-18 cite pins (AGENTS.md rule 1 + rule 10).
 *
 * A ported comment's cite is the port's own claim about upstream: `tolower (CString.h:51–54)`
 * says the declaration begins on CString.h line 51. The rules that can break, and that these
 * pins check, are the three a reader depends on:
 *
 *   1. the cited START line is the declaration the cite names (not the comment above it, not a
 *      constructor that shares a type's name, not a blank line);
 *   2. the cited range ENDS on that declaration's last line (a span that runs into the next
 *      function names two things);
 *   3. the port still carries the exact cite text, so a later renumbering cannot silently
 *      detach the pin from the code.
 *
 * The oracle checkout (`_refs_/gemrb-master`) is local-only and never shipped, so every test
 * built on this helper skips without it — the same rule r1719/r1758's cite tests follow. The
 * pins deliberately re-derive the numbers from the oracle rather than trusting the audit report;
 * where the report and the oracle disagree the oracle wins and the test carries the oracle's.
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { portFile } from "../../../../scripts/port-roots.mjs";

const REPO = join(import.meta.dirname, "..", "..", "..", "..");
export const ORACLE_ROOT = join(REPO, "_refs_/gemrb-master/gemrb");
export const hasOracle = existsSync(join(ORACLE_ROOT, "core/AreaAnimation.cpp"));

const oracleCache = new Map();
const portCache = new Map();

/** @param {string} rel path under the oracle's `gemrb/` dir, e.g. `core/Strings/CString.h` */
export function oracleLines(rel) {
	if (!oracleCache.has(rel)) {
		const path = join(ORACLE_ROOT, rel);
		assert.ok(existsSync(path), `the oracle has no ${rel}`);
		oracleCache.set(rel, readFileSync(path, "utf8").split("\n"));
	}
	return oracleCache.get(rel);
}

/** @returns {string} the 1-based `n`th line of an oracle file ("" when out of range). */
export function oracleLine(rel, n) {
	return oracleLines(rel)[n - 1] ?? "";
}

/**
 * @param {string} rel a path of the port such as `core/Map.js`, or a repo-relative one when it starts
 *   with `packages/` or `apps/` (the hosts carry cites too: `platform-web/src/video.js`)
 */
export function portText(rel) {
	if (!portCache.has(rel)) {
		const path = /^(packages|apps)\//.test(rel) ? join(REPO, rel) : join(REPO, portFile(rel));
		portCache.set(rel, readFileSync(path, "utf8"));
	}
	return portCache.get(rel);
}

/**
 * The cite text a ported comment must carry: `Name (File.h:a–b)`, `Name (File.h:a)`, or a
 * grouped `Name (File.cpp:a–b, c–d)` for two overloads of the one name.
 *
 * @param {string} name the cite's name slot
 * @param {string} file the oracle file's bare name, as the port writes it
 * @param {number[][]} ranges `[start, end]` pairs (`[n]` and `[n, n]` both mean a single line)
 */
export function citeText(name, file, ranges) {
	const [first, ...rest] = ranges.map(([start, end]) =>
		end === undefined || end === start ? `${start}` : `${start}–${end}`,
	);
	return `${name} (${file}:${first}${rest.map((range) => `, ${range}`).join("")})`;
}

/**
 * Check one repaired cite against the oracle and against the port.
 *
 * @param {object} cite
 * @param {string} cite.row the audit row it belongs to (for the failure message)
 * @param {string} cite.port the port file, relative to `packages/engine/src`
 * @param {string} cite.name the name slot the cite names
 * @param {string} cite.oracle the oracle file, relative to the oracle's `gemrb/` dir
 * @param {number[][]} cite.ranges the cited `[start, end]` pairs
 * @param {string[]} cite.needles the declaration text that must START each range
 * @param {string} [cite.tail] what the range's last cited line must be (`}`, `};`; default `}`)
 * @param {string} [cite.text] the exact text the port carries, when it is not `Name (File:a–b)`
 *   (a trailing bare `// <file>:<line>` on a constant has no name slot to build from)
 * @returns {string} the cite text, for a test that wants to report it
 */
export function assertCiteOnDeclaration(cite) {
	const { row, port, name, oracle, ranges, needles, tail = "}" } = cite;
	assert.equal(needles.length, ranges.length, `${row}: one needle per range`);
	const file = oracle.split("/").pop();
	const text = cite.text ?? citeText(name, file, ranges);
	ranges.forEach(([start, end], i) => {
		const line = oracleLine(oracle, start);
		assert.ok(
			line.includes(needles[i]),
			`${row}: ${oracle}:${start} should start «${needles[i]}», got: ${line.trim()}`,
		);
		if (end === undefined || end === start) return;
		const last = oracleLine(oracle, end).trim();
		assert.equal(last, tail, `${row}: ${oracle}:${end} should end the declaration with «${tail}»`);
	});
	assert.ok(portText(port).includes(text), `${row}: ${port} should carry «${text}»`);
	return text;
}
