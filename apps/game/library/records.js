// SPDX-License-Identifier: GPL-2.0-or-later
// The games that were opened, in IndexedDB. A browser keeps the right to read a folder as an object, and only IndexedDB can
// hold that. Reading it again may need a click of the player.
const DATABASE = "grb-js"; // the old project name: renaming it would lose the players' folders
const STORE = "handles";
/** Until 2027 only the folder that was picked last was kept, under this key. */
const LAST = "gameDir";
const PREFIX = "game:";

function openDatabase() {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DATABASE, 1);
		request.onupgradeneeded = () => request.result.createObjectStore(STORE);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}
async function ask(mode, work) {
	const database = await openDatabase();
	try {
		return await new Promise((resolve, reject) => {
			const transaction = database.transaction(STORE, mode);
			const request = work(transaction.objectStore(STORE));
			transaction.oncomplete = () => resolve(request.result);
			transaction.onerror = transaction.onabort = () => reject(transaction.error);
		});
	} finally {
		database.close();
	}
}

/** One record for each game, by its `id`. */
export const openRecords = () => ({
	all: () => ask("readonly", (store) => store.getAll(IDBKeyRange.bound(PREFIX, `${PREFIX}\uffff`))),
	get: (id) => ask("readonly", (store) => store.get(PREFIX + id)),
	put: (record) => ask("readwrite", (store) => store.put(record, PREFIX + record.id)),
	delete: (id) => ask("readwrite", (store) => store.delete(PREFIX + id)),
});

/** @returns {Promise<FileSystemDirectoryHandle | null>} */
export const lastFolder = async () => (await ask("readonly", (store) => store.get(LAST))) ?? null;
export const forgetLastFolder = () => ask("readwrite", (store) => store.delete(LAST));
