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
		/** The game makes them again when it shows them. */
		async clear() {
			await Promise.all(Array.from(disks.values(), (disk) => disk.clear()));
			entries.length = 0;
		},
	};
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
