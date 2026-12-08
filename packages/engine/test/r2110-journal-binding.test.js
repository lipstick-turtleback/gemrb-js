// r2110 pin: GemRB.SetJournalEntry allocates new text through core->UpdateString.
//
// GUIScript.cpp:5104–5108 makes a non-numeric first argument a *new* string:
// `strref = core->strings->GetNextStrRef (); strref = core->UpdateString (strref, text);`
// (Interface.cpp:1344–1351, the TLK override table). The port's binding spread its arguments
// straight into `setJournalEntry`, whose text branch needs the allocator callback — with none it
// logged "no string table for new text" and returned, so every user note written through the
// binding (GUIJRNL.py:118–122) was dropped. The facade's `CreateString` is that upstream call
// (GUIScript.cpp:5525–5534), and the binding threads it now.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { installPythonBindings, PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

/** The smallest facade the journal binding needs: a game with a journal, and CreateString. */
function facade({ withCreateString = true } = {}) {
	const added = [];
	const game = {
		journal: {
			addJournalEntry: (strRef, section, chapter, feedback) =>
				added.push({ strRef, section, chapter, feedback }),
			deleteJournalEntry: (strRef) => added.push({ deleted: strRef }),
		},
		getGlobal: (name, fallback) => (name === "CHAPTER" ? 3 : fallback),
	};
	const svc = { getGame: () => game };
	if (withCreateString) {
		// Interface::UpdateString with an INVALID ref allocates the next override strref.
		let next = 900000;
		svc.createString = (strref, text) => {
			assert.equal(strref, 0xffffffff, "a new note asks for a fresh StrRef");
			next += 1;
			svc.lastText = text;
			return next;
		};
	}
	return { svc: installPythonBindings(svc), added };
}

test("SetJournalEntry stores new text through the facade's CreateString", () => {
	const { svc, added } = facade();
	svc.SetJournalEntry("a user note", 0, 1, 61434);
	assert.equal(added.length, 1);
	assert.equal(svc.lastText, "a user note");
	assert.equal(added[0].strRef, 900001, "the allocated override ref, not INVALID");
	assert.deepEqual(
		{ ...added[0], strRef: 0 },
		{ strRef: 0, section: 0, chapter: 1, feedback: 61434 },
	);
});

test("SetJournalEntry still pages by the chapter global and deletes by ref", () => {
	const { svc, added } = facade();
	// GUIScript.cpp:5114–5116 — chapter -1 is the GLOBAL CHAPTER.
	svc.SetJournalEntry(12345, 0);
	assert.equal(added[0].chapter, 3);
	// GUIScript.cpp:5117–5119 — a numeric ref with section -1 deletes.
	svc.SetJournalEntry(12345);
	assert.deepEqual(added[1], { deleted: 12345 });
});

test("a facade without CreateString refuses the text and says so (rule 12)", () => {
	const { svc, added } = facade({ withCreateString: false });
	svc.SetJournalEntry("a user note", 0, 1);
	assert.equal(added.length, 0, "nothing is stored without a StrRef");
	assert.equal(typeof PY_BINDINGS.SetJournalEntry, "function");
});
