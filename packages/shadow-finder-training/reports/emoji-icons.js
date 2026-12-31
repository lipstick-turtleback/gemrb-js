// SPDX-License-Identifier: GPL-2.0-or-later
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { loadNoto } from "../learning/noto.js";
/** Transfer compact pixel buffers in bounded batches to avoid serializing millions of numbers. */
export async function emojiIcons(held) {
	const bundle = await build({
		entryPoints: [resolve(import.meta.dirname, "../examples/emoji.js")],
		bundle: true,
		format: "iife",
		globalName: "emoji",
		write: false,
	});
	const browser = await chromium.launch({ channel: "chromium" });
	try {
		const page = await browser.newPage();
		page.on("console", (message) => console.log(message.text()));
		await loadNoto(page);
		await page.addScriptTag({ content: bundle.outputFiles[0].text });
		const counts = await page.evaluate((held) => {
			const { renderSources, objects, heldObjects } = window.emoji;
			window.pools = renderSources(held ? heldObjects : objects);
			return { local: window.pools.local.length, noto: window.pools.noto.length };
		}, held);
		const pools = { local: [], noto: [] };
		for (const [font, count] of Object.entries(counts)) {
			for (let i = 0; i < count; i += 100) {
				const batch = await page.evaluate(
					({ font, i }) =>
						window.pools[font]
							.slice(i, i + 100)
							.map(({ w, h, rgba }) => ({ w, h, rgba: btoa(String.fromCharCode(...rgba)) })),
					{ font, i },
				);
				for (const { w, h, rgba } of batch)
					pools[font].push({ w, h, rgba: Buffer.from(rgba, "base64"), font });
			}
		}
		return pools;
	} finally {
		await browser.close();
	}
}
