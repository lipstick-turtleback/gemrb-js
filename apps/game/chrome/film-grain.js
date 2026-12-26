// Film grain over the finished picture (owner request, 2026-12-24): fine noise that is another one
// thirty times a second. A tile of noise is laid over the stage and blended by the browser, so it costs
// the game no frame time and goes with every filter, or none. "Overlay" blending is what film does too:
// it shows most in the middle tones and leaves black and white alone.
// SPDX-License-Identifier: GPL-2.0-or-later
import { mainLogger } from "@gemrb-js/engine";
import { bindSwitch } from "./page-chrome.js";

/** One tile of noise, in real pixels. The stage is covered with it, and every step moves it. */
export const TILE = 256;
/** How far one grain goes from the middle grey, as a standard deviation of 255. 13 was a little
 * too much (owner, 2026-12-24). */
const STRENGTH = 9;

/**
 * Grey noise around 128 with a normal spread, opaque. Each grain shares some light with its right and
 * lower neighbour, as grains are a little larger than a pixel; the tile's edges join.
 * @param {number} size
 * @param {() => number} random
 * @returns {Uint8ClampedArray} RGBA
 */
export function grainPixels(size = TILE, random = Math.random) {
	const raw = new Float32Array(size * size);
	for (let i = 0; i < raw.length; i++)
		raw[i] = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
	const out = new Uint8ClampedArray(raw.length * 4);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const right = raw[y * size + ((x + 1) % size)];
			const below = raw[((y + 1) % size) * size + x];
			const light = (raw[y * size + x] + 0.5 * right + 0.5 * below) / Math.sqrt(1.5);
			const at = (y * size + x) * 4;
			out.fill(128 + light * STRENGTH, at, at + 3);
			out[at + 3] = 255;
		}
	return out;
}

/**
 * Bind the "Film grain" switch. `?grain=0|1` sets it for one visit.
 * @param {HTMLElement} stage
 * @param {URLSearchParams} params
 */
export function bindFilmGrain(stage, params) {
	let sheet = null;
	const make = () => {
		const tile = document.createElement("canvas");
		tile.width = tile.height = TILE;
		const context = tile.getContext("2d");
		if (!context) {
			mainLogger.error("Host", "Film grain: this browser gives no 2D canvas");
			return null;
		}
		context.putImageData(new ImageData(grainPixels(), TILE, TILE), 0, 0);
		const el = document.createElement("div");
		el.className = "film-grain";
		el.style.backgroundImage = `url(${tile.toDataURL()})`;
		const size = () => {
			el.style.backgroundSize = `${TILE / (globalThis.devicePixelRatio || 1)}px`;
		};
		size();
		globalThis.addEventListener?.("resize", size); // another screen, or the page's own zoom
		// before the page's own panels, which lie at the same height and stay clean
		stage.querySelector("#view").after(el);
		return el;
	};
	bindSwitch(
		"film-grain",
		"grb.filmGrain",
		(on) => {
			if (on) sheet ??= make();
			if (sheet) sheet.hidden = !on;
		},
		params.get("grain"),
	);
}
