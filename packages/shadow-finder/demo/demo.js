// Takes the shadow off an icon: a drawn shield, or a file of your own.
// SPDX-License-Identifier: MIT

import { createShadowFinder, findShadow, takeApart } from "@gemrb-js/shadow-finder";

const main = document.querySelector("main");
const finder = createShadowFinder();

function addPicture(title, rgba, w, h) {
	const figure = document.createElement("figure");
	const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
	const caption = document.createElement("figcaption");
	caption.textContent = title;
	canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
	figure.append(canvas, caption);
	main.append(figure);
}

/** A shaded shield with a dark handle across it, over its black shadow. */
function drawShield() {
	const [w, h] = [56, 56];
	const rgba = new Uint8Array(w * h * 4);
	const shield = (x, y) => (x - 22) ** 2 + (y - 22) ** 2 < 18 ** 2;
	const handle = (x, y) => Math.abs(x - y) < 3 && x > 1 && x < 47;
	for (let y = 0, i = 0; y < h; y++)
		for (let x = 0; x < w; x++, i += 4) {
			const light = 1.1 - Math.hypot(x - 16, y - 15) / 45 + ((x * 7 + y * 13) % 11) / 90;
			if (shield(x, y)) rgba.set([200 * light, 160 * light, 70 * light, 255], i);
			else if (handle(x, y)) rgba.set([70 * light, 45 * light, 30 * light, 255], i);
			else if (shield(x - 5, y - 4) || handle(x - 5, y - 4)) rgba[i + 3] = 255;
		}
	return { data: rgba, width: w, height: h };
}

async function show({ data, width: w, height: h }) {
	main.replaceChildren();
	addPicture("As it is", data, w, h);
	const answers = {
		"the network": await finder.find(data, w, h),
		"the rules": findShadow(data, w, h),
	};
	for (const [name, mask] of Object.entries(answers)) {
		const { clean, shade } = takeApart(data, mask ?? new Uint8Array(w * h));
		addPicture(mask ? `Without its shadow, by ${name}` : `No shadow, say ${name}`, clean, w, h);
		if (mask) addPicture(`The shadow alone, by ${name}`, shade, w, h);
	}
}

document.getElementById("file").addEventListener("change", async ({ target }) => {
	const [file] = target.files;
	if (!file) return;
	const image = await createImageBitmap(file);
	const pen = new OffscreenCanvas(image.width, image.height).getContext("2d");
	pen.drawImage(image, 0, 0);
	await show(pen.getImageData(0, 0, image.width, image.height));
});
await show(drawShield());
