// Interface::EventFlag inline law (Interface.h:714–726): OR/AND-NOT flag ops and
// ResetActionBar writing ActionLevel=0 plus EF_ACTION.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	EventFlags,
	getEventFlag,
	resetActionBar,
	resetEventFlag,
	setEventFlag,
	setEventFlagValue,
} from "../src/core/Interface.js";

test("SetEventFlag ORs, ResetEventFlag clears only that bit (Interface.h:714–720)", () => {
	setEventFlagValue(0);
	setEventFlag(EventFlags.SELECTION);
	setEventFlag(EventFlags.ACTION);
	assert.equal(getEventFlag(), EventFlags.SELECTION | EventFlags.ACTION);
	resetEventFlag(EventFlags.ACTION);
	assert.equal(getEventFlag(), EventFlags.SELECTION);
});

test("ResetActionBar sets ActionLevel=0 and EF_ACTION (Interface.h:721–726)", () => {
	setEventFlagValue(0);
	const dictionary = new Map([["ActionLevel", 3]]);
	resetActionBar(dictionary);
	assert.equal(dictionary.get("ActionLevel"), 0);
	assert.equal(getEventFlag() & EventFlags.ACTION, EventFlags.ACTION);
});
