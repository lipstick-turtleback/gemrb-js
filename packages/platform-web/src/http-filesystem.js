// HTTP-backed GameFilesystem: loads a KEY'd game root served over HTTP by
// scripts/dev-web.js (GRB_DEV_GAME mount). The server resolves paths
// case-insensitively and refuses traversal, so this adapter only fetches;
// files are read whole on open and served as positional slices, matching the
// RandomAccessFile contract. Used by the browser host's ?game= mode and by
// the e2e tests — the File System Access picker stays the normal path.
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * @implements {import("@grb/engine").GameFilesystem}
 */
export class HttpFilesystem {
	/** @param {string} baseUrl e.g. "/game" (same-origin) or an absolute URL */
	constructor(baseUrl) {
		this.base = baseUrl.replace(/\/+$/, "");
		/** @type {Map<string, Promise<Uint8Array>>} lower path → bytes */
		this.fileCache = new Map();
	}

	#url(relPosix) {
		const clean = relPosix.split("/").filter(Boolean).map(encodeURIComponent).join("/");
		return `${this.base}/${clean}`;
	}

	#key(relPosix) {
		return relPosix.toLowerCase();
	}

	/** @param {string} relPosix */
	async #bytes(relPosix) {
		const cached = this.fileCache.get(this.#key(relPosix));
		if (cached) return cached;
		const promise = fetch(this.#url(relPosix)).then(async (res) => {
			if (!res.ok) throw new Error(`HTTP ${res.status} for ${relPosix}`);
			return new Uint8Array(await res.arrayBuffer());
		});
		this.fileCache.set(this.#key(relPosix), promise);
		try {
			return await promise;
		} catch (err) {
			this.fileCache.delete(this.#key(relPosix));
			throw err;
		}
	}

	/**
	 * @param {string} relPosix
	 * @returns {Promise<import("@grb/engine").RandomAccessFile>}
	 */
	async open(relPosix) {
		// Large files (BIFs, 100+ MB): ranged reads instead of holding the whole archive.
		// Needs a server that answers `Range` (scripts/server.mjs does); falls through otherwise.
		if (!this.fileCache.has(this.#key(relPosix))) {
			try {
				const head = await fetch(this.#url(relPosix), { method: "HEAD" });
				const size = Number(head.headers.get("content-length"));
				if (head.ok && head.headers.get("accept-ranges") === "bytes" && size > 4 * 1024 * 1024) {
					const url = this.#url(relPosix);
					return {
						name: relPosix,
						size,
						async read(offset, length) {
							if (offset < 0 || length < 0 || offset + length > size) {
								throw new RangeError(
									`read ${length}@${offset} exceeds ${relPosix} (${size} bytes)`,
								);
							}
							if (length === 0) return new Uint8Array(0);
							const res = await fetch(url, {
								headers: { Range: `bytes=${offset}-${offset + length - 1}` },
							});
							if (res.status !== 206 && res.status !== 200) throw new Error(`HTTP ${res.status}`);
							const buf = new Uint8Array(await res.arrayBuffer());
							return res.status === 206 ? buf : buf.slice(offset, offset + length);
						},
						async close() {},
					};
				}
			} catch {
				// fall back to whole-file mode
			}
		}
		const data = await this.#bytes(relPosix);
		return {
			name: relPosix,
			size: data.length,
			async read(offset, length) {
				if (offset < 0 || length < 0 || offset + length > data.length) {
					throw new RangeError(
						`read ${length}@${offset} exceeds ${relPosix} (${data.length} bytes)`,
					);
				}
				return data.slice(offset, offset + length);
			},
			async close() {},
		};
	}

	/** @param {string} relPosix */
	async exists(relPosix) {
		try {
			await this.#bytes(relPosix);
			return true;
		} catch {
			return false;
		}
	}

	/** @param {string} relPosix directory to list (not recursive) */
	async list(relPosix) {
		const qs = relPosix ? `?dir=${encodeURIComponent(relPosix)}` : "";
		try {
			const res = await fetch(`${this.base}/-/ls${qs}`);
			if (!res.ok) return [];
			return await res.json();
		} catch {
			return [];
		}
	}
}
