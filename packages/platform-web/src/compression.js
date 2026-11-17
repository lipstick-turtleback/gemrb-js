/**
 * Browser CompressionService adapter. `DecompressionStream("deflate")` is
 * zlib RFC 1950 — the wrapper GemRB's compression plugin uses for BIF/MOSCV1
 * payloads; the Node adapter documents the same contract.
 *
 * @module compression
 */

/**
 * @implements {import("@grb/engine").CompressionService}
 */
export const webCompression = {
	async inflate(bytes) {
		const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
		return new Uint8Array(await new Response(stream).arrayBuffer());
	},
	async deflate(bytes) {
		const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));
		return new Uint8Array(await new Response(stream).arrayBuffer());
	},
};
