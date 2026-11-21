// SPDX-License-Identifier: GPL-2.0-or-later

import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { TextArea } from "../core/GUI/TextArea.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { ieStrRef } from "../core/ie_types.js";
import { Verbal } from "../core/Scriptable/Actor.js";
import { IE } from "../includes/ie_stats.js";

const DEFAULT_BIOGRAPHY = 33347;

function bindButton(window, id, text, onPress) {
	const button = window.getControl(id);
	button?.setText(text);
	if (onPress) button?.setAction(ControlAction.Click, onPress);
	return button;
}

/** OpenCustomizeWindow (GUIRECCommon.py:54–113), biography controls. */
export function openCustomizeWindow(actor, services) {
	const { loadWindow, getString, createString } = services;
	const window = loadWindow(17);
	if (!window) return;
	// Portrait, sound, colour and script are separate Customize actions awaiting their own ports.
	for (const [id, ref] of [
		[0, 11961],
		[1, 10647],
		[2, 10646],
		[3, 17111],
	]) {
		bindButton(window, id, getString(ref))?.setState(ButtonState.DISABLED);
	}
	const biography = bindButton(window, 9, getString(18003), () =>
		openBiographyEditWindow(actor, services),
	);
	if (!(actor.getStat(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE) || !createString)
		biography?.setState(ButtonState.DISABLED);
	window.getControl(5)?.setText(getString(11327));
	const close = () => window.close();
	const done = bindButton(window, 7, getString(11973), close);
	bindButton(window, 8, getString(13727), close);
	window.displayModal(ModalShadow.Gray);
	if (done) window.setFocused(done);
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
	window.getControl(6)?.removeFromSuperview();
	const area = new TextArea(original.frame, original.font);
	area.controlId = original.controlId;
	area.editable = true;
	area.textColor = { r: 215, g: 215, b: 215 }; // GUIDefines.py:71
	const parent = original.superView;
	parent.addSubviewInFrontOfView(area, original);
	original.removeFromSuperview();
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

/** OpenBiographyWindow (GUIRECCommon.py:402–417), BG2 and BG2:EE path. */
export function openBiographyWindow(actor, { loadWindow, getString }) {
	const window = loadWindow(12);
	if (!window) return;
	const area = window.getControl(0);
	// GUIScript.cpp:6090–6105 reads the CRE verbal string slot by index.
	const ref = actor.getVerbalConstant(Verbal.Bio);
	if (area) {
		area.setText(ref > 0 && ref !== 0xffffffff ? getString(ref) : "");
		// Put browser keyboard focus on the scrollable biography at open.
		if (area.text) window.setFocused(area);
	}
	const done = window.getControl(2);
	done?.setText(getString(11973));
	done?.setAction(ControlAction.Click, () => window.close());
	window.displayModal(ModalShadow.Gray);
}
