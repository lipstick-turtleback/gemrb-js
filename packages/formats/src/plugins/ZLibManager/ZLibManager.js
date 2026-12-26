// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/ZLibManager/ZLibManager.cpp plugins/ZLibManager/ZLibManager.h
// Purpose: ZLibManager implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1, wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Port of GemRB plugins/ZLibManager — the zlib Compressor plugin. Upstream links zlib and
// inflates synchronously in INPUTSIZE/OUTPUTSIZE windows; here the zlib codec itself is the
// platform's `inflateSync`/`deflateSync` (node:zlib / a JS inflater on the web), installed once at
// boot. Deviation: input is read in one window of `sizeGuess` (or Remains()) bytes and inflated
// in one call — same bytes in and out, no streaming buffers.

import { Compressor } from "../../core/Compressor.js";
import { GEM_ERROR, GEM_OK } from "../../core/errors.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { GEM_CURRENT_POS, StreamError } from "../../core/Streams/DataStream.js";

/** @type {{inflateSync: (b: Uint8Array) => Uint8Array, inflateSyncInfo?: (b: Uint8Array) => {out: Uint8Array, consumed: number}, deflateSync?: (b: Uint8Array) => Uint8Array}|null} */
let codec = null;

/** Install the platform zlib codec (boot). */
export function setZLibCodec(c) {
	codec = c;
}

export class ZLibManager extends Compressor {
	/** Decompress (ZLibManager.cpp:19–80) — read compressed bytes from source, write to dest. */
	decompress(dest, source, sizeGuess = 0) {
		// rule-12 marked port additions: upstream ZLibManager.cpp is silent on these guards
		if (!codec?.inflateSync) {
			Log(LogLevel.ERROR, "ZLibManager", "decompress refused: no inflateSync codec installed");
			return GEM_ERROR;
		}
		let avail = sizeGuess;
		if (!avail || avail > source.remains()) avail = source.remains();
		const input = source.read(avail);
		if (input === StreamError) {
			Log(
				LogLevel.ERROR,
				"ZLibManager",
				`decompress refused: short read on ${source.filename ?? "stream"}`,
			);
			return GEM_ERROR;
		}
		let out;
		let consumed = input.length;
		try {
			if (codec.inflateSyncInfo) {
				const info = codec.inflateSyncInfo(input);
				out = info.out;
				consumed = info.consumed;
			} else {
				out = codec.inflateSync(input);
			}
		} catch (err) {
			// rule-12 marked port addition: upstream ZLibManager.cpp is silent on inflate failure
			Log(LogLevel.ERROR, "ZLibManager", `inflate failed: ${err?.message ?? err}`);
			return GEM_ERROR;
		}
		// ZLibManager.cpp: at Z_STREAM_END with avail_in > 0, upstream seeks the
		// unconsumed tail back onto the source stream (`Seek(-avail_in,
		// GEM_CURRENT_POS)`) — padded chunks must not desync the next block.
		const unconsumed = input.length - consumed;
		if (unconsumed > 0) source.seek(-unconsumed, GEM_CURRENT_POS);
		if (dest.write(out) !== out.length) {
			Log(
				LogLevel.ERROR,
				"ZLibManager",
				`decompress failed: short write to ${dest.filename ?? "dest"}`,
			);
			return GEM_ERROR;
		}
		return GEM_OK;
	}

	/** Compress (ZLibManager.cpp:82–120). */
	compress(dest, source) {
		// rule-12 marked port additions: upstream ZLibManager.cpp is silent on these guards
		if (!codec?.deflateSync) {
			Log(LogLevel.ERROR, "ZLibManager", "compress refused: no deflateSync codec installed");
			return GEM_ERROR;
		}
		const input = source.read(source.remains());
		if (input === StreamError) {
			Log(
				LogLevel.ERROR,
				"ZLibManager",
				`compress refused: short read on ${source.filename ?? "stream"}`,
			);
			return GEM_ERROR;
		}
		const out = codec.deflateSync(input);
		if (dest.write(out) !== out.length) {
			Log(
				LogLevel.ERROR,
				"ZLibManager",
				`compress failed: short write to ${dest.filename ?? "dest"}`,
			);
			return GEM_ERROR;
		}
		return GEM_OK;
	}
}
