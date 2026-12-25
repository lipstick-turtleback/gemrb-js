// The window of "Prepare pictures": how far each kind is, what it takes, and the last pictures made
// (owner request 2026-12-25; docs/engine/mechanics/presentation/rendering.md § Prepared before the game).
// Host chrome only (rule 5).
// SPDX-License-Identifier: GPL-2.0-or-later
import { traceIcon } from "./icon-line.js";
import { RECENT } from "./prepare-pictures.js";

const count = (n) => n.toLocaleString("en-US");
const megabytes = (bytes) => `${(bytes / 1e6).toFixed(bytes < 99.5e6 ? 1 : 0)} MB`;

/** What the player reads at the end. */
const ENDS = {
	done: ["Your pictures are ready", "The game shows them at once from now on, on every visit."],
	stopped: ["Stopped", "What is ready stays. The next time goes on from here."],
	unable: [
		"This computer can’t enlarge pictures",
		"The browser gave no access to the graphics card. The game plays as well with the original art.",
	],
	full: [
		"The browser has no room left",
		"What is ready stays. Free some disk space, or allow this page to store files, then go on.",
	],
	failed: ["Something went wrong", "What is ready stays. The game itself is not affected."],
};

/**
 * A picture over its dark line and its soft shadow, as the game shows it. Both are black.
 * @param {{rgba: Uint8Array, w: number, h: number, icon?: boolean, shadow: {rgba: Uint8Array, w: number, h: number, rim: number} | null}} picture
 * @returns {{rgba: Uint8ClampedArray, w: number, h: number}}
 */
export function asShown({ rgba, w, h, icon, shadow }) {
	const line = icon ? traceIcon(rgba, w, h) : null;
	const rim = Math.max(shadow?.rim ?? 0, line?.rim ?? 0);
	const [wide, high] = [w + 2 * rim, h + 2 * rim];
	const out = new Uint8ClampedArray(wide * high * 4);
	const lay = (from, opacity) => {
		if (!from) return;
		const edge = rim - from.rim;
		for (let y = 0, i = 0; y < from.h; y++)
			for (let x = 0; x < from.w; x++, i++) {
				const o = ((y + edge) * wide + x + edge) * 4 + 3;
				out[o] = 255 - ((255 - out[o]) * (255 - opacity(i))) / 255;
			}
	};
	lay(shadow, (i) => shadow.rgba[i * 4 + 3]);
	lay(line, (i) => line.alpha[i]);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const [i, o] = [(y * w + x) * 4, ((y + rim) * wide + x + rim) * 4];
			const own = rgba[i + 3] / 255;
			const below = (out[o + 3] / 255) * (1 - own);
			const sum = own + below;
			if (!own) continue;
			for (let c = 0; c < 3; c++) out[o + c] = (rgba[i + c] * own) / sum;
			out[o + 3] = 255 * sum;
		}
	return { rgba: out, w: wide, h: high };
}

const shareOf = ({ done, total }) => (total ? done / total : 1);

/** The words and the bar under the title while it works. */
export function summary({ kinds }) {
	const sum = (key) => kinds.reduce((all, kind) => all + kind[key], 0);
	const [total, done] = [sum("total"), sum("done")];
	return {
		// each kind counts the same: one window takes as long as a hundred icons
		part: kinds.reduce((all, kind) => all + shareOf(kind), 0) / (kinds.length || 1),
		text: `${count(done)} of ${count(total)} done, ${count(total - done)} to go · ${count(sum("pictures"))} pictures, ${megabytes(sum("bytes"))}`,
	};
}

/**
 * @param {HTMLDialogElement} dialog of index.html
 * @param {{ stop: () => void, close: (play: boolean) => void }} does
 */
export function openPrepareDialog(dialog, { stop, close }, frame = requestAnimationFrame) {
	const part = (name) => dialog.querySelector(`[data-prepare="${name}"]`);
	const rows = new Map();
	const { ownerDocument: page } = dialog;
	const make = (tag, props = {}, ...children) => {
		const node = Object.assign(page.createElement(tag), props);
		node.append(...children);
		return node;
	};
	const pictures = Array.from({ length: RECENT }, () => {
		const canvas = make("canvas", { width: 1, height: 1 });
		const name = make("figcaption");
		return { canvas, name, box: make("figure", {}, make("div", {}, canvas), name), shown: null };
	});
	part("recent").replaceChildren(...pictures.map(({ box }) => box));
	part("kinds").replaceChildren();
	let ended = false;
	const row = ({ id, title }) => {
		if (!rows.has(id)) {
			const [figures, bar] = [
				make("span"),
				make("progress", { max: 1, value: 0, ariaLabel: title }),
			];
			part("kinds").append(make("li", {}, make("strong", { textContent: title }), figures, bar));
			rows.set(id, { figures, bar });
		}
		return rows.get(id);
	};
	const show = (state) => {
		for (const kind of state.kinds) {
			const { figures, bar } = row(kind);
			const wrong = kind.failed ? `, ${count(kind.failed)} left out` : "";
			figures.textContent = `${count(kind.done)} of ${count(kind.total)} · ${megabytes(kind.bytes)}${wrong}`;
			bar.value = shareOf(kind);
		}
		const { text, part: share } = summary(state);
		part("total").textContent = text;
		part("bar").value = share;
		for (const [i, place] of pictures.entries()) {
			const picture = state.recent[i];
			if (!picture || picture === place.shown) continue;
			place.shown = picture;
			place.name.textContent = picture.name;
			const { rgba, w, h } = asShown(picture);
			Object.assign(place.canvas, { width: w, height: h });
			place.canvas.getContext("2d").putImageData(new ImageData(rgba, w, h), 0, 0);
		}
	};
	let latest = null;
	const button = part("stop");
	const play = part("play");
	play.hidden = true;
	button.textContent = "Stop";
	button.disabled = false;
	const leave = () => {
		if (ended) return close(false);
		button.disabled = true; // the last few are still finished
		stop();
	};
	button.onclick = leave;
	play.onclick = () => close(true);
	dialog.oncancel = (event) => {
		event.preventDefault(); // Escape does what the button does
		leave();
	};
	dialog.showModal();
	return {
		/** Drawn once for each picture of the screen, however often it changes. */
		changed(state) {
			if (!latest)
				frame(() => {
					const now = latest;
					latest = null;
					show(now);
				});
			latest = state;
		},
		/** @param {keyof typeof ENDS} end */
		end(end) {
			ended = true;
			const [title, text] = ENDS[end];
			part("title").textContent = title;
			part("text").textContent = text;
			button.textContent = "Back to the title page";
			button.disabled = false;
			play.hidden = end === "unable";
			(play.hidden ? button : play).focus();
		},
	};
}
