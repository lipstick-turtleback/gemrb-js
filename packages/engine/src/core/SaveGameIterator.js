// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/SaveGameIterator.cpp core/SaveGameIterator.h
// Purpose: SaveGameIterator implementation for core engine behavior.
// Readiness: seam
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { SClassID } from "../includes/SClassID.js";
import { HCStrings } from "../includes/strrefs.js";
import { BMPImporter } from "../plugins/BMPImporter/BMPImporter.js";
import { DirectoryImporter } from "../plugins/DirectoryImporter/DirectoryImporter.js";
import { ieStrRef } from "./ie_types.js";
import { ResourceManager } from "./ResourceManager.js";
import { SaveGame } from "./SaveGame.js";
import { StreamError } from "./Streams/DataStream.js";
import { DirectoryIterator, dirExists, fileExists, pathJoin, pathJoinExt } from "./System/VFS.js";

/** ParseGameDate (SaveGameIterator.cpp:42–50,74–110), BG2 and BG2EE. */
export function parseGameDate(stream, { time, tokens, getString, getStringReference }) {
	if (!stream) return "";
	let seconds;
	try {
		const signature = stream.read(8);
		seconds = stream.readDwordSigned();
		if (
			signature === StreamError ||
			String.fromCharCode(...signature.subarray(0, 4)) !== "GAME" ||
			seconds === null
		)
			return "ERROR";
	} finally {
		stream.close?.();
	}
	const elapsedHours = Math.trunc(seconds / time.hour_sec);
	const days = Math.trunc(elapsedHours / 24);
	const hours = elapsedHours % 24;
	tokens.set("GAMEDAYS", String(days));
	tokens.set("HOUR", String(hours));
	const day = getStringReference(HCStrings.Day);
	const daysRef = getStringReference(HCStrings.Days);
	if (day === daysRef) return getString(ieStrRef.DATE2);
	const dayText = days ? getString(days === 1 ? day : daysRef) : "";
	if (!hours && dayText) return dayText;
	const hourText = getString(getStringReference(hours === 1 ? HCStrings.Hour : HCStrings.Hours));
	const and = dayText ? getString(ieStrRef.DATE1) : "";
	return and ? `${dayText} ${and} ${hourText}` : dayText + hourText;
}

/** Read-only save discovery (SaveGameIterator.cpp:213–305,319–339). */
export class SaveGameIterator {
	constructor(services) {
		this.services = services;
	}

	getSaveGames() {
		const { prefix, worldMapName, enhancedEdition } = this.services;
		// GUICommon.py:723–729 selects "save" for BG2. A missing folder is empty
		// on the read-only mount, which cannot create it (SaveGameIterator.cpp:269–280).
		const root = "save";
		if (!dirExists(root)) return [];
		const entries = new DirectoryIterator(root);
		entries.setFlags(DirectoryIterator.Directories);
		const slots = [];
		for (; entries.valid(); entries.next()) {
			const slotname = entries.getName();
			const match = /^(\d+)\s*-\s*([^\r\n\\/]+)$/u.exec(slotname); // SaveGameIterator.h:16
			if (!match) continue;
			const path = pathJoin(root, slotname);
			if (!fileExists(pathJoinExt(path, prefix, "bmp"))) continue;
			if (
				!enhancedEdition &&
				!worldMapName.every((ref) => fileExists(pathJoinExt(path, ref, "wmp")))
			)
				continue;
			slots.push({ path, slotname, name: match[2], id: Number(match[1]) });
		}
		return slots
			.sort((a, b) => (a.slotname < b.slotname ? -1 : a.slotname > b.slotname ? 1 : 0))
			.map((slot) => this.#buildSaveGame(slot));
	}

	#buildSaveGame({ path, slotname, name, id }) {
		const entries = new DirectoryIterator(path);
		let portraits = 0;
		for (; entries.valid(); entries.next()) {
			if (entries.getName().toUpperCase().startsWith("PORTRT")) portraits++;
		}
		const resources = new ResourceManager();
		resources.addSource(path, name, () => new DirectoryImporter());
		const bitmaps = new Map();
		const manager = {
			getResourceStream: (ref, type) => resources.getResourceStream(ref, type, true),
			getResourceHolder(ref) {
				if (!bitmaps.has(ref)) {
					const stream = resources.getResourceStream(ref, SClassID.IE_BMP_CLASS_ID, true);
					const importer = new BMPImporter();
					let sprite = null;
					if (stream) {
						try {
							const bytes = stream.read(stream.size);
							if (bytes !== StreamError && importer.import({ name: stream.filename, bytes }))
								sprite = importer.getSprite2D();
						} finally {
							stream.close();
						}
					}
					bitmaps.set(ref, { getSprite2D: () => sprite });
				}
				return bitmaps.get(ref);
			},
		};
		const { prefix, worldMapName } = this.services;
		return new SaveGame(path, name, prefix, slotname, portraits, id, {
			manager,
			worldMapName,
			parseGameDate: (stream) => parseGameDate(stream, this.services),
		});
	}
}
