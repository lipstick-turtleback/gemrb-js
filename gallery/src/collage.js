// SPDX-License-Identifier: GPL-2.0-or-later
// Builds the collages of the README files, and the small pictures of the game's welcome screen, from the pictures of the
// gallery (`npm run gallery:collage`). The page itself (apps/game/index.html) names the latter.
//
// A panel names a gallery picture and the point of it that must stay in view, in pixels of a
// 1920×1080 picture, whatever size it was saved at. Pictures are cropped and placed side by side; nothing in them is changed.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { GALLERY, pictureFile, picturesOf, readGallery } from "./scenes.js";

const files = new Map(picturesOf(readGallery()).map((one) => [one.id, pictureFile(one)]));
/** A picture of the gallery, by its name alone. */
function fileOf(id) {
	if (!files.has(id)) throw new Error(`collage: the gallery has no picture ${id}`);
	return join(GALLERY, "pictures", files.get(id));
}

const picture = (id) => `data:image/webp;base64,${readFileSync(fileOf(id)).toString("base64")}`;

const PLACES = [
	{ id: "suldanessellar", at: [1130, 455], zoom: 1.02 },
	{ id: "firkraag-in-an-ice-storm", at: [960, 400], zoom: 1.02 },
	{ id: "saradush-meteor-swarm", at: [770, 420], zoom: 1.1 },
	{ id: "planar-sphere-ice-room", at: [960, 500], zoom: 1.25 },
	{ id: "tree-of-life", at: [830, 440], zoom: 1.15 },
];
/** The same parts of the game's own picture, in game pixels from its middle: x, y, width, height. */
const TWICE = [
	{ old: "dragon-then", now: "dragon-now", box: [-90, -370, 340, 250] },
	{ old: "dragon-then", now: "dragon-now", box: [-418, 20, 340, 150] },
];

/** Pictures with a name in the corner. */
const TAGGED = `i{position:absolute}
	b{position:absolute;padding:8px 18px;border-radius:6px;background:#000b;font:26px/1.2 Georgia,serif;color:#f3e6c4}`;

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
	const tags = `<b style="left:18px;top:18px">As in 2000: 1024×768, no filter</b><b style="left:${half + gap + 18}px;top:18px">Now, on a 4K screen</b>`;
	return { width: 2 * half + gap, height: top - gap, css: TAGGED, body: rows + tags };
}

const page = dirname(fileURLToPath(import.meta.resolve("@gemrb-js/game/manifest.webmanifest")));
const welcome = readFileSync(join(page, "index.html"), "utf8");
for (const [, src, ...size] of welcome.matchAll(
	/<img src="(\.\/previews\/[^"]+)" width="(\d+)" height="(\d+)"/g,
)) {
	const from = fileOf(basename(src, ".webp"));
	const out = join(page, src);
	execFileSync("cwebp", [
		"-quiet",
		"-q",
		"74",
		"-m",
		"6",
		"-sharp_yuv",
		"-resize",
		...size,
		from,
		"-o",
		out,
	]);
	console.log(`gallery preview: ${out}`);
}

const browser = await chromium.launch();
const temp = mkdtempSync(join(tmpdir(), "gemrb-collage-"));
try {
	for (const [name, { width, height, css, body }] of Object.entries({
		places: places(),
		"then-and-now": thenAndNow(),
	})) {
		const page = await browser.newPage({ viewport: { width, height } });
		await page.setContent(
			`<style>body{margin:0;background:#0b0a08;overflow:hidden}${css}</style>${body}`,
		);
		await page.waitForTimeout(500);
		const png = join(temp, `${name}.png`);
		await page.screenshot({ path: png });
		const out = join(GALLERY, "collages", `${name}.webp`);
		execFileSync("cwebp", ["-quiet", "-q", "88", "-m", "6", "-sharp_yuv", png, "-o", out]);
		console.log(`gallery collage: ${out} ${width}×${height}`);
	}
} finally {
	await browser.close();
	rmSync(temp, { recursive: true, force: true });
}
