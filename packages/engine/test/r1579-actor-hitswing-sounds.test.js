// r1579 — verify PlayHitSound (Actor.cpp:4790–4903) and PlaySwingSound (:4931–4987) in
// Actor.js against upstream. PlayHitSound: damagetype→type/levels switch (FIRE and
// non-third MAGICFIRE play "FIRE" and return; default returns); resdata armor via
// animid section (ONE_BYTE_ANIMID masks & 0xff), armor bounds [0,35]; stun (type<0)
// negates type and skips armor; IWD2_SCRIPTNAME builds H_<dmg>_<armor><1-3> with the
// armor remap (NO→5, LIGHT→Roll(1,2,1), MEDIUM→1, HEAVY→7, else 6); else
// HIT_0<type><armor+'A'> + suffix char — the suffix is '1' only when suffix=true, else
// the C++ int 0 formatted as {:c} writes a NUL that truncates the ResRef (r1579 fix:
// port used to emit "0"; real BG2 sounds are HIT_01A / HIT_01A1 only). PlaySwingSound:
// Attack0 2da sound always plays; stance→Attack1..4 VB gated by !InParty ||
// attackcount==attacksperround; unconditional 2da retry (upstream's `found` stays false);
// then the item-swing tail: GetSwingCount(itemtype), isCount!=-2 → Roll+2 column via
// GetItemSound(itemtype, "", isChoice) — AnimRef() is an empty temporary — return if
// !ok, else play; isCount==-2 replays the Attack0 sound (r1579: this tail was missing).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { ArmorType, IE_ANI } from "../src/core/CharAnimations.js";
import { Verbal } from "../src/core/Scriptable/Actor.js";
import { DAMAGE } from "../src/includes/damages.js";
import { Actor, IE } from "../src/index.js";

function mkActor({
	features = [],
	third = false,
	animid = 0x6400,
	armorType = 2,
	roll = (n, d, b) => b ?? 0,
} = {}) {
	const played = [];
	const a = new Actor({
		hasFeature: (f) => features.includes(f),
		roll,
		playSound: (ref, pos) => played.push([ref, pos]),
	});
	a.Pos = { x: 3, y: 4 };
	a.third = third;
	a.BaseStats = { [IE.IE_ANIMATION_ID]: animid };
	a.Modified = { [IE.IE_ARMOR_TYPE]: armorType, [IE.IE_STATE_ID]: 0 };
	a.InParty = 0;
	a.attackcount = 0;
	a.attacksperround = 1;
	return { a, played };
}

test("r1579: PlayHitSound — damagetype switch incl. FIRE/MAGICFIRE early outs (:4795–4833)", () => {
	const { a, played } = mkActor({});
	a.playHitSound(null, DAMAGE.DAMAGE_FIRE, false);
	assert.deepEqual(played[0][0], "FIRE", "DAMAGE_FIRE always plays FIRE (:4826–4828)");

	const mf = mkActor({ third: false });
	mf.a.playHitSound(null, DAMAGE.DAMAGE_MAGICFIRE, false);
	assert.deepEqual(mf.played[0][0], "FIRE", "non-third MAGICFIRE → FIRE (:4830–4834)");

	const mft = mkActor({ third: true });
	mft.a.playHitSound(null, DAMAGE.DAMAGE_MAGICFIRE, false);
	assert.equal(
		mft.played[0][0],
		"HIT_04C",
		"third MAGICFIRE → type 4, armor 2 → 'C', no suffix (:4829)",
	);

	const ac = mkActor({});
	ac.a.playHitSound(null, DAMAGE.DAMAGE_ACID, false);
	assert.equal(ac.played.length, 0, "default (acid) → return (:4836–4837)");

	const stun = mkActor({ armorType: 3 });
	stun.a.playHitSound(null, DAMAGE.DAMAGE_STUNNING, false);
	assert.equal(stun.played[0][0], "HIT_03A", "stun: type=-3→3, armor skipped (hack, :4848–4850)");
});

test("r1579: PlayHitSound — resdata armor via animid section, ONE_BYTE_ANIMID mask, bounds (:4840–4854)", () => {
	const resdata = { getKeyAsInt: (sec, key, def) => (sec === "35" && key === "armor" ? 5 : def) };
	const a1 = mkActor({ features: [GFFlags.ONE_BYTE_ANIMID], animid: 0x1e123 });
	a1.a.playHitSound(resdata, DAMAGE.DAMAGE_PIERCING, false);
	assert.equal(
		a1.played[0][0],
		"HIT_01F",
		"ONE_BYTE_ANIMID: animid & 0xff = 0x23 = 35 → section '35', armor 5 → 'F' (:4843–4846)",
	);

	const bad = mkActor({});
	bad.a.playHitSound({ getKeyAsInt: () => 40 }, DAMAGE.DAMAGE_PIERCING, false);
	assert.equal(bad.played.length, 0, "armor > 35 → return (:4851)");
	const neg = mkActor({});
	neg.a.playHitSound({ getKeyAsInt: () => -1 }, DAMAGE.DAMAGE_PIERCING, false);
	assert.equal(neg.played.length, 0, "armor < 0 → return (:4851)");
});

test("r1579: PlayHitSound — levels suffix char is '1' or nothing, never '0' (:4898–4902, r1579 fix)", () => {
	const s1 = mkActor({ armorType: 1 }); // armor 1 → 'B'
	s1.a.playHitSound(null, DAMAGE.DAMAGE_SLASHING, true);
	assert.equal(s1.played[0][0], "HIT_02B1", "suffix=true → trailing '1'");

	const s0 = mkActor({ armorType: 1 });
	s0.a.playHitSound(null, DAMAGE.DAMAGE_SLASHING, false);
	assert.equal(
		s0.played[0][0],
		"HIT_02B",
		"suffix=false → NUL truncates, NO trailing char (CString.h:156–165)",
	);

	const e = mkActor({});
	e.a.playHitSound(null, DAMAGE.DAMAGE_ELECTRICITY, false); // levels=false
	assert.equal(e.played[0][0], "HIT_05", "levels=false → HIT_0<type> only (:4901)");

	const e1 = mkActor({});
	e1.a.playHitSound(null, DAMAGE.DAMAGE_MAGIC, true); // type 7, levels=false
	assert.equal(e1.played[0][0], "HIT_071", "DAMAGE_MAGIC → type 7 + suffix (:4821–4823)");

	const mc = mkActor({ third: true });
	mc.a.playHitSound(null, DAMAGE.DAMAGE_MAGICCOLD, false);
	assert.equal(
		mc.played[0][0],
		"HIT_03" + String.fromCharCode(mc.a.Modified[IE.IE_ARMOR_TYPE] + 65),
		"third MAGICCOLD → type 3 (:4817–4819)",
	);
});

test("r1579: PlayHitSound — IWD2_SCRIPTNAME H_<dmg>_<armor><rand> with armor remap (:4861–4896)", () => {
	const iwd = (armorType, roll) =>
		mkActor({ features: [GFFlags.IWD2_SCRIPTNAME], armorType, roll });
	let x = iwd(ArmorType.NO_ARMOR, () => 2);
	x.a.playHitSound(null, DAMAGE.DAMAGE_PIERCING, false);
	assert.match(
		x.played[0][0],
		/^H_PC_MM[1-3]$/,
		"NO_ARMOR→5 (MM), RAND(1,3) digit (:4873–4874, 4895)",
	);

	x = iwd(ArmorType.LIGHT_ARMOR, () => 2); // Roll(1,2,1) → 2 → armor_types[2] = "CL"
	x.a.playHitSound(null, DAMAGE.DAMAGE_CRUSHING, false);
	assert.match(x.played[0][0], /^H_BL_CL[1-3]$/, "LIGHT_ARMOR→Roll(1,2,1)=2 (CL)");

	x = iwd(ArmorType.MEDIUM_ARMOR, () => 1);
	x.a.playHitSound(null, DAMAGE.DAMAGE_MISSILE, false);
	assert.match(x.played[0][0], /^H_ML_CH[1-3]$/, "MEDIUM→1 (CH); MISSILE type=4 → dmg ML (:4895)");

	x = iwd(ArmorType.HEAVY_ARMOR, () => 3);
	x.a.playHitSound(null, DAMAGE.DAMAGE_MAGIC, false); // type 7 → clamped to 5 → dmg "RK"
	assert.match(
		x.played[0][0],
		/^H_RK_PT[1-3]$/,
		"HEAVY→7 (PT), type 7 clamped to 5 (RK) (:4865, 4895)",
	);
});

test("r1579: PlaySwingSound — Attack0 always, stance VB gate, 2da retry, item-swing tail (:4933–4986)", () => {
	function mkSwing({
		stance = IE_ANI.ATTACK_SLASH,
		inParty = 0,
		attackcount = 0,
		attacksperround = 1,
		swingCount = 3,
		itemSound = { sound: "SWING9", ok: true },
		twoDA = "ATK0",
		fileSnd = "ATK1",
	} = {}) {
		const { a, played } = mkActor({});
		const verbals = [];
		a.getStance = () => stance;
		a.InParty = inParty;
		a.attackcount = attackcount;
		a.attacksperround = attacksperround;
		a.getSoundFrom2DA = (snd, vb) => {
			snd.ref = twoDA;
			return true;
		};
		a.verbalConstant = (vb) => {
			verbals.push(vb);
			return true;
		};
		a.getSoundFromFile = (snd, vb) => {
			snd.ref = fileSnd;
			return true;
		};
		a.services.gameData = {
			getSwingCount: () => swingCount,
			getItemSound: (itemType, id, col) => {
				assert.equal(id, "", 'AnimRef() empty temporary → id "" (GameData.cpp:440 skipped)');
				assert.equal(col, 2, "Roll(1,3,-1) stub → index 0, +2 → col 2 (:4981)");
				return itemSound;
			},
		};
		a.services.roll = (n, d, b) => 1 + b; // Roll(1, isCount, -1) → index 0 → col 2
		return { a, played, verbals };
	}

	const w = mkSwing({});
	w.a.playSwingSound({ itemtype: 7 });
	assert.deepEqual(
		w.played.map((p) => p[0]),
		["ATK0", "ATK1", "SWING9"],
		"Attack0 2da + 2da retry (found stays false, :4967) + item swing",
	);
	assert.deepEqual(w.verbals, [Verbal.Attack1], "ATTACK_SLASH → Attack1 VB (:4944–4946)");

	const pc = mkSwing({ inParty: 1, attackcount: 0, attacksperround: 2 });
	pc.a.playSwingSound({ itemtype: 7 });
	assert.equal(pc.verbals.length, 0, "PC with attackcount != attacksperround → no VB (:4964–4966)");
	assert.deepEqual(
		pc.played.map((p) => p[0]),
		["ATK0", "ATK1", "SWING9"],
		"2da retry still happens",
	);

	const shoot = mkSwing({ stance: IE_ANI.SHOOT });
	shoot.a.playSwingSound({ itemtype: 7 });
	assert.deepEqual(shoot.verbals, [Verbal.Attack4], "SHOOT → Attack4 (:4953–4955)");

	const noSwing = mkSwing({ swingCount: -2, twoDA: "ATK0" });
	noSwing.a.playSwingSound({ itemtype: 0 });
	assert.deepEqual(
		noSwing.played.map((p) => p[0]),
		["ATK0", "ATK1", "ATK0"],
		"isCount==-2 → replays Attack0 sound (:4986)",
	);

	const badCol = mkSwing({ itemSound: { sound: "", ok: false } });
	badCol.a.playSwingSound({ itemtype: 7 });
	assert.deepEqual(
		badCol.played.map((p) => p[0]),
		["ATK0", "ATK1"],
		"GetItemSound !ok → return before final play (:4983)",
	);
});
