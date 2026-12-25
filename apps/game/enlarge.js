// Pictures at twice the size by the xBR rules, which need no graphics card (owner request 2026-12-23;
// docs/engine/mechanics/presentation/rendering.md § Creature edges).
// SPDX-License-Identifier: GPL-2.0-or-later

const PAD = 2;
let room = 0;
/** What `enlarge` compares, a value for each pixel: the whole pixel, brightness, two hues, opacity. */
let all = new Uint32Array(0);
let Y = new Float32Array(0);
let U = Y;
let V = Y;
let A = Y;

const far = (a, b) =>
	all[a] === all[b]
		? 0
		: 48 * (Math.abs(Y[a] - Y[b]) + Math.abs(A[a] - A[b])) +
			7 * Math.abs(U[a] - U[b]) +
			6 * Math.abs(V[a] - V[b]);
const same = (a, b) => far(a, b) < 15 * 48;
/** 1 for the same colour, 0 from twice the distance that still counts as the same. */
const near = (a, b) => (A[a] === A[b] ? Math.max(0, 1 - far(a, b) / (30 * 48)) : 0);

/**
 * Read `rgba` with a border of two pixels, so that no neighbour has to be checked for. It is clear, but a
 * `piece` goes on there like its edge: a dragon is drawn in several, and any that ended would leave a gap.
 */
function measure(rgba, w, h, piece) {
	const W = w + 2 * PAD;
	const size = W * (h + 2 * PAD);
	if (size > room) {
		room = size;
		all = new Uint32Array(size);
		[Y, U, V, A] = [0, 1, 2, 3].map(() => new Float32Array(size));
	} else for (const plane of [all, Y, U, V, A]) plane.fill(0, 0, size);
	const whole = new Uint32Array(rgba.buffer, rgba.byteOffset, w * h);
	for (let y = 0, i = 0; y < h; y++) {
		for (let x = 0, o = (y + PAD) * W + PAD; x < w; x++, i++, o++) {
			if (!whole[i]) continue;
			const r = rgba[i * 4];
			const g = rgba[i * 4 + 1];
			const b = rgba[i * 4 + 2];
			all[o] = whole[i];
			Y[o] = 0.299 * r + 0.587 * g + 0.114 * b;
			U[o] = -0.169 * r - 0.331 * g + 0.5 * b;
			V[o] = 0.5 * r - 0.419 * g - 0.081 * b;
			A[o] = rgba[i * 4 + 3];
		}
	}
	for (const plane of piece ? [all, Y, U, V, A] : []) {
		for (let y = PAD; y < h + PAD; y++) {
			plane.fill(plane[y * W + PAD], y * W, y * W + PAD);
			plane.fill(plane[(y + 1) * W - PAD - 1], (y + 1) * W - PAD, (y + 1) * W);
		}
		for (let k = 0; k < PAD; k++) {
			plane.copyWithin(k * W, PAD * W, (PAD + 1) * W);
			plane.copyWithin((h + PAD + k) * W, (h + PAD - 1) * W, (h + PAD) * W);
		}
	}
	return W;
}

/** Where a measured pixel is in the picture itself; one of the border is where it was copied from. */
const placeOf = (o, w, h, W) => {
	const x = Math.min(w - 1, Math.max(0, (o % W) - PAD));
	return (Math.min(h - 1, Math.max(0, ((o / W) | 0) - PAD)) * w + x) * 4;
};

/** Lay `share` of the colour `from` over the pixel `at` of `out`, each by what it covers. */
function mix(out, at, rgba, from, share) {
	const a = from < 0 ? 0 : rgba[from + 3] * share;
	const b = out[at + 3] * (1 - share);
	const sum = a + b;
	if (a > 0)
		for (let c = 0; c < 3; c++)
			out[at + c] = Math.round((rgba[from + c] * a + out[at + c] * b) / sum);
	out[at + 3] = Math.round(sum);
}

/**
 * The part of pixel `e` that lies towards `f`, `g` and `i`: between them, as far as they are alike.
 * Shading flows on, and a real edge stays one.
 */
function shade(out, at, rgba, [w, h, W], e, f, g, i) {
	if (all[e] === all[f] && all[e] === all[g] && all[e] === all[i]) return;
	const nf = near(e, f) * 3;
	const ng = near(e, g) * 3;
	const ni = near(e, i);
	const sum = 9 + nf + ng + ni;
	const pe = placeOf(e, w, h, W);
	const pf = placeOf(f, w, h, W);
	const pg = placeOf(g, w, h, W);
	const pi = placeOf(i, w, h, W);
	for (let c = 0; c < 3; c++)
		out[at + c] = Math.round(
			(9 * rgba[pe + c] +
				(nf && nf * rgba[pf + c]) +
				(ng && ng * rgba[pg + c]) +
				(ni && ni * rgba[pi + c])) /
				sum,
		);
}

/**
 * A picture at twice its size by the xBR rules (Hyllian, 2011): where the pixels around a corner
 * form a slope, the corner takes the colour from across it, more or less by how steep it is.
 * Transparency counts as a colour, so the outline follows the same rules. Between colours that are
 * alike there is no edge to follow, only shading to continue.
 * @param {Uint8Array} rgba clear pixels are all zero
 * @param {boolean} [piece] the picture goes on past its border
 */
export function enlarge(rgba, w, h, piece = false) {
	const W = measure(rgba, w, h, piece);
	const dims = [w, h, W];
	const out = new Uint8Array(w * h * 16);
	const whole = new Uint32Array(out.buffer);
	const line = 2 * w;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const E = (y + PAD) * W + x + PAD;
			const e = all[E];
			// A corner is cut only between two neighbours that differ from the pixel: most clear ones are done here.
			if (!e && (!(all[E - 1] || all[E + 1]) || !(all[E - W] || all[E + W]))) continue;
			const o = y * 2 * line + x * 2;
			whole[o] = whole[o + 1] = whole[o + line] = whole[o + line + 1] = e;
			if (e) {
				if (
					e === all[E - 1] &&
					e === all[E + 1] &&
					e === all[E - W] &&
					e === all[E + W] &&
					e === all[E - W - 1] &&
					e === all[E - W + 1] &&
					e === all[E + W - 1] &&
					e === all[E + W + 1]
				)
					continue;
				shade(out, o * 4, rgba, dims, E, E - 1, E - W, E - W - 1);
				shade(out, (o + 1) * 4, rgba, dims, E, E + 1, E - W, E - W + 1);
				shade(out, (o + line) * 4, rgba, dims, E, E - 1, E + W, E + W - 1);
				shade(out, (o + line + 1) * 4, rgba, dims, E, E + 1, E + W, E + W + 1);
			}
			// The four corners are one rule, turned: `r` is a step to the right, `d` a step down.
			for (let turn = 0; turn < 4; turn++) {
				const r = turn === 0 ? 1 : turn === 1 ? W : turn === 2 ? -1 : -W;
				const d = turn === 0 ? W : turn === 1 ? -1 : turn === 2 ? -W : 1;
				const F = E + r;
				const H = E + d;
				const right = turn === 0 || turn === 3 ? 1 : 0;
				const low = turn < 2 ? 1 : 0;
				const corner = (o + low * line + right) * 4;
				if (e === all[F] || e === all[H]) continue;
				const B = E - d;
				const D = E - r;
				const C = B + r;
				const G = H - r;
				const I = H + r;
				const along = far(E, C) + far(E, G) + far(I, H + d) + far(I, F + r) + 4 * far(H, F);
				const across = far(H, D) + far(H, I + d) + far(F, I + r) + far(F, B) + 4 * far(E, I);
				if (along > across) continue;
				const P = far(E, F) <= far(E, H) ? F : H;
				if (same(E, P)) continue;
				const from = all[P] ? placeOf(P, w, h, W) : -1;
				const slope =
					along < across &&
					((!same(F, B) && !same(F, C)) ||
						(!same(H, D) && !same(H, G)) ||
						(same(E, I) &&
							((!same(F, F + r) && !same(F, I + r)) || (!same(H, H + d) && !same(H, I + d)))) ||
						same(E, G) ||
						same(E, C));
				const ke = slope ? far(F, G) : 1;
				const ki = slope ? far(H, C) : 1;
				const flat = ke * 2 <= ki && e !== all[G] && all[D] !== all[G];
				const steep = ke >= ki * 2 && e !== all[C] && all[B] !== all[C];
				mix(out, corner, rgba, from, flat && steep ? 0.875 : flat || steep ? 0.75 : 0.5);
				// the two output pixels beside the corner: back along `r`, and back along `d`
				const turned = turn & 1;
				const back = (o + (turned ? 1 - low : low) * line + (turned ? right : 1 - right)) * 4;
				const up = (o + (turned ? low : 1 - low) * line + (turned ? 1 - right : right)) * 4;
				if (flat) mix(out, back, rgba, from, 0.25);
				if (steep) mix(out, up, rgba, from, 0.25);
			}
		}
	}
	return out;
}
