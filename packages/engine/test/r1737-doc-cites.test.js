// r1737 (parity wave 13, S2-18): the `/** Name (File.cpp:NNN–MMM) */` doc-comments in
// core/Game.js, core/Map.js, core/Region.js and core/PathFinder.js must point at the
// definition they name. `check-oracle-cites` only proves the range exists; this test
// resolves Name → def via brace matching on the pinned oracle and fails on a miss.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { portFile } from "../../../scripts/port-roots.mjs";

const ROOT = new URL("../../..", import.meta.url).pathname;
const ORACLE = `${ROOT}_refs_/gemrb-master/gemrb`;
const FILES = ["core/Game.js", "core/Map.js", "core/Region.js", "core/PathFinder.js"];
const skip = !existsSync(ORACLE) && "the read-only GemRB oracle checkout is absent";

/** core/<Base>.cpp or plugins/<X>/<Base>.cpp. */
function oraclePath(base) {
	const direct = `${ORACLE}/core/${base}`;
	if (existsSync(direct)) return direct;
	for (const dir of readdirSync(`${ORACLE}/plugins`)) {
		const p = `${ORACLE}/plugins/${dir}/${base}`;
		if (existsSync(p)) return p;
	}
	return null;
}

/** Every signature-looking definition of `name`: {start, end}. */
function defs(lines, name) {
	const out = [];
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		if (!line.includes(`${name}(`)) continue;
		const trimmed = line.trim();
		if (/^(\/\/|\*|\/\*)/.test(trimmed)) continue;
		if (/\b(return|if|while|for|switch|else)\b/.test(trimmed)) continue;
		if (trimmed.includes("=")) continue;
		const scoped = new RegExp(`::${name}\\s*\\(`).test(line);
		const bare = new RegExp(`^[A-Za-z_][\\w:<>*&,\\s]*\\s${name}\\s*\\(`).test(trimmed);
		if (!scoped && !bare) continue;
		let depth = 0;
		let seen = false;
		let end = null;
		for (let j = i; j < lines.length && end === null; j++) {
			for (const ch of lines[j]) {
				if (ch === "{") {
					depth++;
					seen = true;
				} else if (ch === "}") {
					depth--;
					if (seen && depth === 0) {
						end = j + 1;
						break;
					}
				}
			}
			if (!seen && /;\s*$/.test(lines[j])) break;
		}
		if (end !== null) out.push({ start: i + 1, end });
	}
	return out;
}

test("core/Game.js, Map.js, Region.js and PathFinder.js doc-cites name the real definition", {
	skip,
}, () => {
	const cache = new Map();
	let claims = 0;
	const wrong = [];
	for (const rel of FILES) {
		const src = readFileSync(`${ROOT}${portFile(rel)}`, "utf8").split("\n");
		for (const [i, line] of src.entries()) {
			const m = line.match(
				/^\s*(?:\/\*\*|\/\/|\*)\s+([A-Za-z_][A-Za-z0-9_]*) \(([A-Za-z0-9_]+\.cpp):(\d+)(?:[–-](\d+))?/,
			);
			if (!m) continue;
			const name = m[1];
			if (!/[A-Z]/.test(name)) continue; // a prose word, not a symbol
			if (!cache.has(m[2])) {
				const p = oraclePath(m[2]);
				cache.set(m[2], p ? readFileSync(p, "utf8").split("\n") : null);
			}
			const lines = cache.get(m[2]);
			if (!lines) continue;
			const found = defs(lines, name);
			if (!found.length) continue; // family names / prose (struct, lowercase dump): not a def claim
			claims++;
			const citeStart = Number(m[3]);
			const citeEnd = m[4] ? Number(m[4]) : citeStart;
			const ok = found.some(
				(d) => Math.abs(d.start - citeStart) <= 1 || Math.abs(d.start - citeEnd) <= 1,
			);
			if (!ok) {
				wrong.push(
					`${rel}:${i + 1} ${name} cites ${m[2]}:${m[3]} but defines at ${found.map((d) => d.start).join("/")}`,
				);
			}
		}
	}
	assert.ok(claims >= 60, `the check must resolve a real corpus, resolved ${claims}`);
	assert.deepEqual(wrong, []);
});
