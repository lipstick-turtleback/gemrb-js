// SPDX-License-Identifier: GPL-2.0-or-later
// NodeFilesystem's write seam (VFS.cpp:439–498,637–655 over node:fs).

import assert from "node:assert/strict";
import fsSync, { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { NodeFilesystem } from "../src/filesystem.js";

test("NodeFilesystem makes directories, writes, unlinks and removes case-insensitively", (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-fs-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const fs = new NodeFilesystem(root);

	assert.equal(fs.makeDirectorySync("Save/slot"), false, "mkdir needs the parent");
	assert.equal(fs.makeDirectorySync("Save"), true);
	assert.equal(fs.makeDirectorySync("save"), true, "existing directory, any case");
	assert.equal(fs.makeDirectorySync("SAVE/000000007-One"), true);
	assert.deepEqual(fs.listSync("save"), ["000000007-One"], "listings refresh after writes");

	assert.equal(fs.writeFileSync("save/000000007-one/BALDUR.gam", Uint8Array.of(1, 2)), true);
	assert.deepEqual([...readFileSync(join(root, "Save/000000007-One/BALDUR.gam"))], [1, 2]);
	assert.equal(fs.writeFileSync("save/000000007-one/baldur.GAM", Uint8Array.of(3)), true);
	assert.deepEqual(fs.listSync("save/000000007-one"), ["BALDUR.gam"], "keeps the existing case");
	assert.equal(fs.openSync("save/000000007-one/baldur.gam").size, 1);
	assert.equal(fs.writeFileSync("nowhere/x.bin", Uint8Array.of(0)), false);

	assert.equal(fs.makeDirectorySync("Save/Occupied"), true);
	assert.equal(fs.renameDirectorySync("save/000000007-one", "save/occupied"), false);
	assert.equal(fs.renameDirectorySync("save/000000007-one", "save/000000008-One"), true);
	assert.deepEqual(fs.listSync("save/000000007-one"), []);
	assert.deepEqual(fs.listSync("save/000000008-one"), ["BALDUR.gam"]);
	assert.equal(fs.renameDirectorySync("save/000000008-one", "save/000000007-One"), true);

	assert.equal(fs.removeDirectorySync("save/000000007-one"), false, "not empty");
	assert.equal(fs.unlinkSync("save/000000007-one/baldur.gam"), true);
	assert.equal(fs.unlinkSync("save/000000007-one/baldur.gam"), true, "ENOENT counts as removed");
	assert.equal(fs.removeDirectorySync("save/000000007-one"), true);
	assert.equal(fs.existsSync("save/000000007-one"), false);
});

test("NodeFilesystem reports case-insensitive file modification times", (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-fs-mtime-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const abs = join(root, "Save", "BALDUR.bmp");
	const fs = new NodeFilesystem(root);
	assert.equal(fs.makeDirectorySync("Save"), true);
	writeFileSync(abs, Uint8Array.of(1));
	const date = new Date("2025-01-01T12:34:56.000Z");
	utimesSync(abs, date, date);
	assert.equal(fs.modificationTimeSync("SAVE/baldur.BMP"), date.getTime());
	assert.equal(fs.modificationTimeSync("save/missing.bmp"), null);
});

test("isDirectorySync logs a stat failure that is not ENOENT (wave-15 W15-08, rule 12)", (t) => {
	const root = mkdtempSync(join(tmpdir(), "grb-fs-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const lines = [];
	const fs = new NodeFilesystem(root, { log: (level, msg) => lines.push([level, msg]) });
	assert.equal(fs.makeDirectorySync("Override"), true);
	assert.equal(fs.isDirectorySync("override"), true);
	assert.equal(lines.length, 0);

	const real = fsSync.statSync;
	t.after(() => {
		fsSync.statSync = real;
	});
	fsSync.statSync = () => {
		throw Object.assign(new Error("permission denied"), { code: "EACCES" });
	};
	assert.equal(fs.isDirectorySync("override"), false);
	assert.equal(lines.length, 1, "an EACCES stat is reported");
	assert.equal(lines[0][0], "WARNING");
	assert.match(lines[0][1], /isDirectorySync override: EACCES/);

	fsSync.statSync = () => {
		throw Object.assign(new Error("gone"), { code: "ENOENT" });
	};
	assert.equal(fs.isDirectorySync("override"), false);
	assert.equal(lines.length, 1, "a vanished entry stays a plain no");
});
