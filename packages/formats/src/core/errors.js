// GemRB port metadata (generated)
// Upstream: includes/errors.h
// Purpose: errors declarations for shared engine declarations and types.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB includes/errors.h (round 309, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later

/** GEM_OK / GEM_ERROR / GEM_EOF (errors.h:11–13). */
export const GEM_OK = 0;
export const GEM_ERROR = -1;
export const GEM_EOF = -2;

// Port additions (JS exceptions for loud, precise parser failures; GemRB returns
// GEM_ERROR codes). Absorbed from @grb/core binary/errors.js so the decoders throw
// from the engine's errors module rather than a separate core package.

/** Malformed or truncated binary input (bad offsets, counts, sizes, signatures). */
export class BinaryFormatError extends Error {
	/**
	 * @param {string} message
	 * @param {{ file?: string, offset?: number }} [context]
	 */
	constructor(message, context = {}) {
		const where = context.file ? ` in ${context.file}` : "";
		const at = context.offset !== undefined ? ` at offset 0x${context.offset.toString(16)}` : "";
		super(`${message}${where}${at}`);
		this.name = "BinaryFormatError";
		/** @type {string | undefined} */
		this.file = context.file;
		/** @type {number | undefined} */
		this.offset = context.offset;
	}
}

/** The file itself is well-formed but uses a version/variant outside the compatibility scope. */
export class UnsupportedFormatError extends Error {
	/**
	 * @param {string} message
	 * @param {{ file?: string }} [context]
	 */
	constructor(message, context = {}) {
		const where = context.file ? ` in ${context.file}` : "";
		super(`${message}${where}`);
		this.name = "UnsupportedFormatError";
		/** @type {string | undefined} */
		this.file = context.file;
	}
}
