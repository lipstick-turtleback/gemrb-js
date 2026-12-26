/** Takes single files out of a large zip. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import yauzl from "yauzl";

/** @param {string[]} names of the files, as the zip has them; each has to be there */
export async function unpack(path, names, folder) {
	const zip = await promisify(yauzl.open)(path, { lazyEntries: true, autoClose: false });
	try {
		const wanted = new Set(names);
		const entries = await new Promise((done, fail) => {
			const found = [];
			zip.on("error", fail);
			zip.on("end", () => done(found));
			zip.on("entry", (entry) => {
				if (wanted.delete(entry.fileName)) found.push(entry);
				zip.readEntry();
			});
			zip.readEntry();
		});
		if (wanted.size) throw new Error(`${basename(path)} has no ${[...wanted].join(", ")}`);
		const openEntry = promisify(zip.openReadStream.bind(zip));
		for (const entry of entries) {
			const to = resolve(folder, entry.fileName);
			await mkdir(dirname(to), { recursive: true });
			await pipeline(await openEntry(entry), createWriteStream(to));
		}
	} finally {
		zip.close();
	}
}
