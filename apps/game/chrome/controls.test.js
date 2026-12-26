// SPDX-License-Identifier: GPL-2.0-or-later
// The controls of the page that set something of the engine's: zoom, volumes, the filter over the picture.
import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_FILTER } from "@gemrb-js/screen-filters";
import { fakePage, memoryStorage } from "../testing/fake-page.js";
import { bindFilterChoice, firstFilter } from "./filter-choice.js";
import { pageFilters } from "./filters/index.js";
import { bindVolumes } from "./volumes.js";
import { bindZoom } from "./zoom.js";

test("the list of zooms sets the engine's, and follows the wheel", (t) => {
	const { byId } = fakePage(t);
	const list = byId("zoom");
	list.options = [100, 200].map((value) => ({ value: String(value), textContent: `${value}%` }));
	const control = {
		scale: 100,
		getScalePercent: () => control.scale,
		setScalePercent(scale, center) {
			assert.equal(center, true, "the middle of the view stays");
			control.scale = scale;
		},
	};
	let chosen = 0;
	const sync = bindZoom(list, control, () => chosen++);
	sync();
	assert.equal(list.value, "100");
	list.value = "200";
	list.onchange();
	assert.equal(control.scale, 50, "GemRB's scale is the part of the world that is seen");
	assert.equal(chosen, 1);
	sync();
	assert.equal(list.value, "200");

	control.scale = 75; // the wheel
	sync();
	assert.deepEqual([list.value, list.children[0].textContent], ["custom-133", "133%"]);
	control.scale = 100;
	sync();
	assert.equal(list.value, "100");
	assert.deepEqual(list.children, [], "the entry of the wheel is gone");
});

test("a zoom that the engine limits says what comes of it", (t) => {
	const list = fakePage(t).byId("zoom");
	const half = { value: "50", textContent: "50%" };
	list.options = [half, { value: "100", textContent: "100%" }];
	bindZoom(list, { getScalePercent: () => 100 }, () => {});
	assert.equal(half.textContent, "50% (63%)");
});

test("the volume sliders write the game's own settings", (t) => {
	const { byId } = fakePage(t);
	const set = [];
	let kept = 0;
	const eng = {
		dictionary: new Map([["Volume Music", 30]]),
		setGameplayOption: (name, value) => set.push([name, value]),
	};
	bindVolumes(eng, () => kept++);
	assert.equal(byId("vol-music").value, "30", "what the game has");
	assert.match(byId("vol-sfx").value, /^\d+$/, "or its usual value");
	byId("vol-music").value = "55";
	byId("vol-music").onchange();
	byId("vol-sfx").value = "loud";
	byId("vol-sfx").onchange();
	assert.deepEqual(set, [["Volume Music", 55]]);
	assert.equal(kept, 1);
});

test("the first filter: the address, then the player's choice, then the usual one", () => {
	const first = (search, stored = {}) =>
		firstFilter(new URLSearchParams(search), () => memoryStorage(stored));
	assert.equal(first(""), DEFAULT_FILTER);
	assert.equal(first("", { "grb.filter": "off" }), "off");
	assert.equal(first("", { "grb.filter": "crt-lottes" }), "crt-lottes");
	assert.equal(first("?shader=off", { "grb.filter": "crt-lottes" }), "off");
	assert.equal(first("", { "grb.filter": "was-removed" }), DEFAULT_FILTER);
	assert.equal(first("", { "grb.shader": "crt-lottes" }), "crt-lottes", "kept by an older page");
	assert.equal(
		first("", { "grb.shader": "sharp-bilinear-simple" }),
		DEFAULT_FILTER,
		"older pages kept this one without being asked",
	);
	assert.equal(
		firstFilter(new URLSearchParams(), () => {
			throw new Error("blocked");
		}),
		DEFAULT_FILTER,
	);
});

test("the settings say what the chosen filter does", (t) => {
	const { byId } = fakePage(t, { stored: { "grb.filter": "off" } });
	const [list, about] = [byId("shader"), byId("filter-about")];
	bindFilterChoice(list, { params: new URLSearchParams() });
	assert.match(about.textContent, /as the browser enlarges it/);
	const texts = pageFilters.map(({ about }) => about);
	assert.ok(texts.every(Boolean), "each has its words");
	assert.equal(new Set(texts).size, texts.length, "and they differ");
	assert.equal(list.children.length, texts.length);
});
