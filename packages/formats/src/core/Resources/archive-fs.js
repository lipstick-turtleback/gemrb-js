// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart (rule 25; ADDON-1). An Enhanced Edition ships an expansion as one ZIP in the
// folder `dlc`, `dlc/sod-dlc.zip` of BG1:EE for example. GemRB cannot read it: there a player unpacks it into the game
// with a tool first. Here such an archive reads as a folder of that name, so `dlc/sod-dlc.zip/mod.key` is a file.
// Its files are stored, not compressed, so a file is a window of the archive and nothing is unpacked.
// Format: PKWARE APPNOTE.TXT 4.3.7 (local header), 4.3.12 (central directory), 4.3.16 (its end).

import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import { splitGamePath } from "./game-path.js";

/** The folder that is searched for archives. */
export const ADD_ON_FOLDER = "dlc";

const [LOCAL_FILE, CENTRAL_FILE, END] = [0x04034b50, 0x02014b50, 0x06054b50];
const [LOCAL_SIZE, CENTRAL_SIZE, END_SIZE] = [30, 46, 22];
const LONGEST_COMMENT = 0xffff;
const STORED = 0;

const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const folder = (name) => ({ name, dir: true, children: new Map() });

/** A file of the archive: a window of it. */
class StoredFile {
	constructor(archive, name, start, size) {
		Object.assign(this, { archive, name, start, size });
	}
	#at(offset, length) {
		if (offset < 0 || length < 0 || offset + length > this.size)
			throw new RangeError(`read ${length}@${offset} exceeds ${this.name} (${this.size} bytes)`);
		return this.start + offset;
	}
	readSync(offset, length) {
		return this.archive.readSync(this.#at(offset, length), length);
	}
	async read(offset, length) {
		const at = this.#at(offset, length);
		return this.archive.read ? this.archive.read(at, length) : this.archive.readSync(at, length);
	}
	willNeed(offset, length) {
		return this.archive.willNeed?.(this.#at(offset, length), length) ?? null;
	}
	/** The archive stays open for the other files. */
	close() {}
}

/**
 * The tree of files in a ZIP.
 * @param {import("./contracts.js").RandomAccessFile} file
 */
export function readZipTree(file) {
	const tail = file.readSync(
		Math.max(0, file.size - END_SIZE - LONGEST_COMMENT),
		Math.min(file.size, END_SIZE + LONGEST_COMMENT),
	);
	const end = view(tail);
	let at = tail.length - END_SIZE;
	while (at >= 0 && end.getUint32(at, true) !== END) at--;
	if (at < 0) throw new Error(`${file.name} is no ZIP archive`);
	const count = end.getUint16(at + 10, true);
	const size = end.getUint32(at + 12, true);
	const start = end.getUint32(at + 16, true);
	if (count === 0xffff || start === 0xffffffff) throw new Error(`${file.name}: ZIP64 is not read`);
	const list = file.readSync(start, size);
	const records = view(list);
	const root = folder("");
	for (let i = 0, p = 0; i < count; i++) {
		if (p + CENTRAL_SIZE > size || records.getUint32(p, true) !== CENTRAL_FILE)
			throw new Error(`${file.name}: entry ${i} of ${count} is broken`);
		const [name, extra, comment] = [28, 30, 32].map((field) => records.getUint16(p + field, true));
		const path = new TextDecoder().decode(list.subarray(p + CENTRAL_SIZE, p + CENTRAL_SIZE + name));
		const parts = splitGamePath(path);
		let node = root;
		for (const [k, part] of parts.entries()) {
			const last = k === parts.length - 1;
			let child = node.children.get(part.toLowerCase());
			if (!child) {
				child =
					last && !path.endsWith("/")
						? {
								name: part,
								dir: false,
								method: records.getUint16(p + 10, true),
								size: records.getUint32(p + 24, true),
								header: records.getUint32(p + 42, true),
							}
						: folder(part);
				node.children.set(part.toLowerCase(), child);
			}
			if (!child.dir) break;
			node = child;
		}
		p += CENTRAL_SIZE + name + extra + comment;
	}
	return root;
}

/** @implements {import("./contracts.js").GameFilesystem} */
export class ArchiveFilesystem {
	/** @param {import("./contracts.js").GameFilesystem} base the folder of the game */
	constructor(base) {
		this.base = base;
		/** @type {Map<string, {file: object, root: object} | null>} by the archive's name; null: not readable */
		this.archives = new Map();
		// What a host's filesystem can do beyond reading stays with it.
		for (const name of [
			"resolveAbsolutePathSync",
			"makeDirectorySync",
			"writeFileSync",
			"appendFileSync",
			"unlinkSync",
			"removeDirectorySync",
			"renameDirectorySync",
			"invalidate",
			"homePath",
			"userProfilePath",
		])
			if (base[name]) this[name] = (...args) => base[name](...args);
	}

	async prepareSync() {
		await this.base.prepareSync?.();
	}

	#archive(name) {
		const key = name.toLowerCase();
		if (!this.archives.has(key)) {
			let opened = null;
			const path = `${ADD_ON_FOLDER}/${name}`;
			try {
				if (this.base.existsSync(path) && !this.base.isDirectorySync(path)) {
					const file = this.base.openSync(path);
					opened = { file, root: readZipTree(file) };
				}
			} catch (err) {
				Log(LogLevel.ERROR, "ArchiveFilesystem", "{} is left out: {}", path, err?.message ?? err);
			}
			this.archives.set(key, opened);
		}
		return this.archives.get(key);
	}

	/** What a path inside an archive names; undefined for any other path, null when the archive has no such file. */
	#inside(path) {
		const [first, name, ...rest] = splitGamePath(path);
		if (first?.toLowerCase() !== ADD_ON_FOLDER || !name?.toLowerCase().endsWith(".zip"))
			return undefined;
		const archive = this.#archive(name);
		if (!archive) return undefined;
		let node = archive.root;
		for (const part of rest) {
			node = node.dir ? node.children.get(part.toLowerCase()) : undefined;
			if (!node) return null;
		}
		return { node, file: archive.file, isRoot: rest.length === 0 };
	}

	openSync(path) {
		const found = this.#inside(path);
		if (found === undefined || found?.isRoot) return this.base.openSync(path);
		if (!found || found.node.dir)
			throw Object.assign(new Error(`No such file: ${path}`), { code: "ENOENT" });
		const { node, file } = found;
		if (node.method !== STORED) throw new Error(`${path} is compressed, which is not read`);
		const local = view(file.readSync(node.header, LOCAL_SIZE));
		if (local.getUint32(0, true) !== LOCAL_FILE) throw new Error(`${path}: its header is broken`);
		const start = node.header + LOCAL_SIZE + local.getUint16(26, true) + local.getUint16(28, true);
		return new StoredFile(file, path, start, node.size);
	}

	existsSync(path) {
		const found = this.#inside(path);
		return found === undefined ? this.base.existsSync(path) : found !== null;
	}

	isDirectorySync(path) {
		const found = this.#inside(path);
		return found === undefined ? this.base.isDirectorySync(path) : Boolean(found?.node.dir);
	}

	listSync(path) {
		const found = this.#inside(path);
		if (found === undefined) return this.base.listSync(path);
		return found?.node.dir ? [...found.node.children.values()].map((child) => child.name) : [];
	}

	realNameSync(path) {
		const found = this.#inside(path);
		if (found === undefined || found?.isRoot) return this.base.realNameSync?.(path);
		return found?.node.name ?? null;
	}

	/** A file has the date of its archive. */
	modificationTimeSync(path) {
		const found = this.#inside(path);
		if (found === null) return null;
		const archive = splitGamePath(path).slice(0, 2).join("/");
		return this.base.modificationTimeSync?.(found ? archive : path) ?? null;
	}

	/** Null for a file in an archive, which has no address of its own. */
	mediaUrl(path) {
		return this.#inside(path) === undefined ? (this.base.mediaUrl?.(path) ?? null) : null;
	}

	async open(path) {
		const found = this.#inside(path);
		if (found !== undefined && !found?.isRoot) return this.openSync(path);
		return this.base.open ? this.base.open(path) : this.base.openSync(path);
	}

	async exists(path) {
		return this.base.exists ? this.base.exists(path) : this.existsSync(path);
	}

	async list(path) {
		const found = this.#inside(path);
		if (found !== undefined) return this.listSync(path);
		return this.base.list ? this.base.list(path) : this.base.listSync(path);
	}
}
