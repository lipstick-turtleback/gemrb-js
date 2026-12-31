/**
 * Pictures with words on them: a title, what to look for, and names. A browser page lays them out, since that has letters, and is then
 * photographed.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { encodePng, GROUND } from "./png.js";

export const STYLE = `
	body { margin: 0; background: #fff; color: #1f2328; font: 17px/1.35 system-ui, sans-serif; }
	main { padding: 16px; }
	img { display: block; image-rendering: pixelated; border-radius: 6px; }
	b { font-size: 20px; }
	h1 { margin: 4px 0 6px; font-size: 27px; }
	h2 { grid-column: 1 / -1; margin: 14px 0 0; font-size: 21px; }
	p { margin: 0 0 8px; max-width: 1050px; } p b { font-size: inherit; white-space: nowrap; }
	small { color: #59636e; font-size: 15px; }
	figure { margin: 0; text-align: center; }
	.top { text-align: center; }
	.bad { color: #b42318; } .good { color: #18794e; } .lost { color: #1d4ed8; }
	.pair, .cells { display: flex; gap: 3px; }
	.sheet { display: grid; gap: 14px 26px; margin-top: 14px; }
	.heads { display: flex; gap: 3px; } .heads small { width: 108px; text-align: center; line-height: 1.15; align-self: end; }
	.name { margin-top: 2px; font-size: 14px; text-align: left; } .name span { color: #59636e; }
	table { border-collapse: collapse; margin: 14px 0; }
	th, td { padding: 6px 14px; border-bottom: 1px solid #d1d9e0; text-align: right; }
	th:first-child, td:first-child { text-align: left; max-width: 420px; }
	td b { font-size: 17px; } td small { display: block; }
	thead th { vertical-align: bottom; } .first { border-left: 2px solid #d1d9e0; }
 main:has(.summary, .sheet .heads) {
  background: #f2f5f8; padding: 28px 30px; color: #172f45;
  border-top: 6px solid #08786d; font-variant-numeric: tabular-nums;
  h1 { font-size: 30px; letter-spacing: -.7px; margin: 0 0 6px; }
  p { color: #45596c; max-width: 1240px; line-height: 1.5; }
  .summary {display:flex; margin: 20px 0; background:#15334a; color:#d5e6f4; border-radius:10px;}
  .summary div {flex:1; padding:16px 24px; border-left:1px solid #436074;}
  .summary div:first-child {border:none;}
  strong {color:white; font-size:30px; margin-right:10px;}
  table {width:100%; background:white; font-size:16px; margin-bottom:18px;}
  td,th {padding:9px 11px; border-color:#dbe4eb;}
  th {background:#e2ebf1; font-weight:600; white-space:nowrap;}
  thead tr:first-child th {background:#28485e; color:white;}
  thead tr:first-child th:last-child {background:#086f65;}
  th small {color:#364e61; font-size:14px;}
  tbody tr:nth-child(even) {background:#f8fafc;}
  td:first-child {font-weight:600; min-width:330px;}
  td small {font-size:14px; font-weight:400;}
  td b {font-size:inherit; background:#d8f4e8; color:#046048; padding:3px 6px; border-radius:4px;}
  .sheet {gap:14px 18px; margin-top:20px;}
  figure {background:white; border-radius:9px; padding:10px; border:1px solid #dbe4eb;}
  .name {font-weight:650; margin-top:7px; max-width:441px; overflow-wrap:anywhere;}
  .name span {font-weight:400; margin-left:6px;}
  .heads {background:#23435b; border-radius:7px; padding:10px 11px;}
  .heads small {color:white; font-weight:600; font-size:14px;}
  .heads small:last-child {color:#8fefdc;}
 }`;

/** Names come from the games' files, so they may hold any letter. */
export const safe = (text) => String(text).replace(/[&<>"]/g, (one) => `&#${one.charCodeAt(0)};`);

/**
 * An `img` of `size` pixels.
 * @param {(x: number, y: number) => ArrayLike<number>|null} colorAt null is a pixel that is not there
 * @param {number} width on the page
 */
export function pixelImage(size, width, colorAt) {
	const rgba = new Uint8Array(size * size * 4).fill(255);
	for (let i = 0; i < size * size; i++)
		rgba.set(colorAt(i % size, Math.floor(i / size)) ?? GROUND, i * 4);
	const png = Buffer.from(encodePng(rgba, size, size)).toString("base64");
	return `<img width="${width}" height="${width}" src="data:image/png;base64,${png}">`;
}

/** Red and blue on a pale gray picture: seen well on every thing, whatever its colors. */
export const [RED, BLUE] = [
	[220, 20, 30],
	[20, 70, 235],
];
const pale = ([r, g, b]) => Array(3).fill(Math.round(165 + (r + g + b) / 9));

/** The ways to show an icon; each gives the color of its pixel `i`. */
export const VIEWS = {
	asItIs: () => (_, color) => color,
	without: (mask) => (i, color) => (mask?.[i] ? null : color),
	/** Pixels of the first mask in red, of the second in blue. */
	marked: (red, blue) => (i, color) => (red?.[i] ? RED : blue?.[i] ? BLUE : pale(color)),
};

/** What is small is shown twice as large as the others. */
const [LARGE, SMALL] = [72, 36];
export const CELL = 108;

/** The part of a picture that is not empty: its left, top, width and height. */
function boxOf({ w, h, rgba }) {
	const [xs, ys] = [0, 0].map(() => ({ min: Infinity, max: -1 }));
	for (let i = 0; i < w * h; i++) {
		if (rgba[i * 4 + 3] < 128) continue;
		for (const [range, at] of [
			[xs, i % w],
			[ys, Math.floor(i / w)],
		]) {
			range.min = Math.min(range.min, at);
			range.max = Math.max(range.max, at);
		}
	}
	if (xs.max < 0) return [0, 0, w, h];
	return [xs.min, ys.min, xs.max - xs.min + 1, ys.max - ys.min + 1];
}

/** One icon, once for each of its views, always at the same place. */
export function iconCells({ w, h, rgba }, views) {
	const [x0, y0, wide, high] = boxOf({ w, h, rgba });
	const size = Math.max(wide, high) <= SMALL ? SMALL : LARGE;
	const [left, top] = [wide, high].map((one) => Math.floor((size - one) / 2));
	const cells = views.map((view) =>
		pixelImage(size, CELL, (px, py) => {
			const [x, y] = [px - left + x0, py - top + y0];
			const i = y * w + x;
			if (x < 0 || y < 0 || x >= w || y >= h || rgba[i * 4 + 3] < 128) return null;
			return view(i, rgba.subarray(i * 4, i * 4 + 3));
		}),
	);
	return `<div class="cells">${cells.join("")}</div>`;
}

function iconRow({ icon, note, views }) {
	const { name } = icon;
	const text = note ? ` <span>${safe(note)}</span>` : "";
	return `<figure>${iconCells(icon, views)}<div class="name">${safe(name)}${text}</div></figure>`;
}

/**
 * A page of icons.
 * @param {object} sheet
 * @param {string} sheet.title
 * @param {string} sheet.text what they are and what to look for; may have tags
 * @param {string[]} sheet.columns what each view shows; may have tags
 * @param {{icon: object, note?: string, views: Function[]}[]} sheet.rows
 */
export function iconPage({ title, text, columns, rows }) {
	const across = Math.min(rows.length, columns.length > 3 ? 3 : 4);
	const heads = `<div class="heads">${columns.map((one) => `<small>${one}</small>`).join("")}</div>`;
	return `<h1>${title}</h1><p>${text}</p>
		<div class="sheet" style="grid-template-columns: repeat(${across}, max-content)">
			${heads.repeat(across)}${rows.map(iconRow).join("")}
		</div>`;
}

/**
 * Writes each page as a picture. A name without a page has nothing to show today, and its picture from before is deleted.
 * @param {string} folder
 * @param {Record<string, string|null>} pages by the name of the file, without its ending
 * @returns {Promise<string[]>} the files
 */
export async function writePages(folder, pages) {
	await mkdir(folder, { recursive: true });
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage({
			deviceScaleFactor: 2,
			viewport: { width: 1500, height: 900 },
		});
		const files = [];
		for (const [name, html] of Object.entries(pages)) {
			const path = resolve(folder, `${name}.png`);
			if (!html) {
				await rm(path, { force: true });
				continue;
			}
			await page.setContent(
				`<style>${STYLE}</style><main style="display: inline-block">${html}</main>`,
			);
			await page.locator("main").screenshot({ path });
			files.push(path);
		}
		return files;
	} finally {
		await browser.close();
	}
}
