/**
 * Directory resource source — port of GemRB `plugins/DirectoryImporter`
 * (loose-file sources such as `override/`).
 *
 * Files are indexed by `RESREF:TYPE` where TYPE comes from the file
 * extension table (`resource-types.js`). Names longer than 8 characters are
 * skipped because a ResRef cannot represent them (same limitation as GemRB).
 *
 * Note: GemRB's DirectoryIterator is recursive; v0 scans single directories
 * only (the demo and BG2 `override/`/`data/` are flat). Recursive listing is
 * tracked in port-manifest as an open item.
 */

import { extToType } from "./resource-types.js";

/**
 * @param {string} fileName
 * @returns {{ key: string, resRef: string, type: number }|null}
 */
export function indexableFile(fileName) {
	const dot = fileName.lastIndexOf(".");
	if (dot <= 0 || dot === fileName.length - 1) return null;
	const base = fileName.slice(0, dot);
	const ext = fileName.slice(dot + 1);
	if (base.length === 0 || base.length > 8) return null;
	const type = extToType(ext);
	if (type === undefined) return null;
	const resRef = base.toUpperCase();
	return { key: `${resRef}:${type}`, resRef, type };
}

export class DirectorySource {
	/**
	 * @param {string} description display name ("Override", "Data", …)
	 * @param {import("./contracts.js").GameFilesystem} filesystem
	 * @param {string} directory POSIX-style relative directory
	 */
	constructor(description, filesystem, directory) {
		this.description = description;
		this.filesystem = filesystem;
		this.directory = directory;
		/** @type {Map<string, string>} index key → file name (listing order) */
		this.index = new Map();
		this.scanned = false;
	}

	/** Scan the directory once; safe to call repeatedly. */
	async scan() {
		if (this.scanned) return;
		this.scanned = true;
		const names = await this.filesystem.list(this.directory);
		// Case-insensitive installs surface one file per lower-cased name;
		// first entry wins, mirroring directory iteration.
		for (const name of names) {
			const info = indexableFile(name);
			if (info && !this.index.has(info.key)) this.index.set(info.key, name);
		}
	}

	/** @param {string} resRef @param {number} type @returns {Promise<boolean>} */
	async has(resRef, type) {
		await this.scan();
		return this.index.has(`${resRef.toUpperCase()}:${type}`);
	}

	/**
	 * @param {string} resRef
	 * @param {number} type
	 * @returns {Promise<Uint8Array|null>}
	 */
	async getBytes(resRef, type) {
		await this.scan();
		const fileName = this.index.get(`${resRef.toUpperCase()}:${type}`);
		if (fileName === undefined) return null;
		const path = this.directory === "." ? fileName : `${this.directory}/${fileName}`;
		const file = await this.filesystem.open(path);
		try {
			return await file.read(0, file.size);
		} finally {
			await file.close();
		}
	}
}
