// The CHU audit tools share one flag parser (`tools/chu-harness.mjs`). Pins the
// scalar-vs-array law: a flag that merely HAS a default must stay a scalar
// (`--out dir` used to become `[default, dir]`, which silently broke the output
// path), while a flag given twice still collects so `--panel a --panel b` works.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { parseArgs } from "../tools/chu-harness.mjs";

test("parseArgs keeps a defaulted flag scalar when it is given once", () => {
	const args = parseArgs(["--out", "grb-tmp/elsewhere", "--no-clicks"], {
		out: "grb-tmp/chu-live",
		pack: "GUIW10",
	});
	assert.equal(args.out, "grb-tmp/elsewhere", "the given value replaces the default");
	assert.equal(args.pack, "GUIW10", "an unset flag keeps its default");
	assert.equal(args.noClicks, true, "a bare flag is a boolean");
});

test("parseArgs collects a flag given twice, and leaves the default alone", () => {
	const args = parseArgs(["--panel", "mage", "--panel", "priest", "--crop", "0,0,8,8"], {
		panel: null,
	});
	assert.deepEqual(args.panel, ["mage", "priest"]);
	assert.equal(args.crop, "0,0,8,8", "a comma value stays one string");
});

test("parseArgs ignores arguments that are not flags", () => {
	const args = parseArgs(["stray", "--root", "_blobs_/game", "tail"], { root: "x" });
	assert.equal(args.root, "_blobs_/game");
	assert.equal(Object.hasOwn(args, "stray"), false);
});
