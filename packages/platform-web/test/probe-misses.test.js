// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { ImportedFilesystem } from "../src/cache-filesystem.js";
import { WebFilesystem } from "../src/filesystem.js";

test("W10-PLG-20: a swallowed probe miss reports through the host log hook", async () => {
	// r1690 W10-PLG-20 (rule 12): these catches used to be bare. A miss is still a failure.
	const lines = [];
	const root = {
		async getFileHandle() {
			throw new Error("not a file");
		},
		async getDirectoryHandle() {
			throw new Error("not a directory");
		},
		// the root lists one entry, and the handle for it refuses to open
		async *entries() {
			yield ["a", "A"];
		},
	};
	const fs = new WebFilesystem(root, { log: (level, msg) => lines.push(`${level}: ${msg}`) });
	assert.equal(await fs.resolve("a"), null);
	assert.ok(
		lines.some((l) => l.includes("not a file")),
		`the refused component is reported: ${lines.join(" | ")}`,
	);

	// the static census takes its own hook (a static has no instance `log`)
	const census = [];
	await ImportedFilesystem.list(
		async () => {
			throw new Error("storage unavailable");
		},
		{ log: (_level, msg) => census.push(msg) },
	);
	assert.ok(
		census.some((m) => m.includes("storage unavailable")),
		"a census failure is reported",
	);
});
