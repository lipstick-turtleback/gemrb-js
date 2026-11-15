// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Game.cpp core/Game.h
// Purpose: Quest journal entries and section rules.
// Readiness: 77% (partial) / 88% (partial)
// Priority: wave 5
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Journal state from GemRB core/Game.cpp:1009–1127.

import { HCStrings } from "../includes/strrefs.js";
import { GFFlags } from "./globals.js";
import { ieStrRef } from "./ie_types.js";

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

	/** AddJournalEntry (Game.cpp:1029–1098). */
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

	/** Feedback branch of AddJournalEntry (Game.cpp:1068–1095). */
	#notify(ref, feedback) {
		const change = this.getConstantStrRef(HCStrings.JournalChange);
		const header = this.getString(change);
		const detail = this.getString(feedback === ieStrRef.INVALID ? ref : feedback).split("\n", 1)[0];
		if (this.hasMiscFeedback()) {
			if (this.hasFeature(GFFlags.ONSCREEN_TEXT)) {
				this.emit({ type: "onscreen", constant: HCStrings.JournalChange, duration: 120 });
			} else {
				// Presentation projects these strings without GemRB's GUI markup.
				this.emit({ type: "message", header, detail });
			}
		}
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
