// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/MVEPlayer/gstmvedemux.h
// Purpose: gstmvedemux declarations for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of plugins/MVEPlayer/gstmvedemux.h (wave-13 S1-08).
//
// gstmvedemux.h IS HEADER-ONLY UPSTREAM: there is no GStreamer MVE demuxer .cpp
// in GemRB (plugins/MVEPlayer/CMakeLists.txt builds MVEPlayer.cpp, mveaudiodec.cpp,
// mvevideodec8.cpp and mvevideodec16.cpp — nothing else). The header survived the
// gst-plugins origin as a home for the struct both decoders share plus the
// GST_READ_* macros and the GST_WARNING/GST_ERROR logging macros. The demuxing
// itself is MVEPlayer::ProcessChunk (MVEPlayer.cpp:203–244). This module ports
// exactly what the header declares — a record, two readers and the bound check —
// and claims no demuxer implementation.
//
// Pointer -> offset deviations (JS has no pointers; typed arrays + indices are the
// equivalent, so each one is stated where it appears):
//  * `guint8* code_map` -> `code_map` (Uint8Array). A byte array, like upstream.
//  * `guint16* back_buf1/back_buf2` -> numbers: indices into `buffer`, counted in
//    guint16 units exactly like the C pointers. The 8-bit decoder casts them to
//    guint8* (mvevideodec8.cpp:29,56,80), i.e. doubles them; the 16-bit decoder
//    uses them directly as pixel indices. `buffer` is the JS-only backing store
//    (the C side got it from MVEPlayer::videoBackBuffer) — added for the same
//    reason: one array, two buffer origins.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";

/** GST logging macros (gstmvedemux.h:13–18) all log under the "MVEPlayer" owner. */
export const GST_OWNER = "MVEPlayer";

/** GstMveDemuxStream (_GstMveDemuxStream, gstmvedemux.h:47–54). */
export class GstMveDemuxStream {
	constructor() {
		this.width = 0; // :49 guint16 — video width in pixels, already blocks*8
		this.height = 0; // :50 guint16
		this.code_map = new Uint8Array(0); // :51 guint8* — 4 bits per 8x8 block
		this.back_buf1 = 0; // :52 guint16* — index into buffer, in guint16 units
		this.back_buf2 = 0; // :53 guint16* — index into buffer, in guint16 units
		this.max_block_offset = 0; // :54 guint32 — 0xFFFFFFFF when upstream wraps
		/**
		 * Port addition (gstmvedemux.h has no such member): the bytes the two
		 * buffer indices above point into. MVEPlayer::InitializeVideo owned that
		 * allocation upstream (MVEPlayer.cpp:181–195); the decoders read it
		 * through the struct here instead of through a captured global.
		 */
		this.buffer = new Uint8Array(0);
	}
}

/**
 * GST_READ_UINT16_LE (gstmvedemux.h:32–33) — `_GST_GET(d,1,16,8) | _GST_GET(d,0,16,0)`.
 *
 * DEVIATION (rule 12): the macro assumes the caller bounds-checked; a JS
 * Uint8Array read past its end yields `undefined` and the whole expression
 * silently degrades. The port therefore refuses loudly instead of returning a
 * fabricated value.
 *
 * @param {Uint8Array} data
 * @param {number} [index]
 * @returns {number} the little-endian uint16, or 0 when out of range (logged)
 */
export function gstReadUint16LE(data, index = 0) {
	if (!data || index < 0 || index + 2 > data.length) {
		Log(
			LogLevel.ERROR,
			GST_OWNER,
			`GST_READ_UINT16_LE: ${index}+2 is outside a ${data?.length ?? 0}-byte buffer`,
		);
		return 0;
	}
	return data[index] | (data[index + 1] << 8);
}

/**
 * GST_READ_UINT32_LE (gstmvedemux.h:41–43) — four `_GST_GET` terms. Like the
 * uint16 reader this refuses out-of-range reads loudly (rule 12) instead of
 * letting an `undefined` term poison the value.
 *
 * @param {Uint8Array} data
 * @param {number} [index]
 * @returns {number} the little-endian uint32 (unsigned), or 0 when out of range
 */
export function gstReadUint32LE(data, index = 0) {
	if (!data || index < 0 || index + 4 > data.length) {
		Log(
			LogLevel.ERROR,
			GST_OWNER,
			`GST_READ_UINT32_LE: ${index}+4 is outside a ${data?.length ?? 0}-byte buffer`,
		);
		return 0;
	}
	return (
		(data[index] | (data[index + 1] << 8) | (data[index + 2] << 16) | (data[index + 3] << 24)) >>> 0
	);
}

/**
 * The `const unsigned char** data, unsigned short* len` pair both decoders walk
 * (mvevideodec8.cpp:48–50 and everywhere after it).
 *
 * DEVIATION: C++ mutates two out-parameters through the call chain; JS passes
 * this cursor instead, holding the same two quantities (`pos` is the pointer,
 * `len` the remaining-byte count CHECK_STREAM decrements). For every decode path
 * the upstream code maintains `len === buf.length - pos`; keeping both makes a
 * desync observable rather than silently shifting where the reads land.
 */
export class GstMveCursor {
	/**
	 * @param {Uint8Array} buf
	 * @param {number} [pos] the initial byte pointer (`data`)
	 * @param {number} [len] the initial remaining length (`*len`)
	 */
	constructor(buf, pos = 0, len = buf.length - pos) {
		this.buf = buf;
		this.pos = pos;
		this.len = len;
	}

	/** `(*data)[i]` — peek without consuming. */
	at(i) {
		return this.buf[this.pos + i];
	}

	/**
	 * `(*data) += n` — the callers advance after their own CHECK_STREAM, which is
	 * what decrements `len`; advancing must not decrement it a second time.
	 */
	advance(n) {
		this.pos += n;
	}

	/** `*(*data)++` — consume one byte (again, only `pos` moves). */
	byte() {
		const b = this.buf[this.pos];
		this.pos += 1;
		return b;
	}

	/** `(signed char) *(*data)++` — sign-extended at the source width (ieByte). */
	signedByte() {
		return (this.byte() << 24) >> 24;
	}
}

/**
 * CHECK_STREAM (mvevideodec8.cpp:13–20, mvevideodec16.cpp:15–22) — both decoder
 * files spell the macro out identically, so the port keeps one copy here in the
 * shared header module instead of duplicating it.
 *
 * On success `*len` is decremented by n; on refusal the cursor is untouched and
 * the caller returns -1 (upstream returns before `*(l) -= (n)`).
 *
 * @param {GstMveCursor} cur
 * @param {number} n
 * @returns {boolean} true when n bytes are available
 */
export function checkStream(cur, n) {
	if (cur.len < n) {
		// GST_ERROR2 ("wanted to read %d bytes from stream, %d available")
		Log(LogLevel.ERROR, GST_OWNER, `wanted to read ${n} bytes from stream, ${cur.len} available`);
		return false;
	}
	cur.len -= n;
	return true;
}
