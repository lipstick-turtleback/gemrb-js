// GemRB port metadata (generated)
// Upstream: core/Streams/MemoryStream.cpp core/Streams/MemoryStream.h
// Purpose: MemoryStream implementation for binary resource stream I/O.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Streams/MemoryStream.h + MemoryStream.cpp
// (round 312, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Uint8Array-backed DataStream. The engine's concrete transport: hosts fetch
// bytes through the platform fs adapter and wrap them here (FileStream /
// MappedFileMemoryStream are the platform seam — synchronous file I/O stays
// outside the engine). Read applies the +2 encryption offset and XOR decryption;
// no partial reads; Seek END is size − newpos (subtraction, upstream law).

import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import {
	DataStream,
	GEM_CURRENT_POS,
	GEM_STREAM_END,
	GEM_STREAM_START,
	InvalidPos,
	StreamError,
} from "./DataStream.js";

export class MemoryStream extends DataStream {
	/** MemoryStream(name, data, size) (MemoryStream.cpp:12–18). */
	constructor(name, data, size = data.length) {
		super();
		this.data = data instanceof Uint8Array ? data : new Uint8Array(data);
		this.size = size;
		this.originalfile = name;
		this.filename = String(name).split("/").pop() ?? "";
	}

	/** Clone (MemoryStream.cpp:25–30) — deep copy of the bytes; upstream's new
	 * MemoryStream keeps the ctor defaults, so Encrypted/IsDataBigEndian are NOT
	 * carried over (the clone is a plain stream). */
	clone() {
		return new MemoryStream(this.originalfile, this.data.slice(), this.size);
	}

	/** Read (MemoryStream.cpp:32–46) — no partial reads; +2 offset if encrypted. */
	read(length) {
		if (this.Pos + length > this.size) return StreamError;
		const off = this.Pos + (this.Encrypted ? 2 : 0);
		const dest = this.data.slice(off, off + length);
		if (this.Encrypted) this.readDecrypted(dest);
		this.Pos += length;
		return dest;
	}

	/** Write (MemoryStream.cpp:48–57) — no appending past size. */
	write(bytes) {
		const src = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
		if (this.Pos + src.length > this.size) return StreamError;
		this.data.set(src, this.Pos);
		this.Pos += src.length;
		return src.length;
	}

	/** Seek (MemoryStream.cpp:59–82) — END subtracts; past-buffer → InvalidPos. */
	seek(newpos, type) {
		switch (type) {
			case GEM_CURRENT_POS:
				this.Pos += newpos;
				break;
			case GEM_STREAM_START:
				this.Pos = newpos;
				break;
			case GEM_STREAM_END:
				this.Pos = this.size - newpos;
				break;
			default:
				return InvalidPos;
		}
		// C++ size_t wraps negatives to huge → past-buffer; JS checks < 0 too.
		if (this.Pos < 0 || this.Pos > this.size) {
			Log(LogLevel.ERROR, "Streams", "Invalid seek position: {} (limit: {})", this.Pos, this.size); // MemoryStream.cpp:78
			return InvalidPos;
		}
		return 0;
	}
}
