// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BIKPlayer/GetBitContext.cpp plugins/BIKPlayer/GetBitContext.h
// Purpose: GetBitContext implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB plugins/BIKPlayer/GetBitContext.h + .cpp
// (wave 13, row S1-08).
//
// Stage: the whole reader — get_bits / peek_bits / get_bits_long / get_float /
// get_bits_align32 / skip_bits / get_bits_count / init_get_bits (GetBitContext.cpp:
// 19–82), the Bink Huffman tree reader read_tree + merge (GetBitContext.cpp:85–147),
// debug (:149–153) and VLC::init_vlc / build_table / alloc_table (:157–304).
//
// Deviations:
//  1. `const uint8_t* buffer` / `buffer_end` become the Uint8Array and an
//     exclusive END OFFSET (`buffer_end` is a number here). All the pointer
//     arithmetic in get_bits/peek_bits is spelled with offsets.
//  2. AV_RL32 (GetBitContext.h:68) reads up to 3 bytes PAST the current position,
//     which FFmpeg permits because its buffers are padded with zeros. A JS typed
//     array has no padding, so `readRl32` assembles the four bytes itself, treats
//     bytes past `buffer_end` as zero — the values C would read out of the pad —
//     and logs the overrun once per context (port addition, rule 12). The bit
//     values therefore match C for every read the C code performs, including the
//     trailing ones, while an overrun is visible instead of silent.
//  3. `unsigned int` shifts: JS `>>` is arithmetic, so the port uses `>>>` and the
//     mask `0xffffffff >>> (32 - n)` (`MASK32` below). For n in 1…31 that is the
//     C mask; the comment in GetBitContext.cpp:18 ("don't return more than 25
//     bits this way") is why n < 32 always.
//  4. `ldexpf(x, e)` is `Math.fround(x * 2 ** e)` — exact, because the mantissa is
//     23 bits.
//  5. `buffer = NULL` on an invalid size (GetBitContext.cpp:66–70) becomes
//     `buffer = null`; the port logs the refusal (rule 12).
//  6. VLC::table is `int16_t (*table)[2]`, a pointer into BIKPlayer's static
//     `table[16 * 128][2]`. Here `vlc.table` is the Int16Array subarray for that
//     tree (128 rows of 2 shorts) and every index is a ROW index inside that
//     slice, so `p_table[j][0]` is `table[2 * j]` and `p_table[j][1]` is
//     `table[2 * j + 1]`.
//  7. `abort()` on a static-table overflow (GetBitContext.cpp:162) is not
//     available to engine code: the port logs an ERROR and fails the init
//     (`alloc_table` → -1 → `init_vlc` → -1), which the Bink player reports as a
//     refusal to play. The invariant (a per-tree table of `1 << maxbits` rows) is
//     fixed by binkdata.h, so this can only fire on a corrupt build.
//  8. GET_DATA (GetBitContext.h:51–65) is a macro that reinterprets a byte
//     pointer as uint8/uint16/uint32; the port keeps the same three widths with a
//     little-endian reader (`getData`), which is what the non-ARM branch does on
//     the little-endian hosts GemRB targets.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Tree } from "./common.js";

/** INIT_VLC_LE (GetBitContext.h:11) — read codes least-significant-bit first. */
export const INIT_VLC_LE = 2;
/** INIT_VLC_USE_NEW_STATIC (GetBitContext.h:12) — declared, unused by Bink. */
export const INIT_VLC_USE_NEW_STATIC = 4;

/** `0xffffffff >> (32 - n)` (GetBitContext.cpp:25) as an unsigned JS value. */
function mask32(n) {
	return n >= 32 ? 0xffffffff : 0xffffffff >>> (32 - n);
}

/**
 * GET_DATA (GetBitContext.h:51–65) — read `size` bytes naturally from `table[i *
 * wrap]`, little-endian. Bink passes size 1 for both its tables, but the port
 * keeps all three widths so a caller with wider tables behaves identically.
 * @param {Uint8Array} table
 * @param {number} i entry index
 * @param {number} wrap bytes between entries
 * @param {number} size bytes per entry (1, 2 or 4)
 * @returns {number}
 */
function getData(table, i, wrap, size) {
	const p = i * wrap;
	let v = 0;
	for (let b = 0; b < size; b++) {
		const idx = p + b;
		if (idx < 0 || idx >= table.length) {
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				`GET_DATA: entry ${i} (size ${size}, wrap ${wrap}) is past the table (${table.length} bytes)`,
			);
			return 0;
		}
		v += table[idx] * 2 ** (8 * b);
	}
	return v;
}

/**
 * AV_RL32 (GetBitContext.h:68–72) at a byte offset, treating bytes past `limit`
 * as zero and reporting the overrun once (deviation 2).
 * @param {Uint8Array} buffer
 * @param {number} off
 * @param {number} limit exclusive end offset
 * @param {{overrun: boolean}} flag one-shot overrun reporter
 * @returns {number} unsigned 32-bit value
 */
function readRl32(buffer, off, limit, flag) {
	let v = 0;
	for (let i = 0; i < 4; i++) {
		const p = off + i;
		if (buffer && p >= 0 && p < limit && p < buffer.length) {
			v += (buffer[p] & 0xff) * 2 ** (8 * i);
		} else if (p >= limit) {
			flag.overrun = true;
		}
	}
	return v;
}

/**
 * VLC (GetBitContext.h:14–33) — one Bink Huffman table, built by init_vlc.
 * @see deviation 6 for the table layout
 */
export class VLC {
	constructor() {
		this.bits = 0; // GetBitContext.h:16 — bits per table index
		this.table = null; // GetBitContext.h:17 — Int16Array slice of row pairs
		this.table_size = 0; // GetBitContext.h:18 — rows used
		this.table_allocated = 0; // GetBitContext.h:19 — rows available
	}

	/**
	 * alloc_table (GetBitContext.cpp:157–165) — bump the row cursor.
	 * @param {number} size rows requested
	 * @returns {number} first row index of the new block, or -1 (deviation 7)
	 */
	alloc_table(size) {
		const index = this.table_size;
		this.table_size += size;
		if (this.table_size > this.table_allocated) {
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				`VLC::alloc_table: needs ${this.table_size} rows, only ${this.table_allocated} allocated`,
			);
			return -1;
		}
		return index;
	}

	/**
	 * build_table (GetBitContext.cpp:167–258) — first pass fills the flat table,
	 * second pass recursively builds the sub-tables for long codes.
	 * @returns {number} table offset for this block, or -1
	 */
	build_table(
		table_nb_bits,
		nb_codes,
		bitsTable,
		bits_wrap,
		bits_size,
		codes,
		codes_wrap,
		codes_size,
		code_prefix,
		n_prefix,
		flags,
	) {
		const tableSize = 1 << table_nb_bits;
		const tableIndex = this.alloc_table(tableSize);
		if (tableIndex < 0 || table_nb_bits > 30 || n_prefix > 31) {
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				`VLC::build_table: invalid parameters (table_nb_bits ${table_nb_bits}, n_prefix ${n_prefix})`,
			);
			return -1;
		}
		let table = this.table;
		const base = tableIndex * 2;

		for (let i = 0; i < tableSize; i++) {
			table[base + 2 * i + 1] = 0; // bits
			table[base + 2 * i] = -1; // codes
		}

		/* first pass: map codes and compute auxiliary table sizes */
		for (let i = 0; i < nb_codes; i++) {
			let n = getData(bitsTable, i, bits_wrap, bits_size);
			const code = getData(codes, i, codes_wrap, codes_size);
			/* we accept tables with holes */
			if (n <= 0) continue;
			const symbol = i;
			/* if code matches the prefix, it is in the table */
			n -= n_prefix;
			const code_prefix2 = flags & INIT_VLC_LE ? code & ((1 << n_prefix) - 1) : code >> n;
			if (n > 0 && code_prefix2 === code_prefix) {
				if (n <= table_nb_bits) {
					/* no need to add another table */
					let j = (code << (table_nb_bits - n)) & (tableSize - 1);
					const nb = 1 << (table_nb_bits - n);
					for (let k = 0; k < nb; k++) {
						if (flags & INIT_VLC_LE) j = (code >> n_prefix) + (k << n);
						if (j < 0 || j >= tableSize) {
							// Port guard: C would index outside p_table[] here.
							Log(
								LogLevel.ERROR,
								"BIKPlayer",
								`VLC::build_table: code ${code} maps outside the ${tableSize}-entry table`,
							);
							return -1;
						}
						if (table[base + 2 * j + 1] /* bits */ !== 0) {
							Log(LogLevel.ERROR, "BIKPlayer", "VLC::build_table: incorrect codes");
							return -1;
						}
						table[base + 2 * j + 1] = n; // bits
						table[base + 2 * j] = symbol;
						j++;
					}
				} else {
					n -= table_nb_bits;
					const j = (code >> (flags & INIT_VLC_LE ? n_prefix : n)) & ((1 << table_nb_bits) - 1);
					if (j < 0 || j >= tableSize) {
						Log(LogLevel.ERROR, "BIKPlayer", `VLC::build_table: sub-table index ${j} out of range`);
						return -1;
					}
					/* compute table size */
					let n1 = -table[base + 2 * j + 1]; // bits
					if (n > n1) n1 = n;
					table[base + 2 * j + 1] = -n1; // bits
				}
			}
		}

		/* second pass: fill auxiliary tables recursively */
		for (let i = 0; i < tableSize; i++) {
			let n = table[base + 2 * i + 1]; // bits
			if (n < 0) {
				n = -n;
				if (n > table_nb_bits) {
					n = table_nb_bits;
					table[base + 2 * i + 1] = -n; // bits
				}
				const index = this.build_table(
					n,
					nb_codes,
					bitsTable,
					bits_wrap,
					bits_size,
					codes,
					codes_wrap,
					codes_size,
					flags & INIT_VLC_LE ? code_prefix | (i << n_prefix) : (code_prefix << table_nb_bits) | i,
					n_prefix + table_nb_bits,
					flags,
				);
				if (index < 0) return -1;
				/* note: the table never moves here (no realloc), so no reload is
				   needed; upstream re-reads the pointer after av_realloc. */
				table = this.table;
				table[base + 2 * i] = index; // code
			}
		}
		return tableIndex;
	}

	/**
	 * init_vlc (GetBitContext.cpp:280–304) — build the decoding table for
	 * nb_codes codes of `nb_bits` table width.
	 * @returns {number} 0 on success, -1 on failure
	 */
	init_vlc(nb_bits, nb_codes, p_bits, bits_wrap, bits_size, codes, codes_wrap, codes_size, flags) {
		this.bits = nb_bits;
		if (this.table_size) {
			if (this.table_size === this.table_allocated) {
				return 0;
			}
			Log(LogLevel.ERROR, "BIKPlayer", "VLC::init_vlc: trying to reallocate a static table");
			return -1;
		}

		if (
			this.build_table(
				nb_bits,
				nb_codes,
				p_bits,
				bits_wrap,
				bits_size,
				codes,
				codes_wrap,
				codes_size,
				0,
				0,
				flags,
			) < 0
		) {
			Log(LogLevel.ERROR, "BIKPlayer", `VLC::init_vlc: cannot build a ${nb_bits}-bit table`);
			return -1;
		}
		return 0;
	}
}

/**
 * GetBitContext (GetBitContext.h:74–95) — the LSB-first bit reader.
 *
 * Bit order: `get_bits(n)` reads the next n bits starting at the least
 * significant bit of the byte at `index >> 3` (GetBitContext.cpp:19–26), i.e.
 * little-endian bit packing, and returns them as an unsigned value whose bit 0 is
 * the first bit of the stream.
 */
export class GetBitContext {
	constructor() {
		this.buffer = null; // GetBitContext.h:76 — Uint8Array (C: const uint8_t*)
		this.buffer_end = 0; // GetBitContext.h:77 — exclusive end OFFSET (C: pointer)
		this.index = 0; // GetBitContext.h:78 — bit position
		this.size_in_bits = 0; // GetBitContext.h:79
		this.overrun = false; // port addition: one-shot overrun reporter
	}

	/**
	 * init_get_bits (GetBitContext.cpp:63–76).
	 * @param {Uint8Array|null} b
	 * @param {number} bit_size
	 */
	init_get_bits(b, bit_size) {
		let bufferSize = (bit_size + 7) >> 3;
		let bits = bit_size;
		let buffer = b;
		if (bufferSize < 0 || bits < 0) {
			// GetBitContext.cpp:66–70 — C silently zeroes everything; log it.
			Log(
				LogLevel.ERROR,
				"BIKPlayer",
				`init_get_bits: invalid bit size ${bit_size}; reading as an empty buffer`,
			);
			bufferSize = 0;
			bits = 0;
			buffer = null;
		}
		this.buffer = buffer;
		this.size_in_bits = bits;
		this.buffer_end = bufferSize;
		this.index = 0;
		this.overrun = false;
	}

	/**
	 * get_bits (GetBitContext.cpp:19–26) — the next n bits, n < 32.
	 * @param {number} n
	 * @returns {number} unsigned value, bit 0 = first bit read
	 */
	get_bits(n) {
		const tmp = this.readRl32() >>> (this.index & 7);
		this.index += n;
		return (tmp & mask32(n)) >>> 0;
	}

	/**
	 * peek_bits (GetBitContext.cpp:29–34) — the next n bits without consuming.
	 * @param {number} n
	 * @returns {number}
	 */
	peek_bits(n) {
		const tmp = this.readRl32() >>> (this.index & 7);
		return (tmp & mask32(n)) >>> 0;
	}

	/** AV_RL32 at the current byte position (deviation 2). */
	readRl32() {
		const flag = { overrun: false };
		const v = readRl32(this.buffer, this.index >> 3, this.buffer_end, flag);
		if (flag.overrun && !this.overrun) {
			this.overrun = true;
			Log(
				LogLevel.WARNING,
				"BIKPlayer",
				`bit reader overrun: bits ${this.index} of ${this.size_in_bits}; reading zeros`,
			);
		}
		return v;
	}

	/**
	 * get_float (GetBitContext.cpp:38–45) — 5 exponent bits, 23 mantissa bits,
	 * 1 sign bit: ldexpf(mantissa, power - 23).
	 * @returns {number}
	 */
	get_float() {
		const power = this.get_bits(5);
		let f = Math.fround(this.get_bits_long(23) * 2 ** (power - 23));
		if (this.get_bits(1)) f = -f;
		return f;
	}

	/** get_bits_align32 (GetBitContext.cpp:47–51) — skip to the next 32-bit word. */
	get_bits_align32() {
		const n = -this.get_bits_count() & 31;
		if (n) this.skip_bits(n);
	}

	/**
	 * get_bits_long (GetBitContext.cpp:53–61) — up to 32 bits, split at 16.
	 * @param {number} n
	 * @returns {number}
	 */
	get_bits_long(n) {
		if (n <= 17) return this.get_bits(n);
		const ret = this.get_bits(16);
		return (ret | (this.get_bits(n - 16) << 16)) >>> 0;
	}

	/** skip_bits (GetBitContext.h:84). */
	skip_bits(x) {
		this.index += x;
	}

	/** get_bits_count (GetBitContext.h:85). */
	get_bits_count() {
		return this.index;
	}

	/**
	 * merge (GetBitContext.cpp:127–147) — merge two consecutive lists of equal
	 * size, taking the left or right head depending on one bit per element.
	 * Offsets replace the C pointers (`dst`/`src` are `uint8_t*`).
	 * @param {Uint8Array} dst
	 * @param {number} dstOff
	 * @param {Uint8Array} src
	 * @param {number} srcOff
	 * @param {number} size
	 */
	merge(dst, dstOff, src, srcOff, size) {
		let size1 = size;
		let size2 = size;
		let d = dstOff;
		let s1 = srcOff;
		let s2 = srcOff + size;

		do {
			if (!this.get_bits(1)) {
				dst[d++] = src[s1++];
				size1--;
			} else {
				dst[d++] = src[s2++];
				size2--;
			}
		} while (size1 && size2);

		while (size1--) dst[d++] = src[s1++];
		while (size2--) dst[d++] = src[s2++];
	}

	/**
	 * read_tree (GetBitContext.cpp:85–118) — read the description of the Huffman
	 * tree used to decode one bundle (Bink video).
	 * @param {Tree} tree
	 */
	read_tree(tree) {
		const tmp1 = new Uint8Array(16);
		const tmp2 = new Uint8Array(16);
		let src = tmp1;
		let dst = tmp2;

		tree.vlc_num = this.get_bits(4);
		if (!tree.vlc_num) {
			for (let i = 0; i < 16; i++) tree.syms[i] = i;
			return;
		}
		if (this.get_bits(1)) {
			let len = this.get_bits(3);
			tmp1.fill(0);
			for (let i = 0; i <= len; i++) {
				tree.syms[i] = this.get_bits(4);
				tmp1[tree.syms[i]] = 1;
			}
			for (let i = 0; i < 16; i++) {
				if (!tmp1[i]) {
					// GetBitContext.cpp:104–106. Upstream writes past syms[16] when the
					// encoder repeats symbols; the port stops at the last slot and logs
					// (rule 12/21) instead of corrupting the neighbouring fields.
					if (len >= 15) {
						Log(
							LogLevel.ERROR,
							"BIKPlayer",
							"read_tree: too many symbols for a 16-entry tree (corrupt bundle header)",
						);
						break;
					}
					len += 1;
					tree.syms[len] = i;
				}
			}
		} else {
			const len = this.get_bits(2);
			for (let i = 0; i < 16; i++) src[i] = i;
			for (let i = 0; i <= len; i++) {
				const size = 1 << i;
				for (let t = 0; t < 16; t += size << 1) this.merge(dst, t, src, t, size);
				const swap = src; // std::swap(in, out) (GetBitContext.cpp:110)
				src = dst;
				dst = swap;
			}
			tree.syms.set(src.subarray(0, 16));
		}
	}

	/** debug (GetBitContext.cpp:149–153) — log the current bit position. */
	debug(prefix) {
		Log(LogLevel.ERROR, "BIKPlayer", `${prefix}: ${this.index}`);
	}
}
