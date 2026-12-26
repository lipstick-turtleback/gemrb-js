// SPDX-License-Identifier: GPL-2.0-or-later
// The tools of the port and the versions of its packages.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { VERSION } from "@gemrb-js/engine/core/InterfaceConfig.js";
import { countMarkers } from "./verify-status-core.mjs";

test("r1693 w10-SVC-16/17/18: the dead tooling stays dead", () => {
	const mirror = readFileSync("tools/iesdp-mirror.mjs", "utf8");
	assert.match(
		mirror,
		/const OUT = "_refs_\/iesdp-master";/,
		"the IESDP corpus writes under the local-only _refs_ tree",
	);
	assert.match(mirror, /refusing to write the IESDP corpus outside _refs_\//);

	const ledger = readFileSync("scripts/port-ledger.mjs", "utf8");
	assert.equal(ledger.includes("PARSER_TARGETS["), false, "the dead upgrade table is not used");
	assert.equal(
		/existsSync\(join\(ROOT, target\)\)/.test(ledger),
		false,
		"the guard that could never fire is gone",
	);

	for (const script of ["scripts/capture-warnings.mjs"]) {
		assert.throws(
			() => readFileSync(script, "utf8"),
			{ code: "ENOENT" },
			"the sim-era probe (it imported the deleted packages/core) is gone (W10-SVC-17)",
		);
	}
});

test("r1693 w10-SVC-29: only a marker that names a real test counts as verified", () => {
	const exists = (p) => p === "r1693-wave10-services.test.js";
	const text = [
		"verified, unit-tested (r1693-wave10-services.test.js)",
		"verified, unit-tested (does-not-exist.test.js)",
		"verified, unit-tested",
		"reviewed against upstream",
		"unverified, mechanically translated",
	].join("\n");
	const counts = countMarkers(text, exists);
	assert.equal(counts.verified, 1, "only the resolvable pin counts");
	assert.equal(counts.reviewed, 1);
	assert.equal(counts.unchecked, 1);
	assert.deepEqual(
		counts.unpinned.map((p) => p.named),
		["does-not-exist.test.js", "(no test named)"],
		"unpinned markers are reported, never counted",
	);

	// The wrapped spelling (r1217) still counts, and `test/` prefixes resolve.
	assert.equal(
		countMarkers("verified,   \n * unit-tested (test/r1693-wave10-services.test.js)", () => true)
			.verified,
		1,
	);
});

test("VER-4: every package carries the version the game shows (VERNAME-1)", () => {
	const root = new URL("../", import.meta.url);
	const read = (path) => JSON.parse(readFileSync(new URL(path, root), "utf8")).version;
	for (const path of [
		"package.json",
		"package-lock.json",
		"apps/cli/package.json",
		...["engine", "sdl", "platform-node", "platform-web"].map((n) => `packages/${n}/package.json`),
	])
		assert.equal(read(path), VERSION, path);
});
