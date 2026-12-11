// SPDX-License-Identifier: GPL-2.0-or-later
// r2284: TranslateStat parses numbers like upstream's valid_unsignednumber
// (Interface.cpp:4157, globals.h:203–215 → strtoul base 0). SPLPROT.2da names its
// stats in hex (`0x10a`); the decimal-only test sent them to the symbol table.
import assert from "node:assert/strict";
import { test } from "node:test";
import { translateStat } from "../src/core/GameData.js";

test("translateStat: hex, octal and decimal numbers bypass the symbol table", () => {
	let asked = 0;
	const svc = {
		loadSymbol: () => {
			asked++;
			return null;
		},
	};
	assert.equal(translateStat("0x10a", svc), 0x10a);
	assert.equal(translateStat("0X1F", svc), 0x1f);
	assert.equal(translateStat("010", svc), 8); // strtoul base 0: leading 0 is octal
	assert.equal(translateStat("231", svc), 231);
	assert.equal(translateStat(" 12abc", svc), 12); // any consumed prefix counts (endpr != string)
	assert.equal(asked, 0, "numeric names never load stats.ids");
});

test("translateStat: a symbol name still resolves through stats.ids", () => {
	const svc = { loadSymbol: () => ({ getValue: (n) => (n === "SOMESTAT" ? 77 : 0xffffffff) }) };
	assert.equal(translateStat("SomeStat", svc), 77);
});
