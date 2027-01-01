// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/GUICG19.py
// Purpose: BG2 character-generation voice set selection (GUICG 19).
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { RESOURCE_DIRECTORY } from "../core/Interface.js";
import { textRef } from "../games/index.js";
import { textAreaListResources } from "../plugins/GUIScript/GUIScript.js";
import { positionCharGenWin, slotActor } from "./CharGenCommon.js";
import { addDefaultVoiceSet, overrideDefaultVoiceSet } from "./GUICommon.js";

// the available sounds (GUICG19.py:16–21) — exactly the upstream 31 entries:
// a-l, then m,s,t,u,v (n,o,p,q,r,w are NOT valid voice-set suffixes), _, x, y, z, 0-9
const SoundSequence = [..."abcdefghijklm", ..."stuv", "_", ..."xyz", ..."0123456789"];
let SoundIndex = 0;

/** OnLoad (GUICG19.py:25–58). */
export function onLoad(svc) {
	const pc = slotActor(svc, "GUICG19");
	if (!pc) return null;
	const charSoundWindow = svc.loadWindow(19, "GUICG");
	if (!charSoundWindow) {
		Log(LogLevel.ERROR, "GUICG19", "OnLoad: GUICG window 19 is unavailable");
		return null;
	}
	positionCharGenWin(charSoundWindow);
	const voiceList = charSoundWindow.getControl(45);
	if (!voiceList) {
		Log(LogLevel.ERROR, "GUICG19", "OnLoad: GUICG:19 has no voice list");
		charSoundWindow.close();
		return null;
	}
	const voices =
		textAreaListResources(svc.gs ?? svc, voiceList, RESOURCE_DIRECTORY.CHR_SOUNDS) ?? [];
	const standard = addDefaultVoiceSet(voiceList, voices, svc);
	// ChangeVoice (GUICG19.py:85–89): play from the start of the sequence again.
	voiceList.setAction(ControlAction.CustomAction, () => {
		SoundIndex = 0;
	});
	// preselect the default entry to avoid an infinite loop if Play is pressed immediately
	// Port deviation (rule 25; VOICESEX-1): a game without one begins with a voice of the hero's gender ("male1", "ffight1"),
	// not with the first of the list, which gave a man "female1".
	const letter = pc.getStat(IE.IE_SEX) === IE.SEX_FEMALE ? "f" : "m";
	const own = standard ? 0 : voices.findIndex((voice) => voice.toLowerCase().startsWith(letter));
	voiceList.setValue(Math.max(own, 0));

	const charSound = () =>
		overrideDefaultVoiceSet(svc, pc.getStat(IE.IE_SEX), voiceList.queryText());
	const playButton = charSoundWindow.getControl(47);
	playButton?.setState(ButtonState.UNPRESSED);
	playButton?.setAction(ControlAction.Click, () => {
		// PlayPress (GUICG19.py:58–72)
		const sound = charSound();
		let limit = 30;
		while (!svc.hasResource?.(sound + SoundSequence[SoundIndex], SClassID.IE_WAV_CLASS_ID)) {
			nextSound();
			limit -= 1;
			if (limit === 0) break;
		}
		// play the sound like it was a speech, so any previous yells are quieted
		if (svc.playSound) svc.playSound(sound + SoundSequence[SoundIndex], "CHARACT0");
		else Log(LogLevel.WARNING, "GUICG19", "PlayPress: no audio seam for {}", sound);
		nextSound();
	});
	playButton?.setText(svc.getString(17318));
	charSoundWindow.getControl(50)?.setText(svc.getString(textRef(svc, 11315)));

	const backButton = charSoundWindow.getControl(10);
	backButton?.setText(svc.getString(15416));
	backButton?.setHotKey(GEM_KEY.ESCAPE, 0, false); // MakeEscape
	const doneButton = charSoundWindow.getControl(0);
	doneButton?.setText(svc.getString(11973));
	doneButton?.setHotKey(GEM_KEY.RETURN, 0, false); // MakeDefault

	// NextPress (GUICG19.py:98–110) — GemRB.SetPlayerSound → Actor::SetSoundFolder.
	doneButton?.setAction(ControlAction.Click, () => {
		pc.setSoundFolder(charSound());
		charSoundWindow.close();
		svc.setNextScript("CharGen8"); // name
	});
	// BackPress (GUICG19.py:90–96)
	backButton?.setAction(ControlAction.Click, () => {
		charSoundWindow.close();
		svc.setNextScript("GUICG13");
	});
	charSoundWindow.focus();
	return charSoundWindow;
}

/** NextSound (GUICG19.py:77–80). */
function nextSound() {
	SoundIndex += 1;
	if (SoundIndex >= SoundSequence.length) SoundIndex = 0;
}
