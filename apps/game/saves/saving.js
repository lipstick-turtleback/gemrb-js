// SPDX-License-Identifier: GPL-2.0-or-later
// Saves in the browser's storage: the two buttons of the bar, the game's own Save and Load windows, quick saves and
// autosaves.

import { GEM_OK, getWorldMapNames, LOG_LEVEL, mainLogger } from "@gemrb-js/engine";
import { saveWorldMapHint } from "@gemrb-js/engine/GUIScripts/Start.js";
import { goTo } from "../boot/session.js";
import { explainSaveRefusal, setStatus, showRefusal } from "../chrome/page-chrome.js";

const byId = (id) => document.getElementById(id);

/** The engine's answer to a save, in the log. */
function logResult(result, data, text) {
	const level = result === GEM_OK ? LOG_LEVEL.MESSAGE : LOG_LEVEL.WARNING;
	mainLogger.event(level, "SaveGame", { result, ...data }, "{}", text);
	return result === GEM_OK;
}
const logFailure = (failure, error) =>
	mainLogger.event(
		LOG_LEVEL.ERROR,
		"SaveGame",
		{ stack: error?.stack },
		"{}: {}",
		failure,
		error?.message,
	);

/**
 * @param {object} game the running game (`enterGame`)
 * @param {object} options
 * @param {object | null} options.saves the filesystem that holds them; null when the browser has no storage
 * @param {string} options.unavailable why there is none
 * @param {{game?: string, imported?: string}} options.source where the game's files are, for the page that loads a save
 */
export function createSaving(game, { saves, unavailable, source }) {
	const { eng } = game;
	const saveButton = byId("save-game");
	const loadButton = byId("load-game");
	let busy = false;

	/**
	 * One save at a time. Interface::SaveGame is not re-entrant: a second writer would take the draft from under the
	 * first. So the windows of the game, the quick save and the debug tools all pass here.
	 * @returns {Promise<any>} null when the save is refused
	 */
	async function gate(task) {
		if (busy || !saves) {
			const why = busy ? "another save is in progress" : unavailable;
			mainLogger.warning("SaveGame", "Save request ignored: {}", why);
			return null;
		}
		busy = saveButton.disabled = loadButton.disabled = true;
		try {
			return await task();
		} finally {
			busy = saveButton.disabled = loadButton.disabled = false;
		}
	}

	/** Runs a write of the engine and tells the player how it ended. @returns {Promise<boolean>} */
	async function save(write, success, failure, saved = () => {}) {
		try {
			const result = await gate(() => saves.commitNow(write));
			if (result === null) return false;
			const done = result === GEM_OK;
			logResult(result, {}, done ? success : `${failure} (engine result ${result})`);
			if (done) {
				setStatus(success);
				saved();
			} else showRefusal(explainSaveRefusal(result, failure));
			return done;
		} catch (error) {
			logFailure(failure, error);
			setStatus(`${failure} (${error.message})`);
			return false;
		}
	}

	async function autosave(write, kind) {
		try {
			const result = await saves.commitNow(write);
			if (logResult(result, { kind }, `Autosave (${kind}) finished with ${result}`))
				setStatus("Autosaved in browser storage");
		} catch (error) {
			logFailure(`Autosave (${kind}) failed`, error);
			setStatus(`Autosave failed: ${error.message}`);
		}
	}

	/** LoadGamePress for a browser (GUILOAD.py:135–150): a new page, with that save in its address. */
	async function load(slot) {
		mainLogger.message("SaveGame", "Loading '{}' from {}", slot.getName(), slot.getPath());
		await saves?.whenIdle();
		const url = new URL(location.href);
		for (const key of ["area", "debug", "game", "imported", "play", "saveWorldMap"])
			url.searchParams.delete(key);
		for (const [key, value] of Object.entries(source)) url.searchParams.set(key, value);
		url.searchParams.set("save", slot.getPath());
		const worldMap = saveWorldMapHint(getWorldMapNames()[0]);
		if (worldMap) url.searchParams.set("saveWorldMap", worldMap);
		goTo(url);
		await new Promise(() => {}); // this page is over: nobody hears that the load is done
	}

	function openSaveWindow() {
		game.focus(); // Space and Enter are the game's again, not this button's
		if (game.travels) return setStatus("Wait for the area to finish loading");
		if (!game.hud) {
			mainLogger.warning("GUI", "OpenSaveWindow: the windows of the game are not open yet");
			return setStatus("Could not open the save screen");
		}
		// The game's own menus are closed while it talks or fights, this button is not. Ask before a name is
		// typed for nothing, and before a window opens over a running conversation.
		const refused = eng.canSave();
		if (refused) return showRefusal(explainSaveRefusal(refused));
		game.hud.openSaveWindow();
	}
	function openLoadWindow() {
		game.focus();
		if (game.hud) game.hud.openLoadWindow();
		else mainLogger.warning("GUI", "OpenLoadWindow: the windows of the game are not open yet");
	}

	saveButton.disabled = !saves;
	saveButton.title = saves ? "Save into browser storage" : unavailable;
	saveButton.onclick = openSaveWindow;
	loadButton.disabled = false;
	loadButton.onclick = openLoadWindow;
	// "Load" in the game's own Options and after a death, too: a game loaded into this engine would stand beside
	// what the page still has of the old one (ONEENGINE-1).
	eng.guiHooks.loadGame = load;
	if (saves)
		eng.onSaveRequested = (write, kind) => {
			const run = () => write(game.preview(), { displaySuccess: false });
			if (kind === "quicksave")
				void save(
					run,
					"Quick-Save stored in browser storage",
					"The game could not be quicksaved",
					() => eng.reportSaved(true),
				);
			else void autosave(run, kind);
		};
	return {
		saves,
		unavailable,
		gate,
		save,
		load,
		openSaveWindow,
		get busy() {
			return busy;
		},
	};
}
