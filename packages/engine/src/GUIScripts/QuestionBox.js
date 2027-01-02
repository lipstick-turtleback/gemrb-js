// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: (owner request 2027-01-01; QUITBOX-1) no upstream counterpart. A question or a message of the game is a
// small window with one text over a few buttons. The CHU files give it the small letters of long texts, in the top left
// corner of a box of five lines. Here the text stands in the middle of its box in larger letters; one that is too long for
// them keeps the smaller ones, and one that is too long for the box the look the file gives it.

import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_MIDDLE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Button } from "../core/GUI/Button.js";
import { Label } from "../core/GUI/Label.js";
import { TextArea } from "../core/GUI/TextArea.js";
import { TextEdit } from "../core/GUI/TextEdit.js";
import { corrects } from "../games/index.js";

const MAX_BUTTONS = 4;
/** Larger windows and texts are lists, descriptions and the message log. */
const MAX_WINDOW_HEIGHT = 240;
const MAX_TEXT_WIDTH = 620;
/** Room at the sides of the text. */
const SIDE_MARGIN = 24;
const SMALL_MARGIN = 10;

/** The text area or label of a window that only asks or tells something, or null. */
export function questionText(window) {
	if (!window?.controls || window.frame.h > MAX_WINDOW_HEIGHT) return null;
	const controls = [...window.controls];
	const texts = controls.filter((c) => c instanceof TextArea || c instanceof Label);
	const buttons = controls.filter((c) => c instanceof Button);
	if (texts.length !== 1 || !buttons.length || buttons.length > MAX_BUTTONS) return null;
	if (controls.some((c) => c instanceof TextEdit)) return null;
	const [text] = texts;
	if (text.frame.w > MAX_TEXT_WIDTH) return null;
	// A picture or an item beside the text is no button under it.
	return buttons.every(({ frame }) => frame.y >= text.frame.y + text.frame.h) ? text : null;
}

/** Called for each window as it is built (CHUImporter's `dressWindow`). */
export function dressQuestion(window, svc) {
	if (!corrects(svc, "QUITBOX-1")) return;
	const text = questionText(window);
	if (!text) return;
	// Icewind Dale II has one good font for texts, a picture font, and small boxes: there only the place changes.
	const larger = svc.getFont("QUESTION");
	const font = larger ?? text.font;
	if (text instanceof TextArea)
		text.style = { middle: { font, margin: larger ? SIDE_MARGIN : SMALL_MARGIN } };
	else {
		text.font = font;
		text.setAlignment(IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE);
	}
}
