// SPDX-License-Identifier: GPL-2.0-or-later
// Build the README's collages from the pictures of the engine gallery (`npm run gallery:collage`).
//
// A panel names a gallery picture and the point of it that must stay in view, in pixels of a
// 1920×1080 picture, whatever size it was saved at. Pictures are cropped and placed side by side; nothing in them is changed.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const picture = (id) =>
	`data:image/webp;base64,${readFileSync(join(repo, "_engine_gallery_", `${id}.webp`)).toString("base64")}`;

const PLACES = [
	{ id: "promenade-by-day", at: [945, 440], zoom: 1.12 },
	{ id: "docks-at-night", at: [900, 440], zoom: 1.1 },
	{ id: "firkraag-the-red-dragon", at: [1130, 270], zoom: 1.4 },
	{ id: "saradush-siege-battle", at: [960, 440], zoom: 1.15 },
	{ id: "tree-of-life", at: [830, 440], zoom: 1.15 },
];
const WINDOW = [350, 38, 1220, 1004];
const WINDOWS = [
	{ id: "saradush-siege-battle", box: [345, 70, 1220, 1004] },
	{ id: "firkraag-the-red-dragon", box: [345, 0, 1220, 1004] },
	{ id: "character-record", box: WINDOW },
	{ id: "inventory", box: WINDOW },
	{ id: "area-map", box: WINDOW },
	{ id: "journal", box: WINDOW },
];
/** The same parts of the game's own picture, in game pixels from its middle: x, y, width, height. */
const TWICE = [
	{ old: "dragon-then", now: "dragon-now", box: [-90, -370, 340, 250] },
	{ old: "dragon-then", now: "dragon-now", box: [-418, 20, 340, 150] },
];

/** Pictures with a name in the corner. */
const TAGGED = `i{position:absolute}
	b{position:absolute;padding:8px 18px;border-radius:6px;background:#000b;font:26px/1.2 Georgia,serif;color:#f3e6c4}`;

/** The same moment, a switch off and on: the same part of both, in pixels of a 1920-wide picture. */
const PAIRS = [
	{
		off: "lines-stepped",
		on: "lines-sharp",
		box: [630, 270, 330, 250],
		tags: ["Sharp text and lines off", "On"],
	},
	{
		off: "edges-hard",
		on: "edges-soft",
		box: [890, 425, 200, 150],
		tags: ["Soft edges off", "On"],
	},
	{
		off: "edges-soft",
		on: "edges-outline",
		box: [890, 425, 200, 150],
		tags: ["Soft edges", "And creature outline"],
	},
	{
		off: "glow-off",
		on: "glow-on",
		box: [560, 200, 760, 500],
		tags: ["Foot circles", "Creature glow"],
	},
];

/** Slanted strips, each a part of one place. */
function places() {
	const [width, height, slant, gap] = [1920, 760, 150, 8];
	const step = (width + slant) / PLACES.length;
	const strips = PLACES.map(({ id, at, zoom }, i) => {
		const w = step + slant - gap;
		const x = Math.round(w / 2 - at[0] * zoom);
		const y = Math.min(0, Math.max(height - 1080 * zoom, Math.round(height / 2 - at[1] * zoom)));
		const style = `left:${i * step - slant}px;width:${w}px;background:url(${picture(id)}) ${x}px ${y}px / ${1920 * zoom}px auto`;
		return `<i style="${style}"></i>`;
	}).join("");
	const css = `i{position:absolute;top:0;height:100%;clip-path:polygon(${slant}px 0,100% 0,calc(100% - ${slant}px) 100%,0 100%)}
		h1{position:absolute;left:64px;bottom:56px;margin:0;font:700 104px/1 Georgia,serif;color:#f3e6c4;text-shadow:0 3px 18px #000,0 0 4px #000}
		b{position:absolute;inset:55% 0 0;background:linear-gradient(transparent,#000c)}
		p{position:absolute;left:70px;bottom:18px;margin:0;font:26px/1 Georgia,serif;color:#e6dcc6;text-shadow:0 2px 8px #000}`;
	return {
		width,
		height,
		css,
		body: `${strips}<b></b><h1>GemRB.js</h1><p>Infinity Engine games in your browser</p>`,
	};
}

/** The same moments side by side: 1024×768 on the left, 4K on the right, at one size. */
function thenAndNow() {
	const [half, gap] = [952, 16];
	let top = 0;
	const rows = TWICE.map(({ old, now, box: [x, y, w, h] }) => {
		const zoom = half / w; // screen pixels to a game pixel
		const height = Math.round(h * zoom);
		const side = (id, [frameW, frameH], left) =>
			`<i style="left:${left}px;top:${top}px;width:${half}px;height:${height}px;background:url(${picture(id)}) ${-(frameW / 2 + x) * zoom}px ${-(frameH / 2 + y) * zoom}px / ${frameW * zoom}px ${frameH * zoom}px"></i>`;
		const row = side(old, [1024, 768], 0) + side(now, [1366, 768], half + gap);
		top += height + gap;
		return row;
	}).join("");
	const tags = `<b style="left:18px;top:18px">1024×768, no filter</b><b style="left:${half + gap + 18}px;top:18px">4K, sharp text and lines, soft edges, FSR</b>`;
	return { width: 2 * half + gap, height: top - gap, css: TAGGED, body: rows + tags };
}

/** What the switches do to people and monsters. */
function creatures() {
	const [half, gap] = [952, 16];
	let top = 0;
	const rows = PAIRS.map(({ off, on, box: [x, y, w, h], tags }) => {
		const zoom = half / w;
		const height = Math.round(h * zoom);
		const side = (id, tag, left) =>
			`<i style="left:${left}px;top:${top}px;width:${half}px;height:${height}px;background:url(${picture(id)}) ${-x * zoom}px ${-y * zoom}px / ${1920 * zoom}px auto"></i><b style="left:${left + 18}px;top:${top + 18}px">${tag}</b>`;
		const row = side(off, tags[0], 0) + side(on, tags[1], half + gap);
		top += height + gap;
		return row;
	}).join("");
	return { width: 2 * half + gap, height: top - gap, css: TAGGED, body: rows };
}

/** The windows without the world around them, three a row. */
function windows() {
	const [gap, w] = [16, 624];
	const h = Math.round((w * WINDOWS[0].box[3]) / WINDOWS[0].box[2]);
	const cells = WINDOWS.map(({ id, box: [x, y, bw] }, i) => {
		const z = w / bw;
		const left = (i % 3) * (w + gap) + gap / 2;
		const top = Math.floor(i / 3) * (h + gap) + gap / 2;
		return `<i style="left:${left}px;top:${top}px;width:${w}px;height:${h}px;background:url(${picture(id)}) ${-x * z}px ${-y * z}px / ${1920 * z}px auto"></i>`;
	}).join("");
	return { width: 3 * (w + gap), height: 2 * (h + gap), css: "i{position:absolute}", body: cells };
}

const browser = await chromium.launch();
const temp = mkdtempSync(join(tmpdir(), "gemrb-collage-"));
try {
	for (const [name, { width, height, css, body }] of Object.entries({
		places: places(),
		windows: windows(),
		"then-and-now": thenAndNow(),
		creatures: creatures(),
	})) {
		const page = await browser.newPage({ viewport: { width, height } });
		await page.setContent(
			`<style>body{margin:0;background:#0b0a08;overflow:hidden}${css}</style>${body}`,
		);
		await page.waitForTimeout(500);
		const png = join(temp, `${name}.png`);
		await page.screenshot({ path: png });
		const out = join(repo, "docs/media", `gallery-${name}.webp`);
		execFileSync("cwebp", ["-quiet", "-q", "88", "-m", "6", "-sharp_yuv", png, "-o", out]);
		console.log(`gallery collage: ${out} ${width}×${height}`);
	}
} finally {
	await browser.close();
	rmSync(temp, { recursive: true, force: true });
}
