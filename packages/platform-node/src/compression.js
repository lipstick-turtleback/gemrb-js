/**
 * zlib inflate adapter for compressed BIF archives. Node's zlib implements
 * RFC 1950 (zlib wrapper), which is what GemRB's compression plugin uses.
 *
 * Browser hosts implement the same `CompressionService` contract with
 * `DecompressionStream("deflate")`.
 */

import { promisify } from "node:util";
import { inflate } from "node:zlib";

const inflateAsync = promisify(inflate);

/** @implements {import("@grb/core").CompressionService} */
export const nodeCompression = {
	async inflate(bytes) {
		const out = await inflateAsync(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
		return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
	},
};
