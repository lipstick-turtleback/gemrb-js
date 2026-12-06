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
import { join, relative } from "node:path";
import { loadManifest } from "./manifest-io.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const ORACLE = join(ROOT, "_blobs_/gemrb-master/gemrb");
const manifest = loadManifest();

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const only = args.find((a) => !a.startsWith("--"));
const audit = args.includes("--audit");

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

/** Does the target declare a `constructor(`? jsMethods filters the keyword out. */
function hasConstructor(target) {
	for (const part of target.split("+").map((s) => s.trim())) {
		const jsPath = join(ROOT, part);
		if (!existsSync(jsPath)) continue;
		if (/^\tconstructor\s*\(/m.test(readFileSync(jsPath, "utf8"))) return true;
	}
	return false;
}

// --- resolution layers ---------------------------------------------------
// The census started as "is this upstream name defined in the ledger's target
// file?", which counted four whole classes of completed work as missing:
//   * constructors (C++ Class::Class → JS `constructor`),
//   * methods the port relocated to their GemRB-canonical sibling module
//     (Interface::GetStrengthBonus → GameData.js, ReadGameTimeTable → TimeTable,
//     TranslateStat → GameData.js, RegisterOpcodes → OpcodeRegistry.js, …),
//   * methods folded into a merged port (Interface::InitItemTypes → boot's
//     ItemTypeTable construction, TTFFont::AliasBlank → TTFFont.getGlyph),
//   * upstream name typos (QuerySlottip → querySlotTip).
// Those layers are explicit below so the numbers stay honest in both
// directions: a relocated/folded method counts as present but is still listed
// for audit, and anything unresolved stays a real gap.

// Genuine upstream→port renames (not camelCase-derivable).
const ALIASES = {
	QuerySlottip: "querySlotTip", // Interface.cpp:2837 — upstream lowercases the "t" in Slottip
};

// Methods whose behavior lives inside another ported function/file, keyed
// "<upstream file>:<method>". Each entry must name where it lives.
const FOLDED = {
	"core/Interface.cpp:InitItemTypes":
		"boot.js builds the ItemTypeTable (itemtype + itemdata) instead of Interface::InitItemTypes (Interface.cpp:2676–2700)",
	"plugins/TTFImporter/TTFFont.cpp:AliasBlank":
		"TTFFont.getGlyph aliases a missing glyph to char 32 inline (TTFFont.cpp:23–27,79–86)",
	"plugins/TTFImporter/TTFFontManager.cpp:Import":
		"loadTtfFont merges TTFFontManager::Import's stream/face open (TTFFontManager.cpp:46–90)",
	"plugins/TTFImporter/TTFFontManager.cpp:GetFont":
		"loadTtfFont builds the palette + TTFFont that GetFont returned (TTFFontManager.cpp:92–151)",
	"plugins/TTFImporter/TTFFontManager.cpp:Close":
		"the injected raster face owns the FreeType lifetime; the engine holds no global (TTFFontManager.cpp:92–98)",
	"core/Interface.cpp:GetGUIScriptEngine":
		"the GUI-script engine is an injected plugin: boot builds it and Game reads it as services.guiScriptEngine (Interface.cpp:1685, rule 14)",
	"core/Interface.cpp:Main":
		"Interface::Main is the boot sequence, ported as bootEngine() (Interface.cpp:355–640)",
};

// Every JS module's source, for relocations outside the ledger target.
let engineSources = null;
function engineTree() {
	if (engineSources) return engineSources;
	engineSources = new Map();
	const walk = (dir) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const full = join(dir, entry.name);
			if (entry.isDirectory()) walk(full);
			else if (entry.name.endsWith(".js")) {
				engineSources.set(
					relative(join(ROOT, "packages/engine/src"), full),
					readFileSync(full, "utf8"),
				);
			}
		}
	};
	walk(join(ROOT, "packages/engine/src"));
	return engineSources;
}

// Where else in the engine is `name` defined? Returns the first few relative paths.
function resolveElsewhere(name, target) {
	const hits = [];
	const re = new RegExp(
		`^(?:\\t(?:async\\s+|static\\s+|get\\s+|set\\s+)?#?|(?:export\\s+)?(?:async\\s+)?function\\s+|(?:export\\s+)?const\\s+)${name}\\s*[(=]`,
		"m",
	);
	for (const [rel, src] of engineTree()) {
		if (target.includes(rel)) continue;
		if (re.test(src)) hits.push(rel);
		if (hits.length >= 3) break;
	}
	return hits;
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
}
