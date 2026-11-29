// SPDX-License-Identifier: GPL-2.0-or-later
// Unsupplied-service report (decisions r1326, lessons-learned 30).
//
// Engine modules reach injected seams as `services.name`. A name that no engine, host or
// platform file ever defines (as an object key, assignment or getter) is read as undefined,
// and `?.`/`??` hide it: a soundset check that never matches, an icon that never clears.
// This lists every such read, grouped by name. Heuristic and report-only; triage each name
// against upstream (usually a constant or a core-> global) and record the outcome.
//
// Usage: node scripts/report-unsupplied-services.mjs

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const walk = (d, o = []) => {
	for (const n of readdirSync(d)) {
		const p = join(d, n);
		if (statSync(p).isDirectory()) walk(p, o);
		else if (p.endsWith(".js")) o.push(p);
	}
	return o;
};
const files = [
	...walk("packages/engine/src"),
	...walk("apps/game").filter((f) => !f.includes("/dist/")),
	...walk("packages/platform-web/src"),
];
const all = files.map((f) => readFileSync(f, "utf8")).join("\n");
// keys that appear anywhere as an object key or assignment: `name:`, `name(`, `.name =`, `get name(`
const defined = new Set();
for (const m of all.matchAll(/(?:^|[{,\s])([A-Za-z_$][\w$]*)\s*[:(]/gm)) defined.add(m[1]);
for (const m of all.matchAll(/\.([A-Za-z_$][\w$]*)\s*(?:\?\?)?=(?!=)/g)) defined.add(m[1]);
for (const m of all.matchAll(/\b(?:get|set)\s+([A-Za-z_$][\w$]*)\s*\(/g)) defined.add(m[1]);
// shorthand properties in object literals ({ a, b }) — e.g. table loaders merged by Object.assign
for (const m of all.matchAll(/[{,]\s*([A-Za-z_$][\w$]*)\s*(?=[,}])/g)) defined.add(m[1]);
const reads = new Map();
for (const f of walk("packages/engine/src")) {
	const t = readFileSync(f, "utf8").split("\n");
	t.forEach((line, i) => {
		for (const m of line.matchAll(/\bservices\??\.([A-Za-z_$][\w$]*)/g)) {
			if (!defined.has(m[1])) {
				if (!reads.has(m[1])) reads.set(m[1], []);
				reads.get(m[1]).push(`${f}:${i + 1}`);
			}
		}
	});
}
console.log(reads.size);
for (const [k, v] of [...reads].sort()) console.log(k, v.length, v.slice(0, 2).join(" "));
