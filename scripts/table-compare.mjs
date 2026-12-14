// SPDX-License-Identifier: GPL-2.0-or-later
// Compare a generated markdown page with its committed copy without tripping
// over prettier's table padding.
//
// `npm run check` formats every markdown page, which pads each table cell to its
// column width and widens the rule lines. A generated page is written raw, so a
// plain text comparison between the two can never match — the drift gate that
// `scripts/port-files.mjs` carries therefore never fired (it was also missing
// from `npm run check`). What matters is what the page *says*: prose has to
// match exactly, and a table row is a sequence of cell texts, so only the
// padding and the rule widths are dropped.

/**
 * Reduce a markdown page to the text a reader sees, padding removed.
 *
 * A line outside a table is trimmed and kept verbatim. A table rule line
 * (`| --- | --- |`) carries only widths, so it becomes the same marker on both
 * sides. A table row becomes `|cell|cell|` with each cell's inner text trimmed,
 * so a changed cell or a missing row still differs.
 *
 * @param {string} text a whole markdown file.
 * @returns {string} a comparable rendering.
 */
export function comparable(text) {
	return text
		.split("\n")
		.map((line) => {
			const trimmed = line.trim();
			if (!trimmed.startsWith("|")) return trimmed;
			if (/^\|[\s:|-]+\|$/.test(trimmed)) return "|---|";
			return trimmed
				.replace(/\s*\|\s*/g, "|")
				.replace(/^\||\|$/g, "")
				.split("|")
				.map((cell) => cell.trim())
				.join("|");
		})
		.join("\n");
}
