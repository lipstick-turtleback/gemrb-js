// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Game.cpp
// Purpose: Quest journal entries, sections and the feedback lines (Game.cpp:1009–1127).
// Readiness: 99% (partial)
// Priority: wave 5
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Journal state from GemRB core/Game.cpp:1009–1127.

import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { HCStrings } from "../includes/strrefs.js";

/** JournalSection (Game.h:109–115). */
export const JournalSection = Object.freeze({
	Main: 0,
	Unsolved: 1,
	Solved: 2,
	User: 3,
	UserBit: 4,
});

/**
 * Game journal. Entries use the core GAM parser/writer record fields
 * (Game.h:122–129, GAMImporter.cpp:553–565,679–693).
 */
export class Journal {
	constructor(
		game,
		{
			hasFeature = () => false,
			hasMiscFeedback = () => false,
			getString = () => "",
			getConstantStrRef = () => ieStrRef.INVALID,
			getStringSound = () => "",
			emit = () => {},
		} = {},
	) {
		this.game = game;
		this.hasFeature = hasFeature;
		this.hasMiscFeedback = hasMiscFeedback;
		this.getString = getString;
		this.getConstantStrRef = getConstantStrRef;
		this.getStringSound = getStringSound;
		this.emit = emit;
		this.entries = [];
	}

	/** DeleteJournalEntry (Game.cpp:1009–1017). The invalid strref clears all entries. */
	deleteJournalEntry(strRef) {
		const ref = strRef >>> 0;
		if (ref === ieStrRef.INVALID) {
			this.entries.length = 0;
			return;
		}
		for (let i = this.entries.length - 1; i >= 0; i--) {
			if (this.entries[i].strRef === ref) this.entries.splice(i, 1);
		}
	}

	/** DeleteJournalGroup (Game.cpp:1019–1027). */
	deleteJournalGroup(group) {
		const id = group & 0xff;
		for (let i = this.entries.length - 1; i >= 0; i--) {
			if (this.entries[i].group === id) this.entries.splice(i, 1);
		}
	}

	/** AddJournalEntry (Game.cpp:1029–1098). The entry's chapter is always the CHAPTER
	 * global (:1042–1045,1057–1060) — upstream has no per-call override, so neither do we. */
	addJournalEntry(strRef, section, group, feedback = ieStrRef.INVALID) {
		const ref = strRef >>> 0;
		const dest = section & 0xff;
		const id = group & 0xff;
		const existing = this.findJournalEntry(ref);
		if (existing?.section === dest) return false;

		const chapter = this.hasFeature(GFFlags.NO_NEW_VARIABLES)
			? 0
			: (this.game.locals?.find("CHAPTER")?.value ?? 0) & 0xff;
		const gameTime = this.game.gameTime >>> 0;
		if (existing) {
			if (dest !== JournalSection.Solved || !id) {
				Object.assign(existing, { section: dest, group: id, chapter, gameTime });
				return true;
			}
			// Upstream deletes the requested group even when the old entry has
			// a different group. The old entry can survive the append.
			this.deleteJournalGroup(id);
		}
		this.entries.push({ strRef: ref, gameTime, chapter, unknown09: 0, section: dest, group: id });
		this.#notify(ref, feedback >>> 0);
		return true;
	}

	/** Feedback branch of AddJournalEntry (Game.cpp:1068–1098) — upstream builds the
	 * message-window markup first ("\n[color=bcefbc]" + JournalChange + " - [/color]
	 * [p][color=ffd4a9]" + first line + "[/color][/p]"), routes it through
	 * displaymsg->DisplayMarkupString (or GameControl::SetDisplayText under
	 * ONSCREEN_TEXT), then plays the base string's own sound (pst/bg2). */
	#notify(ref, feedback) {
		const change = this.getConstantStrRef(HCStrings.JournalChange);
		let message = `\n[color=bcefbc]${this.getString(change)}`;
		const detailRef = feedback === ieStrRef.INVALID ? ref : feedback;
		const detail = this.getString(detailRef);
		if (detail) {
			// cutting off the strings at the first crlf
			const newlinePos = detail.indexOf("\n");
			const line = newlinePos === -1 ? detail : detail.slice(0, newlinePos);
			message += ` - [/color][p][color=ffd4a9]${line}[/color][/p]`;
		} else {
			message += "[/color]\n";
		}
		if (this.hasMiscFeedback()) {
			if (this.hasFeature(GFFlags.ONSCREEN_TEXT)) {
				this.emit({ type: "onscreen", constant: HCStrings.JournalChange, duration: 120 });
			} else {
				this.emit({ type: "markup", text: message });
			}
		}
		// pst/bg2 also has a sound attached to the base string, so play it manually
		const sound = this.getStringSound(change);
		if (sound) this.emit({ type: "sound", sound });
	}

	/** Loaded entry overload (Game.cpp:1100–1103). Keep order, duplicates and raw bytes. */
	appendLoadedEntry(entry) {
		this.entries.push({ ...entry });
	}

	/** GetJournalCount / FindJournalEntry / GetJournalEntry (Game.cpp:1105–1127). */
	getJournalCount() {
		return this.entries.length;
	}

	findJournalEntry(strRef) {
		const ref = strRef >>> 0;
		return this.entries.find((entry) => entry.strRef === ref) ?? null;
	}

	getJournalEntry(index) {
		return this.entries[index >>> 0] ?? null;
	}
}
