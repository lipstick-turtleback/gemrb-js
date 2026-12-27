/** The pictures of a game's items, spells and slots, read from its files. Nothing of the engine runs. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { decodeRLEData, EXT_BY_TYPE, openGame, parseBamSync } from "@gemrb-js/formats";
import { parseItm } from "@gemrb-js/formats/plugins/ITMImporter/ITMImporter.js";
import { KEYImporter } from "@gemrb-js/formats/plugins/KEYImporter/KEYImporter.js";
import { parseSpl } from "@gemrb-js/formats/plugins/SPLImporter/SPLImporter.js";
import { nodeCompression as compression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { isSign } from "./icon-file.js";

/** Larger ones are no icons. */
const LARGEST = 102;
/** Pictures of a file that can be icons: the thing in a slot, and on the pointer. */
const PER_FILE = 2;

/** What the reader says while it opens a game is of use only when something is wrong. */
const complain = (level, owner, text) => {
	if (/ERROR|FATAL/.test(level)) console.error(`${owner}: ${text}`);
};

/** The names in an index, as "sw1h01.itm", in its own order: which icons are for the test depends on that (choose-icons.js). */
const namesOf = (index) =>
	[...index.resources.keys()].map((key) => {
		const [name, type] = key.split("\0");
		return `${name}.${EXT_BY_TYPE[type]}`.toLowerCase();
	});

/**
 * One game at a time, as in `openGame`.
 * @returns {{files: import("@gemrb-js/formats").GameFiles, names: string[]}}
 */
export function openPictures(root) {
	const files = openGame(new NodeFilesystem(root), { compression, log: complain });
	const index = files.manager.searchPath.find((source) => source instanceof KEYImporter);
	return { files, names: namesOf(index) };
}

/**
 * Lays an expansion over the game that is open, as the original does with Siege of Dragonspear: what its own index names comes from its
 * archives, all else from the game.
 * @param {string} folder with `mod.key` and the archives below it, as the index names them
 * @returns {ReturnType<typeof openPictures>} the names are only those that the expansion brings
 */
export function layOver({ files }, folder) {
	let isOpen = false; // while it opens it misses each archive that was not unpacked; a read of one is an error later on
	const log = (level, text, owner) => isOpen && complain(level, owner ?? "KEYImporter", text);
	const index = new KEYImporter({ GamePath: folder, GameDataPath: "data", CD: [] }, log);
	if (!index.open(`${folder}/mod.key`, "mod.key"))
		throw new Error(`${folder}/mod.key cannot be read`);
	isOpen = true;
	files.manager.searchPath.unshift(index);
	return { files, names: namesOf(index) };
}

/** The colors of a picture with a palette, or null for any other kind: those have no painted shadow. */
function colorsOf({ format, pixels, Frame: { w, h, size } }, palette) {
	if (format?.Bpp !== 1 || !pixels || !palette) return null;
	const colors = palette.colorData();
	const indices = format.RLE ? decodeRLEData(pixels, size, format.ColorKey) : pixels;
	const rgba = new Uint8Array(w * h * 4);
	for (let i = 0; i < w * h; i++) {
		if (format.HasColorKey && indices[i] === format.ColorKey) continue;
		const from = indices[i] * 4;
		if (colors[from + 3]) rgba.set(colors.subarray(from, from + 4), i * 4);
	}
	return rgba;
}

/** Each different picture of the files that `refs` names. */
function picturesOf(files, refs) {
	const seen = new Set();
	const pictures = [];
	const isNew = (key) => !seen.has(key) && seen.add(key);
	for (const ref of refs) {
		const name = ref?.toUpperCase();
		if (!name || !isNew(name)) continue;
		const bytes = files.bytes(`${name}.bam`);
		if (!bytes) continue; // items name pictures that no game ever had
		const art = parseBamSync({ name, bytes }, { compression, scheduler: files.resources });
		const frames = art?.getAnimationFactory({ logger: console });
		for (let n = 0; n < PER_FILE; n++) {
			const sprite = frames?.getFrameWithoutCycle(n);
			const rgba = sprite && colorsOf(sprite, sprite.getPalette?.());
			if (!rgba) continue;
			const { w, h } = sprite.Frame;
			if (w > LARGEST || h > LARGEST) continue;
			if (isNew(`${w}x${h}:${Buffer.from(rgba).toString("latin1")}`))
				pictures.push({ name: `${name}#${n}`, rgba, w, h });
		}
	}
	return pictures;
}

/** What `refsOf` finds in each file of a kind. The games have a few broken ones, which are named and left out. */
function* refsIn({ files, names }, extension, refsOf) {
	for (const name of names) {
		if (!name.endsWith(extension)) continue;
		const bytes = files.bytes(name);
		if (!bytes) continue;
		try {
			yield* refsOf({ name, bytes });
		} catch (error) {
			console.log(`left out: ${error.message}`);
		}
	}
}

export const itemPictures = (game) =>
	picturesOf(
		game.files,
		refsIn(game, ".itm", (file) => {
			const { inventoryIcon, extHeaders } = parseItm(file);
			return [inventoryIcon, ...extHeaders.map(({ useIcon }) => useIcon)];
		}),
	);

export const spellPictures = (game) =>
	picturesOf(
		game.files,
		refsIn(game, ".spl", (file) => {
			const { spellbookIcon, extHeaders } = parseSpl(file);
			return [spellbookIcon, ...extHeaders.map(({ memorisedIcon }) => memorisedIcon)];
		}),
	);

/** The signs carved into empty slots: dark at their upper left, without a shadow. */
export const signPictures = ({ files, names }) =>
	picturesOf(
		files,
		names
			.filter((name) => name.endsWith(".bam"))
			.map((name) => name.slice(0, -4))
			.filter(isSign),
	);
