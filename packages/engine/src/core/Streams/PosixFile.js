// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Streams/PosixFile.cpp core/Streams/PosixFile.h
// Purpose: PosixFile implementation for binary resource stream I/O.
// Readiness: 100% (ported)
// Priority: wave 0
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Port of GemRB core/Streams/PosixFile.h (File.h interface). fopen/fread/fseek on a path become
// the injected platform filesystem's openSync + positional readSync (VFS.js binding); the file
// position is tracked here as stdio would. Deviation: OpenRW/OpenNew (cache writes, savegames)
// have no platform write seam yet and return false — FileCache keeps its cache in memory.

import { getPlatformFilesystem } from "../System/VFS.js";

export class PosixFile {
	constructor() {
		/** @type {import("../Resources/contracts.js").RandomAccessFile|null} */
		this.file = null;
		this.pos = 0;
	}

	/** Length (PosixFile.h) — file size. */
	length() {
		return this.file ? this.file.size : 0;
	}

	/** OpenRO (PosixFile.h, fopen "rb"). */
	openRO(name) {
		const fs = getPlatformFilesystem();
		if (!fs) return false;
		try {
			this.file = fs.openSync(name);
		} catch {
			this.file = null;
			return false;
		}
		this.pos = 0;
		return true;
	}

	/** OpenRW (fopen "r+b") — no platform write seam (see header). */
	openRW(_name) {
		return false;
	}

	/** OpenNew (fopen "wb") — no platform write seam (see header). */
	openNew(_name) {
		return false;
	}

	/** Read (fread) — returns the bytes read (short at EOF). */
	read(length) {
		if (!this.file) return new Uint8Array(0);
		const n = Math.max(0, Math.min(length, this.file.size - this.pos));
		const bytes = n ? this.file.readSync(this.pos, n) : new Uint8Array(0);
		this.pos += n;
		return bytes;
	}

	write(_bytes) {
		return 0;
	}

	seekStart(offset) {
		this.pos = offset;
		return true;
	}

	seekCurrent(offset) {
		this.pos += offset;
		return true;
	}

	seekEnd(offset) {
		this.pos = this.length() + offset;
		return true;
	}

	close() {
		this.file?.close?.();
		this.file = null;
		this.pos = 0;
	}
}
