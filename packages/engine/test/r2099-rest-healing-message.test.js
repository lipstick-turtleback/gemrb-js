// r2099 — R-02: the rest message goes through the oracle's *ieStrRef* overload.
// Game.cpp:1937–1938 (`RestParty`'s "Healing spells cast on rest") and :1952–1953 (the
// "until fully healed" branch) both call
//   displaymsg->DisplayString(DisplayMessage::GetStringReference(idx), GUIColors::WHITE,
//                             STRING_FLAGS::NONE);
// and that overload returns on `ieStrRef::INVALID` (DisplayMessage.cpp:203). BG2:EE's
// strings.2da stores rows 193 (HEALING_REST) and 194 (HEALING_REST_FULL) as -1, so
// upstream prints NOTHING on a BG2:EE rest. The port used DisplayConstantString — the
// HCStrings overload, which has no INVALID guard (DisplayMessage.cpp:194–199) and adds
// STRING_FLAGS::SOUND — so every menu and inn rest appended a blank line to the message
// window. Classic BG1/PST profiles do carry the strings, hence the preservation case.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { DisplayMessage, STRREF_INVALID } from "../src/core/DisplayMessage.js";
import { Game, HCStrings, IE, RestChecks } from "../src/index.js";

/** A real DisplayMessage whose string table answers `refs` (row → TLK ref). */
function mkDisplay(refs, lines) {
	const dm = new DisplayMessage({
		loadTable: () => null,
		getString: (ref, flags) => `str${ref}${flags & 2 ? "+snd" : ""}`,
	});
	dm.SRefs.get = (idx) => (idx in refs ? refs[idx] : STRREF_INVALID);
	dm.getColor = () => 1;
	// displayString(String, Color, Scriptable) — the sink every overload funnels into
	dm.displayString = (text) => lines.push(text);
	return dm;
}

function mkPC() {
	const calls = { heal: [], rest: [], partyRested: 0 };
	const pc = {
		InParty: 1,
		Pos: { x: 1, y: 1 },
		stats: { [IE.IE_STATE_ID]: 0, [IE.IE_EA]: 30, [IE.IE_HITPOINTS]: 10, [IE.IE_MAXHITPOINTS]: 20 },
		calls,
		getStat(s) {
			return this.stats[s] ?? 0;
		},
		getBase(s) {
			return this.stats[s] ?? 0;
		},
		clearPath() {},
		setModal() {},
		heal(h) {
			calls.heal.push(h);
		},
		rest(h) {
			calls.rest.push(h);
		},
		partyRested() {
			calls.partyRested++;
		},
	};
	pc.getCurrentArea = () => null;
	return pc;
}

/** The smallest scene `restParty(NoCheck, -1, 0)` needs: one alive PC, no map, a real
 * DisplayMessage, and the dictionary/gameData seams Game's constructor asks for. */
function mkGame(displaymsg, { castOnRest = () => false } = {}) {
	const pcs = [mkPC()];
	const g = new Game({
		hasFeature: () => false,
		getDictionary: (n, d) => d,
		gameData: { loadTable: () => null, exists: () => false },
		displaymsg,
		getTokenDictionary: () => ({ set: () => {} }),
		setEventFlag: () => {},
		playMovie: () => {},
	});
	g.pcs = pcs;
	g.npcs = [];
	g.time = { hour_size: 300, round_size: 90, getHour: (t) => Math.trunc(t / 300) % 24 };
	g.gameTime = 3000;
	g.getPC = (i, alive) => (alive && !pcs[i] ? null : (pcs[i] ?? null));
	g.getPartySize = () => pcs.length;
	g.getCurrentArea = () => null;
	g.castOnRest = castOnRest;
	g.advanceTime = (t) => (g.gameTime = (g.gameTime + t) >>> 0);
	return { g, pcs };
}

test("r2099/R-02: a BG2:EE rest prints no healing line (rows 193/194 are -1)", () => {
	// BG2:EE strings.2da rows: HEALING_REST = -1, HEALING_REST_FULL = -1; every other
	// constant resolves (Rested → 11202) so the test also proves the rest path still runs.
	const lines = [];
	const { g } = mkGame(mkDisplay({ [HCStrings.Rested]: 11202, [HCStrings.Hours]: 11203 }, lines));
	g.restParty(RestChecks.NoCheck, -1, 0);
	assert.deepEqual(
		lines.filter((l) => l.includes("str-1") || l === ""),
		[],
		"an INVALID strref must reach DisplayString(ieStrRef)'s guard, not the HCStrings overload",
	);
	assert.equal(
		lines.includes("str11202"),
		true,
		"the 'you have rested' line still prints (Game.cpp:1996–2009)",
	);
});

test("r2099/R-02: the blank line the HCStrings overload produced is gone (flags 0, no SOUND)", () => {
	// Pre-fix the port called displayConstantString, which resolves through SRefs.get and
	// adds STRING_FLAGS::SOUND: the sink saw `str-1+snd` even though the strref is INVALID.
	const lines = [];
	const dm = mkDisplay({ [HCStrings.Rested]: 11202, [HCStrings.Hours]: 11203 }, lines);
	const { g } = mkGame(dm);
	g.restParty(RestChecks.NoCheck, -1, 0);
	assert.equal(
		lines.some((l) => l.includes("+snd")),
		false,
		"no SOUND flag: upstream passes STRING_FLAGS::NONE (:1938)",
	);
});

test("r2099/R-02: a profile that ships the string still shows it (preservation)", () => {
	const lines = [];
	const refs = {
		[HCStrings.HealingRest]: 41000,
		[HCStrings.Rested]: 11202,
		[HCStrings.Hours]: 11203,
	};
	const { g } = mkGame(mkDisplay(refs, lines));
	g.restParty(RestChecks.NoCheck, -1, 0);
	assert.ok(
		lines.includes("str41000"),
		`the healing line prints when the row resolves (got ${JSON.stringify(lines)})`,
	);
});

test("r2099/R-02: the repeat branch uses HEALING_REST_FULL through the same overload (:1952)", () => {
	const lines = [];
	// first pass reports "still injured" (repeat), the second stops; heal-until-healed
	// then prints the FULL row, which this profile ships.
	let casts = 0;
	const refs = {
		[HCStrings.HealingRestFull]: 42000,
		[HCStrings.Rested]: 11202,
		[HCStrings.Hours]: 11203,
	};
	const { g } = mkGame(mkDisplay(refs, lines), {
		castOnRest: () => {
			casts++;
			return casts < 2;
		},
	});
	g.services.getDictionary = (n, d) => (n === "Heal Party on Rest" ? 1 : d);
	g.restParty(RestChecks.NoCheck, -1, 2);
	assert.ok(casts >= 2, "the internal repeat loop ran");
	assert.ok(lines.includes("str42000"), `the full-heal line prints (got ${JSON.stringify(lines)})`);
});

test("REST30-1: a strings.2da cell of -1 never reaches the message pane", () => {
	// The data path R-02's own pin could not see: BG2:EE ships rows 193/194 as -1, so the cell the
	// importer hands back is *signed* while `ieStrRef` is unsigned. `Game.cpp:1937` resolves the ref
	// first and `DisplayMessage.cpp:203` returns on INVALID — no `displayString` call at all.
	const cell = (value) => ({
		loadTable: (name) =>
			name === "strings"
				? {
						queryFieldAsStrRef: () => value,
						queryField: () => "0",
						queryDefault: () => "0",
					}
				: null,
		getString: () => "",
	});
	for (const value of [0xffffffff, -1]) {
		// `Table.queryFieldAsStrRef` is `queryFieldUnsigned` (`TableMgr.h:72–77`), so the real cell is
		// 4294967295; `-1` is the other spelling a stub or a caller can produce.
		const lines = [];
		const dm = new DisplayMessage(cell(value));
		dm.getColor = () => ColorBlack;
		dm.displayString = (text) => lines.push(text);
		assert.equal(dm.getStringReference(HCStrings.HealingRest), value, "the cell as read");
		dm.displayStringRef(dm.getStringReference(HCStrings.HealingRest), 1, 0);
		assert.deepEqual(lines, [], `no blank line for ${value}`);
	}
});
