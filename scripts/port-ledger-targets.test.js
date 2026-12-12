// SPDX-License-Identifier: GPL-2.0-or-later
// Gate (wave-15 W15-33, AGENTS.md rule 7): every path the split port ledger names as a
// target or test exists, and no row points into the deleted @grb/core or the live-looking
// packages/sim (archived to _archive_/sim, deleted with the whole archive after 26dbfabf). 89 rows did, so the active queue and the
// generated report described work nobody could do.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { loadManifest, ROOT } from "./manifest-io.mjs";

const PATH =
	/(?:_archive_\/sim|(?:_archive_\/)?(?:packages|apps|e2e))\/[\w./-]+\.(?:jsx|js|mjs|html)/g;

function rows() {
	const m = loadManifest();
	const out = [];
	// a `removed` row's target is a tombstone sentence naming what was deleted
	for (const e of m.entries ?? [])
		if (e.status !== "removed")
			out.push({ label: String(e.source).slice(0, 60), refs: [e.target, ...(e.tests ?? [])] });
	for (const [k, r] of Object.entries(m.files ?? {}))
		out.push({ label: k, refs: [r.target, ...(r.tests ?? [])] });
	return out;
}

test("no ledger target/test names the deleted packages/core or the archived packages/sim", () => {
	const bad = [];
	for (const { label, refs } of rows())
		for (const t of refs)
			if (t && /packages\/(?:sim|core)\//.test(String(t))) bad.push(`${label} → ${t}`);
	assert.deepEqual(bad, []);
});

test("every ledger target/test path exists on disk", () => {
	const missing = [];
	for (const { label, refs } of rows())
		for (const t of refs) {
			if (!t) continue;
			// `_archive_/…` names the deleted archive tree (last in 26dbfabf): history only.
			for (const m of String(t).matchAll(PATH))
				if (!m[0].startsWith("_archive_/") && !existsSync(join(ROOT, m[0])))
					missing.push(`${label} → ${m[0]}`);
		}
	assert.deepEqual(missing, []);
});
