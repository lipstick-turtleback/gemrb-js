// SPDX-License-Identifier: GPL-2.0-or-later
// Decision-log archive gate (AGENTS.md rule 7).
//
// Rule 7 makes `docs/engine/decisions.md` append-only and says the older entries move **verbatim**
// into `docs/engine/archive/` once the log grows past ~500–700 lines, with a row in the archive
// README. Nothing checked any of that: the log could pass 1,000 lines, or shrink because an entry
// was deleted rather than moved, and every other gate would stay green.
//
// Three laws, one gate:
//
//   1. **The ceiling.** `CEILING = 700` is the outer edge of the owner's "~500–700" (rule 7), so
//      the gate fires only past what the rule permits; the message names `MOVE_AT = 500`, the
//      point at which the archive move is *due*. A gate at 500 would fail a log the rule still
//      allows, and a gate above 700 would let the log run past what the owner wrote.
//   2. **The floor.** Entries leave the live log only by moving verbatim, so
//      `live lines + archived lines` is monotonic non-decreasing. `FLOOR.total` is that sum
//      measured when the gate landed (376 + 54,716 = 55,092): a live log that shrinks without the
//      archive growing by the same amount is an entry that was deleted, not moved. A verbatim move
//      keeps the sum identical, so this floor never needs a ratchet bump — only appends raise it.
// Rule 7's other half — "list them there" — is **not** re-checked here: `check-archive-index.mjs`
// already fails an archived page with no README row (measured: removing one `decisions/…` row
// turns it red), and `check-doc-links.mjs` already fails a row whose file is gone (measured:
// deleting the file it names reports two broken links). One home per law, so this gate owns the
// size and conservation laws only.
//
// FLOOR.live / FLOOR.archived guard the scanner itself: a run that reads 0 lines looks clean
// otherwise (the same floor discipline as check-spec-bare-cites and check-manifest-test-refs).
//
// Usage: node --max-old-space-size=1024 scripts/check-decisions-log.mjs [--root <path>]

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** The live log, relative to the repository root. */
export const LOG = "docs/engine/decisions.md";
/** Where moved entries live, and the page that indexes them (rule 7). */
export const ARCHIVE_DIR = "docs/engine/archive/decisions";

/** The outer edge of rule 7's "~500–700"; a log longer than this must be archived. */
export const CEILING = 700;
/** When the move is due — named in the message so a reader knows the rule, not just the limit. */
export const MOVE_AT = 500;

/**
 * Measured when the gate landed (wave 22): 376 live lines, 31 archived files, 54,716 archived
 * lines, sum 55,092. `total` never needs a bump after a verbatim move (the sum is conserved);
 * the two component floors only guard the scanner.
 */
export const FLOOR = { live: 300, archived: 50000, total: 55092 };

/** `wc -l`'s count: the number of newline-terminated lines. */
export const countLines = (text) => text.split("\n").length - 1;

/**
 * Audit the decision log and its archive.
 * @param {{root?: string, ceiling?: number, floor?: typeof FLOOR,
 *   read?: (path: string) => string | null, list?: (dir: string) => string[]}} [options]
 *   `read` and `list` take repository-relative paths, which keeps a fixture root honest.
 * @returns {{live: number, archived: number, total: number, files: string[],
 *   violations: {kind: string, file: string, detail: string}[]}}
 */
export function audit(options = {}) {
	const root = options.root ?? ROOT;
	const ceiling = options.ceiling ?? CEILING;
	const floor = options.floor ?? FLOOR;
	const read = options.read ?? ((path) => readFileSync(join(root, path), "utf8"));
	const list =
		options.list ??
		((dir) => {
			const full = join(root, dir);
			return existsSync(full)
				? readdirSync(full).filter((name) => name.endsWith(".md") && !name.startsWith("."))
				: [];
		});
	const violations = [];
	const push = (kind, file, detail) => violations.push({ kind, file, detail });

	const logText = read(LOG);
	const live = logText === null ? 0 : countLines(logText);
	const files = list(ARCHIVE_DIR);
	let archived = 0;
	for (const name of files) {
		const text = read(join(ARCHIVE_DIR, name));
		if (text !== null) archived += countLines(text);
	}
	const total = live + archived;

	// The scanner-broke guard comes first: a run that read nothing must not look clean.
	if (live < floor.live) push("floor-live", LOG, `only ${live} line(s) read`);
	if (archived < floor.archived)
		push("floor-archive", ARCHIVE_DIR, `only ${archived} archived line(s) read`);

	// 1. The ceiling.
	if (live > ceiling) push("over-ceiling", LOG, `${live} lines, ceiling ${ceiling}`);
	// 2. The floor: what left the log must be in the archive.
	if (total < floor.total)
		push("shrink", LOG, `${total} line(s) across log and archive, floor ${floor.total}`);

	return { live, archived, total, files, violations };
}

function main(argv) {
	const at = argv.indexOf("--root");
	const root = at >= 0 ? argv[at + 1] : ROOT;
	const result = audit({ root });
	if (result.violations.length) {
		for (const violation of result.violations) {
			if (violation.kind === "over-ceiling")
				console.error(
					`check-decisions-log: ${violation.file} is ${result.live} lines long, past the ${CEILING}-line ceiling — rule 7: at ~${MOVE_AT} lines move the older entries verbatim into ${ARCHIVE_DIR}/ (one file per date or round range, never edited) and list each file in docs/engine/archive/README.md`,
				);
			else if (violation.kind === "shrink")
				console.error(
					`check-decisions-log: ${LOG} + ${ARCHIVE_DIR}/ hold ${result.total} line(s), below the ${FLOOR.total}-line floor — entries leave the live log only by moving verbatim into the archive; a log that shrank without the archive growing lost an entry`,
				);
			else
				console.error(
					`check-decisions-log: ${violation.file}: ${violation.detail} — the reader broke, not the log`,
				);
		}
		console.error(`check-decisions-log: ${result.violations.length} violation(s)`);
		return 1;
	}
	console.log(
		`check-decisions-log: ${LOG} ${result.live}/${CEILING} line(s) (archive due at ${MOVE_AT}), ${ARCHIVE_DIR}/ ${result.files.length} file(s) / ${result.archived} line(s), total ${result.total} (floor ${FLOOR.total}), 0 violations`,
	);
	return 0;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
	process.exitCode = main(process.argv.slice(2));
}
