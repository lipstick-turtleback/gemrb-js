// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/MVEPlayer/mvevideodec8.cpp
// Purpose: mvevideodec8 implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of plugins/MVEPlayer/mvevideodec8.cpp (wave-13 S1-08). The
// decoding map carries 4 bits per 8x8 block (bottom nibble first, then the top),
// and each block is one of the opcodes 0x0–0xf below. Every opcode number, branch
// and stream consumption count is upstream's; the functions keep upstream names.
//
// DEVIATIONS (all forced by JS having no pointers — each is also stated inline):
//  * `unsigned char* frame` -> a byte index into `s.buffer`. The C code walks a
//    pointer; the port walks the same index with the same `+= width` strides.
//  * `const unsigned char** data, unsigned short* len` -> one GstMveCursor
//    (gstmvedemux.js), holding the same pointer/remaining-count pair.
//  * `(guint8*) s->back_buf1` (mvevideodec8.cpp:29,56,80) -> `back_buf1 * 2`:
//    the struct stores guint16 pointers (gstmvedemux.h:52–53), so the byte view
//    of the same buffer origin is twice the stored index.
//  * ipvideo_copy_block gains an explicit "both 8x8 blocks stay inside the
//    backing store" check: a Uint8Array write past the end is a silent no-op and
//    a read past the end yields `undefined`, where the C code is already UB.
//
// Bounded by construction: every loop below walks a fixed 8x8 block, and the
// frame loop walks `(width >> 3) * (height >> 3)` blocks — all fixed by the
// video-buffer segment (MVEPlayer.cpp:167–168), never by the stream contents.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { checkStream, GST_OWNER, GstMveCursor } from "./gstmvedemux.js";

/** (guint8*) s->back_buf1 — see the header note about guint16* origins. */
const backBuf1Byte = (s) => s.back_buf1 * 2;
/** (guint8*) s->back_buf2 */
const backBuf2Byte = (s) => s.back_buf2 * 2;

/** UPDATE_FLAGS (mvevideodec8.cpp:343–346) — little-endian 32-bit out of B[0..3]. */
const updateFlags = (B) => ((B[3] << 24) | (B[2] << 16) | (B[1] << 8) | B[0]) >>> 0;

/**
 * ipvideo_copy_block (mvevideodec8.cpp:24–46) — copy an 8x8 block from `src` to
 * `frame`, both byte indices into `s.buffer`.
 *
 * @param {import("./gstmvedemux.js").GstMveDemuxStream} s
 * @param {number} frame destination byte index (`unsigned char* frame`)
 * @param {number} src source byte index (`const unsigned char* src`)
 * @param {number} offset the motion-vector offset the bounds check is about
 * @returns {number} 0 or -1
 */
function ipvideo_copy_block(s, frame, src, offset) {
	const frame_offset = frame - backBuf1Byte(s) + offset;

	if (frame_offset < 0) {
		Log(LogLevel.ERROR, GST_OWNER, `frame offset < 0 (${frame_offset})`); // :30–32
		return -1;
	}
	if (frame_offset > s.max_block_offset) {
		// :33–37 — GST_ERROR2("frame offset above limit (%ld > %u)")
		Log(
			LogLevel.ERROR,
			GST_OWNER,
			`frame offset above limit (${frame_offset} > ${s.max_block_offset})`,
		);
		return -1;
	}

	// Port addition (rule 21): prove the 8 rows x 8 bytes stay inside the store.
	// Upstream relies on max_block_offset alone and on the two back buffers being
	// adjacent; a JS write outside a Uint8Array vanishes without a trace.
	const blockSpan = 7 * s.width + 8;
	if (frame < 0 || frame + blockSpan > s.buffer.length) {
		Log(
			LogLevel.ERROR,
			GST_OWNER,
			`block destination ${frame}+${blockSpan} is outside the ${s.buffer.length}-byte frame store`,
		);
		return -1;
	}
	if (src < 0 || src + blockSpan > s.buffer.length) {
		Log(
			LogLevel.ERROR,
			GST_OWNER,
			`block source ${src}+${blockSpan} is outside the ${s.buffer.length}-byte frame store`,
		);
		return -1;
	}

	const buf = s.buffer;
	let dst = frame;
	let from = src;
	for (let i = 0; i < 8; ++i) {
		// memcpy(frame, src, 8) (:39–43) — 8 bytes by hand, no per-row view.
		for (let j = 0; j < 8; ++j) buf[dst + j] = buf[from + j];
		dst += s.width;
		from += s.width;
	}

	return 0;
}

/** ipvideo_decode_0x2 (mvevideodec8.cpp:48–70) — block from 2 frames ago via a motion vector. */
function ipvideo_decode_0x2(s, frame, cur) {
	if (!checkStream(cur, 1)) return -1;
	const B = cur.byte();

	let x;
	let y;
	if (B < 56) {
		x = 8 + (B % 7);
		y = Math.trunc(B / 7);
	} else {
		x = -14 + ((B - 56) % 29);
		y = 8 + Math.trunc((B - 56) / 29);
	}
	const offset = y * s.width + x;

	return ipvideo_copy_block(s, frame, frame + offset, offset);
}

/** ipvideo_decode_0x3 (mvevideodec8.cpp:72–94) — block from the current frame, up/left. */
function ipvideo_decode_0x3(s, frame, cur) {
	if (!checkStream(cur, 1)) return -1;
	const B = cur.byte();

	let x;
	let y;
	if (B < 56) {
		x = -(8 + (B % 7));
		y = -Math.trunc(B / 7);
	} else {
		x = -(-14 + ((B - 56) % 29));
		y = -(8 + Math.trunc((B - 56) / 29));
	}
	const offset = y * s.width + x;

	return ipvideo_copy_block(s, frame, frame + offset, offset);
}

/** ipvideo_decode_0x4 (mvevideodec8.cpp:96–113) — block from the previous frame. */
function ipvideo_decode_0x4(s, frame, cur) {
	if (!checkStream(cur, 1)) return -1;
	const B = cur.byte();
	const x = -8 + (B & 0x0f);
	const y = -8 + (B >> 4);
	const offset = y * s.width + x;

	return ipvideo_copy_block(s, frame, frame + (backBuf2Byte(s) - backBuf1Byte(s)) + offset, offset);
}

/** ipvideo_decode_0x5 (mvevideodec8.cpp:115–131) — previous frame, expanded range. */
function ipvideo_decode_0x5(s, frame, cur) {
	if (!checkStream(cur, 2)) return -1;
	const x = cur.signedByte();
	const y = cur.signedByte();
	const offset = y * s.width + x;

	return ipvideo_copy_block(s, frame, frame + (backBuf2Byte(s) - backBuf1Byte(s)) + offset, offset);
}

/** ipvideo_decode_0x7 (mvevideodec8.cpp:133–187) — 2-color encoding. */
function ipvideo_decode_0x7(s, frame, cur) {
	let f = frame;
	const buf = s.buffer;

	if (!checkStream(cur, 2 + 2)) return -1;

	const P0 = cur.byte();
	const P1 = cur.byte();

	if (P0 <= P1) {
		/* need 8 more bytes from the stream (:150) */
		if (!checkStream(cur, 8 - 2)) return -1;

		for (let y = 0; y < 8; ++y) {
			const flags = cur.byte();
			for (let x = 0x01; x <= 0x80; x <<= 1) {
				if (flags & x)
					buf[f++] = P1; // :160–163
				else buf[f++] = P0;
			}
			f += s.width - 8;
		}
	} else {
		/* need 2 more bytes from the stream (:169–172) */
		const flags = (cur.at(1) << 8) | cur.at(0);
		cur.advance(2);
		let bitmask = 0x0001;
		for (let y = 0; y < 8; y += 2) {
			for (let x = 0; x < 8; x += 2, bitmask <<= 1) {
				const pix = flags & bitmask ? P1 : P0;
				buf[f + x] = pix;
				buf[f + x + 1] = pix;
				buf[f + s.width + x] = pix;
				buf[f + s.width + x + 1] = pix;
			}
			f += s.width * 2;
		}
	}

	return 0;
}

/** ipvideo_decode_0x8 (mvevideodec8.cpp:189–341) — 2-color per 4x4 quadrant or per half. */
function ipvideo_decode_0x8(s, frame, cur) {
	let f = frame;
	const buf = s.buffer;
	const P = new Array(8).fill(0);
	const B = new Array(8).fill(0);
	let flags = 0;
	let bitmask = 0;
	let P0 = 0;
	let P1 = 0;
	let lower_half = 0;

	/* 2-color encoding for each 4x4 quadrant, or 2-color encoding on
	 * either top and bottom or left and right halves */
	if (!checkStream(cur, 4 + 8)) return -1;

	P[0] = cur.at(0);
	P[1] = cur.at(1);
	B[0] = cur.at(2);
	B[1] = cur.at(3);
	cur.advance(4);

	if (P[0] <= P[1]) {
		/* need 12 more bytes (:213) */
		if (!checkStream(cur, 12 - 8)) return -1;

		P[2] = cur.at(0);
		P[3] = cur.at(1);
		B[2] = cur.at(2);
		B[3] = cur.at(3);
		P[4] = cur.at(4);
		P[5] = cur.at(5);
		B[4] = cur.at(6);
		B[5] = cur.at(7);
		P[6] = cur.at(8);
		P[7] = cur.at(9);
		B[6] = cur.at(10);
		B[7] = cur.at(11);
		cur.advance(12);

		flags =
			(((B[0] & 0xf0) << 4) |
				((B[4] & 0xf0) << 8) |
				(B[0] & 0x0f) |
				((B[4] & 0x0f) << 4) |
				((B[1] & 0xf0) << 20) |
				((B[5] & 0xf0) << 24) |
				((B[1] & 0x0f) << 16) |
				((B[5] & 0x0f) << 20)) >>>
			0;
		bitmask = 0x00000001;
		lower_half = 0; /* still on top half */

		for (let y = 0; y < 8; ++y) {
			/* time to reload flags? */
			if (y === 4) {
				flags =
					(((B[2] & 0xf0) << 4) |
						((B[6] & 0xf0) << 8) |
						(B[2] & 0x0f) |
						((B[6] & 0x0f) << 4) |
						((B[3] & 0xf0) << 20) |
						((B[7] & 0xf0) << 24) |
						((B[3] & 0x0f) << 16) |
						((B[7] & 0x0f) << 20)) >>>
					0;
				bitmask = 0x00000001;
				lower_half = 2;
			}

			/* get the pixel values ready for this quadrant */
			P0 = P[lower_half + 0];
			P1 = P[lower_half + 1];

			for (let x = 0; x < 8; ++x, bitmask <<= 1) {
				if (x === 4) {
					P0 = P[lower_half + 4];
					P1 = P[lower_half + 5];
				}

				if (flags & bitmask) buf[f++] = P1;
				else buf[f++] = P0;
			}
			f += s.width - 8;
		}
	} else {
		/* need 8 more bytes */
		B[2] = cur.at(0);
		B[3] = cur.at(1);
		P[2] = cur.at(2);
		P[3] = cur.at(3);
		B[4] = cur.at(4);
		B[5] = cur.at(5);
		B[6] = cur.at(6);
		B[7] = cur.at(7);
		cur.advance(8);

		if (P[2] <= P[3]) {
			/* vertical split; left & right halves are 2-color encoded */
			flags =
				(((B[0] & 0xf0) << 4) |
					((B[4] & 0xf0) << 8) |
					(B[0] & 0x0f) |
					((B[4] & 0x0f) << 4) |
					((B[1] & 0xf0) << 20) |
					((B[5] & 0xf0) << 24) |
					((B[1] & 0x0f) << 16) |
					((B[5] & 0x0f) << 20)) >>>
				0;
			bitmask = 0x00000001;

			for (let y = 0; y < 8; ++y) {
				/* time to reload flags? */
				if (y === 4) {
					flags =
						(((B[2] & 0xf0) << 4) |
							((B[6] & 0xf0) << 8) |
							(B[2] & 0x0f) |
							((B[6] & 0x0f) << 4) |
							((B[3] & 0xf0) << 20) |
							((B[7] & 0xf0) << 24) |
							((B[3] & 0x0f) << 16) |
							((B[7] & 0x0f) << 20)) >>>
						0;
					bitmask = 0x00000001;
				}

				/* get the pixel values ready for this half */
				P0 = P[0];
				P1 = P[1];

				for (let x = 0; x < 8; ++x, bitmask <<= 1) {
					if (x === 4) {
						P0 = P[2];
						P1 = P[3];
					}

					if (flags & bitmask) buf[f++] = P1;
					else buf[f++] = P0;
				}
				f += s.width - 8;
			}
		} else {
			/* horizontal split; top & bottom halves are 2-color encoded */
			P0 = P[0];
			P1 = P[1];

			for (let y = 0; y < 8; ++y) {
				flags = B[y];
				if (y === 4) {
					P0 = P[2];
					P1 = P[3];
				}

				for (bitmask = 0x01; bitmask <= 0x80; bitmask <<= 1) {
					if (flags & bitmask) buf[f++] = P1;
					else buf[f++] = P0;
				}
				f += s.width - 8;
			}
		}
	}

	return 0;
}

/** ipvideo_decode_0x9 (mvevideodec8.cpp:348–451) — 4-color encoding. */
function ipvideo_decode_0x9(s, frame, cur) {
	let f = frame;
	const buf = s.buffer;
	const P = new Array(4).fill(0);
	const B = new Array(4).fill(0);
	let flags = 0;
	let shifter = 0;

	if (!checkStream(cur, 4 + 4)) return -1;

	P[0] = cur.at(0);
	P[1] = cur.at(1);
	P[2] = cur.at(2);
	P[3] = cur.at(3);
	cur.advance(4);

	if (P[0] <= P[1] && P[2] <= P[3]) {
		/* 1 of 4 colors for each pixel, need 16 more bytes (:370) */
		if (!checkStream(cur, 16 - 4)) return -1;

		for (let y = 0; y < 8; ++y) {
			/* get the next set of 8 2-bit flags */
			flags = (cur.at(1) << 8) | cur.at(0);
			cur.advance(2);
			shifter = 0;
			for (let x = 0; x < 8; ++x, shifter += 2) {
				buf[f++] = P[(flags >>> shifter) & 0x03];
			}
			f += s.width - 8;
		}
	} else if (P[0] <= P[1] && P[2] > P[3]) {
		/* 1 of 4 colors for each 2x2 block, need 4 more bytes */
		B[0] = cur.at(0);
		B[1] = cur.at(1);
		B[2] = cur.at(2);
		B[3] = cur.at(3);
		cur.advance(4);
		flags = updateFlags(B);
		shifter = 0;

		for (let y = 0; y < 8; y += 2) {
			for (let x = 0; x < 8; x += 2, shifter += 2) {
				const pix = P[(flags >>> shifter) & 0x03];
				buf[f + x] = pix;
				buf[f + x + 1] = pix;
				buf[f + s.width + x] = pix;
				buf[f + s.width + x + 1] = pix;
			}
			f += s.width * 2;
		}
	} else if (P[0] > P[1] && P[2] <= P[3]) {
		/* 1 of 4 colors for each 2x1 block, need 8 more bytes (:405) */
		if (!checkStream(cur, 8 - 4)) return -1;

		for (let y = 0; y < 8; ++y) {
			/* time to reload flags? */
			if (y === 0 || y === 4) {
				B[0] = cur.at(0);
				B[1] = cur.at(1);
				B[2] = cur.at(2);
				B[3] = cur.at(3);
				cur.advance(4);
				flags = updateFlags(B);
				shifter = 0;
			}
			for (let x = 0; x < 8; x += 2, shifter += 2) {
				const pix = P[(flags >>> shifter) & 0x03];
				buf[f + x] = pix;
				buf[f + x + 1] = pix;
			}
			f += s.width;
		}
	} else {
		/* 1 of 4 colors for each 1x2 block, need 8 more bytes (:428) */
		if (!checkStream(cur, 8 - 4)) return -1;

		for (let y = 0; y < 8; y += 2) {
			/* time to reload flags? */
			if (y === 0 || y === 4) {
				B[0] = cur.at(0);
				B[1] = cur.at(1);
				B[2] = cur.at(2);
				B[3] = cur.at(3);
				cur.advance(4);
				flags = updateFlags(B);
				shifter = 0;
			}
			for (let x = 0; x < 8; ++x, shifter += 2) {
				const pix = P[(flags >>> shifter) & 0x03];
				buf[f + x] = pix;
				buf[f + s.width + x] = pix;
			}
			f += s.width * 2;
		}
	}

	return 0;
}

/** ipvideo_decode_0xa (mvevideodec8.cpp:453–552) — 4-color per 4x4 quadrant or per half. */
function ipvideo_decode_0xa(s, frame, cur) {
	let f = frame;
	const buf = s.buffer;
	const P = new Array(16).fill(0);
	const B = new Array(16).fill(0);

	/* 4-color encoding for each 4x4 quadrant, or 4-color encoding on
	 * either top and bottom or left and right halves */
	if (!checkStream(cur, 8 + 16)) return -1;

	P[0] = cur.at(0);
	P[1] = cur.at(1);
	P[2] = cur.at(2);
	P[3] = cur.at(3);
	B[0] = cur.at(4);
	B[1] = cur.at(5);
	B[2] = cur.at(6);
	B[3] = cur.at(7);
	cur.advance(8);

	if (P[0] <= P[1]) {
		/* 4-color encoding for each quadrant; need 24 more bytes (:482) */
		if (!checkStream(cur, 24 - 16)) return -1;

		for (let y = 4; y < 16; y += 4) {
			for (let x = y; x < y + 4; ++x) P[x] = cur.byte();
			for (let x = y; x < y + 4; ++x) B[x] = cur.byte();
		}

		for (let y = 0; y < 8; ++y) {
			const lower_half = y >= 4 ? 4 : 0;
			const flags = (B[y + 8] << 8) | B[y];

			for (let x = 0, shifter = 0; x < 8; ++x, shifter += 2) {
				const split = x >= 4 ? 8 : 0;
				const index = split + lower_half + ((flags >>> shifter) & 0x03);
				buf[f++] = P[index];
			}

			f += s.width - 8;
		}
	} else {
		/* 4-color encoding for either left and right or top and bottom
		 * halves; need 16 more bytes */
		B[4] = cur.at(0);
		B[5] = cur.at(1);
		B[6] = cur.at(2);
		B[7] = cur.at(3);
		P[4] = cur.at(4);
		P[5] = cur.at(5);
		P[6] = cur.at(6);
		P[7] = cur.at(7);
		cur.advance(8);
		for (let i = 0; i < 8; ++i) B[8 + i] = cur.byte();

		if (P[4] <= P[5]) {
			/* block is divided into left and right halves */
			for (let y = 0; y < 8; ++y) {
				const flags = (B[y + 8] << 8) | B[y];
				let split = 0;

				for (let x = 0, shifter = 0; x < 8; ++x, shifter += 2) {
					if (x === 4) split = 4;
					buf[f++] = P[split + ((flags >>> shifter) & 0x03)];
				}

				f += s.width - 8;
			}
		} else {
			/* block is divided into top and bottom halves */
			let split = 0;
			for (let y = 0; y < 8; ++y) {
				const flags = (B[y * 2 + 1] << 8) | B[y * 2];
				if (y === 4) split = 4;

				for (let x = 0, shifter = 0; x < 8; ++x, shifter += 2) {
					buf[f++] = P[split + ((flags >>> shifter) & 0x03)];
				}

				f += s.width - 8;
			}
		}
	}

	return 0;
}

/** ipvideo_decode_0xb (mvevideodec8.cpp:554–568) — 64-color (every pixel from the stream). */
function ipvideo_decode_0xb(s, frame, cur) {
	let f = frame;
	const buf = s.buffer;

	if (!checkStream(cur, 64)) return -1;

	for (let y = 0; y < 8; ++y) {
		for (let x = 0; x < 8; ++x) buf[f++] = cur.byte();
		f += s.width - 8;
	}

	return 0;
}

/** ipvideo_decode_0xc (mvevideodec8.cpp:570–591) — 16-color, each 2x2 block one color. */
function ipvideo_decode_0xc(s, frame, cur) {
	let f = frame;
	const buf = s.buffer;

	if (!checkStream(cur, 16)) return -1;

	for (let y = 0; y < 8; y += 2) {
		for (let x = 0; x < 8; x += 2) {
			const pix = cur.byte();
			buf[f + x] = pix;
			buf[f + x + 1] = pix;
			buf[f + s.width + x] = pix;
			buf[f + s.width + x + 1] = pix;
		}
		f += s.width * 2;
	}

	return 0;
}

/** ipvideo_decode_0xd (mvevideodec8.cpp:593–624) — 4-color, each 4x4 block one color. */
function ipvideo_decode_0xd(s, frame, cur) {
	let f = frame;
	const buf = s.buffer;
	const P = new Array(4).fill(0);

	if (!checkStream(cur, 4)) return -1;

	P[0] = cur.at(0);
	P[1] = cur.at(1);
	P[2] = cur.at(2);
	P[3] = cur.at(3);
	cur.advance(4);

	for (let y = 0; y < 8; ++y) {
		let index = 0;
		if (y < 4) index = 0;
		else index = 2;

		for (let x = 0; x < 8; ++x) {
			if (x === 4) ++index;
			buf[f++] = P[index];
		}
		f += s.width - 8;
	}

	return 0;
}

/** ipvideo_decode_0xe (mvevideodec8.cpp:626–640) — 1-color, the whole block is solid. */
function ipvideo_decode_0xe(s, frame, cur) {
	let f = frame;
	const buf = s.buffer;

	if (!checkStream(cur, 1)) return -1;
	const pix = cur.byte();

	for (let y = 0; y < 8; ++y) {
		for (let x = 0; x < 8; ++x) buf[f++] = pix;
		f += s.width - 8;
	}

	return 0;
}

/** ipvideo_decode_0xf (mvevideodec8.cpp:642–663) — dithered encoding. */
function ipvideo_decode_0xf(s, frame, cur) {
	let f = frame;
	const buf = s.buffer;
	const P = new Array(2).fill(0);

	if (!checkStream(cur, 2)) return -1;

	P[0] = cur.byte();
	P[1] = cur.byte();

	for (let y = 0; y < 8; ++y) {
		for (let x = 0; x < 4; ++x) {
			buf[f++] = P[y & 1];
			buf[f++] = P[(y & 1) ^ 1];
		}
		f += s.width - 8;
	}

	return 0;
}

/**
 * ipvideo_decode_frame8 (mvevideodec8.cpp:665–752) — decode one whole frame from
 * `data` into `s.back_buf1`.
 *
 * @param {import("./gstmvedemux.js").GstMveDemuxStream} s
 * @param {Uint8Array} data the video chunk payload (`const unsigned char* data`)
 * @param {number} len its length (`unsigned short len`)
 * @returns {number} 0 or -1
 */
export function ipvideo_decode_frame8(s, data, len) {
	let rc = 0;
	let index = 0;
	let frame = backBuf1Byte(s); // (guint8*) s->back_buf1
	const cur = new GstMveCursor(data, 0, len);
	const codeMap = s.code_map;

	/* decoding is done in 8x8 blocks (:674–675) */
	const xx = s.width >> 3;
	const yy = s.height >> 3;

	for (let y = 0; y < yy; ++y) {
		for (let x = 0; x < xx; ++x) {
			/* decoding map contains 4 bits of information per 8x8 block */
			/* bottom nibble first, then top nibble (:682–686) */
			const mapIndex = index >> 1;
			if (mapIndex >= codeMap.length) {
				// Port addition (rule 12): upstream reads past the code map.
				Log(
					LogLevel.ERROR,
					GST_OWNER,
					`code map exhausted at block ${index} (${codeMap.length} bytes for ${xx * yy} blocks)`,
				);
				return -1;
			}
			let opcode;
			if (index & 1) opcode = codeMap[mapIndex] >> 4;
			else opcode = codeMap[mapIndex] & 0x0f;
			++index;

			switch (opcode) {
				case 0x00:
					/* copy a block from the previous frame (:688–692) */
					rc = ipvideo_copy_block(s, frame, frame + (backBuf2Byte(s) - backBuf1Byte(s)), 0);
					break;
				case 0x01:
					/* copy block from 2 frames ago; since we switched the back
					 * buffers we don't actually have to do anything here (:693–696) */
					break;
				case 0x02:
					rc = ipvideo_decode_0x2(s, frame, cur);
					break;
				case 0x03:
					rc = ipvideo_decode_0x3(s, frame, cur);
					break;
				case 0x04:
					rc = ipvideo_decode_0x4(s, frame, cur);
					break;
				case 0x05:
					rc = ipvideo_decode_0x5(s, frame, cur);
					break;
				case 0x06:
					/* mystery opcode? skip multiple blocks? (:709–713) */
					Log(LogLevel.WARNING, GST_OWNER, "encountered unsupported opcode 0x6");
					rc = -1;
					break;
				case 0x07:
					rc = ipvideo_decode_0x7(s, frame, cur);
					break;
				case 0x08:
					rc = ipvideo_decode_0x8(s, frame, cur);
					break;
				case 0x09:
					rc = ipvideo_decode_0x9(s, frame, cur);
					break;
				case 0x0a:
					rc = ipvideo_decode_0xa(s, frame, cur);
					break;
				case 0x0b:
					rc = ipvideo_decode_0xb(s, frame, cur);
					break;
				case 0x0c:
					rc = ipvideo_decode_0xc(s, frame, cur);
					break;
				case 0x0d:
					rc = ipvideo_decode_0xd(s, frame, cur);
					break;
				case 0x0e:
					rc = ipvideo_decode_0xe(s, frame, cur);
					break;
				case 0x0f:
					rc = ipvideo_decode_0xf(s, frame, cur);
					break;
			}

			if (rc !== 0) return rc;

			frame += 8;
		}
		frame += 7 * s.width;
	}
	return 0;
}
