// SPDX-License-Identifier: GPL-2.0-or-later
// How shadow finders are measured and compared (docs/engine/mechanics/presentation/rendering.md § The shadow finder).
import assert from "node:assert/strict";
import test from "node:test";
import { openDoubtingFinder } from "../../tools/open-finder.mjs";
import { difference, sizeOf, sortChanges } from "../reports/changes.js";
import { chooseHardIcons, chooseSpellsAndSigns } from "../reports/hard-icons.js";
import { createMarks, kindOf } from "../reports/marks.js";
import { runNetworks } from "../reports/run-networks.js";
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
	const names = (groups) => Object.values(groups).map((group) => group.map(({ name }) => name));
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
