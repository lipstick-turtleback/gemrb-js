// SPDX-License-Identifier: GPL-2.0-or-later
// The icons are taken out of the games once; all else reads the file (training/README.md).
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { strToU8, zipSync } from "fflate";
import { collectIcons } from "../examples/collect-icons.js";
import { extractIcons } from "../examples/extract-icons.js";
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
