// What the wizard "Prepare finer pictures" says and shows; prepare-wizard.jsx draws it (owner requests 2026-12-25;
// docs/engine/mechanics/presentation/rendering.md § Prepared before the game). Host chrome only (rule 5).
// SPDX-License-Identifier: GPL-2.0-or-later
import { traceIcon } from "./icon-line.js";

export const count = (n) => n.toLocaleString("en-US");
export const megabytes = (bytes) => `${(bytes / 1e6).toFixed(bytes < 99.5e6 ? 1 : 0)} MB`;

/** What the player reads at the end. */
export const ENDS = {
	done: ["Your pictures are ready", "The game shows them at once from now on, on every visit."],
	stopped: ["Stopped", "What is ready stays. The next time goes on from here."],
	unable: [
		"This computer can’t enlarge pictures",
		"The browser gave no access to the graphics card. The game plays as well with the original art.",
	],
	unableSuper: [
		"Super quality does not work here",
		"The browser could not run the larger network. Fast quality works without it.",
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

/** How far a kind is, by the time its things take (`COST` in prepare-pictures.js) where that is known. */
export const shareOf = ({ done, total, worked = done, work = total }) => (work ? worked / work : 1);

/** The words and the bar under the title while it works. */
export function summary({ kinds }) {
	const sum = (key) => kinds.reduce((all, kind) => all + kind[key], 0);
	const [total, done] = [sum("total"), sum("done")];
	return {
		// one window takes as long as a hundred icons
		part: shareOf({
			worked: kinds.reduce((all, { done, worked = done }) => all + worked, 0),
			work: kinds.reduce((all, { total: things, work = things }) => all + work, 0),
		}),
		text: `${count(done)} of ${count(total)} done, ${count(total - done)} to go · ${count(sum("pictures"))} pictures, ${megabytes(sum("bytes"))}`,
	};
}

/** What is left, in words. The first seconds say little. */
export function timeLeft(took, part) {
	if (part >= 1) return "Writing the last ones…";
	const left = (took / 1000 / part) * (1 - part);
	if (took < 4000 || !(left < 36_000)) return "Working out how long it takes…";
	if (left < 50) return `About ${Math.max(5, Math.ceil(left / 10) * 10)} seconds to go`;
	const minutes = Math.round(left / 60) || 1;
	return `About ${minutes} minute${minutes > 1 ? "s" : ""} to go`;
}
