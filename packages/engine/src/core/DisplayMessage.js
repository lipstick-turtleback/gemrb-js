// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/DisplayMessage.cpp core/DisplayMessage.h
// Purpose: DisplayMessage implementation for core engine behavior.
// Readiness: 35% (partial) / 40% (partial)
// Priority: wave 8
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/DisplayMessage.h + DisplayMessage.cpp
// (round 411, wave 8 — stage 1). The console/overhead message dispatcher:
// GUIColors, the markup format strings, speaker colors, and the display
// dispatch. The GUI sink (TextArea/Label) is injected — the host renders to
// DOM/canvas (the rendering-layer split).
//
// Stage 1: GUIColors + color lookup + speaker color + the display dispatch +
// markup formats. Stage 2: the StrRefs HCStrings table (PST personalized
// strings) and the DisplayConstantString* family.
//
// Deviations: core->GetMessageTextArea/GetMessageLabel/GetPalette16/GetString/
// GetColor and gamedata.LoadTable are injected via services. GetSpeakerColor
// returns {name, color} (the C++ uses an out-param).

import { IE } from "../includes/ie_stats.js";
import { ScriptableType } from "./Core.js";
import { Color, ColorBlack } from "./RGBAColor.js";

/** GUIColors (DisplayMessage.h:18–47). */
export const GUIColors = Object.freeze({
	TOOLTIP: 0,
	TOOLTIPBG: 1,
	MAPICNBG: 2,
	MAPTXTBG: 3,
	ALTDOOR: 4,
	HOVERDOOR: 5,
	HIDDENDOOR: 6,
	ALTCONTAINER: 7,
	HOVERCONTAINER: 8,
	WHITE: 9,
	RED: 10,
	LIGHTGREY: 11,
	XPCHANGE: 12,
	GOLD: 13,
	DIALOG: 14,
	DIALOGPARTY: 15,
	FLOAT_TXT_ACTOR: 16,
	FLOAT_TXT_INFO: 17,
	FLOAT_TXT_OTHER: 18,
	TRAPCOLOR: 19,
	HOVERTARGETABLE: 20,
	MSG: 21,
	MSGPARTY: 22,
	TA_LB_OPTIONS: 23,
	TA_LB_HOVER: 24,
	TA_LB_SELECTED: 25,
	EMPTYCONTAINER: 26,
	count: 27,
});

// Markup format strings (DisplayMessage.cpp:13–18). {:08X} is the packed color.
const hex = (color) => color.packed().toString(16).padStart(8, "0").toUpperCase();
export const formatName = (nameColor, name, textColor, text) =>
	`[color=${hex(nameColor)}]${name} - [/color][p][color=${hex(textColor)}]${text}[/color][/p]`;
export const formatAction = (nameColor, name, textColor, actor, action) =>
	`[color=${hex(nameColor)}]${name} - [/color][p][color=${hex(textColor)}]${actor} ${action}[/color][/p]`;
export const format = (color, text) => `[p][color=${hex(color)}]${text}[/color][/p]`;
export const formatValue = (color, text, value) =>
	`[p][color=${hex(color)}]${text}: ${value}[/color][/p]`;
export const formatNameString = (nameColor, name, textColor, text, value) =>
	`[color=${hex(nameColor)}]${name} - [/color][p][color=${hex(textColor)}]${text}: ${value}[/color][/p]`;
export const formatSimple = (text) => `[p]${text}[/p]`;

/** DisplayMessage (DisplayMessage.h:50–142). */
export class DisplayMessage {
	constructor(services = {}) {
		this.services = services;
		this.GUIColorNames = this.getAllColors(); // DisplayMessage.cpp:131
	}

	/** GetAllColors (DisplayMessage.cpp:228–237) — colors.2da row names. */
	getAllColors() {
		const colorTable = this.services.loadTable?.("colors", true);
		const auxiliaryColors = {};
		if (colorTable) {
			for (let c = 0; c < GUIColors.count; c++) auxiliaryColors[c] = colorTable.getRowName(c);
		}
		return auxiliaryColors;
	}

	/** GetColorName (DisplayMessage.cpp:239–246). */
	getColorName(color) {
		return this.GUIColorNames[color] ?? "";
	}

	/** GetColor (DisplayMessage.cpp:248–251). */
	getColor(color) {
		return this.services.getColor?.(this.getColorName(color)) ?? ColorBlack;
	}

	/** GetSpeakerColor (DisplayMessage.cpp:143–184) — the speaker's major color.
	 * Returns { name, color }. */
	getSpeakerColor(speaker) {
		if (!speaker) return { name: "", color: new Color(0, 0, 0, 0) };
		let name = "";
		let speaker_color = new Color(0x80, 0, 0, 0xff);
		switch (speaker.Type) {
			case ScriptableType.ST_ACTOR: {
				name = speaker.getDefaultName?.() ?? "";
				const pal16 = this.services.getPalette16?.(speaker.getBase?.(IE.IE_MAJOR_COLOR));
				if (pal16) {
					const c = pal16[4];
					// work around too-dark results (dark horizons cmleat4).
					if (c.r + c.g + c.b < 75) {
						c.r = 75;
						c.g = 75;
						c.b = 75;
					}
					speaker_color = c;
				}
				break;
			}
			case ScriptableType.ST_TRIGGER:
			case ScriptableType.ST_PROXIMITY:
			case ScriptableType.ST_TRAVEL:
				name = this.services.getString?.(speaker.DialogName) ?? "";
				speaker_color = new Color(0xc0, 0xc0, 0xc0, 0xff);
				break;
			default:
				name = "";
		}
		return { name, color: speaker_color };
	}

	/** DisplayMarkupString (DisplayMessage.cpp:133–138) — append to the sink. */
	displayMarkupString(text) {
		this.services.displayMarkup?.(text);
	}

	/** DisplayString(text) (DisplayMessage.cpp:139–142). */
	displayStringSimple(text) {
		this.displayMarkupString(formatSimple(text));
	}

	/** DisplayString(text, color, target) (DisplayMessage.cpp:199–221). The
	 * label/textarea selection is the host's; the sink handles it, with the
	 * overhead-text fallback. */
	displayString(text, color, target = null) {
		if (this.services.displayMessage) {
			this.services.displayMessage(text, color, target);
			return;
		}
		if (target?.overHead) target.overHead.setText(text);
	}

	/** DisplayStringName(text, color, speaker) (DisplayMessage.cpp) — name prefix. */
	displayStringName(text, color, speaker) {
		const { name, color: nameColor } = this.getSpeakerColor(speaker);
		this.displayMarkupString(formatName(nameColor, name, color, text));
	}
}
