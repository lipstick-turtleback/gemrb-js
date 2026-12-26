#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * grb — GemRB.js developer CLI.
 *
 *   grb inspect <game-path>
 *   grb export <game-path> <resref.ext> [out.png] [--frame N]
 *   grb area <game-path> <area.are> [out.png]
 *   grb ids <game-path> <name...> [--grep REGEX]     dump IDS symbol tables
 *   grb res <game-path> <resref.ext...>              dump raw resource text (hex head if binary)
 *   grb find <game-path> <regex> [--ext EXT]         list chitin.key entries matching regex
 *   grb grep <game-path> <regex> [--ext LIST] [--max N]   search text resources' contents
 *   grb 2da <game-path> <name> [--grep R] [--row N] [--col NAME]   parse and print a 2DA table
 *
 * `inspect` validates installation discovery and the full resource pipeline
 * against a directory containing a chitin.key (the GemRB demo data works and
 * is a good smoke test; a purchased BG2 install is the real target).
 * `export` decodes a graphics resource to PNG for visual inspection.
 * `ids`/`res`/`find`/`grep`/`2da` are read-only probes over the real game
 * files — the fastest way to answer "what does the data actually say?".
 */

import {
	applyLogLevelEnv,
	BlitFlags,
	BufferFormat,
	createGameSources,
	createTilesetLoader,
	decodeBmp,
	EXT_BY_TYPE,
	encodePng,
	extToType,
	getTileMap,
	parse2da,
	parseAre,
	parseBam,
	parseIds,
	parseMos,
	parsePal,
	parseTis,
	parseTlk,
	parseWed,
	Region,
	SDL20VideoDriver,
	splitLocator,
	TILE_SIZE,
	TileMap,
	TileOverlay,
} from "@gemrb-js/engine";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { createSDL } from "@gemrb-js/sdl";

/** Extensions whose payload is plain text and safe to dump/search. */
const TEXT_EXTS = new Set(["2da", "ids", "bcs", "dlg", "ini", "bio"]);

/** Open a game folder and build the resource pipeline (scheduler + key). */
async function openSources(gamePath) {
	const filesystem = new NodeFilesystem(gamePath);
	if (!(await filesystem.exists("chitin.key"))) {
		console.error(`No chitin.key found under ${filesystem.root}`);
		process.exit(1);
	}
	const { scheduler, key } = await createGameSources(
		filesystem,
		{ gamePath: filesystem.root },
		{ compression: nodeCompression },
	);
	return { filesystem, scheduler, key };
}

/** Parse `--flag value` out of an argv tail; returns [value, remainingArgs]. */
function flagValue(args, name) {
	const i = args.indexOf(name);
	if (i === -1) return [undefined, args];
	return [args[i + 1], args.filter((_, j) => j !== i && j !== i + 1)];
}

// GRB_LOG_LEVEL is a **host** concern since r1702 J1: the engine no longer reads
// process.env, so the CLI applies it once here.
applyLogLevelEnv(process.env);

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

if (command === "ids") {
	const [gamePath, ...names] = rest;
	const [grep, args] = flagValue(names, "--grep");
	const clean = args.filter((a) => a !== gamePath);
	if (!gamePath || clean.length === 0) {
		console.error("usage: grb ids <game-path> <name...> [--grep REGEX]");
		process.exit(2);
	}
	await runIds(gamePath, clean, grep ? new RegExp(grep, "i") : null);
	process.exit(0);
}

if (command === "res") {
	const [gamePath, ...refs] = rest;
	if (!gamePath || refs.length === 0) {
		console.error("usage: grb res <game-path> <resref.ext...>");
		process.exit(2);
	}
	await runRes(gamePath, refs);
	process.exit(0);
}

if (command === "find") {
	const [gamePath, pattern, ...tail] = rest;
	const [ext] = flagValue(tail, "--ext");
	if (!gamePath || !pattern) {
		console.error("usage: grb find <game-path> <regex> [--ext EXT]");
		process.exit(2);
	}
	await runFind(gamePath, new RegExp(pattern, "i"), ext?.toLowerCase());
	process.exit(0);
}

if (command === "grep") {
	const [gamePath, pattern, ...tail] = rest;
	const [extList, t2] = flagValue(tail, "--ext");
	const [maxStr] = flagValue(t2, "--max");
	if (!gamePath || !pattern) {
		console.error("usage: grb grep <game-path> <regex> [--ext 2da,ids,...] [--max N]");
		process.exit(2);
	}
	const exts = (extList ?? "2da,ids,bcs,dlg,ini,bio").split(",").map((e) => e.trim().toLowerCase());
	await runGrep(gamePath, new RegExp(pattern, "i"), exts, Number(maxStr ?? 50));
	process.exit(0);
}

if (command === "2da") {
	const [gamePath, name, ...tail] = rest;
	const [grep, t1] = flagValue(tail, "--grep");
	const [rowStr, t2] = flagValue(t1, "--row");
	const [col] = flagValue(t2, "--col");
	if (!gamePath || !name) {
		console.error("usage: grb 2da <game-path> <name> [--grep REGEX] [--row N] [--col NAME]");
		process.exit(2);
	}
	await run2da(
		gamePath,
		name,
		grep ? new RegExp(grep, "i") : null,
		rowStr ? Number(rowStr) : null,
		col,
	);
	process.exit(0);
}

const gamePath = rest[0];
if (command !== "inspect" || !gamePath) {
	console.error("usage: grb inspect <game-path>");
	console.error("       grb export <game-path> <resref.ext> [out.png] [--frame N]");
	console.error("       grb area <game-path> <area.are> [out.png]");
	console.error("       grb ids <game-path> <name...> [--grep REGEX]");
	console.error("       grb res <game-path> <resref.ext...>");
	console.error("       grb find <game-path> <regex> [--ext EXT]");
	console.error("       grb grep <game-path> <regex> [--ext LIST] [--max N]");
	console.error("       grb 2da <game-path> <name> [--grep R] [--row N] [--col NAME]");
	process.exit(2);
}

const { filesystem, scheduler, key } = await openSources(gamePath);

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
	const { filesystem, scheduler } = await openSources(gamePath);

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
		const bam = await parseBam({ name, bytes }, { compression: nodeCompression, scheduler });
		const f = bam.decodeFrame(tile);
		image = { width: f.w, height: f.h, rgba: f.rgba };
		suffix = `_f${tile}`;
	} else if (ext === "mos") {
		const mos = await parseMos({ name, bytes }, { compression: nodeCompression, scheduler });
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
	const { scheduler } = await openSources(gamePath);
	const name = areaResref.replace(/\.are$/i, "").toUpperCase();
	// The engine's own terrain chain: the WED half of AREImporter::GetMap
	// (WEDImporter::GetTileMap, WEDImporter.cpp:151–190) into a TileMap, then
	// TileMap::DrawOverlays → TileOverlay::Draw (TileMap.cpp:143–146,
	// TileOverlay.cpp:18–95) through the ported SDL 2 video driver on the SDL
	// software renderer. `grb area` therefore shows what the game paints instead of
	// rasterizing the area a second way (r1685 W10-WORLD-5).
	const areBytes = await scheduler.getBytes(name, extToType("are"));
	if (!areBytes) throw new Error(`Area resource ${name} not found`);
	const are = parseAre({ name, bytes: areBytes });
	const wedName = (are.wedResRef || name).toUpperCase();
	const wedBytes = await scheduler.getBytes(wedName, extToType("wed"));
	if (!wedBytes) throw new Error(`WED ${wedName} (area ${name}) not found`);
	const wed = parseWed({ name: wedName, bytes: wedBytes });
	if (!wed.overlays.length) throw new Error(`WED ${wedName} has no overlay layers`);

	// Tilesets are needed synchronously by getTileMap (WEDImporter's svc callbacks, as
	// upstream's gamedata lookup is synchronous), so resolve every candidate first:
	// each overlay's tileset, its day-night `N` and rain `R` variants.
	const tilesets = createTilesetLoader({ scheduler, compression: nodeCompression });
	const tisByRef = new Map();
	const candidates = new Set();
	for (const overlay of wed.overlays) {
		const res = (overlay.tileset || wedName).toUpperCase();
		candidates.add(res);
		// AddOverlay probes the rain variant for every used layer (WEDImporter.cpp:80–91);
		// the `N` day-night variant is only probed for an extended-night load, which a
		// day render is not, so it is not preloaded here.
		if (res.length < 8) candidates.add(`${res}R`);
	}
	for (const ref of candidates) tisByRef.set(ref, await tilesets.getTis(ref));

	const SDL = createSDL({ log: (m) => console.error(`SDL: ${m}`), now: () => 0 });
	const video = new SDL20VideoDriver(SDL);
	if (video.init() !== 0) throw new Error(`SDL video init failed: ${SDL.SDL_GetError()}`);
	const width = wed.width * TILE_SIZE;
	const height = wed.height * TILE_SIZE;
	if (video.createDisplay({ w: width, h: height }, 32, false, "grb area", false) !== 0) {
		throw new Error(`SDL CreateDisplay failed: ${SDL.SDL_GetError()}`);
	}
	const buf = video.createBuffer(new Region(0, 0, width, height), BufferFormat.DISPLAY_ALPHA);
	video.pushDrawingBuffer(buf);
	buf.clear();

	const tm = new TileMap({});
	const built = getTileMap(wed, tm, {
		getTis: (ref) => tisByRef.get(ref.toUpperCase()) ?? null,
		existsTis: (ref) => Boolean(tisByRef.get(ref.toUpperCase())),
		makeOverlay: (size) => new TileOverlay(size, { videoDriver: video }),
		extendedNight: false,
	});
	if (!built) throw new Error(`WED ${wedName}: base tileset missing, no tile map (GetTileMap)`);
	tm.drawOverlays(new Region(0, 0, width, height), 0, BlitFlags.NONE);

	// Read the frame back (drawn through SDL_RenderReadPixels, SDL20Video.cpp:1035–1060).
	const shot = video.getScreenshot(new Region(0, 0, width, height), buf);
	const bgr = shot.pixels;
	const pitch = shot.pitch;
	const rgba = new Uint8Array(width * height * 4);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const s = y * pitch + x * 3;
			const d = (y * width + x) * 4;
			rgba[d] = bgr[s + 2];
			rgba[d + 1] = bgr[s + 1];
			rgba[d + 2] = bgr[s];
			rgba[d + 3] = 255;
		}
	}

	const out = outPath ?? `${name}_floor.png`;
	const png = await encodePng({ width, height, rgba }, nodeCompression);
	const { writeFile } = await import("node:fs/promises");
	await writeFile(out, png);
	console.log(
		`${name}: ${wed.width}×${wed.height} tiles (${width}×${height}px), wed=${wedName}, overlays=${wed.overlays.length}, door/anim layers drawn by TileOverlay → ${out} (${png.length} bytes)`,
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

/** Split `resref.ext` into [resref, ext]; `#N` tile suffix stays out of the resref. */
function splitResRef(ref) {
	const dot = ref.lastIndexOf(".");
	if (dot <= 0) return null;
	return [ref.slice(0, dot).replace(/#\d+$/, ""), ref.slice(dot + 1).toLowerCase()];
}

/** `grb ids` — dump one or more IDS symbol tables, optionally filtered. */
async function runIds(gamePath, names, grep) {
	const { scheduler } = await openSources(gamePath);
	const idsType = extToType("ids");
	for (const name of names) {
		const base = name.replace(/\.ids$/i, "");
		const text = await scheduler.getText(base, idsType);
		if (text == null) {
			console.log(`=== ${base}.ids: NOT FOUND`);
			continue;
		}
		const table = parseIds(text, base);
		console.log(`=== ${base}.ids: ${table.entries.length} entries`);
		for (const { value, symbol } of table.entries) {
			const line = `${value}\t${symbol}`;
			if (!grep || grep.test(line)) console.log(line);
		}
	}
}

/** `grb res` — dump raw resource contents (text dump, or a hex head for binary). */
async function runRes(gamePath, refs) {
	const { scheduler } = await openSources(gamePath);
	for (const ref of refs) {
		const split = splitResRef(ref);
		if (!split) {
			console.error(`${ref}: expected resref.ext`);
			continue;
		}
		const [base, ext] = split;
		if (TEXT_EXTS.has(ext)) {
			const text = await scheduler.getText(base, extToType(ext));
			if (text == null) console.log(`=== ${ref}: NOT FOUND`);
			else console.log(`=== ${ref} (${text.length} chars)\n${text}`);
			continue;
		}
		const bytes = await scheduler.getBytes(base, extToType(ext));
		if (!bytes) {
			console.log(`=== ${ref}: NOT FOUND`);
			continue;
		}
		const head = bytes.subarray(0, 64);
		const hex = [...head].map((b) => b.toString(16).padStart(2, "0")).join(" ");
		console.log(
			`=== ${ref}: ${bytes.length} bytes, sig ${JSON.stringify(String.fromCharCode(...bytes.subarray(0, 8)))}\n  ${hex}`,
		);
	}
}

/** `grb find` — list chitin.key entries whose `RESREF.EXT` matches the regex. */
async function runFind(gamePath, pattern, ext) {
	const { key } = await openSources(gamePath);
	let count = 0;
	for (const [mapKey, entry] of key.resources) {
		const extName = (EXT_BY_TYPE[entry.type] ?? `0x${entry.type.toString(16)}`).toLowerCase();
		if (ext && extName !== ext) continue;
		const label = `${entry.resRef}.${extName}`;
		if (!pattern.test(label)) continue;
		const bif = key.bifs[splitLocator(entry.locator).bifIndex];
		console.log(`${label.padEnd(24)} <- ${bif ? bif.name : "?"}`);
		count++;
	}
	console.log(`${count} match(es)`);
}

/** `grb grep` — search the text contents of all key resources of the given types. */
async function runGrep(gamePath, pattern, exts, max) {
	const { scheduler, key } = await openSources(gamePath);
	const types = exts.map((e) => extToType(e)).filter((t) => t !== undefined);
	let hits = 0;
	let files = 0;
	for (const [mapKey, entry] of key.resources) {
		if (!types.includes(entry.type)) continue;
		const extName = (EXT_BY_TYPE[entry.type] ?? "").toLowerCase();
		const text = scheduler.getTextSync(entry.resRef, entry.type);
		if (text == null) continue;
		files++;
		const lines = text.split(/\r?\n/);
		for (let i = 0; i < lines.length; i++) {
			if (!pattern.test(lines[i])) continue;
			console.log(`${entry.resRef}.${extName}:${i + 1}: ${lines[i].slice(0, 200)}`);
			if (++hits >= max) {
				console.log(`… stopped at --max ${max} hits (${files} files scanned so far)`);
				return;
			}
		}
	}
	console.log(`${hits} hit(s) in ${files} file(s)`);
}

/** `grb 2da` — parse a 2DA table and print its columns/rows, optionally filtered. */
async function run2da(gamePath, name, grep, row, col) {
	const { scheduler } = await openSources(gamePath);
	const base = name.replace(/\.2da$/i, "");
	const text = await scheduler.getText(base, extToType("2da"));
	if (text == null) {
		console.error(`${base}.2da: NOT FOUND`);
		process.exit(1);
	}
	const table = parse2da(text, base);
	console.log(
		`=== ${base}.2da: sig '${table.version}', default '${table.defaultValue}', ${table.rowCount} row(s)`,
	);
	console.log(`columns: ${table.columns.join(" | ")}`);
	const colIdx = col ? table.columns.findIndex((c) => c.toLowerCase() === col.toLowerCase()) : -1;
	if (col && colIdx === -1) {
		console.error(`no column '${col}' (have: ${table.columns.join(", ")})`);
		process.exit(1);
	}
	for (let i = 0; i < table.rowCount; i++) {
		if (row !== null && i !== row) continue;
		const rowName = table.rowNames[i];
		const values = table.rowValues[i];
		const line =
			colIdx >= 0
				? `${i}\t${rowName}\t${values[colIdx] ?? ""}`
				: `${i}\t${rowName}\t${values.join("\t")}`;
		if (grep && !grep.test(line)) continue;
		console.log(line);
	}
}
