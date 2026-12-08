// Pins for calls that reached methods nothing defined (2026-11-20 truthfulness sweep):
// each assertion here failed, or ran a silent no-op, before the fix.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { ScriptableType } from "../src/core/Core.js";
import { Game } from "../src/core/Game.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { Movable } from "../src/core/Scriptable/Movable.js";

test("ModifyDamage hands the hitting actor on (Actor.cpp:7731 Scriptable::As<Actor>)", () => {
	const victim = new Actor({});
	const hitter = new Actor({});
	assert.equal(hitter.Type, ScriptableType.ST_ACTOR);
	let seen;
	victim.handleDamageTypeMods = (_type, attacker, damage) => {
		seen = attacker;
		return { damage, resisted: 0 };
	};
	victim.modifyDamage(hitter, 10, 0);
	assert.equal(seen, hitter, "was always null: no isActor() method existed");
	victim.modifyDamage({ Type: ScriptableType.ST_DOOR }, 10, 0);
	assert.equal(seen, null, "a non-actor hitter is no attacker");
});

test("GetRandomWalkCounter (Movable.h:178) feeds Map's return-home pass", () => {
	const m = new Movable(ScriptableType.ST_ACTOR, {});
	assert.equal(m.getRandomWalkCounter(), 0);
	m.randomWalkCounter = 3;
	assert.equal(m.getRandomWalkCounter(), 3);
});

test("HasSpecialDeathReaction reads death.2da by reacting row and dead column (Game.cpp:1330–1336)", async () => {
	// a real Table: the fake this replaced had a rowIndex() the game's tables don't (crash on death)
	const { Table } = await import("../src/core/Table.js");
	const table = new Table("2DA V1.0\n0\n      MINSC JAHEIRA\nIMOEN 1     0\n");
	const game = Object.create(Game.prototype);
	game.services = { gameData: { loadTable: () => table } };
	assert.equal(game.hasSpecialDeathReaction("Imoen", "Minsc"), true);
	assert.equal(game.hasSpecialDeathReaction("Imoen", "Jaheira"), false);
	assert.equal(game.hasSpecialDeathReaction("Aerie", "Minsc"), false, "no row → default '0'");
	game.services = { gameData: { loadTable: () => null } };
	assert.equal(game.hasSpecialDeathReaction("Imoen", "Minsc"), false);
});

test("resrefs compare without case, over 8 characters (ie_types.h ResRef strnicmp)", async () => {
	const { resRefEquals } = await import("../src/core/ie_types.js");
	assert.equal(resRefEquals("AR0602", "ar0602"), true);
	assert.equal(resRefEquals("SPWI112X", "spwi112xLONGER"), true, "only 8 characters count");
	assert.equal(resRefEquals("AR0602", "AR0603"), false);
	assert.equal(resRefEquals(undefined, "AR0602"), false);
});

test("Spellbook::CountSpells matches a spell written in another case (Spellbook.cpp:187–215)", async () => {
	const { Spellbook } = await import("../src/core/Spellbook.js");
	const book = new Spellbook({});
	book.spells[1].push({ memorizedSpells: [{ SpellResRef: "SPWI112", Flags: 1 }], knownSpells: [] });
	assert.equal(book.countSpells("spwi112", 1, 0), 1, "was 0: a case-sensitive compare");
});

test("script names compare without case, over 32 characters (ie_types.h ieVariable strnicmp)", async () => {
	const { variableEquals } = await import("../src/core/ie_types.js");
	assert.equal(variableEquals("Muck", "muck"), true, "AR1401's lava trap hack keys on this");
	assert.equal(variableEquals("A".repeat(32) + "x", "a".repeat(32) + "y"), true);
	assert.equal(variableEquals("Imoen", "Minsc"), false);
	assert.equal(variableEquals(null, "x"), false);
});

test("GameControl::CanRun probes RunToPoint once (GameControl.cpp:290 static bool hasRun)", async () => {
	const { GameControl } = await import("../src/core/GUI/GameControl.js");
	const gc = new GameControl();
	let probes = 0;
	gc.services = { ...gc.services, hasAction: () => (probes++, false) };
	const actor = { getEncumbranceFactor: () => 1 };
	assert.equal(gc.canRun(actor), false, "BG2 has no RunToPoint");
	assert.equal(gc.canRun(actor), false);
	assert.equal(probes, 1, "capability is cached without compiling and logging a missing action");
	assert.equal(gc.canRun(null), false);
	const gc2 = new GameControl();
	gc2.services = { ...gc2.services, hasAction: () => true };
	assert.equal(gc2.canRun(actor), true);
	assert.equal(gc2.canRun({ getEncumbranceFactor: () => 2 }), false, "encumbered: walk");
});

test("a PTF_LIGHT projectile builds its light (Projectile.cpp:324 CreateLight(Size(LightX, LightY), LightZ))", async () => {
	const { Projectile, PTF } = await import("../src/core/Projectile.js");
	const made = [];
	const videoDriver = { createSprite: (r, px, fmt) => (made.push({ r, px, fmt }), { Frame: r }) };
	const p = new Projectile();
	p.services = { videoDriver, createAnimations: () => [] };
	p.createAnimations = () => [];
	p.travelData.flags = PTF.LIGHT;
	p.LightX = 32;
	p.LightY = 24;
	p.LightZ = 200;
	p.setup();
	assert.equal(made.length, 1, "the boot hook was `() => null`: no projectile ever lit");
	assert.equal(made[0].fmt.Bpp, 1, "Paletted8Bit");
	assert.equal(made[0].px.length, 32 * 24);
	assert.equal(p.light?.Frame, made[0].r, "the projectile keeps the sprite");
});

test("PEF_TINT tints from the PAL32 gradient middle, entry 6 when black (Projectile.cpp:278–287)", async () => {
	const { Projectile, PEF, PTF } = await import("../src/core/Projectile.js");
	const { Color } = await import("../src/core/RGBAColor.js");
	const pal32 = Array.from({ length: 32 }, (_, i) => new Color(i, i, i, 255));
	const run = (black) => {
		const p = new Projectile();
		p.createAnimations = () => [];
		p.services = { getPalette32: (g) => (g === 7 ? pal32 : null) };
		if (black) pal32[16] = new Color(0, 0, 0, 255);
		p.ExtFlags = PEF.TINT;
		p.travelData.flags = PTF.TINT;
		p.Gradients = [7, 0, 0, 0, 0, 0, 0];
		p.setup();
		return p;
	};
	const lit = run(false);
	assert.equal(lit.tint.r, 16, "PALSIZE/2 of a 32-colour gradient (the trail used 128)");
	assert.equal(lit.travelData.flags & PTF.TINT, 0, "StaticTint drops the area tint");
	assert.equal(run(true).tint.r, 6);
});

test("PTF_COLOUR builds the paperdoll palette from the gradients (Projectile.cpp:149–160, 317–318)", async () => {
	const { Projectile, PTF } = await import("../src/core/Projectile.js");
	const { Palette } = await import("../src/core/Palette.js");
	const { Color } = await import("../src/core/RGBAColor.js");
	const own = new Palette();
	const frame = { getPalette: () => own };
	const p = new Projectile();
	const asked = [];
	p.services = {
		getPalette16: (i) => {
			asked.push(i);
			const g = new Palette();
			g.copyColors(
				0,
				Array.from({ length: 12 }, () => new Color(i, 0, 0, 255)),
			);
			return g;
		},
	};
	p.createAnimations = () => [{ getFrame: () => frame }];
	p.travelData.flags = PTF.COLOUR;
	p.Gradients = [1, 2, 3, 4, 5, 6, 7];
	p.setup();
	assert.deepEqual(
		asked,
		[1, 2, 3, 4, 5, 6, 7],
		"a `setupPalette` service nothing set ran instead",
	);
	assert.notEqual(p.palette, own);
	assert.equal(p.palette.getColorAt(0x04).r, 1, "metal gradient at 0x04");
});

test("GameData::GetVEFObject (GameData.cpp:259–280): VEF, else 2DA, else a lone VVC", async () => {
	const { GameData } = await import("../src/core/GameData.js");
	const { SClassID } = await import("../src/includes/SClassID.js");
	const { Table } = await import("../src/core/Table.js");
	const game = { gameTime: 100 };
	// ScriptedAnimation is now built through GameData itself: exists(VVC) + a
	// scripted stream (ScriptedAnimation.cpp:196–312), with Duration = 30.
	class FakeVVCStream {
		constructor() {
			this.dwords = [0, 0, 0, 0, 15, 1, 0, 0, 0, 0, 0, 0, 30, 0, 0, 0, 0];
			this.resrefs = ["", "", "", ""];
			this.d = 0;
			this.r = 0;
		}
		read(n) {
			if (n === 8) return new Uint8Array(Buffer.from("VVC V1.0"));
			return new Uint8Array(n).fill(0);
		}
		readResRef() {
			return this.resrefs[this.r++];
		}
		readDword() {
			return this.dwords[this.d++];
		}
		seek() {}
	}
	const gd = new GameData({
		getGame: () => game,
		getResourceStream: (ref, type) =>
			ref === "SPFIRE" && type === SClassID.IE_VVC_CLASS_ID ? new FakeVVCStream() : null,
		exists: (ref, type) =>
			(ref === "TRAIL2DA" && type === SClassID.IE_2DA_CLASS_ID) ||
			(ref === "SPFIRE" && type === SClassID.IE_VVC_CLASS_ID),
	});
	gd.loadTable = () => new Table("2DA V1.0\n*\n  X Y RES DELAY DUR\n0 4 5 SPFIRE 2 10\n");
	const lone = gd.getVEFObject("SPFIRE", false);
	assert.ok(lone, "a lone VVC still yields a VEFObject");
	assert.equal(lone.SingleObject, true);
	assert.equal(lone.entries[0].start, 100, "Game.gameTime — VEFObject read a GameTime field");
	assert.equal(lone.entries[0].length, 130);
	const comp = gd.getVEFObject("TRAIL2DA", false);
	assert.equal(comp.SingleObject, false);
	assert.equal(comp.entries[0].start, 102, "gtime + delay (VEFObject.cpp:60–68)");
	assert.equal(gd.getVEFObject("NOPE", false), null);
});

test("SetupWall builds a real polygon the hit test can query (Projectile.cpp:1152–1186)", async () => {
	const { Projectile } = await import("../src/core/Projectile.js");
	const { Point } = await import("../src/core/Region.js");
	const p = new Projectile();
	p.Pos = new Point(500, 500);
	p.Orientation = 0;
	p.Extension = { ExplosionRadius: 40, TriggerRadius: 200 };
	p.setupWall();
	assert.equal(typeof p.Extension.wall.pointIn, "function", "was `{ verts }`: PointIn threw");
	assert.equal(p.Extension.wall.pointIn(new Point(500, 500)), true);
	assert.equal(p.Extension.wall.pointIn(new Point(900, 900)), false);
});

test("the CharAnimations avatar statics reach the actor and projectile porters — GetAvatarsCount (CharAnimations.cpp:219–222)", async () => {
	const { createCharAnimationsFactory } = await import("../src/boot.js");
	const { avatarTablesFromUnhardcoded } = await import("../src/core/Avatars.js");
	const f = createCharAnimationsFactory(avatarTablesFromUnhardcoded());
	assert.ok(f.getAvatarsCount() > 100);
	const row = f.getAvatarStruct(0);
	assert.equal(typeof row.AnimID, "number");
	assert.equal(f.getAvatarStruct(1e6), null);
});

test("item type data: crit range/multiplier and armor penalties (Interface.cpp:2703–2727, 2866–2922)", async () => {
	const { ItemTypeTable } = await import("../src/core/Interface.js");
	const { Table } = await import("../src/core/Table.js");
	// 3 types: 0 misc (inventory only), 1 armor (slot bit 2 → column 1), 2 weapon (bit 256 → column 8)
	const header = Array.from({ length: 9 }, (_, i) => `C${i}`).join(" ");
	const row = (bits) => Array.from({ length: 9 }, (_, j) => (bits.includes(j) ? 1 : 0)).join(" ");
	const itemtype = new Table(
		`2DA V1.0\n0\n ${header}\nA ${row([])}\nB ${row([1])}\nC ${row([8])}\n`,
	);
	const plain = new ItemTypeTable(itemtype);
	assert.equal(plain.getCriticalRange(2), 20, "weapon default");
	assert.equal(plain.getCriticalMultiplier(2), 2);
	assert.equal(plain.getCriticalRange(1), 20, "not a weapon: the fallback");
	assert.equal(plain.getArmorPenalty(1), 0);
	assert.equal(plain.getCriticalRange(99), 20, "past ItemTypes");
	const itemdata = new Table(
		"2DA V1.0\n0\n  TYPE FAIL RANGE MULTI SKILL\nX 1 15 0 0 4\nY 2 0 19 3 0\n",
	);
	const iwd2 = new ItemTypeTable(itemtype, itemdata);
	assert.equal(iwd2.getArmorFailure(1), 15);
	assert.equal(iwd2.getArmorPenalty(1), 4);
	assert.equal(iwd2.getShieldPenalty(1), 0, "armor is no shield");
	assert.equal(iwd2.getCriticalRange(2), 19, "the service Inventory asked was never set");
	assert.equal(iwd2.getCriticalMultiplier(2), 3);
});

test("ClearActions drops a pending attack projectile and the dialog target (Scriptable.cpp:441–486)", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const a = new Actor({});
	let target = "me";
	a.services = {
		...a.services,
		gameControl: { services: { dialogHandler: { setTarget: (t) => (target = t) } } },
	};
	a.attackProjectile = { pending: true };
	a.CurrentAction = { actionID: 70 };
	a.clearActions(0, null);
	assert.equal(a.attackProjectile, null, "ResetAttackProjectile went to a service nothing set");
	assert.equal(target, null, "NIDSpecial1: reticle back to a circle");
	a.attackProjectile = { pending: true };
	a.clearActions(4, null);
	assert.ok(a.attackProjectile, "skipFlags 4 keeps it");
});

test("HandleAnkhegStance reads the animation type from the actor's anims (Movable.cpp:979–991)", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const a = new Actor({});
	let stance = null;
	a.path = [{}];
	a.getAnims = () => ({ getAnimType: () => 17 });
	a.setStance = (s) => (stance = s);
	a.setWait = () => {};
	a.handleAnkhegStance(true);
	assert.notEqual(stance, null, "was an unset getAnimationType service: ankhegs never emerged");
});

test("TryToHide (Actor.cpp:11099–11168) calls HideFailed (Actor.cpp:11036–11064): ref_lightness 43, unsigned light math, stealth disabled on failure", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const { IE } = await import("../src/includes/ie_stats.js");
	const mk = (lightness, rollValue) => {
		const a = new Actor({});
		const applied = [];
		a.services = {
			...a.services,
			hasFeature: () => false,
			applyEffect: (fx, t) => applied.push(fx),
			game: { getCurrentArea: () => ({ getLightLevel: () => lightness }) },
		};
		a.fxqueue = {
			svc: () => ({ resolveEffect: (n) => (n === "DisableButton" ? 279 : -1) }),
			createEffect: (op, p1, p2, timing) => ({ Opcode: op, Parameter2: p2, timing }),
		};
		a.luckyRoll = () => rollValue;
		a.getArmorSkillPenalty = () => 0;
		a.seeAnyOne = () => false;
		a.getThiefLevel = () => 0;
		a.getStat = (s) => (s === IE.IE_STEALTH ? 50 : 0);
		a.verbalConstant = () => {};
		return { a, applied };
	};
	// lightness 60: light_diff = (17*100/57)/2 = 14, chance = 86*50/100 = 43 (with 0 it was 35)
	assert.equal(mk(60, 43).a.tryToHide(), true);
	const fail = mk(60, 44);
	assert.equal(fail.a.tryToHide(), false);
	assert.equal(fail.applied[0]?.Opcode, 279, "the failed hide disables the button");
	assert.equal(fail.applied[0]?.Parameter2, 0, "ACT_STEALTH (PCStatStruct.h:29)");
	assert.equal(fail.applied[0]?.Duration, 6, "one round");
	// darker than 43 wraps in ieDword math; the resulting chance is upstream's, not a clamp
	const lightDiff = Math.trunc(Math.trunc((Math.imul((30 - 43) >>> 0, 100) >>> 0) / 57) / 2) >>> 0;
	const chance = Math.trunc((Math.imul((100 - lightDiff) >>> 0, 50) >>> 0) / 100);
	assert.equal(mk(30, chance).a.tryToHide(), true);
	assert.equal(mk(30, chance + 1).a.tryToHide(), false);
});

test("Verbal is the constant table of Actor.h:381–438, not a set of unset services", async () => {
	const { Verbal } = await import("../src/core/Scriptable/Actor.js");
	assert.equal(Verbal.Die, 19);
	assert.equal(Verbal.Damage, 18);
	assert.equal(Verbal.BattleCry, 9);
	assert.equal(Verbal.InventoryFull, 68, "ActionLinks used 110");
	assert.equal(Verbal.Insult, 44);
	assert.equal(Verbal.Attack0, 99);
	assert.equal(Verbal.count, 100);
});

test("GetPartyComment: interact.2da drives V2 banter; I_DIALOG is 6 (Actor.cpp:3661–3741)", async () => {
	const { Actor, I } = await import("../src/core/Scriptable/Actor.js");
	const { Table } = await import("../src/core/Table.js");
	// a "*" cell reads as the default value (2DAImporter.cpp:110); a "*" default means banter
	const table = new Table("2DA V1.0\n*\n      IMOEN MINSC\nJAHEIRA * i\n");
	const mk = () => {
		const a = new Actor({});
		a.services = {
			...a.services,
			gameData: { loadTable: () => table },
			generateActionDirect: (t) => ({ t }),
		};
		a.getScriptName = () => "JAHEIRA";
		return a;
	};
	const talker = mk();
	const front = [];
	talker.addActionInFront = (act) => front.push(act);
	const imoen = { getScriptName: () => "IMOEN", getGlobalID: () => 7 };
	assert.equal(talker.getPartyComment(imoen), true, "checkInteract was an unset service");
	assert.equal(front[0]?.t, "Interact([-1])");
	assert.equal(talker.objects.LastTalker, 7);
	const insulter = mk();
	const said = [];
	insulter.interact = (t) => said.push(t);
	const minsc = { getScriptName: () => "MINSC", interact: (t) => said.push(`resp ${t}`) };
	insulter.getPartyComment(minsc);
	assert.deepEqual(said, [I.INSULT, `resp ${I.INSULT_RESP}`], "an insult was taken for I_DIALOG");
});

test("dice-count AoE targets roll through core->Roll when no roll is injected (Projectile.cpp)", async () => {
	const { Projectile } = await import("../src/core/Projectile.js");
	const p = new Projectile();
	p.services = {};
	p.Extension = { DiceCount: 3, DiceSize: 1, AFlags: 0 };
	p.secondaryTarget?.();
	// 3d1 is always 3: the count used to be 0 (the roll service was never set)
	const counts = new Set();
	for (let i = 0; i < 5; i++) {
		const q = new Projectile();
		q.services = {};
		q.Extension = { DiceCount: 3, DiceSize: 1, AFlags: 0 };
		try {
			q.secondaryTarget();
		} catch {}
		counts.add(q.extensionTargetCount);
	}
	assert.deepEqual([...counts], [3]);
});

test("EXTRACOUNT decrements the area variable on death (Actor.cpp:5725–5743)", async () => {
	const { ieVarsMap } = await import("../src/core/ie_types.js");
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const { IE } = await import("../src/includes/ie_stats.js");
	const locals = new ieVarsMap();
	locals.set("EXTRACOUNT2", 3);
	const a = new Actor({});
	a.area = { locals, getLocal: (k, d) => locals.get(k) ?? d, getAllActorsInRadius: () => [] };
	a.getCurrentArea = () => a.area;
	a.Modified[IE.IE_SEX] = 10; // SEX_EXTRA2
	a.die?.(null);
	assert.equal(locals.get("EXTRACOUNT2"), 2, "was set as an object property");
});

test("GameData::GetStore builds a Store, so RemoveStoreItem works (GameData.cpp:351–376, GSUtils.cpp:397)", async () => {
	const { GameData } = await import("../src/core/GameData.js");
	const { Store } = await import("../src/core/Store.js");
	const { removeStoreItem, storeCountItems } = await import("../src/core/GameScript/GSUtils.js");
	const rec = {
		type: 0,
		nameStrRef: 1,
		flags: 0,
		sellMarkup: 150,
		buyMarkup: 50,
		depreciation: 0,
		stealFail: 0,
		capacity: 0,
		lore: 0,
		idPrice: 0,
		roomFlags: 0,
		roomPrices: [0, 0, 0, 0],
		purchasedCategories: [],
		drinks: [],
		cures: [],
		saleItems: [{ resref: "POTN08", charges: [1, 0, 0], flags: 0, stock: 5, infiniteSupply: 0 }],
	};
	let loads = 0;
	const { storeFromRecord } = await import("../src/core/StoreSession.js");
	const { CachePath, cacheDirectory } = await import("../src/core/Streams/FileCache.js");
	const { parseSto } = await import("../src/plugins/STOImporter/STOImporter.js");
	cacheDirectory.clear();
	// boot's StoreMgr seam (STOImporter::GetStore): a Store from the parsed record, read
	// from CachePath once SaveStore has written it there
	const gd = new GameData({
		loadStore: (ref) => {
			if (ref.toUpperCase() !== "BAG01") return null;
			loads++;
			const bytes = cacheDirectory.get(`${CachePath}/BAG01.sto`);
			return storeFromRecord(bytes ? parseSto({ bytes, name: "BAG01" }) : rec, "BAG01");
		},
	});
	const store = gd.getStore("bag01");
	assert.ok(store instanceof Store, "was the raw STO record: removeItemByName is not a function");
	assert.equal(gd.getStore("BAG01"), store, "cached by ResRef, without case");
	assert.equal(loads, 1);
	assert.equal(removeStoreItem("BAG01", "POTN08", gd, 2), true);
	assert.equal(store.items[0].AmountInStock, 3);
	assert.equal(
		storeCountItems("BAG01", "POTN08", gd),
		3,
		"CountItems (Store.cpp:224–233) sums AmountInStock, read back from the saved STO",
	);
	assert.equal(loads, 2, "SaveStore evicted the store; GetStore reread it");
	removeStoreItem("BAG01", "POTN08", gd, 0);
	assert.equal(storeCountItems("BAG01", "POTN08", gd), 0);
});

test("ReadItem's tail: random treasure, iwd gold roll, SanitizeItem; a bad entry is dropped (Interface.cpp:3229–3256)", async () => {
	const { readItem } = await import("../src/core/Interface.js");
	const { CREItem, IE_INV_ITEM } = await import("../src/core/Inventory.js");
	const potion = { Flags: 0, MaxStackAmount: 10, LoreToID: 0, getExtHeader: () => null };
	const svc = {
		goldResRef: "MISC07",
		roll: (n, s, a) => s + a, // max roll
		resolveRandomItem: (itm) => {
			if (itm.ItemResRef === "RNDTRE01") itm.ItemResRef = "POTN08";
			return itm.ItemResRef !== "BADITEM";
		},
		getItem: (ref) => (ref === "POTN08" ? potion : null),
	};
	const rnd = Object.assign(new CREItem(), { ItemResRef: "RNDTRE01", Usages: [0, 0, 0] });
	const out = readItem(rnd, svc);
	assert.equal(out.ItemResRef, "POTN08", "random treasure resolved");
	assert.equal(out.MaxStackAmount, 10, "sanitized: the importers never sanitized loaded items");
	assert.ok(out.Flags & IE_INV_ITEM.STACKED);
	assert.equal(out.Usages[0], 1, "an empty stack becomes 1");
	const gold = Object.assign(new CREItem(), { ItemResRef: "misc07", Usages: [10, 5, 0] });
	readItem(gold, svc);
	assert.deepEqual(gold.Usages.slice(0, 2), [14, 0], "1d5-1 extra gold, second charge cleared");
	assert.equal(readItem(Object.assign(new CREItem(), { ItemResRef: "BADITEM" }), svc), null);
});

test("TryToHide refuses when the Stealth button (ACT_STEALTH = 0) is disabled, not QSPELL1", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const { IE } = await import("../src/includes/ie_stats.js");
	const a = new Actor({});
	a.fxqueue = { svc: () => ({ resolveEffect: () => 279 }), createEffect: () => ({}) };
	a.services = { ...a.services, applyEffect() {} };
	a.Modified[IE.IE_DISABLEDBUTTON] = 1 << 0;
	assert.equal(a.tryToHide(), false);
});

test("Game declares version (GemRB) and randomEncounterEntry (Game.h:234, 277)", async () => {
	const { Game } = await import("../src/core/Game.js");
	const { GAMVersion } = await import("../src/core/versions.js");
	const g = new Game({});
	assert.equal(g.version, GAMVersion.GemRB);
	assert.equal(g.randomEncounterEntry, "");
	assert.equal(g.protagonistMode, 1, "the field petrification saves and restores");
});

test("Highlightable members default as upstream; a container outline draws (Highlightable.h:28–40)", async () => {
	const { Container } = await import("../src/core/Scriptable/Container.js");
	const { GemPolygon } = await import("../src/core/Polygon.js");
	const { Point } = await import("../src/core/Region.js");
	const c = new Container({ hasFeature: () => false });
	assert.deepEqual(
		[c.outlineColor.r, c.outlineColor.a],
		[0, 255],
		"was undefined: DrawOutline crashed",
	);
	assert.deepEqual([c.TrapLaunch.x, c.TrapLaunch.y], [-1, -1]);
	c.outline = new GemPolygon([
		new Point(0, 0),
		new Point(20, 0),
		new Point(20, 20),
		new Point(0, 20),
	]);
	const drawn = [];
	c.services.videoDriver = { drawPolygon: (poly, o, color) => drawn.push(color) };
	c.drawOutline(new Point(0, 0));
	assert.ok(drawn.length >= 1 && drawn.every((col) => col && "r" in col));
});

test("CanMoveItem: 0 undroppable, -1 an item, the stack for gold (Interface.cpp:3632–3645)", async () => {
	const { canMoveItem } = await import("../src/core/Interface.js");
	const svc = { goldResRef: "MISC07", hasFeature: () => false };
	assert.equal(canMoveItem({ Flags: 8, ItemResRef: "SW1H01", Usages: [1] }, svc), 0);
	assert.equal(
		canMoveItem(
			{ Flags: 8, ItemResRef: "SW1H01", Usages: [1] },
			{ ...svc, hasFeature: () => true },
		),
		-1,
	);
	assert.equal(canMoveItem({ Flags: 0, ItemResRef: "SW1H01", Usages: [1] }, svc), -1);
	assert.equal(canMoveItem({ Flags: 0, ItemResRef: "misc07", Usages: [25] }, svc), 25);
});

test("r1369 TryToHide IWD2 crelight branch: (lightness*hideMod*skill)/10000 truncs toward zero (Actor.cpp:11153)", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const { IE } = await import("../src/includes/ie_stats.js");
	const mk = (rollValue) => {
		const a = new Actor({});
		a.services = {
			...a.services,
			hasFeature: () => false,
			stateInvisible: 0,
			applyEffect: () => {},
			game: { getCurrentArea: () => ({ getLightLevel: () => 61 }) },
			gameData: { loadTable: () => ({ queryFieldSigned: () => -50 }) }, // negative LIGHTMOD
		};
		a.third = true; // IWD2 branch (Actor.cpp:11150–11156)
		a.fxqueue = { svc: () => ({ resolveEffect: () => -1 }), createEffect: () => ({}) };
		a.luckyRoll = () => rollValue;
		a.getArmorSkillPenalty = () => 0;
		a.seeAnyOne = () => false;
		a.getThiefLevel = () => 0;
		a.getStat = (s) => (s === IE.IE_STEALTH ? 50 : 0);
		a.getRaceName = () => "RACE";
		a.verbalConstant = () => {};
		return a;
	};
	// lightness 61, hideMod -50, skill 50: 61*-50*50/10000 = -15.25 -> trunc -15 (floor: -16)
	// chance = 50 - (-15) + 10 = 75; the third branch then does roll+1 (:11155),
	// so rollValue 74 -> 75 > 75 false (hide succeeds); rollValue 75 -> 76 > 75 fails.
	// With floor the chance would be 76 and rollValue 75 would succeed — that is the bug.
	assert.equal(mk(74).tryToHide(), true);
	assert.equal(mk(75).tryToHide(), false, "trunc(-15.25) = -15 makes chance 75; roll+1 = 76 fails");
});
