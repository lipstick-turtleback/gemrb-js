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
	/** Inflate plus the number of input bytes actually consumed (zlib avail_in at
	 * Z_STREAM_END), so ZLibManager can seek unconsumed padding back — the
	 * minimal prefix length whose inflate succeeds, found by binary search
	 * (a truncated zlib stream throws, trailing bytes are ignored). */
	inflateSyncInfo(bytes) {
		const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		const out = inflateSync(buf);
		let lo = 0;
		let hi = buf.length;
		while (lo < hi) {
			const mid = (lo + hi) >> 1;
			let ok = true;
			try {
				inflateSync(buf.subarray(0, mid));
			} catch {
				ok = false;
			}
			if (ok) hi = mid;
			else lo = mid + 1;
		}
		return {
			out: new Uint8Array(out.buffer, out.byteOffset, out.byteLength),
			consumed: lo,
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
