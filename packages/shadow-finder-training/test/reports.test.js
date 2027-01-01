// SPDX-License-Identifier: GPL-2.0-or-later
// How shadow finders are measured and compared (packages/shadow-finder-training/docs/how-it-learns.md).
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { decodePng } from "@gemrb-js/formats";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { difference, sizeOf, sortChanges } from "../reports/changes.js";
import { folderOf, gamePages, iconTable, isDoubtful, markIcons } from "../reports/game-icons.js";
import { generatedIcon } from "../reports/generated-icons.js";
import { chooseHardIcons, chooseSpellsAndSigns } from "../reports/hard-icons.js";
import { iconPage, VIEWS, writePages } from "../reports/labeled-pictures.js";
import { createMarks, kindOf } from "../reports/marks.js";
import {
	madePages,
	marksPage,
	mistakesOf,
	realPages,
	reviewPage,
} from "../reports/measured-pages.js";
import { numberedPages } from "../reports/numbered-pages.js";
import { openDoubtingFinder } from "../reports/open-finder.js";
import { encodePng, GROUND } from "../reports/png.js";
import { comparedThings } from "../reports/readme-pictures.js";
import { runNetworks } from "../reports/run-networks.js";
import { enlargedTwoWays } from "../reports/story-picture.js";
import { IN_GAME } from "../settings.js";

const mask = (...marks) => Uint8Array.from(marks);

test("it counts the pixels that only one of the two networks takes for shadow", () => {
	assert.deepEqual(difference(mask(1, 1, 0, 0), mask(0, 1, 1, 1)), { more: 2, less: 1 });
	assert.deepEqual(difference(null, mask(0, 1, 1, 0)), { more: 2, less: 0 });
	assert.deepEqual(difference(mask(1, 0, 1, 1), null), { more: 0, less: 3 });
	assert.deepEqual(difference(null, null), { more: 0, less: 0 });
});

test("each changed icon is on the sheets where it belongs, the largest change first", () => {
	const row = (name, before, after) => ({ name, before, after, ...difference(before, after) });
	const sheets = sortChanges([
		row("same", mask(1, 1, 0, 0), mask(1, 1, 0, 0)),
		row("one less", mask(1, 1, 0, 0), mask(1, 0, 0, 0)),
		row("two more", mask(1, 0, 0, 0), mask(1, 1, 1, 0)),
		row("one more", mask(1, 0, 0, 0), mask(1, 1, 0, 0)),
		row("moved", mask(1, 1, 0, 0), mask(0, 0, 1, 1)),
		row("found", null, mask(0, 1, 0, 0)),
		row("lost", mask(0, 1, 0, 0), null),
	]);
	const names = Object.fromEntries(
		Object.entries(sheets).map(([sheet, rows]) => [sheet, rows.map(({ name }) => name)]),
	);
	assert.deepEqual(names, {
		"most-changed": ["moved", "two more", "one less", "one more"],
		"takes-more": ["two more", "one more"],
		"takes-less": ["one less"],
		"only-new-finds": ["found"],
		"only-game-finds": ["lost"],
	});
	assert.equal(
		sortChanges([row("a", mask(1, 0), mask(0, 1)), row("b", mask(1, 0), mask(0, 1))], 1)[
			"most-changed"
		].length,
		1,
	);
});

test("the marks count the shadow left, the thing lost, and pictures with hardly a wrong pixel", () => {
	const rgba = new Uint8Array(400 * 4).fill(200);
	const label = Uint8Array.from({ length: 400 }, (_, i) => (i < 100 ? 1 : 0));
	rgba.fill(0, 399 * 4); // one pixel is not there, so it cannot be lost
	const marks = createMarks();
	marks.add({ rgba, label }, label);
	assert.equal(marks.row()["nearly perfect"], "100.0%");
	marks.add(
		{ rgba, label },
		Uint8Array.from(label, (_, i) => (i >= 50 && i < 160 ? 1 : 0)),
	);
	assert.deepEqual(marks.row(), {
		examples: 2,
		"shadow left": "25.0%",
		"thing lost": "10.0%",
		"nearly perfect": "50.0%",
	});
	marks.add({ rgba, label }, null);
	assert.equal(marks.row()["shadow left"], "50.0%");
	assert.equal(kindOf({ rgba, label }), "bright");
	assert.equal(kindOf({ rgba, label: new Uint8Array(400) }), "without a shadow");
});

/** A bright box of `side` pixels with its black shadow at the lower right, or without. */
const box = (side, shadow) => {
	const w = 24;
	const rgba = new Uint8Array(w * w * 4);
	const fill = (at, color) => {
		for (let y = at; y < at + side; y++)
			for (let x = at; x < at + side; x++) rgba.set([...color, 255], (y * w + x) * 4);
	};
	if (shadow) fill(6, [0, 0, 0]);
	fill(2, [210, 160, 90]);
	return { rgba, w, h: w };
};

test("threads give each picture the answer it gets alone, in the same order", async () => {
	const pictures = [box(8, true), box(8, false), box(10, true), box(12, true), box(14, false)];
	const find = await openDoubtingFinder(IN_GAME);
	const alone = pictures.map((one) => find(one));
	const sizes = alone.map(({ mask }) => sizeOf(mask));
	assert.ok(sizes[0] && sizes[2] && sizes[3], "the shadows are found");
	assert.equal(sizes[1] + sizes[4], 0);
	assert.equal(new Set(sizes).size, 4, "the answers differ, so their order shows");
	const answers = await runNetworks([IN_GAME, IN_GAME], pictures, 2);
	assert.deepEqual(
		answers,
		alone.map((one) => [one, one]),
	);
});

test("icons on which a mistake is likely are shown once each, those that lost a part first", () => {
	const w = 9;
	const rgba = new Uint8Array(w * w * 4).fill(255);
	/** Marks these columns. */
	const columns = (...marked) =>
		Uint8Array.from({ length: w * w }, (_, i) => (marked.includes(i % w) ? 1 : 0));
	const icon = (name, more) => ({
		name,
		w,
		h: w,
		rgba,
		rules: columns(8),
		mask: columns(8),
		unsure: 0,
		...more,
	});
	const icons = [
		icon("EASY#0"),
		icon("UNSURE#0", { unsure: 9 }),
		icon("CUT#0", { mask: columns(4), unsure: 30 }),
		icon("OTHER#0", { mask: columns(6, 7, 8) }),
		icon("IBOW01#0", { unsure: 40 }),
	];
	const names = (groups) => Object.values(groups).map(({ icons }) => icons.map(({ name }) => name));
	assert.deepEqual(names(chooseHardIcons(icons)), [
		["IBOW01#0"],
		["CUT#0"],
		["UNSURE#0"],
		["OTHER#0"],
	]);
	const none = { rules: null, mask: null };
	const signs = [
		icon("SCROLL#0"),
		icon("CLOSE#0", { ...none, unsure: 5 }),
		icon("STONE#0", none),
		icon("MISSED#0", { mask: null }),
		icon("DOT#0", { ...none, w: 1, h: 1, rgba: rgba.subarray(0, 4) }),
	];
	assert.deepEqual(names(chooseSpellsAndSigns(signs)), [
		["SCROLL#0"],
		["MISSED#0"],
		["CLOSE#0"],
		["STONE#0"],
	]);
});

test("the wrong pixels of an example are shadow that is left and parts of the thing that are lost", () => {
	const rgba = new Uint8Array(5 * 4).fill(255);
	rgba.fill(0, 4 * 4); // the last pixel is not there
	const wrong = mistakesOf({ rgba, label: mask(1, 1, 0, 0, 1) }, mask(1, 0, 1, 0, 0));
	assert.deepEqual([...wrong.left], [0, 1, 0, 0, 0]);
	assert.deepEqual([...wrong.lost], [0, 0, 1, 0, 0]);
	assert.deepEqual(wrong.count, { left: 1, lost: 1, shadow: 2, thing: 2 });
	assert.equal(mistakesOf({ rgba, label: mask(1, 1, 0, 0, 1) }, null).count.left, 2);
});

test("one mixed gallery retains exact matches alongside mistakes and supports source filtering", () => {
	const rows = ["game", "local", "noto", "twitter", "fluent", "procedural"].map((source, i) => ({
		source,
		w: 2,
		h: 2,
		rgba: new Uint8Array(16).fill(255),
		label: mask(1, 0, 0, 0),
		mask: mask(i ? 1 : 0, 0, 0, 0),
	}));
	const pages = madePages(rows);
	assert.deepEqual(Object.keys(pages), ["1-made-mix"]);
	assert.match(pages["1-made-mix"], /1 missed · 0 removed/);
	assert.equal(pages["1-made-mix"].match(/Exact match/g).length, 5);
	const html = reviewPage("", rows);
	for (const { source } of rows) assert.ok(html.includes(`data-source="${source}"`));
	assert.deepEqual(realPages({ empty: { title: "", text: "", icons: [] } }), { empty: null });
});

test("a page becomes a picture, names are only text, and a picture without a page is deleted", async () => {
	const folder = await mkdtemp(join(tmpdir(), "pages-"));
	try {
		await writeFile(join(folder, "old.png"), "");
		await writeFile(join(folder, "mine.png"), "");
		const icon = { ...box(8, true), name: "<b>&" };
		const page = iconPage({
			title: "T",
			text: "",
			columns: ["a"],
			rows: [{ icon, views: [VIEWS.asItIs()] }],
		});
		assert.ok(page.includes("&#60;b&#62;&#38;"));
		assert.deepEqual(await writePages(folder, { new: page, old: null }), [join(folder, "new.png")]);
		assert.deepEqual((await readdir(folder)).sort(), ["mine.png", "new.png"]);
	} finally {
		await rm(folder, { recursive: true });
	}
});

test("in the first picture of the README the network is nearly right where the rules are wrong", async () => {
	const things = await comparedThings();
	assert.equal(things.length, 8);
	for (const { name, rgba, label, rules, network } of things) {
		const there = label.filter((_, i) => rgba[i * 4 + 3]).length;
		const shadow = sizeOf(label);
		assert.ok(shadow > 100 && there - shadow > 300, `${name} has a shadow, and more of itself`);
		assert.ok(
			network.wrong <= there * 0.01,
			`${name}: ${network.wrong} of ${there} pixels are wrong`,
		);
		assert.ok(
			rules.wrong >= 30 && rules.wrong > 5 * network.wrong,
			`${name}: the rules ${rules.wrong}`,
		);
	}
});

test("in the story's picture a shadow is hard as it is, and soft once it is taken apart from the thing", () => {
	const [side, large] = [16, 64];
	const [ink, color] = [
		[14, 8, 10],
		[210, 160, 90],
	];
	const [rgba, label] = [new Uint8Array(side * side * 4), new Uint8Array(side * side)];
	const shape = new Uint8Array(side * side);
	for (let i = 0; i < side * side; i++) {
		const [x, y] = [i % side, Math.floor(i / side)];
		const isIn = (from) => x >= from && x < from + 6 && y >= from && y < from + 6;
		shape[i] = isIn(6) ? 1 : 0;
		label[i] = isIn(6) && !isIn(3) ? 1 : 0;
		if (isIn(3) || isIn(6)) rgba.set([...(isIn(3) ? color : ink), 255], i * 4);
	}
	const page = enlargedTwoWays([{ name: "square", rgba, label, shape }], side, 64);
	const [asItIs, , apart, ...more] = [...page.matchAll(/base64,([^"]+)/g)].map(([, png]) =>
		decodePng(
			{ bytes: new Uint8Array(Buffer.from(png, "base64")) },
			{ compression: nodeCompression },
		),
	);
	assert.deepEqual([asItIs.width, apart.width, more.length], [side, large, 0]);
	const at = ({ width, pixels }, x, y) => [...pixels.slice((y * width + x) * 4).slice(0, 3)];
	assert.deepEqual(at(asItIs, 10, 10), ink);
	assert.deepEqual(at(apart, 20, 20), color, "the thing keeps its color");
	assert.deepEqual(at(apart, 1, 1), GROUND, "far from it there is only the ground");
	const row = Array.from({ length: 24 }, (_, n) => at(apart, 38 + n, 40)[0]);
	assert.ok(row[0] > ink[0] && row[0] < GROUND[0] - 40, "the new shadow lets the ground through");
	assert.ok(new Set(row).size > 8, "and ends in many small steps");
	assert.deepEqual(
		row,
		row.toSorted((a, b) => a - b),
	);
});

test("many icons are spread over pages, and their numbers go on from page to page", () => {
	const icon = { w: 2, h: 2, rgba: new Uint8Array(16).fill(255) };
	const icons = Array.from({ length: 181 }, (_, n) => ({
		icon,
		name: `<${n}>`,
		views: [VIEWS.asItIs()],
	}));
	const pages = numberedPages("page", { title: "All", text: "", icons });
	assert.deepEqual(Object.keys(pages), ["page-1", "page-2"]);
	assert.match(pages["page-1"], /page 1 of 2, icons 1 to 180/);
	assert.match(pages["page-2"], />181<\/b> &#60;180&#62;/);
	assert.deepEqual(numberedPages("page", { title: "None", text: "", icons: [] }), {});
});

test("every icon of the games is marked, and a picture that is there twice is shown once", async () => {
	const withShadow = generatedIcon(16);
	const bare = { ...withShadow, rgba: withShadow.rgba.slice() };
	for (const [i, isShadow] of withShadow.label.entries())
		if (isShadow) bare.rgba.fill(0, i * 4, i * 4 + 4);
	const named = (name, one) => ({ name, w: one.w, h: one.h, rgba: one.rgba });
	const empty = { name: "EMPTY#0", w: 4, h: 4, rgba: new Uint8Array(64) };
	const games = [
		{
			name: "Baldur's Gate",
			items: [named("A#0", withShadow), named("B#0", bare)],
			spells: [],
			signs: [empty],
		},
		{ name: "Another", items: [named("C#0", withShadow)], spells: [], signs: [] },
	];
	const marked = await markIcons(games, IN_GAME);
	assert.deepEqual(
		marked.map(({ icon, mask }) => [icon.name, !!mask]),
		[
			["A#0", true],
			["B#0", false],
			["EMPTY#0", false],
			["C#0", true],
		],
	);
	assert.equal(marked[3].sameAs.icon.name, "A#0");
	const pages = gamePages(marked, "Baldur's Gate");
	assert.deepEqual(Object.keys(pages), ["with-shadow-1", "without-shadow-1"]);
	assert.match(pages["with-shadow-1"], /A#0/);
	assert.doesNotMatch(pages["without-shadow-1"], /EMPTY/);
	assert.deepEqual(
		gamePages(marked, "Another"),
		{},
		"its only picture is on the pages of the first",
	);
	const sure = { ...marked[0] };
	assert.equal(isDoubtful(sure), false);
	assert.ok(isDoubtful({ ...sure, rules: null }), "the rules find none");
	const refused = { ...sure, mask: null, rules: null, marks: sure.marks.map(() => 1) };
	assert.ok(isDoubtful(refused), "a large shadow that the check did not believe");
	assert.ok(!isDoubtful({ ...refused, marks: sure.marks.map((_, i) => (i === 0 ? 1 : 0)) }));
	const inDoubt = gamePages([{ ...marked[0], mask: null }], "Baldur's Gate");
	assert.deepEqual(Object.keys(inDoubt), ["in-doubt-1"]);
	assert.match(inDoubt["in-doubt-1"], /network: not sure enough, rules: shadow/);
	const lines = iconTable(marked).trim().split("\n");
	assert.equal(lines.length, 5);
	assert.match(lines[3], /"empty picture"/);
	assert.match(lines[4], /"Another","item","C#0".*"Baldur's Gate: A#0"$/);
	assert.equal(folderOf("Baldur's Gate II"), "baldurs-gate-ii");
});

test("a picture that is written as PNG is read again as it was", async () => {
	const rgba = Uint8Array.from({ length: 5 * 3 * 4 }, (_, i) =>
		i % 4 === 3 ? 255 : (i * 37) % 256,
	);
	const read = decodePng(
		{ bytes: new Uint8Array(encodePng(rgba, 5, 3)) },
		{ compression: nodeCompression },
	);
	assert.deepEqual([read.width, read.height], [5, 3]);
	assert.deepEqual([...read.pixels], [...rgba]);
});

test("the summary uses the full mix and keeps the ordinary benchmark separate", () => {
	const marks = (examples, value) => ({
		row: () => ({
			examples,
			"shadow left": value,
			"thing lost": "0.2%",
			"nearly perfect": "98.0%",
		}),
	});
	const page = marksPage(
		new Map([
			["all, new", marks(600, "1.2%")],
			["mix, new", marks(1000, "3.2%")],
			["noto, new", marks(100, "9.9%")],
		]),
		["new"],
	);
	assert.match(page, /Candidate network on the training mix · 1000 examples/);
	assert.match(page, /<strong>3.2%<\/strong>/);
	assert.match(page, /Google Noto Emoji.*100 examples.*9.9%/);
});
