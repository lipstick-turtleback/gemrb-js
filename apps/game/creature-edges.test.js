// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
	Actor,
	BlitFlags,
	ButtonFlags,
	Color,
	getDictionary,
	getGameControl,
	IE,
	Palette,
	PixelFormat,
	Point,
	Region,
	Sprite2D,
	setGameControl,
} from "@gemrb-js/engine";
import { COPY_STYLE } from "@gemrb-js/sdl/webgl";
import {
	bindCreatureEdges,
	createGlows,
	createIconLines,
	frameAhead,
	GLOW,
	glowFor,
	glowPicture,
	installCreatureEdges,
	outlinePicture,
	REACH,
} from "./creature-edges.js";
import { createFrameBudget } from "./frame-budget.js";
import { createPicturePool } from "./picture-cache.js";
import { frameTimings, renderSummary } from "./render-stats.js";

/** A picture of `rows`: "#" is solid, "s" a half transparent shadow, "." nothing. */
function picture(rows, x = 0, y = 0) {
	const palette = new Palette();
	palette.setColor(1, new Color(0, 0, 0, 128));
	palette.setColor(2, new Color(200, 10, 10, 255));
	const pixels = Uint8Array.from(rows.join(""), (c) => ".s#".indexOf(c));
	const frame = new Region(x, y, rows[0].length, rows.length);
	return new Sprite2D(frame, pixels, PixelFormat.paletted8Bit(palette, true, 0));
}
const part = (sprite) => ({ first: { currentFrame: () => sprite } });
const shape = (sprite, mirror = 0) => ({ sprite, mirror });
const alphaAt = ({ frame, pixels }, x, y) =>
	pixels[((y + frame.y) * frame.w + x + frame.x) * 4 + 3];
const at = new Point(10, 20);
const LIT = new Color(90, 90, 90, 255);
const held = () => true; // Tab

function creature(ea, state = 0, supported = true) {
	const anim = [part(picture(["##"])), part(picture(["#"], 3))];
	const shadow = [part(picture(["#"]))];
	let style = "engine";
	const log = [];
	class Creature {
		currentStance = { anim, shadow };
		getStat(stat) {
			return stat === IE.IE_EA ? ea : stat === IE.IE_STATE_ID ? state : 0;
		}
		drawCircle(p) {
			log.push(["circle", p.x, p.y]);
		}
		drawActorSprite(p, _flags, parts) {
			for (const _ of parts) log.push(["part", style, p.x, p.y]);
		}
	}
	const video = {
		setCopyStyle(next) {
			if (!supported) return false;
			style = next;
			return true;
		},
		createSprite: (frame, pixels, format) =>
			Object.assign(new Sprite2D(frame, pixels, format), { dispose: () => log.push(["gone"]) }),
		blitGameSprite: (sprite, p, flags, tint) =>
			log.push(["glow", style, p.x, p.y, { sprite, flags, tint }]),
	};
	return { Creature, video, log, anim, shadow, actor: new Creature(), styleNow: () => style };
}

test("the glow says whose side a creature is on, and the dead have none", () => {
	assert.equal(glowFor(creature(2).actor), GLOW.friend);
	assert.equal(glowFor(creature(IE.EA_GOODCUTOFF).actor), GLOW.friend);
	assert.equal(glowFor(creature(128).actor), GLOW.neutral);
	assert.equal(glowFor(creature(IE.EA_EVILCUTOFF).actor), GLOW.enemy);
	assert.equal(glowFor(creature(255, IE.STATE_DEAD).actor), null);
});

test("a party member who is not selected glows less, like that circle", () => {
	const { actor } = creature(2);
	actor.isPC = () => true;
	assert.equal(glowFor(actor), GLOW.waiting);
	assert.equal(glowFor(Object.assign(actor, { Over: true })), GLOW.friend);
	assert.equal(glowFor(Object.assign(actor, { Over: false, Selected: 1 })), GLOW.friend);
});

test("the circles have a switch of their own", () => {
	const { Creature, video, actor, log } = creature(2);
	const choice = { circles: true };
	const restore = installCreatureEdges(video, choice, Creature);
	actor.drawCircle(at);
	assert.deepEqual(log, [["circle", 10, 20]]);
	choice.circles = false;
	actor.drawCircle(at);
	assert.equal(log.length, 1);
	restore();
	actor.drawCircle(at);
	assert.equal(log.length, 2);
});

test("moving the game's own marker slider asks for circles (MARKERWISH-1)", (t) => {
	const settings = getDictionary();
	settings.set("GUI Feedback Level", 5);
	settings.set("Colored Markers", 0);
	t.after(() => settings.clear());
	const { Creature, video, actor, log } = creature(2);
	const choice = { circles: false, wantCircles: () => (choice.circles = true) };
	const restore = installCreatureEdges(video, choice, Creature);
	actor.drawCircle(at);
	assert.equal(log.length, 0, "off until somebody asks");
	settings.set("GUI Feedback Level", 3);
	actor.drawCircle(at);
	assert.equal(log.length, 1);
	choice.circles = false; // turned off on the page again
	actor.drawCircle(at);
	assert.equal(log.length, 1);
	settings.set("Colored Markers", 1);
	actor.drawCircle(at);
	assert.equal(log.length, 2);
	restore();
});

test("a switch starts as the page has it, then as the player left it; the address wins", (t) => {
	const ids = ["outlines", "creature-circles"];
	const [outlines, circles] = ids;
	const start = (stored, search) => {
		const page = {};
		for (const id of ids)
			page[id] = Object.assign(new EventTarget(), { checked: id !== "creature-circles" });
		globalThis.document = { getElementById: (id) => page[id] };
		globalThis.localStorage = {
			getItem: (key) => stored[key] ?? null,
			setItem: (key, value) => {
				stored[key] = value;
			},
		};
		bindCreatureEdges(creature(2).video, new URLSearchParams(search))();
		return page;
	};
	const real = ["document", "localStorage"].map((name) => [
		name,
		Object.getOwnPropertyDescriptor(globalThis, name),
	]);
	t.after(() => {
		for (const [name, old] of real)
			if (old) Object.defineProperty(globalThis, name, old);
			else delete globalThis[name];
	});
	const stored = {};
	const on = (page) => ids.filter((id) => page[id].checked);
	const page = start(stored, "");
	assert.deepEqual(on(page), [outlines]);
	assert.deepEqual(stored, {}, "nothing is stored that nobody chose");
	page[outlines].checked = false;
	page[outlines].dispatchEvent(new Event("change"));
	assert.deepEqual(on(start(stored, "")), []);
	assert.deepEqual(on(start(stored, "circles=1&outline=1")), ids);
});

test("the light fades step by step from the edge to nothing", () => {
	const block = glowPicture([shape(picture(Array(20).fill("#".repeat(20))))]);
	const out = Array.from({ length: REACH }, (_, i) => alphaAt(block, 20 + i, 10));
	assert.ok(out[0] > 128, "strong at the edge");
	for (let i = 1; i < out.length; i++) assert.ok(out[i] < out[i - 1], "each pixel is weaker");
	assert.ok(out.at(-1) > 0 && out.at(-1) < 8, "and the last one is barely there");
	const { frame } = block;
	assert.deepEqual([frame.x, frame.y, frame.w, frame.h], [REACH, REACH, 32, 32]);
});

test("there is no light behind the creature, where a wall that half hides it would show it", () => {
	const block = glowPicture([shape(picture(Array(20).fill("#".repeat(20))))]);
	assert.ok(
		alphaAt(block, 0, 10) > 128 && alphaAt(block, 1, 10) > 128,
		"the soft rim has light under it",
	);
	for (const x of [2, 3, 10, 17]) assert.equal(alphaAt(block, x, 10), 0, `none at ${x}`);
	const tiles = [0, -10].map((x) => shape(picture(Array(20).fill("#".repeat(10)), x)));
	assert.deepEqual(glowPicture(tiles), block, "nor where two pieces of a large creature meet");
});

test("parts are one shape, each at its own place and mirrored as it is drawn", () => {
	const joined = glowPicture([shape(picture(["####"], 2))]);
	const halves = glowPicture([shape(picture(["##"], 2)), shape(picture(["##"], 0))]);
	assert.deepEqual(halves, joined, "no seam where a body and a weapon meet");
	const plain = glowPicture([shape(picture(["###...", "......"]))]);
	const mirrored = glowPicture([
		shape(picture(["......", "...###"]), BlitFlags.MIRRORX | BlitFlags.MIRRORY),
	]);
	assert.deepEqual(mirrored, plain);
});

test("a shadow is known by its place in the palette, before the engine has made it transparent", () => {
	const early = ["ss##", "ssss"].map((row) => [...row].join(""));
	const sprite = picture(early);
	const usual = [glowPicture, outlinePicture].map((make) => make([shape(sprite)]));
	sprite.format.palette.setColor(1, new Color(0, 0, 0, 255));
	assert.deepEqual(
		[glowPicture, outlinePicture].map((make) => make([shape(sprite)])),
		usual,
		"a glow made for the first frame of a creature is kept",
	);
});

test("a creature's shadow does not shine", () => {
	const { pixels } = glowPicture([shape(picture(["sss", "sss"]))]);
	assert.ok(pixels.every((v, i) => (i % 4 === 3 ? v === 0 : v === 255)));
});

test("a glow is made once, and only so many are kept", () => {
	const { video, log } = creature(2);
	const one = (32 + 2 * REACH) * (1 + 2 * REACH);
	// a budget with a still clock always has time: this is about what is kept, not about a slow machine
	const glows = createGlows(
		video,
		2 * one,
		createFrameBudget(() => 0),
	);
	const [a, b, c] = ["#", "s", "."].map((edge) => [part(picture([edge + "#".repeat(31)]))]);
	const draw = (parts) => {
		log.length = 0;
		glows.draw(at, 0, parts, LIT, GLOW.friend);
		return log.find(([what]) => what === "glow")[4].sprite;
	};
	const first = draw(a);
	const second = draw(b);
	assert.equal(draw(a), first);
	draw(c);
	assert.deepEqual(log[0], ["gone"], "the one not used for longest goes");
	assert.equal(glows.size, 2 * one);
	assert.deepEqual(glows.stats(), {
		items: 2,
		bytes: 8 * one,
		hits: 1,
		misses: 3,
		evictions: 1,
	});
	assert.equal(draw(a), first);
	assert.notEqual(draw(b), second);
});

test("the coming frames are the ones the animation will show", () => {
	const frames = ["a", "b", "c"];
	const ahead = (anim) => [1, 2].map((steps) => frameAhead(anim, steps));
	assert.deepEqual(ahead({ frames, frameIdx: 1 }), ["c", "a"]);
	assert.deepEqual(ahead({ frames, frameIdx: 1, playReversed: true }), ["a", "c"]);
	assert.equal(frameAhead({ currentFrame: () => null }, 1), null);
});

test("the glow of the next frames is made before they are shown, a line when it is", (t) => {
	t.mock.method(performance, "now", () => 1000); // a busy computer would use up the budget for work ahead
	const { Creature, video, actor, log } = creature(255);
	const frames = ["#", "##", "###"].map((row) => picture([row]));
	const first = {
		frames,
		frameIdx: 0,
		currentFrame() {
			return frames[this.frameIdx];
		},
	};
	const made = [];
	const { createSprite } = video;
	video.createSprite = (frame, ...rest) => {
		made.push(frame.w);
		return createSprite(frame, ...rest);
	};
	installCreatureEdges(video, { outline: true, circles: true }, Creature, held);
	actor.drawActorSprite(at, 0, [{ first }], LIT);
	assert.equal(made.length, 4, "a glow for each of three frames and a line for this one");
	assert.equal(log.filter(([what]) => what === "glow").length, 2, "but only this one is drawn");
	first.frameIdx = 1;
	actor.drawActorSprite(at, 0, [{ first }], LIT);
	assert.equal(made.length, 5);
});

test("the glow keeps its colour in the dark and hides and fades with its creature", () => {
	const { video, log, anim } = creature(2);
	const flags = BlitFlags.STENCIL_RED | BlitFlags.GREY | BlitFlags.MIRRORX | BlitFlags.ALPHA_MOD;
	createGlows(video).draw(at, flags, anim, new Color(9, 9, 9, 100), GLOW.enemy);
	const { flags: used, tint } = log[0][4];
	assert.equal(
		used,
		BlitFlags.STENCIL_RED | BlitFlags.ALPHA_MOD | BlitFlags.COLOR_MOD | BlitFlags.BLENDED,
	);
	assert.deepEqual([tint.r, tint.g, tint.b, tint.a], [...GLOW.enemy, 100]);
});

test("with nothing to add the engine draws as it always did", () => {
	const { Creature, video, actor, log, anim } = creature(255);
	installCreatureEdges(video, { circles: true }, Creature);
	actor.drawActorSprite(at, 0, anim, LIT);
	assert.deepEqual(log, [
		["part", "engine", 10, 20],
		["part", "engine", 10, 20],
	]);
});

test("the glow shows while Tab is held", (t) => {
	const { Creature, video, actor, log, anim } = creature(255);
	const engine = Object.getOwnPropertyDescriptor(Actor.prototype, "drawActorSprite");
	const gc = getGameControl();
	const page = Object.getOwnPropertyDescriptor(globalThis, "document");
	const store = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
	t.after(() => {
		setGameControl(gc);
		Object.defineProperty(Actor.prototype, "drawActorSprite", engine);
		for (const [name, old] of [
			["document", page],
			["localStorage", store],
		])
			if (old) Object.defineProperty(globalThis, name, old);
			else delete globalThis[name];
	});
	Actor.prototype.drawActorSprite = Creature.prototype.drawActorSprite;
	globalThis.document = {
		getElementById: () => Object.assign(new EventTarget(), { checked: false }),
	};
	globalThis.localStorage = { getItem: () => null };
	const restore = bindCreatureEdges(video, new URLSearchParams());
	const glows = () => {
		log.length = 0;
		Actor.prototype.drawActorSprite.call(actor, at, 0, anim, LIT);
		return log.filter(([what]) => what === "glow").length;
	};
	const control = { tabReveal: false }; // GameControl.dispatchEvent and onKeyRelease write it
	setGameControl(null);
	assert.equal(glows(), 0, "no game yet");
	setGameControl(control);
	assert.equal(glows(), 0);
	control.tabReveal = true;
	assert.equal(glows(), 1);
	control.tabReveal = false;
	assert.equal(glows(), 0, "gone with the key");
	restore();
});

test("the page starts with the owner's choice of switches", () => {
	const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
	const ids = [
		"sharp-text",
		"fine-art",
		"highlight",
		"highlight-creatures",
		"outlines",
		"creature-circles",
		"debug-geometry",
		"frame-rate",
		"render-stats",
		"large-picture-cache",
	];
	const inputs = ids.map((id) => html.match(new RegExp(`<input[^>]* id="${id}"[^>]*>`))?.[0]);
	assert.ok(inputs.every(Boolean), "every switch is on the page");
	assert.deepEqual(
		ids.filter((_, i) => / checked\b/.test(inputs[i])),
		["sharp-text", "fine-art", "outlines", "large-picture-cache"], // and the film grain, see page-chrome.test.js
	);
});

test("one glow lies under the whole creature", () => {
	const { Creature, video, actor, log, anim, shadow, styleNow } = creature(255);
	const restore = installCreatureEdges(video, { circles: true }, Creature, held);
	actor.drawActorSprite(at, 0, anim, LIT);
	assert.deepEqual(
		log.map((entry) => entry.slice(0, 4)),
		[
			["glow", COPY_STYLE.SMOOTH, 10, 20],
			["part", COPY_STYLE.PLAIN, 10, 20],
			["part", COPY_STYLE.PLAIN, 10, 20],
		],
	);
	assert.equal(styleNow(), COPY_STYLE.PLAIN, "nothing else on the screen is affected");
	log.length = 0;
	actor.drawActorSprite(at, 0, shadow, LIT);
	assert.deepEqual(log, [["part", COPY_STYLE.PLAIN, 10, 20]]);
	restore();
	actor.drawActorSprite(at, 0, anim, LIT);
	assert.equal(log.length, 3);
});

test("a renderer without styles draws every creature once, as before", () => {
	const { Creature, video, actor, log, anim } = creature(255, 0, false);
	installCreatureEdges(video, { circles: true }, Creature, held);
	actor.drawActorSprite(at, 0, anim, LIT);
	actor.drawActorSprite(at, 0, anim, LIT);
	assert.equal(log.length, 4);
});

test("a failed draw does not leave its style behind", () => {
	const { Creature, video, actor, anim, styleNow } = creature(2);
	Creature.prototype.drawActorSprite = () => {
		throw new Error("no frame");
	};
	installCreatureEdges(video, { outline: true, circles: true }, Creature);
	assert.throws(() => actor.drawActorSprite(at, 0, anim, LIT), /no frame/);
	assert.equal(styleNow(), COPY_STYLE.PLAIN);
});

test("the outline is a thin dark line on the seam, soft on both sides", () => {
	const { frame, pixels, dense } = outlinePicture([shape(picture(Array(12).fill("############")))]);
	const w = 2 * frame.w;
	// along one row of half pixels, from the ground on the left into the creature
	const row = [];
	for (let x = -4; x <= 4; x++) row.push(dense[(2 * frame.y + 12) * w + 2 * frame.x + x]);
	const dark = Math.round(255 * 0.8);
	assert.equal(row[0], 0, "clear on the ground");
	assert.equal(row.at(-1), 0, "clear inside the creature");
	assert.equal(Math.max(...row), dark);
	const total = row.reduce((sum, a) => sum + a, 0) / dark;
	assert.ok(total > 1.8 && total < 2.2, `about two half pixels wide, not ${total}`);
	assert.ok(row.filter((a) => a > 0 && a < dark).length >= 2, "both sides fade");
	assert.equal(dense.length, w * 2 * frame.h, "opacity alone, for black needs no color");
	// the picture for one real pixel per game pixel holds the same line, in black
	assert.ok(pixels.every((value, i) => i % 4 === 3 || value === 0));
	const sum = (values) => values.reduce((all, a) => all + a, 0);
	assert.ok(Math.abs(sum(pixels) * 4 - sum(dense)) < sum(dense) * 0.02);
});

test("a thinner line reaches less far", () => {
	const shapes = [shape(picture(Array(12).fill("############")))];
	const ink = ({ dense }) => dense.reduce((sum, a) => sum + a, 0);
	const line = { middle: 0.5, width: 1, soft: 1, dark: 0.8 };
	const share = ink(outlinePicture(shapes, line)) / ink(outlinePicture(shapes));
	assert.ok(share > 0.4 && share < 0.6, `half as wide, not ${share}`);
});

test("one line goes around all parts, not between them", () => {
	const parts = [
		shape(picture(Array(8).fill("########"))),
		shape(picture(Array(8).fill("########"), -8)),
	];
	const { frame, dense } = outlinePicture(parts);
	const at = (x, y) => dense[(2 * frame.y + y) * 2 * frame.w + 2 * frame.x + x];
	for (let x = 4; x < 28; x++) assert.equal(at(x, 8), 0, `no line at ${x}`);
	for (let x = 4; x < 28; x++) assert.ok(at(x, -1) > 100, `the top line goes on at ${x}`);
});

test("the outline lies over its creature, and shadows have none", () => {
	const { Creature, video, actor, log, anim, shadow, styleNow } = creature(255);
	installCreatureEdges(video, { outline: true, circles: true }, Creature);
	actor.drawActorSprite(at, 0, anim, LIT);
	assert.deepEqual(
		log.map((entry) => entry[0]),
		["part", "part", "glow"], // the test's name for a picture made here
	);
	assert.equal(styleNow(), COPY_STYLE.PLAIN);
	log.length = 0;
	actor.drawActorSprite(at, 0, shadow, LIT);
	assert.equal(log.length, 1);
});

test("the figure of the inventory has one dark line around all it wears, whatever the switch says", (t) => {
	const real = Object.getOwnPropertyDescriptor(globalThis, "document");
	t.after(() => {
		if (real) Object.defineProperty(globalThis, "document", real);
		else delete globalThis.document;
	});
	globalThis.document = {
		getElementById: () => Object.assign(new EventTarget(), { checked: false }),
	};
	class Button {
		constructor(flags, pictureList, picture = null, size = 42) {
			Object.assign(this, { flags, pictureList, picture, frame: new Region(0, 0, size, size) });
		}
		drawSelf(video) {
			for (const sprite of [...this.pictureList, this.picture].filter(Boolean))
				video.blitSprite(sprite, at, null, 0);
		}
	}
	const { drawSelf } = Button.prototype;
	const { video } = creature(2);
	const drawn = [];
	const blitSprite = (sprite) => drawn.push(sprite);
	Object.assign(video, {
		blitSprite,
		blitGameSprite: (sprite, p, flags, tint) => drawn.push([sprite.Frame, p, tint.a]),
	});
	const restore = bindCreatureEdges(video, new URLSearchParams("outline=0"), { Button });
	const parts = [picture(["##", "##"]), picture(["##"], -2)];
	const FIGURE = ButtonFlags.PICTURE | ButtonFlags.BG1_PAPERDOLL;
	new Button(FIGURE, parts).drawSelf(video);
	assert.equal(drawn.length, 3);
	assert.deepEqual(drawn.slice(0, 2), parts);
	const [frame, p, alpha] = drawn[2];
	assert.deepEqual([p, alpha], [at, 255]);
	assert.ok(frame.w > 4 && frame.x > 0, "around both");
	assert.equal(video.blitSprite, blitSprite);
	drawn.length = 0;
	new Button(ButtonFlags.PICTURE, parts).drawSelf(video);
	new Button(FIGURE, []).drawSelf(video);
	assert.equal(
		drawn.length,
		2,
		"pictures laid over one another that are no figure, and an empty button",
	);
	drawn.length = 0;
	new Button(ButtonFlags.PICTURE, [], parts[0]).drawSelf(video);
	assert.equal(drawn.length, 1, "an icon gets its line where it is enlarged (window-art.js)");
	restore();
	assert.equal(Button.prototype.drawSelf, drawSelf);
});

test("OUTLINECPU-1: a line is there with its frame, made once, and kept apart for each density", () => {
	const { video, actor, Creature, log } = creature(2);
	const twins = new Map();
	Object.assign(video, {
		density: 2,
		setDensePixels: (pixels, factor, dense, _shown, once) =>
			twins.set(pixels, [factor, dense, once]),
	});
	const choice = { outline: true };
	const caches = {};
	installCreatureEdges(video, choice, Creature, () => false, caches);
	const frames = ["#.s", "##.", "..#"].map((row) => picture([row]));
	const lead = { frames, frameIdx: 0, currentFrame: () => frames[lead.frameIdx] };
	const blade = picture(["#"], -3);
	const parts = [{ first: lead }, part(blade)];
	const draw = () => {
		log.length = 0;
		actor.drawActorSprite(at, BlitFlags.MIRRORX, parts, LIT);
		assert.deepEqual(
			log.map(([what]) => what),
			["part", "part", "glow"],
		);
		return log[2][4].sprite;
	};
	const shown = draw();
	const shapes = [frames[0], blade].map((sprite) => shape(sprite, BlitFlags.MIRRORX));
	const expected = outlinePicture(shapes);
	assert.deepEqual(shown.pixels, expected.pixels);
	assert.deepEqual(twins.get(shown.pixels), [2, expected.dense, true]);
	assert.equal(draw(), shown);
	lead.frameIdx = 1;
	assert.notEqual(draw(), shown);
	lead.frameIdx = 0;
	assert.equal(draw(), shown);
	video.density = 1;
	assert.notEqual(draw(), shown, "the graphics card made that one for another density");
	const { items, hits, misses, bytes } = caches.outlines();
	assert.deepEqual([items, hits, misses], [3, 2, 3]);
	assert.equal(bytes, 3 * 5 * expected.pixels.length, "20 bytes for each pixel of the game");
});

test("a crowd that comes into view has all its lines at once", (t) => {
	let now = 1000;
	t.mock.method(performance, "now", () => (now += 9));
	const { video, actor, Creature, log } = creature(2);
	installCreatureEdges(video, { outline: true }, Creature);
	for (let i = 0; i < 40; i++) actor.drawActorSprite(at, 0, [part(picture(["#"]))], LIT);
	assert.equal(log.filter(([what]) => what === "glow").length, 40);
});

test("where the graphics card paints, it gets the mask and leaves its line in the texture", () => {
	const shapes = [shape(picture(Array(12).fill("############")))];
	const { frame, pixels, dense } = outlinePicture(shapes, undefined, true);
	assert.deepEqual(frame, outlinePicture(shapes).frame);
	assert.ok(pixels.every((value) => value === 0));
	const calls = [];
	let made = 0;
	const gl = new Proxy(
		{},
		{
			get: (_, name) => {
				if (name === name.toUpperCase()) return name;
				if (name === "getProgramParameter") return () => true;
				return (...args) => {
					calls.push([name, ...args]);
					return /^create/.test(name) ? `${name}${++made}` : null;
				};
			},
		},
	);
	const count = (name) => calls.filter(([call]) => call === name).length;
	dense(gl, "line", 2);
	assert.equal(count("drawArrays"), 4);
	const mask = calls.find(([call]) => call === "texSubImage2D");
	assert.deepEqual(mask.slice(5, 7), [frame.w, frame.h]);
	assert.equal(
		mask.at(-1).reduce((sum, a) => sum + a),
		144,
		"every pixel of the creature",
	);
	const sizes = () => calls.findLast(([call]) => call === "texImage2D").slice(4, 6);
	assert.deepEqual(sizes(), [2 * frame.w, 2 * frame.h]);
	const attached = () =>
		calls.filter(([call]) => call === "framebufferTexture2D").map((call) => call[4]);
	assert.deepEqual(attached().slice(-2), ["line", null], "painted into it, then let go of it");
	const programs = count("createProgram");
	dense(gl, "line", 1);
	assert.equal(count("createProgram"), programs, "the shaders are made once");
	assert.deepEqual(sizes(), [frame.w, frame.h]);
});

test("an icon without an enlarged twin has a line around its own pixels, a small one a thinner line", () => {
	const { video, log } = creature(2);
	const line = createIconLines(video);
	const block = (size) => {
		const pixels = new Uint8Array(size * size * 4).fill(255); // a shrunk one: no palette
		return new Sprite2D(new Region(0, 0, size, size), pixels, PixelFormat.rgba32Bit());
	};
	const width = (size) => {
		log.length = 0;
		line(block(size), at, 0);
		return (log[0][4].sprite.Frame.w - size) / 2;
	};
	assert.ok(width(47) > width(32));
	log.length = 0;
	line(block(90), at, 0);
	assert.equal(log.length, 0, "a portrait is no icon");
});

test("the overlay attributes the longest interval to its own frame and shows current cache pressure", () => {
	const timer = frameTimings(1000 / 60);
	timer.begin(0);
	timer.finish(0, 8, 11, 12, 13);
	timer.begin(17);
	timer.finish(17, 19, 37, 42, 43);
	timer.begin(53);
	timer.finish(53, 54, 60, 61, 62);
	timer.begin(70);
	const period = timer.take();
	assert.deepEqual(period, {
		late: 1,
		worst: { gap: 36, update: 2, world: 18, ui: 5, post: 1, between: 10 },
	});
	assert.deepEqual(timer.take(), { late: 0, worst: null });
	const snapshot = () => ({
		ram: Object.fromEntries(
			["windows", "icons", "outlines", "figureLines", "itemLines", "spellLines"].map((name) => [
				name,
				{ items: 10, bytes: 1000000, awaitingPickup: 0, hits: 21, misses: 4, evictions: 20 },
			]),
		),
		tasks: { art: { pending: 3, completed: 100 } },
		memory: { estimatedHeapMB: null, pictureMB: 6, pictureLimitMB: 256 },
		disk: { icons: { items: 79, bytes: 200000 } },
	});
	const now = snapshot();
	now.ram.icons.awaitingPickup = 2;
	now.tasks.art.completed += 18;
	now.ram.outlines.hits += 3;
	now.ram.outlines.misses++;
	now.ram.outlines.evictions += 6;
	const summary = renderSummary(now, snapshot(), 2, period);
	assert.match(summary, /1 late · worst 36.0 ms · 26.0 in game · 10.0 between/);
	assert.match(summary, /world 18.0/);
	assert.match(summary, /Enlarger +3 pending · 9 done\/s · 20 cached/);
	assert.match(summary, /Outlines +40 cached .*75.0% hits · 3 evict\/s/);
	assert.match(summary, /2 finished/);
	assert.match(summary, /disk 79 saved/);
	assert.doesNotMatch(summary, /heap|NaN|Infinity/);
});

test("ready pictures share the RAM limit, and shrinking it discards the oldest across kinds", () => {
	const pool = createPicturePool();
	assert.equal(pool.limit, 512_000_000);
	const art = pool.cache();
	const lines = pool.cache();
	const glow = pool.cache(4);
	const gone = [];
	const large = (name) => ({ Frame: { w: 2000, h: 3000 }, dispose: () => gone.push(name) });
	art.put("same", large("sword"));
	lines.put("same", large("line"));
	glow.put("same", large("glow"));
	const hero = large("hero");
	art.put("hero", hero);
	assert.equal(art.stats(0).bytes, 240_000_000);
	assert.equal(glow.stats(0).bytes, 24_000_000);
	assert.equal(lines.get("same").Frame.w, 2000);
	assert.deepEqual(gone, []);
	pool.resize(256_000_000);
	assert.deepEqual(gone, ["sword", "glow"]);
	assert.equal(art.get("hero"), hero);
	assert.equal(glow.stats(0).evictions, 1);
	assert.equal(lines.stats(0).evictions, 0);
	lines.clear();
	assert.deepEqual(gone, ["sword", "glow", "line"]);
	art.put("other", large("boots"));
	assert.equal(art.size, 12_000_000);
	assert.equal(
		art.put("too big", { Frame: { w: 5000, h: 5000 }, dispose: () => gone.push("too big") }),
		null,
	);
	assert.equal(art.size, 12_000_000);
	assert.equal(gone.at(-1), "too big");
});
