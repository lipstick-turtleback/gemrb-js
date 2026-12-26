// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Strings/StringConversion.cpp core/Strings/StringConversion.h
// Purpose: StringConversion implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Strings/StringConversion.h +
// StringConversion.cpp (round 405, wave 8). Encoding conversion between the
// game's byte encodings (TLK/INI) and JS strings.
//
import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";

// Deviations: GemRB uses iconv to/from UTF-16; JS strings are already UTF-16,
// so the decode direction is TextDecoder(encoding) and the UTF-8 encode
// direction is TextEncoder. The core supports Windows-1252 directly and accepts
// an injected encoder for other charsets. The core->TLKEncoding global is injected.

/** EncodingStruct (StringConversion.h:13–18). */
export class EncodingStruct {
	constructor(encoding = "ISO-8859-1", widechar = false, multibyte = false, zerospace = false) {
		this.encoding = encoding;
		this.widechar = widechar;
		this.multibyte = multibyte;
		this.zerospace = zerospace;
	}
}

/**
 * The GemRB encoding table names (`unhardcoded/shared/{chinese,japanese,korean}.ini`,
 * `LoadEncoding`'s `[encoding] TLKEncoding`) mapped onto the labels the platform decoder
 * knows. GemRB names an iconv charset; the port decodes through TextDecoder, whose labels are
 * the WHATWG set: "EUCKR" is not one of them ("euc-kr" is), while GBK/BIG5/SJIS/UTF-8/
 * ISO-8859-1 are accepted as-is (marked port addition — the charset name is the same bytes-
 * to-text law either way). `StringConversion.cpp:28–47`.
 */
const DECODER_LABELS = Object.freeze({
	EUCKR: "euc-kr",
});

/**
 * TextDecoder has no "ASCII" label; windows-1252 is its superset. A charset outside the
 * WHATWG set (an iconv-only name a host configured) is a logged refusal, not a silent empty
 * string (rule 12).
 */
function decoderFor(encoding) {
	const name = String(encoding ?? "").trim();
	const upper = name.toUpperCase();
	if (upper === "ASCII") return new TextDecoder("windows-1252");
	const label = DECODER_LABELS[upper] ?? name;
	try {
		return new TextDecoder(label);
	} catch (err) {
		Log(
			LogLevel.ERROR,
			"StringConversion",
			`unknown text encoding '${name}' (no decoder label); reading as windows-1252: ${err?.message ?? err}`,
		);
		return new TextDecoder("windows-1252");
	}
}

/** StringFromEncodedData (StringConversion.cpp:14–50) — bytes → string. */
export function stringFromEncodedData(bytes, encoding) {
	if (!bytes || bytes.length === 0) return "";
	try {
		return decoderFor(encoding).decode(bytes);
	} catch (err) {
		// iconv_open / iconv failure → empty (upstream silent); rule-12 marked port addition
		Log(
			LogLevel.DEBUG,
			"StringConversion",
			`decode failed for encoding ${encoding}: ${err?.message ?? err}`,
		);
		return "";
	}
}

/** StringFromEncodedView (StringConversion.cpp:59–68). */
export function stringFromEncodedView(bytes, encoding) {
	return stringFromEncodedData(bytes, encoding.encoding ?? encoding);
}

/** StringFromASCII (StringConversion.cpp:64–68). */
export function stringFromASCII(bytes) {
	return stringFromEncodedData(bytes, "ASCII");
}

/** StringFromUtf8 (StringConversion.cpp:89–97). */
export function stringFromUtf8(bytes) {
	return stringFromEncodedData(bytes, "UTF-8");
}

/** StringFromTLK (StringConversion.cpp:70–85) — TLK encoding injected. */
export function stringFromTLK(bytes, tlkEncoding) {
	if (tlkEncoding.widechar) {
		// wchar_t bytes → UTF-16 (platform LE).
		return new TextDecoder("utf-16le").decode(bytes);
	}
	return stringFromEncodedData(bytes, tlkEncoding.encoding);
}

/** MBStringFromString (StringConversion.cpp:132–142) — string → UTF-8 bytes,
 * truncated at the first null. */
export function mbStringFromString(str) {
	const bytes = new TextEncoder().encode(str);
	const zero = bytes.indexOf(0);
	return zero === -1 ? bytes : bytes.slice(0, zero);
}

// Reverse the WHATWG windows-1252 mappings used by TextDecoder.
const CP1252_REVERSE = (() => {
	const decoder = new TextDecoder("windows-1252");
	const map = new Map();
	for (let byte = 0x80; byte <= 0x9f; byte++) map.set(decoder.decode(Uint8Array.of(byte)), byte);
	return map;
})();

/**
 * The label `TextDecoder` actually decodes `label` with (WHATWG canonical name).
 * The write side of every conversion must agree with the read side: `ISO-8859-1`
 * and `latin1` both canonicalise to `windows-1252`, so a string written with the
 * cp1252 table reads back unchanged. A label the platform does not know keeps its
 * own spelling — the caller then reports the refusal once, in its own words
 * (the unmappedEncodings line below, or stringFromEncodedData's error), so a
 * broken encoding name is still never silent (rule 12) and never logged twice.
 * @param {string} label
 * @returns {string}
 */
export function canonicalDecoderLabel(label) {
	try {
		return new TextDecoder(label).encoding;
	} catch {
		// rule 12: exempt — this is the label lookup, not a failure path of its own: the
		// caller reports the unknown encoding once (unmappedEncodings) so the same refusal
		// is never logged twice.
		return label;
	}
}

/** The characters Windows-1252 keeps in 0x80–0x9F: dashes, curly quotes, the ellipsis … */
export const CP1252_PUNCTUATION = Object.freeze([...CP1252_REVERSE]);

export function windows1252Byte(character) {
	const code = character.charCodeAt(0);
	return code < 0x80 || (code >= 0xa0 && code <= 0xff) ? code : CP1252_REVERSE.get(character);
}

/** Encodings the port already reported as unmapped (bounded by the number of real
 * encodings a game declares — a handful; r1683 W10-SVC-9). */
const unmappedEncodings = new Set();

/** RecodedStringFromWideStringBytes (StringConversion.cpp:94–124) — string →
 * bytes in the target encoding. UTF-8 uses TextEncoder, and an injected
 * encode(str, encoding) can supply a platform iconv equivalent. */
export function recodedStringFromString(str, encoding, encode = null) {
	if (str.length === 0) return new Uint8Array(0);
	if (encoding.toUpperCase() === "UTF-8") return new TextEncoder().encode(str);
	if (encode) return encode(str, encoding);
	if (canonicalDecoderLabel(encoding) === "windows-1252") {
		const bytes = new Uint8Array(str.length);
		for (let i = 0; i < str.length; i++) {
			const byte = windows1252Byte(str[i]);
			// StringConversion.cpp:114–120 returns an empty result on conversion failure.
			if (byte === undefined) return new Uint8Array(0);
			bytes[i] = byte;
		}
		return bytes;
	}
	// latin1 fallback: low byte of each code unit. Upstream hands every encoding to
	// iconv (`RecodedStringFromWideStringBytes`, StringConversion.cpp:94–124) and logs an
	// ERROR when that fails; the port has no iconv, so it keeps the latin-1 projection but
	// says which encoding lost its real conversion (rule 12, r1683 W10-SVC-9). One line
	// per distinct encoding, so a cp1251 install logs once, not per string.
	if (!unmappedEncodings.has(encoding)) {
		unmappedEncodings.add(encoding);
		Log(
			LogLevel.WARNING,
			"String",
			`no encoder seam for encoding '${encoding}' — decoding as latin-1 (iconv would have converted it)`,
		);
	}
	const out = new Uint8Array(str.length);
	for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
	return out;
}

/** TLKStringFromString (StringConversion.cpp:144–154) — string → TLK bytes. */
export function tlkStringFromString(str, tlkEncoding, encode = null) {
	const bytes = recodedStringFromString(str, tlkEncoding.encoding, encode);
	const zero = bytes.indexOf(0);
	return zero === -1 ? bytes : bytes.slice(0, zero);
}
