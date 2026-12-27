// SPDX-License-Identifier: GPL-2.0-or-later
// Where the game's files come from: a folder of the player's, a copy that this browser keeps, or an address. Also the
// welcome screen, which offers them.
import { ArchiveFilesystem, logTo, mainLogger } from "@gemrb-js/engine";
import { CachedFilesystem, ImportedFilesystem } from "@gemrb-js/platform-web/cache-filesystem";
import { WebFilesystem } from "@gemrb-js/platform-web/filesystem";
import { HttpFilesystem } from "@gemrb-js/platform-web/http-filesystem";
import {
	gameName,
	openRefusal,
	reportBootFailure,
	setPhase,
	setStatus,
	showLoading,
} from "../chrome/page-chrome.js";
import { keepFolder, lastFolder } from "./last-folder.js";
import { restartAddress } from "./restart.js";
import { session, startOver } from "./session.js";

const byId = (id) => document.getElementById(id);
const GAME_KEY = "chitin.key"; // every game of the Infinity Engine has it
const READ = { mode: "read" };
const canPickFolders = "showDirectoryPicker" in window;
const gb = (bytes) => `${(bytes / 1e9).toFixed(2)} GB`;

/**
 * @typedef {object} Choice
 * @property {string} label the game's name for the player
 * @property {() => Promise<void>} open
 * @property {{game?: string, imported?: string}} [source] how a new page finds it; empty for a folder
 */

/** @param {(files: object, label: string, source: object) => Promise<void>} openGame */
export function createGameChooser(openGame) {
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
	function forgetAddress(source = {}) {
		if (!session.opens) history.replaceState(null, "", restartAddress(location.href, source));
	}
	/** Refuses files that hold no game before anything is closed for them. */
	async function openFiles(files, label, source = {}) {
		if (!(await files.exists(GAME_KEY)))
			throw openRefusal("NO_GAME_KEY", `no ${GAME_KEY} in ${label}`);
		await openGame(files, label, source);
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
	const fromFolder = (folder) => ({
		label: folder.name,
		async open() {
			const allowed =
				(await folder.queryPermission(READ)) === "granted" ||
				(await folder.requestPermission(READ)) === "granted";
			if (!allowed) throw openRefusal("NO_PERMISSION", `reading ${folder.name} was not allowed`);
			await openFiles(withCache(new WebFilesystem(folder), `folder:${folder.name}`), folder.name);
		},
	});
	/** @returns {Choice} */
	const fromAddress = (address) => ({
		label: address,
		source: { game: address },
		open: () =>
			openFiles(withCache(new HttpFilesystem(address), `http:${address}`), address, {
				game: address,
			}),
	});
	/** @returns {Choice} */
	const fromCopy = (copy) => ({
		label: copy.label,
		source: { imported: copy.namespace },
		open: () =>
			openFiles(new ImportedFilesystem(copy.namespace, { encoded: true }), copy.label, {
				imported: copy.namespace,
			}),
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
		forgetAddress();
		const choice = fromFolder(folder);
		await launch({
			...choice,
			async open() {
				// only a folder with a game is worth remembering; without that the player picks it again
				if (await new WebFilesystem(folder).exists(GAME_KEY))
					await keepFolder(folder).catch((error) =>
						mainLogger.debug("Host", "folder handle not persisted: {}", error?.message ?? error),
					);
				await choice.open();
			},
		});
	}

	/** The welcome screen's first choice: the game played last. The button for finer pictures is for the same one. */
	function offer(choice) {
		const button = byId("resume");
		button.querySelector(".lbl").textContent = `Continue with ${gameName(choice.label)}`;
		button.onclick = () => launch(choice);
		button.hidden = false;
		offerPreparing(() => launch(choice));
		setPhase("welcome");
	}
	function offerPreparing(open) {
		const button = byId("prepare");
		button.hidden = false;
		button.onclick = () => {
			session.preparing = true;
			return open();
		};
	}
	function openOrOffer(choice) {
		if (!session.opens) return offer(choice);
		showLoading(choice.label);
		void launch(choice);
	}

	/** The newest copy in this browser, on the welcome screen and in the Game menu. */
	async function offerCopies() {
		if (!navigator.storage?.getDirectory) return;
		const copies = await ImportedFilesystem.list();
		const [copy] = copies.sort((a, b) => String(b.date).localeCompare(String(a.date)));
		if (!copy) return;
		const choice = fromCopy(copy);
		const about = `${copy.files} files, ${gb(copy.bytes)}, copied ${copy.date ?? "earlier"}`;
		for (const button of [byId("play-imported"), byId("play-copy")]) {
			button.hidden = false;
			button.title = `${copy.label}: ${about}`;
			button.onclick = () => {
				forgetAddress(choice.source);
				return launch(choice);
			};
		}
		if (session.playsCopy) byId("play-copy").hidden = true;
	}
	/** Copies the whole game into the browser, so that it needs neither the folder nor the network again. */
	async function makeCopy(label, button) {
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
				`Game copied into this browser: ${files} files${missing}. Start it from the Game menu`,
			);
			button.hidden = true;
			await offerCopies();
		} catch (error) {
			mainLogger.error("Import", "Copying the game failed: {}", error?.message ?? error);
			setStatus(`Copy failed: ${error.message}`);
		} finally {
			button.disabled = false;
		}
	}

	return {
		/** Offers to copy the game that has just been opened, unless it is a copy. */
		offerCopy(label, source) {
			if (source.imported) {
				session.playsCopy = true;
				byId("play-copy").hidden = true;
			}
			if (!cache?.importAll) return;
			const button = byId("import-game");
			button.hidden = false;
			button.onclick = () => makeCopy(label, button);
		},
		/** Opens the game of the address or of the last visit, or waits on the welcome screen. */
		async start() {
			for (const id of ["pick", "start-folder", "failure-folder"])
				byId(id).addEventListener("click", pickFolder);
			byId("retry").addEventListener("click", () => {
				if (!last) return location.reload();
				if (session.used)
					void startOver("game", last.source ?? {}, { label: last.label, again: true });
				else void launch(last);
			});
			if (canPickFolders) offerPreparing(pickFolder);
			else {
				byId("prepare").hidden = true;
				document.body.classList.add("no-folders");
			}
			offerCopies().catch((error) =>
				mainLogger.debug("Host", "imported-game offer failed: {}", error?.message ?? error),
			);
			if (params.has("imported")) return openOrOffer(fromCopyNamed(params.get("imported")));
			if (params.get("game")) return openOrOffer(fromAddress(params.get("game")));
			try {
				const folder = "indexedDB" in window ? await lastFolder() : null;
				if (!folder) return setPhase("welcome");
				const choice = fromFolder(folder);
				if (session.opens && (await folder.queryPermission(READ)) === "granted") launch(choice);
				else offer(choice);
			} catch (error) {
				setPhase("welcome");
				mainLogger.error("Host", "re-opening the saved folder failed: {}", error?.message ?? error);
			}
		},
	};
}
