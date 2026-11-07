// Journal section enum — JournalSection (Game.h:109–115). GemRB stores the
// underlying byte in GAMJournalEntry.Section ("UnderType(section)"), so the
// sim keeps plain numbers here instead of a JS enum object.
// SPDX-License-Identifier: GPL-2.0-or-later

export const JOURNAL_SECTION_MAIN = 0;
export const JOURNAL_SECTION_UNSOLVED = 1;
export const JOURNAL_SECTION_SOLVED = 2;
export const JOURNAL_SECTION_USER = 3;
export const JOURNAL_SECTION_USER_BIT = 4;
