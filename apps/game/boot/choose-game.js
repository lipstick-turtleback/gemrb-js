// SPDX-License-Identifier: GPL-2.0-or-later
// Where the game's files come from: a folder of the player's, a copy that this browser keeps, or an address. All of them are
// games of the library (library/library.js), which the welcome screen and the Game menu offer.
import { ArchiveFilesystem, logTo, mainLogger } from "@gemrb-js/engine";
import { CachedFilesystem, ImportedFilesystem } from "@gemrb-js/platform-web/cache-filesystem";
import { WebFilesystem } from "@gemrb-js/platform-web/filesystem";
import { HttpFilesystem } from "@gemrb-js/platform-web/http-filesystem";
import { openSaveShelf } from "@gemrb-js/platform-web/save-shelf";
import {
	openRefusal,
	reportBootFailure,
	setPhase,
	setStatus,
	showLoading,
} from "../chrome/page-chrome.js";
import { drawGames, drawOtherGames } from "../library/game-list.jsx";
import { gameIdOf, openLibrary, titleOf } from "../library/library.js";
import { openShelf } from "../pictures/picture-shelf.js";
import { openSavesDialog } from "../saves/saves-dialog.jsx";
import { restartAddress } from "./restart.js";
import { goTo, session, startOver } from "./session.js";

const byId = (id) => document.getElementById(id);
const GAME_KEY = "chitin.key"; // every game of the Infinity Engine has it
const READ = { mode: "read" };
const canPickFolders = "showDirectoryPicker" in window;
const gb = (bytes) => `${(bytes / 1e9).toFixed(2)} GB`;

/**
 * @typedef {object} Choice
 * @property {string} label the game's name for the player
 * @property {() => Promise<void>} open
 * @property {{game?: string, imported?: string, play?: string}} [source] how a new page finds it: by its address, as a copy, or a folder by
 *   the name of its game
 */

/**
 * @param {(files: object, label: string, source: object, id: string) => Promise<void>} openGame
 * @param {(game: {id: string, title: string}) => void} showPictures
 */
export function createGameChooser(openGame, showPictures) {
	const library = openLibrary();
	const params = new URLSearchParams(location.search);
	/** @type {Choice | null} */
	let last = null; // for "Try again"
	/** @type {CachedFilesystem | null} */
	let cache = null;

	/** Every way into a game goes through here, so every failure is reported the same way. */
	async function launch(choice) {
		last = choice;
		try {
			await choice.open();
		} catch (error) {
			session.preparing = false;
			if (last === choice) reportBootFailure(error, choice.label);
			else mainLogger.debug("Boot", "Closed game failed: {}", error?.message ?? error);
		}
	}
	/** The page still has the address of the game before it. */
	function forgetAddress(source) {
		if (!session.opens && !session.used)
			history.replaceState(null, "", restartAddress(location.href, source));
	}
	/**
	 * Refuses files that hold no game before anything is closed for them, and puts the game first in the library.
	 * @param {object} files
	 * @param {(source: object) => object} keeping what reads them in the end, such as `withCache`
	 * @param {string} label
	 * @param {object} place the way into the game, as the library keeps it
	 * @param {object} [source] for a new page; by the game's name when there is none
	 */
	async function openFiles(files, keeping, label, place, source) {
		if (!(await files.exists(GAME_KEY)))
			throw openRefusal("NO_GAME_KEY", `no ${GAME_KEY} in ${label}`);
		const id = await gameIdOf(files);
		await library.remember(id, { label, ...place });
		const way = source ?? { play: id };
		last.source = way; // for "Try again" on a new page
		forgetAddress(way);
		await openGame(keeping(files), label, way, id);
	}
	/** Keeps what has been read in the browser's storage; `?nocache=1` does not. */
	function withCache(source, namespace) {
		const files = new ArchiveFilesystem(source); // an expansion is kept file by file, not as one of 2 GB
		if (params.get("nocache") === "1" || !navigator.storage?.getDirectory) return files;
		cache = new CachedFilesystem(files, {
			namespace,
			identity: GAME_KEY,
			log: (level, text, data) => logTo(mainLogger, level, "FileCache", text, data),
		});
		window.__grbFileCache = cache; // __grbFileCache.clear() empties it
		return cache;
	}

	/** @returns {Choice} */
	const fromFolder = (folder, source) => ({
		label: folder.name,
		source,
		async open() {
			const allowed =
				(await folder.queryPermission(READ)) === "granted" ||
				(await folder.requestPermission(READ)) === "granted";
			if (!allowed) throw openRefusal("NO_PERMISSION", `reading ${folder.name} was not allowed`);
			await openFiles(
				new WebFilesystem(folder),
				(files) => withCache(files, `folder:${folder.name}`),
				folder.name,
				{ way: "folder", folder },
			);
		},
	});
	/** @returns {Choice} */
	const fromAddress = (address) => ({
		label: address,
		source: { game: address },
		open: () =>
			openFiles(
				new HttpFilesystem(address),
				(files) => withCache(files, `http:${address}`),
				address,
				{ way: "address", address },
				{ game: address },
			),
	});
	/** @returns {Choice} */
	const fromCopy = (copy) => ({
		label: copy.label,
		source: { imported: copy.namespace },
		open: () =>
			openFiles(
				new ImportedFilesystem(copy.namespace, { encoded: true }),
				(files) => files,
				copy.label,
				{ way: "copy", copy: copy.namespace },
				{ imported: copy.namespace },
			),
	});
	/** @returns {Choice} the copy that the address names; the list of copies is read when it is opened */
	const fromCopyNamed = (namespace) => {
		const choice = {
			label: "",
			source: { imported: namespace },
			async open() {
				const copy = (await ImportedFilesystem.list()).find((one) => one.namespace === namespace);
				if (!copy) throw new Error("The selected browser copy is unavailable");
				choice.label = copy.label;
				await fromCopy(copy).open();
			},
		};
		return choice;
	};

	async function pickFolder() {
		if (!canPickFolders) {
			const message = "Folder access unavailable. Use Chrome or Edge on a computer.";
			mainLogger.warning("Host", message);
			setStatus(message);
			return;
		}
		let folder;
		try {
			folder = await window.showDirectoryPicker({ id: "game", ...READ });
		} catch (error) {
			session.preparing = false;
			if (error?.name === "AbortError") mainLogger.debug("Host", "folder picker closed");
			else reportBootFailure(error);
			return;
		}
		await launch(fromFolder(folder));
	}

	/** @returns {Choice} the way into a game of the library */
	const fromLibrary = ({ id, way, folder, copy, address, label }) =>
		way === "folder"
			? fromFolder(folder, id ? { play: id } : undefined)
			: way === "copy"
				? fromCopy({ namespace: copy, label })
				: fromAddress(address);

	/** What can be done with a game of the list. */
	const act = {
		play: (game) => launch(fromLibrary(game)),
		prepare(game) {
			session.preparing = true;
			return launch(fromLibrary(game));
		},
		pictures: (game) => showPictures({ id: game.id, title: titleOf(game) }),
		saves: (game) =>
			openSavesDialog(byId("saves-dialog"), {
				title: titleOf(game),
				shelf: openSaveShelf(game.id),
				play: (save) => playSave(game, save),
				closed: () => void showLibrary(),
			}).catch((error) =>
				mainLogger.error("Library", "The saves cannot be read: {}", error.message),
			),
		async forget(game) {
			await library.forget(game);
			await showLibrary();
		},
		async deleteCopy(game) {
			await library
				.deleteCopy(game)
				.catch((error) => mainLogger.error("Library", "The copy stays: {}", error.message));
			await showLibrary();
		},
	};
	/** A new page with that save in its address, as from the game's own window (saves/saving.js). */
	async function playSave(game, save) {
		const { way, folder } = game;
		// the right to read the folder is asked for while the click is fresh; the next page cannot ask
		if (way === "folder" && (await folder.requestPermission(READ)) !== "granted")
			return reportBootFailure(
				openRefusal("NO_PERMISSION", `reading ${folder.name} was not allowed`),
				folder.name,
			);
		const url = new URL(restartAddress(location.href, fromLibrary(game).source));
		url.searchParams.set("save", save.path);
		if (save.expansion) url.searchParams.set("saveWorldMap", "WORLDM25");
		goTo(url);
	}

	/** How many saves and finer pictures there are of each game. */
	async function withSums(games) {
		const pictures = await openShelf().catch((error) => {
			mainLogger.debug("Library", "The kept pictures cannot be read: {}", error?.message ?? error);
			return null;
		});
		const saves = (id) =>
			openSaveShelf(id)
				.list()
				.catch((error) => {
					mainLogger.debug("Library", "The saves cannot be read: {}", error?.message ?? error);
					return [];
				});
		return Promise.all(
			games.map(async (game) => {
				if (!game.id) return game;
				const own = (pictures?.entries ?? []).filter(({ games }) => games?.includes(game.id));
				return {
					...game,
					saves: (await saves(game.id)).length,
					pictures: own.length,
				};
			}),
		);
	}
	/** @param {(game: object) => boolean} [asked] the one the address names comes first */
	async function showLibrary(asked = () => false) {
		const games = (await library.list())
			.filter(({ way }) => way !== "folder" || canPickFolders)
			.sort((a, b) => asked(b) - asked(a));
		document.body.classList.toggle("has-games", games.length > 0);
		byId("start-folder").querySelector(".lbl").textContent = games.length
			? "Add a game"
			: "Choose game folder";
		drawGames(byId("library"), games, act);
		void withSums(games).then((full) => drawGames(byId("library"), full, act));
		return games;
	}
	async function showOthers(id) {
		const games = (await library.list()).filter((game) => game.id !== id && game.id);
		drawOtherGames(byId("other-games"), games, act.play);
	}

	/** Copies the whole game into the browser, so that it needs neither the folder nor the network again. */
	async function makeCopy(id, label, button) {
		button.disabled = true;
		try {
			const { files, skipped } = await cache.importAll({
				label,
				onProgress: ({ bytes, totalBytes, done, total }) =>
					setStatus(
						`Copying the game into this browser: ${gb(bytes)} of ${gb(totalBytes)}, ${done} of ${total} files`,
						{ progress: totalBytes ? bytes / totalBytes : 0 },
					),
			});
			const missing = skipped.length ? `, ${skipped.length} skipped (storage full?)` : "";
			setStatus(
				`Game copied into this browser: ${files} files${missing}. Next time it can start without the folder`,
			);
			button.hidden = true;
			await library.note(id, { copy: cache.namespace });
		} catch (error) {
			mainLogger.error("Import", "Copying the game failed: {}", error?.message ?? error);
			setStatus(`Copy failed: ${error.message}`);
		} finally {
			button.disabled = false;
		}
	}

	return {
		/** A game runs: its name goes into the library, the other games into the menu, and it may be copied unless it is a copy. */
		opened({ id, type, label, source }) {
			void library.note(id, { type });
			void showOthers(id);
			if (source.imported || !cache?.importAll) return;
			const button = byId("import-game");
			button.hidden = false;
			button.onclick = () => makeCopy(id, label, button);
		},
		/** Opens the game that the address names, or waits on the welcome screen. */
		async start() {
			for (const id of ["pick", "start-folder", "failure-folder"])
				byId(id).addEventListener("click", pickFolder);
			byId("retry").addEventListener("click", () => {
				if (!last) return location.reload();
				if (session.used)
					void startOver("game", last.source ?? {}, { label: last.label, again: true });
				else void launch(last);
			});
			const prepare = byId("prepare");
			prepare.hidden = !canPickFolders;
			prepare.onclick = () => {
				session.preparing = true;
				return pickFolder();
			};
			if (!canPickFolders) document.body.classList.add("no-folders");
			const [address, copy, id] = ["game", "imported", "play"].map((key) => params.get(key));
			const asked = (game) =>
				(copy && game.copy === copy) ||
				(address && game.address === address) ||
				(id && game.id === id) ||
				false;
			if (session.opens && (copy || address)) {
				const choice = copy ? fromCopyNamed(copy) : fromAddress(address);
				showLoading(choice.label);
				void launch(choice);
				return;
			}
			const games = await showLibrary(asked);
			const game = id && games.find((one) => one.id === id);
			if (session.opens && game?.way === "folder") {
				if ((await game.folder.queryPermission(READ)) === "granted")
					return void launch(fromLibrary(game));
			}
			setPhase("welcome");
		},
	};
}
