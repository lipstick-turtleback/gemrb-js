// SPDX-License-Identifier: GPL-2.0-or-later
// Render the file index and, on request, create missing comment-only counterparts.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { loadManifest } from "./manifest-io.mjs";
import { insidePort, portFile } from "./port-roots.mjs";
import { comparable } from "./table-compare.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const report = join(root, "docs/engine/port-files.md");
const manifest = loadManifest();
const upstream = `https://github.com/gemrb/gemrb/blob/${manifest.reference.commit}/gemrb`;
const seed = process.argv.includes("--seed");
const check = process.argv.includes("--check");
const groups = new Map([
	["Zero", []],
	["Partial", []],
	["Complete", []],
	["Host seams and replacements", []],
]);
const targets = new Map();
const splitTargets = manifest.splitTargets ?? {};
const start = "// GemRB port metadata (generated)";
const end = "// End GemRB port metadata";
const purposeByFolder = {
	"core/Audio": "audio playback and spatial sound",
	"core/Video": "video and raster services",
	"core/GUI": "game controls and interface behavior",
	"core/GameScript": "game script evaluation and dispatch",
	"core/Scriptable": "world entities and their state",
	"core/Streams": "binary resource stream I/O",
	includes: "shared engine declarations and types",
	plugins: "resource or engine plugin behavior",
	core: "core engine behavior",
};
const summarize = (file, limit) => {
	const clean = file.replace(/\s+/gu, " ").trim();
	if (clean.length <= limit) return clean;
	return `${clean.slice(0, limit).replace(/\s+\S*$/u, "")}…`;
};
const purposeFor = (source, file) => {
	if (file.purpose) return file.purpose;
	const parent = Object.keys(purposeByFolder).find((prefix) => source.startsWith(`${prefix}/`));
	const name = source
		.split("/")
		.at(-1)
		.replace(/\.(cpp|h)$/u, "");
	return `${name} ${source.endsWith(".h") ? "declarations" : "implementation"} for ${purposeByFolder[parent]}.`;
};
/**
 * The statuses this index can print, with the sentence that explains each. A record carrying any
 * other value throws — the index used to print `done` on 28 host-side rows while its legend named
 * only the four porting stages (wave 15). `done` is the host-side spelling, the same one
 * `port-status.mjs` counts in `DONE`.
 */
const STATUS_LEGEND = new Map([
	["not-started", "no body yet"],
	["partial", "behavioral coverage exists, no structural 1:1 counterpart"],
	["ported", "faithful counterpart"],
	["verified", "ported, with unit tests pinning the law"],
	["done", "host-side counterpart finished (seam/replaced rows)"],
]);
const readiness = (file) => {
	if (file.kind === "seam" || file.kind === "replaced") return file.kind;
	return file.portPercent === null
		? "partial, unmeasured"
		: `${file.portPercent}% (${file.status})`;
};
/**
 * The file's actual code (comments and blank lines stripped). A module that is nothing but
 * the generated header cannot honestly claim a port percentage — the ledger entry describes
 * the upstream file, whose implementation lives somewhere else (wave-7 #19 / w9 residue,
 * r1642). `replaced`/`seam` modules legitimately have no body (a JS idiom or a host seam).
 */
const codeBody = (text) =>
	text
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith("//"))
		.join("");
function register(path, source, file) {
	const records = targets.get(path) ?? [];
	if (!records.some((record) => record.source === source)) records.push({ source, file });
	targets.set(path, records);
}

let created = 0;
const statusCounts = new Map();
for (const [source, file] of Object.entries(manifest.files)) {
	if (!STATUS_LEGEND.has(file.status)) {
		throw new Error(
			`Unknown status for ${source}: ${file.status} — add it to STATUS_LEGEND before the index ` +
				"can describe the ledger (rule 12)",
		);
	}
	statusCounts.set(file.status, (statusCounts.get(file.status) ?? 0) + 1);
	// A .cpp and its .h share one .js counterpart: JS has no separate
	// declaration files, so both ledger entries point at the same module.
	const mirror = portFile(`${source.replace(/\.(cpp|h)$/u, "")}.js`);
	const path = join(root, mirror);
	const url = `${upstream}/${source}`;
	const percent = file.portPercent;
	const expected = {
		"not-started": [0, 0],
		partial: [1, 99],
		ported: [100, 100],
		verified: [100, 100],
		done: [100, 100],
	}[file.status];
	if (
		file.kind !== "seam" &&
		file.kind !== "replaced" &&
		(!expected ||
			(percent === null
				? file.status !== "partial"
				: !Number.isInteger(percent) || percent < expected[0] || percent > expected[1]))
	) {
		throw new Error(`Invalid portPercent for ${source}: ${percent} with ${file.status}`);
	}
	const targetPath =
		file.target?.endsWith(".js") && !file.target.includes(" ") ? file.target : null;
	const hasTarget = Boolean(targetPath && existsSync(join(root, targetPath)));
	// A recorded target is the counterpart; only seed a mirror when nothing
	// else carries the source yet.
	if (seed && !existsSync(path) && !hasTarget) {
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, "// SPDX-License-Identifier: GPL-2.0-or-later\n", { flag: "wx" });
		created++;
	}
	if (check && !existsSync(path) && !hasTarget) throw new Error(`Missing counterpart: ${mirror}`);
	if (existsSync(path)) register(mirror, source, file);
	if (hasTarget && targetPath !== mirror) register(targetPath, source, file);

	const section =
		file.kind === "seam" || file.kind === "replaced"
			? "Host seams and replacements"
			: percent === 0
				? "Zero"
				: percent === 100
					? "Complete"
					: "Partial";
	const link = (target) =>
		`[${target.split("/").at(-1)}](${relative(dirname(report), join(root, target))})`;
	const counterpart = existsSync(path) ? link(mirror) : "—";
	const target =
		file.target && file.target !== mirror && existsSync(join(root, file.target))
			? link(file.target)
			: "—";
	groups
		.get(section)
		.push(
			`| [${source}](${url}) | ${counterpart} | ${target} | ${file.kind} | ${file.status} | ${section === "Host seams and replacements" ? "—" : percent === null ? "Unmeasured" : `${percent}%`} |`,
		);
}
for (const [target, reference] of Object.entries(splitTargets)) {
	if (!existsSync(join(root, target))) throw new Error(`Missing split counterpart: ${target}`);
	for (const source of reference.sources) {
		const file = manifest.files[source];
		if (!file) throw new Error(`Unknown source for ${target}: ${source}`);
		register(target, source, file);
	}
}

let updated = 0;
for (const [target, records] of targets) {
	const path = join(root, target);
	const existing = readFileSync(path, "utf8");
	const body = existing
		.replace(
			/^\/\/ GemRB counterpart placeholder[^\n]*\n\/\/ Upstream:[^\n]*\n\/\/ Progress:[^\n]*\n/mu,
			"",
		)
		.replace(
			/^\/\/ GemRB port metadata \(generated\)\n[\s\S]*?^\/\/ End GemRB port metadata\n(?:\n)?/mu,
			"",
		);
	const first = records[0];
	const links = records.slice(0, 3).map(({ source }) => source);
	const extraSources =
		records.length > links.length ? ` (+${records.length - links.length} in file index)` : "";
	const alternate =
		!splitTargets[target] && first.file.target && first.file.target !== target
			? `; target ${first.file.target}`
			: "";
	// The module's readiness is its IMPLEMENTATION's: a `.h` row describes declarations, so
	// letting it speak for the module printed "100% (ported) / 100% (verified)" after wave 17
	// demoted only the `.cpp` row of a file an open P2 disproved (Spell, MoviePlayer,
	// FileCache, AREImporter). The implementation claim caps the header.
	const implementation = records.filter(({ source }) => !source.endsWith(".h"));
	const claims = [
		...new Set(
			(implementation.length ? implementation : records).map(({ file }) => readiness(file)),
		),
	].join(" / ");
	// A bodyless module: `replaced`/`seam` is the honest answer, otherwise the code lives in
	// the entry's target — name it instead of repeating the upstream file's percentage.
	const bodyless = codeBody(body) === "";
	const movedTarget =
		bodyless &&
		first.file.target &&
		first.file.target !== target &&
		existsSync(join(root, first.file.target))
			? first.file.target
			: null;
	const readinessLine = !bodyless
		? claims
		: records.every(({ file }) => file.kind === "seam" || file.kind === "replaced")
			? claims
			: movedTarget
				? `moved to ${insidePort(movedTarget)}`
				: `no body (ledger claims ${claims})`;
	const metadata = [
		start,
		`// Upstream: ${links.join(" ")}${extraSources}`,
		`// Purpose: ${summarize(splitTargets[target]?.purpose ?? purposeFor(first.source, first.file), 120)}`,
		`// Readiness: ${readinessLine}`,
		`// Priority: ${[...new Set(records.map(({ file }) => `wave ${file.wave}`))].join(", ")}${alternate}`,
		"// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md",
		end,
	].join("\n");
	const license = /^((?:#![^\n]*\n)?\/\/ SPDX-License-Identifier:[^\n]*\n)/u.exec(body);
	const insert = license?.[0].length ?? 0;
	const rest = body.slice(insert);
	const output = `${body.slice(0, insert)}${metadata}\n${rest ? `\n${rest}` : ""}`;
	if (output === existing) continue;
	if (check) throw new Error(`Port metadata is stale: ${target}. Run npm run port:files.`);
	writeFileSync(path, output);
	updated++;
}

const lines = [
	"<!-- Generated from docs/engine/ledger/port-manifest.json by npm run port:files. -->",
	"",
	"# GemRB file index",
	"",
	"[Port status](port-status.md) · [Engine docs](README.md)",
	"",
	"Each row links the original source and its JavaScript counterpart. A .cpp and",
	"its .h share one .js module, so both rows link the same file. An alternate",
	"target identifies implementation already tracked elsewhere. A comment-only",
	"counterpart carries navigation metadata. The ledger determines coverage.",
	"",
	"`Status` prints the ledger's own value:",
	"",
	...[...STATUS_LEGEND.keys()]
		.filter((status) => statusCounts.has(status))
		.map(
			(status) => `- \`${status}\` (${statusCounts.get(status)}) — ${STATUS_LEGEND.get(status)}.`,
		),
	"",
	"`Ported` prints the reviewed `portPercent` — `Unmeasured` for a partial record",
	"with no assessment (no row reads that way today), `—` on a host-side row, whose",
	"`Kind` column (`seam` / `replaced`) is its disposition.",
	"",
	[...groups.keys()]
		.map((name) => `[${name}](#${name.toLowerCase().replaceAll(" ", "-")})`)
		.join(" · "),
];
for (const [name, rows] of groups) {
	lines.push(
		"",
		`## ${name}`,
		"",
		`${rows.length} files.`,
		"",
		"| GemRB source | Mirror | Alternate target | Kind | Status | Ported |",
		"| --- | --- | --- | --- | --- | --- |",
		...rows,
	);
}
const output = `${lines.join("\n")}\n`;
if (check) {
	if (comparable(readFileSync(report, "utf8")) !== comparable(output))
		throw new Error("File index is stale. Run npm run port:files.");
} else {
	writeFileSync(report, output);
}
console.log(
	`file index: ${Object.keys(manifest.files).length} sources, ${created} new placeholders, ${updated} headers synchronized`,
);
