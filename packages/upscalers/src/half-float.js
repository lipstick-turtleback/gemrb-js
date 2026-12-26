// SPDX-License-Identifier: MIT

/** Half floats by hand: Float16Array is too new for some browsers. */
export function fromHalf(bits) {
	const sign = bits & 0x8000 ? -1 : 1;
	const [exponent, part] = [(bits >> 10) & 31, bits & 1023];
	if (exponent === 0) return sign * part * 2 ** -24;
	return sign * (1 + part / 1024) * 2 ** (exponent - 15);
}
