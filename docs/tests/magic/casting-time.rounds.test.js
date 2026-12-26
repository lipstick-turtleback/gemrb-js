// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/casting-time.md: where `round_size` comes from, and why the cast
// delay is nine ticks per casting-time unit.
//   `Interface::ReadGameTimeTable` (Interface.cpp:896–916) fills the TimeStruct:
//     round_sec = ROUND_SECONDS; round_size = round_sec × 15; rounds_per_turn = turn/round;
//     attack_round_size = ATTACK_ROUND (copied, never derived);
//     hour_sec/day_sec are hardcoded 300 / 7200 s, fade_* from their rows
//   and `Scriptable::SpellCast` divides by ten: `duration = casting_time * round_size / 10`
//   (Scriptable.cpp:1379), so a 6-second round (90 ticks) is 9 ticks per unit.
// **The retail BG2:EE install ships no `gametime.2da`** — its chitin.key indexes none, and the
// engine's own log shows the lookup missing. The table the numbers come from is GemRB's vendored
// `unhardcoded/bg2/gametime.2da`, mounted as a resource source (Interface.cpp:421–422); that is
// the file read here. The page used to say the numbers were "re-measured on the retail install".
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { timeStructFrom2da } from "../../../packages/engine/src/core/Core.js";
import { UNHARDCODED_BG1 } from "../../../packages/engine/src/data/unhardcoded/bg1.js";
import { UNHARDCODED_BG2 } from "../../../packages/engine/src/data/unhardcoded/bg2.js";
import { UNHARDCODED_IWD } from "../../../packages/engine/src/data/unhardcoded/iwd.js";
import { UNHARDCODED_IWD2 } from "../../../packages/engine/src/data/unhardcoded/iwd2.js";
import { UNHARDCODED_PST } from "../../../packages/engine/src/data/unhardcoded/pst.js";
import { Actor, EffectQueue, IE, SPLExtHeader, Spell } from "../../../packages/engine/src/index.js";
import { parseChitinKey } from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const GAMETIME = "gametime.2da";

/** The digest of the shipped table, parsed exactly as boot does. */
const shipped = () => timeStructFrom2da(UNHARDCODED_BG2[GAMETIME], "gametime");

test("the retail BG2:EE chitin.key indexes no gametime.2da — the shipped numbers are the vendored table", async () => {
	const fs = new NodeFilesystem(
		fileURLToPath(new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url)),
	);
	const file = await fs.open("chitin.key");
	const key = await parseChitinKey(file).finally(() => file.close());
	let gametime = 0;
	let entries = 0;
	for (const entry of key.resources.values()) {
		entries++;
		if (String(entry.resRef ?? "").toLowerCase() === "gametime") gametime++;
	}
	assert.ok(entries > 50000, `the KEY is the retail one (${entries} entries)`);
	assert.equal(gametime, 0, "no gametime.2da anywhere in the KEY");
	assert.ok(UNHARDCODED_BG2[GAMETIME], "so the only source is the vendored unhardcoded/bg2 copy");
});

test("gametime.2da → round_size 90 and attack_round_size 100, one derived and one copied", () => {
	const t = shipped();
	assert.equal(t.defaultTicksPerSec, 15, "the hardcoded tick rate (Interface.h:101)");
	assert.equal(t.round_sec, 6, "ROUND_SECONDS");
	assert.equal(t.round_size, 90, "round_size = round_sec × 15");
	assert.equal(t.turn_sec, 60, "TURN_SECONDS");
	assert.equal(t.rounds_per_turn, 10, "turn / round, integer division");
	assert.equal(
		t.attack_round_size,
		100,
		"ATTACK_ROUND is read straight, not derived from the round",
	);
	assert.notEqual(t.attack_round_size, t.round_size, "the two clocks differ — 100 vs 90");
	// the hardcoded half of the struct
	assert.equal(t.hour_sec, 300);
	assert.equal(t.hour_size, 4500);
	assert.equal(t.day_size, 108000);
	// and the two fade rows
	assert.equal(t.fade_reset, 150);
	assert.equal(t.fade_default, 20);
});

test("Scriptable::SpellCast divides by ten: one casting-time unit is nine ticks with the shipped table", () => {
	const time = shipped();
	const caster = (castingTime) => {
		const spl = new Spell();
		spl.SpellType = 1; // IE_SPL_WIZARD
		spl.ext_headers = [new SPLExtHeader()];
		spl.ext_headers[0].CastingTime = castingTime;
		const actor = new Actor({
			game: { time },
			getSpell: () => spl,
			makeEffectQueue: () => new EffectQueue({ roll: () => 0 }),
			resolveEffect: () => -1,
			getCasterLevel: () => 6,
		});
		actor.Modified[IE.IE_AVATARREMOVAL] = 1; // skip the casting glow (:1386)
		actor.SpellResRef = "TRACE";
		actor.spellbook = { haveSpell: () => true };
		actor.getCasterLevel = () => 6;
		return actor;
	};
	// [CastingTime, ticks] — the page's N → N × 9 law, as literals
	for (const [castingTime, ticks] of [
		[1, 9],
		[4, 36],
		[10, 90],
	]) {
		assert.equal(
			caster(castingTime).spellCast(false, null, 0),
			ticks,
			`CastingTime ${castingTime} at round_size ${time.round_size}`,
		);
	}
	// instant casts are zero whatever the table says (:1380–1382)
	assert.equal(caster(4).spellCast(true, null, 0), 0, "instant");
});

test("the round is per-game table data, not a 6-second constant", () => {
	// Interface.cpp:896–916 fills the TimeStruct per game; `round_size = ROUND_SECONDS × 15`.
	// IWD/IWD2 run 7-second rounds and PS:T 5-second ones, so a cast of `N` units is
	// N × round_size / 10 ticks — 9 on BG, 10.5 on IWD, 7.5 on PS:T before the integer cast.
	for (const [label, mod, sec] of [
		["bg1", UNHARDCODED_BG1, 6],
		["bg2", UNHARDCODED_BG2, 6],
		["iwd", UNHARDCODED_IWD, 7],
		["iwd2", UNHARDCODED_IWD2, 7],
		["pst", UNHARDCODED_PST, 5],
	]) {
		const table = timeStructFrom2da(mod[GAMETIME], "gametime");
		assert.equal(table.round_sec, sec, `${label} round_sec`);
		assert.equal(table.round_size, sec * 15, `${label} round_size`);
	}
});
