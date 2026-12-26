// r1558 — verify RefreshPCStats (Actor.cpp:3031–3174) in Actor.js against upstream:
// intoxication recovery via intoxcon/intoxmod + DRUNK portrait icon at >= 50, morale
// recovery toward 10 (+intoxMorale) gated on MORALERECOVERYTIME (0 → forced to 10),
// the wspattack proficiency APR block (eligible vs unproficient vs launcher-effect),
// lore from INT/WIS, luck from difficulty + intoxication, CON regen with the Heal
// overhead text, thieving skill bonuses (+20 tiefling pickpocket, !third only), and
// 3ed lay-on-hands amount = paladin level × CHA mod when mod > 1.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { PI } from "../src/includes/opcode_params.js";
import { Actor, IE, MOD_TYPE } from "../src/index.js";

const intoxCon = {
	queryFieldSigned: (con, col) => (col === "RECOVERY_RATE" ? (con === "15" ? 10 : 100) : 0),
};
const intoxMod = {
	queryFieldSigned: (level, col) => (col === "LUCK" ? 2 : col === "MORALE" ? -1 : 0),
};

/** The portrait-icon law (Actor.cpp:2604–2613 → PCStatsStruct::EnableState). */
const hasIcon = (a, icon) =>
	Boolean(a.PCStats?.States.some((state) => state.enabled && state.state === icon));

function mkPC({ gameTime = 0, tables = true, features = [] } = {}) {
	const texts = [];
	const services = {
		game: { gameTime },
		gameData: tables
			? {
					loadTable: (ref) =>
						ref === "intoxmod" ? intoxMod : ref === "intoxcon" ? intoxCon : null,
				}
			: { loadTable: () => null },
		defaultTicksPerSec: 15,
		hasFeature: (f) => features.includes(f),
		getLoreBonus: (_t, v) => Math.trunc(v / 2),
		getString: (ref) => (ref === 28895 ? "Heal" : "?"),
	};
	const a = new Actor(services);
	a.createStats(); // PCStatsStruct — the DRUNK icon's store (Actor.cpp:6521–6528)
	a.refreshHP = () => {}; // RefreshHP pinned separately (r1332 cluster)
	a.updateFatigue = () => {};
	a.getConHealAmount = () => 0; // CON regen tested with an explicit rate below
	a.shouldModifyMorale = () => true;
	a.getWeapon = () => null;
	a.overHead = { setText: (t) => texts.push(t) };
	a.svc = () => ({ difficultyLuckMod: 3 });
	for (const k of [
		IE.IE_INTOXICATION,
		IE.IE_CON,
		IE.IE_MORALE,
		IE.IE_MORALERECOVERYTIME,
		IE.IE_LUCK,
		IE.IE_LORE,
		IE.IE_INT,
		IE.IE_WIS,
		IE.IE_HITPOINTS,
		IE.IE_MAXHITPOINTS,
		IE.IE_NUMBEROFATTACKS,
		IE.IE_PICKPOCKET,
		IE.IE_LOCKPICKING,
		IE.IE_TRAPS,
		IE.IE_DETECTILLUSIONS,
		IE.IE_SETTRAPS,
		IE.IE_STEALTH,
		IE.IE_HIDEINSHADOWS,
		IE.IE_RACE,
		IE.IE_CHR,
		IE.IE_LAYONHANDSAMOUNT,
	]) {
		a.BaseStats[k] = 0;
		a.Modified[k] = 0;
	}
	return { a, texts };
}

test("r1558: intoxication decays on the intoxcon recovery schedule and sets DRUNK at >= 50 (:3041–3058)", () => {
	const { a } = mkPC({ gameTime: 150 }); // 15 tps * rate 10 = 150 → 150 % 150 == 0
	a.BaseStats[IE.IE_INTOXICATION] = 60;
	a.Modified[IE.IE_INTOXICATION] = 60;
	a.BaseStats[IE.IE_CON] = 15;
	a.Modified[IE.IE_CON] = 15;
	a.refreshPCStats();
	assert.equal(
		a.BaseStats[IE.IE_INTOXICATION],
		59,
		"one point per recovery tick (CON 15 → rate 10)",
	);
	assert.ok(hasIcon(a, PI.DRUNK), "intoxication >= 50 → PI::DRUNK (:3055–3056)");

	const b = mkPC({ gameTime: 151 }).a; // off-schedule tick: no decay
	b.BaseStats[IE.IE_INTOXICATION] = 60;
	b.Modified[IE.IE_INTOXICATION] = 60;
	b.BaseStats[IE.IE_CON] = 15;
	b.Modified[IE.IE_CON] = 15;
	b.refreshPCStats();
	assert.equal(b.BaseStats[IE.IE_INTOXICATION], 60, "no decrement off the recovery tick");
	assert.ok(hasIcon(b, PI.DRUNK));

	const c = mkPC({ gameTime: 0 }).a;
	c.BaseStats[IE.IE_INTOXICATION] = 49;
	c.Modified[IE.IE_INTOXICATION] = 49;
	c.addPortraitIcon(PI.DRUNK); // was drunk, now sober
	c.refreshPCStats();
	assert.ok(!hasIcon(c, PI.DRUNK), "below 50 → DisablePortraitIcon(PI::DRUNK) (:3057–3058)");

	const d = mkPC({ gameTime: 1 }).a; // gameTime 1: 1 % (15*100) != 0 → no decay tick; cutoff inclusive
	d.BaseStats[IE.IE_INTOXICATION] = 50;
	d.Modified[IE.IE_INTOXICATION] = 50;
	d.refreshPCStats();
	assert.ok(hasIcon(d, PI.DRUNK), "exactly 50 → still drunk (:3055)");
});

test("r1558: morale — mrec 0 forces base 10; otherwise recovery toward 10 + intoxMorale (:3061–3074)", () => {
	const { a } = mkPC({ gameTime: 0 });
	a.BaseStats[IE.IE_MORALE] = 3;
	a.Modified[IE.IE_MORALE] = 3;
	a.BaseStats[IE.IE_MORALERECOVERYTIME] = 0;
	a.refreshPCStats();
	assert.equal(
		a.BaseStats[IE.IE_MORALE],
		10,
		"no MORALERECOVERYTIME → SetBase(MORALE, 10) (:3073–3074)",
	);

	const b = mkPC({ gameTime: 10 }).a; // mrec 5 → 10 % 5 == 0
	b.BaseStats[IE.IE_MORALERECOVERYTIME] = 5;
	b.Modified[IE.IE_MORALERECOVERYTIME] = 5;
	b.BaseStats[IE.IE_MORALE] = 5;
	b.Modified[IE.IE_MORALE] = 5;
	b.refreshPCStats();
	assert.equal(b.BaseStats[IE.IE_MORALE], 6, "morale < 10 → NewBase(+1) (:3068–3069)");

	const c = mkPC({ gameTime: 10 }).a; // intoxicated: intoxMorale −1 shifts the target
	c.BaseStats[IE.IE_INTOXICATION] = 30;
	c.Modified[IE.IE_INTOXICATION] = 30;
	c.BaseStats[IE.IE_MORALERECOVERYTIME] = 5;
	c.Modified[IE.IE_MORALERECOVERYTIME] = 5;
	c.BaseStats[IE.IE_MORALE] = 12; // > 10 + (−1) = 9 → decay by 1
	c.Modified[IE.IE_MORALE] = 12;
	c.refreshPCStats();
	assert.equal(c.BaseStats[IE.IE_MORALE], 11, "morale > 10 + intoxMorale → −1 (:3070–3071)");
});

test("r1558: luck gets difficulty + intoxication luck; lore gets INT/WIS bonus (:3102, :3097–3098)", () => {
	const { a } = mkPC({ gameTime: 0 });
	a.BaseStats[IE.IE_INTOXICATION] = 30;
	a.Modified[IE.IE_INTOXICATION] = 30;
	a.Modified[IE.IE_LUCK] = 5;
	a.BaseStats[IE.IE_LUCK] = 5;
	a.Modified[IE.IE_INT] = 18;
	a.Modified[IE.IE_WIS] = 16;
	a.refreshPCStats();
	assert.equal(a.Modified[IE.IE_LUCK], 5 + 3 + 2, "difficultyLuckMod 3 + intox LUCK 2 (:3102)");
	assert.equal(
		a.Modified[IE.IE_LORE],
		9 + 8,
		"GetLoreBonus(INT 18) + GetLoreBonus(WIS 16) (:3097–3098)",
	);
});

test("r1558: CON regen heals 1 HP on schedule and shows the Heal overhead text (:3105–3115)", () => {
	const { a, texts } = mkPC({ gameTime: 30, features: [GFFlags.ONSCREEN_TEXT] });
	a.getConHealAmount = () => 15; // 30 % 15 == 0
	a.InParty = 1;
	a.BaseStats[IE.IE_HITPOINTS] = 10;
	a.Modified[IE.IE_HITPOINTS] = 10;
	a.Modified[IE.IE_MAXHITPOINTS] = 100;
	a.refreshPCStats();
	assert.equal(a.BaseStats[IE.IE_HITPOINTS], 11, "NewBase(HP, 1, ADDITIVE) (:3107)");
	assert.deepEqual(
		texts,
		["Heal 1"],
		"overhead 'Heal: 1' text (ieStrRef::HEAL = 28895, :3110–3113)",
	);

	const b = mkPC({ gameTime: 31, features: [GFFlags.ONSCREEN_TEXT] }).a; // off-schedule
	b.getConHealAmount = () => 15;
	b.refreshPCStats();
	assert.equal(b.BaseStats[IE.IE_HITPOINTS], 0, "no heal off schedule");
});

test("REG-2: a negative Constitution rate is an unsigned live tick divisor (Actor.cpp:3117–3126)", () => {
	const { a } = mkPC({ gameTime: 30 });
	a.getConHealAmount = () => -15;
	a.BaseStats[IE.IE_HITPOINTS] = 10;
	a.Modified[IE.IE_HITPOINTS] = 10;
	a.Modified[IE.IE_MAXHITPOINTS] = 20;
	a.refreshPCStats();
	assert.equal(a.BaseStats[IE.IE_HITPOINTS], 10);
});

test("r1558: thieving skills get GetSkillBonus columns; tiefling +20 pickpocket only when !third (:3118–3133)", () => {
	const { a } = mkPC({ gameTime: 0 });
	a.third = false;
	a.getSkillBonus = (col) => col * 10;
	a.Modified[IE.IE_RACE] = 153; // tiefling
	a.refreshPCStats();
	assert.equal(
		a.Modified[IE.IE_PICKPOCKET],
		10 + 20,
		"skill bonus 1 + hardcoded tiefling 20 (:3120–3122)",
	);
	assert.equal(a.Modified[IE.IE_LOCKPICKING], 20);
	assert.equal(a.Modified[IE.IE_TRAPS], 30);
	assert.equal(a.Modified[IE.IE_STEALTH], 40);
	assert.equal(a.Modified[IE.IE_HIDEINSHADOWS], 50);
	assert.equal(a.Modified[IE.IE_DETECTILLUSIONS], 60);
	assert.equal(a.Modified[IE.IE_SETTRAPS], 70);

	const b = mkPC({ gameTime: 0 }).a;
	b.third = true;
	b.getSkillBonus = (col) => col * 10;
	b.Modified[IE.IE_RACE] = 153;
	b.refreshPCStats();
	assert.equal(b.Modified[IE.IE_PICKPOCKET], 10, "no tiefling bonus in 3ed (:3121)");
	assert.equal(
		b.Modified[IE.IE_TRAPS],
		0,
		"TRAPS/DETECTILLUSIONS/SETTRAPS are !third only (:3126–3130)",
	);
	assert.equal(b.Modified[IE.IE_SETTRAPS], 0);
	assert.equal(b.Modified[IE.IE_DETECTILLUSIONS], 0);
});

test("r1558: wspattack proficiency APR block — eligible keeps the effect diff, unproficient forced to default (:3077–3096)", () => {
	const { a } = mkPC({ gameTime: 0 });
	a.third = false;
	a.getWeapon = () => ({ extHeader: {} });
	a.isDualWielding = () => false;
	a.getStyleExtraAPR = () => ({ apr: 2, isEligible: true });
	a.fxqueue = { hasEffectWithParam: () => false };
	a.BaseStats[IE.IE_NUMBEROFATTACKS] = 4;
	a.Modified[IE.IE_NUMBEROFATTACKS] = 6; // diff 2 from effects
	a.refreshPCStats();
	assert.equal(
		a.BaseStats[IE.IE_NUMBEROFATTACKS],
		4,
		"defaultattacks = 2 + 0 + bonus 2 = 4 (:3080, :3083)",
	);
	assert.equal(
		a.Modified[IE.IE_NUMBEROFATTACKS],
		6,
		"base 4 + preserved effect diff 2 (:3086–3090)",
	);

	const b = mkPC({ gameTime: 0 }).a; // launcher sets base APR via effect → bonus added on top
	b.third = false;
	b.getWeapon = () => ({ extHeader: {} });
	b.isDualWielding = () => true;
	b.getStyleExtraAPR = () => ({ apr: 2, isEligible: true });
	b.fxqueue = { hasEffectWithParam: () => true };
	b.BaseStats[IE.IE_NUMBEROFATTACKS] = 4;
	b.Modified[IE.IE_NUMBEROFATTACKS] = 8;
	b.refreshPCStats();
	assert.equal(b.BaseStats[IE.IE_NUMBEROFATTACKS], 6, "2 + 2*dualwield + 2 bonus (:3080, :3083)");
	assert.equal(b.Modified[IE.IE_NUMBEROFATTACKS], 10, "launcher case: Modified += bonus (:3088)");

	const c = mkPC({ gameTime: 0 }).a; // unproficient → forced default
	c.third = false;
	c.getWeapon = () => ({ extHeader: {} });
	c.isDualWielding = () => false;
	c.getStyleExtraAPR = () => ({ apr: 0, isEligible: false });
	c.BaseStats[IE.IE_NUMBEROFATTACKS] = 8;
	c.Modified[IE.IE_NUMBEROFATTACKS] = 8;
	c.refreshPCStats();
	assert.equal(c.BaseStats[IE.IE_NUMBEROFATTACKS], 2, "SetBase(NUMBEROFATTACKS, 2) (:3093–3094)");
});

test("r1558: 3ed lay on hands = paladin level × CHA mod when mod > 1 (:3136–3146)", () => {
	const { a } = mkPC({ gameTime: 0 });
	a.third = true;
	a.getPaladinLevel = () => 5;
	a.Modified[IE.IE_CHR] = 18; // mod = 4
	a.refreshPCStats();
	assert.equal(a.BaseStats[IE.IE_LAYONHANDSAMOUNT], 20);
	assert.equal(a.Modified[IE.IE_LAYONHANDSAMOUNT], 20);

	const b = mkPC({ gameTime: 0 }).a;
	b.third = true;
	b.getPaladinLevel = () => 5;
	b.Modified[IE.IE_CHR] = 12; // mod = 1, not > 1
	b.refreshPCStats();
	assert.equal(b.BaseStats[IE.IE_LAYONHANDSAMOUNT], 5, "mod ≤ 1 → level unchanged (:3140–3142)");
});
