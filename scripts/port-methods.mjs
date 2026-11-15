// port-methods.mjs — method-level gap census for the faithful port.
//
// For each partial ledger file with a JS counterpart, extract the upstream
// C++ method names, match them against the implemented JS methods (PascalCase
// → camelCase), and report the concrete missing-method gap. This turns the
// LOC-weighted estimate into a countable method inventory and can emit
// NotImplementedError stubs for the missing methods.
//
// Usage:
//   node scripts/port-methods.mjs                 # census all partial files
//   node scripts/port-methods.mjs core/Map.cpp    # census one file (verbose)
//   node scripts/port-methods.mjs --json          # machine-readable census
//
// SPDX-License-Identifier: GPL-2.0-or-later

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const ORACLE = join(ROOT, "_blobs_/gemrb-master/gemrb");
const manifest = JSON.parse(readFileSync(join(ROOT, "port-manifest.json"), "utf8"));

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const only = args.find((a) => !a.startsWith("--"));

// PascalCase / acronym → camelCase used by the JS port (GetStat → getStat,
// GetHPPercent → getHPPercent, ApplyEffectCopy → applyEffectCopy).
function toCamel(name) {
	// lowercase a leading run of capitals only when followed by a lowercase
	// (GetStat → getStat) but keep acronym-heavy names (GetHP → getHP).
	const m = name.match(/^([A-Z]+)([A-Z][a-z].*)$/);
	if (m) return m[1].toLowerCase() + m[2];
	return name.charAt(0).toLowerCase() + name.slice(1);
}

// Extract upstream method names defined as Class::method( in a .cpp file.
function upstreamMethods(cppPath, className) {
	if (!existsSync(cppPath)) return [];
	const src = readFileSync(cppPath, "utf8");
	const names = new Set();
	const re = new RegExp(`\\b${className}::(~?\\w+)\\s*\\(`, "g");
	for (const m of src.matchAll(re)) names.add(m[1]);
	return [...names];
}

// Extract implemented method/function names from one or more JS modules
// (the ledger target may be compound: "A.js + B.js").
const JS_KEYWORDS = new Set([
	"if",
	"switch",
	"for",
	"while",
	"catch",
	"return",
	"function",
	"constructor",
]);
function jsMethods(target) {
	const names = new Set();
	for (const part of target.split("+").map((s) => s.trim())) {
		const jsPath = join(ROOT, part);
		if (!existsSync(jsPath)) continue;
		const src = readFileSync(jsPath, "utf8");
		// class methods (tab-indented), incl. async/get/set/static and #private
		// (private upstream methods ported as #name count as implemented)
		const methodRe = /^\t(?:async\s+|static\s+|get\s+|set\s+)?#?([A-Za-z_$][\w$]*)\s*\(/gm;
		for (const m of src.matchAll(methodRe)) if (!JS_KEYWORDS.has(m[1])) names.add(m[1]);
		// exported / top-level functions
		const fnRe = /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm;
		for (const m of src.matchAll(fnRe)) names.add(m[1]);
		// const arrow functions at module scope
		const arrowRe = /^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/gm;
		for (const m of src.matchAll(arrowRe)) names.add(m[1]);
	}
	return names;
}

// The primary class name for a source file (Actor.cpp → Actor, Map.cpp → Map).
function classNameFor(rel) {
	const base = rel
		.split("/")
		.pop()
		.replace(/\.cpp$/, "");
	return base;
}

// --- link-table census (Actions/Triggers/Objects → GameScript.cpp tables) ---
const LINK_TABLES = {
	"core/GameScript/Actions.cpp": "actionnames",
	"core/GameScript/Triggers.cpp": "triggernames",
	"core/GameScript/Objects.cpp": "objectnames",
};
function upstreamLinkNames(tableName) {
	const src = readFileSync(join(ORACLE, "core/GameScript/GameScript.cpp"), "utf8");
	const start = src.indexOf(
		`static const ${tableName === "actionnames" ? "ActionLink" : tableName === "triggernames" ? "TriggerLink" : "ObjectLink"} ${tableName}[]`,
	);
	if (start < 0) return [];
	const end = src.indexOf("};", start);
	const block = src.slice(start, end);
	const names = [];
	const re = /\{\s*"([a-z0-9_]+)"/g;
	for (const m of block.matchAll(re)) names.push(m[1]);
	return names;
}
function jsLinkNames() {
	const dir = join(ROOT, "packages/engine/src/core/GameScript");
	const names = new Set();
	for (const f of readdirSync(dir)) {
		if (!f.endsWith(".js")) continue;
		const src = readFileSync(join(dir, f), "utf8");
		// link entries are ["name", handler, flags]; the name may share the
		// bracket line or sit on the next line (multi-line formatting).
		const re = /\[\s*"([a-z0-9_]+)"/g;
		for (const m of src.matchAll(re)) names.add(m[1]);
	}
	return names;
}

const results = [];
for (const [rel, rec] of Object.entries(manifest.files)) {
	if (rec.status !== "partial") continue;
	if (rec.kind !== "port") continue;
	if (!rec.target) continue;
	if (only && rel !== only) continue;
	const cppPath = join(ORACLE, rel);
	let up;
	let js;
	let isLink = false;
	if (LINK_TABLES[rel]) {
		isLink = true;
		up = upstreamLinkNames(LINK_TABLES[rel]);
		js = jsLinkNames();
	} else {
		const className = classNameFor(rel);
		up = upstreamMethods(cppPath, className);
		if (!up.length) continue; // unsupported file shape
		js = jsMethods(rec.target);
	}
	const missing = [];
	const present = [];
	for (const name of up) {
		if (name.startsWith("~")) continue; // destructors
		const camel = isLink ? name : toCamel(name);
		if (js.has(camel) || js.has(name)) present.push(name);
		else missing.push(name);
	}
	const total = present.length + missing.length;
	results.push({
		rel,
		target: rec.target,
		loc: rec.loc,
		oldPercent: rec.portPercent,
		total,
		present: present.length,
		missing: missing.length,
		methodPercent: total ? Math.round((100 * present.length) / total) : 0,
		missingMethods: missing.sort(),
	});
}

results.sort((a, b) => b.missing - a.missing);

if (asJson) {
	console.log(JSON.stringify(results, null, 2));
} else {
	let totMissing = 0;
	let totMethods = 0;
	for (const r of results) {
		totMissing += r.missing;
		totMethods += r.total;
		if (only) {
			console.log(
				`\n${r.rel}  (${r.present}/${r.total} methods, ${r.methodPercent}%; was ${r.oldPercent}%)`,
			);
			console.log(`  missing (${r.missing}):`);
			for (const name of r.missingMethods) console.log(`    ${name}`);
		} else {
			console.log(
				`${String(r.methodPercent).padStart(3)}%  ${String(r.present).padStart(3)}/${String(r.total).padStart(3)}  missing=${String(r.missing).padStart(3)}  was=${String(r.oldPercent).padStart(3)}%  ${r.rel}`,
			);
		}
	}
	console.log(
		`\nTOTAL: ${totMethods - totMissing}/${totMethods} methods present, ${totMissing} missing across ${results.length} class-based partial files`,
	);
}
