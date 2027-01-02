// SPDX-License-Identifier: GPL-2.0-or-later

/** A folder as a browser hands it out (`FileSystemDirectoryHandle`), kept in memory: folders, files that can be written,
 * `removeEntry`.
 * @param {(name: string) => void} [checkWrite] may throw, as a full disk does */
export function fakeDir(checkWrite = () => {}) {
	const entries = new Map();
	return {
		kind: "directory",
		entries,
		async *[Symbol.asyncIterator]() {
			yield* entries;
		},
		async getDirectoryHandle(name, { create } = {}) {
			if (!entries.has(name)) {
				if (!create) throw new DOMException("Not found", "NotFoundError");
				entries.set(name, fakeDir(checkWrite));
			}
			return entries.get(name);
		},
		async getFileHandle(name, { create } = {}) {
			if (!entries.has(name)) {
				if (!create) throw new DOMException("Not found", "NotFoundError");
				const file = {
					kind: "file",
					bytes: new Uint8Array(0),
					async getFile() {
						return new Blob([file.bytes]);
					},
					async createWritable() {
						const chunks = [];
						return {
							async write(data) {
								checkWrite(name);
								chunks.push(typeof data === "string" ? new TextEncoder().encode(data) : data);
							},
							async close() {
								file.bytes = new Uint8Array(Buffer.concat(chunks));
							},
							async abort() {},
						};
					},
				};
				entries.set(name, file);
			}
			return entries.get(name);
		},
		async removeEntry(name) {
			if (!entries.delete(name)) throw new DOMException("Not found", "NotFoundError");
		},
	};
}
