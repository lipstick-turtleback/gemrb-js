// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { mountPreviews, pictureInView } from "./previews.js";

function fakeStrip(count) {
	const element = (props = {}) => Object.assign(new EventTarget(), props);
	const strip = element({ scrollLeft: 0, clientWidth: 600, children: [] });
	for (let i = 0; i < count; i++) {
		const item = {
			dataset: { game: i < 2 ? "First" : "Second" },
			querySelector: () => ({ src: `${i}.webp` }),
			remove: () => strip.children.splice(strip.children.indexOf(item), 1),
		};
		strip.children.push(item);
	}
	strip.scrollTo = ({ left }) => {
		strip.scrollLeft = left;
		strip.dispatchEvent(new Event("scroll"));
	};
	return {
		previews: element({ hidden: false }),
		"previews-strip": strip,
		"previews-count": element({ textContent: "" }),
		"previews-back": element(),
		"previews-next": element(),
		"previews-games": {
			scrollTo() {},
			children: ["First", "Second"].map((textContent) => element({ textContent })),
		},
		mood: { children: [0, 1].map(() => ({ style: {}, dataset: {} })) },
	};
}

test("the buttons go round the pictures, and the count follows a swipe", (t) => {
	const page = fakeStrip(3);
	const before = globalThis.document;
	t.after(() => {
		globalThis.document = before;
	});
	globalThis.document = { getElementById: (id) => page[id] };
	mountPreviews();
	const count = () => page["previews-count"].textContent;
	const press = (id) => page[id].dispatchEvent(new Event("click"));
	assert.equal(count(), "1 / 3");
	press("previews-back");
	assert.equal(count(), "3 / 3", "before the first comes the last");
	press("previews-next");
	assert.equal(count(), "1 / 3");
	page["previews-strip"].scrollTo({ left: 640 });
	assert.equal(count(), "2 / 3");

	const [first, second] = page["previews-games"].children;
	const marked = () => [first.ariaPressed, second.ariaPressed];
	const mood = () => page.mood.children.find(({ dataset }) => dataset.shown === "true");
	assert.deepEqual(marked(), ["true", "false"]);
	second.dispatchEvent(new Event("click"));
	assert.equal(count(), "3 / 3", "a game's name goes to its first picture");
	assert.deepEqual(marked(), ["false", "true"]);
	assert.equal(mood().style.backgroundImage, 'url("2.webp")', "the picture in view sets the mood");
	first.dispatchEvent(new Event("click"));
	assert.equal(mood().style.backgroundImage, 'url("0.webp")');
	page["previews-strip"].scrollTo({ left: 640 });

	const fail = () => {
		const [item] = page["previews-strip"].children;
		const event = new Event("error");
		Object.defineProperty(event, "target", { value: { src: "x.webp", closest: () => item } });
		page["previews-strip"].dispatchEvent(event);
	};
	fail();
	assert.equal(count(), "2 / 2", "a picture that did not load leaves no gap");
	fail();
	assert.equal(page.previews.hidden, false);
	fail();
	assert.equal(page.previews.hidden, true, "nothing to show");
	assert.equal(pictureInView({ scrollLeft: 0, clientWidth: 0 }), 0, "a hidden strip");
});

test("each game with a name to press has pictures, side by side", () => {
	const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
	const [, names] = html.match(/id="previews-games"[^>]*>([\s\S]*?)<\/fieldset>/);
	const buttons = [...names.matchAll(/<button type="button">([^<]+)</g)].map((m) => m[1]);
	const games = [...html.matchAll(/<li data-game="([^"]+)"/g)].map((m) => m[1]);
	assert.deepEqual(
		games.filter((game, i) => game !== games[i - 1]),
		buttons,
	);
});

test("each game has three pictures, and the browser's install dialog shows eight of them", () => {
	const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
	const html = read("index.html");
	const shown = [
		...html.matchAll(
			/<img src="(\.\/previews\/[^"]+)" width="(\d+)" height="(\d+)"[^>]*alt="[^"]+"/g,
		),
	];
	const games = [...html.matchAll(/<li data-game="([^"]+)"/g)].map((m) => m[1]);
	assert.equal(games.length, shown.length);
	for (const game of new Set(games))
		assert.equal(games.filter((one) => one === game).length, 3, game);
	const { screenshots } = JSON.parse(read("manifest.webmanifest"));
	const all = shown.map(([, src]) => src);
	assert.deepEqual(
		all.filter((src) => screenshots.some((one) => one.src === src)),
		screenshots.map(({ src }) => src),
		"in the same order",
	);
	assert.ok(screenshots.length >= 5 && screenshots.length <= 8, "browsers show at most eight");
	for (const { sizes } of screenshots) assert.equal(sizes, "1200x675");
	for (const [, src, w, h] of shown) {
		const file = readFileSync(new URL(`../${src}`, import.meta.url));
		assert.equal(file.toString("ascii", 12, 16), "VP8 ", src);
		assert.deepEqual([file.readUInt16LE(26), file.readUInt16LE(28)].map(String), [w, h], src);
	}
});
