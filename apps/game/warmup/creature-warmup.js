// The movements of the party and of the enemies nearby, read while the game has time to spare, so that the
// first blow of a fight does not wait for them (apps/game/docs/how-it-works.md § First blows).
// SPDX-License-Identifier: GPL-2.0-or-later
import { IE, SClassID, Stance, WeaponType } from "@gemrb-js/engine";

/** What the first moments of a fight need, then what a blow or a spell leads to, then the rest. */
export const FIRST_MOVES = [
	Stance.READY,
	Stance.WALK,
	Stance.ATTACK,
	Stance.ATTACK_SLASH,
	Stance.ATTACK_BACKSLASH,
	Stance.ATTACK_JAB,
	Stance.SHOOT,
];
export const NEXT_MOVES = [Stance.CONJURE, Stance.CAST, Stance.DAMAGE, Stance.DIE, Stance.TWITCH];
export const LAST_MOVES = [Stance.AWAKE, Stance.HEAD_TURN];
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
/** Work at a stretch while the game waits for it. */
const SLICE = 100;
/** Pieces whose files are asked for ahead of their turn. */
const ASKED = 48;

/**
 * The animation files one creature uses for one movement, as CharAnimations::GetAnimation names them.
 * Nothing is loaded, nothing in the creature changes, and no die of the game is rolled: where the engine picks one of two
 * files by a throw, both are named (CharAnimations.cpp, AddVHRSuffix).
 * @param {object} anims a CharAnimations
 * @returns {Set<string>}
 */
export function filesOf(anims, move) {
	const sides = move === Stance.HEAD_TURN ? [0, 1] : [0];
	return new Set(sides.flatMap((side) => [...filesWhen(anims, move, side)]));
}

function filesWhen(creature, move, side) {
	const services = Object.create(creature.services ?? null, { randomFlip: { value: () => side } });
	const anims = Object.create(creature, { services: { value: services } });
	const files = new Set();
	const own = anims.getActorPartCount();
	const stance = anims.maybeOverrideStance(move);
	const gear = [];
	const bodies = [anims.ResRefBase];
	if (own > 0 && anims.getTotalPartCount() > own && anims.getSize() !== 0) {
		// who dies drops the armor, and lies there without it
		const bare = anims.AvatarTable?.[anims.AvatarsRowNum]?.Prefixes[0];
		if (bare && (move === Stance.DIE || move === Stance.TWITCH)) bodies.push(bare);
		// the second hand holds nothing beside a weapon for two, and a shield beside one for one
		gear.push([anims.WeaponRef, false], [anims.HelmetRef, false]);
		if (anims.WeaponType !== WeaponType.WEAPON_2H)
			gear.push([anims.OffhandRef, anims.WeaponType !== WeaponType.WEAPON_1H]);
	}
	for (let face = 0; face < 16; face++) {
		let last = null;
		// the worn body last: its names are the ones the gear goes by
		for (const body of bodies.toReversed())
			for (let part = 0; part < own; part++) {
				last = anims.getAnimResRef(stance, face, body, 0, part, {});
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

/** Who is near the party's first member, by distance, without the party. */
export function othersNear(pcs, actors) {
	const lead = pcs[0]?.Pos;
	if (!lead) return [];
	return actors
		.filter((actor) => !pcs.includes(actor))
		.map((actor) => [Math.hypot(actor.Pos.x - lead.x, actor.Pos.y - lead.y), actor])
		.filter(([far]) => far <= NEAR)
		.sort(([a], [b]) => a - b)
		.map(([, actor]) => actor)
		.slice(0, MOST);
}

/** The party, the enemies nearby, and with enemies about also those who stand between: soldiers, guards, allies. */
export function fightersNear(pcs, actors) {
	const evil = (actor) => actor.getStat(IE.IE_EA) >= EVIL;
	const enemies = othersNear(pcs, actors.filter(evil));
	const rest = enemies.length
		? othersNear(
				pcs,
				actors.filter((actor) => !evil(actor)),
			)
		: [];
	return pcs.length ? [...pcs, ...enemies, ...rest].slice(0, MOST) : [];
}

/** The movements of all, everyone's readiness before anybody's blow. */
export function* movesOf(all, load, moves) {
	for (const move of moves)
		for (const { anims } of all)
			if (anims)
				for (const name of filesOf(anims, move))
					yield [name, () => void load(name), [name, SClassID.IE_BAM_CLASS_ID]];
}

/**
 * Bring a file into memory and, if it is packed, unpack it away from the page's thread (UNPACKAHEAD-1).
 * @param {{ willNeed: (ref: string, type: number) => Promise<void> | null, loaded: (ref: string, type: number) => boolean,
 *   read: (ref: string, type: number) => Uint8Array | null, unpackAhead: (stream: Uint8Array) => Promise<void> }} services
 * @returns {(ref: string, type: number) => Promise<void> | null} null when nothing is left to wait for
 */
export function bringer({ willNeed, loaded, read, unpackAhead }) {
	const unpack = (ref, type) => {
		const bytes = read(ref, type);
		const packed = bytes && String.fromCharCode(...bytes.subarray(0, 4)) === "BAMC";
		return packed ? unpackAhead(bytes.subarray(12)) : null; // after the signature and the length
	};
	return (ref, type) => {
		if (type !== SClassID.IE_BAM_CLASS_ID) return willNeed(ref, type);
		if (loaded(ref, type)) return null;
		const coming = willNeed(ref, type);
		return coming ? coming.then(() => unpack(ref, type)) : unpack(ref, type);
	};
}

/**
 * Look around every second and do what is new, while the browser promises enough time for one more file.
 * @param {object} services `plans`, functions that give the pieces of work for the present fighters, the most urgent
 *   first: a name, by which each is done once, what to do, which may return more pieces, and the file it reads, if any;
 *   `willNeed(ref, type)` brings such a file into memory in the background: a promise, or null when it is there;
 *   `area()` (anything that differs from area to area), `idle(callback)`, `later(callback, ms)` and `log(text)`
 * @returns {{ stop: () => void, hurry: (ms: number, now?: () => number) => Promise<number> }} `hurry` does what it can
 *   in that time without waiting for idle moments, while the game's clock stands still, and gives the pieces left
 */
export function warmFights({ plans, willNeed = () => null, area, idle, later, log }) {
	const seen = new Set(); // the names of one area; forgotten with it
	const pieces = [];
	let here = null;
	let stopped = false;
	const attempt = (name, run) => {
		try {
			return run() ?? [];
		} catch (error) {
			log(`${name}: ${error?.message ?? error}`); // the engine will ask again when it needs the file
			return [];
		}
	};
	/** What a piece leads to is as urgent as the piece was, so it goes first. */
	const add = (found, first = false) => {
		const fresh = [];
		for (const [name, run, file] of found) {
			if (seen.has(name)) continue;
			seen.add(name);
			fresh.push({ name, run, file, ready: !file });
		}
		if (first) pieces.unshift(...fresh);
		else pieces.push(...fresh);
	};
	/** Ask for the files of the next pieces, and find the first one that needs no waiting. */
	const nextReady = (hasTime) => {
		for (const piece of pieces.slice(0, ASKED)) {
			if (!piece.file) continue;
			if (!hasTime()) break;
			const [ref, type] = piece.file;
			piece.file = null;
			let coming = null;
			attempt(piece.name, () => {
				coming = willNeed(ref, type);
			});
			const ready = () => {
				piece.ready = true;
			};
			if (coming)
				coming.catch((error) => log(`${piece.name}: ${error?.message ?? error}`)).then(ready);
			else ready();
		}
		return pieces.findIndex((piece, i) => i < ASKED && piece.ready);
	};
	const take = (index) => {
		const [{ name, run }] = pieces.splice(index, 1);
		attempt(name, () => add(attempt(name, run), true));
	};
	const look = () => {
		if (area() !== here) {
			here = area();
			seen.clear();
			pieces.length = 0; // nobody there needs them now
		}
		for (const plan of plans) add(plan());
	};
	const next = (deadline) => {
		if (stopped) return;
		let pause = PAUSE;
		if (!pieces.length && deadline.timeRemaining() >= SPARE) {
			attempt("fighters", look);
			if (!pieces.length) pause = LOOK;
		}
		const hasTime = () => deadline.timeRemaining() >= SPARE;
		// bound: each round takes one piece. A piece adds only names not seen in this area, and those are finite.
		for (let i = nextReady(hasTime); i >= 0 && hasTime(); i = nextReady(hasTime)) take(i);
		later(() => idle(next), pause);
	};
	idle(next);
	const hurry = async (ms, now = () => performance.now()) => {
		const end = now() + ms;
		attempt("fighters", look);
		// bound: the time ends it, also when a file never comes
		while (!stopped && pieces.length && now() < end) {
			const pause = Math.min(end, now() + SLICE);
			const hasTime = () => now() < pause;
			for (let i = nextReady(hasTime); i >= 0 && hasTime(); i = nextReady(hasTime)) take(i);
			await new Promise((resolve) => later(resolve, 0)); // the page draws and answers in between
		}
		return pieces.length;
	};
	return {
		hurry,
		stop() {
			stopped = true;
		},
	};
}
