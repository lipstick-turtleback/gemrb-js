// The movements of the party and of the enemies nearby, read while the game has time to spare, so that the
// first blow of a fight does not wait for them (docs/engine/mechanics/presentation/rendering.md § First blows).
// SPDX-License-Identifier: GPL-2.0-or-later
import { IE, Stance, WeaponType } from "@grb/engine";

/** What a fight needs, the most likely first. */
const MOVES = [
	Stance.READY,
	Stance.ATTACK,
	Stance.ATTACK_SLASH,
	Stance.ATTACK_BACKSLASH,
	Stance.ATTACK_JAB,
	Stance.DAMAGE,
	Stance.DIE,
	Stance.TWITCH,
	Stance.WALK,
	Stance.SHOOT,
	Stance.CONJURE,
	Stance.CAST,
	Stance.AWAKE,
	Stance.HEAD_TURN,
];
/** Everyone above this allegiance is an enemy (EA_EVILCUTOFF). */
const EVIL = 200;
/** How far from the party's first an enemy may be, in the map's pixels: about a screen and a half. */
const NEAR = 1500;
/** Creatures of one round, the nearest first. */
const MOST = 24;
/** As for the windows: the time a piece asks for, and the pause after an idle moment; and the pause between two looks around. */
const SPARE = 6;
const PAUSE = 100;
const LOOK = 1000;

/**
 * The animation files one creature uses for one movement, as CharAnimations::GetAnimation names them.
 * Nothing is loaded and nothing in the creature changes.
 * @param {object} anims a CharAnimations
 * @returns {Set<string>}
 */
export function filesOf(anims, move) {
	const files = new Set();
	const own = anims.getActorPartCount();
	const stance = anims.maybeOverrideStance(move);
	const gear = [];
	if (own > 0 && anims.getTotalPartCount() > own && anims.getSize() !== 0) {
		// the second hand holds nothing beside a weapon for two, and a shield beside one for one
		gear.push([anims.WeaponRef, false], [anims.HelmetRef, false]);
		if (anims.WeaponType !== WeaponType.WEAPON_2H)
			gear.push([anims.OffhandRef, anims.WeaponType !== WeaponType.WEAPON_1H]);
	}
	for (let face = 0; face < 16; face++) {
		let last = null;
		for (let part = 0; part < own; part++) {
			last = anims.getAnimResRef(stance, face, anims.ResRefBase, 0, part, {});
			files.add(last.dest);
		}
		for (const [ref, offhand] of gear) {
			if (!ref) continue;
			const { dest, cycle, equipData = {} } = last;
			files.add(anims.getEquipmentResRef(ref, offhand, dest, cycle, equipData).dest);
		}
	}
	files.delete("");
	return files;
}

/** The party and the enemies near its first member, the party first and then by distance. */
export function fightersNear(pcs, actors) {
	const lead = pcs[0]?.Pos;
	if (!lead) return [];
	const enemies = actors
		.filter((actor) => actor.getStat(IE.IE_EA) >= EVIL)
		.map((actor) => [Math.hypot(actor.Pos.x - lead.x, actor.Pos.y - lead.y), actor])
		.filter(([far]) => far <= NEAR)
		.sort(([a], [b]) => a - b)
		.map(([, actor]) => actor);
	return [...pcs, ...enemies].slice(0, MOST);
}

/**
 * Look around every second and load what is new, while the browser promises enough time for one more file.
 * @param {object} services `fighters()`, `load(file)`, `area()` (anything that differs from area to area),
 *   `idle(callback)`, `later(callback, ms)` and `log(text)`
 * @returns {() => void} stops it
 */
export function warmCreatures({ fighters, load, area, idle, later, log }) {
	const seen = new Set(); // the files of one area; forgotten with it
	const files = [];
	let here = null;
	let stopped = false;
	const attempt = (name, run) => {
		try {
			run();
		} catch (error) {
			log(`${name}: ${error?.message ?? error}`); // the engine will ask again when it needs the file
		}
	};
	const look = () => {
		if (area() !== here) {
			here = area();
			seen.clear();
		}
		const all = fighters().filter(({ anims }) => anims);
		for (const move of MOVES)
			for (const { anims } of all)
				for (const file of filesOf(anims, move)) {
					if (seen.has(file)) continue;
					seen.add(file);
					files.push(file);
				}
	};
	const next = (deadline) => {
		if (stopped) return;
		let pause = PAUSE;
		if (!files.length && deadline.timeRemaining() >= SPARE) {
			attempt("creatures", look);
			if (!files.length) pause = LOOK;
		}
		// bound: each round takes one file from the list
		while (files.length && deadline.timeRemaining() >= SPARE) {
			const file = files.shift();
			attempt(file, () => load(file));
		}
		later(() => idle(next), pause);
	};
	idle(next);
	return () => {
		stopped = true;
	};
}
