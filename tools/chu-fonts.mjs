// SPDX-License-Identifier: GPL-2.0-or-later
// The game's TrueType letters for the headless window tools. A headless browser runs the page's own
// platform-web/src/font-face.js once per face, and the engine gets the same letters as in the game.
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

/** Every letter the game's texts can hold: Latin-1 and Latin Extended-A ("Ninjatō"), and what Windows-1252 puts in its gap. */
const CHARS = [
	...Array.from({ length: 352 }, (_, i) => i + 32),
	...[..."€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ"].map((c) => c.charCodeAt(0)),
];

/** @returns {Promise<{loadFontFace: Function, close: () => Promise<void>}>} */
export async function openFontFaces() {
	const source = await readFile(
		new URL("../packages/platform-web/src/font-face.js", import.meta.url),
		"utf8",
	);
	const browser = await chromium.launch({ headless: true });
	const page = await browser.newPage();
	await page.addScriptTag({ content: source.replace("export async function", "async function") });
	const loadFontFace = async (bytes, pxSize) => {
		const face = await page.evaluate(
			async ({ data, size, chars }) => {
				const canvas = (w, h) =>
					Object.assign(document.createElement("canvas"), { width: w, height: h });
				const raw = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
				const f = await loadFontFace(raw, size, canvas);
				const kerning = [];
				for (const a of chars)
					for (const b of chars) {
						const by = f.getKerningOffset(a, b);
						if (by) kerning.push([`${a},${b}`, by]);
					}
				return {
					baseline: f.baseline,
					lineHeight: f.lineHeight,
					spaceWidth: f.spaceWidth,
					kerning,
					glyphs: chars.map((c) => {
						const g = f.getGlyph(c);
						return [c, g && { ...g, coverage: [...g.coverage] }];
					}),
				};
			},
			{ data: Buffer.from(bytes).toString("base64"), size: pxSize, chars: CHARS },
		);
		const glyphs = new Map(
			face.glyphs.map(([c, g]) => [c, g && { ...g, coverage: Uint8Array.from(g.coverage) }]),
		);
		const kerning = new Map(face.kerning);
		return {
			baseline: face.baseline,
			lineHeight: face.lineHeight,
			spaceWidth: face.spaceWidth,
			getGlyph: (chr) => glyphs.get(chr) ?? null,
			getKerningOffset: (a, b) => kerning.get(`${a},${b}`) ?? 0,
		};
	};
	return { loadFontFace, close: () => browser.close() };
}
