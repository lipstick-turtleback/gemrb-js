// Enlarged pictures kept in the browser between visits, so that each is made only once
// (owner request 2026-12-25; packages/finer-pictures/docs/how-it-works.md § Kept between visits).
// SPDX-License-Identifier: GPL-2.0-or-later

import { fromPlanes, toPlanes } from "./pixel-planes.js";

/** Pictures that may wait to be written. More come at once only when a fight begins; the rest is made again. */
const WAITING = 200;
/** Pictures written in one go: half the time of one by one. Each stays a record of its own, because a pack of them would be
 * read whole for one icon, which takes four times as long. */
const AT_ONCE = 16;
/** The time of the last use is written again after this long: the oldest pictures go first. */
const DAY = 86_400_000;

/**
 * A name for what a picture shows, long enough that no two pictures share it: four 32-bit numbers, each
 * mixed the way of MurmurHash3 (Austin Appleby, public domain) with multipliers of its own.
 */
export function fingerprint(rgba) {
	const aligned = rgba.byteOffset % 4 === 0 ? rgba : rgba.slice();
	const words = new Uint32Array(aligned.buffer, aligned.byteOffset, aligned.length >> 2);
	const lane = (seed, first, second) => {
		let sum = seed;
		for (let i = 0; i < words.length; i++) {
			let v = Math.imul(words[i], first);
			v = Math.imul((v << 15) | (v >>> 17), second);
			sum ^= v;
			sum = (Math.imul((sum << 13) | (sum >>> 19), 5) + 0xe6546b64) | 0;
		}
		sum ^= words.length;
		sum = Math.imul(sum ^ (sum >>> 16), 0x85ebca6b);
		sum = Math.imul(sum ^ (sum >>> 13), 0xc2b2ae35);
		return ((sum ^ (sum >>> 16)) >>> 0).toString(36);
	};
	return [
		lane(1, 0xcc9e2d51, 0x1b873593),
		lane(2, 0x239b961b, 0xab0e9789),
		lane(3, 0x38b34ae5, 0xa1e38b93),
		lane(4, 0x9e3779b1, 0x85ebca77),
	].join(".");
}

const through = (bytes, stream) =>
	new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
/** With the width of a row the bytes are pixels; without, any bytes, as also every picture kept before 2026-12-25. */
const pack = (bytes, width) =>
	through(width ? toPlanes(bytes, width) : bytes, new CompressionStream("deflate-raw"));
const unpack = async (bytes, width) => {
	const out = new Uint8Array(await through(bytes, new DecompressionStream("deflate-raw")));
	return width ? fromPlanes(out, width) : out;
};

// Only the fixed database names opened in this worker, one reader per kind.
const readers = new Map();
export function diskStats() {
	return Object.fromEntries(Array.from(readers, ([name, read]) => [name, read()]));
}

/** Creature frames and their lines were kept until 2026-12-25; give a player's disk back what they took. */
export function forgetOldStores(log, databases = globalThis.indexedDB) {
	for (const name of ["grb-twins-creatures", "grb-twins-outlines"]) {
		const gone = databases?.deleteDatabase(name);
		if (gone) gone.onerror = () => log(`${name} stays on the disk: ${gone.error?.message}`);
	}
}

/** The size of a kept picture, from the name `remembering` gave it: recipe, original size, the size asked for, content. */
export function sizeOfKey(key) {
	const parts = key.split(",");
	const [w, h] = parts.slice(-3, -1).map(Number);
	return parts.length > 4 ? { w, h } : { w: 2 * w, h: 2 * h };
}

/**
 * Version numbers of the enlarged pictures that the browser keeps, for each quality: `fast`, also made while playing, and `super`.
 * Raise one after a change in how such pictures look, a new network for example. The kept pictures of other versions are then
 * deleted and made again; without that, players would go on seeing the old ones.
 */
export const PICTURE_VERSIONS = {
	windows: { fast: "2" },
	icons: { fast: "fast-10", super: "super-10" },
};
const recipeOf = (key) => key.slice(0, key.indexOf(","));
export const isSuper = ({ key }) => recipeOf(key) === PICTURE_VERSIONS.icons.super;
export const isCurrent = ({ key }, store) =>
	Object.values(PICTURE_VERSIONS[store]).includes(recipeOf(key));

/** The pixels of a kept picture, or null when it is gone. */
export async function readKept(disk, { key, width }) {
	const bytes = await disk.read(key);
	return bytes ? unpack(bytes, width) : null;
}

/** The browser's database as the store below uses it: what is there, one picture, and a change. */
export function openDisk(name) {
	const asked = (request) =>
		new Promise((resolve, reject) => {
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
	const opening = indexedDB.open(name, 1);
	opening.onupgradeneeded = () => {
		opening.result.createObjectStore("pictures");
		opening.result.createObjectStore("list", { keyPath: "key" });
	};
	const db = asked(opening);
	return {
		name,
		list: async () => asked((await db).transaction("list").objectStore("list").getAll()),
		read: async (key) => asked((await db).transaction("pictures").objectStore("pictures").get(key)),
		async clear() {
			const change = (await db).transaction(["pictures", "list"], "readwrite");
			const cleared = ["pictures", "list"].map((store) => asked(change.objectStore(store).clear()));
			await Promise.all(cleared);
		},
		async change({ entries, bytes, gone }) {
			const change = (await db).transaction(["pictures", "list"], "readwrite");
			const [pictures, list] = ["pictures", "list"].map((store) => change.objectStore(store));
			for (const [key, value] of bytes) pictures.put(value, key);
			for (const entry of entries) list.put(entry);
			for (const key of gone) {
				pictures.delete(key);
				list.delete(key);
			}
			await new Promise((resolve, reject) => {
				change.oncomplete = () => resolve();
				change.onabort = () => reject(change.error);
			});
		},
	};
}

/**
 * Keep up to `limit` bytes; the pictures not used for longest go first. When the browser refuses, `log`
 * hears why, once, and pictures are made again on every visit.
 * @param {() => {list: Function, read: Function, change: Function}} open openDisk, or a stand-in
 * @param {{now?: () => number, playing?: () => string}} [options] `playing` names the game: games share their pictures, and each
 *   remembers in `games` who has used it
 */
export function createTwinStore(open, limit, log, { now = Date.now, playing = () => "" } = {}) {
	const known = new Map(); // key → { key, size, used, width, games, and about: name, title, kind }
	const waiting = new Map(); // key → { pixels, width, about } to be written; no pixels when only its name is new
	const dropped = new Set(); // keys to be taken off the disk
	/** @returns {boolean} whether this is news */
	const claim = (entry) => {
		const game = playing();
		if (!game || entry.games?.includes(game)) return false;
		entry.games = [...(entry.games ?? []), game];
		return true;
	};
	let total = 0;
	let hits = 0;
	let evictions = 0;
	let disk = null;
	let state = "closed";
	let writing = null;
	/** Give up for this visit. @returns {boolean} the first time, when the reason is worth a line */
	const refuse = () => {
		const first = state !== "refused";
		state = "refused";
		waiting.clear();
		dropped.clear();
		return first;
	};
	const reason = (error) => error?.message ?? String(error);
	const opened = (async () => {
		try {
			disk = open();
			if (disk.name)
				readers.set(disk.name, () => ({
					state,
					items: known.size,
					bytes: total,
					limitBytes: limit,
					writesPending: waiting.size,
					hits,
					evictions,
				}));
			for (const entry of await disk.list()) {
				known.set(entry.key, entry);
				total += entry.size;
			}
			state = "open";
		} catch (error) {
			if (refuse()) log(reason(error));
		}
	})();
	/** The keys that have to go to make room. */
	const surplus = () => {
		if (total <= limit) return [];
		const gone = [];
		for (const { key, size } of [...known.values()].sort((a, b) => a.used - b.used)) {
			if (total <= limit * 0.9) break;
			known.delete(key);
			total -= size;
			evictions++;
			gone.push(key);
		}
		return gone;
	};
	const write = async () => {
		// bound: each round takes pictures from a list that holds at most WAITING, and those `save` waits for, and all of `dropped`
		while ((waiting.size || dropped.size) && state === "open") {
			const some = [...waiting.entries().take(AT_ONCE)];
			const packed = await Promise.all(
				some
					.filter(([, { pixels }]) => pixels)
					.map(async ([key, { pixels, width, about }]) => [
						key,
						await pack(pixels, width),
						{ width, ...about },
					]),
			);
			const entries = some.flatMap(([key, { pixels }]) => (pixels ? [] : (known.get(key) ?? [])));
			const bytes = [];
			for (const [key, data, about] of packed) {
				if (known.has(key)) continue;
				const entry = { key, size: data.byteLength, used: now(), ...about };
				claim(entry);
				known.set(key, entry);
				total += entry.size;
				entries.push(entry);
				bytes.push([key, data]);
			}
			const gone = new Set([...surplus(), ...dropped]);
			dropped.clear();
			await disk.change({
				entries: entries.filter(({ key }) => !gone.has(key)),
				bytes: bytes.filter(([key]) => !gone.has(key)),
				gone: [...gone],
			});
			for (const [key] of some) waiting.delete(key); // whoever waits for one finds it written
		}
	};
	const start = () => {
		writing ??= write()
			.catch((error) => {
				if (refuse()) log(reason(error));
			})
			.finally(() => {
				writing = null;
			});
		return writing;
	};
	return {
		opened,
		get size() {
			return total;
		},
		/** Resolves when everything is written. */
		get written() {
			return writing ?? Promise.resolve();
		},
		/** Is it worth asking for? Before the list is read, it may be. */
		has: (key) => (state === "closed" ? true : state === "open" && known.has(key)),
		/** @returns {Promise<Uint8Array|null>} */
		async get(key) {
			await opened;
			const entry = known.get(key);
			if (state !== "open" || !entry) return null;
			try {
				const pixels = await readKept(disk, entry);
				if (!pixels) {
					known.delete(key); // another page made room
					total -= entry.size;
					return null;
				}
				if (claim(entry) || now() - entry.used > DAY) {
					entry.used = now();
					await disk.change({ entries: [entry], bytes: [], gone: [] });
				}
				hits++;
				return pixels;
			} catch (error) {
				if (refuse()) log(reason(error));
				return null;
			}
		},
		/** The packed size of a picture that is here, or 0. */
		sizeOf: (key) => (state === "open" ? (known.get(key)?.size ?? 0) : 0),
		/**
		 * Write a picture however many wait, for a caller that waits too.
		 * @param {{name: string, title: string|null, kind: string}} [about] for people who look at what is kept
		 * @returns {Promise<number>} its packed size; 0 when refused
		 */
		async save(key, pixels, width, about) {
			await opened;
			if (state === "open" && !known.has(key)) waiting.set(key, { pixels, width, about });
			return this.done(key);
		},
		/** Give a picture made while playing its name. The first name stays: several things may share one picture. */
		async note(key, about) {
			const entry = known.get(key);
			if (state !== "open" || !entry) return;
			const named = about && !entry.name;
			if (named) Object.assign(entry, about);
			if (!claim(entry) && !named) return;
			waiting.set(key, {});
			await this.done(key);
		},
		async done(key) {
			// bound: a round that was about to end is followed by one that takes this picture, or refuses
			while (state === "open" && waiting.has(key)) await start();
			return this.sizeOf(key);
		},
		/** Another one has taken its place. */
		drop(key) {
			const entry = known.get(key);
			if (state !== "open" || !entry) return;
			known.delete(key);
			total -= entry.size;
			dropped.add(key);
			void start();
		},
		/** Pictures made in any other way are of no more use, and take the room of new ones. */
		only(recipes) {
			for (const key of [...known.keys()]) if (!recipes.includes(recipeOf(key))) this.drop(key);
		},
		/** @param {number} [width] of a row, when these are pixels */
		put(key, pixels, width) {
			if (state !== "open" || known.has(key) || waiting.size >= WAITING) return;
			waiting.set(key, { pixels, width });
			void start();
		},
	};
}

/**
 * `scale` with a memory: a picture made on an earlier visit is read, any other is made and written.
 * @param {string} recipe names how the pictures are made; a new name forgets those made before
 * @param {{scale: Function, recipe: string}} [better] a slower way, only for `keep`. Of each picture one of the two is kept,
 *   and it is the one shown.
 */
export function remembering(scale, recipe, store, better) {
	/** Of the enlarged picture: the one asked for, or twice the original's. */
	const widthOf = (w, rest) => (rest.length > 1 ? rest[0] : 2 * w);
	const nameOf = (rgba, w, h, rest) => [w, h, ...rest, fingerprint(rgba)].join(",");
	const kept = (rgba, w, h, ...rest) => {
		const name = nameOf(rgba, w, h, rest);
		const key = `${recipe},${name}`;
		const make = () => {
			const finish = scale(rgba, w, h, ...rest);
			return () => {
				const made = finish();
				if (made) store.put(key, made, widthOf(w, rest));
				return made;
			};
		};
		const there = [better && `${better.recipe},${name}`, key].filter(
			(one) => one && store.has(one),
		);
		if (!there.length) return make();
		let found;
		const look = async () => {
			for (const one of there) {
				const pixels = await store.get(one);
				if (pixels) return pixels;
			}
			return null;
		};
		look().then((pixels) => {
			found = pixels;
		});
		let finish = null;
		return () => {
			if (found === undefined) return null;
			if (found) return found;
			finish ??= make();
			return finish();
		};
	};
	/**
	 * Have a picture in the store before anybody shows it (prepare-pictures.js).
	 * @param {{show: boolean, about?: object, quality?: string}} how `quality`: "super" for the better way; `show`: the pixels are wanted as well, so one that is there already has to
	 *   be read; `about`: its name (createTwinStore, save)
	 * @returns {() => {key: string, size: number, fresh: boolean, pixels: Uint8Array|null}|null|undefined} null: later; undefined: it
	 *   cannot be made; a size of 0: it could not be written
	 */
	kept.keep = ({ show, about, quality }, rgba, w, h, ...rest) => {
		const name = nameOf(rgba, w, h, rest);
		const usual = { scale, recipe };
		const [mine, other] = quality === "super" && better ? [better, usual] : [usual, better];
		const key = `${mine.recipe},${name}`;
		let answer = null;
		let finish = null;
		let failure = null;
		const fail = (error) => {
			failure = error;
		};
		store.opened
			.then(async () => {
				const size = store.sizeOf(key);
				if (size) {
					await store.note(key, about);
					answer = { key, size, fresh: false, pixels: show ? await store.get(key) : null };
				} else finish = mine.scale(rgba, w, h, ...rest);
			})
			.catch(fail);
		return () => {
			if (failure) throw failure;
			const made = finish?.();
			if (!finish || made === null) return answer;
			finish = null;
			if (!made) return undefined;
			store.save(key, made, widthOf(w, rest), about).then((size) => {
				if (size && other) store.drop(`${other.recipe},${name}`);
				answer = { key, size, fresh: true, pixels: made };
			}, fail);
			return null;
		};
	};
	return kept;
}
