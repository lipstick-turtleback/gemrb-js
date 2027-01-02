// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/PortraitWindow.py — the right BG2 gameplay pane.

import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_RIGHT,
	IE_FONT_ALIGN_TOP,
	IE_FONT_SINGLE_LINE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import {
	getScriptingView,
	registerScriptableControl,
	viewAddAlias,
} from "../core/GUI/GUIScriptInterface.js";
import { COLOR_TYPE } from "../core/GUI/TextArea.js";
import { ViewFlags } from "../core/GUI/View.js";
import { WindowFlags } from "../core/GUI/Window.js";
import { VideoDriver } from "../core/Video/Video.js";
import { corrects, gameProfile, textRef } from "../games/index.js";
import {
	buttonSetPicture,
	controlSetColor,
	getPlayerStat,
	setBAM,
	setSprites,
	setViewTooltip,
} from "../plugins/GUIScript/GUIScript.js";
import { colorFromPy } from "../plugins/GUIScript/PythonConversions.js";
import { SV_HEIGHT } from "./GameCheck.js";
import { createTextArea } from "./GUIClasses.js";
import { selectAllOnPress } from "./GUICommon.js";
import {
	buttonDragDestHandler,
	buttonDragSourceHandler,
	getSelectionChangeHandler,
	openInventoryWindowClick,
	portraitButtonOnPress,
	portraitButtonOnShiftPress,
} from "./GUICommonWindows.js";
import { createButtonLabel } from "./InventoryCommon.js";
import { aiPress, createButton, initOptionButton, restPress } from "./MenuWindow.js";

// PortraitWindow.py:18–19 — the two border slots.
export const FRAME_PC_SELECTED = 0;
const FRAME_PC_TARGET = 1;
// GUIDefines.py:180 GS_PORTRAITPANE — the portrait-pane hide bit (GameScreen flags).
const GS_PORTRAITPANE = 64;
// GUIDefines.py:63,65 — the TextArea colour slots AddHPLabel and SetupDamageInfo use.
const TA_COLOR_NORMAL = COLOR_TYPE.NORMAL;
const TA_COLOR_BACKGROUND = COLOR_TYPE.BACKGROUND;

/** MinimizePortraits (PortraitWindow.py:252–253): BG2/EE hiding of the portrait
 * pane via the GS_ screen flags. */
export function minimizePortraits(svc) {
	svc.setGUIFlags?.(GS_PORTRAITPANE, BitOp.OR);
}

/**
 * SetIcons' effect-glyph grouping (PortraitWindow.py:344–362) — the label text the States font
 * draws over a portrait. Upstream opens the first row *before* the full ones (`states.append('\n')`
 * runs on the first loop iteration, including when the count divides evenly), so a party member
 * with exactly `columns` effect icons gets a leading blank row and the glyphs sit one row lower.
 * `columns` is 4 for IWD2 and BG2:EE, 3 otherwise (:345).
 * — verified, unit-tested (r1875-portrait-states.test.js).
 */
export function portraitStateText(states, columns) {
	const rows = [];
	if (!states) return "";
	const extra = states.length % columns;
	if (extra) {
		rows.push(states.slice(0, extra));
	} else {
		rows.push(""); // :355 — the first full row is always opened with a newline
	}
	for (let i = extra; i < states.length; i += columns) rows.push(states.slice(i, i + columns));
	return rows.join("\n");
}

/** PortraitWindow.py:16–19 — the States BAM font, per game family. */
function statesFontRef(svc) {
	return svc.isIWD1 || svc.isIWD2 ? "STATES" : "STATES2";
}

/**
 * GetPortraitButtons (PortraitWindow.py:90–185): the authored slots, each with
 * its global hotkey and the `portrait` var association (which also sets the
 * control Value — Control::BindDictVariable, Control.cpp:179–203 — so Button.Value
 * is the party slot exactly like upstream). `extraSlots` widens the authored
 * count for the party-reform window (PortraitWindow.py:81).
 *
 * The generation path (:108–178) exists for parties larger than the authored slots, and it is
 * reachable whenever `MaxPartySize` is configured above 6: `MAX_PARTY_SIZE` is not a compile-time
 * constant but `GemRB.GetVar("MaxPartySize")` (GameCheck.py:13), so the `PartySize > MAX_PARTY_SIZE`
 * guard does not make it dead code (r1874 — the earlier version assumed a constant 6 and dropped the
 * whole loop). `mode` is upstream's third argument: "vertical" for the gameplay panes, "horizontal"
 * for party reform, and it only changes the generated placement.
 *
 * Deviations, both recorded: upstream's "not enough window space" case raises `SystemExit` (:139),
 * which tears the GUI script down — the port logs the same numbers and returns the buttons it has;
 * and `GetSystemVariable(SV_HEIGHT)` reads the platform screen height through the injected seam
 * (upstream reads the global ScreenHeight).
 * — verified, unit-tested (r1874-portrait-buttons.test.js).
 */
export function getPortraitButtons(win, svc, extraSlots = 0, mode = "vertical") {
	const maxPartySize = svc.maxPartySize ?? 6;
	const oldSlotCount = 6 + extraSlots;
	const list = [];
	for (let i = 0; i < Math.min(oldSlotCount, maxPartySize + extraSlots); i++) {
		const btn = win.getControl(i);
		if (!btn) {
			Log(LogLevel.WARNING, "PortraitWindow", "GetPortraitButtons: control {} missing", i);
			continue;
		}
		btn.setHotKey(0x31 + i, 0, true); // chr(ord('1') + i)
		btn.bindDictVariable("portrait", i + 1);
		list.push(btn);
	}
	// nothing left to do
	const partySize = svc.getPartySize?.() ?? 0;
	if (partySize <= oldSlotCount) return list;

	if (svc.isIWD2) {
		// PortraitWindow.py:100–102 returns early for IWD2 (logged ERROR upstream).
		Log(
			LogLevel.ERROR,
			"PortraitWindow",
			"Parties larger than {} are currently not supported in IWD2! Using {} ...",
			oldSlotCount,
			oldSlotCount,
		);
		return list;
	}
	// GUIWORLD doesn't have a separate portraits window, so skip the generation
	// magic when reforming an overflowing party (:108–110).
	if (partySize > maxPartySize) {
		Log(
			LogLevel.WARNING,
			"PortraitWindow",
			"GetPortraitButtons: party size {} exceeds MaxPartySize {}",
			partySize,
			maxPartySize,
		);
		return list;
	}

	// :112–146 — the generated-button geometry, taken from the first authored slot.
	const first = list[0];
	if (!first) {
		Log(LogLevel.ERROR, "PortraitWindow", "GetPortraitButtons: no authored portrait slot");
		return list;
	}
	const buttonWidth = first.frame.w;
	let buttonHeight = first.frame.h;
	let xOffset = first.frame.x;
	const yOffset = first.frame.y;
	const windowHeight = win.frame.h;
	const windowWidth = win.frame.w;
	let limit = 0;
	let limitStep = 0;
	let scale = 0;
	let portraitGap = 0;
	if (mode === "horizontal") {
		// width of the other controls in party reform; the portraits go on the far side
		xOffset += 3 * buttonWidth;
		limit = windowWidth - xOffset;
		limitStep = buttonWidth;
	} else {
		// reduce by the existing slots, plus half a slot of spacing for the controls below
		let maxHeight = windowHeight - buttonHeight * partySize - Math.floor(buttonHeight / 2);
		const screenHeight = svc.getSystemVariable?.(SV_HEIGHT) ?? 0;
		if (windowHeight !== screenHeight) maxHeight += Math.floor(buttonHeight / 2);
		limit = maxHeight;
		// framed views (limited to 6) downscale the buttons and clip their portraits
		if (maxHeight < buttonHeight) {
			const unused = svc.isBG1 ? -40 : 20; // remaining space below the portraits
			scale = 1;
			portraitGap = buttonHeight;
			buttonHeight = Math.floor((windowHeight + unused) / partySize);
			if (portraitGap === buttonHeight) scale = 0; // idempotent, e.g. when called on click
			portraitGap = portraitGap - buttonHeight - 2; // 2 for a quasi border
			limit = windowHeight - buttonHeight * 6 + unused;
			limitStep = buttonHeight;
		}
	}

	// :148–168 — create the missing slots (an existing control with the id is reused as is).
	for (let i = list.length; i < partySize; i++) {
		if (limitStep > limit) {
			// upstream raises SystemExit here, killing the script; log the same numbers instead.
			Log(
				LogLevel.ERROR,
				"PortraitWindow",
				"GetPortraitButtons: not enough window space for {} portraits ({} vs width/height of {}/{})",
				partySize,
				limit,
				buttonWidth,
				buttonHeight,
			);
			return list;
		}
		const nextID = 1000 + i;
		const existing = win.getControl(nextID);
		if (existing) {
			list.push(existing);
			continue;
		}
		const button =
			mode === "horizontal"
				? createButton(win, nextID, xOffset + i * buttonWidth, yOffset, buttonWidth, buttonHeight)
				: createButton(
						win,
						nextID,
						xOffset,
						i * buttonHeight + yOffset + i * 2 * scale,
						buttonWidth,
						buttonHeight,
					);
		setupPortraitButton(button, i + 1, svc, statesFontRef(svc), 0);
		setSprites(svc.gs, button, "GUIRSPOR", 0, 0, 1, 0, 0); // :165
		list.push(button);
		limit -= limitStep;
	}

	// :169–178 — move the shrunken buttons back up to reclaim the freed space.
	if (scale) {
		for (let i = 0; i < partySize - 1; i++) {
			const button = list[i];
			button.setFrameSize?.(new Size(buttonWidth, buttonHeight));
			if (i === 0) continue; // the first portrait does not move
			const rect = button.frame;
			button.setFrameOrigin?.(new Point(rect.x, rect.y - portraitGap * i));
		}
	}
	return list;
}

/** SetupButtonBorders (PortraitWindow.py:239–250): green selection, yellow target. */
function setupButtonBorders(button, isIWD2) {
	const yellow = new Color(255, 255, 0, 255);
	const green = new Color(0, 255, 0, 255);
	if (isIWD2) {
		// iwd2's second frame already carries the groove (but miscolored).
		button.setBorder(FRAME_PC_SELECTED, green);
		button.setBorder(FRAME_PC_TARGET, yellow, false, false, button.getInsetFrame(2, 2, 3, 3));
	} else {
		button.setBorder(FRAME_PC_SELECTED, green, false, false, button.getInsetFrame(4, 3, 4, 3));
		button.setBorder(FRAME_PC_TARGET, yellow, false, false, button.getInsetFrame(2, 2, 3, 3));
	}
}

/**
 * AddStatusFlagLabel (PortraitWindow.py:222–230): the label that carries the
 * dialog / shopping / level-up icons (glyph indices in the States BAM font).
 */
function addStatusFlagLabel(button, pcID, svc, statesFontRef) {
	// :222–225 — BG2/EE centers the label; classic aligns it top-right.
	const align = svc.isBG2OrEE
		? IE_FONT_ALIGN_TOP | IE_FONT_ALIGN_CENTER | IE_FONT_SINGLE_LINE
		: IE_FONT_ALIGN_TOP | IE_FONT_ALIGN_RIGHT | IE_FONT_SINGLE_LINE;
	// PortraitWindow.py:20–22 resolves StatesFont once; the label draws glyph
	// indices through the loaded BAM font (GUIScript.cpp CreateView label args).
	const label = createButtonLabel(button, 199 + pcID, svc.getFont(statesFontRef), "", align);
	label.frame = button.getInsetFrame(4); // :226 SetFrame(GetInsetFrame(4))
	// Port addition (PORTRAITFLAG-1): the EE hit points (addHPLabel) stand in the top row, so the
	// dialogue and shop icons go under them. The level-up cross has a place of its own there.
	if (svc.isEE && !svc.isIWD1 && !svc.isIWD2) {
		const top = 3 + (svc.getFont("NORMAL")?.LineHeight ?? 10); // the foot of addHPLabel's line
		label.frame.h -= top - label.frame.y;
		label.frame.y = top;
	}
	// GUIScript.cpp:2103–2106 RegisterScriptableControl — Window.GetControl(199+pcID)
	// must find the created label (:349 FlagLabel.SetText).
	registerScriptableControl(label, 199 + pcID);
	return label;
}

/** AddHPLabel (PortraitWindow.py:231–237) — the HP text created on the portrait
 * button (control 99 + pcID). IWD builds it as `Button.CreateTextArea(99 + i, x, y,
 * w, 10, "NUMFONT")` (:233), a TextArea subview of the button, so the severity
 * recolour is `SetColor(color, TA_COLOR_NORMAL)` (:83). A Label stood in before
 * r2158 and its recolour never drew: Label prints its colours only with the CHU
 * UseColor flag (Label.cpp:25–33, char19-F3).
 *
 * Port addition (BG2:EE): upstream creates this text for IWD1/IWD2 only
 * (`:210–215`, `:77–81`), yet the EE engine prints the very same `hp/maxhp` text
 * — in the same severity colour, in the same top-left inset — on every party
 * portrait (the BG2:EE pane in the owner's reference capture). EE's fonts.2da
 * carries no `NUMFONT` row (that font is IWD's), so the game's standard UI font
 * draws it in a Label one font line tall instead of the authored 10 px, which a
 * 14 px TTF would clip. It is centred inside the green selection frame, over a black copy
 * one pixel off that keeps it readable on a bright portrait (HPTEXT-1). SetupDamageInfo's SetColor gives it UseColor, as for any Label.
 * Recorded in docs/engine/decisions.md.
 */
function addHPLabel(button, pcID, svc) {
	const iwd1 = svc.isIWD1;
	const f = button.getInsetFrame(3 + iwd1 * 3, 2, 2, 1 + iwd1);
	if (svc.isIWD1 || svc.isIWD2) {
		const font = svc.getFont("NUMFONT");
		const area = createTextArea(button, 99 + pcID, f.x, f.y, f.w, 10, font, svc);
		// GUIDefines.py:74 ColorBlackish = (33, 44, 44, 205)
		area.setColor(new Color(33, 44, 44, 205), TA_COLOR_BACKGROUND); // :235
		area.setFlags(ViewFlags.IgnoreEvents, BitOp.OR); // :236
		return area;
	}
	const font = svc.getFont("NORMAL");
	const align = IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_TOP | IE_FONT_SINGLE_LINE;
	const line = (id, offset) => {
		const label = createButtonLabel(button, id, font, "", align);
		label.frame = new Region(f.x + offset, f.y + 2 + offset, f.w, font?.LineHeight ?? 10);
		return label;
	};
	const label = line(99 + pcID, 0); // a view added later lies behind (View.cpp AddSubviewInFrontOfView)
	label.shadow = line(-1, 1);
	controlSetColor(svc.gs ?? svc, label.shadow, ColorBlack, TA_COLOR_NORMAL);
	registerScriptableControl(label, 99 + pcID);

	// Port addition (owner directive 2026-12-24; PORTRAITFLAG-1): the level-up cross stands at the
	// top right edge of the portrait. While it shows, the hit points keep to the room on its left.
	const states = svc.getFont(statesFontRef(svc));
	const size = states?.LineHeight ?? 13; // the icons are square
	label.levelUp = createButtonLabel(button, -1, states, "", align);
	label.levelUp.frame = new Region(f.x + f.w - size, f.y + 2, size, size);
	label.showLevelUp = (shown) => {
		label.levelUp.setText(shown ? LEVEL_UP_ICON : "");
		for (const part of [label, label.shadow]) {
			part.setFrameSize(new Size(shown ? f.w - size : f.w, part.frame.h));
		}
	};
	return label;
}

/** The level-up cross in the States font (PortraitWindow.py:340). */
const LEVEL_UP_ICON = String.fromCharCode(255);

/**
 * SetIcons flag text (PortraitWindow.py:325–351): a blank slot plus the dialog
 * (154) / shopping (155) icon, then the level-up icon (255) with padding.
 * BARTER_PC is set by SetCurrentStore (Interface.cpp:3515–3537, the write is
 * :3532) and cleared by CloseCurrentStore (:3512); until that slice lands the
 * shopping icon simply never appears.
 */
function portraitFlagText(pcID, svc, views) {
	const blank = svc.isBG2OrEE ? String.fromCharCode(238) : String.fromCharCode(32);
	let flag = blank;
	if (svc.getVar?.("DLG_SPEAKER") === pcID) flag = String.fromCharCode(154);
	else if (svc.getVar?.("BARTER_PC") === pcID && !views.inventory) flag = String.fromCharCode(155);
	// PortraitWindow.py:338 — LUCommon.CanLevelUp(pc) is a bool.
	const levelUp = Boolean(svc.canLevelUp?.(svc.game?.findPC(pcID) ?? null));
	if (levelUp)
		return svc.isBG2OrEE ? flag + blank + String.fromCharCode(255) : String.fromCharCode(255);
	return svc.isBG2OrEE ? flag + blank + blank : "";
}

/**
 * SetupDamageInfo (PortraitWindow.py:25–81) — the portrait health law. The blood
 * overlay is `Button.SetOverlay` → `Button::SetHorizontalOverlay`
 * (Button.cpp:669–677): clipping `ratio` keeps the top `ratio` of the portrait
 * picture untinted and colours the damaged band with the animated src→dest pair
 * (Button.cpp:159–172); a dead actor gets a full grey overlay (:39–41). BG2/EE
 * always takes the blood path; the IWD2 branch scales the authored GUIHITPT bar
 * (:66–71). `hp == "?"` has no JS equivalent — engine stats are numeric.
 */
function setupDamageInfo(button, svc, actor, hp, maxHP, dead, isIWD2) {
	// :30–37 the damage ratio
	const ratio = maxHP < 1 ? 0.0 : hp / maxHP;

	// :39–41 dead → grey overlay over the whole portrait
	if (hp < 1 || dead) {
		const grey = new Color(64, 64, 64, 255);
		button.setHorizontalOverlay(0, grey, grey);
	}

	// :43–58 the severity band and label colour
	let band = 0;
	let color;
	if (ratio === 1.0) {
		band = 0;
		color = colorFromPy({ r: 255, g: 255, b: 255 });
	} else if (ratio >= 0.75) {
		band = 1;
		color = colorFromPy({ r: 0, g: 255, b: 0 });
	} else if (ratio >= 0.5) {
		band = 2;
		color = colorFromPy({ r: 255, g: 255, b: 0 });
	} else if (ratio >= 0.25) {
		band = 3;
		color = colorFromPy({ r: 255, g: 128, b: 0 });
	} else {
		band = 4;
		color = colorFromPy({ r: 255, g: 0, b: 0 });
	}

	if (svc.getVar?.("Old Portrait Health") || !isIWD2) {
		// :61–64 the blood overlay on a living, non-dead actor
		if (hp >= 1 && !dead) {
			// GUIScript.cpp:2453–2458 — the `Button.SetHorizontalOverlay` binding clamps its
			// argument to [0,1] before the call, so a `hp > maxHP` refresh stores clip 1, not 2.
			// The pixels are the same either way (Button.cpp:162–166 clamps again), but
			// `SetHorizontalOverlay`'s `Clipping > clip` restart test (:671) fired on the port
			// and restarted the tint animation (PORT26-PT-2, r2116).
			const clip = Math.min(1, Math.max(0, ratio));
			button.setHorizontalOverlay(clip, new Color(0x70, 0, 0, 0xff), new Color(0xf7, 0, 0, 0xff));
		}
	} else {
		// Port deviation (rule 25; RAISEDGREY-2): no blood replaces the grey here, so upstream's raised hero keeps it.
		if (hp >= 1 && !dead) button.setHorizontalOverlay(1, new Color(), new Color());
		// :66–71 the IWD2 hp bar: GUIHITPT frame `band` (SetBAM = SetPicture of
		// GetSprite, GUIClasses.py:343–344) clipped to `ratio`
		const hpBar = button.window?.getControl(button.value - 1 + 50);
		if (hpBar) {
			// hpBar.SetBAM ("GUIHITPT", band, 0) — GUIHITPT has 5 frames, one per severity
			// band; Button::SetBAM is SetPicture(GetSprite(resref, pal, cycle, frame))
			// (GUIClasses.py:343–344), i.e. cycle = band, frame = 0.
			setBAM(svc, hpBar, "GUIHITPT", band, 0);
			if (!hpBar.picture)
				Log(
					LogLevel.WARNING,
					"GUI",
					"SetupDamageInfo: GUIHITPT bar art missing for pc {}",
					button.value,
				);
			hpBar.setPictureClipping(ratio);
			hpBar.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
			hpBar.setState(ButtonState.LOCKED);
		} else {
			// rule 12: the authored IWD2 bar is missing from this CHU pack
			Log(
				LogLevel.WARNING,
				"GUI",
				"SetupDamageInfo: no HP bar (control {}) for pc {}",
				button.value - 1 + 50,
				button.value,
			);
		}
	}

	// :73–75 the tooltip carries the name and the HP ratio
	button.setTooltip(`${actor.getName()}\n${hp}/${maxHP}`);

	// :77–81 the IWD HP label recolours with the severity band and shows "hp/max";
	// the EE port addition above uses the same law (its label is created for EE too).
	if (svc.isIWD1 || isIWD2 || svc.isEE) {
		let hpLabel = button.window?.getControl(99 + button.value);
		if (!hpLabel) hpLabel = addHPLabel(button, button.value, svc);
		// :79 SetColor(color, TA_COLOR_NORMAL) is Control_SetColor (GUIScript.cpp:1225–1250):
		// a TextArea palette slot on IWD, the EE Label's colours plus UseColor.
		controlSetColor(svc.gs ?? svc, hpLabel, color, TA_COLOR_NORMAL);
		hpLabel.shadow?.setText(`${hp}/${maxHP}`);
		hpLabel.setText(`${hp}/${maxHP}`); // SetText(ratio_str) — hp is numeric here
	}

	// `band` is consumed by the GUIHITPT frame above; unused on the BG2 path.
	return band;
}

/** SetupPortraitButton (PortraitWindow.py:185–220) — flags, anchors, borders,
 * the click/drag/hover actions and the per-PC hotkey. The GameControl target
 * mode and selection rules live in the host's pick handler
 * (GUICommonWindows.PortraitButtonOnPress / …OnShiftPress). */
function setupPortraitButton(button, pcID, svc, statesFont, needcontrols) {
	button.bindDictVariable("portrait", pcID); // :184 (also sets Value)
	// PortraitWindow.py:185 — Button.SetFont (StatesFont): the binding resolves the
	// resref through core->GetFont (GUIScript.cpp:2553–2573), it never hands back a Font.
	svc.Control_SetFont?.(button, statesFont);
	button.setFlags(
		ButtonFlags.PICTURE |
			ButtonFlags.HORIZONTAL |
			ButtonFlags.ALIGN_LEFT |
			ButtonFlags.ALIGN_BOTTOM,
		BitOp.SET,
	); // :189
	button.setState(ButtonState.LOCKED); // :190
	// :191–196 SetButtonAnchor (GUICommon.py:813–817): ANCHOR flag + per-game inset.
	const [xAnchor, yAnchor] = svc.isIWD1 ? [5, 5] : svc.isIWD2 ? [2, 2] : [7, 7];
	button.setFlags(ButtonFlags.ANCHOR, BitOp.OR);
	button.setAnchor(xAnchor, yAnchor);

	// :198–205 — GUICommonWindows handlers verbatim: OpenInventoryWindowClick on the
	// main pane, PortraitButtonOnPress otherwise (target-mode ActOnPC, the top-window
	// selection handler narrowing, SF_CENTERONACTOR on re-click), OnShiftPress toggles,
	// Ctrl-click maps to the same toggle (Control_SetAction GEM_MOD_CTRL).
	button.setAction(ControlAction.RightClick, () => {
		if (needcontrols || svc.isIWD2) openInventoryWindowClick(button, svc);
		else portraitButtonOnPress(button, svc);
	});
	button.setAction(ControlAction.Click, () => portraitButtonOnPress(button, svc));
	button.setAction(ControlAction.ShiftClick, () => portraitButtonOnShiftPress(button, svc));
	button.setAction(ControlAction.ControlClick, () => portraitButtonOnShiftPress(button, svc));

	// :206–211 drag source/destination (GUICommonWindows.ButtonDrag*Handler) and
	// the hover locate (GameControlLocateActor). Upstream keeps ONE module-level
	// DragButton in GUICommonWindows.py:303 — bind the shared handlers so
	// cross-module drags (e.g. inventory item → portrait) see the same store.
	button.setAction(ControlAction.DragDropSource, () => buttonDragSourceHandler(button));
	button.setAction(ControlAction.DragDropDest, () => buttonDragDestHandler(button, svc));
	// :205–206 — GemRB.GameControlLocateActor(btn.Value) / (-1). The host's `locateActor`
	// stand-in did the same SetLastActor call and is gone (CHU-67, rule 13).
	button.setAction(ControlAction.HoverBegin, () => svc.GameControlLocateActor(pcID));
	button.setAction(ControlAction.HoverEnd, () => svc.GameControlLocateActor(-1));

	// :212–215 — AddStatusFlagLabel, and AddHPLabel for IWD (:214–215).
	addStatusFlagLabel(button, pcID, svc, statesFont);
	// :214–215 — AddHPLabel for IWD; the EE family carries the same text (port
	// addition, see addHPLabel), so the label is created for EE too.
	if (svc.isIWD1 || svc.isIWD2 || svc.isEE) addHPLabel(button, pcID, svc);
	setupButtonBorders(button, svc.isIWD2);

	// :218–220 — per-PC hotkeys ('0' selects the tenth slot).
	button.setHotKey(pcID === 10 ? 0x30 : 0x30 + pcID, 0, true);
}

/**
 * Port addition (BG2:EE only): control 9 of the right pane is the magnifier that
 * toggles "Reveal Details" — containers and doors stay outlined until it is pressed
 * again, and the button stays lit while they are, also after the pane is built anew. Strref 74260 is the EE tooltip ("Highlight"); classic BG2 ships no such
 * control and GemRB wires none, so this is the only binding for it.
 * @returns {boolean} true when the authored control was bound
 */
export function bindRevealDetails(win, svc) {
	const reveal = win.getControl(9);
	if (!reveal || !svc.isEE) return false;
	// Control 10, the hand in a dashed frame ("Selection", strref 74262), is for touch screens, where a
	// drag scrolls the map. GemRB gives it no action and a mouse needs none, so it is hidden.
	win.getControl(10)?.setVisible(false);
	setViewTooltip(svc.gs, reveal, textRef(svc, 74260));
	const show = (on) => reveal.setState(on ? ButtonState.SELECTED : ButtonState.UNPRESSED);
	show(svc.isRevealingDetails());
	reveal.setAction(ControlAction.Click, () => show(svc.toggleRevealDetails()));
	return true;
}

/**
 * OpenPortraitWindow (PortraitWindow.py:255–314) + UpdatePortraitWindow
 * (PortraitWindow.py:316–397). `needcontrols` selects the main-game binding
 * (AI, Select All, rest/minimize) instead of the framed-view portrait list.
 * — verified, unit-tested (r1876-portrait-branches.test.js) for the flags at :262 and the
 * control-8/6/7 branches, and (r1877-portrait-visibility.test.js) for the refresh loop's
 * visibility rules and the FRAME_PC_SELECTED-only border law.
 */
export function bindPortraitWindow(win, svc, needcontrols = 1) {
	// PortraitWindow.py:262 — this is the one PORTWIN registration (MessageWindow no longer
	// pre-aliases it); it overwrites like ACTWIN in bindActionsWindow so a host rebind of a
	// fresh pane (pack change) is not refused (the recorded MSGWIN rebind deviation).
	viewAddAlias(win, "PORTWIN", 0, true);
	// :262 — Window.SetFlags(WF_BORDERLESS|IE_GUI_VIEW_IGNORE_EVENTS, OP_OR): the pane draws no
	// ornate frame and never takes events itself (its portrait buttons still do).
	win.setFlags(ViewFlags.IgnoreEvents | WindowFlags.Borderless, BitOp.OR);
	const { gs, isEE, isIWD1, isIWD2, hasHOW, getFont } = svc;
	// :322 — GemRB.GameGetSelectedPCSingle(). A host `getSingleSelection` stood in for it (the
	// same Game::GetSelectedPCSingle read); the IWD2 message window binds this pane with the
	// bare facade, which has no such member, so the first refresh threw (CHU-67).
	const getSingleSelection = () => svc.GameGetSelectedPCSingle() ?? null;
	const statesFont = isIWD1 || isIWD2 ? "STATES" : "STATES2"; // :16–19

	// :249–292 — the extra controls of the main game pane.
	if (needcontrols) {
		// :253–262 — portrait pane hide strip (BG2/EE) or IWD's rest button.
		const eight = win.getControl(8);
		if (eight) {
			if (isIWD1 || isIWD2) {
				setViewTooltip(gs, eight, 11942);
				eight.setAction(ControlAction.Click, () => restPress(svc));
			} else {
				eight.setAction(ControlAction.Click, () => minimizePortraits(svc));
			}
		} else if (hasHOW) {
			// :257–268 — HOW builds the rest button and a placeholder control 6.
			let pos = win.frame.h - 37;
			const rest = createButton(win, 8, 6, pos, 55, 37);
			setSprites(gs, rest, "GUIRSBUT", 0, 0, 1, 0, 0);
			setViewTooltip(gs, rest, 11942);
			rest.setAction(ControlAction.Click, () => restPress(svc));
			pos -= 37;
			createButton(win, 6, 6, pos, 27, 36);
		}

		// :270–276 — AI. InitOptionButton repoints OnPress at the keymap's Toggle_AI
		// function and AIPress(0) initializes the state/tooltip.
		//
		// `Button.SetSprites('GUIBTACT', 0, 46, 47, 48, 49)` (:271) is upstream's fix
		// for the classic GUI bug where the authored AI control has no usable art —
		// GUIBTACT's frames are the small 35×54 classic icon. BG2:EE's HUD packs
		// author the icon themselves (GUIW10 control 6 = GUILS10 cycle 10, un/pressed/
		// selected/disabled frames 72×55 in a 71×48 frame), so the override draws the
		// classic sprite into the EE frame and the button loses its EE look. Deviation
		// (BG2:EE stock UI is the target, AGENTS.md "BG2:EE first"): keep the authored
		// art on the EE family. Recorded in docs/engine/decisions.md.
		const ai = win.getControl(6);
		if (!isEE) setSprites(gs, ai, "GUIBTACT", 0, 46, 47, 48, 49);
		initOptionButton(win, "Toggle_AI", svc);
		aiPress(0, svc);

		// :278–286 — Select All.
		let all;
		if (hasHOW) {
			all = createButton(win, 7, 33, win.frame.h - 74, 27, 36);
			setSprites(gs, all, "GUIBTACT", 0, 50, 51, 50, 51);
		} else {
			all = win.getControl(7);
		}
		setViewTooltip(gs, all, 10485);
		// GUICommon.SelectAllOnPress (:96–98) — GemRB.GameSelectPC(0, 1).
		all?.setAction(ControlAction.Click, () => selectAllOnPress(svc));

		bindRevealDetails(win, svc);
	} else if (!isIWD2) {
		// :288–292 — the framed-view pane uses control 6 as Rest.
		const rest = win.getControl(6);
		if (rest) {
			setViewTooltip(gs, rest, 11942);
			rest.setAction(ControlAction.Click, () => restPress(svc));
		}
	}

	// PortraitWindow.py:385 re-derives the slot list on **every** refresh
	// (`for Button in GetPortraitButtons(Window)`), and that loop is what creates the
	// `controlId 1000+i` slots when `MaxPartySize > 6` and the party grows after the pane was
	// bound. Capturing the list once meant members 7–10 never got a portrait — no picture, no HP
	// overlay, no way to select them from the bar (PORT26-PT-1, r2116). Setup runs once per
	// button: it binds actions and anchors, which are not per-frame work.
	const boundButtons = new WeakSet();
	const currentButtons = () => {
		const list = getPortraitButtons(win, svc);
		for (const button of list) {
			if (boundButtons.has(button)) continue;
			setupPortraitButton(button, button.value, svc, statesFont, needcontrols);
			boundButtons.add(button);
		}
		return list;
	};
	currentButtons();

	const windowViews = () => ({
		store: svc.getView?.("WIN_STORE") ?? null,
		inventory: svc.getView?.("WIN_INV") ?? null,
		heal: svc.getView?.("WINHEAL") ?? null,
	});
	const partySize = () => svc.getPartySize?.() ?? 0;

	function refresh() {
		let changed = false;
		const single = getSingleSelection();
		const size = partySize();
		const views = windowViews();
		for (const button of currentButtons()) {
			const pcID = button.value;
			const actor = svc.game?.findPC(pcID) ?? null;
			// UpdatePortraitWindow (PortraitWindow.py:376–388) visibility rules.
			const dead = Boolean(actor) && Boolean(actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD);
			// PortraitWindow.py:387 tests only `pcID > GetPartySize()`. The port also requires a
			// resolvable actor: a roster with an `InParty` hole (`Game::DelPC`, Game.cpp:262–277,
			// splices without renumbering) would draw a blank slot and then raise
			// "Actor not found" from GetPlayerName upstream, so hiding it is the marked
			// deviation (PORT26-PT-3, r2116). Only `GemRB.CreatePlayer`'s 0x8000 overwrite path
			// can build such a roster, and no party bar is on screen then.
			let visible = Boolean(actor) && pcID <= size;
			if (visible && single && single !== actor && views.store && views.inventory) visible = false; // a bag is open in the inventory
			if (visible && dead && views.store && !views.heal) visible = false; // dead in a store
			if (button.isVisible() !== visible) {
				button.setVisible(visible);
				changed = true;
			}
			if (!visible) continue;
			const portrait = actor.SmallPortrait;
			const hp = getPlayerStat(actor, IE.IE_HITPOINTS);
			const maxHP = actor.getStat(IE.IE_MAXHITPOINTS);
			const states = actor.PCStats?.getStateString() ?? "";
			const name = actor.getName();
			// EnablePortrait's border law (:389–394): while a top window's
			// SelectionChangeHandler owns the selection only the single selection is
			// marked, otherwise GemRB.GameIsPCSelected marks EVERY selected PC. Using
			// `single` as that test is wrong — GameGetSelectedPCSingle answers with the
			// one selected PC whenever there is one, so only the first portrait lit up
			// (owner report, r1701).
			const selected = getSelectionChangeHandler()
				? single === actor
				: Boolean(
						svc.gameIsPCSelected ? svc.gameIsPCSelected(pcID) : svc.game?.selected?.includes(actor),
					);
			// :328–354 SetIcons — the status-flag label (dialog / shopping / level-up).
			const flag = portraitFlagText(pcID, svc, views);
			const old = button.portrait;
			if (old?.actor !== actor || old.ref !== portrait) {
				// :378–379 — `SetPicture (pic, "NOPORTSM")` is Button_SetPicture (CHU-49).
				buttonSetPicture(svc, button, partyPortrait(actor, button.frame, svc), "NOPORTSM");
			}
			if (
				old?.actor === actor &&
				old.ref === portrait &&
				old.hp === hp &&
				old.maxHP === maxHP &&
				old.dead === dead &&
				old.selected === selected &&
				old.states === states &&
				old.name === name &&
				old.flag === flag
			)
				continue;

			// :355–365 SetIcons — effect glyphs as the button label, in rows of four
			// (BG2EE/IWD2) or three; DrawLabel prints them in the States font.
			// :358 — IWD2 and BG2:EE only; BG:EE and PST:EE keep three (CHU-80).
			const columns = isIWD2 ? 4 : (gameProfile(svc).effectColumns ?? 3);
			button.portrait = {
				actor,
				ref: portrait,
				hp,
				maxHP,
				dead,
				selected,
				states,
				name,
				flag,
			};
			button.setText(portraitStateText(states, columns)); // Button.SetText (Button.cpp:549–557)
			// :349–350 FlagLabel.SetText — the label carries the icon glyph string.
			const hpLabel = win.getControl(99 + pcID);
			const ownPlace = Boolean(hpLabel?.showLevelUp); // EE: see addHPLabel
			hpLabel?.showLevelUp?.(flag.endsWith(LEVEL_UP_ICON));
			win.getControl(199 + pcID)?.setText(ownPlace ? flag.replace(LEVEL_UP_ICON, "") : flag);
			// EnablePortrait (:376–378): SetIcons, then SetupDamageInfo.
			setupDamageInfo(button, svc, actor, hp, maxHP, dead, isIWD2);
			// :386–391 — EnablePortrait sets FRAME_PC_SELECTED and nothing else. Border 1
			// (FRAME_PC_TARGET) is only ever *SetBorder* in SetupButtonBorders, and neither the
			// Python nor the C++ ever enables it on a portrait (GameControl.cpp:1324 enables
			// border 0 for the hover pulse). The port used to light it for the current target —
			// a yellow frame upstream never draws (PW-4, r1877).
			button.enableBorder(FRAME_PC_SELECTED, selected);
			changed = true;
		}
		return changed;
	}
	// OpenPortraitWindow ends with UpdatePortraitWindow() (:302).
	refresh();
	boundPortrait = { win, refresh }; // module global for UpdatePortraitWindow (py:319 GetView("PORTWIN"))
	return { refresh };
}

// The PORTWIN binding UpdatePortraitWindow refreshes (module global; the Python module
// re-reads GemRB.GetView("PORTWIN") on every call — w8 V1 EF_PORTRAIT dispatch).
let boundPortrait = null;

/**
 * UpdatePortraitWindow (PortraitWindow.py:316–397) — the EF_PORTRAIT dispatch target
 * (Interface.cpp:728–735). Updates visibility/icons/damage on the bound PORTWIN;
 * no window → silent return (py:319–321). w8 V1: exported so RunFunction resolves.
 */
export function updatePortraitWindow() {
	if (!boundPortrait || boundPortrait.win.subViews?.length === 0) return; // none, or gone with its game
	boundPortrait.refresh();
}

// PortraitWindow.py module global `OriginalH` (:408): unset until the first snap.
let originalH;

/**
 * SnapPortraitWindow (PortraitWindow.py:405–448) — moves PORTWIN beside WIN_TOP, or restores
 * it to the right border. Unsnapping before any snap is a no-op (the upstream NameError
 * catch). GUICommonWindows.SnapPortraitWindow applies the prerequisites (:274–285).
 * `svc`: { getSystemVariable(SV), getPartySize(), getView?(alias) }.
 * — verified, unit-tested (r1875-portrait-states.test.js): the `max(6, partySize)` space
 * reservation, the lift rule and the `//` floor in the restore.
 */
export function snapPortraitWindow(snap, svc) {
	const view = (alias) => getScriptingView(alias, 0) ?? svc?.getView?.(alias, 0) ?? null;
	const win = view("PORTWIN");
	if (!win) return;
	const screenW = svc.getSystemVariable?.(1 /* SV_WIDTH */) ?? 0;
	const screenH = svc.getSystemVariable?.(2 /* SV_HEIGHT */) ?? 0;
	const port = win.frame; // Window.GetFrame — the View frame
	if (snap) {
		// make adjacent, vertically center if needed (:414–436)
		const topWin = view("WIN_TOP");
		if (!topWin) return;
		const top = topWin.frame;
		const newX = top.x + top.w;
		let newY = port.y;
		const newH = port.h;
		originalH = port.h;
		// is there empty space on the portrait window? ignore the potential bottom buttons
		const pb = win.getControl(0)?.frame ?? { h: 0 };
		const space = port.h - 10 - (pb.h + 5) * Math.max(6, svc.getPartySize?.() ?? 0);
		if (space > port.y - top.y) newY -= port.y - top.y;
		// Port deviation (rule 25, SNAPLOW-1): :436 moves the bar down as far as the top window, and the
		// buttons at its foot off the screen.
		newY = Math.max(0, Math.min(newY, screenH - newH));
		win.setFrame(new Region(newX, newY, port.w, newH));
	} else {
		// restore to right border (:437–443)
		if (originalH === undefined) return; // somehow we unsnapped without first snapping
		win.setFrame(new Region(0, 0, port.w, originalH));
		win.setFrame(
			// PortraitWindow.py:441 — Python `//` floors, so negative halves round down
			new Region(screenW - port.w, Math.floor((screenH - originalH) / 2), port.w, originalH),
		);
	}
}

// Port deviation (IWDPORT-1): CREImporter.cpp:883–888 selects S on EE reload.
// Where the game ships only larger portraits, fit one as in PortraitFrames.
export function partyPortrait(actor, frame, svc) {
	const small = actor.copyPortrait(1);
	if (small || !corrects(svc, "IWDPORT-1") || !actor.SmallPortrait?.toUpperCase().endsWith("S"))
		return small ?? null;
	const large = actor.copyPortrait(0);
	return large && VideoDriver ? VideoDriver.spriteCover(large, frame.w, frame.h) : (large ?? null);
}
