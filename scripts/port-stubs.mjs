// port-stubs.mjs — generate NotImplementedError stubs for every missing method.
//
// Uses the upstream C++ method inventory, extracts real signatures (return type
// + parameter names), and inserts JS stubs that console.warn("not implemented:
// …") and return a type-appropriate default. Inheritance-aware: a method present
// in ANY ancestor class counts as implemented (so stubs never override inherited
// behavior). Gives an exact, compilable count of the remaining gap; bodies are
// then filled mechanically (marked "not tested yet") and tested.
//
// Usage:
//   node scripts/port-stubs.mjs core/Map.cpp --dry   # preview stubs
//   node scripts/port-stubs.mjs core/Map.cpp         # insert stubs
//   node scripts/port-stubs.mjs --all --dry          # preview all files
//
// SPDX-License-Identifier: GPL-2.0-or-later

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const ORACLE = join(ROOT, "_blobs_/gemrb-master/gemrb");
const manifest = JSON.parse(readFileSync(join(ROOT, "port-manifest.json"), "utf8"));
const args = process.argv.slice(2);
const dry = args.includes("--dry");
const all = args.includes("--all");
const only = args.find((a) => !a.startsWith("--"));

function toCamel(name) {
	const m = name.match(/^([A-Z]+)([A-Z][a-z].*)$/);
	if (m) return m[1].toLowerCase() + m[2];
	return name.charAt(0).toLowerCase() + name.slice(1);
}
function camelParam(name) {
	const s = name.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
	return s.charAt(0).toLowerCase() + s.slice(1);
}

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
// #private methods count as implemented (private upstream → #name in the port)
const METHOD_RE = /^\t(?:async\s+|static\s+|get\s+|set\s+)?#?([A-Za-z_$][\w$]*)\s*\(/gm;
function methodsInSrc(src) {
	const names = new Set();
	for (const m of src.matchAll(METHOD_RE)) if (!JS_KEYWORDS.has(m[1])) names.add(m[1]);
	for (const m of src.matchAll(/^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm))
		names.add(m[1]);
	for (const m of src.matchAll(/^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/gm))
		names.add(m[1]);
	return names;
}
function jsMethods(target) {
	const names = new Set();
	for (const part of target.split("+").map((s) => s.trim())) {
		const p = join(ROOT, part);
		if (existsSync(p)) for (const n of methodsInSrc(readFileSync(p, "utf8"))) names.add(n);
	}
	return names;
}

// --- inheritance-aware registry: a method present in ANY ancestor counts ---
function walkDir(dir, out = []) {
	for (const e of readdirSync(dir, { withFileTypes: true })) {
		const p = join(dir, e.name);
		if (e.isDirectory()) walkDir(p, out);
		else if (e.name.endsWith(".js")) out.push(p);
	}
	return out;
}
const classRegistry = new Map(); // className -> { parent, methods:Set }
for (const p of walkDir(join(ROOT, "packages/engine/src"))) {
	const src = readFileSync(p, "utf8");
	for (const m of src.matchAll(
		/export class ([A-Za-z_$][\w$]*)(?:\s+extends\s+([A-Za-z_$][\w$]*))?/g,
	)) {
		let i = m.index + m[0].length;
		let depth = 1;
		for (; i < src.length && depth > 0; i++) {
			if (src[i] === "{") depth++;
			else if (src[i] === "}") depth--;
		}
		const body = src.slice(m.index + m[0].length, i);
		const methods = new Set();
		for (const mm of body.matchAll(METHOD_RE)) if (!JS_KEYWORDS.has(mm[1])) methods.add(mm[1]);
		classRegistry.set(m[1], { parent: m[2] ?? null, methods });
	}
}
function inheritedMethods(className) {
	const names = new Set();
	let cur = className;
	const seen = new Set();
	while (cur && classRegistry.has(cur) && !seen.has(cur)) {
		seen.add(cur);
		for (const n of classRegistry.get(cur).methods) names.add(n);
		cur = classRegistry.get(cur).parent;
	}
	return names;
}

// Find all upstream definitions of Class::method; return definition signatures.
function signaturesFor(cppSrc, className, method) {
	const sigs = [];
	const re = new RegExp(`(^|\\n)([^\\n]*?\\b${className}::${method}\\s*\\()`, "g");
	for (const m of cppSrc.matchAll(re)) {
		const start = m.index + m[1].length;
		let i = cppSrc.indexOf("(", start + m[2].length - 1);
		let depth = 0;
		let end = -1;
		for (; i < cppSrc.length; i++) {
			if (cppSrc[i] === "(") depth++;
			else if (cppSrc[i] === ")") {
				depth--;
				if (depth === 0) {
					end = i;
					break;
				}
			}
		}
		if (end < 0) continue;
		const after = cppSrc.slice(end + 1, end + 40);
		if (!/^\s*(const)?\s*(override)?\s*\{/.test(after)) continue;
		sigs.push(cppSrc.slice(start, end + 1));
	}
	return sigs;
}

function parseSig(sig, className, method) {
	const head = sig.slice(0, sig.indexOf(`${className}::${method}`));
	const ret = head.replace(/\b(virtual|static|inline|explicit)\b/g, "").trim();
	const inner = sig.slice(sig.indexOf("(") + 1, sig.lastIndexOf(")")).trim();
	const params = [];
	if (inner && inner !== "void") {
		let depth = 0;
		let cur = "";
		const parts = [];
		for (const ch of inner) {
			if (ch === "<" || ch === "(") depth++;
			else if (ch === ">" || ch === ")") depth--;
			if (ch === "," && depth === 0) {
				parts.push(cur);
				cur = "";
			} else cur += ch;
		}
		if (cur.trim()) parts.push(cur);
		for (let pi = 0; pi < parts.length; pi++) {
			const p = parts[pi].split("=")[0].trim();
			const ids = p.match(/[A-Za-z_$][\w$]*/g) || [];
			let name = ids[ids.length - 1];
			if (
				!name ||
				/^(void|int|bool|char|const|unsigned|ieDword|ieWord|ieByte|Point|ResRef)$/.test(name)
			)
				name = `arg${pi}`;
			params.push(camelParam(name));
		}
	}
	return { ret, params };
}

function defaultReturn(ret) {
	if (/\bvoid\b/.test(ret)) return null;
	if (/\bbool\b/.test(ret)) return "false";
	if (
		/\*/.test(ret) ||
		/\b(Holder|unique_ptr|Actor|Map|Scriptable|Item|Spell|Effect|Projectile|Door|Container|InfoPoint|AreaAnimation|GAMLocationEntry|Targets|AutoTable|Sprite2D|VVCCell)\b/.test(
			ret,
		)
	)
		return "null";
	if (/\b(ResRef|String|std::string)\b/.test(ret)) return '""';
	return "0";
}

function genStub(className, method, sig) {
	const { ret, params } = parseSig(sig, className, method);
	const name = toCamel(method);
	const dr = defaultReturn(ret);
	const retStmt = dr === null ? "" : `\n\t\treturn ${dr};`;
	return `\t/** ${method} (${className}.cpp) — STUB, not yet ported. */\n\t${name}(${params.join(", ")}) {\n\t\tconsole.warn("not implemented: ${className}.${method}");${retStmt}\n\t}\n`;
}

function insertStubs(jsSrc, className, stubs) {
	const m = new RegExp(`export class ${className}\\b[^{]*\\{`).exec(jsSrc);
	if (!m) return null;
	let i = m.index + m[0].length;
	let depth = 1;
	for (; i < jsSrc.length; i++) {
		if (jsSrc[i] === "{") depth++;
		else if (jsSrc[i] === "}") {
			depth--;
			if (depth === 0) break;
		}
	}
	if (depth !== 0) return null;
	return jsSrc.slice(0, i) + "\n" + stubs.join("\n") + "\n" + jsSrc.slice(i);
}

let totalStubs = 0;
for (const [rel, rec] of Object.entries(manifest.files)) {
	if (rec.status !== "partial" || rec.kind !== "port" || !rec.target) continue;
	if (!all && !only) continue;
	if (!all && only && rel !== only) continue;
	const className = rel
		.split("/")
		.pop()
		.replace(/\.cpp$/, "");
	const cppPath = join(ORACLE, rel);
	if (!existsSync(cppPath)) continue;
	const cppSrc = readFileSync(cppPath, "utf8");
	const primaryTarget = rec.target.split("+")[0].trim();
	const jsPath = join(ROOT, primaryTarget);
	if (!existsSync(jsPath)) continue;
	const jsSrc = readFileSync(jsPath, "utf8");
	let jsClassName = className;
	if (!new RegExp(`export class ${className}\\b`).test(jsSrc)) {
		if (className === "Map" && /export class AreaMap\b/.test(jsSrc)) jsClassName = "AreaMap";
		else continue;
	}
	// implemented = own methods (all compound targets) + inherited ancestors
	const have = jsMethods(rec.target);
	for (const n of inheritedMethods(jsClassName)) have.add(n);
	const upNames = new Set();
	for (const m of cppSrc.matchAll(new RegExp(`\\b${className}::(~?\\w+)\\s*\\(`, "g")))
		upNames.add(m[1]);
	const stubs = [];
	for (const method of [...upNames].sort()) {
		if (method.startsWith("~")) continue; // destructor
		if (method === className) continue; // constructor → JS `constructor`, not a method
		if (have.has(toCamel(method)) || have.has(method)) continue;
		const sigs = signaturesFor(cppSrc, className, method);
		if (!sigs.length) continue;
		let best = sigs[0];
		let bestCount = -1;
		for (const s of sigs) {
			const { params } = parseSig(s, className, method);
			if (params.length > bestCount) {
				bestCount = params.length;
				best = s;
			}
		}
		stubs.push(genStub(className, method, best));
	}
	if (!stubs.length) continue;
	totalStubs += stubs.length;
	if (dry) {
		console.log(`\n=== ${rel} → ${primaryTarget} (${stubs.length} stubs) ===`);
		console.log(stubs.join("\n"));
	} else {
		const out = insertStubs(jsSrc, jsClassName, stubs);
		if (out == null) {
			console.error(`FAILED to locate class ${jsClassName} in ${primaryTarget}`);
			continue;
		}
		writeFileSync(jsPath, out);
		console.log(`${rel}: inserted ${stubs.length} stubs into ${primaryTarget}`);
	}
}
console.log(`\nTOTAL stubs: ${totalStubs}${dry ? " (dry run)" : ""}`);
