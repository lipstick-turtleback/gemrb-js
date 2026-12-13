// SPDX-License-Identifier: GPL-2.0-or-later
// Matrix described in audit-script-variables-2026-12-13.md.
import "../../../packages/engine/src/index.js";
import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../../../packages/engine/src/core/GameScript/ActionLinks.js";
import { triggerLinks } from "../../../packages/engine/src/core/GameScript/ScriptLinks.js";
import {
	variableActionLinks,
	variableTriggerLinks,
} from "../../../packages/engine/src/core/GameScript/VariableLinks.js";

const act = new Map([...actionLinksBatch, ...variableActionLinks]),
	trig = new Map([...triggerLinks, ...variableTriggerLinks]);

test("word operations agree with exact integer arithmetic and preserve trigger inputs", () => {
	let count = 0;
	const words = [0n, 1n, 10n, 12n, 30n, 31n, 32n, 33n, 2147483647n, 2147483648n, 4294967295n];
	for (const a of words)
		for (const b of words) {
			const u = (x) => Number(BigInt.asUintN(32, x));
			const s = (x) => Number(BigInt.asIntN(32, x));
			const op = { string0Parameter: "globala", string1Parameter: "localsb", int0Parameter: s(b) };
			let writes = [];
			const rt = {
				variables: {
					checkVariable: (_, k) => u(k === "globala" ? a : b),
					setVariable: (_, k, v) => writes.push([k, v >>> 0]),
				},
			};
			const run = (name, expected, target = "globala") => {
				writes = [];
				act.get(name)({}, op, rt);
				assert.deepEqual(writes, expected === null ? [] : [[target, u(expected)]], name);
				count++;
			};
			const predicate = (name, expected) => {
				writes = [];
				assert.equal(!!trig.get(name)({}, op, rt), !!expected, name);
				assert.deepEqual(writes, []);
				count++;
			};
			run("globalsetglobal", a, "localsb");
			run("globaladdglobal", a + b);
			run("globalsubglobal", a - b);
			run("globalmaxglobal", a < b ? b : null);
			run("globalminglobal", a > b ? b : null);
			run("globalandglobal", a && b ? 1n : 0n);
			run("globalorglobal", a || b ? 1n : 0n);
			run("bitclear", a & ~b);
			run("bitset", a | b);
			for (const suffix of ["", "global"]) {
				run(`globalshl${suffix}`, b > 31n ? 0n : a << b);
				run(`globalshr${suffix}`, b > 31n ? 0n : a >> b);
				run(`globalband${suffix}`, a & b);
				run(`globalbor${suffix}`, a | b);
				run(`globalxor${suffix}`, a ^ b);
			}
			predicate("bitcheck", a & b);
			predicate("bitcheckexact", (a & b) === b);
			predicate("xor", a ^ b);
			predicate("globalbandglobal", a & b);
			predicate("globalbandglobalexact", (a & b) === b);
			predicate("globalandglobal", a && b);
			predicate("globalorglobal", a || b);
			predicate("globalgtglobal", s(a) > s(b));
			predicate("globalltglobal", s(a) < s(b));
			predicate("globalsgt", a > b);
			predicate("globalslt", a < b);
			for (const mode of [-1, 0, 1, 2, 3, 4, 5]) {
				op.int1Parameter = mode;
				const result = [b, a & b, a | b, a ^ b, a & ~b][mode] ?? a;
				for (const name of ["bitglobal", "globalbitglobal"]) {
					run(name, result);
					predicate(name, result);
				}
			}
		}
	assert.equal(count, 7018);
});
