/**
 * zlib inflate/deflate adapter. Node's zlib implements RFC 1950 (zlib
 * wrapper), which is what GemRB's compression plugin and our PNG encoder use.
 *
 * Browser hosts implement the same `CompressionService` contract with
 * `DecompressionStream`/`CompressionStream("deflate")`.
 */

import { promisify } from "node:util";
import { deflate, deflateSync, inflate, inflateSync } from "node:zlib";

const inflateAsync = promisify(inflate);
const deflateAsync = promisify(deflate);

/** @implements {import("@grb/engine").CompressionService} */
export const nodeCompression = {
	/** Synchronous inflate — GemRB's ZLibManager::Decompress is a blocking zlib call. */
	inflateSync(bytes) {
		const out = inflateSync(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
		return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
	},
	deflateSync(bytes) {
		const out = deflateSync(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
		return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
	},
	async inflate(bytes) {
		const out = await inflateAsync(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
		return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
	},
	async deflate(bytes) {
		const out = await deflateAsync(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
		return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
	},
};
