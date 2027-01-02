// SPDX-License-Identifier: GPL-2.0-or-later
// The games of this player, for the welcome screen and the Game menu. Everything the browser keeps of a game hangs on the same
// name, the fingerprint of its `chitin.key`: its folder or copy here, its saves (SaveFilesystem), and its finer pictures.

import { mainLogger } from "@gemrb-js/engine";
import { ImportedFilesystem } from "@gemrb-js/platform-web/cache-filesystem";
import { installationOf } from "@gemrb-js/platform-web/save-filesystem";
import { forgetLastFolder, lastFolder, openRecords } from "./records.js";

/** Enough of the fingerprint to tell games apart, and short enough for an address. */
const LENGTH = 16;
/** @param {object} files of the game, not prepared yet unless they are a copy */
export const gameIdOf = async (files) => (await installationOf(files)).slice(0, LENGTH);

/**
 * @typedef {object} KnownGame
 * @property {string} id empty for one that was never opened since games have names here
 * @property {string} [type] the engine's word for the game, such as `bg2ee`
 * @property {string} label the name of its folder
 * @property {number} played when it was last opened
 * @property {"folder"|"copy"|"address"} way the last way into it
 * @property {FileSystemDirectoryHandle} [folder]
 * @property {string} [copy] the name of its copy in this browser
 * @property {string} [address]
 */

/** What each game is called, and its picture. A folder of an unknown game goes by its own name. */
const GAMES = {
	bgee: ["Baldur’s Gate", "candlekeep"],
	bg2ee: ["Baldur’s Gate II", "firkraag-in-an-ice-storm"],
	iwdee: ["Icewind Dale", "crystal-tower"],
	iwd2: ["Icewind Dale II", "white-dragons"],
	bg1: ["Baldur’s Gate"],
	bg2: ["Baldur’s Gate II"],
	iwd: ["Icewind Dale"],
	how: ["Icewind Dale: Heart of Winter"],
	pst: ["Planescape: Torment"],
	pstee: ["Planescape: Torment"],
};
const named = ({ label }) => (/^(\/|https?:)/.test(label) || !label ? "Your game" : label);
export const titleOf = (game) => GAMES[game.type]?.[0] ?? named(game);
export const pictureOf = ({ type }) => {
	const picture = GAMES[type]?.[1];
	return picture ? `./previews/${picture}.webp` : null;
};

/** The last one first. */
const byLastPlayed = (a, b) => b.played - a.played;

/**
 * The kept records, with the copies that are really there and the folder from before there was a library.
 * @param {KnownGame[]} records
 * @param {{namespace: string, label: string, date?: string, bytes: number}[]} copies
 * @param {FileSystemDirectoryHandle | null} folder
 * @returns {KnownGame[]}
 */
export function gatherGames(records, copies, folder = null) {
	const sizes = new Map(copies.map((copy) => [copy.namespace, copy.bytes]));
	const games = [];
	for (const record of records) {
		const { copy, ...rest } = record;
		const game = sizes.has(copy) ? { ...record, copyBytes: sizes.get(copy) } : rest;
		if (game.way === "copy" && !game.copy) game.way = game.folder ? "folder" : "address";
		if (game[game.way]) games.push(game);
	}
	const known = new Set(records.map(({ copy }) => copy));
	for (const { namespace, label, date, bytes } of copies)
		if (!known.has(namespace))
			games.push({
				id: "",
				label,
				played: Date.parse(date ?? "") || 0,
				way: "copy",
				copy: namespace,
				copyBytes: bytes,
			});
	if (folder && !records.some((record) => record.folder?.name === folder.name))
		games.push({ id: "", label: folder.name, played: 1, way: "folder", folder });
	return games.sort(byLastPlayed);
}

/** `now` and the stores are for tests. */
export function openLibrary({
	records = openRecords(),
	copies = () => (navigator.storage?.getDirectory ? ImportedFilesystem.list() : []),
	old = { read: lastFolder, forget: forgetLastFolder },
	now = Date.now,
} = {}) {
	/** A browser may refuse its storage; the game plays without being remembered. */
	const attempt = async (what, work, otherwise) => {
		try {
			return await work();
		} catch (error) {
			mainLogger.warning("Library", "{}: {}", what, error?.message ?? error);
			return otherwise;
		}
	};
	return {
		/** @returns {Promise<KnownGame[]>} */
		async list() {
			const [kept, here, folder] = await Promise.all([
				attempt("The games cannot be read", records.all, []),
				attempt("The copies cannot be read", copies, []),
				attempt("The last folder cannot be read", old.read, null),
			]);
			return gatherGames(kept, here, folder);
		},
		/** A game is being opened: it comes first from now on, and what was known of it stays. */
		remember: (id, { label, way, ...place }) =>
			attempt("The game will not be remembered", async () => {
				const before = (await records.get(id)) ?? {};
				await records.put({ ...before, ...place, id, label, way, played: now() });
				if (place.folder && (await old.read())?.name === place.folder.name) await old.forget();
			}),
		/** Something more about a game that is known. */
		note: (id, more) =>
			attempt("The game could not be noted", async () => {
				const before = await records.get(id);
				if (before) await records.put({ ...before, ...more });
			}),
		/** Takes it off the list. Its saves and pictures stay, and are there again when it is opened again. */
		forget: ({ id, folder }) =>
			attempt("The game stays on the list", async () => {
				if (id) await records.delete(id);
				else if (folder) await old.forget();
			}),
		/** Frees the space of its copy. */
		async deleteCopy({ id, copy }) {
			await ImportedFilesystem.remove(copy);
			if (!id) return;
			const { copy: _, ...rest } = await records.get(id);
			if (rest.folder || rest.address)
				await records.put({ ...rest, way: rest.folder ? "folder" : "address" });
			else await records.delete(id);
		},
	};
}
