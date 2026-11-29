// SDL_blendmode — SDL2 blend modes, SDL_ComposeCustomBlendMode encoding and the
// built-in modes' factor decomposition (SDL_render.c SDL_BLENDMODE_*_FULL, SDL ≥ 2.0.12).
// SPDX-License-Identifier: GPL-2.0-or-later

export const SDL_BLENDMODE_NONE = 0x00000000;
export const SDL_BLENDMODE_BLEND = 0x00000001;
export const SDL_BLENDMODE_ADD = 0x00000002;
export const SDL_BLENDMODE_MOD = 0x00000004;
export const SDL_BLENDMODE_MUL = 0x00000008;
export const SDL_BLENDMODE_INVALID = 0x7fffffff;

export const SDL_BLENDOPERATION_ADD = 0x1;
export const SDL_BLENDOPERATION_SUBTRACT = 0x2;
export const SDL_BLENDOPERATION_REV_SUBTRACT = 0x3;
export const SDL_BLENDOPERATION_MINIMUM = 0x4;
export const SDL_BLENDOPERATION_MAXIMUM = 0x5;

export const SDL_BLENDFACTOR_ZERO = 0x1;
export const SDL_BLENDFACTOR_ONE = 0x2;
export const SDL_BLENDFACTOR_SRC_COLOR = 0x3;
export const SDL_BLENDFACTOR_ONE_MINUS_SRC_COLOR = 0x4;
export const SDL_BLENDFACTOR_SRC_ALPHA = 0x5;
export const SDL_BLENDFACTOR_ONE_MINUS_SRC_ALPHA = 0x6;
export const SDL_BLENDFACTOR_DST_COLOR = 0x7;
export const SDL_BLENDFACTOR_ONE_MINUS_DST_COLOR = 0x8;
export const SDL_BLENDFACTOR_DST_ALPHA = 0x9;
export const SDL_BLENDFACTOR_ONE_MINUS_DST_ALPHA = 0xa;

/** SDL_ComposeCustomBlendMode (SDL_render.c SDL_COMPOSE_BLENDMODE bit layout). */
export function SDL_ComposeCustomBlendMode(
	srcColorFactor,
	dstColorFactor,
	colorOperation,
	srcAlphaFactor,
	dstAlphaFactor,
	alphaOperation,
) {
	return (
		(colorOperation |
			(srcColorFactor << 4) |
			(dstColorFactor << 8) |
			(alphaOperation << 16) |
			(srcAlphaFactor << 20) |
			(dstAlphaFactor << 24)) >>>
		0
	);
}

const F = {
	ZERO: SDL_BLENDFACTOR_ZERO,
	ONE: SDL_BLENDFACTOR_ONE,
	SRC_COLOR: SDL_BLENDFACTOR_SRC_COLOR,
	SRC_ALPHA: SDL_BLENDFACTOR_SRC_ALPHA,
	ONE_MINUS_SRC_ALPHA: SDL_BLENDFACTOR_ONE_MINUS_SRC_ALPHA,
	DST_COLOR: SDL_BLENDFACTOR_DST_COLOR,
	DST_ALPHA: SDL_BLENDFACTOR_DST_ALPHA,
};
const ADD = SDL_BLENDOPERATION_ADD;

/** SDL_BLENDMODE_*_FULL (SDL_render.c). */
const FULL = new Map([
	[SDL_BLENDMODE_NONE, SDL_ComposeCustomBlendMode(F.ONE, F.ZERO, ADD, F.ONE, F.ZERO, ADD)],
	[
		SDL_BLENDMODE_BLEND,
		SDL_ComposeCustomBlendMode(
			F.SRC_ALPHA,
			F.ONE_MINUS_SRC_ALPHA,
			ADD,
			F.ONE,
			F.ONE_MINUS_SRC_ALPHA,
			ADD,
		),
	],
	[SDL_BLENDMODE_ADD, SDL_ComposeCustomBlendMode(F.SRC_ALPHA, F.ONE, ADD, F.ZERO, F.ONE, ADD)],
	[SDL_BLENDMODE_MOD, SDL_ComposeCustomBlendMode(F.ZERO, F.SRC_COLOR, ADD, F.ZERO, F.ONE, ADD)],
	[
		SDL_BLENDMODE_MUL,
		SDL_ComposeCustomBlendMode(
			F.DST_COLOR,
			F.ONE_MINUS_SRC_ALPHA,
			ADD,
			F.DST_ALPHA,
			F.ONE_MINUS_SRC_ALPHA,
			ADD,
		),
	],
]);

/**
 * Decompose a blend mode (built-in or composed) into its six fields, the form every
 * backend consumes (one shared frozen object per mode). Returns null for an invalid mode.
 * @returns {{srcColor:number,dstColor:number,colorOp:number,srcAlpha:number,dstAlpha:number,alphaOp:number}|null}
 */
export function blendModeFactors(mode) {
	const key = mode >>> 0;
	if (factorCache.has(key)) return factorCache.get(key);
	const out = decompose(key);
	factorCache.set(key, out);
	return out;
}

// one frozen factor object per mode: backends batch draws by blend identity
const factorCache = new Map();

function decompose(mode) {
	const full = FULL.get(mode) ?? mode;
	const out = {
		colorOp: full & 0xf,
		srcColor: (full >>> 4) & 0xf,
		dstColor: (full >>> 8) & 0xf,
		alphaOp: (full >>> 16) & 0xf,
		srcAlpha: (full >>> 20) & 0xf,
		dstAlpha: (full >>> 24) & 0xf,
	};
	if (
		!out.colorOp ||
		!out.srcColor ||
		!out.dstColor ||
		!out.alphaOp ||
		!out.srcAlpha ||
		!out.dstAlpha
	)
		return null;
	return Object.freeze(out);
}

/** True when the mode needs blending at all (NONE is a straight copy). */
export const isBlending = (mode) => mode >>> 0 !== SDL_BLENDMODE_NONE;
