// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// The lines of the message window (DisplayMessage.cpp).

import { DisplayMessage } from "../core/DisplayMessage.js";
import { getScriptingView } from "../core/GUI/GUIScriptInterface.js";
import { Label } from "../core/GUI/Label.js";
import { TextArea } from "../core/GUI/TextArea.js";
import {
	getDictionary,
	getGameControl as interfaceGetGameControl,
	hasFeature as interfaceHasFeature,
} from "../core/Interface.js";
import { IE_INV_ITEM } from "../core/Inventory.js";

/** @param {object} boot what `bootEngine` has by then */
export function createMessages(boot) {
	const { asControl, emitString, gameData, getString, logger, palettes16At } = boot;

	const displaymsg = new DisplayMessage({
		loadTable: (name, silent) => gameData.loadTable(name, silent),
		getColor: (name) => gameData.getColor(name),
		// core->GetDictionary().Get("EnableRollFeedback", …) — DisplayMessage.cpp:32–35.
		// The value form (name, default), the same shape the GameControl bag uses; the bag
		// carried no reader, so `EnableRollFeedback()` was a constant 0 and IWD2 Cleave's
		// forced roll line could never print (wave 19 W19-S3-02).
		// `getDictionary()` is Interface::GetDictionary (Interface.cpp:2015–2018; boot's own
		// `dictionary` bag is the same store), called directly so an early boot call cannot hit
		// the binding's TDZ.
		getDictionary: (name, def = 0) => getDictionary().get(name) ?? def,
		// DisplayMsgCentered's core->GetGameControl()->SetDisplayText (DisplayMessage.cpp:396),
		// through Interface's canonical store: displaymsg is built before the GameControl (PAU-6).
		setDisplayText: (idx, time) => {
			const gc = interfaceGetGameControl();
			if (gc) gc.setDisplayText(idx, time);
			else logger.warning("DisplayMessage", "SetDisplayText: no GameControl yet ({})", idx);
		},
		// the message-window sinks (DisplayMessage.cpp:133–221). Without them every engine-side
		// displaymsg call (roll strings, constant strings, rest messages) went nowhere.
		getString: (strref, flags) => getString(strref, flags),
		displayMessage: (text, color, target) => emitString(text, target ?? null, { color }),
		// Interface::GetMessageLabel (Interface.cpp:3029–3032) and GetMessageTextArea
		// (:3034–3036) are `GetControl<Label|TextArea>("MsgSys", id)` — a dynamic_cast,
		// so a control of the other class resolves to null. DisplayString's routing
		// (DisplayMessage.cpp:207–231) needs both.
		getMessageLabel: () => asControl("MsgSys", 1, Label),
		getItemName: ({ ItemResRef, Flags }) => {
			const known = Flags & IE_INV_ITEM.IDENTIFIED;
			const itm = gameData.getItem(ItemResRef, true);
			const name = itm && getString(known ? itm.ItemNameIdentified : itm.ItemName);
			return name || (itm ? getString(itm.ItemNameIdentified) : ItemResRef) || "";
		},
		getMessageTextArea: (which = 0) => asControl("MsgSys", which, TextArea),
		// DisplayMarkupString (DisplayMessage.cpp:139–144) appends into the MsgSys
		// TextArea (Interface::GetMessageTextArea, Interface.cpp:3034–3036); only when
		// no message area exists yet (boot narration) does the host seam project it.
		displayMarkup: (text) => {
			const ta = getScriptingView("MsgSys", 0);
			if (ta?.appendText) ta.appendText(text);
			else emitString(text, null);
		},
		getPalette16: (idx) => palettes16At(idx)?.colors ?? null,
		// Interface::HasFeedback (Interface.cpp:3045–3048) gates DisplayMsgCentered and
		// DisplayConstantStringName; without it every refusal (CanSave's "can't save"
		// reasons, SaveGameIterator.cpp:453–550) vanished. Early all-pass until the
		// canonical FeedbackLevel store is wired below (Actor.cpp:1577–1578).
		hasFeedback: () => true,
		// core->HasFeature (Interface.h:391; core-> is Interface) — both on-screen-text limbs gate on
		// GFFlags::ONSCREEN_TEXT (DisplayMessage.cpp:378,395), and the only game whose
		// gemrb.ini sets it is PST (unhardcoded/pst/gemrb.ini:136). The bag carried no
		// reader, so the centred banner (SetDisplayText, wired above) and the floating
		// object text could never run: every "lost an item"/"inventory full"/"door
		// locked" line went to the log instead (MWD-3).
		hasFeature: (flag) => interfaceHasFeature(flag),
	});
	return displaymsg;
}
