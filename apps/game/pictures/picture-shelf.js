// All enlarged pictures that the browser keeps, for people who want to look at them (owner request 2026-12-25;
// packages/finer-pictures/docs/how-it-works.md § Kept between visits). It reads the two databases itself: the worker that fills
// them belongs to an opened game.
// SPDX-License-Identifier: GPL-2.0-or-later
import { isCurrent, isSuper, openDisk, readKept, sizeOfKey } from "@gemrb-js/finer-pictures";

const STORES = ["windows", "icons"];
/** Groups in the viewer; a picture made while playing has no kind, and goes by its store. */
export const GROUPS = [
	{ id: "windows", title: "Windows and buttons" },
	{ id: "icons", title: "Items and spells" },
	{ id: "figures", title: "Weapons, shields and helmets" },
];

const order = new Intl.Collator("en", { numeric: true });
const labelOf = ({ title, name }) => title ?? name ?? "";

/** @param {(name: string) => ReturnType<typeof openDisk>} open */
export async function openShelf(open = openDisk) {
	const disks = new Map(STORES.map((name) => [name, open(`grb-twins-${name}`)]));
	const lists = await Promise.all(
		Array.from(disks, async ([store, disk]) =>
			(await disk.list())
				.filter((entry) => isCurrent(entry, store))
				.map((entry) => ({
					...entry,
					...sizeOfKey(entry.key),
					kind: entry.kind ?? store,
					store,
				})),
		),
	);
	// those without a name come last
	const entries = lists
		.flat()
		.sort((a, b) => !labelOf(a) - !labelOf(b) || order.compare(labelOf(a), labelOf(b)));
	return {
		entries,
		/** @returns {Promise<{rgba: Uint8Array, w: number, h: number}|null>} null when it is gone */
		async read(entry) {
			const rgba = await readKept(disks.get(entry.store), entry);
			return rgba && { rgba, w: entry.w, h: entry.h };
		},
		/**
		 * The game makes them again when it shows them. Those that another game uses too stay for that one.
		 * @param {string} [game] only those of one game
		 */
		async clear(game) {
			if (!game) {
				await Promise.all(Array.from(disks.values(), (disk) => disk.clear()));
				entries.length = 0;
				return;
			}
			const own = ofGame(entries, game);
			const alone = new Set(own.filter(({ games }) => games.length === 1));
			for (const entry of own) entry.games = entry.games.filter((one) => one !== game);
			await Promise.all(
				Array.from(disks, ([store, disk]) => {
					const here = own.filter((entry) => entry.store === store);
					return disk.change({
						entries: here
							.filter((entry) => !alone.has(entry))
							.map(({ key, size, used, width, games, name, title, kind }) =>
								// a picture without a name has only the kind that this shelf gave it
								name
									? { key, size, used, width, games, name, title, kind }
									: { key, size, used, width, games },
							),
						bytes: [],
						gone: here.filter((entry) => alone.has(entry)).map(({ key }) => key),
					});
				}),
			);
			entries.splice(0, entries.length, ...entries.filter((entry) => !alone.has(entry)));
		},
	};
}

/** Those that a game has used; all for "". Pictures from before 2027 belong to none until a game shows them again. */
export const ofGame = (entries, game) =>
	game ? entries.filter(({ games }) => games?.includes(game)) : entries;

/**
 * One tile for each thing: an item comes in several sizes and turns, all of one name. Those without a name stand alone.
 * @returns {{ label: string, entries: object[], cover: object }[]} in the order of `entries`; the largest is the cover
 */
export function bundles(entries) {
	const all = new Map();
	for (const entry of entries) {
		const label = labelOf(entry);
		const id = label ? `${entry.kind} ${label}` : `${entry.store} ${entry.key}`;
		const bundle = all.get(id);
		if (!bundle) all.set(id, { id, label, entries: [entry], cover: entry });
		else {
			bundle.entries.push(entry);
			if (entry.w * entry.h > bundle.cover.w * bundle.cover.h) bundle.cover = entry;
		}
	}
	return [...all.values()];
}

/** A few of one kind, from all over the shelf, to show what is meant; those with a name, if there are enough. */
export function samplesOf(entries, kind, count) {
	const all = bundles(entries.filter((entry) => entry.kind === kind));
	const named = all.filter(({ label }) => label);
	const from = named.length < count ? all : named;
	const step = Math.max(1, Math.floor(from.length / count));
	return from
		.filter((_, i) => i % step === 0)
		.slice(0, count)
		.map(({ cover }) => cover);
}

/** How many of each kind, and their bytes. */
export function totals(entries) {
	const all = new Map(GROUPS.map(({ id }) => [id, { pictures: 0, bytes: 0 }]));
	for (const { kind, size } of entries) {
		const sum = all.get(kind);
		if (!sum) continue;
		sum.pictures++;
		sum.bytes += size;
	}
	return all;
}

/** The quality of most icons that are there: the wizard goes on with it. */
export function qualityOf(entries) {
	const icons = entries.filter(({ kind }) => kind !== "windows");
	return icons.filter(isSuper).length > icons.length / 2 ? "super" : "fast";
}

/** Those of one kind, or of all for "", whose name or file has all the words of `query`. */
export function search(entries, kind, query) {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	return entries.filter((entry) => {
		if (kind && entry.kind !== kind) return false;
		const text = `${entry.title ?? ""} ${entry.name ?? ""}`.toLowerCase();
		return words.every((word) => text.includes(word));
	});
}
