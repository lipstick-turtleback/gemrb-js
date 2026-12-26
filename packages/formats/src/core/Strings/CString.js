// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Strings/CString.h
// Purpose: CString declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Strings/CString.h (round 382, wave 8).
//
// The case-insensitive string primitives and the fixed-width string type that
// ResRef (FixedSizeString<8, strnicmp>) and ieVariable (FixedSizeString<32,
// strnicmp>) ride upstream. stricmp/strnicmp are the POSIX strcasecmp/
// strncasecmp aliases (CString.h:27–28).
//
// Deviations: C++ size_t hash arithmetic is 64-bit; JS bitwise ops are 32-bit,
// so cstrHash keeps a uint32 (it only feeds hash bucketing, never behavior).
// std::tolower in the C locale is ASCII A-Z lowering. The FixedSizeString
// template parameters <LEN, CMP> become constructor arguments (size, cmp), and
// `explicit operator bool` becomes toBool() — JS has no conversion operator.
// FixedSizeString::Format rides the port's canonical fmt-lite (Strings/Format.js).

import { formatToN } from "./Format.js";

/** C-locale ASCII tolower (CString.h:51–54). */
function asciiToLower(c) {
	return c >= 65 && c <= 90 ? c + 32 : c;
}

/** strnicmp / strncasecmp (CString.h:28) — case-insensitive, up to n bytes,
 * treating end-of-string as the null terminator. */
export function strnicmp(a, b, n) {
	for (let i = 0; i < n; i++) {
		const ca = i < a.length ? asciiToLower(a.charCodeAt(i)) : 0;
		const cb = i < b.length ? asciiToLower(b.charCodeAt(i)) : 0;
		if (ca !== cb) return ca - cb;
		if (ca === 0) return 0;
	}
	return 0;
}

/** stricmp / strcasecmp (CString.h:27) — full case-insensitive compare. */
export function stricmp(a, b) {
	return strnicmp(a, b, Number.MAX_SAFE_INTEGER);
}

/** strncmp — case-sensitive, up to n bytes (the FixedSizeString default CMP). */
export function strncmp(a, b, n) {
	for (let i = 0; i < n; i++) {
		const ca = i < a.length ? a.charCodeAt(i) : 0;
		const cb = i < b.length ? b.charCodeAt(i) : 0;
		if (ca !== cb) return ca - cb;
		if (ca === 0) return 0;
	}
	return 0;
}

/** NoTransform (CString.h:33–36). */
export function noTransform(c) {
	return c;
}

/** CstrHash (CString.h:39) — nHash = (nHash << 5) ^ TRANS(c). */
export function cstrHash(str, transform = noTransform) {
	let nHash = 0;
	for (let i = 0; i < str.length; i++) {
		nHash = ((nHash << 5) ^ transform(str.charCodeAt(i))) >>> 0;
	}
	return nHash;
}

/** CstrHashCI (CString.h:56). */
export function cstrHashCI(str) {
	return cstrHash(str, asciiToLower);
}

/** CstrLess (CString.h:59) — min-length compare, then length tiebreak. */
export function cstrLess(lhs, rhs, cmp = strncmp) {
	const len = Math.min(lhs.length, rhs.length);
	const ret = cmp(lhs, rhs, len);
	if (ret === 0 && lhs.length < rhs.length) return true;
	return ret < 0;
}

/** CstrLessCI (CString.h:72). */
export function cstrLessCI(lhs, rhs) {
	return cstrLess(lhs, rhs, strnicmp);
}

/** CstrEq (CString.h:75) — length match + compare == 0. */
export function cstrEq(lhs, rhs, cmp = strncmp) {
	if (lhs.length !== rhs.length) return false;
	return cmp(lhs, rhs, lhs.length) === 0;
}

/** CstrEqCI (CString.h:84). */
export function cstrEqCI(lhs, rhs) {
	return cstrEq(lhs, rhs, strnicmp);
}

/** FixedSizeString (CString.h:87–305) — a null-padded fixed-width string.
 * @param value initial string @param size LEN @param cmp compare function */
export class FixedSizeString {
	/** static constexpr size_type npos = size_type(-1) (CString.h:115). */
	static npos = -1;

	constructor(value = "", size, cmp = strncmp) {
		this.size = size; // static Size (CString.h:114)
		this.cmp = cmp;
		this.buf = "\0".repeat(size);
		this.assign(value);
	}

	/** CopyFrom (CString.h:93–106) — copy min(srcLen, LEN), null-pad the rest. */
	assign(value) {
		const s = value == null ? "" : String(value);
		const n = Math.min(s.length, this.size);
		this.buf = s.slice(0, n) + "\0".repeat(this.size - n);
		return this;
	}

	/** length (CString.h:213–216) — strnlen up to the first null. */
	get length() {
		const nul = this.buf.indexOf("\0");
		return nul === -1 ? this.size : nul;
	}

	/** empty (CString.h:217–220). */
	empty() {
		return this.length === 0;
	}

	/** c_str (CString.h:231–234) / format_as — the null-terminated string. */
	cStr() {
		return this.buf.slice(0, this.length);
	}

	toString() {
		return this.cStr();
	}

	/** clear / Reset (CString.h:226–234). */
	clear() {
		this.buf = "\0".repeat(this.size);
	}

	reset() {
		this.clear();
	}

	/** erase (CString.h:147–153) — null-fill len chars from pos. */
	erase(pos, len = this.size) {
		const count = Math.min(len, this.size - pos);
		this.buf = this.buf.slice(0, pos) + "\0".repeat(count) + this.buf.slice(pos + count);
		return this;
	}

	/** Format (CString.h:156–165) — fmt::format_to_n into the fixed buffer.
	 * Upstream writes at most LEN+1 chars, sets str[LEN]='\0' and returns false
	 * when the rendering was longer than LEN; assign() gives the same observable
	 * buffer (LEN chars, null-padded).
	 * @returns {boolean} false when the formatted text did not fit */
	format(fmt, ...args) {
		const { text, ok } = formatToN(fmt, this.size, ...args);
		this.assign(text);
		return ok;
	}

	/** Append (CString.h:168–172) — copy s after the current length. */
	append(s) {
		const len = this.length;
		const room = this.size - len;
		const add = String(s).slice(0, room);
		this.buf = this.buf.slice(0, len) + add + "\0".repeat(room - add.length);
	}

	/** operator[] (CString.h:173–180). */
	charAt(i) {
		return this.buf[i];
	}

	/** operator== (CString.h:181–188). */
	equals(sv) {
		const s = sv instanceof FixedSizeString ? sv.cStr() : String(sv);
		if (s.length !== this.length) return false;
		return this.cmp(this.buf, s, this.length) === 0;
	}

	notEquals(sv) {
		return !this.equals(sv);
	}

	/** operator< (CString.h:193–197). */
	less(sv) {
		const s = sv instanceof FixedSizeString ? sv.cStr() : String(sv);
		const max = Math.min(s.length, this.size);
		return this.cmp(this.buf, s, max) < 0;
	}

	/** BeginsWith (CString.h:203–209). */
	beginsWith(sv) {
		const s = sv instanceof FixedSizeString ? sv.cStr() : String(sv);
		if (s.length > this.size) return false;
		return this.cmp(this.buf, s, s.length) === 0;
	}

	/** IsEmpty (CString.h:236–240) — str[0] == '\0'. */
	isEmpty() {
		return this.buf.charCodeAt(0) === 0;
	}

	/** explicit operator bool (CString.h:242–245) — the buffer's first byte is
	 * not the terminator. Upstream's conversion operator has no JS spelling. */
	toBool() {
		return this.buf.charCodeAt(0) !== 0;
	}

	/** explicit operator std::string (CString.h:246–249) — only the bytes before
	 * the terminator; toString() is the same value for JS callers. */
	toStdString() {
		return this.cStr();
	}

	/** begin (CString.h:251–254) — index of the first character. */
	begin() {
		return 0;
	}

	/** end (CString.h:256–259) — index one past the last character (length()). */
	end() {
		return this.length;
	}

	/** bufend (CString.h:261–263) — index one past the buffer (Size). */
	bufend() {
		return this.size;
	}

	/** Iterator protocol standing in for the const_iterator pair: yields the
	 * characters of the null-terminated view, like `begin()..end()`. */
	*[Symbol.iterator]() {
		for (let i = 0; i < this.length; i++) yield this.buf[i];
	}

	/** IsASCII (CString.h:301–304) — no high-bit (signed char < 0) bytes. */
	isASCII() {
		for (let i = 0; i < this.length; i++) {
			if (this.buf.charCodeAt(i) > 127) return false;
		}
		return true;
	}
}
