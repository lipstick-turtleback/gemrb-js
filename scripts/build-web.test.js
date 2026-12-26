// The web bundle must keep modules that register themselves when they are imported.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import test from "node:test";
import * as esbuild from "esbuild";

test("a bundle that boots the engine keeps the three movie players (WEB-PLAYERS-1)", async () => {
	const out = await esbuild.build({
		stdin: {
			contents: 'import { bootEngine } from "@gemrb-js/engine"; bootEngine();',
			resolveDir: resolve(import.meta.dirname, "..", "apps", "game"),
		},
		bundle: true,
		format: "esm",
		write: false,
		metafile: true,
		logLevel: "silent",
		target: "es2022",
	});
	assert.deepEqual(
		out.warnings.map((w) => w.text),
		[],
	);
	const [bundle] = Object.values(out.metafile.outputs);
	for (const name of ["BIKPlayer", "MVEPlayer", "VLCPlayer"]) {
		const suffix = join("plugins", name, `${name}.js`);
		const input = Object.entries(bundle.inputs).find(([path]) => path.endsWith(suffix));
		assert.ok(input?.[1].bytesInOutput > 0, `${name} is in the bundle`);
	}
});
