// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * r2279 — IWD:EE random treasure (audit-iwdee-random-treasure-2026-12-11.md).
 *
 * IRT-1: the composed IWD:EE profile keeps GemRB's iwd `randitem.2da` (`RND RNDTRES`),
 * not bg2ee's (`RND 5` → RNDTREAS…). IWD:EE's BG2-style RNDTREAS rows start with a
 * space, so upstream's row parse (2DAImporter.cpp:56–73) gives an empty row name and
 * merges the last two cells.
 * IRT-2: ReadItemTable stores ResRefs, FixedSizeString<8> (ie_types.h:104,
 * Interface.cpp:3158–3183): keys and cells are cut to 8 characters.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { parse2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";
import { GameData } from "../src/core/GameData.js";
import { Table } from "../src/core/Table.js";
import {
	UNHARDCODED_BG2EE,
	UNHARDCODED_IWD,
	UNHARDCODED_IWDEE,
} from "../src/data/unhardcoded/index.js";

// same shape as gamedata-cores.test.js: tables come through the loadTable service
const gdWith = (tables) =>
	new GameData({ loadTable: (name) => tables[String(name).toLowerCase()] ?? null });

test("IRT-1: the iwdee profile reads GemRB's iwd randitem (RND RNDTRES), not bg2ee's", () => {
	assert.equal(UNHARDCODED_IWDEE["randitem.2da"], UNHARDCODED_IWD["randitem.2da"]);
	assert.notEqual(UNHARDCODED_IWDEE["randitem.2da"], UNHARDCODED_BG2EE["randitem.2da"]);
	const rnd = parse2da(UNHARDCODED_IWDEE["randitem.2da"], "randitem");
	assert.equal(rnd.queryField(1, 0), "RNDTRES");
});

test("IRT-1: a 2DA row with a leading space has an empty name and a merged last cell (upstream parse)", () => {
	// RNDTREAS-shaped: 3 column headers, rows indented by one space.
	const tab = parse2da("2DA V1.0\n*\n2 3 4\n Arow_P1 arow01*8 arow01*8 arow02*8\n", "rndtreas");
	assert.equal(tab.rowNameAt(0), "");
	assert.deepEqual(tab.getRowByIndex(0), ["Arow_P1", "arow01*8", "arow01*8 arow02*8"]);
});

test("IRT-2: ReadItemTable cuts row keys and cells to 8 characters (ResRef)", () => {
	const rt = new Table("2DA V1.0\n*\n2 3\nRNDTRE01X misc21 misc21 misc18\n");
	const gd = gdWith({ rt });
	assert.equal(gd.readItemTable("rt", ""), true);
	assert.equal(gd.RtRows.has("rndtre01x"), false);
	const row = gd.RtRows.get("rndtre01");
	assert.deepEqual(row.ResRefs, ["misc21", "misc21 m"]);
	// prefix + NN is formatted into a ResRef too
	const gd2 = gdWith({ rt });
	gd2.readItemTable("rt", "LONGPREFIX");
	assert.ok(gd2.RtRows.has("longpref"));
});
