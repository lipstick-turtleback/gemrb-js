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
//   node scripts/port-methods.mjs --audit         # every relocated/folded/missing name
//   node scripts/port-methods.mjs --json          # machine-readable census
//
// SPDX-License-Identifier: GPL-2.0-or-later

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadManifest } from "./manifest-io.mjs";
import {
	ALIASES,
	classNameFor,
	FOLDED,
	hasConstructor,
	ORACLE,
	ROOT,
	resolveElsewhere,
	toCamel,
} from "./port-resolve.mjs";

const manifest = loadManifest();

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
		// static data members (C++ `static const PixelFormat pixelFormat;` →
		// JS `static pixelFormat = makePixelFormat()`)
		const staticFieldRe = /^\tstatic\s+#?([A-Za-z_$][\w$]*)\s*=/gm;
		for (const m of src.matchAll(staticFieldRe)) names.add(m[1]);
		// const arrow functions at module scope
		const arrowRe = /^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/gm;
		for (const m of src.matchAll(arrowRe)) names.add(m[1]);
	}
	return names;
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

/**
 * Method-level census over the ledger's class-based partial files.
 * Exported so the generated report can render the same numbers (r1928, LB-1):
 * the presence column is a measurement, the ledger's `portPercent` stays the
 * hand assessment of body fidelity.
 * @param {{ only?: string|null }} [opts]
 * @returns {object[]} one record per measured file
 */
export function censusMethods({ only = null } = {}) {
	const results = [];
	for (const [rel, rec] of Object.entries(manifest.files)) {
		// The population is explicit, not status-derived (LB-4): a file that finishes
		// its re-baseline moves to `ported` and would otherwise vanish from both this
		// census and the report's measured column, shrinking the evidence as the port
		// improves. `methodsCensus` pins the twenty class-based files; new ones are
		// added deliberately, with their pinning test.
		if (rec.methodsCensus !== true) continue;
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
		const relocated = [];
		const folded = [];
		const className = classNameFor(rel);
		for (const name of up) {
			if (name.startsWith("~")) continue; // destructors
			const camel = isLink ? name : (ALIASES[name] ?? toCamel(name));
			// C++ constructors (Class::Class) are JS `constructor`s; jsMethods drops the
			// keyword on purpose, so the target sources are tested directly.
			const keys = name === className ? ["constructor"] : [camel, name];
			if (name === className && hasConstructor(rec.target)) present.push(name);
			else if (keys.some((k) => js.has(k))) present.push(name);
			else if (FOLDED[`${rel}:${name}`]) folded.push({ name, where: FOLDED[`${rel}:${name}`] });
			else if (name === className)
				missing.push(name); // no constructor at all is a real gap
			else {
				const elsewhere = resolveElsewhere(camel, rec.target);
				if (elsewhere.length) relocated.push({ name, files: elsewhere });
				else missing.push(name);
			}
		}
		const total = present.length + relocated.length + folded.length + missing.length;
		results.push({
			rel,
			target: rec.target,
			loc: rec.loc,
			oldPercent: rec.portPercent,
			total,
			present: present.length + relocated.length + folded.length,
			inTarget: present.length,
			relocated: relocated.length,
			folded: folded.length,
			missing: missing.length,
			methodPercent: total
				? Math.round((100 * (present.length + relocated.length + folded.length)) / total)
				: 0,
			missingMethods: missing.sort(),
			relocatedMethods: relocated.sort((a, b) => a.name.localeCompare(b.name)),
			foldedMethods: folded.sort((a, b) => a.name.localeCompare(b.name)),
		});
	}

	results.sort((a, b) => b.missing - a.missing);
	return results;
}

/**
 * Oracle translation units that declare at least one `Class::method(` definition — the
 * population a class-method census *could* cover. CO-2: the quoted ratio has to carry this
 * number, because the census measures the ledger's opted-in records only.
 * @returns {number|null} null when the oracle checkout is absent (rule 2: local-only sources)
 */
export function oracleTusWithClassMethods() {
	if (!existsSync(ORACLE)) return null;
	const walk = (dir, out = []) => {
		if (!existsSync(dir)) return out;
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) walk(path, out);
			else if (entry.name.endsWith(".cpp")) out.push(path);
		}
		return out;
	};
	let tus = 0;
	for (const cpp of [...walk(join(ORACLE, "core")), ...walk(join(ORACLE, "plugins"))]) {
		if (/\b([A-Z][\w]*)::(~?[A-Za-z_][\w]*)\s*\(/.test(readFileSync(cpp, "utf8"))) tus++;
	}
	return tus;
}

/**
 * What the census measures and what it does not (CO-2). `censusMethods()` scans the ledger
 * records that opt in with `methodsCensus: true` **and** carry `kind: "port"`, which is how
 * "1 259/1 259 methods, 0 missing" came to be quoted without its denominator: 472 of the 492
 * ledger records, and 157 of the 177 oracle TUs that declare class methods, sit outside it.
 * A record that opts in but is skipped here is a defect in the ledger and is listed.
 * @param {object[]} [rows] the census rows (`censusMethods()`'s result)
 * @returns {{ records: number, optedIn: number, measured: number, skipped: object[],
 *   outsideByKind: Record<string, number>, oracleTus: number|null, methods: number, missing: number }}
 */
export function censusCoverage(rows = censusMethods()) {
	const measured = new Set(rows.map((r) => r.rel));
	const skipped = [];
	const outsideByKind = {};
	let records = 0;
	let optedIn = 0;
	for (const [rel, rec] of Object.entries(manifest.files)) {
		records++;
		if (rec.methodsCensus !== true) {
			outsideByKind[rec.kind] = (outsideByKind[rec.kind] ?? 0) + 1;
			continue;
		}
		optedIn++;
		if (measured.has(rel)) continue;
		const reason =
			rec.kind !== "port"
				? `kind "${rec.kind}"`
				: !rec.target
					? "no target file"
					: "unsupported file shape (no Class::method definitions)";
		skipped.push({ rel, kind: rec.kind, reason });
	}
	return {
		records,
		optedIn,
		measured: rows.length,
		skipped,
		outsideByKind,
		oracleTus: oracleTusWithClassMethods(),
		methods: rows.reduce((sum, r) => sum + r.total, 0),
		missing: rows.reduce((sum, r) => sum + r.missing, 0),
	};
}

/**
 * The counted line the ratio must be quoted with (CO-2).
 * @param {ReturnType<typeof censusCoverage>} coverage
 */
export function formatCoverage(coverage) {
	const outside = Object.entries(coverage.outsideByKind)
		.sort((a, b) => b[1] - a[1])
		.map(([kind, count]) => `${kind} ${count}`)
		.join(", ");
	const tus =
		coverage.oracleTus === null
			? "oracle not available, TU denominator unknown"
			: `${coverage.measured} of ${coverage.oracleTus} oracle TUs that declare class methods are measured`;
	return (
		`CENSUS: ${coverage.methods - coverage.missing}/${coverage.methods} method names, ${coverage.missing} missing ` +
		`across ${coverage.measured} ledger files — the census covers ${coverage.optedIn} of ${coverage.records} ` +
		`ledger records (outside: ${outside}); ${tus}. ` +
		`Skipped opted-in records: ${coverage.skipped.length}`
	);
}

function main() {
	const args = process.argv.slice(2);
	const asJson = args.includes("--json");
	const only = args.find((a) => !a.startsWith("--")) ?? null;
	const audit = args.includes("--audit");
	const results = censusMethods({ only });
	const coverage = censusCoverage(results);

	// CO-2: the ratio is quoted as "1 259/1 259, 0 missing", which is only true of the measured
	// population. The counted line travels with the human output; `--json` keeps its array shape
	// for the callers that already parse it.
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
				if (r.relocatedMethods.length) {
					console.log(`  ported in another module (${r.relocated}):`);
					for (const m of r.relocatedMethods) console.log(`    ${m.name} → ${m.files.join(", ")}`);
				}
				if (r.foldedMethods.length) {
					console.log(`  folded into a merged port (${r.folded}):`);
					for (const m of r.foldedMethods) console.log(`    ${m.name}: ${m.where}`);
				}
			} else if (audit) {
				if (!r.missing && !r.relocated && !r.folded) continue;
				console.log(`${r.rel}  (${r.present}/${r.total})`);
				for (const name of r.missingMethods) console.log(`  MISSING     ${name}`);
				for (const m of r.relocatedMethods)
					console.log(`  relocated   ${m.name} → ${m.files.join(", ")}`);
				for (const m of r.foldedMethods) console.log(`  folded      ${m.name}: ${m.where}`);
			} else {
				// `ledger=` is the manifest's reviewed behaviour estimate (docs/engine/README.md, the
				// `Readiness:` header value). The first column only counts method NAMES present, so
				// it does not supersede the estimate (wave-16 W16-S2-06 read the old `was=` label as
				// "superseded").
				console.log(
					`${String(r.methodPercent).padStart(3)}%  ${String(r.present).padStart(3)}/${String(r.total).padStart(3)}  missing=${String(r.missing).padStart(3)}  ledger=${String(r.oldPercent).padStart(3)}%  ${r.rel}`,
				);
			}
		}
		console.log(
			`\nTOTAL: ${totMethods - totMissing}/${totMethods} methods present, ${totMissing} missing across ${results.length} class-based partial files`,
		);
		// CO-2 — never quote the TOTAL without this line.
		console.log(formatCoverage(coverage));
		for (const skip of coverage.skipped)
			console.log(`  SKIPPED     ${skip.rel} (${skip.reason}) — it opts in with methodsCensus`);
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main();
}
