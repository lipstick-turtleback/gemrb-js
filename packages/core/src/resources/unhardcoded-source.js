/**
 * Resource source backed by a compile-time static file map — the port of
 * GemRB's "GemRB Unhardcoded data" sources (Interface.cpp:395-401): the
 * engine's own distribution tables (`avatars.2da`, GUI chus, spell/pro
 * files) that are **not** part of any game install and therefore ship with
 * the runtime. The bytes are vendored verbatim under `src/data/unhardcoded/`
 * (scripts/vendor-unhardcoded.mjs; provenance + license note in
 * docs/engine/decisions.md).
 *
 * Mounted **after** every game source, so a real install's override/,
 * data/ or KEY entry always wins — exactly like GemRB ("they have a lower
 * priority than the game files and can more easily be modded",
 * Interface.cpp:393-394).
 *
 * @module resources/unhardcoded-source
 */

import { decodeBase64 } from "../binary/base64.js";
import { extToType } from "./resource-types.js";

/**
 * Map a vendored file name to the same index key DirectorySource uses.
 * @param {string} name e.g. "avatars.2da"
 */
function indexKey(name) {
	const dot = name.lastIndexOf(".");
	if (dot <= 0) return null;
	const base = name.slice(0, dot);
	const ext = name.slice(dot + 1);
	if (base.length === 0 || base.length > 8) return null;
	const type = extToType(ext);
	if (type === undefined) return null;
	return `${base.toUpperCase()}:${type}`;
}

/** Vendored text entries are guaranteed pure ASCII (enforced by the
 * generator); encode without host APIs. */
function asciiToBytes(text) {
	const out = new Uint8Array(text.length);
	for (let i = 0; i < text.length; i++) {
		const c = text.charCodeAt(i);
		if (c > 127) throw new Error(`unhardcoded: non-ASCII text entry at ${i}`);
		out[i] = c;
	}
	return out;
}

export class StaticSource {
	/**
	 * @param {string} description display name ("GemRB Unhardcoded data", …)
	 * @param {Record<string, string | { b64: string }>} files file name →
	 *   content: plain string for ASCII text files, `{ b64 }` for binaries.
	 */
	constructor(description, files) {
		this.description = description;
		this.files = files;
		/** @type {Map<string, string>} index key → file name */
		this.index = new Map();
		/** @type {Map<string, Uint8Array>} decoded bytes, built lazily */
		this.cache = new Map();
		this.scanned = false;
	}

	/** Build the lookup index once; safe to call repeatedly. */
	async scan() {
		if (this.scanned) return;
		this.scanned = true;
		for (const name of Object.keys(this.files)) {
			const key = indexKey(name);
			// First entry wins, mirroring directory iteration.
			if (key && !this.index.has(key)) this.index.set(key, name);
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
		const name = this.index.get(`${resRef.toUpperCase()}:${type}`);
		if (name === undefined) return null;
		let bytes = this.cache.get(name);
		if (bytes === undefined) {
			const entry = this.files[name];
			bytes = typeof entry === "string" ? asciiToBytes(entry) : decodeBase64(entry.b64);
			this.cache.set(name, bytes);
		}
		return bytes;
	}
}
