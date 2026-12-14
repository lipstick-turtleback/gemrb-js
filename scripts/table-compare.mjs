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

/**
 * Render a markdown table with every cell padded to its column width, which is
 * what prettier does to a table when `npm run check` formats the tree. The
 * generator used to emit raw rows, so `npm run port:audit` left
 * `docs/engine/filesystem-audit.md` unformatted and the next `prettier --check`
 * failed on a file nobody had edited — the reason the engine doc guide carried
 * a "follow the generator with prettier" note.
 *
 * @param {string[]} header the header cells, in order.
 * @param {string[][]} rows body cells, one array per row.
 * @returns {string[]} the table's lines, header and rule included.
 */
export function paddedTable(header, rows) {
	const all = [header, ...rows];
	const widths = header.map((_, i) => Math.max(...all.map((cells) => (cells[i] ?? "").length)));
	const line = (cells) => `| ${widths.map((w, i) => (cells[i] ?? "").padEnd(w)).join(" | ")} |`;
	return [line(header), `| ${widths.map((w) => "-".repeat(w)).join(" | ")} |`, ...rows.map(line)];
}
