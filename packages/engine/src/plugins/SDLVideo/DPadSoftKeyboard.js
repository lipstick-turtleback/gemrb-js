// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/SDLVideo/DPadSoftKeyboard.cpp plugins/SDLVideo/DPadSoftKeyboard.h
// Purpose: DPadSoftKeyboard implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of plugins/SDLVideo/DPadSoftKeyboard.{h,cpp} (r1337 — the former
// "replaced" stub; SDL20Video.h:219 holds the dPadSoftKeyboard member, driven from
// ProcessControllerEvent's text-input d-pad branches).

import { EventMgr } from "../../core/GUI/EventMgr.js";

// DPadSoftKeyboard.h: TOTAL_CHARACTERS_DPAD
const TOTAL_CHARACTERS_DPAD = 37;

export class DPadSoftKeyboard {
	constructor() {
		this.inputActive = false;
		this.emptyInput = false;
		this.currentUpper = false;
		this.currentCharIndex = 0;
		this.inputIndexes = [];
		// lowercase letters, space, nums (DPadSoftKeyboard.h:20–24)
		this.dpadKeys = [
			97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115,
			116, 117, 118, 119, 120, 121, 122, 32, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57,
		];
	}

	/** StartInput (DPadSoftKeyboard.cpp:9–16). */
	startInput() {
		this.inputActive = true;
		this.emptyInput = true;
		this.currentUpper = true;
		this.currentCharIndex = 0;
		this.inputIndexes = [];
	}

	/** StopInput (DPadSoftKeyboard.cpp:18–21). */
	stopInput() {
		this.inputActive = false;
	}

	/** IsInputActive (DPadSoftKeyboard.cpp:23–26). */
	isInputActive() {
		return this.inputActive;
	}

	/** GetTextEvent (DPadSoftKeyboard.cpp:28–38) — uppercase shifts a–z by -32. */
	getTextEvent() {
		let modKeyValue = this.dpadKeys[this.currentCharIndex];
		if (this.currentUpper && modKeyValue >= 97 && modKeyValue <= 122) {
			modKeyValue -= 32;
		}
		return EventMgr.createTextEvent(String.fromCharCode(modKeyValue));
	}

	/** ToggleUppercase (DPadSoftKeyboard.cpp:40–49). */
	toggleUppercase() {
		if (this.emptyInput) {
			this.emptyInput = false;
		}
		if (this.dpadKeys[this.currentCharIndex] >= 97 && this.dpadKeys[this.currentCharIndex] <= 122) {
			this.currentUpper = !this.currentUpper;
		}
	}

	/** RemoveCharacter (DPadSoftKeyboard.cpp:51–64). */
	removeCharacter() {
		if (this.inputIndexes.length === 0) {
			this.emptyInput = true;
			this.currentUpper = true;
			this.currentCharIndex = 0;
		} else {
			this.currentCharIndex = this.inputIndexes.pop();
			if (this.inputIndexes.length === 0) {
				this.currentUpper = true;
			}
		}
	}

	/** AddCharacter (DPadSoftKeyboard.cpp:68–77). */
	addCharacter() {
		if (this.emptyInput) {
			this.emptyInput = false;
		} else {
			this.currentUpper = false;
			this.inputIndexes.push(this.currentCharIndex);
			this.currentCharIndex = 0;
		}
	}

	/** NextCharacter (DPadSoftKeyboard.cpp:79–89) — wraps at the end. */
	nextCharacter() {
		if (this.emptyInput) {
			this.emptyInput = false;
		} else {
			this.currentCharIndex++;
			if (this.currentCharIndex >= TOTAL_CHARACTERS_DPAD) {
				this.currentCharIndex = 0;
			}
		}
	}

	/** PreviousCharacter (DPadSoftKeyboard.cpp:89–98) — wraps at the start. */
	previousCharacter() {
		if (this.emptyInput) {
			this.emptyInput = false;
		} else {
			this.currentCharIndex--;
			if (this.currentCharIndex < 0) {
				this.currentCharIndex = TOTAL_CHARACTERS_DPAD - 1;
			}
		}
	}
}
