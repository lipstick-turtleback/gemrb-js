// SPDX-License-Identifier: GPL-2.0-or-later
// Manifest note-test gate (AGENTS.md rule 7: figures ride the generated report, not prose).
//
// A record's `notes` is where a round explains itself, and a test named there but absent
// from the same record's `tests[]` is invisible to every generated report: `port-files.md`
// prints the record as unpinned while the prose says it is pinned. Wave 16 measured the
// size of that gap — of 492 records, 69 name a test at all, and 35 of those names were
// missing from `tests[]` across 31 records. This gate keeps it at zero.
//
// Rules:
//   - records are merged per entry across the three manifests before judging: `tests[]`
//     is the union, `notes` the concatenation (a record split across files must not fail
//     because its sibling lists the test);
//   - only `notes` can make a claim — `purpose`, `target`, `status` never do;
//   - a claim is a `*.test.js` / `*.test.mjs` token, judged by basename (notes write bare
//     names, `tests[]` writes paths);
//   - a token under `packages/engine-docs/test/` is not a manifest test and is ignored, as is a bare name
//     that only resolves into that tree;
//   - a glob (`*.test.js`) is an error: name the test, not a pattern;
//   - a named test that exists in `packages/**` but is missing from `tests[]` is the
//     defect this gate exists for — fix it by listing the test, or by naming the owning
//     record instead of the file (a note that cites another module's test is the same
//     defect in a worse disguise);
//   - a name that resolves nowhere is a deleted test: also an error, unless the clause
//     that names it says `deleted` or `archived`, which is the one explicit, reviewable
//     opt-out.
//
// Two laws live here because they share the merge and the record set:
//
//   1. the note-test law above, and
//   2. **every record's `target` is a claim about the tree.** `port-files.md` prints it as
//      the port location of a GemRB source, so a rename that leaves a record pointing at a
//      file that is gone makes the report state a fact that is not true, and nothing else
//      reads it. Measured in wave 19: 492 records in the three manifests, 492 with a target,
//      492 distinct targets, all of them files, 0 missing — so the law is checkable at zero
//      cost and every violation is a real regression.
//
// The ownership question — does the listed test actually exercise the record's target? — is
// **printed, never judged**: an import closure reaches a target through direct imports, the
// workspace map and re-exports (depth 6, the measured saturation point), and the run reports
// how many claims import their target, how many only name the oracle file in a header, how many
// point at a generated stub that documents a replacement, and how many reach neither. That last
// bucket is legitimately indirect in this tree (a platform test listed on the engine plugin it
// drives), so it must not fail the gate.
//
// Usage: node --max-old-space-size=1024 scripts/check-manifest-test-refs.mjs [--root <path>]

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
/** The three manifests a record can live in; a split record is judged once. */
export const MANIFESTS = [
	"port-manifest.json",
	"port-manifest.done.json",
	"port-manifest.unverified.json",
];
/** A test named in a note. */
const CLAIM = /[\w./-]+\.test\.(?:js|mjs)/gu;
/** The same shape without the `g` flag, for boolean use (no lastIndex state). */
const CLAIM_ONE = /[\w./-]+\.test\.(?:js|mjs)/u;
/** A glob in a note. */
const GLOB = /\*\.test\./u;
/**
 * Clause boundaries: `;`, `·`, a newline, or a sentence-ending `.` — not the dots inside a
 * file name, which is what a naive `[.;]` split gets wrong ("…pinned in x.test.js (deleted)").
 */
function boundary(notes, at) {
	const char = notes[at];
	if (char === ";" || char === "·" || char === "\n") return true;
	return char === "." && (at + 1 === notes.length || /\s/u.test(notes[at + 1]));
}
/**
 * A run this small means the loader broke, not that the manifests emptied.
 * Measured in wave 16: 492 records, 69 of them naming a test. Wave 19 measured the target
 * law at 492 targets of 492 records; the floor is set just under it so a loader that stops
 * reading `target` cannot pass as clean.
 */
export const FLOOR = { records: 480, noteRecords: 60, targets: 480 };

const base = (path) => path.replace(/^.*\//u, "");

/** Every `*.test.js`/`*.test.mjs` under a directory, by basename. */
function testsUnder(dir) {
	const found = new Map();
	if (!existsSync(dir)) return found;
	const walk = (current) => {
		for (const entry of readdirSync(current)) {
			const full = join(current, entry);
			if (statSync(full).isDirectory()) walk(full);
			else if (/\.test\.(?:js|mjs)$/u.test(entry)) found.set(entry, full);
		}
	};
	walk(dir);
	return found;
}

/** The `packages/` test index the gate resolves against. */
export const testFiles = (root = ROOT) => testsUnder(join(root, "packages"));

/**
 * Merge the three manifests into one record per entry: union of `tests[]`, all notes.
 * @returns {Map<string, {tests: Set<string>, notes: string[], status: string}>}
 */
export function loadRecords(root = ROOT) {
	const records = new Map();
	for (const file of MANIFESTS) {
		const path = join(root, file);
		if (!existsSync(path)) continue;
		const files = JSON.parse(readFileSync(path, "utf8")).files ?? {};
		for (const [entry, record] of Object.entries(files)) {
			const merged = records.get(entry) ?? {
				tests: new Set(),
				testPaths: new Set(),
				notes: [],
				targets: [],
				status: record.status,
			};
			// `tests` is judged by basename (notes write bare names); `testPaths` keeps the path the
			// ownership closure has to read.
			for (const test of record.tests ?? []) {
				merged.tests.add(base(test));
				merged.testPaths.add(test);
			}
			if (record.notes) merged.notes.push(record.notes);
			// A split record may name one target per manifest; each is a claim, so keep them all.
			if (
				typeof record.target === "string" &&
				record.target &&
				!merged.targets.some((row) => row.target === record.target)
			)
				merged.targets.push({ target: record.target, from: file });
			records.set(entry, merged);
		}
	}
	return records;
}

/** The clause a name sits in: the text up to the previous/next `.;·` or newline. */
export function clauseOf(notes, at) {
	let start = at;
	let end = at;
	while (start > 0 && !boundary(notes, start - 1)) start--;
	while (end < notes.length && !boundary(notes, end)) end++;
	return notes.slice(start, end);
}

/** Does any note name any test at all? (The denominator, not a judgement.) */
function namesATest(record) {
	return record.notes.some((note) => CLAIM_ONE.test(note));
}

/**
 * Scan merged records.
 * @param {Map<string, {tests: Set<string>, notes: string[]}>} records
 * @param {{exists?: (name: string) => "packages" | "docs" | "missing"}} [options]
 */
export function scan(records, options = {}) {
	const exists = options.exists ?? (() => "packages");
	const violations = [];
	const reported = new Set();
	const push = (violation) => {
		const key = `${violation.entry}|${violation.kind}|${violation.test}`;
		if (reported.has(key)) return;
		reported.add(key);
		violations.push(violation);
	};
	let claims = 0;
	let archived = 0;
	let noteRecords = 0;
	for (const [entry, record] of records) {
		if (namesATest(record)) noteRecords++;
		const notes = record.notes.join(" ");
		if (!notes) continue;
		if (GLOB.test(notes)) push({ entry, test: "*.test.*", kind: "glob" });
		const seen = new Set();
		for (const match of notes.matchAll(CLAIM)) {
			const token = match[0];
			const name = base(token);
			if (token.startsWith("packages/engine-docs/test/")) continue;
			// One claim per (entry, test): the same name can appear in two notes of a
			// record that lives in two manifests, and that is still one claim.
			if (!seen.has(name)) claims++;
			if (seen.has(name)) continue;
			seen.add(name);
			if (record.tests.has(name)) continue;
			if (exists(name) === "docs") continue;
			const clause = clauseOf(notes, match.index);
			if (exists(name) === "packages") {
				push({ entry, test: name, kind: "unlisted" });
			} else if (/\b(deleted|archived)\b/iu.test(clause)) {
				archived++;
			} else {
				push({ entry, test: name, kind: "missing" });
			}
		}
	}
	return { records: records.size, noteRecords, claims, archived, violations };
}

/**
 * Judge each record's `target`: it must be present, and it must name a file, not a directory
 * and not nothing. `looked` is the absolute path the gate tried, so a failure says where it
 * looked and not only what it wanted — the first question after a rename is which tree.
 * @param {Map<string, {targets?: {target: string, from: string}[]}>} records merged records
 * @param {{root?: string, exists?: (path: string) => boolean, isFile?: (path: string) => boolean}} [options]
 * @returns {{judged: number, violations: {entry: string, kind: string, target: string,
 *   from: string, looked: string}[]}}
 */
export function scanTargets(records, options = {}) {
	const root = options.root ?? ROOT;
	const exists = options.exists ?? ((path) => existsSync(join(root, path)));
	const isFile =
		options.isFile ??
		((path) => {
			try {
				return statSync(join(root, path)).isFile();
			} catch {
				return false;
			}
		});
	const violations = [];
	let judged = 0;
	for (const [entry, record] of records) {
		const targets = record.targets ?? [];
		if (!targets.length) {
			violations.push({ entry, kind: "no-target", target: "", from: "", looked: "" });
			continue;
		}
		for (const row of targets) {
			judged++;
			const looked = join(root, row.target);
			if (!exists(row.target)) violations.push({ entry, kind: "target-missing", ...row, looked });
			else if (!isFile(row.target))
				violations.push({ entry, kind: "target-not-file", ...row, looked });
		}
	}
	return { judged, violations };
}

/** Where the ownership closure's edges come from; depth 6 is where the tree saturated. */
export const OWNERSHIP = { depth: 6, budget: 4000 };

/**
 * The ownership measurement, report-only: for every listed test, does an import chain reach the
 * record's `target`? Relative specifiers, the workspace map (`@gemrb-js/engine` → `packages/engine`
 * `exports`) and re-exports are followed to `depth` hops; a file is read once, its specifiers
 * are parsed once, and the whole walk stops after `budget` files so a pathological graph cannot
 * turn the gate into a memory hog (rule 21). `budgetHit` is printed, never swallowed.
 * @param {Map<string, {targets?: {target: string}[], tests: Set<string>}>} records
 * @param {{root?: string, depth?: number, budget?: number,
 *   read?: (path: string) => string | null}} [options]
 * @returns {{claims: number, imports: number, oracle: number, replacement: number,
 *   indirect: number, unpinned: number,
 *   flagged: {entry: string, target: string, test: string, bucket: string}[],
 *   files: number, budgetHit: boolean, depth: number}}
 */
export function ownership(records, options = {}) {
	const root = options.root ?? ROOT;
	const depth = options.depth ?? OWNERSHIP.depth;
	const budget = options.budget ?? OWNERSHIP.budget;
	const texts = new Map();
	let files = 0;
	let budgetHit = false;
	const read =
		options.read ??
		((path) => {
			if (texts.has(path)) return texts.get(path);
			if (files >= budget) {
				budgetHit = true;
				return null;
			}
			files++;
			const text = existsSync(path) ? readFileSync(path, "utf8") : null;
			texts.set(path, text);
			return text;
		});
	// The workspace map: 85 test files import `@gemrb-js/<pkg>` rather than a relative path.
	const workspaces = new Map();
	const packages = join(root, "packages");
	if (existsSync(packages)) {
		for (const dir of readdirSync(packages)) {
			let pkg;
			try {
				pkg = JSON.parse(readFileSync(join(packages, dir, "package.json"), "utf8"));
			} catch {
				continue;
			}
			if (pkg.name)
				workspaces.set(pkg.name, { dir: join(packages, dir), exports: pkg.exports ?? {} });
		}
	}
	const specifier =
		/(?:from\s*|import\s*\(\s*|require\s*\(\s*)["']((?:\.|@gemrb-js\/)[^"']+)["']/gu;
	const edges = new Map();
	const resolved = new Map();
	const firstFile = (candidates) =>
		candidates.find((path) => existsSync(path) && statSync(path).isFile());
	const resolveBare = (spec) => {
		const [head, ...rest] = spec.split("/");
		const name = spec.startsWith("@") ? `${head}/${rest.shift()}` : head;
		const workspace = workspaces.get(name);
		if (!workspace) return null;
		const sub = rest.length ? `./${rest.join("/")}` : ".";
		const table = workspace.exports;
		let mapped = typeof table === "string" ? table : table[sub];
		if (typeof mapped !== "string") {
			for (const [pattern, value] of Object.entries(table)) {
				if (typeof value !== "string" || !pattern.includes("*")) continue;
				const [left, right = ""] = pattern.split("*");
				if (!sub.startsWith(left) || !sub.endsWith(right)) continue;
				mapped = value.replace("*", sub.slice(left.length, sub.length - right.length));
				break;
			}
		}
		if (typeof mapped !== "string") mapped = sub === "." ? "./src/index.js" : `${sub}.js`;
		const full = join(workspace.dir, mapped);
		return firstFile([full, `${full}.js`, join(full, "index.js")]);
	};
	const resolveSpec = (from, spec) => {
		if (spec.startsWith("@gemrb-js/")) return resolveBare(spec);
		const key = `${from}\u0000${spec}`;
		if (resolved.has(key)) return resolved.get(key);
		const target = resolve(dirname(from), spec);
		const found = firstFile([target, `${target}.js`, `${target}.mjs`, join(target, "index.js")]);
		resolved.set(key, found);
		return found;
	};
	const reachable = (test) => {
		const seen = new Set([normalize(resolve(test))]);
		let frontier = [normalize(resolve(test))];
		for (let hop = 0; hop < depth && frontier.length; hop++) {
			const next = [];
			for (const file of frontier) {
				if (!edges.has(file)) {
					const text = read(file);
					const found = [];
					if (text) for (const match of text.matchAll(specifier)) found.push(match[1]);
					edges.set(file, found);
				}
				for (const spec of edges.get(file)) {
					const found = resolveSpec(file, spec);
					if (!found || seen.has(normalize(found))) continue;
					seen.add(normalize(found));
					next.push(normalize(found));
				}
			}
			frontier = next;
		}
		return seen;
	};
	const buckets = {
		claims: 0,
		imports: 0,
		oracle: 0,
		replacement: 0,
		indirect: 0,
		unpinned: 0,
	};
	const flagged = [];
	for (const [entry, record] of records) {
		const declared = record.targets?.[0]?.target;
		// A manifest path is repo-relative: resolve it against `root`, not the process CWD, or a
		// fixture root would compare against the real tree.
		const target = declared ? normalize(resolve(root, declared)) : null;
		const tests = [...(record.testPaths ?? record.tests)].filter((test) => existsSync(test));
		// Is the record pinned at all — does *any* listed test reach its target? A test that does
		// not is an integration listing when the answer is yes (a platform test on the engine plugin
		// it drives) and the record's only defect when the answer is no. Measured in wave 20: 27 of
		// the 29 such claims sit on records that already list a reaching test; 3 do not, on two
		// records (`plugins/SDLVideo/SDLVideo.cpp`, `.h`).
		const pinned = target && tests.some((test) => reachable(test).has(target));
		for (const test of tests) {
			buckets.claims++;
			if (target && reachable(test).has(target)) {
				buckets.imports++;
				continue;
			}
			const head = (read(test) ?? "").split("\n").slice(0, 40).join("\n");
			// A target may be a generated metadata stub that documents a replacement (its header
			// says `Readiness: replaced`); the test then pins the module that replaced it, which is
			// legitimate and must not read as "tests something else".
			const stub = target ? (read(target) ?? "").split("\n").slice(0, 6).join("\n") : "";
			const bucket = head.includes(base(entry))
				? "oracle"
				: stub.includes("Readiness: replaced")
					? "replacement"
					: pinned
						? "indirect"
						: "unpinned";
			buckets[bucket]++;
			flagged.push({ entry, target: declared ?? "", test, bucket });
		}
	}
	return { ...buckets, flagged, files, budgetHit, depth };
}

/** Scan the real tree: `packages/**` first, then `packages/engine-docs/test/**` as the ignored tree. */
export function scanTree(root = ROOT) {
	const packages = testFiles(root);
	const docs = testsUnder(join(root, "docs", "tests"));
	const exists = (name) => {
		if (packages.has(name)) return "packages";
		return docs.has(name) ? "docs" : "missing";
	};
	const records = loadRecords(root);
	return {
		...scan(records, { exists }),
		targets: scanTargets(records, { root }),
		ownership: ownership(records, { root }),
	};
}

function main(argv) {
	const at = argv.indexOf("--root");
	const root = at >= 0 ? argv[at + 1] : ROOT;
	const result = scanTree(root);
	if (
		result.records < FLOOR.records ||
		result.noteRecords < FLOOR.noteRecords ||
		result.targets.judged < FLOOR.targets
	) {
		console.error(
			`check-manifest-test-refs: only ${result.records} records, ${result.noteRecords} naming a test, ${result.targets.judged} target(s) — the loader broke, not the tree`,
		);
		return 1;
	}
	const failures = [...result.violations, ...result.targets.violations];
	if (failures.length) {
		for (const violation of failures) {
			if (violation.kind === "target-missing" || violation.kind === "target-not-file") {
				const what =
					violation.kind === "target-missing" ? "does not exist" : "is a directory, not a file";
				console.error(
					`check-manifest-test-refs: ${violation.entry} (${violation.from}): target ${violation.target} ${what} — looked at ${violation.looked}`,
				);
				continue;
			}
			if (violation.kind === "no-target") {
				console.error(
					`check-manifest-test-refs: ${violation.entry}: no target — every record must name the file the port lives in`,
				);
				continue;
			}
			const why =
				violation.kind === "unlisted"
					? "is missing from tests[] — list it, or name the owning record instead"
					: violation.kind === "missing"
						? "names a test that is not in the tree — say deleted/archived in the clause, or drop it"
						: "a glob is not a claim — name the test";
			console.error(`check-manifest-test-refs: ${violation.entry}: ${violation.test} ${why}`);
		}
		console.error(
			`check-manifest-test-refs: ${failures.length} violation(s) of ${result.claims} claim(s) and ${result.targets.judged} target(s)`,
		);
		return 1;
	}
	console.log(
		`check-manifest-test-refs: ${result.records} records, ${result.targets.judged} target(s) resolved, ${result.noteRecords} naming a test, ${result.claims} claim(s) (${result.archived} archived), 0 violations`,
	);
	// Report-only (never a failure): the ownership closure. It drifts as tests are added, and a
	// human should see the drift; the third bucket is legitimately indirect in this tree.
	const closure = result.ownership;
	if (closure.budgetHit) {
		console.log(
			`check-manifest-test-refs: ownership not measured — the walk stopped at its ${closure.files}-file budget`,
		);
	} else {
		console.log(
			`check-manifest-test-refs: ownership (report-only, depth ${closure.depth}): ${closure.imports} of ${closure.claims} listed test claim(s) import their target, ${closure.oracle} name only the oracle basename, ${closure.replacement} point at a stub documenting a replacement, ${closure.indirect} are integration listings on an already-pinned record, ${closure.unpinned} leave their record pinned only indirectly`,
		);
		// The last figure is the only actionable one. It is printed with the claim, never judged:
		// the ownership question stays a measurement, but a reader should not have to rerun the
		// closure to find out which records it names.
		for (const row of closure.flagged.filter((claim) => claim.bucket === "unpinned").slice(0, 5))
			console.log(`  unpinned: ${row.entry} lists ${row.test}, which does not reach ${row.target}`);
	}
	return 0;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
	process.exitCode = main(process.argv.slice(2));
}
