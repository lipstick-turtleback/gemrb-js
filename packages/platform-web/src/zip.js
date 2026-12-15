// SPDX-License-Identifier: GPL-2.0-or-later
// ZIP container for the host's save transfer (port addition — host tooling, no GemRB
// counterpart). GemRB reads a save from a directory (SaveGameIterator.cpp:262–299), so a
// save that has to leave the machine needs a container every OS, unpacker and NearInfinity
// can open. fflate supplies it — the same library the zlib compression seam already uses
// (platform-web/src/compression.js) — instead of a hand-rolled writer in the host.

import { unzipSync, zipSync } from "fflate";

/**
 * Pack entries into a ZIP.
 * @param {{ path: string, bytes: Uint8Array }[]} entries archive paths, `/` separated
 * @param {{ level?: number, date?: Date }} [options] `level` 0 (default) stores uncompressed
 * @returns {Uint8Array}
 */
export function packZip(entries, { level = 0, date = new Date() } = {}) {
	const files = {};
	for (const { path, bytes } of entries) files[path] = [bytes, { mtime: date }];
	return zipSync(files, { level });
}

/**
 * Unpack every file of a ZIP. Directory records are dropped (they carry no bytes), and a
 * broken archive throws — the caller names the reason (rule 12).
 * @param {Uint8Array} bytes
 * @returns {{ path: string, bytes: Uint8Array }[]}
 */
export function unpackZip(bytes) {
	const files = unzipSync(bytes);
	return Object.entries(files)
		.filter(([path]) => !path.endsWith("/"))
		.map(([path, data]) => ({ path, bytes: data }));
}
