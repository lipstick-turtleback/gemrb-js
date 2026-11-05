/**
 * Errors thrown by binary format parsers.
 *
 * Every parser must fail loudly and precisely on malformed input so that
 * differential tests and fuzzing report actionable locations.
 */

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
