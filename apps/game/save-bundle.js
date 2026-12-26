// SPDX-License-Identifier: GPL-2.0-or-later
// Save-bundle layout for the Debug drawer's export/import (port addition — host tooling,
// no GemRB counterpart).
//
// The engine's save writer already produces a real save slot: `<GameName>.gam`,
// `<GameName>.sav`, the portrait BMPs, the preview and (classic games) the WMP, all under
// `save/NNNNNNNNN-Name/` (SaveGameIterator.cpp:387–450, Interface.cpp:3895–3948). That
// folder is exactly what NearInfinity and IESDP describe, so the debug export wraps those
// untouched bytes in a ZIP and nothing else: unzip it with any tool and the files inside are
// the ones the engine wrote. The import half reads the same layout, whether it came from this
// export, from a hand-zipped save folder, or from another install. No engine law is
// re-implemented here — this module only names the container and chooses a slot folder.
//
// Layout written by `buildSaveBundle`:
//   save/000000012-Export 2026-01-02 13-45-01/BALDUR.gam
//   save/…/BALDUR.sav, BALDUR.bmp, PORTRT0.bmp, …
//   debug-export.json                 (what was captured, with sizes and CRCs)
//
// `planSaveImport` accepts that layout, the same layout without the leading `save/`, and a
// ZIP of a slot's *contents* (flat file names at the root).

import { packZip, unpackZip } from "@gemrb-js/platform-web/zip";

/** Marker in `debug-export.json`; a bundle without it is still importable. */
export const BUNDLE_FORMAT = "grb-debug-save";
export const BUNDLE_VERSION = 1;
export const MANIFEST_PATH = "debug-export.json";

/** A slot folder is `fmt "{:09d}-{}"` (SaveGameIterator.cpp:556,683). */
const SLOT_FOLDER = /^(\d{9})-(.+)$/u;

/** Bounded search for a free slot folder (rule 21: a proven probe cap, not an open loop). */
const MAX_SLOT_PROBES = 10_000;

/** Characters a slot folder cannot carry (path separators, control characters). */
const UNSAFE_NAME = /[\\/:*?"<>|\p{Cc}]/gu;

const slotFolder = (index, name) => `${String(index).padStart(9, "0")}-${name}`;

/** The 9-digit index and display name of a slot folder, or null when it is not one. */
export function parseSlotFolder(folder) {
	const match = SLOT_FOLDER.exec(folder ?? "");
	if (!match) return null;
	const index = Number(match[1]);
	return Number.isSafeInteger(index) && index >= 0 ? { index, name: match[2] } : null;
}

/** A folder-safe slot name: no separators or control characters, 48 characters at most. */
export function sanitizeSlotName(name, fallback = "Imported") {
	const cleaned = String(name ?? "")
		.replace(UNSAFE_NAME, " ")
		.replace(/\s+/gu, " ")
		.trim()
		.replace(/^\.+/u, "")
		.slice(0, 48)
		.trim();
	return cleaned || fallback;
}

let crcTable = null;

/** CRC-32 of the bytes, the checksum the manifest records for each file. */
export function crc32(bytes) {
	if (!crcTable) {
		crcTable = new Int32Array(256);
		for (let n = 0; n < 256; n++) {
			let c = n;
			for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
			crcTable[n] = c;
		}
	}
	let crc = -1;
	for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
	return (crc ^ -1) >>> 0;
}

const utf8 = new TextEncoder();

/**
 * Pack the captured save files plus their manifest into one ZIP.
 * @param {{ entries: { path: string, bytes: Uint8Array }[], meta?: object | null, date?: Date }} bundle
 *   `meta: null` writes no manifest (a plain save-folder zip)
 * @returns {Uint8Array}
 */
export function buildSaveBundle({ entries, meta = {}, date = new Date() }) {
	// The manifest goes last so the save files keep their engine-written order.
	const list = meta
		? [...entries, { path: MANIFEST_PATH, bytes: manifestBytes(entries, meta, date) }]
		: entries;
	return packZip(list, { date });
}

/** `debug-export.json`: what the export captured, readable without unpacking the saves. */
function manifestBytes(entries, meta, date) {
	const manifest = {
		format: BUNDLE_FORMAT,
		version: BUNDLE_VERSION,
		createdAt: date.toISOString(),
		...meta,
		files: entries.map(({ path, bytes }) => ({
			path,
			size: bytes.length,
			crc: crc32(bytes).toString(16).padStart(8, "0"),
		})),
	};
	return utf8.encode(`${JSON.stringify(manifest, null, "\t")}\n`);
}

/**
 * Read a save bundle. The manifest is returned separately, and any file whose bytes no longer
 * match the manifest's checksum is named in `mismatched` — an analyst who edited a GAM inside
 * the archive and re-zipped it keeps the stale manifest, and the import says so instead of
 * pretending the bundle is the one that was exported.
 * @param {Uint8Array} bytes
 * @returns {Promise<{ entries: { path: string, bytes: Uint8Array }[], meta: object | null,
 *   mismatched: string[] }>}
 */
export async function readSaveBundle(bytes) {
	let files;
	try {
		files = unpackZip(bytes);
	} catch (error) {
		// rule 12: the archive is named together with the unpacker's reason, so the import's
		// single log line says what the player picked.
		throw new Error(`not a save bundle (${error?.message ?? error})`);
	}
	const entries = [];
	let meta = null;
	for (const file of files) {
		if (file.path === MANIFEST_PATH) {
			meta = parseManifest(file.bytes);
			continue;
		}
		entries.push(file);
	}
	return { entries, meta, mismatched: mismatches(entries, meta) };
}

function parseManifest(bytes) {
	try {
		return JSON.parse(new TextDecoder().decode(bytes));
	} catch (error) {
		// rule 12: exempt — this module has no logger by design (it is a pure format helper);
		// the reason travels in `unreadable` and the import logs it before it installs anything.
		return { format: BUNDLE_FORMAT, unreadable: String(error?.message ?? error) };
	}
}

/** Files whose manifest checksum no longer matches the archive's bytes. */
function mismatches(entries, meta) {
	const recorded = Array.isArray(meta?.files) ? meta.files : [];
	const byPath = new Map(recorded.map((file) => [file?.path, file]));
	const changed = [];
	for (const { path, bytes } of entries) {
		const file = byPath.get(path);
		if (!file || file.crc == null) continue;
		if (file.crc !== crc32(bytes).toString(16).padStart(8, "0")) changed.push(path);
	}
	return changed;
}

/** Archive furniture that is never part of a save: mac resource forks, hidden files. */
function isJunk(name) {
	return name === "__MACOSX" || name.startsWith(".");
}

/** Split an archive path into components, dropping a leading `save/` container root. */
function bundleParts(path) {
	const parts = path.split("/").filter((part) => part && part !== ".");
	if (parts[0]?.toLowerCase() === "save") parts.shift();
	return parts;
}

/**
 * Choose the slot folder and the `save/<folder>/…` paths an imported bundle installs.
 *
 * The source folder is kept when it is free (an exported slot re-imported elsewhere loads
 * under its own name); otherwise the next free 9-digit index is used with the same display
 * name, so an import never overwrites a save the player owns.
 * @param {{ entries: { path: string, bytes: Uint8Array }[], taken: Iterable<string>,
 *   fallbackName?: string }} input `taken` holds the slot folders that already exist
 * @returns {{ folder: string, source: string | null, files: { path: string, bytes: Uint8Array }[],
 *   others: string[], ignored: string[], refusal: string | null }}
 */
export function planSaveImport({ entries, taken, fallbackName = "Imported" }) {
	const existing = new Set([...taken].map((folder) => folder.toLowerCase()));
	const groups = new Map();
	const ignored = [];
	const loose = [];
	for (const { path, bytes } of entries) {
		const parts = bundleParts(path);
		if (!parts.length || parts.some(isJunk)) {
			ignored.push(path);
			continue;
		}
		if (parts.length === 1) loose.push({ name: parts[0], bytes });
		else {
			const folder = parts[0];
			if (!groups.has(folder)) groups.set(folder, []);
			groups.get(folder).push({ name: parts.slice(1).join("/"), bytes });
		}
	}
	const folders = [...groups.keys()].sort();
	if (!folders.length && !loose.length) {
		return { folder: "", source: null, files: [], others: [], ignored, refusal: "no files" };
	}
	// Two save slots in one archive: the first is imported, the rest are reported.
	const [source, ...others] = folders;
	const files = folders.length ? groups.get(source) : loose;
	const hasGame = files.some(({ name }) => name.toLowerCase().endsWith(".gam"));
	if (!hasGame) {
		return {
			folder: "",
			source: source ?? null,
			files: [],
			others,
			ignored,
			refusal: "the bundle holds no <GameName>.gam file",
		};
	}

	const parsed = source ? parseSlotFolder(source) : null;
	const name = sanitizeSlotName(parsed?.name ?? fallbackName);
	let folder = source && parsed && !existing.has(source.toLowerCase()) ? source : null;
	if (!folder) {
		let index = parsed?.index ?? highestIndex(existing) + 1;
		// rule 21 — bounded: at most MAX_SLOT_PROBES indices are probed, then the import is
		// refused by name instead of spinning on a full slot table.
		for (let probe = 0; probe < MAX_SLOT_PROBES; probe++, index++) {
			const candidate = slotFolder(index, name);
			if (!existing.has(candidate.toLowerCase())) {
				folder = candidate;
				break;
			}
		}
		if (!folder) {
			return {
				folder: "",
				source: source ?? null,
				files: [],
				others,
				ignored,
				refusal: `no free slot folder near '${name}'`,
			};
		}
	}
	return {
		folder,
		source: source ?? null,
		files: files.map(({ name: file, bytes }) => ({ path: `save/${folder}/${file}`, bytes })),
		others,
		ignored,
		refusal: null,
	};
}

function highestIndex(taken) {
	let highest = 0;
	for (const folder of taken) {
		const parsed = parseSlotFolder(folder);
		if (parsed && parsed.index > highest) highest = parsed.index;
	}
	return highest;
}
