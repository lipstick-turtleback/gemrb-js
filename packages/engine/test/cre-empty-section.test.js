// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Cre, parseCre, serializeCre } from "../src/plugins/CREImporter/CREImporter.js";

test("CRE: garbage offset of an EMPTY section is ignored and preserved (EE OHHGHST1)", () => {
	// GemRB reads a section only when its count is non-zero. The memorized-spells offset lives at 0x2b0.
	const bytes = serializeCre(new Cre());
	new DataView(bytes.buffer, bytes.byteOffset).setUint32(0x2b0, 14724, true);
	const cre = parseCre({ name: "x", bytes });
	assert.equal(cre.memorizedSpells.length, 0);
	assert.deepEqual(Buffer.from(serializeCre(cre)), Buffer.from(bytes));
});
