// The training set of the shadow finder (packages/shadow-finder-training/docs/how-it-learns.md).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { newOnes } from "../examples/collect-icons.js";
import { drawKind, SCRIPTS } from "../examples/draw-kind.js";
import { drawAnyModel, drawModel, MODELS } from "../examples/draw-models.js";
import { drawOpenwork, OPENWORK } from "../examples/draw-openwork.js";
import { drawThing, THINGS } from "../examples/draw-thing.js";
import { drawThreads, THREADS } from "../examples/draw-threads.js";
import { heldObjects, objects, pixelArt } from "../examples/emoji.js";
import { KNOWN, shadowByMove } from "../examples/known-shadows.js";
import { createExamples } from "../examples/make-example.js";
import { createRandom } from "../examples/random.js";
import { recolorIcon, tiltIcon } from "../examples/recolor-icon.js";

const SIDE = 40;
/** A bright square whose own shadow the rules have marked, in the color `red`. */
const icon = (name, red, light = 200) => {
	const [w, h] = [12, 12];
	const rgba = new Uint8Array(w * h * 4);
	const mask = new Uint8Array(w * h);
	for (let i = 0; i < w * h; i++) {
		const shadow = i % w > 9;
		mask[i] = shadow ? 1 : 0;
		rgba.set(shadow ? [0, 0, 0, 255] : [red, light, light, 255], i * 4);
	}
	return { name, w, h, rgba, mask };
};
const icons = Array.from({ length: 40 }, (_, i) => [
	icon(`ITEM${i}#0`, 100 + i),
	icon(`ITEM${i}#1`, 200 - i),
]).flat();

test("all pictures of an item, and those that look the same, are either learned from or kept for the test", () => {
	const same = { ...icon("OTHER#0", 100), name: "OTHER#0" };
	const dark = icon("DARK#0", 10, 10);
	const { toLearn, toTest } = createExamples([...icons, same, dark]);
	const names = (list) => new Set(list.map(({ name }) => name.split("#")[0]));
	assert.equal(toLearn.length + toTest.length, 81, "the dark one is not used");
	assert.ok(toTest.length >= 8);
	for (const name of names(toTest)) assert.ok(!names(toLearn).has(name), name);
	assert.equal(names(toTest).has("ITEM0"), names(toTest).has("OTHER"));
});

test("the same number gives the same example, and its answer is what was painted below the thing", () => {
	const { toLearn, example } = createExamples(icons, { side: SIDE });
	let shadows = 0;
	for (let number = 0; number < 100; number++) {
		const { rgba, label } = example(toLearn, number, "recolored");
		assert.deepEqual(example(toLearn, number, "recolored"), { rgba, label });
		const first = label.indexOf(1);
		if (first < 0) continue;
		shadows++;
		const there = (i) => rgba[i * 4 + 3] === 255;
		let thing = 0;
		for (let i = 0; i < label.length; i++) {
			if (label[i]) assert.ok(there(i), "it can be seen");
			else if (there(i)) thing++;
		}
		assert.ok(thing >= 120, `the thing is whole: ${thing}`); // 10 x 12 without its old shadow
	}
	assert.ok(shadows > 60 && shadows < 95, `one in five has none: ${shadows}`);
});

test("some examples are pictures as they are: a stone without a shadow, a bright icon with the one the rules found", () => {
	const stone = icon("STONE", 7, 9);
	const { toLearn, example } = createExamples(icons, {
		plain: [{ ...stone, mask: null }],
		side: SIDE,
	});
	let [stones, real] = [0, 0];
	for (let number = 0; number < 200; number++) {
		const { rgba, label } = example(toLearn, number);
		const size = label.reduce((a, b) => a + b);
		const count = rgba.reduce((sum, v, i) => sum + (i % 4 === 3 && v ? 1 : 0), 0);
		const isStone = rgba.some((v, i) => i % 4 === 0 && v === 7 && rgba[i + 1] === 9);
		if (isStone && count === 144) {
			assert.equal(size, 0);
			stones++;
		} else if (count === 144 && size === 24) real++;
	}
	assert.ok(stones > 10 && stones < 45, `${stones}`);
	assert.ok(real > 10 && real < 60, `${real}`);
});

test("a thing that the rules cut in two is not taught", () => {
	const halberd = icon("HALBERD#0", 220);
	for (let i = 0; i < 144; i++) halberd.mask[i] = i % 12 === 5 ? 1 : 0;
	const { toLearn, toTest } = createExamples([...icons, halberd]);
	assert.equal(toLearn.length + toTest.length, 80);
});

test("another game adds only things the first does not have, and the test stays as it was", () => {
	const square = icon("OTHER/SQUARE#0", 103); // as ITEM3, by three of 255 redder than ITEM0
	const wide = { ...icon("OTHER/WIDE#0", 100), w: 24, h: 6 };
	const green = icon("OTHER/GREEN#0", 10);
	const again = { ...green, name: "OTHER/AGAIN#0" };
	const names = newOnes([square, wide, green, again], icons).map(({ name }) => name);
	assert.deepEqual(names, ["OTHER/WIDE#0", "OTHER/GREEN#0"], "a copy, and one that is there twice");
	const more = Array.from({ length: 20 }, (_, i) => ({
		...icon(`OTHER/${i}#0`, i),
		onlyToLearn: true,
	}));
	const [first, both] = [icons, [...icons, ...more]].map((list) => createExamples(list));
	assert.deepEqual(both.toTest, first.toTest);
	assert.equal(both.toLearn.length, first.toLearn.length + 20);
	const one = first.example(first.toTest, 5, "recolored");
	assert.deepEqual(both.example(both.toTest, 5, "recolored"), one);
});

test("one example in five is a thing the script draws, or none", () => {
	const side = 72;
	const share = (drawn) => {
		const { toLearn, example } = createExamples(icons, { drawn });
		let count = 0;
		for (let number = 0; number < 400; number++) {
			const { rgba, label } = example(toLearn, number);
			const there = label.reduce((sum, v, i) => sum + (!v && rgba[i * 4 + 3] ? 1 : 0), 0);
			if (there !== 120 && there !== 144) count++; // the squares are of that size
		}
		return count / 400;
	};
	const { example } = createExamples(icons);
	for (let number = 0; number < 60; number++) {
		const { rgba, label } = example([], number, "drawn");
		const count = rgba.reduce((sum, v, i) => sum + (i % 4 === 3 && v ? 1 : 0), 0);
		assert.ok(count > 20, `${number}: ${count}`);
		assert.deepEqual(example([], number, "drawn"), { rgba, label });
	}
	assert.ok(share(0.2) - share(0) > 0.12 && share(0.2) - share(0) < 0.28);
});

test("one example in seven is a thing on a thread or one with openings; its shadow is at the lower right even beside a bright stone", () => {
	const [some, none] = [{}, { threads: 0, openwork: 0 }].map((given) =>
		createExamples(icons, given),
	);
	const isOther = (n) => {
		const other = none.example(none.toLearn, n).rgba;
		return some.example(some.toLearn, n).rgba.some((v, i) => v !== other[i]);
	};
	const count = Array.from({ length: 1200 }, (_, n) => n).filter(isOther).length;
	assert.ok(count > 130 && count < 210, `${count} of 1200`);
	const { example } = createExamples([]);
	for (const kind of ["threads", "openwork"])
		for (let number = 0; number < 300; number++) {
			const { rgba, label } = example([], number, kind);
			assert.deepEqual(example([], number, kind), { rgba, label });
			const isThing = (i) => rgba[i * 4 + 3] > 0 && !label[i];
			const count = label.filter((_, i) => isThing(i)).length;
			assert.ok(count > 20, `${kind} ${number}: ${count}`);
			// each pixel of the shadow has one of the thing at its upper left, as far away as the shadow falls
			const isBelow = ([dx, dy]) =>
				label.every((v, i) => !v || (i % 72 >= dx && i >= dy * 72 && isThing(i - dy * 72 - dx)));
			const ways = Array.from({ length: 13 * 13 }, (_, n) => [n % 13, Math.floor(n / 13)]);
			assert.ok(ways.some(isBelow), `${kind} ${number}`);
		}
});

test("some shadows fall to the left, but never in the pictures of the test", () => {
	const { toLearn, example } = createExamples(icons);
	/** How far the middle of the shadow is to the right of the middle of the thing. */
	const aside = ({ rgba, label }) => {
		const sums = [0, 0, 0, 0];
		for (let i = 0; i < label.length; i++) {
			if (!rgba[i * 4 + 3]) continue;
			sums[label[i] * 2] += i % 72;
			sums[label[i] * 2 + 1]++;
		}
		return sums[3] ? sums[2] / sums[3] - sums[0] / sums[1] : null;
	};
	const count = (only) =>
		Array.from({ length: 300 }, (_, n) => aside(example(toLearn, n, only))).filter(
			(far) => far !== null && far < -1,
		).length;
	assert.equal(count("recolored"), 0);
	assert.ok(count("left") > 200, `${count("left")}`);
	const some = count("mixed");
	assert.ok(some > 4 && some < 40, `${some}`);
});

test("shadows to learn from have the colors of the games: less than half pure black, and always darker than the thing", () => {
	const { toLearn, example } = createExamples(icons, {
		drawn: 0,
		threads: 0,
		openwork: 0,
		models: 0,
	});
	const lights = (kind) => {
		const all = [];
		for (let number = 0; number < 1000; number++) {
			const { rgba, label } = example(toLearn, number, kind);
			const lightOf = (i) => rgba[i * 4] + rgba[i * 4 + 1] + rgba[i * 4 + 2];
			const [shadow, thing] = [1, 0].map((which) =>
				[...label.keys()].filter((i) => rgba[i * 4 + 3] && label[i] === which).map(lightOf),
			);
			if (!shadow.length || shadow.length === 24) continue; // none, or an icon as it is
			// the middle one: the rim may be lighter
			const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1] / 3;
			all.push(middle(shadow));
			if (kind === "mixed" && middle(thing) > 40)
				assert.ok(middle(shadow) < middle(thing), `${number}`);
		}
		return (from, to) => all.filter((v) => v >= from && v < to).length / all.length;
	};
	const [taught, tested] = [lights("mixed"), lights("recolored")];
	assert.ok(taught(0, 0.1) > 0.3 && taught(0, 0.1) < 0.5, `pure black: ${taught(0, 0.1)}`);
	assert.ok(taught(0.1, 15) > 0.35, `nearly black: ${taught(0.1, 15)}`);
	assert.ok(taught(15, 60) > 0.03, `lighter: ${taught(15, 60)}`);
	assert.ok(tested(0, 0.1) > 0.55, `the test is as it was: ${tested(0, 0.1)}`);
});

test("the shadows of drawn things fall to all sides, but those of dark things only where the game has them", () => {
	const { example } = createExamples([]);
	const sides = { light: [0, 0], dark: [0, 0] };
	for (let number = 0; number < 600; number++) {
		const { rgba, label } = example([], number, "drawn");
		const sums = [0, 0].map(() => ({ across: 0, count: 0, light: 0 }));
		for (let i = 0; i < label.length; i++) {
			if (!rgba[i * 4 + 3]) continue;
			const one = sums[label[i]];
			one.across += i % 72;
			one.light += (rgba[i * 4] + rgba[i * 4 + 1] + rgba[i * 4 + 2]) / 3;
			one.count++;
		}
		const [thing, shadow] = sums;
		if (!shadow.count) continue;
		const light = thing.light / thing.count;
		if (light > 60) assert.ok(shadow.light / shadow.count < light * 0.8, `${number}: darker`);
		const isLeft = shadow.across / shadow.count < thing.across / thing.count - 3;
		sides[light > 50 ? "light" : "dark"][isLeft ? 1 : 0]++;
	}
	assert.ok(sides.light[1] > 30, `${sides.light}`);
	assert.ok(sides.dark[1] < sides.dark[0] / 10, `${sides.dark}`); // what is seen of it may still lie to the left
});

test("each script can draw every kind it has, and always the same for a number", () => {
	const random = createRandom();
	for (const [draw, kinds] of [
		[drawAnyModel, MODELS],
		[drawThing, THINGS],
		[drawThreads, THREADS],
		[drawOpenwork, OPENWORK],
	])
		for (const kind of kinds) {
			const one = (number, only) => {
				const rgba = new Uint8Array(72 * 72 * 4);
				random.start(number);
				draw(rgba, 72, random, only);
				return rgba;
			};
			const looks = Array.from({ length: 12 }, (_, number) => one(number, kind));
			assert.deepEqual(one(3, kind), looks[3], kind);
			assert.equal(new Set(looks.map((rgba) => rgba.join())).size, 12, `${kind}: all differ`);
			for (const rgba of looks)
				assert.ok(rgba.filter((v, i) => i % 4 === 3 && v).length > 20, `${kind} can be seen`);
		}
});

test("models are of many sizes and colors, some nearly black, and without chance always alike", () => {
	const { example } = createExamples([]);
	const [sizes, lights] = [[], []];
	for (let number = 0; number < 300; number++) {
		const { rgba, label } = example([], number, "models");
		let [size, light] = [0, 0];
		for (let i = 0; i < label.length; i++) {
			if (!rgba[i * 4 + 3] || label[i]) continue;
			size++;
			light += (rgba[i * 4] + rgba[i * 4 + 1] + rgba[i * 4 + 2]) / 3;
		}
		assert.ok(size > 40, `${number}: ${size}`);
		sizes.push(size);
		lights.push(light / size);
	}
	assert.ok(Math.max(...sizes) > 5 * Math.min(...sizes));
	const dark = lights.filter((light) => light < 30).length;
	assert.ok(dark > 30 && dark < 200, `${dark} are nearly black`);
	assert.ok(lights.filter((light) => light > 90).length > 40);
	const random = createRandom();
	const plain = (number) => {
		const rgba = new Uint8Array(72 * 72 * 4);
		random.start(number);
		drawModel(rgba, 72, "harp", random);
		return rgba.filter((_, i) => i % 4 === 3);
	};
	assert.deepEqual(plain(1), plain(2), "one shape");
});

test("a shadow is told by how far the thing was moved, also between strings that are a pixel wide", () => {
	const [w, h, ink] = [30, 20, [4, 0, 8]];
	const isThing = (x, y) => y > 1 && y < 14 && x > 1 && x < 20 && (x % 4 === 2 || y === 2);
	const rgba = new Uint8Array(w * h * 4);
	const right = new Uint8Array(w * h);
	for (let i = 0; i < w * h; i++) {
		const [x, y] = [i % w, Math.floor(i / w)];
		if (isThing(x, y)) rgba.set([150, 150, 160, 255], i * 4);
		else if (isThing(x - 5, y - 3)) {
			rgba.set([...ink, 255], i * 4);
			right[i] = 1;
		}
	}
	assert.deepEqual(shadowByMove({ w, h, rgba }, [5, 3]), right);
	assert.notDeepEqual(shadowByMove({ w, h, rgba }, [4, 3]), right);
});

test("it learns from real icons only, or from generated ones only, when asked to", () => {
	const plain = [{ ...icons[0], mask: null }];
	const numbers = Array.from({ length: 200 }, (_, n) => n);
	const real = createExamples(icons, { plain, only: "real" });
	const byHand = createExamples(icons, { plain, drawn: 0, threads: 0, openwork: 0, models: 0 });
	for (const n of numbers)
		assert.deepEqual(real.example(real.toLearn, n), byHand.example(byHand.toLearn, n));
	// without a single icon of a game: anything taken from one would fail
	const generated = createExamples([], { only: "generated" });
	const labels = numbers.map((n) => generated.example([], n).label);
	const withShadow = labels.filter((label) => label.includes(1)).length;
	assert.ok(withShadow > 130 && withShadow < 190, `${withShadow} of 200 have a shadow`);
	// the test asks each kind as before
	const both = createExamples(icons);
	for (const { example } of [real, generated])
		assert.deepEqual(example([], 5, "models"), both.example([], 5, "models"));
});

test("any kind that a script draws gets a shadow when it needs one, below the same thing", () => {
	for (const script of SCRIPTS)
		for (const [number, kind] of script.kinds.entries()) {
			const { rgba, label } = drawKind(script, kind, number, true);
			assert.ok(label.includes(1), kind);
			const usual = drawKind(script, kind, number);
			for (let i = 0; i < label.length; i++)
				if (!label[i]) assert.equal(rgba[i * 4 + 3], usual.label[i] ? 0 : usual.rgba[i * 4 + 3]);
		}
});

test("an icon whose shadow the rules miss is not learned from, and the test keeps its icons", () => {
	const { toLearn, toTest } = createExamples(icons);
	const wrong = toLearn[3].name;
	const now = createExamples(icons.map((one) => ({ ...one, isWrong: one.name === wrong })));
	const names = (list) => list.map(({ name }) => name);
	assert.deepEqual(names(now.toTest), names(toTest));
	assert.deepEqual(
		names(now.toLearn),
		names(toLearn).filter((name) => name !== wrong),
	);
});

test("an icon with a known answer is learned from even when it is dark, and never when the test has it", () => {
	const known = new Uint8Array(144).fill(1, 0, 30);
	const dark = { ...icon("DARK#0", 10, 10), known };
	const { toTest } = createExamples(icons);
	const [tested] = toTest;
	const all = [...icons.map((one) => (one === tested ? { ...one, known } : one)), dark];
	const { toLearn, ...more } = createExamples(all);
	assert.deepEqual(
		more.toTest.map(({ name }) => name),
		toTest.map(({ name }) => name),
	);
	const mine = toLearn.filter(({ isKnown }) => isKnown);
	assert.deepEqual(
		mine.map(({ name, mask }) => [name, mask]),
		[["DARK#0", known]],
	);
	assert.ok(Object.keys(KNOWN).length >= 12);
	for (const [name, [dx, dy]] of Object.entries(KNOWN))
		assert.ok(/#\d$/.test(name) && Math.abs(dx) <= 14 && dy >= 0 && dy <= 14, name);
});

test("pixel emoji have solid edges and room in the palette for randomized shadows", () => {
	const rgba = new Uint8ClampedArray(1024 * 4);
	for (let i = 0; i < 1024; i++) rgba.set([i % 256, i >> 2, i % 129, i ? 128 : 127], 4 * i);
	pixelArt(rgba);
	assert.deepEqual([...rgba.slice(0, 4)], [0, 0, 0, 0]);
	assert.ok(new Set(new Uint32Array(rgba.buffer)).size <= 193);
	assert.ok(rgba.every((c, i) => i % 4 !== 3 || i === 3 || c === 255));
});

test("emoji replace two-thirds of generated examples without changing validation or real-only input", () => {
	const glyphs = [icon("symbol", 180)];
	for (const only of ["generated", "real", undefined]) {
		const options = { only, fineTune: true };
		const before = createExamples(icons, options);
		const after = createExamples(icons, { ...options, glyphs });
		for (const kind of ["drawn", "threads", "openwork", "models", "left", "recolored"])
			assert.deepEqual(
				after.example(after.toTest, 42, kind),
				before.example(before.toTest, 42, kind),
			);
		let changed = 0;
		for (let i = 0; i < 400; i++) {
			const a = before.example(before.toLearn, i);
			const b = after.example(after.toLearn, i);
			if (!Buffer.from(a.rgba).equals(b.rgba)) changed++;
		}
		const expected = only === "generated" ? (400 * 2) / 3 : only === "real" ? 0 : 400 / 3;
		assert.ok(expected ? Math.abs(changed - expected) < 23 : changed === 0, `${only}: ${changed}`);
	}
});

test("emoji palette changes preserve the source, flat colors and dark detail", () => {
	const row = [240, 10, 10, 255, 90, 10, 10, 255, 240, 10, 10, 255];
	const glyph = { w: 3, h: 3, rgba: Uint8Array.from([...row, ...row, ...row]) };
	const source = glyph.rgba.slice();
	for (const shifted of [false, true]) {
		const rng = createRandom();
		for (let seed = 0; seed < 20; seed++) {
			rng.start(seed);
			const out = new Uint8Array(3 * 3 * 4);
			recolorIcon(out, 3, glyph, rng, { exposure: -0.75, shifted });
			assert.deepEqual(out.slice(0, 4), out.slice(8, 12));
			if (!shifted) assert.ok(out[0] < 240 && out[0] - out[4] > 100);
			else assert.ok(Math.max(out[1], out[2]) > out[0]);
		}
	}
	assert.deepEqual(glyph.rgba, source);
});

test("emoji saturation varies at fixed pixel brightness and coverage", () => {
	const glyph = icon("symbol", 240, 0);
	const vivid = createExamples(icons, { glyphs: [glyph], augmentReal: true, fineTune: true });
	const levels = new Set();
	for (let seed = 0; seed < 80; seed++) {
		const random = createRandom();
		random.start(seed);
		const options = { exposure: random.between(-0.75, 0.35), shifted: random.chance(0.25) };
		const render = (saturation) => {
			random.start(seed);
			const rgba = new Uint8Array(12 * 12 * 4);
			recolorIcon(rgba, 12, glyph, random, { ...options, saturation });
			return rgba;
		};
		const before = render(1);
		const after = render([0.3, 0.45, 0.6, 0.8][seed % 4]);
		for (let i = 0; i < before.length; i += 4) {
			assert.equal(
				after[i] + after[i + 1] + after[i + 2],
				before[i] + before[i + 1] + before[i + 2],
			);
			assert.equal(after[i + 3], before[i + 3]);
		}
		const { rgba, label } = vivid.example(vivid.toLearn, seed, "emoji");
		const i = label.findIndex((shadow, j) => !shadow && rgba[j * 4 + 3]) * 4;
		const rgb = rgba.slice(i, i + 3);
		const ratio = (Math.max(...rgb) - Math.min(...rgb)) / (rgb[0] + rgb[1] + rgb[2]);
		levels.add(Math.round(ratio * 20));
	}
	assert.deepEqual(levels, new Set([6, 9, 12, 16]));
});

test("dimming ignores transparent and shadow pixels and keeps naturally dark ink intact", () => {
	const rgba = Uint8Array.from([
		0, 0, 0, 255, 40, 50, 60, 255, 255, 255, 255, 0, 255, 255, 255, 255,
	]);
	const glyph = { w: 4, h: 1, rgba, mask: [0, 0, 0, 1] };
	const out = new Uint8Array(64);
	const random = createRandom();
	random.start(42);
	recolorIcon(out, 4, glyph, random, { exposure: -0.75, shifted: false });
	assert.deepEqual([...out].sort((a, b) => a - b).slice(-6), [0, 40, 50, 60, 255, 255]);
});

test("production emoji keep midtones and the fixed benchmark retains its own lighting", () => {
	const glyphs = [icon("symbol", 160, 160)];
	const base = createExamples(icons, { fineTune: true });
	const mix = createExamples(icons, { fineTune: true, augmentReal: true, glyphs });
	for (const kind of ["threads", "openwork", "models", "recolored", "left"])
		for (let seed = 0; seed < 12; seed++)
			assert.deepEqual(mix.example(mix.toTest, seed, kind), base.example(base.toTest, seed, kind));
	let low = 255,
		high = 0;
	for (let seed = 0; seed < 100; seed++) {
		const { rgba, label } = mix.example(mix.toLearn, seed, "emoji");
		for (let i = 0; i < label.length; i++) {
			if (label[i] || !rgba[i * 4 + 3]) continue;
			low = Math.min(low, rgba[i * 4]);
			high = Math.max(high, rgba[i * 4]);
		}
	}
	assert.ok(low >= 85 && low < 140 && high > 170, `midtones ${low} to ${high}`);
});

test("measurement reserves eighty emoji that training never draws", () => {
	const train = objects.split(" ");
	const held = heldObjects.split(" ");
	assert.equal(train.length, 500);
	assert.equal(held.length, 80);
	assert.equal(new Set([...train, ...held]).size, 580);
});

test("emoji tilt stays inside the patch, scales the palette and keeps binary alpha", () => {
	const glyph = { w: 58, h: 58, rgba: new Uint8ClampedArray(58 * 58 * 4) };
	for (let y = 0; y < 58; y++)
		for (let x = 0; x < 58; x++) glyph.rgba.set([100, 200, 240, 255], (y * 58 + x) * 4);
	for (const angle of [-15, 15]) {
		const { w, h, rgba } = tiltIcon(glyph, angle, 1.25, 72);
		assert.ok(w > 58 && w <= 72 && h === w);
		assert.equal(rgba[3], 0);
		assert.deepEqual(
			[...rgba.slice((36 * w + 36) * 4, (36 * w + 36) * 4 + 4)],
			[125, 250, 255, 255],
		);
		assert.ok(rgba.every((c, i) => i % 4 !== 3 || c === 0 || c === 255));
	}
	assert.deepEqual([...tiltIcon(glyph, 0, 0.75, 72).rgba.slice(0, 4)], [75, 150, 180, 255]);
});

test("randomized emoji retain consistent labels across shifts, tints and shadow-free examples", () => {
	const glyphs = [{ w: 12, h: 12, rgba: new Uint8Array(12 * 12 * 4).fill(255) }];
	const { example } = createExamples([], { glyphs, only: "generated", fineTune: true });
	const inks = new Set();
	const offsets = new Set();
	let bare = 0;
	for (let i = 0; i < 80; i++) {
		const one = example([], i, "emoji");
		const { rgba, label } = one;
		if (!i) assert.deepEqual(example([], i, "emoji"), one);
		const first = label.indexOf(1);
		if (first < 0) {
			bare++;
			continue;
		}
		inks.add(rgba.slice(first * 4, first * 4 + 3).join());
		const object = label.findIndex((v, j) => !v && rgba[4 * j + 3] === 255);
		offsets.add(first - object);
		for (let j = 0; j < label.length; j++) if (label[j]) assert.equal(rgba[j * 4 + 3], 255);
	}
	assert.ok(bare > 0 && bare < 80);
	assert.ok(inks.size > 5 && offsets.size > 5);
});

test("items with no mask keep the same emoji share when falling back to drawings", () => {
	const plain = icons.map((one) => ({ ...one, mask: null }));
	const before = createExamples(plain, { fineTune: true });
	const after = createExamples(plain, { fineTune: true, glyphs: [icon("symbol", 180)] });
	const rng = createRandom();
	let changed = 0,
		total = 0;
	for (let seed = 0; seed < 800; seed++) {
		rng.start(seed);
		const choice = rng.next();
		if (choice <= 0.875) continue;
		const a = before.example(before.toLearn, seed);
		const b = after.example(after.toLearn, seed);
		if (!Buffer.from(a.rgba).equals(b.rgba)) changed++;
		total++;
	}
	assert.ok(total > 60 && changed / total > 0.5 && changed / total < 0.8);
});

test("tilted game items fit the patch and leave their old shadow behind", () => {
	const source = icon("test", 100);
	for (const angle of [-15, 0, 15]) {
		const { rgba, w, h } = tiltIcon(source, angle, 1, 10);
		assert.ok(w <= 10 && h <= 10);
		let kept = 0;
		for (let i = 0; i < rgba.length; i += 4)
			if (rgba[i + 3]) {
				assert.equal(rgba[i], 100);
				kept++;
			}
		assert.ok(kept > 30);
	}
	assert.equal(
		source.mask.reduce((sum, v) => sum + v, 0),
		24,
	);
});

test("the report samples all six training sources without changing fixed validation", () => {
	const plain = [{ ...icon("sign", 80, 160), mask: null }];
	const options = {
		plain,
		glyphs: [icon("local", 180)],
		noto: [icon("noto", 130)],
		twitter: [icon("twitter", 115)],
		fluent: [icon("fluent", 90)],
		fineTune: true,
	};
	const before = createExamples(icons, options);
	const mixed = createExamples(icons, { ...options, augmentReal: true });
	const counts = (entries) =>
		Object.fromEntries(
			Object.entries(Object.groupBy(entries, (one) => one.source)).map(([key, rows]) => [
				key,
				rows.length,
			]),
		);
	const batch = mixed.hundred(mixed.toLearn, 200);
	assert.deepEqual(counts(batch), {
		game: 50,
		local: 10,
		noto: 10,
		twitter: 10,
		fluent: 10,
		procedural: 10,
	});
	assert.deepEqual(mixed.hundred(mixed.toLearn, 200), batch);
	assert.notDeepEqual(
		mixed.hundred(mixed.toTest, 400).map((x) => x.source),
		batch.map((x) => x.source),
	);
	for (const kind of ["plain", "drawn", "recolored", "openwork", "threads", "left", "models"]) {
		const pool = kind === "plain" ? plain : mixed.toTest;
		assert.deepEqual(mixed.example(pool, 9, kind), before.example(pool, 9, kind));
	}
});

test("production selects the intended artwork in each ten percent interval and preserves clean negatives", () => {
	const plain = [{ ...icon("sign", 80, 160), mask: null }];
	const pools = {
		glyphs: [icon("apple", 180)],
		noto: [icon("noto", 130)],
		twitter: [icon("twitter", 95)],
		fluent: [icon("fluent", 225)],
	};
	const opts = { plain, ...pools, fineTune: true, augmentReal: true };
	const mixed = createExamples(icons, opts);
	const rng = createRandom();
	let clean = 0,
		cast = 0,
		cutouts = 0;
	const names = Object.keys(pools);
	const swaps = names.map((name) =>
		createExamples([], { ...opts, [name]: [icon("replacement", 35)] }),
	);
	const changes = [0, 0, 0, 0];
	for (let n = 0; n < 800; n++) {
		rng.start(n);
		const source = rng.whole(0, 99);
		const at = rng.next() * 4;
		const { rgba, label } = mixed.example(mixed.toLearn, n);
		if (source >= 50) {
			if (source >= 90) continue;
			const index = Math.floor((source - 50) / 10);
			if (!Buffer.from(rgba).equals(swaps[index].example([], n).rgba)) changes[index]++;
			continue;
		}
		if (at >= 2 && at < 3) {
			const colors = new Set();
			for (let i = 0; i < label.length; i++)
				if (!label[i] && rgba[4 * i + 3]) colors.add(rgba[4 * i + 1]);
			assert.equal(colors.size, 1);
			assert.ok([...colors][0] >= 170);
			cutouts++;
		} else if (at >= 0.5 && at < 1) {
			assert.equal(label.includes(1), false);
			clean++;
		} else if (at < 0.5 && label.includes(1)) cast++;
	}
	assert.ok(clean > 15 && cast > 15 && cutouts > 15);
	assert.ok(
		changes.every((n) => n > 40),
		changes.join(","),
	);
});

test("Twemoji and Fluent have SVGs for every training and held-out symbol", async (t) => {
	const { existsSync } = await import("node:fs");
	if (!existsSync(new URL("../node_modules/@iconify-json/twemoji", import.meta.url)))
		return t.skip("install the training dependencies for the artwork test");
	const { emojiArt } = await import("../learning/emoji-art.js");
	for (const held of [false, true]) {
		const { twitter, fluent } = await emojiArt(held);
		for (const pool of [twitter, fluent]) {
			assert.equal(pool.length, held ? 80 : 500);
			assert.ok(
				pool.every(
					(svg) => svg.startsWith("<svg ") && svg.includes("viewBox=") && svg.length > 140,
				),
			);
		}
		assert.ok(twitter.every((svg, i) => svg !== fluent[i]));
	}
});

test("the bundled trainer can still select named objects after function renaming", async () => {
	const { build } = await import("esbuild");
	const { outputFiles } = await build({
		stdin: {
			contents:
				'export { OPENWORK, drawOpenwork } from "./draw-openwork.js"; export { THREADS, drawThreads } from "./draw-threads.js";',
			resolveDir: fileURLToPath(new URL("../examples/", import.meta.url)),
		},
		bundle: true,
		format: "esm",
		minifyIdentifiers: true,
		write: false,
	});
	const bundled = await import(
		`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
	);
	assert.deepEqual(bundled.OPENWORK, OPENWORK);
	assert.deepEqual(bundled.THREADS, THREADS);
	for (const [draw, kind] of [
		[bundled.drawOpenwork, "lyre"],
		[bundled.drawThreads, "strungBow"],
	]) {
		const rgba = new Uint8Array(72 * 72 * 4);
		draw(rgba, 72, createRandom(), kind);
		assert.ok(rgba.some(Boolean));
	}
});
