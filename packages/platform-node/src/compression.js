// SPDX-License-Identifier: GPL-2.0-or-later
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

/** @implements {import("@gemrb-js/formats/core/Resources/contracts.js").CompressionService} */
export const nodeCompression = {
	/** Synchronous inflate — GemRB's ZLibManager::Decompress is a blocking zlib call. */
	inflateSync(bytes) {
		const out = inflateSync(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
		return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
	},
	/** Inflate plus the number of input bytes actually consumed (zlib avail_in at
	 * Z_STREAM_END), so ZLibManager can seek unconsumed padding back. Node's zlib
	 * stops at Z_STREAM_END and reports the consumed input as engine.bytesWritten —
	 * one inflate per chunk (an earlier binary search re-inflated each chunk ~log2(n)
	 * times and ballooned test-process RSS by gigabytes, r1623). */
	inflateSyncInfo(bytes) {
		const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		const { buffer: out, engine } = inflateSync(buf, { info: true });
		return {
			out: new Uint8Array(out.buffer, out.byteOffset, out.byteLength),
			consumed: engine.bytesWritten,
		};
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
