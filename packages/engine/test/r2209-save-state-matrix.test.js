// r2209 — save-state breadth on the retail BG2:EE disc: the round-trip matrix.
//
// `r1347-save-ee.test.js` pins that a written EE save *exists*, parses natively and restores
// the party, the current area, one area local and the actors. This test widens the matrix to
// the state a player would notice going missing — XP, hit points, the character name, the
// carried items (resref + slot count), the known-spell book, the journal and the party
// formation — and pins that each of them survives save → reboot → load unchanged.
//
// Two non-defects found while building it, recorded so a later round does not "fix" them:
//  - party gold can *grow* on the first map refresh after a load: `pcf_gold`
//    (Actor.cpp:1277–1287) makes a party member donate `BaseStats[IE_GOLD]` to the pool once,
//    and a harness that adds an actor with `addActor` (rather than `setMap`) skips that
//    refresh before saving, so the donated stat is written and paid out on load. Upstream
//    behaves identically; the assertion below reads gold immediately after the load for that
//    reason (it is exact there: GAM partyGold → game.partyGold).
//  - `addKnownSpell` takes a CRE known-spell record (`CREKnownSpell`/: Spellbook.cpp:503), not
//    a parsed `Spell` — passing a `Spell` answers a silent `false` (no Type/Level).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against the BG2:EE disc";
const EE = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition", import.meta.url).pathname,
);

// The fresh-install / headless conditions `r1347` already documents as accepted.
const BENIGN =
	/LoadScreen|LoadProgress|Video Driver|worldmap pair|random item|Unable to open save game directory|no window manager attached|SaveGameIterator/i;

function makeLogger(errors) {
	const fmt = (f, a) => {
		let i = 0;
		return String(f).replace(/\{\}/g, () => String(a[i++]));
	};
	return {
		warning() {},
		debug() {},
		message() {},
		once() {},
		error: (origin, f, ...a) => errors.push(`[${origin}] ${fmt(f, a)}`),
		getLevel: () => 0,
	};
}

test("r2209 EE: XP, HP, name, items, known spells, journal and formation survive save → load", {
	skip,
}, async (t) => {
	const errors = [];
	const root = mkdtempSync(join(tmpdir(), "grb-matrix-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(EE))
		if (name.toLowerCase() !== "save") symlinkSync(join(EE, name), join(root, name));
	mkdirSync(join(root, "save"));

	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { IE } = await import("../src/index.js");
	const boot = () =>
		bootEngine({
			filesystem: new NodeFilesystem(root),
			compression: nodeCompression,
			config: { gamePath: root },
			logger: makeLogger(errors),
		});

	const eng = await boot();
	await eng.loadCampaignTemplate("BALDUR", "WORLDMAP");
	const pc = eng.createPartyMember({ name: "MATRIX" });
	pc.AreaName = "AR0602";
	pc.setPos({ x: 3700, y: 2800 });
	eng.game.joinParty(pc, 1 | 2); // JP_JOIN | JP_SELECT
	eng.game.currentArea = "AR0602";
	const map = eng.game.getMap("AR0602", true);
	map.addActor(pc);

	// --- the matrix -------------------------------------------------------------------
	eng.game.partyGold = 3141;
	pc.setBase(IE.IE_XP, 43210);
	pc.setBase(IE.IE_HITPOINTS, 77);
	pc.Modified[IE.IE_HITPOINTS] = 77;
	map.locals.set("MATRIX_MARK", 909);
	pc.inventory.addSlotItemRes("SW1H01", 0); // Inventory::AddSlotItemRes
	pc.spellbook.addKnownSpell({ Type: 1, Level: 0, SpellResRef: "SPWI112" });
	eng.game.addJournalEntry(12345, -1, 0);
	eng.game.whichFormation = 3;

	const heldBefore = pc.inventory.Slots.filter(Boolean).map((s) => s.ItemResRef);
	const knownBefore = pc.spellbook.getKnownSpellsCount(1, 0);
	const journalBefore = eng.game.getJournalCount();
	assert.ok(heldBefore.includes("SW1H01"), "the sword is in the backpack before saving");
	assert.equal(knownBefore, 1, "the known spell is registered before saving");
	assert.ok(journalBefore >= 1, "the journal has the entry before saving");

	assert.equal(eng.saveGame("MATRIX1"), 0);

	// --- reboot into the same root, load the slot ------------------------------------
	const next = await boot();
	const slot = readdirSync(join(root, "save"))[0];
	const files = readdirSync(join(root, "save", slot));
	const pick = (re) =>
		new Uint8Array(
			readFileSync(
				join(
					root,
					"save",
					slot,
					files.find((f) => re.test(f)),
				),
			),
		);
	await next.loadSavedGame({ gam: pick(/\.gam$/i), sav: pick(/\.sav$/i) });

	// gold is exact at this point: pcf_gold can only pay out on a later map refresh (see header)
	assert.equal(next.game.partyGold, 3141, "party gold restored from the GAM");

	const p2 = next.game.getPC(0, true);
	assert.ok(p2, "the PC is restored");
	assert.equal(p2.getStat(IE.IE_XP), 43210, "experience points survive the round trip");
	assert.equal(p2.getStat(IE.IE_HITPOINTS), 77, "hit points survive the round trip");
	assert.equal(p2.getName?.() ?? p2.name, "MATRIX", "the character name survives");

	const m2 = next.game.getMap("AR0602", true);
	assert.equal(m2.locals.get("MATRIX_MARK"), 909, "the area local survives");

	const heldAfter = p2.inventory.Slots.filter(Boolean).map((s) => s.ItemResRef);
	assert.deepEqual(heldAfter, heldBefore, "the whole backpack survives, resref by resref");
	assert.ok(heldAfter.includes("SW1H01"), "the added sword survives");

	assert.equal(p2.spellbook.getKnownSpellsCount(1, 0), knownBefore, "the known spell survives");
	assert.equal(next.game.getJournalCount(), journalBefore, "the journal survives");
	assert.equal(next.game.whichFormation, 3, "the party formation survives");

	const saveErrors = errors.filter((e) => !BENIGN.test(e));
	assert.deepEqual(saveErrors, [], "no save-path ERROR logs (rule 12)");
});
