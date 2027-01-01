// SPDX-License-Identifier: GPL-2.0-or-later
import { heldObjects, objects } from "../examples/emoji.js";

/** Only pass the requested split to Chromium. All selected symbols are single
 * Unicode scalars, sometimes followed by an emoji presentation selector. */
export async function emojiArt(held = false) {
	const symbols = (held ? heldObjects : objects).split(" ");
	const artwork = {};
	for (const [name, collection] of [
		["twitter", "twemoji"],
		["fluent", "fluent-emoji-flat"],
	]) {
		const { icons, chars } = await import(`@iconify-json/${collection}`);
		artwork[name] = symbols.map((symbol) => {
			const key = chars[symbol.codePointAt(0).toString(16)];
			const icon = icons.icons[key];
			if (!icon) throw new Error(`${collection} has no artwork for ${symbol}`);
			const width = icon.width ?? icons.width,
				height = icon.height ?? icons.height;
			return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 ${width} ${height}">${icon.body}</svg>`;
		});
	}
	return artwork;
}
