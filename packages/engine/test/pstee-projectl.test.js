// SPDX-License-Identifier: GPL-2.0-or-later
// PSTEE-2 / PSTEE-3 (docs/engine/archive/audits/audit-pstee-projectl-2026-12-14.md): PST:EE's
// projectl.ids carries `// comment` tails, and AddSymbols stores an 8-character ResRef.
import assert from "node:assert/strict";
import test from "node:test";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { ProjectileServer } from "../src/core/ProjectileServer.js";

const PSTEE_ROWS = [
	"IDS V1.0",
	"23  spwi101  // chromatic orb - used by spwi101.spl",
	"60  ghost    // howl of pandemonium ghost - used by spwi603.spl",
	"61  stormbld // blade storm blade - used by spwi702.spl",
	"219 --       // originally adder's kiss, unused",
	"1   arrow",
].join("\r\n");

test("PSTEE-2: an IDS row's `//` tail is a comment (NearInfinity IdsMap.java:187–191, WeiDU idslexer.mll:24)", () => {
	const ids = parseIds(PSTEE_ROWS, "projectl");
	assert.equal(ids.symbolOf(23), "spwi101");
	assert.equal(ids.symbolOf(60), "ghost");
	assert.equal(ids.symbolOf(61), "stormbld");
	assert.equal(ids.symbolOf(219), "--");
	assert.equal(ids.symbolOf(1), "arrow", "an uncommented row is unchanged");
	assert.equal(ids.valueOf("GHOST"), 60, "the symbol lookup finds the bare name");
	// A row that is only a comment after the number keeps no symbol, as NearInfinity skips it.
	assert.equal(parseIds("5 // nothing here", "x").pairCount, 0);
});

test("PSTEE-3: AddSymbols keeps an 8-character ResRef (ie_types.h:104, CString.h:93–106)", () => {
	const t = parseIds("IDS V1.0\n3 averyverylongname\n4 short", "projectl");
	// The SymbolMgr view boot.js hands the server (idsAdapter).
	const projlist = {
		getSize: () => t.pairCount,
		getValueIndex: (i) => t.valueAt(i),
		getStringIndex: (i) => t.symbolAt(i),
	};
	const server = new ProjectileServer({ loadSymbol: (n) => (n === "projectl" ? projlist : null) });
	assert.equal(server.projectiles[3].resname, "averyver");
	assert.equal(server.projectiles[4].resname, "short");
});
