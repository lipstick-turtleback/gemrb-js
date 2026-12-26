// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Streams/DataStream.cpp:13-56
// Purpose: IE stream encryption (0xFFFF marker + 64-byte XOR key) — DataStream.cpp encryption law.
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): folded into the engine from @grb/core ---
// BinaryReader/errors imported from core transitionally; DataStream transport follows.

/**
 * Transparent resource encryption — port of GemRB
 * `Streams/DataStream.cpp:11` (`GEM_ENCRYPTION_KEY`) and
 * `Streams/DataStream.cpp:19–39` (`CheckEncrypted` / `ReadDecrypted`).
 *
 * Some shipped text resources (mainly IDS, per IESDP
 * `file_formats/ie_formats/encryption.txt`) are obfuscated with a 64-byte
 * cyclic XOR: the file starts with the magic `0xFF 0xFF`, then every
 * plaintext byte at decrypted-stream position `p` is XOR'd with
 * `KEY[p % 64]`. There is no separate header — the magic *is* the marker
 * (`CheckEncrypted` reads 2 bytes and, on a match, sets the encrypted flag
 * and shrinks the logical size by 2, i.e. the body starts right after the
 * magic and the key stream starts at logical position 0).
 *
 * Where the port applies it: GemRB calls `CheckEncrypted` inside each text
 * importer's `Open()` — `IDSImporter.cpp:15` and `2DAImporter.cpp:21` are the
 * only two call sites in the tree — so decryption is per-importer there. The
 * port keeps the same two formats and the same boundary: the resource-source
 * byte read (`core/Resources/game-sources.js` `getBytesSync`) runs
 * `decryptIfEncrypted` only when the requested type is `IE_2DA` or `IE_IDS`,
 * which is exactly the pair of importers upstream decrypts in. Binary
 * resources are never touched, and no real IE format starts with `0xFF FF` at
 * offset 0, so the marker is unambiguous — the assumption GemRB makes.
 *
 * The stream classes also keep upstream's per-stream path
 * (`DataStream.checkEncrypted`/`readDecrypted`, `DataStream.cpp:23–39`,
 * mirrored by `MemoryStream`/`SlicedStream`/`FileStream`), so a caller that
 * drives a stream directly still gets GemRB's behaviour.
 */

/** @type {Uint8Array} `DataStream.cpp:11` GEM_ENCRYPTION_KEY (matches IESDP encryption.txt byte-for-byte) */
export const GEM_ENCRYPTION_KEY = Uint8Array.from([
	0x88, 0xa8, 0x8f, 0xba, 0x8a, 0xd3, 0xb9, 0xf5, 0xed, 0xb1, 0xcf, 0xea, 0xaa, 0xe4, 0xb5, 0xfb,
	0xeb, 0x82, 0xf9, 0x90, 0xca, 0xc9, 0xb5, 0xe7, 0xdc, 0x8e, 0xb7, 0xac, 0xee, 0xf7, 0xe0, 0xca,
	0x8e, 0xea, 0xca, 0x80, 0xce, 0xc5, 0xad, 0xb7, 0xc4, 0xd0, 0x84, 0x93, 0xd5, 0xf0, 0xeb, 0xc8,
	0xb4, 0x9d, 0xcc, 0xaf, 0xa5, 0x95, 0xba, 0x99, 0x87, 0xd2, 0x9d, 0xe3, 0x91, 0xba, 0x90, 0xca,
]);

/**
 * `DataStream::CheckEncrypted` (`DataStream.cpp:19–33`): peek the first two
 * bytes; little-endian `0xFFFF` means the body is XOR-encrypted.
 * @param {Uint8Array|null|undefined} bytes
 * @returns {boolean} false for null/undefined so callers can pipe optional
 *   `getBytes` results straight through
 */
export function isEncrypted(bytes) {
	return bytes != null && bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xff;
}

/**
 * `DataStream::ReadDecrypted` (`DataStream.cpp:35–39`): XOR the body with
 * the key rotated cyclically from logical position 0.
 * @param {Uint8Array} bytes full file bytes (magic + body)
 * @returns {Uint8Array} decrypted bytes (a new array; input untouched)
 */
export function decryptEncrypted(bytes) {
	const out = new Uint8Array(bytes.length - 2);
	for (let i = 0; i < out.length; i++) {
		out[i] = bytes[i + 2] ^ GEM_ENCRYPTION_KEY[i & 63];
	}
	return out;
}

/**
 * Convenience used by the scheduler: decrypt iff the magic is present.
 * @param {Uint8Array} bytes
 * @returns {Uint8Array} `bytes` unchanged, or the decrypted copy
 */
export function decryptIfEncrypted(bytes) {
	return isEncrypted(bytes) ? decryptEncrypted(bytes) : bytes;
}
