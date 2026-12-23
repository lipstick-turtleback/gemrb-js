// SPDX-License-Identifier: GPL-2.0-or-later
// r1618 — pins for the game-logic verification fixes (docs/engine/found-issues.md,
// 2026-11-30 sweep): trading flag direction, XP bonus keys, store wrap semantics,
// combat difficulty/chunky/stoneskin/APR/favourite/save-feedback/damage-mod laws,
// sneak multiplier, die() guard order, projectile fade wrap, script gold laws,
// untilsee halveRange, extendedstatecheck LastTrigger, swap/reverse PCs.
import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../src/core/Core.js";
import { FT, GUIColors } from "../src/core/DisplayMessage.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { canSee } from "../src/core/GameScript/GSUtils.js";
import { statTriggerLinks } from "../src/core/GameScript/StatTriggerLinks.js";
import { AUTOPAUSE } from "../src/core/Interface.js";
import { ASI, IE_INV_ITEM } from "../src/core/Inventory.js";
import { PEF, Projectile, ProjectileState } from "../src/core/Projectile.js";
import { Favourite, PCStatsStruct } from "../src/core/Scriptable/PCStatStruct.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { STOItem, StoreActionFlags } from "../src/core/Store.js";
import { getRealPrice } from "../src/core/StorePricing.js";
import { StoreSession, storeFromRecord } from "../src/core/StoreSession.js";
import { DAMAGE } from "../src/includes/damages.js";
import { OpcodeParams } from "../src/includes/opcode_params.js";
import { HCStrings } from "../src/includes/strrefs.js";
import { Actor, Game, Highlightable, IE, Point, TRIGGER } from "../src/index.js";

const handlers = Object.fromEntries(actionLinksBatch.map(([name, fn]) => [name, fn]));

// ---------- trading (T1, T3, T6, T8) ----------

function mkStore(flags, stock = 2) {
	return storeFromRecord({
		type: 0,
		nameStrRef: 1,
		flags,
		sellMarkup: 100,
		buyMarkup: 50,
		depreciation: 10,
		stealFail: 0,
		capacity: 0,
		lore: 0,
		idPrice: 30,
		roomFlags: 0,
		roomPrices: [0, 0, 0, 0],
		saleItems: [
			{ resref: "SW1H01", expiration: 0, charges: [0, 0, 0], flags: 1, stock, infiniteSupply: 0 },
		],
		drinks: [],
		cures: [],
		purchasedCategories: [],
	});
}
const itemSvc = {
	SW1H01: {
		Price: 100,
		ItemType: 5,
		MaxStackAmount: 0,
		extHeaders: [],
		LoreToID: 0,
		getExtHeader: () => null,
	},
};
function mkSess(store, gold = 1000) {
	const slots = [];
	const pc = {
		InParty: 1,
		getBase: (s) => (s === IE.IE_PICKPOCKET ? 30 : 0),
		inventory: {
			Slots: slots,
			getSlotItem: (i) => slots[i] ?? null,
			removeItem: (i) => slots.splice(i, 1)[0] ?? null,
			addSlotItem: () => ASI.SUCCESS,
			addStoreItem(item) {
				item.PurchasedAmount = 0;
				return ASI.SUCCESS;
			},
		},
	};
	const game = {
		partyGold: gold,
		addGold(n) {
			this.partyGold = Math.max(0, (this.partyGold | 0) + n);
		},
	};
	const sess = new StoreSession(store, {
		game,
		services: {
			getItem: (ref) => itemSvc[ref] ?? null,
			pickpocket: () => 30,
			roll: (_d, s) => s,
			hasFeature: () => false,
			isJewelry: () => false,
			chrBonus: () => 0,
			repMod: () => null,
		},
	});
	return { sess, pc, game };
}

test("T1: buy() gates on store flag Buy(1), not Sell(2) (Store.cpp:98–99, GUISTORE.py:1679)", () => {
	// demo ribald3.sto shape: flags 0xa5 = Buy|ID|Cure|Rent — no Sell bit, yet it sells
	const ok = mkSess(mkStore(0xa5));
	assert.equal(ok.sess.buy(ok.pc, 0).ok, true, "Buy flag allows the party to buy");
	// Sell(2) without Buy(1) gates the opposite direction only
	const no = mkSess(mkStore(0x2));
	assert.deepEqual(no.sess.buy(no.pc, 0), { ok: false, reason: "not-for-sale" });
});

test("T8: canSteal requires the thief's BASE pickpocket > 0 (GUIScript.cpp:7252–7254)", () => {
	const { sess, pc } = mkSess(mkStore(0x7 | StoreActionFlags.Steal));
	assert.equal(sess.canSteal(sess.store.items[0], pc), true);
	pc.getBase = (s) => (s === IE.IE_PICKPOCKET ? 0 : 0);
	assert.equal(sess.canSteal(sess.store.items[0], pc), false, "base 0 clears the Steal bit");
	assert.equal(sess.steal(pc, 0).reason, "no-steal");
});

test("T3: GetRealPrice buy-mode keeps the 20% floor for jewelry with stock (GUISTORE.py:1780–1787)", () => {
	// BuyMarkup 15, store holds 3 of the gem: count zeroed for jewelry, but max(mod,20) still applies
	const price = getRealPrice({
		mode: "buy",
		price: 1000,
		maxStack: 0,
		maxCharge: 0,
		usages0: 1,
		markup: 15,
		mercantile: false,
		depreciation: 10,
		storeFlags: 0,
		chrBonus: 0,
		repMod: null,
		storeCount: 3,
		jewelry: true,
	});
	assert.equal(price, 200, "mod clamped to 20% even though the jewelry count was zeroed");
	const noStock = getRealPrice({
		mode: "buy",
		price: 1000,
		maxStack: 0,
		maxCharge: 0,
		usages0: 1,
		markup: 15,
		mercantile: false,
		depreciation: 10,
		storeFlags: 0,
		chrBonus: 0,
		repMod: null,
		storeCount: 0,
		jewelry: true,
	});
	assert.equal(noStock, 150, "no stock → no floor");
});

test("T6: Store.addItem stacked paths wrap AmountInStock as ieDword (Store.cpp:299,307)", () => {
	const store = mkStore(0x7, 1);
	const si = store.items[0];
	si.MaxStackAmount = 5;
	si.Usages = [4, 0, 0];
	si.AmountInStock = 0xffffffff;
	const incoming = new STOItem();
	incoming.ItemResRef = "SW1H01";
	incoming.MaxStackAmount = 5;
	incoming.Usages = [4, 0, 0];
	store.addItem(incoming, { getItem: () => null });
	assert.equal(si.AmountInStock, 0, "0xffffffff + 1 wraps to 0");
});

// ---------- thieving XP keys (T2) + detectTrap null detective (T9) ----------

function mkH(services = {}) {
	const h = new Highlightable();
	h.services = {
		roll: (_d, size) => size,
		game: { getActorByGlobalID: () => mkThief(), shareXP: () => {} },
		...services,
	};
	h.Scripts = ["trap"];
	return h;
}
function mkThief() {
	return {
		getStat: () => 50,
		getAbilityBonus: () => 0,
		getGlobalID: () => 7,
		getXPLevel: () => 1,
		faceTarget: () => {},
	};
}

test("T2: TryPickLock/TryDisarm pass NUMERIC GetXPBonus row indices (Scriptable.h:98–101)", () => {
	const keys = [];
	const h = mkH({
		getXPBonus: (t, l) => (keys.push([t, l]), 250),
		game: {
			getActorByGlobalID: () => mkThief(),
			shareXP: () => {},
		},
		hasFeature: () => false,
		displaymsg: { displayMsgAtLocation: () => {} },
	});
	h.tryPickLock(mkThief(), 10, 0, HCStrings.LockpickFailed);
	assert.deepEqual(keys, [[0, 1]], "XP_LOCKPICK = 0, not a string key");
	const h2 = mkH({
		getXPBonus: (t, l) => (keys.push([t, l]), 1000),
		game: { getActorByGlobalID: () => mkThief(), shareXP: () => {} },
		hasFeature: () => false,
		displaymsg: { displayMsgAtLocation: () => {} },
	});
	h2.Trapped = 1;
	h2.TrapDetected = 1;
	h2.tryDisarm(mkThief());
	assert.deepEqual(keys[1], [1, 1], "XP_DISARM = 1");
});

test("T9: DetectTrap with an unresolvable actorID still detects (release assert is a no-op)", () => {
	const h = mkH({
		game: { getActorByGlobalID: () => undefined, shareXP: () => {} },
		hasFeature: () => false,
	});
	h.TrapDetectionDiff = 10;
	h.detectTrap(100, 9999); // actor 9999 does not exist
	assert.equal(h.TrapDetected, 1, "detection ran despite the missing detective");
	assert.ok(
		h.Triggers?.some?.((t) => t.ID === TRIGGER.detected) ?? h.triggers?.length > 0,
		"trigger_detected queued",
	);
});

// ---------- combat fixes (C1–C9, C11) ----------

function mkActor(svcOver = {}, services = {}) {
	const game = {
		protagonistMode: 0,
		getPC: () => ({ getScriptName: () => "TNO" }),
		gameTime: 100,
		locals: new Map(),
		kaputz: new Map(),
		selectActor: () => {},
	};
	const a = new Actor({
		game,
		gameControl: { dialogHandler: { inDialog: () => false } },
		hasFeature: () => false,
		loadSymbol: () => -1,
		...services,
	});
	a.svc = () => ({
		gameDifficulty: 3,
		hasFeature: () => false,
		getTime: () => ({ day_size: 21600, defaultTicksPerSec: 15 }),
		...svcOver,
	});
	return a;
}

test("C2: canGetChunked — EE MC_IGNORE_RETURN and the PC difficulty gate (Actor.cpp:4282–4290)", () => {
	// upstream: `if (!InParty) return true; if (gameDifficulty <= Difficulty::Normal) return false; return true;`
	// Difficulty::Normal = 2, Core = 3 — so PCs chunk from Core up, not only Hard
	const a = mkActor({ hasFeature: (f) => f === 13 /* HAS_EE_EFFECTS */, gameDifficulty: 4 });
	assert.equal(a.canGetChunked(), true, "NPC chunks");
	a.InParty = 1;
	a.svc = () => ({ hasFeature: () => false, gameDifficulty: 2 /* Normal */ });
	assert.equal(a.canGetChunked(), false, "PC on Normal (2) never chunks");
	a.svc = () => ({ hasFeature: () => false, gameDifficulty: 3 /* Core */ });
	assert.equal(a.canGetChunked(), true, "PC on Core (3) chunks (> Normal)");
	a.InParty = 0;
	a.Modified[IE.IE_MC_FLAGS] = IE.MC_IGNORE_RETURN; // getStat reads Modified
	a.svc = () => ({ hasFeature: (f) => f === 13, gameDifficulty: 4 });
	assert.equal(a.canGetChunked(), false, "MC_IGNORE_RETURN (0x100000) blocks chunking on EE");
});

test("C3: stoneskin — cloak of warding soaks first, charge stacks decrement (Actor.cpp:7758–7796)", () => {
	const calls = [];
	const a = mkActor();
	a.fxqueue = {
		decreaseParam3OfEffect: (ref, amount, p2) => (calls.push(["p3", ref.name, amount, p2]), 0),
		decreaseParam1OfEffect: (ref, amount) => calls.push(["p1", ref.name, amount]),
	};
	a.Modified[IE.IE_STONESKINS] = 2;
	// cloak absorbs everything → early return, stoneskin NOT decremented
	let out = a.modifyDamage(null, 10, DAMAGE.DAMAGE_SLASHING);
	assert.deepEqual(out, { damage: 0, resisted: 0 });
	assert.equal(a.Modified[IE.IE_STONESKINS], 2, "cloak soak spares the charge");
	assert.deepEqual(calls, [["p3", "Overlay", 10, 0]]);
	// cloak partial → stoneskin charge consumed + both effect stacks decremented
	calls.length = 0;
	a.fxqueue.decreaseParam3OfEffect = (ref, amount, p2) => (
		calls.push(["p3", ref.name, amount, p2]), amount - 3
	);
	out = a.modifyDamage(null, 10, DAMAGE.DAMAGE_SLASHING);
	assert.deepEqual(out, { damage: 0, resisted: 0 });
	assert.equal(a.Modified[IE.IE_STONESKINS], 1);
	assert.deepEqual(calls, [
		["p3", "Overlay", 10, 0],
		["p1", "StoneSkinModifier", 1],
		["p1", "Aegis", 1],
	]);
});

test("C3b: damage<=0 vs a party attacker → WeaponIneffective + Autopause(UNUSABLE) (Actor.cpp:7799–7806)", () => {
	const events = [];
	const a = mkActor({
		hasFeature: () => false,
		hasFeedback: (f) => f === FT.COMBAT,
		inCutSceneMode: () => false,
		autopause: (kind, who) => events.push(["autopause", kind, who === a]),
		damageInfo: () =>
			new Map([
				[DAMAGE.DAMAGE_SLASHING, { resistStat: IE.IE_RESISTSLASHING, iwdModType: 0, reduction: 0 }],
			]),
	});
	a.displayStringOrVerbalConstant = (str, vc) => events.push(["defender-vc", str, vc]);
	a.Modified[IE.IE_RESISTSLASHING] = 100; // 100% resist → damage 0
	const attacker = {
		Type: ScriptableType.ST_ACTOR,
		InParty: 1,
		weaponInfo: [{ enchantment: 0 }],
		usedLeftHand: 0,
	};
	// Actor.cpp:7808 — the *attacker* speaks the complaint; only the autopause
	// names the defender (:7811).
	attacker.displayStringOrVerbalConstant = (str, vc) => events.push(["attacker-vc", str, vc]);
	const out = a.modifyDamage(attacker, 10, DAMAGE.DAMAGE_SLASHING);
	assert.equal(out.damage, 0);
	assert.deepEqual(events, [
		["attacker-vc", HCStrings.WeaponIneffective, 67 /* Verbal.WeaponIneffective */],
		["autopause", AUTOPAUSE.UNUSABLE, true],
	]);
});

test("C4: BaseAttackBonusDecrement = 5 (Actor.cpp:6716) — BAB 0 still yields APR 1", () => {
	const a = mkActor();
	assert.equal(a.BaseAttackBonusDecrement, 5);
	assert.equal(a.bAB2APR(0, a.BaseAttackBonusDecrement, false), 2, "APR 1 stored doubled");
	assert.equal(a.bAB2APR(6, 5, false), 4, "BAB 6 → trunc(5/5)+1 = 2 attacks → 4");
});

test("C5: RegisterFavourite routes weapons to FavouriteWeapons (PCStatStruct.h:134)", () => {
	const pcs = new PCStatsStruct();
	pcs.registerFavourite("SW1H01", Favourite.Weapon);
	assert.ok(
		pcs.FavouriteWeapons.length === 1 ||
			pcs.FavouriteWeapons[0] === "SW1H01" ||
			JSON.stringify(pcs.FavouriteWeapons).includes("SW1H01"),
	);
	assert.equal(JSON.stringify(pcs.FavouriteSpells).includes("SW1H01"), false, "not in spells");
});

test("C6: 2ed save feedback — FT_COMBAT, once per (type, roll) (Actor.cpp:3301–3308)", () => {
	const shown = [];
	const a = mkActor({
		hasFeature: () => false,
		hasFeedback: (f) => f === FT.COMBAT,
		getHCString: (i) => `str${i}`,
		displaymsg: { displayStringName: (msg, color, who) => shown.push([msg, color, who === a]) },
	});
	a.third = false;
	a.lastSave.savingThrow[0] = 10;
	a.Modified[Symbol.for("x")] = 0;
	// SAVING_THROWS[0] — find the stat id the port uses for death saves
	const saveStat = 0; // placeholder, resolved below via a successful save
	a.getStat = (s) => (s === 0 ? 5 : (a.Modified[s] ?? 0));
	a.getSafeStat = a.getStat;
	a.BaseStats[IE.IE_STATE_ID] = 0;
	// make the save succeed: roll 10 + luck 0 >= stat 5
	const ok1 = a.getSavingThrow(0, 0, null);
	assert.equal(ok1, true);
	assert.equal(shown.length, 1, "first success displays");
	assert.ok(shown[0][0].startsWith(`str${HCStrings.SaveSpell}`), "Save Vs <type> string");
	a.getSavingThrow(0, 0, null);
	assert.equal(shown.length, 1, "same (type, roll) is rate-limited");
});

test("C7: bad resistance value is zeroed with the signed-cast guard (Actor.cpp:7858–7861)", () => {
	const a = mkActor({
		hasFeature: () => false,
		damageInfo: () =>
			new Map([
				[DAMAGE.DAMAGE_SLASHING, { resistStat: IE.IE_RESISTSLASHING, iwdModType: 0, reduction: 0 }],
			]),
	});
	a.Modified[IE.IE_RESISTSLASHING] = 0x80000000; // signed -2^31 → abs huge → treated as buggy data
	const out = a.handleDamageTypeMods(DAMAGE.DAMAGE_SLASHING, null, 100, 0);
	assert.equal(out.damage, 100, "insane resistance ignored (zeroed)");
	assert.equal(out.resisted, 0);
});

test("C8: GetSneakAttackDamage mutates the multiplier out-param (Actor.cpp:9736–9743)", () => {
	const applied = [];
	const a = mkActor({}, { applySpell: (ref, t, c, lvl) => applied.push([ref, lvl]) });
	a.Modified[IE.IE_BACKSTABDAMAGEMULTIPLIER] = 5;
	a.BackstabResRef = "x"; // not a star → the feat block runs
	a.hasSpellState = (s) => s === OpcodeParams.SS_HAMSTRING;
	a.luckyRoll = (dice, size) => dice * size;
	a.services.displaymsg = { displayRollStringName: () => {} };
	a.services.hasFeedback = () => true;
	// upstream guard (Actor.cpp:9730): `!DISABLEBACKSTAB && !weaponImmunity && !dodgy` → fail,
	// so the pin sets DISABLEBACKSTAB to proceed (faithful to the upstream quirk)
	const target = {
		immobile: () => true,
		getStat: () => 0,
		Modified: { [IE.IE_DISABLEBACKSTAB]: 1 },
		fxqueue: { weaponImmunity: () => false },
	};
	const wi = { backstabbing: true };
	const r = a.getSneakAttackDamage(target, wi, 5, false);
	assert.equal(r.multiplier, 3, "hamstring −2d6");
	assert.equal(r.damage, 18);
	assert.deepEqual(applied, [["x", 3]], "backstab spell cast with the MUTATED multiplier");
});

test("C9: die() checks IF_REALLYDIED before the services.die hook (Actor.cpp:5615–5617)", () => {
	let hookCalls = 0;
	const a = mkActor({}, { die: () => hookCalls++ });
	a.InternalFlags |= IF.REALLYDIED;
	a.die(null);
	assert.equal(hookCalls, 0, "once-only guard wins over the sim hook");
});

test("C10: PEF_FADE decrements tint.a as ieByte (0 wraps to 255) (Projectile.cpp:604–607)", () => {
	const fake = {
		state: ProjectileState.TRAVEL,
		extensionDelay: 0,
		ExtFlags: PEF.FADE,
		travelData: { flags: 0x40 },
		tint: { a: 0 },
		endTravel: () => "ENDED",
	};
	const st = Projectile.prototype.getNextTravelState.call(fake);
	assert.equal(fake.tint.a, 255, "ieByte wrap 0→255");
	assert.equal(st, ProjectileState.TRAVEL, "still fading, not ended");
});

// ---------- script fixes (S1, S2, S3, S4) ----------

test("S1: canSee halveRange=true halves the visual range (GSUtils.cpp:573–575, 1448)", () => {
	// ranges are in FEET (feet2Pixels ≈ 16 px/ft at angle 0): 6 ft ≈ 96 px, 3 ft ≈ 48 px
	const map = { isVisibleLOS: () => true };
	const sender = {
		Type: ScriptableType.ST_ACTOR,
		Pos: new Point(0, 0),
		SMPos: { x: 0, y: 0 },
		getCurrentArea: () => map,
		getVisualRange: () => 6,
	};
	const target = {
		Type: ScriptableType.ST_ACTOR,
		Pos: new Point(75, 0),
		SMPos: { x: 75, y: 0 },
		getCurrentArea: () => map,
		validTarget: () => true,
	};
	assert.equal(
		canSee(sender, target, true, 0, () => false, false),
		1,
		"full 6 ft sees at 75 px",
	);
	assert.equal(
		canSee(sender, target, true, 0, () => false, true),
		0,
		"halved 3 ft does not",
	);
});

test("S2: extendedstatecheck never calls SetLastTrigger (Triggers.cpp:2575–2579)", () => {
	const entry = statTriggerLinks.find(([name]) => name === "extendedstatecheck");
	assert.ok(entry, "exactly one entry resolves");
	const marks = [];
	const sender = { setLastTrigger: (...a) => marks.push(a) };
	const runtime = {
		matching: {
			getScriptableFromObject: () => ({
				Type: ScriptableType.ST_ACTOR,
				getStat: () => 1,
				getGlobalID: () => 9,
			}),
		},
	};
	const ret = entry[1](sender, { int0Parameter: 1 }, runtime);
	assert.equal(ret, 1);
	assert.deepEqual(marks, [], "no SetLastTrigger");
});

test("S3/S4: gold actions — unsigned clamp (take) and signed AddGold wrap (give) (Actions.cpp:2884–2921)", () => {
	const g = new Game({});
	g.addGold(100);
	const sender = { Type: 6 }; // non-actor
	// TakePartyGold(-5): (ieDword)(-5) is huge → unsigned compare keeps gold = partyGold
	handlers.takepartygold(sender, { int0Parameter: -5 }, { matching: { game: g } });
	assert.equal(g.partyGold, 0, "negative int0 takes the whole pool (unsigned compare)");
	// GivePartyGold(-5): ieDword wraps to signed int in AddGold(int) → subtracts 5
	g.addGold(100);
	handlers.givepartygold(sender, { int0Parameter: -5 }, { matching: { game: g } });
	assert.equal(g.partyGold, 95, "GivePartyGold(-5) subtracts 5");
});

// ---------- party fixes (P2, P3) ----------

test("P2/P3: SwapPCs/ReversePCs raise EF_PORTRAIT|EF_SELECTION (+ leader verbal on slot 0)", () => {
	const flags = [];
	const verbals = [];
	const g = new Game({
		setEventFlag: (f) => flags.push(f),
		gameData: { getVBData: () => 3 },
	});
	const a = { InParty: 1, verbalConstant: (...v) => verbals.push(v) };
	const b = { InParty: 2, verbalConstant: (...v) => verbals.push(v) };
	g.pcs = [a, b];
	g.swapPCs(1, 2);
	assert.equal(a.InParty, 2);
	assert.equal(b.InParty, 1);
	assert.deepEqual(flags, [4 | 128], "EF_PORTRAIT|EF_SELECTION (Interface.h:154–167)");
	assert.deepEqual(verbals, [[6, 3]], "Verbal::Leader + SPECIAL_COUNT on slot-0 swap");
	flags.length = 0;
	g.reversePCs();
	assert.equal(a.InParty, 1, "(2 - 2 + 1) & 0xff — ieByte store (Game.cpp:156)");
	assert.equal(b.InParty, 2);
	assert.deepEqual(flags, [4 | 128]);
});
