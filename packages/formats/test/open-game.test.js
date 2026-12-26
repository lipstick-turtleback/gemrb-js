// SPDX-License-Identifier: GPL-2.0-or-later
// The short way in: a folder on disk, on GemRB's own small game that is free to share.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { MemoryFilesystem, openGame } from "@gemrb-js/formats";
import { parseBamSync } from "@gemrb-js/formats/plugins/BAMImporter/BAMImporter.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { buildBif, buildKey } from "./helpers/fixtures.js";

const FOLDER = new URL("./fixtures/gemrb-demo/", import.meta.url);
const open = () =>
	openGame(new NodeFilesystem(fileURLToPath(FOLDER)), { compression: nodeCompression });

test("a game folder is listed and read, whatever the case of the names", () => {
	const game = open();
	assert.deepEqual(
		game.list("wed"),
		["ar0100.wed"],
		"chitin.key names an ar0110.wed too, of no archive",
	);
	assert.deepEqual(game.list("BAM"), ["btnsqr.bam", "carot.bam", "swirl.bam"]);
	assert.ok(game.list().includes("ar0100.mos"));
	const onDisk = readFileSync(new URL("override/AR0100.WED", FOLDER));
	assert.deepEqual(Buffer.from(game.bytes("Ar0100.wed")), onDisk);
	assert.match(game.text("startpos.2da"), /2DA/i);
	assert.equal(game.bytes("ar9999.wed"), null);
});

test("a name without the extension of a game file is refused", () => {
	const game = open();
	assert.throws(() => game.bytes("ar0100"), /no extension/);
	assert.throws(() => game.text("ar0100.docx"), /no extension/);
});

test("a folder without chitin.key is not a game", () => {
	assert.throws(() => openGame(new MemoryFilesystem(), { log() {} }), /chitin\.key/);
});

test("what the folder reads is what the readers take", () => {
	const bam = parseBamSync({ name: "carot.bam", bytes: open().bytes("carot.bam") });
	assert.ok(bam);
});

test("a file in an archive is found, and a loose one goes before it", () => {
	const folder = new MemoryFilesystem();
	const table = 0x3f4;
	folder.addFile(
		"chitin.key",
		buildKey({
			bifs: [{ name: "data/tables.bif" }],
			resources: [
				{ ref: "FIRST", type: table, locator: 0 },
				{ ref: "SECOND", type: table, locator: 1 },
			],
		}),
	);
	folder.addFile(
		"data/tables.bif",
		buildBif({
			files: [
				{ locator: 0, type: table, data: "first in the archive" },
				{ locator: 1, type: table, data: "second in the archive" },
			],
		}),
	);
	folder.addFile("override/second.2da", "second beside it");
	const game = openGame(folder, { log() {} });
	assert.deepEqual(game.list("2da"), ["first.2da", "second.2da"]);
	assert.equal(game.text("first.2da"), "first in the archive");
	assert.equal(game.text("SECOND.2DA"), "second beside it");
});

test("reading a game loads nothing of the engine", () => {
	const script = `
		import { registerHooks } from "node:module";
		registerHooks({
			resolve(name, context, next) {
				const found = next(name, context);
				if (/packages\\/engine\\//.test(found.url)) throw new Error("the engine was asked for " + found.url);
				return found;
			},
		});
		const { openGame } = await import("@gemrb-js/formats");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		await import("@gemrb-js/platform-node/compression");
		console.log(openGame(new NodeFilesystem(${JSON.stringify(fileURLToPath(FOLDER))})).list("wed").join());
	`;
	const run = spawnSync(
		process.execPath,
		["--max-old-space-size=256", "--input-type=module", "-e", script],
		{ cwd: import.meta.dirname, encoding: "utf8" },
	);
	assert.equal(run.stderr, "");
	assert.equal(run.stdout.trim().split("\n").at(-1), "ar0100.wed");
});
