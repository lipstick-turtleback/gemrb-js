#!/usr/bin/env node
/**
 * grb — GemRB.js developer CLI.
 *
 *   grb inspect <game-path>
 *   grb export <game-path> <resref.ext> [out.png] [--frame N]
 *
 * `inspect` validates installation discovery and the full resource pipeline
 * against a directory containing a chitin.key (the GemRB demo data works and
 * is a good smoke test; a purchased BG2 install is the real target).
 * `export` decodes a graphics resource to PNG for visual inspection.
 */

import {
	composeAreaView,
	createGameSources,
	decodeBmp,
	EXT_BY_TYPE,
	encodePng,
	extToType,
	parse2da,
	parseBam,
	parseMos,
	parsePal,
	parseTis,
} from "@grb/core";
import { parseTlk } from "@grb/engine";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";

const [, , command, ...rest] = process.argv;

if (command === "export") {
	const [gamePath, resref, ...tail] = rest;
	if (!gamePath || !resref) {
		console.error("usage: grb export <game-path> <resref.ext> [out.png] [--frame N]");
		process.exit(2);
	}
	let frame = 0;
	const out = tail.find((a) => !a.startsWith("--")) ?? null;
	const fi = rest.indexOf("--frame");
	if (fi !== -1) frame = Number(rest[fi + 1]);
	await runExport(gamePath, resref, out, frame);
	process.exit(0);
}

if (command === "area") {
	const [gamePath, areaResref, outPath] = rest;
	if (!gamePath || !areaResref) {
		console.error("usage: grb area <game-path> <area.are> [out.png]");
		process.exit(2);
	}
	await runArea(gamePath, areaResref, outPath);
	process.exit(0);
}

const gamePath = rest[0];
if (command !== "inspect" || !gamePath) {
	console.error("usage: grb inspect <game-path>");
	console.error("       grb export <game-path> <resref.ext> [out.png] [--frame N]");
	console.error("       grb area <game-path> <area.are> [out.png]");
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

/**
 * Decode a graphics resource through the game pipeline and write it as PNG.
 * @param {string} gamePath
 * @param {string} resref e.g. `btnsqr.bam`, `ar0100.mos`, `ar0100.tis#12`
 * @param {string | null} outPath
 * @param {number} frameOrTile Frame (BAM) or tile (TIS) index.
 */
async function runExport(gamePath, resref, outPath, frameOrTile) {
	const filesystem = new NodeFilesystem(gamePath);
	const { scheduler } = await createGameSources(
		filesystem,
		{ gamePath: filesystem.root },
		{
			compression: nodeCompression,
		},
	);

	let name = resref;
	let tile = frameOrTile;
	const hash = name.lastIndexOf("#");
	if (hash !== -1) {
		tile = Number(name.slice(hash + 1));
		name = name.slice(0, hash);
	}
	const dot = name.lastIndexOf(".");
	if (dot <= 0) {
		console.error("resref must include an extension, e.g. btnsqr.bam");
		process.exit(1);
	}
	const base = name.slice(0, dot);
	const ext = name.slice(dot + 1).toLowerCase();
	let bytes;
	if (ext === "pal") {
		// The original engine stores palettes as loose files; there is no KEY type.
		bytes =
			(await readLoose(filesystem, `override/${name}`)) ?? (await readLoose(filesystem, name));
	} else {
		const type = extToType(ext);
		bytes = await scheduler.getBytes(base, type);
	}
	if (!bytes) {
		console.error(`${name}: not found in ${filesystem.root}`);
		process.exit(1);
	}

	let image;
	let suffix = "";
	if (ext === "bam") {
		const bam = await parseBam({ name, bytes }, { compression: nodeCompression });
		const f = bam.decodeFrame(tile);
		image = { width: f.w, height: f.h, rgba: f.rgba };
		suffix = `_f${tile}`;
	} else if (ext === "mos") {
		const mos = await parseMos({ name, bytes }, { compression: nodeCompression });
		image = mos.decode();
	} else if (ext === "tis") {
		const tis = parseTis({ name, bytes });
		const t = tis.decodeTile(tile);
		image = { width: t.size, height: t.size, rgba: t.rgba };
		suffix = `_t${tile}`;
	} else if (ext === "bmp") {
		image = decodeBmp({ name, bytes });
	} else if (ext === "pal") {
		const gp = parsePal({ name, bytes });
		// Render the 256-color table as a 16×16 swatch.
		const rgba = new Uint8Array(16 * 16 * 4);
		for (let i = 0; i < 256; i++) rgba.set(gp.palette.rgba.subarray(i * 4, i * 4 + 4), i * 4);
		image = { width: 16, height: 16, rgba };
		suffix = "_swatch";
	} else {
		console.error(`export: unsupported graphics extension .${ext} (bam, mos, tis, bmp, pal)`);
		process.exit(1);
	}

	const out = outPath ?? `${base}${suffix}.png`;
	const png = await encodePng(image, nodeCompression);
	const { writeFile } = await import("node:fs/promises");
	await writeFile(out, png);
	console.log(`${name}: ${image.width}×${image.height} → ${out} (${png.length} bytes)`);
}

/**
 * Compose an area's floor (ARE → WED → TIS) and write it as PNG.
 * @param {string} gamePath
 * @param {string} areaResref e.g. `ar0100.are`
 * @param {string | undefined} outPath
 */
async function runArea(gamePath, areaResref, outPath) {
	const filesystem = new NodeFilesystem(gamePath);
	const { scheduler } = await createGameSources(
		filesystem,
		{ gamePath: filesystem.root },
		{ compression: nodeCompression },
	);
	const name = areaResref.replace(/\.are$/i, "");
	const { are, wed, canvas } = await composeAreaView({ scheduler, name });
	const base = wed.overlays[0].tileset || wed.name;
	const out = outPath ?? `${name}_floor.png`;
	const png = await encodePng(
		{ width: canvas.width, height: canvas.height, rgba: canvas.data },
		nodeCompression,
	);
	const { writeFile } = await import("node:fs/promises");
	await writeFile(out, png);
	console.log(
		`${name}: ${wed.width}×${wed.height} tiles (${canvas.width}×${canvas.height}px), wed=${are.wedResRef}, tis=${base} → ${out} (${png.length} bytes)`,
	);
}

/** Read a loose (non-KEY) file case-insensitively; null when absent. */
async function readLoose(filesystem, relPosix) {
	const file = await filesystem.open(relPosix).catch((err) => {
		if (err.code === "ENOENT") return null;
		throw err;
	});
	if (!file) return null;
	try {
		return await file.read(0, file.size);
	} finally {
		await file.close();
	}
}
