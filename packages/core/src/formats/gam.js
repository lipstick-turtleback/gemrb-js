// SPDX-License-Identifier: GPL-2.0-or-later

import { BinaryFormatError, UnsupportedFormatError } from "../binary/errors.js";
import { BinaryReader } from "../binary/reader.js";

const BG2_NPC_SIZE = 0x160; // GAMImporter.cpp:32–39

/** Read the nonparty roster from a BG2 campaign template (GAMImporter.cpp:191–196). */
export function parseGamNpcRoster({ name, bytes }) {
	const reader = new BinaryReader(bytes, name);
	const version = reader.readText(8);
	if (version !== "GAMEV2.0" && version !== "GAMEV2.1") {
		throw new UnsupportedFormatError(`Unsupported GAM version ${JSON.stringify(version)}`, {
			file: name,
		});
	}
	reader.seek(0x30); // GAMImporter.cpp:104–105, NPCOffset and NPCCount
	const offset = reader.readU32();
	const count = reader.readU32();
	if (count === 0) return [];
	if (offset < 0xb4) {
		throw new BinaryFormatError("GAM NPC roster starts inside the header", { file: name, offset });
	}
	const table = reader.slice(offset, count * BG2_NPC_SIZE);
	const roster = [];
	for (let i = 0; i < count; i++) {
		const start = i * BG2_NPC_SIZE;
		// GAMImporter.cpp:336–348/454–496. ReadPoint uses signed words
		// (DataStream.cpp:76–82).
		table.seek(start + 4);
		const creOffset = table.readU32();
		const creSize = table.readU32();
		const creResRef = table.readResRef();
		const orientation = table.readU32();
		const area = table.readResRef();
		const pos = { x: table.readI16(), y: table.readI16() };
		const talkCount = table.seek(start + 0xe0).readU32();
		const embeddedCre = creOffset ? reader.seek(creOffset).readBytes(creSize) : null;
		roster.push({ creResRef, orientation, area, pos, talkCount, embeddedCre });
	}
	return roster;
}
