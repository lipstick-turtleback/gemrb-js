// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BlitFlags, Color, IE, Palette, PixelFormat, Point, Region, Sprite2D } from "@grb/engine";
import { COPY_STYLE } from "@grb/sdl/webgl";
import {
	createGlows,
	GLOW,
	glowFor,
	glowPicture,
	installCreatureEdges,
	REACH,
} from "./creature-edges.js";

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

test("the circles have a switch of their own, whatever the glow does", () => {
	const { Creature, video, actor, log } = creature(2);
	const choice = { soft: false, glow: true, circles: true };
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

test("the light fades step by step from the edge to nothing", () => {
	const block = glowPicture([shape(picture(Array(20).fill("#".repeat(20))))]);
	const out = Array.from({ length: REACH }, (_, i) => alphaAt(block, 20 + i, 10));
	assert.ok(out[0] > 128, "strong at the edge");
	for (let i = 1; i < out.length; i++) assert.ok(out[i] < out[i - 1], "each pixel is weaker");
	assert.ok(out.at(-1) > 0 && out.at(-1) < 8, "and the last one is barely there");
	const { frame } = block;
	assert.deepEqual([frame.x, frame.y, frame.w, frame.h], [REACH, REACH, 32, 32]);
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

test("a creature's shadow does not shine", () => {
	const { pixels } = glowPicture([shape(picture(["sss", "sss"]))]);
	assert.ok(pixels.every((v, i) => (i % 4 === 3 ? v === 0 : v === 255)));
});

test("a glow is made once, and only so many are kept", () => {
	const { video, log } = creature(2);
	const one = (32 + 2 * REACH) * (1 + 2 * REACH);
	const glows = createGlows(video, 2 * one);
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
	assert.equal(draw(a), first);
	assert.notEqual(draw(b), second);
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

test("with both switches off the engine draws as it always did", () => {
	const { Creature, video, actor, log, anim } = creature(255);
	installCreatureEdges(video, { soft: false, glow: false, circles: true }, Creature);
	actor.drawActorSprite(at, 0, anim, LIT);
	assert.deepEqual(log, [
		["part", "engine", 10, 20],
		["part", "engine", 10, 20],
	]);
});

test("one glow lies under the whole creature", () => {
	const { Creature, video, actor, log, anim, shadow, styleNow } = creature(255);
	const restore = installCreatureEdges(video, { soft: true, glow: true, circles: true }, Creature);
	actor.drawActorSprite(at, 0, anim, LIT);
	assert.deepEqual(
		log.map((entry) => entry.slice(0, 4)),
		[
			["glow", COPY_STYLE.SMOOTH, 10, 20],
			["part", COPY_STYLE.SOFT, 10, 20],
			["part", COPY_STYLE.SOFT, 10, 20],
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
	installCreatureEdges(video, { soft: true, glow: true, circles: true }, Creature);
	actor.drawActorSprite(at, 0, anim, LIT);
	actor.drawActorSprite(at, 0, anim, LIT);
	assert.equal(log.length, 4);
});

test("a failed draw does not leave its style behind", () => {
	const { Creature, video, actor, anim, styleNow } = creature(2);
	Creature.prototype.drawActorSprite = () => {
		throw new Error("no frame");
	};
	installCreatureEdges(video, { soft: true, glow: false, circles: true }, Creature);
	assert.throws(() => actor.drawActorSprite(at, 0, anim, LIT), /no frame/);
	assert.equal(styleNow(), COPY_STYLE.PLAIN);
});

test("with more real pixels, soft edges draws the enlarged frames; shadows and others stay", () => {
	const { Creature, video, actor, anim, shadow } = creature(2);
	const drawn = [];
	Object.assign(video, {
		density: 2,
		setDensePixels: () => {},
		blitGameSprite: (sprite) => drawn.push(sprite.format.Bpp),
		blitGameSpriteWithPalette: (sprite) => drawn.push(sprite.format.Bpp),
	});
	const engines = video.blitGameSpriteWithPalette;
	Creature.prototype.drawActorSprite = (p, flags, parts, tint) => {
		for (const { first } of parts) {
			const sprite = first.currentFrame();
			video.blitGameSpriteWithPalette(sprite, sprite.format.palette, p, flags, tint);
		}
	};
	const choice = { soft: true, glow: false, circles: true };
	const restore = installCreatureEdges(video, choice, Creature);
	actor.drawActorSprite(at, 0, anim, LIT);
	assert.deepEqual(drawn.splice(0), [4, 4]);
	actor.drawActorSprite(at, 0, shadow, LIT);
	assert.deepEqual(drawn.splice(0), [1]);
	choice.soft = false;
	actor.drawActorSprite(at, 0, anim, LIT);
	assert.deepEqual(drawn.splice(0), [1, 1]);
	restore();
	assert.equal(video.blitGameSpriteWithPalette, engines);
});
