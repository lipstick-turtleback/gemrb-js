// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/DisplayMessage.cpp core/DisplayMessage.h
// Purpose: DisplayMessage implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/DisplayMessage.h + DisplayMessage.cpp
// (round 411, wave 8 — stage 1). The console/overhead message dispatcher:
// GUIColors, the markup format strings, speaker colors, and the display
// dispatch. The GUI sink (TextArea/Label) is injected — the host renders to
// onto its own surface (the rendering-layer split).
//
// Stage 1: GUIColors + color lookup + speaker color + the display dispatch +
// markup formats. Stage 2: the StrRefs HCStrings table (PST personalized
// strings) and the DisplayConstantString* family.
//
// Deviations: core->GetMessageTextArea/GetMessageLabel/GetPalette16/GetString/
// GetColor and gamedata.LoadTable are injected via services. GetSpeakerColor
// returns {name, color} (the C++ uses an out-param).

import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color, ColorBlack, ColorRed } from "@gemrb-js/formats/core/RGBAColor.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { HCStrings } from "../includes/strrefs.js";
import { ScriptableType } from "./Core.js";

/**
 * `ieStrRef::INVALID` — **the unsigned value** (`ieDword(-1)`, `ie_types.h:35–100`). A strref reaches
 * the port from four places that disagree about JS's sign: a 2DA cell (`queryFieldAsStrRef`, unsigned),
 * a hardcoded constant, a caller that writes `-1`, and a test stub. C++ has no such disagreement
 * (`ieStrRef` is unsigned), so every guard reads through `isInvalidStrRef` instead of comparing (REST30-1:
 * BG2:EE's `strings.2da` rows 193/194 are `-1`, the table stored 4294967295, the old `-1` guard never
 * fired and every rest appended a blank line to the message window — `DisplayMessage.cpp:201–205`).
 */
export const STRREF_INVALID = 0xffffffff;

/** Whether a strref is `ieStrRef::INVALID`, in either JS sign. */
export function isInvalidStrRef(value) {
	return value >>> 0 === STRREF_INVALID;
}

/** FeedbackType (Interface.h:245–255) — the HasFeedback bitmask. */
export const FT = Object.freeze({
	TOHIT: 1,
	COMBAT: 2,
	ACTIONS: 4, // handled by Actor::CommandActor
	STATES: 8,
	SELECTION: 16, // handled by Actor::PlaySelectionSound
	MISC: 32,
	CASTING: 64,
	ANY: 0xffff,
});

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
	// TA_LB_SPOKEN — the tint (a multiplier) of a dialog reply picked before, see the
	// GUIEnhancements bit (DisplayMessage.h:57–58).
	TA_LB_SPOKEN: 27,
	count: 28,
});

// Markup format strings (DisplayMessage.cpp:23–28). {:08X} is the packed color.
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

/**
 * Port addition (rule 25; ENGINELINES-1): lines that upstream's strings.2da leaves out (-1) though the Enhanced Editions name
 * them in their own list of what the program says, ENGINEST.2DA. Without them a blow at a monster that only
 * enchanted weapons harm, or a snare that was set, passed in silence.
 */
const ENGINE_LINES = Object.freeze({
	WeaponIneffective: "STRREF_FEEDBACK_IMMUNE_TO_WEAPON",
	SnareFailed: "STRREF_FEEDBACK_SNAREFAILED",
	SnareSucceed: "STRREF_FEEDBACK_SNARESUCCEEDED",
});

/** StrRefs (DisplayMessage.h:67–77, DisplayMessage.cpp:30–137) — the HCStrings
 * verbal-constant table, with PST personalized-string flags. */
export class StrRefs {
	constructor() {
		this.loadedTable = "";
		this.table = new Array(HCStrings.count).fill(STRREF_INVALID);
		this.flags = new Array(HCStrings.count).fill(0);
		this.extraRefs = new Map();
		this.fromGame = new Set(); // the lines that came from ENGINEST.2DA
	}

	/** Port addition (ENGINELINES-1). */
	#addEngineLines(loadTable) {
		const missing = Object.entries(ENGINE_LINES).filter(([name]) =>
			isInvalidStrRef(this.table[HCStrings[name]]),
		);
		const lines = missing.length ? loadTable("enginest", true) : null;
		for (const [name, row] of lines ? missing : []) {
			const ref = Number(lines.queryField(row, "STRREF"));
			if (!(ref > 0)) continue;
			this.table[HCStrings[name]] = ref;
			this.fromGame.add(HCStrings[name]);
		}
	}

	/** LoadTable (DisplayMessage.cpp:47–77). */
	loadTable(name, loadTable) {
		const tab = loadTable(name);
		if (!tab) {
			Log(LogLevel.ERROR, "DisplayMessage", "Unable to initialize DisplayMessage::StrRefs"); // DisplayMessage.cpp:56
			return false;
		}
		for (let i = 0; i < HCStrings.count; i++) this.table[i] = tab.queryFieldAsStrRef(i, 0);
		this.loadedTable = name;
		this.#addEngineLines(loadTable);
		// only pst has flags and complications.
		if (tab.queryField(0, 1) !== tab.queryDefault()) {
			for (let i = 0; i < HCStrings.count; i++) {
				const flag = tab.queryField(i, 1);
				if (flag.length === 1) {
					this.flags[i] = flag.charCodeAt(0) - 48; // '0'
				} else {
					this.flags[i] = -1;
					const parts = flag.split(":");
					this.extraRefs.set(i, [Number.parseInt(parts[0], 10), Number.parseInt(parts[1], 10)]);
				}
			}
		}
		return true;
	}

	/** Get (DisplayMessage.cpp:79–111) — PST personalized strings. `HCStrings idx` is an
	 * `index_t` = `uint32_t` (`TableMgr.h:35`), so an argument of `-1` is a huge unsigned value,
	 * the `idx < HCStrings::count` test fails and the answer is `ieStrRef::INVALID`. The port
	 * compared the signed JSON number, which kept `-1` inside the table and answered `undefined`
	 * — and made `hasStringReference(-1)` true (round-50 MW50-2, the fourth sentinel case). */
	get(idx, speaker) {
		const key = idx >>> 0; // HCStrings::index_t is uint32_t
		if (key < HCStrings.count) {
			if (this.flags[key] === 0 || !speaker || speaker.Type !== ScriptableType.ST_ACTOR) {
				return this.table[key];
			}
			const specific = speaker.getStat?.(IE.IE_SPECIFIC);
			if (this.flags[key] === -1) {
				if (specific === 2) return this.table[key]; // TNO
				if (specific === 8) return this.extraRefs.get(key)[0]; // Annah
				return this.extraRefs.get(key)[1]; // anyone else
			}
			// flags mode 1 and 2: PC index → personalized feedback offset.
			const spec2offset = [0, 7, 5, 6, 4, 3, 2, 1];
			let pcOffset;
			if (specific >= 2 && specific <= 9) pcOffset = spec2offset[specific - 2];
			else if (this.flags[key] === 2) pcOffset = spec2offset.length;
			else pcOffset = 6; // Ignus fallback
			// DisplayMessage.cpp:108 — `return ieStrRef(int(table[idx]) + pcOffset);`: the int
			// conversion then the ieStrRef (uint32) wrap, so an INVALID row (-1) lands on a
			// small strref instead of a JS double (W19-S3-04).
			return ((this.table[key] | 0) + pcOffset) >>> 0;
		}
		return STRREF_INVALID;
	}
}

/** The least brightness of a name in the log, of 255 (NAMEDARK-1). */
const NAME_LIGHT = 120;

/** DisplayMessage (DisplayMessage.h:65). */
export class DisplayMessage {
	/** The missing-`getDictionary` report fires once per instance, not once per roll. */
	#noDictionarySeam = false;
	/** The missing-`getColor` report fires once per instance (round-50 MW50-5). */
	#noColorSeam = false;

	constructor(services = {}) {
		this.services = services;
		/** The last other line and the ticks printed since (displayNews), 64 at most. */
		this.toldLately = new Set();
		this.SRefs = new StrRefs();
		this.loadStringRefs(); // DisplayMessage.cpp:133–137
		this.GUIColorNames = this.getAllColors(); // DisplayMessage.cpp:136
	}

	/** LoadStringRefs (DisplayMessage.cpp:113–120). */
	loadStringRefs() {
		const stringTableName = "strings";
		if (this.SRefs.loadedTable !== stringTableName && this.services.loadTable) {
			this.SRefs.loadTable(stringTableName, this.services.loadTable);
		}
	}

	/** GetStringReference (DisplayMessage.cpp:122–125). */
	getStringReference(idx, speaker = null) {
		return this.SRefs.get(idx, speaker);
	}

	/** ResolveStringRef (DisplayMessage.cpp:37–45) — GetString with RESOLVE_TAGS; verified, unit-tested (batch35-displaymessage.test.js). */
	resolveStringRef(stridx) {
		return this.services.getString?.(stridx, STRING_FLAGS.RESOLVE_TAGS) ?? "";
	}

	/** HasStringReference (DisplayMessage.cpp:127–137). */
	hasStringReference(idx) {
		return !isInvalidStrRef(this.SRefs.get(idx, null));
	}

	/** GetAllColors (DisplayMessage.cpp:236–245) — colors.2da row names. */
	getAllColors() {
		const colorTable = this.services.loadTable?.("colors", true);
		const auxiliaryColors = {};
		if (colorTable) {
			for (let c = 0; c < GUIColors.count; c++) auxiliaryColors[c] = colorTable.getRowName(c);
		}
		return auxiliaryColors;
	}

	/** GetColorName (DisplayMessage.cpp:248–255). */
	getColorName(color) {
		return this.GUIColorNames[color] ?? "";
	}

	/** GetColor (DisplayMessage.cpp:257–260) — `gamedata->GetColor(GetColorName(color))`, whose
	 * unknown-row answer is **red** (`GameData.cpp:564–571`), not black. The port answered
	 * `ColorBlack` whenever the seam was absent or answered nothing, in both cases silently
	 * (round-50 MW50-5). */
	getColor(color) {
		if (!this.services.getColor) {
			if (!this.#noColorSeam) {
				this.#noColorSeam = true;
				Log(
					LogLevel.WARNING,
					"DisplayMessage",
					"GetColor has no color seam; every color reads red",
				);
			}
			return ColorRed;
		}
		return this.services.getColor(this.getColorName(color)) ?? ColorRed;
	}

	/** GetSpeakerColor (DisplayMessage.cpp:151–192) — the speaker's major color.
	 * Returns { name, color }; the too-dark fix-up works on a copy (Interface.h:402).
	 * — verified, unit-tested (r1855-displaymessage-speaker-color.test.js). */
	getSpeakerColor(speaker) {
		if (!speaker) return { name: "", color: new Color(0, 0, 0, 0) };
		let name = "";
		let speaker_color = new Color(0x80, 0, 0, 0xff);
		switch (speaker.Type) {
			case ScriptableType.ST_ACTOR: {
				name = speaker.getDefaultName?.() ?? "";
				const pal16 = this.services.getPalette16?.(speaker.getBase?.(IE.IE_MAJOR_COLOR));
				if (pal16) {
					// A copy, not the cached entry: upstream's `auto pal16 = GetPalette16(...)`
					// copies the ColorPal (GetPalette16 returns a const reference,
					// Interface.h:402), so the too-dark fix-up below never touched the palette
					// cache. Writing through the shared entry brightened it for every later
					// user of that major color (r1855).
					const c = new Color(pal16[4].r, pal16[4].g, pal16[4].b, pal16[4].a);
					// Port deviation (rule 25; NAMEDARK-1): upstream lifts only what is nearly black, to a grey of 75 that
					// cannot be read on the black of the log. Here every name keeps its tint and gets light enough.
					const light = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
					if (light < NAME_LIGHT) {
						const lift = (part) =>
							Math.round(part + ((255 - part) * (NAME_LIGHT - light)) / (255 - light));
						c.r = lift(c.r);
						c.g = lift(c.g);
						c.b = lift(c.b);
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

	/**
	 * Port addition (rule 25; TICKLOG-1): what `show` prints stays away when it was printed already and only such lines came
	 * after it. A disease takes a hit point every few seconds, and the lines of three sick heroes pushed everything else out of
	 * the log.
	 * @param {() => void} show
	 */
	displayNews(show) {
		this.onlyNews = true;
		try {
			show();
		} finally {
			this.onlyNews = false;
		}
	}

	/** DisplayMarkupString (DisplayMessage.cpp:139–144) — append to the sink. */
	displayMarkupString(text) {
		if (this.onlyNews && this.toldLately.has(text)) return;
		if (!this.onlyNews || this.toldLately.size >= 64) this.toldLately.clear();
		this.toldLately.add(text);
		this.services.displayMarkup?.(text);
	}

	/** DisplayString(text) (DisplayMessage.cpp:146–149). */
	displayStringSimple(text) {
		this.displayMarkupString(formatSimple(text));
	}

	/**
	 * DisplayString(text, color, target) (DisplayMessage.cpp:209–234): the line goes
	 * to the inline-console Label `("MsgSys", 1)` while it is visible, else to the
	 * inventory TextArea `("MsgSys", 1)` while it is visible, else it is appended to
	 * the message TextArea `("MsgSys", 0)`, and only when there is none does it
	 * become overhead text on the target. The two views come through the
	 * Interface::GetMessageLabel / GetMessageTextArea seams (`Interface.cpp:3029–3036`,
	 * both `GetControl<T>` casts, so a control of the other class resolves to null).
	 *
	 * Deviation (rule 12/13, interim host): while no MsgSys window is loaded — i.e.
	 * before the authored message window exists — the line is projected through the
	 * host sink so early-boot narration stays visible. The sink is the last resort
	 * here, never the first: as soon as the CHU message window is up, upstream's
	 * routing takes over.
	 */
	displayString(text, color, target = null) {
		const label = this.services.getMessageLabel?.() ?? null;
		if (label?.isVisible?.()) {
			label.setColors(color, ColorBlack);
			label.setText(text);
			return;
		}

		// ees use a textarea in the inventory instead of a label (:218–222)
		let ta = this.services.getMessageTextArea?.(1) ?? null;
		if (ta?.isVisible?.()) {
			ta.setText(format(color, text));
			return;
		}

		ta = this.services.getMessageTextArea?.(0) ?? null;
		if (ta) {
			this.displayMarkupString(format(color, text)); // :225–228
			return;
		}

		// :229–231 — the engine's own overhead-message state, always updated first.
		// r1648 W10-UIC-3: the invented `services.displayMessage` sink used to be consulted
		// *before* this line with an early return, so a host that supplied it never got an
		// OverHeadText at all.
		if (target?.overHead) target.overHead.setText(text); // :229–231
		// **Port deviation, recorded (rule 13/25; pinned by r1466-displaystring-routing).** Upstream's
		// if-chain has no else: with no label, no inventory area, no message area and no target it
		// writes nothing at all. The host sink still receives the line, and that is deliberate — the
		// sink is how a host shows early-boot narration before the authored message window exists
		// (`MessageWindow.py` aliases `MsgSys:0` only when the window loads). It is *not* an
		// observation of "the state upstream just wrote" (round-50 MW50-4 read this comment and
		// expected silence); it is a host-facing projection the host opts into by supplying the
		// hook. Once `MsgSys` exists, the routing above returns first and the sink never fires.
		this.services.displayMessage?.(text, color, target);
	}

	/** DisplayStringName(text, color, speaker) (DisplayMessage.cpp:350–362): the GUIColors
	 * overload resolves the color first (:369–372). */
	displayStringName(text, color, speaker) {
		if (typeof color === "number")
			return this.displayStringName(text, this.getColor(color), speaker);
		if (!text.length || text === " ") return;
		const { name, color: speaker_color } = this.getSpeakerColor(speaker);
		if (name.length === 0) {
			this.displayString(text, color, null);
		} else {
			this.displayMarkupString(formatName(speaker_color, name, color, text));
		}
	}

	/** DisplayStringName(ieStrRef, color, speaker, flags) (DisplayMessage.cpp:343–348, 364–367). */
	displayStringNameRef(str, color, speaker, flags = 0) {
		if (isInvalidStrRef(str)) return;
		this.displayStringName(this.services.getString?.(str, flags) ?? "", color, speaker);
	}

	/** DisplayString(stridx, color, flags) (DisplayMessage.cpp:201–207, 262–265): the
	 * GUIColors overload resolves the enum through GetColor (:264) and delegates to the
	 * Color overload. Every script call site passes the enum (Actions.cpp:305, 2632), so
	 * without the conversion `format()` would call `packed()` on a number. */
	displayStringRef(stridx, color, flags = 0) {
		if (isInvalidStrRef(stridx)) return;
		const resolved = typeof color === "number" ? this.getColor(color) : color;
		this.displayString(this.services.getString?.(stridx, flags) ?? "", resolved, null);
	}

	/** DisplayConstantString (DisplayMessage.cpp:194–199). */
	displayConstantString(stridx, color, target = null, item = null) {
		if (stridx > HCStrings.count) return;
		// SOUND flag (DisplayMessage.cpp:198)
		let text = this.services.getString?.(this.SRefs.get(stridx, target), STRING_FLAGS.SOUND) ?? "";
		if (item && /:\s*$/.test(text))
			text = `${text.trimEnd()} ${this.services.getItemName?.(item) ?? item.ItemResRef}`;
		this.displayString(text, this.getColor(color), target);
	}

	/** DisplayConstantStringValue (DisplayMessage.cpp:274–281). */
	displayConstantStringValue(stridx, color, value) {
		if (stridx > HCStrings.count) return;
		// SOUND flag (DisplayMessage.cpp:278)
		const text = this.services.getString?.(this.SRefs.get(stridx, null), STRING_FLAGS.SOUND) ?? "";
		this.displayMarkupString(formatValue(this.getColor(color), text, value));
	}

	/** DisplayConstantStringName (DisplayMessage.cpp:302–316). */
	displayConstantStringName(stridx, color, speaker) {
		if (stridx > HCStrings.count || !speaker) return;
		// SOUND|SPEECH (DisplayMessage.cpp:307)
		const text =
			this.services.getString?.(
				this.SRefs.get(stridx, speaker),
				STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH,
			) ?? "";
		this.displayStringName(text, this.getColor(color), speaker);
	}

	/** DisplayConstantStringNameValue (DisplayMessage.cpp:319–327). */
	displayConstantStringNameValue(stridx, color, speaker, value) {
		if (stridx > HCStrings.count || !speaker) return;
		// SOUND|SPEECH|RESOLVE_TAGS (DisplayMessage.cpp:323)
		const fmt =
			this.services.getString?.(
				this.SRefs.get(stridx, speaker),
				STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH | STRING_FLAGS.RESOLVE_TAGS,
			) ?? "";
		this.displayStringName(fmt.replace("{}", value), this.getColor(color), speaker);
	}

	/** DisplayConstantStringAction (DisplayMessage.cpp:329–341). */
	displayConstantStringAction(stridx, color, attacker, target) {
		if (stridx > HCStrings.count) return;
		const a = this.getSpeakerColor(attacker);
		const t = this.getSpeakerColor(target);
		const used_color = this.getColor(color);
		// SOUND|SPEECH (DisplayMessage.cpp:339)
		const text =
			this.services.getString?.(
				this.SRefs.get(stridx, attacker),
				STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH,
			) ?? "";
		this.displayMarkupString(formatAction(a.color, a.name, used_color, text, t.name));
	}

	/** DisplayConstantStringNameString (DisplayMessage.cpp:283–300). */
	displayConstantStringNameString(stridx, color, stridx2, actor) {
		if (stridx > HCStrings.count) return;
		const { name, color: actor_color } = this.getSpeakerColor(actor);
		const used_color = this.getColor(color);
		// SOUND on both (DisplayMessage.cpp:288–289)
		const text = this.services.getString?.(this.SRefs.get(stridx, actor), STRING_FLAGS.SOUND) ?? "";
		const text2 =
			this.services.getString?.(this.SRefs.get(stridx2, actor), STRING_FLAGS.SOUND) ?? "";
		if (text2 !== "") {
			this.displayMarkupString(formatNameString(actor_color, name, used_color, text, text2));
		} else {
			this.displayMarkupString(formatName(used_color, name, used_color, text));
		}
	}

	/**
	 * EnableRollFeedback (DisplayMessage.cpp:32–35) — `core->GetDictionary().Get(
	 * "EnableRollFeedback", 0)`: the process-wide GUI dictionary (Interface.cpp:2017–2020),
	 * the same object IWDOpcodes sets to 1 around its forced DisplayRollStringName
	 * (IWDOpcodes.cpp:2956–2959) and the one the `EnableRollFeedback` ini setting fills
	 * (unhardcoded/shared/defaults.ini:10). It arrives on this bag as the value-form getter
	 * `getDictionary(name, def)` — W19-S3-02. A bag *without* it used to answer a silent 0
	 * through `?.` + `??`, which reads as "the setting is off" and silences every roll
	 * readout, so the miss is reported once per instance (rule 12) instead.
	 */
	enableRollFeedback() {
		const read = this.services.getDictionary;
		if (typeof read !== "function") {
			if (!this.#noDictionarySeam) {
				this.#noDictionarySeam = true;
				Log(
					LogLevel.WARNING,
					"DisplayMessage",
					"EnableRollFeedback: no getDictionary(name, def) seam on the services bag — every roll readout is silenced (DisplayMessage.cpp:34 reads core->GetDictionary)",
				);
			}
			return 0;
		}
		return read("EnableRollFeedback", 0) ?? 0;
	}

	/** DisplayMsgAtLocation (DisplayMessage.cpp:374–389). */
	displayMsgAtLocation(strIdx, type, owner, trigger = null, color = GUIColors.LIGHTGREY) {
		if (!this.services.hasFeedback?.(type)) return;
		if (this.services.hasFeature?.(GFFlags.ONSCREEN_TEXT)) {
			const msg = this.getStringReference(strIdx, trigger);
			const colorRef = this.getColor(color);
			owner.overHead.setText(this.services.getString?.(msg) ?? "", true, true, colorRef);
		} else if (owner === trigger) {
			this.displayConstantStringName(strIdx, color, owner);
		} else {
			this.displayConstantString(strIdx, color, owner);
		}
	}

	/**
	 * DisplayMsgCentered (DisplayMessage.cpp:391–398). Port deviation (rule 25; GOTITEM-1): `item` is named after a text that
	 * ends in a colon, as "The Party Has Gained An Item:" does in the Enhanced Editions. Upstream leaves the line open. An
	 * item without a name is a helper of the scripts, such as the one that keeps the teachers of the tutorial alive: nobody
	 * is told of it (NAMELESS-1).
	 */
	displayMsgCentered(strIdx, type, color = GUIColors.LIGHTGREY, item = null) {
		if (!this.services.hasFeedback?.(type)) return;
		if (item && this.services.getItemName?.(item) === "") {
			Log(LogLevel.DEBUG, "DisplayMessage", "{} has no name to show", item.ItemResRef);
			return;
		}
		if (this.services.hasFeature?.(GFFlags.ONSCREEN_TEXT)) {
			this.services.setDisplayText?.(strIdx, 120);
		} else {
			this.displayConstantString(strIdx, color, null, item);
		}
	}

	/** DisplayRollStringName (DisplayMessage.h:129–138) — fmt::format collapse
	 * to sequential {} substitution. */
	displayRollStringName(stridx, color, speaker, ...args) {
		if (this.enableRollFeedback()) {
			const fmt = this.services.getString?.(stridx, STRING_FLAGS.RESOLVE_TAGS) ?? "";
			let formatted = fmt;
			for (const a of args) formatted = formatted.replace("{}", a);
			this.displayStringName(formatted, this.getColor(color), speaker);
		}
	}
}
