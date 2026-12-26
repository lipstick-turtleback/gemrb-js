// SPDX-License-Identifier: GPL-2.0-or-later
// The game's folder that was picked last. A browser keeps the right to read a folder as an object, and only IndexedDB can
// hold that. Reading it again may need a click of the player.
const DATABASE = "grb-js"; // the old project name: renaming it would lose the players' folders
const STORE = "handles";
const KEY = "gameDir";

function openDatabase() {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DATABASE, 1);
		request.onupgradeneeded = () => request.result.createObjectStore(STORE);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

/** @param {FileSystemDirectoryHandle} folder */
export async function keepFolder(folder) {
	const database = await openDatabase();
	return new Promise((resolve, reject) => {
		const transaction = database.transaction(STORE, "readwrite");
		transaction.objectStore(STORE).put(folder, KEY);
		transaction.oncomplete = () => resolve();
		transaction.onerror = () => reject(transaction.error);
	});
}

/** @returns {Promise<FileSystemDirectoryHandle | null>} */
export async function lastFolder() {
	const database = await openDatabase();
	return new Promise((resolve, reject) => {
		const request = database.transaction(STORE, "readonly").objectStore(STORE).get(KEY);
		request.onsuccess = () => resolve(request.result ?? null);
		request.onerror = () => reject(request.error);
	});
}
