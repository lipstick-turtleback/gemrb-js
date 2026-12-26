// SPDX-License-Identifier: GPL-2.0-or-later
// The IESDP sources behind the "Classic" columns of
// packages/engine-docs/mechanics/scripting/registrations/{actions,triggers,objects}.md: the three pages
// say the BG1 / BG2 / IWD cells are "IESDP numeric matches by name" (see the parent page's
// "Coverage and limitations", which names the sources). This module reads that checkout so each
// page's own test can compare its cells with it; nothing here decides what a cell should say.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = new URL("../../../../../_refs_/iesdp-master/", import.meta.url);

/** The IESDP checkout is optional in a fresh tree; tests skip when it is absent. */
export const present = existsSync(new URL("_data/actions/", ROOT));

const strip = (text) => text.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ");

/**
 * Action name → number, from `_data/actions/<n>[-variant].yml`. A number can carry several
 * per-game variants (`106-bg1.yml`, `106-bg2.yml`, `338-3.yml`), so every file for it is read.
 * @returns {Map<number, Set<string>>} lowercased names by number
 */
export function actionNumbers() {
	const map = new Map();
	const dir = fileURLToPath(new URL("_data/actions/", ROOT));
	const files = readdirSync(dir).filter((name) => /^\d+(-[a-z0-9-]+)?\.yml$/.test(name));
	for (const file of files) {
		const number = Number(file.split("-")[0].replace(/\.yml$/, ""));
		const name = /^name:\s*(.+)$/m.exec(readFileSync(`${dir}${file}`, "utf8"))?.[1];
		if (!name) continue;
		if (!map.has(number)) map.set(number, new Set());
		map.get(number).add(
			name
				.trim()
				.replace(/^["']|["']$/g, "")
				.toLowerCase(),
		);
	}
	return map;
}

/**
 * Trigger names by the number after masking the `0x4000` classic condition bit, from
 * `scripting/triggers/<file>` — the hex headings the parent page names.
 * @param {"bg1"|"bg2"|"totl"} game
 * @returns {Map<number, Set<string>>} lowercased names by number
 */
export function triggerNumbers(game) {
	const text = readFileSync(
		fileURLToPath(new URL(`scripting/triggers/${game}triggers.htm`, ROOT)),
		"utf8",
	);
	const map = new Map();
	for (const m of text.matchAll(/0x([0-9A-Fa-f]{4})\s+([A-Za-z0-9_]+)/g)) {
		const id = Number.parseInt(m[1], 16) & 0x3fff;
		if (!map.has(id)) map.set(id, new Set());
		map.get(id).add(m[2].toLowerCase());
	}
	return map;
}

/**
 * Object-filter names by number, from `files/ids/<dir>/object.htm`.
 * @param {"bg1"|"bg2"|"iwd"} dir
 * @returns {Map<number, Set<string>>} lowercased names by number
 */
export function objectNumbers(dir) {
	const text = strip(
		readFileSync(fileURLToPath(new URL(`files/ids/${dir}/object.htm`, ROOT)), "utf8"),
	);
	const map = new Map();
	for (const m of text.matchAll(/(?:^|\s)(\d{1,3})\s+([A-Za-z][A-Za-z0-9_]*)/g)) {
		const id = Number(m[1]);
		if (!map.has(id)) map.set(id, new Set());
		map.get(id).add(m[2].toLowerCase());
	}
	return map;
}

/**
 * The cells of one page's tables: `{ name, cells }` for every registration row. `cells` starts
 * at the first classic column (the pages differ: actions and triggers carry a Flags column,
 * objects does not).
 * @param {string} page markdown text
 * @param {number} firstClassic index of the BG1 cell within the row's cells
 */
export function classicRows(page, firstClassic) {
	return page
		.split("\n")
		.filter((line) => /^\|\s*[a-z0-9_]+\s*\|\s*\d+\s*\|/.test(line))
		.map((line) =>
			line
				.split("|")
				.slice(1, -1)
				.map((cell) => cell.trim()),
		)
		.map((cells) => ({ name: cells[0], cells: cells.slice(firstClassic, firstClassic + 3) }));
}

/**
 * Compare one page's classic cells against an IESDP number→names map.
 * @returns {string[]} one message per cell whose number or name does not match
 */
export function compareClassic(rows, sources, labels) {
	const wrong = [];
	for (const { name, cells } of rows) {
		for (const [i, cell] of cells.entries()) {
			if (!/^(0x[0-9a-f]+|\d+)$/i.test(cell)) continue;
			const id = /^0x/i.test(cell) ? Number.parseInt(cell, 16) & 0x3fff : Number(cell);
			const names = sources[i].get(id);
			if (!names) wrong.push(`${name} ${labels[i]}: ${cell} has no IESDP entry`);
			else if (!names.has(name.toLowerCase()))
				wrong.push(`${name} ${labels[i]}: IESDP ${cell} is ${[...names].join("/")}`);
		}
	}
	return wrong;
}
