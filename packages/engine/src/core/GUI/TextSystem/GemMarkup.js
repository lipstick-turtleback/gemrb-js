// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/TextSystem/GemMarkup.cpp core/GUI/TextSystem/GemMarkup.h
// Purpose: GemMarkup implementation for game controls and interface behavior.
// Readiness: 100% (verified)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// GemRB port: core/GUI/TextSystem/GemMarkup.cpp — the [color]/[cap]/[p]/[int]
// markup parser. It walks the string as a state machine and appends colored
// spans to a TextContainer (ParseMarkupStringIntoContainer, GemMarkup.cpp:115–249).

import { strtoul } from "@gemrb-js/formats/core/globals.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";

/** ParseColor (GemMarkup.cpp:13–86) — up to 8 hex nibbles packed 0xRRGGBBAA;
 * fewer than 7 nibbles forces opaque alpha. */
export function parseColor(colorString) {
	let color = 0;
	const size = Math.min(8, colorString.length);
	for (let i = 0; i < size; i++) {
		const nibble = parseInt(colorString[i], 16);
		if (!Number.isNaN(nibble)) color |= nibble << (28 - i * 4);
	}
	if (size < 7) color |= 0xff;
	return new Color(color >>> 0);
}

const STATE = { TEXT: 0, OPEN_TAG: 1, CLOSE_TAG: 2, COLOR: 3, INT: 4 };

/** markupToPlainText — parse and concatenate the runs, dropping tags. The host
 * uses it where GemRB shows raw text (overhead speech, the debug log) rather
 * than the colored message-window projection. */
export function markupToPlainText(text) {
	if (!text.includes("[")) return text;
	let out = "";
	const sink = {
		appendText: (t) => {
			out += t;
		},
		appendSpan: (t) => {
			out += t;
		},
	};
	new GemMarkupParser().parseMarkupStringIntoContainer(text, sink);
	return out;
}

/** GemMarkupParser (GemMarkup.cpp:93–252). The container receives
 * appendSpan(text, color, cap) for marked runs and appendText(text) for plain
 * ones. `cap` swaps the font and colors together (GemMarkup.h:65–69). */
export class GemMarkupParser {
	constructor(...attributes) {
		this.state = STATE.TEXT;
		this.resetAttributes(...attributes);
	}

	/** ResetAttributes (GemMarkup.cpp:100–105). */
	resetAttributes(
		textColor = null,
		initColor = null,
		font = null,
		capsFont = font,
		background = null,
	) {
		this.background = background;
		this.context = [
			{ color: textColor, swapColor: initColor ?? textColor, font, swapFont: capsFont, cap: false },
		];
	}

	/** TextAttributes::SwapFonts (GemMarkup.h:65–69). */
	swapFonts(attributes) {
		[attributes.font, attributes.swapFont] = [attributes.swapFont, attributes.font];
		[attributes.color, attributes.swapColor] = [attributes.swapColor, attributes.color];
		attributes.cap = !attributes.cap;
	}

	/** Reset (GemMarkup.cpp:107–113) — keep only the starting attributes. */
	reset() {
		while (this.context.length > 1) this.context.pop();
	}

	/** ParseMarkupStringIntoContainer (GemMarkup.cpp:116–250). */
	parseMarkupStringIntoContainer(text, container) {
		const tagPos = text.indexOf("[");
		if (tagPos !== 0) {
			// any text before the markup (tagPos === -1 → the whole string)
			container.appendText(tagPos === -1 ? text : text.slice(0, tagPos));
			if (tagPos === -1) return this.state;
		}
		let token = "";
		let saved = "";
		let paragraph = false;
		for (let i = tagPos; i < text.length; i++) {
			const ch = text[i];
			const attributes = this.context[this.context.length - 1];
			switch (this.state) {
				case STATE.OPEN_TAG:
					if (ch === "=") {
						if (token === "color") {
							this.state = STATE.COLOR;
							token = "";
						} else if (token === "int") {
							this.state = STATE.INT;
							token = "";
						}
						continue;
					} else if (ch === "]") {
						this.state = STATE.TEXT;
						if (token === "cap") this.swapFonts(attributes);
						else if (token === "p") paragraph = true;
						token = "";
						continue;
					} else if (ch === "[") {
						// wasn't actually a tag after all
						this.state = STATE.TEXT;
						token = `[${token}`;
						i--; // rewind so the TEXT node is created
						continue;
					}
					break;
				case STATE.CLOSE_TAG:
					if (ch === "]") {
						// port guard (TXT-06, r2106): `GemMarkup.cpp:186–188` pops unconditionally, which
						// asserts in debug and reads `context.top()` on an empty stack in release;
						// keeping the base attribute frame is the marked deviation (as in `reset`).
						if (token === "color" && this.context.length > 1) this.context.pop();
						else if (token === "cap") this.swapFonts(attributes);
						else if (token === "p") paragraph = false;
						this.state = STATE.TEXT;
						token = "";
						continue;
					}
					break;
				case STATE.TEXT:
					if (ch === "[") {
						const next = text[i + 1];
						if (next === "/") {
							this.state = STATE.CLOSE_TAG;
							i++;
						} else if (next === "+") {
							this.state = STATE.OPEN_TAG;
							saved = token;
							token = "";
							i++;
							continue; // + concatenates with the existing text
						} else {
							this.state = STATE.OPEN_TAG;
						}
						token = saved + token;
						saved = "";
						if (token.length && token !== "\n") {
							container.appendSpan(
								token,
								attributes.color,
								attributes.cap,
								paragraph,
								attributes.font,
								this.background,
							);
						}
						token = "";
						continue;
					}
					break;
				case STATE.COLOR:
					if (ch === "]") {
						this.context.push({ ...attributes, color: parseColor(token) });
						this.state = STATE.TEXT;
						token = "";
						continue;
					}
					break;
				case STATE.INT:
					if (ch === "]") {
						// GemMarkup.cpp:229–231 narrows wcstoul's result into one
						// char16_t in the String, including for state-font glyphs.
						token = String.fromCharCode(Number(BigInt.asUintN(16, strtoul(token))));
						this.state = STATE.TEXT;
						continue;
					}
					break;
				default:
					this.state = STATE.TEXT;
					break;
			}
			token += ch;
		}
		if (token.length) container.appendText(token);
		return this.state;
	}
}
