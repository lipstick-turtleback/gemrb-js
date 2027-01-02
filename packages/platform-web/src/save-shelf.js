// SPDX-License-Identifier: GPL-2.0-or-later
// The saves in the browser's storage, of every game, without opening any of them: what the page shows before a game.
// SaveFilesystem writes them; its manifest names the files of each slot.

import { consoleLog } from "./console-log.js";
import { lockOf, MANIFEST, SAVES_FOLDER } from "./save-filesystem.js";

/** `save/000000004-Name/file`; Icewind Dale II keeps those of a party in `mpsave`. */
const IN_A_SLOT = /^((?:mp)?save)\/(\d+)-([^/]*)\/([^/]+)$/i;
/** The picture of the moment. Those of the heroes are beside it (PORTRT0.BMP and on). */
const PREVIEW = /^(?!portrt).*\.bmp$/i;
/** The map of the Throne of Bhaal: such a save is opened from that campaign (Start.js, saveWorldMapHint). */
const EXPANSION_MAP = /^worldm25\.wmp$/i;

/**
 * @typedef {object} KeptSave
 * @property {string} path of its folder, as the engine names it
 * @property {string} name given by the player
 * @property {number} time of its newest file, 0 when unknown
 * @property {string | null} preview the stored file with its picture
 * @property {boolean} expansion whether it is of the Throne of Bhaal
 */

/** @returns {KeptSave[]} the newest first */
export function slotsOf({ files }) {
	const slots = new Map();
	for (const { path, id, mtime } of files) {
		const match = IN_A_SLOT.exec(path);
		if (!match) continue;
		const [, folder, number, name, file] = match;
		const at = `${folder}/${number}-${name}`;
		const slot = slots.get(at) ?? { path: at, name, time: 0, preview: null, expansion: false };
		slots.set(at, slot);
		slot.time = Math.max(slot.time, mtime ?? 0);
		if (PREVIEW.test(file)) slot.preview = id;
		if (EXPANSION_MAP.test(file)) slot.expansion = true;
	}
	return [...slots.values()].sort((a, b) => b.time - a.time);
}

/** The manifest without one slot. What the game's own folder has under that name stays hidden, too. */
export function withoutSlot(manifest, path) {
	const gone = path.toLowerCase();
	const inside = (one) => `${one.toLowerCase()}/`.startsWith(`${gone}/`);
	return {
		...manifest,
		revision: crypto.randomUUID(),
		files: manifest.files.filter((file) => !inside(file.path)),
		dirs: manifest.dirs.filter((dir) => !inside(dir)),
		deleted: [...new Set([...manifest.deleted, gone])],
	};
}

/**
 * @param {string} game the beginning of its `installationOf`, long enough to be its own
 * @param {{root?: () => Promise<FileSystemDirectoryHandle>, log?: Function}} [options]
 */
export function openSaveShelf(
	game,
	{ root = () => navigator.storage.getDirectory(), log = consoleLog } = {},
) {
	/** @returns {Promise<FileSystemDirectoryHandle | null>} null before the first save */
	async function folder() {
		const top = await (await root()).getDirectoryHandle(SAVES_FOLDER, { create: true });
		for await (const [name, handle] of top) if (name.startsWith(game)) return handle;
		return null;
	}
	async function manifestIn(directory) {
		const handle = await directory.getFileHandle(MANIFEST).catch((error) => {
			if (error.name === "NotFoundError") return null; // opened once, never saved
			throw error;
		});
		const file = await handle?.getFile();
		return file?.size ? JSON.parse(await file.text()) : { files: [], dirs: [], deleted: [] };
	}
	return {
		async list() {
			const directory = await folder();
			return directory ? slotsOf(await manifestIn(directory)) : [];
		},
		/** @returns {Promise<Blob | null>} */
		async preview({ preview }) {
			const directory = preview && (await folder());
			return directory ? (await directory.getFileHandle(preview)).getFile() : null;
		},
		/** Only for a game that is not open in this page; one in another window is asked through the lock. */
		async remove({ path }) {
			const directory = await folder();
			if (!directory) throw new Error(`no saves of ${game}`);
			const change = async () => {
				const before = await manifestIn(directory);
				const after = withoutSlot(before, path);
				const writable = await (await directory.getFileHandle(MANIFEST)).createWritable();
				await writable.write(JSON.stringify(after));
				await writable.close();
				const kept = new Set(after.files.map(({ id }) => id));
				const gone = before.files.filter(({ id }) => !kept.has(id));
				await Promise.allSettled(gone.map(({ id }) => directory.removeEntry(id)));
				log("message", `Deleted the save ${path}`, { files: gone.length });
			};
			await (globalThis.navigator?.locks?.request(lockOf(directory.name), change) ?? change());
		},
	};
}
