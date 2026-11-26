// Interface::GetListFrom2DAInternal/GetListFrom2DA (Interface.cpp:4128–4150):
// column-0 unsigned list, missing table → empty list (also cached), and the
// Interface lists cache keyed by table name (Interface.h:295).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { getListFrom2DA, getListFrom2DAInternal, resetLists } from "../src/core/Interface.js";
import { Table } from "../src/core/Table.js";

const gamedata = {
	loadTable: (ref) => (ref === "values" ? new Table("2DA V1.0\n0\nVALUE\n0 7\n1 11\n2 42") : null),
};

test("internal: column 0 unsigned rows (:4128–4141)", () => {
	assert.deepEqual(getListFrom2DAInternal(gamedata, "values"), [7, 11, 42]);
	assert.deepEqual(getListFrom2DAInternal(gamedata, "none"), []);
});

test("cached by table name — same array instance (:4143–4150)", () => {
	const first = getListFrom2DA(gamedata, "values");
	const second = getListFrom2DA(gamedata, "values");
	assert.equal(first, second);
	assert.deepEqual(first, [7, 11, 42]);
	resetLists();
});

test("a missing table's empty list is cached like any other (:4145–4148)", () => {
	const empty = getListFrom2DA(gamedata, "absent");
	assert.deepEqual(empty, []);
	assert.equal(getListFrom2DA(gamedata, "absent"), empty);
	resetLists();
});
