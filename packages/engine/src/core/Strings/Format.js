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
 * Deviations (recorded in docs/engine/decisions.md, r1692):
 * - No format specs (`{:d}`, `{:.2f}`, `{:#x}`): JS `String()` already matches
 *   the integer case GemRB uses, and a spec parser nobody calls would be an
 *   invented mechanism (rule 11). A spec is left verbatim in the output rather
 *   than silently mangled, so a transcribe error is visible.
 * - A `{}` with no argument left is left verbatim (the pre-r1692 `logFormat`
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

/** JSON-ish rendering for objects (what {fmt} does for a container-ish argument
 * in practice, and what the logger printed before r1692). */
export function safeStringify(v) {
	try {
		return JSON.stringify(v);
	} catch {
		// Deliberately silent and NOT a rule-12 violation: this is the logger's own
		// stringifier, so logging the failure here would re-enter the logger on the
		// same value (unbounded recursion). The visible "[unserializable]" marker is
		// the report — the line still reaches the console with its context (w9 L-4).
		return "[unserializable]";
	}
}
