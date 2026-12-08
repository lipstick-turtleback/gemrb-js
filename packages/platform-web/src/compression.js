// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Browser CompressionService adapter. `DecompressionStream("deflate")` is
 * zlib RFC 1950 — the wrapper GemRB's compression plugin uses for BIF/MOSCV1
 * payloads; the Node adapter documents the same contract.
 *
 * `inflateSync`/`deflateSync` are the synchronous zlib codec the engine's ZLibManager uses
 * (GemRB links zlib and inflates in-line); browsers have no sync zlib, so fflate supplies it.
 *
 * @module compression
 */

import { unzlibSync, zlibSync } from "fflate";

/**
 * @implements {import("@grb/engine").CompressionService}
 */
export const webCompression = {
	inflateSync(bytes) {
		return unzlibSync(bytes);
	},
	deflateSync(bytes) {
		return zlibSync(bytes);
	},
	async inflate(bytes) {
		const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
		return new Uint8Array(await new Response(stream).arrayBuffer());
	},
	async deflate(bytes) {
		const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));
		return new Uint8Array(await new Response(stream).arrayBuffer());
	},
};
