// Shows one small picture enlarged in each way: a drawn sword, or a file of your own.
// SPDX-License-Identifier: MIT

import { createUpscaler, enlarge, realEsrgan } from "@gemrb-js/upscalers";

const fast = createUpscaler();
const better = createUpscaler({ network: realEsrgan() });
/** What it is called, how much larger it is, and how it is made. */
const WAYS = [
	["As it is", 1, (rgba) => rgba],
	["xBR", 2, enlarge],
	["Anime4K", 2, (...picture) => fast.upscale(...picture)],
	["Anime4K, smooth edge", 2, (...picture) => fast.upscale(...picture, { smooth: true })],
	["Real-ESRGAN", 4, (...picture) => better.upscale(...picture)],
	["Real-ESRGAN, smooth edge", 4, (...picture) => better.upscale(...picture, { smooth: true })],
];

const figures = WAYS.map(([title]) => {
	const figure = document.createElement("figure");
	const canvas = document.createElement("canvas");
	const caption = document.createElement("figcaption");
	caption.textContent = title;
	figure.append(canvas, caption);
	document.querySelector("main").append(figure);
	return { canvas, caption };
});

/** A sword with a hard edge, as the art of old games has it. */
function drawSword() {
	const canvas = new OffscreenCanvas(64, 64);
	const pen = canvas.getContext("2d");
	const line = (color, width, ...points) => {
		pen.strokeStyle = color;
		pen.lineWidth = width;
		pen.beginPath();
		for (const [x, y] of points) pen.lineTo(x, y);
		pen.stroke();
	};
	line("#7f8a99", 7, [18, 46], [58, 6]);
	line("#dfe7f2", 3, [17, 45], [57, 5]);
	line("#8a5a22", 5, [6, 58], [18, 46]);
	line("#d9a441", 5, [10, 38], [26, 54]);
	pen.fillStyle = "#b3202c";
	pen.beginPath();
	pen.arc(6, 58, 4, 0, 7);
	pen.fill();
	const picture = pen.getImageData(0, 0, 64, 64);
	for (let i = 0; i < picture.data.length; i += 4)
		if (picture.data[i + 3] > 127) picture.data[i + 3] = 255;
		else picture.data.fill(0, i, i + 4);
	return picture;
}

function show({ data, width, height }) {
	for (const [i, [title, times, make]] of WAYS.entries()) {
		const { canvas, caption } = figures[i];
		const from = performance.now();
		// each tells of its own failure and leaves the others alone
		Promise.resolve(make(new Uint8Array(data), width, height))
			.then((rgba) => {
				const [W, H] = [width * times, height * times];
				Object.assign(canvas, { width: W, height: H });
				const pixels = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length);
				canvas.getContext("2d").putImageData(new ImageData(pixels, W, H), 0, 0);
				caption.textContent = `${title}: ${W}×${H}, ${Math.round(performance.now() - from)} ms`;
			})
			.catch((error) => {
				caption.textContent = `${title}: ${error.message}`;
			});
	}
}

document.getElementById("file").addEventListener("change", async ({ target }) => {
	const [file] = target.files;
	if (!file) return;
	const image = await createImageBitmap(file);
	const pen = new OffscreenCanvas(image.width, image.height).getContext("2d");
	pen.drawImage(image, 0, 0);
	show(pen.getImageData(0, 0, image.width, image.height));
});
show(drawSword());
