// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { IE, Point } from "@grb/engine";
import { COPY_STYLE } from "@grb/sdl/webgl";
import { GLOW, glowFor, installCreatureEdges } from "./creature-edges.js";

const ANIM = ["body", "sword"];
const SHADOW = ["shadow"];

function creature(ea, state = 0, supported = true) {
	class Creature {
		currentStance = { anim: ANIM, shadow: SHADOW };
		getStat(stat) {
			return stat === IE.IE_EA ? ea : stat === IE.IE_STATE_ID ? state : 0;
		}
		drawActorSprite(p, _flags, parts) {
			for (const part of parts) log.push([part, style, p.x, p.y]);
		}
	}
	let style = "engine";
	const log = [];
	const video = {
		setCopyStyle(next, glow = null) {
			if (!supported) return false;
			style = glow ? glow : next;
			return true;
		},
	};
	return { Creature, video, log, actor: new Creature(), styleNow: () => style };
}
const at = new Point(10, 20);

test("the glow says whose side a creature is on, and the dead have none", () => {
	assert.equal(glowFor(creature(2).actor), GLOW.friend);
	assert.equal(glowFor(creature(IE.EA_GOODCUTOFF).actor), GLOW.friend);
	assert.equal(glowFor(creature(128).actor), GLOW.neutral);
	assert.equal(glowFor(creature(IE.EA_EVILCUTOFF).actor), GLOW.enemy);
	assert.equal(glowFor(creature(255, IE.STATE_DEAD).actor), null);
});

test("with both switches off the engine draws as it always did", () => {
	const { Creature, video, actor, log } = creature(255);
	installCreatureEdges(video, { soft: false, glow: false }, Creature);
	actor.drawActorSprite(at, 0, ANIM, null);
	assert.deepEqual(log, [
		["body", "engine", 10, 20],
		["sword", "engine", 10, 20],
	]);
});

test("the glow of every part lies under the whole creature", () => {
	const { Creature, video, actor, log, styleNow } = creature(255);
	const restore = installCreatureEdges(video, { soft: true, glow: true }, Creature);
	actor.drawActorSprite(at, 0, ANIM, null);
	assert.equal(log.length, 10);
	assert.ok(log.slice(0, 8).every(([, style]) => style === GLOW.enemy));
	assert.deepEqual(log.slice(8), [
		["body", COPY_STYLE.SOFT, 10, 20],
		["sword", COPY_STYLE.SOFT, 10, 20],
	]);
	assert.equal(styleNow(), COPY_STYLE.PLAIN, "nothing else on the screen is affected");
	log.length = 0;
	actor.drawActorSprite(at, 0, SHADOW, null);
	assert.deepEqual(log, [["shadow", COPY_STYLE.PLAIN, 10, 20]]);
	restore();
	actor.drawActorSprite(at, 0, ANIM, null);
	assert.equal(log.length, 3);
});

test("a renderer without styles draws every creature once, as before", () => {
	const { Creature, video, actor, log } = creature(255, 0, false);
	installCreatureEdges(video, { soft: true, glow: true }, Creature);
	actor.drawActorSprite(at, 0, ANIM, null);
	actor.drawActorSprite(at, 0, ANIM, null);
	assert.equal(log.length, 4);
});

test("a failed draw does not leave its style behind", () => {
	const { Creature, video, actor, styleNow } = creature(2);
	Creature.prototype.drawActorSprite = () => {
		throw new Error("no frame");
	};
	installCreatureEdges(video, { soft: true, glow: false }, Creature);
	assert.throws(() => actor.drawActorSprite(at, 0, ANIM, null), /no frame/);
	assert.equal(styleNow(), COPY_STYLE.PLAIN);
});
