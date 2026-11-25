// SPDX-License-Identifier: GPL-2.0-or-later

import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { registerScriptableControl } from "../core/GUI/GUIScriptInterface.js";
import { TextArea } from "../core/GUI/TextArea.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { ieStrRef } from "../core/ie_types.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { Verbal } from "../core/Scriptable/Actor.js";
import { IE } from "../includes/ie_stats.js";

const DEFAULT_BIOGRAPHY = 33347;

function bindButton(window, id, text, onPress) {
	const button = window.getControl(id);
	button?.setText(text);
	if (onPress) button?.setAction(ControlAction.Click, onPress);
	return button;
}

/** OpenCustomizeWindow (GUIRECCommon.py:54–113). Buttons enable only for an
 * exportable character; the portrait/sound/script sub-windows (:115–128) are
 * pending, so their presses log instead of doing nothing. */
export function openCustomizeWindow(actor, services) {
	const { loadWindow, getString, createString, isIWD2, isBG1, isPST } = services;
	const exportable = Boolean(actor.getStat(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE);
	// The SCRPDESC table rides the script sub-window (:63), pending with it.
	const window = loadWindow(17, "GUIREC");
	if (!window) return;

	const pending = (name) => () =>
		Log(LogLevel.WARNING, "GUIRECCommon", "{} is pending (GUIRECCommon.py:115–128)", name);

	const portrait = bindButton(window, 0, getString(11961), pending("OpenPortraitSelectWindow"));
	const sound = bindButton(window, 1, getString(10647), pending("OpenSoundWindow"));
	// The colour button exists only outside IWD2 (:77–83); its PaperDoll window is pending.
	if (!isIWD2) {
		const color = bindButton(window, 2, getString(10646), pending("PaperDoll.OpenPaperDollWindow"));
		if (!exportable) color?.setState(ButtonState.DISABLED);
	}
	const script = bindButton(window, 3, getString(17111), pending("OpenScriptWindow"));
	if (!exportable) {
		portrait?.setState(ButtonState.DISABLED);
		sound?.setState(ButtonState.DISABLED);
	}

	// Biography (:90–96): absent in BG1/PST.
	if (!isBG1 && !isPST) {
		const biography = bindButton(window, 9, getString(18003), () =>
			openBiographyEditWindow(actor, services),
		);
		if (!exportable || !createString) biography?.setState(ButtonState.DISABLED);
	}

	window.getControl(5)?.setText(getString(11327));
	const close = () => window.close();
	const done = bindButton(window, 7, getString(11973), close);
	done?.setState(ButtonState.UNPRESSED); // SetState(IE_GUI_BUTTON_ENABLED) (:102)
	const cancel = bindButton(window, 8, getString(13727), close);
	cancel?.setHotKey?.(GEM_KEY.ESCAPE, 0, false); // MakeEscape (:105)
	window.displayModal(ModalShadow.Gray);
	if (done) window.setFocused(done);
	return window;
}

/** OpenBiographyEditWindow (GUIRECCommon.py:308–399), BG2 and BG2:EE path. */
function openBiographyEditWindow(actor, { loadWindow, getString, createString }) {
	const window = loadWindow(23);
	if (!window) return;
	const original = window.getControl(4);
	if (!original) {
		window.close();
		return;
	}
	// GUIRECCommon.py:338 DeleteControl(6): the view dies, so its scripting
	// refs are unregistered (View::~View → ClearScriptingRefs, View.cpp:35–37).
	const dropped = window.getControl(6);
	dropped?.clearScriptingRefs();
	dropped?.removeFromSuperview();
	const area = new TextArea(original.frame, original.font);
	area.controlId = original.controlId;
	area.editable = true;
	area.textColor = { r: 215, g: 215, b: 215 }; // GUIDefines.py:71
	const parent = original.superView;
	parent.addSubviewInFrontOfView(area, original);
	original.removeFromSuperview();
	// GUIRECCommon.py:366 ReplaceSubview: CreateSubview (GUIClasses.py:156–161)
	// deletes the old control (clearing its refs) and aliases the new one under
	// the same window id, so window.GetControl(id) resolves the replacement.
	original.clearScriptingRefs();
	registerScriptableControl(area, area.controlId);
	let ref = actor.getVerbalConstant(Verbal.Bio);
	area.setText(getString(ref));

	const revert = bindButton(window, 3, getString(2240), () => {
		ref = DEFAULT_BIOGRAPHY;
		area.setText(getString(ref));
		revert.setState(ButtonState.DISABLED);
	});
	if (ref === DEFAULT_BIOGRAPHY) revert?.setState(ButtonState.DISABLED);
	bindButton(window, 5, getString(34881), () => {
		ref = ieStrRef.BIO_START + actor.InParty - 1;
		area.setText("");
		window.setFocused(area);
		revert?.setState(ButtonState.UNPRESSED);
	});
	bindButton(window, 1, getString(11973), () => {
		// GUIScript.cpp:5525–5534,5553–5570. Use CreateString's returned reference
		// when an imported PC has a non-reserved reference that requires allocation.
		if (ref !== DEFAULT_BIOGRAPHY) {
			const savedRef = createString(ref, area.queryText());
			if (savedRef !== ieStrRef.INVALID) ref = savedRef;
		}
		actor.StrRefs[Verbal.Bio] = ref;
		window.close();
	});
	bindButton(window, 2, getString(13727), () => window.close());
	window.displayModal(ModalShadow.Gray);
	window.setFocused(area);
}

/** OpenExportWindow (GUIRECCommon.py:116–145): name a character and write a .chr.
 * The existing-export list (ListResources CHR_EXPORTS) shows as plain text; selecting
 * a list entry to fill the name field awaits the TextArea listbox port. */
export function openExportWindow(actor, services) {
	const { loadWindow, getString, saveCharacter, listCharacters } = services;
	const window = loadWindow(13);
	if (!window) return;
	window.getControl(2)?.setText(getString(10962));
	const list = window.getControl(0);
	if (list?.setText && listCharacters) list.setText(listCharacters().join("\n"));
	const nameField = window.getControl(6);
	const done = bindButton(window, 4, getString(11973), () => {
		const name = nameField?.queryText()?.trim();
		if (!name) return;
		saveCharacter?.(actor, name);
		window.close();
	});
	done?.setState(ButtonState.DISABLED);
	bindButton(window, 5, getString(13727), () => window.close());
	// ExportEditChanged (GUIRECCommon.py:152–159): enable Done once a name is typed.
	nameField?.setAction(ControlAction.ValueChange, () => {
		const name = nameField.queryText()?.trim();
		done?.setState(name ? ButtonState.UNPRESSED : ButtonState.DISABLED);
	});
	window.displayModal(ModalShadow.Gray);
	if (nameField) window.setFocused(nameField);
}

/** OpenBiographyWindow (GUIRECCommon.py:402–417), BG2 and BG2:EE path. */
export function openBiographyWindow(actor, { loadWindow, getString }) {
	const window = loadWindow(12);
	if (!window) return;
	const area = window.getControl(0);
	// GUIScript.cpp:6090–6105 reads the CRE verbal string slot by index.
	const ref = actor.getVerbalConstant(Verbal.Bio);
	if (area) {
		area.setText(ref > 0 && ref !== 0xffffffff ? getString(ref) : "");
		// Put the host's keyboard focus on the scrollable biography at open.
		if (area.text) window.setFocused(area);
	}
	const done = window.getControl(2);
	done?.setText(getString(11973));
	done?.setAction(ControlAction.Click, () => window.close());
	window.displayModal(ModalShadow.Gray);
}
