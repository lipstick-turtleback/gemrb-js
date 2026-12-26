// Interface::GetListFrom2DAInternal/GetListFrom2DA (Interface.cpp:4128–4150):
// column-0 unsigned list, missing table → empty list (also cached), and the
// Interface lists cache keyed by table name (Interface.h:295).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { seedInstance } from "@gemrb-js/formats/core/RNG.js";
import {
	getListFrom2DA,
	getListFrom2DAInternal,
	getResRefFrom2DA,
	resetLists,
} from "../src/core/Interface.js";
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

test("GetResRefFrom2DA picks a random row and returns only three columns (:4108–4126)", () => {
	const table = new Table(
		"2DA V1.0\n0\nMONSTER HIT AREA EXTRA\nR0 M0 H0 A0 X0\nR1 M1 H1 A1 X1\nR2 M2 H2 A2 X2",
	);
	seedInstance(2);
	assert.deepEqual(getResRefFrom2DA("summons", { loadTable: () => table }), ["M2", "H2", "A2"]);
});

test("GetResRefFrom2DA leaves absent outputs empty for short, missing, and empty tables (:4108–4126)", () => {
	const short = new Table("2DA V1.0\n0\nMONSTER HIT\nR0 MON HIT");
	const empty = new Table("2DA V1.0\n0\nMONSTER HIT AREA");
	assert.deepEqual(getResRefFrom2DA("short", { loadTable: () => short }), ["MON", "HIT", ""]);
	assert.deepEqual(getResRefFrom2DA("missing", { loadTable: () => null }), ["", "", ""]);
	assert.deepEqual(getResRefFrom2DA("empty", { loadTable: () => empty }), ["", "", ""]);
});
