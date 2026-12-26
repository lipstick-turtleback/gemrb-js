// Real-disc verification for the CRE V1.0 codec. Skipped unless the
// (gitignored, never-committed) BG2 demo data is present and enabled:
//
//   GRB_TEST_DATA=1 npm test
//
// This is the suite that validates the byte table in
// packages/engine-docs/mechanics/resources/cre-v1.md against all 3154 classic CREs in the
// demo's Creature.bif — byte-identical round-trips plus semantic spot
// checks on hand-picked creatures (MONTARES the mage, an effect-bearing
// creature, a stub).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { parse2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { UNHARDCODED_BG2EE } from "../src/data/unhardcoded/index.js";
import {
	decodeCreEffect,
	importCreature,
	parseCre,
	putActor,
	serializeCre,
} from "../src/plugins/CREImporter/CREImporter.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

/** Load every CRE V1.0 entry from the demo Creature.bif. */
async function loadDemoCres() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { openBifArchive } = await import("@gemrb-js/engine");
	const game = gameFolder("bg2-demo/game/");
	const fs = new NodeFilesystem(game);
	const file = await fs.open("data/Creature.bif");
	const ar = await openBifArchive(file);
	const out = [];
	for (const e of ar.fileEntries) {
		const bytes = ar.reader.data.subarray(e.dataOffset, e.dataOffset + e.fileSize);
		if (bytes.subarray(0, 8).join() === "67,82,69,32,86,49,46,48") {
			// BIF entries are keyed by numeric resource id, not the resref name
			out.push({ resRef: String(e.locator), bytes });
		}
	}
	await file.close(); // Node ≥24: unclosed RandomAccessFile throws at exit
	return out;
}

test("every BG2 demo CRE round-trips byte-identically", { skip }, async () => {
	const cres = await loadDemoCres();
	assert.ok(cres.length > 3000, `expected 3000+ CREs, found ${cres.length}`);
	let ok = 0;
	for (const { resRef, bytes } of cres) {
		const out = serializeCre(parseCre({ name: resRef, bytes }));
		// ReadResRef = ReadRTrimString (DataStream.h:36,142) rtrims and FixedSizeString::
		// erase NUL-fills (CString.h:147–152), and WriteResRef writes all 8 bytes — so a
		// space-padded resref field in the original file writes back NUL-padded, exactly
		// like upstream. Allow only that space→NUL transformation; anything else fails.
		let diff = -1;
		if (out.length !== bytes.length) {
			diff = -2;
		} else {
			for (let i = 0; i < bytes.length; i++) {
				if (out[i] !== bytes[i] && !(bytes[i] === 0x20 && out[i] === 0x00)) {
					diff = i;
					break;
				}
			}
		}
		if (diff !== -1) {
			assert.fail(
				`${resRef}: round-trip differs at ${diff === -2 ? `length ${bytes.length} vs ${out.length}` : `0x${diff.toString(16)}`}`,
			);
		}
		// the round-trip must also be a fixpoint
		const again = serializeCre(parseCre({ name: resRef, bytes: out }));
		assert.ok(
			again.length === out.length && again.every((v, i) => v === out[i]),
			`${resRef}: serialize(parse(out)) is not a fixpoint`,
		);
		ok++;
	}
	assert.equal(ok, cres.length);
});

test("CRE layout invariants hold across the whole corpus", { skip }, async () => {
	const cres = await loadDemoCres();
	let withItems = 0;
	let withPages = 0;
	let withEffects = 0;
	let v1effects = 0;
	for (const { resRef, bytes } of cres) {
		const cre = parseCre({ name: resRef, bytes });
		// BG2 classic: 38 slot region, dialog always present as "NONE" here
		assert.equal(cre.itemSlots.length, 40);
		if (cre.items.length > 0) withItems++;
		if (cre.spellPages.length > 0) withPages++;
		if (cre.effects.length > 0) withEffects++;
		if (cre.totSceff === 0 && cre.effects.length > 0) v1effects++;
		if (cre.effects.length > 0) {
			const stride = cre.totSceff === 1 ? 264 : 48;
			for (const e of cre.effects) assert.equal(e.bytes.length, stride);
			// decode the view on a sample to prove the 264 B walk never runs off
			for (const e of cre.effects.slice(0, 2)) {
				const fx = decodeCreEffect(e.bytes);
				assert.ok(fx.opcode < 700, `${resRef}: implausible opcode ${fx.opcode}`);
			}
		}
	}
	assert.ok(withItems > 100, `expected many item-bearing CREs, found ${withItems}`);
	assert.ok(withPages > 100, `expected many spell-book CREs, found ${withPages}`);
	assert.ok(withEffects > 100, `expected many effect-bearing CREs, found ${withEffects}`);
	assert.equal(v1effects, 0, "BG2 demo should have no V1-format effect blocks");
});

test("MONTARES (mage, 321 known / 970 memorized) decodes as measured", { skip }, async () => {
	const cres = await loadDemoCres();
	// BIF locators are numeric; identify by the measured 16688-byte size.
	const montares = cres.find((c) => c.bytes.length === 16688);
	assert.ok(montares, "MONTARS present in Creature.bif");
	const cre = parseCre({ name: "MONTARS", bytes: montares.bytes });
	assert.equal(cre.knownSpells.length, 321);
	assert.equal(cre.spellPages.length, 17);
	assert.equal(cre.memorizedSpells.length, 970);
	assert.equal(cre.items.length, 6);
	assert.equal(cre.effects.length, 0);
	assert.equal(cre.totSceff, 1);
	assert.equal(cre.dialogResRef, "NONE");
	// spell pages must address the memorized array in bounds
	let total = 0;
	for (const p of cre.spellPages) {
		assert.ok(p.memorizedIndex + p.memorizedCount <= cre.memorizedSpells.length);
		total += p.memorizedCount;
	}
	assert.ok(total > 900);
	assertIdenticalRoundTrip(cre, montares.bytes);
});

test("a real effect-bearing CRE survives the opaque-effect round-trip", { skip }, async () => {
	const cres = await loadDemoCres();
	const fx = cres.find((c) => parseCre({ name: c.resRef, bytes: c.bytes }).effects.length > 0);
	assert.ok(fx, "at least one effect-bearing CRE");
	const cre = parseCre({ name: fx.resRef, bytes: fx.bytes });
	assert.equal(cre.totSceff, 1);
	for (const e of cre.effects) {
		const v = decodeCreEffect(e.bytes);
		assert.equal(v.version, 2);
		assert.equal(e.bytes.length, 264);
	}
	assertIdenticalRoundTrip(cre, fx.bytes);
});

test("a real stub CRE (no sections) round-trips", { skip }, async () => {
	const cres = await loadDemoCres();
	const stub = cres.find((c) => c.bytes.length < 1100);
	assert.ok(stub, "at least one tiny CRE");
	const cre = parseCre({ name: stub.resRef, bytes: stub.bytes });
	assertIdenticalRoundTrip(cre, stub.bytes);
});

function assertIdenticalRoundTrip(cre, src) {
	const out = serializeCre(cre);
	assert.equal(out.length, src.length);
	for (let i = 0; i < src.length; i++) assert.equal(out[i], src[i], `drift at 0x${i.toString(16)}`);
}

test("every BG2 demo CRE survives load + PutActor with its meaning and is a fixpoint", {
	skip,
}, async () => {
	const slottype = parse2da(UNHARDCODED_BG2EE["slottype.2da"], "slottype");
	const services = { gameData: { loadTable: (name) => (name === "slottype" ? slottype : null) } };
	const write = (name, bytes) =>
		putActor(importCreature(parseCre({ name, bytes }), services), services);
	// BG1/BG2 keep only the low three item flag bits (CREImporter.cpp:1997–2006).
	const slots = (c) =>
		c.itemSlots
			.slice(0, 38)
			.map((i) =>
				i === 0xffff ? "" : `${c.items[i].resRef}:${c.items[i].charge1}:${c.items[i].flags & 7}`,
			)
			.join("|");
	const spells = (c) => {
		const known = c.knownSpells.map((s) => `${s.type}:${s.level}:${s.resRef}`).sort();
		const memorized = c.spellPages.flatMap((p) =>
			c.memorizedSpells
				.slice(p.memorizedIndex, p.memorizedIndex + p.memorizedCount)
				.map((s) => `${p.type}:${p.level}:${s.resRef}:${s.flags}`),
		);
		const pages = c.spellPages.map((p) => `${p.type}:${p.level}:${p.slotCount}`).sort();
		return `${known}/${memorized.sort()}/${pages}`;
	};
	let dropped = 0;
	for (const { resRef, bytes } of await loadDemoCres()) {
		const before = parseCre({ name: resRef, bytes });
		const once = write(resRef, bytes);
		const after = parseCre({ name: resRef, bytes: once });
		for (const key of [
			"longStrRef",
			"xp",
			"gold",
			"hp",
			"maxHp",
			"animId",
			"kit",
			"class",
			"scriptName",
		])
			assert.equal(after[key], before[key], `${resRef} ${key}`);
		assert.equal(slots(after), slots(before), `${resRef} items`);
		assert.equal(spells(after), spells(before), `${resRef} spells`);
		// while-equipped, unsaved and expired effects are not persistent (Effect::Persistent)
		const unsaved = before.effects.filter((e) =>
			[2, 5, 8, 11].includes(decodeCreEffect(e.bytes).timingMode),
		);
		assert.equal(after.effects.length, before.effects.length - unsaved.length, `${resRef} effects`);
		dropped += unsaved.length;
		assert.deepEqual(write(resRef, once), once, `${resRef} is not a fixpoint`);
	}
	assert.equal(dropped, 2, "the demo's two while-equipped CRE effects");
});
