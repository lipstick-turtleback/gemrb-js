#!/usr/bin/env node
/**
 * grb — GemRB.js developer CLI.
 *
 *   grb inspect <game-path>
 *
 * Validates installation discovery and the full resource pipeline against a
 * directory containing a chitin.key (the GemRB demo data works and is a good
 * smoke test; a purchased BG2 install is the real target).
 */

import { createGameSources, EXT_BY_TYPE, extToType, parse2da, parseTlk } from "@grb/core";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";

const [, , command, gamePath] = process.argv;

if (command !== "inspect" || !gamePath) {
	console.error("usage: grb inspect <game-path>");
	process.exit(2);
}

const filesystem = new NodeFilesystem(gamePath);

if (!(await filesystem.exists("chitin.key"))) {
	console.error(`No chitin.key found under ${filesystem.root}`);
	process.exit(1);
}

const { scheduler, key } = await createGameSources(
	filesystem,
	{ gamePath: filesystem.root },
	{
		compression: nodeCompression,
	},
);

// Spot-check the resolution pipeline on a known table.
const mastarea = await scheduler.getText("mastarea", extToType("2da"));
if (mastarea) {
	const table = parse2da(mastarea, "mastarea");
	console.log(`mastarea.2da: ${table.rowCount} row(s) via scheduler`);
}

console.log(`Game path: ${filesystem.root}`);
console.log(`chitin.key: ${key.bifs.length} BIF(s), ${key.resourceCount} resources`);

// Archive presence report (KEYImporter::FindBIF candidates).
let foundArchives = 0;
const missing = [];
for (const bif of key.bifs) {
	const name = bif.name.replaceAll("\\", "/");
	const alternatives = [name, name.replace(/\.bif$/i, ".cbf")];
	let found = null;
	for (const base of ["", "data"]) {
		for (const alt of alternatives) {
			const rel = base === "" ? alt : `${base}/${alt}`;
			if (await filesystem.exists(rel)) {
				found = rel;
				break;
			}
		}
		if (found) break;
	}
	if (found) {
		foundArchives++;
		bif.resolvedPath = found;
	} else {
		missing.push(bif.name);
	}
}
if (key.bifs.length > 0) {
	console.log(`Archives found: ${foundArchives}/${key.bifs.length}`);
	for (const name of missing) console.log(`  missing: ${name}`);
}

// Resource census by type.
const byType = new Map();
for (const entry of key.resources.values()) {
	byType.set(entry.type, (byType.get(entry.type) ?? 0) + 1);
}
const census = [...byType.entries()].sort((a, b) => b[1] - a[1]);
if (census.length > 0) {
	console.log("Resources by type:");
	for (const [type, count] of census.slice(0, 12)) {
		console.log(`  ${String(EXT_BY_TYPE[type] ?? `0x${type.toString(16)}`).padEnd(6)} ${count}`);
	}
}

// Override census.
const overrideNames = await filesystem.list("override");
const overrideTypes = new Map();
for (const name of overrideNames) {
	const dot = name.lastIndexOf(".");
	if (dot > 0) {
		const type = extToType(name.slice(dot + 1));
		if (type !== undefined) overrideTypes.set(type, (overrideTypes.get(type) ?? 0) + 1);
	}
}
console.log(`Override: ${overrideNames.length} files (${overrideTypes.size} indexed types)`);

// TLK check — the engine loads dialog.tlk directly from the game root
// (it is not indexed by chitin.key).
let tlkFile = null;
if (await filesystem.exists("dialog.tlk")) {
	tlkFile = await filesystem.open("dialog.tlk");
}
if (tlkFile) {
	const tlk = await parseTlk(tlkFile);
	console.log(`dialog.tlk: ${tlk.count} strings`);
	const sample = await tlk.getString(0);
	if (sample) console.log(`  strref 0: ${JSON.stringify(sample.slice(0, 60))}`);
	await tlkFile.close();
} else {
	console.log("dialog.tlk: not found");
}

console.log("Resource pipeline OK.");
