// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Shared bootstrap for the CHU window audit tooling (`tools/chu-gallery.mjs`,
 * `tools/chu-interact.mjs`).
 *
 * The point of these tools is verification: they instantiate every authored CHU
 * window record of a real installation through the *port's own* import and draw
 * path — `CHUImporter` → `GUIFactory`/`WindowManager` → `Window::WillDraw` →
 * `SDL20VideoDriver` over `@gemrb-js/sdl`'s CPU backend — and hand back raw RGBA, so a
 * reviewer can judge the pixels the engine actually produces rather than trusting
 * a description of them. Nothing here is game logic: it is a host shell, standing
 * in for `Interface` + a video device exactly as `apps/game` does.
 *
 * AGENTS.md rule 14 keeps the engine free of host concepts; this file is host
 * code and lives with the other permanent scripts, not inside `packages/engine`.
 */

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
	BitOp,
	BufferFormat,
	bootEngine,
	createWindowFromChu,
	extToType,
	LogLevel,
	loadGameFonts,
	Point,
	parseChitinKey,
	parseChu,
	Region,
	SDL20VideoDriver,
	WindowFlags,
	WindowManager,
} from "@gemrb-js/engine";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { createSDL } from "@gemrb-js/sdl";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { zlibSync } from "fflate";
import { openFontFaces } from "./chu-fonts.mjs";

/** Default install: the BG2:EE folder the real-data suite targets. */
export const DEFAULT_GAME_ROOT = gameFolder("Baldur's Gate II Enhanced Edition");

/**
 * Parse `--name value` pairs plus `--flag` booleans.
 * @param {string[]} argv
 * @param {Record<string, string|boolean>} defaults
 */
export function parseArgs(argv, defaults = {}) {
	const out = { ...defaults };
	// Only a flag GIVEN TWICE collects into an array, so `--panel a --panel b` works
	// while a flag that merely has a default stays a scalar (`--out dir` used to
	// become `[default, dir]` and broke the output path).
	const seen = new Set();
	for (let i = 0; i < argv.length; i++) {
		const token = argv[i];
		if (!token?.startsWith("--")) continue;
		const name = token.slice(2);
		const next = argv[i + 1];
		const value = next === undefined || next.startsWith("--") ? true : next;
		if (value !== true) i++;
		const key = name.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
		out[key] = seen.has(key) ? [].concat(out[key], value) : value;
		seen.add(key);
	}
	return out;
}

/* --------------------------------- PNG ---------------------------------- */

const crcTable = (() => {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		table[n] = c >>> 0;
	}
	return table;
})();

const crc32 = (bytes) => {
	let c = 0xffffffff;
	for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
};

const pngChunk = (type, data) => {
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length);
	const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(body));
	return Buffer.concat([length, body, crc]);
};

/**
 * Encode straight RGBA32 into a PNG (colour type 6, filter 0, deflate).
 * @param {Uint8Array} rgba
 * @param {number} width
 * @param {number} height
 * @returns {Buffer}
 */
export function encodePng(rgba, width, height) {
	const stride = width * 4;
	const raw = Buffer.alloc((stride + 1) * height);
	for (let y = 0; y < height; y++) {
		raw[y * (stride + 1)] = 0;
		raw.set(rgba.subarray(y * stride, y * stride + stride), y * (stride + 1) + 1);
	}
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(width, 0);
	ihdr.writeUInt32BE(height, 4);
	ihdr[8] = 8; // bit depth
	ihdr[9] = 6; // colour type: truecolour + alpha
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		pngChunk("IHDR", ihdr),
		pngChunk("IDAT", Buffer.from(zlibSync(new Uint8Array(raw), { level: 6 }))),
		pngChunk("IEND", Buffer.alloc(0)),
	]);
}

/**
 * Lay RGBA tiles out in a grid (contact sheet) so a whole CHU pack can be
 * reviewed in a handful of images.
 * @param {{rgba: Uint8Array, w: number, h: number}[]} tiles
 * @param {{maxRowWidth?: number, gutter?: number}} [opts]
 * @returns {{rgba: Uint8Array, w: number, h: number}}
 */
export function composeSheet(tiles, opts = {}) {
	const maxRowWidth = opts.maxRowWidth ?? 2048;
	const gap = opts.gutter ?? 8;
	const rows = [];
	let row = { w: 0, h: 0, tiles: [] };
	for (const tile of tiles) {
		if (row.tiles.length > 0 && row.w + tile.w + gap > maxRowWidth) {
			rows.push(row);
			row = { w: 0, h: 0, tiles: [] };
		}
		row.tiles.push(tile);
		row.w += tile.w + gap;
		row.h = Math.max(row.h, tile.h);
	}
	if (row.tiles.length > 0) rows.push(row);
	const width = Math.max(...rows.map((r) => r.w));
	const height = rows.reduce((sum, r) => sum + r.h + gap, 0) + gap;
	const sheet = new Uint8Array(width * height * 4);
	const fill = (x, y, v) => {
		const o = (y * width + x) * 4;
		sheet[o] = v;
		sheet[o + 1] = v;
		sheet[o + 2] = v;
		sheet[o + 3] = 255;
	};
	let oy = gap;
	for (const r of rows) {
		let ox = gap;
		for (const tile of r.tiles) {
			for (let y = 0; y < tile.h; y++) {
				const src = y * tile.w * 4;
				sheet.set(tile.rgba.subarray(src, src + tile.w * 4), ((oy + y) * width + ox) * 4);
			}
			// a dark gutter keeps neighbouring windows separable by eye
			for (let y = 0; y < tile.h + gap; y++)
				for (let x = 0; x < 4; x++) fill(ox + tile.w + x, oy + y, 40);
			ox += tile.w + gap;
		}
		oy += r.h + gap;
	}
	return { rgba: sheet, w: width, h: height };
}

/* -------------------------------- harness -------------------------------- */

/**
 * Logger that keeps the engine's own diagnostics instead of discarding them:
 * `Log(ERROR, "CHUImporter", "…: missing BAM '…'")` is exactly the evidence a
 * look audit needs (a control whose art the install does not have), and rule 12
 * forbids swallowing it.
 *
 * The shape is the one `MainLogger.logTo` drives (MainLogger.js:559–566): an
 * `event(level, owner, data, fmt, ...args)` method when present, else the
 * duck-typed level methods called as `(owner, fmt, ...args)`. GemRB's global
 * `Log()` reaches a host logger through `MainLoggerWriter` → `logTo`, so a
 * `logMsg(msg)`-only object silently loses the owner and the message text.
 * @param {{level: number, owner: string, message: string}[]} sink
 */
function harnessLogger(sink) {
	const record = (level, owner, fmt, args) => {
		sink.push({
			level,
			owner: String(owner ?? ""),
			message: formatPlaceholders(String(fmt ?? ""), args),
		});
		if (level <= LogLevel.ERROR)
			console.error(`${owner}: ${formatPlaceholders(String(fmt ?? ""), args)}`);
	};
	const logger = {
		event(level, owner, _data, fmt, ...args) {
			record(level, owner, fmt, args);
			return true;
		},
		log(level, owner, fmt, ...args) {
			record(level, owner, fmt, args);
			return true;
		},
		fatal(owner, fmt, ...args) {
			record(LogLevel.FATAL, owner, fmt, args);
		},
		error(owner, fmt, ...args) {
			record(LogLevel.ERROR, owner, fmt, args);
		},
		warning(owner, fmt, ...args) {
			record(LogLevel.WARNING, owner, fmt, args);
		},
		message(owner, fmt, ...args) {
			record(LogLevel.MESSAGE, owner, fmt, args);
		},
		debug(owner, fmt, ...args) {
			record(LogLevel.DEBUG, owner, fmt, args);
		},
		// faithful `Logger::logMsg` entry, used by Logging.js:115
		logMsg(msg) {
			record(msg.level, msg.owner, msg.message, []);
		},
		addLogWriter() {},
		flush() {},
		getLevel: () => LogLevel.WARNING,
		once() {},
	};
	return logger;
}

/** `{}`-substitution, mirroring Logging.js:42 (one placeholder per argument). */
function formatPlaceholders(template, args) {
	let i = 0;
	return template.replace(/\{\}/g, () => {
		const value = args[i++];
		return value === undefined ? "{}" : String(value);
	});
}

/* -------------------------------- harness -------------------------------- */

/**
 * Boot the port against a real install, with an SDL display and the game's own
 * fonts loaded (GemRB loads them in `Interface::InitVideo`; without them every
 * label renders empty and the look cannot be judged).
 * @param {{root?: string, width?: number, height?: number}} [opts]
 */
export async function openHarness(opts = {}) {
	const root = resolve(opts.root ?? DEFAULT_GAME_ROOT);
	const width = opts.width ?? 1024;
	const height = opts.height ?? 768;
	const SDL = createSDL({ now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	// The engine owns Init + CreateDisplay: bootEngine runs Interface::InitVideo and
	// Interface::CreateDisplay (Interface.cpp:458–466, 1083–1092) with the driver's own
	// screenSize. Calling them here as well built a second SDL window + renderer, and the
	// screen buffer made on the first one failed every swap with "Texture was not created
	// with this renderer" (CHU-1). The host only states the canvas size.
	video.screenSize = { w: width, h: height };
	const faces = await openFontFaces();
	video.loadFontFace = faces.loadFontFace;
	const diagnostics = [];
	const engine = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		video,
		// GemRB.cfg Width/Height = the display size (Interface.cpp:458–466), so the GUI
		// scripts' SV_WIDTH/SV_HEIGHT name the canvas the harness renders.
		config: { gamePath: root, Width: width, Height: height },
		logger: harnessLogger(diagnostics),
		getMilliseconds: () => 0,
	});
	if (!video.renderer) throw new Error("SDL display was not created by bootEngine");
	const screenBuffer = video.createBuffer(new Region(0, 0, width, height), BufferFormat.DISPLAY);
	video.pushDrawingBuffer(screenBuffer);
	await loadGameFonts({
		loadTable: (name) => engine.gameData.loadTable(name),
		loadBam: engine.cache.peekBamFont,
		getTtfBytes: (name) => engine.scheduler.getBytesSync(name, extToType("ttf")),
		video,
	});
	await faces.close();
	return { engine, video, screenBuffer, root, diagnostics, screen: { w: width, h: height } };
}

/**
 * Every CHU resource the install ships (chitin.key + loose `override/*.chu`).
 * @param {{root: string}} harness
 * @returns {Promise<string[]>} resource names, sorted
 */
export async function listChuPacks({ root }) {
	const bytes = await readFile(`${root}/chitin.key`);
	const key = await parseChitinKey({
		name: "chitin.key",
		size: bytes.length,
		read: (offset, length) => bytes.subarray(offset, offset + length),
	});
	const type = extToType("chu");
	const names = [...key.resources.keys()]
		.filter((name) => name.endsWith(`:${type}`))
		.map((name) => name.split(":")[0]);
	return [...new Set([...names, ...(await overrideChuNames(root))])].sort();
}

/**
 * Drain the diagnostics collected since `from` into plain report rows.
 * @param {{diagnostics: {level: number, owner: string, message: string}[]}} harness
 * @param {number} from
 */
export function drainDiagnostics(harness, from) {
	const rows = harness.diagnostics.slice(from).map((entry) => ({
		level: entry.level,
		owner: entry.owner,
		message: entry.message,
	}));
	harness.diagnostics.length = from;
	return rows;
}

/**
 * Parse one pack and return its window records with their control slices.
 * @param {object} engine
 * @param {string} pack
 */
export function readChu(engine, pack) {
	const bytes = engine.scheduler.getBytesSync(pack, extToType("chu"));
	if (!bytes) return null;
	return parseChu(bytes, pack);
}

/**
 * Instantiate one authored window record on a fresh manager — the same call the
 * port's own `WindowManager::LoadWindow` makes, without a GUI script.
 * @param {object} engine
 * @param {object} chu
 * @param {number} index window-record index inside the pack
 * @param {{w: number, h: number}} screen
 */
export function makeWindow(engine, chu, index, screen) {
	const { hasFeature } = engine.gameData.services;
	// One WindowManager per engine, as a boot has one (Interface.cpp builds it once). Its ctor
	// builds gameWin, whose SetVScroll(nullptr) runs before Main.py registers SBGLOB, so upstream
	// logs "missing default scrollbar template" once per boot (ScrollView.cpp:114–118, its own
	// FIXME calls it noise). A manager per window repeated that line for every record.
	// Callers close each window after use, so the shared manager holds one window at a time.
	let manager = sharedManagers.get(engine);
	if (!manager) {
		manager = new WindowManager({
			getScreenSize: () => screen,
			getMilliseconds: () => 0,
			getCursorSprite: engine.getCursorSprite,
			hasFeature,
		});
		sharedManagers.set(engine, manager);
	}
	// A record whose render threw never reached its close(); drop it so it does not draw
	// under the next window, and say so (rule 12).
	for (const stale of [...manager.windows]) {
		console.error(`chu-harness: closing window ${stale.windowId} left open by an earlier record`);
		stale.close();
	}
	const win = createWindowFromChu(chu, index, {
		gameType: engine.gameType,
		windowManager: manager,
		hasFeature,
		getAnimationFactory: engine.cache.peekBamFactory,
		getBackgroundSprite: engine.cache.peekMosSprite,
		getButtonFont: () => engine.getButtonFont?.(),
		getFont: (ref) => engine.getFont?.(ref),
		getString: (ref) => engine.getString?.(ref),
		scrollbarTemplate: engine.cache.peekScrollbarTemplate(),
	});
	if (!win) return { manager, win: null };
	win.setFrameOrigin(new Point(0, 0));
	win.setFlags(WindowFlags.Borderless, BitOp.OR);
	return { manager, win };
}

/** @type {WeakMap<object, WindowManager>} one manager per booted engine (bounded by engines) */
const sharedManagers = new WeakMap();

/**
 * Draw the manager's windows and read back RGBA of the top-left `w`×`h` region.
 * @param {{engine: object, video: object, screenBuffer: object}} harness
 * @param {object} manager
 * @param {number} w
 * @param {number} h
 * @returns {Uint8Array} RGBA32, row-major, opaque
 */
export function renderToRgba({ video, screenBuffer }, manager, w, h) {
	screenBuffer.clear();
	video.pushDrawingBuffer(screenBuffer);
	manager.drawWindows(video);
	video.swapBuffers();
	const shot = video.getScreenshot(new Region(0, 0, w, h));
	const surface = shot.getSurface();
	const { pixels, pitch } = surface;
	const rgba = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = y * pitch + x * 3; // GetScreenshot reads BGR24 (SDL20Video.cpp:733)
			const o = (y * w + x) * 4;
			rgba[o] = pixels[i + 2];
			rgba[o + 1] = pixels[i + 1];
			rgba[o + 2] = pixels[i];
			rgba[o + 3] = 255;
		}
	}
	return rgba;
}

/**
 * Write `data` to `path`, creating parent directories.
 * @param {string} path
 * @param {Buffer|string} data
 */
export async function writeOut(path, data) {
	await mkdir(dirname(resolve(path)), { recursive: true });
	await writeFile(resolve(path), data);
}

/** Loose `override/` CHU names, which chitin.key does not list. */
export async function overrideChuNames(root) {
	const files = await readdir(`${root}/override`).catch((error) => {
		if (error.code !== "ENOENT") throw error;
		return [];
	});
	return files.filter((f) => /\.chu$/i.test(f)).map((f) => f.slice(0, -4).toUpperCase());
}
