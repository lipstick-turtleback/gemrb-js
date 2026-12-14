// SPDX-License-Identifier: GPL-2.0-or-later
// VENDOR-DRIFT-1 — a vendored-data regeneration must be a no-op.
//
// The two generators copy GemRB's own engine tables (`unhardcoded/`, `override/`) into JS data
// modules. Each script owns everything a naive copy would lose: the SPDX line every sibling
// carries, the multi-line `{ b64 }` shape biome formats a payload to, and the hand-written pieces
// of a generated `index.js` (unhardcoded's BG:EE `skills.2da` correction and the
// `IWDEE_GUI_ART_SCALE` re-export). When one of those drifts, a regeneration rewrites files nobody
// edited — so the contract is pinned here: run each script into a scratch directory and compare
// every file it wrote with the checked-in tree, byte for byte.
//
// This test reads the vendored upstream checkout (the scripts' documented source) and runs two
// node processes, ~0.5 s in total; that is the cost of checking a generator against its output.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const ROOT = new URL("../", import.meta.url).pathname;

/**
 * Run one generator into a scratch directory and return its output, keyed by file name.
 * @param {string} script generator file under `scripts/`
 * @param {string} tree checked-in directory the generator writes
 */
function regenerate(script, tree) {
	const out = mkdtempSync(join(tmpdir(), "grb-vendor-"));
	try {
		execFileSync(process.execPath, [join(ROOT, "scripts", script), "", out], {
			cwd: ROOT,
			stdio: "pipe",
		});
		const files = readdirSync(out).sort();
		const written = Object.fromEntries(
			files.map((name) => [name, readFileSync(join(out, name), "utf8")]),
		);
		const checkedInDir = join(ROOT, tree);
		for (const name of files) {
			assert.equal(
				written[name],
				readFileSync(join(checkedInDir, name), "utf8"),
				`${tree}/${name} is what ${script} writes`,
			);
		}
		return files;
	} finally {
		rmSync(out, { recursive: true, force: true });
	}
}

test("the unhardcoded generator reproduces packages/engine/src/data/unhardcoded byte for byte", () => {
	// Every pack the script owns, `bg1` included (BG1PROF-1); `how` since UNHARDCODED-HOW-1
	// (wave 22). `iwdee.js` and
	// `iwdee-patch.js` are hand-written modules beside the outputs, which is why they are absent
	// here: the script does not write them.
	assert.deepEqual(regenerate("vendor-unhardcoded.mjs", "packages/engine/src/data/unhardcoded"), [
		"bg1.js",
		"bg2.js",
		"bg2ee.js",
		"bgee.js",
		"how.js",
		"index.js",
		"iwd.js",
		"iwd2.js",
		"pst.js",
		"shared.js",
	]);
});

test("the override generator reproduces packages/engine/src/data/override byte for byte", () => {
	// `bg1` is OVR-BG1-1 (wave 18): two resources, and the directory's CMakeLists.txt is not one.
	// `iwd`/`how` are OVR-HOW-1 (wave 22): three resources each, byte-identical to each other;
	// `pst` is its last limb (wave 23): seven resources, six payloads unique.
	assert.deepEqual(regenerate("vendor-override.mjs", "packages/engine/src/data/override"), [
		"bg1.js",
		"bg2.js",
		"bg2ee.js",
		"bgee.js",
		"how.js",
		"index.js",
		"iwd.js",
		"iwd2.js",
		"pst.js",
		"shared.js",
	]);
});
