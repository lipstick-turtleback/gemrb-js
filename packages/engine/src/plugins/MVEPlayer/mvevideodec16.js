// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/MVEPlayer/mvevideodec16.cpp
// Purpose: mvevideodec16 implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of plugins/MVEPlayer/mvevideodec16.cpp (wave-13 S1-08). Same code
// map as the 8-bit decoder (4 bits per 8x8 block, bottom nibble first), but every
// pixel is a little-endian uint16 and the palette colours are literal RGB555.
//
// DEVIATIONS (all forced by JS having no pointers — each is also stated inline):
//  * `unsigned short* frame` -> a pixel index into `fbuf`, the Uint16Array view of
//    `s.buffer` handed in by the caller. Same `+= width` strides, same units.
//  * `const unsigned char** data, unsigned short* len` -> two GstMveCursor values:
//    the payload's own cursor and the `data2`/`len2` cursor the segment header at
//    payload+0 points at (mvevideodec16.cpp:709–714). Opcodes 0x2–0x4 read the
//    second stream, every other opcode reads the first — preserved exactly.
//  * `PIXEL(s)` (mvevideodec16.cpp:13) -> gstReadUint16LE, with the same logged
//    refusal for an out-of-range read that the 8-bit module uses.
//  * ipvideo_copy_block gains an explicit "both 8x8 blocks stay inside the frame
//    store" check: a write past a Uint16Array end is a silent no-op and a read
//    yields `undefined`, where the C code is already UB.
//
// Bounded by construction: every loop walks a fixed 8x8 block, and the frame loop
// walks `(width >> 3) * (height >> 3)` blocks — fixed by the video-buffer segment
// (MVEPlayer.cpp:167–168), never by stream contents.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { checkStream, GST_OWNER, GstMveCursor, gstReadUint16LE } from "./gstmvedemux.js";

/** PIXEL(s) (mvevideodec16.cpp:13) — GST_READ_UINT16_LE at the cursor + i. */
const PIXEL = (cur, i = 0) => gstReadUint16LE(cur.buf, cur.pos + i);

/**
 * ipvideo_copy_block (mvevideodec16.cpp:25–47) — copy an 8x8 block of uint16
 * pixels from `src` to `frame`, both pixel indices into `fbuf`.
 *
 * @param {import("./gstmvedemux.js").GstMveDemuxStream} s
 * @param {Uint16Array} fbuf the frame store view (`unsigned short*`)
 * @param {number} frame destination pixel index
 * @param {number} src source pixel index
 * @param {number} offset the motion-vector offset the bounds check is about
 * @returns {number} 0 or -1
 */
function ipvideo_copy_block(s, fbuf, frame, src, offset) {
	const frame_offset = frame - s.back_buf1 + offset;

	if (frame_offset < 0) {
		Log(LogLevel.ERROR, GST_OWNER, `frame offset < 0 (${frame_offset})`); // :31–34
		return -1;
	}
	if (frame_offset > s.max_block_offset) {
		// :35–39 — GST_ERROR2("frame offset above limit (%ld > %u)")
		Log(
			LogLevel.ERROR,
			GST_OWNER,
			`frame offset above limit (${frame_offset} > ${s.max_block_offset})`,
		);
		return -1;
	}

	// Port addition (rule 21): prove the 8 rows x 8 pixels stay inside the store.
	const blockSpan = 7 * s.width + 8;
	if (frame < 0 || frame + blockSpan > fbuf.length) {
		Log(
			LogLevel.ERROR,
			GST_OWNER,
			`block destination ${frame}+${blockSpan} is outside the ${fbuf.length}-pixel frame store`,
		);
		return -1;
	}
	if (src < 0 || src + blockSpan > fbuf.length) {
		Log(
			LogLevel.ERROR,
			GST_OWNER,
			`block source ${src}+${blockSpan} is outside the ${fbuf.length}-pixel frame store`,
		);
		return -1;
	}

	let dst = frame;
	let from = src;
	for (let i = 0; i < 8; ++i) {
		// memcpy(frame, src, 16) (:40–44) — 8 uint16 by hand, no per-row view.
		for (let j = 0; j < 8; ++j) fbuf[dst + j] = fbuf[from + j];
		dst += s.width;
		from += s.width;
	}

	return 0;
}

/** ipvideo_decode_0x2 (mvevideodec16.cpp:49–72) — block from 2 frames ago via a motion vector. */
function ipvideo_decode_0x2(s, fbuf, frame, cur) {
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

	return ipvideo_copy_block(s, fbuf, frame, frame + offset, offset);
}

/** ipvideo_decode_0x3 (mvevideodec16.cpp:73–96) — block from the current frame, up/left. */
function ipvideo_decode_0x3(s, fbuf, frame, cur) {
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

	return ipvideo_copy_block(s, fbuf, frame, frame + offset, offset);
}

/** ipvideo_decode_0x4 (mvevideodec16.cpp:97–114) — block from the previous frame. */
function ipvideo_decode_0x4(s, fbuf, frame, cur) {
	if (!checkStream(cur, 1)) return -1;
	const B = cur.byte();
	const x = -8 + (B & 0x0f);
	const y = -8 + (B >> 4);
	const offset = y * s.width + x;

	return ipvideo_copy_block(s, fbuf, frame, frame + (s.back_buf2 - s.back_buf1) + offset, offset);
}

/** ipvideo_decode_0x5 (mvevideodec16.cpp:115–130) — previous frame, expanded range. */
function ipvideo_decode_0x5(s, fbuf, frame, cur) {
	if (!checkStream(cur, 2)) return -1;
	const x = cur.signedByte();
	const y = cur.signedByte();
	const offset = y * s.width + x;

	return ipvideo_copy_block(s, fbuf, frame, frame + (s.back_buf2 - s.back_buf1) + offset, offset);
}

/** ipvideo_decode_0x7 (mvevideodec16.cpp:131–189) — 2-color encoding. */
function ipvideo_decode_0x7(s, fbuf, frame, cur) {
	let f = frame;

	/* 2-color encoding */
	if (!checkStream(cur, 4 + 2)) return -1;
	let P0 = PIXEL(cur);
	cur.advance(2);
	const P1 = PIXEL(cur);
	cur.advance(2);

	if (!(P0 & 0x8000)) {
		/* need 8 more bytes from the stream (:157) */
		if (!checkStream(cur, 8 - 2)) return -1;

		for (let y = 0; y < 8; ++y) {
			const flags = cur.byte();
			for (let x = 0x01; x <= 0x80; x <<= 1) {
				if (flags & x) fbuf[f++] = P1;
				else fbuf[f++] = P0;
			}
			f += s.width - 8;
		}
	} else {
		P0 &= ~0x8000;

		/* need 2 more bytes from the stream (:179–183) */
		const flags = (cur.at(1) << 8) | cur.at(0);
		cur.advance(2);
		let bitmask = 0x0001;
		for (let y = 0; y < 8; y += 2) {
			for (let x = 0; x < 8; x += 2, bitmask <<= 1) {
				const pix = flags & bitmask ? P1 : P0;
				fbuf[f + x] = pix;
				fbuf[f + x + 1] = pix;
				fbuf[f + s.width + x] = pix;
				fbuf[f + s.width + x + 1] = pix;
			}
			f += s.width * 2;
		}
	}

	return 0;
}

/** ipvideo_decode_0x8 (mvevideodec16.cpp:191–351) — 2-color per 4x4 quadrant or per half. */
function ipvideo_decode_0x8(s, fbuf, frame, cur) {
	let f = frame;
	const P = new Array(8).fill(0);
	const B = new Array(8).fill(0);
	let flags = 0;
	let bitmask = 0;
	let P0 = 0;
	let P1 = 0;

	/* 2-color encoding for each 4x4 quadrant, or 2-color encoding on
	 * either top and bottom or left and right halves */
	if (!checkStream(cur, 6 + 10)) return -1;

	P[0] = PIXEL(cur);
	cur.advance(2);
	P[1] = PIXEL(cur);
	cur.advance(2);
	B[0] = cur.byte();
	B[1] = cur.byte();

	if (!(P[0] & 0x8000)) {
		/* need 18 more bytes (:220) */
		if (!checkStream(cur, 18 - 10)) return -1;

		P[2] = PIXEL(cur);
		cur.advance(2);
		P[3] = PIXEL(cur);
		cur.advance(2);
		B[2] = cur.byte();
		B[3] = cur.byte();
		P[4] = PIXEL(cur);
		cur.advance(2);
		P[5] = PIXEL(cur);
		cur.advance(2);
		B[4] = cur.byte();
		B[5] = cur.byte();
		P[6] = PIXEL(cur);
		cur.advance(2);
		P[7] = PIXEL(cur);
		cur.advance(2);
		B[6] = cur.byte();
		B[7] = cur.byte();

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
		let lower_half = 0; /* still on top half */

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

				if (flags & bitmask) fbuf[f++] = P1;
				else fbuf[f++] = P0;
			}
			f += s.width - 8;
		}
	} else {
		P[0] &= ~0x8000;

		/* need 10 more bytes */
		B[2] = cur.byte();
		B[3] = cur.byte();
		P[2] = PIXEL(cur);
		cur.advance(2);
		P[3] = PIXEL(cur);
		cur.advance(2);
		B[4] = cur.byte();
		B[5] = cur.byte();
		B[6] = cur.byte();
		B[7] = cur.byte();

		if (!(P[2] & 0x8000)) {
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

					if (flags & bitmask) fbuf[f++] = P1;
					else fbuf[f++] = P0;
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
					P0 = P[2] & ~0x8000;
					P1 = P[3];
				}

				for (bitmask = 0x01; bitmask <= 0x80; bitmask <<= 1) {
					if (flags & bitmask) fbuf[f++] = P1;
					else fbuf[f++] = P0;
				}
				f += s.width - 8;
			}
		}
	}

	return 0;
}

/** ipvideo_decode_0x9 (mvevideodec16.cpp:353–464) — 4-color encoding. */
function ipvideo_decode_0x9(s, fbuf, frame, cur) {
	let f = frame;
	const P = new Array(4).fill(0);
	const B = new Array(4).fill(0);
	let flags = 0;
	let shifter = 0;

	/* 4-color encoding */
	if (!checkStream(cur, 8 + 4)) return -1;

	P[0] = PIXEL(cur);
	cur.advance(2);
	P[1] = PIXEL(cur);
	cur.advance(2);
	P[2] = PIXEL(cur);
	cur.advance(2);
	P[3] = PIXEL(cur);
	cur.advance(2);

	if (!(P[0] & 0x8000) && !(P[2] & 0x8000)) {
		/* 1 of 4 colors for each pixel, need 16 more bytes (:377) */
		if (!checkStream(cur, 16 - 4)) return -1;

		for (let y = 0; y < 8; ++y) {
			/* get the next set of 8 2-bit flags */
			flags = (cur.at(1) << 8) | cur.at(0);
			cur.advance(2);
			shifter = 0;
			for (let x = 0; x < 8; ++x, shifter += 2) {
				fbuf[f++] = P[(flags >>> shifter) & 0x03];
			}
			f += s.width - 8;
		}
	} else if (!(P[0] & 0x8000) && P[2] & 0x8000) {
		P[2] &= ~0x8000;

		/* 1 of 4 colors for each 2x2 block, need 4 more bytes */
		B[0] = cur.byte();
		B[1] = cur.byte();
		B[2] = cur.byte();
		B[3] = cur.byte();
		flags = ((B[3] << 24) | (B[2] << 16) | (B[1] << 8) | B[0]) >>> 0;
		shifter = 0;

		for (let y = 0; y < 8; y += 2) {
			for (let x = 0; x < 8; x += 2, shifter += 2) {
				const pix = P[(flags >>> shifter) & 0x03];
				fbuf[f + x] = pix;
				fbuf[f + x + 1] = pix;
				fbuf[f + s.width + x] = pix;
				fbuf[f + s.width + x + 1] = pix;
			}
			f += s.width * 2;
		}
	} else if (P[0] & 0x8000 && !(P[2] & 0x8000)) {
		P[0] &= ~0x8000;

		/* 1 of 4 colors for each 2x1 block, need 8 more bytes (:412–415) */
		if (!checkStream(cur, 8 - 4)) return -1;
		for (let y = 0; y < 8; ++y) {
			/* time to reload flags? */
			if (y === 0 || y === 4) {
				B[0] = cur.byte();
				B[1] = cur.byte();
				B[2] = cur.byte();
				B[3] = cur.byte();
				flags = ((B[3] << 24) | (B[2] << 16) | (B[1] << 8) | B[0]) >>> 0;
				shifter = 0;
			}
			for (let x = 0; x < 8; x += 2, shifter += 2) {
				const pix = P[(flags >>> shifter) & 0x03];
				fbuf[f + x] = pix;
				fbuf[f + x + 1] = pix;
			}
			f += s.width;
		}
	} else {
		P[0] &= ~0x8000;
		P[2] &= ~0x8000;

		/* 1 of 4 colors for each 1x2 block, need 8 more bytes (:439–442) */
		if (!checkStream(cur, 8 - 4)) return -1;

		for (let y = 0; y < 8; y += 2) {
			/* time to reload flags? */
			if (y === 0 || y === 4) {
				B[0] = cur.byte();
				B[1] = cur.byte();
				B[2] = cur.byte();
				B[3] = cur.byte();
				flags = ((B[3] << 24) | (B[2] << 16) | (B[1] << 8) | B[0]) >>> 0;
				shifter = 0;
			}
			for (let x = 0; x < 8; ++x, shifter += 2) {
				const pix = P[(flags >>> shifter) & 0x03];
				fbuf[f + x] = pix;
				fbuf[f + s.width + x] = pix;
			}
			f += s.width * 2;
		}
	}

	return 0;
}

/** ipvideo_decode_0xa (mvevideodec16.cpp:466–575) — 4-color per 4x4 quadrant or per half. */
function ipvideo_decode_0xa(s, fbuf, frame, cur) {
	let f = frame;
	const P = new Array(16).fill(0);
	const B = new Array(16).fill(0);

	/* 4-color encoding for each 4x4 quadrant, or 4-color encoding on
	 * either top and bottom or left and right halves */
	if (!checkStream(cur, 8 + 24)) return -1;

	P[0] = PIXEL(cur);
	cur.advance(2);
	P[1] = PIXEL(cur);
	cur.advance(2);
	P[2] = PIXEL(cur);
	cur.advance(2);
	P[3] = PIXEL(cur);
	cur.advance(2);

	if (!(P[0] & 0x8000)) {
		/* 4-color encoding for each quadrant; need 40 more bytes (:493) */
		if (!checkStream(cur, 40 - 24)) return -1;

		B[0] = cur.byte();
		B[1] = cur.byte();
		B[2] = cur.byte();
		B[3] = cur.byte();
		for (let y = 4; y < 16; y += 4) {
			for (let x = y; x < y + 4; ++x) {
				P[x] = PIXEL(cur);
				cur.advance(2);
			}
			for (let x = y; x < y + 4; ++x) B[x] = cur.byte();
		}

		for (let y = 0; y < 8; ++y) {
			const lower_half = y >= 4 ? 4 : 0;
			const flags = (B[y + 8] << 8) | B[y];

			for (let x = 0, shifter = 0; x < 8; ++x, shifter += 2) {
				const split = x >= 4 ? 8 : 0;
				const index = split + lower_half + ((flags >>> shifter) & 0x03);
				fbuf[f++] = P[index];
			}

			f += s.width - 8;
		}
	} else {
		P[0] &= ~0x8000;

		/* 4-color encoding for either left and right or top and bottom
		 * halves; need 24 more bytes */
		for (let i = 0; i < 8; ++i) B[i] = cur.byte();
		P[4] = PIXEL(cur);
		cur.advance(2);
		P[5] = PIXEL(cur);
		cur.advance(2);
		P[6] = PIXEL(cur);
		cur.advance(2);
		P[7] = PIXEL(cur);
		cur.advance(2);
		for (let i = 0; i < 8; ++i) B[8 + i] = cur.byte();

		if (!(P[4] & 0x8000)) {
			/* block is divided into left and right halves */
			for (let y = 0; y < 8; ++y) {
				const flags = (B[y + 8] << 8) | B[y];
				let split = 0;

				for (let x = 0, shifter = 0; x < 8; ++x, shifter += 2) {
					if (x === 4) split = 4;
					fbuf[f++] = P[split + ((flags >>> shifter) & 0x03)];
				}

				f += s.width - 8;
			}
		} else {
			P[4] &= ~0x8000;

			/* block is divided into top and bottom halves */
			let split = 0;
			for (let y = 0; y < 8; ++y) {
				const flags = (B[y * 2 + 1] << 8) | B[y * 2];
				if (y === 4) split = 4;

				for (let x = 0, shifter = 0; x < 8; ++x, shifter += 2) {
					fbuf[f++] = P[split + ((flags >>> shifter) & 0x03)];
				}

				f += s.width - 8;
			}
		}
	}

	return 0;
}

/** ipvideo_decode_0xb (mvevideodec16.cpp:577–593) — 64-color (every pixel from the stream). */
function ipvideo_decode_0xb(s, fbuf, frame, cur) {
	let f = frame;

	if (!checkStream(cur, 128)) return -1;

	for (let y = 0; y < 8; ++y) {
		for (let x = 0; x < 8; ++x) {
			fbuf[f++] = PIXEL(cur);
			cur.advance(2);
		}
		f += s.width - 8;
	}

	return 0;
}

/** ipvideo_decode_0xc (mvevideodec16.cpp:595–617) — 16-color, each 2x2 block one color. */
function ipvideo_decode_0xc(s, fbuf, frame, cur) {
	let f = frame;

	/* 16-color block encoding: each 2x2 block is a different color */
	if (!checkStream(cur, 32)) return -1;

	for (let y = 0; y < 8; y += 2) {
		for (let x = 0; x < 8; x += 2) {
			const pix = PIXEL(cur);
			cur.advance(2);
			fbuf[f + x] = pix;
			fbuf[f + x + 1] = pix;
			fbuf[f + s.width + x] = pix;
			fbuf[f + s.width + x + 1] = pix;
		}
		f += s.width * 2;
	}

	return 0;
}

/** ipvideo_decode_0xd (mvevideodec16.cpp:619–653) — 4-color, each 4x4 block one color. */
function ipvideo_decode_0xd(s, fbuf, frame, cur) {
	let f = frame;
	const P = new Array(4).fill(0);

	/* 4-color block encoding: each 4x4 block is a different color */
	if (!checkStream(cur, 8)) return -1;

	P[0] = PIXEL(cur);
	cur.advance(2);
	P[1] = PIXEL(cur);
	cur.advance(2);
	P[2] = PIXEL(cur);
	cur.advance(2);
	P[3] = PIXEL(cur);
	cur.advance(2);

	for (let y = 0; y < 8; ++y) {
		let index = 0;
		if (y < 4) index = 0;
		else index = 2;

		for (let x = 0; x < 8; ++x) {
			if (x === 4) ++index;
			fbuf[f++] = P[index];
		}
		f += s.width - 8;
	}

	return 0;
}

/** ipvideo_decode_0xe (mvevideodec16.cpp:655–675) — 1-color, the whole block is solid. */
function ipvideo_decode_0xe(s, fbuf, frame, cur) {
	let f = frame;

	/* 1-color encoding: the whole block is 1 solid color */
	if (!checkStream(cur, 2)) return -1;

	const pix = PIXEL(cur);
	cur.advance(2);

	for (let y = 0; y < 8; ++y) {
		for (let x = 0; x < 8; ++x) {
			fbuf[f++] = pix;
		}
		f += s.width - 8;
	}

	return 0;
}

/** ipvideo_decode_0xf (mvevideodec16.cpp:677–700) — dithered encoding. */
function ipvideo_decode_0xf(s, fbuf, frame, cur) {
	let f = frame;
	const P = new Array(2).fill(0);

	/* dithered encoding */
	if (!checkStream(cur, 4)) return -1;

	P[0] = PIXEL(cur);
	cur.advance(2);
	P[1] = PIXEL(cur);
	cur.advance(2);

	for (let y = 0; y < 8; ++y) {
		for (let x = 0; x < 4; ++x) {
			fbuf[f++] = P[y & 1];
			fbuf[f++] = P[(y & 1) ^ 1];
		}
		f += s.width - 8;
	}

	return 0;
}

/**
 * ipvideo_decode_frame16 (mvevideodec16.cpp:702–799) — decode one whole frame.
 *
 * The payload starts with a uint16 offset to a second byte stream (:709–714):
 * `data2 = data + offset`, `len2 = len - offset + 2`, and `data += 2`. Opcodes
 * 0x2–0x4 read that second stream, so both cursors are built here.
 *
 * @param {import("./gstmvedemux.js").GstMveDemuxStream} s
 * @param {Uint8Array} data the video chunk payload (`const unsigned char* data`)
 * @param {number} len its length (`unsigned short len`)
 * @returns {number} 0 or -1
 */
export function ipvideo_decode_frame16(s, data, len) {
	let rc = 0;
	let index = 0;
	const cur = new GstMveCursor(data, 0, len);

	if (!checkStream(cur, 2)) return -1;

	const offset = (data[1] << 8) | data[0];
	if (offset > len) {
		// Port addition (rule 12): `unsigned short len2 = len - offset + 2` would
		// wrap to a huge count and the decoders would read past the payload.
		Log(
			LogLevel.ERROR,
			GST_OWNER,
			`second stream offset ${offset} is past the ${len}-byte payload`,
		);
		return -1;
	}
	const cur2 = new GstMveCursor(data, offset, len - offset);
	cur.advance(2);

	const fbuf = new Uint16Array(s.buffer.buffer, s.buffer.byteOffset, s.buffer.length >>> 1);
	const codeMap = s.code_map;
	let frame = s.back_buf1;

	/* decoding is done in 8x8 blocks (:717–718) */
	const xx = s.width >> 3;
	const yy = s.height >> 3;

	for (let y = 0; y < yy; ++y) {
		for (let x = 0; x < xx; ++x) {
			/* decoding map contains 4 bits of information per 8x8 block */
			/* bottom nibble first, then top nibble (:726–730) */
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
				case 0x0:
					/* copy a block from the previous frame (:736–739) */
					rc = ipvideo_copy_block(s, fbuf, frame, frame + (s.back_buf2 - s.back_buf1), 0);
					break;
				case 0x1:
					/* copy block from 2 frames ago; since we switched the back
					 * buffers we don't actually have to do anything here (:740–743) */
					break;
				case 0x2:
					rc = ipvideo_decode_0x2(s, fbuf, frame, cur2);
					break;
				case 0x3:
					rc = ipvideo_decode_0x3(s, fbuf, frame, cur2);
					break;
				case 0x4:
					rc = ipvideo_decode_0x4(s, fbuf, frame, cur2);
					break;
				case 0x5:
					rc = ipvideo_decode_0x5(s, fbuf, frame, cur);
					break;
				case 0x6:
					/* mystery opcode? skip multiple blocks? (:756–760) */
					Log(LogLevel.WARNING, GST_OWNER, "encountered unsupported opcode 0x6");
					rc = -1;
					break;
				case 0x7:
					rc = ipvideo_decode_0x7(s, fbuf, frame, cur);
					break;
				case 0x8:
					rc = ipvideo_decode_0x8(s, fbuf, frame, cur);
					break;
				case 0x9:
					rc = ipvideo_decode_0x9(s, fbuf, frame, cur);
					break;
				case 0xa:
					rc = ipvideo_decode_0xa(s, fbuf, frame, cur);
					break;
				case 0xb:
					rc = ipvideo_decode_0xb(s, fbuf, frame, cur);
					break;
				case 0xc:
					rc = ipvideo_decode_0xc(s, fbuf, frame, cur);
					break;
				case 0xd:
					rc = ipvideo_decode_0xd(s, fbuf, frame, cur);
					break;
				case 0xe:
					rc = ipvideo_decode_0xe(s, fbuf, frame, cur);
					break;
				case 0xf:
					rc = ipvideo_decode_0xf(s, fbuf, frame, cur);
					break;
			}

			if (rc !== 0) return rc;

			frame += 8;
		}
		frame += 7 * s.width;
	}

	return 0;
}
