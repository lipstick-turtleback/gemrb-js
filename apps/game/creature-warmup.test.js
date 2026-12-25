// SPDX-License-Identifier: GPL-2.0-or-later
// The movements of a fight read in idle time (docs/engine/mechanics/presentation/rendering.md § First blows).
import assert from "node:assert/strict";
import test from "node:test";
import { IE, Stance, WeaponType } from "@grb/engine";
import { fightersNear, filesOf, movesOf, warmFights } from "./creature-warmup.js";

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

test("the party comes first, then the enemies nearby, the nearest first; townspeople do not", () => {
	const actor = (x, ea) => ({ Pos: { x, y: 0 }, getStat: (id) => (id === IE.IE_EA ? ea : 0) });
	const [far, near, town, away] = [
		actor(900, 255),
		actor(50, 255),
		actor(10, 128),
		actor(9000, 255),
	];
	const pcs = [actor(0, 2), actor(5, 2)];
	assert.deepEqual(fightersNear(pcs, [...pcs, far, near, town, away]), [...pcs, near, far]);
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
	const stop = warmFights({
		plans: [() => movesOf(fighters(), read), ...more.map((plan) => () => plan(read))],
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
	const first = Stance.AWAKE;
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

test("other work follows the movements, and a piece may lead to more, each name once", () => {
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
	assert.equal(loaded.at(-1), "cry");
	assert.ok(loaded.length > 5);
});
