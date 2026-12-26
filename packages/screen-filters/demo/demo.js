// Shows one picture through each filter, beside the plain one: a drawn scene, or a file of your own.
// SPDX-License-Identifier: MIT

import { createFilterChain, filters, loadFilter } from "@gemrb-js/screen-filters";

const SIZE = { width: 320, height: 200 };
const main = document.querySelector("main");
const move = document.getElementById("move");
const picture = Object.assign(document.createElement("canvas"), SIZE);
const pen = picture.getContext("2d");
let own = null; // the visitor's picture
let shown = 0; // how many pictures there were

/** Slopes, thin lines, flat colors and small letters: what filters do well or badly. */
function drawScene(time) {
	const { width, height } = picture;
	const sky = pen.createLinearGradient(0, 0, 0, height);
	sky.addColorStop(0, "#20304f");
	sky.addColorStop(1, "#4f2030");
	pen.fillStyle = sky;
	pen.fillRect(0, 0, width, height);
	for (let i = 0; i < 9; i++) {
		const x = ((i * 41 + time / 40) % (width + 30)) - 30;
		const y = 40 + ((i * 37) % (height - 90));
		pen.fillStyle = `hsl(${i * 40} 70% 55%)`;
		pen.strokeStyle = "#000";
		pen.beginPath();
		if (i % 2) pen.arc(x + 12, y + 12, 12, 0, 7);
		else pen.rect(x, y, 22, 22);
		pen.fill();
		pen.stroke();
	}
	pen.strokeStyle = "#ffffff80";
	pen.beginPath();
	for (let i = 0; i < 12; i++) {
		pen.moveTo(0, height);
		pen.lineTo(width, height - i * 14);
	}
	pen.stroke();
	pen.fillStyle = "#fff";
	pen.font = "10px monospace";
	pen.fillText("The quick brown fox 0123456789", 8, 16);
}

/** One picture on the page; returns the place for its caption's settings. */
function addFigure(title, url) {
	const figure = document.createElement("figure");
	const frame = document.createElement("div");
	const canvas = Object.assign(document.createElement("canvas"), SIZE);
	const caption = document.createElement("figcaption");
	const name = Object.assign(document.createElement(url ? "a" : "strong"), { textContent: title });
	if (url) name.href = url;
	frame.append(canvas);
	caption.append(name);
	figure.append(frame, caption);
	main.append(figure);
	return { canvas, caption };
}

function addSlider(caption, chain, { name, label, min, max, step }, value) {
	const input = Object.assign(document.createElement("input"), {
		type: "range",
		min,
		max,
		step,
		value,
	});
	input.addEventListener("input", () => chain.setParam(name, Number(input.value)));
	const line = document.createElement("label");
	line.append(label, input);
	caption.append(line);
}

async function addFilter(value, title = value) {
	const { canvas, caption } = addFigure(
		title,
		filters.find(({ name }) => name === value)?.url ?? value,
	);
	const fail = (message) =>
		caption.append(
			Object.assign(document.createElement("span"), { className: "error", textContent: message }),
		);
	try {
		const filter = await loadFilter(value);
		const chain = createFilterChain({ source: canvas, filter, presented: () => shown, log: fail });
		for (const param of chain.params)
			addSlider(caption, chain, param, filter.params?.[param.name] ?? param.def);
	} catch (error) {
		fail(error.message);
	}
	return canvas;
}

const canvases = [addFigure("Without a filter").canvas];
const asked = new URLSearchParams(location.search).get("filter");
if (asked) canvases.push(await addFilter(asked));
for (const { name, label } of filters) canvases.push(await addFilter(name, label));

document.getElementById("file").addEventListener("change", async ({ target }) => {
	const [file] = target.files;
	if (!file) return;
	own = await createImageBitmap(file);
	for (const canvas of canvases) Object.assign(canvas, { width: own.width, height: own.height });
	show(own);
});

function show(image) {
	for (const canvas of canvases) canvas.getContext("2d").drawImage(image, 0, 0);
	shown++;
}

let still = false;
function frame(time) {
	requestAnimationFrame(frame);
	if (own || (still && !move.checked)) return;
	still = !move.checked;
	drawScene(time);
	show(picture);
}
requestAnimationFrame(frame);
