// SPDX-License-Identifier: GPL-2.0-or-later
// check-archive-index.test.js — pins the archive-index gate.
//
// The gate exists because `docs/engine/archive/README.md` drifted twice in one wave
// (six root pages and thirteen `audit-*` reports with no row at all) and every other
// gate stayed green: a page nobody links is not a broken link. The cases below build
// small fixture trees, because the real archive is already clean and a gate that has
// never seen a defect cannot be trusted to catch one.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { archivePages, indexDrift } from "./check-archive-index.mjs";

/** A fixture tree: `docs/engine/archive/` with the given files, contents as raw text. */
function tree(files) {
	const root = mkdtempSync(join(tmpdir(), "archive-index-"));
	for (const [path, body] of Object.entries(files)) {
		const full = join(root, "docs/engine/archive", path);
		mkdirSync(join(full, ".."), { recursive: true });
		writeFileSync(full, body);
	}
	return root;
}

test("a page a README links is covered, a page it does not is reported", () => {
	const root = tree({
		"README.md": "# Index\n\n- [An audit](audit-one.md)\n",
		"audit-one.md": "# One\n",
		"audit-two.md": "# Two\n",
	});
	try {
		const { covered, missing } = indexDrift(root);
		assert.deepEqual(missing, ["audit-two.md"]);
		assert.equal(covered, 2, "the README itself plus the linked report");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a linked directory covers the reports inside it", () => {
	const root = tree({
		"README.md":
			"# Index\n\n- [A review bundle](audits/audit-bundle-2026-01-01.md) · [reports](audits/audit-bundle-2026-01-01/)\n",
		"audits/audit-bundle-2026-01-01.md": "# Bundle\n",
		"audits/audit-bundle-2026-01-01/01-a.md": "# A\n",
		"audits/audit-bundle-2026-01-01/02-b.md": "# B\n",
	});
	try {
		assert.deepEqual(indexDrift(root).missing, [], "the bundle row covers its folder");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("the dated-audit policy covers a dated report and nothing else", () => {
	const root = tree({
		"README.md": "# Index\n\nHistory is listed by convention.\n",
		"audits/audit-something-2026-01-01.md": "# Dated\n",
		"audits/audit-wave4-report.md": "# Undated\n",
		"audits/note.md": "# A note\n",
	});
	try {
		assert.deepEqual(
			indexDrift(root).missing,
			["audits/audit-wave4-report.md", "audits/note.md"],
			"an undated report and a plain note both need a row",
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a nested README indexes its own subtree", () => {
	const root = tree({
		"README.md": "# Index\n\n- [Spec history](bg2ee/README.md)\n",
		"bg2ee/README.md": "# Spec\n\n- [Draft](draft.md)\n",
		"bg2ee/draft.md": "# Draft\n",
		"bg2ee/orphan.md": "# Orphan\n",
	});
	try {
		assert.deepEqual(indexDrift(root).missing, ["bg2ee/orphan.md"]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("a link inside a fence or inline code is not a row", () => {
	const root = tree({
		"README.md": "# Index\n\n```\n- [Fenced](audit-one.md)\n```\n\nSee `[inline](audit-one.md)`.\n",
		"audit-one.md": "# One\n",
	});
	try {
		assert.deepEqual(
			indexDrift(root).missing,
			["audit-one.md"],
			"markdown that only looks like a row must not satisfy the gate",
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("the real archive is fully indexed and the walk sees all of it", () => {
	const pages = archivePages();
	assert.ok(pages.length >= 200, `only ${pages.length} archive pages found`);
	const { covered, missing } = indexDrift();
	assert.deepEqual(missing, [], "every archive page is rowed, bundle-linked or dated");
	assert.equal(covered, pages.length);
});
