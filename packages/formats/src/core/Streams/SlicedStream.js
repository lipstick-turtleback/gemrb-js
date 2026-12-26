// GemRB port metadata (generated)
// Upstream: core/Streams/SlicedStream.cpp core/Streams/SlicedStream.h
// Purpose: SlicedStream implementation for binary resource stream I/O.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Streams/SlicedStream.h + SlicedStream.cpp
// (round 312, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// A window into a cloned parent stream (the BIF-entry mechanism). Read
// refuses partial reads; Seek supports CURRENT/START only (END → Error,
// unlike MemoryStream). SliceStream is the factory: ≤16384 bytes are read
// into a MemoryStream ("small substream, avoid expensive file I/O"), larger
// windows stay sliced (SlicedStream.cpp:82–99).

import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import { DataStream, GEM_CURRENT_POS, GEM_STREAM_START, StreamError } from "./DataStream.js";
import { MemoryStream } from "./MemoryStream.js";

export class SlicedStream extends DataStream {
	/** SlicedStream(cfs, startPos, streamSize) (SlicedStream.cpp:12–21). */
	constructor(cfs, startPos, streamSize) {
		super();
		this.str = cfs.clone();
		this.size = streamSize;
		this.startpos = startPos;
		this.originalfile = cfs.originalfile;
		this.filename = cfs.filename;
		this.str.seek(startPos, GEM_STREAM_START);
	}

	/** Clone (SlicedStream.cpp:29–32). */
	clone() {
		return new SlicedStream(this.str, this.startpos, this.size);
	}

	/** Read (SlicedStream.cpp:34–51) — parent transport, decrypt if flagged. */
	read(length) {
		if (this.Pos + length > this.size) return StreamError;
		const dest = this.str.read(length);
		if (dest === StreamError || dest.length !== length) return StreamError;
		if (this.Encrypted) this.readDecrypted(dest);
		this.Pos += length;
		return dest;
	}

	/** Write (SlicedStream.cpp:54–57) — upstream errors out; not implemented. */
	write() {
		throw new Error("SlicedStream: Attempted to use unimplemented SlicedStream::Write method!");
	}

	/** Seek (SlicedStream.cpp:59–81) — CURRENT/START only; parent follows. */
	seek(newpos, type) {
		switch (type) {
			case GEM_CURRENT_POS:
				this.Pos += newpos;
				break;
			case GEM_STREAM_START:
				this.Pos = newpos;
				break;
			default:
				return StreamError;
		}
		this.str.seek(this.startpos + this.Pos, GEM_STREAM_START);
		if (this.Pos < 0 || this.Pos > this.size) {
			Log(LogLevel.ERROR, "Streams", "Invalid seek position: {} (limit: {})", this.Pos, this.size); // SlicedStream.cpp:76
			return StreamError;
		}
		return 0;
	}
}

/** SliceStream (SlicedStream.cpp:82–99) — the 16384-byte threshold factory. */
export function sliceStream(str, startpos, size, preservepos = false) {
	if (size <= 16384) {
		let oldpos = 0;
		if (preservepos) oldpos = str.getPos();
		str.seek(startpos, GEM_STREAM_START);
		let data = str.read(size);
		if (preservepos) str.seek(oldpos, GEM_STREAM_START);
		if (data === StreamError) {
			// Upstream is silent here: `malloc(size)` + `Read` fills what it can and MemoryStream
			// still claims `size` bytes, so the unread tail is *uninitialized* (SlicedStream.cpp:86–95
			// uses malloc, not calloc). DEVIATION: the port zero-fills that tail instead of leaking
			// heap bytes — deterministic for callers and for tests — and logs the short read
			// (rule 12) so it is never mistaken for a valid small resource.
			Log(
				LogLevel.ERROR,
				"Streams",
				"SliceStream: {} bytes at {} are not available",
				size,
				startpos,
			); // port addition
			data = new Uint8Array(size);
		}
		return new MemoryStream(str.originalfile, data, size);
	}
	return new SlicedStream(str, startpos, size);
}
