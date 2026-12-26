// SPDX-License-Identifier: GPL-2.0-or-later
// Filesystem audit: compare the ported engine tree against the GemRB C++ source
// tree by file name, reporting ported / missed / extra files. Writes
// docs/engine/filesystem-audit.md. Run: node scripts/port-filesystem-audit.mjs
// (or `npm run port:audit`); `--check` compares the committed page instead of
// writing it and fails when they differ.
//
// Matching: a GemRB source file (core/<rel>.cpp or plugins/<rel>.cpp, and its .h)
// is "ported" when the engine has a .js at the same relative path, or a .js with
// the same base name in the same area (core/ vs plugins/<Plugin>/). Engine .js
// files with no GemRB .cpp/.h counterpart are "extra" (port-specific helpers,
// header-only ports, or splits). Video/audio/movie modules are flagged deferred
// (owner: videos skipped, sound deferred).

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { insidePort, portFiles } from "./port-roots.mjs";
import { comparable, paddedTable } from "./table-compare.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const check = process.argv.includes("--check");
const GEMRB = join(root, "_refs_/gemrb-master/gemrb");

function walk(dir, exts, base = dir, out = []) {
	if (!existsSync(dir)) return out;
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) walk(p, exts, base, out);
		else if (exts.some((e) => name.endsWith(e))) out.push(relative(base, p));
	}
	return out;
}

// GemRB source files (cpp + h) per area.
const gemrbCoreCpp = walk(join(GEMRB, "core"), [".cpp"]);
const gemrbCoreH = walk(join(GEMRB, "core"), [".h"]);
const gemrbIncludesH = walk(join(GEMRB, "includes"), [".h"]);
const gemrbPluginsCpp = walk(join(GEMRB, "plugins"), [".cpp"]);
const gemrbPluginsH = walk(join(GEMRB, "plugins"), [".h"]);

// Engine .js per area.
const modules = portFiles().map(insidePort).sort();
const under = (folder) =>
	modules.filter((path) => path.startsWith(folder)).map((path) => path.slice(folder.length));
const engineCoreJs = under("core/");
const enginePluginsJs = under("plugins/");

const stem = (p) => basename(p).replace(/\.(cpp|h|js)$/, "");
const lower = (s) => s.toLowerCase();

// Index engine files by lowercased stem (per area) and by relative path.
export function indexEngine(jsFiles) {
	const byStem = new Map();
	// lowercased relative path → the engine's own spelling. A Set of lowercased paths was not enough:
	// `matchCpp` rebuilt the answer from the *input* path, so `Core/Widget.cpp` reported
	// `Core/Widget.js` even when the engine file was `core/widget.js` — a link to a file that does not
	// exist (wave 15, found by the test below).
	const byRel = new Map();
	for (const f of jsFiles) {
		byRel.set(lower(f.replace(/\.js$/, "")), f);
		const s = lower(stem(f));
		if (!byStem.has(s)) byStem.set(s, []);
		byStem.get(s).push(f);
	}
	return { byStem, byRel };
}
const coreIdx = indexEngine(engineCoreJs);
const pluginIdx = indexEngine(enginePluginsJs);

// Deferred categories (owner: videos skipped, sound deferred).
const isVideo = (p) =>
	/BIKPlayer|MVEPlayer|VLCPlayer|MoviePlayer|SDLVideo|Video\/|VideoDriver/i.test(p);
const isAudio = (p) =>
	/SDLAudio|OpenALAudio|NullSound|Audio\/|SoundMgr|MusicMgr|ACMReader|OGGReader|WAVReader|MUSImporter|AudioDriver/i.test(
		p,
	);

/**
 * The ported law, in two steps: the same relative path (case-insensitive, `.cpp` → `.js`) wins,
 * otherwise the same base name anywhere in the index it was given. Which index is "the same area"
 * is the caller's choice — the whole `core/` tree for a core file, one `plugins/<Dir>/` for a plugin
 * — and that scoping is what the page's legend has to state (wave 15 corrected it).
 * @param {string} cppRel GemRB-relative `.cpp` path
 * @param {{byRel: Set<string>, byStem: Map<string, string[]>}} idx engine index
 * @returns {string[]|null} engine paths, or null when nothing matches
 */
export function matchCpp(cppRel, idx) {
	const relNoExt = lower(cppRel.replace(/\.cpp$/, ""));
	const samePath = idx.byRel.get(relNoExt);
	if (samePath) return [samePath];
	return idx.byStem.get(lower(stem(cppRel))) ?? null;
}

// Classify core .cpp.
const corePorted = [];
const coreMissed = [];
for (const cpp of gemrbCoreCpp.sort()) {
	const m = matchCpp(cpp, coreIdx);
	if (m) corePorted.push({ cpp, js: m });
	else coreMissed.push(cpp);
}
// Classify plugin .cpp (match within the same plugin dir).
const pluginPorted = [];
const pluginMissed = [];
for (const cpp of gemrbPluginsCpp.sort()) {
	const pluginDir = cpp.split("/")[0];
	const sameDir = enginePluginsJs.filter((j) => j.startsWith(`${pluginDir}/`));
	const idx = indexEngine(sameDir);
	const m = matchCpp(cpp, idx);
	// matchCpp returns paths that already start with `${pluginDir}/` (sameDir holds
	// plugins-relative paths), so they are used as-is.
	if (m) pluginPorted.push({ cpp, js: m });
	else pluginMissed.push(cpp);
}

// Extra engine files: no GemRB cpp/h counterpart by stem (core or includes or plugins).
const gemrbCoreStems = new Set([...gemrbCoreCpp, ...gemrbCoreH].map((f) => lower(stem(f))));
const gemrbIncludesStems = new Set(gemrbIncludesH.map((f) => lower(stem(f))));
const gemrbPluginStems = new Set([...gemrbPluginsCpp, ...gemrbPluginsH].map((f) => lower(stem(f))));
// "No GemRB counterpart by name" means all three stem sets for BOTH areas: a core module named
// after a plugin source is not an extra, and the page's sentence does not qualify the area. Measured
// at wave 15: the symmetry moves nothing (no core .js shares a plugin stem), so the summary numbers
// stand — the rule now matches the sentence that prints them.
const coreExtra = engineCoreJs
	.filter((j) => {
		const s = lower(stem(j));
		return !gemrbCoreStems.has(s) && !gemrbIncludesStems.has(s) && !gemrbPluginStems.has(s);
	})
	.sort();
const pluginExtra = enginePluginsJs
	.filter((j) => {
		const s = lower(stem(j));
		return !gemrbPluginStems.has(s) && !gemrbCoreStems.has(s) && !gemrbIncludesStems.has(s);
	})
	.sort();

// ---- render markdown ----
const L = [];
L.push("<!-- GENERATED by scripts/port-filesystem-audit.mjs — do not edit by hand. -->");
L.push("");
L.push("# Engine ↔ GemRB filesystem audit");
L.push("");
L.push(
	`Compares \`packages/engine/src\` and \`packages/formats/src\` against \`_refs_/gemrb-master/gemrb\` by file name.`,
);
L.push(`A GemRB \`.cpp\` is **ported** when the engine has a \`.js\` at the same relative path`);
L.push(
	`(case-insensitive, \`.cpp\` → \`.js\`), or else one with the same base name — anywhere under`,
);
L.push(`\`core/\` for a core source, and inside \`plugins/<Dir>/\` for a plugin source. **Extra**`);
L.push(
	`engine files have no GemRB \`.cpp/.h\` of that name in \`core/\`, \`includes/\` or \`plugins/\``,
);
L.push(`(port-specific helpers, header-only ports, or module splits).`);
L.push("");
L.push("## Summary");
L.push("");
L.push(
	...paddedTable(
		["Area", "GemRB .cpp", "Ported", "Missed", "Engine .js", "Extra"],
		[
			[
				"core",
				`${gemrbCoreCpp.length}`,
				`${corePorted.length}`,
				`${coreMissed.length}`,
				`${engineCoreJs.length}`,
				`${coreExtra.length}`,
			],
			[
				"plugins",
				`${gemrbPluginsCpp.length}`,
				`${pluginPorted.length}`,
				`${pluginMissed.length}`,
				`${enginePluginsJs.length}`,
				`${pluginExtra.length}`,
			],
		],
	),
);
L.push("");
// The legend for the 🎬/🔊 tags. It used to print unconditionally, so the page explained two tags
// that neither missed list contained (both were empty — wave 15 measured 1 occurrence of the tag on
// the whole page: this sentence). Name the deferral only when a missed row falls in it.
const tagged = [...coreMissed, ...pluginMissed].filter((p) => isVideo(p) || isAudio(p));
if (tagged.length) {
	L.push(
		`Deferred by owner: **video** (movies/SDLVideo) skipped; **audio** deferred. These appear`,
	);
	L.push(`in the missed lists tagged 🎬/🔊 and are not boot blockers.`);
} else if (!coreMissed.length && !pluginMissed.length) {
	L.push(`No missed row falls in the deferred categories (**video** 🎬 / **audio** 🔊), and both`);
	L.push(
		`missed lists are empty: every GemRB \`.cpp\` in \`core/\` and \`plugins/\` has a JS home.`,
	);
} else {
	L.push(
		`The deferred categories (**video** 🎬, **audio** 🔊) have no row in the missed lists above.`,
	);
}
L.push("");

function tag(p) {
	return isVideo(p) ? " 🎬video" : isAudio(p) ? " 🔊audio" : "";
}

L.push("## Core — missed GemRB .cpp (no engine counterpart)");
L.push("");
if (!coreMissed.length) L.push("_None._");
for (const cpp of coreMissed) L.push(`- \`core/${cpp}\`${tag(cpp)}`);
L.push("");
L.push("## Core — extra engine .js (no GemRB .cpp/.h by name)");
L.push("");
if (!coreExtra.length) L.push("_None._");
for (const j of coreExtra) L.push(`- \`core/${j}\``);
L.push("");
L.push("## Plugins — missed GemRB .cpp");
L.push("");
if (!pluginMissed.length) L.push("_None._");
for (const cpp of pluginMissed) L.push(`- \`plugins/${cpp}\`${tag(cpp)}`);
L.push("");
L.push("## Plugins — extra engine .js");
L.push("");
if (!pluginExtra.length) L.push("_None._");
for (const j of pluginExtra) L.push(`- \`plugins/${j}\``);
L.push("");
L.push("## Ported core .cpp → engine .js");
L.push("");
L.push(
	...paddedTable(
		["GemRB", "Engine"],
		corePorted.map(({ cpp, js }) => [`\`core/${cpp}\``, js.map((x) => `\`core/${x}\``).join(", ")]),
	),
);
L.push("");
L.push("## Ported plugin .cpp → engine .js");
L.push("");
L.push(
	...paddedTable(
		["GemRB", "Engine"],
		pluginPorted.map(({ cpp, js }) => [
			`\`plugins/${cpp}\``,
			js.map((x) => `\`plugins/${x}\``).join(", "),
		]),
	),
);
L.push("");

const out = join(root, "docs/engine/filesystem-audit.md");
const output = L.join("\n");
// The audit only writes when it is the program being run: importing this module (a test needs
// `matchCpp` and `indexEngine`) must not rewrite the page.
const runDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (runDirectly && check) {
	// The committed page was formatted by prettier, the generated one is raw, so the
	// comparison goes through table-compare: prose must match exactly, a table row is a
	// sequence of cell texts, and padding is dropped on both sides.
	if (!existsSync(out) || comparable(readFileSync(out, "utf8")) !== comparable(output))
		throw new Error(
			"Filesystem audit is stale: docs/engine/filesystem-audit.md. Run npm run port:audit.",
		);
	console.log("filesystem audit: up to date");
} else if (runDirectly) {
	writeFileSync(out, output);
	console.log(`wrote ${relative(root, out)}`);
}
console.log(
	`core: ${corePorted.length}/${gemrbCoreCpp.length} ported, ${coreMissed.length} missed, ${coreExtra.length} extra`,
);
console.log(
	`plugins: ${pluginPorted.length}/${gemrbPluginsCpp.length} ported, ${pluginMissed.length} missed, ${pluginExtra.length} extra`,
);
