// The title page's "Prepare finer pictures": window art, buttons and the icons of items and spells, enlarged once before the
// game begins and kept in the browser (owner request 2026-12-25; docs/engine/mechanics/presentation/rendering.md
// § Prepared before the game). Each picture gets the very name the game asks for later, so nothing is made twice.
// What figures hold and wear is in prepare-figures.js. Bodies and creatures stay out: their colors belong to each character, so
// there is no full set of them.
// SPDX-License-Identifier: GPL-2.0-or-later
import { joinHalves } from "./window-art.js";

/** Pictures the worker has at once, and their pixels: an enlarged window alone takes 12 MB, several times over. */
const UNDER_WAY = 12;
const PIXELS_UNDER_WAY = 1_600_000;
/** Milliseconds between two pictures shown; more often nobody could look, and each has to be brought to the page. */
const LOOK_MS = 300;
/** Pictures shown in the dialog. */
export const RECENT = 5;
/** The room a slot leaves for its icon: buttons of 52 and of 42 pixels, less the engine's margin of 5 (GUIScript.js, fitItemIcon). */
const SLOTS = [47, 37];

/**
 * Every picture that the windows of the game name: backgrounds, and the buttons with all their states. `buttons` and
 * `backgrounds` are those that only the game's scripts name.
 */
export function windowArt({ packs, buttons, backgrounds, readChu, background, frames }) {
	const seen = new Set();
	const once = (kind, name) => {
		const key = `${kind} ${name.toUpperCase()}`;
		return name && !seen.has(key) && seen.add(key) !== undefined;
	};
	const [large, small] = [[], []];
	const back = (name) => {
		if (name && once("mos", name))
			large.push({ name, sprites: () => [background(name)].filter(Boolean) });
	};
	for (const pack of packs) {
		const chu = readChu(pack);
		if (!chu) continue;
		for (const { backgroundFlag, backgroundMos } of chu.windows)
			if (backgroundFlag === 1) back(backgroundMos);
		for (const control of chu.controls)
			if (control?.image && once("bam", control.image))
				small.push({ name: control.image, sprites: () => frames(control.image) });
	}
	for (const name of backgrounds) back(name);
	for (const name of buttons)
		if (once("bam", name)) small.push({ name, sprites: () => frames(name) });
	return [...large, ...small];
}

/**
 * The icons of items and spells, one entry for each of them, as the game shows them: in slots, books and descriptions.
 * `slots` are the pictures on empty slots and small buttons, which are drawn as they are. `titleOf(strref)` reads a name for people.
 */
export function icons({
	slots,
	items,
	spells,
	getItem,
	freeItem,
	getSpell,
	freeSpell,
	titleOf,
	frame,
	fit,
	frames,
}) {
	const seen = new Set();
	const fresh = (ref) => {
		const key = ref?.toUpperCase();
		return key && !seen.has(key) && seen.add(key) ? [ref] : [];
	};
	const fitted = (ref) =>
		[0, 1]
			.flatMap((n) => frame(ref, n) ?? [])
			.flatMap((icon) => SLOTS.map((size) => fit(icon, size)));
	const whole = (ref) => [0, 1, 2, 3].flatMap((n) => frame(ref, n) ?? []);
	const item = (name) => ({
		name,
		title: null,
		sprites() {
			const it = getItem(name);
			if (!it) return [];
			this.title = titleOf(it.getItemName(true));
			const small = [it.ItemIcon, ...it.extHeaders.map(({ UseIcon }) => UseIcon)].flatMap(fresh);
			const large = [it.DescriptionIcon].flatMap(fresh);
			freeItem(it, name);
			return [...small.flatMap(fitted), ...large.flatMap((ref) => pairs(whole(ref)))];
		},
	});
	const spell = (name) => ({
		name,
		title: null,
		sprites() {
			const it = getSpell(name);
			if (!it) return [];
			this.title = titleOf(it.SpellName);
			const refs = [
				it.SpellbookIcon,
				...it.ext_headers.map(({ memorisedIcon }) => memorisedIcon),
			].flatMap(fresh);
			freeSpell(it, name);
			return refs.flatMap((ref) => frame(ref, 0) ?? []);
		},
	});
	const plain = (name) => ({ name, sprites: () => (fresh(name).length ? frames(name) : []) });
	return [...slots.map(plain), ...items.map(item), ...spells.map(spell)];
}

/** A large picture may come in halves, which are enlarged as one (window-art.js, watchIcons). */
function pairs(parts) {
	const out = [];
	for (let i = 0; i < parts.length; i += 2) {
		const both = parts[i + 1] ? joinHalves(parts[i], parts[i + 1]) : null;
		out.push(...(both ? [both] : parts.slice(i, i + 2)));
	}
	return out;
}

/**
 * Work through the kinds one after the other. Nothing is made that the browser keeps already, so it can be stopped at any
 * time and goes on where it was.
 * @param {{ id: string, title: string, entries: { name: string, title?: string|null, sprites: () => object[] }[] }[]} kinds an entry
 *   may know its `title` only after `sprites()`
 * @param {object} services `ask(sprite, icon)`, the pixels and sizes the game would ask for, or null; `ready(sprite)`, a promise to wait for before an icon is asked for; `shadowOf(sprite)`, the soft
 *   shadow the game draws below it, or null; `keep(kind, asked, { show, about })`,
 *   a promise for `{ key, size, fresh, out }`, or for undefined when it cannot be made, `out` only for `show`; `atOnce(kind)`, `{ pictures, pixels }` under way at once, if other than usual; `rest()`, lets the page draw and answer;
 *   `changed(state)`, `log(text)`, `signal` and `now()`
 * @returns {Promise<object>} the state: `end` is "done", "stopped", "unable" (no network) or "full" (no storage)
 */
export async function preparePictures(
	kinds,
	{
		ask,
		ready = async () => {},
		shadowOf = () => null,
		keep,
		atOnce = () => undefined,
		rest,
		changed = () => {},
		log,
		signal,
		now = () => performance.now(),
	},
) {
	const state = {
		kinds: kinds.map(({ id, title, entries }) => ({
			id,
			title,
			total: entries.length,
			done: 0,
			pictures: 0,
			fresh: 0,
			failed: 0,
			bytes: 0,
		})),
		recent: [],
		end: null,
	};
	const under = new Set();
	let pixels = 0;
	let shown = Number.NEGATIVE_INFINITY;
	let drawn = now();
	const pause = async () => {
		if (now() - drawn < 12) return;
		await rest();
		drawn = now();
	};
	const counted = new Set(); // several things may share one picture
	let pictureId = 0;
	const note = (count, { name, title }, asked, sprite, kept) => {
		if (!kept) {
			count.failed++;
			log(`${name}: this picture could not be enlarged`);
			// no single one of this kind was ever made, so it is not the picture
			if (count.failed >= 5 && !count.pictures) state.end ??= "unable";
			return;
		}
		if (!kept.size) {
			state.end ??= "full";
			return;
		}
		if (!counted.has(kept.key)) {
			counted.add(kept.key);
			count.pictures++;
			count.bytes += kept.size;
			if (kept.fresh) count.fresh++;
		}
		if (!kept.out) return;
		const [, w, h, W = 2 * w, H = 2 * h] = asked;
		const [shadow, icon, id] = [shadowOf(sprite), count.id === "icons", pictureId++];
		state.recent.unshift({ id, name, title, rgba: kept.out, w: W, h: H, shadow, icon });
		state.recent.length = Math.min(state.recent.length, RECENT);
	};
	const finished = () => {
		if (signal.aborted) state.end ??= "stopped";
		return state.end !== null;
	};
	for (const [i, { id, entries }] of kinds.entries()) {
		const count = state.kinds[i];
		const { pictures: many, pixels: most } = atOnce(id) ?? {
			pictures: UNDER_WAY,
			pixels: PIXELS_UNDER_WAY,
		};
		state.at = i;
		for (const entry of entries) {
			const { name } = entry;
			if (finished()) break;
			let asked = [];
			try {
				const sprites = entry.sprites();
				if (id !== "windows") for (const sprite of sprites) await ready(sprite);
				asked = sprites
					.map((sprite) => [ask(sprite, id !== "windows"), sprite])
					.filter(([one]) => one);
			} catch (error) {
				count.failed++;
				log(`${name}: ${error?.message ?? error}`); // the game will say more when it needs it
			}
			let left = asked.length;
			if (!left) count.done++;
			for (const [one, sprite] of asked) {
				// bound: the worker answers each one, also when it stops
				const size = one[1] * one[2];
				while (under.size >= many || (pixels && pixels + size > most)) await Promise.race(under);
				const show = now() - shown > LOOK_MS;
				if (show) shown = now();
				pixels += size;
				const about = { name, title: entry.title ?? null, kind: id };
				const job = keep(id, one, { show, about }).then((kept) => {
					under.delete(job);
					pixels -= size;
					note(count, about, one, sprite, kept);
					if (--left === 0) count.done++;
					changed(state);
				});
				under.add(job);
				await pause();
			}
			changed(state);
			await pause();
		}
		await Promise.all(under);
		if (finished()) break;
	}
	state.end ??= "done";
	changed(state);
	return state;
}
