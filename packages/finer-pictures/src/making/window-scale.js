// How window art and icons are enlarged (owner requests 2026-12-24 and 2026-12-25;
// packages/finer-pictures/docs/how-it-works.md § Window art). Runs in the worker (scale-worker.js).
// SPDX-License-Identifier: GPL-2.0-or-later
import { shrink } from "@gemrb-js/upscalers";
import {
	createTwinStore,
	fingerprint,
	openDisk,
	PICTURE_VERSIONS,
	remembering,
} from "./twin-store.js";

/** Pictures whose enlarged original is still at hand, and the pixels of the largest: 16 MB at four times the size. */
const RECENT = 32;
const SMALL = 8192;

/**
 * An upscaler's `start` for pictures that were shrunk to fit their slot too: `W`x`H` is made from all of the original.
 * @param {{ times?: number, smooth?: boolean }} [how] `times`: how much larger its pictures are; `smooth`: hard edges become smooth lines
 */
export function fitting(start, { times = 2, smooth = false } = {}) {
	const recent = new Map(); // pictures by name, the newest last
	/** An icon is asked for in the sizes of all slots, one after the other: the network works once for them. */
	const once = (rgba, w, h) => {
		if (w * h > SMALL) return start(rgba, w, h, smooth);
		const name = `${w},${h},${fingerprint(rgba)}`;
		const finish = recent.get(name) ?? start(rgba, w, h, smooth);
		recent.delete(name);
		recent.set(name, finish);
		if (recent.size > RECENT) recent.delete(recent.keys().next().value);
		return finish;
	};
	return (rgba, w, h, W = 2 * w, H = 2 * h) => {
		if (W <= w && H <= h) return () => shrink(rgba, w, h, W, H);
		const finish = once(rgba, w, h);
		return () => {
			const large = finish();
			return large && shrink(large, times * w, times * h, W, H);
		};
	};
}

/**
 * By the network, with a memory in the browser.
 * @param {"windows"|"icons"} name of the kind, for the log and the browser's database
 * @param {ReturnType<import("@gemrb-js/upscalers").createUpscaler>} upscaler
 * @param {number} limit bytes in the browser, packed
 * @param {{ better?: typeof upscaler, smooth?: boolean, playing?: () => string }} [more] `better`: a slower one, for what is prepared before the game; `smooth`: hard
 *   edges become smooth lines, which is not for windows, whose corners have to meet; `playing`: the game they are made for
 */
export function createWindowScale(
	name,
	log,
	upscaler,
	limit,
	{ better, smooth = false, playing } = {},
) {
	const forgets = (why) => log(`enlarged ${name} are not kept in the browser: ${why}`);
	const store = createTwinStore(() => openDisk(`grb-twins-${name}`), limit, forgets, { playing });
	const recipes = PICTURE_VERSIONS[name];
	store.opened.then(() => store.only(Object.values(recipes)));
	const sized = (one) => fitting(one.start, { times: one.times, smooth });
	const scale = remembering(
		sized(upscaler),
		recipes.fast,
		store,
		better && { scale: sized(better), recipe: recipes.super },
	);
	scale.prepare = upscaler.prepare;
	return scale;
}
