/** Opens a browser page without a window and runs learning/lesson.js in it. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";

import { emojiArt } from "./emoji-art.js";
import { loadNoto } from "./noto.js";

async function bundleLesson() {
	const { outputFiles } = await build({
		entryPoints: [resolve(import.meta.dirname, "lesson.js")],
		bundle: true,
		format: "iife",
		globalName: "lesson",
		logLevel: "silent",
		write: false,
	}).catch((error) => {
		if (!/@tensorflow/.test(error.message)) throw error;
		throw new Error(
			'TensorFlow.js is missing: run "npm install" in packages/shadow-finder-training/ first',
		);
	});
	return outputFiles[0].text;
}

/**
 * @param {object} given what `learn` in learning/lesson.js takes
 * @param {{save: (network: {layers: object[]}) => Promise<void>, tell: (news: object) => void|Promise<void>, log: (line: string) => void}} hooks
 */
export async function runLesson(given, { save, tell, log }) {
	const content = await bundleLesson();
	const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal"] });
	try {
		const page = await browser.newPage();
		page.on("console", (message) => log(message.text()));
		if (given.emoji) await loadNoto(page);
		await page.addScriptTag({ content });
		await page.exposeFunction("save", save);
		await page.exposeFunction("tell", tell);
		await page.evaluate((all) => window.lesson.learn(all), {
			...given,
			artwork: given.emoji ? await emojiArt() : undefined,
		});
	} finally {
		await browser.close();
	}
}
