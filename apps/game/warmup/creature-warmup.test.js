// SPDX-License-Identifier: GPL-2.0-or-later
// The movements of a fight read in idle time (apps/game/docs/how-it-works.md § First blows).
import assert from "node:assert/strict";
import test from "node:test";
import { IE, SClassID, Stance, WeaponType } from "@gemrb-js/engine";
import {
	bringer,
	FIRST_MOVES,
	fightersNear,
	filesOf,
	LAST_MOVES,
	movesOf,
	othersNear,
	warmFights,
} from "./creature-warmup.js";

/** A creature with a file for each movement and side, as many of the game's have. */
const anims = (base, more = {}) => ({
	ResRefBase: base,
	getActorPartCount: () => 1,
	getTotalPartCount: () => (more.WeaponRef ? 4 : 1),
	getSize: () => "S",
	maybeOverrideStance: (stance) => (stance === Stance.READY ? Stance.AWAKE : stance),
	getAnimResRef: (stance, face, ref) => ({
		dest: `${ref}${stance}${face > 8 ? "E" : ""}`,
		cycle: face,
		equipData: { Suffix: stance },
	}),
	getEquipmentResRef: (ref, offhand, _dest, _cycle, { Suffix }) => ({
		dest: `WQ${ref}${offhand ? "O" : ""}${Suffix}`,
	}),
	...more,
});

test("the files of a movement are named by the engine's own rules, each once", () => {
	assert.deepEqual(
		[...filesOf(anims("OGR"), Stance.DIE)],
		[`OGR${Stance.DIE}`, `OGR${Stance.DIE}E`],
	);
	assert.deepEqual([...filesOf(anims("OGR"), Stance.READY)][0], `OGR${Stance.AWAKE}`, "overridden");
	assert.equal(filesOf(anims("", { getAnimResRef: () => ({ dest: "" }) }), Stance.DIE).size, 0);
	assert.equal(filesOf(anims("X", { getActorPartCount: () => -1 }), Stance.DIE).size, 0);
});

test("where the engine throws for one of two files both are read, and no die of the game is rolled", () => {
	const turning = anims("CHF", {
		services: { randomFlip: () => assert.fail("a die of the game"), other: 7 },
		getAnimResRef(stance) {
			assert.equal(this.services.other, 7);
			return { dest: `CHF${stance}${this.services.randomFlip() ? "G12" : "G18"}` };
		},
	});
	const turn = Stance.HEAD_TURN;
	assert.deepEqual([...filesOf(turning, turn)].sort(), [`CHF${turn}G12`, `CHF${turn}G18`]);
	assert.deepEqual([...filesOf(turning, Stance.WALK)], [`CHF${Stance.WALK}G18`]);
});

test("weapons, helmets and what the second hand may hold come with the body", () => {
	const armed = (WeaponType) =>
		[
			...filesOf(
				anims("CHF", { WeaponRef: "AX", HelmetRef: "J2", OffhandRef: "D1", WeaponType }),
				Stance.DIE,
			),
		].filter((name) => name.startsWith("WQ"));
	const own = [`WQAX${Stance.DIE}`, `WQJ2${Stance.DIE}`];
	assert.deepEqual(armed(WeaponType.WEAPON_1H), [...own, `WQD1${Stance.DIE}`]);
	assert.deepEqual(armed(WeaponType.WEAPON_2W), [...own, `WQD1O${Stance.DIE}`]);
	assert.deepEqual(armed(WeaponType.WEAPON_2H), own);
});

test("who dies drops the armor, so the body without it is read too", () => {
	const worn = { WeaponRef: "AX", AvatarsRowNum: 0, AvatarTable: [{ Prefixes: ["CHF1", "CHF2"] }] };
	const names = (move, more = worn) => [...filesOf(anims("CHF2", more), move)];
	for (const move of [Stance.DIE, Stance.TWITCH]) {
		assert.ok(names(move).includes(`CHF1${move}`));
		assert.ok(names(move).includes(`CHF2${move}`));
	}
	assert.ok(!names(Stance.WALK).some((name) => name.startsWith("CHF1")));
	assert.ok(!names(Stance.DIE, { ...worn, WeaponRef: "" }).some((name) => name.startsWith("CHF1")));
});

test("the party comes first, then the enemies nearby, the nearest first, then who stands between them", () => {
	const actor = (x, ea) => ({ Pos: { x, y: 0 }, getStat: (id) => (id === IE.IE_EA ? ea : 0) });
	const [far, near, town, away] = [
		actor(900, 255),
		actor(50, 255),
		actor(10, 128),
		actor(9000, 255),
	];
	const pcs = [actor(0, 2), actor(5, 2)];
	assert.deepEqual(fightersNear(pcs, [...pcs, far, near, town, away]), [...pcs, near, far, town]);
	assert.deepEqual(fightersNear(pcs, [...pcs, town, away]), pcs, "townspeople alone do not fight");
	assert.deepEqual(othersNear(pcs, [...pcs, far, near, town, away]), [town, near, far]);
	assert.deepEqual(othersNear([], [near]), []);
	assert.deepEqual(fightersNear([], [near]), []);
	assert.equal(fightersNear(pcs, Array(100).fill(near)).length, 24);
});

function run({ fighters, turns, spare = () => 10, load, area, stopAt = Infinity, more = [] }) {
	const [queue, pauses, logged, loaded] = [[], [], [], []];
	let turn = 0;
	const read = (file) => {
		loaded.push(file);
		load?.(file);
	};
	const { stop } = warmFights({
		plans: [
			() => movesOf(fighters(), read, FIRST_MOVES),
			...more.map((plan) => () => plan(read)),
			() => movesOf(fighters(), read, LAST_MOVES),
		],
		area: () => area?.(turn),
		idle: (callback) => queue.push(() => callback({ timeRemaining: () => spare(turn, loaded) })),
		later: (callback, ms) => {
			pauses.push(ms);
			queue.push(callback);
		},
		log: (text) => logged.push(text),
	});
	for (; turn < turns; turn++) {
		if (turn === stopAt) stop();
		queue.shift()?.();
	}
	return { queue, pauses, logged, loaded };
}

test("every fighter's readiness comes before anyone's next movement, and each file once", () => {
	const fighters = () => [{ anims: anims("A") }, { anims: anims("B") }, { anims: null }];
	const { loaded, pauses } = run({ fighters, turns: 8 });
	const first = Stance.AWAKE; // readiness looks like it here
	assert.deepEqual(loaded.slice(0, 4), [`A${first}`, `A${first}E`, `B${first}`, `B${first}E`]);
	assert.equal(new Set(loaded).size, loaded.length);
	assert.equal(pauses.at(-1), 1000, "nothing new: look again in a second");
});

test("a file is started only while there is time, and the rest waits", () => {
	const fighters = () => [{ anims: anims("A") }];
	assert.deepEqual(run({ fighters, turns: 20, spare: () => 3 }).loaded, []);
	const one = run({
		fighters,
		turns: 3,
		spare: (turn, loaded) => (loaded.length > turn / 2 ? 0 : 10),
	});
	assert.equal(one.loaded.length, 2, "one for each idle moment");
});

test("another area is looked at anew, a broken file is logged, and stopping ends it", () => {
	const fighters = () => [{ anims: anims("A") }];
	const again = run({ fighters, turns: 8, area: (turn) => (turn < 4 ? 1 : 2) }).loaded;
	assert.equal(again.length, 2 * new Set(again).size);
	const broken = run({
		fighters,
		turns: 2,
		load: (file) => {
			if (file.endsWith("E")) throw new Error("cannot read it");
		},
	});
	assert.match(broken.logged[0], /^A\d+E: cannot read it$/);
	assert.ok(broken.loaded.length > 3, "the others are still read");
	const lost = run({
		fighters: () => {
			throw new Error("no area");
		},
		turns: 4,
	});
	assert.deepEqual(lost.logged, ["fighters: no area", "fighters: no area"]);
	const stopped = run({ fighters, turns: 9, stopAt: 0 });
	assert.deepEqual([stopped.loaded, stopped.queue], [[], []]);
});

test("other work goes between the first movements and the last, and a piece may lead to more, each name once", () => {
	const plan = (read) => [
		[
			"shot",
			() => [
				["puff", () => void read("puff")],
				["shot", () => assert.fail("twice")],
			],
		],
		["puff", () => assert.fail("already listed")],
	];
	const fighters = () => [{ anims: anims("A") }];
	const only = run({ fighters: () => [], turns: 6, more: [(read) => plan(read).slice(0, 1)] });
	assert.deepEqual(only.loaded, ["puff"]);
	const { loaded } = run({
		fighters,
		turns: 6,
		more: [(read) => [["cry", () => void read("cry")]]],
	});
	const cry = loaded.indexOf("cry");
	assert.ok(
		loaded.indexOf(`A${Stance.ATTACK}`) < cry && cry < loaded.indexOf(`A${Stance.HEAD_TURN}`),
	);
});

/** Pieces with files, a host that brings them when told, and a clock that goes on with each piece done. */
function held(names, { late = [], broken = [], cost = 10 } = {}) {
	const [asked, done, logged] = [[], [], []];
	const arrive = new Map();
	let clock = 0;
	const fights = warmFights({
		plans: [
			() =>
				names.map((name) => [
					name,
					() => {
						done.push(name);
						clock += cost;
						return name === "spell" ? [["glow", () => void done.push("glow"), ["glow", 1]]] : [];
					},
					[name, 1],
				]),
		],
		willNeed: (name) => {
			asked.push(name);
			if (broken.includes(name)) return Promise.reject(new Error("no connection"));
			return late.includes(name) ? new Promise((resolve) => arrive.set(name, resolve)) : null;
		},
		area: () => 1,
		idle: () => {}, // the page is never idle here
		later: (callback) => {
			clock++;
			setImmediate(callback);
		},
		log: (text) => logged.push(text),
	});
	return { fights, now: () => clock, asked, done, logged, arrive };
}

test("while the clock stands still the most urgent work is done without waiting for idle moments", async () => {
	const { fights, now, done } = held(["a", "spell", "b"]);
	assert.equal(await fights.hurry(500, now), 0);
	assert.deepEqual(done, ["a", "spell", "glow", "b"], "what a piece leads to comes right after it");
	assert.ok(now() < 100, "and it ends when nothing is left");
});

test("the hold ends with its time, with files missing too, and says how much is left", async () => {
	const many = held(Array.from({ length: 200 }, (_, i) => `f${i}`));
	assert.equal(await many.fights.hurry(500, many.now), 200 - many.done.length);
	assert.ok(many.done.length >= 45 && many.done.length <= 51, `${many.done.length}`);
	const stuck = held(["a", "b"], { late: ["a", "b"] });
	assert.equal(await stuck.fights.hurry(50, stuck.now), 2);
	assert.deepEqual(stuck.done, []);
	const stopped = held(["a"]);
	stopped.fights.stop();
	assert.equal(await stopped.fights.hurry(500, stopped.now), 1);
});

test("files are asked for together, and a late or lost one does not hold up the others", async () => {
	const { fights, now, asked, done, logged, arrive } = held(["a", "b", "c"], {
		late: ["a"],
		broken: ["b"],
	});
	const end = fights.hurry(300, now);
	setImmediate(() => setImmediate(() => setImmediate(() => arrive.get("a")())));
	assert.equal(await end, 0);
	assert.deepEqual(asked, ["a", "b", "c"]);
	assert.equal(done[0], "c");
	assert.deepEqual([...done].sort(), ["a", "b", "c"], "the lost one is read in the ordinary way");
	assert.deepEqual(logged, ["b: no connection"]);
	const names = Array.from({ length: 60 }, (_, i) => `f${i}`);
	const far = held(names, { late: names });
	await far.fights.hurry(20, far.now);
	assert.equal(far.asked.length, 48, "not more than this at a time");
});

test("a movement names its file, so that it can be asked for", () => {
	const [[name, , file]] = movesOf([{ anims: anims("A") }], () => {}, FIRST_MOVES);
	assert.deepEqual(file, [name, SClassID.IE_BAM_CLASS_ID]);
});

test("UNPACKAHEAD-1: a packed picture is unpacked ahead once its bytes are here, and nothing else is", async () => {
	const BAM = SClassID.IE_BAM_CLASS_ID;
	const packed = Uint8Array.from(
		[..."BAMCV1  "].map((c) => c.charCodeAt(0)).concat(9, 0, 0, 0, 7, 8),
	);
	const files = { PACKED: packed, PLAIN: Uint8Array.from([66, 65, 77, 32, 86]), SOUND: packed };
	const log = [];
	const coming = new Set(["PACKED"]);
	const bring = bringer({
		willNeed: (ref) =>
			coming.delete(ref) ? Promise.resolve().then(() => void log.push("here")) : null,
		loaded: (ref) => ref === "LOADED",
		read: (ref) => files[ref] ?? null,
		unpackAhead: async (stream) => void log.push([...stream]),
	});
	await bring("PACKED", BAM);
	assert.deepEqual(log, ["here", [7, 8]]);
	await bring("PACKED", BAM);
	assert.deepEqual(log.at(-1), [7, 8], "also when the bytes were here before");
	for (const ref of ["LOADED", "PLAIN", "MISSING"]) assert.equal(bring(ref, BAM), null);
	assert.equal(bring("SOUND", SClassID.IE_WAV_CLASS_ID), null);
	assert.equal(log.length, 3);
});
