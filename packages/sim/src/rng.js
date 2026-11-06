// Deterministic RNGs for the sim. The engine must never call Math.random;
// every randomness source is injected (plan: "injected RNG") so golden
// traces reproduce bit-for-bit.
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * 32-bit xorshift (the classic Marsaglia generator) — small, fast, good
 * enough for sim work and identical across JS engines.
 * @param {number} seed nonzero 32-bit seed
 */
export function createRng(seed = 0x9e3779b9) {
	let s = seed >>> 0 || 0x1;
	return function rng() {
		s ^= s << 13;
		s >>>= 0;
		s ^= s >>> 17;
		s ^= s << 5;
		s >>>= 0;
		return s / 0x100000000;
	};
}

/**
 * core->Roll(dice, sides, bonus): `dice` throws of `sides`-sided dice plus
 * a constant bonus (bonus is NOT multiplied — GemRB adds it once).
 * @param {() => number} rng
 * @param {number} dice
 * @param {number} sides
 * @param {number} [bonus]
 */
export function roll(rng, dice, sides, bonus = 0) {
	let total = bonus;
	for (let i = 0; i < dice; i++) total += 1 + Math.floor(rng() * sides);
	return total;
}
