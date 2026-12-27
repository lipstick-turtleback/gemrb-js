/**
 * Paints a shadow the way the artists did: the thing's own shape, moved, in one dark color, below the thing. Since it is painted here,
 * the right answer is known for every pixel.
 */
// SPDX-License-Identifier: GPL-2.0-or-later

/** How light a picture is, 0 to 255. */
function lightOf(rgba) {
	let [sum, count] = [0, 0];
	for (let i = 0; i < rgba.length; i += 4) {
		if (!rgba[i + 3]) continue;
		sum += (rgba[i] + rgba[i + 1] + rgba[i + 2]) / 3;
		count++;
	}
	return count ? sum / count : 0;
}

/**
 * A color as the games have them. Of 1,389 icons of Baldur's Gate II 41% have a pure black shadow, 48% one that is up to 15 of 255 light,
 * and 11% a lighter one, most of these up to 40. Hardly one is a pure gray: 24, 16, 16 or 33, 33, 24. It is always much darker than the thing.
 */
function inkOfTheGames(light, { between, chance }) {
	if (chance(0.5)) return [0, 0, 0]; // one in five gets uneven below, so 40% stay pure black
	const own = Math.min(chance(0.8) ? between(1, 15) : between(15, 45), light / 2);
	return [1, 2, 3].map(() => Math.round(own * between(0.6, 1.4)));
}

/** Where it falls and in which color. Nearly all icons have it at the lower right. */
function chooseShadow(rgba, { isDrawn, isLeft, isLowerRight, isTaught }, random) {
	const { between, chance, whole } = random;
	let [dx, dy] = isLeft ? [whole(-14, -2), whole(-2, 8)] : [whole(0, 12), whole(1, 12)];
	let ink = chance(0.7) ? [0, 0, 0] : [whole(0, 40), whole(0, 40), whole(0, 40)];
	const light = lightOf(rgba);
	if (isTaught) ink = inkOfTheGames(light, random);
	if (!isDrawn) return { dx, dy, ink };
	// what a shadow is should not hang on the lower right alone; of two dark things, though, only the place tells which one it is, and
	// a thread can be dark beside a bright stone
	if (!isLowerRight && light > 50 && chance(0.5)) {
		const [angle, far] = [between(0, 2 * Math.PI), between(2, 15)];
		[dx, dy] = [Math.cos(angle), Math.sin(angle)].map((part) => Math.round(far * part));
	}
	// gems have lighter ones, gray or in a color, but always much darker than the thing
	if (chance(0.3)) {
		const own = between(0.2, 1) * Math.min(110, light * 0.45);
		const tone = chance(0.4) ? [1, 1, 1] : [1, 2, 3].map(() => between(0.5, 1));
		ink = tone.map((c) => Math.round(c * own));
	}
	return { dx, dy, ink };
}

/**
 * @param {Uint8Array} rgba a thing on a picture of `side` pixels; the shadow is painted on it
 * @param {{isDrawn: boolean, isLeft: boolean, isLowerRight: boolean, isTaught?: boolean}} kind drawn things have shadows of more kinds; `isLeft` lets it fall to
 *   the left, and `isLowerRight` keeps it from falling to other sides. `isTaught` gives it a color as the games have them; the pictures of the test
 *   stay as they were, so that marks can be compared
 * @returns {Uint8Array} 1 for each pixel of the shadow
 */
export function castShadow(rgba, side, kind, random) {
	const { between, chance, whole } = random;
	const label = new Uint8Array(side * side);
	if (chance(0.2)) return label; // some have none
	const { dx, dy, ink } = chooseShadow(rgba, kind, random);
	const rim = chance(0.5) ? between(0, 0.5) : 0;
	const uneven = chance(0.2) ? whole(1, 8) : 0;
	const thing = Uint8Array.from(label, (_, i) => (rgba[i * 4 + 3] ? 1 : 0));
	const falls = (x, y) => {
		const [u, v] = [x - dx, y - dy];
		return u >= 0 && v >= 0 && u < side && v < side && thing[v * side + u] === 1;
	};
	for (let y = 0, i = 0; y < side; y++)
		for (let x = 0; x < side; x++, i++) {
			if (thing[i] || !falls(x, y)) continue;
			label[i] = 1;
			const isEdge = !falls(x + 1, y) || !falls(x, y + 1) || !falls(x - 1, y) || !falls(x, y - 1);
			const more = isEdge && chance(rim) ? whole(10, 60) : uneven ? whole(0, uneven) : 0;
			for (let c = 0; c < 3; c++) rgba[i * 4 + c] = ink[c] + more;
			rgba[i * 4 + 3] = 255;
		}
	return label;
}
