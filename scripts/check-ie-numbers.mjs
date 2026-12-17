#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Integer-law gate (AGENTS.md rules 1, 11, 21).
//
// Three audits (`audit-signed-unsigned-2026-12-15.md` and
// `audit-integer-law-2026-12-15.md`) found the same two shapes behind every
// signed/unsigned defect the port has had:
//
//   1. a *stat* written outside its one home, so a value C++ would wrap (a downed
//      actor's HP, a negative luck/save) reached a consumer as a plain negative JS
//      number instead of the `ieDword` bit pattern — SIGN-5 and the four sites it
//      hid, plus the ATTR-1 pair (`HandleFxBonus(int mod)`) on the read side;
//   2. a *compound field* hand-rolled out of two scalar reads instead of the
//      shared `readPoint`/`readSize`/`readRegion`, so the two halves' signs were
//      chosen per site — SIGN-1…4 (an ARE bbox corner read signed, a PRO
//      tileCoord read unsigned).
//
// Both are mechanically visible, so they get a gate:
//
//   stat-writes:  `BaseStats[...] =` / `Modified[...] =` (including compound
//                 assignment) is allowed only in the stat owner files below; every
//                 other file may not exceed the count it has today
//                 (`STAT_WRITE_RATCHET`). New writes go through `setStat`/
//                 `setBase`/`newStat`/`newBase`, which clamp/wrap in `clampStat`,
//                 or through a named helper in `Actor`.
//   point-pairs:  `{ x: <reader>(), y: <reader>() }` in `plugins/**` may not grow
//                 past today's count (`POINT_PAIR_RATCHET`); new pairs use
//                 `readPoint()`/`readSize()`/`readRegion()`, whose signedness is
//                 the DataStream contract (DataStream.cpp:76–108).
//   products:     a stat/EFF-parameter product followed by a division must carry the
//                 narrowing C++ writes there — `Math.imul(a, b)` for an `int`/`ieDword`
//                 product, `>>> 0` for an unsigned one. Round 33 measured eight sites
//                 that multiplied in float (`audit-round33-stat-products-2026-12-16.md`:
//                 68 of 148 probe points diverged; 148/148 after the fix), so the ratchet
//                 is zero (`STAT_PRODUCT_RATCHET`, empty today).
//
// The storage law itself (stats are a `Uint32Array`, ie_types.js `statArray`) is
// what makes consumer comparisons correct without policing them: after it, a
// `getStat(...) <= 0` is C++'s unsigned test for free, and a `(signed)` site says
// so with `signedStat`.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "packages/engine/src");

/** The stat owner: `Actor`'s primitives and `CombatInfo`'s AC/THAC0 mirrors. */
const STAT_WRITE_HOMES = new Set([
	"packages/engine/src/core/Scriptable/Actor.js",
	"packages/engine/src/core/Scriptable/CombatInfo.js",
]);

/**
 * Files that write a stat directly today, with the count each may keep. Every one
 * is a C++ write of a computed value into `BaseStats`/`Modified`; they are listed
 * so a new site cannot slip in silently. Lower a number by moving the write into a
 * setter; never raise one.
 */
const STAT_WRITE_RATCHET = new Map([
	["packages/engine/src/core/EffectQueue.js", 1],
	["packages/engine/src/core/GameScript/GSUtils.js", 1],
	["packages/engine/src/core/Inventory.js", 1],
	["packages/engine/src/core/Scriptable/Scriptable.js", 2],
	["packages/engine/src/plugins/AREImporter/AREImporter.js", 1],
	["packages/engine/src/plugins/FXOpcodes/handlers.js", 3],
]);

/**
 * A stat/EFF-parameter product followed by a division still written in float, per file. Empty:
 * round 33 fixed the last eight (SP33-1…4) and the shape must not come back. An entry here is a
 * promise that the exact product is the port's law; there is none today.
 */
const STAT_PRODUCT_RATCHET = new Map();

/** `{ x: <reader>(), y: <reader>() }` pairs per importer file, as of this round. */
const POINT_PAIR_RATCHET = new Map([
	["packages/engine/src/plugins/AREImporter/AREFormat.js", 24],
	["packages/engine/src/plugins/GAMImporter/GAMImporter.js", 1],
	["packages/engine/src/plugins/WEDImporter/WEDImporter.js", 3],
]);

const STAT_WRITE = /(?:\b\w+\.)?(?:BaseStats|Modified)\s*\[[^\]]*\]\s*(?:[+\-*/|&^]=|=(?!=))/;
const POINT_PAIR = /\{\s*x:\s*[\w.]*read(?:Byte|Word|Dword)(?:Signed)?\(\)\s*,\s*y:/;
// an integer read on a line that both multiplies and divides, with no `Math.imul`/`>>> 0` there:
// the read may sit on either side of the `*` (`(OrientdX[face] * this.Modified[IE_MOVEMENTRATE]) / 20`)
const INTEGER_READ =
	/(?:Parameter[12]|IsVariable|getStat\(|getBase\(|getSafeStat\(|getBaseStat\(|BaseStats\[|Modified\[)/;
// the division must follow the multiplication (`a * b / c`), not sit before it (`a / 3) * 5`)
const PRODUCT_DIVIDED = /\*[^;]*\/\s*\d/;
const PRODUCT_WRAP = /imul|>>>\s*0/;

/**
 * What one source line is, per the three audits. A comment describing the write is not a write,
 * so comment lines are all-false. Exported so the gate's law can be pinned without spawning it.
 * @param {string} line
 * @returns {{stat: boolean, pair: boolean, product: boolean}}
 */
export function classifyLine(line) {
	if (line.trimStart().startsWith("//") || line.trimStart().startsWith("*")) {
		return { stat: false, pair: false, product: false };
	}
	return {
		stat: STAT_WRITE.test(line),
		pair: POINT_PAIR.test(line),
		product: INTEGER_READ.test(line) && PRODUCT_DIVIDED.test(line) && !PRODUCT_WRAP.test(line),
	};
}

/** Every .js under packages/engine/src, repo-relative and posix-separated. */
function sourceFiles(dir = SRC, out = []) {
	for (const entry of readdirSync(dir)) {
		const path = join(dir, entry);
		if (statSync(path).isDirectory()) sourceFiles(path, out);
		else if (entry.endsWith(".js")) out.push(path);
	}
	return out;
}

/**
 * @returns {{statWrites: Map<string, number>, pointPairs: Map<string, number>, statProducts: Map<string, number>}}
 */
export function measure(files) {
	const statWrites = new Map();
	const pointPairs = new Map();
	const statProducts = new Map();
	for (const abs of files) {
		const rel = relative(ROOT, abs).split("\\").join("/");
		const lines = readFileSync(abs, "utf8").split("\n");
		let stats = 0;
		let pairs = 0;
		let products = 0;
		for (const line of lines) {
			const kinds = classifyLine(line);
			if (kinds.stat) stats++;
			if (kinds.pair) pairs++;
			if (kinds.product) products++;
		}
		if (stats && !STAT_WRITE_HOMES.has(rel)) statWrites.set(rel, stats);
		if (pairs) pointPairs.set(rel, pairs);
		if (products) statProducts.set(rel, products);
	}
	return { statWrites, pointPairs, statProducts };
}

/**
 * The gate's law, so it can be pinned without spawning the script: no home-file
 * write, no file over its ratchet, and no file that was not in the ratchet.
 * @param {{statWrites: Map<string, number>, pointPairs: Map<string, number>, statProducts?: Map<string, number>}} measured
 * @param {{STAT_WRITE_RATCHET?: Map<string, number>, POINT_PAIR_RATCHET?: Map<string, number>, STAT_PRODUCT_RATCHET?: Map<string, number>}} [ratchets]
 * @returns {string[]} one message per violation
 */
export function violations(measured, ratchets = {}) {
	const errors = [];
	const HINT = {
		"raw stat write(s)": "move it into a setter (clampStat owns the wrap)",
		"hand-rolled point/size read(s)":
			"use readPoint/readSize/readRegion (their signs are the DataStream contract)",
		"unwrapped integer product(s)":
			"write the narrowing C++ writes: Math.imul(a, b) for an int/ieDword product, (…) >>> 0 for an unsigned one (integer-law.md)",
	};
	const check = (map, ratchet, what) => {
		for (const [file, count] of map) {
			const allowed = ratchet.get(file) ?? 0;
			if (count > allowed) {
				errors.push(`${file}: ${count} ${what}, ${allowed} allowed — ${HINT[what]}`);
			}
		}
		// a file below its ratchet is the goal, not a failure: fix sites and lower the number
	};
	check(
		measured.statWrites,
		ratchets.STAT_WRITE_RATCHET ?? STAT_WRITE_RATCHET,
		"raw stat write(s)",
	);
	check(
		measured.pointPairs,
		ratchets.POINT_PAIR_RATCHET ?? POINT_PAIR_RATCHET,
		"hand-rolled point/size read(s)",
	);
	check(
		measured.statProducts ?? new Map(),
		ratchets.STAT_PRODUCT_RATCHET ?? STAT_PRODUCT_RATCHET,
		"unwrapped integer product(s)",
	);
	return errors;
}

if (import.meta.url === `file://${process.argv[1]}`) {
	const measured = measure(sourceFiles());
	const errors = violations(measured);
	const writes = [...measured.statWrites.values()].reduce((a, b) => a + b, 0);
	const pairs = [...measured.pointPairs.values()].reduce((a, b) => a + b, 0);
	const products = [...measured.statProducts.values()].reduce((a, b) => a + b, 0);
	console.log(
		`check-ie-numbers: ${writes} stat write(s) outside the ${STAT_WRITE_HOMES.size} owner file(s), ` +
			`${pairs} hand-rolled point/size read(s) in plugins, ` +
			`${products} unwrapped integer product(s) — all within their ratchets`,
	);
	for (const error of errors) console.error(`check-ie-numbers: ${error}`);
	if (errors.length) process.exit(1);
}
