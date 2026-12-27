// SPDX-License-Identifier: GPL-2.0-or-later
// ADDON-1: an expansion's ZIP in the folder `dlc` reads as a folder.
import assert from "node:assert/strict";
import test from "node:test";
import { ArchiveFilesystem, readZipTree } from "../src/core/Resources/archive-fs.js";
import { memoryRandomAccess } from "./helpers/fixtures.js";

const text = (bytes) => new TextDecoder().decode(bytes);

/** A ZIP of `[path, content, method]`; the local headers have extra bytes that the list at the end has not. */
function buildZip(files, { comment = "" } = {}) {
	const [parts, list] = [[], []];
	let at = 0;
	for (const [path, content, method = 0] of files) {
		const [name, data] = [Buffer.from(path), Buffer.from(content)];
		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt16LE(method, 8);
		local.writeUInt16LE(name.length, 26);
		local.writeUInt16LE(5, 28);
		const central = Buffer.alloc(46);
		central.writeUInt32LE(0x02014b50, 0);
		central.writeUInt16LE(method, 10);
		central.writeUInt32LE(data.length, 20);
		central.writeUInt32LE(data.length, 24);
		central.writeUInt16LE(name.length, 28);
		central.writeUInt32LE(at, 42);
		const block = Buffer.concat([local, name, Buffer.alloc(5), data]);
		parts.push(block);
		list.push(central, name);
		at += block.length;
	}
	const central = Buffer.concat(list);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(files.length, 10);
	end.writeUInt32LE(central.length, 12);
	end.writeUInt32LE(at, 16);
	end.writeUInt16LE(comment.length, 20);
	return new Uint8Array(Buffer.concat([...parts, central, end, Buffer.from(comment)]));
}

/** A game folder in memory. */
function gameFiles(files) {
	const find = (path) => files[path.toLowerCase()];
	const isFolder = (path) =>
		Object.keys(files).some((name) => name.startsWith(`${path.toLowerCase()}/`));
	const wrote = [];
	return {
		wrote,
		openSync: (path) => {
			if (!find(path)) throw Object.assign(new Error(path), { code: "ENOENT" });
			return memoryRandomAccess(path, find(path));
		},
		existsSync: (path) => Boolean(find(path)) || isFolder(path),
		isDirectorySync: isFolder,
		listSync: (path) =>
			Object.keys(files)
				.filter((name) => name.startsWith(`${path}/`))
				.map((name) => name.slice(path.length + 1)),
		modificationTimeSync: (path) => (find(path) ? 77 : null),
		mediaUrl: (path) => `game:${path}`,
		writeFileSync: (path) => wrote.push(path),
	};
}

const sod = buildZip(
	[
		["mod.key", "KEY"],
		["Data/", ""],
		["Data/Areas.bif", "0123456789"],
		["lang/en_US/dialog.tlk", "TLK"],
		["packed.txt", "xx", 8],
	],
	{ comment: "a comment that ends the file" },
);

test("an archive in dlc is a folder; its files are read in place, whatever the case of the letters", async () => {
	const base = gameFiles({ "chitin.key": Buffer.from("own"), "dlc/sod-dlc.zip": sod });
	const files = new ArchiveFilesystem(base);
	assert.equal(files.isDirectorySync("dlc/sod-dlc.zip"), true);
	assert.deepEqual(files.listSync("dlc/SOD-DLC.zip/data"), ["Areas.bif"]);
	assert.equal(files.realNameSync("dlc/sod-dlc.zip/DATA/AREAS.BIF"), "Areas.bif");
	const bif = files.openSync("dlc/sod-dlc.zip/data/areas.BIF");
	assert.equal(bif.size, 10);
	assert.equal(text(bif.readSync(3, 4)), "3456");
	assert.equal(text(await bif.read(0, 2)), "01");
	assert.throws(() => bif.readSync(8, 3), RangeError, "not into the next file of the archive");
	assert.equal(files.modificationTimeSync("dlc/sod-dlc.zip/mod.key"), 77, "the archive's date");
	assert.equal(files.mediaUrl("dlc/sod-dlc.zip/mod.key"), null, "a browser cannot stream it");
});

test("everything outside an archive is the game's own", () => {
	const base = gameFiles({ "chitin.key": Buffer.from("own"), "dlc/sod-dlc.zip": sod });
	const files = new ArchiveFilesystem(base);
	assert.equal(text(files.openSync("chitin.key").readSync(0, 3)), "own");
	assert.deepEqual(files.listSync("dlc"), ["sod-dlc.zip"]);
	assert.equal(files.mediaUrl("movies/intro.wbm"), "game:movies/intro.wbm");
	files.writeFileSync("save/a");
	assert.deepEqual(base.wrote, ["save/a"]);
	assert.equal(files.makeDirectorySync, undefined, "what the base cannot do, this cannot");
});

test("what is not in the archive does not exist, and a compressed file is refused by name", () => {
	const files = new ArchiveFilesystem(gameFiles({ "dlc/sod-dlc.zip": sod }));
	assert.equal(files.existsSync("dlc/sod-dlc.zip/override"), false);
	assert.deepEqual(files.listSync("dlc/sod-dlc.zip/override"), []);
	assert.throws(() => files.openSync("dlc/sod-dlc.zip/none"), { code: "ENOENT" });
	assert.throws(() => files.openSync("dlc/sod-dlc.zip/packed.txt"), /packed\.txt is compressed/);
});

test("a file that is no archive, or a broken one, is a plain file", () => {
	const broken = sod.slice();
	new DataView(broken.buffer).setUint32(broken.length - 28 - 22 + 16, 3, true); // the list starts at 3
	for (const bytes of [Buffer.from("not a zip at all"), broken, new Uint8Array(0)]) {
		const files = new ArchiveFilesystem(gameFiles({ "dlc/x.zip": bytes }));
		assert.equal(files.isDirectorySync("dlc/x.zip"), false);
		assert.equal(files.existsSync("dlc/x.zip/mod.key"), false);
	}
	assert.throws(() => readZipTree(memoryRandomAccess("x.zip", broken)), /broken/);
});
