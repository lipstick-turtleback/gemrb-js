// SPDX-License-Identifier: GPL-2.0-or-later
// Debug drawer save transfer (port addition — host tooling, no GemRB counterpart).
//
// "Export save" runs the engine's own save writer at whatever moment the game happens to
// be in (GameControl state, party, area, globals — a real save slot, not a re-serialized
// snapshot) and writes the files it produced into one ZIP on disk instead of browser
// storage. "Load external save" reverses it: the ZIP's `save/<slot>/…` files are installed
// into browser storage, so SaveGameIterator finds the slot and the host's ordinary load
// path (`?save=<slot>`) reloads the page onto it. Nothing here re-implements engine law:
// the writer is `Interface::SaveGame` → `SaveGameIterator::CreateSaveGame` →
// `DoSaveGame` (SaveGameIterator.cpp:387–450), and the reader is the same slot scan the
// load window uses.
//
// Everything the browser owns is injected (`writeFile`, `readFile`) and everything that
// reports is injected (`log`, `setStatus`), so the whole flow is pinned headlessly in
// `debug-save-transfer.test.js`.

import { GEM_OK, LOG_LEVEL, mainLogger } from "@gemrb-js/engine";
import { setStatus } from "../chrome/page-chrome.js";
import { buildSaveBundle, planSaveImport, readSaveBundle } from "./save-bundle.js";

/** A ZIP the browser can hand to the OS "save as" dialog or to the download shelf. */
const ZIP_TYPE = "application/zip";

/** "2026-01-02 13-45-01" — a slot name a filesystem accepts everywhere (no colons). */
function slotStamp(date) {
	const pad = (value) => String(value).padStart(2, "0");
	return (
		`${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
		`${pad(date.getUTCHours())}-${pad(date.getUTCMinutes())}-${pad(date.getUTCSeconds())}`
	);
}

/** Every save the engine refused with a CanSave reason it can name (1–10, `:453–548`). */
const canSaveRefusal = (result) => Number.isInteger(result) && result > 0;

/** Write bytes to a file the player picks (File System Access) or downloads (fallback). */
async function writeBytesToFile(bytes, name, log) {
	const blob = new Blob([bytes], { type: ZIP_TYPE });
	if (typeof globalThis.showSaveFilePicker === "function") {
		const handle = await globalThis.showSaveFilePicker({
			suggestedName: name,
			types: [{ description: "GemRB.js debug save", accept: { [ZIP_TYPE]: [".zip"] } }],
		});
		const writable = await handle.createWritable();
		try {
			await writable.write(blob);
			await writable.close();
		} catch (error) {
			await writable.abort().catch((abortError) => {
				// rule 12: the failed write is reported by the rethrow; a failed abort cannot be
				// reported any other way, so it names itself here.
				log?.warning(
					"SaveGame",
					"save bundle: abort after failed write: {}",
					abortError?.message ?? abortError,
				);
			});
			throw error;
		}
		return handle.name ?? name;
	}
	const url = URL.createObjectURL(blob);
	try {
		const link = document.createElement("a");
		link.href = url;
		link.download = name;
		link.click();
	} finally {
		// The download keeps its own copy; the blob URL only has to outlive the click.
		setTimeout(() => URL.revokeObjectURL(url), 60_000);
	}
	return name;
}

/** Ask the player for a save bundle and read it. Resolves null when they cancel. */
function pickFileBytes(accept = ".zip,application/zip") {
	return new Promise((resolve) => {
		const input = document.createElement("input");
		input.type = "file";
		input.accept = accept;
		input.hidden = true;
		document.body.append(input);
		const finish = async (file) => {
			input.remove();
			if (!file) {
				resolve(null);
				return;
			}
			resolve({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
		};
		input.addEventListener("change", () => void finish(input.files?.[0] ?? null));
		input.addEventListener("cancel", () => void finish(null));
		input.click();
	});
}

/**
 * @param {{ eng: object, saves: object | null, runSave?: (task: () => any) => Promise<any>,
 *   screenshotPreview?: () => object | null, loadFromSlot?: (slot: object) => Promise<any>,
 *   setStatus?: (text: string) => void, log?: object, now?: () => Date,
 *   writeFile?: (bytes: Uint8Array, name: string) => Promise<string>,
 *   readFile?: () => Promise<{ name: string, bytes: Uint8Array } | null> }} services
 */
export function createDebugSaveTransfer(services) {
	const {
		eng,
		saves,
		runSave = null,
		screenshotPreview = null,
		loadFromSlot = null,
		setStatus = () => {},
		log = mainLogger,
		now = () => new Date(),
		writeFile = (bytes, name) => writeBytesToFile(bytes, name, log),
		readFile = () => pickFileBytes(),
	} = services;
	// One transfer at a time: the capture runs the engine's save writer, which is not
	// re-entrant, and a second ZIP picker would fight the first.
	let busy = false;

	const refuse = (reason, status = `Debug save unavailable: ${reason}`) => {
		log.warning("SaveGame", "Debug save transfer refused: {}", reason);
		setStatus(status);
		return false;
	};

	/** The preview BMP `DoSaveGame` writes last (`:426–431`); optional for the export. */
	const preview = () => {
		if (!screenshotPreview) return null;
		try {
			return screenshotPreview();
		} catch (error) {
			// rule 12: the export is still usable without a preview, but a classic save slot
			// needs that BMP to be listed again (SaveGameIterator::IsSaveGameSlot).
			log.warning(
				"SaveGame",
				"Debug export continues without a preview image: {}",
				error?.message ?? error,
			);
			return null;
		}
	};

	/**
	 * Capture the current game state as a real save slot and write it to a file.
	 * @returns {Promise<boolean>} true when a file was written
	 */
	async function exportSave() {
		if (busy) return refuse("a debug save transfer is already running");
		if (!saves?.captureSave) return refuse("browser save storage is not available to write a slot");
		busy = true;
		try {
			const at = now();
			const slotName = `Export ${slotStamp(at)}`;
			const shot = preview();
			const capture = (force) =>
				saves.captureSave(() =>
					eng.saveGame(slotName, null, shot, { displaySuccess: false, force }),
				);
			const run = (task) => (runSave ? runSave(task) : Promise.resolve(task()));
			let captured = await run(() => capture(false));
			if (captured === null || captured === undefined) return false; // the host's guard logged why
			if (canSaveRefusal(captured.result)) {
				// Upstream refuses a save mid-combat, in dialog or next to enemies (:453–548).
				// A debug export is exactly for those moments, so it retries past CanSave —
				// the only host-side liberty taken, and every such export says so in the log.
				log.warning(
					"SaveGame",
					"CanSave refused the debug export ({}); retrying past it",
					captured.result,
				);
				captured = await run(() => capture(true));
				if (captured === null || captured === undefined) return false;
			}
			const { result, files } = captured;
			if (result !== GEM_OK) {
				log.error("SaveGame", "Debug export failed: the engine's save returned {}", result);
				setStatus("Could not capture the game state");
				return false;
			}
			if (!files.size) {
				log.error("SaveGame", "Debug export failed: the save wrote no files");
				setStatus("The save wrote no files");
				return false;
			}
			const entries = [...files].map(([path, bytes]) => ({ path, bytes }));
			const bytes = buildSaveBundle({
				entries,
				meta: {
					area: eng.game?.currentArea ?? null,
					game: eng.gameType ?? null,
					slot: entries[0].path.split("/").slice(0, 2).join("/"),
				},
				date: at,
			});
			const name = `gemrb-debug-save-${slotStamp(at).replaceAll(" ", "-")}.zip`;
			const written = await writeFile(bytes, name);
			const total = entries.reduce((size, entry) => size + entry.bytes.length, 0);
			log.message(
				"SaveGame",
				"Debug export wrote '{}' ({} files, {} bytes of save data)",
				written,
				entries.length,
				total,
			);
			setStatus(`Exported ${entries.length} save files to ${written}`);
			return true;
		} catch (error) {
			log.error("SaveGame", "Debug export failed: {}", error?.message ?? error);
			setStatus(`Could not export the game state: ${error?.message ?? error}`);
			return false;
		} finally {
			busy = false;
		}
	}

	/**
	 * Install a save bundle the player picks and load it through the ordinary slot path.
	 * @returns {Promise<boolean>} true when the page was handed the slot to boot
	 */
	async function importSave() {
		if (busy) return refuse("a debug save transfer is already running");
		if (!saves?.importSave)
			return refuse("browser save storage is not available to install a save");
		if (!loadFromSlot) return refuse("this host has no save load path");
		busy = true;
		try {
			const picked = await readFile();
			if (!picked) {
				log.event(LOG_LEVEL.DEBUG, "SaveGame", {}, "Debug import cancelled: no file picked");
				return false;
			}
			const { entries, meta, mismatched } = await readSaveBundle(picked.bytes);
			if (meta?.unreadable) {
				// rule 12: the bundle's manifest did not parse; the save files are still usable and
				// the import says which file was dropped as metadata.
				log.warning(
					"SaveGame",
					"Bundle '{}' has an unreadable debug-export.json: {} — importing its save files without it",
					picked.name,
					meta.unreadable,
				);
			}
			if (mismatched.length) {
				// An analyst who edits a GAM inside the archive and re-zips it keeps the stale
				// manifest; importing is still right, but the log says what changed.
				log.warning(
					"SaveGame",
					"Bundle '{}' was changed after it was exported: {}",
					picked.name,
					mismatched.join(", "),
				);
			}
			const plan = planSaveImport({ entries, taken: saves.listSync("save") });
			if (plan.refusal) {
				log.error("SaveGame", "Debug import of '{}' refused: {}", picked.name, plan.refusal);
				setStatus(`Could not import ${picked.name}: ${plan.refusal}`);
				return false;
			}
			if (plan.ignored.length) {
				// rule 12: a bundle with junk is imported, and the skipped entries are named.
				log.warning(
					"SaveGame",
					"Debug import skipped {} archive entr{}: {}",
					plan.ignored.length,
					plan.ignored.length === 1 ? "y" : "ies",
					plan.ignored.join(", "),
				);
			}
			if (plan.others.length) {
				log.warning(
					"SaveGame",
					"Bundle '{}' holds {} save slots; importing only '{}'",
					picked.name,
					plan.others.length + 1,
					plan.source,
				);
			}
			const installed = await saves.importSave(plan.files);
			if (installed.refusal || !installed.slots.length) {
				log.error(
					"SaveGame",
					"Debug import of '{}' failed: {}",
					picked.name,
					installed.refusal ?? "no slot was installed",
				);
				setStatus(`Could not import ${picked.name}`);
				return false;
			}
			const slotPath = `save/${plan.folder}`;
			const slot = eng
				.getSaveGames()
				.find((game) => game.getPath().toLowerCase() === slotPath.toLowerCase());
			if (!slot) {
				log.error(
					"SaveGame",
					"Imported '{}' into {} but the engine does not list it as a slot (its <GameName>.bmp preview or worldmap is missing)",
					picked.name,
					slotPath,
				);
				setStatus(`Imported ${picked.name}, but the slot cannot be loaded`);
				return false;
			}
			log.message(
				"SaveGame",
				"Imported '{}' as '{}' ({}) from {} — loading it",
				picked.name,
				slot.getName(),
				slotPath,
				meta?.format === "grb-debug-save" ? `export of ${meta.createdAt}` : "external save",
			);
			setStatus(`Loading ${slot.getName()}…`);
			await loadFromSlot(slot);
			return true;
		} catch (error) {
			log.error("SaveGame", "Debug import failed: {}", error?.message ?? error);
			setStatus(`Could not import the save: ${error?.message ?? error}`);
			return false;
		} finally {
			busy = false;
		}
	}

	return { exportSave, importSave, isBusy: () => busy };
}

/**
 * Debug tools › Save file: takes the state of the running game out of the browser, at any moment, and brings one back.
 * @param {object} game the running game
 * @param {ReturnType<typeof import("./saving.js").createSaving>} saving
 */
export function bindSaveTransfer(game, { saves, unavailable, gate, load }) {
	const { exportSave, importSave } = createDebugSaveTransfer({
		eng: game.eng,
		saves,
		runSave: gate,
		screenshotPreview: game.preview,
		loadFromSlot: load,
		setStatus,
	});
	for (const [id, act] of [
		["debug-export-save", exportSave],
		["debug-import-save", importSave],
	]) {
		const button = document.getElementById(id);
		button.disabled = false;
		if (!saves) button.title = unavailable;
		button.onclick = () => void act();
	}
}
