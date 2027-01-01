// SPDX-License-Identifier: GPL-2.0-or-later
import { readFile } from "node:fs/promises";

/** Install the pinned Google font only on the training or reporting page. */
export async function loadNoto(page) {
	const file = new URL(
		"./files/noto-color-emoji-emoji-400-normal.woff2",
		import.meta.resolve("@fontsource/noto-color-emoji"),
	);
	const data = await readFile(file, "base64");
	await page.evaluate(async (data) => {
		const face = new FontFace("Training Noto", `url(data:font/woff2;base64,${data})`);
		document.fonts.add(await face.load());
	}, data);
}
