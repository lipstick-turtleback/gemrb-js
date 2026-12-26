// r1340 — combat revalidation against the retail BG2:EE disc (P0 queue item): the
// faithful hit chain end-to-end on EE data — PerformAttack hit resolution
// (Actor.cpp:7548–7666) → UseItem attack projectile (Actor.cpp:9498+) → projectile
// travel/payload → fx_damage → Actor.damage → death — plus a rule-12 sweep asserting
// the combat path logs no silent ERRORs. Mirrors boot-combat.test.js (demo) with the
// EE game folder.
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
import { IF } from "../src/core/Scriptable/Scriptable.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against the BG2:EE disc";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition");

// rule-12 sweep: capture every ERROR line; boot noise (load screens, video driver,
// worldmap pairs, random-item lookups) is filtered, combat-path errors are not.
// r1522: the headless harness has no WindowManager, so the GemRB.LoadWindow
// binding logs its own refusal (GUIScript.cpp:520–529) alongside LoadScreen's.
const BENIGN =
	/LoadScreen|LoadProgress|Video Driver|worldmap pair|random item|no window manager attached/i;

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

async function bootCombatEE(errors) {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: makeLogger(errors),
		getMilliseconds: () => clock,
	});
	return { eng, tick: (ms = 66) => (clock += ms) };
}

function drawFrame(eng) {
	const map = eng.game.getCurrentArea?.() ?? null;
	for (const a of map?.actors ?? []) a.updateDrawingState();
}

async function arenaEE(errors) {
	const { eng, tick } = await bootCombatEE(errors);
	eng.guiScriptSvc().setMasterScript("BALDUR", "WORLDMAP");
	await eng.loadCampaignTemplate("BALDUR", "WORLDMAP");
	const area = await composeAreaView({
		scheduler: eng.scheduler,
		name: "AR0602",
		logger: makeLogger(errors),
	});
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.Scripts.fill(null); // detach the AR0602 intro script (it PlayDeads the PC)
	// This harness calls GlobalTimer::Update directly; upstream reaches it only through
	// GSUpdate(update_scripts = true) (Interface.cpp:1898–1900), so the frozen-state gates
	// (Projectile.cpp:1315, Animation.cpp:85) must see the unpaused answer (r2330).
	setUpdateScripts(true);
	return { eng, map, tick };
}

async function fighterVsAreaActor(eng, map) {
	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		hp: 60,
		name: "FIGHTER",
	});
	const foe = map.getActor(0, true); // Rielev in EE AR0602
	pc.setPos({ x: foe.Pos.x + 20, y: foe.Pos.y }, true);
	map.addActor(pc, true);
	eng.game.joinParty(pc);
	await eng.cache.prefetchItem("SW1H01");
	pc.inventory.setSlotItemRes("SW1H01", 35); // SLOT_MELEE
	pc.inventory.Equipped = 0; // wield the first melee slot (SetEquippedSlot interim)
	pc.inventory.cacheAllWeaponInfo();
	pc.refreshEffectsNow();
	foe.BaseStats[IE.IE_EA] = IE.EA_ENEMY;
	foe.Modified[IE.IE_EA] = IE.EA_ENEMY;
	foe.Scripts.fill(null); // isolate the hit chain
	foe.InternalFlags |= IF.ACTIVE | IF.VISIBLE;
	pc.InternalFlags |= IF.ACTIVE | IF.VISIBLE;
	return { pc, foe };
}

test("r1340 EE: full hit chain — attack roll → projectile → fx_damage → HP loss (BG2:EE disc)", {
	skip,
}, async () => {
	seedInstance(42);
	const errors = [];
	const { eng, map, tick } = await arenaEE(errors);
	// the GUIOPT "To-Hit Rolls" checkbox: Effect Text Level |= FT_TOHIT (Interface.h:244)
	const effectText = (getDictionary().get("Effect Text Level") ?? 0) | FT.TOHIT;
	getDictionary().set("Effect Text Level", effectText);
	setFeedbackLevel(effectText); // Actor::UpdateActorConfig (Actor.cpp:1574–1575)

	const { pc, foe } = await fighterVsAreaActor(eng, map);
	assert.ok(pc.weaponInfo[0].extHeader, "equipped EE sword resolves a melee header");
	pc.initRound(1);
	assert.ok(pc.attacksperround >= 1, "APR computed from the class/proficiency path");

	const hp0 = foe.getStat(IE.IE_HITPOINTS);
	assert.ok(hp0 > 0, "area actor spawned with HP");
	pc.commandActor(eng.textCompiler.generateActionDirect("NIDSpecial3()", foe));
	const diagnostics = [];
	eng.onDebugEvent = (event) => diagnostics.push(event);

	let sawProjectile = false;
	let sawDamage = false;
	for (let t = 0; t < 2400 && foe.getStat(IE.IE_HITPOINTS) >= hp0; t++) {
		tick();
		eng.game.updateScripts();
		eng.timer.update();
		drawFrame(eng);
		if (map.projectiles.length > 0) sawProjectile = true;
		if (foe.LastDamage > 0) sawDamage = true;
	}
	assert.ok(sawProjectile, "an attack projectile flew (UseItem → UpdateActorState → Map)");
	assert.ok(sawDamage, "the payload applied fx_damage (Actor.damage wrote LastDamage)");
	assert.ok(foe.getStat(IE.IE_HITPOINTS) < hp0, "the target lost HP");
	assert.ok(
		diagnostics.some(
			(event) => event.type === "attack-roll" && event.attacker === pc && event.target === foe,
		),
		"attack-roll diagnostic emitted",
	);
	assert.ok(
		diagnostics.some(
			(event) => event.type === "damage" && event.target === foe && event.hp < event.previousHP,
		),
		"damage diagnostic emitted",
	);
	const combatErrors = errors.filter((e) => !BENIGN.test(e));
	assert.deepEqual(combatErrors, [], "no combat-path ERROR logs (rule 12)");
});

test("r1340 EE: damage kills — STATE_DEAD + REALLYDIED (BG2:EE disc)", { skip }, async () => {
	seedInstance(7);
	const errors = [];
	const { eng, map, tick } = await arenaEE(errors);
	const { pc } = await fighterVsAreaActor(eng, map);
	// spawn a mephit (min-HP 0, so pcf_hitpoint's clamp cannot absorb the kill)
	await eng.cache.prefetchCreature("MEPFIR01");
	const foe = eng.gameData.getCreature("MEPFIR01");
	const anchor = map.getActor(0, true);
	foe.setPos({ x: anchor.Pos.x + 40, y: anchor.Pos.y }, true);
	map.addActor(foe, true);
	foe.BaseStats[IE.IE_EA] = IE.EA_ENEMY;
	foe.Modified[IE.IE_EA] = IE.EA_ENEMY;
	foe.Scripts.fill(null); // isolate the hit chain
	// one hit point: the first landed swing must kill (pcf_hitpoint death routing).
	foe.setBase(IE.IE_HITPOINTS, 1);
	foe.Modified[IE.IE_HITPOINTS] = 1;
	foe.InternalFlags |= IF.ACTIVE | IF.VISIBLE;
	pc.commandActor(eng.textCompiler.generateActionDirect("NIDSpecial3()", foe));
	let dead = false;
	for (let t = 0; t < 900 && !dead; t++) {
		tick();
		eng.game.updateScripts();
		eng.timer.update();
		drawFrame(eng);
		for (const a of map.actors) {
			if (a.InternalFlags & IF.REALLYDIED) a.updateDrawingState();
		}
		dead = Boolean(foe.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD);
	}
	assert.ok(dead, "the target died (STATE_DEAD set through pcf_hitpoint)");
	assert.ok(foe.InternalFlags & IF.REALLYDIED, "REALLYDIED latched");
	const combatErrors = errors.filter((e) => !BENIGN.test(e));
	assert.deepEqual(combatErrors, [], "no combat-path ERROR logs (rule 12)");
});
