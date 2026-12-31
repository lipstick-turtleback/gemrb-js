// SPDX-License-Identifier: GPL-2.0-or-later
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
/** Use the training browser's local font, keeping its pixels out of the repository. */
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
		await page.addScriptTag({ content: bundle.outputFiles[0].text });
		const icons = await page.evaluate(
			(held) =>
				window.emoji
					.renderEmoji(held ? window.emoji.heldObjects : window.emoji.objects)
					.map(({ w, h, rgba }) => ({ w, h, rgba: Array.from(rgba) })),
			held,
		);
		return icons.map(({ w, h, rgba }) => ({ w, h, rgba: Uint8Array.from(rgba) }));
	} finally {
		await browser.close();
	}
}
