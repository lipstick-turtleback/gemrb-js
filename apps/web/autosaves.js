// SPDX-License-Identifier: GPL-2.0-or-later

const STORE = "slots";
let database;

function openDatabase() {
	database ??= new Promise((resolve, reject) => {
		const request = indexedDB.open("grb-js-saves", 1);
		request.onupgradeneeded = () => request.result.createObjectStore(STORE);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	}).catch((error) => {
		database = null;
		throw error;
	});
	return database;
}

/** Keep saves keyed to the resource index of the currently mounted game. */
export async function saveInstallKey(filesystem) {
	const key = await filesystem.open("chitin.key");
	try {
		const hash = await crypto.subtle.digest("SHA-256", await key.read(0, key.size));
		return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
	} finally {
		await key.close();
	}
}

export async function readSaveSlot(install, slot) {
	const db = await openDatabase();
	return new Promise((resolve, reject) => {
		const request = db.transaction(STORE).objectStore(STORE).get([install, slot]);
		request.onsuccess = () => resolve(request.result ?? null);
		request.onerror = () => reject(request.error);
	});
}

export async function writeSaveSlot(install, slot, save) {
	const db = await openDatabase();
	return new Promise((resolve, reject) => {
		// The slot changes as a single transaction, so readers never see
		// a GAM from one capture and a SAV from another.
		const transaction = db.transaction(STORE, "readwrite");
		transaction.oncomplete = () => resolve();
		transaction.onabort = () => reject(transaction.error);
		transaction.objectStore(STORE).put(save, [install, slot]);
	});
}
