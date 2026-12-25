// The art of the party's windows, made ready while the game has time to spare, so that the first press
// of a window's key does not wait for it (docs/engine/mechanics/presentation/rendering.md § First opening).
// SPDX-License-Identifier: GPL-2.0-or-later

/** The windows behind the keys of the bar, the most used first: [pack, window]. */
export const PARTY_WINDOWS = [
	["GUIINV", 2],
	["GUIREC", 2],
	["GUIMG", 2],
	["GUIPR", 2],
	["GUIJRNL", 2],
	["GUIMAP", 2],
	["GUIOPT", 2],
];
/** A piece is started only when the browser promises this much time before the next picture, in ms. */
const SPARE = 6;
/** Time between two pieces, so that a slow one costs a frame here and there and never several in a row. */
const PAUSE = 150;

/**
 * The names one window draws from, its background first.
 * @returns {{ backgrounds: string[], buttons: string[] }}
 */
export function artOfWindow(chu, windowId) {
	const window = chu.windows.find((entry) => entry.windowId === windowId);
	if (!window) return { backgrounds: [], buttons: [] };
	const controls = chu.controls.slice(
		window.firstControlIndex,
		window.firstControlIndex + window.controlCount,
	);
	return {
		backgrounds: window.backgroundFlag === 1 && window.backgroundMos ? [window.backgroundMos] : [],
		buttons: [...new Set(controls.map((control) => control?.image).filter(Boolean))],
	};
}

/**
 * What the party's inventory shows on top: the pictures of its slots and the icons of its things.
 * @param {string[]} slots the slot pictures the game's table names, one per kind of slot
 * @param {object[]} pcs the party
 * @param {(ref: string) => string | undefined} iconOf the icon of an item
 */
export function artOfParty(slots, pcs, iconOf) {
	const things = pcs.flatMap((pc) => pc.inventory.Slots.map((slot) => slot?.ItemResRef));
	const icons = [...new Set(things.filter(Boolean))].map(iconOf);
	return { backgrounds: [], buttons: [...slots, ...icons].filter(Boolean) };
}

/**
 * Load the art through the engine's own loaders, which keep what they have decoded. One small piece runs
 * per idle moment. The list is finite and each entry is tried once.
 * @param {object} services `readChu(pack)`, `loadBackground(ref)`, `loadButton(ref)`, `partyArt()`,
 *   `idle(callback)`, `later(callback, ms)` and `log(text)`
 * @returns {() => void} stops it
 */
export function warmWindows(
	{ readChu, loadBackground, loadButton, partyArt, idle, later, log },
	windows = PARTY_WINDOWS,
) {
	const seen = new Set();
	const pieces = [];
	const add = (load, ref) => {
		if (seen.has(ref)) return;
		seen.add(ref);
		pieces.push([ref, () => load(ref)]);
	};
	const addAll = ({ backgrounds, buttons }) => {
		for (const ref of backgrounds) add(loadBackground, ref);
		for (const ref of buttons) add(loadButton, ref);
	};
	const packs = windows.map(([pack, id]) => [
		pack,
		() => {
			const chu = readChu(pack);
			if (chu) addAll(artOfWindow(chu, id));
		},
	]);
	packs.splice(1, 0, ["the party's things", () => addAll(partyArt())]); // after the inventory itself
	let stopped = false;
	const next = (deadline) => {
		if (stopped) return;
		if (deadline.timeRemaining() >= SPARE) {
			const piece = pieces.shift() ?? packs.shift();
			if (!piece) return;
			const [name, run] = piece;
			try {
				run();
			} catch (error) {
				log(`${name}: ${error?.message ?? error}`); // the window itself will ask again, and say more
			}
		}
		later(() => idle(next), PAUSE);
	};
	idle(next);
	return () => {
		stopped = true;
	};
}
