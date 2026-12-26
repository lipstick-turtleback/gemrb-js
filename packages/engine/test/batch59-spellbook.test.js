// Spellbook tests — port of GemRB core/Spellbook.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import { strict as assert } from "node:assert";
import test from "node:test";

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	Actor,
	CREKnownSpell,
	CRESpellMemorization,
	getSpellType,
	HS_DEPLETE,
	IE,
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
	Spellbook,
} from "../src/index.js";

const mkBook = () => new Spellbook();

/** Capture every engine log line `fn` emits (rule 12 pins). */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false);
	}
	return lines;
}

test("AddKnownSpell + KnowSpell + counts (Spellbook.cpp:503–560)", () => {
	const sb = mkBook();
	assert.equal(sb.addKnownSpell(new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD)), true);
	assert.equal(sb.knowSpell("SPWI112"), true);
	assert.equal(sb.knowSpell("SPWI112", IE_SPELL_TYPE_WIZARD, 0), true);
	assert.equal(sb.knowSpell("SPWI112", IE_SPELL_TYPE_WIZARD, 1), false, "wrong level");
	assert.equal(sb.knowSpell("NOPE"), false);
	assert.equal(sb.getKnownSpellsCount(IE_SPELL_TYPE_WIZARD, 0), 1);
	assert.equal(sb.getTotalKnownSpellsCount(), 1);
});

test("AddSpellMemorization fills level gaps (Spellbook.cpp:631–658)", () => {
	const sb = mkBook();
	const sm = new CRESpellMemorization(IE_SPELL_TYPE_WIZARD, 2);
	assert.equal(sb.addSpellMemorization(sm), true);
	assert.equal(sb.getSpellLevelCount(IE_SPELL_TYPE_WIZARD), 3, "levels 0,1,2");
	assert.equal(sb.getTotalPageCount(), 3);
	assert.equal(sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 1).Level, 1, "gap filled");
});

test("GetSpellMemorization creates missing page (Spellbook.cpp:689–712)", () => {
	const sb = mkBook();
	const sm = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	assert.ok(sm);
	assert.equal(sm.Level, 0);
	assert.equal(sb.getSpellMemorization(99, 0), null, "bad type");
});

test("MemorizeSpell (Spellbook.cpp:746–763) / HaveSpell (Spellbook.cpp:281–301) / CountSpells (Spellbook.cpp:187)", () => {
	const sb = mkBook();
	const ks = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks);
	const sm = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.SlotCountWithBonus = 2;
	assert.equal(sb.memorizeSpell(ks, true), true);
	assert.equal(sb.haveSpell("SPWI112"), true);
	assert.equal(sb.countSpells("SPWI112"), 1);
	assert.equal(sb.getMemorizedSpellsCount(IE_SPELL_TYPE_WIZARD, 0, true), 1);
	assert.equal(sb.getTotalMemorizedSpellsCount(), 1);
});

test("MemorizeSpell respects slot limit (Spellbook.cpp:749–753)", () => {
	const sb = mkBook();
	const ks = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks);
	const sm = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.SlotCountWithBonus = 1;
	assert.equal(sb.memorizeSpell(ks, true), true);
	assert.equal(sb.memorizeSpell(ks, true), false, "slots full");
});

test("HaveSpell HS_DEPLETE depletes (Spellbook.cpp:281–301, 872–880)", () => {
	const sb = mkBook();
	const ks = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks);
	sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0).SlotCountWithBonus = 1;
	sb.memorizeSpell(ks, true);
	assert.equal(sb.haveSpell("SPWI112", HS_DEPLETE), true);
	assert.equal(sb.haveSpell("SPWI112"), false, "now depleted");
	assert.equal(sb.countSpells("SPWI112", 0xffffffff, 1), 1, "flag counts depleted");
});

test("UnmemorizeSpell deplete vs remove (Spellbook.cpp:782–813)", () => {
	const sb = mkBook();
	const ks = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks);
	sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0).SlotCountWithBonus = 2;
	sb.memorizeSpell(ks, true);
	assert.equal(sb.unmemorizeSpell("SPWI112", true), true, "deplete");
	assert.equal(sb.getMemorizedSpellsCount(IE_SPELL_TYPE_WIZARD, 0, false), 1, "still present");
	assert.equal(sb.getMemorizedSpellsCount(IE_SPELL_TYPE_WIZARD, 0, true), 0, "but depleted");
	assert.equal(sb.unmemorizeSpell("SPWI112", false), true, "remove");
	assert.equal(sb.getMemorizedSpellsCount(IE_SPELL_TYPE_WIZARD, 0, false), 0);
});

test("innate spells get a slot (Spellbook.cpp:538–541)", () => {
	const sb = mkBook();
	sb.addKnownSpell(new CREKnownSpell("SPIN101", 0, IE_SPELL_TYPE_INNATE), 1);
	const sm = sb.getSpellMemorization(IE_SPELL_TYPE_INNATE, 0);
	assert.equal(sm.SlotCount, 1);
	assert.equal(sm.SlotCountWithBonus, 1);
	assert.equal(sb.haveSpell("SPIN101"), true);
});

test("RemoveSpell clears known, memorized, and cached spell info (Spellbook.cpp:429–444)", () => {
	const sb = new Spellbook({ getSpell: mkSpell });
	const ks = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks);
	sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0).SlotCountWithBonus = 1;
	sb.memorizeSpell(ks, true);
	assert.equal(sb.getSpellInfoSize(), 1);
	sb.removeSpell("SPWI999");
	assert.equal(sb.spellinfo.length, 1, "cache survives a miss");
	sb.removeSpell("SPWI112");
	assert.equal(sb.knowSpell("SPWI112"), false);
	assert.equal(sb.haveSpell("SPWI112"), false);
	assert.equal(sb.getSpellInfoSize(), 0);
});

test("sorcerer DepleteLevel depletes one of each (Spellbook.cpp:838–848)", () => {
	const sb = mkBook();
	sb.sorcerer = 1 << IE_SPELL_TYPE_WIZARD;
	const sm = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.memorizedSpells.push(
		{ SpellResRef: "SPWI112", Flags: 1 },
		{ SpellResRef: "SPWI112", Flags: 1 },
		{ SpellResRef: "SPWI103", Flags: 1 },
	);
	sb.depleteLevel(sm, "SPWI112");
	assert.equal(sm.memorizedSpells[0].Flags, 1, "excepted spell kept");
	assert.equal(sm.memorizedSpells[1].Flags, 1, "same resref kept (last==resref)");
	assert.equal(sm.memorizedSpells[2].Flags, 0, "other spell depleted");
});

// ── LearnSpell / BonusSpells / slot counts ──────────────────────────────────

test("LearnSpell non-IWD2 wizard/priest/innate mapping (Spellbook.cpp:486–494)", () => {
	const sb = mkBook();
	const wizard = { Name: "SPWI112", SpellType: 1, SpellLevel: 1 };
	assert.equal(sb.learnSpell(wizard), 1);
	assert.equal(sb.knowSpell("SPWI112", IE_SPELL_TYPE_WIZARD, 0), true);
	const priest = { Name: "SPPR101", SpellType: 2, SpellLevel: 1 };
	sb.learnSpell(priest);
	assert.equal(sb.knowSpell("SPPR101", 0, 0), true, "priest type 0");
	const innate = { Name: "SPIN101", SpellType: 6, SpellLevel: 1 };
	sb.learnSpell(innate);
	assert.equal(sb.knowSpell("SPIN101", IE_SPELL_TYPE_INNATE), true);
});

test("BonusSpells + ClearBonus (Spellbook.cpp:660–687)", () => {
	const sb = new Spellbook({ gameData: { getBonusSpells: () => [1, 2, 1] } });
	const sm0 = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	const sm1 = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 1);
	sm0.SlotCount = sm0.SlotCountWithBonus = 2;
	sm1.SlotCount = sm1.SlotCountWithBonus = 1;
	sb.bonusSpells(IE_SPELL_TYPE_WIZARD, 18);
	assert.equal(sm0.SlotCountWithBonus, 3, "2 + bonuses[0]=1");
	assert.equal(sm1.SlotCountWithBonus, 3, "1 + bonuses[1]=2");
	sb.clearBonus();
	assert.equal(sm0.SlotCountWithBonus, 2);
	assert.equal(sm1.SlotCountWithBonus, 1);
});

test("Set/GetMemorizableSpellsCount base + bonus (Spellbook.cpp:714–744)", () => {
	const sb = mkBook();
	sb.setMemorizableSpellsCount(3, IE_SPELL_TYPE_WIZARD, 0, false);
	assert.equal(sb.getMemorizableSpellsCount(IE_SPELL_TYPE_WIZARD, 0), 3);
	sb.setMemorizableSpellsCount(1, IE_SPELL_TYPE_WIZARD, 0, true);
	assert.equal(sb.getMemorizableSpellsCount(IE_SPELL_TYPE_WIZARD, 0, true), 4, "3 + 1 bonus");
	// changing base preserves the bonus delta
	sb.setMemorizableSpellsCount(5, IE_SPELL_TYPE_WIZARD, 0, false);
	assert.equal(sb.getMemorizableSpellsCount(IE_SPELL_TYPE_WIZARD, 0, true), 6, "5 + 1 bonus kept");
	assert.equal(sb.getMemorizableSpellsCount(99, 0), 0, "bad type");
});

// ── GetType + spellid-based lookup ──────────────────────────────────────────

test("getSpellType non-IWD2 sections mapping (Spellbook.cpp:115–141)", () => {
	assert.equal(getSpellType(2112).type, IE_SPELL_TYPE_WIZARD, "2xxx → wizard");
	assert.equal(getSpellType(1101).type, 0, "1xxx → priest");
	assert.equal(getSpellType(3101).type, IE_SPELL_TYPE_INNATE, "3xxx → innate");
	assert.equal(getSpellType(5000).type, -1, "5xxx invalid");
	assert.equal(getSpellType(100).type, -1, "0xxx → song, out of book range");
});

test("KnowSpell/HaveSpell by spellid (Spellbook.cpp:144–251)", () => {
	const sb = mkBook();
	sb.addKnownSpell(new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD));
	assert.equal(sb.knowSpellById(2112), true);
	assert.equal(sb.knowSpellById(2999), false);
	const sm = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	sm.SlotCountWithBonus = 1;
	sb.memorizeSpell(new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD), true);
	assert.equal(sb.haveSpellById(2112), true);
	assert.equal(sb.haveSpellById(2112, HS_DEPLETE), true);
	assert.equal(sb.haveSpellById(2112), false, "depleted");
});

test("RemoveSpell by spellid (Spellbook.cpp:394–427)", () => {
	const sb = mkBook();
	sb.addKnownSpell(new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD));
	sb.removeSpellById(2112);
	assert.equal(sb.knowSpellById(2112), false);
});

// ── spellinfo (GenerateSpellInfo / AddSpellInfo / GetSpellInfo) ─────────────

const mkSpell = (_name) => ({
	SpellName: 100,
	ext_headers: [
		{
			RequiredLevel: 0,
			SpellForm: 1,
			memorisedIcon: "icon",
			Target: 2,
			TargetNumber: 1,
			Range: 30,
			ProjectileAnimation: 5,
			CastingTime: 3,
		},
	],
});

test("GenerateSpellInfo from memorized spells (Spellbook.cpp:1109–1124)", () => {
	const sb = new Spellbook({ getSpell: (name) => mkSpell(name) });
	const ks = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks);
	sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0).SlotCountWithBonus = 2;
	sb.memorizeSpell(ks, true);
	sb.memorizeSpell(ks, true);
	sb.generateSpellInfo();
	assert.equal(sb.getSpellInfoSize(), 1, "duplicate memorized → one entry");
	const seh = sb.getSpellInfo(1 << IE_SPELL_TYPE_WIZARD);
	assert.equal(seh.count, 2);
	assert.equal(seh.spellName, "SPWI112");
	assert.equal(seh.Range, 30);
	assert.equal(seh.Projectile, 5);
	assert.equal(seh.CastingTime, 3);
});

test("GetSpellInfo type mask + startindex (Spellbook.cpp:964–1004)", () => {
	const sb = new Spellbook({ getSpell: (name) => mkSpell(name) });
	const ks = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks);
	sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0).SlotCountWithBonus = 1;
	sb.memorizeSpell(ks, true);
	assert.equal(sb.getSpellInfoSize(1 << IE_SPELL_TYPE_WIZARD), 1);
	assert.equal(sb.getSpellInfoSize(1 << 0), 0, "priest mask empty");
	assert.equal(sb.getSpellInfo(1 << IE_SPELL_TYPE_WIZARD, 1), null, "startindex past end");
});

test("depleted spells excluded from spellinfo (Spellbook.cpp:1116–1118)", () => {
	const sb = new Spellbook({ getSpell: (name) => mkSpell(name) });
	const ks = new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD);
	sb.addKnownSpell(ks);
	sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0).SlotCountWithBonus = 1;
	sb.memorizeSpell(ks, false); // not usable
	sb.generateSpellInfo();
	assert.equal(sb.getSpellInfoSize(), 0);
});

// ── CopyFrom / SetCustomSpellInfo ───────────────────────────────────────────

test("CopyFrom clones book, skips NoClone spells (Spellbook.cpp:67–104)", () => {
	const src = mkBook();
	src.addKnownSpell(new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD));
	src.addKnownSpell(new CREKnownSpell("SPWI999", 0, IE_SPELL_TYPE_WIZARD));
	src.sorcerer = 2;
	const dst = new Spellbook({
		gameData: { getSpecialSpell: (ref) => (ref === "SPWI999" ? 128 : 0) },
	});
	dst.copyFrom({ spellbook: src });
	assert.equal(dst.knowSpell("SPWI112"), true);
	assert.equal(dst.knowSpell("SPWI999"), false, "NoClone excluded");
	assert.equal(dst.sorcerer, 2);
	dst.copyFrom(null); // no-op, keeps book
	assert.equal(dst.knowSpell("SPWI112"), true);
});

test("SetCustomSpellInfo custom data + known-spell fallback (Spellbook.cpp:1077–1098)", () => {
	const sb = new Spellbook({ getSpell: (name) => mkSpell(name) });
	sb.setCustomSpellInfo(["SPWI112", "SPWI103"], "", 0);
	assert.equal(sb.getSpellInfoSize(), 2);
	// fallback to known spells, skipping the spell itself
	const sb2 = new Spellbook({ getSpell: (name) => mkSpell(name) });
	sb2.addKnownSpell(new CREKnownSpell("SPWI112", 0, IE_SPELL_TYPE_WIZARD));
	sb2.addKnownSpell(new CREKnownSpell("SPWI103", 0, IE_SPELL_TYPE_WIZARD));
	sb2.setCustomSpellInfo([], "SPWI112", 1 << IE_SPELL_TYPE_WIZARD);
	assert.equal(sb2.getSpellInfoSize(), 1, "skips the spell itself");
	assert.equal(sb2.spellinfo[0].spellName, "SPWI103");
});

// ── Actor.applyBonusSpells wiring (round 590, Actor.cpp:2721–2738) ──────────

test("Actor.applyBonusSpells grants priest WIS bonus slots (Actor.cpp:2721)", () => {
	const bonuses = [1, 2, 1];
	const sb = new Spellbook({ gameData: { getBonusSpells: () => bonuses } });
	const sm0 = sb.getSpellMemorization(IE_SPELL_TYPE_PRIEST, 0);
	const sm1 = sb.getSpellMemorization(IE_SPELL_TYPE_PRIEST, 1);
	sm0.SlotCount = sm0.SlotCountWithBonus = 2;
	sm1.SlotCount = sm1.SlotCountWithBonus = 1;
	const a = new Actor({ spellbook: sb, getClericLevel: () => 5 });
	a.Modified[IE.IE_WIS] = 18;
	a.applyBonusSpells();
	assert.equal(sm0.SlotCountWithBonus, 3, "2 + WIS bonus[0]=1");
	assert.equal(sm1.SlotCountWithBonus, 3, "1 + WIS bonus[1]=2");
	// clearBonus resets to base
	sb.clearBonus();
	assert.equal(sm0.SlotCountWithBonus, 2);
	// no cleric/druid level → no bonus
	const sb2 = new Spellbook({ gameData: { getBonusSpells: () => bonuses } });
	const sm2 = sb2.getSpellMemorization(IE_SPELL_TYPE_PRIEST, 0);
	sm2.SlotCount = sm2.SlotCountWithBonus = 2;
	const b = new Actor({ spellbook: sb2 }); // no getClericLevel → 0
	b.Modified[IE.IE_WIS] = 18;
	b.applyBonusSpells();
	assert.equal(sm2.SlotCountWithBonus, 2, "no priest level → no bonus");
});

test("refreshEffects clears then re-applies bonus slots (Actor.cpp:2675,2873)", () => {
	const bonuses = [1, 1, 1];
	const sb = new Spellbook({ gameData: { getBonusSpells: () => bonuses } });
	const sm0 = sb.getSpellMemorization(IE_SPELL_TYPE_PRIEST, 0);
	sm0.SlotCount = sm0.SlotCountWithBonus = 2;
	const a = new Actor({ spellbook: sb, getClericLevel: () => 5 });
	a.InternalFlags |= 1; // IF_INITIALIZED so refreshEffectsNow uses first=false
	a.Modified[IE.IE_WIS] = 18;
	a.BaseStats[IE.IE_WIS] = 18;
	a.refreshEffectsNow();
	// clearBonus reset to 2, then applyBonusSpells added 1 → 3 (not accumulated)
	assert.equal(sm0.SlotCountWithBonus, 3, "cleared then re-applied once");
	a.refreshEffectsNow();
	assert.equal(sm0.SlotCountWithBonus, 3, "idempotent across refreshes");
});

test("BonusSpells short wisdom row: logged refusal, no NaN slot (Spellbook.cpp:666)", () => {
	// :666 is `assert(level <= bonuses.size())` — a debug-only guard. In a release build a
	// narrower mxsplwis row reads past its end and poisons SlotCountWithBonus; the port stops
	// with a WARNING instead of silently writing NaN (wave-14 S4-02 closes the pin gap).
	const sb = new Spellbook({ gameData: { getBonusSpells: () => [1] } });
	const sm0 = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0);
	const sm1 = sb.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 1);
	sm0.SlotCount = sm0.SlotCountWithBonus = 2;
	sm1.SlotCount = sm1.SlotCountWithBonus = 3;
	const lines = captureLogs(() => sb.bonusSpells(IE_SPELL_TYPE_WIZARD, 18));
	assert.equal(sm0.SlotCountWithBonus, 2, "nothing is granted when the row is short");
	assert.equal(sm1.SlotCountWithBonus, 3, "and nothing becomes NaN");
	assert.ok(
		lines.some((l) => l.includes("BonusSpells") && l.includes("wisdom row has only 1 columns")),
		`the refusal names the row — ${lines.join(" | ")}`,
	);
});

test("Wisdom bonuses wrap at ieWord width and never unlock an empty spell level", () => {
	const sb = new Spellbook({ gameData: { getBonusSpells: () => [1, 2] } });
	sb.setMemorizableSpellsCount(0xffff, IE_SPELL_TYPE_PRIEST, 0);
	sb.setMemorizableSpellsCount(0, IE_SPELL_TYPE_PRIEST, 1);
	sb.bonusSpells(IE_SPELL_TYPE_PRIEST, 18);
	assert.equal(sb.getMemorizableSpellsCount(IE_SPELL_TYPE_PRIEST, 0, true), 0);
	assert.equal(sb.getMemorizableSpellsCount(IE_SPELL_TYPE_PRIEST, 1, true), 0);
	sb.clearBonus();
	assert.equal(sb.getMemorizableSpellsCount(IE_SPELL_TYPE_PRIEST, 0, true), 0xffff);
});
