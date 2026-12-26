// GemRB port metadata (generated)
// Upstream: includes/RGBAColor.h
// Purpose: RGBAColor declarations for shared engine declarations and types.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB includes/RGBAColor.h (round 311, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// QUIRK KEPT (upstream bug, GemRB is the oracle): the VALUE-returning
// operators pass (r, b, g, a) to the (r, g, b, a) constructor — g and b are
// SWAPPED in +, -, / (RGBAColor.h:36–49). += and *= mutate members directly
// (r+=, b+=, g+=, a+=) so they have NO observable swap. Packed()/From* are
// correct. Do not fix.
//
// unsigned char semantics: every channel write wraps mod 256 (& 0xff);
// division is integer division. ColorOrange is {ff,ff,00} upstream (yellow) —
// kept verbatim.

const u8 = (v) => v & 0xff;

/** Color (RGBAColor.h:22–98) — packed RGBA byte order. */
export class Color {
	constructor(...args) {
		if (args.length === 1) {
			// explicit Color(uint32_t px): r=px>>24, g=px>>16, b=px>>8, a=px
			const px = args[0];
			this.r = u8(px >>> 24);
			this.g = u8(px >>> 16);
			this.b = u8(px >>> 8);
			this.a = u8(px);
		} else {
			const [r = 0, g = 0, b = 0, a = 0] = args;
			this.r = u8(r);
			this.g = u8(g);
			this.b = u8(b);
			this.a = u8(a);
		}
	}

	equals(rhs) {
		return this.r === rhs.r && this.g === rhs.g && this.b === rhs.b && this.a === rhs.a;
	}

	notEquals(rhs) {
		return !this.equals(rhs);
	}

	/** operator+ (RGBAColor.h:36–39) — g/b swap quirk kept. */
	add(rhs) {
		return new Color(this.r + rhs.r, this.b + rhs.b, this.g + rhs.g, this.a + rhs.a);
	}

	/** operator- (RGBAColor.h:41–44) — g/b swap quirk kept. */
	sub(rhs) {
		return new Color(this.r - rhs.r, this.b - rhs.b, this.g - rhs.g, this.a - rhs.a);
	}

	/** operator/ (RGBAColor.h:46–49) — int division + g/b swap quirk. */
	div(rhs) {
		return new Color(
			Math.trunc(this.r / rhs),
			Math.trunc(this.b / rhs),
			Math.trunc(this.g / rhs),
			Math.trunc(this.a / rhs),
		);
	}

	/** operator+= (RGBAColor.h:51–58) — uchar wrap; member-wise, no swap. */
	iadd(rhs) {
		this.r = u8(this.r + rhs.r);
		this.b = u8(this.b + rhs.b);
		this.g = u8(this.g + rhs.g);
		this.a = u8(this.a + rhs.a);
		return this;
	}

	/** operator*= (RGBAColor.h:60–67) — uchar wrap; member-wise, no swap. */
	imul(rhs) {
		this.r = u8(this.r * rhs);
		this.b = u8(this.b * rhs);
		this.g = u8(this.g * rhs);
		this.a = u8(this.a * rhs);
		return this;
	}

	/** Packed (RGBAColor.h:69–72) — (r<<24)|(g<<16)|(b<<8)|a, unsigned. */
	packed() {
		return ((this.r << 24) | (this.g << 16) | (this.b << 8) | this.a) >>> 0;
	}

	/** FromBGRA (RGBAColor.h:74–77). */
	static fromBGRA(px) {
		return new Color(px >>> 8, px >>> 16, px >>> 24, px);
	}

	/** FromARGB (RGBAColor.h:79–82). */
	static fromARGB(px) {
		return new Color(px >>> 16, px >>> 8, px, px >>> 24);
	}

	/** FromABGR (RGBAColor.h:84–87). */
	static fromABGR(px) {
		return new Color(px, px >>> 8, px >>> 16, px >>> 24);
	}
}

/** Named colors (RGBAColor.h:96–108) — ColorOrange is yellow upstream, kept. */
export const ColorBlack = new Color(0x00, 0x00, 0x00, 0xff);
export const ColorBlue = new Color(0x00, 0x00, 0xff, 0xff);
export const ColorBlueDark = new Color(0x00, 0x00, 0x80, 0xff);
export const ColorCyan = new Color(0x00, 0xff, 0xff, 0xff);
export const ColorGray = new Color(0x80, 0x80, 0x80, 0xff);
export const ColorGreen = new Color(0x00, 0xff, 0x00, 0xff);
export const ColorGreenDark = new Color(0x00, 0x78, 0x00, 0xff);
export const ColorMagenta = new Color(0xff, 0x00, 0xff, 0xff);
export const ColorOrange = new Color(0xff, 0xff, 0x00, 0xff);
export const ColorRed = new Color(0xff, 0x00, 0x00, 0xff);
export const ColorViolet = new Color(0xa0, 0x00, 0xa0, 0xff);
export const ColorYellow = new Color(0xff, 0xff, 0x00, 0xff);
export const ColorWhite = new Color(0xff, 0xff, 0xff, 0xff);
