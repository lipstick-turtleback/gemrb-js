// The worker's side of enlarging pictures (docs/engine/mechanics/presentation/rendering.md § A thread of its own).
// SPDX-License-Identifier: GPL-2.0-or-later

/** Milliseconds between two looks at what the graphics card has finished. */
const PAUSE = 4;

/**
 * Takes `{ kind, prepare: true }` to get a kind ready before its first picture, and `{ kind, id, args }` to enlarge
 * one. Each picture is answered once, with `{ id, out }`; without `out` it cannot be done. With `keep: true` it is only made
 * for the store, and answered with `{ id, kept: { key, size, fresh } }` once it is written, and with `out` as well for `show`; `about` is its name in the store, `quality` "super" for the slower network. `{ kind, log }` is a line for the log.
 * @param {Record<string, (log: (why: string) => void) => Function>} kinds each makes a scale when first asked for
 * @param {(message: object, give: ArrayBuffer[]) => void} post
 * @returns {(message: object) => void}
 */
export function createScaleHost(kinds, post, later = (work) => setTimeout(work, PAUSE)) {
	const scales = new Map();
	const waiting = new Map(); // id → { kind, finish, how }; the page asks for a limited number at once
	const preparing = new Set();
	let running = false;
	const logOf = (kind) => (log) => post({ kind, log }, []);
	const scaleOf = (kind) => {
		if (!scales.has(kind)) scales.set(kind, kinds[kind](logOf(kind)));
		return scales.get(kind);
	};
	/** `work()`; what it throws is logged and answered as impossible. */
	const attempt = (kind, work) => {
		try {
			return work();
		} catch (error) {
			const log = logOf(kind);
			log(`a picture could not be enlarged: ${error.message}`);
			return undefined;
		}
	};
	const answer = (id, made, { keep = false, show = false } = {}) => {
		const kept = keep && made ? { key: made.key, size: made.size, fresh: made.fresh } : undefined;
		const pixels = !keep ? made : show ? made?.pixels : null;
		// the store may still be writing the picture, so the page gets a copy to keep
		const out = pixels?.slice();
		post(kept ? { id, kept, out } : { id, out }, out ? [out.buffer] : []);
	};
	const turn = () => {
		running = false;
		for (const kind of preparing)
			if (attempt(kind, () => scaleOf(kind).prepare?.() ?? true) !== false) preparing.delete(kind);
		for (const [id, { kind, finish, how }] of waiting) {
			const made = attempt(kind, finish);
			if (made === null) continue;
			waiting.delete(id);
			answer(id, made, how);
		}
		run();
	};
	const run = () => {
		if (running || !(waiting.size || preparing.size)) return;
		running = true;
		later(turn);
	};
	return ({ kind, id, args, prepare, keep, show, about, quality }) => {
		if (prepare) preparing.add(kind);
		else {
			const finish = attempt(kind, () =>
				keep ? scaleOf(kind).keep({ show, about, quality }, ...args) : scaleOf(kind)(...args),
			);
			if (finish) waiting.set(id, { kind, finish, how: { keep, show } });
			else answer(id, undefined);
		}
		run();
	};
}
