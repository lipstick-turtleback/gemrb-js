// SPDX-License-Identifier: GPL-2.0-or-later
// Shared load/save for the split port ledger (the single source of truth).
//
// The ledger is split by attention level across three files in docs/engine/ledger/
// so the active work list stays small:
//   port-manifest.json            — active mechanical work (partial / not-started
//                                   port+parser files) + the index: meta, reference,
//                                   pending queue, splitTargets.
//   port-manifest.unverified.json — mechanically ported port/parser files awaiting
//                                   verification.
//   port-manifest.done.json       — verified files + host seam/replaced files (no
//                                   mechanical attention needed).
//
// loadManifest() merges the three into the single object shape the scripts expect;
// saveManifest() splits back into the buckets. Curated `entries` ride the bucket of
// their own status. port-status.md remains the one generated human-readable report.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
/** The ledger's three files, from the root of the repository: active work, waiting for a check, done. */
export const LEDGER_FILES = [
	"docs/engine/ledger/port-manifest.json",
	"docs/engine/ledger/port-manifest.unverified.json",
	"docs/engine/ledger/port-manifest.done.json",
];
export const [MANIFEST, UNVERIFIED, DONE] = LEDGER_FILES.map((file) => join(ROOT, file));

const readJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : {});
const fmt = (o) => `${JSON.stringify(o, null, "\t")}\n`;

/** Merge the three ledger files into one manifest object (files sorted by path). */
export function loadManifest() {
	const main = readJson(MANIFEST);
	const unv = readJson(UNVERIFIED);
	const done = readJson(DONE);
	const files = { ...(main.files ?? {}), ...(unv.files ?? {}), ...(done.files ?? {}) };
	return {
		...main,
		files: Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b))),
		entries: [...(main.entries ?? []), ...(unv.entries ?? []), ...(done.entries ?? [])],
	};
}

/** Attention bucket for a mechanical `files` record. */
export function fileBucket(rec) {
	if (rec.kind === "seam" || rec.kind === "replaced") return "done"; // host-side, no mechanical work
	if (rec.status === "verified") return "done";
	if (rec.status === "ported") return "unverified";
	return "active"; // partial, not-started
}

/** Attention bucket for a curated behavioral `entries` record (by its own status). */
export function entryBucket(e) {
	// `archived`: a legacy @grb/sim record whose target lived in _archive_/sim (deleted after 26dbfabf) —
	// a historical hint, not work anyone can do (wave-15 W15-33), so no attention bucket.
	if (e.status === "verified" || e.status === "archived") return "done";
	if (e.status === "ported") return "unverified";
	return "active"; // in-progress / other
}

/** Split a merged manifest back into the three ledger files. */
export function saveManifest(m) {
	const b = {
		active: { files: {}, entries: [] },
		unverified: { files: {}, entries: [] },
		done: { files: {}, entries: [] },
	};
	for (const [k, r] of Object.entries(m.files ?? {})) b[fileBucket(r)].files[k] = r;
	for (const e of m.entries ?? []) b[entryBucket(e)].entries.push(e);
	const main = {
		$comment: m.$comment,
		reference: m.reference,
		files: b.active.files,
		entries: b.active.entries,
		splitTargets: m.splitTargets,
		meta: m.meta,
		pending: m.pending,
	};
	writeFileSync(MANIFEST, fmt(main));
	writeFileSync(UNVERIFIED, fmt({ files: b.unverified.files, entries: b.unverified.entries }));
	writeFileSync(DONE, fmt({ files: b.done.files, entries: b.done.entries }));
}
