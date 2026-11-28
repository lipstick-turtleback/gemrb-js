// SPDX-License-Identifier: GPL-2.0-or-later
// Annotated-literal audit (decisions r1325, lessons-learned 29).
//
// The engine often writes an upstream constant as a number with its name in a comment,
// e.g. `1 | 4 // SX_DIVIDE | SX_COMBAT` or `0x20 /* IE_INV_ITEM_DESTRUCTIBLE */`. This
// script compares every `NUMBER /* NAME */` and `NUMBER // NAME` pair in
// packages/engine/src with the `#define NAME value` and `NAME = value` entries of the
// local GemRB checkout (_blobs_/gemrb-master, read-only, never shipped), and reports
// every pair whose value no upstream definition of NAME has.
//
// Usage: node scripts/check-annotated-literals.mjs   (exit 1 on unreviewed mismatches)
// Skips with exit 0 when the GemRB checkout is absent.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const UPSTREAM = "_blobs_/gemrb-master/gemrb";
const ENGINE = "packages/engine/src";

// Reviewed false positives: the number is an expression operand or a different
// quantity than the named constant (file:line-independent, matched by line text).
const ALLOW = [
	/return -1; \/\/ GEM_ERROR/,
	/return -1; \/\/ STATE_ANTIMAGIC/,
	/return -1; \/\/ SS_ANTIMAGIC/,
	/fx\.Target = 2; \/\/ ST_CONTAINER, SELF→PRESET/,
	/return 0x7fffffff; \/\/ TARGET_DEAD/,
	/new Uint8Array\(80\); \/\/ IWD2/,
	/return 0; \/\/ STAT_CON_HP_REGEN/,
	/case 4 \/\* DAMAGE \*\//, // IE_ANI_DAMAGE stance, not damages.h
	/case 16 \/\* SLEEP \*\//, // IE_ANI_SLEEP stance
	/MAX_TRAVELING_DISTANCE \/ 10/,
	/\/\/ ACT_WEAPON1 \+ which/,
	/\/\/ MAX_ANIMS - 1/,
	/% 10\); \/\/ ACT_/,
];

function walk(dir, ext, out = []) {
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) walk(p, ext, out);
		else if (ext.some((e) => p.endsWith(e))) out.push(p);
	}
	return out;
}

function num(text) {
	let v = text.trim();
	const neg = v.startsWith("-");
	if (neg) v = v.slice(1);
	let n;
	if (/^0x/i.test(v)) n = Number.parseInt(v, 16);
	else if (v.length > 1 && v.startsWith("0")) n = Number.parseInt(v, 8);
	else n = Number.parseInt(v, 10);
	return neg ? -n : n;
}

if (!existsSync(UPSTREAM)) {
	console.log(`check-annotated-literals: ${UPSTREAM} not present, skipped`);
	process.exit(0);
}

const defs = new Map();
const add = (name, value) => {
	if (!defs.has(name)) defs.set(name, new Set());
	defs.get(name).add(value);
};
const defineRe =
	/^\s*#define\s+([A-Z][A-Z0-9_]+)\s+\(?\s*(-?(?:0x[0-9A-Fa-f]+|\d+))[uUlL]*\s*\)?\s*(?:\/\/.*)?$/gm;
const enumRe = /^\s*([A-Z][A-Z0-9_]+)\s*=\s*(-?(?:0x[0-9A-Fa-f]+|\d+))[uU]?\s*,?/gm;
for (const file of walk(UPSTREAM, [".h", ".cpp"])) {
	const text = readFileSync(file, "utf8");
	for (const m of text.matchAll(defineRe)) add(m[1], num(m[2]));
	for (const m of text.matchAll(enumRe)) add(m[1], num(m[2]));
}

const blockRe = /(?<![\w.])(0x[0-9A-Fa-f]+|\d+)\s*\/\*\s*([A-Z][A-Z0-9_]{3,})\s*\*\//g;
const lineRe = /(?<![\w.])(0x[0-9A-Fa-f]+|\d+)\)?;?\s*\/\/\s*([A-Z][A-Z0-9_]{3,})\b(?!\s*[|&(:])/g;
const problems = [];
for (const file of walk(ENGINE, [".js"])) {
	const lines = readFileSync(file, "utf8").split("\n");
	lines.forEach((line, i) => {
		if (ALLOW.some((re) => re.test(line))) return;
		for (const re of [blockRe, lineRe]) {
			for (const m of line.matchAll(re)) {
				const known = defs.get(m[2]);
				if (!known || known.has(num(m[1]))) continue;
				problems.push(
					`${file}:${i + 1}: ${m[1]} labelled ${m[2]}, upstream ${[...known].join("/")}: ${line.trim().slice(0, 100)}`,
				);
			}
		}
	});
}

if (problems.length) {
	console.log(problems.join("\n"));
	console.log(`check-annotated-literals: ${problems.length} mismatch(es)`);
	process.exit(1);
}
console.log("check-annotated-literals: no mismatches");
