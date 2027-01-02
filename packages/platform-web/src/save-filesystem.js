// SPDX-License-Identifier: GPL-2.0-or-later
// The synchronous VFS sees an in-memory overlay over the read-only installation.
// Publish its native save files together through an OPFS manifest after the engine
// finishes writing a slot. A copy of the same installation shares the save store.

import { normalizeGamePath } from "@gemrb-js/formats/core/Resources/game-path.js";
import { consoleLog } from "./console-log.js";

/** Shared with save-shelf.js, which shows the saves of games that are not open. */
export const MANIFEST = "__saves.json";
export const SAVES_FOLDER = "grb-saves";
export const lockOf = (namespace) => `grb-saves:${namespace}`;

/**
 * Which game these files are: the fingerprint of its `chitin.key`. Every copy of the same installation has the same one.
 * @param {import("@gemrb-js/formats/core/Resources/contracts.js").GameFilesystem} files
 */
export async function installationOf(files) {
	const key = await (files.open?.("chitin.key") ?? files.openSync("chitin.key"));
	try {
		const bytes = await (key.read?.(0, key.size) ?? key.readSync(0, key.size));
		const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
		return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
	} finally {
		await key.close?.();
	}
}

/** One path grammar for every host (audit-platform-portability UNI-1). */
const normalize = normalizeGamePath;

const lower = (path) => normalize(path).toLowerCase();
const parentOf = (path) => normalize(path).split("/").slice(0, -1).join("/");

function enoent(path) {
	const err = new Error(`No such file: ${path}`);
	err.code = "ENOENT";
	return err;
}

/** Slot folders (save/NNNNNNNNN-Name) present in an overlay, for the log. */
function slotNames({ dirs }) {
	return [...dirs.values()].filter((path) => path.split("/").length === 2).sort();
}

/** What a captured save changed relative to its base, for the log. */
function draftChanges(base, draft) {
	const changed = [...draft.files.values()].filter((file) => !file.id).map((file) => file.path);
	const removed = [...base.files.keys()].filter((key) => !draft.files.has(key));
	return {
		changedFiles: changed.length,
		removedFiles: removed.length,
		newlyHidden: [...draft.deleted].filter((key) => !base.deleted.has(key)),
		slotsBefore: slotNames(base),
		slotsAfter: slotNames(draft),
	};
}

function emptyOverlay() {
	return { revision: null, files: new Map(), dirs: new Map(), deleted: new Set() };
}

/** @implements {import("@gemrb-js/formats/core/Resources/contracts.js").GameFilesystem} */
export class SaveFilesystem {
	/**
	 * @param {import("@gemrb-js/formats/core/Resources/contracts.js").GameFilesystem} base
	 * @param {{root?: () => Promise<FileSystemDirectoryHandle>,
	 *   log?: (level: "debug"|"message"|"warning"|"error", message: string, data?: object) => void}} [options]
	 */
	constructor(base, { root = () => navigator.storage.getDirectory(), log = null } = {}) {
		this.base = base;
		this.log = log ?? consoleLog;
		this.rootProvider = root;
		this.overlay = emptyOverlay();
		this.draft = null;
		this.pendingOverlay = null;
		this.queue = Promise.resolve();
		this.preparation = null;
	}

	prepareSync() {
		this.preparation ??= this.#prepare();
		return this.preparation;
	}

	async #prepare() {
		await this.base.prepareSync?.();
		this.namespace = await installationOf(this.base);
		const top = await (await this.rootProvider()).getDirectoryHandle(SAVES_FOLDER, {
			create: true,
		});
		this.directory = await top.getDirectoryHandle(this.namespace, { create: true });
		await this.#withLock(async () => {
			this.overlay = await this.#readOverlay();
		});
		this.log("message", "Save storage ready", {
			namespace: this.namespace,
			revision: this.overlay.revision,
			slots: slotNames(this.overlay),
		});
	}

	#withLock(task) {
		// Web Locks spans tabs; the instance queue also supports single-context hosts and tests.
		return globalThis.navigator?.locks?.request(lockOf(this.namespace), task) ?? task();
	}

	async #readOverlay() {
		let manifest;
		try {
			const handle = await this.directory.getFileHandle(MANIFEST);
			const file = await handle.getFile();
			// Creating the first manifest can leave a zero-length file if its write is aborted.
			if (!file.size) return emptyOverlay();
			manifest = JSON.parse(await file.text());
		} catch (error) {
			if (error.name === "NotFoundError") return emptyOverlay();
			throw error;
		}
		const files = new Map(
			await Promise.all(
				manifest.files.map(async ({ path, id, mtime }) => {
					const key = lower(path);
					const current = this.overlay.files.get(key);
					if (current?.id === id) return [key, current];
					const handle = await this.directory.getFileHandle(id);
					const bytes = new Uint8Array(await (await handle.getFile()).arrayBuffer());
					return [key, { path, id, bytes, mtime: mtime ?? null }];
				}),
			),
		);
		return {
			revision: manifest.revision ?? null,
			files,
			dirs: new Map(manifest.dirs.map((path) => [lower(path), path])),
			deleted: new Set(manifest.deleted),
		};
	}

	async #write(name, data) {
		const handle = await this.directory.getFileHandle(name, { create: true });
		const writable = await handle.createWritable();
		try {
			await writable.write(data);
			await writable.close();
		} catch (error) {
			await writable.abort().catch((abortErr) => {
				this.log?.(
					"warning",
					`save-filesystem: abort after failed write of ${name}: ${abortErr?.message ?? abortErr}`,
				);
			});
			throw error;
		}
	}

	/** Capture a manual save after reading the current slots under the storage lock. */
	commit(save) {
		return this.#enqueue(async () => {
			const current = await this.#refresh();
			const { result, draft } = this.#capture(current, save);
			if (result === 0) await this.#publish(current, draft);
			else this.log("warning", `Engine save returned ${result}; nothing published`);
			return result;
		});
	}

	/**
	 * Capture an automatic save before the script or area transfer can continue.
	 * @param {() => number} save
	 */
	async commitNow(save) {
		if (!this.directory) throw new Error("Save storage is not ready");
		const base = this.pendingOverlay ?? this.overlay;
		const { result, draft } = this.#capture(base, save);
		if (result !== 0) {
			this.log("warning", `Engine save returned ${result}; nothing published`);
			return result;
		}

		this.pendingOverlay = draft;
		try {
			return await this.#enqueue(async () => {
				const current = await this.#refresh();
				// A stale snapshot could overwrite a slot that another tab just changed.
				if (base.revision !== current.revision) {
					this.log("error", "Save slots changed before this save could be published", {
						captured: base.revision,
						stored: current.revision,
					});
					throw new Error("Save slots changed before this save could be published");
				}
				await this.#publish(current, draft);
				return result;
			});
		} finally {
			if (this.pendingOverlay === draft) this.pendingOverlay = null;
		}
	}

	/**
	 * Debug-export seam (port addition — host tooling, no upstream counterpart): run the
	 * engine's own save writer into a throwaway draft and hand back the files it produced,
	 * *without* publishing them. The caller gets the exact bytes a real save slot would
	 * contain (GameName.sav/.gam, portraits, preview), so an external tool can read them.
	 *
	 * The draft is discarded: browser storage keeps its previous revision and the discarded
	 * slot never appears in the load window. `#capture` is synchronous, so a caller must not
	 * start this while another capture or a commit is in flight (the host serializes its
	 * save entry points; a nested capture would swap `this.draft` out from under the outer
	 * one).
	 * @param {() => number} save
	 * @returns {{ result: number, files: Map<string, Uint8Array> }} the engine result and
	 *   the new/changed files of the abandoned slot (paths keep their game-path case)
	 */
	captureSave(save) {
		const base = this.#view();
		const { result, draft } = this.#capture(base, save);
		const files = new Map();
		for (const [key, file] of draft.files) {
			// Inherited files keep the very object they had in the base state; anything the
			// save wrote is a fresh object, so identity is the delta test (a byte compare of
			// equal-length saves would be the same answer for more work).
			if (base.files.get(key)?.bytes === file.bytes) continue;
			files.set(file.path, file.bytes);
		}
		this.log("message", `Debug export captured ${files.size} file(s)`, { result });
		return { result, files };
	}

	/**
	 * Install ready-made slot files into browser storage (port addition — the import half
	 * of the debug-export seam). Paths are game paths under `save/<slot>/`; the engine then
	 * finds the slot through its ordinary SaveGameIterator scan and loads it like any save.
	 *
	 * Every path is validated before anything is written: outside the save tree, or a slot
	 * folder that already holds files, is refused and logged (rule 12) rather than silently
	 * overwriting a save the player owns.
	 * @param {{ path: string, bytes: Uint8Array }[]} entries
	 * @returns {Promise<{ slots: string[], files: number, refusal: string | null }>}
	 */
	async importSave(entries) {
		await this.prepareSync();
		const accepted = [];
		const slots = new Set();
		for (const entry of entries ?? []) {
			const path = normalizeGamePath(String(entry?.path ?? ""));
			const parts = path.split("/");
			const refusal = !path.startsWith("save/")
				? "outside the save tree"
				: path.includes("\\")
					? "a backslash is not a game-path separator"
					: parts.length < 3
						? "not a file inside a slot folder"
						: !(entry.bytes instanceof Uint8Array) || !entry.bytes.length
							? "no bytes"
							: this.existsSync(parts.slice(0, 2).join("/"))
								? `slot ${parts[1]} already exists`
								: null;
			if (refusal) {
				this.log("warning", `Import refused: ${path || "(empty path)"} (${refusal})`);
				continue;
			}
			slots.add(parts[1]);
			accepted.push({ path, bytes: entry.bytes });
		}
		if (!accepted.length) {
			return { slots: [], files: 0, refusal: "no usable save file in the bundle" };
		}
		const imported = await this.#enqueue(async () => {
			const current = await this.#refresh();
			const draft = {
				revision: crypto.randomUUID(),
				files: new Map(current.files),
				dirs: new Map(current.dirs),
				deleted: new Set(current.deleted),
			};
			for (const { path, bytes } of accepted) {
				const parts = path.split("/");
				// The slot folders must exist in the draft: SaveGameIterator::BuildSaveGame
				// walks them with DirectoryIterator, which answers from dirs/files alike, and
				// the VFS refuses a file whose parent is not a directory.
				for (let depth = 1; depth < parts.length; depth++) {
					const dir = parts.slice(0, depth).join("/");
					draft.dirs.set(lower(dir), dir);
				}
				draft.files.set(lower(path), {
					path,
					bytes: new Uint8Array(bytes),
					mtime: Date.now(),
				});
			}
			await this.#publish(current, draft);
			return accepted.length;
		});
		const names = [...slots].sort();
		this.log("message", `Imported ${imported} save file(s) as ${names.join(", ")}`, {
			slots: names,
		});
		return { slots: names, files: imported, refusal: null };
	}

	whenIdle() {
		return this.queue;
	}

	async refresh() {
		await this.#enqueue(() => this.#refresh());
	}

	#enqueue(task) {
		const work = this.queue.then(async () => {
			await this.prepareSync();
			return this.#withLock(task);
		});
		this.queue = work.catch((err) => {
			this.log?.("error", `save-filesystem: queued storage task failed: ${err?.message ?? err}`);
		});
		return work;
	}

	async #refresh() {
		this.overlay = await this.#readOverlay();
		return this.overlay;
	}

	#capture(base, save) {
		const draft = {
			revision: crypto.randomUUID(),
			files: new Map(base.files),
			dirs: new Map(base.dirs),
			deleted: new Set(base.deleted),
		};
		this.draft = draft;
		this.rejectedWrites = 0;
		try {
			const result = save();
			this.log("message", `Engine save finished with ${result}`, {
				...draftChanges(base, draft),
				rejectedWrites: this.rejectedWrites,
			});
			return { result, draft };
		} finally {
			this.draft = null;
		}
	}

	async #publish(current, draft) {
		// Each modified file gets a new name. Readers keep seeing the previous files
		// until the new manifest is committed by the OPFS writable's close().
		const created = [];
		try {
			for (const file of draft.files.values()) {
				if (file.id) continue;
				file.id = crypto.randomUUID();
				created.push(file.id);
				await this.#write(file.id, file.bytes);
			}
			const manifest = {
				revision: draft.revision,
				files: [...draft.files.values()].map(({ path, id, mtime }) => ({ path, id, mtime })),
				dirs: [...draft.dirs.values()],
				deleted: [...draft.deleted],
			};
			await this.#write(MANIFEST, JSON.stringify(manifest));
		} catch (error) {
			this.log("error", `Publishing saves failed: ${error.message}`, { created: created.length });
			await this.#removeFiles(created);
			throw error;
		}
		this.log("message", `Published save revision ${draft.revision}`, {
			newFiles: created.length,
			slots: slotNames(draft),
		});
		this.overlay = draft;
		const retained = new Set([...draft.files.values()].map((file) => file.id));
		const obsolete = [...current.files.values()]
			.map((file) => file.id)
			.filter((id) => !retained.has(id));
		await this.#removeFiles(obsolete);
	}

	async #removeFiles(names) {
		await Promise.allSettled(names.map((name) => this.directory.removeEntry(name)));
	}

	#view() {
		return this.draft ?? this.overlay;
	}

	#baseVisible(path) {
		const { deleted } = this.#view();
		if (!deleted.size) return true;
		let key = lower(path);
		while (key) {
			if (deleted.has(key)) return false;
			key = parentOf(key);
		}
		return true;
	}

	openSync(path) {
		const file = this.#view().files.get(lower(path));
		if (file) {
			const { bytes, path: name } = file;
			return {
				name,
				size: bytes.length,
				readSync(offset, length) {
					if (offset < 0 || length < 0 || offset + length > bytes.length)
						throw new RangeError(`read ${length}@${offset} out of bounds for ${name}`);
					return bytes.subarray(offset, offset + length);
				},
				close() {},
			};
		}
		if (!this.#baseVisible(path)) throw enoent(path);
		return this.base.openSync(path);
	}

	existsSync(path) {
		const key = lower(path);
		const { files, dirs } = this.#view();
		return (
			!key ||
			files.has(key) ||
			dirs.has(key) ||
			(this.#baseVisible(key) && this.base.existsSync(path))
		);
	}

	isDirectorySync(path) {
		const key = lower(path);
		return (
			!key ||
			this.#view().dirs.has(key) ||
			(this.#baseVisible(key) && this.base.isDirectorySync(path))
		);
	}

	listSync(dir) {
		const key = lower(dir);
		const { files, dirs } = this.#view();
		const names = new Map();
		if (this.#baseVisible(key)) {
			for (const name of this.base.listSync(dir)) {
				if (this.#baseVisible(key ? `${key}/${name}` : name)) names.set(name.toLowerCase(), name);
			}
		}
		const prefix = key ? `${key}/` : "";
		for (const path of [...dirs.values(), ...[...files.values()].map((file) => file.path)]) {
			if (!path.toLowerCase().startsWith(prefix)) continue;
			const name = path.slice(prefix.length).split("/")[0];
			if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
		}
		return [...names.values()];
	}

	/** The last part of the path as it is stored, in the game's own files first, as in `listSync`. */
	realNameSync(path) {
		const key = lower(path);
		const { files, dirs } = this.#view();
		const known = this.#baseVisible(key) ? this.base.realNameSync?.(path) : null;
		if (known !== null) return known;
		return (dirs.get(key) ?? files.get(key)?.path)?.split("/").at(-1) ?? null;
	}

	modificationTimeSync(path) {
		const key = lower(path);
		const file = this.#view().files.get(key);
		if (file) return file.mtime ?? null;
		if (!this.#baseVisible(key) || this.isDirectorySync(path)) return null;
		return this.base.modificationTimeSync?.(path) ?? null;
	}

	async open(path) {
		await this.prepareSync();
		if (!this.#view().files.has(lower(path)) && this.#baseVisible(path) && this.base.open)
			return this.base.open(path);
		return this.openSync(path);
	}

	async exists(path) {
		await this.prepareSync();
		return this.existsSync(path);
	}

	async list(dir) {
		await this.prepareSync();
		return this.listSync(dir);
	}

	// VFS write operations (VFS.cpp:457–520,668–686) are limited to a save in progress.
	#rejectWrite(op, path) {
		this.rejectedWrites = (this.rejectedWrites ?? 0) + 1;
		// Inside the save tree a write outside a draft is a broken save pipeline — an error.
		// Everywhere else the installation is read-only by design (GemRB.log, gemrb.ini,
		// character exports), so the refusal is a read-only mount doing its job: a warning, so
		// the console is not red at boot for the engine's expected log-file fallback (r1759b,
		// Logging.cpp:100–117 ends at "Could not create a log file, skipping!").
		const inSaveTree = lower(path).split("/")[0] === "save";
		const level = this.draft || !inSaveTree ? "warning" : "error";
		this.log(level, `${op} refused: ${path}`, {
			reason: this.draft ? "invalid target" : "no save in progress",
		});
		return false;
	}

	makeDirectorySync(path) {
		if (!this.draft) return this.#rejectWrite("makeDirectory", path);
		if (this.isDirectorySync(path)) return true;
		if (this.existsSync(path) || !this.isDirectorySync(parentOf(path)))
			return this.#rejectWrite("makeDirectory", path);
		this.draft.dirs.set(lower(path), normalize(path));
		return true;
	}

	writeFileSync(path, bytes) {
		if (!this.draft || !this.isDirectorySync(parentOf(path)) || this.isDirectorySync(path))
			return this.#rejectWrite("writeFile", path);
		const key = lower(path);
		const existing = this.draft.files.get(key);
		this.draft.files.set(key, {
			path: existing?.path ?? normalize(path),
			bytes: new Uint8Array(bytes),
			mtime: Date.now(),
		});
		return true;
	}

	/** fwrite at the file position (fopen "wb" already created the file): the GemRB.log
	 * sink appends its flushed chunks instead of rewriting the session (Logging.cpp:98–118). */
	appendFileSync(path, bytes) {
		if (!this.draft || this.isDirectorySync(path)) return this.#rejectWrite("appendFile", path);
		const key = lower(path);
		const existing = this.draft.files.get(key);
		if (!existing) return this.writeFileSync(path, bytes);
		const merged = new Uint8Array(existing.bytes.length + bytes.length);
		merged.set(existing.bytes, 0);
		merged.set(bytes, existing.bytes.length);
		this.draft.files.set(key, { path: existing.path, bytes: merged, mtime: Date.now() });
		return true;
	}

	unlinkSync(path) {
		if (!this.draft) return this.#deleteOutsideDraft("unlink", path);
		if (this.isDirectorySync(path)) return this.#rejectWrite("unlink", path);
		const key = lower(path);
		this.draft.files.delete(key);
		if (this.#baseVisible(key) && this.base.existsSync(path)) this.draft.deleted.add(key);
		return true;
	}

	removeDirectorySync(path) {
		if (!this.draft) return this.#deleteOutsideDraft("removeDirectory", path);
		if (!lower(path) || this.listSync(path).length)
			return this.#rejectWrite("removeDirectory", path);
		if (this.existsSync(path) && !this.isDirectorySync(path))
			return this.#rejectWrite("removeDirectory", path);
		const key = lower(path);
		this.draft.dirs.delete(key);
		if (this.#baseVisible(key) && this.base.isDirectorySync(path)) this.draft.deleted.add(key);
		return true;
	}

	/**
	 * A save-slot delete outside a draft: SaveGameIterator::DeleteSaveGame
	 * (SaveGameIterator.cpp:711–719) and the overwrite backup cleanup run
	 * DelTree/RemoveDirectory when no save is being written; upstream's VFS
	 * allows those deletes. This adapter restricts them to the save tree and
	 * mutates the overlay immediately; the directory removal (always last in the
	 * DelTree → RemoveDirectory pair) queues the manifest publish.
	 */
	#deleteOutsideDraft(op, path) {
		const key = lower(path);
		if (key.split("/")[0] !== "save") return this.#rejectWrite(op, path);
		if (op === "removeDirectory" && this.listSync(path).length) return this.#rejectWrite(op, path);
		const current = this.overlay;
		const draft = {
			revision: crypto.randomUUID(),
			files: new Map(current.files),
			dirs: new Map(current.dirs),
			deleted: new Set(current.deleted),
		};
		if (op === "unlink") {
			draft.files.delete(key);
			if (this.#baseVisible(key) && this.base.existsSync(path)) draft.deleted.add(key);
		} else {
			draft.dirs.delete(key);
			if (this.#baseVisible(key) && this.base.isDirectorySync(path)) draft.deleted.add(key);
			this.overlay = draft;
			this.#enqueue(async () => {
				// Capture the ownership test **before** #refresh() replaces `this.overlay`
				// (it assigns the freshly read state unconditionally), which used to make the
				// `this.overlay === draft` guard below dead: every delete then rebuilt its
				// state from the published manifest and the deleted slot came back (r1702 H6).
				const publishedMeanwhile = this.overlay !== draft;
				const fresh = await this.#refresh();
				// A queued save may have published meanwhile; re-apply the delete on that state.
				const state = (() => {
					if (!publishedMeanwhile) return draft;
					// a queued save published meanwhile; re-apply the delete on that state
					const next = {
						revision: crypto.randomUUID(),
						files: new Map(fresh.files),
						dirs: new Map(fresh.dirs),
						deleted: new Set([...fresh.deleted, key]),
					};
					next.files.delete(key);
					next.dirs.delete(key);
					return next;
				})();
				await this.#publish(fresh, state);
			});
			return true;
		}
		this.overlay = draft;
		return true;
	}

	/** Move the slot in the draft, retaining the already stored OPFS payloads. */
	renameDirectorySync(from, to) {
		const source = lower(from);
		const dest = normalize(to);
		if (
			!this.draft ||
			!source ||
			!this.isDirectorySync(from) ||
			this.existsSync(dest) ||
			!this.isDirectorySync(parentOf(dest)) ||
			lower(dest).startsWith(`${source}/`)
		)
			return false;
		const { files, dirs, deleted } = this.draft;
		const movedFiles = new Map();
		const movedDirs = new Map();
		const visit = (path, target) => {
			movedDirs.set(lower(path), target);
			for (const name of this.listSync(path)) {
				const child = `${path}/${name}`;
				const next = `${target}/${name}`;
				if (this.isDirectorySync(child)) {
					visit(child, next);
					continue;
				}
				const key = lower(child);
				const file = files.get(key);
				if (file) {
					movedFiles.set(key, { ...file, path: next });
					continue;
				}
				const original = this.base.openSync(child);
				try {
					movedFiles.set(key, {
						path: next,
						bytes: original.readSync(0, original.size),
						mtime: this.base.modificationTimeSync?.(child) ?? null,
					});
				} finally {
					original.close();
				}
			}
		};
		try {
			visit(normalize(from), dest);
		} catch (err) {
			// r1690 W10-PLG-20 (rule 12): a refused directory move says which one and why
			this.log("warning", `move ${from} -> ${to}: ${err?.message ?? err}`);
			return false;
		}
		for (const [key, path] of movedDirs) {
			dirs.delete(key);
			dirs.set(lower(path), path);
		}
		for (const [key, file] of movedFiles) {
			files.delete(key);
			files.set(lower(file.path), file);
		}
		if (this.#baseVisible(source) && this.base.isDirectorySync(from)) deleted.add(source);
		return true;
	}
}
