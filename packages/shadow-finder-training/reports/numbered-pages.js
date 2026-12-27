/** Many icons on pages of the same size, each with a number, so that one can be named: made to look through them all. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { rm } from "node:fs/promises";
import { CELL, iconCells, safe, writePages } from "./labeled-pictures.js";

/** Icons on a page, and pictures beside each other. */
const [ON_A_PAGE, ACROSS] = [180, 12];

/**
 * @param {string} name of the files; each gets the number of its page behind it
 * @param {{title: string, text: string, icons: {icon: object, name: string, note?: string, views: Function[]}[], first?: number}} list
 *   `text` may have tags. All icons have as many views as the first one; `first` is the number of the first icon
 * @returns {Record<string, string>} the pages, for `writePages`
 */
export function numberedPages(name, { title, text, icons, first = 1 }) {
	const pages = {};
	const count = Math.ceil(icons.length / ON_A_PAGE);
	for (let page = 0; page < count; page++) {
		const from = page * ON_A_PAGE;
		const part = icons.slice(from, from + ON_A_PAGE);
		const views = part[0].views.length;
		const width = views * CELL + (views - 1) * 3;
		const tiles = part.map(
			(one, n) => `<figure style="width: ${width}px">${iconCells(one.icon, one.views)}
				<div style="margin-top: 2px; font-size: 12px; line-height: 1.2; overflow-wrap: anywhere">
				<b style="font-size: 15px">${first + from + n}</b> ${safe(one.name)}<br><small style="font-size: 12px">${safe(one.note ?? "")}</small></div></figure>`,
		);
		const numbers = `${first + from} to ${first + from + part.length - 1}`;
		pages[`${name}-${page + 1}`] =
			`<h1>${safe(title)}: page ${page + 1} of ${count}, icons ${numbers}</h1><p>${text}</p>
			<div style="display: grid; gap: 10px; grid-template-columns: repeat(${Math.floor(ACROSS / views)}, ${width}px)">${tiles.join("")}</div>`;
	}
	return pages;
}

/** Writes pages into a folder that holds nothing else: what is in it from before is deleted, or old pages would stay behind new ones. */
export async function writeAnew(folder, pages) {
	await rm(folder, { recursive: true, force: true });
	return writePages(folder, pages);
}
