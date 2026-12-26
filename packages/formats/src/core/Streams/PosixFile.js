// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Streams/PosixFile.cpp core/Streams/PosixFile.h
// Purpose: PosixFile implementation for binary resource stream I/O.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Port of GemRB core/Streams/PosixFile.h (File.h interface). fopen/fread/fseek on a path become
// the injected platform filesystem's openSync + positional readSync (VFS.js binding); the file
// position is tracked here as stdio would. OpenRW/OpenNew keep the file in a buffer, as stdio
// buffers, and fclose hands it to the platform's writeFileSync; hosts without that seam are
// read-only and fail to open for writing like a read-only mount.

import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import { getPlatformFilesystem } from "../System/VFS.js";

export class PosixFile {
	constructor() {
		/** @type {import("../Resources/contracts.js").RandomAccessFile|null} */
		this.file = null;
		this.pos = 0;
		/** @type {{ path: string, bytes: Uint8Array, size: number, writeOnly?: boolean } | null} write buffer */
		this.out = null;
	}

	/** Length (PosixFile.cpp:33–40) — fseek to the end, ftell, then fseek back to **0**. */
	length() {
		const size = this.#size();
		this.pos = 0; // :43 fseek(file, 0, SEEK_SET)
		return size;
	}

	#size() {
		if (this.out) return this.out.size;
		return this.file ? this.file.size : 0;
	}

	/** OpenRO (PosixFile.h, fopen "rb"). */
	openRO(name) {
		const fs = getPlatformFilesystem();
		if (!fs) return false;
		try {
			this.file = fs.openSync(name);
		} catch (e) {
			// rule 12 port addition (upstream VFS.cpp:744/771 leaves this silent):
			// a refused open must name the file in the log
			Log(LogLevel.WARNING, "VFS", "Cannot open {}: {}", name, e?.message ?? e);
			this.file = null;
			return false;
		}
		this.pos = 0;
		return true;
	}

	/** OpenRW (fopen "r+b") — the existing bytes, writable. */
	openRW(name) {
		const fs = getPlatformFilesystem();
		if (!fs?.writeFileSync) {
			// r1648 W10-SVC-4: a host without the write seam used to fail silently, so a
			// save "succeeded" all the way to here and vanished. Upstream fopen returns
			// null and the caller logs; the port names the missing seam (rule 12).
			Log(LogLevel.ERROR, "VFS", "Cannot open {} for writing: no write seam", name);
			return false;
		}
		if (!this.openRO(name)) return false;
		const bytes = this.file.size
			? this.file.readSync(0, this.file.size).slice()
			: new Uint8Array(0);
		this.file.close?.();
		this.file = null;
		this.out = { path: name, bytes, size: bytes.length };
		this.pos = 0;
		return true;
	}

	/** OpenNew (fopen "wb") — creates or truncates the file now. */
	openNew(name) {
		const fs = getPlatformFilesystem();
		if (!fs?.writeFileSync) {
			Log(LogLevel.ERROR, "VFS", "Cannot create {} for writing: no write seam", name);
			return false;
		}
		if (!fs.writeFileSync(name, new Uint8Array(0))) {
			Log(LogLevel.ERROR, "VFS", "Cannot create {} for writing: the platform refused", name);
			return false;
		}
		this.out = { path: name, bytes: new Uint8Array(256), size: 0, writeOnly: true };
		this.pos = 0;
		return true;
	}

	/** Port addition (READAHEAD-1): tell the platform that this range will be read soon. */
	willNeed(offset, length) {
		return this.file?.willNeed?.(offset, length) ?? null;
	}

	/** Read (fread) — returns the bytes read (short at EOF). */
	read(length) {
		if (this.out?.writeOnly) {
			// fopen "wb" is write-only: fread returns 0 and sets the error indicator.
			Log(LogLevel.ERROR, "PosixFile", "read on a write-only stream ({})", this.out.path);
			return new Uint8Array(0);
		}
		if (this.out) {
			const n = Math.max(0, Math.min(length, this.out.size - this.pos));
			const bytes = this.out.bytes.slice(this.pos, this.pos + n);
			this.pos += n;
			return bytes;
		}
		if (!this.file) return new Uint8Array(0);
		const n = Math.max(0, Math.min(length, this.file.size - this.pos));
		const bytes = n ? this.file.readSync(this.pos, n) : new Uint8Array(0);
		this.pos += n;
		return bytes;
	}

	/** Write (fwrite) — into the buffer at the current position; returns the count. */
	write(bytes) {
		const out = this.out;
		if (!out) {
			// fwrite on a stream opened read-only returns 0 and sets the error indicator;
			// upstream callers check the count, so 0 is the right value — but a silent 0 here
			// hid "the host opened the file read-only" for days (rule 12). Name it.
			Log(
				LogLevel.ERROR,
				"PosixFile",
				"write on a read-only stream ({}): {} bytes dropped",
				this.path ?? this.originalfile ?? "?",
				bytes?.length ?? 0,
			);
			return 0;
		}
		const end = this.pos + bytes.length;
		if (end > out.bytes.length) {
			const grown = new Uint8Array(Math.max(end, out.bytes.length * 2));
			grown.set(out.bytes.subarray(0, out.size));
			out.bytes = grown;
		}
		out.bytes.set(bytes, this.pos);
		this.pos = end;
		if (end > out.size) out.size = end;
		return bytes.length;
	}

	/**
	 * fseek (PosixFile.cpp:68–81): a target before the start fails with EINVAL and leaves
	 * the position unchanged, so Seek* returns false. Past the end is allowed (a later
	 * write extends the file).
	 */
	#seekTo(target, how) {
		if (!Number.isFinite(target) || target < 0) {
			Log(LogLevel.ERROR, "PosixFile", "fseek {} to {} refused (EINVAL)", how, target);
			return false;
		}
		this.pos = target;
		return true;
	}

	seekStart(offset) {
		return this.#seekTo(offset, "SEEK_SET");
	}

	seekCurrent(offset) {
		return this.#seekTo(this.pos + offset, "SEEK_CUR");
	}

	seekEnd(offset) {
		return this.#seekTo(this.#size() + offset, "SEEK_END");
	}

	/** Close (fclose) — flushes a written file to the platform. */
	close() {
		if (this.out) {
			const written = getPlatformFilesystem()?.writeFileSync?.(
				this.out.path,
				this.out.bytes.slice(0, this.out.size),
			);
			// r1648 W10-SVC-4 — fclose reports the write result upstream; here a refused
			// or missing write dropped the whole buffered file with no log at all (the
			// incident that shrank host-side saves to nothing). Name it at ERROR.
			if (!written) {
				Log(
					LogLevel.ERROR,
					"VFS",
					"Cannot flush {} ({} bytes): the platform write seam refused or is missing",
					this.out.path,
					this.out.size,
				);
			}
			this.out = null;
		}
		this.file?.close?.();
		this.file = null;
		this.pos = 0;
	}
}
