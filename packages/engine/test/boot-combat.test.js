// Boot combat pins (packages/engine-docs/mechanics/runtime/boot-order.md "combat / interaction loop"): the
// faithful attack chain end-to-end on the real demo disc — PerformAttack's hit
// resolution (Actor.cpp:7548–7666) → UseItem attack projectile → Projectile
// travel/payload (Projectile.cpp:411–493,681–792) → fx_damage → Actor.damage →
// death. Plus the PROImporter (plugins/PROImporter/PROImporter.cpp) field pins.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { composeAreaView } from "@gemrb-js/engine";
import { seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { FT } from "../src/core/DisplayMessage.js";
import { getDictionary, setFeedbackLevel, setUpdateScripts } from "../src/core/Interface.js";
import { Projectile } from "../src/core/Projectile.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { PROImporter } from "../src/plugins/PROImporter/PROImporter.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = gameFolder("bg2-demo/game/");

/**
 * One frame of the render loop for a headless run: Map::DrawMap calls
 * Actor::UpdateDrawingState for every queued actor (Map.cpp:1050), which advances the
 * stance animations the attack and death hand-offs wait on.
 */
function drawFrame(eng) {
	const map = eng.game.getCurrentArea?.() ?? null;
	for (const a of map?.actors ?? []) a.updateDrawingState();
}

async function bootCombat() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => clock,
	});
	setUpdateScripts(true); // r2330: this harness drives GlobalTimer::Update outside GameLoop (Interface.cpp:1898–1900)
	return { eng, tick: (ms = 66) => (clock += ms) };
}

// --- PROImporter (synthetic, no game data needed) ---

test("PROImporter rejects a bad signature and accepts PRO V1.0", () => {
	const imp = new PROImporter();
	assert.equal(imp.open(null), false);
	assert.equal(imp.open({ bytes: new Uint8Array(8), name: "X" }), false);
	const bytes = new Uint8Array(512);
	bytes.set(new TextEncoder().encode("PRO V1.0"), 0);
	assert.equal(imp.open({ bytes, name: "MIN" }), true);
	assert.equal(imp.version, 10);
});

test("PROImporter fills the .pro fields at the upstream offsets (PROImporter.cpp:37–92)", () => {
	// hand-built 512-byte PRO: speed 30, SFlags 2 (flying), BAMRes1 "ARROW",
	// travel flags PTF_TIMELESS at 0x100, no area extension.
	const bytes = new Uint8Array(512);
	const dv = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode("PRO V1.0"), 0);
	dv.setUint16(8, 0, true); // AreaExtension: none
	dv.setUint16(10, 30, true); // Speed
	dv.setUint32(12, 2, true); // SFlags = PSF_FLYING
	bytes.set(new TextEncoder().encode("FIRE1"), 16); // FiringSound
	bytes.set(new TextEncoder().encode("HIT1"), 24); // ArrivalSound
	dv.setUint32(44, 0x1234, true); // ExtFlags
	dv.setUint16(56, 7, true); // ColorSpeed
	dv.setUint16(58, 9, true); // Shake
	dv.setUint32(256, 0x4000, true); // travelData.flags = PTF_TIMELESS
	bytes.set(new TextEncoder().encode("ARROW"), 260); // BAMRes1
	bytes[276] = 3; // Seq1
	bytes[277] = 4; // Seq2
	const imp = new PROImporter();
	assert.equal(imp.open({ bytes, name: "SYN" }), true);
	const pro = new Projectile();
	imp.getProjectile(pro);
	assert.equal(pro.Speed, 30);
	assert.equal(pro.SFlags, 2);
	assert.equal(pro.FiringSound, "FIRE1");
	assert.equal(pro.ArrivalSound, "HIT1");
	assert.equal(pro.ExtFlags, 0x1234);
	assert.equal(pro.ColorSpeed, 7);
	assert.equal(pro.Shake, 9);
	assert.equal(pro.travelData.flags, 0x4000);
	assert.equal(pro.BAMRes1, "ARROW");
	assert.equal(pro.Seq1, 3);
	assert.equal(pro.Seq2, 4);
	assert.equal(pro.Extension, null, "AreaExtension 0 → no explosion block");
});

// --- real-disc pins ---

test("PROImporter reads real demo PRO files (ARROW plain, ARROWEX exploding)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng } = await bootCombat();
	const plain = eng.cache.peekPro("ARROW");
	assert.ok(plain, "ARROW.pro pre-fetched from projectl.ids");
	const imp = new PROImporter();
	assert.equal(imp.open(plain), true);
	const pro = new Projectile();
	imp.getProjectile(pro);
	assert.ok(pro.Speed > 0, "arrow has a travel speed");
	assert.ok(pro.BAMRes1.length > 0, "arrow has a travel BAM");
	assert.equal(pro.Extension, null, "plain arrow has no area extension");
	const expl = eng.cache.peekPro("ARROWEX");
	assert.ok(expl, "ARROWEX.pro pre-fetched");
	const imp2 = new PROImporter();
	assert.equal(imp2.open(expl), true);
	const pro2 = new Projectile();
	imp2.getProjectile(pro2);
	assert.ok(pro2.Extension, "exploding arrow has an area extension");
	assert.ok(pro2.Extension.ExplosionRadius > 0, "explosion radius read");
});

test("boot wires the projectile server + script runtime (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng } = await bootCombat();
	assert.ok(eng.projectileServer.getHighestProjectileNumber() > 1, "projectl.ids indexed");
	const pro = eng.projectileServer.getProjectileByIndex(1); // ARROW
	assert.ok(pro, "index 1 resolves a projectile");
	assert.ok(pro.Speed > 0, "the ARROW prototype was PRO-imported");
	assert.ok(eng.scriptRuntime, "InitializeIEScript built a runtime");
	const attackID = eng.scriptRuntime.actions.findIndex((fn) => typeof fn === "function");
	assert.ok(attackID >= 0, "action dispatch table populated");
	const action = eng.textCompiler.generateAction("Attack()");
	assert.ok(action, "Attack text compiles to an action");
	assert.equal(action.actionID, 3, "action.ids Attack = 3");
	assert.equal(eng.time.round_size, 90, "gametime.2da ROUND_SECONDS 6 × 15 ticks");
	assert.equal(eng.time.attack_round_size, 100, "gametime.2da ATTACK_ROUND");
});

test("END-TO-END: fighter attacks a creature — hit chain, projectile damage, feedback (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	seedInstance(42);
	const { eng, tick } = await bootCombat();
	// the GUIOPT "To-Hit Rolls" checkbox (GUIOPT.py:360) sets Effect Text Level |= FT_TOHIT
	// (Interface.h:244). The unhardcoded default 126 leaves it off, as upstream.
	const effectText = (getDictionary().get("Effect Text Level") ?? 0) | FT.TOHIT;
	getDictionary().set("Effect Text Level", effectText);
	setFeedbackLevel(effectText); // Actor::UpdateActorConfig (Actor.cpp:1574–1575)
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.actors.length = 0; // isolated arena
	map.Scripts.fill(null); // detach the AR0602 intro script (it PlayDeads the PC)

	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		hp: 60,
		name: "FIGHTER",
	});
	pc.setPos({ x: 3600, y: 2878 }, true);
	map.addActor(pc, true);
	eng.game.joinParty(pc); // game.pcs roster + InParty slot (Game.cpp:1699)
	await eng.cache.prefetchItem("SW1H01");
	pc.inventory.setSlotItemRes("SW1H01", 35); // SLOT_MELEE
	pc.inventory.Equipped = 0; // wield the first melee slot (SetEquippedSlot interim)
	pc.inventory.cacheAllWeaponInfo();
	pc.refreshEffectsNow();
	assert.ok(pc.weaponInfo[0].extHeader, "equipped sword resolves a melee header");
	// InitRound (Actor.cpp:6814–6850): a level-7 fighter gets at least 1 APR.
	pc.initRound(1);
	assert.ok(pc.attacksperround >= 1, "APR computed from the class/proficiency path");

	await eng.cache.prefetchCreature("MEPFIR01");
	const foe = eng.gameData.getCreature("MEPFIR01");
	foe.setPos({ x: 3620, y: 2878 }, true);
	map.addActor(foe, true);
	foe.BaseStats[IE.IE_EA] = IE.EA_ENEMY;
	foe.Modified[IE.IE_EA] = IE.EA_ENEMY;
	foe.Scripts.fill(null); // isolate the hit chain (creature AI: boot-scripts.test.js)
	const hp0 = foe.getStat(IE.IE_HITPOINTS);
	assert.ok(hp0 > 0, "mephit spawned with HP");

	// The faithful command path: GameControl::TryToAttack (GameControl.cpp:1803–1807)
	// commands NIDSpecial3 (the gemact Attack override) with a dynamic target ID.
	// IF.ACTIVE|VISIBLE stands in for fog exploration (the arena is fully visible).
	foe.InternalFlags |= IF.ACTIVE | IF.VISIBLE;
	pc.InternalFlags |= IF.ACTIVE | IF.VISIBLE;
	const action = eng.textCompiler.generateActionDirect("NIDSpecial3()", foe);
	assert.ok(action, "NIDSpecial3 compiles with the dynamic target");
	pc.commandActor(action);
	const strings = [];
	eng.onDisplayString = (text, _actor, presentation) => strings.push({ text, presentation });
	const diagnostics = [];
	eng.onDebugEvent = (event) => diagnostics.push(event);

	let sawProjectile = false;
	let sawDamage = false;
	// Boot and animation setup also consume the seeded RNG. Allow enough
	// rounds for a hit even when setup leaves a run of misses (Actor.cpp:7635–7643).
	for (let t = 0; t < 2400 && foe.getStat(IE.IE_HITPOINTS) >= hp0; t++) {
		tick();
		eng.game.updateScripts(); // action queue → AttackCore → PerformAttack + movement
		eng.timer.update(); // fog → effects → projectiles → advanceTime (GlobalTimer)
		drawFrame(eng); // the frame loop's DrawMap advances the actors' animations
		if (map.projectiles.length > 0) sawProjectile = true;
		if (foe.LastDamage > 0) sawDamage = true;
	}
	assert.ok(sawProjectile, "an attack projectile flew (UseItem → UpdateActorState → Map)");
	assert.ok(sawDamage, "the payload applied fx_damage (Actor.damage wrote LastDamage)");
	assert.ok(foe.getStat(IE.IE_HITPOINTS) < hp0, "the mephit lost HP");
	assert.ok(
		diagnostics.some(
			(event) => event.type === "attack-roll" && event.attacker === pc && event.target === foe,
		),
	);
	assert.ok(
		diagnostics.some(
			(event) => event.type === "damage" && event.target === foe && event.hp < event.previousHP,
		),
	);
	// Actor.cpp:7601 — displaymsg->DisplayStringName(rollLog, WHITE, this): the roll is a
	// message like any other (the old `{ kind: "attack-roll" }` seam hint let the host drop
	// the line entirely, which is not what upstream does).
	assert.ok(
		strings.some(({ text }) => text.includes("=")),
		"the to-hit roll reaches the message display",
	);
});

test("END-TO-END: damage kills — STATE_DEAD + REALLYDIED (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	seedInstance(7);
	const { eng, tick } = await bootCombat();
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.actors.length = 0;
	map.Scripts.fill(null); // detach the AR0602 intro script (it PlayDeads the PC)
	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		hp: 60,
		name: "FIGHTER",
	});
	pc.setPos({ x: 3600, y: 2878 }, true);
	map.addActor(pc, true);
	eng.game.joinParty(pc); // game.pcs roster + InParty slot (Game.cpp:1699)
	await eng.cache.prefetchItem("SW1H01");
	pc.inventory.setSlotItemRes("SW1H01", 35);
	pc.inventory.Equipped = 0; // wield the first melee slot (SetEquippedSlot interim)
	pc.inventory.cacheAllWeaponInfo();
	pc.refreshEffectsNow();
	await eng.cache.prefetchCreature("MEPFIR01");
	const foe = eng.gameData.getCreature("MEPFIR01");
	foe.setPos({ x: 3620, y: 2878 }, true);
	map.addActor(foe, true);
	foe.BaseStats[IE.IE_EA] = IE.EA_ENEMY;
	foe.Modified[IE.IE_EA] = IE.EA_ENEMY;
	foe.Scripts.fill(null); // isolate the hit chain (creature AI: boot-scripts.test.js)
	// one hit point: the first landed swing must kill (pcf_hitpoint death routing).
	foe.setBase(IE.IE_HITPOINTS, 1);
	foe.InternalFlags |= IF.ACTIVE | IF.VISIBLE;
	pc.InternalFlags |= IF.ACTIVE | IF.VISIBLE;
	pc.commandActor(eng.textCompiler.generateActionDirect("NIDSpecial3()", foe));
	let dead = false;
	for (let t = 0; t < 900 && !dead; t++) {
		tick();
		eng.game.updateScripts();
		eng.timer.update();
		drawFrame(eng);
		// the render pass drives the animation state machine (Map.cpp:1051
		// UpdateDrawingState) — the dying stance sequences DIE → TWITCH, which
		// lets CheckOnDeath finalize STATE_DEAD. Interim: driven for the dead only.
		for (const a of map.actors) {
			if (a.InternalFlags & IF.REALLYDIED) a.updateDrawingState();
		}
		dead = Boolean(foe.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD);
	}
	assert.ok(dead, "the mephit died (STATE_DEAD set through pcf_hitpoint)");
	assert.ok(foe.InternalFlags & IF.REALLYDIED, "REALLYDIED latched");
});
