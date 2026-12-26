// SPDX-License-Identifier: GPL-2.0-or-later
// PST-SAVE-2 (writer half): PutHeader's V2_2 arms, PutActorIWD2, PutIWD2Spellpage and the V2_2
// section table (CREImporter.cpp:2011–2236, 2393–2431, 2590–2786), plus WriteChrHeader (:503–617).
import assert from "node:assert/strict";
import test from "node:test";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Game } from "../src/core/Game.js";
import {
	CREKnownSpell,
	IE_IWD2_SPELL_DOMAIN,
	IE_IWD2_SPELL_SORCERER,
	IE_IWD2_SPELL_WIZARD,
} from "../src/core/Spellbook.js";
import { GAMVersion } from "../src/core/versions.js";
import {
	CRE_V2_2,
	importCharacter,
	importCreature,
	parseCre,
	putActor,
	putCharacter,
	releaseMemoryCRE,
	resolveSpellName,
	serializeCre,
} from "../src/plugins/CREImporter/CREImporter.js";
import { gamStoredFileSize, parseGam, putGame } from "../src/plugins/GAMImporter/GAMImporter.js";
import { buildIwd2Cre, services } from "./iwd2-cre-fixture.js";

const parse = (bytes) => parseCre({ name: "IWD2.CRE", bytes });
const load = () => importCreature(parse(buildIwd2Cre()), services());
const page = (cre, type, level) => cre.iwd2.pages[type * 9 + level];

test("PST-SAVE-2: an unedited V2.2 record serializes byte for byte", () => {
	const bytes = buildIwd2Cre();
	bytes[8 + 768 + 5] = 0xab; // a byte the oracle skips
	assert.deepEqual([...serializeCre(parse(bytes))], [...bytes]);
});

test("PST-SAVE-2: a live IWD2 actor writes a V2.2 record its own reader takes back", () => {
	releaseMemoryCRE();
	const source = parse(buildIwd2Cre());
	const out = parse(putActor(load()));
	assert.equal(out.version, CRE_V2_2);
	assert.equal(out.totSceff, 1, "V2.2 always writes V2 effects (:1849)");
	assert.equal(out.xpValue, 777, "the dword kept aside, not the CR (:2024–2025)");
	assert.equal(out.kit, 0x8000, "no word swap (:2231)");
	assert.equal(out.scriptName, "IWDNPC");
	assert.equal(out.dialogResRef, "IWDDLG");
	assert.equal(out.strrefs[63], 4321);
	assert.equal(out.iwd2.specificsScript, "None", "an unset slot without `empty` (:2161)");
	const hide = source.iwd2.stats.findIndex(([stat]) => stat === IE.IE_HIDEINSHADOWS);
	const want = source.iwd2.stats.map((pair, i) => (i === hide ? [pair[0], 0] : pair));
	assert.deepEqual(out.iwd2.stats, want, "every stat but the first hide byte, filled (:2060)");
	assert.equal(out.itemSlots[49], 0, "the 50th slot");
	assert.equal(out.itemSlots[50], 4, "weapon set 2 is stored doubled again (:1964–1968)");
	assert.equal(out.items[0].resRef, "SW1H01");
	releaseMemoryCRE();
});

test("PST-SAVE-2: PutIWD2Spellpage's counts and slot rules", () => {
	releaseMemoryCRE();
	const actor = load();
	const sorcerer = actor.spellbook.getSpellMemorization(IE_IWD2_SPELL_SORCERER, 0);
	sorcerer.knownSpells.push(new CREKnownSpell("NOLIST", 0, IE_IWD2_SPELL_SORCERER));
	sorcerer.SlotCount = 3;
	sorcerer.SlotCountWithBonus = 5;
	const lines = [];
	const writer = { writeLogMessage: (m) => lines.push(m.message), flush() {} };
	addLogWriter(writer);
	const cre = parse(putActor(actor));
	removeLogWriter(writer);
	const wizard = page(cre, IE_IWD2_SPELL_WIZARD, 0);
	assert.deepEqual(wizard.entries, [{ index: 0, total: 2, memorized: 1, unknown: 0 }]);
	assert.deepEqual([wizard.slotCount, wizard.slotCountWithBonus], [3, 0], "books drop the bonus");
	const domain = page(cre, IE_IWD2_SPELL_DOMAIN, 0);
	assert.equal(domain.entries[0].index, 1);
	assert.deepEqual([domain.slotCount, domain.slotCountWithBonus], [0, 0], "not stored (:2612)");
	const known = page(cre, IE_IWD2_SPELL_SORCERER, 0);
	assert.deepEqual(
		[known.slotCount, known.slotCountWithBonus],
		[3, 3],
		"min(bonus, slots) (:2611)",
	);
	assert.equal(known.entries[0].index, 0xffffffff, "ResolveSpellName's -1");
	assert.ok(lines.some((l) => /No IWD2 list entry for NOLIST/.test(l)));
	assert.equal(resolveSpellName("SPPR101", 16, IE_IWD2_SPELL_DOMAIN), -1, "level ≥ 16 (:212)");
	releaseMemoryCRE();
});

test("PST-SAVE-2: an exported CHR V2.2 is read back by its own offset", () => {
	releaseMemoryCRE();
	const actor = load();
	actor.createStats();
	const stats = actor.PCStats;
	for (let i = 0; i < 8; i++) stats.QuickWeaponSlots[i] = 10 + i;
	stats.QuickSpells = ["SPWI101", "SPIN101", "SPSO101", "", "", "", "", "", ""];
	stats.QuickSpellBookType = [6, 0xff, 0xfe, 0, 0, 0, 0, 0, 0];
	for (let i = 0; i < 9; i++) stats.QSlots[i + 3] = 50 + i;
	stats.SoundFolder = "Male1";
	stats.SoundSet = "SNDSET";
	stats.ExtraSettings[3] = 5;
	const bytes = putCharacter(actor);
	assert.equal(new TextDecoder().decode(bytes.subarray(0, 8)), "CHR V2.2");
	// upstream declares 0x21c but writes 0x224 bytes, so its offset misses the CRE
	assert.equal(new DataView(bytes.buffer).getUint32(40, true), 0x224);
	assert.equal(new TextDecoder().decode(bytes.subarray(0x224, 0x22c)), CRE_V2_2);
	const back = importCharacter({ name: "x.chr", bytes }, services(), 1).PCStats;
	for (const key of ["QuickWeaponSlots", "QuickSpells", "QuickSpellBookType", "QSlots"])
		assert.deepEqual([...back[key]], [...stats[key]], key);
	assert.equal(back.SoundFolder, "male1", "WriteStringLC (:605)");
	assert.equal(back.SoundSet, "SNDSET");
	assert.equal(back.ExtraSettings[3], 5);
	releaseMemoryCRE();
});

test("PST-SAVE-2: an IWD2 save carries a party member's CRE V2.2 out and back", () => {
	releaseMemoryCRE();
	const actor = load();
	actor.AreaName = "AR1000";
	const game = new Game();
	game.version = GAMVersion.IWD2;
	game.joinParty(actor, 0);
	const svc = services();
	const out = new MemoryStream("ICEWIND2.gam", new Uint8Array(gamStoredFileSize(game, svc)));
	assert.equal(putGame(out, game, svc), 0);
	const gam = parseGam({ name: "ICEWIND2.gam", bytes: out.data }, svc);
	const back = importCreature(parse(gam.party[0].embeddedCre), services());
	assert.equal(back.BaseStats[IE.IE_LEVELMAGE], 5);
	assert.equal(back.BaseStats[IE.IE_CR], 11);
	assert.equal(back.inventory.getSlotItem(50)?.ItemResRef, "SW1H01");
	const wizard = back.spellbook.getSpellMemorization(IE_IWD2_SPELL_WIZARD, 0);
	assert.deepEqual(
		wizard.memorizedSpells.map((s) => [s.SpellResRef, s.Flags]),
		[
			["SPWI101", 1],
			["SPWI101", 0],
		],
	);
	releaseMemoryCRE();
});
