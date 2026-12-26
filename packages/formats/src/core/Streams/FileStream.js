// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Streams/FileStream.cpp core/Streams/FileStream.h
// Purpose: FileStream implementation for binary resource stream I/O.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Port of GemRB core/Streams/FileStream.cpp over PosixFile (the platform read seam). Reads are
// synchronous, like upstream: a resource is read when the engine asks for it.
// Deviations: Create/Modify need a platform write seam (PosixFile.openNew/openRW return false),
// so they fail cleanly; the Create(ClassID) overloads collapse into create(path).

import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import { extractFileFromPath, fileExists } from "../System/VFS.js";
import {
	DataStream,
	GEM_CURRENT_POS,
	GEM_STREAM_END,
	GEM_STREAM_START,
	StreamError,
} from "./DataStream.js";
import { PosixFile } from "./PosixFile.js";

export class FileStream extends DataStream {
	constructor() {
		super();
		this.str = new PosixFile();
		this.opened = false;
		this.created = false;
	}

	/** Clone (FileStream.cpp:32–35). */
	clone() {
		return FileStream.openFile(this.originalfile);
	}

	/** Close (FileStream.cpp:37–42). */
	close() {
		this.str.close();
		this.str = new PosixFile();
		this.opened = false;
		this.created = false;
	}

	/** FindLength (FileStream.cpp:44–48). */
	findLength() {
		this.size = this.str.length();
		this.Pos = 0;
	}

	/** Open (FileStream.cpp:50–66). */
	open(fname) {
		this.close();
		if (!fileExists(fname)) return false;
		if (!this.str.openRO(fname)) return false;
		this.opened = true;
		this.created = false;
		this.findLength();
		this.originalfile = fname;
		this.filename = extractFileFromPath(fname);
		return true;
	}

	/** Modify (FileStream.cpp:69–82). */
	modify(fname) {
		this.close();
		if (!this.str.openRW(fname)) return false;
		this.opened = true;
		this.created = true;
		this.findLength();
		this.originalfile = fname;
		this.filename = extractFileFromPath(fname);
		this.Pos = 0;
		return true;
	}

	/** Create (FileStream.cpp:98–112) — the outside-the-cache overload. */
	create(path) {
		this.close();
		this.originalfile = path;
		this.filename = extractFileFromPath(path);
		if (!this.str.openNew(this.originalfile)) return false;
		this.opened = true;
		this.created = true;
		this.Pos = 0;
		this.size = 0;
		return true;
	}

	/** Read (FileStream.cpp:115–136) — no partial reads; returns the bytes or StreamError. */
	read(length) {
		if (!this.opened) return StreamError;
		if (this.Pos + length > this.size) return StreamError;
		const dest = this.str.read(length);
		if (dest.length !== length) return StreamError;
		if (this.Encrypted) this.readDecrypted(dest);
		this.Pos += length;
		return dest;
	}

	/** Write (FileStream.cpp:136–152). */
	write(bytes) {
		if (!this.created) return StreamError;
		const c = this.str.write(bytes);
		if (c !== bytes.length) return StreamError;
		this.Pos += c;
		if (this.Pos > this.size) this.size = this.Pos;
		return c;
	}

	/** Seek (FileStream.cpp:154–182). */
	seek(newpos, type) {
		if (!this.opened && !this.created) return StreamError;
		switch (type) {
			case GEM_STREAM_END:
				this.str.seekStart(this.size - newpos);
				this.Pos = this.size - newpos;
				break;
			case GEM_CURRENT_POS:
				this.str.seekCurrent(newpos);
				this.Pos += newpos;
				break;
			case GEM_STREAM_START:
				this.str.seekStart(newpos);
				this.Pos = newpos;
				break;
			default:
				return StreamError;
		}
		// FileStream.cpp:148–176 — Pos is size_t upstream, so a negative result
		// wraps to a huge value and fails the same `Pos > size` check.
		if (this.Pos < 0 || this.Pos > this.size) {
			Log(
				LogLevel.ERROR,
				"Streams",
				"Invalid seek position {} in file {} (limit: {})",
				this.Pos,
				this.filename,
				this.size,
			); // FileStream.cpp:178
			return StreamError;
		}
		return 0;
	}

	/** OpenFile (FileStream.cpp:184–192). */
	static openFile(filename) {
		const fs = new FileStream();
		return fs.open(filename) ? fs : null;
	}
}
