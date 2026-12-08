// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata
// Upstream: {fmt} (fetched by GemRB; core/Strings/CString.h includes it for
//           FixedSizeString::Format, Logging.h:31–36 uses it for Log(...))
// Purpose: the canonical fmt-style formatter every GemRB call site that writes
//          "{}" placeholders rides.
// Readiness: 90% (reviewed against upstream)
// Priority: wave 10
// End GemRB port metadata

/**
 * fmt::format-lite for the JS port — the one canonical placeholder engine.
 *
 * GemRB formats through {fmt}: `"{} {} damage taken."` (Actor.cpp:4604),
 * `FixedSizeString::Format` (`fmt::format_to_n`, CString.h:156–165) and
 * `Log(level, owner, fmt, args...)` (`Logging.h:31–36`). This module is the
 * single home for that substitution so the string type and the loggers do not
 * each grow their own dialect (rule 4).
 *
 * Supported: `{}` (next positional argument, in order), `{N}` (0-based
 * explicit index), and the `{{` / `}}` escapes.
 *
 * Deviations (recorded in docs/engine/decisions.md, r1693):
 * - No format specs (`{:d}`, `{:.2f}`, `{:#x}`): JS `String()` already matches
 *   the integer case GemRB uses, and a spec parser nobody calls would be an
 *   invented mechanism (rule 11). A spec is left verbatim in the output rather
 *   than silently mangled, so a transcribe error is visible.
 * - A `{}` with no argument left is left verbatim (the pre-r1693 `logFormat`
 *   behaviour); stray extra arguments are appended by the caller that wants
 *   that (logFormat), never dropped silently here.
 */

const PLACEHOLDER = /\{\{|\}\}|\{(\d*)\}/g;

/**
 * @param {string} fmt the format string
 * @param {...any} args substitution arguments
 * @returns {string}
 */
export function fmtFormat(fmt, ...args) {
	let next = 0;
	return String(fmt).replace(PLACEHOLDER, (match, index) => {
		if (match === "{{") return "{";
		if (match === "}}") return "}";
		const i = index === "" ? next++ : Number(index);
		if (i >= args.length) return match; // no argument: stay visible, never silent
		if (index === "" && Number.isNaN(i)) return match;
		const v = args[i];
		return typeof v === "object" && v !== null ? safeStringify(v) : String(v);
	});
}

/**
 * How many arguments a format string consumes: `{}` counts in appearance order,
 * `{N}` consumes up to `N + 1`. Callers that append stray arguments (logFormat)
 * or that must refuse extras use this instead of re-parsing the dialect.
 * @param {string} fmt
 * @returns {number}
 */
export function fmtArity(fmt) {
	let next = 0;
	let max = 0;
	for (const m of String(fmt).matchAll(PLACEHOLDER)) {
		if (m[0] === "{{" || m[0] === "}}") continue;
		const i = m[1] === "" ? next++ : Number(m[1]);
		if (i + 1 > max) max = i + 1;
	}
	return max;
}

/**
 * `fmt::format_to_n(begin, maxLen + 1, fmt, ...)` (CString.h:156–165): write at
 * most `maxLen` characters and report whether the full rendering fit.
 * @param {string} fmt
 * @param {number} maxLen
 * @param {...any} args
 * @returns {{ text: string, ok: boolean }} `ok` is false when fmt would have
 *   written more than `maxLen` characters (upstream returns false there and
 *   still leaves a terminator at `str[LEN]`).
 */
export function formatToN(fmt, maxLen, ...args) {
	const full = fmtFormat(fmt, ...args);
	return { text: full.slice(0, Math.max(maxLen, 0)), ok: full.length <= maxLen };
}

/** Port diagnostic boundary (Logging.h:31). Copy bounded plain data without
 * reading accessors, calling toJSON, or retaining live resource objects. */
export function diagnosticSnapshot(value) {
	const active = new Set();
	let entries = 64;
	let characters = 4096;
	const text = (value) => {
		const length = Math.min(value.length, characters, 1024);
		characters -= length;
		return length === value.length ? value : `${value.slice(0, length)}…`;
	};
	const copy = (value, depth) => {
		if (typeof value === "string") return text(value);
		if (typeof value === "bigint" || typeof value === "symbol") return text(String(value));
		if (typeof value === "function") return "[Function]";
		if (value === null || typeof value !== "object") return value;
		if (active.has(value)) return "[Circular]";
		if (depth >= 4 || entries <= 0) return "[Truncated]";
		const array = Array.isArray(value);
		const proto = Object.getPrototypeOf(value);
		if (!array && proto !== Object.prototype && proto !== null) {
			const name = Object.getOwnPropertyDescriptor(proto, "constructor")?.value;
			return typeof name === "function" ? `[${text(name.name)}]` : "[Object]";
		}
		active.add(value);
		const out = array ? [] : {};
		const put = (key, result) =>
			Object.defineProperty(out, key, {
				value: result,
				enumerable: true,
				configurable: true,
			});
		if (array) {
			const length = Math.min(value.length, 16, entries);
			for (let i = 0; i < length && entries > 0; i++) {
				entries--;
				put(i, copy(Object.getOwnPropertyDescriptor(value, i)?.value, depth + 1));
			}
			if (out.length < value.length) out.push("[Truncated]");
		} else {
			for (const key in value) {
				if (entries <= 0 || characters <= 0) {
					put("…", "[Truncated]");
					break;
				}
				const descriptor = Object.getOwnPropertyDescriptor(value, key);
				if (!descriptor) continue;
				entries--;
				put(text(key), "value" in descriptor ? copy(descriptor.value, depth + 1) : "[Accessor]");
			}
		}
		active.delete(value);
		return out;
	};
	try {
		return copy(value, 0);
	} catch {
		// rule 12: exempt — reporting through the logger would recurse into this formatter
		// (the logger formats its own messages through it). The marker is what
		// scripts/check-catch-logs.mjs reads.
		return "[unserializable]";
	}
}

/** JSON-ish rendering of the bounded diagnostic snapshot. */
export function safeStringify(value) {
	return JSON.stringify(diagnosticSnapshot(value));
}
