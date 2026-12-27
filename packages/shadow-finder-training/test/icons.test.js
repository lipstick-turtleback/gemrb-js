// SPDX-License-Identifier: GPL-2.0-or-later
// The icons are taken out of the games once; all else reads the file (packages/shadow-finder-training/README.md).
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildKey } from "@gemrb-js/formats/testing/fixtures";
import { strToU8, zipSync } from "fflate";
import { collectIcons } from "../examples/collect-icons.js";
import { extractIcons } from "../examples/extract-icons.js";
import {
	itemPictures,
	layOver,
	openPictures,
	signPictures,
	spellPictures,
} from "../examples/game-pictures.js";
import { keepOthers, onlySigns, readIcons, writeIcons } from "../examples/icon-file.js";
import { createExamples } from "../examples/make-example.js";
import { unpack } from "../examples/unpack.js";

/** A bright square without a shadow. */
const icon = (name, red, w = 12, h = 12) => {
	const rgba = new Uint8Array(w * h * 4);
	for (let i = 0; i < w * h; i++) rgba.set([red, 200, 200, 255], i * 4);
	return { name, w, h, rgba };
};
const game = (name, items) => ({
	name,
	items,
	spells: [icon("SPELL#0", 90, 20, 20)],
	signs: [icon("STONRING#0", 60, 16, 16)],
});
const first = game(
	"First",
	Array.from({ length: 16 }, (_, i) => icon(`ITEM${i}#0`, i * 15)),
);

async function inFolder(use) {
	const folder = await mkdtemp(join(tmpdir(), "icons-"));
	try {
		await use(folder);
	} finally {
		await rm(folder, { recursive: true });
	}
}

test("what is written is read again, and without the file the command to run is named", () =>
	inFolder(async (folder) => {
		const path = join(folder, "icons.bin");
		await assert.rejects(readIcons(path), /node --run extract/);
		const games = [first, game("Second", [icon("WIDE#0", 100, 24, 6)])];
		await writeIcons(games, path);
		const read = await readIcons(path);
		assert.deepEqual(read, games);
		const { rgba } = read[0].items[0];
		assert.equal(rgba.buffer.byteLength, rgba.length, "it does not keep the whole file");
	}));

test("a game that was deleted keeps the icons it had, and one that is there gets its new ones", () => {
	const [old, gone] = [game("First", []), game("Gone", [icon("WIDE#0", 100, 24, 6)])];
	assert.deepEqual(keepOthers([first], [old, gone]), [first, gone]);
	assert.deepEqual(keepOthers([first], []), [first]);
});

test("a game that is not there is left out and named, but the first one is needed", () =>
	inFolder(async (folder) => {
		const [there, missing] = ["There", "Missing"].map((name) => join(folder, name));
		await mkdir(there);
		await writeFile(join(there, "chitin.key"), "");
		const lines = [];
		const read = async () => [first];
		const games = await extractIcons((line) => lines.push(line), {
			first: there,
			more: [missing, there],
			read,
		});
		assert.deepEqual(games, [first, first]);
		assert.match(lines[1], /without the icons of Missing/);
		const none = extractIcons(() => {}, { first: missing, more: [there], read });
		await assert.rejects(none, /Missing is not in/);
	}));

test("other games add what is new, only to learn from, without the icon whose shadow is pink", () => {
	const name = "Baldur's Gate Enhanced Edition";
	const wide = icon("WIDE#0", 100, 24, 6);
	const scroll = icon("SPWI101#0", 20, 30, 30);
	const square = icon("ISCRL01#0", 130, 34, 34);
	const rolled = icon("ISCRL02#0", 130, 40, 20);
	for (let i = 0; i < 40 * 20; i++) if (i % 40 > (i / 40) * 2) rolled.rgba[i * 4 + 3] = 0; // half of it is empty
	const more = game(name, [
		icon("COPY#0", 1),
		wide,
		icon("IBRAC26#0", 250, 6, 24),
		scroll,
		square,
		rolled,
	]);
	const again = game("Siege of Dragonspear", [icon("PINK#0", 250, 6, 24)]); // the same picture in the next game
	const lines = [];
	const { icons, plain } = collectIcons([first, more, again], (line) => lines.push(line));
	const added = icons.filter(({ onlyToLearn, isWrong }) => onlyToLearn && !isWrong);
	assert.deepEqual(
		added.map((one) => one.name),
		[`${name}/WIDE#0`, `${name}/ISCRL02#0`],
	);
	assert.deepEqual(lines, [`2 new icons from ${name}`, "0 new icons from Siege of Dragonspear"]);
	assert.ok(!createExamples(icons).toLearn.some((one) => /IBRAC26|PINK/.test(one.name)));
	const pictures = plain.filter(({ onlyToLearn }) => onlyToLearn).map((one) => one.name);
	assert.deepEqual(
		pictures,
		[`${name}/SPWI101#0`, `${name}/ISCRL01#0`],
		"a scroll is a picture of a spell; the other is known",
	);
	const alone = collectIcons([first]);
	assert.deepEqual(createExamples(icons).toTest, createExamples(alone.icons).toTest);
});

test("only the files that were asked for come out of a zip, and a missing one is named", () =>
	inFolder(async (folder) => {
		const zip = join(folder, "all.zip");
		const files = { "mod.key": strToU8("key"), "data/a.bif": strToU8("a"), "b.wav": strToU8("b") };
		await writeFile(zip, zipSync(files));
		const to = join(folder, "out");
		await unpack(zip, ["mod.key", "data/a.bif"], to);
		assert.deepEqual((await readdir(to)).sort(), ["data", "mod.key"]);
		assert.equal(await readFile(join(to, "data/a.bif"), "utf8"), "a");
		await assert.rejects(unpack(zip, ["c.bif"], to), /all\.zip has no c\.bif/);
	}));

test("signs are taken from every game, and gears, dials, slots and text cursors from none", async () => {
	const names = [
		"STONHELM#0",
		"CGEAR#1",
		"CDIAL#0",
		"STONSLOT#4",
		"STONEBIG#0",
		"STONSML#2",
		"FORM1#0",
	];
	const second = { ...game("Second", []), signs: names.map((name) => icon(name, 90, 30, 12)) };
	assert.deepEqual(
		onlySigns(second.signs).map(({ name }) => name),
		["STONHELM#0"],
	);
	await inFolder(async (folder) => {
		const path = join(folder, "icons.bin");
		await writeIcons([first, second], path);
		const games = await readIcons(path);
		assert.deepEqual(
			games.map(({ signs }) => signs.map(({ name }) => name)),
			[["STONRING#0"], ["STONHELM#0"]],
		);
		const { plain } = collectIcons(games, () => {});
		const taught = new Set(plain.map(({ name }) => name));
		assert.ok(taught.has("STONRING#0") && taught.has("Second/STONHELM#0"));
	});
});

/** An item or a spell with the names of two pictures: that of the thing, and that of its first ability. */
function thing(signature, extSize, icon, ability) {
	const bytes = Buffer.alloc(114 + extSize);
	bytes.write(signature, 0, "latin1");
	bytes.write(icon, 0x3a, "latin1");
	bytes.writeUInt32LE(114, 0x64);
	bytes.writeUInt16LE(1, 0x68);
	bytes.write(ability, 114 + 4, "latin1");
	return bytes;
}

/** A picture file with frames of one row, given as numbers of colors: 0 is empty, 1 red, 2 blue. */
function bam(...frames) {
	const [head, palette] = [24, 24 + frames.length * 12];
	const data = palette + 1024;
	const bytes = Buffer.alloc(data + frames.flat().length);
	bytes.write("BAM V1  ", 0, "latin1");
	bytes.writeUInt16LE(frames.length, 8);
	for (const [n, value] of [head, palette, data].entries()) bytes.writeUInt32LE(value, 12 + n * 4);
	bytes.set([0, 255, 0, 0, 0, 0, 250, 0, 240, 0, 0, 0], palette);
	let at = data;
	for (const [n, row] of frames.entries()) {
		bytes.writeUInt16LE(row.length, head + n * 12);
		bytes.writeUInt16LE(1, head + n * 12 + 2);
		bytes.writeUInt32LE((at | 0x80000000) >>> 0, head + n * 12 + 8); // the top bit: not packed
		bytes.set(row, at);
		at += row.length;
	}
	return bytes;
}

const TYPES = { bam: 0x3e8, itm: 0x3ed, spl: 0x3ee };
/** A game whose index names `files` in their order; they lie in `override`, so no archive is needed. */
async function writeGame(folder, files, index = "chitin.key") {
	await mkdir(join(folder, "override"), { recursive: true });
	const resources = Object.keys(files).map((file, locator) => {
		const [ref, type] = file.split(".");
		return { ref, type: TYPES[type], locator };
	});
	const key = buildKey({ bifs: [{ name: "data/none.bif" }], resources });
	await writeFile(join(folder, index), key);
	for (const [file, bytes] of Object.entries(files))
		if (bytes) await writeFile(join(folder, "override", file), bytes);
}

test("pictures are read from a game's files in the order of its index, each once, and a broken file is left out", () =>
	inFolder(async (folder) => {
		const red = [1, 1, 0];
		await writeGame(folder, {
			"zsword.itm": thing("ITM V1  ", 56, "IZ", "IB"),
			"broken.itm": thing("SPLV1   ", 56, "IBAD", "IBAD"),
			"axe.itm": thing("ITM V1  ", 56, "IA", "IMISSING"),
			"light.spl": thing("SPL V1  ", 40, "SB", "SC"),
			"iz.bam": bam(red, [2, 2], [1]),
			"ib.bam": bam(red),
			"ia.bam": bam([2, 0, 1], Array(103).fill(1)),
			"ibad.bam": bam([1, 2, 1]),
			"sb.bam": bam([1, 1]),
			"sc.bam": bam([2]),
			"stonhelm.bam": bam([1, 2]),
			"cgear.bam": bam([2, 1]),
		});
		const expansion = join(folder, "expansion");
		await writeGame(expansion, { "axe.itm": null }, "mod.key");
		const game = openPictures(folder);
		const names = (pictures) => pictures.map(({ name }) => name);
		const items = itemPictures(game);
		assert.deepEqual(
			names(items),
			["IZ#0", "IZ#1", "IA#0"],
			"two of a file, none twice or too wide",
		);
		assert.deepEqual([...items[0].rgba], [250, 0, 0, 255, 250, 0, 0, 255, 0, 0, 0, 0]);
		assert.deepEqual([items[0].w, items[0].h], [3, 1]);
		assert.deepEqual(names(spellPictures(game)), ["SB#0", "SC#0"]);
		assert.deepEqual(names(signPictures(game)), ["STONHELM#0"]);

		assert.deepEqual(names(itemPictures(layOver(game, expansion))), ["IA#0"], "only what it names");
		assert.throws(() => layOver(game, join(folder, "nowhere")), /mod\.key cannot be read/);
	}));
