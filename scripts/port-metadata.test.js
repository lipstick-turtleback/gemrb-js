// Pins for the port ledger's truthfulness (AGENTS.md rule 7 + rule 18; wave-7 audit
// "port-status truthfulness" row, wave-7 #19, fixed r1642):
//  - every ledger `target`/`splitTargets` path that lives in this repo must exist
//    (a stale target used to be printed as "—" while the file still claimed 100%);
//  - a module that is nothing but the generated header must NOT claim a percentage — its
//    `// Readiness:` line says `moved to <module>`, `no body (…)`, or the honest
//    `replaced`/`seam` (a JS idiom or a host boundary needs no body);
//  - every module under core/GameScript is either a manifest target or a split target, so
//    the report's file list covers the real code (wave-7 #19: ten modules had no row);
//  - every engine module states where it comes from: the generated block, a hand-written
//    `// GemRB port: <source>` / `// Upstream: <source>` line, or `// Port addition:` when it
//    has no upstream counterpart (L-8, remeasured r1646: a C++-shaped ledger key never
//    matches a `GUIScripts/*.js` module, so provenance is what has to be enforced).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { loadManifest, ROOT } from "./manifest-io.mjs";

const manifest = loadManifest();
const ENGINE = "packages/engine/src";

/** Strip the generated metadata block plus every comment/blank line → the code itself. */
function codeBody(text) {
	return text
		.replace(
			/^\/\/ GemRB port metadata \(generated\)\n[\s\S]*?^\/\/ End GemRB port metadata\n/mu,
			"",
		)
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith("//"))
		.join("");
}

function walkJs(dir, acc = []) {
	for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
		const path = `${dir}/${entry.name}`;
		if (entry.isDirectory()) walkJs(path, acc);
		else if (entry.name.endsWith(".js")) acc.push(path);
	}
	return acc;
}

test("every ledger target inside this repo points at a file that exists", () => {
	const stale = [];
	for (const [source, rec] of Object.entries(manifest.files)) {
		const target = rec.target;
		if (!target?.startsWith("packages/")) continue;
		if (!existsSync(join(ROOT, target))) stale.push(`${source} → ${target}`);
	}
	assert.deepEqual(stale, [], "ledger targets must resolve (fix the path, not the report)");
});

test("every splitTargets counterpart exists", () => {
	for (const [target, ref] of Object.entries(manifest.splitTargets ?? {})) {
		assert.ok(existsSync(join(ROOT, target)), `${target} is listed but missing`);
		assert.ok(
			Array.isArray(ref.sources) && ref.sources.length > 0,
			`${target} must name the upstream source(s) it implements`,
		);
		for (const source of ref.sources)
			assert.ok(manifest.files[source], `${target} cites an unledgered source: ${source}`);
	}
});

test("a header-only module never claims a port percentage", () => {
	const lying = [];
	for (const path of walkJs(ENGINE)) {
		const text = readFileSync(join(ROOT, path), "utf8");
		const block =
			/^\/\/ GemRB port metadata \(generated\)\n[\s\S]*?^\/\/ End GemRB port metadata\n/mu.exec(
				text,
			);
		if (!block) continue;
		if (codeBody(text) !== "") continue; // real code: the percentage is about this file
		const readiness = /^\/\/ Readiness: (.*)$/mu.exec(block[0])?.[1] ?? "";
		const honest =
			readiness === "replaced" ||
			readiness === "seam" ||
			readiness.startsWith("moved to ") ||
			readiness.startsWith("no body");
		if (!honest) lying.push(`${path}: ${readiness}`);
	}
	assert.deepEqual(
		lying,
		[],
		"body-less modules must say `moved to <module>` / `no body` (run npm run port:files)",
	);
});

test("core/GameScript modules are all tracked by the ledger", () => {
	const splitTargets = new Set(Object.keys(manifest.splitTargets ?? {}));
	const targets = new Set(
		Object.values(manifest.files)
			.map((rec) => rec.target)
			.filter(Boolean),
	);
	// the generator's own counterpart rule: `<source minus .cpp/.h>.js` is a mirror
	for (const source of Object.keys(manifest.files))
		targets.add(`${ENGINE}/${source.replace(/\.(cpp|h)$/u, "")}.js`);
	const untracked = readdirSync(join(ROOT, ENGINE, "core/GameScript"))
		.filter((name) => name.endsWith(".js"))
		.map((name) => `${ENGINE}/core/GameScript/${name}`)
		.filter((path) => !splitTargets.has(path) && !targets.has(path));
	assert.deepEqual(untracked, [], "add a splitTargets row (or a ledger target) for each module");
});

test("every engine module states its upstream provenance", () => {
	const splitTargets = new Set(Object.keys(manifest.splitTargets ?? {}));
	const targets = new Set(
		Object.values(manifest.files)
			.map((rec) => rec.target)
			.filter(Boolean),
	);
	for (const source of Object.keys(manifest.files))
		targets.add(`${ENGINE}/${source.replace(/\.(cpp|h)$/u, "")}.js`);
	const undeclared = [];
	for (const path of walkJs(ENGINE)) {
		const text = readFileSync(join(ROOT, path), "utf8");
		if (text.includes("// GemRB port metadata (generated)")) continue;
		const head = text.split("\n").slice(0, 20).join("\n");
		const declared = /^\/\/ (GemRB port|Upstream|Port addition):/mu.test(head);
		if (!declared && !splitTargets.has(path) && !targets.has(path)) undeclared.push(path);
	}
	assert.deepEqual(
		undeclared,
		[],
		"add a `// GemRB port: <upstream>` / `// Port addition:` header line (L-8)",
	);
});

// r2208 (R20-CO-02, R20-CO-03) — the generated status page's two headline numbers must be true:
// the round it reports, and the severity buckets of its open-findings line. Both were wrong on the
// tree that carried wave 19: the header said "Round 2177" while HEAD was r2207, and the line read
// "7 open rows (0 P0 · 0 P1 · 0 P2 · 3 P3)" because four ledger rows carry severity prose the
// bucket loop did not understand.

/** The generated page's headline open-findings line. */
function openFindingsLine() {
	const text = readFileSync(join(ROOT, "docs/engine/port-status.md"), "utf8");
	const match = text.match(/Open verification findings:\*\* \*\*(\d+) rows\*\* \(([^)]*)\)/u);
	assert.ok(match, "the generated page carries the open-findings line");
	return { total: Number(match[1]), buckets: match[2] };
}

/** Sum the `N Pn` / `N other` buckets of that line. */
function bucketSum(line) {
	return [...line.buckets.matchAll(/(\d+) [A-Za-z0-9]+/gu)].reduce(
		(sum, m) => sum + Number(m[1]),
		0,
	);
}

test("the open-findings line's severity buckets sum to its row count", () => {
	const { total, buckets } = openFindingsLine();
	assert.equal(
		bucketSum({ buckets }),
		total,
		`buckets (${buckets}) must sum to the ${total} open rows — an off-vocabulary severity lands in 'other'`,
	);
});

test("the status page reports the newest round the decision log names", () => {
	const decisions = readFileSync(join(ROOT, "docs/engine/decisions.md"), "utf8");
	let newest = 0;
	for (const m of decisions.matchAll(/\br(\d{3,5})\b/gu)) newest = Math.max(newest, Number(m[1]));
	const text = readFileSync(join(ROOT, "docs/engine/port-status.md"), "utf8");
	const reported = Number(text.match(/^Round \*\*(\d+)\*\*/mu)?.[1]);
	assert.ok(reported >= newest, `page says round ${reported}, the decision log reaches ${newest}`);
});

// r2209 — the manifest's hand-kept `meta.round` is the *fallback* the status page uses when the
// decision log cannot be read (`port-status.mjs`'s `latestRound`). It had drifted thirty rounds
// (2177 while HEAD was r2207), so a reader that lost the log would be told a round nobody worked
// in — the R20-CO-02 failure one layer down. The gate keeps the two in step instead of trusting
// whoever last edited the JSON.
test("the manifest's fallback round is not behind the decision log", () => {
	const manifest = JSON.parse(readFileSync(join(ROOT, "port-manifest.json"), "utf8"));
	const fallback = Number(manifest.meta?.round ?? 0);
	const decisions = readFileSync(join(ROOT, "docs/engine/decisions.md"), "utf8");
	let newest = 0;
	for (const m of decisions.matchAll(/\br(\d{3,5})\b/gu)) newest = Math.max(newest, Number(m[1]));
	assert.ok(
		fallback >= newest,
		`port-manifest.json meta.round is ${fallback} but the decision log reaches r${newest}`,
	);
});
