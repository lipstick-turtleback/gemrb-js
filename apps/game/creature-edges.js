// Soft edges and a coloured glow for creatures (owner request 2026-12-23;
// docs/engine/mechanics/presentation/rendering.md § Creature edges). The ported engine stays as it
// is: this wraps the one method that draws a creature's frames (Actor::DrawActorSprite,
// Actor.cpp:8325-8352) and tells the drawing layer how to show them (COPY_STYLE in
// packages/sdl/src/render/webgl.js). With both switches off every call goes straight through.
// SPDX-License-Identifier: GPL-2.0-or-later
import { Actor, IE, mainLogger, Point } from "@grb/engine";
import { COPY_STYLE } from "@grb/sdl/webgl";

export const GLOW = Object.freeze({
	friend: Object.freeze([70, 255, 90]),
	neutral: Object.freeze([215, 215, 215]),
	enemy: Object.freeze([255, 60, 45]),
});

/** One pixel around the shape. The corners are enough: together they also cover the sides. */
const RING = Object.freeze([
	[-1, -1],
	[1, -1],
	[-1, 1],
	[1, 1],
]);

/** The glow for a creature's allegiance; null for the dead. */
export function glowFor(actor) {
	if (actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) return null;
	const ea = actor.getStat(IE.IE_EA);
	if (ea <= IE.EA_GOODCUTOFF) return GLOW.friend;
	return ea >= IE.EA_EVILCUTOFF ? GLOW.enemy : GLOW.neutral;
}

/**
 * Draw creatures in the chosen style from now on.
 * @param {{setCopyStyle: (style: number, glow?: readonly number[]|null) => boolean}} video
 * @param {{soft: boolean, glow: boolean}} choice read at every draw, so a switch works at once
 * @param {{prototype: any}} [ActorClass]
 * @returns {() => void} puts the engine's own method back
 */
export function installCreatureEdges(video, choice, ActorClass = Actor) {
	const proto = ActorClass.prototype;
	const plain = proto.drawActorSprite;
	let refused = false;
	proto.drawActorSprite = function (p, flags, parts, tint) {
		const setStyle = video.setCopyStyle;
		// a shadow has no edge to soften and nothing to glow
		if (refused || !(choice.soft || choice.glow) || parts === this.currentStance?.shadow)
			return plain.call(this, p, flags, parts, tint);
		try {
			const glow = choice.glow ? glowFor(this) : null;
			if (glow && setStyle(COPY_STYLE.SHAPE, glow)) {
				// first the whole creature as a flat shape, then the creature over it, so that a
				// weapon or a helmet does not get an outline of its own
				for (const [x, y] of RING)
					plain.call(this, new Point(p.x + x, p.y + y), flags, parts, tint);
			}
			if (!setStyle(choice.soft ? COPY_STYLE.SOFT : COPY_STYLE.PLAIN)) {
				refused = true;
				mainLogger.warning("CreatureEdges", "This renderer cannot draw soft edges or glows");
			}
			return plain.call(this, p, flags, parts, tint);
		} finally {
			setStyle(COPY_STYLE.PLAIN);
		}
	};
	return () => {
		proto.drawActorSprite = plain;
	};
}

/** A checkbox whose choice is remembered; `forced` ("1" or "0" from the address) wins. */
function bindSwitch(id, key, forced, apply) {
	const el = document.getElementById(id);
	if (!el) {
		mainLogger.error("CreatureEdges", "The page has no #{} switch", id);
		return;
	}
	try {
		el.checked = (forced ?? localStorage.getItem(key)) === "1";
	} catch (error) {
		mainLogger.warning("CreatureEdges", "Could not read {}: {}", key, error.message);
	}
	apply(el.checked);
	el.addEventListener("change", () => {
		apply(el.checked);
		try {
			localStorage.setItem(key, el.checked ? "1" : "0");
		} catch (error) {
			mainLogger.warning("CreatureEdges", "Could not save {}: {}", key, error.message);
		}
	});
}

/** The two switches of the page. `?softedges=` and `?glow=` (1 or 0) set them for one visit. */
export function bindCreatureEdges(video, params) {
	const choice = { soft: false, glow: false };
	bindSwitch("soft-edges", "grb.softEdges", params.get("softedges"), (on) => {
		choice.soft = on;
	});
	bindSwitch("creature-glow", "grb.creatureGlow", params.get("glow"), (on) => {
		choice.glow = on;
	});
	return installCreatureEdges(video, choice);
}
